package org.sightline.engine

import kotlin.math.cos
import kotlin.math.sin
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.sightline.engine.perf.Pacer
import org.sightline.engine.perf.Samples
import org.sightline.engine.sensor.Fix
import org.sightline.engine.sensor.GpsState
import org.sightline.engine.sensor.readGps
import org.sightline.engine.sensor.tiltDownDeg

class SensorTest {
    private fun fix(at: Long = 10_000, accuracy: Double? = 5.0, speed: Double? = 10.0, speedAccuracy: Double? = 0.5) = Fix(at, 12.99, 80.23, accuracy, speed, speedAccuracy)

    @Test fun aGoodReadingIsUsed() {
        val r = readGps(true, true, fix(), 10_500)
        assertEquals(GpsState.OK, r.state)
        near(36.0, r.speedKmh)
        near(0.0, readGps(true, true, fix(speed = 0.0), 10_500).speedKmh) // standing still is a measurement
    }

    @Test fun everyOtherReadingGivesNoSpeed() {
        val cases = mapOf(
            GpsState.NO_PERMISSION to readGps(false, true, fix(), 10_500), GpsState.TURNED_OFF to readGps(true, false, fix(), 10_500),
            GpsState.SEARCHING to readGps(true, true, null, 10_500), GpsState.STALE to readGps(true, true, fix(), 13_001),
            GpsState.INACCURATE to readGps(true, true, fix(accuracy = 51.0), 10_500), GpsState.NO_SPEED to readGps(true, true, fix(speed = null), 10_500),
        )
        for ((state, r) in cases) { assertEquals(state, r.state); assertNull(r.speedKmh); assertTrue(r.text.isNotEmpty()) }
        assertEquals(GpsState.INACCURATE, readGps(true, true, fix(accuracy = null), 10_500).state)
        assertEquals(GpsState.INACCURATE, readGps(true, true, fix(speedAccuracy = 4.0), 10_500).state)
        assertEquals(GpsState.NO_SPEED, readGps(true, true, fix(speed = Double.NaN), 10_500).state)
        assertEquals("a reading from the future is a broken clock", GpsState.STALE, readGps(true, true, fix(at = 20_000), 10_500).state)
    }

    @Test fun tiltFromGravity() {
        val g = 9.81
        near(0.0, tiltDownDeg(0.0, g, 0.0)) // upright phone
        near(0.0, tiltDownDeg(g, 0.0, 0.0)) // on its side
        val a = Math.toRadians(5.0)
        near(5.0, tiltDownDeg(0.0, g * cos(a), g * sin(a)), 1e-6)
        near(90.0, tiltDownDeg(0.0, 0.0, g), 1e-6) // lying on a table, the back camera looks at it
        assertNull("being moved", tiltDownDeg(0.0, 14.0, 0.0))
    }

    @Test fun paceFollowsHeatBatteryAndSpeed() {
        val p = Pacer()
        assertFalse(p.plan(null, false).reduced)
        assertTrue(p.plan(0, true).reduced)
        assertTrue(p.plan(2, false).reduced)
        assertEquals(1000L, p.plan(3, false).intervalMs)
        assertFalse(p.plan(3, false).paused)
        assertTrue(p.plan(4, false).paused)
        repeat(12) { p.add(900.0) }
        assertTrue("a slow phone looks less finely", p.plan(0, false).reduced)
        repeat(12) { p.add(500.0) }
        assertTrue("and stays there when that only just helps", p.plan(0, false).reduced)
        assertEquals(625L, p.plan(0, false).intervalMs)
        repeat(12) { p.add(100.0) }
        assertFalse(p.plan(0, false).reduced)
    }

    @Test fun fewMeasurementsMeanNothing() {
        val s = Samples(10)
        repeat(4) { s.add(1.0) }
        assertNull(s.read())
        s.add(Double.NaN)
        assertNull(s.read())
        repeat(20) { s.add(it.toDouble()) }
        assertEquals(10, s.read()!!.n)
        near(14.0, s.read()!!.p50)
        near(19.0, s.read()!!.p95)
    }
}
