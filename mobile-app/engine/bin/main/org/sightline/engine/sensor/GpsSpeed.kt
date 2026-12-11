/** Whether a GPS reading may be used as the vehicle's speed. A reading that fails a check is never replaced by a guess. */
package org.sightline.engine.sensor

import org.sightline.engine.fixed
import org.sightline.engine.msToKmh

enum class GpsState { OK, NO_PERMISSION, TURNED_OFF, SEARCHING, STALE, INACCURATE, NO_SPEED }

/** One position from the phone. Unknown values are null. `elapsedMs` is on the clock that runs since the phone started. */
class Fix(val elapsedMs: Long, val latitude: Double, val longitude: Double, val accuracyM: Double?, val speedMs: Double?, val speedAccuracyMs: Double?)

class GpsReading(val state: GpsState, val speedKmh: Double?, val text: String)

const val MAX_AGE_MS = 3000L
const val MAX_ERROR_M = 50.0
const val MAX_SPEED_ERROR_MS = 3.0

fun readGps(permitted: Boolean, enabled: Boolean, fix: Fix?, nowMs: Long): GpsReading {
    fun no(state: GpsState, text: String) = GpsReading(state, null, text)
    if (!permitted) return no(GpsState.NO_PERMISSION, "SIGHTLINE may not use the precise location.")
    if (!enabled) return no(GpsState.TURNED_OFF, "Location is turned off on this phone.")
    if (fix == null) return no(GpsState.SEARCHING, "Searching for satellites.")
    val age = nowMs - fix.elapsedMs
    if (age > MAX_AGE_MS || age < -1000) return no(GpsState.STALE, "The last position is ${fixed(age / 1000.0)} s old.")
    if (fix.accuracyM == null || !(fix.accuracyM in 0.0..MAX_ERROR_M)) return no(GpsState.INACCURATE, if (fix.accuracyM == null) "The phone gives no accuracy for its position." else "The position is only known to ${fixed(fix.accuracyM)} m.")
    if (fix.speedMs == null || !fix.speedMs.isFinite() || fix.speedMs < 0) return no(GpsState.NO_SPEED, "The phone reports a position without a speed.")
    if (fix.speedAccuracyMs != null && fix.speedAccuracyMs > MAX_SPEED_ERROR_MS) return no(GpsState.INACCURATE, "The phone rates its speed reading as uncertain.")
    return GpsReading(GpsState.OK, msToKmh(fix.speedMs), "GPS, position within ${fixed(fix.accuracyM)} m")
}

/** Tilt below the horizontal from the gravity sensor, for a lens on the back of the phone. Null while the reading is unusable. */
fun tiltDownDeg(gx: Double, gy: Double, gz: Double): Double? {
    val g = kotlin.math.sqrt(gx * gx + gy * gy + gz * gz)
    if (!(g in 8.0..11.5)) return null // the phone is being moved
    // the back camera looks along -z, and gravity is reported as the upward reaction
    return Math.toDegrees(kotlin.math.asin((gz / g).coerceIn(-1.0, 1.0)))
}
