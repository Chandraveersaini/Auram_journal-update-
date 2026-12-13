/* ==========================================================================
   Auram Journal — Offline Service Worker (v1.4)
   Caches the app shell + Firebase compat SDKs so the app opens & works offline
   and automatically refreshes when new updates are deployed to GitHub Pages.
   ========================================================================== */
const CACHE_NAME = "auram-journal-v1.4";

const APP_SHELL_ASSETS = [
  "./",
  "./index.html"
];

const CDN_ASSETS = [
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      const allUrls = APP_SHELL_ASSETS.concat(CDN_ASSETS);
      return Promise.all(
        allUrls.map(function (url) {
          return cache.add(url).catch(function () {
            // Resilient install: don't abort if one external CDN script fails temporarily
            return null;
          });
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return null;
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function shouldBypassCache(url) {
  const host = url.hostname;
  if (
    host.indexOf("firestore.googleapis.com") !== -1 ||
    host.indexOf("identitytoolkit.googleapis.com") !== -1 ||
    host.indexOf("securetoken.googleapis.com") !== -1 ||
    host.indexOf("firebaseinstallations.googleapis.com") !== -1 ||
    host.indexOf("nap5k.com") !== -1 ||
    host.indexOf("raw.githubusercontent.com") !== -1
  ) {
    return true;
  }
  return false;
}

self.addEventListener("fetch", function (event) {
  const req = event.request;
  if (!req || req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (shouldBypassCache(url)) return;

  // Firebase compat CDN scripts: Cache-First with network fallback
  if (url.hostname === "www.gstatic.com" && url.pathname.indexOf("/firebasejs/") === 0) {
    event.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (networkRes) {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(req, copy);
            });
          }
          return networkRes;
        });
      })
    );
    return;
  }

  // Same-origin app shell & navigation: Network-First with fast Cache Fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then(function (networkRes) {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(req, copy);
            });
          }
          return networkRes;
        })
        .catch(function () {
          return caches.match(req).then(function (cached) {
            if (cached) return cached;
            if (req.mode === "navigate") {
              return caches.match("./index.html").then(function (idx) {
                return idx || caches.match("./");
              });
            }
            return new Response("Offline", { status: 503, statusText: "Offline" });
          });
        })
    );
  }
});
