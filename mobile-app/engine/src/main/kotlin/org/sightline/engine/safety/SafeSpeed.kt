/**
 * Safe-speed recommendation and risk state. The recommendation is the minimum of the speeds each constraint
 * permits, evaluated at the conservative end of that constraint's interval. There are no learned weights.
 */
package org.sightline.engine.safety

import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import org.sightline.engine.fixed
import org.sightline.engine.msToKmh

const val MODERATE_SHARE = 0.85 // above this share of the recommended speed, headroom is thin

enum class Risk { LOW, MODERATE, HIGH, CRITICAL, INSUFFICIENT }

data class SafetyInputs(
    val rho: Double?,            // 1/m, inverse clear distance; null when perception could not produce it
    val kappa: Double?,          // 1/m
    val mountHeight: Double,
    val friction: Friction,
    val reactionTime: Double,
    val grade: Double,
    val marginM: Double,
    val lateralFriction: Double,
    val superelevation: Double,
    val speedCap: Double,        // m/s
    val capLabel: String,
)

class SafetyResult(
    val valid: Boolean,
    val speed: Double?,          // m/s, conservative recommendation
    val point: Double?,          // m/s, the same calculation without uncertainty margins
    val dLower: Double?,
    val vSight: Double?,
    val vCurve: Double?,
    val limiting: String,
    val reasons: List<String>,
)

fun recommend(x: SafetyInputs, m: Margins): SafetyResult {
    if (x.rho == null || !x.rho.isFinite() || x.rho < 0) {
        return SafetyResult(false, null, null, null, null, null, "none", listOf("Clear distance could not be estimated."))
    }
    fun stop(d: Double) = maxSpeedForDistance(d, x.reactionTime, x.friction, x.grade, x.marginM)
    val dLower = 1 / m.rhoUpper(x.rho, x.mountHeight)
    val vSight = stop(dLower)
    var limiting = "sight distance"
    var speed = vSight
    if (x.speedCap < speed) { limiting = x.capLabel; speed = x.speedCap }
    var point = min(stop(if (x.rho == 0.0) Double.POSITIVE_INFINITY else 1 / x.rho), x.speedCap)
    val reasons = ArrayList<String>()
    var vCurve: Double? = null
    if (x.kappa == null || !x.kappa.isFinite()) {
        // Unknown curvature is not a straight road. It is reported as unchecked.
        reasons.add("Curvature could not be estimated, so no bend limit was applied.")
    } else {
        vCurve = maxSpeedForCurvature(m.kappaUpper(x.kappa), x.lateralFriction, x.superelevation)
        if (vCurve < speed) { limiting = "road curvature"; speed = vCurve }
        point = min(point, maxSpeedForCurvature(x.kappa, x.lateralFriction, x.superelevation))
    }
    return SafetyResult(true, speed, max(point, speed), dLower, vSight, vCurve, limiting, reasons)
}

/**
 * Risk state from three comparisons.
 * critical: faster than even the best-guess estimate supports
 * high:     faster than the conservative bound supports
 * moderate: within 15 % of the conservative bound
 */
fun classify(v: Double?, r: SafetyResult): Pair<Risk, String> {
    if (v == null) return Risk.INSUFFICIENT to "Vehicle speed is unknown, so risk was not assessed."
    require(v.isFinite() && v >= 0) { "speed must be a finite, non-negative number" }
    if (!r.valid || r.speed == null || r.point == null) return Risk.INSUFFICIENT to "Perception was not reliable enough to assess risk."
    // limits round down, as everywhere else; the vehicle speed rounds to nearest
    fun limit(s: Double) = "${floor(msToKmh(s) + 1e-6).toInt()} km/h"
    val now = "${fixed(msToKmh(v))} km/h"
    return when {
        v > r.point -> Risk.CRITICAL to "$now is above ${limit(r.point)}, the speed supported by the best estimate before any uncertainty margin. Limiting factor: ${r.limiting}."
        v > r.speed -> Risk.HIGH to "$now is above the conservative limit of ${limit(r.speed)}. Limiting factor: ${r.limiting}."
        v > MODERATE_SHARE * r.speed -> Risk.MODERATE to "$now is close to the conservative limit of ${limit(r.speed)}."
        else -> Risk.LOW to "$now is below the conservative limit of ${limit(r.speed)}."
    }
}
