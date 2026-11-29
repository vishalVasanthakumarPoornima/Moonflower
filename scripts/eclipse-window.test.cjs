const test = require('node:test')
const assert = require('node:assert/strict')
const {EventEmitter} = require('node:events')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')

test('Eclipse native visibility reports hide/resume; foreign IPC cannot control it', async () => {
  const handles = new Map(), listeners = new Map(), windows = []
  const owner = {isDestroyed: () => false, send() {}}
  class Window extends EventEmitter {
    constructor() {
      super(); windows.push(this); this.destroyed = false
      this.webContents = Object.assign(new EventEmitter(), {send: (name, value) => packets.push([name, value]), setWindowOpenHandler() {}})
    }
    isDestroyed() { return this.destroyed }
    async loadFile() {}
    setSimpleFullScreen() {}
    setFullScreen() {}
    show() { this.emit('show') }
    focus() {}
    destroy() { this.destroyed = true; this.emit('closed') }
  }
  const packets = [], electron = {
    BrowserWindow: Window,
    screen: Object.assign(new EventEmitter(), {getAllDisplays: () => [{id: 1, bounds: {x: 0, y: 0, width: 1000, height: 800}}], getDisplayMatching: () => ({id: 1, bounds: {}})}),
    powerMonitor: Object.assign(new EventEmitter(), {isOnBatteryPower: () => false}),
    app: new EventEmitter()
  }
  const module = {exports: {}}
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../electron/eclipse/service.cjs'), 'utf8'), {
    require: name => name === 'electron' ? electron : name === './model.cjs' ? require('../electron/eclipse/model.cjs') : require(name),
    module, __dirname: path.join(__dirname, '../electron/eclipse'), process
  })
  module.exports.register({handle: (key, fn) => handles.set(key, fn), on: (key, fn) => listeners.set(key, fn)}, () => ({webContents: owner, getBounds: () => ({})}))
  assert.equal(await handles.get('eclipse:open')({sender: {}}, {}), false)
  assert.equal(windows.length, 0)
  assert.equal(await handles.get('eclipse:open')({sender: owner}, {}), true)
  const window = windows[0]
  for (const [event, expected] of [['show', true], ['hide', false], ['show', true], ['minimize', false], ['restore', true]]) {
    window.emit(event)
    assert.deepEqual(packets.at(-1), ['eclipse:active', expected])
  }
  listeners.get('eclipse:command')({sender: {}}, {action: 'close'})
  assert.equal(window.destroyed, false)
  listeners.get('eclipse:command')({sender: window.webContents}, {action: 'close'})
  assert.equal(window.destroyed, true)
})

test('Eclipse renderer cancels hidden animation and restarts after native and document visibility recover', () => {
  const handlers = new Map(), events = new Map(), scheduled = new Set(), reports = []
  let sequence = 0
  const element = {getContext: () => ({}), classList: {remove() {}}, style: {}}
  const document = {hidden: false, getElementById: () => element, addEventListener: (name, fn) => events.set(name, fn), body: {classList: {remove() {}}}}
  const window = {eclipse: {on: (name, fn) => handlers.set(name, fn), visible: value => reports.push(value)}, addEventListener() {}}
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../electron/eclipse/renderer.js'), 'utf8'), {
    document, window, EclipseModel: require('../electron/eclipse/model.cjs'),
    requestAnimationFrame: () => { scheduled.add(++sequence); return sequence },
    cancelAnimationFrame: id => scheduled.delete(id), setTimeout: () => 1, clearTimeout() {}
  })
  assert.equal(scheduled.size, 0)
  handlers.get('active')(true)
  assert.equal(scheduled.size, 1)
  handlers.get('active')(false)
  assert.equal(scheduled.size, 0)
  // Native show can arrive before Chromium's document visibility changes.
  document.hidden = true
  handlers.get('active')(true)
  assert.equal(scheduled.size, 0)
  document.hidden = false
  events.get('visibilitychange')()
  assert.equal(scheduled.size, 1)
  assert.deepEqual(reports, [true, false, false, true])
})
