# Third-party licenses and source

Moonflower preserves Lokal's MIT license and copyright. Dependency and asset terms apply independently.

Packaging generates an exact installed production dependency/version/integrity inventory and THIRD_PARTY_NOTICES.txt in Moonflower.app/Contents/Resources/third-party. It includes installed LGPL JavaScript source, supplied build metadata, miniaudio's dual public-domain/MIT-0 license and Hammersmith One's SIL OFL 1.1 notice. Supplemental upstream texts and retrieval provenance are in docs/third-party-licenses.

Electron/Chromium retain their bundled license/notices. Their source/build references, including FFmpeg, are at https://github.com/electron/electron/tree/v44.9.1. Sharp's native libvips bundle includes LGPL, MPL, BSD and other libraries; see the installed @img/sharp-libvips-darwin-arm64 README and versions manifest.

**Public binary distribution gate:** several dependencies omit license texts, and complete native corresponding-source/notice coverage has not been established. Source URLs and package license labels alone are not represented as full compliance. See the launch audit before distributing.

No restriction is imposed on modifying/rebuilding Moonflower or replacing LGPL components; use the README build instructions. Do not publish while a serious redistribution issue remains unresolved.

Run `node scripts/collect-third-party.cjs --strict` to check installed package notice coverage. `build/third-party/missing-notices.json` enumerates unresolved entries; a passing package-notice check would still require separate native corresponding-source and asset-provenance review.

A November 28 source-availability review matched the installed libvips bundle's 28 component versions to the pinned sharp-libvips build recipe and successfully checked all 33 extracted source/patch URLs. See `docs/third-party-licenses/native-source-availability.json` for exact inputs and limitations. This verifies availability, not that a complete corresponding-source distribution or all transitive notices have been assembled. In particular, the MIT labels on the WASM decoder wrappers do not cover their embedded native codecs; upstream explicitly documents separate submodule licensing. The eight missing package notices remain unresolved rather than replaced with guessed copyright or license texts.
