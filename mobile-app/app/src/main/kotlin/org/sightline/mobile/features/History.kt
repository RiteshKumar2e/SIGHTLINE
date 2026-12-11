package org.sightline.mobile.features

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import org.sightline.engine.fixed
import org.sightline.engine.risk.Evidence
import org.sightline.engine.risk.OutputState
import org.sightline.engine.risk.Severity
import org.sightline.engine.safety.Risk
import org.sightline.mobile.App
import org.sightline.mobile.data.ReadingRow
import org.sightline.mobile.data.SessionRow
import org.sightline.mobile.data.json
import org.sightline.mobile.design.Body
import org.sightline.mobile.design.Ink
import org.sightline.mobile.design.LinkRow
import org.sightline.mobile.design.MainButton
import org.sightline.mobile.design.Overpass
import org.sightline.mobile.design.Page
import org.sightline.mobile.design.Panel
import org.sightline.mobile.design.PlainButton
import org.sightline.mobile.design.Reading
import org.sightline.mobile.design.Rule
import org.sightline.mobile.design.Small
import org.sightline.mobile.design.advice
import org.sightline.mobile.design.look
import org.sightline.mobile.design.millis
import org.sightline.mobile.openTab
import org.sightline.mobile.perf.thermalName

fun lengthOf(s: SessionRow): String {
    val sec = ((s.endedAt ?: s.startedAt) - s.startedAt) / 1000
    return if (sec < 60) "$sec s" else if (sec < 3600) "${sec / 60} min ${sec % 60} s" else "${sec / 3600} h ${sec % 3600 / 60} min"
}

@Composable
fun SessionFacts(s: SessionRow) {
    Reading("Started", dateOf(s.startedAt))
    Reading("Length", lengthOf(s), if (s.interrupted) "The app was closed before monitoring was stopped" else null)
    Reading("Lowest advised speed", advice(s.lowestAdviceKmh))
    Reading("Events", "${s.events}")
}

@Composable
fun HistoryScreen(app: App, nav: NavHostController) {
    val model = vm { HistoryModel(app) }
    val list by model.sessions.collectAsStateWithLifecycle()
    Page("History") {
        val rows = list
        if (rows == null) Body("Loading the sessions.")
        else if (rows.isEmpty()) Panel {
            Body("There are no sessions yet. Each time you monitor, the readings and events are kept here, on this phone only. Pictures are never kept.")
            MainButton("Open the monitor", { nav.openTab("live") }, icon = "live")
        } else Panel {
            rows.forEachIndexed { i, s ->
                if (i > 0) Rule()
                LinkRow(dateOf(s.startedAt), "${lengthOf(s)}, ${s.events} events, ${if (s.lowestAdviceKmh == null) "no advice given" else "lowest advice ${advice(s.lowestAdviceKmh)}"}${if (s.interrupted) ", interrupted" else ""}") { nav.navigate("session/${s.id}") }
            }
        }
    }
}

