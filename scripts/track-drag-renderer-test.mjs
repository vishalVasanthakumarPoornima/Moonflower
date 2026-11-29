import React from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter} from 'react-router-dom'
import TrackList from '../src/components/TrackList.jsx'
import {LanguageProvider} from '../src/i18n.jsx'
import {api} from '../src/api.js'
import {usePlayerStore} from '../src/store/player.js'
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const check=(v,m)=>{if(!v)throw Error(m)}
async function until(fn,msg){for(let i=0;i<150;i++){if(await fn())return;await sleep(30)}throw Error(msg)}
const select=el=>{el.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));el.dispatchEvent(new MouseEvent('click',{bubbles:true,metaKey:true}))}
const drag=(el,type,dt,y=0)=>el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:dt,clientY:y,clientX:300}))
export async function run(){
 const snapshot=usePlayerStore.getState(),queue=snapshot.queue,current=snapshot.currentTrack
 const indexed=await api.getTracks({limit:100});const available=Array.isArray(indexed)?indexed:indexed.items
 const a=available.find(t=>t.title==='Tone A'),b=available.find(t=>t.title==='Tone B')
 check(a&&b,'drag fixtures indexed')
 const source=await api.createPlaylist('Drag source','guest');await sleep(5)
 const target=await api.createPlaylist('Drag target','guest')
 const sourceId=source.id||source,targetId=target.id||target
 let host,root
 try{
 for(const t of [a,b,a])await api.addToPlaylist(sourceId,t.id)
 window.dispatchEvent(new Event('lokal:refresh'))
 await until(()=>document.querySelector(`[data-playlist-drop="${targetId}"]`),'target in sidebar')
 host=document.createElement('div');host.style.cssText='position:fixed;left:250px;right:0;top:100px;height:400px;overflow:auto;z-index:900;background:black';document.body.append(host);root=createRoot(host)
 let tracks=await api.getPlaylistTracks(sourceId)
 const render=()=>root.render(React.createElement(MemoryRouter,null,React.createElement(LanguageProvider,null,React.createElement(TrackList,{tracks,playlistId:sourceId,reduceMotion:true,onReorder:async entries=>{const result=await api.reorderPlaylist(sourceId,entries);check(!result?.error,'reorder backend');tracks=await api.getPlaylistTracks(sourceId);render()}}))))
 render();await until(()=>host.querySelectorAll('[data-track-row]').length===3,'source mounted')
 const rows=()=>[...host.querySelectorAll('[data-track-row]')]
 select(rows()[0]);await sleep(30);select(rows()[2]);await until(()=>host.querySelectorAll('[aria-selected="true"]').length===2,'multi selection')
 let dt=new DataTransfer();drag(rows()[0],'dragstart',dt)
 const drop=document.querySelector(`[data-playlist-drop="${targetId}"]`)
 drag(drop,'dragover',dt);await sleep(30);check(drop.className.includes('ring-2'),'sidebar target feedback')
 drag(drop,'drop',dt);drag(drop,'drop',dt)
 await until(async()=>(await api.getPlaylistTracks(targetId)).length===2,'multi copy and repeated drop ignored')
 check((await api.getPlaylistTracks(targetId)).every(t=>t.id===a.id),'intentional duplicates copied')
 check((await api.getPlaylistTracks(sourceId)).length===3,'source membership unchanged')
 drag(rows()[0],'dragend',dt)
 // Drop a single B from the same source; default is copy, never move.
 dt=new DataTransfer();drag(rows()[1],'dragstart',dt);drag(drop,'drop',dt);drag(rows()[1],'dragend',dt)
 await until(async()=>(await api.getPlaylistTracks(targetId)).length===3,'single track copy')
 // Clear selection, drag the last A occurrence before the first.
 rows()[1].click();await sleep(30);const lastId=tracks[2].playlist_track_id
 dt=new DataTransfer();drag(rows()[2],'dragstart',dt)
 const box=rows()[0].getBoundingClientRect();drag(rows()[0],'dragover',dt,box.top+1);drag(rows()[0],'drop',dt,box.top+1)
 await until(async()=>(await api.getPlaylistTracks(sourceId))[0].playlist_track_id===lastId,'duplicate occurrence reorder')
 check((await api.getPlaylistTracks(sourceId)).length===3,'reorder preserves membership')
 // Canceled drag performs no mutation.
 dt=new DataTransfer();drag(rows()[0],'dragstart',dt);drag(rows()[0],'dragend',dt);drag(drop,'drop',dt)
 await sleep(50);check((await api.getPlaylistTracks(targetId)).length===3,'canceled drag ignored')
 check(usePlayerStore.getState().queue===queue&&usePlayerStore.getState().currentTrack===current,'drag leaves playback and queue unchanged')
 // Move two selected occurrences to the end using the mounted handlers.
 select(rows()[0]);await sleep(30)
 select(rows()[1]);await sleep(30)
 const moving=tracks.slice(0,2).map(t=>t.playlist_track_id),endRow=rows()[2],endBox=endRow.getBoundingClientRect()
 dt=new DataTransfer();drag(rows()[0],'dragstart',dt);drag(endRow,'dragover',dt,endBox.bottom-1);drag(endRow,'drop',dt,endBox.bottom-1)
 await until(async()=>JSON.stringify((await api.getPlaylistTracks(sourceId)).slice(1).map(t=>t.playlist_track_id))===JSON.stringify(moving),'multi occurrence reorder')
 await sleep(100)
 // Re-render as a generic library/album list: no reorder props needed to copy.
 root.render(React.createElement(MemoryRouter,null,React.createElement(LanguageProvider,null,React.createElement(TrackList,{key:'generic',tracks:[b],reduceMotion:true}))))
 await until(()=>rows().length===1,'generic library source')
 dt=new DataTransfer();drag(rows()[0],'dragstart',dt);drag(drop,'drop',dt);drag(rows()[0],'dragend',dt)
 await until(async()=>(await api.getPlaylistTracks(targetId)).length===4,'generic source copy')
 // Exercise mounted virtual window and continuous scrolling, then drop after its last row.
 let virtual=Array.from({length:5000},(_,i)=>({id:`drag-row-${i}`,playlist_track_id:i+10000,title:`Virtual ${i}`}))
 let virtualOrder=null
 root.render(React.createElement(MemoryRouter,null,React.createElement(LanguageProvider,null,React.createElement(TrackList,{key:'virtual',tracks:virtual,playlistId:'virtual',reduceMotion:true,onReorder:entries=>{virtualOrder=entries}}))))
 host.scrollTop=0;host.dispatchEvent(new Event('scroll'))
 await until(()=>rows().length>10,'virtual drag list mounted')
 const nativeSource=rows()[0]
 dt=new DataTransfer();drag(nativeSource,'dragstart',dt)
 const bottom=host.getBoundingClientRect().bottom
 drag(rows()[5],'dragover',dt,bottom-3)
 await until(()=>host.scrollTop>200,'continuous edge auto scroll')
 host.scrollTop=host.scrollHeight;host.dispatchEvent(new Event('scroll'))
 await until(()=>host.querySelector('[data-jump-index="4999"]'),'virtual last row mounted')
 check(nativeSource.isConnected,'virtual source remains mounted during drag')
 const last=host.querySelector('[data-jump-index="4999"]'),lastBox=last.getBoundingClientRect()
 drag(last,'dragover',dt,lastBox.bottom-1);drag(last,'drop',dt,lastBox.bottom-1)
 check(virtualOrder?.length===5000&&virtualOrder[4999].entryId===10000,'virtual end insertion preserves dragged occurrence')
 check(usePlayerStore.getState().queue===queue&&usePlayerStore.getState().currentTrack===current,'virtual drag leaves playback unchanged')
 return {genericSourceCopy:true,virtualRows:5000,edgeAutoScroll:true,endInsertion:true,singleCopy:true,multiCopy:true,sourceUnchanged:true,duplicateOccurrences:true,repeatedDropIgnored:true,insertionReorder:true,canceledDrag:true,hoverFeedback:true,queueUnchanged:true,input:'synthetic DOM DragEvents in real Electron, not physical mouse'}
 }finally{root?.unmount();host?.remove();await api.deletePlaylist(sourceId);await api.deletePlaylist(targetId);window.dispatchEvent(new Event('lokal:refresh'))}
}
