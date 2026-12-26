// Runs on the existing metadata worker. Only the caller's private staging
// copy is ever passed to TagLib. music-metadata is an independent parser.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { audioIdentity } = require('./playlists/audioIdentity')
const { parseFile } = require('./musicMetadata')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const fields = {
  title:'TITLE', artist:'ARTIST', album:'ALBUM', album_artist:'ALBUMARTIST',
  track_num:'TRACKNUMBER', track_total:'TRACKTOTAL', disc_num:'DISCNUMBER', disc_total:'DISCTOTAL',
  release_date:'DATE', genres:'GENRE', composer:'COMPOSER', record_label:'LABEL', compilation:'COMPILATION',
}
const aliases = {track_total:['TOTALTRACKS'],disc_total:['TOTALDISCS'],album_artist:['ALBUM ARTIST'],record_label:['PUBLISHER']}
const nativeKeys = {
  TIT2:'title',TPE1:'artist',TPE2:'album_artist',TALB:'album',TRCK:'track_num',TPOS:'disc_num',
  TCON:'genres',TCOM:'composer',TPUB:'record_label',TCMP:'compilation',TDRC:'release_date',TYER:'release_date',
  '©nam':'title','©ART':'artist',aART:'album_artist','©alb':'album',trkn:'track_num',disk:'disc_num',
  '©day':'release_date','©gen':'genres','©wrt':'composer',cpil:'compilation','----:com.apple.iTunes:publisher':'record_label'
}
for (const [key,name] of Object.entries(fields)) {
  nativeKeys[name]=key
  for (const alias of aliases[key] || []) nativeKeys[alias]=key
}
const numbers = ['track_num','track_total','disc_num','disc_total']
const lists = ['artist','genres','composer','album_artist']
const values = s => String(s || '').split(';').map(v=>v.trim()).filter(Boolean)
const join = a => Array.isArray(a) ? a.join('; ') : a
function tagsOf(c) {
  const tags = {
    title:c.title, artist:join(c.artists) || c.artist, album:c.album, album_artist:join(c.albumartists) || c.albumartist,
    track_num:c.track?.no, track_total:c.track?.of, disc_num:c.disk?.no, disc_total:c.disk?.of,
    release_date:c.date || c.year, genres:join(c.genre), composer:join(c.composer), record_label:join(c.label),
    compilation:c.compilation == null ? '' : Number(c.compilation),
  }
  return Object.fromEntries(Object.entries(tags).map(([k,v])=>[k,String(v ?? '')]))
}
function databaseTags(tags) {
  const result = {...tags,year:Number(tags.release_date.slice(0,4)) || null,genre:values(tags.genres)[0] || null}
  for (const k of lists) result[k] = values(tags[k]).join(', ') || null
  for (const k of numbers) result[k] = Number(tags[k]) || null
  for (const k of Object.keys(result)) if (result[k] === '') result[k] = null
  return result
}
function validate(edits, before) {
  const target = {...before,...edits}
  for (const [k,v] of Object.entries(edits)) {
    if (!Object.hasOwn(fields,k) || typeof v !== 'string' || v.length>4096 || /[\x00-\x1f]/.test(v)) throw Error('Invalid tag '+k)
    if (v && numbers.includes(k) && (!/^[1-9]\d{0,4}$/.test(v) || Number(v)>65535)) throw Error('Invalid number for '+k)
    if (k==='compilation' && !['','0','1'].includes(v)) throw Error('Invalid compilation flag')
    if (k==='release_date' && v) {
      const date = v + (v.length===4 ? '-01-01' : v.length===7 ? '-01' : '')
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Date.parse(date) && Date.parse(date)!==0 || new Date(date).toISOString().slice(0,10)!==date) throw Error('Use YYYY, YYYY-MM or YYYY-MM-DD')
    }
  }
  for (const [n,t] of [['track_num','track_total'],['disc_num','disc_total']]) {
    if ((n in edits || t in edits) && target[t] && +target[n]>+target[t]) throw Error(n+' exceeds total')
  }
}
function write(copy, edits, cover) {
  const T = require('node-taglib-sharp')
  T.Id3v2Settings.useNumericGenres = false
  const f = T.File.createFromPath(copy)
  try {
    const ext = path.extname(copy).toLowerCase()
    const id3 = ['.wav','.mp3'].includes(ext)
    const tag = f.getTag(ext==='.flac' ? T.TagTypes.Xiph : id3 ? T.TagTypes.Id3v2 : T.TagTypes.Apple,true)
    if (!tag) throw Error('No writable tag for this container')
    if (ext==='.wav' && !(f.tagTypesOnDisk & T.TagTypes.Id3v2)) tag.clear()
    const props = {artist:'performers',genres:'genres',composer:'composers',album_artist:'albumArtists',
      record_label:'publisher',track_num:'track',track_total:'trackCount',disc_num:'disc',disc_total:'discCount'}
    if (id3 && ('release_date' in edits || lists.some(k=>values(edits[k]).length>1))) tag.version = 4
    for (const [k,v] of Object.entries(edits)) {
      const items = lists.includes(k) ? values(v) : v ? [v] : []
      if (ext==='.flac') {
        for (const alias of aliases[k] || []) tag.removeField(alias)
        tag.setFieldAsStrings(fields[k],...items)
      } else if (k==='release_date') {
        if (id3) {
          tag.year = 0
          tag.setTextFrame(T.Id3v2FrameIdentifiers.TDRC,...items)
        } else tag.setQuickTimeString(T.Mpeg4BoxType.DAY,v || undefined)
      } else if (k==='compilation') tag.isCompilation = v==='1'
      else tag[props[k] || k] = numbers.includes(k) ? Number(v) : lists.includes(k) ? items : v || undefined
    }
    if (ext==='.mp3' && !(f.tagTypesOnDisk & T.TagTypes.Id3v1)) f.removeTags(T.TagTypes.Id3v1)
    if (Object.keys(edits).length) f.save()
  } finally { f.dispose() }
  if (cover) require('./fileArtwork').writeEmbeddedArtwork(copy,Buffer.from(cover))
}
function inspect(meta) {
  const tags = tagsOf(meta.common)
  const raw = Object.values(meta.native || {}).flat()
  const issues = []
  if (!tags.record_label) tags.record_label = raw.find(t=>t.id==='----:com.apple.iTunes:publisher')?.value || ''
  const seen = new Map()
  for (const {id,value} of raw) {
    const field = Object.hasOwn(nativeKeys,id) && nativeKeys[id]
    if (!field) continue
    if (seen.has(field) && (!lists.includes(field) || seen.get(field).has(value))) issues.push('Repeated or conflicting '+field)
    if (numbers.includes(field) && !/^0*[1-9]\d*(\/0*[1-9]\d*)?$/.test(value)) issues.push('Malformed '+field)
    if (!seen.has(field)) seen.set(field,new Set())
    seen.get(field).add(value)
  }
  return {tags,issues,art:!!meta.common.picture?.length}
}
async function processFile(file,{copy,edits={},cover}={}) {
  const before = await parseFile(file,{duration:true})
  const info = inspect(before)
  if (!copy) return info
  validate(edits,info.tags)
  const hash = await audioIdentity(file)
  if (!hash) throw Error('Cannot verify this audio container')
  write(copy,edits,cover)
  const after = await parseFile(copy,{duration:true})
  if (hash !== await audioIdentity(copy)) throw Error('Encoded audio changed')
  for (const key of ['sampleRate','bitsPerSample','numberOfChannels','codec','duration','numberOfSamples']) {
    if (before.format[key]!==after.format[key]) throw Error('Audio property changed: '+key)
  }
  const saved = inspect(after)
  for (const [k,v] of Object.entries({...info.tags,...edits})) {
    if (k==='compilation' && v!=='1' && !saved.tags[k]) continue
    if (saved.tags[k]!==v) throw Error('Independent readback differs for '+k+' — original preserved')
  }
  // Protect private comments and fields which have no common mapping.
  const other = meta => Object.values(meta.native || {}).flat()
    .filter(({id})=>!Object.hasOwn(nativeKeys,id) && !['APIC','covr','METADATA_BLOCK_PICTURE','PIC'].includes(id))
    .map(({id,value})=>JSON.stringify([id,value],(_,v)=>typeof v==='bigint'?String(v):v)).sort()
  if (JSON.stringify(other(before))!==JSON.stringify(other(after))) throw Error('Unrelated native tags changed')
  const pictures = (meta,excludeFront) => (meta.common.picture || []).filter(p=>!excludeFront || !/front/i.test(p.type)).map(p=>digest(p.data)).sort()
  const expected = pictures(before,!!cover)
  if (cover) expected.push(digest(cover))
  if (String(expected.sort())!==String(pictures(after,false))) throw Error('Cover verification failed')
  for (const [k,v] of Object.entries(before.common)) {
    if (['title','artist','artists','album','albumartist','albumartists','track','disk','date','year','genre','composer','label','compilation','picture'].includes(k)) continue
    if (JSON.stringify(v)!==JSON.stringify(after.common[k])) throw Error('Other metadata changed: '+k)
  }
  return saved
}
module.exports = { processFile, databaseTags, tagsOf }
