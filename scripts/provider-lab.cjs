// Stateless opt-in HTTP provider lab. Never imports the application, DB, cookies,
// extension code or OS vault. Exact hosts and DNS addresses are checked per request.
const https=require('node:https'),dns=require('node:dns').promises,fs=require('node:fs'),path=require('node:path')
const {publicAddress}=require('../electron/online/publicUrl')
function validate(raw,hosts){
 const url=new URL(raw)
 if(url.protocol!=='https:'||url.port&&url.port!=='443'||url.username||url.password||!hosts.includes(url.hostname.toLowerCase()))throw Error('Destination is not an explicitly allowed HTTPS host')
 return url
}
function headersFor(raw,authorization,hosts){return authorization&&validate(raw,hosts).origin===authorization.origin?{[authorization.name]:authorization.value}:{}}
async function request(raw,hosts,{method='GET',maxBytes=2*1024*1024,headers={}}={}){
 const url=validate(raw,hosts)
 let dnsTimer
 const addresses=await Promise.race([dns.lookup(url.hostname,{all:true}),new Promise((_,reject)=>{dnsTimer=setTimeout(()=>reject(Error('DNS deadline exceeded')),5000)})]).finally(()=>clearTimeout(dnsTimer))
 if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))throw Error('Private/local DNS destination denied')
 return new Promise((resolve,reject)=>{
  const req=https.request(url,{method,headers:{'User-Agent':'Lokal-Provider-Lab/1','Accept':'application/json',...headers},lookup:(_host,options,cb)=>options?.all?cb(null,addresses):cb(null,addresses[0].address,addresses[0].family)},res=>{
   if(method!=='HEAD' && /audio|video|octet-stream/i.test(res.headers['content-type'] || '')) {req.destroy(Error('Media bodies are not accepted by the metadata lab'));return}
   res.on('error',()=>{clearTimeout(deadline);reject(Error('Provider response interrupted'))})
   let size=0,parts=[]
   res.on('data',chunk=>{size+=chunk.length;if(size>maxBytes)req.destroy(Error('Response size limit'));else parts.push(chunk)})
   res.on('end',()=>{clearTimeout(deadline);if(res.statusCode>=300&&res.statusCode<400)return reject(Error('Redirect denied; review destination explicitly'))
    let json=null;try{json=JSON.parse(Buffer.concat(parts).toString())}catch{}
    resolve({status:res.statusCode,json})})
  });const deadline=setTimeout(()=>req.destroy(),15000);req.on('error',()=>{clearTimeout(deadline);reject(Error('Provider connection failed or was blocked'))});req.setTimeout(15000,()=>req.destroy());req.end()
 })
}
async function main(args){
 if(!args.includes('--allow-network'))throw Error('Explicit --allow-network opt-in required. Normal app isolation is unchanged.')
 const root=path.resolve(__dirname,'../../sandbox/provider-lab');fs.mkdirSync(root,{recursive:true,mode:0o700})
 const configArg=args.find(a=>a.startsWith('--config='))
 let config={hosts:['openapi.tidal.com','www.qobuz.com','tracks.monochrome.st'],probes:[{name:'TIDAL API authentication boundary',url:'https://openapi.tidal.com/v2/tracks/1'},{name:'Qobuz public store',url:'https://www.qobuz.com/us-en/shop'},{name:'Monochrome metadata search',url:'https://tracks.monochrome.st/search/tracks?q=Beethoven&limit=1'}]}
 if(configArg){
  const file=path.resolve(configArg.slice(9));if(!file.startsWith(root+path.sep)||fs.realpathSync(file)!==file||(fs.statSync(file).mode&0o077))throw Error('Config must be a real owner-only file inside sandbox/provider-lab')
  config=JSON.parse(fs.readFileSync(file,'utf8'))
 }
 if(!Array.isArray(config.hosts)||config.hosts.some(host=>typeof host!=='string'||!/^[a-z0-9.-]+$/.test(host)||!host.includes('.')))throw Error('Explicit exact hostname list required')
 let authorization=null
 if(args.includes('--auth-stdin')) {
  if(!configArg || !['Authorization','X-API-Key'].includes(config.authHeader))throw Error('Explicit auth header and config required')
  const origin=validate(config.authOrigin,config.hosts).origin
  authorization={origin,name:config.authHeader,value:fs.readFileSync(0,'utf8')}
  if(!authorization.value || authorization.value.length>8192 || /[\r\n]/.test(authorization.value))throw Error('Invalid authorization header')
 }
 const results=[]
 for(const probe of config.probes||[]){
  try{const response=await request(probe.url,config.hosts,{method:probe.method==='HEAD'?'HEAD':'GET',headers:headersFor(probe.url,authorization,config.hosts)});results.push({host:validate(probe.url,config.hosts).hostname,status:response.status,json:!!response.json,resources:Array.isArray(response.json?.resources)?response.json.resources.filter(v=>['search','stream','album','artist'].includes(v)):undefined,capability:'HTTP/JSON reachability only; no authenticated audio/export proof'})}
  catch{results.push({host:(()=>{try{return validate(probe.url,config.hosts).hostname}catch{return 'denied'}})(),status:null,error:'Connection denied, redirected, unavailable or response limit exceeded'})}
 }
 const report={at:new Date().toISOString(),credentialsRead:authorization ? 'explicit stdin header only; no application credentials' : configArg ? 'explicit lab config only; no application credentials' : false,appLaunched:false,normalIsolationChanged:false,results}
 fs.writeFileSync(path.join(root,'last-probe.json'),JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify(report,null,2))
}
module.exports={validate,request,headersFor}
if(require.main===module)main(process.argv.slice(2)).catch(()=>{console.error('Provider lab refused the request. Check opt-in, owner-only config, exact hosts and network access.');process.exitCode=1})
