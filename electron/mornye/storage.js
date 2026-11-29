const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

function seal(bytes, key) {
  const nonce = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce)
  return Buffer.concat([nonce, cipher.update(bytes), cipher.final(), cipher.getAuthTag()])
}
function open(bytes, key) {
  if (bytes.length < 28) throw new Error('Invalid encrypted addon data')
  const cipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  cipher.setAuthTag(bytes.subarray(-16))
  return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()])
}
function atomicWrite(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const temp = `${file}.${crypto.randomUUID()}.tmp`
  try { fs.writeFileSync(temp, data, { mode: 0o600, flag: 'wx' }); fs.renameSync(temp, file) }
  finally { try { fs.unlinkSync(temp) } catch {} }
}

// Shown to the user (the Addons page looks for "credential vault" to offer the reset).
const VAULT_UNAVAILABLE = 'Lokal cannot reach the operating-system credential vault (the Keychain on macOS), where it keeps the key for saved addon logins. Restart Lokal and try again. If it keeps happening, use "Reset saved logins" under Settings → Addons, then log in to your addons again.'

const sessionKeys = new Map()
class AddonStorage {
  constructor(root, { platform = process.platform, vault = null } = {}) { this.root = root; this.platform = platform; this.vaultProvider = vault }
  /** Forgets the key and every saved login/setting file, so a new key is made on next use. */
  reset() {
    this.key = null
    sessionKeys.delete(this.root)
    fs.rmSync(path.join(this.root, 'master-key.json'), { force: true })
    this.discardEncrypted()
  }
  discardEncrypted() {
    const data = path.join(this.root, 'data')
    let namespaces = []
    try { namespaces = fs.readdirSync(data) } catch {}
    for (const namespace of namespaces) {
      let files = []
      try { files = fs.readdirSync(path.join(data, namespace)) } catch {}
      for (const file of files) if (file.endsWith('.enc')) fs.rmSync(path.join(data, namespace, file), { force: true })
    }
  }
  /** The OS vault (Electron safeStorage), or null when it can't be used. */
  vault() {
    if (this.vaultProvider) return this.vaultProvider()
    if (!process.versions.electron) return null
    try {
      const safeStorage = require('electron').safeStorage
      return !safeStorage.isEncryptionAvailable() || safeStorage.getSelectedStorageBackend?.() === 'basic_text' ? null : safeStorage
    } catch { return null }
  }
  masterKey() {
    if (this.key) return this.key
    const file = path.join(this.root, 'master-key.json')
    const vault = this.vault()
    if (fs.existsSync(file)) {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!vault) throw new Error(VAULT_UNAVAILABLE)
      let key
      try { key = saved.kind === 'os' ? Buffer.from(vault.decryptString(Buffer.from(saved.value,'base64')), 'base64') : Buffer.from(saved.value,'base64') }
      catch { throw new Error(VAULT_UNAVAILABLE) }
      if (key.length !== 32) throw new Error('Invalid addon credential key')
      // Rewrap the same key. Never discard encrypted records or manufacture a
      // replacement key when an existing OS-vault record cannot be opened.
      if (saved.kind !== 'os') atomicWrite(file,JSON.stringify({kind:'os',value:vault.encryptString(key.toString('base64')).toString('base64')}))
      this.key = key
    } else if (vault) {
      this.key=crypto.randomBytes(32)
      atomicWrite(file,JSON.stringify({kind:'os',value:vault.encryptString(this.key.toString('base64')).toString('base64')}))
    } else {
      // No plaintext key fallback: headless/isolated sessions can work, but
      // logins are intentionally not recoverable after this process exits.
      if(!sessionKeys.has(this.root))sessionKeys.set(this.root,crypto.randomBytes(32))
      this.key=sessionKeys.get(this.root)
    }
    if (this.key.length !== 32) throw new Error('Invalid addon credential key')
    return this.key
  }
  file(namespace, purpose) {
    if (!/^[a-f0-9]{10,64}$/.test(namespace) || !/^[a-z]+$/.test(purpose)) throw new Error('Invalid addon storage namespace')
    return path.join(this.root, 'data', namespace, `${purpose}.enc`)
  }
  derived(namespace, purpose) { return crypto.createHmac('sha256', this.masterKey()).update(`Lokal SpotiFLAC storage v1\0${purpose}\0${namespace}`).digest() }
  read(namespace, purpose) {
    let file = this.file(namespace, purpose)
    const legacy = path.join(this.root, 'data', namespace, 'storage.json')
    if (purpose === 'storage' && !fs.existsSync(file) && fs.existsSync(legacy)) {
      const value = JSON.parse(fs.readFileSync(legacy,'utf8')); this.write(namespace,purpose,value); fs.unlinkSync(legacy)
    }
    if (!fs.existsSync(file)) return Object.create(null)
    const bytes = fs.readFileSync(file)
    const value = JSON.parse(open(bytes, this.derived(namespace, purpose)).toString())
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid addon storage record')
    return value
  }
  write(namespace, purpose, value) {
    const bytes = Buffer.from(JSON.stringify(value))
    if (bytes.length > 5 * 1024 * 1024) throw new Error('Addon storage exceeds 5 MB')
    atomicWrite(this.file(namespace, purpose), seal(bytes, this.derived(namespace, purpose)))
  }
  update(namespace, purpose, key, value, remove = false) {
    const current = this.read(namespace, purpose)
    if (remove) delete current[key]
    else Object.defineProperty(current, key, { value, enumerable: true, writable: true, configurable: true })
    this.write(namespace, purpose, current)
    return { success: true }
  }
}
module.exports = { VAULT_UNAVAILABLE, AddonStorage, seal, open, atomicWrite }
