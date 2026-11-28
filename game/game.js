// Grand Prix des Sons: the whole game.
//
// Each track has three steps:  📖 Learn (one rule card at a time, with a quick try)  →  🏋️ Practice lap
// (no rivals)  →  🏁 Race (against Escargot, Souris and Le Coq; a podium opens the next track).
//
// In practice and in the race the screen is split: the road on top, the question below. The kart drives up to
// each gate and WAITS there: there's no clock. Tap the right answer: the kart takes that lane and boosts through.
// Tap a wrong one: it bumps into the barrier, the rule shows, and you pick again. Your place in the race depends
// on how many gates you got right the first time.
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => Kit.esc(s);
  const marked = (s) => esc(s).replace(/\[([^\]]+)\]/g, '<span class="hl">$1</span>');
  const plain = (s) => String(s).replace(/[\[\]]/g, "");
  const enWord = (s) => esc(s).replace(/\[([^\]]+)\]/g, "<u>$1</u>");

  const SEG = Road.SEG;
  const RACE_GATES = 8, PRACTICE_GATES = 6, PER_LAP = 4;
  const FIRST = 50, GAP = 60, STOP = 4, LAP = FIRST + PER_LAP * GAP; // in segments
  const CRUISE = SEG * 22, BOOST = SEG * 42;
  const RIVALS = [
    { name: "Escargot", driver: "🐌", paint: "#84cc16", skill: 0.55 },
    { name: "Souris", driver: "🐭", paint: "#a78bfa", skill: 0.7 },
    { name: "Le Coq", driver: "🐓", paint: "#3d8bff", skill: 0.82 },
  ];
  const PLACE = ["", "1st", "2nd", "3rd", "4th"];
  const MEDAL = ["", "🥇", "🥈", "🥉", "🏁"];
  const YES = ["Yes!", "Bien joué !", "Exactly!", "Super!", "Bravo !", "Parfait !", "Nice!"];

  const ruleById = (id) => RULES.find((r) => r.id === id);
  const trackOfRule = (id) => TRACKS.findIndex((t) => t.rules.includes(id));
  const rulesOf = (ti) => (TRACKS[ti].rules.length ? TRACKS[ti].rules.map(ruleById) : RULES);

  // ---------- questions ----------
  const keyOf = (rule, it) => `${rule.id}|${it.t}|${it.t === "hear" ? it.a : it.w}`;
  // yes label, no label, the question, and the short texts for the signs over the road
  const SAID = ["🔊 Yes, say it", "🤫 No, silent", "Do you say the yellow letter?", "🔊 say it", "🤫 silent"];
  function build(rule, it) {
    const q = { key: keyOf(rule, it), rule, item: it, type: it.t, en: it.en || "" };
    if (it.t === "hear") {
      q.options = Kit.shuffle([it.a, ...it.d]).map((w) => ({ id: w, html: `<span class="opt-word">${esc(w)}</span>`, sign: w }));
      q.answer = it.a; q.say = it.a; q.word = it.a;
      q.ask = "👂 Which word do you hear?";
    } else if (it.t === "read") {
      q.options = Kit.shuffle([it.a, ...it.d]).map((id) => ({ id, html: chip(id), sign: `${SOUNDS[id].emoji} ${SOUNDS[id].name}` }));
      q.answer = it.a; q.say = plain(it.w); q.word = it.w;
      q.ask = "👀 How does the yellow part sound?";
    } else if (it.t === "said") {
      const l = rule.said || SAID;
      q.options = [{ id: "yes", html: `<span class="opt-word small">${esc(l[0])}</span>`, sign: l[3] }, { id: "no", html: `<span class="opt-word small">${esc(l[1])}</span>`, sign: l[4] }];
      q.answer = it.yes ? "yes" : "no"; q.say = plain(it.w); q.word = it.w;
      q.ask = `🤔 ${l[2]}`;
    } else {
      const syl = it.a.split("-");
      q.options = syl.map((s, i) => ({ id: String(i), html: `<span class="opt-word">${esc(s)}</span>`, sign: s }));
      q.answer = String(syl.length - 1); q.say = it.w; q.word = it.w;
      q.ask = "🎯 Which syllable gets the push?";
    }
    return q;
  }
  const allQuestions = (rules) => rules.flatMap((r) => r.items.map((it) => build(r, it)));
  const allKeys = () => RULES.flatMap((r) => r.items.map((it) => keyOf(r, it)));

  // the gates of a practice lap or a race: this track's rules first, a few from earlier tracks (missed ones first)
  function pickQuestions(ti, n) {
    const own = rulesOf(ti);
    const earlier = TRACKS[ti].rules.length ? TRACKS.slice(0, ti).flatMap((t) => t.rules).map(ruleById) : [];
    const cards = Kit.cards();
    const old = earlier.length ? Kit.order(allQuestions(earlier), cards, Math.round(n / 4)) : [];
    const mine = Kit.order(allQuestions(own), cards, n - old.length);
    return Kit.shuffle(mine.concat(old));
  }

  // ---------- sound cards ----------
  function chip(id) {
    const s = SOUNDS[id];
    return `<span class="chip-emoji">${s.emoji}</span><span class="chip-text"><b>${esc(s.name)}</b><small>${s.en ? `as in ${enWord(s.en)}` : esc(s.like)}</small></span>`;
  }
  function soundCard(id) {
    const s = SOUNDS[id];
    return `<div class="scard">
      <div class="scard-top"><span class="scard-emoji">${s.emoji}</span>
        <div class="scard-main"><p class="scard-name">${esc(s.name)}</p>
        <p class="scard-like">${s.en ? `like <b>${enWord(s.en)}</b>` : esc(s.like)}</p></div>
        ${s.word ? `<button class="hear-btn" data-action="say" data-say="${esc(s.word)}">🔊 ${esc(s.word)}</button>` : ""}</div>
      ${s.tip ? `<p class="scard-tip">💡 ${esc(s.tip)}</p>` : ""}
      ${s.spell ? `<p class="scard-spell">Spelled: <b>${esc(s.spell)}</b></p>` : ""}
    </div>`;
  }
  function exampleRow([w, en, shown]) {
    return `<li><button class="word" data-action="say" data-say="${esc(w)}"><span class="fr">🔊 ${esc(shown || w)}</span><span class="en">${esc(en)}</span></button>
      <button class="mini" data-action="slow" data-say="${esc(w)}" aria-label="Slowly">🐢</button></li>`;
  }
  function ruleCard(rule, opts = {}) {
    return `<div class="rcard ${opts.compact ? "compact" : ""}">
      <h3>${esc(rule.title)}</h3>
      ${rule.sounds.map(soundCard).join("")}
      <p class="rcard-text">${rule.rule}</p>
      ${opts.compact ? "" : `<ul class="words">${rule.examples.map(exampleRow).join("")}</ul>`}
    </div>`;
  }

  // ---------- progress ----------
  const learned = (ti) => !!Kit.load(`learned-${TRACKS[ti].id}`, false) || !TRACKS[ti].rules.length;
  const practiced = (ti) => !!Kit.load(`practiced-${TRACKS[ti].id}`, false);
  const unlocked = (i) => i === 0 || (Kit.trophy(TRACKS[i - 1].id) >= 1 && Kit.trophy(TRACKS[i - 1].id) <= 3);

  // ---------- the question box (learn, practice and race all use it) ----------
  let Q = null; // { q, wrong: Set, hinted, solved, mode, on: { right, wrong } }
  function ask(q, mode, on = {}, lanes = null) {
    Q = { q, wrong: new Set(), hinted: false, solved: false, mode, on, lanes };
    drawQ();
    if (q.type === "hear") setTimeout(() => { if (Q && Q.q === q && !Q.solved) Kit.say(q.say); }, 450);
  }
  function drawQ() {
    const box = $("#qbox");
    if (!box || !Q) return;
    const { q } = Q;
    let prompt;
    if (q.type === "hear") prompt = `<div class="q-listen"><button class="play-big" data-action="replay" aria-label="Play the word">🔊</button><button class="mini" data-action="slow" data-say="${esc(q.say)}" aria-label="Slowly">🐢</button></div>`;
    else prompt = `<p class="q-word">${marked(q.word)}${Q.solved || q.type === "stress" ? ` <button class="mini" data-action="say" data-say="${esc(q.say)}" aria-label="Hear it">🔊</button>` : ""}</p>${q.en && q.en.toLowerCase() !== plain(q.word).toLowerCase() ? `<p class="q-en">${esc(q.en)}</p>` : ""}`;
    const opts = q.options.map((o, i) => {
      const lane = Q.lanes ? ` lane-${Q.lanes[i]}` : ""; // on the road: the colour of that lane's sign
      const cls = (Q.solved && o.id === q.answer ? "right" : Q.wrong.has(o.id) ? "wrong" : Q.solved ? "dim" : "") + lane;
      return `<button class="opt ${cls}" data-action="answer" data-id="${esc(o.id)}" ${Q.solved || Q.wrong.has(o.id) ? "disabled" : ""}>${o.html}${Q.wrong.has(o.id) ? '<span class="x">✖</span>' : ""}</button>`;
    }).join("");
    let after = "";
    if (Q.solved) {
      const right = q.options.find((o) => o.id === q.answer);
      const shown = q.type === "hear" ? `<b>${esc(q.answer)}</b>` : `${marked(q.word)} → <b>${q.type === "read" ? `${SOUNDS[q.answer].emoji} ${esc(SOUNDS[q.answer].name)}` : esc(right.sign)}</b>`;
      after = `<div class="fb good pop"><p><b>✅ ${Q.wrong.size ? "Got it!" : Kit.pick(YES)}</b> ${shown}${q.en ? ` <span class="muted">(${esc(q.en)})</span>` : ""}</p>
        ${Q.mode === "learn" ? `<button class="btn primary" data-action="learn-next">Next ›</button>` : ""}</div>`;
    } else if (Q.wrong.size) {
      const lastWrong = [...Q.wrong].pop(), s = q.type === "read" ? SOUNDS[lastWrong] : null;
      const trap = s && s.trap ? `<p><b>${s.emoji} ${esc(s.name)}</b> as in <i>${enWord(s.en)}</i> is how English would read it. French doesn't!</p>` : "";
      after = `<div class="fb bad pop"><p class="fb-title">💥 Not that one. Here's the rule:</p>${trap}${ruleCard(q.rule, { compact: true })}<p class="fb-again">Now pick another answer ⬆️</p></div>`;
    } else if (Q.hinted) {
      after = `<div class="fb hint pop"><p class="fb-title">💡 The rule:</p>${ruleCard(q.rule, { compact: true })}</div>`;
    }
    box.innerHTML = `<div class="q">
      <p class="q-ask">${esc(q.ask)}</p>
      ${prompt}
      <div class="opts ${q.options.length === 3 ? "three" : "two"} ${q.type}">${opts}</div>
      ${!Q.solved && !Q.wrong.size && !Q.hinted ? `<button class="hint-btn" data-action="hint">💡 Show me the rule</button>` : ""}
      ${after}
    </div>`;
  }
  function choose(id) {
    if (!Q || Q.solved || Q.wrong.has(id)) return;
    const q = Q.q;
    if (id === q.answer) {
      Q.solved = true;
      const first = Q.wrong.size === 0;
      Kit.mark(q.key, first && !Q.hinted);
      Kit.markDay();
      Kit.boost();
      drawQ();
      setTimeout(() => Kit.say(q.say), q.type === "hear" ? 50 : 200);
      if (Q.on.right) Q.on.right({ first, tries: Q.wrong.size, hinted: Q.hinted, id });
    } else {
      Q.wrong.add(id);
      Kit.spin();
      drawQ();
      $("#qbox .fb")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      if (Q.on.wrong) Q.on.wrong(id);
    }
  }

  // ---------- the canvas ----------
  const canvas = $("#road"), ctx = canvas.getContext("2d");
  let W = 0, H = 0;
  function resize() {
    const split = document.body.dataset.screen === "play";
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = split ? Math.max(200, Math.round(window.innerHeight * 0.38)) : window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    document.documentElement.style.setProperty("--road-h", H + "px");
  }
  addEventListener("resize", resize);

  // ---------- driving ----------
  let screen = "title";
  let R = null;      // the race or practice lap being driven
  const cruise = { track: Road.build("city", 400, 1), position: 0, t: 0, skyX: 0 };
  let last = performance.now();
  const debug = { timeScale: 1 };

  function newRun(ti, mode) {
    const t = TRACKS[ti];
    const n = mode === "race" ? RACE_GATES : PRACTICE_GATES;
    const track = Road.build(t.theme, LAP, ti + 3);
    const gates = pickQuestions(ti, n).map((q, i) => {
      const lanes = q.options.length === 2 ? [0, 2] : [0, 1, 2];
      const signs = [null, null, null];
      q.options.forEach((o, k) => { signs[lanes[k]] = o.sign; });
      return { dist: (FIRST + i * GAP) * SEG, q, lanes, signs, wrong: [], good: null };
    });
    for (let g = 0; g < PER_LAP; g++) track.segments[FIRST + g * GAP].gateLine = true;
    R = {
      ti, mode, track, gates, next: 0, phase: "countdown", countdown: mode === "race" ? 3 : 0.01,
      dist: 0, speed: 0, playerX: Road.LANES[1], lane: 1, lean: 0, shake: 0, t: 0, skyX: 0,
      finish: mode === "race" ? 2 * LAP * SEG + 3 * SEG : gates[gates.length - 1].dist + 30 * SEG,
      me: 0, coins: 0, firsts: 0, results: [],
      rivals: mode === "race" ? RIVALS.map((r, i) => ({ ...r, score: 0, grid: (3 + i * 3) * SEG, off: (3 + i * 3) * SEG, x: Road.LANES[[0, 2, 1][i]], lane: [0, 2, 1][i] })) : [],
    };
    window.Game.R = R;
  }

  function frame(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)) * debug.timeScale;
    last = now;
    requestAnimationFrame(frame);
    if (screen === "play" && R) { if (!R.paused) step(dt); draw(); }
    else drawCruise(dt);
  }

  function drawCruise(dt) {
    const c = cruise;
    c.t += dt;
    c.position = (c.position + CRUISE * 0.5 * dt) % c.track.length;
    c.skyX += Road.find(c.track, c.position).curve * dt * 30;
    const k = Kit.kart();
    Road.render(ctx, W, H, { track: c.track, position: c.position, playerX: Road.LANES[1], karts: [], gates: [], skyX: c.skyX, t: c.t, speedRatio: 0.5, pad: 120, player: { paint: k.paint, driver: k.driver, bounce: Math.sin(c.t * 18) * 0.8 } });
  }

  const stopAt = (g) => g.dist - Road.PLAYER_Z - STOP * SEG;

  function step(dt) {
    R.t += dt;
    if (R.phase === "countdown") {
      const before = Math.ceil(R.countdown);
      R.countdown -= dt;
      if (Math.ceil(R.countdown) !== before && R.countdown > 0) Kit.beep(false);
      hud();
      if (R.countdown > 0) return;
      if (R.mode === "race") { Kit.beep(true); Kit.vroom(); }
      R.phase = "approach";
      askGate();
    }
    const g = R.gates[R.next];
    let target = 0;
    if (R.phase === "approach") {
      const left = stopAt(g) - R.dist;
      target = Math.max(0, Math.min(CRUISE, left * 2.4));
      if (left < SEG * 0.15) { R.phase = "wait"; R.speed = 0; R.dist = stopAt(g); }
    } else if (R.phase === "pass") {
      target = BOOST;
      if (R.dist + Road.PLAYER_Z > g.dist + SEG * 3) nextGate();
    } else if (R.phase === "finish") {
      target = BOOST * 0.8;
      if (R.dist >= R.finish) endRun();
    }
    if (R.phase !== "wait") { // "bumped" brakes to a stop where it is
      R.speed += (target - R.speed) * Math.min(1, dt * (target > R.speed ? 2.5 : 6));
      R.dist += R.speed * dt;
    }
    const want = Road.LANES[R.lane];
    R.lean = Math.max(-1, Math.min(1, (want - R.playerX) * 6));
    R.playerX += (want - R.playerX) * Math.min(1, dt * 7);
    R.shake = Math.max(0, R.shake - dt);
    R.skyX += Road.find(R.track, R.dist % R.track.length).curve * (R.speed / CRUISE) * dt * 30;
    for (const r of R.rivals) {
      const want = r.grid + (r.score - R.me) * GAP * SEG * 0.45;
      r.off += (want - r.off) * Math.min(1, dt * 1.5);
      r.x += (Road.LANES[r.lane] - r.x) * Math.min(1, dt * 2);
    }
    hud();
  }

  function askGate() {
    const g = R.gates[R.next];
    ask(g.q, R.mode, {
      right: (res) => {
        g.good = g.lanes[g.q.options.findIndex((o) => o.id === g.q.answer)];
        R.lane = g.good;
        R.me += res.first ? (res.hinted ? 0.75 : 1) : res.tries === 1 ? 0.5 : 0.25;
        if (res.first && !res.hinted) R.firsts++;
        R.coins += res.first ? 3 : 1;
        R.results.push({ q: g.q, first: res.first && !res.hinted });
        for (const r of R.rivals) { r.score += Math.random() < r.skill ? 1 : Math.random() < 0.6 ? 0.5 : 0.25; r.lane = Math.floor(Math.random() * 3); }
        R.phase = "pass";
      },
      wrong: (id) => {
        g.wrong.push(g.lanes[g.q.options.findIndex((o) => o.id === id)]);
        R.lane = g.wrong[g.wrong.length - 1];
        R.shake = 0.6;
        if (R.phase === "approach") R.phase = "bumped";
      },
    }, g.lanes);
    hud();
  }

  function nextGate() {
    R.next++;
    if (R.next >= R.gates.length) { R.phase = "finish"; Q = null; $("#qbox").innerHTML = `<div class="q"><p class="q-ask center">🏁 All gates done: sprint to the finish!</p></div>`; return; }
    R.phase = "approach";
    askGate();
  }

  function endRun() {
    R.phase = "done";
    if (R.mode === "race") {
      R.place = 1 + R.rivals.filter((r) => r.score > R.me).length;
      R.coins += [0, 10, 6, 4, 0][R.place];
      R.newBest = Kit.win(TRACKS[R.ti].id, R.place);
      if (R.place <= 3) Kit.fanfare();
    } else {
      Kit.save(`practiced-${TRACKS[R.ti].id}`, true);
      Kit.fanfare();
    }
    Kit.addCoins(R.coins);
    show("results");
  }

  function draw() {
    const g = R.gates[R.next];
    Road.render(ctx, W, H, {
      track: R.track, position: R.dist % R.track.length, playerX: R.playerX, skyX: R.skyX, t: R.t,
      speedRatio: R.speed / CRUISE, pad: 6, fit: 1.0,
      player: { ...Kit.kart(), boost: R.phase === "pass" || R.phase === "finish", lean: R.lean, shake: R.shake,
        bounce: R.phase === "wait" ? Math.sin(R.t * 30) * 0.6 : Math.sin(R.t * 22) * 1.2 * (R.speed / CRUISE) },
      karts: R.rivals.map((r) => ({ z: (R.dist + r.off) % R.track.length, x: r.x, paint: r.paint, driver: r.driver })),
      gates: R.gates.slice(R.next, R.next + 2).map((x) => ({ z: x.dist % R.track.length, lanes: x.signs, wrong: x.wrong, good: x.good, current: x === g })),
    });
  }

  function hud() {
    const el = $("#hud");
    if (!el || !R) return;
    const n = Math.min(R.next + 1, R.gates.length);
    const place = 1 + R.rivals.filter((r) => r.score > R.me).length;
    const waiting = (R.phase === "wait" || R.phase === "bumped") && Q && !Q.solved;
    const html = `${R.mode === "race" ? `<span class="hud-place">${PLACE[place]}</span>` : `<span class="hud-tag">🏋️ Practice</span>`}
      <span class="hud-pill">Gate ${n}/${R.gates.length}</span><span class="hud-pill gold">🪙 ${R.coins}</span>
      ${R.phase === "countdown" && R.countdown > 0 ? `<span class="hud-count">${Math.ceil(R.countdown)}</span>` : ""}
      ${waiting ? `<span class="hud-wait">⏸ The kart waits for your answer</span>` : ""}`;
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  // ---------- screens ----------
  function show(name, arg) {
    screen = name;
    Q = null; // a question belongs to the screen that asked it
    document.body.dataset.screen = name;
    resize();
    $("#card").classList.remove("on");
    $("#screen").innerHTML = SCREENS[name](arg);
    $("#screen").scrollTop = 0;
    if (name === "learn") learnAsk();
    if (name === "play") hud();
  }

  function topbar(back = "title", label = "Menu", ti) {
    return `<header class="top"><button class="back" data-action="go" data-to="${back}" ${ti !== undefined ? `data-ti="${ti}"` : ""}>‹ ${label}</button>
      <span class="top-right"><span class="coins">🪙 <b>${Kit.coins()}</b></span>
      <button class="sound" data-action="kitSound" aria-label="Sound effects" aria-pressed="${Kit.soundOn()}">${Kit.soundOn() ? "🎵" : "🔕"}</button></span></header>`;
  }

  let LS = null; // learning: { ti, i: rule index, tries: quick tries done on this rule }

  const SCREENS = {
    title() {
      const cur = Math.max(0, TRACKS.findIndex((t, i) => unlocked(i) && !Kit.trophy(t.id)));
      const trophies = TRACKS.filter((t) => Kit.trophy(t.id)).length;
      const fresh = !Kit.load("answers", 0);
      return `<div class="title-screen">
        <div class="logo-box"><p class="logo-small">Jiv's</p><h1 class="logo">Grand Prix<br><span>des Sons</span></h1>
          <p class="tagline">Race your way to reading French. 🏁</p></div>
        <div class="menu">
          <button class="btn primary big" data-action="go" data-to="hub" data-ti="${cur}">▶ ${fresh ? "Start" : "Play"}: ${esc(TRACKS[cur].name)}</button>
          <button class="btn" data-action="go" data-to="tracks">🗺️ Tracks <span class="pill">${trophies}/${TRACKS.length} 🏆</span></button>
          <div class="two-btn"><button class="btn" data-action="go" data-to="sounds">🔊 Sound Chart</button><button class="btn" data-action="go" data-to="sheet">📜 Rule Sheet</button></div>
          <div class="two-btn"><button class="btn" data-action="howto">❓ How to play</button><button class="btn" data-action="go" data-to="garage">🏎️ Garage</button></div>
        </div>
      </div>`;
    },

    tracks() {
      return `${topbar()}<div class="panel"><h1>🗺️ Tracks</h1>
        <p class="muted">Each track teaches a few rules. Learn them, practise, then race. A podium opens the next track.</p>
        <ul class="track-list">${TRACKS.map((t, i) => {
          const open = unlocked(i), best = Kit.trophy(t.id);
          const rules = t.rules.length ? t.rules.map((id) => ruleById(id).title).join(" · ") : "Every rule, all mixed up: the final!";
          return `<li><button class="track ${open ? "" : "locked"}" data-action="${open ? "go" : "locked"}" data-to="hub" data-ti="${i}">
            <span class="track-no">${open ? i + 1 : "🔒"}</span>
            <span class="track-body"><span class="track-name">${esc(t.name)} ${best ? MEDAL[best] : ""}</span><span class="track-rules">${esc(rules)}</span></span>
            <span class="track-theme">${Road.THEMES[t.theme].icon}</span></button></li>`;
        }).join("")}</ul></div>`;
    },

    // a track: its three steps
    hub(ti) {
      ti = +ti || 0;
      const t = TRACKS[ti], best = Kit.trophy(t.id), final = !t.rules.length;
      const L = learned(ti), P = practiced(ti);
      const step = (n, icon, title, sub, action, open, done, primary) => `<button class="step ${open ? "" : "locked"} ${primary ? "next" : ""}" data-action="${open ? action : "locked"}" data-ti="${ti}">
        <span class="step-no">${done ? "✓" : open ? n : "🔒"}</span><span class="step-body"><b>${icon} ${title}</b><small>${sub}</small></span><span class="step-go">${open ? "›" : ""}</span></button>`;
      return `${topbar("tracks", "Tracks")}<div class="panel">
        <p class="track-kicker">Track ${ti + 1} · ${Road.THEMES[t.theme].icon}</p>
        <h1>${esc(t.name)}</h1>
        ${final ? `<p class="muted">The final: every gate can ask any rule. Read the Rule Sheet first if you like!</p>`
          : `<p class="label">You'll learn</p><ul class="rule-chips">${t.rules.map((id) => { const r = ruleById(id); return `<li>${r.sounds[0] ? SOUNDS[r.sounds[0]].emoji : "⭐"} ${esc(r.title)}</li>`; }).join("")}</ul>`}
        <div class="steps">
          ${final ? step(1, "📜", "Read the Rule Sheet", "Every rule on one page", "sheet", true, false, false)
            : step(1, "📖", "Learn the rules", "One card at a time. Tap the words to hear them.", "learn", true, L, !L)}
          ${step(2, "🏋️", "Practice lap", "6 gates, no rivals, take your time", "practice", L, P, L && !P)}
          ${step(3, "🏁", "Race!", best ? `Best: ${MEDAL[best]} ${PLACE[best]}` : "8 gates vs Escargot 🐌, Souris 🐭, Le Coq 🐓", "race", L && (P || final), best > 0, L && (P || final))}
        </div>
        <p class="muted small center">The kart waits at every gate: no rush. Right on the first try = more speed.</p>
      </div>`;
    },

    // learn: one rule card at a time, then two quick tries
    learn(ti) {
      ti = +ti || 0;
      if (!LS || LS.ti !== ti) LS = { ti, i: 0, tries: 0 };
      const rules = rulesOf(ti), r = rules[LS.i];
      return `${topbar("hub", "Track", ti)}<div class="panel learn">
        <p class="learn-progress">${rules.map((_, k) => `<i class="${k < LS.i ? "done" : k === LS.i ? "on" : ""}"></i>`).join("")} <span>Rule ${LS.i + 1} of ${rules.length}</span></p>
        ${ruleCard(r)}
        <div class="try"><p class="label">✍️ Try it</p><div id="qbox"></div></div>
        <div class="learn-nav">
          <button class="btn" data-action="learn-move" data-v="-1" ${LS.i === 0 ? "disabled" : ""}>‹ Back</button>
          <button class="btn primary" data-action="learn-move" data-v="1">${LS.i === rules.length - 1 ? "Done! ✓" : "Next rule ›"}</button>
        </div>
      </div>`;
    },

    play() {
      return `<div class="hud" id="hud"></div>
        <button class="pause-btn" data-action="pause" aria-label="Pause">⏸</button>
        <div class="play-panel"><div id="qbox"></div></div>`;
    },

    results() {
      const t = TRACKS[R.ti];
      const missed = R.results.filter((x) => !x.first);
      const list = missed.length ? `<p class="label">To remember</p><ul class="recap">${missed.map((x) => `<li>
          <p class="rp">${x.q.type === "hear" ? `👂 <b>${esc(x.q.answer)}</b>` : marked(x.q.word)} <button class="mini" data-action="say" data-say="${esc(x.q.say)}" aria-label="Hear it">🔊</button></p>
          <p class="muted small">${esc(x.q.rule.title)}</p></li>`).join("")}</ul>` : `<p class="center">Every gate right on the first try! 🏆</p>`;
      const next = TRACKS[R.ti + 1];
      if (R.mode === "practice") {
        return `${topbar("hub", "Track", R.ti)}<div class="panel">
          <div class="finish-card"><p class="label">${esc(t.name)} · Practice</p><p class="trophy">🏋️</p>
          <p class="huge" id="score">${R.firsts} / ${R.gates.length}</p><p>right on the first try</p></div>
          ${list}
          <button class="btn primary big" data-action="race" data-ti="${R.ti}">🏁 Race now!</button>
          <button class="btn" data-action="practice" data-ti="${R.ti}">🏋️ Practise again</button>
          <button class="btn" data-action="learn" data-ti="${R.ti}">📖 Look at the rules again</button></div>`;
      }
      const podium = [], others = R.rivals.slice().sort((a, b) => b.score - a.score);
      let oi = 0;
      for (let p = 1; p <= 4; p++) podium.push(p === R.place ? { name: "You", ...Kit.kart(), me: true } : others[oi++]);
      return `${topbar("hub", "Track", R.ti)}<div class="panel">
        <div class="finish-card"><p class="label">${esc(t.name)}</p><p class="trophy">${MEDAL[R.place]}</p>
          <p class="huge" id="score">${PLACE[R.place]} place</p>
          <p>${R.newBest ? "New best trophy! " : ""}${["", "You won the race! 🏆", "So close! Second place.", "On the podium!", "Keep practising, you'll catch them!"][R.place]}</p></div>
        <ol class="podium">${podium.map((r, i) => `<li class="${r.me ? "me" : ""}"><span class="pos">${MEDAL[i + 1]}</span><img src="${Road.kart(r.paint, r.driver).toDataURL()}" alt=""><span>${esc(r.name)}</span></li>`).join("")}</ol>
        <div class="scores"><div class="score"><strong>${R.firsts}/${R.gates.length}</strong><span>first try</span></div><div class="score"><strong>+${R.coins} 🪙</strong><span>coins</span></div></div>
        ${R.place <= 3 && next ? `<p class="unlock">🔓 Next track open: <b>${esc(next.name)}</b></p>` : ""}
        ${list}
        ${R.place <= 3 && next ? `<button class="btn primary" data-action="go" data-to="hub" data-ti="${R.ti + 1}">Next track: ${esc(next.name)} ›</button>` : ""}
        <button class="btn ${R.place <= 3 && next ? "" : "primary"}" data-action="race" data-ti="${R.ti}">Race again 🔁</button>
        <button class="btn" data-action="practice" data-ti="${R.ti}">🏋️ Practice lap</button></div>`;
    },

    sounds() {
      const group = (title, ids) => `<h2 class="section-title">${title}</h2>${ids.map(soundCard).join("")}`;
      return `${topbar()}<div class="panel">
        <h1>🔊 Sound Chart</h1>
        <p class="muted">Every French sound, matched with an English word you already know. Tap 🔊 to hear it in French. The sounds English doesn't have come with a tip.</p>
        ${group("🍋 Vowels", ["oo", "u", "wa", "oh", "eu", "eh", "ay", "uh", "ee"])}
        ${group("👃 Nose sounds", ["an", "on", "in"])}
        ${group("🔠 Consonants", ["s", "k", "z", "zh", "g", "sh", "ny", "y", "l", "n", "f", "t", "r"])}
        ${group("🤫 Silent letters", ["silent"])}
      </div>`;
    },

    sheet() {
      const cards = Kit.cards();
      return `${topbar()}<div class="panel sheet">
        <h1>📜 Rule Sheet</h1>
        <p class="muted">Every rule for reading French out loud, on one page. Tap a word to hear it. The dots show your gates: green right, red to fix.</p>
        ${SECTIONS.map((s) => `<h2 class="section-title">${s.icon} ${esc(s.title)}</h2>${RULES.filter((r) => r.section === s.id).map((r) => {
          const dots = r.items.map((it) => { const c = cards[keyOf(r, it)]; return `<i class="${c ? (c.miss ? "bad" : "good") : ""}"></i>`; }).join("");
          return `<div class="sheet-rule">${ruleCard(r)}<p class="sheet-meta"><span class="pill">Track ${trackOfRule(r.id) + 1}</span><span class="dots">${dots}</span></p></div>`;
        }).join("")}`).join("")}
      </div>`;
    },

    garage() {
      const coins = Kit.coins(), k = Kit.kart();
      const grid = (list, kind, cur) => `<div class="pick-grid">${list.map(([v, need]) => {
        const locked = coins < need;
        return `<button class="pick ${v === cur ? "on" : ""}" data-action="${locked ? "locked" : kind}" data-v="${esc(v)}" aria-pressed="${v === cur}">
          ${kind === "driver" ? v : `<span class="swatch" style="background:${v}"></span>`}${locked ? `<span class="lock">🔒 ${need}</span>` : ""}</button>`;
      }).join("")}</div>`;
      return `${topbar()}<div class="panel"><h1>🏎️ Garage</h1>
        <div class="garage-kart"><img src="${Road.kart(k.paint, k.driver).toDataURL()}" alt="Your kart"></div>
        <p class="center">🪙 ${coins} coins · drivers and paint unlock as you collect coins (nothing is spent)</p>
        <p class="label">Driver</p>${grid(Kit.DRIVERS, "driver", k.driver)}
        <p class="label">Paint</p>${grid(Kit.PAINTS, "paint", k.paint)}</div>`;
    },
  };

  // the two quick tries under each rule card: listening first, if the rule has listening gates
  function learnAsk() {
    const r = rulesOf(LS.ti)[LS.i];
    const items = r.items.filter((it) => it.t === "hear").concat(r.items.filter((it) => it.t !== "hear"));
    ask(build(r, items[LS.tries % items.length]), "learn");
  }

  // ---------- how to play ----------
  const HOWTO = [
    ["🏎️", "Each track has 3 steps", "📖 <b>Learn</b> the rules, one card at a time → 🏋️ <b>Practice lap</b> → 🏁 <b>Race</b> against Escargot, Souris and Le Coq."],
    ["⏸", "No rush", "The road is on top, the question below. Your kart drives to each gate and <b>waits for you</b>. Read it, listen (🔊, 🐢 for slow), then answer."],
    ["👆", "Tap the answer", "Your kart takes that lane. ✅ Right: <b>turbo</b> through the gate! 💥 Wrong: you bump, the rule shows, and you pick again."],
    ["🔊", "Sounds = English words", "An answer like <b>🐺 oo</b> means “as in f<u>oo</u>d”. The <b>Sound Chart</b> lists them all. Stuck? Tap <b>💡 Show me the rule</b>."],
    ["🏆", "Win the race", "Right on the first try = more speed. Finish on the podium (top 3) to open the next track."],
  ];
  let howtoThen = null;
  function howto(i = 0, then) {
    const [icon, title, text] = HOWTO[i];
    if (i === 0) howtoThen = then || null;
    $("#card").innerHTML = `<div class="howto pop">
      <p class="howto-icon">${icon}</p><h2>${title}</h2><p>${text}</p>
      <p class="howto-dots">${HOWTO.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</p>
      <button class="btn primary" data-action="howto-next" data-i="${i + 1}">${i + 1 < HOWTO.length ? "Next ›" : howtoThen ? "Let's go! 🏁" : "Got it!"}</button></div>`;
    $("#card").classList.add("on");
  }

  function startRun(ti, mode) {
    const go = () => { newRun(ti, mode); show("play"); if (mode === "race") Kit.beep(false); };
    if (!Kit.load("howto-seen", false)) { Kit.save("howto-seen", true); return howto(0, go); }
    go();
  }

  function pause() {
    if (!R || R.paused) return;
    R.paused = true;
    $("#card").innerHTML = `<div class="howto pop"><p class="howto-icon">⏸</p><h2>Paused</h2>
      <button class="btn primary" data-action="resume">Keep going ›</button>
      <details class="pause-rules"><summary>📖 This track's rules</summary>${rulesOf(R.ti).slice(0, 8).map((r) => ruleCard(r, { compact: true })).join("")}</details>
      <button class="btn" data-action="quit">Quit</button></div>`;
    $("#card").classList.add("on");
  }

  // ---------- input ----------
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el || el.disabled) return;
    Kit.unlockAudio();
    const a = el.dataset.action, ti = +el.dataset.ti || 0;
    if (a === "go") return show(el.dataset.to, el.dataset.ti);
    if (a === "say") return Kit.say(el.dataset.say);
    if (a === "slow") return Kit.say(el.dataset.say, true);
    if (a === "replay") return Q && Kit.say(Q.q.say);
    if (a === "answer") return choose(el.dataset.id);
    if (a === "hint") { if (Q) { Q.hinted = true; drawQ(); } return; }
    if (a === "learn") { LS = { ti, i: 0, tries: 0 }; return show("learn", ti); }
    if (a === "practice") return startRun(ti, "practice");
    if (a === "race") return startRun(ti, "race");
    if (a === "sheet") return show("sheet");
    if (a === "learn-next") {
      LS.tries++;
      if (LS.tries < 2) return learnAsk();
      Q = null;
      $("#qbox").innerHTML = `<p class="good-note">✅ Nice! ${LS.i === rulesOf(LS.ti).length - 1 ? "That was the last rule: tap Done!" : "On to the next rule ⬇️"}</p>`;
      return;
    }
    if (a === "learn-move") {
      const n = rulesOf(LS.ti).length, i = LS.i + +el.dataset.v;
      if (i >= n) { Kit.save(`learned-${TRACKS[LS.ti].id}`, true); Kit.fanfare(); return show("hub", LS.ti); }
      LS = { ti: LS.ti, i: Math.max(0, i), tries: 0 };
      return show("learn", LS.ti);
    }
    if (a === "howto") return howto(0);
    if (a === "howto-next") {
      const i = +el.dataset.i;
      if (i < HOWTO.length) return howto(i);
      $("#card").classList.remove("on");
      const then = howtoThen;
      howtoThen = null;
      if (then) then();
      return;
    }
    if (a === "pause") return pause();
    if (a === "resume") { $("#card").classList.remove("on"); if (R) { R.paused = false; last = performance.now(); } return; }
    if (a === "quit") { R = null; Q = null; return show("title"); }
    if (a === "kitSound") { Kit.toggleSound(); el.textContent = Kit.soundOn() ? "🎵" : "🔕"; return; }
    if (a === "locked") return Kit.spin();
    if (a === "driver" || a === "paint") { const k = Kit.kart(); k[a] = el.dataset.v; Kit.save("kart", k); Kit.vroom(); return show("garage"); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !Q || !$("#qbox")) return;
    if (/^[1-4]$/.test(e.key) && Q.q.options[+e.key - 1]) { Kit.unlockAudio(); choose(Q.q.options[+e.key - 1].id); }
    else if (e.key === "h") { Q.hinted = true; drawQ(); }
    else if (e.key === " " && Q.q.type === "hear") { e.preventDefault(); Kit.say(Q.q.say); }
    else if (e.key === "Escape" && screen === "play") pause();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden && screen === "play") pause(); });

  Kit.prune(allKeys());
  window.Game = {
    show, build, keyOf, allQuestions, pickQuestions, debug, R: null,
    get Q() { return Q; },
    get screen() { return screen; },
    // tests: answer the open question right, or wrong on purpose
    answer(right) {
      if (!Q || Q.solved) return false;
      const o = right ? Q.q.options.find((x) => x.id === Q.q.answer) : Q.q.options.find((x) => x.id !== Q.q.answer && !Q.wrong.has(x.id));
      if (o) choose(o.id);
      return !!o;
    },
  };
  show("title");
  requestAnimationFrame(frame);
})();
