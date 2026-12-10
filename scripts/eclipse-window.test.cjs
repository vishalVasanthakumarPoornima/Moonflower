const test = require('node:test')
const assert = require('node:assert/strict')
const {EventEmitter} = require('node:events')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')

test('Eclipse reports native visibility and retains metadata when dropping extra frames', async () => {
  const handles = new Map(), listeners = new Map(), windows = []
  const owner = Object.assign(new EventEmitter(), {isDestroyed: () => false, send() {}})
  class Window extends EventEmitter {
    constructor() {
      super(); windows.push(this); this.destroyed = false
      this.webContents = Object.assign(new EventEmitter(), {send: (name, value) => packets.push([name, value]), setWindowOpenHandler() {}})
    }
    isDestroyed() { return this.destroyed }
    isVisible() { return this.visible }
    isMinimized() { return false }
    async loadFile() {}
    isFullScreen() { return this.full }
    isFocused() { return false }
    setFullScreen(flag) { this.full=flag;this.emit(flag?'enter-full-screen':'leave-full-screen') }
    show() { this.visible=true;this.emit('show') }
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
  let now = 100
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../electron/eclipse/service.cjs'), 'utf8'), {
    require: name => name === 'electron' ? electron : name === './model.cjs' ? require('../electron/eclipse/model.cjs') : require(name),
    module, __dirname: path.join(__dirname, '../electron/eclipse'), process, setTimeout, clearTimeout, Date: {now: () => now}
  })
  module.exports.register({handle: (key, fn) => handles.set(key, fn), on: (key, fn) => listeners.set(key, fn)}, () => ({webContents: owner, getBounds: () => ({}), isDestroyed: () => false}))
  assert.equal(await handles.get('eclipse:open')({sender: {}}, {}), false)
  assert.equal(windows.length, 0)
  assert.equal(await handles.get('eclipse:open')({sender: owner}, {}), true)
  const window = windows[0]
  assert.equal(handles.get('eclipse:visibilityState')({sender:{}}).visible,false)
  assert.equal(handles.get('eclipse:visibilityState')({sender:window.webContents}).visible,true)
  assert.equal(handles.get('eclipse:state')({sender:owner}),true)
  const frame = listeners.get('eclipse:frame')
  const forwarded = () => packets.filter(([channel])=>channel==='eclipse:frame').map(([,value])=>JSON.parse(JSON.stringify(value)))
  frame({sender:owner},{position:1})
  now+=5
  frame({sender:owner},{lyrics:{type:'synced'},position:2})
  frame({sender:owner},{track:{id:'new-track'},position:2.1})
  assert.deepEqual(forwarded(),[{position:1}])
  now+=12
  frame({sender:owner},{position:2.2})
  assert.deepEqual(forwarded().at(-1),{lyrics:{type:'synced'},track:{id:'new-track'},position:2.2})
  now+=5
  frame({sender:owner},{lyrics:null,position:2.3})
  now+=12
  frame({sender:owner},{position:2.4})
  assert.deepEqual(forwarded().at(-1),{lyrics:null,position:2.4})
  for(const playing of [true,false,true,false]){
    frame({sender:owner},{position:2.4,playing})
    assert.equal(forwarded().at(-1).playing,playing,'transport edges bypass the FFT limiter')
    assert.equal(handles.get('eclipse:state')({sender:owner}),true)
  }
  for (const [event, expected] of [['show', true], ['hide', false], ['show', true], ['minimize', false], ['restore', true]]) {
    window.visible=expected
    window.emit(event)
    assert.equal(packets.at(-1)[0],'eclipse:active')
    assert.equal(packets.at(-1)[1].visible,expected)
  }
  listeners.get('eclipse:command')({sender: {}}, {action: 'close'})
  assert.equal(window.destroyed, false)
  listeners.get('eclipse:command')({sender: window.webContents}, {action: 'close'})
  assert.equal(window.destroyed, true)
  assert.equal(handles.get('eclipse:state')({sender:owner}),false)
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
  handlers.get('active')({visible:true,focusedFullscreen:false})
  assert.equal(scheduled.size, 1)
  handlers.get('active')({visible:false,focusedFullscreen:false})
  assert.equal(scheduled.size, 0)
  // Native show can arrive before Chromium's document visibility changes.
  document.hidden = true
  handlers.get('active')({visible:true,focusedFullscreen:false})
  assert.equal(scheduled.size, 0)
  document.hidden = false
  events.get('visibilitychange')()
  assert.equal(scheduled.size, 1)
  assert.deepEqual(reports, [true, false, false, true])
})

