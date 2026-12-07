/* =======================================================================
   🏭 실시간 3D 스마트 팩토리 — 4개 산업 라인(3공정 흐름)
     car   🚗 자동차      차체 → 도장 → 의장
     fab   💎 반도체 팹  웨이퍼 투입 → 노광·식각 → 패키징·검사
     ess   🔋 배터리·ESS 셀 적층·조립 → 충방전·에이징 → 모듈·팩 조립
     power ⚡ 전력·제어   수전·변압 → 제어·보호반 → 배전·부하
   three.js 는 vendor/three.min.js 로컬 번들(전역 THREE)을 쓴다.
   외부 CDN·CSP 위반·오프라인 문제를 피하려고 저장소 안에서만 불러온다.

   바깥(app.js)에 주는 것
     FQB3D.ok                      WebGL 사용 가능 여부
     FQB3D.mount(canvas, cfg)      컨트롤러
        cfg = { gear:{slot:itemId}, mode:'auto'|'alarm'|'teach',
                onItem(id), onSlot(slotId), onMode?(m) }
        ctl.setGear(gear) · setMode(m) · setLine(id) · view('full'|'z1'|'z2'|'z3')
        ctl.reset() · zoom(d) · resize() · resume() · pause() · pop(slot) · dispose()
     FQB3D.snapshot(gear, mode, line) 티어 화면 카드용 정지 화면(data URL)
     FQB3D.lines                  라인 정의(id·이름 키·공정 3개)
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

  var VERSION = 'ws3d-2';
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
  function screenTexture(kind, tag) {
    var key = 'scr' + kind + (tag || '');
    if (TEX[key]) return TEX[key];
    var c = cv(256, 160), x = c.getContext('2d');
    var col = kind === 'alarm' ? '#e0382c' : (kind === 'teach' ? '#e0a41e' : '#22a06b');
    x.fillStyle = '#0d1117'; x.fillRect(0, 0, 256, 160);
    x.fillStyle = '#141b24'; x.fillRect(8, 8, 240, 30);
    x.fillStyle = col; x.fillRect(8, 8, 6, 30);
    x.fillStyle = col; x.font = '700 20px Arial'; x.textBaseline = 'middle';
    x.fillText(kind === 'alarm' ? 'ALARM' : (kind === 'teach' ? 'TEACH' : 'AUTO'), 24, 23);
    x.fillStyle = '#5f6b7a'; x.font = '700 13px Arial';
    x.fillText(tag || 'LINE 01', 172, 23);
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
  function makeMaterials(env, tag) {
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
    m.screenAuto = new T.MeshBasicMaterial({ map: screenTexture('auto', tag) });
    m.screenAlarm = new T.MeshBasicMaterial({ map: screenTexture('alarm', tag) });
    m.screenTeach = new T.MeshBasicMaterial({ map: screenTexture('teach', tag) });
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

  /* ======================= 로봇 (6축 관절) =======================
     화낙·카와사키 같은 실제 산업용 6축 로봇의 실루엣을 따른다.
       앵커 플레이트·페데스탈 → J1 터릿(서보 하우징·케이블 드레스) →
       J2 하부 암(리브·밸런스 실린더) → J3 엘보우 → J4/J5/J6 손목 → 공정별 엔드이펙터
     조각은 재질별로 합쳐(merge) 메시 수를 줄인다. */
  function makeRobot(mats, kind) {
    var root = new T.Group();
    var shell = new MB('plastic'), dark = new MB('metal'), hi = new MB('metal');

    /* ---- 바닥: 앵커 플레이트 + 앵커 볼트 4개 + 페데스탈 ---- */
    dark.box(1.16, 0.06, 1.16, '#242a33', 0, 0.03, 0);
    dark.box(0.98, 0.04, 0.98, '#39414c', 0, 0.075, 0);
    [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]].forEach(function (q) {
      dark.cyl(0.055, 0.055, 0.07, 8, '#9aa3ae', q[0], 0.09, q[1]);
    });
    dark.cyl(0.44, 0.54, 0.2, 24, '#4a525e', 0, 0.19, 0);
    dark.cyl(0.47, 0.47, 0.03, 24, '#6d7683', 0, 0.3, 0);
    shell.cyl(0.39, 0.42, 0.12, 24, C.white, 0, 0.32, 0);
    var bm = dark.build(mats), bs = shell.build(mats);
    root.add(bm); if (bs) root.add(bs);

    /* ---- J1 터릿 ---- */
    var j1 = new T.Group(); j1.position.y = 0.36; root.add(j1);
    var b1 = new MB('plastic'), d1 = new MB('metal');
    b1.cyl(0.36, 0.4, 0.4, 24, C.white, 0, 0.2, 0);
    b1.cyl(0.37, 0.37, 0.05, 24, C.orange, 0, 0.39, 0);
    b1.box(0.46, 0.3, 0.5, C.white, 0, 0.5, 0);
    b1.box(0.5, 0.08, 0.54, C.orange2, 0, 0.64, 0);
    /* 뒤쪽 서보 모터 하우징 */
    d1.cyl(0.14, 0.14, 0.34, 16, '#39414c', 0, 0.46, -0.36, Math.PI / 2, 0, 0);
    d1.cyl(0.11, 0.11, 0.06, 14, '#8f98a4', 0, 0.46, -0.54, Math.PI / 2, 0, 0);
    /* 케이블 드레스 — 터릿 뒤에서 어깨로 올라가는 검은 관 */
    for (var cd = 0; cd < 4; cd++) {
      d1.cyl(0.042, 0.042, 0.2, 8, '#15181d', -0.02 + cd * 0.01, 0.38 + cd * 0.16, -0.42 + cd * 0.05, 0.32, 0, 0);
    }
    /* J2 모터 커버(양옆) */
    d1.cyl(0.17, 0.17, 0.12, 18, '#3a414c', 0, 0.62, 0.3, 0, 0, Math.PI / 2);
    d1.cyl(0.17, 0.17, 0.12, 18, '#3a414c', 0, 0.62, -0.3, 0, 0, Math.PI / 2);
    var m1a = b1.build(mats), m1b = d1.build(mats);
    if (m1b) j1.add(m1b); if (m1a) j1.add(m1a);

    /* ---- J2 하부 암 ---- */
    var j2 = new T.Group(); j2.position.y = 0.64; j1.add(j2);
    var b2 = new MB('plastic'), d2 = new MB('metal'), h2 = new MB('metal');
    /* 좌우 암 플레이트(사이를 벌려 리브가 보이게) */
    b2.box(0.15, 0.9, 0.19, C.orange, 0, 0.45, 0.19);
    b2.box(0.15, 0.9, 0.19, C.orange, 0, 0.45, -0.19);
    b2.box(0.3, 0.26, 0.44, C.orange2, 0, 0.12, 0);
    b2.box(0.22, 0.1, 0.46, C.white, 0, 0.88, 0);
    /* 리브 */
    for (var rb = 0; rb < 4; rb++) {
      b2.box(0.05, 0.62, 0.03, C.white, 0, 0.34 + rb * 0.14, 0.14, 0.5, 0, 0);
      b2.box(0.05, 0.62, 0.03, C.white, 0, 0.34 + rb * 0.14, -0.14, 0.5, 0, 0);
    }
    /* 밸런스 실린더 */
    d2.cyl(0.062, 0.062, 0.66, 14, '#8f98a4', 0.0, 0.42, -0.34, 0.5, 0, 0);
    h2.cyl(0.032, 0.032, 0.34, 12, '#e2e8f0', 0.0, 0.62, -0.2, 0.5, 0, 0);
    /* J2 축 · 베어링 링 */
    d2.cyl(0.145, 0.145, 0.44, 18, '#39414c', 0, 0.0, 0, 0, 0, Math.PI / 2);
    d2.cyl(0.1, 0.1, 0.46, 14, '#8f98a4', 0, 0.0, 0, 0, 0, Math.PI / 2);
    var m2a = b2.build(mats), m2b = d2.build(mats), m2c = h2.build(mats);
    if (m2b) j2.add(m2b); if (m2a) j2.add(m2a); if (m2c) j2.add(m2c);

    /* ---- J3 엘보우 ---- */
    var j3 = new T.Group(); j3.position.y = 0.94; j2.add(j3);
    var b3 = new MB('plastic'), d3 = new MB('metal');
    d3.cyl(0.15, 0.15, 0.42, 18, '#39414c', 0, 0.0, 0, 0, 0, Math.PI / 2);
    b3.box(0.28, 0.26, 0.34, C.orange2, 0, 0.04, 0);
    /* 측면 모터 하우징 */
    d3.cyl(0.12, 0.12, 0.18, 16, '#2b313a', 0.24, -0.02, 0, 0, 0, Math.PI / 2);
    d3.cyl(0.09, 0.09, 0.05, 14, '#8f98a4', 0.34, -0.02, 0, 0, 0, Math.PI / 2);
    /* 상부 암 (앞으로 살짝 기운 형태) */
    b3.box(0.24, 0.66, 0.28, C.white, 0, 0.38, 0);
    b3.box(0.28, 0.12, 0.32, C.orange, 0, 0.62, 0);
    b3.box(0.2, 0.1, 0.24, C.white, 0, 0.72, 0);
    var m3a = b3.build(mats), m3b = d3.build(mats);
    if (m3b) j3.add(m3b); if (m3a) j3.add(m3a);

    /* CO2 용접 — 상부 암에 와이어 송급기(피더) 박스 + 가스 호스 */
    if (kind === 'co2') {
      var wf = new MB('plastic'), wfd = new MB('metal');
      wf.box(0.22, 0.18, 0.18, '#2b313a', 0, 0.46, -0.18);
      wf.box(0.12, 0.1, 0.13, '#c9302c', 0, 0.46, -0.29);
      wf.box(0.1, 0.05, 0.04, '#e8eef6', 0, 0.52, -0.36);
      wfd.cyl(0.05, 0.05, 0.14, 10, '#8f98a4', 0, 0.46, -0.4, Math.PI / 2, 0, 0);
      wfd.cyl(0.017, 0.017, 0.5, 8, '#1b2028', 0.08, 0.4, -0.1, 0.5, 0, 0);
      var wfa = wf.build(mats), wfb = wfd.build(mats);
      if (wfa) j3.add(wfa); if (wfb) j3.add(wfb);
    }

    /* ---- J4/J5/J6 손목 ---- */
    var j4 = new T.Group(); j4.position.y = 0.76; j3.add(j4);
    var b4 = new MB('plastic'), d4 = new MB('metal');
    d4.cyl(0.11, 0.11, 0.16, 16, '#39414c', 0, 0.06, 0);
    b4.box(0.2, 0.2, 0.22, C.white, 0, 0.17, 0);
    d4.cyl(0.095, 0.095, 0.1, 14, '#8f98a4', 0, 0.28, 0);
    d4.cyl(0.075, 0.075, 0.08, 12, '#c6ccd6', 0, 0.35, 0);
    var tipY = 0.4;
    var fam = (kind === 'spot' || kind === 'co2') ? 'weld' : ((kind === 'spray' || kind === 'primer') ? 'spray' : 'asm');
    if (kind === 'spot') {
      /* C-건 스폿 용접기 — 구리 전극 팁이 마주 본다 */
      d4.box(0.2, 0.18, 0.2, '#2b313a', 0, 0.46, -0.06);
      d4.box(0.09, 0.44, 0.1, C.copper, 0, 0.62, 0.06);
      d4.box(0.1, 0.09, 0.3, C.copper, 0, 0.86, 0.2);
      d4.box(0.1, 0.08, 0.24, C.copper, 0, 0.36, 0.17);
      d4.cyl(0.035, 0.028, 0.12, 10, '#c98b4a', 0, 0.75, 0.32);
      d4.cyl(0.035, 0.028, 0.12, 10, '#c98b4a', 0, 0.47, 0.29);
      d4.box(0.24, 0.16, 0.2, '#39414c', 0, 0.5, -0.24);
      tipY = 0.62;
    } else if (kind === 'co2') {
      /* CO2 아크 토치 — 가는 곡선 목 + 노즐, 손목에 와이어 · 가스 호스 */
      d4.box(0.2, 0.16, 0.2, '#2b313a', 0, 0.44, -0.04);
      d4.cyl(0.045, 0.05, 0.18, 12, '#39414c', 0, 0.56, 0.03, 0.18, 0, 0);
      d4.cyl(0.032, 0.04, 0.24, 12, '#8f98a4', 0.02, 0.72, 0.08, 0.42, 0, 0);
      d4.cyl(0.022, 0.03, 0.14, 10, C.copper, 0.05, 0.86, 0.16, 0.52, 0, 0);
      d4.cone(0.055, 0.08, 12, '#c9a227', 0.07, 0.93, 0.2, 0.52, 0, 0);
      d4.cyl(0.018, 0.018, 0.34, 8, '#1b2028', -0.1, 0.55, -0.12, 0.9, 0, 0);
      d4.cyl(0.014, 0.014, 0.4, 8, '#2f6fb5', 0.12, 0.5, -0.16, 0.8, 0, 0);
      tipY = 0.98;
    } else if (kind === 'primer' || kind === 'spray') {
      /* 벨형 고속 회전 스프레이 노즐 */
      d4.cyl(0.09, 0.11, 0.16, 18, '#9aa6b4', 0, 0.42, 0);
      d4.cone(0.15, 0.12, 20, '#cfd6df', 0, 0.55, 0, Math.PI, 0, 0);
      d4.cyl(0.145, 0.145, 0.025, 20, '#e8eef6', 0, 0.61, 0);
      d4.torus(0.1, 0.014, '#8f98a4', 0, 0.48, 0, Math.PI / 2, 0, 0);
      d4.cyl(0.026, 0.026, 0.26, 8, '#1b2028', 0.1, 0.42, -0.1, 0.6, 0, 0);
      tipY = 0.64;
    } else if (kind === 'hanger') {
      /* 행거/핸들링 — 패널을 물고 오는 대형 지그 프레임 + 클램프 */
      d4.box(0.3, 0.14, 0.3, '#2b313a', 0, 0.42, 0);
      b4.box(1.14, 0.06, 0.08, '#e8b420', 0, 0.48, 0.34);
      b4.box(1.14, 0.06, 0.08, '#e8b420', 0, 0.48, -0.34);
      b4.box(0.06, 0.06, 0.74, '#e8b420', -0.55, 0.48, 0);
      b4.box(0.06, 0.06, 0.74, '#e8b420', 0.55, 0.48, 0);
      d4.box(0.08, 0.1, 0.08, '#2b313a', -0.5, 0.4, 0.3);
      d4.box(0.08, 0.1, 0.08, '#2b313a', 0.5, 0.4, 0.3);
      d4.box(0.08, 0.1, 0.08, '#2b313a', -0.5, 0.4, -0.3);
      d4.box(0.08, 0.1, 0.08, '#2b313a', 0.5, 0.4, -0.3);
      /* 들고 있는 패널 (사이드/루프 패널) */
      d4.box(1.02, 0.035, 0.62, '#c3cad4', 0, 0.36, 0);
      tipY = 0.36;
    } else if (kind === 'glass') {
      /* 글라스 석션 프레임 — 사각 프레임 + 패드 6개 */
      d4.box(0.32, 0.12, 0.26, '#39414c', 0, 0.42, 0);
      b4.box(0.86, 0.05, 0.05, '#8f98a4', 0, 0.44, 0.28);
      b4.box(0.86, 0.05, 0.05, '#8f98a4', 0, 0.44, -0.28);
      b4.box(0.05, 0.05, 0.6, '#8f98a4', -0.42, 0.44, 0);
      b4.box(0.05, 0.05, 0.6, '#8f98a4', 0.42, 0.44, 0);
      [[-0.34, 0.2], [0.34, 0.2], [-0.34, -0.2], [0.34, -0.2], [0, 0.2], [0, -0.2]].forEach(function (q) {
        d4.cyl(0.045, 0.05, 0.07, 10, '#1b2028', q[0], 0.36, q[1]);
      });
      d4.cyl(0.018, 0.018, 0.3, 8, '#2f6fb5', 0.2, 0.5, -0.12, 0.7, 0, 0);
      tipY = 0.34;
    } else {
      /* 휠 너트러너 — 다축 소켓 헤드 */
      d4.box(0.16, 0.18, 0.16, '#2b313a', 0, 0.44, 0);
      d4.cyl(0.045, 0.045, 0.14, 10, '#8f98a4', 0, 0.3, 0);
      d4.cyl(0.04, 0.04, 0.12, 10, '#c6ccd6', 0.1, 0.28, 0);
      d4.cyl(0.04, 0.04, 0.12, 10, '#c6ccd6', -0.1, 0.28, 0);
      d4.cyl(0.04, 0.04, 0.12, 10, '#c6ccd6', 0, 0.28, 0.1);
      d4.cyl(0.04, 0.04, 0.12, 10, '#c6ccd6', 0, 0.28, -0.1);
      d4.cyl(0.018, 0.018, 0.32, 8, '#15181d', 0.14, 0.44, -0.1, 0.8, 0, 0);
      tipY = 0.28;
    }
    var m4a = b4.build(mats), m4b = d4.build(mats);
    if (m4b) j4.add(m4b); if (m4a) j4.add(m4a);

    /* 용접 아크(주황 코어 + 하늘색 섬광) · 도장 미스트/분사 콘 */
    var fx = null, fx2 = null, fxCone = null;
    if (kind === 'spot' || kind === 'co2') {
      var fxCol = kind === 'co2' ? 0xbfe6ff : 0xffd08a;
      var fxCol2 = kind === 'co2' ? 0xffb066 : 0x9fe4ff;
      fx = new T.Sprite(new T.SpriteMaterial({ map: nozzleTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: fxCol }));
      fx.scale.setScalar(kind === 'co2' ? 0.3 : 0.42);
      fx.position.set(kind === 'co2' ? 0.07 : 0, tipY - (kind === 'co2' ? 0.02 : 0), kind === 'co2' ? 0.21 : 0.33);
      j4.add(fx);
      fx2 = new T.Sprite(new T.SpriteMaterial({ map: nozzleTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: fxCol2 }));
      fx2.scale.setScalar(kind === 'co2' ? 0.16 : 0.22);
      fx2.position.copy(fx.position);
      j4.add(fx2);
    } else if (kind === 'spray' || kind === 'primer') {
      fx = new T.Sprite(new T.SpriteMaterial({ map: nozzleTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: kind === 'primer' ? 0xe8eef6 : 0xbfe3ff }));
      fx.scale.setScalar(0.8);
      fx.position.set(0, tipY + 0.12, 0);
      j4.add(fx);
      /* 반투명 분사 콘 — 벨 아래로 퍼지는 안개 */
      var coneMat = new T.MeshBasicMaterial({ color: kind === 'primer' ? 0xe8eef6 : 0xcfe6ff, transparent: true, opacity: 0.12, depthWrite: false, side: T.DoubleSide });
      fxCone = new T.Mesh(new T.ConeGeometry(0.36, 1.0, 18, 1, true), coneMat);
      fxCone.position.set(0, tipY - 0.45, 0);
      j4.add(fxCone);
    }

    root.scale.setScalar(0.92);
    var joints = { j1: j1, j2: j2, j3: j3, j4: j4 };
    var pose = { a1: 0, a2: -0.3, a3: 0.85, a4: 0 };
    var cur = { a1: 0, a2: -0.3, a3: 0.85, a4: 0 };
    var phase = Math.random() * 6.28;
    var kindFactor = fam === 'spray' ? 1.15 : (fam === 'asm' ? 0.85 : 1);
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
        } else if (fam === 'weld') {
          pose.a1 = 0.55 * Math.sin(tt * 0.75) + 0.15 * Math.sin(tt * 2.1);
          pose.a2 = -0.42 + 0.3 * Math.sin(tt * 0.95 + 1.1);
          pose.a3 = 0.95 + 0.34 * Math.sin(tt * 1.3 + 0.4) * kindFactor;
          pose.a4 = 0.6 * Math.sin(tt * 1.7);
        } else if (fam === 'spray') {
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
          if (fam === 'weld') {
            /* CO2는 아크가 거의 계속 타고, 스폿은 점마다 짧게 터진다 */
            var on = mode !== 'alarm' && (kind === 'co2'
              ? (Math.sin(t * 13 + phase * 3) > -0.55 || cycle > 0.02)
              : (Math.sin(t * 9 + phase * 3) > 0.45 || cycle > 0.05));
            fx.visible = on; fx2.visible = on;
            fx.material.opacity = on ? (kind === 'co2' ? 0.5 + Math.random() * 0.35 : 0.6 + Math.random() * 0.4) : 0;
            fx.scale.setScalar(on ? (kind === 'co2' ? 0.2 + Math.random() * 0.18 : 0.3 + Math.random() * 0.35) : 0.1);
            fx2.material.opacity = on ? 0.45 + Math.random() * 0.5 : 0;
            fx2.scale.setScalar(on ? 0.12 + Math.random() * 0.16 : 0.06);
          } else {
            fx.visible = mode !== 'alarm';
            fx.material.opacity = mode === 'teach' ? 0.25 : 0.55;
            fx.scale.setScalar(0.7 + Math.sin(t * 5 + phase) * 0.12);
            if (fxCone) {
              fxCone.visible = mode !== 'alarm';
              fxCone.material.opacity = (mode === 'teach' ? 0.06 : 0.12) + 0.04 * Math.abs(Math.sin(t * 2.2 + phase));
              fxCone.scale.set(1, 1 + Math.sin(t * 1.7 + phase) * 0.06, 1);
            }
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
  function makeCar(mats, colorHex, thr) {
    thr = thr || {};
    var TH = {
      dash: thr.dash == null ? -9.5 : thr.dash,
      sides: thr.sides == null ? -7.7 : thr.sides,
      roof: thr.roof == null ? -5.7 : thr.roof,
      glass: thr.glass == null ? 4.9 : thr.glass,
      wheel: thr.wheel == null ? 7.2 : thr.wheel,
      light: thr.light == null ? 9.4 : thr.light
    };
    var g = new T.Group();
    var panelMat = new T.MeshStandardMaterial({ color: new T.Color('#b9bfc8'), metalness: 0.62, roughness: 0.26, envMap: mats.metal.envMap, envMapIntensity: 1.0 });

    /* ---------- ① 플로워: 언더바디 프레임 + 스키드 ---------- */
    var fm = new MB('metal');
    fm.box(4.34, 0.09, 0.14, '#2b313a', 0, 0.06, 0.72);
    fm.box(4.34, 0.09, 0.14, '#2b313a', 0, 0.06, -0.72);
    [1.7, 0.55, -0.6, -1.7].forEach(function (cx) { fm.box(0.12, 0.1, 1.5, '#2b313a', cx, 0.12, 0); });
    fm.box(4.3, 0.06, 1.5, '#b3bbc6', 0, 0.33, 0);
    fm.box(0.1, 0.04, 1.46, '#9aa3ae', 0, 0.37, 0);
    fm.box(2.1, 0.12, 0.34, '#a7b0bb', -0.2, 0.41, 0);
    fm.box(3.9, 0.05, 0.1, '#9aa3ae', 0, 0.4, 0.58);
    fm.box(3.9, 0.05, 0.1, '#9aa3ae', 0, 0.4, -0.58);
    [[1.28, 0.55], [1.28, -0.55], [-1.32, 0.55], [-1.32, -0.55]].forEach(function (q) {
      fm.cyl(0.13, 0.15, 0.34, 12, '#8f98a4', q[0], 0.54, q[1]);
      fm.box(0.3, 0.04, 0.3, '#7d8795', q[0], 0.72, q[1]);
      fm.cyl(0.09, 0.09, 0.12, 10, '#5c6673', q[0], 0.8, q[1]);
    });
    var floor = fm.build(mats);
    if (floor) g.add(floor);

    /* ---------- ② 대쉬: 카울 패널 · 크로스 빔 · 대쉬보드 ---------- */
    var dash = new T.Group();
    var dm = new MB('metal'), dp = new MB('plastic');
    dm.box(0.6, 0.48, 1.44, '#b9c0cb', 0.96, 0.66, 0, 0, 0, -0.42);
    dm.box(0.1, 0.1, 1.36, '#8f98a4', 0.52, 0.95, 0);
    dm.box(0.06, 0.42, 0.12, '#8f98a4', 0.52, 0.76, 0.6);
    dm.box(0.06, 0.42, 0.12, '#8f98a4', 0.52, 0.76, -0.6);
    dp.box(0.34, 0.24, 1.2, '#242a33', 0.7, 0.86, 0);
    dp.box(0.05, 0.16, 0.42, '#39414c', 0.52, 0.88, 0.32);
    var dm1 = dm.build(mats), dp1 = dp.build(mats);
    if (dm1) dash.add(dm1); if (dp1) dash.add(dp1);
    dash.visible = false;
    g.add(dash);

    /* ---------- ③ 사이드: 좌우 아우터 바디 패널 + 앞뒤 마감 ---------- */
    var LOW = [[-2.15, 0.34], [-2.13, 0.70], [-1.96, 0.80], [-1.30, 0.86], [-0.95, 0.91],
      [0.95, 0.91], [1.35, 0.88], [1.96, 0.82], [2.13, 0.66], [2.15, 0.34]];
    var sh = new T.Shape();
    sh.moveTo(LOW[0][0], LOW[0][1]);
    for (var i = 1; i < LOW.length; i++) sh.lineTo(LOW[i][0], LOW[i][1]);
    sh.lineTo(2.15, 0.2); sh.lineTo(-2.15, 0.2); sh.closePath();
    var pg = new T.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, steps: 1 });
    var sideL = new T.Mesh(pg, panelMat); sideL.position.z = 0.76;
    var sideR = new T.Mesh(pg, panelMat); sideR.position.z = -0.83;
    var sides = new T.Group(); sides.add(sideL); sides.add(sideR);
    var front = new T.Mesh(new T.BoxGeometry(0.1, 0.5, 1.5), panelMat);
    front.position.set(2.1, 0.6, 0); sides.add(front);
    var rear = new T.Mesh(new T.BoxGeometry(0.1, 0.48, 1.5), panelMat);
    rear.position.set(-2.1, 0.6, 0); sides.add(rear);
    var dl = new MB('metal');
    dl.box(0.02, 0.48, 0.02, '#7d8795', 0.78, 0.66, 0.81);
    dl.box(0.02, 0.48, 0.02, '#7d8795', -0.55, 0.66, 0.81);
    var dlm = dl.build(mats); if (dlm) sides.add(dlm);
    sides.visible = false;
    g.add(sides);

    /* ---------- ④ 루프: 루프 패널 + A/B/C 필러 ---------- */
    var roof = new T.Group();
    var roofMesh = new T.Mesh(new T.BoxGeometry(1.5, 0.045, 1.42), panelMat);
    roofMesh.position.set(-0.1, 1.36, 0); roof.add(roofMesh);
    var rail = new MB('metal');
    rail.box(1.44, 0.05, 0.05, '#9aa3ae', -0.1, 1.32, 0.68);
    rail.box(1.44, 0.05, 0.05, '#9aa3ae', -0.1, 1.32, -0.68);
    var railm = rail.build(mats); if (railm) roof.add(railm);
    var pil = new MB('metal');
    pil.box(0.07, 0.5, 0.07, '#b9bfc8', 0.66, 1.12, 0.68, 0, 0, 0.42);
    pil.box(0.07, 0.5, 0.07, '#b9bfc8', 0.66, 1.12, -0.68, 0, 0, 0.42);
    pil.box(0.07, 0.5, 0.07, '#b9bfc8', -0.68, 1.12, 0.68, 0, 0, -0.3);
    pil.box(0.07, 0.5, 0.07, '#b9bfc8', -0.68, 1.12, -0.68, 0, 0, -0.3);
    pil.box(0.06, 0.5, 0.06, '#b9bfc8', -0.12, 1.12, 0.71);
    pil.box(0.06, 0.5, 0.06, '#b9bfc8', -0.12, 1.12, -0.71);
    var pilm = pil.build(mats); if (pilm) { pilm.material = panelMat; roof.add(pilm); }
    roof.visible = false;
    g.add(roof);

    /* ---------- ⑤ 의장: 유리 · 좌석 · 바퀴 · 등화 ---------- */
    var asm = new T.Group();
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
    asm.add(cabin);
    /* 좌석 */
    var sm = new MB('plastic');
    [[-0.25, 0.36], [-0.25, -0.36]].forEach(function (q) {
      sm.box(0.46, 0.12, 0.44, '#242a33', q[0], 0.72, q[1]);
      sm.box(0.12, 0.52, 0.44, '#2b313a', q[0] - 0.24, 1.0, q[1]);
      sm.box(0.14, 0.16, 0.3, '#1b2028', q[0] - 0.24, 1.3, q[1]);
    });
    sm.box(1.4, 0.12, 1.4, '#242a33', -1.32, 0.72, 0);
    sm.box(0.1, 0.44, 1.4, '#2b313a', -1.98, 0.96, 0);
    var smm = sm.build(mats); if (smm) asm.add(smm);
    var sw = new MB('plastic');
    sw.torus(0.16, 0.025, '#1b2028', 0.42, 1.02, 0.36, 1.15, 0, 0);
    sw.cyl(0.03, 0.03, 0.34, 8, '#242a33', 0.52, 0.95, 0.36, 0, 0, 0.5);
    var swm = sw.build(mats); if (swm) asm.add(swm);
    /* 바퀴 */
    var wm = new MB('plastic');
    var wp = [[1.34, 0.78], [1.34, -0.78], [-1.34, 0.78], [-1.34, -0.78]];
    for (i = 0; i < 4; i++) {
      wm.cyl(0.35, 0.35, 0.24, 18, C.rubber, wp[i][0], 0.35, wp[i][1], Math.PI / 2, 0, 0);
      wm.cyl(0.19, 0.19, 0.25, 14, '#b6bec8', wp[i][0], 0.35, wp[i][1], Math.PI / 2, 0, 0);
      wm.cyl(0.07, 0.07, 0.27, 8, '#8f98a4', wp[i][0], 0.35, wp[i][1], Math.PI / 2, 0, 0);
    }
    var wheels = wm.build(mats); if (wheels) asm.add(wheels);
    /* 등화 · 사이드미러 — 헤드램프는 검사 게이트에서 켜진다 */
    var lf = new MB('plastic');
    lf.box(0.12, 0.08, 0.2, '#242a33', 0.62, 1.02, 0.86);
    lf.box(0.12, 0.08, 0.2, '#242a33', 0.62, 1.02, -0.86);
    var lights = lf.build(mats);
    var hl = new MB('plastic');
    hl.box(0.06, 0.1, 0.3, '#fff6d8', 2.12, 0.74, 0.55);
    hl.box(0.06, 0.1, 0.3, '#fff6d8', 2.12, 0.74, -0.55);
    var hlMesh = hl.build(mats);
    var hlMat = new T.MeshStandardMaterial({ color: '#fff6d8', emissive: new T.Color('#ffeaa6'), emissiveIntensity: 0, roughness: 0.4 });
    if (hlMesh) hlMesh.material = hlMat;
    var tl = new MB('plastic');
    tl.box(0.06, 0.1, 0.3, '#7d1f1b', -2.12, 0.76, 0.55);
    tl.box(0.06, 0.1, 0.3, '#7d1f1b', -2.12, 0.76, -0.55);
    var tlMesh = tl.build(mats);
    var tlMat = new T.MeshStandardMaterial({ color: '#7d1f1b', emissive: new T.Color('#e33a2c'), emissiveIntensity: 0, roughness: 0.5 });
    if (tlMesh) tlMesh.material = tlMat;

    /* 의장 단계별 묶음 — ① 유리·내장 ② 바퀴 ③ 등화 */
    var glassG = new T.Group();
    glassG.add(cabin);
    if (smm) glassG.add(smm);
    if (swm) glassG.add(swm);
    var wheelG = new T.Group(); if (wheels) wheelG.add(wheels);
    var lightG = new T.Group();
    if (lights) lightG.add(lights);
    if (hlMesh) lightG.add(hlMesh);
    if (tlMesh) lightG.add(tlMesh);
    glassG.visible = false; wheelG.visible = false; lightG.visible = false;
    asm.add(glassG); asm.add(wheelG); asm.add(lightG);
    asm.visible = false;
    g.add(asm);

    var target = new T.Color(colorHex), base = new T.Color('#b9bfc8');
    var primer = new T.Color('#d6dae0');
    var cur = new T.Color('#b9bfc8');
    return {
      group: g,
      update: function (x, paintT, stage) {
        /* 하도(프라이머) → 본도장(컬러) 두 단계 */
        var prime = clamp(paintT / 0.45, 0, 1);
        var color = clamp((paintT - 0.45) / 0.55, 0, 1);
        cur.copy(base).lerp(primer, prime);
        cur.lerp(target, color);
        panelMat.color.copy(cur);
        /* 차체(BIW) 조립 순서 — 플로워 → 대쉬 → 사이드 → 루프 */
        dash.visible = x > TH.dash;
        sides.visible = x > TH.sides;
        roof.visible = x > TH.roof;
        /* 의장 순서 — 유리·내장 → 바퀴 → 등화 점등 */
        glassG.visible = x > TH.glass;
        wheelG.visible = x > TH.wheel;
        lightG.visible = x > TH.light;
        var lit = x > TH.light + 0.5 ? 1 : 0;
        hlMat.emissiveIntensity = lit * 1.7;
        tlMat.emissiveIntensity = lit * 1.1;
      }
    };
  }

  /* ======================= 공장 구조물 ======================= */
  function addMesh(group, mb, mats, opts) {
    var m = mb.build(mats, opts);
    if (m) group.add(m);
    return m;
  }

  /* ---------- 바닥 · 벽 (홀 크기를 라인마다 받는다) ---------- */
  function hallOf(th) {
    var H = th.hall || { x0: -14.3, x1: 14.3, z: 5.3 };
    return { x0: H.x0, x1: H.x1, z: H.z, w: H.x1 - H.x0, d: H.z * 2, cx: (H.x0 + H.x1) / 2 };
  }

  function makeGround(mats, th) {
    var g = new T.Group();
    var H = hallOf(th);
    var pm = new MB('matte');
    pm.box(H.w + 0.4, 0.62, H.d + 0.4, th.pit, H.cx, -0.31, 0);
    pm.box(H.w + 0.6, 0.06, H.d + 0.6, th.deck, H.cx, -0.02, 0);
    addMesh(g, pm, mats);

    /* 바닥 색은 라인마다 다르다 — 재질을 복제해 현장 전체 재질을 건드리지 않는다 */
    var floorMat = mats.floor.clone();
    floorMat.color = new T.Color(th.floorTint);
    try {
      var t2 = mats.floor.map.clone();
      t2.needsUpdate = true;
      t2.wrapS = t2.wrapT = T.RepeatWrapping;
      t2.repeat.set(Math.max(2, H.w / 2.6), Math.max(2, H.d / 2.6));
      floorMat.map = t2;
    } catch (e) { }
    var floor = new T.Mesh(new T.PlaneGeometry(H.w, H.d - 0.2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(H.cx, 0.022, 0);
    g.add(floor);

    /* 라인 아래 어두운 통로 */
    var aisle = new T.Mesh(new T.PlaneGeometry(Math.max(4, H.w - 6), 3.5), new T.MeshStandardMaterial({ color: th.aisle, roughness: 0.92, metalness: 0.05, transparent: true, opacity: 0.42, depthWrite: false }));
    aisle.rotation.x = -Math.PI / 2; aisle.position.set(H.cx, 0.032, 0); g.add(aisle);

    /* 스튜디오 느낌의 바닥 빛 웅덩이 */
    var lc = cv(128, 128), lx = lc.getContext('2d');
    var lg2 = lx.createRadialGradient(64, 64, 2, 64, 64, 62);
    lg2.addColorStop(0, 'rgba(255,255,255,.5)'); lg2.addColorStop(0.55, 'rgba(220,235,255,.16)'); lg2.addColorStop(1, 'rgba(255,255,255,0)');
    lx.fillStyle = lg2; lx.fillRect(0, 0, 128, 128);
    var pool = new T.Mesh(new T.PlaneGeometry(H.w - 2, H.d - 1.6), new T.MeshBasicMaterial({ map: new T.CanvasTexture(lc), transparent: true, opacity: 0.3, depthWrite: false, blending: T.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(H.cx, 0.04, 0); g.add(pool);

    /* 공정 구분 바닥 띠 · 위험 표시 */
    var zl = new MB('matte');
    var zones = th.zones || [];
    zones.forEach(function (z) {
      var w = z[1] - z[0], cx = (z[0] + z[1]) / 2;
      zl.box(w, 0.02, 0.1, z[2], cx, 0.045, H.z - 0.45);
      zl.box(w, 0.02, 0.1, z[2], cx, 0.045, -H.z + 0.45);
    });
    addMesh(g, zl, mats);

    if (!th.props || th.props.hazard !== false) {
      var hz = new T.Mesh(new T.PlaneGeometry(H.w - 2, 0.18), mats.hazard);
      hz.rotation.x = -Math.PI / 2; hz.position.set(H.cx, 0.05, 1.12); g.add(hz);
      var hz2 = hz.clone(); hz2.position.z = -1.12; g.add(hz2);
    }
    return g;
  }

  function makeWalls(mats, th) {
    var g = new T.Group();
    var H = hallOf(th);
    var wallH = th.wallH || 3.5;
    var w = new MB('matte');
    w.box(H.w, wallH, 0.3, th.wall, H.cx, wallH / 2, -H.z - 0.06);
    w.box(H.w, 0.34, 0.34, th.wallBase, H.cx, 0.17, -H.z - 0.05);
    w.box(H.w, 0.12, 0.05, th.wallTrim, H.cx, 1.35, -H.z + 0.1);
    w.box(0.3, wallH, H.d, th.wall, H.x0 - 0.06, wallH / 2, 0);
    w.box(0.05, 0.34, H.d, th.wallBase, H.x0 + 0.1, 0.17, 0);
    w.box(0.3, wallH, H.d, th.wall, H.x1 + 0.06, wallH / 2, 0);
    for (var i = H.x0 + 2; i <= H.x1 - 2; i += 3.5) w.box(0.04, wallH - 0.2, 0.02, th.wallTrim, i, wallH / 2, -H.z + 0.1);
    addMesh(g, w, mats);

    /* 사무 코너 창문 */
    var win = new MB('plastic');
    var wx = H.x0 + 3.2;
    win.box(2.2, 1.1, 0.06, th.glassTint, wx, 2.35, -H.z + 0.11);
    win.box(2.2, 0.06, 0.08, '#7f8894', wx, 1.78, -H.z + 0.13);
    win.box(2.2, 0.06, 0.08, '#7f8894', wx, 2.92, -H.z + 0.13);
    addMesh(g, win, mats);

    /* 배관 · 케이블 트레이 */
    var p = new MB('plastic');
    var pipes = th.pipes;
    p.cyl(0.07, 0.07, H.w - 3, 10, pipes[0], H.cx, wallH - 0.5, -H.z + 0.34, 0, 0, Math.PI / 2);
    p.cyl(0.055, 0.055, H.w - 3, 10, pipes[1], H.cx, wallH - 0.68, -H.z + 0.4, 0, 0, Math.PI / 2);
    p.cyl(0.05, 0.05, H.w - 3, 10, pipes[2], H.cx, wallH - 0.84, -H.z + 0.32, 0, 0, Math.PI / 2);
    p.box(H.w - 3, 0.05, 0.4, '#6d7683', H.cx, wallH - 0.28, -H.z + 0.48);
    for (var k = H.x0 + 3; k <= H.x1 - 3; k += 4) p.box(0.05, 0.24, 0.05, '#6d7683', k, wallH - 0.4, -H.z + 0.48);
    addMesh(g, p, mats);

    /* 구조 트러스 + 매다는 조명 바 */
    var tr = new MB('metal');
    tr.box(H.w - 1, 0.1, 0.1, '#5c6673', H.cx, wallH - 0.1, -H.z + 0.3);
    addMesh(g, tr, mats);

    var lp = new T.MeshStandardMaterial({ color: '#ffffff', emissive: new T.Color('#eaf3ff'), emissiveIntensity: 1.35, roughness: 1 });
    var lg = new MB('matte');
    for (var lx = H.x0 + 4; lx <= H.x1 - 4; lx += 6) {
      lg.box(2.4, 0.07, 0.3, '#ffffff', lx, wallH - 0.35, -H.z + 0.9);
      lg.box(2.4, 0.07, 0.3, '#ffffff', lx, wallH - 0.35, 0);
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
    /* 라이트 아치 — 좌우 기둥 램프 + 바닥 빛 웅덩이 */
    var arc = new MB('matte');
    arc.box(0.08, 0.9, 0.12, '#dff3ff', 10.2, 2.2, 1.5);
    arc.box(0.08, 0.9, 0.12, '#dff3ff', 10.2, 2.2, -1.5);
    arc.box(0.08, 0.06, 3.1, '#dff3ff', 10.2, 2.72, 0);
    var am = arc.build(mats);
    if (am) { am.material = glowMat('#dff3ff', 1.4); g.add(am); }
    var pool = new T.Mesh(new T.PlaneGeometry(2.6, 3.6), new T.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.10, depthWrite: false, blending: T.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(10.2, 0.05, 0); g.add(pool);
    return g;
  }

  /* 도장 부스 출구 건조 오븐 — 따뜻한 히팅 램프 터널 */
  function makeOven(mats) {
    var g = new T.Group();
    var x0 = 2.4, x1 = 4.7, z = 2.35, h = 2.5;
    var m = new MB('metal'), p = new MB('plastic');
    [[x0, -z], [x1, -z], [x0, z], [x1, z]].forEach(function (q) {
      m.box(0.12, h, 0.12, '#8f98a4', q[0], h / 2, q[1]);
    });
    m.box(x1 - x0, 0.14, 0.14, '#8f98a4', (x0 + x1) / 2, h, -z);
    m.box(x1 - x0, 0.14, 0.14, '#8f98a4', (x0 + x1) / 2, h, z);
    m.box(x1 - x0, 0.12, z * 2 + 0.12, '#8f98a4', (x0 + x1) / 2, h + 0.1, 0);
    p.box(x1 - x0, h - 0.55, 0.1, '#e9eef4', (x0 + x1) / 2, (h - 0.55) / 2, z);
    p.box(x1 - x0, h - 0.55, 0.1, '#e9eef4', (x0 + x1) / 2, (h - 0.55) / 2, -z);
    for (var i = 0; i < 5; i++) p.box(0.05, 1.7, 0.42, '#f2e6d0', x0, 1.05, -1.7 + i * 0.85);
    addMesh(g, m, mats); addMesh(g, p, mats);
    /* 천장 히팅 램프 3줄 — 주황/적색 발광 */
    var lamps = new MB('matte');
    for (var lx = x0 + 0.35; lx < x1 - 0.1; lx += 0.45) {
      lamps.box(0.3, 0.05, 0.16, '#ff7a3c', lx, h - 0.2, 1.3);
      lamps.box(0.3, 0.05, 0.16, '#ff7a3c', lx, h - 0.2, -1.3);
      lamps.box(0.3, 0.05, 0.16, '#ffb066', lx, h - 0.2, 0);
    }
    var lm = lamps.build(mats);
    if (lm) { lm.material = glowMat('#ff7a3c', 1.9); g.add(lm); }
    var wl = new T.PointLight(0xff8a3c, 1.0, 9, 2);
    wl.position.set((x0 + x1) / 2, 2.0, 0); g.add(wl);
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
      glow.scale.setScalar(0.95);
      glow.position.set(p[0], 1.8, p[1]);
      g.add(glow);
      towers.push({ lamps: lamps, glow: glow });
    });
    return { group: g, towers: towers };
  }

  /* 공정 표지 — 숫자만 쓴다(언어에 상관없이 읽힌다) */
  function makeSigns(mats, th) {
    var g = new T.Group();
    var defs = [[-9.6, '01', th.signColors[0]], [-0.6, '02', th.signColors[1]], [7.6, '03', th.signColors[2]]];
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
  /* 로봇별 실제 역할 — 차체는 스폿·CO2·행거, 도장은 프라이머·벨, 의장은 글라스·너트러너 */
  var ROBOT_KIND = {
    arm: 'spot', arm2: 'co2', arm3: 'hanger',
    spray: 'primer', spray2: 'spray',
    asm: 'glass', asm2: 'nut'
  };
  var ROBOT_SCALE = { arm: 1.02, arm2: 0.97, arm3: 1.06, spray: 1.0, spray2: 0.95, asm: 1.02, asm2: 0.98 };

  /* ======================= 산업 라인 공용 도구 ======================= */
  /* 발광 재질 — 설비 위 표시등·LED 띠를 값싸게 만든다 */
  function glowMat(color, intensity) {
    return new T.MeshStandardMaterial({
      color: color, emissive: new T.Color(color), emissiveIntensity: intensity == null ? 1.5 : intensity,
      roughness: 0.42, metalness: 0.1
    });
  }
  function glowBox(parent, w, h, d, color, x, y, z, intensity) {
    var m = new T.Mesh(new T.BoxGeometry(w, h, d), glowMat(color, intensity));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function glowCyl(parent, r, h, color, x, y, z, intensity) {
    var m = new T.Mesh(new T.CylinderGeometry(r, r, h, 18), glowMat(color, intensity));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function addScreen(parent, mats, w, h, x, y, z, ry, dyn) {
    var s = new T.Mesh(new T.PlaneGeometry(w, h), mats.screenAuto);
    s.position.set(x, y, z); s.rotation.y = ry || 0;
    parent.add(s);
    dyn.screens.push(s);
    return s;
  }
  /* 웨이퍼 위 회로 패턴 — 캔버스 텍스처 한 장 */
  function waferGridTexture() {
    if (TEX.waferGrid) return TEX.waferGrid;
    var c = cv(256, 256), x = c.getContext('2d');
    x.fillStyle = '#8fb4dd'; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(28,56,96,.5)'; x.lineWidth = 2;
    for (var i = 0; i <= 8; i++) {
      x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32, 256); x.stroke();
      x.beginPath(); x.moveTo(0, i * 32); x.lineTo(256, i * 32); x.stroke();
    }
    x.fillStyle = 'rgba(220,240,255,.55)';
    for (var a = 0; a < 8; a++) for (var b = 0; b < 8; b++) x.fillRect(a * 32 + 6, b * 32 + 6, 20, 20);
    TEX.waferGrid = tex(c);
    return TEX.waferGrid;
  }
  /* 설비 상판 셀 — ESS 셀 블록 */
  function cellBlock(parent, mats, w, h, d, x, y, z, bodyCol) {
    var m = new MB('plastic');
    m.box(w, h, d, bodyCol || '#c9ced8', x, y, z);
    m.box(w * 0.72, 0.04, d * 0.7, '#2f6fb5', x, y + h / 2 + 0.02, z);
    m.cyl(0.045, 0.045, 0.07, 10, '#dfe4ea', x - w * 0.24, y + h / 2 + 0.05, z);
    m.cyl(0.045, 0.045, 0.07, 10, '#dfe4ea', x + w * 0.24, y + h / 2 + 0.05, z);
    addMesh(parent, m, mats);
  }

  /* ======================= 💎 반도체 팹 ======================= */
  function fabLine(scene, mats, dyn) {
    var g = new T.Group();

    /* --- 01 웨이퍼 투입: 스토커(FOUP 선반) · 로드포트 --- */
    var m = new MB('metal'), p = new MB('plastic');
    m.box(3.6, 0.1, 1.4, '#3a4450', -10.4, 0.05, -3.0);
    /* 뒤·옆만 막고 앞은 열어 FOUP 카세트가 보이게 */
    m.box(3.3, 2.7, 0.08, '#eef3f9', -10.4, 1.42, -3.6);
    m.box(0.1, 2.7, 1.2, '#eef3f9', -12.0, 1.42, -3.0);
    m.box(0.1, 2.7, 1.2, '#eef3f9', -8.8, 1.42, -3.0);
    m.box(3.38, 0.08, 1.28, '#cfd8e4', -10.4, 2.82, -3.0);
    m.box(0.06, 0.5, 1.2, '#2f6fb5', -12.06, 2.6, -3.0);
    for (var i = 0; i < 4; i++) m.box(3.06, 0.05, 1.04, '#c7d2e0', -10.4, 0.48 + i * 0.58, -3.0);
    addMesh(g, m, mats);
    for (var r = 0; r < 4; r++) for (var c = 0; c < 5; c++) {
      var fx = -11.6 + c * 0.6, fy = 0.68 + r * 0.58;
      p.box(0.42, 0.36, 0.46, (r + c) % 2 ? '#f7fafd' : '#e3ebf5', fx, fy, -3.02);
      p.box(0.28, 0.1, 0.03, '#2f6fb5', fx, fy + 0.02, -2.78);
      p.box(0.16, 0.03, 0.05, '#8c99a8', fx, fy - 0.15, -2.77);
    }
    addMesh(g, p, mats);
    /* 로드포트 + 로봇 암(작은 갠트리) */
    var lp = new MB('metal'), lp2 = new MB('plastic');
    lp.box(1.5, 0.9, 1.05, '#dbe4ee', -7.5, 0.45, -2.3);
    lp.box(1.54, 0.07, 1.09, '#b9c4d2', -7.5, 0.93, -2.3);
    lp2.box(0.9, 0.5, 0.06, '#182431', -7.5, 0.66, -1.74);
    lp2.box(0.5, 0.32, 0.4, '#f2f6fb', -7.5, 1.12, -2.3);
    lp2.box(0.9, 0.08, 0.12, '#8c99a8', -7.5, 1.32, -2.3);
    addMesh(g, lp, mats); addMesh(g, lp2, mats);
    addScreen(g, mats, 0.82, 0.44, -7.5, 0.68, -1.7, 0, dyn);

    /* --- 천장 OHT 반송 레일 + 캐리어 2대 (팹의 상징) --- */
    var railY = 3.05, railZ = -1.5;
    var rail = new MB('metal');
    rail.box(25.8, 0.12, 0.22, '#9aa6b4', -0.4, railY, railZ);
    rail.box(25.8, 0.04, 0.42, '#7d8896', -0.4, railY - 0.07, railZ);
    for (var rx = -13; rx <= 12.5; rx += 3.2) rail.box(0.06, 0.46, 0.06, '#7d8896', rx, railY + 0.26, railZ);
    addMesh(g, rail, mats);
    var carriers = [];
    for (var k = 0; k < 2; k++) {
      var cg = new T.Group();
      var cm = new MB('plastic');
      cm.box(0.72, 0.26, 0.52, '#f2f6fb', 0, 0, 0);
      cm.box(0.78, 0.07, 0.56, '#2f6fb5', 0, 0.16, 0);
      cm.box(0.05, 0.5, 0.05, '#8c99a8', -0.24, -0.36, 0);
      cm.box(0.05, 0.5, 0.05, '#8c99a8', 0.24, -0.36, 0);
      cm.box(0.62, 0.06, 0.42, '#cfd8e4', 0, -0.62, 0);
      cm.box(0.4, 0.34, 0.42, '#ffffff', 0, -0.84, 0);
      cm.box(0.26, 0.08, 0.03, '#2f6fb5', 0, -0.86, 0.22);
      var cmesh = cm.build(mats); if (cmesh) cg.add(cmesh);
      cg.position.set(-11 + k * 11, railY - 0.2, railZ);
      g.add(cg);
      carriers.push({ g: cg, ph: k * Math.PI });
    }
    dyn.motion.push(function (t, dt, mode) {
      var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.09 : 0.3);
      carriers.forEach(function (c) {
        c.g.position.x = -11 + 22 * (0.5 + 0.5 * Math.sin(t * sp + c.ph));
      });
    });

    /* --- 02 노광·식각: 노광기 게이트(노란 조명) + 에치 챔버 --- */
    var gx0 = -3.3, gx1 = 2.1, gz = 2.3, gh = 2.75;
    var f = new MB('metal'), w2 = new MB('plastic');
    [[gx0, -gz], [gx1, -gz], [gx0, gz], [gx1, gz]].forEach(function (q) {
      f.box(0.14, gh, 0.14, '#cfd8e4', q[0], gh / 2, q[1]);
    });
    f.box(gx1 - gx0, 0.14, 0.14, '#cfd8e4', (gx0 + gx1) / 2, gh, -gz);
    f.box(gx1 - gx0, 0.14, 0.14, '#cfd8e4', (gx0 + gx1) / 2, gh, gz);
    f.box(0.14, 0.14, gz * 2, '#cfd8e4', gx0, gh, 0);
    f.box(0.14, 0.14, gz * 2, '#cfd8e4', gx1, gh, 0);
    addMesh(g, f, mats);
    w2.box(gx1 - gx0 + 0.24, 0.09, gz * 2 + 0.24, '#f4f8fc', (gx0 + gx1) / 2, gh + 0.07, 0);
    w2.box(0.06, gh - 0.2, gz * 2, '#2f6fb5', gx0, gh / 2, 0);
    /* 안이 보이는 유리벽 */
    var gl = new T.Mesh(new T.PlaneGeometry(gx1 - gx0, gh - 0.75), mats.glass);
    gl.position.set((gx0 + gx1) / 2, (gh + 0.55) / 2, gz); g.add(gl);
    var gl2 = gl.clone(); gl2.position.z = -gz; g.add(gl2);
    /* 장비 하부 몸체 — 프레임만 서 있지 않고 기계로 읽히게 */
    w2.box(gx1 - gx0, 0.55, 0.1, '#eef3f9', (gx0 + gx1) / 2, 0.275, gz);
    w2.box(gx1 - gx0, 0.55, 0.1, '#eef3f9', (gx0 + gx1) / 2, 0.275, -gz);
    w2.box(0.1, 0.55, gz * 2, '#eef3f9', gx0, 0.275, 0);
    w2.box(0.1, 0.55, gz * 2, '#eef3f9', gx1, 0.275, 0);
    w2.box(gx1 - gx0, 0.09, 0.12, '#2f6fb5', (gx0 + gx1) / 2, 0.58, gz);
    w2.box(gx1 - gx0, 0.09, 0.12, '#2f6fb5', (gx0 + gx1) / 2, 0.58, -gz);
    /* 노광 렌즈 기둥 */
    var lens = new MB('metal');
    lens.cyl(0.42, 0.46, 0.5, 20, '#2b313a', -0.7, gh - 0.3, 0);
    lens.cyl(0.3, 0.3, 0.8, 20, '#3f4a58', -0.7, 2.05, 0);
    lens.cone(0.24, 0.4, 18, '#9aa6b4', -0.7, 1.55, 0, Math.PI, 0, 0);
    addMesh(g, lens, mats);
    glowCyl(g, 0.25, 0.03, '#ffd166', -0.7, 1.34, 0, 1.1);
    /* 황색 노광 조명 띠 (포토레지스트 구역) */
    glowBox(g, gx1 - gx0 - 0.6, 0.05, 0.16, '#ffd166', (gx0 + gx1) / 2, gh - 0.12, -1.5, 1.0);
    glowBox(g, gx1 - gx0 - 0.6, 0.05, 0.16, '#ffd166', (gx0 + gx1) / 2, gh - 0.12, 1.5, 1.0);
    var yl = new T.PointLight(0xffd166, 0.85, 12, 2); yl.position.set(-0.6, 2.5, 0); g.add(yl);
    /* 조작 패널 */
    w2.box(0.5, 1.0, 0.14, '#e6eef8', gx0 + 0.1, 1.1, 1.55);
    addScreen(g, mats, 0.4, 0.3, gx0 + 0.14, 1.25, 1.63, 0, dyn);

    /* 에치·증착 챔버 2기 */
    var ec = new MB('metal'), ep = new MB('plastic');
    ec.box(2.2, 0.5, 2.0, '#3a4450', 1.1, 0.25, -2.9);
    [0.35, 1.65].forEach(function (cx) {
      ec.cyl(0.52, 0.56, 0.85, 22, '#c9d3df', cx, 0.95, -2.9);
      ec.cyl(0.58, 0.58, 0.08, 22, '#8c99a8', cx, 1.4, -2.9);
      ec.cyl(0.1, 0.1, 0.5, 12, '#b9c4d2', cx, 1.66, -2.9);
      ep.cyl(0.36, 0.36, 0.06, 18, '#2f6fb5', cx, 1.45, -2.9);
    });
    ep.cyl(0.06, 0.06, 2.0, 10, '#5c9b6a', 1.0, 1.85, -3.6, 0, 0, Math.PI / 2);
    addMesh(g, ec, mats); addMesh(g, ep, mats);
    addScreen(g, mats, 0.7, 0.4, 1.1, 1.25, -1.94, 0, dyn);

    /* --- 03 패키징·검사: 다이 본더(픽 헤드 동작) · 테스트 핸들러 --- */
    var db = new MB('metal'), dbp = new MB('plastic');
    db.box(2.4, 0.8, 1.5, '#dbe4ee', 4.8, 0.4, -2.6);
    db.box(2.5, 0.07, 1.6, '#b9c4d2', 4.8, 0.83, -2.6);
    db.box(0.08, 1.3, 0.08, '#8c99a8', 3.9, 1.5, -2.6);
    db.box(0.08, 1.3, 0.08, '#8c99a8', 5.7, 1.5, -2.6);
    db.box(1.9, 0.1, 0.1, '#8c99a8', 4.8, 2.15, -2.6);
    addMesh(g, db, mats);
    dbp.box(1.4, 0.05, 0.5, '#2b313a', 4.8, 0.88, -2.6);
    addMesh(g, dbp, mats);
    var head = new T.Group();
    var hm = new MB('metal');
    hm.box(0.26, 0.3, 0.26, '#39414c', 0, 0, 0);
    hm.cone(0.06, 0.16, 10, '#d3a02a', 0, -0.22, 0, Math.PI, 0, 0);
    var hmesh = hm.build(mats); if (hmesh) head.add(hmesh);
    head.position.set(4.8, 1.95, -2.6);
    g.add(head);
    dyn.motion.push(function (t, dt, mode) {
      var k = mode === 'alarm' ? 0 : Math.sin(t * (mode === 'teach' ? 1.2 : 3.4));
      head.position.y = 1.95 + Math.min(0, k) * 0.42;
      head.position.x = 4.8 + (mode === 'alarm' ? 0 : Math.sin(t * 1.1) * 0.5);
    });

    var th = new MB('metal'), thp = new MB('plastic');
    th.box(2.2, 0.8, 1.5, '#e6eef8', 8.2, 0.4, -2.6);
    th.box(2.3, 0.07, 1.6, '#b9c4d2', 8.2, 0.83, -2.6);
    thp.box(1.5, 0.05, 0.8, '#1f4d3a', 8.2, 0.88, -2.55);
    thp.box(0.5, 0.12, 0.34, '#2b313a', 7.8, 0.94, -2.4);
    thp.box(0.5, 0.12, 0.34, '#2b313a', 8.6, 0.94, -2.4);
    th.box(0.9, 0.06, 0.06, '#8c99a8', 8.2, 2.0, -2.9);
    th.box(0.06, 0.9, 0.06, '#8c99a8', 8.2, 1.2, -3.1);
    addMesh(g, th, mats); addMesh(g, thp, mats);
    addScreen(g, mats, 0.8, 0.45, 8.2, 1.62, -3.05, 0, dyn);
    /* 검사 램프 3색 */
    var inspLamps = [];
    ['#3ddc84', '#f0b429', '#e0453a'].forEach(function (col, idx) {
      var lm = new T.Mesh(new T.SphereGeometry(0.07, 12, 8), glowMat(col, 0.2));
      lm.position.set(9.9, 1.2 + idx * 0.16, -2.6);
      g.add(lm); inspLamps.push(lm);
    });
    dyn.motion.push(function (t, dt, mode) {
      var base = mode === 'alarm' ? 2 : (mode === 'teach' ? 1 : 0);
      inspLamps.forEach(function (lm, idx) { lm.material.emissiveIntensity = idx === base ? 1.9 : 0.08; });
    });

    /* 칩 트레이 더미 + 테이프 릴 */
    var trays = new MB('plastic');
    for (var s2 = 0; s2 < 4; s2++) trays.box(1.1, 0.08, 0.9, '#2b313a', 6.4, 0.06 + s2 * 0.1, 3.4);
    for (var s3 = 0; s3 < 4; s3++) trays.box(1.1, 0.08, 0.9, '#2b313a', 10.6, 0.06 + s3 * 0.1, 3.4);
    addMesh(g, trays, mats);
    var reels = new MB('plastic');
    [2.8, 3.3].forEach(function (rx2, ri) {
      reels.cyl(0.32, 0.32, 0.12, 20, '#eef3f9', rx2, 0.36, 4.15 - ri * 0.0, Math.PI / 2, 0, 0);
      reels.cyl(0.12, 0.12, 0.14, 12, '#2f6fb5', rx2, 0.36, 4.15, Math.PI / 2, 0, 0);
    });
    addMesh(g, reels, mats);

    scene.add(g);

    /* --- 제품: 웨이퍼 캐리어 → 패턴 웨이퍼 → 칩 트레이 --- */
    var N = 5, START = -11.9, SPAN = 23.8, SPEED = 0.72;
    var items = [];
    var grid = waferGridTexture();
    for (var ci = 0; ci < N; ci++) {
      var pg = new T.Group();
      var pm = new MB('metal'), pp = new MB('plastic');
      pm.box(1.2, 0.08, 0.94, '#39414c', 0, 0.04, 0);
      pp.box(1.04, 0.05, 0.8, '#c7d2e0', 0, 0.1, 0);
      [[-0.5, -0.36], [-0.5, 0.36], [0.5, -0.36], [0.5, 0.36]].forEach(function (q) {
        pp.box(0.05, 0.16, 0.05, '#8c99a8', q[0], 0.2, q[1]);
      });
      var base = pm.build(mats), base2 = pp.build(mats);
      if (base) pg.add(base); if (base2) pg.add(base2);
      var bareMat = new T.MeshStandardMaterial({ color: '#cfdae7', metalness: 0.92, roughness: 0.1, envMap: mats.metal.envMap, envMapIntensity: 1.5 });
      var waferA = new T.Mesh(new T.CylinderGeometry(0.4, 0.4, 0.02, 40), bareMat);
      waferA.position.y = 0.14; pg.add(waferA);
      var patMat = new T.MeshStandardMaterial({
        color: '#8fb4dd', metalness: 0.82, roughness: 0.16, map: grid,
        emissive: new T.Color('#1b3a5c'), emissiveIntensity: 0.3,
        envMap: mats.metal.envMap, envMapIntensity: 1.3
      });
      var waferB = new T.Mesh(new T.CylinderGeometry(0.4, 0.4, 0.022, 40), patMat);
      waferB.position.y = 0.142; waferB.visible = false; pg.add(waferB);
      /* 패키징된 칩 4×4 */
      var chips = new T.Group();
      var cbm = new MB('plastic');
      for (var cr = 0; cr < 4; cr++) for (var cc = 0; cc < 4; cc++) {
        cbm.box(0.15, 0.03, 0.15, '#1b2028', -0.27 + cc * 0.18, 0.03, -0.27 + cr * 0.18);
        cbm.box(0.16, 0.008, 0.16, '#d3a02a', -0.27 + cc * 0.18, 0.012, -0.27 + cr * 0.18);
      }
      var cmesh2 = cbm.build(mats); if (cmesh2) chips.add(cmesh2);
      chips.position.y = 0.14; chips.visible = false; pg.add(chips);
      pg.position.set(START + ci * (SPAN / N), 0.74, 0);
      scene.add(pg);
      items.push({ g: pg, x: START + ci * (SPAN / N), a: waferA, b: waferB, chips: chips });
    }
    return {
      update: function (t, dt, mode) {
        var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? SPEED * 0.25 : SPEED);
        for (var i2 = 0; i2 < items.length; i2++) {
          var it = items[i2];
          if (mode !== 'alarm') {
            it.x += sp * dt;
            if (it.x > START + SPAN) it.x -= SPAN;
          }
          var done = it.x > 2.4;
          var packed = it.x > 8.0;
          it.g.position.x = it.x;
          it.a.visible = !done;
          it.b.visible = done && !packed;
          it.chips.visible = packed;
        }
      }
    };
  }

  /* ======================= 🔋 배터리·ESS 라인 ======================= */
  function essLine(scene, mats, dyn) {
    var g = new T.Group();

    /* --- 01 셀 적층·조립: 셀 매거진 + 적층 갠트리 --- */
    var m = new MB('metal'), p = new MB('plastic');
    m.box(3.4, 0.1, 1.4, '#3a4450', -10.2, 0.05, -3.05);
    m.box(3.2, 2.4, 0.08, '#dfe6ee', -10.2, 1.25, -3.6);
    m.box(0.1, 2.4, 1.2, '#dfe6ee', -11.8, 1.25, -3.05);
    m.box(0.1, 2.4, 1.2, '#dfe6ee', -8.6, 1.25, -3.05);
    m.box(3.24, 0.08, 1.22, '#c2ccd8', -10.2, 2.45, -3.05);
    for (var i = 0; i < 3; i++) m.box(3.0, 0.05, 1.02, '#c2ccd8', -10.2, 0.5 + i * 0.72, -3.05);
    addMesh(g, m, mats);
    for (var r = 0; r < 3; r++) for (var c = 0; c < 7; c++) {
      var cx2 = -11.5 + c * 0.44, cy2 = 0.7 + r * 0.72;
      p.box(0.34, 0.44, 0.6, (r + c) % 3 === 0 ? '#9fb6d4' : '#c9ced8', cx2, cy2, -3.05);
      p.box(0.24, 0.03, 0.44, '#2f6fb5', cx2, cy2 + 0.24, -3.05);
    }
    addMesh(g, p, mats);
    /* 적층 갠트리 — 흡착 헤드가 오르내린다 */
    var gm = new MB('metal');
    gm.box(0.1, 1.9, 0.1, '#8c99a8', -7.9, 0.95, -2.3);
    gm.box(0.1, 1.9, 0.1, '#8c99a8', -6.5, 0.95, -2.3);
    gm.box(1.6, 0.1, 0.12, '#8c99a8', -7.2, 1.92, -2.3);
    addMesh(g, gm, mats);
    var stackHead = new T.Group();
    var shm = new MB('plastic');
    shm.box(0.5, 0.16, 0.6, '#39414c', 0, 0, 0);
    shm.box(0.4, 0.04, 0.5, '#2f6fb5', 0, -0.1, 0);
    var shmesh = shm.build(mats); if (shmesh) stackHead.add(shmesh);
    stackHead.position.set(-7.2, 1.6, -2.3);
    g.add(stackHead);
    dyn.motion.push(function (t, dt, mode) {
      var k = mode === 'alarm' ? 0 : Math.sin(t * (mode === 'teach' ? 1.0 : 2.6));
      stackHead.position.y = 1.55 + k * 0.18;
      stackHead.position.x = -7.2 + (mode === 'alarm' ? 0 : Math.sin(t * 0.8) * 0.7);
    });
    addScreen(g, mats, 0.7, 0.4, -8.4, 1.1, -2.42, 0, dyn);

    /* --- 02 충방전·에이징: 채널 랙(셀마다 LED) + 케이블 --- */
    var ar = new MB('metal'), arp = new MB('plastic');
    ar.box(4.8, 0.1, 1.3, '#3a4450', -0.5, 0.05, -3.1);
    /* 뒤판만 두고 앞은 열린 채널 랙 */
    ar.box(4.6, 2.7, 0.08, '#dfe6ee', -0.5, 1.4, -3.66);
    ar.box(0.1, 2.7, 1.15, '#dfe6ee', -2.8, 1.4, -3.1);
    ar.box(0.1, 2.7, 1.15, '#dfe6ee', 1.8, 1.4, -3.1);
    ar.box(4.66, 0.08, 1.2, '#c2ccd8', -0.5, 2.78, -3.1);
    for (var s = 0; s < 5; s++) ar.box(4.4, 0.04, 1.0, '#c2ccd8', -0.5, 0.52 + s * 0.48, -3.1);
    for (var dv = 0; dv <= 9; dv++) ar.box(0.04, 2.2, 1.0, '#b7c2cf', -2.55 + dv * 0.5, 1.62, -3.1);
    addMesh(g, ar, mats);
    var cellLeds = [];
    for (var rr = 0; rr < 5; rr++) for (var cc2 = 0; cc2 < 9; cc2++) {
      var ex = -2.55 + cc2 * 0.5, ey = 0.72 + rr * 0.48;
      arp.box(0.3, 0.34, 0.5, '#c9ced8', ex, ey, -3.1);
      arp.box(0.2, 0.02, 0.36, '#8aa7c8', ex, ey + 0.19, -3.1);
      var led = new T.Mesh(new T.SphereGeometry(0.035, 8, 6), glowMat('#3ddc84', 0.25));
      led.position.set(ex + 0.18, ey + 0.14, -2.82);
      g.add(led); cellLeds.push(led);
    }
    addMesh(g, arp, mats);
    dyn.motion.push(function (t, dt, mode) {
      var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.4 : 1.4);
      for (var q = 0; q < cellLeds.length; q++) {
        var on = mode !== 'alarm' && Math.sin(t * sp + q * 0.7) > 0.15;
        cellLeds[q].material.emissiveIntensity = on ? 1.7 : 0.08;
        cellLeds[q].material.color.set(mode === 'alarm' ? '#e0453a' : '#3ddc84');
      }
    });
    /* 케이블 트레이 — 랙 위로 뻗는 전원선 */
    var cab = new MB('plastic');
    ['#c9302c', '#2b313a', '#2f6fb5'].forEach(function (col, ci) {
      cab.cyl(0.035, 0.035, 3.2, 8, col, -2.1 + ci * 0.08, 2.95, -2.6, 0, 0, Math.PI / 2);
    });
    cab.box(4.8, 0.06, 0.42, '#6d7683', -0.5, 3.06, -2.6);
    addMesh(g, cab, mats);
    addScreen(g, mats, 0.9, 0.5, -3.2, 1.7, -2.5, 0, dyn);

    /* --- 03 모듈·팩 조립: 팩 지그 + 호이스트 + 완성 팩 적재 --- */
    var pf = new MB('metal'), pfp = new MB('plastic');
    pf.box(2.6, 0.6, 1.6, '#c2ccd8', 5.0, 0.3, -3.0);
    pf.box(2.7, 0.06, 1.7, '#9aa6b4', 5.0, 0.62, -3.0);
    pf.box(0.12, 0.5, 0.12, '#8c99a8', 3.8, 0.9, -3.7);
    pf.box(0.12, 0.5, 0.12, '#8c99a8', 6.2, 0.9, -3.7);
    pf.box(2.5, 0.1, 0.12, '#8c99a8', 5.0, 1.15, -3.7);
    addMesh(g, pf, mats);
    var hook = new T.Group();
    var hk = new MB('metal');
    hk.box(0.06, 0.7, 0.06, '#8c99a8', 0, 0.35, 0);
    hk.box(0.7, 0.08, 0.4, '#39414c', 0, 0, 0);
    var hkmesh = hk.build(mats); if (hkmesh) hook.add(hkmesh);
    hook.position.set(5.0, 1.05, -3.7);
    g.add(hook);
    dyn.motion.push(function (t, dt, mode) {
      hook.position.x = 5.0 + (mode === 'alarm' ? 0 : Math.sin(t * 0.7) * 0.9);
      hook.position.y = 1.05 + (mode === 'alarm' ? 0 : Math.abs(Math.sin(t * 0.7)) * 0.25);
    });
    var packs = new MB('plastic');
    for (var pk = 0; pk < 3; pk++) {
      packs.box(1.2, 0.66, 0.9, '#b9c4d2', 8.4 + (pk % 2) * 0.02, 0.34 + pk * 0.7, -3.0);
      packs.box(1.0, 0.06, 0.7, '#2f6fb5', 8.4, 0.69 + pk * 0.7, -3.0);
      packs.box(0.5, 0.14, 0.03, '#eef3f9', 8.4, 0.42 + pk * 0.7, -2.54);
    }
    for (var pk2 = 0; pk2 < 2; pk2++) {
      packs.box(1.2, 0.66, 0.9, '#b9c4d2', 10.2, 0.34 + pk2 * 0.7, -3.0);
      packs.box(1.0, 0.06, 0.7, '#2f6fb5', 10.2, 0.69 + pk2 * 0.7, -3.0);
    }
    addMesh(g, packs, mats);
    var pst = new MB('metal');
    pst.box(0.07, 1.3, 0.07, '#8c99a8', 6.6, 0.65, -3.3);
    addMesh(g, pst, mats);
    addScreen(g, mats, 0.7, 0.42, 6.6, 1.38, -3.26, 0, dyn);

    scene.add(g);

    /* --- 제품: 셀 → 모듈 → 팩 --- */
    var N = 5, START = -11.9, SPAN = 23.8, SPEED = 0.7;
    var items = [];
    for (var ci = 0; ci < N; ci++) {
      var pg = new T.Group();
      var pm2 = new MB('metal'), pp2 = new MB('plastic');
      pm2.box(1.26, 0.08, 0.98, '#39414c', 0, 0.04, 0);
      pp2.box(1.1, 0.05, 0.84, '#c7d2e0', 0, 0.1, 0);
      var b1 = pm2.build(mats), b2 = pp2.build(mats);
      if (b1) pg.add(b1); if (b2) pg.add(b2);
      /* stage 0 — 단일 셀 */
      var one = new T.Group();
      var om = new MB('plastic');
      om.box(0.42, 0.52, 0.66, '#c9ced8', 0, 0.32, 0);
      om.box(0.32, 0.04, 0.5, '#2f6fb5', 0, 0.6, 0);
      om.cyl(0.05, 0.05, 0.08, 10, '#dfe4ea', -0.12, 0.64, 0);
      om.cyl(0.05, 0.05, 0.08, 10, '#dfe4ea', 0.12, 0.64, 0);
      var omesh = om.build(mats); if (omesh) one.add(omesh);
      pg.add(one);
      /* stage 1 — 모듈(셀 6개 + 프레임) */
      var mod = new T.Group();
      var mm = new MB('metal'), mp = new MB('plastic');
      mm.box(1.0, 0.07, 0.72, '#39414c', 0, 0.14, 0);
      mm.box(1.0, 0.07, 0.07, '#8c99a8', 0, 0.5, 0.34);
      mm.box(1.0, 0.07, 0.07, '#8c99a8', 0, 0.5, -0.34);
      for (var q = 0; q < 6; q++) {
        mp.box(0.13, 0.34, 0.62, q % 2 ? '#9fb6d4' : '#c9ced8', -0.42 + q * 0.168, 0.34, 0);
        mp.box(0.02, 0.05, 0.5, '#2f6fb5', -0.42 + q * 0.168, 0.52, 0);
      }
      var mmesh = mm.build(mats), mmesh2 = mp.build(mats);
      if (mmesh) mod.add(mmesh); if (mmesh2) mod.add(mmesh2);
      mod.visible = false; pg.add(mod);
      /* stage 2 — 팩(모듈 2열 + 상판) */
      var pack = new T.Group();
      var km = new MB('metal'), kp = new MB('plastic');
      km.box(1.14, 0.72, 0.9, '#b9c4d2', 0, 0.46, 0);
      km.box(1.18, 0.05, 0.94, '#8c99a8', 0, 0.84, 0);
      kp.box(0.96, 0.03, 0.74, '#2f6fb5', 0, 0.87, 0);
      kp.box(0.5, 0.16, 0.02, '#eef3f9', 0, 0.46, 0.46);
      km.box(0.08, 0.6, 0.06, '#6d7683', 0.56, 0.44, 0.3);
      var kmesh = km.build(mats), kmesh2 = kp.build(mats);
      if (kmesh) pack.add(kmesh); if (kmesh2) pack.add(kmesh2);
      pack.visible = false; pg.add(pack);
      /* 충전 중 표시 LED */
      var chg = new T.Mesh(new T.SphereGeometry(0.05, 10, 8), glowMat('#3ddc84', 0.2));
      chg.position.set(0.34, 0.9, 0.34); pg.add(chg);
      pg.position.set(START + ci * (SPAN / N), 0.74, 0);
      scene.add(pg);
      items.push({ g: pg, x: START + ci * (SPAN / N), one: one, mod: mod, pack: pack, led: chg });
    }
    return {
      update: function (t, dt, mode) {
        var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? SPEED * 0.25 : SPEED);
        for (var i2 = 0; i2 < items.length; i2++) {
          var it = items[i2];
          if (mode !== 'alarm') {
            it.x += sp * dt;
            if (it.x > START + SPAN) it.x -= SPAN;
          }
          var modOn = it.x > 1.8, packOn = it.x > 6.6;
          it.g.position.x = it.x;
          it.one.visible = it.x <= 1.8;
          it.mod.visible = modOn && !packOn;
          it.pack.visible = packOn;
          var charging = it.x > -3.2 && it.x < 2.4 && mode !== 'alarm';
          it.led.material.emissiveIntensity = charging ? (0.6 + 0.7 * Math.abs(Math.sin(t * 3))) : 0.05;
          it.led.material.color.set(mode === 'alarm' ? '#e0453a' : '#3ddc84');
        }
      }
    };
  }

  /* ======================= ⚡ 전력·제어 라인 ======================= */
  function powerLine(scene, mats, dyn) {
    var g = new T.Group();

    /* --- 01 수전·변압: 변압기 + 철구(부싱) + 피뢰기 --- */
    var m = new MB('metal'), p = new MB('plastic');
    m.box(3.2, 0.16, 2.2, '#4a5058', -9.8, 0.08, -3.0);
    m.box(2.4, 1.8, 1.6, '#6f7a86', -9.8, 1.0, -3.0);
    m.box(2.5, 0.08, 1.7, '#8c99a8', -9.8, 1.93, -3.0);
    /* 방열 핀 */
    for (var fi = 0; fi < 7; fi++) {
      m.box(0.05, 1.5, 1.7, '#59636f', -10.9 + fi * 0.36, 1.0, -3.0);
    }
    /* 부싱 3상 + 보존기 */
    [-0.7, 0, 0.7].forEach(function (bx) {
      m.cyl(0.11, 0.16, 0.55, 12, '#dfe4ea', -9.8 + bx, 2.22, -3.0);
      m.cyl(0.2, 0.2, 0.06, 12, '#b9c4d2', -9.8 + bx, 1.97, -3.0);
      m.cyl(0.05, 0.05, 0.09, 8, '#c9a227', -9.8 + bx, 2.52, -3.0);
    });
    m.cyl(0.26, 0.26, 0.8, 14, '#7d8795', -9.8, 2.5, -3.55, 0, 0, Math.PI / 2);
    addMesh(g, m, mats);
    /* 유입 개폐기 철구 — 3상 도체 */
    var gm = new MB('metal');
    [0, 1, 2].forEach(function (l) {
      gm.box(0.1, 2.6, 0.1, '#8c99a8', -12.6, 1.3, -3.3 + l * 0.7);
    });
    gm.box(3.2, 0.12, 0.12, '#8c99a8', -11.0, 2.5, -3.3);
    gm.box(3.2, 0.12, 0.12, '#8c99a8', -11.0, 2.5, -2.6);
    gm.box(3.2, 0.12, 0.12, '#8c99a8', -11.0, 2.5, -1.9);
    addMesh(g, gm, mats);
    /* 3상 도체 색 띠 */
    ['#c9302c', '#eef1f5', '#2f6fb5'].forEach(function (col, li) {
      glowBox(g, 3.1, 0.05, 0.05, col, -11.0, 2.44, -3.3 + li * 0.7, 0.5);
    });
    /* 피뢰기 3기 */
    var ar = new MB('plastic');
    [0, 1, 2].forEach(function (l) {
      ar.cyl(0.09, 0.09, 0.7, 10, '#e6eef8', -12.6, 0.55, -1.1 + l * 0.32);
      ar.cyl(0.12, 0.12, 0.05, 10, '#8c99a8', -12.6, 0.22, -1.1 + l * 0.32);
    });
    addMesh(g, ar, mats);
    /* 위험 표시 펜스 */
    var pf2 = new MB('metal');
    for (var px = -12.9; px <= -8.0; px += 0.8) pf2.box(0.05, 1.5, 0.05, '#c9a227', px, 0.75, -1.55);
    pf2.box(4.9, 0.05, 0.05, '#c9a227', -10.45, 1.5, -1.55);
    pf2.box(4.9, 0.05, 0.05, '#c9a227', -10.45, 0.9, -1.55);
    addMesh(g, pf2, mats);

    /* --- 02 제어·보호반: 패널 4면 + 계통도 보드 + 운전석 --- */
    var cp = new MB('metal'), cpp = new MB('plastic');
    for (var pi = 0; pi < 4; pi++) {
      cp.box(0.95, 2.2, 0.7, '#c2ccd8', -2.9 + pi * 1.0, 1.1, -3.2);
      cp.box(0.98, 0.07, 0.74, '#9aa6b4', -2.9 + pi * 1.0, 2.22, -3.2);
      cpp.box(0.72, 0.9, 0.03, '#2b313a', -2.9 + pi * 1.0, 1.5, -2.84);
      cpp.box(0.62, 0.06, 0.03, '#8c99a8', -2.9 + pi * 1.0, 1.9, -2.82);
      cpp.cyl(0.09, 0.09, 0.05, 10, '#39414c', -2.9 + pi * 1.0, 0.95, -2.8, Math.PI / 2, 0, 0);
    }
    addMesh(g, cp, mats); addMesh(g, cpp, mats);
    /* 계통도(모사판) — 캔버스 텍스처 */
    var mmc = cv(512, 192), mx = mmc.getContext('2d');
    mx.fillStyle = '#0d1a20'; mx.fillRect(0, 0, 512, 192);
    mx.strokeStyle = '#2dd4bf'; mx.lineWidth = 4;
    mx.beginPath(); mx.moveTo(20, 60); mx.lineTo(492, 60); mx.stroke();
    mx.beginPath(); mx.moveTo(20, 132); mx.lineTo(492, 132); mx.stroke();
    mx.fillStyle = '#e8b420';
    for (var bi = 0; bi < 4; bi++) { mx.fillRect(70 + bi * 110, 46, 34, 28); mx.fillStyle = bi % 2 ? '#2dd4bf' : '#e8b420'; }
    mx.fillStyle = '#8fb4dd'; mx.font = '700 22px Arial'; mx.fillText('154 / 22.9 kV', 20, 180);
    var mmMat = new T.MeshBasicMaterial({ map: tex(mmc) });
    var mmMesh = new T.Mesh(new T.BoxGeometry(3.6, 1.35, 0.08), mmMat);
    mmMesh.position.set(-1.4, 2.6, -5.1); g.add(mmMesh);
    var mmBack = new MB('metal');
    mmBack.box(3.8, 1.55, 0.12, '#39414c', -1.4, 2.6, -5.17);
    mmBack.box(0.06, 2.6, 0.06, '#8c99a8', -3.1, 1.3, -5.12);
    mmBack.box(0.06, 2.6, 0.06, '#8c99a8', 0.3, 1.3, -5.12);
    addMesh(g, mmBack, mats);
    addScreen(g, mats, 0.8, 0.5, -0.4, 1.55, -2.78, 0, dyn);
    /* 운전석 */
    var dk = new MB('metal'), dkp = new MB('plastic');
    dk.box(1.8, 0.08, 0.8, '#b9c4d2', -1.2, 0.86, 2.2);
    dk.box(0.08, 0.8, 0.08, '#8c99a8', -2.0, 0.44, 2.5);
    dk.box(0.08, 0.8, 0.08, '#8c99a8', -0.4, 0.44, 2.5);
    dkp.box(0.9, 0.55, 0.1, '#2b313a', -1.2, 1.15, 1.9, -0.25, 0, 0);
    dkp.box(0.55, 0.03, 0.3, '#39414c', -1.2, 0.9, 2.35);
    addMesh(g, dk, mats); addMesh(g, dkp, mats);
    addScreen(g, mats, 0.78, 0.46, -1.2, 1.18, 1.85, 0, dyn);

    /* --- 03 배전·부하: MCC 3면 + 모터 3대 + 버스바 --- */
    var mc = new MB('metal'), mcp = new MB('plastic');
    for (var mi = 0; mi < 3; mi++) {
      mc.box(0.95, 2.0, 0.75, '#aeb9c6', 5.6 + mi * 1.0, 1.0, -3.2);
      mcp.box(0.7, 0.12, 0.03, '#39414c', 5.6 + mi * 1.0, 1.7, -2.8);
      mcp.box(0.05, 0.3, 0.05, '#2b313a', 5.6 + mi * 1.0, 1.2, -2.78);
    }
    addMesh(g, mc, mats); addMesh(g, mcp, mats);
    /* 부하 모터 3대 (팬 회전) */
    var fans = [];
    [6.0, 7.6, 9.2].forEach(function (mx2, mi2) {
      var mb2 = new MB('metal');
      mb2.box(0.9, 0.14, 0.9, '#39414c', mx2, 0.07, -1.9);
      mb2.cyl(0.34, 0.34, 0.8, 18, '#7d8795', mx2, 0.55, -1.9, 0, 0, Math.PI / 2);
      mb2.cyl(0.36, 0.36, 0.06, 18, '#59636f', mx2 + 0.4, 0.55, -1.9, 0, 0, Math.PI / 2);
      addMesh(g, mb2, mats);
      var fan = new T.Group();
      var fb = new MB('plastic');
      for (var bl = 0; bl < 4; bl++) fb.box(0.28, 0.05, 0.09, '#c2ccd8', 0, 0, 0, 0, 0, bl * Math.PI / 4);
      var fbmesh = fb.build(mats); if (fbmesh) fan.add(fbmesh);
      fan.position.set(mx2 + 0.44, 0.55, -1.9);
      fan.rotation.z = 0;
      g.add(fan); fans.push(fan);
      /* 케이블 */
      var cb = new MB('plastic');
      cb.cyl(0.04, 0.04, 1.2, 8, '#c9302c', mx2, 0.16, -2.55, 0, 0, Math.PI / 2);
      addMesh(g, cb, mats);
    });
    dyn.motion.push(function (t, dt, mode) {
      var v = mode === 'alarm' ? 0 : (mode === 'teach' ? 3 : 16);
      for (var f2 = 0; f2 < fans.length; f2++) fans[f2].rotation.x += v * dt;
    });
    addScreen(g, mats, 0.8, 0.45, 6.6, 1.55, -2.8, 0, dyn);

    /* --- 전력 흐름: 3상 버스바 + 흐르는 LED 펄스 --- */
    var bus = new MB('metal');
    bus.box(24.6, 0.05, 0.12, '#c9b38a', 0, 0.9, 0.3);
    bus.box(24.6, 0.05, 0.12, '#d5dbe3', 0, 0.9, 0);
    bus.box(24.6, 0.05, 0.12, '#a5604a', 0, 0.9, -0.3);
    for (var bx = -11.6; bx <= 11.6; bx += 1.6) bus.box(0.05, 0.18, 0.9, '#6d7683', bx, 0.78, 0);
    addMesh(g, bus, mats);
    var pulses = [];
    var pulseCols = ['#ff7a6a', '#f5f9ff', '#6aa8ff'];
    for (var pz = 0; pz < 21; pz++) {
      var sm = new T.SpriteMaterial({ map: nozzleTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: new T.Color(pulseCols[pz % 3]) });
      var sp2 = new T.Sprite(sm);
      sp2.scale.setScalar(0.42);
      sp2.position.set(-12, 0.98, pz % 3 === 0 ? 0.3 : (pz % 3 === 1 ? 0 : -0.3));
      g.add(sp2);
      pulses.push({ s: sp2, off: pz / 21 });
    }
    /* 알람 시 아크 섬광 */
    var arc = new T.Sprite(new T.SpriteMaterial({ map: nozzleTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: new T.Color('#bfe6ff') }));
    arc.scale.setScalar(2.6); arc.position.set(4.6, 1.3, -2.2); arc.visible = false;
    g.add(arc);
    dyn.motion.push(function (t, dt, mode) {
      var sp3 = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.08 : 0.34);
      for (var i3 = 0; i3 < pulses.length; i3++) {
        var q2 = pulses[i3];
        var f3 = (q2.off + t * sp3) % 1;
        q2.s.position.x = -12 + f3 * 24;
        q2.s.material.opacity = mode === 'alarm' ? 0.12 : (0.55 + 0.35 * Math.sin(t * 6 + i3));
      }
      arc.visible = mode === 'alarm' && Math.sin(t * 22) > 0.55;
      if (arc.visible) arc.material.opacity = 0.55 + Math.random() * 0.45;
    });

    scene.add(g);
    return {
      update: function () { }
    };
  }

  /* ======================= 산업 라인 정의 ======================= */
  var CAR_N = 5, CAR_START = -11.9, CAR_SPAN = 23.8, CAR_SPEED = 0.82;
  var ZONE_X = [-8.2, -0.6, 6.8];
  function zoneViews(d1, d2, d3) {
    return {
      full: { az: 0.68, polar: 1.10, dist: 28.5, t: [0.3, 1.75, 0] },
      z1: { az: 0.66, polar: 1.02, dist: d1, t: [ZONE_X[0] + 0.2, 2.0, 0.6] },
      z2: { az: 0.68, polar: 1.00, dist: d2, t: [ZONE_X[1], 2.0, 0.6] },
      z3: { az: 0.60, polar: 1.02, dist: d3, t: [ZONE_X[2], 1.4, -0.5] }
    };
  }

  /* ======================================================================
     🚗 자동차 공장 — 3개 챕터
       챕터 1  차체(BIW) : 날 판넬 투입 → 언더바디·플로워 → 메인벅 → 리스폿 → 완성 화이트 바디
                            로봇 약 264대(InstancedMesh) + 생산·보전 인력
       챕터 2  도장      : 전착 → 프라이머 → 베이스 → 클리어 → 건조 오븐 → 검사
       챕터 3  의장      : 트림 → 글라스 → 휠 → 범퍼·등화 → 최종 검사 → 출고

     264대를 로봇마다 Group으로 만들면 그리기 호출이 1,500을 넘는다.
     그래서 관절(링크) 하나에 InstancedMesh 하나를 두고, 로봇별 자세 행렬만 갱신한다.
     지오메트리는 함대 전체가 한 벌을 나눠 쓰므로, 도색을 바꾸면 그 한 벌만 다시 굽는다.
     ====================================================================== */

  function shade(hex, k) {
    var c = new T.Color(hex);
    if (k >= 1) c.lerp(new T.Color('#ffffff'), Math.min(1, k - 1));
    else c.multiplyScalar(k);
    return '#' + c.getHexString();
  }
  function geoOf(mb) { return mb.g.length ? mergeGeoms(mb.g) : null; }

  /* ---------- 6축 로봇 키트 (링크별 지오메트리) ----------
     좌표는 모두 '관절 원점' 기준이다. 셸 색은 도색 테마에 따라 다시 굽는다. */
  var RK = { base: 0.36, shoulder: 0.40, elbow: 0.82, wrist: 0.62, flange: 0.15 };

  function buildRobotKit(color) {
    var shell = color, acc = shade(color, 0.78), hi = shade(color, 1.18);
    var dark = '#2b313a', iron = '#4a525e', steel = '#8f98a4', copper = '#c58a45';

    /* ---- 베이스: 앵커 플레이트 · 볼트 · 페데스탈 ---- */
    var b = new MB('metal');
    b.box(0.94, 0.05, 0.94, '#20252d', 0, 0.025, 0);
    b.box(0.8, 0.04, 0.8, '#39414c', 0, 0.065, 0);
    [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]].forEach(function (q) {
      b.cyl(0.05, 0.05, 0.06, 8, steel, q[0], 0.08, q[1]);
    });
    b.cyl(0.3, 0.4, 0.2, 22, iron, 0, 0.19, 0);
    b.cyl(0.32, 0.32, 0.03, 22, steel, 0, 0.3, 0);
    b.cyl(0.27, 0.29, 0.05, 22, acc, 0, 0.335, 0);
    /* 페데스탈 리브 */
    for (var i = 0; i < 4; i++) {
      var a = i * Math.PI / 2 + 0.78;
      b.box(0.05, 0.16, 0.2, iron, Math.cos(a) * 0.3, 0.19, Math.sin(a) * 0.3, 0, -a, 0);
    }

    /* ---- J1 터릿 ---- */
    var t = new MB('metal');
    t.cyl(0.24, 0.28, 0.3, 22, shell, 0, 0.15, 0);
    t.cyl(0.245, 0.245, 0.04, 22, acc, 0, 0.31, 0);
    t.box(0.3, 0.24, 0.28, shell, 0, 0.4, 0.02);
    t.box(0.32, 0.06, 0.3, hi, 0, 0.52, 0.02);
    /* 어깨 요크 */
    t.cyl(0.13, 0.13, 0.34, 16, dark, 0, 0.4, 0, 0, 0, Math.PI / 2);
    t.cyl(0.075, 0.075, 0.36, 12, steel, 0, 0.4, 0, 0, 0, Math.PI / 2);
    /* 뒤쪽 서보·감속기 하우징 */
    t.box(0.2, 0.22, 0.16, iron, 0, 0.28, -0.24);
    t.cyl(0.1, 0.1, 0.12, 14, iron, 0, 0.28, -0.34, Math.PI / 2, 0, 0);
    /* 케이블 드레스 — 뒤에서 어깨로 올라가는 검은 관 묶음 */
    for (var c = 0; c < 3; c++) {
      t.cyl(0.032, 0.032, 0.34, 8, '#15181d', -0.09 + c * 0.09, 0.24, -0.26);
      t.torus(0.05, 0.014, '#15181d', -0.09 + c * 0.09, 0.44, -0.2, 0.5, 0, 0);
    }

    /* ---- J2 하부 암 (어깨 → 엘보) ---- */
    var l = new MB('metal');
    l.box(0.14, 0.74, 0.17, shell, 0.11, 0.4, 0);
    l.box(0.14, 0.74, 0.17, shell, -0.11, 0.4, 0);
    l.box(0.36, 0.2, 0.24, acc, 0, 0.1, 0);
    l.box(0.34, 0.14, 0.22, acc, 0, 0.72, 0);
    /* 리브 */
    for (var rb = 0; rb < 3; rb++) {
      l.box(0.26, 0.045, 0.05, hi, 0, 0.26 + rb * 0.2, 0.06);
      l.box(0.26, 0.045, 0.05, hi, 0, 0.26 + rb * 0.2, -0.06);
    }
    /* 밸런스 실린더 */
    l.cyl(0.05, 0.05, 0.55, 12, steel, 0, 0.34, -0.2, 0.22, 0, 0);
    l.cyl(0.028, 0.028, 0.3, 10, '#dfe6f0', 0, 0.58, -0.26, 0.22, 0, 0);
    l.cyl(0.09, 0.09, 0.2, 14, dark, 0, 0, 0, 0, 0, Math.PI / 2);

    /* ---- J3 상부 암 (엘보 → 손목) ---- */
    var u = new MB('metal');
    u.box(0.21, 0.56, 0.21, shell, 0, 0.3, 0);
    u.box(0.23, 0.08, 0.23, acc, 0, 0.56, 0);
    u.box(0.17, 0.1, 0.17, hi, 0, 0.05, 0);
    u.cyl(0.095, 0.095, 0.26, 14, dark, 0.14, 0.12, 0, 0, 0, Math.PI / 2);
    u.cyl(0.06, 0.06, 0.28, 10, steel, 0.14, 0.12, 0, 0, 0, Math.PI / 2);
    u.cyl(0.022, 0.022, 0.42, 8, '#15181d', -0.13, 0.3, -0.06, 0.12, 0, 0);
    u.box(0.05, 0.3, 0.03, hi, 0, 0.28, 0.11);

    /* ---- J4/J5/J6 손목 ---- */
    var w = new MB('metal');
    w.box(0.15, 0.16, 0.15, dark, 0, 0.07, 0);
    w.cyl(0.07, 0.07, 0.1, 14, steel, 0, 0.14, 0);
    w.cyl(0.055, 0.055, 0.04, 12, acc, 0, 0.185, 0);
    w.box(0.1, 0.05, 0.02, steel, 0, 0.1, 0.075);

    /* ---- 툴(엔드이펙터) ---- */
    function toolSpot(xgun) {
      var m = new MB('metal');
      m.box(0.16, 0.16, 0.16, dark, 0, 0.06, 0);
      if (xgun) {
        /* X-건 — 가위처럼 교차하는 두 암 */
        m.box(0.06, 0.34, 0.07, copper, 0, 0.24, 0.06, 0.3, 0, 0);
        m.box(0.06, 0.34, 0.07, copper, 0, 0.24, -0.06, -0.3, 0, 0);
        m.cyl(0.028, 0.022, 0.1, 8, '#c98b4a', 0, 0.41, 0.12, 0.55, 0, 0);
        m.cyl(0.028, 0.022, 0.1, 8, '#c98b4a', 0, 0.41, -0.12, -0.55, 0, 0);
        m.box(0.14, 0.12, 0.2, iron, 0, 0.16, 0);
      } else {
        /* C-건 — C 자 프레임과 마주 보는 전극 */
        m.box(0.07, 0.36, 0.08, copper, 0, 0.22, 0.02);
        m.box(0.08, 0.08, 0.24, copper, 0, 0.38, 0.13);
        m.box(0.08, 0.07, 0.2, copper, 0, 0.05, 0.11);
        m.cyl(0.03, 0.024, 0.1, 8, '#d3994f', 0, 0.3, 0.22, 0, 0, 0);
        m.cyl(0.03, 0.024, 0.1, 8, '#d3994f', 0, 0.1, 0.2, 0, 0, 0);
        m.box(0.13, 0.14, 0.14, iron, 0, 0.22, -0.11);
      }
      return m;
    }
    function toolCo2() {
      var m = new MB('metal');
      m.box(0.17, 0.15, 0.17, dark, 0, 0.06, 0);
      m.cyl(0.04, 0.045, 0.16, 12, iron, 0, 0.16, 0.02, 0.14, 0, 0);
      m.cyl(0.03, 0.038, 0.2, 12, steel, 0.01, 0.3, 0.06, 0.34, 0, 0);
      m.cyl(0.02, 0.028, 0.1, 10, copper, 0.02, 0.41, 0.1, 0.4, 0, 0);
      m.cone(0.05, 0.07, 10, '#c9a227', 0.03, 0.46, 0.12, 0.4, 0, 0);
      /* 와이어 피더 · 호스 */
      m.box(0.19, 0.13, 0.12, '#2f6fb5', 0, 0.2, -0.15);
      m.cyl(0.014, 0.014, 0.3, 6, '#1b2028', 0.06, 0.12, -0.1, 1.0, 0, 0);
      m.cyl(0.011, 0.011, 0.3, 6, '#2f6fb5', -0.06, 0.12, -0.1, 1.0, 0, 0);
      return m;
    }
    function toolHanger() {
      var m = new MB('metal');
      m.box(0.2, 0.13, 0.2, dark, 0, 0.06, 0);
      /* 노란 지그 프레임 */
      m.box(1.06, 0.05, 0.06, '#e8b420', 0, 0.16, 0.3);
      m.box(1.06, 0.05, 0.06, '#e8b420', 0, 0.16, -0.3);
      m.box(0.06, 0.05, 0.66, '#e8b420', -0.5, 0.16, 0);
      m.box(0.06, 0.05, 0.66, '#e8b420', 0.5, 0.16, 0);
      /* 클램프 4개 */
      [[-0.46, 0.26], [0.46, 0.26], [-0.46, -0.26], [0.46, -0.26]].forEach(function (q) {
        m.box(0.07, 0.08, 0.07, '#2b313a', q[0], 0.11, q[1]);
        m.box(0.04, 0.1, 0.03, steel, q[0], 0.05, q[1] + 0.04);
      });
      /* 들고 있는 판넬(생철판) */
      m.box(1.0, 0.03, 0.62, '#c3cad4', 0, 0.02, 0);
      return m;
    }
    function toolClamp() {
      var m = new MB('metal');
      m.box(0.16, 0.13, 0.16, dark, 0, 0.06, 0);
      m.box(0.3, 0.06, 0.1, iron, 0, 0.14, 0);
      m.box(0.05, 0.14, 0.08, steel, -0.13, 0.16, 0);
      m.box(0.05, 0.14, 0.08, steel, 0.13, 0.16, 0);
      m.cyl(0.03, 0.03, 0.08, 8, '#2f6fb5', 0, 0.2, 0);
      return m;
    }
    function toolSpray() {
      var m = new MB('metal');
      m.cyl(0.09, 0.11, 0.14, 16, steel, 0, 0.1, 0);
      m.cone(0.14, 0.12, 18, '#cfd6df', 0, 0.22, 0, Math.PI, 0, 0);
      m.cyl(0.13, 0.13, 0.02, 18, '#e8eef6', 0, 0.27, 0);
      m.torus(0.09, 0.012, steel, 0, 0.16, 0, Math.PI / 2, 0, 0);
      m.cyl(0.022, 0.022, 0.2, 6, '#1b2028', 0.08, 0.1, -0.08, 0.7, 0, 0);
      return m;
    }
    function toolGlass() {
      var m = new MB('metal');
      m.box(0.28, 0.11, 0.22, dark, 0, 0.06, 0);
      m.box(0.84, 0.045, 0.045, steel, 0, 0.14, 0.26);
      m.box(0.84, 0.045, 0.045, steel, 0, 0.14, -0.26);
      m.box(0.045, 0.045, 0.56, steel, -0.4, 0.14, 0);
      m.box(0.045, 0.045, 0.56, steel, 0.4, 0.14, 0);
      [[-0.32, 0.18], [0.32, 0.18], [-0.32, -0.18], [0.32, -0.18], [0, 0]].forEach(function (q) {
        m.cyl(0.04, 0.045, 0.06, 8, '#1b2028', q[0], 0.08, q[1]);
      });
      return m;
    }
    function toolNut() {
      var m = new MB('metal');
      m.box(0.15, 0.14, 0.15, dark, 0, 0.06, 0);
      m.cyl(0.04, 0.04, 0.1, 10, steel, 0, 0.14, 0);
      m.cyl(0.035, 0.035, 0.1, 8, '#c6ccd6', 0.09, 0.1, 0);
      m.cyl(0.035, 0.035, 0.1, 8, '#c6ccd6', -0.09, 0.1, 0);
      m.cyl(0.014, 0.014, 0.24, 6, '#15181d', 0.1, 0.06, -0.06, 0.9, 0, 0);
      return m;
    }

    return {
      base: geoOf(b), turret: geoOf(t), lower: geoOf(l), upper: geoOf(u), wrist: geoOf(w),
      tools: {
        spot: geoOf(toolSpot(false)), xgun: geoOf(toolSpot(true)), co2: geoOf(toolCo2()),
        hanger: geoOf(toolHanger()), clamp: geoOf(toolClamp()), spray: geoOf(toolSpray()),
        glass: geoOf(toolGlass()), nut: geoOf(toolNut())
      }
    };
  }

  var _p1 = new T.Vector3(), _q1 = new T.Quaternion(), _e1 = new T.Euler(), _s1 = new T.Vector3(1, 1, 1);
  var _mA = new T.Matrix4(), _mB = new T.Matrix4(), _mC = new T.Matrix4(), _mD = new T.Matrix4(), _mE = new T.Matrix4();
  var _mF = new T.Matrix4(), _mG = new T.Matrix4(), _tipV = new T.Vector3();

  /* ==================== 로봇 함대 ==================== */
  function makeFleet(mats, specs, look) {
    var kit = buildRobotKit((look && look.robot) || '#ef6c1a');
    var N = specs.length;
    var mat = new T.MeshStandardMaterial({
      vertexColors: true, metalness: 0.55, roughness: 0.42,
      envMap: mats.metal.envMap, envMapIntensity: 0.75
    });
    function inst(geo, count, dynamic) {
      if (!geo) return null;
      var m = new T.InstancedMesh(geo, mat, Math.max(1, count));
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      if (dynamic) m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.count = count;
      return m;
    }
    var meshBase = inst(kit.base, N, false);
    var meshTurret = inst(kit.turret, N, true);
    var meshLower = inst(kit.lower, N, true);
    var meshUpper = inst(kit.upper, N, true);
    var meshWrist = inst(kit.wrist, N, true);
    var toolGroups = {};
    var toolMesh = {};
    specs.forEach(function (s, i) {
      var t = s.tool || 'spot';
      (toolGroups[t] || (toolGroups[t] = [])).push(i);
    });
    Object.keys(toolGroups).forEach(function (t) {
      toolMesh[t] = inst(kit.tools[t], toolGroups[t].length, true);
      toolGroups[t].idx = 0;
    });
    var root = new T.Group();
    [meshBase, meshTurret, meshLower, meshUpper, meshWrist].forEach(function (m) { if (m) root.add(m); });
    Object.keys(toolMesh).forEach(function (t) { if (toolMesh[t]) root.add(toolMesh[t]); });

    /* 로봇별 상태 */
    var R = [];
    specs.forEach(function (s, i) {
      var sg = s.scale || 0.9;
      R.push({
        x: s.x, z: s.z, y: s.y || 0, ry: s.ry || 0, s: sg, tool: s.tool || 'spot',
        reach: s.reach == null ? 1.6 : s.reach, workY: s.workY == null ? 1.15 : s.workY,
        rate: s.rate || (0.16 + (i % 7) * 0.012), phase: ((i * 0.618) % 1),
        span: s.span || 0.55, lift: s.lift || 0, i: i, ti: 0,
        kind: s.kind || 'weld', group: s.group || '', active: true, weld: false
      });
    });
    var toolCursor = {};
    R.forEach(function (r) {
      var g = toolGroups[r.tool];
      if (!g) return;
      r.ti = (toolCursor[r.tool] || 0);
      toolCursor[r.tool] = r.ti + 1;
    });

    /* 정지 자세로 한 번 깔아 둔다(첫 프레임에 264대가 원점에 몰리지 않게) */
    var baseMat = new T.Matrix4();
    for (var i0 = 0; i0 < N; i0++) {
      var r0 = R[i0];
      baseMat.compose(_p1.set(r0.x, r0.y, r0.z), _q1.setFromEuler(_e1.set(0, r0.ry, 0)), _s1.set(r0.s, r0.s, r0.s));
      if (meshBase) meshBase.setMatrixAt(i0, baseMat);
    }
    if (meshBase) meshBase.instanceMatrix.needsUpdate = true;

    var activeFrac = (look && look.activeFrac != null) ? look.activeFrac : 1;
    var trouble = null;
    function applyActive() {
      var n = Math.round(N * activeFrac);
      /* 알람·교시 중에도 '가동 중'으로 보이는 대수가 줄지 않게, 줄이는 건 정지 로봇뿐 */
      for (var i = 0; i < N; i++) R[i].active = (i % N) < n || (R[i].group === 'hero');
      applyTrouble();
    }
    function applyTrouble() {
      for (var i = 0; i < N; i++) {
        var r = R[i];
        if (!trouble) { r.stopped = false; continue; }
        var dx = r.x - trouble.x, dz = r.z - trouble.z;
        r.stopped = (dx * dx + dz * dz) < trouble.r * trouble.r;
        if (r.stopped) r.active = false;
      }
    }

    function setActiveFrac(f) { activeFrac = clamp(f, 0.2, 1); applyActive(); }

    function pose(r, t, mode, dt) {
      /* 목표점 3개 사이를 옮겨 다니며, 도착하면 잠깐 용접한다 */
      var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.32 : 1);
      var cyc = (t * r.rate * sp + r.phase) % 1;
      var seg = cyc * 3, i0 = Math.floor(seg) % 3, fr = seg - Math.floor(seg);
      var settling = fr < 0.34;
      var e = settling ? fr / 0.34 : 1;
      e = e * e * (3 - 2 * e);
      var spread = [0, 1, 2][i0], next = [1, 2, 0][i0];
      function target(k) {
        var a = (k === 0 ? -1 : (k === 1 ? 0.4 : 1)) * r.span;
        return { r: r.reach + a * 0.18, y: r.workY + (k === 1 ? 0.32 : (k === 2 ? 0.08 : -0.1)) };
      }
      var A = target(spread), B = target(next);
      var tr = A.r + (B.r - A.r) * e, ty = A.y + (B.y - A.y) * e;
      r.weld = mode !== 'alarm' && r.active && !settling && r.kind !== 'hanger' && r.kind !== 'clamp';
      if (mode === 'alarm') { tr = r.reach; ty = r.workY + 0.35; r.weld = false; }
      if (!r.active) { tr = r.reach * 0.6; ty = r.workY + 0.62; r.weld = false; }

      var s = r.s;
      var shY = (RK.base + RK.shoulder) * s;
      var dy = ty - shY, dz = Math.max(0.35, tr);
      var L1 = RK.elbow * s, L2 = (RK.wrist + 0.22) * s;
      var d = Math.sqrt(dy * dy + dz * dz);
      d = clamp(d, Math.abs(L1 - L2) + 0.05, L1 + L2 - 0.02);
      var phi = Math.atan2(dz, dy);
      var g1 = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
      var g2 = Math.acos(clamp((L2 * L2 + d * d - L1 * L1) / (2 * L2 * d), -1, 1));
      var a1 = Math.sin(t * 0.31 + r.phase * 6.28) * 0.12 * sp;
      if (r.kind === 'hanger') {
        /* 행거: 팔을 크게 벌려 판넬을 집어 올리고 내려놓는다 */
        var hc = (t * 0.2 + r.phase) % 1;
        var sw = Math.sin(hc * Math.PI * 2);
        a1 = sw * 0.75 * sp;
        var a2h = -0.55 + 0.35 * Math.cos(hc * Math.PI * 2) * sp;
        return { a1: a1, a2: a2h, a3: 1.05 - 0.2 * Math.cos(hc * Math.PI * 2), a4: -0.5, tilt: 0 };
      }
      if (r.kind === 'clamp') {
        return { a1: a1 * 0.6, a2: phi + g1 * 0.55, a3: 0.35 + 0.12 * Math.sin(t * 0.7 + r.phase), a4: -0.6, tilt: -0.1 };
      }
      return { a1: a1, a2: phi - g1, a3: g1 + g2, a4: -0.55 - g2 * 0.35, tilt: 0 };
    }

    function tipOf(r) {
      var e = _mG.elements;
      _tipV.set(e[12] + e[4] * 0.26, e[13] + e[5] * 0.26, e[14] + e[6] * 0.26);
      return _tipV;
    }

    function write(i, p, t) {
      var r = R[i], s = r.s;
      _mA.compose(_p1.set(r.x, r.y, r.z), _q1.setFromEuler(_e1.set(0, r.ry, 0)), _s1.set(s, s, s));
      var smooth = 0.3;
      r.c1 = r.c1 == null ? p.a1 : r.c1 + (p.a1 - r.c1) * smooth;
      r.c2 = r.c2 == null ? p.a2 : r.c2 + (p.a2 - r.c2) * smooth;
      r.c3 = r.c3 == null ? p.a3 : r.c3 + (p.a3 - r.c3) * smooth;
      r.c4 = r.c4 == null ? p.a4 : r.c4 + (p.a4 - r.c4) * smooth;
      _mB.multiplyMatrices(_mA, _mC.compose(_p1.set(0, RK.base, 0), _q1.setFromEuler(_e1.set(0, r.c1, 0)), _s1.set(1, 1, 1)));
      _mD.multiplyMatrices(_mB, _mC.compose(_p1.set(0, RK.shoulder, 0), _q1.setFromEuler(_e1.set(r.c2, 0, 0)), _s1.set(1, 1, 1)));
      _mE.multiplyMatrices(_mD, _mC.compose(_p1.set(0, RK.elbow, 0), _q1.setFromEuler(_e1.set(r.c3, 0, 0)), _s1.set(1, 1, 1)));
      _mF.multiplyMatrices(_mE, _mC.compose(_p1.set(0, RK.wrist, 0), _q1.setFromEuler(_e1.set(r.c4, 0, 0)), _s1.set(1, 1, 1)));
      _mG.multiplyMatrices(_mF, _mC.compose(_p1.set(0, RK.flange + (p.tilt || 0), 0), _q1.identity(), _s1.set(1, 1, 1)));
      if (meshTurret) meshTurret.setMatrixAt(i, _mB);
      if (meshLower) meshLower.setMatrixAt(i, _mD);
      if (meshUpper) meshUpper.setMatrixAt(i, _mE);
      if (meshWrist) meshWrist.setMatrixAt(i, _mF);
      var tm = toolMesh[r.tool];
      if (tm) tm.setMatrixAt(r.ti, _mG);
    }

    var frame = 0;
    function update(t, dt, mode, sparks) {
      frame++;
      var doAll = (frame & 1) === 0;   /* 자세 갱신은 30fps면 충분하다 */
      for (var i = 0; i < N; i++) {
        var r = R[i];
        if (!doAll && i % 2) continue;
        var p = pose(r, t, mode, dt);
        write(i, p, t);
        if (sparks && r.weld && (i % 3) === (frame % 3)) {
          var tip = tipOf(r);
          sparks.emit(tip.x, tip.y, tip.z, r.tool === 'co2' ? 'arc' : 'spot', r.tool === 'co2' ? 2 : 3);
        }
      }
      [meshTurret, meshLower, meshUpper, meshWrist].forEach(function (m) { if (m) m.instanceMatrix.needsUpdate = true; });
      Object.keys(toolMesh).forEach(function (k) { if (toolMesh[k]) toolMesh[k].instanceMatrix.needsUpdate = true; });
    }

    function dispose() {
      root.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
      mat.dispose();
    }

    return {
      group: root, robots: R, update: update, setActiveFrac: setActiveFrac,
      count: N, dispose: dispose,
      /* 알람 셀 — 반경 안 로봇을 세우고, 풀리면 다시 돌린다 */
      setTrouble: function (x, z, r) { trouble = { x: x, z: z, r: r || 4.2 }; applyActive(); },
      clearTrouble: function () { trouble = null; applyActive(); },
      /* 도색 변경 — 지오메트리 한 벌만 다시 굽는다 */
      setColor: function (hex) {
        var k2 = buildRobotKit(hex);
        var map = { base: meshBase, turret: meshTurret, lower: meshLower, upper: meshUpper, wrist: meshWrist };
        Object.keys(map).forEach(function (k) {
          var m = map[k];
          if (!m) return;
          var old = m.geometry;
          m.geometry = k2[k];
          if (old) old.dispose();
        });
        Object.keys(toolMesh).forEach(function (tk) {
          var m = toolMesh[tk], old = m.geometry;
          m.geometry = k2.tools[tk];
          if (old) old.dispose();
        });
      },
      activeCount: function () { var n = 0; for (var i = 0; i < N; i++) if (R[i].active) n++; return n; }
    };
  }

  /* ==================== 용접 스파크 / 아크 ==================== */
  function makeSparks(scene, max) {
    max = max || 1400;
    var geo = new T.BufferGeometry();
    var pos = new Float32Array(max * 3);
    var vel = new Float32Array(max * 3);
    var life = new Float32Array(max);
    var size = new Float32Array(max);
    var col = new Float32Array(max * 3);
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('aLife', new T.BufferAttribute(life, 1));
    geo.setAttribute('aSize', new T.BufferAttribute(size, 1));
    geo.setAttribute('aColor', new T.BufferAttribute(col, 3));
    var mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: [
        'attribute float aLife;', 'attribute float aSize;', 'attribute vec3 aColor;',
        'varying float vLife;', 'varying vec3 vColor;',
        'void main() {',
        '  vLife = aLife; vColor = aColor;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = aSize * (200.0 / max(0.4, -mv.z)) * (0.35 + aLife * 1.1);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying float vLife;', 'varying vec3 vColor;',
        'void main() {',
        '  vec2 d = gl_PointCoord - vec2(0.5);',
        '  float r = length(d);',
        '  if (r > 0.5 || vLife <= 0.0) discard;',
        '  float a = smoothstep(0.5, 0.0, r) * min(1.0, vLife * 1.6);',
        '  gl_FragColor = vec4(vColor * (0.7 + vLife * 1.6), a);',
        '}'
      ].join('\n')
    });
    var pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    var cur = 0, live = 0;
    var C_SPOT = new T.Color('#ffd27a'), C_SPOT2 = new T.Color('#fff3d2'), C_ARC = new T.Color('#bfe6ff'), C_ARC2 = new T.Color('#ffb066');
    function emit(x, y, z, kind, n) {
      for (var k = 0; k < n; k++) {
        var i = cur; cur = (cur + 1) % max;
        pos[i * 3] = x + (Math.random() - 0.5) * 0.08;
        pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.08;
        pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.08;
        var sp = kind === 'arc' ? 0.5 + Math.random() * 0.7 : 1.0 + Math.random() * 1.7;
        var a = Math.random() * 6.28, e2 = Math.random() * 1.4 - 0.2;
        vel[i * 3] = Math.cos(a) * sp * 0.55;
        vel[i * 3 + 1] = e2 * sp * 0.8 + 0.5;
        vel[i * 3 + 2] = Math.sin(a) * sp * 0.55;
        life[i] = kind === 'arc' ? 0.22 + Math.random() * 0.2 : 0.3 + Math.random() * 0.45;
        size[i] = kind === 'arc' ? 1.1 + Math.random() * 0.7 : 0.7 + Math.random() * 0.9;
        var c = kind === 'arc' ? (Math.random() > 0.5 ? C_ARC : C_ARC2) : (Math.random() > 0.35 ? C_SPOT : C_SPOT2);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        live++;
      }
    }
    function update(dt) {
      for (var i = 0; i < max; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { life[i] = 0; pos[i * 3 + 1] = -99; continue; }
        vel[i * 3 + 1] -= 7.4 * dt;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < 0.03) { pos[i * 3 + 1] = 0.03; vel[i * 3] *= 0.4; vel[i * 3 + 2] *= 0.4; vel[i * 3 + 1] *= -0.28; }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aLife.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
    }
    return { points: pts, emit: emit, update: update, material: mat };
  }

  /* ==================== 사람 (생산 작업자 · 보전 엔지니어) ==================== */
  /* 6조각(몸통·머리·팔2·다리2)으로 인체 실루엣을 만들고, 역할별 색을 구워 쓴다.
     생산 작업자는 조끼+안전모, 보전 엔지니어는 흰/청 작업복+티치 펜던트. */
  function buildPersonKit(role) {
    var jacket, vest, helmet, pants, skin = '#c99b72';
    if (role === 'eng') { jacket = '#e8eef6'; vest = '#f2b21a'; helmet = '#f5f7fa'; pants = '#2f3a4a'; }
    else if (role === 'paint') { jacket = '#eef2f7'; vest = '#eef2f7'; helmet = '#dfe8f2'; pants = '#4a5563'; }
    else if (role === 'lead') { jacket = '#f4f7fb'; vest = '#e0453a'; helmet = '#ffffff'; pants = '#2b313a'; }
    else { jacket = '#25406b'; vest = '#c8f04a'; helmet = '#f2b21a'; pants = '#2b313a'; }

    var torso = new MB('matte');
    torso.box(0.34, 0.34, 0.2, jacket, 0, 0.17, 0);
    torso.box(0.36, 0.16, 0.22, vest, 0, 0.2, 0);          /* 반사 조끼 */
    torso.box(0.37, 0.03, 0.23, '#f2f5f9', 0, 0.16, 0);
    torso.box(0.37, 0.03, 0.23, '#f2f5f9', 0, 0.24, 0);
    torso.box(0.3, 0.1, 0.18, pants, 0, 0.0, 0);            /* 허리 */
    torso.cyl(0.05, 0.05, 0.08, 8, skin, 0, 0.36, 0);       /* 목 */

    var head = new MB('matte');
    head.sph(0.105, skin, 0, 0.09, 0);
    head.box(0.06, 0.05, 0.05, skin, 0, 0.06, 0.09);
    /* 안전모 */
    head.add(new T.SphereGeometry(0.115, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), helmet, M(0, 0.11, 0));
    head.cyl(0.13, 0.135, 0.022, 14, helmet, 0, 0.11, 0.01);
    head.box(0.2, 0.025, 0.09, helmet, 0, 0.11, 0.08);

    var arm = new MB('matte');
    arm.box(0.075, 0.28, 0.085, jacket, 0, -0.14, 0);
    arm.box(0.08, 0.07, 0.09, vest, 0, -0.05, 0);
    arm.sph(0.042, skin, 0, -0.3, 0);

    var leg = new MB('matte');
    leg.box(0.1, 0.42, 0.11, pants, 0, -0.21, 0);
    leg.box(0.105, 0.36, 0.115, '#3a4450', 0, -0.56, 0);
    leg.box(0.11, 0.06, 0.16, '#1e232a', 0, -0.74, 0.03);

    var pendant = new MB('plastic');
    pendant.box(0.1, 0.13, 0.03, '#2b313a', 0, 0.06, 0);
    pendant.box(0.075, 0.05, 0.012, '#9be7c4', 0, 0.09, 0.02);
    pendant.box(0.02, 0.03, 0.02, '#4b5563', 0, -0.02, 0);
    pendant.cyl(0.008, 0.008, 0.2, 6, '#15181d', 0, -0.12, 0);

    return { torso: geoOf(torso), head: geoOf(head), arm: geoOf(arm), leg: geoOf(leg), pendant: geoOf(pendant) };
  }

  function makeCrowd(mats, specs) {
    var roles = {};
    specs.forEach(function (s, i) { (roles[s.role || 'op'] || (roles[s.role || 'op'] = [])).push(i); });
    var mat = new T.MeshStandardMaterial({
      vertexColors: true, metalness: 0.1, roughness: 0.82,
      envMap: mats.metal.envMap, envMapIntensity: 0.35
    });
    var root = new T.Group();
    var kits = {}, meshes = {};
    Object.keys(roles).forEach(function (role) {
      kits[role] = buildPersonKit(role);
      var n = roles[role].length;
      meshes[role] = {};
      ['torso', 'head', 'arm', 'leg', 'pendant'].forEach(function (part) {
        if (!kits[role][part]) return;
        var cnt2 = (part === 'arm' || part === 'leg') ? n * 2 : n;
        var m = new T.InstancedMesh(kits[role][part], mat, Math.max(1, cnt2));
        m.count = cnt2;
        m.frustumCulled = false;
        m.matrixAutoUpdate = false;
        m.instanceMatrix.setUsage(T.DynamicDrawUsage);
        m.userData.part = part;
        root.add(m);
        meshes[role][part] = m;
      });
    });
    var P = specs.map(function (s, i) {
      return {
        i: i, role: s.role || 'op', x: s.x, z: s.z, y: s.y || 0, ry: s.ry || 0,
        s: s.scale || 1, path: s.path || null, speed: s.speed == null ? 0.42 : s.speed,
        t: s.t0 || (i * 0.37), homeRy: s.ry || 0, state: s.state || 'work',
        ph: (i * 0.618) % 1, ti: 0, pi: 0, pendant: s.pendant !== false && (s.role === 'eng'),
        walk: 0, dispatch: null,
        home: { x: s.x, z: s.z, ry: s.ry || 0, path: s.path || null, state: s.state || 'work' }
      };
    });
    var cnt = {};
    P.forEach(function (p) {
      cnt[p.role] = (cnt[p.role] || 0) + 1;
      p.ti = cnt[p.role] - 1;
    });

    var _pA = new T.Vector3(), _pB = new T.Vector3(), _pC = new T.Vector3(), _pQ = new T.Quaternion(), _pE = new T.Euler();
    var mR = new T.Matrix4(), mT = new T.Matrix4(), mL = new T.Matrix4(), mArm = new T.Matrix4(), mHead = new T.Matrix4();

    function walkPos(p, dt, mode) {
      if (!p.path || p.path.length < 2) return;
      var sp = p.speed * (mode === 'alarm' ? 0.75 : 1) * (mode === 'teach' ? 0.55 : 1);
      var tgt = p.path[p.pi || 0];
      var dx = tgt[0] - p.x, dz = tgt[1] - p.z;
      var d = Math.hypot(dx, dz);
      if (d < 0.14) { p.pi = ((p.pi || 0) + 1) % p.path.length; return; }
      var step = Math.min(d, sp * dt);
      p.x += dx / d * step; p.z += dz / d * step;
      p.ry = Math.atan2(dx, dz);
      p.walk = 1;
    }

    function update(t, dt, mode) {
      for (var k = 0; k < P.length; k++) {
        var p = P[k], role = p.role, M2 = meshes[role], kit = kits[role];
        p.walk = 0;
        var moving = false;
        if (p.dispatch) {
          /* 보전 출동 — 알람 셀까지 뛴다 */
          var ddx = p.dispatch.x - p.x, ddz = p.dispatch.z - p.z;
          var dd = Math.hypot(ddx, ddz);
          if (dd < 0.42) {
            p.x = p.dispatch.x; p.z = p.dispatch.z;
            p.ry = p.dispatch.ry != null ? p.dispatch.ry : p.ry;
            p.dispatch = null; p.state = 'fix';
          } else {
            var spD = 1.8 * (mode === 'teach' ? 0.6 : 1);
            p.x += ddx / dd * spD * dt; p.z += ddz / dd * spD * dt;
            p.ry = Math.atan2(ddx, ddz);
            moving = true;
          }
        } else if (p.path) {
          walkPos(p, dt, mode);
          moving = true;
        }
        var stalled = mode === 'alarm' && p.state !== 'fix';
        if (moving && !stalled) {
          /* 걷기 — 다리·팔 스윙 */
          var ph = t * 5.2 + p.ph * 6.28;
          var bob = Math.abs(Math.sin(ph)) * 0.035;
          var swing = Math.sin(ph) * 0.52;
          var baseY = 0.86 + bob;
          mR.compose(_pA.set(p.x, baseY * p.s, p.z), _pQ.setFromEuler(_pE.set(0, p.ry, 0)), new T.Vector3(p.s, p.s, p.s));
          mT.multiplyMatrices(mR, mL.compose(_pA.set(0, 0, 0), _pQ.identity(), new T.Vector3(1, 1, 1)));
          if (M2.torso) M2.torso.setMatrixAt(p.ti, mT);
          mHead.multiplyMatrices(mT, mL.compose(_pA.set(0, 0.36, 0), _pQ.setFromEuler(_pE.set(0.06, 0, 0)), new T.Vector3(1, 1, 1)));
          if (M2.head) M2.head.setMatrixAt(p.ti, mHead);
          [[-0.2, -swing], [0.2, swing]].forEach(function (a, ai) {
            mArm.multiplyMatrices(mT, mL.compose(_pA.set(a[0], 0.3, 0), _pQ.setFromEuler(_pE.set(a[1] * 0.7, 0, 0)), new T.Vector3(1, 1, 1)));
            if (M2.arm) M2.arm.setMatrixAt(p.ti * 2 + ai, mArm);
          });
          [[-0.09, swing], [0.09, -swing]].forEach(function (l, li) {
            mArm.multiplyMatrices(mR, mL.compose(_pA.set(l[0], 0, 0), _pQ.setFromEuler(_pE.set(l[1], 0, 0)), new T.Vector3(1, 1, 1)));
            if (M2.leg) M2.leg.setMatrixAt(p.ti * 2 + li, mArm);
          });
        } else {
          /* 서서 작업·점검·정비 — 팔을 뻗거나 펜던트를 본다 */
          var working = p.state === 'fix' ? 1 : (p.state === 'inspect' ? 2 : 0);
          var lean = working === 1 ? 0.55 : (working === 2 ? 0.22 : 0.05);
          baseY = (working === 1 ? 0.52 : 0.86) * p.s;
          mR.compose(_pA.set(p.x, baseY, p.z), _pQ.setFromEuler(_pE.set(0, p.ry, 0)), new T.Vector3(p.s, p.s, p.s));
          mT.multiplyMatrices(mR, mL.compose(_pA.set(0, 0, 0), _pQ.setFromEuler(_pE.set(lean, 0, 0)), new T.Vector3(1, 1, 1)));
          if (M2.torso) M2.torso.setMatrixAt(p.ti, mT);
          mHead.multiplyMatrices(mT, mL.compose(_pA.set(0, 0.36, 0), _pQ.setFromEuler(_pE.set(-lean * 1.2, Math.sin(t * 0.4 + p.ph * 6) * 0.2, 0)), new T.Vector3(1, 1, 1)));
          if (M2.head) M2.head.setMatrixAt(p.ti, mHead);
          var reach = working === 1 ? 1.5 : (working === 2 ? 1.0 : 0.7);
          var sw2 = Math.sin(t * (working === 1 ? 3.4 : 1.4) + p.ph * 6.28) * (working === 1 ? 0.12 : 0.05);
          [[-0.2, -reach - 0.1], [0.2, -reach + sw2]].forEach(function (a, ai) {
            mArm.multiplyMatrices(mT, mL.compose(_pA.set(a[0], 0.3, 0), _pQ.setFromEuler(_pE.set(a[1], 0, 0)), new T.Vector3(1, 1, 1)));
            if (M2.arm) M2.arm.setMatrixAt(p.ti * 2 + ai, mArm);
          });
          [[-0.09, 0], [0.09, 0]].forEach(function (l, li) {
            mArm.multiplyMatrices(mR, mL.compose(_pA.set(l[0], 0, 0), _pQ.setFromEuler(_pE.set(working === 1 ? -0.9 : 0, 0, 0)), new T.Vector3(1, 1, 1)));
            if (M2.leg) M2.leg.setMatrixAt(p.ti * 2 + li, mArm);
          });
          if (M2.pendant && p.pendant) {
            /* 티치 펜던트를 든 손 — 가슴 앞으로 */
            mArm.multiplyMatrices(mT, mL.compose(_pA.set(0.2, 0.28, 0.12), _pQ.setFromEuler(_pE.set(-1.35, 0, 0.2)), new T.Vector3(1, 1, 1)));
            var pend = M2.pendant;
            mArm.multiplyMatrices(mArm, mL.compose(_pA.set(0, -0.3, 0), _pQ.setFromEuler(_pE.set(0.9, 0, 0)), new T.Vector3(1, 1, 1)));
            pend.setMatrixAt(p.ti, mArm);
          }
        }
        if (M2.pendant && (!p.pendant)) {
          mArm.makeScale(0.001, 0.001, 0.001);
          M2.pendant.setMatrixAt(p.ti, mArm);
        }
      }
      Object.keys(meshes).forEach(function (role) {
        Object.keys(meshes[role]).forEach(function (part) {
          meshes[role][part].instanceMatrix.needsUpdate = true;
        });
      });
    }

    return {
      group: root, people: P, update: update, count: P.length,
      /* 가장 가까운 보전 엔지니어를 알람 셀로 보낸다 */
      dispatch: function (x, z, ry) {
        var best = null, bd = 1e9;
        for (var i = 0; i < P.length; i++) {
          var p = P[i];
          if (p.role !== 'eng') continue;
          var d = Math.hypot(p.x - x, p.z - z);
          if (d < bd) { bd = d; best = p; }
        }
        if (!best) return false;
        best.dispatch = { x: x, z: z, ry: ry };
        best.state = 'run';
        return true;
      },
      release: function () {
        for (var i = 0; i < P.length; i++) {
          var p = P[i];
          if (p.state !== 'fix' && !p.dispatch) continue;
          p.dispatch = null;
          p.state = p.home.state;
          p.path = p.home.path;
          p.pi = 0;
          if (p.home.path) p.path = [[p.home.path[0][0], p.home.path[0][1]]].concat(p.home.path);
        }
      }
    };
  }

  /* ==================== 차체(BIW) 공장 — 챕터 1 ====================
     날 판넬 투입 → 언더바디·플로워 → 메인벅(지오메트리) → 리스폿 → 완성 화이트 바디.
     메인 라인(z=0) 좌우에 4겹 로봇 열 + 서브 조립 셔틀 2줄 + 상부 갠트리 행거. */
  var BW = {
    zD: 1.55, zA: 2.45, zS1: 3.9, zB: 5.3, zS2: 6.8, zC: 8.4,
    z0: -62, z1: -46, z2: -30, z3: -12
  };
  /* 차체 공장 5개 라인 — 한 줄씩 설치해 나간다 */
  var BIW_LINES = [
    { id: 'floor', emoji: '🟨', name: 'FLOOR', sub: 'UNDERBODY', x0: -63, x1: -46, robots: 0 },
    { id: 'side', emoji: '🟦', name: 'SIDE', sub: 'INNER / OUTER', x0: -46, x1: -34, robots: 0 },
    { id: 'bb', emoji: '🟩', name: 'BB', sub: 'MAIN BUCK', x0: -34, x1: -16, robots: 0 },
    { id: 'moving', emoji: '🟧', name: 'MOVING', sub: 'DOOR / HOOD / TAILGATE', x0: -16, x1: -2, robots: 0 },
    { id: 'complete', emoji: '⬜', name: 'COMPLETE', sub: 'INSPECTION', x0: -2, x1: 7, robots: 0 }
  ];
  function lineIdx(id) {
    for (var i = 0; i < BIW_LINES.length; i++) if (BIW_LINES[i].id === id) return i;
    return 0;
  }
  function rowSpec(out, line, x0, x1, n, z, ry, tool, group, opt) {
    for (var i = 0; i < n; i++) {
      var x = n === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (n - 1);
      var s = 0.84 + ((i * 7 + group.length) % 5) * 0.022;
      out.push({
        x: x, z: z, ry: ry, tool: tool, group: group, line: line,
        scale: s, reach: (opt && opt.reach) || 1.6, workY: (opt && opt.workY) || 1.12,
        span: (opt && opt.span) || 0.5, kind: (opt && opt.kind) || 'weld',
        rate: (opt && opt.rate) || (0.14 + ((i * 3) % 5) * 0.012)
      });
    }
  }
  /* 설치된 라인(built)까지만 로봇을 세운다 */
  function bodyRobotSpecs(built) {
    var out = [];
    var sides = [[1, Math.PI], [-1, 0]];
    sides.forEach(function (sd) {
      var zs = sd[0], ry = sd[1];
      /* ① FLOOR — 언더바디·플로워 서브 + 프레이밍 */
      rowSpec(out, 'floor', -60, -48, 6, zs * BW.zD, ry, 'clamp', 'D', { reach: 0.95, workY: 0.95, kind: 'clamp' });
      rowSpec(out, 'floor', -61, -47, 8, zs * BW.zA, ry, 'spot', 'A');
      rowSpec(out, 'floor', -61, -47, 7, zs * BW.zB, ry, 'spot', 'B', { reach: 1.35, workY: 1.0 });
      rowSpec(out, 'floor', -61, -47, 6, zs * BW.zC, ry, 'co2', 'C', { reach: 1.5, workY: 1.1 });
      /* ② SIDE — 사이드 인너/아우터 서브 셀 */
      rowSpec(out, 'side', -45, -35, 6, zs * BW.zA, ry, 'spot', 'A');
      rowSpec(out, 'side', -45, -35, 6, zs * BW.zB, ry, 'spot', 'B', { reach: 1.35, workY: 1.05 });
      rowSpec(out, 'side', -45, -35, 7, zs * BW.zC, ry, 'co2', 'C', { reach: 1.5, workY: 1.15 });
      /* ③ BB — 메인벅 리스폿 대량 셀 */
      rowSpec(out, 'bb', -33, -17, 10, zs * BW.zA, ry, 'spot', 'A');
      rowSpec(out, 'bb', -33, -17, 8, zs * BW.zD, ry, 'clamp', 'D', { reach: 0.95, workY: 0.95, kind: 'clamp' });
      rowSpec(out, 'bb', -33, -17, 8, zs * BW.zB, ry, 'spot', 'B', { reach: 1.35, workY: 1.05 });
      rowSpec(out, 'bb', -33, -17, 8, zs * BW.zC, ry, 'co2', 'C', { reach: 1.5, workY: 1.15 });
      /* ④ MOVING — 도어·후드·테일게이트 서브 라인 */
      rowSpec(out, 'moving', -15, -3, 6, zs * BW.zA, ry, 'spot', 'A');
      rowSpec(out, 'moving', -15, -3, 6, zs * BW.zB, ry, 'co2', 'B', { reach: 1.35, workY: 1.0 });
      rowSpec(out, 'moving', -15, -3, 6, zs * BW.zC, ry, 'spot', 'C', { reach: 1.5, workY: 1.1 });
      /* ⑤ COMPLETE — 완성 차체 검사 */
      rowSpec(out, 'complete', -1, 6, 5, zs * BW.zA, ry, 'spot', 'A');
      rowSpec(out, 'complete', -1, 6, 4, zs * BW.zB, ry, 'spot', 'B', { reach: 1.35, workY: 1.05 });
      rowSpec(out, 'complete', -1, 6, 4, zs * BW.zC, ry, 'co2', 'C', { reach: 1.5, workY: 1.15 });
    });
    /* 상부 갠트리 행거 — 사이드·루프 판넬을 위에서 내려 준다 */
    for (var h = 0; h < 8; h++) {
      out.push({ line: 'side', x: -44 + h * 1.7, z: (h % 2 ? -0.9 : 0.9), y: 3.5, ry: h % 2 ? 0 : Math.PI, tool: 'hanger', group: 'H', scale: 0.9, kind: 'hanger', reach: 0.5, workY: 3.1, rate: 0.1 + (h % 3) * 0.02 });
    }
    for (var h2 = 0; h2 < 9; h2++) {
      out.push({ line: 'bb', x: -33 + h2 * 1.95, z: (h2 % 2 ? -0.9 : 0.9), y: 3.5, ry: h2 % 2 ? 0 : Math.PI, tool: 'hanger', group: 'H', scale: 0.9, kind: 'hanger', reach: 0.5, workY: 3.1, rate: 0.09 + (h2 % 3) * 0.02 });
    }
    /* 원판(날 판넬) 디스택 — 프레스에서 온 판넬을 집어 지그에 올린다 */
    [-1, 1].forEach(function (sd) {
      rowSpec(out, 'floor', -66.5, -65.5, 3, sd * 2.6, sd > 0 ? Math.PI : 0, 'clamp', 'P', { reach: 1.2, workY: 1.0, kind: 'hanger', rate: 0.09 });
    });
    /* 도어·후드·테일게이트 서브 셀 */
    [-1, 1].forEach(function (sd) {
      [-12.5, -6.5].forEach(function (cx) {
        rowSpec(out, 'moving', cx - 1.2, cx + 1.2, 4, sd * 7.3, sd > 0 ? Math.PI : 0, 'spot', 'DR', { reach: 1.0, workY: 1.0, span: 0.35 });
      });
    });
    /* 완성 차체 정도 검사 게이지 */
    [-1, 1].forEach(function (sd) {
      out.push({ line: 'complete', x: 3.2, z: sd * 1.35, ry: sd > 0 ? Math.PI : 0, tool: 'clamp', group: 'G', scale: 0.88, kind: 'clamp', reach: 0.8, workY: 1.0, rate: 0.12 });
    });
    out.push({ line: 'complete', x: 5.4, z: 0, ry: Math.PI, tool: 'clamp', group: 'G', scale: 0.86, kind: 'clamp', reach: 0.9, workY: 1.05, rate: 0.15 });
    var keep = built == null ? 5 : built;
    var res = out.filter(function (s) { return lineIdx(s.line) < keep; });
    /* 라인별 대수 집계 */
    BIW_LINES.forEach(function (L) { L.robots = 0; });
    res.forEach(function (s) { BIW_LINES[lineIdx(s.line)].robots++; });
    return res;
  }

  function biwHazardFloor(mats, th, g) {
    var H = th.hall;
    /* 통행로 노란 줄 · 셀 경계 주황 띠 */
    var m = new MB('matte');
    [1.05, -1.05, 3.3, -3.3, 6.1, -6.1].forEach(function (z) {
      m.box(H.x1 - H.x0 - 2, 0.015, 0.09, '#e8b420', (H.x0 + H.x1) / 2, 0.05, z);
    });
    for (var x = H.x0 + 3; x < H.x1 - 2; x += 8) {
      m.box(0.09, 0.015, 1.0, '#e8b420', x, 0.05, 0);
    }
    /* 존 구분 띠 */
    [-46, -30, -12].forEach(function (x) {
      m.box(0.16, 0.02, 17.4, '#dfe4ea', x, 0.048, 0);
    });
    addMesh(g, m, mats);
    var hz = new MB('matte');
    [-1, 1].forEach(function (sd) {
      hz.box(50, 0.02, 0.5, '#e8b420', -36, 0.046, sd * 2.95);
    });
    var hm = hz.build(mats);
    if (hm) { hm.material = mats.hazard; g.add(hm); }
  }

  /* 메인벅·언더바디 프레이밍 지그 */
  function biwJig(mats, g, x, w, h, heavy) {
    var m = new MB('metal'), p = new MB('plastic');
    var zs = [-1.35, 1.35];
    zs.forEach(function (z) {
      m.box(0.16, h, 0.16, '#5c6673', x - w / 2, h / 2, z);
      m.box(0.16, h, 0.16, '#5c6673', x + w / 2, h / 2, z);
      m.box(0.3, 0.1, 0.3, '#39414c', x - w / 2, 0.05, z);
      m.box(0.3, 0.1, 0.3, '#39414c', x + w / 2, 0.05, z);
    });
    [-1, 1].forEach(function (sd) {
      m.box(w, 0.14, 0.14, '#5c6673', x, h, sd * 1.35);
      m.box(w, 0.1, 0.1, '#39414c', x, 0.42, sd * 1.35);
    });
    m.box(w + 0.2, 0.16, 0.16, '#6d7683', x, h + 0.06, 0);
    /* 상부 클램프 유닛 */
    for (var i = 0; i < 3; i++) {
      var cx = x - w / 2 + (w / 2) * i;
      p.box(0.24, 0.16, 0.24, '#2563eb', cx, h - 0.16, 0);
      p.box(0.1, 0.3, 0.1, '#1d4ed8', cx, h - 0.34, 0);
      p.box(0.34, 0.06, 0.1, '#94a3b8', cx, h - 0.48, 0);
    }
    /* 사이드 로케이팅 프레임 */
    [-1, 1].forEach(function (sd) {
      m.box(0.1, 0.1, 2.0, '#6d7683', x - w / 2 + 0.4, 1.25, sd * 0.55);
      m.box(0.09, 1.1, 0.09, '#5c6673', x - w / 2 + 0.4, 0.75, sd * 1.5);
      p.box(0.2, 0.12, 0.2, '#e8b420', x - w / 2 + 0.4, 1.2, sd * 0.5);
    });
    if (heavy) {
      /* 지오메트리 게이트 — 위에서 차체를 누르는 큰 프레임 */
      m.box(0.2, 0.24, 3.2, '#4a525e', x + w / 2 + 0.5, h + 0.3, 0);
      m.box(0.2, 0.24, 3.2, '#4a525e', x - w / 2 - 0.5, h + 0.3, 0);
      m.box(w + 1.2, 0.2, 0.3, '#4a525e', x, h + 0.42, 0);
      for (var k = 0; k < 4; k++) {
        p.box(0.18, 0.22, 0.18, '#2563eb', x - w / 2 + 0.3 + k * (w / 3), h + 0.16, (k % 2 ? 0.5 : -0.5));
      }
    }
    addMesh(g, m, mats);
    addMesh(g, p, mats);
  }

  /* 서브 조립 셔틀(판넬 이송) — 얇은 컨베이어와 판넬 */
  function biwShuttle(mats, g, z, x0, x1, dyn, kind) {
    var m = new MB('metal');
    var L = x1 - x0, cx = (x0 + x1) / 2;
    m.box(L, 0.14, 0.9, '#333a44', cx, 0.55, z);
    m.box(L, 0.05, 0.1, '#565f6c', cx, 0.63, z + 0.4);
    m.box(L, 0.05, 0.1, '#565f6c', cx, 0.63, z - 0.4);
    for (var x = x0; x <= x1; x += 2.0) {
      m.box(0.09, 0.55, 0.09, '#6d7683', x, 0.28, z + 0.32);
      m.box(0.09, 0.55, 0.09, '#6d7683', x, 0.28, z - 0.32);
    }
    addMesh(g, m, mats);
    /* 흐르는 판넬 — 셔틀 위를 지나간다 */
    var panels = [];
    var n = Math.max(3, Math.round(L / 3.4));
    for (var i = 0; i < n; i++) {
      var pg = new MB('metal');
      if (kind === 'side') {
        pg.box(1.5, 0.05, 0.8, '#c3cad4', 0, 0.06, 0);
        pg.box(0.05, 0.05, 0.8, '#b3bbc6', 0.74, 0.08, 0);
        pg.box(0.05, 0.05, 0.8, '#b3bbc6', -0.74, 0.08, 0);
      } else {
        pg.box(1.7, 0.05, 0.9, '#b9c0cb', 0, 0.06, 0);
        pg.box(1.2, 0.04, 0.1, '#a7b0bb', 0, 0.1, 0.22);
        pg.box(1.2, 0.04, 0.1, '#a7b0bb', 0, 0.1, -0.22);
      }
      var mesh = pg.build(mats);
      if (!mesh) continue;
      mesh.position.set(x0 + i * (L / n), 0.63, z);
      g.add(mesh);
      panels.push({ o: mesh, x0: x0, L: L, off: i * (L / n) });
    }
    if (panels.length) {
      dyn.motion.push(function (t, dt, mode) {
        var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.06 : 0.28);
        panels.forEach(function (p) {
          p.off = (p.off + sp * dt) % p.L;
          p.o.position.x = p.x0 + p.off;
        });
      });
    }
  }

  /* 날 판넬 파렛트 — 프레스에서 막 나온 생철판 더미 */
  function biwPallet(mats, g, x, z, ry, layers) {
    var m = new MB('metal');
    m.box(1.9, 0.12, 1.3, '#8d7346', 0, 0.06, 0);
    for (var b = 0; b < 3; b++) m.box(1.8, 0.08, 0.16, '#6f5a34', 0, 0.15, -0.45 + b * 0.45);
    addMesh(g, m, mats);
    var p = new MB('metal');
    var n = layers || 12;
    for (var i = 0; i < n; i++) {
      p.box(1.6, 0.035, 1.05, i % 2 ? '#c9d0d9' : '#bcc4ce', 0, 0.22 + i * 0.045, 0);
    }
    p.box(1.62, 0.02, 0.06, '#2f6fb5', 0, 0.24 + n * 0.045, 0.5);
    var mesh = p.build(mats);
    if (mesh) mesh.position.set(0, 0, 0), g.add(mesh);
    g.position.set(x, 0, z);
    g.rotation.y = ry || 0;
    /* 빈 랙 하나 */
    return g;
  }

  function biwRacks(mats, scene) {
    [[-67.4, 3.4, 0.2], [-67.4, 4.6, 0.2], [-67.4, -3.4, -0.2], [-67.4, -4.6, -0.2], [-64.0, 4.2, 1.4], [-64.0, -4.2, -1.4]].forEach(function (p, i) {
      var g = new T.Group();
      biwPallet(mats, g, p[0], p[1], p[2], 10 + (i % 3) * 3);
      scene.add(g);
    });
    /* 판넬 세워 두는 랙 */
    var m = new MB('metal');
    [[-63.0, 6.2], [-63.0, -6.2]].forEach(function (p) {
      m.box(0.08, 1.5, 0.08, '#7d8795', p[0] - 0.8, 0.75, p[1]);
      m.box(0.08, 1.5, 0.08, '#7d8795', p[0] + 0.8, 0.75, p[1]);
      m.box(1.7, 0.08, 0.08, '#7d8795', p[0], 1.5, p[1]);
      m.box(1.7, 0.08, 0.08, '#7d8795', p[0], 0.3, p[1]);
      for (var k = 0; k < 7; k++) m.box(0.04, 1.1, 0.9, '#c3cad4', p[0] - 0.7 + k * 0.012, 0.9, p[1], 0, 0, 0.06);
    });
    addMesh(scene, m, mats);
  }

  /* 존 표지 — 캔버스에 영어/숫자를 크게 (언어와 무관하게 읽힌다) */
  function bannerTexture(title, sub, color) {
    var key = 'bn' + title;
    if (TEX[key]) return TEX[key];
    var c = cv(512, 160), x = c.getContext('2d');
    x.fillStyle = '#101720'; x.fillRect(0, 0, 512, 160);
    x.fillStyle = color; x.fillRect(0, 0, 512, 14);
    x.fillStyle = '#f2f6fb'; x.font = '800 62px Arial, sans-serif';
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.fillText(title, 22, 74);
    x.fillStyle = 'rgba(190,205,222,.75)'; x.font = '700 24px Arial, sans-serif';
    x.fillText(sub, 24, 124);
    x.fillStyle = color; x.fillRect(430, 40, 62, 60);
    x.fillStyle = '#0b1016'; x.font = '800 34px Arial, sans-serif';
    x.fillText('BIW', 438, 72);
    TEX[key] = tex(c);
    return TEX[key];
  }
  function biwBanner(scene, mats, x, title, sub, color) {
    var mat = new T.MeshBasicMaterial({ map: bannerTexture(title, sub, color), side: T.DoubleSide });
    var b = new T.Mesh(new T.PlaneGeometry(4.2, 1.3), mat);
    b.position.set(x, 4.0, 0);
    scene.add(b);
    var m = new MB('metal');
    m.box(0.06, 0.9, 0.06, '#5c6673', x - 1.6, 4.85, 0);
    m.box(0.06, 0.9, 0.06, '#5c6673', x + 1.6, 4.85, 0);
    addMesh(scene, m, mats);
  }

  /* 안전 펜스 · 노란 기둥 · 라이트 커튼 */
  function biwSafety(mats, g, dyn, x0, x1) {
    var f = new MB('metal');
    var zs = [1.12, -1.12, 3.32, -3.32];
    zs.forEach(function (z) {
      for (var x = x0; x <= x1; x += 2.4) {
        /* 기둥 */
        f.box(0.07, 1.35, 0.07, '#8d96a2', x, 0.68, z);
        f.box(0.13, 0.03, 0.13, '#2b313a', x, 0.02, z);
      }
      f.box(x1 - x0, 0.05, 0.05, '#8d96a2', (x0 + x1) / 2, 1.32, z);
      f.box(x1 - x0, 0.05, 0.05, '#8d96a2', (x0 + x1) / 2, 0.18, z);
    });
    addMesh(g, f, mats);
    var mesh = new T.Mesh(new T.PlaneGeometry(x1 - x0, 1.1), mats.fence);
    mesh.position.set((x0 + x1) / 2, 0.75, 1.12); g.add(mesh);
    var mesh2 = mesh.clone(); mesh2.position.z = -1.12; g.add(mesh2);
    /* 노란 안전 기둥(범퍼 가드) */
    var p = new MB('plastic');
    for (var x2 = x0; x2 <= x1; x2 += 1.6) {
      [1.55, -1.55].forEach(function (z) {
        p.cyl(0.055, 0.06, 0.9, 10, '#e8b420', x2, 0.45, z);
        p.cyl(0.062, 0.062, 0.1, 10, '#1b2028', x2, 0.62, z);
        p.cyl(0.062, 0.062, 0.1, 10, '#1b2028', x2, 0.42, z);
      });
    }
    addMesh(g, p, mats);
    /* 라이트 커튼 — 셀 출입구 */
    var beams = [];
    [-1, 1].forEach(function (sd) {
      for (var x3 = -58; x3 < x1; x3 += 6.5) {
        var mat = new T.MeshBasicMaterial({ color: new T.Color('#3ddc84'), transparent: true, opacity: 0.45, blending: T.AdditiveBlending, depthWrite: false });
        var plane = new T.Mesh(new T.PlaneGeometry(0.06, 1.1), mat);
        plane.position.set(x3, 0.75, sd * 1.12);
        g.add(plane);
        beams.push(plane);
      }
    });
    if (beams.length) dyn.curtains.push(beams);
  }

  /* 상부 갠트리 — 트러스·케이블 트레이·매다는 조명 */
  function biwGantry(mats, g, x0, x1) {
    var m = new MB('metal');
    for (var x = x0; x <= x1; x += 8.5) {
      m.box(0.2, 5.4, 0.2, '#4a525e', x, 2.7, -9.1);
      m.box(0.2, 5.4, 0.2, '#4a525e', x, 2.7, 9.1);
      m.box(0.3, 0.16, 0.3, '#39414c', x, 0.08, -9.1);
      m.box(0.3, 0.16, 0.3, '#39414c', x, 0.08, 9.1);
      /* 크로스 빔 */
      m.box(0.14, 0.14, 18.4, '#4a525e', x, 5.42, 0);
      /* 트러스 사재 */
      for (var k = -8; k < 8; k += 2) {
        m.box(0.07, 0.07, 2.9, '#5c6673', x, 5.56, k + 1, 0, 0, 0);
      }
    }
    /* 종방향 빔 */
    [-6.2, -3.4, 0, 3.4, 6.2].forEach(function (z) {
      m.box(x1 - x0 + 1, 0.16, 0.16, '#4a525e', (x0 + x1) / 2, 5.42, z);
    });
    /* 케이블 트레이 */
    [-1.9, 1.9].forEach(function (z) {
      m.box(x1 - x0, 0.05, 0.4, '#6d7683', (x0 + x1) / 2, 4.9, z);
    });
    /* 매다는 작업등 */
    for (var lx = x0 + 4; lx < x1; lx += 9) {
      [-2.2, 2.2].forEach(function (z) {
        m.box(0.04, 0.55, 0.04, '#5c6673', lx, 4.75, z);
      });
    }
    addMesh(g, m, mats);
    var lp = new T.MeshStandardMaterial({ color: '#ffffff', emissive: new T.Color('#eaf3ff'), emissiveIntensity: 1.5, roughness: 1 });
    var lg = new MB('matte');
    for (var lx2 = x0 + 4; lx2 < x1; lx2 += 9) {
      [-2.2, 2.2].forEach(function (z) {
        lg.box(2.6, 0.08, 0.34, '#ffffff', lx2, 4.45, z);
      });
    }
    var lm = lg.build(mats);
    if (lm) { lm.material = lp; g.add(lm); }
  }

  /* 차체 라인을 따라 붙는 설비들(제어반·용접 컨트롤러·툴 캐비닛) */
  function biwCellGear(mats, g, dyn, x0, x1) {
    for (var x = x0 + 3; x < x1 - 2; x += 9) {
      var m = new MB('metal'), p = new MB('plastic');
      [-1, 1].forEach(function (sd) {
        var z = sd * 7.9;
        m.box(1.1, 1.9, 0.55, '#c9cfd7', x, 0.95, z);
        m.box(1.16, 0.06, 0.6, '#aeb5bf', x, 1.93, z);
        m.box(0.05, 1.8, 0.05, '#8f98a4', x - 0.5, 0.9, z + 0.3);
        p.box(0.5, 0.34, 0.03, '#22272f', x - 0.2, 1.55, z + 0.29);
        for (var v = 0; v < 5; v++) p.box(0.8, 0.02, 0.02, '#9aa3ae', x + 0.1, 0.5 + v * 0.06, z + 0.28);
        var scr = new T.Mesh(new T.PlaneGeometry(0.44, 0.3), mats.screenAuto);
        scr.position.set(x - 0.2, 1.55, z + 0.31);
        g.add(scr); dyn.screens.push(scr);
        /* 툴 캐비닛 */
        m.box(0.7, 0.9, 0.5, '#c9302c', x + 0.95, 0.45, z);
      });
      addMesh(g, m, mats);
      addMesh(g, p, mats);
    }
  }

  /* ---------- 지게차 (파렛트 이송) ---------- */
  function makeForklift(mats, dyn, cfg) {
    var g = new T.Group();
    var b = new MB('plastic'), m = new MB('metal');
    var body = cfg.color || '#f2b21a';
    /* 차체 · 카운터웨이트 · 운전석 */
    b.box(1.55, 0.55, 1.05, body, 0, 0.62, 0);
    b.box(1.1, 0.62, 1.0, '#c9921a', -0.55, 0.78, 0);
    b.box(0.55, 0.5, 0.85, '#2b313a', 0.3, 1.0, 0);
    b.box(0.5, 0.16, 0.8, '#1b2028', 0.3, 1.22, 0);
    b.box(0.12, 0.5, 0.7, '#2b313a', -0.1, 1.4, 0);
    /* 캡 프레임 */
    m.box(0.08, 1.5, 0.08, '#39414c', 0.62, 1.35, 0.45);
    m.box(0.08, 1.5, 0.08, '#39414c', 0.62, 1.35, -0.45);
    m.box(0.08, 1.5, 0.08, '#39414c', -0.55, 1.35, 0.45);
    m.box(0.08, 1.5, 0.08, '#39414c', -0.55, 1.35, -0.45);
    b.box(1.3, 0.07, 1.0, '#39414c', 0.05, 2.12, 0);
    /* 마스트 · 포크 */
    m.box(0.1, 2.35, 0.12, '#4a525e', 0.78, 1.4, 0.36);
    m.box(0.1, 2.35, 0.12, '#4a525e', 0.78, 1.4, -0.36);
    m.box(0.14, 0.14, 0.9, '#4a525e', 0.78, 2.5, 0);
    m.box(0.9, 0.09, 0.14, '#8f98a4', 1.1, 0.2, 0.3);
    m.box(0.9, 0.09, 0.14, '#8f98a4', 1.1, 0.2, -0.3);
    m.box(0.1, 0.5, 0.75, '#4a525e', 0.72, 0.42, 0);
    /* 바퀴 */
    [[0.55, 0.52], [0.55, -0.52], [-0.62, 0.5], [-0.62, -0.5]].forEach(function (q, i) {
      m.cyl(i < 2 ? 0.3 : 0.24, i < 2 ? 0.3 : 0.24, 0.2, 14, '#15181d', q[0], i < 2 ? 0.3 : 0.24, q[1], Math.PI / 2, 0, 0);
      m.cyl(0.12, 0.12, 0.22, 10, '#8f98a4', q[0], i < 2 ? 0.3 : 0.24, q[1], Math.PI / 2, 0, 0);
    });
    addMesh(g, b, mats);
    addMesh(g, m, mats);
    /* 경광등 */
    var dome = new T.Mesh(new T.SphereGeometry(0.09, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshStandardMaterial({ color: '#ff7a2c', emissive: new T.Color('#ff7a2c'), emissiveIntensity: 2.0, roughness: 0.4 }));
    dome.position.set(0.05, 2.18, 0);
    g.add(dome);
    var glow = new T.Sprite(new T.SpriteMaterial({ map: nozzleTexture(), color: 0xff9a3c, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    glow.scale.setScalar(1.0); glow.position.set(0.05, 2.2, 0); g.add(glow);
    /* 포크 위 파렛트 */
    var load = new T.Group();
    var lp = new MB('metal');
    lp.box(1.25, 0.1, 1.0, '#8d7346', 0, 0.12, 0);
    for (var k = 0; k < 10; k++) lp.box(1.1, 0.03, 0.8, k % 2 ? '#c9d0d9' : '#bcc4ce', 0, 0.2 + k * 0.04, 0);
    var loadMesh = lp.build(mats);
    if (loadMesh) load.add(loadMesh);
    load.position.set(1.15, 0.2, 0);
    g.add(load);
    scene_add(g);
    function scene_add(o) { cfg.scene.add(o); }

    var path = cfg.path, sp = cfg.speed || 1.5;
    var st = { i: 0, wait: cfg.wait0 || 0 };
    g.position.set(path[0][0], 0, path[0][1]);
    dyn.motion.push(function (t, dt, mode) {
      var km = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.4 : 1);
      if (st.wait > 0) { st.wait -= dt * km; return; }
      var tgt = path[st.i];
      var dx = tgt[0] - g.position.x, dz = tgt[1] - g.position.z;
      var d = Math.hypot(dx, dz);
      if (d < 0.25) {
        st.i = (st.i + 1) % path.length;
        st.wait = cfg.pause || 1.6;
        load.visible = !load.visible || cfg.alwaysLoad;
        return;
      }
      var step = Math.min(d, sp * km * dt);
      g.position.x += dx / d * step;
      g.position.z += dz / d * step;
      g.rotation.y = Math.atan2(-dz, dx);
    });
    return g;
  }

  /* 설치 대기 중인 라인 — 콘크리트 패드 · 안전 펜스 · 자재만 쌓여 있다 */
  function pendingLine(scene, mats, L, no) {
    var g = new T.Group();
    var m = new MB('matte'), p = new MB('plastic');
    var cx = (L.x0 + L.x1) / 2, w = L.x1 - L.x0;
    m.box(w, 0.06, 15.4, '#9aa2ad', cx, 0.03, 0);
    /* 점선 테두리 */
    for (var x = L.x0 + 0.5; x < L.x1; x += 1.1) {
      p.box(0.55, 0.02, 0.16, '#e8b420', x, 0.08, 7.5);
      p.box(0.55, 0.02, 0.16, '#e8b420', x, 0.08, -7.5);
    }
    /* 자재 파렛트 몇 개 + 자재 랙 */
    [-1, 1].forEach(function (sd) {
      var w2 = new T.Group();
      biwPallet(mats, w2, cx - 2, sd * 4.2, sd > 0 ? 0.3 : -0.3, 6);
      scene.add(w2);
      var w3 = new T.Group();
      biwPallet(mats, w3, cx + 2.2, sd * 5.0, sd > 0 ? -0.2 : 0.2, 4);
      scene.add(w3);
    });
    addMesh(g, m, mats);
    addMesh(g, p, mats);
    scene.add(g);
  }

  /* ---------- 챕터 1 빌더 ---------- */
  function bodyChapter(scene, mats, dyn, cfg) {
    var look = cfg.look || {};
    var H = cfg.th.hall;
    var built = clamp(cfg.built || 1, 1, 5);
    var g = new T.Group();
    scene.add(g);

    biwHazardFloor(mats, cfg.th, g);
    biwGantry(mats, g, H.x0 + 2, H.x1 - 2);
    biwRacks(mats, scene);
    biwCellGear(mats, g, dyn, H.x0 + 6, 4);
    biwSafety(mats, g, dyn, -62, 6);

    /* 메인 컨베이어(스키드 라인) */
    addMesh(g, (function () {
      var m = new MB('metal');
      var x0 = H.x0 + 1.5, x1 = H.x1 - 1.5, L = x1 - x0, cx = (x0 + x1) / 2;
      m.box(L, 0.16, 1.9, '#333a44', cx, 0.58, 0);
      m.box(L, 0.05, 0.14, '#565f6c', cx, 0.67, 0.88);
      m.box(L, 0.05, 0.14, '#565f6c', cx, 0.67, -0.88);
      for (var x = x0; x <= x1; x += 2.4) {
        m.box(0.12, 0.55, 0.12, '#6d7683', x, 0.28, 0.8);
        m.box(0.12, 0.55, 0.12, '#6d7683', x, 0.28, -0.8);
      }
      for (var r = x0; r <= x1; r += 0.6) m.box(0.06, 0.04, 1.8, '#4a525e', r, 0.665, 0);
      return m;
    })(), mats);

    /* ① FLOOR 라인 */
    if (built >= 1) {
      biwShuttle(mats, g, BW.zS1, -63, -46, dyn, 'floor');
      biwShuttle(mats, g, -BW.zS1, -63, -46, dyn, 'floor');
      biwJig(mats, g, -52, 2.6, 1.5, false);
      biwJig(mats, g, -47.5, 2.4, 1.4, false);
      biwBanner(scene, mats, -55, 'FLOOR', 'UNDERBODY CELL', '#e8b420');
    } else pendingLine(scene, mats, BIW_LINES[0], 1);

    /* ② SIDE 라인 */
    if (built >= 2) {
      biwShuttle(mats, g, BW.zS2, -46, -34, dyn, 'side');
      biwShuttle(mats, g, -BW.zS2, -46, -34, dyn, 'side');
      biwJig(mats, g, -40, 2.6, 1.6, false);
      biwBanner(scene, mats, -40, 'SIDE', 'INNER / OUTER LH·RH', '#2f6fb5');
    } else pendingLine(scene, mats, BIW_LINES[1], 2);

    /* ③ BB 라인 — 메인벅 + 리스폿 */
    if (built >= 3) {
      biwJig(mats, g, -31, 3.0, 2.0, true);
      biwJig(mats, g, -26, 3.2, 2.1, true);
      biwJig(mats, g, -21, 2.6, 1.6, false);
      biwBanner(scene, mats, -26, 'BB', 'MAIN BUCK · RESPOT', '#1f9d55');
    } else pendingLine(scene, mats, BIW_LINES[2], 3);

    /* ④ MOVING 라인 — 도어·후드·테일게이트 */
    if (built >= 4) {
      [-1, 1].forEach(function (sd) {
        [-12.5, -6.5].forEach(function (cx) {
          biwJig(mats, g, cx, 2.4, 1.4, false);
        });
      });
      biwBanner(scene, mats, -9, 'MOVING', 'DOOR · HOOD · TAILGATE', '#e07a2c');
    } else pendingLine(scene, mats, BIW_LINES[3], 4);

    /* ⑤ COMPLETE — 검사·반출 */
    if (built >= 5) {
      biwJig(mats, g, 3.2, 2.8, 1.7, false);
      biwBanner(scene, mats, 4.5, 'COMPLETE', 'INSPECTION · BIW OUT', '#8b5cf6');
      /* 정도 검사 게이트 */
      var gate = new MB('metal');
      gate.box(0.12, 2.6, 0.12, '#cfd8e4', 1.6, 1.3, 1.6);
      gate.box(0.12, 2.6, 0.12, '#cfd8e4', 1.6, 1.3, -1.6);
      gate.box(0.14, 0.14, 3.4, '#cfd8e4', 1.6, 2.6, 0);
      addMesh(g, gate, mats);
      var gm = new MB('matte');
      gm.box(0.08, 0.9, 3.0, '#dff3ff', 1.6, 2.1, 0);
      var gmm = gm.build(mats);
      if (gmm) { gmm.material = glowMat('#dff3ff', 1.3); g.add(gmm); }
    } else pendingLine(scene, mats, BIW_LINES[4], 5);

    /* 로봇 함대 */
    var fleet = makeFleet(mats, bodyRobotSpecs(built), look);
    dyn.fleets.push(fleet);
    scene.add(fleet.group);
    dyn.fleet = fleet;

    /* 사람 */
    var crowd = makeCrowd(mats, bodyPeople(built));
    dyn.crowds.push(crowd);
    scene.add(crowd.group);

    /* 물류 — 지게차가 파렛트를 실어 나른다 */
    makeForklift(mats, dyn, { scene: scene, path: [[-64, -7.6], [4, -7.6]], speed: 1.7, pause: 1.4, alwaysLoad: true });
    makeForklift(mats, dyn, { scene: scene, path: [[4, 7.6], [-64, 7.6]], speed: 1.5, pause: 1.8, color: '#e07a2c', alwaysLoad: true });
    makeForklift(mats, dyn, { scene: scene, path: [[-66, -5.4], [-66, 5.4], [-58, 5.4], [-58, -5.4]], speed: 1.2, pause: 1.2, color: '#d98a1a', alwaysLoad: false });

    /* 완성차 — 플로워 → 대쉬 → 사이드 → 루프로 조립된다 */
    var thr = { dash: -47, sides: -39, roof: -31, glass: 999, wheel: 999, light: 999 };
    var N = 8, start = H.x0 + 1.5, span = H.x1 - H.x0 - 3;
    var cars = [];
    for (var i = 0; i < N; i++) {
      var car = makeCar(mats, CAR_COLORS[i % CAR_COLORS.length], thr);
      var x0 = start + i * (span / N);
      car.group.position.set(x0, 0.78, 0);
      scene.add(car.group);
      var skid = makeSkid(mats);
      skid.position.set(x0, 0.62, 0);
      scene.add(skid);
      cars.push({ o: car, skid: skid, x: x0 });
    }

    return {
      cars: cars,
      update: function (t, dt, mode) {
        var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? CAR_SPEED * 0.22 : CAR_SPEED * 0.9);
        for (var k = 0; k < cars.length; k++) {
          var c = cars[k];
          c.x += sp * dt;
          if (c.x > start + span) c.x -= span;
          c.o.group.position.x = c.x;
          c.skid.position.x = c.x;
          c.o.update(c.x, 0, 0);
        }
      }
    };
  }

  function makeSkid(mats) {
    var m = new MB('metal');
    m.box(4.5, 0.1, 1.5, '#39414c', 0, 0.05, 0);
    [1.7, 0.55, -0.6, -1.7].forEach(function (cx) {
      m.box(0.14, 0.16, 1.4, '#4a525e', cx, 0.16, 0);
    });
    [[1.28, 0.52], [1.28, -0.52], [-1.32, 0.52], [-1.32, -0.52]].forEach(function (q) {
      m.cyl(0.1, 0.12, 0.2, 10, '#8f98a4', q[0], 0.24, q[1]);
      m.box(0.26, 0.04, 0.26, '#7d8795', q[0], 0.35, q[1]);
    });
    var mesh = m.build(mats);
    var grp = new T.Group();
    if (mesh) grp.add(mesh);
    return grp;
  }

  /* 생산 작업자 + 보전 엔지니어 */
  function lineIdxByX(x) {
    for (var i = 0; i < BIW_LINES.length; i++) if (x < BIW_LINES[i].x1) return i;
    return BIW_LINES.length - 1;
  }
  function bodyPeople(built) {
    var out = [];
    var boss = built || 5;
    /* 라인 옆 고정 작업자 — 판넬 확인·지그 클램프·검사 */
    [[-66.5, 1.9, 1.2, 'op', 'inspect'], [-63, -1.9, -1.4, 'op', 'work'],
     [-52, 1.9, 1.4, 'op', 'work'], [-46, -1.9, -1.5, 'op', 'work'],
     [-38, 1.9, 1.3, 'op', 'inspect'], [-33, -1.9, -1.5, 'op', 'work'],
     [-26, 1.9, 1.5, 'op', 'work'], [-20, -1.9, -1.4, 'op', 'work'],
     [-14, 1.9, 1.4, 'op', 'inspect'], [-9.5, -7.0, 1.0, 'op', 'work'],
     [-5.0, 7.0, -1.0, 'op', 'work'], [-2.0, 1.9, 1.6, 'lead', 'inspect']
    ].forEach(function (p, i) {
      if (lineIdxByX(p[0]) >= boss) return;
      out.push({ x: p[0], z: p[1], ry: p[2], role: p[3], state: p[4], scale: 1, t0: i * 0.3 });
    });
    /* 아이솔 통행 — 걷는 작업자 */
    [[-64, 1.62, -24, 1.62], [-58, -1.62, -18, -1.62], [-44, 1.62, -10, 1.62], [-30, -1.62, -6, -1.62]].forEach(function (p, i) {
      out.push({
        x: p[0], z: p[1], ry: 0, role: 'op', speed: 0.4 + (i % 2) * 0.1, t0: i,
        path: [[p[0], p[1]], [p[2], p[3]]]
      });
    });
    /* 보전 엔지니어 — 제어반 앞 / 셀 사이 점검 */
    [[-60, 7.85, 1.5], [-51, -7.85, -1.5], [-41, 7.85, 1.5], [-31, -7.85, -1.5], [-21, 7.85, 1.5], [-13, -7.85, -1.5]].forEach(function (p, i) {
      out.push({ x: p[0], z: p[1], ry: p[2], role: 'eng', state: 'inspect', scale: 1, t0: i * 0.5 });
    });
    [[-56, 3.2, -34, 3.2], [-48, -3.2, -26, -3.2], [-36, 3.2, -16, 3.2], [-24, -3.2, -8, -3.2]].forEach(function (p, i) {
      out.push({
        x: p[0], z: p[1], ry: 0, role: 'eng', speed: 0.34 + (i % 2) * 0.08, t0: i * 1.7,
        path: [[p[0], p[1]], [p[2], p[3]]]
      });
    });
    /* 정비 중 — 한 명은 쪼그려 앉아 로봇 베이스를 본다 */
    out.push({ x: -30.5, z: 2.6, ry: -1.4, role: 'eng', state: 'fix', scale: 1, t0: 0.4 });
    out.push({ x: -17.5, z: -2.6, ry: 1.4, role: 'eng', state: 'fix', scale: 1, t0: 2.1 });
    return out;
  }

  /* ==================== 도장 공장 — 챕터 2 ==================== */
  function paintBooth(mats, g, x0, x1, zHalf, color, dyn, tag) {
    var m = new MB('metal'), p = new MB('plastic');
    var cx = (x0 + x1) / 2, w = x1 - x0, h = 3.0;
    [[x0, -zHalf], [x1, -zHalf], [x0, zHalf], [x1, zHalf]].forEach(function (q) {
      m.box(0.14, h, 0.14, '#cfd8e4', q[0], h / 2, q[1]);
    });
    m.box(w, 0.14, 0.14, '#cfd8e4', cx, h, -zHalf);
    m.box(w, 0.14, 0.14, '#cfd8e4', cx, h, zHalf);
    m.box(0.14, 0.14, zHalf * 2, '#cfd8e4', x0, h, 0);
    m.box(0.14, 0.14, zHalf * 2, '#cfd8e4', x1, h, 0);
    var roof = new T.Mesh(new T.BoxGeometry(w + 0.2, 0.1, zHalf * 2 + 0.2), new T.MeshStandardMaterial({ color: '#f2f7fc', transparent: true, opacity: 0.28, roughness: 0.5, metalness: 0.1, depthWrite: false }));
    roof.position.set(cx, h + 0.07, 0); g.add(roof);
    p.box(w, 0.7, 0.1, '#eef3f9', cx, 0.35, zHalf);
    p.box(w, 0.7, 0.1, '#eef3f9', cx, 0.35, -zHalf);
    p.box(w, 0.1, 0.14, color, cx, 0.72, zHalf);
    p.box(w, 0.1, 0.14, color, cx, 0.72, -zHalf);
    addMesh(g, m, mats); addMesh(g, p, mats);
    var gl = new T.Mesh(new T.PlaneGeometry(w, h - 0.9), mats.glass);
    gl.position.set(cx, (h + 0.6) / 2, zHalf); g.add(gl);
    var gl2 = gl.clone(); gl2.position.z = -zHalf; g.add(gl2);
    /* 스트립 커튼 */
    var st = new MB('glass');
    for (var i = 0; i < 7; i++) {
      st.box(0.05, 2.0, 0.4, '#cfe6ff', x0, 1.2, -1.2 + i * 0.4);
      st.box(0.05, 2.0, 0.4, '#cfe6ff', x1, 1.2, -1.2 + i * 0.4);
    }
    addMesh(g, st, mats);
    /* 천장 조명 */
    var lp = new T.MeshStandardMaterial({ color: '#ffffff', emissive: new T.Color(color), emissiveIntensity: 1.2, roughness: 1 });
    var lg = new MB('matte');
    for (var lx = x0 + 0.6; lx < x1; lx += 1.2) {
      lg.box(0.7, 0.05, 0.3, '#ffffff', lx, h - 0.14, 1.0);
      lg.box(0.7, 0.05, 0.3, '#ffffff', lx, h - 0.14, -1.0);
    }
    var lm = lg.build(mats);
    if (lm) { lm.material = lp; g.add(lm); }
    /* 안개 */
    var n = 60, pos = new Float32Array(n * 3);
    for (var f = 0; f < n; f++) {
      pos[f * 3] = x0 + Math.random() * w;
      pos[f * 3 + 1] = 0.8 + Math.random() * 1.6;
      pos[f * 3 + 2] = -zHalf + Math.random() * zHalf * 2;
    }
    var fg = new T.BufferGeometry();
    fg.setAttribute('position', new T.BufferAttribute(pos, 3));
    var fm = new T.PointsMaterial({ size: 0.1, color: new T.Color(color), transparent: true, opacity: 0.4, depthWrite: false, blending: T.AdditiveBlending });
    var mist = new T.Points(fg, fm);
    g.add(mist);
    dyn.motion.push(function (t, dt, mode) {
      var arr = fg.attributes.position.array;
      for (var k = 0; k < arr.length; k += 3) {
        arr[k + 1] -= dt * (mode === 'alarm' ? 0.05 : 0.3);
        if (arr[k + 1] < 0.7) arr[k + 1] = 2.5;
        arr[k] += Math.sin(t + k) * dt * 0.08;
      }
      fg.attributes.position.needsUpdate = true;
      fm.opacity = mode === 'alarm' ? 0.12 : 0.34 + Math.sin(t * 3) * 0.06;
    });
  }

  function ovenTunnel(mats, g, x0, x1, zHalf, dyn) {
    var m = new MB('metal'), p = new MB('plastic');
    var cx = (x0 + x1) / 2, w = x1 - x0, h = 2.7;
    [[x0, -zHalf], [x1, -zHalf], [x0, zHalf], [x1, zHalf]].forEach(function (q) {
      m.box(0.16, h, 0.16, '#8f98a4', q[0], h / 2, q[1]);
    });
    m.box(w, 0.16, 0.16, '#8f98a4', cx, h, -zHalf);
    m.box(w, 0.16, 0.16, '#8f98a4', cx, h, zHalf);
    m.box(w + 0.2, 0.14, zHalf * 2 + 0.2, '#8f98a4', cx, h + 0.1, 0);
    p.box(w, h - 0.6, 0.1, '#e9eef4', cx, (h - 0.6) / 2, zHalf);
    p.box(w, h - 0.6, 0.1, '#e9eef4', cx, (h - 0.6) / 2, -zHalf);
    addMesh(g, m, mats); addMesh(g, p, mats);
    var lamps = new MB('matte');
    for (var lx = x0 + 0.4; lx < x1 - 0.2; lx += 0.7) {
      lamps.box(0.4, 0.05, 0.16, '#ff7a3c', lx, h - 0.24, 1.2);
      lamps.box(0.4, 0.05, 0.16, '#ff7a3c', lx, h - 0.24, -1.2);
      lamps.box(0.4, 0.05, 0.16, '#ffb066', lx, h - 0.24, 0);
    }
    var lm = lamps.build(mats);
    if (lm) { lm.material = glowMat('#ff7a3c', 1.9); g.add(lm); }
    var pl = new T.PointLight(0xff8a3c, 1.1, 12, 2);
    pl.position.set(cx, 2.1, 0); g.add(pl);
  }

  function paintChapter(scene, mats, dyn, cfg) {
    var look = cfg.look || {};
    var H = cfg.th.hall;
    var g = new T.Group();
    scene.add(g);

    /* 전착(ED) 침지 탱크 */
    var x0 = -26, x1 = -18;
    var tm = new MB('metal'), tp = new MB('plastic');
    tm.box(x1 - x0 + 1.2, 0.5, 5.6, '#4a525e', (x0 + x1) / 2, 0.25, 0);
    tp.box(x1 - x0, 0.12, 5.0, '#2f6fb5', (x0 + x1) / 2, 0.46, 0);
    tp.box(x1 - x0 + 1.4, 0.16, 5.8, '#39414c', (x0 + x1) / 2, 0.55, 0);
    /* 액면 */
    var liq = new T.Mesh(new T.PlaneGeometry(x1 - x0 - 0.2, 4.8), new T.MeshStandardMaterial({ color: '#3f7fbf', metalness: 0.4, roughness: 0.15, transparent: true, opacity: 0.85 }));
    liq.rotation.x = -Math.PI / 2; liq.position.set((x0 + x1) / 2, 0.5, 0); g.add(liq);
    /* 상부 반송 호이스트 */
    for (var hx = x0; hx <= x1; hx += 2.6) {
      tm.box(0.16, 3.4, 0.16, '#5c6673', hx, 1.7, -2.9);
      tm.box(0.16, 3.4, 0.16, '#5c6673', hx, 1.7, 2.9);
    }
    tm.box(x1 - x0 + 0.4, 0.18, 0.18, '#5c6673', (x0 + x1) / 2, 3.4, -2.9);
    tm.box(x1 - x0 + 0.4, 0.18, 0.18, '#5c6673', (x0 + x1) / 2, 3.4, 2.9);
    addMesh(g, tm, mats); addMesh(g, tp, mats);

    /* 부스 3개 — 프라이머 · 베이스 · 클리어 */
    paintBooth(mats, g, -15.5, -9.5, 2.5, '#bfe3ff', dyn, 'PRIMER');
    paintBooth(mats, g, -8.5, -3.0, 2.5, '#8fd6ff', dyn, 'BASE');
    paintBooth(mats, g, -1.8, 2.6, 2.5, '#d9f0ff', dyn, 'CLEAR');
    ovenTunnel(mats, g, 3.6, 7.4, 2.2, dyn);
    /* 최종 검사 라이트 터널 */
    var im = new MB('metal');
    [[8.2, -1.6], [8.2, 1.6], [10.4, -1.6], [10.4, 1.6]].forEach(function (q) {
      im.box(0.12, 3.0, 0.12, '#cfd8e4', q[0], 1.5, q[1]);
    });
    im.box(2.4, 0.14, 3.6, '#cfd8e4', 9.3, 3.0, 0);
    addMesh(g, im, mats);
    var arch = new MB('matte');
    arch.box(0.1, 2.4, 3.2, '#dff3ff', 8.2, 1.3, 0);
    arch.box(0.1, 2.4, 3.2, '#dff3ff', 10.4, 1.3, 0);
    arch.box(2.4, 0.1, 3.2, '#dff3ff', 9.3, 2.5, 0);
    var am = arch.build(mats);
    if (am) { am.material = glowMat('#dff3ff', 1.5); g.add(am); }

    /* 존 배너 */
    biwBanner(scene, mats, -22, 'E-COAT', 'DIP', '#2f6fb5');
    biwBanner(scene, mats, -12.5, 'PRIMER', 'SEALER', '#3d6ea8');
    biwBanner(scene, mats, -5.5, 'BASE COAT', 'CLEAR COAT', '#0ea5e9');
    biwBanner(scene, mats, 5.5, 'OVEN', 'INSPECTION', '#e07a2c');

    /* 로봇 — 부스별 스프레이 벨 */
    var specs = [];
    [[-14.6, -8.4, 6, 'spray'], [-7.6, -3.6, 5, 'spray'], [-1.0, 2.0, 4, 'spray']].forEach(function (b) {
      [-1, 1].forEach(function (sd) {
        for (var i = 0; i < b[2]; i++) {
          var x = b[0] + (b[1] - b[0]) * i / (b[2] - 1);
          specs.push({
            x: x, z: sd * 2.05, ry: sd > 0 ? Math.PI : 0, tool: b[3], group: 'SP',
            scale: 0.88 + (i % 3) * 0.02, reach: 1.25, workY: 1.25, kind: 'spray', rate: 0.09 + i * 0.006
          });
        }
      });
    });
    /* 도어·후드 오프너 */
    [[-10.5, 1], [-5.6, -1]].forEach(function (q, i) {
      specs.push({ x: q[0], z: q[1] * 1.3, ry: q[1] > 0 ? Math.PI : 0, tool: 'clamp', group: 'OP', scale: 0.86, reach: 0.9, workY: 1.1, kind: 'clamp', rate: 0.12 });
    });
    /* 검사 게이지 */
    [1, -1].forEach(function (sd) {
      specs.push({ x: 9.3, z: sd * 1.4, ry: sd > 0 ? Math.PI : 0, tool: 'clamp', group: 'IN', scale: 0.85, reach: 0.9, workY: 1.1, kind: 'clamp', rate: 0.14 });
    });
    var fleet = makeFleet(mats, specs, look);
    dyn.fleets.push(fleet);
    scene.add(fleet.group);
    dyn.fleet = fleet;

    var crowd = makeCrowd(mats, paintPeople());
    dyn.crowds.push(crowd);
    scene.add(crowd.group);

    /* 차체 — 무도장 BIW 가 하도·본도장·클리어를 지나며 유광 컬러가 된다 */
    var thr = { dash: -999, sides: -999, roof: -999, glass: 999, wheel: 999, light: 999 };
    var N = 6, start = H.x0 + 2, span = H.x1 - H.x0 - 4;
    var cars = [];
    for (var i = 0; i < N; i++) {
      var car = makeCar(mats, CAR_COLORS[(i + 2) % CAR_COLORS.length], thr);
      var cx0 = start + i * (span / N);
      car.group.position.set(cx0, 0.78, 0);
      scene.add(car.group);
      cars.push({ o: car, x: cx0 });
    }
    return {
      cars: cars,
      update: function (t, dt, mode) {
        var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? CAR_SPEED * 0.2 : CAR_SPEED * 0.75);
        for (var k = 0; k < cars.length; k++) {
          var c = cars[k];
          c.x += sp * dt;
          if (c.x > start + span) c.x -= span;
          var x = c.x;
          var dip = (x > x0 - 1 && x < x1 + 1) ? Math.max(0, 1 - Math.abs((x - (x0 + x1) / 2) / 2.4)) : 0;
          c.o.group.position.set(x, 0.78 - dip * 0.5, 0);
          var paintT = clamp((x - (-14)) / 15, 0, 1);
          c.o.update(x, paintT, 1);
          /* 검사대 앞에서 헤드램프가 잠깐 켜진다 */
        }
      }
    };
  }

  function paintPeople() {
    var out = [];
    [[-24, 2.6, 1.4, 'paint', 'inspect'], [-21, -2.6, -1.4, 'paint', 'inspect'],
     [-15.5, 3.1, 1.3, 'paint', 'work'], [-9.5, -3.1, -1.4, 'paint', 'work'],
     [-6.0, 3.1, 1.4, 'paint', 'inspect'], [-1.5, -3.1, -1.3, 'paint', 'work'],
     [4.5, 3.0, 1.5, 'paint', 'inspect'], [8.0, -2.4, -1.4, 'lead', 'inspect'],
     [9.8, 2.3, 1.2, 'paint', 'inspect'], [12.0, -2.0, -1.2, 'paint', 'work']
    ].forEach(function (p, i) {
      out.push({ x: p[0], z: p[1], ry: p[2], role: p[3], state: p[4], scale: 1, t0: i * 0.4 });
    });
    [[-20, 3.4, -2, 3.4], [-10, -3.4, 6, -3.4], [-2, 3.4, 9, -3.4]].forEach(function (p, i) {
      out.push({ x: p[0], z: p[1], ry: 0, role: 'eng', speed: 0.34, t0: i * 1.4, path: [[p[0], p[1]], [p[2], p[3]]] });
    });
    [[-22.5, 3.9, 1.5], [-11.5, -3.9, -1.5], [-4.0, 3.9, 1.5], [5.0, -3.9, -1.5]].forEach(function (p, i) {
      out.push({ x: p[0], z: p[1], ry: p[2], role: 'eng', state: 'inspect', scale: 1, t0: i * 0.6 });
    });
    out.push({ x: -6.8, z: 2.7, ry: -1.4, role: 'eng', state: 'fix', scale: 1, t0: 1.2 });
    return out;
  }

  /* ==================== 의장 공장 — 챕터 3 ==================== */
  function asmChapter(scene, mats, dyn, cfg) {
    var look = cfg.look || {};
    var H = cfg.th.hall;
    var g = new T.Group();
    scene.add(g);

    /* 트림 라인 — 차체가 컨베이어를 따라가며 내장·글라스·휠이 붙는다 */
    var m = new MB('metal');
    var x0 = H.x0 + 2, x1 = H.x1 - 2, L = x1 - x0, cx = (x0 + x1) / 2;
    m.box(L, 0.16, 1.9, '#333a44', cx, 0.58, 0);
    for (var x = x0; x <= x1; x += 2.4) {
      m.box(0.12, 0.55, 0.12, '#6d7683', x, 0.28, 0.8);
      m.box(0.12, 0.55, 0.12, '#6d7683', x, 0.28, -0.8);
    }
    for (var r = x0; r <= x1; r += 0.6) m.box(0.06, 0.04, 1.8, '#4a525e', r, 0.665, 0);
    addMesh(g, m, mats);

    /* 부품 랙 — 좌우로 늘어선 자재 */
    var rk = new MB('metal'), rkp = new MB('plastic');
    for (var rx = x0 + 4; rx < x1 - 4; rx += 7) {
      [-1, 1].forEach(function (sd) {
        var z = sd * 4.4;
        rk.box(2.0, 0.08, 1.0, '#7d8795', rx, 0.06, z);
        for (var s2 = 0; s2 < 3; s2++) rk.box(2.0, 0.05, 1.0, '#98a1ad', rx, 0.55 + s2 * 0.55, z);
        for (var c = 0; c < 4; c++) rk.box(0.07, 1.7, 0.07, '#69727f', rx - 0.95 + (c % 2) * 1.9, 0.86, z - 0.45 + Math.floor(c / 2) * 0.9);
        for (var b = 0; b < 4; b++) {
          rkp.box(0.42, 0.24, 0.4, ['#1b2735', '#39414c', '#8f98a4', '#c9302c'][b % 4], rx - 0.5 + (b % 2) * 0.9, 0.68 + Math.floor(b / 2) * 0.55, z);
        }
      });
    }
    addMesh(g, rk, mats);
    addMesh(g, rkp, mats);

    /* 글라스 셀 · 휠 셀 · 검사 게이트 */
    var cell = new MB('metal'), cellp = new MB('plastic');
    [[-9.5, -4.5], [-3.0, 1.5]].forEach(function (q) {
      cell.box(0.14, 2.6, 0.14, '#cfd8e4', q[0], 1.3, 2.2);
      cell.box(0.14, 2.6, 0.14, '#cfd8e4', q[1], 1.3, 2.2);
      cell.box(0.14, 2.6, 0.14, '#cfd8e4', q[0], 1.3, -2.2);
      cell.box(0.14, 2.6, 0.14, '#cfd8e4', q[1], 1.3, -2.2);
      cell.box(q[1] - q[0], 0.14, 0.14, '#cfd8e4', (q[0] + q[1]) / 2, 2.6, 2.2);
      cell.box(q[1] - q[0], 0.14, 0.14, '#cfd8e4', (q[0] + q[1]) / 2, 2.6, -2.2);
    });
    cell.box(0.14, 2.8, 3.4, '#cfd8e4', 5.2, 1.4, 1.6);
    cell.box(0.14, 2.8, 3.4, '#cfd8e4', 5.2, 1.4, -1.6);
    cell.box(0.14, 0.14, 3.4, '#cfd8e4', 5.2, 2.8, 0);
    addMesh(g, cell, mats);
    /* 검사 라이트 터널 */
    var arch = new MB('matte');
    arch.box(0.1, 2.3, 3.0, '#e8f6ff', 6.2, 1.25, 0);
    arch.box(0.1, 2.3, 3.0, '#e8f6ff', 8.2, 1.25, 0);
    arch.box(2.2, 0.1, 3.0, '#e8f6ff', 7.2, 2.4, 0);
    var am = arch.build(mats);
    if (am) { am.material = glowMat('#e8f6ff', 1.6); g.add(am); }

    biwBanner(scene, mats, -22, 'TRIM', 'INTERIOR', '#1f9d55');
    biwBanner(scene, mats, -7, 'GLASS', 'FITTING', '#2f6fb5');
    biwBanner(scene, mats, 0.5, 'WHEEL', 'CHASSIS', '#8b5cf6');
    biwBanner(scene, mats, 7, 'FINAL', 'INSPECTION', '#e07a2c');

    /* 로봇 — 글라스 석션 4 · 휠 너트러너 4 · 범퍼 2 · 검사 2 */
    var specs = [];
    [[-8.4, -6.8], [-5.6, -4.6]].forEach(function (q) {
      [-1, 1].forEach(function (sd) {
        for (var i = 0; i < 2; i++) {
          specs.push({
            x: q[0] + i * 0.9, z: sd * 2.05, ry: sd > 0 ? Math.PI : 0, tool: 'glass', group: 'GL',
            scale: 0.9, reach: 1.2, workY: 1.35, kind: 'clamp', rate: 0.1 + i * 0.01
          });
        }
      });
    });
    [[-1.8, 0.2], [1.0, 1.2]].forEach(function (q) {
      [-1, 1].forEach(function (sd) {
        specs.push({
          x: q[0], z: sd * 1.55, ry: sd > 0 ? Math.PI : 0, tool: 'nut', group: 'WH',
          scale: 0.86, reach: 0.95, workY: 0.6, kind: 'clamp', rate: 0.16
        });
      });
    });
    [[3.2, 2.4], [3.2, -2.4]].forEach(function (q) {
      specs.push({ x: q[0], z: q[1], ry: q[1] > 0 ? Math.PI : 0, tool: 'clamp', group: 'BM', scale: 0.88, reach: 1.1, workY: 0.95, kind: 'clamp', rate: 0.13 });
    });
    [[6.2, 1.5], [6.2, -1.5]].forEach(function (q) {
      specs.push({ x: q[0], z: q[1], ry: q[1] > 0 ? Math.PI : 0, tool: 'clamp', group: 'IN', scale: 0.85, reach: 1.0, workY: 1.1, kind: 'clamp', rate: 0.15 });
    });
    var fleet = makeFleet(mats, specs, look);
    dyn.fleets.push(fleet);
    scene.add(fleet.group);
    dyn.fleet = fleet;

    var crowd = makeCrowd(mats, asmPeople());
    dyn.crowds.push(crowd);
    scene.add(crowd.group);

    /* 완성차 — 글라스 → 휠 → 등화 → 출고 */
    var thr = { dash: -999, sides: -999, roof: -999, glass: -5.2, wheel: -1.4, light: 2.6 };
    var N = 7, start = H.x0 + 1.2, span = H.x1 - H.x0 - 2.4;
    var cars = [];
    for (var i = 0; i < N; i++) {
      var car = makeCar(mats, CAR_COLORS[i % CAR_COLORS.length], thr);
      var cx0 = start + i * (span / N);
      car.group.position.set(cx0, 0.78, 0);
      scene.add(car.group);
      cars.push({ o: car, x: cx0 });
    }
    return {
      cars: cars,
      update: function (t, dt, mode) {
        var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? CAR_SPEED * 0.22 : CAR_SPEED * 0.8);
        for (var k = 0; k < cars.length; k++) {
          var c = cars[k];
          c.x += sp * dt;
          if (c.x > start + span) c.x -= span;
          c.o.group.position.x = c.x;
          c.o.update(c.x, 1, 2);
        }
      }
    };
  }

  function asmPeople() {
    var out = [];
    var spots = [
      [-24, 2.3, 1.4], [-21.5, -2.3, -1.4], [-19, 2.3, 1.4], [-16.5, -2.3, -1.4],
      [-14, 2.3, 1.4], [-11.5, -2.3, -1.4], [-9.6, 3.2, 1.2], [-6.4, -3.2, -1.2],
      [-3.2, 2.6, 1.3], [0.4, -2.6, -1.3], [3.4, 2.9, 1.2], [4.0, -2.9, -1.2],
      [7.4, 2.2, 1.4], [7.4, -2.2, -1.4]
    ];
    spots.forEach(function (p, i) {
      out.push({ x: p[0], z: p[1], ry: p[2], role: i === 10 ? 'lead' : 'op', state: i % 4 === 3 ? 'inspect' : 'work', scale: 1, t0: i * 0.3 });
    });
    [[-26, 1.6, -12, 1.6], [-18, -1.6, -4, -1.6], [-10, 1.6, 2, 1.6], [-2, -1.6, 6, -1.6]].forEach(function (p, i) {
      out.push({ x: p[0], z: p[1], ry: 0, role: 'op', speed: 0.42, t0: i * 1.1, path: [[p[0], p[1]], [p[2], p[3]]] });
    });
    [[-25, 4.6, 1.5], [-15, -4.6, -1.5], [-6, 4.6, 1.5], [3, -4.6, -1.5], [8, 3.2, 1.4]].forEach(function (p, i) {
      out.push({ x: p[0], z: p[1], ry: p[2], role: 'eng', state: 'inspect', scale: 1, t0: i * 0.7 });
    });
    [[-22, 3.2, -8, 3.2], [-13, -3.2, 0, -3.2], [-4, 3.2, 4, 3.2]].forEach(function (p, i) {
      out.push({ x: p[0], z: p[1], ry: 0, role: 'eng', speed: 0.36, t0: i * 1.3, path: [[p[0], p[1]], [p[2], p[3]]] });
    });
    out.push({ x: -0.6, z: 2.2, ry: -1.4, role: 'eng', state: 'fix', scale: 1, t0: 2.4 });
    return out;
  }

  /* ---------- 챕터 디스패치 · 알람 지점 ---------- */
  function carLine(scene, mats, dyn, chapter) {
    if (chapter === 'paint') return paintChapter(scene, mats, dyn, { th: dyn.th, look: dyn.look });
    if (chapter === 'asm') return asmChapter(scene, mats, dyn, { th: dyn.th, look: dyn.look });
    return bodyChapter(scene, mats, dyn, { th: dyn.th, look: dyn.look, built: dyn.built });
  }

  /* 알람이 뜨는 셀 — 챕터별 지점과 그 셀에 맞는 분야 */
  var CAR_CELLS = {
    body: [
      { id: 'raw', x: -64, z: 2.6, name: '판넬 투입', rooms: ['robot', 'factory'], ry: 0 },
      { id: 'under', x: -52, z: 2.4, name: '언더바디 셀', rooms: ['robot', 'welding'], ry: Math.PI },
      { id: 'buck', x: -38, z: -2.4, name: '메인벅 셀', rooms: ['robot', 'welding'], ry: 0 },
      { id: 'side', x: -33, z: 5.3, name: '사이드 서브 셀', rooms: ['welding', 'robot'], ry: Math.PI },
      { id: 'respot', x: -20, z: 2.4, name: '리스폿 셀', rooms: ['robot', 'maintenance'], ry: Math.PI },
      { id: 'door', x: -7, z: 7.3, name: '도어 셀', rooms: ['robot', 'factory'], ry: Math.PI },
      { id: 'gear', x: -44, z: -7.9, name: '제어반', rooms: ['electric', 'robot'], ry: 0 }
    ],
    paint: [
      { id: 'ed', x: -22, z: 2.8, name: '전착 탱크', rooms: ['factory', 'maintenance'], ry: Math.PI },
      { id: 'primer', x: -12.5, z: -2.2, name: '프라이머 부스', rooms: ['robot', 'factory'], ry: 0 },
      { id: 'base', x: -5.5, z: 2.2, name: '베이스 부스', rooms: ['robot', 'maintenance'], ry: Math.PI },
      { id: 'oven', x: 5.5, z: -2.4, name: '건조 오븐', rooms: ['maintenance', 'factory'], ry: 0 },
      { id: 'insp', x: 8.6, z: 1.6, name: '검사대', rooms: ['factory', 'quality'], ry: Math.PI }
    ],
    asm: [
      { id: 'trim', x: -20, z: 2.3, name: '트림 라인', rooms: ['factory', 'robot'], ry: Math.PI },
      { id: 'glass', x: -7, z: -2.1, name: '글라스 셀', rooms: ['robot', 'maintenance'], ry: 0 },
      { id: 'wheel', x: 0.4, z: 1.6, name: '휠 체결', rooms: ['robot', 'factory'], ry: Math.PI },
      { id: 'final', x: 7.2, z: -2.0, name: '최종 검사', rooms: ['quality', 'factory'], ry: 0 }
    ]
  };

  /* ==================== 차체 공장 설정 · 카메라 시점 ==================== */
  var CAR_VIEWS = {
    body: {
      full: { az: 0.90, polar: 0.74, dist: 62, t: [-27, 2.6, 0] },
      z1: { az: 0.72, polar: 0.90, dist: 19, t: [-54, 1.5, 0] },
      z2: { az: 0.70, polar: 0.90, dist: 19, t: [-40, 1.5, 0] },
      z3: { az: 0.68, polar: 0.90, dist: 21, t: [-25, 1.7, 0] },
      z4: { az: 0.66, polar: 0.90, dist: 19, t: [-9, 1.6, 0] },
      z5: { az: 0.64, polar: 0.90, dist: 18, t: [3, 1.6, 0] },
      paint: { az: 0.62, polar: 1.00, dist: 24, t: [-6, 2.0, 0] },
      asm: { az: 0.62, polar: 1.00, dist: 24, t: [2, 2.0, 0] }
    },
    paint: {
      full: { az: 0.60, polar: 0.92, dist: 46, t: [-8, 2.6, 0] },
      z1: { az: 0.66, polar: 1.00, dist: 18, t: [-22, 1.9, 0] },
      z2: { az: 0.66, polar: 1.00, dist: 17, t: [-12, 1.9, 0] },
      z3: { az: 0.62, polar: 1.00, dist: 18, t: [-1, 1.9, 0] },
      paint: { az: 0.62, polar: 1.00, dist: 18, t: [-1, 1.9, 0] },
      asm: { az: 0.62, polar: 1.00, dist: 18, t: [6, 1.9, 0] }
    },
    asm: {
      full: { az: 0.60, polar: 0.92, dist: 44, t: [-8, 2.4, 0] },
      z1: { az: 0.66, polar: 1.00, dist: 19, t: [-20, 1.8, 0] },
      z2: { az: 0.66, polar: 1.00, dist: 17, t: [-6, 1.8, 0] },
      z3: { az: 0.62, polar: 1.00, dist: 18, t: [4, 1.8, 0] },
      paint: { az: 0.62, polar: 1.00, dist: 20, t: [0, 1.8, 0] },
      asm: { az: 0.62, polar: 1.00, dist: 18, t: [4, 1.8, 0] }
    }
  };

  var CAR_CH = {
    body: {
      id: 'body', tag: 'BIW 01',
      hall: { x0: -70, x1: 8, z: 9.6 }, wallH: 6.4,
      fog: 0x0b1016, fogD: 0.0034,
      floorTint: '#dfe4ea', pit: '#151a21', deck: '#272e38', aisle: '#6b727c',
      wall: '#d7dbe1', wallBase: '#7d858f', wallTrim: '#c2c7ce', glassTint: '#dbeafe',
      pipes: ['#3d6ea8', '#8b939e', '#c9a227'],
      zones: [[-70, -46, '#e8b420'], [-46, -30, '#2563eb'], [-30, 8, '#1f9d55']],
      signColors: ['#e8b420', '#2f6fb5', '#1f9d55'],
      hemi: [0xdfeaff, 0x1d232b, 0.62], key: [0xfff6ea, 1.55], fill: [0xa9c8ff, 0.45],
      lamps: [[0xffcf9a, 0.55], [0xbfe3ff, 0.45]],
      views: CAR_VIEWS.body,
      props: { fence: false, office: false, racks: false, signs: false, conveyor: false, hazard: false }
    },
    paint: {
      id: 'paint', tag: 'PAINT 02',
      hall: { x0: -30, x1: 13, z: 7.4 }, wallH: 5.6,
      fog: 0xdde7f2, fogD: 0.0052,
      floorTint: '#e6ebf1', pit: '#c3ccd7', deck: '#dde5ee', aisle: '#cfd9e4',
      wall: '#eef3f9', wallBase: '#b7c2cf', wallTrim: '#d5dee8', glassTint: '#dceeff',
      pipes: ['#3d9b8f', '#8fb4dd', '#2f6fb5'],
      zones: [[-30, -17, '#2563eb'], [-17, 3, '#0ea5e9'], [3, 13, '#e07a2c']],
      signColors: ['#2f6fb5', '#0ea5e9', '#e07a2c'],
      hemi: [0xf2f8ff, 0xcfdae6, 0.95], key: [0xffffff, 1.5], fill: [0xcfe6ff, 0.55],
      lamps: [[0xffe6a8, 0.5], [0xbfe3ff, 0.6]],
      views: CAR_VIEWS.paint,
      props: { fence: false, office: false, racks: false, signs: false, conveyor: false, hazard: false }
    },
    asm: {
      id: 'asm', tag: 'ASSY 03',
      hall: { x0: -30, x1: 12, z: 7.0 }, wallH: 5.2,
      fog: 0x0c1218, fogD: 0.0050,
      floorTint: '#dfe6e2', pit: '#141d1a', deck: '#243029', aisle: '#6d7a74',
      wall: '#d6ded9', wallBase: '#79847e', wallTrim: '#bcc6c0', glassTint: '#d7f2e4',
      pipes: ['#2f8f6a', '#8b939e', '#c9a227'],
      zones: [[-30, -12, '#1f9d55'], [-12, 2, '#2f6fb5'], [2, 12, '#e07a2c']],
      signColors: ['#1f9d55', '#2f6fb5', '#e07a2c'],
      hemi: [0xe8fff4, 0x1b2521, 0.72], key: [0xfff6ea, 1.5], fill: [0xbfe8d4, 0.45],
      lamps: [[0xd9ffe9, 0.5], [0xbff5d8, 0.5]],
      views: CAR_VIEWS.asm,
      props: { fence: false, office: false, racks: false, signs: false, conveyor: false, hazard: false }
    }
  };

  function mergeCfg(base, over) {
    var out = {};
    for (var k in base) out[k] = base[k];
    for (var k2 in over) {
      if (k2 === 'props') {
        out.props = {};
        var bp = base.props || {};
        for (var p in bp) out.props[p] = bp[p];
        for (var p2 in over.props) out.props[p2] = over.props[p2];
      }
      else out[k2] = over[k2];
    }
    return out;
  }

  /* ---------- 자리(슬롯) — 챕터마다 놓이는 위치가 다르다 ---------- */
  var SLOT_CH = {
    body: {
      bodyR1: [-45, 0, 2.45], bodyR2: [-31, 0, -2.45], bodyR3: [-17, 0, 2.45],
      control: [-2.4, 0, -7.4], bench: [-5.2, 0.98, -7.5], wall: [-5.2, 2.0, -9.2]
    },
    paint: {
      paintR1: [-12.6, 0, 2.05], paintR2: [-4.4, 0, -2.05],
      control: [10.6, 0, 5.4], bench: [8.6, 0.98, 5.4], wall: [8.6, 2.0, 7.1]
    },
    asm: {
      asmR1: [-13.6, 0, 2.05], asmR2: [1.4, 0, -1.55],
      control: [9.4, 0, 4.6], bench: [7.4, 0.98, 4.7], wall: [7.4, 2.0, 6.6]
    }
  };
  function slotPos(def, chapter) {
    var p = SLOT_CH[chapter] && SLOT_CH[chapter][def.id];
    if (p) return { p: p, ry: def.ry || 0, wall: !!def.wall };
    return def;
  }
  function slotInChapter(def, chapter) {
    if (!chapter) return true;
    var map = SLOT_CH[chapter];
    if (!map) return true;
    if (map[def.id]) return true;
    return def.zone === 'line' || def.zone === 'office';
  }

  /* 운전석 코너 — 벤치·벽면 자리가 놓이는 작은 사무 공간 */
  function makeOpsCorner(mats, scene, x, z, ry) {
    var g = new T.Group();
    var m = new MB('metal'), p = new MB('plastic');
    m.box(2.2, 0.08, 0.8, '#c3c8d0', 0, 0.9, 0);
    m.box(2.2, 0.05, 0.1, '#8d96a2', 0, 0.86, 0.34);
    for (var i = 0; i < 4; i++) m.box(0.07, 0.9, 0.07, '#7d8795', -1.0 + (i % 2) * 2.0, 0.45, -0.32 + Math.floor(i / 2) * 0.6);
    m.box(2.1, 0.3, 0.45, '#98a1ad', 0, 0.68, 0.55);
    m.box(0.75, 1.7, 0.5, '#5b6675', -1.55, 0.87, 0.3);
    m.box(2.1, 0.06, 0.32, '#b9bec6', 0.2, 1.62, -0.28);
    m.cyl(0.22, 0.22, 0.07, 12, '#39414d', 0.4, 0.5, 0.5);
    m.cyl(0.04, 0.04, 0.5, 8, '#7d8795', 0.4, 0.25, 0.5);
    p.box(0.5, 0.34, 0.04, '#22272f', 0.5, 1.15, -0.2);
    addMesh(g, m, mats); addMesh(g, p, mats);
    g.position.set(x, 0, z); g.rotation.y = ry || 0;
    scene.add(g);
    return g;
  }


  var LINES = {
    car: {
      id: 'car', tag: 'LINE 01',
      fog: 0x0b1016, fogD: 0.0085,
      floorTint: '#e2e6ec', pit: '#151a21', deck: '#272e38', aisle: '#6b727c',
      wall: '#d7dbe1', wallBase: '#7d858f', wallTrim: '#c2c7ce', glassTint: '#dbeafe',
      pipes: ['#3d6ea8', '#8b939e', '#c9a227'],
      zones: [[-11.2, -3.5, '#e8b420'], [-3.3, 2.3, '#2563eb'], [2.5, 11.2, '#1f9d55']],
      signColors: ['#e8b420', '#2f6fb5', '#1f9d55'],
      hemi: [0xdfeaff, 0x1d232b, 0.6], key: [0xfff6ea, 1.6], fill: [0xa9c8ff, 0.45],
      lamps: [[0xffcf9a, 0.55], [0xbfe3ff, 0.45]],
      views: CAR_VIEWS.body,
      /* 자동차 라인은 차체 → 도장 → 의장 3개 챕터로 나뉜다(순서대로 해금) */
      chapters: { body: CAR_CH.body, paint: CAR_CH.paint, asm: CAR_CH.asm },
      build: carLine
    },
    fab: {
      id: 'fab', tag: 'FAB 02',
      fog: 0xdfe9f3, fogD: 0.0055,
      floorTint: '#eef4fa', pit: '#c3ccd7', deck: '#dde5ee', aisle: '#cfd9e4',
      wall: '#eef3f9', wallBase: '#b7c2cf', wallTrim: '#d5dee8', glassTint: '#dceeff',
      pipes: ['#3d9b8f', '#8fb4dd', '#2f6fb5'],
      zones: [[-11.2, -3.5, '#2563eb'], [-3.3, 2.3, '#e0a41e'], [2.5, 11.2, '#0ea5e9']],
      signColors: ['#2f6fb5', '#e0a41e', '#0ea5e9'],
      hemi: [0xf2f8ff, 0xcfdae6, 0.95], key: [0xffffff, 1.5], fill: [0xcfe6ff, 0.55],
      lamps: [[0xffe6a8, 0.5], [0xbfe3ff, 0.6]],
      views: zoneViews(17.5, 15.0, 16.5),
      build: fabLine
    },
    ess: {
      id: 'ess', tag: 'ESS 03',
      fog: 0x0d1412, fogD: 0.008,
      floorTint: '#dfe6e2', pit: '#141d1a', deck: '#243029', aisle: '#6d7a74',
      wall: '#d6ded9', wallBase: '#79847e', wallTrim: '#bcc6c0', glassTint: '#d7f2e4',
      pipes: ['#2f8f6a', '#8b939e', '#c9a227'],
      zones: [[-11.2, -3.5, '#1f9d55'], [-3.3, 2.3, '#c9a227'], [2.5, 11.2, '#0d9488']],
      signColors: ['#1f9d55', '#c9a227', '#0d9488'],
      hemi: [0xe8fff4, 0x1b2521, 0.72], key: [0xfff6ea, 1.5], fill: [0xbfe8d4, 0.45],
      lamps: [[0xd9ffe9, 0.5], [0xbff5d8, 0.5]],
      views: zoneViews(17.0, 14.5, 16.0),
      build: essLine
    },
    power: {
      id: 'power', tag: 'PWR 04',
      fog: 0x0a0f14, fogD: 0.0078,
      floorTint: '#ccd2d9', pit: '#141a20', deck: '#222a33', aisle: '#5f6873',
      wall: '#c3cad2', wallBase: '#6f7983', wallTrim: '#a9b3bd', glassTint: '#cfe4ff',
      pipes: ['#a5604a', '#8b939e', '#c9a227'],
      zones: [[-11.2, -3.5, '#c9a227'], [-3.3, 2.3, '#2dd4bf'], [2.5, 11.2, '#e07a2c']],
      signColors: ['#c9a227', '#2dd4bf', '#e07a2c'],
      hemi: [0xe6f0ff, 0x1a2027, 0.64], key: [0xfff2df, 1.55], fill: [0xa9c8ff, 0.5],
      lamps: [[0xffd9a8, 0.5], [0xbfe3ff, 0.55]],
      views: zoneViews(16.5, 15.0, 15.5),
      build: powerLine
    }
  };

  /* ---------- 알람 비콘 ---------- */
  function alertTexture() {
    if (TEX.alert) return TEX.alert;
    var c = cv(128, 128), x = c.getContext('2d');
    x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2);
    x.fillStyle = 'rgba(224,56,44,.92)'; x.fill();
    x.lineWidth = 5; x.strokeStyle = 'rgba(255,255,255,.95)'; x.stroke();
    x.fillStyle = '#fff'; x.font = '800 74px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('!', 64, 68);
    TEX.alert = tex(c);
    return TEX.alert;
  }
  function makeBeacon(mats, scene) {
    var g = new T.Group();
    var m = new MB('metal'), p = new MB('plastic');
    m.cyl(0.17, 0.2, 0.06, 12, '#3a414c', 0, 0.03, 0);
    m.cyl(0.05, 0.05, 1.5, 10, '#8f98a4', 0, 0.78, 0);
    p.cyl(0.14, 0.16, 0.1, 12, '#2b313a', 0, 1.55, 0);
    addMesh(g, m, mats); addMesh(g, p, mats);
    var domeMat = new T.MeshStandardMaterial({ color: '#e0382c', emissive: new T.Color('#ff4433'), emissiveIntensity: 2.2, roughness: 0.35, transparent: true, opacity: 0.92 });
    var dome = new T.Mesh(new T.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.y = 1.6; g.add(dome);
    var ring = new T.Mesh(new T.RingGeometry(0.55, 0.72, 32), new T.MeshBasicMaterial({ color: 0xff4433, transparent: true, opacity: 0.7, side: T.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring);
    var glow = new T.Sprite(new T.SpriteMaterial({ map: nozzleTexture(), color: 0xff5a48, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    glow.scale.setScalar(2.6); glow.position.y = 1.7; g.add(glow);
    var beam = new T.Mesh(new T.CylinderGeometry(0.06, 0.5, 2.6, 12, 1, true), new T.MeshBasicMaterial({ color: 0xff4433, transparent: true, opacity: 0.14, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }));
    beam.position.y = 1.5; g.add(beam);
    var badge = new T.Sprite(new T.SpriteMaterial({ map: alertTexture(), transparent: true, depthWrite: false }));
    badge.scale.setScalar(0.9); badge.position.y = 2.5; g.add(badge);
    var light = new T.PointLight(0xff4433, 0, 12, 2);
    light.position.y = 2.0; g.add(light);
    g.visible = false;
    scene.add(g);
    return { group: g, dome: domeMat, ring: ring, glow: glow, badge: badge, light: light, cell: null };
  }

  /* ---------- 공장 한 장면 ---------- */
  function makeFactory(mats, gear, lineKey, chapter, look, built) {
    var line = LINES[lineKey] || LINES.car;
    if (line.chapters && !chapter) chapter = 'body';
    var sub = (line.chapters && line.chapters[chapter]) || null;
    var th = sub ? mergeCfg(line, sub) : line;
    var scene = new T.Scene();
    scene.fog = new T.FogExp2(th.fog, th.fogD);
    scene.environment = mats.metal.envMap;

    var hemi = new T.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]); scene.add(hemi);
    var d1 = new T.DirectionalLight(th.key[0], th.key[1]); d1.position.set(16, 26, 16); scene.add(d1);
    var d2 = new T.DirectionalLight(th.fill[0], th.fill[1]); d2.position.set(-20, 14, -16); scene.add(d2);
    var H0 = th.hall || { x0: -14.3, x1: 14.3, z: 5.3 };
    var p1 = new T.PointLight(th.lamps[0][0], th.lamps[0][1], 30, 2); p1.position.set(H0.x0 + 8, 2.6, -H0.z + 1.4); scene.add(p1);
    var p2 = new T.PointLight(th.lamps[1][0], th.lamps[1][1], 34, 2); p2.position.set((H0.x0 + H0.x1) / 2, 3.4, 0); scene.add(p2);
    var alarmLight = new T.PointLight(0xff4433, 0, 40, 2); alarmLight.position.set(-2.0, 3.4, 1.0); scene.add(alarmLight);

    var props = th.props || { fence: true, office: true, racks: true, signs: true, conveyor: true };
    scene.add(makeGround(mats, th));
    scene.add(makeWalls(mats, th));
    if (props.conveyor !== false && !sub) scene.add(makeConveyor(mats));
    if (props.fence !== false && !sub) scene.add(makeFence(mats));
    if (props.office !== false && !sub) scene.add(makeOffice(mats));
    if (props.racks !== false && !sub) scene.add(makeRacks(mats));
    if (props.signs !== false && !sub) scene.add(makeSigns(mats, th));
    var lineTowers = makeLineTowers(mats);
    scene.add(lineTowers.group);

    var dyn = {
      robots: [], screens: [], towers: [], curtains: [], items: {}, markers: {}, motion: [],
      fleets: [], crowds: [], th: th, look: look || {}, chapter: chapter || '',
      built: clamp(built || 1, 1, 5)
    };
    lineTowers.towers.forEach(function (tw) { dyn.towers.push(tw); });
    dyn.sparks = makeSparks(scene, 1500);
    var pickRoots = [];
    var world = line.build(scene, mats, dyn, chapter);

    /* 운전 코너 — 벤치·벽면 자리가 놓이는 곳 */
    if (sub) {
      var benchPos = slotPos(SLOT_DEF.bench, chapter).p;
      makeOpsCorner(mats, scene, benchPos[0] + 1.7, benchPos[2] + 0.9, Math.PI);
    }

    function markPickable(g, data) {
      g.traverse(function (o) {
        if (!o.isMesh && !o.isSprite) return;
        for (var k in data) o.userData[k] = data[k];
      });
    }

    function makeMarker(slotId) {
      var def = SLOT_DEF[slotId];
      if (!def) return null;
      if (!slotInChapter(def, chapter)) return null;
      var sd = slotPos(def, chapter);
      var g = new T.Group();
      var p = sd.p;
      if (!sd.wall) {
        var ring = new T.Mesh(new T.RingGeometry(0.38, 0.52, 28), new T.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.75, side: T.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(p[0], p[1] + 0.03, p[2]);
        g.add(ring);
      }
      var sp = new T.Sprite(new T.SpriteMaterial({ map: plusTexture(), transparent: true, depthWrite: false, depthTest: false }));
      sp.scale.setScalar(0.62);
      sp.position.set(p[0], p[1] + (sd.wall ? 0 : 0.82), p[2] + (sd.wall ? 0.06 : 0));
      g.add(sp);
      g.userData.pulse = 0;
      g.userData.anchor = new T.Vector3(p[0], p[1] + (sd.wall ? 0 : 0.55), p[2]);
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
      if (!def || !slotInChapter(def, chapter)) return;
      var sd = slotPos(def, chapter);
      /* 챕터가 있는 라인은 자리 위치를 그대로 쓴다(옛 고정 좌표는 쓰지 않는다) */
      var a = sub ? { p: sd.p, ry: sd.ry || 0 } : (ITEM_ANCHOR[id] || { p: sd.p, ry: sd.ry || 0 });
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
        if (dyn.items[slot]) dropMarker(slot);
        else if (!dyn.markers[slot]) makeMarker(slot);
      });
      dyn.robots = dyn.robots.filter(function (r) { return r.group.parent; });
    }

    /* ---------- 알람 비콘 · 보전 출동 ---------- */
    var beacon = null;
    var troubleOn = false;
    function liveCells() {
      var list = CAR_CELLS[chapter] || [];
      if (!line.chapters || chapter !== 'body') return list;
      var lim = BIW_LINES[clamp(built, 1, 5) - 1].x1;
      return list.filter(function (c) { return c.x <= lim + 1; });
    }
    function raiseTrouble(cell) {
      var list = liveCells();
      var c = cell && typeof cell === 'object' ? cell : null;
      if (!c) {
        for (var i = 0; i < list.length; i++) if (list[i].id === cell) c = list[i];
      }
      if (!c) c = list[0];
      if (!c) return null;
      if (!beacon) beacon = makeBeacon(mats, scene);
      beacon.cell = c;
      beacon.group.position.set(c.x, 0, c.z);
      beacon.group.visible = true;
      beacon.light.intensity = 1.8;
      troubleOn = true;
      dyn.fleets.forEach(function (f) { f.setTrouble(c.x, c.z, 4.8); });
      var ex = c.x + 0.8, ez = c.z + (c.z >= 0 ? -1.5 : 1.5);
      dyn.crowds.forEach(function (cr) { cr.dispatch(ex, ez, c.z >= 0 ? Math.PI : 0); });
      return c;
    }
    function clearTrouble() {
      troubleOn = false;
      if (beacon) { beacon.group.visible = false; beacon.light.intensity = 0; }
      dyn.fleets.forEach(function (f) { f.clearTrouble(); });
      dyn.crowds.forEach(function (cr) { cr.release(); });
    }

    function update(t, dt, mode) {
      if (world && world.update) world.update(t, dt, mode);
      for (var mo = 0; mo < dyn.motion.length; mo++) dyn.motion[mo](t, dt, mode);
      for (var r = 0; r < dyn.robots.length; r++) dyn.robots[r].update(t, dt, mode);
      for (var f = 0; f < dyn.fleets.length; f++) dyn.fleets[f].update(t, dt, mode, dyn.sparks);
      for (var c2 = 0; c2 < dyn.crowds.length; c2++) dyn.crowds[c2].update(t, dt, mode);
      dyn.sparks.update(dt);

      /* 경광등 */
      for (var w = 0; w < dyn.towers.length; w++) {
        var tw = dyn.towers[w];
        var base = mode === 'alarm' ? 0 : (mode === 'teach' ? 1 : 2);
        var blink = mode === 'alarm' ? (0.5 + 0.5 * Math.sin(t * 7))
          : (mode === 'teach' ? (0.55 + 0.45 * Math.sin(t * 3.2)) : 1);
        tw.lamps.forEach(function (lamp, idx) {
          lamp.material.emissiveIntensity = idx === base ? 2.0 * blink + 0.1 : 0.04;
        });
        tw.glow.material.color.set(mode === 'alarm' ? '#ff5a48' : (mode === 'teach' ? '#ffc24d' : '#5ef2a0'));
        tw.glow.material.opacity = (mode === 'alarm' ? 0.35 + 0.55 * blink : 0.28);
      }
      for (var ci = 0; ci < dyn.curtains.length; ci++) {
        var beams = dyn.curtains[ci];
        var col = (mode === 'alarm' || troubleOn) ? '#ff5a48' : (mode === 'teach' ? '#ffc24d' : '#43e08a');
        for (var b = 0; b < beams.length; b++) {
          beams[b].material.color.set(col);
          beams[b].material.opacity = (mode === 'alarm' || troubleOn) ? (Math.sin(t * 10 + b) > 0 ? 0.85 : 0.2) : 0.5;
        }
      }
      alarmLight.intensity = mode === 'alarm' ? 1.7 : 0;

      /* 알람 비콘 애니메이션 */
      if (beacon && beacon.group.visible) {
        var pulse = 0.5 + 0.5 * Math.sin(t * 8);
        beacon.light.intensity = 1.2 + pulse * 1.8;
        beacon.dome.emissiveIntensity = 1.4 + pulse * 2.2;
        beacon.ring.material.opacity = 0.35 + pulse * 0.5;
        beacon.ring.scale.setScalar(1 + pulse * 0.12);
        beacon.glow.material.opacity = 0.35 + pulse * 0.45;
        beacon.badge.position.y = 2.5 + Math.sin(t * 3) * 0.08;
      }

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

    function setEnvLook(env) {
      var night = env === 'night';
      hemi.intensity = night ? 0.2 : th.hemi[2];
      hemi.color.set(night ? 0x2a3a55 : th.hemi[0]);
      d1.intensity = night ? 0.35 : th.key[1];
      d2.intensity = night ? 0.22 : th.fill[1];
      d1.color.set(night ? 0x9fc2ff : th.key[0]);
      p1.intensity = night ? 0.9 : th.lamps[0][1];
      p2.intensity = night ? th.lamps[1][1] * 1.4 : th.lamps[1][1];
      scene.fog.color.set(night ? 0x05080d : th.fog);
      scene.fog.density = night ? th.fogD * 1.25 : th.fogD;
      rendererTone(night ? 0.78 : 1.02);
    }
    var rendererTone = function () { };

    return {
      scene: scene, dyn: dyn, pickRoots: pickRoots, setGear: setGear, update: update,
      line: line.id, chapter: chapter, world: world, th: th,
      raiseTrouble: raiseTrouble, clearTrouble: clearTrouble, beacon: function () { return beacon; },
      setTone: function (fn) { rendererTone = fn; },
      setEnvLook: setEnvLook,
      cells: liveCells,
      setRobotColor: function (hex) { dyn.fleets.forEach(function (f) { f.setColor(hex); }); },
      setActiveFrac: function (f) { dyn.fleets.forEach(function (fl) { fl.setActiveFrac(f); }); },
      stats: function () {
        var robots = 0, active = 0, workers = 0;
        dyn.fleets.forEach(function (f) { robots += f.count; active += f.activeCount(); });
        dyn.crowds.forEach(function (c) { workers += c.count; });
        return { robots: robots, active: active, workers: workers, cells: liveCells().length };
      }
    };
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
  function getMats(renderer, tag) {
    tag = tag || 'LINE 01';
    for (var i = 0; i < MATS_CACHE.length; i++) {
      if (MATS_CACHE[i].r === renderer && MATS_CACHE[i].tag === tag) return MATS_CACHE[i].m;
    }
    var m = makeMaterials(getEnv(renderer), tag);
    MATS_CACHE.push({ r: renderer, tag: tag, m: m });
    return m;
  }

  /* ======================= 컨트롤러 ======================= */
  var VIEW_ALIAS = { body: 'z1', paint: 'z2', asm: 'z3', full: 'full' };

  function viewsOf(lineId, chapter) {
    var L = LINES[lineId];
    if (L && L.chapters && L.chapters[chapter]) return L.chapters[chapter].views;
    return L ? L.views : {};
  }
  function normLook(l) {
    l = l || {};
    var hex = /^#[0-9a-fA-F]{6}$/;
    return {
      robot: hex.test(l.robot || '') ? l.robot : '#ef6c1a',
      env: l.env === 'night' ? 'night' : 'day',
      activeFrac: (typeof l.activeFrac === 'number' && l.activeFrac > 0.2 && l.activeFrac <= 1) ? l.activeFrac : 1
    };
  }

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

    var lineId = LINES[cfg.line] ? cfg.line : 'car';
    var chapter = '';
    if (LINES[lineId].chapters) chapter = LINES[lineId].chapters[cfg.chapter] ? cfg.chapter : 'body';
    var look = normLook(cfg.look);
    var built = clamp(cfg.built || 1, 1, 5);
    var mats = getMats(renderer, LINES[lineId].tag);
    var factory = makeFactory(mats, {}, lineId, chapter, look, built);
    factory.setEnvLook(look.env);
    factory.setActiveFrac(look.activeFrac);
    var scene = factory.scene;
    var camera = new T.PerspectiveCamera(38, 1, 0.4, 260);
    var raycaster = new T.Raycaster();
    var ndc = new T.Vector2();

    var mode = cfg.mode || 'auto';
    var v0 = viewsOf(lineId, chapter).full;
    var cam = { az: v0.az, polar: v0.polar, dist: v0.dist, target: new T.Vector3().fromArray(v0.t) };
    var want = { az: cam.az, polar: cam.polar, dist: cam.dist, target: cam.target.clone() };

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var raf = 0, last = 0, running = false, t0 = 0;
    var frameAcc = 0, frameN = 0, fps = 60;

    function resize() {
      var w = canvas.clientWidth || canvas.parentNode && canvas.parentNode.clientWidth || 360;
      var h = canvas.clientHeight || canvas.parentNode && canvas.parentNode.clientHeight || 400;
      if (!w || !h) return;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = w / h > 1.02 ? 50 : 52;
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

    function disposeScene(f) {
      var keep = [];
      for (var mk in mats) keep.push(mats[mk]);
      f.scene.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.isInstancedMesh && o.dispose) o.dispose();
        if (o.material && keep.indexOf(o.material) < 0 && !o.material.__shared) o.material.dispose();
      });
    }

    function gearNow() {
      var g = {};
      for (var s in factory.dyn.items) g[s] = factory.dyn.items[s].id;
      return g;
    }

    /* 라인 전환 — 장면만 갈아 끼운다(렌더러·환경맵·카메라는 그대로) */
    function setLine(id) {
      id = LINES[id] ? id : 'car';
      if (id === lineId) return lineId;
      var g = gearNow();
      disposeScene(factory);
      lineId = id;
      chapter = LINES[lineId].chapters ? 'body' : '';
      built = LINES[lineId].chapters ? Math.max(1, built) : 1;
      mats = getMats(renderer, LINES[lineId].tag);
      factory = makeFactory(mats, {}, lineId, chapter, look, built);
      factory.setEnvLook(look.env);
      factory.setActiveFrac(look.activeFrac);
      scene = factory.scene;
      factory.setGear(g);
      setMode(mode);
      api.view('full');
      return lineId;
    }
    function setChapter(id) {
      var L = LINES[lineId];
      if (!L.chapters) return chapter;
      id = L.chapters[id] ? id : 'body';
      if (id === chapter) return chapter;
      var g = gearNow();
      disposeScene(factory);
      chapter = id;
      factory = makeFactory(mats, {}, lineId, chapter, look, built);
      factory.setEnvLook(look.env);
      factory.setActiveFrac(look.activeFrac);
      scene = factory.scene;
      factory.setGear(g);
      setMode(mode);
      if (troubleCell) factory.raiseTrouble(troubleCell);
      api.view('full');
      return chapter;
    }
    var troubleCell = null;

    function loop(now) {
      raf = requestAnimationFrame(loop);
      var dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      t0 += dt;
      applyCamera(dt);
      factory.update(t0, dt, mode);
      renderer.render(factory.scene, camera);
      frameAcc += dt; frameN++;
      if (frameN >= 70) {
        var avg = frameAcc / frameN;
        fps = Math.round(1 / Math.max(0.001, avg));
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
          want.dist = clamp(want.dist * (pinch / d), 6, 110);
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
        want.polar = clamp(want.polar - dy * 0.0045, 0.3, 1.36);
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
      var p = localXY(e);
      ndc.x = (p.x / p.w) * 2 - 1;
      ndc.y = -(p.y / p.h) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      var roots = factory.pickRoots.slice();
      var bc = factory.beacon();
      if (bc && bc.group.visible) roots.push(bc.group);
      var hits = raycaster.intersectObjects(roots, true);
      for (var i = 0; i < hits.length; i++) {
        var o = hits[i].object;
        while (o) {
          if (o === (bc && bc.group)) { if (cfg.onTrouble) cfg.onTrouble(bc.cell && bc.cell.id); return; }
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
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove, { passive: false });
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', function (e) {
      want.dist = clamp(want.dist * (1 + (e.deltaY > 0 ? 0.08 : -0.08)), 6, 110);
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

    /* 전체 보기는 설치된 라인까지만 담는다 — 증설할수록 시야가 넓어진다 */
    function viewFor(key) {
      key = VIEW_ALIAS[key] || key;
      var vs = viewsOf(lineId, chapter);
      var v = vs[key] || vs.full;
      if (key === 'full' && LINES[lineId].chapters && chapter === 'body') {
        var last = BIW_LINES[clamp(built, 1, 5) - 1];
        var x0 = -70, x1 = last.x1 + 2;
        return { az: v.az, polar: v.polar, dist: Math.max(26, (x1 - x0) * 0.78), t: [(x0 + x1) / 2 + 2, 2.6, 0] };
      }
      return v;
    }

    var api = {
      setGear: function (g) { factory.setGear(g || {}); },
      setMode: setMode,
      setLine: setLine,
      setChapter: setChapter,
      chapter: function () { return chapter; },
      line: function () { return lineId; },
      setLook: function (l) {
        var n = normLook({ robot: (l && l.robot) || look.robot, env: (l && l.env) || look.env, activeFrac: look.activeFrac });
        var themeChanged = n.robot !== look.robot;
        look = n;
        if (themeChanged) factory.setRobotColor(look.robot);
        factory.setEnvLook(look.env);
      },
      setActiveFrac: function (f) {
        look.activeFrac = clamp(f, 0.2, 1);
        factory.setActiveFrac(look.activeFrac);
      },
      /* 차체 라인 증설 — 설치된 라인 수만큼만 장면을 다시 짓는다 */
      setBuilt: function (n) {
        n = clamp(n || 1, 1, 5);
        if (n === built) return built;
        var g0 = gearNow();
        disposeScene(factory);
        built = n;
        factory = makeFactory(mats, {}, lineId, chapter, look, built);
        factory.setEnvLook(look.env);
        factory.setActiveFrac(look.activeFrac);
        scene = factory.scene;
        factory.setGear(g0);
        setMode(mode);
        if (troubleCell) factory.raiseTrouble(troubleCell);
        api.view('full');
        return built;
      },
      built: function () { return built; },
      view: function (key) {
        key = VIEW_ALIAS[key] || key;
        var v = viewFor(key);
        want.az = v.az; want.polar = v.polar; want.dist = v.dist;
        want.target.fromArray(v.t);
      },
      reset: function () { api.view('full'); },
      cam: function (az, polar, dist, tx, ty, tz) {
        if (az != null) want.az = az;
        if (polar != null) want.polar = polar;
        if (dist != null) want.dist = dist;
        if (tx != null) want.target.set(tx, ty == null ? want.target.y : ty, tz == null ? want.target.z : tz);
        cam.az = want.az; cam.polar = want.polar; cam.dist = want.dist; cam.target.copy(want.target);
      },
      zoom: function (f) { want.dist = clamp(want.dist * f, 6, 110); },
      pop: function (slot) {
        var it = factory.dyn.items[slot];
        if (it) { it.g.userData.popT = 1; if (it.g.userData.robot) it.g.userData.robot.cycle(); }
      },
      /* 알람 셀 — 보전 출동 연출 */
      trouble: function (cellId) {
        var c = factory.raiseTrouble(cellId || null);
        troubleCell = c;
        return c;
      },
      clearTrouble: function () { troubleCell = null; factory.clearTrouble(); },
      cells: function () { return factory.cells ? factory.cells() : []; },
      stats: function () {
        var s = factory.stats();
        s.fps = fps; s.calls = renderer.info.render.calls; s.tris = renderer.info.render.triangles;
        s.chapter = chapter; s.line = lineId; s.look = { robot: look.robot, env: look.env };
        return s;
      },
      resize: function () { resize(); },
      resume: resume,
      pause: pause,
      isRunning: function () { return running; },
      frameStats: function () { return { dpr: dpr, fps: fps }; },
      info: function () { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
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
    factory.setTone(function (v) { renderer.toneMappingExposure = v; });
    setMode(mode);
    return api;
  }

  /* ======================= 정지 화면 (티어 카드) ======================= */
  var snapR = null, snapCache = {};
  function snapshot(gear, mode, lineKey, chapter, look, built) {
    if (!ok) return '';
    lineKey = LINES[lineKey] ? lineKey : 'car';
    var L = LINES[lineKey];
    chapter = (L.chapters && L.chapters[chapter]) ? chapter : (L.chapters ? 'body' : '');
    var lk = normLook(look);
    var key = lineKey + '|' + chapter + '|' + (built || 1) + '|' + JSON.stringify(gear || {}) + '|' + (mode || 'auto') + '|' + lk.robot + '|' + lk.env;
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
      var mats2 = getMats(snapR, LINES[lineKey].tag);
      var f = makeFactory(mats2, gear || {}, lineKey, chapter, lk, built || 1);
      f.setEnvLook(lk.env);
      f.setGear(gear || {});
      var cam = new T.PerspectiveCamera(40, 680 / 452, 0.4, 260);
      var v = viewsOf(lineKey, chapter).full;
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
    lines: LINES,
    slots: SLOT_DEF,
    robotItems: ROBOT_KIND
  };
})();
