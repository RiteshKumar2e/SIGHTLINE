package org.sightline.mobile

import android.Manifest
import android.content.pm.ActivityInfo
import android.util.Log
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.RuleChain
import org.junit.runner.RunWith
import org.sightline.engine.risk.Source

/** The whole app on a device with a real or emulated camera. */
@RunWith(AndroidJUnit4::class)
class AppTest {
    private val ui = createAndroidComposeRule<MainActivity>()
    @get:Rule val rules: RuleChain = RuleChain.outerRule(GrantPermissionRule.grant(Manifest.permission.CAMERA, Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)).around(ui)
    private val app get() = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as App
    private val state get() = app.monitor.state.value

    private fun tab(name: String) = ui.onAllNodesWithText(name).onFirst().performClick()

    @Test fun everyScreenOpens() {
        ui.onNodeWithText("How fast does the visible road allow?").assertIsDisplayed()
        tab("Monitor"); ui.onNodeWithText("Monitoring is off").assertIsDisplayed()
        tab("Safe speed"); ui.onNodeWithText("Speeds right now").assertIsDisplayed()
        tab("History"); ui.waitForIdle()
        for ((link, seen) in listOf("Risk analysis" to "How the levels are set", "Road geometry" to "Camera set-up", "Reports" to "Reports stay on this phone until you share them yourself.", "Settings" to "Where it comes from", "About" to "Using it safely")) {
            tab("More")
            ui.onNodeWithText(link).performScrollTo().performClick()
            ui.waitUntil(5000) { ui.onAllNodesWithText(seen).fetchSemanticsNodes().isNotEmpty() }
            ui.onNodeWithText(seen).performScrollTo().assertIsDisplayed()
            ui.onNodeWithContentDescription("Back").performClick()
        }
    }

    @Test fun monitorsTurnsPausesAndSaves() {
        tab("Monitor")
        ui.onNodeWithText("Start monitoring").performClick()
        ui.waitUntil(60_000) { state.analysed >= 3 }
        assertEquals(Source.RUNNING, state.source)
        val upright = state.latest!!.overlay
        ui.activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        ui.waitUntil(30_000) { state.latest?.overlay?.let { it.width != upright.width } == true }
        assertTrue("turned pictures keep their long side", state.latest!!.overlay.width > state.latest!!.overlay.height)

        // another app comes to the front: the camera is let go, and nothing old is shown as current
        ui.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        waitFor(10_000) { state.source == Source.PAUSED }
        assertEquals(null, state.latest)
        val before = state.analysed
        ui.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        ui.waitUntil(30_000) { state.analysed > before + 1 && state.source == Source.RUNNING }

        val id = state.sessionId!!
        Log.i("SightlineTest", "received ${state.received} analysed ${state.analysed} dropped ${state.dropped} failed ${state.failed} p50 ${state.measured.analysis?.p50} delay ${state.measured.delay?.p50} fps ${state.measured.fps}")
        assertEquals(0, state.failed)
        ui.runOnUiThread { app.monitor.stop() }
        val saved = runBlocking { app.store.dao.watchSession(id).first { it?.endedAt != null }!! }
        assertTrue(saved.analysed > before && !saved.interrupted)
        assertNotNull(saved.risks)
        ui.activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        ui.waitForIdle()
    }

    private fun waitFor(ms: Long, ok: () -> Boolean) {
        val end = System.currentTimeMillis() + ms
        while (!ok()) { check(System.currentTimeMillis() < end) { "timed out" }; Thread.sleep(50) }
    }
}
