// Error/output surfaces must not reveal signed URLs, cookies or authorization headers.
function redact(value) {
  return String(value || '').replace(/(\[DEEPLINK (?:RAW|TOKEN)\])[^\r\n]*/g, '$1 [redacted]').replace(/eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}/g, '[redacted-jwt]').replace(/https?:\/\/[^\s<>"']+/gi, raw => {
    try { const url = new URL(raw); return `${url.protocol}//${url.host}/[redacted-url]` } catch { return '[redacted-url]' }
  }).replace(/\b(Bearer|Basic)\s+[\w.+/=-]+/gi, '$1 [redacted]')
    .replace(/\b(authorization|cookie|set-cookie|password|access_token|refresh_token|api[_-]?key|token)\s*[:=]\s*[^\r\n,;]+/gi, '$1=[redacted]')
}
function diagnostic(value,depth=0) {
  if(depth>6)return '[omitted]'
  if(value instanceof Error)return redact(value.stack || value.message)
  if(typeof value==='string'){try{return diagnostic(JSON.parse(value),depth+1)}catch{return redact(value)}}
  if(Buffer.isBuffer(value))return '[binary omitted]'
  if(Array.isArray(value))return value.map(item=>diagnostic(item,depth+1))
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,require('../security/secrets').isSecretKey(key)?'[redacted]':diagnostic(item,depth+1)]))
  return value
}
module.exports = {redact,diagnostic}
