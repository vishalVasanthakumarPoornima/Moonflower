const test = require('node:test')
const assert = require('node:assert/strict')
const {EventEmitter} = require('node:events')
const {registerShutdown} = require('../electron/shutdown.cjs')

function application() {
  const app = new EventEmitter()
  app.attempts = 0
  app.exits = 0
  app.quit = () => {
    app.attempts++
    let canceled = false
    app.emit('before-quit', {preventDefault() { canceled = true }})
    if (!canceled) app.exits++
  }
  return app
}

test('idle Command+Q proceeds during the original native quit request', () => {
  const app = application()
  registerShutdown(app, () => [() => undefined], assert.fail)
  app.quit()
  assert.equal(app.attempts, 1)
  assert.equal(app.exits, 1)
})

test('a single quit drains asynchronous fullscreen and remote cleanup before one continuation', async () => {
  const app = application()
  const errors = []
  let leaveFullscreen
  const fullscreen = new Promise(resolve => { leaveFullscreen = resolve })
  let started = 0
  registerShutdown(app, () => [() => { started++; return fullscreen }, () => Promise.reject(Error('remote failed'))], error => errors.push(error.message))
  app.quit()
  app.quit()
  assert.equal(app.exits, 0, 'a second native request cannot skip an in-progress teardown')
  assert.equal(started, 1)
  leaveFullscreen()
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.equal(app.attempts, 3)
  assert.equal(app.exits, 1)
  assert.deepEqual(errors, ['remote failed'])
})
