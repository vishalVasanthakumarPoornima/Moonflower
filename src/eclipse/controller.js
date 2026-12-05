import {usePlayerStore} from '../store/player'
import {api} from '../api'
import {trackFullArtURL} from '../onlineTracks'
import {getAnalyser} from '../visualizers/audio'
import {readEclipse,saveEclipse} from './preferences'
let stop=null,opening=false
export function eclipseActive(){return !!stop}
export async function openEclipse(options) {
 if(opening)return false;opening=true;try{return await activate(options)}finally{opening=false}
}
async function activate(options) {
 stop?.();const bridge=window.electron;if(!bridge?.eclipseOpen)return false
 await bridge.eclipseClose();
 let live=true,visible=true,ready=false,timer,analyser,source,bytes,lastTrack,lyrics=null,art=null,sequence=0,previousBass=0,smoothed={bass:0,mid:0,high:0},lastTime=-1,sentLyrics,sentTrack,sentOptions
 let power=await bridge.eclipseEnvironment();const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const cleanups=[]
 stop=()=>{live=false;clearTimeout(timer);cleanups.forEach(fn=>fn?.());if(source&&analyser)try{source.disconnect(analyser)}catch{};analyser?.disconnect();stop=null;window.dispatchEvent(new CustomEvent('moonflower:eclipse-state',{detail:false}))}
 const setVisibility=value=>{
  if(visible===value)return
  visible=value
  clearTimeout(timer)
  if(visible&&ready)tick()
 }
 cleanups.push(bridge.onEclipse('closed',()=>stop?.()),bridge.onEclipse('visibility',setVisibility),bridge.onEclipse('power',value=>{power=value}),bridge.onEclipse('command',c=>{const state=usePlayerStore.getState();if(c.action==='preset'&&['orbit','theater','fusion'].includes(c.value)){options.preset=c.value;try{saveEclipse({...readEclipse(),preset:c.value})}catch{};return}if(c.action==='seek'&&Number.isFinite(c.value))state.setProgressWithAudioUpdate(Math.max(0,Math.min(state.duration||state.currentTrack?.duration||0,c.value)));else if(['togglePlay','next','prev'].includes(c.action))state[c.action]()}))
 const refresh=()=>{lastTrack=undefined};window.addEventListener('lokal:lyrics-changed',refresh);cleanups.push(()=>window.removeEventListener('lokal:lyrics-changed',refresh))
 const opened=await bridge.eclipseOpen(options).catch(()=>false);if(!opened||!live){stop?.();return false}
 window.dispatchEvent(new CustomEvent('moonflower:eclipse-state',{detail:true}))
 function tick(){
  if(!live||!visible)return
  const constrained=options.batterySaver&&(power?.battery||['serious','critical'].includes(power?.thermal))
  const fps=constrained?30:options.fps;timer=setTimeout(tick,usePlayerStore.getState().isPlaying?1000/fps:150)
  const s=usePlayerStore.getState(),track=s.currentTrack
  art=trackFullArtURL(track)
  if(track?.id!==lastTrack){lastTrack=track?.id;lyrics=null;art=trackFullArtURL(track);const seq=++sequence;if(track)api.getLyrics(track.id,track.title,track.artist,track.album,track.duration,track.file_path).then(value=>{if(live&&seq===sequence)lyrics=value}).catch(()=>{})}
  if(!analyser&&getAnalyser()){source=getAnalyser();analyser=source.context.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=0.65;source.connect(analyser);bytes=new Uint8Array(analyser.frequencyBinCount)}
  // This is a side branch: its output is unconnected and never changes the audio route.
  const audio=[...document.querySelectorAll('audio')].find(a=>!a.paused&&!a.ended)
  const playing=!!s.isPlaying&&!!audio,position=audio?.currentTime??s.progress??0
  const seeked=Math.abs(position-lastTime)>1.5;lastTime=position
  if(analyser&&playing)analyser.getByteFrequencyData(bytes);else bytes?.fill(0)
  const bands={bass:0,mid:0,high:0};if(bytes){for(const [key,lo,hi]of [['bass',30,250],['mid',250,4000],['high',4000,16000]]){let sum=0,n=0;for(let i=Math.max(1,Math.ceil(lo*2048/analyser.context.sampleRate));i<Math.min(bytes.length,Math.ceil(hi*2048/analyser.context.sampleRate));i++){sum+=(bytes[i]/255)**2;n++}bands[key]=n?Math.sqrt(sum/n):0}}
  for(const key of Object.keys(bands))smoothed[key]=playing&&!seeked?smoothed[key]+(bands[key]-smoothed[key])*.3:0
  const transient=playing&&!seeked?Math.max(0,smoothed.bass-previousBass):0;previousBass=smoothed.bass
  const spectrum=Array.from({length:96},(_,i)=>{if(!bytes||!playing||seeked)return 0;const from=Math.floor(Math.pow(i/96,2)*bytes.length*.7),to=Math.max(from+1,Math.floor(Math.pow((i+1)/96,2)*bytes.length*.7));let peak=0;for(let b=from;b<to;b++)peak=Math.max(peak,bytes[b]);return peak/255})
  const visualOptions={...options,fps,reducedMotion:options.reducedMotion||options.motion===0||reduced.matches,quality:constrained?'balanced':options.quality},optionKey=JSON.stringify(visualOptions),trackKey=JSON.stringify([track?.id,track?.title,track?.artist,art])
  const metadata={};if(lyrics!==sentLyrics){metadata.lyrics=lyrics;sentLyrics=lyrics}if(trackKey!==sentTrack){metadata.track=track?{id:track.id,title:track.title,artist:track.artist,art}:null;sentTrack=trackKey}if(optionKey!==sentOptions){metadata.options=visualOptions;sentOptions=optionKey}
  bridge.eclipseFrame({...metadata,playing,position,duration:s.duration||track?.duration||0,spectrum,bands:smoothed,transient,analysis:!!analyser&&playing})
 }
 ready=true
 tick();return true
}
export async function closeEclipse(){await window.electron?.eclipseClose();stop?.()}
