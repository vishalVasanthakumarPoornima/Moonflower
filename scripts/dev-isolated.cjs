// Isolated development harness only. Run through launch-isolated.cjs.
const fs = require('node:fs')
const path = require('node:path')
const { app, session, safeStorage, shell, globalShortcut, BrowserWindow, systemPreferences } = require('electron')
const project = path.resolve(__dirname, '..')
const root = path.resolve(project, '../sandbox')
if (process.env.LOKAL_ISOLATED !== '1' || app.isPackaged) throw Error('Use the isolated launcher')
if (fs.realpathSync(root) !== root || fs.realpathSync(project) !== project) throw Error('Symlinked development roots are not allowed')
for (const [key, dir] of Object.entries({ appData: 'app-data', userData: 'user-data', sessionData: 'session', cache: 'cache', temp: 'tmp', logs: 'logs', crashDumps: 'crashes', downloads: 'downloads', music: 'music', videos: 'videos' })) {
  const target = path.join(root, dir)
  fs.mkdirSync(target, { recursive: true })
  app.setPath(key, target)
}
app.setAppLogsPath(path.join(root, 'logs'))
// electron-log computes its own macOS default, independent of app.getPath.
const log = require('electron-log')
log.transports.file.resolvePathFn = () => path.join(root, 'logs', log.transports.file.fileName || 'development.log')
process.env.LOKAL_DATA_DIR = path.join(root, 'data')
process.env.PORT = '19421'
// Dev startup upstream registers the production URL scheme. Suppress that
// and all installer / credential / external-app actions in this harness.
app.setAsDefaultProtocolClient = () => false
app.removeAsDefaultProtocolClient = () => false
// Chromium's singleton socket uses an OS-selected temporary directory outside
// our write allowlist. The parent launcher holds an exclusive sandbox lock.
const launchLock = JSON.parse(fs.readFileSync(path.join(root, 'launch.lock'), 'utf8'))
if (launchLock.token !== process.env.LOKAL_SMOKE_RUN_ID) throw Error('Missing development launcher lock')
app.requestSingleInstanceLock = () => true
app.setLoginItemSettings = () => { throw Error('Disabled in isolated development') }
const hardwareMediaKeys = process.env.LOKAL_HARDWARE_MEDIA_KEYS === '1'
const mediaEvidence = { runId: process.env.LOKAL_SMOKE_RUN_ID, enabled: hardwareMediaKeys, accessibilityTrusted: systemPreferences.isTrustedAccessibilityClient(false), identity: require('./media-key-identity.cjs').mediaKeyIdentity(require('electron')), events: [] }
const saveMediaEvidence = () => fs.writeFileSync(path.join(root, 'logs/hardware-media-keys.json'), JSON.stringify(mediaEvidence, null, 2))
const mediaKeys = require('./isolated-media-keys.cjs').installMediaKeyPolicy({ app, globalShortcut, enabled: hardwareMediaKeys, record(event) {
  const entry = { ...event, at: new Date().toISOString() }
  mediaEvidence.events.push(entry)
  if (mediaEvidence.events.length > 500) mediaEvidence.events.shift()
  saveMediaEvidence()
  console.log('[isolated media keys]', JSON.stringify(entry))
  if (event.type === 'registration' && !event.ok) console.warn('[isolated media keys] Registration failed. Check Accessibility permission for Lokal Development.app and competing media players. No permissions or other apps were changed.')
  if (event.type === 'command') setTimeout(async () => {
    const win = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith('http://localhost:5173'))
    if (!win) return
    try {
      entry.after = await win.webContents.executeJavaScript(`import('/src/store/player.js').then(({usePlayerStore}) => { const s = usePlayerStore.getState(); return { trackId:s.currentTrack?.id, queueIndex:s.queueIndex, isPlaying:s.isPlaying, progress:s.progress, crossfade:s.crossfade?.mode, transportRevision:s.transportRevision } })`)
      saveMediaEvidence()
    } catch {}
  }, 350)
} })
saveMediaEvidence()
app.on('browser-window-created', (_event, win) => {
  win.on('page-title-updated', event => { event.preventDefault(); win.setTitle('Lokal Development — isolated') })
})
for (const key of ['encryptString', 'decryptString', 'encryptStringAsync', 'decryptStringAsync']) {
  if (key in safeStorage) safeStorage[key] = () => { throw Error('Credential access disabled in isolated development') }
}
for (const key of ['openExternal', 'openPath', 'trashItem']) shell[key] = async () => { throw Error('External filesystem/application action disabled') }
const { autoUpdater } = require('electron-updater')
for (const key of ['checkForUpdates', 'downloadUpdate', 'quitAndInstall']) autoUpdater[key] = () => { throw Error('Updates disabled in isolated development') }
// Upstream embeds an HTTP server listening on all interfaces. Restrict this
// instance to its own loopback port, without changing production code.
const http = require('node:http')
const listen = http.Server.prototype.listen
http.Server.prototype.listen = function (...args) {
  if (Number(args[0]) !== 19421) throw Error('Unexpected development server port')
  args[1] = '127.0.0.1'
  return listen.apply(this, args)
}
const database = require('../electron/ipc/db')
// Upstream initDB resets prefer_media_keys on every open, including the
// second initialization in main.js. Reapply ONLY to this isolated database.
const initDB = database.initDB
database.initDB = (...args) => {
  const result = initDB(...args)
  if (path.resolve(database.getDB().name) !== path.join(root, 'data/lokal.db')) throw Error('Unexpected development database path')
  database.getDB().prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('prefer_media_keys',?)").run(hardwareMediaKeys ? '1' : '0')
  return result
}
database.initDB()
const db = database.getDB()
const roots = { music_folder: 'music', download_root: 'downloads', phone_download_root: 'phone-downloads', cache_root: 'cache' }
for (const [key, dir] of Object.entries(roots)) {
  fs.mkdirSync(path.join(root, dir), { recursive: true })
  db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(key, path.join(root, dir))
}
for (const [key, value] of Object.entries({ music_folders: JSON.stringify([path.join(root, 'music')]), prefer_media_keys: hardwareMediaKeys ? '1' : '0', phone_remote_enabled: '0', auto_update: '0' })) {
  db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(key, value)
}
const evidence = { project, data: database.getStorageDir(), paths: Object.fromEntries(['userData','sessionData','logs','downloads','music','cache','temp'].map(k => [k, app.getPath(k)])), productionCredentials: 'disabled', protocolRegistration: 'disabled' }
fs.writeFileSync(path.join(root, 'logs/isolation-paths.json'), JSON.stringify(evidence, null, 2))
db.close()
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
})
// A bounded, unattended baseline launch. UI interaction tests are a later gate.
if (process.env.LOKAL_TEST_PHASE) {
  require('./phase2-integration.cjs')({ app, root, mediaKeys })
} else if (process.env.LOKAL_SMOKE === '1') {
  app.on('browser-window-created', (_event, win) => {
    win.webContents.on('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const files = ['Normal.flac', 'Malformed artwork.flac'].map(name => require('node:url').pathToFileURL(path.join(root, 'music', name)).href)
          if (files.every(url => fs.existsSync(require('node:url').fileURLToPath(url)))) {
            const decoded = await win.webContents.executeJavaScript(`(async () => {
              const results = [];
              for (const url of ${JSON.stringify(files)}) {
                results.push(await new Promise(resolve => {
                  const audio = new Audio(); audio.muted = true;
                  const timer = setTimeout(() => done({timeout:true}), 5000);
                  const done = result => { clearTimeout(timer); audio.pause(); audio.removeAttribute('src'); audio.load(); resolve({url,...result}); };
                  audio.onerror = () => done({error:audio.error?.code,message:audio.error?.message});
                  audio.onloadedmetadata = async () => {
                    audio.onloadedmetadata = null;
                    try { await audio.play(); setTimeout(() => done({duration:audio.duration,progress:audio.currentTime}), 250); }
                    catch(error) { done({error:error.message}); }
                  };
                  audio.src = url;
                }));
              }
              return results;
            })()`, true)
            fs.writeFileSync(path.join(root, 'logs/decoder-smoke.json'), JSON.stringify(decoded, null, 2))
          }
          const state = await win.webContents.executeJavaScript('({title:document.title, text:document.body.innerText.slice(0,2000), url:location.href})')
          state.runId = process.env.LOKAL_SMOKE_RUN_ID
          fs.writeFileSync(path.join(root, 'logs/ui-smoke.json'), JSON.stringify(state, null, 2))
          fs.writeFileSync(path.join(root, 'logs/ui-smoke.png'), (await win.webContents.capturePage()).toPNG())
        } catch (error) { console.error('Smoke capture:', error.message) }
        app.quit()
      }, 12000)
    })
  })
  setTimeout(() => app.quit(), 45000).unref()
}
require('../electron/main.js')
