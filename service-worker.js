const VERSION = "hub-ifba-v1.0.6-b0f52f65";
const STATIC_CACHE = `${VERSION}-static`;
const METADATA_CACHE = `${VERSION}-metadata`;
const IMAGE_CACHE = `${VERSION}-images`;
const DOCUMENT_CACHE = `${VERSION}-documents`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const KNOWN_CACHES = [STATIC_CACHE, METADATA_CACHE, IMAGE_CACHE, DOCUMENT_CACHE, RUNTIME_CACHE];

const CORE = [
  "./",
  "./index.html",
  "./offline.html",
  "./document-viewer.html",
  "assets/build/hub-tokens.57391459b317.css",
  "assets/build/hub-ui.2576aea6f9a0.css",
  "assets/build/styles.f1295ce11f4a.css",
  "assets/build/data.2e5b8613fbb8.js",
  "assets/build/app.69879ab494cf.js",
  "assets/build/storage.95c146ad6539.js",
  "assets/build/design-system.388fd0426bb9.js",
  "assets/build/where-data.a73613f02048.js",
  "assets/build/home-tools.64d97779bf50.js",
  "assets/build/home-preview-modal.64cf6dbeee84.js",
  "assets/build/home-directory.ad3505d02a8a.js",
  "assets/build/search-engine.ff9bb27945e5.js",
  "assets/build/search-worker.90e44ba025b1.js",
  "assets/build/enhancements.64b0079e5546.js",
  "assets/build/experience.7d359e3209c2.js",
  "./js/meu-bsi.js",
  "./js/academic-rules.js",
  "./js/qr-mini.js",
  "./assets/pixel-mode.css",
  "./assets/pixel-mode-fx.js",
  "./assets/vendor/pdfjs/pdf.min.js",
  "./assets/vendor/pdfjs/pdf.worker.min.js",
  "./assets/logo-pixel.png",
  "./assets/logo-pixel-64.png",
  "./assets/apple-touch-icon.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./favicon.svg",
  "./favicon.ico",
  "./manifest.webmanifest",
  "./documents/manifest-summary.json",
  "./js/offline-runner.js",
  "./js/report-modal.js",
  "./apps/catalog.json",
  "./apps/assistente/",
  "./apps/assistente/index.html?v=2.0.51",
  "./apps/assistente/config.js?v=2.0.51",
  "./apps/assistente/assistant-core.js",
  "./apps/assistente/app.css?v=2.0.51",
  "./apps/assistente/app.js?v=2.0.51",
  "./apps/assistente/offline-data.json?v=2.0.51",
  "./apps/assistente/offline-academic.json?v=2.0.51",
  "./apps/assistente/assets/calendario-academico-2027.png?v=2.0.51",
  "./apps/tccs/",
  "./apps/tccs/index.html?v=2.0.51",
  "./apps/tccs/app.css?v=2.0.51",
  "./apps/tccs/app.js?v=2.0.51",
  "./sidebar/sidebar.css",
  "./sidebar/sidebar.js",
  "./sidebar/hub-url-resolver.js",
  "./sidebar/hub-user-state.js",
  "./sidebar/hub-search.js",
  "./sidebar/hub-network.js",
  "./sidebar/hub-academic-search.json",
  "./sidebar/hub-registry.json",
  "./sidebar/apps-registry.json",
  "assets/build/document-viewer.29e261357e7e.css",
  "./apps/calendario/",
  "./apps/calendario/index.html",
  "apps/build/calendario-app.60f1e2028832.css",
  "apps/build/calendar-data.8f90397a73e9.js",
  "./apps/calendario/data/source-metadata.json",
  "./apps/fluxogramas/",
  "./apps/fluxogramas/index.html",
  "apps/build/fluxogramas-app.4020b3141487.css",
  "apps/build/fluxogramas-data.b3d19d40588d.js",
  "./apps/fluxogramas/data/source-metadata.json",
  "./apps/barema/",
  "./apps/barema/index.html",
  "apps/build/barema-app.a14c41933def.css",
  "apps/build/barema-data.3e08590f218f.js",
  "./apps/barema/data/source-metadata.json",
  "./apps/grade/",
  "./apps/grade/index.html",
  "apps/build/grade-app.23aa78b5a0c7.css",
  "apps/build/planner-core.f9fbeda63dcf.js",
  "apps/build/grade-app.c285429d5ea4.js",
  "./apps/protocolos/",
  "./apps/protocolos/index.html",
  "apps/build/protocolos-app.c8f6cac74225.css",
  "apps/build/protocolos-app.fcf041afeac1.js",
  "./apps/protocolos/generator.js",
  "./apps/doom/",
  "./apps/doom/index.html",
  "apps/build/doom.e0a943095748.css",
  "apps/build/doom.98841ed189c1.js",
  "./apps/doom/vendor/runtime-manifest.json",
  "./apps/doom/coi-serviceworker.js",
];

