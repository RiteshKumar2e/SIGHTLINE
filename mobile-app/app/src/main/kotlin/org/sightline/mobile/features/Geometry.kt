package org.sightline.mobile.features

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.flowWithLifecycle
import androidx.navigation.NavHostController
import kotlin.math.abs
import org.sightline.engine.fixed
import org.sightline.engine.round
import org.sightline.engine.risk.EngineSettings
import org.sightline.engine.vision.CORRIDOR_HALF
import org.sightline.mobile.App
import org.sightline.mobile.camera.reportedFov
import org.sightline.mobile.design.Body
import org.sightline.mobile.design.Bullets
import org.sightline.mobile.design.Ink
import org.sightline.mobile.design.NumberField
import org.sightline.mobile.design.Overpass
import org.sightline.mobile.design.Page
import org.sightline.mobile.design.Panel
import org.sightline.mobile.design.PlainButton
import org.sightline.mobile.design.Reading
import org.sightline.mobile.design.Rule
import org.sightline.mobile.design.Small
import org.sightline.mobile.design.SwitchRow
import org.sightline.mobile.design.metres
import org.sightline.mobile.location.hasTiltSensor
import org.sightline.mobile.location.tilts

@Composable
fun GeometryScreen(app: App, nav: NavHostController) {
    val model = vm { SettingsModel(app) }
    val settings by model.settings.collectAsStateWithLifecycle()
    val problem by model.problem.collectAsStateWithLifecycle()
    val s by app.monitor.state.collectAsStateWithLifecycle()
    val now by rememberNow(500)
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val e = settings?.engine ?: return Page("Road geometry", nav::popBackStack) { Body("Loading the settings.") }
    val tilt by produceState<Double?>(null, owner) { tilts(context).flowWithLifecycle(owner.lifecycle).collect { value = it } }
    val lens = remember(s.front) { reportedFov(context, s.front) }
    Page("Road geometry", nav::popBackStack) {
        Panel("Seen now") {
            val a = if (s.running) s.adviceAt(now) else null
            val r = s.latest?.takeIf { a?.speedKmh != null }
            if (r == null) Body(if (s.running) a!!.text else "Monitoring is off.")
            else {
                Reading("Clear road", metres(r.clearDistance.value), "Estimated from where the road ends in the picture")
                Reading("Counted on", metres(r.clearDistance.lower), "After the uncertainty margin", strong = true)
                Rule()
                Reading("Radius of the bend", if (r.curveRadius.value != null) metres(r.curveRadius.value) else if (r.pathSource == "none") "Unknown" else "Straight", if (r.pathSource == "none") "No lines or edges to measure it from" else "From ${r.pathSource}. Tight bends read too wide")
                Reading("Horizon", "${fixed(r.horizonShare * 100)} % from the top", if (r.horizonSource == "configured") "From your camera set-up" else "From converging lane lines")
                r.cues.forEach { (name, d) -> Reading(name.replaceFirstChar { it.uppercaseChar() }, metres(d)) }
            }
            if (s.running) Small("Changes below are used the next time monitoring starts.", color = Ink.amber)
        }
        Panel("Camera set-up") {
            Body("Every distance follows from these values. Fix the phone in its holder on level ground first.", Ink.ink2)
            NumberField("Lens height above the road", e.cameraHeightM, "m", 0.5, 4.0, "Measure it. 10 % too low makes every distance 10 % too short") { v -> model.engine { it.copy(cameraHeightM = v!!) } }
            NumberField("Field of view, long side", e.longSideFovDeg, "degrees", 20.0, 150.0, "Phones are often between 65 and 80") { v -> model.engine { it.copy(longSideFovDeg = v!!) } }
            if (lens != null) {
                if (abs(lens - e.longSideFovDeg) > 0.5) PlainButton("Use ${fixed(lens, 1)} degrees, as this phone reports", { model.engine { it.copy(longSideFovDeg = round(lens, 1)) } })
                else Small("This matches what the phone reports for its lens.")
            } else Small("This phone does not report the field of view of its lens.")
            NumberField("Camera looks down by", e.tiltDownDeg, "degrees", -15.0, 15.0, "Negative if it looks up") { v -> model.engine { it.copy(tiltDownDeg = v!!) } }
            val t = tilt
            if (!hasTiltSensor(context)) Small("This phone has no sensor for its tilt.")
            else if (t == null) Small("Hold the phone still to read its tilt.")
            else {
                Reading("Tilt measured now", "${fixed(t, 1)}°", "From the motion sensor, for the back camera. Correct only on level ground")
                PlainButton("Use the measured tilt", { model.engine { it.copy(tiltDownDeg = round(t, 1)) } }, enabled = t in -15.0..15.0)
                if (t !in -15.0..15.0) Small("The phone is not upright enough to look along a road.")
            }
            SwitchRow("Refine the horizon from lane lines", "Uses the point where the lines of your own lane meet", e.horizonAuto) { on -> model.engine { it.copy(horizonAuto = on) } }
            SwitchRow("I measured height and field of view", "Without this, every result is marked as low confidence", e.cameraCalibrated) { on -> model.engine { it.copy(cameraCalibrated = on) } }
            problem?.let { Body(it, Ink.red) }
        }
        Panel("Where distances appear in the picture") {
            Distances(e)
            Small("The lines show flat road at 5, 10, 20 and 40 m for this set-up. In the live picture, a car 10 m ahead should touch the road at the 10 m line.")
        }
        Panel("What this cannot see") {
            Bullets(listOf("Flat ground is assumed. Crests, dips and changing slopes give wrong distances without a warning.", "Gradient and friction are not measured. They are typed or assumed.", "Bends under 300 m radius read too wide, about a third of their true sharpness in our test.", "Distances were never checked against measurements on an Indian road."))
        }
    }
}

