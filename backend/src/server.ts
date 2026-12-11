/** Entry point. */
import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createApp } from './app.js'
import { loadEnv, type Env } from './config/env.js'
import { WorkerEngine } from './inference/engine.js'
import { log, logAsJson } from './utils/log.js'

function tlsFor(env: Env): { key: string; cert: string } | null {
  if (!env.HTTPS) return null
  try {
    return { key: readFileSync(path.join(env.CERT_DIR, 'server.key'), 'utf8'), cert: readFileSync(path.join(env.CERT_DIR, 'server.crt'), 'utf8') }
  } catch { throw new Error('HTTPS is on but there is no certificate. Run "npm run cert" in the backend folder.') }
}

/** The private network addresses of this computer. */
const addresses = (): string[] => Object.values(os.networkInterfaces()).flatMap((l) => l ?? []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address)

try {
  const env = loadEnv()
  logAsJson(env.LOG === 'json')
  const local = ['127.0.0.1', 'localhost', '::1'].includes(env.HOST)
  if (!local && !env.ACCESS_KEY) throw new Error('Other devices can reach this address, so set SIGHTLINE_ACCESS_KEY in backend/.env first.')
  const app = createApp(env, new WorkerEngine({ modelDir: env.MODEL_DIR, threads: env.THREADS, preload: ['road_fast', 'objects_fast'] }), tlsFor(env))
  app.http.on('error', (e: NodeJS.ErrnoException) => {
    log.error(e.code === 'EADDRINUSE' ? `Port ${env.PORT} is already in use. Close the other program or set SIGHTLINE_PORT.` : 'The server could not start.', e.code === 'EADDRINUSE' ? '' : e)
    process.exit(1)
  })
  app.http.listen(env.PORT, env.HOST, () => {
    const scheme = env.HTTPS ? 'https' : 'http'
    log.info(`SIGHTLINE is at ${scheme}://localhost:${env.PORT}. Models are loading.`)
    if (!local) for (const a of addresses()) log.info(`From another device: ${scheme}://${a}:${env.PORT}`)
  })
  let stopping = false
  const stop = (): void => {
    if (stopping) return
    stopping = true
    log.info('Stopping.')
    setTimeout(() => process.exit(1), 10_000).unref()
    app.close().then(() => process.exit(0), () => process.exit(1))
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  process.on('SIGHUP', stop)
} catch (e) {
  log.error((e as Error).message)
  process.exit(1)
}
