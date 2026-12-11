package org.sightline.mobile.features

import android.Manifest
import android.content.Intent
import android.hardware.display.DisplayManager
import android.net.Uri
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import org.sightline.engine.fixed
import org.sightline.engine.risk.FrameResult
import org.sightline.engine.risk.Provenance
import org.sightline.engine.risk.STALE_AFTER_MS
import org.sightline.engine.risk.Source
import org.sightline.engine.risk.Severity
import org.sightline.mobile.App
import org.sightline.mobile.data.SpeedSource
import org.sightline.mobile.design.Ink
import org.sightline.mobile.design.MainButton
import org.sightline.mobile.design.Overpass
import org.sightline.mobile.design.PlainButton
import org.sightline.mobile.design.SIcon
import org.sightline.mobile.design.Small
import org.sightline.mobile.design.Tag
import org.sightline.mobile.design.look
import org.sightline.mobile.design.metres
import org.sightline.mobile.monitor.MonitorState

/** Asks for what monitoring needs, then starts. Location is asked for only when its speed is wanted, and may be refused.
 * [then] runs last, because the answer to the question is lost if the asking screen goes away before it. */
@Composable
fun rememberStart(model: MonitorModel, then: () -> Unit = {}): () -> Unit {
    val settings by model.settings.collectAsStateWithLifecycle()
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { model.start(); then() }
    val context = LocalContext.current
    return {
        val wanted = buildList {
            add(Manifest.permission.CAMERA)
            if (settings?.speedSource == SpeedSource.GPS) { add(Manifest.permission.ACCESS_FINE_LOCATION); add(Manifest.permission.ACCESS_COARSE_LOCATION) }
        }.filter { context.checkSelfPermission(it) != android.content.pm.PackageManager.PERMISSION_GRANTED }
        if (wanted.isEmpty()) { model.start(); then() } else ask.launch(wanted.toTypedArray())
    }
}

@Composable
fun LiveScreen(app: App, nav: NavHostController) {
    val model = vm { MonitorModel(app) }
    val s by model.state.collectAsStateWithLifecycle()
    val start = rememberStart(model)
    if (s.running) KeepAwake()
    BoxWithConstraints(Modifier.fillMaxSize().background(Ink.stage).windowInsetsPadding(WindowInsets.safeDrawing)) {
        CompositionLocalProvider(LocalContentColor provides Ink.onStage) {
            if (maxWidth > maxHeight) Row(Modifier.fillMaxSize()) {
                Viewport(app, s, start, Modifier.weight(1f).fillMaxHeight())
                Column(Modifier.widthIn(max = 300.dp).fillMaxHeight()) {
                    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(16.dp), Arrangement.spacedBy(14.dp)) { Readout(app, model, s, start, nav) }
                    Controls(model, s, nav)
                }
            } else Column(Modifier.fillMaxSize()) {
                Viewport(app, s, start, Modifier.weight(1f).fillMaxWidth())
                Column(Modifier.heightIn(max = this@BoxWithConstraints.maxHeight * 0.45f).verticalScroll(rememberScrollState()).padding(16.dp), Arrangement.spacedBy(14.dp)) { Readout(app, model, s, start, nav) }
                Controls(model, s, nav)
            }
        }
    }
}

@Composable
private fun KeepAwake() {
    val window = LocalActivity.current?.window
    DisposableEffect(window) {
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }
}

