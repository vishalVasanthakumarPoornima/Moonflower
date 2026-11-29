const bridge = window.lokalMenuBar
const $ = id => document.getElementById(id)
let state = {}, seekToken = null, seeking = false
const clock = MenuBarProgress.createProgressClock()
let frame = null
const time = value => { const seconds = Math.max(0, Math.floor(value || 0)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` }
function paintProgress() {
  if (seeking) return
  const value = clock.position(Date.now())
  $('seek').value = value
  $('position').textContent = time(value)
  $('seek').setAttribute('aria-valuetext', `${time(value)} of ${time(state.duration)}`)
}
function animate() {
  frame = null
  if (document.hidden) return
  paintProgress()
  if (state.isPlaying && state.advancing && state.seekable) frame = requestAnimationFrame(animate)
}
function restartAnimation() { if (frame != null) cancelAnimationFrame(frame); frame = null; animate() }
function render(next) {
  if (!next) return
  if ((next.sequence || 0) < (state.sequence || 0)) return
  state = next
  clock.update(next, Date.now())
  document.documentElement.classList.toggle('dark', next.dark)
  $('title').textContent = next.track?.title || 'Nothing playing'
  $('title').title = next.track?.title || ''
  $('artist').textContent = next.track?.artist || 'Choose a song in Moonflower'
  $('album').textContent = next.track?.album || ''
  $('status').textContent = !next.track ? 'Nothing playing' : next.isBuffering ? 'Loading…' : next.isPlaying ? 'Playing' : 'Paused'
  const image = $('artwork')
  if (next.artwork) { if (image.getAttribute('src') !== next.artwork) image.src = next.artwork; image.hidden = false }
  else { image.hidden = true; image.removeAttribute('src') }
  for (const id of ['prev', 'play', 'next']) $(id).disabled = !next.track
  $('play').setAttribute('aria-label', next.isPlaying ? 'Pause' : 'Play')
  // SVG elements do not implement HTMLElement.hidden.
  $('play-icon').toggleAttribute('hidden', next.isPlaying)
  $('pause-icon').toggleAttribute('hidden', !next.isPlaying)
  $('seek').disabled = !next.seekable
  if (!seeking) {
    $('seek').max = next.duration || 0
    paintProgress()
  }
  $('duration').textContent = time(next.duration)
  $('volume').value = next.volume
  $('volume-value').textContent = `${Math.round(next.volume * 100)}%`
  $('mute').setAttribute('aria-label', next.volume > 0 ? 'Mute' : 'Unmute')
  $('mute').title = next.volume > 0 ? 'Mute' : 'Unmute'
  $('mute').style.color = next.volume > 0 ? '' : 'var(--accent)'
  restartAnimation()
}
const command = (action, extra = {}) => bridge.command({ action, ...extra }).catch(() => {})
for (const [id, action] of Object.entries({ prev: 'prev', play: 'togglePlay', next: 'next', mute: 'mute', open: 'open', dismiss: 'dismiss' })) {
  $(id).addEventListener('click', () => command(action))
}
const beginSeek = () => { if (!seeking) { seekToken = state.trackToken; seeking = true } }
$('seek').addEventListener('pointerdown', beginSeek)
$('seek').addEventListener('keydown', event => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) beginSeek() })
$('seek').addEventListener('input', () => { beginSeek(); $('position').textContent = time(Number($('seek').value)) })
$('seek').addEventListener('change', () => {
  const value = Number($('seek').value), token = seekToken || state.trackToken
  if (token === state.trackToken) clock.seek(value, Date.now())
  command('seek', { value, trackToken: token })
  seeking = false; seekToken = null
  $('seek').max = state.duration || 0
  paintProgress()
})
const endSeek = () => { seeking = false; seekToken = null; $('seek').max = state.duration || 0; paintProgress() }
$('seek').addEventListener('pointercancel', endSeek)
// Clicking the existing thumb does not emit change; release must still let
// progress updates resume. Defer until the browser's change event has fired.
$('seek').addEventListener('pointerup', () => setTimeout(endSeek, 0))
$('seek').addEventListener('keyup', endSeek)
window.addEventListener('blur', endSeek)
document.addEventListener('visibilitychange', restartAnimation)
$('volume').addEventListener('input', () => command('volume', { value: Number($('volume').value) }))
$('artwork').addEventListener('error', () => { $('artwork').hidden = true })
bridge.onState(render)
bridge.getState().then(render)
