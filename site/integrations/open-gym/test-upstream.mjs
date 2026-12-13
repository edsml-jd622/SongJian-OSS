// Run the vendored browser tests with fixtures from the exact original upstream tree.
// No upstream checkout files or build configuration are modified.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const { commit } = JSON.parse(readFileSync(join(root, 'upstream.json')))
const src = join(root, 'upstream/frontend')
if (!process.argv[2]) throw Error('Supply the path to a trusted openGym git repository')
const repo = resolve(process.argv[2])
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' })
if (git('rev-parse', '--verify', commit + '^{commit}').trim() !== commit) throw Error('Missing upstream commit')
const dir = mkdtempSync(join(tmpdir(), 'songjian-opengym-'))
const work = join(dir, 'frontend')
const fixtures = [
  'api/*.js', 'api/package.json', 'api/test/fixtures/*.json', 'catalogue/browse/*.md',
  'catalogue/i18n/*.json', 'frontend/android/*.java', 'frontend/android/*.kt',
  'frontend/android/*.gradle', 'frontend/android/*.xml', 'frontend/android/*.json',
  'frontend/ios/*.swift', 'frontend/ios/*.strings', 'frontend/ios/ci/*.mjs',
  'frontend/garmin/test/snapshot.json', 'frontend/index.html', 'frontend/vite.config.js',
  'frontend/public/*.js', 'frontend/scripts/sw-stamp.mjs', 'mcp/src', 'scripts/*.mjs',
  'web/Dockerfile', 'web/nginx.conf.template', 'web/05-check-base-path.sh',
]
try {
  const archive = join(dir, 'fixtures.tar')
  git('archive', '--format=tar', '--output=' + archive, commit, '--', ...fixtures)
  execFileSync('tar', ['-xf', archive, '-C', dir])
  for (const name of ['src', 'package.json', 'package-lock.json', 'vitest.config.mjs']) {
    cpSync(join(src, name), join(work, name), { recursive: true })
  }
  const deps = join(work, 'node_modules')
  symlinkSync(join(src, 'node_modules'), deps, process.platform === 'win32' ? 'junction' : 'dir')
  try {
    execFileSync(process.execPath, [join(deps, 'vitest/vitest.mjs'), 'run', '--maxWorkers=3', ...process.argv.slice(3)],
      { cwd: work, stdio: 'inherit' })
  } finally {
    unlinkSync(deps)
  }
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
}
