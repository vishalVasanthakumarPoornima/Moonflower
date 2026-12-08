const {contextBridge, ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('ambient', {
  options: fn => { ipcRenderer.on('ambient:options', (_, data) => fn(data)) },
  frame: fn => { ipcRenderer.on('ambient:frame', (_, data) => fn(data)) },
})
