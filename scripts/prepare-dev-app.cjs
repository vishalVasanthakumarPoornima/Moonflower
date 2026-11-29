// A tiny development launcher, not a packaged or installed Lokal release.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const project = path.resolve(__dirname, '..')
const root = path.resolve(project, '../sandbox')
const bundle = path.join(root, 'apps/Lokal Development.app')
const identifier = 'dev.lokal.isolated'
function prepareDevApp() {
  if (process.platform !== 'darwin') throw Error('Development bundle requires macOS')
  fs.mkdirSync(path.join(root, 'apps'), { recursive: true })
  if (fs.realpathSync(root) !== root || fs.realpathSync(path.join(root, 'apps')) !== path.join(root, 'apps')) throw Error('Symlinked development app location')
  const source = path.join(__dirname, 'dev-app/main.m')
  const config = JSON.stringify({ project, node: process.execPath })
  const fingerprint = crypto.createHash('sha256').update(fs.readFileSync(source)).update(config).update(fs.readFileSync(__filename)).digest('hex')
  const manifest = path.join(root, 'apps/launcher-build.json')
  if (fs.existsSync(bundle) && fs.realpathSync(bundle) !== bundle) throw Error('Symlinked development bundle')
  if (fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).fingerprint === fingerprint) {
    execFileSync('/usr/bin/codesign', ['--verify', '--strict', bundle], { stdio: 'pipe' })
    return bundle
  }
  const macOS = path.join(bundle, 'Contents/MacOS'), resources = path.join(bundle, 'Contents/Resources')
  fs.mkdirSync(macOS, { recursive: true }); fs.mkdirSync(resources, { recursive: true })
  fs.writeFileSync(path.join(resources, 'launch.json'), config)
  fs.writeFileSync(path.join(bundle, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${identifier}</string><key>CFBundleName</key><string>Lokal Development</string><key>CFBundleDisplayName</key><string>Lokal Development</string><key>CFBundleExecutable</key><string>LokalDevelopment</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleVersion</key><string>1</string><key>LSUIElement</key><true/></dict></plist>`)
  execFileSync('/usr/bin/clang', ['-fobjc-arc', '-Wno-incompatible-pointer-types', '-framework', 'Foundation', '-framework', 'ApplicationServices', source, '-o', path.join(macOS, 'LokalDevelopment')], { stdio: 'pipe', env: { ...process.env, CLANG_MODULE_CACHE_PATH: path.join(root, 'clang-cache') } })
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', '--identifier', identifier, '--timestamp=none', bundle], { stdio: 'pipe' })
  execFileSync('/usr/bin/codesign', ['--verify', '--strict', bundle], { stdio: 'pipe' })
  fs.writeFileSync(manifest, JSON.stringify({ fingerprint, bundle, identifier }, null, 2))
  return bundle
}
module.exports = { prepareDevApp, bundle, identifier }
if (require.main === module) console.log(prepareDevApp())
