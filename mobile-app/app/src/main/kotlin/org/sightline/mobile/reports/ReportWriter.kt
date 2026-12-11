package org.sightline.mobile.reports

import android.content.Context
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.core.content.FileProvider
import androidx.core.content.res.ResourcesCompat
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.sightline.engine.fixed
import org.sightline.engine.ml.Models
import org.sightline.engine.risk.Evidence
import org.sightline.engine.safety.Friction
import org.sightline.engine.safety.Margins
import org.sightline.engine.safety.Risk
import org.sightline.mobile.R
import org.sightline.mobile.data.AppSettings
import org.sightline.mobile.data.ReportRow
import org.sightline.mobile.data.Store
import org.sightline.mobile.data.json
import org.sightline.mobile.design.advice
import org.sightline.mobile.design.look
import org.sightline.mobile.design.metres
import org.sightline.mobile.design.millis
import org.sightline.mobile.design.speed

/** Writes a session into a file inside the app. Only what was stored goes in; unknown values say so. */
class ReportWriter(private val context: Context, private val store: Store) {
    private val dir get() = File(context.filesDir, "reports").apply { mkdirs() }
    private val stamp = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT)

    fun uri(r: ReportRow): Uri? = File(dir, r.file).takeIf { it.exists() }?.let { FileProvider.getUriForFile(context, "${context.packageName}.files", it) }

    suspend fun write(sessionId: Long, format: String): ReportRow = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val s = requireNotNull(store.dao.session(sessionId)) { "The session no longer exists." }
        val name = "sightline-session-$sessionId-${SimpleDateFormat("yyyyMMdd-HHmmss", Locale.ROOT).format(Date(now))}.$format"
        val part = File(dir, "$name.part")
        try {
            if (format == "pdf") pdf(sessionId, part) else csv(sessionId, part)
            check(part.renameTo(File(dir, name))) { "The file could not be saved." }
        } finally { part.delete() }
        val row = ReportRow(sessionId = s.id, createdAt = now, format = format, file = name)
        row.copy(id = store.dao.add(row))
    }

    suspend fun delete(r: ReportRow) = withContext(Dispatchers.IO) { File(dir, r.file).delete(); store.dao.deleteReport(r.id) }
    suspend fun deleteFor(sessionId: Long) = store.dao.reports(sessionId).forEach { delete(it) }
    suspend fun deleteAll() = store.dao.allReports().forEach { delete(it) }

    private suspend fun csv(id: Long, to: File) {
        fun n(x: Double?) = x?.let { fixed(it, 3) } ?: "" // empty means unknown
        fun q(s: String) = "\"" + s.replace("\"", "\"\"") + "\""
        to.bufferedWriter().use { w ->
            w.appendLine("time,state,risk,speed_kmh,speed_source,advice_kmh,clear_distance_m,clear_distance_lower_m,bend_radius_m,limited_by,road_score,light")
            for (r in store.dao.readings(id)) w.appendLine(listOf(stamp.format(Date(r.at)), r.state, r.risk, n(r.speedKmh), r.speedSource, n(r.adviceKmh), n(r.distanceM), n(r.distanceLowerM), n(r.radiusM), q(r.limiting), n(r.roadScore), r.light).joinToString(","))
        }
    }

    private suspend fun pdf(id: Long, to: File) {
        val s = store.dao.session(id)!!
        val events = store.dao.events(id)
        val set = runCatching { json.decodeFromString<AppSettings>(s.settings) }.getOrNull()
        val p = Pages()
        p.title("SIGHTLINE session report")
        p.text("Research prototype. This report describes what the app estimated. It is no proof of what happened on the road.")
        p.head("Session")
        p.row("Started", stamp.format(Date(s.startedAt)))
        p.row("Ended", s.endedAt?.let { stamp.format(Date(it)) + if (s.interrupted) ", interrupted" else "" } ?: "Still running")
        p.row("Camera", if (s.frontCamera) "Front" else "Back")
        p.row("Pictures analysed", "${s.analysed}, of which ${s.valid} supported a speed and ${s.failed} failed")
        p.row("Lowest advised speed", advice(s.lowestAdviceKmh))
        p.row("Typical advised speed", advice(s.medianAdviceKmh))
        p.head("Risk over all analysed pictures")
        val risks = runCatching { json.decodeFromString<Map<String, Int>>(s.risks) }.getOrDefault(emptyMap())
        if (risks.isEmpty()) p.text("No picture was analysed, or the session was interrupted.")
        for (r in Risk.entries) risks[r.name]?.let { p.row(look(r).text, "${fixed(100.0 * it / risks.values.sum())} %, $it pictures") }
        p.head("Events")
        if (events.isEmpty()) p.text("No event was recorded.")
        for (e in events) {
            p.strong("${stamp.format(Date(e.startedAt))}  ${e.severity.lowercase().replaceFirstChar { it.uppercaseChar() }}: ${e.title}")
            p.text(e.detail)
            runCatching { json.decodeFromString<Evidence>(e.evidence) }.getOrNull()?.let { v ->
                p.small(listOfNotNull("Data: ${look(v.dataState).text}", "your speed: ${speed(v.speedKmh)}", "advised: ${advice(v.limitKmh)}", v.distanceM?.let { "distance: ${metres(it)}" }, e.confidence?.let { "network score: ${fixed(it * 100)} %" }).joinToString(", "))
                if (v.factors.isNotEmpty()) p.small("Because: ${v.factors.joinToString("; ")}")
                if (v.missing.isNotEmpty()) p.small("Unknown: ${v.missing.joinToString(", ")}")
            }
        }
        p.head("Assumptions used")
        set?.engine?.let { e ->
            p.row("Lens height", "${fixed(e.cameraHeightM, 2)} m, ${if (e.cameraCalibrated) "measured by the user" else "not measured"}")
            p.row("Field of view, long side", "${fixed(e.longSideFovDeg, 1)} degrees")
            p.row("Camera looks down by", "${fixed(e.tiltDownDeg, 1)} degrees")
            p.row("Road surface", runCatching { Friction.resolve(e.friction, e.customMu).label }.getOrDefault(e.friction))
            p.row("Gradient", "${fixed(e.grade * 100, 1)} %")
            p.row("Reaction time", "${fixed(e.reactionTimeS, 1)} s")
            p.row("Legal limit", e.postedLimitKmh?.let { "${fixed(it)} km/h, typed by the user" } ?: "Not entered")
            p.row("Source of the vehicle speed", set.speedSource.name.lowercase())
        } ?: p.text("The settings of this session could not be read.")
        p.head("This phone")
        p.row("Time for one picture", "${millis(s.medianAnalysisMs)}, slowest 5 %: ${millis(s.slowAnalysisMs)}")
        p.row("Camera to result", millis(s.medianDelayMs))
        p.row("Pictures let go while busy", "${s.dropped} of ${s.received}")
        p.head("Limits of this method")
        Margins.load(0.1, 1.5).check?.let { p.text("The uncertainty margin held for ${fixed(it.held * 100)} % of unseen test pictures instead of the intended ${fixed(it.target * 100)} %. The networks for phones were not checked against measured distances. People and cyclists are often missed. Flat ground is assumed.") }
        for (m in Models.ALL) p.small("${m.version}, ${m.license}, trained on ${m.trainedOn}, SHA-256 ${m.sha256}")
        p.save(to)
    }

    /** A4 pages filled from top to bottom. */
    private inner class Pages {
        private val doc = PdfDocument()
        private var page = next(1)
        private var y = TOP
        private val regular = ResourcesCompat.getFont(context, R.font.overpass) ?: Typeface.DEFAULT
        private fun paint(size: Float, colour: Int, weight: Int = 400) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textSize = size; color = colour; typeface = regular; fontVariationSettings = "'wght' $weight" }
        private val ink = 0xFF1B211F.toInt()
        private val ink2 = 0xFF545D58.toInt()
        private val teal = 0xFF0F4A43.toInt()

        private fun next(n: Int) = doc.startPage(PdfDocument.PageInfo.Builder(595, 842, n).create())
        private fun room(h: Float) {
            if (y + h <= 842 - 48) return
            val n = page.info.pageNumber
            doc.finishPage(page)
            page = next(n + 1)
            y = TOP
        }
        private fun block(s: String, p: TextPaint, x: Float = LEFT, width: Int = WIDTH, after: Float = 6f, advance: Boolean = true): Float {
            val l = StaticLayout.Builder.obtain(s, 0, s.length, p, width).setAlignment(Layout.Alignment.ALIGN_NORMAL).setLineSpacing(1f, 1f).build()
            if (advance) room(l.height.toFloat())
            page.canvas.save()
            page.canvas.translate(x, y)
            l.draw(page.canvas)
            page.canvas.restore()
            if (advance) y += l.height + after
            return l.height.toFloat()
        }
        fun title(s: String) { block(s, paint(20f, teal, 700), after = 8f) }
        fun head(s: String) { room(60f); y += 10; block(s, paint(13f, teal, 700)); page.canvas.drawLine(LEFT, y - 2, LEFT + WIDTH, y - 2, Paint().apply { color = 0xFFDCDAD0.toInt() }); y += 4 }
        fun strong(s: String) { room(50f); y += 4; block(s, paint(10f, ink, 600), after = 2f) }
        fun text(s: String) { block(s, paint(10f, ink)) }
        fun small(s: String) { block(s, paint(8.5f, ink2), after = 3f) }
        fun row(name: String, value: String) {
            room(26f)
            val a = block(name, paint(10f, ink2), width = 190, advance = false)
            val b = block(value, paint(10f, ink, 600), LEFT + 200, WIDTH - 200, advance = false)
            y += maxOf(a, b) + 4
        }
        fun save(to: File) { doc.finishPage(page); to.outputStream().use { doc.writeTo(it) }; doc.close() }
    }

    private companion object { const val LEFT = 48f; const val TOP = 48f; const val WIDTH = 499 }
}
