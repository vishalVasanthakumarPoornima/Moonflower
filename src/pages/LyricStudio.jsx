import { useEffect, useMemo, useState } from 'react'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { api } from '../api'
import { usePlayerStore } from '../store/player'
import { isWindowHidden, onWindowVisibility } from '../windowVisibility'
import { isStationTrack, lyricsTrackFor, stationClockUnknown, stationSongTime } from '../radio/stations'
import { prepareStudioTimeline, studioFrame, wordFill } from '../lyrics/studioTimeline.mjs'
import {cacheLyrics, hasCachedLyrics, peekLyrics} from '../lyrics/lyricsCache'
import './LyricStudio.css'

const styles = {
  conversation: 'Correspondence',
  notification: 'Night Signal',
  map: 'Contour',
  kinetic: 'Letterpress',
  floating: 'Afterimage',
}
const fonts = {
  serif: 'Georgia, serif',
  sans: 'system-ui, sans-serif',
  mono: 'ui-monospace, monospace',
}
const defaults = { style: 'kinetic', font: 'serif', placement: 'center', size: 1, motion: .75, ink: '#f7f1ff', accent: '#c8adff' }
const storageKey = 'moonflower-lyric-studio'
const labels = { word: 'Word timed', line: 'Line timed', plain: 'Untimed lyrics', instrumental: 'Instrumental', unavailable: 'Lyrics unavailable', gap: 'Between lines' }

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey)) || {}
    const number = (key, lo, hi) => Number.isFinite(saved[key]) ? Math.min(hi, Math.max(lo, saved[key])) : defaults[key]
    const color = key => /^#[\da-f]{6}$/i.test(saved[key]) ? saved[key] : defaults[key]
    return {
      style: Object.hasOwn(styles, saved.style) ? saved.style : defaults.style,
      font: Object.hasOwn(fonts, saved.font) ? saved.font : defaults.font,
      placement: ['upper', 'center', 'lower'].includes(saved.placement) ? saved.placement : defaults.placement,
      size: number('size', .7, 1.5), motion: number('motion', 0, 1),
      ink: color('ink'), accent: color('accent'),
    }
  } catch {
    return defaults
  }
}

function positionFor(trackId) {
  const state = usePlayerStore.getState()
  if (state.currentTrack?.id !== trackId) return null
  const audio = state.activeAudioElement === 'cf' ? state.cfAudioRef?.current : state.audioRef?.current
  if (isStationTrack(state.currentTrack)) return stationSongTime(state.currentTrack, audio?.currentTime)
  if (audio?.dataset.lokalTrackId === String(trackId) && !audio.dataset.lokalTrackPending && Number.isFinite(audio.currentTime)) {
    return audio.currentTime
  }
  return state.progress
}

function useStudioPlayback(trackId) {
  const [sample, setSample] = useState(null)
  useEffect(() => {
    if (!trackId) return
    let frame = null
    let last = null
    const record = position => {
      if (Number.isFinite(position) && last !== position) {
        last = position
        setSample({ trackId, position })
      }
    }
    const tick = () => {
      frame = null
      if (isWindowHidden()) return
      record(positionFor(trackId))
      if (usePlayerStore.getState().isPlaying) frame = requestAnimationFrame(tick)
    }
    const schedule = () => {
      if (frame == null && !document.hidden && !isWindowHidden()) frame = requestAnimationFrame(tick)
    }
    const visibility = onWindowVisibility(hidden => {
      if (hidden) {
        cancelAnimationFrame(frame)
        frame = null
      } else schedule()
    })
    const unsubscribe = usePlayerStore.subscribe((next, previous) => {
      if (next.currentTrack?.id !== trackId) return
      if (!next.isPlaying) {
        // A paused seek needs one update even if AppKit is temporarily
        // throttling RAF during an occlusion or Spaces transition.
        if (next.isPlaying !== previous.isPlaying || next.progress !== previous.progress ||
            next.activeAudioElement !== previous.activeAudioElement) record(positionFor(trackId))
      } else schedule()
    })
    document.addEventListener('visibilitychange', schedule)
    record(positionFor(trackId))
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      unsubscribe()
      visibility()
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [trackId])
  return sample?.trackId === trackId ? sample.position : 0
}

function useStudioLyrics(track) {
  const [loaded, setLoaded] = useState(null)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const refresh = event => {
      if (!event.detail?.trackId || event.detail.trackId === track?.id) setRevision(value => value + 1)
    }
    window.addEventListener('lokal:lyrics-changed', refresh)
    return () => window.removeEventListener('lokal:lyrics-changed', refresh)
  }, [track?.id])
  useEffect(() => {
    if (!track || (isStationTrack(track) && !track.song_key)) return
    if (track.song_lyrics) {
      const lines = String(track.song_lyrics).split(/\r?\n/).filter(text => text.trim()).map(text => ({text}))
      setLoaded({trackId: track.id, revision, result: {type:'plain', lines}})
      return
    }
    let active = true
    if (revision === 0 && hasCachedLyrics(track.id)) setLoaded({trackId: track.id, revision, result: peekLyrics(track.id)})
    api.getLyrics(track.id, track.title, track.artist, track.album, track.duration, track.file_path)
      .then(result => {
        if (!active) return
        cacheLyrics(track.id, result)
        setLoaded({ trackId: track.id, revision, result })
      })
      .catch(() => { if (active) setLoaded({ trackId: track.id, revision, result: null, failed: true }) })
    return () => { active = false }
  }, [track, revision])
  return loaded?.trackId === track?.id && loaded?.revision === revision ? loaded : null
}

