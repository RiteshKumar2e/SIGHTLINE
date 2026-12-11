package org.sightline.mobile.data

import kotlinx.serialization.Serializable
import org.sightline.engine.risk.EngineSettings
import org.sightline.engine.risk.Severity

enum class SpeedSource { GPS, ENTERED, NONE }

/** What the user chose. Stored as one row, so a half-saved mixture cannot exist. */
@Serializable
data class AppSettings(
    val engine: EngineSettings = EngineSettings(),
    val speedSource: SpeedSource = SpeedSource.GPS,
    val enteredSpeedKmh: Double? = null,
    val frontCamera: Boolean = false,
    val sound: Boolean = true,
    val soundFrom: Severity = Severity.WARNING,
    val notify: Boolean = false,           // warnings while another app is in front
    val background: Boolean = false,       // keep looking while another app is in front
    val saveBattery: Boolean = false,
    val keepPositions: Boolean = false,    // coordinates are stored only when asked for
)
