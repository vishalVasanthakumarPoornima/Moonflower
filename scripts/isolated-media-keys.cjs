// Development-only policy. Never exposes a command-injection API to renderers.
const MEDIA_KEYS = ['MediaPlayPause', 'MediaNextTrack', 'MediaPreviousTrack']
function installMediaKeyPolicy({ app, globalShortcut, enabled, record = () => {} }) {
  const register = globalShortcut.register.bind(globalShortcut)
  const unregister = globalShortcut.unregister.bind(globalShortcut)
  const callbacks = new Map(), attempted = new Map(), registrations = {}
  // Use exactly one native receiver in the opt-in run: Lokal's existing
  // preferred global shortcuts. Chromium must not also dispatch the key.
  app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService')
  globalShortcut.register = (key, callback) => {
    if (!enabled || !MEDIA_KEYS.includes(key)) return false
    const receive = origin => { record({ type: 'command', key, origin }); callback() }
    attempted.set(key, receive)
    let ok = false
    try { ok = register(key, () => receive('native-shortcut')) } catch (error) { record({ type: 'registration-error', key, error: error.message }) }
    registrations[key] = ok
    if (ok) callbacks.set(key, receive)
    record({ type: 'registration', key, ok })
    return ok
  }
  // Block the alternate bulk API too, including toggles made in Settings.
  globalShortcut.registerAll = (keys, callback) => { for (const key of keys) globalShortcut.register(key, callback) }
  globalShortcut.unregister = key => { callbacks.delete(key); attempted.delete(key); registrations[key] = false; unregister(key) }
  app.on('will-quit', () => { callbacks.clear(); attempted.clear(); globalShortcut.unregisterAll() })
  return {
    status: () => ({ enabled, registrations: { ...registrations } }),
    // Only the main-process integration harness may exercise registered callbacks.
    replay(key) { if (!callbacks.has(key)) throw Error(`Media shortcut not registered: ${key}`); callbacks.get(key)('integration-replay') },
    replayUnregisteredForTest(key) {
      if (!attempted.has(key)) throw Error(`No media callback attempted: ${key}`)
      attempted.get(key)('integration-replay-without-native-registration')
    },
  }
}
module.exports = { MEDIA_KEYS, installMediaKeyPolicy }
