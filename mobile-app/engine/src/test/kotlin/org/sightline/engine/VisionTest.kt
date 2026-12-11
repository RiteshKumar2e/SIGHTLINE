package org.sightline.engine

import java.nio.ByteBuffer
import java.nio.FloatBuffer
import kotlin.math.abs
import kotlin.math.exp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.sightline.engine.ml.ModelException
import org.sightline.engine.ml.Models
import org.sightline.engine.ml.TensorShape
import org.sightline.engine.ml.contractError
import org.sightline.engine.ml.decodeObjects
import org.sightline.engine.ml.verify
import org.sightline.engine.vision.Camera
import org.sightline.engine.vision.Image
import org.sightline.engine.vision.Mask
import org.sightline.engine.vision.Plane
import org.sightline.engine.vision.assess
import org.sightline.engine.vision.components
import org.sightline.engine.vision.estimatePath
import org.sightline.engine.vision.fromYuv
import org.sightline.engine.vision.laneSegments
import org.sightline.engine.vision.outlines
import org.sightline.engine.vision.resize

class VisionTest {
    private val w = 960
    private val h = 540
    private val cam = Camera.of(w, h, Camera.focal(w, 70.0), 1.3, 0.45)

    /** Dark road under a bright sky, with posts of strong contrast around the horizon. */
    private fun clear(x: Int, y: Int) = (if (y < cam.horizon) 190.0 else 90.0) + if (x % 40 < 8) -70 else 0

    /** Koschmieder's law over flat ground. */
    private fun fog(range: Double) = draw(w, h) { _, y -> val rho = cam.rho(y.toDouble()); val t = if (rho > 0) exp(-3 / (rho * range)) else 0.0; 60 * t + 200 * (1 - t) }

    @Test fun lightFogAndBlur() {
        val day = assess(draw(w, h, ::clear), cam)
        assertEquals("day", day.light)
        assertTrue(!day.haze && day.fogRange == null && day.sharpness > 100)
        val dark = draw(w, h) { x, y -> clear(x, y) * 0.08 }
        assertEquals("night", assess(dark, cam).light)
        assertEquals("a declaration wins", "day", assess(dark, cam, "day").light)
        val at = listOf(30.0, 50.0, 80.0).associateWith { assess(fog(it), cam).fogRange!! }
        for ((m, seen) in at) assertTrue("$m m, got $seen", abs(seen / m - 1) < 0.25)
        assertTrue(at.getValue(30.0) < at.getValue(80.0))
        assertNull(assess(fog(50.0), cam, "night").fogRange)
        assertEquals(0.0, assess(draw(w, h) { _, _ -> 128.0 }, cam).sharpness, 0.0)
    }

    @Test fun aDrawnBendIsMeasured() {
        // known weakness, kept from the reference: the tighter bend reads too gentle
        for ((radius, tolerance) in listOf(-200.0 to 0.1, 400.0 to 0.1, 80.0 to 0.6)) {
            val lane = Mask(BooleanArray(w * h), w, h)
            for (side in listOf(-1.75, 1.75)) for (v in 0 until h) {
                val rho = cam.rho(v + 0.5)
                if (rho <= 1.0 / 45) continue
                val z = 1 / rho
                val u = cam.col(side + z * z / 2 / radius, z).toInt()
                for (x in u - 1..u + 1) if (x in 0 until w) lane.data[v * w + x] = true
            }
            val p = estimatePath(Mask(BooleanArray(w * h), w, h), laneSegments(lane, 1.0), 1.0, cam)!!
            assertEquals("lane lines", p.source)
            assertTrue("${1 / p.kappa} for $radius", abs(1 / p.kappa / radius - 1) < tolerance)
        }
    }

    @Test fun resizingKeepsAveragesAndRamps() {
        val ramp = draw(90, 30) { x, _ -> x * 2.0 }
        val small = resize(ramp, 30, 10, area = true)
        for (x in 0 until 30) assertEquals(x * 6 + 2, small.data[x * 3].toInt() and 255)
        val odd = resize(draw(101, 77) { _, _ -> 77.0 }, 64, 48, area = true)
        assertTrue(odd.data.all { it.toInt() == 77 })
        val big = resize(ramp, 180, 60, area = false)
        assertEquals(0, big.data[0].toInt())
        assertEquals(178, big.data[179 * 3].toInt() and 255)
    }

