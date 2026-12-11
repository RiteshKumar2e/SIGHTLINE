/** Per-frame analysis: pixels in, recommendation with provenance out. */
import type { EngineSettings } from '../config/settings.js'
import { detectObjects, estimateDepth, ModelError, segmentRoad, type ModelStore } from '../inference/networks.js'
import { clip, kmhToMs, msToKmh, round } from '../utils/numbers.js'
import { Camera } from '../vision/camera.js'
import { clearDistance, CORRIDOR_HALF, corridorAt, ROAD_THRESHOLD, type Detection, type RoadMasks } from '../vision/clear-distance.js'
import { assess } from '../vision/conditions.js'
import { estimatePath, HorizonTracker, horizonFromLines, laneSegments, pathX, type Path } from '../vision/curvature.js'
import { contours, threshold, type Grid, type Image } from '../vision/cv.js'
import { loadMargins, type Margins } from './safety/conformal.js'
import { classify, recommend, type SafetyInputs } from './safety/engine.js'
import { resolveFriction, type Friction } from './safety/friction.js'
import { stoppingDistance } from './safety/stopping.js'
import { TemporalGuard } from './safety/temporal.js'
import { mergeDuplicates, overlap, Tracker, type TrackInfo } from './tracker.js'
import { quantity as q, type FrameResult, type OutputState, type SeenObject, type SpeedInput } from './types.js'

const NEAR_ROAD = 2.5 // m beyond the vehicle corridor

/** What the analyser needs to see. Replaceable in tests. */
export interface Perception {
  road(img: Image, horizon: number, full: boolean): Promise<RoadMasks>
  objects(img: Image, full: boolean): Promise<Detection[]>
  depth(img: Image): Promise<Grid>
}

export const perceptionFrom = (m: ModelStore): Perception => ({
  road: async (img, horizon, full) => segmentRoad(await m.get(full ? 'road' : 'road_fast'), img, horizon, full),
  objects: async (img, full) => detectObjects(await m.get(full ? 'objects' : 'objects_fast'), img),
  depth: async (img) => estimateDepth(await m.get('depth'), img),
})

export function safetyInputs(s: EngineSettings, friction: Friction, rho: number | null, kappa: number | null): SafetyInputs {
  const posted = s.posted_limit_kmh !== null && s.posted_limit_kmh <= s.speed_ceiling_kmh
  return {
    rho, kappa, mountHeight: s.camera_height_m, friction, reactionTime: s.reaction_time_s, grade: s.grade, marginM: s.standstill_margin_m,
    lateralFriction: s.lateral_friction, superelevation: s.superelevation,
    speedCap: kmhToMs(posted ? s.posted_limit_kmh! : s.speed_ceiling_kmh), capLabel: posted ? 'posted limit' : 'configured ceiling',
  }
}

/** Stateful analyser for one video or live stream. */
export class Analyzer {
  private readonly friction: Friction
  private readonly margins: Margins
  readonly cam: Camera
  private readonly horizon: HorizonTracker
  private readonly guard: TemporalGuard
  private readonly tracker = new Tracker()
  private lastTime: number | null = null
  private count = 0

  constructor(private readonly see: Perception, private readonly s: EngineSettings, width: number, height: number) {
    this.friction = resolveFriction(s.friction, s.custom_mu)
    this.margins = loadMargins(s.alpha, s.domain_inflation, s.detail)
    this.cam = Camera.create({ width, height, hfovDeg: s.hfov_deg, mountHeight: s.camera_height_m, horizonFrac: s.horizon_frac, focalPx: s.focal_px })
    this.horizon = new HorizonTracker(this.cam)
    this.guard = new TemporalGuard(kmhToMs(s.fallback_kmh))
  }

