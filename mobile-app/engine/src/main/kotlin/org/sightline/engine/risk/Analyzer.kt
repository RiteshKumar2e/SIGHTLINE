/** Per-frame analysis: pixels in, recommendation with provenance out. */
package org.sightline.engine.risk

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.pow
import org.sightline.engine.fixed
import org.sightline.engine.kmhToMs
import org.sightline.engine.ml.Eyes
import org.sightline.engine.ml.OBJECT_SIDE
import org.sightline.engine.msToKmh
import org.sightline.engine.round
import org.sightline.engine.safety.Margins
import org.sightline.engine.safety.TemporalGuard
import org.sightline.engine.safety.classify
import org.sightline.engine.safety.recommend
import org.sightline.engine.safety.stoppingDistance
import org.sightline.engine.vision.CORRIDOR_HALF
import org.sightline.engine.vision.Camera
import org.sightline.engine.vision.Detection
import org.sightline.engine.vision.HorizonTracker
import org.sightline.engine.vision.Image
import org.sightline.engine.vision.Optical
import org.sightline.engine.vision.Path
import org.sightline.engine.vision.ROAD_THRESHOLD
import org.sightline.engine.vision.assess
import org.sightline.engine.vision.clearDistance
import org.sightline.engine.vision.corridorAt
import org.sightline.engine.vision.estimatePath
import org.sightline.engine.vision.horizonFromLines
import org.sightline.engine.vision.laneSegments
import org.sightline.engine.vision.outlines
import org.sightline.engine.vision.pathX
import org.sightline.engine.vision.threshold

private const val NEAR_ROAD = 2.5 // m beyond the vehicle corridor

/** Stateful analyser for one uninterrupted camera stream. Start a new one after any break. */
class Analyzer(private val see: Eyes, private val s: EngineSettings, val cam: Camera) {
    private val friction = s.resolveFriction()
    private val margins = Margins.load(s.alpha, s.domainInflation)
    private val horizon = HorizonTracker(cam)
    private val guard = TemporalGuard(kmhToMs(s.fallbackKmh))
    private val tracker = Tracker()
    private var lastTime: Double? = null

