package org.sightline.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.sightline.engine.alert.AlertPolicy
import org.sightline.engine.risk.Analyzer
import org.sightline.engine.risk.EngineSettings
import org.sightline.engine.risk.EventEngine
import org.sightline.engine.risk.EventStage
import org.sightline.engine.risk.OutputState
import org.sightline.engine.risk.Provenance
import org.sightline.engine.risk.RoadEvent
import org.sightline.engine.risk.Severity
import org.sightline.engine.risk.Source
import org.sightline.engine.risk.SpeedInput
import org.sightline.engine.risk.Tracker
import org.sightline.engine.risk.liveAdvice
import org.sightline.engine.safety.Risk
import org.sightline.engine.vision.Box
import org.sightline.engine.vision.Detection

class RiskTest {
    private val settings = EngineSettings()
    private val img = scene()
    private fun analyzer(eyes: FakeEyes, s: EngineSettings = settings) = Analyzer(eyes, s, s.camera(img.width, img.height))
    private fun gps(v: Double) = SpeedInput(v, Provenance.MEASURED)

    @Test fun aClearRoadGivesAdviceMarkedAsUncertain() {
        val r = analyzer(FakeEyes()).frame(img, 0.0, gps(20.0))
        assertTrue(r.valid)
        assertEquals("uncalibrated phones never claim a valid estimate", OutputState.LOW_CONFIDENCE, r.state)
        assertTrue(r.doubts.size >= 2)
        assertEquals(Risk.LOW, r.risk)
        assertEquals(Provenance.MEASURED, r.speed.provenance)
        assertTrue(r.clearDistance.lower!! < r.clearDistance.value!!)
        assertTrue(r.recommendedSpeed.value!! <= r.pointSpeed.value!!)
        assertEquals(2, r.overlay.corridor.size)
        assertTrue(r.overlay.road.isNotEmpty())
    }

    @Test fun noRoadMeansNoNumber() {
        val r = analyzer(FakeEyes(clear = 0.0)).frame(img, 0.0, gps(20.0))
        assertEquals(OutputState.INSUFFICIENT_DATA, r.state)
        assertNull(r.recommendedSpeed.value)
        assertEquals(Provenance.UNAVAILABLE, r.recommendedSpeed.provenance)
        assertEquals(Risk.INSUFFICIENT, r.risk)
        assertTrue("clear road distance" in r.missing)
    }

    @Test fun anEmptyPictureIsRefused() {
        val grey = draw(640, 360) { _, _ -> 128.0 }
        val r = analyzer(FakeEyes()).frame(grey, 0.0, gps(20.0))
        assertNull(r.recommendedSpeed.value)
        assertTrue(r.reasons.any { "blurred" in it })
    }

    @Test fun missingSpeedIsNamed() {
        val r = analyzer(FakeEyes()).frame(img, 0.0, SpeedInput.NONE)
        assertEquals(Risk.INSUFFICIENT, r.risk)
        assertTrue("vehicle speed" in r.missing)
        assertNull(r.speed.value)
        assertNotNull("advice needs no vehicle speed", r.recommendedSpeed.value)
        assertNull(r.stoppingDistance.value)
    }

    @Test fun anObstacleShortensTheRoad() {
        val eyes = FakeEyes()
        val cam = settings.camera(img.width, img.height)
        val y = cam.row(12.0)
        eyes.objects = listOf(Detection("cow", 0.8, Box(300.0, y - 60, 340.0, y)))
        val r = analyzer(eyes).frame(img, 0.0, gps(20.0))
        assertEquals("cow", r.cues.keys.last())
        near(12.0, r.clearDistance.value, 0.02)
        assertTrue(r.objects.single().inPath)
        assertTrue(r.recommendedSpeed.value!! < analyzer(FakeEyes()).frame(img, 0.0, gps(20.0)).recommendedSpeed.value!!)
    }

    @Test fun anEventOpensOnceWithItsEvidenceAndCloses() {
        val an = analyzer(FakeEyes())
        val ev = EventEngine()
        fun step(t: Double, v: Double) = ev.update(an.frame(img, t, gps(v)), t, (t * 1000).toLong())
        val opened = step(0.0, 120.0).single { it.key == "sight" }
        assertEquals("critical needs no second frame", Severity.CRITICAL, opened.severity)
        assertEquals(120.0, opened.evidence.speedKmh!!, 1e-9)
        assertEquals("MEASURED", opened.evidence.speedSource)
        assertNotNull(opened.evidence.limitKmh)
        assertTrue(opened.evidence.factors.any { "Sight distance allows" in it })
        assertTrue("every input was there", opened.evidence.missing.isEmpty())
        assertTrue(opened.evidence.doubts.isNotEmpty())
        assertEquals(EventStage.ACTIVE, step(0.2, 120.0).single().stage)
        assertTrue("no repeat while nothing changes", step(0.4, 120.0).isEmpty())
        assertTrue(step(1.0, 10.0).isEmpty())
        assertEquals(EventStage.RESOLVED, step(3.0, 10.0).single().stage)
        assertTrue("cooldown", step(4.0, 120.0).isEmpty())
        assertTrue(ev.closeAll(5.0, 5000).isEmpty())
    }

