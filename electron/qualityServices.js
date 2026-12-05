const fs=require('fs'),path=require('path')
const { performance } = require('node:perf_hooks')

function register(ipc,app){
 const db=()=>require('./ipc/db').getDB()
 let native = null
 try {
  if (process.platform === 'darwin') native = require('./native/moonflower-haptics.node')
 } catch {}

 let preference = db().prepare("SELECT value FROM settings WHERE key='haptic_feedback'").get()?.value === '1'
 let last = -Infinity
 const status = () => {
  const detected = !!native?.status().detected
  return { available: !!native, detected, enabled: detected && preference, preference }
 }
 native?.enable(preference)

 ipc.handle('haptics:status', status)
 ipc.handle('haptics:enable', (_, value) => {
  if (typeof value !== 'boolean') throw new TypeError('Haptic Feedback requires a boolean preference')
  if (value && !native) throw new Error('Native feedback is unavailable on this build')
  db().prepare("INSERT OR REPLACE INTO settings VALUES ('haptic_feedback',?)").run(value ? '1' : '0')
  preference = value
  native?.enable(value)
  return status()
 })
 ipc.handle('haptics:selection', () => {
  if (!native || !preference) return false
  const now = performance.now()
  if (now - last < 100) return false
  last = now
  return native.pulse()
 })
 ipc.handle('diagnostics:export',async()=>{const file=path.join(app.getPath('userData'),'Moonflower-diagnostics.json');const report={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,packaged:app.isPackaged,database:db().pragma('quick_check',{simple:true})==='ok'?'ok':'check-failed',counts:{tracks:db().prepare('SELECT COUNT(*) AS n FROM tracks').get().n},haptics:status()};fs.writeFileSync(file,JSON.stringify(report,null,2),{mode:0o600});return report})
}
module.exports={register}
