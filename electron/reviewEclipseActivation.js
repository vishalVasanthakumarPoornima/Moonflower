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

// Automation uses real Cocoa application activation and live BrowserWindows.
// The Dock cases dispatch Electron's activate event without clicking the Dock.
module.exports.automated = async ({root, main, open, close}) => {
  const windows = suffix => BrowserWindow.getAllWindows().filter(window => {
    return !window.isDestroyed() && !window.webContents.isDestroyed() && window.webContents.getURL().endsWith(suffix)
  })
  const steps = []
  const openFromMain = async display => {
    // The Start Eclipse action normally comes from the focused player. After
    // a Space transition, re-establish that starting state on each display.
    main.show()
    app.focus({steal:true})
    main.focus()
    await until(() => main.isFocused(), 'main player focused before entry', 5000)
    assert(await open(display))
    return untilWindow('/eclipse/index.html')
  }
  for (const display of screen.getAllDisplays()) {
    const scene = await openFromMain(display)
    await until(() => scene.isFullScreen(), 'native Eclipse fullscreen entry', 10000)
    if (!scene.isFocused()) scene.focus()
    await until(() => scene.isFocused(), 'native Eclipse focus before switching away', 5000)
    await new Promise(resolve => setTimeout(resolve, 850))
    const resigned = new Promise(resolve => app.once('did-resign-active', resolve))
    app.hide()
    await until(() => !scene.isFocused(), 'native Eclipse relinquishes focus', 5000)
    await Promise.race([resigned, new Promise((_,reject) => setTimeout(() => reject(Error('No Cocoa resignation')), 5000))])
    let activated = false
    const mark = () => { activated = true }
    app.once('did-become-active', mark)
    try {
      app.show()
      app.focus({steal:true})
      await until(() => activated && scene.isFocused() && scene.isFullScreen(), 'native Eclipse reactivation', 10000)
      assert.equal(screen.getDisplayMatching(scene.getBounds()).id, display.id)
    } finally {
      app.off('did-become-active', mark)
    }
    await close()
    assert(scene.isDestroyed())
    steps.push({display:String(display.id),nativeReactivation:true,fullscreenClosed:true})
  }
  for (let i=0; i<3; i++) {
    const scene=await openFromMain(screen.getPrimaryDisplay())
    await until(() => scene.isFullScreen(), 'repeated fullscreen entry', 10000)
    await close()
    assert(scene.isDestroyed())
  }
  const nativeExit=await openFromMain(screen.getPrimaryDisplay())
  const eclipseState=()=>main.webContents.executeJavaScript('window.electron.eclipseState()')
  await until(eclipseState,'paused Eclipse is active after native entry',10000)
  nativeExit.setFullScreen(false)
  await until(()=>nativeExit.isDestroyed(),'native fullscreen exit closes Eclipse',10000)
  assert.equal(await eclipseState(),false)
  main.minimize()
  await until(() => main.isMinimized(), 'main window minimized', 5000)
  app.emit('activate')
  await until(() => !main.isMinimized() && main.isVisible(), 'Dock activation restores main window', 5000)
  const mainURL=main.webContents.getURL()
  main.destroy()
  app.emit('activate')
  await until(() => BrowserWindow.getAllWindows().some(window => window.webContents.getURL()===mainURL),
    'Dock activation recreates destroyed main window', 10000)
  const reopened=BrowserWindow.getAllWindows().filter(window => window.webContents.getURL()===mainURL)
  assert.equal(reopened.length,1)
  app.once('will-quit',()=>{
    app.emit('activate')
    assert.equal(BrowserWindow.getAllWindows().length,0)
    writeFileSync(path.join(root,'logs/eclipse-lifecycle-quit.json'),JSON.stringify({activationDuringQuit:true,windowsRecreated:0}))
  })
  return {steps,additionalFullscreenCycles:3,nativeExitClearedActivation:true,dockEventRestoredMain:true,dockEventRecreatedMain:true}

  async function untilWindow(suffix){
    await until(()=>windows(suffix).length===1,'expected one Eclipse window',10000)
    return windows(suffix)[0]
  }
}
