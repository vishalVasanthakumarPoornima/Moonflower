# Third-party licenses and source

Moonflower preserves Lokal's MIT license and copyright. Third-party terms apply independently; no proprietary EULA restricts modification, reverse engineering for debugging modifications, or replacing/relinking LGPL libraries.

The app bundles `THIRD_PARTY_NOTICES.txt`, `native-notices.txt`, dependency/version/integrity inventory, corresponding-source manifest and replacement instructions in `Moonflower.app/Contents/Resources/third-party`. Original Electron/Chromium notices remain in the bundle. Hammersmith One retains its SIL OFL 1.1 notice; miniaudio retains its dual public-domain/MIT-0 terms.

The title bar uses GitHub's Octicons 19.19.0 GitHub mark under the MIT license. The notice is bundled as `Octicons-MIT.txt`. [Octicons license](docs/third-party-licenses/Octicons-MIT.txt)

The [beta release](https://github.com/vishalVasanthakumarPoornima/Moonflower/releases/tag/v14.3.1-beta.1) supplies `Moonflower-14.3.1-corresponding-source.tar.gz` beside the DMG, without an account or charge. Moonflower uses FFmpeg under LGPL 2.1 or later and libvips plus other LGPL libraries. The source download includes pinned sources/build recipes/patches, all 33 libvips inputs and 28 matching component versions, the full checksum-verified 357-crate librsvg lockfile superset, native WASM codecs at their gitlink revisions, Electron/Chromium FFmpeg build inputs and LGPL/MPL JavaScript source. Audio test fixtures are omitted where recorded; source/build code is retained.

Eight packages omit standalone licenses. Supplemental notices explicitly reproduce their upstream package declarations, shipped copyright lines and canonical MIT permission text. They do not invent copyright years or pretend to be original upstream LICENSE files. Their native codec dependencies retain separate notices/source. The exact methods and evidence are in [provenance.json](docs/third-party-licenses/provenance.json).

See [source and replacement instructions](docs/third-party-licenses/SOURCE_AND_RELINK.md) and the [SHA-256 source manifest](docs/third-party-licenses/corresponding-source-manifest.json).

Release verification:

```sh
node scripts/collect-third-party.cjs --strict
node scripts/verify-release-compliance.cjs
```

Packaging requires both checks to succeed. New dependencies, native versions or source changes require a fresh inventory and source review; this release's result is not a blanket clearance for later builds.
