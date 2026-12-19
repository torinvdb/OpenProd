# Library, playlists and USB

The DJ library holds your tracks with their analysis, cues and playlists. It lives in your browser's storage, so it works offline and nothing leaves your device.

## Import

| From | How |
| --- | --- |
| Audio files | **Import audio**, or drop files onto the library |
| A folder or USB stick | **Import USB or folder...** Audio files, plus any M3U playlists, Serato crates and Rekordbox XML found on it |
| A Rekordbox collection | **Import Rekordbox XML** updates BPM, grid, key and cues for tracks you already imported, matched by file name |
| The studio | **Mixdown to DJ library** in the folder menu, or **Send to DJ library** in Master |
| A recorded mix | **To library** after recording |

Formats: WAV, AIFF, FLAC, MP3, AAC/M4A, Ogg and Opus. The same file is not imported twice.

## Analysis

Every track is analysed when it is imported, in the background:

| Value | Shown as |
| --- | --- |
| Tempo and beat grid | BPM column, grid on the waveform |
| Key | Camelot code (for example 4A) and the key name. Rows in key with the playing track are highlighted |
| Loudness | Integrated LUFS column, so you can match levels before you mix |
| Format | File type column |
| Waveform | Three-band colors on the decks |

Sort by any column. Search by title or artist.

## Playlists

- The **+** next to Playlists creates one. Drag tracks onto a playlist to add them, or use the **+ List** menu on a row.
- Double-click a playlist to rename it. **Delete this playlist** removes the list, not the tracks.
- Click a playlist to show only its tracks. **All tracks**, **Fits the playing deck** (in key) and **Recently added** are built-in views.

## Export to a USB stick

**Export to USB...** writes your library to a drive or folder in a layout other DJ software can read:

```
OpenProd/Music/Artist - Title.wav       the audio
OpenProd/Playlists/<playlist>.m3u8      one M3U per playlist
OpenProd/rekordbox.xml                  Rekordbox collection with BPM, grid, key, cues
OpenProd/collection.nml                 Traktor collection
_Serato_/Subcrates/OpenProd%%<name>.crate   Serato crates
```

Chrome and Edge write straight to the drive you pick. Other browsers download a zip with the same layout; unzip it onto the stick.

### Using the stick with other software

| Software | What to do |
| --- | --- |
| Rekordbox | Preferences > Advanced > rekordbox xml: pick `OpenProd/rekordbox.xml`. The playlists appear under rekordbox xml. Export to the stick from Rekordbox for CDJs |
| Traktor | Import `OpenProd/collection.nml` (File > Import Collection) |
| Serato DJ | Plug in the stick. The crates appear in the sidebar |
| Engine DJ, VirtualDJ, djay, Mixxx | Import the M3U playlists or the Rekordbox XML |

Pioneer CDJs read their own database, which only Rekordbox writes. Go through Rekordbox with the XML above for CDJs.

## Export without a stick

The **Rekordbox XML**, **Traktor NML** and **M3U playlist** buttons export the current view. Set **Music folder** to where the files live on your computer first, because other apps need real file paths and browsers do not reveal them.
