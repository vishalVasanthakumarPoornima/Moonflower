import React from 'react'
import { createRoot } from 'react-dom/client'
import PlaybackSeek from '../src/components/PlaybackSeek.jsx'
// Run with launch-isolated.cjs --outer-sandbox-only --test=beta.
import { usePlayerStore as store } from '../src/store/player.js'
import { api } from '../src/api.js'
import { announceLyricsChanged } from '../src/lyricLine.js'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const check = (ok, message) => { if (!ok) throw Error(message) }
async function until(fn, label) { for (let i=0;i<200;i++) { if(fn())return; await sleep(50) } throw Error(label) }
const audio = () => { const s=store.getState(); return (s.activeAudioElement==='primary'?s.audioRef:s.cfAudioRef)?.current }
export async function run({music}) {
  await until(()=>store.getState().audioRef?.current,'audio mounted')
  check(!document.querySelector('[data-fullscreen-player-overlay]'),'fresh launch, fullscreen never mounted')
  await api.saveSettings({min_duration:'0',unsynced_auto_sync:'0'})
  await window.electron.scanFolder(music)
  const rows=await window.electron.getTracks({limit:100}), tracks=(rows.items||rows).filter(t=>/Tone [AB]\.wav$/.test(t.file_path))
  check(tracks.length===2,'two fixture songs')
  store.getState().setVolume(0)
  store.getState().setCrossfadeOptions({mode:'off',beforeEnd:0,gapless:false})
  const results=[]
  for(const [index,type] of ['lrc','txt','elrc'].entries()) {
    const track=tracks[index%2]
    await api.importLyrics(track.id,type==='txt'?'Plain first line\nPlain second line':type==='elrc'?'[00:00.00]<00:00.00>Word <00:01.00>first\n[00:03.00]<00:03.00>Word <00:05.00>second <00:07.00>ending':'[00:00.00]Sync first\n[00:03.00]Sync second',type)
    announceLyricsChanged(track.id)
    store.getState().playQueue(tracks,index%2)
    await until(()=>audio()?.currentTime>0.1&&!audio()?.paused,'playback advances')
    store.setState({showRightSidebar:true,sidePanelView:'lyrics',showFullscreen:false,showLyricsFullscreen:false})
    await sleep(200)
    const expand=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Expand Lyrics'))
    check(expand,'Expand Lyrics exists')
    const before=audio().currentTime
    expand.click()
    await until(()=>document.querySelector('[data-fullscreen-player-overlay]'),'sidebar expansion mounts lazy overlay')
    await until(()=>document.querySelector('[data-lyrics-auto-follow]')?.textContent.includes(type==='txt'?'Plain':type==='elrc'?'Word':'Sync'),'lyric format displayed')
    check(audio().currentTime>=before&&audio().currentTime<before+2,'expansion preserves playback position')
    store.getState().setProgressWithAudioUpdate(4)
    await sleep(1000)
    if(type!=='txt')check([...document.querySelectorAll('[aria-current="true"]')].some(el=>el.textContent.includes('second')),'active synchronized line follows playback '+JSON.stringify({type,time:audio().currentTime,progress:store.getState().progress,active:[...document.querySelectorAll('[aria-current="true"]')].map(el=>el.textContent),lyrics:[...document.querySelectorAll('[data-lyrics-auto-follow]')].map(el=>el.textContent)}))
    if(type==='txt')document.querySelector('[aria-label="Close expanded lyrics"]').click()
    else document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
    await until(()=>!store.getState().showLyricsFullscreen,'Escape closes lyrics')
    results.push({lyrics:type,positionPreserved:true})
  }
  store.setState({showRightSidebar:false})
  // Real DOM pointer handlers, including out-of-bounds movement. Native pointer
  // capture itself is separately exercised with webContents.sendInputEvent.
  for(const length of [12,7200])for(const playing of [false,true]) {
    const host=document.createElement('div');host.style.cssText='position:fixed;top:100px;left:100px;width:400px;z-index:99999';document.body.append(host)
    const root=createRoot(host),targets=[]
    function Harness(){const [value,setValue]=React.useState(length/2);return React.createElement(PlaybackSeek,{duration:length,progress:value,onSeek:next=>{targets.push(next);setValue(next)}})}
    root.render(React.createElement(Harness));await sleep(80)
    const bar=host.querySelector('[role="slider"]')
    check(bar&&bar.getBoundingClientRect().height>=28,'28px seek hit target')
    // Synthetic pointer IDs are not active browser pointers, so stub capture only.
    bar.setPointerCapture=()=>{};bar.hasPointerCapture=()=>false
    const r=bar.getBoundingClientRect(), event=(type,x,shift=false)=>bar.dispatchEvent(new PointerEvent(type,{pointerId:9,button:0,clientX:x,shiftKey:shift,bubbles:true}))
    event('pointerdown',r.left+r.width/2);event('pointermove',r.right+50);event('pointerup',r.right+50)
    check(Math.abs(targets[0]-length/2)<0.02*length&&targets.at(-1)===length,'click, captured drag and clamp '+JSON.stringify({length,targets,rect:{left:r.left,right:r.right,width:r.width}}))
    bar.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));await sleep(40)
    event('pointerdown',r.left+r.width/2,true);event('pointermove',r.left+r.width/2+1,true);event('pointercancel',r.left)
    check(Math.abs(targets.at(-1)-(length/r.width/10))<0.02,'fine drag bounded')
    await sleep(60)
    bar.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));await sleep(40)
    bar.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true,cancelable:true}));await sleep(40)
    check(Math.abs(targets.at(-1)-0.1)<0.001,'keyboard subsecond precision')
    root.unmount();host.remove()
    results.push({seek:length,playing,ok:true})
  }
  // Verify the real audio element, including pause state, at both lengths.
  const allTracks=rows.items||rows
  for(const track of [tracks[0],allTracks.find(t=>t.file_path.endsWith('/Long seek.wav'))]) {
    check(track,'real long fixture indexed')
    store.getState().playQueue([track])
    await until(()=>audio()?.readyState>=2&&audio()?.currentTime>0.05,'real seek fixture starts')
    for(const paused of [false,true]) {
      if(paused)store.getState().togglePlay()
      await sleep(100)
      const target=audio().duration*0.6
      store.getState().setProgressWithAudioUpdate(target)
      await until(()=>Math.abs(audio().currentTime-target)<1,'real audio seeks')
      check(audio().paused===paused,'seeking preserves pause/play state')
      results.push({actualAudioDuration:audio().duration,paused,seekTarget:target})
    }
  }
  store.setState({isPlaying:false,progress:3})
  return results
}
