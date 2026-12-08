'use strict'

const defaults = {
  enabled: false, lyrics: false, effect: 'drift', display: 'primary', palette: 'artwork', color: '#b09aff',
  intensity: .6, sensitivity: 1.3, thickness: .42, speed: .6, fps: 30, batterySaver: true,
}
function bounded(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}
function normalize(value) {
  const raw = value || {}
  const o = {...defaults}
  o.enabled = raw.enabled === true
  o.lyrics = raw.lyrics === true
  if (['drift', 'tide', 'pulse'].includes(raw.effect)) o.effect = raw.effect
  o.batterySaver = raw.batterySaver !== false
  if (typeof raw.display === 'string' && /^(primary|all|-?\d{1,15})$/.test(raw.display)) o.display = raw.display
  if (raw.palette === 'fixed') o.palette = raw.palette
  if (/^#[0-9a-f]{6}$/i.test(raw.color || '')) o.color = raw.color
  o.intensity = bounded(raw.intensity, 0, 1, o.intensity)
  o.sensitivity = bounded(raw.sensitivity, .25, 3, o.sensitivity)
  o.thickness = bounded(raw.thickness, .1, 1, o.thickness)
  o.speed = bounded(raw.speed, 0, 1, o.speed)
  if ([20, 30, 60].includes(raw.fps)) o.fps = raw.fps
  return o
}
function sample(packet) {
  if (!packet || typeof packet !== 'object') return null
  return {
    bass: bounded(packet.bass, 0, 1, 0),
    mid: bounded(packet.mid, 0, 1, 0),
    high: bounded(packet.high, 0, 1, 0),
    beat: bounded(packet.beat, 0, 1, 0),
    playing: packet.playing === true,
    reduced: packet.reduced === true,
    lighting: packet.lighting !== false,
    lyric: typeof packet.lyric === 'string' ? packet.lyric.slice(0, 240) : '',
    colors: Array.isArray(packet.colors) && packet.colors.length === 2 && packet.colors.every(hex => /^#[0-9a-f]{6}$/i.test(hex))
      ? packet.colors : null,
  }
}
export {defaults, normalize, sample}