  async frame(img: Image, t: number, speed: SpeedInput, index = 0): Promise<FrameResult> {
    if (img.width !== this.cam.width || img.height !== this.cam.height || img.data.length !== img.width * img.height * 3) {
      throw new RangeError('frame size changed or the frame is empty')
    }
    const { s, see, margins, friction } = this
    const full = s.detail === 'full'
    const ms: Record<string, number> = {}
    const start = performance.now()
    let mark = start
    const lap = (name: string): void => { const now = performance.now(); ms[name] = now - mark; mark = now }

    const cond = assess(img, this.cam, s.light_mode === 'auto' ? null : s.light_mode)
    lap('conditions')
    const masks = await see.road(img, this.cam.horizon, full)
    lap('road')
    const objects = [...(await see.objects(img, full)), ...masks.vehicles]
    lap('objects')
    const reasons: string[] = []
    let depth: Grid | null = null
    if (s.use_depth && this.count % s.depth_every === 0) {
      try { depth = await see.depth(img) } catch (e) { // optional cross-check: say so and continue
        if (!(e instanceof ModelError)) throw e
        reasons.push('Depth cross-check is unavailable.')
      }
      lap('depth')
    }
    this.count++

    const road = threshold(masks.road, ROAD_THRESHOLD), lane = threshold(masks.lane, 0.5)
    const lines = laneSegments(lane, masks.scale)
    const { cam, source: horizonSource } = s.horizon_mode === 'auto' ? this.horizon.update(horizonFromLines(lines, this.cam)) : { cam: this.cam, source: 'configured' }
    const path = estimatePath(road, lines, masks.scale, cam)
    const optical = cond.light === 'night' ? { range: s.night_range_m, label: 'assumed headlight range' }
      : cond.fogRange !== null ? { range: cond.fogRange, label: 'fog visibility' } : null
    const { cd, deviation } = clearDistance(masks, objects, depth, cam, path, optical)

    let rho = cd.rho
    const refuse = (why: string): void => { reasons.push(why); rho = null }
    if (cd.rho === null || cd.reason) refuse(cd.reason) // the distance may still lower the advice, but it is not a usable estimate
    else if (cd.confidence < s.min_confidence && cd.nearest === null) refuse(`Road recognition confidence ${cd.confidence.toFixed(2)} is below the required ${s.min_confidence.toFixed(2)}.`)
    if (cond.sharpness < 12) refuse('The image is too blurred or featureless to judge distance.')
    if (cond.haze && cond.fogRange === null) refuse('Contrast near the horizon is low and the visibility range could not be measured.')
    if (cond.light === 'night' && cond.horizonContrast < 2.5) refuse('It is dark and contrast is low, so the headlight assumption cannot be relied on.')

    const x = safetyInputs(s, friction, rho, path?.kappa ?? null)
    const r = recommend(x, margins)
    if (rho !== null) reasons.push(...r.reasons)
    const v = speed.value_kmh === null ? null : kmhToMs(speed.value_kmh)
    // a rejected estimate cannot support a speed, but it can still lower the fallback
    const rejected = r.valid || cd.rho === null ? null : recommend({ ...x, rho: cd.rho }, margins).speed
    const g = this.guard.update(r, x, this.lastTime === null ? 0 : t - this.lastTime, v, rejected)
    this.lastTime = t
    // risk is judged against this frame's evidence, never against smoothed advice
    const { risk, text } = classify(v, r)
    const doubts: string[] = []
    if (r.valid) {
      if (!s.camera_calibrated) doubts.push('The lens height and field of view were not measured.')
      if (!full) doubts.push('The fast networks were not checked against reference distances.')
      if (path === null) doubts.push('The bend could not be checked.')
    } else if (g.speed !== null) doubts.push(g.note)
    const state: OutputState = g.speed === null ? 'INSUFFICIENT_DATA' : doubts.length ? 'LOW_CONFIDENCE' : 'VALID_ESTIMATE'
    const missing = [...(v === null ? ['vehicle speed'] : []), ...(cd.rho === null ? ['clear road distance'] : []), ...(path === null ? ['road curvature'] : [])]
    // raw estimates stay visible when rejected, flagged by valid = false
    const dp = cd.rho ? 1 / cd.rho : null
    const dl = cd.rho === null ? null : 1 / margins.rhoUpper(cd.rho, cam.mountHeight)
    const kmh = (a: number | null): number | null => (a === null ? null : msToKmh(a))
    const stopAt = (a: number | null): number | null => (a === null ? null : stoppingDistance(a, x.reactionTime, friction, x.grade))
    const straight = path !== null && Math.abs(path.kappa) <= 1e-4
    const overlay = {
      width: cam.width, height: cam.height, road: contours(road, masks.scale), lanes: contours(lane, masks.scale),
      corridor: dp ? [-CORRIDOR_HALF, CORRIDOR_HALF].map((o) => corridorLine(cam, path, dp, o)) : [],
      point_row: dp ? cam.row(dp) : null, lower_row: dl ? cam.row(dl) : null,
    }
    const shown = mergeDuplicates(objects), tracks = this.tracker.update(shown, t), hit = cd.nearest
    const seen = shown.map((o, i) => locate(o, hit !== null && (o === hit || (!shown.includes(hit) && overlap(o.box, hit.box) > 0.45)), cam, path, cd.endRow !== null, tracks[i]!))
    lap('geometry')
    ms['total'] = performance.now() - start

    return {
      index, time_s: t, valid: r.valid, state, doubts, missing, reasons,
      speed: q(speed.value_kmh, 'km/h', speed.provenance, speed.note ?? ''),
      recommended_speed: q(kmh(g.speed), 'km/h', 'derived', g.note),
      point_speed: q(kmh(r.point), 'km/h', 'derived', 'No uncertainty margin'),
      sight_speed: q(kmh(r.vSight), 'km/h', 'derived'),
      curve_speed: q(kmh(r.vCurve), 'km/h', 'derived'),
      is_fallback: g.isFallback, guard_note: g.note,
      clear_distance: q(dp, 'm', 'estimated', marginNote(margins), dl),
      stopping_distance: q(stopAt(v), 'm', 'derived', `Uses ${friction.label}`),
      recommended_stopping_distance: q(stopAt(g.speed), 'm', 'derived'),
      curve_radius: q(path && !straight ? 1 / Math.abs(path.kappa) : null, 'm', 'estimated', straight ? 'Straight within measurement error' : '',
        path ? 1 / margins.kappaUpper(path.kappa) : null),
      // deviation of the depth map from a flat plane, as height per metre
      grade_hint: q(deviation === null ? null : clip(deviation * cam.mountHeight * 100, -30, 30), '%', 'estimated', 'Indicative only. Not used in the calculation.'),
      fog_range: q(cond.fogRange, 'm', 'estimated'),
      risk, risk_text: text, limiting: r.limiting,
      cues: Object.fromEntries(Object.entries(cd.cues).filter(([, c]) => c > 0).map(([k, c]) => [k, round(1 / c, 1)])),
      confidence: q(round(cd.confidence, 3), 'share', 'estimated', 'Mean road score along the vehicle corridor'),
      light: cond.light, haze: cond.haze, horizon_row: cam.horizon, horizon_source: horizonSource, path_source: path?.source ?? 'none',
      objects: seen, lost_objects: this.tracker.lost(t), overlay,
      timings_ms: Object.fromEntries(Object.entries(ms).map(([k, a]) => [k, round(a, 1)])),
    }
  }
}

