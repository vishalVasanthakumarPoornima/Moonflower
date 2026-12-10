// One keyboard owner for ordinary typing, independent of listener mount order.
export function typingIsProtected(event, doc = document) {
  const editable = node => node?.isContentEditable || node?.closest?.('input,textarea,select,[contenteditable=""],[contenteditable="true"],[role="textbox"],[role="dialog"],[role="menu"]')
  const interactive = node => node?.closest?.('button,a[href],summary,[role="button"],[role="link"],[role="searchbox"],[role="combobox"],[role="option"],[role="listbox"],[role="menuitem"],[role="tab"],[role="slider"],[role="checkbox"],[role="radio"],[role="switch"]')
  return event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey ||
    editable(event.target) || editable(doc.activeElement) || doc.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]') ||
    (event.key === 'Enter' && (interactive(event.target) || interactive(doc.activeElement) || doc.querySelector('dialog[open]')))
}
export function activeTrackList(event, doc = document, viewport = window) {
  const visible = [...doc.querySelectorAll('[data-track-jump-list]')].filter(node => {
    if (node.closest('[inert],[aria-hidden="true"]') || !node.getClientRects().length || viewport.getComputedStyle(node).visibility === 'hidden') return false
    const rect = node.getBoundingClientRect()
    return rect.bottom > 0 && rect.top < viewport.innerHeight && rect.right > 0 && rect.left < viewport.innerWidth
  })
  const pointed = event.target?.closest?.('[data-track-jump-list]')
  if (visible.includes(pointed)) return pointed
  const focused = doc.activeElement?.closest?.('[data-track-jump-list]')
  if (visible.includes(focused)) return focused
  const primary = visible.find(node => node.hasAttribute('data-track-jump-primary'))
  if (primary) return primary
  // Multiple album sections can be mounted: use the one occupying most of
  // the viewport, preserving DOM order for ties. Offscreen lists never win.
  const area = node => { const r = node.getBoundingClientRect(); return (Math.min(r.bottom, viewport.innerHeight) - Math.max(r.top, 0)) * (Math.min(r.right, viewport.innerWidth) - Math.max(r.left, 0)) }
  return visible.reduce((best, node) => !best || area(node) > area(best) ? node : best, null)
}
