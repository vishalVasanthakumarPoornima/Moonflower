import React,{useEffect,useRef,useState} from 'react'
export default function MoonPreferences(){
  const [h,setH]=useState(null),[note,setNote]=useState(''),[report,setReport]=useState(null)
  const [saving,setSaving]=useState(false)
  const revision=useRef(0)
  useEffect(()=>{
    if (!window.electron?.hapticsStatus || h?.available === false || h?.detected) return
    let live=true
    const read=async()=>{
      const current=revision.current
      try {
        const value=await window.electron.hapticsStatus()
        if(live&&current===revision.current)setH(value)
      } catch {
        if(live&&current===revision.current)setNote('Could not read Haptic Feedback settings.')
      }
    }
    read()
    const timer=setInterval(read,2000)
    return()=>{live=false;clearInterval(timer)}
  },[h?.available,h?.detected])
  const saveFeedback=async value=>{
    revision.current++
    setSaving(true)
    setNote('')
    try { setH(await window.electron.hapticsEnable(value)) }
    catch (error) { setNote(error.message) }
    finally { revision.current++;setSaving(false) }
  }
  const testFeedback=async()=>{
    try {
      const requested=await window.electron.hapticsSelection()
      setNote(requested?'Feedback requested. Feel for a short pulse on the trackpad.':'Feedback could not be requested. Wait a moment and try again.')
    } catch (error) { setNote(error.message) }
  }
  return <section className="preference-section touch-preferences" aria-label="Touch & privacy">
    <header><p>Optional feedback, with your privacy in mind.</p></header>
    <label className="preference-toggle"><span><strong>Haptic Feedback</strong><small>{!window.electron?.hapticsStatus||h?.available===false?'Native feedback is unavailable on this build.':!h?'Checking feedback availability…':!h.detected?'Force Touch is unconfirmed. Press firmly inside this window on a compatible trackpad to activate feedback.':'Feedback accompanies navigation on your Force Touch trackpad.'}</small></span><input type="checkbox" aria-label="Haptic Feedback" disabled={!h?.available||saving} checked={!!h?.preference} onChange={e=>saveFeedback(e.target.checked)}/></label>
    {h?.available&&h.preference&&!h.detected&&<p role="status">Feedback is saved as on and waiting for a Force Touch press.</p>}
    {h?.enabled&&<button type="button" data-skip-haptics onClick={testFeedback}>Test feedback</button>}
    <details className="advanced-diagnostics"><summary>Advanced / Diagnostics</summary><p>Preview a privacy-safe report for troubleshooting.</p>
      <button type="button" disabled={!window.electron?.exportDiagnostics} onClick={()=>window.electron.exportDiagnostics().then(setReport).catch(e=>setNote(e.message))}>Export diagnostics / preview</button>
      {report&&<><button type="button" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='moonflower-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}>Save report</button><textarea aria-label="Privacy-safe diagnostics" readOnly value={JSON.stringify(report,null,2)}/></>}
    </details><p role="status">{note}</p>
  </section>
}
