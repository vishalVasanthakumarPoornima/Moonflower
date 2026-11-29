const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')
const root = path.resolve(__dirname, '..')
const cwd = path.join(root, 'native/audio-output')
const result = spawnSync(process.execPath, [require.resolve('node-gyp/bin/node-gyp.js'), 'rebuild', '--directory', cwd], { cwd: root, stdio: 'inherit' })
if (result.error || result.status !== 0) throw new Error('Native audio bridge build failed. Install the platform C++ build tools and retry.')
const target = path.join(root, 'electron/native')
fs.mkdirSync(target, { recursive: true })
fs.copyFileSync(path.join(cwd, 'build/Release/lokal_audio.node'), path.join(target, `audio-output.${process.platform}-${process.arch}.node`))
// Release DWARF/OSO symbols can retain absolute checkout paths on macOS.
// Strip debugging symbols before copying the bridge into a distributable app.
if (process.platform === 'darwin') {
  const stripped = spawnSync('/usr/bin/strip', ['-S', path.join(target, `audio-output.${process.platform}-${process.arch}.node`)], { stdio: 'inherit' })
  if (stripped.error || stripped.status !== 0) throw new Error('Failed to strip native audio debug symbols')
}
console.log('Prepared native audio output for ' + process.platform + '-' + process.arch)
