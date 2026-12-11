/** Temporal guard: advice may fall at once but rises slowly, never rises on weak evidence, and ends when evidence runs out. */
import type { SafetyInputs, SafetyResult } from './engine.js'
import { maxSpeedForDistance } from './stopping.js'

/** `speed` is null when nothing verified is left to base a number on. */
export interface GuardOutput { speed: number | null; isFallback: boolean; note: string }

const HOLD_S = 3 // a verified distance says nothing about the road after this long

/**
 * Holds the last verified sight distance as a credit and spends it while blind.
 *
 * - valid frame, lower advice:  follow at once
 * - valid frame, higher advice: rise at `riseRate` after `confirm` consecutive valid frames
 * - invalid frame: for up to three seconds, the least of previous advice, the cap, the speed for the remaining credit,
 *   and the speed implied by the rejected estimate. Evidence too weak to trust may still argue for going slower.
 * - no credit, credit used up, or three seconds without a valid frame: no number at all
 */
export class TemporalGuard {
  private speed: number | null = null
  private credit: number | null = null
  private run = 0
  private blind = 0

  constructor(private readonly cap: number, private readonly riseRate = 1, private readonly confirm = 3) {}

  update(r: SafetyResult, x: SafetyInputs, seconds: number, v: number | null, rejected: number | null = null): GuardOutput {
    const dt = Math.max(seconds, 0)
    if (r.valid && r.speed !== null) {
      this.run++
      this.blind = 0
      this.credit = r.dLower
      if (this.speed === null || r.speed <= this.speed) {
        this.speed = r.speed
        return { speed: this.speed, isFallback: false, note: '' }
      }
      if (this.run < this.confirm) return { speed: this.speed, isFallback: false, note: 'Higher advice is waiting for confirmation.' }
      this.speed = Math.min(r.speed, this.speed + this.riseRate * dt)
      return { speed: this.speed, isFallback: false, note: this.speed < r.speed - 0.1 ? 'Advice is rising gradually.' : '' }
    }
    this.run = 0
    this.blind += dt
    const limits = [this.cap]
    if (rejected !== null) limits.push(rejected)
    if (this.speed !== null) limits.push(this.speed)
    if (this.credit !== null) {
      // with no speed reading, assume travel at the last advised speed
      this.credit = Math.max(0, this.credit - (v ?? (this.speed || this.cap)) * dt)
      limits.push(maxSpeedForDistance(this.credit, x.reactionTime, x.friction, x.grade, x.marginM))
    }
    this.speed = Math.min(...limits) // remembered, so that advice starts low when the road is visible again
    if (this.credit === null) return { speed: null, isFallback: false, note: 'No clear road has been verified yet.' }
    if (this.speed <= 0 || this.blind > HOLD_S) return { speed: null, isFallback: false, note: 'The last verified road has been used up.' }
    return { speed: this.speed, isFallback: true, note: 'Held from the last verified view and shrinking as the vehicle moves.' }
  }
}
