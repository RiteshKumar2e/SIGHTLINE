package org.sightline.mobile.features

import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import org.sightline.mobile.App
import org.sightline.mobile.data.ReportRow
import org.sightline.mobile.design.Body
import org.sightline.mobile.design.Ink
import org.sightline.mobile.design.MainButton
import org.sightline.mobile.design.Page
import org.sightline.mobile.design.Panel
import org.sightline.mobile.design.PlainButton
import org.sightline.mobile.design.Rule
import org.sightline.mobile.design.Small
import org.sightline.mobile.openTab

@Composable
fun ReportsScreen(app: App, nav: NavHostController) {
    val model = vm { ReportsModel(app) }
    val list by model.reports.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var problem by remember { mutableStateOf<String?>(null) }
    var deleting by remember { mutableStateOf<ReportRow?>(null) }
    fun send(r: ReportRow, share: Boolean) {
        val uri = app.reports.uri(r)
        if (uri == null) { problem = "This file is no longer on the phone."; return }
        val type = if (r.format == "pdf") "application/pdf" else "text/csv"
        val i = if (share) Intent.createChooser(Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null)
        else Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        problem = try { context.startActivity(i); null } catch (_: ActivityNotFoundException) { "No app on this phone can open this file." }
    }
    Page("Reports", nav::popBackStack) {
        val rows = list
        if (rows == null) Body("Loading the reports.")
        else if (rows.isEmpty()) Panel {
            Body("There are no reports yet. Open a session in History and make one.")
            MainButton("Open History", { nav.openTab("history") }, icon = "history")
        } else Panel {
            rows.forEachIndexed { i, r ->
                if (i > 0) Rule()
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(r.file, style = MaterialTheme.typography.titleSmall)
                    Small("${if (r.format == "pdf") "PDF report" else "Table of readings"}, made ${dateOf(r.createdAt)}")
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        PlainButton("Open", { send(r, false) })
                        PlainButton("Share", { send(r, true) })
                        PlainButton("Delete", { deleting = r })
                    }
                }
            }
        }
        problem?.let { Body(it, Ink.red) }
        Small("Reports stay on this phone until you share them yourself.")
    }
    deleting?.let { r -> Ask("Delete this report?", "The session itself is kept.", "Delete", { deleting = null }) { model.delete(r); deleting = null } }
}
