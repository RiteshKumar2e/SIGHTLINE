/** The Node engine against outputs exported from the original reference implementation. */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { ROOT } from '../src/config/env.js'
import { DEFAULT_SETTINGS } from '../src/config/settings.js'
import { ModelStore } from '../src/inference/networks.js'
import { Analyzer, perceptionFrom } from '../src/services/analyzer.js'
import { loadMargins, type Detail } from '../src/services/safety/conformal.js'
import { classify, recommend } from '../src/services/safety/engine.js'
import { muAt, resolveFriction } from '../src/services/safety/friction.js'
import { maxSpeedForDistance, stoppingDistance } from '../src/services/safety/stopping.js'
import type { FrameResult } from '../src/services/types.js'
import { Camera } from '../src/vision/camera.js'
import { loadCv } from '../src/vision/cv.js'

const golden = JSON.parse(readFileSync(path.join(ROOT, 'backend/tests/fixtures/golden.json'), 'utf8'))
const near = (a: number | null, b: number | null): void => {
  if (a === null || b === null) expect(a).toBe(b)
  else expect(Math.abs(a - b)).toBeLessThan(1e-6 * Math.max(1, Math.abs(b)))
}

describe('numeric parity', () => {
  it('stopping distance and its inverse', () => {
    for (const c of golden.stopping) {
      const f = resolveFriction(c.friction)
      const d = stoppingDistance(c.v, c.t, f, c.grade)
      near(muAt(f, c.v), c.mu)
      near(Number.isFinite(d) ? d : null, c.stop)
      near(maxSpeedForDistance(c.d, c.t, f, c.grade, 5), c.speed)
    }
  })
  it('calibrated margins', () => {
    for (const c of golden.margins) {
      const m = loadMargins(c.alpha, c.inflation, c.variant as Detail)
      near(m.qTheta, c.q_theta)
      near(m.qKappa, c.q_kappa)
      expect(m.calibrated).toBe(c.calibrated)
    }
  })
  it('recommendation and risk', () => {
    for (const c of golden.engine) {
      const r = recommend({
        rho: c.rho, kappa: c.kappa, mountHeight: 1.3, friction: resolveFriction('irc66'), reactionTime: 2.5, grade: c.grade, marginM: 5,
        lateralFriction: 0.15, superelevation: 0, speedCap: 80 / 3.6, capLabel: 'configured ceiling',
      }, loadMargins(0.1, 1.5))
      near(r.speed, c.speed)
      near(r.point, c.point)
      near(r.dLower, c.d_lower)
      near(r.vSight, c.v_sight)
      near(r.vCurve, c.v_curve)
      expect(r.limiting).toBe(c.limiting)
      expect(classify(c.v, r)).toEqual({ risk: c.risk, text: c.text })
    }
  })
  it('camera geometry', () => {
    const cam = Camera.create({ width: 1280, height: 720, hfovDeg: 70, mountHeight: 1.3, horizonFrac: 0.46 })
    near(cam.f, golden.camera.f)
    golden.camera.rows.forEach((v: number, i: number) => near(cam.rho(v), golden.camera.rho[i]))
    golden.camera.dist.forEach((d: number, i: number) => near(cam.row(d), golden.camera.row[i]))
  })
})

interface GoldenFrame { sample: string; settings: object; image: string; t: number; index: number; result: FrameResult }
const dir = path.join(ROOT, 'data/cache/golden'), models = path.join(ROOT, 'backend/models')
const ready = existsSync(path.join(dir, 'frames.json')) && existsSync(path.join(models, 'yolop-320-320.onnx'))

describe.skipIf(!ready)('whole-frame parity on real footage', () => {
  beforeAll(loadCv, 60_000)
  it('matches the reference frame by frame', { timeout: 120_000 }, async () => {
    const see = perceptionFrom(new ModelStore(models, 2))
    const frames = JSON.parse(readFileSync(path.join(dir, 'frames.json'), 'utf8')) as GoldenFrame[]
    let an: Analyzer | null = null, sample = ''
    for (const f of frames) {
      const { data, info } = await sharp(path.join(dir, f.image)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      for (let i = 0; i < data.length; i += 3) { const r = data[i]!; data[i] = data[i + 2]!; data[i + 2] = r }
      if (!an || sample !== f.sample) {
        an = new Analyzer(see, { ...DEFAULT_SETTINGS, ...f.settings }, info.width, info.height)
        sample = f.sample
      }
      const r = await an.frame({ data, width: info.width, height: info.height }, f.t, { value_kmh: 60, provenance: 'simulated' }, f.index), e = f.result
      if (process.env['SHOW']) console.log(f.image, r.valid, r.clear_distance.value, e.clear_distance.value, r.recommended_speed.value, e.recommended_speed.value, r.curve_radius.value, e.curve_radius.value, r.timings_ms)
      expect(r.valid, f.image).toBe(e.valid)
      expect(r.light).toBe(e.light)
      expect(r.reasons).toEqual(e.reasons)
      expect(r.objects.map((o) => o.label).sort(), f.image).toEqual(e.objects.map((o) => o.label).sort())
      if (e.clear_distance.value !== null) expect(Math.abs(r.clear_distance.value! / e.clear_distance.value - 1), f.image).toBeLessThan(0.02)
      expect(Math.abs(r.recommended_speed.value! - e.recommended_speed.value!), f.image).toBeLessThan(0.5)
    }
  })
})
