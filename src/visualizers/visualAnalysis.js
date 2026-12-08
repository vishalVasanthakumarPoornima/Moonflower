import {getAnalyser} from './audio'

const ranges = [[30, 250], [250, 4000], [4000, 16000]]
let branch, source, data, pcm, limits, users = 0, sampledAt = -Infinity, cached

function detach() {
  if (branch) {
    try { source.disconnect(branch) } catch {}
    branch.disconnect()
  }
  branch = source = data = pcm = limits = cached = null
  sampledAt = -Infinity
}

/** Both immersive views share one unconnected PCM side branch. */
export function acquireVisualAnalysis() {
  users++
  let released = false
  return {
    sample() {
      if (released) return null
      const current = getAnalyser()
      if (current !== source) {
        detach()
        if (!current) return null
        source = current
        branch = source.context.createAnalyser()
        branch.fftSize = 2048
        branch.smoothingTimeConstant = .65
        source.connect(branch)
        data = new Uint8Array(branch.frequencyBinCount)
        pcm = new Float32Array(branch.fftSize)
        limits = ranges.map(range => range.map(hz => Math.min(data.length, Math.max(1, Math.ceil(hz * branch.fftSize / branch.context.sampleRate)))))
      }
      if (!branch || branch.context.state !== 'running') return null
      const now = performance.now()
      if (now - sampledAt < 1000 / 65) return cached
      branch.getByteFrequencyData(data)
      sampledAt = now
      const [bass, mid, high] = limits.map(([from, to]) => {
        let total = 0
        for (let index = from; index < to; index++) total += (data[index] / 255) ** 2
        return to > from ? Math.sqrt(total / (to - from)) : 0
      })
      branch.getFloatTimeDomainData(pcm)
      let power = 0
      for (let index = 0; index < pcm.length; index += 2) power += pcm[index] ** 2
      cached = {data, bands: {bass, mid, high}, rms: Math.sqrt(power / (pcm.length / 2))}
      return cached
    },
    release() {
      if (released) return
      released = true
      users--
      if (!users) detach()
    },
  }
}
