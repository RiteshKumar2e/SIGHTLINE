/** Origin, host and header protection. */
import { isIP } from 'node:net'
import os from 'node:os'
import type { RequestHandler } from 'express'
import type { Env } from '../config/env.js'
import { HttpError } from '../utils/errors.js'

const hostName = (host: string): string => host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase()

/** Only names that can mean this computer are served, which stops a foreign domain from being pointed at it. */
export function hostAllowed(host: string | undefined, env: Env): boolean {
  const h = hostName(host ?? '')
  return h === 'localhost' || isIP(h) !== 0 || h === os.hostname().toLowerCase() || h === `${os.hostname().toLowerCase()}.local` ||
    env.ALLOWED_ORIGINS.some((o) => URL.canParse(o) && new URL(o).hostname === h)
}

/** Browsers always send an Origin with cross-site writes and sockets. Other clients send none. */
export function originAllowed(origin: string | undefined, host: string | undefined, env: Env): boolean {
  if (!origin) return true
  return env.ALLOWED_ORIGINS.includes(origin) || (URL.canParse(origin) && new URL(origin).host === host)
}

export const guard = (env: Env): RequestHandler => (req, _res, next) => {
  if (!hostAllowed(req.headers.host, env)) return next(new HttpError(403, 'This address is not allowed. Add it to SIGHTLINE_ALLOWED_ORIGINS.'))
  if (!originAllowed(req.headers.origin, req.headers.host, env)) return next(new HttpError(403, 'Requests from this site are not allowed.'))
  next()
}

const POLICY = [
  "default-src 'self'", "img-src 'self' data: blob:", "media-src 'self' blob:", "style-src 'self' 'unsafe-inline'", "connect-src 'self' ws: wss:",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

export const headers: RequestHandler = (req, res, next) => {
  const hdrs: Record<string, string> = {
    'Content-Security-Policy': POLICY, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()', 'Cross-Origin-Opener-Policy': 'same-origin',
  }
  // a browser applies this to every port of a host, so on localhost it would block the plain HTTP development servers
  if ((req.secure || req.headers['x-forwarded-proto'] === 'https') && !['localhost', '127.0.0.1'].includes(req.hostname)) {
    hdrs['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
  }
  res.set(hdrs)
  next()
}
