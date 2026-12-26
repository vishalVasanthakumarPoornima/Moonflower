const { buildActivity, artworkUrl, fallbackArtwork } = require('../discord/activity')
const { createArtworkResolver } = require('../discoveryArtwork')

// Discord needs public image URLs; local files must never be used or uploaded.
const resolveArtwork = createArtworkResolver({ fetchImpl: (...args) => fetch(...args) })

let rpcClient = null
let publication = 'idle'
let sequence = 0
let connectionGeneration = 0
let latestPlayback = null
const artworkCache = new Map()
const artworkPending = new Map()

let keepCommaArtistsCache = null
const { applicationId } = require('../discord/identity.json')
const { createIntegrationRetry } = require('../integrationRetry')
let connectionRequested = false
const retry = createIntegrationRetry(async () => {
  if (!connectionRequested || rpcClient?.user) return false
  return !await tryConnect() && connectionRequested
}, { maximum: 30000 })

function getFirstArtist(artistString) {
  if (!artistString) return null
  
  if (!keepCommaArtistsCache) {
    try {
      const { getDB } = require('./db')
      const db = getDB()
      const setting = db.prepare("SELECT value FROM settings WHERE key = 'keep_comma_artists'").get()
      keepCommaArtistsCache = setting?.value ? JSON.parse(setting.value) : []
    } catch {
      keepCommaArtistsCache = []
    }
  }
  
  const keepComma = new Set([
    'Tyler, The Creator', 'Earth, Wind & Fire', 'Crosby, Stills & Nash',
    'Crosby, Stills, Nash & Young', 'Simon & Garfunkel', 'Emerson, Lake & Palmer',
    'Syd Barrett', 'Pete & Bas', 'Pe & Ne',
    ...keepCommaArtistsCache
  ])
  
  const lower = artistString.toLowerCase().trim()
  for (const known of keepComma) {
    if (lower === known.toLowerCase() || lower.startsWith(known.toLowerCase() + ' ') || lower.endsWith(' ' + known.toLowerCase())) {
      return artistString.trim()
    }
  }
  
  const commaLowerPattern = /,\s+[a-z]/
  if (commaLowerPattern.test(artistString)) {
    return artistString.split(',')[0].trim()
  }
  
  const parts = artistString.split(/,\s+/)
  return parts[0].trim() || artistString
}

function artworkKey(track) {
  return JSON.stringify([track.title, track.artist, track.album, track.album_artist])
}

async function fetchArtwork(track) {
  const artist = getFirstArtist(track.album_artist || track.artist)
  if (!artist) return fallbackArtwork()
  // Album identity can still resolve when a song is unavailable in a catalog.
  if (track.album) {
    const [album] = await resolveArtwork([{ type: 'album', title: track.album, artist }])
    const image = artworkUrl({ artwork_url: album?.image })
    if (image) return image
  }
  const [song] = await resolveArtwork([{ type: 'track', title: track.title, artist: getFirstArtist(track.artist) }])
  return artworkUrl({ artwork_url: song?.image }) || fallbackArtwork(track)
}

async function closeClient(client) {
  if (!client) return
  let timer
  try {
    await Promise.race([
      client.clearActivity(),
      new Promise(resolve => { timer = setTimeout(resolve, 750) }),
    ])
  } catch {} finally { clearTimeout(timer) }
  try {
    await Promise.race([client.destroy(),new Promise(resolve=>{timer=setTimeout(resolve,750)})])
  } catch {} finally { clearTimeout(timer); client.transport?.socket?.destroy() }
}

async function tryConnect() {
  const generation = ++connectionGeneration
  const previous = rpcClient
  rpcClient = null
  await closeClient(previous)
  if (generation !== connectionGeneration) return false
  let client
  let timeout
  try {
    const DiscordRPC = require('discord-rpc')
    client = new DiscordRPC.Client({ transport: 'ipc' })
    rpcClient = client
    const lost = () => {
      if (rpcClient !== client) return
      rpcClient = null
      publication = 'idle'
      client.destroy().catch(() => {})
      if (ready && connectionRequested) retry.run()
    }
    let ready = false
    client.on('disconnected', lost)
    client.on('error', lost)
    await Promise.race([
      client.login({ clientId: applicationId }),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('timeout')), 5000) }),
    ])
    if (generation !== connectionGeneration || rpcClient !== client) {
      await closeClient(client)
      return false
    }
    ready = true
    if (latestPlayback) {
      await publishActivity()
      if (client !== rpcClient) return false
      requestArtwork(latestPlayback.track)
    }
    return true
  } catch {
    if (rpcClient === client) rpcClient = null
    client?.transport?.socket?.destroy()
    try { client?.destroy().catch(()=>{}) } catch {}
    return false
  } finally { clearTimeout(timeout) }
}

async function disconnectRpc() {
  connectionGeneration++
  const client = rpcClient
  rpcClient = null
  await closeClient(client)
}

