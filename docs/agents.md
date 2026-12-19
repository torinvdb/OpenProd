# AI agents and skills

OpenProd is built to be driven by AI coding agents as well as people. The repository carries instructions and skills that agents such as Claude Code, Codex, Cursor and others pick up automatically, and the studio exposes a [scripting API](scripting.md) and [command line](cli.md) they can use.

## What is in the repository

| File | Read by | Purpose |
| --- | --- | --- |
| `AGENTS.md` | Most coding agents | How the project is laid out, commands, rules for changes |
| `CLAUDE.md` | Claude Code | Points to `AGENTS.md` |
| `.claude/skills/openprod-song/` | Claude Code | Write a new song as code, render it and check the levels |
| `.claude/skills/openprod-render/` | Claude Code | Render, master and measure songs and projects |
| `.claude/skills/openprod-dj/` | Claude Code | Prepare a DJ set: analyse, playlists, a recorded transition |
| `.claude/skills/openprod-dev/` | Claude Code | Add or change a feature: where code lives, tests, docs |

Skills are plain Markdown with a short description at the top. Other agents can read them as regular docs.

## Setup

Clone the repository and install once:

```sh
git clone https://github.com/torinvdb/OpenProd
cd OpenProd
npm install
npm run build
npm install --no-save playwright-core
```

The last line is only needed for headless rendering and mixing. Then open the folder in your agent. In Claude Code the skills show up on their own; ask for what you want, for example:

- "Write a 2 minute deep house track at 122 BPM in A minor and render it mastered to -14 LUFS."
- "Render Night Drive as 24-bit FLAC mastered for a club."
- "Mix the end of Night Drive into Second Sun over 32 bars and save it."
- "Add a sidechain option to the compressor and document it."

## Workflows

### Make a track

1. The agent writes a new file in `src/songs/` with a step per part (drums, bass, chords, arrangement, automation, master settings) and adds it to `src/songs/index.ts`.
2. It renders the song with `npx openprod render <id>` and reads the loudness and peak.
3. It adjusts levels and renders again until the numbers are in range.
4. You open the studio, choose the song from the folder menu and listen, or step through it with the guided build.

### Render and master

```sh
npx openprod render night-drive --master -9 --format wav24 -o night-drive-club.wav
npx openprod render night-drive --master -14 --format flac24 -o night-drive-streaming.flac
```

### A recorded DJ transition

```sh
npx openprod mix night-drive-club.wav second-sun-club.wav --bars 32 -o transition.wav
```

### Drive the open studio

An agent with browser control (for example through Playwright or a browser extension) can call `window.openprodApi` directly: load songs, edit the project, add automation, play, master and DJ. See [Scripting API](scripting.md).

## Guardrails for agents

These are also in `AGENTS.md`:

- No runtime dependencies. Dev tools only.
- OpenProd is MIT. Do not copy code from GPL or AGPL projects (openDAW, Surge, Strudel, Tidal, Mixxx, Matchering); study them only.
- Sounds must be CC0 or public domain.
- Run `npm test` and `npm run build` before calling a change done, and update the matching page in `docs/`.
