import {getAnalyser} from './audio'

const ranges = [[30, 250], [250, 4000], [4000, 16000]]
const bandNames = ['bass', 'mid', 'high']
let visualDecks
export function setVisualAudioDecks(decks) { visualDecks = decks }

function createReader(input) {
  let branch, source, bytes, spectrum, pcm, limits, users = 0, sampledAt = -Infinity, cached
  function detach() {
    if (branch) {
      try { source.disconnect(branch) } catch {}
      branch.disconnect()
    }
    branch = source = bytes = spectrum = pcm = limits = cached = null
    sampledAt = -Infinity
  }
  function sample(deck) {
    const current = input(deck)
    if (current !== source) {
      detach()
      if (!current) return null
      source = current
      branch = source.context.createAnalyser()
      branch.fftSize = 2048
      branch.smoothingTimeConstant = .65
      source.connect(branch)
      bytes = new Uint8Array(branch.frequencyBinCount)
      spectrum = new Float32Array(branch.frequencyBinCount)
      pcm = new Float32Array(branch.fftSize)
      limits = ranges.map(range => range.map(hz => Math.min(bytes.length, Math.max(1, Math.ceil(hz * branch.fftSize / branch.context.sampleRate)))))
    }
    if (!branch || branch.context.state !== 'running') return null
    const now = performance.now()
    if (now - sampledAt < 1000 / 65) return cached
    branch.getFloatFrequencyData(spectrum)
    sampledAt = now
    // Keep the existing byte spectrum for the orbit and ambient effects.
    // Eclipse also needs unclipped band power to distinguish louder beats.
    for (let index = 0; index < spectrum.length; index++) {
      bytes[index] = Math.max(0, Math.min(255, (spectrum[index] + 100) * (255 / 70)))
    }
    const bands = {}, decibels = {}
    for (const [band, [from, to]] of limits.entries()) {
      const name = bandNames[band]
      let bytePower = 0, spectralPower = 0
      for (let index = from; index < to; index++) {
        bytePower += (bytes[index] / 255) ** 2
        spectralPower += 10 ** (spectrum[index] / 10)
      }
      const count = Math.max(1, to - from)
      bands[name] = Math.sqrt(bytePower / count)
      decibels[name] = 10 * Math.log10(spectralPower / count)
    }
    branch.getFloatTimeDomainData(pcm)
    let power = 0
    for (let index = 0; index < pcm.length; index += 2) power += pcm[index] ** 2
    cached = {data:bytes, bands, decibels, rms: Math.sqrt(power / (pcm.length / 2)), timestamp: now}
    return cached
  }
  return () => {
    users++
    let released = false
    return {
      sample: deck => released ? null : sample(deck),
      release() {
        if (released) return
        released = true
        users--
        if (!users) detach()
      },
    }
  }
}

const outputReader = createReader(getAnalyser)
// The scene follows the active decoded deck just before its volume control.
// No new path is routed to a device, and ambient lighting keeps the mixed output.
const deckReader = createReader(deck => visualDecks?.[deck])
export function acquireVisualAnalysis({preVolume = false} = {}) {
  return preVolume ? deckReader() : outputReader()
}
