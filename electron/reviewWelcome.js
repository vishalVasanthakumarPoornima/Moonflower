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
  await win.webContents.executeJavaScript(`(async()=>{const click=text=>{const b=[...document.querySelectorAll('[data-moonflower-welcome] button')].find(b=>b.textContent===text);if(!b)throw Error(text+' missing');b.click()};click('Set up my library');await new Promise(r=>setTimeout(r,100));click('Start with an empty library');await new Promise(r=>setTimeout(r,200));if(document.querySelector('[data-moonflower-welcome]'))throw Error('Onboarding did not close');if(localStorage.getItem('lokal-onboarding-complete')!=='true')throw Error('Onboarding did not persist')})()`,true)
  await reload();await delay(500);if(await win.webContents.executeJavaScript(`!!document.querySelector('[data-moonflower-welcome]')`))throw Error('Completed onboarding reopened')
  return {ok:true,completionMarkerReset:true,emptyLibraryPath:true,persistsReload:true,nativeFolderPicker:false}
 }finally{for(const [key,value]of saved){if(value===undefined)db.prepare('DELETE FROM settings WHERE key=?').run(key);else db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)').run(key,value)}}
}
