/* Moonflower Eclipse orchestrates the original 2D presets and the procedural GPU scenes. */
'use strict'
const $=id=>document.getElementById(id),canvas=$('cosmos'),ctx=canvas.getContext('2d',{alpha:false})
let options=EclipseModel.normalize(),state={spectrum:[],bands:{bass:0,mid:0,high:0}},frame=0,last=0,rotation=0,lastId=null,lastArt=null,lastLine=null,lastLineRef=null,localPreset=null,artVersion=0,palette=[155,139,236],target=palette.slice(),idleTimer,frames=0,frameTimes=[],lastPacket=0,dirty=true,nextDraw=0
let nativeView={visible:false,focusedFullscreen:false},settling=false,lastSpectrum=[],timerFrame=false
const renderable=()=>EclipseModel.canRender(nativeView,document.hidden)
const reaction=EclipseModel.createReaction()
const gpuCanvas=$('gpu-scene'),gpu=window.EclipseGPU?.create(gpuCanvas,invalidate)
let usingGPU=false,lyricOnset=null,frameStrength=0,qualityScale=1
const hasLiveAudio=now=>state.playing&&state.analysis===true&&now-lastPacket<500
function updateSignal(now){
 const signal=state.signal==='live'&&!hasLiveAudio(now)?'waiting':state.signal
 const label=EclipseModel.signalLabel(signal,options.reducedMotion,options.fps)
 if($('signal').textContent!==label)$('signal').textContent=label
}
const sceneSequence=EclipseModel.createSceneSequence()
const transitionCanvas=$('scene-transition')
let transitionPending=false,transitionAnimation,lastGPUArgs,visualClock=0,previousClock=null
const lyricMotion=()=>options.reducedMotion?0:options.motion*(.58+.32*(state.energy||0)+.10*(state.dynamics||0))
function schedule(){
 if(frame||!renderable())return
 timerFrame=document.hidden
 // In a focused native fullscreen Space, RAF itself can still be occluded.
 frame=timerFrame?setTimeout(()=>draw(performance.now()),1000/options.fps):requestAnimationFrame(draw)
}
function cancelFrame(){
 if(frame)(timerFrame?clearTimeout:cancelAnimationFrame)(frame)
 frame=0
}
function invalidate(){dirty=true;schedule()}
const stars=Array.from({length:150},(_,i)=>({x:((i*97+17)%997)/997,y:((i*263+37)%991)/991,r:.4+(i%4)*.3}))
const time=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`
const send=(action,value)=>window.eclipse.command({action,value})
let scrubbing=false, pendingSeek=null, focusAfterQueueChange=null, queuePage=null
const queuePanel=$('eclipse-queue')
const scenePicker=$('scene-picker')
let selectedBackground={scene:options.scene,cinematic:false,packId:null},installedPacks=[]
const swatches={
 nebula:['#222448','#a88ce5','#574878'],lunar:['#13182e','#adbcea','#516385'],deep:['#050a1a','#747c9a','#161b37'],
 garden:['#261736','#f1a1b5','#8158a8'],passage:['#222040','#f799aa','#5a67ac'],tide:['#0d2a44','#a4eff2','#327a94'],
 sequence:['#261736','#c8a0e5','#327a94'],
}
function wake(){
 document.body.classList.remove('idle')
 clearTimeout(idleTimer)
 if(options.autoHide)idleTimer=setTimeout(hideControls,options.idleSeconds*1000)
}
function hideControls(){
 if(scrubbing||!queuePanel.hidden||!scenePicker.hidden)return
 // The platform select consumes its own pointer and keyboard events.
 if($('preset').matches?.(':open')){idleTimer=setTimeout(waitForLayoutPicker,150);return}
 document.body.classList.add('idle')
}
function waitForLayoutPicker(){
 if($('preset').matches(':open'))idleTimer=setTimeout(waitForLayoutPicker,150)
 else wake()
}
for(const event of ['pointermove','pointerdown','wheel','focusin','focusout'])document.addEventListener(event,wake,{passive:true})
function setQueueOpen(open){
 if(open&&!scenePicker.hidden)setScenePicker(false,false)
 queuePanel.hidden=!open
 queuePage=null
 $('queue-toggle').setAttribute('aria-expanded',String(open))
 $('queue-entries').replaceChildren()
 $('queue-status').textContent=open?'Loading queue…':''
 if(open){
  $('queue-earlier').disabled=$('queue-later').disabled=true
  $('queue-close').focus()
 }
 else $('queue-toggle').focus()
 send('queuePage',open?'current':null)
 wake()
}
function sceneKey({scene,cinematic,packId}){
 return packId?'pack:'+packId:cinematic?'sequence':scene
}
function renderSceneChoices(){
 const list=$('scene-choices')
 const previous=document.activeElement?.dataset.sceneChoice
 const scenes=Object.entries(EclipseModel.scenes).map(([scene,name])=>({
  choice:{scene,cinematic:false,packId:null},name,colors:swatches[scene],
 }))
 const sequence={choice:{scene:'garden',cinematic:true,packId:null},name:'Cinematic scene sequence',colors:swatches.sequence}
 const packs=installedPacks.map(({id,name,colors})=>({
  choice:{scene:selectedBackground.scene,cinematic:false,packId:id},name,colors:Object.values(colors),pack:true,
 }))
 const current=sceneKey(selectedBackground)
 const buttons=[sequence,...scenes,...packs].map(({choice,name,colors,pack})=>{
  const button=document.createElement('button')
  const key=sceneKey(choice)
  button.type='button'
  button.dataset.sceneChoice=key
  button.setAttribute('aria-pressed',String(key===current))
  const swatch=document.createElement('span')
  swatch.className='scene-swatch'
  swatch.style.setProperty('--sky',colors[0])
  swatch.style.setProperty('--rim',colors[1])
  swatch.style.setProperty('--terrain',colors[2])
  swatch.setAttribute('aria-hidden','true')
  const label=document.createElement('span')
  label.textContent=name
  if(pack){
   const badge=document.createElement('small')
   badge.textContent='Installed pack'
   label.append(badge)
  }
  button.append(swatch,label)
  button.onclick=()=>{if(key!==current)send('background',choice)}
  return button
 })
 list.replaceChildren(...buttons)
 if(previous)buttons.find(button=>button.dataset.sceneChoice===previous)?.focus({preventScroll:true})
}
function setScenePicker(open,restoreFocus=true){
 if(open&&!queuePanel.hidden)setQueueOpen(false)
 scenePicker.hidden=!open
 $('scene-toggle').setAttribute('aria-expanded',String(open))
 if(open){
  $('scene-status').textContent=''
  renderSceneChoices()
  send('backgrounds')
  $('scene-choices').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true})
 }else if(restoreFocus)$('scene-toggle').focus()
 wake()
}
function updateBackground({choice,packs,error}){
 const before=sceneKey(selectedBackground)
 selectedBackground=choice
 if(packs)installedPacks=packs
 const key=sceneKey(choice)
 const name=choice.packId?installedPacks.find(pack=>pack.id===choice.packId)?.name||choice.packId:
  choice.cinematic?'Cinematic scene sequence':EclipseModel.scenes[choice.scene]
 $('scene-toggle').setAttribute('aria-label','Background: '+name)
 $('scene-toggle').title=name
 $('scene-status').textContent=error||''
 if(!scenePicker.hidden&&(packs||before!==key))renderSceneChoices()
}
function updateQueue(queue){
 if(queuePanel.hidden||!queue)return
 queuePage=queue
 const {entries,start,total,current,revision}=queue
 $('queue-status').textContent=total?`${total.toLocaleString()} tracks · ${start+1}–${start+entries.length}`:'Your queue is empty'
 const list=$('queue-entries')
 const active=list.contains(document.activeElement)?document.activeElement.dataset.queueControl:null
 const scroll=list.scrollTop
 const rows=entries.map(({title,artist},offset)=>{
  const element=document.createElement('li'),index=start+offset
  const label=document.createElement('span')
  label.textContent=artist?`${title} · ${artist}`:title
  element.append(label)
  if(index===current)element.setAttribute('aria-current','true')
  if(index>current){
   for(const [name,text,action,to] of [['Move earlier','↑','queueMove',index-1],['Move later','↓','queueMove',index+1],['Remove','×','queueRemove',null]]){
    const button=document.createElement('button')
    button.type='button';button.textContent=text;button.dataset.queueControl=index+'-'+name
    button.setAttribute('aria-label',name+' '+title+(name==='Remove'?' from queue':''))
    button.disabled=to!==null&&(to<=current||to<start||to>=start+entries.length)
    button.onclick=()=>{focusAfterQueueChange=to===null?button.dataset.queueControl:to+'-'+name;send(action,{index,to,revision})}
    element.append(button)
   }
  }
  return element
 })
 list.replaceChildren(...rows)
 list.scrollTop=scroll
 const focus=focusAfterQueueChange||active
 focusAfterQueueChange=null
 if(focus){
  const buttons=[...list.querySelectorAll('button:not(:disabled)')]
  const next=buttons.find(button=>button.dataset.queueControl===focus)
  ;(next||buttons[0]||$('queue-close')).focus({preventScroll:true})
 }
 $('queue-earlier').disabled=start===0
 $('queue-later').disabled=start+entries.length>=total
}
$('queue-toggle').onclick=()=>setQueueOpen(queuePanel.hidden)
$('scene-toggle').onclick=()=>setScenePicker(scenePicker.hidden)
$('scene-close').onclick=()=>setScenePicker(false)
document.addEventListener('pointerdown',event=>{
 if(!scenePicker.hidden&&!scenePicker.contains(event.target)&&!$('scene-toggle').contains(event.target))setScenePicker(false,false)
})
$('queue-close').onclick=()=>setQueueOpen(false)
$('queue-earlier').onclick=()=>send('queuePage',Math.max(0,queuePage.start-24))
$('queue-later').onclick=()=>send('queuePage',queuePage.start+24)
$('exit').onclick=()=>send('close')
for(const key of ['prev','next','shuffle','repeat'])$(key).onclick=()=>send(key)
$('play').onclick=()=>send('togglePlay')
$('seek').onpointerdown=()=>{scrubbing=true}
function finishScrub(){if(scrubbing){scrubbing=false;wake()}}
for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,finishScrub)
$('seek').oninput=event=>{$('clock').textContent=time(Number(event.target.value))}
$('seek').onchange=event=>{
 const position=Number(event.target.value)
 pendingSeek={position,until:performance.now()+300}
 send('seek',position)
}
$('preset').onchange=e=>{localPreset=e.target.value;send('preset',localPreset);apply()}
document.addEventListener('keydown',e=>{
 const wasIdle=document.body.classList.contains('idle')
 wake()
 if(e.key==='Escape'){
  e.preventDefault()
  if(e.repeat)return
  if(!scenePicker.hidden)setScenePicker(false)
  else if(!queuePanel.hidden)setQueueOpen(false)
  else send('close')
 }
 if(e.code==='Space'){
  if(e.repeat){e.preventDefault();return}
  if(wasIdle||!['INPUT','SELECT','BUTTON'].includes(e.target.tagName)){e.preventDefault();send('togglePlay')}
 }
})
window.eclipse.on('queue',updateQueue)
window.eclipse.on('background',updateBackground)
function apply(){
 const preset=localPreset||options.preset
 const idle=document.body.classList.contains('idle')&&options.autoHide
 document.body.className=[preset,options.style,options.placement,options.reducedMotion?'reduced':'',usingGPU?'gpu-scene':'',idle?'idle':'',state.lyrics&&lyricOnset===null?'instrumental':''].join(' ')
 $('preset').value=preset
 $('mode').textContent={orbit:'01 / CELESTIAL ORBIT',theater:'02 / LYRIC THEATER',fusion:'03 / ECLIPSE FUSION'}[preset]
}
function adoptOptions(value){
 const next=EclipseModel.normalize(value)
 if(JSON.stringify(next)===JSON.stringify(options))return
 const key=item=>JSON.stringify([item.scene,item.cinematic,item.design])
 if(frames&&!next.reducedMotion&&key(next)!==key(options))transitionPending=true
 if(next.reducedMotion){
  transitionPending=false
  transitionAnimation?.cancel()
  transitionCanvas.hidden=true
 }
 const idleChanged=next.autoHide!==options.autoHide||next.idleSeconds!==options.idleSeconds
 options=next
 apply()
 if(idleChanged)wake()
}
window.eclipse.on('options',value=>{state={...state,options:value};adoptOptions(value);invalidate()})
window.eclipse.on('frame',packet=>{
 let value=packet
 dirty=dirty||value.playing!==state.playing||value.analysis!==state.analysis||value.track!==undefined||value.lyrics!==undefined||value.options!==undefined||value.position!==state.position
 if(value.options)adoptOptions(value.options)
 value={...state,...value};state=value;lastPacket=performance.now()
 const track=value.track
 if(track?.id!==lastId){lastId=track?.id;lastLine=null;rotation=0;pendingSeek=null;$('title').textContent=track?.title||'Your private universe';$('artist').textContent=track?.artist||'MOONFLOWER'}
 if(track?.art!==lastArt){lastArt=track?.art;const version=++artVersion;$('sleeve').classList.remove('has-art');$('art').removeAttribute('src');target=[155,139,236];if(lastArt){const img=new Image();img.onload=()=>{if(version!==artVersion)return;$('art').src=lastArt;$('sleeve').classList.add('has-art');try{const sample=document.createElement('canvas');sample.width=sample.height=8;const c=sample.getContext('2d');c.drawImage(img,0,0,8,8);const data=c.getImageData(0,0,8,8).data;const sum=[0,0,0];for(let i=0;i<data.length;i+=4)for(let j=0;j<3;j++)sum[j]+=data[i+j];target=sum.map((n,j)=>Math.round(n/64*.55+[155,139,236][j]*.45));sample.width=sample.height=0}catch{}};img.src=lastArt}}
 $('play').textContent=value.playing?'Ⅱ':'▶'
 $('play').setAttribute('aria-label',value.playing?'Pause':'Play')
 $('shuffle').setAttribute('aria-pressed',String(!!value.shuffle))
 const repeat=value.repeat||'none'
 const repeatLabel={none:'Repeat off',all:'Repeat all',one:'Repeat one'}[repeat]
 $('repeat').dataset.mode=repeat
 $('repeat').textContent=repeat==='one'?'↻¹':'↻'
 $('repeat').title=repeatLabel
 $('repeat').setAttribute('aria-label',repeatLabel)
 const seek=$('seek')
 seek.max=value.duration||1
 seek.disabled=!value.seekable||!value.duration
 if(pendingSeek&&(performance.now()>pendingSeek.until||Math.abs(pendingSeek.position-value.position)<.25))pendingSeek=null
 if(!scrubbing){
  const shown=pendingSeek?.position??value.position??0
  seek.value=shown
  $('clock').textContent=time(shown)
 }
 updateSignal(lastPacket)
 const lyrics=value.lyrics,lines=lyrics?.lines||[],active=EclipseModel.lyricAt(lines,value.position,lyrics?.type==='synced')
 lyricOnset=active.line?.time??null
 document.body.classList.toggle('instrumental',!active.line)
 const key=`${track?.id}/${active.index}/${lyrics?.type}/${active.line?.text}`
 if(lastLine!==key||lastLineRef!==active.line){lastLine=key;lastLineRef=active.line;$('line').replaceChildren();$('line').classList.remove('phrase');void $('line').offsetWidth;$('line').classList.add('phrase');const line=active.line
  if(line&&active.accurate){for(const word of line.words){const span=document.createElement('span');span.className='word';span.textContent=word.word;$('line').append(span);if(word.space!==false)$('line').append(document.createTextNode(' '))}}
  else if(line) $('line').textContent=line.text
  else if(lyrics?.type==='plain') $('line').textContent=lines.slice(0,3).map(l=>l.text).join('\n')
  else $('line').textContent=lyrics?.type==='synced'&&lines.length?'':track?.title||''
  $('previous').textContent=active.index>0?lines[active.index-1]?.text||'':'';$('following').textContent=active.index>=0?lines[active.index+1]?.text||'':''
  $('lyric-status').textContent=active.line?(active.accurate?'WORD TIMING':'LINE TIMING'):lyrics?.type==='plain'?'UNTIMED LYRICS · STATIC EXCERPT':lyrics?.instrumental?'INSTRUMENTAL':''
 }
 const focus=$('word-focus')
 const solo=options.style==='kinetic'&&active.accurate
 focus.hidden=!solo
 if(solo){
  const word=active.line.words[active.word]
  const caption=word?.word?.trim()||''
  if(focus.textContent!==caption){
   focus.textContent=caption
   focus.style.setProperty('--focus-size',String(Math.min(1,13/Math.max(1,caption.length))))
  }
  const fraction=word?Math.min(1,(value.position-word.time)/Math.max(.001,word.end-word.time)):0
  const motion=lyricMotion()
  const landing=motion*Math.max(0,1-fraction*3)**3
  const lateral=motion*(active.word%3-1)
  focus.style.setProperty('--focus-landing',landing.toFixed(3))
  focus.style.setProperty('--focus-lateral',lateral.toFixed(2))
 }
 if(active.accurate)$('line').querySelectorAll('.word').forEach((el,i)=>{
  const word=active.line.words[i],span=word.end-word.time
  const fraction=span>0?Math.max(0,Math.min(1,(value.position-word.time)/span)):Number(value.position>=word.end)
  el.classList.toggle('active',i===active.word);el.classList.toggle('sung',fraction===1)
  if(usingGPU||['garden','passage','tide'].includes(options.scene)||['kinetic','spatial'].includes(options.style)){
   const envelope=Math.sin(Math.PI*fraction)**.8
   const depth=envelope*lyricMotion()
   el.style.setProperty('--word-fill',`${(fraction*100).toFixed(1)}%`)
   el.style.setProperty('--word-depth',depth.toFixed(3))
   el.style.setProperty('--word-turn',(depth*(i%2===0?-1:1)).toFixed(3))
  }
 })
 if(dirty||state.playing)schedule()
})
function dissolveBackground(){
 transitionPending=false
 // A WebGL drawing buffer can be discarded after presentation. Repaint the
 // outgoing frame once, then copy it before the browser composites the canvas.
 if(lastGPUArgs&&!gpu?.draw(lastGPUArgs))return
 const source=lastGPUArgs?gpuCanvas:canvas
 if(!source.width||!source.height)return
 transitionAnimation?.cancel()
 const scale=Math.min(1,1280/source.width)
 transitionCanvas.width=Math.max(1,Math.round(source.width*scale))
 transitionCanvas.height=Math.max(1,Math.round(source.height*scale))
 transitionCanvas.getContext('2d',{alpha:false}).drawImage(source,0,0,transitionCanvas.width,transitionCanvas.height)
 transitionCanvas.hidden=false
 const animation=transitionCanvas.animate([{opacity:1},{opacity:0}],{duration:620,easing:'ease-in-out'})
 transitionAnimation=animation
 animation.onfinish=()=>{
  if(transitionAnimation!==animation)return
  transitionCanvas.hidden=true
  transitionCanvas.width=transitionCanvas.height=0
  transitionAnimation=null
 }
}
function draw(now){
 frame=0
 if(!renderable()||(!state.playing&&!dirty&&!settling))return
 const interval=1000/options.fps
 if(now<nextDraw-.5){schedule();return}
 nextDraw=now+interval-Math.max(0,(now-nextDraw)%interval)
 dirty=false
 const delta=last?now-last:interval,dt=Math.min(.1,delta/1000)
 if(last){
  frameTimes.push(delta)
  if(frameTimes.length>3600)frameTimes.shift()
  frameStrength=frameStrength+(Math.min(delta,interval*3)/interval-frameStrength)*.075
  if(usingGPU&&frames%40===0){
   if(frameStrength>1.18)qualityScale=Math.max(.57,qualityScale*.86)
   else if(frameStrength<1.05)qualityScale=Math.min(1,qualityScale+.04)
  }
 }
 frames++
 const rect=window.innerWidth?{width:window.innerWidth,height:window.innerHeight}:canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio,options.quality==='high'?2:1.25),w=rect.width,h=rect.height
 if(transitionPending)dissolveBackground()
 const live=hasLiveAudio(now)
 updateSignal(now)
 const level=value=>EclipseModel.visualSensitivity(value,options.sensitivity)
 if(live)lastSpectrum=state.spectrum||[]
 const reacting=reaction.advance(live?{
  energy:level(state.energy),bass:level(state.bands?.bass),mid:level(state.bands?.mid),high:level(state.bands?.high),
  dynamics:level(state.dynamics),beat:level(state.transient),signal:1,
 }:null,dt)
 const {energy,bass,mid,high,dynamics,beat,signal}=reaction.levels
 settling=!live&&reacting
 last=state.playing||settling?now:0
 if(last)schedule()
 const position=state.position||0,track=state.track?.id
 const elapsed=previousClock&&previousClock.track===track?position-previousClock.position:Infinity
 if(live&&!options.reducedMotion){
  if(elapsed<-.1||elapsed>1.5)visualClock=position*.58
  else if(elapsed>0)visualClock+=elapsed*(.43+energy*.82+dynamics*.10)
 }
 previousClock={position,track}
 palette=palette.map((n,i)=>n+(target[i]-n)*Math.min(1,dt*1.5));const rgb=palette.map(Math.round).join(',');document.documentElement.style.setProperty('--glow',rgb)
 const chapters=sceneSequence({scene:options.scene,cinematic:options.cinematic&&!options.reducedMotion,
  position,playing:live,track,energy,onset:live&&!!state.onset})
 const gpuArgs={width:w,height:h,dpr,options,clock:visualClock,chapters,energy,bass,mid,high,beat,dynamics,palette,qualityScale}
 const rendered=gpu?.draw(gpuArgs)||false
 lastGPUArgs=rendered?gpuArgs:null
 if(rendered!==usingGPU){
  usingGPU=rendered;gpuCanvas.hidden=!rendered;canvas.hidden=rendered
  document.body.classList.toggle('gpu-scene',rendered)
 }
 if(rendered){
  const motion=lyricMotion()
  const elapsed=lyricOnset==null?1:Math.max(0,(state.position||0)-lyricOnset)
  const arrival=motion*Math.max(0,1-elapsed*1.8)**2
  $('theater').style.setProperty('--arrival',String(arrival))
  $('theater').style.setProperty('--depth',String(Math.sin(visualClock*.39)*motion))
  $('edge').style.boxShadow=''
  return
 }
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
 ctx.setTransform(dpr,0,0,dpr,0,0)
 ctx.fillStyle='#04091a';ctx.fillRect(0,0,w,h)
 if(options.scene!=='deep'){const glow=ctx.createRadialGradient(w*.58,h*.45,0,w*.5,h*.5,w*.7);glow.addColorStop(0,`rgba(${rgb},${.08+energy*.13*options.lighting})`);glow.addColorStop(.45,'#101d3944');glow.addColorStop(1,'#04091a');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h)}
 for(let i=0;i<(options.quality==='high'?150:70);i++){const s=stars[i];ctx.fillStyle=`rgba(208,222,255,${.18+(i%5)*.09+high*.25})`;ctx.beginPath();ctx.arc(s.x*w,s.y*h,s.r+(options.reducedMotion?0:high),0,Math.PI*2);ctx.fill()}
 if(options.scene==='lunar'){ctx.strokeStyle='#879eca35';ctx.lineWidth=1;for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(w*.5,h*1.7,w*(.75+i*.04),h*(.95+i*.02),0,0,Math.PI*2);ctx.stroke()}}
 const preset=localPreset||options.preset,box=$('sleeve').getBoundingClientRect(),cx=preset==='theater'?w*.5:box.x+box.width/2,cy=preset==='theater'?h*.45:box.y+box.height/2,r=preset==='theater'?Math.min(w,h)*.39:box.width/2+26
 ctx.lineWidth=1;ctx.strokeStyle=`rgba(${rgb},.25)`;ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.stroke()
 for(let i=0;i<96;i++){const a=i/96*Math.PI*2-Math.PI/2,magnitude=level(lastSpectrum[i])*signal,length=2+magnitude*(options.reducedMotion?12:52*options.motion),rr=r+8+(!options.reducedMotion?Math.min(12,beat*50*options.motion):0);ctx.lineWidth=preset==='theater'?1:2;ctx.strokeStyle=`rgba(${rgb},${.2+magnitude*.65})`;ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr);ctx.lineTo(cx+Math.cos(a)*(rr+length),cy+Math.sin(a)*(rr+length));ctx.stroke()}
 if(live&&!options.reducedMotion){rotation+=dt*(.012+mid*.025)*options.motion;if(options.rotation)$('art').style.transform=`rotate(${rotation}rad)`;ctx.fillStyle=`rgba(${rgb},${.2+energy*.5})`;for(let i=0;i<12;i++){const angle=i/12*Math.PI*2+rotation,rad=r+80+(i%3)*22+bass*20*options.motion;ctx.beginPath();ctx.arc(cx+Math.cos(angle)*rad,cy+Math.sin(angle)*rad,1+high*2,0,Math.PI*2);ctx.fill()}}
 if(options.reducedMotion||!options.rotation)$('art').style.transform='none'
 $('edge').style.boxShadow=`inset 0 0 ${80+energy*100}px rgba(${rgb},${options.lighting*(.1+energy*.25)})`
}
function visibility(){
 const active=renderable()
 window.eclipse.visible(active)
 if(frame&&timerFrame!==document.hidden)cancelFrame()
 if(!active){cancelFrame();lastPacket=-Infinity;updateSignal(Infinity)}
 else if(!frame){last=0;nextDraw=0;invalidate()}
}
let visibilityVersion=0
window.eclipse.on('active',value=>{visibilityVersion++;nativeView=value;visibility()})
// macOS can coalesce native show/hide notifications. Reconcile with the
// window itself so a missed show never leaves the animation stopped forever.
if(window.eclipse.visibilityState)setInterval(()=>{
 const version=++visibilityVersion
 window.eclipse.visibilityState().then(value=>{if(version!==visibilityVersion)return;if(nativeView.visible!==value.visible||nativeView.focusedFullscreen!==value.focusedFullscreen){nativeView=value;visibility()}}).catch(()=>{})
},1000)
document.addEventListener('visibilitychange',visibility)
window.addEventListener('resize',invalidate);
window.addEventListener('pagehide',()=>{cancelFrame();clearTimeout(idleTimer);transitionAnimation?.cancel();transitionCanvas.width=transitionCanvas.height=canvas.width=canvas.height=0;gpu?.dispose()})
// Read-only counters for integration/performance observations, never audio simulation.
window.eclipseMetrics=()=>({frames,nativeActive:nativeView.visible,focusedFullscreen:nativeView.focusedFullscreen,documentHidden:document.hidden,visible:renderable(),settling,displayEnergy:reaction.levels.energy,fpsLimit:options.fps,quality:options.quality,palette:palette.slice(),artwork:$('sleeve').classList.contains('has-art'),artScheme:(state.track?.art||'').split(':')[0],frameTimes:frameTimes.slice(),analysis:hasLiveAudio(performance.now()),rms:state.rms,bands:state.bands,energy:state.energy,dynamics:state.dynamics,beat:state.transient,onset:state.onset,visualClock,playing:state.playing,position:state.position,track:state.track?.id,preset:localPreset||options.preset,background:sceneKey(selectedBackground),transitioning:!transitionCanvas.hidden,reduced:options.reducedMotion,lyrics:$('line').textContent,qualityScale,design:options.design?'custom':'built-in',backend:usingGPU?'webgl2':'canvas2d',gpu:gpu?.metrics(),canvasPixels:usingGPU?gpuCanvas.width*gpuCanvas.height:canvas.width*canvas.height})
wake()
