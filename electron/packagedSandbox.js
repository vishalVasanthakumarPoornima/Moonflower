// Explicit opt-in packaged review only. The launcher supplies the existing
// outer Seatbelt policy; this bootstrap refuses to run without its boundary.
const fs=require('node:fs'),path=require('node:path')
function install(){
 const {app,session,safeStorage,shell,globalShortcut}=require('electron')
 if(!app.isPackaged)throw Error('Packaged review requires a packaged application')
 const project=process.env.MOONFLOWER_CHECKOUT_ROOT,root=process.env.MOONFLOWER_REVIEW_ROOT
 if(!project||root!==path.resolve(project,'../sandbox/moonflower-package')||fs.realpathSync(root)!==root)throw Error('Unexpected packaged review root')
 let denied=false;try{fs.readFileSync(path.resolve(project,'../isolation-canary.txt'))}catch(error){denied=error.code==='EPERM'||error.code==='EACCES'}
 if(!denied)throw Error('Outer filesystem isolation is required')
 const lock=JSON.parse(fs.readFileSync(path.join(root,'launch.lock'),'utf8'));if(lock.token!==process.env.MOONFLOWER_REVIEW_TOKEN)throw Error('Missing review launcher lock')
 app.requestSingleInstanceLock=()=>true
 process.env.LOKAL_ISOLATED='1';process.env.LOKAL_DATA_DIR=path.join(root,'data');process.env.PORT='19421'
 for(const [key,dir]of Object.entries({appData:'app-data',userData:'user-data',sessionData:'session',cache:'cache',temp:'tmp',logs:'logs',crashDumps:'crashes',downloads:'downloads',music:'music',videos:'videos'})){
  const target=path.join(root,dir);fs.mkdirSync(target,{recursive:true});app.setPath(key,target)
 }
 app.setAppLogsPath(path.join(root,'logs'))
 const exitLog=path.join(root,'logs/exit-trace.txt');fs.writeFileSync(exitLog,'review '+process.env.MOONFLOWER_REVIEW_TOKEN+'\n')
 const trace=value=>{try{fs.appendFileSync(exitLog,Date.now()+' '+value+'\n')}catch{}}
 for(const method of ['quit','exit','relaunch']){const original=app[method];app[method]=function(...args){trace(method+' '+JSON.stringify(args)+' '+new Error().stack);return original.apply(this,args)}}
 for(const event of ['before-quit','will-quit','window-all-closed'])app.on(event,()=>trace('event '+event))
 app.on('browser-window-created',(_,window)=>{window.on('close',()=>trace('window close '+window.id));window.on('closed',()=>trace('window closed '+window.id));window.webContents.on('render-process-gone',(_,details)=>trace('renderer gone '+JSON.stringify(details)))})
 process.on('exit',code=>trace('process exit '+code))
 const log=require('electron-log');log.transports.file.resolvePathFn=()=>path.join(root,'logs',log.transports.file.fileName||'moonflower.log')
 app.setAsDefaultProtocolClient=()=>false;app.removeAsDefaultProtocolClient=()=>false;app.setLoginItemSettings=()=>{}
 safeStorage.isEncryptionAvailable=()=>false
 for(const key of ['openExternal','openPath','trashItem'])shell[key]=async()=>{throw Error('External actions disabled in packaged review')}
 globalShortcut.register=()=>false;globalShortcut.registerAll=()=>{}
 app.commandLine.appendSwitch('disable-features','HardwareMediaKeyHandling')
 const http=require('node:http'),listen=http.Server.prototype.listen
 http.Server.prototype.listen=function(...args){if(Number(args[0])!==19421)throw Error('Unexpected review port');args[1]='127.0.0.1';return listen.apply(this,args)}
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.quit())
 if(process.env.MOONFLOWER_PACKAGE_SMOKE!=='1')return
 // Fixture provider is confined to the token-validated, offline smoke profile.
 // UI and the real license/integrity/write/index pipeline still execute.
 const openMusic=require('./openMusic'),registerOpenMusic=openMusic.register
 const bytes=fs.readFileSync(path.join(root,'music/Normal.flac'))
 const fixture={metadata:{title:'Owned Moonflower review audio',creator:'Moonflower generated fixtures',licenseurl:'https://creativecommons.org/publicdomain/zero/1.0/'},files:[{name:'owned-review.flac',size:bytes.length,md5:require('crypto').createHash('md5').update(bytes).digest('hex')}]}
 const fixtureFetch=async url=>new Response(String(url).includes('/metadata/')?JSON.stringify(fixture):bytes)
 openMusic.register=(ipc,app)=>registerOpenMusic(ipc,app,{inspectItem:id=>openMusic.inspect(id,{fetchImpl:fixtureFetch}),downloadFile:(id,name,folder)=>openMusic.download(id,name,folder,{fetchImpl:fixtureFetch})})

 let menuController
 const menuModule=require('./menuBar/controller'),createMenu=menuModule.createMenuBarController
 menuModule.createMenuBarController=options=>(menuController=createMenu(options))
 // The optional core soak adds two minutes after Eclipse's own two-minute soak
 // and the full appearance journey. Keep a bounded budget for both workloads.
 const runId=require('crypto').createHash('sha256').update(process.env.MOONFLOWER_REVIEW_TOKEN).digest('hex').slice(0,16)
 const visualProbe=process.env.MOONFLOWER_REVIEW_VISUAL_PROBE==='1'
 const activationProbe=process.env.MOONFLOWER_REVIEW_ACTIVATION_PROBE==='1'
 const reviewBudget=process.env.MOONFLOWER_REVIEW_SOAK==='1'?780000:360000
 const timer=setTimeout(()=>{fs.writeFileSync(path.join(root,'logs/smoke.json'),JSON.stringify({ok:false,runId,error:'timeout'}));app.exit(1)},reviewBudget)
 app.once('browser-window-created',(_,win)=>win.webContents.once('did-finish-load',async()=>{
  try{
   await new Promise(r=>setTimeout(r,1200))
   if(process.env.MOONFLOWER_REVIEW_BOOT_ONLY==='1'){const state={ok:true,bootOnly:true,runId,name:app.getName(),appPath:app.getAppPath(),nativeLoaded:typeof require(path.join(__dirname,'native',`audio-output.${process.platform}-${process.arch}.node`)).getDevices==='function'};if(!state.nativeLoaded)throw Error('Native module unavailable');fs.writeFileSync(path.join(root,'logs/smoke.json'),JSON.stringify(state,null,2));clearTimeout(timer);app.quit();return}
   if(visualProbe){
    await win.webContents.executeJavaScript(`(async()=>{await window.electron.saveSettings({min_duration:'0',auto_update:'0'});await window.electron.scanFolder(${JSON.stringify(path.join(root,'music'))})})()`,true)
    const details=await require('./reviewAdvancedVisuals')(win,root)
    fs.writeFileSync(path.join(root,'logs/smoke.json'),JSON.stringify({ok:details.ok,runId,visualProbe:true,details},null,2))
    clearTimeout(timer)
    app.quit()
    return
   }
   if(activationProbe){
    const run=script=>win.webContents.executeJavaScript(script,true)
    const probe=require('./reviewEclipseActivation')
    const check=process.env.MOONFLOWER_REVIEW_AUTOMATED_ACTIVATION==='1'?probe.automated:probe
    const details=await check({root,runId,main:win,
     open: display=>run(`window.__moonflowerQA.eclipseOpen(${JSON.stringify({enabled:true,display:String(display.id),scene:'garden'})})`),
     close: ()=>run('window.electron.eclipseClose()')})
    fs.writeFileSync(path.join(root,'logs/smoke.json'),JSON.stringify({ok:true,runId,activationProbe:true,details},null,2))
    clearTimeout(timer)
    app.quit()
    return
   }
   const onboarding=await require('./reviewWelcome')(win,root)
   const dbBefore=require('./ipc/db').getDB();const previous=dbBefore.prepare("SELECT value FROM settings WHERE key='moonflower_review_marker'").get()?.value
   const persistedTracks=dbBefore.prepare('SELECT COUNT(*) AS count FROM tracks').get().count
   const state=await win.webContents.executeJavaScript(`(async()=>{await window.electron.saveSettings({min_duration:'0',auto_update:'0',phone_remote_enabled:'0'});await window.electron.scanFolder(${JSON.stringify(path.join(root,'music'))});const result=await window.electron.getTracks({limit:100});const tracks=Array.isArray(result)?result:result.items;[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Library')?.click();return {title:document.title,tracks:tracks.length,body:document.body.innerText.includes('Moonflower'),userData:'isolated'}})()`)
   state.onboarding=onboarding
   const art=path.join(root,'data/artwork/rc-moonflower.png');fs.mkdirSync(path.dirname(art),{recursive:true});fs.copyFileSync(path.join(process.resourcesPath,'public/moonflower.png'),art);dbBefore.prepare("UPDATE tracks SET artwork_path=?,album='Midnight Signals',artist='Moonflower Sessions' WHERE file_path LIKE ?").run(art,path.join(root,'music')+'/%')
   state.runId=runId
   state.appPath=app.getAppPath();state.standalone=state.appPath.startsWith(root+'/standalone-');try{fs.readFileSync(path.join(project,'package.json'));state.checkoutReadable=true}catch{state.checkoutReadable=false}
   state.relaunch={previousMarker:previous||null,tracksBeforeScan:persistedTracks};dbBefore.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES ('moonflower_review_marker','phase5')").run()
   state.navigation=await win.webContents.executeJavaScript(`(async()=>{let found=false,foldersDefault=false;for(let i=0;i<40;i++){const button=document.querySelector('[data-tour="library"]')||[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Library');if(button){found=true;button.click()}await new Promise(r=>setTimeout(r,250));const folders=document.querySelector('[aria-label="Browse all songs"][aria-pressed="true"]');if(folders){foldersDefault=true;folders.click();await new Promise(r=>setTimeout(r,250))}if(document.querySelector('[data-track-row]'))return {found,foldersDefault,rows:true}}return {found,foldersDefault,rows:false,buttons:[...document.querySelectorAll('button')].slice(0,25).map(b=>b.textContent.trim()),main:document.querySelector('main')?.innerText.slice(0,200)}})()`,true)
   await win.webContents.executeJavaScript(`(()=>{document.querySelectorAll('audio').forEach(a=>a.muted=true);const row=document.querySelector('[data-track-row]');row?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));return !!row})()`,true)
   await new Promise(r=>setTimeout(r,1500))
   state.audio=await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('audio')).some(a=>!a.paused && a.currentTime>0)`)
   await win.webContents.executeJavaScript('window.electron.setMenuBarEnabled(true)')
   menuController.toggle();await new Promise(r=>setTimeout(r,1200))
   const popup=require('electron').BrowserWindow.getAllWindows().find(w=>w!==win&&w.webContents.getURL().endsWith('/menuBar/index.html'))
   if(!popup)throw Error('Menu-bar popup missing')
   state.menuBar=await popup.webContents.executeJavaScript(`(async()=>{const before=await window.lokalMenuBar.getState();const accepted=await window.lokalMenuBar.command({action:'togglePlay'});return {hasTrack:!!before.track,accepted}})()`,true)
   await new Promise(r=>setTimeout(r,350));state.menuBar.paused=await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('audio')).every(a=>a.paused)`)
   popup.showInactive();await new Promise(r=>setTimeout(r,500));try{fs.writeFileSync(path.join(root,'logs/packaged-menubar.png'),(await popup.webContents.capturePage()).toPNG())}catch(error){state.menuBar.captureError=error.message}
   state.scanReview=await require('./reviewScan')(win,root)
   if(!popup.isDestroyed())popup.hide();if(win.isMinimized())win.restore();win.show();win.focus()
   const apiURL=`http://127.0.0.1:${process.env.PORT}/api/settings`
   const anonymous=await fetch(apiURL),authenticated=await fetch(apiURL,{headers:{'x-api-key':process.env.API_KEY}})
   state.httpAccess={anonymousStatus:anonymous.status,authenticatedStatus:authenticated.status}
   if(anonymous.status!==401||authenticated.status!==200)throw Error('Embedded API access control failed')
   // A paired phone keeps scoped access without learning the desktop API key.
   const link=require('./link').getLink(),deviceId='moonflower_review_phone'
   dbBefore.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES ('phone_remote_enabled','1')").run()
   try{
    const pairing=await link.createPairing()
    const paired=await fetch(new URL('/api/remote/pair',apiURL),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code:pairing.code,deviceName:'Generated review phone',deviceId})})
    const credential=await paired.json()
    if(paired.status!==200||!credential.token)throw Error('Review phone pairing failed')
    const headers={'x-remote-token':credential.token}
    state.httpAccess.pairingStatus=paired.status
    state.httpAccess.pairedRemoteStatus=(await fetch(new URL('/api/remote/state',apiURL),{headers})).status
    state.httpAccess.pairedSettingsStatus=(await fetch(apiURL,{headers})).status
    link.revoke(deviceId)
    state.httpAccess.revokedRemoteStatus=(await fetch(new URL('/api/remote/state',apiURL),{headers})).status
    if(state.httpAccess.pairedRemoteStatus!==200||state.httpAccess.pairedSettingsStatus!==401||state.httpAccess.revokedRemoteStatus!==401)throw Error('Paired phone API scope/revocation failed')
   }finally{link?.revoke(deviceId);dbBefore.prepare("UPDATE settings SET value='0' WHERE key='phone_remote_enabled'").run()}
   state.formats=await win.webContents.executeJavaScript('window.__moonflowerQA.formatPlayback()',true)
   if(state.formats.some(f=>!f.ok))throw Error('Format playback failed: '+JSON.stringify(state.formats))
   if(process.env.MOONFLOWER_REVIEW_SOAK_ONLY==='1')state.focusedSoak=true
   else{state.quality=await win.webContents.executeJavaScript(`(async()=>{for(let i=0;i<50&&!window.__moonflowerQA;i++)await new Promise(r=>setTimeout(r,100));return window.__moonflowerQA.run()})()`,true)
   state.eclipse=await require('./reviewEclipse')(win,root)
   state.visuals=await require('./reviewVisuals')(win,root)
   if(process.env.MOONFLOWER_REVIEW_SOAK==='1')state.advancedVisuals=await require('./reviewAdvancedVisuals')(win,root)
   }
   if(process.env.MOONFLOWER_REVIEW_SOAK==='1'){const metrics=()=>app.getAppMetrics().map(p=>({type:p.type,cpu:p.cpu.percentCPUUsage,memory:p.memory}));state.soakBefore=metrics();state.soak=await win.webContents.executeJavaScript('window.__moonflowerQA.soak(120)',true);state.soakAfter=metrics()}
   state.theme=await win.webContents.executeJavaScript(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`)
   win.show();await new Promise(r=>setTimeout(r,500));try{fs.writeFileSync(path.join(root,'logs/packaged.png'),(await win.webContents.capturePage()).toPNG())}catch(error){state.captureError=error.message}
   const db=require('./ipc/db').getDB();state.databaseQuickCheck=db.pragma('quick_check',{simple:true});state.database=db.name;state.name=app.getName();state.nativeLoaded=typeof require(path.join(__dirname,'native',`audio-output.${process.platform}-${process.arch}.node`)).getDevices==='function';state.ok=(!state.standalone||!state.checkoutReadable)&&state.databaseQuickCheck==='ok'&&state.onboarding.ok&&(!state.soak||state.soak.ok)&&(state.focusedSoak||(state.eclipse.ok&&state.visuals.ok&&state.quality.ok))&&state.scanReview.ok&&state.menuBar.accepted&&state.menuBar.hasTrack&&state.menuBar.paused&&state.nativeLoaded&&state.body&&state.tracks>=2&&state.navigation.foldersDefault&&state.audio&&db.name===path.join(root,'data/lokal.db')
   fs.writeFileSync(path.join(root,'logs/smoke.json'),JSON.stringify(state,null,2));clearTimeout(timer);process.exitCode=state.ok?0:1;app.quit()
  }catch(error){clearTimeout(timer);let ui;try{ui=await win.webContents.executeJavaScript(`({dialogs:[...document.querySelectorAll('[role="dialog"]')].map(d=>({title:d.getAttribute('aria-label'),text:d.innerText.slice(0,250)})),focus:document.activeElement?.outerHTML?.slice(0,400),inert:document.getElementById('root')?.inert})`);fs.writeFileSync(path.join(root,'logs/failure.png'),(await win.webContents.capturePage()).toPNG())}catch{};fs.writeFileSync(path.join(root,'logs/smoke.json'),JSON.stringify({ok:false,runId,error:error.stack||error.message,ui}));app.exit(1)}
 }))
}
module.exports={install}
