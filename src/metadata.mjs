export const labels = {
  title:'Title',artist:'Artist',album:'Album',album_artist:'Album artist',genres:'Genres',release_date:'Release date or year',
  track_num:'Track number',track_total:'Total tracks',disc_num:'Disc number',disc_total:'Total discs',
  composer:'Composer',record_label:'Record label',compilation:'Compilation'
}
export const templates = ['{artist} - {title}','{title}','{track_num} - {title}','{track_num} - {artist} - {title}']
const clean = value => value.normalize('NFC').trim().replace(/\s+/g,' ')
const fold = value => clean(value).toLowerCase()
const required = ['title','artist','album','album_artist','track_num']
export function checkMetadata(rows) {
  const groups = new Map(), duplicates = new Map(), candidates = new Map()
  const results = rows.map(row=>{
    const issues = [...row.issues], suggestions = {}
    const item = {...row,issues,suggestions}
    const {tags,library,file,art,hash}=row
    const group = (map,key) => {
      if (!map.has(key)) map.set(key,[])
      map.get(key).push(item)
    }
    const audio = hash?.audio_hash || hash?.sha256
    if (audio) group(duplicates,audio)
    if (tags.title && tags.artist && library.duration>0) group(candidates,JSON.stringify([fold(tags.artist),fold(tags.title),Math.round(library.duration)]))
    group(groups,file.slice(0,file.lastIndexOf('/')))
    if (!art) issues.push('No embedded artwork')
    for (const [key,value] of Object.entries(tags)) {
      if (value && clean(value)!==value) {
        issues.push('Whitespace · '+labels[key])
        suggestions[key]=clean(value)
      }
      if (!value && required.includes(key)) {
        issues.push('Missing '+labels[key].toLowerCase())
        const inferred = library[key]
        if (inferred && !/^unknown( |$)/i.test(inferred)) suggestions[key]=String(inferred)
      }
    }
    if (tags.release_date && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(tags.release_date)) issues.push('Review date format')
    for (const key of ['disc','track']) {
      if (+tags[key+'_num'] > +tags[key+'_total'] && tags[key+'_total']) issues.push(key+' number exceeds total')
    }
    if (+tags.disc_total>1 && !tags.disc_num) issues.push('Missing disc number')
    return item
  })
  for (const list of duplicates.values()) if (list.length>1) for (const r of list) r.issues.push('Possible duplicate audio · '+list.length+' files')
  for (const list of candidates.values()) if (list.length>1) for (const r of list) {
    if (!r.issues.some(i=>i.startsWith('Possible duplicate audio'))) r.issues.push('Similar title, artist and duration · review editions')
  }
  for (const list of groups.values()) {
    const numbers = new Map()
    for (const r of list) {
      const t=r.tags
      if (!t.track_num || !t.album) continue
      const key=JSON.stringify([fold(t.album),t.disc_num||'1',t.track_num])
      if (numbers.has(key)) {
        for (const other of [r,numbers.get(key)]) if (!other.issues.includes('Repeated track number on disc')) other.issues.push('Repeated track number on disc')
      } else numbers.set(key,r)
    }
    for (const k of ['album','album_artist','release_date','disc_total','track_total']) {
      const counts = new Map()
      for (const r of list) {
        const v = r.tags[k]
        if (v) counts.set(v,(counts.get(v)||0)+1)
      }
      if (!counts.size) continue
      const [likely,n] = [...counts].sort((a,b)=>b[1]-a[1])[0]
      for (const r of list) {
        const v=r.tags[k]
        if (v && v!==likely) r.issues.push((fold(v)===fold(likely)?'Capitalization':'Folder variation')+' · '+labels[k])
        if (n>list.length/2 && v!==likely && (!v || fold(v)===fold(likely))) r.suggestions[k]=likely
      }
    }
  }
  return results
}
export function planChanges(rows,{shared={},individual={},names={},pattern,sequence,image,undo}) {
  return rows.map((row,index)=>{
    if (undo) return {...row,undo:true,changed:row.undo,edits:{}}
    const edits={...individual[row.id],...shared}
    if (sequence!=='') edits.track_num=String(Number(sequence)+index)
    for (const key in edits) {
      edits[key]=edits[key].trim()
      if (edits[key]===row.tags[key]) delete edits[key]
    }
    const next={...row.tags,...edits}
    const name=row.file.split('/').pop(),ext=name.slice(name.lastIndexOf('.'))
    let stem=names[row.id],error=''
    if (pattern!=null) {
      stem=pattern.replace(/\{([^}]+)\}/g,(_,key)=>{
        if (!Object.hasOwn(labels,key) || !next[key]) {error='Missing template field · '+key;return ''}
        return key==='track_num'?next[key].padStart(2,'0'):next[key]
      }).replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').trim()
    }
    if (stem!=null && (!stem || /^\.|[. ]$|[\\/:*?"<>|\x00-\x1f]/.test(stem) || new TextEncoder().encode(stem+ext).length>255)) error='Invalid filename'
    if (edits.title==='' || edits.artist==='') error='Title and artist are required'
    if (stem+ext===name) stem=undefined
    const changed=!!(image || Object.keys(edits).length || stem!=null)
    if (row.reason && (image || Object.keys(edits).length)) error=row.reason
    return {...row,edits,stem,changed,error,name,ext,nextName:stem==null?name:stem+ext}
  })
}