@Composable
private fun Viewport(app: App, s: MonitorState, start: () -> Unit, modifier: Modifier) {
    val now = rememberNow()
    // changes only when a result arrives or grows old, so the picture is not redrawn four times a second
    val fresh by remember(s.takenAt) { derivedStateOf { s.takenAt != null && now.value - s.takenAt <= STALE_AFTER_MS } }
    Box(modifier.background(Ink.viewport), Alignment.Center) {
        if (s.running && s.source in listOf(Source.STARTING, Source.RUNNING, Source.NO_CAMERA)) {
            val context = LocalContext.current
            val view = remember { PreviewView(context).apply { implementationMode = PreviewView.ImplementationMode.PERFORMANCE; scaleType = PreviewView.ScaleType.FIT_CENTER } }
            val turned = LocalConfiguration.current
            // a half turn from one side to the other changes no size, so the display itself is asked as well
            DisposableEffect(view, turned) {
                val displays = context.getSystemService(DisplayManager::class.java)
                fun turn() { view.display?.let { app.monitor.turn(it.rotation) } }
                val listener = object : DisplayManager.DisplayListener {
                    override fun onDisplayChanged(id: Int) = turn()
                    override fun onDisplayAdded(id: Int) = Unit
                    override fun onDisplayRemoved(id: Int) = Unit
                }
                view.post { turn() }
                displays.registerDisplayListener(listener, null)
                onDispose { displays.unregisterDisplayListener(listener) }
            }
            DisposableEffect(view) {
                app.monitor.show(view.surfaceProvider)
                onDispose { app.monitor.show(null) }
            }
            AndroidView({ view }, Modifier.fillMaxSize().semantics { contentDescription = "Live camera picture" })
            val r = s.latest
            if (r != null && fresh) {
                val measure = rememberTextMeasurer()
                Canvas(Modifier.fillMaxSize()) { overlay(r, s.front, measure) }
            }
        }
        val text = when {
            !s.running && s.source == Source.NO_PERMISSION -> "SIGHTLINE needs the camera to see the road. You can allow it in the settings of this phone."
            !s.running -> "Fix the phone in its holder with a clear view of the road. Start monitoring while the vehicle is standing."
            s.source == Source.STARTING -> "Starting the camera."
            s.source == Source.RUNNING -> null
            else -> s.problem
        }
        if (text != null) Column(Modifier.background(Ink.stage).padding(20.dp).widthIn(max = 420.dp), Arrangement.spacedBy(14.dp), Alignment.CenterHorizontally) {
            Text(text, style = MaterialTheme.typography.bodyLarge, color = Ink.onStage, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            if (s.source == Source.NO_PERMISSION) {
                val context = LocalContext.current
                FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PlainButton("Ask again", start, dark = true)
                    MainButton("Open phone settings", { context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))) }, dark = true)
                }
            } else if (s.running && s.source in listOf(Source.NO_CAMERA, Source.PAUSED)) MainButton("Try again", { app.monitor.resume() }, dark = true)
        }
    }
}

private val LABEL = TextStyle(fontFamily = Overpass, fontSize = 12.sp, color = Ink.onStage)

/** Draws what the analysis saw. Both pictures have the same shape, so one scale and one offset line them up. */
private fun DrawScope.overlay(r: FrameResult, mirrored: Boolean, measure: TextMeasurer) {
    val o = r.overlay
    val k = minOf(size.width / o.width, size.height / o.height)
    val left = (size.width - o.width * k) / 2
    val top = (size.height - o.height * k) / 2
    fun x(v: Double) = left + (if (mirrored) o.width - v else v).toFloat() * k
    fun y(v: Double) = top + v.toFloat() * k
    fun line(p: FloatArray, close: Boolean) = Path().apply {
        for (i in 0 until p.size / 2) { val a = x(p[2 * i].toDouble()); val b = y(p[2 * i + 1].toDouble()); if (i == 0) moveTo(a, b) else lineTo(a, b) }
        if (close) close()
    }
    withTransform({ clipRect(left, top, left + o.width * k, top + o.height * k) }) {
        o.road.forEach { drawPath(line(it, true), Ink.logoRoad.copy(alpha = 0.22f)) }
        o.lanes.forEach { drawPath(line(it, true), Ink.onStage, style = Stroke(1.dp.toPx())) }
        o.corridor.forEach { drawPath(line(it, false), Ink.logoRoad, style = Stroke(2.dp.toPx())) }
        o.lowerRow?.let { row -> // what the advice counts on
            drawLine(Ink.logoSight, Offset(left, y(row)), Offset(left + o.width * k, y(row)), 2.dp.toPx())
            r.clearDistance.lower?.let { drawText(measure, "counted ${fixed(it)} m", Offset(left + 8.dp.toPx(), y(row) + 2.dp.toPx()), LABEL.copy(color = Ink.logoSight)) }
        }
        o.pointRow?.let { drawLine(Ink.onStage2, Offset(left, y(it)), Offset(left + o.width * k, y(it)), 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 10f))) }
        for (b in r.objects) {
            val colour = if (b.inPath) Ink.logoSight else Ink.onStage
            val x1 = minOf(x(b.box.x1), x(b.box.x2))
            val x2 = maxOf(x(b.box.x1), x(b.box.x2))
            drawRect(colour, Offset(x1, y(b.box.y1)), Size(x2 - x1, y(b.box.y2) - y(b.box.y1)), style = Stroke((if (b.inPath) 2.5 else 1.5).dp.toPx()))
            val text = measure.measure("${b.label} ${fixed(b.score, 2)}${b.distanceM?.let { " ${fixed(it)} m" } ?: ""}", LABEL)
            val at = Offset(x1, maxOf(y(b.box.y1) - text.size.height, top))
            drawRect(Ink.stage.copy(alpha = 0.8f), at, Size(text.size.width + 8f, text.size.height.toFloat()))
            drawText(text, topLeft = at + Offset(4f, 0f))
        }
    }
}

