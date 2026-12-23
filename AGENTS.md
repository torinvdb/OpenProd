# OpenProd: notes for coding agents

OpenProd is a browser music studio (DAW, synths, live coding, DJ decks, mastering) in TypeScript with no runtime dependencies. The user docs are in `docs/` and are published with the app at `/docs/`.

## Commands

```sh
npm install                      # dev tools only: TypeScript and Vite
npm run dev                      # dev server with hot reload
npm run build                    # type check, build app and docs into dist/
npm test                         # node:test suites in test/
npx openprod doctor              # check the setup
npm install --no-save playwright-core   # once, for render and mix
npx openprod render <song id | file.openprod> [--master -14] [--format wav24] [-o out.wav]
npx openprod mix <a.wav> <b.wav> [--bars 16] [-o mix.wav]
```

## Layout

| Path | What |
| --- | --- |
| `src/core` | Engine (scheduler, mixer graph), instruments, effects, automation, project model |
| `src/pattern` | Pattern engine and live coding API |
| `src/songs` | Example songs written as code, one step per part, and the helpers in `build.ts` |
| `src/dj` | Deck player, analysis (tempo, grid, key, loudness), library, USB and DJ formats |
| `src/master` | FFT, BS.1770 loudness, limiter, reference matching |
| `src/io` | MIDI and controller mapping, audio outputs, MIDI files, WAV, AIFF, FLAC, ZIP, DAWproject, OSC client |
| `src/sounds` | Factory sound generators, presets, library catalog, SFZ parser |
| `src/ui` | Views and widgets, plain DOM through `h()` in `dom.ts` |
| `src/api.ts` | `window.openprodApi`, the stable scripting surface |
| `bin/openprod.mjs` | CLI: serve, render, mix, bridge, doctor |
| `scripts/docs.mjs` | Builds the docs site; `NAV` lists every page |
| `desktop/` | Desktop app: Electron shell, packager and smoke test, with its own lockfile |
| `docs/` | User docs (Markdown), one page per feature |

## Rules

- **No runtime dependencies.** Dev tools only. `playwright-core` stays optional and is never added to `package.json`.
- **Desktop.** `desktop/main.mjs` gives the page no Node access. A new browser permission or remote site needs a line in its `ALLOWED` or `CSP`. `prompt()` does not exist there; use `ask()`.
- **Vulnerabilities.** Update the package. If that is not possible and it does not affect OpenProd, explain why in `.github/openprod.openvex.json`.
- **License.** MIT. Never copy code from openDAW, Surge, Strudel, Tidal, Mixxx or Matchering (GPL or AGPL). Studying them is fine.
- **Sounds** must be CC0 or public domain.
- **Tests import TypeScript directly** through Node's type stripping, so code that tests import cannot use TS-only syntax such as parameter properties or enums.
- **Writing style** for docs, UI text and comments: plain and direct, short sentences, no em dashes, no hype.
- **Privacy.** Nothing leaves the device. No analytics, no accounts, no remote calls except the sample CDN.
- **Docs.** A user-visible change updates its page in `docs/`. A new page goes into `NAV` in `scripts/docs.mjs`.
- **Done means** `npm test` and `npm run build` pass, and for audio changes a render sounds right and measures sensibly.

## Driving the app

`window.openprodApi` (see `docs/scripting.md`) loads songs, edits the project, renders, masters, measures and runs the DJ decks. The CLI's `render` and `mix` use it through headless Chrome; reuse that pattern for new automation.
