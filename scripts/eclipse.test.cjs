const test=require('node:test'),assert=require('node:assert/strict'),{normalize,lyricAt,bands,backgroundChoice,createSceneSequence,visualSensitivity,signalLabel}=require('../electron/eclipse/model.cjs')
test('Eclipse preferences clamp expensive and invalid values',()=>{const p=normalize({fps:240,sensitivity:99,lighting:-2,quality:'ultra',preset:'bad',display:'../../etc',rotation:false});assert.equal(p.fps,30);assert.equal(p.sensitivity,3);assert.equal(p.lighting,0);assert.equal(p.quality,'balanced');assert.equal(p.preset,'orbit');assert.equal(p.display,'current');assert.equal(p.rotation,false)})
test('Timed words use actual Moonflower time/end schema; never interpolate plain lyrics',()=>{const lines=[{time:1,text:'Moon light',words:[{word:'Moon',time:1,end:2},{word:'light',time:2,end:3}]},{time:4,text:'Night'}];assert.equal(lyricAt(lines,.5,true).index,-1);assert.equal(lyricAt(lines,1.5,true).word,0);assert.equal(lyricAt(lines,2.5,true).word,1);assert.equal(lyricAt(lines,4,true).index,1);assert.equal(lyricAt(lines,5,false).line,null);assert.equal(lyricAt(lines,30,true).line,null)})
test('Malformed word timestamps fall back to line timing',()=>{const result=lyricAt([{time:0,text:'moon',words:[{word:'moon',time:0}]}],.1,true);assert.equal(result.accurate,false);assert.equal(result.word,-1);assert.equal(result.index,0)})
test('Real FFT bin mapping distinguishes bass mids and highs and silence',()=>{for(const [hz,key]of [[100,'bass'],[1000,'mid'],[8000,'high']]){const data=new Uint8Array(1024);data[Math.round(hz*2048/48000)]=255;const result=bands(data,48000,2048);assert.ok(result[key]>0);for(const other of ['bass','mid','high'].filter(k=>k!==key))assert.equal(result[other],0)}assert.deepEqual(bands(new Uint8Array(1024),48000,2048),{bass:0,mid:0,high:0})})

test('Background choices reject unknown scenes and unsafe pack names',()=>{
 assert.equal(backgroundChoice({scene:'constructor',cinematic:false}),null)
 assert.equal(backgroundChoice({scene:'garden',cinematic:true,packId:'../../pack'}),null)
 assert.deepEqual(backgroundChoice({scene:'garden',cinematic:true,packId:'moonlit-glass'}),{scene:'garden',cinematic:false,packId:'moonlit-glass'})
})

test('Cinematic transitions favor eligible onsets or quiet passages and remain bounded',()=>{
 for(const [firstCut,energy,onset] of [[20,.65,true],[23,.1,false],[28,.6,false]]){
  const sequence=createSceneSequence()
  const draw=(position,playing,beat=false)=>sequence({scene:'garden',cinematic:true,track:1,position,playing,energy,onset:beat})
  for(let second=0;second<firstCut;second++)assert.equal(draw(second,true).chapter,'garden')
  assert.equal(draw(firstCut,false,onset).chapter,'garden','paused playback cannot initiate a cut')
  assert.deepEqual(draw(firstCut,true,onset),{chapter:'passage',prior:'garden',mix:0})
  const progress=draw(firstCut+.5,true)
  assert(progress.mix>0&&progress.mix<1)
  assert.deepEqual(draw(firstCut+.5,false),progress,'pausing holds the dissolve')
  assert.deepEqual(draw(50,false),{chapter:'tide',prior:'tide',mix:0},'a seek lands in its nominal chapter')
 }
})

test('Eclipse sensitivity keeps loud bands distinct and labels reduced motion separately from quiet PCM',()=>{
 const levels=[0,.35,.5,.7,.9,1].map(value=>visualSensitivity(value,3))
 assert(levels.slice(1).every((value,index)=>value>levels[index]))
 assert.equal(levels.at(-1),1)
 assert.equal(signalLabel('live',true,30),'LIVE AUDIO · REDUCED MOTION')
 assert.equal(signalLabel('quiet',true,30),'QUIET AUDIO')
 assert.equal(signalLabel('paused',true,30),'PLAYBACK PAUSED')
 assert.match(signalLabel('unavailable',false,30),/UNAVAILABLE/)
})

