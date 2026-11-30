const fs=require('fs'),path=require('path')
const delay=ms=>new Promise(r=>setTimeout(r,ms))
module.exports=async(win,root)=>{
 const db=require('./ipc/db').getDB(),keys=['music_folder','music_folders'],saved=keys.map(key=>[key,db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value])
 const reload=()=>new Promise(resolve=>{win.webContents.once('did-finish-load',resolve);win.reload()})
 try{
  for(const key of keys)db.prepare('DELETE FROM settings WHERE key=?').run(key)
  await win.webContents.executeJavaScript(`localStorage.removeItem('lokal-onboarding-complete');localStorage.removeItem('lokal-post-onboarding-tour-shown')`)
  await reload();let found=false;for(let i=0;i<100;i++){await delay(50);found=await win.webContents.executeJavaScript(`!!document.querySelector('[data-moonflower-welcome]')`);if(found)break}if(!found)throw Error('Fresh onboarding missing')
  win.show();await delay(400);fs.writeFileSync(path.join(root,'logs/rc-welcome.png'),(await win.webContents.capturePage()).toPNG())
  // A reload can finish before the renderer's fresh welcome has settled.
  // Separate each activation and wait on its resulting state.
  const click=async text=>win.webContents.executeJavaScript(`(()=>{const b=[...document.querySelectorAll('[data-moonflower-welcome] button')].find(b=>b.textContent===${JSON.stringify(text)});if(!b)throw Error(${JSON.stringify(text)}+' missing');b.click()})()`,true)
  const until=async(code,label)=>{for(let i=0;i<100;i++){if(await win.webContents.executeJavaScript(code))return;await delay(50)}throw Error(label)}
  await until(`!![...document.querySelectorAll('[data-moonflower-welcome] button')].find(b=>b.textContent==='Set up my library')`,'fresh welcome first step')
  await click('Set up my library')
  await until(`!![...document.querySelectorAll('[data-moonflower-welcome] button')].find(b=>b.textContent==='Start with an empty library')`,'empty library choice')
  await click('Start with an empty library')
  await until(`!document.querySelector('[data-moonflower-welcome]')&&localStorage.getItem('lokal-onboarding-complete')==='true'`,'onboarding completion persisted')

  await reload();await delay(500);if(await win.webContents.executeJavaScript(`!!document.querySelector('[data-moonflower-welcome]')`))throw Error('Completed onboarding reopened')
  return {ok:true,completionMarkerReset:true,emptyLibraryPath:true,persistsReload:true,nativeFolderPicker:false}
 }finally{for(const [key,value]of saved){if(value===undefined)db.prepare('DELETE FROM settings WHERE key=?').run(key);else db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)').run(key,value)}}
}
