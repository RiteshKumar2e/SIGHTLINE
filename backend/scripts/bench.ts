/**
 * Measures live monitoring on this computer: sends real road frames the way a browser does and prints what the
 * server reports. Start the server first. Usage: npm run bench -- [seconds] [width] [detail]
 */
import path from 'node:path'
import sharp from 'sharp'
import { io } from 'socket.io-client'
import { loadEnv } from '../src/config/env.js'
import type { LiveResult } from '../src/services/live-session.js'
import { samplesOf } from '../src/services/samples.js'
import type { SystemStatus } from '../src/services/system.js'
import { probe, readFrames } from '../src/services/video.js'

const seconds = Number(process.argv[2] ?? 60), width = Number(process.argv[3] ?? 854), detail = process.argv[4] ?? 'fast'
const env = loadEnv()
const sample = (await samplesOf(env)).find((s) => s.key === 'himalaya') ?? (await samplesOf(env))[0]
if (!sample) throw new Error('Run "npm run samples" first.')
const file = path.join(env.SAMPLES_DIR, sample.file)
const jpegs: Buffer[] = []
for await (const f of readFrames(file, { info: await probe(file, 900), rate: 5, end: 10, maxSide: width })) {
  for (let i = 0; i < f.data.length; i += 3) { const b = f.data[i]!; f.data[i] = f.data[i + 2]!; f.data[i + 2] = b }
  jpegs.push(await sharp(f.data, { raw: { width: f.width, height: f.height, channels: 3 } }).jpeg({ quality: 75 }).toBuffer())
}
console.log(`${jpegs.length} frames, ${width} px, about ${Math.round(jpegs.reduce((a, b) => a + b.length, 0) / jpegs.length / 1024)} kB each, detail ${detail}`)

const socket = io(process.env['URL'] ?? `http://127.0.0.1:${env.PORT}`, { transports: ['websocket'] })
const latency: number[] = [], inference: number[] = [], memory: number[] = [], cpu: number[] = []
let last: LiveResult | null = null
socket.on('live:result', (r: LiveResult) => { last = r; latency.push(r.metrics.latency_ms); inference.push(r.metrics.inference_ms) })
socket.on('live:problem', (p: unknown) => console.error('problem', p))
socket.on('system', (s: SystemStatus) => { memory.push(s.memory_mb.server); if (s.cpu_percent !== null) cpu.push(s.cpu_percent) })
socket.on('connect_error', (e) => { console.error(e.message); process.exit(1) })
const reply = (await socket.emitWithAck('live:start', { client: 'bench', source: 'device', max_hz: 30, detail })) as { ok: boolean; message?: string }
if (!reply.ok) throw new Error(reply.message)
const start = performance.now()
let flying = 0, seq = 0
await new Promise<void>((finish) => {
  const t = setInterval(() => {
    if (performance.now() - start > seconds * 1000) { clearInterval(t); finish(); return }
    if (flying >= 2) return
    flying++
    socket.emit('live:frame', { seq, captured_at: new Date().toISOString() }, jpegs[seq++ % jpegs.length], () => { flying-- })
  }, 33)
})
await socket.emitWithAck('live:stop')
const spent = (performance.now() - start) / 1000
const p = (xs: number[], q: number): number => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * q)] ?? NaN
console.log(`analysed ${latency.length} frames in ${spent.toFixed(1)} s = ${(latency.length / spent).toFixed(1)} per second`)
console.log(`inference ms: median ${p(inference, 0.5).toFixed(0)}, 95th ${p(inference, 0.95).toFixed(0)}; latency ms: median ${p(latency, 0.5)}, 95th ${p(latency, 0.95)}`)
console.log(`first fifth vs last fifth, inference ms: ${p(inference.slice(0, inference.length / 5), 0.5).toFixed(0)} vs ${p(inference.slice(-inference.length / 5), 0.5).toFixed(0)}`)
console.log(`server memory MB: first ${memory[0]}, peak ${Math.max(...memory)}, last ${memory.at(-1)}; processor median ${p(cpu, 0.5)} %`)
console.log('last timings', (last as LiveResult | null)?.frame.timings_ms, (last as LiveResult | null)?.metrics)
socket.close()
