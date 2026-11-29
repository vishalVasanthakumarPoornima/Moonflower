// Only a live drag originating in this renderer can change playlist membership.
export const TRACK_DRAG = 'application/x-lokal-tracks'
let active = null
export const occurrenceKey = track => String(track.playlist_track_id ?? track.id)
export function beginTrackDrag(transfer, tracks, source) {
  active = { tracks: [...tracks], source, consumed: false }
  transfer.effectAllowed = 'copyMove'
  transfer.setData(TRACK_DRAG, '1')
  return active
}
export function trackDrag(transfer) {
  return active && !active.consumed && Array.from(transfer?.types || []).includes(TRACK_DRAG) ? active : null
}
export function endTrackDrag() { active = null }
export function manualDropTarget(playlist) {
  return !!playlist?.id && !playlist.smart_rules && !playlist.read_only && !playlist.readOnly && playlist.id !== 'liked'
}
export async function copyTrackDrop(transfer, playlist, add) {
  const drag = trackDrag(transfer)
  if (!drag || !manualDropTarget(playlist)) return false
  drag.consumed = true // claim before the first await; bubbling/replayed drops cannot add twice
  for (const track of drag.tracks) {
    const result = await add(playlist.id, track.id)
    if (result?.error) throw Error(result.error)
  }
  return true
}
export function reorderOccurrences(tracks, keys, boundary) {
  const selected = new Set(keys.map(String))
  const moving = tracks.filter(track => selected.has(occurrenceKey(track)))
  const rest = tracks.filter(track => !selected.has(occurrenceKey(track)))
  const index = tracks.slice(0, boundary).filter(track => !selected.has(occurrenceKey(track))).length
  return [...rest.slice(0, index), ...moving, ...rest.slice(index)]
}
export function edgeScrollSpeed(y, top, bottom) {
  if (y < top || y > bottom) return 0
  if (y < top + 48) return -Math.ceil((top + 48 - y) / 3)
  if (y > bottom - 48) return Math.ceil((y - bottom + 48) / 3)
  return 0
}
