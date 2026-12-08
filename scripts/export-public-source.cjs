// Create a reviewable export without exposing private local Git history.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),name=process.argv[2]||'Moonflower'
if(!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name))throw Error('Use a plain export directory name')
const destination=path.join(root,'public-export',name)
if(fs.existsSync(destination))throw Error('Export exists; preserve/review it before creating another')
const roots=new Set(['src','electron','server','native','addons','scripts','public','receiver','visual-packs'])
const top=new Set(['AGENTS.md','README.md','LICENSE','INSTALL.md','CONTRIBUTING.md','SECURITY.md','PROVENANCE.md','THIRD_PARTY.md','package.json','package-lock.json','index.html','.gitignore','.gitattributes','vite.config.js','vite.config.mjs','postcss.config.js','postcss.config.mjs','tailwind.config.js','tailwind.config.mjs','.nvmrc','radios.json','eslint.config.js'])
const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean)
const rows=[]
for(const file of [...new Set(files)].sort()){
 if(file!=='.github/workflows/source-checks.yml'&&!roots.has(file.split('/')[0])&&!top.has(file)&&file!=='docs/UPSTREAM_README.md'&&file!=='docs/PUBLIC_LAUNCH.md'&&!file.startsWith('docs/third-party-licenses/')&&!file.startsWith('docs/screenshots/'))continue
 if(/(^|\/)(node_modules|target|build|data)(\/|$)|\.(app|dmg|db|sqlite|log|pem|p12)$/.test(file))continue
 const source=path.join(root,file);if(fs.lstatSync(source).isSymbolicLink())throw Error('Review symlink before exporting: '+file)
 const dest=path.join(destination,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest)
 rows.push({file,sha256:crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex')})
}
fs.writeFileSync(path.join(destination,'SOURCE_EXPORT.json'),JSON.stringify({version:require('../package.json').version,history:'Independent reviewed export; private development history intentionally excluded',upstream:'https://github.com/lokal-music/desktop',files:rows},null,2))
console.log('Prepared',rows.length,'files at',destination)
