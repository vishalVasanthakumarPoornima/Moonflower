// Read-only characterization of upstream behavior, on a throwaway database.
// No application feature changes. Run with Electron's ELECTRON_RUN_AS_NODE=1.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '../../sandbox')
const dir = fs.mkdtempSync(path.join(root, 'tmp/characterize-'))
process.env.LOKAL_DATA_DIR = path.join(dir, 'data')
const { initDB, getDB } = require('../electron/ipc/db')
const { pruneGonePaths } = require('../electron/libraryPrune')
initDB()
const db = getDB()
const insert = db.prepare('INSERT INTO tracks (id,file_path,file_hash,title,artist,duration) VALUES (?,?,?,?,?,?)')
const report = {}
db.prepare("INSERT INTO playlists(id,name) VALUES ('manual','Manual test')").run()
const missing = path.join(dir, 'missing.flac')
insert.run('missing', missing, 'synthetic', 'Song', 'Artist', 200)
for (const position of [0, 1]) db.prepare("INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES ('manual','missing',?)").run(position)
report.beforeDeletion = db.prepare('SELECT id,track_id,position FROM playlist_tracks ORDER BY position').all()
report.deletion = pruneGonePaths(db, [missing])
report.afterDeletion = db.prepare('SELECT * FROM playlist_tracks').all()
assert.equal(report.afterDeletion.length, 0, 'Upstream currently removes both manual entries')
insert.run('old', missing, 'synthetic', 'Same title', 'Same artist', 200)
for (const id of ['candidate-a', 'candidate-b']) {
  const file = path.join(dir, id + '.flac')
  fs.writeFileSync(file, `synthetic unrelated content ${id}`)
  insert.run(id, file, id, 'Same title', 'Same artist', 200)
}
db.prepare("INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES ('manual','old',0)").run()
report.ambiguous = pruneGonePaths(db, [missing])
report.ambiguousSelection = db.prepare('SELECT track_id FROM playlist_tracks').get()
assert.equal(report.ambiguous.moved, 1, 'Upstream currently chooses despite ambiguity')
db.close()
;(async () => {
  const mm = require('../electron/musicMetadata')
  report.metadata = {}
  for (const name of ['Normal.flac', 'Malformed artwork.flac']) {
    const file = path.join(root, 'music', name)
    const before = fs.readFileSync(file)
    try {
      const result = await mm.parseFile(file, { duration: true, skipCovers: false })
      report.metadata[name] = { duration: result.format.duration, codec: result.format.codec, pictures: result.common.picture?.length || 0 }
    } catch (error) { report.metadata[name] = { error: error.message } }
    assert.deepEqual(fs.readFileSync(file), before)
  }
  fs.writeFileSync(path.join(root, 'logs/characterization.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
})().catch(error => { console.error(error); process.exitCode = 1 })