const REQUIRED_CORE = new Set([
  "./", "./index.html", "./offline.html", "./document-viewer.html",
  "assets/build/hub-tokens.57391459b317.css", "assets/build/hub-ui.2576aea6f9a0.css", "assets/build/styles.f1295ce11f4a.css",
  "assets/build/data.2e5b8613fbb8.js", "assets/build/app.69879ab494cf.js", "assets/build/storage.95c146ad6539.js", "assets/build/design-system.388fd0426bb9.js", "assets/build/where-data.a73613f02048.js",
]);

async function installCoreResources() {
  const cache = await caches.open(STATIC_CACHE);
  const results = await Promise.allSettled(CORE.map(async resource => {
    const request = new Request(new URL(resource, self.registration.scope).href, { cache: "reload" });
    const response = await fetchWithTimeout(request, 15000);
    if (!response.ok) throw new Error(`${resource}: HTTP ${response.status}`);
    await cache.put(request, response);
  }));
  const failures = results
    .map((result, index) => ({ result, resource: CORE[index] }))
    .filter(item => item.result.status === "rejected");
  const critical = failures.filter(item => REQUIRED_CORE.has(item.resource));
  if (critical.length) {
    throw new Error(`Falha ao instalar recursos essenciais: ${critical.map(item => item.resource).join(", ")}`);
  }
  failures.forEach(item => console.warn("Recurso offline opcional indisponível durante a instalação:", item.resource));
}

self.addEventListener("install", event => {
  event.waitUntil(installCoreResources());
});
self.addEventListener("message", event => { if (event.data?.type === "SKIP_WAITING") event.waitUntil(self.skipWaiting()); });
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => /^hub-ifba-v\d/.test(key) && !KNOWN_CACHES.includes(key)).map(key => caches.delete(key)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.enable(); } catch (_) {} }
    await self.clients.claim();
  })());
});

async function trimCache(name, maxEntries) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  await Promise.all(keys.slice(0, keys.length - maxEntries).map(key => cache.delete(key)));
}
async function fetchWithTimeout(request, timeoutMs = 0) {
  if (!timeoutMs || typeof AbortController !== "function") return fetch(request);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const sourceSignal = request.signal;
  const abortFromSource = () => controller.abort();
  if (sourceSignal?.aborted) controller.abort();
  else sourceSignal?.addEventListener?.("abort", abortFromSource, { once: true });
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
    sourceSignal?.removeEventListener?.("abort", abortFromSource);
  }
}

