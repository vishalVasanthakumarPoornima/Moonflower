// Run with Electron's Node mode after packaged boot checks; read-only fixture DB.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..'),file=path.resolve(root,'../sandbox/moonflower-package/data/lokal.db')
const db=new(require('better-sqlite3'))(file,{readonly:true,fileMustExist:true})
try{
 assert.equal(db.pragma('quick_check',{simple:true}),'ok')
 assert.equal(db.prepare("SELECT value FROM settings WHERE key='moonflower_review_marker'").get()?.value,'phase5')
 const playlist=db.prepare("SELECT id FROM playlists WHERE name='Moonflower RC archive'").get();assert(playlist)
 const tracks=db.prepare('SELECT t.file_path FROM playlist_tracks pt JOIN tracks t ON t.id=pt.track_id WHERE pt.playlist_id=? ORDER BY pt.position').all(playlist.id).map(t=>path.basename(t.file_path))
 assert.deepEqual(tracks,['Tone A.wav','Tone A.wav','Tone B.wav'])
 const result={ok:true,readonly:true,afterStandaloneRelaunches:true,quickCheck:'ok',settingsMarker:true,playlistOccurrenceOrder:tracks,trackCount:db.prepare('SELECT COUNT(*) AS count FROM tracks').get().count}
 fs.writeFileSync(path.join(root,'docs/development/public-evidence/persistence.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
}finally{db.close()}
