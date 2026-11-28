"""Whisper listens to every clip and writes down what it hears, to catch a clip that says the wrong thing.
usage: check-audio.py <audio dir> [text …]   (no text: every clip). Prints only the clips that don't match exactly
(after lowercasing and dropping accents and punctuation); homophones (vu / vue) show up too, read the list by eye."""
import json, re, subprocess, sys, unicodedata
from faster_whisper import WhisperModel
from pathlib import Path

audio = Path(sys.argv[1])
index = json.loads(re.search(r"window\.AUDIO = (\{.*\});", (audio / "index.js").read_text(), re.S).group(1))
only = set(sys.argv[2:])
norm = lambda s: re.sub(r"[^a-z ]+", "", unicodedata.normalize("NFKD", s.lower().replace("'", " ").replace("-", " ")).encode("ascii", "ignore").decode()).split()
asr = WhisperModel("medium", device="cpu", compute_type="int8")
bad = 0
for text, stem in index.items():
    if only and text not in only: continue
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(audio / f"{stem}.mp3"), "-af", "adelay=700,apad=pad_dur=0.7", "/tmp/p.wav"], check=True)
    segs, _ = asr.transcribe("/tmp/p.wav", language="fr", beam_size=5)
    heard = " ".join(s.text.strip() for s in segs)
    if norm(heard) != norm(text):
        bad += 1
        print(f"DIFF {text!r:40} -> {heard!r}", flush=True)
print(f"{bad} of {len(only) or len(index)} differ", flush=True)
