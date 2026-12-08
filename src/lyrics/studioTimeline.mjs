export function prepareStudioTimeline(result) {
  const lines = Array.isArray(result?.lines) ? result.lines : []
  const readable = lines.filter(line => !line?.gap && typeof line?.text === 'string' && line.text.trim())
  const cues = result?.type === 'synced'
    ? lines.filter(line => Number.isFinite(line?.time) && line.time >= 0).sort((a, b) => a.time - b.time)
    : []
  return { cues, readable, instrumental: !!result?.instrumental }
}

export function studioFrame(timeline, position) {
  const { cues, readable, instrumental } = timeline
  if (instrumental) return { kind: 'instrumental' }
  if (!cues.length) return { kind: readable.length ? 'plain' : 'unavailable', lines: readable }
  let low = 0
  let high = cues.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (cues[mid].time <= position) low = mid + 1
    else high = mid
  }
  const index = low - 1
  const line = cues[index]
  const next = cues[index + 1]
  if (!line || line.gap || typeof line.text !== 'string' || !line.text.trim() || (Number.isFinite(line.end) && position >= line.end)) {
    return { kind: 'gap', next: next?.gap ? undefined : next }
  }
  const words = Array.isArray(line.words) && line.words.length > 0 &&
    line.words.every(word => typeof word?.word === 'string' && Number.isFinite(word.time) &&
      Number.isFinite(word.end) && word.end > word.time) ? line.words : null
  return {
    kind: words ? 'word' : 'line', line, index, words,
    previous: cues[index - 1]?.gap ? undefined : cues[index - 1],
    next: next?.gap ? undefined : next,
    elapsed: Math.max(0, position - line.time),
  }
}

export const wordFill = (word, position) => Math.max(0, Math.min(1, (position - word.time) / (word.end - word.time)))
