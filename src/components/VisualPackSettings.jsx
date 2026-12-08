import {useEffect, useState} from 'react'
import './VisualPackSettings.css'

function VisualPack({record, installed, pending, progress, selected, act, select}) {
  const colors = record.colors || Object.values(installed.colors)
  const update = installed && installed.version < record.version
  return <article className="visual-pack">
    <div aria-hidden="true" className="visual-pack-preview" data-scene={record.scene || installed.scene}
      style={{'--pack-sky': colors[0], '--pack-rim': colors[1], '--pack-wire': colors[2]}} />
    <div className="visual-pack-info">
      <h3>{record.name || record.id}</h3>
      {record.description && <p>{record.description}</p>}
      <small>{installed ? `Installed · v${installed.version}` : `Version ${record.version}`}
        {record.size ? ` · ${record.size < 1024 ? record.size + ' bytes' : (record.size / 1024).toFixed(1) + ' KB'} download` : ''}
      </small>
      {record.compatible === false && !installed && <p>This pack requires a different Moonflower version.</p>}
      {pending === record.id && progress?.id === record.id &&
        <progress aria-label={`Downloading ${record.name}`} value={progress.received} max={progress.total} />}
      <div className="visual-pack-actions">
        {installed && <button type="button" aria-pressed={selected} onClick={() => select(selected ? null : installed.id)}>
          {selected ? 'Use built-in scene' : 'Use in Eclipse'}
        </button>}
        {(!installed || update) && record.compatible !== false && (pending === record.id
          ? <button type="button" onClick={() => act('cancel', record.id)}>Cancel download</button>
          : <button type="button" disabled={!!pending} onClick={() => act('install', record.id)}>{update ? 'Update' : 'Download'}</button>)}
        {installed && <button type="button" disabled={!!pending} onClick={() => act('remove', record.id)}>Remove</button>}
      </div>
    </div>
  </article>
}

export default function VisualPackSettings({selected, select}) {
  const [directory, setDirectory] = useState({available: [], installed: []})
  const [pending, setPending] = useState('')
  const [progress, setProgress] = useState(null)
  const [feedback, setFeedback] = useState('')
  const api = window.electron?.visualPacks
  useEffect(() => {
    if (!api) return
    let current = true
    api.list().then(result => {
      if (!current) return
      if (result?.ok) setDirectory(result.value)
      else setFeedback('Could not open the installed visual packs.')
    }).catch(() => { if (current) setFeedback('Could not open the installed visual packs.') })
    const unsubscribe = api.onProgress(setProgress)
    return () => {current = false; unsubscribe()}
  }, [api])
  if (!api) return null
  const act = async (action, id) => {
    if (action === 'cancel') { await api.cancel(id); return }
    setPending(id || action)
    if (action === 'install') setProgress({id, received:0, total:directory.available.find(pack => pack.id === id)?.size || 1})
    setFeedback('')
    try {
      const response = await api[action](id)
      if (!response?.ok) {
        setFeedback(response?.error || 'The visual pack action could not finish.')
        return
      }
      setDirectory(response.value)
      if (action === 'remove' && selected === id) select(null)
      setFeedback({install: 'The visual pack is ready to use offline.', remove: 'Visual pack removed.', refresh: 'Catalog refreshed.'}[action])
    } catch {
      setFeedback('The visual pack action could not finish.')
    } finally { setPending(''); setProgress(null) }
  }
  const listed = new Set(directory.available.map(pack => pack.id))
  const all = [...directory.available, ...directory.installed.filter(pack => !listed.has(pack.id)).map(pack => ({id: pack.id}))]
  return <section className="preference-section visual-packs" aria-label="Visual packs">
    <header><h2>Visual packs</h2><p>Download additional looks for the built-in 3D scenes. Installed packs work offline.</p></header>
    {all.map(record => <VisualPack key={record.id} record={record} selected={selected === record.id}
      installed={directory.installed.find(pack => pack.id === record.id)} pending={pending} progress={progress} act={act} select={select} />)}
    <button type="button" disabled={!!pending} onClick={() => act('refresh')}>{pending === 'refresh' ? 'Checking catalog…' : 'Refresh catalog'}</button>
    {feedback && <p role="status">{feedback}</p>}
  </section>
}
