import React,{useEffect,useState} from 'react'
import { eclipsePreferencesChanged,readEclipse,saveEclipse } from '../eclipse/preferences'
import { EclipseLaunchButton } from './EclipseEntry'
import VisualPackSettings from './VisualPackSettings'
import WorkspaceHeading from './WorkspaceHeading'
const groups=[
  {title:'General',description:'A separate space for listening. Editing these settings never starts Eclipse.',toggles:[['enabled','Enable Eclipse','Make the listening environment available.'],['autoHide','Auto-hide controls and pointer','Turn off to keep the controls visible.']],selects:[['idleSeconds','Hide controls after',[2,3,5,8,12].map(seconds=>[seconds,`${seconds} seconds`])]]},
  {title:'Scenes & presets',description:'Choose the visual character of your listening space.',selects:[['preset','Preset',[['orbit','Celestial Orbit'],['theater','Lyric Theater'],['fusion','Eclipse Fusion']]],['scene','Scene',[['nebula','Nebula'],['lunar','Moonlit horizon'],['deep','Deep space'],['garden','Umbra Garden · 3D'],['passage','Penumbra Passage · 3D'],['tide','Astral Tide · 3D']]]],toggles:[['rotation','Rotate artwork','Let the album artwork turn slowly.'],['cinematic','Cinematic scene sequence','Blend between the built-in 3D scenes during a track.']],ranges:[['lighting','Lighting',0,1]]},
  {title:'Lyrics & animation',description:'Reduced motion keeps the 3D viewpoint still while lighting follows the music.',selects:[['style','Lyric typography',[['editorial','Editorial'],['monument','Monument'],['whisper','Whisper'],['kinetic','Kinetic focus'],['spatial','Spatial drift']]],['placement','Lyric placement',[['center','Centered'],['lower','Lower on screen']]],['motionPreference','Background motion',[['system','Follow macOS'],['reduced','Reduce motion'],['full','Full motion in Eclipse']]]],ranges:[['motion','Animation intensity',0,1]]},
  {title:'Audio reactivity',description:'Adjust how strongly the scene responds to your music.',ranges:[['sensitivity','Sensitivity',.25,3]]},
  {title:'Performance & quality',description:'Balance visual detail, smoothness and battery life.',selects:[['quality','Visual quality',[['balanced','Balanced'],['high','High detail']]],['fps','Frame rate',[[30,'30 FPS'],[60,'60 FPS']]]],toggles:[['batterySaver','Save energy on battery','Reduce animation work while running on battery power.']]},
  {title:'Desktop & display',description:'Fullscreen is the primary experience. The experimental macOS desktop window can be obscured by Finder wallpaper or Spaces. No screen capture or Accessibility access is used.',toggles:[['desktop','Use as desktop background','Open behind your windows instead of fullscreen. Available on macOS.']],display:true},
]
export default function EclipseSettings(){
  const [value,setValue]=useState(readEclipse),[displays,setDisplays]=useState([]),[note,setNote]=useState('Changes apply the next time you start Eclipse.')
  useEffect(()=>{let live=true;window.electron?.eclipseEnvironment?.().then(v=>{if(live)setDisplays(v?.displays||[])}).catch(()=>{});return()=>{live=false}},[])
  useEffect(()=>{
    const refresh=()=>setValue(readEclipse())
    window.addEventListener(eclipsePreferencesChanged,refresh)
    return()=>window.removeEventListener(eclipsePreferencesChanged,refresh)
  },[])
  const update=(key,v)=>{
    const next={...readEclipse(),[key]:v}
    if(key==='scene'){next.packId=null;next.cinematic=false}
    if(key==='cinematic'&&v)next.packId=null
    if(key==='packId'&&v)next.cinematic=false
    try{saveEclipse(next);setNote(['scene','cinematic','packId'].includes(key)?'Background saved on this Mac.':'Saved on this Mac. Changes apply the next time you start Eclipse.');if(key==='enabled'&&!v)import('../eclipse/controller').then(engine=>engine.closeEclipse()).catch(()=>{})}
    catch{setNote('Could not save. Please try the change again.')}
  }
  return <div className="eclipse-preferences page-canvas" data-eclipse-settings>
    <WorkspaceHeading eyebrow="A SPACE FOR LISTENING" title="Eclipse settings" description="Your music, in another atmosphere."><EclipseLaunchButton /></WorkspaceHeading>
    <p className="preference-save-note" role="status">{note} Escape exits fullscreen; the sidebar stop button closes desktop mode.</p>
    <div className="eclipse-preference-grid">{groups.map(group=><section className="preference-section" key={group.title} aria-label={group.title}>
      <header><h2>{group.title}</h2><p>{group.description}</p></header>
      {group.toggles?.map(([key,label,description])=><label className="preference-toggle" key={key}><span><strong>{label}</strong><small>{description}</small></span><input type="checkbox" aria-label={label} checked={value[key]} onChange={e=>update(key,e.target.checked)}/></label>)}
      {group.selects?.map(([key,label,choices])=><label className="preference-field" key={key}><span>{label}</span><select aria-label={`Eclipse ${key==='idleSeconds'?label:key}`} disabled={key==='idleSeconds'&&!value.autoHide} value={value[key]} onChange={e=>update(key,typeof choices[0][0]==='number'?Number(e.target.value):e.target.value)}>{choices.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>)}
      {group.ranges?.map(([key,label,min,max])=><label className="preference-range" key={key}><span>{label}<output>{Number(value[key]).toFixed(2)}</output></span><input aria-label={`Eclipse ${key}`} type="range" min={min} max={max} step=".05" value={value[key]} onChange={e=>update(key,Number(e.target.value))}/></label>)}
      {group.display&&<label className="preference-field"><span>Display</span><select aria-label="Eclipse display" value={value.display} onChange={e=>update('display',e.target.value)}><option value="current">Current display</option>{displays.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select></label>}
    </section>)}</div>
    <VisualPackSettings selected={value.packId} select={id=>update('packId',id)} />
  </div>
}
