#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
s=scripts/promo/satin
mode=${1:-proof}
d=node_modules/satin-$mode
case "$mode" in plan|proof|full) ;; *) echo 'Use plan, proof or full' >&2; exit 2;; esac
export OPENPROD_CHROME=${OPENPROD_CHROME:-$(command -v chromium)}
test -x "$OPENPROD_CHROME"
for tool in node python3 g++ ffmpeg ffprobe montage convert; do command -v "$tool" >/dev/null; done
node -e 'require("playwright-core")'
python3 "$s/verify.py" plan
if [[ "$mode" == plan ]]; then exit 0; fi
test -s dist/index.html || { echo 'Run npm run build first'; exit 1; }
mkdir -p "$d/source"
node "$s/neon.mjs" "$d/source"
python3 "$s/extend.py" "$d/source" "$d"
ffmpeg -v error -y -i "$d/Night-Glass.wav" -af 'pan=mono|c0=0.5*c0+0.5*c1,atrim=start_sample=1416' -t 2.6 -f f32le "$d/attack"
if [[ "$mode" == full ]]; then
  bash "$s/draw.sh" "$d" 1280 2 0 343 &
else
  bash "$s/draw.sh" "$d" 640 1 0 343 &
fi
drawing=$!
node "$s/plates.mjs" "$d/source" synth
if [[ "$mode" == full ]]; then
  for shot in audio rhythm mix; do node "$s/plates.mjs" "$d/source" "$shot"; done
  node "$s/plates.mjs" "$d" dj
fi
node "$s/studio.mjs" "$d" "$d" "$mode"
wait "$drawing"
if [[ "$mode" == proof ]]; then
  node "$s/render.mjs" "$d/source" "$d" proof
  python3 "$s/verify.py" "$d"
else
  node "$s/render.mjs" "$d/source" "$d" movie
  python3 "$s/check.py" "$d" "$d"
fi
