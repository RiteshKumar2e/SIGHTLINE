/** The Kotlin engine against numbers from the original reference implementation and from the SIGHTLINE backend. */
package org.sightline.engine

import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import javax.imageio.ImageIO
import kotlin.math.abs
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.sightline.engine.ml.ModelSpec
import org.sightline.engine.ml.Models
import org.sightline.engine.ml.Network
import org.sightline.engine.ml.NetworkEyes
import org.sightline.engine.risk.Analyzer
import org.sightline.engine.risk.EngineSettings
import org.sightline.engine.risk.Provenance
import org.sightline.engine.risk.SpeedInput
import org.sightline.engine.safety.Friction
import org.sightline.engine.safety.Margins
import org.sightline.engine.safety.SafetyInputs
import org.sightline.engine.safety.classify
import org.sightline.engine.safety.maxSpeedForDistance
import org.sightline.engine.safety.recommend
import org.sightline.engine.safety.stoppingDistance
import org.sightline.engine.vision.Camera
import org.sightline.engine.vision.Image

private operator fun JsonElement.get(k: String): JsonElement = jsonObject.getValue(k)
private fun JsonElement.num(k: String): Double? = (jsonObject[k] as? JsonPrimitive)?.doubleOrNull
private fun JsonElement.text(k: String): String = get(k).jsonPrimitive.content

fun network(spec: ModelSpec): ByteBuffer = RandomAccessFile(File(System.getProperty("sightline.networks"), spec.file), "r").channel.use { it.map(FileChannel.MapMode.READ_ONLY, 0, it.size()) }

fun picture(file: File): Image {
    val b = ImageIO.read(file)
    val data = ByteArray(b.width * b.height * 3)
    for (y in 0 until b.height) for (x in 0 until b.width) {
        val rgb = b.getRGB(x, y)
        val at = (y * b.width + x) * 3
        data[at] = rgb.toByte()
        data[at + 1] = (rgb shr 8).toByte()
        data[at + 2] = (rgb shr 16).toByte()
    }
    return Image(data, b.width, b.height)
}

class ParityTest {
    private val golden = Json.parseToJsonElement(ParityTest::class.java.getResource("/golden.json")!!.readText())

    @Test fun stoppingDistanceAndItsInverse() {
        for (c in golden["stopping"].jsonArray) {
            val f = Friction.resolve(c.text("friction"))
            near(c.num("mu"), f.at(c.num("v")!!))
            near(c.num("stop"), stoppingDistance(c.num("v")!!, c.num("t")!!, f, c.num("grade")!!).takeIf { it.isFinite() })
            near(c.num("speed"), maxSpeedForDistance(c.num("d")!!, c.num("t")!!, f, c.num("grade")!!, 5.0))
        }
    }

    @Test fun calibratedMargins() {
        for (c in golden["margins"].jsonArray) {
            val m = Margins.load(c.num("alpha")!!, c.num("inflation")!!, c.text("variant") == "fast")
            near(c.num("q_theta"), m.qTheta)
            near(c.num("q_kappa"), m.qKappa)
            assertEquals(c["calibrated"].jsonPrimitive.booleanOrNull, m.calibrated)
        }
    }

    @Test fun recommendationAndRisk() {
        for (c in golden["engine"].jsonArray) {
            val r = recommend(SafetyInputs(c.num("rho"), c.num("kappa"), 1.3, Friction.resolve("irc66"), 2.5, c.num("grade")!!, 5.0, 0.15, 0.0, 80 / 3.6, "configured ceiling"), Margins.load(0.1, 1.5, fast = false))
            near(c.num("speed"), r.speed)
            near(c.num("point"), r.point)
            near(c.num("d_lower"), r.dLower)
            near(c.num("v_sight"), r.vSight)
            near(c.num("v_curve"), r.vCurve)
            assertEquals(c.text("limiting"), r.limiting)
            val (risk, text) = classify(c.num("v"), r)
            assertEquals(c.text("risk"), risk.name.lowercase())
            assertEquals(c.text("text"), text)
        }
    }

