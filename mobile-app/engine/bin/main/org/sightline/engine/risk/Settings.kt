/** Every engineering assumption in one place, editable in the app and stored with each session. */
package org.sightline.engine.risk

import kotlin.math.max
import kotlin.math.tan
import kotlinx.serialization.Serializable
import org.sightline.engine.clip
import org.sightline.engine.kmhToMs
import org.sightline.engine.safety.Friction
import org.sightline.engine.safety.SafetyInputs
import org.sightline.engine.vision.Camera

@Serializable
data class EngineSettings(
    // camera
    val cameraHeightM: Double = 1.3,          // from the road surface to the lens
    val longSideFovDeg: Double = 70.0,        // what the lens sees along the long side of the picture
    val tiltDownDeg: Double = 0.0,            // how far the camera looks below the horizontal
    val horizonAuto: Boolean = true,          // refine the horizon from lane lines
    val cameraCalibrated: Boolean = false,    // the user measured height and lens
    // vehicle and driver
    val reactionTimeS: Double = 2.5,          // IRC 73-2023 clause 5.3.2
    val friction: String = "irc66",
    val customMu: Double? = null,
    val grade: Double = 0.0,                  // decimal, negative downhill
    val lateralFriction: Double = 0.15,       // design side friction in bends, IRC 73-2023
    val superelevation: Double = 0.0,
    val standstillMarginM: Double = 5.0,
    // decision
    val alpha: Double = 0.1,                  // share of frames allowed to exceed the bound on calibration data
    val domainInflation: Double = 1.5,        // extra margin because the camera and roads differ from KITTI
    val minConfidence: Double = 0.8,          // required mean road score along the corridor
    val postedLimitKmh: Double? = null,       // entered by the user, never read from signs
    val speedCeilingKmh: Double = 80.0,
    val fallbackKmh: Double = 30.0,           // cap on advice held for up to three seconds when the road is lost
    val nightRangeM: Double = 40.0,           // assumed dipped-beam range
    val lightMode: String = "auto",           // auto, day or night
) {
    /** The first thing wrong with these values, or null. */
    fun problem(): String? {
        for (l in LIMITS) {
            val v = l.read(this) ?: continue
            if (!v.isFinite() || v < l.low || v > l.high) return "${l.name} must be between ${l.low} and ${l.high}."
        }
        if (friction == "custom" && customMu == null) return "Your own friction value is missing."
        if (friction != "custom" && Friction.SCENARIOS.none { it.key == friction }) return "The road surface is unknown."
        if (lightMode !in listOf("auto", "day", "night")) return "The light setting is unknown."
        return null
    }

    /** The camera for pictures of this size. The long side keeps its field of view when the phone is turned. */
    fun camera(width: Int, height: Int): Camera {
        val f = Camera.focal(max(width, height), longSideFovDeg)
        val horizon = 0.5 - f * tan(Math.toRadians(tiltDownDeg)) / height
        return Camera.of(width, height, f, cameraHeightM, clip(horizon, 0.1, 0.9))
    }

    fun resolveFriction(): Friction = Friction.resolve(friction, customMu)

    fun safetyInputs(rho: Double?, kappa: Double?, surface: Friction = resolveFriction()): SafetyInputs {
        val posted = postedLimitKmh != null && postedLimitKmh <= speedCeilingKmh
        return SafetyInputs(rho, kappa, cameraHeightM, surface, reactionTimeS, grade, standstillMarginM, lateralFriction, superelevation,
            kmhToMs(if (posted) postedLimitKmh else speedCeilingKmh), if (posted) "posted limit" else "configured ceiling")
    }

    class Limit(val name: String, val low: Double, val high: Double, val read: (EngineSettings) -> Double?)

    companion object {
        val LIMITS = listOf(
            Limit("Lens height", 0.5, 4.0) { it.cameraHeightM },
            Limit("Field of view", 20.0, 150.0) { it.longSideFovDeg },
            Limit("Camera tilt", -15.0, 15.0) { it.tiltDownDeg },
            Limit("Reaction time", 0.5, 5.0) { it.reactionTimeS },
            Limit("Friction", 0.05, 0.9) { it.customMu },
            Limit("Gradient", -0.25, 0.25) { it.grade },
            Limit("Side friction", 0.05, 0.5) { it.lateralFriction },
            Limit("Superelevation", 0.0, 0.1) { it.superelevation },
            Limit("Gap left after stopping", 0.0, 30.0) { it.standstillMarginM },
            Limit("Allowed share of misses", 0.04, 0.4) { it.alpha },
            Limit("Extra margin", 1.0, 4.0) { it.domainInflation },
            Limit("Required road score", 0.5, 0.94) { it.minConfidence },
            Limit("Posted limit", 10.0, 130.0) { it.postedLimitKmh },
            Limit("Highest advice", 20.0, 120.0) { it.speedCeilingKmh },
            Limit("Advice while the road is lost", 5.0, 60.0) { it.fallbackKmh },
            Limit("Headlight range", 10.0, 150.0) { it.nightRangeM },
        )
    }
}
