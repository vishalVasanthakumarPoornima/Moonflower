'use strict'

const path = require('node:path')
const {createStore} = require('./store.cjs')

function register(ipcMain, app, getMain) {
  const store = createStore({root: path.join(app.getPath('userData'), 'visual-packs')})
  const allowed = event => event.sender === getMain()?.webContents && event.senderFrame === event.sender.mainFrame
  function handle(action, fn) {
    ipcMain.handle('visualPacks:' + action, async (event, ...args) => {
      if (!allowed(event)) return null
      try { return {ok: true, value: await fn(event, ...args)} } catch (error) {
        return {ok: false, error: error.name === 'AbortError' ? 'Download canceled.' :
          error.name === 'TimeoutError' ? 'The download timed out. Try again when connected.' :
            error instanceof TypeError ? 'The visual pack service is unreachable.' : error.message}
      }
    })
  }
  for (const action of ['list', 'refresh', 'remove', 'cancel']) handle(action, (_event, ...args) => store[action](...args))
  handle('install', (event, id) => store.install(id, (received, total) => {
    if (!event.sender.isDestroyed()) event.sender.send('visualPacks:progress', {id, received, total})
  }))
  app.on('before-quit', store.dispose)
  return store
}
module.exports = {register}
