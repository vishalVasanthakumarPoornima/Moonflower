"""Generate original test tones and a FLAC with deliberately bad optional art.
Only the fixed sibling sandbox/music directory is used. No personal audio.
"""
import base64
import hashlib
import json
import math
from pathlib import Path
import struct
import subprocess
import wave

root = Path(__file__).resolve().parents[2] / 'sandbox'
music = root / 'music'
music.mkdir(parents=True, exist_ok=True)
assert music.resolve() == music, 'Symlinked fixture directory refused'
for name, freq in [('Tone A', 440), ('Tone B', 660)]:
    dest = music / (name + '.wav')
    with wave.open(str(dest), 'wb') as wav:
        wav.setparams((2, 2, 44100, 0, 'NONE', 'not compressed'))
        wav.writeframes(b''.join(struct.pack('<hh', *([int(900 * math.sin(2 * math.pi * freq * i / 44100))] * 2)) for i in range(44100 * 12)))
normal = music / 'Normal.flac'
subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(music / 'Tone A.wav'), '-c:a', 'flac', '-metadata', 'title=Generated test tone', '-metadata', 'artist=Lokal development fixtures', str(normal)], check=True)
raw = bytearray(normal.read_bytes())
pos = 4
while True:
    last = bool(raw[pos] & 128)
    length = int.from_bytes(raw[pos+1:pos+4], 'big')
    raw[pos] &= 127
    pos += 4 + length
    if last:
        break
png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4z0AAAAASUVORK5CYII=')
# PICTURE: front cover, missing MIME, empty description, deliberately wrong
# dimensions. Audio frames are copied byte-for-byte from the generated FLAC.
picture = struct.pack('>8I', 3, 0, 0, 9999, 0, 24, 0, len(png)) + png
malformed = music / 'Malformed artwork.flac'
malformed.write_bytes(raw[:pos] + bytes([128 | 6]) + len(picture).to_bytes(3, 'big') + picture + raw[pos:])
assert malformed.read_bytes()[pos+4+len(picture):] == raw[pos:]
manifest = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(music.iterdir()) if p.suffix in ['.wav', '.flac']}
(root / 'logs/fixture-sha256.json').write_text(json.dumps(manifest, indent=2))
print(json.dumps({'generated': list(manifest), 'flacAudioFramesIdentical': True}))
