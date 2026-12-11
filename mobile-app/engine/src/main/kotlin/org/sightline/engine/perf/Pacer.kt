/** Chooses how often and how finely to look, from measured times and the phone's own heat and battery state. */
package org.sightline.engine.perf

import kotlin.math.ceil
import kotlin.math.max
import org.sightline.engine.ml.OBJECT_SIDE

/** objectSide: long side of the detector input. */
class Plan(val intervalMs: Long, val objectSide: Int, val paused: Boolean, val reason: String) {
    val reduced: Boolean get() = objectSide < OBJECT_SIDE
}

/** Android's thermal levels, from 0 (none) to 6 (shutdown). Null when the phone does not say. */
class Pacer(private val minIntervalMs: Long = 150) {
    private val recent = Samples(12)
    private var slow = false

    /** `ms`: time one analysis took. */
    fun add(ms: Double) {
        recent.add(ms)
        val p = recent.read() ?: return
        // a reduced analysis costs a little more than half, so the two limits cannot chase each other
        val next = if (slow) p.p50 >= 250 else p.p50 > 700
        if (next != slow) { slow = next; recent.clear() }
    }

    fun plan(thermal: Int?, saving: Boolean): Plan {
        val heat = thermal ?: 0
        // leaving a fifth of the time idle keeps the interface responsive
        val own = recent.read()?.let { ceil(it.p50 * 1.25).toLong() } ?: 0
        val reduced = slow || heat >= 2 || saving
        val floor = when { heat >= 3 -> 1000L; heat == 2 || saving -> 400L; else -> minIntervalMs }
        val reason = when {
            heat >= 4 -> "The phone is too hot. The analysis waits until it has cooled down."
            heat == 3 -> "The phone is hot, so it looks once a second."
            heat == 2 -> "The phone is warm, so it looks less often and less finely."
            saving -> "Battery saving is on, so it looks less often and less finely."
            slow -> "This phone needs long for one picture, so it looks less finely."
            else -> ""
        }
        return if (reduced) Plan(max(floor, own), 320, heat >= 4, reason) else Plan(max(floor, own), OBJECT_SIDE, false, reason)
    }
}

class Spread(val n: Int, val mean: Double, val p50: Double, val p95: Double)

/** The latest measurements. Nothing is reported until there are enough of them to mean anything. */
class Samples(private val size: Int = 300) {
    private val xs = ArrayDeque<Double>()
    fun add(x: Double) { if (x.isFinite()) { if (xs.size == size) xs.removeFirst(); xs.addLast(x) } }
    fun clear() = xs.clear()
    fun read(): Spread? {
        val s = xs.sorted()
        if (s.size < 5) return null
        fun q(p: Double) = s[(ceil(p * s.size).toInt() - 1).coerceIn(0, s.size - 1)]
        return Spread(s.size, s.average(), q(0.5), q(0.95))
    }
}
