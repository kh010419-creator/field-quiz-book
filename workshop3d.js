/* =======================================================================
   🏭 실시간 3D 스마트 팩토리 — 차체 → 도장 → 의장 3공정 라인
   three.js 는 vendor/three.min.js 로컬 번들(전역 THREE)을 쓴다.
   외부 CDN·CSP 위반·오프라인 문제를 피하려고 저장소 안에서만 불러온다.

   바깥(app.js)에 주는 것
     FQB3D.ok                      WebGL 사용 가능 여부
     FQB3D.mount(canvas, cfg)      컨트롤러
        cfg = { gear:{slot:itemId}, mode:'auto'|'alarm'|'teach',
                onItem(id), onSlot(slotId), onMode?(m) }
        ctl.setGear(gear) · setMode(m) · view('full'|'body'|'paint'|'asm')
        ctl.reset() · zoom(d) · resize() · resume() · pause() · pop(slot) · dispose()
     FQB3D.snapshot(gear, mode)    티어 화면 카드용 정지 화면(data URL)
     FQB3D.slots                   슬롯 정의(공정·이름 키)

   설계 원칙
     - 그리기 호출을 아끼려고 조각은 재질 단위로 합쳐(merge) 메시 하나로 만든다.
     - 그림자는 그림자맵 대신 접지 그림자(radial gradient)만 쓴다 — 폰에서 60fps.
     - 화면 밖·백그라운드에서는 rAF를 멈춘다.
     - 해상도는 기기 dpr을 2 이하로 두고, 느려지면 스스로 낮춘다.
   ======================================================================= */
