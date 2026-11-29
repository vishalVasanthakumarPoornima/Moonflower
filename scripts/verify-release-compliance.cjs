// Fail closed on incomplete or mismatched corresponding-source inputs.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const root=path.resolve(__dirname,'..'),docs=path.join(root,'docs/third-party-licenses'),dir=path.join(root,'release-moonflower/corresponding-source')
const manifest=JSON.parse(fs.readFileSync(path.join(docs,'corresponding-source-manifest.json')))
if(!manifest.rustCrates||manifest.rustCrates.length!==357)throw Error('Missing librsvg Rust source closure')
for(const c of manifest.rustCrates){const record=manifest.files.find(r=>r.file===`rust-${c.name}-${c.version}.crate`);if(!record||record.sha256!==c.checksum)throw Error('Cargo checksum mismatch: '+c.name)}
if(manifest.errors.length)throw Error('Unresolved source inputs')
if(manifest.electron!==require('electron/package.json').version)throw Error('Electron source version mismatch')
for(const record of manifest.files){const data=fs.readFileSync(path.join(dir,record.file));if(data.length!==record.bytes||crypto.createHash('sha256').update(data).digest('hex')!==record.sha256)throw Error('Source checksum mismatch: '+record.file)}
const versions=JSON.parse(fs.readFileSync(path.join(root,'node_modules/@img/sharp-libvips-darwin-arm64/versions.json'))),expected=require('../docs/third-party-licenses/native-source-availability.json').versions
for(const [key,version]of Object.entries(expected)){const name=key.slice('VERSION_'.length).toLowerCase().replaceAll('_','-');if(versions[name]!==version)throw Error('Native component source mismatch: '+name)}
for(const file of ['native-notices.txt','SOURCE_AND_RELINK.md'])if(fs.statSync(path.join(docs,file)).size<1000)throw Error('Incomplete distribution document: '+file)
if(!manifest.files.some(r=>r.file.startsWith('chromium-ffmpeg-'))||!manifest.files.some(r=>r.file.startsWith('chromium-build-')))throw Error('Missing FFmpeg/build source')
const copied=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));if(JSON.stringify(copied)!==JSON.stringify(manifest))throw Error('Source manifests differ')
console.log('Verified',manifest.files.length,'source inputs, 28 libvips versions and Electron source version')
