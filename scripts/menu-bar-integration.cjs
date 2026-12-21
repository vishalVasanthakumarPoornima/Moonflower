// Real BrowserWindow/preload/IPC/DOM exercise; native menu-bar clicks and
// hardware media keys remain manual checks. Only the isolated harness calls it.
const fs = require('node:fs')
const path = require('node:path')
const { BrowserWindow, nativeTheme } = require('electron')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const check = (value, label) => { if (!value) throw Error(label) }
async function until(fn, label) {
  const end = Date.now() + 10000
  while (Date.now() < end) { if (await fn()) return; await sleep(35) }
  throw Error(`Menu-bar timeout: ${label}`)
}
module.exports = async ({ main, root, controller }) => {
  const mainJS = code => main.webContents.executeJavaScript(`import('/src/store/player.js').then(async ({usePlayerStore: store}) => { ${code} })`, true)
  const savedTheme = nativeTheme.themeSource
  try {
    await main.webContents.executeJavaScript('window.electron.setMenuBarEnabled(false)', true)
    // Use the scanner's real thumbnail format; PNG-only fixtures missed WebP.
    const artPath = path.join(root, 'data/artwork/phase2-test-cover.webp')
    await require('sharp')({ create: { width: 150, height: 100, channels: 3, background: '#ee8055' } }).webp().toFile(artPath)
    require('../electron/ipc/db').getDB().prepare("UPDATE tracks SET artwork_path = ? WHERE file_path LIKE '%/Tone A.wav'").run(artPath)
    await mainJS(`
      const rows = await window.electron.getTracks({ limit: 100 });
      const tracks = Array.isArray(rows) ? rows : rows.items;
      const a = tracks.find(t => t.file_path.endsWith('/Tone A.wav'));
      const b = tracks.find(t => t.file_path.endsWith('/Tone B.wav'));
      store.getState().setCrossfadeOptions({ mode: 'off', beforeEnd: 0, gapless: false });
      store.getState().setVolume(0); store.getState().playQueue([a, b, a]);
    `)
    // Exercise the actual settings toggle rather than a test-only preference.
    await main.webContents.executeJavaScript(`document.querySelector('button[title="Settings"]')?.click()`, true)
    const hasButton = await main.webContents.executeJavaScript(`!![...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Settings')`)
    if (hasButton) await main.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Settings').click()`, true)
    await until(() => main.webContents.executeJavaScript(`!![...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'About')`), 'settings categories')
    await main.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'About').click()`, true)
    await until(() => main.webContents.executeJavaScript(`!!document.querySelector('[aria-label="Menu-bar controller"]')`), 'settings toggle')
    await main.webContents.executeJavaScript(`document.querySelector('[aria-label="Menu-bar controller"]').click()`, true)
    await until(() => controller.enabled, 'enabled by Settings')
    check(require('../electron/ipc/db').getDB().prepare("SELECT value FROM settings WHERE key = 'mac_menu_bar'").get()?.value === '1', 'Preference persisted')
    controller.toggle()
    let popup
    await until(() => {
      popup = BrowserWindow.getAllWindows().find(w => w !== main && w.webContents.getURL().endsWith('/menuBar/index.html'))
      return popup && !popup.webContents.isLoading()
    }, 'popover ready')
    const js = code => popup.webContents.executeJavaScript(code, true)
    const snapshot = () => js('window.lokalMenuBar.getState()')
    const click = id => js(`document.getElementById(${JSON.stringify(id)}).click()`)
    await until(async () => (await snapshot()).track?.title === 'Tone A', 'song information')
    await until(() => js(`document.getElementById('artwork').naturalWidth > 0`), 'artwork loaded')
    const firstArtwork = (await snapshot()).artwork
    check(firstArtwork.startsWith('data:image/png;'), 'WebP decoded to PNG')
    controller.setArtworkIcon(true)
    check((await snapshot()).artworkIcon, 'Artwork icon enabled')
    check(require('../electron/ipc/db').getDB().prepare("SELECT value FROM settings WHERE key = 'mac_menu_bar_artwork_icon'").get()?.value === '1', 'Artwork icon preference saved')
    // An in-place cache replacement keeps its pathname; the existing update
    // notification must invalidate it without switching recordings.
    await require('sharp')({ create: { width: 150, height: 100, channels: 3, background: '#467fcc' } }).webp().toFile(artPath)
    await main.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('lokal:track-updated', {detail:{ids:[${JSON.stringify((await snapshot()).track.id)}]}}))`)
    await until(async () => { const art = (await snapshot()).artwork; return art && art !== firstArtwork }, 'Same-path cover refreshed')
    check(await js(`!window.electron && typeof require === 'undefined'`), 'Popover must have only its restricted bridge')
    check(await js(`document.body.scrollHeight <= innerHeight`), 'Controller fits its window')
    await until(() => js(`document.getElementById('play-icon').hasAttribute('hidden') && !document.getElementById('pause-icon').hasAttribute('hidden')`), 'Playing shows Pause icon')
    await click('play')
    await until(() => mainJS('return !store.getState().isPlaying'), 'pause from popover')
    await until(() => js(`!document.getElementById('play-icon').hasAttribute('hidden') && document.getElementById('pause-icon').hasAttribute('hidden')`), 'Paused shows Play icon')
    // Test volume while paused, then return to silent test playback.
    await js(`const volume = document.getElementById('volume'); volume.value = '0.37'; volume.dispatchEvent(new Event('input', { bubbles: true }))`)
    await until(() => mainJS('return store.getState().volume === 0.37'), 'application volume')
    await click('mute'); await until(() => mainJS('return store.getState().volume === 0'), 'mute')
    await click('mute'); await until(() => mainJS('return store.getState().volume === 0.37'), 'unmute restores application volume')
    await mainJS('store.getState().setVolume(0)')
    await click('play'); await until(() => mainJS('return store.getState().isPlaying'), 'resume from popover')
    await until(async () => (await snapshot()).advancing, 'presentation clock advancing')
    const smooth = await js(`new Promise(resolve => { const values=[]; const collect=()=>{values.push(Number(document.getElementById('seek').value)); if(values.length<10)requestAnimationFrame(collect);else resolve(values)};requestAnimationFrame(collect) })`)
    check(new Set(smooth).size > 4, 'Smooth local progress between IPC reports')
    await js(`document.getElementById('seek').dispatchEvent(new PointerEvent('pointerdown')); document.getElementById('seek').dispatchEvent(new PointerEvent('pointerup'))`)
    await mainJS('store.getState().setProgressWithAudioUpdate(2)')
    await until(() => js(`Number(document.getElementById('seek').value) >= 2`), 'Unchanged thumb click releases progress updates')
    await js(`const seek = document.getElementById('seek'); seek.value = '4'; seek.dispatchEvent(new Event('input', { bubbles: true })); seek.dispatchEvent(new Event('change', { bubbles: true }))`)
    await until(() => mainJS('return store.getState().progress >= 4 && store.getState().progress < 6'), 'seek synchronized')
    check(await js(`Number(document.getElementById('seek').value) >= 4`), 'Seek thumb keeps optimistic target')
    const oldToken = (await snapshot()).trackToken
    await click('next')
    await until(async () => (await snapshot()).track?.title === 'Tone B', 'Next metadata')
    check(!(await snapshot()).artwork, 'Previous artwork removed')
    check(await js(`window.lokalMenuBar.command({action:'seek',value:8,trackToken:${JSON.stringify(oldToken)}})`) === false, 'Stale seek rejected')
    // Also exercise the final renderer guard after IPC accepts a seek but the
    // owning player has already changed occurrence.
    main.webContents.send('remote:command', { action: 'seek', value: 8, menuBarTrackToken: oldToken })
    await sleep(80)
    check(await mainJS('return store.getState().progress < 3'), 'Renderer rejects stale queued seek')
    await click('prev')
    await until(async () => (await snapshot()).track?.title === 'Tone A', 'Previous metadata')
    await mainJS('store.getState().next()')
    await until(async () => (await snapshot()).track?.title === 'Tone B', 'main-to-popover sync')
    await click('dismiss'); check(!popup.isVisible(), 'Dismiss hides popup')
    controller.toggle(); await until(() => popup.isVisible(), 'reopens same window')
    check(BrowserWindow.getAllWindows().filter(w => w.webContents.getURL().endsWith('/menuBar/index.html')).length === 1, 'One controller window')
    main.webContents.send('remote:command', { action: 'prev' })
    await until(async () => (await snapshot()).track?.title === 'Tone A', 'media-command IPC synchronizes metadata')
    main.close(); check(!main.isDestroyed() && !main.isVisible(), 'Close hides playback owner while controller is enabled')
    await click('open'); await until(() => main.isVisible() && !popup.isVisible(), 'Open Lokal')
    controller.toggle(); await until(() => popup.isVisible(), 'reopen after main focus')
    nativeTheme.themeSource = 'dark'; await sleep(150)
    fs.writeFileSync(path.join(root, 'logs/phase2-menubar-dark.png'), (await popup.webContents.capturePage()).toPNG())
    check(await js(`document.documentElement.classList.contains('dark')`), 'Dark appearance')
    nativeTheme.themeSource = 'light'; await sleep(150)
    check(await js(`!document.documentElement.classList.contains('dark')`), 'Light appearance')
    fs.writeFileSync(path.join(root, 'logs/phase2-menubar-light.png'), (await popup.webContents.capturePage()).toPNG())
    await mainJS('store.getState().setIsPlaying(false); store.setState({currentTrack:null,progress:0,duration:0})')
    await until(async () => (await snapshot()).track === null, 'empty player')
    await until(() => js(`document.getElementById('play').disabled && document.getElementById('seek').disabled && document.getElementById('title').textContent === 'Nothing playing'`), 'empty controls rendered')
    await mainJS(`const list = store.getState().queue; store.getState().playQueue(list)`)
    await until(() => mainJS('return store.getState().isPlaying'), 'play before disabling')
    await main.webContents.executeJavaScript('window.electron.setMenuBarEnabled(false)', true)
    check(!controller.enabled && popup.isDestroyed(), 'Disabling removes controller')
    check(await mainJS('return store.getState().isPlaying'), 'Disabling preserves playback')
    await mainJS('store.getState().setIsPlaying(false)')
    return { settingsToggle: true, preferencePersisted: true, transport: true, transportIcons: true, seek: true, smoothProgress: true, webpArtwork: true, samePathArtworkRefresh: true, artworkTrayIcon: true, unchangedSeekClick: true, staleSeekRejected: true, mediaCommandIPC: true, applicationVolumeAndMute: true, metadataAndArtwork: true, mainWindowSync: true, closeAndReopen: true, emptyState: true, disablePreservesPlayback: true, lightAndDark: true, restrictedPreload: true }
  } finally {
    nativeTheme.themeSource = savedTheme
    controller.setArtworkIcon(false)
    await main.webContents.executeJavaScript('window.electron.setMenuBarEnabled(false)', true).catch(() => {})
  }
}
