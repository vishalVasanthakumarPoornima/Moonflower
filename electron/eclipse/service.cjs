const path=require('node:path')
function register(ipcMain,getMain){
 const {BrowserWindow,screen,powerMonitor,app}=require('electron');let window=null,owner=null,last=0,activeDisplay=null
 const send=(channel,value)=>{if(owner&&!owner.isDestroyed())owner.send(channel,value)}
 const authorized=e=>e.sender===getMain()?.webContents
 // Simple fullscreen changes NSApp presentation options, not Dock preferences.
 // Leave it while the native window still exists so Electron restores its snapshot.
 const restorePresentation=target=>{if(process.platform==='darwin'&&!target.isDestroyed()&&target.isSimpleFullScreen())target.setSimpleFullScreen(false)}
 const destroy=target=>{if(target&&!target.isDestroyed()){restorePresentation(target);target.destroy()}}
 const close=()=>destroy(window)
 ipcMain.handle('eclipse:environment',e=>{if(!authorized(e))return null;return {battery:powerMonitor.isOnBatteryPower(),thermal:powerMonitor.getCurrentThermalState?.(),displays:screen.getAllDisplays().map(d=>({id:String(d.id),label:d.label||`${d.size.width} × ${d.size.height}`}))}})
 ipcMain.handle('eclipse:open',async(e,raw)=>{
  if(!authorized(e))return false
  const options=require('./model.cjs').normalize(raw);if(!options.enabled)return false
  close();owner=e.sender
  const display=screen.getAllDisplays().find(d=>String(d.id)===options.display)||screen.getDisplayMatching(getMain().getBounds());activeDisplay=display.id
  const desktop=options.desktop&&process.platform==='darwin'
  const next=new BrowserWindow({...display.bounds,show:false,frame:false,backgroundColor:'#04091a', ...(desktop?{type:'desktop',focusable:false,skipTaskbar:true}:{}),webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true}})
  window=next
  next.on('close',()=>restorePresentation(next))
  const ownerGone=()=>destroy(next)
  owner.once('destroyed',ownerGone)
  owner.once('render-process-gone',ownerGone)
  next.once('closed',()=>{e.sender.removeListener('destroyed',ownerGone);e.sender.removeListener('render-process-gone',ownerGone)})
  const activity=value=>{if(!next.isDestroyed()){next.webContents.send('eclipse:active',value);send('eclipse:visibility',value)}}
  next.on('hide',()=>activity(false));next.on('minimize',()=>activity(false));next.on('show',()=>activity(true));next.on('restore',()=>activity(true))
  next.webContents.setWindowOpenHandler(()=>({action:'deny'}));next.webContents.on('will-navigate',e=>e.preventDefault())
  next.on('closed',()=>{if(window===next){window=null;send('eclipse:closed');owner=null}})
  next.webContents.on('render-process-gone',()=>{destroy(next)})
  next.webContents.on('before-input-event',(event,input)=>{if(input.key==='Escape'&&input.type==='keyDown'){event.preventDefault();next.close()}})
  try{await next.loadFile(path.join(__dirname,'index.html'))}catch(error){destroy(next);throw error}
  if(next.isDestroyed()||window!==next)return false
  next.webContents.send('eclipse:options',options)
  if(desktop){next.setIgnoreMouseEvents(true);next.showInactive()}else {if(process.platform==='darwin')next.setSimpleFullScreen(true);else next.setFullScreen(true);next.show();next.focus()}
  send('eclipse:visibility',true);return true
 })
 ipcMain.handle('eclipse:visibilityState',e=>e.sender===window?.webContents&&!window.isDestroyed()&&window.isVisible()&&!window.isMinimized())
 ipcMain.handle('eclipse:close',e=>{if(authorized(e))close()})
 ipcMain.on('eclipse:frame',(e,frame)=>{if(!authorized(e)||!window||window.isDestroyed()||Date.now()-last<12)return;last=Date.now();window.webContents.send('eclipse:frame',frame)})
 ipcMain.on('eclipse:command',(e,command)=>{if(e.sender!==window?.webContents)return;if(command?.action==='close')close();else if(['togglePlay','prev','next','seek','preset'].includes(command?.action))send('eclipse:command',command)})
 ipcMain.on('eclipse:visible',(e,visible)=>{if(e.sender===window?.webContents)send('eclipse:visibility',!!visible)})
 const environment=()=>send('eclipse:power',{battery:powerMonitor.isOnBatteryPower(),thermal:powerMonitor.getCurrentThermalState?.()})
 powerMonitor.on('on-battery',environment);powerMonitor.on('on-ac',environment);powerMonitor.on('thermal-state-change',environment)
 screen.on('display-removed',()=>{if(window&&!screen.getAllDisplays().some(d=>d.id===activeDisplay))close()})
 screen.on('display-metrics-changed',(_,display)=>{if(window&&!window.isDestroyed()&&display.id===activeDisplay)window.setBounds(display.bounds)})
 app.on('before-quit',close)
}
module.exports={register}
