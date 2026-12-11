package org.sightline.mobile.monitor

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.SystemClock
import android.util.Log
import androidx.camera.core.CameraState
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.ProcessLifecycleOwner
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import org.sightline.engine.alert.AlertPolicy
import org.sightline.engine.median
import org.sightline.engine.ml.ModelException
import org.sightline.engine.ml.Models
import org.sightline.engine.perf.Pacer
import org.sightline.engine.perf.Plan
import org.sightline.engine.perf.Samples
import org.sightline.engine.perf.Spread
import org.sightline.engine.risk.Analyzer
import org.sightline.engine.risk.EventEngine
import org.sightline.engine.risk.FrameResult
import org.sightline.engine.risk.OutputState
import org.sightline.engine.risk.Provenance
import org.sightline.engine.risk.RoadEvent
import org.sightline.engine.risk.Source
import org.sightline.engine.risk.SpeedInput
import org.sightline.engine.roundEven
import org.sightline.engine.sensor.GpsReading
import org.sightline.engine.sensor.GpsState
import org.sightline.engine.vision.resize
import org.sightline.mobile.alerts.Notifier
import org.sightline.mobile.alerts.Sounder
import org.sightline.mobile.camera.CameraFeed
import org.sightline.mobile.camera.NoCameraException
import org.sightline.mobile.camera.RawFrame
import org.sightline.mobile.data.AppSettings
import org.sightline.mobile.data.EventRow
import org.sightline.mobile.data.NetworkRow
import org.sightline.mobile.data.PerformanceRow
import org.sightline.mobile.data.ReadingRow
import org.sightline.mobile.data.SensorRow
import org.sightline.mobile.data.SessionRow
import org.sightline.mobile.data.SpeedSource
import org.sightline.mobile.data.Store
import org.sightline.mobile.data.json
import org.sightline.mobile.location.GpsSource
import org.sightline.mobile.ml.Networks
import org.sightline.mobile.perf.DeviceHealth
import org.sightline.mobile.perf.Health

/** Long side of the analysed picture. Distances do not improve beyond it, because the road network sees 320 px. */
private const val PICTURE_SIDE = 960
private const val TAG = "Sightline"
private const val READING_EVERY_MS = 5000L
private const val HEALTH_EVERY_MS = 15_000L
private const val CAMERA_SILENT_MS = 5000L

data class Measured(val analysis: Spread? = null, val delay: Spread? = null, val fps: Double? = null, val health: Health? = null)

data class MonitorState(
    val running: Boolean = false,
    val source: Source = Source.PAUSED,
    val problem: String? = null,
    val sessionId: Long? = null,
    val startedAt: Long = 0,                 // wall clock
    val front: Boolean = false,
    val latest: FrameResult? = null,
    val takenAt: Long? = null,               // elapsed clock, of the latest result's picture
    val gps: GpsReading? = null,
    val open: List<RoadEvent> = emptyList(),
    val recent: List<RoadEvent> = emptyList(),
    val received: Int = 0,
    val analysed: Int = 0,
    val dropped: Int = 0,
    val failed: Int = 0,
    val plan: Plan? = null,
    val measured: Measured = Measured(),
)

/**
 * Runs the camera, the analysis and everything that follows from a result. One picture is analysed at a time; pictures that arrive
 * meanwhile are counted and let go, so a slow phone gets fewer results but never old ones.
 */
