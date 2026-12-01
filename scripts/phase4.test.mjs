import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {recordingEvidence,losslessClaim} from '../src/recordingMatch.mjs'
import {rankReplacements,bestReplacement} from '../src/losslessReplacements.js'
const require=createRequire(import.meta.url)
const {redact}=require('../electron/download/redact')
const {DownloadManager}=require('../electron/download/manager')
const wanted={title:'Song',artist:'Artist',duration:2,isrc:'USABC2400001'}
test('reject wrong edition, artist, ISRC and explicit version despite similar duration',()=>{
 for(const extra of [{title:'Song (Live)'},{title:'Song (Remastered)'},{artist:'Other'},{isrc:'USABC2400002'},{duration:10}]) {
 const found={...wanted,...extra};assert.equal(recordingEvidence(wanted,found).confidence,'conflict');assert.equal(rankReplacements(wanted,[found]).length,0)
 }
 assert.equal(recordingEvidence({...wanted,explicit:1},{...wanted,explicit:0}).confidence,'conflict')
 // A shared ISRC can explain different artist credits, but never conflicting edition labels.
 assert.equal(recordingEvidence(wanted,{...wanted,artist:'Artist, Guest'}).confidence,'high')
})
test('source claims do not become verified provenance and only high evidence is preselected',()=>{
 assert.equal(losslessClaim({quality:'FLAC',codec:'AAC'}),'lossy')
 const result=bestReplacement(wanted,[{source:{id:'test'},items:[{...wanted,quality:'FLAC'}]}]);assert.equal(result.checked,true)
 assert.equal(bestReplacement({...wanted,isrc:null},[{source:{id:'test'},items:[{...wanted,quality:'FLAC'}]}]).checked,false)
})
test('diagnostics redact signed URLs and common credentials',()=>{
 const output=redact('failed https://user:password@example.test/token-in-path?access_token=secret Authorization: Bearer hidden Cookie: session=private')
 for(const secret of ['password','token-in-path','secret','hidden','private'])assert.ok(!output.includes(secret))
})
test('upgrade staging is per job, keeps source identity and deduplicates a pending target',()=>{
 const mgr=new DownloadManager();mgr.init=()=>{};mgr.checkTools=()=>({tools:{ytdlp:'unused'}});mgr.persist=()=>{};mgr.emit=()=>{};mgr.pump=()=>{};mgr.libraryTrackWithRef=()=>null;mgr.deps={getStorageDir:()=>'/disposable/data'}
 const first=mgr.enqueue('single','https://audio.test/a',{title:'Song',upgradeTrackId:'original',id:'../../escape'})
 const job=mgr.jobs.get(first.downloadId)
 assert.ok(job.opts.outputDir.startsWith('/disposable/data/download-staging/'))
 assert.ok(!job.opts.outputDir.includes('..'));assert.equal(job.opts.format,'original')
 const second=mgr.enqueue('single','https://audio.test/b',{title:'Other source',upgradeTrackId:'original'})
 assert.equal(second.downloadId,first.downloadId);assert.equal(mgr.jobs.size,1)
})
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'lokal-phase4-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const previous=process.env.LOKAL_DATA_DIR;process.env.LOKAL_DATA_DIR=root
 const {initDB,getDB}=require('../electron/ipc/db');initDB();const db=getDB()
 t.after(()=>{db.close();if(previous==null)delete process.env.LOKAL_DATA_DIR;else process.env.LOKAL_DATA_DIR=previous})
 if(process.platform!=='win32')assert.equal(fs.statSync(path.join(root,'lokal.db')).mode & 0o777,0o600)
 const old=path.join(root,'original.wav'),fresh=path.join(root,'staged.flac')
 const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg'
 execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','sine=frequency=440:duration=2',old])
 execFileSync(ffmpeg,['-v','error','-i',old,fresh])
 db.prepare('INSERT INTO tracks(id,file_path,file_hash,title,artist,duration,play_count) VALUES(?,?,?,?,?,?,?)').run('chosen',old,'old','Song','Artist',2,17)
 db.prepare("INSERT INTO playlists(id,name) VALUES('manual','Manual')").run()
 for(const pos of [1,2])db.prepare("INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES('manual','chosen',?)").run(pos)
 const rows=()=>db.prepare("SELECT id,track_id,position FROM playlist_tracks WHERE playlist_id='manual' ORDER BY position").all()
 return {root,db,old,fresh,ffmpeg,rows}
}
test('validated upgrade retains original bytes, duplicate occurrences, stats and refreshed durable identity',async t=>{
 const f=setup(t),before=fs.readFileSync(f.old),entries=f.rows()
 f.db.prepare("INSERT INTO user_likes(user_id,track_id) VALUES('guest','chosen')").run()
 f.db.prepare("INSERT INTO play_history(user_id,track_id,seconds_played) VALUES('guest','chosen',120)").run()
 const {upgradeTrackFile}=require('../electron/quality/upgrade')
 const result=await upgradeTrackFile(f.db,'chosen',f.fresh,{requireLossless:true,ffmpeg:f.ffmpeg})
 assert.equal(result.id,'chosen');assert.equal(result.verification.decoded,true);assert.equal(result.originalPreserved,true)
 assert.deepEqual(fs.readFileSync(f.old),before);assert.deepEqual(f.rows(),entries)
 const row=f.db.prepare("SELECT * FROM tracks WHERE id='chosen'").get();assert.equal(row.play_count,17);assert.equal(row.file_path,f.fresh)
 assert.equal(f.db.prepare("SELECT COUNT(*) n FROM user_likes WHERE track_id='chosen'").get().n,1)
 assert.equal(f.db.prepare("SELECT seconds_played FROM play_history WHERE track_id='chosen'").get().seconds_played,120)
 assert.equal(f.db.prepare("SELECT original_path FROM track_file_identity WHERE track_id='chosen'").get().original_path,f.fresh)
})
test('corrupt/lossy/missing decoder and canceled upgrades retain original library entry',async t=>{
 const f=setup(t),before=fs.readFileSync(f.old)
 const {upgradeTrackFile}=require('../electron/quality/upgrade')
 const mp3=path.join(f.root,'lossy.mp3');execFileSync(f.ffmpeg,['-v','error','-i',f.old,mp3])
 for(const [file,opts] of [[mp3,{ffmpeg:f.ffmpeg}],[f.fresh,{}],[f.fresh,{ffmpeg:'/does/not/exist'}],[f.fresh,{ffmpeg:f.ffmpeg,isCurrent:()=>false}]]) {
 const result=await upgradeTrackFile(f.db,'chosen',file,{requireLossless:true,...opts});assert.ok(result.error)
 assert.equal(f.db.prepare("SELECT file_path FROM tracks WHERE id='chosen'").get().file_path,f.old);assert.deepEqual(fs.readFileSync(f.old),before)
 }
})

