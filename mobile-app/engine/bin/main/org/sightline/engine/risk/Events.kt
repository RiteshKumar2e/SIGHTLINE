/**
 * Turns per-frame results into events: one entry per situation, not one per frame. A condition must hold for two
 * analysed frames to open an event (one if critical). An open event is updated silently, closes after the condition
 * has been absent for a while, and cannot reopen during its cooldown unless it has become more severe.
 */
package org.sightline.engine.risk

import kotlinx.serialization.Serializable
import org.sightline.engine.fixed
import org.sightline.engine.safety.Risk

enum class Severity { NOTICE, CAUTION, WARNING, CRITICAL }

/** What the latest supporting frame showed. Null means unknown, and `missing` names what nobody supplied. */
@Serializable
data class Evidence(
    val frame: Int,
    val dataState: OutputState,
    val factors: List<String> = emptyList(),
    val missing: List<String> = emptyList(),
    val doubts: List<String> = emptyList(),
    val distanceM: Double? = null,
    val distanceLowerM: Double? = null,
    val speedKmh: Double? = null,
    val speedSource: String? = null,
    val limitKmh: Double? = null,
    val tracks: List<Int> = emptyList(),
)

enum class EventStage { CONFIRMED, ACTIVE, RESOLVED }

data class RoadEvent(
    val id: Int,
    val key: String,
    val severity: Severity,
    val stage: EventStage,
    val title: String,
    val detail: String,
    val confidence: Double?, // the detector's or road network's score, when there is one
    val startedAt: Long,     // wall clock, ms
    val updatedAt: Long,
    val frames: Int,
    val evidence: Evidence,
)

private class Group(val key: String, val labels: List<String>, val ahead: Severity)
private class Finding(val severity: Severity, val title: String, val detail: String, val confidence: Double?, val evidence: Evidence)

private val GROUPS = listOf(
    Group("vehicle", listOf("car", "truck", "bus", "vehicle"), Severity.CAUTION),
    Group("vulnerable", listOf("person", "bicycle", "motorcycle"), Severity.WARNING),
    Group("animal", listOf("cat", "dog", "horse", "sheep", "cow", "elephant"), Severity.WARNING),
)

/** A bend is reported only when one was measured. The curvature margin alone would call every straight road a bend. */
private const val BEND_RADIUS = 150 // m

private fun capital(s: String) = s.replaceFirstChar { it.uppercaseChar() }
private fun about(m: Double?) = if (m == null) "" else " About ${fixed(m)} m away, estimated from one camera."

/** Why the advice is what it is: each input that shaped it, in words. Only inputs that exist are listed. */
fun factors(r: FrameResult): List<String> = buildList {
    r.cues.entries.sortedBy { it.value }.forEach { add("${capital(it.key)} at about ${fixed(it.value)} m") }
    r.clearDistance.lower?.let { add("Clear distance counted as ${fixed(it)} m after the margin") }
    if (r.valid) {
        r.sightSpeed.value?.let { add("Sight distance allows ${fixed(kotlin.math.floor(it))} km/h") }
        r.curveSpeed.value?.let { add("The bend allows ${fixed(kotlin.math.floor(it))} km/h") }
        add("Limited by ${r.limiting}")
    }
    if (r.light != "day") add("Light: ${r.light}")
    if (r.haze) add("Low contrast near the horizon")
}

