// Pure navigation: indexes refer to the supplied displayed order, including duplicates.
export function nextJump(rows, previous, key, now = Date.now()) {
  const active = previous && now - previous.at < 900
  const cycle = active && (key === 'F3' || (previous.query.length === 1 && key.toLocaleLowerCase() === previous.query))
  const query = key === 'F3' ? (active ? previous.query : '') : ((active && !cycle ? previous.query : '') + key.toLocaleLowerCase())
  if (!query) return { query: '', index: -1, at: now }
  const start = cycle ? previous.index + 1 : 0
  for (let offset = 0; offset < rows.length; offset++) {
    const index = (start + offset) % rows.length
    if (String(rows[index]?.title || '').toLocaleLowerCase().startsWith(query)) return { query, index, at: now }
  }
  return { query, index: -1, at: now }
}
