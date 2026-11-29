// Read-only file evidence, collected at scan time, never during UI actions.
const fs = require('node:fs')
const crypto = require('node:crypto')
const { audioIdentity } = require('./audioIdentity')
function install(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS track_file_identity (
    track_id TEXT PRIMARY KEY, original_path TEXT NOT NULL, node_key TEXT,
    sha256 TEXT, size INTEGER, mtime REAL, birth REAL
  );
  CREATE INDEX IF NOT EXISTS identity_node ON track_file_identity(node_key);
  CREATE INDEX IF NOT EXISTS identity_hash ON track_file_identity(sha256);`)
  if (!db.prepare('PRAGMA table_info(track_file_identity)').all().some(column => column.name === 'audio_hash')) db.exec('ALTER TABLE track_file_identity ADD COLUMN audio_hash TEXT')
  db.exec('CREATE INDEX IF NOT EXISTS identity_audio ON track_file_identity(audio_hash)')
}
function fileChanged(db, trackId, stat) {
  const old = db.prepare('SELECT * FROM track_file_identity WHERE track_id=?').get(trackId)
  if (!old) return false
  const node = stat.ino && stat.birthtimeMs > 0 ? `${stat.dev}:${stat.ino}:${stat.birthtimeMs}` : null
  return old.size !== stat.size || old.mtime !== stat.mtimeMs || (old.node_key && node !== old.node_key)
}
async function observe(db, trackId, filePath) {
  const before = await fs.promises.stat(filePath)
  const old = db.prepare('SELECT * FROM track_file_identity WHERE track_id=?').get(trackId)
  const node = before.ino && before.birthtimeMs > 0 ? `${before.dev}:${before.ino}:${before.birthtimeMs}` : null
  if (old && old.sha256 && old.original_path === filePath && old.node_key === node && old.size === before.size && old.mtime === before.mtimeMs && old.audio_hash !== null) return
  const hash = crypto.createHash('sha256')
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk)
  const audioHash = await audioIdentity(filePath)
  const after = await fs.promises.stat(filePath)
  if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ino !== after.ino) throw Error('File changed while collecting identity')
  db.prepare('INSERT OR REPLACE INTO track_file_identity (track_id,original_path,node_key,sha256,size,mtime,birth,audio_hash) VALUES (?,?,?,?,?,?,?,?)').run(trackId, filePath, node, hash.digest('hex'), before.size, before.mtimeMs, before.birthtimeMs, audioHash || '')
}
async function prepareReplacement(db, filePath, metadata) {
  const old = db.prepare('SELECT * FROM tracks WHERE file_path=?').get(filePath)
  if (!old) return
  const evidence = db.prepare('SELECT * FROM track_file_identity WHERE track_id=?').get(old.id)
  if (!evidence) return
  const stat = await fs.promises.stat(filePath)
  const node = stat.ino && stat.birthtimeMs > 0 ? `${stat.dev}:${stat.ino}:${stat.birthtimeMs}` : null
  if (node && node === evidence.node_key) return
  if (evidence.audio_hash && evidence.audio_hash === await audioIdentity(filePath)) return
  // Same pathname plus agreeing recording metadata is explicit replacement
  // evidence. A different pathname never gets this metadata-only allowance.
  const norm = value => String(value || '').trim().toLocaleLowerCase()
  if (norm(old.title) && norm(old.artist) && norm(old.title) === norm(metadata.title) &&
      norm(old.artist) === norm(metadata.artist) && old.duration > 0 && metadata.duration > 0 &&
      Math.abs(old.duration - metadata.duration) < 1) return
  const hash = crypto.createHash('sha256')
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk)
  if (evidence.sha256 === hash.digest('hex')) return
  // An unrelated replacement must not inherit manually chosen membership.
  preserve(db, old)
}
function preservesCuratedTrack(db, trackId) {
  const current = db.prepare('SELECT i.*, t.isrc, t.duration FROM track_file_identity i JOIN tracks t ON t.id=i.track_id WHERE i.track_id=?').get(trackId)
  if (!current) return false
  return !!db.prepare(`SELECT 1 FROM track_file_identity i JOIN playlist_tracks p ON p.track_id=i.track_id
    JOIN tracks t ON t.id=i.track_id WHERE i.track_id<>? AND
    ((? IS NOT NULL AND i.node_key=?) OR i.sha256=? OR (? IS NOT NULL AND i.audio_hash=?) OR
    (? IS NOT NULL AND t.isrc=? AND t.duration>0 AND ABS(t.duration-?)<1)) LIMIT 1`).get(
    trackId, current.node_key, current.node_key, current.sha256, current.audio_hash || null, current.audio_hash || null, current.isrc, current.isrc, current.duration || 0)
}
function preserve(db, old) {
  if (!db.prepare('SELECT 1 FROM playlist_tracks WHERE track_id=? LIMIT 1').get(old.id)) return false
  if (!String(old.file_path || '').startsWith('ghost://')) db.prepare('INSERT OR IGNORE INTO track_file_identity(track_id,original_path) VALUES (?,?)').run(old.id, old.file_path)
  // Keep the track row and every occurrence; ghost paths are already excluded
  // from ordinary library results and use the existing local relink interface.
  db.prepare('UPDATE tracks SET file_path=? WHERE id=?').run(`ghost://missing/${encodeURIComponent(old.id)}`, old.id)
  return true
}
function candidate(db, old, exists = fs.existsSync) {
  const evidence = db.prepare('SELECT * FROM track_file_identity WHERE track_id=?').get(old.id)
  if (!evidence) return null // Legacy entries need a baseline scan before moving.
  const rows = db.prepare(`SELECT t.*, i.node_key, i.sha256, i.audio_hash FROM track_file_identity i JOIN tracks t ON t.id=i.track_id
    WHERE t.id<>? AND t.file_path NOT LIKE 'ghost://%' AND
    ((? IS NOT NULL AND i.node_key=?) OR (? IS NOT NULL AND i.sha256=?) OR (? IS NOT NULL AND i.audio_hash=?) OR
    (? IS NOT NULL AND t.isrc=? AND ABS(t.duration-?)<1))`).all(old.id,
    evidence.node_key, evidence.node_key, evidence.sha256, evidence.sha256, evidence.audio_hash || null, evidence.audio_hash || null, old.isrc || null, old.isrc || null, old.duration || 0)
    .filter(row => exists(row.file_path))
  // A unique strong match wins; ISRC recovery additionally needs known durations.
  const strong = rows.filter(row => (evidence.node_key && row.node_key === evidence.node_key) || (evidence.sha256 && row.sha256 === evidence.sha256) || (evidence.audio_hash && row.audio_hash === evidence.audio_hash))
  const matches = strong.length ? strong : rows.filter(row => old.isrc && old.duration > 0 && row.duration > 0)
  return matches.length === 1 ? matches[0] : null
}
function relink(db, oldId, targetId) {
  const old = db.prepare('SELECT * FROM tracks WHERE id=?').get(oldId)
  const target = db.prepare("SELECT * FROM tracks WHERE id=? AND file_path NOT LIKE 'ghost://%'").get(targetId)
  if (!old || !target || oldId === targetId || !fs.existsSync(target.file_path)) return { error: 'Choose an available indexed local track' }
  require('../libraryPrune').dropTracks(db, [old], () => target)
  return { ok: true, track: target }
}
function reconcile(db) {
  const unresolved = db.prepare("SELECT t.* FROM tracks t WHERE t.file_path LIKE 'ghost://missing/%' OR (t.file_path NOT LIKE 'ghost://%' AND EXISTS(SELECT 1 FROM playlist_tracks p WHERE p.track_id=t.id))").all().filter(row => row.file_path.startsWith('ghost://missing/') || !fs.existsSync(row.file_path))
  for (const old of unresolved) { const target = candidate(db, old); if (target) relink(db, old.id, target.id); else if (!old.file_path.startsWith('ghost://')) preserve(db, old) }
}
function reorder(db, playlistId, entries) {
  const rows = db.prepare('SELECT id,track_id FROM playlist_tracks WHERE playlist_id=? ORDER BY position,id').all(playlistId)
  if (!Array.isArray(entries) || entries.length !== rows.length) throw Error('Reorder must include every occurrence')
  const byId = new Map(rows.map(row => [row.id, row]))
  const byTrack = new Map(), cursors = new Map(), used = new Set()
  for (const row of rows) { if (!byTrack.has(row.track_id)) byTrack.set(row.track_id, []); byTrack.get(row.track_id).push(row) }
  const ordered = entries.map(entry => {
    let row
    if (entry && typeof entry === 'object') row = byId.get(entry.entryId)
    else {
      const queue = byTrack.get(entry) || []
      let cursor = cursors.get(entry) || 0
      while (queue[cursor] && used.has(queue[cursor].id)) cursor++
      row = queue[cursor]; cursors.set(entry, cursor + 1)
    }
    if (!row || used.has(row.id)) throw Error('Invalid or duplicate playlist occurrence')
    used.add(row.id)
    return row
  })
  db.transaction(() => { const update = db.prepare('UPDATE playlist_tracks SET position=? WHERE playlist_id=? AND id=?'); ordered.forEach((row, i) => update.run(i + 1, playlistId, row.id)) })()
  return { ok: true }
}
module.exports = { install, fileChanged, observe, prepareReplacement, preservesCuratedTrack, preserve, candidate, reconcile, relink, reorder }
