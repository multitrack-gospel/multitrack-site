// Rede primeiro: o app instalado sempre mostra a versão nova; a cópia guardada só é usada sem internet.
// Só guarda os arquivos do próprio site (nada de login, lista de artistas ou downloads, que são de outros endereços).
const CACHE = "multitracks-v2";
const BASE = ["./", "assets/style.css?v=5", "assets/install.js?v=5", "assets/common.js?v=5", "assets/app.js?v=5", "assets/logo.jpg?v=2"];

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)));
});
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const r = e.request;
  const url = new URL(r.url);
  if (r.method !== "GET" || url.origin !== location.origin || url.pathname.endsWith("/admin.html")) return;
  e.respondWith(fetch(r).then(resp => {
    if (resp.ok) { const copy = resp.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
    return resp;
  }).catch(async () => (await caches.match(r, { ignoreSearch: r.mode === "navigate" })) || (r.mode === "navigate" ? caches.match("./") : Response.error())));
});
