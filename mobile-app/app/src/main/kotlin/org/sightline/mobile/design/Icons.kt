package org.sightline.mobile.design

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em

/** Drawn for SIGHTLINE on a 20-unit grid: square caps, 1.6 stroke. Always paired with a text label or a spoken name. */
private val PATHS = mapOf(
    "overview" to "M3 17V9l7-6 7 6v8M3 17h14M8 17v-5h4v5",
    "live" to "M2.5 6h11v9h-11zM13.5 9l4-2v7l-4-2M6 10.5h4",
    "speed" to "M3.2 15a7.6 7.6 0 1 1 13.6 0M10 12.5l3.2-4.2M10 6V4.2M4.2 11H2.8M17.2 11h-1.4",
    "history" to "M10 2.5a7.5 7.5 0 1 1-7.5 7.5M2.5 4.5v5.5h5.5M10 6v4.5l3 1.8",
    "risk" to "M10 3l7.5 13.5h-15zM10 8v4M10 14v.4",
    "geometry" to "M4 17C4 9 8 9 8 3M16 17c0-6-4-7-4-14M10 16v-2.5M9.8 10.5V8",
    "reports" to "M5 2.5h7l3 3v12H5zM12 2.5v3h3M7.5 9.5h5M7.5 12h5M7.5 14.5h3",
    "settings" to "M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4",
    "about" to "M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM10 9.2v4.6M10 6.2v.6",
    "more" to "M3 5h14M3 10h14M3 15h14",
    "play" to "M6 4l10 6-10 6z",
    "stop" to "M5 5h10v10H5z",
    "flip" to "M4 8V5h3M16 12v3h-3M4.5 5.5A7 7 0 0 1 16.6 8M15.5 14.5A7 7 0 0 1 3.4 12",
    "trash" to "M3.5 5.5h13M8 5.5V3h4v2.5M5.5 5.5l.8 11.5h7.4l.8-11.5",
    "next" to "M7.5 4l6 6-6 6",
    "back" to "M12.5 4l-6 6 6 6",
)

private val ICONS = PATHS.mapValues { (name, d) ->
    ImageVector.Builder(name, 20.dp, 20.dp, 20f, 20f)
        .addPath(addPathNodes(d), stroke = SolidColor(Color.Black), strokeLineWidth = 1.6f, strokeLineCap = StrokeCap.Square, strokeLineJoin = StrokeJoin.Miter).build()
}

@Composable
fun SIcon(name: String, modifier: Modifier = Modifier, description: String? = null, size: Dp = 22.dp) = Icon(ICONS.getValue(name), description, modifier.size(size))

private val SYMBOL = ImageVector.Builder("SIGHTLINE", 32.dp, 32.dp, 64f, 64f)
    .addPath(addPathNodes("M4 60A56 56 0 0 1 60 4L60 15.877L15.877 60Z"), fill = SolidColor(Ink.logoRoad))
    .addPath(addPathNodes("M21.816 60L40.908 40.908A27 27 0 0 0 33 60ZM60 21.816L40.908 40.908A27 27 0 0 1 60 33Z"), fill = SolidColor(Ink.logoSight)).build()

/** For dark green surfaces. */
@Composable
fun Logo(modifier: Modifier = Modifier) = Row(modifier.semantics(mergeDescendants = true) { contentDescription = "SIGHTLINE" }, Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
    Image(rememberVectorPainter(SYMBOL), null, Modifier.size(30.dp))
    Text("SIGHTLINE", color = Color.White, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold, letterSpacing = 0.03.em))
}