test('a focused native fullscreen scene continues during Chromium occlusion and stops when minimized',()=>{
 const handlers=new Map(),events=new Map(),rafs=new Set(),timeouts=new Set()
 let sequence=0
 const element={getContext:()=>({}),classList:{remove(){}},style:{}}
 const document={hidden:false,getElementById:()=>element,addEventListener:(key,fn)=>events.set(key,fn),body:{classList:{remove(){}}}}
 const reports=[],window={eclipse:{on:(key,fn)=>handlers.set(key,fn),visible:value=>reports.push(value)},addEventListener(){}}
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../electron/eclipse/renderer.js'),'utf8'),{document,window,
  EclipseModel:require('../electron/eclipse/model.cjs'),
  requestAnimationFrame:()=>{rafs.add(++sequence);return sequence},cancelAnimationFrame:id=>rafs.delete(id),
  setTimeout:(_,delay)=>{if(delay===3000)return 0;timeouts.add(++sequence);return sequence},clearTimeout:id=>timeouts.delete(id)})
 handlers.get('active')({visible:true,focusedFullscreen:true})
 assert.equal(rafs.size,1)
 document.hidden=true
 events.get('visibilitychange')()
 assert.equal(rafs.size,0)
 assert.equal(timeouts.size,1)
 assert.equal(reports.at(-1),true)
 handlers.get('active')({visible:false,focusedFullscreen:false})
 assert.equal(timeouts.size,0)
 assert.equal(reports.at(-1),false)
})

