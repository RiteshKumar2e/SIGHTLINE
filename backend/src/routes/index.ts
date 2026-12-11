/** REST endpoints. Everything except session and health needs a session when an access key is set. */
import { json, Router } from 'express'
import { analysesController } from '../controllers/analyses.js'
import { mediaController } from '../controllers/media.js'
import { safetyController } from '../controllers/safety.js'
import { sessionController } from '../controllers/session.js'
import { requireSession } from '../middleware/auth.js'
import { limit, requestId } from '../middleware/limits.js'
import type { Context } from '../services/context.js'
import type { SystemMonitor } from '../services/system.js'
import { HttpError } from '../utils/errors.js'

export function createRoutes(ctx: Context, system: SystemMonitor): Router {
  const r = Router()
  const session = sessionController(ctx), safety = safetyController(ctx), media = mediaController(ctx), analyses = analysesController(ctx)
  r.use(requestId, limit(1200, 60_000), (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  r.use(json({ limit: '1mb' }))
  r.get('/session', session.state)
  r.post('/session', limit(10, 60_000), session.signIn)
  r.delete('/session', session.signOut)
  r.get('/health', (_req, res) => { const s = system.read(); res.json({ status: 'ok', inference: s.backend, message: s.message, database: s.database.state }) })

  r.use(requireSession(ctx.env.ACCESS_KEY))
  r.get('/system', (_req, res) => { res.json(system.read()) })
  r.get('/models', (_req, res) => { res.json({ models: ctx.engine.state().models, device: 'CPU' }) })
  r.route('/settings').get(safety.settings).put(safety.saveSettings)
  r.post('/safe-speed', safety.safeSpeed)
  r.post('/risk', safety.risk)
  r.post('/videos', limit(20, 600_000), media.receive, media.upload)
  r.get('/samples', media.samples)
  r.post('/samples/:key', media.useSample)
  r.post('/frame', limit(60, 60_000), media.receiveFrame, media.frame)
  r.post('/sensor/speed', media.sensor)
  r.route('/analyses').get(analyses.list).post(analyses.start)
  r.route('/analyses/:id').get(analyses.one).delete(analyses.remove)
  r.post('/analyses/:id/cancel', analyses.cancel)
  r.post('/analyses/:id/pause', analyses.pause)
  r.post('/analyses/:id/resume', analyses.resume)
  r.get('/analyses/:id/events', analyses.events)
  r.get('/analyses/:id/frames', analyses.frames)
  r.get('/analyses/:id/frames/:seq/image', analyses.image)
  r.get('/analyses/:id/report.:format', analyses.report)
  r.use(() => { throw new HttpError(404, 'Not found.') })
  return r
}
