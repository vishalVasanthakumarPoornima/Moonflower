// Startup-only repeatability after a successful, exact-build Eclipse journey.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),crypto=require('node:crypto')
const root=path.resolve(__dirname,'..'),logs=path.resolve(root,'../sandbox/moonflower-package/logs'),out=path.join(root,'docs/development',process.argv.includes('--public')?'public-evidence':'eclipse-evidence')
const first=JSON.parse(fs.readFileSync(path.join(out,'packaged.json'),'utf8'))
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
if(!first.ok||!first.eclipse?.ok||!first.standalone||first.checkoutReadable!==false)throw Error('A successful standalone Eclipse receipt is required')
if(hash(first.appPath)!==hash(path.join(root,'release-moonflower/mac-arm64/Moonflower.app/Contents/Resources/app.asar')))throw Error('Build changed since successful journey')
const runs=[],ids=new Set([first.runId])
for(let i=0;i<8;i++){
 const log=fs.openSync(path.join(logs,`eclipse-boot-${i+1}.log`),'w')
 const result=spawnSync(process.execPath,['scripts/launch-moonflower.cjs','--standalone','--reuse-standalone','--smoke','--boot-only'],{cwd:root,stdio:['ignore',log,log],timeout:45000});fs.closeSync(log)
 if(result.status!==0)throw Error('Eclipse boot failed '+i)
 const receipt=JSON.parse(fs.readFileSync(path.join(logs,'smoke.json'),'utf8')),profile=JSON.parse(fs.readFileSync(path.join(logs,'startup-profile.json'),'utf8'))
 if(!receipt.ok||!receipt.bootOnly||ids.has(receipt.runId))throw Error('Stale or invalid boot receipt');ids.add(receipt.runId)
 if(profile.renderer.resources.some(r=>/^controller-/.test(r.name)))throw Error('Eclipse controller loaded before activation')
 runs.push({receipt,profile});console.log('Verified Eclipse boot',i+1)
}
fs.writeFileSync(path.join(out,'boots.json'),JSON.stringify({ok:true,runs},null,2))
