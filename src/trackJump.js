export const JUMP_TIMEOUT_MS = 1100

export function normalizeJumpTitle(value) {
  return String(value ?? '').normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function jumpIsActive(previous, now = Date.now()) {
  return !!previous?.query && now - previous.at < JUMP_TIMEOUT_MS
}

function matches(titles, query) {
  const exact = [], prefixes = [], substrings = []
  if (!query) return exact
  for (let index = 0; index < titles.length; index++) {
    const title = titles[index]
    if (title === query) exact.push(index)
    else if (title.startsWith(query)) prefixes.push(index)
    else if (title.includes(query)) substrings.push(index)
  }
  return exact.concat(prefixes, substrings)
}

// Indexes refer to the current displayed order, including duplicate occurrences.
// Keep the literal buffer so a space or punctuation can be corrected independently.
export function nextJump(rows, previous, key, now = Date.now(), titles = rows.map(row => normalizeJumpTitle(row?.title))) {
  const base = jumpIsActive(previous, now) ? previous.query : ''
  const cycle = key === 'F3'
  let query = cycle ? base : key === 'Backspace' ? Array.from(base).slice(0, -1).join('') : base + key.toLowerCase()
  let choices = matches(titles, normalizeJumpTitle(query))
  // Retain the quick repeated-initial shortcut only when the longer query has
  // no match. This still allows titles with a real repeated first letter.
  const repeatedInitial = !choices.length && Array.from(base).length === 1 && key.toLowerCase() === base
  if (repeatedInitial) {
    query = base
    choices = matches(titles, normalizeJumpTitle(query))
  }
  if (!choices.length) return {query, index:-1, at:now}
  const previousMatch = cycle || repeatedInitial ? choices.indexOf(previous?.index) : -1
  return {query, index:choices[(previousMatch + 1) % choices.length], at:now}
}
