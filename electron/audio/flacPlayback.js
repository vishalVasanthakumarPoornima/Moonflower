// A read-only view of FLAC for Chromium's demuxer. PICTURE is optional and is
// already read separately by the library scanner; malformed pictures must not
// prevent decoding valid audio. No transcoding, temporary copy or source writes.
const fs = require('node:fs/promises')
const SCHEME = 'lokal-flac'
const MAX_METADATA = 64 * 1024 * 1024

async function readExactly(file, size, position) {
  const bytes = Buffer.alloc(size)
  const { bytesRead } = await file.read(bytes, 0, size, position)
  if (bytesRead !== size) throw Error('Truncated FLAC metadata')
  return bytes
}

async function flacView(file) {
  const stat = await file.stat()
  if (!stat.isFile()) throw Error('Not an audio file')
  const marker = await readExactly(file, 4, 0)
  // Leave non-native containers/prefixed files to Chromium as before.
  if (marker.toString('ascii') !== 'fLaC') return { size: stat.size, segments: [{ offset: 0, length: stat.size }] }
  const blocks = []
  let offset = 4, last = false
  for (let count = 0; !last; count++) {
    if (count >= 1024 || offset > MAX_METADATA) throw Error('FLAC metadata exceeds playback safety limit')
    const header = await readExactly(file, 4, offset)
    const type = header[0] & 127, length = header.readUIntBE(1, 3)
    if (count === 0 && (type !== 0 || length !== 34)) throw Error('Invalid FLAC STREAMINFO')
    if (type === 127 || (count > 0 && type === 0)) throw Error('Invalid FLAC metadata block')
    if (offset + 4 + length > stat.size || offset + 4 + length > MAX_METADATA) throw Error('Invalid FLAC metadata length')
    last = !!(header[0] & 128)
    if (type !== 6) { header[0] = type; blocks.push({ header, offset: offset + 4, length }) }
    offset += 4 + length
  }
  if (offset >= stat.size) throw Error('FLAC has no audio frames')
  blocks.at(-1).header[0] |= 128
  const segments = [{ bytes: marker, length: 4 }]
  for (const block of blocks) segments.push({ bytes: block.header, length: 4 }, { offset: block.offset, length: block.length })
  // SEEKTABLE offsets are relative to the first audio frame, not the start of
  // the file, so removing pictures does not invalidate seek points.
  segments.push({ offset, length: stat.size - offset })
  return { size: segments.reduce((size, part) => size + part.length, 0), segments }
}

function byteRange(value, size) {
  if (!value) return { start: 0, end: size - 1, partial: false }
  const match = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!match || (!match[1] && !match[2])) return null
  let start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  let end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= size) return null
  return { start, end, partial: true }
}

async function flacResponse(request, filePath) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
  const file = await fs.open(filePath, 'r')
  let closed = false
  const close = async () => {
    if (closed) return
    closed = true
    request.signal?.removeEventListener('abort', abort)
    await file.close()
  }
  const abort = () => { void close() }
  try {
    const view = await flacView(file)
    const range = byteRange(request.headers.get('range'), view.size)
    if (!range) { await close(); return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${view.size}` } }) }
    const headers = { 'Content-Type': 'audio/flac', 'Content-Length': String(range.end - range.start + 1), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }
    if (range.partial) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${view.size}`
    if (request.method === 'HEAD') { await close(); return new Response(null, { status: range.partial ? 206 : 200, headers }) }
    let cursor = range.start
    request.signal?.addEventListener('abort', abort, { once: true })
    if (request.signal?.aborted) await close()
    const stream = new ReadableStream({
      async pull(controller) {
        try {
          if (closed) throw Error('FLAC read cancelled')
          if (cursor > range.end) { await close(); controller.close(); return }
          let base = 0
          for (const part of view.segments) {
            if (cursor < base + part.length) {
              const local = cursor - base, count = Math.min(65536, part.length - local, range.end - cursor + 1)
              const bytes = part.bytes ? part.bytes.subarray(local, local + count) : await readExactly(file, count, part.offset + local)
              cursor += count
              controller.enqueue(bytes)
              return
            }
            base += part.length
          }
        } catch (error) { await close(); controller.error(error) }
      },
      cancel: close,
    })
    return new Response(stream, { status: range.partial ? 206 : 200, headers })
  } catch (error) { await close(); throw error }
}

function registerFlacScheme(protocol) {
  protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }])
}

function createFlacHandler(getDB, log = console) {
  return async request => {
    try {
      const url = new URL(request.url)
      if (url.protocol !== `${SCHEME}:` || url.host !== 'track' || url.search || url.hash) return new Response(null, { status: 400 })
      const id = decodeURIComponent(url.pathname.slice(1))
      if (!id || id.length > 256 || id.includes('/')) return new Response(null, { status: 400 })
      // Only indexed library paths; the renderer cannot request arbitrary files.
      const track = getDB().prepare('SELECT file_path FROM tracks WHERE id = ?').get(id)
      if (!track || !/\.flac$/i.test(track.file_path)) return new Response(null, { status: 404 })
      return await flacResponse(request, track.file_path)
    } catch (error) {
      log.warn('[FLAC playback]', error.message)
      return new Response('Unreadable FLAC audio or metadata', { status: 422 })
    }
  }
}

function registerFlacProtocol(protocol, getDB) { protocol.handle(SCHEME, createFlacHandler(getDB)) }
module.exports = { flacView, byteRange, flacResponse, createFlacHandler, registerFlacScheme, registerFlacProtocol }
