package org.sightline.mobile.features

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import org.sightline.engine.kmhToMs
import org.sightline.engine.msToKmh
import org.sightline.engine.risk.OutputState
import org.sightline.engine.risk.Provenance
import org.sightline.engine.safety.Friction
import org.sightline.engine.safety.Margins
import org.sightline.engine.safety.recommend
import org.sightline.engine.safety.stoppingDistance
import org.sightline.mobile.App
import org.sightline.mobile.data.SpeedSource
import org.sightline.mobile.design.Body
import org.sightline.mobile.design.Choice
import org.sightline.mobile.design.Ink
import org.sightline.mobile.design.NumberField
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

@Composable
fun SafeSpeedScreen(app: App) {
    val model = vm { MonitorModel(app) }
    val s by model.state.collectAsStateWithLifecycle()
    val settings by model.settings.collectAsStateWithLifecycle()
    val now by rememberNow(500)
    val set = settings ?: return Page("Safe speed") { Body("Loading the settings.") }
    Page("Safe speed") {
        Panel("Speeds right now") {
            val a = if (s.running) s.adviceAt(now) else null
            Reading("Advised speed, at most", advice(a?.speedKmh), if (a == null) "Monitoring is off" else "Estimated from the camera. ${look(a.state).text}", strong = true)
            Rule()
            Reading("Your speed from GPS", if (set.speedSource == SpeedSource.GPS) speed(s.gps?.speedKmh) else "Not used", s.gps?.text ?: if (set.speedSource == SpeedSource.GPS) "Read only while monitoring" else null)
            Rule()
            Reading("Your speed, typed", set.enteredSpeedKmh?.let { speed(it) } ?: "Nothing typed", if (set.speedSource == SpeedSource.ENTERED) "In use. Not a measurement" else "Not in use")
            Rule()
            Reading("Legal limit", set.engine.postedLimitKmh?.let { speed(it) } ?: "Nothing typed", "Typed by you in Settings. The app does not read signs")
            val r = s.latest
            if (a?.speedKmh != null && r != null) {
                Rule()
                Reading("Stopping distance at the advised speed", metres(r.recommendedStoppingDistance.value), "Calculated")
                Reading("Clear road", metres(r.clearDistance.value), "Estimated. ${metres(r.clearDistance.lower)} after the uncertainty margin")
            }
        }
        Scenario(app, set.engine.reactionTimeS, set.engine.standstillMarginM)
        Panel("The calculation") {
            Text("d = v t + v² / (2 g (μ + G))", style = MaterialTheme.typography.titleMedium)
            Small("d is the stopping distance, v the speed, t the reaction time, g 9.81 m/s², μ the friction and G the gradient. Only downhill gradients count. In a bend, v² = g (e + f) R limits the speed. The advice is the lowest of all limits, rounded down.")
        }
    }
}

/** A calculator for typed values. It never uses the camera, and says so. */
@Composable
private fun Scenario(app: App, reaction: Double, gap: Double) {
    var distance by rememberSaveable { mutableStateOf<Double?>(null) }
    var radius by rememberSaveable { mutableStateOf<Double?>(null) }
    var grade by rememberSaveable { mutableStateOf<Double?>(0.0) }
    var mine by rememberSaveable { mutableStateOf<Double?>(null) }
    var surface by rememberSaveable { mutableStateOf("irc66") }
    val base = app.store.settings.collectAsStateWithLifecycle().value?.engine ?: return
    Panel("Try a situation") {
        Small("A scenario from typed values, not a statement about the road ahead. No camera is involved, so no camera uncertainty is added.")
        NumberField("Clear road ahead", distance, "m", 1.0, 500.0, optional = true) { distance = it }
        NumberField("Radius of the bend", radius, "m", 5.0, 5000.0, "Leave empty if you do not know it", optional = true) { radius = it }
        NumberField("Gradient, negative downhill", grade, "%", -25.0, 25.0) { grade = it }
        NumberField("Speed to check", mine, "km/h", 0.0, 150.0, optional = true) { mine = it }
        Choice("Road surface", Friction.SCENARIOS.map { it.key to it.label }, surface) { surface = it }
        Rule()
        val friction = Friction.resolve(surface)
        val g = (grade ?: 0.0) / 100
        val x = base.safetyInputs(distance?.let { 1 / it }, radius?.let { 1 / it }, friction).copy(grade = g)
        val r = recommend(x, Margins.NONE)
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (!r.valid) {
                Row(verticalAlignment = Alignment.CenterVertically) { Tag(look(OutputState.INSUFFICIENT_DATA)); Small("Type the clear distance to get a result.", Modifier.padding(start = 10.dp)) }
            } else {
                Reading("Highest speed in this scenario", advice(msToKmh(r.speed!!)), "Limited by ${r.limiting}", strong = true)
                if (radius == null) Small("The bend is unknown, so no bend limit was applied.", color = Ink.amber)
            }
            mine?.let {
                val d = stoppingDistance(kmhToMs(it), reaction, friction, g)
                Reading("Stopping distance at ${speed(it)}", if (d.isFinite()) metres(d) else "Cannot stop", "With ${org.sightline.engine.fixed(reaction, 1)} s reaction time. The gap of ${metres(gap)} is extra")
            }
        }
    }
}
