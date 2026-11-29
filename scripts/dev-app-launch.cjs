const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { prepareDevApp, bundle, identifier } = require('./prepare-dev-app.cjs')
const logs = path.resolve(__dirname, '../../sandbox/logs')
const forwarded = new Set(['--hardware-media-keys', '--media-key-probe', '--smoke', '--test=all', '--test=menubar', '--test=playback', '--test=flac', '--test=startup'])
const needsApp = args => args.includes('--hardware-media-keys') && !args.includes('--from-dev-app')
function parentIdentity() {
  const identity = JSON.parse(fs.readFileSync(path.join(logs, 'dev-app-identity.json'), 'utf8'))
  if (identity.token !== process.env.LOKAL_DEV_APP_TOKEN || identity.pid !== process.ppid || identity.bundleId !== identifier || identity.bundlePath !== bundle) throw Error('Unverified development app parent')
  return identity
}
async function launchDevApp(args) {
  const app = prepareDevApp(), token = randomUUID()
  console.log(`Opening ${app} through LaunchServices.\nConsole: ${path.join(logs, 'dev-app-console.log')}\nAccessibility permission belongs to Lokal Development, not Electron or Terminal.`)
  const child = spawn('/usr/bin/open', ['-n', '-W', app, '--args', `--launch-token=${token}`, ...args.filter(arg => forwarded.has(arg))], { stdio: 'inherit' })
  // Ctrl+C from the original Terminal still stops only this launch's player.
  const stop = () => {
    try {
      const identity = JSON.parse(fs.readFileSync(path.join(logs, 'dev-app-identity.json'), 'utf8'))
      const lock = JSON.parse(fs.readFileSync(path.resolve(logs, '../launch.lock'), 'utf8'))
      if (identity.token === token && lock.appToken === token) process.kill(lock.pid, 'SIGTERM')
    } catch {}
  }
  process.on('SIGINT', stop); process.on('SIGTERM', stop)
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve) })
  process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop)
  if (code !== 0) throw Error(`LaunchServices open exited ${code}`)
  const result = JSON.parse(fs.readFileSync(path.join(logs, 'dev-app-result.json'), 'utf8'))
  if (result.token !== token) throw Error('Missing completion from this development launch')
  process.exitCode = result.exitCode
}
module.exports = { needsApp, parentIdentity, launchDevApp }
