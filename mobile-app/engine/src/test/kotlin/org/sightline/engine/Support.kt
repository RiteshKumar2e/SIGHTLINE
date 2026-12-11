package org.sightline.engine

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.sightline.engine.ml.Eyes
import org.sightline.engine.risk.EngineSettings
import org.sightline.engine.vision.Detection
import org.sightline.engine.vision.Grid
import org.sightline.engine.vision.Image
import org.sightline.engine.vision.RoadMasks

fun near(expected: Double?, actual: Double?, relative: Double = 1e-6) {
    if (expected == null || actual == null) return assertEquals(expected, actual)
    assertTrue("expected $expected, got $actual", abs(expected - actual) <= relative * max(1.0, abs(expected)))
}

/** A straight road that reaches `clear` metres on flat ground. For tests only: nothing like it exists in the app. */
class FakeEyes(var clear: Double = 60.0, var prob: Float = 0.95f, val settings: EngineSettings = EngineSettings()) : Eyes {
    var objects = emptyList<Detection>()
    override fun road(img: Image): RoadMasks {
        val w = img.width
        val cam = settings.camera(w, img.height)
        val data = FloatArray(w * img.height) { 0.02f }
        for (v in 0 until img.height) {
            val rho = cam.rho(v + 0.5)
            if (rho > 0 && 1 / rho <= clear) data.fill(prob, v * w + max(0, cam.col(-3.5, 1 / rho).toInt()), v * w + min(w, cam.col(3.5, 1 / rho).toInt()))
        }
        return RoadMasks(Grid(data, w, img.height), Grid(FloatArray(w * img.height), w, img.height), 1.0)
    }
    override fun objects(img: Image, side: Int) = objects
}

fun draw(width: Int, height: Int, f: (Int, Int) -> Double): Image {
    val data = ByteArray(width * height * 3)
    for (y in 0 until height) for (x in 0 until width) data.fill(f(x, y).coerceIn(0.0, 255.0).toInt().toByte(), (y * width + x) * 3, (y * width + x) * 3 + 3)
    return Image(data, width, height)
}

/** Textured daytime picture, so the image-quality gates pass. */
fun scene(width: Int = 640, height: Int = 360): Image {
    var s = 1L
    return draw(width, height) { _, y -> s = s * 48271 % 2147483647; (if (y < height / 2) 170 else 120) + (s % 120) - 60.0 }
}
