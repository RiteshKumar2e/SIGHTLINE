/** Advice may fall at once but rises slowly, never rises on weak evidence, and ends when evidence runs out. */
package org.sightline.engine.safety

import kotlin.math.max
import kotlin.math.min

/** `speed` is null when nothing verified is left to base a number on. */
class GuardOutput(val speed: Double?, val isFallback: Boolean, val note: String)

private const val HOLD_S = 3.0 // a verified distance says nothing about the road after this long

/**
 * Holds the last verified sight distance as a credit and spends it while blind.
 *
 * - valid frame, lower advice:  follow at once
 * - valid frame, higher advice: rise at `riseRate` after `confirm` consecutive valid frames
 * - invalid frame: for up to three seconds, the least of previous advice, the cap, the speed for the remaining credit,
 *   and the speed implied by the rejected estimate. Evidence too weak to trust may still argue for going slower.
 * - no credit, credit used up, or three seconds without a valid frame: no number at all
 */
class TemporalGuard(private val cap: Double, private val riseRate: Double = 1.0, private val confirm: Int = 3) {
    private var speed: Double? = null
    private var credit: Double? = null
    private var run = 0
    private var blind = 0.0

    fun update(r: SafetyResult, x: SafetyInputs, seconds: Double, v: Double?, rejected: Double? = null): GuardOutput {
        val dt = max(seconds, 0.0)
        val before = speed
        if (r.valid && r.speed != null) {
            run++
            blind = 0.0
            credit = r.dLower
            if (before == null || r.speed <= before) {
                speed = r.speed
                return GuardOutput(r.speed, false, "")
            }
            if (run < confirm) return GuardOutput(before, false, "Higher advice is waiting for confirmation.")
            val next = min(r.speed, before + riseRate * dt)
            speed = next
            return GuardOutput(next, false, if (next < r.speed - 0.1) "Advice is rising gradually." else "")
        }
        run = 0
        blind += dt
        var limit = min(cap, min(rejected ?: cap, before ?: cap))
        val had = credit
        if (had != null) {
            // with no speed reading, assume travel at the last advised speed
            val left = max(0.0, had - (v ?: before?.takeIf { it > 0 } ?: cap) * dt)
            credit = left
            limit = min(limit, maxSpeedForDistance(left, x.reactionTime, x.friction, x.grade, x.marginM))
        }
        speed = limit // remembered, so that advice starts low when the road is visible again
        if (had == null) return GuardOutput(null, false, "No clear road has been verified yet.")
        if (limit <= 0 || blind > HOLD_S) return GuardOutput(null, false, "The last verified road has been used up.")
        return GuardOutput(limit, true, "Held from the last verified view and shrinking as the vehicle moves.")
    }
}
