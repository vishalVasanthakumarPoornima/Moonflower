const unit = value => Math.max(0, Math.min(1, value))
const follow = (value, target, dt, attack, release) =>
  target + (value - target) * Math.exp(-dt / (target > value ? attack : release))
const ranges = {bass: [-76, -25], mid: [-87, -35], high: [-96, -44]}
const keys = Object.keys(ranges)

export const audiblePCM = sample => Number.isFinite(sample?.rms) && sample.rms >= .00005

// Causal envelopes and onset detection. No tempo is assumed for sparse or quiet music.
export function createMusicResponse() {
  let previous, level, slow, fluxFloor, beat, lastOnset, bands, average
  function reset() {
    previous = null
    level = slow = fluxFloor = beat = 0
    lastOnset = -Infinity
    bands = {bass: 0, mid: 0, high: 0}
    average = null
  }
  reset()
  return {
    reset,
    update(sample, position) {
      if (!audiblePCM(sample)) {
        reset()
        return {bands, energy: 0, dynamics: 0, beat: 0, onset: false}
      }
      const {decibels, rms, timestamp} = sample
      if(previous&&previous.timestamp===timestamp)return {bands, energy: level * .65 + slow * .35,
        dynamics: unit(Math.abs(level - slow) * 2.1), beat, onset:false}
      const dt = previous ? Math.max(.01, Math.min(.15, (timestamp - previous.timestamp) / 1000)) : .03
      // Compress absolute PCM level without normalizing a quiet track into a loud one.
      const amplitude = unit((Math.log10(rms) + 3.52) / 3.12)
      level = follow(level, amplitude, dt, .13, .43)
      slow = follow(slow, amplitude, dt, 1.1, 2.6)
      const incoming = {}
      for (const key of keys) {
        const [floor, peak] = ranges[key]
        incoming[key] = unit(((decibels[key] ?? -Infinity) - floor) / (peak - floor))
      }
      average ||= {...incoming}
      for (const key of keys) {
        average[key] = follow(average[key], incoming[key], dt, 1.65, 2.4)
        const contrast = unit(.47 + (incoming[key] - average[key]) * 2.6)
        const target = incoming[key] * (.57 + .48 * contrast)
        bands[key] = follow(bands[key], target, dt, .12, .33)
      }
      const rise = key => Math.max(0, incoming[key] - previous[key])
      const flux = previous ? (.45 * rise('bass') + .35 * rise('mid') + .20 * rise('high')) * Math.min(1.7,.033/dt) : 0
      const onset = amplitude > .18 && position - lastOnset >= .25 && flux > .012 + fluxFloor * 1.7
      fluxFloor = follow(fluxFloor, flux, dt, .42, .72)
      beat *= Math.exp(-dt / .24)
      if (onset) {
        lastOnset = position
        beat = Math.max(beat, unit((flux - fluxFloor) * 6) * (.42 + .58 * level))
      }
      previous = {...incoming, timestamp}
      return {bands, energy: level * .65 + slow * .35, dynamics: unit(Math.abs(level - slow) * 2.1), beat, onset}
    },
  }
}
