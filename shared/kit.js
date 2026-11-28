// Helpers shared by the store and every app: saving, progress, coins, sounds, the French voice, the microphone.
// Everything is saved on this device (localStorage, keys starting with "jiv-"). No account, no server.
//
//   Jiv.add(deck)              a deck file registers its track: { id, title, items, ... } (see shared/race.js)
//   Kit.cards()                progress per question: { "<deck>|<item key>": { seen, miss, streak, wrong } }
//   Kit.mark(key, ok)          record an answer; a missed question stays "to fix" until it's right twice in a row
//   Kit.order(qs, cards, n)    pick n questions: some to fix first, then never seen, then the oldest seen
//   Kit.trophy(id) / Kit.win(id, place)   best finishing place per track (1 = gold); win() says if it's a new best
//   Kit.coins() / Kit.addCoins(n)         coins, spent on nothing: they unlock karts in the garage
//   Kit.say(text, slow)        speak French: the recorded mp3 from audio/, or the browser's voice if there is none
//   Kit.recorder()             record a few seconds from the microphone and play it back (nothing is kept)
(function () {
  const P = "jiv-";

  const Jiv = {
    decks: {},
    add(d) { this.decks[d.id] = d; },
  };

  // where the site lives: "/" on jiv.sajit.ch, or the folder when opened from disk
  const ROOT = (() => {
    const s = typeof document !== "undefined" && document.currentScript && document.currentScript.src;
    return s ? s.replace(/shared\/kit\.js(\?.*)?$/, "") : "/";
  })();

  const Kit = {
    ROOT,
    save(k, v) { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) {} },
    load(k, fallback) {
      try { const v = localStorage.getItem(P + k); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },

    // ---- progress per question ----
    cards() { const c = this.load("cards", {}); return c && typeof c === "object" ? c : {}; },
    mark(key, ok, now = Date.now()) {
      const all = this.cards();
      all[key] = this.next(all[key], ok, now);
      this.save("cards", all);
      this.save("answers", this.load("answers", 0) + 1);
      return all[key];
    },
    // pure: the new state of one question after an answer
    next(card, ok, now) {
      const c = Object.assign({ seen: 0, miss: false, streak: 0, wrong: 0 }, card);
      c.seen = now;
      if (ok) {
        c.streak++;
        if (c.miss && c.streak >= 2) c.miss = false;
      } else {
        c.miss = true;
        c.streak = 0;
        c.wrong++;
      }
      return c;
    },
    // forget questions that are no longer in any deck (a word was changed); call it where every deck is loaded
    prune(valid) {
      const keep = new Set(valid);
      const all = this.cards();
      const gone = Object.keys(all).filter((k) => !keep.has(k));
      if (!gone.length) return 0;
      for (const k of gone) delete all[k];
      this.save("cards", all);
      return gone.length;
    },
    toReview(prefix = "") {
      return Object.entries(this.cards()).filter(([k, c]) => c.miss && k.startsWith(prefix)).map(([k]) => k);
    },
    // pure: n questions. Up to a third are ones to fix, then the never-seen ones, then the oldest seen.
    order(qs, cards, n) {
      const card = (q) => cards[q.key];
      const missed = this.shuffle(qs.filter((q) => card(q) && card(q).miss));
      const rest = qs.filter((q) => !(card(q) && card(q).miss));
      const unseen = this.shuffle(rest.filter((q) => !card(q)));
      const seen = this.shuffle(rest.filter((q) => card(q))).sort((a, b) => card(a).seen - card(b).seen);
      const first = Math.min(missed.length, Math.ceil(n * 0.3));
      const picked = missed.slice(0, first).concat(unseen, missed.slice(first), seen).slice(0, n);
      return this.shuffle(picked);
    },

    // ---- trophies, coins, days ----
    trophy(id) { return (this.load("trophies", {}) || {})[id] || 0; },
    win(id, place) {
      const all = this.load("trophies", {}) || {};
      if (place > 3 || (all[id] && all[id] <= place)) return false;
      all[id] = place;
      this.save("trophies", all);
      return true;
    },
    coins() { return this.load("coins", 0) || 0; },
    addCoins(n) { const c = this.coins() + n; this.save("coins", c); return c; },
    today(d = new Date()) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    },
    markDay() {
      const days = this.load("days", []) || [];
      const t = this.today();
      if (days[days.length - 1] !== t) { days.push(t); this.save("days", days.slice(-400)); }
    },
    // pure: how many days in a row up to today (or up to yesterday, if not played yet today)
    streak(days, today = this.today()) {
      const set = new Set(days);
      const d = new Date(today + "T12:00:00");
      if (!set.has(today)) d.setDate(d.getDate() - 1);
      let n = 0;
      while (set.has(this.today(d))) { n++; d.setDate(d.getDate() - 1); }
      return n;
    },
    days() { return this.streak(this.load("days", []) || []); },

    // ---- the kart: driver and paint, chosen in the garage ----
    DRIVERS: [["😎", 0], ["🦊", 0], ["🐯", 25], ["🐼", 50], ["🦄", 90], ["🤖", 140], ["🐲", 200], ["👽", 300]],
    PAINTS: [["#ff4d5e", 0], ["#3d8bff", 0], ["#22c55e", 25], ["#ffb020", 50], ["#b35cff", 90], ["#14d8c4", 140], ["#ff5fb7", 200], ["#e8e8f0", 300]],
    kart() {
      const k = this.load("kart", {}) || {};
      return { driver: k.driver || "😎", paint: k.paint || "#ff4d5e" };
    },
    // a little original kart drawing, facing right
    kartSVG(paint, driver, cls = "") {
      return `<span class="kart ${cls}" aria-hidden="true"><svg viewBox="0 0 64 40"><path d="M6 27c0-5 3-8 9-8h14l6-7h12c3 0 5 2 6 5l3 10c1 3-1 5-4 5H10c-3 0-4-2-4-5z" fill="${paint}"/><path d="M36 13h10c2 0 3 1 4 3l1 3H34z" fill="rgba(255,255,255,.55)"/><rect x="2" y="22" width="6" height="4" rx="1.5" fill="#2b2f3a"/><circle cx="17" cy="32" r="7" fill="#1b1e26"/><circle cx="17" cy="32" r="3" fill="#9aa3b5"/><circle cx="49" cy="32" r="7" fill="#1b1e26"/><circle cx="49" cy="32" r="3" fill="#9aa3b5"/></svg><span class="driver">${driver}</span></span>`;
    },

    // ---- page bits ----
    header(back = "../", label = "Tracks") {
      const on = this.soundOn();
      return `<header class="top"><a class="back" href="${back}">‹ ${label}</a>
        <span class="top-right"><span class="coins" title="Coins">🪙 <b id="coins">${this.coins()}</b></span>
        <button class="sound" data-action="kitSound" aria-label="${on ? "Sound effects on" : "Sound effects off"}" aria-pressed="${on}" title="Sound effects (the French voice always plays)">${on ? "🎵" : "🔕"}</button></span></header>`;
    },

    // ---- sound effects, made in the browser (the 🎵 button turns them off; the voice always plays) ----
    soundOn() { return this.load("sound", true) !== false; },
    toggleSound() { this.save("sound", !this.soundOn()); },
    unlockAudio() {
      if (this.ctx || !(window.AudioContext || window.webkitAudioContext)) return;
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    },
    tone(freq, dur, type = "sine", vol = 0.2, at = 0, to = 0) {
      if (!this.soundOn() || !this.ctx) return;
      try {
        if (this.ctx.state === "suspended") this.ctx.resume();
        const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, t);
        if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(this.ctx.destination);
        o.start(t);
        o.stop(t + dur + 0.05);
      } catch (e) {}
    },
    coin() { this.tone(988, 0.08, "square", 0.09); this.tone(1319, 0.22, "square", 0.08, 0.07); },
    boost() { this.tone(180, 0.45, "sawtooth", 0.07, 0, 720); this.tone(1568, 0.12, "triangle", 0.1, 0.3); },
    spin() { this.tone(520, 0.4, "triangle", 0.14, 0, 130); this.tone(300, 0.25, "sine", 0.1, 0.12, 90); },
    vroom() { this.tone(70, 0.7, "sawtooth", 0.06, 0, 260); this.tone(110, 0.7, "square", 0.025, 0.05, 330); },
    beep(high) { this.tone(high ? 1046 : 523, high ? 0.5 : 0.22, "square", 0.08); },
    fanfare() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, i === 5 ? 0.5 : 0.16, "square", 0.08, i * 0.12)); },

    // ---- the French voice ----
    // audio/index.js maps each text to its mp3 (made with tools/make-audio.sh). Slow plays the same file at 70 %.
    // One audio element is reused (iOS lets it play again once it has played after a tap); if it may not play,
    // the clip goes through Web Audio, and a text without an mp3 goes to the browser's own voice.
    // Resolves when the clip has finished.
    say(text, slow = false) {
      const file = (window.AUDIO || {})[text];
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      if (!file) return this.speak(text, slow);
      const url = `${ROOT}audio/${file}.mp3`;
      const a = this.player || (this.player = new Audio());
      try { a.pause(); } catch (e) {}
      return new Promise((done) => {
        const t = setTimeout(done, 6000);
        const end = () => { clearTimeout(t); done(); };
        a.onended = end;
        a.src = url;
        a.defaultPlaybackRate = a.playbackRate = slow ? 0.7 : 1;
        a.preservesPitch = true;
        a.play().catch(() => this.buffer(url).then(end, () => this.speak(text, slow).then(end)));
      });
    },
    buffer(url) {
      if (!this.ctx) return Promise.reject(new Error("no audio context"));
      const ctx = this.ctx;
      if (ctx.state === "suspended") ctx.resume();
      return fetch(url).then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b))
        .then((buf) => new Promise((ok) => {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.onended = ok;
          src.start();
        }));
    },
    speak(text, slow) {
      const s = window.speechSynthesis;
      if (!s || typeof SpeechSynthesisUtterance === "undefined") return Promise.resolve();
      return new Promise((done) => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "fr-FR";
        u.rate = slow ? 0.6 : 0.9;
        const v = s.getVoices().find((v) => /^fr[-_]FR/i.test(v.lang)) || s.getVoices().find((v) => /^fr/i.test(v.lang));
        if (v) u.voice = v;
        const t = setTimeout(done, 5000);
        u.onend = () => { clearTimeout(t); done(); };
        s.speak(u);
      });
    },

    // ---- the microphone: say it yourself, hear yourself, then the voice again ----
    canRecord() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder); },
    async record(ms = 3000, onStop) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream), parts = [];
      rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
      return new Promise((done) => {
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          if (onStop) onStop();
          const url = URL.createObjectURL(new Blob(parts, { type: rec.mimeType || "audio/webm" }));
          const a = new Audio(url);
          a.onended = () => { URL.revokeObjectURL(url); done(); };
          a.play().catch(() => done());
        };
        rec.start();
        setTimeout(() => rec.state !== "inactive" && rec.stop(), ms);
      });
    },

    // ---- text with marks ----
    // "b[eau]" shows "eau" in colour; "peti(t)" shows a silent t, crossed out. plain() takes the marks out.
    plain: (s) => String(s).replace(/[\[\]()]/g, "").replace(/_/g, " "),
    marked(s) {
      return this.esc(s).replace(/\[([^\]]+)\]/g, '<span class="hl">$1</span>').replace(/\(([^)]+)\)/g, '<span class="mute">$1</span>').replace(/_/g, " ");
    },
    // the colour-marked part: "b[eau]" → "eau"
    part: (s) => (String(s).match(/\[([^\]]+)\]/) || [, ""])[1],

    // ---- misc ----
    shuffle(a) {
      const b = [...a];
      for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
      return b;
    },
    pick: (a) => a[Math.floor(Math.random() * a.length)],
    esc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]),
  };

  // Works offline once opened: the service worker keeps a copy of everything.
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener("load", () => navigator.serviceWorker.register(`${ROOT}sw.js`).catch(() => {}));
  }

  window.Jiv = Jiv;
  window.Kit = Kit;
})();
