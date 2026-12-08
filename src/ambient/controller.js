import {defaults, normalize} from '../../electron/ambient/model.mjs'
import {usePlayerStore} from '../store/player'
import {trackArtURL} from '../onlineTracks'
import {isStationTrack, lyricsTrackFor, stationClockUnknown, stationSongTime} from '../radio/stations'
import {api} from '../api'
import {prepareStudioTimeline, studioFrame} from '../lyrics/studioTimeline.mjs'
import {acquireVisualAnalysis} from '../visualizers/visualAnalysis'

const key = 'moonflower-ambient-v1'
export const ambientChanged = 'moonflower:ambient'
let environment = null
let error = ''
let hasPCM = false

export function readAmbient() {
  try { return normalize(JSON.parse(localStorage.getItem(key))) } catch { return defaults }
}
export function ambientStatus() {
  return {environment, error, hasPCM}
}
function announce() {
  window.dispatchEvent(new Event(ambientChanged))
}
export async function updateAmbient(value) {
  await apply(value, true)
}
async function apply(value, persist) {
  const settings = normalize(value)
  try {
    if (persist) localStorage.setItem(key, JSON.stringify(settings))
    error = ''
    const response = await window.electron?.ambientConfigure?.(settings)
    if (!response?.ok && (settings.enabled || settings.lyrics)) error = 'Ambient lighting could not start on this Mac.'
  } catch {
    error = 'Could not save or apply ambient lighting settings.'
  }
  announce()
}

function paletteFor(url) {
  if (!url) return Promise.resolve(null)
  return new Promise(resolve => {
    const image = new Image()
    if (/^https?:/i.test(url)) image.crossOrigin = 'anonymous'
    image.onerror = () => resolve(null)
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 16
        const ctx = canvas.getContext('2d', {willReadFrequently: true})
        ctx.drawImage(image, 0, 0, 16, 16)
        const data = ctx.getImageData(0, 0, 16, 16).data
        const buckets = Array.from({length: 8}, () => ({votes: 0, sum: [0, 0, 0]}))
        for (let i = 0; i < data.length; i += 4) {
          const rgb = [data[i], data[i + 1], data[i + 2]]
          const hi = Math.max(...rgb), lo = Math.min(...rgb)
          if (hi < 45 || hi - lo < 18 || data[i + 3] < 150) continue
          const hue = (hi === rgb[0] ? (rgb[1]-rgb[2])/(hi-lo) : hi === rgb[1]
            ? 2 + (rgb[2]-rgb[0])/(hi-lo) : 4 + (rgb[0]-rgb[1])/(hi-lo)) / 6
          const bucket = buckets[Math.floor(((hue+1) % 1) * buckets.length)]
          bucket.votes += 1
          rgb.forEach((color, j) => { bucket.sum[j] += color })
        }
        const hex = ({sum, votes}) => '#' + sum.map(color => Math.round(48 + color / votes * .8).toString(16).padStart(2, '0')).join('')
        const colors = buckets.filter(b => b.votes > 2).sort((a,b) => b.votes - a.votes)
        resolve(colors.length ? [hex(colors[0]), hex(colors[1] || colors[0])] : null)
      } catch { resolve(null) }
    }
    image.src = url
  })
}

