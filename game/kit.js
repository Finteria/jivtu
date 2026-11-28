// Small helpers for the game: saving, progress, trophies, coins, the kart, sound effects and the French voice.
// Everything is saved on this device (localStorage, keys starting with "jiv-"). No account, no server.
//
//   Kit.cards()                progress per gate question: { "<rule>|<type>|<word>": { seen, miss, streak, wrong } }
//   Kit.mark(key, ok)          record an answer; a missed question stays "to fix" until it's right twice in a row
//   Kit.order(qs, cards, n)    pick n questions: some to fix first, then never seen, then the oldest seen
//   Kit.trophy(id) / Kit.win(id, place)   best finishing place per track (1 = gold); win() says if it's a new best
//   Kit.coins() / Kit.addCoins(n)         coins: they unlock drivers and paint in the garage (nothing is spent)
//   Kit.say(text, slow)        speak French: the recorded mp3 from audio/, or the browser's voice if there is none
(function () {
  const P = "jiv-";

  // where the site lives: "/" on jiv.sajit.ch, or the folder when opened from disk
  const ROOT = (() => {
    const s = typeof document !== "undefined" && document.currentScript && document.currentScript.src;
    return s ? s.replace(/game\/kit\.js(\?.*)?$/, "") : "/";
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
    // ---- sound effects, made in the browser (the 🎵 button turns them off; the voice always plays) ----
    soundOn() { return this.load("sound", true) !== false; },
    toggleSound() { this.save("sound", !this.soundOn()); },
    unlockAudio() {
      // iOS lets an audio element play by itself later only if it once played after a tap: play silence now
      if (!this.primed && typeof Audio !== "undefined") {
        this.primed = true;
        const a = this.player || (this.player = new Audio());
        a.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
        a.play().catch(() => {});
      }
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

  window.Kit = Kit;
})();
