// Real-browser checks in headless Chrome (runs inside the zenika/alpine-chrome:with-puppeteer image) on a 320px phone.
// env: BASE_URL (e.g. http://jiv-apps-test/), SHOTS (optional dir for screenshots). Run through scripts/test.sh.
const puppeteer = require("puppeteer");

const BASE = (process.env.BASE_URL || "http://localhost/").replace(/\/?$/, "/");
const APP = BASE + "apps/sons/";
const SHOTS = process.env.SHOTS;
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${msg}`);
  if (!ok) failures.push(msg);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const appText = (page) => page.$eval("#app", (e) => e.innerText);
const broken = (s) => /undefined|NaN|\[object|null\b/.test(s);
const S = (page) => page.evaluate(() => JSON.parse(JSON.stringify({ ...Race.S, queue: (Race.S.queue || []).length, q: Race.S.q && { type: Race.S.q.type, key: Race.S.q.key }, taps: undefined })));

// Answer the current question, right or wrong on purpose (tap game: tap the silent letters, or check with none)
async function answer(page, right) {
  const how = await page.evaluate((right) => {
    const q = Race.S.q;
    if (q.type === "tap") return { tap: right ? q.answer : [] };
    const good = q.options.indexOf(q.answer);
    return { pick: right ? good : (good + 1) % q.options.length };
  }, right);
  if (how.tap) {
    for (const i of how.tap) await page.click(`[data-action="tile"][data-i="${i}"]`);
    await page.click("#check");
  } else await page.click(`[data-action="pick"][data-i="${how.pick}"]`);
}

async function startRace(page) {
  await page.click('[data-action="start"]');
  await page.waitForFunction(() => !document.getElementById("countdown"), { timeout: 6000 });
}

// A race: 12 questions, the 3rd and 8th wrong. Checks the explanation, the karts, the podium and the coins.
async function race(page, id) {
  const coins0 = await page.evaluate(() => Kit.coins());
  await startRace(page);
  let n = 0, bad = [], types = new Set();
  while (await page.$('[data-action="pick"]:not([disabled]), #check')) {
    const s = await S(page);
    types.add(s.q.type);
    const text = await appText(page);
    if (broken(text)) bad.push(text.replace(/\s+/g, " ").slice(0, 100));
    if (n === 0) await page.shot(`${id}-question`);
    await answer(page, n !== 2 && n !== 7);
    const why = await page.$eval("#why", (e) => e.innerText).catch(() => "");
    if (!why || broken(why) || why.length < 15) bad.push(`explanation: ${why.slice(0, 80)}`);
    if (n === 2) { await page.shot(`${id}-wrong`); check(!!(await page.$(".runner .kart.spin")), `${id}: a wrong answer spins the kart`); }
    if (n === 6) { await page.shot(`${id}-boost`); check(!!(await page.$(".runner .kart.boosting")), `${id}: three right in a row is a boost`); }
    await page.click("#next");
    n++;
    if (n > 20) break;
  }
  check(bad.length === 0, `${id}: every question and explanation reads right${bad.length ? " — " + bad.join(" | ") : ""}`);
  check(n === 12, `${id}: a race is 12 questions (${n})`);
  const s = await S(page);
  check(s.right === 10, `${id}: 10 right answers counted (${s.right})`);
  check(s.me > s.rivals[0].p, `${id}: 10 / 12 beats Escargot`);
  const podium = await page.$$eval(".podium li", (l) => l.length);
  check(podium === 4, `${id}: four karts on the podium (${podium})`);
  const recap = await page.$$eval(".recap li", (l) => l.length);
  check(recap === 2, `${id}: the two mistakes are listed (${recap})`);
  const coins = await page.evaluate(() => Kit.coins());
  check(coins - coins0 === 10 + [0, 5, 3, 2, 0][s.place], `${id}: coins for answers and the place (${coins - coins0}, place ${s.place})`);
  check((await page.evaluate((id) => Kit.trophy(id), id)) === (s.place <= 3 ? s.place : 0), `${id}: the trophy is saved`);
  check(!!(await page.$('a[href="../pit-stop/"]')), `${id}: offers the pit stop`);
  check(!broken(await appText(page)), `${id}: end screen reads right`);
  await page.shot(`${id}-done`);
  return [...types];
}

// Text wider than its box or the screen
const overflowing = (page) =>
  page.evaluate(() => {
    const out = [];
    for (const el of document.body.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !el.offsetParent || getComputedStyle(el).overflowX !== "visible") continue;
      if (el.closest(".track, .road")) continue; // the karts drive inside a clipped track
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own) continue;
      if (el.scrollWidth > el.clientWidth + 1 || r.right > innerWidth + 1 || r.left < -1) out.push(`<${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 30)}"`);
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push("the page scrolls sideways");
    return out;
  });

