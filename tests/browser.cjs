// Real-browser checks in headless Chrome (inside the zenika/alpine-chrome:with-puppeteer image) on a phone screen.
// Races every track at high speed: right and wrong lanes, rule cards, items, results, unlocking, the sheet, the
// garage and offline play. env: BASE_URL (e.g. http://jiv-apps-test/), SHOTS (dir for screenshots).
// Run through scripts/test.sh rather than directly.
const puppeteer = require("puppeteer");

const BASE = (process.env.BASE_URL || "http://localhost/").replace(/\/?$/, "/");
const SHOTS = process.env.SHOTS;
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${msg}`);
  if (!ok) failures.push(msg);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const broken = (s) => /undefined|NaN|\[object|null\b/.test(s);
const screenOf = (page) => page.evaluate(() => document.body.dataset.screen);

// Text wider than its box or the screen (menus and cards; the race HUD is checked by its own rules)
const overflowing = (page) =>
  page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("#screen *, #card *")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !el.offsetParent || getComputedStyle(el).overflowX !== "visible") continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own) continue;
      if (el.scrollWidth > el.clientWidth + 1 || r.right > innerWidth + 1 || r.left < -1) out.push(`<${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 30)}"`);
    }
    return out;
  });
async function shot(page, name) {
  await wait(250);
  const bad = await overflowing(page);
  check(bad.length === 0, `${name}: no text runs past the screen${bad.length ? " — " + bad.join(", ") : ""}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

// Drive a whole race: steer into the right lane, except for the gates in `wrong`. Returns what happened.
async function race(page, name, wrong = [], opts = {}) {
  await page.evaluate((s) => { Game.debug.timeScale = s; }, opts.speed || 6);
  const seen = { cards: 0, mismatched: 0, types: new Set(), banners: [] };
  const t0 = Date.now();
  let shots = 0;
  while (Date.now() - t0 < 120000) {
    const st = await page.evaluate(() => {
      const R = Game.R, g = R && R.gates[R.next];
      return {
        screen: document.body.dataset.screen, card: !!document.querySelector("#card.on"), next: R ? R.next : -1,
        type: g && g.q.type, banner: document.querySelector("#banner")?.innerText || "",
        lanes: [...document.querySelectorAll(".lane")].map((b) => b.textContent),
        gateLanes: g ? g.lanes.map((t) => (t === null ? "🚧" : t)) : ["", "", ""],
      };
    });
    if (st.screen === "results") break;
    if (st.card) {
      seen.cards++;
      if (seen.cards === 1 && opts.shots) await shot(page, `${name}-rule-card`);
      const text = await page.$eval("#card", (e) => e.innerText);
      if (broken(text)) check(false, `${name}: rule card reads right (${text.slice(0, 80)})`);
      await page.click("#resume");
      continue;
    }
    if (st.type) seen.types.add(st.type);
    if (st.lanes.join("|") !== st.gateLanes.join("|")) { seen.mismatched++; seen.sample = `${st.lanes.join("|")} ≠ ${st.gateLanes.join("|")}`; }
    if (broken(st.banner)) seen.banners.push(st.banner.slice(0, 60));
    await page.evaluate((wrong) => {
      const R = Game.R, g = R && R.gates[R.next];
      if (!g || R.countdown > 0.3) return;
      Game.steer(wrong.includes(R.next) ? g.lanes.findIndex((t, i) => t !== null && i !== g.q.right) : g.q.right);
    }, wrong);
    if (opts.shots && shots === 0 && st.next === 1) { await wait(300); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-race.png` }); shots++; }
    await wait(80);
  }
  check((await screenOf(page)) === "results", `${name}: the race ends on the results`);
  check(seen.mismatched <= 2, `${name}: the lane buttons always show the gate ahead (${seen.mismatched} frames off${seen.sample ? ": " + seen.sample : ""})`);
  check(seen.banners.length === 0, `${name}: the banner reads right${seen.banners.length ? " — " + seen.banners[0] : ""}`);
  check(seen.cards === wrong.length, `${name}: one rule card per wrong lane (${seen.cards} of ${wrong.length})`);
  return { ...(await page.evaluate(() => ({ place: Game.R.place, right: Game.R.right, n: Game.R.results.length, coins: Game.R.coins }))), types: [...seen.types] };
}

