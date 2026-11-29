const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const project=path.resolve(__dirname,'..'),root=path.resolve(project,'../sandbox/moonflower-package'),out=path.join(project,'docs/development',process.argv.includes('--public')?'public-evidence':'eclipse-evidence')
const read=name=>JSON.parse(fs.readFileSync(path.join(root,'logs',name),'utf8')),smoke=read('smoke.json'),result=read('eclipse.json')
if(!smoke.ok||!smoke.eclipse?.ok||!result.ok)throw Error('Completed packaged Eclipse receipt required')
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const asar=path.join(project,'release-moonflower/mac-arm64/Moonflower.app/Contents/Resources/app.asar')
if(hash(asar)!==hash(smoke.appPath))throw Error('Receipt belongs to another bundle')
fs.mkdirSync(out,{recursive:true})
for(const [src,dest]of [['smoke.json','packaged.json'],['eclipse.json','eclipse.json'],['startup-profile.json','startup.json']])fs.copyFileSync(path.join(root,'logs',src),path.join(out,dest))
for(const file of result.captures){if(!/^eclipse-[a-z0-9-]+\.png$/.test(file))throw Error('Unexpected screenshot');fs.copyFileSync(path.join(root,'logs',file),path.join(out,file))}
const captures=[...result.captures]
for(const mode of ['dark','light','system']){const file=`settings-${mode}.png`;fs.copyFileSync(path.join(root,'logs',`rc-1500-${mode}-settings.png`),path.join(out,file));captures.push(file)}
const quantile=(a,p)=>{a=[...a].sort((a,b)=>a-b);return a[Math.min(a.length-1,Math.floor(a.length*p))]}
const metrics=result.metrics.map(m=>({stage:m.stage,frames:m.sample.frames,frameIntervalMs:{median:quantile(m.sample.frameTimes,.5),p95:quantile(m.sample.frameTimes,.95),max:Math.max(...m.sample.frameTimes)},workingSetKB:m.processes.reduce((sum,p)=>sum+p.memory.workingSetSize,0),processes:m.processes}))
fs.writeFileSync(path.join(out,'performance.json'),JSON.stringify({asarSHA256:hash(asar),startupMs:read('startup-profile.json').loadedMs,metrics,soak:{seconds:result.soak.seconds,samples:result.soak.samples,tracks:result.soak.tracks},physicalHardware:false},null,2))
fs.writeFileSync(path.join(out,'gallery.html'),`<!doctype html><meta charset="utf-8"><title>Moonflower Eclipse — actual packaged captures</title><style>body{background:#080f24;color:white;font:16px system-ui;margin:32px}img{width:100%;border:1px solid #8792be;margin:12px 0 36px}a{color:#d3beff}</style><h1>Moonflower / Eclipse</h1><p>Actual isolated packaged application, generated audio and owned lyric fixtures. The desktop capture shows window content, not Finder wallpaper compositing.</p>${captures.map(file=>`<h2>${file}</h2><a href="${file}"><img src="${file}" alt="${file}"></a>`).join('')}`)
console.log(JSON.stringify({ok:true,out,captures:captures.length,metrics},null,2))
