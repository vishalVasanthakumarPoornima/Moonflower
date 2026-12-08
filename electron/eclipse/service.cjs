const path=require('node:path')
const {normalize,backgroundChoice,cinematicScenes}=require('./model.cjs')
function register(ipcMain,getMain,visualPacks){
 const {BrowserWindow,screen,powerMonitor,app}=require('electron');let window=null,owner=null,last=-Infinity,pending={},activeDisplay=null,openRequest=0
 let lastPlayerWindow=null,returnToScene=null
 const canSend=contents=>contents&&!contents.isDestroyed?.()&&!contents.isCrashed?.()
 const send=(channel,value)=>{if(canSend(owner))owner.send(channel,value)}
 const sendToScene=(channel,value)=>{
  if(window&&!window.isDestroyed()&&canSend(window.webContents))window.webContents.send(channel,value)
 }
 const authorized=e=>e.sender===getMain()?.webContents
 const destroy=target=>{if(target&&!target.isDestroyed())target.destroy()}
 const closing=new WeakMap()
 const closeWindow=target=>{
  if(!target||target.isDestroyed())return
  if(closing.has(target))return closing.get(target)
  if(process.platform!=='darwin'||!target.isFullScreen()){destroy(target);return}
  // AppKit's leave transition is asynchronous. A new fullscreen window
  // opened during the transition can fail to enter its Space.
  const done=new Promise(resolve=>{
   const finish=()=>destroy(target)
   const timeout=setTimeout(finish,2500)
   target.once('leave-full-screen',finish)
   target.once('closed',()=>{
    clearTimeout(timeout)
    target.removeListener('leave-full-screen',finish)
    resolve()
   })
  })
  closing.set(target,done)
  target.setFullScreen(false)
  return done
 }
 const close=()=>{openRequest++;return closeWindow(window)}
 async function resolveBackground(choice){
  const pack=choice.packId?await visualPacks?.read(choice.packId):null
  if(choice.packId&&!pack)return null
  const {scene,cinematic}=choice
  return {
   choice,
   options:{
    scene:pack?.scene||(cinematic&&!cinematicScenes.includes(scene)?'garden':scene),
    cinematic, design:pack?{colors:pack.colors,density:pack.density,drift:pack.drift}:null,
   },
  }
 }
 function sendBackground(target,error){
  if(target===window)sendToScene('eclipse:background',{choice:target.background.choice,error})
 }
 async function selectBackground(target,input,persist){
  if(!target?.background||target.isDestroyed()||closing.has(target))return false
  const revision=++target.backgroundRevision
  const choice=backgroundChoice(input)
  const background=choice&&await resolveBackground(choice).catch(()=>null)
  if(target!==window||target.isDestroyed()||closing.has(target)||revision!==target.backgroundRevision)return false
  if(!background){
   sendBackground(target,'This background is unavailable.')
   return false
  }
  target.background=background
  sendToScene('eclipse:options',{...target.visualOptions,...background.options})
  sendBackground(target)
  if(persist)send('eclipse:command',{action:'background',value:choice})
  return true
 }
 async function showBackgrounds(target){
  const directory=await visualPacks?.list().catch(()=>null)
  if(target!==window||target.isDestroyed())return
  const packs=(directory?.installed||[]).map(({id,colors})=>({
   id,colors,name:directory.available.find(record=>record.id===id)?.name||id,
  }))
  sendToScene('eclipse:background',{choice:target.background.choice,packs})
 }
 ipcMain.handle('eclipse:background',(e,choice)=>authorized(e)&&selectBackground(window,choice,false))
 ipcMain.handle('eclipse:environment',e=>{if(!authorized(e))return null;return {battery:powerMonitor.isOnBatteryPower(),thermal:powerMonitor.getCurrentThermalState?.(),displays:screen.getAllDisplays().map(d=>({id:String(d.id),label:d.label||`${d.size.width} × ${d.size.height}`}))}})
 ipcMain.handle('eclipse:open',async(e,raw)=>{
  if(!authorized(e))return false
  const options=normalize(raw);if(!options.enabled)return false
  const request=++openRequest
  await closeWindow(window)
  const choice=backgroundChoice({scene:options.scene,cinematic:options.cinematic,packId:raw?.packId})||
   backgroundChoice({...options,packId:null})
  const background=await resolveBackground(choice).catch(()=>null)||
   await resolveBackground({...choice,packId:null})
  if(request!==openRequest||e.sender.isDestroyed())return false
  owner=e.sender
  const display=screen.getAllDisplays().find(d=>String(d.id)===options.display)||screen.getDisplayMatching(getMain().getBounds());activeDisplay=display.id
  const desktop=options.desktop&&process.platform==='darwin'
  const next=new BrowserWindow({...display.bounds,show:false,frame:false,backgroundColor:'#04091a', ...(desktop?{type:'desktop',focusable:false,skipTaskbar:true}:{}),webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true}})
  window=next
  next.background=background
  next.backgroundRevision=0
  next.visualOptions=options
  next.eclipseDesktop=desktop
  next.eclipseEntered=!desktop&&process.platform!=='darwin'
  next.once('enter-full-screen',()=>{next.eclipseEntered=true})
  last=-Infinity
  pending={}
  const ownerGone=()=>closeWindow(next)
  owner.once('destroyed',ownerGone)
  owner.once('render-process-gone',ownerGone)
  next.once('closed',()=>{e.sender.removeListener('destroyed',ownerGone);e.sender.removeListener('render-process-gone',ownerGone)})
  const activity=value=>{if(window===next&&!next.isDestroyed()){sendToScene('eclipse:active',value);send('eclipse:visibility',value&&canSend(next.webContents))}}
  if(process.platform==='darwin'&&!desktop){
   // Chromium can keep the page occluded after a native Space transition.
   // Trust the key window while it is fullscreen, and return to normal
   // occlusion tracking as soon as it loses focus or leaves fullscreen.
   const updateThrottling=()=>{
    const contents=next.webContents
    if(!canSend(contents))return
    const throttle=!(next.isFullScreen()&&next.isFocused()&&next.isVisible()&&!next.isMinimized())
    if(contents.backgroundThrottling!==throttle)contents.backgroundThrottling=throttle
   }
   for(const event of ['enter-full-screen','leave-full-screen','focus','blur','show','hide','minimize','restore']){
    next.on(event,updateThrottling)
   }
  }
  next.on('hide',()=>activity(false));next.on('minimize',()=>activity(false));next.on('show',()=>activity(true));next.on('restore',()=>activity(true))
  next.webContents.setWindowOpenHandler(()=>({action:'deny'}));next.webContents.on('will-navigate',e=>e.preventDefault())
  next.on('closed',()=>{
   if(lastPlayerWindow===next)lastPlayerWindow=null
   if(returnToScene===next)returnToScene=null
   if(window===next){window=null;send('eclipse:closed');owner=null}
  })
  next.on('close',event=>{if(process.platform==='darwin'&&(closing.has(next)||next.isFullScreen())){event.preventDefault();closeWindow(next)}})
  next.webContents.on('render-process-gone',()=>{closeWindow(next)})
  try{await next.loadFile(path.join(__dirname,'index.html'))}catch(error){destroy(next);throw error}
  if(next.isDestroyed()||window!==next||request!==openRequest)return false
  sendToScene('eclipse:options',{...options,...background.options})
  sendBackground(next)
  if(desktop){next.setIgnoreMouseEvents(true);next.showInactive()}else {
   // Let the window manager own fullscreen and its Dock/Spaces transitions.
   next.show()
   next.setFullScreen(true)
   next.focus()
  }
  send('eclipse:visibility',true);return true
 })
 ipcMain.handle('eclipse:visibilityState',e=>e.sender===window?.webContents&&!window.isDestroyed()&&window.isVisible()&&!window.isMinimized())
 ipcMain.handle('eclipse:close',e=>{if(authorized(e))return close()})
 ipcMain.on('eclipse:frame',(e,frame)=>{
  if(!authorized(e)||!window||window.isDestroyed()||!frame)return
  const now=Date.now()
  if(now-last<12){
   // The renderer sends track, lyrics and options only when they change.
   // Keep those updates while dropping redundant audio-analysis samples.
   for(const key of ['track','lyrics','options'])if(Object.hasOwn(frame,key))pending[key]=frame[key]
   return
  }
  last=now
  const combined={...pending,...frame}
  if(combined.options){
   window.visualOptions=normalize(combined.options)
   combined.options={...window.visualOptions,...window.background.options}
  }
  sendToScene('eclipse:frame',combined)
  pending={}
 })
 // A queue request must not wait for PCM sampling or renderer visibility.
 ipcMain.on('eclipse:options',(e,options)=>{
  if(!authorized(e)||!window||window.isDestroyed())return
  delete pending.options
  window.visualOptions=normalize(options)
  sendToScene('eclipse:options',{...window.visualOptions,...window.background.options})
 })
 ipcMain.on('eclipse:queue',(e,queue)=>{if(authorized(e))sendToScene('eclipse:queue',queue)})
 ipcMain.on('eclipse:command',(e,command)=>{
  if(e.sender!==window?.webContents)return
  if(command?.action==='close')close()
  else if(command?.action==='backgrounds')void showBackgrounds(window)
  else if(command?.action==='background')void selectBackground(window,command.value,true)
  else if(['togglePlay','prev','next','seek','preset','shuffle','repeat','queuePage','queueRemove','queueMove'].includes(command?.action))send('eclipse:command',command)
 })
 ipcMain.on('eclipse:visible',(e,visible)=>{if(e.sender===window?.webContents)send('eclipse:visibility',!!visible)})
 const environment=()=>send('eclipse:power',{battery:powerMonitor.isOnBatteryPower(),thermal:powerMonitor.getCurrentThermalState?.()})
 powerMonitor.on('on-battery',environment);powerMonitor.on('on-ac',environment);powerMonitor.on('thermal-state-change',environment)
 screen.on('display-removed',()=>{if(window&&!screen.getAllDisplays().some(d=>d.id===activeDisplay))close()})
 screen.on('display-metrics-changed',(_,display)=>{if(window&&!window.isDestroyed()&&display.id===activeDisplay)window.setBounds(display.bounds)})
 // did-become-active also fires after Command+Tab, even with an existing
 // window. Reclaim the active Space only during an OS activation event.
 const restoreForeground=(restoreMinimized=false)=>{
  const target=window
  if(!target||target.isDestroyed()||target.eclipseDesktop||!target.eclipseEntered||!target.isFullScreen()||closing.has(target))return false
  if(target.isMinimized()&&!restoreMinimized)return false
  if(target.isMinimized())target.restore()
  if(!target.isVisible())target.show()
  if(!target.isFocused())target.focus()
  return true
 }
 if(process.platform==='darwin'){
  app.on('browser-window-focus',(_,focused)=>{
   if(focused===window||focused===getMain())lastPlayerWindow=focused
  })
  app.on('did-resign-active',()=>{
   returnToScene=window===lastPlayerWindow?window:null
  })
  app.on('did-become-active',()=>{
   if(returnToScene===window&&returnToScene)restoreForeground()
   returnToScene=null
  })
 }
 app.on('before-quit',()=>{openRequest++;destroy(window)})
 return {restoreForeground: restoreMinimized =>
  (lastPlayerWindow===window||!getMain()?.isVisible())&&restoreForeground(restoreMinimized)}
}
module.exports={register}
