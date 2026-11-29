// Read-only disk image acceptance. No install, launch, security or registration changes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync:run}=require('node:child_process')
const root=path.resolve(__dirname,'..'),version=require('../package.json').version,app=path.join(root,'release-moonflower/mac-arm64/Moonflower.app'),dmg=path.join(root,`release-moonflower/Moonflower-${version}-arm64.dmg`),mount=fs.mkdtempSync('/private/tmp/moonflower-rc-')
const release=require('./artifact-lock.cjs').acquire(path.join(root,'release-moonflower'),'image verification')
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
let attached=false
try{
 run('/usr/bin/hdiutil',['verify',dmg],{stdio:'pipe'})
 run('/usr/bin/hdiutil',['attach','-nobrowse','-readonly','-mountpoint',mount,dmg],{stdio:'pipe'});attached=true
 const mounted=path.join(mount,'Moonflower.app')
 for(const bundle of [app,mounted])run('/usr/bin/codesign',['--verify','--deep','--strict',bundle],{stdio:'pipe'})
 const files=['Contents/Resources/app.asar','Contents/Resources/LICENSE-Moonflower-Lokal.txt','Contents/Resources/UPSTREAM_README.md','Contents/Resources/icon.icns',...['THIRD_PARTY_NOTICES.txt','native-notices.txt','corresponding-source-manifest.json','SOURCE_AND_RELINK.md','missing-notices.json'].map(name=>'Contents/Resources/third-party/'+name)],checks={}
 for(const name of files){const a=hash(path.join(app,name)),b=hash(path.join(mounted,name));if(a!==b)throw Error('Image app differs: '+name);checks[name]=a}
 if(JSON.parse(fs.readFileSync(path.join(mounted,'Contents/Resources/third-party/missing-notices.json'))).length)throw Error('Bundled notices are incomplete')
 if(fs.readlinkSync(path.join(mount,'Applications'))!=='/Applications')throw Error('Applications shortcut is invalid')
 if(hash(path.join(app,'Contents/Resources/LICENSE-Moonflower-Lokal.txt'))!==hash(path.join(root,'LICENSE')))throw Error('MIT license differs')
 const arch=run('/usr/bin/file',[path.join(mounted,'Contents/MacOS/Moonflower')],{encoding:'utf8'}).trim();if(!arch.includes('arm64'))throw Error('Wrong architecture')
 const tree=bundle=>{const rows=[];function walk(dir){for(const name of fs.readdirSync(dir).sort()){const file=path.join(dir,name),relative=path.relative(bundle,file),s=fs.lstatSync(file);if(s.isSymbolicLink())rows.push([relative,'link',fs.readlinkSync(file)]);else if(s.isDirectory())walk(file);else rows.push([relative,'file',s.mode&511,hash(file)])}}walk(bundle);return {files:rows.length,sha256:crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex')}};const bundleTree=tree(app);if(bundleTree.sha256!==tree(mounted).sha256)throw Error('Complete app bundle tree differs in DMG');
 const info=run('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw','-o','-',path.join(mounted,'Contents/Info.plist')],{encoding:'utf8'}).trim();if(info!==version)throw Error('Wrong image version')
 const result={ok:true,version,architecture:'arm64',signing:'ad-hoc',notarized:false,readOnlyMount:true,applicationsLink:'/Applications',installed:false,bundleTree,checks,dmgSha256:hash(dmg)}
 fs.writeFileSync(path.join(root,'docs/development',version==='14.3.0'?'public-evidence':version.includes('eclipse')?'eclipse-evidence':'rc-evidence','dmg.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2))
}finally{if(attached)run('/usr/bin/hdiutil',['detach',mount],{stdio:'pipe'});fs.rmdirSync(mount)}
