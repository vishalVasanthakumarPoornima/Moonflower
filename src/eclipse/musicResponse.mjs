const unit = value => Math.max(0, Math.min(1, value))
const follow = (value, target, dt, attack, release) =>
  target + (value - target) * Math.exp(-dt / (target > value ? attack : release))

// Causal envelopes and onset detection. No tempo is assumed for sparse or quiet music.
export function createMusicResponse() {
  let previous, level, slow, fluxFloor, beat, lastOnset, bands
  function reset() {
    previous = null
    level = slow = fluxFloor = beat = 0
    lastOnset = -Infinity
    bands = {bass: 0, mid: 0, high: 0}
  }
  reset()
  return {
    reset,
    update(sample, position) {
      if (!sample) {
        reset()
        return {bands, energy: 0, dynamics: 0, beat: 0, onset: false}
      }
      const {bands: incoming, rms} = sample
      const dt = previous ? Math.max(.005, Math.min(.15, position - previous.position)) : .03
      // Compress absolute PCM level without normalizing a quiet track into a loud one.
      const amplitude = unit((Math.log10(Math.max(.003, rms)) + 2.45) / 1.8)
      level = follow(level, amplitude, dt, .15, .43)
      slow = follow(slow, amplitude, dt, 1.1, 2.6)
      for (const key of Object.keys(bands)) bands[key] = follow(bands[key], incoming[key], dt, .095, .29)
      const flux = previous ? .55 * Math.max(0, incoming.bass - previous.bass) +
        .24 * Math.max(0, incoming.mid - previous.mid) + .21 * Math.max(0, incoming.high - previous.high) : 0
      const onset = amplitude > .22 && position - lastOnset >= .27 && flux > Math.max(.027, fluxFloor * 2.65)
      fluxFloor = follow(fluxFloor, flux, dt, .42, .72)
      beat *= Math.exp(-dt / .24)
      if (onset) {
        lastOnset = position
        beat = Math.max(beat, unit(flux * 4.5) * (.45 + .55 * level))
      }
      previous = {...incoming, position}
      return {bands, energy: level * .65 + slow * .35, dynamics: unit(Math.abs(level - slow) * 2.1), beat, onset}
    },
  }
}
