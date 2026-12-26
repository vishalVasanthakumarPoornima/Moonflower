const fs = require('node:fs')
const path = require('node:path')
const { randomUUID, createHash } = require('node:crypto')
const { parseWithDeadline } = require('./ipc/scannerMetadata')
const { databaseTags } = require('./embeddedTags')
const read = (file, editor={}) => parseWithDeadline(file,{editor},60000)
const stat = file => fs.lstatSync(file,{throwIfNoEntry:false})
const stamp = s => s && [s.dev,s.ino,s.size,s.mtimeMs,s.birthtimeMs].join(':')
const same = (p,expected) => !!expected && stamp(stat(p))===expected
const supported = /\.(flac|mp3|m4a|wav)$/i
const extensions = /\.(flac|mp3|m4a|wav|ogg|opus|aac|ape|alac|wma)$/i
const extra = 'disc_num INTEGER, disc_total INTEGER, track_total INTEGER, release_date TEXT, composer TEXT, compilation INTEGER'
const row = (db,id) => db.prepare('SELECT * FROM tracks WHERE id=?').get(id)
const saved = (db,id,phase) => JSON.parse(db.prepare('SELECT data FROM file_edits WHERE id=? AND phase=?').get(id,phase)?.data || 'null')
function install(db) {
  const columns = db.prepare('PRAGMA table_info(tracks)').all()
  for (const col of extra.split(', ')) if (!columns.some(c=>c.name===col.split(' ')[0])) db.exec('ALTER TABLE tracks ADD COLUMN '+col)
  db.exec('CREATE TABLE IF NOT EXISTS file_edits(id TEXT,phase TEXT,data TEXT,PRIMARY KEY(id,phase))')
  for (const {id,data} of db.prepare("SELECT id,data FROM file_edits WHERE phase='pending'").all()) {
    try { rollback(db,id,JSON.parse(data)) } catch (e) { console.warn('Metadata recovery needs attention',e.message) }
  }
}
// Node's copyFile on macOS drops extended attributes. Use the OS copier
// with ACLs, xattrs, mode and APFS cloning in a private same-volume directory.
async function stageFile(source,stage) {
  if (process.platform==='darwin') {
    await new Promise((resolve,reject)=>{
      require('node:child_process').execFile('/bin/cp',['-cpn',source,stage],(err,stdout,stderr)=>{
        if (err) reject(err)
        else if (stderr.trim()) reject(Error('Could not preserve filesystem attributes: '+stderr))
        else resolve()
      })
    })
  } else await fs.promises.copyFile(source,stage,fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE)
  const result = stat(stage)
  if (!result?.isFile() || result.nlink!==1 || result.size!==stat(source).size) throw Error('Incomplete staging copy')
}
function targetPath(source,stem) {
  if (stem == null) return source
  const name = stem + path.extname(source)
  if (!stem.trim() || /^\.|[. ]$|[\x00-\x1f/\\:*?"<>|]/.test(stem) || Buffer.byteLength(name)>255) throw Error('Invalid filename or length')
  return path.join(path.dirname(source),name)
}
function removeOwned(file,key) {
  if (file && same(file,key)) fs.unlinkSync(file)
}
function rollback(db,id,plan) {
  const {source,target,backup,original,replacement,sidecars} = plan
  if (!same(backup,original)) {
    if (!same(source,original)) throw Error('Backup unavailable. Check '+backup)
  } else {
    if (same(target,replacement) && target===source) fs.renameSync(backup,source)
    else if (same(target,replacement)) fs.unlinkSync(target)
    if (!stat(source)) fs.linkSync(backup,source)
    if (!same(source,original)) throw Error('Recovery conflict. Original retained at '+backup)
    for (const {from,to,key} of sidecars) {
      if (plan.caseOnly && same(to,key)) fs.renameSync(to,from)
      if (!stat(from) && same(to,key)) fs.linkSync(to,from)
      if (!same(from,key)) throw Error('Lyrics recovery conflict')
      if (from!==to && !plan.caseOnly) removeOwned(to,key)
    }
    removeOwned(backup,original)
  }
  db.prepare("DELETE FROM file_edits WHERE id=? AND phase='pending'").run(id)
}
function setFields(db,id,fields) {
  const columns = Object.keys(fields)
  db.prepare('UPDATE tracks SET '+columns.map(k=>k+'=?').join(',')+' WHERE id=?').run(...Object.values(fields),id)
}
function extended(db,id,c) {
  const fields = databaseTags(require('./embeddedTags').tagsOf(c))
  const changes = {}
  for (const k of ['disc_num','disc_total','track_total','release_date','composer','compilation','record_label','genres']) {
    if (fields[k]!=null) changes[k]=fields[k]
  }
  if (Object.keys(changes).length) setFields(db,id,changes)
}
function local(db,id) {
  const track = row(db,id)
  const file = track?.file_path
  if (!file || !path.isAbsolute(file) || !extensions.test(file)) throw Error('Only indexed local audio files are supported')
  const s = stat(file)
  if (!s?.isFile()) throw Error('File missing or symbolic link')
  return {track,file,s}
}
async function inspect(db,id) {
  const {track,file,s} = local(db,id)
  const result = await read(file)
  const issues = [...result.issues]
  const library = databaseTags(result.tags)
  for (const k of Object.keys(library)) {
    if (String(library[k]??'')!==String(track[k]??'')) issues.push('Library differs: '+k+' ('+(track[k]??'missing')+' → '+(library[k]??'missing')+')')
  }
  const undo = saved(db,id,'undo')
  const pending = saved(db,id,'pending')
  let reason = !supported.test(file) ? 'No verified tag writer for '+path.extname(file) : ''
  try { fs.accessSync(file,fs.constants.W_OK) } catch { reason='Read-only audio file' }
  return {...result,issues,id,file,size:s.size,stamp:stamp(s),reason,undo:!!undo,
    backup:pending?.backup || undo?.backup, recovery:!!pending,library:track,
    hash:db.prepare('SELECT audio_hash,sha256 FROM track_file_identity WHERE track_id=?').get(id)}
}
let active = null
function busy(){return !!active}
async function edit(db,id,request,links,artDir) {
  if (active) throw Error('Another file edit is in progress')
  let done
  active = new Promise(resolve=>{done=resolve})
  try { return await apply(db,id,request,links,artDir) } finally { active=null; done() }
}
async function apply(db,id,{stamp:expected,edits={},stem,image,undo},links,artDir) {
  const pending = saved(db,id,'pending')
  if (pending) throw Error('Unresolved recovery. Original at '+pending.backup)
  const {track,file:source,s} = local(db,id)
  const original = stamp(s)
  if (original!==expected || s.nlink!==1) throw Error('File changed or has hard links. Reopen to review.')
  const previous = saved(db,id,'undo')
  const dir = path.dirname(source), ext = path.extname(source)
  const base = path.join(dir,'.moonflower-'+randomUUID())
  const backup = base+'.bak'
  if (undo && (!previous || previous.target!==source || !same(source,previous.replacement) || !same(previous.backup,previous.original))) throw Error('Backup or edited file changed')
  const target = undo ? previous.source : targetPath(source,stem)
  const writing = !undo && (!!image || Object.keys(edits).length>0)
  if (target===source && !writing && !undo) throw Error('No changes')
  const caseOnly = source!==target && same(target,original)
  if (target!==source && !caseOnly && stat(target)) throw Error('Filename already exists')
  if (db.prepare('SELECT id FROM tracks WHERE file_path=? AND id<>?').get(target,id)) throw Error('Already indexed at this path')
  const sidecars = []
  if (target!==source) for (const suffix of ['.lrc','.elrc','.srt']) {
    const from=source.slice(0,-ext.length)+suffix, to=target.slice(0,-ext.length)+suffix
    const side=stat(from)
    if (stat(to) && !same(to,stamp(side))) throw Error('Lyrics filename conflict')
    if (side) {
      if (!side.isFile() || side.nlink!==1) throw Error('Linked lyrics file')
      sidecars.push({from,to,key:stamp(side)})
    }
  }
  let replacement, plan
  const scratch=fs.mkdtempSync(base+'-')
  const copy=path.join(scratch,'edit'+ext)
  try {
    const changes = {file_path:target}
    if (source!==target && track.clip_url===source) changes.clip_url=target
    if (undo) Object.assign(changes,previous.restore)
    if (writing) {
      if (edits.title==='' || edits.artist==='') throw Error('Title and artist cannot be cleared in the library')
      if (!supported.test(source)) throw Error('Unsupported tag format')
      fs.accessSync(source,fs.constants.W_OK)
      if (!(s.mode & 0o222)) throw Error('Read-only file')
      const cover = image ? await require('./fileArtwork').normalizeArtwork(image) : null
      await stageFile(source,copy)
      const result = await read(source,{copy,edits,cover})
      const verified = databaseTags(result.tags)
      for (const field of Object.keys(edits)) changes[field]=verified[field]
      if ('genres' in edits) changes.genre=verified.genre
      if ('release_date' in edits) changes.year=verified.year
      if (cover) changes.artwork_path=await require('./artwork/thumb').writeCover(artDir,randomUUID(),cover)
      fs.chmodSync(copy,s.mode & 0o777)
      const fd=fs.openSync(copy,'r')
      try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    }
    if (!writing) {
      // Keep the last undo copy intact until the SQLite commit succeeds.
      if (undo) fs.linkSync(previous.backup,copy)
      else await stageFile(source,copy)
    }
    const candidate = copy
    replacement = stamp(stat(candidate))
    if (!same(source,original) || row(db,id)?.file_path!==source) throw Error('Source changed during verification')
    if ('file_hash' in track) {
      const next=stat(candidate)
      changes.file_hash='t-'+createHash('sha256').update(target+next.size+next.mtimeMs).digest('hex').slice(0,16)
    }
    const restore = Object.fromEntries(Object.keys(changes).map(k=>[k,track[k]]))
    plan={source,target,backup,original,replacement,restore,sidecars,caseOnly}
    db.prepare("INSERT INTO file_edits VALUES (?,'pending',?)").run(id,JSON.stringify(plan))
    fs.linkSync(source,backup)
    if (!same(backup,original) || !same(source,original)) throw Error('File changed before commit')
    if (target===source) {
      // Atomic replacement of this exact file only. Keep an undo link.
      fs.renameSync(candidate,source)
    } else {
      if (caseOnly) fs.unlinkSync(source)
      fs.linkSync(candidate===source ? backup : candidate,target)
      if (!caseOnly) fs.unlinkSync(source)
      for (const {from,to,key} of sidecars) {
        if (!same(from,key)) throw Error('Lyrics file changed')
        if (same(to,key)) fs.renameSync(from,to)
        else { fs.linkSync(from,to); fs.unlinkSync(from) }
      }
    }
    if (!same(target,replacement)) throw Error('Published file differs from verified copy')
    db.transaction(()=>{
      setFields(db,id,changes)
      if ('artist' in changes) links(db,id,changes.artist || '')
      if (source!==target) {
        if (db.prepare('PRAGMA table_info(lyrics_cache)').all().some(c=>c.name==='file_path')) db.prepare('UPDATE lyrics_cache SET file_path=? WHERE file_path=?').run(target,source)
        db.prepare('UPDATE track_file_identity SET original_path=? WHERE track_id=?').run(target,id)
      }
      require('./fileStamp').noteFileWritten(db,target)
      db.prepare('DELETE FROM file_edits WHERE id=?').run(id)
      if (!undo) db.prepare("INSERT INTO file_edits VALUES (?,'undo',?)").run(id,JSON.stringify(plan))
    })()
  } catch (error) {
    if (plan) rollback(db,id,plan)
    throw error
  } finally {
    try {
      if (stat(copy)) fs.unlinkSync(copy)
      fs.rmdirSync(scratch)
    } catch (error) { console.warn('Staging cleanup incomplete',error.message) }
  }
  // Cleanup failures cannot invalidate an already committed file and row.
  try {
    if (previous) removeOwned(previous.backup,previous.original)
    if (undo) removeOwned(backup,original)
  } catch (error) { console.warn('Backup cleanup incomplete',error.message) }
  return row(db,id)
}
module.exports={ install, inspect, edit, busy, wait:()=>active, extended, targetPath, rollback }
