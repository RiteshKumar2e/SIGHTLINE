import { copyFile, mkdir, readFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import type { RequestHandler } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { DatabaseError, now } from '../database/store.js'
import { parse } from '../middleware/validate.js'
import type { Context } from '../services/context.js'
import { newId } from '../services/jobs.js'
import { samplesOf } from '../services/samples.js'
import { ALLOWED, probe, SpeedLog } from '../services/video.js'
import { HttpError } from '../utils/errors.js'

const MB = 1 << 20
const FrameForm = z.object({ speed_kmh: z.union([z.literal('').transform(() => null), z.coerce.number().min(0).max(200)]).nullable().default(null) })
const Reading = z.object({ speed_kmh: z.number().min(0).max(300).nullable(), accuracy_m: z.number().min(0).nullable().default(null) })

export function mediaController(ctx: Context): Record<'receive' | 'upload' | 'samples' | 'useSample' | 'receiveFrame' | 'frame' | 'sensor', RequestHandler> {
  const { env, jobs } = ctx
  const register = async (id: string, file: string, name: string, speedLog: string | null, source: string): Promise<object> => {
    const info = await probe(file, env.MAX_VIDEO_SECONDS)
    if (speedLog !== null) new SpeedLog(speedLog) // validates
    await ctx.store.addVideo({ id, name, info, speed_log: speedLog, source, created: now() })
    return { id, name, info, has_speed_log: speedLog !== null, source }
  }
  const needsStore: RequestHandler = (_req, _res, next) => {
    const s = ctx.store.status()
    next(s.state === 'connected' ? undefined : new DatabaseError(s.message ?? 'The database is still connecting. Try again in a moment.'))
  }
  // the client's file name never reaches the file system
  const storage = multer.diskStorage({
    destination: (_req, _file, done) => { mkdir(jobs.videoFolder, { recursive: true }).then(() => done(null, jobs.videoFolder), (e: Error) => done(e, '')) },
    filename: (_req, _file, done) => done(null, `${newId()}.part`),
  })
  const video = multer({
    storage, limits: { fileSize: env.MAX_UPLOAD_MB * MB, files: 2, fields: 4 },
    fileFilter: (_req, f, done) => {
      if (f.fieldname === 'file' && !ALLOWED.includes(path.extname(f.originalname).toLowerCase())) {
        return done(new HttpError(415, `Unsupported format. Use ${ALLOWED.map((a) => a.slice(1).toUpperCase()).join(', ')}.`))
      }
      done(null, true)
    },
  }).fields([{ name: 'file', maxCount: 1 }, { name: 'speed_log', maxCount: 1 }])
  return {
    receive: (req, res, next) => {
      if (Number(req.headers['content-length'] ?? 0) > (env.MAX_UPLOAD_MB + 5) * MB) return next(new HttpError(413, `The file is larger than ${env.MAX_UPLOAD_MB} MB.`))
      needsStore(req, res, (e?: unknown) => (e ? next(e) : video(req, res, next))) // before the file is sent, not after
    },
    upload: async (req, res) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined
      const f = files?.['file']?.[0], logFile = files?.['speed_log']?.[0]
      let kept = ''
      try {
        if (!f) throw new HttpError(422, 'Choose a video file.')
        if (logFile && logFile.size > 2 * MB) throw new HttpError(413, 'The speed log is larger than 2 MB.')
        const id = path.parse(f.path).name
        kept = path.join(jobs.videoFolder, id + path.extname(f.originalname).toLowerCase())
        await rename(f.path, kept)
        const name = path.basename(Buffer.from(f.originalname, 'latin1').toString('utf8')).replace(/[^\p{L}\p{N}_ .()-]/gu, '_').slice(0, 120)
        res.status(201).json(await register(id, kept, name, logFile ? await readFile(logFile.path, 'utf8') : null, 'upload'))
      } catch (e) {
        if (kept) await rm(kept, { force: true })
        throw e
      } finally {
        for (const x of [f, logFile]) if (x) await rm(x.path, { force: true })
      }
    },
    samples: async (_req, res) => { res.json(await samplesOf(env)) },
    useSample: async (req, res, next) => {
      const s = (await samplesOf(env)).find((x) => x.key === req.params['key'])
      if (!s) throw new HttpError(404, 'That sample is not installed. Run "npm run samples" in the backend folder.')
      if (!ctx.store.connected) return needsStore(req, res, next)
      const id = newId(), file = path.join(jobs.videoFolder, id + path.extname(s.file))
      await mkdir(jobs.videoFolder, { recursive: true })
      await copyFile(path.join(env.SAMPLES_DIR, s.file), file)
      const speeds = s.speed_log ? await readFile(path.join(env.SAMPLES_DIR, s.speed_log), 'utf8') : null
      res.status(201).json({ ...(await register(id, file, s.title, speeds, 'sample')), suggested: s.settings ?? {} })
    },
    receiveFrame: multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * MB, files: 1 } }).single('file'),
    frame: async (req, res) => {
      if (!req.file) throw new HttpError(422, 'Choose an image.')
      const { speed_kmh } = parse(FrameForm, req.body ?? {})
      const stream = newId()
      try {
        const { result } = await ctx.engine.analyse({
          stream, settings: ctx.settings(), source: { kind: 'encoded', data: req.file.buffer }, time: 0, index: 0, speed: { value_kmh: speed_kmh, provenance: speed_kmh === null ? 'unavailable' : 'simulated' },
        }, 'batch')
        res.json(result)
      } finally { ctx.engine.endStream(stream) }
    },
    /** For a GPS logger or an OBD reader. A reading is used for three seconds, then it expires. */
    sensor: (req, res) => { const r = parse(Reading, req.body); ctx.sensor.put(r.speed_kmh, r.accuracy_m); res.status(204).end() },
  }
}
