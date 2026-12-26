// Review an exact build or installed copy without registering URLs or using personal data.
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process')
const project=path.resolve(__dirname,'..'),sandbox=path.resolve(project,'../sandbox'),root=path.join(sandbox,'moonflower-package')
let app=path.join(project,'release-moonflower/mac-arm64/Moonflower.app/Contents/MacOS/Moonflower')
const release=require('./artifact-lock.cjs').acquire(path.join(project,'release-moonflower'),'review launch')
if(!fs.existsSync(app))throw Error('Build Moonflower first')
const installed=process.argv.includes('--installed')
if(installed){
 if(!process.argv.includes('--smoke')||process.argv.includes('--standalone'))throw Error('Use --installed --smoke')
 app='/Applications/Moonflower.app/Contents/MacOS/Moonflower'
}
const standalone=process.argv.includes('--standalone')
if(standalone){fs.mkdirSync(root,{recursive:true});const saved=path.join(root,'standalone-last.txt');let destination
 if(process.argv.includes('--reuse-standalone')){destination=fs.readFileSync(saved,'utf8');if(!destination.startsWith(root+'/standalone-')||fs.realpathSync(destination)!==destination)throw Error('Unexpected standalone bundle')}
 else{
 const disposableBundleDirectory=fs.mkdtempSync(path.join(root,'standalone-'))
 destination=path.join(disposableBundleDirectory,'Moonflower.app')
 if(!process.argv.includes('--retain-bundle'))process.on('exit',()=>{
  try{
   fs.rmSync(disposableBundleDirectory,{recursive:true,force:true})
   if(fs.existsSync(saved)&&fs.readFileSync(saved,'utf8')===destination)fs.unlinkSync(saved)
  }catch(error){console.error('Disposable bundle cleanup:',error.message)}
 })
 let source=path.resolve(app,'../../..'),mount
 try{
  if(process.argv.includes('--from-dmg')){
   mount=fs.mkdtempSync('/private/tmp/moonflower-install-')
   const image=path.join(project,'release-moonflower',`Moonflower-${require('../package.json').version}-arm64.dmg`)
   const attach=spawnSync('/usr/bin/hdiutil',['attach','-nobrowse','-readonly','-mountpoint',mount,image],{encoding:'utf8'});if(attach.status!==0)throw Error(attach.stderr)
   source=path.join(mount,'Moonflower.app')
  }
  fs.cpSync(source,destination,{recursive:true,verbatimSymlinks:true})
 }finally{if(mount){spawnSync('/usr/bin/hdiutil',['detach',mount],{encoding:'utf8'});fs.rmdirSync(mount)}}
 fs.writeFileSync(saved,destination)}
 app=path.join(destination,'Contents/MacOS/Moonflower')}