    @Test fun lesserEventsNeedTwoFrames() {
        val an = analyzer(FakeEyes(clear = 0.0))
        val ev = EventEngine()
        assertTrue(ev.update(an.frame(img, 0.0, gps(20.0)), 0.0, 0).isEmpty())
        val e = ev.update(an.frame(img, 0.2, gps(20.0)), 0.2, 200).single()
        assertEquals("perception", e.key)
        assertNull("no distance was seen, so none is recorded", e.evidence.distanceM)
        assertEquals(OutputState.INSUFFICIENT_DATA, e.evidence.dataState)
        assertEquals(EventStage.RESOLVED, ev.closeAll(1.0, 1000).single().stage)
        assertTrue(ev.open.isEmpty())
    }

    @Test fun oldOrBrokenSourcesGiveNoNumber() {
        val r = analyzer(FakeEyes()).frame(img, 0.0, gps(20.0))
        assertNotNull(liveAdvice(Source.RUNNING, r, 300).speedKmh)
        assertEquals(OutputState.INSUFFICIENT_DATA, liveAdvice(Source.RUNNING, r, 2600).state)
        assertNull(liveAdvice(Source.RUNNING, r, 2600).speedKmh)
        assertNull(liveAdvice(Source.RUNNING, null, null).speedKmh)
        assertNull(liveAdvice(Source.PAUSED, r, 10).speedKmh)
        assertEquals(OutputState.SENSOR_UNAVAILABLE, liveAdvice(Source.NO_PERMISSION, r, 10).state)
        assertEquals(OutputState.SENSOR_UNAVAILABLE, liveAdvice(Source.NO_CAMERA, r, 10).state)
        assertEquals(OutputState.PROCESSING_ERROR, liveAdvice(Source.FAILED, r, 10).state)
    }

    @Test fun aMovingObjectKeepsItsNumber() {
        val t = Tracker()
        fun box(x: Double) = Detection("car", 0.9, Box(x, 100.0, x + 80, 160.0))
        val id = t.update(listOf(box(100.0)), 0.0).single().id
        val next = t.update(listOf(box(400.0), box(130.0)), 0.2)
        assertEquals(id, next[1].id)
        assertTrue(next[1].tracked)
        assertTrue(next[0].id != id)
        assertEquals(1, t.also { it.update(listOf(box(160.0)), 0.4) }.lost(0.4))
        assertTrue("forgotten after a gap", t.update(listOf(box(160.0)), 5.0).single().id > 2)
    }

    // sounds

    private fun event(id: Int, key: String, s: Severity, stage: EventStage = EventStage.CONFIRMED) =
        RoadEvent(id, key, s, stage, "t", "d", null, 0, 0, 1, org.sightline.engine.risk.Evidence(0, OutputState.LOW_CONFIDENCE))

    @Test fun soundsAreRareAndOrdered() {
        val p = AlertPolicy()
        assertNull("below the chosen level", p.choose(listOf(event(1, "vehicle", Severity.CAUTION)), 0))
        assertEquals("worst first", 3, p.choose(listOf(event(2, "animal", Severity.WARNING), event(3, "sight", Severity.CRITICAL)), 0)!!.id)
        assertNull("the same event stays silent", p.choose(listOf(event(3, "sight", Severity.CRITICAL, EventStage.ACTIVE)), 10_000))
        assertNull("too soon after the last sound", p.choose(listOf(event(4, "animal", Severity.WARNING)), 2000))
        assertNotNull(p.choose(listOf(event(5, "animal", Severity.WARNING)), 5000))
        assertNull("the same situation again", p.choose(listOf(event(6, "animal", Severity.WARNING)), 10_000))
        assertNotNull("unless it is worse", p.choose(listOf(event(6, "animal", Severity.CRITICAL, EventStage.ACTIVE)), 10_100))
        assertNull("resolved events are silent", p.choose(listOf(event(7, "sight", Severity.CRITICAL, EventStage.RESOLVED)), 90_000))
    }
}
