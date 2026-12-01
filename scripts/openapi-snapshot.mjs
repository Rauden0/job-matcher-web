import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import path from 'node:path'

// Reads the API from ../job-matcher with its own .venv (JOB_MATCHER_DIR to point elsewhere); only builds the app.
const root = path.resolve(process.env.JOB_MATCHER_DIR ?? '../job-matcher')
const python = path.join(root, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')
const code = [
  'import json',
  'from jobmatcher.api.main import create_app',
  'print(json.dumps(create_app().openapi(), indent=1, sort_keys=True))',
].join('\n')

const result = spawnSync(python, ['-c', code], {
  cwd: root,
  encoding: 'utf8',
  env: { ...process.env, PYTHONPATH: 'src', PYTHONDONTWRITEBYTECODE: '1', AUTH_INSECURE_DEV: 'true' },
})
if (result.status !== 0) {
  process.stderr.write(result.error ? `${result.error.message}\n` : result.stderr)
  process.exit(1)
}
const out = path.resolve(import.meta.dirname, '../src/api/openapi.json')
writeFileSync(out, result.stdout)
process.stdout.write(`wrote ${path.relative(process.cwd(), out)} from ${root}\n`)
