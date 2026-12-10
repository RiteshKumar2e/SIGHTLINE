/** Temporal guard: advice may fall at once but rises slowly, and never rises on weak evidence. */
import type { SafetyInputs, SafetyResult } from './engine.js'
import { maxSpeedForDistance } from './stopping.js'

export interface GuardOutput { speed: number; isFallback: boolean; note: string }

/**
 * Holds the last verified sight distance as a credit and spends it while blind.
 *
 * - valid frame, lower advice:  follow at once
 * - valid frame, higher advice: rise at `riseRate` after `confirm` consecutive valid frames
 * - invalid frame: the least of previous advice, fallback, the speed for the remaining credit, and the speed implied
 *   by the rejected estimate. Evidence too weak to trust may still argue for going slower.
 */
export class TemporalGuard {
  private speed: number | null = null
  private credit: number | null = null
  private run = 0

  constructor(private readonly fallback: number, private readonly riseRate = 1, private readonly confirm = 3) {}

  update(r: SafetyResult, x: SafetyInputs, seconds: number, v: number | null, rejected: number | null = null): GuardOutput {
    const dt = Math.max(seconds, 0)
    if (r.valid && r.speed !== null) {
      this.run++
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
    const limits = [this.fallback]
    if (rejected !== null) limits.push(rejected)
    if (this.speed !== null) limits.push(this.speed)
    if (this.credit !== null) {
      // with no speed reading, assume travel at the last advised speed
      this.credit = Math.max(0, this.credit - (v ?? (this.speed || this.fallback)) * dt)
      limits.push(maxSpeedForDistance(this.credit, x.reactionTime, x.friction, x.grade, x.marginM))
    }
    this.speed = Math.min(...limits)
    return { speed: this.speed, isFallback: true, note: 'Conservative fallback. This is a precaution, not an estimate.' }
  }
}
