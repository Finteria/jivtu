# Jiv's Apps — jiv.sajit.ch

A little app store of French games for Jiv, who speaks English and loves racing games. The first app,
**Grand Prix des Sons**, teaches French pronunciation and reading: how to read *ou*, *oi*, *eau*, the nose sounds,
which letters at the end of a word you don't say, and when they wake up again.

Plain static HTML/CSS/JS: no build step, no dependencies. The French voice is real recordings (Microsoft's neural
voice Denise, made with edge-tts and checked by Whisper), so it sounds the same on every phone.

## Grand Prix des Sons

Eleven tracks in four cups. Each track starts with the sounds to learn (tap a word to hear it, 🐢 slowly, 🎤 to
say it yourself and hear it back), then a **race**: 12 questions against Escargot 🐌, Souris 🐭 and Le Coq 🐓.
A right answer drives you forward, three in a row is a boost 🔥, a wrong one spins you out. Your place is your trophy.

| Cup | Track | What it teaches | Questions |
|---|---|---|---|
| 🍋 Vowel | `ou-u/` Loup Loop | OU (“oo”) vs U (round-lipped “ee”): tu / tout, rue / roue | 25 |
| | `oi/` Roi Raceway | OI = “wa”, OIN, OY: moi / mot / mou | 22 |
| | `o-eau-eu/` Château Circuit | O = AU = EAU (“oh”), EU / ŒU: peau / peu / pou | 24 |
| | `e-accents/` Café Corner | É, È, plain E; -er / -ez; le / les, je / j'ai | 23 |
| 👃 Nose | `an-on/` Pont Bridge | AN/EN vs ON: lent / long, blanc / blond | 24 |
| | `in-un/` Vin Valley | IN, AIN, EIN, UN; when the nose switches off: fin / fine, bon / bonne | 30 |
| 🤫 Silent | `muettes/` Silent Street | tap the letters you don't hear: peti(t), vin(gt), (h)ôtel, ils parl(ent) | 40 |
| | `careful/` CaReFuL Curve | last letter heard or silent: c, r, f, l; the -er trap | 29 |
| | `liaison/` Liaison Lane | les‿amis vs les chats, never after *et* | 26 |
| 🔠 Letter | `c-g-s/` Garage Gorge | soft / hard c and g, ç, s = z between vowels: poison / poisson | 30 |
| | `ch-gn/` Montagne Pass | CH, GN, ILL, QU, PH, TH, J, the French R | 25 |

Five kinds of question (see the top of `shared/race.js`): **listen** (hear a word, pick its spelling among words
that sound different), **sound** (how do you say the coloured letters?), **same** (which word has the same sound?),
**heard** (is this letter said?) and **tap** (tap every silent letter).

Also in the app: **Road Trip** (20 sentences to read out loud: tap any word, ▶ the sentence, 🎤 record yourself,
tips per sentence), **Pit Stop** (every missed question until it's right twice in a row), **Sound Guide** (all the
learn cards on one page) and the **Garage** (coins from races unlock drivers and paint).

Everything stays on the device (localStorage, keys `jiv-…`): no account, no server state.

## Structure

```
index.html, store/            the store: every app in apps/registry.js
shared/kit.js, kit.css        saving, progress, coins, trophies, sound effects, the voice, the microphone; the look
shared/race.js                the engine: questions, the learn screen, the race, the podium, the pit stop
apps/registry.js              the apps in the store (live or "soon")
apps/sons/tracks.js           the cups and tracks of Grand Prix des Sons, and its extras
apps/sons/decks/<id>.js       a track's content: learn cards, rules, questions
apps/sons/data/road-trip.js   the road trip sentences
apps/sons/app.js              the app home, guide, garage and road trip pages
apps/sons/<page>/index.html   one page per track and extra
audio/*.mp3, audio/index.js   the French voice: one clip per text, and the map from text to file
tools/                        make-audio.sh (texts.mjs → tts.py → check-audio.py)
sw.js, manifest.webmanifest   offline copy (voice included) and "Add to Home Screen"
tests/                        static checks (node) + headless-Chrome play-throughs
scripts/test.sh, deploy.sh    run every test; test, push and deploy
deploy/                       the container's Caddyfile + the block for the edge Caddy
```

## Add questions, a track or an app

- **Questions**: add items to a deck in `apps/sons/decks/`, then `tools/make-audio.sh` (records the new words and
  lets Whisper check them; read its DIFF lines: homophones like *vu / vue* are fine) and `scripts/test.sh`.
  In a *listen* question, make sure no two options sound alike (*quand* / *camp* would both be right).
- **A track**: write `apps/sons/decks/<id>.js` (copy one), copy a track folder to `apps/sons/<id>/` and change the id
  and title, add it to `TRACKS` in `apps/sons/tracks.js`, to `TRACKS` in `sw.js`, and to the deck scripts of
  `apps/sons/index.html` and its extras' pages. Then make the audio and test.
- **An app**: make `apps/<id>/`, add it to `apps/registry.js` with `status: "live"`, and add its files to `sw.js`.

## The voice

```sh
tools/make-audio.sh              # record what's missing, Whisper checks the new clips
CHECK=all tools/make-audio.sh    # check every clip again
FORCE=1 tools/make-audio.sh      # record everything again
```

It runs in the `sofia-tts` image (python, ffmpeg, faster-whisper; from `~/sofia-work`), with edge-tts installed into
`.tools/` on first use. Clips are named after their text, so a reworded question gets a new clip and the old one
is deleted.

## Run locally

```sh
python3 -m http.server 8000   # http://localhost:8000
```

## Tests

```sh
scripts/test.sh
```

1. `node --test "tests/*.test.mjs"`: catalog, pages, links, script syntax, the offline list, a clip for every
   French text, every question of every deck, how the tap game splits words, and the progress, trophy and coin rules.
2. Builds the image, starts a throwaway `jiv-apps-test` container and plays everything in headless Chrome on a 320px
   phone: every track's learn screen and a full race with mistakes (spin, boost, podium, coins, trophy), the pit
   stop fixing mistakes, the road trip, the guide, the garage, the keyboard and offline use. Every screen is checked
   for text running off the screen. Screenshots go to `.test-shots/`.

## Deploy

```sh
scripts/deploy.sh          # deploy the current commit on main
scripts/deploy.sh <sha>    # roll back to an earlier deployed version
```

Builds `jiv-apps:<sha>`, tests that exact image, pushes to GitHub (Finteria/jivtu), replaces the `jiv-apps`
container on the `web` network and checks the live site through the edge Caddy, rolling back on failure.

The edge proxy shared by every site on this machine is the `edge` container (`~/edge/Caddyfile`, see
`~/edge/README.md`); the `jiv.sajit.ch` block there is copied in `deploy/edge.Caddyfile`. DNS: a proxied `jiv`
record in Cloudflare.
