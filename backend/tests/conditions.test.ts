/** Light, fog and blur rules on pictures drawn here, so that the right answer is known. */
import { beforeAll, describe, expect, it } from 'vitest'
import { Camera } from '../src/vision/camera.js'
import { assess } from '../src/vision/conditions.js'
import { loadCv, type Image } from '../src/vision/cv.js'

const W = 960, H = 540
const cam = Camera.create({ width: W, height: H, hfovDeg: 70, mountHeight: 1.3, horizonFrac: 0.45 })
const draw = (f: (x: number, y: number) => number): Image => {
  const data = new Uint8Array(W * H * 3)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.fill(Math.max(0, Math.min(255, f(x, y))), (y * W + x) * 3, (y * W + x) * 3 + 3)
  return { data, width: W, height: H }
}
/** Dark road under a bright sky, with posts of strong contrast around the horizon. */
const clear = (x: number, y: number): number => (y < cam.horizon ? 190 : 90) + (x % 40 < 8 ? -70 : 0)
/** Koschmieder's law over flat ground. */
const fog = (range: number) => (_x: number, y: number): number => {
  const rho = cam.rho(y), t = rho > 0 ? Math.exp(-3 / (rho * range)) : 0
  return 60 * t + 200 * (1 - t)
}

describe('picture conditions', () => {
  beforeAll(loadCv, 60_000)
  it('calls a clear day clear', () => {
    expect(assess(draw(clear), cam)).toMatchObject({ light: 'day', haze: false, fogRange: null })
  })
  it('recognises darkness, and a declaration wins', () => {
    const dark = draw((x, y) => clear(x, y) * 0.08)
    expect(assess(dark, cam).light).toBe('night')
    expect(assess(dark, cam, 'day').light).toBe('day')
  })
  it('measures the fog range within a quarter, and shorter in thicker fog', () => {
    const at = (m: number): number => assess(draw(fog(m)), cam).fogRange!
    for (const m of [30, 50, 80]) expect(Math.abs(at(m) / m - 1)).toBeLessThan(0.25)
    expect(at(30)).toBeLessThan(at(80))
  })
  it('gives no fog range at night', () => {
    expect(assess(draw(fog(50)), cam, 'night').fogRange).toBeNull()
  })
  it('sees that a blurred or empty picture has no detail', () => {
    expect(assess(draw(() => 128), cam).sharpness).toBe(0)
    expect(assess(draw(clear), cam).sharpness).toBeGreaterThan(100)
  })
})
