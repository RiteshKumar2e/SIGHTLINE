package org.sightline.mobile.features

import android.Manifest
import android.content.pm.PackageManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import org.sightline.engine.fixed
import org.sightline.mobile.App
import org.sightline.mobile.data.SpeedSource
import org.sightline.mobile.design.Body
import org.sightline.mobile.design.Ink
import org.sightline.mobile.design.LinkRow
import org.sightline.mobile.design.MainButton
import org.sightline.mobile.design.Page
import org.sightline.mobile.design.Panel
import org.sightline.mobile.design.PlainButton
import org.sightline.mobile.design.Reading
import org.sightline.mobile.design.Rule
import org.sightline.mobile.design.Small
import org.sightline.mobile.design.Tag
import org.sightline.mobile.design.advice
import org.sightline.mobile.design.look
import org.sightline.mobile.ml.NetworkState
import org.sightline.mobile.openTab

@Composable
fun OverviewScreen(app: App, nav: NavHostController) {
    val model = vm { MonitorModel(app) }
    val s by model.state.collectAsStateWithLifecycle()
    val settings by model.settings.collectAsStateWithLifecycle()
    val networks by model.networks.collectAsStateWithLifecycle()
    val last by model.lastSession.collectAsStateWithLifecycle()
    val now by rememberNow(500)
    val start = rememberStart(model) { nav.openTab("live") }
    val context = LocalContext.current
    fun allowed(p: String) = context.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    Page("Overview", brand = true) {
        Text("How fast does the visible road allow?", style = MaterialTheme.typography.headlineMedium)
        Body("SIGHTLINE looks through the camera of this phone, estimates how much clear road lies ahead and works out the speed from which a vehicle can still stop in that distance.", Ink.ink2)
        Panel {
            if (s.running) {
                val a = s.adviceAt(now)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { Tag(look(a.state)); if (a.speedKmh != null) Tag(look(a.risk)) }
                Reading("Advised speed, at most", advice(a.speedKmh), a.text, strong = true)
                MainButton("Open the monitor", { nav.openTab("live") }, Modifier.fillMaxWidth(), icon = "live")
                PlainButton("Stop", model::stop, Modifier.fillMaxWidth(), icon = "stop")
            } else {
                Text("Ready to monitor?", style = MaterialTheme.typography.titleMedium)
                Reading("Camera", if (allowed(Manifest.permission.CAMERA)) "Allowed" else "Will be asked")
                Reading("Networks on this phone", when (val n = networks) { is NetworkState.Failed -> "Damaged"; is NetworkState.Ready -> "Loaded"; NetworkState.Loading -> "Loading"; else -> "Checked at start" },
                    (networks as? NetworkState.Failed)?.message)
                Reading("Lens height and view", if (settings?.engine?.cameraCalibrated == true) "Measured" else "Not measured", if (settings?.engine?.cameraCalibrated == true) null else "Results are marked as low confidence")
                Reading("Your speed", when (settings?.speedSource) {
                    SpeedSource.GPS -> if (allowed(Manifest.permission.ACCESS_FINE_LOCATION)) "GPS" else "GPS, will be asked"
                    SpeedSource.ENTERED -> settings?.enteredSpeedKmh?.let { "${fixed(it)} km/h, typed" } ?: "Nothing typed"
                    SpeedSource.NONE -> "Not used"
                    null -> "Loading"
                })
                MainButton("Start monitoring", start, Modifier.fillMaxWidth(), settings != null, "play")
                PlainButton("Set up the camera", { nav.navigate("geometry") }, Modifier.fillMaxWidth(), icon = "geometry")
            }
        }
        last?.let {
            Panel("Last session") {
                SessionFacts(it)
                Rule()
                LinkRow("Open this session") { nav.navigate("session/${it.id}") }
            }
        }
        Panel("Before you rely on it") {
            Body("This is a research prototype. It does not brake or steer, it misses obstacles, and its safety margin did not reach its target in our own test. Never operate the phone while driving.")
            LinkRow("What it cannot do") { nav.navigate("about") }
        }
        Small("Everything runs on this phone. The app has no internet permission.")
    }
}

@Composable
fun MoreScreen(nav: NavHostController) = Page("More") {
    Panel {
        LinkRow("Risk analysis", "Why the current advice is what it is", "risk") { nav.navigate("risk") }
        Rule()
        LinkRow("Road geometry", "Camera set-up, distances and bends", "geometry") { nav.navigate("geometry") }
        Rule()
        LinkRow("Reports", "Files made from your sessions", "reports") { nav.navigate("reports") }
    }
    Panel {
        LinkRow("Settings", "Speed, road, sounds, privacy", "settings") { nav.navigate("settings") }
        Rule()
        LinkRow("About", "Limits, networks, licences", "about") { nav.navigate("about") }
    }
}
