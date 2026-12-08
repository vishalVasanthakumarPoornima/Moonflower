import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { nextJump } from '../src/trackJump.js'
import { filterPlaylistTracks } from '../src/playlistSearch.js'
const require = createRequire(import.meta.url)
const { initDB, getDB } = require('../electron/ipc/db')
const durable = require('../electron/playlists/durable')
const { pruneGonePaths } = require('../electron/libraryPrune')
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lokal-phase3-'))
  const previous = process.env.LOKAL_DATA_DIR
  process.env.LOKAL_DATA_DIR = root
  initDB()
  let db = getDB()
  db.prepare("INSERT INTO playlists(id,name) VALUES ('manual','Hand chosen')").run()
  t.after(() => { db.close(); if (previous === undefined) delete process.env.LOKAL_DATA_DIR; else process.env.LOKAL_DATA_DIR = previous; fs.rmSync(root,{recursive:true,force:true}) })
  const add = async (id, name, content='audio', tags={}) => {
    const file = path.join(root,name)
    fs.writeFileSync(file,content)
    db.prepare('INSERT INTO tracks(id,file_path,file_hash,title,artist,duration,isrc) VALUES(?,?,?,?,?,?,?)').run(id,file,id,tags.title || id,tags.artist || 'Band',tags.duration || 200,tags.isrc || null)
    await durable.observe(db,id,file)
    return file
  }
  const member = id => db.prepare("INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES('manual',?,(SELECT COUNT(*)+1 FROM playlist_tracks))").run(id)
  const rows = () => db.prepare('SELECT id,track_id,position FROM playlist_tracks ORDER BY position,id').all()
  const restart = () => { db.close(); initDB(); db = getDB(); return db }
  return { root, db, add, member, rows, restart }
}
test('jump progressively, cycle duplicate occurrences, expire, and leave large supplied collection unchanged', () => {
  const rows = Array.from({length:50000},(_,i)=>({title:`Song ${i}`}))
  rows[42000]={title:'Zebra'};rows[48000]={title:'zest'};rows[49000]={title:'Zebra'}
  const original = [...rows]
  let state = nextJump(rows,null,'Z',0); assert.equal(state.index,42000)
  state = nextJump(rows,state,'e',100);assert.equal(state.query,'ze');assert.equal(state.index,42000)
  state = nextJump(rows,state,'F3',200);assert.equal(state.index,48000)
  state = nextJump(rows,state,'F3',300);assert.equal(state.index,49000)
  state = nextJump(rows,state,'F3',400);assert.equal(state.index,42000)
  assert.equal(nextJump(rows,state,'s',1500).index,0)
  assert.equal(nextJump(rows,null,'ø',0).index,-1)
  assert.deepEqual(rows,original)
  assert.equal(nextJump(rows,nextJump(rows,null,'z',0),'z',50).index,48000)
})
test('type-ahead ranks normalized exact, prefix and substring titles in the supplied order', () => {
  const rows = ['Before I Feel It', 'Feel It Again', 'Féel—It', 'Feel It', 'Mellow'].map(title=>({title}))
  let state
  for (const [i, key] of Array.from('feel itx').entries()) state=nextJump(rows,state,key,i*40)
  assert.equal(state.query,'feel itx')
  assert.equal(state.index,-1)
  state=nextJump(rows,state,'Backspace',400)
  assert.equal(state.index,2)
  for (const [i,index] of [3,1,0,2].entries()) {
    state=nextJump(rows,state,'F3',450+i*40)
    assert.equal(state.index,index)
  }
  state=nextJump(rows,null,'m',700)
  state=nextJump(rows,state,'e',750)
  state=nextJump(rows,state,'l',800)
  assert.equal(nextJump(rows,state,'l',840).query,'mell')
})
test('scoped metadata search keeps only supplied rows, duplicates, and order',()=>{
 const rows=[{id:1,title:'A',artist:'Band',album:'Film'},{id:2,title:'B',artist:'Other'}, {id:1,title:'A',artist:'Band',album:'Film'}]
 assert.deepEqual(filterPlaylistTracks(rows,'BAND film'),[rows[0],rows[2]])
 assert.equal(filterPlaylistTracks(rows,'').length,3)
})
test('rename plus metadata edits preserves occurrences using filesystem identity and survives restart',async t=>{
 const f=fixture(t);const old=await f.add('old','old.flac');f.member('old');f.member('old');const before=f.rows()
 const moved=path.join(f.root,'renamed.flac');fs.renameSync(old,moved);fs.appendFileSync(moved,'new tags')
 f.db.prepare('INSERT INTO tracks(id,file_path,file_hash,title,artist,duration) VALUES(?,?,?,?,?,?)').run('new',moved,'new','Changed','Changed',200)
 await durable.observe(f.db,'new',moved)
 pruneGonePaths(f.db,[old]);assert.deepEqual(f.rows().map(r=>r.track_id),['new','new'])
 assert.deepEqual(f.rows().map(r=>r.id),before.map(r=>r.id));assert.deepEqual(f.rows().map(r=>r.position),[1,2])
 f.restart();assert.deepEqual(f.rows().map(r=>r.track_id),['new','new'])
 assert.equal(fs.readFileSync(moved,'utf8'),'audionew tags')
})
test('missing entry remains reviewable and later content-identical copy recovers across roots',async t=>{
 const f=fixture(t);const file=await f.add('old','old.mp3');f.member('old');fs.unlinkSync(file)
 pruneGonePaths(f.db,[file]);assert.equal(f.rows().length,1)
 assert.match(f.db.prepare("SELECT file_path FROM tracks WHERE id='old'").get().file_path,/^ghost:\/\/missing\//)
 const db=f.restart();await f.add('new','new.mp3');durable.reconcile(db);assert.equal(f.rows()[0].track_id,'new')
})
test('metadata-only and ambiguous content matches never substitute; manual relink preserves ordered duplicates',async t=>{
 const f=fixture(t);const old=await f.add('old','old.mp3','audio',{title:'Song'});f.member('old');f.member('old')
 await f.add('wrong','wrong.mp3','different',{title:'Song'})
 fs.unlinkSync(old);pruneGonePaths(f.db,[old]);assert.equal(f.rows()[0].track_id,'old')
 await f.add('a','a.mp3');await f.add('b','b.mp3');durable.reconcile(f.db);assert.equal(f.rows()[0].track_id,'old')
 const before=f.rows();assert.equal(durable.relink(f.db,'old','b').ok,true)
 assert.deepEqual(f.rows().map(r=>r.id),before.map(r=>r.id));assert.deepEqual(f.rows().map(r=>r.track_id),['b','b'])
 durable.reorder(f.db,'manual',before.slice().reverse().map(r=>({entryId:r.id})))
 assert.deepEqual(f.rows().map(r=>r.id),before.map(r=>r.id).reverse())
 assert.throws(()=>durable.reorder(f.db,'manual',[{entryId:before[0].id},{entryId:before[0].id}]))
 assert.deepEqual(f.rows().map(r=>r.id),before.map(r=>r.id).reverse())
})
test('unique ISRC and duration can recover differently encoded replacement; ambiguous editions require review',async t=>{
 const f=fixture(t);const tags={isrc:'USABC2600001',duration:200};const old=await f.add('old','old.mp3','lossy',tags);f.member('old');fs.unlinkSync(old);pruneGonePaths(f.db,[old])
 await f.add('new','new.flac','lossless',tags);durable.reconcile(f.db);assert.equal(f.rows()[0].track_id,'new')
 const other=await f.add('other','other.mp3','another',tags);f.member('other');fs.unlinkSync(other);pruneGonePaths(f.db,[other]);
 await f.add('edition','edition.flac','edition',tags);durable.reconcile(f.db)
 // The old row had a unique candidate before the second edition arrived.
 assert.equal(f.rows().length,2)
})
test('ambiguous ISRC replacements remain missing; unrelated same-path replacement does not inherit membership',async t=>{
 const f=fixture(t);const tags={isrc:'USABC2600002',duration:200};const old=await f.add('old','old.mp3','lossy',tags);f.member('old')
 fs.unlinkSync(old);await f.add('a','a.flac','edition-a',tags);await f.add('b','b.flac','edition-b',tags)
 pruneGonePaths(f.db,[old]);durable.reconcile(f.db);assert.equal(f.rows()[0].track_id,'old')
 const x=await f.add('x','replace.mp3','song-x');f.member('x');fs.renameSync(x,x+'.backup');fs.writeFileSync(x,'unrelated recording')
 await durable.prepareReplacement(f.db,x,{title:'Unrelated',artist:'Other',duration:100})
 assert.match(f.db.prepare("SELECT file_path FROM tracks WHERE id='x'").get().file_path,/^ghost:/)
 assert.equal(f.rows()[1].track_id,'x')
})
test('real scanner reconciles a renamed and retagged file without adding any membership',async t=>{
 const f=fixture(t);const metadata=require('../electron/ipc/scannerMetadata')
 let title='Chosen song'
 t.mock.method(metadata,'parseWithDeadline',async()=>({common:{title,artist:'Band',track:{}},format:{duration:200,bitrate:320000}}))
 const {scanFolder}=require('../electron/ipc/scanner')
 const music=path.join(f.root,'music');fs.mkdirSync(music);const old=path.join(music,'old.mp3');fs.writeFileSync(old,'synthetic audio')
 await scanFolder(music,{saveRoot:false,watch:false})
 const id=f.db.prepare('SELECT id FROM tracks WHERE file_path=?').get(old).id;f.member(id);f.member(id)
 const next=path.join(music,'renamed.mp3');fs.renameSync(old,next);fs.appendFileSync(next,'new tags');title='New title'
 await scanFolder(music,{saveRoot:false,watch:false})
 const current=f.db.prepare('SELECT id,title FROM tracks WHERE file_path=?').get(next)
 assert.equal(current.title,'New title');assert.deepEqual(f.rows().map(row=>row.track_id),[current.id,current.id])
 assert.equal(fs.readFileSync(next,'utf8'),'synthetic audionew tags')
})
test('atomic MP3 retagging with a new filesystem identity matches audio payload rather than mutable tags',async t=>{
 const f=fixture(t)
 const tagged=tag=>Buffer.concat([Buffer.from([73,68,51,4,0,0,0,0,0,tag.length]),Buffer.from(tag),Buffer.from([255,251,144,0]),Buffer.from('unchanged encoded frames')])
 const old=await f.add('old','old.mp3',tagged('old'));f.member('old');fs.unlinkSync(old)
 await f.add('new','new.mp3',tagged('new tag'),{title:'Retagged',artist:'Someone'})
 pruneGonePaths(f.db,[old]);assert.equal(f.rows()[0].track_id,'new')
})
test('FLAC picture/comment changes and WAV metadata changes retain encoded audio identity',async t=>{
 const {audioIdentity}=require('../electron/playlists/audioIdentity')
 const f=fixture(t)
 const block=(type,bytes,last=false)=>{const header=Buffer.alloc(4);header[0]=type|(last?128:0);header.writeUIntBE(bytes.length,1,3);return Buffer.concat([header,bytes])}
 const flac=tag=>Buffer.concat([Buffer.from('fLaC'),block(0,Buffer.alloc(34)),block(4,Buffer.from(tag),true),Buffer.from('encoded frames')])
 const a=path.join(f.root,'a.flac'),b=path.join(f.root,'b.flac');fs.writeFileSync(a,flac('old'));fs.writeFileSync(b,flac('new tags'))
 assert.equal(await audioIdentity(a),await audioIdentity(b))
 const chunk=(name,data)=>{const h=Buffer.alloc(8);h.write(name);h.writeUInt32LE(data.length,4);return Buffer.concat([h,data,...(data.length%2?[Buffer.alloc(1)]:[])])}
 const wav=tag=>{const body=Buffer.concat([Buffer.from('WAVE'),chunk('fmt ',Buffer.alloc(16)),chunk('LIST',Buffer.from(tag)),chunk('data',Buffer.from('PCM audio'))]);const h=Buffer.alloc(8);h.write('RIFF');h.writeUInt32LE(body.length,4);return Buffer.concat([h,body])}
 const x=path.join(f.root,'x.wav'),y=path.join(f.root,'y.wav');fs.writeFileSync(x,wav('old'));fs.writeFileSync(y,wav('new tags'))
 assert.equal(await audioIdentity(x),await audioIdentity(y))
 fs.writeFileSync(b,'fLaC');assert.equal(await audioIdentity(b),null)
})
test('schema setup leaves existing occurrences intact and reorder handles a large duplicate playlist',async t=>{
 const f=fixture(t);await f.add('track','file.mp3')
 f.db.transaction(()=>{for(let i=0;i<5000;i++)f.member('track')})()
 const ids=f.rows().map(row=>row.id)
 f.db.exec('DROP TABLE track_file_identity');const db=f.restart()
 assert.deepEqual(f.rows().map(row=>row.id),ids)
 durable.reorder(db,'manual',ids.slice().reverse().map(entryId=>({entryId})))
 assert.deepEqual(f.rows().map(row=>row.id),ids.reverse())
})
test('scanner detects an atomic same-path replacement even when size and timestamp are retained',async t=>{
 const f=fixture(t);const metadata=require('../electron/ipc/scannerMetadata');let title='Chosen'
 t.mock.method(metadata,'parseWithDeadline',async()=>({common:{title,artist:'Band',track:{}},format:{duration:200,bitrate:320000}}))
 const {scanFolder}=require('../electron/ipc/scanner');const music=path.join(f.root,'music');fs.mkdirSync(music)
 const file=path.join(music,'same.mp3');fs.writeFileSync(file,'first audio');await scanFolder(music,{saveRoot:false,watch:false})
 const old=f.db.prepare('SELECT id FROM tracks WHERE file_path=?').get(file);f.member(old.id);const stat=fs.statSync(file)
 fs.renameSync(file,path.join(f.root,'old-backup'));fs.writeFileSync(file,'other audio');fs.utimesSync(file,stat.atime,stat.mtime);title='Unrelated'
 await scanFolder(music,{saveRoot:false,watch:false})
 assert.equal(f.rows()[0].track_id,old.id)
 assert.match(f.db.prepare('SELECT file_path FROM tracks WHERE id=?').get(old.id).file_path,/^ghost:/)
 const replacement=f.db.prepare('SELECT * FROM tracks WHERE file_path=?').get(file)
 assert.equal(replacement.title,'Unrelated');assert.notEqual(replacement.id,old.id)
})

test('drag copies duplicate membership then occurrence reorder persists across database restart',async t=>{
 const {beginTrackDrag,copyTrackDrop,reorderOccurrences}=await import('../src/trackDrag.js')
 const f=fixture(t);await f.add('a','a.flac');await f.add('b','b.flac')
 f.member('a');f.member('b');f.member('a')
 f.db.prepare("INSERT INTO playlists(id,name) VALUES('target','Drop target')").run()
 const original=f.db.prepare("SELECT id,track_id,position FROM playlist_tracks WHERE playlist_id='manual' ORDER BY position").all()
 const dt={types:[],setData(type){this.types.push(type)}}
 beginTrackDrag(dt,[{id:'a'},{id:'b'},{id:'a'}],'manual')
 await copyTrackDrop(dt,{id:'target'},async(pl,id)=>f.db.prepare('INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES(?,?,(SELECT COUNT(*)+1 FROM playlist_tracks WHERE playlist_id=?))').run(pl,id,pl))
 const read=()=>getDB().prepare("SELECT id,track_id,position FROM playlist_tracks WHERE playlist_id='target' ORDER BY position").all()
 const before=read();const ordered=reorderOccurrences(before.map(r=>({...r,playlist_track_id:r.id})),[before[2].id],0)
 durable.reorder(f.db,'target',ordered.map(r=>({entryId:r.id})))
 f.restart()
 assert.deepEqual(read().map(r=>r.track_id),['a','a','b'])
 assert.deepEqual(read().map(r=>r.id),[before[2].id,before[0].id,before[1].id])
 assert.deepEqual(getDB().prepare("SELECT id,track_id,position FROM playlist_tracks WHERE playlist_id='manual' ORDER BY position").all(),original)
})