test('Eclipse reads unclipped band dynamics, reacts to onsets and does not analyse silence',async()=>{
 const {audiblePCM,createMusicResponse}=await import('../src/eclipse/musicResponse.mjs')
 const response=createMusicResponse()
 const audio=(timestamp,rms,decibels)=>({timestamp,rms,decibels})
 const steady={bass:-40,mid:-62,high:-76}
 let state
 for(let tick=0;tick<42;tick++)state=response.update(audio(tick*33,.025,steady),tick*.033)
 const steadyBands={...state.bands}
 const hit=audio(1400,.14,{bass:-27,mid:-45,high:-53})
 const accent=response.update(hit,1.4)
 assert(accent.onset&&accent.beat>0)
 assert(accent.bands.bass>steadyBands.bass)
 assert(accent.bands.mid>steadyBands.mid)
 assert(accent.bands.high>steadyBands.high)
 assert(accent.energy>state.energy)
 assert.equal(response.update(hit,1.401).onset,false,'cached FFT samples cannot repeat an onset')
 assert.equal(audiblePCM(audio(1500,0,steady)),false)
 assert.equal(response.update(audio(1500,0,steady),1.5).energy,0)
})

test('Eclipse selects the active pre-volume deck while ambient reads mixed output',()=>{
 const fs=require('node:fs'),vm=require('node:vm')
 const context={state:'running',sampleRate:48000,createAnalyser:()=>({
  context,
  frequencyBinCount:1024,
  getFloatFrequencyData:data=>data.fill(-45),
  getFloatTimeDomainData(data){data.fill(this.amplitude)},
  disconnect(){},
 })}
 const connected=new Set()
 function input(amplitude){
  return {context,connect(node){node.amplitude=amplitude;connected.add(this)},disconnect(){connected.delete(this)}}
 }
 const output=input(0),primary=input(.25),cf=input(.125)
 const reader=fs.readFileSync(require.resolve('../src/visualizers/visualAnalysis.js'),'utf8')
  .replace(/^import .*\n/,'').replaceAll('export function','function')
 const {acquireVisualAnalysis,setVisualAudioDecks}=vm.runInNewContext(
  reader+'\n;({acquireVisualAnalysis,setVisualAudioDecks})',{getAnalyser:()=>output,performance})
 setVisualAudioDecks({primary,cf})
 const ambient=acquireVisualAnalysis(),eclipse=acquireVisualAnalysis({preVolume:true})
 assert.equal(ambient.sample().rms,0)
 assert.equal(eclipse.sample('primary').rms,.25)
 assert.equal(eclipse.sample('cf').rms,.125)
 assert.deepEqual(connected,new Set([output,cf]))
 eclipse.release()
 assert.deepEqual(connected,new Set([output]))
 ambient.release()
 assert.equal(connected.size,0)
})

test('Eclipse settles from live audio into idle and eases in again on resume',()=>{
 const reaction=require('../electron/eclipse/model.cjs').createReaction()
 const live={energy:.8,bass:.7,signal:1}
 assert.equal(reaction.advance(live,.03),true)
 const first=reaction.levels.energy
 for(let i=0;i<20;i++)reaction.advance(live,.03)
 const playing=reaction.levels.energy
 assert(first>0&&playing>first&&playing<.8)
 assert.equal(reaction.advance(null,.03),true)
 assert(reaction.levels.energy>0&&reaction.levels.energy<playing)
 for(let i=0;i<60;i++)reaction.advance(null,.03)
 assert.equal(reaction.levels.energy,0)
 assert.equal(reaction.advance(null,.03),false)
 assert.equal(reaction.advance(live,.03),true)
 assert(Math.abs(reaction.levels.energy-first)<1e-9)
})
