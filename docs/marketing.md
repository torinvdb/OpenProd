# Brand and screenshots

OpenProd is a free, open source music studio in your browser. The slogan is “Produce it. Mix it. Master it. Play it. Your way.” The record label reads “Produce it. Mix it. Master it. Play it.”

![OpenProd record, wordmark and starting choices](media/intro.png)

## Graphics

Use the complete wordmark when there is space for the tonearm. At tab size use the single record. The light and dark filenames describe the background.

| Use | Artwork |
| --- | --- |
| Wordmark | [Light background](../public/wordmark-light.svg), [dark background](../public/wordmark-dark.svg), [monochrome](../public/wordmark-mono.svg) |
| Browser tab | [Record SVG](../public/icon.svg) |
| App icon | [192 px](../public/icon-192.png), [512 px](../public/icon-512.png), [maskable](../public/icon-maskable.png) |
| Link preview | [1200 × 630 social card](../public/social.png) |

![OpenProd wordmark and vinyl grooves on the social card](../public/social.png)

## Interface icons

The first row follows the chooser order. The other rows identify instruments, samples and effects. The [full-size icon sheet](media/ui-icons.svg) uses the [same paths as the interface](../src/ui/dom.ts).

![Keys, MIDI arrangement, waveform and DJ headphones above instrument and effect icons](media/ui-icons.svg)

## Studio screenshots

Each link opens the full screenshot. These are local projects running in Chromium. The phone view uses a 390 × 844 browser viewport.

- **Start** with the [chooser](media/intro.png), [Simple beat grid](media/beat.png), [phone layout](media/phone.png) or [guided build](media/guide.png).
- **Create** with the [song library](media/songs.png), [generator](media/generate.png), [live coding](media/code.png), [Session](media/session.png), [Sound Design](media/synth.png) and [Arrange](media/arrange.png).
- **Finish and play** with [Mixer](media/mixer.png), [Master](media/master.png) and [DJ](media/dj-mix.png).
- **Appearance** includes the [theme picker](media/themes.png), [Studio Linen](media/linen.png) and [Signal Terminal](media/terminal.png).

## Rebuild the images

Use Node 24, Chromium, FFmpeg and the optional Playwright tool. Run these commands from the repository root. The icon and screenshot commands replace the corresponding images. Capture a clean browser session with the two local example renders. The Master screen uses a quieter 15-second excerpt for the comparison. The DJ screen shows a 32-bar mix in progress.

```sh
npm ci --ignore-scripts
npm install --no-save --ignore-scripts playwright-core@1.62.1
export OPENPROD_CHROME="$(command -v chromium)"
node scripts/icons.mjs --png
npm run build
node bin/openprod.mjs render night-drive --master -11 -o node_modules/night-drive.wav
node bin/openprod.mjs render second-sun --master -11 -o node_modules/second-sun.wav
node scripts/docs-screens.mjs node_modules/night-drive.wav node_modules/second-sun.wav
npm run build
node --test test/docs-browser.mjs
```

The app draws the mark from [the brand source](../src/brand.ts). Moving meters, playheads and system fonts can vary across captures.

## Trailer

[Watch the trailer](media/openprod-trailer.mp4). It runs for 1:28 at 1920 × 1080 and 60 frames a second. A [moving preview](media/openprod-trailer.webp) sits at the top of the README.

[![A tech house song written, recorded, arranged, mixed, mastered and played on the decks](media/openprod-trailer.webp)](media/openprod-trailer.mp4)

The song is "Side Door", tech house in G minor at 125 BPM, made with OpenProd's own sounds. The voice is computed. Nobody was recorded.

An earlier 48-second film and its source are in [scripts/promo/satin](../scripts/promo/satin/README.md).
