const path = require('node:path')
const { loadArtwork, createArtworkLoader } = require('./artwork')

const text = value => typeof value === 'string' ? value.slice(0, 512) : ''
const number = (value, max) => Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0
function sanitizeState(value = {}) {
  if (!value || typeof value !== 'object') value = {}
  const track = value.track?.id ? { id: text(value.track.id), title: text(value.track.title), artist: text(value.track.artist), album: text(value.track.album) } : null
  return { track, trackToken: text(value.trackToken), isPlaying: !!value.isPlaying && !!track, isBuffering: !!value.isBuffering,
    duration: number(value.duration, 864000), progress: number(value.progress, number(value.duration, 864000)), volume: number(value.volume, 1), seekable: !!value.seekable && !!track,
    sampledAt: number(value.sampledAt, Date.now()), advancing: !!value.advancing && !!track, playbackRate: number(value.playbackRate, 4) || 1 }
}
function validateCommand(command, state) {
  if (!command || typeof command !== 'object') return null
  const { action } = command
  if (['open', 'dismiss'].includes(action)) return { action }
  if (['togglePlay', 'prev', 'next'].includes(action)) return state.track ? { action } : null
  if (action === 'mute') return { action }
  if (action === 'volume' && typeof command.value === 'number' && Number.isFinite(command.value)) return { action, value: number(command.value, 1) }
  if (action === 'seek' && state.seekable && command.trackToken === state.trackToken && typeof command.value === 'number' && Number.isFinite(command.value)) {
    return { action, value: number(command.value, state.duration), menuBarTrackToken: state.trackToken }
  }
  return null
}
function popoverBounds(tray, area, width = 328, height = 344) {
  return { width, height, x: Math.round(Math.max(area.x, Math.min(area.x + area.width - width, tray.x + tray.width / 2 - width / 2))),
    y: Math.round(Math.max(area.y, Math.min(area.y + area.height - height, tray.y + tray.height + 6))) }
}

