/**
 * Follows detections from frame to frame, so one object stays one object. Each track predicts where its box should be
 * from its own recent motion, and the closest box of the same kind continues it.
 *
 * Tracks exist to count and to suppress repeats. They give no speed, no time to collision and no identity once an
 * object has been out of sight: at a few analysed frames a second, a fast object can also start a new track.
 */
package org.sightline.engine.risk

import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import org.sightline.engine.round
import org.sightline.engine.vision.Box
import org.sightline.engine.vision.Detection

private const val LOST_AFTER_S = 1.5
private fun groupOf(label: String) = if (label in listOf("car", "truck", "bus", "vehicle")) "vehicle" else label

/** From 0, no match, to 2. Boxes that no longer overlap may still match when they are close and of similar size. */
private fun affinity(a: Box, b: Box): Double {
    val iou = a.overlap(b)
    if (iou >= 0.2) return 1 + iou
    val ha = a.y2 - a.y1
    val hb = b.y2 - b.y1
    val size = max(max(ha, hb), 1.0)
    val far = hypot((a.x1 + a.x2 - b.x1 - b.x2) / 2, (a.y1 + a.y2 - b.y1 - b.y2) / 2) / size
    return if (far < 0.8 && min(ha, hb) / size > 0.6) 1 - far else 0.0
}

class Tracker {
    private class Track(val id: Int, val group: String, var box: Box, var v: Box, val born: Double, var seen: Double, var hits: Int)
    private class Pair(val k: Track, val i: Int, val score: Double)

    private var tracks = ArrayList<Track>()
    private var count = 0

    private inline fun each(a: Box, b: Box, f: (Double, Double) -> Double) = Box(f(a.x1, b.x1), f(a.y1, b.y1), f(a.x2, b.x2), f(a.y2, b.y2))

    /** Returns one entry per detection, in the same order. `t` is in seconds. */
    fun update(found: List<Detection>, t: Double): List<TrackInfo> {
        tracks = tracks.filterTo(ArrayList()) { t - it.seen <= LOST_AFTER_S && t >= it.seen }
        val pairs = ArrayList<Pair>()
        for (k in tracks) {
            val dt = t - k.seen
            val expected = each(k.box, k.v) { x, v -> x + v * dt }
            found.forEachIndexed { i, d ->
                if (groupOf(d.label) != k.group) return@forEachIndexed
                val score = max(affinity(expected, d.box), 0.9 * affinity(k.box, d.box))
                if (score > 0) pairs.add(Pair(k, i, score))
            }
        }
        val taken = HashSet<Track>()
        val out = arrayOfNulls<Track>(found.size)
        for (p in pairs.sortedByDescending { it.score }) {
            val k = p.k
            if (k in taken || out[p.i] != null) continue
            val box = found[p.i].box
            val dt = max(t - k.seen, 1e-3)
            val step = each(box, k.box) { now, was -> 0.5 * (now - was) / dt }
            k.v = each(k.v, step) { old, new -> 0.5 * old + new }
            k.box = box
            k.seen = t
            k.hits++
            taken.add(k)
            out[p.i] = k
        }
        return found.mapIndexed { i, d ->
            val k = out[i] ?: Track(++count, groupOf(d.label), d.box, Box(0.0, 0.0, 0.0, 0.0), t, t, 1).also { tracks.add(it) }
            TrackInfo(k.id, k.hits > 1, round(t - k.born, 1), k.hits)
        }
    }

    /** Objects seen a moment ago and not in the latest frame. */
    fun lost(t: Double): Int = tracks.count { it.seen < t }
}
