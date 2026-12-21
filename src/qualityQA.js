import {usePlayerStore,useAppStore} from './store/player'
import {applyTheme,THEMES} from './theme'
import {useDownloads} from './store/downloads'
import {api} from './api'
const ownedTones=list=>list.filter(t=>/\/Tone [AB]\.wav$/.test(t.file_path)).sort((a,b)=>a.file_path.localeCompare(b.file_path))
const fixtureContext={type:'library-folder',id:'moonflower-owned-fixtures'}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const check=(v,label)=>{if(!v)throw Error(label)}
async function until(fn,label,timeout=10000){const end=performance.now()+timeout;while(performance.now()<end){if(await fn())return;await sleep(40)}throw Error('QA timeout: '+label)}
let archiveId=null,scanPlaybackSnapshot=null
const clickTitle=title=>{const b=document.querySelector(`[data-player-bar] button[title="${title}"]`);check(b,`${title} control`);b.click()}
const navigate=async label=>{const a=[...document.querySelectorAll('[data-main-navigation] [data-nav-label]')].find(a=>a.dataset.navLabel===label);check(a,label+' workspace');a.click();await sleep(700)}
export async function libraryNavigation() {
 const foldersActive = () => document.querySelector('[aria-label="Browse all songs"][aria-pressed="true"]')
 const openSongs = async () => {
  foldersActive().click()
  await until(() => document.querySelector('[aria-label="Search tracks"]'), 'manual Songs view')
 }
 await navigate('Library')
 await until(foldersActive, 'Library opens in Browse folders')
 await openSongs()
 localStorage.setItem('lokal-state-persistence-enabled', '1')
 localStorage.setItem('lokal-view-state-v1', JSON.stringify({ version: 1, values: {
  'library:mode': 'simple', 'library:browseMode': 'simple',
 } }))
 await navigate('Albums')
 await navigate('Library')
 await until(foldersActive, 'Library reopens in folders with existing settings')
 await openSongs()
 await until(() => document.querySelector('[data-track-row]'), 'fixture tracks are visible')
 return { found: true, foldersDefault: true, existingSettings: true, rows: true }
}
async function panels(page,results){for(const title of ['Queue','Lyrics']){usePlayerStore.setState({exclusiveSidePanels:true,showRightSidebar:false});clickTitle(title);await until(()=>document.querySelector('aside[aria-label="Now Playing"]'),title+' opens');await sleep(300);const panel=document.querySelector('aside[aria-label="Now Playing"]'),r=panel.getBoundingClientRect(),m=document.querySelector('.moon-workspace').getBoundingClientRect();check(r.height>200&&r.left>=m.right-2&&r.right<=innerWidth+2,`${page} ${title} visible`);check([...panel.querySelectorAll('[aria-pressed="true"]')].some(b=>b.textContent.trim()===title),title+' active tab');panel.querySelector('[aria-label="Close the side panel"]').click();await until(()=>!document.querySelector('aside[aria-label="Now Playing"]'),title+' closes');results.push({page,panel:title,ok:true})}}
export async function run(){
 const store=usePlayerStore,old=store.getState(),queue=old.queue,track=old.currentTrack,results=[]
 for(const page of ['Tonight','Library','Settings']){await navigate(page);await panels(page,results)}
 check(JSON.stringify(store.getState().queue.map(t=>t.id))===JSON.stringify(queue.map(t=>t.id))&&store.getState().currentTrack?.id===track?.id,'panels preserve queue and current track')
 await navigate('Library');const advanced=document.querySelector('[aria-label="Browse folders"]');if(advanced)advanced.click();await sleep(700);check(document.querySelector('[aria-label="Search folders and tracks"]'),'folder browser mode');await panels('Folders',results)
 const data=await api.getTracks({limit:100}),tracks=Array.isArray(data)?data:data.items,a=tracks.find(t=>t.file_path.endsWith('/Tone A.wav')),b=tracks.find(t=>t.file_path.endsWith('/Tone B.wav'));check(a&&b,'owned playback fixtures')
 if(window.electron.reviewMode){const saved=(await api.getPlaylists('guest')).find(p=>p.name==='Moonflower RC archive');archiveId=saved?.id;if(!archiveId){const p=await api.createPlaylist('Moonflower RC archive','guest');archiveId=p.id||p;for(const t of [a,a,b])await api.addToPlaylist(archiveId,t.id)}const savedTracks=await api.getPlaylistTracks(archiveId);check(savedTracks.length===3&&savedTracks[0].id===a.id&&savedTracks[1].id===a.id&&savedTracks[2].id===b.id,'persistent playlist occurrence order');results.push({playlistPersistence:true,presentAtLaunch:!!saved,duplicates:2,ok:true})}
 const playlist=await api.createPlaylist('RC listening journey','guest'),id=playlist.id||playlist
 try{
  await api.addToPlaylist(id,a.id);await api.addToPlaylist(id,a.id);await api.addToPlaylist(id,b.id)
  window.dispatchEvent(new CustomEvent('lokal:playlist-created',{detail:{playlistId:id}}));await until(()=>document.querySelector(`[data-playlist-id="${id}"]`),'playlist navigation');await panels('Playlist',results)
  const entries=await api.getPlaylistTracks(id);check((Array.isArray(entries)?entries:entries.items).length===3,'playlist duplicates preserved')
  // Real local-sidecar service and real audio clock; no mocked lyric response.
  await api.getLyrics(a.id,a.title,a.artist,a.album,a.duration,a.file_path,{refresh:true})
  await api.getLyrics(b.id,b.title,b.artist,b.album,b.duration,b.file_path,{refresh:true})
  store.getState().setVolume(0);store.getState().setCrossfadeOptions({mode:'off',beforeEnd:0,gapless:false});store.getState().playQueue([a,b],0,fixtureContext)
  store.setState({exclusiveSidePanels:true,showRightSidebar:false});clickTitle('Lyrics')
  const active=()=>document.querySelector('aside[aria-label="Now Playing"] [data-row][aria-current="true"]')?.textContent||''
  await until(()=>active().includes('Orbit A lavender sky'),'positive A lyric follows playback',8000)
  await until(()=>active().includes('Orbit A starlight chorus'),'positive A second transition',8000)
  clickTitle('Next');await until(()=>active().includes('Orbit B lavender sky'),'lyrics follow next track',8000)
  check(!document.querySelector('aside[aria-label="Now Playing"]').textContent.includes('Orbit A first light'),'no stale previous lyrics')
  results.push({positiveLyrics:true,realSidecars:true,realAudioClock:true,nextTrack:true,ok:true})
  usePlayerStore.setState({exclusiveSidePanels:false,showRightSidebar:false,showQueue:false,showLyricsPanel:false});clickTitle('Queue');await until(()=>document.querySelector('aside[aria-label="Listening queue"]'),'independent queue opens');await sleep(350);check(document.querySelector('.moon-queue').getBoundingClientRect().height>150,'independent queue visible');document.querySelector('[aria-label="Close queue"]').click();await until(()=>!document.querySelector('aside[aria-label="Listening queue"]'),'independent queue closes');clickTitle('Lyrics');await until(()=>document.querySelector('aside[aria-label="Track lyrics"]'),'independent lyrics opens');await sleep(350);check(document.querySelector('aside[aria-label="Track lyrics"]').textContent.includes('Orbit B'),'independent lyrics content');document.querySelector('[aria-label="Close lyrics"]').click();await until(()=>!document.querySelector('aside[aria-label="Track lyrics"]'),'independent lyrics closes');usePlayerStore.setState({exclusiveSidePanels:true});results.push({independentPanels:true,ok:true})

  clickTitle('Fullscreen');await until(()=>document.querySelector('[data-fullscreen-player-overlay]'),'fullscreen');await sleep(700);check(document.querySelector('[data-fullscreen-player-overlay]').getBoundingClientRect().width>=innerWidth-2,'fullscreen fills window');store.getState().switchFullscreenView('lyrics');await sleep(700);check(document.body.textContent.includes('Orbit B'),'fullscreen lyrics content');store.setState({showFullscreen:false,showLyricsFullscreen:false});await sleep(500);results.push({fullscreenLyrics:true,ok:true})
  // Exercise actual shared modal, keyboard containment, Escape, and focus restoration.
  clickTitle('Add to playlist');await until(()=>document.querySelector('[role="dialog"][aria-modal="true"]'),'playlist dialog');await sleep(200);const dialog=document.querySelector('[role="dialog"][aria-modal="true"]');check(dialog.contains(document.activeElement),'dialog receives focus');const focusable=[...dialog.querySelectorAll('button,input,a[href],[tabindex="0"]')].filter(n=>!n.disabled&&n.getClientRects().length);focusable.at(-1).focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));check(dialog.contains(document.activeElement)&&document.activeElement===focusable[0],'dialog traps Tab');document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await until(()=>!document.querySelector('[role="dialog"][aria-modal="true"]'),'Escape closes dialog');check(!document.getElementById('root').inert,'background restored');results.push({modalKeyboard:true,ok:true})
 }finally{await api.deletePlaylist(id);window.dispatchEvent(new Event('lokal:playlists-changed'));store.setState({queue,currentTrack:track,isPlaying:false,showFullscreen:false,showLyricsFullscreen:false})}
 if(window.electron.reviewMode){
  const settingsBefore=await api.getSettings();await navigate('Open Music');const input=document.querySelector('input[aria-label="Internet Archive item identifier"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'moonflower-owned-fixture');input.dispatchEvent(new Event('input',{bubbles:true}));await sleep(50);input.closest('form').querySelector('button').click();await until(()=>document.body.textContent.includes('Owned Moonflower review audio'),'review licensed fixture');[...document.querySelectorAll('main button')].find(b=>b.textContent==='Download').click();await until(()=>document.body.textContent.includes('Saved and added to your library.'),'real licensed fixture download',20000);check((await api.getSettings()).music_folder===settingsBefore.music_folder,'free download preserves library roots');useDownloads.setState({panelOpen:true});await sleep(200);check(document.querySelector('[aria-label="Open Music transfers"]').textContent.includes('complete'),'transfer desk receipt');useDownloads.setState({panelOpen:false});results.push({authorizedDownload:true,simulatedProvider:true,realUi:true,realFile:true,ok:true})
 }
 await navigate('Settings')
 for(const theme of ['dark','light','system']){[...document.querySelectorAll('.moon-settings-categories button')].find(b=>b.textContent.trim()==='Appearance')?.click();await sleep(100);const button=document.querySelector('[data-appearance="'+theme+'"]');check(button,'appearance control');button.click();await until(async()=>document.documentElement.dataset.appearance===theme&&(await api.getTheme()).theme===theme,'appearance saved');await navigate('Tonight');await navigate('Settings');check(document.documentElement.dataset.appearance===theme,'appearance survives Settings navigation');await sleep(150);check(document.documentElement.scrollWidth<=innerWidth,theme+' overflow');results.push({theme,ok:true})}
 [...document.querySelectorAll('.moon-settings-categories button')].find(b=>b.textContent.trim()==='Touch & privacy')?.click();await sleep(100);const diagnostics=await window.electron.exportDiagnostics();check(!/\/Users\/|ghost:\/\/|password|access_token/i.test(JSON.stringify(diagnostics)),'private diagnostics');const h=await window.electron.hapticsStatus();check(typeof h.available==='boolean','haptics capability status');if(!h.detected){const toggle=document.querySelector('[aria-label="Haptic Feedback"]');check(toggle&&toggle.disabled===!h.available,'haptic toggle matches bridge availability');if(h.available){const saved=await window.electron.hapticsEnable(true);check(saved.preference&&!saved.enabled,'haptics saves opt-in independently of detection');check((await api.getSettings()).haptic_feedback==='1','haptics opt-in written to database');check(!await window.electron.hapticsSelection(),'selection does not report a pulse without pressure evidence')}await window.electron.hapticsEnable(false);check((await api.getSettings()).haptic_feedback==='0','haptics disabled preference persisted')}results.push({diagnostics:true,haptics:{available:h.available,detected:!!h.detected},ok:true})
 store.setState({showRightSidebar:old.showRightSidebar,sidePanelView:old.sidePanelView,exclusiveSidePanels:old.exclusiveSidePanels});await appearance('dark')
 return {ok:true,results,physicalHardware:false}
}
export async function appearance(name){await navigate('Settings');[...document.querySelectorAll('.moon-settings-categories button')].find(b=>b.textContent.trim()==='Appearance')?.click();await until(()=>document.querySelector('button[data-appearance="'+name+'"]'),'appearance button');document.querySelector('button[data-appearance="'+name+'"]').click();await until(()=>document.documentElement.dataset.appearance===name&&document.querySelector('button[data-appearance="'+name+'"]').getAttribute('aria-pressed')==='true','appearance selection');await api.saveTheme(name,{})}
export async function soak(seconds=60){usePlayerStore.setState({showFullscreen:false,showLyricsFullscreen:false,showRightSidebar:false,showQueue:false,showLyricsPanel:false,exclusiveSidePanels:true});const s=usePlayerStore.getState();const data=await api.getTracks({limit:100});const list=Array.isArray(data)?data:data.items;const tracks=ownedTones(list);check(tracks.length>=2,'soak audio');s.setVolume(0);s.playQueue(tracks,0,fixtureContext);usePlayerStore.setState({repeat:'all'});let iterations=0,maxIpcMs=0,audioSamples=0;const heapBefore=performance.memory?.usedJSHeapSize;const trace=[];window.__moonflowerSoakTrace=trace;const snapshot=kind=>{const v=usePlayerStore.getState();trace.push({kind,at:performance.now(),playing:v.isPlaying,repeat:v.repeat,shuffle:v.shuffle,index:v.queueIndex,track:v.currentTrack?.id,queue:v.queue.map(t=>t.id),sleep:v.sleepTimerEndTime,audio:[...document.querySelectorAll('audio')].map(a=>({paused:a.paused,ended:a.ended,time:a.currentTime,ready:a.readyState,error:a.error?.code})),stack:new Error().stack});if(trace.length>40)trace.shift()};const originalPause=HTMLMediaElement.prototype.pause;HTMLMediaElement.prototype.pause=function(...args){snapshot('pause-call');return originalPause.apply(this,args)};const unsubscribe=usePlayerStore.subscribe((v,previous)=>{if(v.isPlaying!==previous.isPlaying)snapshot('playing-state')});const start=performance.now();try{while(performance.now()-start<seconds*1000){await navigate(iterations%2?'Tonight':'Library');const t=performance.now();await window.electron.scanStatus();maxIpcMs=Math.max(maxIpcMs,performance.now()-t);if([...document.querySelectorAll('audio')].some(a=>!a.paused&&a.currentTime>0))audioSamples++;clickTitle(iterations%2?'Queue':'Lyrics');await sleep(250);usePlayerStore.setState({showRightSidebar:false});iterations++}snapshot('final');check(usePlayerStore.getState().isPlaying&&audioSamples>=iterations*.8,'soak playback still active '+JSON.stringify({iterations,audioSamples,trace}));usePlayerStore.setState({isPlaying:false});return {ok:true,seconds,iterations,audioSamples,maxIpcMs,heapBefore,heapAfter:performance.memory?.usedJSHeapSize,physicalHardware:false}}finally{unsubscribe();HTMLMediaElement.prototype.pause=originalPause}}

