const path=require('node:path')
const {normalize,backgroundChoice,cinematicScenes}=require('./model.cjs')
function register(ipcMain,getMain,visualPacks,ambient){
 const {BrowserWindow,screen,powerMonitor,app}=require('electron');let window=null,owner=null,last=-Infinity,pending={},activeDisplay=null,openRequest=0
 let lastPlayerWindow=null,returnToScene=null,stopping=false,appActive=true,lastPlaying
 const closing=new WeakMap()
 const live=target=>!!target&&!target.isDestroyed()
 const canSend=contents=>contents&&!contents.isDestroyed?.()&&!contents.isCrashed?.()
 const mainContents=()=>{
  const main=getMain()
  if(stopping||!live(main))return null
  const contents=main.webContents
  return canSend(contents)?contents:null
 }
 const current=target=>!stopping&&target===window&&live(target)&&!closing.has(target)&&canSend(target.webContents)
 const presented=()=>current(window)&&window.eclipsePresented===true
 const view=target=>{
  const visible=!!(current(target)&&target.isVisible()&&!target.isMinimized())
  return {visible,focusedFullscreen:visible&&appActive&&!target.eclipseDesktop&&target.isFullScreen()&&target.isFocused()}
 }
 const send=(channel,value)=>{if(owner&&owner===mainContents())owner.send(channel,value)}
 const sendToScene=(channel,value)=>{
  if(current(window))window.webContents.send(channel,value)
 }
 const authorized=e=>!!e.sender&&e.sender===mainContents()
 const destroy=target=>{if(live(target))target.destroy()}
 const closeWindow=target=>{
  if(!live(target))return
  if(closing.has(target))return closing.get(target)
  if(returnToScene===target)returnToScene=null
  if(lastPlayerWindow===target)lastPlayerWindow=null
  if(process.platform!=='darwin'||!target.isFullScreen()){closing.set(target,undefined);destroy(target);return}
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
  if(!current(target))return false
  const revision=++target.backgroundRevision
  const choice=backgroundChoice(input)
  const background=choice&&await resolveBackground(choice).catch(()=>null)
  if(!current(target)||revision!==target.backgroundRevision)return false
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
  if(!current(target))return
  const packs=(directory?.installed||[]).map(({id,colors})=>({
   id,colors,name:directory.available.find(record=>record.id===id)?.name||id,
  }))
  sendToScene('eclipse:background',{choice:target.background.choice,packs})
 }
 ipcMain.handle('eclipse:state',e=>authorized(e)&&presented())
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
  if(request!==openRequest||!authorized(e))return false
  owner=e.sender
  const display=screen.getAllDisplays().find(d=>String(d.id)===options.display)||screen.getDisplayMatching(getMain().getBounds());activeDisplay=display.id
  const desktop=options.desktop&&process.platform==='darwin'
  const next=new BrowserWindow({...display.bounds,show:false,frame:false,backgroundColor:'#04091a', ...(desktop?{type:'desktop',focusable:false,skipTaskbar:true}:{}),webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true}})
  window=next
  next.background=background
  next.backgroundRevision=0
  next.visualOptions=options
  next.eclipseDesktop=desktop
  next.eclipsePresented=false
  last=-Infinity
  lastPlaying=undefined
  pending={}
  const contents=next.webContents,opener=e.sender
  const ownerGone=()=>{if(window===next)close()}
  opener.once('destroyed',ownerGone)
  opener.once('render-process-gone',ownerGone)
  let rendererVisible=true
  const activity=()=>{
   if(!current(next))return
   const state=view(next)
   // Native key-window ownership takes precedence over Chromium's occlusion
   // lag, but ordinary background and minimized windows retain throttling.
   if(process.platform==='darwin'&&!desktop&&contents.backgroundThrottling===state.focusedFullscreen)
    contents.backgroundThrottling=!state.focusedFullscreen
   sendToScene('eclipse:active',state)
   send('eclipse:visibility',state.visible&&(state.focusedFullscreen||rendererVisible))
  }
  next.eclipseActivity=activity
  next.reportVisibility=value=>{rendererVisible=value;const state=view(next);send('eclipse:visibility',state.visible&&(state.focusedFullscreen||value))}
  const present=()=>{
   if(!current(next)||next.eclipsePresented)return
   next.eclipsePresented=true
   send('eclipse:state',true)
   activity()
  }
  let entryTimeout,ownsFullscreen=false
  next.once('enter-full-screen',()=>{clearTimeout(entryTimeout);present()})
  next.on('leave-full-screen',()=>{
   // A real native exit ends the session. An occluded or minimized Space
   // stays active and is still eligible for Dock restoration.
   if(current(next)&&next.eclipsePresented&&!desktop)destroy(next)
  })
  for(const event of ['hide','minimize','show','restore','focus','blur'])next.on(event,activity)
  contents.setWindowOpenHandler(()=>({action:'deny'}));contents.on('will-navigate',e=>e.preventDefault())
  next.on('closed',()=>{
   clearTimeout(entryTimeout)
   if(ownsFullscreen)ambient?.setEclipseFullscreen(false)
   opener.removeListener('destroyed',ownerGone)
   opener.removeListener('render-process-gone',ownerGone)
   contents.removeListener('render-process-gone',rendererGone)
   if(lastPlayerWindow===next)lastPlayerWindow=null
   if(returnToScene===next)returnToScene=null
   if(window===next){window=null;send('eclipse:state',false);send('eclipse:closed');owner=null}
  })
  next.on('close',event=>{if(process.platform==='darwin'&&(closing.has(next)||next.isFullScreen())){event.preventDefault();closeWindow(next)}})
  const rendererGone=()=>closeWindow(next)
  contents.on('render-process-gone',rendererGone)
  try{await next.loadFile(path.join(__dirname,'index.html'))}catch(error){
   if(!current(next)||request!==openRequest||!authorized(e))return false
   closeWindow(next)
   throw error
  }
  if(!current(next)||request!==openRequest||!authorized(e))return false
  sendToScene('eclipse:options',{...options,...background.options})
  sendBackground(next)
  if(desktop){next.setIgnoreMouseEvents(true);next.showInactive();present()}else {
   // Let the window manager own fullscreen and its Dock/Spaces transitions.
   if(process.platform==='darwin'){
    ownsFullscreen=true
    ambient?.setEclipseFullscreen(true)
   }
   next.show()
   if(!current(next))return false
   next.setFullScreen(true)
   if(!current(next))return false
   next.focus()
   if(process.platform!=='darwin'&&next.isFullScreen())present()
   if(!next.eclipsePresented){
    entryTimeout=setTimeout(()=>{
     if(current(next)&&!next.eclipsePresented)closeWindow(next)
    },6000)
    entryTimeout.unref?.()
   }
  }
  if(!current(next))return false
  activity();return true
 })
 ipcMain.handle('eclipse:visibilityState',e=>current(window)&&e.sender===window.webContents?view(window):{visible:false,focusedFullscreen:false})
 ipcMain.handle('eclipse:close',e=>{if(authorized(e))return close()})
 ipcMain.on('eclipse:frame',(e,frame)=>{
  if(!authorized(e)||!current(window)||!frame)return
  const now=Date.now()
  if(now-last<12&&frame.playing===lastPlaying){
   // The renderer sends track, lyrics and options only when they change.
   // Keep those updates while dropping redundant audio-analysis samples.
   for(const key of ['track','lyrics','options'])if(Object.hasOwn(frame,key))pending[key]=frame[key]
   return
  }
  last=now
  lastPlaying=frame.playing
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
  if(!authorized(e)||!current(window))return
  delete pending.options
  window.visualOptions=normalize(options)
  sendToScene('eclipse:options',{...window.visualOptions,...window.background.options})
 })
 ipcMain.on('eclipse:queue',(e,queue)=>{if(authorized(e))sendToScene('eclipse:queue',queue)})
 ipcMain.on('eclipse:command',(e,command)=>{
  if(!current(window)||e.sender!==window.webContents)return
  if(command?.action==='close')close()
  else if(command?.action==='backgrounds')void showBackgrounds(window)
  else if(command?.action==='background')void selectBackground(window,command.value,true)
  else if(['togglePlay','prev','next','seek','preset','shuffle','repeat','queuePage','queueRemove','queueMove'].includes(command?.action))send('eclipse:command',command)
 })
 ipcMain.on('eclipse:visible',(e,visible)=>{if(current(window)&&e.sender===window.webContents)window.reportVisibility(!!visible)})
 const environment=()=>send('eclipse:power',{battery:powerMonitor.isOnBatteryPower(),thermal:powerMonitor.getCurrentThermalState?.()})
 powerMonitor.on('on-battery',environment);powerMonitor.on('on-ac',environment);powerMonitor.on('thermal-state-change',environment)
 const displayRemoved=()=>{if(current(window)&&!screen.getAllDisplays().some(d=>d.id===activeDisplay))close()}
 const displayChanged=(_,display)=>{if(current(window)&&window.eclipseDesktop&&display.id===activeDisplay)window.setBounds(display.bounds)}
 screen.on('display-removed',displayRemoved)
 screen.on('display-metrics-changed',displayChanged)
 // did-become-active also fires after Command+Tab, even with an existing
 // window. Reclaim the active Space only during an OS activation event.
 const restoreForeground=(target,restoreMinimized=false)=>{
  if(!current(target)||target.eclipseDesktop||!target.eclipsePresented||!target.isFullScreen())return false
  if(target.isMinimized()){
   if(!restoreMinimized)return false
   target.restore()
   if(!current(target))return false
  }
  if(!target.isVisible())target.show()
  if(!current(target))return false
  if(!target.isFocused())target.focus()
  return current(target)
 }
 const focused=(_,target)=>{
  if(current(target)||(live(target)&&target===getMain()))lastPlayerWindow=target
 }
 const resigned=()=>{
  appActive=false
  returnToScene=current(window)&&window===lastPlayerWindow?window:null
  if(current(window))window.eclipseActivity()
 }
 const activated=()=>{
  appActive=true
  const target=returnToScene
  returnToScene=null
  restoreForeground(target)
  if(current(window))window.eclipseActivity()
 }
 if(process.platform==='darwin'){
  app.on('browser-window-focus',focused)
  app.on('did-resign-active',resigned)
  app.on('did-become-active',activated)
 }
 function shutdown(){
  if(stopping)return
  if(canSend(owner))owner.send('eclipse:state',false)
  stopping=true
  openRequest++
  returnToScene=lastPlayerWindow=null
  app.off('browser-window-focus',focused)
  app.off('did-resign-active',resigned)
  app.off('did-become-active',activated)
  for(const event of ['on-battery','on-ac','thermal-state-change'])powerMonitor.off(event,environment)
  screen.off('display-removed',displayRemoved)
  screen.off('display-metrics-changed',displayChanged)
  const target=window
  window=owner=null
  pending={}
  return closeWindow(target)
 }
 return {shutdown,restoreForeground(restoreMinimized){
  const target=window
  if(!current(target))return false
  if(!target.eclipseDesktop&&!target.eclipsePresented)return true
  const main=getMain()
  return (lastPlayerWindow===target||!live(main)||!main.isVisible())&&restoreForeground(target,restoreMinimized)
 }}
}
module.exports={register}