test('queue persistence keeps add-on identity without persisting signed media URL or leaking output secrets',t=>{
 const f=setup(t),mgr=new DownloadManager();mgr.deps={getDB:()=>f.db};mgr.ensureTable()
 const job=mgr.makeJob('single','https://media.test/private?token=secret',{title:'Song',addonSource:{provider:'a-0123456789',id:'song'}})
 job.outputLines=['Authorization: Bearer hidden https://media.test/private?signature=secret']
 mgr.jobs.set(job.id,job);mgr.persist(job)
 const saved=f.db.prepare('SELECT * FROM download_jobs WHERE id=?').get(job.id)
 assert.ok(!JSON.stringify(saved).includes('?token=secret'));assert.ok(!JSON.stringify(saved).includes('hidden'))
 assert.deepEqual(JSON.parse(require('../electron/security/secrets').reveal(saved.data)).opts.addonSource,{provider:'a-0123456789',id:'song'})
 assert.equal(saved.url,'https://addon.invalid/resolve-at-start')
})

test('manual retry after validation rejection clears failure state and uses fresh staging without deleting rejected audio',t=>{
 const f=setup(t),mgr=new DownloadManager();mgr.deps={getDB:()=>f.db,getStorageDir:()=>f.root};mgr.init=()=>{};mgr.persist=()=>{};mgr.emit=()=>{};mgr.pump=()=>{};mgr.checkTools=()=>({tools:{ytdlp:'unused'}})
 const job=mgr.makeJob('single','https://fixture.test/audio',{title:'Song',upgradeTrackId:'chosen',outputDir:path.dirname(f.fresh)})
 job.status='error';job.upgradeError='decode failed';job.libraryFailures=1;mgr.jobs.set(job.id,job)
 assert.ok(mgr.retry(job.id).queued);assert.equal(job.upgradeError,null);assert.equal(job.libraryFailures,0)
 assert.ok(job.opts.outputDir.startsWith(path.join(f.root,'download-staging')));assert.ok(fs.existsSync(f.fresh))
})