    @Test fun cameraGeometry() {
        val cam = Camera.of(1280, 720, Camera.focal(1280, 70.0), 1.3, 0.46)
        val c = golden["camera"]
        near(c.num("f"), cam.f)
        fun list(k: String) = c[k].jsonArray.map { it.jsonPrimitive.doubleOrNull!! }
        list("rows").forEachIndexed { i, v -> near(list("rho")[i], cam.rho(v)) }
        list("dist").forEachIndexed { i, d -> near(list("row")[i], cam.row(d)) }
    }

    /** Real footage through the real networks. The pictures are not in the repository, see docs/ARCHITECTURE.md. */
    @Test fun wholeFramesOnRealFootage() {
        val dir = File(System.getProperty("sightline.reference"))
        assumeTrue("reference pictures are not on this computer", File(dir, "frames.json").exists())
        NetworkEyes(Network.load(Models.ROAD, network(Models.ROAD)), Network.load(Models.OBJECTS, network(Models.OBJECTS))).use { eyes ->
            var an: Analyzer? = null
            var sample = ""
            var bends = 0
            for (f in Json.parseToJsonElement(File(dir, "frames.json").readText()).jsonArray) {
                val img = picture(File(dir, f.text("image")))
                if (an == null || sample != f.text("sample")) {
                    sample = f.text("sample")
                    val s = f["settings"]
                    val settings = EngineSettings(cameraHeightM = s.num("camera_height_m")!!, domainInflation = s.num("domain_inflation") ?: 1.5, postedLimitKmh = s.num("posted_limit_kmh"),
                        lightMode = (s.jsonObject["light_mode"] as? JsonPrimitive)?.content ?: "auto")
                    an = Analyzer(eyes, settings, Camera.of(img.width, img.height, s.num("focal_px") ?: Camera.focal(img.width, s.num("hfov_deg")!!), settings.cameraHeightM, s.num("horizon_frac") ?: 0.5))
                }
                val r = an.frame(img, f.num("t")!!, SpeedInput(60.0, Provenance.ENTERED), f.num("index")!!.toInt())
                val e = f["result"]
                val name = f.text("image")
                println("$name valid ${r.valid} distance ${r.clearDistance.value} / ${e["clear_distance"].num("value")} advice ${r.recommendedSpeed.value} / ${e["recommended_speed"].num("value")} radius ${r.curveRadius.value} / ${e["curve_radius"].num("value")} ms ${r.timingsMs.mapValues { it.value.toInt() }}")
                assertEquals(name, e["valid"].jsonPrimitive.booleanOrNull, r.valid)
                assertEquals(name, e.text("light"), r.light)
                assertEquals(name, e.text("risk"), r.risk.name.lowercase())
                assertEquals(name, e.text("limiting"), r.limiting)
                assertEquals(name, (e["reasons"] as JsonArray).map { it.jsonPrimitive.content }, r.reasons)
                assertEquals(name, (e["objects"] as JsonArray).map { it.text("label") }.sorted(), r.objects.map { it.label }.sorted())
                assertEquals(name, (e["cues"] as JsonObject).keys, r.cues.keys)
                near(e["clear_distance"].num("value"), r.clearDistance.value, 0.02)
                near(e["clear_distance"].num("lower"), r.clearDistance.lower, 0.02)
                val a = e["recommended_speed"].num("value")
                if (a == null) assertEquals(name, null, r.recommendedSpeed.value) else assertTrue("$name: $a, got ${r.recommendedSpeed.value}", abs(a - r.recommendedSpeed.value!!) < 0.5)
                val radius = e["curve_radius"].num("value")
                if (radius != null && radius < 500) { bends++; near(radius, r.curveRadius.value, 0.05) }
            }
            println("$bends bends compared")
        }
    }
}
