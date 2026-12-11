package org.sightline.mobile

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.sightline.engine.risk.EngineSettings
import org.sightline.mobile.data.AppSettings
import org.sightline.mobile.data.Database
import org.sightline.mobile.data.EventRow
import org.sightline.mobile.data.ReadingRow
import org.sightline.mobile.data.SessionRow
import org.sightline.mobile.data.SettingRow
import org.sightline.mobile.data.Store
import org.sightline.mobile.reports.ReportWriter

@RunWith(AndroidJUnit4::class)
class StoreTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val db = Database.inMemory(context)
    private val dao = db.dao()

    @After fun close() = db.close()

    private fun reading(id: Long, at: Long, advice: Double?) = ReadingRow(sessionId = id, at = at, state = "INSUFFICIENT_DATA", risk = "INSUFFICIENT", speedKmh = null, speedSource = "UNAVAILABLE",
        adviceKmh = advice, distanceM = null, distanceLowerM = null, radiusM = null, limiting = "none", roadScore = null, light = "day")
    private val session = SessionRow(startedAt = 1000, settings = "{}", frontCamera = false, networks = "")

    @Test fun unknownStaysUnknownAndChildrenGoWithTheirSession() = runBlocking {
        val id = dao.add(session)
        dao.add(reading(id, 2000, null))
        dao.put(EventRow(id, 1, "sight", "WARNING", "CONFIRMED", "t", "d", null, 1, 2, 1, "{}"))
        dao.put(EventRow(id, 1, "sight", "CRITICAL", "ACTIVE", "t", "d", null, 1, 3, 2, "{}"))
        assertNull(dao.readings(id).single().adviceKmh)
        assertEquals("the same event is updated, not repeated", "CRITICAL", dao.events(id).single().severity)
        dao.deleteSession(id)
        assertTrue(dao.readings(id).isEmpty() && dao.events(id).isEmpty())
    }

    @Test fun settingsSurviveAndBadOnesAreRefused() = runBlocking {
        val store = Store(db)
        withTimeout(5000) { assertEquals(AppSettings(), store.settings.filterNotNull().first()) }
        assertNull(store.save(AppSettings(engine = EngineSettings(cameraHeightM = 1.1))))
        assertNotNull(store.save(AppSettings(engine = EngineSettings(cameraHeightM = 99.0))))
        assertEquals("a refused value changes nothing", 1.1, store.settings.value!!.engine.cameraHeightM, 0.0)
        val again = withTimeout(5000) { Store(db).settings.filterNotNull().first() }
        assertEquals(1.1, again.engine.cameraHeightM, 0.0)
        dao.put(SettingRow("app", "{broken"))
        val third = Store(db)
        assertEquals(AppSettings(), withTimeout(5000) { third.settings.filterNotNull().first() })
        assertEquals("a damaged entry is reported", 1, third.unsaved.value)
    }

    @Test fun anInterruptedSessionIsClosedHonestly() = runBlocking {
        val id = dao.add(session)
        dao.add(reading(id, 6000, 31.0))
        dao.add(reading(id, 11000, null))
        dao.put(EventRow(id, 1, "sight", "WARNING", "ACTIVE", "t", "d", null, 1, 2, 1, "{}"))
        Store(db)
        val s = withTimeout(5000) { dao.watchSession(id).first { it?.endedAt != null }!! }
        assertTrue(s.interrupted)
        assertEquals(11000L, s.endedAt)
        assertEquals(31.0, s.lowestAdviceKmh!!, 0.0)
        assertEquals("RESOLVED", dao.events(id).single().stage)
    }

    @Test fun reportsAreRealFiles() = runBlocking {
        val store = Store(db)
        val id = dao.add(session.copy(endedAt = 90_000, analysed = 3, valid = 1, risks = "{\"LOW\":1,\"INSUFFICIENT\":2}"))
        dao.add(reading(id, 2000, null))
        for (i in 1..40) dao.put(EventRow(id, i, "sight", "WARNING", "RESOLVED", "Faster than the visible road supports", "A long sentence about what was seen. ".repeat(4), 0.9, 1000L * i, 1000L * i + 500, 3, "{\"frame\":1,\"dataState\":\"LOW_CONFIDENCE\"}"))
        val w = ReportWriter(context, store)
        val pdf = w.write(id, "pdf")
        val csv = w.write(id, "csv")
        context.contentResolver.openInputStream(w.uri(pdf)!!)!!.use { val head = ByteArray(5); it.read(head); assertEquals("%PDF-", head.decodeToString()) }
        val lines = context.contentResolver.openInputStream(w.uri(csv)!!)!!.bufferedReader().readLines()
        assertEquals(2, lines.size)
        assertTrue("unknown values are empty, not zero", ",UNAVAILABLE,,,,," in lines[1])
        w.deleteAll()
        assertNull(w.uri(pdf))
        assertTrue(dao.allReports().isEmpty())
    }
}