function marginNote(m: Margins): string {
  if (!m.calibrated) return 'Uncalibrated hand-set margin.'
  const c = m.check
  return 'Shortened by the uncertainty margin.' + (c ? ` In our test on unseen recordings the margin held for ${(c.held * 100).toFixed(0)}% of frames, short of its ${(c.target * 100).toFixed(0)}% target.` : '')
}

function corridorLine(cam: Camera, path: Path | null, end: number, offset: number): number[][] {
  const far = Math.max(end, 5), n = 24
  return Array.from({ length: n }, (_, i) => {
    const z = 4 * (far / 4) ** (i / (n - 1))
    return [round(cam.col(pathX(path, z) + offset, z), 1), round(cam.row(z), 1)]
  })
}

/** Distances come from where an object meets the ground, so they are given only when a road was recognised. */
function locate(o: Detection, inPath: boolean, cam: Camera, path: Path | null, roadSeen: boolean, track: TrackInfo): SeenObject {
  const [x1, , x2, y2] = o.box
  const rho = y2 < 0.985 * cam.height ? cam.rho(y2) : 0
  const z = roadSeen && rho > 1 / 80 ? 1 / rho : null
  let near = false
  if (z !== null) {
    const { lo, hi } = corridorAt(cam, path, y2), pad = (NEAR_ROAD * cam.f) / z
    near = x2 > lo - pad && x1 < hi + pad
  }
  return { label: o.label, score: round(o.score, 2), box: o.box.map((b) => round(b, 1)), in_path: inPath, near_path: near, distance_m: z === null ? null : round(z, 1), track }
}
