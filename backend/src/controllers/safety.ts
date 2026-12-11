import type { RequestHandler } from 'express'
import { z } from 'zod'
import { DEFAULT_SETTINGS, EngineSettingsSchema, SETTINGS_JSON_SCHEMA } from '../config/settings.js'
import { parse } from '../middleware/validate.js'
import { safetyInputs } from '../services/analyzer.js'
import type { Context } from '../services/context.js'
import { loadMargins, NO_MARGIN } from '../services/safety/conformal.js'
import { classify, recommend, type SafetyResult } from '../services/safety/engine.js'
import { muAt, resolveFriction, SCENARIOS, type Friction } from '../services/safety/friction.js'
import { stoppingDistance } from '../services/safety/stopping.js'
import type { EngineSettings } from '../config/settings.js'
import { kmhToMs, msToKmh } from '../utils/numbers.js'

/** Calculation from explicit inputs. No image is involved. */
const Body = z.object({
  clear_distance_m: z.number().gt(0).max(1000),
  curve_radius_m: z.number().gt(0).max(1e6).nullable().default(null),
  speed_kmh: z.number().min(0).max(200).nullable().default(null),
  apply_margin: z.boolean().default(true),
  settings: EngineSettingsSchema.optional(),
})

export function safetyController(ctx: Context): Record<'settings' | 'saveSettings' | 'safeSpeed' | 'risk', RequestHandler> {
  const settings: RequestHandler = (_req, res) => {
    const s = ctx.settings(), m = loadMargins(s.alpha, s.domain_inflation)
    res.json({
      settings: s, saved: ctx.settingsSaved, defaults: DEFAULT_SETTINGS, schema: SETTINGS_JSON_SCHEMA, friction: SCENARIOS.map(({ key, label, source }) => ({ key, label, source })),
      calibration: { calibrated: m.calibrated, source: m.source, frames: m.n, q_theta_mrad: m.qTheta * 1e3, q_kappa_per_km: m.qKappa * 1e3, ceiling_m: m.ceiling(s.camera_height_m), check: m.check },
    })
  }
  const compute = (raw: unknown): { b: z.output<typeof Body>; s: EngineSettings; f: Friction; r: SafetyResult } => {
    const b = parse(Body, raw), s = b.settings ?? ctx.settings(), f = resolveFriction(s.friction, s.custom_mu)
    const m = b.apply_margin ? loadMargins(s.alpha, s.domain_inflation) : NO_MARGIN
    return { b, s, f, r: recommend(safetyInputs(s, f, 1 / b.clear_distance_m, b.curve_radius_m ? 1 / b.curve_radius_m : 0), m) }
  }
  return {
    settings,
    saveSettings: async (req, res, next) => { await ctx.saveSettings(parse(EngineSettingsSchema, req.body)); return settings(req, res, next) },
    safeSpeed: (req, res) => {
      const { b, s, f, r } = compute(req.body)
      const v = b.speed_kmh === null ? null : kmhToMs(b.speed_kmh)
      const stop = (u: number | null): number | null => {
        const d = u === null ? Infinity : stoppingDistance(u, s.reaction_time_s, f, s.grade)
        return Number.isFinite(d) ? d : null
      }
      const kmh = (u: number | null): number | null => (u === null ? null : msToKmh(u))
      const total = stop(v), react = v === null ? null : v * s.reaction_time_s
      res.json({
        provenance: 'simulated', state: r.valid ? 'VALID_ESTIMATE' : 'INSUFFICIENT_DATA', recommended_kmh: kmh(r.speed), point_kmh: kmh(r.point), sight_kmh: kmh(r.vSight), curve_kmh: kmh(r.vCurve), limiting: r.limiting,
        credited_distance_m: r.dLower, stopping_distance_m: total, reaction_distance_m: react, braking_distance_m: total === null || react === null ? null : total - react,
        friction: { label: f.label, value: muAt(f, v ?? r.speed ?? 0), source: f.source },
        curve: Array.from({ length: 25 }, (_, i) => ({ speed_kmh: i * 5, distance_m: stop(kmhToMs(i * 5)) })),
      })
    },
    risk: (req, res) => {
      const { b, r } = compute(req.body)
      const { risk, text } = classify(b.speed_kmh === null ? null : kmhToMs(b.speed_kmh), r)
      res.json({ risk, explanation: text, limiting: r.limiting })
    },
  }
}
