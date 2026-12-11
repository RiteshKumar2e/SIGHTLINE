package org.sightline.mobile.features

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import java.text.DateFormat
import java.util.Date
import org.sightline.engine.fixed
import org.sightline.engine.risk.Evidence
import org.sightline.engine.risk.FrameResult
import org.sightline.engine.risk.Severity
import org.sightline.engine.risk.factors
import org.sightline.engine.safety.Margins
import org.sightline.mobile.App
import org.sightline.mobile.design.Body
import org.sightline.mobile.design.Bullets
import org.sightline.mobile.design.Ink
import org.sightline.mobile.design.MainButton
import org.sightline.mobile.design.Page
import org.sightline.mobile.design.Panel
import org.sightline.mobile.design.Reading
import org.sightline.mobile.design.Rule
import org.sightline.mobile.design.Small
import org.sightline.mobile.design.Tag
import org.sightline.mobile.design.advice
import org.sightline.mobile.design.look
import org.sightline.mobile.design.metres
import org.sightline.mobile.design.speed
import org.sightline.mobile.openTab

fun timeOf(ms: Long): String = DateFormat.getTimeInstance(DateFormat.MEDIUM).format(Date(ms))
fun dateOf(ms: Long): String = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(ms))

@Composable
fun RiskScreen(app: App, nav: NavHostController) {
    val model = vm { MonitorModel(app) }
    val s by model.state.collectAsStateWithLifecycle()
    val now by rememberNow(500)
    Page("Risk analysis", nav::popBackStack) {
        if (!s.running) Panel {
            Body("Monitoring is off, so there is no road to judge. Events of earlier sessions are in History.")
            MainButton("Open the monitor", { nav.openTab("live") }, icon = "live")
        } else {
            val a = s.adviceAt(now)
            val r = s.latest
            Panel("Now") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Tag(look(a.risk)); Tag(look(a.state)) }
                Body(a.text)
                if (r != null && a.speedKmh != null) {
                    Limits(r)
                    Reading("Road score along the path", r.confidence.value?.let { "${fixed(it * 100)} %" } ?: "Unknown", "How sure the network is that this is road. Not a probability of safety")
                }
            }
            if (r != null && a.speedKmh != null) {
                Panel("What shaped this") { Bullets(factors(r)) }
                if (r.doubts.isNotEmpty() || r.missing.isNotEmpty()) Panel("What is uncertain or missing") { Bullets(r.doubts + r.missing.map { "Unknown: $it" }) }
                r.clearDistance.note.takeIf { it.isNotEmpty() }?.let { Small(it) }
            }
        }
        if (s.recent.isNotEmpty()) Panel(if (s.running) "Events in this session" else "Events of the session that just ended") {
            s.recent.forEachIndexed { i, e ->
                if (i > 0) Rule()
                EventItem(e.severity, e.title, e.detail, e.startedAt, e.updatedAt, e.stage.name, e.confidence, e.evidence)
            }
        }
        Panel("How the levels are set") {
            Bullets(listOf("Low: at most 85 % of the advised speed", "Moderate: within 15 % of the advised speed", "High: above the advised speed", "Critical: above what even the best estimate supports, before any margin", "Not assessed: your speed or the road is unknown"))
            Small("These are comparisons, not probabilities. The app does not estimate the chance of a collision or the time to one.")
        }
    }
}

/** How fast each limit would allow, on one scale, with the vehicle's own speed as a line. */
@Composable
private fun Limits(r: FrameResult) {
    val rows = listOf("Sight distance" to r.sightSpeed.value, "Bend" to r.curveSpeed.value, r.capSpeed.note.replaceFirstChar { it.uppercaseChar() } to r.capSpeed.value)
    val top = maxOf(rows.mapNotNull { it.second }.maxOrNull() ?: 1.0, r.speed.value ?: 0.0, 1.0)
    Small("Speed each limit allows")
    rows.forEach { (name, v) ->
        Column(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(4.dp)) {
            Reading(name, v?.let { advice(it) } ?: "Unknown")
            Box(Modifier.fillMaxWidth().height(8.dp).background(Ink.sunken)) {
                if (v != null && v > 0) Box(Modifier.fillMaxWidth((v / top).toFloat()).fillMaxHeight().background(Ink.teal))
                r.speed.value?.let { me -> Box(Modifier.fillMaxWidth((me / top).toFloat().coerceIn(0.01f, 1f)).fillMaxHeight(), Alignment.CenterEnd) { Box(Modifier.fillMaxHeight().padding(0.dp).background(Ink.amberFill).padding(horizontal = 1.5.dp)) } }
            }
        }
    }
    Small(if (r.speed.value == null) "Your speed is unknown." else "The yellow line is your speed, ${speed(r.speed.value)}.")
}

/** One event. Opens to show the evidence it rests on. */
@Composable
fun EventItem(severity: Severity, title: String, detail: String, startedAt: Long, updatedAt: Long, stage: String, confidence: Double?, e: Evidence) {
    var open by rememberSaveable(startedAt, title) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().clickable(role = Role.Button) { open = !open }.semantics { stateDescription = if (open) "Details shown" else "Details hidden" }.heightIn(min = 48.dp).padding(vertical = 4.dp), Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
            Tag(look(severity))
        }
        Small("${timeOf(startedAt)}, ${if (stage == "RESOLVED") "lasted ${fixed((updatedAt - startedAt) / 1000.0)} s" else "still open"}")
        if (open) {
            Body(detail)
            Reading("Data quality", look(e.dataState).text)
            Reading("Score of the network", confidence?.let { "${fixed(it * 100)} %" } ?: "None")
            e.distanceM?.let { Reading("Distance", metres(it), e.distanceLowerM?.let { l -> "Estimated, counted as ${metres(l)}" } ?: "Estimated from one camera") }
            Reading("Your speed", speed(e.speedKmh), when (e.speedSource) { "MEASURED" -> "GPS"; "ENTERED" -> "Typed by you"; else -> null })
            Reading("Advised speed", advice(e.limitKmh))
            if (e.factors.isNotEmpty()) Bullets(e.factors)
            if (e.doubts.isNotEmpty() || e.missing.isNotEmpty()) { Small("Uncertain or missing"); Bullets(e.doubts + e.missing.map { "Unknown: $it" }, Ink.ink2) }
        } else Small("Tap for the evidence")
    }
}

@Composable
fun MarginNote() {
    val c = Margins.load(0.1, 1.5).check ?: return
    Body("In our own test on unseen recordings the uncertainty margin held for ${fixed(c.held * 100)} % of pictures instead of the intended ${fixed(c.target * 100)} %. It is not a guarantee.")
}
