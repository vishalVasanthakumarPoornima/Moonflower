// Exercised only under the token-validated packaged QA bootstrap.
const {app,BrowserWindow,screen} = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const wait = ms => new Promise(resolve=>setTimeout(resolve,ms))
async function until(check,label,ms=12000) {
 const deadline=Date.now()+ms
 while(Date.now()<deadline) {
  const result=await check()
  if(result)return result
  await wait(90)
 }
 throw Error('Packaged visuals: '+label)
}
module.exports=async (main,root)=>{
 const run=script=>main.webContents.executeJavaScript(script,true)
 const windows=kind=>BrowserWindow.getAllWindows().filter(w=>w!==main&&w.webContents.getURL().endsWith('/'+kind+'/index.html'))
 const capture=async (win,name)=>fs.writeFileSync(path.join(root,'logs',name),(await win.webContents.capturePage()).toPNG())
 main.show()
 main.focus()
 main.webContents.setAudioMuted(true)
 const clock=()=>run('window.__moonflowerQA.visualAudioClock()')
 const stats=()=>app.getAppMetrics().map(({type,cpu,memory})=>({type,cpu:cpu.percentCPUUsage,rss:memory.workingSetSize}))
 const stage=(name)=>console.log('[Visual soak]',name)
 const evidence={ok:false,baseline:[],samples:[]}
 const debuggerSession=main.webContents.debugger
 try{
  const studio=await run('window.__moonflowerQA.visualStudio()')
  await run("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
  await capture(main,'packaged-lyric-studio.png')
  const assets=await run('window.electron.visualPacks.list()')
  if(!assets?.ok||!assets.value.available.some(pack=>pack.id==='moonlit-glass'))throw Error('Packaged visual catalog missing')
  await run('window.__moonflowerQA.eclipsePlayback()')
  await run('window.__moonflowerQA.visualAmbient(true)')
  const displays=screen.getAllDisplays()
  const overlays=await until(()=>windows('ambient').length===displays.length&&windows('ambient'),'selected display windows')
  await until(async()=>{
   const live=await Promise.all(overlays.map(w=>w.webContents.executeJavaScript('window.ambientMetrics()')))
   return live.every((value,i)=>value.opacity>.04&&overlays[i].isVisible()&&!overlays[i].isFocusable())
  },'nonfocusable live overlays')
  await run('window.__moonflowerQA.visualAmbient(false)')
  await until(()=>windows('ambient').length===0,'ambient disabled')
  const track=await run('window.__moonflowerQA.playVisualSoak()')
  stage('continuous audio baseline started')
  for(let i=0;i<12;i++){
   await wait(1000)
   evidence.baseline.push({clock:await clock(),processes:stats()})
  }
  stage('opening WebGL with the same continuous audio track')
  debuggerSession.attach('1.3')
  await debuggerSession.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
  await run("window.__moonflowerQA.eclipseOpen({preset:'theater',scene:'garden',style:'kinetic',cinematic:true,fps:60,batterySaver:false,desktop:false,reducedMotion:false,motion:.8,packId:null,enabled:true})")
  const eclipse=await until(()=>windows('eclipse')[0],'3D Eclipse window')
  const sample=()=>eclipse.webContents.executeJavaScript('window.eclipseMetrics()')
  const first=await until(async()=>{
   const value=await sample()
   if(value.gpu?.error)throw Error(value.gpu.error)
   return value.backend==='webgl2'&&value.gpu.draws>40&&value.playing&&value.analysis&&!value.reduced&&value
  },'real GPU and PCM playback')
  await capture(eclipse,'packaged-umbra-garden.png')
  stage('WebGL soak started')
  const start=Date.now()
  let prev=first.frames
  let foreground=0
  while(foreground<120&&Date.now()-start<177000){
   await wait(1000)
   const value=await sample()
   const elapsed=Date.now()-start
   evidence.samples.push({elapsed,draws:value.frames-prev,chapter:value.gpu?.chapter,position:value.position,reduced:value.reduced,visible:value.visible,
    documentHidden:value.documentHidden,focused:eclipse.isFocused(),throttled:eclipse.webContents.backgroundThrottling,
    pcm:value.playing&&value.analysis,clock:await clock(),...(evidence.samples.length%10===0?{processes:stats()}:{} )})
   if(value.visible)foreground++
   prev=value.frames
  }
  const last=await sample()
  const {samples,baseline}=evidence
  const validClock=value=>value.track===track&&!value.paused&&!value.ended
  const continuous=baseline.every(s=>validClock(s.clock))&&samples.every(s=>validClock(s.clock))&&samples.at(-1).clock.time-baseline.at(-1).clock.time>=118
  const visible=samples.filter(s=>s.visible)
  const minSeparation=Math.min(...samples.filter((s,i)=>s.visible&&(i===0||samples[i-1].visible)).map(s=>s.draws))
  const stalled=samples.some(s=>s.focused&&!s.visible)
  const hiddenRendering=samples.some((s,i)=>!s.visible&&i>0&&!samples[i-1].visible&&s.draws>0)
  const chapters=new Set(visible.map(s=>s.chapter))
  evidence.summary={elapsedMs:Date.now()-start,continuous,foreground,stalled,hiddenRendering,displayCount:displays.length,samples:samples.length,minSeparation,
   fpsLimit:first.fpsLimit,frames:last.frames-first.frames,chapters:[...chapters],gpuTimes:last.gpu?.gpuTimes,frameTimes:last.frameTimes.slice(-600)}
  if(!chapters.has('passage')||!chapters.has('tide'))throw Error('The packaged cinematic soak never reached every scene')
  if(!continuous||foreground!==120||stalled||hiddenRendering||minSeparation<8||visible.filter(value=>value.pcm).length<visible.length*.93){
   throw Error('Packaged 3D playback soak stalled: '+JSON.stringify({continuous,minSeparation,hiddenSamples:samples.filter(s=>!s.visible).length}))
  }
  eclipse.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'})
  await until(()=>!windows('eclipse').length,'Escape exits packaged 3D scene')
  evidence.ok=true
  stage('WebGL soak completed')
  return {ok:true,studio,...evidence.summary}
 }finally{
  fs.writeFileSync(path.join(root,'logs','advanced-visual-soak.json'),JSON.stringify(evidence,null,2))
  if(debuggerSession.isAttached())debuggerSession.detach()
  await run('window.electron.eclipseClose()')
  await run('window.__moonflowerQA.visualAmbient(false)')
  await run('window.__moonflowerQA.stopScanPlayback()')
  main.webContents.setAudioMuted(false)
 }
}
