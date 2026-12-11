/** Downloadable reports: CSV, a self-contained printable HTML page, and an A4 PDF with the same content. */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import PDFDocument from 'pdfkit'
import { ROOT } from '../config/env.js'
import type { AnalysisRow, FrameRow, StoredEvent } from '../database/store.js'
import { frameFile } from './jobs.js'
import { loadMargins } from './safety/conformal.js'
import type { FrameResult } from './types.js'

const COLUMNS = ['seq', 'time_s', 'state', 'valid', 'risk', 'speed_kmh', 'speed_provenance', 'recommended_kmh', 'is_fallback', 'point_speed_kmh', 'clear_distance_m', 'clear_distance_lower_m',
  'stopping_distance_m', 'curve_radius_m', 'curve_radius_lower_m', 'limiting', 'confidence', 'light', 'objects', 'reasons']

/** Unknown values are empty cells, never zero. Cells that a spreadsheet would run as a formula are neutralised. */
export function toCsv(frames: readonly FrameRow[]): string {
  const n = (x: number | null): string => (x === null ? '' : String(Math.round(x * 100) / 100))
  const cell = (s: string): string => { const t = /^[=+@\t]/.test(s) ? `'${s}` : s; return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t }
  const rows = frames.map(({ seq, result: r }) => [String(seq), String(Math.round(r.time_s * 1000) / 1000), r.state, String(r.valid), r.risk, n(r.speed.value), r.speed.provenance, n(r.recommended_speed.value),
    String(r.is_fallback), n(r.point_speed.value), n(r.clear_distance.value), n(r.clear_distance.lower), n(r.stopping_distance.value), n(r.curve_radius.value), n(r.curve_radius.lower), r.limiting,
    n(r.confidence.value), r.light, r.objects.map((o) => o.label).join(' '), r.reasons.join(' ')])
  return `${[COLUMNS, ...rows].map((r) => r.map(cell).join(',')).join('\n')}\n`
}

const num = (x: number | null | undefined, unit = ''): string => (x === null || x === undefined ? 'not available' : `${x.toFixed(0)}${unit}`)
const title = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const date = (iso: string): string => `${iso.slice(0, 16).replace('T', ' ')} UTC`

const STATES: Record<string, string> = { VALID_ESTIMATE: 'Estimate, all checks passed', LOW_CONFIDENCE: 'Estimate with low confidence', INSUFFICIENT_DATA: 'Not enough evidence' }

interface Content {
  intro: string; speed: string; overview: [string, string][]; counts: { heading: string; rows: [string, string][] }[]; assumptions: [string, string][]; limits: string
  worst: { heading: string; text: string; image: string; ratio: number } | null
  events: [string, string][]; models: [string, string][]
}

