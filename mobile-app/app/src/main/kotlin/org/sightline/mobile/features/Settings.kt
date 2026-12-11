package org.sightline.mobile.features

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import org.sightline.engine.risk.EngineSettings
import org.sightline.engine.risk.Severity
import org.sightline.engine.safety.Friction
import org.sightline.mobile.App
import org.sightline.mobile.data.SpeedSource
import org.sightline.mobile.design.Body
import org.sightline.mobile.design.Choice
import org.sightline.mobile.design.Ink
import org.sightline.mobile.design.LinkRow
import org.sightline.mobile.design.NumberField
import org.sightline.mobile.design.Page
import org.sightline.mobile.design.Panel
import org.sightline.mobile.design.PlainButton
import org.sightline.mobile.design.Small
import org.sightline.mobile.design.SwitchRow

@Composable
fun SettingsScreen(app: App, nav: NavHostController) {
    val model = vm { SettingsModel(app) }
    val current by model.settings.collectAsStateWithLifecycle()
    val problem by model.problem.collectAsStateWithLifecycle()
    val running = app.monitor.state.collectAsStateWithLifecycle().value.running
    var asking by remember { mutableStateOf("") }
    var refused by remember { mutableStateOf(false) }
    val allowNotes = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> refused = !ok; if (ok) model.change { it.copy(notify = true) } }
    val s = current ?: return Page("Settings", nav::popBackStack) { Body("Loading the settings.") }
    val e = s.engine
    Page("Settings", nav::popBackStack) {
        problem?.let { Body(it, Ink.red) }
        if (running) Small("Monitoring is running. Changes are used the next time it starts, except for the typed speed.", color = Ink.amber)
        Panel("Your speed") {
            Choice("Where it comes from", listOf(SpeedSource.GPS to "GPS of this phone", SpeedSource.ENTERED to "Typed by me, for tests while standing", SpeedSource.NONE to "Not used. Risk is then not assessed"), s.speedSource) { v -> model.change { it.copy(speedSource = v) } }
            if (s.speedSource == SpeedSource.ENTERED) NumberField("Speed to assume", s.enteredSpeedKmh, "km/h", 0.0, 150.0, optional = true) { v -> model.change { it.copy(enteredSpeedKmh = v) } }
            Small("The camera never measures your speed. If GPS fails, the speed is unknown and nothing takes its place.")
        }
        Panel("Limits") {
            NumberField("Legal limit on this road", e.postedLimitKmh, "km/h", 10.0, 130.0, "Read it from the sign yourself, or leave it empty", optional = true) { v -> model.engine { it.copy(postedLimitKmh = v) } }
            NumberField("Highest speed ever advised", e.speedCeilingKmh, "km/h", 20.0, 120.0) { v -> model.engine { it.copy(speedCeilingKmh = v!!) } }
        }
        Panel("Road and driver") {
            Choice("Road surface", Friction.SCENARIOS.map { it.key to it.label } + ("custom" to "My own friction value"), e.friction) { k -> model.engine { it.copy(friction = k, customMu = if (k == "custom") it.customMu ?: 0.3 else it.customMu) } }
            if (e.friction == "custom") NumberField("Friction", e.customMu, "", 0.05, 0.9) { v -> model.engine { it.copy(customMu = v!!) } }
            Small("The camera cannot see friction. Choose the worse surface when in doubt.")
            NumberField("Gradient, negative downhill", e.grade * 100, "%", -25.0, 25.0) { v -> model.engine { it.copy(grade = v!! / 100) } }
            NumberField("Reaction time", e.reactionTimeS, "s", 0.5, 5.0, "IRC 73-2023 uses 2.5 s") { v -> model.engine { it.copy(reactionTimeS = v!!) } }
            NumberField("Gap left after stopping", e.standstillMarginM, "m", 0.0, 30.0) { v -> model.engine { it.copy(standstillMarginM = v!!) } }
        }
        Panel("Light") {
            Choice(null, listOf("auto" to "Judge it from the picture", "day" to "It is day", "night" to "It is night. Best on lit streets, which look like day"), e.lightMode) { v -> model.engine { it.copy(lightMode = v) } }
            NumberField("Headlight range at night", e.nightRangeM, "m", 10.0, 150.0, "An assumption, not a measurement") { v -> model.engine { it.copy(nightRangeM = v!!) } }
        }
        Panel("Warnings") {
            SwitchRow("Sound", "A short tone once for each new situation. It never repeats by itself", s.sound) { on -> model.change { it.copy(sound = on) } }
            if (s.sound) Choice("Sound from", listOf(Severity.CAUTION to "Caution", Severity.WARNING to "Warning", Severity.CRITICAL to "Critical only"), s.soundFrom) { v -> model.change { it.copy(soundFrom = v) } }
            if (s.sound) PlainButton("Play the warning sound", { app.sounder.play(s.soundFrom) })
            SwitchRow("Keep looking while another app is in front", "The camera stays on and a notification says so. Some phones stop it anyway to save power", s.background) { on -> model.change { it.copy(background = on) } }
            if (s.background) SwitchRow("Show warnings over other apps", "As notifications", s.notify) { on ->
                if (on && Build.VERSION.SDK_INT >= 33) allowNotes.launch(Manifest.permission.POST_NOTIFICATIONS) else model.change { it.copy(notify = on) }
            }
            if (refused) Small("Notifications are not allowed for SIGHTLINE. You can change that in the settings of this phone.", color = Ink.amber)
        }
        Panel("Battery") {
            SwitchRow("Look less often and less finely", "Uses less power and makes less heat. Small and distant objects are missed more often", s.saveBattery) { on -> model.change { it.copy(saveBattery = on) } }
        }
        Panel("Caution of the calculation") {
            NumberField("Extra margin for this camera", e.domainInflation, "times", 1.0, 4.0, "The margin was measured with another camera on other roads") { v -> model.engine { it.copy(domainInflation = v!!) } }
            NumberField("Required road score", e.minConfidence, "", 0.5, 0.94, "Below it there is no advice") { v -> model.engine { it.copy(minConfidence = v!!) } }
            PlainButton("Reset the calculation", { asking = "reset" })
        }
        Panel("Privacy") {
            Small("Pictures are analysed in memory and never stored. Readings and events stay in this app.")
            SwitchRow("Keep GPS positions with each session", "Off: only the accuracy is kept, not the place", s.keepPositions) { on -> model.change { it.copy(keepPositions = on) } }
            PlainButton("Delete all sessions and reports", { asking = "delete" }, icon = "trash")
        }
        LinkRow("Camera set-up", "Lens height, field of view, tilt", "geometry") { nav.navigate("geometry") }
    }
    if (asking == "reset") Ask("Reset the calculation?", "Camera set-up, road, driver and caution return to their first values.", "Reset", { asking = "" }) { asking = ""; model.change { it.copy(engine = EngineSettings()) } }
    if (asking == "delete") Ask("Delete everything?", "All sessions, events and reports are removed from this phone. Running monitoring stops. This cannot be undone.", "Delete", { asking = "" }) { asking = ""; model.deleteEverything {} }
}
