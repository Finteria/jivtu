// Real-browser checks in headless Chrome (inside the zenika/alpine-chrome:with-puppeteer image) on a phone screen.
// Plays race 1 the way Jiv would (start, new-rule cards, a mistake, the results, the garage), then every other race,
// then offline. env: BASE_URL (e.g. http://jiv-apps-test/), SHOTS (dir for screenshots). Run through scripts/test.sh.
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
    for (const el of document.querySelectorAll("#panel *, #hud *")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !el.offsetParent || getComputedStyle(el).overflowX !== "visible") continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      if (el.scrollWidth > el.clientWidth + 1 || r.right > innerWidth + 1 || r.left < -1) out.push(`<${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 30)}"`);
    }
    return out;
  });
async function shot(page, name) {
  await wait(350);
  const bad = await overflowing(page);
  check(bad.length === 0, `${name}: no text runs past the screen${bad.length ? " — " + bad.join(", ") : ""}`);
  check(!broken(await page.evaluate(() => document.body.innerText)), `${name}: reads right`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

// Drive a race to the end: say "got it" to new rules, answer right, except the gates in `wrong` (wrong once first)
async function drive(page, name, wrong = [], speed = 6, shots = false) {
  await page.evaluate((s) => { Game.debug.timeScale = s; }, speed);
  const t0 = Date.now(), types = new Set(), intros = [];
  while (Date.now() - t0 < 120000) {
    const st = await page.evaluate(() => ({
      done: !!document.querySelector('[data-action="again"]'),
      intro: document.querySelector(".intro h3")?.textContent || null,
      next: Game.R && Game.R.next, q: Game.Q && { type: Game.Q.q.type, solved: Game.Q.solved, wrong: Game.Q.wrong.size },
    }));
    if (st.done) break;
    if (st.intro) {
      intros.push(st.intro);
      if (shots && intros.length === 1) await shot(page, `${name}-new-rule`);
      await page.click('[data-action="intro-ok"]');
    } else if (st.q && !st.q.solved) {
      types.add(st.q.type);
      if (wrong.includes(st.next) && st.q.wrong === 0) {
        await page.evaluate(() => Game.answer(false));
        if (shots) await shot(page, `${name}-wrong`);
      } else await page.evaluate(() => Game.answer(true));
    }
    await wait(60);
  }
  const done = !!(await page.$('[data-action="again"]'));
  check(done, `${name}: the race ends on the results`);
  return { types: [...types], intros, ...(await page.evaluate(() => ({ place: Game.R.place, firsts: Game.R.firsts, n: Game.R.gates.length, coins: Game.R.coins }))) };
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
    // it opens on the game: the road and a Start button, nothing else
    await page.goto(BASE, { waitUntil: "networkidle0" });
    check((await page.title()) === "Grand Prix des Sons", "page title");
    const unversioned = await page.$$eval("script[src], link[rel=stylesheet]", (els) => els.map((e) => e.getAttribute("src") || e.getAttribute("href")).filter((u) => !u.includes("?v=")));
    check(unversioned.length === 0, `scripts and styles are versioned${unversioned.length ? " — " + unversioned.join(", ") : ""}`);
    const buttons = await page.$$eval("#panel button", (b) => b.map((x) => x.dataset.action));
    check(buttons.join() === "start,garage", `opens on the race: Start, and the garage (${buttons.join(", ")})`);
    check(/waits for you/.test(await page.$eval("#panel", (e) => e.innerText)), "a first-timer gets one line on how it works");
    const roadH = await page.$eval("#road", (c) => c.getBoundingClientRect().height);
    check(roadH > 150 && roadH < 740 * 0.5, `the road takes the top of the screen (${Math.round(roadH)}px)`);
    await shot(page, "start");

    // race 1: the countdown, then the first new rule
    await page.click('[data-action="start"]');
    await wait(500);
    check(/^[123]$/.test(await page.$eval(".hud-count", (e) => e.textContent).catch(() => "")), "race: a countdown first");
    await page.waitForSelector(".intro", { timeout: 8000 });
    const first = await page.$eval(".intro h3", (e) => e.textContent);
    check(!!(await page.$(".intro .scard, .intro .rcard-text")), `new rule: its card shows (${first})`);
    check((await page.$$eval(".intro .word", (w) => w.length)) >= 2, "new rule: with words to tap");
    voice.length = 0;
    await page.click(".intro .word");
    await wait(400);
    check(voice.length >= 1, "new rule: tapping a word plays it");
    await shot(page, "new-rule");
    await page.click('[data-action="intro-ok"]');

    // the kart waits at the gate until you answer
    await page.waitForFunction(() => Game.R.phase === "wait", { timeout: 15000 });
    const d1 = await page.evaluate(() => Game.R.dist);
    await wait(1500);
    check((await page.evaluate(() => Game.R.dist)) === d1, "the kart waits at the gate");
    check(/waits/.test(await page.$eval("#hud", (e) => e.innerText)), "and says so");
    await page.click('[data-action="hint"]');
    check(!!(await page.$(".fb.hint .rcard")), "💡 shows the rule");
    await shot(page, "gate");
    await page.evaluate(() => Game.answer(false));
    check(!!(await page.$(".fb.bad .rcard")), "a wrong answer shows the rule");
    check(await page.evaluate(() => Game.R.gates[0].wrong.length === 1), "and the kart takes that lane, crossed out");
    await shot(page, "wrong");
    await page.evaluate(() => Game.answer(true));
    check(!!(await page.$(".fb.good")), "the right answer says so");

    const r1 = await drive(page, "paris", [], 6, true);
    const order = await page.evaluate(() => RULES.map((r) => r.title));
    const idx = [first, ...r1.intros].map((t) => order.indexOf(t));
    check(idx.every((x, i) => i === 0 || x > idx[i - 1]), `new rules come in the sheet's order (${[first, ...r1.intros].join(" → ")})`);
    check(r1.n === 8 && r1.firsts === 7, `race 1: 8 gates, 7 right first time (hinted one doesn't count) (${r1.firsts})`);
    check((await page.$$eval(".recap li", (l) => l.length)) === 1, "results: the mistake to remember");
    await shot(page, "results");
    const coins = await page.evaluate(() => Kit.coins());
    check(coins === r1.coins && coins > 0, `results: coins kept (${coins})`);
    noErrors("race 1");

    // the garage, and back
    await page.click('[data-action="garage"]');
    const drivers = await page.$$eval('[data-action="driver"]', (b) => b.map((x) => x.dataset.v));
    await page.click(`[data-action="driver"][data-v="${drivers[drivers.length - 1]}"]`);
    check((await page.evaluate(() => Kit.kart().driver)) === drivers[drivers.length - 1], `garage: a driver unlocked by coins is kept (${drivers.length} open)`);
    await shot(page, "garage");
    await page.click('[data-action="back"]');
    check(!!(await page.$('[data-action="again"]')), "garage: back to the results");

    // the next race opens with a podium; a reload starts there
    const podium = r1.place <= 3;
    check(podium === !!(await page.$('[data-action="next"]')), `next race button only after a podium (place ${r1.place})`);

    // every other race, one wrong gate each
    const types = new Set(r1.types), intros = new Set([first, ...r1.intros]);
    const nTracks = await page.evaluate(() => TRACKS.length);
    for (let i = 1; i < nTracks; i++) {
      await page.evaluate((i) => localStorage.setItem("jiv-track", String(i)), i);
      await page.goto(BASE, { waitUntil: "networkidle0" });
      const id = await page.evaluate(() => TRACKS[Game.track].id);
      check((await page.evaluate(() => Game.track)) === i, `${id}: the game opens on race ${i + 1}`);
      await page.click('[data-action="start"]');
      const r = await drive(page, id, [3], 8, i === 2);
      r.types.forEach((t) => types.add(t));
      r.intros.forEach((t) => intros.add(t));
      check(r.n === 8 && r.firsts === 7, `${id}: 8 gates, 7 right first time (place ${r.place})`);
      const own = await page.evaluate((i) => { const t = TRACKS[i]; return Game.R.gates.filter((g) => !t.rules.length || t.rules.includes(g.q.rule.id)).length; }, i);
      check(own >= 6, `${id}: most gates ask this race's rules (${own} of 8)`);
      noErrors(id);
    }
    check(["hear", "read", "said", "stress"].every((t) => types.has(t)), `every kind of gate comes up (${[...types].join(", ")})`);
    check(intros.size >= 20, `new-rule cards met along the way (${intros.size})`);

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
    check((await page.title()) === "Grand Prix des Sons" && !!(await page.$('[data-action="start"]')), "offline: the game opens without a network");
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
