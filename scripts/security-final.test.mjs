import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
const require=createRequire(import.meta.url),Database=require('better-sqlite3')
const {installSettingsVault,protect,reveal,isSecretKey}=require('../electron/security/secrets')
const {diagnostic}=require('../electron/download/redact')
const key=crypto.randomBytes(32)
const vault={encryptString:s=>{const n=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,n);return Buffer.concat([n,c.update(s),c.final(),c.getAuthTag()])},decryptString:b=>{const c=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString()}}
test('legacy and every later settings write are encrypted, while adapter SQL and INSERT OR IGNORE semantics survive',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lokal-secure-')),file=path.join(dir,'fixture.db');t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 let db=new Database(file);db.exec('CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT)');db.prepare('INSERT INTO settings VALUES(?,?)').run('spotify_sp_dc','fixture-cookie-123')
 installSettingsVault(db,{vault:()=>vault});assert.equal(db.prepare("SELECT value FROM settings WHERE key='spotify_sp_dc'").get().value,'fixture-cookie-123')
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('addons','fixture-signing-key-123')
 db.prepare('INSERT OR IGNORE INTO settings VALUES(?,?)').run('addons','wrong')
 assert.equal(db.prepare("SELECT value FROM settings WHERE key='addons'").get().value,'fixture-signing-key-123')
 db.prepare('UPDATE settings SET value=? WHERE key=?').run('fixture-token-456','spotify_sp_dc')
 db.close();assert.ok(!fs.readFileSync(file).includes(Buffer.from('fixture-cookie-123')))
 db=new Database(file);const raw=db.prepare('SELECT * FROM settings').all();assert.ok(raw.every(r=>!r.value.includes('fixture-')))
 installSettingsVault(db,{vault:()=>vault});assert.equal(db.prepare("SELECT value FROM settings WHERE key='spotify_sp_dc'").get().value,'fixture-token-456');db.close()
})
test('locked vault never falls back to plaintext or resets stored ciphertext',()=>{
 const encrypted=protect('fixture-credential',vault);assert.throws(()=>reveal(encrypted,null),/vault/)
 assert.equal(reveal(encrypted,vault),'fixture-credential')
 const session=protect('session-private',null);assert.ok(!session.includes('session-private'));assert.equal(reveal(session,null),'session-private')
})
test('diagnostics mask nested headers and URL paths, not merely query strings',()=>{
 const result=JSON.stringify(diagnostic({headers:{Authorization:'Bearer private',Cookie:'private'},message:'failure https://example.test/path-token?key=private',error:new Error('token=private')}))
 assert.ok(!result.includes('private'));assert.ok(!result.includes('path-token'))
 for(const k of ['addons','lastfm_auth_token','custom_api_key','yt_cookie_header'])assert.ok(isSecretKey(k))
})

test('provider lab permits exact HTTPS hosts only; no implicit redirects, credentials or private hosts',()=>{
 const {validate}=require('./provider-lab.cjs')
 for(const url of ['http://example.com','https://user:pass@example.com','https://example.com:444/a','https://evil.example.com'])assert.throws(()=>validate(url,['example.com']))
 assert.equal(validate('https://example.com/metadata',['example.com']).hostname,'example.com')
})

test('private DNS addresses are denied before connecting and authentication is never required for public probes',async()=>{
 const {request}=require('./provider-lab.cjs')
 await assert.rejects(request('https://127.0.0.1/',['127.0.0.1']),/Private\/local/)
})

test('lab authorization is confined to one exact reviewed origin',()=>{
 const {headersFor}=require('./provider-lab.cjs'),auth={origin:'https://example.com',name:'Authorization',value:'Bearer fixture-only'}
 assert.deepEqual(headersFor('https://example.com/metadata',auth,['example.com','other.test']),{Authorization:'Bearer fixture-only'})
 assert.deepEqual(headersFor('https://other.test/metadata',auth,['example.com','other.test']),{})
})
test('Last.fm dedicated API masks private credentials and preserves unchanged placeholders',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lokal-lastfm-secure-')),previous=process.env.LOKAL_DATA_DIR
 process.env.LOKAL_DATA_DIR=dir;const module=require('../electron/ipc/db');module.initDB();const db=module.getDB()
 t.after(()=>{db.close();if(previous==null)delete process.env.LOKAL_DATA_DIR;else process.env.LOKAL_DATA_DIR=previous;fs.rmSync(dir,{recursive:true,force:true})})
 const insert=db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)')
 for(const [key,value] of Object.entries({lastfm_api_key:'public-identifier',lastfm_api_secret:'fixture-private-secret',lastfm_session_key:'fixture-private-session'}))insert.run(key,value)
 const handlers={};t.mock.method(globalThis,'setTimeout',()=>0)
 require('../electron/ipc/lastfm').registerLastFmHandlers({handle:(name,fn)=>{handlers[name]=fn}})
 const result=handlers['lastfm:getSettings']();assert.equal(result.apiKey,'public-identifier');assert.equal(result.apiSecret,'••••••••');assert.equal(result.sessionKey,'••••••••')
 handlers['lastfm:saveSettings'](null,{apiSecret:'••••••••',sessionKey:'••••••••'})
 assert.equal(db.prepare("SELECT value FROM settings WHERE key='lastfm_api_secret'").get().value,'fixture-private-secret')
})

