// Fast checks without a browser: files, links, script syntax, the offline list, the rule sheet and every gate,
// the voice files and the progress rules. Run: node --test "tests/*.test.mjs"  (or scripts/test.sh for everything)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { allTexts } from "../tools/texts.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const plain = (v) => JSON.parse(JSON.stringify(v)); // values of this realm, for deepEqual

// the files the site serves: what the Dockerfile copies into the image
const SITE = ["index.html", "sw.js", "manifest.webmanifest", "game", "audio"];
function files(dir = ROOT) {
  return readdirSync(dir).flatMap((name) => {
    if (dir === ROOT && !SITE.includes(name)) return [];
    if (name.startsWith(".")) return [];
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return [relative(ROOT, p)];
  });
}

function sandbox() {
  const store = {};
  const ctx = vm.createContext({
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)) },
    addEventListener() {},
    console,
  });
  ctx.window = ctx;
  vm.runInContext(read("game/kit.js"), ctx);
  vm.runInContext(read("game/rules.js"), ctx);
  return { ctx, Kit: ctx.Kit, RULES: plain(ctx.RULES), TRACKS: plain(ctx.TRACKS), SECTIONS: plain(ctx.SECTIONS), SOUNDS: plain(ctx.SOUNDS) };
}
const marks = (s) => (String(s).match(/\[[^\]]+\]/g) || []).length;

// ---------- the page ----------
test("the page loads the kit, the voice, the rules, the road and the game, in that order", () => {
  const scripts = [...read("index.html").matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ["game/kit.js", "audio/index.js", "game/rules.js", "game/road.js", "game/game.js"]);
  for (const [, url] of read("index.html").matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(existsSync(join(ROOT, url)), `index.html: ${url} exists`);
});

test("all JavaScript parses", () => {
  for (const file of files().filter((f) => f.endsWith(".js"))) new vm.Script(read(file), { filename: file });
  JSON.parse(read("manifest.webmanifest"));
});

test("the offline copy lists every file of the site", () => {
  const ctx = { self: { addEventListener() {} }, location: { origin: "x" }, importScripts() {} };
  vm.runInNewContext(read("sw.js") + ";this.FILES = FILES;", ctx);
  const listed = new Set(ctx.FILES);
  for (const f of files()) {
    if (f === "sw.js" || f.endsWith(".mp3")) continue;
    const url = "/" + f.replace(/(^|\/)index\.html$/, "$1");
    assert.ok(listed.has(url), `sw.js FILES has ${url}`);
  }
  for (const url of listed) assert.ok(existsSync(join(ROOT, url.endsWith("/") ? `${url.slice(1)}index.html` : url.slice(1))), `sw.js lists ${url}, which exists`);
  assert.match(read("Dockerfile"), /__VERSION__/, "the Dockerfile stamps the service worker's version");
});

// ---------- the rule sheet ----------
test("the rule sheet: every rule is complete and belongs to one section and one track", () => {
  const { RULES, TRACKS, SECTIONS } = sandbox();
  const ids = RULES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, "no rule twice");
  const onTracks = TRACKS.flatMap((t) => t.rules);
  for (const r of RULES) {
    assert.ok(SECTIONS.some((s) => s.id === r.section), `${r.id}: section ${r.section} exists`);
    assert.ok(r.title && r.rule && r.rule.length > 40, `${r.id}: title and rule`);
    assert.ok(r.examples.length >= 2, `${r.id}: at least two examples`);
    for (const [w, en] of r.examples) assert.ok(w && en, `${r.id}: example ${w} has a meaning`);
    assert.ok(r.items.length >= 3, `${r.id}: at least three gates`);
    assert.equal(onTracks.filter((x) => x === r.id).length, 1, `${r.id}: taught on exactly one track`);
  }
  for (const t of TRACKS) for (const id of t.rules) assert.ok(ids.includes(id), `${t.id}: rule ${id} exists`);
  assert.equal(TRACKS[TRACKS.length - 1].rules.length, 0, "the last track mixes every rule");
  assert.equal(RULES[0].id, "stress", "the golden rule comes first");
});

test("every track has enough gates for a race (12) without repeating one", () => {
  const { RULES, TRACKS } = sandbox();
  for (const t of TRACKS.filter((t) => t.rules.length)) {
    const n = t.rules.reduce((sum, id) => sum + RULES.find((r) => r.id === id).items.length, 0);
    assert.ok(n >= 12, `${t.id}: ${n} gates`);
  }
});