test('macOS Eclipse uses native fullscreen and cleans up every teardown and replacement', async () => {
  const handles = new Map(), listeners = new Map(), windows = []
  const owner = Object.assign(new EventEmitter(), {isDestroyed: () => false, send() {}})
  class Window extends EventEmitter {
    constructor(options) {
      super(); this.options = options; windows.push(this)
      this.webContents = Object.assign(new EventEmitter(), {send() {}, setWindowOpenHandler() {}, backgroundThrottling: true})
    }
    isDestroyed() { return !!this.destroyed }
    async loadFile() {}
    setSimpleFullScreen() { assert.fail('App-owned presentation flags must not be used') }
    isFullScreen() { return !!this.full }
    setFullScreen(flag) {
      this.full = flag
      this.emit(flag ? 'enter-full-screen' : 'leave-full-screen')
    }
    show() { this.visible = true; this.emit('show') }
    isVisible() { return this.visible }
    isMinimized() { return false }
    isFocused() { return this.focused }
    focus() { this.focused = true; this.emit('focus') }
    blur() { this.focused = false; this.emit('blur') }
    hide() { this.visible = false; this.emit('hide') }
    setIgnoreMouseEvents() {} showInactive() {}
    close() {
      let prevented = false
      this.emit('close', { preventDefault: () => { prevented = true } })
      if (!prevented) this.destroy()
    }
    destroy() {
      this.destroyed = true; this.emit('closed')
    }
  }
  const screen = Object.assign(new EventEmitter(), {getAllDisplays: () => [{id: 1, bounds: {}}], getDisplayMatching: () => ({id: 1})})
  const app = new EventEmitter()
  const electron = {BrowserWindow: Window, screen, app, powerMonitor: Object.assign(new EventEmitter(), {isOnBatteryPower: () => false})}
  const module = {exports: {}}
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../electron/eclipse/service.cjs'), 'utf8'), {
    module, __dirname, process: {platform: 'darwin'}, setTimeout, clearTimeout,
    require: name => name === 'electron' ? electron : name === './model.cjs' ? require('../electron/eclipse/model.cjs') : require(name)
  })
  const main={webContents:owner,getBounds:()=>({}),isDestroyed:()=>false,isVisible:()=>true}
  let finishPack
  const packs={read:()=>new Promise(resolve=>{finishPack=resolve})}
  const presentation=[]
  const ambient={setEclipseFullscreen:value=>presentation.push(value)}
  const service=module.exports.register({handle: (key, fn) => handles.set(key, fn), on: (key, fn) => listeners.set(key, fn)}, () => main,packs,ambient)
  const open = options => handles.get('eclipse:open')({sender: owner}, options || {})
  for (const exit of [() => handles.get('eclipse:close')({sender: owner}), () => windows.at(-1).close(), () => windows.at(-1).webContents.emit('render-process-gone'), () => owner.emit('render-process-gone'), () => owner.emit('destroyed'), () => screen.emit('display-removed')]) {
    if (exit.toString().includes('display-removed')) screen.getAllDisplays = () => []
    else screen.getAllDisplays = () => [{id: 1, bounds: {}}]
    if (!screen.getAllDisplays().length) { screen.getAllDisplays = () => [{id: 1, bounds: {}}]; await open(); screen.getAllDisplays = () => [] }
    else await open()
    const window = windows.at(-1)
    assert.equal(window.full, true)
    assert.equal(presentation.at(-1),true)
    await exit()
    assert.equal(window.destroyed, true)
    assert.equal(presentation.at(-1),false)
    assert.equal(owner.listenerCount('destroyed'), 0)
  }
  screen.getAllDisplays = () => [{id: 1, bounds: {}}]
  for (let i = 0; i < 10; i++) await open()
  const scene = windows.at(-1)
  assert.equal(scene.webContents.backgroundThrottling, false)
  app.emit('browser-window-focus', {}, scene)
  app.emit('did-resign-active')
  scene.blur()
  assert.equal(scene.webContents.backgroundThrottling, true, 'an unfocused window observes Chromium occlusion')
  app.emit('did-become-active')
  assert.equal(scene.webContents.backgroundThrottling, false, 'native reactivation resumes the focused fullscreen window')
  scene.hide()
  assert.equal(scene.webContents.backgroundThrottling, true, 'a hidden window remains throttled')
  scene.blur()
  app.emit('did-become-active')
  assert.equal(scene.isFocused(), false, 'an activation without previous Eclipse focus leaves the regular window alone')
  scene.setFullScreen(false)
  assert.equal(scene.destroyed,true,'a native fullscreen exit closes the Eclipse session')
  assert.equal(handles.get('eclipse:state')({sender:owner}),false)
  await open({desktop: true})
  assert.equal(windows.at(-1).full, undefined, 'desktop window stays windowed')
  assert.equal(windows.at(-1).options.type, 'desktop')
  assert.equal(presentation.at(-1),false)
  await handles.get('eclipse:close')({sender: owner})
  await open()
  const closing=windows.at(-1)
  app.emit('browser-window-focus',{},closing)
  app.emit('did-resign-active')
  closing.setFullScreen=()=>{} // AppKit's leave completion arrives later.
  const closed=handles.get('eclipse:close')({sender:owner})
  closing.blur()
  app.emit('did-become-active')
  assert.equal(presentation.at(-1),true,'ambient window ordering waits for the native Space to finish closing')
  assert.equal(service.restoreForeground(true),false)
  assert.equal(closing.isFocused(),false)
  closing.emit('leave-full-screen')
  await closed
  assert.equal(presentation.at(-1),false)

  const lateOpen=open({packId:'moonlit-glass'})
  await Promise.resolve()
  assert.equal(typeof finishPack,'function')
  const windowCount=windows.length
 await service.shutdown()
  finishPack(null)
  app.emit('did-become-active')
  assert.equal(await lateOpen,false,'finishing an asynchronous pack load cannot reopen during shutdown')
  assert.equal(windows.length,windowCount)
  assert.equal(service.restoreForeground(true),false)
  assert.equal(windows.at(-1).destroyed,true)
  assert.equal(owner.listenerCount('destroyed'),0)
  assert.equal(app.listenerCount('did-become-active'),0)
  assert.equal(screen.listenerCount('display-removed'),0)
  assert.equal(await open(),false,'late open cannot recreate a window during shutdown')
})

test('Dock activation cannot dereference an already destroyed main window', () => {
  const app = new EventEmitter()
  let destroyed = false
  const main = {isDestroyed: () => destroyed, isVisible() {
    if (destroyed) throw new TypeError('Object has been destroyed')
    return true
  }}
  const electron = {app, screen: new EventEmitter(), powerMonitor: new EventEmitter()}
  const module = {exports: {}}
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../electron/eclipse/service.cjs'), 'utf8'), {
    module, __dirname, process: {platform: 'darwin'}, setTimeout, clearTimeout,
    require: name => name === 'electron' ? electron : name === './model.cjs' ? require('../electron/eclipse/model.cjs') : require(name)
  })
  const service = module.exports.register({handle(){}, on(){}}, () => main)
  app.emit('browser-window-focus', {}, main)
  destroyed = true
  assert.equal(service.restoreForeground(true), false)
})

