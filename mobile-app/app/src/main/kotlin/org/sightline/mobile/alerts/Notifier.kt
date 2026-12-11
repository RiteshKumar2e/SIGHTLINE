package org.sightline.mobile.alerts

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import org.sightline.engine.risk.RoadEvent
import org.sightline.mobile.MainActivity
import org.sightline.mobile.R
import org.sightline.mobile.monitor.MonitorService

const val RUNNING_ID = 1
private const val WARNING_ID = 2
private const val RUNNING = "running"
private const val WARNINGS = "warnings"

class Notifier(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)

    fun createChannels() {
        manager.createNotificationChannel(NotificationChannel(RUNNING, "Monitoring is running", NotificationManager.IMPORTANCE_LOW).apply { description = "Shown for as long as SIGHTLINE uses the camera" })
        // the app makes its own sound, at the level chosen in Settings
        manager.createNotificationChannel(NotificationChannel(WARNINGS, "Road warnings", NotificationManager.IMPORTANCE_HIGH).apply { description = "Warnings while another app is in front"; setSound(null, null) })
    }

    private fun open() = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java).putExtra(MainActivity.OPEN, "live"), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun running(text: String): Notification = NotificationCompat.Builder(context, RUNNING)
        .setSmallIcon(R.drawable.ic_notification).setContentTitle("SIGHTLINE is monitoring").setContentText(text)
        .setOngoing(true).setSilent(true).setContentIntent(open()).setCategory(NotificationCompat.CATEGORY_SERVICE)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .addAction(0, "Stop", PendingIntent.getService(context, 1, Intent(context, MonitorService::class.java).setAction(MonitorService.STOP), PendingIntent.FLAG_IMMUTABLE)).build()

    fun updateRunning(text: String) = manager.notify(RUNNING_ID, running(text))

    /** One warning at a time: a newer one replaces the older. */
    fun warn(e: RoadEvent) {
        if (!manager.areNotificationsEnabled()) return
        manager.notify(WARNING_ID, NotificationCompat.Builder(context, WARNINGS).setSmallIcon(R.drawable.ic_notification).setContentTitle(e.title).setContentText(e.detail)
            .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_STATUS).setAutoCancel(true).setTimeoutAfter(15_000).setContentIntent(open()).build())
    }

    fun clearWarning() = manager.cancel(WARNING_ID)
}
