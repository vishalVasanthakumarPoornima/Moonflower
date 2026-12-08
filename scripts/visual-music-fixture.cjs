// Original deterministic PCM used only in the isolated visual review.
const fs = require('node:fs')
const path = require('node:path')

module.exports = (root, {seconds = 32, filename = 'Moonflower visual study.wav', calm = false} = {}) => {
  const rate = 24000
  const samples = rate * seconds
  const buffer = Buffer.alloc(44 + samples * 2)
  buffer.write('RIFF')
  buffer.writeUInt32LE(buffer.length - 8, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(rate, 24)
  buffer.writeUInt32LE(rate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(samples * 2, 40)
  let noise = 16
  const notes = [49, 49, 58.27, 43.65, 49, 65.41, 58.27, 43.65]
  const sine = f => Math.sin(f * Math.PI * 2)
  for (let i = 0; i < samples; i++) {
    const t = i / rate
    const beat = t / .6
    const pulse = (beat % 1) * .6
    const note = notes[Math.floor(beat / 2) % notes.length]
    const bass = (sine(note * t) + .24 * sine(note * t * 2)) * .22 * Math.exp(-pulse * 7)
    const thump = .18 * Math.exp(-pulse * 21) * sine(48 * pulse + 1.4 * (1 - Math.exp(-14 * pulse)))
    const chime = .08 * Math.exp(-pulse * 5) * sine(note * 8 * t + .26 * sine(t * 1.25))
    const pad = .046 * (sine(note * 4 * t) + sine(note * 6 * t)) * (.55 + .45 * sine(t * .17))
    noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0
    const hat = .026 * (noise / 2147483648 - 1) * Math.exp(-(pulse % .3) * 52)
    const fade = Math.min(1, t * 80, (seconds - t) * 2)
    const quietPad = pad * .24 + sine(196 * t + .14 * sine(t * .31)) * .009
    const sound = calm ? quietPad : bass + thump + chime + pad + hat
    buffer.writeInt16LE(Math.round(sound * fade * 32767), 44 + i * 2)
  }
  fs.writeFileSync(path.join(root, 'music', filename), buffer)
}
