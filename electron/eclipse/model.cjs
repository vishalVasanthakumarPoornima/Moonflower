// Pure, shared contracts. No playback or Electron dependency.
const defaults = {enabled:true,preset:'orbit',scene:'nebula',style:'editorial',placement:'center',rotation:true,sensitivity:1,motion:1,lighting:0.65,quality:'balanced',fps:30,reducedMotion:false,batterySaver:true,display:'current',desktop:false,cinematic:false,autoHide:true,idleSeconds:3}
const scenes = Object.freeze({
 nebula:'Nebula', lunar:'Moonlit horizon', deep:'Deep space',
 garden:'Umbra Garden', passage:'Penumbra Passage', tide:'Astral Tide',
})
const cinematicScenes = ['garden','passage','tide']
function backgroundChoice(input){
 if(!input||!Object.hasOwn(scenes,input.scene)||typeof input.cinematic!=='boolean')return null
 const packId=input.packId??null
 if(packId!==null&&(typeof packId!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(packId)))return null
 return {scene:input.scene,cinematic:input.cinematic&&!packId,packId}
}
function normalize(input={}) {
 const o={...defaults};for(const key of ['enabled','rotation','reducedMotion','batterySaver','desktop','cinematic','autoHide'])if(typeof input[key]==='boolean')o[key]=input[key]
 for(const [key,values]of Object.entries({preset:['orbit','theater','fusion'],scene:Object.keys(scenes),style:['editorial','monument','whisper','kinetic','spatial'],placement:['center','lower'],quality:['balanced','high'],fps:[30,60]}))if(values.includes(input[key]))o[key]=input[key]
 for(const key of ['sensitivity','lighting','motion'])if(Number.isFinite(input[key]))o[key]=Math.max(key==='sensitivity'?0.25:0,Math.min(key==='sensitivity'?3:1,input[key]))
 if([2,3,5,8,12].includes(input.idleSeconds))o.idleSeconds=input.idleSeconds
 if(input.design?.colors&&['sky','rim','wire'].every(key=>/^#[0-9a-f]{6}$/i.test(input.design.colors[key]))){
  o.design={colors:Object.fromEntries(['sky','rim','wire'].map(key=>[key,input.design.colors[key]])),density:Math.max(.15,Math.min(1,Number(input.design.density)||1)),drift:Math.max(.15,Math.min(1,Number(input.design.drift)||1))}
 }
 if(input.display==='current'||/^\d+$/.test(String(input.display)))o.display=String(input.display)
 return o
}
function lyricAt(lines,time,synced){
 if(!synced)return {index:-1,line:null,word:-1}
 let index=-1;for(let i=0;i<lines.length;i++){if(Number.isFinite(lines[i].time)&&lines[i].time<=time)index=i;else if(lines[i].time>time)break}
 const line=lines[index];if(!line||line.gap||time>(line.end??lines[index+1]?.time??line.time+12))return {index:-1,line:null,word:-1}
 const words=line.words||[];const accurate=words.length>0&&words.every(w=>Number.isFinite(w.time)&&Number.isFinite(w.end)&&w.end>=w.time)
 return {index,line,word:accurate?words.findIndex(w=>time>=w.time&&time<w.end):-1,accurate}
}
function bands(data,sampleRate,fftSize){const energy=(lo,hi)=>{let sum=0,n=0;for(let i=Math.max(1,Math.ceil(lo*fftSize/sampleRate));i<Math.min(data.length,Math.ceil(hi*fftSize/sampleRate));i++){sum+=(data[i]/255)**2;n++}return n?Math.sqrt(sum/n):0};return {bass:energy(30,250),mid:energy(250,4000),high:energy(4000,16000)}}
function createSceneSequence(){
 let previous, origin, base, index, start, duration
 return ({scene,cinematic,position,playing,track,energy=0,onset=false})=>{
  if(!cinematic){previous=null;return {chapter:scene,prior:scene,mix:0}}
  const chapterBase=Math.max(0,cinematicScenes.indexOf(scene))
  if(!previous||previous.track!==track||base!==chapterBase||Math.abs(position-previous.position)>1.5){
   // Seeking lands in the corresponding chapter without replaying past dissolves.
   index=Math.floor(position/24)
   origin=index*24
   base=chapterBase
   start=-Infinity
   duration=1
  }
  previous={position,track}
  const elapsed=position-origin
  if(playing&&elapsed>=19&&((onset&&energy>.24)||(elapsed>=23&&energy<.24)||elapsed>=28)){
   index++
   origin=start=position
   duration=1.65-energy*.75
  }
  const chapter=cinematicScenes[(base+index)%3]
  const fraction=Math.max(0,Math.min(1,(position-start)/duration))
  return fraction>=1?{chapter,prior:chapter,mix:0}:{
   chapter,prior:cinematicScenes[(base+index+2)%3],mix:fraction*fraction*(3-2*fraction),
  }
 }
}
// Preserve changes at high sensitivity instead of clipping most live bins.
function visualSensitivity(value,sensitivity=1){
 const level=Math.max(0,Math.min(1,Number.isFinite(value)?value:0))
 return sensitivity*level/(1+(sensitivity-1)*level)
}
function signalLabel(signal,reduced,fps){
 if(signal==='live')return reduced?'LIVE AUDIO · REDUCED MOTION':'LIVE AUDIO / '+Math.round(fps)+' FPS'
 return {paused:'PLAYBACK PAUSED',waiting:'WAITING FOR AUDIO',quiet:'QUIET AUDIO',
  unavailable:'ANALYSIS UNAVAILABLE FOR THIS OUTPUT'}[signal]||'NO AUDIO SIGNAL'
}
// The focused native Space can be visible before Chromium clears occlusion.
function canRender(view,documentHidden){
 return view.visible&&(view.focusedFullscreen||!documentHidden)
}
function createReaction(){
 const levels={energy:0,bass:0,mid:0,high:0,dynamics:0,beat:0,signal:0}
 return {
  levels,
  advance(target,dt){
   for(const key of Object.keys(levels)){
    const next=target?.[key]||0
    const time=next>levels[key] ? .09 : .24
    const value=next+(levels[key]-next)*Math.exp(-dt/time)
    levels[key]=value<.002?0:value
   }
   return Object.values(levels).some(value=>value>0)
  },
 }
}
const model={defaults,normalize,lyricAt,bands,scenes,cinematicScenes,backgroundChoice,createSceneSequence,visualSensitivity,signalLabel,canRender,createReaction}
if(typeof module!=='undefined')module.exports=model;else window.EclipseModel=model