export function startAmbient() {
  const bridge = window.electron
  if (bridge?.platform !== 'darwin' || !bridge.ambientEnvironment) return
  let active = false, timer, analysis, lastURL, colors, previousBass = 0, alive = true, wasPlaying = false
  let settings = readAmbient()
  let lyricKey, lyricSequence = 0, timeline = null
  const invalidateLyrics = () => { lyricKey = undefined; ++lyricSequence; timeline = null }
  window.addEventListener('lokal:lyrics-changed', invalidateLyrics)
  function lyricAt(track, audio) {
    if (!settings.lyrics || (isStationTrack(track) && (!track.song_key || stationClockUnknown(track)))) return ''
    const source = lyricsTrackFor(track)
    if (!source?.id) return ''
    if (source.id !== lyricKey) {
      lyricKey = source.id
      timeline = null
      const ticket = ++lyricSequence
      api.getLyrics(source.id, source.title, source.artist, source.album, source.duration, source.file_path)
        .then(value => {
          if (alive && ticket === lyricSequence) timeline = prepareStudioTimeline(value)
        }).catch(() => {})
    }
    const time = isStationTrack(track) ? stationSongTime(track, audio.currentTime) : audio.currentTime
    return timeline && Number.isFinite(time) ? studioFrame(timeline, time).line?.text ?? '' : ''
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const publishPCM = value => {
    if (hasPCM === value) return
    hasPCM = value
    announce()
  }
  function stopSampling() {
    clearTimeout(timer)
    timer = null
    analysis?.release()
    analysis = null
    previousBass = 0
    if (wasPlaying) bridge.ambientFrame({playing: false})
    wasPlaying = false
    publishPCM(false)
  }
  function tick() {
    timer = null
    const state = usePlayerStore.getState()
    const useLighting = settings.enabled && settings.intensity > 0
    if (!active || !state.isPlaying || (!useLighting && !settings.lyrics)) {
      stopSampling()
      return
    }
    const constrain = settings.batterySaver && (environment?.battery || ['serious', 'critical'].includes(environment?.thermal))
    const deck = state.activeAudioElement === 'cf' ? state.cfAudioRef?.current : state.audioRef?.current
    const track = state.currentTrack
    const validDeck = deck && !deck.paused && !deck.ended && (isStationTrack(track) ||
      (deck.dataset.lokalTrackId === String(track?.id) && !deck.dataset.lokalTrackPending))
    if (!validDeck) {
      stopSampling()
      timer = setTimeout(tick, 100)
      return
    }
    const lyric = lyricAt(track, deck)
    if (useLighting) analysis ||= acquireVisualAnalysis()
    else { analysis?.release(); analysis = null }
    const pcm = analysis?.sample()
    publishPCM(!!pcm)
    if (pcm) {
      const url = settings.palette === 'artwork' ? trackArtURL(track) : null
      if (lastURL !== url) {
        lastURL = url
        colors = null
        paletteFor(url).then(value => { if (alive && url === lastURL) colors = value })
      }
      const beat = Math.max(0, pcm.bands.bass - previousBass)
      previousBass += (pcm.bands.bass - previousBass) * .22
      bridge.ambientFrame({...pcm.bands, beat, playing: true, lyric, reduced: reduce.matches, colors})
      wasPlaying = true
    } else if (lyric) {
      bridge.ambientFrame({playing: true, lighting: false, lyric, reduced: reduce.matches})
      wasPlaying = true
    } else if (wasPlaying) {
      bridge.ambientFrame({playing: false})
      wasPlaying = false
    }
    timer = setTimeout(tick, !pcm ? (settings.lyrics ? 65 : 160) : 1000 / (constrain || reduce.matches ? Math.min(20, settings.fps) : settings.fps))
  }
  function restart() {
    clearTimeout(timer)
    settings = readAmbient()
    tick()
  }
  const unsubscribe = usePlayerStore.subscribe((next, prev) => {
    if (active && next.isPlaying !== prev.isPlaying) restart()
  })
  const removeState = bridge.onAmbient('state', value => {
    environment = value
    active = value.listening
    restart()
    announce()
  })
  const removeError = bridge.onAmbient('error', value => { error = value; announce() })
  bridge.ambientEnvironment().then(value => {
    if (alive && !environment) { environment = value; announce() }
  }).catch(() => {})
  if (settings.enabled || settings.lyrics) void apply(settings, false)
  return () => {
    alive = active = false
    stopSampling()
    window.removeEventListener('lokal:lyrics-changed', invalidateLyrics)
    unsubscribe()
    removeState()
    removeError()
    void bridge.ambientConfigure({...settings, enabled: false, lyrics: false})
  }
}