export async function show(view){usePlayerStore.setState({showFullscreen:false,showLyricsFullscreen:false,showRightSidebar:false});useDownloads.setState({panelOpen:false});if(view==='Playlist'){check(archiveId,'review playlist exists');window.dispatchEvent(new CustomEvent('lokal:playlist-created',{detail:{playlistId:archiveId}}));await sleep(700)}else if(['Queue','Lyrics','Details'].includes(view)){await navigate('Library');if(view==='Details')usePlayerStore.setState({showRightSidebar:true,sidePanelView:'info'});else clickTitle(view)}else if(view==='Transfers'){useDownloads.setState({panelOpen:true})}else if(view==='Fullscreen'||view==='Fullscreen lyrics'){usePlayerStore.setState({showFullscreen:true});await sleep(700);const overlay=document.querySelector('[data-fullscreen-player-overlay]');if(view==='Fullscreen')overlay?.querySelector('[aria-label="Hide the lyrics"]')?.click();else overlay?.querySelector('[aria-label="Show the lyrics"]')?.click()}else await navigate(view);if(view==='Library'){const simple=document.querySelector('[aria-label="Browse all songs"]');simple?.click();await sleep(300)}await sleep(view.startsWith('Fullscreen')?1400:400);if(view.startsWith('Fullscreen')){const overlay=document.querySelector('[data-fullscreen-player-overlay]'),cover=overlay?.querySelector('[data-moon-sleeve]')?.getBoundingClientRect(),meta=overlay?.querySelector('[data-fullscreen-track-metadata]')?.getBoundingClientRect(),seek=overlay?.querySelector('[data-fullscreen-track-seekbar]')?.getBoundingClientRect();check(cover&&meta&&seek,'fullscreen geometry present');const label=overlay.querySelector('[data-fullscreen-track-metadata] button,[data-fullscreen-track-metadata] h2');check(label&&['rgb(255, 255, 255)','rgba(255, 255, 255, 0.85)'].includes(getComputedStyle(label).color),'fullscreen starlight text contrast '+(label&&getComputedStyle(label).color));check(seek.width>=250,'fullscreen seekbar remains usable');check(cover.right<=meta.left+2||cover.bottom<=meta.top+2,'sleeve and metadata do not overlap');check(Math.max(cover.bottom,meta.bottom,seek.bottom)<innerHeight,'fullscreen controls fit vertically')}return {view,contentWidth:innerWidth,contentHeight:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth,appearance:document.documentElement.dataset.appearance,resolvedAppearance:document.documentElement.dataset.theme}}

