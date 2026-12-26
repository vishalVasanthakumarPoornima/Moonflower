// Only trusted expressions built from this allowlist can reach ORDER BY.
const options = require('./librarySortOptions.json')
const fields = new Set(options.map(option=>option.field))
const path = "replace(file_path, char(92), '/')"
const basename = `substr(${path}, length(rtrim(${path}, replace(${path}, '/', ''))) + 1)`
function libraryOrderBy(value) {
  const match = String(value || '').trim().match(/^([a-z_]+)\s+(ASC|DESC)$/i)
  if (!match || !fields.has(match[1].toLowerCase())) return null
  const field=match[1].toLowerCase(),direction=match[2].toUpperCase()
  if(field==='filename')return `${basename} COLLATE NOCASE ${direction}, file_path COLLATE NOCASE ASC, id ASC`
  if(field==='track_num')return `CASE WHEN track_num > 0 THEN 0 ELSE 1 END ASC, track_num ${direction}, title COLLATE NOCASE ASC, id ASC`
  const expression=['title','artist','album'].includes(field)?`${field} COLLATE NOCASE`:field
  const albumOrder=field==='artist'?'album COLLATE NOCASE ASC, ':field==='album'?"COALESCE(NULLIF(album_artist, ''), artist) COLLATE NOCASE ASC, ":''
  const numbers=['album','artist'].includes(field)?'COALESCE(disc_num,1) ASC, CASE WHEN track_num > 0 THEN 0 ELSE 1 END ASC, track_num ASC, ':''
  return `${expression} ${direction}, ${albumOrder}${numbers}id ASC`
}
module.exports={libraryOrderBy}
