/** Socket.IO server: live monitoring, analysis progress and system status. */
import type { Server as HttpServer } from 'node:http'
import { Server } from 'socket.io'
import { cookie, valid } from '../middleware/auth.js'
import { hostAllowed, originAllowed } from '../middleware/security.js'
import type { Context } from '../services/context.js'
import type { SystemMonitor } from '../services/system.js'
import { attachProgress, type LiveHub, type LiveServer } from './live.js'

export function createSockets(http: HttpServer, ctx: Context, hub: LiveHub, system: SystemMonitor): LiveServer {
  const allowed = (h: { origin?: string | undefined; host?: string | undefined }): boolean => hostAllowed(h.host, ctx.env) && originAllowed(h.origin, h.host, ctx.env)
  const io: LiveServer = new Server(http, {
    serveClient: false, maxHttpBufferSize: 4.2e6, pingInterval: 5000, pingTimeout: 8000, // a dropped phone is noticed within seconds
    cors: { origin: ctx.env.ALLOWED_ORIGINS, credentials: true }, allowRequest: (req, ok) => ok(null, allowed(req.headers)),
  })
  // sockets are exempt from the browser's same-origin rule, so the session is checked here too
  io.use((s, next) => next(valid(ctx.env.ACCESS_KEY, cookie(s.handshake.headers.cookie)) ? undefined : new Error('signed-out')))
  io.on('connection', (s) => {
    hub.attach(s)
    attachProgress(ctx, s)
    s.emit('system', system.read())
  })
  const timer = setInterval(() => { if (io.engine.clientsCount) io.emit('system', system.read()) }, 2000)
  http.on('close', () => clearInterval(timer))
  return io
}
