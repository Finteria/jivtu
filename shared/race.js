// The race engine: every track of an app runs on it. A deck file (apps/<app>/decks/<id>.js) gives the content;
// this file turns it into questions and runs the race: the learn screen, the countdown, the karts, the podium.
//
// A deck:  { id, title, track, intro, learn: [cards], rules: { key: html }, labels?, items: [...] }
// Item types (marks: [x] colours letters, (x) marks silent letters, _ joins words):
//   listen  { a, d: [..], en, r }   hear a, pick it among the spellings a + d (all must sound different)
//   sound   { w, a, d, en, r }      how do you say the coloured letters of w? a = the right description
//   same    { k, a, d, r }          which word has the same sound as the coloured letters of k? (all marked)
//   heard   { w, yes, en, r }       is the coloured letter heard? deck.labels = [yes label, no label]
//   tap     { w, en, r }            tap every silent letter of w, then check
// r is the key of the rule shown after the answer.
//
// A race is 12 questions against three rivals. A right answer drives you forward, three in a row gives a boost,
// a wrong one spins you out. Your place at the end is your trophy. Missed questions come back in the Pit Stop.
(function () {
  const N = 12, PIT_N = 15, LENGTH = N * 1.05;
  const RIVALS = [
    { name: "Escargot", driver: "🐌", paint: "#84cc16", speed: 0.62 },
    { name: "Souris", driver: "🐭", paint: "#a78bfa", speed: 0.74 },
    { name: "Le Coq", driver: "🐓", paint: "#3d8bff", speed: 0.86 },
  ];
  const YES = ["Nice!", "Vroom!", "Yes!", "Exactly!", "Super!", "Bien joué !", "Bravo !", "Parfait !"];
  const PLACES = ["", "1st", "2nd", "3rd", "4th"];
  const TROPHY = ["", "🥇", "🥈", "🥉", "🏁"];
  const COINS_FOR = [0, 5, 3, 2, 0];
  const LEADS = {
    listen: "Listen! Which word is it?",
    sound: "How do you say the coloured letters?",
    same: "Which word has the same sound as the coloured letters?",
    heard: "Do you hear the coloured letter?",
    tap: "Tap every letter you DON'T hear.",
  };

  const esc = (s) => Kit.esc(s);
  const plain = (s) => Kit.plain(s);
  const marked = (s) => Kit.marked(s);

  // ---------- questions ----------
  const keyOf = (deck, it) => `${deck.id}|${it.t}|${it.t === "listen" ? it.a : it.t === "same" ? `${it.k}>${it.a}` : it.w}`;

  // letters that make one sound together are one tile; a nasal group only when no vowel (or n/m) follows
  const GROUPS = ["eau", "oin", "ain", "ein", "aim", "œu", "ou", "oi", "au", "ai", "ei", "eu", "an", "am", "en", "em", "on", "om", "in", "im", "un", "um", "ch", "gn", "qu", "ph"];
  const VOWEL = /[aeiouyàâäéèêëîïôöùûüœ]/i;
  function tiles(w) {
    const chars = [];
    let silent = false;
    for (const c of w) {
      if (c === "(") silent = true;
      else if (c === ")") silent = false;
      else chars.push({ c, silent });
    }
    const text = chars.map((x) => x.c).join("");
    const out = [];
    for (let i = 0; i < chars.length; ) {
      const { c, silent } = chars[i];
      if (c === " " || c === "'" || c === "-") { out.push({ t: c, gap: true }); i++; continue; }
      let len = 1;
      if (!silent) {
        for (const g of GROUPS) {
          if (text.slice(i, i + g.length).toLowerCase() !== g) continue;
          if (chars.slice(i, i + g.length).some((x) => x.silent)) continue;
          const after = text[i + g.length] || "";
          if (/[nm]$/.test(g) && (VOWEL.test(after) || /[nm]/i.test(after))) continue;
          len = g.length;
          break;
        }
      }
      out.push({ t: text.slice(i, i + len), silent });
      i += len;
    }
    return out;
  }

  function build(deck, it) {
    const q = { key: keyOf(deck, it), deck: deck.id, type: it.t, item: it, lead: LEADS[it.t], en: it.en || "", explain: deck.rules[it.r] || "" };
    if (it.t === "listen") Object.assign(q, { options: Kit.shuffle([it.a, ...it.d]), answer: it.a, say: it.a });
    if (it.t === "sound") Object.assign(q, { word: it.w, options: Kit.shuffle([it.a, ...it.d]), answer: it.a, say: plain(it.w) });
    if (it.t === "same") Object.assign(q, { word: it.k, options: Kit.shuffle([it.a, ...it.d]), answer: it.a, say: plain(it.a), keySay: plain(it.k) });
    if (it.t === "heard") {
      const labels = deck.labels || ["🔊 I hear it", "🤫 Silent"];
      Object.assign(q, { word: it.w, options: labels, answer: labels[it.yes ? 0 : 1], say: plain(it.w) });
    }
    if (it.t === "tap") {
      const ts = tiles(it.w);
      Object.assign(q, { word: it.w, tiles: ts, answer: ts.map((t, i) => (t.silent ? i : -1)).filter((i) => i >= 0), say: plain(it.w) });
    }
    return q;
  }

  const questions = (deck) => deck.items.map((it) => build(deck, it));
  const allKeys = (decks) => Object.values(decks).flatMap((d) => d.items.map((it) => keyOf(d, it)));

  // Road trip: a sentence's words, as tapped and as spoken (lowercase, so "Je" and "je" are one clip)
  const NAMES = ["Jiv"];
  function tokens(fr) {
    return fr.split(" ").map((w) => {
      const shown = w.replace(/_/g, " ");
      let say = shown.replace(/[.,!?;:«»]/g, "").trim();
      if (!NAMES.includes(say)) say = say.toLowerCase();
      return { shown, say };
    }).filter((t) => t.shown.trim());
  }

  // every French text an app speaks, for tools/make-audio.sh and the tests
  function texts(decks, trip = []) {
    const out = new Set();
    for (const d of Object.values(decks)) {
      for (const card of d.learn || []) for (const [w] of card.words) out.add(plain(w));
      for (const it of d.items) {
        if (it.t === "listen") [it.a, ...it.d].forEach((x) => out.add(x));
        else if (it.t === "same") [it.k, it.a, ...it.d].forEach((x) => out.add(plain(x)));
        else out.add(plain(it.w));
      }
    }
    for (const s of trip) {
      out.add(plain(s.fr));
      for (const t of tokens(s.fr)) if (t.say) out.add(t.say);
    }
    return [...out];
  }

  // ---------- state ----------
  let D, S, tracks, flash;
  const app = () => document.getElementById("app");
  const isPit = () => D.id === "pit-stop";
  const trackInfo = (id) => (window.TRACKS || []).find((t) => t.id === id) || {};

  function render() {
    app().innerHTML = S.view === "home" ? home() : S.view === "play" ? play() : done();
    if (S.view === "play") requestAnimationFrame(() => requestAnimationFrame(moveKarts));
    if (S.view !== "play" || S.picked === null) window.scrollTo(0, 0);
  }

  // ---------- the learn screen ----------
  function learnCard(card) {
    return `<div class="learn">
      <div class="learn-head"><span class="learn-s">${esc(card.s)}</span><span class="learn-like">${card.like}</span></div>
      ${card.spell ? `<p class="learn-spell">${card.spell.split(" · ").map((s) => `<span>${esc(s)}</span>`).join("")}</p>` : ""}
      <ul class="words">${card.words.map(([w, en]) => wordRow(w, en)).join("")}</ul>
    </div>`;
  }
  function wordRow(w, en) {
    const say = plain(w);
    return `<li><button class="word" data-action="say" data-say="${esc(say)}"><span class="fr">${marked(w)}</span><span class="en">${esc(en)}</span></button>
      <button class="mini" data-action="slow" data-say="${esc(say)}" aria-label="Slowly">🐢</button>
      ${Kit.canRecord() ? `<button class="mini" data-action="mic" data-say="${esc(say)}" aria-label="Say it yourself">🎤</button>` : ""}</li>`;
  }

  function home() {
    if (isPit()) {
      const n = D.pool.length;
      return `${Kit.header()}
        <div class="hero">🔧</div>
        <h1>Pit Stop</h1>
        <p class="lede">Every question you missed, from every track. One leaves the list when you get it right <b>twice in a row</b>.</p>
        ${n ? `<p class="stats muted">${n} to fix</p><button class="btn primary big" data-action="start">Fix my kart 🔧</button>`
          : `<div class="card short center"><p class="big">Nothing to fix 🎉</p><p class="note">Race a track: every mistake comes here until you've fixed it.</p></div>
             <a class="btn primary" href="../">Pick a track</a>`}`;
    }
    const t = trackInfo(D.id), best = Kit.trophy(D.id);
    const cards = Kit.cards(), qs = questions(D);
    const seen = qs.filter((q) => cards[q.key]).length, fix = qs.filter((q) => cards[q.key] && cards[q.key].miss).length;
    const { driver, paint } = Kit.kart();
    return `${Kit.header()}
      <div class="track-hero" style="--from:${t.colors ? t.colors[0] : "#555"};--to:${t.colors ? t.colors[1] : "#222"}">
        <span class="track-icon">${t.icon || "🏁"}</span>
        <div><p class="track-name">${esc(D.track)}</p><h1>${esc(D.title)}</h1></div>
      </div>
      <p class="lede">${D.intro}</p>
      <p class="label">Learn the sounds · tap to hear</p>
      ${D.learn.map(learnCard).join("")}
      <div class="start-box">
        ${Kit.kartSVG(paint, driver, "idle")}
        <p class="stats muted" id="stats">${[best ? `Best: ${TROPHY[best]} ${PLACES[best]}` : "No trophy yet", `${seen} / ${qs.length} questions seen`, fix ? `${fix} to fix` : ""].filter(Boolean).join(" · ")}</p>
        <button class="btn primary big" data-action="start">Start the race 🏁</button>
        <p class="muted small center">12 questions · beat Escargot 🐌, Souris 🐭 and Le Coq 🐓 · 3 right in a row = boost 🔥</p>
      </div>`;
  }

  // ---------- the race ----------
  function lanes() {
    if (isPit()) {
      const pct = (S.n / S.queue.length) * 100;
      return `<div class="pit"><span>🔧 Repairs</span><span class="pit-bar"><span style="width:${pct}%"></span></span><span>${S.right} fixed</span></div>`;
    }
    const me = Kit.kart();
    const row = (r, i) => `<div class="lane ${r.me ? "me" : ""}"><span class="runner" id="kart-${i}" style="--x:${S.shown[i]}">${Kit.kartSVG(r.paint, r.driver, r.me ? `${S.boost ? "boosting" : ""} ${S.spun ? "spin" : ""}` : "")}</span><span class="lane-name">${esc(r.name)}</span></div>`;
    const all = [{ me: true, name: "You", driver: me.driver, paint: me.paint }, ...S.rivals];
    return `<div class="track"><div class="finish" aria-hidden="true"></div>${all.map(row).join("")}</div>`;
  }
  const progressOf = (i) => Math.min(1, (i === 0 ? S.me : S.rivals[i - 1].p) / LENGTH);
  function moveKarts() {
    if (isPit() || !S.shown) return;
    for (let i = 0; i <= S.rivals.length; i++) {
      const x = progressOf(i);
      const el = document.getElementById(`kart-${i}`);
      if (el) el.style.setProperty("--x", x);
      S.shown[i] = x;
    }
  }

  function promptHTML(q) {
    const answered = S.picked !== null;
    if (q.type === "listen") {
      return `<div class="listen"><button class="play-big" data-action="replay" aria-label="Play again">🔊</button><button class="mini" data-action="slow" data-say="${esc(q.say)}" aria-label="Slowly">🐢</button></div>
        ${answered ? `<p class="meaning"><b>${esc(q.answer)}</b> = ${esc(q.en)}</p>` : `<p class="muted center small">Tap 🔊 to hear it again, 🐢 for slow.</p>`}`;
    }
    if (q.type === "tap") {
      const picked = S.taps || new Set();
      const tilesHTML = q.tiles.map((t, i) => {
        if (t.gap) return `<span class="gap">${t.t === " " ? "" : esc(t.t)}</span>`;
        let cls = picked.has(i) ? "on" : "";
        if (answered) cls = t.silent ? (picked.has(i) ? "silent good" : "silent missed") : picked.has(i) ? "bad" : "";
        return `<button class="tile ${cls}" data-action="tile" data-i="${i}" ${answered ? "disabled" : ""}>${esc(t.t)}</button>`;
      }).join("");
      return `<div class="tiles">${tilesHTML}</div><p class="meaning">${answered ? `<b>${esc(plain(q.word))}</b> = ` : ""}${esc(q.en)}</p>`;
    }
    const speak = q.type === "same" || answered ? `<button class="mini" data-action="say" data-say="${esc(q.type === "same" ? q.keySay : q.say)}" aria-label="Hear it">🔊</button>` : "";
    return `<p class="word-big">${marked(q.word)} ${speak}</p>${q.en && answered ? `<p class="meaning">= ${esc(q.en)}</p>` : ""}`;
  }

  function optionsHTML(q) {
    const answered = S.picked !== null;
    if (q.type === "tap") {
      return answered ? "" : `<button class="btn primary" data-action="check" id="check">Check ✓</button>`;
    }
    const short = q.options.every((o) => plain(o).length <= 14);
    return `<div class="opts ${short ? "short" : "long"} n${q.options.length}">${q.options.map((o, i) => {
      const cls = !answered ? "" : o === q.answer ? "right" : i === S.picked ? "wrong" : "dim";
      const hear = answered && (q.type === "listen" || q.type === "same");
      return `<button class="opt ${cls}" data-action="${hear ? "say" : "pick"}" data-i="${i}" ${hear ? `data-say="${esc(plain(o))}"` : answered ? "disabled" : ""}>${marked(o)}${hear ? ' <span class="ear">🔊</span>' : ""}</button>`;
    }).join("")}</div>`;
  }

  function play() {
    const q = S.q, answered = S.picked !== null;
    const ok = answered && S.ok;
    const verdict = ok ? S.yes : q.type === "tap" ? "Not quite!" : `Oops! It's <b>${marked(q.answer)}</b>`;
    const deckName = isPit() ? `${esc(Jiv.decks[q.deck].title)} · ` : "";
    return `${Kit.header()}
      ${lanes()}
      <div class="meta"><span>${isPit() ? "Fix" : "Question"} ${Math.min(S.n + (answered ? 0 : 1), S.queue.length)} / ${S.queue.length}</span><span>✓ ${S.right}${S.streak >= 2 ? ` · 🔥 ${S.streak}` : ""}</span></div>
      <div class="card q ${answered ? (ok ? "ok" : "ko") : ""}">
        <p class="label">${deckName}${esc(q.lead)}</p>
        <div class="prompt" id="prompt">${promptHTML(q)}</div>
      </div>
      ${optionsHTML(q)}
      ${answered ? `<div class="why ${ok ? "good" : "bad"} pop" id="why"><p class="verdict">${verdict}</p>${q.type === "listen" || q.type === "same" ? '<p class="small muted">Tap the words to hear them all.</p>' : ""}<p>${q.explain}</p></div>
        <button class="btn primary" data-action="next" id="next">${S.n >= S.queue.length ? "Finish 🏁" : "Next ›"}</button>` : ""}
      ${S.countdown ? `<div class="countdown" id="countdown"><span>${S.countdown}</span></div>` : ""}`;
  }

  function done() {
    const missed = S.missed.filter((q, i, a) => a.findIndex((x) => x.key === q.key) === i);
    const list = missed.length
      ? `<p class="label">To remember</p><ul class="recap">${missed.map((q) => `<li><p class="rp">${q.type === "listen" ? esc(q.answer) : marked(q.type === "same" ? q.answer : q.word)}${q.type === "sound" || q.type === "heard" ? ` → <b>${esc(q.answer)}</b>` : ""} <button class="mini" data-action="say" data-say="${esc(q.say)}" aria-label="Hear it">🔊</button></p><p class="muted small">${q.explain}</p></li>`).join("")}</ul>`
      : `<p class="center muted">No mistakes at all. Champion! 🏆</p>`;
    const left = Kit.toReview().length;
    if (isPit()) {
      return `${Kit.header()}
        <div class="card accent center"><p class="label">Pit Stop</p><p class="huge" id="score">${S.right} / ${S.queue.length} fixed</p>
        <p class="note">${left ? `${left} still to fix: come back for a second lap.` : "Your kart is as good as new! 🏎️✨"}</p></div>
        ${list}
        ${left ? `<button class="btn primary" data-action="start">Another lap 🔧</button>` : ""}
        <a class="btn" href="../">Back to the tracks</a>`;
    }
    const order = [{ me: true, name: "You", ...Kit.kart(), p: S.me }, ...S.rivals].sort((a, b) => b.p - a.p);
    const place = S.place;
    const cheer = ["", "You won the cup race! 🏆", "So close! Second place.", "On the podium!", "Keep practising, you'll catch them!"][place];
    const podium = order.map((r, i) => `<li class="${r.me ? "me" : ""}"><span class="pos">${TROPHY[i + 1]}</span>${Kit.kartSVG(r.paint, r.driver)}<span class="pname">${esc(r.name)}</span></li>`).join("");
    const nextTrack = tracks[tracks.findIndex((t) => t.id === D.id) + 1];
    return `${Kit.header()}
      <div class="card accent center finish-card">
        <p class="label">${esc(D.track)} · ${esc(D.title)}</p>
        <p class="trophy">${TROPHY[place]}</p>
        <p class="huge" id="score">${PLACES[place]} place</p>
        <p class="note">${S.newBest ? "New best trophy! " : ""}${cheer}</p>
      </div>
      <ol class="podium">${podium}</ol>
      <div class="scores">
        <div class="score"><strong>${S.right} / ${S.queue.length}</strong><span>right answers</span></div>
        <div class="score"><strong>+${S.earned} 🪙</strong><span>coins</span></div>
      </div>
      ${list}
      <button class="btn primary" data-action="start">Race again 🔁</button>
      ${nextTrack ? `<a class="btn" href="../${nextTrack.id}/">Next track ${nextTrack.icon} ›</a>` : ""}
      ${left ? `<a class="btn" href="../pit-stop/">Pit Stop: fix my mistakes (${left})</a>` : ""}
      <a class="link" href="../">All tracks</a>`;
  }

  // ---------- flow ----------
  function start(skipCountdown) {
    clearTimeout(flash);
    const pool = isPit() ? D.pool : questions(D);
    if (!pool.length) { S = { view: "home" }; return render(); }
    S = {
      view: "play", n: 0, i: 0, right: 0, streak: 0, picked: null, missed: [], me: 0, earned: 0, boost: false, spun: false,
      queue: Kit.order(pool, Kit.cards(), isPit() ? PIT_N : N),
      rivals: RIVALS.map((r) => ({ ...r, p: 0 })),
      shown: [0, 0, 0, 0],
    };
    S.q = S.queue[0];
    window.Race.S = S;
    if (isPit() || skipCountdown) { render(); autoplay(); return; }
    S.countdown = 3;
    render();
    Kit.beep(false);
    const tick = () => {
      if (!S.countdown) return;
      S.countdown = S.countdown === "GO!" ? 0 : S.countdown === 1 ? "GO!" : S.countdown - 1;
      const el = document.getElementById("countdown");
      if (!S.countdown) { el && el.remove(); autoplay(); return; }
      if (el) el.innerHTML = `<span>${S.countdown}</span>`;
      if (S.countdown === "GO!") { Kit.beep(true); Kit.vroom(); } else Kit.beep(false);
      flash = setTimeout(tick, S.countdown === "GO!" ? 450 : 600);
    };
    flash = setTimeout(tick, 600);
  }

  function autoplay() { if (S.q && S.q.type === "listen") Kit.say(S.q.say); }

  function answer(ok) {
    const q = S.q;
    S.ok = ok;
    S.n++;
    Kit.mark(q.key, ok);
    Kit.markDay();
    S.spun = false;
    if (ok) {
      S.right++;
      S.streak++;
      S.boost = S.streak >= 3;
      S.me += S.boost ? 1.4 : 1;
      S.yes = Kit.pick(YES);
      S.earned++;
      Kit.addCoins(1);
      S.boost ? Kit.boost() : Kit.coin();
    } else {
      S.streak = 0;
      S.boost = false;
      S.spun = true;
      S.missed.push(q);
      Kit.spin();
    }
    for (const r of S.rivals) r.p += Math.max(0.3, r.speed + (Math.random() - 0.5) * 0.3);
    render();
    if (q.type !== "listen") setTimeout(() => Kit.say(q.say), ok ? 350 : 500);
    document.getElementById("next")?.focus({ preventScroll: true });
    document.getElementById("why")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function pick(i) {
    if (S.view !== "play" || S.picked !== null || S.countdown) return;
    S.picked = i;
    answer(S.q.options[i] === S.q.answer);
  }

  function check() {
    if (S.view !== "play" || S.picked !== null || S.countdown) return;
    const taps = S.taps || new Set();
    S.picked = -1;
    const want = S.q.answer;
    answer(taps.size === want.length && want.every((i) => taps.has(i)));
  }

  function next() {
    clearTimeout(flash);
    if (S.view !== "play" || S.picked === null) return;
    if (S.n >= S.queue.length) return finish();
    S.i++;
    S.q = S.queue[S.i];
    S.picked = null;
    S.taps = new Set();
    S.spun = false;
    render();
    autoplay();
  }

  function finish() {
    S.view = "done";
    if (!isPit()) {
      S.place = 1 + S.rivals.filter((r) => r.p > S.me).length;
      const bonus = COINS_FOR[S.place];
      S.earned += bonus;
      if (bonus) Kit.addCoins(bonus);
      S.newBest = Kit.win(D.id, S.place);
      if (S.place <= 3) Kit.fanfare();
    } else if (S.right) Kit.fanfare();
    render();
  }

  // ---------- microphone ----------
  async function mic(btn, text) {
    if (btn.classList.contains("rec")) return;
    btn.classList.add("rec");
    btn.textContent = "⏺";
    try {
      await Kit.say(text);
      btn.textContent = "🔴";
      await Kit.record(2600, () => { btn.textContent = "👂"; });
      Kit.say(text);
    } catch (e) {
      btn.textContent = "🚫";
      await new Promise((r) => setTimeout(r, 1200));
    }
    btn.classList.remove("rec");
    btn.textContent = "🎤";
  }

  // clicks shared by every page of an app (also the learn cards on the home screens)
  function wire(handlers = {}) {
    document.addEventListener("click", (e) => {
      const el = e.target.closest("[data-action]");
      if (!el || el.disabled) return;
      Kit.unlockAudio();
      const a = el.dataset.action;
      if (a === "kitSound") { Kit.toggleSound(); el.outerHTML = Kit.header().match(/<button[\s\S]*<\/button>/)[0]; return; }
      if (a === "say") return Kit.say(el.dataset.say);
      if (a === "slow") return Kit.say(el.dataset.say, true);
      if (a === "mic") return mic(el, el.dataset.say);
      if (handlers[a]) handlers[a](el);
    });
  }

  function startTrack(id) {
    tracks = window.TRACKS || [];
    if (id === "pit-stop") {
      Kit.prune(allKeys(Jiv.decks)); // this page loads every deck
      const keys = new Set(Kit.toReview());
      D = { id: "pit-stop", title: "Pit Stop", pool: Object.values(Jiv.decks).flatMap(questions).filter((q) => keys.has(q.key)) };
    } else D = Jiv.decks[id];
    S = { view: "home" };
    const t = trackInfo(id);
    if (t.colors) document.documentElement.style.setProperty("--accent", t.colors[0]);
    document.title = isPit() ? "Pit Stop" : D.title;
    wire({
      start: () => start(),
      pick: (el) => pick(+el.dataset.i),
      tile: (el) => {
        if (S.picked !== null) return;
        S.taps = S.taps || new Set();
        const i = +el.dataset.i;
        S.taps.has(i) ? S.taps.delete(i) : S.taps.add(i);
        el.classList.toggle("on", S.taps.has(i));
        Kit.tone(S.taps.has(i) ? 660 : 440, 0.06, "triangle", 0.1);
      },
      check: () => check(),
      next: () => next(),
      replay: () => Kit.say(S.q.say),
    });
    document.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || S.view !== "play") return;
      if (S.picked === null && S.q.options && /^[1-9]$/.test(e.key) && +e.key <= S.q.options.length) { Kit.unlockAudio(); pick(+e.key - 1); }
      else if (e.key === "Enter" && S.picked === null && S.q.type === "tap") { e.preventDefault(); check(); }
      else if (e.key === "Enter" && S.picked !== null && document.getElementById("next")) { e.preventDefault(); next(); }
    });
    window.Race.S = S;
    render();
  }

  window.Race = { start: startTrack, learnCard, questions, build, tiles, tokens, texts, allKeys, keyOf, wire, mic, finish: () => finish(), RIVALS, N, S: null };
})();
