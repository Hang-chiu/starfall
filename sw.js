// 每次改動正式素材或遊戲腳本時遞增版號。完整快取完成後才安裝，不中斷現有遊戲。
const SCOPE = self.registration.scope;
const PREFIX = "starfall-mobile-" + encodeURIComponent(new URL(SCOPE).pathname) + "-";
const CACHE = PREFIX + "v49-092e79982f2b068b268c779f";
const FILES = [
  "index.html", "content-data.js", "game.js", "app-shell.js", "toon-score.js", "manifest.webmanifest",
  "art/comic/cover.webp", "art/comic/orbit.webp", "art/comic/ice.webp",
  "art/comic/desert.webp", "art/comic/lava.webp", "art/comic/storm.webp", "art/comic/core.webp",
  "art/sprites/toon-player.png", "art/sprites/toon-enemy.png", "art/comic/boss-fleet.webp",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
  "icons/icon-180.png", "icons/favicon-32.png",
];
const URLS = new Set(FILES.map(file => new URL(file, SCOPE).href));
const ENTRY = new URL("index.html", SCOPE).href;
const NETWORK_FIRST_URLS = new Set(
  ["index.html", "content-data.js", "game.js", "app-shell.js", "toon-score.js", "manifest.webmanifest"]
    .map(file => new URL(file, SCOPE).href)
);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...URLS].map(url => new Request(url, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== CACHE && key.startsWith(PREFIX)) await caches.delete(key);
      // 只處理本 scope 的上一代遊戲快取；保留同一網域的其他應用程式資料。
      if (key === "starfall-v31-comic") {
        const legacy = await caches.open(key);
        const owned = (await legacy.keys()).every(r => r.url.startsWith(SCOPE));
        if (owned && await legacy.match(ENTRY)) await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type !== "starfall:offline-status" || !event.ports[0]) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const stored = new Set((await cache.keys()).map(req => req.url));
    event.ports[0].postMessage({offline: [...URLS].every(url => stored.has(url))});
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // 只攔截遊戲入口與明列的遊戲資源。/phone-connect、其他應用程式與無效資源照常走網路。
  const path = url.origin + url.pathname;
  const key = request.mode === "navigate" && (path === SCOPE || path === ENTRY)
    ? ENTRY : URLS.has(url.href) ? url.href : null;
  if (!key) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (key === ENTRY || NETWORK_FIRST_URLS.has(key)) {
      try {
        const res = await fetch(key, { cache: "no-store" });
        if (res && res.ok) {
          cache.put(key, res.clone());
          return res;
        }
      } catch (_) {}
      return (await cache.match(key)) || fetch(request);
    }
    return (await cache.match(key)) || fetch(request);
  })());
});
