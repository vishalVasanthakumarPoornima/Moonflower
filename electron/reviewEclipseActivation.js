const assert = require('node:assert/strict')
const {writeFileSync} = require('node:fs')
const path = require('node:path')
const {app, BrowserWindow, screen} = require('electron')

async function until(predicate, label, timeout = 45000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 80))
  }
  throw Error(label)
}

// Native App Switcher or another OS activation driver operates outside
// Seatbelt. This test observes the actual Electron and Cocoa window states.
module.exports = async ({root, runId, open, close}) => {
  const steps = []
  const state = phase => writeFileSync(path.join(root,'logs/eclipse-activation-stage.json'), JSON.stringify({
    runId, pid:process.pid, phase,
  }))
  let activated = 0
  const active = () => { activated++ }
  let resigned = 0
  const inactive = () => { resigned++ }
  app.on('did-become-active', active)
  app.on('did-resign-active', inactive)
  try {
    const displays = screen.getAllDisplays()
    app.focus({steal:true})
    for (const [index, display] of displays.entries()) {
      assert(await open(display))
      const eclipse = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/eclipse/index.html'))
      assert(eclipse)
      await until(() => eclipse.isFullScreen() && eclipse.isFocused(),'Initial native Eclipse fullscreen and focus')
      // isFullscreen flips before AppKit finishes sliding to the new Space.
      // Let the initial native animation finish before handing off focus.
      await new Promise(resolve=>setTimeout(resolve,1200))
      assert.equal(screen.getDisplayMatching(eclipse.getBounds()).id, display.id)
      const before = activated
      const beforeResignation = resigned
      state('switch-away-' + index)
      await until(() => resigned > beforeResignation && !eclipse.isFocused(),'system switch leaves Eclipse')
      await new Promise(resolve => setTimeout(resolve, 500))
      assert(!eclipse.isFocused(),'Eclipse must not steal focus from another app')
      state('switch-back-' + index)
      await until(() => activated > before && eclipse.isFocused() && eclipse.isFullScreen(),'system reactivation restores native Eclipse fullscreen',45000)
      await until(() => eclipse.webContents.executeJavaScript('!document.hidden && document.hasFocus()'),'focused Eclipse renderer visible after return')
      steps.push({display:index+1,focusRestored:true,stayedFullscreen:true,backgroundFocusStolen:false})
      await close()
    }
    state('complete')
    return {steps, activations:activated}
  } finally {
    await close()
    app.off('did-become-active', active)
    app.off('did-resign-active', inactive)
  }
}