test("every gate is well formed and fits on the road", () => {
  const { RULES, SOUNDS } = sandbox();
  for (const r of RULES) {
    const keys = new Set();
    for (const it of r.items) {
      const where = `${r.id}: ${it.a || it.w}`;
      assert.ok(["hear", "read", "said", "stress"].includes(it.t), `${where}: known type`);
      const key = `${it.t}|${it.t === "hear" ? it.a : it.w}`;
      assert.ok(!keys.has(key), `${where}: not twice`);
      keys.add(key);
      assert.ok(it.en, `${where}: has a meaning`);
      if (it.t === "said") {
        assert.equal(marks(it.w), 1, `${where}: one coloured part`);
        assert.equal(typeof it.yes, "boolean", `${where}: says if it's said`);
      } else if (it.t === "stress") {
        const syl = it.a.split("-");
        assert.ok(syl.length >= 2 && syl.length <= 3, `${where}: 2 or 3 syllables`);
        assert.equal(syl.join("").toLowerCase(), it.w.toLowerCase(), `${where}: the syllables make the word`);
      } else {
        const options = [it.a, ...it.d];
        assert.ok(options.length === 2 || options.length === 3, `${where}: 2 or 3 answers`);
        assert.equal(new Set(options).size, options.length, `${where}: answers all different`);
        if (it.t === "hear") for (const o of options) assert.ok(o.length <= 12 && !/[\[\]]/.test(o), `${where}: "${o}" is a short plain word`);
        if (it.t === "read") {
          assert.ok(marks(it.w) >= 1, `${where}: a coloured part`);
          for (const o of options) assert.ok(SOUNDS[o], `${where}: sound card ${o} exists`);
          assert.ok(!SOUNDS[it.a].trap, `${where}: the answer is a real French sound`);
          assert.ok(r.sounds.includes(it.a), `${where}: the answer is one of the rule's own sound cards (${r.sounds.join(", ")})`);
        }
      }
    }
    if (r.said) assert.equal(r.said.length, 5, `${r.id}: said = yes, no, question, yes sign, no sign`);
  }
});

test("the sound cards: every French sound has an English match or a tip, and a word to hear", () => {
  const { RULES, SOUNDS } = sandbox();
  for (const [id, s] of Object.entries(SOUNDS)) {
    assert.ok(s.emoji && s.name && s.name.length <= 10, `${id}: emoji and a short name`);
    if (s.en) assert.match(s.en, /\[[^\]]+\]/, `${id}: the matching part of the English word is marked`);
    if (s.trap) { assert.ok(s.en, `${id}: a trap shows the English word`); continue; }
    assert.ok(s.like, `${id}: says how it sounds`);
    assert.ok(s.en || s.tip || id === "silent", `${id}: an English word or a tip`);
    if (id !== "silent") assert.ok(s.word && s.spell, `${id}: a French word to hear and its spellings`);
  }
  for (const r of RULES) for (const id of r.sounds) assert.ok(SOUNDS[id] && !SOUNDS[id].trap, `${r.id}: teaches sound card ${id}`);
});

// ---------- the voice ----------
test("every French text has its mp3, and there are no stray mp3s", () => {
  const ctx = { window: {} };
  vm.runInNewContext(read("audio/index.js"), ctx);
  const index = plain(ctx.window.AUDIO);
  const texts = plain(allTexts());
  assert.deepEqual(texts.filter((t) => !index[t]), [], "texts without a clip: run tools/make-audio.sh");
  for (const t of texts) assert.ok(existsSync(join(ROOT, `audio/${index[t]}.mp3`)), `audio/${index[t]}.mp3 (${t}) exists`);
  const used = new Set(Object.values(index).map((s) => `${s}.mp3`));
  assert.deepEqual(readdirSync(join(ROOT, "audio")).filter((f) => f.endsWith(".mp3") && !used.has(f)), [], "mp3s nothing uses");
  assert.equal(Object.keys(index).length, texts.length, "the index has exactly the texts in use");
  for (const t of texts) assert.ok(!/[\[\]]/.test(t), `"${t}" has no marks`);
});

// ---------- progress rules ----------
test("a missed gate stays to fix until it's right twice in a row", () => {
  const { Kit } = sandbox();
  let c = Kit.next(undefined, false, 1);
  assert.deepEqual(plain(c), { seen: 1, miss: true, streak: 0, wrong: 1 });
  c = Kit.next(c, true, 2);
  assert.equal(c.miss, true, "one right answer is not enough");
  c = Kit.next(c, true, 3);
  assert.equal(c.miss, false, "two in a row: fixed");
});

test("questions to fix come first, then new ones, then the oldest", () => {
  const { Kit } = sandbox();
  const qs = [...Array(40).keys()].map((i) => ({ key: `q${i}` }));
  const cards = {};
  for (let i = 0; i < 5; i++) cards[`q${i}`] = { seen: 100, miss: true };
  for (let i = 5; i < 30; i++) cards[`q${i}`] = { seen: i, miss: false };
  const picked = plain(Kit.order(qs, cards, 12)).map((q) => q.key);
  assert.equal(new Set(picked).size, 12);
  assert.equal(picked.filter((k) => cards[k] && cards[k].miss).length, 4, "a third to fix (4 of 12)");
  assert.equal(picked.filter((k) => !cards[k]).length, 8, "then new ones");
});

test("trophies only get better; 4th is no trophy; coins add up; days in a row", () => {
  const { Kit } = sandbox();
  assert.equal(Kit.win("paris", 3), true);
  assert.equal(Kit.win("paris", 4), false);
  assert.equal(Kit.win("paris", 1), true);
  assert.equal(Kit.win("paris", 2), false);
  assert.equal(Kit.trophy("paris"), 1);
  assert.equal(Kit.win("alpes", 4), false);
  assert.equal(Kit.trophy("alpes"), 0);
  Kit.addCoins(3); Kit.addCoins(5);
  assert.equal(Kit.coins(), 8);
  assert.equal(Kit.streak(["2026-11-26", "2026-11-27", "2026-11-28"], "2026-11-28"), 3);
  assert.equal(Kit.streak(["2026-11-26", "2026-11-27"], "2026-11-28"), 2, "not played yet today: still counts");
});