/** What this frame alone supports. */
private fun conditions(r: FrameResult): Map<String, Finding> {
    val out = LinkedHashMap<String, Finding>()
    val why = factors(r)
    fun add(key: String, severity: Severity, title: String, detail: String, confidence: Double? = null, distance: Double? = r.clearDistance.value, lower: Double? = r.clearDistance.lower, tracks: List<Int> = emptyList()) {
        out[key] = Finding(severity, title, detail, confidence, Evidence(r.index, r.state, why, r.missing, r.doubts, distance, lower, r.speed.value, r.speed.provenance.name.takeIf { r.speed.value != null }, r.recommendedSpeed.value, tracks))
    }
    for (g in GROUPS) {
        val seen = r.objects.filter { it.label in g.labels }
        val ahead = seen.find { it.inPath }
        val near = seen.filter { it.nearPath }.minByOrNull { it.distanceM ?: 1e9 }
        if (ahead != null) add(g.key, g.ahead, "${capital(ahead.label)} in the vehicle path", "Detected inside the path the vehicle would follow.${about(ahead.distanceM)}", ahead.score, ahead.distanceM, null, listOf(ahead.track.id))
        else if (g.key == "vehicle") continue
        else if (near != null) add(g.key, Severity.CAUTION, "${capital(near.label)} near the road", "Detected beside the vehicle path and could step into it.${about(near.distanceM)}", near.score, near.distanceM, null, listOf(near.track.id))
        else if (seen.isNotEmpty() && r.clearDistance.value == null) add(g.key, Severity.NOTICE, "${capital(seen[0].label)} in view", "No road was recognised, so the position relative to a road is unknown.", seen[0].score, null, null, listOf(seen[0].track.id))
    }
    val fog = r.fogRange.value
    if (fog != null) add("visibility", if (fog < 100) Severity.WARNING else Severity.CAUTION, "Fog is limiting the view", "Visibility is estimated at ${fixed(fog)} m from the brightness of the road.")
    else if (r.haze) add("visibility", Severity.CAUTION, "Visibility is degraded", "Contrast near the horizon is low. Fog, glare or a dirty lens can cause this.")
    else if (r.light == "night") add("visibility", Severity.NOTICE, "Night view", "The view is limited to the headlight range set in Settings.")

    val score = r.confidence.value
    if (!r.valid) {
        add("perception", Severity.CAUTION, "Not enough evidence for speed advice", r.reasons.firstOrNull()?.ifEmpty { null } ?: "Perception was not reliable enough.", score)
        return out
    }
    val curve = r.curveSpeed.value
    val sight = r.sightSpeed.value
    val radius = r.curveRadius.value
    val bend = curve != null && sight != null && curve < sight && radius != null && radius < BEND_RADIUS
    if (r.risk == Risk.HIGH || r.risk == Risk.CRITICAL) {
        val severity = if (r.risk == Risk.CRITICAL) Severity.CRITICAL else Severity.WARNING
        if (bend) add("curvature", severity, "Too fast for the bend", r.riskText, score)
        else add("sight", severity, "Faster than the visible road supports", r.riskText, score)
    } else if (bend && curve < 50) {
        add("curvature", Severity.CAUTION, "Sharp bend", "Radius is estimated at ${fixed(radius)} m. With the margin, the bend supports at most ${fixed(curve)} km/h. " +
            "The vehicle speed is ${if (r.speed.value == null) "unknown" else "below that"}.", score)
    }
    return out
}

class EventEngine(private val confirm: Int = 2, private val clearS: Double = 2.0, private val cooldownS: Double = 10.0) {
    private class Slot { var event: RoadEvent? = null; var streak = 0; var lastSeen = -1e9; var closedAt = -1e9; var closedRank = -1 }

    private val slots = LinkedHashMap<String, Slot>()
    private var count = 0

    val open: List<RoadEvent> get() = slots.values.mapNotNull { it.event }.sortedByDescending { it.severity }

    /** Returns only events that opened, changed or closed. `t` is in seconds, `now` is the wall clock in ms. */
    fun update(r: FrameResult, t: Double, now: Long): List<RoadEvent> {
        val changed = ArrayList<RoadEvent>()
        val found = conditions(r)
        for (key in found.keys + slots.keys) {
            val k = slots.getOrPut(key) { Slot() }
            val f = found[key]
            val e = k.event
            if (f == null) {
                k.streak = 0
                if (e != null && t - k.lastSeen >= clearS) changed.add(shut(k, e, t, now))
                continue
            }
            k.streak++
            k.lastSeen = t
            if (e != null) {
                val worse = f.severity > e.severity
                val next = e.copy(severity = if (worse) f.severity else e.severity, stage = EventStage.ACTIVE, title = f.title, detail = f.detail, confidence = f.confidence, updatedAt = now, frames = e.frames + 1, evidence = f.evidence)
                k.event = next
                if (worse || f.title != e.title || e.stage == EventStage.CONFIRMED) changed.add(next)
            } else if (k.streak >= (if (f.severity == Severity.CRITICAL) 1 else confirm) && (t - k.closedAt >= cooldownS || f.severity.ordinal > k.closedRank)) {
                val made = RoadEvent(++count, key, f.severity, EventStage.CONFIRMED, f.title, f.detail, f.confidence, now, now, 1, f.evidence)
                k.event = made
                changed.add(made)
            }
        }
        return changed
    }

    private fun shut(k: Slot, e: RoadEvent, t: Double, now: Long): RoadEvent {
        k.event = null
        k.closedAt = t
        k.closedRank = e.severity.ordinal
        return e.copy(stage = EventStage.RESOLVED, updatedAt = now)
    }

    /** Monitoring stopped: nothing may stay marked as current. */
    fun closeAll(t: Double, now: Long): List<RoadEvent> = slots.values.mapNotNull { k -> k.event?.let { shut(k, it, t, now) } }
}