async function put(cacheName, request, response, maxEntries = 0) {
  if (!response || !(response.ok || response.type === "opaque")) return;
  try {
    const cache = await caches.open(cacheName);
    if (maxEntries) await cache.delete(request);
    await cache.put(request, response.clone());
    if (maxEntries) await trimCache(cacheName, maxEntries);
  } catch (error) {
    // Quota/storage failures must never discard a valid network response.
    console.warn("Falha ao atualizar cache:", cacheName, error);
  }
}
async function matchStaticFallback(request) {
  const staticCache = await caches.open(STATIC_CACHE);
  return (await staticCache.match(request)) || (await staticCache.match(request, { ignoreSearch: true }));
}
async function cacheFirst(request, cacheName = STATIC_CACHE, maxEntries = 0, event = null) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    if (maxEntries) {
      const refreshRecency = put(cacheName, request, cached, maxEntries);
      if (event?.waitUntil) event.waitUntil(refreshRecency);
      else refreshRecency.catch(() => {});
    }
    return cached;
  }
  if (cacheName !== STATIC_CACHE) {
    const staticCached = await matchStaticFallback(request);
    if (staticCached) return staticCached;
  }
  try {
    const response = await fetchWithTimeout(request, 15000);
    await put(cacheName, request, response, maxEntries);
    return response;
  } catch (error) {
    if (cacheName === STATIC_CACHE) {
      const relaxed = await cache.match(request, { ignoreSearch: true });
      if (relaxed) return relaxed;
    }
    throw error;
  }
}
async function staleWhileRevalidate(request, cacheName, maxEntries = 0, event = null) {
  const cache = await caches.open(cacheName);
  const exactCached = await cache.match(request);
  const network = fetchWithTimeout(request, 10000).then(async response => {
    await put(cacheName, request, response, maxEntries);
    return response;
  }).catch(() => null);
  if (exactCached) {
    if (event?.waitUntil) event.waitUntil(network.then(() => undefined));
    return exactCached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  const fallback = (await cache.match(request, { ignoreSearch: true }))
    || (cacheName !== STATIC_CACHE ? await matchStaticFallback(request) : null);
  return fallback || Response.error();
}
async function networkFirst(request, cacheName, fallback = null, maxEntries = 0, event = null, timeoutMs = 0) {
  try {
    let preload = null;
    if (event?.preloadResponse) {
      preload = timeoutMs
        ? await Promise.race([event.preloadResponse, new Promise(resolve => setTimeout(() => resolve(null), timeoutMs))])
        : await event.preloadResponse;
    }
    const response = preload || await fetchWithTimeout(request, timeoutMs);
    await put(cacheName, request, response, maxEntries);
    return response;
  } catch (_) {
    const cache = await caches.open(cacheName);
    const staticCache = await caches.open(STATIC_CACHE);
    const cachedMatch = (await cache.match(request))
      || (await staticCache.match(request))
      || (await staticCache.match(request, { ignoreSearch: true }));
    if (cachedMatch) return cachedMatch;
    if (fallback) {
      return (await staticCache.match(fallback))
        || (await staticCache.match(fallback, { ignoreSearch: true }))
        || (await staticCache.match("./offline.html"))
        || Response.error();
    }
    return Response.error();
  }
}

function navigationFallback(url) {
  const scopePath = new URL(self.registration.scope).pathname;
  const rawRelative = url.pathname.startsWith(scopePath) ? url.pathname.slice(scopePath.length) : url.pathname;
  let relative = rawRelative;
  try { relative = decodeURIComponent(rawRelative); } catch (_) {}
  relative = relative.replace(/^\/+|\/+$/g, "");
  if (!relative || relative === "index.html") return "./index.html";
  if (relative === "document-viewer.html") return "./document-viewer.html";
  const app = relative.match(/^apps\/(calendario|fluxogramas|barema|grade|protocolos|doom|assistente|tccs)(?:\/|$)/i)?.[1];
  if (app) return `./apps/${app.toLowerCase()}/index.html`;
  return "./offline.html";
}
function isExecutableAsset(url) { return /\.(?:js|mjs|css|wasm|jsdos|data|worker)(?:$|\?)/i.test(url.pathname + url.search); }
function isImmutableHashedAsset(url) {
  return /\/(?:assets|apps)\/build\/[^/]+\.[0-9a-f]{12}\.(?:js|mjs|css)$/i.test(url.pathname)
    || /\/assets\/vendor\/pdfjs\/pdf(?:\.worker)?\.min\.js$/i.test(url.pathname);
}
function isMetadata(url) { return /(?:manifest|catalog|metadata|index|content-blueprint|VERSION).*\.(?:json|csv|txt)$/i.test(url.pathname) || /\/documents\/manifest\.(?:json|csv)$/i.test(url.pathname); }
function isThumbnail(url) { return /\/assets\/document-thumbnails\//i.test(url.pathname); }

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate") { event.respondWith(networkFirst(request, RUNTIME_CACHE, navigationFallback(url), 24, event, 3500)); return; }

  // Recursos externos (incluindo API do Assistente e fallbacks do js-dos) seguem
  // diretamente para a rede e nunca recebem respostas em cache ou offline.html.
  if (url.origin !== self.location.origin) return;

  if (/\/VERSION$/i.test(url.pathname)) { event.respondWith(networkFirst(new Request(request, { cache: "no-store" }), METADATA_CACHE, null, 2, event, 4000)); return; }
  if (isMetadata(url) || /\/(?:data\/[^/]+|offline-data|offline-academic|hub-registry|apps-registry|hub-academic-search)\.json$/i.test(url.pathname)) {
    event.respondWith(networkFirst(request, METADATA_CACHE, null, 32, event, 3500));
    return;
  }
  if (isThumbnail(url)) { event.respondWith(cacheFirst(request, IMAGE_CACHE, 120, event)); return; }
  if (/\.(?:pdf|xlsx?|docx?|pptx?)$/i.test(url.pathname)) { event.respondWith(cacheFirst(request, DOCUMENT_CACHE, 12, event)); return; }
  if (isExecutableAsset(url)) {
    if (isImmutableHashedAsset(url)) {
      event.respondWith(cacheFirst(request, STATIC_CACHE, 0, event).catch(() => Response.error()));
    } else {
      event.respondWith(staleWhileRevalidate(request, STATIC_CACHE, 0, event).catch(() => Response.error()));
    }
    return;
  }
  if (/\.(?:png|jpe?g|webp|avif|gif|ico|svg|woff2?|ttf|webmanifest)$/i.test(url.pathname)) { event.respondWith(cacheFirst(request, IMAGE_CACHE, 160, event)); return; }
  event.respondWith(cacheFirst(request, RUNTIME_CACHE, 40, event));
});
