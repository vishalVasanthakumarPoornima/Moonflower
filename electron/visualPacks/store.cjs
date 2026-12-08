'use strict'

const fs = require('node:fs/promises')
const {O_RDONLY, O_NOFOLLOW = 0} = require('node:fs').constants
const path = require('node:path')
const {createHash, randomUUID} = require('node:crypto')
const bundled = require('../../visual-packs/catalog.json')

const MAX_PACK = 16 * 1024
const MAX_PACKS = 24
const MAX_CATALOG = 32 * 1024
const ENGINE = 1
const REPO = 'vishalVasanthakumarPoornima/Moonflower'
const CATALOG = `https://raw.githubusercontent.com/${REPO}/main/visual-packs/catalog.json`
const safeId = v => typeof v === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(v)
const version = v => Number.isSafeInteger(v) && v > 0 && v <= 99999
const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const knownScene = v => ['garden', 'passage', 'tide'].includes(v)
const bounded = v => typeof v === 'number' && Number.isFinite(v) && v >= .15 && v <= 1
const keysAre = (value, allowed) => value && !Array.isArray(value) && typeof value === 'object' &&
  Object.keys(value).length === allowed.length && Object.keys(value).every(key => allowed.includes(key))

function parsePack(value) {
  if (!keysAre(value, ['schema', 'id', 'version', 'scene', 'colors', 'density', 'drift']) ||
      value.schema !== ENGINE || !safeId(value.id) || !version(value.version) ||
      !knownScene(value.scene) || !keysAre(value.colors, ['sky', 'rim', 'wire']) ||
      !Object.values(value.colors).every(hex) || !bounded(value.density) || !bounded(value.drift)) {
    throw new Error('The visual pack uses an unsupported format.')
  }
  return value
}

function parseCatalog(value) {
  if (!keysAre(value, ['schema', 'packs']) || value.schema !== 1 || !Array.isArray(value.packs) ||
      value.packs.length > MAX_PACKS) throw new Error('The visual pack catalog is invalid.')
  const seen = new Set()
  return value.packs.filter(record => {
    const ok = keysAre(record, ['id', 'version', 'name', 'description', 'engine', 'scene', 'colors', 'size', 'sha256', 'release']) &&
      safeId(record.id) && !seen.has(record.id) && version(record.version) &&
      typeof record.name === 'string' && record.name.length > 0 && record.name.length <= 80 &&
      typeof record.description === 'string' && record.description.length <= 220 &&
      version(record.engine) && knownScene(record.scene) &&
      Array.isArray(record.colors) && record.colors.length === 3 && record.colors.every(hex) &&
      Number.isSafeInteger(record.size) && record.size > 0 && record.size <= MAX_PACK &&
      typeof record.sha256 === 'string' && /^[a-f0-9]{64}$/.test(record.sha256) &&
      typeof record.release === 'string' && /^v\d{1,4}\.\d{1,4}\.\d{1,4}(?:-beta\.\d{1,4})?$/.test(record.release)
    if (ok) seen.add(record.id)
    return ok
  })
}

async function download(url, cap, fetcher, signal, redirect, progress) {
  for (let step = 0; step < 4; step++) {
    const response = await fetcher(url, {redirect: 'manual', signal, credentials: 'omit', headers: {accept: 'application/json'}})
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location || !redirect) throw Error('The download source returned an unexpected redirect.')
      const target = new URL(location, url)
      if (target.protocol !== 'https:' || target.hostname !== 'release-assets.githubusercontent.com' ||
          target.username || target.password || target.port) throw Error('The download redirected outside the release host.')
      url = target.href
      continue
    }
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > cap) {
      await response.body?.cancel()
      throw Error('The visual pack download is unavailable or exceeds its size limit.')
    }
    const reader = response.body.getReader()
    const chunks = []
    let size = 0
    try {
      while (true) {
        const {done, value} = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > cap) throw Error('The visual pack download exceeds its size limit.')
        chunks.push(value)
        progress?.(size, cap)
      }
    } finally {
      await reader.cancel().catch(() => {})
      reader.releaseLock()
    }
    return Buffer.concat(chunks, size)
  }
  throw Error('The download redirected too many times.')
}