class Monitor(
    private val context: Context, private val store: Store, private val networks: Networks, private val gps: GpsSource,
    private val health: DeviceHealth, private val sounder: Sounder, private val notifier: Notifier,
) : LifecycleOwner {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val work = Executors.newSingleThreadExecutor { Thread(it, "analysis") }.asCoroutineDispatcher()
    private val registry = LifecycleRegistry(this)
    override val lifecycle: Lifecycle get() = registry
    private val feed = CameraFeed(context)

    private val flow = MutableStateFlow(MonitorState())
    val state: StateFlow<MonitorState> = flow.asStateFlow()
    val running: Boolean get() = flow.value.running

    private var loop: Job? = null
    private var opening: Job? = null
    private var visible = false
    @Volatile private var session: Session? = null
    @Volatile private var accepting = false
    private val busy = AtomicBoolean(false)
    private val received = AtomicInteger()
    private val dropped = AtomicInteger()
    @Volatile private var lastFrameAt = 0L
    @Volatile private var lastStart = 0L
    private val raw = RawFrame()

    /** What belongs to one session. Used on the analysis thread only, except for its settings. */
    private class Session(val settings: AppSettings, val startedElapsed: Long, val row: SessionRow) {
        var analyzer: Analyzer? = null
        var events = EventEngine()
        val policy = AlertPolicy(settings.soundFrom)
        val pacer = Pacer()
        val analysis = Samples()
        val delay = Samples()
        val ends = ArrayDeque<Long>()
        var index = 0
        var analysed = 0
        var failed = 0
        var failedInRow = 0
        var valid = 0
        val risks = HashMap<String, Int>()
        val advice = ArrayList<Float>()
        var lastReading = 0L
        var lastTaken = 0L
        var eventCount = 0
        fun seconds() = (SystemClock.elapsedRealtime() - startedElapsed) / 1000.0
    }

    // the app comes and goes

    fun watchAppVisibility() {
        registry.currentState = Lifecycle.State.CREATED
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) { visible = true; notifier.clearWarning(); if (running && flow.value.source !in listOf(Source.STARTING, Source.RUNNING)) resume() }
            override fun onStop(owner: LifecycleOwner) {
                visible = false
                if (running && session?.settings?.background != true) pause("Paused while another app is in front.")
                else if (!running) scope.launch { delay(30_000); if (!running && !visible) withContext(work) { networks.release() } }
            }
        })
    }

    fun show(s: Preview.SurfaceProvider?) = feed.show(s)
    fun turn(displayRotation: Int) = feed.turn(displayRotation)

    private fun cameraAllowed() = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    // start and stop

    fun start() {
        if (running) return
        if (!cameraAllowed()) { flow.update { MonitorState(source = Source.NO_PERMISSION) }; return }
        flow.value = MonitorState(running = true, source = Source.STARTING, startedAt = System.currentTimeMillis())
        received.set(0); dropped.set(0); lastStart = 0
        loop = scope.launch {
            val settings = store.settings.filterNotNull().first()
            flow.update { it.copy(front = settings.frontCamera) }
            val battery = withContext(Dispatchers.Default) { health.read().batteryPercent }
            val row = SessionRow(startedAt = flow.value.startedAt, settings = json.encodeToString(settings), frontCamera = settings.frontCamera,
                networks = Models.ALL.joinToString("\n") { "${it.file} ${it.sha256}" }, batteryStart = battery)
            val id = runCatching { store.dao.add(row) }.getOrElse { store.later { throw it }; null }
            MonitorService.start(context)
            if (settings.speedSource == SpeedSource.GPS) gps.start()
            session = Session(settings, SystemClock.elapsedRealtime(), row.copy(id = id ?: 0))
            flow.update { it.copy(sessionId = id) }
            try {
                withContext(work) { networks.load() }
                store.later { record() }
            } catch (e: ModelException) {
                fail(e.message!!)
                return@launch
            }
            if (visible || settings.background) resume() else pause("Paused while another app is in front.")
            watch()
        }
    }

    private suspend fun record() {
        val ms = (networks.state.value as? org.sightline.mobile.ml.NetworkState.Ready)?.loadMs ?: return
        for (m in Models.ALL) store.dao.put(NetworkRow(m.key, m.file, m.version, m.sha256, m.license, System.currentTimeMillis(), ms[m.key] ?: 0))
    }

    /** Looks every second for things that no callback reports: a silent camera, a withdrawn permission, the phone's health. */
    private suspend fun watch() {
        var healthAt = 0L
        var sensorAt = 0L
        while (scope.isActive && running) {
            val s = session ?: return
            val now = SystemClock.elapsedRealtime()
            if (accepting && now - lastFrameAt > CAMERA_SILENT_MS && flow.value.source == Source.RUNNING) flow.update { it.copy(source = Source.NO_CAMERA, problem = "The camera delivers no pictures.") }
            if (!cameraAllowed() && flow.value.source != Source.NO_PERMISSION) { breakOff(Source.NO_PERMISSION, null) }
            val reading = if (s.settings.speedSource == SpeedSource.GPS) gps.read() else null
            flow.update { it.copy(gps = reading, received = received.get(), dropped = dropped.get()) }
            val id = flow.value.sessionId
            if (reading != null && id != null && now - sensorAt >= READING_EVERY_MS) {
                sensorAt = now
                val f = gps.fix
                val keep = s.settings.keepPositions
                store.later {
                    store.dao.add(SensorRow(sessionId = id, at = System.currentTimeMillis(), gpsState = reading.state.name, accuracyM = f?.accuracyM, speedAccuracyKmh = f?.speedAccuracyMs?.let { it * 3.6 },
                        fixAgeMs = f?.let { now - it.elapsedMs }, latitude = if (keep) f?.latitude else null, longitude = if (keep) f?.longitude else null))
                }
            }
            if (now - healthAt >= HEALTH_EVERY_MS) {
                healthAt = now
                val h = withContext(Dispatchers.Default) { health.read() }
                flow.update { it.copy(measured = it.measured.copy(health = h)) }
                val m = flow.value
                if (id != null) store.later {
                    store.dao.add(PerformanceRow(sessionId = id, at = System.currentTimeMillis(), analysisMs = m.measured.analysis?.p50, delayMs = m.measured.delay?.p50, framesPerSecond = m.measured.fps,
                        dropped = m.dropped, cpuPercent = h.cpuPercent, memoryMb = h.memoryMb, batteryPercent = h.batteryPercent, batteryC = h.batteryC, thermal = h.thermal, reduced = m.plan?.reduced == true))
                }
            }
            delay(1000)
        }
    }

    fun switchCamera() {
        val s = store.settings.value ?: return
        val front = !flow.value.front
        scope.launch { store.save(s.copy(frontCamera = front)) }
        flow.update { it.copy(front = front) }
        if (running && flow.value.source != Source.FAILED) { freshView(); resume() }
    }

    /** Opens the camera, or opens it again after a break. */
    fun resume() {
        val s = session ?: return
        if (!running || flow.value.source == Source.FAILED) return
        if (!cameraAllowed()) return breakOff(Source.NO_PERMISSION, null)
        if (s.settings.speedSource == SpeedSource.GPS) gps.start()
        opening?.cancel()
        opening = scope.launch {
            flow.update { it.copy(source = Source.STARTING, problem = null) }
            registry.currentState = Lifecycle.State.RESUMED
            try {
                lastFrameAt = SystemClock.elapsedRealtime()
                accepting = true
                feed.open(this@Monitor, flow.value.front, ::onFrame, ::onCamera)
            } catch (e: NoCameraException) {
                breakOff(Source.NO_CAMERA, e.message)
            }
        }
    }

    private fun pause(why: String) = breakOff(Source.PAUSED, why)

    private fun breakOff(source: Source, why: String?) {
        opening?.cancel()
        accepting = false
        feed.close()
        if (registry.currentState.isAtLeast(Lifecycle.State.CREATED)) registry.currentState = Lifecycle.State.CREATED
        if (source == Source.PAUSED) gps.stop()
        flow.update { it.copy(source = source, problem = why, latest = null, takenAt = null) }
        freshView()
    }

    /** After a break nothing learned before it may support a speed. */
    private fun freshView() {
        val s = session ?: return
        scope.launch(work) {
            s.analyzer = null
            publish(s, s.events.closeAll(s.seconds(), System.currentTimeMillis()), sound = false)
        }
    }

    private fun onCamera(c: CameraState) {
        if (!running || !accepting) return
        val e = c.error ?: return
        flow.update {
            it.copy(source = Source.NO_CAMERA, latest = null, takenAt = null, problem = when (e.code) {
                CameraState.ERROR_CAMERA_IN_USE, CameraState.ERROR_MAX_CAMERAS_IN_USE -> "Another app is using the camera. SIGHTLINE continues when it is free."
                CameraState.ERROR_CAMERA_DISABLED -> "The camera is blocked on this phone."
                CameraState.ERROR_DO_NOT_DISTURB_MODE_ENABLED -> "The camera cannot open while Do Not Disturb is on."
                else -> "The camera stopped. SIGHTLINE tries to open it again."
            })
        }
        freshView()
    }

    private fun fail(why: String) {
        accepting = false
        feed.close()
        registry.currentState = Lifecycle.State.CREATED
        flow.update { it.copy(source = Source.FAILED, problem = why, latest = null, takenAt = null) }
    }

    fun stop() {
        if (!running) return
        opening?.cancel()
        loop?.cancel()
        accepting = false
        feed.close()
        registry.currentState = Lifecycle.State.CREATED
        gps.stop()
        val s = session
        session = null
        val id = flow.value.sessionId
        val end = System.currentTimeMillis()
        flow.update { it.copy(running = false, source = Source.PAUSED, problem = null, latest = null, takenAt = null, open = emptyList(), gps = null) }
        MonitorService.stop(context)
        if (s == null || id == null) return
        scope.launch(work) { // after the picture in progress
            publish(s, s.events.closeAll(s.seconds(), end), sound = false, id)
            val battery = health.read().batteryPercent
            val advice = s.advice.map { it.toDouble() }.toDoubleArray()
            val row = s.row.copy(id = id, endedAt = end, received = received.get(), analysed = s.analysed, dropped = dropped.get(), failed = s.failed, valid = s.valid, risks = json.encodeToString(s.risks.toMap()),
                lowestAdviceKmh = advice.minOrNull(), medianAdviceKmh = median(advice).takeIf { it.isFinite() }, medianAnalysisMs = s.analysis.read()?.p50, slowAnalysisMs = s.analysis.read()?.p95,
                medianDelayMs = s.delay.read()?.p50, batteryEnd = battery, events = s.eventCount)
            store.later { store.dao.update(row) }
        }
    }

    // pictures

    /** Camera thread. Copies the picture only when it will be analysed. Visible to RoadTest, which hands in pictures of a real road. */
    internal fun onFrame(p: ImageProxy, takenAt: Long) {
        val s = session
        if (!accepting || s == null) return
        received.incrementAndGet()
        val now = SystemClock.elapsedRealtime()
        lastFrameAt = now
        if (flow.value.source != Source.RUNNING) flow.update { it.copy(source = Source.RUNNING, problem = null) }
        val plan = s.pacer.let { synchronized(it) { it.plan(health.thermal, health.saving || s.settings.saveBattery) } }
        if (plan.paused || now - lastStart < plan.intervalMs) {
            if (flow.value.plan?.reason != plan.reason) flow.update { it.copy(plan = plan) }
            return
        }
        if (!busy.compareAndSet(false, true)) { dropped.incrementAndGet(); return }
        lastStart = now
        raw.copy(p, takenAt)
        scope.launch(work) {
            try { analyse(s, plan) } finally { busy.set(false) }
        }
    }

    private fun speedInput(s: AppSettings): SpeedInput = when (s.speedSource) {
        SpeedSource.NONE -> SpeedInput.NONE
        SpeedSource.ENTERED -> (store.settings.value ?: s).enteredSpeedKmh?.let { SpeedInput(it, Provenance.ENTERED, "Typed by you, not measured") } ?: SpeedInput.NONE
        SpeedSource.GPS -> gps.read().let { if (it.state == GpsState.OK) SpeedInput(it.speedKmh, Provenance.MEASURED, it.text) else SpeedInput(null, Provenance.UNAVAILABLE, it.text) }
    }

    /** Analysis thread. */
    private fun analyse(s: Session, plan: Plan) {
        val start = SystemClock.elapsedRealtime()
        val takenAt = raw.takenAt
        try {
            val full = raw.upright()
            val k = PICTURE_SIDE.toDouble() / maxOf(full.width, full.height)
            val img = if (k < 1) resize(full, roundEven(full.width * k), roundEven(full.height * k), area = true) else full
            // after a break, such as cooling down, nothing seen before it may support a speed
            if (takenAt - s.lastTaken > 3000) s.analyzer = null
            s.lastTaken = takenAt
            val an = s.analyzer?.takeIf { it.cam.width == img.width && it.cam.height == img.height }
                ?: Analyzer(networks.load(), s.settings.engine, s.settings.engine.camera(img.width, img.height)).also { s.analyzer = it }
            val r = an.frame(img, (takenAt - s.startedElapsed) / 1000.0, speedInput(s.settings), s.index++, plan.objectSide)
            val done = SystemClock.elapsedRealtime()
            s.failedInRow = 0
            s.analysed++
            if (r.valid) s.valid++
            s.risks.merge(r.risk.name, 1, Int::plus)
            r.recommendedSpeed.value?.let { if (s.advice.size < 100_000) s.advice.add(it.toFloat()) }
            synchronized(s.pacer) { s.pacer.add((done - start).toDouble()) }
            s.analysis.add((done - start).toDouble())
            if (Log.isLoggable(TAG, Log.DEBUG)) Log.d(TAG, "picture ${r.index}: ${done - start} ms ${r.timingsMs.mapValues { it.value.toInt() }}, ${r.state}")
            s.delay.add((done - takenAt).toDouble())
            s.ends.addLast(done)
            while (s.ends.size > 2 && done - s.ends.first() > 10_000) s.ends.removeFirst()
            val fps = if (s.ends.size < 3) null else (s.ends.size - 1) * 1000.0 / (done - s.ends.first())
            if (session !== s || !accepting) return // stopped or paused meanwhile
            publish(s, s.events.update(r, s.seconds(), System.currentTimeMillis()), sound = true)
            flow.update { it.copy(latest = r, takenAt = takenAt, analysed = s.analysed, failed = s.failed, received = received.get(), dropped = dropped.get(), plan = plan, open = s.events.open,
                measured = it.measured.copy(analysis = s.analysis.read(), delay = s.delay.read(), fps = fps)) }
            if (done - s.lastReading >= READING_EVERY_MS) { s.lastReading = done; keep(r) }
        } catch (e: ModelException) {
            scope.launch { fail(e.message!!) }
        } catch (e: OutOfMemoryError) {
            Log.e("Monitor", "out of memory", e)
            scope.launch { fail("This phone ran out of memory. Close other apps and start again.") }
        } catch (e: Exception) {
            Log.e("Monitor", "picture not analysed", e)
            s.failed++
            s.analyzer = null
            if (++s.failedInRow >= 5) scope.launch { fail("Five pictures in a row could not be analysed. ${e.message ?: ""}") }
        }
    }

    private fun keep(r: FrameResult) {
        val id = flow.value.sessionId ?: return
        store.later {
            store.dao.add(ReadingRow(sessionId = id, at = System.currentTimeMillis(), state = r.state.name, risk = r.risk.name, speedKmh = r.speed.value, speedSource = r.speed.provenance.name,
                adviceKmh = r.recommendedSpeed.value, distanceM = r.clearDistance.value, distanceLowerM = r.clearDistance.lower, radiusM = r.curveRadius.value, limiting = r.limiting,
                roadScore = r.confidence.value, light = r.light))
        }
    }

    /** Stores what changed, and makes at most one sound. */
    private fun publish(s: Session, changed: List<RoadEvent>, sound: Boolean, id: Long? = flow.value.sessionId) {
        if (changed.isEmpty()) return
        s.eventCount = maxOf(s.eventCount, changed.maxOf { it.id })
        if (sound) s.policy.choose(changed, SystemClock.elapsedRealtime())?.let {
            if (s.settings.sound) sounder.play(it.severity)
            if (s.settings.notify && !visible) notifier.warn(it)
        }
        flow.update { st -> st.copy(open = s.events.open, recent = (changed + st.recent).distinctBy { it.id }.sortedByDescending { it.startedAt }.take(30)) }
        if (id != null) for (e in changed) store.later {
            store.dao.put(EventRow(id, e.id, e.key, e.severity.name, e.stage.name, e.title, e.detail, e.confidence, e.startedAt, e.updatedAt, e.frames, json.encodeToString(e.evidence)))
        }
    }
}