/** The facts of a report, shared by the HTML and PDF versions. */
function content(a: AnalysisRow, frames: readonly FrameRow[], events: readonly StoredEvent[], folder: string): Content {
  const s = a.summary, q = a.request
  const check = loadMargins(q.settings.alpha, q.settings.domain_inflation).check
  const speed = {
    none: 'No vehicle speed was supplied, so risk was not assessed.',
    simulated: `Simulation mode: a hypothetical speed of ${num(q.simulated_speed_kmh)} km/h was entered by the user.`,
    log: 'Vehicle speed comes from a log file supplied with the video.',
    manual: 'Simulation mode: the vehicle speed was typed in by the user during the session.',
    sensor: 'Vehicle speed comes from a GPS or vehicle sensor. Gaps mean there was no recent reading.',
  }[q.speed_source]
  const worst = s?.worst_seq == null ? undefined : frames[s.worst_seq]
  const image = worst ? path.join(folder, frameFile(worst.seq)) : ''
  const rows = (d: Record<string, number> | undefined): [string, string][] => Object.entries(d ?? {}).map(([k, v]) => [title(k), String(v)])
  return {
    intro: `Analysed ${date(a.created)}. Status: ${a.status}. ${a.error ?? ''}`, speed,
    overview: [
      ['Frames analysed', String(s?.frames ?? 0)], ['Frames with a speed estimate', String(s?.valid_frames ?? 0)], ['Median recommended speed', num(s?.median_recommended_kmh, ' km/h')],
      ['Lowest recommended speed', num(s?.min_recommended_kmh, ' km/h')], ['Median credited sight distance', num(s?.median_lower_distance_m, ' m')],
      ['Median processing time per frame', num(s?.median_ms, ' ms')],
    ],
    worst: worst && existsSync(image) ? {
      heading: `Highest-risk frame, ${worst.result.time_s.toFixed(1)} s`, image, ratio: worst.result.overlay.height / worst.result.overlay.width,
      text: `${worst.result.risk_text} Clear distance is estimated at ${num(worst.result.clear_distance.value, ' m')} and credited at ${num(worst.result.clear_distance.lower, ' m')} after the uncertainty margin.`,
    } : null,
    counts: [{ heading: 'Frames by result', rows: Object.entries(s?.state_counts ?? {}).map(([k, v]): [string, string] => [STATES[k] ?? k, String(v)]) }, { heading: 'Frames by risk', rows: rows(s?.risk_counts) }, { heading: 'Limiting factor', rows: rows(s?.limiting_counts) }].filter((c) => c.rows.length),
    events: events.slice(0, 60).map((e) => [`${e.from_s.toFixed(1)} to ${e.to_s.toFixed(1)} s, ${e.severity}: ${e.title}`, e.detail]),
    models: a.models.map((m) => [m.file, `SHA-256 ${m.sha256.slice(0, 16)}`]),
    assumptions: Object.entries(q.settings).map(([k, v]) => [title(k.replaceAll('_', ' ')), v === null ? 'not set' : String(v)]),
    limits: 'SIGHTLINE is a research prototype. Distances are estimates from one camera and a flat-road model. Friction is an assumption, never a measurement. ' +
      (check ? `The uncertainty margin was set on KITTI recordings from Germany. On recordings it had not seen, it held for ${(check.held * 100).toFixed(0)} % of frames against a target of ${(check.target * 100).toFixed(0)} %, so it must not be relied on. ` : '') +
      'It has not been validated on Indian roads. Do not use this report to set speed limits or to drive.',
  }
}

interface Plot { top: number; t0: number; t1: number; series: { key: 'recommended_speed' | 'speed'; runs: [number, number][][] }[] }

/** Splits each line where values are missing, so a gap stays a gap. */
function plot(rs: readonly FrameResult[]): Plot {
  const values = rs.flatMap((r) => [r.recommended_speed.value, r.speed.value]).filter((v): v is number => v !== null)
  const series = (['recommended_speed', 'speed'] as const).map((key) => {
    const runs: [number, number][][] = [[]]
    for (const r of rs) {
      const v = r[key].value
      if (v === null) runs.push([])
      else runs[runs.length - 1]!.push([r.time_s, v])
    }
    return { key, runs: runs.filter((x) => x.length > 1) }
  })
  const t0 = rs[0]!.time_s
  return { top: 20 * (Math.floor(values.reduce((a, b) => Math.max(a, b), 0) / 20) + 1), t0, t1: Math.max(rs[rs.length - 1]!.time_s, t0 + 1e-3), series }
}

const INK = '#23292b', TEAL = '#0f4a43', AMBER = '#b9770e', RULE = '#cfd4d1'

