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
  await run(`import('/scripts/phase3-renderer-test.mjs').then(m => { window.nativeJumpFixture = m.mountNativeJumpFixture(${JSON.stringify(path.join(root,'music','Tone A.wav'))}); window.nativeJumpFixture.render('library') })`)
  const state = () => run('window.nativeJumpFixture.state()')
  const type = title => { for (const ch of title) key(ch === ' ' ? 'Space' : ch) }
  try {
    await until(() => run("!!document.querySelector('[data-jump-index]')"), 'Native keyboard list mounted')
    const before = (await state()).generation
    type('feel itx')
    await until(() => run("document.querySelector('[data-track-jump-indicator]')?.textContent?.includes('No match')"), 'Typo indicator')
    key('Enter')
    assert.equal((await state()).generation, before, 'no match must leave playback alone')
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
    assert.equal((await state()).generation, before, 'typing and cycling alone must leave playback alone')
    key('Enter')
    const library = await until(async()=>{const s=await state(); return s.context==='library'&&s.index===400&&s.playing&&s}, 'Enter plays the still-highlighted library match after the typing buffer expires')
    assert.equal(library.queueLength,5000)
    assert.deepEqual(library.order,['I Feel It Coming','Feel It Again','Féel—It','Feel It'])
    await until(async()=>(await state()).audio,'real fixture audio started from Enter')

    for (const context of ['library-folder','playlist']) {
      await run(`window.nativeJumpFixture.render(${JSON.stringify(context)},${context==='playlist'})`)
      await until(()=>run("!!document.querySelector('[data-track-jump-primary]')"),'scoped list mounted')
      type('feel it')
      await until(()=>visible(4200),'scoped exact match')
      const index = context==='playlist'?4830:4200
      if(context==='playlist'){key('F3');await until(()=>visible(index),'duplicate playlist occurrence')}
      const generation=(await state()).generation
      for (const element of ['input','button','dialog','menu']) {
        await run(`(() => { const name=${JSON.stringify(element)}; const el=document.createElement(['menu','dialog'].includes(name)?'div':name); if (['menu','dialog'].includes(name)) {el.setAttribute('role',name);el.setAttribute('aria-modal','true');el.tabIndex=0} el.dataset.nativeProtected='';document.body.append(el);el.focus() })()`)
        key('Enter')
        assert.equal((await state()).generation,generation,`${element} retains Enter`)
        await run("document.querySelector('[data-native-protected]').remove();document.querySelector('[data-track-jump-primary]').focus({preventScroll:true})")
      }
      key('Enter')
      const played=await until(async()=>{const s=await state();return s.context===context&&s.index===index&&s.playing&&s},`Enter plays the highlighted track in ${context}`)
      assert.equal(played.queueLength,5000)
      assert.equal(played.repeat,'all')
      if(context==='playlist'){
        assert.equal(played.shuffle,true)
        assert.equal(played.occurrence,4831)
        assert.equal(played.shuffleEntry,4831)
      }
    }
    return {fixtures:5000, keyboard:'Electron keyDown/keyUp', visibleRows:[4200,4830,1300,400], typoCorrection:true, boundedWindow:true,
      enterPlayback:['library','library-folder','playlist'], protectedEnter:true, exactDuplicateOccurrence:true, realAudio:true}
  } finally {
    await run('window.nativeJumpFixture.remove(); delete window.nativeJumpFixture')
  }
}
