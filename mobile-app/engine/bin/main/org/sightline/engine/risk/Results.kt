/** Result types. Every reported number carries where it came from. */
package org.sightline.engine.risk

import org.sightline.engine.safety.Risk
import org.sightline.engine.vision.Box

enum class Provenance {
    MEASURED,    // a real sensor
    ESTIMATED,   // inferred from pixels
    ASSUMED,     // engineering assumption or configured value
    ENTERED,     // typed by the user
    DERIVED,     // computed from the other values
    UNAVAILABLE,
}

/** value null means unknown. Unknown is never encoded as zero. */
class Quantity(value: Double?, val unit: String, provenance: Provenance, val note: String = "", lower: Double? = null) {
    val value: Double? = value?.takeIf { it.isFinite() }
    val lower: Double? = lower?.takeIf { it.isFinite() }
    val provenance: Provenance = if (this.value == null && this.lower == null) Provenance.UNAVAILABLE else provenance
}

/** The vehicle's own speed: from GPS, typed, or unknown. Never from the camera. */
class SpeedInput(val kmh: Double?, val provenance: Provenance, val note: String = "") {
    companion object { val NONE = SpeedInput(null, Provenance.UNAVAILABLE) }
}

/**
 * What a speed recommendation is worth. VALID_ESTIMATE means every input was present and passed its checks, never that
 * the road is safe. SENSOR_UNAVAILABLE and PROCESSING_ERROR describe the phone, not a frame.
 */
enum class OutputState { VALID_ESTIMATE, LOW_CONFIDENCE, INSUFFICIENT_DATA, SENSOR_UNAVAILABLE, PROCESSING_ERROR }

class TrackInfo(val id: Int, val tracked: Boolean, val ageS: Double, val hits: Int)

class SeenObject(val label: String, val score: Double, val box: Box, val inPath: Boolean, val nearPath: Boolean, val distanceM: Double?, val track: TrackInfo)

/** Outlines in pixels of the analysed picture, as x, y, x, y. */
class Overlay(val width: Int, val height: Int, val road: List<FloatArray>, val lanes: List<FloatArray>, val corridor: List<FloatArray>, val pointRow: Double?, val lowerRow: Double?)

class FrameResult(
    val index: Int,
    val timeS: Double,
    val valid: Boolean,
    val state: OutputState,
    val doubts: List<String>,     // why the state is not VALID_ESTIMATE although a speed is given
    val missing: List<String>,    // inputs nobody supplied
    val reasons: List<String>,
    val speed: Quantity,
    val recommendedSpeed: Quantity,
    val pointSpeed: Quantity,
    val sightSpeed: Quantity,
    val curveSpeed: Quantity,
    val capSpeed: Quantity,
    val isFallback: Boolean,
    val guardNote: String,
    val clearDistance: Quantity,
    val stoppingDistance: Quantity,
    val recommendedStoppingDistance: Quantity,
    val curveRadius: Quantity,
    val fogRange: Quantity,
    val risk: Risk,
    val riskText: String,
    val limiting: String,
    val cues: Map<String, Double>,
    val confidence: Quantity,
    val light: String,
    val haze: Boolean,
    val sharpness: Double,
    val horizonShare: Double,     // of the picture height
    val horizonSource: String,
    val pathSource: String,
    val objects: List<SeenObject>,
    val lostObjects: Int,         // seen a moment ago, not in this frame
    val overlay: Overlay,
    val timingsMs: Map<String, Double>,
)
