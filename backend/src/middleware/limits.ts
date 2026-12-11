/** Request numbers for the log, and a limit on how often one address may ask. */
import { randomBytes } from 'node:crypto'
import type { RequestHandler } from 'express'
import { HttpError } from '../utils/errors.js'

export const requestId: RequestHandler = (_req, res, next) => { res.set('X-Request-Id', randomBytes(6).toString('hex')); next() }

/** At most `max` requests per address in each window. Counts are kept in memory and forgotten with the window. */
export function limit(max: number, windowMs: number): RequestHandler {
  let seen = new Map<string, number>(), ends = 0
  return (req, res, next) => {
    const t = Date.now()
    if (t >= ends) { seen = new Map(); ends = t + windowMs }
    const who = req.socket.remoteAddress ?? '', n = (seen.get(who) ?? 0) + 1
    seen.set(who, n)
    if (n <= max) return next()
    res.set('Retry-After', String(Math.ceil((ends - t) / 1000)))
    next(new HttpError(429, 'Too many requests. Wait a moment and try again.'))
  }
}
