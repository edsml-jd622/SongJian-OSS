import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import config from './vite.config.mjs'

function adapted(file) {
  const id = '/src/' + file
  const source = readFileSync(new URL('./upstream/frontend' + id, import.meta.url), 'utf8')
  const result = config.plugins.find(p => p.name === 'songjian-adapt').transform(source, id)
  assert.ok(result && result !== source.replaceAll('\r\n', '\n'), file)
  return result
}

test('SongJian uses its own account and preserves source and attribution links', () => {
  const page = adapted('views/Settings.jsx')
  assert.match(page, /account: \(\) => <><ServerSyncSection \/>/)
  assert.doesNotMatch(page, /<(PasskeysRow|DeviceLinkRow|DeleteAccountRow)\b/)
  assert.match(page, /usePasskeys\(false\)/)
  for (const path of ['source.html', 'NOTICE.md']) {
    assert.ok(page.includes('href="/open-gym/' + path + '"'))
  }
  assert.ok(adapted('views/settings-pages.js').includes("account: { title: 'Server & sync'"))
})

test('the embedded client does not start a separate worker or watch relay', () => {
  assert.ok(adapted('main.jsx').includes("if (false && !MOBILE && 'serviceWorker' in navigator"))
  assert.doesNotMatch(adapted('App.jsx'), /startWatchRelay\(\{ useStore, useUI \}\)/)
  assert.ok(adapted('lib/api.js').includes('function beacon(path, body) { return false;'))
})
