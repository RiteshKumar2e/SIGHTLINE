// Runs the backend and the Vite dev server together. Ctrl+C stops both.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const run = (folder) => spawn('npm run dev', { cwd: fileURLToPath(new URL(`../${folder}`, import.meta.url)), stdio: 'inherit', shell: true })
const both = [run('backend'), run('frontend')]
for (const p of both) p.on('exit', (code) => { for (const q of both) q.kill(); process.exitCode = code ?? 0 })
