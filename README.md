# Grand Prix des Sons — jiv.sajit.ch

A kart racing game for Jiv (who speaks English and loves racing games) that teaches every rule for reading French
out loud: letter teams (ou, oi, eau…), the nose sounds, which letters at the end of a word you don't say, linking,
the consonants that change, and the golden rule: **stress the last syllable**.

It's built around a **rule sheet**, like the one a French teacher hands out on day one. Each track teaches a few
rules of the sheet; every gate on the road asks about one of them.

Plain static HTML/CSS/JS, no build step, no dependencies. The French voice is real recordings (Microsoft's neural
voice Denise, made with edge-tts and checked by Whisper).

## How it plays

- **Briefing**: the track's rules from the sheet, with words to tap and hear (🐢 slowly).
- **The race**: 3 laps, 4 answer gates per lap, against Escargot 🐌, Souris 🐭 and Le Coq 🐓. The banner shows the
  next gate's question; the sign over each lane (and the button under it) is an answer. Steer into the right lane:
  turbo. The wrong lane: spin-out, and the race waits while a card explains the rule (and says the word).
- **Gates**: *hear* (which word does the voice say?), *read* (how do you read the coloured letters? lanes in the
  sheet's sound keys: oo, ü, wa, an~…), *said* (is this letter said / linked?), *stress* (cho-co-LAT or CHO-co-lat?).
- **On the road**: 🪙 coins, 🎁 gifts with an item: 🚀 turbo, 🛡️ shield (one free mistake), 🔍 magnifier (crosses
  out a wrong lane).
- **Progress**: a podium (top 3) opens the next track. Missed gates come back in later races until they're right
  twice in a row. The Rule Sheet shows a dot per gate: green right, red to fix. Coins unlock drivers and paint in the
  Garage. Everything stays on the device (localStorage, keys `jiv-…`).
- **Controls**: tap a lane button, swipe or tap the left / right of the road, or ← → / 1 2 3 on a keyboard;
  space uses the item, Esc pauses.

| Track | Theme | Rules |
|---|---|---|
| 1 Paris Boulevard | city at dusk | Stress the LAST syllable · OU = oo · U = ü · OI = wa |
| 2 Château Loop | countryside | O/AU/EAU = oh · EU = uh · È/AI = eh · É/-ER/-EZ = ay · le / les |
| 3 Nose Mountain | snow | AN/EN · ON · IN/AIN/UN · n + vowel: no nose |
| 4 Silent Street | night village | last consonant silent · CaReFuL · final e · -er |
| 5 Verb Valley | vineyards | verbs -e/-es/-ent · plural s/x · h · et, est, chez |
| 6 Liaison Bridge | coast | liaison · never after *et* |
| 7 Consonant Canyon | canyon | c/ç · g/j · s = z · ch/ph/qu · gn/ill · the French r |
| 8 Grand Prix de France | stadium | every rule |

## Structure

```
index.html              the one page: the road canvas, the screens on top
game/rules.js           THE RULE SHEET: sound keys, sections, every rule with its examples and gates; the tracks
game/road.js            the pseudo-3D road: track building, projection, scenery, gates, karts (drawn on a canvas)
game/game.js            the game: screens, the race (player, rivals, gates, items), the HUD, input
game/kit.js             saving, progress, trophies, coins, sound effects, the French voice
game/game.css           the look
audio/*.mp3, index.js   the French voice: one clip per text, and the map from text to file
tools/                  make-audio.sh (texts.mjs → tts.py → check-audio.py)
sw.js, manifest         offline copy (voice included) and "Add to Home Screen" (full screen, portrait)
tests/                  static checks (node) + headless-Chrome races on every track
scripts/                test.sh, deploy.sh
deploy/                 the container's Caddyfile + the block for the edge Caddy
```

## Add or change rules

Edit `game/rules.js` (the format is at the top), then `tools/make-audio.sh` (records the new words; Whisper checks
them, read its DIFF lines: homophones like *ils jouent / il joue* are fine) and `scripts/test.sh`.
In a *hear* gate, the words must sound different (*vert / verte* was too close and was replaced). Lane texts stay
at 12 characters or less. Each rule is taught on exactly one track (`TRACKS` at the bottom of the file).

## The voice

```sh
tools/make-audio.sh              # record what's missing, Whisper checks the new clips
CHECK=all tools/make-audio.sh    # check every clip again
FORCE=1 tools/make-audio.sh      # record everything again
```

Runs in the `sofia-tts` image (python, ffmpeg, faster-whisper; from `~/sofia-work`), edge-tts installed into
`.tools/` on first use. Clips are named after their text; clips nothing uses any more are deleted.

## Run locally, test, deploy

```sh
python3 -m http.server 8000   # http://localhost:8000
scripts/test.sh               # static checks, then every track raced in headless Chrome (screens in .test-shots/)
scripts/deploy.sh             # test that exact image, push, swap the jiv-apps container, check the live site
scripts/deploy.sh <sha>       # roll back
```

The edge proxy shared by every site on this machine is the `edge` container (`~/edge/Caddyfile`, see
`~/edge/README.md`); the `jiv.sajit.ch` block there is copied in `deploy/edge.Caddyfile`. DNS: a proxied `jiv`
record in Cloudflare.
