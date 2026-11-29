import { usePlayerStore as store } from '../src/store/player.js'
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const check = (ok, message) => { if (!ok) throw Error(message) }
async function until(fn, label, timeout = 10000) {
  const end = Date.now() + timeout
  while (Date.now() < end) { if (fn()) return; await sleep(30) }
  throw Error(`Timeout: ${label}`)
}
const active = () => {
  const state = store.getState()
  return (state.activeAudioElement === 'primary' ? state.audioRef : state.cfAudioRef)?.current
}
const key = direction => window.dispatchEvent(new KeyboardEvent('keydown', { key: direction, metaKey: true, bubbles: true, cancelable: true }))
export async function run({ mode, music }) {
  const results = []
  await until(() => window.electron && store.getState().audioRef?.current, 'player mounted')
  // Manual review may leave shuffle/repeat enabled in the disposable profile.
  store.setState({ shuffle: false, repeat: 'none' })
  await window.electron.saveSettings({ min_duration: '0', lastfm_enabled: '0', listenbrainz_enabled: '0' })
  document.body.click() // exercise the real AudioContext activation handler
  await window.electron.scanFolder(music)
  const rows = await window.electron.getTracks({ limit: 100 })
  const tracks = Array.isArray(rows) ? rows : rows.items
  const a = tracks.find(t => t.file_path.endsWith('/Tone A.wav'))
  const b = tracks.find(t => t.file_path.endsWith('/Tone B.wav'))
  check(a && b, 'Generated tones must be indexed')
  store.getState().setVolume(0)
  store.getState().setCrossfadeOptions({ mode: 'off', beforeEnd: 0, gapless: false })
  store.getState().playQueue([a, b])
  await until(() => active()?.readyState >= 2 && active()?.currentTime > 0.1, 'normal audio advances')
  const libraryLink = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Library')
  check(libraryLink, 'Library navigation exists')
  libraryLink.click()
  await sleep(200)
  results.push({ startup: true, indexed: tracks.length, normalProgress: active().currentTime, navigation: document.body.innerText.includes('Library') })
  if (mode === 'baseline') {
    const el = active()
    for (const position of [2, 4, 7, 9]) store.getState().setProgressWithAudioUpdate(position)
    store.getState().next()
    const progressAfterNext = store.getState().progress
    const oldTime = el.currentTime
    store.getState().setProgressWithAudioUpdate(6)
    results.push({ progressAfterNext, oldTime, oldElementAfterNextSeek: el.currentTime, selected: store.getState().currentTrack.id, elementTrack: el.dataset.lokalTrackId })
    await sleep(400)
    results.push({ settledProgress: store.getState().progress, settledTrack: store.getState().currentTrack.id })
  }
  if (['playback', 'all'].includes(mode)) {
    for (const crossfade of [false, true]) {
      store.getState().setCrossfadeOptions({ mode: crossfade ? 'crossfade' : 'off', beforeEnd: crossfade ? 3 : 0, fadeIn: 0.2, fadeOut: 0.4, curve: 'linear', gapless: false })
      store.getState().playQueue([a, b, a])
      await until(() => active()?.dataset.lokalTrackId === a.id && !active().paused && active().currentTime > 0.05, 'initial source')
      for (const pos of [1, 4, 7, 9]) store.getState().setProgressWithAudioUpdate(pos)
      key('ArrowRight')
      check(store.getState().progress === 0, 'Next clears old progress')
      const retired = active(), time = retired.currentTime
      store.getState().setProgressWithAudioUpdate(6)
      check(retired.currentTime === time, 'Pending seek cannot mutate the retired element')
      await until(() => active()?.dataset.lokalTrackId === b.id && !active().paused && active().currentTime > 0.05, 'next track plays')
      active().dispatchEvent(new Event('pause'))
      check(store.getState().isPlaying, 'Queued stale pause cannot stop new playback')
      for (let i = 0; i < 12; i++) { key('ArrowRight'); key('ArrowLeft') }
      check(store.getState().currentTrack.id === b.id, 'Rapid commands land on intended entry')
      await until(() => active()?.dataset.lokalTrackId === b.id && !active().paused && active().currentTime > 0.05, 'rapid commands settle')
      if (crossfade) {
        store.getState().playQueue([a, b, a])
        await until(() => active()?.dataset.lokalTrackId === a.id && !active().paused, 'crossfade setup')
        store.getState().setProgressWithAudioUpdate(9.2)
        await until(() => store.getState().currentTrack.id === b.id && store.getState().activeAudioElement === 'cf', 'crossfade handoff')
        store.getState().setProgressWithAudioUpdate(1)
        store.getState().next()
        await until(() => store.getState().currentTrack.id === a.id && active()?.dataset.lokalTrackId === a.id && !active().paused, 'skip during crossfade')
        await sleep(700)
        check(store.getState().currentTrack.id === a.id, 'Retired fade timer cannot switch track')
      }
      const decks = [store.getState().audioRef.current, store.getState().cfAudioRef.current]
      check(decks.filter(el => !el.paused && el.getAttribute('src')).length === 1, 'Only the active deck plays after settling')
      check(store.getState().progress < 3, 'New timeline stays near its beginning')
      results.push({ rapidSeekNext: true, repeatedNextPrevious: true, keyboardShortcuts: true, stalePauseIgnored: true, crossfade })
    }
    store.getState().setCrossfadeOptions({ mode: 'off', beforeEnd: 0, gapless: true })
    store.getState().playQueue([a, b, a], 0, { type: 'library-folder' })
    await until(() => active()?.dataset.lokalTrackId === a.id && !active().paused && active().readyState >= 2, 'gapless setup')
    store.getState().setProgressWithAudioUpdate(10.8)
    await until(() => store.getState().currentTrack.id === b.id && store.getState().activeAudioElement === 'cf' && !active().paused, 'gapless handoff')
    store.getState().setProgressWithAudioUpdate(1)
    key('ArrowRight')
    await until(() => store.getState().queueIndex === 2 && active()?.dataset.lokalTrackId === a.id && !active().paused, 'skip after gapless handoff')
    // A different occurrence of the same recording must reload and restart.
    store.getState().setCrossfadeOptions({ mode: 'off', beforeEnd: 0, gapless: false })
    store.getState().playQueue([a, a], 0, { type: 'library-folder' })
    await until(() => active()?.dataset.lokalTrackId === a.id && !active().paused && active().currentTime > 0.05, 'duplicate occurrence setup')
    store.getState().setProgressWithAudioUpdate(7)
    key('ArrowRight')
    await until(() => store.getState().queueIndex === 1 && !active().paused && active().currentTime > 0.05 && active().currentTime < 2, 'duplicate occurrence restarts')
    store.getState().togglePlay()
    await until(() => active().paused, 'pause after rapid commands')
    store.getState().togglePlay()
    await until(() => !active().paused, 'resume after rapid commands')
    results.push({ gaplessHandoffAndSkip: true, duplicateOccurrenceRestart: true, pauseResume: true })
  }
  if (['flac', 'all'].includes(mode)) {
    store.getState().setCrossfadeOptions({ mode: 'off', beforeEnd: 0, gapless: false })
    for (const name of ['Normal.flac', 'Malformed artwork.flac']) {
      const track = tracks.find(t => t.file_path.endsWith('/' + name))
      check(track, `Missing fixture: ${name}`)
      store.getState().playQueue([track, b])
      await until(() => active()?.dataset.lokalTrackId === track.id && active().currentTime > 0.15 && !active().paused, name + ' plays')
      check(active().getAttribute('src').startsWith('lokal-flac:'), 'Actual compatible protocol in use')
      check(Math.abs(active().duration - 12) < 0.05, 'FLAC duration preserved')
      store.getState().setProgressWithAudioUpdate(6)
      await until(() => !active().seeking && active().currentTime > 6.1, name + ' seeks')
      store.getState().next()
      await until(() => active()?.dataset.lokalTrackId === b.id && active().currentTime > 0.05, 'FLAC next track')
      results.push({ flac: name, plays: true, seeks: true, duration: 12, next: true })
    }
    const malformed = tracks.find(t => t.file_path.endsWith('/Malformed artwork.flac'))
    store.getState().setCrossfadeOptions({ mode: 'crossfade', beforeEnd: 3, fadeIn: 0.2, fadeOut: 0.4, gapless: false })
    store.getState().playQueue([a, malformed])
    await until(() => active()?.dataset.lokalTrackId === a.id && !active().paused && active().currentTime > 0.05, 'FLAC fade setup')
    store.getState().setProgressWithAudioUpdate(9.2)
    await until(() => store.getState().currentTrack.id === malformed.id && active().currentTime > 0.3, 'crossfade into malformed artwork FLAC')
    results.push({ flacCrossfade: true })
    store.getState().setCrossfadeOptions({ mode: 'off', beforeEnd: 0, gapless: false })
    const corrupt = tracks.find(t => t.id === 'phase2-corrupt')
    check(corrupt, 'Corrupt fixture indexed by test harness')
    store.getState().playQueue([corrupt, a])
    await until(() => !store.getState().isPlaying && corrupt.playback_error?.includes('FLAC playback failed'), 'corrupt audio diagnostic')
    results.push({ corruptAudio: corrupt.playback_error })
    store.getState().next()
    await until(() => active()?.dataset.lokalTrackId === a.id && !active().paused && active().currentTime > 0.05, 'recover after corrupt audio')
  }
  store.getState().setIsPlaying(false)
  return results
}
