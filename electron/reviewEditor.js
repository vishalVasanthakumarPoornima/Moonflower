// Invoked by the token-validated packaged smoke launcher, never on startup.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
module.exports = async function reviewEditor(win,root) {
  const db = require('./ipc/db').getDB()
  const dir = fs.mkdtempSync(path.join(root,'tmp','tag-check-'))
  const file = path.join(dir,'Original.flac')
  const bytes = fs.readFileSync(path.join(root,'music','Normal.flac'))
  const id = crypto.randomUUID()
  const invoke = (op,...args)=>win.webContents.executeJavaScript(
    'window.electron.metadata'+op+'(...'+JSON.stringify([id,...args])+')',true)
  try {
    fs.writeFileSync(file,bytes,{flag:'wx'})
    db.prepare('INSERT INTO tracks(id,file_path,file_hash,title,artist,duration) VALUES(?,?,?,?,?,?)').run(id,file,id,'Fixture','Test',10)
    const before=await invoke('Inspect')
    const saved=await invoke('Save',{stamp:before.stamp,stem:'Renamed',edits:{title:'Moonflower test',disc_num:'2',track_num:'4'}})
    const after=await invoke('Inspect')
    if (!after.undo || after.tags.title!=='Moonflower test' || saved.file_path!==path.join(dir,'Renamed.flac') ||
      saved.id!==id || saved.track_num!==4 || saved.disc_num!==2) throw Error('Packaged file edit failed')
    await invoke('Save',{stamp:after.stamp,undo:true})
    if (!fs.readFileSync(file).equals(bytes)) throw Error('Packaged rollback failed')
    return {flac:true,renamed:true,restored:true}
  } finally {
    db.prepare('DELETE FROM file_edits WHERE id=?').run(id)
    db.prepare('DELETE FROM tracks WHERE id=?').run(id)
    fs.rmSync(dir,{recursive:true,force:true})
  }
}
