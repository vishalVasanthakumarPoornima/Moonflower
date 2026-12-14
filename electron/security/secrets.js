'use strict'
const crypto = require('node:crypto')
const PREFIX = 'lokal-secret-v1:'
const sessionKey = crypto.randomBytes(32)
const names = new Set(['addons', 'spotify_sp_dc', 'soulseek_api_key', 'spicylyrics_api_key', 'lastfm_session_key'])
function isSecretKey(key) { return names.has(String(key)) || /cookie|token|password|secret|credential|authorization|signing[_-]?key|api[_-]?key/i.test(String(key)) }
function systemVault() {
  if (process.env.LOKAL_ISOLATED === '1' || process.type !== 'browser') return null
  try { const vault = require('electron').safeStorage; return vault.isEncryptionAvailable() && vault.getSelectedStorageBackend?.() !== 'basic_text' ? vault : null } catch { return null }
}
function protect(value, vault = systemVault()) {
  if (value == null || value === '' || String(value).startsWith(PREFIX)) return value
  if (vault) return PREFIX + 'os:' + vault.encryptString(String(value)).toString('base64')
  const nonce=crypto.randomBytes(12), cipher=crypto.createCipheriv('aes-256-gcm',sessionKey,nonce)
  return PREFIX+'session:'+Buffer.concat([nonce,cipher.update(String(value),'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64')
}
function reveal(value, vault = systemVault()) {
  if (typeof value !== 'string' || !value.startsWith(PREFIX)) return value
  const record = value.slice(PREFIX.length)
  if (record.startsWith('session:')) {
    try { const bytes=Buffer.from(record.slice(8),'base64'),decipher=crypto.createDecipheriv('aes-256-gcm',sessionKey,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(-16));return Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]).toString() } catch { return '' }
  }
  if (!record.startsWith('os:') || !vault) throw Error('Credential vault is locked or unavailable. Reconnect after restoring vault access; saved credentials were not reset.')
  try { return vault.decryptString(Buffer.from(record.slice(3), 'base64')) } catch { throw Error('Credential vault could not decrypt saved credentials; no reset was performed.') }
}
function decryptResult(value, vault) {
  if (typeof value === 'string') return reveal(value,vault)
  if (Array.isArray(value)) return value.map(v => decryptResult(v,vault))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,decryptResult(v,vault)]))
  return value
}
function settingsValue(row, mask, vault) {
  if (row.key === 'lastfm_api_key') {
    try { return reveal(row.value, vault()) } catch { return mask }
  }
  if (row.value?.startsWith(PREFIX + 'session:') && !reveal(row.value, null)) return ''
  return row.value && isSecretKey(row.key) ? mask : row.value
}

function installSettingsVault(db, {
  vault = systemVault,
  scrub = true,
  requireDurable = process.platform === 'darwin' && process.type === 'browser' && process.env.LOKAL_ISOLATED !== '1',
} = {}) {
  const integrationSecret = key => /^(?:lastfm_|listenbrainz_|yt_|ytmusic_)/.test(key)
  const seal = (key, value, storage) => {
    if (!storage && requireDurable && integrationSecret(key)) throw Error('Unlock Moonflower’s credential vault before saving integration credentials.')
    return protect(value, storage)
  }
  const prepare = db.prepare.bind(db)
  db.pragma('secure_delete = ON')
  db.function('lokal_secret', key => Number(isSecretKey(key)))
  db.function('lokal_seal', (key, value) => seal(key, value, vault()))
  db.exec(`CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
    DROP TRIGGER IF EXISTS protect_settings_insert;
    DROP TRIGGER IF EXISTS protect_settings_update;
    CREATE TRIGGER protect_settings_insert AFTER INSERT ON settings
    WHEN lokal_secret(NEW.key) AND NEW.value IS NOT NULL AND NEW.value != '' AND NEW.value NOT LIKE 'lokal-secret-v1:%'
    BEGIN UPDATE settings SET value=lokal_seal(NEW.key, NEW.value) WHERE key=NEW.key; END;
    CREATE TRIGGER protect_settings_update AFTER UPDATE OF value ON settings
    WHEN lokal_secret(NEW.key) AND NEW.value IS NOT NULL AND NEW.value != '' AND NEW.value NOT LIKE 'lokal-secret-v1:%'
    BEGIN UPDATE settings SET value=lokal_seal(NEW.key, NEW.value) WHERE key=NEW.key; END;`)
  const storage = vault()
  const legacy = prepare("SELECT key,value FROM settings WHERE value IS NOT NULL AND value != '' AND value NOT LIKE 'lokal-secret-v1:%'").all().filter(row => isSecretKey(row.key) && (storage || !requireDurable || !integrationSecret(row.key)))
  db.transaction(()=>{ const update=prepare('UPDATE settings SET value=? WHERE key=?');for(const row of legacy) update.run(seal(row.key,row.value,storage),row.key) })()
  if (legacy.length && scrub) { db.pragma('wal_checkpoint(TRUNCATE)'); db.exec('VACUUM'); db.pragma('wal_checkpoint(TRUNCATE)') }
  db.maskedSettings = mask => prepare('SELECT key, value FROM settings').all().map(row => ({
    ...row, value: settingsValue(row, mask, vault),
  }))
  // All existing adapter SQL remains valid. Ciphertexts are unwrapped only on reads
  // through the application connection; raw database/backups contain envelopes.
  db.prepare = sql => {
    const statement = prepare(sql)
    if (!/\bsettings\b/i.test(sql) || !/^\s*(?:SELECT|WITH)/i.test(sql)) return statement
    return new Proxy(statement,{get(target,key){
      const method=target[key]
      if(typeof method!=='function')return method
      if(key==='get'||key==='all')return (...args)=>decryptResult(method.apply(target,args),vault())
      if(key==='iterate')return function*(...args){for(const row of target.iterate(...args))yield decryptResult(row,vault())}
      return method.bind(target)
    }})
  }
  return {migrated:legacy.length}
}
module.exports={PREFIX,isSecretKey,systemVault,protect,reveal,installSettingsVault}
