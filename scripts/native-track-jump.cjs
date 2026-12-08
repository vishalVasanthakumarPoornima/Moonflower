const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(predicate, label) {
  for (let i = 0; i < 90; i++) {
    const result = await predicate()
    if (result) return result
    await delay(30)
  }
  throw Error(label)
}

module.exports = async ({win, root}) => {
  const web = win.webContents
  const run = source => web.executeJavaScript(source, true)
  const key = keyCode => {
    web.sendInputEvent({type:'keyDown', keyCode})
    web.sendInputEvent({type:'keyUp', keyCode})
  }
  const visible = index => run(`(() => {
    const row = document.querySelector('[data-jump-index="${index}"][aria-selected="true"]')
    if (!row) return false
    const box = row.getBoundingClientRect()
    return box.top >= 0 && box.bottom <= innerHeight
  })()`)
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  await run(`import('/scripts/phase3-renderer-test.mjs').then(m => { window.removeNativeJumpFixture = m.mountNativeJumpFixture() })`)
  try {
    await until(() => run("!!document.querySelector('[data-jump-index]')"), 'Native keyboard list mounted')
    for (const ch of 'feel itx') key(ch === ' ' ? 'Space' : ch)
    await until(() => run("document.querySelector('[data-track-jump-indicator]')?.textContent?.includes('No match')"), 'Typo indicator')
    key('Backspace')
    await until(() => visible(4200), 'Backspace selected and revealed the normalized exact match')
    key('F3')
    await until(() => visible(4830), 'F3 selected and revealed the next exact match')
    key('F3')
    await until(() => visible(1300), 'F3 selected and revealed the prefix match')
    key('F3')
    await until(() => visible(400), 'F3 selected and revealed the substring match')
    assert(await run("document.querySelectorAll('[data-jump-index]').length < 500"))
    await delay(120) // Let the selected row reach the compositor before capture.
    fs.writeFileSync(path.join(root,'logs/type-ahead-native.png'), (await web.capturePage()).toPNG())
    await until(() => run("!document.querySelector('[data-track-jump-indicator]')"), 'Typing buffer expires')
    return {fixtures:5000, keyboard:'Electron keyDown/keyUp', visibleRows:[4200,4830,1300,400], typoCorrection:true, boundedWindow:true}
  } finally {
    await run('window.removeNativeJumpFixture(); delete window.removeNativeJumpFixture')
  }
}
