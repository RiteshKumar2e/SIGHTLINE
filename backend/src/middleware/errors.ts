/** Turns failures into { detail } with a fitting status. */
import type { ErrorRequestHandler } from 'express'
import multer from 'multer'
import { ImageError } from '../inference/processor.js'
import { ModelError } from '../inference/networks.js'
import { VideoError } from '../services/video.js'
import { DatabaseError } from '../database/store.js'
import { HttpError } from '../utils/errors.js'
import { log } from '../utils/log.js'

export const errorHandler = (maxUploadMb: number): ErrorRequestHandler => (e: unknown, req, res, next) => {
  if (res.headersSent) return next(e)
  if ((e as { code?: unknown }).code === 'ECONNABORTED') return void res.destroy() // the browser left before the answer was ready
  const [status, detail] = ((): [number, string] => {
    if (e instanceof HttpError) return [e.status, e.message]
    if (e instanceof VideoError || e instanceof ImageError) return [422, e.message]
    if (e instanceof ModelError || e instanceof DatabaseError) return [503, e.message]
    if (e instanceof multer.MulterError) return e.code === 'LIMIT_FILE_SIZE' ? [413, `The file is larger than ${maxUploadMb} MB.`] : [422, 'The upload was not understood.']
    const s = (e as { status?: unknown }).status // body parser errors
    if (typeof s === 'number' && s >= 400 && s < 500) return [s === 400 ? 422 : s, s === 413 ? 'The request is too large.' : 'The request could not be read.']
    const id = String(res.getHeader('X-Request-Id') ?? '')
    log.error('request failed', e, { method: req.method, path: req.path, request: id })
    return [500, `Internal error. The server log has the details under ${id}.`]
  })()
  res.status(status).json({ detail })
}
