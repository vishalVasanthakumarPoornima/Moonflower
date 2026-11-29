import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import { menuBarSnapshot, menuBarTrackToken, startMenuBarPublisher } from '../src/menuBarState.js'
const { sanitizeState, validateCommand, popoverBounds, createMenuBarController } = createRequire(import.meta.url)('../electron/menuBar/controller.js')
const playing = { currentTrack: { id: 'a', title: 'Song', artist: 'Artist' }, transportRevision: 3, queueIndex: 0, duration: 12, progress: 2, volume: .6, isPlaying: true }

test('menu snapshot contains no queue, file path, or independent playback state', () => {
  const snapshot = menuBarSnapshot({ ...playing, queue: ['private'], currentTrack: { ...playing.currentTrack, file_path: '/private/audio.wav' } })
  assert.equal(snapshot.track.id, 'a'); assert.equal(snapshot.volume, .6)
  assert.equal(snapshot.queue, undefined); assert.equal(snapshot.track.file_path, undefined)
  assert.notEqual(menuBarTrackToken(playing), menuBarTrackToken({ ...playing, transportRevision: 4 }))
})
test('commands are allowlisted, finite, bounded, and seek belongs to the current occurrence', () => {
  const state = sanitizeState(menuBarSnapshot(playing))
  assert.equal(validateCommand({ action: 'deleteFile' }, state), null)
  assert.equal(validateCommand({ action: 'volume', value: NaN }, state), null)
  assert.equal(validateCommand({ action: 'seek', value: 8, trackToken: 'old' }, state), null)
  assert.equal(validateCommand({ action: 'seek', value: 20, trackToken: state.trackToken }, state).value, 12)
  assert.equal(validateCommand({ action: 'volume', value: 5 }, state).value, 1)
  assert.equal(validateCommand({ action: 'next' }, sanitizeState()), null)
})
test('snapshot handles missing and nonfinite values and clamps position', () => {
  assert.equal(sanitizeState(null).track, null)
  const state = sanitizeState({ duration: 12, progress: 60, volume: Infinity, isPlaying: true, track: null })
  assert.equal(state.progress, 12); assert.equal(state.volume, 0); assert.equal(state.isPlaying, false)
})
test('a delayed initial preference cannot override a live enable notification', async () => {
  let resolve, toggle, subscriber, sent = []
  const bridge = { menuBarSupported: true, getMenuBarEnabled: () => new Promise(r => { resolve = r }), onMenuBarEnabled: cb => { toggle = cb; return () => {} }, reportMenuBarState: value => sent.push(value) }
  const store = { getState: () => playing, subscribe: cb => { subscriber = cb; return () => {} } }
  const dispose = startMenuBarPublisher(store, bridge)
  toggle(true)
  resolve(false)
  await Promise.resolve()
  subscriber()
  await new Promise(r => setTimeout(r, 280))
  assert.equal(sent.length, 2)
  dispose()
})
test('popover stays on the tray display at both edges', () => {
  const area = { x: -1440, y: 25, width: 1440, height: 900 }
  assert.equal(popoverBounds({ x: -1440, y: 0, width: 18, height: 25 }, area).x, -1440)
  assert.equal(popoverBounds({ x: -18, y: 0, width: 18, height: 25 }, area).x, -328)
  assert.ok(popoverBounds({ x: -700, y: 0, width: 18, height: 25 }, area).y >= 25)
})
test('publisher is idle when disabled, throttles progress and promptly sends transport changes', async () => {
  let state = playing, subscriber, toggle, sent = []
  const store = { getState: () => state, subscribe: cb => { subscriber = cb; return () => { subscriber = null } } }
  const bridge = { menuBarSupported: true, getMenuBarEnabled: async () => false, onMenuBarEnabled: cb => { toggle = cb; return () => {} }, reportMenuBarState: value => sent.push(value) }
  const dispose = startMenuBarPublisher(store, bridge)
  await Promise.resolve()
  subscriber(); assert.equal(sent.length, 0)
  toggle(true); assert.equal(sent.length, 1)
  for (let i = 0; i < 10; i++) { state = { ...state, progress: 2 + i / 10 }; subscriber() }
  assert.equal(sent.length, 1)
  state = { ...state, isPlaying: false }; subscriber(); assert.equal(sent.length, 2)
  toggle(false); subscriber(); assert.equal(sent.length, 2)
  dispose(); assert.equal(subscriber, null)
})

