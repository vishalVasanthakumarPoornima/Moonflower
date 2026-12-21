import { api } from '../src/api.js'
import { usePlayerStore as store } from '../src/store/player.js'
import { readEclipse } from '../src/eclipse/preferences.js'
import { eclipseActive } from '../src/eclipse/controller.js'
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const check=(value,label)=>{if(!value)throw Error(label)}
async function until(fn,label){for(let i=0;i<200;i++){if(await fn())return;await sleep(40)}throw Error(label)}
export async function navigate(label){const button=document.querySelector(`[data-main-navigation] [data-nav-label="${label}"]`);check(button,'navigation '+label);button.click();await sleep(350)}
const select=(label,value)=>{const node=document.querySelector(`select[aria-label="${label}"]`);check(node,'select '+label);node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}))}
export async function checkLibraryDefault({ captureOnly = false } = {}) {
  await until(() => document.querySelector('[data-main-navigation]'), 'app mounted')
  await navigate('Library')
  await until(() => document.querySelector('[aria-label="Browse all songs"][aria-pressed="true"]'), 'library opens in Browse folders')
  await until(() => document.querySelector('[aria-label="Search folders and tracks"]'), 'folder search remains accessible')
  await until(() => document.querySelector('[aria-label="Sort folder tracks"]:not(:disabled)'), 'folder sorting remains accessible')
  if (captureOnly) {
    await sleep(700)
    check(document.querySelector('[aria-label="Browse all songs"][aria-pressed="true"]'), 'folder view is stable after the entrance transition')
    return
  }
  document.querySelector('[aria-label="Browse all songs"]').click()
  await until(() => document.querySelector('[aria-label="Search tracks"]'), 'Songs and song search remain accessible')
  await until(() => document.querySelector('[aria-label="Sort library"]:not(:disabled)'), 'song sorting remains accessible')
  document.querySelector('[aria-label="Browse folders"]').click()
  await until(() => document.querySelector('[aria-label="Search folders and tracks"]'), 'can return to folder browsing')
  document.querySelector('[aria-label="Browse all songs"]').click()
  localStorage.setItem('lokal-state-persistence-enabled', '1')
  localStorage.setItem('lokal-view-state-v1', JSON.stringify({ version: 1, values: {
    'library:mode': 'simple', 'library:browseMode': 'simple',
  } }))
  for (const label of ['Albums', 'Artists']) await navigate(label)
  await navigate('Library')
  await until(() => document.querySelector('[aria-label="Browse all songs"][aria-pressed="true"]'), 'reopening Library starts in folders with existing settings')
  return { foldersDefault: true, existingSettings: true, songs: true, albums: true, artists: true, search: true, sort: true }
}

