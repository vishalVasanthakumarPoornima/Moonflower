const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),{DatabaseSync}=require('node:sqlite')
const source=fs.readFileSync(path.resolve(__dirname,'../electron/qualityServices.js'),'utf8')
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'moon-touch-')),db=new DatabaseSync(':memory:');db.exec("CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT);CREATE TABLE tracks(id TEXT);INSERT INTO tracks VALUES ('owned');INSERT INTO settings VALUES ('haptic_feedback','1'),('password','DO_NOT_EXPORT'),('music_folder','/private/personal-music')");db.pragma=()=> 'ok';t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true})});function register(native){const handlers=new Map(),module={exports:{}};vm.runInNewContext(source,{module,process:{platform:'darwin',arch:'arm64'},Date,require:id=>id==='./ipc/db'?{getDB:()=>db}:id.startsWith('./native/')?(native||(()=>{throw Error('unsupported')})()):require(id)});module.exports.register({handle:(name,fn)=>handlers.set(name,fn)},{isPackaged:true,getPath:()=>dir,getVersion:()=> 'test-rc'});return {invoke:(name,...args)=>handlers.get(name)(null,...args)}}return {register,db,dir}}
test('feedback can be saved before detection and takes effect when pressure arrives', t => {
 const f = fixture(t)
 f.db.prepare("UPDATE settings SET value='0' WHERE key='haptic_feedback'").run()
 let detected = false, enabled = false, requests = 0
 const native = {
  status: () => ({ detected, enabled }),
  enable: value => { enabled = value },
  pulse: () => { requests++; return detected && enabled },
 }
 const first = f.register(native)
 assert.equal(first.invoke('haptics:status').available, true)
 assert.equal(first.invoke('haptics:selection'), false)
 assert.equal(requests, 0)
 const saved = first.invoke('haptics:enable', true)
 assert.equal(saved.preference, true)
 assert.equal(saved.enabled, false)
 assert.equal(first.invoke('haptics:selection'), false)
 assert.equal(first.invoke('haptics:selection'), false)
 assert.equal(requests, 1)
 const restarted = f.register(native)
 assert.equal(restarted.invoke('haptics:status').preference, true)
 detected = true
 assert.equal(restarted.invoke('haptics:status').enabled, true)
 assert.equal(restarted.invoke('haptics:selection'), true)
 assert.equal(restarted.invoke('haptics:enable', false).enabled, false)
 assert.equal(f.register(native).invoke('haptics:status').preference, false)
 assert.throws(() => restarted.invoke('haptics:enable', 'true'), /boolean/)
 const unsupported = f.register(null)
 assert.equal(unsupported.invoke('haptics:status').available, false)
 assert.throws(() => unsupported.invoke('haptics:enable', true), /unavailable/)
})
test('diagnostics persist an allowlisted private file, excluding stored music roots and secrets',async t=>{const f=fixture(t),service=f.register(null),report=await service.invoke('diagnostics:export');assert.equal(report.database,'ok');assert.equal(report.counts.tracks,1);const file=path.join(f.dir,'Moonflower-diagnostics.json'),text=fs.readFileSync(file,'utf8');assert.equal(fs.statSync(file).mode&0o777,0o600);assert.doesNotMatch(text,/DO_NOT_EXPORT|personal-music|password|music_folder/);assert.deepEqual(Object.keys(JSON.parse(text)).sort(),['arch','counts','database','haptics','packaged','platform','schema','version'].sort());})
