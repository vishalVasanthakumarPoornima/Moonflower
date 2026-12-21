// ARM64 distribution: sign the complete bundle before imaging it.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),pkg=require('../package.json'),output=path.join(root,'release-moonflower'),app=path.join(output,'mac-arm64/Moonflower.app')
const release=require('./artifact-lock.cjs').acquire(output,'package')
function run(cmd,args){execFileSync(cmd,args,{cwd:root,stdio:'inherit'})}
run(process.execPath,['scripts/collect-third-party.cjs','--strict']);run(process.execPath,['scripts/verify-release-compliance.cjs']);
const refreshNotices=process.argv.includes('--refresh-notices'),asarFile=path.join(app,'Contents/Resources/app.asar'),hash=file=>require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'),priorAsar=refreshNotices?hash(asarFile):null
if(refreshNotices)fs.cpSync(path.join(root,'build/third-party'),path.join(app,'Contents/Resources/third-party'),{recursive:true})
else{run(process.execPath,['scripts/prepare-native.js']);run(process.execPath,['scripts/check-electron-syntax.cjs']);run(process.execPath,['scripts/generate-moonflower-icons.cjs']);run(process.execPath,['node_modules/vite/bin/vite.js','build']);run(process.execPath,['node_modules/electron-builder/cli.js','--mac','--arm64','--dir','--publish','never'])
}
// Dependency rebuilds can also embed private checkout paths in debug symbols.
// Strip Mach-O addons only; cross-platform prebuilds are left byte-for-byte intact.
function stripAddons(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isDirectory())stripAddons(file);else if(e.isFile()&&e.name.endsWith('.node')&&/Mach-O/.test(execFileSync('/usr/bin/file',[file],{encoding:'utf8'})))run('/usr/bin/strip',['-S',file])}}
if(!refreshNotices)stripAddons(path.join(app,'Contents/Resources/app.asar.unpacked'))
if (!refreshNotices && fs.existsSync(path.join(root, '.git'))) {
 const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
 if (!git(['status', '--porcelain'])) {
  const info = { version: pkg.version, sourceRevision: git(['rev-parse', 'HEAD']) }
  fs.writeFileSync(path.join(app, 'Contents/Resources/Moonflower-build.json'), JSON.stringify(info, null, 2) + '\n')
 }
}
if(refreshNotices&&hash(asarFile)!==priorAsar)throw Error('Notice refresh changed application code')
if(refreshNotices)console.log('Application ASAR preserved:',priorAsar)
run('/usr/bin/codesign',['--force','--deep','--sign','-','--identifier','app.moonflower.player',app]);run('/usr/bin/codesign',['--verify','--deep','--strict',app])
if(process.argv.includes('--app-only')){console.log('Signed app ready; disk image not created');return}
const stage=fs.mkdtempSync(path.join(output,'.dmg-stage-'))
try{fs.cpSync(app,path.join(stage,'Moonflower.app'),{recursive:true,verbatimSymlinks:true});fs.symlinkSync('/Applications',path.join(stage,'Applications'));fs.copyFileSync(path.join(root,'public/branding/Moonflower.icns'),path.join(stage,'.VolumeIcon.icns'));run('/usr/bin/hdiutil',['create','-volname','Moonflower','-srcfolder',stage,'-ov','-format','UDZO',path.join(output,`Moonflower-${pkg.version}-arm64.dmg`)])}finally{fs.rmSync(stage,{recursive:true,force:true})}
