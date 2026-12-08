import { useEffect, useState } from 'react'
import WorkspaceHeading from './WorkspaceHeading'
import {ambientChanged, ambientStatus, readAmbient, updateAmbient} from '../ambient/controller'

const controls = [
  ['intensity', 'Intensity', 0, 1], ['sensitivity', 'Sensitivity', .25, 3],
  ['thickness', 'Edge thickness', .1, 1], ['speed', 'Flow speed', 0, 1],
]
export default function AmbientSettings() {
  const [settings, setSettings] = useState(readAmbient)
  const [status, setStatus] = useState(ambientStatus)
  useEffect(() => {
    const refresh = () => { setSettings(readAmbient()); setStatus(ambientStatus()) }
    window.addEventListener(ambientChanged, refresh)
    refresh()
    return () => window.removeEventListener(ambientChanged, refresh)
  }, [])
  const update = (key, value) => {
    const next = {...readAmbient(), [key]: value}
    setSettings(next)
    void updateAmbient(next)
  }
  const displays = status.environment?.displays || []
  const unavailable = !['primary', 'all'].includes(settings.display) && !displays.some(d => d.id === settings.display)
  const supported = window.electron?.platform === 'darwin'
  return <div className="eclipse-preferences page-canvas" data-ambient-settings>
    <WorkspaceHeading title="Ambient lighting" description="Music-reactive edge lighting and floating lyrics while you use other apps." />
    <p className="preference-save-note" role="status">{status.error || (!supported ? 'Ambient lighting is available on macOS.'
      : !settings.enabled ? (settings.lyrics ? 'Floating lyrics follow tracks with synchronized lyrics.' : 'Ambient effects are off.')
        : settings.intensity === 0 ? 'Intensity is set to zero.'
          : status.hasPCM ? 'Lighting follows Moonflower playback.' : 'Waiting for a Moonflower playback signal.')}</p>
    <div className="eclipse-preference-grid">
      <section className="preference-section" aria-label="Displays">
        <header><h2>Displays</h2></header>
        <label className="preference-toggle"><span><strong>Enable ambient lighting</strong><small>The glow follows playback while you work in other apps.</small></span>
          <input type="checkbox" checked={settings.enabled} disabled={!supported} onChange={e=>update('enabled', e.target.checked)}/></label>
        <label className="preference-toggle"><span><strong>Show floating lyrics</strong><small>Show the active synchronized line without taking focus.</small></span>
          <input type="checkbox" checked={settings.lyrics} disabled={!supported} onChange={e=>update('lyrics', e.target.checked)}/></label>
        <label className="preference-field"><span>Display</span><select value={settings.display} onChange={e=>update('display', e.target.value)}>
          <option value="primary">Primary display</option><option value="all">All displays</option>
          {displays.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}
          {unavailable && <option value={settings.display}>Disconnected · using primary display</option>}
        </select></label>
        <label className="preference-field"><span>Frame rate</span><select value={settings.fps} onChange={e=>update('fps', Number(e.target.value))}>
          {[20,30,60].map(fps => <option key={fps} value={fps}>{fps} FPS</option>)}
        </select></label>
        <label className="preference-toggle"><span><strong>Save energy on battery</strong><small>Reduce lighting frame rate on battery power.</small></span>
          <input type="checkbox" checked={settings.batterySaver} onChange={e=>update('batterySaver',e.target.checked)}/></label>
      </section>
      <section className="preference-section" aria-label="Color and movement">
        <header><h2>Color and movement</h2></header>
        <label className="preference-field"><span>Lighting effect</span><select value={settings.effect} onChange={e=>update('effect', e.target.value)}>
          <option value="drift">Drift</option><option value="tide">Tide</option><option value="pulse">Pulse</option>
        </select></label>
        <label className="preference-field"><span>Palette</span><select value={settings.palette} onChange={e=>update('palette',e.target.value)}>
          <option value="artwork">Album artwork</option><option value="fixed">Custom color</option>
        </select></label>
        {settings.palette === 'fixed' && <label className="preference-field"><span>Custom color</span><input type="color" value={settings.color} onChange={e=>update('color',e.target.value)}/></label>}
        {controls.map(([key,label,min,max])=><label className="preference-range" key={key}>
          <span>{label}<output>{Number(settings[key]).toFixed(2)}</output></span>
          <input type="range" min={min} max={max} step=".05" value={settings[key]} onChange={e=>update(key,Number(e.target.value))}/>
        </label>)}
      </section>
    </div>
  </div>
}
