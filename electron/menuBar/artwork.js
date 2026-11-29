const fs = require('node:fs/promises')
const sharp = (...args) => require('sharp')(...args)

// The scanner normally writes WebP thumbnails, which nativeImage does not
// reliably decode on macOS. Decode off the main thread and send bounded PNGs.
async function loadArtwork(file) {
  if (!file) return null
  const handle = await fs.open(file, 'r')
  let bytes
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024 || !stat.size) return null
    bytes = Buffer.alloc(stat.size)
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0)
    if (bytesRead !== bytes.length) return null
  } finally { await handle.close() }
  const cover = await sharp(bytes, { limitInputPixels: 16 * 1024 * 1024, failOn: 'error' })
    .rotate().resize(192, 192, { fit: 'contain', background: '#00000000' }).png().timeout({ seconds: 2 }).toBuffer()
  const icon = await sharp(cover).resize(36, 36, { fit: 'contain' }).png().toBuffer()
  return { dataURL: `data:image/png;base64,${cover.toString('base64')}`, icon }
}

// Only one active decode and one latest pending request. Slow old covers must
// never overwrite a newer track or create an unbounded queue during skips.
function createArtworkLoader(load, apply) {
  let revision = 0, running = false, pending = null
  async function drain() {
    if (running) return
    running = true
    try {
      while (pending) {
        const job = pending; pending = null
        let result = null
        try { result = await load(job.file) } catch {}
        if (job.revision === revision) apply(result)
      }
    } finally { running = false }
  }
  return {
    request(file) { pending = { file, revision: ++revision }; apply(null); void drain() },
    cancel() { revision++; pending = null },
  }
}
module.exports = { loadArtwork, createArtworkLoader }