export default function LyricStudio() {
  const track = usePlayerStore(s => s.currentTrack)
  const playing = usePlayerStore(s => s.isPlaying)
  const [preferences, setPreferences] = useState(readPreferences)
  const [controls, setControls] = useState(false)
  const [message, setMessage] = useState('')
  const lyricTrack = useMemo(() => lyricsTrackFor(track), [track])
  const loaded = useStudioLyrics(lyricTrack)
  const station = isStationTrack(track)
  const syncUnknown = stationClockUnknown(track)
  const timeline = useMemo(() => {
    const result = loaded?.result
    return prepareStudioTimeline(syncUnknown && result?.type === 'synced' ? {...result, type:'plain'} : result)
  }, [loaded, syncUnknown])
  const position = useStudioPlayback(timeline.cues.length ? track?.id : null)
  const frame = studioFrame(timeline, position)
  const update = (key, value) => {
    const next = { ...preferences, [key]: value }
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setPreferences(next)
      setMessage('')
    } catch {
      setMessage('Could not save lyric preferences.')
    }
  }
  const appearance = {
    '--studio-font': fonts[preferences.font],
    '--studio-size': preferences.size,
    '--studio-ink': preferences.ink,
    '--studio-accent': preferences.accent,
  }
  const lyric = frame.line && <p className="studio-current" dir="auto" key={frame.index}
    style={{ '--arrive': Math.max(0, 1 - frame.elapsed * 3) * preferences.motion }}>
    {frame.words ? <span aria-label={frame.line.text}>
      {frame.words.map((word, index) => {
        const fill = wordFill(word, position)
        return <span key={index} aria-hidden="true" className="studio-word"
          style={{ '--fill': `${fill * 100}%`, '--lift': Math.sin(fill * Math.PI) * preferences.motion }}>
          {word.word}{word.space === false ? '' : ' '}
        </span>
      })}
    </span> : frame.line.text}
  </p>
  return <section className="lyric-studio page-canvas" style={appearance} aria-label="Lyric Studio">
    <header className="studio-header">
      <div><h1>Lyric Studio</h1><p>{track ? [track.title, track.artist].filter(Boolean).join(' · ') : 'Choose something to play'}</p></div>
      <div className="studio-actions">
        <label>Style <select value={preferences.style} onChange={e => update('style', e.target.value)}>
          {Object.entries(styles).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
        </select></label>
        <button type="button" aria-expanded={controls} onClick={() => setControls(!controls)}>Customize</button>
      </div>
    </header>
    {controls && <div className="studio-customize">
      <label>Typeface <select value={preferences.font} onChange={e => update('font', e.target.value)}>
        <option value="serif">Serif</option><option value="sans">Sans serif</option><option value="mono">Monospace</option>
      </select></label>
      <label>Placement <select value={preferences.placement} onChange={e => update('placement', e.target.value)}>
        <option value="upper">Upper</option><option value="center">Center</option><option value="lower">Lower</option>
      </select></label>
      <label>Size <input type="range" min=".7" max="1.5" step=".05" value={preferences.size} onChange={e => update('size', Number(e.target.value))} /></label>
      <label>Motion <input type="range" min="0" max="1" step=".05" value={preferences.motion} onChange={e => update('motion', Number(e.target.value))} /></label>
      <label>Text <input type="color" value={preferences.ink} onChange={e => update('ink', e.target.value)} /></label>
      <label>Highlight <input type="color" value={preferences.accent} onChange={e => update('accent', e.target.value)} /></label>
    </div>}
    {message && <p role="status">{message}</p>}
    <div className={`studio-stage studio-${preferences.style} studio-${preferences.placement}`} data-lyric-timing={frame.kind}>
      <div className="studio-scene" aria-hidden="true" />
      <div className="studio-verse">
        {lyric ? <>
          {frame.previous?.text && preferences.style !== 'floating' && <p className="studio-context studio-before" dir="auto">{frame.previous.text}</p>}
          {lyric}
          {frame.next?.text && preferences.style !== 'floating' && <p className="studio-context studio-after" dir="auto">{frame.next.text}</p>}
        </> : frame.kind === 'plain'
          ? <div className="studio-untimed" tabIndex={0} aria-label="Untimed lyrics">{frame.lines.map((line, index) => <p key={index} dir="auto">{line.text}</p>)}</div>
          : <p className="studio-placeholder">{!track ? 'Lyrics appear here during playback.' : station && !track.song_key
            ? 'Waiting for the station to identify the current song.'
            : !loaded ? 'Looking for lyrics…' : loaded.failed ? 'Lyrics could not be loaded.' : labels[frame.kind]}</p>}
      </div>
      <footer className="studio-status">
        <span>{track && loaded ? labels[frame.kind] : 'Lyric display'}</span>
        <div className="studio-actions">
          <button aria-label="Previous track" disabled={!track} onClick={() => usePlayerStore.getState().prev()}><SkipBack size={17} /></button>
          <button aria-label={playing ? 'Pause' : 'Play'} disabled={!track} onClick={() => usePlayerStore.getState().togglePlay()}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
          <button aria-label="Next track" disabled={!track} onClick={() => usePlayerStore.getState().next()}><SkipForward size={17} /></button>
        </div>
      </footer>
    </div>
  </section>
}