export async function run({music,restart=false}){
 await until(()=>document.querySelector('[data-main-navigation]'),'app mounted')
 store.setState({showRightSidebar:false,showLyricsPanel:false,showQueue:false,showFullscreen:false,showLyricsFullscreen:false})
 if(document.querySelector('[aria-label="Expand sidebar"]'))document.querySelector('[aria-label="Expand sidebar"]').click()
 const results=[]
 check(!document.querySelector('.sidebar-account'),'desktop has no Moonflower account controls')
 const {useAppStore}=await import('../src/store/player.js')
 const previousUser=useAppStore.getState().user
 useAppStore.setState({user:{id:'local-first-audit',username:'Saved local identity'}})
 await sleep(80)
 check(!document.querySelector('.sidebar-account'),'legacy identity does not restore account controls')
 useAppStore.setState({user:previousUser})
 results.push('account-free desktop with guest and preserved legacy identity')

 // Remove only this harness's named fixtures from previous isolated runs.
 for(const playlist of await api.getPlaylists('guest'))if(playlist.name==='Interface review playlist')await api.deletePlaylist(playlist.id)
 window.dispatchEvent(new Event('lokal:playlists-changed'))
 check(!document.querySelector('.orbit-nav'),'one navigation surface')
 if(restart){const settings=await api.getSettings();check(settings.library_sort==='filename DESC'&&settings.library_folder_sort==='track_num DESC','SQLite choices survive application restart');check(readEclipse().scene==='lunar','Eclipse choices survive restart');results.push('application restart restored settings')}
 await navigate('Library')
 await until(()=>document.querySelector('[aria-label="Browse all songs"]'),'library opens in Browse folders')
 document.querySelector('[aria-label="Browse all songs"]').click()
 await until(()=>document.querySelector('[aria-label="Sort library"]:not(:disabled)'),'sort preferences loaded')
 if(restart){check(document.querySelector('[aria-label="Sort library"]').value==='filename','library selector restored');check(document.querySelector('[aria-label="Sort ascending"]'),'descending direction restored')}
 await api.saveSettings({min_duration:'0'})
 await window.electron.scanFolder(music)
 const dismiss=[...document.querySelectorAll('.scan-activity button')].find(b=>b.textContent==='Dismiss');dismiss?.click()
 select('Sort library','filename');await sleep(80)
 document.querySelector('[aria-label="Sort descending"]').click()
 await until(async()=>(await api.getSettings()).library_sort==='filename DESC','library order saved to SQLite')
 const rows=await api.getTracks({sort:'filename DESC',limit:500}), names=rows.map(t=>t.file_path.replaceAll('\\','/').split('/').pop().toLowerCase())
 check(names.every((name,i)=>i===0||names[i-1]>=name),'backend orders by filename, not folder path')
 document.querySelector('[aria-label="Browse folders"]').click();await sleep(150)
 select('Sort folder tracks','track_num');await sleep(80)
 document.querySelector('[aria-label="Sort descending"]').click()
 await until(async()=>(await api.getSettings()).library_folder_sort==='track_num DESC','folder order saved separately')
 await window.electron.scanFolder(music)
 check((await api.getSettings()).library_sort==='filename DESC','rescan preserves ordering')
 await navigate('Tonight');await navigate('Library')
 check(document.querySelector('[aria-label="Sort folder tracks"]').value==='track_num','folder selector survives navigation')
 document.querySelector('[aria-label="Browse all songs"]').click();await sleep(100)
 check(document.querySelector('[aria-label="Sort library"]').value==='filename','folder sorting does not change library sorting')
 await until(()=>document.querySelector('[data-track-row]')?.textContent.includes(rows[0].title),'visible track list follows saved backend ordering')
 results.push('library/folder ordering, both directions, SQLite, navigation and rescan')
 await navigate('Eclipse')
 select('Eclipse scene','lunar');select('Eclipse fps','60')
 check(!await eclipseActive(),'editing settings never activates Eclipse')
 const sections=[...document.querySelectorAll('.eclipse-preference-grid section')]
 check(sections.length===6,'six Eclipse settings groups')
 await navigate('Settings')
 check(!document.querySelector('[data-eclipse-settings]'),'Eclipse controls removed from general settings')
 const category=label=>{const button=[...document.querySelectorAll('.moon-settings-categories button')].find(b=>b.textContent.trim()===label);check(button,'settings category '+label);button.click()}
 category('Touch & privacy');await sleep(100)
 const diagnostics=document.querySelector('.advanced-diagnostics')
 check(diagnostics&&!diagnostics.open,'raw diagnostics collapsed by default')
 diagnostics.querySelector('summary').click()
 const exportButton=[...diagnostics.querySelectorAll('button')].find(b=>b.textContent.includes('Export diagnostics'))
 exportButton.click();await until(()=>diagnostics.querySelector('textarea'),'diagnostics preview/export retained')
 diagnostics.querySelector('summary').click()
 results.push('Eclipse edit without launch and collapsed diagnostics export')
 category('Appearance');await sleep(150)
 document.querySelector('[data-appearance="light"]').click();await sleep(200)
 check(document.documentElement.dataset.appearance==='light','light appearance retained')
 await until(()=>getComputedStyle(document.querySelector('[data-player-bar] button[title="Next"]')).color!=='rgb(255, 255, 255)','light transport color settles')
 const nextColor=getComputedStyle(document.querySelector('[data-player-bar] button[title="Next"]')).color
 const libraryColor=getComputedStyle(document.querySelector('[data-nav-label="Library"]')).color
 check(nextColor!=='rgb(255, 255, 255)'&&libraryColor!=='rgb(168, 178, 207)','light playback and navigation contrast '+JSON.stringify({nextColor,libraryColor,theme:document.documentElement.dataset.theme,muted:getComputedStyle(document.documentElement).getPropertyValue('--muted')}))
 document.querySelector('[data-appearance="dark"]').click();await sleep(150)
 await navigate('Library')
 const before=document.querySelector('[data-player-bar]').getBoundingClientRect()
 document.querySelector('[aria-label="Collapse sidebar"]').click();await sleep(300)
 const collapsed=document.querySelector('[data-main-navigation]')
 check(collapsed.getBoundingClientRect().width<=73,'single sidebar collapses')
 check(collapsed.querySelector('[data-nav-label="Library"]').title==='Library','collapsed navigation has named tooltips')
 const after=document.querySelector('[data-player-bar]').getBoundingClientRect()
 check(Math.abs(before.width-after.width)<1&&Math.abs(before.y-after.y)<1,'collapsing does not shift player')
 document.querySelector('[aria-label="Expand sidebar"]').click();await sleep(300)
 // New playlist uses the existing creation and persistence path.
 const previousIds=new Set((await api.getPlaylists('guest')).map(playlist=>playlist.id))
 document.querySelector('[aria-label="New playlist"]').click();await sleep(100)
 const name=document.querySelector('input[placeholder="Playlist name…"]')
 check(name,'create playlist input')
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set
 setter.call(name,'Interface review playlist');name.dispatchEvent(new Event('input',{bubbles:true}));await sleep(60)
 name.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
 let created
 await until(async()=>{created=(await api.getPlaylists('guest')).find(playlist=>playlist.name==='Interface review playlist'&&!previousIds.has(playlist.id));return !!created},'new playlist persisted')
 await until(()=>document.querySelector(`[data-playlist-drop="${created.id}"]`),'created playlist appears in sidebar')
 const owned=rows.find(track=>/Tone A\.wav$/.test(track.file_path));check(owned,'owned playlist fixture')
 await api.addToPlaylist(created.id,owned.id);await api.addToPlaylist(created.id,owned.id)
 check((await api.getPlaylistTracks(created.id)).length===2,'manual playlist duplicates preserved')
 await api.deletePlaylist(created.id);window.dispatchEvent(new Event('lokal:playlists-changed'))
 results.push('collapsed tooltips, stable player, existing playlist creation')
 const tracks=rows.filter(t=>/Tone [AB]\.wav$/.test(t.file_path));check(tracks.length===2,'owned audio fixtures')
 store.getState().setVolume(0);store.getState().setCrossfadeOptions({mode:'off',gapless:false,beforeEnd:0});store.getState().playQueue(tracks)
 await until(()=>store.getState().progress>.1,'playback intact')
 store.getState().togglePlay()
 return results
}
