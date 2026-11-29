import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
const { MEDIA_KEYS, installMediaKeyPolicy } = createRequire(import.meta.url)('./isolated-media-keys.cjs')
function harness(enabled, ok = true) {
  const app = new EventEmitter(), native = new Map(), events = [], switches = []
  app.commandLine = { appendSwitch: (...args) => switches.push(args) }
  const globalShortcut = { register: (key, cb) => { if (ok) native.set(key, cb); return ok }, unregister: key => native.delete(key), unregisterAll: () => native.clear() }
  const policy = installMediaKeyPolicy({ app, globalShortcut, enabled, record: e => events.push(e) })
  return { app, native, events, switches, globalShortcut, policy }
}
test('ordinary isolation blocks both registration APIs even if Settings requests keys', () => {
  const h = harness(false)
  for (const key of MEDIA_KEYS) assert.equal(h.globalShortcut.register(key, () => {}), false)
  h.globalShortcut.registerAll(MEDIA_KEYS, () => {})
  assert.equal(h.native.size, 0)
  assert.throws(() => h.policy.replay(MEDIA_KEYS[0]), /not registered/)
})
test('opt-in allows only three media keys, logs native/replayed inputs distinctly, and releases on quit', () => {
  const h = harness(true); let calls = 0
  assert.equal(h.globalShortcut.register('Command+Q', () => {}), false)
  h.globalShortcut.registerAll(MEDIA_KEYS, () => calls++)
  assert.equal(h.native.size, 3)
  h.native.get(MEDIA_KEYS[0])(); h.policy.replay(MEDIA_KEYS[1])
  assert.equal(calls, 2)
  assert.deepEqual(h.events.filter(e => e.type === 'command').map(e => e.origin), ['native-shortcut', 'integration-replay'])
  assert.match(h.switches[0][1], /HardwareMediaKeyHandling/)
  h.app.emit('will-quit'); assert.equal(h.native.size, 0)
})
test('registration failure is visible and cannot be reported as successful replay', () => {
  const h = harness(true, false); let calls = 0
  assert.equal(h.globalShortcut.register(MEDIA_KEYS[0], () => calls++), false)
  assert.equal(h.policy.status().registrations[MEDIA_KEYS[0]], false)
  assert.throws(() => h.policy.replay(MEDIA_KEYS[0]), /not registered/)
  h.policy.replayUnregisteredForTest(MEDIA_KEYS[0]); assert.equal(calls, 1)
  assert.equal(h.events.at(-1).origin, 'integration-replay-without-native-registration')
})
