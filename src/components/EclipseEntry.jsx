import React,{useEffect,useState} from 'react'
import { Moon } from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'
import { readEclipse } from '../eclipse/preferences'
export function EclipseLaunchButton({compact=false}) {
  const [active,setActive]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  useEffect(()=>{
    const bridge=window.electron
    if(!bridge?.eclipseState)return
    let live=true,received=false
    const remove=bridge.onEclipse('state',value=>{received=true;setActive(!!value)})
    bridge.eclipseState().then(value=>{if(live&&!received)setActive(!!value)}).catch(()=>{})
    return()=>{live=false;remove?.()}
  },[])
  const label=active?'Exit Eclipse':'Start Eclipse'
  return <><button type="button" data-eclipse-entry aria-pressed={active} aria-label={compact?'Eclipse':label} title={error||label} disabled={busy||!window.electron}
    className={compact?'eclipse-launch compact':'eclipse-launch'} onClick={async()=>{
      setBusy(true);setError('')
      try {const engine=await import('../eclipse/controller');if(await engine.eclipseActive())await engine.closeEclipse();else if(!readEclipse().enabled)setError('Enable Eclipse in its settings first.');else if(!await engine.openEclipse(readEclipse()))setError('Eclipse could not open. Try again.')}
      catch(e){setError(e.message)}finally{setBusy(false)}
    }}><svg className="eclipse-toggle-icon" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle className="eclipse-toggle-corona" cx="12" cy="12" r="8.2"/>
      <circle className="eclipse-toggle-disc" cx="12" cy="12" r="7.2"/>
      <path className="eclipse-toggle-rim" d="M5.5 9.8a7 7 0 0 1 10.4-3.7M17.6 16.3a7 7 0 0 1-5.1 2.8"/>
      <circle className="eclipse-toggle-star" cx="20" cy="5.5" r="1"/>
    </svg>{!compact&&label}</button>{error&&!compact&&<span role="status">{error}</span>}</>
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
