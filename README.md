<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/wordmark-dark.svg">
    <img src="public/wordmark-light.svg" width="360" alt="OpenProd">
  </picture>
</h1>

<p align="center"><strong>Produce it. Mix it. Master it. Play it. Your way.</strong></p>
<p align="center"><a href="https://torinvdb.github.io/OpenProd/">Open the studio</a> · <a href="https://torinvdb.github.io/OpenProd/docs/">Read the guide</a> · <a href="https://torinvdb.github.io/OpenProd/docs/media/openprod-trailer.mp4">Watch the trailer</a></p>

[![OpenProd trailer: a tech house song written, recorded, arranged, mixed, mastered and played on the decks](docs/media/openprod-trailer.webp)](https://torinvdb.github.io/OpenProd/docs/media/openprod-trailer.mp4)

<p align="center"><sub>Every screen is the real app, and the song was made in it. <a href="https://torinvdb.github.io/OpenProd/docs/media/openprod-trailer.mp4">Watch with sound</a> (1:28).</sub></p>

OpenProd is a free, open source music studio in your browser. Start with a beat on your phone or arrange a full track on your laptop. Projects stay in this browser until you export them. No account or runtime packages are required.

[![OpenProd first run with the record, tonearm and five starting choices](docs/media/intro.png)](https://torinvdb.github.io/OpenProd/)

## Choose where to start

| First run | Try this |
| --- | --- |
| **Record a song** | Plug in or use the built-in microphone. Count in, record takes over a loop and keep the best one. |
| **Make a beat** | Tap a Tom step in the playing four-track loop. Undo it or switch to Studio with the notes intact. |
| **Produce a track** | Build Night Drive one layer at a time. Press Listen and queue the next layer for an eight-bar boundary. |
| **Engineer sounds** | Audition a synth, adjust the filter and save a patch. Open All controls for modulation, wavetables and sample layers. |
| **DJ** | Load local tracks, check their grids and cue a mix. A 32-bar blend swaps the bass halfway through. |

[Phone beat grid](docs/media/phone.png) · [Guided build](docs/media/guide.png) · [Song library](docs/media/songs.png) · [Saving and backups](docs/interface.md#saving)

**Start the studio** opens the full workspace. The next visit offers your saved work. Use **Songs** to open, rename, duplicate or export a project with its local samples. To move devices, export a file and import it in the other browser.

## Make a loop and keep it

Under **Songs → Generate music**, choose a genre or save your own rhythm and settings. Randomize the seed to try a variation. Preview a beat, loop, part or hit, then choose **Save to Samples**. In another song, open **Samples → Generated** to play it. Choose **Create new project** when you want editable tracks instead.

| Simple mode | Beat, loop and song generator |
| --- | --- |
| ![Playing a four-track beat](docs/media/beat.png) | ![Generator with genre, seed, rhythm and sample controls](docs/media/generate.png) |

## Inside Studio

![A song on the timeline with the sound browser and editor](docs/media/arrange.png)

Press **Ctrl+K** to find any command, sound or effect. [Make it yours](docs/interface.md#make-it-yours): pick a workspace, choose the views and buttons, move the panels and change every shortcut.

| Sound Design | Recording |
| --- | --- |
| ![Synth filter and patch library](docs/media/synth.png) | ![A recorded vocal with its pitch line](docs/media/recording.png) |
| **Mixer** | **Master** |
| ![Mixer faders, group routing and master level](docs/media/mixer.png) | ![Loudness before and after mastering](docs/media/master.png) |

- [Record](docs/recording.md) voice and instruments. Combine the best parts of several takes, pin words and hits to the beat, and move single notes. The file never changes.
- [Session](docs/session.md) and [Arrange](docs/arrangement.md) share clips. Record notes from the keyboard, draw automation, tempo and time signature changes, or [live code a pattern](docs/live-coding.md).
- [Work together](docs/together.md) on one song from several computers, joined directly, without a server or an account.
- Add an arpeggiator, chords or a scale [before an instrument](docs/instruments.md#note-effects), and [plugins made for browsers](docs/plugins.md).
- [Sound Design](docs/interface.md#sound-design) combines native Web Audio synthesis, drums, samples and ordered effects. The [sound library](docs/sounds.md) includes original procedural sounds and optional CC0 downloads.
- [Mix](docs/mixer.md) tracks through Drums, Bass or Music groups. Compare loudness with a reference in [Master](docs/mastering.md). [Export](docs/export.md) audio, stems, MIDI or a DAWproject file.
- [Night Drive and Second Sun](docs/example-songs.md) are 128-bar progressive tech house arrangements at 128 BPM. Both have 32-bar drum intros and outros.

## Play a set

![Night Drive and Second Sun loaded on the DJ decks](docs/media/dj-mix.png)

[DJ](docs/dj.md) supports local audio, sync, loops, hot cues, EQ, effects and mix recording. Review detected BPM and key, correct the grid or import a desktop collection XML. See [local exchange and provider limits](docs/interface.md#local-connections-and-exchange) before planning a hardware or streaming workflow.

## Appearance and graphics

Use the [theme picker](docs/media/themes.png) to change the look independently of song data. Tempered Glass is the default. The same beat below uses Studio Linen and Signal Terminal. [Appearance and accessibility](docs/themes.md) covers type, density, color vision and reduced motion.

| Studio Linen | Signal Terminal |
| --- | --- |
| ![Warm light beat grid](docs/media/linen.png) | ![Compact dark beat grid](docs/media/terminal.png) |

![Opening choices, instruments, samples and effects drawn from the app](docs/media/ui-icons.svg)

[Record icon](public/icon.svg) · [192 px](public/icon-192.png) · [512 px](public/icon-512.png) · [Maskable](public/icon-maskable.png) · [Wordmark for light](public/wordmark-light.svg) · [Dark](public/wordmark-dark.svg) · [Mono](public/wordmark-mono.svg) · [Social card](public/social.png) · [Brand and screenshots](docs/marketing.md)

## Run it

**In the browser.** Open the hosted site (GitHub Pages, see below). On a phone, use "Add to Home Screen" to install it as an app that works offline.

**As a desktop app.** Download it for [Mac, Windows or Linux](https://github.com/torinvdb/OpenProd/releases/latest). See [first start and how to check a download](docs/install.md#desktop-app).

**On your computer**, with Node.js 20 or newer:

```sh
npx github:torinvdb/OpenProd
```

This builds the studio once and opens it at http://localhost:5170.

**From a clone:**

```sh
git clone https://github.com/torinvdb/OpenProd
cd OpenProd
npm install
npm run dev        # development server with hot reload
npm run build      # production build of the studio and docs in dist/
npx openprod       # serve dist/ on http://localhost:5170
npx openprod doctor
npm run sounds     # export the factory sounds as WAV + SFZ to dist/sounds
node scripts/icons.mjs   # rebuild the SVG icons, wordmarks and interface sheet
```

**With Docker:**

```sh
docker build -t openprod .
docker run --rm -p 5170:5170 openprod
```

### Command line

See the [CLI](docs/cli.md), [scripting API](docs/scripting.md) and [agent guide](docs/agents.md) for automation.

```
npx openprod                 serve the studio and open it
npx openprod --port 8080     pick another port
npx openprod --host          also listen on your network
npx openprod render <song>   render a song or project to WAV, AIFF or FLAC (optionally mastered)
npx openprod mix <a> <b>     record an auto mix from track a into track b
npx openprod bridge          relay OSC to and from the studio
npx openprod doctor          check the setup
```

### Publishing the site

`.github/workflows/pages.yml` builds and publishes the studio and the docs (at `/docs/`) to GitHub Pages on every push to `main`. In the repository settings, set **Pages > Source** to **GitHub Actions** once. Browsers only allow audio worklets and MIDI on https or localhost, so Pages (or any https host) is the way to reach phones and tablets.

## Browser support

Use a current Chromium browser for the automated renderer. Audio decoding, output routing and MIDI depend on the browser and device. Safari lacks Web MIDI. See [installation](docs/install.md) and [integrations](docs/integrations.md).

## Keys

| Key | Action |
| --- | --- |
| Space | Play / stop |
| B | Show or hide the sound browser |
| V | Visualizer |
| Tab (hold) | Sustain, while the keyboard is open |
| 1 to 7 | Session, Arrange, Code, Mixer, DJ, Master, Sound Design |
| A W S E D F T G Y H U J K | Play the selected track like a piano |
| Z / X | Keyboard octave down / up |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo |
| Ctrl+S, Ctrl+O | Save locally, import a project |
| Ctrl+Enter, Ctrl+. | Run, stop code (in the code editor) |

Knobs: drag up and down, scroll, use the arrow keys, Shift for fine control, double-click to reset.

## Live coding in 30 seconds

![Running a pattern in the Code workspace](docs/media/code.png)

```js
stack(
  s("bd*4"),
  s("~ cp ~ cp"),
  s("hh*8").gain("0.6 0.3").degradeBy(0.2)
).every(4, fast(2))
```

```js
n("0 2 4 <6 7>").scale("A3:minor").off(0.25, (p) => p.add(7).gain(0.4))
```

One cycle is one bar. Code tracks are ordinary tracks: they have a mixer strip, effects and sends, and they render into exports. The full list of functions is in the editor's reference panel and in [docs/live-coding.md](docs/live-coding.md).

## Project layout

```
src/core       engine, instruments, effects, automation, project model, controller registry
src/songs      example songs written as code, step by step
src/api.ts     window.openprodApi, the scripting surface
src/pattern    pattern engine and the live coding API
src/dj         deck player, track analysis (tempo, grid, key, loudness, waveform), library, USB and DJ formats
src/master     FFT, loudness (BS.1770), limiter, reference matching
src/io         MIDI, MIDI files, WAV, AIFF, FLAC, ZIP, DAWproject, OSC bridge client
src/sounds     factory sound generators, presets, library catalog, SFZ parser
src/ui         views, widgets, keyboard and themes (plain DOM, no framework)
src/brand.ts   the wordmark, record icon and social card
src/record.ts  animated turntable and tonearm
public         deck audio worklet, service worker, icons, library catalog
bin            command line (serve, render, mix, OSC bridge, doctor)
scripts        docs site builder, sound export, library catalog, icons
test           node:test suites (pattern language, DSP, file formats, bridge)
docs           the user guide (published at /docs/), design notes, media
.claude        skills for AI coding agents (see AGENTS.md)
```

`npm test` runs the test suite. `docs/design.md` explains the architecture and the choices behind it.

## License

MIT. OpenProd was written from scratch. It studies ideas from openDAW, Surge, Strudel, TidalCycles, Mixxx and Matchering, which are GPL or AGPL licensed, but contains none of their code. See [docs/design.md](docs/design.md#prior-art).
