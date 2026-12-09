import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {readFileSync} from 'node:fs'
import path from 'node:path'
import {test} from 'node:test'
import {runInNewContext} from 'node:vm'
import {defaults, normalize, sample} from '../electron/ambient/model.mjs'

test('Ambient lighting is off by default and accepts only bounded display and renderer settings', () => {
  assert.equal(normalize().enabled, false)
  const result = normalize({display: '-401', palette: 'fixed', color: 'url(https://example.com)', intensity: 8,
    sensitivity: -5, thickness: 0, fps: 600, speed: Infinity, batterySaver: false})
  assert.deepEqual(result, {enabled: false, lyrics: false, effect: 'drift', display: '-401', palette: 'fixed', color: '#b09aff',
    intensity: 1, sensitivity: .25, thickness: .1, fps: 30, speed: .6, batterySaver: false})
})

test('Overlay samples carry no paths, artwork URLs or uncontrolled values', () => {
  assert.deepEqual(sample({playing: true, colors: ['file:///music/cover.jpg', '#abcabc'], bass: 10,
    mid: -3, high: NaN, beat: .25, file: 'anything'}), {
    bass: 1, mid: 0, high: 0, beat: .25, playing: true, colors: null, reduced: false, lighting: true, lyric: '',
  })
})

test('Floating lyrics can remain enabled independently of lighting and are bounded', () => {
  const options = normalize({lyrics:true, enabled:false, effect:'tide'})
  assert.equal(options.lyrics,true)
  assert.equal(options.enabled,false)
  assert.equal(options.effect,'tide')
  assert.equal(sample({lyric:'x'.repeat(500),lighting:false}).lyric.length,240)
  assert.equal(sample({lighting:false}).lighting,false)
})

test('Playback cannot reorder the Ambient window while Eclipse owns macOS fullscreen', async () => {
  const handles = new Map(), listeners = new Map(), timers = new Set(), moves = [], frames = []
  const app = new EventEmitter()
  const owner = Object.assign(new EventEmitter(), {mainFrame: {}, isDestroyed: () => false, send() {}})
  const display = {id: 1, size: {width: 1200, height: 800}, workArea: {}}
  const screen = Object.assign(new EventEmitter(), {getPrimaryDisplay: () => display, getAllDisplays: () => [display]})
  const powerMonitor = Object.assign(new EventEmitter(), {isOnBatteryPower: () => false})
  class Overlay extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), {setWindowOpenHandler() {}, send(channel, packet) {
      if (channel === 'ambient:frame') frames.push(packet)
    }})
    async loadFile() {}
    setIgnoreMouseEvents() {}
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    isDestroyed() { return false }
    isVisible() { return this.shown }
    showInactive() { this.shown = true; moves.push('show') }
    hide() { this.shown = false; moves.push('hide') }
    setBounds() { moves.push('bounds') }
  }
  let now = 100
  const module = {exports: {}}
  runInNewContext(readFileSync(new URL('../electron/ambient/service.cjs', import.meta.url), 'utf8'), {
    module, __dirname: '/ambient', process: {platform: 'darwin'}, Date: {now: () => now},
    setTimeout: fn => { timers.add(fn); return fn }, clearTimeout: fn => timers.delete(fn),
    require(name) {
      if (name === 'electron') return {app, BrowserWindow: Overlay, screen, powerMonitor}
      return name === 'node:path' ? path : {defaults, normalize, sample}
    },
  })
  const ambient = module.exports.register({handle: (key, fn) => handles.set(key, fn), on: (key, fn) => listeners.set(key, fn)}, () => ({webContents: owner}))
  const event = {sender: owner, senderFrame: owner.mainFrame}
  await handles.get('ambient:configure')(event, {enabled: true, lyrics: true})
  const frame = playing => { now += 20; listeners.get('ambient:frame')(event, {playing, lyric: 'line'}) }
  const advance = amount => {
    now += amount
    for (const timer of [...timers]) { timers.delete(timer); timer() }
  }
  frame(true)
  assert.deepEqual(moves, ['show'])
  ambient.setEclipseFullscreen(true)
  frame(false)
  advance(440)
  frame(true)
  screen.emit('display-metrics-changed')
  assert.deepEqual(moves, ['show'])
  assert.deepEqual(frames.map(f => f.playing), [true, false, true])
  advance(900)
  assert.equal(frames.at(-1).playing, false, 'an expired PCM stream clears a floating lyric')
  assert.deepEqual(moves, ['show'])
  ambient.setEclipseFullscreen(false)
  assert.equal(moves.at(-1), 'hide')
  ambient.setEclipseFullscreen(true)
  frame(true)
  assert.equal(moves.at(-1), 'hide', 'starting playback does not open a hidden overlay over the Space')
  ambient.setEclipseFullscreen(false)
  assert.equal(moves.at(-1), 'show', 'the current audio frame resumes normal overlay ordering after exit')
})