async function shot(page, name) {
  await wait(250);
  const bad = await overflowing(page);
  check(bad.length === 0, `${name}: no text runs past the screen${bad.length ? " — " + bad.join(", ") : ""}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

(async () => {
  const origin = new URL(BASE).origin;
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required", `--unsafely-treat-insecure-origin-as-secure=${origin}`],
  });
  const page = await browser.newPage();
  page.shot = (name) => shot(page, name);
  await page.setViewport({ width: 320, height: 720, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  const errors = [], voice = [];
  page.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/play\(\)|NotAllowed|NotSupported|no supported source/i.test(m.text()) && errors.push(`console: ${m.text()}`));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`);
    if (/\/audio\/.+\.mp3/.test(r.url()) && r.status() < 400) voice.push(r.url());
  });
  const noErrors = (where) => {
    check(errors.length === 0, `${where}: no errors${errors.length ? " — " + errors.join("; ") : ""}`);
    errors.length = 0;
  };

  try {
    console.log(`Testing ${BASE}`);
    // the store
    await page.goto(BASE, { waitUntil: "networkidle0" });
    check((await page.title()) === "Jiv's Apps", "store: title");
    const unversioned = await page.$$eval("script[src], link[rel=stylesheet]", (els) => els.map((e) => e.getAttribute("src") || e.getAttribute("href")).filter((u) => !u.includes("?v=")));
    check(unversioned.length === 0, `store: scripts and styles are versioned${unversioned.length ? " — " + unversioned.join(", ") : ""}`);
    check(/Salut Jiv/.test(await page.$eval("#stats", (e) => e.innerText)), "store: greets Jiv");
    await shot(page, "store");
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("a.featured")]);
    check(page.url() === APP, "store: the featured app opens");
    noErrors("store");

    // the app home
    const tracks = await page.evaluate(() => TRACKS.map((t) => t.id));
    const extras = await page.evaluate(() => EXTRAS.map((t) => t.id));
    const listed = await page.$$eval("a.game", (as) => as.map((a) => a.dataset.id));
    check(listed.join() === [...tracks, ...extras].join(), `app: lists ${tracks.length} tracks and ${extras.length} extras in order`);
    check((await page.$$eval(".section", (s) => s.length)) === 5, "app: four cups and the pit lane");
    await shot(page, "app-home");
    noErrors("app");

    // the pit stop with nothing to fix
    await page.goto(APP + "pit-stop/", { waitUntil: "networkidle0" });
    check(/Nothing to fix/.test(await appText(page)), "pit stop: nothing to fix on a fresh phone");

    // every track: the learn screen, a word to hear, a race
    const seenTypes = new Set();
    for (const id of tracks) {
      await page.goto(APP, { waitUntil: "networkidle0" });
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click(`a.game[data-id="${id}"]`)]);
      check(page.url() === `${APP}${id}/`, `${id}: opens from the app`);
      const title = await page.evaluate((id) => Jiv.decks[id].title, id);
      check((await page.title()) === title, `${id}: page title`);
      const learn = await page.$$eval(".learn", (l) => l.length);
      check(learn >= 1, `${id}: ${learn} sounds to learn first`);
      voice.length = 0;
      await page.click('.learn [data-action="say"]');
      await wait(400);
      check(new Set(voice).size === 1, `${id}: tapping a word plays its recording`);
      await shot(page, `${id}-start`);
      (await race(page, id)).forEach((t) => seenTypes.add(t));
      noErrors(id);
    }
    check(["listen", "sound", "same", "heard", "tap"].every((t) => seenTypes.has(t)), `races ask every kind of question (${[...seenTypes].join(", ")})`);

    // a listen question plays its word by itself, and 🔊 plays it again
    await page.goto(APP + "ou-u/", { waitUntil: "networkidle0" });
    await page.evaluate(() => { Jiv.decks["ou-u"].items = Jiv.decks["ou-u"].items.filter((it) => it.t === "listen"); });
    voice.length = 0;
    await startRace(page);
    await wait(500);
    check(voice.length >= 1, `listen: the word plays by itself after GO (${voice.length})`);
    const first = voice.length;
    await page.click('[data-action="replay"]');
    await wait(400);
    check(voice.length > first, "listen: 🔊 plays it again");

    // keyboard: a number answers, Enter goes on
    await page.keyboard.press("1");
    check(!!(await page.$("#why")), "keyboard: a number key answers");
    await page.keyboard.press("Enter");
    check((await S(page)).picked === null, "keyboard: Enter goes to the next question");
    noErrors("listen");

    // the pit stop: the mistakes made above are all there, and get fixed when right twice
    await page.goto(APP, { waitUntil: "networkidle0" });
    const toFix = await page.evaluate(() => Kit.toReview().length);
    check(toFix >= tracks.length * 2, `pit stop: the mistakes from every track are kept (${toFix})`);
    check(/to fix/.test(await page.$eval("#stats", (e) => e.innerText)), "app: shows how many to fix");
    await page.shot("app-progress");
    await page.goto(APP + "pit-stop/", { waitUntil: "networkidle0" });
    await page.click('[data-action="start"]');
    const asked = (await S(page)).queue;
    check(asked === Math.min(15, toFix), `pit stop: asks up to 15 of them (${asked})`);
    await page.shot("pit-stop-question");
    for (let lap = 0; lap < 2; lap++) {
      if (lap) await page.click('[data-action="start"]');
      while (await page.$('[data-action="pick"]:not([disabled]), #check')) { await answer(page, true); await page.click("#next"); }
    }
    const leftNow = await page.evaluate(() => Kit.toReview().length);
    check(leftNow < toFix, `pit stop: right twice in a row fixes a mistake (${toFix} → ${leftNow})`);
    await page.shot("pit-stop-done");
    noErrors("pit stop");

    // road trip
    await page.goto(APP + "road-trip/", { waitUntil: "networkidle0" });
    voice.length = 0;
    await page.click(".tword");
    await wait(400);
    check(new Set(voice).size === 1, "road trip: tapping a word plays it");
    await page.click('.trip-actions [data-action="say"]');
    await wait(400);
    check(new Set(voice).size === 2, "road trip: ▶ plays the sentence");
    await page.click('[data-action="english"]');
    check(await page.$eval("#en", (e) => !e.classList.contains("hidden")), "road trip: the English shows");
    await page.shot("road-trip");
    await page.click('[data-action="trip"][data-v="1"]');
    check((await page.evaluate(() => Kit.load("trip", 0))) === 1, "road trip: next stop is remembered");
    const total = await page.evaluate(() => ROAD_TRIP.length);
    for (let i = 1; i < total; i++) {
      const t = await page.$eval("#sentence", (e) => e.innerText);
      if (broken(t)) check(false, `road trip: stop ${i + 1} reads right (${t})`);
      await page.click('.trip-nav [data-action="trip"]:last-child');
    }
    check(/Last stop/.test(await appText(page)), "road trip: reaches the last stop");
    await page.shot("road-trip-end");
    noErrors("road trip");

    // guide
    await page.goto(APP + "guide/", { waitUntil: "networkidle0" });
    const sections = await page.$$eval("details", (d) => d.length);
    check(sections === tracks.length, `guide: one section per track (${sections})`);
    await page.$$eval("details", (d) => d.forEach((x) => (x.open = true)));
    await page.shot("guide");
    noErrors("guide");

    // garage: coins from the races above unlock drivers
    await page.goto(APP + "garage/", { waitUntil: "networkidle0" });
    const coins = await page.evaluate(() => Kit.coins());
    const open = await page.$$eval('[data-action="driver"]', (b) => b.map((x) => x.dataset.v));
    const need = await page.evaluate(() => Kit.DRIVERS.filter(([, n]) => n <= Kit.coins()).length);
    check(open.length === need, `garage: ${open.length} drivers open with ${coins} coins`);
    await page.click(`[data-action="driver"][data-v="${open[open.length - 1]}"]`);
    check((await page.evaluate(() => Kit.kart().driver)) === open[open.length - 1], "garage: picking a driver keeps it");
    await page.shot("garage");
    noErrors("garage");

    // offline: the service worker has saved every page and the voice
    await page.goto(BASE, { waitUntil: "networkidle0" });
    const cached = await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      const keys = await caches.keys();
      const cache = await caches.open(keys.find((k) => k.startsWith("jiv-")));
      return (await cache.keys()).map((r) => new URL(r.url).pathname);
    });
    const audioCount = await page.evaluate(() => fetch("/audio/index.js").then((r) => r.text()).then((t) => (t.match(/\.?"[^"]+":/g) || []).length));
    const missing = [...tracks, ...extras].map((t) => `/apps/sons/${t}/`).concat(["/", "/apps/sons/", "/shared/race.js"]).filter((p) => !cached.includes(p));
    check(missing.length === 0, `offline: every page is saved${missing.length ? " — missing " + missing.join(", ") : ""}`);
    const mp3s = cached.filter((p) => p.endsWith(".mp3")).length;
    check(mp3s >= audioCount * 0.95, `offline: the voice is saved (${mp3s} of ${audioCount} clips)`);
    await page.setOfflineMode(true);
    await page.goto(APP + "liaison/", { waitUntil: "load" });
    check((await page.title()) === "Liaison: letters wake up" && !!(await page.$('[data-action="start"]')), "offline: a track opens without a network");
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
