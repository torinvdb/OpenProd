# Scripting API

Everything in OpenProd can be driven from JavaScript through `window.openprodApi`. Use it from the browser console, from a bookmarklet, from a test runner such as Playwright, or from an AI agent that controls a browser.

Open the studio, press **Start the studio**, then open the browser console (F12).

```js
const A = window.openprodApi;
A.songs();                       // example songs and their steps
A.song("night-drive");           // open a finished song
A.play(56 * 4);                  // play from bar 57 (beats are counted from 0)
A.stop();
```

## Project

| Call | What it does |
| --- | --- |
| `project()` | The live project object. Change it, then call `changed()` |
| `changed()` | Rebuild audio after you edit the project object |
| `load(projectOrJson)` | Replace the project |
| `save()` | The project as a JSON string |
| `view(name)` | `"session"`, `"arrange"`, `"code"`, `"mix"`, `"dj"` or `"master"` |
| `play(fromBeat?)`, `stop()` | Transport |
| `tempo(bpm)` | Set the tempo |
| `tempoMap(points)` | Tempo changes: `[{ beat: 32, bpm: 90 }, { beat: 48, bpm: 120 }]`. With `glide: true` on a point, the tempo moves evenly from it to the next one |
| `signatures(changes)` | Time signature changes: `[{ bar: 8, sig: [3, 4] }]`, with bars counted from 0. `project().sig` is the first one |
| `noteEffects(track, list)` | Note effects of a track: `[{ type: "chord" }, { type: "arp", p: { rate: 0.25 } }]` |
| `scene(n)` | Launch scene n (from 0) |
| `arrangement(on)` | Play the arrangement (`true`) or the session (`false`) |
| `automationTargets(track?)` | What can be automated and the ranges. With a track name, the settings of its effects too |
| `addAudio(blob, { track, beat, name })` | Put an audio file on the timeline. The track is made if it is missing |

The project format is plain JSON: tracks with an instrument, effects, mixer values, clips (`slots`, one per scene), arrangement placements (`lane`, in beats) and automation (`auto`, a list of `{ target, points: [[beat, value], ...] }`). See `src/core/project.ts` for the exact types.

### Example: add a filter sweep to a track

```js
const A = window.openprodApi;
const p = A.project();
const bass = p.tracks.find((t) => t.name === "Bass");
bass.auto = [{ target: "filter", points: [[0, -0.8], [64, 0]] }];
A.changed();
A.arrangement(true);
A.play(0);
```

## Songs

| Call | What it does |
| --- | --- |
| `songs()` | `[{ id, name, about, steps }]` |
| `song(id, { guided })` | Open a song finished, or start its guided build |
| `buildProject(id)` | The finished project object without opening it |

## Rendering

| Call | What it does |
| --- | --- |
| `render({ beats?, master?, ceiling? })` | Render the arrangement to an `AudioBuffer`. With `master` (a LUFS target such as `-14`) it is also mastered; otherwise it goes through a brickwall limiter |
| `measure(buffer)` | `{ lufs, truePeakDb, seconds }` |
| `encode(buffer, format)` | Bytes of a `wav16`, `wav24`, `aiff16`, `aiff24`, `flac16` or `flac24` file |
| `base64(bytes)` | For moving bytes out of a headless browser |
| `samples()` | Wait until every sample the project uses is loaded |

```js
const A = window.openprodApi;
A.song("second-sun");
const b = await A.render({ master: -9 });
console.log(A.measure(b));
const bytes = A.encode(b, "flac24");
```

## DJ

`openprodApi.dj` drives the decks. Decks are `0` (A) to `3` (D).

| Call | What it does |
| --- | --- |
| `tracks()`, `playlists()` | Library rows. New track imports include `firstBeat` in seconds and `keySource` (`score-tag`, `embedded`, `audio`, `imported` or `manual`). Older rows may lack a source. |
| `importFiles(files)` | Import local files serially. The promise waits for playback to stop before processing queued files. |
| `addBuffer(buffer, title, artist?)` | Add rendered audio to the library |
| `newPlaylist(name, ids?)` | Create a playlist |
| `decks(2 \| 4)` | Use two or four decks. Loading deck 2 or 3 turns on four |
| `load(deck, titleOrId)` | Load a track |
| `play(deck)`, `pause(deck)` | Transport (play uses auto sync) |
| `seekBeat(deck, beat)` | Jump to a beat of the grid |
| `sync(deck, on)`, `master(deck)` | Sync lock and master deck |
| `xfader(0..1)`, `fader(deck, 0..1)` | Crossfader and channel fader |
| `side(deck, "left" \| "center" \| "right")` | Crossfader side, with four decks |
| `eq(deck, "low" \| "mid" \| "high", dB)` | EQ, -26 dB is a kill |
| `filter(deck, -1..1)` | One-knob filter |
| `hotcue(deck, n)` | Set or jump to hot cue n (from 0) |
| `automix(bars, targetBeat?)` | Blend into a loaded deck on the other side of the crossfader from the next phrase. The CLI supplies an absolute outgoing beat for the outro. |
| `mixing` | Current auto mix state, or `null` |
| `state()` | Deck track, playing, BPM, sync, beat and `launch`. During auto mix, wait for the incoming worklet acknowledgment before comparing positions. Its `scheduled` and `actual` values are audio frames. |
| `record(on)` | Start or stop the mix recorder. Returns the last recording |

### Example: a 16 bar mix, recorded

```js
const D = window.openprodApi.dj;
await D.load(0, "Night Drive");
await D.load(1, "Second Sun");
D.seekBeat(0, 88 * 4);
await D.record(true);
D.play(0);
D.automix(16);
// ...when D.mixing is null again:
const mix = await D.record(false);
```

## Controls

`openprodApi.controls.ids()` lists every control a MIDI controller can move, with Mixxx-style names. `controls.set(id, value)` moves one (0..1 for knobs, 1 then 0 for a button press).

```js
window.openprodApi.controls.set("[Channel1].play", 1);
window.openprodApi.controls.set("[Master].crossfader", 0.5);
```

## Other handles

`window.openprod` is the app object itself (engine, project, render functions). It is handy for debugging but not a stable API; prefer `openprodApi`.