function createStore({root, fetcher = fetch}) {
  let catalog = parseCatalog(bundled)
  const running = new Map()
  let catalogRefresh = 0
  const filename = id => path.join(root, id + '.json')
  const ready = fs.mkdir(root, {recursive: true, mode: 0o700}).then(async () => {
    const entries = await fs.readdir(root)
    await Promise.all(entries.filter(name => /^\.pack-[a-f0-9-]{36}\.tmp$/.test(name)).map(name =>
      fs.unlink(path.join(root, name)).catch(() => {})))
  })
  void ready.catch(() => {})
  async function read(id) {
    if (!safeId(id)) return null
    try {
      await ready
      const file = await fs.open(filename(id), O_RDONLY | O_NOFOLLOW)
      try {
        const stat = await file.stat()
        if (!stat.isFile() || stat.size > MAX_PACK) return null
        const bytes = Buffer.alloc(MAX_PACK + 1)
        const {bytesRead} = await file.read(bytes)
        if (bytesRead > MAX_PACK) return null
        const pack = parsePack(JSON.parse(bytes.subarray(0, bytesRead).toString()))
        return pack.id === id ? pack : null
      } finally { await file.close() }
    } catch { return null }
  }
  async function list() {
    await ready
    const files = await fs.readdir(root)
    const installed = await Promise.all(files.filter(file => file.endsWith('.json')).slice(0, MAX_PACKS).map(file => read(file.slice(0, -5))))
    return {
      available: catalog.map(pack => ({...pack, compatible: pack.engine === ENGINE})),
      installed: installed.filter(Boolean),
    }
  }
  async function refresh() {
    const request = ++catalogRefresh
    const bytes = await download(CATALOG, MAX_CATALOG, fetcher, AbortSignal.timeout(6000), false)
    const remote = parseCatalog(JSON.parse(bytes.toString()))
    const merged = new Map(parseCatalog(bundled).map(record => [record.id, record]))
    for (const item of remote) {
      if (!merged.has(item.id) || item.version >= merged.get(item.id).version) merged.set(item.id, item)
    }
    if (request === catalogRefresh) catalog = [...merged.values()].slice(0, MAX_PACKS)
    return list()
  }
  async function install(id, progress) {
    if (!safeId(id) || running.has(id)) throw Error('The visual pack is already being changed.')
    const record = catalog.find(pack => pack.id === id)
    if (!record || record.engine !== ENGINE) throw Error('This visual pack is incompatible with this Moonflower version.')
    const controller = new AbortController()
    running.set(id, controller)
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
    const tmp = path.join(root, '.pack-' + randomUUID() + '.tmp')
    try {
      const present = await list()
      const prior = present.installed.find(pack => pack.id === id)
      if (!prior && present.installed.length + running.size - 1 >= MAX_PACKS) throw Error('Remove a visual pack to make room for another one.')
      if (prior && prior.version > record.version) throw Error('A newer version is already installed.')
      const url = `https://github.com/${REPO}/releases/download/${record.release}/${id}-${record.version}.json`
      const bytes = await download(url, record.size, fetcher, signal, true, progress)
      if (bytes.length !== record.size || createHash('sha256').update(bytes).digest('hex') !== record.sha256) {
        throw Error('The download did not match the published checksum.')
      }
      const pack = parsePack(JSON.parse(bytes.toString()))
      if (pack.id !== id || pack.version !== record.version || pack.scene !== record.scene) throw Error('The pack identity does not match the catalog.')
      await fs.writeFile(tmp, bytes, {flag: 'wx', mode: 0o600, flush: true})
      signal.throwIfAborted()
      await fs.rename(tmp, filename(id))
      return list()
    } finally {
      running.delete(id)
      await fs.unlink(tmp).catch(() => {})
    }
  }
  async function remove(id) {
    if (!safeId(id) || running.has(id)) throw Error('Finish or cancel the download before removing this pack.')
    await ready
    await fs.unlink(filename(id)).catch(error => { if (error.code !== 'ENOENT') throw error })
    return list()
  }
  function cancel(id) { running.get(id)?.abort() }
  function dispose() { for (const controller of running.values()) controller.abort() }
  return {list, refresh, install, remove, read, cancel, dispose}
}
module.exports = {createStore, parsePack, parseCatalog}
