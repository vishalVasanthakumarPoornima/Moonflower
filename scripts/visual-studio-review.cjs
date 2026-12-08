const assert = require('node:assert/strict')
const { writeFileSync, mkdirSync } = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow, screen } = require('electron')

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(fn, label, timeout = 13000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const value = await fn()
    if (value) return value
    await delay(80)
  }
  throw new Error('Timeout: ' + label)
}

function usage() {
  return app.getAppMetrics().map(({type, name, cpu, memory}) => ({type, name, cpu: cpu.percentCPUUsage, memory}))
}
async function benchmark(seconds) {
  usage()
  const result = []
  for (let i=0; i<seconds; i++) {
    await delay(1000)
    result.push(usage())
  }
  return result
}
async function waitForSamples(metrics, window) {
  let last
  await until(async () => (last=await metrics()).frameTimes.length >= 50, '50 uncaptured frames')
    .catch(error=>{throw Error(error.message + ': '+JSON.stringify({frames:last?.frames,visible:last?.visible,documentHidden:last?.documentHidden,playing:last?.playing,nativeActive:last?.nativeActive,position:last?.position,focused:window.isFocused(),focusedWindow:BrowserWindow.getFocusedWindow()?.id,throttled:window.webContents.backgroundThrottling}))})
}
async function reviewAmbient({run, photo, root, backgroundProbe}) {
  await run(`
    const {updateAmbient,readAmbient}=await import('/src/ambient/controller.js')
    window.visualAmbient = patch => updateAmbient({...readAmbient(), ...patch})
    await updateAmbient({...readAmbient(),enabled:true,display:'all',batterySaver:false,palette:'fixed',color:'#fea165'})
    visualQA.getState().setVolume(.65)
    visualQA.getState().playQueue(visualTracks,2)
    document.querySelector('[data-nav-label="Ambient lighting"]').click()
  `)
  const getAmbient = () => BrowserWindow.getAllWindows().filter(w => w.webContents.getURL().endsWith('/ambient/index.html'))
  const lights = await until(() => getAmbient().length === screen.getAllDisplays().length && getAmbient(), 'one overlay per display')
  const lightState = await until(async () => {
    const readings = await Promise.all(lights.map(light => light.webContents.executeJavaScript('window.ambientMetrics()')))
    return readings.every(m => m.opacity > .06 && Math.max(m.incoming.bass, m.incoming.mid, m.incoming.high) > .002) && readings
  }, 'ambient reacts to decoded PCM')
  for (const light of lights) {
    assert.equal(light.isFocusable(), false)
    assert.equal(light.isFocused(), false)
    const display = screen.getDisplayMatching(light.getBounds())
    assert.deepEqual(light.getBounds(), display.workArea)
  }
  await photo(lights[0], 'visual-ambient.png')
  let background
  if(backgroundProbe){
    const stage=phase=>writeFileSync(path.join(root,'logs','ambient-background-stage.json'),JSON.stringify({phase,runId:process.env.LOKAL_SMOKE_RUN_ID}))
    let switched=false
    const resign=()=>{switched=true}
    app.on('did-resign-active',resign)
    try {
      stage('switch-to-another-app')
      await until(()=>switched,'another application becomes active',45000)
      const frames=await Promise.all(lights.map(light=>light.webContents.executeJavaScript('window.ambientMetrics().frames')))
      await delay(700)
      background=await Promise.all(lights.map(async(light,i)=>({
        visible:light.isVisible(),focused:light.isFocused(),
        advanced:(await light.webContents.executeJavaScript('window.ambientMetrics().frames'))>frames[i],
      })))
      assert(background.every(value=>value.visible&&!value.focused&&value.advanced),'ambient stays live without taking focus')
      stage('observed-background-lighting')
    } finally {
      app.off('did-resign-active',resign)
    }
  }
  const ambientUsage = await benchmark(3)
  const png = await require('sharp')({create:{width:32,height:32,channels:3,background:'#db5282'}}).png().toBuffer()
  const testCover = 'data:image/png;base64,' + png.toString('base64')
  await run(`const tracks=visualTracks.slice();tracks[2]={...tracks[2],artwork_path:null,artwork_url:${JSON.stringify(testCover)}};await visualAmbient({enabled:true,display:'all',palette:'artwork'});visualQA.getState().playQueue(tracks,2)`)
  await until(async () => {
    const values = await Promise.all(lights.map(light => light.webContents.executeJavaScript('window.ambientMetrics()')))
    return values.every(value => value.incoming.colors?.[0] === '#df7298')
  }, 'artwork color reaches both overlays')
  await run('visualQA.getState().togglePlay()')
  await until(() => lights.every(light => !light.isVisible()), 'ambient hides when playback pauses')
  const stopped = await lights[0].webContents.executeJavaScript('window.ambientMetrics().frames')
  await delay(250)
  assert.equal(await lights[0].webContents.executeJavaScript('window.ambientMetrics().frames'), stopped, 'pausing stops ambient frames')
  await run("await visualAmbient({enabled:false,lyrics:true});visualQA.getState().togglePlay()")
  await until(() => run('const s=visualQA.getState();const deck=s.audioRef?.current;return deck?.readyState >= 2 && !deck.paused'), 'ambient fixture resumes before seeking')
  await run('visualQA.getState().setProgressWithAudioUpdate(15)')
  await until(async()=> (await Promise.all(lights.map(light=>light.webContents.executeJavaScript("!document.querySelector('#floating-lyric').hidden && document.querySelector('#floating-lyric').textContent.includes('Leave a light') && window.ambientMetrics().pixels === 0")))).every(Boolean), 'floating lyrics without any edge rendering')
  await photo(lights[0], 'visual-floating-overlay.png')
  await run('await visualAmbient({enabled:false,lyrics:false})')
  await until(() => getAmbient().length === 0, 'disabling destroys overlays')
  return {ambientUsage, lightState, displayCount: lights.length, background}
}