function createMenuBarController({ electron, getMainWindow, getDB, showMain, removeLegacyTray, artworkLoader = loadArtwork }) {
  const { app, BrowserWindow, Tray, Menu, nativeImage, nativeTheme, screen, ipcMain } = electron
  let enabled = false, tray = null, window = null, state = sanitizeState(), artwork = null, artKey = '', disposed = false
  let coverIcon = null, templateIcon = null, artworkIcon = false, sequence = 0
  const html = path.join(__dirname, 'index.html')
  const mainSender = event => event.sender === getMainWindow()?.webContents && event.senderFrame === event.sender.mainFrame
  const popupSender = event => event.sender === window?.webContents && event.senderFrame === event.sender.mainFrame
  const snapshot = () => ({ ...state, sequence, artwork, artworkIcon, dark: nativeTheme.shouldUseDarkColors })
  const publish = () => { if (window && !window.isDestroyed() && window.isVisible()) window.webContents.send('menu-bar:state', snapshot()) }
  const dismiss = () => { if (window && !window.isDestroyed()) window.hide() }
  const updateIcon = () => { if (tray && templateIcon) tray.setImage(artworkIcon && coverIcon ? coverIcon : templateIcon) }
  function setArtworkIcon(value) {
    getDB().prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('mac_menu_bar_artwork_icon',?)").run(value ? '1' : '0')
    artworkIcon = !!value; updateIcon(); publish()
  }
  const covers = createArtworkLoader(artworkLoader, result => {
    artwork = result?.dataURL || null; coverIcon = null
    if (result?.icon) {
      coverIcon = nativeImage.createFromBuffer(result.icon, { scaleFactor: 2 })
      coverIcon.addRepresentation({ scaleFactor: 1, buffer: coverIcon.resize({ width: 18, height: 18 }).toPNG() })
      coverIcon.setTemplateImage(false)
    }
    updateIcon(); publish()
  })
  function refreshArtwork() {
    let file
    try { file = getDB().prepare('SELECT artwork_path FROM tracks WHERE id = ?').get(state.track?.id || '')?.artwork_path } catch {}
    covers.request(file)
  }
  function show() {
    if (!enabled || !tray || disposed) return
    if (window?.isVisible()) { dismiss(); return }
    // Retry missing/changed cache files when reopening, without polling disk.
    refreshArtwork()
    if (!window || window.isDestroyed()) {
      window = new BrowserWindow({ width: 328, height: 344, show: false, frame: false, resizable: false, minimizable: false, maximizable: false,
        fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, title: 'Moonflower Menu Bar', backgroundColor: nativeTheme.shouldUseDarkColors ? '#080d22' : '#faf9f7',
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true } })
      const created = window
      created.on('blur', dismiss)
      created.on('closed', () => { if (window === created) window = null })
      created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      created.webContents.on('will-navigate', event => event.preventDefault())
      created.webContents.on('before-input-event', (event, input) => { if (input.key === 'Escape') { event.preventDefault(); dismiss() } })
      created.once('ready-to-show', () => { if (enabled && !disposed && window === created) { created.show(); created.focus(); publish() } })
      created.loadFile(html)
    }
    const anchor = tray.getBounds()
    window.setBounds(popoverBounds(anchor, screen.getDisplayMatching(anchor).workArea))
    if (!window.webContents.isLoading()) { window.show(); window.focus(); publish() }
  }
  function setEnabled(value) {
    const next = !!value && process.platform === 'darwin' && !disposed
    if (next === enabled) return enabled
    if (next) {
      const icon = nativeImage.createFromPath(path.join(__dirname, 'musicTemplate.png'))
      if (icon.isEmpty()) throw Error('Menu-bar icon is unavailable')
      icon.setTemplateImage(true)
      templateIcon = icon
      artworkIcon = getDB().prepare("SELECT value FROM settings WHERE key = 'mac_menu_bar_artwork_icon'").get()?.value === '1'
      tray = new Tray(icon)
      removeLegacyTray()
      tray.setToolTip('Moonflower')
      tray.on('click', show)
      tray.on('right-click', () => tray?.popUpContextMenu(Menu.buildFromTemplate([
        { label: 'Album artwork icon', type: 'checkbox', checked: artworkIcon, click: item => {
          try {
            setArtworkIcon(item.checked)
          } catch (error) { console.error('Menu-bar icon preference:', error.message) }
        } },
        { type: 'separator' },
        { label: 'Open Moonflower', click: showMain }, { type: 'separator' }, { label: 'Quit Moonflower', click: () => app.quit() },
      ])))
    } else {
      // Disabling must not leave the playback owner hidden with no way back.
      if (!disposed && getMainWindow() && !getMainWindow().isVisible()) showMain()
      window?.destroy(); window = null; tray?.destroy(); tray = null
      covers.cancel(); artKey = ''; artwork = null; coverIcon = null
    }
    enabled = next
    getMainWindow()?.webContents.send('menu-bar:enabled', enabled)
    return enabled
  }
  function update(value) {
    if (!enabled) return
    state = sanitizeState(value)
    sequence++
    const key = `${state.trackToken}:${text(value?.track?.artworkRevision)}`
    if (key !== artKey) {
      artKey = key; refreshArtwork()
    }
    tray?.setToolTip(state.track ? `${state.track.title} — ${state.track.artist}` : 'Moonflower — Nothing playing')
    publish()
  }
  const handleState = (event, value) => { if (mainSender(event)) update(value) }
  ipcMain.on('menu-bar:publish', handleState)
  ipcMain.handle('menu-bar:getEnabled', event => mainSender(event) ? enabled : false)
  ipcMain.handle('menu-bar:setEnabled', (event, value) => {
    if (!mainSender(event) || typeof value !== 'boolean') throw Error('Invalid menu-bar preference request')
    const previous = enabled
    const result = setEnabled(value)
    try { getDB().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('mac_menu_bar', ?)").run(result ? '1' : '0') }
    catch (error) { setEnabled(previous); throw error }
    return result
  })
  ipcMain.handle('menu-bar:getState', event => popupSender(event) ? snapshot() : null)
  ipcMain.handle('menu-bar:command', (event, value) => {
    if (!popupSender(event) || !enabled) return false
    const command = validateCommand(value, state)
    if (!command) return false
    if (command.action === 'open') { dismiss(); showMain() }
    else if (command.action === 'dismiss') dismiss()
    else getMainWindow()?.webContents.send('remote:command', command)
    return true
  })
  nativeTheme.on('updated', publish)
  return {
    get enabled() { return enabled },
    setEnabled,
    setArtworkIcon,
    toggle: show,
    dispose() {
      disposed = true; setEnabled(false)
      nativeTheme.removeListener('updated', publish)
      ipcMain.removeListener('menu-bar:publish', handleState)
      for (const name of ['getEnabled', 'setEnabled', 'getState', 'command']) ipcMain.removeHandler(`menu-bar:${name}`)
    },
  }
}
module.exports = { createMenuBarController, sanitizeState, validateCommand, popoverBounds }
