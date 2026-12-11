/** View models: what the screens show, kept while the phone is turned. */
package org.sightline.mobile.features

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import android.os.SystemClock
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.sightline.engine.risk.EngineSettings
import org.sightline.engine.risk.LiveAdvice
import org.sightline.engine.risk.liveAdvice
import org.sightline.mobile.App
import org.sightline.mobile.data.AppSettings
import org.sightline.mobile.data.EventRow
import org.sightline.mobile.data.PerformanceRow
import org.sightline.mobile.data.ReadingRow
import org.sightline.mobile.data.ReportRow
import org.sightline.mobile.data.SessionRow
import org.sightline.mobile.monitor.MonitorState

@Composable
inline fun <reified T : ViewModel> vm(key: String? = null, crossinline make: () -> T): T = viewModel(key = key, factory = viewModelFactory { initializer { make() } })

/** A clock for texts that age, such as "0.4 s ago". Stands still while the screen is not visible. */
@Composable
fun rememberNow(everyMs: Long = 250): State<Long> {
    val now = remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(owner) { owner.repeatOnLifecycle(Lifecycle.State.STARTED) { while (true) { now.longValue = SystemClock.elapsedRealtime(); delay(everyMs) } } }
    return now
}

/** The only way a screen learns the current advice: results that are too old give none. */
fun MonitorState.adviceAt(now: Long): LiveAdvice = liveAdvice(source, latest, takenAt?.let { now - it }, problem)

class MonitorModel(private val app: App) : ViewModel() {
    val state = app.monitor.state
    val settings = app.store.settings
    val networks = app.networks.state
    val unsaved = app.store.unsaved
    val lastSession: StateFlow<SessionRow?> = app.store.dao.watchSessions().map { it.firstOrNull() }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)
    fun start() = app.monitor.start()
    fun stop() = app.monitor.stop()
    fun resume() = app.monitor.resume()
    fun switchCamera() = app.monitor.switchCamera()
}

class SettingsModel(private val app: App) : ViewModel() {
    val settings = app.store.settings
    val unsaved = app.store.unsaved
    private val text = MutableStateFlow<String?>(null)
    /** Why the latest change was refused or not stored. */
    val problem: StateFlow<String?> = text.asStateFlow()

    fun change(f: (AppSettings) -> AppSettings) {
        val now = settings.value ?: return
        viewModelScope.launch { text.value = app.store.save(f(now)) }
    }
    fun engine(f: (EngineSettings) -> EngineSettings) = change { it.copy(engine = f(it.engine)) }
    fun deleteEverything(done: () -> Unit) { viewModelScope.launch { app.monitor.stop(); app.reports.deleteAll(); app.store.dao.deleteSessions(); done() } }
}

class HistoryModel(app: App) : ViewModel() {
    val sessions: StateFlow<List<SessionRow>?> = app.store.dao.watchSessions().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)
}

class SessionModel(private val app: App, private val id: Long) : ViewModel() {
    val session: StateFlow<SessionRow?> = app.store.dao.watchSession(id).stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)
    val events: StateFlow<List<EventRow>> = app.store.dao.watchEvents(id).stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val readings = MutableStateFlow<List<ReadingRow>>(emptyList())
    val performance = MutableStateFlow<List<PerformanceRow>>(emptyList())
    val message = MutableStateFlow<String?>(null)

    init { viewModelScope.launch { readings.value = app.store.dao.readings(id); performance.value = app.store.dao.performance(id) } }

    fun report(format: String) { viewModelScope.launch { message.value = runCatching { app.reports.write(id, format) }.fold({ "The report is in Reports." }, { "The report could not be written. ${it.message}" }) } }
    fun delete(done: () -> Unit) { viewModelScope.launch { app.reports.deleteFor(id); app.store.dao.deleteSession(id); done() } }
}

class ReportsModel(private val app: App) : ViewModel() {
    val reports: StateFlow<List<ReportRow>?> = app.store.dao.watchReports().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)
    fun delete(r: ReportRow) { viewModelScope.launch { app.reports.delete(r) } }
}
