// Runs only under the existing validated packaged-review sandbox with generated audio.
const fs=require('node:fs'),path=require('node:path')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function until(fn,label,ms=10000){const deadline=Date.now()+ms;while(Date.now()<deadline){const v=await fn();if(v)return v;await sleep(50)}throw Error('Eclipse: '+label)}
module.exports=async function(main,root){
 const {BrowserWindow,app}=require('electron'),result={ok:false,checks:[],captures:[],metrics:[]},check=(value,label)=>{if(!value)throw Error('Eclipse: '+label);result.checks.push(label)},exec=async code=>{const value=await main.webContents.executeJavaScript(code,true);const scene=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/eclipse/index.html'));if(scene&&!scene.isDestroyed()&&scene.isFocusable()){scene.show();scene.focus()}return value}
 main.webContents.setAudioMuted(true)
 const ids=await exec('window.__moonflowerQA.eclipsePlayback()'),before=await exec('window.__moonflowerQA.eclipseSnapshot()')
 const find=()=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/eclipse/index.html'))
 const open=async options=>{check(await exec(`window.__moonflowerQA.eclipseOpen(${JSON.stringify(options)})`),'open '+options.preset);return until(find,'window created')}
 const visualExec=(w,code,...args)=>{if(w.isFocusable()){w.show();w.focus()}return w.webContents.executeJavaScript(code,...args)}
 const sample=w=>w.webContents.executeJavaScript('window.eclipseMetrics()')
 const capture = async (window, file) => {
  // A fullscreen-to-windowed resize can briefly leave Chromium without a
  // copyable compositor surface even after the renderer reports the new size.
  const deadline = Date.now() + 5000
  while (true) {
   try {
    const image = await window.webContents.capturePage(undefined, { stayAwake: true })
    if (image.isEmpty()) throw Error('VizSentEmptyBitmap')
    fs.writeFileSync(path.join(root, 'logs', file), image.toPNG())
    return
   } catch (error) {
    if (!/UnknownVizError|VizSentEmptyBitmap|Current display surface not available/.test(error.message) || Date.now() >= deadline) {
     throw new Error('Eclipse capture failed for ' + file + ': ' + error.message, { cause: error })
    }
    await sleep(150)
   }
  }
 }
 try{
 result.preferencesBefore=await exec("JSON.parse(localStorage.getItem('moonflower-eclipse')||'null')");
 let window=await open({preset:'orbit',fps:30,desktop:false,reducedMotion:false,enabled:true});await until(()=>window.isFullScreen(),'native fullscreen')
 await until(async()=>{const s=await sample(window);return s.analysis&&(s.bands.mid>0||s.bands.bass>0)},'nonzero actual audio FFT')
 await until(async()=> (await sample(window)).lyrics.includes('Orbit A'),'sidecar lyrics track A')
 const artId=await exec('window.__moonflowerQA.eclipseArtwork(false)');await until(async()=>{const s=await sample(window);return s.track===artId&&!s.artwork},'same-track artwork removed');await exec('window.__moonflowerQA.eclipseArtwork(true)');await until(async()=>{const s=await sample(window);return s.track===artId&&s.artwork},'same-track artwork restored');result.checks.push('artwork refresh without a track change')
 const db=require('./ipc/db').getDB(),originalArt=db.prepare('SELECT artwork_path FROM tracks WHERE id=?').get(artId).artwork_path,webp=path.join(root,'data/artwork/eclipse-review.webp');await require('sharp')(originalArt).webp().toFile(webp)
 try{db.prepare('UPDATE tracks SET artwork_path=? WHERE id=?').run(webp,artId);await exec(`window.__moonflowerQA.eclipseArtwork(${JSON.stringify(webp)})`);await until(async()=>{const s=await sample(window);return s.artScheme==='lokal-stream'&&s.artwork},'real WebP cover protocol');result.checks.push('local WebP full-art protocol loads')}
 finally{db.prepare('UPDATE tracks SET artwork_path=? WHERE id=?').run(originalArt,artId);await exec(`window.__moonflowerQA.eclipseArtwork(${JSON.stringify(originalArt)})`)}
 let first=await sample(window);await visualExec(window,"document.getElementById('play').click()",true);await until(async()=>!(await sample(window)).playing,'pause');await sleep(300);check(Object.values((await sample(window)).bands).every(v=>v===0),'silence on pause')
 await visualExec(window,"document.getElementById('play').click()",true);await until(async()=>(await sample(window)).playing,'resume')
 await visualExec(window,"const seek=document.getElementById('seek');seek.value=2.1;seek.dispatchEvent(new Event('change'))",true);await until(async()=>(await sample(window)).lyrics.includes('starlight chorus'),'seek synchronizes line')
 await visualExec(window,"document.getElementById('next').click()",true);await until(async()=>(await sample(window)).track!==first.track,'next changes track');await until(async()=>(await sample(window)).lyrics.includes('Orbit B'),'no stale lyrics after next')
 check((await exec('window.__moonflowerQA.eclipseSnapshot()')).queue.join()===before.queue.join(),'queue preserved')
 for(const preset of ['orbit','theater','fusion']){await visualExec(window,`document.getElementById('preset').value=${JSON.stringify(preset)};document.getElementById('preset').dispatchEvent(new Event('change'))`,true);await sleep(400);check((await sample(window)).preset===preset,'switch '+preset);if(window.isFullScreen()){window.setFullScreen(false);await until(()=>!window.isFullScreen(),'exit native fullscreen for sizing')}for(const [width,height]of [[1100,750],[1500,900]]){window.setMinimumSize(width,height);window.setBounds({x:30,y:30,width,height});window.show();await until(async()=>visualExec(window,`innerWidth===${width}&&innerHeight===${height}`),'requested resolution '+width+'x'+height);await sleep(400);const file=`eclipse-${preset}-${width}.png`;await capture(window,file);result.captures.push(file);check(await visualExec(window,'document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight'),'no overflow '+preset+width)}}
 await visualExec(window,"document.getElementById('preset').value='fusion';document.getElementById('preset').dispatchEvent(new Event('change'))",true)
 await until(async()=>JSON.parse(await exec("localStorage.getItem('moonflower-eclipse')")).preset==='fusion','live preset persisted')
 const wordId=await exec("window.__moonflowerQA.eclipseFixture('words')");await until(async()=> (await sample(window)).track===wordId && visualExec(window,"document.getElementById('lyric-status').textContent==='WORD TIMING' && !!document.querySelector('.word.active')"),'accurate word highlighting');result.checks.push('real imported ELRC highlights words');await visualExec(window,"document.getElementById('play').click()",true);await until(async()=>!(await sample(window)).playing,'pause on timed word');await sleep(250);await capture(window,'eclipse-words.png');result.captures.push('eclipse-words.png');check(await visualExec(window,"!!document.querySelector('.word.active')"),'timed word remains highlighted when paused');await visualExec(window,"document.getElementById('play').click()",true)
 const flacId=await exec("window.__moonflowerQA.eclipseFixture('flac')");await until(async()=>{const s=await sample(window);return s.track===flacId&&s.playing&&s.analysis&&(s.bands.mid>0||s.bands.bass>0)},'FLAC FFT');check(await visualExec(window,"!document.getElementById('sleeve').classList.contains('has-art')"),'missing artwork fallback');result.checks.push('real FLAC analysis')
 result.concurrentScan=await require('./reviewScan')(main,root);check(result.concurrentScan.ok,'scan cancellation/restart while Eclipse open');await exec('window.__moonflowerQA.eclipsePlayback()')
 window.hide();await until(async()=>!(await sample(window)).visible,'native hide reaches renderer');check(!window.isVisible(),'native window hidden');const hiddenFrames=(await sample(window)).frames;await sleep(500);check((await sample(window)).frames===hiddenFrames,'hidden scene does not render');window.show();await until(async()=>(await sample(window)).frames>hiddenFrames,'visibility resumes')
 result.metrics.push({stage:'warm',sample:await sample(window),processes:app.getAppMetrics().map(p=>({pid:p.pid,type:p.type,cpu:p.cpu.percentCPUUsage,memory:p.memory}))})
 // Repeated transition/cleanup, including a forcibly destroyed visual renderer.
 window.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});await until(()=>!find(),'Escape destroys window');check((await exec('window.__moonflowerQA.eclipseSnapshot()')).playing,'audio continues after Escape')
 for(let i=0;i<3;i++){window=await open({preset:'fusion',reducedMotion:i===0,fps:60});await sleep(350);if(i===0)check((await sample(window)).reduced,'Reduced Motion');if(i===2){await sleep(1200);result.sixtyFps=await sample(window);check(result.sixtyFps.frames>30,'60 FPS option renders frames')};if(i===1){window.webContents.forcefullyCrashRenderer();await until(()=>!find(),'visual crash cleaned up');check((await exec('window.__moonflowerQA.eclipseSnapshot()')).playing,'audio survives visual renderer crash')}else {await visualExec(window,"document.getElementById('exit').click()",true);await until(()=>!find(),'on-screen exit')}}
 window=await open({preset:'fusion',reducedMotion:false,fps:30})
 await sleep(500)
 const soakBaseline=app.getAppMetrics().map(p=>({pid:p.pid,type:p.type,cpu:p.cpu.percentCPUUsage,memory:p.memory}))
 const start=Date.now(),soak=[],interruptions=[]
 let hidden=0
 let previous=await sample(window)
 while(soak.length<120&&Date.now()-start<190000){
  await sleep(1000)
  const current=await sample(window)
  const focused=window.isFocused()
  if(current.visible) {
   soak.push(current)
   if(previous.visible&&(!current.playing||current.frames<=previous.frames))interruptions.push({phase:'visible frames',position:current.position,frames:current.frames,focused})
  } else if(focused) {
   interruptions.push({phase:'focused but occluded',position:current.position,frames:current.frames,throttled:window.webContents.backgroundThrottling})
  } else {
   hidden++
   if(!previous.visible&&current.frames!==previous.frames)interruptions.push({phase:'occluded renderer drew',frames:current.frames})
  }
  previous=current
 }
 result.soak={baseline:soakBaseline,seconds:120,elapsedMs:Date.now()-start,samples:soak.length,hidden,
  tracks:[...new Set(soak.map(s=>s.track))],first:soak[0],last:soak.at(-1),interruptions}
 check(soak.length===120&&!interruptions.length,'120 seconds of visible playback with rendering suspended during native occlusion')
 result.metrics.push({stage:'soak',sample:await sample(window),processes:app.getAppMetrics().map(p=>({pid:p.pid,type:p.type,cpu:p.cpu.percentCPUUsage,memory:p.memory}))})
 result.visualProcessId=window.webContents.getOSProcessId();await exec('window.electron.eclipseClose()');await until(()=>!find(),'final GPU window destroyed');await sleep(400);check((await exec('window.__moonflowerQA.eclipseSnapshot()')).playing,'playback after cleanup');result.cleanupProcesses=app.getAppMetrics().map(p=>({pid:p.pid,type:p.type,memory:p.memory}))
 const environment=await exec('window.electron.eclipseEnvironment()');result.displayChecks=[];for(const display of environment.displays){window=await open({preset:'orbit',desktop:false,display:display.id});await until(()=>window.isFullScreen(),'native fullscreen on selected display');result.displayChecks.push({id:display.id,bounds:window.getBounds(),fullscreen:window.isFullScreen()});check(result.displayChecks.at(-1).fullscreen&&String(require('electron').screen.getDisplayMatching(window.getBounds()).id)===display.id,'fullscreen display '+display.id);await exec('window.electron.eclipseClose()');await until(()=>!find(),'display window closed')}
 window=await open({preset:'orbit',desktop:true,display:'current'});await sleep(500);check(window.isVisible(),'desktop window created without permissions');await capture(window,'eclipse-desktop.png');result.captures.push('eclipse-desktop.png');result.desktop={windowVisible:true,actualFinderCompositing:'requires human check',displays:await exec('window.electron.eclipseEnvironment()')};await exec('window.electron.eclipseClose()');await until(()=>!find(),'desktop closed from main window');await exec("localStorage.setItem('moonflower-eclipse',JSON.stringify({...JSON.parse(localStorage.getItem('moonflower-eclipse')),preset:'fusion',desktop:false}))")
 result.persisted=await exec("JSON.parse(localStorage.getItem('moonflower-eclipse'))");check(result.persisted.preset==='fusion','preferences saved');result.ok=true
 }finally{if(!result.ok){try{result.failureSample=find()?await sample(find()):null;fs.writeFileSync(path.join(root,'logs','eclipse-failure-'+Date.now()+'.json'),JSON.stringify(result,null,2))}catch{}}await exec('window.electron.eclipseClose()');await exec('window.__moonflowerQA.stopScanPlayback()');main.webContents.setAudioMuted(false)}
 fs.writeFileSync(path.join(root,'logs/eclipse.json'),JSON.stringify(result,null,2));return result
}
