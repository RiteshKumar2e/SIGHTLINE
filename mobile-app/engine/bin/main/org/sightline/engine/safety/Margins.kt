/**
 * One-sided split-conformal margins in inverse distance.
 *
 * For a flat-ground camera, rho = 1/d is nearly linear in image row, so pitch, horizon and segmentation errors act
 * on rho almost additively. Calibration scores are s = h (rho_true - rho_hat), the equivalent pitch error in
 * radians. With q the ceil((n+1)(1-alpha))-th smallest score, d_true >= 1 / (rho_hat + q/h) holds with probability
 * at least 1 - alpha when calibration and use are exchangeable. On unseen recordings they were not: see `check`.
 */
package org.sightline.engine.safety

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
class Scores(val scores_theta_rad: DoubleArray, val scores_kappa_per_m: DoubleArray)

@Serializable
class Check(val target: Double, val held: Double, val low: Double, val high: Double)

@Serializable
class CalibrationData(val source: String, val check: Check? = null, val scores_theta_rad: DoubleArray, val scores_kappa_per_m: DoubleArray, val fast: Scores)

/** Finite-sample-corrected upper quantile. Infinite when there are too few scores for alpha. */
fun conformalQuantile(scores: DoubleArray, alpha: Double): Double {
    require(scores.isNotEmpty() && alpha > 0 && alpha < 1) { "need scores and 0 < alpha < 1" }
    require(scores.all { it.isFinite() }) { "scores must be finite" }
    val k = ceil((scores.size + 1) * (1 - alpha) - 1e-9).toInt()
    return if (k > scores.size) Double.POSITIVE_INFINITY else scores.sortedArray()[k - 1]
}

class Margins(
    val qTheta: Double, // radians
    val qKappa: Double, // 1/m
    val inflation: Double,
    val calibrated: Boolean,
    val source: String,
    val n: Int,
    val check: Check? = null,
) {
    fun rhoUpper(rho: Double, mountHeight: Double): Double {
        require(rho.isFinite() && rho >= 0) { "inverse distance must be finite and non-negative" }
        return rho + inflation * qTheta / mountHeight
    }

    fun kappaUpper(kappa: Double): Double = abs(kappa) + inflation * qKappa

    /** Even an apparently endless road is credited with at most this distance. */
    fun ceiling(mountHeight: Double): Double = mountHeight / (inflation * qTheta)

    companion object {
        val NONE = Margins(1e-9, 0.0, 1.0, false, "no margin requested", 0)
        private val json = Json { ignoreUnknownKeys = true }
        private val DATA by lazy {
            runCatching { Margins::class.java.getResourceAsStream("/calibration.json")!!.use { json.decodeFromString<CalibrationData>(it.readBytes().decodeToString()) } }
        }

        /** Splits alpha equally between sight distance and curvature (union bound). `fast`: the networks the phone runs. */
        fun load(alpha: Double, inflation: Double, fast: Boolean = true, data: CalibrationData? = null): Margins {
            require(inflation >= 1) { "inflation below 1 would shrink a calibrated margin" }
            return try {
                val d = data ?: DATA.getOrThrow()
                var t = conformalQuantile(d.scores_theta_rad, alpha / 2)
                var k = conformalQuantile(d.scores_kappa_per_m, alpha / 2)
                if (fast) { // its own scores, but a cheaper mode never earns a smaller margin
                    t = max(t, conformalQuantile(d.fast.scores_theta_rad, alpha / 2))
                    k = max(k, conformalQuantile(d.fast.scores_kappa_per_m, alpha / 2))
                }
                require(t.isFinite() && k.isFinite()) { "too few calibration scores for this alpha" }
                // a negative quantile would mean extending the estimate; never do that
                Margins(max(t, 1e-4), max(k, 0.0), inflation, true, d.source, d.scores_theta_rad.size, d.check)
            } catch (e: Exception) {
                // about 1 degree of pitch and a 250 m radius
                Margins(0.0175, 0.004, inflation, false, "hand-set fallback (${e.message})", 0)
            }
        }
    }
}
