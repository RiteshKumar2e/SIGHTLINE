/** Colours, type and spacing, taken from the SIGHTLINE design so both products look like one. */
package org.sightline.mobile.design

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.sightline.mobile.R

object Ink {
    val paper = Color(0xFFF5F4EF)
    val surface = Color.White
    val sunken = Color(0xFFEDEBE4)
    val line = Color(0xFFDCDAD0)
    val lineStrong = Color(0xFF898F88)
    val ink = Color(0xFF1B211F)
    val ink2 = Color(0xFF545D58)
    val teal = Color(0xFF0F4A43)
    val tealTint = Color(0xFFE1EBE6)
    val green = Color(0xFF1D6B3C)
    val greenTint = Color(0xFFE5F0E8)
    val amber = Color(0xFF875200)
    val amberFill = Color(0xFFDD9A26)
    val amberTint = Color(0xFFFBF0DA)
    val orange = Color(0xFFA13F0B)
    val orangeTint = Color(0xFFFBE9DF)
    val red = Color(0xFFA31621) // critical risk and errors only
    val redTint = Color(0xFFFBE9EA)
    val rail = Color(0xFF0D2F29)
    val rail3 = Color(0xFF22534A)
    val onRail = Color(0xFFE8EEEB)
    val onRail2 = Color(0xFFA9C0B8)
    val stage = Color(0xFF141A19)
    val stage2 = Color(0xFF27302E)
    val viewport = Color(0xFF0B0F0E)
    val onStage = Color(0xFFEEF1EE)
    val onStage2 = Color(0xFFA9B3AF)
    val primaryOnDark = Color(0xFF1B7567)
    val goodOnDark = Color(0xFF6CC48D)
    val amberOnDark = Color(0xFFE0A94A)
    val orangeOnDark = Color(0xFFF0935C)
    val badOnDark = Color(0xFFFFB4B4)
    val logoRoad = Color(0xFF9CC9BE)
    val logoSight = Color(0xFFE0A94A)
}

@OptIn(ExperimentalTextApi::class)
private fun family(file: Int) = FontFamily(listOf(400, 600, 700).map { Font(file, FontWeight(it), variationSettings = FontVariation.Settings(FontVariation.weight(it))) })

val Overpass = family(R.font.overpass)
/** For readings. */
val OverpassMono = family(R.font.overpass_mono)

private fun text(size: Int, line: Int, weight: Int = 400) = TextStyle(fontFamily = Overpass, fontSize = size.sp, lineHeight = line.sp, fontWeight = FontWeight(weight))

private val type = Typography(
    headlineLarge = text(28, 34, 700), headlineMedium = text(24, 30, 700), headlineSmall = text(20, 26, 700),
    titleLarge = text(20, 26, 700), titleMedium = text(17, 24, 600), titleSmall = text(15, 20, 600),
    bodyLarge = text(16, 24), bodyMedium = text(15, 22), bodySmall = text(13, 19),
    labelLarge = text(15, 20, 600), labelMedium = text(12, 16, 600), labelSmall = text(12, 16, 600),
    displayLarge = text(56, 60, 700).copy(fontFamily = OverpassMono), displayMedium = text(40, 46, 700).copy(fontFamily = OverpassMono), displaySmall = text(28, 34, 700).copy(fontFamily = OverpassMono),
)

@Composable
fun SightlineTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = lightColorScheme(
        primary = Ink.teal, onPrimary = Color.White, primaryContainer = Ink.tealTint, onPrimaryContainer = Ink.teal, secondary = Ink.teal, secondaryContainer = Ink.tealTint, onSecondaryContainer = Ink.teal,
        background = Ink.paper, onBackground = Ink.ink, surface = Ink.surface, onSurface = Ink.ink, surfaceVariant = Ink.sunken, onSurfaceVariant = Ink.ink2, surfaceContainerHighest = Ink.sunken,
        surfaceContainerHigh = Ink.surface, surfaceContainer = Ink.surface, outline = Ink.lineStrong, outlineVariant = Ink.line, error = Ink.red, onError = Color.White,
    ),
    typography = type,
    shapes = Shapes(extraSmall = RoundedCornerShape(4.dp), small = RoundedCornerShape(4.dp), medium = RoundedCornerShape(6.dp), large = RoundedCornerShape(6.dp), extraLarge = RoundedCornerShape(6.dp)),
    content = content,
)
