/** Optional single-key sign-in. Off unless SIGHTLINE_ACCESS_KEY is set. */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { RequestHandler } from 'express'
import { HttpError } from '../utils/errors.js'

export const COOKIE = 'sightline_session'
export const TTL_S = 12 * 3600

const sign = (key: string, expires: string): string => createHmac('sha256', key).update(expires).digest('hex')
/** Compares in constant time, whatever the lengths. */
export const same = (a: string, b: string): boolean => {
  const h = (s: string): Buffer => createHash('sha256').update(s).digest()
  return timingSafeEqual(h(a), h(b))
}

export function issue(key: string): string {
  const expires = String(Math.floor(Date.now() / 1000) + TTL_S)
  return `${expires}.${sign(key, expires)}`
}

export function valid(key: string, token: string | null): boolean {
  if (!key) return true
  const [expires = '', signature = ''] = (token ?? '').split('.')
  return same(signature, sign(key, expires)) && /^\d+$/.test(expires) && Number(expires) > Date.now() / 1000
}

export function cookie(header: string | undefined, name = COOKIE): string | null {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return v.join('=')
  }
  return null
}

export const requireSession = (key: string): RequestHandler => (req, _res, next) =>
  next(valid(key, cookie(req.headers.cookie)) ? undefined : new HttpError(401, 'Sign in to continue.'))