@Composable
fun SessionScreen(app: App, nav: NavHostController, id: Long) {
    val model = vm("session$id") { SessionModel(app, id) }
    val session by model.session.collectAsStateWithLifecycle()
    val events by model.events.collectAsStateWithLifecycle()
    val readings by model.readings.collectAsStateWithLifecycle()
    val performance by model.performance.collectAsStateWithLifecycle()
    val message by model.message.collectAsStateWithLifecycle()
    var asking by remember { mutableStateOf(false) }
    Page("Session", nav::popBackStack) {
        val s = session ?: return@Page Body("This session is no longer on this phone.")
        Panel("Summary") {
            SessionFacts(s)
            Reading("Typical advised speed", advice(s.medianAdviceKmh))
            Reading("Pictures analysed", "${s.analysed}", "${s.valid} supported a speed, ${s.failed} failed")
        }
        if (readings.size > 1) Panel("Advice and your speed") {
            Chart(readings)
            Small("Teal: advised speed. Yellow: your speed. A gap means there was no advice or no speed at that moment.")
        }
        val risks = remember(s.risks) { runCatching { json.decodeFromString<Map<String, Int>>(s.risks) }.getOrDefault(emptyMap()) }
        if (risks.isNotEmpty()) Panel("Risk over all analysed pictures") {
            val total = risks.values.sum()
            Risk.entries.forEach { r -> risks[r.name]?.let { Reading(look(r).text, "${fixed(100.0 * it / total)} %", "$it pictures") } }
        }
        Panel("Events") {
            if (events.isEmpty()) Body("No event was recorded.")
            events.forEachIndexed { i, e ->
                if (i > 0) Rule()
                EventItem(Severity.valueOf(e.severity), e.title, e.detail, e.startedAt, e.updatedAt, e.stage, e.confidence, remember(e.evidence) { runCatching { json.decodeFromString<Evidence>(e.evidence) }.getOrDefault(Evidence(0, OutputState.INSUFFICIENT_DATA)) })
            }
        }
        Panel("How this phone performed") {
            Reading("Time for one picture", millis(s.medianAnalysisMs), "Slowest 5 %: ${millis(s.slowAnalysisMs)}")
            Reading("Camera to result", millis(s.medianDelayMs))
            Reading("Pictures let go while busy", "${s.dropped} of ${s.received}")
            performance.lastOrNull()?.let { p ->
                Reading("Share of the processor", performance.mapNotNull { it.cpuPercent }.takeIf { it.isNotEmpty() }?.let { "${fixed(it.average())} %" } ?: "Unknown", "All cores together")
                Reading("Highest memory use", performance.mapNotNull { it.memoryMb }.maxOrNull()?.let { "${fixed(it)} MB" } ?: "Unknown")
                Reading("Heat at the end", thermalName(p.thermal), p.batteryC?.let { "Battery ${fixed(it, 1)}° C" })
            }
            if (s.batteryStart != null && s.batteryEnd != null) Reading("Battery", "${s.batteryStart} % to ${s.batteryEnd} %", "The whole phone, not only this app")
        }
        message?.let { Body(it) } // above the buttons, where it is seen
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            MainButton("Make a PDF report", { model.report("pdf") }, icon = "reports")
            PlainButton("Make a table (CSV)", { model.report("csv") })
            PlainButton("Delete session", { asking = true }, icon = "trash")
        }
    }
    if (asking) Ask("Delete this session?", "Its readings, events and reports are removed from this phone. This cannot be undone.", "Delete", { asking = false }) { asking = false; model.delete { nav.popBackStack() } }
}

@Composable
fun Ask(title: String, text: String, yes: String, no: () -> Unit, confirm: () -> Unit) = AlertDialog(
    no, { TextButton(confirm) { Text(yes, color = Ink.red) } }, dismissButton = { TextButton(no) { Text("Keep") } }, title = { Text(title) }, text = { Text(text) },
)

/** Both speeds over time on one scale from zero. Lines break where a value is unknown. */
@Composable
private fun Chart(rows: List<ReadingRow>) {
    val measure = rememberTextMeasurer()
    val top = ((rows.flatMap { listOfNotNull(it.adviceKmh, it.speedKmh) }.maxOrNull() ?: 0.0) / 20).toInt() * 20 + 20
    Canvas(Modifier.fillMaxWidth().height(180.dp).semantics { contentDescription = "Advised speed and your speed over the session, from 0 to $top km/h" }) {
        val left = 36.dp.toPx()
        val bottom = size.height - 8.dp.toPx()
        val t0 = rows.first().at
        val span = (rows.last().at - t0).coerceAtLeast(1)
        fun x(t: Long) = left + (size.width - left) * (t - t0) / span
        fun y(v: Double) = (bottom - (bottom - 8.dp.toPx()) * v / top).toFloat()
        for (v in listOf(0, top / 2, top)) {
            drawLine(Ink.line, Offset(left, y(v.toDouble())), Offset(size.width, y(v.toDouble())), 1.dp.toPx())
            drawText(measure, "$v", Offset(0f, y(v.toDouble()) - 8.dp.toPx()), TextStyle(fontFamily = Overpass, fontSize = 12.sp, color = Ink.ink2))
        }
        fun series(colour: Color, value: (ReadingRow) -> Double?) {
            val p = Path()
            var before: Long? = null
            for (r in rows) {
                val v = value(r)
                if (v == null) { before = null; continue }
                if (before != null && r.at - before < 15_000) p.lineTo(x(r.at), y(v)) else { p.moveTo(x(r.at), y(v)); drawCircle(colour, 2.dp.toPx(), Offset(x(r.at), y(v))) }
                before = r.at
            }
            drawPath(p, colour, style = Stroke(2.dp.toPx()))
        }
        series(Ink.amberFill) { it.speedKmh }
        series(Ink.teal) { it.adviceKmh }
    }
}
