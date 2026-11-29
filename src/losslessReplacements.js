import { recordingEvidence, losslessClaim } from './recordingMatch.mjs'
// "Get it in lossless": finding a higher-quality copy of a library song on
// your addon sources, for one song (LosslessModal) or several at once
// (BulkLosslessModal).

import { canGetLossless } from './quality.js'
import { differentDuration } from './ghostDownloads.js'

/** Closest to the song first: same title and artist, near its length, marked lossless. */
export function rankReplacements(track, items) {
  const confidence = { high: 3, medium: 2, low: 1, conflict: 0 }
  return items.filter(item => !item.preview && losslessClaim(item) !== 'lossy' && recordingEvidence(track,item).confidence !== 'conflict')
    .sort((a,b) => confidence[recordingEvidence(track,b).confidence] - confidence[recordingEvidence(track,a).confidence] || Number(losslessClaim(b) === 'claimed lossless') - Number(losslessClaim(a) === 'claimed lossless'))
}

/** The addon sources that can be searched now, and those that need setting up first. */
export async function replacementSources(client) {
  const providers = await Promise.resolve(client.onlineProviders?.()).catch(() => null)
  const addons = (Array.isArray(providers) ? providers : []).filter(provider => provider.addon || provider.id === 'mono')
  return { usable: addons.filter(provider => !provider.needsSetup), setup: addons.filter(provider => provider.needsSetup) }
}

/** Each source's best matches for the song: [{ source, items, error? }]. */
export function searchReplacements(track, sources, client, { limit = 3 } = {}) {
  const query = [String(track.artist || '').split(/\s*,\s*/)[0], track.title].filter(Boolean).join(' ')
  return Promise.all(sources.map(async source => {
    try {
      const response = await client.onlineSearch(query, source.id)
      if (response?.error) throw new Error(response.error)
      const rows = Array.isArray(response) ? response : response?.results || []
      return { source, items: rankReplacements(track, rows.map(item => ({ ...item, provider: item.provider || source.id }))).slice(0, limit) }
    } catch (error) { return { source, items: [], error: error.message } }
  }))
}

/** The songs that can be upgraded, and how many of the others were left out. */
export function losslessCandidates(tracks) {
  const seen = new Set()
  const eligible = []
  let skipped = 0
  for (const track of tracks || []) {
    if (!track || seen.has(String(track.id))) continue
    seen.add(String(track.id))
    if (canGetLossless(track)) eligible.push(track)
    else skipped++
  }
  return { eligible, skipped }
}

/**
 * The one replacement to suggest from every source's ranked matches: the
 * recording evidence first, then duration/format and stable source order.
 * Only matching ISRC and duration plus a lossless claim are preselected.
 */
export function bestReplacement(track, groups) {
  const options = []
  ;(groups || []).forEach((group, sourceIndex) => {
    ;(group.items || []).forEach((item, rank) => options.push({ item, source: group.source, sourceIndex, rank }))
  })
  if (!options.length) return null
  // 2: both lengths known and close; 1: one isn't known; 0: they differ.
  const known = value => Number.isFinite(Number(value)) && Number(value) > 0
  const length = option => !known(track?.duration) || !known(option.item.duration) ? 1 : differentDuration(track, option.item) ? 0 : 2
  const lossless = option => losslessClaim(option.item) === 'claimed lossless'
  const confidence = option => ({high:3,medium:2,low:1,conflict:0})[recordingEvidence(track,option.item).confidence]
  const preferred = option => /flac|alac/i.test([option.item.quality,option.item.format,option.item.codec].join(' ')) ? 1 : 0
  options.sort((a, b) => (confidence(b) - confidence(a)) || (length(b) - length(a)) || (lossless(b) - lossless(a)) || (preferred(b) - preferred(a)) || (a.rank - b.rank) || (a.sourceIndex - b.sourceIndex))
  const best = options[0]
  const evidence = recordingEvidence(track, best.item)
  // Source claims are never promoted to verified audio provenance.
  return { item: best.item, source: best.source, lengthDiffers: length(best) === 0, lengthUnknown: length(best) === 1, evidence, checked: evidence.confidence === 'high' && lossless(best) }
}
