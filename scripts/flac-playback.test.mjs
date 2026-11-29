import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
const { flacResponse, byteRange, createFlacHandler } = createRequire(import.meta.url)('../electron/audio/flacPlayback.js')
const block = (type, data, last = false) => { const h = Buffer.alloc(4); h[0] = type | (last ? 128 : 0); h.writeUIntBE(data.length, 1, 3); return Buffer.concat([h, data]) }
const frames = Buffer.from([255, 248, 192, 10, 22, 33])
const info = Buffer.alloc(34, 2)
const raw = picture => Buffer.concat([Buffer.from('fLaC'), block(0, info, !picture), ...(picture ? [block(6, Buffer.from('invalid picture'), true)] : []), frames])
async function fixture(t, bytes) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lokal-flac-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'test.flac'); await fs.writeFile(file, bytes); return file
}
const req = (headers = {}, method = 'GET') => new Request('lokal-flac://track/test', { headers, method })
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

test('decoder view removes only pictures, preserving STREAMINFO and audio bytes; source unchanged', async t => {
  const file = await fixture(t, raw(true)), before = hash(await fs.readFile(file))
  const response = await flacResponse(req(), file)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), raw(false))
  assert.equal(hash(await fs.readFile(file)), before)
})
test('normal FLAC passes byte for byte', async t => {
  const file = await fixture(t, raw(false))
  assert.deepEqual(Buffer.from(await (await flacResponse(req(), file)).arrayBuffer()), raw(false))
})
test('logical byte ranges cross stripped metadata and frames correctly', async t => {
  const file = await fixture(t, raw(true)), expected = raw(false)
  for (const [start, end] of [[0, 4], [5, 43], [40, 47]]) {
    const res = await flacResponse(req({ range: `bytes=${start}-${end}` }), file)
    assert.equal(res.status, 206)
    assert.equal(res.headers.get('content-range'), `bytes ${start}-${end}/${expected.length}`)
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), expected.subarray(start, end + 1))
  }
  const suffix = await flacResponse(req({ range: 'bytes=-6' }), file)
  assert.deepEqual(Buffer.from(await suffix.arrayBuffer()), frames)
})
test('HEAD, invalid ranges, methods and cancellation are handled', async t => {
  const file = await fixture(t, raw(true))
  const head = await flacResponse(req({}, 'HEAD'), file)
  assert.equal(head.headers.get('content-length'), String(raw(false).length))
  assert.equal(head.body, null)
  assert.equal((await flacResponse(req({ range: 'bytes=9999-' }), file)).status, 416)
  assert.equal((await flacResponse(req({}, 'POST'), file)).status, 405)
  await (await flacResponse(req(), file)).body.cancel()
  assert.equal(byteRange('bytes=-0', 100), null)
  assert.equal(byteRange('bytes=1-3,5-6', 100), null)
})
test('retained tags and seek tables survive pictures in the middle and at the end', async t => {
  const tags = Buffer.from('comments'), seek = Buffer.alloc(18)
  const original = Buffer.concat([Buffer.from('fLaC'), block(0, info), block(6, Buffer.from('bad')), block(3, seek), block(4, tags), block(6, Buffer.from('bad'), true), frames])
  const expected = Buffer.concat([Buffer.from('fLaC'), block(0, info), block(3, seek), block(4, tags, true), frames])
  const file = await fixture(t, original)
  assert.deepEqual(Buffer.from(await (await flacResponse(req(), file)).arrayBuffer()), expected)
})
test('truncated metadata and invalid STREAMINFO fail with useful diagnostics', async t => {
  for (const bytes of [raw(true).subarray(0, 15), Buffer.concat([Buffer.from('fLaC'), block(0, Buffer.alloc(2), true), frames])]) {
    const file = await fixture(t, bytes)
    await assert.rejects(flacResponse(req(), file), /FLAC/)
  }
})
test('protocol resolves only indexed FLAC IDs and reports unreadable files', async t => {
  const file = await fixture(t, Buffer.from('bad')), warnings = []
  const handler = createFlacHandler(() => ({ prepare: () => ({ get: id => id === 'test' ? { file_path: file } : null }) }), { warn: (...v) => warnings.push(v) })
  assert.equal((await handler(req())).status, 422)
  assert.equal(warnings.length, 1)
  assert.equal((await handler(new Request('lokal-flac://track/missing'))).status, 404)
  assert.equal((await handler(new Request('lokal-flac://track/test%2Fetc'))).status, 400)
  assert.equal((await handler(new Request('lokal-flac://else/test'))).status, 400)
})
