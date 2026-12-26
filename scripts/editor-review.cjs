// Runs only inside the development Seatbelt harness. Use a disposable copy,
// never the read-only fixture tree or the user's configured directories.
const path = require('node:path')
const fs = require('node:fs')
const crypto = require('node:crypto')
module.exports = async ({root,win}) => {
  const db = require('../electron/ipc/db').getDB()
  const dir = fs.mkdtempSync(path.join(root,'tmp','editor-'))
  const file = path.join(dir,'Original.flac')
  fs.copyFileSync(path.join(root,'music','Normal.flac'),file)
  const id = crypto.randomUUID()
  const run = code => win.webContents.executeJavaScript(code,true)
  const sleep = n => new Promise(resolve=>setTimeout(resolve,n))
  const capture = async name=>fs.writeFileSync(path.join(root,'logs',name+'.png'),(await win.webContents.capturePage()).toPNG())
  const wait = async code=>{
    for (let i=0;i<80;i++) { if(await run(code)) return; await sleep(100) }
    throw Error('Expected '+code+' got '+await run('document.body.innerText.slice(-500)'))
  }
  const click = text=>run(`[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.startsWith(${JSON.stringify(text)})).click()`)
  try {
    await wait("!!document.querySelector('[data-main-navigation]')")
    db.prepare('INSERT INTO tracks(id,file_path,file_hash,title,artist,duration) VALUES(?,?,?,?,?,?)').run(id,file,id,'000 Editor review','Fixture',10)
    win.setBounds({x:0,y:0,width:1360,height:850})
    await run("import('/scripts/interface-regression-renderer.mjs').then(m=>m.checkLibraryDefault({captureOnly:true}))")
    await run("document.querySelector('[aria-label=\"Browse all songs\"]').click()")
    await wait("!!document.querySelector('[data-sort-column=title]')")
    await run("import('/src/store/trackColumns.js').then(({useTrackColumnsStore:s})=>Object.keys(s.getState().profiles).forEach(p=>s.getState().resetColumns(p)))")
    const header="document.querySelector('[data-sort-column=title]')"
    await run(header+'.click()')
    await wait("document.querySelector('[aria-label=\"Sort library\"]').value==='title'")
    if(await run(header+".dataset.sortDirection==='desc'")) await run(header+'.click()')
    await wait("[...document.querySelectorAll('[data-track-row]')].some(r=>r.textContent.includes('000 Editor review'))")
    win.show()
    win.focus()
    win.webContents.focus()
    await sleep(500)
    await run(`(() => {
      window.resizeTrace = []
      for (const type of ['pointerdown','pointermove','pointerup','lostpointercapture','pointercancel']) {
        window.addEventListener(type, e => resizeTrace.push([type,e.clientX,e.clientY,e.target.dataset?.resize]), true)
      }
    })()`)
    const {x,y,width}=await run(`(()=>{const r=document.querySelector('[data-resize=title]').getBoundingClientRect();return {x:Math.round(r.x+3),y:Math.round(r.y+3),width:${header}.offsetWidth}})()`)
    for(const [type,dx] of [['mouseMove',0],['mouseDown',0],['mouseMove',30],['mouseUp',30]]) {
      win.webContents.sendInputEvent({type,x:x+dx,y,button:'left',clickCount:1})
      await sleep(100)
    }
    await sleep(250)
    const after=await run(header+'.offsetWidth')
    if (Math.abs(after-width-30)>3) throw Error('Resize did not change width '+[width,after,x,y]+await run("JSON.stringify(resizeTrace.slice(-15))"))
    await wait("localStorage.getItem('lokal-track-columns-v1')?.includes('widths')")
    await capture('editor-columns')
    await run("import('/scripts/interface-regression-renderer.mjs').then(async m=>{await m.navigate('Albums');await m.navigate('Library')})")
    await wait("!!document.querySelector('[aria-label=\"Browse all songs\"]')")
    await run("document.querySelector('[aria-label=\"Browse all songs\"]').click()")
    await wait(header+'?.offsetWidth==='+after)
    await run(`[...document.querySelectorAll('[data-track-row]')].find(r=>r.textContent.includes('000 Editor review')).querySelector('[title="Edit track info"]').click()`)
    await wait("!!document.querySelector('[role=dialog] input[aria-label=Title]')")
    await sleep(350)
    await capture('editor-tags')
    await run(`(()=>{const el=document.querySelector('[role=dialog] input[aria-label=Title]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Verified fixture');el.dispatchEvent(new Event('input',{bubbles:true}))})()`)
    await click('Preview')
    await wait("document.querySelector('[role=dialog]').textContent.includes('Verified fixture')")
    await click('Apply to')
    await wait("document.querySelector('[role=dialog]')?.textContent.includes('1 of 1 files saved')")
    if ((await require('../electron/musicMetadata').parseFile(file)).common.title!=='Verified fixture') throw Error('Missing embedded edit')
    return {width,after,verified:true}
  } finally {
    db.prepare('DELETE FROM file_edits WHERE id=?').run(id)
    db.prepare('DELETE FROM tracks WHERE id=?').run(id)
    fs.rmSync(dir,{recursive:true,force:true})
  }
}
