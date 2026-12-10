import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import TrackList from '../src/components/TrackList.jsx'
import { LanguageProvider } from '../src/i18n.jsx'
import { api } from '../src/api.js'
import { useSearchStore } from '../src/store/search.js'
import { usePlayerStore } from '../src/store/player.js'
import { JUMP_TIMEOUT_MS } from '../src/trackJump.js'
const sleep = ms => new Promise(r=>setTimeout(r,ms))
const check = (ok,msg)=>{if(!ok)throw Error(msg)}
async function until(fn,label){for(let i=0;i<150;i++){if(fn())return;await sleep(30)}throw Error(label+' selected='+[...document.querySelectorAll('[aria-selected="true"]')].map(n=>n.getAttribute('data-jump-index')).join(',')+' mounted='+[...document.querySelectorAll('[data-jump-index]')].slice(0,2).map(n=>n.getAttribute('data-jump-index')).join(',')+' zebra='+!!document.querySelector('[data-jump-index="4200"]'))}
const key=(el,key,options={})=>el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}))
export function mountNativeJumpFixture(file) {
 const tracks = Array.from({length:5000}, (_, i) => ({id:`native-song-${i}`, title:`Song ${i}`, artist:'Navigation fixture', duration:12, file_path:file}))
 tracks[400].title = 'I Feel It Coming'
 tracks[1300].title = 'Feel It Again'
 tracks[4200].title = 'Féel—It'
 tracks[4830].title = 'Feel It'
 const host = document.createElement('div')
 host.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:auto;background:var(--color-surface)'
 document.body.append(host)
 const appRoot = document.getElementById('root')
 const oldDisplay = appRoot.style.display
 appRoot.style.display = 'none'
 const root = createRoot(host)
 const snapshot=usePlayerStore.getState()
 return {
  render(type, shuffle=false) {
   const context={type,id:'native-fixture',name:'Native keyboard fixture'}
   const rows=type==='playlist'?tracks.map((row,i)=>({...row,id:i===4830?tracks[4200].id:row.id,playlist_track_id:i+1})):tracks
   usePlayerStore.setState({shuffle,repeat:'all'})
   root.render(React.createElement(MemoryRouter,null,React.createElement(LanguageProvider,null,React.createElement(TrackList,{key:type,tracks:rows,context,reduceMotion:true}))))
   document.activeElement?.blur()
  },
  state() {
   const s=usePlayerStore.getState()
   return {generation:s.playbackGeneration,index:s.queueIndex,occurrence:s.currentTrack?.playlist_track_id,
    context:s.playbackContext?.type,queueLength:s.queue.length,order:[s.queue[400]?.title,s.queue[1300]?.title,s.queue[4200]?.title,s.queue[4830]?.title],
    playing:s.isPlaying,shuffle:s.shuffle,repeat:s.repeat,shuffleEntry:s.shuffleQueue[s.shuffleIndex]?.playlist_track_id,
    audio:[...document.querySelectorAll('audio')].some(a=>!a.paused&&a.readyState>=2&&a.currentTime>.15)}
  },
  remove() {
   root.unmount()
   host.remove()
   appRoot.style.display = oldDisplay
   usePlayerStore.setState(snapshot)
  },
 }
}
export async function run(){
 const snapshot=usePlayerStore.getState();const queue=snapshot.queue;const current=snapshot.currentTrack
 const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;z-index:9999;overflow:auto;background:black';document.body.append(host)
 const root=createRoot(host)
 const appRoot=document.getElementById('root');const display=appRoot.style.display
 let playlistId
 appRoot.style.display='none'
 try{
 const tracks=Array.from({length:5000},(_,i)=>({id:`phase3-row-${i}`,title:`Song ${i}`,artist:'Synthetic',duration:12}))
 tracks[4200].title='Zebra';tracks[4800].title='Zest'
 root.render(React.createElement(MemoryRouter,null,React.createElement(LanguageProvider,null,React.createElement(TrackList,{tracks,reduceMotion:true}))))
 await until(()=>host.querySelector('[data-jump-index]'),'list mounted')
 const list=host.querySelector('[tabindex="0"][aria-label^="Track list"]');document.activeElement?.blur()
 key(document.body,'z');await until(()=>host.querySelector('[data-jump-index="4200"][aria-selected="true"]'),'deep virtual jump selected')
 await sleep(100);const row=host.querySelector('[data-jump-index="4200"]');check(row.getBoundingClientRect().bottom>0&&row.getBoundingClientRect().top<innerHeight,'jump scrolls into view')
 key(list,'z');await until(()=>host.querySelector('[data-jump-index="4800"][aria-selected="true"]'),'cycle virtual match')
 // Start a fresh burst: virtualized cycle rendering can exceed the typing timeout under instrumentation.
 await sleep(JUMP_TIMEOUT_MS + 50);key(list,'z');key(list,'e');await until(()=>host.querySelector('[data-jump-index="4200"][aria-selected="true"]'),'progressive title')
 check(host.querySelectorAll('[data-jump-index]').length<500,'bounded virtual rows')
 host.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:-100}));host.scrollTop=0;host.dispatchEvent(new Event('scroll'));await until(()=>host.querySelector('[data-jump-index="0"]'),'manual scroll releases keyboard virtual window')
 check(usePlayerStore.getState().queue===queue&&usePlayerStore.getState().currentTrack===current,'navigation leaves queue and playback unchanged')
 const input=document.createElement('input');list.append(input);input.focus();key(input,'x');await sleep(30);check(document.activeElement===input,'text input unaffected');input.remove()
 const indexed=await api.getTracks({limit:100});const available=Array.isArray(indexed)?indexed:indexed.items
 const toneA=available.find(row=>row.title==='Tone A');const toneB=available.find(row=>row.file_path.endsWith('/Corrupt.flac'));check(toneA&&toneB,'tones for scoped playlist')
 const playlist=await api.createPlaylist('Phase 3 scoped acceptance','guest');playlistId=playlist.id || playlist
 await api.addToPlaylist(playlistId,toneA.id);await api.addToPlaylist(playlistId,toneA.id);await api.addToPlaylist(playlistId,toneB.id)
 root.unmount();host.remove();appRoot.style.display=display
 window.dispatchEvent(new Event('lokal:refresh'))
 await until(()=>[...document.querySelectorAll('button')].some(button=>button.textContent.includes('Phase 3 scoped acceptance')),'playlist sidebar refresh')
 ;[...document.querySelectorAll('button')].find(button=>button.textContent.includes('Phase 3 scoped acceptance')).click()
 await until(()=>document.querySelector(`[data-scoped-search="${playlistId}"]`),'playlist ready');await sleep(600)
 const beforeSearch=useSearchStore.getState().query
 document.activeElement?.blur()
 key(document.body,'c')
 const page=document.querySelector(`[data-playlist-id="${playlistId}"]`)
 await until(()=>page.querySelector('[data-jump-index="2"][aria-selected="true"]'),'ordinary page typing selects track without activating Global Search')
 key(document.body,'o');await sleep(40)
 check(page.isConnected&&page.querySelector('[data-track-jump-primary]').querySelectorAll('[data-jump-index]').length===3,'ordinary typing stays on playlist and does not filter')
 key(document.body,'/');await sleep(30)
 check(page.isConnected,'printable slash in a title must not open Global Search')
 check(useSearchStore.getState().query===beforeSearch,'Global Search query unchanged')
 await sleep(JUMP_TIMEOUT_MS + 50)
 const playing=usePlayerStore.getState().isPlaying
 key(document.body,' ',{code:'Space'})
 await until(()=>usePlayerStore.getState().isPlaying!==playing,'Space playback shortcut after jump timeout')
 key(document.body,' ',{code:'Space'})
 await until(()=>usePlayerStore.getState().isPlaying===playing,'Space restores playback')
 const modal=document.createElement('div');modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');document.body.append(modal)
 const modalKey=new KeyboardEvent('keydown',{key:'x',bubbles:true,cancelable:true});modal.dispatchEvent(modalKey)
 check(!modalKey.defaultPrevented,'dialog retains ordinary typing');modal.remove()
 document.activeElement?.blur();key(window,'f',{metaKey:true})
 await until(()=>document.querySelector(`input[data-scoped-search="${playlistId}"]`)===document.activeElement,'Cmd F focuses playlist search')
 const search=document.querySelector(`input[data-scoped-search="${playlistId}"]`)
 const currentList=()=>document.querySelector(`[data-scoped-search="${playlistId}"]`)?.closest('[aria-label^="Track list"]')
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set
 setter.call(search,'Corrupt');search.dispatchEvent(new Event('input',{bubbles:true}));search.dispatchEvent(new Event('change',{bubbles:true}))
 await until(()=>currentList()?.querySelectorAll('[data-jump-index]').length===1,'search filters playlist')
 key(search,'Escape');await until(()=>currentList()?.querySelectorAll('[data-jump-index]').length===3,'Escape restores duplicate playlist occurrences')
 check((await api.getPlaylistTracks(playlistId)).length===3,'search never changes membership')
 check(usePlayerStore.getState().queue===queue&&usePlayerStore.getState().currentTrack===current,'search leaves playback unchanged')
 document.activeElement?.blur();key(window,'k',{metaKey:true})
 await until(()=>!page.isConnected,'Cmd K intentionally opens Global Search')
 return {spacePlaybackShortcut:true,dedicatedGlobalSearch:true,ordinaryPageTyping:true,globalSearchNotActivated:true,dialogTypingProtected:true,scopedPlaylistSearch:true,escapeRestores:true,duplicatesRetained:true,virtualRows:5000,deepJump:true,cycle:true,progressive:true,scroll:true,editableUnaffected:true,queueUnchanged:true}
 }finally{if(host.isConnected){root.unmount();host.remove()}appRoot.style.display=display;if(playlistId)await api.deletePlaylist(playlistId)}
}