for(const dir of ['data','music','tmp','logs'])fs.mkdirSync(path.join(root,dir),{recursive:true})
if(fs.realpathSync(root)!==root||fs.realpathSync(project)!==project)throw Error('Symlinked review roots refused')
const canary=path.resolve(project,'../isolation-canary.txt');fs.writeFileSync(canary,'owned isolation canary')
const profile=['-D',`PROJECT=${standalone||installed?path.join(root,'empty-checkout'):project}`,'-D',`SANDBOX=${sandbox}`,'-D',`MUSIC=${path.join(root,'music')}`,'-f',path.join(project,'scripts/dev-isolated.sb')]
const check=spawnSync('/usr/bin/sandbox-exec',[...profile,'/bin/cat',canary],{encoding:'utf8'});if(check.status===0||!/Operation not permitted/.test(check.stderr))throw Error('Sandbox probe failed')
// Copy only the generated fixtures; never accept arbitrary music roots here.
for(const file of ['Tone A.wav','Tone B.wav','Normal.flac','Malformed artwork.flac'])if(!fs.existsSync(path.join(root,'music',file)))fs.copyFileSync(path.join(sandbox,'music',file),path.join(root,'music',file))
const visualProbe=process.argv.includes('--visual-probe')
const activationProbe=process.argv.includes('--activation-probe')
const automatedActivation=process.argv.includes('--automated-activation')
if(automatedActivation&&!activationProbe)throw Error('Use --automated-activation with --activation-probe')
if((visualProbe||activationProbe)&&(!standalone||!process.argv.includes('--smoke')))throw Error('Use --standalone --smoke with a packaged probe')
if(visualProbe&&activationProbe)throw Error('Select one packaged probe per launch')
const withVisualSoak=visualProbe||process.argv.includes('--soak')
if(withVisualSoak)require('./visual-music-fixture.cjs')(root,{seconds:205,filename:'Moonflower render soak.wav'})
for(const [name,prefix]of [['Tone A','Orbit A'],['Tone B','Orbit B']])fs.writeFileSync(path.join(root,'music',name+'.lrc'),`[00:00.00] ${prefix} first light\n[00:01.00] ${prefix} lavender sky\n[00:02.00] ${prefix} starlight chorus\n[00:07.00] ${prefix} quiet ending\n`)
const token=require('node:crypto').randomUUID(),lock=path.join(root,'launch.lock')
try { fs.writeFileSync(lock,JSON.stringify({pid:process.pid,token}),{flag:'wx'}) }
catch(error){ if(error.code!=='EEXIST')throw error;const old=JSON.parse(fs.readFileSync(lock,'utf8'));try{process.kill(old.pid,0);throw Error('Moonflower packaged review already running')}catch(alive){if(alive.code!=='ESRCH')throw alive};fs.unlinkSync(lock);fs.writeFileSync(lock,JSON.stringify({pid:process.pid,token}),{flag:'wx'}) }
process.on('exit',()=>{try{if(JSON.parse(fs.readFileSync(lock,'utf8')).token===token)fs.unlinkSync(lock)}catch{}})
// Fresh acceptance preserves the previous generated profile, never personal data.
if(process.argv.includes('--fresh-profile')){
 const archive=path.join(root,'preserved-profile-'+Date.now());fs.mkdirSync(archive)
 for(const name of ['data','user-data','session','app-data','cache','crashes']){const file=path.join(root,name);if(fs.existsSync(file))fs.renameSync(file,path.join(archive,name))}
 fs.mkdirSync(path.join(root,'data'),{recursive:true})
 fs.writeFileSync(path.join(root,'logs/fresh-profile.json'),JSON.stringify({fresh:true,databaseExisted:fs.existsSync(path.join(root,'data/lokal.db')),archive},null,2))
}
const env=Object.fromEntries(['PATH','HOME','USER','LOGNAME','LANG'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
Object.assign(env,{MOONFLOWER_REVIEW_ACTIVATION_PROBE:activationProbe?'1':'0',MOONFLOWER_REVIEW_VISUAL_PROBE:visualProbe?'1':'0',TMPDIR:path.join(root,'tmp'),MOONFLOWER_REVIEW_TOKEN:token,MOONFLOWER_PROFILE:'1',MOONFLOWER_REVIEW_BOOT_ONLY:process.argv.includes('--boot-only')?'1':'0',MOONFLOWER_REVIEW_SOAK:(process.argv.includes('--soak')||process.argv.includes('--soak-only'))?'1':'0',MOONFLOWER_REVIEW_SOAK_ONLY:process.argv.includes('--soak-only')?'1':'0',MOONFLOWER_PACKAGE_SANDBOX:'1',MOONFLOWER_CHECKOUT_ROOT:project,MOONFLOWER_REVIEW_ROOT:root,MOONFLOWER_PACKAGE_SMOKE:process.argv.includes('--smoke')?'1':'0'})
if(automatedActivation)env.MOONFLOWER_REVIEW_AUTOMATED_ACTIVATION='1'
const verification=spawnSync('/usr/bin/codesign',['--verify','--deep','--strict',path.resolve(app,'../../..')],{encoding:'utf8'});if(verification.status!==0)throw Error('Packaged signature preflight failed: '+verification.stderr)
const bundle=path.resolve(app,'../../..');const hash=file=>require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');if((standalone||installed)&&hash(path.join(bundle,'Contents/Resources/app.asar'))!==hash(path.join(project,'release-moonflower/mac-arm64/Moonflower.app/Contents/Resources/app.asar')))throw Error('Standalone app is stale; copy the fresh build first')
const launchStarted=Date.now()
const child=spawn('/usr/bin/sandbox-exec',[...profile,app,'--no-sandbox','--enable-logging=stderr'],{cwd:standalone||installed?root:project,env,stdio:'inherit'})
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal))
child.on('error',error=>{console.error('Packaged launch error:',error.message);process.exitCode=1});child.on('exit',(code,signal)=>{if(code!==0)console.error('Packaged child exit:',{code,signal});let result=code??1;if(result===0&&process.argv.includes('--smoke')){try{const s=JSON.parse(fs.readFileSync(path.join(root,'logs/smoke.json'),'utf8'));if(!s.ok||s.runId!==require('crypto').createHash('sha256').update(token).digest('hex').slice(0,16))throw Error('Missing fresh smoke receipt');console.log('Fresh packaged receipt:',{ok:s.ok,elapsedMs:Date.now()-launchStarted,runId:s.runId})}catch(e){console.error(e.message);result=1}}process.exitCode=result})
