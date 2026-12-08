const test=require('node:test'),assert=require('node:assert/strict'),{normalize,lyricAt,bands,backgroundChoice,createSceneSequence}=require('../electron/eclipse/model.cjs')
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
