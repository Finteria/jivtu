// Fast checks without a browser: catalog, files, links, script syntax, offline list, every question, the voice files
// and the progress rules. Run: node --test "tests/*.test.mjs"  (or scripts/test.sh for everything)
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
const SITE = ["index.html", "sw.js", "manifest.webmanifest", "shared", "store", "apps", "audio"];
function files(dir = ROOT) {
  return readdirSync(dir).flatMap((name) => {
    if (dir === ROOT && !SITE.includes(name)) return [];
    if (name.startsWith(".")) return [];
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return [relative(ROOT, p)];
  });
}
const htmlPages = () => files().filter((f) => f.endsWith(".html"));
const inline = (page) => [...read(page).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
const scriptsOf = (page) => [...read(page).matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);

// kit.js, the catalogs, every deck and the engine, in a sandbox with a localStorage of its own
function sandbox() {
  const store = {};
  const ctx = vm.createContext({
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)) },
    addEventListener() {},
    console,
  });
  ctx.window = ctx;
  const run = (p) => vm.runInContext(read(p), ctx, { filename: p });
  run("shared/kit.js");
  run("apps/registry.js");
  run("apps/sons/tracks.js");
  run("apps/sons/data/road-trip.js");
  for (const t of plain(ctx.TRACKS)) run(`apps/sons/decks/${t.id}.js`);
  run("shared/race.js");
  return { ctx, store, Kit: ctx.Kit, Jiv: ctx.Jiv, Race: ctx.Race, TRACKS: plain(ctx.TRACKS), CUPS: plain(ctx.CUPS), EXTRAS: plain(ctx.EXTRAS) };
}

// ---------- catalog and pages ----------
test("every track has a deck, a page and a cup; every deck is a track", () => {
  const { TRACKS, CUPS, EXTRAS, Jiv } = sandbox();
  const ids = TRACKS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, "no track twice");
  assert.deepEqual(readdirSync(join(ROOT, "apps/sons/decks")).map((f) => f.replace(/\.js$/, "")).sort(), [...ids].sort(), "one deck file per track");
  for (const t of TRACKS) {
    const d = Jiv.decks[t.id];
    assert.ok(d, `${t.id}: the deck registers itself under its id`);
    assert.ok(CUPS.some((c) => c.id === t.cup), `${t.id}: cup ${t.cup} exists`);
    assert.ok(t.icon && t.colors.length === 2, `${t.id}: icon and two colours`);
    for (const k of ["title", "track", "intro"]) assert.ok(d[k], `${t.id}: has ${k}`);
    assert.ok(d.learn.length >= 1, `${t.id}: something to learn first`);
    const page = `apps/sons/${t.id}/index.html`;
    assert.ok(existsSync(join(ROOT, page)), `${t.id}: page exists`);
    const title = read(page).match(/<title>([^<]+)<\/title>/)[1].replace(/&amp;/g, "&");
    assert.equal(title, d.title, `${t.id}: page title matches the deck`);
    assert.deepEqual(scriptsOf(page), ["../../../shared/kit.js", "../../../audio/index.js", "../tracks.js", `../decks/${t.id}.js`, "../../../shared/race.js"], `${t.id}: scripts in order`);
    assert.equal(inline(page).trim(), `Race.start("${t.id}");`, `${t.id}: starts its own race`);
  }
  for (const c of CUPS) assert.ok(TRACKS.some((t) => t.cup === c.id), `cup ${c.id} has tracks`);
  for (const x of EXTRAS) assert.ok(existsSync(join(ROOT, `apps/sons/${x.id}/index.html`)), `${x.id}: page exists`);
  const all = ids.map((id) => `decks/${id}.js`);
  assert.deepEqual(scriptsOf("apps/sons/index.html").filter((s) => s.startsWith("decks/")), all, "the app home loads every deck, to show progress");
  assert.deepEqual(scriptsOf("apps/sons/pit-stop/index.html").filter((s) => s.startsWith("../decks/")), all.map((s) => `../${s}`), "the pit stop loads every deck");
  for (const p of ["apps/sons/index.html", ...EXTRAS.map((x) => `apps/sons/${x.id}/index.html`)]) {
    const s = scriptsOf(p), up = p === "apps/sons/index.html" ? "../../" : "../../../";
    assert.deepEqual(s.slice(0, 2), [`${up}shared/kit.js`, `${up}audio/index.js`], `${p}: kit and voice first`);
  }
});

