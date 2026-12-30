// オフラインでも単語帳を使えるようにする
// ネットにつながれば最新を取りに行き、つながらなければ保存しておいたものを出す
// 英語の単語帳と保存場所が同じなので、名前に "korean-" を付けて混ざらないようにする
const APP_CACHE = "korean-app-v1";
const APP_URL = new URL("./", self.registration.scope).href;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(APP_CACHE).then(cache => cache.add(APP_URL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(APP_CACHE).then(cache => cache.put(APP_URL, copy));
        }
        return res;
      })
      .catch(() => caches.open(APP_CACHE).then(cache => cache.match(APP_URL)))
  );
});
