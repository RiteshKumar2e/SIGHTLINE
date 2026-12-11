package org.sightline.mobile.data

import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; coerceInputValues = true }

/** Reads and writes the database. Monitoring never waits for it: writes go through a short queue. */
class Store(private val db: Database) {
    val dao = db.dao()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val queue = Channel<suspend () -> Unit>(256)
    private val saving = Mutex()

    private val current = MutableStateFlow<AppSettings?>(null)
    /** Null until the stored settings have been read. */
    val settings: StateFlow<AppSettings?> = current.asStateFlow()
    private val lost = MutableStateFlow(0)
    /** Entries that could not be written, shown to the user instead of hidden. */
    val unsaved: StateFlow<Int> = lost.asStateFlow()

    init {
        scope.launch {
            current.value = load()
            runCatching { closeInterrupted() }.onFailure { report(it) }
            for (write in queue) runCatching { write() }.onFailure { report(it) }
        }
    }

    private fun report(e: Throwable) {
        Log.e("Store", "not saved", e)
        lost.value++
    }

    private suspend fun load(): AppSettings = try {
        dao.setting("app")?.let { json.decodeFromString<AppSettings>(it) }?.takeIf { it.engine.problem() == null } ?: AppSettings()
    } catch (e: Exception) {
        report(e)
        AppSettings()
    }

    /** Applies at once. Values that fail their check are refused with a sentence for the user. */
    suspend fun save(s: AppSettings): String? {
        s.engine.problem()?.let { return it }
        current.value = s
        return saving.withLock { runCatching { dao.put(SettingRow("app", json.encodeToString(s))) }.fold({ null }, { report(it); "The setting is used now but could not be saved." }) }
    }

    /** Queues a write. A full queue counts as lost, so the analysis is never held up. */
    fun later(write: suspend () -> Unit) {
        if (queue.trySend(write).isFailure) lost.value++
    }

    /** Android may end the app at any time. Such a session ends with its last reading. */
    private suspend fun closeInterrupted() {
        for (s in dao.unfinished()) {
            val readings = dao.readings(s.id)
            dao.resolveEvents(s.id)
            dao.update(s.copy(endedAt = readings.lastOrNull()?.at ?: s.startedAt, interrupted = true, events = dao.events(s.id).size,
                lowestAdviceKmh = readings.mapNotNull { it.adviceKmh }.minOrNull()))
        }
    }
}
