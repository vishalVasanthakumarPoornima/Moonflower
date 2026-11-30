import React,{useEffect,useState} from 'react'
export default function MoonPreferences(){
  const [h,setH]=useState({}),[note,setNote]=useState(''),[report,setReport]=useState(null)
  useEffect(()=>{let live=true;const read=()=>window.electron?.hapticsStatus?.().then(value=>{if(live)setH(value)}).catch(()=>{});read();const timer=setInterval(read,2000);return()=>{live=false;clearInterval(timer)}},[])
  return <section className="preference-section touch-preferences" aria-label="Touch & privacy">
    <header><p>Optional feedback, with your privacy in mind.</p></header>
    <label className="preference-toggle"><span><strong>Haptic Feedback</strong><small>{!h.available?'Native feedback is unavailable on this build.':!h.detected?'Press firmly on a Force Touch trackpad inside this window to detect support. If nothing changes, this input device has not demonstrated Force Touch support. No permissions are needed.':'Feedback accompanies navigation on your Force Touch trackpad.'}</small></span><input type="checkbox" aria-label="Haptic Feedback" disabled={!h.detected} checked={!!h.enabled} onChange={e=>window.electron.hapticsEnable(e.target.checked).then(value=>{setH(value);setNote('')}).catch(e=>setNote(e.message))}/></label>
    {h.preference&&!h.enabled&&<p role="status">Feedback is saved as on, but unavailable until a Force Touch press is detected in this session. <button type="button" onClick={()=>window.electron.hapticsEnable(false).then(setH).catch(e=>setNote(e.message))}>Turn off saved feedback</button></p>}
    <details className="advanced-diagnostics"><summary>Advanced / Diagnostics</summary><p>Preview a privacy-safe report for troubleshooting.</p>
      <button type="button" disabled={!window.electron?.exportDiagnostics} onClick={()=>window.electron.exportDiagnostics().then(setReport).catch(e=>setNote(e.message))}>Export diagnostics / preview</button>
      {report&&<><button type="button" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='moonflower-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}>Save report</button><textarea aria-label="Privacy-safe diagnostics" readOnly value={JSON.stringify(report,null,2)}/></>}
    </details><p role="status">{note}</p>
  </section>
}
