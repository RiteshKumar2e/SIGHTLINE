package org.sightline.mobile.features

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import org.sightline.engine.ml.Models
import org.sightline.engine.ml.defaultThreads
import org.sightline.mobile.App
import org.sightline.mobile.design.Body
import org.sightline.mobile.design.Bullets
import org.sightline.mobile.design.Page
import org.sightline.mobile.design.Panel
import org.sightline.mobile.design.Reading
import org.sightline.mobile.design.Rule
import org.sightline.mobile.design.Small
import org.sightline.mobile.ml.NetworkState

@Composable
fun AboutScreen(app: App, nav: NavHostController) {
    val networks by app.networks.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    Page("About", nav::popBackStack) {
        Panel("SIGHTLINE") {
            Body("A research prototype for rural roads in India. It shows how a safe speed can follow from the road that is actually visible, with its uncertainty stated. It is not a driver assistance system, has no certification and controls nothing in the vehicle.")
            Reading("Version", context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "Unknown")
        }
        Panel("Using it safely") {
            Bullets(listOf("Try it first in a parked vehicle or on private ground.", "Fix the phone where it blocks neither your view nor an airbag.", "Start and stop it while standing. A passenger should watch it, not the driver.", "The driver decides the speed. The absence of a warning means nothing."))
        }
        Panel("What it cannot do") {
            MarginNote()
            Bullets(listOf(
                "It misses obstacles, and people most of all: the small detector on this phone found 6 of 27 people and 13 of 42 cyclists in our test.",
                "It does not know potholes, speed breakers, debris, carts or auto-rickshaws.",
                "It was never checked against measured distances in India, and these small networks were not checked against measured distances at all.",
                "On unmarked mountain roads it often recognises no road, and then gives no advice.",
                "Advice comes a moment late. At 60 km/h a vehicle covers 17 m in one second.",
                "Fog, rain, darkness and glare can make it wrong without a warning.",
            ))
        }
        Panel("Networks on this phone") {
            Small(when (val n = networks) {
                is NetworkState.Ready -> "Loaded and checked. ${n.loadMs.values.sum()} ms, ${defaultThreads()} threads, processor only."
                is NetworkState.Failed -> n.message
                NetworkState.Loading -> "Loading."
                NetworkState.Idle -> "Loaded and checked when monitoring starts."
            })
            Models.ALL.forEach { m ->
                Rule()
                Reading(m.role, m.license, m.version)
                Small("Trained on ${m.trainedOn}. ${m.caveat}")
                Small("SHA-256 ${m.sha256.take(16)}")
            }
        }
        Panel("Privacy") {
            Bullets(listOf("No internet permission: the app cannot send anything.", "Pictures are analysed in memory and never stored.", "Readings and events stay in this app and are not part of phone backups.", "Positions are kept only if you switch that on."))
        }
        Panel("Licences") {
            Bullets(listOf("YOLOP: MIT. YOLOX: Apache 2.0.", "ONNX Runtime: MIT.", "Kotlin, Compose, CameraX and Room: Apache 2.0.", "Overpass and Overpass Mono: SIL Open Font License 1.1."))
        }
    }
}
