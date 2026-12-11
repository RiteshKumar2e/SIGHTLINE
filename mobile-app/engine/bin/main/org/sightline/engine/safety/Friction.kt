/**
 * Tyre-road friction scenarios. Friction is NOT inferred from the image: the user declares a scenario and the
 * interface shows it as an assumption.
 */
package org.sightline.engine.safety

import org.sightline.engine.fixed
import org.sightline.engine.interp

// IRC 66-1976, Table 1: design coefficient of longitudinal friction by speed (km/h).
// IRC 73-2023, clause 5.3.4, keeps the same range (0.40 at 20 km/h to 0.35 at 100 km/h).
private val IRC66_SPEED = doubleArrayOf(20.0, 25.0, 30.0, 40.0, 50.0, 60.0, 65.0, 80.0, 100.0)
private val IRC66_MU = doubleArrayOf(0.4, 0.4, 0.4, 0.38, 0.37, 0.36, 0.36, 0.35, 0.35)

/** mu null: speed-dependent IRC 66 table. */
class Friction(val key: String, val label: String, val mu: Double?, val source: String) {
    fun at(v: Double): Double = mu ?: interp(v * 3.6, IRC66_SPEED, IRC66_MU)

    companion object {
        val SCENARIOS = listOf(
            Friction("irc66", "IRC design values (0.40 to 0.35)", null, "IRC 66-1976 Table 1, range kept in IRC 73-2023"),
            Friction("wet_worn", "Wet or worn surface (0.25)", 0.25, "Engineering assumption, below the IRC design values"),
            Friction("loose", "Loose gravel, mud or silt (0.20)", 0.2, "Engineering assumption, below the IRC design values"),
        )

        fun resolve(key: String, customMu: Double? = null): Friction {
            if (key == "custom") {
                require(customMu != null && customMu in 0.05..0.9) { "custom friction must be between 0.05 and 0.9" }
                return Friction(key, "Value you entered (${fixed(customMu, 2)})", customMu, "Entered by the user")
            }
            return requireNotNull(SCENARIOS.find { it.key == key }) { "unknown friction scenario '$key'" }
        }
    }
}