module.exports = async ({win, root, ambientOnly = false, backgroundProbe = false}) => {
  const web = win.webContents
  web.setAudioMuted(true)
  const run = (body) => web.executeJavaScript('(async()=>{' + body + '})()', true)
  const photo = async (window, filename) => writeFileSync(path.join(root, 'logs', filename), (await window.webContents.capturePage()).toPNG())
  async function click(selector, target=web) {
    const read=body=>target.executeJavaScript('(async()=>{'+body+'})()',true)
    const point = await read(`const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('Missing control');el.scrollIntoView({block:'center'});const box=el.getBoundingClientRect();return {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)}`)
    target.sendInputEvent({type:'mouseMove',...point})
    await delay(320)
    target.sendInputEvent({type:'mouseDown',...point,button:'left',clickCount:1})
    target.sendInputEvent({type:'mouseUp',...point,button:'left',clickCount:1})
  }
  // A preceding isolated run may leave this fixture window minimized during
  // macOS startup. Establish a visible window before exercising a visible view.
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  await until(() => run("return !document.hidden && !(await window.electron.isWindowHidden())"), 'visible lyric studio window')
  const music = JSON.stringify(path.join(root, 'music'))
  await run(`
    const {usePlayerStore:store} = await import('/src/store/player.js')
    window.visualQA = store
    await window.electron.saveSettings({min_duration:'0',lastfm_enabled:'0',listenbrainz_enabled:'0'})
    document.body.click()
    await window.electron.scanFolder(${music})
    const rows = await window.electron.getTracks({limit:100})
    const items = Array.isArray(rows) ? rows : rows.items
    const a = items.find(t=>t.file_path.endsWith('/Tone A.wav'))
    const b = items.find(t=>t.file_path.endsWith('/Tone B.wav'))
    const c = items.find(t=>t.file_path.endsWith('/Moonflower visual study.wav'))
    if (!a || !b || !c) throw Error('Missing generated tones')
    await window.electron.importLyrics(a.id, '[00:00.00]<00:00.00>Under <00:00.65>a <00:01.10>violet <00:01.85>moon<00:03.50>\\n[00:04.00]<00:04.00>We keep the lights low<00:06.00>\\n[00:08.00]<00:08.00>The garden is waiting<00:11.40>', 'elrc', a.file_path)
    await window.electron.importLyrics(b.id, '[00:00.00] Orbit B first light\\n[00:04.00] Orbit B second light', 'lrc', b.file_path)
    await window.electron.importLyrics(c.id, '[00:00.00]<00:00.00>Under <00:00.65>a <00:01.10>violet <00:01.85>moon<00:03.85>\\n[00:04.00]<00:04.00>We <00:04.60>keep <00:05.00>the <00:05.25>lights <00:06.30>low<00:07.60>\\n[00:08.00]<00:08.00>The garden is waiting<00:12.00>\\n[00:14.00]<00:14.00>Leave <00:14.65>a <00:14.90>light <00:15.70>in <00:16.45>the <00:17.10>sky<00:18.80>\\n[00:21.00]<00:21.00>Nothing <00:21.95>disappears<00:24.00>\\n[00:24.00]<00:24.00>We <00:24.45>fall <00:25.10>through <00:26.00>starlight<00:28.80>', 'elrc', c.file_path)
    window.visualTracks = [a,b,c]
    window.visualQuietTrack = items.find(t=>t.file_path.endsWith('/Moonflower quiet study.wav'))
    store.getState().setVolume(0)
    store.getState().setCrossfadeOptions({mode:'off',gapless:false})
    store.setState({shuffle:false,repeat:'one'})
    store.getState().playQueue([a,b])
    document.querySelector('[data-nav-label="Lyric Studio"]').click()
  `)
  if (ambientOnly) return reviewAmbient({run, photo, root, backgroundProbe})
  await until(() => run('return document.querySelectorAll(".studio-word").length === 4'), 'Studio word rendering')
  await until(() => run('const s=visualQA.getState();const a=s.audioRef?.current;return a?.readyState >= 2 && !a.paused && a.currentTime > .12'), 'Tone A actually playing')
  await run('visualQA.getState().togglePlay()')
  await until(() => run('return visualQA.getState().audioRef.current.paused'), 'Tone A actually paused')
  await run('visualQA.getState().setProgressWithAudioUpdate(4.5)')
  await until(() => run('return document.querySelector(".studio-current")?.textContent.includes("lights low")'), 'paused seek to next cue').catch(async error => {
    const clock = await run('const s=visualQA.getState();const a=s.audioRef.current;return {position:a.currentTime,progress:s.progress,hidden:document.hidden||await window.electron.isWindowHidden(),text:document.querySelector(".studio-current")?.textContent}')
    throw Error(error.message + ': ' + JSON.stringify(clock))
  })
  await run('visualQA.getState().setProgressWithAudioUpdate(1.4)')
  await until(() => run('return document.querySelectorAll(".studio-word").length === 4'), 'backward seek to word cues')
  const fills = await run('return [...document.querySelectorAll(".studio-word")].map(x=>parseFloat(x.style.getPropertyValue("--fill")))')
  assert(fills[0] === 100 && fills[2] > 0 && fills[2] < 100 && fills[3] === 0, JSON.stringify(fills))
  const styles = ['conversation', 'notification', 'map', 'kinetic', 'floating']
  for (const style of styles) {
    await run(`const select=document.querySelector('.studio-header select');select.value='${style}';select.dispatchEvent(new Event('change',{bubbles:true}));`)
    await until(() => run(`return !!document.querySelector('.studio-${style}')`), style)
    await delay(160)
    await photo(win, 'visual-lyric-' + style + '.png')
  }
  await run("visualQA.getState().playQueue(visualTracks, 1)")
  await until(() => run('return /Orbit B/.test(document.querySelector(".studio-current")?.textContent || "")'), 'new track replaces lyrics')
  const playbackBase = await benchmark(3)
  await run(`
    const {openEclipse}=await import('/src/eclipse/controller.js')
    window.visualEclipse = openEclipse
    visualQA.getState().setVolume(.65)
    visualQA.getState().setRepeat('one')
    visualQA.getState().playQueue([visualTracks[2],visualTracks[0],visualTracks[1]], 0)
    if (!visualQA.getState().isPlaying) visualQA.getState().togglePlay()
    if (!await openEclipse({preset:'theater',scene:'garden',style:'kinetic',fps:30,batterySaver:false,cinematic:true,autoHide:true})) throw Error('Eclipse could not open')
  `)
  let sceneWindow, lastMetrics
  const getScene = () => BrowserWindow.getAllWindows().find(w => w !== win && w.webContents.getURL().endsWith('/eclipse/index.html'))
  sceneWindow = await until(getScene, 'Eclipse native window')
  const metrics = async () => (lastMetrics = await sceneWindow.webContents.executeJavaScript('window.eclipseMetrics()'))
  web.debugger.attach('1.3')
  await web.debugger.sendCommand('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
  await until(()=>sceneWindow.isFullScreen(),'native fullscreen entered')
  if (!sceneWindow.isFocused()) {
    // Only the isolated GUI harness requests test foreground focus.
    app.focus({steal:true})
    sceneWindow.focus()
  }
  const first = await until(async () => {
    const state = await metrics()
    if (state.gpu?.error) throw Error(state.gpu.error)
    return state.backend === 'webgl2' && state.analysis && Math.max(...Object.values(state.bands)) > .002 && /violet moon|lights low/.test(state.lyrics) && state.gpu.draws > 10 && state
  }, 'WebGL and live decoded audio').catch(error => { throw Error(error.message + ': ' + JSON.stringify({...lastMetrics,frameTimes:lastMetrics?.frameTimes.slice(-10),nativeWindow:{focused:sceneWindow.isFocused(),visible:sceneWindow.isVisible(),minimized:sceneWindow.isMinimized(),fullscreen:sceneWindow.isFullScreen(),bounds:sceneWindow.getBounds()}})) })
  await photo(sceneWindow, 'visual-umbra-garden.png')
  await waitForSamples(metrics, sceneWindow)
  const startSample = await metrics()
  const beforeCapture = await benchmark(4)
  const during = await metrics()
  const stableFrameTimes = during.frameTimes.slice(startSample.frameTimes.length)
  await web.debugger.sendCommand('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await until(async () => (await metrics()).reduced, 'system reduced motion')
  await web.debugger.sendCommand('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
  await until(async () => !(await metrics()).reduced, 'ordinary motion restored')
  const frameFolder = 'visual-garden-frames-' + process.env.LOKAL_SMOKE_RUN_ID
  const captureDir = path.join(root, 'logs', frameFolder)
  mkdirSync(captureDir, { recursive: true })
  await run('visualQA.getState().togglePlay()')
  await until(async()=>!(await metrics()).playing,'Eclipse receives paused clock')
  await run('visualQA.getState().setProgressWithAudioUpdate(18.25)')
  await until(async()=>Math.abs((await metrics()).position-18.25)<.15,'paused seek before cinematic cut')
    .catch(async error=>{const state=await metrics();throw Error(error.message+': '+JSON.stringify({position:state.position,visible:state.visible,track:state.track}))})
  await run('visualQA.getState().togglePlay()')
  await until(async()=>{const state=await metrics();return state.playing&&state.position>18.25},'resume for cinematic recording')
  const recording = {frameFolder,position:(await metrics()).position,frames:[]}
  const wordFocus=()=>sceneWindow.webContents.executeJavaScript("document.querySelector('#word-focus')?.textContent")
  const shownWords=new Set()
  const captureStart = performance.now()
  for (let i = 0; i < 288 && performance.now()-captureStart<12150; i++) {
    recording.frames.push((performance.now() - captureStart) / 1000)
    writeFileSync(path.join(captureDir, String(i).padStart(3, '0') + '.jpg'), (await sceneWindow.webContents.capturePage()).toJPEG(80))
    if(i%9===0)shownWords.add(await wordFocus())
    const remaining = captureStart + (i+1)*1000/24 - performance.now()
    if (remaining > 0) await delay(remaining)
  }
  const captureMs = performance.now() - captureStart
  assert(shownWords.has('Nothing')&&shownWords.has('starlight'), 'recording shows actual words changing at their cue times')
  assert.equal((await metrics()).gpu.chapter, 'passage', 'cinematic playback changes to the passage scene')
  writeFileSync(path.join(root,'logs','visual-capture.json'),JSON.stringify({
    runId:process.env.LOKAL_SMOKE_RUN_ID,recording,completedTransition:true,captureMs
  },null,2))
  const native = sceneWindow.webContents
  const eclipse = source => native.executeJavaScript(source)
  assert.equal(await eclipse("document.querySelector('#eclipse-queue').hidden"), true)
  await click('#shuffle',native)
  await until(() => run('return visualQA.getState().shuffle'), 'Eclipse shuffle reaches player')
  await run('visualQA.getState().toggleShuffle()')
  await until(() => eclipse("document.querySelector('#shuffle').getAttribute('aria-pressed')==='false'"), 'player shuffle reaches Eclipse')
  await run("visualQA.getState().setRepeat('none')")
  await until(() => eclipse("document.querySelector('#repeat').dataset.mode==='none'"), 'Repeat selection reaches Eclipse')
  for(const mode of ['all','one']){
    await click('#repeat',native)
    await until(() => run(`return visualQA.getState().repeat === '${mode}'`), 'Eclipse repeat '+mode)
  }
  await click('#queue-toggle',native)
  const count=()=>eclipse("document.querySelectorAll('#queue-entries li').length")
  const queueLength=await run('return visualQA.getState().queue.length')
  await until(async()=>await count()===queueLength,'queue popup lists the active queue').catch(async error=>{
    const panel=await eclipse("({hidden:document.querySelector('#eclipse-queue').hidden,status:document.querySelector('#queue-status').textContent,transport:document.body.className})")
    const queue=await run('const s=visualQA.getState();return {titles:s.queue.map(t=>t.title),index:s.queueIndex}')
    throw Error(error.message+': '+JSON.stringify({panel,queue}))
  })
  await click('[aria-label="Move earlier Tone B"]',native)
  await until(()=>run('return visualQA.getState().queue[1]?.title==="Tone B"'),'reorder updates player queue')
  await click('[aria-label="Remove Tone A from queue"]',native)
  await until(async()=>await count()===queueLength-1,'removal updates Eclipse')
  assert.equal(await run('return visualQA.getState().queue.some(t=>t.title==="Tone A")'),false)
  await photo(sceneWindow, 'visual-eclipse-queue.png')
  native.sendInputEvent({type:'keyDown',keyCode:'Escape'})
  native.sendInputEvent({type:'keyUp',keyCode:'Escape'})
  await until(()=>eclipse("document.querySelector('#eclipse-queue').hidden"), 'Escape closes queue without exiting')
  const slider=await eclipse(`(() => {
    const r=document.querySelector('#seek').getBoundingClientRect()
    return {x:Math.round(r.x+r.width*.19),y:Math.round(r.y+r.height/2)}
  })()`)
  native.sendInputEvent({type:'mouseDown',...slider,button:'left',clickCount:1})
  native.sendInputEvent({type:'mouseUp',...slider,button:'left',clickCount:1})
  await until(async()=>{const {position}=await metrics();return position>=5.4&&position<=7.5},'Eclipse native pointer seeks decoded playback')
  const beforeSceneChange=await metrics()
  assert.equal(await eclipse("document.querySelector('#scene-picker').hidden"),true)
  await click('#scene-toggle',native)
  await until(()=>eclipse("!document.querySelector('#scene-picker').hidden"),'background picker opens')
  await photo(sceneWindow,'visual-eclipse-backgrounds.png')
  for(const [background,backend] of [['tide','webgl2'],['nebula','canvas2d'],['passage','webgl2'],['garden','webgl2']]){
    await click(`[data-scene-choice="${background}"]`,native)
    const switched=await until(async()=>{
      const value=await metrics()
      return value.background===background&&value.backend===backend&&value
    },'live background '+background)
    assert.equal(switched.track,beforeSceneChange.track)
    assert(switched.playing&&switched.position>beforeSceneChange.position)
    assert(sceneWindow.isFullScreen()&&getScene()===sceneWindow)
    await until(()=>run(`return JSON.parse(localStorage.getItem("moonflower-eclipse")).scene===${JSON.stringify(background)}`),'saved background '+background)
  }
  native.sendInputEvent({type:'keyDown',keyCode:'Escape'})
  native.sendInputEvent({type:'keyUp',keyCode:'Escape'})
  await until(()=>eclipse("document.querySelector('#scene-picker').hidden"),'Escape closes only the background picker')
  async function response(quiet){
    const id=await run(`const track=${quiet?'visualQuietTrack':'visualTracks[2]'};visualQA.getState().playQueue([track]);return track.id`)
    await until(async()=>{const m=await metrics();return m.track===id&&m.analysis&&m.position>.5},'decoded visual response fixture')
    const readings=[]
    for(let i=0;i<27;i++){
      readings.push(await metrics())
      await delay(85)
    }
    const mean=key=>readings.reduce((total,reading)=>total+reading[key],0)/readings.length
    return {energy:mean('energy'),dynamics:mean('dynamics'),beat:Math.max(...readings.map(value=>value.beat)),
      speed:(readings.at(-1).visualClock-readings[0].visualClock)/(readings.at(-1).position-readings[0].position)}
  }
  const quiet=await response(true)
  const rhythmic=await response(false)
  assert(rhythmic.energy>quiet.energy+.15&&rhythmic.beat>quiet.beat+.06&&rhythmic.speed>quiet.speed+.10,
    'decoded rhythmic music produces a stronger and faster response than the quiet fixture: '+JSON.stringify({quiet,rhythmic}))
  sceneWindow.hide()
  await delay(400)
  const hidden = await metrics()
  await delay(300)
  assert.equal((await metrics()).frames, hidden.frames, 'hidden rendering continues')
  sceneWindow.show()
  const restored = await until(async () => {
    const state = await metrics()
    return state.frames > hidden.frames && state
  }, 'WebGL resumes after native hide/show')
  await run("await (await import('/src/eclipse/controller.js')).closeEclipse()")
  let highRefresh
  for (const scene of ['passage', 'tide']) {
    await run(`await visualEclipse({preset:'theater',scene:'${scene}',style:'spatial',fps:${scene==='passage'?60:30},batterySaver:false})`)
    sceneWindow = await until(getScene, scene)
    await until(async () => {
      const state = await metrics()
      return state.backend === 'webgl2' && state.gpu.draws > 5
    }, 'WebGL ' + scene)
    if (scene==='passage') {
      const start=await metrics()
      const processes=await benchmark(3)
      const end=await metrics()
      highRefresh={fpsLimit:end.fpsLimit,frameTimes:end.frameTimes.slice(start.frameTimes.length),processes}
    }
    await photo(sceneWindow, 'visual-' + scene + '.png')
    await run("await (await import('/src/eclipse/controller.js')).closeEclipse()")
  }
  await run(`await visualEclipse({preset:'theater',scene:'nebula',fps:30,batterySaver:false})`)
  sceneWindow = await until(getScene, '2D baseline')
  await waitForSamples(metrics, sceneWindow)
  const legacy = {frames:await metrics(),processes:await benchmark(3)}
  await run("await (await import('/src/eclipse/controller.js')).closeEclipse()")
  win.show()
  win.focus()
  await run(`document.querySelector('[data-nav-label="Eclipse"]').click()`)
  await until(() => run('return !!document.querySelector(".visual-pack-actions button")'), 'pack preview and download button')
  await click('.visual-pack-actions button')
  await until(() => run('return !!document.querySelector(".visual-pack-actions button[aria-pressed=false]")'), 'downloaded pack available for use')
  await click('.visual-pack-actions button[aria-pressed=false]')
  await until(() => run('return JSON.parse(localStorage.getItem("moonflower-eclipse"))?.packId === "moonlit-glass"'), 'pack persisted')
  await photo(win, 'visual-pack-manager.png')
  await run(`await visualEclipse({...JSON.parse(localStorage.getItem('moonflower-eclipse')),preset:'theater',desktop:false})`)
  sceneWindow = await until(getScene, 'installed scene')
  await until(async () => {
    const state=await metrics()
    return state.design==='custom'&&state.backend==='webgl2'&&state.gpu.draws>5
  },'verified pack draws on GPU without a network request')
  await photo(sceneWindow, 'visual-pack-moonlit-glass.png')
  await click('#scene-toggle',sceneWindow.webContents)
  await until(()=>sceneWindow.webContents.executeJavaScript("!!document.querySelector('[data-scene-choice=\"pack:moonlit-glass\"]')"),'installed pack in background picker')
  await photo(sceneWindow,'visual-eclipse-installed-background.png')
  await run("await (await import('/src/eclipse/controller.js')).closeEclipse()")
  win.show()
  win.focus()
  await click('.visual-pack-actions button:last-child')
  await until(() => run('return !JSON.parse(localStorage.getItem("moonflower-eclipse"))?.packId'), 'removing pack restores default scene')
  const ambient = await reviewAmbient({run, photo})
  const gpu = await app.getGPUInfo('basic')
  return { styles, fills, captureMs, recording, playbackBase, legacy, first, during, restored,
    beforeCapture, stableFrameTimes, highRefresh, musicResponse:{quiet,rhythmic}, ...ambient, hardwareAcceleration:app.getGPUFeatureStatus(), gpuDevices:gpu.gpuDevice }

}
