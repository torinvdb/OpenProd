---
name: openprod-render
description: Render, master and measure OpenProd songs and .openprod projects to WAV, AIFF or FLAC from the command line. Use when asked to export, bounce, master or check the loudness of a track.
---

# Render and master

## Setup (once)

```sh
npm install
npm run build
npm install --no-save playwright-core
npx openprod doctor
```

Needs Google Chrome or Chromium. If it is not found, set `OPENPROD_CHROME=/path/to/chrome`.

## Render

```sh
npx openprod render night-drive -o night-drive.wav
npx openprod render path/to/project.openprod --format flac24 -o out.flac
```

## Master

```sh
npx openprod render night-drive --master -14 -o streaming.wav
npx openprod render night-drive --master -9 -o club.wav
```

| Target | LUFS |
| --- | --- |
| Streaming (Spotify, YouTube) | -14 |
| Apple Music | -16 |
| Loud electronic | -11 |
| Club, DJ sets | -9 |

The command prints length, integrated LUFS and true peak. A result should be within about 1 LU of the target with a true peak at or below -1 dBTP. If it is much quieter than the target, the limiter is working hard: lower the loudest tracks in the project and render again.

## In the browser instead

`window.openprodApi.render({ master: -14 })`, `measure(buffer)` and `encode(buffer, "wav24")`. See `docs/scripting.md`.