@Composable
private fun Readout(app: App, model: MonitorModel, s: MonitorState, start: () -> Unit, nav: NavHostController) {
    val now by rememberNow()
    val unsaved by model.unsaved.collectAsStateWithLifecycle()
    if (!s.running) {
        val settings by model.settings.collectAsStateWithLifecycle()
        Text("Monitoring is off", style = MaterialTheme.typography.titleLarge)
        if (settings?.engine?.cameraCalibrated == false) Small("The lens height and field of view were not measured yet, so every result will be marked as low confidence.", color = Ink.onStage2)
        MainButton("Start monitoring", start, Modifier.fillMaxWidth(), settings != null, "play", dark = true)
        PlainButton("Set up the camera", { nav.navigate("geometry") }, Modifier.fillMaxWidth(), dark = true)
        return
    }
    val a = s.adviceAt(now)
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(16.dp), Alignment.Bottom) {
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
            Small("Advised speed, at most", color = Ink.onStage2)
            if (a.speedKmh == null) Text("No advice", style = MaterialTheme.typography.headlineLarge)
            else Row(verticalAlignment = Alignment.Bottom) {
                Text("${kotlin.math.floor(a.speedKmh!! + 1e-6).toInt()}", style = MaterialTheme.typography.displayLarge)
                Text("km/h", Modifier.padding(start = 6.dp, bottom = 10.dp), style = MaterialTheme.typography.titleMedium, color = Ink.onStage2)
            }
        }
        val v = s.latest?.speed
        Column(Modifier.semantics(mergeDescendants = true) {}, horizontalAlignment = Alignment.End) {
            Small(when (v?.provenance) { Provenance.MEASURED -> "Your speed, GPS"; Provenance.ENTERED -> "Your speed, typed"; else -> "Your speed" }, color = Ink.onStage2)
            Text(v?.value?.let { fixed(it) } ?: "Unknown", style = if (v?.value == null) MaterialTheme.typography.titleLarge else MaterialTheme.typography.displaySmall)
        }
    }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Tag(look(a.state), dark = true)
        if (a.speedKmh != null) Tag(look(a.risk), dark = true)
    }
    val warning = s.open.firstOrNull { it.severity >= Severity.CAUTION && it.key != "perception" }
    if (warning?.detail != a.text) Text(a.text, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = MaterialTheme.typography.bodyMedium)
    warning?.let { e ->
        Row(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }.background(Ink.stage2).padding(12.dp), Arrangement.spacedBy(10.dp)) {
            CompositionLocalProvider(LocalContentColor provides look(e.severity).onDark) { SIcon("risk") }
            Column { Text(e.title, style = MaterialTheme.typography.titleSmall); Small(e.detail, color = Ink.onStage2) }
        }
    }
    s.gps?.let { if (it.speedKmh == null) Small("GPS: ${it.text}", color = Ink.onStage2) }
    val r = s.latest
    if (r != null && a.speedKmh != null) Small("Clear road about ${metres(r.clearDistance.value)}, counted as ${metres(r.clearDistance.lower)}. Limited by ${r.limiting}.", color = Ink.onStage2)
    s.plan?.reason?.takeIf { it.isNotEmpty() }?.let { Small(it, color = Ink.amberOnDark) }
    if (unsaved > 0) Small("$unsaved entries could not be saved on this phone.", color = Ink.badOnDark)
    Small(buildString {
        append("Picture ${s.takenAt?.let { "${fixed((now - it) / 1000.0, 1)} s old" } ?: "not analysed yet"}")
        s.measured.fps?.let { append(", ${fixed(it, 1)} results a second") }
        s.measured.analysis?.let { append(", ${fixed(it.p50)} ms each") }
    }, color = Ink.onStage2)
}

/** Stays in reach below the readout, however much there is to read. */
@Composable
private fun Controls(model: MonitorModel, s: MonitorState, nav: NavHostController) {
    if (s.running) Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        PlainButton("Stop", model::stop, Modifier.weight(1f), icon = "stop", dark = true)
        IconButton(model::switchCamera) { SIcon("flip", description = if (s.front) "Use the back camera" else "Use the front camera") }
        IconButton({ nav.navigate("risk") }) { SIcon("risk", description = "Risk analysis") }
    }
}
