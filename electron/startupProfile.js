// Opt-in development profiling; no user paths, titles or credentials are recorded.
if (process.env.MOONFLOWER_PROFILE === '1') {
 const Module=require('node:module'),load=Module._load,totals=new Map(),start=performance.now()
 Module._load=function(id,...args){const t=performance.now();try{return load.call(this,id,...args)}finally{const ms=performance.now()-t;if(ms>2)totals.set(id,(totals.get(id)||0)+ms)}}
 const {app}=require('electron')
 app.once('browser-window-created',(_,win)=>win.webContents.once('did-finish-load',async()=>{
  const loaded=performance.now()-start
  app.getAppMetrics() // establish a CPU measurement interval (first call reports zero)
  await new Promise(r=>setTimeout(r,500))
  const report={loadedMs:loaded,processUptimeMs:process.uptime()*1000,modules:[...totals].sort((a,b)=>b[1]-a[1]).slice(0,25),processes:app.getAppMetrics().map(p=>({type:p.type,cpu:p.cpu.percentCPUUsage,memory:p.memory})),renderer:await win.webContents.executeJavaScript(`({navigation:performance.getEntriesByType('navigation').map(n=>({dom:n.domContentLoadedEventEnd,loaded:n.loadEventEnd})),resources:performance.getEntriesByType('resource').map(r=>({name:r.name.split('/').pop(),bytes:r.transferSize,duration:r.duration})),heap:performance.memory?.usedJSHeapSize})`)}
  require('node:fs').writeFileSync(require('node:path').join(app.getPath('logs'),'startup-profile.json'),JSON.stringify(report,null,2));Module._load=load
 }))
}
