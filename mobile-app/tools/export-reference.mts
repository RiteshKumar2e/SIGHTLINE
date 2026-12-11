/**
 * Records what the SIGHTLINE backend says about its reference pictures with the networks this app uses, so that the Kotlin port can be
 * compared with it. Reads the backend, writes only to .local/reference. Run from this folder's parent:
 *
 *   node ../backend/node_modules/tsx/dist/cli.mjs tools/export-reference.mts
 */
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_SETTINGS } from '../../backend/src/config/settings.js'
import { freeSize } from '../../backend/src/inference/onnx-edit.js'
import { ModelStore } from '../../backend/src/inference/networks.js'
import { MODELS } from '../../backend/src/inference/registry.js'
import { Analyzer, perceptionFrom } from '../../backend/src/services/analyzer.js'
import { loadCv } from '../../backend/src/vision/cv.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..'), out = path.resolve(here, '../.local/reference')
const sharp = createRequire(path.join(root, 'backend/package.json'))('sharp')
const pictures = path.join(root, 'data/cache/golden'), models = path.join(root, 'backend/models')
const hash = (b: Buffer): string => createHash('sha256').update(b).digest('hex')

// The networks in the app must be what the published files turn into, and the published files must be genuine.
for (const m of MODELS.filter((x) => x.derive)) {
  const source = readFileSync(path.join(models, m.source.file))
  const derived = hash(freeSize(source, 'images', m.derive!)), shipped = hash(readFileSync(path.resolve(here, '../app/src/main/assets/networks', m.file)))
  console.log(m.file, 'published file genuine:', hash(source) === m.source.sha256, 'derivation reproduced:', derived === shipped, shipped)
}

mkdirSync(out, { recursive: true })
await loadCv()
const see = perceptionFrom(new ModelStore(models, 2))
const frames = JSON.parse(readFileSync(path.join(pictures, 'frames.json'), 'utf8')) as { sample: string; settings: object; image: string; t: number; index: number }[]
const rows: object[] = []
let an: Analyzer | null = null, sample = ''
for (const f of frames) {
  const { data, info } = await sharp(path.join(pictures, f.image)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 3) { const r = data[i]; data[i] = data[i + 2]; data[i + 2] = r }
  if (!an || sample !== f.sample) {
    an = new Analyzer(see, { ...DEFAULT_SETTINGS, ...f.settings, detail: 'fast' }, info.width, info.height)
    sample = f.sample
  }
  const result = await an.frame({ data, width: info.width, height: info.height }, f.t, { value_kmh: 60, provenance: 'simulated' }, f.index)
  rows.push({ sample: f.sample, settings: f.settings, image: f.image, t: f.t, index: f.index, result: { ...result, overlay: null } })
  copyFileSync(path.join(pictures, f.image), path.join(out, f.image))
}
writeFileSync(path.join(out, 'frames.json'), JSON.stringify(rows))
console.log(rows.length, 'frames written to', out)
process.exit(0)