    @Test fun cameraFramesAreTurnedUpright() {
        // 4 x 2, brightness counts up; padded rows as real cameras deliver them
        val y = ByteArray(16) { if (it % 8 < 4) (100 + it / 8 * 4 + it % 8).toByte() else 0 }
        val grey = Plane(ByteArray(8) { 128.toByte() }, 4, 2)
        fun at(i: Image, x: Int, yy: Int) = i.data[(yy * i.width + x) * 3].toInt() and 255
        val plain = fromYuv(Plane(y, 8, 1), grey, grey, 4, 2, 0)
        assertEquals(listOf(4, 2, 100, 107), listOf(plain.width, plain.height, at(plain, 0, 0), at(plain, 3, 1)))
        val right = fromYuv(Plane(y, 8, 1), grey, grey, 4, 2, 90) // clockwise: the left column becomes the top row
        assertEquals(listOf(2, 4, 104, 100, 107), listOf(right.width, right.height, at(right, 0, 0), at(right, 1, 0), at(right, 0, 3)))
        assertEquals(107, at(fromYuv(Plane(y, 8, 1), grey, grey, 4, 2, 180), 0, 0))
        val left = fromYuv(Plane(y, 8, 1), grey, grey, 4, 2, 270)
        assertEquals(listOf(103, 107, 100), listOf(at(left, 0, 0), at(left, 1, 0), at(left, 0, 3)))
        // pure red in BT.601 full range
        val red = fromYuv(Plane(ByteArray(4) { 76 }, 2, 1), Plane(byteArrayOf(85), 1, 1), Plane(byteArrayOf(255.toByte()), 1, 1), 2, 2, 0)
        assertTrue((red.data[2].toInt() and 255) > 250 && (red.data[0].toInt() and 255) < 5 && (red.data[1].toInt() and 255) < 5)
    }

    @Test fun outlinesFollowShapes() {
        val m = Mask(BooleanArray(100 * 80), 100, 80)
        for (y in 10 until 50) for (x in 20 until 70) m.data[y * 100 + x] = true
        m.data[75 * 100 + 95] = true // a speck is ignored
        assertEquals(2, components(m).size)
        val box = outlines(m, 2.0).single()
        assertEquals(4, box.size / 2)
        val xs = box.filterIndexed { i, _ -> i % 2 == 0 }
        assertEquals(41f, xs.min(), 0f)
        assertEquals(139f, xs.max(), 0f)
        assertTrue(outlines(Mask(BooleanArray(100), 10, 10), 1.0).isEmpty())
    }

    // network files and outputs

    @Test fun aDamagedOrWrongNetworkIsRefused() {
        assertThrows(ModelException::class.java) { verify(Models.ROAD, ByteBuffer.allocate(10)) }
        val wrong = ByteBuffer.allocate(Models.OBJECTS.bytes.toInt())
        assertTrue("checksum" in assertThrows(ModelException::class.java) { verify(Models.OBJECTS, wrong) }.message!!)
        for (m in Models.ALL) verify(m, network(m))
        val c = Models.OBJECTS.contract
        val input = TensorShape("images", true, longArrayOf(1, 3, -1, -1))
        assertNull(contractError(c, listOf(input), listOf(TensorShape("output", true, longArrayOf(1, -1, 85)))))
        assertTrue("missing" in contractError(c, listOf(input), emptyList())!!)
        assertTrue("float32" in contractError(c, listOf(input), listOf(TensorShape("output", false, longArrayOf(1, -1, 85))))!!)
        assertTrue("shape" in contractError(c, listOf(input), listOf(TensorShape("output", true, longArrayOf(1, -1, 80))))!!)
    }

    @Test fun detectorOutputBecomesBoxes() {
        val cells = 4 * 4 + 2 * 2 + 1 // 32 x 32 input
        val o = FloatBuffer.allocate(cells * 85)
        fun put(cell: Int, vararg v: Pair<Int, Float>) = v.forEach { o.put(cell * 85 + it.first, it.second) }
        put(5, 0 to 0.5f, 1 to 0.5f, 2 to 0f, 3 to 0f, 4 to 0.9f, 5 to 0.9f)      // person at cell 1, 1 of the 8 px grid
        put(6, 0 to -0.5f, 1 to 0.5f, 2 to 0f, 3 to 0f, 4 to 0.8f, 5 to 0.8f)     // the same person again
        put(0, 4 to 0.9f, 5 + 62 to 0.99f)                                        // a television
        put(15, 4 to 0.3f, 5 + 2 to 1f)                                           // too weak
        val d = decodeObjects(o, 32, 32, 0.5, 0.35).single()
        assertEquals("person", d.label)
        near(0.81, d.score, 1e-5)
        assertEquals(listOf(16.0, 16.0, 32.0, 32.0), listOf(d.box.x1, d.box.y1, d.box.x2, d.box.y2))
        assertThrows(ModelException::class.java) { decodeObjects(FloatBuffer.allocate(85), 32, 32, 1.0, 0.35) }
    }
}
