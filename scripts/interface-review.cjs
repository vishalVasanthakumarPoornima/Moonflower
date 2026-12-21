// Actual Electron screenshots and geometry checks; fixture-only launcher required.
const fs = require('node:fs')
const path = require('node:path')
module.exports = async ({win, root, mode}) => {
  const before = mode === 'interface-before'
  const folder = path.join(root, 'logs', before ? 'interface-before' : 'interface-after')
  fs.mkdirSync(folder, {recursive: true})
  const run = code => win.webContents.executeJavaScript(code, true)
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  const results = []
  const haptics=require('../electron/native/moonflower-haptics.node')
  const nativeBefore=haptics.status()
  if(typeof nativeBefore.detected!=='boolean'||typeof nativeBefore.enabled!=='boolean')throw Error('Native haptic status contract')
  haptics.enable(false)
  if(haptics.pulse()!==false||haptics.status().enabled)throw Error('Native haptics disable failed')
  haptics.enable(nativeBefore.enabled)
  results.push({nativeHaptics:{loaded:true,disabledPulseSafe:true,detected:nativeBefore.detected,physicalOutputVerified:false}})

  const panels = visible => run(`import('/src/store/player.js').then(({usePlayerStore:s})=>s.setState({showRightSidebar:${visible}}))`)
  const resize = async (width,height) => {
    win.setMinimumSize(width,height)
    win.setBounds({x:20,y:20,width,height})
    await sleep(350)
  }
  const navigate = async view => {
    await run(`(()=>{const nodes=[...document.querySelectorAll('${before?'.orbit-nav a':'[data-main-navigation] [data-nav-label]'}')];const b=nodes.find(b=>(b.dataset.navLabel||b.textContent.trim())===${JSON.stringify(view)});if(!b)throw Error('Navigation missing: '+${JSON.stringify(view)});b.click()})()`)
    await sleep(800)
    await run(`[...document.querySelectorAll('.scan-activity button')].find(b=>b.textContent.trim()==='Dismiss')?.click()`)
    await sleep(100)
  }
  const capture = async name => fs.writeFileSync(path.join(folder,name+'.png'), (await win.webContents.capturePage()).toPNG())
  const inventory = section => run(`[...document.querySelectorAll('main button,main input,main select,main summary,main a[href],main [role="switch"],main [role="slider"]')]
    .filter(control=>control.getClientRects().length)
    .map(control=>({
      section:${JSON.stringify(section)},
      kind:control.getAttribute('role')||control.type||control.localName,
      name:(control.getAttribute('aria-label')||control.title||control.labels?.[0]?.textContent||control.textContent||control.placeholder||'').trim(),
      disabled:!!control.disabled||control.getAttribute('aria-disabled')==='true',
    }))`)
  const geometry = async (view,inspector=false) => {
    const value = await run(`(()=>{const main=document.querySelector('main'),sidebar=document.querySelector('[data-moon-collection]');return {
      view:${JSON.stringify(view)},inspector:${inspector},width:innerWidth,height:innerHeight,mainWidth:main.clientWidth,sidebarWidth:sidebar.clientWidth,
      overflow:main.scrollWidth>main.clientWidth+2,
      clipped:[...main.querySelectorAll('button,select,input')].filter(el=>{const r=el.getBoundingClientRect(),m=main.getBoundingClientRect();return r.width&&r.height&&r.top>=m.top&&r.bottom<m.bottom&&r.right>m.right+3}).slice(0,6).map(el=>el.getAttribute('aria-label')||el.textContent.slice(0,40))}})()`)
    results.push(value)
    if(!before&&(value.overflow||value.clipped.length))throw Error('Page overflow: '+JSON.stringify(value))
  }
  await sleep(1500)
  if(!before){
    results.push({regressions:await run(`import('/scripts/interface-regression-renderer.mjs').then(m=>m.run(${JSON.stringify({music:path.join(root,'music'),restart:mode==='interface-restart'})}))`)})
    if(require('electron').BrowserWindow.getAllWindows().some(w=>w.webContents.getURL().includes('/eclipse/index.html')))throw Error('Editing Eclipse opened a native window')
  }
  await panels(false)
  for(const [width,height] of [[1280,800],[960,640],[1600,1000]]) {
    await resize(width,height)
    for(const view of before?['Tonight','Library','Settings']:['Tonight','Library','Eclipse','Settings']) {
      await navigate(view)
      await capture(`${view.toLowerCase()}-${width}`)
      await geometry(view)
    }
  }
  if(!before){
    await panels(true)
    await resize(960,640)
    for(const view of ['Tonight','Library','Eclipse','Settings']){
      await navigate(view);await capture(`${view.toLowerCase()}-inspector-960`);await geometry(view,true)
    }
    // Exercise all general categories at the narrowest remaining page width.
    const controls = []
    for(const category of ['Playback','Library','Addons','Appearance','Integrations','Touch & privacy','Storage & data','About']){
      await run(`[...document.querySelectorAll('.moon-settings-categories button')].find(b=>b.textContent.trim()===${JSON.stringify(category)}).click()`)
      await sleep(200)
      await geometry('Settings / '+category,true)
      controls.push(...await inventory(category))
    }
    await navigate('Eclipse')
    controls.push(...await inventory('Eclipse'))
    fs.writeFileSync(path.join(folder,`controls-${mode}.json`),JSON.stringify(controls,null,2))
    const unlabeled = controls.filter(control => !control.name)
    if (unlabeled.length) throw Error('Rendered controls without a name: '+JSON.stringify(unlabeled))
    await panels(false);await resize(1280,800)
    const nativeClick=async selector=>{
      let point
      for(let attempt=0;attempt<60&&!point;attempt++){
        point=await run(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el||el.disabled)return null;el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect(),x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);return el.contains(document.elementFromPoint(x,y))?{x,y}:null})()`)
        if(!point)await sleep(50)
      }
      if(!point)throw Error('Native click target unavailable: '+selector)
      win.webContents.sendInputEvent({type:'mouseDown',...point,button:'left',clickCount:1})
      win.webContents.sendInputEvent({type:'mouseUp',...point,button:'left',clickCount:1})
      await sleep(300)
    }
    await nativeClick('[data-main-navigation] [data-nav-label="Settings"]')
    await nativeClick('input[placeholder="Search settings"]')
    for(const keyCode of 'haptic')win.webContents.sendInputEvent({type:'char',keyCode})
    await sleep(300)
    if(!await run(`document.querySelector('input[placeholder="Search settings"]').value==='haptic'&&!!document.querySelector('[aria-label="Haptic Feedback"]')`))throw Error('Native settings search interaction')
    const feedback = '[aria-label="Haptic Feedback"]'
    const initialFeedback = await run('window.electron.hapticsStatus()')
    if (!initialFeedback.available) throw Error('Packaged native feedback bridge unavailable')
    if (mode==='interface-restart' && !initialFeedback.preference) throw Error('Haptic opt-in did not survive process restart')
    await nativeClick(feedback)
    const changedFeedback = await run('window.electron.hapticsStatus()')
    if (changedFeedback.preference === initialFeedback.preference ||
        await run(`document.querySelector('${feedback}').checked`) !== changedFeedback.preference) {
      throw Error('Native Haptic Feedback click did not update the saved preference and checkbox')
    }
    await nativeClick(feedback)
    if ((await run('window.electron.hapticsStatus()')).preference !== initialFeedback.preference) {
      throw Error('Second Haptic Feedback click did not restore the preference')
    }
    const retainOptIn = mode === 'interface'
    if (initialFeedback.preference !== retainOptIn) await nativeClick(feedback)
    if ((await run('window.electron.hapticsStatus()')).preference !== retainOptIn) throw Error('Haptic restart fixture was not saved')
    results.push({nativeHapticToggle:true, restartOptIn:mode==='interface-restart', hardwareDetected:changedFeedback.detected})
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'A',modifiers:['meta']})
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'Backspace'})
    results.push({nativeMouseNavigation:true,nativeKeyboardSettingsSearch:true})
    await navigate('Library')
    await run(`import('/src/panelWidths.jsx').then(m=>m.usePanelWidths.getState().set({freeform:true,left:232}))`);await sleep(200)
    const edge=await run(`(()=>{const r=document.querySelector('[aria-label="Resize the sidebar"]').getBoundingClientRect();return {x:Math.round(r.x+2),y:Math.round(r.y+20)}})()`)
    win.webContents.sendInputEvent({type:'mouseDown',...edge,button:'left',clickCount:1})
    win.webContents.sendInputEvent({type:'mouseMove',x:edge.x+40,y:edge.y,button:'left'})
    win.webContents.sendInputEvent({type:'mouseUp',x:edge.x+40,y:edge.y,button:'left',clickCount:1})
    await sleep(200)
    const width=await run(`document.querySelector('[data-main-navigation]').getBoundingClientRect().width`)
    if(width<265)throw Error('Native sidebar resize failed: '+width)
    results.push({nativeResizeWidth:width})
    await run(`import('/src/panelWidths.jsx').then(m=>m.usePanelWidths.getState().set({freeform:false}))`)
    await run(`document.querySelector('[aria-label="Collapse sidebar"]').click()`);await sleep(300);await capture('sidebar-collapsed')
    await run(`document.querySelector('[aria-label="Expand sidebar"]').click()`)
    await navigate('Settings')
    await run(`[...document.querySelectorAll('.moon-settings-categories button')].find(b=>b.textContent.trim()==='Touch & privacy').click()`);await sleep(300);await capture('privacy-collapsed')
    await run(`[...document.querySelectorAll('.moon-settings-categories button')].find(b=>b.textContent.trim()==='Appearance').click()`);await sleep(200)
    await run(`document.querySelector('[data-appearance="light"]').click()`);await sleep(600);await capture('appearance-light')
    await run(`document.querySelector('[data-appearance="dark"]').click()`)
  }
  if(!before){
    await navigate('Eclipse')
    const find=()=>require('electron').BrowserWindow.getAllWindows().find(w=>w!==win&&w.webContents.getURL().includes('/eclipse/index.html'))
    const until=async(fn,label)=>{for(let i=0;i<160;i++){if(await fn())return;await sleep(50)}throw Error(label)}
    const desktopToggle = '[aria-label="Use as desktop background"]'
    const startButton = '.eclipse-preferences [data-eclipse-entry]'
    await run(`if (document.querySelector('${desktopToggle}').checked) document.querySelector('${desktopToggle}').click()`)
    await run(`document.querySelector('${startButton}').click()`)
    await until(()=>find()?.isFullScreen(),'explicit Eclipse start opens fullscreen')
    const previousPreset = await run(`document.querySelector('[aria-label="Eclipse preset"]').value`)
    const nextPreset = previousPreset === 'fusion' ? 'orbit' : 'fusion'
    await find().webContents.executeJavaScript(`const presetSelect=document.getElementById('preset');presetSelect.value=${JSON.stringify(nextPreset)};presetSelect.dispatchEvent(new Event('change'))`)
    await until(()=>run(`document.querySelector('[aria-label="Eclipse preset"]').value===${JSON.stringify(nextPreset)}`),'live preset updates the open Settings page')
    for(let i=0;i<3;i++){
      const scene=find();scene.hide()
      await until(()=>scene.webContents.executeJavaScript('!window.eclipseMetrics().visible'),'hidden scene stops')
      scene.show();scene.focus()
      await until(()=>scene.webContents.executeJavaScript('window.eclipseMetrics().visible'),'shown scene resumes')
    }
    results.push({nativeHideShowCycles:3})
    find().webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'})
    await until(()=>!find(),'Escape closes Eclipse')
    await until(()=>run(`document.querySelector('.eclipse-preferences [aria-label="Start Eclipse"]')!==null`),'Eclipse button resets')
    await run(`document.querySelector('[aria-label="Use as desktop background"]').click()`)
    await run(`document.querySelector('.eclipse-preferences [data-eclipse-entry]').click()`)
    await until(()=>find()?.isVisible(),'explicit desktop start opens window')
    if(find().isFullScreen())throw Error('Desktop became fullscreen')
    const sidebarExit = '[data-main-navigation] [data-eclipse-entry][aria-pressed="true"]'
    await until(() => run(`!!document.querySelector('${sidebarExit}')`), 'sidebar reflects active Eclipse')
    await run(`document.querySelector('${sidebarExit}').click()`)
    await until(()=>!find(),'sidebar stops desktop Eclipse')
    await run(`document.querySelector('[aria-label="Use as desktop background"]').click()`)
    for(const termination of ['renderer-crash','destroy']){
      await run(`document.querySelector('.eclipse-preferences [data-eclipse-entry]').click()`)
      await until(()=>find()?.isFullScreen(),'repeat fullscreen '+termination)
      const target=find()
      if(termination==='renderer-crash')target.webContents.forcefullyCrashRenderer();else target.destroy()
      await until(()=>!find(),'Eclipse teardown '+termination)
      await until(()=>run(`document.querySelector('.eclipse-preferences [aria-label="Start Eclipse"]')!==null`),'Eclipse state reset '+termination)
    }
    results.push({eclipseExplicitFullscreen:true,escape:true,desktop:true,sidebarStop:true,rendererCrash:true,windowDestroy:true,physicalDockObservation:false})
  }
  const started=Date.now();await run('window.electron.hapticsStatus()')
  results.push({resourceSample:{ipcRoundTripMs:Date.now()-started,processes:require('electron').app.getAppMetrics().map(p=>({type:p.type,cpu:p.cpu.percentCPUUsage,workingSetKB:p.memory.workingSetSize}))}})
  return {results,folder}
}
