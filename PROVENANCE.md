# Source and asset provenance

Moonflower independently derives from [Lokal desktop](https://github.com/lokal-music/desktop). Copyright (c) 2026 sipbuu and its MIT license are retained. This is not an official Lokal release.

The public source tree is a reviewed export. A public branch can retain the already-public Lokal upstream history; private development commits remain preserved locally and are excluded from publication. Local history/reports/logs/receipts/caches and personal data are preserved privately and excluded from the export. Export contents are reviewed and scanned separately.

Inherited code/assets retain upstream notices. Names in licenses, protocol identifiers and compatibility keys are intentional. Screenshots show generated tones, owned lyrics and Moonflower artwork, not personal music/accounts. Hammersmith One retains its SIL OFL notice; system fonts are referenced, not redistributed.

The application icon is an original geometric flower and crescent drawn in `public/branding/moonflower-original.svg` during release preparation on 2026-11-28. It uses only SVG geometry and gradients, with no reference image, font, stock art or external graphic. The PNG master, platform icons and web variants are generated from that source by `scripts/generate-moonflower-icons.cjs` and distributed under this repository's MIT license. This replaces the earlier image of unresolved origin; prior local history remains preserved privately.

## Visual Studio

| Material | Source and license | Distribution |
| --- | --- | --- |
| Umbra Garden, Penumbra Passage and Astral Tide | Original procedural vertex and fragment shaders in `electron/eclipse/gpu.js`. Repository MIT license. | No textures, meshes, prerecorded footage, or external shader code bundled. |
| Lyric Studio and ambient overlays | Original DOM, CSS and Canvas presentation in `src/pages/LyricStudio.*` and `electron/ambient/`. Repository MIT license. | System fonts. Timing comes from the existing lyric providers and user files. |
| Moonlit Glass | Original palette and parameters in `visual-packs/moonlit-glass-1.json`. Repository MIT license. | Bounded JSON data. The release catalog records version, exact byte count and SHA-256. |
| Visual QA media | Original generated audio and fixture lyrics in `scripts/visual-music-fixture.cjs` and `scripts/visual-studio-review.cjs`. Repository MIT license. | The generated recordings and private comparison video remain outside the source export. |

Design references reviewed include [The Aesthetics Lyrics](https://github.com/darshanseenivasakumar/theaestheticslyrics), [Song Ambient](https://github.com/rachitkothadia/song-ambient), [MacGlow](https://www.macglow.net/), and the [Three.js bloom example](https://threejs.org/examples/webgl_postprocessing_unreal_bloom.html). The first three projects and Three.js identify MIT terms for their code. The bloom demo credits a separately licensed model. No source or assets from those references are incorporated. Moonflower uses its existing PCM analysis and WebGL2 to keep the new scenes local and independent of provider accounts.

- The 14.4 README images were captured from Moonflower itself using generated fixture audio and lyrics. The reference video and real music libraries are excluded from distribution.
