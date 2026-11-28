// Grand Prix des Sons: one screen, one game. The road on top, the panel below.
//
// Open it: the current race is ready, tap Start. The kart drives to each gate and waits for your answer.
// The first time a rule comes up, its card shows first (the sound, its English match, words to tap and hear).
// Right answer: the kart boosts through. Wrong: it bumps, the rule shows, pick again. After 8 gates: your place,
// what to remember, and the next race (a podium opens it). The 8 races (game/rules.js TRACKS) go in order.
// Coins from right answers unlock drivers and paint in the garage (a button on the start and results screens).
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => Kit.esc(s);
  const marked = (s) => esc(s).replace(/\[([^\]]+)\]/g, '<span class="hl">$1</span>');
  const plain = (s) => String(s).replace(/[\[\]]/g, "");
  const enWord = (s) => esc(s).replace(/\[([^\]]+)\]/g, "<u>$1</u>");

  const SEG = Road.SEG;
  const GATES = 8, PER_LAP = 4;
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
  const rulesOf = (ti) => (TRACKS[ti].rules.length ? TRACKS[ti].rules.map(ruleById) : RULES);

  // ---------- questions ----------
  const keyOf = (rule, it) => `${rule.id}|${it.t}|${it.t === "hear" ? it.a : it.w}`;
  // yes answer, no answer, the question, and the short texts for the signs over the road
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

  // a race's gates: mostly this race's rules, a couple from earlier races (missed ones first)
  function pickQuestions(ti, n) {
    const earlier = TRACKS[ti].rules.length ? TRACKS.slice(0, ti).flatMap((t) => t.rules).map(ruleById) : [];
    const cards = Kit.cards();
    const old = earlier.length ? Kit.order(allQuestions(earlier), cards, Math.round(n / 4)) : [];
    const mine = Kit.order(allQuestions(rulesOf(ti)), cards, n - old.length);
    // rules not met yet come first, in the order of the sheet, so they're explained one after the other
    const order = RULES.map((r) => r.id), seen = seenRules();
    const rank = (q) => (seen.includes(q.rule.id) ? 999 : order.indexOf(q.rule.id));
    return Kit.shuffle(mine.concat(old)).sort((a, b) => rank(a) - rank(b));
  }

  // ---------- cards ----------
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
  function ruleCard(rule, full) {
    return `<div class="rcard">
      <h3>${esc(rule.title)}</h3>
      ${rule.sounds.map(soundCard).join("")}
      <p class="rcard-text">${rule.rule}</p>
      ${full ? `<ul class="words">${rule.examples.map(([w, en, shown]) => `<li><button class="word" data-action="say" data-say="${esc(w)}"><span class="fr">🔊 ${esc(shown || w)}</span><span class="en">${esc(en)}</span></button>
        <button class="mini" data-action="slow" data-say="${esc(w)}" aria-label="Slowly">🐢</button></li>`).join("")}</ul>` : ""}
    </div>`;
  }

  // ---------- progress ----------
  const seenRules = () => Kit.load("rules-seen", []) || [];
  const seeRule = (id) => { const s = seenRules(); if (!s.includes(id)) { s.push(id); Kit.save("rules-seen", s); } };
  let ti = Math.min(TRACKS.length - 1, Math.max(0, +Kit.load("track", 0) || 0));

  // ---------- the panel under the road ----------
  const panel = (html) => { $("#panel").innerHTML = html; $("#panel").scrollTop = 0; };

  let Q = null; // the open question: { q, wrong: Set, hinted, solved, lanes, on: { right, wrong } }
  function ask(q, lanes, on) {
    Q = { q, wrong: new Set(), hinted: false, solved: false, lanes, on };
    drawQ();
    if (q.type === "hear") setTimeout(() => { if (Q && Q.q === q && !Q.solved) Kit.say(q.say); }, 450);
  }
  function drawQ() {
    if (!Q) return;
    const { q } = Q;
    const prompt = q.type === "hear"
      ? `<div class="q-listen"><button class="play-big" data-action="replay" aria-label="Play the word">🔊</button><button class="mini" data-action="slow" data-say="${esc(q.say)}" aria-label="Slowly">🐢</button></div>`
      : `<p class="q-word">${marked(q.word)}${Q.solved || q.type === "stress" ? ` <button class="mini" data-action="say" data-say="${esc(q.say)}" aria-label="Hear it">🔊</button>` : ""}</p>${q.en && q.en.toLowerCase() !== plain(q.word).toLowerCase() ? `<p class="q-en">${esc(q.en)}</p>` : ""}`;
    const opts = q.options.map((o, i) => {
      const cls = (Q.solved && o.id === q.answer ? "right" : Q.wrong.has(o.id) ? "wrong" : Q.solved ? "dim" : "") + ` lane-${Q.lanes[i]}`;
      return `<button class="opt ${cls}" data-action="answer" data-id="${esc(o.id)}" ${Q.solved || Q.wrong.has(o.id) ? "disabled" : ""}>${o.html}${Q.wrong.has(o.id) ? '<span class="x">✖</span>' : ""}</button>`;
    }).join("");
    let after = "";
    if (Q.solved) {
      const right = q.options.find((o) => o.id === q.answer);
      const shown = q.type === "hear" ? `<b>${esc(q.answer)}</b>` : `${marked(q.word)} → <b>${q.type === "read" ? `${SOUNDS[q.answer].emoji} ${esc(SOUNDS[q.answer].name)}` : esc(right.sign)}</b>`;
      after = `<div class="fb good pop"><p><b>✅ ${Q.wrong.size ? "Got it!" : Kit.pick(YES)}</b> ${shown}${q.en ? ` <span class="muted">(${esc(q.en)})</span>` : ""}</p></div>`;
    } else if (Q.wrong.size) {
      const s = q.type === "read" ? SOUNDS[[...Q.wrong].pop()] : null;
      after = `<div class="fb bad pop"><p class="fb-title">💥 Not that one. Here's the rule:</p>
        ${s && s.trap ? `<p><b>${s.emoji} ${esc(s.name)}</b> as in <i>${enWord(s.en)}</i> is how English reads it. French doesn't!</p>` : ""}
        ${ruleCard(q.rule)}<p class="fb-again">Now pick another answer ⬆️</p></div>`;
    } else if (Q.hinted) {
      after = `<div class="fb hint pop">${ruleCard(q.rule)}</div>`;
    }
    panel(`<div class="q">
      <p class="q-ask">${esc(q.ask)}</p>
      ${prompt}
      <div class="opts ${q.options.length === 3 ? "three" : "two"} ${q.type}">${opts}</div>
      ${!Q.solved && !Q.wrong.size && !Q.hinted ? `<button class="hint-btn" data-action="hint">💡 Show me the rule</button>` : ""}
      ${after}
    </div>`);
  }
  function choose(id) {
    if (!Q || Q.solved || Q.wrong.has(id)) return;
    const q = Q.q;
    if (id === q.answer) {
      Q.solved = true;
      Kit.mark(q.key, Q.wrong.size === 0 && !Q.hinted);
      Kit.markDay();
      Kit.boost();
      drawQ();
      setTimeout(() => Kit.say(q.say), q.type === "hear" ? 50 : 200);
      Q.on.right({ first: Q.wrong.size === 0, tries: Q.wrong.size, hinted: Q.hinted });
    } else {
      Q.wrong.add(id);
      Kit.spin();
      drawQ();
      Q.on.wrong(id);
    }
  }

  // ---------- the road ----------
  const canvas = $("#road"), ctx = canvas.getContext("2d");
  let W = 0, H = 0;
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = Math.max(200, Math.round(window.innerHeight * 0.38));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    document.documentElement.style.setProperty("--road-h", H + "px");
  }
  addEventListener("resize", resize);

  let R = null;   // the race
  let idle = null; // before the start: the kart cruising on this race's road
  let last = performance.now();
  const debug = { timeScale: 1 };

  function newRace() {
    const t = TRACKS[ti];
    const track = Road.build(t.theme, LAP, ti + 3);
    const gates = pickQuestions(ti, GATES).map((q, i) => {
      const lanes = q.options.length === 2 ? [0, 2] : [0, 1, 2];
      const signs = [null, null, null];
      q.options.forEach((o, k) => { signs[lanes[k]] = o.sign; });
      return { dist: (FIRST + i * GAP) * SEG, q, lanes, signs, wrong: [], good: null };
    });
    for (let g = 0; g < PER_LAP; g++) track.segments[FIRST + g * GAP].gateLine = true;
    R = {
      track, gates, next: 0, phase: "countdown", countdown: 3,
      dist: 0, speed: 0, playerX: Road.LANES[1], lane: 1, lean: 0, shake: 0, t: 0, skyX: 0,
      finish: 2 * LAP * SEG + 3 * SEG, me: 0, firsts: 0, coins: 0, results: [],
      rivals: RIVALS.map((r, i) => ({ ...r, score: 0, grid: (3 + i * 3) * SEG, off: (3 + i * 3) * SEG, x: Road.LANES[[0, 2, 1][i]], lane: [0, 2, 1][i] })),
    };
    window.Game.R = R;
  }

  function frame(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)) * debug.timeScale;
    last = now;
    requestAnimationFrame(frame);
    if (R) { step(dt); draw(); }
    else if (idle) {
      idle.t += dt;
      idle.position = (idle.position + CRUISE * 0.4 * dt) % idle.track.length;
      idle.skyX += Road.find(idle.track, idle.position).curve * dt * 30;
      Road.render(ctx, W, H, { track: idle.track, position: idle.position, playerX: Road.LANES[1], karts: [], gates: [], skyX: idle.skyX, t: idle.t, speedRatio: 0.4, pad: 6, fit: 1, player: { ...Kit.kart(), bounce: Math.sin(idle.t * 18) * 0.8 } });
    }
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
      Kit.beep(true); Kit.vroom();
      R.phase = "approach";
      openGate();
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
      if (R.dist >= R.finish) finish();
    }
    if (R.phase !== "wait" && R.phase !== "done") { // "bumped" brakes to a stop where it is
      R.speed += (target - R.speed) * Math.min(1, dt * (target > R.speed ? 2.5 : 6));
      R.dist += R.speed * dt;
    }
    const want = Road.LANES[R.lane];
    R.lean = Math.max(-1, Math.min(1, (want - R.playerX) * 6));
    R.playerX += (want - R.playerX) * Math.min(1, dt * 7);
    R.shake = Math.max(0, R.shake - dt);
    R.skyX += Road.find(R.track, R.dist % R.track.length).curve * (R.speed / CRUISE) * dt * 30;
    for (const r of R.rivals) {
      r.off += (r.grid + (r.score - R.me) * GAP * SEG * 0.45 - r.off) * Math.min(1, dt * 1.5);
      r.x += (Road.LANES[r.lane] - r.x) * Math.min(1, dt * 2);
    }
    hud();
  }

  // a gate: the rule card first if this rule is new, then the question
  function openGate() {
    const g = R.gates[R.next];
    if (!seenRules().includes(g.q.rule.id)) {
      Q = null;
      panel(`<div class="intro pop"><p class="new">🆕 New rule</p>${ruleCard(g.q.rule, true)}
        <button class="btn primary big" data-action="intro-ok">Got it, ask me! ›</button></div>`);
      return;
    }
    ask(g.q, g.lanes, {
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
    });
  }

  function nextGate() {
    R.next++;
    if (R.next >= R.gates.length) { R.phase = "finish"; Q = null; panel(`<p class="q-ask center sprint">🏁 Last stretch: sprint to the finish!</p>`); return; }
    R.phase = "approach";
    openGate();
  }

  function finish() {
    R.phase = "done";
    R.place = 1 + R.rivals.filter((r) => r.score > R.me).length;
    R.newBest = Kit.win(TRACKS[ti].id, R.place);
    R.coins += [0, 10, 6, 4, 0][R.place];
    Kit.addCoins(R.coins);
    if (R.place <= 3) Kit.fanfare();
    results();
  }

  function draw() {
    const g = R.gates[R.next];
    Road.render(ctx, W, H, {
      track: R.track, position: R.dist % R.track.length, playerX: R.playerX, skyX: R.skyX, t: R.t,
      speedRatio: R.speed / CRUISE, pad: 6, fit: 1,
      player: { ...Kit.kart(), boost: R.phase === "pass" || R.phase === "finish", lean: R.lean, shake: R.shake,
        bounce: R.phase === "wait" ? Math.sin(R.t * 30) * 0.6 : Math.sin(R.t * 22) * 1.2 * (R.speed / CRUISE) },
      karts: R.rivals.map((r) => ({ z: (R.dist + r.off) % R.track.length, x: r.x, paint: r.paint, driver: r.driver })),
      gates: R.gates.slice(R.next, R.next + 2).map((x) => ({ z: x.dist % R.track.length, lanes: x.signs, wrong: x.wrong, good: x.good, current: x === g })),
    });
  }

  function hud() {
    const el = $("#hud");
    if (!R) { el.innerHTML = `<span class="hud-pill">Race ${ti + 1}/${TRACKS.length} · ${esc(TRACKS[ti].name)}</span>`; return; }
    const place = 1 + R.rivals.filter((r) => r.score > R.me).length;
    const waiting = (R.phase === "wait" || R.phase === "bumped") && !(Q && Q.solved);
    const html = `<span class="hud-place">${PLACE[place]}</span><span class="hud-pill">Gate ${Math.min(R.next + 1, GATES)}/${GATES}</span><span class="hud-pill gold">🪙 ${R.coins}</span>
      ${R.phase === "countdown" && R.countdown > 0 ? `<span class="hud-count">${Math.ceil(R.countdown)}</span>` : ""}
      ${waiting ? `<span class="hud-wait">⏸ The kart waits for you</span>` : ""}`;
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  // ---------- before and after a race ----------
  function ready() {
    R = null; Q = null;
    window.Game.R = null;
    const t = TRACKS[ti];
    idle = { track: Road.build(t.theme, LAP, ti + 3), position: 0, t: 0, skyX: 0 };
    const fresh = !Kit.load("answers", 0);
    hud();
    panel(`<div class="start">
      <p class="kicker">Race ${ti + 1} of ${TRACKS.length} · ${Road.THEMES[t.theme].icon}</p>
      <h1>${esc(t.name)}</h1>
      ${fresh ? `<p class="how">Your kart stops at each gate and <b>waits for you</b>. Tap the right answer to boost through.
        New rules are explained when they come up, and 💡 shows the rule any time.</p>` : ""}
      <button class="btn primary big" data-action="start">▶ Start race</button>
      <p class="muted small center">8 gates · beat Escargot 🐌, Souris 🐭 and Le Coq 🐓</p>
      <button class="garage-btn" data-action="garage">🏎️ Garage · 🪙 ${Kit.coins()}</button>
    </div>`);
  }

  function results() {
    const missed = R.results.filter((x) => !x.first);
    const next = TRACKS[ti + 1];
    const podium = R.place <= 3;
    hud();
    panel(`<div class="results pop">
      <p class="trophy">${MEDAL[R.place]}</p>
      <h1>${PLACE[R.place]} place!</h1>
      <p class="center">${R.firsts} of ${GATES} gates right on the first try · +${R.coins} 🪙${podium ? "" : "<br>Get on the podium (top 3) to open the next race."}</p>
      ${missed.length ? `<p class="label">To remember</p><ul class="recap">${missed.map((x) => `<li>
        <span>${x.q.type === "hear" ? `👂 <b>${esc(x.q.answer)}</b>` : marked(x.q.word)}</span>
        <button class="mini" data-action="say" data-say="${esc(x.q.say)}" aria-label="Hear it">🔊</button>
        <small class="muted">${esc(x.q.rule.title)}</small></li>`).join("")}</ul>` : `<p class="center">Perfect race! 🏆</p>`}
      ${podium && next ? `<button class="btn primary big" data-action="next">Next race: ${esc(next.name)} ›</button>` : ""}
      <button class="btn ${podium && next ? "" : "primary big"}" data-action="again">🔁 Race again</button>
      <button class="garage-btn" data-action="garage">🏎️ Garage · 🪙 ${Kit.coins()}</button>
    </div>`);
  }

  // the garage: drivers and paint, unlocked by the coins collected (nothing is spent)
  function garage() {
    const coins = Kit.coins(), k = Kit.kart();
    const grid = (list, kind, cur) => `<div class="pick-grid">${list.map(([v, need]) => {
      const locked = coins < need;
      return `<button class="pick ${v === cur ? "on" : ""}" data-action="${locked ? "locked" : kind}" data-v="${esc(v)}" aria-pressed="${v === cur}">
        ${kind === "driver" ? v : `<span class="swatch" style="background:${v}"></span>`}${locked ? `<span class="lock">🔒 ${need}</span>` : ""}</button>`;
    }).join("")}</div>`;
    panel(`<div class="garage">
      <div class="garage-top"><h1>🏎️ Garage</h1><span class="coins">🪙 ${coins}</span></div>
      <div class="garage-kart"><img src="${Road.kart(k.paint, k.driver).toDataURL()}" alt="Your kart"></div>
      <p class="muted small center">Coins come from right answers and podiums. They unlock new drivers and paint (nothing is spent).</p>
      <p class="label">Driver</p>${grid(Kit.DRIVERS, "driver", k.driver)}
      <p class="label">Paint</p>${grid(Kit.PAINTS, "paint", k.paint)}
      <button class="btn primary" data-action="back">‹ Back to the race</button>
    </div>`);
  }

  // ---------- input ----------
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el || el.disabled) return;
    Kit.unlockAudio();
    const a = el.dataset.action;
    if (a === "start" || a === "again") { idle = null; newRace(); panel(`<p class="q-ask center">Get ready…</p>`); Kit.beep(false); return; }
    if (a === "next") { ti = Math.min(TRACKS.length - 1, ti + 1); Kit.save("track", ti); return ready(); }
    if (a === "garage") return garage();
    if (a === "driver" || a === "paint") { const k = Kit.kart(); k[a] = el.dataset.v; Kit.save("kart", k); Kit.vroom(); return garage(); }
    if (a === "locked") return Kit.spin();
    if (a === "back") return R && R.phase === "done" ? results() : ready();
    if (a === "intro-ok") { seeRule(R.gates[R.next].q.rule.id); return openGate(); }
    if (a === "answer") return choose(el.dataset.id);
    if (a === "hint") { if (Q) { Q.hinted = true; drawQ(); } return; }
    if (a === "replay") return Q && Kit.say(Q.q.say);
    if (a === "say") return Kit.say(el.dataset.say);
    if (a === "slow") return Kit.say(el.dataset.say, true);
  });
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (Q && /^[1-3]$/.test(e.key) && Q.q.options[+e.key - 1]) { Kit.unlockAudio(); choose(Q.q.options[+e.key - 1].id); }
    else if (Q && e.key === " " && Q.q.type === "hear") { e.preventDefault(); Kit.say(Q.q.say); }
    else if (e.key === "Enter") { const b = $("#panel .btn.primary"); if (b) { e.preventDefault(); b.click(); } }
  });

  Kit.prune(allKeys());
  window.Game = {
    build, keyOf, allQuestions, pickQuestions, debug, R: null,
    get Q() { return Q; },
    get track() { return ti; },
    // tests: answer the open question right, or wrong on purpose; or say "got it" to a new rule
    answer(right) {
      if (!Q) { const ok = $('[data-action="intro-ok"]'); if (ok) ok.click(); return false; }
      if (Q.solved) return false;
      const o = right ? Q.q.options.find((x) => x.id === Q.q.answer) : Q.q.options.find((x) => x.id !== Q.q.answer && !Q.wrong.has(x.id));
      if (o) choose(o.id);
      return !!o;
    },
  };
  resize();
  ready();
  requestAnimationFrame(frame);
})();
