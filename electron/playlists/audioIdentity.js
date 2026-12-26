// Encoded audio payload identity, independent of common tag containers.
// No decoding, transcoding, subprocesses or writes. Unsupported containers
// return null and retain whole-file/filesystem/recording-ID evidence.
const fs = require('node:fs')
const crypto = require('node:crypto')
const path = require('node:path')
async function audioIdentity(file) {
  const ext = path.extname(file).toLowerCase()
  if (!['.flac', '.mp3', '.wav', '.m4a'].includes(ext)) return null
  const handle = await fs.promises.open(file, 'r')
  try {
    const size = (await handle.stat()).size
    const read = async (offset, length) => {
      const buffer = Buffer.alloc(length)
      const { bytesRead } = await handle.read(buffer, 0, length, offset)
      if (bytesRead !== length) throw Error('Truncated audio identity header')
      return buffer
    }
    let start = 0, end = size, format = Buffer.alloc(0)
    if (ext === '.flac') {
      if (size < 8 || (await read(0, 4)).toString() !== 'fLaC') return null
      start = 4
      let complete = false
      for (let count = 0; count < 1024 && start < 64 * 1024 * 1024; count++) {
        const header = await read(start, 4)
        start += 4 + header.readUIntBE(1, 3)
        if (start > size) return null
        if (header[0] & 128) { complete = true; break }
      }
      if (!complete) return null
    } else if (ext === '.mp3') {
      if (size < 10) return null
      const header = await read(0, 10)
      if (header.toString('ascii', 0, 3) === 'ID3') {
        if (header.subarray(6, 10).some(value => value & 128)) return null
        start = 10 + header[6] * 2097152 + header[7] * 16384 + header[8] * 128 + header[9] + (header[3] === 4 && (header[5] & 16) ? 10 : 0)
      }
      if (size >= 128 && (await read(size - 128, 3)).toString() === 'TAG') end -= 128
      if (start + 2 > end) return null
      const frame = await read(start, 2)
      if (frame[0] !== 255 || (frame[1] & 224) !== 224) return null
    } else if (ext === '.m4a') {
      let found = false
      for (let offset = 0; offset < size;) {
        const head = await read(offset, 8)
        let length = head.readUInt32BE(), header = 8
        if (length === 1) {
          length = Number((await read(offset + 8, 8)).readBigUInt64BE())
          header = 16
        }
        if (length < header || offset + length > size) return null
        if (head.toString('ascii', 4) === 'mdat') {
          if (found) return null
          found = true
          start = offset + header
          end = offset + length
        }
        offset += length
      }
      if (!found) return null
    } else {
      if (size < 12) return null
      const header = await read(0, 12)
      if (header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WAVE') return null
      start = 12
      let found = false
      for (let count = 0; count < 1024 && start + 8 <= size; count++) {
        const chunk = await read(start, 8), length = chunk.readUInt32LE(4)
        start += 8
        if (start + length > size) return null
        if (chunk.toString('ascii', 0, 4) === 'fmt ') { if (length > 1024) return null; format = await read(start, length) }
        if (chunk.toString('ascii', 0, 4) === 'data') { end = start + length; found = true; break }
        start += length + (length % 2)
      }
      if (!found || !format.length) return null
    }
    if (start >= end) return null
    const hash = crypto.createHash('sha256').update(ext).update(format)
    for await (const chunk of fs.createReadStream(file, { start, end: end - 1 })) hash.update(chunk)
    return hash.digest('hex')
  } catch { return null } finally { await handle.close() }
}
module.exports = { audioIdentity }
