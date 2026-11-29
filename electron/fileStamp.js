// Lokal wrote into a song's file (its comment, genres, lyrics, number) and
// the library already has what it wrote: the file's new modification time is
// noted, so the folder watcher and the next scan don't read it again (which
// would also undo details edited only in the library, like the title).

const fs = require('fs')

function noteFileWritten(db, filePath) {
  try {
    const stat = fs.statSync(filePath)
    const mtime = stat.mtimeMs
    db.prepare('UPDATE tracks SET last_modified = ? WHERE file_path = ?').run(mtime, filePath)
    // Tag writes are already reflected in library metadata. Refresh filesystem
    // evidence without forcing a tag reread that could undo library-only edits.
    // Encoded audio identity remains valid; the whole-file hash is refreshed
    // read-only on the next scan. Older/minimal databases may lack this table.
    try {
      const node = stat.ino && stat.birthtimeMs > 0 ? `${stat.dev}:${stat.ino}:${stat.birthtimeMs}` : null
      db.prepare('UPDATE track_file_identity SET sha256=NULL, node_key=?, size=?, mtime=?, birth=? WHERE track_id=(SELECT id FROM tracks WHERE file_path=?)').run(node, stat.size, mtime, stat.birthtimeMs, filePath)
    } catch {}
  } catch {}
}

module.exports = { noteFileWritten }
