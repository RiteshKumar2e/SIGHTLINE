/**
 * Stopping distance and its inverse:  d(v) = v t + v^2 / (2 g (mu + G))
 *
 * G is the road gradient as a decimal, negative downhill. d is strictly increasing in v whenever mu + G > 0, so a
 * lower bound on distance becomes a bound on speed.
 */
package org.sightline.engine.safety

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt
import org.sightline.engine.G

const val V_MAX = 60.0 // m/s, search ceiling only

/** Deceleration in m/s^2. An uphill grade is not credited; downhill is always charged. */
fun effectiveDecel(mu: Double, grade: Double): Double = G * (mu + min(grade, 0.0))

/** Metres needed to stop from v (m/s). Infinite when the tyres cannot hold the grade. */
fun stoppingDistance(v: Double, t: Double, f: Friction, grade: Double = 0.0): Double {
    require(v.isFinite() && v >= 0) { "speed must be a finite, non-negative number" }
    require(t.isFinite() && t > 0) { "reaction time must be positive" }
    val a = effectiveDecel(f.at(v), grade)
    if (a <= 0) return if (v == 0.0) 0.0 else Double.POSITIVE_INFINITY
    return v * t + v * v / (2 * a)
}

/** Largest v (m/s) whose stopping distance plus margin fits in d. */
fun maxSpeedForDistance(d: Double, t: Double, f: Friction, grade: Double = 0.0, margin: Double = 0.0): Double {
    require(!d.isNaN() && d >= 0 && margin >= 0) { "distance and margin must be non-negative numbers" }
    val usable = d - margin
    if (usable <= 0) return 0.0
    if (f.mu != null) {
        val a = effectiveDecel(f.mu, grade)
        if (a <= 0) return 0.0
        return if (usable.isInfinite()) V_MAX else min(V_MAX, -a * t + sqrt(a * t * (a * t) + 2 * a * usable))
    }
    var lo = 0.0
    var hi = V_MAX // speed-dependent friction: bisection on a monotone function
    if (stoppingDistance(hi, t, f, grade) <= usable) return hi
    repeat(50) {
        val mid = (lo + hi) / 2
        if (stoppingDistance(mid, t, f, grade) <= usable) lo = mid else hi = mid
    }
    return lo
}

/** v = sqrt(g (e + f) / kappa), kappa in 1/m. */
fun maxSpeedForCurvature(kappa: Double, lateralFriction: Double, superelevation: Double = 0.0): Double {
    require(!kappa.isNaN()) { "curvature is NaN" }
    val k = abs(kappa)
    return if (k < 1e-9) V_MAX else min(V_MAX, sqrt(G * max(lateralFriction + superelevation, 0.0) / k))
}
