const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),sharp=require('sharp')
const root=path.resolve(__dirname,'..'),assets=path.join(root,'public/branding'),source=path.join(assets,'moonflower-original.svg'),iconset=path.join(assets,'Moonflower.iconset')
async function main(){
 fs.mkdirSync(iconset,{recursive:true})
 await sharp(source).png().toFile(path.join(assets,'moonflower-source.png'))
 const master=await sharp(source).resize(1024,1024).composite([{input:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" rx="224" fill="white"/></svg>'),blend:'dest-in'}]).png().toBuffer()
 for(const size of [16,32,128,256,512])for(const scale of [1,2])await sharp(master).resize(size*scale,size*scale).png().toFile(path.join(iconset,`icon_${size}x${size}${scale===2?'@2x':''}.png`))
 execFileSync('/usr/bin/iconutil',['-c','icns',iconset,'-o',path.join(assets,'Moonflower.icns')])
 for(const [name,size]of [['moonflower.png',512],['icon-192.png',192],['icon-512.png',512]])await sharp(master).resize(size,size).png().toFile(path.join(root,'public',name))
 for(const name of ['lokal-icon.png','lokal-icon-rounded.png'])fs.copyFileSync(path.join(root,'public/moonflower.png'),path.join(root,'public',name))
 const sizes=[16,32,48,64,128,256],pngs=await Promise.all(sizes.map(size=>sharp(master).resize(size,size).png().toBuffer()))
 const header=Buffer.alloc(6+16*sizes.length);header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);let offset=header.length
 sizes.forEach((size,index)=>{const at=6+16*index;header[at]=header[at+1]=size===256?0:size;header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6);header.writeUInt32LE(pngs[index].length,at+8);header.writeUInt32LE(offset,at+12);offset+=pngs[index].length})
 fs.writeFileSync(path.join(root,'public/moonflower.ico'),Buffer.concat([header,...pngs]))
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><path fill="black" d="M12.9 2.2A7 7 0 1 0 15.8 12 6.2 6.2 0 0 1 12.9 2.2Z"/></svg>'
 fs.writeFileSync(path.join(root,'electron/menuBar/musicTemplate.svg'),svg)
 for(const scale of [1,2])await sharp(Buffer.from(svg)).resize(18*scale,18*scale).png().toFile(path.join(root,`electron/menuBar/musicTemplate${scale===2?'@2x':''}.png`))
 console.log('Moonflower iconset, ICNS, web and template icons generated')
}main().catch(error=>{console.error(error.message);process.exitCode=1})
