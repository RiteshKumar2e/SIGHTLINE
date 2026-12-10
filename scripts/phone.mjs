// Starts SIGHTLINE for phones on the same network: HTTPS, all addresses, and an access key.
import { spawnSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const backend = fileURLToPath(new URL('../backend', import.meta.url))
const file = `${backend}/.env`
const saved = existsSync(file) ? /^SIGHTLINE_ACCESS_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim() : ''
const key = process.env.SIGHTLINE_ACCESS_KEY || saved || randomBytes(6).toString('hex')

// the address of a laptop changes between networks, so the certificate is made for today's
const cert = spawnSync('npm run cert --silent', { cwd: backend, stdio: 'inherit', shell: true })
if (cert.status !== 0) process.exit(1)
console.log(saved ? 'Sign in with the access key from backend/.env.' : `Access key for this run: ${key}`)
const env = { ...process.env, SIGHTLINE_HOST: '0.0.0.0', SIGHTLINE_HTTPS: 'true', SIGHTLINE_PORT: process.env.SIGHTLINE_PORT || '8443', SIGHTLINE_ACCESS_KEY: key }
const server = spawn(process.execPath, ['dist/server.js'], { cwd: backend, stdio: 'inherit', env })
server.on('exit', (code) => { process.exitCode = code ?? 0 })
process.on('SIGINT', () => {}) // the server receives it too and closes cleanly
