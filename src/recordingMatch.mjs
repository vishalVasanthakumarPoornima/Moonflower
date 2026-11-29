// Recording identity and source claims are separate evidence. Neither proves provenance.
const norm = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const isrc = value => String(Array.isArray(value) ? value[0] : value || '').replace(/[\s-]/g, '').toUpperCase()
const versions = value => new Set((norm(value).match(/\b(live|remix|remaster(?:ed)?|acoustic|instrumental|karaoke|radio|extended|mono|stereo|clean|explicit)\b/g) || []).map(v => v.startsWith('remaster') ? 'remaster' : v))
export function recordingEvidence(wanted, candidate) {
  const left = versions([wanted?.title, wanted?.version].filter(Boolean).join(' '))
  const right = versions([candidate?.title, candidate?.version].filter(Boolean).join(' '))
  const reasons = []
  if ([...new Set([...left, ...right])].some(v => left.has(v) !== right.has(v))) reasons.push('Release version differs')
  if (wanted?.explicit != null && candidate?.explicit != null && Boolean(Number(wanted.explicit)) !== Boolean(Number(candidate.explicit))) reasons.push('Clean/explicit editions differ')
  const a = isrc(wanted?.isrc), b = isrc(candidate?.isrc)
  const valid = value => /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(value)
  const sameIsrc = valid(a) && valid(b) && a === b
  if (valid(a) && valid(b) && a !== b) reasons.push('ISRC differs')
  const durationKnown = Number(wanted?.duration) > 0 && Number(candidate?.duration) > 0
  const durationDiff = durationKnown ? Math.abs(Number(wanted.duration) - Number(candidate.duration)) : null
  if (durationDiff != null && durationDiff > 3) reasons.push('Duration differs by more than 3 seconds')
  const title = norm(wanted?.title), artist = norm(String(wanted?.artist || '').split(/\s*,\s*/)[0])
  const sameTitle = !!title && title === norm(candidate?.title)
  const sameArtist = !!artist && artist === norm(String(candidate?.artist || '').split(/\s*,\s*/)[0])
  if (!sameTitle || !sameArtist) reasons.push('Title or artist differs')
  return { confidence: reasons.length ? 'conflict' : sameIsrc && durationKnown ? 'high' : sameTitle && sameArtist && durationKnown ? 'medium' : 'low', reasons, sameIsrc, durationKnown, durationDiff }
}
export function losslessClaim(item) {
  const text = [item?.quality, item?.format, item?.codec].filter(Boolean).join(' ').replace(/_/g, ' ')
  if (/\b(mp3|aac|opus|vorbis|ogg)\b/i.test(text)) return 'lossy'
  return /\b(flac|alac|wav|aiff|pcm|lossless|hi[-_ ]?res|cd quality)\b/i.test(text) ? 'claimed lossless' : 'unknown quality'
}
export function candidateLabel(item) {
  const rate = Number(item?.sample_rate || item?.sampleRate)
  const bits = Number(item?.bit_depth || item?.bitDepth)
  return [item?.format || item?.codec || item?.quality, rate > 0 ? `${rate / 1000} kHz` : 'sample rate unknown', bits > 0 ? `${bits}-bit` : 'bit depth unknown', losslessClaim(item), 'provenance unverified'].filter(Boolean).join(' · ')
}
