import { existsSync } from 'node:fs'
import path from 'node:path'
import type { RequestHandler } from 'express'
import { z } from 'zod'
import { EngineSettingsSchema } from '../config/settings.js'
import { ACTIVE, type AnalysisRow } from '../database/store.js'
import { parse } from '../middleware/validate.js'
import type { Context } from '../services/context.js'
import { frameFile } from '../services/jobs.js'
import { toCsv, toHtml, toPdf } from '../services/report.js'
import { HttpError } from '../utils/errors.js'

const Request = z.object({
  video_id: z.string().regex(/^[0-9a-f]{32}$/),
  rate_hz: z.number().min(0.2).max(15).default(2),
  start_s: z.number().min(0).default(0),
  end_s: z.number().gt(0).nullable().default(null),
  speed_source: z.enum(['none', 'simulated', 'log']).default('none'),
  simulated_speed_kmh: z.number().min(0).max(200).nullable().default(null),
  settings: EngineSettingsSchema.optional(),
}).refine((r) => r.speed_source !== 'simulated' || r.simulated_speed_kmh !== null, 'Enter a speed to use simulation mode')
  .refine((r) => r.end_s === null || r.end_s > r.start_s, 'The end time must be after the start time')
const Page = z.object({ limit: z.coerce.number().int().min(1).max(200).catch(50), after: z.coerce.number().int().catch(-1) })

type Action = 'start' | 'list' | 'one' | 'cancel' | 'pause' | 'resume' | 'remove' | 'frames' | 'image' | 'report'

export function analysesController(ctx: Context): Record<Action, RequestHandler> {
  const { store, jobs } = ctx
  const find = (id: unknown): AnalysisRow => {
    const a = typeof id === 'string' && /^[0-9a-f]{32}$/.test(id) ? store.analysis(id) : null
    if (!a) throw new HttpError(404, 'Analysis not found.')
    return a
  }
  const hold = (on: boolean): RequestHandler => (req, res) => {
    const a = find(req.params['id']), want = on ? 'running' : 'paused'
    if (a.status !== want || a.request.live) throw new HttpError(409, `Only a ${want} analysis can be ${on ? 'paused' : 'resumed'}.`)
    jobs.pause(a.id, on)
    res.json({ status: on ? 'paused' : 'running' })
  }
  return {
    start: async (req, res) => {
      const { settings, ...b } = parse(Request, req.body)
      const v = store.video(b.video_id)
      if (!v || !(await jobs.videoPath(v.id))) throw new HttpError(404, 'Video not found. It may have passed its retention period.')
      if (b.speed_source === 'log' && !v.speed_log) throw new HttpError(422, 'This video has no speed log. Choose simulation mode or no speed.')
      if (b.start_s >= v.info.duration_s) throw new HttpError(422, 'The start time is after the end of the video.')
      res.status(202).json({ id: jobs.submit({ ...b, settings: settings ?? ctx.settings() }, v) })
    },
    list: (req, res) => { res.json(store.analyses(parse(Page, req.query).limit)) },
    one: (req, res) => { res.json(find(req.params['id'])) },
    cancel: (req, res) => {
      const a = find(req.params['id'])
      if (!ACTIVE.includes(a.status)) throw new HttpError(409, 'This analysis has already finished.')
      if (a.request.live) throw new HttpError(409, 'Stop this session on the Live monitoring page.')
      jobs.cancel(a.id)
      res.json({ status: 'cancelling' })
    },
    pause: hold(true),
    resume: hold(false),
    remove: async (req, res) => {
      const a = find(req.params['id'])
      if (ACTIVE.includes(a.status)) throw new HttpError(409, 'Cancel the analysis before deleting it.')
      await jobs.remove(a.id)
      res.status(204).end()
    },
    frames: (req, res) => { res.json(store.frames(find(req.params['id']).id, parse(Page, req.query).after).map((f) => ({ seq: f.seq, ...f.result }))) },
    image: (req, res, next) => {
      const a = find(req.params['id']), seq = Number(req.params['seq'])
      const file = path.join(jobs.folder(a.id), frameFile(seq))
      if (!Number.isInteger(seq) || seq < 0 || !existsSync(file)) throw new HttpError(404, 'Frame not found.')
      res.sendFile(file, { headers: { 'Cache-Control': 'private, max-age=86400' } }, (e) => { if (e && !res.headersSent) next(e) })
    },
    report: async (req, res) => {
      const a = find(req.params['id']), format = String(req.params['format'])
      if (!['pdf', 'html', 'csv', 'json'].includes(format)) throw new HttpError(404, 'Choose pdf, html, csv or json.')
      if (ACTIVE.includes(a.status)) throw new HttpError(409, 'The analysis is still running.')
      const rows = store.frames(a.id), folder = jobs.folder(a.id)
      res.attachment(`sightline-${a.id.slice(0, 8)}.${format}`)
      if (format === 'json') res.json({ analysis: a, frames: rows })
      else if (format === 'csv') res.type('text/csv').send(toCsv(rows))
      else if (format === 'html') res.type('text/html').send(toHtml(a, rows, folder))
      else res.type('application/pdf').send(await toPdf(a, rows, folder))
    },
  }
}
