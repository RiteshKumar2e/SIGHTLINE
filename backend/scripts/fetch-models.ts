/** Downloads the networks, checks them and derives the live copies. Safe to run again. */
import { loadEnv } from '../src/config/env.js'
import { fetchModel, MODELS } from '../src/inference/registry.js'

const withDepth = process.argv.includes('--depth')
const { MODEL_DIR } = loadEnv()
try {
  for (const m of MODELS) if (m.required || withDepth) await fetchModel(m.key, MODEL_DIR, console.log)
  console.log(withDepth ? 'All models are ready.' : 'The required models are ready. Add -- --depth for the optional depth cross-check.')
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
}
