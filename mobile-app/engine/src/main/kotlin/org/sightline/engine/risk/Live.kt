/** What may be shown right now. A result that was true a moment ago is not a statement about the road ahead. */
package org.sightline.engine.risk

import org.sightline.engine.safety.Risk

const val STALE_AFTER_MS = 2500L // from capture

enum class Source { STARTING, RUNNING, PAUSED, NO_PERMISSION, NO_CAMERA, FAILED }

class LiveAdvice(val state: OutputState, val speedKmh: Double?, val risk: Risk, val text: String)

/** `ageMs` is the time since the latest result's picture was taken, null when there is none. */
fun liveAdvice(source: Source, latest: FrameResult?, ageMs: Long?, problem: String? = null): LiveAdvice {
    fun none(state: OutputState, text: String) = LiveAdvice(state, null, Risk.INSUFFICIENT, text)
    return when {
        source == Source.NO_PERMISSION -> none(OutputState.SENSOR_UNAVAILABLE, "SIGHTLINE may not use the camera.")
        source == Source.NO_CAMERA -> none(OutputState.SENSOR_UNAVAILABLE, problem ?: "The camera is not available.")
        source == Source.FAILED -> none(OutputState.PROCESSING_ERROR, problem ?: "The analysis stopped.")
        source == Source.PAUSED -> none(OutputState.INSUFFICIENT_DATA, problem ?: "Monitoring is paused.")
        latest == null || ageMs == null -> none(OutputState.INSUFFICIENT_DATA, "Waiting for the first analysed picture.")
        ageMs > STALE_AFTER_MS -> none(OutputState.INSUFFICIENT_DATA, "The latest result is too old to use.")
        latest.recommendedSpeed.value == null -> none(OutputState.INSUFFICIENT_DATA, latest.reasons.firstOrNull { it.isNotEmpty() } ?: latest.guardNote)
        else -> LiveAdvice(latest.state, latest.recommendedSpeed.value, latest.risk, latest.riskText)
    }
}