/** The set-up as a drawing: it is calculated, so it changes with every value above. */
@Composable
private fun Distances(e: EngineSettings) {
    val measure = rememberTextMeasurer()
    Canvas(Modifier.fillMaxWidth().aspectRatio(16f / 9).background(Ink.viewport).semantics { contentDescription = "Horizon and distance lines for this camera set-up" }) {
        val cam = e.camera(1600, 900)
        val k = size.width / 1600
        val label = TextStyle(fontFamily = Overpass, fontSize = 12.sp, color = Ink.onStage)
        val horizon = cam.horizon.toFloat() * k
        fun x(side: Double, d: Double) = cam.col(side, d).toFloat() * k
        fun y(d: Double) = cam.row(d).toFloat() * k
        val near = 1 / maxOf(cam.rho(900.0), 1e-3)
        if (near < 150) drawPath(Path().apply { moveTo(x(-CORRIDOR_HALF, near), size.height); lineTo(x(-CORRIDOR_HALF, 150.0), y(150.0)); lineTo(x(CORRIDOR_HALF, 150.0), y(150.0)); lineTo(x(CORRIDOR_HALF, near), size.height) }, Ink.logoRoad, style = Stroke(2.dp.toPx()))
        drawLine(Ink.onStage2, Offset(0f, horizon), Offset(size.width, horizon), 1.dp.toPx())
        drawText(measure, "horizon", Offset(8.dp.toPx(), horizon - 18.dp.toPx()), label.copy(color = Ink.onStage2))
        for (d in listOf(5.0, 10.0, 20.0, 40.0)) {
            val row = y(d)
            if (row >= size.height - 2) continue
            drawLine(Ink.logoSight, Offset(x(-2.5, d), row), Offset(x(2.5, d), row), 1.5.dp.toPx())
            drawText(measure, "${fixed(d)} m", Offset(minOf(x(2.5, d) + 6.dp.toPx(), size.width - 40.dp.toPx()), row - 9.dp.toPx()), label)
        }
    }
}
