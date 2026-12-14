import assert from 'node:assert/strict'
import { test } from 'node:test'
import retryModule from '../electron/integrationRetry.js'

test('recovery backs off, caps the interval, and does not survive an explicit stop', async t => {
  const timers = []
  t.mock.method(globalThis, 'setTimeout', (work, delay) => {
    const timer = { work, delay }
    timers.push(timer)
    return timer
  })
  t.mock.method(globalThis, 'clearTimeout', timer => { if (timer) timer.cancelled = true })
  let available = false
  const retry = retryModule.createIntegrationRetry(() => !available, { initial: 10, maximum: 40 })
  await retry.run()
  for (const delay of [10, 20, 40, 40]) {
    assert.equal(timers.at(-1).delay, delay)
    await timers.at(-1).work()
  }
  available = true
  const count = timers.length
  await timers.at(-1).work()
  assert.equal(timers.length, count)
  available = false
  await retry.run()
  assert.equal(timers.at(-1).delay, 10)
  retry.stop()
  assert.equal(timers.at(-1).cancelled, true)
})

test('Last.fm and ListenBrainz recover queued submissions from a reopened profile', async t => {
  const { createRequire } = await import('node:module')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const require = createRequire(import.meta.url)
  const Database = require('better-sqlite3')
  const lastfm = require('../electron/lastfmScrobbler')
  const lb = require('../electron/listenbrainz')
  const dir = mkdtempSync(join(tmpdir(), 'moonflower-queued-integrations-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'queue.db')
  let db = new Database(file)
  db.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)')
  const save = db.prepare('INSERT INTO settings VALUES (?, ?)')
  for (const [key, value] of Object.entries({
    lastfm_api_key: 'api', lastfm_api_secret: 'fixture-secret', lastfm_session_key: 'fixture-session', lastfm_scrobbling: '1',
    listenbrainz_token: 'fixture-token', listenbrainz_username: 'fixture-account', listenbrainz_enabled: '1',
  })) save.run(key, value)
  const actualTimeout = globalThis.setTimeout
  t.mock.method(globalThis, 'setTimeout', (work, delay) => delay === 15000 ? { unref() {} } : actualTimeout(work, delay))
  let online = false
  let revoked = false
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, body: options.body })
    if (!online) throw new Error('fixture offline')
    if (revoked) return new Response(url.includes('listenbrainz') ? '{}' : '{"error":9}', { status: url.includes('listenbrainz') ? 401 : 400 })
    return new Response('{}')
  })
  const timestamp = Math.floor(Date.now() / 1000)
  assert.equal((await lastfm.scrobble(db, { artist: 'Artist', track: 'Song', timestamp })).queued, true)
  assert.equal((await lb.submitListen(db, { artist: 'Artist', title: 'Song' }, timestamp)).queued, true)
  await lastfm.resumeQueue(db)
  await lb.resumeQueue(db)
  assert.equal(lastfm.connectionState(), 'unavailable')
  assert.equal(lb.status(db).state, 'unavailable')
  db.close()
  db = new Database(file)
  t.after(() => db.close())
  online = true
  await lastfm.resumeQueue(db)
  await lb.resumeQueue(db)
  assert.equal(lastfm.queuedCount(db), 0)
  assert.equal(lb.status(db).queued, 0)
  assert.ok(requests.some(request => request.body.includes('listen_type":"import')))
  revoked = true
  assert.match((await lastfm.updateNowPlaying(db, { artist: 'Artist', track: 'Song' })).error, /expired/)
  assert.equal((await lb.submitListen(db, { artist: 'Artist', title: 'Song' }, timestamp)).permanent, true)
  assert.equal(lastfm.connectionState(), 'reauthorize')
  assert.equal(lb.status(db).state, 'reauthorize')
  assert.equal(lastfm.settingsOf(db).sessionKey, 'fixture-session')
  assert.equal(lb.settingsOf(db).token, 'fixture-token')
  lb.disconnect(db)
  db.prepare("UPDATE settings SET value = '' WHERE key = 'lastfm_session_key'").run()
  const count = requests.length
  await lastfm.resumeQueue(db)
  await lb.resumeQueue(db)
  assert.equal(requests.length, count)
})
