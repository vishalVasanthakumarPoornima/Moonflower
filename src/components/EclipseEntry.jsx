import React,{useEffect,useState} from 'react'
import { Moon, Play, Square } from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'
import { readEclipse } from '../eclipse/preferences'
export function EclipseLaunchButton({compact=false}) {
  const [active,setActive]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  useEffect(()=>{
    let live=true
    import('../eclipse/controller').then(engine=>{if(live)setActive(engine.eclipseActive())})
    const on=event=>setActive(!!event.detail)
    window.addEventListener('moonflower:eclipse-state',on)
    return()=>{live=false;window.removeEventListener('moonflower:eclipse-state',on)}
  },[])
  const label=active?'Exit Eclipse':'Start Eclipse'
  return <><button type="button" data-eclipse-entry aria-pressed={active} aria-label={label} title={error||label} disabled={busy||!window.electron}
    className={compact?'eclipse-launch compact':'eclipse-launch'} onClick={async()=>{
      setBusy(true);setError('')
      try {const engine=await import('../eclipse/controller');if(active)await engine.closeEclipse();else if(!readEclipse().enabled)setError('Enable Eclipse in its settings first.');else if(!await engine.openEclipse(readEclipse()))setError('Eclipse could not open. Try again.')}
      catch(e){setError(e.message)}finally{setBusy(false)}
    }}>{active?<Square size={14}/>:<Play size={14}/>} {!compact&&label}</button>{error&&!compact&&<span role="status">{error}</span>}</>
}
export default function EclipseEntry({collapsed=false}) {
  const navigate=useNavigate(),location=useLocation()
  return <div className={`eclipse-navigation ${collapsed?'is-collapsed':''}`}>
    <button type="button" data-nav-label="Eclipse" aria-label="Eclipse settings" title="Eclipse settings" aria-current={location.pathname==='/eclipse'?'page':undefined} onClick={()=>navigate('/eclipse')}>
      <Moon size={18}/>{!collapsed&&<span>Eclipse</span>}
    </button>
    <EclipseLaunchButton compact />
  </div>
}
