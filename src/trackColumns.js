export const MAX_FIXED_WIDTH = 30
export const ROW_SIZE = { min: 0.75, max: 1.5, step: 0.05, initial: 1 }
export const ROW_GAP = { min: 0.0625, max: 1, step: 0.0625, initial: 0.375 }

// Widths are in rem, including gaps, so larger text uses the compact layout
// sooner. Header and rows use the exact same template, never content-sized cells.
export const TRACK_COLUMN_OPTIONS = [
  ['selection', 'Selection'],
  ['number', 'Track number'],
  ['artwork', 'Artwork'],
  ['artist', 'Artist'],
  ['source', 'Source'],
  ['quality', 'Quality'],
  ['added', 'Date added'],
  ['time', 'Duration'],
  ['actions', 'Quick actions'],
  ['grip', 'Drag handle'],
]

export function trackColumnDefaults(showQuality = false, playlist = false) {
  return { selection: true, number: true, artwork: true, artist: true, source: true, quality: showQuality, added: playlist, time: true, actions: true, grip: true }
}

export function trackColumnPreferences(saved, showQuality = false, playlist = false) {
  const result = trackColumnDefaults(showQuality, playlist)
  for (const [key] of TRACK_COLUMN_OPTIONS) {
    if (typeof saved?.[key] === 'boolean') result[key] = saved[key]
  }
  return result
}

export function trackColumnLayout(width, columns, { playlist = false, actionSlots = 0, likedTrack = false, extraColumns = [], fullResolution = false } = {}) {
  const visible = {}
  // Padding, a readable Title, and the always-reachable More menu.
  let remaining = width - 2 - 11 - 1.25 - 0.5 - (likedTrack ? 1.25 : 0)
  const fit = (key, size, enabled = true) => {
    visible[key] = enabled && remaining >= size + 0.5
    if (visible[key]) remaining -= size + 0.5
  }
  // Keep selection beside the track number when there is room.
  fit('selection', 1.25, columns.selection)
  // Keep quality and the tiny source mark before less essential metadata.
  // A full-resolution label needs room for e.g. FLAC · 24-bit / 192 kHz.
  // Allocate the wider column only when the preference is enabled.
  fit('quality', fullResolution ? 11.25 : 4.5, columns.quality)
  fit('source', 2, columns.source)
  for (const column of extraColumns) fit(column.key, column.width || 5.5)
  fit('album', 8)
  fit('time', 3, columns.time)
  fit('number', 2, columns.number)
  fit('added', 5.5, columns.added)
  fit('artist', 7, columns.artist)
  fit('grip', 1, playlist && columns.grip)
  const extraActions = actionSlots * 1.25 + 1.5
  fit('actions', extraActions, columns.actions)
  // The More button is always present. A liked track also needs room for its
  // persistent heart even when optional quick actions are hidden.
  const actionsWidth = (visible.actions ? extraActions + 1.25 : 1.25) + (likedTrack ? 1.25 : 0)
  const template = [
    visible.grip && '1rem',
    visible.selection && '1.25rem',
    visible.number && '2rem',
    'minmax(0,3fr)',
    visible.artist && 'minmax(0,1.7fr)',
    visible.album && 'minmax(0,2fr)',
    visible.source && '2rem',
    visible.quality && (fullResolution ? '11.25rem' : '4.5rem'),
    ...extraColumns.map(column => visible[column.key] && `${column.width || 5.5}rem`),
    visible.added && '5.5rem',
    visible.time && '3rem',
    `${actionsWidth}rem`,
  ].filter(Boolean).join(' ')
  return { ...visible, likedTrack, template }
}

// Allocate slack only after compact-mode fitting. Persist the relative shares
// of that slack, so shrinking the window never clips the actions or the title.
export function resizeTemplate(layout, weights = {}) {
  const parts = layout.template.split(' ')
  const slots = []
  let index = ['grip','selection'].filter(k => layout[k]).length
  const add = (key, min, flex) => {
    const weight = Number.isFinite(weights[key]) ? Math.max(0, weights[key]) : flex
    slots.push({ key, index, min, weight })
    parts[index++] = `minmax(${min}rem,${weight}fr)`
  }
  if (layout.number) add('number', 2, 0)
  add('title', slots.length || layout.album || layout.quality ? 11 : 0, 3)
  if (layout.artist) add('artist', 7, 1.7)
  if (layout.album) add('album', 8, 2)
  if (layout.source) index++
  if (layout.quality) add('quality', parseFloat(parts[index]), 0)
  index = parts.length - 1 - Number(layout.time) - Number(layout.added)
  if (layout.added) add('added', 5.5, 0)
  if (layout.time) add('time', 3, 0)
  return { template: parts.join(' '), slots }
}

export function beginResize(event, layout, weights, save) {
  event.preventDefault()
  event.stopPropagation()
  const handle = event.currentTarget
  const root = handle.closest('[data-track-jump-list]')
  const header = handle.closest('[data-track-header]')
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  const sizes = getComputedStyle(header).gridTemplateColumns.split(' ').map(parseFloat)
  const { slots, template } = resizeTemplate(layout, weights)
  const start = event.clientX
  const key = handle.dataset.resize
  const i = slots.findIndex(slot => slot.key === key)
  if (i < 0 || slots.length < 2) return
  const base = slots.map(s => Math.max(0, sizes[s.index] - s.min * rem))
  const total = base.reduce((a,b) => a+b,0)
  if (total < 1) return
  const scale = slots.reduce((sum,s) => sum+s.weight,0) / slots.reduce((sum,s)=>sum+sizes[s.index],0)
  const other = i === slots.length - 1 ? i-1 : i+1
  let next
  handle.setPointerCapture(event.pointerId)
  const move = e => {
    if (e.pointerId !== event.pointerId) return
    const delta = Math.max(-base[i], Math.min(total-base[i], (e.clientX-start)*(i>other?-1:1)))
    const values = [...base]
    values[i] += delta
    let left = delta
    for (let n=1; n<values.length; n++) {
      const j = (i + (i>other?-n:n) + values.length) % values.length
      const take = Math.min(values[j], left)
      values[j] -= take
      left -= take
    }
    next = { ...weights }
    slots.forEach((s,j) => { next[s.key] = (values[j]+s.min*rem)*scale })
    root.style.setProperty('--tl-columns',resizeTemplate(layout,next).template)
  }
  const cancel = () => finish({ pointerId: event.pointerId, type: 'pointercancel' })
  const finish = e => {
    if (e.pointerId !== event.pointerId) return
    // The final move can be coalesced with release on a busy renderer.
    if (e.type === 'pointerup' && (next || e.clientX !== start)) move(e)
    window.removeEventListener('pointermove', move, true)
    window.removeEventListener('pointerup', finish, true)
    window.removeEventListener('pointercancel', finish, true)
    window.removeEventListener('blur', cancel)
    root.style.setProperty('--tl-columns', template)
    if (next && e.type !== 'pointercancel') save(next)
  }
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', finish, true)
  window.addEventListener('pointercancel', finish, true)
  // Electron can lose capture just before delivering the next move. The
  // window still receives the drag, so wait for release, cancellation or blur.
  window.addEventListener('blur', cancel)
}
