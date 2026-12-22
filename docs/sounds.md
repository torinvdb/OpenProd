# Sounds

OpenProd ships only sounds that anyone can use for anything, including commercial releases, with no credit required. Everything listed here is CC0 (public domain dedication).

## OpenProd Factory

Made by OpenProd's own code in `src/sounds/` (`factory.ts`, `acoustic.ts`, `electronic.ts`, with the shared DSP in `dsp.ts`). Nothing is stored: every sound is generated on your device from a fixed seed, so it is identical everywhere and costs no download.

**Drums and percussion (105 hits)**

- Electronic: kicks (808, punch, 909, sub, distorted, lo-fi, club), snares, rim, claps, snap, hats, crash, ride, toms, cowbell, clave, woodblock, shaker, congas, tambourine, riser, downlifter, impact, zap.
- 808: short, long and boom kicks, snare and snappy snare, clap, rim, closed and open hats, cymbal, cowbell, three toms, conga, maracas.
- Trap and boom bap: trap hats, snare, layered clap, rim; dusty kick, snare and hat; vinyl crackle.
- Acoustic kit: studio, open and jazz kicks; studio, deep, rimshot and ghost snares; cross stick; three toms; closed, half-open, open and pedal hi-hats; two crashes, splash, china, ride and ride bell. Drums are modelled as struck heads with their real mode ratios; cymbals as bronze partials plus wash.
- Brushes: slap, sweep, tap.
- Folk and hands: foot stomps, hand clap and group claps, knee slap, cajon bass and slap, bongos, djembe bass and slap, frame drum, jingle stick.

**Instruments (51)**

| Group | Instruments |
| --- | --- |
| Guitars | Steel Acoustic, Nylon, 12-String, Lap Steel |
| Folk strings | Banjo, Mandolin, Ukulele, Hammered Dulcimer, Gut Harp, Harp |
| Bass | Upright, Acoustic Bass Guitar, Warm Bass, Sine Sub, Reese, Pluck Bass |
| 808 | 808 Bass, Long, Distorted, Punch, Slide Down |
| Bowed and reeds | Fiddle, Cello, String Section, Accordion, Harmonium |
| Chords and keys | Felt Piano, Reed Electric Piano, Lo-fi Keys, Chord Stab (organ), Chord Stab (saw), Glass Keys, Tine Piano, Drawbar Organ |
| Synths | Super Saw, Saw Lead, Square Lead, Synth Pluck, Bell Pluck, Analog Brass, Soft Lead, Nylon and Bright Plucks |
| Pads | Warm, Dark, Bright, String Pad, Air Pad, Choir |
| Mallets | Mallet, Bell |

Plucked strings are physical models: a tuned string loop, a pick at a set point on the string, extra courses for 12-string and mandolin, and the body resonances of each instrument. Guitars, banjo, mandolin, ukulele, dulcimer, harp, basses and the reed piano have two velocity layers, so a soft touch is darker as well as quieter.

**46 synth presets** for the built-in synth, across 808, bass, lead, chords, keys, pluck, pad and bell/FX.

**15 drum kits:** Synth Kit, 808 Style, 909 Style, Heavy, Lo-fi, Acoustic Studio, Rock Kit, Jazz Brushes, Folk and Hands, Hand Drums, 808 Classic, Trap and Boom Bap from the factory sounds, plus Acoustic and Hand Percussion from VCSL.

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
