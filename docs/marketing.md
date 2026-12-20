# Launch kit

Copy and plans for announcing OpenProd. Media lives in [media/](media/).

## One-liners

- A whole music studio in a browser tab. Free and open source.
- Make it, play it, DJ it, master it. One app, no install, no account.
- Beats, synths, live code, two DJ decks and mastering in about 100 KB.
- Hundreds of free instruments. Every sound is public domain.
- The studio that fits on your phone.

## Short description (about 300 characters)

OpenProd is a free, open source music studio that runs in the browser. Clip launching and arrangement, synths and drums, a live coding language, a mixer, two DJ decks with key detection and sync, reference mastering and hundreds of public domain instruments. It works on phones, needs no account and sends nothing anywhere.

## Launch post (GitHub, Hacker News, Reddit)

**Title:** OpenProd: a free music studio with DAW, live coding, DJ decks and mastering, in the browser

I wanted one tool that covers the whole path from a first loop to a finished, loud master, and that runs on whatever device is in front of me. OpenProd does that in about 100 KB of JavaScript with no dependencies.

- Session view for launching clips and scenes, plus a timeline for arranging them
- A synth with unison, FM and a filter envelope, a 16-pad drum machine and a multisample sampler with SFZ import
- A sound library where every sound is CC0: our own generated drums and instruments plus 78 instruments from the Versilian Community Sample Library
- Eight themes, and every color, font and size can be changed
- A pattern language for live coding, in the spirit of Tidal and Strudel, that goes through the same mixer as everything else
- Two DJ decks with BPM, beat grid and key detection, key lock, sync lock, auto mix, colored hot cues, loops and beat FX
- An on-screen keyboard, computer keys and MIDI keyboards, with recording into clips
- Reference mastering: load a track you like and match its tone and loudness, with LUFS and true-peak readings
- MIDI controllers (including Mixxx mappings), MIDI clock, DAWproject export to Bitwig and Studio One, Rekordbox and Traktor playlists, and an OSC bridge

Everything runs locally. MIT licensed. Feedback and controller mappings welcome.

## Brand

The O is a record. The lowercase p carries the stylus. Use the dark or light background version of the wordmark, or mono for one ink. All letterforms are paths. The small icon keeps a single groove and a centre label. Regenerate the SVG files with `node scripts/icons.mjs`. Add `--png` for the app icons and the 1200 by 630 social card when Playwright Core and Chrome are available.

## Video plan

Recorded from the real app with real studio audio. No voiceover; short captions only.

**Tour (75 s, done):** `media/openprod-tour.mp4`. The spinning record intro, session launch, synth knobs, playing the on-screen keyboard, loading a library vibraphone, live code, mixer, theme switching, DJ sync lock with hot cues and beat FX, mastering.

**Shorts (vertical, 15 to 30 s each, for YouTube Shorts, Instagram Reels, X):**

1. **Beat from nothing.** Empty project, draw a drum pattern on a phone, add bass, hit play. Caption: "a beat on my phone, no app store".
2. **Live code.** Type a euclidean groove, Ctrl+Enter, change `every(4, fast(2))` while it plays. Caption: "music as code, in a browser tab".
3. **Two decks.** Load two tracks, watch BPM and key appear, press sync, sweep the filter into the mix. Caption: "free DJ decks with key lock".
4. **Master it.** Drop in a reference, press Master, A/B the before and after with the loudness numbers on screen. Caption: "matching a reference master in one click".
5. **Plug in a controller.** MIDI learn a knob to the filter, then load a Mixxx mapping. Caption: "your DJ controller already works".
6. **Free sounds.** Scroll the browser, load a grand piano and a harp, play them. Caption: "hundreds of free sounds, zero licenses to read".
7. **Make it yours.** Flip through themes, then drag the accent color. Caption: "your studio, your colors".
8. **Export to a DAW.** Export DAWproject and open it in Bitwig with clips and tempo intact. Caption: "start on your phone, finish in your DAW".

**Long form (5 to 8 min):** a track built start to finish: sound design, pattern, arrangement, mixdown, master, then DJ it against another track.

Recording notes: 1080x1920 for shorts, show the tempo and meters, keep each cut under 3 seconds, end on the logo and `openprod` URL.

## Posting plan (@ghostinasandbox)

| Day | Where | What |
| --- | --- | --- |
| Launch | GitHub release, X, Hacker News (Show HN), r/WeAreTheMusicMakers, r/livecoding, r/DJs | Launch post and tour video |
| +1 | YouTube Shorts, Reels, X | Short 1 |
| +3 | Same | Short 2, post in the TOPLAP and Strudel communities |
| +5 | Same | Short 3, r/Beatmatch |
| +7 | YouTube | Long form |
| +9 | Same | Short 4 |
| +12 | Same | Short 5 and 6, Mixxx forum thread about the mapping import |

## Things to say carefully

- It is written from scratch and MIT licensed. It is inspired by openDAW, Surge, Strudel, Tidal, Mixxx and Matchering but shares no code with them; credit them as inspiration, not as parts.
- 0.1 has no audio recording, no automation lanes and no plugin hosting yet. Say so up front.
- Brand names (Ableton, Bitwig, Rekordbox, Traktor, Serato) are only used to say which formats OpenProd reads and writes.

## Slogan candidates

- Make it. Play it. Drop it.
- Every studio, open to everyone.
- Your music. Your way.
- The whole studio. Free forever.
- From first loop to final drop.

## Video: "Making Night Drive" (about 3 minutes)

Recorded from the real app with the scripted guided build, then mastered and mixed in the DJ view. Audio is the studio's own output. Waits for rendering and analysis are cut.

| Time | Scene |
| --- | --- |
| 0:00 | Needle drops on the intro, studio opens |
| 0:05 | Guided build: kick, hats and clap, rolling bass, acid line, chords, stabs and hook, build |
| 1:05 | Arrangement and automation lanes, then the build into the drop at bar 65 |
| 1:45 | Master view: render, master to club loudness, A/B |
| 2:05 | DJ view: import, analysis, sync, 16 bar auto mix from Night Drive into Second Sun |
| 2:55 | End card |

Cut-downs for shorts and reels (vertical crop of the center):

1. **"The drop"** (25 s): the build from bar 57 into the drop.
2. **"Acid in 10 seconds"** (15 s): the acid line step with the resonance automation.
3. **"Two tracks, one beat"** (30 s): the auto mix with the EQ and filter moving.
4. **"Mastered in the browser"** (15 s): Original vs Master.
