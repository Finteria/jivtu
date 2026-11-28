// Grand Prix des Sons: the pages that aren't races. App.home() the track list, App.guide() every sound,
// App.garage() drivers and paint, App.trip() the road trip (sentences to read out loud).
(function () {
  const esc = Kit.esc;
  const TROPHY = ["", "🥇", "🥈", "🥉"];
  const $ = (s) => document.querySelector(s);
  const app = () => $("#app");
  const decks = () => Jiv.decks;

  function progress(id) {
    const d = decks()[id];
    const cards = Kit.cards();
    const keys = d.items.map((it) => Race.keyOf(d, it));
    return { total: keys.length, seen: keys.filter((k) => cards[k]).length, fix: keys.filter((k) => cards[k] && cards[k].miss).length };
  }

  function row(href, id, icon, colors, title, sub, meta, bar, badge = "") {
    return `<li><a class="game" href="${href}" data-id="${esc(id)}">
      <span class="app-icon" style="background:linear-gradient(135deg, ${colors[0]}, ${colors[1]})" aria-hidden="true">${icon}</span>
      <span class="game-body"><span class="game-title">${esc(title)}</span><span class="game-sub">${sub}</span>
        ${meta ? `<span class="game-meta">${esc(meta)}</span>` : ""}
        ${bar === null ? "" : `<span class="bar" aria-hidden="true"><span style="width:${bar * 100}%"></span></span>`}</span>
      <span class="badge" aria-hidden="true">${badge || "›"}</span></a></li>`;
  }

  // ---------- the app's home: cups and tracks ----------
  function home() {
    Kit.prune(Race.allKeys(decks())); // every deck is loaded here: drop progress on questions that changed
    const { driver, paint } = Kit.kart();
    const trophies = TRACKS.map((t) => Kit.trophy(t.id)).filter(Boolean);
    const gold = trophies.filter((p) => p === 1).length;
    const days = Kit.days(), fix = Kit.toReview().length;
    const fresh = !Kit.load("answers", 0);
    const cups = CUPS.map((c) => {
      const ts = TRACKS.filter((t) => t.cup === c.id);
      const won = ts.filter((t) => Kit.trophy(t.id) === 1).length;
      return `<li class="section"><span>${c.icon} ${esc(c.title)}</span><span class="cup-count">${won === ts.length ? "🏆 " : ""}${won} / ${ts.length} 🥇</span></li>
        ${ts.map((t) => {
          const d = decks()[t.id], p = progress(t.id), best = Kit.trophy(t.id);
          return row(`${t.id}/`, t.id, t.icon, t.colors, d.title, esc(d.track), [`${p.seen} / ${p.total} seen`, p.fix ? `${p.fix} to fix` : ""].filter(Boolean).join(" · "), p.total ? p.seen / p.total : 0, TROPHY[best]);
        }).join("")}`;
    }).join("");
    const extras = EXTRAS.map((x) => {
      const meta = x.id === "pit-stop" ? (fix ? `${fix} to fix` : "Nothing to fix right now")
        : x.id === "road-trip" ? `Stop ${Math.min(Kit.load("trip", 0) + 1, ROAD_TRIP.length)} of ${ROAD_TRIP.length}`
        : x.id === "garage" ? `${Kit.coins()} coins` : "";
      return row(`${x.id}/`, x.id, x.icon, x.colors, x.title, esc(x.tagline), meta, null);
    }).join("");
    app().innerHTML = `
      <header class="top"><a class="back" href="../../">‹ Jiv's apps</a>
        <span class="top-right"><span class="coins">🪙 <b id="coins">${Kit.coins()}</b></span></span></header>
      <div class="gp-hero">
        <a class="gp-kart" href="garage/" aria-label="Your kart, open the garage">${Kit.kartSVG(paint, driver, "idle")}</a>
        <div><h1>Grand Prix des Sons</h1><p class="muted">French pronunciation &amp; reading. Win every cup, and you can read French out loud.</p></div>
      </div>
      <p class="stats" id="stats">${fresh
        ? "<span>👋 Start with the Vowel Cup: <b>Loup Loop</b>. Learn the sounds, then race!</span>"
        : [`🔥 ${days} day${days === 1 ? "" : "s"} in a row`, `🥇 ${gold} / ${TRACKS.length}`, `🏆 ${trophies.length} trophies`, fix ? `🔧 ${fix} to fix` : ""].filter(Boolean).map((s) => `<span>${s}</span>`).join("")}</p>
      <ul class="games" aria-label="Tracks">${cups}<li class="section"><span>🛠️ Pit lane</span></li>${extras}</ul>
      <p class="foot muted">Your progress stays on this phone. Works offline once opened: add it to your home screen.</p>`;
  }

  // ---------- the sound guide: every learn card of every track ----------
  function guide() {
    app().innerHTML = `${Kit.header()}
      <div class="hero">📖</div>
      <h1>Sound Guide</h1>
      <p class="lede">Every sound of the Grand Prix on one page. Tap a word to hear it, 🐢 to hear it slowly, 🎤 to say it yourself and compare.</p>
      ${CUPS.map((c) => `<h2 class="cup-title">${c.icon} ${esc(c.title)}</h2>
        ${TRACKS.filter((t) => t.cup === c.id).map((t) => {
          const d = decks()[t.id];
          return `<details class="guide-track"><summary><span>${t.icon} ${esc(d.title)}</span></summary>
            <div class="body"><p class="muted small">${d.intro}</p>${d.learn.map(Race.learnCard).join("")}
            <a class="btn small-btn" href="../${t.id}/">Race ${esc(d.track)} ›</a></div></details>`;
        }).join("")}`).join("")}`;
  }
  // ---------- the garage ----------
  function garage() {
    const coins = Kit.coins(), k = Kit.kart();
    const grid = (list, kind, cur) => `<div class="pick-grid">${list.map(([v, need]) => {
      const locked = coins < need;
      const face = kind === "driver" ? v : `<span class="swatch" style="background:${v}"></span>`;
      return `<button class="pick ${v === cur ? "on" : ""}" data-action="${locked ? "locked" : kind}" data-v="${esc(v)}" aria-pressed="${v === cur}" ${locked ? `aria-label="Locked: ${need} coins"` : ""}>
        ${face}${locked ? `<span class="lock">🔒 ${need}</span>` : ""}</button>`;
    }).join("")}</div>`;
    const nextUnlock = [...Kit.DRIVERS, ...Kit.PAINTS].map(([, n]) => n).filter((n) => n > coins).sort((a, b) => a - b)[0];
    app().innerHTML = `${Kit.header()}
      <div class="hero">🏁</div>
      <h1>Garage</h1>
      <div class="garage-kart">${Kit.kartSVG(k.paint, k.driver, "idle big")}</div>
      <p class="stats center"><span>🪙 ${coins} coins</span>${nextUnlock ? `<span>Next unlock at ${nextUnlock}</span>` : "<span>Everything unlocked! 🏆</span>"}</p>
      <p class="label">Driver</p>${grid(Kit.DRIVERS, "driver", k.driver)}
      <p class="label">Paint</p>${grid(Kit.PAINTS, "paint", k.paint)}
      <p class="muted small center">Coins: 1 per right answer, +5 for gold, +3 silver, +2 bronze. Nothing is spent.</p>`;
  }
  function setKart(kind, v) {
    const k = Kit.kart();
    k[kind] = v;
    Kit.save("kart", k);
    Kit.vroom();
    garage();
  }

  // ---------- road trip: read sentences out loud ----------
  function trip() {
    const i = Math.min(Kit.load("trip", 0), ROAD_TRIP.length - 1);
    const s = ROAD_TRIP[i], { driver, paint } = Kit.kart();
    const show = Kit.load("trip-en", false);
    const words = Race.tokens(s.fr).map((t) => t.say
      ? `<button class="tword" data-action="say" data-say="${esc(t.say)}">${esc(t.shown)}</button>`
      : `<span>${esc(t.shown)}</span>`).join(" ");
    const sentence = Kit.plain(s.fr);
    app().innerHTML = `${Kit.header()}
      <div class="road" aria-label="Stop ${i + 1} of ${ROAD_TRIP.length}">
        <span class="road-kart" style="--x:${i / (ROAD_TRIP.length - 1)}">${Kit.kartSVG(paint, driver)}</span>
      </div>
      <p class="label">Road Trip · stop ${i + 1} of ${ROAD_TRIP.length}</p>
      <div class="card sentence-card">
        <p class="sentence" id="sentence">${words}</p>
        <p class="en ${show ? "" : "hidden"}" id="en">${esc(s.en)}</p>
      </div>
      <div class="trip-actions">
        <button class="btn primary" data-action="say" data-say="${esc(sentence)}">▶ Listen</button>
        <button class="btn" data-action="slow" data-say="${esc(sentence)}">🐢 Slowly</button>
        ${Kit.canRecord() ? `<button class="btn" data-action="mic-long" data-say="${esc(sentence)}" id="mic">🎤 Me</button>` : ""}
      </div>
      <p class="muted small center">Read it out loud first. Then ▶ to check, or tap one word. 🎤 records you (nothing is saved).</p>
      <button class="link" data-action="english">${show ? "Hide" : "Show"} the English</button>
      <details class="tips"><summary>💡 Tips for this sentence</summary><ul>${s.tips.map((t) => `<li>${t}</li>`).join("")}</ul></details>
      <div class="trip-nav">
        <button class="btn" data-action="trip" data-v="${i - 1}" ${i === 0 ? "disabled" : ""}>‹ Back</button>
        <button class="btn primary" data-action="trip" data-v="${i + 1}" ${i === ROAD_TRIP.length - 1 ? "disabled" : ""}>Next stop ›</button>
      </div>
      ${i === ROAD_TRIP.length - 1 ? `<p class="center big-note">🏁 Last stop! You read every sentence. <button class="link inline" data-action="trip" data-v="0">Start again</button></p>` : ""}`;
  }
  async function micLong(btn, text) {
    if (btn.classList.contains("rec")) return;
    btn.classList.add("rec");
    try {
      btn.textContent = "🔴 Read now…";
      await Kit.record(Math.max(3500, text.length * 110), () => { btn.textContent = "👂 You…"; });
      btn.textContent = "🔊 The voice…";
      await Kit.say(text);
    } catch (e) {
      btn.textContent = "🚫 No microphone";
      await new Promise((r) => setTimeout(r, 1500));
    }
    btn.classList.remove("rec");
    btn.textContent = "🎤 Me";
  }

  function page(fn) {
    Race.wire({
      driver: (el) => setKart("driver", el.dataset.v),
      paint: (el) => setKart("paint", el.dataset.v),
      locked: () => Kit.spin(),
      trip: (el) => { Kit.save("trip", Math.max(0, Math.min(ROAD_TRIP.length - 1, +el.dataset.v))); Kit.markDay(); if (+el.dataset.v > 0) Kit.coin(); trip(); },
      english: () => { Kit.save("trip-en", !Kit.load("trip-en", false)); trip(); },
      "mic-long": (el) => micLong(el, el.dataset.say),
    });
    fn();
    addEventListener("pageshow", (e) => { if (e.persisted) fn(); });
  }

  window.App = { home: () => page(home), guide: () => page(guide), garage: () => page(garage), trip: () => page(trip) };
})();