test("store: every app is complete; live apps have a page", () => {
  const { ctx } = sandbox();
  const apps = plain(ctx.APPS);
  assert.ok(apps.some((a) => a.status === "live"), "at least one live app");
  for (const a of apps) {
    for (const k of ["id", "title", "tagline", "icon", "colors", "tag"]) assert.ok(a[k], `${a.id}: has ${k}`);
    assert.ok(["live", "soon"].includes(a.status), `${a.id}: status`);
    if (a.status === "live") assert.ok(existsSync(join(ROOT, a.path, "index.html")), `${a.id}: ${a.path} exists`);
  }
});

test("local links, scripts and stylesheets exist", () => {
  for (const page of htmlPages()) {
    for (const [, url] of read(page).matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|#|data:)/.test(url)) continue;
      let target = join(ROOT, dirname(page), url.split(/[?#]/)[0]);
      if (url.endsWith("/") || (existsSync(target) && statSync(target).isDirectory())) target = join(target, "index.html");
      assert.ok(existsSync(target), `${page}: broken link ${url}`);
    }
  }
});

test("all JavaScript parses", () => {
  for (const page of htmlPages()) assert.doesNotThrow(() => new vm.Script(inline(page), { filename: page }), `${page}: inline script`);
  for (const file of files().filter((f) => f.endsWith(".js"))) new vm.Script(read(file), { filename: file });
  JSON.parse(read("manifest.webmanifest"));
});

test("the offline copy lists every page and script of the site", () => {
  const ctx = { self: { addEventListener() {} }, location: { origin: "x" }, importScripts() {} };
  vm.runInNewContext(read("sw.js") + ";this.FILES = FILES; this.TRACKS = TRACKS; this.PAGES = PAGES;", ctx);
  const { TRACKS, EXTRAS } = sandbox();
  assert.deepEqual(plain(ctx.TRACKS), TRACKS.map((t) => t.id), "sw.js TRACKS matches the catalog");
  assert.deepEqual(plain(ctx.PAGES).sort(), [...TRACKS.map((t) => t.id), ...EXTRAS.map((x) => x.id)].sort(), "sw.js PAGES: every track and extra");
  const listed = new Set(ctx.FILES);
  for (const f of files()) {
    if (f === "sw.js" || f.endsWith(".mp3")) continue;
    const url = "/" + f.replace(/(^|\/)index\.html$/, "$1");
    assert.ok(listed.has(url), `sw.js FILES has ${url}`);
  }
  for (const url of listed) {
    const f = url.endsWith("/") ? `${url.slice(1)}index.html` : url.slice(1);
    assert.ok(existsSync(join(ROOT, f)), `sw.js lists ${url}, which exists`);
  }
  assert.match(read("Dockerfile"), /__VERSION__/, "the Dockerfile stamps the service worker's version");
});

// ---------- the voice ----------
test("every French text has its mp3, and there are no stray mp3s", () => {
  const ctx = { window: {} };
  vm.runInNewContext(read("audio/index.js"), ctx);
  const index = plain(ctx.window.AUDIO);
  const texts = plain(allTexts());
  const missing = texts.filter((t) => !index[t]);
  assert.deepEqual(missing, [], "texts without a clip: run tools/make-audio.sh");
  for (const t of texts) assert.ok(existsSync(join(ROOT, `audio/${index[t]}.mp3`)), `audio/${index[t]}.mp3 (${t}) exists`);
  const used = new Set(Object.values(index).map((s) => `${s}.mp3`));
  const stray = readdirSync(join(ROOT, "audio")).filter((f) => f.endsWith(".mp3") && !used.has(f));
  assert.deepEqual(stray, [], "mp3s nothing uses");
  assert.equal(Object.keys(index).length, texts.length, "the index has exactly the texts in use");
});

// ---------- the questions ----------
const broken = (s) => /undefined|NaN|\[object|null\b/.test(s);
const marks = (s) => (String(s).match(/\[[^\]]+\]/g) || []).length;

test("every question of every deck is well formed", () => {
  const { Jiv, Race, Kit } = sandbox();
  for (const d of Object.values(Jiv.decks)) {
    assert.ok(d.items.length >= 15, `${d.id}: at least 15 questions (${d.items.length})`);
    for (let round = 0; round < 3; round++) { // options are shuffled: check several times
      const qs = Race.questions(d);
      const keys = plain(qs.map((q) => q.key));
      assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], `${d.id}: no question twice`);
      for (const q of qs) {
        const it = q.item, where = `${d.id}: ${q.key}`;
        assert.ok(["listen", "sound", "same", "heard", "tap"].includes(q.type), `${where}: known type`);
        assert.ok(d.rules[it.r], `${where}: rule "${it.r}" exists`);
        assert.ok(q.say && !/[\[\]()_]/.test(q.say), `${where}: something clean to say (${q.say})`);
        for (const s of [q.lead, q.explain, q.en, q.say, ...(q.options || [])]) assert.ok(!broken(String(s)), `${where}: no broken text (${s})`);
        if (q.type === "tap") {
          assert.ok(q.answer.length >= 1, `${where}: at least one silent letter`);
          assert.ok(q.tiles.some((t) => !t.gap && !t.silent), `${where}: at least one letter you hear`);
          assert.ok(it.en, `${where}: has a meaning`);
          continue;
        }
        assert.ok(q.options.length >= 2 && q.options.length <= 4, `${where}: 2 to 4 options`);
        assert.equal(new Set(q.options.map((o) => Kit.plain(o))).size, q.options.length, `${where}: options are all different`);
        assert.equal(q.options.filter((o) => o === q.answer).length, 1, `${where}: the answer is one of the options`);
        if (q.type === "listen") assert.ok(q.options.every((o) => !/[\[\]()]/.test(o)), `${where}: listen options are plain words`);
        if (q.type === "sound" || q.type === "heard") assert.equal(marks(it.w), 1, `${where}: exactly one coloured part`);
        if (q.type === "same") assert.ok([it.k, it.a, ...it.d].every((w) => marks(w) >= 1), `${where}: every word has a coloured part`);
        if (q.type === "heard") assert.equal(typeof it.yes, "boolean", `${where}: says if it's heard`);
        if (q.type !== "same") assert.ok(it.en, `${where}: has a meaning`);
      }
    }
    for (const card of d.learn) {
      assert.ok(card.s && card.like && card.words.length >= 2, `${d.id}: learn card ${card.s} is complete`);
      for (const [w, en] of card.words) assert.ok(w && en, `${d.id}: ${w} has a meaning`);
    }
    const heard = d.items.filter((it) => it.t === "heard");
    if (heard.length >= 6) {
      const yes = heard.filter((it) => it.yes).length / heard.length;
      assert.ok(yes > 0.3 && yes < 0.7, `${d.id}: heard and silent both come up often (${Math.round(yes * 100)} % heard)`);
    }
  }
});

test("the tap game splits words into the sounds you hear", () => {
  const { Race } = sandbox();
  const t = (w) => plain(Race.tiles(w)).map((x) => (x.gap ? "_" : x.silent ? `(${x.t})` : x.t)).join(" ");
  assert.equal(t("beaucou(p)"), "b eau c ou (p)");
  assert.equal(t("vin(gt)"), "v in (g) (t)");
  assert.equal(t("lun(e)"), "l u n (e)", "u + n + vowel is not a nose sound");
  assert.equal(t("pomm(e)"), "p o m m (e)", "o + mm is not a nose sound");
  assert.equal(t("gran(d)"), "g r an (d)");
  assert.equal(t("sam(e)di"), "s a m (e) d i");
  assert.equal(t("il(s) parl(ent)"), "i l (s) _ p a r l (e) (n) (t)");
  assert.equal(t("nou(s) mang(e)on(s)"), "n ou (s) _ m an g (e) on (s)");
  assert.equal(t("(h)ôtel"), "(h) ô t e l");
  assert.equal(t("le(s) cha(ts)"), "l e (s) _ ch a (t) (s)");
});

test("road trip: every sentence has a translation and tips, and words read cleanly", () => {
  const { ctx, Race } = sandbox();
  const trip = plain(ctx.ROAD_TRIP);
  assert.ok(trip.length >= 15, "at least 15 stops");
  for (const s of trip) {
    assert.ok(s.fr && s.en && s.tips.length >= 1, `"${s.fr}": complete`);
    for (const tk of plain(Race.tokens(s.fr))) {
      assert.ok(!/[_.,!?]/.test(tk.say), `"${s.fr}": "${tk.say}" is clean`);
      assert.ok(!["y", "as", "est"].includes(tk.say), `"${s.fr}": "${tk.say}" alone would be misread: join it with _`);
    }
  }
  assert.deepEqual(plain(Race.tokens("Il_y_a trois oiseaux !")), [{ shown: "Il y a", say: "il y a" }, { shown: "trois", say: "trois" }, { shown: "oiseaux", say: "oiseaux" }, { shown: "!", say: "" }]);
  assert.equal(plain(Race.tokens("Je m'appelle Jiv."))[2].say, "Jiv", "names keep their capital");
});

// ---------- progress rules ----------
test("a missed question stays to fix until it's right twice in a row", () => {
  const { Kit } = sandbox();
  let c = Kit.next(undefined, false, 1);
  assert.deepEqual(plain(c), { seen: 1, miss: true, streak: 0, wrong: 1 });
  c = Kit.next(c, true, 2);
  assert.equal(c.miss, true, "one right answer is not enough");
  c = Kit.next(c, false, 3);
  c = Kit.next(c, true, 4);
  assert.equal(c.miss, true, "the streak starts again after a miss");
  c = Kit.next(c, true, 5);
  assert.equal(c.miss, false, "two in a row: fixed");
  assert.equal(Kit.next(undefined, true, 1).miss, false, "right the first time: nothing to fix");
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
  assert.equal(Kit.order(qs.slice(0, 3), {}, 10).length, 3, "never more than the deck");
});

test("trophies only get better; coins add up; days in a row", () => {
  const { Kit } = sandbox();
  assert.equal(Kit.win("ou-u", 3), true);
  assert.equal(Kit.win("ou-u", 4), false, "4th place is no trophy");
  assert.equal(Kit.win("ou-u", 3), false, "the same place is not new");
  assert.equal(Kit.win("ou-u", 1), true);
  assert.equal(Kit.trophy("ou-u"), 1);
  assert.equal(Kit.win("ou-u", 2), false);
  assert.equal(Kit.win("oi", 4), false);
  assert.equal(Kit.trophy("oi"), 0);
  Kit.addCoins(3); Kit.addCoins(5);
  assert.equal(Kit.coins(), 8);
  assert.equal(Kit.streak(["2026-11-26", "2026-11-27", "2026-11-28"], "2026-11-28"), 3);
  assert.equal(Kit.streak(["2026-11-26", "2026-11-27"], "2026-11-28"), 2, "not played yet today: the streak still counts");
  assert.equal(Kit.streak(["2026-11-20"], "2026-11-28"), 0);
});

test("progress on a changed question is dropped, the rest is kept", () => {
  const { Kit, Race, Jiv } = sandbox();
  Kit.mark("ou-u|listen|tout", false);
  Kit.mark("ou-u|listen|a word that is gone", false);
  assert.equal(Kit.prune(Race.allKeys(Jiv.decks)), 1);
  assert.deepEqual(plain(Object.keys(Kit.cards())), ["ou-u|listen|tout"]);
});

test("the store page lists the apps and greets a new player", () => {
  const { ctx } = sandbox();
  const els = {};
  ctx.document = { querySelector: (s) => (els[s] ||= { innerHTML: "" }) };
  vm.runInContext(read("store/store.js"), ctx);
  const ids = [...els["#apps"].innerHTML.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, plain(ctx.APPS).map((a) => a.id), "one row per app, in order");
  assert.match(els["#featured"].innerHTML, /href="apps\/sons\/"/, "the live app is featured");
  assert.match(els["#stats"].innerHTML, /Salut Jiv/, "a new player is greeted");
  assert.ok(!broken(els["#apps"].innerHTML + els["#featured"].innerHTML), "no broken text");
});
