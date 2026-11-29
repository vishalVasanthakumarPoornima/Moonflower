// Generated review audio only; invoked exclusively by the packaged sandbox smoke.
const fs=require('fs'),path=require('path')
module.exports=async(win,root)=>{
 const dir=path.join(root,'data/review-scan'),db=require('./ipc/db').getDB()
 const saved=['music_folder','music_folders'].map(key=>({key,value:db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value}))
 fs.mkdirSync(dir,{recursive:true})
 const bytes=Buffer.alloc(4844);bytes.write('RIFF');bytes.writeUInt32LE(4836,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(48000,24);bytes.writeUInt32LE(96000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(4800,40)
 for(let i=0;i<2000;i++)fs.writeFileSync(path.join(dir,`Review ${i}.wav`),bytes)
 try{
 const result=await win.webContents.executeJavaScript(`(async()=>{
  await window.__moonflowerQA.startScanPlayback();const elapsedStart=performance.now();let maxIpcMs=0,maxRendererDelayMs=0,samples=0,playingSamples=0,last=performance.now();const timer=setInterval(()=>{const now=performance.now();maxRendererDelayMs=Math.max(maxRendererDelayMs,now-last-20);last=now;samples++;if([...document.querySelectorAll('audio')].some(a=>!a.paused&&a.currentTime>0))playingSamples++},20)
  try{window.__reviewScan=window.electron.scanFolder(${JSON.stringify(dir)});let clicked=false;for(let i=0;i<200;i++){const b=[...document.querySelectorAll('[aria-label="Library scan activity"] button')].find(b=>b.textContent==='Cancel');if(b){b.click();clicked=true;break}await new Promise(r=>setTimeout(r,10))}
  const cancelled=await window.__reviewScan;if(!clicked||!cancelled.cancelled)throw Error('Real scan Cancel control failed');await new Promise(r=>setTimeout(r,100));const retry=[...document.querySelectorAll('[aria-label="Library scan activity"] button')].find(b=>b.textContent==='Retry scan');if(!retry)throw Error('Retry missing');retry.click();for(let i=0;i<1800;i++){await new Promise(r=>setTimeout(r,20));const t=performance.now(),s=await window.electron.scanStatus();maxIpcMs=Math.max(maxIpcMs,performance.now()-t);if(!s.scanning&&s.done===2000){if(s.errors)throw Error('Review scan errors');if(playingSamples<5)throw Error('Playback did not advance concurrently with scanning');return {ok:true,cancel:true,retry:true,done:s.done,elapsedMs:performance.now()-elapsedStart,maxIpcMs,maxRendererDelayMs,samples,playingSamples,maxCommitMs:s.maxCommitMs}}}throw Error('Retry timed out')
  }finally{clearInterval(timer);window.__moonflowerQA.stopScanPlayback()}
 })()`,true)
 for(let i=0;i<2000;i++)if(!fs.readFileSync(path.join(dir,`Review ${i}.wav`)).equals(bytes))throw Error('Review source audio changed')
 return {...result,sourceBytesUnchanged:true}
 }finally{
  // Only owned generated rows/settings are changed; restore the review library roots.
  db.prepare('DELETE FROM tracks WHERE file_path LIKE ?').run(dir+'/%')
  for(const {key,value}of saved){if(value===undefined)db.prepare('DELETE FROM settings WHERE key=?').run(key);else db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)').run(key,value)}
  require('./libraryWatcher').watchLibraryRoots(JSON.parse(saved.find(s=>s.key==='music_folders')?.value||'[]'))
 }
}