    fun frame(img: Image, t: Double, speed: SpeedInput, index: Int = 0, objectSide: Int = OBJECT_SIDE): FrameResult {
        require(img.width == cam.width && img.height == cam.height) { "the frame size changed" }
        val ms = LinkedHashMap<String, Double>()
        val start = System.nanoTime()
        var mark = start
        fun lap(name: String) { val now = System.nanoTime(); ms[name] = (now - mark) / 1e6; mark = now }

        val cond = assess(img, cam, s.lightMode.takeIf { it != "auto" })
        lap("conditions")
        val masks = see.road(img)
        lap("road")
        val objects = see.objects(img, objectSide)
        lap("objects")

        val road = threshold(masks.road, ROAD_THRESHOLD)
        val lane = threshold(masks.lane, 0.5)
        val lines = laneSegments(lane, masks.scale)
        val (cam, horizonSource) = if (s.horizonAuto) horizon.update(horizonFromLines(lines, this.cam)) else this.cam to "configured"
        val path = estimatePath(road, lines, masks.scale, cam)
        val optical = if (cond.light == "night") Optical(s.nightRangeM, "assumed headlight range") else cond.fogRange?.let { Optical(it, "fog visibility") }
        val cd = clearDistance(masks, objects, cam, path, optical)

        val reasons = ArrayList<String>()
        var rho = cd.rho
        fun refuse(why: String) { reasons.add(why); rho = null }
        if (cd.rho == null || cd.reason.isNotEmpty()) refuse(cd.reason) // the distance may still lower the advice, but it is not a usable estimate
        else if (cd.confidence < s.minConfidence && cd.nearest == null) refuse("Road recognition confidence ${fixed(cd.confidence, 2)} is below the required ${fixed(s.minConfidence, 2)}.")
        if (cond.sharpness < 12) refuse("The image is too blurred or featureless to judge distance.")
        if (cond.haze && cond.fogRange == null) refuse("Contrast near the horizon is low and the visibility range could not be measured.")
        if (cond.light == "night" && cond.horizonContrast < 2.5) refuse("It is dark and contrast is low, so the headlight assumption cannot be relied on.")

        val x = s.safetyInputs(rho, path?.kappa, friction)
        val r = recommend(x, margins)
        if (rho != null) reasons.addAll(r.reasons)
        val v = speed.kmh?.let { kmhToMs(it) }
        // a rejected estimate cannot support a speed, but it can still lower the fallback
        val rejected = if (r.valid || cd.rho == null) null else recommend(x.copy(rho = cd.rho), margins).speed
        val g = guard.update(r, x, lastTime?.let { t - it } ?: 0.0, v, rejected)
        lastTime = t
        // risk is judged against this frame's evidence, never against smoothed advice
        val (risk, text) = classify(v, r)
        val doubts = ArrayList<String>()
        if (r.valid) {
            if (!s.cameraCalibrated) doubts.add("The lens height and field of view were not measured.")
            doubts.add("The networks for phones were not checked against reference distances.")
            if (path == null) doubts.add("The bend could not be checked.")
        } else if (g.speed != null) doubts.add(g.note)
        val state = if (g.speed == null) OutputState.INSUFFICIENT_DATA else if (doubts.isNotEmpty()) OutputState.LOW_CONFIDENCE else OutputState.VALID_ESTIMATE
        val missing = buildList {
            if (v == null) add("vehicle speed")
            if (cd.rho == null) add("clear road distance")
            if (path == null) add("road curvature")
        }
        // raw estimates stay visible when rejected, flagged by valid = false
        val dp = cd.rho?.takeIf { it > 0 }?.let { 1 / it }
        val dl = cd.rho?.let { 1 / margins.rhoUpper(it, cam.mountHeight) }
        fun stopAt(a: Double?) = a?.let { stoppingDistance(it, x.reactionTime, friction, x.grade) }
        val straight = path != null && abs(path.kappa) <= 1e-4
        val overlay = Overlay(
            cam.width, cam.height, outlines(road, masks.scale), outlines(lane, masks.scale),
            if (dp == null) emptyList() else listOf(corridorLine(cam, path, dp, -CORRIDOR_HALF), corridorLine(cam, path, dp, CORRIDOR_HALF)),
            dp?.let { cam.row(it) }, dl?.let { cam.row(it) },
        )
        val tracks = tracker.update(objects, t)
        val seen = objects.mapIndexed { i, o -> locate(o, o === cd.nearest, cam, path, cd.endRow != null, tracks[i]) }
        lap("geometry")
        ms["total"] = (System.nanoTime() - start) / 1e6

        fun kmh(a: Double?, note: String = "", by: Provenance = Provenance.DERIVED) = Quantity(a?.let { msToKmh(it) }, "km/h", by, note)
        return FrameResult(
            index = index, timeS = t, valid = r.valid, state = state, doubts = doubts, missing = missing, reasons = reasons,
            speed = Quantity(speed.kmh, "km/h", speed.provenance, speed.note),
            recommendedSpeed = kmh(g.speed, g.note), pointSpeed = kmh(r.point, "No uncertainty margin"),
            sightSpeed = kmh(r.vSight), curveSpeed = kmh(r.vCurve), capSpeed = kmh(x.speedCap, x.capLabel, Provenance.ASSUMED),
            isFallback = g.isFallback, guardNote = g.note,
            clearDistance = Quantity(dp, "m", Provenance.ESTIMATED, marginNote(margins), dl),
            stoppingDistance = Quantity(stopAt(v), "m", Provenance.DERIVED, "Uses ${friction.label}"),
            recommendedStoppingDistance = Quantity(stopAt(g.speed), "m", Provenance.DERIVED),
            curveRadius = Quantity(if (path != null && !straight) 1 / abs(path.kappa) else null, "m", Provenance.ESTIMATED, if (straight) "Straight within measurement error" else "",
                path?.let { 1 / margins.kappaUpper(it.kappa) }),
            fogRange = Quantity(cond.fogRange, "m", Provenance.ESTIMATED),
            risk = risk, riskText = text, limiting = r.limiting,
            cues = cd.cues.filterValues { it > 0 }.mapValues { round(1 / it.value, 1) },
            confidence = Quantity(round(cd.confidence, 3), "share", Provenance.ESTIMATED, "Mean road score along the vehicle corridor"),
            light = cond.light, haze = cond.haze, sharpness = cond.sharpness, horizonShare = cam.horizon / cam.height, horizonSource = horizonSource, pathSource = path?.source ?: "none",
            objects = seen, lostObjects = tracker.lost(t), overlay = overlay, timingsMs = ms,
        )
    }
}

fun marginNote(m: Margins): String {
    if (!m.calibrated) return "Uncalibrated hand-set margin."
    val c = m.check ?: return "Shortened by the uncertainty margin."
    return "Shortened by the uncertainty margin. In our test on unseen recordings the margin held for ${fixed(c.held * 100)}% of frames, short of its ${fixed(c.target * 100)}% target."
}

private fun corridorLine(cam: Camera, path: Path?, end: Double, offset: Double): FloatArray {
    val far = max(end, 5.0)
    val n = 24
    return FloatArray(n * 2) {
        val z = 4 * (far / 4).pow((it / 2).toDouble() / (n - 1))
        (if (it % 2 == 0) cam.col(pathX(path, z) + offset, z) else cam.row(z)).toFloat()
    }
}

/** Distances come from where an object meets the ground, so they are given only when a road was recognised. */
private fun locate(o: Detection, inPath: Boolean, cam: Camera, path: Path?, roadSeen: Boolean, track: TrackInfo): SeenObject {
    val rho = if (o.box.y2 < 0.985 * cam.height) cam.rho(o.box.y2) else 0.0
    val z = if (roadSeen && rho > 1.0 / 80) 1 / rho else null
    val near = z != null && corridorAt(cam, path, o.box.y2).let { val pad = NEAR_ROAD * cam.f / z; o.box.x2 > it.lo - pad && o.box.x1 < it.hi + pad }
    return SeenObject(o.label, round(o.score, 2), o.box, inPath, near, z?.let { round(it, 1) }, track)
}
