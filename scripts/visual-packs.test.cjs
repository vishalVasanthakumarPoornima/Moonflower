const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {test} = require('node:test')
const {createStore, parseCatalog, parsePack} = require('../electron/visualPacks/store.cjs')
const catalog = require('../visual-packs/catalog.json')
const fixture = require('../visual-packs/moonlit-glass-1.json')
const id = fixture.id
const body = Buffer.from(JSON.stringify(fixture))
const details = ({version = 1, ...rest} = {}) => {
  const bytes = Buffer.from(JSON.stringify({...fixture, version, ...rest}))
  return {bytes, record: {...catalog.packs[0], version, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex')}}
}
const response = input => new Response(input, {status: 200})

async function setUp(t, fetcher) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moonflower-pack-'))
  t.after(() => fs.rm(root, {recursive: true, force: true}))
  return {root, store: createStore({root, fetcher})}
}

test('Visual packs accept exactly the bounded declarative schema', () => {
  assert.deepEqual(parsePack(fixture), fixture)
  for (const value of [
    {...fixture, id: '../different-app'}, {...fixture, colors: {...fixture.colors, file: 'readme'}},
    {...fixture, drift: Infinity}, {...fixture, shader: 'void main(){}'},
    {...fixture, scene: 'file:///tmp/local.js'}, {...fixture, version: -1},
    {...fixture, colors: {...fixture.colors, sky: 'url(https://example.com)'}},
  ]) assert.throws(() => parsePack(value), /unsupported/)
  assert.equal(parseCatalog({schema: 1, packs: [{...catalog.packs[0], release: 'http://127.0.0.1'}]}).length, 0)
  assert.throws(() => parseCatalog({schema: 1, packs: Array(25).fill(catalog.packs[0])}), /invalid/)
})

test('Pack downloads accept the release CDN, validate exact checksums, and reopen offline', async t => {
  const {bytes, record} = details()
  const {root, store} = await setUp(t, async url => {
    if (url.startsWith('https://raw.githubusercontent.com/')) return response(JSON.stringify({schema: 1, packs: [record]}))
    if (url.startsWith('https://github.com/')) {
      return new Response(null, {status: 302, headers: {location: 'https://release-assets.githubusercontent.com/object/1'}})
    }
    assert.equal(url, 'https://release-assets.githubusercontent.com/object/1')
    return response(bytes)
  })
  await store.refresh()
  assert.equal((await store.install(id)).installed.length, 1)
  const offline = createStore({root, fetcher: () => { throw Error('Network used while reading an installed pack') }})
  assert.deepEqual(await offline.read(id), fixture)
  assert.equal((await offline.remove(id)).installed.length, 0)
  assert.equal(await offline.read(id), null)
})

test('Interrupted and invalid updates preserve the installed version', async t => {
  let {bytes, record} = details()
  let deliver = async () => response(bytes)
  const {root, store} = await setUp(t, async (url, {signal}) => {
    if (url.startsWith('https://raw.githubusercontent.com/')) return response(JSON.stringify({schema: 1, packs: [record]}))
    return deliver(signal)
  })
  await store.refresh()
  await store.install(id)
  ;({bytes, record} = details({version: 2}))
  await store.refresh()
  deliver = async () => response(body)
  await assert.rejects(store.install(id), /checksum/)
  assert.equal((await store.read(id)).version, 1)
  deliver = async () => new Response(null, {status: 302, headers: {location: 'https://example.com/object'}})
  await assert.rejects(store.install(id), /release host/)
  deliver = async () => response(Buffer.alloc(17 * 1024))
  await assert.rejects(store.install(id), /size limit/)
  deliver = signal => new Promise((resolve, reject) => {
    if (signal.aborted) reject(signal.reason)
    else signal.addEventListener('abort', () => reject(signal.reason), {once: true})
  })
  const pending = store.install(id)
  store.cancel(id)
  await assert.rejects(pending, {name:'AbortError'})
  assert.equal((await store.read(id)).version, 1)
  deliver = async () => response(bytes)
  const progress = []
  assert.equal((await store.install(id,(received,total)=>progress.push([received,total]))).installed[0].version, 2)
  assert.deepEqual(progress.at(-1),[bytes.length,bytes.length])
  assert.deepEqual(await fs.readdir(root), [id + '.json'])
})

test('The distributed pack fixture matches the shipped catalog size and SHA-256', async () => {
  const bytes = await fs.readFile(path.join(__dirname, '../visual-packs/moonlit-glass-1.json'))
  assert.equal(bytes.length, catalog.packs[0].size)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), catalog.packs[0].sha256)
})
