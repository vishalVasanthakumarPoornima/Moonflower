// Integration tests in the real, externally sandboxed Electron renderer.
const fs = require('node:fs')
const path = require('node:path')
module.exports = ({ app, root, mediaKeys }) => {
  const mode = process.env.LOKAL_TEST_PHASE
  if(mode==='visual-studio'){
    const packs=require('../electron/visualPacks/store.cjs'),create=packs.createStore
    packs.createStore=options=>create({...options,fetcher:async url=>{
      const asset='https://github.com/vishalVasanthakumarPoornima/Moonflower/releases/download/v14.4.0-beta.1/moonlit-glass-1.json'
      if(url!==asset)return new Response(null,{status:404})
      return new Response(fs.readFileSync(path.join(__dirname,'../visual-packs/moonlit-glass-1.json')))
    }})
  }
  let menuBarController
  if (['menubar', 'all'].includes(mode)) {
    const module = require('../electron/menuBar/controller')
    const create = module.createMenuBarController
    module.createMenuBarController = options => { menuBarController = create(options); return menuBarController }
  }
  const evidence = { runId: process.env.LOKAL_SMOKE_RUN_ID, mode, ok: false }
  const timer = setTimeout(() => { evidence.error = 'Integration timeout'; finish() }, 600000)
  const finish = () => {
    clearTimeout(timer)
    fs.writeFileSync(path.join(root, `logs/phase2-${mode}.json`), JSON.stringify(evidence, null, 2))
    app.quit()
  }
  app.once('browser-window-created', (_event, win) => {
    win.webContents.once('did-finish-load', async () => {
      try {
        if (mode === 'editor') {
          evidence.results=await require('./editor-review.cjs')({root,win})
          evidence.ok=true;finish();return
        }
        if (mode === 'library-default') {
          await win.webContents.executeJavaScript("import('/scripts/interface-regression-renderer.mjs').then(m => m.checkLibraryDefault({ captureOnly: true }))")
          fs.writeFileSync(path.join(root, 'logs/library-default.png'), (await win.webContents.capturePage()).toPNG())
          evidence.results = await win.webContents.executeJavaScript("import('/scripts/interface-regression-renderer.mjs').then(m => m.checkLibraryDefault())")
          evidence.ok = true
          finish()
          return
        }
        if(mode.startsWith('interface')){evidence.review=await require('./interface-review.cjs')({win,root,mode});evidence.ok=true;finish();return}
        if(mode==='eclipse-activation'){
          const run=script=>win.webContents.executeJavaScript(script,true)
          evidence.activation=await require('../electron/reviewEclipseActivation.js')({root,runId:evidence.runId,
            open:display=>run(`import('/src/eclipse/controller.js').then(module=>module.openEclipse({enabled:true,display:${JSON.stringify(String(display.id))}}))`),
            close:()=>run("import('/src/eclipse/controller.js').then(module=>module.closeEclipse())")})
          evidence.ok=true;finish();return
        }
        if(['eclipse-soak','audio-boundaries'].includes(mode)){
          evidence.soak=await require('./eclipse-soak-diagnostics.cjs')({win,root,audioOnly:mode==='audio-boundaries'})
          evidence.ok=true;finish();return
        }
        if(mode==='track-jump'){
          evidence.navigation=await require('./native-track-jump.cjs')({win,root})
          evidence.ok=true;finish();return
        }
        if(['visual-studio','ambient','ambient-background'].includes(mode)){
          evidence.visuals=await require('./visual-studio-review.cjs')({win,root,ambientOnly:mode!=='visual-studio',backgroundProbe:mode==='ambient-background'})
          evidence.ok=true;finish();return
        }
        if(mode==='beta'){
          evidence.results=await win.webContents.executeJavaScript(`import('/scripts/beta-regression-renderer.mjs').then(m=>m.run(${JSON.stringify({music:path.join(root,'music')})}))`,true)
          const geometry=await win.webContents.executeJavaScript(`(()=>{const r=document.querySelector('[role="slider"][aria-label="Position"]').getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),width:r.width,height:r.height}})()`)
          const x=Math.round(geometry.x+geometry.width*.4),y=geometry.y+2
          win.webContents.sendInputEvent({type:'mouseDown',x,y,button:'left',clickCount:1})
          win.webContents.sendInputEvent({type:'mouseMove',x:Math.round(geometry.x+geometry.width*.7),y:y+70,button:'left'})
          win.webContents.sendInputEvent({type:'mouseUp',x:Math.round(geometry.x+geometry.width*.7),y:y+70,button:'left',clickCount:1})
          await new Promise(r=>setTimeout(r,250))
          evidence.pointer=await win.webContents.executeJavaScript(`import('/src/store/player.js').then(({usePlayerStore:s})=>({progress:s.getState().progress,duration:s.getState().duration}))`)
          if(Math.abs(evidence.pointer.progress/evidence.pointer.duration-.7)>.02)throw Error('Native pointer capture drag outside seekbar failed: '+JSON.stringify(evidence.pointer))
          fs.writeFileSync(path.join(root,'logs/beta-seek.png'),(await win.webContents.capturePage()).toPNG())
          evidence.ok=true;finish();return
        }
        if(['scanbench','scanprofile'].includes(mode)){evidence.benchmarks=await require(mode==='scanprofile'?'./scan-profile.cjs':'./scan-benchmark.cjs')({root,win});evidence.ok=true;finish();return}
        if (['flac', 'all'].includes(mode)) {
          const corrupt = path.join(root, 'music/Corrupt.flac')
          require('../electron/ipc/db').getDB().prepare("INSERT OR REPLACE INTO tracks (id, file_path, file_hash, title, artist, duration) VALUES (?, ?, ?, ?, ?, ?)").run('phase2-corrupt', corrupt, 'phase2-corrupt', 'Corrupt test audio', 'Generated fixture', 12)
        }
        evidence.results = await win.webContents.executeJavaScript(`import('/scripts/phase2-renderer-test.mjs').then(m => m.run(${JSON.stringify({ mode, music: path.join(root, 'music') })}))`, true)
        if(mode==='all')evidence.nativeJump=await require('./native-track-jump.cjs')({win,root})
        evidence.phase3 = await win.webContents.executeJavaScript(`import('/scripts/phase3-renderer-test.mjs').then(m => m.run())`, true)
        evidence.trackDrag = await win.webContents.executeJavaScript(`import('/scripts/track-drag-renderer-test.mjs').then(m => m.run())`, true)
        evidence.phase4 = await win.webContents.executeJavaScript(`import('/scripts/phase4-renderer-test.mjs').then(m => m.run({keepOpen:true}))`, true)
        fs.writeFileSync(path.join(root,'logs/moonflower-bulk-lossless.png'),(await win.webContents.capturePage()).toPNG())
        await win.webContents.executeJavaScript(`[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent==='Cancel')?.click()`,true)
        evidence.panels=await win.webContents.executeJavaScript(`import('/src/qualityQA.js').then(m=>m.run())`,true)
        for(const theme of ['light','dark','system']){await win.webContents.executeJavaScript(`import('/src/qualityQA.js').then(m=>m.appearance('${theme}'))`);await new Promise(r=>setTimeout(r,400));fs.writeFileSync(path.join(root,`logs/quality-${theme}.png`),(await win.webContents.capturePage()).toPNG())}
        evidence.mediaKeys = mediaKeys.status()
        if (evidence.mediaKeys.enabled) evidence.mediaKeyReplay = await require('./media-key-integration.cjs')({ main: win, mediaKeys })
        if (['menubar', 'all'].includes(mode)) evidence.menuBar = await require('./menu-bar-integration.cjs')({ main: win, root, controller: menuBarController })
        const qaCover = path.join(root,'data/artwork/moonflower-qa.png')
        await require('sharp')(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><linearGradient id="night" x2="1" y2="1"><stop stop-color="#151d3b"/><stop offset="1" stop-color="#080d22"/></linearGradient></defs><rect width="800" height="800" fill="url(#night)"/><circle cx="420" cy="345" r="175" fill="#ced3ff"/><circle cx="492" cy="281" r="168" fill="#11182f"/><g fill="#9795e8"><circle cx="180" cy="140" r="3"/><circle cx="650" cy="190" r="2"/><circle cx="610" cy="535" r="3"/></g><text x="70" y="667" fill="white" font-family="sans-serif" font-size="40" letter-spacing="8">NOCTURNE</text><text x="73" y="709" fill="#a8b2cf" font-family="sans-serif" font-size="16" letter-spacing="4">MOONFLOWER SESSIONS / 001</text></svg>')).png().toFile(qaCover)
        await win.webContents.executeJavaScript(`import('/scripts/phase5-renderer-test.mjs').then(m=>m.prepare(${JSON.stringify(qaCover)}))`,true)
        evidence.moonflower = []
        for (const view of ['Tonight','Open Music','Library','Albums','Artists','Videos','Settings','downloads','fullscreen','lyrics']) {
          evidence.moonflower.push(await win.webContents.executeJavaScript(`import('/scripts/phase5-renderer-test.mjs').then(m=>m.show(${JSON.stringify(view)}))`,true))
          fs.writeFileSync(path.join(root, `logs/moonflower-${view.toLowerCase()}.png`),(await win.webContents.capturePage()).toPNG())
        }
        fs.writeFileSync(path.join(root, `logs/phase2-${mode}.png`), (await win.webContents.capturePage()).toPNG())
        const manifest = JSON.parse(fs.readFileSync(path.join(root, 'logs/fixture-sha256.json'), 'utf8'))
        for (const [name, expected] of Object.entries(manifest)) {
          const actual = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root, 'music', name))).digest('hex')
          if (actual !== expected) throw Error(`Fixture was modified: ${name}`)
        }
        evidence.sourceHashesUnchanged = Object.keys(manifest)
        evidence.ok = true
      } catch (error) { evidence.error = error.stack || error.message;fs.writeFileSync(path.join(root,'logs/failure-'+mode+'.png'),(await win.webContents.capturePage()).toPNG()) }
      finish()
    })
  })
}
