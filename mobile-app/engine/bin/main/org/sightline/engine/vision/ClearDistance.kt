/**
 * Clear distance: how far the vehicle's own corridor is visibly road and unobstructed. Independent cues each vote
 * for an obstruction at some inverse distance; the nearest wins. Adding a cue can only shorten the estimate.
 */
package org.sightline.engine.vision

import kotlin.math.max
import kotlin.math.min
import org.sightline.engine.clip

const val ROAD_THRESHOLD = 0.85  // chosen on development drives, middle of a flat region
const val CORRIDOR_HALF = 1.2    // m, half a car width plus 0.3 m
private const val NEAR_MAX = 14  // m, road must be found at least this close
private const val GAP = 0.1      // a break in the road longer than this share of distance is an end

/** Left, top, right, bottom in image px. */
class Box(val x1: Double, val y1: Double, val x2: Double, val y2: Double) {
    fun overlap(o: Box): Double {
        val w = min(x2, o.x2) - max(x1, o.x1)
        val h = min(y2, o.y2) - max(y1, o.y1)
        return if (w <= 0 || h <= 0) 0.0 else w * h / ((x2 - x1) * (y2 - y1) + (o.x2 - o.x1) * (o.y2 - o.y1) - w * h)
    }
}

class Detection(val label: String, val score: Double, val box: Box)

/** Probabilities of road and lane line. scale: image px per mask px. */
class RoadMasks(val road: Grid, val lane: Grid, val scale: Double)

class ClearDistance(
    val rho: Double?,              // null: not estimable
    val limitedBy: String,
    val cues: Map<String, Double>, // cue -> inverse distance
    val confidence: Double,        // mean road probability over the accepted corridor
    val endRow: Double?,           // image px
    val nearest: Detection?,
    val reason: String,
)

/** Left and right image columns of the vehicle corridor at an image row, and its distance. */
class Corridor(val lo: Double, val hi: Double, val z: Double)

fun corridorAt(cam: Camera, path: Path?, row: Double): Corridor {
    val z = 1 / max(cam.rho(row), 1e-4)
    val x = pathX(path, z)
    return Corridor(cam.col(x - CORRIDOR_HALF, z), cam.col(x + CORRIDOR_HALF, z), z)
}

private class RoadEnd(val rho: Double?, val confidence: Double, val row: Double?, val why: String)

/** Scans the corridor outward from the vehicle. */
private fun roadEnd(m: RoadMasks, cam: Camera, path: Path?): RoadEnd {
    val gw = m.road.width
    val gh = m.road.height
    val z = DoubleArray(gh)
    val v = DoubleArray(gh)
    val conf = DoubleArray(gh)
    val free = BooleanArray(gh)
    var n = 0
    for (r in gh - 1 downTo 0) {
        val row = (r + 0.5) * m.scale
        if (cam.rho(row) <= 1.0 / 250) continue
        val c = corridorAt(cam, path, row)
        val a = clip(c.lo / m.scale, 0.0, gw - 1.0).toInt()
        val b = max(clip(c.hi / m.scale, 1.0, gw.toDouble()).toInt(), a + 1)
        var hits = 0
        var sum = 0.0
        for (x in a until b) {
            val p = max(m.road.data[r * gw + x], m.lane.data[r * gw + x]).toDouble()
            if (p > ROAD_THRESHOLD) hits++
            sum += p
        }
        z[n] = c.z
        v[n] = row
        free[n] = hits.toDouble() / (b - a) >= 0.6
        conf[n] = sum / (b - a)
        n++
    }
    if (n < 8) return RoadEnd(null, 0.0, null, "The horizon setting leaves no road area in the image.")
    val start = (0 until n).firstOrNull { free[it] && z[it] <= NEAR_MAX }
    if (start == null) {
        val near = (0 until n).filter { z[it] <= NEAR_MAX }
        return RoadEnd(null, if (near.isEmpty()) 0.0 else near.sumOf { conf[it] } / near.size, null, "No road surface was recognised directly ahead of the vehicle.")
    }
    var last: Int = start
    for (i in start until n) {
        if (free[i]) last = i
        else if (z[i] > z[last] * (1 + GAP) && i - last >= 2) break
    }
    return RoadEnd(cam.rho(v[last] - 0.5 * m.scale), (start..last).sumOf { conf[it] } / (last - start + 1), v[last], "")
}

/** Nearest detection whose ground contact lies in the corridor. */
private fun obstacle(found: List<Detection>, cam: Camera, path: Path?): Pair<Double, Detection>? {
    var best: Pair<Double, Detection>? = null
    for (who in found) {
        val y = min(who.box.y2, cam.height - 1.0)
        val rho = cam.rho(y)
        if (rho <= 1.0 / 250) continue
        val c = corridorAt(cam, path, y)
        val inset = 0.1 * (who.box.x2 - who.box.x1) // boxes are loose at the sides
        if (who.box.x2 - inset > c.lo && who.box.x1 + inset < c.hi && (best == null || rho > best.first)) best = rho to who
    }
    return best
}

/** A limit on sight that the pixels of the road cannot show, such as fog or headlight range. */
class Optical(val range: Double, val label: String)

fun clearDistance(m: RoadMasks, found: List<Detection>, cam: Camera, path: Path?, optical: Optical?): ClearDistance {
    val end = roadEnd(m, cam, path)
    val obs = obstacle(found, cam, path)
    if (end.rho == null) {
        // an obstacle right in front may hide the road, and is then the answer
        if (obs != null && obs.first > 1.0 / 20) {
            // no ground contact in view: a vehicle touching the bumper, or the driver's own arm
            val covered = obs.second.box.y2 >= 0.985 * cam.height
            return ClearDistance(obs.first, obs.second.label, mapOf(obs.second.label to obs.first), end.confidence, null, obs.second,
                if (covered) "Something covers the bottom of the view and no road is visible. Check the camera position." else "")
        }
        return ClearDistance(null, "none", emptyMap(), end.confidence, null, null, end.why)
    }
    val cues = linkedMapOf("end of visible road" to end.rho)
    if (obs != null) cues[obs.second.label] = obs.first
    if (optical != null) cues[optical.label] = 1 / optical.range
    val top = cues.entries.reduce { a, b -> if (b.value > a.value) b else a }
    return ClearDistance(top.value, top.key, cues, end.confidence, end.row, obs?.second, "")
}
