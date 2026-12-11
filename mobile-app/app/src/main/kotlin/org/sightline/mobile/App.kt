package org.sightline.mobile

import android.app.Application
import org.sightline.mobile.alerts.Notifier
import org.sightline.mobile.alerts.Sounder
import org.sightline.mobile.data.Database
import org.sightline.mobile.data.Store
import org.sightline.mobile.location.GpsSource
import org.sightline.mobile.ml.Networks
import org.sightline.mobile.monitor.Monitor
import org.sightline.mobile.perf.DeviceHealth
import org.sightline.mobile.reports.ReportWriter

/** Everything the screens need, created once. Written out by hand, so no dependency-injection library is needed. */
class App : Application() {
    val store by lazy { Store(Database.open(this)) }
    val networks by lazy { Networks(assets) }
    val gps by lazy { GpsSource(this) }
    val health by lazy { DeviceHealth(this) }
    val notifier by lazy { Notifier(this) }
    val reports by lazy { ReportWriter(this, store) }
    val sounder by lazy { Sounder(this) }
    val monitor by lazy { Monitor(this, store, networks, gps, health, sounder, notifier) }

    override fun onCreate() {
        super.onCreate()
        notifier.createChannels()
        monitor.watchAppVisibility()
    }
}
