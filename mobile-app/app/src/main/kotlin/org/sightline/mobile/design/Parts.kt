/** The few building blocks every screen uses. */
package org.sightline.mobile.design

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import java.util.Locale
import org.sightline.engine.fixed
import org.sightline.engine.risk.OutputState
import org.sightline.engine.risk.Severity
import org.sightline.engine.safety.Risk

/** A screen with its title in the dark green band and its content in one readable column. */
@Composable
fun Page(title: String, back: (() -> Unit)? = null, brand: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize().background(Ink.paper)) {
        Box(Modifier.fillMaxWidth().background(Ink.rail).windowInsetsPadding(WindowInsets.statusBars)) {
            Row(Modifier.heightIn(min = 56.dp).padding(horizontal = if (back == null) 16.dp else 4.dp), verticalAlignment = Alignment.CenterVertically) {
                CompositionLocalProvider(LocalContentColor provides Ink.onRail) {
                    if (back != null) IconButton(back) { SIcon("back", description = "Back") }
                    if (brand) Logo() else Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
                }
            }
        }
        Box(Modifier.fillMaxSize().imePadding(), Alignment.TopCenter) {
            Column(Modifier.verticalScroll(rememberScrollState()).widthIn(max = 760.dp).fillMaxWidth().padding(16.dp), Arrangement.spacedBy(16.dp), content = content)
        }
    }
}

@Composable
fun Panel(title: String? = null, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Surface(modifier.fillMaxWidth(), RoundedCornerShape(6.dp), Ink.surface, border = BorderStroke(1.dp, Ink.line)) {
        Column(Modifier.padding(16.dp), Arrangement.spacedBy(12.dp)) {
            if (title != null) Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
            content()
        }
    }
}

@Composable
fun Rule() = HorizontalDivider(color = Ink.line)

@Composable
fun Body(text: String, color: Color = Ink.ink) = Text(text, style = MaterialTheme.typography.bodyMedium, color = color)

@Composable
fun Small(text: String, modifier: Modifier = Modifier, color: Color = Ink.ink2) = Text(text, modifier, style = MaterialTheme.typography.bodySmall, color = color)

/** A name on the left, its value on the right, and where the value comes from below. */
@Composable
fun Reading(name: String, value: String, source: String? = null, strong: Boolean = false) = Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(16.dp)) {
    Column(Modifier.weight(1f)) {
        Text(name, style = MaterialTheme.typography.bodyMedium)
        if (source != null) Small(source)
    }
    Text(value, Modifier.widthIn(max = 190.dp), textAlign = TextAlign.End,
        style = MaterialTheme.typography.bodyMedium.copy(fontFamily = if (value.any { it.isDigit() } && value.length < 16) OverpassMono else Overpass, fontWeight = if (strong) FontWeight.Bold else FontWeight.SemiBold))
}

@Composable
fun Bullets(items: List<String>, color: Color = Ink.ink) = Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    items.forEach {
        Row(Modifier.fillMaxWidth()) {
            Box(Modifier.padding(top = 8.dp, end = 10.dp).size(5.dp).background(Ink.lineStrong))
            Body(it, color)
        }
    }
}

@Composable
fun MainButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, icon: String? = null, dark: Boolean = false, danger: Boolean = false) = Button(
    onClick, modifier.heightIn(min = 48.dp), enabled, RoundedCornerShape(4.dp), contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
    colors = ButtonDefaults.buttonColors(if (danger) Ink.red else if (dark) Ink.primaryOnDark else Ink.teal, Color.White),
) { ButtonLabel(text, icon) }

@Composable
fun PlainButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, icon: String? = null, dark: Boolean = false) = OutlinedButton(
    onClick, modifier.heightIn(min = 48.dp), enabled, RoundedCornerShape(4.dp), contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
    border = BorderStroke(1.dp, if (dark) Ink.onStage2 else Ink.lineStrong), colors = ButtonDefaults.outlinedButtonColors(contentColor = if (dark) Ink.onStage else Ink.teal),
) { ButtonLabel(text, icon) }

@Composable
private fun ButtonLabel(text: String, icon: String?) {
    if (icon != null) SIcon(icon, Modifier.padding(end = 8.dp), size = 18.dp)
    Text(text, style = MaterialTheme.typography.labelLarge)
}

/** A row that leads to another screen. */
@Composable
fun LinkRow(title: String, detail: String? = null, icon: String? = null, onClick: () -> Unit) = Row(
    Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 56.dp).padding(vertical = 8.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    if (icon != null) CompositionLocalProvider(LocalContentColor provides Ink.teal) { SIcon(icon) }
    Column(Modifier.weight(1f)) {
        Text(title, style = MaterialTheme.typography.titleSmall)
        if (detail != null) Small(detail)
    }
    CompositionLocalProvider(LocalContentColor provides Ink.ink2) { SIcon("next", size = 16.dp) }
}

@Composable
fun SwitchRow(title: String, detail: String? = null, on: Boolean, change: (Boolean) -> Unit) = Row(
    Modifier.fillMaxWidth().toggleable(on, role = Role.Switch, onValueChange = change).heightIn(min = 48.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) {
        Text(title, style = MaterialTheme.typography.bodyMedium)
        if (detail != null) Small(detail)
    }
    Switch(on, null, colors = SwitchDefaults.colors(checkedTrackColor = Ink.teal, uncheckedTrackColor = Ink.sunken, uncheckedBorderColor = Ink.lineStrong, uncheckedThumbColor = Ink.lineStrong))
}

