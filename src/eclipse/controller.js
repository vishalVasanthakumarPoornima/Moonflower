import {usePlayerStore} from '../store/player'
import {api} from '../api'
import {trackFullArtURL} from '../onlineTracks'
import {isStationTrack} from '../radio/stations'
import {acquireVisualAnalysis} from '../visualizers/visualAnalysis'
import {eclipsePreferencesChanged,readEclipse,saveEclipse} from './preferences'
import {audiblePCM,createMusicResponse} from './musicResponse.mjs'
let stop=null,opening=false
export async function eclipseActive(){return !!await window.electron?.eclipseState()}
export async function openEclipse(options) {
 if(opening)return false;opening=true;try{return await activate(options)}finally{opening=false}
}
async function activate(options) {
 stop?.();const bridge=window.electron;if(!bridge?.eclipseOpen)return false
 await bridge.eclipseClose();
 let live=true,visible=true,ready=false,timer,lastTrack,lyrics=null,art=null,sequence=0,lastTime=-1,sentLyrics,sentTrack,sentOptions
 const music=createMusicResponse()
 const background=({scene,cinematic,packId})=>({scene,cinematic,packId:packId??null})
 let power=await bridge.eclipseEnvironment();const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let analysis=null
 const cleanups=[]
 stop=()=>{live=false;clearTimeout(timer);cleanups.forEach(fn=>fn?.());analysis?.release();stop=null}
 const setVisibility=value=>{
  if(visible===value)return
  visible=value
  clearTimeout(timer)
  if(!visible){analysis?.release();analysis=null;music.reset()}
  if(visible&&ready)tick()
 }
 const pageSize=24
 let queueOffset=null,sentQueue,queueSnapshot=null,queueRevision=0
 const displayQueue=s=>s.shuffle&&s.shuffleQueue.length
  ? {rows:s.shuffleQueue,current:s.shuffleIndex} : {rows:s.queue,current:s.queueIndex}
 function updateQueue(state){
  if(queueOffset===null){queueSnapshot=null;return null}
  const {rows,current}=displayQueue(state)
  const start=Math.min(Math.max(0,rows.length-1),queueOffset)
  if(queueSnapshot?.rows===rows&&queueSnapshot.current===current&&queueSnapshot.start===start)return queueSnapshot.frame
  const entries=rows.slice(start,start+pageSize).map(({title,artist})=>({title:String(title||'Unknown title').slice(0,200),artist:String(artist||'').slice(0,160)}))
  const frame={start,total:rows.length,current,entries,revision:++queueRevision}
  queueSnapshot={rows,current,start,frame}
  return frame
 }
 function sendQueue(state){
  const queue=updateQueue(state)
  if(queue===sentQueue)return
  sentQueue=queue
  bridge.eclipseQueue(queue)
 }
 cleanups.push(usePlayerStore.subscribe((next,previous)=>{
  if(queueOffset!==null)sendQueue(next)
  if(ready&&visible&&(next.isPlaying!==previous.isPlaying||next.currentTrack?.id!==previous.currentTrack?.id||next.activeAudioElement!==previous.activeAudioElement)){
   clearTimeout(timer)
   tick()
  }
 }))
 function command(c){
  const state=usePlayerStore.getState()
  switch(c.action){
   case 'background':
    Object.assign(options,c.value)
    try{saveEclipse({...readEclipse(),...c.value})}catch{}
    break
   case 'preset':
    if(['orbit','theater','fusion'].includes(c.value)){
     options.preset=c.value
     try{saveEclipse({...readEclipse(),preset:c.value})}catch{}
    }
    break
   case 'seek': if(Number.isFinite(c.value))state.setProgressWithAudioUpdate(c.value);break
   case 'togglePlay': case 'next': case 'prev': state[c.action]();break
   case 'shuffle': state.toggleShuffle();break
   case 'repeat': state.toggleRepeat();break
   case 'queuePage':
    if(c.value===null)queueOffset=null
    else if(c.value==='current')queueOffset=Math.max(0,displayQueue(state).current)
    else if(Number.isSafeInteger(c.value)&&c.value>=0)queueOffset=c.value
    sendQueue(state)
    break
   case 'queueRemove': case 'queueMove': {
    const {rows,current}=displayQueue(state)
    const {index,to,revision}=c.value||{}
    if(!queueSnapshot||queueSnapshot.rows!==rows||queueSnapshot.current!==current||revision!==queueSnapshot.frame.revision)break
    const shown=i=>Number.isSafeInteger(i)&&i>=queueSnapshot.start&&i<queueSnapshot.start+pageSize&&i<rows.length
    if(!shown(index)||index<=current)break
    if(c.action==='queueRemove')state.removeFromQueue(rows[index].id,index)
    else if(shown(to)&&to>current&&Math.abs(to-index)===1)state.reorderQueue(index,to)
    break
   }
  }
 }
 cleanups.push(bridge.onEclipse('closed',()=>stop?.()),bridge.onEclipse('visibility',setVisibility),
  bridge.onEclipse('power',value=>{power=value}),bridge.onEclipse('command',command))
 const refresh=()=>{lastTrack=undefined};window.addEventListener('lokal:lyrics-changed',refresh);cleanups.push(()=>window.removeEventListener('lokal:lyrics-changed',refresh))
 const opened=await bridge.eclipseOpen(options).catch(()=>false);if(!opened||!live){stop?.();return false}
 const preferencesChanged=()=>{
  const next=background(readEclipse())
  if(JSON.stringify(next)===JSON.stringify(background(options)))return
  Object.assign(options,next)
  bridge.eclipseBackground(next).catch(()=>{})
 }
 window.addEventListener(eclipsePreferencesChanged,preferencesChanged)
 cleanups.push(()=>window.removeEventListener(eclipsePreferencesChanged,preferencesChanged))
 function frameRate(){
  return options.batterySaver&&(power?.battery||['serious','critical'].includes(power?.thermal))?Math.min(30,options.fps||30):options.fps||30
 }
 function visualOptions(){
  const fps=frameRate()
  const constrained=options.batterySaver&&(power?.battery||['serious','critical'].includes(power?.thermal))
  const reduce=options.motionPreference==='full'?false:options.motionPreference==='system'?reduced.matches:
   options.motionPreference==='reduced'||options.reducedMotion||reduced.matches
  return {...options,fps,reducedMotion:reduce||options.motion===0,quality:constrained?'balanced':options.quality}
 }
 const motionChanged=()=>bridge.eclipseOptions(visualOptions())
 reduced.addEventListener('change',motionChanged)
 cleanups.push(()=>reduced.removeEventListener('change',motionChanged))
 function tick(){
  if(!live||!visible)return
  const fps=frameRate();timer=setTimeout(tick,usePlayerStore.getState().isPlaying?1000/fps:150)
  const s=usePlayerStore.getState(),track=s.currentTrack
  art=trackFullArtURL(track)
  if(track?.id!==lastTrack){music.reset();lastTrack=track?.id;lyrics=null;art=trackFullArtURL(track);const seq=++sequence;if(track)api.getLyrics(track.id,track.title,track.artist,track.album,track.duration,track.file_path).then(value=>{if(live&&seq===sequence)lyrics=value}).catch(()=>{})}
  const current=s.activeAudioElement==='cf'?s.cfAudioRef?.current:s.audioRef?.current
  const audio=isStationTrack(track)||(current?.dataset.lokalTrackId===String(track?.id)&&!current.dataset.lokalTrackPending)?current:null
  const external=s.castActive||track?.atmosNative
  const playing=!!s.isPlaying,decoding=playing&&!external&&!!audio&&!audio.paused&&!audio.ended&&audio.readyState>=2
  const position=(external?s.progress:audio?.currentTime??s.progress)??0
  const seeked=Math.abs(position-lastTime)>1.5;lastTime=position
  if(decoding)analysis||=acquireVisualAnalysis({preVolume:true})
  else if(analysis){analysis.release();analysis=null}
  const sample=seeked?null:analysis?.sample(s.activeAudioElement),bytes=sample?.data
  const hasPCM=audiblePCM(sample)
  const signal=hasPCM?'live':!playing?(track?'paused':'idle'):external?'unavailable':sample?'quiet':'waiting'
  const {bands,energy,dynamics,beat,onset}=music.update(sample,position)
  const spectrum=Array.from({length:96},(_,i)=>{if(!bytes||!playing||seeked)return 0;const from=Math.floor(Math.pow(i/96,2)*bytes.length*.7),to=Math.max(from+1,Math.floor(Math.pow((i+1)/96,2)*bytes.length*.7));let peak=0;for(let b=from;b<to;b++)peak=Math.max(peak,bytes[b]);return peak/255})
  const currentOptions=visualOptions(),optionKey=JSON.stringify(currentOptions),trackKey=JSON.stringify([track?.id,track?.title,track?.artist,art])
  const metadata={};if(lyrics!==sentLyrics){metadata.lyrics=lyrics;sentLyrics=lyrics}if(trackKey!==sentTrack){metadata.track=track?{id:track.id,title:track.title,artist:track.artist,art}:null;sentTrack=trackKey}if(optionKey!==sentOptions){metadata.options=currentOptions;sentOptions=optionKey}
  bridge.eclipseFrame({...metadata,playing,position,duration:s.duration||track?.duration||0,seekable:!external&&!!audio&&!isStationTrack(track)&&audio.readyState>0,shuffle:s.shuffle,repeat:s.repeat,spectrum,bands,energy,dynamics,transient:beat,onset,analysis:hasPCM,signal,rms:sample?.rms??null})
 }
 ready=true
 tick();return true
}
export async function closeEclipse(){await window.electron?.eclipseClose();stop?.()}
