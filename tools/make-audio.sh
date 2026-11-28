#!/usr/bin/env bash
# Make the French voice for every text on the site (new texts only), then let Whisper check the new clips.
# usage: tools/make-audio.sh            make what's missing, check it
#        CHECK=all tools/make-audio.sh  check every clip again;  CHECK=no to skip the check
# Runs in the sofia-tts image (python, ffmpeg, faster-whisper; ~/sofia-work); edge-tts is installed once into .tools/.
set -euo pipefail
cd "$(dirname "$0")/.."
IMAGE=sofia-tts
HF=${HF_HOME_DIR:-$HOME/sofia-work/hf}
mkdir -p .tools/pylib
run() { docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e PYTHONPATH=/pylib -e HF_HOME=/hf -e FORCE="${FORCE:-}" \
  -v "$PWD/.tools/pylib:/pylib" -v "$PWD:/site" -v "$HF:/hf" -w /tmp --entrypoint python3 "$IMAGE" "$@"; }
[ -d .tools/pylib/edge_tts ] || run -m pip install -q --target /pylib edge-tts

node tools/texts.mjs > .tools/texts.json
before=$(ls audio/*.mp3 2>/dev/null | sort || true)
run /site/tools/tts.py /site/.tools/texts.json /site/audio
new=$(comm -13 <(echo "$before" | LC_ALL=C sort) <(ls audio/*.mp3 | LC_ALL=C sort) || true)

case "${CHECK:-new}" in
  no) ;;
  all) run /site/tools/check-audio.py /site/audio ;;
  *) if [ -n "$new" ]; then
       mapfile -t texts < <(node -e '
         const idx = {}; globalThis.window = idx; require("./audio/index.js");
         const want = new Set(process.argv.slice(1).map((f) => f.replace(/^audio\//, "").replace(/\.mp3$/, "")));
         for (const [t, s] of Object.entries(idx.AUDIO)) if (want.has(s)) console.log(t);' $new)
       run /site/tools/check-audio.py /site/audio "${texts[@]}"
     fi ;;
esac
