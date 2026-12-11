package org.sightline.mobile.perf

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.Debug
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock

class Health(val cpuPercent: Double?, val memoryMb: Double, val batteryPercent: Int?, val batteryC: Double?, val charging: Boolean, val thermal: Int?)

/** What Android says about load, heat and battery. Null where a phone does not say. */
class DeviceHealth(private val context: Context) {
    private val power = context.getSystemService(PowerManager::class.java)
    private var cpuAt = Process.getElapsedCpuTime()
    private var wallAt = SystemClock.elapsedRealtime()

    val thermal: Int? get() = if (Build.VERSION.SDK_INT >= 29) power.currentThermalStatus else null
    val saving: Boolean get() = power.isPowerSaveMode

    /** CPU use is this app's share of all cores since the previous call. */
    @Synchronized
    fun read(): Health {
        val cpu = Process.getElapsedCpuTime()
        val wall = SystemClock.elapsedRealtime()
        val share = if (wall - wallAt < 500) null else 100.0 * (cpu - cpuAt) / (wall - wallAt) / Runtime.getRuntime().availableProcessors()
        cpuAt = cpu
        wallAt = wall
        val b: Intent? = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = b?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = b?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val temperature = b?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE) ?: Int.MIN_VALUE
        return Health(share, Debug.getPss() / 1024.0, if (level >= 0 && scale > 0) level * 100 / scale else null,
            if (temperature == Int.MIN_VALUE) null else temperature / 10.0, (b?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0, thermal)
    }
}

fun thermalName(level: Int?): String = when (level) {
    null -> "Not reported by this phone"
    0 -> "Normal"
    1 -> "Slightly warm"
    2 -> "Warm"
    3 -> "Hot"
    else -> "Too hot"
}
