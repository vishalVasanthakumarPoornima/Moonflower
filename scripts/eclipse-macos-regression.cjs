// Real Cocoa presentation test, independent of personal library/settings.
// Usage: node scripts/eclipse-macos-regression.cjs /path/to/node/headers
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {spawn,execFileSync,spawnSync}=require('node:child_process')
if(process.platform!=='darwin')throw Error('macOS only')
if(process.argv.includes('--worker')) {
 const {app,BrowserWindow,ipcMain}=require('electron')
 const root=process.env.MOONFLOWER_PRESENTATION_TEST_ROOT
 app.setPath('userData',path.join(root,'profile'));app.disableHardwareAcceleration()
 app.whenReady().then(async()=>{
  const probe=require(path.join(root,'probe.node')),before=probe.read()
  const handles=new Map(),listeners=new Map()
  const main=new BrowserWindow({show:true,webPreferences:{sandbox:true}})
  app.focus({steal:true})
  require('../electron/eclipse/service.cjs').register({
   handle:(key,fn)=>{handles.set(key,fn);ipcMain.handle(key,fn)},
   on:(key,fn)=>{listeners.set(key,fn);ipcMain.on(key,fn)},
  },()=>main)
  const until=async(check,label)=>{
   const deadline=Date.now()+8000
   while(!check()){
    if(Date.now()>=deadline)throw Error(label)
    await new Promise(r=>setTimeout(r,50))
   }
  }
  const open=async options=>{
   await handles.get('eclipse:open')({sender:main.webContents},options||{})
   const window=BrowserWindow.getAllWindows().find(w=>w!==main)
   if(!options?.desktop)await until(()=>window.isFullScreen(),`native fullscreen did not enter after ${evidence.cycles} completed cycles`)
   return window
  }
  const restored=()=>until(()=>probe.read()===before,'original Cocoa presentation options did not return')
  const evidence={baseline:before,cycles:0}
  if(process.argv.includes('--legacy')) {const w=new BrowserWindow({show:false,frame:false});w.setSimpleFullScreen(true);w.destroy();fs.writeFileSync(path.join(root,'legacy.json'),JSON.stringify({before,after:probe.read()}));app.quit();return}
  if(process.argv.includes('--quit')) {await open();app.once('will-quit',()=>{assert.equal(probe.read(),before);fs.writeFileSync(path.join(root,'quit.json'),'true')});app.quit();return}
  if(process.argv.includes('--kill')) {await open();fs.writeFileSync(path.join(root,'kill-ready.json'),JSON.stringify({pid:process.pid,presentation:probe.read()}));return}
  for(let i=0;i<10;i++) {const w=await open();assert(w.isFullScreen());await handles.get('eclipse:close')({sender:main.webContents});await restored();evidence.cycles++}
  let w=await open();const closed=new Promise(r=>w.once('closed',r));w.close();await closed;await restored()
  w=await open();w.destroy();await restored();await new Promise(r=>setTimeout(r,750))
  w=await open();w.webContents.forcefullyCrashRenderer();await new Promise(r=>w.once('closed',r));await restored()
  w=await open({desktop:true});assert(w.isVisible());assert(!w.isFullScreen());await restored();handles.get('eclipse:close')({sender:main.webContents})
  await open();app.emit('before-quit',{preventDefault(){}});await restored();await new Promise(r=>setTimeout(r,750))
  await open();const gone=new Promise(r=>main.webContents.once('destroyed',r));main.destroy();await gone;await restored()
  evidence.ok=true;fs.writeFileSync(path.join(root,'native.json'),JSON.stringify(evidence));app.quit()
 }).catch(error=>{console.error(error);app.exit(1)})
} else {
 (async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'moonflower-presentation-'))
 const headers=process.argv[2];if(!headers)throw Error('Pass Electron include/node directory')
 execFileSync('clang++',['-shared','-fPIC','-undefined','dynamic_lookup','-framework','AppKit','-I',headers,path.join(__dirname,'fixtures/eclipse-presentation.mm'),'-o',path.join(root,'probe.node')])
 const prefs=()=>{const r=spawnSync('/usr/bin/defaults',['read','com.apple.dock','autohide'],{encoding:'utf8'});return {status:r.status,stdout:r.stdout}}
 const before=prefs(),electron=require('electron'),env={...process.env,MOONFLOWER_PRESENTATION_TEST_ROOT:root}
 delete env.ELECTRON_RUN_AS_NODE
 const start=extra=>spawn(electron,['--no-sandbox',__filename,'--worker',...extra],{env,stdio:['ignore','ignore','pipe']})
 const legacy=start(['--legacy']);legacy.stderr.resume();assert.equal(await new Promise(r=>legacy.once('exit',r)),0)
 const reproduction=JSON.parse(fs.readFileSync(path.join(root,'legacy.json')));assert.notEqual(reproduction.before,reproduction.after,'legacy destruction reproduces stale presentation flags')
 const normal=start([]);let errors='';normal.stderr.on('data',d=>errors+=d)
 const code=await new Promise(r=>normal.once('exit',r));assert.equal(code,0,errors)
 const evidence=JSON.parse(fs.readFileSync(path.join(root,'native.json')))
 const quit=start(['--quit']);quit.stderr.resume();assert.equal(await new Promise(r=>quit.once('exit',r)),0);assert.equal(fs.readFileSync(path.join(root,'quit.json'),'utf8'),'true')
 const killed=start(['--kill']);killed.stderr.resume()
 for(let i=0;!fs.existsSync(path.join(root,'kill-ready.json'));i++){if(i>200){killed.kill();throw Error('Kill worker timeout')}await new Promise(r=>setTimeout(r,50))}
 killed.kill('SIGKILL');await new Promise(r=>killed.once('exit',r))
 assert.deepEqual(prefs(),before,'Dock autohide preference unchanged after normal and abnormal exit')
 console.log(JSON.stringify({...evidence,legacyReproduction:reproduction,actualQuit:true,abnormalExit:'SIGKILL',dockPreferenceUnchanged:true,evidenceRoot:root},null,2))
 })().catch(e=>{console.error(e);process.exitCode=1})
}