export async function startScanPlayback(){const before=usePlayerStore.getState();scanPlaybackSnapshot={queue:before.queue,currentTrack:before.currentTrack,queueIndex:before.queueIndex,repeat:before.repeat,playbackContext:before.playbackContext};const data=await api.getTracks({limit:100}),list=Array.isArray(data)?data:data.items;const tracks=ownedTones(list);check(tracks.length===2,'scan concurrent audio fixtures');const state=usePlayerStore.getState();state.setVolume(0);state.playQueue(tracks,0,fixtureContext);usePlayerStore.setState({repeat:'all'});await until(()=>[...document.querySelectorAll('audio')].some(a=>!a.paused&&a.currentTime>.1),'scan starts real playback')}
export function stopScanPlayback(){usePlayerStore.setState({...scanPlaybackSnapshot,isPlaying:false});scanPlaybackSnapshot=null}

// Generated-fixture playback for the separate Eclipse renderer; loaded only in review mode.
export async function eclipsePlayback(){const data=await api.getTracks({limit:100}),list=Array.isArray(data)?data:data.items,tracks=ownedTones(list);check(tracks.length===2,'Eclipse owned audio');document.querySelectorAll('audio').forEach(a=>a.muted=false);const state=usePlayerStore.getState();state.setVolume(.7);state.setCrossfadeOptions({mode:'off',beforeEnd:0,gapless:false});state.playQueue(tracks,0,fixtureContext);usePlayerStore.setState({repeat:'all'});await until(()=>[...document.querySelectorAll('audio')].some(a=>!a.paused&&a.currentTime>.1),'Eclipse real audio');return tracks.map(t=>t.id)}
export async function eclipseOpen(options){const {openEclipse}=await import('./eclipse/controller');const {readEclipse,saveEclipse}=await import('./eclipse/preferences');saveEclipse({...readEclipse(),...options});return openEclipse(readEclipse())}
export async function formatPlayback(){
 const data=await api.getTracks({limit:100}),tracks=Array.isArray(data)?data:data.items,results=[]
 for(const name of ['Format MP3.mp3','Format AAC.m4a','Format ALAC.m4a','Normal.flac','Tone A.wav']){
  const track=tracks.find(t=>t.file_path.endsWith('/'+name));check(track,'format fixture '+name)
  usePlayerStore.getState().playQueue([track],0,fixtureContext)
  try{await until(()=>[...document.querySelectorAll('audio')].some(a=>a.dataset.lokalTrackId===String(track.id)&&!a.dataset.lokalTrackPending&&!a.paused&&!a.error&&a.currentTime>.2),'decode '+name);results.push({name,ok:true})}
  catch(error){results.push({name,ok:false,error:error.message})}
 }
 usePlayerStore.setState({isPlaying:false});return results
}
export function eclipseSnapshot(){const s=usePlayerStore.getState();return {playing:s.isPlaying,track:s.currentTrack?.id,queue:s.queue.map(t=>t.id),volume:s.volume}}
export async function eclipseFixture(kind){const data=await api.getTracks({limit:100}),tracks=Array.isArray(data)?data:data.items;const track=tracks.find(t=>t.file_path.endsWith(kind==='flac'?'/Normal.flac':'/Tone A.wav'));check(track,'Eclipse fixture '+kind);if(kind==='words'){await api.importLyrics(track.id,'[00:00.00]<00:00.00>Moon <00:01.00>light <00:02.00>rises<00:03.00>\n[00:04.00]<00:04.00>Lavender <00:05.00>night<00:06.00>','elrc');window.dispatchEvent(new CustomEvent('lokal:lyrics-changed',{detail:{trackId:track.id}}))}usePlayerStore.getState().playQueue([{...track,...(kind==='flac'?{artwork_path:null,artwork_url:null}:{})}],0,fixtureContext);return track.id}

