package org.sightline.mobile.alerts

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Handler
import android.os.HandlerThread
import kotlin.math.PI
import kotlin.math.min
import kotlin.math.sin
import org.sightline.engine.risk.Severity

private const val RATE = 22_050

/** Short tones made on the phone. Other sound, such as music or directions, gets quieter for a moment and comes back. */
class Sounder(context: Context) {
    private val audio = context.getSystemService(AudioManager::class.java)
    private val thread = Handler(HandlerThread("sounds").apply { start() }.looper)
    private val usage = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()

    /** Warning: two notes. Critical: three higher ones. Lesser levels: one low note. Never repeats by itself. */
    fun play(level: Severity) {
        val (pitch, notes) = when (level) {
            Severity.CRITICAL -> 988.0 to 3
            Severity.WARNING -> 659.0 to 2
            else -> 523.0 to 1
        }
        thread.post { sound(tone(pitch, notes)) }
    }

    private fun tone(pitch: Double, notes: Int): ShortArray {
        val on = RATE * 14 / 100
        val off = RATE * 8 / 100
        return ShortArray(notes * (on + off)) {
            val i = it % (on + off)
            if (i >= on) 0 else (sin(2 * PI * pitch * i / RATE) * min(1.0, min(i, on - i) / (RATE * 0.01)) * 0.7 * Short.MAX_VALUE).toInt().toShort()
        }
    }

    private fun sound(data: ShortArray) {
        val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(usage).build()
        // during a phone call Android refuses, and the warning stays on the screen only
        if (audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return
        var track: AudioTrack? = null
        try {
            track = AudioTrack.Builder().setAudioAttributes(usage)
                .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(data.size * 2).build()
            track.write(data, 0, data.size)
            track.play()
            Thread.sleep(data.size * 1000L / RATE + 60)
        } catch (_: IllegalStateException) { /* no audio output on this device */
        } catch (_: UnsupportedOperationException) {
        } finally {
            track?.release()
            audio.abandonAudioFocusRequest(focus)
        }
    }
}
