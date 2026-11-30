import {usePlayerStore} from '../src/store/player.js'
import {useDownloads} from '../src/store/downloads.js'
import {applyTheme,THEMES} from '../src/theme.js'
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
export async function show(view){
 applyTheme(THEMES.dark.vars,'dark');usePlayerStore.setState({showFullscreen:false,showLyricsFullscreen:false});useDownloads.setState({panelOpen:false})
 if(view==='Tonight'||view==='Open Music'){[...document.querySelectorAll('[data-main-navigation] [data-nav-label]')].find(a=>a.dataset.navLabel===view)?.click()}
 else if(view==='lyrics')usePlayerStore.setState({showLyricsFullscreen:true})
 else if(view==='fullscreen')usePlayerStore.setState({showFullscreen:true})
 else if(view==='downloads')useDownloads.setState({panelOpen:true})
 else if(view==='Settings')document.querySelector('[data-main-navigation] [data-nav-label="Settings"]')?.click()
 else [...document.querySelectorAll('button')].find(b=>b.textContent.trim()===view)?.click()
 await sleep(view==='fullscreen'?2200:700)
 if(view==='fullscreen'){for(let i=0;i<40;i++){const overlay=document.querySelector('[data-fullscreen-player-overlay]');if(overlay&&Number(getComputedStyle(overlay).opacity)>.99)break;await sleep(100)}}
 if(!document.body.innerText.includes('Moonflower'))throw Error('Moonflower wordmark missing')
 return {view,width:innerWidth,height:innerHeight,background:getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),horizontalOverflow:document.documentElement.scrollWidth>innerWidth,fullscreen:!!document.querySelector('[data-fullscreen-player-overlay]')}
}

export function prepare(cover){const track=usePlayerStore.getState().currentTrack;if(track)usePlayerStore.setState({currentTrack:{...track,artwork_path:cover,title:'A Quiet Orbit',artist:'Moonflower Sessions',album:'Nocturne / 001'}})}
