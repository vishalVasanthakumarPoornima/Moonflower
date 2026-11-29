// Upgrading a track to a better file ("Get it in lossless" → Soulseek).
//
// The new file takes the old one's place in the library: same track, so its
// playlists, likes, play counts, history and lyrics stay as they were. Only
// the file and what describes it (format, bitrate, duration) change; the
// title, artist, album and cover the user has are kept.
//
// Original files stay untouched at their existing paths. A later scan may index
// an original as a separate track; cleanup is always a deliberate user action.

const fs = require('fs')
const path = require('path')
const quality = require('./index')

const MAX_LENGTH_DIFFERENCE_S = 10

let mmLib = null
function musicMetadata() {
  if (mmLib === null) { try { mmLib = require('../musicMetadata') } catch { mmLib = false } }
  return mmLib || null
}

/**
 * Put `newPath` in place of track `trackId`'s file.
 * @returns {{ id, oldPath, originalPreserved, verification }} or { error }.
 * Rejected artifacts stay staged; the chosen entry and original stay intact.
 */
async function upgradeTrackFile(db, trackId, newPath, { storageDir, allowDurationMismatch = false, requireLossless = false, ffmpeg, isCurrent = () => true } = {}) {
  const track = db.prepare("SELECT * FROM tracks WHERE id = ? AND file_path NOT LIKE 'ghost://%'").get(String(trackId || ''))
  if (!track) return { error: 'The track to upgrade is no longer in the library.' }
  if (!fs.existsSync(newPath)) return { error: 'The new file is missing.' }
  if (path.resolve(track.file_path) === path.resolve(newPath)) return { id: track.id, oldPath: null, movedTo: null }

  const mm = musicMetadata()
  if (!mm) return { error: 'Could not read the new file.' }
  let meta
  try { meta = await mm.parseFile(newPath, { duration: true, skipCovers: true }) } catch { return { error: 'Could not read the new file.' } }
  const duration = Number(meta?.format?.duration) || 0
  // Another song (or a different edit) shouldn't silently replace this one.
  if (!allowDurationMismatch && duration && Number(track.duration) && Math.abs(duration - Number(track.duration)) > MAX_LENGTH_DIFFERENCE_S) {
    return { error: `The new file is ${Math.round(duration)} s long and the track ${Math.round(track.duration)} s: not the same recording, so it was added as a separate track.` }
  }

  // Verify the completed artifact before any library mutation. Never move or edit the original.
  const audio = quality.qualityFields(meta)
  if (requireLossless) {
    if (audio.lossless !== 1 || !duration || !audio.sample_rate) return { error: 'The downloaded file is not measurable lossless audio. Original kept.' }
    if (!ffmpeg) return { error: 'FFmpeg is required to decode-verify this lossless upgrade. Original kept.' }
    try {
      await new Promise((resolve, reject) => {
        const child = require('child_process').spawn(ffmpeg, ['-v','error','-xerror','-nostdin','-i',newPath,'-map','0:a:0','-f','null','-'], {stdio:'ignore'})
        const cancellation = setInterval(() => { if (!isCurrent()) child.kill('SIGKILL') }, 200)
        const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Error('verification timed out')) }, 600000)
        child.once('error', error => { clearTimeout(timer); clearInterval(cancellation); reject(error) })
        child.once('exit', code => { clearTimeout(timer); clearInterval(cancellation); code === 0 ? resolve() : reject(Error('audio decode failed')) })
      })
    } catch { return { error: 'The downloaded audio did not pass full decode verification. Original kept.' } }
  }
  if (!isCurrent()) return { error: 'Upgrade canceled. Original kept.' }
  if (db.prepare('SELECT file_path FROM tracks WHERE id=?').get(track.id)?.file_path !== track.file_path) return { error: 'Library entry changed while downloading. Original kept.' }
  let movedTo = null
  // The replacement is a new physical file. Re-probe its actual audio profile:
  // a missing verified Atmos edition must not lose JOC classification during
  // repair, nor should an ordinary E-AC-3 replacement inherit an old Atmos flag.
  const audioQuality = quality.qualityFields(meta)
  audioQuality.atmos_verified = await quality.probeAtmosFile(newPath, { codec: audioQuality.codec })

  // The new file may already have been indexed as a track of its own (e.g.
  // by a rescan): that row goes, this one takes its file.
  const stat = fs.statSync(newPath)
  const swap = db.transaction(() => {
    const other = db.prepare('SELECT id FROM tracks WHERE file_path = ? AND id <> ?').get(newPath, track.id)
    if (other) {
      for (const table of ['playlist_tracks', 'user_likes', 'play_history', 'listening_events']) {
        try { db.prepare(`UPDATE OR IGNORE ${table} SET track_id = ? WHERE track_id = ?`).run(track.id, other.id) } catch {}
        try { db.prepare(`DELETE FROM ${table} WHERE track_id = ?`).run(other.id) } catch {}
      }
      try { db.prepare('DELETE FROM artist_track_links WHERE track_id = ?').run(other.id) } catch {}
      db.prepare('DELETE FROM tracks WHERE id = ?').run(other.id)
    }
    db.prepare('UPDATE tracks SET file_path = ?, bitrate = ?, duration = COALESCE(?, duration), last_modified = ? WHERE id = ?')
      .run(newPath, meta?.format?.bitrate ? Math.round(meta.format.bitrate / 1000) : null, duration || null, stat.mtimeMs, track.id)
    quality.saveFields(db, track.id, audioQuality, { fileChanged: true })
  })
  try {
    swap()
  } catch (e) {
    // The transaction rolled back; the original file was never touched.
    return { error: `Could not update the library (${e.message}).` }
  }
  // This is the same library entry, not a new arrival: keep its original date.
  try { await require('../addedDate').stampAddedDates(db, [newPath]) } catch {}
  let identityPending = false
  try { await require('../playlists/durable').observe(db, track.id, newPath) }
  catch { identityPending = true; try { db.prepare('DELETE FROM track_file_identity WHERE track_id=?').run(track.id) } catch {} }
  return { id: track.id, oldPath: track.file_path, movedTo, originalPreserved: true, identityPending,
    verification: { codec: audio.codec, sampleRate:audio.sample_rate, bitDepth:audio.bit_depth, decoded: requireLossless, provenance:'unverified' } }
}

module.exports = { upgradeTrackFile }