function svgChart(p: Plot): string {
  const W = 760, H = 220, L = 44, B = 26
  const x = (t: number): number => L + ((t - p.t0) / (p.t1 - p.t0)) * (W - L - 10), y = (v: number): number => 8 + (1 - v / p.top) * (H - B - 8)
  const ticks = Array.from({ length: p.top / 20 + 1 }, (_, i) => i * 20)
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Speed over time">` +
    ticks.map((v) => `<line x1="${L}" x2="${W - 10}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${RULE}"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join('') +
    p.series.map((s) => s.runs.map((run) => `<polyline points="${run.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${s.key === 'speed' ? AMBER : TEAL}" stroke-width="2"${s.key === 'speed' ? ' stroke-dasharray="6 4"' : ''}/>`).join('')).join('') +
    `<text x="${L}" y="${H - 6}">${p.t0.toFixed(1)} s</text><text x="${W - 10}" y="${H - 6}" text-anchor="end">${p.t1.toFixed(1)} s</text></svg>`
}

const CHART_NOTE = 'Solid: recommended. Dashed: vehicle speed input. Gaps mean no value.'
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export function toHtml(a: AnalysisRow, frames: readonly FrameRow[], events: readonly StoredEvent[], folder: string): string {
  const c = content(a, frames, events, folder)
  const file = path.join(ROOT, 'brand', 'logo.svg')
  const logo = existsSync(file) ? readFileSync(file, 'utf8') : 'SIGHTLINE'
  const table = (rows: [string, string][]): string => `<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SIGHTLINE report: ${esc(a.name)}</title>
<style>body{font:15px/1.5 Overpass,"Segoe UI",sans-serif;color:${INK};background:#fff;max-width:820px;margin:40px auto;padding:0 24px}header{border-bottom:1px solid ${INK};padding-bottom:18px}header svg{height:40px;width:auto}
h1{font-size:24px;margin:26px 0 4px}h2{font-size:17px;margin:30px 0 8px}img{width:100%;border:1px solid ${RULE}}table{border-collapse:collapse;width:100%}td{border-top:1px solid ${RULE};padding:5px 0}
td+td{text-align:right;font-variant-numeric:tabular-nums}svg text{font-size:11px;fill:#5b6260}.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:32px}@media print{body{margin:0}}</style>
<header>${logo}</header><h1>${esc(a.name)}</h1><p>${esc(c.intro)}</p><p>${esc(c.speed)}</p>${table(c.overview)}
${c.worst ? `<h2>${esc(c.worst.heading)}</h2><img src="data:image/jpeg;base64,${readFileSync(c.worst.image).toString('base64')}" alt="Road frame"><p>${esc(c.worst.text)}</p>` : ''}
${frames.length > 1 ? `<h2>Speed over time, km/h</h2>${svgChart(plot(frames.map((f) => f.result)))}<p>${CHART_NOTE}</p>` : ''}
<div class="cols">${c.counts.map((x) => `<div><h2>${x.heading}</h2>${table(x.rows)}</div>`).join('')}</div>
${c.events.length ? `<h2>Events</h2>${table(c.events)}` : ''}
<h2>Assumptions used</h2>${table(c.assumptions)}<h2>Models used</h2>${table(c.models)}<h2>Limits of this report</h2><p>${esc(c.limits)}</p></html>`
}

/** The built-in PDF fonts cover Latin-1 only, so anything else becomes a question mark. */
const latin = (s: string): string => s.replace(/[^\x20-\x7e\xa0-\xff]/g, '?')

export function toPdf(a: AnalysisRow, frames: readonly FrameRow[], events: readonly StoredEvent[], folder: string): Promise<Buffer> {
  const c = content(a, frames, events, folder)
  const doc = new PDFDocument({ size: 'A4', margins: { top: 51, bottom: 57, left: 57, right: 57 }, bufferPages: true, info: { Title: latin(`SIGHTLINE report: ${a.name}`), Author: 'SIGHTLINE' } })
  const parts: Buffer[] = []
  const finished = new Promise<Buffer>((ok, fail) => { doc.on('data', (b: Buffer) => parts.push(b)); doc.on('end', () => ok(Buffer.concat(parts))); doc.on('error', fail) })
  const left = doc.page.margins.left, width = doc.page.width - 2 * left
  const room = (h: number): void => { if (doc.y + h > doc.page.height - doc.page.margins.bottom) doc.addPage() }
  const text = (s: string): void => { doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(latin(s), left, doc.y, { width, lineGap: 2 }).moveDown(0.4) }
  const heading = (s: string): void => { room(60); doc.moveDown(0.8).font('Helvetica-Bold').fontSize(11.5).fillColor(INK).text(latin(s), left, doc.y, { width }).moveDown(0.35) }
  const table = (rows: [string, string][]): void => {
    doc.font('Helvetica').fontSize(9.5).fillColor(INK)
    for (const [k, v] of rows) {
      const h = Math.max(doc.heightOfString(latin(k), { width: width * 0.6 }), doc.heightOfString(latin(v), { width: width * 0.38 })) + 6
      room(h)
      const y = doc.y
      doc.text(latin(k), left, y + 2, { width: width * 0.6 }).text(latin(v), left + width * 0.62, y + 2, { width: width * 0.38, align: 'right' })
      doc.moveTo(left, y + h - 1).lineTo(left + width, y + h - 1).lineWidth(0.4).strokeColor(RULE).stroke()
      doc.y = y + h
    }
  }
  doc.font('Helvetica-Bold').fontSize(13).fillColor(TEAL).text('SIGHTLINE', left).moveDown(0.6)
  doc.fontSize(17).fillColor(INK).text(latin(a.name), { width }).moveDown(0.3)
  text(c.intro)
  text(c.speed)
  table(c.overview)
  if (c.worst) {
    const w = Math.min(width, 250 / c.worst.ratio), h = w * c.worst.ratio
    room(h + 80)
    heading(c.worst.heading)
    const y = doc.y
    doc.image(c.worst.image, left, y, { width: w, height: h })
    doc.y = y + h + 6
    text(c.worst.text)
  }
  if (frames.length > 1) {
    const p = plot(frames.map((f) => f.result)), H = 130
    room(H + 70)
    heading('Speed over time, km/h')
    const y0 = doc.y, L = left + 24
    const x = (t: number): number => L + ((t - p.t0) / (p.t1 - p.t0)) * (width - 30), y = (v: number): number => y0 + 4 + (1 - v / p.top) * (H - 22)
    doc.font('Helvetica').fontSize(7).fillColor(INK)
    for (let v = 0; v <= p.top; v += 20) {
      doc.moveTo(L, y(v)).lineTo(left + width - 6, y(v)).lineWidth(0.4).strokeColor(RULE).stroke()
      doc.text(String(v), left, y(v) - 3, { width: 18, align: 'right', lineBreak: false })
    }
    for (const s of p.series) {
      doc.lineWidth(1.3).strokeColor(s.key === 'speed' ? AMBER : TEAL)
      if (s.key === 'speed') doc.dash(4, { space: 3 })
      for (const run of s.runs) { run.forEach(([t, v], i) => (i ? doc.lineTo(x(t), y(v)) : doc.moveTo(x(t), y(v)))); doc.stroke() }
      doc.undash()
    }
    doc.text(`${p.t0.toFixed(1)} s`, L, y0 + H - 12, { lineBreak: false }).text(`${p.t1.toFixed(1)} s`, left + width - 66, y0 + H - 12, { width: 60, align: 'right', lineBreak: false })
    doc.y = y0 + H
    text(CHART_NOTE)
  }
  for (const x of c.counts) { heading(x.heading); table(x.rows) }
  if (c.events.length) { heading('Events'); table(c.events) }
  heading('Assumptions used')
  table(c.assumptions)
  heading('Models used')
  table(c.models)
  heading('Limits of this report')
  text(c.limits)
  const { count } = doc.bufferedPageRange()
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i)
    doc.page.margins.bottom = 0 // otherwise the footer would start a new page
    doc.font('Helvetica').fontSize(7.5).fillColor(INK).text(`Page ${i + 1} of ${count}`, left, doc.page.height - 34, { width, align: 'right', lineBreak: false })
  }
  doc.end()
  return finished
}