test('locked download records cannot auto-resume, auto-trim, retry or overwrite encrypted inputs',t=>{
 const {DownloadManager}=require('../electron/download/manager'),db=new Database(':memory:');t.after(()=>db.close())
 const manager=new DownloadManager();manager.deps={getDB:()=>db};manager.ensureTable()
 const url=protect('https://example.test/audio?token=fixture-private',vault),data=protect(JSON.stringify({opts:{headers:{Authorization:'Bearer fixture-private'}}}),vault)
 db.prepare('INSERT INTO download_jobs(id,kind,url,status,data) VALUES(?,?,?,?,?)').run('locked','single',url,'queued',data)
 t.mock.method(globalThis,'setTimeout',()=>0);manager.init()
 const job=manager.jobs.get('locked');assert.equal(job.credentialsLocked,true);assert.equal(job.status,'error')
 manager.persist(job);manager.trimHistory();assert.ok(manager.retry('locked').error)
 assert.equal(db.prepare("SELECT data FROM download_jobs WHERE id='locked'").get().data,data)
})
test('legacy generic signed download inputs migrate without retaining plaintext in logical queue records',t=>{
 const {DownloadManager}=require('../electron/download/manager'),db=new Database(':memory:');t.after(()=>db.close())
 const manager=new DownloadManager();manager.deps={getDB:()=>db};manager.ensureTable()
 db.prepare('INSERT INTO download_jobs(id,kind,url,status,data) VALUES(?,?,?,?,?)').run('legacy','single','https://example.test/audio?token=fixture-private','done',JSON.stringify({opts:{headers:{Authorization:'Bearer fixture-private'}}}))
 t.mock.method(globalThis,'setTimeout',()=>0);manager.init()
 const row=db.prepare("SELECT * FROM download_jobs WHERE id='legacy'").get();assert.ok(!JSON.stringify(row).includes('fixture-private'))
 assert.equal(manager.jobs.get('legacy').url,'https://example.test/audio?token=fixture-private')
})
test('HTTP addon public secrets are masked and saving the unchanged mask preserves actual source authentication',async()=>{
 const addons=require('../electron/online/addons'),db=new Database(':memory:');try{
 db.exec('CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT)')
 const json=value=>({ok:true,status:200,text:async()=>JSON.stringify(value)})
 const installed=await addons.install(db,'https://fixture.test/manifest.json',{fetchImpl:async()=>json({id:'private-fixture',name:'Fixture',version:'1.0.0',resources:['search','stream'],settings:[{key:'accessToken',secret:true}]})})
 addons.setSettings(db,installed.key,{accessToken:'fixture-private'})
 const publicValue=addons.list(db).find(a=>a.key===installed.key);assert.equal(publicValue.settings.accessToken,'••••••••');assert.ok(!JSON.stringify(publicValue).includes('fixture-private'))
 addons.setSettings(db,installed.key,{accessToken:'••••••••'})
 assert.equal(JSON.parse(db.prepare("SELECT value FROM settings WHERE key='addons'").get().value)[0].settings.accessToken,'fixture-private')
 }finally{db.close()}
})

test('macOS integrations refuse session-only writes when Keychain is unavailable and recover the prior values', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonflower-integration-vault-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const filename = path.join(dir, 'settings.db')
  const fixtures = {
    lastfm_session_key: 'fixture-lastfm-key',
    listenbrainz_token: 'fixture-listenbrainz-key',
    yt_session_cookies: '[{"name":"SAPISID","value":"fixture-session-cookie"}]',
  }
  let unlocked = true
  const open = () => {
    const db = new Database(filename)
    installSettingsVault(db, { vault: () => unlocked ? vault : null, requireDurable: true })
    return db
  }
  let db = open()
  for (const [name, value] of Object.entries(fixtures)) db.prepare('INSERT INTO settings VALUES (?, ?)').run(name, value)
  db.close()
  unlocked = false
  db = open()
  const read = name => db.prepare('SELECT value FROM settings WHERE key = ?').get(name).value
  for (const name of Object.keys(fixtures)) {
    assert.throws(() => read(name), /vault/)
    assert.throws(() => db.prepare('UPDATE settings SET value = ? WHERE key = ?').run('replacement', name), /vault/)
  }
  assert.ok(db.maskedSettings('masked').every(row => row.value === 'masked'))
  unlocked = true
  for (const [name, value] of Object.entries(fixtures)) assert.equal(read(name), value)
  db.close()
})
