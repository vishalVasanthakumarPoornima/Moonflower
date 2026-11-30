const fs=require('fs'),path=require('path')
function register(ipc,app){const db=()=>require('./ipc/db').getDB();let native=null,last=0;try{if(process.platform==='darwin')native=require('./native/moonflower-haptics.node')}catch{}
 const status=()=>{const hardware=native?.status();const preference=db().prepare("SELECT value FROM settings WHERE key='haptic_feedback'").get()?.value==='1';return {...hardware,available:!!native,detected:!!hardware?.detected,enabled:!!(hardware?.detected&&hardware?.enabled&&preference),preference}}
 if(native)native.enable(status().preference)
 ipc.handle('haptics:status',status);ipc.handle('haptics:enable',(_,value)=>{if(typeof value!=='boolean'||value&&!native?.status().detected)throw Error('Force Touch hardware has not been detected in this window');db().prepare("INSERT OR REPLACE INTO settings VALUES ('haptic_feedback',?)").run(value?'1':'0');native?.enable(value);return status()});ipc.handle('haptics:selection',()=>{if(Date.now()-last>100){last=Date.now();native?.pulse()}return status()})
 ipc.handle('diagnostics:export',async()=>{const file=path.join(app.getPath('userData'),'Moonflower-diagnostics.json');const report={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,packaged:app.isPackaged,database:db().pragma('quick_check',{simple:true})==='ok'?'ok':'check-failed',counts:{tracks:db().prepare('SELECT COUNT(*) AS n FROM tracks').get().n},haptics:status()};fs.writeFileSync(file,JSON.stringify(report,null,2),{mode:0o600});return report})
}
module.exports={register}
