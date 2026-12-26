// Small orchestration layer over the existing tests. No installs or publishing.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),mode=process.argv[2]||'fast'
function run(args,env={}){execFileSync(process.execPath,args,{cwd:root,stdio:'inherit',env:{...process.env,...env}})}
const files=fs.readdirSync(path.join(root,'scripts')).filter(f=>/\.test\.(mjs|cjs)$/.test(f)).map(f=>'scripts/'+f).sort()
const dmg = mode === 'release' && process.argv.includes('--dmg')
if(!['fast','focused','full','release'].includes(mode))throw Error('Usage: node scripts/verify-moonflower.cjs fast|focused [test paths...]|full|release [--dmg]')
if(mode==='focused'){
 const selected=process.argv.slice(3);if(!selected.length||selected.some(f=>!files.includes(f)))throw Error('Provide existing scripts/*.test.mjs or .cjs paths')
 run(['--test',...selected]);return
}
if(mode==='fast'){
 const untracked=execFileSync('git',['ls-files','--others','--exclude-standard'],{cwd:root,encoding:'utf8'}).trim().split('\n')
 const changed=[...untracked,...execFileSync('git',['diff','--name-only','HEAD'],{cwd:root,encoding:'utf8'}).trim().split('\n')]
 run(['scripts/check-electron-syntax.cjs'])
 const selected=new Set(changed.filter(f=>files.includes(f)))
 if(changed.some(f=>/haptic|qualityServices|MoonPreferences|main.jsx/.test(f)))for(const f of files.filter(f=>/haptic/.test(f)))selected.add(f)
 if(changed.some(f=>/Sidebar|Onboarding|App.jsx|interface/.test(f)))for(const f of ['scripts/moonflower.test.mjs','scripts/eclipse-window.test.cjs','scripts/library-ordering.test.mjs'])selected.add(f)
 if(selected.size)run(['--test',...[...selected].sort()])
 console.log('Fast checks are scoped. Run full before source publication; release before binary acceptance.');return
}
run(['scripts/check-electron-syntax.cjs']);run(['--test',...files])
if(mode==='release'){
 if(process.platform!=='darwin')throw Error('Release interaction checks require macOS')
 run(['scripts/build-haptics.cjs'])
 for(const test of ['all','beta','editor','interface','interface-restart','visual-studio'])run(['scripts/launch-isolated.cjs','--outer-sandbox-only','--test='+test])
 run(['scripts/collect-visual-study.cjs'])
 run(['scripts/package-moonflower.cjs', ...(dmg ? [] : ['--app-only'])])
 const packaged = ['scripts/launch-moonflower.cjs','--standalone','--smoke']
 if (dmg) {
  run(['scripts/verify-moonflower-image.cjs'])
  packaged.push('--from-dmg')
 }
 run([...packaged, ...(dmg ? ['--fresh-profile','--soak'] : [])])
 run([...packaged,'--boot-only'])
 console.log('Review fresh JSON receipts and screenshots. Physical sound/haptics and forced-termination Dock checks require manual acceptance. No DMG published.')
}
