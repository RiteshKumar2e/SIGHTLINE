import type { RequestHandler } from 'express'
import { z } from 'zod'
import { cookie, COOKIE, issue, same, TTL_S, valid } from '../middleware/auth.js'
import { parse } from '../middleware/validate.js'
import type { Context } from '../services/context.js'
import { HttpError } from '../utils/errors.js'

const Login = z.object({ key: z.string().max(200) })

export function sessionController(ctx: Context): Record<'state' | 'signIn' | 'signOut', RequestHandler> {
  const key = ctx.env.ACCESS_KEY
  return {
    state: (req, res) => { res.json({ required: key !== '', signed_in: valid(key, cookie(req.headers.cookie)) }) },
    signIn: async (req, res) => {
      const body = parse(Login, req.body)
      if (!key || !same(body.key, key)) {
        await new Promise((ok) => setTimeout(ok, 500)) // slows guessing
        throw new HttpError(401, 'That access key is not correct.')
      }
      res.cookie(COOKIE, issue(key), { maxAge: TTL_S * 1000, httpOnly: true, sameSite: 'strict', secure: req.secure }).json({ signed_in: true })
    },
    signOut: (_req, res) => { res.clearCookie(COOKIE).json({ signed_in: false }) },
  }
}
