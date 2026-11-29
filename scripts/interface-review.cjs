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
    for(const category of ['Library','Appearance','Integrations','Touch & privacy','Storage & data','About']){
      await run(`[...document.querySelectorAll('.moon-settings-categories button')].find(b=>b.textContent.trim()===${JSON.stringify(category)}).click()`)
      await sleep(200);await geometry('Settings / '+category,true)
    }
    await panels(false);await resize(1280,800);await navigate('Library')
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
    await run(`document.querySelector('[data-appearance="light"]').click()`);await sleep(200);await capture('appearance-light')
    await run(`document.querySelector('[data-appearance="dark"]').click()`)
  }
  if(!before){
    await navigate('Eclipse')
    const find=()=>require('electron').BrowserWindow.getAllWindows().find(w=>w!==win&&w.webContents.getURL().includes('/eclipse/index.html'))
    const until=async(fn,label)=>{for(let i=0;i<160;i++){if(await fn())return;await sleep(50)}throw Error(label)}
    await run(`document.querySelector('.eclipse-preferences [data-eclipse-entry]').click()`)
    await until(()=>find()?.isSimpleFullScreen()||find()?.isFullScreen(),'explicit Eclipse start opens fullscreen')
    find().webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'})
    await until(()=>!find(),'Escape closes Eclipse')
    await until(()=>run(`document.querySelector('.eclipse-preferences [aria-label="Start Eclipse"]')!==null`),'Eclipse button resets')
    await run(`document.querySelector('[aria-label="Use as desktop background"]').click()`)
    await run(`document.querySelector('.eclipse-preferences [data-eclipse-entry]').click()`)
    await until(()=>find()?.isVisible(),'explicit desktop start opens window')
    if(find().isSimpleFullScreen()||find().isFullScreen())throw Error('Desktop became fullscreen')
    await run(`document.querySelector('[data-main-navigation] [aria-label="Exit Eclipse"]').click()`)
    await until(()=>!find(),'sidebar stops desktop Eclipse')
    await run(`document.querySelector('[aria-label="Use as desktop background"]').click()`)
    results.push({eclipseExplicitFullscreen:true,escape:true,desktop:true,sidebarStop:true})
  }
  return {results,folder}
}