(function () {
  'use strict';
  var T = window.THREE;
  if (!T) {
    window.FQB3D = { ok: false, mount: function () { return null; }, snapshot: function () { return ''; }, slots: {} };
    return;
  }
  if (T.ColorManagement) {
    if ('enabled' in T.ColorManagement) T.ColorManagement.enabled = true;
    else T.ColorManagement.legacyMode = false;
  }

  var VERSION = 'ws3d-1';
  var D2R = Math.PI / 180;

  /* ---------- WebGL 지원 확인 ---------- */
  function webglOK() {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return false;
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 색 ---------- */
  var C = {
    floor: '#b7bcc4', floorLine: '#d8dce2', wall: '#d7dbe1', wallDark: '#b0b6bf',
    steel: '#a9b1bc', steelDark: '#79828f', steelLight: '#cfd6df',
    dark: '#242a33', darker: '#161a21', black: '#0d1015',
    orange: '#ef6c1a', orange2: '#f79144', white: '#eef1f5',
    yellow: '#e8b420', blue: '#2563eb', red: '#d9382c', green: '#1f9d55',
    glass: '#bfe2ff', rubber: '#1a1d23', gold: '#d3a02a', copper: '#b4713a',
    booth: '#e9eef4', boothBlue: '#2f6fb5'
  };

  /* ---------- 작은 유틸 ---------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  var _o = new T.Object3D();
  function M(x, y, z, rx, ry, rz, sx, sy, sz) {
    _o.position.set(x || 0, y || 0, z || 0);
    _o.rotation.set(rx || 0, ry || 0, rz || 0);
    _o.scale.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    _o.updateMatrix();
    return _o.matrix.clone();
  }

  /* ---------- 지오메트리 합치기 (그리기 호출 절약) ---------- */
  function mergeGeoms(list) {
    var total = 0, i, g;
    for (i = 0; i < list.length; i++) total += list[i].attributes.position.count;
    var pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
    var uv = new Float32Array(total * 2), col = new Float32Array(total * 3), o = 0;
    for (i = 0; i < list.length; i++) {
      g = list[i];
      pos.set(g.attributes.position.array, o * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
      col.set(g.attributes.color.array, o * 3);
      o += g.attributes.position.count;
      g.dispose();
    }
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    out.setAttribute('color', new T.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }

  function MB(matKey) { this.g = []; this.k = matKey || 'metal'; }
  MB.prototype.add = function (geo, color, m) {
    var g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g.applyMatrix4(m);
    var n = g.attributes.position.count, arr = new Float32Array(n * 3);
    var c = new T.Color(color);
    for (var i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new T.BufferAttribute(arr, 3));
    if (!g.attributes.uv) {
      var u = new Float32Array(n * 2);
      g.setAttribute('uv', new T.BufferAttribute(u, 2));
    }
    this.g.push(g);
    return this;
  };
  MB.prototype.box = function (w, h, d, color, x, y, z, rx, ry, rz) {
    return this.add(new T.BoxGeometry(w, h, d), color, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.cyl = function (rt, rb, h, seg, color, x, y, z, rx, ry, rz) {
    return this.add(new T.CylinderGeometry(rt, rb, h, seg || 16), color, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.sph = function (r, color, x, y, z, sx, sy, sz) {
    return this.add(new T.SphereGeometry(r, 14, 10), color, M(x, y, z, 0, 0, 0, sx, sy, sz));
  };
  MB.prototype.cone = function (r, h, seg, color, x, y, z, rx, ry, rz) {
    return this.add(new T.ConeGeometry(r, h, seg || 14), color, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.torus = function (r, tube, color, x, y, z, rx, ry, rz) {
    return this.add(new T.TorusGeometry(r, tube, 8, 20), color, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.build = function (mats, opts) {
    if (!this.g.length) return null;
    var geo = mergeGeoms(this.g);
    var mat = mats[this.k] || mats.metal;
    var mesh = new T.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    if (opts && opts.noPick !== true) mesh.userData.pick = 1;
    return mesh;
  };

  /* ---------- 캔버스 텍스처 ---------- */
  function cv(w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    return c;
  }
  function tex(canvas, rx, ry) {
    var t = new T.CanvasTexture(canvas);
    t.encoding = T.sRGBEncoding;
    t.anisotropy = 4;
    if (rx || ry) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); }
    return t;
  }
  var TEX = {};
  function floorTexture() {
    if (TEX.floor) return TEX.floor;
    var c = cv(256, 256), x = c.getContext('2d');
    x.fillStyle = '#7d848e'; x.fillRect(0, 0, 256, 256);
    var i, k;
    for (i = 0; i < 2600; i++) {
      k = Math.random();
      x.fillStyle = 'rgba(' + (k > .5 ? '255,255,255' : '90,96,106') + ',' + (0.03 + Math.random() * 0.06).toFixed(3) + ')';
      x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    for (i = 0; i < 5; i++) {
      var gx = Math.random() * 256, gy = Math.random() * 256, gr = 30 + Math.random() * 60;
      var g = x.createRadialGradient(gx, gy, 0, gx, gy, gr);
      g.addColorStop(0, 'rgba(120,126,136,.10)'); g.addColorStop(1, 'rgba(120,126,136,0)');
      x.fillStyle = g; x.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    TEX.floor = tex(c, 12, 5);
    return TEX.floor;
  }
  function hazardTexture() {
    if (TEX.hazard) return TEX.hazard;
    var c = cv(64, 64), x = c.getContext('2d');
    x.fillStyle = '#e8b420'; x.fillRect(0, 0, 64, 64);
    x.strokeStyle = '#22262d'; x.lineWidth = 14;
    for (var i = -64; i < 128; i += 32) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.stroke();
    }
    TEX.hazard = tex(c, 6, 1);
    return TEX.hazard;
  }
  function fenceTexture() {
    if (TEX.fence) return TEX.fence;
    var c = cv(64, 64), x = c.getContext('2d');
    x.clearRect(0, 0, 64, 64);
    x.strokeStyle = 'rgba(150,160,172,.85)'; x.lineWidth = 2.2;
    for (var i = -64; i < 128; i += 16) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.stroke();
      x.beginPath(); x.moveTo(i + 64, 0); x.lineTo(i, 64); x.stroke();
    }
    TEX.fence = tex(c, 1, 1);
    return TEX.fence;
  }
  function shadowTexture() {
    if (TEX.shadow) return TEX.shadow;
    var c = cv(128, 128), x = c.getContext('2d');
    var g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,.72)');
    g.addColorStop(0.45, 'rgba(0,0,0,.42)');
    g.addColorStop(0.78, 'rgba(0,0,0,.13)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    var t = new T.CanvasTexture(c);
    TEX.shadow = t;
    return t;
  }
  function plusTexture() {
    if (TEX.plus) return TEX.plus;
    var c = cv(128, 128), x = c.getContext('2d');
    x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2);
    x.fillStyle = 'rgba(11,20,32,.55)'; x.fill();
    x.lineWidth = 4; x.strokeStyle = 'rgba(255,255,255,.92)'; x.stroke();
    x.lineWidth = 9; x.strokeStyle = '#ffffff'; x.lineCap = 'round';
    x.beginPath(); x.moveTo(64, 38); x.lineTo(64, 90); x.moveTo(38, 64); x.lineTo(90, 64); x.stroke();
    TEX.plus = tex(c);
    return TEX.plus;
  }
  function signTexture(num, color) {
    var key = 'sign' + num;
    if (TEX[key]) return TEX[key];
    var c = cv(256, 128), x = c.getContext('2d');
    x.fillStyle = '#171b22'; x.fillRect(0, 0, 256, 128);
    x.fillStyle = color; x.fillRect(0, 0, 256, 16);
    x.fillStyle = '#f2f5f9'; x.font = '800 74px Arial, sans-serif';
    x.textAlign = 'left'; x.textBaseline = 'middle';
    x.fillText(String(num), 24, 74);
    x.fillStyle = 'rgba(255,255,255,.28)';
    for (var i = 0; i < 3; i++) x.fillRect(150, 46 + i * 20, 80, 7);
    TEX[key] = tex(c);
    return TEX[key];
  }
  function screenTexture(kind) {
    var key = 'scr' + kind;
    if (TEX[key]) return TEX[key];
    var c = cv(256, 160), x = c.getContext('2d');
    var col = kind === 'alarm' ? '#e0382c' : (kind === 'teach' ? '#e0a41e' : '#22a06b');
    x.fillStyle = '#0d1117'; x.fillRect(0, 0, 256, 160);
    x.fillStyle = '#141b24'; x.fillRect(8, 8, 240, 30);
    x.fillStyle = col; x.fillRect(8, 8, 6, 30);
    x.fillStyle = col; x.font = '700 20px Arial'; x.textBaseline = 'middle';
    x.fillText(kind === 'alarm' ? 'ALARM' : (kind === 'teach' ? 'TEACH' : 'AUTO'), 24, 23);
    x.fillStyle = '#5f6b7a'; x.font = '700 13px Arial';
    x.fillText('LINE 01', 186, 23);
    for (var i = 0; i < 7; i++) {
      var h = 16 + Math.random() * 54;
      x.fillStyle = i === 6 ? col : 'rgba(120,190,255,.55)';
      x.fillRect(18 + i * 32, 148 - h, 18, h);
    }
    x.fillStyle = '#8fa0b4'; x.font = '700 13px Arial';
    x.fillText(kind === 'alarm' ? 'STOP' : (kind === 'teach' ? 'SLOW' : 'RUN'), 200, 138);
    TEX[key] = tex(c);
    return TEX[key];
  }
  function nozzleTexture() {
    if (TEX.nozzle) return TEX.nozzle;
    var c = cv(64, 64), x = c.getContext('2d');
    var g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,.95)');
    g.addColorStop(0.4, 'rgba(180,225,255,.5)');
    g.addColorStop(1, 'rgba(160,210,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    TEX.nozzle = new T.CanvasTexture(c);
    return TEX.nozzle;
  }

  /* ---------- 재질 (장면마다 공유) ---------- */
  function makeMaterials(env) {
    var m = {};
    m.metal = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.72, roughness: 0.38, envMap: env, envMapIntensity: 0.85 });
    m.matte = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.08, roughness: 0.82, envMap: env, envMapIntensity: 0.4 });
    m.plastic = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.55, envMap: env, envMapIntensity: 0.6 });
    m.floor = new T.MeshStandardMaterial({ map: floorTexture(), color: '#e2e6ec', roughness: 0.9, metalness: 0.05, envMap: env, envMapIntensity: 0.28 });
    m.wall = new T.MeshStandardMaterial({ color: C.wall, roughness: 0.94, metalness: 0.02, envMap: env, envMapIntensity: 0.22 });
    m.hazard = new T.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.8, metalness: 0.05 });
    m.fence = new T.MeshStandardMaterial({
      map: fenceTexture(), color: '#9aa4b1', transparent: true, alphaTest: 0.12,
      side: T.DoubleSide, metalness: 0.6, roughness: 0.5, envMap: env, envMapIntensity: 0.5
    });
    m.glass = new T.MeshStandardMaterial({
      color: C.glass, transparent: true, opacity: 0.16, metalness: 0.2,
      roughness: 0.06, side: T.DoubleSide, envMap: env, envMapIntensity: 1.1, depthWrite: false
    });
    m.shadow = new T.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.55 });
    m.screenAuto = new T.MeshBasicMaterial({ map: screenTexture('auto') });
    m.screenAlarm = new T.MeshBasicMaterial({ map: screenTexture('alarm') });
    m.screenTeach = new T.MeshBasicMaterial({ map: screenTexture('teach') });
    m.plus = new T.SpriteMaterial({ map: plusTexture(), transparent: true, depthWrite: false });
    m.nozzle = new T.SpriteMaterial({ map: nozzleTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    return m;
  }

  /* ---------- 접지 그림자 ---------- */
  function blob(w, d, op) {
    var g = new T.PlaneGeometry(w, d);
    var mat = new T.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: op == null ? 0.55 : op });
    var m = new T.Mesh(g, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.012;
    m.renderOrder = 2;
    return m;
  }

  /* ======================= 로봇 (6축 관절) ======================= */
  function makeRobot(mats, kind) {
    var root = new T.Group();
    var dark = new MB('metal'), shell = new MB('plastic');
    /* 베이스 */
    dark.cyl(0.55, 0.62, 0.12, 20, C.dark, 0, 0.06, 0);
    dark.cyl(0.44, 0.5, 0.1, 20, C.steelDark, 0, 0.16, 0);
    var baseMesh = dark.build(mats);
    var base2 = shell.build(mats);
    root.add(baseMesh); if (base2) root.add(base2);

    /* J1 — 회전 */
    var j1 = new T.Group(); j1.position.y = 0.2; root.add(j1);
    var b1 = new MB('plastic'), d1 = new MB('metal');
    b1.cyl(0.34, 0.38, 0.42, 20, C.white, 0, 0.21, 0);
    b1.cyl(0.37, 0.37, 0.07, 20, C.orange, 0, 0.4, 0);
    d1.box(0.5, 0.3, 0.44, C.dark, 0, 0.58, 0);
    d1.cyl(0.16, 0.16, 0.52, 14, C.steelDark, 0, 0.58, 0, 0, 0, Math.PI / 2);
    var m1a = b1.build(mats), m1b = d1.build(mats);
    j1.add(m1b); j1.add(m1a);

    /* J2 — 어깨 */
    var j2 = new T.Group(); j2.position.y = 0.58; j1.add(j2);
    var b2 = new MB('plastic'), d2 = new MB('metal');
    b2.box(0.34, 0.86, 0.38, C.orange, 0, 0.43, 0);
    b2.box(0.36, 0.24, 0.4, C.orange2, 0, 0.18, 0);
    d2.cyl(0.15, 0.15, 0.36, 14, C.steelDark, 0, 0, 0, 0, 0, Math.PI / 2);
    d2.cyl(0.14, 0.14, 0.34, 14, C.dark, 0, 0.86, 0, 0, 0, Math.PI / 2);
    var m2a = b2.build(mats), m2b = d2.build(mats);
    j2.add(m2b); j2.add(m2a);

    /* J3 — 팔꿈치 */
    var j3 = new T.Group(); j3.position.y = 0.86; j2.add(j3);
    var b3 = new MB('plastic'), d3 = new MB('metal');
    b3.box(0.25, 0.72, 0.3, C.white, 0, 0.36, 0);
    b3.box(0.28, 0.14, 0.34, C.orange2, 0, 0.56, 0);
    d3.cyl(0.12, 0.12, 0.28, 12, C.dark, 0, 0.72, 0, 0, 0, Math.PI / 2);
    d3.cyl(0.09, 0.11, 0.16, 12, C.steelDark, 0, 0.79, 0);
    var m3a = b3.build(mats), m3b = d3.build(mats);
    j3.add(m3b); j3.add(m3a);

    /* J4 — 손목 */
    var j4 = new T.Group(); j4.position.y = 0.8; j3.add(j4);
    var b4 = new MB('plastic'), d4 = new MB('metal');
    d4.cyl(0.1, 0.1, 0.18, 12, C.steelDark, 0, 0.05, 0);
    b4.cyl(0.085, 0.085, 0.1, 12, C.dark, 0, 0.16, 0);
    var tipY = 0.2;
    if (kind === 'weld') {
      d4.box(0.14, 0.1, 0.14, C.dark, 0, 0.22, 0);
      d4.box(0.07, 0.34, 0.07, C.copper, 0, 0.38, 0.02);
      d4.box(0.05, 0.1, 0.05, C.copper, 0, 0.56, 0.06);
      d4.box(0.05, 0.1, 0.05, C.copper, 0, 0.56, -0.06);
      tipY = 0.6;
    } else if (kind === 'spray') {
      d4.cone(0.16, 0.2, 14, C.steelLight, 0, 0.26, 0, Math.PI, 0, 0);
      d4.cyl(0.06, 0.12, 0.08, 12, C.orange, 0, 0.38, 0);
      tipY = 0.42;
    } else {
      d4.box(0.2, 0.12, 0.16, C.dark, 0, 0.24, 0);
      d4.box(0.05, 0.2, 0.06, C.steelLight, 0.07, 0.36, 0);
      d4.box(0.05, 0.2, 0.06, C.steelLight, -0.07, 0.36, 0);
      tipY = 0.44;
    }
    var m4a = b4.build(mats), m4b = d4.build(mats);
    j4.add(m4b); j4.add(m4a);

    /* 용접 불꽃 / 도장 안개 — 작은 스프라이트 하나로 값싸게 */
    var fx = null;
    if (kind === 'weld') {
      fx = new T.Sprite(new T.SpriteMaterial({ map: nozzleTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: 0xffe6a8 }));
      fx.scale.setScalar(0.5);
      fx.position.set(0, tipY + 0.06, 0.06);
      j4.add(fx);
    } else if (kind === 'spray') {
      fx = new T.Sprite(new T.SpriteMaterial({ map: nozzleTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: 0xbfe3ff }));
      fx.scale.setScalar(0.85);
      fx.position.set(0, tipY + 0.16, 0);
      j4.add(fx);
    }

    root.scale.setScalar(0.92);
    var joints = { j1: j1, j2: j2, j3: j3, j4: j4 };
    var pose = { a1: 0, a2: -0.3, a3: 0.85, a4: 0 };
    var cur = { a1: 0, a2: -0.3, a3: 0.85, a4: 0 };
    var phase = Math.random() * 6.28;
    var kindFactor = kind === 'spray' ? 1.15 : (kind === 'asm' ? 0.85 : 1);
    var cycle = 0;

    return {
      group: root,
      tip: fx,
      joints: joints,
      cycle: function () { cycle = 1; },
      update: function (t, dt, mode) {
        var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.28 : 1);
        var boost = 1 + cycle * 2.2;
        var tt = (t * sp * boost) + phase;
        if (mode === 'alarm') {
          pose.a1 = 0.35; pose.a2 = -0.15; pose.a3 = 1.0; pose.a4 = 0;
        } else if (kind === 'weld') {
          pose.a1 = 0.55 * Math.sin(tt * 0.75) + 0.15 * Math.sin(tt * 2.1);
          pose.a2 = -0.42 + 0.3 * Math.sin(tt * 0.95 + 1.1);
          pose.a3 = 0.95 + 0.34 * Math.sin(tt * 1.3 + 0.4) * kindFactor;
          pose.a4 = 0.6 * Math.sin(tt * 1.7);
        } else if (kind === 'spray') {
          pose.a1 = 0.95 * Math.sin(tt * 0.55);
          pose.a2 = -0.28 + 0.16 * Math.sin(tt * 0.9);
          pose.a3 = 0.8 + 0.22 * Math.sin(tt * 0.7 + 0.8);
          pose.a4 = 0.9 * Math.sin(tt * 0.45);
        } else {
          pose.a1 = 0.85 * Math.sin(tt * 0.7);
          pose.a2 = -0.5 + 0.38 * Math.sin(tt * 0.85 + 0.6);
          pose.a3 = 1.05 + 0.3 * Math.sin(tt * 1.05);
          pose.a4 = 0.5 * Math.sin(tt * 0.9);
        }
        var k = Math.min(1, dt * 7);
        for (var key in pose) cur[key] += (pose[key] - cur[key]) * k;
        j1.rotation.y = cur.a1;
        j2.rotation.x = cur.a2;
        j3.rotation.x = cur.a3;
        j4.rotation.y = cur.a4;
        if (cycle > 0) cycle = Math.max(0, cycle - dt * 0.75);
        if (fx) {
          if (kind === 'weld') {
            var on = mode !== 'alarm' && (Math.sin(t * 9 + phase * 3) > 0.55 || cycle > 0.05);
            fx.visible = on;
            fx.material.opacity = on ? 0.75 + Math.random() * 0.25 : 0;
            fx.scale.setScalar(on ? 0.32 + Math.random() * 0.3 : 0.1);
          } else {
            fx.visible = mode !== 'alarm';
            fx.material.opacity = mode === 'teach' ? 0.25 : 0.55;
            fx.scale.setScalar(0.7 + Math.sin(t * 5 + phase) * 0.12);
          }
        }
      }
    };
  }

  /* ======================= 자동차 (차체 → 도색 → 완성) ======================= */
  var CAR_COLORS = ['#cf3a30', '#2f6fd0', '#eef1f5', '#20293a', '#9aa4b1', '#1f9d55', '#e0a41e'];
  var CAR_PROFILE = [
    [-2.15, 0.34], [-2.13, 0.70], [-1.96, 0.80], [-1.30, 0.86],
    [-0.95, 1.16], [-0.35, 1.36], [0.55, 1.36], [0.95, 1.12],
    [1.35, 0.94], [1.96, 0.86], [2.13, 0.66], [2.15, 0.34]
  ];
  function carShape() {
    var s = new T.Shape();
    s.moveTo(CAR_PROFILE[0][0], CAR_PROFILE[0][1]);
    for (var i = 1; i < CAR_PROFILE.length; i++) s.lineTo(CAR_PROFILE[i][0], CAR_PROFILE[i][1]);
    s.lineTo(2.15, 0.2); s.lineTo(-2.15, 0.2); s.closePath();
    return s;
  }
  function makeCar(mats, colorHex) {
    var g = new T.Group();

    /* 스키드 + 차체 프레임(은색 철판) */
    var fr = new MB('metal');
    fr.box(2.5, 0.1, 1.95, C.dark, 0, 0.05, 0);
    fr.box(2.2, 0.06, 0.16, C.steelDark, 0, 0.11, 0.82);
    fr.box(2.2, 0.06, 0.16, C.steelDark, 0, 0.11, -0.82);
    fr.box(4.3, 0.06, 1.5, C.steel, 0, 0.38, 0);
    var i, a, b, dx, dy, len, ang;
    for (var side = -1; side <= 1; side += 2) {
      for (i = 0; i < CAR_PROFILE.length - 1; i++) {
        a = CAR_PROFILE[i]; b = CAR_PROFILE[i + 1];
        dx = b[0] - a[0]; dy = b[1] - a[1];
        len = Math.sqrt(dx * dx + dy * dy);
        ang = Math.atan2(dy, dx);
        fr.box(len, 0.062, 0.062, '#c6ccd6', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, side * 0.78, 0, 0, ang);
      }
      fr.box(4.3, 0.09, 0.07, '#c6ccd6', 0, 0.36, side * 0.78);
      fr.cyl(0.11, 0.11, 0.22, 10, C.steelDark, 1.5, 0.78, side * 0.5);
    }
    fr.box(0.07, 0.07, 1.56, '#c6ccd6', -0.35, 1.36, 0);
    fr.box(0.07, 0.07, 1.56, '#c6ccd6', 0.55, 1.36, 0);
    fr.box(0.07, 0.3, 1.56, '#c6ccd6', 2.1, 0.62, 0);
    fr.box(0.07, 0.3, 1.56, '#c6ccd6', -2.1, 0.62, 0);
    var frame = fr.build(mats);

    /* 아래 차체(보닛·트렁크·도어) — 은색 철판에서 도색으로 */
    var panelMat = new T.MeshStandardMaterial({ color: new T.Color('#b9bfc8'), metalness: 0.62, roughness: 0.26, envMap: mats.metal.envMap, envMapIntensity: 1.0 });
    var LOW = [[-2.15, 0.34], [-2.13, 0.70], [-1.96, 0.80], [-1.30, 0.86], [-0.95, 0.91],
      [0.95, 0.91], [1.35, 0.88], [1.96, 0.82], [2.13, 0.66], [2.15, 0.34]];
    var sh = new T.Shape();
    sh.moveTo(LOW[0][0], LOW[0][1]);
    for (i = 1; i < LOW.length; i++) sh.lineTo(LOW[i][0], LOW[i][1]);
    sh.lineTo(2.15, 0.2); sh.lineTo(-2.15, 0.2); sh.closePath();
    var pg = new T.ExtrudeGeometry(sh, { depth: 1.54, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, steps: 1 });
    pg.translate(0, 0, -0.77);
    var pp = pg.attributes.position;
    for (var vi = 0; vi < pp.count; vi++) {
      var vy = pp.getY(vi);
      var k2 = Math.min(1, Math.max(0, (0.6 - vy) / 0.4));
      pp.setZ(vi, pp.getZ(vi) * (1 - 0.07 * k2));
      pp.setX(vi, pp.getX(vi) * (1 - 0.015 * k2));
    }
    pg.computeVertexNormals();
    var panels = new T.Mesh(pg, panelMat);

    /* 유리 캐빈 — 위로 갈수록 좁아지고 앞뒤로 기운 상자 */
    var cg = new T.BoxGeometry(1.84, 0.46, 1.42, 1, 1, 1);
    var cp = cg.attributes.position;
    for (var ci = 0; ci < cp.count; ci++) {
      var cx = cp.getX(ci), cy = cp.getY(ci), cz = cp.getZ(ci);
      if (cy > 0) {
        cz *= 0.78;
        cx = cx > 0 ? cx - 0.34 : cx + 0.16;
      }
      cp.setXYZ(ci, cx, cy, cz);
    }
    cg.computeVertexNormals();
    var cabin = new T.Mesh(cg, new T.MeshStandardMaterial({ color: '#1b2735', metalness: 0.9, roughness: 0.08, envMap: mats.metal.envMap, envMapIntensity: 1.35 }));
    cabin.position.set(-0.05, 1.14, 0);

    /* 지붕 — 차체 색을 입는 얇은 판 */
    var rg = new T.BoxGeometry(1.34, 0.04, 1.14);
    var roof = new T.Mesh(rg, panelMat);
    roof.position.set(-0.09, 1.362, 0);

    /* A·B·C 필러 — 차체 색 얇은 기둥 */
    var pil = new MB('plastic');
    pil.box(0.07, 0.46, 0.07, '#b9bfc8', 0.62, 1.14, 0.66, 0, 0, 0.5);
    pil.box(0.07, 0.46, 0.07, '#b9bfc8', 0.62, 1.14, -0.66, 0, 0, 0.5);
    pil.box(0.07, 0.46, 0.07, '#b9bfc8', -0.62, 1.14, 0.66, 0, 0, -0.28);
    pil.box(0.07, 0.46, 0.07, '#b9bfc8', -0.62, 1.14, -0.66, 0, 0, -0.28);
    pil.box(0.06, 0.46, 0.06, '#b9bfc8', -0.1, 1.14, 0.7);
    pil.box(0.06, 0.46, 0.06, '#b9bfc8', -0.1, 1.14, -0.7);
    var pillars = pil.build(mats);

    /* 바퀴 */
    var wm = new MB('plastic');
    var wp = [[1.34, 0.8], [1.34, -0.8], [-1.34, 0.8], [-1.34, -0.8]];
    for (i = 0; i < 4; i++) {
      wm.cyl(0.35, 0.35, 0.26, 16, C.rubber, wp[i][0], 0.35, wp[i][1], Math.PI / 2, 0, 0);
      wm.cyl(0.19, 0.19, 0.27, 12, '#b6bec8', wp[i][0], 0.35, wp[i][1], Math.PI / 2, 0, 0);
      wm.cyl(0.07, 0.07, 0.29, 8, '#8f98a4', wp[i][0], 0.35, wp[i][1], Math.PI / 2, 0, 0);
    }
    var wheels = wm.build(mats);

    /* 등화 */
    var lf = new MB('plastic');
    lf.box(0.06, 0.1, 0.3, '#fff6d8', 2.14, 0.74, 0.55);
    lf.box(0.06, 0.1, 0.3, '#fff6d8', 2.14, 0.74, -0.55);
    var lightF = lf.build(mats);
    var lr = new MB('plastic');
    lr.box(0.06, 0.1, 0.3, '#e33a2c', -2.14, 0.76, 0.55);
    lr.box(0.06, 0.1, 0.3, '#e33a2c', -2.14, 0.76, -0.55);
    var lightR = lr.build(mats);

    g.add(frame);
    g.add(panels); g.add(cabin); g.add(roof); g.add(pillars);
    g.add(wheels); g.add(lightF); g.add(lightR);
    wheels.visible = false; lightF.visible = false; lightR.visible = false;

    var target = new T.Color(colorHex), base = new T.Color('#b9bfc8');
    var cur = new T.Color('#b9bfc8');
    return {
      group: g,
      update: function (x, paintT, stage) {
        cur.copy(base).lerp(target, paintT);
        panelMat.color.copy(cur);
        /* 도색 뒤에는 철판 골조가 차체 안으로 들어간다 */
        frame.visible = stage < 1;
        var done = stage >= 2;
        wheels.visible = done;
        lightF.visible = done; lightR.visible = done;
      }
    };
  }

  /* ======================= 공장 구조물 ======================= */
  function addMesh(group, mb, mats, opts) {
    var m = mb.build(mats, opts);
    if (m) group.add(m);
    return m;
  }

  function makeGround(mats) {
    var g = new T.Group();
    var pm = new MB('matte');
    pm.box(28.6, 0.62, 11.0, '#151a21', 0, -0.31, 0);
    pm.box(28.8, 0.06, 11.2, '#272e38', 0, -0.02, 0);
    addMesh(g, pm, mats);

    var floor = new T.Mesh(new T.PlaneGeometry(28.2, 10.6), mats.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.022, 0);
    g.add(floor);

    /* 라인 아래 어두운 통로 */
    var aisle = new T.Mesh(new T.PlaneGeometry(24.6, 3.5), new T.MeshStandardMaterial({ color: '#6b727c', roughness: 0.92, metalness: 0.05, transparent: true, opacity: 0.55, depthWrite: false }));
    aisle.rotation.x = -Math.PI / 2; aisle.position.set(0, 0.032, 0); g.add(aisle);

    /* 스튜디오 느낌의 바닥 빛 웅덩이 */
    var lc = cv(128, 128), lx = lc.getContext('2d');
    var lg2 = lx.createRadialGradient(64, 64, 2, 64, 64, 62);
    lg2.addColorStop(0, 'rgba(255,255,255,.5)'); lg2.addColorStop(0.55, 'rgba(220,235,255,.16)'); lg2.addColorStop(1, 'rgba(255,255,255,0)');
    lx.fillStyle = lg2; lx.fillRect(0, 0, 128, 128);
    var pool = new T.Mesh(new T.PlaneGeometry(26, 9.4), new T.MeshBasicMaterial({ map: new T.CanvasTexture(lc), transparent: true, opacity: 0.32, depthWrite: false, blending: T.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.04, 0); g.add(pool);

    /* 공정 구분 바닥 띠 · 위험 표시 */
    var zl = new MB('matte');
    var zones = [[-11.2, -3.5, C.yellow], [-3.3, 2.3, C.blue], [2.5, 11.2, C.green]];
    zones.forEach(function (z) {
      var w = z[1] - z[0], cx = (z[0] + z[1]) / 2;
      zl.box(w, 0.02, 0.1, z[2], cx, 0.045, 3.5);
      zl.box(w, 0.02, 0.1, z[2], cx, 0.045, -3.5);
    });
    zl.box(27.6, 0.02, 0.08, '#7d848f', 0, 0.043, 4.9);
    addMesh(g, zl, mats);

    var hz = new T.Mesh(new T.PlaneGeometry(24.0, 0.18), mats.hazard);
    hz.rotation.x = -Math.PI / 2; hz.position.set(0, 0.05, 1.12); g.add(hz);
    var hz2 = hz.clone(); hz2.position.z = -1.12; g.add(hz2);
    return g;
  }

  function makeWalls(mats) {
    var g = new T.Group();
    var w = new MB('matte');
    w.box(28.6, 3.5, 0.3, C.wall, 0, 1.75, -5.34);
    w.box(28.6, 0.34, 0.34, '#7d858f', 0, 0.17, -5.33);
    w.box(28.6, 0.12, 0.05, '#b6bcc4', 0, 1.35, -5.19);
    w.box(0.3, 3.5, 10.9, C.wall, -14.2, 1.75, 0);
    w.box(0.05, 0.34, 10.9, '#7d858f', -14.03, 0.17, 0);
    w.box(0.3, 3.5, 3.4, C.wall, 14.2, 1.75, -3.6);
    for (var i = -14; i <= 14; i += 3.5) w.box(0.04, 3.3, 0.02, '#c2c7ce', i, 1.75, -5.19);
    addMesh(g, w, mats);

    /* 사무 코너 창문 */
    var win = new MB('plastic');
    win.box(2.2, 1.1, 0.06, '#dbeafe', -12.9, 2.35, -5.18);
    win.box(2.2, 0.06, 0.08, '#7f8894', -12.9, 1.78, -5.16);
    win.box(2.2, 0.06, 0.08, '#7f8894', -12.9, 2.92, -5.16);
    addMesh(g, win, mats);

    /* 배관 · 케이블 트레이 */
    var p = new MB('plastic');
    p.cyl(0.07, 0.07, 25.5, 10, '#3d6ea8', -0.5, 3.0, -5.0, 0, 0, Math.PI / 2);
    p.cyl(0.055, 0.055, 25.5, 10, '#8b939e', -0.5, 2.82, -4.93, 0, 0, Math.PI / 2);
    p.cyl(0.05, 0.05, 25.5, 10, '#c9a227', -0.5, 2.66, -5.02, 0, 0, Math.PI / 2);
    p.box(25.5, 0.05, 0.4, '#6d7683', -0.5, 3.2, -4.84);
    for (var k = -12; k <= 12; k += 4) p.box(0.05, 0.24, 0.05, '#6d7683', k, 3.07, -4.84);
    addMesh(g, p, mats);

    /* 구조 트러스 2개 + 매다는 조명 바 */
    var tr = new MB('metal');
    [-13.0, 12.0].forEach(function (x) {
      tr.box(0.14, 0.14, 10.8, '#5c6673', x, 4.15, 0);
    });
    tr.box(25.0, 0.1, 0.1, '#5c6673', -0.5, 4.15, -5.1);
    /* 조명 바 행거 */
    for (var lx = -10; lx <= 10; lx += 5) {
      tr.box(0.035, 0.7, 0.035, '#5c6673', lx - 0.7, 3.75, 0);
      tr.box(0.035, 0.7, 0.035, '#5c6673', lx + 0.7, 3.75, 0);
    }
    addMesh(g, tr, mats);

    var lp = new T.MeshStandardMaterial({ color: '#ffffff', emissive: new T.Color('#eaf3ff'), emissiveIntensity: 1.35, roughness: 1 });
    var lg = new MB('matte');
    for (var lx2 = -10; lx2 <= 10; lx2 += 5) {
      lg.box(2.0, 0.07, 0.3, '#ffffff', lx2, 3.4, 0);
      lg.box(2.0, 0.07, 0.3, '#ffffff', lx2, 3.4, -2.6);
    }
    var lm = lg.build(mats);
    if (lm) { lm.material = lp; g.add(lm); }
    return g;
  }

  function makeConveyor(mats) {
    var g = new T.Group();
    var c = new MB('metal');
    var L = 24.4, cx = 0;
    c.box(L, 0.16, 1.66, '#333a44', cx, 0.6, 0);
    c.box(L, 0.05, 0.14, '#565f6c', cx, 0.69, 0.75);
    c.box(L, 0.05, 0.14, '#565f6c', cx, 0.69, -0.75);
    c.box(L, 0.2, 0.13, C.steel, cx, 0.56, 0.92);
    c.box(L, 0.2, 0.13, C.steel, cx, 0.56, -0.92);
    c.box(L, 0.1, 1.05, '#2b313a', cx, 0.34, 0);
    for (var x = -11.8; x <= 12.0; x += 2.2) {
      c.box(0.11, 0.56, 0.11, C.steelDark, x, 0.28, 0.78);
      c.box(0.11, 0.56, 0.11, C.steelDark, x, 0.28, -0.78);
    }
    /* 롤러 느낌의 상판 띠 */
    for (var r = -11.6; r <= 12.0; r += 0.55) c.box(0.06, 0.04, 1.6, '#4a525e', r, 0.685, 0);
    addMesh(g, c, mats);
    return g;
  }

  function makeBooth(mats) {
    var g = new T.Group();
    var x0 = -3.5, x1 = 2.3, z = 2.55, h = 3.15;
    var f = new MB('metal');
    [[x0, -z], [x1, -z], [x0, z], [x1, z]].forEach(function (p) {
      f.box(0.12, h, 0.12, C.steelLight, p[0], h / 2, p[1]);
    });
    f.box(x1 - x0, 0.14, 0.14, C.steelLight, (x0 + x1) / 2, h, -z);
    f.box(x1 - x0, 0.14, 0.14, C.steelLight, (x0 + x1) / 2, h, z);
    f.box(0.14, 0.14, z * 2, C.steelLight, x0, h, 0);
    f.box(0.14, 0.14, z * 2, C.steelLight, x1, h, 0);
    f.box(x1 - x0, 0.1, 0.1, C.steelLight, (x0 + x1) / 2, 0.12, -z);
    f.box(x1 - x0, 0.1, 0.1, C.steelLight, (x0 + x1) / 2, 0.12, z);
    addMesh(g, f, mats);

    /* 유리 벽 — 위에서도 안이 보이게 */
    var gl = new T.Mesh(new T.PlaneGeometry(x1 - x0, h - 0.3), mats.glass);
    gl.position.set((x0 + x1) / 2, h / 2, z); g.add(gl);
    var gl2 = gl.clone(); gl2.position.z = -z; g.add(gl2);

    /* 반투명 지붕 + 조명 */
    var rf = new T.Mesh(new T.BoxGeometry(x1 - x0 + 0.16, 0.06, z * 2 + 0.16), new T.MeshStandardMaterial({ color: '#e6eff8', transparent: true, opacity: 0.2, roughness: 0.4, metalness: 0.1, depthWrite: false }));
    rf.position.set((x0 + x1) / 2, h + 0.06, 0); g.add(rf);
    var lp = new T.MeshStandardMaterial({ color: '#ffffff', emissive: new T.Color('#dbe9f8'), emissiveIntensity: 1.1, roughness: 1 });
    var lg = new MB('matte');
    lg.box(x1 - x0 - 1.0, 0.05, 0.32, '#ffffff', (x0 + x1) / 2, h - 0.12, 1.1);
    lg.box(x1 - x0 - 1.0, 0.05, 0.32, '#ffffff', (x0 + x1) / 2, h - 0.12, -1.1);
    var lm = lg.build(mats);
    if (lm) { lm.material = lp; g.add(lm); }

    /* 출입구 스트립 커튼 */
    var st = new MB('glass');
    for (var i = 0; i < 6; i++) {
      st.box(0.05, 2.2, 0.42, '#cfe6ff', x0, 1.25, -1.75 + i * 0.7);
      st.box(0.05, 2.2, 0.42, '#cfe6ff', x1, 1.25, -1.75 + i * 0.7);
    }
    addMesh(g, st, mats);
    return g;
  }

  function makeInspection(mats) {
    var g = new T.Group();
    var f = new MB('metal');
    f.box(0.13, 2.9, 0.13, C.steelLight, 10.2, 1.45, 1.5);
    f.box(0.13, 2.9, 0.13, C.steelLight, 10.2, 1.45, -1.5);
    f.box(0.16, 0.18, 3.3, C.steelLight, 10.2, 2.9, 0);
    f.box(1.3, 0.08, 0.7, C.steelDark, 10.2, 0.06, 0);
    addMesh(g, f, mats);
    var bar = new MB('plastic');
    bar.box(0.09, 0.09, 2.6, '#4ade80', 10.2, 2.78, 0);
    var bm = bar.build(mats);
    if (bm) { bm.material = new T.MeshStandardMaterial({ color: '#bff5cf', emissive: new T.Color('#37d67a'), emissiveIntensity: 1.5, roughness: 0.6 }); g.add(bm); }
    return g;
  }

  function makeFence(mats) {
    var g = new T.Group();
    var f = new MB('metal');
    var x0 = -11.4, x1 = 10.2, z = -3.95, h = 1.95;
    for (var x = x0; x <= x1 + 0.01; x += 1.9) f.box(0.07, h, 0.07, '#8d96a2', x, h / 2, z);
    f.box(x1 - x0, 0.055, 0.055, '#8d96a2', (x0 + x1) / 2, h - 0.04, z);
    f.box(x1 - x0, 0.055, 0.055, '#8d96a2', (x0 + x1) / 2, 0.32, z);
    addMesh(g, f, mats);
    var mesh = new T.Mesh(new T.PlaneGeometry(x1 - x0, h - 0.42), mats.fence);
    mesh.position.set((x0 + x1) / 2, h / 2 + 0.1, z);
    g.add(mesh);
    return g;
  }

  function makeOffice(mats) {
    var g = new T.Group();
    var m = new MB('metal'), p = new MB('plastic');
    /* 작업대 */
    m.box(2.5, 0.08, 0.8, '#c3c8d0', -12.2, 0.9, -4.55);
    m.box(2.5, 0.05, 0.1, '#8d96a2', -12.2, 0.86, -4.18);
    for (var i = 0; i < 4; i++) m.box(0.07, 0.9, 0.07, '#7d8795', -13.3 + (i % 2) * 2.2, 0.45, -4.85 + Math.floor(i / 2) * 0.62);
    m.box(2.4, 0.3, 0.45, '#98a1ad', -12.2, 0.68, -4.8);
    /* 도구 캐비닛 */
    m.box(0.75, 1.7, 0.5, '#5b6675', -13.6, 0.87, -4.9);
    m.box(0.79, 0.06, 0.54, '#7d8795', -13.6, 1.74, -4.9);
    for (var d = 0; d < 3; d++) {
      p.box(0.6, 0.02, 0.02, '#2b313a', -13.6, 0.55 + d * 0.4, -4.63);
      p.box(0.2, 0.03, 0.03, '#cfd6df', -13.6, 0.73 + d * 0.4, -4.63);
    }
    /* 벽 선반 */
    m.box(2.3, 0.06, 0.32, '#b9bec6', -12.3, 1.62, -5.14);
    m.box(0.05, 0.34, 0.05, '#8d96a2', -13.2, 1.45, -5.14);
    m.box(0.05, 0.34, 0.05, '#8d96a2', -11.4, 1.45, -5.14);
    /* 의자 */
    m.cyl(0.22, 0.22, 0.07, 12, '#39414d', -11.9, 0.5, -3.6);
    m.cyl(0.04, 0.04, 0.5, 8, '#7d8795', -11.9, 0.25, -3.6);
    p.cyl(0.19, 0.19, 0.46, 10, '#39414d', -11.9, 0.74, -3.76);
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    return g;
  }

  function makeRacks(mats) {
    var g = new T.Group();
    var m = new MB('metal'), p = new MB('plastic');
    [[4.8, 3.9], [8.4, 3.9]].forEach(function (base) {
      var x = base[0], z = base[1];
      m.box(2.2, 0.08, 1.0, '#7d8795', x, 0.06, z);
      for (var s2 = 0; s2 < 3; s2++) m.box(2.2, 0.05, 1.0, '#98a1ad', x, 0.55 + s2 * 0.6, z);
      for (var c = 0; c < 4; c++) m.box(0.07, 1.85, 0.07, '#69727f', x - 1.06 + (c % 2) * 2.12, 0.94, z - 0.45 + Math.floor(c / 2) * 0.9);
      for (var b = 0; b < 5; b++) {
        p.box(0.46, 0.28, 0.5, ['#c9a227', '#7d8795', '#3d6ea8'][b % 3], x - 0.72 + (b % 3) * 0.7, 0.71 + Math.floor(b / 3) * 0.6, z);
      }
    });
    p.box(1.1, 0.12, 0.9, '#8d7346', 3.0, 0.06, 4.3);
    p.box(0.9, 0.36, 0.7, '#b9bec6', 3.0, 0.3, 4.3);
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    return g;
  }

  /* 라인 고정 경광등 — 어떤 배치에서도 알람이 눈에 보이게 (공정마다 1기) */
  function makeLineTowers(mats) {
    var g = new T.Group(), towers = [];
    [[-11.6, -2.95], [-3.6, -2.95], [3.2, -2.95]].forEach(function (p) {
      var m = new MB('metal');
      m.cyl(0.14, 0.17, 0.05, 12, '#3a414c', p[0], 0.03, p[1]);
      m.cyl(0.04, 0.04, 1.5, 8, '#8f98a4', p[0], 0.8, p[1]);
      m.box(0.1, 0.08, 0.1, '#2b313a', p[0], 1.6, p[1]);
      addMesh(g, m, mats);
      var lamps = [], cols = ['#e0453a', '#f0b429', '#3ddc84'];
      for (var i = 0; i < 3; i++) {
        var mat = new T.MeshStandardMaterial({ color: cols[i], emissive: new T.Color(cols[i]), emissiveIntensity: 0.1, roughness: 0.35, metalness: 0.2 });
        var lamp = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 0.13, 12), mat);
        lamp.position.set(p[0], 1.7 + i * 0.14, p[1]);
        g.add(lamp); lamps.push(lamp);
      }
      var glow = new T.Sprite(mats.nozzle.clone());
      glow.material.color = new T.Color('#5ef2a0');
      glow.scale.setScalar(2.3);
      glow.position.set(p[0], 1.8, p[1]);
      g.add(glow);
      towers.push({ lamps: lamps, glow: glow });
    });
    return { group: g, towers: towers };
  }

  /* 공정 표지 — 숫자만 쓴다(언어에 상관없이 읽힌다) */
  function makeSigns(mats) {
    var g = new T.Group();
    var defs = [[-9.6, '01', '#e8b420'], [-0.6, '02', '#2f6fb5'], [7.6, '03', '#1f9d55']];
    defs.forEach(function (d) {
      var mat = new T.MeshBasicMaterial({ map: signTexture(d[1], d[2]) });
      var b = new T.Mesh(new T.BoxGeometry(1.2, 0.6, 0.06), mat);
      b.position.set(d[0], 2.62, -5.16); g.add(b);
      var rod = new MB('metal');
      rod.box(1.3, 0.05, 0.05, '#5c6673', d[0], 2.96, -5.16);
      addMesh(g, rod, mats);
    });
    return g;
  }

  /* ======================= 설비·소품 21종 ======================= */
  function itemPLC(mats, dyn) {
    var g = new T.Group(), m = new MB('metal'), p = new MB('plastic');
    m.box(1.7, 0.1, 0.72, '#3a414c', 0, 0.05, 0);
    m.box(1.6, 2.0, 0.62, '#c9cfd7', 0, 1.05, 0);
    m.box(1.66, 0.06, 0.66, '#aeb5bf', 0, 2.06, 0);
    m.box(0.03, 1.9, 0.03, '#8f98a4', 0, 1.05, 0.315);
    p.box(0.5, 0.04, 0.02, '#7d8795', -0.4, 1.86, 0.34);
    for (var v = 0; v < 6; v++) {
      p.box(0.96, 0.012, 0.02, '#9aa3ae', -0.35, 0.35 + v * 0.05, 0.32);
      p.box(0.96, 0.012, 0.02, '#9aa3ae', 0.35, 0.35 + v * 0.05, 0.32);
    }
    p.box(0.05, 0.16, 0.04, '#4b5563', 0.62, 1.0, 0.33);
    /* 문 위 HMI */
    m.box(0.56, 0.4, 0.05, '#22272f', 0, 1.55, 0.33);
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    var scr = new T.Mesh(new T.PlaneGeometry(0.48, 0.32), mats.screenAuto);
    scr.position.set(0, 1.55, 0.36); g.add(scr);
    dyn.screens.push(scr);
    /* 표시등 3개 */
    var ledCols = ['#3ddc84', '#f0b429', '#e0453a'];
    for (var i = 0; i < 3; i++) {
      var led = new T.Mesh(new T.SphereGeometry(0.028, 8, 6), new T.MeshStandardMaterial({ color: ledCols[i], emissive: new T.Color(ledCols[i]), emissiveIntensity: i === 0 ? 1.6 : 0.15, roughness: 0.4 }));
      led.position.set(-0.55 + i * 0.09, 1.9, 0.33);
      g.add(led);
    }
    var bl = blob(2.2, 1.3, 0.5); bl.position.set(0, 0.013, 0); g.add(bl);
    return g;
  }

  function itemTower(mats, dyn) {
    var g = new T.Group(), m = new MB('metal');
    m.cyl(0.16, 0.2, 0.06, 14, '#3a414c', 0, 0.03, 0);
    m.cyl(0.045, 0.045, 1.5, 10, '#8f98a4', 0, 0.78, 0);
    m.box(0.12, 0.1, 0.12, '#2b313a', 0, 1.52, 0);
    addMesh(g, m, mats);
    var lamps = [], cols = ['#e0453a', '#f0b429', '#3ddc84'];
    for (var i = 0; i < 3; i++) {
      var mat = new T.MeshStandardMaterial({ color: cols[i], emissive: new T.Color(cols[i]), emissiveIntensity: 0.12, roughness: 0.35, metalness: 0.2 });
      var lamp = new T.Mesh(new T.CylinderGeometry(0.098, 0.098, 0.13, 14), mat);
      lamp.position.set(0, 1.6 + i * 0.14, 0);
      g.add(lamp); lamps.push(lamp);
    }
    var cap = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 0.04, 14), new T.MeshStandardMaterial({ color: '#2b313a', roughness: 0.7 }));
    cap.position.set(0, 2.03, 0); g.add(cap);
    var glow = new T.Sprite(mats.nozzle.clone());
    glow.material.color = new T.Color('#ff6b5a'); glow.scale.setScalar(2.2); glow.position.set(0, 1.75, 0);
    g.add(glow);
    dyn.towers.push({ lamps: lamps, glow: glow });
    var bl = blob(0.8, 0.8, 0.4); bl.position.y = 0.014; g.add(bl);
    return g;
  }

  function itemHMI(mats, dyn) {
    var g = new T.Group(), m = new MB('metal'), p = new MB('plastic');
    m.box(0.5, 0.06, 0.36, '#3a414c', 0, 0.03, 0);
    m.cyl(0.06, 0.07, 1.0, 10, '#8f98a4', 0, 0.53, 0);
    m.box(0.62, 0.44, 0.1, '#2b313a', 0, 1.16, 0);
    m.box(0.62, 0.05, 0.14, '#1f242c', 0, 0.94, 0.02);
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    var scr = new T.Mesh(new T.PlaneGeometry(0.52, 0.34), mats.screenAuto);
    scr.position.set(0, 1.17, 0.052); g.add(scr);
    dyn.screens.push(scr);
    var btn = new MB('plastic');
    for (var i = 0; i < 4; i++) btn.cyl(0.026, 0.026, 0.02, 8, ['#3ddc84', '#e0453a', '#f0b429', '#8f98a4'][i], -0.18 + i * 0.12, 0.9, 0.06, Math.PI / 2, 0, 0);
    addMesh(g, btn, mats);
    var bl = blob(1.0, 0.9, 0.42); bl.position.y = 0.014; g.add(bl);
    return g;
  }

  function itemCurtain(mats, dyn) {
    var g = new T.Group(), m = new MB('metal');
    [-0.95, 0.95].forEach(function (z) {
      m.box(0.14, 0.06, 0.14, '#3a414c', 0, 0.03, z);
      m.box(0.09, 1.7, 0.09, '#b9c0c9', 0, 0.88, z);
      m.box(0.12, 0.4, 0.12, '#2b313a', 0, 1.75, z);
    });
    addMesh(g, m, mats);
    var beams = [];
    [0.45, 1.15, 1.6].forEach(function (y) {
      var mat = new T.MeshBasicMaterial({ color: new T.Color('#3ddc84'), transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false });
      var b = new T.Mesh(new T.PlaneGeometry(1.84, 0.05), mat);
      b.rotation.y = Math.PI / 2;
      b.position.set(0, y, 0); g.add(b); beams.push(b);
    });
    dyn.curtains.push(beams);
    var bl = blob(2.4, 0.7, 0.34); bl.position.y = 0.014; g.add(bl);
    return g;
  }

  function itemExt(mats) {
    var g = new T.Group(), m = new MB('metal'), p = new MB('plastic');
    p.cyl(0.135, 0.135, 0.58, 16, '#c9302c', 0, 0.3, 0);
    p.cyl(0.1, 0.135, 0.08, 16, '#a82521', 0, 0.62, 0);
    m.cyl(0.05, 0.05, 0.1, 10, '#2b313a', 0, 0.71, 0);
    m.box(0.06, 0.2, 0.06, '#2b313a', 0.1, 0.72, 0);
    p.cyl(0.085, 0.085, 0.02, 14, '#eef1f5', 0.02, 0.5, 0.13, Math.PI / 2, 0, 0);
    p.cyl(0.082, 0.082, 0.012, 14, '#3ddc84', 0.02, 0.5, 0.14, Math.PI / 2, 0, 0);
    m.box(0.3, 0.02, 0.1, '#2b313a', 0, 0.02, 0);
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    var bl = blob(0.6, 0.6, 0.4); bl.position.y = 0.014; g.add(bl);
    return g;
  }

  function itemMeter(mats) {
    var g = new T.Group(), p = new MB('plastic'), m = new MB('metal');
    p.box(0.27, 0.14, 0.34, '#e0a41e', 0, 0.07, 0, -0.06, 0, 0);
    p.box(0.24, 0.05, 0.3, '#2b313a', 0, 0.11, -0.32, -0.9, 0, 0);
    m.cyl(0.05, 0.05, 0.03, 12, '#2b313a', 0.07, 0.145, 0.05);
    m.cyl(0.012, 0.012, 0.5, 6, '#c9302c', -0.16, 0.02, 0.16, 0, 0, 1.2);
    m.cyl(0.012, 0.012, 0.5, 6, '#2b313a', -0.16, 0.02, 0.2, 0, 0, 1.35);
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    var scr = new T.Mesh(new T.PlaneGeometry(0.2, 0.1), new T.MeshStandardMaterial({ color: '#0b1118', emissive: new T.Color('#8fd8ff'), emissiveIntensity: 0.6, roughness: 0.3 }));
    scr.position.set(0, 0.115, 0.172); scr.rotation.x = -0.1; g.add(scr);
    g.rotation.x = -0.06;
    return g;
  }

  function itemPendant(mats) {
    var g = new T.Group(), p = new MB('plastic'), m = new MB('metal');
    g.rotation.x = -1.32;
    p.box(0.3, 0.4, 0.06, '#2b313a', 0, 0.2, 0);
    p.box(0.34, 0.06, 0.09, '#3a414c', 0, 0.4, 0);
    p.box(0.26, 0.42, 0.02, '#1b2028', 0, 0.2, 0.035);
    addMesh(g, p, mats);
    var scr = new T.Mesh(new T.PlaneGeometry(0.2, 0.13), new T.MeshStandardMaterial({ color: '#0b1118', emissive: new T.Color('#9be7c4'), emissiveIntensity: 0.55, roughness: 0.3 }));
    scr.position.set(0, 0.3, 0.046); g.add(scr);
    var b = new MB('plastic');
    for (var i = 0; i < 6; i++) b.cyl(0.018, 0.018, 0.014, 6, ['#8f98a4', '#c9cfd7'][i % 2], -0.08 + (i % 3) * 0.08, 0.16 - Math.floor(i / 3) * 0.07, 0.047, Math.PI / 2, 0, 0);
    b.cyl(0.045, 0.045, 0.02, 10, '#8f98a4', 0, 0.09, 0.047, Math.PI / 2, 0, 0);
    addMesh(g, b, mats);
    var cable = new MB('plastic');
    for (var k = 0; k < 5; k++) cable.torus(0.055, 0.014, '#1b2028', 0, 0.42 + k * 0.03, -0.06, Math.PI / 2, 0, 0);
    addMesh(g, cable, mats);
    return g;
  }

  function itemToolbox(mats) {
    var g = new T.Group(), m = new MB('metal'), p = new MB('plastic');
    m.box(0.9, 0.46, 0.48, '#c9302c', 0, 0.25, 0);
    m.box(0.92, 0.06, 0.5, '#8f2320', 0, 0.5, 0);
    for (var i = 0; i < 3; i++) {
      m.box(0.86, 0.02, 0.02, '#7a1e1b', 0, 0.14 + i * 0.13, 0.245);
      p.box(0.26, 0.03, 0.04, '#cfd6df', 0, 0.19 + i * 0.13, 0.25);
    }
    p.box(0.24, 0.05, 0.05, '#2b313a', 0, 0.55, 0.16);
    m.box(0.1, 0.12, 0.04, '#cfd6df', 0, 0.4, 0.25);
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    var bl = blob(1.3, 0.9, 0.42); bl.position.y = 0.014; g.add(bl);
    return g;
  }

  function itemBoots(mats) {
    var g = new T.Group(), p = new MB('plastic'), m = new MB('metal');
    [-0.13, 0.13].forEach(function (z, i) {
      p.box(0.13, 0.24, 0.13, '#4a3524', 0, 0.16, z);
      p.box(0.3, 0.13, 0.14, '#3d2b1d', 0.06, 0.07, z);
      p.cyl(0.07, 0.07, 0.14, 10, '#3d2b1d', 0.19, 0.07, z, 0, 0, Math.PI / 2);
      m.box(0.14, 0.08, 0.13, '#b9c0c9', 0.22, 0.05, z);
      p.box(0.15, 0.05, 0.15, '#2b313a', 0, 0.025, z);
      if (i === 0) p.box(0.02, 0.06, 0.02, '#e0a41e', 0.04, 0.25, z + 0.07);
    });
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    return g;
  }

  function itemCoffee(mats) {
    var g = new T.Group(), m = new MB('metal'), p = new MB('plastic');
    m.box(0.38, 0.42, 0.34, '#c3c9d1', 0, 0.24, 0);
    m.box(0.42, 0.05, 0.38, '#9aa3ae', 0, 0.46, 0);
    m.box(0.3, 0.1, 0.22, '#d9dde3', 0, 0.05, 0.02);
    p.box(0.12, 0.06, 0.14, '#2b313a', 0, 0.16, 0.2);
    m.cyl(0.02, 0.02, 0.18, 8, '#2b313a', 0.14, 0.16, 0.21, 0, 0, Math.PI / 2);
    p.cyl(0.05, 0.04, 0.07, 12, '#eef1f5', 0, 0.12, 0.16);
    m.cyl(0.012, 0.012, 0.2, 8, '#b9c0c9', -0.19, 0.28, 0.12, 0, 0, 0.5);
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    return g;
  }

  function itemTrophy(mats) {
    var g = new T.Group(), m = new MB('metal');
    m.box(0.22, 0.06, 0.22, '#1b2028', 0, 0.03, 0);
    m.cyl(0.03, 0.05, 0.16, 8, C.gold, 0, 0.14, 0);
    m.cyl(0.09, 0.05, 0.06, 12, C.gold, 0, 0.25, 0);
    m.cone(0.13, 0.16, 14, C.gold, 0, 0.35, 0, Math.PI, 0, 0);
    m.cyl(0.13, 0.13, 0.02, 14, C.gold, 0, 0.43, 0);
    m.torus(0.07, 0.014, C.gold, 0.12, 0.34, 0, 0, Math.PI / 2, 0);
    m.torus(0.07, 0.014, C.gold, -0.12, 0.34, 0, 0, Math.PI / 2, 0);
    addMesh(g, m, mats);
    var bl = blob(0.5, 0.5, 0.34); bl.position.y = 0.014; g.add(bl);
    return g;
  }

  function itemHelmet(mats) {
    var g = new T.Group(), p = new MB('plastic');
    p.add(new T.SphereGeometry(0.17, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#e8b420', M(0, 0.02, 0));
    p.cyl(0.175, 0.19, 0.05, 18, '#d3a11a', 0, 0.02, 0);
    p.box(0.2, 0.03, 0.1, '#e8b420', 0.09, 0.02, 0);
    p.box(0.04, 0.04, 0.3, '#d3a11a', 0, 0.16, 0);
    addMesh(g, p, mats);
    return g;
  }

  function itemSign(mats) {
    var g = new T.Group();
    var c = cv(256, 192), x = c.getContext('2d');
    x.fillStyle = '#f2f4f7'; x.fillRect(0, 0, 256, 192);
    x.fillStyle = '#e8b420'; x.fillRect(0, 0, 256, 44);
    x.fillStyle = '#1b2028'; x.beginPath();
    x.moveTo(128, 58); x.lineTo(196, 168); x.lineTo(60, 168); x.closePath(); x.fill();
    x.fillStyle = '#e8b420'; x.font = '800 86px Arial'; x.textAlign = 'center'; x.fillText('!', 128, 156);
    x.fillStyle = '#1b2028'; x.fillRect(16, 178, 90, 8); x.fillRect(120, 178, 120, 8);
    var mat = new T.MeshBasicMaterial({ map: tex(c) });
    var b = new T.Mesh(new T.BoxGeometry(0.66, 0.5, 0.03), mat);
    b.position.y = 0.25; g.add(b);
    return g;
  }

  function itemWafer(mats) {
    var g = new T.Group(), m = new MB('metal');
    m.box(0.62, 0.62, 0.04, '#1b2028', 0, 0, 0);
    m.box(0.56, 0.56, 0.02, '#2b313a', 0, 0, 0.03);
    addMesh(g, m, mats);
    var w = new T.Mesh(new T.CylinderGeometry(0.21, 0.21, 0.012, 32), new T.MeshStandardMaterial({ color: '#dfe7f2', metalness: 0.95, roughness: 0.08, emissive: new T.Color('#2a4a7a'), emissiveIntensity: 0.25, envMap: mats.metal.envMap, envMapIntensity: 1.4 }));
    w.rotation.x = Math.PI / 2; w.position.z = 0.045; g.add(w);
    return g;
  }

  var ITEM_BUILD = {
    plc: itemPLC, tower: itemTower, hmi: itemHMI, curtain: itemCurtain, ext: itemExt,
    meter: itemMeter, pendant: itemPendant, toolbox: itemToolbox, boots: itemBoots,
    coffee: itemCoffee, trophy: itemTrophy, helmet: itemHelmet, sign: itemSign, wafer: itemWafer
  };

  /* ======================= 슬롯(자리) 정의 ======================= */
  var SLOT_DEF = {
    bodyR1: { p: [-10.2, 0, -2.15], ry: 0, zone: 'body' },
    bodyR2: { p: [-7.2, 0, 2.15], ry: Math.PI, zone: 'body' },
    bodyR3: { p: [-4.7, 0, -2.15], ry: 0, zone: 'body' },
    paintR1: { p: [-2.3, 0, -1.95], ry: 0, zone: 'paint' },
    paintR2: { p: [0.9, 0, 1.95], ry: Math.PI, zone: 'paint' },
    asmR1: { p: [5.4, 0, -2.15], ry: 0, zone: 'asm' },
    asmR2: { p: [8.6, 0, 2.15], ry: Math.PI, zone: 'asm' },
    control: { p: [-3.9, 0, -1.5], zone: 'line' },
    bench: { p: [-12.2, 0.98, -4.55], zone: 'office' },
    wall: { p: [-12.9, 2.0, -5.2], zone: 'office', wall: true }
  };
  var ITEM_ANCHOR = {
    plc: { p: [-6.0, 0, -4.55], ry: 0 },
    tower: { p: [-3.9, 0, -1.5], ry: 0 },
    hmi: { p: [-4.35, 0, 2.1], ry: Math.PI },
    curtain: { p: [-11.4, 0, 0], ry: 0 },
    ext: { p: [-8.2, 0, -4.95], ry: 0 },
    meter: { p: [-12.85, 0.97, -4.5], ry: -0.35 },
    pendant: { p: [-12.25, 0.99, -4.45], ry: 0.2 },
    coffee: { p: [-11.6, 0.97, -4.6], ry: -0.15 },
    toolbox: { p: [-13.1, 0, -3.9], ry: 0.3 },
    boots: { p: [-10.95, 0, -4.0], ry: 0.6 },
    trophy: { p: [-12.7, 1.66, -5.12], ry: 0 },
    helmet: { p: [-13.3, 1.95, -5.19], ry: 0 },
    sign: { p: [-12.3, 2.05, -5.19], ry: 0 },
    wafer: { p: [-11.3, 2.0, -5.19], ry: 0 }
  };
  var ROBOT_KIND = {
    arm: 'weld', arm2: 'weld', arm3: 'weld',
    spray: 'spray', spray2: 'spray',
    asm: 'asm', asm2: 'asm'
  };
  var ROBOT_SCALE = { arm: 1.02, arm2: 0.97, arm3: 1.06, spray: 1.0, spray2: 0.95, asm: 1.02, asm2: 0.98 };

  /* ======================= 공장 한 벌 만들기 ======================= */
  var CAR_N = 6, CAR_START = -11.9, CAR_SPAN = 23.8, CAR_SPEED = 0.82;

  function makeFactory(mats, gear) {
    var scene = new T.Scene();
    scene.fog = new T.FogExp2(0x0b1016, 0.0085);
    scene.environment = mats.metal.envMap;

    scene.add(new T.HemisphereLight(0xdfeaff, 0x1d232b, 0.6));
    var d1 = new T.DirectionalLight(0xfff6ea, 1.6); d1.position.set(16, 24, 14); scene.add(d1);
    var d2 = new T.DirectionalLight(0xa9c8ff, 0.45); d2.position.set(-18, 12, -14); scene.add(d2);
    var p1 = new T.PointLight(0xffcf9a, 0.55, 26, 2); p1.position.set(-14.5, 2.4, -4.0); scene.add(p1);
    var p2 = new T.PointLight(0xbfe3ff, 0.45, 30, 2); p2.position.set(-0.8, 3.2, 0); scene.add(p2);
    var alarmLight = new T.PointLight(0xff4433, 0, 34, 2); alarmLight.position.set(-2.0, 3.4, 1.0); scene.add(alarmLight);

    scene.add(makeGround(mats));
    scene.add(makeWalls(mats));
    scene.add(makeConveyor(mats));
    scene.add(makeBooth(mats));
    scene.add(makeInspection(mats));
    scene.add(makeFence(mats));
    scene.add(makeOffice(mats));
    scene.add(makeRacks(mats));
    scene.add(makeSigns(mats));
    var lineTowers = makeLineTowers(mats);
    scene.add(lineTowers.group);

    /* 지나가는 자동차들 */
    var cars = [];
    for (var i = 0; i < CAR_N; i++) {
      var col = CAR_COLORS[i % CAR_COLORS.length];
      var car = makeCar(mats, col);
      car.group.position.set(CAR_START + i * (CAR_SPAN / CAR_N), 0.76, 0);
      scene.add(car.group);
      cars.push({ o: car, x: CAR_START + i * (CAR_SPAN / CAR_N) });
    }

    /* 도장 부스 안 안개 */
    var fogGeo = new T.BufferGeometry();
    var n = 70, pos = new Float32Array(n * 3);
    for (var f = 0; f < n; f++) {
      pos[f * 3] = -2.8 + Math.random() * 2.0;
      pos[f * 3 + 1] = 0.9 + Math.random() * 1.3;
      pos[f * 3 + 2] = -1.6 + Math.random() * 3.2;
    }
    fogGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
    var fogPts = new T.Points(fogGeo, new T.PointsMaterial({ size: 0.09, color: 0xd8ecff, transparent: true, opacity: 0.5, depthWrite: false, blending: T.AdditiveBlending }));
    fogPts.position.set(0, 0, 0);
    scene.add(fogPts);

    var dyn = { robots: [], screens: [], towers: [], curtains: [], items: {}, markers: {} };
    lineTowers.towers.forEach(function (tw) { dyn.towers.push(tw); });
    var pickRoots = [];

    function markPickable(g, data) {
      g.traverse(function (o) {
        if (!o.isMesh && !o.isSprite) return;
        for (var k in data) o.userData[k] = data[k];
      });
    }

    /* 빈 자리 표시 — 가운데가 뚫린 링 + 떠 있는 ＋ */
    function makeMarker(slotId) {
      var def = SLOT_DEF[slotId];
      var g = new T.Group();
      var p = def.p;
      if (!def.wall) {
        var ring = new T.Mesh(new T.RingGeometry(0.38, 0.52, 28), new T.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.75, side: T.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(p[0], p[1] + 0.03, p[2]);
        g.add(ring);
      }
      var sp = new T.Sprite(new T.SpriteMaterial({ map: plusTexture(), transparent: true, depthWrite: false, depthTest: false }));
      sp.scale.setScalar(0.62);
      sp.position.set(p[0], p[1] + (def.wall ? 0 : 0.82), p[2] + (def.wall ? 0.06 : 0));
      g.add(sp);
      g.userData.pulse = 0;
      g.userData.anchor = new T.Vector3(p[0], p[1] + (def.wall ? 0 : 0.55), p[2]);
      markPickable(g, { wsSlot: slotId });
      scene.add(g);
      dyn.markers[slotId] = g;
      pickRoots.push(g);
      return g;
    }
    function dropMarker(slotId) {
      var g = dyn.markers[slotId];
      if (!g) return;
      var i = pickRoots.indexOf(g);
      if (i >= 0) pickRoots.splice(i, 1);
      scene.remove(g);
      delete dyn.markers[slotId];
    }

    function addItem(slotId, id) {
      var def = SLOT_DEF[slotId];
      if (!def) return;
      var a = ITEM_ANCHOR[id] || { p: def.p, ry: def.ry || 0 };
      var g;
      if (ROBOT_KIND[id]) {
        var robot = makeRobot(mats, ROBOT_KIND[id]);
        robot.group.scale.setScalar(ROBOT_SCALE[id] || 0.92);
        var bl = blob(1.7, 1.7, 0.5); bl.position.y = 0.02; robot.group.add(bl);
        g = robot.group;
        g.position.set(a.p[0], a.p[1] + 0.02, a.p[2]);
        g.rotation.y = a.ry || 0;
        dyn.robots.push(robot);
        robot.group.userData.robot = robot;
      } else {
        var build = ITEM_BUILD[id];
        if (!build) return;
        g = build(mats, dyn);
        g.position.set(a.p[0], a.p[1], a.p[2]);
        g.rotation.y = a.ry || 0;
      }
      markPickable(g, { wsItem: id });
      g.userData.baseScale = g.scale.x;
      g.userData.popT = 0;
      scene.add(g);
      dyn.items[slotId] = { g: g, id: id };
      pickRoots.push(g);
    }
    function removeItem(slotId) {
      var it = dyn.items[slotId];
      if (!it) return;
      var i = pickRoots.indexOf(it.g);
      if (i >= 0) pickRoots.splice(i, 1);
      if (it.g.userData.robot) {
        var ri = dyn.robots.indexOf(it.g.userData.robot);
        if (ri >= 0) dyn.robots.splice(ri, 1);
      }
      scene.remove(it.g);
      /* 이 장면에 남아 있는 것만 남긴다(지운 설비의 화면·경광등이 계속 움직이지 않게) */
      function alive(o) { while (o) { if (o === scene) return true; o = o.parent; } return false; }
      dyn.screens = dyn.screens.filter(alive);
      dyn.towers = dyn.towers.filter(function (t) { return alive(t.lamps[0]); });
      dyn.curtains = dyn.curtains.filter(function (b) { return alive(b[0]); });
      delete dyn.items[slotId];
    }

    function setGear(g2) {
      var all = {};
      Object.keys(SLOT_DEF).forEach(function (s) { all[s] = 1; });
      Object.keys(g2 || {}).forEach(function (s) { all[s] = 1; });
      Object.keys(all).forEach(function (slot) {
        var want = (g2 || {})[slot] || '';
        var cur = dyn.items[slot] ? dyn.items[slot].id : '';
        if (want !== cur) {
          if (cur) removeItem(slot);
          if (want) addItem(slot, want);
        }
        /* 놓인 자리엔 표시를 지우고, 빈 자리엔 ＋ 표시를 세운다 */
        if (dyn.items[slot]) dropMarker(slot);
        else if (!dyn.markers[slot]) makeMarker(slot);
      });
      /* 로봇이 빠졌을 때 목록 정리 */
      dyn.robots = dyn.robots.filter(function (r) { return r.group.parent; });
    }

    var boxLow = -2.6, boxHigh = 0.9;

    function update(t, dt, mode) {
      var moving = mode !== 'alarm';
      var sp = mode === 'teach' ? CAR_SPEED * 0.25 : CAR_SPEED;
      for (var i = 0; i < cars.length; i++) {
        var c = cars[i];
        if (moving) {
          c.x += sp * dt;
          if (c.x > CAR_START + CAR_SPAN) c.x -= CAR_SPAN;
        }
        var x = c.x;
        var paintT = clamp((x - boxLow) / (boxHigh - boxLow), 0, 1);
        var stage = x > boxHigh ? 1 : 0;
        if (x > 7.8) stage = 2;
        c.o.group.position.x = x;
        c.o.update(x, paintT, stage);
      }
      /* 도장 안개는 부스 안에 차가 있을 때만 */
      var inBooth = cars.some(function (c) { return c.x > -2.9 && c.x < 1.4; });
      fogPts.visible = inBooth && moving;
      if (fogPts.visible) {
        var arr = fogPts.geometry.attributes.position.array;
        for (var k = 0; k < arr.length; k += 3) {
          arr[k + 1] -= dt * 0.35;
          if (arr[k + 1] < 0.8) arr[k + 1] = 2.3;
        }
        fogPts.geometry.attributes.position.needsUpdate = true;
        fogPts.material.opacity = 0.32 + Math.sin(t * 7) * 0.12;
      }
      for (var r = 0; r < dyn.robots.length; r++) dyn.robots[r].update(t, dt, mode);

      /* 경광등 */
      for (var w = 0; w < dyn.towers.length; w++) {
        var tw = dyn.towers[w];
        var base = mode === 'alarm' ? 0 : (mode === 'teach' ? 1 : 2);
        /* 알람은 '꺼졌다 켜졌다'보다 '크게 맥동'이 눈에 잘 띈다 */
        var blink = mode === 'alarm' ? (0.5 + 0.5 * Math.sin(t * 7))
          : (mode === 'teach' ? (0.55 + 0.45 * Math.sin(t * 3.2)) : 1);
        tw.lamps.forEach(function (lamp, idx) {
          lamp.material.emissiveIntensity = idx === base ? 2.0 * blink + 0.1 : 0.04;
        });
        tw.glow.material.color.set(mode === 'alarm' ? '#ff5a48' : (mode === 'teach' ? '#ffc24d' : '#5ef2a0'));
        tw.glow.material.opacity = (mode === 'alarm' ? 0.35 + 0.55 * blink : 0.28);
      }
      /* 안전 라이트 커튼 */
      for (var ci = 0; ci < dyn.curtains.length; ci++) {
        var beams = dyn.curtains[ci];
        var col = mode === 'alarm' ? '#ff5a48' : (mode === 'teach' ? '#ffc24d' : '#43e08a');
        for (var b = 0; b < beams.length; b++) {
          beams[b].material.color.set(col);
          beams[b].material.opacity = mode === 'alarm' ? (Math.sin(t * 10 + b) > 0 ? 0.85 : 0.2) : 0.5;
        }
      }
      alarmLight.intensity = mode === 'alarm' ? 1.7 : 0;
      /* 빈 자리 · 방금 놓은 장비 */
      for (var ms in dyn.markers) {
        var mg = dyn.markers[ms];
        var ps = 0.62 + Math.sin(t * 2.4) * 0.07;
        var sp2 = mg.children[mg.children.length - 1];
        if (sp2 && sp2.isSprite) sp2.scale.setScalar(ps);
        if (mg.children[0] && mg.children[0].isMesh) mg.children[0].material.opacity = 0.45 + Math.sin(t * 2.4) * 0.22;
      }
      for (var slot in dyn.items) {
        var g3 = dyn.items[slot].g;
        if (g3.userData.popT > 0) {
          g3.userData.popT = Math.max(0, g3.userData.popT - dt * 1.6);
          var p = 1 - g3.userData.popT;
          var s = 1 + Math.sin(p * Math.PI) * 0.14;
          g3.scale.setScalar((g3.userData.baseScale || 1) * s);
        }
      }
    }

    return { scene: scene, dyn: dyn, pickRoots: pickRoots, setGear: setGear, update: update, cars: cars };
  }

  /* ======================= 환경맵 (금속 반사) ======================= */
  var ENV_CACHE = [];
  function getEnv(renderer) {
    for (var i = 0; i < ENV_CACHE.length; i++) if (ENV_CACHE[i].r === renderer) return ENV_CACHE[i].t;
    var s = new T.Scene();
    var c = cv(64, 64), x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#e8f1fb'); g.addColorStop(0.45, '#93a1b3');
    g.addColorStop(0.62, '#5b6673'); g.addColorStop(1, '#1c2129');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    var sg = new T.SphereGeometry(12, 24, 16);
    var st = tex(c); st.mapping = T.EquirectangularReflectionMapping;
    s.add(new T.Mesh(sg, new T.MeshBasicMaterial({ map: st, side: T.BackSide })));
    var pg = new T.PlaneGeometry(7, 4);
    [[-6, 5, -6], [6, 5, -4], [0, 7, 6], [-2, 3, 8]].forEach(function (p) {
      var m = new T.Mesh(pg, new T.MeshBasicMaterial({ color: 0xffffff }));
      m.position.set(p[0], p[1], p[2]); m.lookAt(0, 1, 0); s.add(m);
    });
    var pm = new T.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    var rt = pm.fromScene(s, 0.02);
    pm.dispose();
    sg.dispose(); pg.dispose();
    s.traverse(function (o) { if (o.material) o.material.dispose(); });
    ENV_CACHE.push({ r: renderer, t: rt.texture });
    return rt.texture;
  }
  var MATS_CACHE = [];
  function getMats(renderer) {
    for (var i = 0; i < MATS_CACHE.length; i++) if (MATS_CACHE[i].r === renderer) return MATS_CACHE[i].m;
    var m = makeMaterials(getEnv(renderer));
    MATS_CACHE.push({ r: renderer, m: m });
    return m;
  }

  /* ======================= 컨트롤러 ======================= */
  var VIEWS = {
    full: { az: 0.68, polar: 1.10, dist: 28.5, t: [0.3, 1.75, 0] },
    body: { az: 0.70, polar: 1.06, dist: 18.5, t: [-8.0, 1.4, 0] },
    paint: { az: 0.74, polar: 1.04, dist: 14.5, t: [-0.6, 1.5, 0] },
    asm: { az: 0.64, polar: 1.05, dist: 17, t: [6.6, 1.4, 0] }
  };

  function mount(canvas, cfg) {
    if (!ok) return null;
    cfg = cfg || {};
    var renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) { return null; }
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.setClearColor(0x000000, 0);

    var mats = getMats(renderer);
    var factory = makeFactory(mats, {});
    factory.setGear(cfg.gear || {});
    var scene = factory.scene;
    var camera = new T.PerspectiveCamera(38, 1, 0.4, 140);
    var raycaster = new T.Raycaster();
    var ndc = new T.Vector2();

    var mode = cfg.mode || 'auto';
    var cam = { az: VIEWS.full.az, polar: VIEWS.full.polar, dist: VIEWS.full.dist, target: new T.Vector3().fromArray(VIEWS.full.t) };
    var want = { az: cam.az, polar: cam.polar, dist: cam.dist, target: cam.target.clone() };

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var raf = 0, last = 0, running = false, t0 = 0;
    var frameAcc = 0, frameN = 0;

    function resize() {
      var w = canvas.clientWidth || canvas.parentNode && canvas.parentNode.clientWidth || 360;
      var h = canvas.clientHeight || canvas.parentNode && canvas.parentNode.clientHeight || 400;
      if (!w || !h) return;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = h / w > 1.02 ? 52 : 50;
      camera.updateProjectionMatrix();
    }

    function applyCamera(dt) {
      var k = 1 - Math.exp(-dt * 9);
      cam.az += (want.az - cam.az) * k;
      cam.polar += (want.polar - cam.polar) * k;
      cam.dist += (want.dist - cam.dist) * k;
      cam.target.lerp(want.target, k);
      var sp = Math.sin(cam.polar), cp = Math.cos(cam.polar);
      camera.position.set(
        cam.target.x + cam.dist * sp * Math.sin(cam.az),
        cam.target.y + cam.dist * cp,
        cam.target.z + cam.dist * sp * Math.cos(cam.az)
      );
      camera.lookAt(cam.target);
    }

    function setMode(m) {
      mode = (m === 'alarm' || m === 'teach') ? m : 'auto';
      var sm = mode === 'alarm' ? mats.screenAlarm : (mode === 'teach' ? mats.screenTeach : mats.screenAuto);
      factory.dyn.screens.forEach(function (s) { s.material = sm; });
    }

    function loop(now) {
      raf = requestAnimationFrame(loop);
      var dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      t0 += dt;
      applyCamera(dt);
      factory.update(t0, dt, mode);
      renderer.render(scene, camera);
      frameAcc += dt; frameN++;
      if (frameN >= 70) {
        var avg = frameAcc / frameN;
        frameAcc = 0; frameN = 0;
        if (avg > 0.028 && dpr > 1) { dpr = Math.max(1, dpr - 0.35); resize(); }
      }
    }

    function resume() {
      if (running) return;
      running = true; last = 0;
      raf = requestAnimationFrame(loop);
    }
    function pause() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    /* ---- 손가락 조작 ---- */
    var pointers = {}, drag = null, pinch = null;
    function localXY(e) {
      var r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    }
    function onDown(e) {
      if (e.button != null && e.button > 0) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 1) {
        drag = { x: e.clientX, y: e.clientY, moved: 0, t: Date.now() };
      } else if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
        drag = null;
      }
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) { } }
    }
    function onMove(e) {
      if (!pointers[e.pointerId]) return;
      var px = pointers[e.pointerId].x, py = pointers[e.pointerId].y;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length >= 2 && pinch) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 10) {
          want.dist = clamp(want.dist * (pinch / d), 6, 48);
          pinch = d;
        }
        e.preventDefault();
        return;
      }
      if (!drag) return;
      var dx = e.clientX - px, dy = e.clientY - py;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 3) {
        want.az -= dx * 0.006;
        want.polar = clamp(want.polar - dy * 0.0045, 0.32, 1.36);
        e.preventDefault();
      }
    }
    function onUp(e) {
      if (!pointers[e.pointerId]) { pointers = {}; drag = null; pinch = null; return; }
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) pinch = null;
      var was = drag;
      drag = null;
      if (!was || was.moved > 9 || Date.now() - was.t > 550) return;
      /* 탭 → 레이캐스팅 */
      var p = localXY(e);
      ndc.x = (p.x / p.w) * 2 - 1;
      ndc.y = -(p.y / p.h) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      var hits = raycaster.intersectObjects(factory.pickRoots, true);
      for (var i = 0; i < hits.length; i++) {
        var o = hits[i].object;
        while (o) {
          if (o.userData && o.userData.wsItem) { pickItem(o.userData.wsItem); return; }
          if (o.userData && o.userData.wsSlot) { if (cfg.onSlot) cfg.onSlot(o.userData.wsSlot); return; }
          o = o.parent;
        }
      }
    }
    function pickItem(id) {
      var it = null;
      for (var s in factory.dyn.items) if (factory.dyn.items[s].id === id) it = factory.dyn.items[s];
      if (it) {
        it.g.userData.popT = 1;
        if (it.g.userData.robot) it.g.userData.robot.cycle();
      }
      if (cfg.onItem) cfg.onItem(id);
    }
    function setCursorTip(e) { }
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove, { passive: false });
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', function (e) {
      want.dist = clamp(want.dist * (1 + (e.deltaY > 0 ? 0.08 : -0.08)), 6, 48);
      e.preventDefault();
    }, { passive: false });

    var io = null;
    try {
      io = new IntersectionObserver(function (ents) {
        ents.forEach(function (en) { if (en.isIntersecting) resume(); else pause(); });
      }, { threshold: 0.02 });
      io.observe(canvas);
    } catch (e) { }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) pause(); else resume();
    });

    resize();
    applyCamera(1);
    resume();

    var api = {
      setGear: function (g) { factory.setGear(g || {}); },
      setMode: setMode,
      view: function (key) {
        var v = VIEWS[key] || VIEWS.full;
        want.az = v.az; want.polar = v.polar; want.dist = v.dist;
        want.target.fromArray(v.t);
      },
      reset: function () { api.view('full'); },
      zoom: function (f) { want.dist = clamp(want.dist * f, 6, 48); },
      pop: function (slot) {
        var it = factory.dyn.items[slot];
        if (it) { it.g.userData.popT = 1; if (it.g.userData.robot) it.g.userData.robot.cycle(); }
      },
      resize: function () { resize(); },
      resume: resume,
      pause: pause,
      isRunning: function () { return running; },
      frameStats: function () { return { dpr: dpr }; },
      info: function () { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
      /* 화면 위 좌표 구하기 — 테스트·접근성 확인용 */
      probe: function () {
        var out = [], v = new T.Vector3();
        var w = canvas.clientWidth, h = canvas.clientHeight;
        function put(kind, key, obj, lift) {
          if (obj.userData.anchor) v.copy(obj.userData.anchor);
          else { obj.getWorldPosition(v); v.y += lift; }
          v.project(camera);
          out.push({ kind: kind, slot: key, id: obj.userData.wsItem || '', x: Math.round((v.x * 0.5 + 0.5) * w * 100) / 100, y: Math.round((-v.y * 0.5 + 0.5) * h * 100) / 100 });
        }
        for (var sl in factory.dyn.items) put('item', sl, factory.dyn.items[sl].g, 0.9);
        for (var ms in factory.dyn.markers) put('slot', ms, factory.dyn.markers[ms], 0.8);
        return out;
      },
      dispose: function () {
        pause();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        if (io) io.disconnect();
        scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
        renderer.dispose();
        try { var gl = renderer.getContext(); var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (e) { }
      }
    };
    setMode(mode);
    return api;
  }

  /* ======================= 정지 화면 (티어 카드) ======================= */
  var snapR = null, snapCache = {};
  function snapshot(gear, mode) {
    if (!ok) return '';
    var key = JSON.stringify(gear || {}) + '|' + (mode || 'auto');
    if (snapCache[key]) return snapCache[key];
    try {
      if (!snapR) {
        var c = document.createElement('canvas');
        snapR = new T.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true });
        snapR.outputEncoding = T.sRGBEncoding;
        snapR.toneMapping = T.ACESFilmicToneMapping;
        snapR.toneMappingExposure = 1.02;
        snapR.setClearColor(0x0b1016, 1);
      }
      var mats = getMats(snapR);
      var f = makeFactory(mats, gear || {});
      f.setGear(gear || {});
      var cam = new T.PerspectiveCamera(40, 680 / 452, 0.4, 140);
      var v = { az: 0.66, polar: 1.10, dist: 33, t: [0.2, 2.2, 0] };
      var sp = Math.sin(v.polar), cp = Math.cos(v.polar);
      cam.position.set(v.t[0] + v.dist * sp * Math.sin(v.az), v.t[1] + v.dist * cp, v.t[2] + v.dist * sp * Math.cos(v.az));
      cam.lookAt(new T.Vector3(v.t[0], v.t[1], v.t[2]));
      f.update(1.2, 0.016, mode || 'auto');
      snapR.setSize(680, 452, false);
      snapR.render(f.scene, cam);
      var url = snapR.domElement.toDataURL('image/jpeg', 0.86);
      f.scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      var keys = Object.keys(snapCache);
      if (keys.length > 8) delete snapCache[keys[0]];
      snapCache[key] = url;
      return url;
    } catch (e) { return ''; }
  }

  var ok = webglOK();
  window.FQB3D = {
    ok: ok,
    version: VERSION,
    mount: function (canvas, cfg) { try { return mount(canvas, cfg); } catch (e) { if (window.console) console.warn('[3D]', e); return null; } },
    snapshot: snapshot,
    slots: SLOT_DEF,
    robotItems: ROBOT_KIND
  };
})();
