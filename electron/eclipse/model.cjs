// Pure, shared contracts. No playback or Electron dependency.
const defaults = {enabled:true,preset:'orbit',scene:'nebula',style:'editorial',placement:'center',rotation:true,sensitivity:1,motion:1,lighting:0.65,quality:'balanced',fps:30,reducedMotion:false,batterySaver:true,display:'current',desktop:false}
function normalize(input={}) {
 const o={...defaults};for(const key of ['enabled','rotation','reducedMotion','batterySaver','desktop'])if(typeof input[key]==='boolean')o[key]=input[key]
 for(const [key,values]of Object.entries({preset:['orbit','theater','fusion'],scene:['nebula','lunar','deep'],style:['editorial','monument','whisper'],placement:['center','lower'],quality:['balanced','high'],fps:[30,60]}))if(values.includes(input[key]))o[key]=input[key]
 for(const key of ['sensitivity','lighting','motion'])if(Number.isFinite(input[key]))o[key]=Math.max(key==='sensitivity'?0.25:0,Math.min(key==='sensitivity'?3:1,input[key]))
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
if(typeof module!=='undefined')module.exports={defaults,normalize,lyricAt,bands};else window.EclipseModel={defaults,normalize,lyricAt,bands}
