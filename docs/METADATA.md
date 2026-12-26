# Editing local files in Moonflower

Choose **Edit info** on a local track, **Edit** on a selection, **Edit album tags** on an album or **Edit tracks in folders** in a folder's context menu. Folder actions include indexed descendants. A selection containing the same recording twice edits its file once. Use **Metadata Check** in the library toolbar to inspect all local files, including those outside the loaded page.

The editor shows the tags currently in each file. A displayed library title or artist can come from a filename, folder, import or artist display preference. A missing embedded field stays empty until you choose a value. Use semicolons between artists, genres or composers. A comma can be part of an artist name. For multi-disc releases set a common album name, album artist and disc total, then number each disc separately. Track and disc totals have separate inputs. Enter a year, year and month or complete calendar date in the release field. A year alone replaces any more precise date.

Mixed fields stay unchanged until edited. Use **Numbering** to arrange tracks before assigning sequential numbers. **Filenames** changes the basename in the current directory only. The extension stays fixed. Automatic renaming starts off. A custom format can contain tokens such as `{disc_num}-{track_num} {artist} - {title}`. Invalid punctuation is replaced in generated names. Existing names, including case collisions on case-insensitive volumes, cannot be overwritten. Rename cycles require an intermediate free name. Matching .lrc, .elrc and .srt sidecars in the same folder follow the file. Independent playlists in external apps may need to be refreshed.

**Metadata Check** reads local tags without saving. Folder variations, nearby names, similar durations and duplicate audio are review hints. Multiple editions or a compilation can legitimately differ. No duplicate is deleted. Proposed values from the library can include inferred metadata. Select only the corrections you want and review the file-by-file preview. Search iTunes explicitly to send the track title and artist to Apple. Choosing a cover stages it for the entire selection. No match is applied automatically.

## File support and recovery

The desktop editor uses the bundled TagLib writer and reads the result separately with music-metadata. Supported fields include title, artists, album, album artist, track and disc numbers and totals, release date or year, genres, composers, label, compilation and front cover. JPEG or PNG artwork is normalized to a JPEG front cover. Other embedded images are checked for preservation.

| Container | Tag format | Notes |
| --- | --- | --- |
| FLAC | Vorbis comments and FLAC pictures | Separate values, ALBUMARTIST, TRACKTOTAL, DISCTOTAL, DATE, LABEL and COMPILATION |
| MP3 | ID3v2, including v2.4 for lists and dates | No new ID3v1 mirror |
| M4A | iTunes atoms | Freeform publisher, multiple values and compilation flags depend on the receiving player |
| WAV | ID3v2 chunk | Some players display only RIFF INFO. Conflicting or unverified edits can be rejected |

Other indexed formats can be inspected where readable. File tagging is refused when no verified writer is available. Read-only files, symbolic links, multiply linked files, volumes without hard links and some nonstandard containers can prevent saving. The editor never transcodes audio. Unchanged encoded audio and core properties are checked on the staged file. An unreadable or mismatched result fails before replacement. Transfer the actual edited file to your other device and refresh its library. Player-specific display and grouping can differ.

**Apply** commits one file at a time. Cancel stops before the next file. A hidden recovery copy named `.moonflower-<id>.bak` stays beside each edited file until the next successful edit or undo. Allow room for the original and a working copy. Reopen Edit Track and use **Review undo** to restore the previous file and name. Changes made in another app after the edit block undo. Keep a separate backup of your collection. If interrupted while committing, Moonflower attempts rollback on startup. Preserve the recovery file if a conflict or offline volume prevents recovery.

## Library-only controls

In 14.4.5 the individual desktop editor attempted in-place writes for title, artist, album, album artist, track number, year, label, genres and artwork. The batch editor changed library records and cached artwork. Clip links and timings, explicit and instrumental flags, audio analysis and playback history were library data. The new local editor uses one verified path for individual and bulk writes. **Moonflower only** keeps the separate library controls available. Legacy batch transformations there change the database only.
