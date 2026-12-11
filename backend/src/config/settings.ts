/** Every engineering assumption in one place, editable in the interface and stored with each analysis. */
import { z } from 'zod'

const num = (lo: number, hi: number, start: number, about = '') => z.number().min(lo).max(hi).default(start).describe(about)
const optional = (lo: number, hi: number, about = '') => z.number().min(lo).max(hi).nullable().default(null).describe(about)

const fields = z.object({
  // camera
  camera_height_m: num(0.5, 4, 1.3, 'From the road surface to the lens'),
  hfov_deg: num(20, 150, 70, 'What the lens sees from edge to edge. Phones are often 65 to 75'),
  focal_px: optional(50, 10000, 'Calibrated focal length, overrides the field of view'),
  horizon_frac: num(0.1, 0.9, 0.5, 'Horizon height as a share of image height from the top'),
  horizon_mode: z.enum(['auto', 'fixed']).default('auto'),
  camera_calibrated: z.boolean().default(false),
  // vehicle and driver
  reaction_time_s: num(0.5, 5, 2.5, 'Perception and brake reaction time, IRC 73-2023 clause 5.3.2'),
  friction: z.enum(['irc66', 'wet_worn', 'loose', 'custom']).default('irc66'),
  custom_mu: optional(0.05, 0.9),
  grade: num(-0.25, 0.25, 0, 'Road gradient as a decimal, negative downhill. -0.05 is 5 % down'),
  lateral_friction: num(0.05, 0.5, 0.15, 'Design side friction in bends, IRC 73-2023'),
  superelevation: num(0, 0.1, 0),
  standstill_margin_m: num(0, 30, 5),
  // decision
  alpha: num(0.04, 0.4, 0.1, 'Share of frames allowed to exceed the bound on calibration data'),
  domain_inflation: num(1, 4, 1.5, 'Extra margin because the camera and roads differ from KITTI'),
  min_confidence: num(0.5, 0.94, 0.8, 'Required mean road score along the corridor'),
  posted_limit_kmh: optional(10, 130),
  speed_ceiling_kmh: num(20, 120, 80),
  fallback_kmh: num(5, 60, 30, 'Cap on advice held over for up to three seconds when the road is lost from view'),
  night_range_m: num(10, 150, 40, 'Assumed dipped-beam range'),
  light_mode: z.enum(['auto', 'day', 'night']).default('auto').describe('Set night after dark. Automatic detection misses lit streets'),
  // processing
  use_depth: z.boolean().default(false).describe('Optional cross-check. No measurable gain on KITTI, and over a second per frame on a 2-core CPU'),
  detail: z.enum(['full', 'fast']).default('full').describe('Full looks twice, with a close-up of the far road. Fast looks once with smaller networks'),
  depth_every: z.number().int().min(1).max(10).default(1),
})

export const EngineSettingsSchema = fields.refine((s) => s.friction !== 'custom' || s.custom_mu !== null, { message: 'custom friction needs a value', path: ['custom_mu'] })
export type EngineSettings = z.infer<typeof fields>
export const DEFAULT_SETTINGS: EngineSettings = fields.parse({})

/** Field descriptions and limits for the settings form. */
export const SETTINGS_JSON_SCHEMA = z.toJSONSchema(fields, { io: 'input' }).properties ?? {}
