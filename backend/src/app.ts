/** Builds the application. Nothing here waits for models: the API answers while they load. */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Server as HttpServer } from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import path from 'node:path'
import express from 'express'
import { ROOT, type Env } from './config/env.js'
import { openTurso, type SqlClient } from './database/client.js'
import { Store } from './database/store.js'
import type { Engine } from './inference/engine.js'
import { errorHandler } from './middleware/errors.js'
import { guard, headers } from './middleware/security.js'
import { createRoutes } from './routes/index.js'
import { Context } from './services/context.js'
import { JobManager } from './services/jobs.js'
import { SpeedSensor } from './services/live-session.js'
import { defaultThreads } from './inference/networks.js'
import { SystemMonitor } from './services/system.js'
import { log } from './utils/log.js'
import { createSockets } from './websocket/index.js'
import { LiveHub } from './websocket/live.js'

export interface App { http: HttpServer; ctx: Context; connected: Promise<void>; close(): Promise<void> }

/** A random name for this installation, so that servers sharing one database do not touch each other's sessions. */
function instanceOf(dir: string): string {
  const file = path.join(dir, 'instance-id')
  if (existsSync(file)) return readFileSync(file, 'utf8').trim()
  mkdirSync(dir, { recursive: true })
  const id = randomUUID()
  writeFileSync(file, id)
  return id
}

export function createApp(env: Env, engine: Engine, tls: { key: string; cert: string } | null = null, database: () => Promise<SqlClient> = () => openTurso(env)): App {
  const store = new Store(database, instanceOf(env.DATA_DIR))
  const jobs = new JobManager(env, store, engine)
  const ctx = new Context(env, store, engine, jobs, new SpeedSensor())
  const hub = new LiveHub(ctx)
  const system = new SystemMonitor(engine, () => hub.active, env.THREADS || defaultThreads(), () => store.status())
  store.on('connected', () => {
    void ctx.syncSettings().catch((e: unknown) => log.error('settings could not be read', e))
    void store.registerModels().catch((e: unknown) => log.error('models could not be registered', e))
  })
  const connected = store.connect()
  void jobs.sweep().catch((e: unknown) => log.error('cleanup failed', e))

  const app = express()
  app.disable('x-powered-by')
  app.use(headers, guard(env))
  app.use('/api', createRoutes(ctx, system))
  const dist = path.join(ROOT, 'frontend', 'dist')
  if (existsSync(path.join(dist, 'index.html'))) { // the built interface, served from the same origin
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }))
    // the page and its service worker must never be stale
    app.use(express.static(dist, { index: false, setHeaders: (res) => { res.setHeader('Cache-Control', 'no-cache') } }))
    app.get('/{*path}', (_req, res) => { res.set('Cache-Control', 'no-cache').sendFile(path.join(dist, 'index.html')) })
  }
  app.use(errorHandler(env.MAX_UPLOAD_MB))

  const http = tls ? (createSecureServer(tls, app) as unknown as HttpServer) : createServer(app)
  const io = createSockets(http, ctx, hub, system)
  return {
    http, ctx, connected,
    close: async () => {
      await hub.close()
      await jobs.close()
      await io.close() // also closes the HTTP server
      await engine.close()
      store.close()
    },
  }
}
