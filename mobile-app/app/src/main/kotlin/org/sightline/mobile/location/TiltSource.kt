package org.sightline.mobile.location

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import org.sightline.engine.sensor.tiltDownDeg

/** How far the back camera looks below the horizontal, smoothed. Null while the phone moves. Meant for a standing vehicle. */
fun tilts(context: Context): Flow<Double?> = callbackFlow {
    val m = context.getSystemService(SensorManager::class.java)
    val sensor = m.getDefaultSensor(Sensor.TYPE_GRAVITY) ?: m.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    val listener = object : SensorEventListener {
        private var mean: Double? = null
        override fun onSensorChanged(e: SensorEvent) {
            val t = tiltDownDeg(e.values[0].toDouble(), e.values[1].toDouble(), e.values[2].toDouble())
            mean = if (t == null) null else mean?.let { it + 0.1 * (t - it) } ?: t
            trySend(mean)
        }
        override fun onAccuracyChanged(s: Sensor?, accuracy: Int) = Unit
    }
    if (sensor == null) trySend(null) else m.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_UI)
    awaitClose { m.unregisterListener(listener) }
}

fun hasTiltSensor(context: Context): Boolean = context.getSystemService(SensorManager::class.java).let { it.getDefaultSensor(Sensor.TYPE_GRAVITY) ?: it.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) } != null
