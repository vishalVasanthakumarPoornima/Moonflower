import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url),sharp=require('sharp')
const root=path.resolve(import.meta.dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8')
test('Moonflower build has a separate identity, supplied ICNS and no upstream publishing destination',()=>{
 const pkg=JSON.parse(read('package.json'))
 assert.equal(pkg.name,'moonflower-music');assert.equal(pkg.build.appId,'app.moonflower.player');assert.equal(pkg.build.productName,'Moonflower');assert.equal(pkg.build.publish,null)
 assert.equal(pkg.build.mac.icon,'public/branding/Moonflower.icns');assert.deepEqual(pkg.build.protocols[0].schemes,['moonflower'])
 assert.equal(fs.readFileSync(path.join(root,pkg.build.mac.icon)).subarray(0,4).toString(),'icns')
 assert.match(read('LICENSE'),/Copyright \(c\) 2026 sipbuu/)
 assert.ok(read('docs/UPSTREAM_README.md').includes('Lokal'))
})
test('identity bootstrap sets only Moonflower-owned paths, without inheriting another application',t=>{
 const {configureIdentity}=require('../electron/identity'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'moonflower-identity-'))
 const previous=process.env.LOKAL_ISOLATED,oldData=process.env.LOKAL_DATA_DIR;delete process.env.LOKAL_ISOLATED;process.env.LOKAL_DATA_DIR='/not-a-real-lokal-production-path'
 t.after(()=>{if(oldData==null)delete process.env.LOKAL_DATA_DIR;else process.env.LOKAL_DATA_DIR=oldData;if(previous==null)delete process.env.LOKAL_ISOLATED;else process.env.LOKAL_ISOLATED=previous;fs.rmSync(dir,{recursive:true,force:true})})
 const paths={},app={setName:name=>assert.equal(name,'Moonflower'),getPath:()=>dir,setPath:(key,value)=>{paths[key]=value},setAppLogsPath:()=>{},setAboutPanelOptions:()=>{}}
 configureIdentity(app)
 for(const value of Object.values(paths))assert.ok(value.startsWith(path.join(dir,'Moonflower')))
 assert.equal(process.env.LOKAL_DATA_DIR,path.join(dir,'Moonflower/data'));assert.equal(paths.userData,path.join(dir,'Moonflower'));assert.notEqual(paths.sessionData,paths.userData)
})
test('desktop bootstrap rejects anonymous LAN API access and accepts its private key',t=>{
 const {configureIdentity}=require('../electron/identity'),{requireApiKey}=require('../server/apiKey')
 const keys=['API_KEY','MOONFLOWER_API_KEY','LOKAL_ISOLATED','MOONFLOWER_FREE_ONLY','PORT'],saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]))
 t.after(()=>{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k]}})
 process.env.LOKAL_ISOLATED='1';process.env.API_KEY='legacy-unrelated-key';delete process.env.MOONFLOWER_API_KEY
 configureIdentity({setName(){},isPackaged:false})
 const key=process.env.API_KEY;assert.match(key,/^[a-f0-9]{64}$/)
 let status,continued=false
 const req={method:'GET',path:'/tracks',headers:{},socket:{remoteAddress:'192.168.1.20'}},res={status(n){status=n;return this},json(){}}
 requireApiKey(req,res,()=>{continued=true});assert.equal(status,401);assert.equal(continued,false)
 req.headers['x-api-key']=key;requireApiKey(req,res,()=>{continued=true});assert.equal(continued,true)
 configureIdentity({setName(){},isPackaged:false});assert.notEqual(process.env.API_KEY,key)
 process.env.MOONFLOWER_API_KEY='explicit-moonflower-key';configureIdentity({setName(){},isPackaged:false});assert.equal(process.env.API_KEY,'explicit-moonflower-key')
})
test('complete Apple iconset dimensions and monochrome tray alpha are valid',async()=>{
 for(const size of [16,32,128,256,512])for(const scale of [1,2]){
  const metadata=await sharp(path.join(root,`public/branding/Moonflower.iconset/icon_${size}x${size}${scale===2?'@2x':''}.png`)).metadata()
  assert.equal(metadata.width,size*scale);assert.equal(metadata.height,size*scale)
 }
 const {data,info}=await sharp(path.join(root,'electron/menuBar/musicTemplate@2x.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true})
 assert.equal(info.width,36);assert.ok(data.some((value,index)=>index%4===3 && value===0));assert.ok(data.some((value,index)=>index%4===3&&value===255))
})
test('callbacks are independent while audio and third-party compatibility protocols remain stable',()=>{
 assert.match(read('src/api.js'),/moonflower:\/\/lastfm-auth/)
 assert.ok(read('electron/audio/flacPlayback.js').includes('lokal-flac'))
 assert.ok(read('electron/online/sources.js').includes('monochrome'))
 assert.ok(read('electron/mornye/packages.js').includes("COMPAT_VERSION = '5.1.0'"))
 assert.match(read('electron/main.js'),/Moonflower updates are not configured/)
})
