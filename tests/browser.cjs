// Real-browser checks in headless Chrome (inside the zenika/alpine-chrome:with-puppeteer image) on a phone screen.
// Walks the whole flow on the first track (learn every rule card, the how-to, a practice lap, a race), then races
// every other track, and checks the sound chart, the rule sheet, the garage and offline play.
// env: BASE_URL (e.g. http://jiv-apps-test/), SHOTS (dir for screenshots). Run through scripts/test.sh.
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

// text wider than its box or the screen
const overflowing = (page) =>
  page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("#screen *, #card *")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !el.offsetParent || getComputedStyle(el).overflowX !== "visible") continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      if (el.scrollWidth > el.clientWidth + 1 || r.right > innerWidth + 1 || r.left < -1) out.push(`<${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 30)}"`);
    }
    return out;
  });
async function shot(page, name) {
  await wait(300);
  const bad = await overflowing(page);
  check(bad.length === 0, `${name}: no text runs past the screen${bad.length ? " — " + bad.join(", ") : ""}`);
  const text = await page.evaluate(() => document.body.innerText);
  check(!broken(text), `${name}: reads right`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}
const screenIs = (page) => page.evaluate(() => Game.screen);

// Drive a practice lap or a race to the end: answer each gate right, except the ones in `wrong` (wrong once first)
async function drive(page, name, wrong = [], speed = 6) {
  await page.evaluate((s) => { Game.debug.timeScale = s; }, speed);
  const t0 = Date.now(), done = new Set(), types = new Set();
  let shots = 0;
  while (Date.now() - t0 < 120000) {
    const st = await page.evaluate(() => ({ screen: Game.screen, next: Game.R && Game.R.next, q: Game.Q && { type: Game.Q.q.type, solved: Game.Q.solved, wrong: Game.Q.wrong.size } }));
    if (st.screen === "results") break;
    if (st.q && !st.q.solved && !done.has(st.next)) {
      types.add(st.q.type);
      if (wrong.includes(st.next) && st.q.wrong === 0) {
        await page.evaluate(() => Game.answer(false));
        if (!shots++ && SHOTS) { await wait(400); await shot(page, `${name}-wrong`); }
      } else { await page.evaluate(() => Game.answer(true)); done.add(st.next); }
    }
    await wait(60);
  }
  const end = await screenIs(page);
  if (end !== "results") console.log("   state:", JSON.stringify(await page.evaluate(() => ({ screen: Game.screen, next: Game.R && Game.R.next, phase: Game.R && Game.R.phase, dist: Game.R && Game.R.dist, paused: Game.R && Game.R.paused, q: Game.Q && { word: Game.Q.q.word, solved: Game.Q.solved, mode: Game.Q.mode }, card: !!document.querySelector("#card.on") }))));
  check(end === "results", `${name}: ends on the results`);
  return { types: [...types], ...(await page.evaluate(() => ({ place: Game.R.place, firsts: Game.R.firsts, n: Game.R.gates.length, coins: Game.R.coins }))) };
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
    await shot(page, "title");

    // how to play, from the menu
    await page.click('[data-action="howto"]');
    let steps = 0;
    while (await page.$("#card.on") && steps < 10) { steps++; await page.click('[data-action="howto-next"]'); }
    check(steps === 5, `how to play: five short cards (${steps})`);

    // track 1: only Learn is open
    await page.click('[data-to="hub"]');
    const open = await page.$$eval(".step", (b) => b.map((x) => !x.classList.contains("locked")));
    check(open.join() === "true,false,false", "track 1: learn first; practice and race are locked");
    await shot(page, "hub");

    // learn: every rule card, a quick try (wrong, then right), two tries per rule
    await page.click('[data-action="learn"]');
    const nRules = await page.evaluate(() => TRACKS[0].rules.length);
    for (let i = 0; i < nRules; i++) {
      const title = await page.$eval(".rcard h3", (e) => e.textContent);
      check(title === (await page.evaluate((i) => RULES.find((r) => r.id === TRACKS[0].rules[i]).title, i)), `learn: rule ${i + 1} is ${title}`);
      if (i === 1) {
        check(!!(await page.$(".scard .hear-btn")), "learn: a sound card with a French word to hear");
        check(/f<u>oo<\/u>d/.test(await page.$eval(".scard-like", (e) => e.innerHTML)), "learn: the sound card gives the English word (oo as in food)");
        voice.length = 0;
        await page.click(".scard .hear-btn");
        await wait(400);
        check(voice.length >= 1, "learn: the sound card plays its French word");
      }
      await page.evaluate(() => Game.answer(false));
      check(!!(await page.$(".fb.bad .rcard")), `learn ${i + 1}: a wrong try shows the rule`);
      if (i === 1) await shot(page, "learn-wrong");
      await page.evaluate(() => Game.answer(true));
      check(!!(await page.$(".fb.good")), `learn ${i + 1}: a right try says so`);
      await page.click('[data-action="learn-next"]');
      await page.evaluate(() => Game.answer(true));
      await page.click('[data-action="learn-next"]');
      check(!!(await page.$(".good-note")), `learn ${i + 1}: two tries, then on to the next rule`);
      await page.click('[data-action="learn-move"][data-v="1"]');
    }
    check((await screenIs(page)) === "hub", "learn: done goes back to the track");
    check(await page.$eval('.step[data-action="practice"]', (b) => !b.classList.contains("locked")), "learn done: the practice lap opens");
    noErrors("learn");

    // practice: the how-to the first time, then the split screen; the kart waits at the gate
    await page.click('[data-action="practice"]');
    check(!!(await page.$("#card.on .howto")), "practice: how to play shows the first time");
    for (let i = 0; i < 5; i++) await page.click('[data-action="howto-next"]');
    check((await screenIs(page)) === "play", "practice: starts after the how-to");
    const roadH = await page.$eval("#road", (c) => c.getBoundingClientRect().height);
    check(roadH > 150 && roadH < 740 * 0.5, `practice: the road takes the top of the screen (${Math.round(roadH)}px)`);
    await page.waitForFunction(() => Game.R.phase === "wait", { timeout: 15000 });
    const d1 = await page.evaluate(() => Game.R.dist);
    await wait(1500);
    check((await page.evaluate(() => Game.R.dist)) === d1, "practice: the kart waits at the gate for an answer");
    check(/waits/.test(await page.$eval("#hud", (e) => e.innerText)), "practice: and says so");
    await shot(page, "practice-gate");
    const p = await drive(page, "practice", [1], 4);
    check(p.n === 6 && p.firsts === 5, `practice: 6 gates, 5 right on the first try (${p.firsts}/${p.n})`);
    await shot(page, "practice-results");
    noErrors("practice");

    // the race
    await page.click('[data-action="race"]');
    await wait(500);
    check(/^[123]$/.test(await page.$eval(".hud-count", (e) => e.textContent).catch(() => "")), "race: a countdown first");
    await page.waitForFunction(() => Game.R.phase !== "countdown", { timeout: 8000 });
    await wait(600);
    await shot(page, "race");
    const r1 = await drive(page, "paris-race", [], 6);
    check(r1.n === 8 && r1.firsts === 8 && r1.place === 1, `race: all 8 right first time wins (${r1.firsts}/8, place ${r1.place})`);
    check((await page.$$eval(".podium li", (l) => l.length)) === 4, "results: a podium");
    await shot(page, "race-results");
    check(await page.evaluate(() => Kit.trophy("paris") === 1), "results: the trophy is kept");
    noErrors("race");

    // every other track: learn (straight through), practice, race with one wrong gate
    const types = new Set([...p.types, ...r1.types]);
    const nTracks = await page.evaluate(() => TRACKS.length);
    for (let i = 1; i < nTracks; i++) {
      const id = await page.evaluate((i) => TRACKS[i].id, i);
      await page.evaluate((i) => Game.show("hub", i), i);
      const learnStep = await page.$('[data-action="learn"]');
      if (learnStep) {
        await page.click('[data-action="learn"]');
        const n = await page.evaluate((i) => TRACKS[i].rules.length, i);
        for (let k = 0; k < n; k++) { if (k === 0 && i === 2 && SHOTS) await shot(page, `${id}-learn`); await page.click('[data-action="learn-move"][data-v="1"]'); }
      }
      await page.click('[data-action="practice"]');
      const pr = await drive(page, `${id}-practice`, [], 8);
      pr.types.forEach((t) => types.add(t));
      await page.click('[data-action="race"]');
      const r = await drive(page, `${id}-race`, [3], 8);
      r.types.forEach((t) => types.add(t));
      check(r.n === 8 && r.firsts === 7, `${id}: 8 gates, 7 right first time (${r.firsts}/8, place ${r.place})`);
      const own = await page.evaluate((i) => { const t = TRACKS[i]; return Game.R.gates.filter((g) => !t.rules.length || t.rules.includes(g.q.rule.id)).length; }, i);
      check(own >= 6, `${id}: most gates ask this track's rules (${own} of 8)`);
      if (r.place > 3) await page.evaluate((id) => { const t = JSON.parse(localStorage.getItem("jiv-trophies") || "{}"); t[id] = 3; localStorage.setItem("jiv-trophies", JSON.stringify(t)); }, id);
      noErrors(id);
    }
    check(["hear", "read", "said", "stress"].every((t) => types.has(t)), `every kind of gate comes up (${[...types].join(", ")})`);

    // the sound chart, the rule sheet, the garage
    await page.evaluate(() => Game.show("sounds"));
    const cards = await page.$$eval(".scard", (c) => c.length);
    check(cards === (await page.evaluate(() => Object.values(SOUNDS).filter((s) => !s.trap).length)), `sound chart: every French sound (${cards})`);
    await shot(page, "sounds");
    await page.evaluate(() => Game.show("sheet"));
    check((await page.$$eval(".sheet-rule", (r) => r.length)) === (await page.evaluate(() => RULES.length)), "rule sheet: every rule");
    check((await page.$$eval(".dots i.good", (d) => d.length)) > 40, "rule sheet: shows the gates got right");
    await shot(page, "sheet");
    await page.evaluate(() => Game.show("garage"));
    const drivers = await page.$$eval('[data-action="driver"]', (b) => b.map((x) => x.dataset.v));
    await page.click(`[data-action="driver"][data-v="${drivers[drivers.length - 1]}"]`);
    check((await page.evaluate(() => Kit.kart().driver)) === drivers[drivers.length - 1], `garage: a driver unlocked with coins is kept (${drivers.length} open)`);
    await shot(page, "garage");
    noErrors("menus");

    // pause and quit
    await page.evaluate(() => Game.show("hub", 0));
    await page.click('[data-action="race"]');
    await page.click('[data-action="pause"]');
    check(await page.evaluate(() => Game.R.paused), "pause: the race stops");
    await page.click('[data-action="quit"]');
    check((await screenIs(page)) === "title", "pause: quit goes back to the menu");

    // offline
    await page.goto(BASE, { waitUntil: "networkidle0" });
    const cached = await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      const keys = await caches.keys();
      const cache = await caches.open(keys.find((k) => k.startsWith("jiv-")));
      return (await cache.keys()).map((r) => new URL(r.url).pathname);
    });
    const nAudio = await page.evaluate(() => Object.keys(window.AUDIO).length);
    check(["/", "/game/game.js", "/game/road.js", "/game/rules.js"].every((x) => cached.includes(x)), "offline: the game is saved");
    check(cached.filter((x) => x.endsWith(".mp3")).length >= nAudio * 0.95, `offline: the voice is saved (${cached.filter((x) => x.endsWith(".mp3")).length} of ${nAudio})`);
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
