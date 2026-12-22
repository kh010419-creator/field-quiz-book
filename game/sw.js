/* 스마트 팩토리 타이쿤 — 서비스 워커 (게임 폴더 전용)
 *  범위(scope)는 ./ (…/field-quiz-book/game/) 이며 퀴즈앱 파일은 건드리지 않는다.
 *  - 설치: 게임 껍데기·3D 엔진·아이콘을 미리 캐시
 *  - 그 외: 캐시 우선 + 백그라운드 갱신
 */
'use strict';

var VERSION = 'sft-v3.10-2026-12-22-r1';
var CACHE = VERSION;
var ASSETS = [
  './',
  './index.html',
  './game.css?v=3.10.0',
  './three.min.js?v=3.10.0',
  './sf3d-lib.js?v=3.10.0',
  './sf3d-rig.js?v=3.10.0',
  './sf3d-machines.js?v=3.10.0',
  './sf3d-pendant.js?v=3.10.0',
  './sf3d.js?v=3.10.0',
  './game.js?v=3.10.0',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(ASSETS.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return null; });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE && k.indexOf('sft-') === 0) return caches.delete(k);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
      .then(repairHostShell)
  );
});

/* 루트(퀴즈앱) 서비스워커는 /game/ 진입도 '앱 껍데기'로 캐시에 담는다.
 * 그 때문에 퀴즈앱 오프라인 껍데기가 게임 화면으로 바뀌었을 수 있어,
 * 게임 화면이 들어간 경우에만 원래 index.html로 되돌려 놓는다. */
function repairHostShell() {
  if (typeof caches === 'undefined' || !caches.keys) return Promise.resolve();
  return caches.keys().then(function (keys) {
    var host = keys.filter(function (k) { return k.indexOf('fqb-') === 0; });
    if (!host.length) return null;
    return Promise.all(host.map(function (name) {
      return caches.open(name).then(function (c) {
        return c.keys().then(function (reqs) {
          return Promise.all(reqs.map(function (req) {
            if (!/\/field-quiz-book\/index\.html$/.test(req.url)) return null;
            return c.match(req).then(function (res) {
              if (!res) return null;
              return res.clone().text().then(function (txt) {
                if (txt.indexOf('스마트 팩토리 타이쿤') === -1) return null;
                return fetch('../index.html', { cache: 'no-store' }).then(function (fresh) {
                  if (fresh && fresh.ok) return c.put(req, fresh);
                  return null;
                });
              });
            });
          }));
        });
      });
    }));
  }).catch(function () { return null; });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).catch(function () {
        return caches.match('./index.html').then(function (hit) { return hit || caches.match('./'); });
      })
    );
    return;
  }

  /* 네트워크 우선 — 매일 갱신되는 게임이 캐시에 가려 구버전으로 남지 않게.
     오프라인이면 캐시로 폴백한다. */
  event.respondWith(
    fetch(req, { cache: 'no-cache' }).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        return hit || caches.match('./index.html');
      });
    })
  );
});
