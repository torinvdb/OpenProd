---
name: openprod-dj
description: Prepare and record DJ material with OpenProd - analyse tracks, record a transition between two tracks with auto mix, or script a mix through the DJ API. Use when asked to mix, blend or transition tracks or to prepare a DJ set.
---

# DJ with OpenProd

## A recorded transition from the command line

```sh
npm run build
npm install --no-save playwright-core
npx openprod mix a.wav b.wav --bars 16 -o mix.wav
```

Both files are analysed (BPM, beat grid, key, loudness). Track A plays from `--lead` bars before the blend, the decks lock in sync, and auto mix runs: the new track enters without bass, the bass swaps halfway, the old one is filtered out. It records in real time and prints both tracks' BPM and Camelot key.

Pick pairs that work: tempos within about 6% of each other and keys that are the same or neighbours on the Camelot wheel (4A with 3A, 5A or 4B).

## Scripted mixing in the open studio

```js
const D = window.openprodApi.dj;
await D.load(0, "Night Drive");
await D.load(1, "Second Sun");
D.seekBeat(0, 88 * 4);
await D.record(true);
D.play(0);
D.automix(16);
// wait until D.mixing is null
const mix = await D.record(false);
```

Manual control: `D.sync(deck, true)`, `D.xfader(v)`, `D.eq(deck, "low", -26)`, `D.filter(deck, 0.4)`, `D.hotcue(deck, n)`. Full list in `docs/scripting.md`.

## Preparing a USB stick

USB export needs a person to pick the drive (browser security). Tell the user: DJ view > Export to USB..., then see `docs/library.md` for using it with Rekordbox, Traktor and Serato.
