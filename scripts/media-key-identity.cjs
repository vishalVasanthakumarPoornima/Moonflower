const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
function mediaKeyIdentity(electron) {
  let responsibleApp = null
  try { responsibleApp = JSON.parse(process.env.LOKAL_DEV_APP_IDENTITY || 'null') } catch {}
  const bundlePath = path.resolve(process.execPath, '../../..')
  const read = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() } catch (error) { return String(error.stderr || error.message).trim() } }
  return { pid: process.pid, parentPid: process.ppid, execPath: fs.realpathSync(process.execPath), bundlePath,
    bundleId: read('/usr/libexec/PlistBuddy', ['-c', 'Print:CFBundleIdentifier', path.join(bundlePath, 'Contents/Info.plist')]),
    // codesign writes identity to stderr even on success.
    codeSignature: (() => { const { spawnSync } = require('node:child_process'); return spawnSync('/usr/bin/codesign', ['-dv', '--verbose=2', bundlePath], { encoding: 'utf8' }).stderr.trim() })(),
    electronVersion: process.versions.electron, accessibilityTrustedInsideSandbox: electron.systemPreferences.isTrustedAccessibilityClient(false),
    responsibleApp, outerSandbox: process.env.LOKAL_ISOLATED === '1' }
}
module.exports = { mediaKeyIdentity }
