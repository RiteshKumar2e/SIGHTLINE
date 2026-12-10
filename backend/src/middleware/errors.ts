/** Turns failures into { detail } with a fitting status. */
import type { ErrorRequestHandler } from 'express'
import multer from 'multer'
import { ImageError } from '../inference/processor.js'
import { ModelError } from '../inference/networks.js'
import { VideoError } from '../services/video.js'
import { HttpError } from '../utils/errors.js'
import { log } from '../utils/log.js'

export const errorHandler = (maxUploadMb: number): ErrorRequestHandler => (e: unknown, req, res, next) => {
  if (res.headersSent) return next(e)
  if ((e as { code?: unknown }).code === 'ECONNABORTED') return void res.destroy() // the browser left before the answer was ready
  const [status, detail] = ((): [number, string] => {
    if (e instanceof HttpError) return [e.status, e.message]
    if (e instanceof VideoError || e instanceof ImageError) return [422, e.message]
    if (e instanceof ModelError) return [503, e.message]
    if (e instanceof multer.MulterError) return e.code === 'LIMIT_FILE_SIZE' ? [413, `The file is larger than ${maxUploadMb} MB.`] : [422, 'The upload was not understood.']
    const s = (e as { status?: unknown }).status // body parser errors
    if (typeof s === 'number' && s >= 400 && s < 500) return [s === 400 ? 422 : s, s === 413 ? 'The request is too large.' : 'The request could not be read.']
    log.error(`${req.method} ${req.path} failed`, e)
    return [500, 'Internal error. See the server log.']
  })()
  res.status(status).json({ detail })
}
