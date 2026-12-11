/**
 * Decides when the phone makes a sound. An event sounds once when it opens and once more if it becomes more severe.
 * There is no continuous alarm: a sound that never stops is switched off by the driver.
 */
package org.sightline.engine.alert

import org.sightline.engine.risk.EventStage
import org.sightline.engine.risk.RoadEvent
import org.sightline.engine.risk.Severity

class AlertPolicy(private val minimum: Severity = Severity.WARNING, private val gapMs: Long = 4000, private val repeatMs: Long = 20_000) {
    private class Last(val at: Long, val severity: Severity)

    private var last: Last? = null
    private val byKey = HashMap<String, Last>()
    private val heard = HashMap<Int, Severity>()

    /** The one event worth a sound among those that just changed, or null. */
    fun choose(changed: List<RoadEvent>, nowMs: Long): RoadEvent? {
        val best = changed.filter { it.stage != EventStage.RESOLVED && it.severity >= minimum && isNews(it, nowMs) }.maxByOrNull { it.severity } ?: return null
        val l = last
        if (l != null && nowMs - l.at < gapMs && best.severity <= l.severity) return null // only something worse may interrupt
        last = Last(nowMs, best.severity)
        byKey[best.key] = last!!
        heard[best.id] = best.severity
        return best
    }

    private fun isNews(e: RoadEvent, now: Long): Boolean {
        val before = heard[e.id]
        if (before != null) return e.severity > before
        val same = byKey[e.key] ?: return true
        return now - same.at >= repeatMs || e.severity > same.severity
    }
}
