/* =============================================================================
   SMART FACTORY TYCOON v3.1 — 3D 공장 라이브러리 (Kroong Studio)
   -----------------------------------------------------------------------------
   · THREE.js r149 기반. 모든 형상은 둥근 모서리(bevel)·원통·튜브로 만든다.
   · PBR 텍스처 세트(albedo + roughnessMap + normalMap)를 캔버스로 절차 생성.
     - 콘크리트: 골재·균열·오일 얼룩·타이어 자국·신축 줄눈
     - 주철: 주물 요철·기공, 도장: 오렌지필·마모, 강판: 압연 브러시 결
     - 벽: 골판 패널, 배수 그레이팅, 마모된 안전 황색 도장
   · 정적 형상은 재질별로 병합(mergeByMaterial)해 드로우콜을 줄인다.
   ============================================================================= */
window.SFL = (function () {
  'use strict';
  var T = window.THREE;
  var L = {};

  /* ───────────────────────────── 난수 ───────────────────────────── */
  L.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  L.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  L.lerp = function (a, b, t) { return a + (b - a) * t; };
  L.damp = function (a, b, l, dt) { return a + (b - a) * (1 - Math.exp(-l * dt)); };

  /* ───────────────────────────── 텍스처 기반 ───────────────────────────── */
  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  L.canvasTex = function (w, h, draw, opt) {
    opt = opt || {};
    var c = makeCanvas(w, h);
    var g = c.getContext('2d');
    draw(g, w, h);
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if (opt.srgb !== false) t.encoding = T.sRGBEncoding;
    t.anisotropy = opt.aniso || 4;
    if (opt.repeat) t.repeat.set(opt.repeat[0], opt.repeat[1]);
    return t;
  };

  /* 높이(그레이스케일) → 탄젠트 공간 노멀맵. 타일 경계에서도 이음매가 없다. */
  L.normalTex = function (size, drawHeight, strength) {
    var c = makeCanvas(size, size), g = c.getContext('2d');
    drawHeight(g, size, size);
    var src = g.getImageData(0, 0, size, size).data;
    var n = size * size;
    var lum = new Float32Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) {
      lum[i] = (src[j] * 0.299 + src[j + 1] * 0.587 + src[j + 2] * 0.114) / 255;
    }
    var out = makeCanvas(size, size), og = out.getContext('2d');
    var oimg = og.createImageData(size, size), o = oimg.data;
    var k = strength == null ? 2 : strength;
    for (var y = 0; y < size; y++) {
      var ym = ((y - 1 + size) % size) * size, yp = ((y + 1) % size) * size, yr = y * size;
      for (var x = 0; x < size; x++) {
        var xm = (x - 1 + size) % size, xp = (x + 1) % size;
        var dx = (lum[yr + xp] - lum[yr + xm]) * k;
        var dy = (lum[yp + x] - lum[ym + x]) * k;
        var inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        var idx = (yr + x) * 4;
        o[idx] = (-dx * inv * 0.5 + 0.5) * 255;
        o[idx + 1] = (dy * inv * 0.5 + 0.5) * 255;
        o[idx + 2] = (inv * 0.5 + 0.5) * 255;
        o[idx + 3] = 255;
      }
    }
    og.putImageData(oimg, 0, 0);
    var t = new T.CanvasTexture(out);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };

  /* ── 콘크리트 바닥 ─────────────────────────────────────────────── */
  function concreteBase(g, w, h, withAgg) {
    var r = L.rng(21);
    g.fillStyle = '#575b5f'; g.fillRect(0, 0, w, h);
    for (var i = 0; i < 44; i++) {
      var x = r() * w, y = r() * h, rad = (0.05 + r() * 0.2) * w;
      var gr = g.createRadialGradient(x, y, 0, x, y, rad);
      var dark = r() > 0.42;
      gr.addColorStop(0, dark ? 'rgba(24,26,29,' + (0.06 + r() * 0.10) + ')' : 'rgba(196,200,204,' + (0.02 + r() * 0.05) + ')');
      gr.addColorStop(1, dark ? 'rgba(24,26,29,0)' : 'rgba(196,200,204,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    if (withAgg) {
      for (var a = 0; a < 9000; a++) {
        var ax = r() * w, ay = r() * h, ar = (0.4 + r() * 1.5) * (w / 1024);
        g.fillStyle = r() > 0.58
          ? 'rgba(208,212,216,' + (0.03 + r() * 0.07) + ')'
          : 'rgba(36,38,42,' + (0.03 + r() * 0.09) + ')';
        g.beginPath(); g.arc(ax, ay, ar, 0, 7); g.fill();
      }
    }
    /* 얼룩 · 긁힘 */
    for (var s = 0; s < 30; s++) {
      g.save(); g.translate(r() * w, r() * h); g.rotate(r() * 6.28);
      g.fillStyle = 'rgba(28,30,34,' + (0.03 + r() * 0.07) + ')';
      g.fillRect(0, 0, (0.04 + r() * 0.14) * w, 1 + r() * 4); g.restore();
    }
    /* 균열 */
    g.lineCap = 'round';
    for (var c = 0; c < 7; c++) {
      var cx = r() * w, cy = r() * h, ang = r() * 6.283;
      g.strokeStyle = 'rgba(18,20,23,' + (0.30 + r() * 0.30) + ')';
      g.lineWidth = 0.8 + r() * 1.5;
      g.beginPath(); g.moveTo(cx, cy);
      for (var seg = 0; seg < 24; seg++) {
        ang += (r() - 0.5) * 0.9;
        cx += Math.cos(ang) * (0.008 + r() * 0.014) * w;
        cy += Math.sin(ang) * (0.008 + r() * 0.014) * w;
        g.lineTo(cx, cy);
      }
      g.stroke();
      g.strokeStyle = 'rgba(190,196,202,0.09)'; g.lineWidth = 2.6; g.stroke();
    }
    /* 타설 이음매(타일 경계 = 10m 간격) */
    g.strokeStyle = 'rgba(20,22,25,0.8)'; g.lineWidth = Math.max(2, w / 340);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.moveTo(0, 0); g.lineTo(0, h); g.stroke();
    g.strokeStyle = 'rgba(205,210,215,0.10)'; g.lineWidth = Math.max(1, w / 900);
    g.beginPath(); g.moveTo(0, 3); g.lineTo(w, 3); g.moveTo(3, 0); g.lineTo(3, h); g.stroke();
  }
  function drawConcreteA(g, w, h) {
    concreteBase(g, w, h, true);
    var img = g.getImageData(0, 0, w, h), d = img.data, r = L.rng(7);
    for (var i = 0; i < d.length; i += 4) {
      var n = (r() - 0.5) * 9;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
  }
  function drawConcreteH(g, w, h) {
    var r = L.rng(33);
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (var a = 0; a < 4200; a++) {
      var ax = r() * w, ay = r() * h, ar = (0.5 + r() * 1.7);
      g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,' + (0.08 + r() * 0.22) + ')' : 'rgba(0,0,0,' + (0.08 + r() * 0.20) + ')';
      g.beginPath(); g.arc(ax, ay, ar, 0, 7); g.fill();
    }
    var img = g.getImageData(0, 0, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (r() - 0.5) * 26;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    /* 균열 홈 */
    g.lineCap = 'round';
    for (var c = 0; c < 6; c++) {
      var cx = r() * w, cy = r() * h, ang = r() * 6.283;
      g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = 1.2 + r() * 1.6;
      g.beginPath(); g.moveTo(cx, cy);
      for (var seg = 0; seg < 20; seg++) {
        ang += (r() - 0.5) * 0.9;
        cx += Math.cos(ang) * (0.016 + r() * 0.02) * w;
        cy += Math.sin(ang) * (0.016 + r() * 0.02) * w;
        g.lineTo(cx, cy);
      }
      g.stroke();
    }
    /* 이음매 홈 */
    g.strokeStyle = 'rgba(0,0,0,0.9)'; g.lineWidth = Math.max(2, w / 200);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.moveTo(0, 0); g.lineTo(0, h); g.stroke();
  }
  function drawConcreteR(g, w, h) {
    var r = L.rng(51);
    g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, w, h);       /* 매트한 바닥 */
    /* 오일·기름이 스민 곳은 광택이 남는다 */
    for (var i = 0; i < 16; i++) {
      var x = r() * w, y = r() * h, rad = (0.04 + r() * 0.16) * w;
      var gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(50,50,50,' + (0.25 + r() * 0.4) + ')');
      gr.addColorStop(1, 'rgba(50,50,50,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    /* 통행이 많은 구간은 살짝 닳아 매끈하다 */
    for (var s = 0; s < 10; s++) {
      g.fillStyle = 'rgba(120,120,120,' + (0.10 + r() * 0.16) + ')';
      g.fillRect(0, r() * h, w, (0.01 + r() * 0.04) * h);
    }
    var img = g.getImageData(0, 0, w, h), d = img.data;
    for (var p = 0; p < d.length; p += 4) {
      var n = (r() - 0.5) * 26;
      d[p] += n; d[p + 1] += n; d[p + 2] += n;
    }
    g.putImageData(img, 0, 0);
  }

  /* ── 주철(페데스탈·지그·프레스 프레임) ─────────────────────────── */
  function drawIronA(g, w, h) {
    var r = L.rng(77);
    g.fillStyle = '#6a6f75'; g.fillRect(0, 0, w, h);
    for (var i = 0; i < 30; i++) {
      var x = r() * w, y = r() * h, rad = (0.06 + r() * 0.2) * w;
      var gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, r() > 0.5 ? 'rgba(96,100,105,' + (0.06 + r() * 0.12) + ')' : 'rgba(12,13,15,' + (0.10 + r() * 0.16) + ')');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    /* 주물 기공 · 요철 */
    for (var p = 0; p < 2600; p++) {
      var px = r() * w, py = r() * h, pr = (0.5 + r() * 1.8) * (w / 512);
      g.fillStyle = r() > 0.62 ? 'rgba(160,166,172,' + (0.05 + r() * 0.12) + ')' : 'rgba(22,24,27,' + (0.07 + r() * 0.16) + ')';
      g.beginPath(); g.arc(px, py, pr, 0, 7); g.fill();
    }
    /* 주물 경계(금형 이음) */
    g.strokeStyle = 'rgba(10,11,13,0.35)'; g.lineWidth = 1.5;
    for (var s = 0; s < 7; s++) {
      g.beginPath(); g.moveTo(0, r() * h); g.lineTo(w, r() * h); g.stroke();
    }
  }
  function drawIronH(g, w, h) {
    var r = L.rng(78);
    g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, w, h);
    for (var p = 0; p < 3000; p++) {
      var px = r() * w, py = r() * h, pr = (0.7 + r() * 2.2);
      g.fillStyle = r() > 0.62 ? 'rgba(255,255,255,' + (0.10 + r() * 0.2) + ')' : 'rgba(0,0,0,' + (0.12 + r() * 0.28) + ')';
      g.beginPath(); g.arc(px, py, pr, 0, 7); g.fill();
    }
    var img = g.getImageData(0, 0, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) { var n = (r() - 0.5) * 30; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
  }
  function drawIronR(g, w, h) {
    var r = L.rng(79);
    g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, w, h);
    for (var p = 0; p < 1800; p++) {
      g.fillStyle = 'rgba(90,90,90,' + (0.10 + r() * 0.25) + ')';
      g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 3, 0, 7); g.fill();
    }
    var img = g.getImageData(0, 0, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) { var n = (r() - 0.5) * 30; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
  }

  /* ── 도장면(오렌지필 · 마모) ───────────────────────────────────── */
  function drawEnamelH(g, w, h) {
    var r = L.rng(91);
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (var i = 0; i < 700; i++) {
      var x = r() * w, y = r() * h, rad = 2 + r() * 7;
      var gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,0.22)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    var img = g.getImageData(0, 0, w, h), d = img.data;
    for (var p = 0; p < d.length; p += 4) { var n = (r() - 0.5) * 16; d[p] += n; d[p + 1] += n; d[p + 2] += n; }
    g.putImageData(img, 0, 0);
  }
  function drawEnamelR(g, w, h) {
    var r = L.rng(92);
    g.fillStyle = '#4c4c4c'; g.fillRect(0, 0, w, h);        /* 광택 있는 도장(rough≈0.3) */
    for (var i = 0; i < 60; i++) {
      var x = r() * w, y = r() * h, rad = (0.02 + r() * 0.1) * w;
      var gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(150,150,150,' + (0.15 + r() * 0.3) + ')');
      gr.addColorStop(1, 'rgba(150,150,150,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    var img = g.getImageData(0, 0, w, h), d = img.data;
    for (var p = 0; p < d.length; p += 4) { var n = (r() - 0.5) * 18; d[p] += n; d[p + 1] += n; d[p + 2] += n; }
    g.putImageData(img, 0, 0);
  }

  /* ── 압연 강판 ───────────────────────────────────────────────── */
  function drawSteelR(g, w, h) {
    var r = L.rng(101);
    g.fillStyle = '#5c5c5c'; g.fillRect(0, 0, w, h);
    for (var i = 0; i < 1400; i++) {
      var y = r() * h, a = 0.04 + r() * 0.16;
      g.fillStyle = (r() > 0.5 ? 'rgba(200,200,200,' : 'rgba(30,30,30,') + a + ')';
      g.fillRect(0, y, w, 0.5 + r() * 1.4);
    }
  }
  function drawSteelH(g, w, h) {
    var r = L.rng(102);
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (var i = 0; i < 900; i++) {
      var y = r() * h;
      g.fillStyle = (r() > 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + (0.06 + r() * 0.14) + ')';
      g.fillRect(0, y, w, 0.6 + r() * 1.6);
    }
  }

  /* ── 벽 패널(골판) ────────────────────────────────────────────── */
  function drawWallA(g, w, h) {
    var r = L.rng(131);
    g.fillStyle = '#565c63'; g.fillRect(0, 0, w, h);
    for (var x = 0; x < w; x += 16) {
      var gr = g.createLinearGradient(x, 0, x + 16, 0);
      gr.addColorStop(0, 'rgba(255,255,255,.075)');
      gr.addColorStop(0.35, 'rgba(255,255,255,.015)');
      gr.addColorStop(0.55, 'rgba(0,0,0,.22)');
      gr.addColorStop(0.85, 'rgba(0,0,0,.30)');
      gr.addColorStop(1, 'rgba(255,255,255,.05)');
      g.fillStyle = gr; g.fillRect(x, 0, 16, h);
    }
    /* 패널 이음 · 리벳 */
    for (var s = 0; s < w; s += 128) {
      g.fillStyle = 'rgba(12,14,16,0.6)'; g.fillRect(s, 0, 2, h);
      for (var ry = 8; ry < h; ry += 26) {
        g.fillStyle = 'rgba(190,196,202,0.18)';
        g.beginPath(); g.arc(s + 8, ry, 1.4, 0, 7); g.fill();
      }
    }
    /* 하부 먼지 · 세로 오염 띠 */
    var gr2 = g.createLinearGradient(0, h * 0.55, 0, h);
    gr2.addColorStop(0, 'rgba(18,20,23,0)');
    gr2.addColorStop(1, 'rgba(18,20,23,0.30)');
    g.fillStyle = gr2; g.fillRect(0, 0, w, h);
    for (var d = 0; d < 46; d++) {
      g.fillStyle = 'rgba(20,22,26,' + (0.03 + r() * 0.08) + ')';
      g.fillRect(r() * w, r() * h * 0.7, 2 + r() * 10, h * (0.1 + r() * 0.5));
    }
  }
  function drawWallH(g, w, h) {
    for (var x = 0; x < w; x++) {
      var v = 128 + Math.sin(x / 16 * Math.PI * 2) * 90;
      g.fillStyle = 'rgb(' + Math.round(v) + ',' + Math.round(v) + ',' + Math.round(v) + ')';
      g.fillRect(x, 0, 1, h);
    }
  }

  /* ── 배수 그레이팅 ────────────────────────────────────────────── */
  function drawGrateA(g, w, h) {
    g.fillStyle = '#6b7178'; g.fillRect(0, 0, w, h);
    for (var x = 0; x < w; x += 16) {
      var gr = g.createLinearGradient(x, 0, x + 16, 0);
      gr.addColorStop(0, 'rgba(212,220,228,.75)');
      gr.addColorStop(0.25, 'rgba(140,148,156,.35)');
      gr.addColorStop(0.45, 'rgba(28,32,37,.88)');
      gr.addColorStop(1, 'rgba(28,32,37,.88)');
      g.fillStyle = gr; g.fillRect(x, 0, 16, h);
    }
    for (var y = 0; y < h; y += 64) {
      g.fillStyle = 'rgba(150,158,166,0.35)'; g.fillRect(0, y, w, 3);
    }
  }
  function drawGrateH(g, w, h) {
    g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, w, h);
    for (var x = 0; x < w; x += 16) { g.fillStyle = '#202020'; g.fillRect(x + 5, 0, 11, h); }
    for (var y = 0; y < h; y += 64) { g.fillStyle = '#ffffff'; g.fillRect(0, y, w, 4); }
  }

  /* ── 바닥 거시 오염(비반복 대형 얼룩) ─────────────────────────── */
  function drawMacroA(g, w, h) {
    var r = L.rng(211);
    g.clearRect(0, 0, w, h);
    for (var i = 0; i < 64; i++) {
      var x = r() * w, y = r() * h, rad = (0.08 + r() * 0.30) * w;
      var gr = g.createRadialGradient(x, y, 0, x, y, rad);
      var dark = r() > 0.28;
      gr.addColorStop(0, dark ? 'rgba(16,15,14,' + (0.12 + r() * 0.20) + ')' : 'rgba(150,150,148,' + (0.025 + r() * 0.05) + ')');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    /* 통행이 많은 띠 */
    for (var s = 0; s < 12; s++) {
      var y2 = r() * h;
      var lg = g.createLinearGradient(0, y2 - 24, 0, y2 + 24);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(0.5, 'rgba(22,21,19,' + (0.05 + r() * 0.10) + ')');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg; g.fillRect(0, y2 - 24, w, 48);
    }
  }

  /* ── 바닥 오염 · 타이어 자국 · 마모 도장 ─────────────────────── */
  function drawStainA(g, w, h) {
    var r = L.rng(151);
    g.clearRect(0, 0, w, h);
    for (var i = 0; i < 9; i++) {
      var x = w * (0.2 + r() * 0.6), y = h * (0.2 + r() * 0.6), rad = (0.08 + r() * 0.22) * w;
      var gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(26,22,18,' + (0.16 + r() * 0.16) + ')');
      gr.addColorStop(0.55, 'rgba(26,22,18,' + (0.07 + r() * 0.08) + ')');
      gr.addColorStop(1, 'rgba(20,17,14,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    /* 삐져나온 기름 자국 */
    for (var s = 0; s < 5; s++) {
      g.save(); g.translate(w * r(), h * r()); g.rotate(r() * 6.28);
      var lg = g.createLinearGradient(0, 0, 0, 40);
      lg.addColorStop(0, 'rgba(20,17,14,0.15)'); lg.addColorStop(1, 'rgba(20,17,14,0)');
      g.fillStyle = lg; g.fillRect(0, 0, 12 + r() * 40, 30 + r() * 60); g.restore();
    }
  }
  function drawTrackA(g, w, h) {
    var r = L.rng(161);
    g.clearRect(0, 0, w, h);
    [0.30, 0.70].forEach(function (v) {
      var band = h * 0.17;
      var gr = g.createLinearGradient(0, h * v - band, 0, h * v + band);
      gr.addColorStop(0, 'rgba(16,16,18,0)');
      gr.addColorStop(0.5, 'rgba(16,16,18,0.20)');
      gr.addColorStop(1, 'rgba(16,16,18,0)');
      g.fillStyle = gr; g.fillRect(0, h * v - band, w, band * 2);
      /* 트레드 무늬 */
      for (var x = 0; x < w; x += 14) {
        g.fillStyle = 'rgba(10,10,12,' + (0.05 + r() * 0.10) + ')';
        g.fillRect(x, h * v - band * 0.7, 7, band * 1.4);
      }
    });
  }
  function drawWornA(g, w, h) {
    var r = L.rng(171);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    /* 도장이 벗겨진 자리 — 알파를 깎는다 */
    g.globalCompositeOperation = 'destination-out';
    for (var i = 0; i < 260; i++) {
      var x = r() * w, y = r() * h, rad = (0.01 + r() * 0.07) * w;
      var gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(0,0,0,' + (0.4 + r() * 0.6) + ')');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    for (var s = 0; s < 40; s++) {
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(r() * w, r() * h, 6 + r() * 40, 1 + r() * 3);
    }
    g.globalCompositeOperation = 'source-over';
  }

  /* ───────────────────────────── 텍스처 레지스트리 ───────────────────────────── */
  var TEX = {}, TEXDEF = {
    concreteA: { w: 1024, h: 1024, aniso: 8, rep: [7, 5], draw: drawConcreteA },
    concreteR: { w: 512, h: 512, srgb: false, aniso: 8, rep: [7, 5], draw: drawConcreteR },
    concreteN: { w: 512, normal: [drawConcreteH, 3.0], aniso: 8, rep: [7, 5] },
    ironA: { w: 512, h: 512, aniso: 4, rep: [1, 1], draw: drawIronA },
    ironR: { w: 256, h: 256, srgb: false, aniso: 2, rep: [1, 1], draw: drawIronR },
    ironN: { w: 256, normal: [drawIronH, 2.4], aniso: 2, rep: [1, 1] },
    enamelN: { w: 128, normal: [drawEnamelH, 1.1], aniso: 2, rep: [1, 1] },
    enamelR: { w: 128, h: 128, srgb: false, aniso: 2, rep: [1, 1], draw: drawEnamelR },
    steelR: { w: 256, h: 256, srgb: false, aniso: 2, rep: [3, 3], draw: drawSteelR },
    steelN: { w: 256, normal: [drawSteelH, 0.7], aniso: 2, rep: [3, 3] },
    wallA: { w: 512, h: 512, aniso: 4, rep: [6, 2], draw: drawWallA },
    wallN: { w: 128, normal: [drawWallH, 3.2], aniso: 2, rep: [6, 2] },
    grateA: { w: 256, h: 256, aniso: 4, rep: [1, 1], draw: drawGrateA },
    grateN: { w: 128, normal: [drawGrateH, 4.0], aniso: 2, rep: [1, 1] },
    stainA: { w: 512, h: 512, aniso: 2, rep: [1, 1], draw: drawStainA },
    macroA: { w: 512, h: 512, aniso: 4, rep: [1, 1], draw: drawMacroA },
    trackA: { w: 512, h: 256, aniso: 4, rep: [1, 1], draw: drawTrackA },
    wornA: { w: 128, h: 128, aniso: 2, rep: [1, 1], draw: drawWornA }
  };

  L.tex = function (name) {
    if (name === 'concrete') name = 'concreteA';
    if (name === 'wall') name = 'wallA';
    if (TEX[name]) return TEX[name];
    var d = TEXDEF[name];
    if (!d) return null;
    var t;
    if (d.normal) {
      t = L.normalTex(d.w, d.normal[0], d.normal[1]);
      t.anisotropy = d.aniso || 2;
    } else {
      t = L.canvasTex(d.w, d.h, d.draw, { srgb: d.srgb, aniso: d.aniso, repeat: d.rep });
    }
    if (d.rep) t.repeat.set(d.rep[0], d.rep[1]);
    TEX[name] = t;
    return t;
  };
  /* 반복을 바꾼 사본 (이미지 소스는 공유 — GPU 메모리 추가 없음) */
  L.texRep = function (name, rx, ry) {
    var base = L.tex(name);
    if (!base) return null;
    var t = base.clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(rx, ry);
    return t;
  };

  /* 옛 이름 유지 — 코드 곳곳에서 쓰는 텍스처 */
  var LEGACY = {
    conduit: function () {
      return L.canvasTex(64, 64, function (g, w, h) {
        g.fillStyle = '#14161a'; g.fillRect(0, 0, w, h);
        for (var i = 0; i < 8; i++) {
          var x = i * 8;
          var gr = g.createLinearGradient(x, 0, x + 8, 0);
          gr.addColorStop(0, '#33393f'); gr.addColorStop(0.45, '#0b0d10');
          gr.addColorStop(0.7, '#2d333a'); gr.addColorStop(1, '#101216');
          g.fillStyle = gr; g.fillRect(x, 0, 8, h);
        }
      }, { repeat: [26, 1] });
    },
    mesh: function () {
      return L.canvasTex(64, 64, function (g, w, h) {
        g.clearRect(0, 0, w, h);
        g.strokeStyle = 'rgba(170,180,192,.85)'; g.lineWidth = 1.4;
        for (var i = 0; i <= 64; i += 16) {
          g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
          g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
        }
      }, { repeat: [1, 1] });
    },
    vest: function () {
      return L.canvasTex(128, 128, function (g, w, h) {
        g.fillStyle = '#e8551c'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#d6dde3';
        g.fillRect(0, h * 0.42, w, h * 0.10);
        g.fillRect(0, h * 0.66, w, h * 0.10);
        g.fillStyle = 'rgba(255,255,255,.35)';
        g.fillRect(0, h * 0.43, w, 2);
        g.fillRect(0, h * 0.67, w, 2);
        g.fillStyle = '#2b2f33'; g.fillRect(w * 0.49, 0, 3, h);
      }, { repeat: [1, 1] });
    },
    vestBlue: function () {
      return L.canvasTex(128, 128, function (g, w, h) {
        g.fillStyle = '#1f6fd0'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#dfe6ed';
        g.fillRect(0, h * 0.42, w, h * 0.10);
        g.fillRect(0, h * 0.66, w, h * 0.10);
        g.fillStyle = 'rgba(255,255,255,.30)';
        g.fillRect(0, h * 0.43, w, 2);
        g.fillRect(0, h * 0.67, w, 2);
        g.fillStyle = '#25292e'; g.fillRect(w * 0.49, 0, 3, h);
      }, { repeat: [1, 1] });
    },
    hazard: function () {
      return L.canvasTex(128, 128, function (g, w, h) {
        g.fillStyle = '#e8b419'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#1a1c1f';
        for (var i = -8; i < 12; i++) {
          g.save(); g.translate(i * 24, 0); g.rotate(-0.6);
          g.fillRect(0, -40, 12, 220); g.restore();
        }
      }, { repeat: [1, 1] });
    },
    stripe: function () {
      return L.canvasTex(128, 128, function (g, w, h) {
        g.fillStyle = '#c99a16'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#1b1d21';
        for (var i = -4; i < 10; i++) {
          g.save(); g.translate(i * 22, 0); g.rotate(-0.7);
          g.fillRect(0, -40, 10, 200); g.restore();
        }
        /* 마모 */
        var r = L.rng(181);
        g.globalCompositeOperation = 'destination-out';
        for (var k = 0; k < 90; k++) {
          var x = r() * w, y = r() * h, rad = 3 + r() * 12;
          var gr = g.createRadialGradient(x, y, 0, x, y, rad);
          gr.addColorStop(0, 'rgba(0,0,0,' + (0.3 + r() * 0.5) + ')');
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
        }
        g.globalCompositeOperation = 'source-over';
      }, { repeat: [1, 1] });
    },
    brushed: function () {
      return L.canvasTex(256, 256, function (g, w, h) {
        g.fillStyle = '#8a8f96'; g.fillRect(0, 0, w, h);
        var r = L.rng(31);
        for (var i = 0; i < 2200; i++) {
          var y = r() * h, a = 0.04 + r() * 0.14;
          g.fillStyle = (r() > 0.5 ? 'rgba(255,255,255,' : 'rgba(20,24,30,') + a + ')';
          g.fillRect(0, y, w, 0.6 + r() * 1.2);
        }
      }, { repeat: [4, 4], srgb: false });
    },
    sky: function () {
      return L.canvasTex(256, 128, function (g, w, h) {
        var gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#1b2a3f'); gr.addColorStop(0.55, '#31465f');
        gr.addColorStop(1, '#5b6470');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        var r = L.rng(11);
        for (var i = 0; i < 26; i++) {
          g.fillStyle = 'rgba(255,235,200,' + (0.05 + r() * 0.1) + ')';
          g.fillRect(r() * w, h * 0.25 + r() * h * 0.4, 12 + r() * 40, 3 + r() * 8);
        }
      });
    }
  };
  var texRaw = L.tex;
  L.tex = function (name) {
    if (TEX[name]) return TEX[name];
    if (TEXDEF[name] || name === 'concrete' || name === 'wall') return texRaw(name);
    if (LEGACY[name]) { TEX[name] = LEGACY[name](); return TEX[name]; }
    return texRaw(name);
  };

  /* 글자 라벨 텍스처 (설비 명판·바닥 마킹) */
  L.labelTex = function (text, opt) {
    opt = opt || {};
    var w = opt.w || 512, h = opt.h || 128;
    var c = makeCanvas(w, h), g = c.getContext('2d');
    if (opt.bg) { g.fillStyle = opt.bg; g.fillRect(0, 0, w, h); }
    if (opt.border) { g.strokeStyle = opt.border; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); }
    g.fillStyle = opt.color || '#e6ecf5';
    g.font = (opt.weight || '800') + ' ' + (opt.size || Math.round(h * 0.52)) + 'px ' +
      (opt.font || 'Menlo,Consolas,monospace');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + (opt.dy || 0));
    var t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding; t.anisotropy = 4;
    return t;
  };

  /* HMI 화면 텍스처 — 상태에 따라 다시 그린다 */
  L.hmiTex = function (lines, opt) {
    opt = opt || {};
    var c = makeCanvas(256, 192), g = c.getContext('2d');
    g.fillStyle = '#061019'; g.fillRect(0, 0, 256, 192);
    g.fillStyle = 'rgba(70,150,235,.10)';
    for (var y = 0; y < 192; y += 6) g.fillRect(0, y, 256, 1);
    g.fillStyle = '#4ea3ff'; g.font = '700 13px Menlo,monospace';
    g.fillText(opt.title || 'CELL STATUS', 12, 22);
    g.strokeStyle = 'rgba(78,163,255,.35)'; g.beginPath(); g.moveTo(10, 30); g.lineTo(246, 30); g.stroke();
    g.font = '600 15px Menlo,monospace';
    (lines || []).forEach(function (ln, i) {
      g.fillStyle = ln.c || '#d7e8ff';
      g.fillText(ln.t, 14, 56 + i * 24);
    });
    g.fillStyle = opt.ok === false ? '#ff5a5a' : '#38d47a';
    g.fillRect(196, 168, 46, 14);
    var t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding;
    return t;
  };

  /* ───────────────────────────── 재질 ───────────────────────────── */
  /*  color / metal / rough / map / roughMap / nrm(노멀맵) / ns(노멀강도)
      coat(클리어코트) / env(환경맵 반사강도) / 옵션                                          */
  var MDEF = {
    paintYellow: { color: 0xe9b81f, metal: 0.32, rough: 0.26, nrm: 'enamelN', ns: 0.30, roughMap: 'enamelR', coat: 0.55, coatRough: 0.20, env: 1.15 },
    paintOrange: { color: 0xd6520f, metal: 0.34, rough: 0.24, nrm: 'enamelN', ns: 0.30, roughMap: 'enamelR', coat: 0.60, coatRough: 0.18, env: 1.2 },
    paintWhite: { color: 0x5b636b, metal: 0.30, rough: 0.30, nrm: 'enamelN', ns: 0.28, roughMap: 'enamelR', coat: 0.26, coatRough: 0.26, env: 0.95 },
    castIron: { color: 0x5c6167, tint: 0xffffff, metal: 0.5, rough: 0.60, map: 'ironA', roughMap: 'ironR', nrm: 'ironN', ns: 0.75, env: 0.8 },
    steel: { color: 0x8b929a, metal: 0.95, rough: 0.30, roughMap: 'steelR', nrm: 'steelN', ns: 0.55, env: 1.25 },
    steelDark: { color: 0x3a4048, metal: 0.88, rough: 0.42, roughMap: 'steelR', nrm: 'steelN', ns: 0.55, env: 1.05 },
    aluminum: { color: 0x8e969f, metal: 0.94, rough: 0.32, roughMap: 'steelR', nrm: 'steelN', ns: 0.35, env: 1.15 },
    blackOxide: { color: 0x1b1e22, metal: 0.72, rough: 0.52, env: 0.85 },
    rubber: { color: 0x121417, metal: 0.04, rough: 0.95, env: 0.2 },
    copper: { color: 0xb5643a, metal: 1.0, rough: 0.26, env: 1.3 },
    yellow: { color: 0xe0b32a, metal: 0.22, rough: 0.42, env: 0.7 },
    safetyYellow: { color: 0xd9ab1b, metal: 0.18, rough: 0.44, nrm: 'enamelN', ns: 0.25, coat: 0.2, env: 0.75 },
    glass: { color: 0x9fd0e8, metal: 0.1, rough: 0.06, transparent: true, opacity: 0.22, env: 1.4 },
    window: { color: 0x6fa4c8, metal: 0.4, rough: 0.18, emissive: 0x2a4a66, ei: 0.55, env: 1.2 },
    skin: { color: 0xc99a72, metal: 0.0, rough: 0.78, env: 0.3 },
    hair: { color: 0x191a1c, metal: 0.05, rough: 0.85, env: 0.2 },
    denim: { color: 0x2d3a52, metal: 0.05, rough: 0.9, env: 0.15 },
    boot: { color: 0x23262a, metal: 0.1, rough: 0.78, env: 0.25 },
    panel: { color: 0xa2a9b1, metal: 0.93, rough: 0.29, roughMap: 'steelR', nrm: 'steelN', ns: 0.4, env: 1.05 },
    panelDark: { color: 0x767d85, metal: 0.88, rough: 0.38, roughMap: 'steelR', nrm: 'steelN', ns: 0.4, env: 1.2 },
    concrete: { color: 0x8c9095, tint: 0xc9cbca, metal: 0.05, rough: 0.95, map: 'concreteA', nrm: 'concreteN', ns: 0.55, env: 0.25 },
    floorLine: { color: 0xc79a12, metal: 0.1, rough: 0.62, env: 0.4 },
    green: { color: 0x2bbf62, metal: 0.1, rough: 0.4, emissive: 0x0e5c2c, ei: 0.85, env: 0.4 },
    red: { color: 0xff3b3b, metal: 0.1, rough: 0.42, emissive: 0x6b0f0f, ei: 0.95, env: 0.4 },
    amber: { color: 0xffb020, metal: 0.1, rough: 0.42, emissive: 0x7a4a00, ei: 1.0, env: 0.4 },
    monitor: { color: 0x0a1626, metal: 0.4, rough: 0.2, emissive: 0x16466e, ei: 0.95, env: 1.1 },
    conduitMat: { color: 0x191c21, tint: 0xffffff, metal: 0.25, rough: 0.72, map: 'conduit', env: 0.5 },
    copperHot: { color: 0xffb066, metal: 0.8, rough: 0.3, emissive: 0xff5a10, ei: 0.6, env: 0.8 },
    hoseBlue: { color: 0x27588f, metal: 0.2, rough: 0.52, env: 0.5 },
    vestOrange: { color: 0xe8551c, metal: 0.05, rough: 0.78, env: 0.25 },
    vestBlue: { color: 0x1f6fd0, metal: 0.05, rough: 0.78, env: 0.25 },
    reflective: { color: 0xe2e9f0, metal: 0.85, rough: 0.22, env: 1.6 },
    weldMark: { color: 0xa8905f, metal: 0.85, rough: 0.42, env: 0.9 },
    glowWhite: { color: 0xffffff, emissive: 0xffffff, ei: 1.9, rough: 1, env: 0 },
    meshMat: { color: 0x3f464e, tint: 0x8b939d, metal: 0.6, rough: 0.5, map: 'mesh', transparent: true, opacity: 0.62, depthWrite: false, side: 'double', env: 0.5 },
    curtainGlow: { color: 0xffc86a, emissive: 0xff9a1e, ei: 1.25, rough: 0.4, env: 0 },
    curtainBeam: { color: 0xffcc66, emissive: 0xffa020, ei: 0.18, transparent: true, opacity: 0.04, side: 'double', depthWrite: false, env: 0 },
    ledStrip: { color: 0x2fd8ff, emissive: 0x1fb8e8, ei: 1.7, rough: 0.4, env: 0 },
    glassLens: { color: 0x0a1622, metal: 0.9, rough: 0.1, env: 1.6 },
    ringLight: { color: 0xf4f8ff, emissive: 0xeaf2ff, ei: 2.0, rough: 0.6, env: 0 },
    glassDark: { color: 0x101820, metal: 0.6, rough: 0.15, transparent: true, opacity: 0.55, env: 1.2 },
    wallMat: { color: 0x8b929a, tint: 0xffffff, metal: 0.28, rough: 0.70, map: 'wallA', nrm: 'wallN', ns: 0.8, env: 0.5 },
    wood: { color: 0x8b6a45, metal: 0.0, rough: 0.92, env: 0.15 },
    drumBlue: { color: 0x2a5f96, metal: 0.38, rough: 0.46, coat: 0.25, env: 0.8 },
    drumRed: { color: 0x9e2b22, metal: 0.38, rough: 0.46, coat: 0.25, env: 0.8 },
    coneOrange: { color: 0xe8581c, metal: 0.05, rough: 0.6, env: 0.35 },
    warnYellow: { color: 0xe0ad18, metal: 0.2, rough: 0.45, coat: 0.15, env: 0.6 }
  };

  var MAT = {}, ENV = null;
  L.mat = function (name, opt) {
    if (!opt && MAT[name]) return MAT[name];
    var d = MDEF[name];
    if (!d) d = { color: 0x808080, metal: 0.2, rough: 0.6 };
    var baseCol = d.map ? (d.tint == null ? 0xffffff : d.tint) : (d.color == null ? 0x808080 : d.color);
    var std = {
      color: baseCol,
      metalness: d.metal == null ? 0.2 : d.metal,
      roughness: d.rough == null ? 0.6 : d.rough
    };
    if (d.map) std.map = L.tex(d.map);
    if (d.roughMap) std.roughnessMap = L.tex(d.roughMap);
    if (d.emissive != null) { std.emissive = d.emissive; std.emissiveIntensity = d.ei == null ? 1 : d.ei; }
    if (d.transparent) { std.transparent = true; std.opacity = d.opacity == null ? 1 : d.opacity; }
    if (d.depthWrite === false) std.depthWrite = false;
    if (d.side === 'double') std.side = T.DoubleSide;
    if (d.side === 'back') std.side = T.BackSide;

    /* 클리어코트 대신 낮은 거칠기 + 환경맵 반사로 도장 광택을 낸다
       (MeshPhysicalMaterial은 저사양 GPU에서 셰이더 부담이 크다) */
    if (d.coat) std.roughness = Math.max(0.16, std.roughness * 0.82);
    var m = new T.MeshStandardMaterial(std);
    if (d.nrm) {
      m.normalMap = L.tex(d.nrm);
      var s = d.ns == null ? 1 : d.ns;
      m.normalScale = new T.Vector2(s, s);
    }
    if (opt) {
      if (opt.map) { m.map = opt.map; m.map.encoding = T.sRGBEncoding; }
      if (opt.roughMap) m.roughnessMap = opt.roughMap;
      if (opt.normalMap) m.normalMap = opt.normalMap;
      if (opt.emissive != null) { m.emissive = new T.Color(opt.emissive); m.emissiveIntensity = opt.ei == null ? 1 : opt.ei; }
      if (opt.side) m.side = opt.side;
      if (opt.alphaTest) { m.alphaTest = opt.alphaTest; m.transparent = false; }
      if (opt.opacity != null) { m.opacity = opt.opacity; m.transparent = true; }
      if (opt.depthWrite === false) m.depthWrite = false;
    }
    m.userData.envI = opt && opt.env != null ? opt.env : (d.env == null ? 0.7 : d.env);
    if (ENV) { m.envMap = ENV; m.envMapIntensity = m.userData.envI; }
    m.name = name;
    if (!opt) MAT[name] = m;
    return m;
  };
  L.matEnv = function () { return L.mat('steel').envMapIntensity; };
  L.setEnv = function (env) {
    ENV = env;
    Object.keys(MAT).forEach(function (k) {
      var m = MAT[k];
      m.envMap = env;
      m.envMapIntensity = m.userData.envI == null ? 0.7 : m.userData.envI;
      m.needsUpdate = true;
    });
  };

  /* ───────────────────────────── 기본 형상 ───────────────────────────── */
  var GEO = {};
  function key(a) { return a.join('|'); }

  /* 둥근 모서리 박스 — ExtrudeGeometry(베벨)로 만든다 */
  L.rbox = function (w, h, d, r, seg) {
    r = r == null ? 0.03 : r;
    seg = seg || 3;
    var k = key(['rb', w, h, d, r, seg]);
    if (GEO[k]) return GEO[k];
    var bev = Math.min(r, w * 0.48, h * 0.48, d * 0.48);
    var rr = Math.max(0.001, Math.min(bev, Math.min(w, h) * 0.48));
    var shape = new T.Shape();
    var x0 = -w / 2 + rr, x1 = w / 2 - rr, y0 = -h / 2 + rr, y1 = h / 2 - rr;
    shape.moveTo(x0, -h / 2);
    shape.lineTo(x1, -h / 2);
    shape.quadraticCurveTo(w / 2, -h / 2, w / 2, y0);
    shape.lineTo(w / 2, y1);
    shape.quadraticCurveTo(w / 2, h / 2, x1, h / 2);
    shape.lineTo(x0, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, y1);
    shape.lineTo(-w / 2, y0);
    shape.quadraticCurveTo(-w / 2, -h / 2, x0, -h / 2);
    var depth = Math.max(0.002, d - 2 * bev);
    var g = new T.ExtrudeGeometry(shape, {
      depth: depth, bevelEnabled: true, bevelSize: bev, bevelThickness: bev,
      bevelSegments: Math.min(3, seg), curveSegments: seg, steps: 1
    });
    g.center();
    g.computeVertexNormals();
    GEO[k] = g;
    return g;
  };

  L.cyl = function (rt, rb, h, seg, open) {
    var k = key(['cy', rt, rb, h, seg, !!open]);
    if (GEO[k]) return GEO[k];
    var g = new T.CylinderGeometry(rt, rb, h, seg || 16, 1, !!open);
    GEO[k] = g;
    return g;
  };
  L.sphere = function (r, ws, hs) {
    var k = key(['sp', r, ws, hs]);
    if (GEO[k]) return GEO[k];
    var g = new T.SphereGeometry(r, ws || 16, hs || 12);
    GEO[k] = g;
    return g;
  };
  L.torus = function (r, tube, seg, rseg, arc) {
    var k = key(['to', r, tube, seg, rseg, arc]);
    if (GEO[k]) return GEO[k];
    var g = new T.TorusGeometry(r, tube, rseg || 8, seg || 20, arc || Math.PI * 2);
    GEO[k] = g;
    return g;
  };
  L.tube = function (pts, r, seg, rseg) {
    var curve = new T.CatmullRomCurve3(pts.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); }));
    return new T.TubeGeometry(curve, seg || 24, r, rseg || 8, false);
  };

  /* 간단 메시 헬퍼 */
  L.mesh = function (geo, mat, pos, rot, scl) {
    var m = new T.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scl) m.scale.set(scl[0], scl[1], scl[2]);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  L.box = function (w, h, d, r, mat, pos, rot) {
    return L.mesh(L.rbox(w, h, d, r), mat, pos, rot);
  };
  L.cylMesh = function (rt, rb, h, mat, pos, rot, seg) {
    return L.mesh(L.cyl(rt, rb, h, seg || 16), mat, pos, rot);
  };
  L.plate = function (w, d, mat, pos, rot, r) {
    var m = L.mesh(L.rbox(w, 0.05, d, r == null ? 0.02 : r), mat, pos, rot);
    return m;
  };

  /* 볼트 머리 링 */
  L.bolts = function (parent, n, radius, y, mat, size) {
    size = size || 0.026;
    var geo = L.cyl(size, size, size * 0.8, 6);
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2;
      var b = L.mesh(geo, mat || L.mat('steelDark'),
        [Math.cos(a) * radius, y, Math.sin(a) * radius]);
      parent.add(b);
    }
  };

  /* 안전 스택 램프 */
  L.stackLight = function (on) {
    var g = new T.Group();
    var body = L.cylMesh(0.055, 0.06, 0.05, L.mat('blackOxide'), [0, 0.025, 0]);
    g.add(body);
    var pole = L.cylMesh(0.012, 0.012, 0.22, L.mat('steelDark'), [0, -0.11, 0]);
    g.add(pole);
    var l1 = L.cylMesh(0.05, 0.05, 0.06, L.mat(on ? 'red' : 'blackOxide'), [0, 0.075, 0], null, 12);
    var l2 = L.cylMesh(0.05, 0.05, 0.06, L.mat(on ? 'red' : 'amber'), [0, 0.145, 0], null, 12);
    var l3 = L.cylMesh(0.05, 0.05, 0.06, L.mat('green'), [0, 0.215, 0], null, 12);
    g.add(l1); g.add(l2); g.add(l3);
    g.userData.lamps = [l1, l2, l3];
    return g;
  };

  /* ───────────────────────────── 접지 그림자(contact shadow) ───────────────────────────── */
  var SHADOWTEX = null;
  L.shadowTex = function () {
    if (SHADOWTEX) return SHADOWTEX;
    var c = makeCanvas(256, 256), g = c.getContext('2d');
    var gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(0,0,0,0.95)');
    gr.addColorStop(0.40, 'rgba(0,0,0,0.62)');
    gr.addColorStop(0.72, 'rgba(0,0,0,0.20)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    var t = new T.CanvasTexture(c);
    t.anisotropy = 2;
    SHADOWTEX = t;
    return t;
  };
  var SHADOWMAT = {};
  L.shadowMat = function (opacity) {
    var k = String(opacity);
    if (SHADOWMAT[k]) return SHADOWMAT[k];
    var m = new T.MeshBasicMaterial({
      color: 0x05070a, map: L.shadowTex(), transparent: true,
      opacity: opacity == null ? 0.55 : opacity, depthWrite: false
    });
    SHADOWMAT[k] = m;
    return m;
  };
  /* 바닥에 눕는 그림자 한 장 (움직이는 물체에 붙일 때) */
  L.shadowDecal = function (w, d, opacity) {
    var m = new T.Mesh(new T.PlaneGeometry(w, d), L.shadowMat(opacity));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.02;
    m.renderOrder = 3;
    m.castShadow = false; m.receiveShadow = false;
    return m;
  };
  /* 정지물 그림자를 한 메시로 모아 드로우콜 1회로 그린다 */
  L.shadowBatch = function (opacity) {
    var items = [];
    var api = {
      add: function (x, z, w, d, rot) { items.push([x, z, w, d, rot || 0]); return api; },
      count: function () { return items.length; },
      build: function (parent, y) {
        if (!items.length) return null;
        y = y == null ? 0.02 : y;
        var n = items.length;
        var pos = new Float32Array(n * 4 * 3), uv = new Float32Array(n * 4 * 2), nor = new Float32Array(n * 4 * 3);
        var idx = (n * 6 > 65535) ? new Uint32Array(n * 6) : new Uint16Array(n * 6);
        for (var i = 0; i < n; i++) {
          var it = items[i], hw = it[2] / 2, hd = it[3] / 2;
          var ca = Math.cos(it[4]), sa = Math.sin(it[4]);
          var corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
          for (var c = 0; c < 4; c++) {
            var lx = corners[c][0], lz = corners[c][1];
            var vx = it[0] + lx * ca - lz * sa;
            var vz = it[1] + lx * sa + lz * ca;
            var o3 = (i * 4 + c) * 3, o2 = (i * 4 + c) * 2;
            pos[o3] = vx; pos[o3 + 1] = y; pos[o3 + 2] = vz;
            nor[o3] = 0; nor[o3 + 1] = 1; nor[o3 + 2] = 0;
            uv[o2] = c === 0 || c === 3 ? 0 : 1;
            uv[o2 + 1] = c < 2 ? 0 : 1;
          }
          var b = i * 4, q = i * 6;
          idx[q] = b; idx[q + 1] = b + 2; idx[q + 2] = b + 1;
          idx[q + 3] = b; idx[q + 4] = b + 3; idx[q + 5] = b + 2;
        }
        var geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
        geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
        geo.setIndex(new T.BufferAttribute(idx, 1));
        geo.computeBoundingSphere();
        var mesh = new T.Mesh(geo, L.shadowMat(opacity));
        mesh.renderOrder = 3;
        mesh.castShadow = false; mesh.receiveShadow = false;
        parent.add(mesh);
        return mesh;
      }
    };
    return api;
  };

  /* 바닥 오염/타이어 자국/그레이팅 같은 데칼 (투명 평면) */
  L.decal = function (tex, w, d, opt) {
    opt = opt || {};
    var m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({
      map: tex, transparent: true, opacity: opt.opacity == null ? 1 : opt.opacity,
      color: opt.color == null ? 0xffffff : opt.color,
      depthWrite: false, blending: opt.blend || T.NormalBlending
    }));
    m.rotation.x = -Math.PI / 2;
    if (opt.rot) m.rotation.z = opt.rot;
    m.position.set(opt.x || 0, opt.y == null ? 0.018 : opt.y, opt.z || 0);
    m.renderOrder = opt.order == null ? 2 : opt.order;
    m.castShadow = false; m.receiveShadow = false;
    return m;
  };

  /* ───────────────────────────── 정적 병합 ───────────────────────────── */
  function mergeGeos(items) {
    var total = 0, list = [];
    items.forEach(function (it) {
      var g = it.g.index ? it.g.toNonIndexed() : it.g.clone();
      g.applyMatrix4(it.m);
      if (!g.attributes.uv) {
        var n = g.attributes.position.count;
        g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2));
      }
      list.push(g); total += g.attributes.position.count;
    });
    var pos = new Float32Array(total * 3);
    var nor = new Float32Array(total * 3);
    var uv = new Float32Array(total * 2);
    var o3 = 0, o2 = 0;
    list.forEach(function (g) {
      pos.set(g.attributes.position.array, o3);
      nor.set(g.attributes.normal.array, o3);
      uv.set(g.attributes.uv.array, o2);
      o3 += g.attributes.position.count * 3;
      o2 += g.attributes.position.count * 2;
      g.dispose();
    });
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    out.computeBoundingSphere();
    return out;
  }

  /* 로봇 링크용 — 색을 버텍스 컬러로 구워 재질 1개로 병합(드로우콜 최소화).
     도장면 오렌지필 노멀 + 광택 도장 재질을 공유한다. */
  var RIGMAT = null;
  L.rigMat = function () {
    if (!RIGMAT) {
      RIGMAT = new T.MeshStandardMaterial({
        color: 0xffffff, vertexColors: true, metalness: 0.42, roughness: 0.34
      });
      RIGMAT.normalMap = L.tex('enamelN');
      RIGMAT.normalScale = new T.Vector2(0.35, 0.35);
      RIGMAT.userData.envI = 1.2;
      if (ENV) { RIGMAT.envMap = ENV; RIGMAT.envMapIntensity = 1.2; }
    }
    return RIGMAT;
  };
  L.mergeRigidColored = function (root) {
    root.updateMatrixWorld(true);
    var inv = new T.Matrix4().copy(root.matrixWorld).invert();
    var geos = [], total = 0;
    root.traverse(function (o) {
      if (!o.isMesh || o.isInstancedMesh || o.userData.keep) return;
      var m = o.material;
      if (!m || Array.isArray(m) || m.transparent) return;
      var g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      var n = g.attributes.position.count;
      var col = new Float32Array(n * 3);
      var c = m.color || { r: 0.7, g: 0.7, b: 0.7 };
      var er = 0, eg = 0, eb = 0;
      if (m.emissive) {
        var k = (m.emissiveIntensity == null ? 1 : m.emissiveIntensity) * 0.55;
        er = m.emissive.r * k; eg = m.emissive.g * k; eb = m.emissive.b * k;
      }
      for (var i = 0; i < n; i++) {
        col[i * 3] = Math.min(1, c.r + er);
        col[i * 3 + 1] = Math.min(1, c.g + eg);
        col[i * 3 + 2] = Math.min(1, c.b + eb);
      }
      g.setAttribute('color', new T.BufferAttribute(col, 3));
      if (!g.attributes.uv) {
        g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2));
      }
      geos.push(g); total += n;
    });
    if (!geos.length) return root;
    var pos = new Float32Array(total * 3), nor = new Float32Array(total * 3),
      uv = new Float32Array(total * 2), col2 = new Float32Array(total * 3);
    var o3 = 0, o2 = 0;
    geos.forEach(function (g) {
      pos.set(g.attributes.position.array, o3);
      nor.set(g.attributes.normal.array, o3);
      col2.set(g.attributes.color.array, o3);
      uv.set(g.attributes.uv.array, o2);
      o3 += g.attributes.position.count * 3;
      o2 += g.attributes.position.count * 2;
      g.dispose();
    });
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('color', new T.BufferAttribute(col2, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    out.computeBoundingSphere();
    var mesh = new T.Mesh(out, L.rigMat());
    mesh.castShadow = true; mesh.receiveShadow = true;
    /* 원본 제거 */
    var rm = [];
    root.traverse(function (o) { if (o.isMesh && !o.isInstancedMesh && !o.userData.keep) rm.push(o); });
    rm.forEach(function (o) { if (o.parent) o.parent.remove(o); });
    root.add(mesh);
    return root;
  };

  /* 그룹 하위의 정적 메시를 재질별로 병합한다.
     userData.keep 이 있는 메시(애니메이션 대상)는 그대로 둔다. */
  L.mergeByMaterial = function (root) {
    root.updateMatrixWorld(true);
    var inv = new T.Matrix4().copy(root.matrixWorld).invert();
    var buckets = new Map(), doomed = [];
    var kept = new Set();
    root.traverse(function (o) {
      if (o.userData && o.userData.keep) kept.add(o);
    });
    function underKept(o) {
      var p = o;
      while (p && p !== root) { if (kept.has(p)) return true; p = p.parent; }
      return false;
    }
    root.traverse(function (o) {
      if (!o.isMesh || o.isInstancedMesh) return;
      if (o.userData.keep || o.userData.noMerge) return;
      if (underKept(o)) return;
      var m = o.material;
      if (!m || Array.isArray(m) || m.transparent) return;
      var mm = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      var b = buckets.get(m);
      if (!b) { b = []; buckets.set(m, b); }
      b.push({ g: o.geometry, m: mm });
      doomed.push(o);
    });
    doomed.forEach(function (o) { if (o.parent) o.parent.remove(o); });
    if (root.userData.merged) root.userData.merged.forEach(function (m) { root.remove(m); });
    root.userData.merged = [];
    buckets.forEach(function (items, mat) {
      if (!items.length) return;
      var geo = items.length === 1 ? (function () {
        var g = items[0].g.clone(); g.applyMatrix4(items[0].m); return g;
      })() : mergeGeos(items);
      var mesh = new T.Mesh(geo, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.noMerge = true;
      root.add(mesh);
      root.userData.merged.push(mesh);
    });
    return root;
  };

  /* 배경 환경맵 — 공장 천장의 산업용 등기구가 금속에 또렷하게 반사되게.
     밝은 천장 스트립 + 어두운 벽 + 따뜻한 바닥 반사 + 라이트커튼의 호박색. */
  L.buildEnvMap = function (renderer) {
    var envScene = new T.Scene();
    var geo = new T.SphereGeometry(12, 32, 20);
    var col = [];
    var c = new T.Color();
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i) / 12;
      var t = (y + 1) / 2;
      var base = 0.018 + 0.075 * Math.pow(t, 2.4);
      c.setRGB(base * 0.86, base * 0.94, base * 1.12);
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    envScene.add(new T.Mesh(geo, new T.MeshBasicMaterial({ side: T.BackSide, vertexColors: true })));

    /* 천장 베이 등기구 (길게 늘어선 밝은 스트립) */
    for (var s = 0; s < 7; s++) {
      var strip = new T.Mesh(new T.PlaneGeometry(10, 1.0),
        new T.MeshBasicMaterial({ color: s % 3 === 1 ? 0xfff0d6 : 0xffffff }));
      strip.position.set(-8 + s * 2.7, 7.4, (s % 2 ? 3.6 : -2.4));
      strip.rotation.x = Math.PI / 2;
      envScene.add(strip);
      var strip2 = new T.Mesh(new T.PlaneGeometry(6, 0.5), new T.MeshBasicMaterial({ color: 0xd9e6ff }));
      strip2.position.set(-8 + s * 2.7, 7.2, (s % 2 ? 0.4 : 1.2));
      strip2.rotation.x = Math.PI / 2;
      envScene.add(strip2);
    }
    /* 벽면 채광창(차가운 하늘) */
    [[-11, 2.2, -4], [-11, 2.2, 4], [11, 2.0, 0]].forEach(function (p, i) {
      var win = new T.Mesh(new T.PlaneGeometry(7, 2.4), new T.MeshBasicMaterial({ color: 0x7ba6cc }));
      win.position.set(p[0], p[1], p[2]);
      win.rotation.y = p[0] < 0 ? Math.PI / 2 : -Math.PI / 2;
      envScene.add(win);
    });
    /* 라이트커튼 · 스택램프의 호박색 반사 */
    for (var a = 0; a < 5; a++) {
      var bar = new T.Mesh(new T.PlaneGeometry(0.26, 3.2), new T.MeshBasicMaterial({ color: 0xffb84a }));
      bar.position.set(-9 + a * 4.4, 1.9, a % 2 ? -5.4 : 5.4);
      envScene.add(bar);
    }
    /* 따뜻한 바닥 반사 */
    var warm = new T.Mesh(new T.CircleGeometry(11, 24), new T.MeshBasicMaterial({ color: 0x3a2c1c }));
    warm.rotation.x = -Math.PI / 2;
    warm.position.y = -6.5;
    envScene.add(warm);

    var pm = new T.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    var tex = pm.fromScene(envScene, 0.035).texture;
    pm.dispose();
    return tex;
  };

  L.THREE = T;
  return L;
})();
