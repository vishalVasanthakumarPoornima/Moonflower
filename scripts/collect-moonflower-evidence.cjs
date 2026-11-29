// Collect only this sandbox's generated acceptance fixtures and screenshots.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),sharp=require('sharp')
const project=path.resolve(__dirname,'..'),logs=path.resolve(project,'../sandbox/moonflower-package/logs'),out=path.join(project,'docs/development/rc-evidence')
async function main(){
 const receipt=JSON.parse(fs.readFileSync(path.join(out,'relaunch.json'),'utf8'))
 if(!receipt.ok||receipt.visuals.results.length!==66||!receipt.visuals.results.every(r=>r.captured&&!r.overflow&&r.resolvedAppearance))throw Error('Final appearance matrix is incomplete')
 const selected=['1100-dark-tonight','1500-dark-library','1500-light-library','1500-dark-records','1500-light-playlist','1100-light-queue','1100-system-lyrics','1500-dark-settings','1500-light-settings','1500-system-transfers','1500-dark-fullscreen','1500-dark-fullscreen lyrics','1100-light-fullscreen lyrics'],manifest=[]
 for(const key of selected){const name='rc-'+key+'.png',bytes=fs.readFileSync(path.join(logs,name)),meta=await sharp(bytes).metadata();if(bytes.length<10000)throw Error('Empty screenshot '+name);fs.writeFileSync(path.join(out,name),bytes);manifest.push({file:name,width:meta.width,height:meta.height,sha256:crypto.createHash('sha256').update(bytes).digest('hex')})}
 for(const name of ['rc-welcome.png','packaged-menubar.png'])fs.copyFileSync(path.join(logs,name),path.join(out,name))
 const boards=[]
 for(const width of [1100,1500])for(const theme of ['dark','light','system']){
  const rows=receipt.visuals.results.filter(r=>r.width===width&&r.theme===theme),tiles=[]
  for(let i=0;i<rows.length;i++){const row=rows[i],left=(i%3)*480,top=Math.floor(i/3)*348;tiles.push({input:await sharp(path.join(logs,row.file)).resize(480,320,{fit:'contain',background:'#101831'}).png().toBuffer(),left,top});tiles.push({input:Buffer.from(`<svg width="480" height="28"><rect width="480" height="28" fill="#101831"/><text x="12" y="19" font-size="13" font-family="sans-serif" fill="white">${row.view} / ${theme} → ${row.resolvedAppearance} / ${row.contentWidth}×${row.contentHeight}</text></svg>`),left,top:top+320})}
  const name=`matrix-${width}-${theme}.png`;await sharp({create:{width:1440,height:Math.ceil(rows.length/3)*348,channels:3,background:'#101831'}}).composite(tiles).png().toFile(path.join(out,name));boards.push(name)
 }
 fs.writeFileSync(path.join(out,'screenshots.json'),JSON.stringify({ok:true,captured:66,representativeFiles:manifest,contactSheets:boards,notes:'All screenshots are Electron webContents rasters of owned generated fixtures. Native traffic lights are outside the captured surface. Full-resolution matrix remains in the isolated review logs.'},null,2))
 fs.writeFileSync(path.join(out,'gallery.html'),`<!doctype html><meta charset="utf-8"><title>Moonflower RC visual evidence</title><style>body{background:#080d22;color:white;font:15px system-ui;margin:30px}figure{margin:24px 0}img{width:min(100%,1440px);height:auto;border:1px solid #9795e8}a{color:#ced3ff}</style><h1>Moonflower 14.2.0-rc.1</h1><p>66 captures at 1100/1500 requested window widths, Dark/Light/System. System resolves light at 1100 and dark at 1500 through an app-only Electron override. Generated audio/art only; native chrome requires physical review.</p>${boards.map(name=>`<figure><figcaption>${name}</figcaption><a href="${encodeURIComponent(name)}"><img src="${encodeURIComponent(name)}"></a></figure>`).join('')}<h2>Representative full-resolution captures</h2>${manifest.map(r=>`<p><a href="${encodeURIComponent(r.file)}">${r.file}</a></p>`).join('')}`)
 console.log('Collected 66-view matrix, six contact sheets and representative screenshots')
}
main().catch(e=>{console.error(e);process.exitCode=1})
