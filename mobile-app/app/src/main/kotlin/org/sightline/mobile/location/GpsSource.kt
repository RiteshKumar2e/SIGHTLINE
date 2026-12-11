package org.sightline.mobile.location

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Looper
import android.os.SystemClock
import androidx.core.content.ContextCompat
import org.sightline.engine.sensor.Fix
import org.sightline.engine.sensor.GpsReading
import org.sightline.engine.sensor.readGps

/** Satellite positions from Android's own location service. Google Play services are not needed. */
class GpsSource(private val context: Context) : LocationListener {
    private val manager = context.getSystemService(LocationManager::class.java)
    private var listening = false
    @Volatile var fix: Fix? = null
        private set

    private val permitted get() = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    private val available get() = manager?.allProviders?.contains(LocationManager.GPS_PROVIDER) == true

    /** Safe to call again after a permission was given. */
    @SuppressLint("MissingPermission")
    fun start() {
        if (listening || !permitted || !available) return
        try {
            manager!!.requestLocationUpdates(LocationManager.GPS_PROVIDER, 500, 0f, this, Looper.getMainLooper())
            listening = true
        } catch (_: SecurityException) { /* withdrawn a moment ago; read() says so */ }
    }

    fun stop() {
        if (listening) manager?.removeUpdates(this)
        listening = false
        fix = null
    }

    /** What may be said about the vehicle's speed at this moment. Starts listening if the permission came later. */
    fun read(): GpsReading {
        start()
        if (!permitted && listening) stop()
        return readGps(permitted, available && manager!!.isProviderEnabled(LocationManager.GPS_PROVIDER), fix, SystemClock.elapsedRealtime())
    }

    override fun onLocationChanged(l: Location) {
        fix = Fix(
            elapsedMs = l.elapsedRealtimeNanos / 1_000_000, latitude = l.latitude, longitude = l.longitude,
            accuracyM = if (l.hasAccuracy()) l.accuracy.toDouble() else null,
            speedMs = if (l.hasSpeed()) l.speed.toDouble() else null,
            speedAccuracyMs = if (l.hasSpeedAccuracy()) l.speedAccuracyMetersPerSecond.toDouble() else null,
        )
    }
    override fun onProviderDisabled(provider: String) { fix = null }
    override fun onProviderEnabled(provider: String) = Unit
    @Deprecated("Needed below Android 10") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
}
