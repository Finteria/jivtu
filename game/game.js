// Grand Prix des Sons: the whole game. Screens (title, tracks, briefing, race, results, rule sheet, garage)
// are HTML over the road canvas; the road is always drawn behind them (on the title screen it just cruises).
//
// A race: 3 laps, 4 answer gates per lap. The banner shows the next gate's question; each lane under a sign is an
// answer. Drive through the right one: turbo. The wrong one: spin-out, and the rule card explains why.
// Coins and gift boxes lie on the road; a gift gives an item (🚀 turbo, 🛡️ shield, 🔍 magnifier: crosses out
// a wrong lane). Your place at the finish is your trophy; a podium opens the next track.
(function () {
  const esc = (s) => Kit.esc(s);
  const marked = (s) => Kit.esc(s).replace(/\[([^\]]+)\]/g, '<span class="hl">$1</span>');
  const plain = (s) => String(s).replace(/[\[\]]/g, "");
  const $ = (s) => document.querySelector(s);

  const LAPS = 3, GATES = 4, GAP = 150, FIRST = 110, LAP_SEGS = FIRST + GAP * (GATES - 1) + 130;
  const SEG = Road.SEG;
  const MAX = SEG * 27;          // top speed, world units per second (a gap takes about 5.5 s)
  const BOOST = 1.55, BOOST_S = 1.4, SPIN_S = 1.1;
  const RIVALS = [
    { name: "Escargot", driver: "🐌", paint: "#84cc16", skill: 0.9, miss: 0.3 },
    { name: "Souris", driver: "🐭", paint: "#a78bfa", skill: 0.95, miss: 0.22 },
    { name: "Le Coq", driver: "🐓", paint: "#3d8bff", skill: 1.0, miss: 0.15 },
  ];
  const PLACE = ["", "1st", "2nd", "3rd", "4th"];
  const MEDAL = ["", "🥇", "🥈", "🥉", "🏁"];
  const YES = ["Nice!", "Turbo!", "Bien joué !", "Exactly!", "Super!", "Bravo !", "Parfait !", "Vroom!"];
  const ITEMS = { turbo: "🚀", shield: "🛡️", loupe: "🔍" };
  const ITEM_NAMES = { turbo: "Turbo", shield: "Shield: one free mistake", loupe: "Magnifier: crosses out a wrong lane" };

  const ruleById = (id) => RULES.find((r) => r.id === id);
  const trackOfRule = (id) => TRACKS.findIndex((t) => t.rules.includes(id));

  // ---------- questions ----------
  const keyOf = (rule, it) => `${rule.id}|${it.t}|${it.t === "hear" ? it.a : it.w}`;
  function build(rule, it) {
    const q = { key: keyOf(rule, it), rule, item: it, type: it.t, en: it.en || "" };
    if (it.t === "said") {
      const labels = rule.labels || ["🔊 said", "🔇 silent"];
      q.options = labels; q.answer = labels[it.yes ? 0 : 1]; q.say = plain(it.w); q.word = it.w;
    } else {
      q.options = Kit.shuffle([it.a, ...it.d]); q.answer = it.a;
      q.say = it.t === "hear" ? it.a : plain(it.w); q.word = it.w || it.a;
    }
    q.lanes = q.options.length === 3 ? q.options : [q.options[0], null, q.options[1]];
    q.right = q.lanes.indexOf(q.answer);
    return q;
  }
  const allQuestions = (rules) => rules.flatMap((r) => r.items.map((it) => build(r, it)));
  const allKeys = () => RULES.flatMap((r) => r.items.map((it) => keyOf(r, it)));

  // the rules a track races on: its own, then a few from earlier tracks (missed ones first)
  function pickQuestions(ti, n) {
    const t = TRACKS[ti];
    const own = t.rules.length ? t.rules.map(ruleById) : RULES;
    const earlier = TRACKS.slice(0, ti).flatMap((x) => x.rules).map(ruleById);
    const cards = Kit.cards();
    const nOld = t.rules.length && earlier.length ? Math.round(n / 3) : 0;
    const old = Kit.order(allQuestions(earlier), cards, nOld);
    const mine = Kit.order(allQuestions(own), cards, n - old.length);
    return Kit.shuffle(mine.concat(old)).slice(0, n);
  }

  // ---------- progress ----------
  const unlocked = (i) => i === 0 || (Kit.trophy(TRACKS[i - 1].id) >= 1 && Kit.trophy(TRACKS[i - 1].id) <= 3);
  function mastery(rule) {
    const cards = Kit.cards(), keys = rule.items.map((it) => keyOf(rule, it));
    const seen = keys.filter((k) => cards[k]);
    return { total: keys.length, seen: seen.length, good: seen.filter((k) => !cards[k].miss).length, fix: seen.filter((k) => cards[k].miss).length };
  }

  // ---------- the canvas ----------
  const canvas = $("#road"), ctx = canvas.getContext("2d");
  let W = 0, H = 0;
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener("resize", resize);
  resize();

  // ---------- state ----------
  let screen = "title";
  let R = null;            // the race
  let cruise = { track: Road.build("city", 400, 1), position: 0, playerX: 0, t: 0, skyX: 0 };
  let last = performance.now();
  const debug = { timeScale: 1 };

  function newRace(ti) {
    const t = TRACKS[ti];
    const track = Road.build(t.theme, LAP_SEGS, ti + 3);
    const qs = pickQuestions(ti, LAPS * GATES);
    const gates = [];
    for (let lap = 0; lap < LAPS; lap++) for (let g = 0; g < GATES; g++) {
      const q = qs[lap * GATES + g];
      gates.push({ dist: lap * track.length + (FIRST + g * GAP) * SEG, q, lanes: q.lanes, done: false });
    }
    for (let g = 0; g < GATES; g++) track.segments[FIRST + g * GAP].gateLine = true;
    // coins in a row between the gates, one gift box per lap
    const pickups = [];
    for (let lap = 0; lap < LAPS; lap++) {
      for (let g = 0; g < GATES; g++) {
        const from = lap * track.length + (FIRST + g * GAP + 30) * SEG, lane = Road.LANES[Math.floor(Math.random() * 3)];
        for (let c = 0; c < 4; c++) pickups.push({ dist: from + c * SEG * 5, x: lane, kind: "coin" });
      }
      const g = 1 + Math.floor(Math.random() * (GATES - 1));
      pickups.push({ dist: lap * track.length + (FIRST + g * GAP - 70) * SEG, x: Road.LANES[Math.floor(Math.random() * 3)], kind: "gift" });
    }
    R = {
      ti, track, gates, pickups, next: 0,
      dist: 0, speed: 0, playerX: Road.LANES[1], lane: 1, spin: 0, boost: 0, bounce: 0, lean: 0,
      rivals: RIVALS.map((r, i) => ({ ...r, dist: (4 + i * 4) * SEG, x: Road.LANES[[0, 2, 1][i]], lane: [0, 2, 1][i], spin: 0, speed: 0, gate: 0, finished: 0 })),
      coins: 0, right: 0, streak: 0, best: 0, results: [], item: null, shield: false,
      t: 0, countdown: 3.6, paused: false, over: false, skyX: 0,
    };
    window.Game.R = R;
  }

  // ---------- the loop ----------
  function frame(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)) * debug.timeScale;
    last = now;
    requestAnimationFrame(frame); // first, so one bad frame can't stop the game
    if (screen === "race" && R) { if (!R.paused) step(dt); draw(); }
    else drawCruise(dt);
  }

  function drawCruise(dt) {
    const c = cruise;
    c.t += dt;
    c.position = (c.position + MAX * 0.45 * dt) % c.track.length;
    c.skyX += Road.find(c.track, c.position).curve * dt * 30;
    const k = Kit.kart();
    Road.render(ctx, W, H, { track: c.track, position: c.position, playerX: Road.LANES[1], karts: [], gates: [], pickups: [], skyX: c.skyX, t: c.t, speedRatio: 0.5, player: { paint: k.paint, driver: k.driver, bounce: Math.sin(c.t * 18) * 0.8 } });
  }

  function step(dt) {
    R.t += dt;
    const total = LAPS * R.track.length;
    if (R.countdown > 0) {
      const before = Math.ceil(R.countdown - 0.6);
      R.countdown -= dt;
      const after = Math.ceil(R.countdown - 0.6);
      if (after !== before) { after > 0 ? Kit.beep(false) : (Kit.beep(true), Kit.vroom(), currentGate(true)); }
      hudCountdown();
      if (R.countdown > 0) return;
    }
    // the player
    R.boost = Math.max(0, R.boost - dt);
    R.spin = Math.max(0, R.spin - dt);
    const target = R.over ? MAX * 0.5 : MAX * (R.boost ? BOOST : 1) * (R.spin ? 0.3 : 1);
    R.speed += (target - R.speed) * Math.min(1, dt * (R.speed < target ? 1.6 : 4));
    R.dist += R.speed * dt;
    const want = Road.LANES[R.lane];
    R.lean = Math.max(-1, Math.min(1, (want - R.playerX) * 6));
    R.playerX += (want - R.playerX) * Math.min(1, dt * 9);
    R.bounce = Math.sin(R.t * 22) * (R.speed / MAX) * 1.2;
    R.skyX += Road.find(R.track, R.dist % R.track.length).curve * (R.speed / MAX) * dt * 40;

    // the rivals: steady drivers that sometimes miss a gate, gently pulled back towards you
    for (const r of R.rivals) {
      r.spin = Math.max(0, r.spin - dt);
      const gap = (R.dist - r.dist) / R.track.length;
      const pull = Math.max(-0.1, Math.min(0.12, gap * 0.35));
      const target = MAX * r.skill * (1 + pull) * (r.spin ? 0.3 : 1);
      r.speed += (target - r.speed) * Math.min(1, dt * 1.5);
      r.dist += r.speed * dt;
      const g = R.gates[r.gate];
      if (g && r.dist + Road.PLAYER_Z >= g.dist) { r.gate++; if (Math.random() < r.miss) r.spin = SPIN_S; r.lane = Math.floor(Math.random() * 3); }
      r.x += (Road.LANES[r.lane] - r.x) * Math.min(1, dt * 2);
      if (!r.finished && r.dist >= total) r.finished = R.t;
    }

    // coins and gifts
    for (const p of R.pickups) {
      if (p.taken) continue;
      const d = p.dist - (R.dist + Road.PLAYER_Z);
      if (d < -SEG * 2) { p.taken = "missed"; continue; }
      if (Math.abs(d) < SEG * 1.2 && Math.abs(p.x - R.playerX) < 0.3) {
        p.taken = true;
        if (p.kind === "coin") { R.coins++; Kit.coin(); }
        else if (!R.item) { R.item = Kit.pick(Object.keys(ITEMS)); Kit.tone(660, 0.1, "square", 0.08); Kit.tone(990, 0.15, "square", 0.08, 0.08); toast(`${ITEMS[R.item]} ${ITEM_NAMES[R.item]}! Tap it to use.`, "good"); }
      }
    }

    // the gate
    const g = R.gates[R.next];
    if (g && R.dist + Road.PLAYER_Z >= g.dist) passGate(g);

    if (!R.over && R.dist >= total) finishRace();
    hud();
  }

  function currentGate(first) {
    const g = R.gates[R.next];
    banner(g);
    if (!g) return;
    if (g.q.type === "hear") setTimeout(() => { if (R && R.gates[R.next] === g) Kit.say(g.q.say); }, first ? 200 : 650);
  }

  function nearestLane(x) {
    let best = 0;
    Road.LANES.forEach((l, i) => { if (Math.abs(l - x) < Math.abs(Road.LANES[best] - x)) best = i; });
    return best;
  }

  function passGate(g) {
    const lane = nearestLane(R.playerX);
    const ok = lane === g.q.right;
    g.done = true;
    g.lane = lane;
    g.ok = ok;
    R.next++;
    Kit.mark(g.q.key, ok);
    Kit.markDay();
    R.results.push(g);
    if (ok) {
      R.right++; R.streak++; R.best = Math.max(R.best, R.streak);
      R.boost = BOOST_S + (R.streak >= 3 ? 0.5 : 0);
      R.coins += 2;
      Kit.boost();
      toast(`${Kit.pick(YES)} <b>${marked(g.q.type === "hear" ? g.q.answer : g.q.word)}</b> → ${esc(g.q.answer)}`, "good");
      setTimeout(() => Kit.say(g.q.say), 150);
      currentGate();
    } else {
      R.streak = 0;
      banner(R.gates[R.next]); // its word is said after the rule card
      if (R.shield) { R.shield = false; toast("🛡️ The shield saved you from a spin!", "good"); }
      else { R.spin = SPIN_S; Kit.spin(); }
      setTimeout(() => ruleCard(g), 650); // let the spin start, then explain
    }
  }

  function useItem() {
    if (!R || !R.item || R.paused || R.countdown > 0 || R.over) return;
    const it = R.item;
    R.item = null;
    if (it === "turbo") { R.boost = 2.6; Kit.boost(); toast("🚀 Turbo!", "good"); }
    if (it === "shield") { R.shield = true; toast("🛡️ Shield on: your next mistake won't spin you.", "good"); }
    if (it === "loupe") {
      const g = R.gates[R.next];
      if (g) {
        const wrong = g.lanes.map((t, i) => (t !== null && i !== g.q.right ? i : -1)).filter((i) => i >= 0);
        g.crossed = Kit.pick(wrong);
        if (R.lane === g.crossed) R.lane = g.q.right === 1 ? 1 : nearestLane(Road.LANES[g.q.right]);
        banner(g);
        toast("🔍 One wrong lane crossed out!", "good");
      }
    }
    hud();
  }

  function steer(lane) {
    if (!R || R.over) return;
    lane = Math.max(0, Math.min(2, lane));
    const g = R.gates[R.next];
    if (g && g.crossed === lane) { Kit.tone(200, 0.1, "square", 0.06); return; }
    R.lane = lane;
    hudLanes();
  }

  function finishRace() {
    R.over = true;
    const total = LAPS * R.track.length;
    const ahead = R.rivals.filter((r) => r.finished || r.dist >= total).length;
    R.place = ahead + 1;
    const bonus = [0, 10, 6, 4, 0][R.place];
    R.coins += bonus;
    Kit.addCoins(R.coins);
    R.newBest = Kit.win(TRACKS[R.ti].id, R.place);
    R.unlockedNext = R.place <= 3 && R.ti + 1 < TRACKS.length;
    if (R.place <= 3) Kit.fanfare();
    toast(R.place <= 3 ? `🏁 ${PLACE[R.place]} place!` : "🏁 Finish!", "good");
    setTimeout(() => show("results"), 1400);
  }

  function draw() {
    const pos = R.dist % R.track.length;
    const view = {
      track: R.track, position: pos, playerX: R.playerX, skyX: R.skyX, t: R.t, speedRatio: R.speed / MAX,
      player: { ...Kit.kart(), spin: R.spin > SPIN_S - 0.7 ? (R.spin - (SPIN_S - 0.7)) / 0.7 : 0, boost: R.boost > 0, bounce: R.bounce, lean: R.lean },
      karts: R.rivals.map((r) => ({ z: r.dist % R.track.length, x: r.x, paint: r.paint, driver: r.driver, spin: r.spin > SPIN_S - 0.7 ? (r.spin - (SPIN_S - 0.7)) / 0.7 : 0 })),
      gates: R.gates.slice(R.next, R.next + 2).map((g, i) => ({ z: g.dist % R.track.length, lanes: g.lanes, crossed: g.crossed, current: i === 0 })),
      pickups: R.pickups.filter((p) => !p.taken && p.dist - R.dist < R.track.length * 0.5).map((p) => ({ z: p.dist % R.track.length, x: p.x, kind: p.kind })),
    };
    Road.render(ctx, W, H, view);
  }

  // ---------- the race HUD ----------
  function place() {
    return 1 + R.rivals.filter((r) => r.dist > R.dist).length;
  }
  function hud() {
    if (!R) return;
    const lap = Math.min(LAPS, 1 + Math.floor(R.dist / R.track.length));
    set("#hud-place", `${PLACE[place()]}`);
    set("#hud-lap", `Lap ${lap}/${LAPS}`);
    set("#hud-coins", `🪙 ${R.coins}`);
    const item = $("#hud-item");
    if (item) { item.textContent = R.item ? ITEMS[R.item] : R.shield ? "🛡️" : ""; item.disabled = !R.item; item.classList.toggle("ready", !!R.item); item.classList.toggle("shielded", !R.item && R.shield); }
    if (lap === LAPS && !R.finalLap) { R.finalLap = true; toast("🏁 Final lap!", "good"); }
  }
  function hudCountdown() {
    const el = $("#countdown");
    if (!el) return;
    const n = Math.ceil(R.countdown - 0.6);
    el.innerHTML = n > 0 ? `<span>${n}</span>` : R.countdown > 0 ? "<span class='go'>GO!</span>" : "";
    el.classList.toggle("on", R.countdown > 0);
    el.dataset.n = n;
  }
  const set = (s, html) => { const el = $(s); if (el && el.innerHTML !== html) el.innerHTML = html; };

  function banner(g) {
    const el = $("#banner");
    if (!el) return;
    if (!g) { el.innerHTML = `<p class="ask">🏁 No more gates: sprint to the finish!</p>`; return hudLanes(); }
    const q = g.q;
    const n = R.next + 1;
    let ask;
    if (q.type === "hear") ask = `<p class="ask">🔊 Which word do you hear?</p><button class="replay" data-action="replay" aria-label="Hear it again">🔊 again</button>`;
    else if (q.type === "read") ask = `<p class="ask">${q.word.includes("[") ? "How do you read the coloured letters?" : "How do you read it?"}</p><p class="big-word">${marked(q.word)}</p>`;
    else if (q.type === "stress") ask = `<p class="ask">Where does the push go?</p><p class="big-word">${esc(q.word)}</p>`;
    else ask = `<p class="ask">${q.rule.labels && q.rule.labels[0].includes("linked") ? "Linked or silent?" : q.rule.labels ? "N said, or just the nose?" : "Is the coloured letter said?"}</p><p class="big-word">${marked(q.word)}</p>`;
    el.innerHTML = `<p class="gate-no">Gate ${n}/${R.gates.length} · ${esc(q.rule.title)}</p>${ask}${q.type !== "hear" && q.en && q.en.toLowerCase() !== plain(q.word).toLowerCase() ? `<p class="en">${esc(q.en)}</p>` : ""}`;
    hudLanes();
  }
  function hudLanes() {
    const g = R && R.gates[R.next];
    document.querySelectorAll(".lane").forEach((b, i) => {
      const text = g ? g.lanes[i] : "";
      b.innerHTML = text === null ? "🚧" : esc(text || "");
      b.disabled = !g || text === null || g.crossed === i;
      b.classList.toggle("on", R && R.lane === i);
      b.classList.toggle("crossed", !!g && g.crossed === i);
    });
  }

  let toastTimer;
  function toast(html, kind) {
    const el = $("#toast");
    if (!el) return;
    el.innerHTML = html;
    el.className = `toast show ${kind || ""}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = "toast"; }, 1900);
  }

  // the rule card after a wrong gate: the race waits until you've read it
  function ruleCard(g) {
    if (!R || screen !== "race") return;
    R.paused = true;
    const q = g.q;
    const chose = g.lanes[g.lane];
    $("#card").innerHTML = `<div class="rule-card pop">
      <p class="label">${esc(q.rule.title)}</p>
      <p class="card-word">${marked(q.type === "hear" ? q.answer : q.word)} <button class="mini" data-action="say" data-say="${esc(q.say)}">🔊</button><button class="mini" data-action="slow" data-say="${esc(q.say)}">🐢</button></p>
      <p class="card-answer">${chose === null ? "That lane was closed 🚧. " : `Not <s>${esc(chose)}</s>. `}It's <b>${esc(q.answer)}</b>${q.en ? ` <span class="muted">(${esc(q.en)})</span>` : ""}</p>
      <p class="card-rule">${q.rule.rule}</p>
      <button class="btn primary" data-action="resume" id="resume">Got it, let's go! ›</button>
    </div>`;
    $("#card").classList.add("on");
    Kit.say(q.say);
    setTimeout(() => $("#resume")?.focus({ preventScroll: true }), 50);
  }
  function resume() {
    $("#card").classList.remove("on");
    $("#card").innerHTML = "";
    if (R) {
      R.paused = false;
      last = performance.now();
      const g = R.gates[R.next];
      if (g && g.q.type === "hear" && !R.over) setTimeout(() => Kit.say(g.q.say), 300);
    }
  }
  function pause() {
    if (!R || R.paused || R.over) return;
    R.paused = true;
    $("#card").innerHTML = `<div class="rule-card pop center"><p class="big-title">⏸ Paused</p>
      <button class="btn primary" data-action="resume">Keep racing ›</button>
      <button class="btn" data-action="quit">Quit the race</button></div>`;
    $("#card").classList.add("on");
  }

  // ---------- screens ----------
  function show(name, arg) {
    screen = name;
    document.body.dataset.screen = name;
    $("#card").classList.remove("on");
    const html = { title, tracks, briefing, race: raceScreen, results, sheet, garage }[name](arg);
    $("#screen").innerHTML = html;
    $("#screen").scrollTop = 0;
    if (name === "race") { banner(R.gates[0]); hud(); hudCountdown(); }
  }

  function topbar(back = "title", label = "Menu") {
    return `<header class="top"><button class="back" data-action="go" data-to="${back}">‹ ${label}</button>
      <span class="top-right"><span class="coins">🪙 <b>${Kit.coins()}</b></span>
      <button class="sound" data-action="kitSound" aria-label="Sound effects" aria-pressed="${Kit.soundOn()}">${Kit.soundOn() ? "🎵" : "🔕"}</button></span></header>`;
  }

  function title() {
    const learned = RULES.filter((r) => { const m = mastery(r); return m.good >= Math.min(3, m.total); }).length;
    const trophies = TRACKS.filter((t) => Kit.trophy(t.id)).length;
    const nextTi = Math.max(0, TRACKS.findIndex((t, i) => unlocked(i) && !Kit.trophy(t.id)));
    const fresh = !Kit.load("answers", 0);
    return `<div class="title-screen">
      <div class="logo-box"><p class="logo-small">Jiv's</p><h1 class="logo">Grand Prix<br><span>des Sons</span></h1>
      <p class="tagline">Race to read French out loud. 🏁</p></div>
      <div class="menu">
        <button class="btn primary big" data-action="go" data-to="briefing" data-ti="${nextTi}">${fresh ? "▶ Start racing" : `▶ ${esc(TRACKS[nextTi].name)}`}</button>
        <button class="btn" data-action="go" data-to="tracks">🗺️ All tracks <span class="pill">${trophies}/${TRACKS.length} 🏆</span></button>
        <button class="btn" data-action="go" data-to="sheet">📜 The Rule Sheet <span class="pill">${learned}/${RULES.length} learned</span></button>
        <button class="btn" data-action="go" data-to="garage">🏎️ Garage <span class="pill">🪙 ${Kit.coins()}</span></button>
      </div>
      <p class="foot">${fresh ? "Every gate asks one reading rule. Steer into the right lane for a turbo!" : `🔥 ${Kit.days()} day${Kit.days() === 1 ? "" : "s"} in a row`}</p>
    </div>`;
  }

  function tracks() {
    return `${topbar()}<div class="panel"><h1>🗺️ Tracks</h1>
      <p class="muted">Each track teaches a few rules of the sheet. Finish on the podium to open the next one.</p>
      <ul class="track-list">${TRACKS.map((t, i) => {
        const open = unlocked(i), best = Kit.trophy(t.id);
        const rules = t.rules.length ? t.rules.map((id) => ruleById(id).title).join(" · ") : "Every rule of the sheet, all mixed up";
        return `<li><button class="track ${open ? "" : "locked"}" data-action="${open ? "go" : "locked"}" data-to="briefing" data-ti="${i}">
          <span class="track-no">${open ? i + 1 : "🔒"}</span>
          <span class="track-body"><span class="track-name">${esc(t.name)} ${best ? MEDAL[best] : ""}</span><span class="track-rules">${esc(rules)}</span></span>
          <span class="track-theme">${Road.THEMES[t.theme].icon}</span></button></li>`;
      }).join("")}</ul></div>`;
  }

  function exampleRow([w, en, shown]) {
    return `<li><button class="word" data-action="say" data-say="${esc(w)}"><span class="fr">${esc(shown || w)}</span><span class="en">${esc(en)}</span></button>
      <button class="mini" data-action="slow" data-say="${esc(w)}" aria-label="Slowly">🐢</button></li>`;
  }
  function ruleBlock(r, opts = {}) {
    const m = mastery(r), ti = trackOfRule(r.id);
    const dots = r.items.map((it) => { const c = Kit.cards()[keyOf(r, it)]; return `<i class="${c ? (c.miss ? "bad" : "good") : ""}"></i>`; }).join("");
    return `<div class="rule ${opts.open ? "open" : ""}" id="rule-${r.id}">
      <div class="rule-head"><h3>${esc(r.title)}</h3>${opts.badge !== false && ti >= 0 ? `<span class="pill">Track ${ti + 1}</span>` : ""}</div>
      <p class="rule-text">${r.rule}</p>
      <ul class="words">${r.examples.map(exampleRow).join("")}</ul>
      ${m.seen ? `<p class="dots" title="${m.good} right, ${m.fix} to fix">${dots}</p>` : ""}
    </div>`;
  }

  function briefing(ti) {
    ti = +ti || 0;
    const t = TRACKS[ti], best = Kit.trophy(t.id);
    const rules = t.rules.map(ruleById);
    return `${topbar()}<div class="panel">
      <p class="track-kicker">Track ${ti + 1} · ${Road.THEMES[t.theme].icon}</p>
      <h1>${esc(t.name)}</h1>
      ${rules.length ? `<p class="muted">The rules for this track. Tap the words to hear them, then race! The gates will also ask about rules from earlier tracks.</p>
        ${rules.map((r) => ruleBlock(r, { badge: false })).join("")}`
        : `<p class="muted">The final Grand Prix: every gate can ask any rule of the sheet. Show them what you know!</p>`}
      <div class="how"><p><b>How to drive:</b> the sign over each lane is an answer. Tap a lane button (or swipe, or ← →) to steer into the right one.</p>
        <p>✅ right lane = turbo · ❌ wrong lane = spin-out + the rule · 🪙 coins · 🎁 gifts: 🚀 turbo, 🛡️ shield, 🔍 magnifier.</p></div>
      <button class="btn primary big" data-action="start" data-ti="${ti}">🏁 Start engines</button>
      <p class="center muted small">${best ? `Best: ${MEDAL[best]} ${PLACE[best]}` : "3 laps · 12 gates · beat Escargot 🐌, Souris 🐭 and Le Coq 🐓"}</p>
    </div>`;
  }

  function raceScreen() {
    return `<div class="hud">
      <div class="hud-top"><span class="hud-place" id="hud-place"></span><span class="hud-lap" id="hud-lap"></span>
        <span class="hud-coins" id="hud-coins"></span><button class="hud-item" id="hud-item" data-action="item" aria-label="Use item"></button>
        <button class="hud-pause" data-action="pause" aria-label="Pause">⏸</button></div>
      <div class="banner" id="banner"></div>
      <div class="toast" id="toast"></div>
      <div class="countdown" id="countdown"></div>
      <div class="lanes" id="lanes">${[0, 1, 2].map((i) => `<button class="lane lane-${i}" data-action="lane" data-lane="${i}"></button>`).join("")}</div>
    </div>`;
  }

  function results() {
    const t = TRACKS[R.ti];
    const missed = R.results.filter((g) => !g.ok);
    const list = missed.length ? `<p class="label">To remember</p><ul class="recap">${missed.map((g) => `<li>
        <p class="rp">${g.q.type === "hear" ? `🔊 <b>${esc(g.q.answer)}</b>` : `${marked(g.q.word)} → <b>${esc(g.q.answer)}</b>`} <button class="mini" data-action="say" data-say="${esc(g.q.say)}">🔊</button></p>
        <p class="muted small">${g.lanes[g.lane] === null ? "You took the closed lane" : `You took ${esc(g.lanes[g.lane])}`} · ${esc(g.q.rule.title)}</p></li>`).join("")}</ul>`
      : `<p class="center">No mistakes at all. Champion! 🏆</p>`;
    const podium = [];
    const others = R.rivals.slice().sort((a, b) => b.dist - a.dist);
    let oi = 0;
    for (let p = 1; p <= 4; p++) podium.push(p === R.place ? { name: "You", ...Kit.kart(), me: true } : others[oi++]);
    const next = TRACKS[R.ti + 1];
    return `${topbar()}<div class="panel">
      <div class="finish-card"><p class="label">${esc(t.name)}</p><p class="trophy">${MEDAL[R.place]}</p>
        <p class="huge" id="score">${PLACE[R.place]} place</p>
        <p>${R.newBest ? "New best trophy! " : ""}${["", "You won the race! 🏆", "So close! Second place.", "On the podium!", "Keep practising, you'll catch them!"][R.place]}</p></div>
      <ol class="podium">${podium.map((r, i) => `<li class="${r.me ? "me" : ""}"><span class="pos">${MEDAL[i + 1]}</span><img src="${Road.kart(r.paint, r.driver).toDataURL()}" alt=""><span>${esc(r.name)}</span></li>`).join("")}</ol>
      <div class="scores"><div class="score"><strong>${R.right}/${R.results.length}</strong><span>right gates</span></div>
        <div class="score"><strong>+${R.coins} 🪙</strong><span>coins</span></div></div>
      ${R.unlockedNext && next && Kit.trophy(t.id) ? `<p class="unlock">🔓 New track open: <b>${esc(next.name)}</b></p>` : ""}
      ${list}
      ${next && unlocked(R.ti + 1) ? `<button class="btn primary" data-action="go" data-to="briefing" data-ti="${R.ti + 1}">Next track: ${esc(next.name)} ›</button>` : ""}
      <button class="btn ${next && unlocked(R.ti + 1) ? "" : "primary"}" data-action="start" data-ti="${R.ti}">Race again 🔁</button>
      <button class="btn" data-action="go" data-to="sheet">📜 The Rule Sheet</button>
    </div>`;
  }

  function sheet() {
    return `${topbar()}<div class="panel sheet">
      <h1>📜 The Rule Sheet</h1>
      <p class="muted">Everything you need to read French out loud, on one page. Tap any word to hear it. The dots show how you did at the gates: green right, red to fix.</p>
      <details class="keys"><summary>How the sheet writes sounds</summary><ul>${KEYS.map(([k, v]) => `<li><b>${esc(k)}</b> ${v}</li>`).join("")}</ul></details>
      ${SECTIONS.map((s) => `<h2 class="section-title">${s.icon} ${esc(s.title)}</h2>${RULES.filter((r) => r.section === s.id).map((r) => ruleBlock(r)).join("")}`).join("")}
    </div>`;
  }

  function garage() {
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
  }

  // ---------- input ----------
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el || el.disabled) return;
    Kit.unlockAudio();
    const a = el.dataset.action;
    if (a === "go") return show(el.dataset.to, el.dataset.ti);
    if (a === "start") { newRace(+el.dataset.ti); show("race"); Kit.beep(false); return; }
    if (a === "say") return Kit.say(el.dataset.say);
    if (a === "slow") return Kit.say(el.dataset.say, true);
    if (a === "replay") return R && R.gates[R.next] && Kit.say(R.gates[R.next].q.say);
    if (a === "lane") return steer(+el.dataset.lane);
    if (a === "item") return useItem();
    if (a === "pause") return pause();
    if (a === "resume") return resume();
    if (a === "quit") { R = null; return show("title"); }
    if (a === "kitSound") { Kit.toggleSound(); el.textContent = Kit.soundOn() ? "🎵" : "🔕"; return; }
    if (a === "locked") return Kit.spin();
    if (a === "driver" || a === "paint") { const k = Kit.kart(); k[a] = el.dataset.v; Kit.save("kart", k); Kit.vroom(); return show("garage"); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (screen !== "race" || !R) return;
    if (R.paused && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); return resume(); }
    if (e.key === "ArrowLeft" || e.key === "a") steer(R.lane - 1);
    else if (e.key === "ArrowRight" || e.key === "d") steer(R.lane + 1);
    else if (/^[123]$/.test(e.key)) steer(+e.key - 1);
    else if (e.key === " " || e.key === "ArrowUp") { e.preventDefault(); useItem(); }
    else if (e.key === "Escape" || e.key === "p") pause();
    else if (e.key === "r") Kit.say(R.gates[R.next]?.q.say || "");
  });
  // swipe on the road to change lanes
  let touchX = null;
  canvas.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  canvas.addEventListener("touchend", (e) => {
    if (touchX === null || !R) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 30) steer(R.lane + (dx > 0 ? 1 : -1));
    else steer(R.lane + (e.changedTouches[0].clientX > W / 2 ? 1 : -1));
    touchX = null;
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden && screen === "race") pause(); });

  Kit.prune(allKeys());
  window.Game = { show, build, keyOf, allQuestions, pickQuestions, steer, useItem, passGate, debug, R: null, LAPS, GATES };
  show("title");
  requestAnimationFrame(frame);
})();
