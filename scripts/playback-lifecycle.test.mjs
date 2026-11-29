import assert from 'node:assert/strict'
import { test } from 'node:test'
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const { usePlayerStore: store } = await import('../src/store/player.js')
const { audioOperation, replaceAudioSource } = await import('../src/playerAudio.js')
function fixture() {
  const tracks = ['a', 'b', 'c'].map(id => ({ id, file_path: `/test/${id}.wav`, title: id }))
  const el = { dataset: { lokalTrackId: 'a' }, currentTime: 9, duration: 12, readyState: 4, src: 'a',
    pause() {}, play() { return Promise.resolve() }, load() {}, removeAttribute() {} }
  store.setState({ currentTrack: tracks[0], queue: tracks, queueIndex: 0, shuffle: false, repeat: 'none',
    progress: 9, duration: 12, playHistory: ['a'], futureHistory: [], isPlaying: true,
    audioRef: { current: el }, cfAudioRef: { current: null }, activeAudioElement: 'primary' })
  return { el, tracks }
}
test('Next resets the old timeline synchronously before React loads the new resource', () => {
  fixture(); store.getState().next()
  assert.equal(store.getState().progress, 0)
  assert.equal(store.getState().duration, 0)
})
test('a seek after Next cannot seek the retiring audio element', () => {
  const { el } = fixture(); store.getState().next()
  const retiredTime = el.currentTime
  store.getState().setProgressWithAudioUpdate(6)
  assert.equal(el.currentTime, retiredTime)
  assert.equal(store.getState().progress, 0)
})
test('rapid Next/Previous uses the selected track timeline, not the previous song position', () => {
  fixture(); store.getState().next(); store.getState().next(); store.getState().prev()
  assert.equal(store.getState().currentTrack.id, 'b')
  assert.equal(store.getState().queueIndex, 1)
})
test('late source work cannot regain ownership after A -> B -> A', async () => {
  const { el } = fixture()
  const owns = audioOperation(el)
  replaceAudioSource(el, 'b'); replaceAudioSource(el, 'a')
  await Promise.resolve()
  assert.equal(owns(), false)
})
test('seeks reject nonfinite positions and clamp to the current resource', () => {
  const { el } = fixture()
  store.getState().setProgressWithAudioUpdate(NaN)
  assert.equal(el.currentTime, 9)
  store.getState().setProgressWithAudioUpdate(99)
  assert.equal(el.currentTime, 12)
  store.getState().setProgressWithAudioUpdate(-8)
  assert.equal(el.currentTime, 0)
})
test('Previous restarts the current song once, then can select its predecessor', () => {
  const { tracks, el } = fixture()
  el.dataset.lokalTrackId = 'b'
  store.setState({ currentTrack: tracks[1], queueIndex: 1, playHistory: ['a','b'] })
  store.getState().prev()
  assert.equal(store.getState().progress, 0)
  store.getState().prev()
  assert.equal(store.getState().currentTrack.id, 'a')
})
test('selecting a second occurrence of the same song invalidates its old decoder', () => {
  const { tracks, el } = fixture()
  store.setState({ queue: [tracks[0], tracks[0]] })
  const owns = audioOperation(el)
  const previous = store.getState().transportRevision
  store.getState().next()
  assert.equal(store.getState().queueIndex, 1)
  assert.equal(store.getState().transportRevision, previous + 1)
  assert.equal(owns(), false)
})
