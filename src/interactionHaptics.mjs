// Native IPC rate-limits requests and only pulses after detection + opt-in.
export function installInteractionHaptics(document, bridge) {
  if (!bridge?.hapticsSelection) return () => {}
  const click = event => {
    const control = event.target.closest?.('button, [role="tab"], input[type="checkbox"]')
    if (event.isTrusted && control && !control.disabled && control.getAttribute('aria-disabled') !== 'true' && control.getAttribute('data-skip-haptics') === null) {
      Promise.resolve(bridge.hapticsSelection()).catch(() => {})
    }
  }
  document.addEventListener('click', click)
  return () => document.removeEventListener('click', click)
}
