package org.sightline.mobile

import android.Manifest
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.media.Image
import android.os.SystemClock
import android.util.Log
import androidx.camera.core.ImageInfo
import androidx.camera.core.ImageProxy
import androidx.camera.core.impl.TagBundle
import androidx.camera.core.impl.utils.ExifData
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import java.io.File
import java.nio.ByteBuffer
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.RuleChain
import org.junit.runner.RunWith
import org.sightline.engine.risk.OutputState
import org.sightline.engine.safety.Risk
import org.sightline.engine.risk.Source
import org.sightline.mobile.data.SpeedSource

/**
 * A real road from the first camera byte to the number on the screen. The emulated camera shows no road, so the test hands a
 * picture to the running monitor in the camera's own format. Skipped unless the picture was pushed, see docs/DEVICE_TESTING.md.
 */
@RunWith(AndroidJUnit4::class)
class RoadTest {
    private val ui = createAndroidComposeRule<MainActivity>()
    @get:Rule val rules: RuleChain = RuleChain.outerRule(GrantPermissionRule.grant(Manifest.permission.CAMERA)).around(ui)
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val app get() = instrumentation.targetContext.applicationContext as App
    private val state get() = app.monitor.state.value

    @Test fun adviceAndWarningReachTheScreen() {
        val file = File(app.filesDir, "reference/kitti_0.png")
        assumeTrue(file.exists())
        val before = runBlocking { app.store.settings.filterNotNull().first() }
        runBlocking { app.store.save(before.copy(speedSource = SpeedSource.ENTERED, enteredSpeedKmh = 60.0)) }
        try {
            ui.waitUntil(5000) { app.store.settings.value?.enteredSpeedKmh == 60.0 }
            ui.onAllNodesWithText("Monitor").onFirst().performClick()
            ui.onNodeWithText("Start monitoring").performClick()
            ui.waitUntil(60_000) { state.source == Source.RUNNING }
            // the emulated camera is let go, the picture takes its place
            ui.runOnUiThread { ProcessCameraProvider.getInstance(app).get().unbindAll() }
            val picture = Picture(BitmapFactory.decodeFile(file.path))
            val end = SystemClock.elapsedRealtime() + 90_000
            while (state.latest?.let { it.recommendedSpeed.value != null && it.index > 8 } != true || state.open.isEmpty()) {
                if (SystemClock.elapsedRealtime() > end) break
                app.monitor.onFrame(picture, SystemClock.elapsedRealtime())
                Thread.sleep(60)
            }
            val r = state.latest!!
            Log.i("SightlineTest", "advice ${r.recommendedSpeed.value} distance ${r.clearDistance.value} risk ${r.risk} open ${state.open.map { it.key to it.severity }} ${state.measured.analysis}")
            assertEquals(OutputState.LOW_CONFIDENCE, r.state)
            assertNotNull(r.recommendedSpeed.value)
            assertTrue("60 km/h is above the advice", r.risk == Risk.HIGH || r.risk == Risk.CRITICAL)
            assertTrue(state.open.isNotEmpty())
            repeat(20) { app.monitor.onFrame(picture, SystemClock.elapsedRealtime()); Thread.sleep(60) }
            ui.waitForIdle()
            instrumentation.uiAutomation.takeScreenshot()?.let { b -> File(app.filesDir, "road.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
            ui.onNodeWithText("km/h").assertExists()
            // without new pictures the number must go
            ui.waitUntil(10_000) { ui.onAllNodesWithText("No advice").fetchSemanticsNodes().isNotEmpty() }
        } finally {
            ui.runOnUiThread { app.monitor.stop() }
            runBlocking { app.store.save(before) }
        }
    }

    /** The picture as a camera delivers it: brightness, then colour at half size with two bytes per step. */
    private class Picture(b: Bitmap) : ImageProxy {
        private val w = b.width and 1.inv()
        private val h = b.height and 1.inv()
        private val parts: Array<ImageProxy.PlaneProxy>
        init {
            val px = IntArray(w * h).also { b.getPixels(it, 0, w, 0, 0, w, h) }
            val y = ByteArray(w * h)
            val u = ByteArray(w * h / 2)
            val v = ByteArray(w * h / 2)
            for (i in px.indices) {
                val r = px[i] shr 16 and 255; val g = px[i] shr 8 and 255; val l = px[i] and 255
                val yy = 0.299 * r + 0.587 * g + 0.114 * l
                y[i] = yy.toInt().toByte()
                val row = i / w; val col = i % w
                if (row % 2 == 0 && col % 2 == 0) {
                    val at = row / 2 * w + col
                    u[at] = (128 + 0.564 * (l - yy)).toInt().coerceIn(0, 255).toByte()
                    v[at] = (128 + 0.713 * (r - yy)).toInt().coerceIn(0, 255).toByte()
                }
            }
            fun part(d: ByteArray, step: Int) = object : ImageProxy.PlaneProxy {
                override fun getRowStride() = w
                override fun getPixelStride() = step
                override fun getBuffer(): ByteBuffer = ByteBuffer.wrap(d)
            }
            parts = arrayOf(part(y, 1), part(u, 2), part(v, 2))
        }
        override fun close() = Unit
        override fun getCropRect() = Rect(0, 0, w, h)
        override fun setCropRect(r: Rect?) = Unit
        override fun getFormat() = android.graphics.ImageFormat.YUV_420_888
        override fun getWidth() = w
        override fun getHeight() = h
        override fun getPlanes() = parts
        @androidx.camera.core.ExperimentalGetImage override fun getImage(): Image? = null
        override fun getImageInfo() = object : ImageInfo {
            override fun getTagBundle() = TagBundle.emptyBundle()
            override fun getTimestamp() = SystemClock.elapsedRealtimeNanos()
            override fun getRotationDegrees() = 0
            override fun populateExifData(b: ExifData.Builder) = Unit
        }
    }
}
