/**
 * Tyre-road friction scenarios. Friction is NOT inferred from the image: the user declares a scenario and the
 * interface shows it as an assumption.
 */
import { interp } from '../../utils/numbers.js'

// IRC 66-1976, Table 1: design coefficient of longitudinal friction by speed (km/h).
// IRC 73-2023, clause 5.3.4, keeps the same range (0.40 at 20 km/h to 0.35 at 100 km/h).
const IRC66_SPEED = [20, 25, 30, 40, 50, 60, 65, 80, 100] as const
const IRC66_MU = [0.4, 0.4, 0.4, 0.38, 0.37, 0.36, 0.36, 0.35, 0.35] as const

export interface Friction {
  key: string
  label: string
  mu: number | null // null: speed-dependent IRC 66 table
  source: string
}

export const SCENARIOS: readonly Friction[] = [
  { key: 'irc66', label: 'IRC design values (0.40 to 0.35)', mu: null, source: 'IRC 66-1976 Table 1, range kept in IRC 73-2023' },
  { key: 'wet_worn', label: 'Wet or worn surface (0.25)', mu: 0.25, source: 'Engineering assumption, below the IRC design values' },
  { key: 'loose', label: 'Loose gravel, mud or silt (0.20)', mu: 0.2, source: 'Engineering assumption, below the IRC design values' },
]

export const muAt = (f: Friction, v: number): number => f.mu ?? interp(v * 3.6, IRC66_SPEED, IRC66_MU)

export function resolveFriction(key: string, customMu: number | null = null): Friction {
  if (key === 'custom') {
    if (customMu === null || !(customMu >= 0.05 && customMu <= 0.9)) throw new RangeError('custom friction must be between 0.05 and 0.9')
    return { key, label: `User-entered value (${customMu.toFixed(2)})`, mu: customMu, source: 'Entered by the user' }
  }
  const s = SCENARIOS.find((x) => x.key === key)
  if (!s) throw new RangeError(`unknown friction scenario '${key}'`)
  return s
}
