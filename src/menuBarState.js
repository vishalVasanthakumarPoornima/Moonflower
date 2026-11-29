import { isStationTrack } from './radio/stations.js'

// A small projection of the existing store, never another player or queue.
export const menuBarTrackToken = state => `${state.transportRevision || 0}:${state.shuffle ? state.shuffleIndex : state.queueIndex}:${state.currentTrack?.id || ''}`
export function menuBarSnapshot(state) {
  const track = state.currentTrack
  const element = (state.activeAudioElement === 'cf' ? state.cfAudioRef : state.audioRef)?.current
  const ownsElement = !state.castActive && !track?.atmosNative && element?.dataset?.lokalTrackId === String(track?.id) && !element?.dataset?.lokalTrackPending
  return {
    track: track ? { id: track.id, title: track.title, artist: track.artist, album: track.album, artworkRevision: track.artwork_path || '' } : null,
    trackToken: menuBarTrackToken(state),
    isPlaying: !!state.isPlaying, isBuffering: !!state.isBuffering,
    progress: ownsElement ? element.currentTime : state.progress || 0, duration: state.duration || 0, volume: state.volume ?? 0.8,
    sampledAt: Date.now(), playbackRate: ownsElement ? element.playbackRate || 1 : 1,
    advancing: !!state.isPlaying && !state.isBuffering && (ownsElement ? !element.paused && !element.seeking && element.readyState >= 3 : !!state.castActive || !!track?.atmosNative),
    seekable: !!track && !isStationTrack(track) && Number(state.duration) > 0,
  }
}

export function startMenuBarPublisher(store, bridge) {
  if (!bridge?.menuBarSupported) return () => {}
  let enabled = false, disposed = false, preferenceChanged = false, timer, previous = '', lastSent = 0, artworkRevision = 0
  const send = () => {
    clearTimeout(timer); timer = null
    if (!enabled || disposed) return
    const snapshot = menuBarSnapshot(store.getState())
    if (snapshot.track) snapshot.track.artworkRevision += `:${artworkRevision}`
    const signature = JSON.stringify({ ...snapshot, progress: undefined, sampledAt: undefined })
    const elapsed = Date.now() - lastSent
    if (signature === previous && elapsed < 250) {
      timer = setTimeout(send, 250 - elapsed)
      return
    }
    previous = signature; lastSent = Date.now()
    bridge.reportMenuBarState(snapshot)
  }
  const setEnabled = value => { enabled = !!value; if (enabled) { previous = ''; send() } else clearTimeout(timer) }
  const offEnabled = bridge.onMenuBarEnabled(value => { preferenceChanged = true; setEnabled(value) })
  bridge.getMenuBarEnabled().then(value => { if (!disposed && !preferenceChanged) setEnabled(value) }).catch(() => {})
  const unsubscribe = store.subscribe(send)
  const onArtworkUpdate = event => {
    if (event.detail?.ids?.includes(store.getState().currentTrack?.id)) { artworkRevision++; send() }
  }
  globalThis.window?.addEventListener('lokal:track-updated', onArtworkUpdate)
  return () => { disposed = true; clearTimeout(timer); unsubscribe(); offEnabled(); globalThis.window?.removeEventListener('lokal:track-updated', onArtworkUpdate) }
}