function harness({ failSave = false } = {}) {
  const handlers = new Map(), ipcMain = new EventEmitter(), windows = [], trays = [], delivered = [], saved = []
  ipcMain.handle = (name, fn) => handlers.set(name, fn); ipcMain.removeHandler = name => handlers.delete(name)
  class Window extends EventEmitter {
    constructor(options) { super(); this.options = options; this.visible = false; this.webContents = new EventEmitter(); this.webContents.mainFrame = {}; this.webContents.send = (...args) => delivered.push(args); this.webContents.isLoading = () => false; this.webContents.setWindowOpenHandler = fn => { this.openHandler = fn }; windows.push(this) }
    loadFile() {} setBounds(value) { this.bounds = value } show() { this.visible = true } hide() { this.visible = false } focus() {} isVisible() { return this.visible } isDestroyed() { return !!this.dead } destroy() { this.dead = true; this.emit('closed') }
  }
  class Tray extends EventEmitter { constructor() { super(); trays.push(this) } setToolTip() {} setImage(value) { this.image = value } destroy() { this.dead = true } getBounds() { return { x: 700, y: 0, width: 18, height: 24 } } }
  const main = new Window({}); main.show()
  const electron = { app: { quit() {} }, BrowserWindow: Window, Tray, Menu: { buildFromTemplate: v => v }, nativeTheme: new EventEmitter(), screen: { getDisplayMatching: () => ({ workArea: { x: 0, y: 24, width: 1000, height: 800 } }) }, ipcMain, nativeImage: { createFromPath: () => ({ isEmpty: () => false, setTemplateImage() {} }) } }
  const controller = createMenuBarController({ electron, getMainWindow: () => main, getDB: () => ({ prepare: () => ({ get: () => null, run: v => { if (failSave) throw Error('Read-only database'); saved.push(v) } }) }), showMain: () => main.show(), removeLegacyTray() {} })
  const event = target => ({ sender: target.webContents, senderFrame: target.webContents.mainFrame })
  return { controller, main, windows, trays, delivered, handlers, ipcMain, event, saved }
}
test('controller enforces sender ownership, reuses one popup, hides, reopens, disables and disposes', { skip: process.platform !== 'darwin' }, () => {
  const h = harness()
  assert.throws(() => h.handlers.get('menu-bar:setEnabled')({ sender: {} }, true), /Invalid/)
  assert.equal(h.handlers.get('menu-bar:setEnabled')(h.event(h.main), true), true)
  h.ipcMain.emit('menu-bar:publish', h.event(h.main), menuBarSnapshot(playing))
  h.trays[0].emit('click')
  const popup = h.windows[1]
  assert.equal(popup.options.webPreferences.nodeIntegration, false)
  assert.equal(popup.options.webPreferences.sandbox, true)
  assert.equal(popup.openHandler().action, 'deny')
  const command = h.handlers.get('menu-bar:command')
  assert.equal(command(h.event(h.main), { action: 'next' }), false)
  assert.equal(command(h.event(popup), { action: 'next' }), true)
  assert.ok(h.delivered.some(([channel, payload]) => channel === 'remote:command' && payload.action === 'next'))
  popup.emit('blur'); assert.equal(popup.visible, false)
  h.trays[0].emit('click'); assert.equal(h.windows.length, 2); assert.equal(popup.visible, true)
  h.main.hide(); h.controller.setEnabled(false)
  assert.equal(h.main.visible, true); assert.equal(popup.dead, true); assert.equal(h.trays[0].dead, true)
  h.controller.dispose(); assert.equal(h.handlers.size, 0)
})
test('a failed preference save rolls back the optional controller', { skip: process.platform !== 'darwin' }, () => {
  const h = harness({ failSave: true })
  assert.throws(() => h.handlers.get('menu-bar:setEnabled')(h.event(h.main), true), /Read-only/)
  assert.equal(h.controller.enabled, false)
  assert.equal(h.trays[0].dead, true)
  assert.equal(h.main.visible, true)
  h.controller.dispose()
})
