const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('lokalMenuBar', {
  getState: () => ipcRenderer.invoke('menu-bar:getState'),
  command: command => ipcRenderer.invoke('menu-bar:command', command),
  onState: callback => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('menu-bar:state', listener)
    return () => ipcRenderer.removeListener('menu-bar:state', listener)
  },
})
