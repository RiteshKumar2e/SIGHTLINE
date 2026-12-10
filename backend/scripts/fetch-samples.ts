/** Downloads the sample recordings from Wikimedia Commons and cuts them with the bundled FFmpeg. Safe to run again. */
import { execFileSync } from 'node:child_process'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import ffmpeg from 'ffmpeg-static'
import { loadEnv } from '../src/config/env.js'
import type { Sample } from '../src/services/samples.js'

const AGENT = { 'User-Agent': 'generic-research-client/1.0' }
const dir = loadEnv().SAMPLES_DIR

const CLIPS: (Omit<Sample, 'source_url'> & { page: string; cut: [number, number] })[] = [
  {
    key: 'himalaya', file: 'himalaya_bend.mp4', page: 'Himalaya_curve_road.webm', cut: [3.5, 21], title: 'Mountain bend, Uttarakhand',
    description: 'Indian hill road with short views, filmed by hand from inside a vehicle. The camera moves and is uncalibrated, so many frames should be refused.',
    attribution: 'Shyamal, Wikimedia Commons', license: 'CC0', simulated_speed_kmh: 40, rate_hz: 3, settings: { camera_height_m: 1.5, hfov_deg: 62, horizon_frac: 0.42, posted_limit_kmh: 40 },
  },
  {
    key: 'fog-night', file: 'fog_night.mp4', page: 'On_the_Road-_Foggy_Ljubljana.webm', cut: [128, 45], title: 'Night fog, dashcam',
    description: 'Slovenian city outskirts at night in fog. Shows the headlight assumption and the refusal rules at work.',
    attribution: 'Renato Lozinšek, Wikimedia Commons', license: 'CC BY 3.0', simulated_speed_kmh: 50, rate_hz: 2, settings: { camera_height_m: 1.3, hfov_deg: 75, light_mode: 'night' },
  },
]

const sizeOf = (f: string): Promise<number> => stat(f).then((s) => s.size, () => 0)

async function addressOf(page: string): Promise<string> {
  const q = new URLSearchParams({ action: 'query', titles: `File:${page}`, prop: 'imageinfo', iiprop: 'url', format: 'json' })
  const r = await fetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers: AGENT })
  const d = (await r.json()) as { query: { pages: Record<string, { imageinfo: { url: string }[] }> } }
  return Object.values(d.query.pages)[0]!.imageinfo[0]!.url.split('?')[0]!
}

/** Fetches the whole original, resuming after dropped connections. */
async function download(page: string): Promise<string> {
  const raw = path.join(dir, 'originals', page), part = `${raw}.part`
  if (existsSync(raw)) return raw
  await mkdir(path.dirname(raw), { recursive: true })
  const url = await addressOf(page)
  for (let attempt = 0, total = Infinity; attempt < 40; attempt++) {
    const have = await sizeOf(part)
    if (have >= total) { await rename(part, raw); return raw }
    try {
      const r = await fetch(url, { headers: { ...AGENT, Range: `bytes=${have}-` } })
      if (!r.ok || !r.body) throw new Error(`status ${r.status}`)
      const resumed = r.status === 206
      total = Number(resumed ? r.headers.get('content-range')?.split('/')[1] : r.headers.get('content-length'))
      await pipeline(Readable.fromWeb(r.body as ReadableStream), createWriteStream(part, { flags: resumed ? 'a' : 'w' }))
    } catch (e) {
      console.log(`${page}: ${(e as Error).message}, trying again`)
      await new Promise((ok) => setTimeout(ok, Math.min(2 ** attempt, 30) * 1000))
    }
  }
  throw new Error(`${page}: could not be downloaded`)
}

try {
  await mkdir(dir, { recursive: true })
  const list = path.join(dir, 'samples.json')
  const others = existsSync(list) ? (JSON.parse(await readFile(list, 'utf8')) as Sample[]).filter((s) => !CLIPS.some((c) => c.key === s.key)) : []
  const items: Sample[] = [...others]
  for (const { page, cut: [start, length], ...c } of CLIPS) {
    const target = path.join(dir, c.file)
    if ((await sizeOf(target)) < 50_000) {
      console.log(`${c.file}: preparing`)
      execFileSync(ffmpeg as unknown as string, ['-v', 'error', '-y', '-ss', String(start), '-i', await download(page), '-t', String(length), '-an', '-vf', 'scale=1280:-2', '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', target])
      if ((await sizeOf(target)) < 50_000) { await rm(target, { force: true }); throw new Error(`${c.file}: no video was produced`) }
    }
    items.push({ ...c, source_url: `https://commons.wikimedia.org/wiki/File:${page}` })
  }
  await writeFile(list, JSON.stringify(items, null, 1))
  console.log(`Installed: ${items.map((i) => i.key).join(', ')}`)
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
}