(async () => {
  const origin = new URL(BASE).origin;
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required", `--unsafely-treat-insecure-origin-as-secure=${origin}`],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 360, height: 740, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [], voice = [];
  page.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/play\(\)|NotAllowed|NotSupported|no supported source|decode/i.test(m.text()) && errors.push(`console: ${m.text()}`));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`);
    if (/\/audio\/.+\.mp3/.test(r.url()) && r.status() < 400) voice.push(r.url());
  });
  const noErrors = (where) => {
    check(errors.length === 0, `${where}: no errors${errors.length ? " — " + errors.slice(0, 3).join("; ") : ""}`);
    errors.length = 0;
  };

  try {
    console.log(`Testing ${BASE}`);
    await page.goto(BASE, { waitUntil: "networkidle0" });
    check((await page.title()) === "Grand Prix des Sons", "title: page title");
    const unversioned = await page.$$eval("script[src], link[rel=stylesheet]", (els) => els.map((e) => e.getAttribute("src") || e.getAttribute("href")).filter((u) => !u.includes("?v=")));
    check(unversioned.length === 0, `scripts and styles are versioned${unversioned.length ? " — " + unversioned.join(", ") : ""}`);
    const moving = await page.evaluate(async () => { const c = document.querySelector("#road"), a = c.toDataURL(); await new Promise((r) => setTimeout(r, 400)); return a !== c.toDataURL(); });
    check(moving, "title: the road cruises behind the menu");
    await shot(page, "title");
    noErrors("title");

    // the tracks: only the first is open on a fresh phone
    await page.click('[data-action="go"][data-to="tracks"]');
    const open = await page.$$eval(".track", (b) => b.map((x) => !x.classList.contains("locked")));
    check(open[0] && open.slice(1).every((o) => !o), "tracks: only the first one is open");
    await shot(page, "tracks");

    // the briefing: the track's rules, words to hear
    await page.click('[data-action="go"][data-to="briefing"][data-ti="0"]');
    const rules = await page.$$eval(".rule h3", (h) => h.map((x) => x.textContent));
    check(rules[0] === "Stress the LAST syllable" && rules.length === 4, `briefing: the golden rule first, then the track's rules (${rules.join(", ")})`);
    check((await page.$eval(".rule .word .fr", (e) => e.textContent)) === "cho-co-LAT", "briefing: the stress examples show the stress");
    voice.length = 0;
    await page.click('.rule [data-action="say"]');
    await wait(400);
    check(new Set(voice).size === 1, "briefing: tapping a word plays its recording");
    await shot(page, "briefing");

    // the first race, two wrong lanes
    await page.click('[data-action="start"]');
    check((await screenOf(page)) === "race", "race: starts");
    await wait(600);
    check(/^[123]$/.test(await page.$eval("#countdown", (e) => e.dataset.n)), "race: a countdown first");
    const r1 = await race(page, "paris", [2, 7], { shots: true, speed: 4 });
    check(r1.n === 12 && r1.right === 10, `paris: 12 gates, 10 right (${r1.right}/${r1.n})`);
    check(r1.place >= 1 && r1.place <= 4, `paris: finished ${r1.place}`);
    const results = await page.evaluate(() => document.querySelector("#screen").innerText);
    check(/place/.test(results) && (await page.$$eval(".podium li", (l) => l.length)) === 4, "results: place and podium");
    check((await page.$$eval(".recap li", (l) => l.length)) === 2, "results: the two mistakes to remember");
    check(!broken(results), "results: read right");
    await shot(page, "results");
    noErrors("paris");

    // the voice: listening gates say their word; the coins went to the bank
    const coins = await page.evaluate(() => Kit.coins());
    check(coins === r1.coins, `coins: the race's coins are kept (${coins})`);

    // every track, unlocked by the one before (a podium); the last one is every rule mixed
    const nTracks = await page.evaluate(() => TRACKS.length);
    const types = new Set(r1.types);
    await page.evaluate(() => { const t = JSON.parse(localStorage.getItem("jiv-trophies") || "{}"); t.paris = 1; localStorage.setItem("jiv-trophies", JSON.stringify(t)); });
    for (let i = 1; i < nTracks; i++) {
      const id = await page.evaluate((i) => TRACKS[i].id, i);
      await page.goto(BASE, { waitUntil: "networkidle0" });
      await page.click('[data-action="go"][data-to="tracks"]');
      check(await page.$eval(`.track[data-ti="${i}"]`, (b) => !b.classList.contains("locked")), `${id}: open after a podium on the track before`);
      await page.click(`.track[data-ti="${i}"]`);
      if (i === nTracks - 1) await shot(page, `${id}-briefing`);
      await page.click('[data-action="start"]');
      const r = await race(page, id, [5], { shots: i % 3 === 0 || i === nTracks - 1, speed: 8 });
      r.types.forEach((t) => types.add(t));
      check(r.n === 12 && r.right === 11, `${id}: 12 gates, 11 right (${r.right}/${r.n})`);
      const own = await page.evaluate((i) => { const t = TRACKS[i]; return Game.R.results.filter((g) => !t.rules.length || t.rules.includes(g.q.rule.id)).length; }, i);
      check(own >= 7, `${id}: most gates ask this track's rules (${own} of 12)`);
      await page.evaluate((id) => { const t = JSON.parse(localStorage.getItem("jiv-trophies") || "{}"); t[id] = t[id] || 2; localStorage.setItem("jiv-trophies", JSON.stringify(t)); }, id);
      noErrors(id);
    }
    check(["hear", "read", "said", "stress"].every((t) => types.has(t)), `the races ask every kind of gate (${[...types].join(", ")})`);

    // items: a turbo, and the magnifier crossing out a wrong lane
    await page.goto(BASE, { waitUntil: "networkidle0" });
    await page.click('[data-action="go"][data-to="briefing"]');
    await page.click('[data-action="start"]');
    await page.waitForFunction(() => Game.R.countdown <= 0, { timeout: 8000 });
    await page.evaluate(() => { Game.R.item = "loupe"; });
    await page.click("#hud-item");
    const crossed = await page.evaluate(() => { const g = Game.R.gates[Game.R.next]; return g.crossed !== undefined && g.crossed !== g.q.right && g.lanes[g.crossed] !== null; });
    check(crossed, "items: the magnifier crosses out a wrong lane");
    check(await page.$eval(".lane.crossed", (b) => b.disabled).catch(() => false), "items: its lane button is off");
    await page.evaluate(() => { Game.R.item = "turbo"; });
    await page.click("#hud-item");
    check(await page.evaluate(() => Game.R.boost > 2), "items: turbo");
    // keyboard: arrows steer
    await page.evaluate(() => { Game.R.gates[Game.R.next].crossed = undefined; Game.steer(1); });
    await page.keyboard.press("ArrowLeft");
    check((await page.evaluate(() => Game.R.lane)) === 0, "keyboard: ← steers left");
    await page.keyboard.press("3");
    check((await page.evaluate(() => Game.R.lane)) === 2, "keyboard: 3 picks the right lane");
    await page.click('[data-action="pause"]');
    check(await page.evaluate(() => Game.R.paused), "pause: the race stops");
    await page.click('[data-action="quit"]');
    check((await screenOf(page)) === "title", "pause: quit goes back to the menu");
    noErrors("items");

    // the rule sheet: every rule, the dots
    await page.click('[data-action="go"][data-to="sheet"]');
    const nRules = await page.$$eval(".rule", (r) => r.length);
    check(nRules === (await page.evaluate(() => RULES.length)), `sheet: every rule (${nRules})`);
    check((await page.$$eval(".dots i.good", (d) => d.length)) > 20, "sheet: shows what you got right");
    await page.click(".keys summary");
    await shot(page, "sheet");
    noErrors("sheet");

    // the garage
    await page.goto(BASE, { waitUntil: "networkidle0" });
    await page.click('[data-action="go"][data-to="garage"]');
    const drivers = await page.$$eval('[data-action="driver"]', (b) => b.map((x) => x.dataset.v));
    const need = await page.evaluate(() => Kit.DRIVERS.filter(([, n]) => n <= Kit.coins()).length);
    check(drivers.length === need, `garage: ${drivers.length} drivers open`);
    await page.click(`[data-action="driver"][data-v="${drivers[drivers.length - 1]}"]`);
    check((await page.evaluate(() => Kit.kart().driver)) === drivers[drivers.length - 1], "garage: the driver is kept");
    await shot(page, "garage");
    noErrors("garage");

    // offline
    await page.goto(BASE, { waitUntil: "networkidle0" });
    const cached = await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      const keys = await caches.keys();
      const cache = await caches.open(keys.find((k) => k.startsWith("jiv-")));
      return (await cache.keys()).map((r) => new URL(r.url).pathname);
    });
    const nAudio = await page.evaluate(() => Object.keys(window.AUDIO).length);
    check(["/", "/game/game.js", "/game/road.js", "/game/rules.js"].every((p) => cached.includes(p)), "offline: the game is saved");
    check(cached.filter((p) => p.endsWith(".mp3")).length >= nAudio * 0.95, `offline: the voice is saved (${cached.filter((p) => p.endsWith(".mp3")).length} of ${nAudio})`);
    await page.setOfflineMode(true);
    await page.reload({ waitUntil: "load" });
    check((await page.title()) === "Grand Prix des Sons" && !!(await page.$(".logo")), "offline: the game opens without a network");
    await page.setOfflineMode(false);
  } catch (e) {
    check(false, `unexpected: ${e.stack || e}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/unexpected.png` }).catch(() => {});
  } finally {
    await browser.close();
  }
  console.log(failures.length ? `\n${failures.length} browser check(s) failed` : "\nAll browser checks passed");
  process.exit(failures.length ? 1 : 0);
})();
