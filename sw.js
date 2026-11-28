// Offline copy of the whole site, voice included, for the train or a plane.
// Network first (so a deploy shows up at once), the saved copy when the network is slow or gone.
// The Dockerfile stamps VERSION on every build, so each deploy installs a fresh copy and drops the old one.
// tests/static.test.mjs checks that FILES lists every file of the site; the mp3s come from audio/index.js.
const VERSION = "__VERSION__";
const CACHE = `jiv-${VERSION}`;
const TIMEOUT = 3500;

self.window = self;
try { importScripts("/audio/index.js"); } catch (e) {}
const AUDIO_FILES = Object.values(self.AUDIO || {}).map((f) => `/audio/${f}.mp3`);

const FILES = [
  "/",
  "/manifest.webmanifest",
  "/game/kit.js",
  "/game/rules.js",
  "/game/road.js",
  "/game/game.js",
  "/game/game.css",
  "/game/icon.svg",
  "/audio/index.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES).then(() => Promise.all(AUDIO_FILES.map((u) => c.add(u).catch(() => {})))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("jiv-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(fresh(e.request));
});

async function fresh(request) {
  const cache = await caches.open(CACHE);
  const saved = () => cache.match(request, { ignoreSearch: true });
  // the voice never changes for a given file name: the saved copy first
  if (new URL(request.url).pathname.startsWith("/audio/") && request.url.endsWith(".mp3")) {
    const copy = await saved();
    if (copy) return copy;
  }
  const network = fetch(request).then((res) => {
    if (res.ok && res.status === 200) cache.put(stripped(request), res.clone());
    return res;
  });
  network.catch(() => {}); // offline with a saved copy: not an error
  try {
    return await Promise.race([network, new Promise((_, no) => setTimeout(no, TIMEOUT))]);
  } catch (err) {
    const copy = await saved();
    if (copy) return copy;
    return network; // nothing saved: wait for the network after all
  }
}

// scripts and styles carry ?v=<build>: keep one copy per file
function stripped(request) {
  const url = new URL(request.url);
  url.search = "";
  return url.toString();
}
