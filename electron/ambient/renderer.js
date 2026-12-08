'use strict'

const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const lyric = document.getElementById('floating-lyric')
function displayLyric() {
  const text = options?.lyrics && incoming?.playing && !document.hidden ? incoming.lyric : ''
  if (lyric.textContent !== text) lyric.textContent = text
  lyric.hidden = !text
}
const fallback = ['#b09aff', '#51d2c0']
let options, incoming, scheduled, received = 0, last = 0, angle = 0, opacity = 0, frames = 0
let palette = [null, null]

function rgb(hex) {
  return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16))
}
function rgba(color, alpha) {
  return `rgba(${color.map(Math.round).join(',')},${alpha})`
}
function paint(now) {
  scheduled = null
  if (document.hidden || !options?.enabled || !incoming) return
  const live = incoming.lighting && incoming.playing && now - received < 700
  const dt = Math.min(.1, Math.max(.001, (now - last) / 1000))
  last = now
  const reduce = incoming.reduced
  const bass = Math.min(1, incoming.bass * options.sensitivity)
  const mid = Math.min(1, incoming.mid * options.sensitivity)
  const high = Math.min(1, incoming.high * options.sensitivity)
  const beat = reduce ? 0 : Math.min(1, incoming.beat * 4.5)
  const scaleBySound = options.effect === 'pulse' ? .13 + bass * .55 + beat * .30
    : options.effect === 'tide' ? .22 + mid * .34 + high * .30 : .21 + bass * .35 + mid * .17 + beat * .2
  const strength = live ? options.intensity * scaleBySound : 0
  opacity += (strength - opacity) * Math.min(1, dt * (live ? 10 : 16))
  const scale = Math.min(1, 850 / Math.max(innerWidth, innerHeight)), w = Math.round(innerWidth * scale), h = Math.round(innerHeight * scale)
  if (w !== canvas.width || h !== canvas.height) { canvas.width = w; canvas.height = h }
  ctx.clearRect(0, 0, w, h)
  if (opacity < .006 && !live) { opacity = 0; return }
  const colors = options.palette === 'fixed' ? [options.color, options.color] : incoming.colors || fallback
  palette = colors.map((hex, i) => {
    const target = rgb(hex)
    return palette[i] ? palette[i].map((v, j) => v + (target[j] - v) * Math.min(1, dt * 3.5)) : target
  })
  if (live && !reduce) angle += dt * options.speed * (.55 + mid * .8)
  const width = Math.min(w, h) * (.018 + options.thickness * .13)
  const sway = options.effect === 'pulse' ? .03 : options.effect === 'tide' ? .43 : .28
  const cx = Math.sin(angle) * sway + .5, cy = Math.cos(angle * .73) * sway + .5
  ctx.globalCompositeOperation = 'lighter'
  const spread = (x, y, near, far, alpha) => {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, far)
    gradient.addColorStop(0, rgba(near, Math.min(.8, alpha)))
    gradient.addColorStop(.38, rgba(near, alpha * .35))
    gradient.addColorStop(1, rgba(near, 0))
    return gradient
  }
  for (const [x, y, color, shape] of [
    [cx * w, 0, palette[0], w],
    [(1 - cx) * w, h, palette[1], w],
    [0, cy * h, palette[1], h],
    [w, (1 - cy) * h, palette[0], h],
  ]) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(shape / width * .74, 1)
    if (x === 0 || x === w) {
      ctx.setTransform(1, 0, 0, shape / width * .74, x, y)
    }
    ctx.fillStyle = spread(0, 0, color, width, opacity * (.82 + high * .18))
    ctx.fillRect(-width, -width, width * 2, width * 2)
    ctx.restore()
  }
  frames++
  if (!live && opacity > .006) schedule()
}
function schedule() {
  if (!scheduled && !document.hidden) scheduled = requestAnimationFrame(paint)
}
window.ambient.options(next => {
  options = next
  if (!options.enabled) { canvas.width = canvas.height = 0; opacity = 0 }
  displayLyric()
  schedule()
})
window.ambient.frame(next => { incoming = next; received = performance.now(); displayLyric(); schedule() })
document.addEventListener('visibilitychange', () => {
  displayLyric()
  if (document.hidden) {
    cancelAnimationFrame(scheduled)
    scheduled = null
    opacity = 0
    canvas.width = canvas.height = 0
  } else schedule()
})
window.ambientMetrics = () => ({frames, opacity, colors: palette, incoming, pixels: canvas.width * canvas.height})
