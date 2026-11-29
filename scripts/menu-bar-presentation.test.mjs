import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { createProgressClock } = require('../electron/menuBar/progress')
const { loadArtwork, createArtworkLoader } = require('../electron/menuBar/artwork')
const sharp = require('sharp')
const playing = { trackToken: 'a', progress: 2, duration: 12, isPlaying: true, advancing: true, sampledAt: 1000, playbackRate: 1 }
test('presentation interpolates between reports, respects rate, freezes buffering and bounds stale extrapolation', () => {
  const c = createProgressClock()
  c.update(playing, 1000)
  assert.equal(c.position(1125), 2.125)
  assert.equal(c.position(9000), 3)
  c.update({ ...playing, playbackRate: 2 }, 1000)
  assert.equal(c.position(1250), 2.5)
  for (const change of [{ isPlaying: false }, { isBuffering: true }, { advancing: false }]) {
    c.update({ ...playing, ...change }, 1000); assert.equal(c.position(1250), 2)
  }
  c.update({ ...playing, progress: 11.9 }, 1000); assert.equal(c.position(2000), 12)
})
test('seek feedback survives an old snapshot, reconciles the acknowledgement, and resets on track change', () => {
  const c = createProgressClock()
  c.update(playing, 1000); c.seek(7, 1100)
  c.update({ ...playing, sampledAt: 1050 }, 1200)
  assert.equal(c.position(1200), 7.1)
  c.update({ ...playing, sampledAt: 1250, progress: 7.2 }, 1250)
  assert.equal(c.position(1300), 7.25)
  c.seek(9, 1350)
  c.update({ ...playing, trackToken: 'b', progress: 0, sampledAt: 1400 }, 1400)
  assert.equal(c.position(1400), 0)
})
test('rejected seeks eventually return to the authoritative position', () => {
  const c = createProgressClock(); c.update({ ...playing, isPlaying: false }, 1000); c.seek(7, 1100)
  assert.equal(c.position(1200), 7)
  assert.equal(c.position(2400), 2)
})
test('WebP, PNG and JPEG covers decode into bounded PNGs without modifying source files', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lokal-menu-art-')); t.after(() => fs.rm(dir, { recursive: true, force: true }))
  for (const format of ['webp', 'png', 'jpeg']) {
    const bytes = await sharp({ create: { width: 300, height: 150, channels: 3, background: '#fa8050' } }).toFormat(format).toBuffer()
    const file = path.join(dir, `cover.${format}`); await fs.writeFile(file, bytes)
    const result = await loadArtwork(file)
    const decoded = await sharp(Buffer.from(result.dataURL.split(',')[1], 'base64')).metadata()
    assert.equal(decoded.width, 192); assert.equal(decoded.height, 192); assert.equal(decoded.format, 'png')
    assert.equal((await sharp(result.icon).metadata()).width, 36)
    assert.deepEqual(await fs.readFile(file), bytes)
  }
  const bad = path.join(dir, 'bad.webp'); await fs.writeFile(bad, 'invalid')
  await assert.rejects(loadArtwork(bad))
  const large = path.join(dir, 'large'); const handle = await fs.open(large, 'w'); await handle.truncate(9 * 1024 * 1024); await handle.close()
  assert.equal(await loadArtwork(large), null)
})
test('rapid artwork changes coalesce and a slow old cover cannot overwrite the latest track', async () => {
  const pending = [], applied = [], calls = []
  const loader = createArtworkLoader(file => { calls.push(file); return new Promise(resolve => pending.push(resolve)) }, cover => applied.push(cover))
  loader.request('a'); loader.request('b'); loader.request('c')
  pending.shift()('old-a'); await new Promise(r => setImmediate(r))
  assert.deepEqual(calls, ['a', 'c'])
  assert.ok(!applied.includes('old-a'))
  pending.shift()('new-c'); await new Promise(r => setImmediate(r))
  assert.equal(applied.at(-1), 'new-c')
  loader.request('d'); loader.cancel(); pending.shift()('old-d'); await new Promise(r => setImmediate(r))
  assert.ok(!applied.includes('old-d'))
})
