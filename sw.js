/* 현장지식 퀴즈북 — 서비스 워커 (오프라인 캐시)
 *
 * 홈 화면에 추가(PWA)한 뒤 인터넷이 끊겨도 앱 껍데기와 저장된 문제·도해가 열리게 한다.
 *  - 설치: 앱 껍데기(index·css·js·seeds·아이콘·도해)를 미리 캐시
 *  - 이동 요청: 네트워크 우선 → 실패하면 캐시된 index.html
 *  - 정적 파일: 캐시 우선 → 백그라운드에서 갱신(stale-while-revalidate)
 *  - Supabase 등 외부 오리진 요청은 건드리지 않는다(캐시하지 않음)
 *
 * 캐시 이름의 버전을 올리면 다음 방문 때 이전 캐시가 정리된다.
 */
'use strict';

var VERSION = 'fqb-v3.50-2026-12-05';
var CACHE = VERSION;
var ASSETS = [
  './',
  './index.html',
  './styles.css',
  './early.js',
  './data-adapter.js',
  './supabase-config.js',
  './moderation.js',
  './app.js',
  './i18n/en/ui.json',
  './i18n/en/rooms.json',
  './manifest.json',
  './seeds/rooms.js',
  './seeds/base.js',
  './seeds/legacy.js',
  './seeds/robot.js',
  './seeds/electric.js',
  './seeds/factory.js',
  './seeds/cnc.js',
  './seeds/pneumatic.js',
  './seeds/welding.js',
  './seeds/hvac.js',
  './seeds/quality.js',
  './seeds/logistics.js',
  './seeds/semiconductor.js',
  './seeds/sensor.js',
  './seeds/it.js',
  './seeds/data.js',
  './seeds/kitchen-fun.js',
  './seeds/coffee.js',
  './seeds/auto.js',
  './seeds/fire.js',
  './seeds/construction.js',
  './seeds/energy.js',
  './seeds/cad.js',
  './seeds/maintenance.js',
  './seeds/b2-mfg.js',
  './seeds/b2-tech.js',
  './seeds/b2-life.js',
  './seeds/b3-mfg.js',
  './seeds/b3-tech.js',
  './seeds/b3-life.js',
  './assets/icon-180.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-512-maskable.png',
  './assets/home-hero.jpg',
  './assets/workshop/bg-robot.webp',
  './assets/workshop/bg-electric.webp',
  './assets/workshop/bg-semi.webp',
  './assets/workshop/bg-garage.webp',
  './assets/robot-anchor-types.png',
  './assets/robot-cnt-corner.png',
  './assets/robot-tcp-4point.png',
  './assets/robot-4-20ma.png',
  './assets/electric-380-220.png',
  './assets/electric-earth-3pole.png',
  './assets/factory-sling-angle.png',
  './assets/electric-insulation-test.png',
  './assets/pneumatic-5port-valve.png',
  './assets/hvac-cycle.png',
  './assets/forklift-stability.png',
  './assets/quality-tolerance.png',
  './assets/it-subnet.png',
  './assets/coffee-extraction.png',
  './assets/welding-angle.png',
  './assets/robot-pnp-npn.png',
  './assets/plc-scan-cycle.png',
  './assets/electric-phase-rotation.png',
  './assets/pneumatic-meter-out.png',
  './assets/hvac-superheat-subcool.png',
  './assets/quality-gage-rr.png',
  './assets/factory-loto.png',
  './assets/fire-extinguisher-class.png',
  './assets/robot-safety-zone.png',
  './assets/electric-star-delta.png',
  './assets/factory-oee-tree.png',
  './assets/quality-spc-rules.png',
  './assets/pneumatic-cylinder-force.png',
  './assets/sensor-rtd-wiring.png',
  './assets/it-vlan-trunk.png',
  './assets/hvac-psychrometric.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* 한 파일이 없어도 설치가 통째로 실패하지 않게 개별로 담는다 */
      return Promise.all(ASSETS.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return null; });
      }));
    }).then(function () {
      /* 첫 설치면 바로 활성화한다. 이미 쓰고 있는 화면이 있는 업데이트는
         기다렸다가 앱의 '새 버전' 배너를 눌렀을 때만 바꾼다(작업 중인 화면을 뺏지 않는다). */
      if (!self.registration.active) return self.skipWaiting();
      return null;
    })
  );
});

/* 앱 화면의 '지금 새로고침' → 기다리던 새 워커가 바로 활성화된다 */
self.addEventListener('message', function (event) {
  var d = event.data || {};
  if (d.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE && k.indexOf('fqb-') === 0) return caches.delete(k);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;   /* Supabase 등 외부 요청은 그대로 통과 */

  if (req.mode === 'navigate') {
    /* 앱 진입(루트·index.html)만 캐시에 담는다. guide/ 정적 페이지를 열었다고
       앱 껍데기 캐시가 검색 페이지로 바뀌면 오프라인 앱이 깨진다. */
    var path = url.pathname;
    if (!(/\/$/.test(path) || /\/index\.html$/.test(path))) {
      event.respondWith(fetch(req).catch(function () {
        return new Response('오프라인에서는 이 페이지를 열 수 없습니다. 앱을 열어 주세요.', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }));
      return;
    }
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (hit) {
          return hit || caches.match('./');
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      var network = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || network;
    })
  );
});
