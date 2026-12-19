# Sounds

OpenProd ships only sounds that anyone can use for anything, including commercial releases, with no credit required. Everything listed here is CC0 (public domain dedication).

## OpenProd Factory

Made by OpenProd's own code in `src/sounds/factory.ts`. Nothing is stored: every sound is generated on your device from a fixed seed, so it is identical everywhere and costs no download.

- **34 drum hits:** kicks (808, punch, 909, sub, distorted, lo-fi), snares, rim, claps, snap, hats, crash, ride, toms, cowbell, clave, woodblock, shaker, congas, tambourine, riser, downlifter, impact, zap.
- **15 instruments:** glass keys, tine piano, drawbar organ, nylon and bright plucks, harp, mallet, bell, warm bass, sine sub, analog brass, soft lead, string pad, air pad, choir.
- **28 synth presets** across bass, lead, keys, pluck, pad and bell/FX.
- **7 drum kits** built from the hits above and from VCSL percussion.

To use them in another DAW:

```sh
npm run sounds
```

This writes `dist/sounds/OpenProd Factory/` with 24-bit 48 kHz WAV one-shots and an SFZ file per instrument, about 32 MB. Any SFZ player, such as sfizz or Sforzando, can open them, and the WAV files drop into any sampler.

## Versilian Community Sample Library (VCSL)

[VCSL](https://github.com/sgossner/VCSL) by Versilian Studios is a large, CC0 orchestral and world instrument library. OpenProd lists 78 of its pitched instruments (pianos, harpsichords, organs, mallets, strings, winds, brass, guitars and more) and 328 one-shots (drums and percussion).

- The catalog in `public/library/vcsl.json` is built by `scripts/vcsl-catalog.mjs` and pinned to one commit, so files never change under you.
- Samples are fetched from `raw.githubusercontent.com` the first time you load an instrument, then cached in the browser (IndexedDB) and work offline. The browser shows the download size of each instrument. "Lite" mode keeps one velocity layer for phones and slow connections.
- Loading a VCSL sound is the only time OpenProd contacts another server. Nothing about you is sent, only the file request.
- VCSL names its octaves one higher than OpenProd (C3 = MIDI 60). The catalog corrects this, and every instrument was checked by measuring the pitch of a sample.

## Your own sounds

- **Samples:** Browser > Samples > Import, or drop audio onto a drum pad. They stay on your device.
- **SFZ instruments:** Browser > Packs and import > Import SFZ folder. Pick the folder that holds the `.sfz` file and its samples. OpenProd reads regions, key ranges, root keys and velocity ranges, which covers most free SFZ libraries.

## What we left out, and why

Some popular free libraries carry a license that asks for credit (CC-BY) or forbids some uses. OpenProd does not bundle or stream them, so nothing you make with the built-in sounds carries any condition. You can still import them yourself as SFZ.

| Library | License | Status |
| --- | --- | --- |
| VCSL | CC0 | Included |
| OpenProd Factory | CC0 | Included |
| Freepats Upright Piano KW | CC0 | Import as SFZ (ships as .7z) |
| Salamander Grand Piano | CC-BY 3.0 | Import as SFZ yourself |
| Yamaha Disklavier (YDP) | CC-BY 3.0 | Import as SFZ yourself |
