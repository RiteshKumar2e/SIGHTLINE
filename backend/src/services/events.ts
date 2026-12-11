/**
 * Turns per-frame results into events: one entry per situation, not one per frame. A condition must hold for two
 * analysed frames to open an event (one if critical). An open event is updated silently, closes after the condition
 * has been absent for a while, and cannot reopen during its cooldown unless it has become more severe.
 *
 * Life of an event: detected in one frame (not reported), confirmed when the rule above is met, active while later
 * frames agree, resolved when the condition is gone or monitoring stops.
 */
import type { FrameResult, OutputState, SeenObject } from './types.js'

export const LEVELS = ['notice', 'caution', 'warning', 'critical'] as const
export type Severity = (typeof LEVELS)[number]
const rank = (s: Severity): number => LEVELS.indexOf(s)

export interface RoadEvent {
  id: number; key: string; severity: Severity; state: 'confirmed' | 'active' | 'resolved'; title: string; detail: string
  confidence: number | null   // the detector's or road network's score, when there is one
  started: string; updated: string; active: boolean; frames: number
  evidence: Evidence          // what the latest supporting frame showed
}

export interface Evidence {
  frame: number; tracks?: number[]; distance_m?: number | null; speed_kmh?: number | null; limit_kmh?: number | null; data_state: OutputState
}

interface Finding { severity: Severity; title: string; detail: string; confidence: number | null; evidence: Evidence }

const GROUPS = [
  { key: 'vehicle', labels: ['car', 'truck', 'bus', 'vehicle'], ahead: 'caution' },
  { key: 'vulnerable', labels: ['person', 'bicycle', 'motorcycle'], ahead: 'warning' },
  { key: 'animal', labels: ['cat', 'dog', 'horse', 'sheep', 'cow', 'elephant'], ahead: 'warning' },
] as const

/** A bend is reported only when one was measured. The curvature margin alone would call every straight road a bend. */
const BEND_RADIUS = 150 // m

const name = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const about = (m: number | null): string => (m === null ? '' : ` About ${m.toFixed(0)} m away, estimated from one camera.`)

/** What this frame alone supports. */
export function conditions(r: FrameResult): Map<string, Finding> {
  const out = new Map<string, Finding>()
  const add = (key: string, severity: Severity, title: string, detail: string, confidence: number | null = null, more: Partial<Evidence> = {}): void => {
    out.set(key, { severity, title, detail, confidence, evidence: { frame: r.index, data_state: r.state, ...more } })
  }
  const of = (o: SeenObject): Partial<Evidence> => ({ tracks: [o.track.id], distance_m: o.distance_m })
  const speeds = { speed_kmh: r.speed.value, limit_kmh: r.recommended_speed.value }
  for (const g of GROUPS) {
    const seen = r.objects.filter((o) => (g.labels as readonly string[]).includes(o.label))
    const ahead = seen.find((o) => o.in_path)
    const near = seen.filter((o) => o.near_path).sort((a, b) => (a.distance_m ?? 1e9) - (b.distance_m ?? 1e9))[0]
    if (ahead) add(g.key, g.ahead, `${name(ahead.label)} in the vehicle path`, `Detected inside the path the vehicle would follow.${about(ahead.distance_m)}`, ahead.score, of(ahead))
    else if (g.key === 'vehicle') continue
    else if (near) add(g.key, 'caution', `${name(near.label)} near the road`, `Detected beside the vehicle path and could step into it.${about(near.distance_m)}`, near.score, of(near))
    else if (seen[0] && r.clear_distance.value === null) add(g.key, 'notice', `${name(seen[0].label)} in view`, 'No road was recognised, so the position relative to a road is unknown.', seen[0].score, of(seen[0]))
  }
  const raised = r.cues['raised object in depth map']
  if (raised) add('obstacle', 'caution', 'Possible obstacle on the road', `The depth check sees something standing above the road surface.${about(raised)}`)

  const fog = r.fog_range.value
  if (fog !== null) add('visibility', fog < 100 ? 'warning' : 'caution', 'Fog is limiting the view', `Visibility is estimated at ${fog.toFixed(0)} m from the brightness of the road.`)
  else if (r.haze) add('visibility', 'caution', 'Visibility is degraded', 'Contrast near the horizon is low. Fog, glare or a dirty lens can cause this.')
  else if (r.light === 'night') add('visibility', 'notice', 'Night view', 'The view is limited to the headlight range set in Settings.')

  const score = r.confidence.value
  if (!r.valid) {
    add('perception', 'caution', 'Not enough evidence for speed advice', r.reasons[0] ?? 'Perception was not reliable enough.', score)
    return out
  }
  const curve = r.curve_speed.value, sight = r.sight_speed.value, radius = r.curve_radius.value
  const bend = curve !== null && sight !== null && curve < sight && radius !== null && radius < BEND_RADIUS
  if (r.risk === 'high' || r.risk === 'critical') {
    const severity = r.risk === 'critical' ? 'critical' : 'warning'
    if (bend) add('curvature', severity, 'Too fast for the bend', r.risk_text, score, speeds)
    else add('sight', severity, 'Faster than the visible road supports', r.risk_text, score, { ...speeds, distance_m: r.clear_distance.lower })
  } else if (bend && curve < 50) {
    add('curvature', 'caution', 'Sharp bend', `Radius is estimated at ${radius.toFixed(0)} m. With the margin, the bend supports at most ${curve.toFixed(0)} km/h. ` +
      `The vehicle speed is ${r.speed.value === null ? 'unknown' : 'below that'}.`, score)
  }
  return out
}