async function publishActivity() {
  const client = rpcClient
  const playback = latestPlayback
  if (!client?.user || !playback) return
  const ticket = ++sequence
  let timer
  const wait = promise => Promise.race([promise, new Promise((_,reject) => {
    timer = setTimeout(() => reject(Error('Discord did not acknowledge playback')), 5000)
  })])
  if (publication !== 'published') publication = 'pending'
  try {
    // Settings > "Hide When Paused": nothing shown while paused.
    if (!playback.track || (!playback.isPlaying && hideWhenPaused())) {
      await wait(client.clearActivity())
      if (ticket === sequence && client === rpcClient) publication = 'idle'
      return
    }
    const activity = buildActivity(playback.track, playback.isPlaying, {
      receivedAt: playback.at,
      artwork: artworkCache.get(artworkKey(playback.track))?.image || fallbackArtwork(playback.track),
    })
    // The installed discord-rpc helper omits type/status_display_type. Send
    // the documented activity fields directly to get Discord's listening card.
    const result = await wait(client.request('SET_ACTIVITY', { pid: process.pid, activity }))
    if ((result?.application_id && result.application_id !== applicationId) ||
        (result?.type != null && result.type !== 2)) throw Error('Unexpected listening identity')
    if (ticket === sequence && client === rpcClient) publication = 'published'
  } catch {
    if (ticket !== sequence || client !== rpcClient) return
    publication = 'failed'
    rpcClient = null
    // Closing also drops outstanding nonce callbacks on an unresponsive socket.
    client.transport?.socket?.destroy()
    client.destroy().catch(() => {})
    if (connectionRequested) retry.start()
  } finally { clearTimeout(timer) }
}

function hideWhenPaused() {
  try {
    return require('./db').getDB().prepare("SELECT value FROM settings WHERE key = 'discord_hide_paused'").get()?.value === '1'
  } catch {
    return false
  }
}

async function setActivity(track, isPlaying) {
  latestPlayback = { track, isPlaying: !!isPlaying, at: Date.now() }
  if (!rpcClient?.user) return
  await publishActivity()
  requestArtwork(track)
}

function requestArtwork(track) {
  if (!track || artworkUrl(track)) return
  const key = artworkKey(track)
  const cached = artworkCache.get(key)
  const ttl = cached?.image === fallbackArtwork(track) ? 300000 : 86400000
  if ((cached && Date.now() - cached.at < ttl) || artworkPending.has(key)) return
  const lookup = fetchArtwork(track).then(async artwork => {
    if (artworkCache.size >= 200) artworkCache.delete(artworkCache.keys().next().value)
    artworkCache.set(key, { image: artwork, at: Date.now() })
    // Publish current playback, never the track/pause state captured before
    // the lookup. A slow result cannot restore a skipped or cleared song.
    if (latestPlayback?.track && artworkKey(latestPlayback.track) === key) await publishActivity()
  }).catch(() => {}).finally(() => artworkPending.delete(key))
  artworkPending.set(key, lookup)
}

function registerDiscordHandlers(ipcMain, { db, powerMonitor } = {}) {
  const preference = 'discord_auto_connect'
  const save = value => db?.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(preference, value)
  // Keep the existing consent and pause preference. Older saved app IDs and
  // identity switches are ignored, including for users who selected a custom ID.
  if (db?.prepare('SELECT value FROM settings WHERE key = ?').get(preference)?.value === '1') {
    connectionRequested = true
    retry.run()
  }
  powerMonitor?.on('resume', () => { if (!connectionRequested) return; if (rpcClient?.user) publishActivity(); else retry.run() })

  ipcMain.handle('discord:connect', async () => {
    save('1')
    connectionRequested = true
    await retry.run()
    return connectionRequested && !!rpcClient?.user
  })
  ipcMain.handle('discord:setActivity', (_, track, isPlaying) => setActivity(track, isPlaying))
  ipcMain.handle('discord:status', () => {
    const connected = !!rpcClient?.user && ['idle','published'].includes(publication)
    return { connected, reconnecting: connectionRequested && !connected, publication }
  })
  ipcMain.handle('discord:disconnect', async () => {
    publication = 'idle'
    save('0')
    connectionRequested = false
    retry.stop()
    await disconnectRpc()
    return true
  })
}

async function cleanupAndExit(code = 0) {
  try {
    if (rpcClient) {
      try { await rpcClient.clearActivity() } catch {}
      try { rpcClient.destroy() } catch {}
      rpcClient = null
    }
  } catch {}
  process.exit(code)
}

process.on('SIGINT', () => cleanupAndExit(0))
process.on('SIGTERM', () => cleanupAndExit(0))

process.on('uncaughtException', async (err) => {
  try { console.error(err) } catch {}
  await cleanupAndExit(1)
})

process.on('unhandledRejection', async (err) => {
  try { console.error(err) } catch {}
  await cleanupAndExit(1)
})

/**
 * On quitting: clear the status and disconnect, waiting at most `timeoutMs`
 * (Discord otherwise kept showing the last song for a while). Resolves
 * whether or not Discord answered.
 */
function disconnectForQuit(timeoutMs = 1000) {
  connectionRequested = false
  retry.stop()
  if (!rpcClient) return
  let timer
  return Promise.race([disconnectRpc().catch(() => {}), new Promise(resolve => { timer = setTimeout(resolve, timeoutMs) })])
    .finally(() => clearTimeout(timer))
}

module.exports = { registerDiscordHandlers, disconnectForQuit }
