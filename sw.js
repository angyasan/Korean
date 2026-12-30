// オフラインでも単語帳を使えるようにする
// - アプリ本体：ネットにつながれば最新を取りに行き、つながらなければ保存しておいたものを出す
// - 音声（audio/）：保存してあればそれを使い、なければダウンロードして保存する
// 英語の単語帳と保存場所が同じなので、名前に "korean-" を付けて混ざらないようにする
const APP_CACHE = "korean-app-v1";
const AUDIO_CACHE = "korean-audio-v1"; // 声を変えて作り直したら、番号を上げる
const APP_URL = new URL("./", self.registration.scope).href;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(APP_CACHE).then(cache => cache.add(APP_URL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  // 古い番号の音声だけ消す（"korean-" が付かないものは英語の単語帳のものなので触らない）
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(n => n.startsWith("korean-audio-") && n !== AUDIO_CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

async function audioResponse(req) {
  const cache = await caches.open(AUDIO_CACHE);
  let res = await cache.match(req.url);
  if (!res) {
    res = await fetch(req.url);
    if (res.status !== 200) return res;
    await cache.put(req.url, res.clone()).catch(() => {}); // 保存できなくても、音は鳴らす
  }
  // iPhone は音声を「何バイト目から何バイト目まで」と分けて頼んでくるので、その部分だけを返す
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!range) return res;
  const body = await res.arrayBuffer();
  const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : Infinity, body.byteLength - 1);
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${body.byteLength}` } });
  return new Response(body.slice(start, end + 1), {
    status: 206,
    headers: { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${body.byteLength}`, "Content-Length": String(end - start + 1) }
  });
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (req.url.startsWith(APP_URL + "audio/")) { event.respondWith(audioResponse(req)); return; }
  if (req.mode !== "navigate") return;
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
