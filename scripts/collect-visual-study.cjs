// Encode native Electron captures using their measured times, outside Seatbelt.
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const root = path.resolve(__dirname, '../../sandbox')
const logs = path.join(root, 'logs')
const evidence = JSON.parse(fs.readFileSync(path.join(logs, 'phase2-visual-studio.json')))
const capture = JSON.parse(fs.readFileSync(path.join(logs,'visual-capture.json')))
const {recording} = capture
if (capture.runId !== evidence.runId || !capture.completedTransition || !recording) throw Error('No verified capture from the latest run')
if (recording.frameFolder !== 'visual-garden-frames-' + evidence.runId ||
    !/^visual-garden-frames-[0-9a-f-]{36}$/.test(recording.frameFolder)) throw Error('Recording does not match the verified run')
const frames = path.join(logs, recording.frameFolder)
const file = index => "file '" + String(index).padStart(3, '0') + ".jpg'"
const spec = recording.frames.flatMap((time, index, samples) => [
  file(index),
  'duration ' + ((index + 1 < samples.length ? samples[index + 1] - time : 1 / 24)).toFixed(6),
])
spec.push(file(recording.frames.length - 1))
const list = path.join(frames, 'cuts.ffconcat')
fs.writeFileSync(list, 'ffconcat version 1.0\n' + spec.join('\n') + '\n')
const output = path.join(logs, 'moonflower-umbra-garden-' + capture.runId + '.mp4')
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '1', '-i', list, '-ss', String(recording.position),
  '-i', path.join(root, 'music', 'Moonflower visual study.wav'), '-vf', 'scale=1600:-2,fps=24',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', output], {stdio: 'inherit'})
// Remove only the exact numbered intermediates after their MP4 has been encoded.
for (let i = 0; i < recording.frames.length; i++) fs.unlinkSync(path.join(frames, String(i).padStart(3, '0') + '.jpg'))
fs.unlinkSync(list)
fs.rmdirSync(frames)
console.log(output)
