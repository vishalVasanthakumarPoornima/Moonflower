const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {app, BrowserWindow} = require('electron')

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(read, label) {
  for (let i = 0; i < 120; i++) {
    const result = await read()
    if (result) return result
    await wait(75)
  }
  throw Error(label)
}

module.exports = async ({win, root, audioOnly = false}) => {
  const run = code => win.webContents.executeJavaScript(code, true)
  const scene = () => BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w.webContents.getURL().endsWith('/eclipse/index.html'))
  const close = () => run('window.electron.eclipseClose()')
  const evidence = {
    audio: [], nativeEvents: [], runId: process.env.LOKAL_SMOKE_RUN_ID,
  }
  function native(kind, window) {
    return {kind, at: Date.now(), id: window?.id, visible: window?.isVisible(), focused: window?.isFocused(),
      minimized: window?.isMinimized(), fullscreen: window?.isFullScreen(),
      throttled: window?.webContents.backgroundThrottling, focusedWindow: BrowserWindow.getFocusedWindow()?.id}
  }
  const didBecome = () => evidence.nativeEvents.push(native('did-become-active', scene()))
  const didResign = () => evidence.nativeEvents.push(native('did-resign-active', scene()))
  app.on('did-become-active', didBecome)
  app.on('did-resign-active', didResign)
  async function seekNearEnd(repeat) {
    const result=await until(()=>run(`import('/src/store/player.js').then(({usePlayerStore})=>{
      const state=usePlayerStore.getState()
      const audio=(state.activeAudioElement==='cf'?state.cfAudioRef:state.audioRef)?.current
      if(!audio||audio.paused||audio.readyState<2||!Number.isFinite(audio.duration)||
          audio.dataset.lokalTrackId!==String(state.currentTrack?.id)||audio.dataset.lokalTrackPending)return null
      const at=audio.duration-.38
      state.setRepeat('${repeat}')
      state.setProgressWithAudioUpdate(at)
      return Math.abs(audio.currentTime-at)<.07?{id:state.currentTrack.id,at}:null
    })`),'ready media deck near its real end')
    return result.id
  }
  async function verifyBoundaries() {
    const repeated=await seekNearEnd('one')
    await until(()=>run(`(()=>{const a=window.__moonflowerQA.visualAudioClock();return a.track===${JSON.stringify(repeated)}&&a.time>0&&a.time<2&&!a.paused})()`),'repeat-one restarts the actual track')
    assert.deepEqual(await run('window.outputDuringSoak'),[],'repeat-one keeps the audio output open')
    await run("import('/src/store/player.js').then(({usePlayerStore})=>{const state=usePlayerStore.getState();state.playQueue([state.currentTrack],0,state.playbackContext)})")
    await until(()=>run("import('/src/store/player.js').then(({usePlayerStore})=>usePlayerStore.getState().queue.length===1&&!window.__moonflowerQA.visualAudioClock().paused)"),'isolated single-track queue playing')
    await seekNearEnd('none')
    await until(()=>run('!window.__moonflowerQA.eclipseSnapshot().playing&&window.__moonflowerQA.visualAudioClock().ended'),'non-repeating queue naturally stops')
    await until(()=>run("window.outputDuringSoak.includes('idle')"),'output closes when the queue stops')
    evidence.outputModes=await run('window.outputDuringSoak')
    evidence.stopped=true
  }
  try {
    await run(`(async()=>{window.__moonflowerQA=await import('/src/qualityQA.js');await window.electron.saveSettings({min_duration:'0'});await window.electron.scanFolder(${JSON.stringify(path.join(root,'music'))})})()`)
    win.webContents.setAudioMuted(true)
    win.show()
    win.focus()
    await run('window.__moonflowerQA.eclipsePlayback()')
    if (audioOnly) {
      await run("window.outputDuringSoak=[];window.addEventListener('lokal:output-status',event=>window.outputDuringSoak.push(event.detail.mode))")
      const initial=await seekNearEnd('all')
      await until(()=>run(`(()=>{const a=window.__moonflowerQA.visualAudioClock();return a.track!==${JSON.stringify(initial)}&&!a.paused&&a.time>.05})()`),'repeat-all advances the real audio track')
      assert.deepEqual(await run('window.outputDuringSoak'),[],'repeat-all keeps the audio output open')
      await verifyBoundaries()
      return evidence
    }
    async function open() {
      assert(await run("window.__moonflowerQA.eclipseOpen({preset:'fusion',scene:'nebula',fps:30,desktop:false,enabled:true})"))
      const current = await until(scene, 'native Eclipse window')
      for (const event of ['enter-full-screen', 'leave-full-screen', 'focus', 'blur', 'show', 'hide', 'minimize', 'restore']) {
        current.on(event, () => { if (!current.isDestroyed()) evidence.nativeEvents.push(native(event, current)) })
      }
      await until(() => current.isFullScreen() && current.isFocused(), 'native fullscreen and focus')
      return current
    }
    for (let i = 0; i < 4; i++) {
      const window = await open()
      await wait(420)
      if (i === 1) {
        window.webContents.forcefullyCrashRenderer()
        await until(() => !scene(), 'crashed scene closes')
      } else await close()
    }
    const window = await open()
    const readScene=()=>window.webContents.executeJavaScript('window.eclipseMetrics()')
    await until(async()=>{const s=await readScene();return s.visible&&s.frames>5},'finished native fullscreen transition')
    await run("window.outputDuringSoak=[];window.addEventListener('lokal:output-status',event=>window.outputDuringSoak.push(event.detail.mode))")
    let previous = -1
    for (let i = 0; i < 90; i++) {
      const {frames, documentHidden, nativeActive, position, playing} = await readScene()
      const clock = await run('window.__moonflowerQA.visualAudioClock()')
      evidence.audio.push({...native('sample', window), frames, documentHidden, nativeActive, position, playing,
        advances: frames > previous, clock})
      previous = frames
      await wait(500)
    }
    const stuck = evidence.audio.filter(row => row.documentHidden || !row.advances)
    evidence.outputModes=await run('window.outputDuringSoak')
    assert.equal(stuck.length, 0, 'visible scene must draw through all short-track boundaries')
    assert.equal(new Set(evidence.audio.map(row=>row.clock.track)).size,2,'both short tracks decoded through queue rollovers')
    assert.deepEqual(evidence.outputModes,[],'natural track endings keep the audio output open')
    await verifyBoundaries()
    return evidence
  } finally {
    app.off('did-become-active', didBecome)
    app.off('did-resign-active', didResign)
    fs.writeFileSync(path.join(root, 'logs', audioOnly ? 'audio-boundary-diagnostics.json' : 'eclipse-soak-diagnostics.json'), JSON.stringify(evidence, null, 2))
    await close()
    win.webContents.setAudioMuted(false)
  }
}
