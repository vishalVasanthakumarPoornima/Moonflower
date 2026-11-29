import {api} from '../src/api.js'
import {usePlayerStore} from '../src/store/player.js'
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function until(fn,label){for(let i=0;i<150;i++){if(fn())return;await sleep(30)}throw Error(label)}
const check=(ok,label)=>{if(!ok)throw Error(label)}
export async function run({keepOpen=false}={}){
 const state=usePlayerStore.getState(),queue=state.queue,current=state.currentTrack
 const providers=api.onlineProviders,search=api.onlineSearch
 const rows=await api.getTracks({limit:100}),tracks=Array.isArray(rows)?rows:rows.items
 const track={...tracks.find(t=>t.title==='Tone A'),lossless:0,isrc:'USABC2400001'}
 let dialog
 try{
 api.onlineProviders=async()=>[{id:'a-0123456789',label:'Offline fixture source',addon:true}]
 api.onlineSearch=async()=>[{id:'first',provider:'a-0123456789',title:track.title,artist:track.artist,duration:track.duration,isrc:track.isrc,format:'FLAC',sample_rate:48000,bit_depth:24},{id:'second',provider:'a-0123456789',title:track.title,artist:track.artist,duration:track.duration,isrc:track.isrc,format:'ALAC'}]
 window.dispatchEvent(new CustomEvent('lokal:lossless-many',{detail:[track]}))
 await until(()=>[...document.querySelectorAll('[role="dialog"]')].some(d=>d.textContent.includes('Get 1 song in lossless')),'bulk review dialog')
 dialog=[...document.querySelectorAll('[role="dialog"]')].find(d=>d.textContent.includes('Get 1 song in lossless'))
 await until(()=>dialog.querySelector('select')?.options.length===2,'candidate choices')
 check(dialog.textContent.includes('provenance unverified'),'claim is distinct from provenance')
 check(dialog.textContent.includes('48 kHz')&&dialog.textContent.includes('24-bit'),'source quality evidence shown')
 check(dialog.querySelector('input[type="checkbox"]').checked,'matching ISRC/duration claim preselected')
 const select=dialog.querySelector('select');select.value='1';select.dispatchEvent(new Event('change',{bubbles:true}))
 await until(()=>!dialog.querySelector('input[type="checkbox"]').checked,'candidate adjustment resets approval')
 check(usePlayerStore.getState().queue===queue&&usePlayerStore.getState().currentTrack===current,'review leaves playback unchanged')
 return {offlineFixtureSource:true,reviewAlternatives:true,qualityEvidence:true,confidence:true,noProviderDownload:true,queueUnchanged:true}
 }finally{
 if(dialog&&!keepOpen)[...dialog.querySelectorAll('button')].find(b=>b.textContent==='Cancel')?.click()
 api.onlineProviders=providers;api.onlineSearch=search
 }
}
