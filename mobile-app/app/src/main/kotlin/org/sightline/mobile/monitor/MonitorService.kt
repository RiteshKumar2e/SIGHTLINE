package org.sightline.mobile.monitor

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.Log
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import org.sightline.mobile.App
import org.sightline.mobile.alerts.RUNNING_ID

/** Keeps Android from ending the app while it monitors, and shows the notification that says so. Does no work itself. */
class MonitorService : LifecycleService() {
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        val app = application as App
        if (intent?.action == STOP) {
            app.monitor.stop()
            return START_NOT_STICKY
        }
        val located = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val type = if (Build.VERSION.SDK_INT < 30) 0 else ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA or (if (located) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0)
        try {
            ServiceCompat.startForeground(this, RUNNING_ID, app.notifier.running("The camera is in use. Nothing is recorded as a picture."), type)
        } catch (e: RuntimeException) { // Android refuses when the app is no longer in front
            Log.w("MonitorService", "no foreground service", e)
            stopSelf()
        }
        if (!app.monitor.running) stopSelf()
        return START_NOT_STICKY // after an unexpected end, the user starts monitoring again
    }

    companion object {
        const val STOP = "org.sightline.mobile.STOP"
        fun start(c: Context) = runCatching { ContextCompat.startForegroundService(c, Intent(c, MonitorService::class.java)) }.onFailure { Log.w("MonitorService", "not started", it) }
        fun stop(c: Context) { c.stopService(Intent(c, MonitorService::class.java)) }
    }
}
