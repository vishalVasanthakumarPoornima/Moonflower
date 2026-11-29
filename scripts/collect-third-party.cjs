// Preserve redistribution notices and the source of bundled LGPL JS libraries.
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'..'),out=path.join(root,'build/third-party'),lock=require('../package-lock.json')
fs.mkdirSync(out,{recursive:true})
const records=[];let notices='Moonflower third-party notices\nMoonflower is independently derived from Lokal (MIT).\n\n'
for(const [relative,entry] of Object.entries(lock.packages)){
 if(!relative||entry.dev)continue
 const dir=path.join(root,relative),manifest=path.join(dir,'package.json');if(!fs.existsSync(manifest))continue
 const pkg=JSON.parse(fs.readFileSync(manifest)),license=pkg.license||entry.license||'SEE PACKAGE NOTICES'
 const repository=typeof pkg.repository==='string'?pkg.repository:pkg.repository?.url
 const texts=fs.readdirSync(dir).filter(n=>/^(licen[cs]e|copying|notice)([.-]|$)/i.test(n)&&fs.statSync(path.join(dir,n)).isFile())
 const fallback=path.join(root,'docs/third-party-licenses',pkg.name.replace('/','__')+'-'+pkg.version+'.txt')
 const supplemental=!texts.length&&fs.existsSync(fallback)
 records.push({name:pkg.name,version:pkg.version,license,repository:repository||null,distribution:entry.resolved||null,integrity:entry.integrity||null,notices:texts,supplementalNotice:supplemental?path.basename(fallback):null,noticeMissing:!texts.length&&!supplemental})
 notices+=`\n===== ${pkg.name} ${pkg.version} (${license}) =====\n${repository||''}\n`
 if(supplemental)notices+=fs.readFileSync(fallback,'utf8');
 for(const name of texts)notices+=`\n--- ${name} ---\n${fs.readFileSync(path.join(dir,name),'utf8')}\n`
 if(/LGPL/.test(license)){
  const dest=path.join(out,'sources',pkg.name.replace('/','__')+'-'+pkg.version);fs.mkdirSync(dest,{recursive:true})
  for(const name of [...new Set([...texts,'src','package.json','tsconfig.json','webpack.config.js','index.js','browser.js'])]){
   const from=path.join(dir,name);if(fs.existsSync(from))fs.cpSync(from,path.join(dest,name),{recursive:true})
  }
 }
}
notices+='\nNative miniaudio: dual MIT-0 / public domain; see miniaudio-LICENSE.\nHammersmith One: SIL OFL 1.1; see HammersmithOne-OFL.txt.\nElectron and Chromium retain their bundled LICENSE.electron.txt and LICENSES.chromium.html.\nElectron source and Chromium/FFmpeg build provenance: https://github.com/electron/electron/tree/v'+require('electron/package.json').version+' (DEPS and docs/development).\nNo restriction is imposed on modifying/rebuilding Moonflower or replacing LGPL components; see the public source build instructions.\n'
fs.writeFileSync(path.join(out,'THIRD_PARTY_NOTICES.txt'),notices)
fs.writeFileSync(path.join(out,'dependencies.json'),JSON.stringify(records,null,2))
const missing=records.filter(r=>r.noticeMissing).map(({name,version,license})=>({name,version,license}))
fs.writeFileSync(path.join(out,'missing-notices.json'),JSON.stringify(missing,null,2))
if(missing.length)console.warn('Unresolved redistribution notices:',JSON.stringify(missing))
// Candidate builds remain reviewable; a public release must explicitly pass
// this check as well as the separate native-source and asset-provenance review.
if(process.argv.includes('--strict')&&missing.length)process.exitCode=1
fs.copyFileSync(path.join(root,'native/audio-output/vendor/LICENSE'),path.join(out,'miniaudio-LICENSE'))
fs.copyFileSync(path.join(root,'public/HammersmithOne-OFL.txt'),path.join(out,'HammersmithOne-OFL.txt'))
console.log('Collected notices for',records.length,'installed production packages and LGPL sources')