test('Eclipse reconciles a missed native show and ignores stale visibility replies',async()=>{
 const handlers=new Map(),events=new Map(),scheduled=new Set();let timer,resolveNative,sequence=0
 const element={getContext:()=>({}),classList:{remove(){}},style:{}}
 const document={hidden:false,getElementById:()=>element,addEventListener:(key,fn)=>events.set(key,fn),body:{classList:{remove(){}}}}
 const window={eclipse:{on:(key,fn)=>handlers.set(key,fn),visible(){},visibilityState:()=>new Promise(resolve=>{resolveNative=resolve})},addEventListener(){}}
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../electron/eclipse/renderer.js'),'utf8'),{document,window,EclipseModel:require('../electron/eclipse/model.cjs'),requestAnimationFrame:()=>{scheduled.add(++sequence);return sequence},cancelAnimationFrame:id=>scheduled.delete(id),setTimeout:()=>1,clearTimeout(){},setInterval:fn=>{timer=fn}})
 const hidden={visible:false,focusedFullscreen:false},shown={visible:true,focusedFullscreen:false}
 handlers.get('active')(hidden);assert.equal(scheduled.size,0)
 timer();resolveNative(shown);await Promise.resolve();assert.equal(scheduled.size,1,'current native window state restarts the loop without a show event')
 timer();handlers.get('active')(hidden);resolveNative(shown);await Promise.resolve();assert.equal(scheduled.size,0,'older query cannot undo a newer native hide')
})

test('Eclipse hides after inactivity even with retained pointer focus, and holds open controls during interactions',()=>{
 const handlers=new Map(),events=new Map(),windowEvents=new Map(),timers=new Map(),classes=new Set(),commands=[]
 let count=0
 const node=()=>({hidden:true,getContext:()=>({}),classList:{remove(){}},style:{},setAttribute(){},focus(){},replaceChildren(){},matches:()=>false})
 const elements=new Map()
 const document={hidden:false,getElementById:id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id)},
  addEventListener:(key,fn)=>events.set(key,fn),
  activeElement:{matches:()=>true},
  body:{classList:{add:key=>classes.add(key),remove:key=>classes.delete(key),contains:key=>classes.has(key)}}}
 const window={eclipse:{on:(key,fn)=>handlers.set(key,fn),visible(){},command:value=>commands.push(value)},addEventListener:(key,fn)=>windowEvents.set(key,fn)}
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../electron/eclipse/renderer.js'),'utf8'),{document,window,
  EclipseModel:require('../electron/eclipse/model.cjs'),requestAnimationFrame:()=>1,
  setTimeout:(fn,delay)=>{timers.set(++count,{fn,delay});return count},clearTimeout:key=>timers.delete(key)})
 function expire(delay){
  const entry=[...timers].find(([,value])=>value.delay===delay)
  assert(entry,'expected timer '+delay)
  timers.delete(entry[0]);entry[1].fn()
 }
 expire(3000)
 assert(classes.has('idle'))
 events.get('keydown')({code:'Space',target:{tagName:'BUTTON'},preventDefault(){}})
 assert.equal(commands.at(-1).action,'togglePlay')
 assert(!classes.has('idle'))
 document.getElementById('seek').onpointerdown()
 expire(3000)
 assert(!classes.has('idle'))
 windowEvents.get('pointerup')()
 expire(3000)
 assert(classes.has('idle'))
 events.get('pointermove')()
 document.getElementById('eclipse-queue').hidden=false
 expire(3000)
 assert(!classes.has('idle'))
 document.getElementById('eclipse-queue').hidden=true
 events.get('pointermove')()
 let picker=true
 document.getElementById('preset').matches=()=>picker
 expire(3000);expire(150)
 assert(!classes.has('idle'))
 picker=false
 expire(150);expire(3000)
 assert(classes.has('idle'))
 handlers.get('options')({autoHide:false,idleSeconds:5})
 assert(!classes.has('idle'))
 assert.equal(timers.size,0)
 handlers.get('options')({autoHide:true,idleSeconds:5})
 expire(5000)
 assert(classes.has('idle'))
})
