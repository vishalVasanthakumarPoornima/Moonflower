# Moonflower 14.3.0 launch status

Public publication is **blocked**, not completed. No public repository or release URL is claimed.

The candidate targets Apple Silicon and macOS 13+. It includes the appearance-selection fix, corrected packaged icon paths, native runtime modules and Electron 44.9.1, which fixes the certificate advisory affecting the earlier runtime. The 1,600-case Node suite reports 1,590 passes, zero failures and ten optional skips. Final packaged evidence is being collected separately; old receipts are not represented as current acceptance.

Publication gates:

1. Confirm the redistribution provenance of the celestial Moonflower icon.
2. Resolve missing dependency license notices and complete corresponding-source/notice coverage for the bundled native libraries. See THIRD_PARTY.md.
3. Authenticate the intended personal GitHub account, inspect any existing Moonflower repository, then publish only the reviewed source export. Private development history must remain private.

The production npm audit is clear. The full audit retains five moderate findings in development/build tooling, with zero high or critical findings after the runtime/tooling patches. These are point-in-time results, not a security guarantee. See the [official Electron advisory](https://github.com/electron/electron/security/advisories/GHSA-jr5w-w6x2-84p9).

The release is ad-hoc signed and unnotarized. A quarantined-copy assessment on the test host cannot certify normal Gatekeeper behavior: the host reports assessments disabled, a preexisting state not changed by this work. GUI Open Anyway, physical controls, hardware/audio quality and overnight operation are not claimed as automated passes.

See INSTALL.md for ordinary installation steps. No security protections should be disabled, and no quarantine removal is a prerequisite.


November 28 continuation: desktop startup now creates a private API key, closing anonymous access to the network-bound general library/settings HTTP API. The Node behavior regression passes; exact packaged HTTP checks include pairing, scope and revocation. Media Session artwork no longer uses unsupported packaged file URLs. No public push/release is claimed until GitHub authentication and distribution gates are resolved.

The notice collector records eight unresolved package notices: @wasm-audio-decoders/common, @wasm-audio-decoders/flac, @wasm-audio-decoders/ogg-vorbis, ecma-proposal-math-extensions, lazy-val, mpg123-decoder, opus-decoder and register-scheme. Native source/notice coverage also remains unresolved. Candidate packaging is not distribution clearance.

The final isolated DMG-copied full journey passed, including five formats, 20 player/UI checks, 37 Eclipse checks, 66 layout captures, both two-minute soaks and six HTTP security checks. Eight standalone relaunches and read-only settings/duplicate-playlist persistence passed. One earlier soak stop remains unexplained despite successful focused and final reruns; physical listening and longer acceptance remain required. These local results do not remove the publication gates above.
