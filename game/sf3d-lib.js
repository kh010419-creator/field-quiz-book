/* =============================================================================
   SMART FACTORY TYCOON v3.0 — 3D 공장 라이브러리 (Kroong Studio)
   -----------------------------------------------------------------------------
   · THREE.js r149 기반. 모든 형상은 둥근 모서리(bevel)·원통·튜브로 만든다.
   · 절차적 텍스처(콘크리트·안전줄눈·메쉬펜스·코덕트·조끼)를 캔버스로 생성.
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

  /* ───────────────────────────── 텍스처 ───────────────────────────── */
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

  var TEX = {};
  L.tex = function (name) {
    if (TEX[name]) return TEX[name];
    var t = null;
    if (name === 'concrete') {
      t = L.canvasTex(512, 512, function (g, w, h) {
        g.fillStyle = '#8b8e91'; g.fillRect(0, 0, w, h);
        var img = g.getImageData(0, 0, w, h), d = img.data;
        var r = L.rng(7);
        for (var i = 0; i < d.length; i += 4) {
          var n = (r() - 0.5) * 18;
          d[i] += n; d[i + 1] += n; d[i + 2] += n;
        }
        g.putImageData(img, 0, 0);
        /* 큰 얼룩 */
        for (var k = 0; k < 26; k++) {
          var x = r() * w, y = r() * h, rad = 20 + r() * 90;
          var gr = g.createRadialGradient(x, y, 0, x, y, rad);
          gr.addColorStop(0, 'rgba(20,22,25,' + (0.05 + r() * 0.08) + ')');
          gr.addColorStop(1, 'rgba(20,22,25,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
        }
        /* 시공 줄눈 */
        g.strokeStyle = 'rgba(40,44,48,.45)'; g.lineWidth = 2;
        for (var i2 = 0; i2 <= 4; i2++) {
          g.beginPath(); g.moveTo(i2 * 128, 0); g.lineTo(i2 * 128, h); g.stroke();
          g.beginPath(); g.moveTo(0, i2 * 128); g.lineTo(w, i2 * 128); g.stroke();
        }
        g.strokeStyle = 'rgba(220,226,232,.18)'; g.lineWidth = 1;
        for (var i3 = 0; i3 <= 4; i3++) {
          g.beginPath(); g.moveTo(i3 * 128 + 2, 0); g.lineTo(i3 * 128 + 2, h); g.stroke();
        }
      }, { repeat: [10, 8] });
    } else if (name === 'conduit') {
      t = L.canvasTex(64, 64, function (g, w, h) {
        g.fillStyle = '#14161a'; g.fillRect(0, 0, w, h);
        /* 튜브 길이(u) 방향으로 골이 반복되도록 세로 밴드 */
        for (var i = 0; i < 8; i++) {
          var x = i * 8;
          var gr = g.createLinearGradient(x, 0, x + 8, 0);
          gr.addColorStop(0, '#2f353d'); gr.addColorStop(0.45, '#0b0d10');
          gr.addColorStop(0.7, '#2a2f36'); gr.addColorStop(1, '#101216');
          g.fillStyle = gr; g.fillRect(x, 0, 8, h);
        }
      }, { repeat: [26, 1] });
    } else if (name === 'mesh') {
      t = L.canvasTex(64, 64, function (g, w, h) {
        g.clearRect(0, 0, w, h);
        g.strokeStyle = 'rgba(170,180,192,.85)'; g.lineWidth = 1.4;
        for (var i = 0; i <= 64; i += 16) {
          g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
          g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
        }
      }, { repeat: [1, 1] });
    } else if (name === 'vest') {
      t = L.canvasTex(128, 128, function (g, w, h) {
        g.fillStyle = '#e8551c'; g.fillRect(0, 0, w, h);
        /* 반사 밴드 */
        g.fillStyle = '#d6dde3';
        g.fillRect(0, h * 0.42, w, h * 0.10);
        g.fillRect(0, h * 0.66, w, h * 0.10);
        g.fillStyle = 'rgba(255,255,255,.35)';
        g.fillRect(0, h * 0.43, w, 2);
        g.fillRect(0, h * 0.67, w, 2);
        /* 지퍼 */
        g.fillStyle = '#2b2f33'; g.fillRect(w * 0.49, 0, 3, h);
      }, { repeat: [1, 1] });
    } else if (name === 'vestBlue') {
      t = L.canvasTex(128, 128, function (g, w, h) {
        g.fillStyle = '#1f6fd0'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#dfe6ed';
        g.fillRect(0, h * 0.42, w, h * 0.10);
        g.fillRect(0, h * 0.66, w, h * 0.10);
        g.fillStyle = 'rgba(255,255,255,.30)';
        g.fillRect(0, h * 0.43, w, 2);
        g.fillRect(0, h * 0.67, w, 2);
        g.fillStyle = '#25292e'; g.fillRect(w * 0.49, 0, 3, h);
      }, { repeat: [1, 1] });
    } else if (name === 'hazard') {
      t = L.canvasTex(128, 128, function (g, w, h) {
        g.fillStyle = '#e8b419'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#1a1c1f';
        for (var i = -8; i < 12; i++) {
          g.save(); g.translate(i * 24, 0); g.rotate(-0.6);
          g.fillRect(0, -40, 12, 220); g.restore();
        }
      }, { repeat: [1, 1] });
    } else if (name === 'stripe') {
      t = L.canvasTex(64, 64, function (g, w, h) {
        g.fillStyle = '#d9a317'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#202226';
        for (var i = -4; i < 8; i++) {
          g.save(); g.translate(i * 16, 0); g.rotate(-0.7);
          g.fillRect(0, -30, 7, 140); g.restore();
        }
      }, { repeat: [1, 1] });
    } else if (name === 'brushed') {
      t = L.canvasTex(256, 256, function (g, w, h) {
        g.fillStyle = '#8a8f96'; g.fillRect(0, 0, w, h);
        var r = L.rng(31);
        for (var i = 0; i < 2200; i++) {
          var y = r() * h, a = 0.04 + r() * 0.14;
          g.fillStyle = (r() > 0.5 ? 'rgba(255,255,255,' : 'rgba(20,24,30,') + a + ')';
          g.fillRect(0, y, w, 0.6 + r() * 1.2);
        }
      }, { repeat: [4, 4], srgb: false });
    } else if (name === 'wall') {
      t = L.canvasTex(256, 256, function (g, w, h) {
        g.fillStyle = '#5b6067'; g.fillRect(0, 0, w, h);
        for (var x = 0; x < w; x += 16) {
          var gr = g.createLinearGradient(x, 0, x + 16, 0);
          gr.addColorStop(0, 'rgba(255,255,255,.07)');
          gr.addColorStop(0.5, 'rgba(0,0,0,.16)');
          gr.addColorStop(1, 'rgba(255,255,255,.04)');
          g.fillStyle = gr; g.fillRect(x, 0, 16, h);
        }
        var r = L.rng(3);
        for (var i = 0; i < 60; i++) {
          g.fillStyle = 'rgba(30,32,36,' + (0.02 + r() * 0.07) + ')';
          g.fillRect(r() * w, r() * h, 6 + r() * 40, 1 + r() * 6);
        }
      }, { repeat: [6, 2] });
    } else if (name === 'sky') {
      t = L.canvasTex(256, 128, function (g, w, h) {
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
    TEX[name] = t;
    return t;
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
  var MAT = {};
  L.mat = function (name, opt) {
    if (!opt && MAT[name]) return MAT[name];
    opt = opt || {};
    var m;
    var std = { metalness: opt.metal == null ? 0.15 : opt.metal, roughness: opt.rough == null ? 0.6 : opt.rough };
    if (name === 'paintYellow') std = { color: 0xe8b31c, metalness: 0.25, roughness: 0.42 };
    else if (name === 'paintOrange') std = { color: 0xd65312, metalness: 0.3, roughness: 0.38 };
    else if (name === 'paintWhite') std = { color: 0x97a0a9, metalness: 0.25, roughness: 0.40 };
    else if (name === 'castIron') std = { color: 0x272a2e, metalness: 0.62, roughness: 0.66 };
    else if (name === 'steel') std = { color: 0x6e757e, metalness: 0.88, roughness: 0.34 };
    else if (name === 'steelDark') std = { color: 0x353b42, metalness: 0.85, roughness: 0.44 };
    else if (name === 'aluminum') std = { color: 0x9aa2ab, metalness: 0.94, roughness: 0.28 };
    else if (name === 'blackOxide') std = { color: 0x1c1f23, metalness: 0.7, roughness: 0.55 };
    else if (name === 'rubber') std = { color: 0x14161a, metalness: 0.05, roughness: 0.92 };
    else if (name === 'copper') std = { color: 0xb5643a, metalness: 1.0, roughness: 0.28 };
    else if (name === 'yellow') std = { color: 0xf2c12e, metalness: 0.2, roughness: 0.5 };
    else if (name === 'safetyYellow') std = { color: 0xf5c518, metalness: 0.15, roughness: 0.55 };
    else if (name === 'glass') std = { color: 0x9fd0e8, metalness: 0.1, roughness: 0.06, transparent: true, opacity: 0.22 };
    else if (name === 'window') std = { color: 0x6fa4c8, metalness: 0.4, roughness: 0.18, emissive: 0x2a4a66, emissiveIntensity: 0.5 };
    else if (name === 'skin') std = { color: 0xc99a72, metalness: 0.0, roughness: 0.78 };
    else if (name === 'hair') std = { color: 0x191a1c, metalness: 0.05, roughness: 0.85 };
    else if (name === 'denim') std = { color: 0x2d3a52, metalness: 0.05, roughness: 0.9 };
    else if (name === 'boot') std = { color: 0x23262a, metalness: 0.1, roughness: 0.8 };
    else if (name === 'panel') std = { color: 0xa9b0b8, metalness: 0.95, roughness: 0.26 };
    else if (name === 'panelDark') std = { color: 0x5f666e, metalness: 0.92, roughness: 0.34 };
    else if (name === 'concrete') std = { color: 0x3f444a, metalness: 0.05, roughness: 0.95 };
    else if (name === 'floorLine') std = { color: 0xe8b419, metalness: 0.1, roughness: 0.7 };
    else if (name === 'green') std = { color: 0x2bbf62, emissive: 0x0e5c2c, emissiveIntensity: 0.8 };
    else if (name === 'red') std = { color: 0xff3b3b, emissive: 0x6b0f0f, emissiveIntensity: 0.9 };
    else if (name === 'amber') std = { color: 0xffb020, emissive: 0x7a4a00, emissiveIntensity: 0.9 };
    else if (name === 'monitor') std = { color: 0x0a1626, metalness: 0.4, roughness: 0.25, emissive: 0x123a5c, emissiveIntensity: 0.7 };
    else if (name === 'conduitMat') std = { color: 0x181b20, metalness: 0.2, roughness: 0.78, map: L.tex('conduit') };
    else if (name === 'copperHot') std = { color: 0xffb066, metalness: 0.8, roughness: 0.3, emissive: 0xff5a10, emissiveIntensity: 0.55 };
    else if (name === 'hoseBlue') std = { color: 0x2f74d0, metalness: 0.2, roughness: 0.55 };
    else if (name === 'vestOrange') std = { color: 0xe8551c, metalness: 0.05, roughness: 0.82 };
    else if (name === 'reflective') std = { color: 0xdfe6ed, metalness: 0.65, roughness: 0.32 };
    else if (name === 'weldMark') std = { color: 0xa8905f, metalness: 0.85, roughness: 0.42 };
    else if (name === 'glowWhite') std = { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 1 };
    else if (name === 'meshMat') std = { color: 0x3f464e, metalness: 0.6, roughness: 0.5, map: L.tex('mesh'), transparent: true, opacity: 0.62, depthWrite: false, side: T.DoubleSide };
    else if (name === 'curtainGlow') std = { color: 0xffcf6a, emissive: 0xffb020, emissiveIntensity: 1.3, roughness: 0.5 };
    else if (name === 'curtainBeam') std = { color: 0xffcc66, emissive: 0xffa020, emissiveIntensity: 0.25, transparent: true, opacity: 0.07, side: T.DoubleSide, depthWrite: false };
    else if (name === 'ledStrip') std = { color: 0x2fd8ff, emissive: 0x1fb8e8, emissiveIntensity: 1.5, roughness: 0.4 };
    else if (name === 'glassLens') std = { color: 0x0a1622, metalness: 0.9, roughness: 0.12 };
    else if (name === 'ringLight') std = { color: 0xf4f8ff, emissive: 0xeaf2ff, emissiveIntensity: 1.7, roughness: 0.6 };
    else if (name === 'glassDark') std = { color: 0x101820, metalness: 0.6, roughness: 0.15, transparent: true, opacity: 0.55 };
    else if (name === 'wallMat') std = { color: 0x666d75, metalness: 0.25, roughness: 0.82, map: L.tex('wall') };
    else if (name === 'wood') std = { color: 0x8b6a45, metalness: 0.0, roughness: 0.92 };
    else if (name === 'drumBlue') std = { color: 0x2a5f96, metalness: 0.35, roughness: 0.5 };
    else if (name === 'drumRed') std = { color: 0x9e2b22, metalness: 0.35, roughness: 0.5 };
    else if (name === 'coneOrange') std = { color: 0xe8581c, metalness: 0.1, roughness: 0.6 };

    m = new T.MeshStandardMaterial(std);
    if (std.map) m.map = std.map;
    if (opt.map) { m.map = opt.map; m.map.encoding = T.sRGBEncoding; }
    if (opt.roughMap) m.roughnessMap = opt.roughMap;
    if (opt.emissive != null) { m.emissive = new T.Color(opt.emissive); m.emissiveIntensity = opt.ei == null ? 1 : opt.ei; }
    if (opt.side) m.side = opt.side;
    if (opt.alphaTest) { m.alphaTest = opt.alphaTest; m.transparent = false; }
    if (opt.env) m.envMapIntensity = opt.env;
    m.name = name;
    if (ENV) { m.envMap = ENV; m.envMapIntensity = 0.25; }
    if (!opt) MAT[name] = m;
    return m;
  };
  var ENV = null;
  L.matEnv = function () { return L.mat('steel').envMapIntensity; };
  L.setEnv = function (env) {
    ENV = env;
    Object.keys(MAT).forEach(function (k) {
      MAT[k].envMap = env;
      if (MAT[k].envMapIntensity === 1) MAT[k].envMapIntensity = 0.25;
      MAT[k].needsUpdate = true;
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

  /* 로봇 링크용 — 색을 버텍스 컬러로 구워 재질 1개로 병합 (드로우콜 최소화) */
  var RIGMAT = null;
  L.rigMat = function () {
    if (!RIGMAT) {
      RIGMAT = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.45 });
      if (ENV) { RIGMAT.envMap = ENV; RIGMAT.envMapIntensity = 0.5; }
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

  /* 배경 환경맵 — 공장 천장의 밝은 등기구가 금속에 반사되게 */
  L.buildEnvMap = function (renderer) {
    var envScene = new T.Scene();
    var geo = new T.SphereGeometry(10, 24, 16);
    var mat = new T.MeshBasicMaterial({ side: T.BackSide, vertexColors: true });
    var col = [];
    var c = new T.Color();
    geo.attributes.position.array.forEach(function (v, i, arr) {
      if (i % 3 !== 1) return;
      var y = v / 10;
      var t = (y + 1) / 2;
      c.setRGB(L.lerp(0.06, 0.5, Math.pow(t, 1.4)), L.lerp(0.07, 0.55, Math.pow(t, 1.4)), L.lerp(0.09, 0.6, Math.pow(t, 1.4)));
      col.push(c.r, c.g, c.b);
    });
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    envScene.add(new T.Mesh(geo, mat));
    /* 천장 등기구 */
    for (var i = 0; i < 4; i++) {
      var p = new T.Mesh(new T.PlaneGeometry(7, 0.8), new T.MeshBasicMaterial({ color: 0xffffff }));
      p.position.set(-4 + i * 2.6, 3.2, -3 + (i % 2) * 6);
      p.rotation.x = Math.PI / 2;
      envScene.add(p);
    }
    var warm = new T.Mesh(new T.PlaneGeometry(5, 2), new T.MeshBasicMaterial({ color: 0xffd9a0 }));
    warm.position.set(0, -3.4, 5); envScene.add(warm);
    var pm = new T.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    var tex = pm.fromScene(envScene, 0.06).texture;
    pm.dispose();
    return tex;
  };

  L.THREE = T;
  return L;
})();