interface Track { event: RoadEvent | null; streak: number; lastSeen: number; closedAt: number; closedRank: number }

export class EventEngine {
  private readonly tracks = new Map<string, Track>()
  private count = 0

  constructor(private readonly confirm = 2, private readonly clearS = 2, private readonly cooldownS = 10) {}

  /** Returns only events that opened, changed or closed. `t` is in seconds. */
  update(r: FrameResult, t: number): RoadEvent[] {
    const changed: RoadEvent[] = [], found = conditions(r)
    for (const key of new Set([...found.keys(), ...this.tracks.keys()])) {
      const k = this.tracks.get(key) ?? { event: null, streak: 0, lastSeen: -1e9, closedAt: -1e9, closedRank: -1 }
      this.tracks.set(key, k)
      const f = found.get(key)
      if (!f) {
        k.streak = 0
        if (k.event && t - k.lastSeen >= this.clearS) changed.push(this.shut(k, k.event, t))
        continue
      }
      k.streak++
      k.lastSeen = t
      if (k.event) {
        const e = k.event, worse = rank(f.severity) > rank(e.severity), renamed = f.title !== e.title
        Object.assign(e, { frames: e.frames + 1, updated: new Date().toISOString(), detail: f.detail, confidence: f.confidence, title: f.title })
        e.evidence = f.evidence
        if (worse) e.severity = f.severity
        const settled = e.state === 'confirmed'
        e.state = 'active'
        if (worse || renamed || settled) changed.push(e)
      } else if (k.streak >= (f.severity === 'critical' ? 1 : this.confirm) && (t - k.closedAt >= this.cooldownS || rank(f.severity) > k.closedRank)) {
        k.event = this.make(key, f)
        changed.push(k.event)
      }
    }
    return changed.map((e) => ({ ...e }))
  }

  private make(key: string, f: Finding): RoadEvent {
    const at = new Date().toISOString()
    return { id: ++this.count, key, ...f, state: 'confirmed', started: at, updated: at, active: true, frames: 1 }
  }

  private shut(k: Track, e: RoadEvent, t: number): RoadEvent {
    e.active = false
    e.state = 'resolved'
    e.updated = new Date().toISOString()
    Object.assign(k, { event: null, closedAt: t, closedRank: rank(e.severity) })
    return e
  }

  /** Monitoring stopped: nothing may stay marked as current. */
  closeAll(t: number): RoadEvent[] {
    return [...this.tracks.values()].flatMap((k) => (k.event ? [{ ...this.shut(k, k.event, t) }] : []))
  }

  /** A one-off entry about the camera or connection. */
  system(severity: Severity, title: string, detail: string): RoadEvent {
    return { ...this.make('system', { severity, title, detail, confidence: null, evidence: { frame: -1, data_state: 'INSUFFICIENT_DATA' } }), state: 'resolved', active: false }
  }
}
