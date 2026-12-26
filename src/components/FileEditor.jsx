import React,{useEffect,useMemo,useRef,useState} from 'react'
import Modal from './Modal'
import {api} from '../api'
import {checkMetadata,labels,planChanges,templates} from '../metadata.mjs'
import {usePlayerStore} from '../store/player'

const button='rounded-lg border border-border px-3 py-1.5 text-xs hover:border-accent/60 hover:text-accent disabled:opacity-40'
const input='w-full min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-sm text-white focus:border-accent outline-none'
const tabs=['Tags','Numbering','Filenames','Artwork','Metadata Check','Preview']
const perPage=30
function Page({list,render}) {
  const [page,setPage]=useState(0)
  const start=Math.max(0,Math.min(page,Math.ceil(list.length/perPage)-1))*perPage
  return <>
    {list.length>perPage && <div className="flex items-center gap-3">
      <button className={button} disabled={!start} onClick={()=>setPage(start/perPage-1)}>Previous</button>
      {start+1}–{Math.min(list.length,start+perPage)} of {list.length}
      <button className={button} disabled={start+perPage>=list.length} onClick={()=>setPage(start/perPage+1)}>Next</button>
    </div>}
    {list.slice(start,start+perPage).map((r,i)=><div key={r.id} className="border-b border-border py-2 space-y-1 break-words">{render(r,start+i)}</div>)}
  </>
}
export default function FileEditor({tracks,folders,check=false,onClose,onSaved,onLibrary}) {
  const [focus,setFocus]=useState(null)
  const [tab,choose]=useState(check?'Metadata Check':'Tags')
  const [rows,setRows]=useState([]), [busy,setBusy]=useState('Reading embedded tags')
  const [errors,setErrors]=useState([]), [result,setResult]=useState('')
  const [shared,setShared]=useState({}),[individual,setIndividual]=useState({})
  const [names,setNames]=useState({}), [template,setTemplate]=useState(templates[0]), [custom,setCustom]=useState('')
  const [rename,setRename]=useState(false),[sequence,setSequence]=useState('')
  const [image,setImage]=useState(null),[undo,setUndo]=useState(false)
  const [lookup,setLookup]=useState(null),[message,setMessage]=useState('')
  const cancelled=useRef(false)
  const setTab=name=>{choose(name);setMessage('')}
  useEffect(()=>{
    let live=true
    cancelled.current=false
    async function scan(){
      const entries=tracks || await window.electron.metadataList(folders)
      const ids=[...new Set(entries.map(t=>t.id))]
      const files=[],fail=[]
      for(const id of ids) {
        if (!live || cancelled.current) break
        try {files.push(await window.electron.metadataInspect(id))}
        catch(e){fail.push((entries[files.length+fail.length]?.title || id)+' · '+e.message)}
        if(live && (files.length+fail.length)%10===0) setBusy('Reading '+(files.length+fail.length)+' / '+ids.length)
      }
      if (!live) return
      setErrors(fail)
      if (cancelled.current) setResult('Check cancelled. No files changed.')
      else setRows(checkMetadata(files))
      setBusy('')
    }
    scan().catch(e=>{if(live){setErrors([e.message]);setBusy('')}})
    return ()=>{live=false;cancelled.current=true}
  },[])
  const plan=useMemo(()=>planChanges(rows,{shared,individual,names,sequence,image,undo,
    pattern:rename?(template==='custom'?custom:template):null}),[rows,shared,individual,names,sequence,image,undo,rename,template,custom])
  const changed=plan.filter(r=>r.changed)
  const first=rows[0], single=rows.length===1
  const common=useMemo(()=>Object.fromEntries(Object.keys(labels).map(k=>[k,rows.every(r=>r.tags[k]===first?.tags[k])?first?.tags[k]:null])),[rows])
  function change(key,value){
    const next={...shared}
    if (value===undefined) delete next[key]
    else next[key]=value
    setShared(next)
  }
  const field=key=>{
    const mixed=common[key]===null
    const value=shared[key]??common[key]??''
    const props={className:input,value,onChange:e=>change(key,e.target.value),disabled:key==='track_num' && sequence!==''}
    return <div key={key} className="min-w-0 space-y-1">
      <div className="flex items-center justify-between text-muted">{labels[key]}
        {key in shared?<button className="text-accent" onClick={()=>change(key,undefined)}>Revert</button>:mixed && <button onClick={()=>change(key,'')}>Clear all</button>}
      </div>
      {key==='compilation'?<select aria-label={labels[key]} {...props}><option value="">{mixed && !(key in shared)?'Mixed · unchanged':'Unset'}</option><option value="1">Yes</option><option value="0">No</option></select>:
        <input aria-label={labels[key]} {...props} placeholder={mixed && !(key in shared)?'Mixed · unchanged':key==='release_date'?'YYYY or YYYY-MM-DD':'Missing embedded tag'} />}
      {single && !common[key] && first.library[key] && <button className="text-left text-accent" onClick={()=>change(key,String(first.library[key]))}>Use library value · {first.library[key]}</button>}
    </div>
  }
  function reorder(index,offset){
    const next=[...rows]
    next.splice(index+offset,0,...next.splice(index,1))
    setRows(next)
  }
  function suggest(row,key,value) {
    const next={...individual[row.id]}
    if(value===undefined) delete next[key]
    else next[key]=value
    setIndividual({...individual,[row.id]:next})
  }
  async function search(row) {
    setMessage('Searching iTunes…')
    setLookup(null)
    try {
      const options=await window.electron.metadataLookup(row.id)
      setLookup({id:row.id,options})
      setMessage(options.length?'Select individual values to include in the preview.':'No matches')
    }catch(e){setMessage(e.message)}
  }
  async function artwork(url){
    try {
      if (url) setImage(await window.electron.metadataCover(url))
      else {
        const file=await api.openFile([{name:'Cover',extensions:['png','jpeg','jpg','webp']}])
        if (file) setImage(await api.readFileAsDataURL(file))
      }
      setTab('Artwork')
    } catch(e){setMessage(e.message)}
  }
  async function save(){
    cancelled.current=false
    const updated=[],failed=[]
    for (const [i,r] of changed.entries()){
      if(cancelled.current) break
      setBusy((undo?'Restoring ':'Saving ')+(i+1)+' / '+changed.length)
      try {
        const saved=await window.electron.metadataSave(r.id,{stamp:r.stamp,edits:r.edits,stem:r.stem,image:undo?null:image,undo})
        updated.push(saved)
      }catch(e){failed.push(r.file+' · '+e.message)}
    }
    setErrors([...errors,...failed])
    setResult((cancelled.current?'Stopped. ':'')+updated.length+' of '+changed.length+(undo?' restored from backup.':' files saved and verified.')+' Reopen to review or undo.')
    setBusy('')
    if(updated.length){
      usePlayerStore.getState().syncTracks(updated)
      onSaved?.(updated)
      window.dispatchEvent(new Event('lokal:refresh'))
    }
  }
  const problemRows=rows.filter(r=>r.issues.length || Object.keys(r.suggestions).length)
  return <Modal open title={check?'Metadata Check':tracks?.length===1?'Edit Track':'Edit Tracks'} width="max-w-3xl" onClose={()=>busy?cancelled.current=true:onClose()}>
    <div className="space-y-4 text-xs text-white">
      {busy?<div className="flex justify-between items-center" role="status">{busy}<button className={button} onClick={()=>{cancelled.current=true;setBusy('Stopping after this file…')}}>Cancel</button></div>:
      result?<p className="text-accent" role="status">{result}</p>:!first?<p>No accessible local files</p>:<>
        <div className="flex flex-wrap gap-1">{tabs.map(name=><button key={name} disabled={undo && name!=='Preview'} className={button+(tab===name?' bg-accent/15 text-accent border-accent/50':'')} onClick={()=>setTab(name)}>{name}</button>)}</div>
        <div className="text-muted truncate" title={single?first.file:''}>{single?first.file:rows.length+' files · Only changed fields will be written'}</div>
        {single && first.reason && <div className="text-yellow-300">{first.reason} · Embedded changes unavailable</div>}
        {message && <p role="status" className="text-accent">{message}</p>}
        <div className="space-y-3 max-h-[48vh] overflow-y-auto pr-1">
          {tab==='Tags' && <>
            <div className="grid grid-cols-2 gap-3">{['title','artist','album','album_artist','genres','release_date','composer','record_label','compilation'].map(field)}</div>
            <p className="text-muted">Separate multiple values with semicolons. Library values may be inferred. Use Numbering for tracks and discs.</p>
            {onLibrary && <button className={button} onClick={onLibrary}>Moonflower only · {single?"clips, flags and audio features":"advanced batch operations"}</button>}
          </>}
          {tab==='Numbering' && <>
            <div className="grid grid-cols-2 gap-3">{['track_num','track_total','disc_num','disc_total'].map(field)}</div>
            {!single && <label className="block">Sequential numbering · start at
              <input type="number" min="1" value={sequence} onChange={e=>setSequence(e.target.value)} className={input} placeholder="Off · preserve individual numbers" /></label>}
            <Page list={plan} render={(r,i)=><div className="flex items-center gap-2">
              <button className={button} disabled={!i} onClick={()=>reorder(i,-1)}>↑</button>
              <button className={button} disabled={i===rows.length-1} onClick={()=>reorder(i,1)}>↓</button>
              <span className="text-accent">{r.edits.track_num??r.tags.track_num}</span>{r.name}</div>}/>
          </>}
          {tab==='Filenames' && <>
            <label className="flex gap-2"><input type="checkbox" checked={rename} onChange={e=>setRename(e.target.checked)} />Rename using metadata</label>
            {rename && <><select className={input} value={template} onChange={e=>setTemplate(e.target.value)}>{templates.map(t=><option key={t} value={t}>{t.replace(/\{(\w+)\}/g,(_,k)=>labels[k])}</option>)}<option value="custom">Custom format</option></select>
            {template==='custom' && <input value={custom} className={input} placeholder="{disc_num}-{track_num} {artist} - {title}" onChange={e=>setCustom(e.target.value)}/>}</>}
            <p className="text-muted">Folders and extensions stay fixed. Matching .lrc, .elrc and .srt files follow the new name.</p>
            <Page list={plan} render={r=><>
              <button className="text-accent text-left break-all" onClick={()=>api.showItemInFolder(r.file)}>Reveal in Finder · {r.file}</button>
              <div className="flex items-center gap-2"><input aria-label="Filename" className={input} disabled={rename} value={r.stem??r.name.slice(0,-r.ext.length)} onChange={e=>setNames({...names,[r.id]:e.target.value})}/>{r.ext}</div>
              <p data-testid="track-edit-file-size">{(r.size/1e6).toFixed(2)} MB · {r.error || r.nextName}</p>
              {r.backup && <p className="text-muted">Recovery copy · {r.backup}</p>}
            </>}/>
          </>}
          {tab==='Artwork' && <>
            {single && first.library.artwork_path && <div><img src={api.fileURL(first.library.artwork_path)} className="h-28 rounded-lg" alt="Current library cover"/>Library cover · {first.art?'embedded picture present':'no embedded picture'}</div>}
            {image?<img className="h-36 rounded-xl" src={image} alt="New front cover"/>:<p>{rows.filter(r=>r.art).length} of {rows.length} have embedded artwork</p>}
            <button className={button} onClick={()=>artwork()}>Choose front cover for {rows.length} files</button>
            {image && <button className={button} onClick={()=>setImage(null)}>Cancel replacement</button>}
            <p>For online artwork, search iTunes in Metadata Check.</p>
          </>}
          {tab==='Metadata Check' && <>
            <p>{problemRows.length} files to review · Folder variations and optional fields can be intentional.</p>
            <button className={button} onClick={()=>setIndividual(Object.fromEntries(rows.map(r=>[r.id,r.suggestions])))}>Select all suggested corrections</button>
            <button className={button} onClick={()=>setIndividual({})}>Clear corrections</button>
            <Page list={single?rows:[...problemRows,...rows.filter(r=>!r.issues.length && !Object.keys(r.suggestions).length)]} render={r=><>
              <p className="font-medium break-all">{r.file}</p>
              <p className="text-muted">{r.issues.join(' · ') || 'No issues detected'}</p>
              {Object.entries(r.suggestions).map(([k,v])=><label key={k} className="flex gap-2">
                <input type="checkbox" checked={individual[r.id]?.[k]===v} onChange={e=>suggest(r,k,e.target.checked?v:undefined)}/>{labels[k]} · {r.tags[k]||'Missing'} → {v}</label>)}
              <button className={button} onClick={()=>setFocus(focus===r.id?null:r.id)}>Edit this file</button>
              {focus===r.id && <div className="grid grid-cols-2 gap-2">{Object.entries(labels).map(([k,label])=><label key={k}>{label}
                <input className={input} disabled={k in shared || (k==='track_num' && sequence!=='')} value={individual[r.id]?.[k]??r.tags[k]} placeholder={k==='compilation'?'1 or 0':'Missing'} onChange={e=>suggest(r,k,e.target.value)}/>
              </label>)}</div>}
              <button className={button} onClick={()=>search(r)}>Search iTunes with title and artist</button>
              {lookup?.id===r.id && lookup.options.map((o,i)=><div className="p-2 rounded-lg bg-card flex flex-wrap gap-1" key={i}>
                {Object.entries(o).filter(([k,v])=>v && k!=='cover').map(([k,v])=><button key={k} className={button+(individual[r.id]?.[k]===v?' text-accent':'')} onClick={()=>suggest(r,k,individual[r.id]?.[k]===v?undefined:v)}>{labels[k]} · {v}</button>)}
                {o.cover && <button className={button} onClick={()=>artwork(o.cover)}>Preview cover for selection</button>}
              </div>)}
            </>}/>
          </>}
          {tab==='Preview' && <>
            {!changed.length && <p>No changes selected</p>}
            <Page list={changed} render={r=><>
              <p className="break-all">{r.file}</p>
              {undo?<p>Restore previous file and name from {r.backup}</p>:<>
                {r.stem!=null && <p className="text-accent">→ {r.nextName} · Matching lyrics sidecars follow this name</p>}
                {Object.entries(r.edits).map(([k,v])=><p key={k}>{labels[k]} · {r.tags[k]||'Missing'} → <span className="text-accent">{v||'Remove'}</span></p>)}
                {image && <p>Replace front cover</p>}
                {r.error && <p className="text-red-300">{r.error}</p>}
              </>}
            </>}/>
          </>}
        </div>
        <div className="flex justify-between items-center gap-3 border-t border-border pt-3">
          {rows.some(r=>r.undo)?<button className={button} onClick={()=>{setUndo(!undo);setTab('Preview')}}>{undo?'Cancel restore':'Review undo'}</button>:<span className="text-muted">One backup per edited file stays in its folder.</span>}
          {tab==='Preview'?<button className={button+' bg-accent/20'} disabled={!changed.length || changed.some(r=>r.error)} onClick={save}>{undo?'Restore':'Apply to'} {changed.length} files</button>:<button className={button+' bg-accent/20'} onClick={()=>setTab('Preview')}>Review {changed.length} changes →</button>}
        </div>
      </>}
      {!!errors.length && <details open><summary>{errors.length} errors</summary>{errors.map((error,i)=><p key={i} className="text-red-300 break-all">{error}</p>)}</details>}
      {!busy && (result || !first) && <button className={button} onClick={onClose}>Close</button>}
    </div>
  </Modal>
}
