# Grand Prix des Sons — jiv.sajit.ch

A kart racing game for Jiv (who speaks English and loves racing games) that teaches every rule for reading French
out loud: letter teams (ou, oi, eau…), the nose sounds, which letters at the end of a word you don't say, linking,
the consonants that change, and the golden rule: **stress the last syllable**.

It's built around a **rule sheet**, like the one a French teacher hands out on day one. Each track teaches a few
rules of the sheet; every gate on the road asks about one of them.

Plain static HTML/CSS/JS, no build step, no dependencies. The French voice is real recordings (Microsoft's neural
voice Denise, made with edge-tts and checked by Whisper).

## How it plays

Every track has three steps, shown as a checklist on the track's page:

1. **📖 Learn**: the track's rules, one card at a time. Each card has the **sound card** (below), the rule in plain
   words, example words to tap and hear (🐢 slowly), and two quick "try it" questions. A wrong try shows the rule.
2. **🏋️ Practice lap**: 6 gates on the road, no rivals.
3. **🏁 Race**: 8 gates against Escargot 🐌, Souris 🐭 and Le Coq 🐓. A podium (top 3) opens the next track.

On the road the screen is split: **the road on top, the question below**. The kart drives to each gate and
**waits there until you answer**: no clock, no steering. Tap an answer (its button has the colour of its lane's sign):
right, and the kart takes that lane and boosts through; wrong, and it bumps the barrier, the rule shows, and you pick
again. Your race place depends on how many gates you got right on the **first try** (💡 "Show me the rule" is always
there, and costs a little). Missed gates come back in later races until they're right twice in a row.

**Sound cards** tie each French sound to an English word Jiv already knows: 🐺 **oo** "like f<u>oo</u>d", 🏰 **oh**
"like g<u>o</u>", 🦒 **zh** "like mea<u>s</u>ure". Sounds English doesn't have (u, eu, the nose sounds, the French r)
come with a "how to make it" tip instead. "How does the yellow part sound?" questions answer with these cards, and
the wrong answers are the English-style mistakes (🐄 ow as in c<u>ow</u>, 🧸 oy as in t<u>oy</u>). The **Sound
Chart** shows them all; the **Rule Sheet** shows every rule with a dot per gate (green right, red to fix).

Gates ask four kinds of question: 👂 which word do you hear? · 👀 how does the yellow part sound? · 🤔 do you say
the yellow letter (or link it)? · 🎯 which syllable gets the push? Keyboard: 1–3 answer, H hint, space replays.

| Track | Theme | Rules |
|---|---|---|
| 1 Paris Boulevard | city at dusk | Push the LAST syllable · OU = oo · U = ü · OI = wa |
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
game/rules.js           THE RULE SHEET: the sound cards, every rule with its examples and gates, the tracks
game/road.js            the pseudo-3D road: track building, projection, scenery, gates, karts (drawn on a canvas)
game/game.js            the game: screens (track steps, learn, play, results, sheet, sound chart), the question box, the race
game/kit.js             saving, progress, trophies, coins, sound effects, the French voice
game/game.css           the look
audio/*.mp3, index.js   the French voice: one clip per text, and the map from text to file
tools/                  make-audio.sh (texts.mjs → tts.py → check-audio.py)
sw.js, manifest         offline copy (voice included) and "Add to Home Screen" (full screen, portrait)
tests/                  static checks (node) + headless Chrome: the whole learn → practice → race flow, every track
scripts/                test.sh, deploy.sh
deploy/                 the container's Caddyfile + the block for the edge Caddy
```

## Add or change rules

Edit `game/rules.js` (the format is at the top), then `tools/make-audio.sh` (records the new words; Whisper checks
them, read its DIFF lines: homophones like *ils jouent / il joue* are fine) and `scripts/test.sh`.
In a *hear* gate, the words must sound different (*vert / verte* was too close and was replaced).
A "read" gate's answer must be one of its rule's own sound cards, so it was taught first (the tests check this). Each rule is taught on exactly one track (`TRACKS` at the bottom of the file).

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
