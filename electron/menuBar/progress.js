// Presentation clock only: never writes to the player or sends seek commands.
function createProgressClock() {
  let state = {}, receivedAt = 0, pending = null
  return {
    update(next, now) {
      if (pending && (next.trackToken !== pending.token || now - pending.at > 1200 ||
          (next.sampledAt >= pending.at && Math.abs(next.progress - pending.value) < 0.75))) pending = null
      state = next; receivedAt = now
    },
    seek(value, now) { pending = { value, at: now, token: state.trackToken } },
    position(now) {
      const optimistic = pending && now - pending.at <= 1200
      const base = optimistic ? pending.value : state.progress || 0
      const at = optimistic ? pending.at : state.sampledAt || receivedAt
      const elapsed = state.isPlaying && state.advancing && !state.isBuffering ? Math.min(1, Math.max(0, (now - at) / 1000)) * (state.playbackRate || 1) : 0
      return Math.min(state.duration || 0, Math.max(0, base + elapsed))
    },
  }
}
if (typeof module !== 'undefined') module.exports = { createProgressClock }
else globalThis.MenuBarProgress = { createProgressClock }
