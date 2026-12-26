import options from '../electron/librarySortOptions.json' with { type: 'json' }
export const LIBRARY_SORT_OPTIONS = options
export const DEFAULT_LIBRARY_SORT = 'added_at DESC'
export const DEFAULT_FOLDER_SORT = 'album ASC'
export function normalizeLibrarySort(value, fallback = DEFAULT_LIBRARY_SORT) {
  const [field, direction, extra] = String(value || '').trim().split(/\s+/)
  return !extra && options.some(option => option.field === field) && ['ASC','DESC'].includes(direction) ? `${field} ${direction}` : fallback
}
export const filename = track => String(track.file_path || '').replaceAll('\\','/').split('/').pop() || ''
const collator = new Intl.Collator(undefined,{ numeric:true, sensitivity:'base' })
const text = (a,b) => collator.compare(a || '',b || '')
const trackNumber = (a,b) => {
  const left = Number(a.track_num), right = Number(b.track_num)
  const hasLeft = Number.isInteger(left) && left > 0, hasRight = Number.isInteger(right) && right > 0
  return hasLeft !== hasRight ? (hasLeft ? -1 : 1) : hasLeft ? left-right : 0
}
// Folder names/hierarchy are never sorted with track metadata. Album and artist
// ordering keep each album's numbered tracks together; unknown numbers go last.
export function sortLibraryTracks(tracks, sort = DEFAULT_FOLDER_SORT) {
  const [field,direction] = normalizeLibrarySort(sort, DEFAULT_FOLDER_SORT).split(' ')
  const sign = direction === 'DESC' ? -1 : 1
  return [...tracks].sort((a,b) => {
    let compared
    if (field === 'bitrate') compared = ((a.bitrate || 0)-(b.bitrate || 0))*sign
    else if (field === 'filename') compared = text(filename(a),filename(b)) * sign
    else if (field === 'track_num') {
      const hasA = Number(a.track_num)>0, hasB = Number(b.track_num)>0
      if (hasA !== hasB) return hasA ? -1 : 1
      compared = trackNumber(a,b) * sign
    } else if (['added_at','duration','play_count'].includes(field)) compared = (Number(a[field] || 0)-Number(b[field] || 0))*sign
    else compared = text(a[field],b[field])*sign
    if (compared) return compared
    if (field === 'artist' || field === 'album') {
      const group = field === 'artist' ? text(a.album,b.album) : text(a.album_artist || a.artist,b.album_artist || b.artist)
      if (group) return group
      const number = ((a.disc_num||1)-(b.disc_num||1)) || trackNumber(a,b)
      if (number) return number
    }
    return text(filename(a),filename(b)) || text(a.id,b.id)
  })
}

const fields = { number:'track_num', added:'added_at', time:'duration' }
export function columnOrdering(value, change) {
  const [field, direction] = value.split(' ')
  const column = Object.keys(fields).find(key => fields[key] === field) || field
  return {
    sort: { column, direction: direction.toLowerCase() },
    onSortChange: next => change?.(`${fields[next.column] || next.column} ${next.direction.toUpperCase()}`),
  }
}
