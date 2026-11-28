"""Make the French voice: one mp3 per text, with Microsoft's neural voice fr-FR-DeniseNeural (edge-tts), trimmed
and loudness-normalized. Writes audio/index.js, the map from each text to its file.
Runs inside the sofia-tts image (see tools/make-audio.sh). usage: tts.py <texts.json> <audio dir>
Only new texts are made; FORCE=1 makes them all again. Files no text uses any more are deleted."""
import asyncio, hashlib, json, os, re, subprocess, sys, time, unicodedata
from pathlib import Path
import edge_tts

VOICE, RATE = "fr-FR-DeniseNeural", "-12%"
# what the voice reads instead, where French spelling rules would get it wrong (Jiv says his name with an English J)
SPOKEN = [("Jiv", "Djiv")]
texts, out = json.load(open(sys.argv[1])), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

def name(text):
    ascii_ = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_).strip("-")[:36].strip("-") or "x"
    return f"{slug}-{hashlib.sha1(text.encode()).hexdigest()[:6]}"

files = {t: name(t) for t in texts}
for text, stem in files.items():
    mp3 = out / f"{stem}.mp3"
    if mp3.exists() and not os.environ.get("FORCE"):
        continue
    raw = out / f"{stem}.raw"
    for attempt in range(5):  # the service now and then sends nothing back: try again
        try:
            spoken = text
            for a, b in SPOKEN: spoken = spoken.replace(a, b)
            asyncio.run(edge_tts.Communicate(spoken, VOICE, rate=RATE).save(str(raw)))
            break
        except Exception:
            if attempt == 4: raise
            time.sleep(4 * (attempt + 1))
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(raw), "-af",
        "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-60dB,areverse,"
        "afade=t=in:d=0.01,apad=pad_dur=0.12,loudnorm=I=-16:TP=-1.5", "-ar", "44100", "-ac", "1", "-b:a", "64k", str(mp3)], check=True)
    raw.unlink()
    print("made", stem, "·", text, flush=True)

used = {f"{s}.mp3" for s in files.values()}
for f in out.glob("*.mp3"):
    if f.name not in used:
        f.unlink(); print("deleted", f.name)
with open(out / "index.js", "w") as f:
    f.write("// Made by tools/make-audio.sh: each French text → its mp3 in audio/ (voice: Microsoft fr-FR-DeniseNeural, edge-tts).\n")
    f.write("window.AUDIO = " + json.dumps(dict(sorted(files.items())), ensure_ascii=False, indent=0) + ";\n")
print(len(files), "texts")
