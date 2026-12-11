package org.sightline.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.sightline.engine.risk.EngineSettings
import org.sightline.engine.safety.CalibrationData
import org.sightline.engine.safety.Friction
import org.sightline.engine.safety.Margins
import org.sightline.engine.safety.Risk
import org.sightline.engine.safety.Scores
import org.sightline.engine.safety.TemporalGuard
import org.sightline.engine.safety.classify
import org.sightline.engine.safety.maxSpeedForDistance
import org.sightline.engine.safety.recommend
import org.sightline.engine.safety.stoppingDistance

class SafetyTest {
    private val s = EngineSettings()
    private val margins = Margins.load(s.alpha, s.domainInflation)

    @Test fun missingDistanceGivesNoNumber() {
        for (rho in listOf(null, Double.NaN, -1.0)) {
            val r = recommend(s.safetyInputs(rho, 0.0), margins)
            assertFalse(r.valid)
            assertNull(r.speed)
            assertEquals(Risk.INSUFFICIENT, classify(10.0, r).first)
        }
    }

    @Test fun unknownSpeedIsNotZero() {
        val r = recommend(s.safetyInputs(1 / 40.0, 0.0), margins)
        assertEquals(Risk.INSUFFICIENT, classify(null, r).first)
        assertEquals(Risk.LOW, classify(0.0, r).first)
    }

    @Test fun moreUncertaintyNeverRaisesTheAdvice() {
        for (d in listOf(5.0, 12.0, 25.0, 45.0, 200.0)) for (kappa in listOf(null, 0.0, 0.004, 0.03)) {
            var last = Double.MAX_VALUE
            for (inflation in listOf(1.0, 1.5, 2.0, 4.0)) {
                val v = recommend(s.safetyInputs(1 / d, kappa), Margins.load(0.1, inflation)).speed!!
                assertTrue(v <= last)
                last = v
            }
            assertTrue(recommend(s.safetyInputs(1 / d, kappa), Margins.load(0.04, 1.5)).speed!! <= recommend(s.safetyInputs(1 / d, kappa), Margins.load(0.3, 1.5)).speed!!)
        }
    }

    @Test fun adviceNeverExceedsWhatStopsInTheLowerDistance() {
        for (d in listOf(8.0, 20.0, 49.0, 500.0)) {
            val r = recommend(s.safetyInputs(1 / d, null), margins)
            assertTrue(r.dLower!! < d)
            assertTrue(r.dLower!! <= margins.ceiling(s.cameraHeightM))
            assertTrue(stoppingDistance(r.speed!!, s.reactionTimeS, s.resolveFriction()) + s.standstillMarginM <= r.dLower!! + 1e-6 || r.speed == 0.0)
        }
    }

    @Test fun unknownBendIsReportedAndNotTreatedAsStraight() {
        val r = recommend(s.safetyInputs(1 / 40.0, null), margins)
        assertNull(r.vCurve)
        assertTrue(r.reasons.single().contains("Curvature"))
    }

    @Test fun downhillIsChargedAndUphillIsNotCredited() {
        val f = Friction.resolve("wet_worn")
        assertTrue(maxSpeedForDistance(40.0, 2.5, f, -0.08) < maxSpeedForDistance(40.0, 2.5, f, 0.0))
        near(maxSpeedForDistance(40.0, 2.5, f, 0.0), maxSpeedForDistance(40.0, 2.5, f, 0.08))
        assertEquals(0.0, maxSpeedForDistance(40.0, 2.5, f, -0.25), 0.0) // the tyres cannot hold the slope
    }

    @Test fun damagedCalibrationFallsBackToAWiderMargin() {
        val few = CalibrationData("test", null, doubleArrayOf(0.01), doubleArrayOf(0.001), Scores(doubleArrayOf(0.01), doubleArrayOf(0.001)))
        val m = Margins.load(0.1, 1.5, data = few)
        assertFalse(m.calibrated)
        assertEquals(0.0175, m.qTheta, 0.0)
    }

    @Test fun settingsAreChecked() {
        assertNull(s.problem())
        assertNotNull(s.copy(cameraHeightM = 0.1).problem())
        assertNotNull(s.copy(cameraHeightM = Double.NaN).problem())
        assertNotNull(s.copy(friction = "custom").problem())
        assertNotNull(s.copy(friction = "ice").problem())
        assertNull(s.copy(friction = "custom", customMu = 0.3).problem())
        assertEquals("posted limit", s.copy(postedLimitKmh = 40.0).safetyInputs(0.1, null).capLabel)
        assertEquals("a limit above the ceiling does not raise it", 80 / 3.6, s.copy(postedLimitKmh = 100.0).safetyInputs(0.1, null).speedCap, 1e-9)
    }

    @Test fun tiltMovesTheHorizonTheSameWayInBothOrientations() {
        val down = s.copy(tiltDownDeg = 4.0)
        for ((w, h) in listOf(960 to 540, 540 to 960)) {
            val cam = down.camera(w, h)
            assertTrue("a camera looking down sees the horizon above the middle", cam.horizon < h / 2.0)
            near(s.camera(960, 540).f, cam.f) // the lens does not change when the phone is turned
        }
    }

    // temporal guard

    private fun valid(d: Double) = s.safetyInputs(1 / d, 0.0).let { it to recommend(it, margins) }
    private fun blind() = s.safetyInputs(null, null).let { it to recommend(it, margins) }

    @Test fun adviceFallsAtOnceAndRisesSlowly() {
        val g = TemporalGuard(30 / 3.6)
        val (far, high) = valid(45.0)
        val (close, low) = valid(12.0)
        val first = g.update(high, far, 0.0, 10.0).speed!!
        val fallen = g.update(low, close, 0.2, 10.0).speed!!
        assertEquals(low.speed!!, fallen, 1e-9)
        assertTrue(fallen < first)
        var last = g.update(high, far, 0.2, 10.0).speed!!
        repeat(10) { val v = g.update(high, far, 0.2, 10.0).speed!!; assertTrue(v - last <= 0.2 + 1e-9); last = v }
    }

    @Test fun adviceEndsWhenEvidenceRunsOut() {
        val (x, none) = blind()
        val g = TemporalGuard(30 / 3.6)
        assertNull("nothing was ever seen", g.update(none, x, 0.0, 5.0).speed)
        val (far, high) = valid(45.0)
        val before = g.update(high, far, 0.2, 5.0).speed!!
        var last = before
        for (i in 1..15) { // three seconds
            val o = g.update(none, x, 0.2, 5.0)
            o.speed?.let { assertTrue(o.isFallback); assertTrue(it <= last + 1e-9); last = it }
        }
        assertNull(g.update(none, x, 0.3, 5.0).speed)
    }

    @Test fun rejectedEvidenceCanLowerButNotRaise() {
        val (far, high) = valid(45.0)
        val (x, none) = blind()
        val a = TemporalGuard(30 / 3.6).also { it.update(high, far, 0.0, 5.0) }.update(none, x, 0.2, 5.0, rejected = 1.0).speed!!
        val b = TemporalGuard(30 / 3.6).also { it.update(high, far, 0.0, 5.0) }.update(none, x, 0.2, 5.0, rejected = 30.0).speed!!
        val c = TemporalGuard(30 / 3.6).also { it.update(high, far, 0.0, 5.0) }.update(none, x, 0.2, 5.0).speed!!
        assertEquals(1.0, a, 1e-9)
        assertEquals(c, b, 1e-9)
    }
}
