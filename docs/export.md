# Export and formats

All exports are in the folder menu (top left) unless noted.

## Audio

Pick the format once under **Audio format**. It is used by Mixdown, the Master view's Export and the DJ mix recorder.

| Format | Bit depth | Notes |
| --- | --- | --- |
| WAV | 16 or 24 bit | Works everywhere |
| AIFF | 16 or 24 bit | Preferred by some Mac software and CDJs |
| FLAC | 16 or 24 bit | Lossless and about half the size of WAV |

| Export | What you get |
| --- | --- |
| Mixdown | The arrangement, with automation, through a brickwall limiter at the master ceiling |
| Mixdown to DJ library | Same, then analysed and added to the DJ library |
| Stems (zip of WAVs) | One 24-bit WAV per track, for any DAW. The first sample is bar 1, so the tracks line up |

Imports accept WAV, AIFF, FLAC, MP3, AAC/M4A, Ogg and Opus (what your browser can decode, plus AIFF, which OpenProd decodes itself).

## Projects and notes

| Export | Opens in |
| --- | --- |
| Save (`.openprod`) | OpenProd on any device. Plain JSON |
| DAWproject | Bitwig Studio, Studio One, Cubase and others. Tracks, mixer, clips, notes, scenes and the arrangement |
| DAWproject with audio | Same, with rendered stems embedded |
| MIDI file | Any DAW or notation app. The arrangement, one track per track |
| Clip MIDI | From the note editor: one clip as a MIDI file |

**Open** accepts `.openprod`, `.dawproject` and `.mid`.

## DJ formats

Playlists, USB sticks, Rekordbox XML, Traktor NML, Serato crates and M3U are covered in [Library, playlists and USB](library.md).

## From the command line

```sh
npx openprod render night-drive --format flac24 -o night-drive.flac
npx openprod render my-song.openprod --master -14
```

See [Command line](cli.md).
