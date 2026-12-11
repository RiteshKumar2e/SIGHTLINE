/** Shared result types. Every reported number carries where it came from. */
import type { Risk } from './safety/engine.js'
import type { TrackInfo } from './tracker.js'

export type Provenance =
  | 'measured'     // a real sensor
  | 'estimated'    // inferred from pixels
  | 'assumed'      // engineering assumption or configured value
  | 'simulated'    // hypothetical value typed by the user
  | 'derived'      // computed from the other values
  | 'unavailable'

/** value null means unknown. Unknown is never encoded as zero. */
export interface Quantity { value: number | null; unit: string; lower: number | null; upper: number | null; provenance: Provenance; note: string }

const real = (x: number | null): number | null => (x === null || !Number.isFinite(x) ? null : x)

export function quantity(value: number | null, unit: string, provenance: Provenance, note = '', lower: number | null = null): Quantity {
  const v = real(value), l = real(lower)
  return { value: v, unit, lower: l, upper: null, provenance: v === null && l === null ? 'unavailable' : provenance, note }
}

export interface SpeedInput { value_kmh: number | null; provenance: Provenance; note?: string }
export const NO_SPEED: SpeedInput = { value_kmh: null, provenance: 'unavailable' }

/**
 * What a speed recommendation is worth. VALID_ESTIMATE means every input was present and passed its checks, never that
 * the road is safe. SENSOR_UNAVAILABLE and PROCESSING_ERROR describe the source and the server, not a frame.
 */
export type OutputState = 'VALID_ESTIMATE' | 'LOW_CONFIDENCE' | 'INSUFFICIENT_DATA' | 'SENSOR_UNAVAILABLE' | 'PROCESSING_ERROR'

export interface SeenObject {
  label: string; score: number; box: number[]; in_path: boolean; near_path: boolean; distance_m: number | null
  track: TrackInfo
}

export interface FrameResult {
  index: number
  time_s: number
  valid: boolean
  state: OutputState
  doubts: string[]              // why the state is not VALID_ESTIMATE although a speed is given
  missing: string[]             // inputs nobody supplied
  reasons: string[]
  speed: Quantity
  recommended_speed: Quantity
  point_speed: Quantity
  sight_speed: Quantity
  curve_speed: Quantity
  is_fallback: boolean
  guard_note: string
  clear_distance: Quantity
  stopping_distance: Quantity
  recommended_stopping_distance: Quantity
  curve_radius: Quantity
  grade_hint: Quantity
  fog_range: Quantity
  risk: Risk
  risk_text: string
  limiting: string
  cues: Record<string, number>
  confidence: Quantity
  light: string
  haze: boolean
  horizon_row: number
  horizon_source: string
  path_source: string
  objects: SeenObject[]
  lost_objects: number          // seen a moment ago, not in this frame
  overlay: { width: number; height: number; road: number[][][]; lanes: number[][][]; corridor: number[][][]; point_row: number | null; lower_row: number | null }
  timings_ms: Record<string, number>
}