@Composable
fun <T> Choice(title: String?, options: List<Pair<T, String>>, chosen: T, choose: (T) -> Unit) = Column {
    if (title != null) Text(title, style = MaterialTheme.typography.bodyMedium)
    options.forEach { (value, label) ->
        Row(Modifier.fillMaxWidth().selectable(value == chosen, role = Role.RadioButton) { choose(value) }.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
            RadioButton(value == chosen, null, Modifier.padding(end = 10.dp))
            Body(label)
        }
    }
}

fun plain(x: Double): String = String.format(Locale.ROOT, "%.3f", x).trimEnd('0').trimEnd('.')

/** A number the user types. It is passed on only while it is within its limits; until then the old value stays in use and the field says so. */
@Composable
fun NumberField(title: String, value: Double?, unit: String, low: Double, high: Double, detail: String? = null, optional: Boolean = false, change: (Double?) -> Unit) {
    var text by remember(value) { mutableStateOf(value?.let(::plain) ?: "") }
    val number = text.trim().replace(',', '.').toDoubleOrNull()
    val bad = if (text.isBlank()) !optional else number == null || number !in low..high
    val focus = LocalFocusManager.current
    OutlinedTextField(
        text, {
            text = it
            val n = it.trim().replace(',', '.').toDoubleOrNull()
            if (it.isBlank()) { if (optional) change(null) } else if (n != null && n in low..high && n != value) change(n)
        },
        Modifier.fillMaxWidth(), singleLine = true, isError = bad, label = { Text(title) }, suffix = { Text(unit) },
        textStyle = MaterialTheme.typography.bodyLarge.copy(fontFamily = OverpassMono),
        supportingText = { Text(if (bad) "Between ${plain(low)} and ${plain(high)}. The last valid value stays in use." else detail ?: "${plain(low)} to ${plain(high)}${if (optional) ", or empty" else ""}") },
        keyboardOptions = KeyboardOptions(keyboardType = if (low < 0) KeyboardType.Text else KeyboardType.Decimal, imeAction = ImeAction.Done), keyboardActions = KeyboardActions { focus.clearFocus() },
    )
}

class Look(val text: String, val ink: Color, val tint: Color, val onDark: Color)

fun look(r: Risk) = when (r) {
    Risk.LOW -> Look("Low risk", Ink.green, Ink.greenTint, Ink.goodOnDark)
    Risk.MODERATE -> Look("Moderate risk", Ink.amber, Ink.amberTint, Ink.amberOnDark)
    Risk.HIGH -> Look("High risk", Ink.orange, Ink.orangeTint, Ink.orangeOnDark)
    Risk.CRITICAL -> Look("Critical risk", Ink.red, Ink.redTint, Ink.badOnDark)
    Risk.INSUFFICIENT -> Look("Risk not assessed", Ink.ink2, Ink.sunken, Ink.onStage2)
}

fun look(s: Severity) = when (s) {
    Severity.NOTICE -> Look("Notice", Ink.ink2, Ink.sunken, Ink.onStage2)
    Severity.CAUTION -> Look("Caution", Ink.amber, Ink.amberTint, Ink.amberOnDark)
    Severity.WARNING -> Look("Warning", Ink.orange, Ink.orangeTint, Ink.orangeOnDark)
    Severity.CRITICAL -> Look("Critical", Ink.red, Ink.redTint, Ink.badOnDark)
}

fun look(s: OutputState) = when (s) {
    OutputState.VALID_ESTIMATE -> Look("Estimate", Ink.green, Ink.greenTint, Ink.goodOnDark)
    OutputState.LOW_CONFIDENCE -> Look("Low confidence", Ink.amber, Ink.amberTint, Ink.amberOnDark)
    OutputState.INSUFFICIENT_DATA -> Look("Not enough data", Ink.ink2, Ink.sunken, Ink.onStage2)
    OutputState.SENSOR_UNAVAILABLE -> Look("Camera unavailable", Ink.red, Ink.redTint, Ink.badOnDark)
    OutputState.PROCESSING_ERROR -> Look("Analysis stopped", Ink.red, Ink.redTint, Ink.badOnDark)
}

/** A status in words, with colour as a second signal only. */
@Composable
fun Tag(l: Look, dark: Boolean = false) = Row(
    Modifier.background(if (dark) Ink.stage2 else l.tint, RoundedCornerShape(4.dp)).padding(horizontal = 8.dp, vertical = 4.dp), Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
) {
    Box(Modifier.size(8.dp).background(if (dark) l.onDark else l.ink, CircleShape))
    Text(l.text, style = MaterialTheme.typography.labelMedium, color = if (dark) l.onDark else l.ink)
}

// values in words. Unknown is a word, never a zero.

fun metres(x: Double?) = x?.let { "${fixed(it)} m" } ?: "Unknown"
/** Advice is rounded down. */
fun advice(x: Double?) = x?.let { "${kotlin.math.floor(it + 1e-6).toInt()} km/h" } ?: "No advice"
fun speed(x: Double?) = x?.let { "${fixed(it)} km/h" } ?: "Unknown"
fun millis(x: Double?) = x?.let { "${fixed(it)} ms" } ?: "Not enough measurements"
