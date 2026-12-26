import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const require=createRequire(import.meta.url)
const editor=require('../electron/fileEditor')
const {stopMetadataWorker}=require('../electron/ipc/scannerMetadata')
test.after(stopMetadataWorker)
const pcm=file=>execFileSync('ffmpeg',['-v','error','-i',file,'-map','0:a:0','-c:a','pcm_s32le','-f','hash','-']).toString()
function fixture(t,ext){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'moon-tags-'))
  const file=path.join(dir,'Test.'+ext)
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=320:duration=2','-metadata','title=Before','-metadata','REPLAYGAIN_TRACK_GAIN=-3 dB','-metadata','comment=Keep me',file])
  const db=new DatabaseSync(':memory:')
  t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true})})
  db.transaction=fn=>()=>{db.exec('BEGIN');try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}
  db.exec("CREATE TABLE tracks(id TEXT PRIMARY KEY,file_path TEXT UNIQUE,title,artist,album,album_artist,genre,genres,record_label,year,track_num,artwork_path,last_modified); CREATE TABLE lyrics_cache(track_id,file_path); CREATE TABLE playlist_tracks(track_id); INSERT INTO playlist_tracks VALUES('1'),('1')")
  require('../electron/playlists/durable').install(db)
  editor.install(db)
  db.prepare("INSERT INTO tracks(id,file_path,title) VALUES ('1',?,'Before')").run(file)
  db.prepare("INSERT INTO lyrics_cache VALUES ('1',?)").run(file)
  const inspect=()=>editor.inspect(db,'1')
  const save=async(request,links=()=>{})=>editor.edit(db,'1',{stamp:(await inspect()).stamp,...request},links,dir)
  return {dir,file,db,inspect,save}
}
for(const ext of ['flac','mp3','m4a','wav']) test('verified edit, rename and undo '+ext,async t=>{
  const {dir,file,db,inspect,save}=fixture(t,ext)
  const original=fs.readFileSync(file),hash=pcm(file)
  fs.writeFileSync(path.join(dir,'Test.lrc'),'[00:00]text')
  const edits={title:'星',artist:'Avery; Sky',album:'Cloud',album_artist:'Avery',track_num:'3',track_total:'4',disc_num:'1',disc_total:'2',release_date:'2025-06-10',genres:'Soul; Rock',composer:'Writer',record_label:'Moon',compilation:'1'}
  const image='data:image/jpeg;base64,'+(await require('sharp')({create:{width:80,height:80,channels:3,background:'#5555cc'}}).jpeg().toBuffer()).toString('base64')
  const changed=await save({stem:'雲',edits,image})
  const info=await inspect()
  assert.equal(info.art,true)
  assert.deepEqual(info.tags,edits)
  assert.equal(changed.disc_total,2)
  assert.equal(changed.artist,'Avery, Sky')
  assert.equal(pcm(changed.file_path),hash)
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-of','json',changed.file_path]))
  if(ext!=='wav') assert.equal(probe.format.tags.title || probe.format.tags.TITLE,'星')
  assert.equal(db.prepare('SELECT file_path FROM lyrics_cache').get().file_path,info.file)
  assert.equal(db.prepare('SELECT count(*) n FROM playlist_tracks JOIN tracks ON id=track_id').get().n,2)
  assert.equal(fs.readFileSync(path.join(dir,'雲.lrc'),'utf8'),'[00:00]text')
  await save({undo:true})
  assert.deepEqual(fs.readFileSync(file),original)
  assert.equal((await inspect()).undo,false)
})
test('collision, invalid tags, stale preview, database failure and rename-only undo',async t=>{
  const {dir,file,inspect,save}=fixture(t,'flac')
  const original=fs.readFileSync(file)
  fs.writeFileSync(path.join(dir,'taken.flac'),'occupied')
  await assert.rejects(save({stem:'taken'}),/exists/)
  await assert.rejects(save({stem:'../escape'}),/Invalid/)
  await assert.rejects(save({edits:{track_num:'0'}}),/Invalid/)
  await assert.rejects(save({stamp:'stale',edits:{album:'new'}}),/changed/)
  await assert.rejects(save({stem:'New',edits:{artist:'New'}},()=>{throw Error('injected')}),/injected/)
  assert.deepEqual(fs.readFileSync(file),original)
  assert.equal(fs.existsSync(path.join(dir,'New.flac')),false)
  await save({stem:'test'})
  assert.equal(path.basename((await inspect()).file),'test.flac')
  await save({undo:true})
  assert.deepEqual(fs.readFileSync(file),original)
  await save({edits:{album:'new'}})
  assert.equal((await inspect()).tags.title,'Before')
  await save({undo:true})
  assert.deepEqual(fs.readFileSync(file),original)
})

test('pending edit journal recovers original file after interruption before commit', async t=>{
  const {file,dir,db,inspect}=fixture(t,'flac')
  const source=file,target=path.join(dir,'Renamed.flac'),backup=path.join(dir,'.moonflower-interrupted.bak')
  const original=(await inspect()).stamp
  fs.linkSync(source,backup)
  fs.copyFileSync(source,target)
  const s=fs.statSync(target)
  const replacement=[s.dev,s.ino,s.size,s.mtimeMs,s.birthtimeMs].join(':')
  db.prepare("INSERT INTO file_edits VALUES ('1','pending',?)").run(JSON.stringify({source,target,original,replacement,backup,sidecars:[]}))
  fs.unlinkSync(source)
  editor.install(db)
  assert.equal((await inspect()).stamp,original)
  assert.ok(!fs.existsSync(target))
  assert.equal((await inspect()).tags.title,'Before')
})

test('a failed stage copy cannot commit tags or leave a false success', async t=>{
  const {file,save,inspect}=fixture(t,'flac')
  const bytes=fs.readFileSync(file)
  const full=Object.assign(Error('No space'),{code:'ENOSPC'})
  if (process.platform==='darwin') t.mock.method(require('node:child_process'),'execFile',(_cmd,_args,callback)=>callback(full))
  else t.mock.method(fs.promises,'copyFile',async()=>{throw full})
  await assert.rejects(save({edits:{album:'Unwritten'}}),/No space/)
  assert.deepEqual(fs.readFileSync(file),bytes)
  assert.equal((await inspect()).library.album,null)
})

test('edits preserve unselected artwork, ReplayGain and unrelated Vorbis fields',async t=>{
  const {file,save}=fixture(t,'flac')
  const {parseFile}=require('../electron/musicMetadata')
  const cover=await require('sharp')({create:{width:80,height:80,channels:3,background:'#662244'}}).jpeg().toBuffer()
  require('../electron/fileArtwork').writeEmbeddedArtwork(file,cover)
  const before=await parseFile(file)
  await save({edits:{album_artist:'Clair',release_date:'2024'}})
  const after=await parseFile(file)
  assert.deepEqual(before.common.picture,after.common.picture)
  assert.deepEqual(before.common.replaygain_track_gain,after.common.replaygain_track_gain)
  assert.ok(after.common.replaygain_track_gain)
  assert.deepEqual(before.common.comment,after.common.comment)
})

test('macOS mode and extended attributes survive a verified edit',{skip:process.platform!=='darwin'}, async t=>{
  const {file,save}=fixture(t,'flac')
  fs.chmodSync(file,0o640)
  execFileSync('/usr/bin/xattr',['-w','org.moonflower.fixture','marker',file])
  await save({edits:{title:'Updated'}})
  assert.equal(fs.statSync(file).mode & 0o777,0o640)
  assert.equal(execFileSync('/usr/bin/xattr',['-p','org.moonflower.fixture',file]).toString().trim(),'marker')
})
