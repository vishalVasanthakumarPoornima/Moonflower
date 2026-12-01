/* Original Moonflower canvas composition. No shaders, fonts, assets or network services. */
'use strict'
const $=id=>document.getElementById(id),canvas=$('cosmos'),ctx=canvas.getContext('2d',{alpha:false})
let options=EclipseModel.normalize(),state={spectrum:[],bands:{bass:0,mid:0,high:0}},frame=0,last=0,rotation=0,lastId=null,lastArt=null,lastLine=null,lastLineRef=null,localPreset=null,artVersion=0,palette=[155,139,236],target=palette.slice(),idleTimer,frames=0,frameTimes=[],lastPacket=0,dirty=true,nextDraw=0,nativeActive=false
const stars=Array.from({length:150},(_,i)=>({x:((i*97+17)%997)/997,y:((i*263+37)%991)/991,r:.4+(i%4)*.3}))
const time=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`
function wake(){document.body.classList.remove('idle');clearTimeout(idleTimer);idleTimer=setTimeout(()=>{if(!document.querySelector('button:focus,select:focus,input:focus'))document.body.classList.add('idle')},3500)}
for(const event of ['pointermove','pointerdown','keydown','focusin'])document.addEventListener(event,wake,{passive:true})
$('exit').onclick=()=>window.eclipse.command({action:'close'});for(const key of ['prev','next'])$(key).onclick=()=>window.eclipse.command({action:key});$('play').onclick=()=>window.eclipse.command({action:'togglePlay'});$('seek').onchange=e=>window.eclipse.command({action:'seek',value:Number(e.target.value)});$('preset').onchange=e=>{localPreset=e.target.value;window.eclipse.command({action:'preset',value:localPreset});apply()}
document.addEventListener('keydown',e=>{if(e.key==='Escape')window.eclipse.command({action:'close'});if(e.code==='Space'&&!['INPUT','SELECT','BUTTON'].includes(e.target.tagName)){e.preventDefault();window.eclipse.command({action:'togglePlay'})}})
function apply(){const preset=localPreset||options.preset;document.body.className=[preset,options.style,options.placement,options.reducedMotion?'reduced':''].join(' ');$('preset').value=preset;$('mode').textContent={orbit:'01 / CELESTIAL ORBIT',theater:'02 / LYRIC THEATER',fusion:'03 / ECLIPSE FUSION'}[preset]}
window.eclipse.on('options',value=>{options=EclipseModel.normalize(value);apply();wake()})
window.eclipse.on('frame',value=>{
 dirty=dirty||value.playing!==state.playing||value.track!==undefined||value.lyrics!==undefined||value.options!==undefined||value.position!==state.position;value={...state,...value};state=value;lastPacket=performance.now();const next=EclipseModel.normalize(value.options);if(JSON.stringify(next)!==JSON.stringify(options)){options=next;apply()}
 const track=value.track
 if(track?.id!==lastId){lastId=track?.id;lastLine=null;rotation=0;$('title').textContent=track?.title||'Your private universe';$('artist').textContent=track?.artist||'MOONFLOWER'}
 if(track?.art!==lastArt){lastArt=track?.art;const version=++artVersion;$('sleeve').classList.remove('has-art');$('art').removeAttribute('src');target=[155,139,236];if(lastArt){const img=new Image();img.onload=()=>{if(version!==artVersion)return;$('art').src=lastArt;$('sleeve').classList.add('has-art');try{const sample=document.createElement('canvas');sample.width=sample.height=8;const c=sample.getContext('2d');c.drawImage(img,0,0,8,8);const data=c.getImageData(0,0,8,8).data;const sum=[0,0,0];for(let i=0;i<data.length;i+=4)for(let j=0;j<3;j++)sum[j]+=data[i+j];target=sum.map((n,j)=>Math.round(n/64*.55+[155,139,236][j]*.45));sample.width=sample.height=0}catch{}};img.src=lastArt}}
 $('play').textContent=value.playing?'Ⅱ':'▶';$('play').setAttribute('aria-label',value.playing?'Pause':'Play');$('clock').textContent=time(value.position||0);$('seek').max=value.duration||1;if(document.activeElement!==$('seek'))$('seek').value=value.position||0
 $('signal').textContent=value.analysis?'LIVE AUDIO / '+Math.round(options.fps)+' FPS':'NO AUDIO SIGNAL'
 const lyrics=value.lyrics,lines=lyrics?.lines||[],active=EclipseModel.lyricAt(lines,value.position,lyrics?.type==='synced')
 document.body.classList.toggle('instrumental',!active.line)
 const key=`${track?.id}/${active.index}/${lyrics?.type}/${active.line?.text}`
 if(lastLine!==key||lastLineRef!==active.line){lastLine=key;lastLineRef=active.line;$('line').replaceChildren();$('line').classList.remove('phrase');void $('line').offsetWidth;$('line').classList.add('phrase');const line=active.line
  if(line&&active.accurate){for(const word of line.words){const span=document.createElement('span');span.className='word';span.textContent=word.word;$('line').append(span);if(word.space!==false)$('line').append(document.createTextNode(' '))}}
  else $('line').textContent=line?.text|| (lyrics?.type==='plain'?lines.slice(0,3).map(l=>l.text).join('\n'):track?.title||'Let the night unfold')
  $('previous').textContent=active.index>0?lines[active.index-1]?.text||'':'';$('following').textContent=active.index>=0?lines[active.index+1]?.text||'':''
  $('lyric-status').textContent=active.line?(active.accurate?'WORD TIMING':'LINE TIMING'):lyrics?.type==='plain'?'UNTIMED LYRICS · STATIC EXCERPT':lyrics?.instrumental?'INSTRUMENTAL':'THE MUSIC HAS ROOM TO BREATHE'
 }
 if(active.accurate)$('line').querySelectorAll('.word').forEach((el,i)=>{el.classList.toggle('active',i===active.word);el.classList.toggle('sung',value.position>=active.line.words[i].end)})
})
function draw(now){frame=requestAnimationFrame(draw);if(document.hidden||!nativeActive)return;const interval=1000/options.fps;if(now<nextDraw-.5)return;nextDraw=now+interval-Math.max(0,(now-nextDraw)%interval);if(!state.playing&&!dirty)return;dirty=false;const dt=Math.min(.1,(now-last)/1000);if(last)frameTimes.push(now-last);if(frameTimes.length>3600)frameTimes.shift();last=now;frames++
 const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio,options.quality==='high'?2:1.25),w=rect.width,h=rect.height;if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}ctx.setTransform(dpr,0,0,dpr,0,0)
 const live=state.playing&&now-lastPacket<500,energy=live?Math.min(1,(state.bands?.bass||0)*options.sensitivity):0,mid=live?(state.bands?.mid||0):0,high=live?(state.bands?.high||0):0
 palette=palette.map((n,i)=>n+(target[i]-n)*Math.min(1,dt*1.5));const rgb=palette.map(Math.round).join(',');document.documentElement.style.setProperty('--glow',rgb)
 ctx.fillStyle='#04091a';ctx.fillRect(0,0,w,h)
 if(options.scene!=='deep'){const glow=ctx.createRadialGradient(w*.58,h*.45,0,w*.5,h*.5,w*.7);glow.addColorStop(0,`rgba(${rgb},${.08+energy*.13*options.lighting})`);glow.addColorStop(.45,'#101d3944');glow.addColorStop(1,'#04091a');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h)}
 for(let i=0;i<(options.quality==='high'?150:70);i++){const s=stars[i];ctx.fillStyle=`rgba(208,222,255,${.18+(i%5)*.09+high*.25})`;ctx.beginPath();ctx.arc(s.x*w,s.y*h,s.r+(options.reducedMotion?0:high),0,Math.PI*2);ctx.fill()}
 if(options.scene==='lunar'){ctx.strokeStyle='#879eca35';ctx.lineWidth=1;for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(w*.5,h*1.7,w*(.75+i*.04),h*(.95+i*.02),0,0,Math.PI*2);ctx.stroke()}}
 const preset=localPreset||options.preset,box=$('sleeve').getBoundingClientRect(),cx=preset==='theater'?w*.5:box.x+box.width/2,cy=preset==='theater'?h*.45:box.y+box.height/2,r=preset==='theater'?Math.min(w,h)*.39:box.width/2+26
 ctx.lineWidth=1;ctx.strokeStyle=`rgba(${rgb},.25)`;ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.stroke()
 const spectrum=state.spectrum||[];for(let i=0;i<96;i++){const a=i/96*Math.PI*2-Math.PI/2,level=live?(spectrum[i]||0)*options.sensitivity:0,length=2+Math.min(1,level)*(options.reducedMotion?12:52*options.motion),rr=r+8+(live&&!options.reducedMotion?Math.min(12,(state.transient||0)*50*options.motion):0);ctx.lineWidth=preset==='theater'?1:2;ctx.strokeStyle=`rgba(${rgb},${.2+Math.min(1,level)*.65})`;ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr);ctx.lineTo(cx+Math.cos(a)*(rr+length),cy+Math.sin(a)*(rr+length));ctx.stroke()}
 if(live&&!options.reducedMotion){rotation+=dt*(.012+mid*.025)*options.motion;if(options.rotation)$('art').style.transform=`rotate(${rotation}rad)`;ctx.fillStyle=`rgba(${rgb},${.2+energy*.5})`;for(let i=0;i<12;i++){const angle=i/12*Math.PI*2+rotation,rad=r+80+(i%3)*22+energy*20*options.motion;ctx.beginPath();ctx.arc(cx+Math.cos(angle)*rad,cy+Math.sin(angle)*rad,1+high*2,0,Math.PI*2);ctx.fill()}}
 if(options.reducedMotion||!options.rotation)$('art').style.transform='none'
 $('edge').style.boxShadow=`inset 0 0 ${80+energy*100}px rgba(${rgb},${options.lighting*(.1+energy*.25)})`
}
function visibility(){const active=nativeActive&&!document.hidden;window.eclipse.visible(active);if(!active){cancelAnimationFrame(frame);frame=0}else if(!frame){last=0;nextDraw=0;frame=requestAnimationFrame(draw)}}
let visibilityVersion=0
window.eclipse.on('active',value=>{visibilityVersion++;nativeActive=!!value;visibility()})
// macOS can coalesce native show/hide notifications. Reconcile with the
// window itself so a missed show never leaves the animation stopped forever.
if(window.eclipse.visibilityState)setInterval(()=>{
 const version=++visibilityVersion
 window.eclipse.visibilityState().then(value=>{if(version!==visibilityVersion)return;if(nativeActive!==!!value){nativeActive=!!value;visibility()}}).catch(()=>{})
},1000)
document.addEventListener('visibilitychange',visibility)
window.addEventListener('resize',()=>{dirty=true});
window.addEventListener('pagehide',()=>{cancelAnimationFrame(frame);clearTimeout(idleTimer);canvas.width=canvas.height=0})
// Read-only counters for integration/performance observations, never audio simulation.
window.eclipseMetrics=()=>({frames,nativeActive,documentHidden:document.hidden,visible:nativeActive&&!document.hidden,fpsLimit:options.fps,quality:options.quality,palette:palette.slice(),artwork:$('sleeve').classList.contains('has-art'),artScheme:(state.track?.art||'').split(':')[0],frameTimes:frameTimes.slice(),analysis:state.analysis,bands:state.bands,playing:state.playing,position:state.position,track:state.track?.id,preset:localPreset||options.preset,reduced:options.reducedMotion,lyrics:$('line').textContent,canvasPixels:canvas.width*canvas.height})
wake()
