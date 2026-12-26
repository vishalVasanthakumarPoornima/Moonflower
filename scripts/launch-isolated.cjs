// Explicit opt-in development launch. Never use `npm run dev` on personal data.
const fs = require('node:fs')
const path = require('node:path')
const { spawn, spawnSync } = require('node:child_process')
const net = require('node:net')
const { needsApp, parentIdentity, launchDevApp } = require('./dev-app-launch.cjs')
if (needsApp(process.argv.slice(2))) {
  launchDevApp(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
  return
}
const responsibleApp = process.argv.includes('--from-dev-app') ? parentIdentity() : null
const project = path.resolve(__dirname, '..')
const root = path.resolve(project, '../sandbox')
if (process.platform !== 'darwin') throw Error('This isolation profile is macOS-only')
for (const dir of ['tmp', 'logs', 'data', 'music']) fs.mkdirSync(path.join(root, dir), { recursive: true })
if (fs.realpathSync(root) !== root || fs.realpathSync(project) !== project) throw Error('Symlinked development roots are not allowed')
const profile = ['-D', `PROJECT=${project}`, '-D', `SANDBOX=${root}`, '-D', `MUSIC=${path.join(root, 'music')}`, '-f', path.join(__dirname, 'dev-isolated.sb')]
// Verify the OS boundary using only a harmless canary we own, never real data.
const canary = path.resolve(project, '../isolation-canary.txt')
fs.writeFileSync(canary, 'development canary')
const check = spawnSync('/usr/bin/sandbox-exec', [...profile, '/bin/cat', canary], { encoding: 'utf8' })
if (check.status === 0 || !/Operation not permitted/.test(check.stderr)) throw Error(`Sandbox read probe failed: ${check.stderr}`)
const write = spawnSync('/usr/bin/sandbox-exec', [...profile, '/usr/bin/touch', canary], { encoding: 'utf8' })
if (write.status === 0 || !/Operation not permitted/.test(write.stderr)) throw Error(`Sandbox write probe failed: ${write.stderr}`)
const musicCanary = path.join(root, 'music/.isolation-canary')
fs.writeFileSync(musicCanary, 'read-only test library')
const musicWrite = spawnSync('/usr/bin/sandbox-exec', [...profile, '/usr/bin/touch', musicCanary], { encoding: 'utf8' })
if (musicWrite.status === 0 || !/Operation not permitted/.test(musicWrite.stderr)) throw Error(`Test music write probe failed: ${musicWrite.stderr}`)
fs.writeFileSync(path.join(root, 'logs/isolation-probes.json'), JSON.stringify({ readDenied: true, writeDenied: true, musicWriteDenied: true, canary }, null, 2))
for(const [name,prefix]of [['Tone A','Orbit A'],['Tone B','Orbit B']])fs.writeFileSync(path.join(root,'music',name+'.lrc'),`[00:00.00] ${prefix} first light\n[00:01.00] ${prefix} lavender sky\n[00:02.00] ${prefix} starlight chorus\n[00:07.00] ${prefix} quiet ending\n`)
const env = Object.fromEntries(['PATH','HOME','USER','LOGNAME','LANG','SHELL'].filter(k => process.env[k]).map(k => [k,process.env[k]]))
Object.assign(env, { TMPDIR: path.join(root, 'tmp'), LOKAL_ISOLATED: '1', LOKAL_SMOKE: process.argv.includes('--smoke') ? '1' : '0' })
// Deliberately do not inherit this switch from the shell or saved settings.
env.LOKAL_HARDWARE_MEDIA_KEYS = process.argv.includes('--hardware-media-keys') ? '1' : '0'
if (env.LOKAL_HARDWARE_MEDIA_KEYS === '1') console.log('Hardware media-key test mode: this development instance will request Play/Pause, Next and Previous until it quits.')
env.LOKAL_SMOKE_RUN_ID = require('node:crypto').randomUUID()
if (responsibleApp) env.LOKAL_DEV_APP_IDENTITY = JSON.stringify(responsibleApp)
const mediaProbe = process.argv.includes('--media-key-probe')
const testMode = process.argv.find(arg => arg.startsWith('--test='))?.slice(7)
if (testMode && !['startup', 'baseline', 'playback', 'flac', 'menubar', 'all', 'scanbench', 'scanprofile', 'track-jump', 'eclipse-activation', 'eclipse-soak', 'audio-boundaries', 'visual-studio', 'ambient', 'ambient-background', 'beta', 'editor', 'library-default', 'interface-before', 'interface', 'interface-restart'].includes(testMode)) throw Error('Unknown integration test mode')
if (['visual-studio', 'ambient', 'ambient-background'].includes(testMode)) require('./visual-music-fixture.cjs')(root)
if (testMode === 'visual-studio') require('./visual-music-fixture.cjs')(root,{filename:'Moonflower quiet study.wav',calm:true})
if (testMode === 'beta') {
  // Sparse, silent 20-minute PCM WAV: no copyrighted media or large source asset.
  const file=path.join(root,'music/Long seek.wav'), samples=1200*8000, header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(36+samples*2,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16)
  header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(8000,24);header.writeUInt32LE(16000,28)
  header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(samples*2,40)
  fs.writeFileSync(file,header);fs.truncateSync(file,44+samples*2)
}
if (testMode) env.LOKAL_TEST_PHASE = testMode
if (['flac', 'all'].includes(testMode)) fs.writeFileSync(path.join(root, 'music/Corrupt.flac'), 'bad')
// macOS rejects nested Seatbelt initialization here. Only this child loses
// Chromium's inner sandbox; the outer filesystem/network boundary is mandatory.
const flags = process.argv.includes('--outer-sandbox-only') ? ['--no-sandbox'] : []
if (!flags.length) throw Error('Use --outer-sandbox-only on this macOS development host')
// Keep our singleton lock in the sandbox, rather than Chromium's OS temp path.
const lock = path.join(root, 'launch.lock')
const lockContents = JSON.stringify({ pid: process.pid, token: env.LOKAL_SMOKE_RUN_ID, appToken: responsibleApp?.token })
try { fs.writeFileSync(lock, lockContents, { flag: 'wx' }) }
catch (error) {
  if (error.code !== 'EEXIST') throw error
  const previous = JSON.parse(fs.readFileSync(lock, 'utf8'))
  try { process.kill(previous.pid, 0); throw Error('An isolated development instance is already running') }
  catch (alive) { if (alive.code !== 'ESRCH') throw alive }
  fs.unlinkSync(lock)
  fs.writeFileSync(lock, lockContents, { flag: 'wx' })
}
let vite, child, stopping = false
function cleanup() {
  if (stopping) return
  stopping = true
  child?.kill('SIGTERM')
  vite?.kill('SIGTERM')
  try { if (JSON.parse(fs.readFileSync(lock, 'utf8')).pid === process.pid) fs.unlinkSync(lock) } catch {}
}
process.on('exit', cleanup)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { cleanup(); process.exit(0) })
function available(port) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(port, '127.0.0.1', () => probe.close(resolve))
  })
}
async function start() {
  // Never attach the test renderer to an unrelated existing server.
  await available(5173)
  await available(19421)
  vite = spawn(process.execPath, [path.join(project, 'node_modules/vite/bin/vite.js'), '--config', 'scripts/vite-isolated.mjs'], { cwd: project, env, stdio: ['ignore', 'pipe', 'pipe'] })
  vite.stderr.on('data', data => process.stderr.write(data))
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Vite startup timed out')), 15000)
    vite.once('error', reject)
    vite.once('exit', code => reject(Error(`Vite exited: ${code}`)))
    vite.stdout.on('data', data => {
      process.stdout.write(data)
      if (String(data).includes('Local:')) { clearTimeout(timer); resolve() }
    })
  })
  vite.on('exit', () => { if (!stopping) { cleanup(); process.exit(1) } })
  child = spawn('/usr/bin/sandbox-exec', [...profile, path.join(project, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ...flags, path.join(__dirname, mediaProbe ? 'media-key-probe.cjs' : 'dev-isolated.cjs')], { cwd: project, env, stdio: 'inherit' })
  child.once('error', error => { console.error(error); cleanup(); process.exit(1) })
  child.on('exit', code => {
    let result = code ?? 1
    if (mediaProbe) {
      try {
        const probe = JSON.parse(fs.readFileSync(path.join(root, 'logs/media-key-probe.json'), 'utf8'))
        if (probe.runId !== env.LOKAL_SMOKE_RUN_ID) throw Error('No fresh media-key probe evidence')
      } catch (error) { console.error(error.message); result = 1 }
    }
    if (testMode) {
      try {
        const state = JSON.parse(fs.readFileSync(path.join(root, `logs/phase2-${testMode}.json`), 'utf8'))
        if (state.runId !== env.LOKAL_SMOKE_RUN_ID || !state.ok) throw Error(state.error || 'No integration evidence from this launch')
      } catch (error) { console.error('Integration failed:', error.message); result = 1 }
    }
    if (env.LOKAL_SMOKE === '1') {
      try {
        const state = JSON.parse(fs.readFileSync(path.join(root, 'logs/ui-smoke.json'), 'utf8'))
        if (state.runId !== env.LOKAL_SMOKE_RUN_ID || !state.text.toLowerCase().includes('moonflower')) throw Error('No UI evidence from this launch')
      } catch (error) { console.error('Smoke failed:', error.message); result = 1 }
    }
    cleanup()
    process.exit(result)
  })
}
start().catch(error => { console.error(error.message); cleanup(); process.exit(1) })
