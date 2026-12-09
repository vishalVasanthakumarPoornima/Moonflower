'use strict'

const path = require('node:path')
const {defaults, normalize, sample} = require('./model.mjs')

function register(ipcMain, getMain) {
  const {app, BrowserWindow, screen, powerMonitor} = require('electron')
  const overlays = new Map()
  let settings = defaults, owner, sleep = false, locked = false, freshUntil = 0, latest
  let quitting = false, eclipseFullscreen = false, timeout, lastSample = -Infinity

  const environment = () => ({
    supported: process.platform === 'darwin',
    battery: powerMonitor.isOnBatteryPower(),
    thermal: powerMonitor.getCurrentThermalState?.(),
    displays: screen.getAllDisplays().map(d => ({id: String(d.id), label: d.label || `${d.size.width} × ${d.size.height}`})),
  })
  function send(channel, value) {
    if (owner && !owner.isDestroyed()) owner.send('ambient:' + channel, value)
  }
  function notify() {
    send('state', {...environment(), listening: (settings.enabled || settings.lyrics) && !sleep && !locked && overlays.size > 0})
  }
  function remove(id) {
    const record = overlays.get(id)
    if (!record) return
    overlays.delete(id)
    if (!record.win.isDestroyed()) record.win.destroy()
  }
  function visible(record) {
    if (eclipseFullscreen || !record.ready || record.win.isDestroyed()) return
    if (latest?.playing && Date.now() < freshUntil && ((settings.enabled && latest.lighting) || (settings.lyrics && latest.lyric))) {
      if (!record.win.isVisible()) record.win.showInactive()
    } else if (record.win.isVisible()) record.win.hide()
  }
  function make(display) {
    const rect = display.workArea
    const win = new BrowserWindow({
      ...rect, transparent: true, frame: false, show: false, focusable: false,
      fullscreenable: false, movable: false, resizable: false, minimizable: false, maximizable: false,
      alwaysOnTop: true, hasShadow: false, skipTaskbar: true, title: 'Moonflower Ambient',
      webPreferences: {preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false},
    })
    const record = {win, ready: false}
    overlays.set(display.id, record)
    win.setIgnoreMouseEvents(true)
    win.setAlwaysOnTop(true, 'floating')
    // Keep the ordinary app's process type and let native fullscreen own its Space.
    win.setVisibleOnAllWorkspaces(true, {visibleOnFullScreen: false, skipTransformProcessType: true})
    win.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
    win.webContents.on('will-navigate', event => event.preventDefault())
    win.webContents.on('render-process-gone', () => {
      if (overlays.get(display.id) !== record) return
      remove(display.id)
      notify()
      send('error', 'The ambient display closed unexpectedly. Re-enable an ambient effect to reopen it.')
    })
    win.on('closed', () => {
      if (overlays.get(display.id) === record) {
        overlays.delete(display.id)
        notify()
      }
    })
    win.loadFile(path.join(__dirname, 'index.html')).then(() => {
      if (win.isDestroyed()) return
      record.ready = true
      win.webContents.send('ambient:options', settings)
      if (latest) win.webContents.send('ambient:frame', latest)
      visible(record)
    }).catch(() => {
      if (overlays.get(display.id) !== record) return
      remove(display.id)
      notify()
      send('error', 'The ambient overlay could not open on this display.')
    })
  }
  function reconcile() {
    let active = []
    if (process.platform === 'darwin' && (settings.enabled || settings.lyrics) && !sleep && !locked && !quitting && owner && !owner.isDestroyed()) {
      const all = screen.getAllDisplays()
      const primary = screen.getPrimaryDisplay()
      active = settings.display === 'all' ? all : [all.find(d => String(d.id) === settings.display) || primary]
    }
    const ids = new Set(active.map(d => d.id))
    for (const id of overlays.keys()) if (!ids.has(id)) remove(id)
    for (const display of active) {
      const record = overlays.get(display.id)
      if (!record) {
        make(display)
      } else {
        if (!eclipseFullscreen) record.win.setBounds(display.workArea)
        if (record.ready) record.win.webContents.send('ambient:options', settings)
      }
    }
    notify()
  }
  function setEclipseFullscreen(fullscreen) {
    if (quitting || fullscreen === eclipseFullscreen) return
    // Ordering an ambient window in or out can switch macOS back to its
    // desktop Space, even with showInactive(). Keep existing overlays in
    // place during Eclipse and let their renderers handle playback changes.
    eclipseFullscreen = fullscreen
    if (fullscreen) return
    reconcile()
    for (const record of overlays.values()) visible(record)
  }
  function reset() {
    settings = defaults
    owner?.removeListener('destroyed', reset)
    owner?.removeListener('render-process-gone', reset)
    owner = null
    latest = null
    lastSample = -Infinity
    freshUntil = 0
    clearTimeout(timeout)
    timeout = null
    reconcile()
  }
  const authorized = event => event.sender === getMain()?.webContents && event.senderFrame === event.sender.mainFrame
  ipcMain.handle('ambient:environment', event => authorized(event) ? environment() : null)
  ipcMain.handle('ambient:configure', (event, raw) => {
    if (!authorized(event) || process.platform !== 'darwin') return {ok: false}
    if (owner !== event.sender) {
      reset()
      owner = event.sender
      owner.once('destroyed', reset)
      owner.once('render-process-gone', reset)
    }
    settings = normalize(raw)
    reconcile()
    return {ok: true}
  })
  ipcMain.on('ambient:frame', (event, raw) => {
    if (!authorized(event) || event.sender !== owner || !overlays.size) return
    const now = Date.now()
    if (now - lastSample < 12) return
    const frame = sample(raw)
    if (!frame) return
    lastSample = now
    const wasPlaying = latest?.playing
    latest = frame
    if (frame.playing) freshUntil = now + 800
    for (const record of overlays.values()) {
      if (!record.ready) continue
      record.win.webContents.send('ambient:frame', frame)
      if (frame.playing) visible(record)
    }
    if (frame.playing && !timeout) {
      const expire = () => {
        timeout = null
        if (Date.now() < freshUntil) timeout = setTimeout(expire, Math.max(10, freshUntil - Date.now()))
        else {
          if (latest?.playing) {
            latest = {...latest, playing: false}
            for (const record of overlays.values()) {
              if (record.ready) record.win.webContents.send('ambient:frame', latest)
            }
          }
          for (const record of overlays.values()) visible(record)
        }
      }
      timeout = setTimeout(expire, 850)
    } else if (wasPlaying && !frame.playing) {
      clearTimeout(timeout)
      timeout = setTimeout(() => {
        timeout = null
        for (const record of overlays.values()) visible(record)
      }, 440)
    }
  })
  for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(event, reconcile)
  for (const event of ['on-battery', 'on-ac', 'thermal-state-change']) powerMonitor.on(event, notify)
  powerMonitor.on('suspend', () => { sleep = true; latest = null; reconcile() })
  powerMonitor.on('resume', () => { sleep = false; reconcile() })
  powerMonitor.on('lock-screen', () => { locked = true; latest = null; reconcile() })
  powerMonitor.on('unlock-screen', () => { locked = false; reconcile() })
  app.on('before-quit', () => { quitting = true; reset() })
  return {setEclipseFullscreen}
}

module.exports = {register}
