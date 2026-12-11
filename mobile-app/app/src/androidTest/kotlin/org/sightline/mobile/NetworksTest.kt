package org.sightline.mobile

import android.graphics.BitmapFactory
import android.os.SystemClock
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.sightline.engine.risk.Analyzer
import org.sightline.engine.risk.EngineSettings
import org.sightline.engine.risk.Provenance
import org.sightline.engine.risk.SpeedInput
import org.sightline.engine.vision.Image
import org.sightline.mobile.ml.NetworkState
import org.sightline.mobile.ml.Networks

/** The networks as installed, on this device's processor. */
@RunWith(AndroidJUnit4::class)
class NetworksTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    @Test fun loadsVerifiesAndAnalyses() {
        val networks = Networks(context.assets)
        val eyes = networks.load()
        assertTrue(networks.state.value is NetworkState.Ready)
        assertTrue("loaded once", eyes === networks.load())
        val grey = Image(ByteArray(960 * 540 * 3) { 120 }, 960, 540)
        val s = EngineSettings()
        val an = Analyzer(eyes, s, s.camera(960, 540))
        val times = ArrayList<Long>()
        repeat(8) {
            val t = SystemClock.elapsedRealtime()
            val r = an.frame(grey, it * 0.3, SpeedInput(30.0, Provenance.ENTERED))
            times.add(SystemClock.elapsedRealtime() - t)
            assertNull("an empty picture supports no speed", r.recommendedSpeed.value)
            assertTrue(r.objects.isEmpty())
        }
        Log.i("SightlineTest", "analysis ms: $times")
        networks.release()
        assertTrue(networks.state.value is NetworkState.Idle)
    }

    /** Optional: pictures pushed to this device, compared with nothing but printed, so that a run can be read. See docs/DEVICE_TESTING.md. */
    @Test fun analysesPushedPictures() {
        val files = File(context.filesDir, "reference").listFiles { f -> f.extension == "png" }?.sorted() ?: return
        val networks = Networks(context.assets)
        val eyes = networks.load()
        for (f in files) {
            val b = BitmapFactory.decodeFile(f.path)
            val px = IntArray(b.width * b.height).also { b.getPixels(it, 0, b.width, 0, 0, b.width, b.height) }
            val d = ByteArray(px.size * 3)
            px.forEachIndexed { i, c -> d[i * 3] = c.toByte(); d[i * 3 + 1] = (c shr 8).toByte(); d[i * 3 + 2] = (c shr 16).toByte() }
            val s = EngineSettings()
            val r = Analyzer(eyes, s, s.camera(b.width, b.height)).frame(Image(d, b.width, b.height), 0.0, SpeedInput.NONE)
            Log.i("SightlineTest", "${f.name} ${r.state} distance ${r.clearDistance.value} advice ${r.recommendedSpeed.value} objects ${r.objects.size} ms ${r.timingsMs}")
            assertEquals(b.width, r.overlay.width)
        }
        networks.release()
    }
}
