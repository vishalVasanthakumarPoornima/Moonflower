// Bounded probe: no Lokal app, DB, renderer, library scan, or replayed input.
const electron = require('electron')
const { app, globalShortcut, systemPreferences } = electron
const fs = require('node:fs'), path = require('node:path')
const root = path.resolve(__dirname, '../../sandbox')
if (process.env.LOKAL_ISOLATED !== '1') throw Error('Run via isolated launcher')
for (const [key, dir] of Object.entries({ appData:'app-data', userData:'probe-user-data', sessionData:'probe-session', logs:'logs', temp:'tmp', crashDumps:'crashes' })) {
  fs.mkdirSync(path.join(root, dir), { recursive:true }); app.setPath(key, path.join(root, dir))
}
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService')
const result = { runId:process.env.LOKAL_SMOKE_RUN_ID, identity:require('./media-key-identity.cjs').mediaKeyIdentity(electron), registrations:{}, nativeEvents:[] }
app.whenReady().then(() => {
  result.trustedWhenReady = systemPreferences.isTrustedAccessibilityClient(false)
  // A non-media control isolates the special Accessibility guard from the
  // normal shortcut service. Nothing emits this otherwise-unused chord.
  for (const key of ['CommandOrControl+Alt+Shift+F19', 'MediaPlayPause', 'MediaNextTrack', 'MediaPreviousTrack']) {
    result.registrations[key] = { register:globalShortcut.register(key, () => result.nativeEvents.push({ key, at:new Date().toISOString() })), isRegistered:globalShortcut.isRegistered(key) }
  }
  setTimeout(() => { globalShortcut.unregisterAll(); fs.writeFileSync(path.join(root,'logs/media-key-probe.json'), JSON.stringify(result,null,2)); app.quit() }, 1000)
})