let eclipseArtSnapshot=null
export function eclipseArtwork(restore=false){const track=usePlayerStore.getState().currentTrack;if(typeof restore==='string'){usePlayerStore.setState({currentTrack:{...track,artwork_path:restore,artwork_url:null}});return track.id}if(restore){usePlayerStore.setState({currentTrack:{...track,...eclipseArtSnapshot}});eclipseArtSnapshot=null}else{eclipseArtSnapshot={artwork_path:track.artwork_path,artwork_url:track.artwork_url};usePlayerStore.setState({currentTrack:{...track,artwork_path:null,artwork_url:null}})}return track.id}

export async function visualStudio() {
 const sidebar=(label)=>{const link=document.querySelector(`[data-nav-label="${label}"]`);check(link,label+' navigation');link.click()}
 const {eclipseClose}=window.electron
 await eclipseClose()
 usePlayerStore.setState({showFullscreen:false,showLyricsFullscreen:false})
 await until(()=>!document.querySelector('[data-fullscreen-player-overlay]'),'main player fullscreen view closed')
 await eclipsePlayback()
 await eclipseFixture('words')
 sidebar('Lyric Studio')
 await until(()=>document.querySelectorAll('.studio-word').length>=2,'packaged Studio word timing')
 const studio=document.querySelector('.studio-header select')
 studio.value='map'
 studio.dispatchEvent(new Event('change',{bubbles:true}))
 await until(()=>document.querySelector('.studio-map'),'packaged map style')
 return {style:studio.value,words:document.querySelectorAll('.studio-word').length}
}
export async function playVisualSoak() {
 const data=await api.getTracks({limit:100})
 const track=(Array.isArray(data)?data:data.items).find(item=>item.file_path?.endsWith('/Moonflower render soak.wav'))
 check(track?.duration>=150,'continuous generated visual soak audio')
 const state=usePlayerStore.getState()
 state.setCrossfadeOptions({mode:'off',gapless:false})
 state.playQueue([track],0,fixtureContext)
 await until(()=>visualAudioClock().time>.2&&!visualAudioClock().paused,'continuous fixture playing')
 return track.id
}
export function visualAudioClock(){
 const state=usePlayerStore.getState()
 const audio=state.activeAudioElement==='cf'?state.cfAudioRef?.current:state.audioRef?.current
 return {track:state.currentTrack?.id,time:audio?.currentTime??0,paused:audio?.paused??true,readyState:audio?.readyState,ended:audio?.ended??false}
}
export async function visualAmbient(enabled) {
 const {updateAmbient}=await import('./ambient/controller')
 await updateAmbient({enabled,display:'all',palette:'fixed',color:'#b683ff',batterySaver:false})
 return enabled
}
