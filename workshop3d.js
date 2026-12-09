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

  var VERSION = 'ws3d-6';
  try { window.__WS3V = 'v6.0-kit'; } catch (e) { }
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

  /* 부드러운 곡선 관 — 호스·주름관(모듈 공용) */
  function hoseGeo(pts, r, seg, rad) {
    var v = [];
    for (var i = 0; i < pts.length; i++) v.push(new T.Vector3(pts[i][0], pts[i][1], pts[i][2]));
    return new T.TubeGeometry(new T.CatmullRomCurve3(v), seg || 20, r, rad || 7, false);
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
    return this.add(new T.SphereGeometry(r, 10, 7), color, M(x, y, z, 0, 0, 0, sx, sy, sz));
  };
  MB.prototype.cone = function (r, h, seg, color, x, y, z, rx, ry, rz) {
    return this.add(new T.ConeGeometry(r, h, seg || 14), color, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.torus = function (r, tube, color, x, y, z, rx, ry, rz) {
    return this.add(new T.TorusGeometry(r, tube, 5, 10), color, M(x, y, z, rx, ry, rz));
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
  /* 차체 현장 바닥 — 진한 에폭시 녹색. 얼룩·타이어 자국·분진으로 지저분하게 */
  function epoxyTexture() {
    if (TEX.epoxy) return TEX.epoxy;
    var c = cv(256, 256), x = c.getContext('2d');
    x.fillStyle = '#2b4636'; x.fillRect(0, 0, 256, 256);
    var i, k;
    for (i = 0; i < 8; i++) {
      var gx = Math.random() * 256, gy = Math.random() * 256, gr = 40 + Math.random() * 90;
      var g = x.createRadialGradient(gx, gy, 0, gx, gy, gr);
      g.addColorStop(0, 'rgba(' + (Math.random() > .5 ? '74,112,86' : '30,54,42') + ',.30)');
      g.addColorStop(1, 'rgba(60,90,70,0)');
      x.fillStyle = g; x.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    for (i = 0; i < 2200; i++) {
      k = Math.random();
      x.fillStyle = 'rgba(' + (k > .55 ? '210,220,200' : '26,44,34') + ',' + (0.03 + Math.random() * 0.07).toFixed(3) + ')';
      x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
    /* 타이어 · 지게차 자국 */
    x.strokeStyle = 'rgba(24,38,30,.20)'; x.lineWidth = 7;
    for (i = 0; i < 3; i++) {
      x.beginPath(); x.moveTo(-10, 40 + i * 80); x.bezierCurveTo(80, 20 + i * 80, 170, 60 + i * 80, 266, 40 + i * 80); x.stroke();
    }
    /* 시공 이음줄 */
    x.strokeStyle = 'rgba(20,32,26,.45)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(0, 128); x.lineTo(256, 128); x.stroke();
    TEX.epoxy = tex(c, 10, 4);
    return TEX.epoxy;
  }
  /* 공정 구역 회색 강판 데크 — 체크무늬 판금(트레드 플레이트) */
  function plateTexture() {
    if (TEX.plate) return TEX.plate;
    var c = cv(256, 256), x = c.getContext('2d');
    x.fillStyle = '#565d66'; x.fillRect(0, 0, 256, 256);
    var s = 32, i, j;
    for (j = 0; j < 8; j++) {
      for (i = 0; i < 8; i++) {
        x.fillStyle = ((i + j) % 2) ? '#4c535c' : '#5d646d';
        x.fillRect(i * s + 1, j * s + 1, s - 2, s - 2);
        x.strokeStyle = 'rgba(28,33,39,.55)'; x.lineWidth = 1.5;
        x.strokeRect(i * s + 1, j * s + 1, s - 2, s - 2);
        x.fillStyle = 'rgba(255,255,255,.06)';
        x.fillRect(i * s + 6, j * s + 6, 8, 3);
        x.fillRect(i * s + 6, j * s + 6, 3, 8);
      }
    }
    for (i = 0; i < 500; i++) {
      x.fillStyle = 'rgba(' + (Math.random() > .5 ? '255,255,255' : '20,24,28') + ',' + (0.02 + Math.random() * 0.05).toFixed(3) + ')';
      x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    TEX.plate = tex(c, 3, 3);
    return TEX.plate;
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
    m.epoxy = new T.MeshStandardMaterial({ map: epoxyTexture(), color: '#ffffff', roughness: 0.62, metalness: 0.08, envMap: env, envMapIntensity: 0.34 });
    m.plate = new T.MeshStandardMaterial({ map: plateTexture(), color: '#ffffff', roughness: 0.52, metalness: 0.52, envMap: env, envMapIntensity: 0.55 });
    var dpt = plateTexture().clone();
    dpt.needsUpdate = true; dpt.wrapS = dpt.wrapT = T.RepeatWrapping; dpt.repeat.set(5, 4);
    m.deckPlate = new T.MeshStandardMaterial({ map: dpt, color: '#ffffff', roughness: 0.55, metalness: 0.5, envMap: env, envMapIntensity: 0.5 });
    m.acrylic = new T.MeshStandardMaterial({
      color: '#d6ecf5', transparent: true, opacity: 0.26, roughness: 0.08, metalness: 0.12,
      side: T.DoubleSide, envMap: env, envMapIntensity: 1.0, depthWrite: false
    });
    m.sky = new T.MeshBasicMaterial({ color: '#eef6ff', transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false });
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
    /* 바닥 안전 마킹 — 도로 차선·보행 통로·구획선 */
    function flat(col, rough, metal, emis) {
      return new T.MeshStandardMaterial({
        color: col, roughness: rough == null ? 0.72 : rough, metalness: metal == null ? 0.02 : metal,
        emissive: new T.Color(emis || '#000000'), emissiveIntensity: emis ? 0.35 : 0,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        envMap: env, envMapIntensity: 0.25
      });
    }
    m.markY = flat('#e8b420');
    m.markW = flat('#f2f5f9');
    m.markG = flat('#256b4c');
    m.markK = flat('#2a3038');
    m.markR = flat('#c8402f');
    m.deck = new T.MeshStandardMaterial({ color: '#3a424d', roughness: 0.62, metalness: 0.45, envMap: env, envMapIntensity: 0.5 });
    m.panel = new T.MeshStandardMaterial({ color: '#b6bec9', roughness: 0.34, metalness: 0.68, envMap: env, envMapIntensity: 0.95 });
    m.panelHot = new T.MeshStandardMaterial({ color: '#c9d2dc', roughness: 0.28, metalness: 0.72, envMap: env, envMapIntensity: 1.1, emissive: new T.Color('#40261a'), emissiveIntensity: 0.15 });
    m.meshFine = new T.MeshStandardMaterial({
      map: fenceTexture(), color: '#b9c2cd', transparent: true, alphaTest: 0.1,
      side: T.DoubleSide, metalness: 0.55, roughness: 0.52, envMap: env, envMapIntensity: 0.45
    });
    m.light = new T.MeshBasicMaterial({ color: '#f4f8ff' });
    m.lightWarm = new T.MeshBasicMaterial({ color: '#ffd9a0' });
    m.water = new T.MeshStandardMaterial({
      color: '#9fd6ff', transparent: true, opacity: 0.5, roughness: 0.12, metalness: 0.1,
      depthWrite: false, side: T.DoubleSide, envMap: env, envMapIntensity: 1.2
    });
    m.glassWall = new T.MeshStandardMaterial({
      color: '#cfe6ff', transparent: true, opacity: 0.13, roughness: 0.05, metalness: 0.3,
      depthWrite: false, side: T.DoubleSide, envMap: env, envMapIntensity: 1.2
    });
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
  function mixHex(a, b, t) {
    var c = new T.Color(a);
    c.lerp(new T.Color(b), t);
    return '#' + c.getHexString();
  }
  function geoOf(mb) { return mb.g.length ? mergeGeoms(mb.g) : null; }

  /* =====================================================================
     6축 산업용 로봇 (화낙/가와사키/현대로보틱스 계열) — 링크별 지오메트리
     ---------------------------------------------------------------------
     좌표 규칙: 베이스 원점 = 바닥, +Y 위, +Z 정면. 링크 지오메트리는 모두
     '그 관절의 회전 원점' 기준으로 굽는다. 셸 색은 도색 테마에 따라 다시 굽는다.
     구조: 앵커 플레이트 → 주물 페데스탈 → J1 터렛(카운터밸런스 실린더·서보
     엔드캡) → J2 하부 암(테이퍼 단면) → J3 엘보 하우징 → J3 상부 암 →
     J4/J5/J6 3축 손목 → 실제 툴링(C-건·CO2 토치·진공/클램프 그리퍼).
     ===================================================================== */
  var RK = { base: 0.34, shoulder: 0.56, elbow: 1.00, wrist: 0.70, flange: 0.16 };
  RK.reach = RK.elbow + RK.wrist + RK.flange;   /* 1.63m @ scale 1 */

  /* =====================================================================
     6축 산업용 로봇 — 화낙 R-2000iC 계열 실물 형상 (v6.0)
     ---------------------------------------------------------------------
     · 앵커 플레이트 → 주물 페데스탈(Lathe) → J1 터렛(원통 주물 드럼 ·
       감속기 플랜지 · 서보모터) → J2 하부 암(테이퍼 주물 단면을
       ExtrudeGeometry 로 굽고 모서리를 라운딩) → J3 엘보 → J4/J5/J6
       손목 → 실제 툴링.
     · 드레스팩은 CatmullRomCurve3 + TubeGeometry 로 링크마다 굽는다
       (링크가 따로 움직여도 끊기지 않게 관절별로 나눠 붙인다).
     · 재질은 두 벌로 나눈다 — 도장 셸(shell, 낮은 금속도·거친 면)과
       알루미늄/주철/크롬(metal, 높은 금속도) — 정점 색으로 색만 입힌다.
     ===================================================================== */
  function buildRobotKit(color) {
    var shell = mixHex(color, '#f3edde', 0.85);      /* 아이보리 도장 셸 */
    var shellHi = shade(shell, 1.07), shellLo = shade(shell, 0.86);
    var acc = mixHex(color, '#f3edde', 0.16);        /* 테마 색 밴드 */
    var accLo = shade(color, 0.76);
    var dark = '#20252c', iron = '#3d444e', steel = '#8b95a0', chrome = '#c8d0da',
      copper = '#b9772f', rubber = '#14171c';
    var hR = '#b8342c', hB = '#2f6fb5', hY = '#d9a81c';

    /* ---------- 지오메트리 도우미 ---------- */
    function lathe(pts, seg) {
      var v = [];
      for (var i = 0; i < pts.length; i++) v.push(new T.Vector2(pts[i][0], pts[i][1]));
      return new T.LatheGeometry(v, seg || 26);
    }
    /* 단면(z,y)을 X 방향으로 밀어낸 주물 암 — 모서리는 베벨로 둥글게 */
    function castArm(profile, thick, bevel) {
      var sh = new T.Shape();
      sh.moveTo(profile[0][0], profile[0][1]);
      for (var i = 1; i < profile.length; i++) {
        var p = profile[i];
        if (p.length > 2) sh.quadraticCurveTo(p[2], p[3], p[0], p[1]);
        else sh.lineTo(p[0], p[1]);
      }
      sh.closePath();
      var g = new T.ExtrudeGeometry(sh, {
        depth: thick, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
        bevelSegments: 3, curveSegments: 14, steps: 1
      });
      g.rotateY(-Math.PI / 2);
      g.translate(thick / 2, 0, 0);
      return g;
    }
    /* 주름관·호스 — 점들을 지나는 부드러운 곡선 관 */
    function tubeGeo(pts, r, seg, rad) {
      var v = [];
      for (var i = 0; i < pts.length; i++) v.push(new T.Vector3(pts[i][0], pts[i][1], pts[i][2]));
      return new T.TubeGeometry(new T.CatmullRomCurve3(v), seg || 22, r, rad || 7, false);
    }
    /* 볼트 구멍 자국(감속기 플랜지·서보 엔드캡) */
    function boltRing(mb, cx, cy, cz, rr, n, axis, col, br) {
      for (var i = 0; i < n; i++) {
        var a = i * Math.PI * 2 / n;
        var u = Math.cos(a) * rr, v = Math.sin(a) * rr;
        if (axis === 'x') mb.cyl(br, br, 0.02, 6, col, cx, cy + v, cz + u, 0, 0, Math.PI / 2);
        else if (axis === 'z') mb.cyl(br, br, 0.02, 6, col, cx + u, cy + v, cz, Math.PI / 2, 0, 0);
        else mb.cyl(br, br, 0.02, 6, col, cx + u, cy, cz + v);
      }
    }
    /* 두 링크에 걸친 드레스팩 다발 — 링크 로컬 좌표로 굽는다 */
    function dressPack(mb, mbH, a, b, bend) {
      var mid = [(a[0] + b[0]) / 2 + (bend ? bend[0] : 0), (a[1] + b[1]) / 2 + (bend ? bend[1] : 0), (a[2] + b[2]) / 2 + (bend ? bend[2] : 0)];
      var curve = new T.CatmullRomCurve3([new T.Vector3(a[0], a[1], a[2]), new T.Vector3(mid[0], mid[1], mid[2]), new T.Vector3(b[0], b[1], b[2])]);
      mb.add(new T.TubeGeometry(curve, 22, 0.052, 8, false), rubber);
      /* 주름관 마디 — 관을 감싸는 링(같은 곡선 위에 놓는다) */
      for (var t = 0.14; t < 0.92; t += 0.16) {
        var cp = curve.getPointAt(t);
        var tg = curve.getTangentAt(t);
        var q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), tg);
        var e = new T.Euler().setFromQuaternion(q);
        mb.add(new T.TorusGeometry(0.056, 0.011, 4, 9), '#272c34', M(cp.x, cp.y, cp.z, e.x, e.y, e.z));
      }
      if (!mbH) return;
      var off = [[0.075, 0.012, 0.02, hR, 0.017], [0.095, -0.006, 0.01, hB, 0.015], [0.058, 0.004, -0.03, hY, 0.012]];
      for (var i = 0; i < off.length; i++) {
        var o = off[i];
        mbH.add(tubeGeo([
          [a[0] + o[0], a[1], a[2] + o[2]], [mid[0] + o[0], mid[1] + o[1], mid[2] + o[2]],
          [b[0] + o[0], b[1], b[2] + o[2]]
        ], o[4], 18, 5), o[3]);
      }
    }

    /* ---------- ① 앵커 플레이트 · 주물 페데스탈 ---------- */
    var mb = new MB('metal'), sh1 = new MB('shell');
    mb.box(1.16, 0.05, 1.16, '#1c2128', 0, 0.025, 0);
    mb.box(1.04, 0.025, 1.04, '#39414c', 0, 0.062, 0);
    [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]].forEach(function (q) {
      mb.cyl(0.052, 0.052, 0.06, 8, steel, q[0], 0.085, q[1]);
      mb.add(new T.TorusGeometry(0.075, 0.012, 4, 10), '#5c6673', M(q[0], 0.062, q[1], Math.PI / 2, 0, 0));
    });
    mb.add(lathe([[0, 0], [0.46, 0], [0.47, 0.02], [0.42, 0.07], [0.34, 0.17], [0.30, 0.27], [0.30, 0.33], [0, 0.33]], 30), iron);
    mb.add(lathe([[0.30, 0.30], [0.33, 0.315], [0.33, 0.345], [0.30, 0.355]], 30), '#5b6572');
    for (var ri = 0; ri < 8; ri++) {                       /* 주물 페데스탈 보강 리브 */
      var ra = ri * Math.PI / 4 + 0.39;
      mb.box(0.045, 0.19, 0.13, '#454d58', Math.cos(ra) * 0.33, 0.17, Math.sin(ra) * 0.33, 0, -ra + Math.PI / 2, 0);
    }
    mb.box(0.16, 0.02, 0.10, '#9aa3ae', 0.40, 0.335, 0.26);   /* 접지 단자 */
    sh1.add(new T.CylinderGeometry(0.31, 0.33, 0.03, 30), accLo, M(0, 0.365, 0));

    /* ---------- ② J1 터렛 ---------- */
    var tp = new MB('shell'), tm = new MB('metal');
    tm.add(lathe([[0, 0.03], [0.24, 0.03], [0.245, 0.09], [0.235, 0.14], [0, 0.14]], 28), '#4a5260');
    tp.add(lathe([[0, 0.08], [0.285, 0.08], [0.30, 0.12], [0.30, 0.24], [0.285, 0.33], [0.24, 0.40], [0.20, 0.44], [0, 0.44]], 30), shell);
    /* 어깨 요크 — 좌우 주물 하우징 + J2 축 */
    [-1, 1].forEach(function (sd) {
      tm.add(castArm([[-0.13, 0], [0.13, 0], [0.145, 0.10], [0.12, 0.18], [-0.12, 0.18], [-0.145, 0.10]], 0.10, 0.012),
        iron, M(0, 0.44, sd * 0.235, 0, 0, 0));
      tm.cyl(0.185, 0.185, 0.07, 22, iron, 0, RK.shoulder, sd * 0.255, 0, 0, Math.PI / 2);
      /* 감속기 플랜지 + 볼트 링 */
      tm.cyl(0.155, 0.155, 0.035, 22, steel, sd * 0.278, RK.shoulder, 0, 0, 0, Math.PI / 2);
      boltRing(tm, sd * 0.298, RK.shoulder, 0, 0.115, 8, 'x', '#5d6673', 0.016);
    });
    tm.cyl(0.20, 0.20, 0.50, 22, '#333a44', 0, RK.shoulder, 0, 0, 0, Math.PI / 2);
    /* 서보모터(검정 원통 + 냉각 핀 + 엔드캡) — 뒤쪽 */
    tm.cyl(0.135, 0.135, 0.26, 20, dark, 0, 0.29, -0.40, Math.PI / 2, 0, 0);
    for (var fi = 0; fi < 7; fi++) tm.cyl(0.145, 0.145, 0.012, 20, '#2b313a', 0, 0.29, -0.40 + (fi - 3) * 0.032, Math.PI / 2, 0, 0);
    tm.cyl(0.105, 0.105, 0.05, 18, '#0f1216', 0, 0.29, -0.545, Math.PI / 2, 0, 0);
    boltRing(tm, 0, 0.29, -0.565, 0.075, 6, 'z', steel, 0.012);
    /* 카운터밸런스 실린더 */
    tm.cyl(0.085, 0.085, 0.42, 16, '#6f7885', 0, 0.40, -0.42, Math.PI / 2 - 0.18, 0, 0);
    tm.cyl(0.040, 0.040, 0.30, 12, chrome, 0, 0.485, -0.56, Math.PI / 2 - 0.18, 0, 0);
    tm.cyl(0.058, 0.058, 0.06, 12, dark, 0, 0.335, -0.24, Math.PI / 2 - 0.18, 0, 0);
    /* J1 모터 커버 · 케이블 클램프 */
    tp.box(0.24, 0.17, 0.10, shellLo, 0.29, 0.26, 0);
    tm.cyl(0.085, 0.085, 0.14, 16, dark, 0.30, 0.15, 0.02);
    /* 드레스팩 — 터렛 뒤에서 어깨 위로 */
    dressPack(tm, null, [-0.02, 0.10, -0.34], [-0.02, 0.52, -0.20], [-0.02, 0.06, -0.04]);
    tm.cyl(0.02, 0.02, 0.30, 6, hR, 0.09, 0.30, -0.36, 0.22, 0, 0.04);
    tm.cyl(0.018, 0.018, 0.30, 6, hB, 0.12, 0.29, -0.34, 0.20, 0, 0.06);
    tm.box(0.22, 0.07, 0.10, '#2b313a', -0.02, 0.10, -0.32);
    /* 식별 표찰 */
    tp.box(0.20, 0.12, 0.012, '#f2f5f9', 0, 0.30, 0.298);
    tp.box(0.20, 0.026, 0.014, acc, 0, 0.336, 0.300);

    /* ---------- ③ J2 하부 암 (origin = 어깨 축) ---------- */
    var lp = new MB('shell'), lm = new MB('metal');
    /* 주물 암 본체 — 어깨는 넓고 엘보로 갈수록 좁아지는 테이퍼 */
    lp.add(castArm([
      [-0.195, 0.0], [0.195, 0.0], [0.188, 0.20], [0.168, 0.50], [0.148, 0.76],
      [0.124, 0.94], [0.05, 1.005], [-0.075, 1.005], [-0.118, 0.92], [-0.142, 0.70],
      [-0.175, 0.40], [-0.19, 0.14]
    ], 0.29, 0.028), shell);
    /* 테마 색 밴드 — 암 중간의 도장 띠 */
    lp.box(0.335, 0.11, 0.40, acc, 0, 0.34, -0.005);
    /* 옆면 주물 리브 · 볼트 */
    [-1, 1].forEach(function (sd) {
      lp.add(castArm([[-0.105, 0.16], [0.105, 0.16], [0.086, 0.60], [0.045, 0.84], [-0.055, 0.84], [-0.092, 0.55]], 0.034, 0.008),
        shellHi, M(sd * 0.156, 0, 0, 0, 0, 0));
      lm.cyl(0.034, 0.034, 0.02, 8, steel, sd * 0.150, 0.22, 0.085, 0, 0, Math.PI / 2);
      lm.cyl(0.034, 0.034, 0.02, 8, steel, sd * 0.150, 0.22, -0.085, 0, 0, Math.PI / 2);
    });
    /* J2 허브 · 감속기 */
    lm.cyl(0.172, 0.172, 0.40, 24, iron, 0, 0, 0, 0, 0, Math.PI / 2);
    lm.cyl(0.142, 0.142, 0.032, 24, steel, 0.212, 0, 0, 0, 0, Math.PI / 2);
    boltRing(lm, 0.230, 0, 0, 0.108, 10, 'x', '#5d6673', 0.014);
    /* J3 엘보 크래들 · 모터 하우징 */
    lm.box(0.26, 0.12, 0.27, accLo, 0, 0.935, 0);
    lm.cyl(0.150, 0.150, 0.38, 22, iron, 0, 1.00, 0, 0, 0, Math.PI / 2);
    lm.cyl(0.108, 0.108, 0.18, 20, dark, 0.225, 1.00, 0, 0, 0, Math.PI / 2);
    lm.cyl(0.128, 0.128, 0.016, 20, '#2b313a', 0.168, 1.00, 0, 0, 0, Math.PI / 2);
    boltRing(lm, 0.315, 1.00, 0, 0.066, 6, 'x', steel, 0.011);
    /* 드레스팩 — 어깨에서 엘보까지(뒤쪽) */
    dressPack(lm, lm, [0.175, 0.08, -0.06], [0.155, 0.90, -0.05], [0.10, 0.02, -0.10]);

    /* ---------- ④ J3 상부 암 ---------- */
    var up = new MB('shell'), um = new MB('metal');
    up.add(castArm([
      [-0.125, 0.0], [0.125, 0.0], [0.118, 0.18], [0.100, 0.44], [0.080, 0.60],
      [0.050, 0.678], [-0.048, 0.678], [-0.076, 0.60], [-0.096, 0.40], [-0.115, 0.16]
    ], 0.19, 0.020), shell);
    [-1, 1].forEach(function (sd) {
      up.add(castArm([[-0.070, 0.11], [0.070, 0.11], [0.052, 0.44], [0.018, 0.58], [-0.044, 0.58], [-0.066, 0.38]], 0.026, 0.006),
        shellHi, M(sd * 0.105, 0, 0, 0, 0, 0));
      um.cyl(0.026, 0.026, 0.016, 8, steel, sd * 0.112, 0.18, 0.06, 0, 0, Math.PI / 2);
    });
    um.cyl(0.142, 0.142, 0.34, 22, iron, 0, 0, 0, 0, 0, Math.PI / 2);
    um.cyl(0.118, 0.118, 0.026, 22, steel, 0.182, 0, 0, 0, 0, Math.PI / 2);
    boltRing(um, 0.198, 0, 0, 0.088, 8, 'x', '#5d6673', 0.012);
    um.box(0.20, 0.15, 0.21, accLo, 0, 0.625, 0);
    up.box(0.215, 0.08, 0.31, acc, 0, 0.24, -0.01);
    um.cyl(0.088, 0.088, 0.17, 18, dark, 0, 0.685, 0.045, 0, 0, Math.PI / 2);
    /* 드레스팩 — 엘보에서 손목으로 */
    dressPack(um, um, [0.115, 0.03, -0.05], [0.10, 0.64, -0.04], [0.06, 0.01, -0.10]);

    /* ---------- ⑤ J4/J5/J6 손목 3축 ---------- */
    var wp = new MB('shell'), wm = new MB('metal');
    wm.cyl(0.098, 0.106, 0.065, 20, dark, 0, 0.033, 0);
    wm.box(0.175, 0.065, 0.165, iron, 0, 0.082, 0);          /* J5 요크 */
    [-1, 1].forEach(function (sd) {
      wm.cyl(0.048, 0.048, 0.045, 14, steel, sd * 0.098, 0.082, 0, 0, 0, Math.PI / 2);
      wm.cyl(0.024, 0.024, 0.05, 8, dark, sd * 0.116, 0.082, 0, 0, 0, Math.PI / 2);
    });
    wm.cyl(0.062, 0.062, 0.05, 18, accLo, 0, 0.118, 0);      /* J6 회전 */
    wm.cyl(0.078, 0.078, 0.02, 20, chrome, 0, 0.146, 0);     /* 툴 플랜지 */
    boltRing(wm, 0, 0.154, 0, 0.054, 6, 'y', '#6f7885', 0.010);
    wm.add(tubeGeo([[0.045, 0.02, -0.095], [0.062, 0.08, -0.085], [0.05, 0.13, -0.04]], 0.028, 10, 6), rubber);
    wm.add(tubeGeo([[0.066, 0.02, -0.088], [0.084, 0.08, -0.078], [0.072, 0.13, -0.032]], 0.012, 10, 5), hB);

    /* ---------- ⑥ 툴링 — 작업점(TCP)은 모두 +Y 축 위 ---------- */
    /* C-건 스폿 용접기: C 프레임이 판넬 플랜지를 물고, 두 구리 전극이
       (0, 0.46, 0) 에서 정확히 맞닿는다. */
    function toolSpot(xgun) {
      var m = new MB('metal'), q = new MB('shell');
      m.box(0.20, 0.10, 0.18, dark, 0, 0.05, 0);
      m.box(0.26, 0.22, 0.20, '#2f6fb5', 0, 0.14, -0.19);      /* 트랜스포머 */
      m.box(0.24, 0.04, 0.18, '#1b2532', 0, 0.255, -0.19);
      q.box(0.20, 0.06, 0.10, shellLo, 0, 0.06, 0.10);
      /* C 프레임 — 뒤 기둥 + 위·아래 조 */
      m.box(0.10, 0.44, 0.11, copper, 0, 0.28, -0.20);
      m.box(0.10, 0.075, 0.26, copper, 0, 0.505, -0.09);
      m.box(0.10, 0.075, 0.26, copper, 0, 0.385, -0.09);
      m.box(0.12, 0.10, 0.12, '#8d97a3', 0, 0.47, -0.22);
      /* 전극 — 위에서 아래로, 아래에서 위로 마주 본다 */
      m.cyl(0.030, 0.024, 0.075, 10, '#d3994f', 0, 0.505, 0.01);
      m.cyl(0.030, 0.024, 0.075, 10, '#d3994f', 0, 0.415, 0.01);
      m.cyl(0.024, 0.020, 0.018, 10, '#e8c08a', 0, 0.462, 0.01);
      /* 쿨런트·전원 호스 */
      m.add(tubeGeo([[0.10, 0.10, -0.22], [0.14, 0.02, -0.12], [0.12, -0.04, 0.02]], 0.017, 10, 6), rubber);
      m.add(tubeGeo([[-0.10, 0.10, -0.22], [-0.14, 0.02, -0.12], [-0.12, -0.04, 0.02]], 0.014, 10, 6), hB);
      if (xgun) {
        m.box(0.07, 0.34, 0.08, copper, 0, 0.30, 0.10, 0.30, 0, 0);
        m.cyl(0.024, 0.020, 0.09, 8, '#d3994f', 0, 0.465, 0.03);
      }
      return { m: geoOf(m), p: geoOf(q) };
    }
    /* CO2 아크 토치 — 노즐이 +Y 로 곧게 내려간다 */
    function toolCo2() {
      var m = new MB('metal'), q = new MB('shell');
      m.box(0.19, 0.10, 0.17, dark, 0, 0.05, 0);
      m.box(0.21, 0.15, 0.14, '#2f6fb5', 0, 0.16, -0.17);      /* 와이어 피더 */
      m.cyl(0.020, 0.020, 0.10, 8, steel, 0, 0.245, -0.17, Math.PI / 2, 0, 0);
      m.cyl(0.052, 0.062, 0.10, 14, iron, 0, 0.10, 0);
      m.cyl(0.040, 0.050, 0.20, 14, iron, 0, 0.24, 0.005);     /* 토치 넥 */
      m.cyl(0.026, 0.034, 0.12, 12, steel, 0, 0.39, 0.006);
      m.cyl(0.020, 0.026, 0.06, 12, copper, 0, 0.47, 0.006);
      m.cone(0.052, 0.09, 14, '#b8871f', 0, 0.462, 0.006);      /* 가스 노즐 */
      m.cyl(0.012, 0.012, 0.02, 8, '#e8c08a', 0, 0.505, 0.006);
      m.add(tubeGeo([[0.06, 0.09, -0.06], [0.10, 0.0, -0.12], [0.08, -0.05, -0.02]], 0.017, 10, 6), rubber);
      m.add(tubeGeo([[-0.06, 0.09, -0.06], [-0.10, 0.0, -0.12], [-0.08, -0.05, -0.02]], 0.013, 10, 6), hR);
      q.box(0.16, 0.05, 0.09, shellLo, 0, 0.06, 0.09);
      return { m: geoOf(m), p: geoOf(q) };
    }
    /* 판넬 그리퍼 — 노란 프레임 + 빨간 공압 클램프(판넬 윗면에 밀착) + 흡착컵
       작업점(TCP) = 프레임 아래 클램프 패드면 (0, 0.50, 0). 접근하면 빨간
       클램프 패드가 판넬 윗면에 닿고, 흡착컵이 판넬 가운데를 잡는다. */
    function toolGrip() {
      var m = new MB('metal'), q = new MB('shell');
      var F = 0.22, TX = 0.34, TZ = 0.26;
      m.box(0.26, 0.13, 0.26, dark, 0, 0.075, 0);
      m.box(0.20, 0.08, 0.20, iron, 0, 0.155, 0);
      /* 프레임 — 가로 빔·세로 빔(노란 도장) */
      m.box(TX * 2 + 0.09, 0.075, 0.075, '#e0a91c', 0, F, TZ);
      m.box(TX * 2 + 0.09, 0.075, 0.075, '#e0a91c', 0, F, -TZ);
      m.box(0.075, 0.075, TZ * 2, '#e0a91c', TX, F, 0);
      m.box(0.075, 0.075, TZ * 2, '#e0a91c', -TX, F, 0);
      m.box(0.07, 0.07, 0.07, '#c9921a', 0, F, 0);
      /* 모서리 클램프 — 빨간 공압 실린더 + 아래로 뻗은 클램프 암(패드 0.50) */
      [[TX, TZ], [-TX, TZ], [TX, -TZ], [-TX, -TZ]].forEach(function (cc) {
        var sx = cc[0] / Math.abs(cc[0]), sz = cc[1] / Math.abs(cc[1]);
        m.box(0.11, 0.16, 0.11, '#2b313a', cc[0], F + 0.09, cc[1]);          /* 실린더 보디 */
        m.box(0.085, 0.10, 0.085, '#c8402f', cc[0], F + 0.19, cc[1]);        /* 빨간 실린더 캡 */
        m.box(0.06, 0.24, 0.06, '#c8402f', cc[0], F + 0.04, cc[1] + sz * 0.075);
        m.box(0.06, 0.24, 0.06, '#c8402f', cc[0] + sx * 0.075, F + 0.04, cc[1]);
        m.cyl(0.036, 0.032, 0.03, 10, '#8d2b22', cc[0] + sx * 0.045, 0.487, cc[1] + sz * 0.045);
        m.cyl(0.024, 0.020, 0.016, 8, steel, cc[0] + sx * 0.045, 0.502, cc[1] + sz * 0.045);
        m.box(0.045, 0.045, 0.045, '#cfd6df', cc[0], F - 0.02, cc[1] + sz * 0.06);
      });
      /* 흡착컵 — 판넬 가운데 면에 붙는 진공 패드 */
      [[-0.15, 0.10], [0.15, 0.10], [-0.15, -0.10], [0.15, -0.10]].forEach(function (cc) {
        m.cyl(0.042, 0.038, 0.075, 10, '#1b2028', cc[0], 0.40, cc[1]);
        m.cyl(0.048, 0.052, 0.018, 10, '#2f3338', cc[0], 0.462, cc[1]);
      });
      m.add(tubeGeo([[0.10, F, -0.14], [0.16, 0.13, -0.06], [0.12, 0.03, 0.05]], 0.014, 10, 6), rubber);
      m.add(tubeGeo([[-0.10, F, -0.14], [-0.16, 0.13, -0.06], [-0.12, 0.03, 0.05]], 0.011, 10, 6), hB);
      return { m: geoOf(m), p: geoOf(q) };
    }
    /* 행거 — 패널을 매다는 대형 프레임 */
    function toolHanger() {
      var m = new MB('metal'), q = new MB('shell');
      m.box(0.30, 0.12, 0.30, dark, 0, 0.06, 0);
      m.box(1.16, 0.07, 0.08, '#e8b420', 0, 0.16, 0.34);
      m.box(1.16, 0.07, 0.08, '#e8b420', 0, 0.16, -0.34);
      m.box(0.07, 0.07, 0.76, '#e8b420', -0.55, 0.16, 0);
      m.box(0.07, 0.07, 0.76, '#e8b420', 0.55, 0.16, 0);
      [[-0.5, 0.3], [0.5, 0.3], [-0.5, -0.3], [0.5, -0.3]].forEach(function (cc) {
        m.box(0.08, 0.14, 0.08, '#c8402f', cc[0], 0.20, cc[1]);
        m.cyl(0.038, 0.032, 0.05, 8, '#8d2b22', cc[0], 0.14, cc[1]);
      });
      return { m: geoOf(m), p: geoOf(q) };
    }
    function toolClamp() {
      var m = new MB('metal');
      m.box(0.17, 0.12, 0.17, dark, 0, 0.06, 0);
      m.box(0.30, 0.07, 0.11, iron, 0, 0.15, 0);
      m.box(0.05, 0.15, 0.09, steel, -0.13, 0.18, 0);
      m.box(0.05, 0.15, 0.09, steel, 0.13, 0.18, 0);
      m.box(0.26, 0.04, 0.06, copper, 0, 0.24, 0);
      return { m: geoOf(m), p: null };
    }
    /* 벨형 회전 스프레이 — 벨 컵이 +Y 로 향한다 */
    function toolSpray() {
      var m = new MB('metal');
      m.cyl(0.09, 0.11, 0.13, 16, steel, 0, 0.10, 0);
      m.cyl(0.12, 0.12, 0.05, 18, '#cfd6df', 0, 0.185, 0);
      m.cone(0.115, 0.11, 18, '#e8eef6', 0, 0.245, 0);
      m.cyl(0.10, 0.10, 0.014, 18, '#f4f8ff', 0, 0.298, 0);
      m.add(new T.TorusGeometry(0.088, 0.012, 4, 14), steel, M(0, 0.16, 0, Math.PI / 2, 0, 0));
      m.add(tubeGeo([[0.09, 0.10, -0.06], [0.12, 0.04, -0.12], [0.09, -0.03, -0.03]], 0.016, 10, 6), rubber);
      return { m: geoOf(m), p: null };
    }
    function toolGlass() {
      var m = new MB('metal');
      m.box(0.28, 0.09, 0.22, dark, 0, 0.05, 0);
      m.box(0.84, 0.05, 0.05, steel, 0, 0.125, 0.26);
      m.box(0.84, 0.05, 0.05, steel, 0, 0.125, -0.26);
      m.box(0.05, 0.05, 0.56, steel, -0.40, 0.125, 0);
      m.box(0.05, 0.05, 0.56, steel, 0.40, 0.125, 0);
      [[-0.32, 0.18], [0.32, 0.18], [-0.32, -0.18], [0.32, -0.18], [0, 0]].forEach(function (q) {
        m.cyl(0.042, 0.048, 0.06, 10, '#1b2028', q[0], 0.085, q[1]);
      });
      return { m: geoOf(m), p: null };
    }
    /* 실러 건 — 노즐 팁이 +Y 0.50 */
    function toolSealer() {
      var m = new MB('metal');
      m.box(0.17, 0.10, 0.16, dark, 0, 0.06, 0);
      m.box(0.13, 0.14, 0.20, '#39414c', 0, 0.16, 0.02);
      m.cyl(0.038, 0.046, 0.14, 12, steel, 0, 0.28, 0.02);
      m.cyl(0.022, 0.028, 0.16, 10, '#c9d2dc', 0, 0.40, 0.02);
      m.cone(0.026, 0.06, 10, '#8d97a3', 0, 0.47, 0.02);
      m.cyl(0.018, 0.014, 0.03, 8, '#e8b420', 0, 0.50, 0.02);
      m.add(tubeGeo([[0.10, 0.12, -0.10], [0.14, 0.02, -0.14], [0.10, -0.05, 0.0]], 0.022, 10, 7), '#15181d');
      m.add(tubeGeo([[-0.08, 0.12, -0.10], [-0.12, 0.02, -0.14], [-0.08, -0.04, 0.0]], 0.013, 10, 6), hB);
      return { m: geoOf(m), p: null };
    }
    /* 스터드 용접 건 — 척 끝이 +Y 0.42 */
    function toolStud() {
      var m = new MB('metal');
      m.box(0.17, 0.11, 0.16, dark, 0, 0.06, 0);
      m.cyl(0.054, 0.062, 0.14, 14, '#39414c', 0, 0.17, 0);
      m.cyl(0.036, 0.044, 0.15, 12, steel, 0, 0.30, 0);
      m.cone(0.030, 0.07, 10, copper, 0, 0.385, 0);
      m.cyl(0.015, 0.015, 0.02, 8, '#d9a15c', 0, 0.412, 0);
      m.box(0.10, 0.10, 0.10, '#2f6fb5', -0.09, 0.16, -0.05);
      m.add(tubeGeo([[0.09, 0.16, -0.06], [0.13, 0.05, -0.11], [0.10, -0.03, -0.02]], 0.019, 10, 6), '#dbe7ee');
      return { m: geoOf(m), p: null };
    }
    function toolNut() {
      var m = new MB('metal');
      m.box(0.15, 0.12, 0.15, dark, 0, 0.06, 0);
      m.cyl(0.05, 0.05, 0.09, 10, steel, 0, 0.13, 0);
      m.cyl(0.045, 0.045, 0.09, 6, '#c6ccd6', 0, 0.20, 0);
      m.cyl(0.035, 0.035, 0.09, 8, '#9aa3ae', 0.10, 0.09, 0);
      return { m: geoOf(m), p: null };
    }

    return {
      base: { p: geoOf(sh1), m: geoOf(mb) },
      turret: { p: geoOf(tp), m: geoOf(tm) },
      lower: { p: geoOf(lp), m: geoOf(lm) },
      upper: { p: geoOf(up), m: geoOf(um) },
      wrist: { p: geoOf(wp), m: geoOf(wm) },
      tools: {
        spot: toolSpot(false), xgun: toolSpot(true), co2: toolCo2(),
        hanger: toolHanger(), clamp: toolClamp(), spray: toolSpray(),
        glass: toolGlass(), nut: toolNut(), stud: toolStud(),
        sealer: toolSealer(), grip: toolGrip()
      }
    };
  }

  /* =====================================================================
     로봇 함대 — 인스턴싱 + 티칭 사이클 모션
     ---------------------------------------------------------------------
     · 정지 자세를 미리 깔아 두고(첫 프레임 원점 몰림 방지) 링크별 인스턴스
       행렬만 갱신한다. 200대가 넘어도 드로우콜은 링크 수만큼만 든다.
     · 모션은 사인파 흔들림이 아니라 실제 티칭 사이클이다:
         홈 → MoveJ 접근 → 타점 정밀 정지(Dwell + 용접/스파크) → 다음 타점 →
         마지막 타점 → 홈 복귀(FANUC/가와사키 식 가감속 smoothstep)
       각 타점은 2링크 IK로 미리 관절각을 풀어 두고, 관절 공간에서 보간한다.
     · 핸들링 로봇(kind:'handler')은 외부(물류 상태머신)가 주는 목표점을
       관절 속도 한계 안에서 따라간다 — 판넬을 물고 J1을 돌려 지그에 안착.
     ===================================================================== */
  var _p1 = new T.Vector3(), _q1 = new T.Quaternion(), _e1 = new T.Euler(), _s1 = new T.Vector3(1, 1, 1);
  var _mA = new T.Matrix4(), _mB = new T.Matrix4(), _mC = new T.Matrix4(), _mD = new T.Matrix4(), _mE = new T.Matrix4();
  var _mF = new T.Matrix4(), _mG = new T.Matrix4(), _mH = new T.Matrix4(), _tipV = new T.Vector3();

  var TOOL_TIP = { spot: 0.46, xgun: 0.46, co2: 0.50, hanger: 0.14, clamp: 0.24, spray: 0.30, glass: 0.16, nut: 0.22, stud: 0.42, sealer: 0.50, grip: 0.50 };
  var DWELL = [0.30, 0.26, 0.22];

  function smoothstep(t) { return t * t * (3 - 2 * t); }

  /* 2링크 IK — 로봇 로컬 좌표(정면 +Z, 위 +Y) 목표점에 대한 관절각 */
  function ikSolve(dx, dy, dz, s, pitch) {
    var L1 = RK.elbow * s, L2 = (RK.wrist + RK.flange) * s;
    var h = (RK.base + RK.shoulder) * s;
    var a1 = Math.atan2(dx, dz);
    var r = Math.sqrt(dx * dx + dz * dz);
    var vy = dy - h;
    var d = Math.sqrt(r * r + vy * vy);
    d = clamp(d, Math.abs(L1 - L2) + 0.06, L1 + L2 - 0.015);
    var phi = Math.atan2(r, vy);
    var g1 = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    var g2 = Math.acos(clamp((L2 * L2 + d * d - L1 * L1) / (2 * L2 * d), -1, 1));
    var a2 = phi - g1, a3 = g1 + g2;
    var a4 = (pitch == null ? 1.2 : pitch) - (a2 + a3);
    return { a1: a1, a2: a2, a3: a3, a4: clamp(a4, -2.4, 2.4) };
  }

  function makeFleet(mats, specs, look) {
    var kit = buildRobotKit((look && look.robot) || '#ef6c1a');
    var N = specs.length;
    /* 재질 두 벌 — 도장 셸(거친 새틴)과 주철·알루미늄·크롬(금속 반사) */
    var matPaint = new T.MeshStandardMaterial({
      vertexColors: true, metalness: 0.22, roughness: 0.42,
      envMap: mats.metal.envMap, envMapIntensity: 0.85
    });
    var matMetal = new T.MeshStandardMaterial({
      vertexColors: true, metalness: 0.88, roughness: 0.28,
      envMap: mats.metal.envMap, envMapIntensity: 1.05
    });
    function inst(geo, count, dynamic, metal) {
      if (!geo) return null;
      var m = new T.InstancedMesh(geo, metal ? matMetal : matPaint, Math.max(1, count));
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      if (dynamic) m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.count = count;
      return m;
    }
    /* 링크마다 두 벌(셸·금속)을 만들어 함께 움직인다 */
    function link(part, count, dynamic) {
      return {
        p: inst(part.p, count, dynamic, false),
        m: inst(part.m, count, dynamic, true)
      };
    }
    var meshBase = link(kit.base, N, false);
    var meshTurret = link(kit.turret, N, true);
    var meshLower = link(kit.lower, N, true);
    var meshUpper = link(kit.upper, N, true);
    var meshWrist = link(kit.wrist, N, true);
    var toolGroups = {}, toolMesh = {};
    specs.forEach(function (s, i) {
      var t = s.tool || 'spot';
      (toolGroups[t] || (toolGroups[t] = [])).push(i);
    });
    Object.keys(toolGroups).forEach(function (t) {
      toolMesh[t] = link(kit.tools[t], toolGroups[t].length, true);
      toolGroups[t].idx = 0;
    });
    var root = new T.Group();
    function addLink(m) { if (!m) return; if (m.p) root.add(m.p); if (m.m) root.add(m.m); }
    [meshBase, meshTurret, meshLower, meshUpper, meshWrist].forEach(addLink);
    Object.keys(toolMesh).forEach(function (t) { addLink(toolMesh[t]); });
    /* 접지 그림자 — 로봇 발밑을 어둡게 눌러 준다 */
    var shadowMat = new T.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.5 });
    var shadowGeo = new T.PlaneGeometry(1, 1);
    var shadowMesh = new T.InstancedMesh(shadowGeo, shadowMat, Math.max(1, N));
    shadowMesh.frustumCulled = false; shadowMesh.renderOrder = 2;
    root.add(shadowMesh);

    /* ---------- 로봇별 상태 ---------- */
    var R = specs.map(function (s, i) {
      var sg = s.scale || 1.28;
      var r = {
        i: i, x: s.x, z: s.z, y: s.y || 0, ry: s.ry || 0, s: sg,
        tool: s.tool || 'spot', kind: s.kind || 'weld',
        rate: s.rate || (0.105 + (i % 7) * 0.008),
        phase: ((i * 0.618) % 1),
        group: s.group || '', line: s.line || '',
        tag: s.tag || '', cell: s.cell || null, cmd: null, yBase: s.y || 0,
        baseDyn: !!s.moving,
        tipLen: (TOOL_TIP[s.tool || 'spot'] || 0.3) * sg,
        sparkKind: (s.tool === 'co2' || s.tool === 'xgun' || s.tool === 'stud') ? 'arc' : 'spot',
        sparkN: s.tool === 'stud' ? 2 : (s.tool === 'co2' ? 2 : 3),
        sparkEvery: s.tool === 'stud' ? 6 : 3,
        noSpark: s.tool === 'sealer',
        active: true, stopped: false, weld: false, ti: 0,
        mFlange: new T.Matrix4(), tipErr: 99,
        c1: 0, c2: 0.2, c3: 1.0, c4: -0.9,
        key: [], keyWeld: [], keyDur: [],
        hs: null
      };
      /* 티칭 타점 — 월드 좌표를 로봇 로컬로 옮겨 IK */
      var pts = s.points || [];
      var ca = Math.cos(-r.ry), sa = Math.sin(-r.ry);
      var keys = [{ a1: (s.home && s.home[0]) || 0, a2: 0.22, a3: 1.02, a4: -1.1 }];
      for (var k = 0; k < pts.length; k++) {
        var wx = pts[k][0] - r.x, wz = pts[k][2] - r.z;
        var lx = wx * ca - wz * sa, lz = wx * sa + wz * ca;
        keys.push(ikSolve(lx, pts[k][1] - r.y, lz, sg, pts[k][3] == null ? 1.25 : pts[k][3]));
      }
      r.key = keys;
      r.keyWeld = s.weld || [];
      r.durs = s.durs || null;
      return r;
    });
    R.forEach(function (r) { var b = buildSegs(r); r.segs = b.segs; r.total = b.total; });
    var toolCursor = {};
    R.forEach(function (r) {
      var g = toolGroups[r.tool];
      if (!g) return;
      r.ti = (toolCursor[r.tool] || 0);
      toolCursor[r.tool] = r.ti + 1;
    });

    var activeFrac = (look && look.activeFrac != null) ? look.activeFrac : 1;
    var trouble = null;
    function applyActive() {
      var n = Math.max(1, Math.round(N * activeFrac));
      for (var i = 0; i < N; i++) {
        var r = R[i];
        r.active = (i < n) || ((i % N) < n);
        if (r.stopped) r.active = false;
      }
    }
    function applyTrouble() {
      for (var i = 0; i < N; i++) {
        var r = R[i];
        if (!trouble) { r.stopped = false; continue; }
        var dx = r.x - trouble.x, dz = r.z - trouble.z;
        r.stopped = (dx * dx + dz * dz) < trouble.r * trouble.r;
      }
      applyActive();
    }
    applyActive();

    /* 정지 자세로 한 번 깔아 둔다 */
    var baseMat = new T.Matrix4();
    for (var i0 = 0; i0 < N; i0++) {
      var r0 = R[i0], k0 = r0.key[0];
      baseMat.compose(_p1.set(r0.x, r0.y, r0.z), _q1.setFromEuler(_e1.set(0, r0.ry, 0)), _s1.set(r0.s, r0.s, r0.s));
      if (meshBase.p) meshBase.p.setMatrixAt(i0, baseMat);
      if (meshBase.m) meshBase.m.setMatrixAt(i0, baseMat);
      /* 접지 그림자(로봇 스케일 비례) */
      _mF.compose(_p1.set(r0.x, 0.026, r0.z), _q1.setFromEuler(_e1.set(-Math.PI / 2, 0, 0)), _s1.set(1.9 * r0.s, 1.9 * r0.s, 1));
      shadowMesh.setMatrixAt(i0, _mF);
      r0.c1 = k0.a1; r0.c2 = k0.a2; r0.c3 = k0.a3; r0.c4 = k0.a4;
    }
    if (meshBase.p) meshBase.p.instanceMatrix.needsUpdate = true;
    if (meshBase.m) meshBase.m.instanceMatrix.needsUpdate = true;
    shadowMesh.instanceMatrix.needsUpdate = true;

    /* ---------- 티칭 사이클 위상 → 관절각 ---------- */
    function buildSegs(r) {
      var n = r.key.length - 1;
      var segs = [];
      if (n < 1) return { segs: [{ type: 'hold', k: 0, dur: 1 }], total: 1 };
      /* 홈 대기 → (MoveJ 접근 · 정밀 정지/Dwell)×n → 홈 복귀 */
      segs.push({ type: 'hold', k: 0, dur: 0.20 });
      for (var k = 1; k <= n; k++) {
        segs.push({ type: 'move', from: k - 1, to: k, dur: 0.16 + 0.05 * k });
        segs.push({ type: 'dwell', k: k, dur: DWELL[(k - 1) % 3] });
      }
      segs.push({ type: 'move', from: n, to: 0, dur: 0.30 });
      var total = 0;
      for (var i = 0; i < segs.length; i++) total += segs[i].dur;
      return { segs: segs, total: total };
    }
    function cyclePose(r, t, sp) {
      var n = r.key.length - 1;              /* 타점 수 */
      if (n < 1) { r.weld = false; return r.key[0]; }
      var segs = r.segs, total = r.total;
      var ph = ((t * r.rate * sp + r.phase) % 1 + 1) % 1;
      var tt = ph * total, acc = 0;
      for (var s2 = 0; s2 < segs.length; s2++) {
        var sg2 = segs[s2];
        if (tt < acc + sg2.dur || s2 === segs.length - 1) {
          var f = clamp((tt - acc) / sg2.dur, 0, 1);
          if (sg2.type === 'move') {
            var A = r.key[sg2.from], B = r.key[sg2.to], e = smoothstep(f);
            r.weld = false;
            return {
              a1: A.a1 + (B.a1 - A.a1) * e, a2: A.a2 + (B.a2 - A.a2) * e,
              a3: A.a3 + (B.a3 - A.a3) * e, a4: A.a4 + (B.a4 - A.a4) * e
            };
          }
          var K = r.key[sg2.k];
          r.weld = sg2.type === 'dwell' && !!r.keyWeld[sg2.k - 1] && r.active;
          /* 정지 중 미세한 클램핑 떨림(용접 압력) */
          var jj = sg2.type === 'dwell' ? Math.sin(t * 26 + r.i) * 0.004 : 0;
          return { a1: K.a1, a2: K.a2 + jj, a3: K.a3, a4: K.a4 };
        }
        acc += sg2.dur;
      }
      return r.key[0];
    }

    /* ---------- 핸들링 로봇: 목표점 추종 ---------- */
    var VMAX = [2.0, 1.5, 1.9, 2.4];
    function approach(cur, want, vm, dt) {
      var d = want - cur;
      var a = Math.abs(d);
      if (a < 1e-4) return want;
      var sp = vm * dt * (0.22 + 0.78 * Math.min(1, a / 0.55));
      return cur + (d > 0 ? 1 : -1) * Math.min(a, sp);
    }
    function poseTo(r, tgt, pitch, dt, sp) {
      var wx = tgt[0] - r.x, wz = tgt[2] - r.z;
      var ca = Math.cos(-r.ry), sa = Math.sin(-r.ry);
      var lx = wx * ca - wz * sa, lz = wx * sa + wz * ca;
      var want = ikSolve(lx, tgt[1] - r.y, lz, r.s, pitch == null ? 1.55 : pitch);
      var k = sp * 1.0;
      r.c1 = approach(r.c1, want.a1, VMAX[0] * k, dt);
      r.c2 = approach(r.c2, want.a2, VMAX[1] * k, dt);
      r.c3 = approach(r.c3, want.a3, VMAX[2] * k, dt);
      r.c4 = approach(r.c4, want.a4, VMAX[3] * k, dt);
      var dd = Math.hypot(r.c1 - want.a1, r.c2 - want.a2, r.c3 - want.a3);
      r.tipErr = dd;
      return { a1: r.c1, a2: r.c2, a3: r.c3, a4: r.c4 };
    }
    function handlerPose(r, dt, sp) {
      var hs = r.hs;
      if (!hs || !hs.tgt) return null;
      return poseTo(r, hs.tgt, hs.pitch == null ? 1.55 : hs.pitch, dt, sp);
    }

    function write(i, p, smooth) {
      var r = R[i], s = r.s;
      _mA.compose(_p1.set(r.x, r.y, r.z), _q1.setFromEuler(_e1.set(0, r.ry, 0)), _s1.set(s, s, s));
      if (smooth) {
        r.c1 += (p.a1 - r.c1) * smooth;
        r.c2 += (p.a2 - r.c2) * smooth;
        r.c3 += (p.a3 - r.c3) * smooth;
        r.c4 += (p.a4 - r.c4) * smooth;
      } else { r.c1 = p.a1; r.c2 = p.a2; r.c3 = p.a3; r.c4 = p.a4; }
      _mB.multiplyMatrices(_mA, _mC.compose(_p1.set(0, RK.base, 0), _q1.setFromEuler(_e1.set(0, r.c1, 0)), _s1.set(1, 1, 1)));
      _mD.multiplyMatrices(_mB, _mC.compose(_p1.set(0, RK.shoulder, 0), _q1.setFromEuler(_e1.set(r.c2, 0, 0)), _s1.set(1, 1, 1)));
      _mE.multiplyMatrices(_mD, _mC.compose(_p1.set(0, RK.elbow, 0), _q1.setFromEuler(_e1.set(r.c3, 0, 0)), _s1.set(1, 1, 1)));
      _mF.multiplyMatrices(_mE, _mC.compose(_p1.set(0, RK.wrist, 0), _q1.setFromEuler(_e1.set(r.c4, 0, 0)), _s1.set(1, 1, 1)));
      _mG.multiplyMatrices(_mF, _mC.compose(_p1.set(0, RK.flange, 0), _q1.identity(), _s1.set(1, 1, 1)));
      if (meshTurret.p) { meshTurret.p.setMatrixAt(i, _mB); meshTurret.m.setMatrixAt(i, _mB); }
      if (meshBase.p && r.baseDyn) {
        meshBase.p.setMatrixAt(i, _mA); meshBase.m.setMatrixAt(i, _mA);
        meshBase.p.instanceMatrix.needsUpdate = true; meshBase.m.instanceMatrix.needsUpdate = true;
        _mF.compose(_p1.set(r.x, 0.026, r.z), _q1.setFromEuler(_e1.set(-Math.PI / 2, 0, 0)), _s1.set(1.9 * r.s, 1.9 * r.s, 1));
        shadowMesh.setMatrixAt(i, _mF); shadowMesh.instanceMatrix.needsUpdate = true;
      }
      if (meshLower.p) { meshLower.p.setMatrixAt(i, _mD); meshLower.m.setMatrixAt(i, _mD); }
      if (meshUpper.p) { meshUpper.p.setMatrixAt(i, _mE); meshUpper.m.setMatrixAt(i, _mE); }
      if (meshWrist.p) { meshWrist.p.setMatrixAt(i, _mF); meshWrist.m.setMatrixAt(i, _mF); }
      var tm = toolMesh[r.tool];
      if (tm) { if (tm.p) tm.p.setMatrixAt(r.ti, _mG); if (tm.m) tm.m.setMatrixAt(r.ti, _mG); }
      r.mFlange.copy(_mG);
      return _mG;
    }

    var frame = 0;
    /* 지령(cmd) 추종 — 셀이 정한 목표점으로만 움직인다(인터록) */
    function cmdPose(r, dt, sp) {
      return poseTo(r, r.cmd.pt, r.cmd.pitch == null ? 1.4 : r.cmd.pitch, dt, sp * (r.cmd.k || 1));
    }

    function update(t, dt, mode, sparks) {
      frame++;
      var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.34 : 1);
      var doAll = (frame & 1) === 0;
      for (var i = 0; i < N; i++) {
        var r = R[i];
        if (doAll === false && (i & 1) && r.kind !== 'handler' && !r.cmd && !r.baseDyn) continue;
        if (r.cmd) {
          var cp = cmdPose(r, dt, sp);
          write(i, cp, 0);
          r.weld = !!r.cmd.weld && r.tipErr < 0.12 && r.active && !r.stopped && sp > 0;
          if (sparks && r.weld && ((i + frame) % r.sparkEvery) === 0) {
            var ec = r.mFlange.elements, tlc = r.tipLen;
            _tipV.set(ec[12] + ec[4] * tlc, ec[13] + ec[5] * tlc, ec[14] + ec[6] * tlc);
            if (!r.noSpark) sparks.emit(_tipV.x, _tipV.y, _tipV.z, r.sparkKind, r.sparkN);
          }
          continue;
        }
        if (r.kind === 'handler') {
          var hp = handlerPose(r, dt, sp);
          if (hp) { write(i, hp, 0); }
          else if (!r.__held) {
            r.__held = 1;
            write(i, { a1: r.key[0].a1, a2: r.key[0].a2, a3: r.key[0].a3, a4: r.key[0].a4 }, 0);
          }
          r.weld = false;
          continue;
        }
        var p;
        if (mode === 'alarm' || r.stopped) {
          /* 알람: 정지 자세로 서서 대기 */
          r.weld = false;
          p = { a1: r.c1, a2: 0.30, a3: 1.05, a4: -1.15 };
          if (!r.active) p = { a1: r.key[0].a1, a2: 0.5, a3: 1.0, a4: -1.2 };
        } else if (!r.active) {
          r.weld = false;
          p = { a1: r.key[0].a1 + 0.2, a2: 0.55, a3: 0.95, a4: -1.2 };
        } else {
          p = cyclePose(r, t, sp);
        }
        write(i, p, 0);
        if (sparks && r.weld && ((i + frame) % r.sparkEvery) === 0) {
          var e = r.mFlange.elements;
          var tl = r.tipLen;
          _tipV.set(e[12] + e[4] * tl, e[13] + e[5] * tl, e[14] + e[6] * tl);
          if (!r.noSpark) sparks.emit(_tipV.x, _tipV.y, _tipV.z, r.sparkKind, r.sparkN);
        }
      }
      var need = [meshTurret, meshLower, meshUpper, meshWrist];
      for (var m2 = 0; m2 < need.length; m2++) {
        if (!need[m2]) continue;
        if (need[m2].p) need[m2].p.instanceMatrix.needsUpdate = true;
        if (need[m2].m) need[m2].m.instanceMatrix.needsUpdate = true;
      }
      for (var tk in toolMesh) {
        if (!toolMesh[tk]) continue;
        if (toolMesh[tk].p) toolMesh[tk].p.instanceMatrix.needsUpdate = true;
        if (toolMesh[tk].m) toolMesh[tk].m.instanceMatrix.needsUpdate = true;
      }
    }

    function dispose() {
      root.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
      matPaint.dispose(); matMetal.dispose(); shadowMat.dispose();
    }

    return {
      group: root, robots: R, update: update, setActiveFrac: function (f) { activeFrac = clamp(f, 0.2, 1); applyActive(); },
      count: N, dispose: dispose,
      setTrouble: function (x, z, r) { trouble = { x: x, z: z, r: r || 5.0 }; applyTrouble(); },
      clearTrouble: function () { trouble = null; applyTrouble(); },
      setColor: function (hex) {
        var k2 = buildRobotKit(hex);
        var map = { base: meshBase, turret: meshTurret, lower: meshLower, upper: meshUpper, wrist: meshWrist };
        function swap(mesh, part) {
          if (!mesh || !part) return;
          ['p', 'm'].forEach(function (b) {
            var mm = mesh[b];
            if (!mm) return;
            var old = mm.geometry;
            mm.geometry = part[b];
            if (old) old.dispose();
          });
        }
        Object.keys(map).forEach(function (k) { swap(map[k], k2[k]); });
        Object.keys(toolMesh).forEach(function (tk) { swap(toolMesh[tk], k2.tools[tk]); });
      },
      activeCount: function () { var n = 0; for (var i = 0; i < N; i++) if (R[i].active) n++; return n; },
      /* 판넬·집게 위치를 읽어 가는 쪽(물류 상태머신)이 쓰는 손끝 행렬 */
      tipMatrix: function (i) { return R[i] ? R[i].mFlange : null; }
    };
  }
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
  /* =====================================================================
     대공장 공통 구조물 — 바닥·차선·보행로·안전 펜스·도크·컨베이어·지게차
     ---------------------------------------------------------------------
     좌표 약속(모든 챕터 공통, 1단위 ≈ 1m):
       z =  0        메인 컨베이어(차체 중심선)
       z = ±2.95     용접 로봇 열 (안쪽을 바라본다)
       z = ±7.5      안전 펜스 — 이 선 안쪽은 로봇 셀(사람은 게이트로만)
       z = -10.4~-15.2  지게차 전용 물류 차선 (노란 차선)
       z = -7.9~-10.3   도크 앞 하역 에이프런(파렛트만 놓인다)
       z =  8.6~11.4    보행자 안전 통로(녹색)
     지게차는 차선과 에이프런까지만, 사람은 보행로·펜스 안 복도만 다닌다.
     이 분리는 런타임 감사(audit)로 매 프레임 좌표를 검사한다.
     ===================================================================== */
  var PL = {
    zFence: 7.5, zRob: 2.55, zBody: 0,
    zLane0: -15.2, zLane1: -10.4, zApron: -7.9,
    zWalk0: 8.6, zWalk1: 11.4,
    zRack: -18.6, zWall: 22.0, wallH: 9.0,
    zInWalk0: 5.5, zInWalk1: 7.15
  };

  function mkGround(mats, cfg) {
    var g = new T.Group();
    var x0 = cfg.x0, x1 = cfg.x1, L = x1 - x0, cx = (x0 + x1) / 2;
    /* 콘크리트 바닥 */
    var fl = new MB('floor');
    fl.add(new T.PlaneGeometry(L + 40, PL.zWall * 2), null, M(cx, 0, 0, -Math.PI / 2, 0, 0));
    var fmesh = fl.build(mats);
    if (fmesh) { fmesh.material = mats.floor; fmesh.material.map.repeat.set(L / 12, 4); fmesh.userData.pick = 1; g.add(fmesh); }

    var dy = 0.021;
    /* ── 지게차 전용 물류 차선 (노란 실선 + 중앙 점선 + 방향 화살표) ── */
    var laneM = new MB('markK');
    laneM.add(new T.PlaneGeometry(L, PL.zLane1 - PL.zLane0), null, M(cx, 0.012, (PL.zLane0 + PL.zLane1) / 2, -Math.PI / 2, 0, 0));
    addMesh(g, laneM, mats);
    var yl = new MB('markY');
    [PL.zLane0 + 0.09, PL.zLane1 - 0.09].forEach(function (z) {
      yl.add(new T.PlaneGeometry(L, 0.18), null, M(cx, dy, z, -Math.PI / 2, 0, 0));
    });
    for (var x = x0 + 1; x < x1; x += 4.2) {
      yl.add(new T.PlaneGeometry(2.4, 0.13), null, M(x, dy, (PL.zLane0 + PL.zLane1) / 2, -Math.PI / 2, 0, 0));
    }
    addMesh(g, yl, mats);
    /* 진행 방향 화살표 */
    var ar = new MB('markW');
    for (x = x0 + 8; x < x1 - 4; x += 26) {
      var s = new T.Shape();
      s.moveTo(0, -0.75); s.lineTo(0.9, 0); s.lineTo(0, 0.75); s.lineTo(0, 0.32);
      s.lineTo(-0.9, 0.32); s.lineTo(-0.9, -0.32); s.lineTo(0, -0.32); s.closePath();
      var ag = new T.ShapeGeometry(s);
      ar.add(ag, null, M(x, dy, (PL.zLane0 + PL.zLane1) / 2 + 0.0, -Math.PI / 2, 0, 0));
    }
    addMesh(g, ar, mats);

    /* ── 보행자 안전 통로 (녹색) ── */
    var walk = new MB('markG');
    walk.add(new T.PlaneGeometry(L, PL.zWalk1 - PL.zWalk0), null, M(cx, 0.014, (PL.zWalk0 + PL.zWalk1) / 2, -Math.PI / 2, 0, 0));
    addMesh(g, walk, mats);
    var wl = new MB('markW');
    [PL.zWalk0 + 0.08, PL.zWalk1 - 0.08].forEach(function (z) {
      wl.add(new T.PlaneGeometry(L, 0.14), null, M(cx, dy, z, -Math.PI / 2, 0, 0));
    });
    for (x = x0 + 1.2; x < x1; x += 2.6) {
      wl.add(new T.PlaneGeometry(1.3, 0.1), null, M(x, dy, (PL.zWalk0 + PL.zWalk1) / 2, -Math.PI / 2, 0, 0));
    }
    addMesh(g, wl, mats);

    /* ── 펜스 안쪽 정비 복도(남쪽) ── */
    var inw = new MB('markG');
    inw.add(new T.PlaneGeometry(L, PL.zInWalk1 - PL.zInWalk0), null, M(cx, 0.013, (PL.zInWalk0 + PL.zInWalk1) / 2, -Math.PI / 2, 0, 0));
    addMesh(g, inw, mats);

    /* ── 셀 경계 안전선(노랑/검정) ── */
    var edge = new MB('markY');
    [PL.zFence - 0.22, -PL.zFence + 0.22].forEach(function (z) {
      edge.add(new T.PlaneGeometry(L, 0.12), null, M(cx, dy, z, -Math.PI / 2, 0, 0));
    });
    addMesh(g, edge, mats);

    /* ── 사무·창고 구역 바닥 ── */
    var ofc = new MB('markW');
    ofc.add(new T.PlaneGeometry(L, 6.2), null, M(cx, 0.011, 17.2, -Math.PI / 2, 0, 0));
    ofc.add(new T.PlaneGeometry(L, 3.2), null, M(cx, 0.011, PL.zRack - 1.2, -Math.PI / 2, 0, 0));
    addMesh(g, ofc, mats);
    return g;
  }

  /* ---------- 외벽 · 기둥 · 지붕 트러스 ---------- */
  function mkWalls(mats, cfg) {
    var g = new T.Group();
    var x0 = cfg.x0 - 20, x1 = cfg.x1 + 20, L = x1 - x0, cx = (x0 + x1) / 2;
    var H = PL.wallH;
    var w = new MB('wall');
    w.add(new T.PlaneGeometry(L, H), null, M(cx, H / 2, -PL.zWall, 0, 0, 0));
    w.add(new T.PlaneGeometry(L, H), null, M(cx, H / 2, PL.zWall, 0, Math.PI, 0));
    w.add(new T.PlaneGeometry(PL.zWall * 2, H), null, M(x0, H / 2, 0, 0, Math.PI / 2, 0));
    w.add(new T.PlaneGeometry(PL.zWall * 2, H), null, M(x1, H / 2, 0, 0, -Math.PI / 2, 0));
    addMesh(g, w, mats);
    /* 창 밴드 */
    var gl = new MB('glassWall');
    gl.add(new T.PlaneGeometry(L, 1.5), null, M(cx, 6.2, -PL.zWall + 0.06, 0, 0, 0));
    gl.add(new T.PlaneGeometry(L, 1.5), null, M(cx, 6.2, PL.zWall - 0.06, 0, Math.PI, 0));
    addMesh(g, gl, mats);
    /* 기둥 + 트러스 */
    var m = new MB('metal');
    for (var x = x0 + 6; x < x1; x += 12) {
      [-PL.zWall + 0.35, PL.zWall - 0.35].forEach(function (z) {
        m.box(0.5, H, 0.5, '#8d97a3', x, H / 2, z);
        m.box(0.62, 0.4, 0.62, '#5d6673', x, 0.2, z);
      });
      m.box(0.35, 0.55, PL.zWall * 2 - 0.7, '#7c8695', x, H - 0.45, 0);
      for (var k = -3; k <= 3; k++) {
        m.box(0.16, 0.35, 0.16, '#6b7583', x, H - 0.9, k * 5.4);
      }
    }
    /* 벽 하단 걸레받이 */
    m.box(L, 0.5, 0.08, '#6d7683', cx, 0.25, -PL.zWall + 0.1);
    m.box(L, 0.5, 0.08, '#6d7683', cx, 0.25, PL.zWall - 0.1);
    addMesh(g, m, mats);
    /* 조명 등기구 — 트러스에 매달린 LED */
    var lt = new MB('light');
    for (x = x0 + 6; x < x1; x += 12) {
      [-2.9, 2.9].forEach(function (k) {
        lt.box(3.4, 0.13, 0.34, '#f4f8ff', x, H - 1.35, k * 5.4);
      });
    }
    var lmesh = lt.build(mats);
    if (lmesh) { lmesh.material = mats.light; g.add(lmesh); }
    return g;
  }

  /* ---------- 안전 펜스: 노란 기둥 + 메시 패널 + 상단 레일 + 게이트 ---------- */
  function mkFence(mats, runs) {
    var g = new T.Group();
    var post = new MB('metal'), mesh = new MB('meshFine'), kick = new MB('markY');
    var H = 2.0;
    runs.forEach(function (run) {
      var gaps = run.gaps || [];
      function inGap(x) {
        for (var i = 0; i < gaps.length; i++) if (x > gaps[i][0] && x < gaps[i][1]) return true;
        return false;
      }
      var len = run.x1 - run.x0;
      var n = Math.max(1, Math.round(len / 2.4));
      for (var i = 0; i <= n; i++) {
        var x = run.x0 + len * i / n;
        if (inGap(x)) continue;
        post.box(0.09, H + 0.06, 0.09, '#e8b420', x, (H + 0.06) / 2, run.z);
        post.box(0.16, 0.05, 0.16, '#c9921a', x, H + 0.05, run.z);
      }
      /* 기둥 사이 패널 */
      for (i = 0; i < n; i++) {
        var xa = run.x0 + len * i / n, xb = run.x0 + len * (i + 1) / n;
        if (inGap((xa + xb) / 2) || inGap(xa) || inGap(xb)) continue;
        mesh.add(new T.PlaneGeometry(xb - xa - 0.1, H), null, M((xa + xb) / 2, H / 2 + 0.03, run.z, 0, run.ry || 0, 0));
        kick.box(xb - xa - 0.12, 0.16, 0.04, '#e8b420', (xa + xb) / 2, 0.08, run.z);
      }
      /* 상단 레일 */
      post.box(len, 0.06, 0.06, '#d6a91c', (run.x0 + run.x1) / 2, H, run.z);
      post.box(len, 0.05, 0.05, '#b99516', (run.x0 + run.x1) / 2, 0.55, run.z);
      /* 게이트 — 열린 두 짝 + 노란 안전 기둥 */
      gaps.forEach(function (gp) {
        [-1, 1].forEach(function (sd) {
          var gx = sd < 0 ? gp[0] : gp[1];
          post.box(0.16, 2.3, 0.16, '#e8b420', gx, 1.15, run.z);
          post.box(0.24, 0.06, 0.24, '#c9921a', gx, 2.31, run.z);
          /* 열린 문짝 */
          var leaf = new T.Group();
          var lm = new MB('meshFine'), lf = new MB('metal');
          lm.add(new T.PlaneGeometry(1.35, 1.75), null, M(0.68, 0.9, 0, 0, 0, 0));
          lf.box(1.4, 0.06, 0.06, '#e8b420', 0.7, 1.79, 0);
          lf.box(1.4, 0.06, 0.06, '#e8b420', 0.7, 0.06, 0);
          lf.box(0.06, 1.8, 0.06, '#e8b420', 0.02, 0.9, 0);
          lf.box(0.06, 1.8, 0.06, '#e8b420', 1.38, 0.9, 0);
          addMesh(leaf, lm, mats); addMesh(leaf, lf, mats);
          leaf.position.set(gx, 0, run.z);
          leaf.rotation.y = (sd < 0 ? 1 : -1) * 1.1;
          g.add(leaf);
        });
      });
    });
    addMesh(g, post, mats); addMesh(g, mesh, mats); addMesh(g, kick, mats);
    return g;
  }

  /* ---------- 투입 도크 — 펜스 밖 파렛트를 안으로 넘기는 롤러 터널 ---------- */
  function mkDock(mats, g, x, dyn, w) {
    w = w || 2.9;
    var zOut = -9.0, zIn = -7.4;
    var m = new MB('metal'), yl = new MB('markY');
    [-1, 1].forEach(function (sd) {
      var px = x + sd * (w / 2 + 0.18);
      m.box(0.16, 2.75, 0.16, '#e8b420', px, 1.375, zOut);
      m.box(0.16, 2.75, 0.16, '#e8b420', px, 1.375, zIn);
      m.box(0.16, 0.16, 2.0, '#e8b420', px, 2.72, (zOut + zIn) / 2);
      m.box(0.1, 0.1, 2.0, '#c9921a', px, 0.55, (zOut + zIn) / 2);
    });
    m.box(w + 0.5, 0.16, 0.2, '#cfd6df', x, 2.74, zIn + 0.1);
    /* 롤러 베드 */
    m.box(w, 0.14, 1.9, '#4a525e', x, 0.46, (zOut + zIn) / 2);
    for (var i = 0; i < 9; i++) {
      m.cyl(0.045, 0.045, w - 0.1, 10, '#9aa3ae', x, 0.55, zOut + 0.12 + i * 0.20, 0, 0, Math.PI / 2);
    }
    m.box(w, 0.5, 0.1, '#2a3038', x, 0.25, zOut - 0.05);
    /* 바닥 위험 표시 */
    yl.add(new T.PlaneGeometry(w + 0.6, 0.14), null, M(x, 0.022, zIn - 0.4, -Math.PI / 2, 0, 0));
    addMesh(g, m, mats); addMesh(g, yl, mats);
    /* 안전 라이트 커튼 — 로봇 팔이 지나갈 때 깜빡인다 */
    var beams = [];
    for (var k = 0; k < 4; k++) {
      var bm = new T.Mesh(new T.BoxGeometry(w - 0.2, 0.02, 0.02),
        new T.MeshBasicMaterial({ color: 0x43e08a, transparent: true, opacity: 0.55 }));
      bm.position.set(x, 0.9 + k * 0.42, zIn + 0.06);
      g.add(bm); beams.push(bm);
    }
    if (dyn) dyn.curtains.push(beams);
    return { x: x, zOut: zOut, zIn: zIn };
  }

  /* ---------- 공법 표지판 (천장에 매다는 배너) ---------- */
  function mkBanner(mats, scene, x, title, sub, color, z, sc) {
    var key = 'bn' + title + '|' + (sub || '') + '|' + (z || 0);
    if (!TEX[key]) {
      var c = cv(512, 128), q = c.getContext('2d');
      q.fillStyle = '#12171f'; q.fillRect(0, 0, 512, 128);
      q.fillStyle = color || '#e8b420'; q.fillRect(0, 0, 14, 128);
      q.fillStyle = '#f4f8ff'; q.font = '800 46px Arial, sans-serif'; q.textBaseline = 'middle';
      q.fillText(title, 32, 52);
      q.fillStyle = '#9fb0c4'; q.font = '600 22px Arial, sans-serif';
      q.fillText(sub || '', 34, 96);
      TEX[key] = tex(c);
    }
    var sm = new T.SpriteMaterial({ map: TEX[key], transparent: true, depthWrite: false });
    var sp = new T.Sprite(sm);
    var k2 = sc || 1;
    sp.scale.set(9 * k2, 2.25 * k2, 1);
    sp.position.set(x, sc ? 7.0 : 6.3, z == null ? -PL.zWall + 1.2 : z);
    scene.add(sp);
    return sp;
  }

  /* ---------- 컨베이어(스키드 라인) ---------- */
  function mkConveyor(mats, x0, x1) {
    var g = new T.Group();
    var m = new MB('metal'), d = new MB('deck');
    var L = x1 - x0, cx = (x0 + x1) / 2;
    d.box(L, 0.16, 2.3, '#39414c', cx, 0.62, 0);
    m.box(L, 0.06, 0.1, '#5d6673', cx, 0.73, 1.05);
    m.box(L, 0.06, 0.1, '#5d6673', cx, 0.73, -1.05);
    for (var x = x0; x <= x1; x += 2.6) {
      m.box(0.14, 0.62, 0.14, '#6d7683', x, 0.31, 0.9);
      m.box(0.14, 0.62, 0.14, '#6d7683', x, 0.31, -0.9);
      m.cyl(0.09, 0.09, 2.2, 10, '#8d97a3', x, 0.70, 0, Math.PI / 2, 0, 0);
    }
    /* 구동부 */
    for (x = x0 + 6; x < x1; x += 18) {
      m.box(0.7, 0.5, 0.45, '#2f6fb5', x, 0.4, 1.35);
      m.cyl(0.16, 0.16, 0.3, 12, '#4a525e', x, 0.4, 1.62, Math.PI / 2, 0, 0);
    }
    addMesh(g, m, mats); addMesh(g, d, mats);
    return g;
  }

  /* ---------- 스키드(차체 받침) ---------- */
  function mkSkid(mats) {
    var m = new MB('metal');
    m.box(3.6, 0.14, 1.5, '#3b434e', 0, 0.07, 0);
    m.box(3.7, 0.07, 0.16, '#5d6673', 0, 0.15, 0.6);
    m.box(3.7, 0.07, 0.16, '#5d6673', 0, 0.15, -0.6);
    [[-1.4, 0.7], [1.4, 0.7], [-1.4, -0.7], [1.4, -0.7]].forEach(function (q) {
      m.box(0.16, 0.28, 0.16, '#7c8695', q[0], 0.3, q[1]);
    });
    m.box(0.9, 0.1, 1.3, '#e8b420', -1.55, 0.24, 0);
    var mesh = m.build(mats);
    var g = new T.Group(); if (mesh) g.add(mesh);
    return g;
  }

  /* ---------- 지게차 (3t 전동) ---------- */
  function mkForklift(mats) {
    var g = new T.Group();
    var b = new MB('plastic'), m = new MB('metal'), k = new MB('markK');
    b.box(1.6, 0.5, 1.15, '#f2b21a', 0, 0.62, 0);
    b.box(1.2, 0.62, 1.1, '#d99a12', -0.62, 0.80, 0);            /* 카운터웨이트 */
    b.box(0.5, 0.46, 0.9, '#2b313a', 0.24, 1.02, 0);             /* 운전석 */
    b.box(0.44, 0.14, 0.8, '#1b2028', 0.20, 1.26, 0);
    b.box(0.44, 0.44, 0.1, '#1b2028', -0.14, 1.5, 0);
    m.box(0.07, 1.5, 0.07, '#39414c', 0.62, 1.35, 0.5);
    m.box(0.07, 1.5, 0.07, '#39414c', 0.62, 1.35, -0.5);
    m.box(0.07, 1.5, 0.07, '#39414c', -0.5, 1.35, 0.5);
    m.box(0.07, 1.5, 0.07, '#39414c', -0.5, 1.35, -0.5);
    b.box(1.25, 0.08, 1.15, '#39414c', 0.06, 2.12, 0);           /* 캡 */
    /* 마스트 + 포크 캐리지 */
    m.box(0.09, 2.4, 0.14, '#4a525e', 0.80, 1.42, 0.40);
    m.box(0.09, 2.4, 0.14, '#4a525e', 0.80, 1.42, -0.40);
    m.box(0.16, 0.16, 0.93, '#39414c', 0.80, 2.62, 0);
    m.box(0.10, 2.2, 0.10, '#6d7683', 0.70, 1.35, 0.0, 0, 0, 0.12);
    var carriage = new T.Group();
    var cm = new MB('metal'), cf = new MB('markW');
    cm.box(0.12, 0.62, 0.94, '#b9c2cd', 0, 0.3, 0);
    cm.box(0.08, 0.12, 0.34, '#8d97a3', 0, 0.62, 0.26);
    cf.box(0.02, 0.18, 0.2, '#f4f8ff', 0, 0.42, -0.32);
    addMesh(carriage, cm, mats); addMesh(carriage, cf, mats);
    carriage.position.set(0.86, 0.05, 0);
    g.add(carriage);
    /* 바퀴 */
    [[0.52, 0.55], [0.52, -0.55], [-0.66, 0.52], [-0.66, -0.52]].forEach(function (q, i) {
      var r = i < 2 ? 0.29 : 0.24;
      m.cyl(r, r, 0.22, 14, '#15181d', q[0], r, q[1], Math.PI / 2, 0, 0);
      m.cyl(0.1, 0.1, 0.24, 10, '#8d97a3', q[0], r, q[1], Math.PI / 2, 0, 0);
    });
    /* 경광등 · 백색 후진등 */
    var domeMat = new T.MeshStandardMaterial({ color: '#ff8a2c', emissive: new T.Color('#ff8a2c'), emissiveIntensity: 2.4, roughness: 0.4 });
    var dome = new T.Mesh(new T.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.set(0.02, 2.2, 0.42); g.add(dome);
    addMesh(g, b, mats); addMesh(g, m, mats);
    return { group: g, carriage: carriage, dome: dome, domeMat: domeMat };
  }

  /* ---------- 자재 랙 (프레스 출하 파렛트 적재존) ---------- */
  function mkRacks(mats, g, x0, x1, z) {
    var m = new MB('metal'), d = new MB('deck');
    for (var x = x0; x < x1; x += 6.2) {
      [-1, 1].forEach(function (sd) {
        var zz = z + sd * 1.5;
        m.box(0.14, 3.2, 0.14, '#2f6fb5', x, 1.6, zz);
        m.box(0.14, 3.2, 0.14, '#2f6fb5', x + 5.6, 1.6, zz);
        [0.45, 1.55, 2.65].forEach(function (y) {
          m.box(5.6, 0.12, 0.12, '#3d84cc', x + 2.8, y, zz);
        });
        d.box(5.5, 0.05, 1.0, '#5d6673', x + 2.8, 1.58, zz + sd * 0.55);
        d.box(5.5, 0.05, 1.0, '#5d6673', x + 2.8, 2.68, zz + sd * 0.55);
      });
      m.box(0.1, 0.1, 3.1, '#3d84cc', x, 3.24, z);
      m.box(0.1, 0.1, 3.1, '#3d84cc', x + 5.6, 3.24, z);
      /* 표지 */
      var sg = new MB('markY');
      sg.box(0.9, 0.02, 0.22, '#e8b420', x + 2.8, 0.03, z + 2.4);
      addMesh(g, sg, mats);
    }
    addMesh(g, m, mats); addMesh(g, d, mats);
  }

  /* ---------- 제어반 · HMI · 삼색등 ---------- */
  function mkControl(mats, g, dyn, x, z, ry) {
    var m = new MB('metal'), d = new MB('deck');
    d.box(3.0, 2.1, 0.7, '#eef2f7', 0, 1.05, 0);
    m.box(3.06, 0.12, 0.76, '#c3cbd6', 0, 2.12, 0);
    m.box(0.08, 2.1, 0.74, '#2f6fb5', -1.5, 1.05, 0);
    for (var i = 0; i < 4; i++) m.box(0.5, 0.9, 0.06, '#dfe6ee', -1.0 + i * 0.62, 0.95, 0.37);
    var g2 = new T.Group();
    addMesh(g2, m, mats); addMesh(g2, d, mats);
    var scr = new T.Mesh(new T.PlaneGeometry(0.66, 0.44), mats.screenAuto);
    scr.position.set(0.85, 1.5, 0.37); g2.add(scr);
    dyn.screens.push(scr);
    var lamp = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 0.08, 12), new T.MeshStandardMaterial({ color: '#2a3038', emissive: new T.Color('#43e08a'), emissiveIntensity: 1.8 }));
    lamp.position.set(0.85, 2.2, 0); g2.add(lamp);
    dyn.towers.push({ lamps: [lamp], glow: { material: { color: new T.Color('#43e08a'), opacity: 0.4 } } });
    g2.position.set(x, 0, z); g2.rotation.y = ry || 0;
    g.add(g2);
    return g2;
  }

  /* ---------- 작업자 코너 (탈의·벤치·안전 게시판) ---------- */
  function mkOpsArea(mats, g, x, z) {
    var m = new MB('metal'), d = new MB('matte');
    d.box(9, 0.1, 4.6, '#c9d2dc', x, 0.06, z);
    /* 사물함 */
    for (var i = 0; i < 6; i++) {
      m.box(0.55, 1.9, 0.5, '#3f4a58', x - 3.4 + i * 0.58, 1.0, z - 1.9);
      m.box(0.52, 0.05, 0.52, '#5d6673', x - 3.4 + i * 0.58, 1.99, z - 1.9);
    }
    /* 벤치 + 테이블 */
    m.box(3.2, 0.08, 0.6, '#8d7346', x + 1.2, 0.9, z + 0.9);
    m.box(3.2, 0.08, 0.9, '#a9885a', x + 1.2, 0.42, z - 0.4);
    [[-1.4, 0.9], [1.4, 0.9], [-1.4, -0.4], [1.4, -0.4]].forEach(function (q) {
      m.box(0.1, 0.85, 0.1, '#4a525e', x + 1.2 + q[0], 0.42, z + q[1]);
    });
    addMesh(g, m, mats); addMesh(g, d, mats);
    /* 안전 게시판 */
    var bd = new MB('markW');
    bd.box(2.4, 1.4, 0.06, '#f4f8ff', x + 1.2, 2.1, z - 1.9);
    addMesh(g, bd, mats);
  }
  /* =====================================================================
     물류 상태머신 — 파렛트 적재 → 지게차 이송 → 도크 → 로봇 판넬 픽업 → 지그
     ---------------------------------------------------------------------
     실제 인과관계:
       ① 자재 랙에 날 판넬이 쌓여 파렛트가 채워진다(적재 표시등 녹색).
       ② 도크 파렛트가 비면 지게차가 랙에서 만재 파렛트를 실어 전용 차선을
          따라 도크 앞(z=-10.85)에 정지, 포크를 올려 파렛트를 도크에 안착.
       ③ 펜스 안 핸들링 로봇이 도크의 판넬을 그리퍼로 물고(판넬이 손끝을 따라
          움직인다) J1을 돌려 지그 위에 안착시킨다.
       ④ 지그가 라인 안쪽으로 슬라이드해 차체에 붙고, 용접 로봇이 타점을 친다.
     좌표: 지게차는 z ∈ [-15.05,-10.45]만, 사람은 z ≥ 5.3만, 로봇은 |z| ≤ 7.2.
     ===================================================================== */
  var PANEL_DIM = {
    floor: [1.55, 0.10, 2.50], dash: [1.45, 0.14, 0.55], side: [2.30, 0.10, 1.05],
    roof: [1.35, 0.07, 1.75], door: [0.92, 0.09, 1.12], hood: [1.30, 0.09, 0.78],
    tail: [1.24, 0.09, 0.86], glass: [1.30, 0.05, 0.80], seat: [0.55, 0.22, 0.55],
    wheel: [0.62, 0.62, 0.24], drum: [0.55, 0.85, 0.55]
  };
  function panelGeom(kind) {
    var d = PANEL_DIM[kind] || PANEL_DIM.side;
    var g = new T.BoxGeometry(d[0], d[1], d[2], 4, 1, 3);
    var p = g.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), z = p.getZ(i);
      /* 살짝 휘어진 판넬 — 가운데가 볼록 */
      var bend = (1 - Math.abs(x) / (d[0] / 2)) * 0.035 + (1 - Math.abs(z) / (d[2] / 2)) * 0.025;
      p.setY(i, p.getY(i) + bend);
    }
    g.computeVertexNormals();
    return g;
  }

  function mkPalletMesh(mats) {
    var g = new T.Group();
    var m = new MB('metal'), w = new MB('matte');
    w.box(1.25, 0.09, 1.05, '#9a7b48', 0, 0.045, 0);
    for (var i = 0; i < 3; i++) w.box(0.12, 0.1, 1.05, '#7d6237', -0.5 + i * 0.5, 0.14, 0);
    for (i = 0; i < 5; i++) w.box(1.2, 0.05, 0.14, '#b08a52', 0, 0.2, -0.45 + i * 0.22);
    m.box(1.2, 0.02, 1.0, '#cfd6df', 0, 0.23, 0);
    addMesh(g, m, mats); addMesh(g, w, mats);
    return g;
  }

  function makeFlow(scene, mats, dyn, cfg) {
    var docks = cfg.docks || [];
    var rackX = cfg.rackX || [];
    var A = { checks: 0, violations: 0, list: [], last: {} };

    /* ---------- 판넬 스택(도크 위) — 인스턴스 한 벌 ---------- */
    var CAP = Math.max(8, docks.length * 8 + 8);
    var stackGeo = panelGeom('side');
    var stackMat = new T.MeshStandardMaterial({
      color: '#b8c0cb', roughness: 0.38, metalness: 0.66,
      envMap: mats.metal.envMap, envMapIntensity: 0.9
    });
    var stack = new T.InstancedMesh(stackGeo, stackMat, CAP);
    stack.frustumCulled = false;
    stack.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(stack);
    var _m1 = new T.Matrix4(), _q1b = new T.Quaternion(), _e1b = new T.Euler(), _v1 = new T.Vector3(), _s1b = new T.Vector3();
    var slotOf = {};   /* dockIndex → instance index */

    /* ---------- 도크별 상태 ---------- */
    var D = docks.map(function (d, i) {
      var dim = PANEL_DIM[d.part] || PANEL_DIM.side;
      var mesh = new T.Mesh(panelGeom(d.part), mats.panel);
      mesh.visible = false;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      var st = {
        x: d.x, part: d.part, line: d.line || '', dim: dim, mesh: mesh,
        layers: 6, maxLayers: 6, phase: (i * 0.37) % 1, st: 'wait', t: 0,
        carried: false, jigZ: d.jigZ == null ? -4.0 : d.jigZ, jigY: 1.05,
        handler: d.handler, pickZ: -8.55, baseZ: -6.30,
        onPlaced: d.onPlaced || null, empty: false, needRefill: false, i: i
      };
      slotOf[i] = i * 8;
      /* 도크 위 나무 파렛트 — 판넬 더미가 그 위에 쌓인다 */
      var pal = mkPalletMesh(mats);
      pal.position.set(d.x, 0, -8.55);
      scene.add(pal);
      return st;
    });

    /* ---------- 지게차 ---------- */
    var lifts = [];
    var NLIFT = cfg.lifts || 3;
    var liftY = {};
    for (var li = 0; li < NLIFT; li++) {
      var f = mkForklift(mats);
      scene.add(f.group);
      var load = mkPalletMesh(mats);
      load.visible = false;
      f.group.add(load);
      load.position.set(1.12, 0.1, 0);
      var ixx = (cfg.x0 || 0) + 30 + li * 26;
      liftY[li] = { unit: f, load: load, x: ixx,
        z: -12.6 - (li % 2) * 1.6, ry: Math.PI, job: null, st: 'idle', t: 0, forkY: 0.12, target: null, path: [], pi: 0 };
      lifts.push(liftY[li]);
      f.group.position.set(liftY[li].x, 0, liftY[li].z);
      f.group.rotation.y = liftY[li].ry;
    }

    /* ---------- 자재 랙의 만재 파렛트 더미 ---------- */
    var rackPallets = [];
    rackX.forEach(function (rx) {
      for (var k = 0; k < 2; k++) {
        var p = mkPalletMesh(mats);
        p.position.set(rx + k * 3.1, 0, -17.0);
        scene.add(p);
        rackPallets.push(p);
      }
    });

    /* ---------- 지게차 경로 ---------- */
    function lanePath(fromX, toX, dockX, zTarget) {
      var pts = [];
      var zLane = -12.6;
      if (Math.abs(fromX - dockX) > 0.4) {
        pts.push([fromX, zLane]);
      }
      pts.push([dockX, zLane]);
      pts.push([dockX, zTarget]);
      return pts;
    }

    /* ---------- 잡 배정 ---------- */
    function assignJobs() {
      for (var i = 0; i < D.length; i++) {
        var d = D[i];
        if (d.st === 'waitEmpty' && !d.jobbed) {
          /* 비어 있고 아직 배차 안 된 도크 */
          for (var l = 0; l < lifts.length; l++) {
            if (!lifts[l].job) {
              var L2 = lifts[l];
              L2.job = d;
              L2.st = 'toRack';
              var rx = rackX.length ? rackX[(l * 3) % rackX.length] : cfg.rackX0;
              L2.path = [[L2.x, -14.4], [rx, -14.4]];
              L2.pi = 0;
              d.jobbed = true;
              d.st = 'refillQueued';
              break;
            }
          }
        }
      }
    }

    function stepLift(L2, dt, mode) {
      var sp = (mode === 'alarm' ? 0 : (mode === 'teach' ? 0.4 : 1)) * 2.6;
      if (!L2.job) {
        /* 대기 — 살짝 흔들리며 경광등만 돈다 */
        L2.t += dt;
        return;
      }
      var d = L2.job;
      if (L2.st === 'toRack' || L2.st === 'toDock' || L2.st === 'away') {
        var tgt = L2.path[L2.pi];
        if (!tgt) { L2.st = L2.st === 'toRack' ? 'load' : (L2.st === 'toDock' ? 'drop' : 'done'); L2.t = 0; return; }
        var dx = tgt[0] - L2.x, dz = tgt[1] - L2.z;
        var dist = Math.hypot(dx, dz);
        if (dist < 0.12) {
          L2.x = tgt[0]; L2.z = tgt[1];
          L2.pi++;
          if (L2.pi >= L2.path.length) { L2.st = L2.st === 'toRack' ? 'load' : (L2.st === 'toDock' ? 'drop' : 'done'); L2.t = 0; }
          return;
        }
        /* 회전 후 직진 — 차체 각도가 목표와 다르면 먼저 돈다 */
        var wantRy = Math.atan2(-dz, dx);
        var da = Math.atan2(Math.sin(wantRy - L2.ry), Math.cos(wantRy - L2.ry));
        if (Math.abs(da) > 0.35) {
          L2.ry += clamp(da, -1.9 * dt * (mode === 'alarm' ? 0 : 1), 1.9 * dt * (mode === 'alarm' ? 0 : 1));
          L2.x += Math.cos(L2.ry) * -0.0;
          return;
        }
        L2.ry += clamp(da, -3 * dt, 3 * dt);
        var step = Math.min(dist, sp * dt);
        L2.x += dx / dist * step; L2.z += dz / dist * step;
        L2.unit.group.position.set(L2.x, 0, L2.z);
        L2.unit.group.rotation.y = L2.ry;
        return;
      }
      L2.t += dt;
      if (L2.st === 'load') {
        /* 포크를 올려 랙 파렛트를 든다 */
        L2.forkY = Math.min(1.35, L2.forkY + dt * 1.1);
        L2.unit.carriage.position.y = 0.05 + L2.forkY * 0.55;
        if (L2.t > 1.6) {
          L2.load.visible = true;
          L2.unit.carriage.position.y = 0.05 + 0.35;
          L2.forkY = 0.35;
          L2.st = 'toDock';
          L2.path = lanePath(L2.x, d.x, d.x, -10.85);
          L2.path = [[L2.x, -12.6], [d.x, -12.6], [d.x, -10.85]];
          L2.pi = 0;
          L2.t = 0;
        }
        return;
      }
      if (L2.st === 'drop') {
        /* 도크에 안착 — 포크를 내리고 파렛트를 놓는다 */
        L2.forkY = Math.max(0.0, L2.forkY - dt * 0.9);
        L2.unit.carriage.position.y = 0.05 + L2.forkY * 0.55;
        if (L2.t > 1.2) {
          d.layers = d.maxLayers;
          d.st = 'wait'; d.t = 0; d.empty = false; d.needRefill = false;
          L2.load.visible = true;           /* 빈 파렛트 회수 */
          L2.t = 0;
          L2.st = 'away';
          L2.path = [[d.x, -10.85], [d.x, -12.6], [L2.x, -12.6]];
          L2.pi = 0;
        }
        return;
      }
      if (L2.st === 'away') {
        L2.forkY = Math.max(0.0, L2.forkY - dt * 0.9);
        L2.unit.carriage.position.y = 0.05 + L2.forkY * 0.55;
        return;
      }
      if (L2.st === 'done') {
        L2.load.visible = false;
        L2.job = null; L2.st = 'idle'; L2.t = 0;
        if (d) { d.jobbed = false; }
        return;
      }
    }

    /* ---------- 핸들링 로봇 상태머신 ---------- */
    function stepDock(d, dt, mode) {
      var sp = (mode === 'alarm' ? 0 : (mode === 'teach' ? 0.35 : 1));
      var r = d.handler;
      if (!r) return;
      d.t += dt * sp;
      var pick = [d.x, 1.05, d.pickZ];
      var liftPt = [d.x, 1.75, d.pickZ + 0.55];
      var overJig = [d.x, 1.75, d.jigZ];
      var jigPt = [d.x, d.jigY, d.jigZ];
      var home = [d.x, 1.55, -2.55];
      if (d.st === 'wait') {
        r.hs = { tgt: home, pitch: 1.5 };
        if (d.layers > 0 && d.t > 0.6 && !d.empty) { d.st = 'reach'; d.t = 0; }
        return;
      }
      if (d.st === 'reach') {
        r.hs = { tgt: pick, pitch: 1.62 };
        if (r.tipErr < 0.05 && d.t > 0.6) { d.st = 'grip'; d.t = 0; }
        if (d.t > 5) { d.st = 'wait'; d.t = 0; }
        return;
      }
      if (d.st === 'grip') {
        r.hs = { tgt: pick, pitch: 1.62 };
        if (d.t > 0.32) {
          d.carried = true; d.layers--; d.mesh.visible = true;
          d.st = 'lift'; d.t = 0;
        }
        return;
      }
      if (d.st === 'lift') {
        r.hs = { tgt: liftPt, pitch: 1.5 };
        if (d.t > 0.5) { d.st = 'swing'; d.t = 0; }
        return;
      }
      if (d.st === 'swing') {
        r.hs = { tgt: overJig, pitch: 1.35 };
        if (d.t > 0.95) { d.st = 'place'; d.t = 0; }
        return;
      }
      if (d.st === 'place') {
        r.hs = { tgt: jigPt, pitch: 1.35 };
        if (d.t > 0.6) {
          d.carried = false;
          d.st = 'slide'; d.t = 0;
          d.slideT = 0;
        }
        return;
      }
      if (d.st === 'slide') {
        r.hs = { tgt: [d.x, 1.55, -2.55], pitch: 1.5 };
        d.slideT += dt * sp;
        var f = clamp(d.slideT / 1.1, 0, 1);
        var z = d.jigZ + (-1.05 - d.jigZ) * smoothstep(f);
        d.slideZ = z;
        d.mesh.visible = true;
        if (f >= 1) {
          d.mesh.visible = false;
          if (d.onPlaced) d.onPlaced(d);
          d.st = 'wait'; d.t = 0;
          if (d.layers <= 0) { d.st = 'waitEmpty'; d.t = 0; d.empty = true; }
        }
        return;
      }
      if (d.st === 'waitEmpty') {
        r.hs = { tgt: home, pitch: 1.5 };
        if (d.layers > 0) { d.st = 'wait'; d.t = 0; }
      }
    }

    /* ---------- 프레임 갱신 ---------- */
    var _pm = new T.Matrix4(), _off = new T.Matrix4();
    function updatePanels(t) {
      for (var i = 0; i < D.length; i++) {
        var d = D[i];
        var i0 = slotOf[i];
        for (var k = 0; k < 8; k++) {
          var idx = i0 + k;
          var on = k < d.layers;
          var y = 0.30 + k * (d.dim[1] + 0.045);
          if (on) {
            _m1.compose(_v1.set(d.x, y, -8.55), _q1b.setFromEuler(_e1b.set(0, 0, 0)), _s1b.set(d.dim[0] / PANEL_DIM.side[0], d.dim[1] / PANEL_DIM.side[1], d.dim[2] / PANEL_DIM.side[2]));
          } else {
            _m1.makeScale(0.0001, 0.0001, 0.0001);
          }
          stack.setMatrixAt(idx, _m1);
        }
        /* 손에 든 판넬 · 지그 위 판넬 */
        if (d.carried || d.st === 'slide') {
          if (d.carried) {
            var fm = d.handler.mFlange;
            if (fm) {
              _off.compose(_v1.set(0, 0.06, 0), _q1b.identity(), _s1b.set(1, 1, 1));
              _pm.multiplyMatrices(fm, _off);
              d.mesh.matrix.copy(_pm);
            }
          } else {
            _pm.compose(_v1.set(d.x, d.jigY - 0.02, d.slideZ == null ? d.jigZ : d.slideZ),
              _q1b.setFromEuler(_e1b.set(0, 0, 0)), _s1b.set(1, 1, 1));
            d.mesh.matrix.copy(_pm);
          }
        }
      }
      stack.instanceMatrix.needsUpdate = true;
    }

    /* ---------- 좌표 감사 ---------- */
    function audit(t) {
      A.checks++;
      var bad = [];
      /* 1) 지게차는 전용 차선 안에만 */
      for (var i = 0; i < lifts.length; i++) {
        var L2 = lifts[i];
        if (L2.z > PL.zLane1 + 0.02 || L2.z < PL.zLane0 - 0.02) bad.push('lift' + i + ' z=' + L2.z.toFixed(2));
        if (L2.x < cfg.x0 + 1 || L2.x > cfg.x1 - 1) bad.push('lift' + i + ' x=' + L2.x.toFixed(1));
        /* 2) 지게차 ↔ 셀(펜스) 거리 */
        if (Math.abs(L2.z) < Math.abs(PL.zFence) + 2.6) bad.push('lift' + i + ' fence');
      }
      /* 3) 사람은 지게차 차선·자재 랙 구역에 발을 들이지 않는다 */
      dyn.crowds.forEach(function (cr) {
        cr.people.forEach(function (p) {
          /* 실내 공장 구역 안의 사람만 검사한다(야드·트랙 검사원은 야외) */
          if (p.x < cfg.x0 - 4 || p.x > cfg.x1 + 4 || Math.abs(p.z) > PL.zWall) return;
          if (p.z < PL.zLane1 + 0.25 && p.z > PL.zLane0 - 0.25) bad.push('person in lane z=' + p.z.toFixed(2));
          if (p.z < PL.zLane0 - 0.25) bad.push('person beyond lane z=' + p.z.toFixed(2));
          /* 5) 지게차 ↔ 사람 최소 이격 */
          for (var li2 = 0; li2 < lifts.length; li2++) {
            var L3 = lifts[li2];
            var d2 = Math.hypot(L3.x - p.x, L3.z - p.z);
            if (d2 < 2.2) bad.push('lift' + li2 + '-person d=' + d2.toFixed(2));
          }
        });
      });
      /* 4) 용접 로봇 손끝은 펜스를 넘지 않는다 */
      dyn.fleets.forEach(function (fl) {
        fl.robots.forEach(function (r) {
          if (r.kind === 'handler') return;
          var e = r.mFlange.elements;
          var tz = e[13 + 2] + e[6] * r.tipLen;
          if (Math.abs(tz) > PL.zFence - 0.05) bad.push('armTip z=' + tz.toFixed(2));
        });
      });
      if (bad.length) {
        A.violations += bad.length;
        A.list = bad.slice(0, 12);
        A.last = { t: t, bad: A.list };
      }
      return bad.length;
    }

    return {
      docks: D, lifts: lifts,
      update: function (t, dt, mode) {
        assignJobs();
        for (var i = 0; i < D.length; i++) stepDock(D[i], dt, mode);
        for (var l = 0; l < lifts.length; l++) stepLift(lifts[l], dt, mode);
        updatePanels(t);
      },
      audit: audit, auditState: A,
      refill: function (i) { if (D[i]) { D[i].layers = D[i].maxLayers; D[i].st = 'wait'; D[i].empty = false; D[i].jobbed = false; } }
    };
  }
  /* =====================================================================
     ① 차체 공장 (BIW) — 5개 라인 × 8 스테이션, 로봇 235대
     ---------------------------------------------------------------------
     FLOOR(프론트/센터/리어) → SIDE(LH/RH) → BB(메인벅·대쉬·루프) →
     MOVING(도어·후드·테일게이트) → BODY COMPLETE(정도검사·도장 반출)
     각 라인은 펜스로 둘러싼 독립 셀이고, 북쪽 도크로만 판넬이 들어온다.
     ===================================================================== */
  /* =====================================================================
     ① 차체 공장 (BIW) — 분기·합류형 레이아웃 · 5단계 공정 인터록
     ---------------------------------------------------------------------
     실제 자동차 차체 공장의 평면을 따른다.
       · 본라인(스파인)은 X축 한 줄, 서브라인은 펜스 밖 베이에서 본라인과
         수직/평행으로 갈라졌다가 다시 합류한다(ㄱ자 · T자 분기).
       · 리어플로워: 프레임 서브라인 + 판넬 서브라인 → 리프터 → 2층 덱 →
         메리지 존 → 본라인 FLOOR 스테이션.
       · 사이드: RH(북측)·LH(남측) 서브라인 → 행거 → 메인벅 게이트 지그.
       · 메인벅: 좌우 사이드 게이트가 닫히며 지오메트리를 잡고 용접한다.
       · 무빙: 도어·후드·테일게이트를 턴테이블 셀에서 소조립해 셔틀 투입.
     모든 셀은 같은 택트 시계(BIW_TAKT)를 쓰고, 한 사이클이
       반출 → 투입 → 클램프 → 포지셔너 인덱스 → 용접 → 복귀 → 언클램프 → 대기
     순서를 지킨다. 로봇은 자기 차례가 아니면 홈 자세로 선다.
     ===================================================================== */
  var BIW_LEN = 64, BIW_N = 8;
  var BIW_TAKT = 12.0;                    /* 공장 전체 택트(초) */

  /* 택트 안의 공정 위상 — 모든 셀이 이 표를 따른다 */
  var WP = {
    out: [0.00, 0.09],       /* 이송 · 반출 */
    load: [0.09, 0.25],      /* 투입 */
    clamp: [0.25, 0.31],     /* 클램프 고정 */
    index: [0.31, 0.38],     /* 포지셔너 작업각 */
    weld: [0.38, 0.72],      /* 용접 */
    back: [0.72, 0.78],      /* 포지셔너 복귀 */
    unclamp: [0.78, 0.84],   /* 언클램프 */
    hold: [0.84, 1.00]       /* 홈 대기 */
  };
  function bseg(p, w) { return clamp((p - w[0]) / (w[1] - w[0]), 0, 1); }
  function bsm(p, w) { return smoothstep(bseg(p, w)); }
  function bin(p, w) { return p >= w[0] && p < w[1]; }

  var BIW_DEF = [
    { id: 'floor', emoji: '🟨', name: 'FLOOR', sub: 'UNDERBODY · REAR FLOOR MARRY', color: '#e8b420', robots: 56 },
    { id: 'side', emoji: '🟦', name: 'SIDE', sub: 'INNER / OUTER LH · RH', color: '#2f6fb5', robots: 62 },
    { id: 'bb', emoji: '🟩', name: 'BB', sub: 'MAIN BUCK · DASH · ROOF · RESPOT', color: '#1f9d55', robots: 54 },
    { id: 'moving', emoji: '🟧', name: 'MOVING', sub: 'DOOR · HOOD · TAILGATE', color: '#e07a2c', robots: 48 },
    { id: 'complete', emoji: '⬜', name: 'COMPLETE', sub: 'INSPECTION · BIW OUT', color: '#8b5cf6', robots: 34 }
  ];
  function biwX0(i) { return -160.5 + i * 65; }

  /* ---------- 차체 공장 구역 단면 ---------- */
  var BZ = {
    fence: 7.5,
    bayN0: -8.0, bayN1: -17.6, fenceN: -17.8,
    bayS0: 8.0, bayS1: 15.6, fenceS: 15.8,
    lane0: -23.4, lane1: -18.6, rack: -25.2,
    walk0: 8.6, walk1: 11.4, walkB0: 16.6, walkB1: 19.4,
    wall: 27.0, wallH: 10.0, inW0: 5.5, inW1: 7.15
  };



  /* ---------- 차체 키트: 단계별로 합쳐진 지오메트리(차 한 대 = 메시 2개) ---------- */
  function bodyKit() {
    var K = { stages: [], trim: null };
    function build(k) {
      var P = new MB('panel'), M2 = new MB('metal');
      /* ① 언더바디 */
      M2.box(4.30, 0.10, 0.16, '#2b313a', 0, 0.10, 0.70);
      M2.box(4.30, 0.10, 0.16, '#2b313a', 0, 0.10, -0.70);
      [1.72, 0.60, -0.62, -1.70].forEach(function (cx) { M2.box(0.14, 0.12, 1.48, '#2b313a', cx, 0.16, 0); });
      P.box(4.28, 0.07, 1.48, '#c3cad4', 0, 0.33, 0);
      P.box(0.10, 0.05, 1.44, '#aeb6c1', 0, 0.37, 0);
      P.box(2.10, 0.13, 0.36, '#b6bec9', -0.20, 0.40, 0);
      P.box(3.90, 0.06, 0.12, '#aeb6c1', 0, 0.38, 0.56);
      P.box(3.90, 0.06, 0.12, '#aeb6c1', 0, 0.38, -0.56);
      [[1.30, 0.56], [1.30, -0.56], [-1.34, 0.56], [-1.34, -0.56]].forEach(function (q) {
        M2.cyl(0.14, 0.16, 0.30, 12, '#8d97a3', q[0], 0.52, q[1]);
        M2.box(0.32, 0.05, 0.32, '#7c8695', q[0], 0.70, q[1]);
      });
      if (k >= 1) {   /* ② 대쉬 */
        P.box(0.62, 0.50, 1.44, '#c3cad4', 0.96, 0.66, 0, 0, 0, -0.42);
        P.box(0.10, 0.12, 1.36, '#aeb6c1', 0.52, 0.96, 0);
        P.box(0.07, 0.44, 0.13, '#aeb6c1', 0.52, 0.76, 0.60);
        P.box(0.07, 0.44, 0.13, '#aeb6c1', 0.52, 0.76, -0.60);
        M2.box(0.36, 0.10, 1.24, '#39414c', 0.80, 0.90, 0);
      }
      if (k >= 2) {   /* ③ 사이드 */
        [-1, 1].forEach(function (sd) {
          var LOW = [[-2.14, 0.34], [-2.12, 0.72], [-1.95, 0.82], [-1.30, 0.88], [-0.95, 0.93],
            [0.95, 0.93], [1.35, 0.90], [1.95, 0.84], [2.12, 0.68], [2.14, 0.34]];
          var sh = new T.Shape();
          sh.moveTo(LOW[0][0], LOW[0][1]);
          for (var i = 1; i < LOW.length; i++) sh.lineTo(LOW[i][0], LOW[i][1]);
          sh.lineTo(2.14, 0.20); sh.lineTo(-2.14, 0.20); sh.closePath();
          var pg = new T.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1, steps: 1 });
          P.add(pg, '#c3cad4', M(0, 0, sd * 0.78, 0, 0, 0));
        });
        P.box(0.10, 0.66, 1.48, '#c3cad4', 2.10, 0.60, 0);
        P.box(0.10, 0.62, 1.48, '#c3cad4', -2.10, 0.60, 0);
        /* 휠 하우스 */
        [-1, 1].forEach(function (sd) {
          [1.30, -1.34].forEach(function (cx) {
            M2.cyl(0.42, 0.42, 0.10, 12, '#9aa3ae', cx, 0.56, sd * 0.80, Math.PI / 2, 0, 0);
          });
        });
      }
      if (k >= 3) {   /* ④ 루프 · 필러 */
        P.box(1.52, 0.05, 1.40, '#c3cad4', -0.10, 1.36, 0);
        [[0.66, 0.68], [0.66, -0.68], [-0.68, 0.68], [-0.68, -0.68], [-0.12, 0.70], [-0.12, -0.70]].forEach(function (q) {
          P.box(0.07, 0.50, 0.07, '#c3cad4', q[0], 1.12, q[1], 0, 0, q[0] > 0 ? 0.40 : -0.30);
        });
        P.box(1.46, 0.06, 0.06, '#aeb6c1', -0.10, 1.32, 0.68);
        P.box(1.46, 0.06, 0.06, '#aeb6c1', -0.10, 1.32, -0.68);
      }
      if (k >= 4) {   /* ⑤ 도어 · 후드 · 테일게이트 */
        [-1, 1].forEach(function (sd) {
          [[0.02, 0.98], [-1.02, 0.98]].forEach(function (q) {
            P.box(0.92, 0.72, 0.07, '#c3cad4', q[0], 0.62, sd * 0.83);
            M2.box(0.80, 0.05, 0.03, '#7c8695', q[0], 0.26, sd * 0.87);
          });
        });
        P.box(1.28, 0.07, 0.80, '#c3cad4', 1.62, 0.86, 0, 0, 0, -0.06);
        P.box(0.72, 0.07, 0.94, '#c3cad4', -1.62, 0.86, 0, 0, 0, 0.05);
      }
      return { p: geoOf(P), t: geoOf(M2) };
    }
    for (var k = 0; k <= 4; k++) K.stages.push(build(k));
    return K;
  }

  /* =====================================================================
     ①-1 리어플로워 메리지 셀 — 2층 덱 · 1층 가대 · 클램프 지그 · 프레임/판넬 결합
     ---------------------------------------------------------------------
     현장 리어플로워라인 영상(2층 덱 위 핸들링 로봇 · 1층 스팟 로봇 · 붉은
     클램프 지그 · 굵은 보라 드레스팩)을 그대로 옮긴 공정이다.
       · 2층 메자닌 덱(노란 난간 · 사다리) 위 핸들링 로봇 2대가 덱 앞 매거진에서
         리어 플로어 프레임과 플로어 판넬을 각각 집어 난간 너머 지그로 내려 놓는다.
         프레임이 먼저, 판넬이 그 위로 → 이것이 메리지(결합)다.
       · 1층 흰 가대 위 스팟 로봇 4대가 지그를 둘러싸고, 붉은 클램프가 판넬
         플랜지를 물면 C-건으로 동시에 타점을 찍는다(용접 스파크).
       · 결합체는 셔틀 레일을 타고 라인 쪽으로 넘어가 지나가는 차체에 얹힌다.
     좌표: 셀은 z ∈ [-7.3,-1.2] 안쪽, 덱 위 로봇도 펜스(|z|=7.5)를 넘지 않는다.
     ===================================================================== */
  var MARRY = {
    x: -136.2, x0: -145.0, x1: -127.6,
    deckY: 2.05, deckZ0: -7.30, deckZ1: -5.10, robotZ: -6.10,
    jigZ: -4.55, jigY: 1.22, magZ: -6.90, magTop: 2.42,
    spotZ: -2.35, cycle: 12.0, stations: [2, 3]
  };

  /* 리어 플로어 부품 2종 — 프레임(사이드·크로스 멤버)과 판넬(터널·스페어 웰) */
  var MARRY_GEO = null;
  function marryGeo() {
    if (MARRY_GEO) return MARRY_GEO;
    var f = new MB('metal'), p = new MB('panel');
    /* ① 프레임 — 좌우 사이드 멤버 + 크로스 멤버 + 마운트 브래킷 */
    [-1, 1].forEach(function (sd) {
      f.box(2.62, 0.15, 0.17, '#7b8592', 0, 0.095, sd * 0.87);
      f.box(2.62, 0.05, 0.27, '#a3adb9', 0, 0.185, sd * 0.87);
      f.box(0.26, 0.19, 0.26, '#6d7683', -1.10, 0.095, sd * 0.87);
      f.box(0.26, 0.19, 0.26, '#6d7683', 1.10, 0.095, sd * 0.87);
    });
    [-0.86, -0.12, 0.58, 1.16].forEach(function (cx) {
      f.box(0.15, 0.14, 1.74, '#7b8592', cx, 0.085, 0);
      f.box(0.15, 0.05, 1.90, '#a3adb9', cx, 0.175, 0);
    });
    f.cyl(0.07, 0.07, 0.24, 8, '#5d6673', -0.86, 0.14, 0.30);
    f.cyl(0.07, 0.07, 0.24, 8, '#5d6673', 0.58, 0.14, -0.30);
    /* ② 판넬 — 변속기 터널 · 스페어 타이어 웰 · 보강 리브 */
    p.box(2.52, 0.07, 1.86, '#c4ccd6', 0, 0.045, 0);
    p.cyl(0.30, 0.30, 2.46, 12, '#c6cdd7', 0, 0.135, 0.26, 0, 0, Math.PI / 2);
    p.box(2.52, 0.05, 0.84, '#c6cdd7', 0, 0.155, 0.26);
    p.cyl(0.46, 0.42, 0.12, 14, '#aeb6c1', -0.66, 0.02, -0.46);
    p.cyl(0.32, 0.28, 0.07, 12, '#98a2ae', -0.66, 0.075, -0.46);
    [-0.10, 0.66, 1.06].forEach(function (cx) {
      p.box(0.07, 0.05, 1.52, '#c6cdd7', cx, 0.095, -0.14);
    });
    p.box(2.56, 0.05, 0.09, '#c6cdd7', 0, 0.06, 0.925);
    p.box(2.56, 0.05, 0.09, '#c6cdd7', 0, 0.06, -0.925);
    p.box(0.09, 0.05, 1.90, '#c6cdd7', 1.265, 0.06, 0);
    p.box(0.09, 0.05, 1.90, '#c6cdd7', -1.265, 0.06, 0);
    MARRY_GEO = { frame: geoOf(f), panel: geoOf(p) };
    return MARRY_GEO;
  }

  /* 임의의 두 점을 잇는 원기둥 — 드레스팩(굵은 케이블) 늘어짐을 그린다 */
  var _mryQ = new T.Quaternion(), _mryV = new T.Vector3(), _mryV2 = new T.Vector3(),
    _mryM = new T.Matrix4(), _mryS = new T.Vector3(1, 1, 1), _mryUp = new T.Vector3(0, 1, 0);
  function mbSeg(mb, ax, ay, az, bx, by, bz, rad, col) {
    _mryV.set(bx - ax, by - ay, bz - az);
    var len = _mryV.length();
    if (len < 1e-4) return;
    _mryQ.setFromUnitVectors(_mryUp, _mryV.normalize());
    _mryM.compose(_mryV2.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _mryQ, _mryS);
    mb.add(new T.CylinderGeometry(rad, rad, len, 6), col, _mryM);
  }
  function mbCable(mb, x0, y0, z0, x1, y1, z1, sag, rad, col) {
    var n = 5;
    for (var i = 0; i < n; i++) {
      var a = i / n, b = (i + 1) / n;
      mbSeg(mb,
        lerp(x0, x1, a), lerp(y0, y1, a) - Math.sin(Math.PI * a) * sag, lerp(z0, z1, a),
        lerp(x0, x1, b), lerp(y0, y1, b) - Math.sin(Math.PI * b) * sag, lerp(z0, z1, b),
        rad, col);
    }
  }


  /* ---------- 부품 지오메트리 ---------- */
  var BIW_PG = {};
  function biwSideGeo() {
    var P = new MB('panel'), M2 = new MB('metal');
    P.box(4.20, 0.28, 0.055, '#c3cad4', 0, 0.17, 0);            /* 하단 벨트 */
    P.box(4.20, 0.16, 0.055, '#c3cad4', 0, 1.02, 0);            /* 루프 레일 */
    P.box(0.20, 0.94, 0.055, '#c3cad4', -2.02, 0.62, 0);        /* 리어 필러 */
    P.box(0.14, 0.86, 0.055, '#c3cad4', -0.66, 0.60, 0);        /* B 필러 */
    P.box(0.16, 0.86, 0.055, '#c3cad4', 1.34, 0.60, 0);         /* A 필러 */
    P.box(0.20, 0.96, 0.055, '#c3cad4', 2.02, 0.60, 0);         /* 프론트 필러 */
    P.box(1.30, 0.10, 0.070, '#aeb6c1', -1.34, 0.29, 0);
    P.box(0.96, 0.08, 0.075, '#aeb6c1', 0.34, 0.29, 0);
    M2.box(0.10, 0.30, 0.12, '#8d97a3', -1.55, 0.16, 0);
    M2.box(0.10, 0.30, 0.12, '#8d97a3', 1.62, 0.16, 0);
    M2.box(4.16, 0.05, 0.17, '#7c8695', 0, 0.03, 0);
    return { p: geoOf(P), m: geoOf(M2) };
  }
  function biwPartGeo(kind) {
    if (BIW_PG[kind]) return BIW_PG[kind];
    var o = { geo: null, m: null, len: 2.6, w: 1.6, h: 0.3, jy: 0.62 };
    if (kind === 'frame') { o.geo = marryGeo().frame; o.len = 2.62; o.w = 1.74; o.h = 0.26; }
    else if (kind === 'panel') { o.geo = marryGeo().panel; o.len = 2.56; o.w = 1.90; o.h = 0.24; }
    else if (kind === 'side') {
      var sp = biwSideGeo(); o.geo = sp.p; o.m = sp.m;
      o.len = 4.20; o.w = 0.10; o.h = 1.10; o.jy = 0.62;
    } else if (kind === 'dash') {
      var d = new MB('panel'), dm = new MB('metal');
      d.box(0.62, 0.52, 1.44, '#c3cad4', 0, 0.26, 0, 0, 0, -0.42);
      d.box(0.10, 0.12, 1.36, '#aeb6c1', -0.28, 0.56, 0);
      dm.box(0.34, 0.10, 1.24, '#39414c', -0.16, 0.50, 0);
      o.geo = geoOf(d); o.m = geoOf(dm); o.len = 1.50; o.w = 1.46; o.h = 0.60; o.jy = 0.66;
    } else if (kind === 'roof') {
      var r = new MB('panel');
      r.box(1.70, 0.06, 1.32, '#c3cad4', 0, 0.06, 0);
      r.box(1.30, 0.05, 1.05, '#c9d2dc', 0, 0.12, 0);
      r.box(1.72, 0.04, 0.10, '#aeb6c1', 0, 0.03, 0.64);
      r.box(1.72, 0.04, 0.10, '#aeb6c1', 0, 0.03, -0.64);
      o.geo = geoOf(r); o.len = 1.72; o.w = 1.34; o.h = 0.18; o.jy = 0.66;
    } else if (kind === 'door') {
      var dd = new MB('panel'), dd2 = new MB('metal');
      dd.box(0.96, 0.80, 0.07, '#c3cad4', 0, 0.40, 0);
      dd.box(0.96, 0.16, 0.07, '#c3cad4', 0, 1.00, 0);
      dd.box(0.09, 0.42, 0.08, '#c3cad4', -0.44, 0.72, 0);
      dd.box(0.09, 0.42, 0.08, '#c3cad4', 0.44, 0.72, 0);
      dd2.box(0.92, 0.05, 0.04, '#7c8695', 0, 0.20, 0.06);
      dd2.box(0.30, 0.06, 0.10, '#39414c', 0.28, 0.62, 0.10);
      o.geo = geoOf(dd); o.m = geoOf(dd2); o.len = 0.98; o.w = 0.14; o.h = 1.10; o.jy = 0.58;
    } else if (kind === 'hood') {
      var h = new MB('panel');
      h.box(1.34, 0.07, 0.80, '#c3cad4', 0, 0.06, 0);
      h.box(1.34, 0.05, 0.10, '#aeb6c1', 0, 0.02, 0.42);
      h.box(1.34, 0.05, 0.10, '#aeb6c1', 0, 0.02, -0.42);
      o.geo = geoOf(h); o.len = 1.36; o.w = 0.82; o.h = 0.16; o.jy = 0.64;
    } else if (kind === 'tail') {
      var t2 = new MB('panel');
      t2.box(1.26, 0.07, 0.88, '#c3cad4', 0, 0.06, 0);
      t2.box(1.10, 0.05, 0.60, '#c9d2dc', 0, 0.12, 0);
      o.geo = geoOf(t2); o.len = 1.28; o.w = 0.90; o.h = 0.18; o.jy = 0.66;
    } else { o.geo = marryGeo().frame; }
    BIW_PG[kind] = o;
    return o;
  }

  /* ---------- 파워 클램프 은행 (스윙 암 — 인스턴스 한 벌) ----------
     암 지오메트리는 +Z 로 뻗고, 피벗(원점)에서 X축으로 열린다. */
  function mkClampBank(cap) {
    var a = new MB('metal'), p = new MB('plastic');
    a.box(0.075, 0.075, 0.34, '#c8402f', 0, 0.055, 0.17);
    a.box(0.12, 0.11, 0.09, '#8d2b22', 0, 0.02, 0.02);
    a.box(0.13, 0.15, 0.11, '#cfd6df', 0, 0.02, 0.345);
    p.cyl(0.032, 0.032, 0.20, 8, '#39414c', 0, -0.055, 0.10, 0, Math.PI / 2, 0);
    var geo = mergeGeoms(a.g.concat(p.g));
    var mat = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.58, roughness: 0.44 });
    var mesh = new T.InstancedMesh(geo, mat, cap);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    var n = 0, base = [], _m = new T.Matrix4(), _qy = new T.Quaternion(),
      _qx = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(1, 1, 1);
    function set(i, ang) {
      var b = base[i];
      if (!b) return;
      _qy.setFromEuler(_e.set(0, b.ry, 0));
      _qx.setFromEuler(_e.set(ang, 0, 0));
      _qy.multiply(_qx);
      _m.compose(_p.set(b.x, b.y, b.z), _qy, _s);
      mesh.setMatrixAt(i, _m);
    }
    return {
      mesh: mesh,
      add: function (x, y, z, ry) {
        var i = n++; base.push({ x: x, y: y, z: z, ry: ry || 0 });
        set(i, -1.0); mesh.count = n; return i;
      },
      set: set,
      commit: function () { mesh.instanceMatrix.needsUpdate = true; }
    };
  }

  /* =====================================================================
     차체 현장 디테일 키트
       · 가대(Riser) — 흰 각관 4각 프레임 위에 로봇을 볼트 고정
       · RTU — 바닥 리니어 주행축 + 검은 케이블 캐리어(드래그체인) + 주행 대차
       · 제어반 줄 · 안돈 스택 라이트 · 냉각기/용접제어기 2단 랙 · 부품 박스
       · 천장 철골 트러스 · 채광창 · 노란 오버헤드 크레인 빔
       · 표찰(R1 · R2-RH · SMART COOLER …) — 캔버스 텍스처
     전부 MB(정점 색 병합)로 굽고, 반복되는 것은 인스턴싱한다.
     ===================================================================== */
  var RISER_GEO = null;
  function riserGeo() {
    if (RISER_GEO) return RISER_GEO;
    var m = new MB('metal'), yl = new MB('markY');
    var H = 1.0, lg = [-1, 1];
    lg.forEach(function (a) {
      lg.forEach(function (b) {
        m.box(0.11, H, 0.11, '#e7e2d4', a * 0.40, H / 2, b * 0.40);          /* 각관 기둥 */
        m.box(0.24, 0.045, 0.24, '#8d97a3', a * 0.40, 0.022, b * 0.40);      /* 바닥 앵커 판 */
        m.cyl(0.026, 0.026, 0.05, 8, '#cfd6df', a * 0.40, 0.05, b * 0.40);   /* 앵커 볼트 */
        m.box(0.16, 0.05, 0.16, '#b9c2cd', a * 0.40, H - 0.02, b * 0.40);    /* 상판 받침 */
      });
    });
    /* 상판 · 하판 · 가로대 · X 브레이스 */
    m.box(1.02, 0.07, 1.02, '#f2f0e6', 0, H - 0.04, 0);
    m.box(1.03, 0.012, 1.03, '#c3cbd6', 0, H + 0.002, 0);
    m.box(0.94, 0.05, 0.94, '#b9c2cd', 0, 0.34, 0);
    m.box(0.94, 0.05, 0.94, '#b9c2cd', 0, 0.68, 0);
    m.box(0.90, 0.05, 0.09, '#e7e2d4', 0, 0.34, 0.40);
    m.box(0.90, 0.05, 0.09, '#e7e2d4', 0, 0.34, -0.40);
    m.box(0.09, 0.05, 0.90, '#e7e2d4', 0.40, 0.68, 0);
    m.box(0.09, 0.05, 0.90, '#e7e2d4', -0.40, 0.68, 0);
    m.box(0.86, 0.05, 0.06, '#cfd6df', 0, 0.51, 0.40, 0, 0, 0.82);
    m.box(0.86, 0.05, 0.06, '#cfd6df', 0, 0.51, -0.40, 0, 0, -0.82);
    yl.box(0.60, 0.03, 0.10, '#e8b420', 0, H + 0.012, 0.45);
    RISER_GEO = geoOf(m);
    return RISER_GEO;
  }
  function mkRisers(mats, cap) {
    var geo = riserGeo();
    var mat = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.52, envMap: mats.metal.envMap, envMapIntensity: 0.7 });
    var mesh = new T.InstancedMesh(geo, mat, Math.max(1, cap));
    mesh.frustumCulled = false; mesh.count = 0;
    var n = 0, _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3();
    return {
      mesh: mesh,
      add: function (x, z, ry, h) {
        if (n >= cap) return -1;
        _q.setFromEuler(_e.set(0, ry || 0, 0));
        _m.compose(_p.set(x, 0, z), _q, _s.set(1, h || 0.7, 1));
        mesh.setMatrixAt(n, _m);
        mesh.count = ++n;
        return n - 1;
      },
      set: function (i, x, z, ry, h) {
        if (i < 0) return;
        _q.setFromEuler(_e.set(0, ry || 0, 0));
        _m.compose(_p.set(x, 0, z), _q, _s.set(1, h || 0.7, 1));
        mesh.setMatrixAt(i, _m);
        mesh.instanceMatrix.needsUpdate = true;
      },
      commit: function () { mesh.instanceMatrix.needsUpdate = true; }
    };
  }

  /* ---------- 표찰 · 명판 ---------- */
  function labelTex(text, sub, bg, fg) {
    var key = 'lb|' + text + '|' + (sub || '') + '|' + (bg || '');
    if (TEX[key]) return TEX[key];
    var c = cv(256, 96), x = c.getContext('2d');
    x.fillStyle = bg || '#f2f5f9'; x.fillRect(0, 0, 256, 96);
    x.strokeStyle = 'rgba(20,26,34,.45)'; x.lineWidth = 4; x.strokeRect(2, 2, 252, 92);
    x.fillStyle = fg || '#1d222a';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '800 ' + (sub ? 38 : 50) + 'px Arial, Helvetica, sans-serif';
    x.fillText(text, 128, sub ? 38 : 50);
    if (sub) {
      x.font = '700 22px Arial, Helvetica, sans-serif'; x.fillStyle = fg || '#3a4450';
      x.fillText(sub, 128, 74);
    }
    TEX[key] = tex(c);
    return TEX[key];
  }
  function mkLabel(parent, text, sub, x, y, z, ry, w, h, bg, fg) {
    var m = new T.Mesh(new T.PlaneGeometry(w || 1.0, h || 0.38),
      new T.MeshBasicMaterial({ map: labelTex(text, sub, bg, fg) }));
    m.position.set(x, y, z); m.rotation.y = ry || 0;
    parent.add(m);
    return m;
  }

  /* ---------- 제어반 줄 — 흰 캐비닛 + 안돈 3색 스택 라이트 + HMI ---------- */
  function mkControlRow(S, o) {
    /* o: {x0, x1, z, ry, label} — 펜스 밖 제어반 열 (로컬 좌표로 굽고 그룹을 놓는다) */
    var mats = S.mats, dyn = S.dyn;
    var body = new MB('metal'), pan = new MB('matte'), yl = new MB('markY');
    var x0 = o.x0, x1 = o.x1, z = o.z, ry = o.ry || 0;
    var span = x1 - x0;
    var w = 1.25, d = 0.62, h = 2.05, y = 0.16;
    var g = new T.Group();
    var n = Math.max(1, Math.floor(span / (w + 0.12)));
    var lamps = [];
    for (var i = 0; i < n; i++) {
      var cx = (i + 0.5) * (span / n) - span / 2;
      body.box(w, h, d, '#eef2f7', cx, y + h / 2, 0);
      body.box(w + 0.06, 0.05, d + 0.06, '#c3cbd6', cx, y + h + 0.02, 0);
      pan.box(w - 0.16, h * 0.62, 0.03, '#dfe6ee', cx, y + h * 0.62, d / 2 + 0.012);
      body.box(0.10, h * 0.9, 0.02, '#2f6fb5', cx - w / 2 + 0.06, y + h / 2, d / 2 + 0.02);
      body.box(w - 0.10, 0.035, 0.02, '#8d97a3', cx, y + h * 0.55, d / 2 + 0.005);
      body.box(0.12, 0.10, 0.12, '#8d97a3', cx, y + 0.05, d / 2 - 0.10);
      body.cyl(0.045, 0.045, 0.30, 8, '#b9c2cd', cx + w / 2 - 0.12, y + h + 0.18, 0);
      yl.box(w + 0.30, 0.03, 0.16, '#e8b420', cx, 0.018, d / 2 + 0.45);
    }
    addMesh(g, body, mats); addMesh(g, pan, mats); addMesh(g, yl, mats);
    /* 안돈 스택 라이트 — 캐비닛 위 초록·노랑·빨강 */
    for (i = 0; i < n; i += 2) {
      var lx = (i + 0.5) * (span / n) - span / 2 + w / 2 - 0.12;
      var grp = new T.Group();
      var pole = new MB('metal');
      pole.cyl(0.05, 0.05, 0.20, 8, '#39414c', 0, 0.10, 0);
      addMesh(grp, pole, mats);
      var cols = ['#2fbf6a', '#e0b020', '#d5402f'];
      var arr = [];
      for (var k = 0; k < 3; k++) {
        var mat2 = new T.MeshStandardMaterial({ color: cols[k], emissive: new T.Color(cols[k]), emissiveIntensity: 0.15, roughness: 0.35, metalness: 0.2, transparent: true, opacity: 0.92 });
        var dome = new T.Mesh(new T.CylinderGeometry(0.075, 0.075, 0.09, 12), mat2);
        dome.position.set(0, 0.26 + k * 0.10, 0);
        grp.add(dome); arr.push(dome);
      }
      grp.position.set(lx, y + h + 0.02, 0);
      g.add(grp);
      if (dyn && dyn.towers) dyn.towers.push({ lamps: arr, glow: { material: { color: new T.Color('#5ef2a0'), opacity: 0.2 } } });
      lamps.push(arr);
    }
    if (o.label !== false) {
      mkLabel(g, o.label || 'ROBOT CONTROL', 'BIW CELL', -span / 2 + 0.9, 1.62, d / 2 + 0.03, 0, 1.0, 0.36, '#f2f5f9', '#1d222a');
    }
    g.position.set((x0 + x1) / 2, 0, z);
    g.rotation.y = ry;
    S.scene.add(g);
    return { group: g, lamps: lamps };
  }

  /* ---------- CHOWEL 냉각기 + WELCOM-1000 용접제어기 2단 랙 (R1 / R2) ---------- */
  function mkCoolerRack(S, x, z, ry) {
    var mats = S.mats, g = new T.Group();
    var body = new MB('metal'), pan = new MB('matte'), kk = new MB('markK');
    /* 냉각기 — 흰 캐비닛 · 측면 방열 그릴 · 두 눈금 게이지 · 붉은 비상정지 */
    body.box(1.05, 2.15, 0.82, '#f4f7fb', 0, 1.10, 0);
    body.box(1.08, 0.06, 0.85, '#cfd6df', 0, 2.19, 0);
    for (var gr = 0; gr < 3; gr++) {
      for (var gc = 0; gc < 6; gc++) pan.box(0.055, 0.24, 0.02, '#9aa3ae', -0.33 + gc * 0.11, 1.55 + gr * 0.22, 0.42);
    }
    pan.box(0.42, 0.30, 0.03, '#dfe7ee', 0, 1.86, 0.42);
    pan.box(0.28, 0.16, 0.035, '#1d2530', 0, 1.86, 0.425);
    body.cyl(0.075, 0.075, 0.06, 12, '#d5402f', 0.30, 1.86, 0.44, Math.PI / 2, 0, 0);
    body.cyl(0.09, 0.09, 0.05, 12, '#eef2f7', 0, 1.45, 0.43, Math.PI / 2, 0, 0);
    body.cyl(0.09, 0.09, 0.05, 12, '#eef2f7', 0.30, 1.45, 0.43, Math.PI / 2, 0, 0);
    body.box(0.86, 0.10, 0.06, '#c3cbd6', 0, 0.30, 0.40);
    body.box(1.05, 0.14, 0.82, '#d9e0e8', 0, 0.07, 0);
    mkLabel(g, 'SMART COOLER', 'CHOWEL  CW-3P', 0, 2.05, 0.425, 0, 0.92, 0.26, '#f2f5f9', '#1d222a');
    /* 용접제어기 2단 랙 — 흰 프레임 + WELCOM-1000 본체 2대 (R1 / R2) */
    var rx = 1.55;
    var frame = new MB('metal'), dk = new MB('markK');
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
      frame.box(0.09, 2.60, 0.09, '#eef2f7', rx + q[0] * 0.52, 1.30, q[1] * 0.40);
    });
    [0.06, 1.32, 2.58].forEach(function (yy) {
      frame.box(1.12, 0.07, 0.07, '#eef2f7', rx, yy, -0.40);
      frame.box(1.12, 0.07, 0.07, '#eef2f7', rx, yy, 0.40);
      frame.box(0.07, 0.07, 0.84, '#eef2f7', rx - 0.52, yy, 0);
      frame.box(0.07, 0.07, 0.84, '#eef2f7', rx + 0.52, yy, 0);
    });
    [0.72, 1.98].forEach(function (yy) {
      body.box(0.96, 1.14, 0.66, '#f4f7fb', rx, yy, 0);
      body.box(0.88, 0.05, 0.03, '#dfe6ee', rx, yy + 0.42, 0.34);
      dk.box(0.20, 0.42, 0.05, '#1d2530', rx + 0.24, yy + 0.05, 0.345);       /* 디지털 표시창 */
      body.cyl(0.030, 0.030, 0.10, 8, '#2f6fb5', rx - 0.30, yy - 0.30, 0.36, Math.PI / 2, 0, 0);
      body.box(0.10, 0.16, 0.12, '#2b313a', rx - 0.26, yy - 0.34, 0.40);
      body.box(0.86, 0.12, 0.03, '#c3cbd6', rx, yy - 0.42, 0.345);
    });
    mkLabel(g, 'WELCOM-1000', 'WELD CONTROLLER', rx, 2.42, 0.345, 0, 0.94, 0.26, '#f2f5f9', '#1d222a');
    mkLabel(g, 'R1', null, rx - 0.30, 2.10, 0.352, 0, 0.26, 0.16, '#2f6fb5', '#ffffff');
    mkLabel(g, 'R2', null, rx - 0.30, 0.84, 0.352, 0, 0.26, 0.16, '#2f6fb5', '#ffffff');
    mkLabel(g, 'CHOWEL', null, 0, 0.34, 0.428, 0, 0.42, 0.14, '#f2f5f9', '#3a4450');
    /* 바닥 받침 · 케이블 */
    kk.box(2.90, 0.03, 1.30, '#2a3038', 0.70, 0.016, 0);
    body.box(2.70, 0.08, 1.10, '#5d6673', 0.70, 0.04, 0);
    addMesh(g, body, mats); addMesh(g, pan, mats); addMesh(g, frame, mats); addMesh(g, dk, mats); addMesh(g, kk, mats);
    g.position.set(x, 0, z); g.rotation.y = ry || 0;
    S.scene.add(g);
    return g;
  }

  /* ---------- 노란·파란 플라스틱 부품 박스 · 파렛트 적재함 ---------- */
  function mkPartsBins(S, o) {
    var mats = S.mats, g = new T.Group();
    var bx = new MB('plastic'), pal = new MB('matte'), yl = new MB('markY');
    var cols = ['#e0b020', '#2f6fb5', '#e0b020', '#c94f2c', '#2f6fb5', '#e0b020'];
    var n = o.n || 6, x0 = o.x || 0, z0 = o.z || 0;
    for (var i = 0; i < n; i++) {
      var bx1 = ((i % 3) - 1) * 1.35, bz1 = (Math.floor(i / 3) - 0.5) * 1.35;
      var c = cols[i % cols.length];
      bx.box(1.16, 0.62, 1.05, c, bx1, 0.62, bz1);
      bx.box(1.02, 0.10, 0.92, shade(c, 0.82), bx1, 0.93, bz1);
      bx.box(1.20, 0.07, 1.09, shade(c, 0.70), bx1, 0.34, bz1);
      bx.box(0.30, 0.05, 0.10, '#f2f5f9', bx1 - 0.3, 0.80, bz1 + 0.53);
    }
    pal.box(3.6, 0.14, 3.2, '#8d7346', 0, 0.07, 0);
    pal.box(3.2, 0.06, 2.9, '#a9885a', 0, 0.16, 0);
    yl.box(3.8, 0.02, 0.14, '#e8b420', 0, 0.021, 1.75);
    addMesh(g, bx, mats); addMesh(g, pal, mats); addMesh(g, yl, mats);
    g.position.set(x0, 0, z0); g.rotation.y = o.ry || 0;
    S.scene.add(g);
    return g;
  }

  /* ---------- 스터드 피더 유닛 — 볼트 매거진 드럼 + 공급 호스 + 제어반 ---------- */
  function mkStudFeeder(S, x, z, ry) {
    var mats = S.mats, g = new T.Group();
    var body = new MB('metal'), pan = new MB('matte'), pl = new MB('plastic'), dk = new MB('markK');
    /* 대차 · 캐비닛 */
    body.box(1.15, 1.05, 0.85, '#eef2f7', 0, 0.62, 0);
    body.box(1.20, 0.08, 0.90, '#c3cbd6', 0, 1.17, 0);
    body.box(1.15, 0.12, 0.85, '#5d6673', 0, 0.10, 0);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
      body.cyl(0.07, 0.07, 0.10, 10, '#2b313a', q[0] * 0.46, 0.07, q[1] * 0.32, Math.PI / 2, 0, 0);
    });
    dk.box(0.26, 0.16, 0.04, '#1d2530', -0.30, 0.92, 0.43);                 /* HMI */
    pan.box(0.55, 0.28, 0.03, '#dfe6ee', 0.22, 0.86, 0.43);
    body.cyl(0.06, 0.06, 0.05, 12, '#d5402f', 0.48, 1.02, 0.44, Math.PI / 2, 0, 0);
    /* 볼트 매거진 드럼 — 투명 창 너머로 스터드가 보인다 */
    body.cyl(0.26, 0.26, 0.05, 18, '#8d97a3', 0.10, 1.22, 0);
    body.cyl(0.24, 0.24, 0.42, 18, '#cfe0ea', 0.10, 1.46, 0);
    body.cyl(0.20, 0.20, 0.40, 18, '#eef2f7', 0.10, 1.46, 0);
    for (var i = 0; i < 9; i++) {
      var a = i / 9 * Math.PI * 2;
      body.cyl(0.014, 0.014, 0.05, 6, '#c07a36', 0.10 + Math.cos(a) * 0.10, 1.30, Math.sin(a) * 0.10);
    }
    body.cyl(0.26, 0.26, 0.04, 18, '#8d97a3', 0.10, 1.69, 0);
    /* 공급 호스 — 피더에서 위로 올라가 로봇 쪽으로 */
    var hose = new MB('metal');
    hose.cyl(0.026, 0.026, 0.90, 8, '#15181d', 0.10, 1.55, -0.24, -0.55, 0, 0);
    hose.cyl(0.024, 0.024, 0.70, 8, '#dbe7ee', 0.10, 2.05, -0.52, 0.35, 0, 0);
    hose.torus(0.09, 0.022, '#15181d', 0.10, 1.98, -0.62, 0.4, 0, 0);
    pl.box(0.22, 0.18, 0.14, '#2f6fb5', 0.44, 1.30, -0.10);
    mkLabel(g, 'STUD FEEDER', 'MAGAZINE', 0.10, 1.16, 0.44, 0, 0.86, 0.24, '#f2f5f9', '#1d222a');
    addMesh(g, body, mats); addMesh(g, pan, mats); addMesh(g, hose, mats); addMesh(g, pl, mats); addMesh(g, dk, mats);
    g.position.set(x, 0, z); g.rotation.y = ry || 0;
    S.scene.add(g);
    return g;
  }

  /* ---------- 실러 드럼 펌프 — 200L 드럼 + 프레스 플레이트 + 고압 호스 ---------- */
  function mkSealerPump(S, x, z, ry) {
    var mats = S.mats, g = new T.Group();
    var m = new MB('metal'), pl = new MB('plastic'), yl = new MB('markY'), dk = new MB('markK');
    /* 200L 드럼 */
    m.cyl(0.29, 0.29, 0.86, 20, '#8b939e', 0, 0.45, 0);
    m.cyl(0.295, 0.295, 0.05, 20, '#6d7683', 0, 0.05, 0);
    m.cyl(0.295, 0.295, 0.04, 20, '#9aa3ae', 0, 0.88, 0);
    m.cyl(0.10, 0.10, 0.04, 12, '#4a525e', -0.15, 0.90, 0);
    yl.cyl(0.297, 0.297, 0.06, 20, '#e8b420', 0, 0.40, 0);
    pl.box(0.30, 0.16, 0.06, '#2f6fb5', 0.28, 0.70, 0.28);                  /* 라벨 */
    /* 프레스 플레이트 + 펌프 기둥 */
    m.cyl(0.27, 0.27, 0.05, 18, '#c3cbd6', 0, 0.95, 0);
    m.box(0.10, 1.30, 0.10, '#8d97a3', -0.22, 1.62, 0);
    m.box(0.10, 1.30, 0.10, '#8d97a3', 0.22, 1.62, 0);
    m.box(0.60, 0.10, 0.22, '#5d6673', 0, 2.28, 0);
    m.cyl(0.13, 0.13, 0.28, 14, '#39414c', 0, 2.02, 0);                     /* 에어 실린더 */
    m.cyl(0.06, 0.06, 0.34, 10, '#c3cbd6', 0, 1.80, 0);
    dk.box(0.16, 0.12, 0.16, '#2b313a', 0.30, 1.40, 0);                     /* 유량 조절 */
    /* 고압 호스 — 드럼에서 로봇 쪽으로 길게 */
    var hs = new MB('metal');
    hs.cyl(0.030, 0.030, 1.10, 8, '#15181d', 0.05, 1.60, 0.30, 1.05, 0, 0.1);
    hs.torus(0.14, 0.028, '#15181d', 0.10, 2.20, 0.62, 0.6, 0, 0);
    hs.cyl(0.026, 0.026, 1.30, 8, '#15181d', 0.28, 2.55, 0.95, 0.10, 0.35, 0);
    mkLabel(g, 'SEALER', 'DRUM PUMP', 0.0, 0.70, 0.30, 0, 0.52, 0.24, '#f2f5f9', '#1d222a');
    addMesh(g, m, mats); addMesh(g, pl, mats); addMesh(g, yl, mats); addMesh(g, dk, mats); addMesh(g, hs, mats);
    g.position.set(x, 0, z); g.rotation.y = ry || 0;
    S.scene.add(g);
    return g;
  }

  /* =====================================================================
     RTU — 바닥 리니어 주행축(레일) + 케이블 캐리어(드래그체인) + 주행 대차
     대차 위에 로봇이 올라타 X 방향으로 왕복하며 다점을 용접한다.
     ===================================================================== */
  var CHAIN_GEO = null;
  function chainLinkGeo() {
    if (CHAIN_GEO) return CHAIN_GEO;
    var m = new MB('metal');
    m.box(0.15, 0.075, 0.26, '#1b1f25', 0, 0, 0);
    m.box(0.11, 0.02, 0.20, '#2a3038', 0, 0.045, 0);
    m.box(0.14, 0.045, 0.03, '#39414c', 0, -0.03, 0.11);
    m.box(0.14, 0.045, 0.03, '#39414c', 0, -0.03, -0.11);
    CHAIN_GEO = geoOf(m);
    return CHAIN_GEO;
  }
  function mkRtu(S, o) {
    /* o: {x0, x1, z, gauge, top (대차 상판 높이), car: [{u, ...spec}] } */
    var mats = S.mats;
    var x0 = o.x0, x1 = o.x1, z = o.z, len = x1 - x0, cx = (x0 + x1) / 2;
    var gauge = o.gauge || 1.30, top = o.top || 0.72;
    var g = new T.Group();
    var m = new MB('metal'), yl = new MB('markY'), kk = new MB('markK'), pl = new MB('plastic');
    /* 바닥 베이스 플레이트 + 앵커 */
    kk.box(len + 1.2, 0.04, gauge + 1.1, '#2a3038', cx, 0.02, z);
    for (var ax = x0 - 0.3; ax <= x1 + 0.3; ax += 1.4) {
      [1, -1].forEach(function (sd) {
        m.cyl(0.05, 0.05, 0.05, 8, '#9aa3ae', ax, 0.06, z + sd * (gauge / 2 + 0.34));
      });
    }
    /* 두 줄 레일 — 레일 헤드 + 침목 + 랙 기어 */
    [1, -1].forEach(function (sd) {
      m.box(len, 0.07, 0.15, '#8d97a3', cx, 0.13, z + sd * (gauge / 2));
      m.box(len, 0.10, 0.22, '#5d6673', cx, 0.07, z + sd * (gauge / 2));
      for (var tx = x0; tx < x1; tx += 0.34) {
        m.box(0.12, 0.035, 0.16, '#cfd6df', tx, 0.165, z + sd * (gauge / 2));
      }
    });
    /* 엔드 스토퍼 + 리미트 스위치 */
    [x0, x1].forEach(function (ex) {
      m.box(0.20, 0.34, gauge + 0.30, '#e8b420', ex, 0.17, z);
      m.box(0.10, 0.16, 0.12, '#2b313a', ex + (ex === x0 ? 0.20 : -0.20), 0.30, z + gauge / 2);
      yl.box(0.16, 0.02, gauge + 0.90, '#e8b420', ex + (ex === x0 ? -0.22 : 0.22), 0.03, z);
    });
    /* 케이블 캐리어 트로프 — 레일 바깥쪽 */
    var trayZ = z - (gauge / 2 + 0.55);
    m.box(len, 0.05, 0.50, '#39414c', cx, 0.10, trayZ);
    m.box(len, 0.16, 0.05, '#4a525e', cx, 0.18, trayZ - 0.25);
    m.box(len, 0.16, 0.05, '#4a525e', cx, 0.18, trayZ + 0.25);
    addMesh(g, m, mats); addMesh(g, yl, mats); addMesh(g, kk, mats);
    /* 동력 케이블 다발 (트로프 옆 검정·빨강·파랑) */
    var cab = new MB('metal');
    for (var ci = 0; ci < 3; ci++) {
      cab.cyl(0.028, 0.028, len - 0.5, 6, ['#15181d', '#b8342c', '#2f6fb5'][ci], cx, 0.20 + ci * 0.01, trayZ - 0.16 + ci * 0.16, 0, 0, Math.PI / 2);
    }
    addMesh(g, cab, mats);
    /* 드래그체인 — 인스턴스 링크가 대차를 따라 접힌다 */
    var chainGeo = chainLinkGeo();
    var chainMat = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.5, envMap: mats.metal.envMap, envMapIntensity: 0.6 });
    var CH = 46;
    var chain = new T.InstancedMesh(chainGeo, chainMat, CH);
    chain.frustumCulled = false; chain.count = 0;
    chain.userData.dyn = true;
    g.add(chain);
    var _cm = new T.Matrix4(), _cq = new T.Quaternion(), _ce = new T.Euler(), _cp = new T.Vector3(), _cs = new T.Vector3(1, 1, 1);
    var chainN = 0;
    function setChain(xc) {
      var xF = x1 - 0.35;                       /* 고정단 */
      var xL = (xF + xc) / 2;                   /* 루프 */
      var step = 0.30, n = 0;
      var i, t;
      /* 아래런: 고정단 → 루프 */
      var nB = Math.max(1, Math.round(Math.abs(xL - xF) / step));
      for (i = 0; i < nB && n < CH; i++) {
        t = i / nB;
        _cq.setFromEuler(_ce.set(0, 0, 0));
        _cm.compose(_cp.set(lerp(xF, xL, t), 0.145, trayZ), _cq, _cs);
        chain.setMatrixAt(n++, _cm);
      }
      /* 루프: 위로 반원 */
      for (i = 0; i < 5 && n < CH; i++) {
        var a = Math.PI * (i / 4);
        _cq.setFromEuler(_ce.set(0, 0, a * 0.9));
        _cm.compose(_cp.set(xL - Math.cos(a) * 0.0, 0.145 + Math.sin(a) * 0.26, trayZ), _cq, _cs);
        chain.setMatrixAt(n++, _cm);
      }
      /* 위런: 루프 → 대차 */
      var nT = Math.max(1, Math.round(Math.abs(xc - xL) / step));
      for (i = 0; i < nT && n < CH; i++) {
        t = i / nT;
        _cq.setFromEuler(_ce.set(0, 0, 0));
        _cm.compose(_cp.set(lerp(xL, xc, t), 0.405, trayZ), _cq, _cs);
        chain.setMatrixAt(n++, _cm);
      }
      chain.count = n; chainN = n;
      chain.instanceMatrix.needsUpdate = true;
    }
    /* 주행 대차 — 강판 용접 베이스 + 바퀴 4 + 서보·감속기 + 상판 */
    var cars = [];
    (o.cars || []).forEach(function (c, i) {
      var cg = new T.Group();
      var cm = new MB('metal'), cy = new MB('markY'), cb = new MB('plastic');
      var cw = c.w || 1.9, cd = gauge + 0.55, ch = top - 0.10;
      cm.box(cw, 0.16, cd, '#4a525e', 0, ch - 0.08, 0);
      cy.box(cw - 0.10, 0.06, cd - 0.10, '#e8b420', 0, ch - 0.20, 0);
      cm.box(cw - 0.20, 0.20, 0.14, '#3b434e', 0, ch - 0.32, cd / 2 - 0.06);
      cm.box(cw - 0.20, 0.20, 0.14, '#3b434e', 0, ch - 0.32, -cd / 2 + 0.06);
      /* 바퀴 — 레일 위 */
      [1, -1].forEach(function (sd) {
        [-1, 1].forEach(function (sx) {
          cm.cyl(0.13, 0.13, 0.10, 14, '#2b313a', sx * (cw / 2 - 0.22), 0.16, sd * (gauge / 2), Math.PI / 2, 0, 0);
          cm.cyl(0.06, 0.06, 0.12, 10, '#8d97a3', sx * (cw / 2 - 0.22), 0.16, sd * (gauge / 2), Math.PI / 2, 0, 0);
        });
      });
      /* 주행 서보 + 감속기 + 기어박스 */
      cb.box(0.34, 0.30, 0.34, '#2b313a', cw / 2 - 0.12, ch - 0.34, 0);
      cm.cyl(0.14, 0.14, 0.20, 14, '#39414c', cw / 2 - 0.12, ch - 0.34, 0.30, Math.PI / 2, 0, 0);
      cm.cyl(0.10, 0.10, 0.12, 12, '#9aa3ae', cw / 2 - 0.12, ch - 0.34, 0.42, Math.PI / 2, 0, 0);
      cb.box(0.16, 0.22, 0.20, '#2f6fb5', -cw / 2 + 0.20, ch - 0.30, 0.20);
      /* 상판(로봇 고정면) + 볼트 */
      cm.box(cw - 0.10, 0.06, cd - 0.14, '#7c8695', 0, ch + 0.01, 0);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
        cm.cyl(0.035, 0.035, 0.05, 8, '#cfd6df', q[0] * (cw / 2 - 0.30), ch + 0.04, q[1] * (cd / 2 - 0.28));
      });
      cm.box(0.20, 0.13, 0.10, '#e8b420', 0, ch - 0.30, cd / 2 - 0.02);
      addMesh(cg, cm, mats); addMesh(cg, cy, mats); addMesh(cg, cb, mats);
      /* 경광등 */
      var domeMat = new T.MeshStandardMaterial({ color: '#ff8a2c', emissive: new T.Color('#ff8a2c'), emissiveIntensity: 1.8, roughness: 0.4 });
      var dome = new T.Mesh(new T.SphereGeometry(0.085, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
      dome.position.set(-cw / 2 + 0.20, ch + 0.02, -cd / 2 + 0.10);
      cg.add(dome);
      if (c.label) mkLabel(cg, c.label, null, 0, ch - 0.42, cd / 2 + 0.002, 0, 0.62, 0.22, '#e8b420', '#1d222a');
      cg.position.set(c.x0c != null ? c.x0c : x0 + len * 0.3, 0, z);
      g.add(cg);
      cars.push({ g: cg, spec: c.spec || null, u: c.u || 0, ph: c.ph || 0, amp: c.amp || 0.5, base: c.x0c != null ? c.x0c : x0 + len * 0.3, dome: dome, cw: cw });
    });
    S.scene.add(g);
    var api = {
      group: g, cars: cars,
      update: function (t) {
        for (var i = 0; i < cars.length; i++) {
          var c = cars[i];
          var u = 0.5 + 0.5 * Math.sin(t * 0.16 + c.ph);
          var x = lerp(x0 + 1.6, x1 - 1.6, u);
          c.g.position.x = x;
          c.x = x;
          if (c.spec) { c.spec.x = x; c.spec.z = z; }
          if (c.rob) { c.rob.x = x; c.rob.z = z; }
        }
        setChain(cars.length ? cars[0].g.position.x : cx);
      }
    };
    setChain(cars.length ? cars[0].g.position.x : cx);
    return api;
  }

  /* ---------- 헤밍 프레스 (무빙 파트 접합) ---------- */
  function mkHemmer(S, x, z, ry) {
    var mats = S.mats, g = new T.Group();
    var m = new MB('metal'), pl = new MB('plastic'), yl = new MB('markY');
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
      m.box(0.22, 2.30, 0.22, '#5d6673', q[0] * 0.95, 1.15, q[1] * 0.85);
    });
    m.box(2.30, 0.26, 2.00, '#4a525e', 0, 2.36, 0);
    m.box(1.90, 0.34, 1.60, '#e7e2d4', 0, 0.90, 0);                       /* 하형 */
    m.box(1.80, 0.28, 1.50, '#cfd6df', 0, 1.78, 0);                       /* 상형(왕복) */
    m.box(0.34, 1.10, 0.34, '#8d97a3', 0, 2.92, 0);                       /* 램 */
    pl.box(0.44, 0.30, 0.30, '#2f6fb5', 1.30, 1.10, 0);                   /* 유압 유닛 */
    yl.box(2.9, 0.03, 0.16, '#e8b420', 0, 0.02, 1.30);
    addMesh(g, m, mats); addMesh(g, pl, mats); addMesh(g, yl, mats);
    g.position.set(x, 0, z); g.rotation.y = ry || 0;
    S.scene.add(g);
    return { group: g, ram: g.children[0] };
  }

  /* ---------- 천장 철골 트러스 · 채광창 · 오버헤드 크레인 빔 ---------- */
  function biwTruss(S, X0, X1) {
    var mats = S.mats, g = new T.Group();
    var m = new MB('metal'), yl = new MB('markY'), lt = new MB('light');
    var H = 10.6, zH = BZ.wall - 0.5;
    /* 트러스 — 16m 간격, 상·하현재 + 사재 (가는 철골로 시야를 가리지 않게) */
    for (var x = X0 + 6; x < X1; x += 16) {
      m.box(0.15, 0.22, zH * 2, '#6d7683', x, H, 0);
      m.box(0.11, 0.15, zH * 2, '#5d6673', x, H - 0.82, 0);
      for (var z = -zH + 0.6; z < zH; z += 3.0) {
        m.box(0.075, 0.075, 1.9, '#7c8695', x, H - 0.40, z + 1.5, 0.44, 0, 0);
        m.box(0.075, 0.075, 1.9, '#7c8695', x, H - 0.40, z + 1.5, -0.44, 0, 0);
      }
    }
    /* 퍼린 — X 방향 3줄만 */
    [-18.0, 0, 18.0].forEach(function (z) {
      m.box(X1 - X0, 0.14, 0.14, '#6d7683', (X0 + X1) / 2, H - 0.95, z);
    });
    /* 노란 오버헤드 크레인 빔 — 차체 라인 위, 시야를 가리지 않는 높이 */
    var cz = -21.0;
    yl.box(X1 - X0 - 20, 0.40, 0.28, '#e8b420', (X0 + X1) / 2, 7.60, cz);
    yl.box(X1 - X0 - 20, 0.09, 0.64, '#c9921a', (X0 + X1) / 2, 7.38, cz);
    for (var cx2 = X0 + 14; cx2 < X1 - 14; cx2 += 18) {
      m.box(0.22, 0.22, 0.56, '#39414c', cx2, 7.72, cz);
    }
    addMesh(g, m, mats);
    var ym = yl.build(mats); if (ym) g.add(ym);
    /* 채광창 — 하늘빛 띠 (반투명) */
    /* 천장 조명 줄 — 길게 늘어진 등기구 (채광창 대신 가는 띠) */
    var sky = [];
    for (var sx = X0 + 6; sx < X1 - 4; sx += 10) {
      [-16.0, 6.0].forEach(function (lz) {
        var sm = new T.Mesh(new T.PlaneGeometry(6.0, 0.24), mats.sky);
        sm.rotation.x = Math.PI / 2;
        sm.position.set(sx, H - 0.55, lz);
        g.add(sm); sky.push(sm);
      });
    }
    S.scene.add(g);
    return g;
  }


  function cellPt(o, lx, lz) {
    var c = Math.cos(o.ry || 0), s = Math.sin(o.ry || 0), x = o.x, z = o.z || 0;
    return [x + lx * c + lz * s, z - lx * s + lz * c];
  }
  function faceRy(base, face) {
    if (face === 'px') return base + Math.PI / 2;
    if (face === 'nx') return base - Math.PI / 2;
    if (face === 'nz') return base + Math.PI;
    return base;
  }
  /* =====================================================================
     용접 셀 — 지그 베이스 · 로케이터 핀 · 서포트 블록 · 파워 클램프 ·
     2축 트러니언/턴테이블 포지셔너 + 스팟(CO2) 로봇
     ---------------------------------------------------------------------
     택트 위상 p 하나로 모든 것이 결정된다:
       반출 → 투입 → 클램프 → 포지셔너 인덱스 → 용접 → 복귀 → 언클램프 → 대기
     용접은 클램프가 닫히고 부품이 지그에 앉은 뒤에만 일어난다.
     ===================================================================== */
  function biwCell(S, o) {
    var c = Math.cos(o.ry || 0), s = Math.sin(o.ry || 0), ox = o.x, oz = o.z || 0;
    var m = S.metal, pl = S.plastic, kk = S.markK, yl = S.markY, rd = S.markR, wt = S.matte;
    function P(lx, ly, lz) { return [ox + lx * c + lz * s, ly, oz - lx * s + lz * c]; }
    function B(mb, w, h, d, col, lx, ly, lz, rx, ry, rz) {
      var q = P(lx, ly, lz);
      mb.box(w, h, d, col, q[0], q[1], q[2], rx || 0, (o.ry || 0) + (ry || 0), rz || 0);
    }
    function C(mb, rt, rb, h, seg, col, lx, ly, lz, rx, ry, rz) {
      var q = P(lx, ly, lz);
      mb.cyl(rt, rb, h, seg, col, q[0], q[1], q[2], rx || 0, (o.ry || 0) + (ry || 0), rz || 0);
    }
    var geo = o.part ? biwPartGeo(o.part) : { len: o.len || 2.4, w: o.w || 1.6, h: 0.3, jy: 0.72 };
    var L = o.len || geo.len, W = o.w || geo.w;
    var pos = o.pos || 'none';
    var JY = o.jy != null ? o.jy : (pos === 'trunnion' ? 1.18 : (pos === 'table' ? 0.56 + geo.h / 2 : geo.jy));
    var nClamp = o.clamps == null ? 4 : o.clamps;

    /* ── 셀 바닥 구획 ── */
    var q0 = P(0, 0, 0);
    wt.add(new T.PlaneGeometry(L + 3.2, W + 3.4), '#7c8792', M(q0[0], 0.017, q0[2], -Math.PI / 2, o.ry || 0, 0));
    /* 정밀 지그 데크 — 어두운 회색 체크 강판 */
    var deckG = new T.Group();
    deckG.position.set(q0[0], 0.019, q0[2]);
    deckG.rotation.y = o.ry || 0;
    var dp = new T.Mesh(new T.PlaneGeometry(L + 2.9, W + 2.7), S.mats.deckPlate);
    dp.rotation.x = -Math.PI / 2;
    deckG.add(dp);
    S.scene.add(deckG);
    [-1, 1].forEach(function (sd) {
      var q = P(0, 0, sd * (W / 2 + 1.55));
      yl.add(new T.PlaneGeometry(L + 3.0, 0.10), null, M(q[0], 0.024, q[2], -Math.PI / 2, o.ry || 0, 0));
      for (var hx = -L / 2 - 1.1; hx <= L / 2 + 1.1; hx += 0.62) {
        var q2 = P(hx, 0, sd * (W / 2 + 1.72));
        kk.add(new T.PlaneGeometry(0.30, 0.14), null, M(q2[0], 0.026, q2[2], -Math.PI / 2, o.ry || 0, 0));
      }
    });

    /* ── 지그 베이스 프레임 ── */
    var by = pos === 'trunnion' ? 0.50 : 0.32;
    [-1, 1].forEach(function (sd) {
      B(m, L + 1.55, 0.16, 0.16, '#5d6673', 0, by, sd * (W / 2 + 0.30));
      B(m, L + 1.55, 0.06, 0.22, '#7c8695', 0, by + 0.11, sd * (W / 2 + 0.30));
      B(m, 0.16, 0.16, W + 0.62, '#5d6673', sd * (L / 2 + 0.68), by, 0);
    });
    for (var bx = -L / 2; bx < L / 2 - 0.2; bx += 1.3) {
      B(m, 0.12, 0.10, W + 0.58, '#6d7683', bx + 0.5, by - 0.08, 0);
    }
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
      B(m, 0.28, 0.06, 0.28, '#3f4a58', q[0] * (L / 2 + 0.55), 0.03, q[1] * (W / 2 + 0.22));
      B(m, 0.12, by - 0.05, 0.12, '#4a525e', q[0] * (L / 2 + 0.55), by / 2, q[1] * (W / 2 + 0.22));
    });
    /* 로케이터 핀 · 서포트 블록 */
    var pinH = Math.max(0.28, JY - 0.12);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
      var px = q[0] * (L / 2 + 0.10), pz = q[1] * (W / 2 + 0.04);
      B(m, 0.16, 0.10, 0.16, '#4a525e', px, 0.13, pz);
      C(m, 0.055, 0.075, pinH, 10, '#cfd6df', px, pinH / 2 + 0.1, pz);
      C(m, 0.062, 0.001, 0.10, 10, '#eef2f7', px, pinH + 0.13, pz);
    });
    [-0.5, 0.5].forEach(function (fz) {
      B(m, L - 0.34, 0.10, 0.24, '#98a2ae', 0, JY - 0.16, fz * (W / 2 + 0.02));
    });

    /* ── 포지셔너 ── */
    var rot = null;
    if (pos === 'trunnion') {
      [-1, 1].forEach(function (sd) {
        var ax = sd * (L / 2 + 0.60);
        B(m, 0.54, 1.32, 0.64, '#5d6673', ax, 0.66, 0);
        B(m, 0.74, 0.08, 0.82, '#3f4a58', ax, 0.04, 0);
        B(m, 0.46, 0.46, 0.46, '#8d97a3', ax, 1.36, 0);
        B(m, 0.20, 0.22, 0.54, '#4a525e', ax, 1.62, 0);
        B(pl, 0.30, 0.26, 0.34, '#2f6fb5', ax + sd * 0.38, 1.02, 0.34);
        C(pl, 0.10, 0.10, 0.24, 10, '#39414c', ax + sd * 0.38, 1.02, 0.34, Math.PI / 2, 0, 0);
        B(kk, 0.66, 0.02, 0.86, '#2a3038', ax, 0.09, 0);
      });
      rot = new T.Group();
      rot.position.set(ox, JY, oz);
      rot.rotation.y = o.ry || 0;
      S.scene.add(rot);
      var arm = new MB('metal');
      [-1, 1].forEach(function (sd) {
        var ax = sd * (L / 2 + 0.60);
        arm.cyl(0.09, 0.09, 0.62, 10, '#8d97a3', ax - sd * 0.31, 0, 0, 0, 0, Math.PI / 2);
        arm.box(0.34, 0.28, 0.34, '#7c8695', ax - sd * 0.04, 0, 0);
      });
      var am = arm.build(S.mats); if (am) { am.matrixAutoUpdate = false; rot.add(am); }
    } else if (pos === 'table') {
      C(m, 0.88, 1.00, 0.30, 20, '#4a525e', 0, 0.15, 0);
      C(m, 0.80, 0.80, 0.06, 20, '#8d97a3', 0, 0.32, 0);
      B(pl, 0.34, 0.24, 0.34, '#2f6fb5', 1.02, 0.24, 0);
      rot = new T.Group();
      rot.position.set(ox, 0.36, oz);
      rot.rotation.y = o.ry || 0;
      S.scene.add(rot);
      var plM = new MB('metal');
      plM.cyl(0.80, 0.80, 0.10, 20, '#9aa3ae', 0, 0.05, 0);
      plM.box(1.34, 0.08, 0.16, '#7c8695', 0, 0.12, 0);
      plM.box(0.16, 0.08, 1.34, '#7c8695', 0, 0.12, 0);
      var pm = plM.build(S.mats); if (pm) { pm.matrixAutoUpdate = false; rot.add(pm); }
    }

    /* ── 메인벅 게이트 지그 ── */
    var gates = [];
    if (o.gates) {
      [-1, 1].forEach(function (sd) {
        var hinge = P(-L / 2 - 0.42, 0, sd * (W / 2 + 1.10));
        var gg = new T.Group();
        gg.position.set(hinge[0], 0, hinge[2]);
        gg.rotation.y = o.ry || 0;
        S.scene.add(gg);
        /* 게이트 레일 — 좌우로 미끄러져 들어온다 */
        B(m, L + 2.4, 0.06, 0.10, '#4a525e', 0, 0.03, sd * (W / 2 + 1.55));
        B(m, 0.10, 1.80, 0.10, '#5d6673', L / 2 + 0.7, 0.90, sd * (W / 2 + 2.10));
        B(m, 0.10, 1.80, 0.10, '#5d6673', -L / 2 - 0.5, 0.90, sd * (W / 2 + 2.10));
        var gm = new MB('metal'), gy = new MB('markY');
        var len = L + 0.55;
        gm.box(0.15, 1.66, 0.15, '#5d6673', 0, 0.83, 0);
        gm.box(len, 0.13, 0.13, '#5d6673', len / 2, 1.62, 0);
        gm.box(0.13, 1.60, 0.13, '#5d6673', len, 0.80, 0);
        gm.box(len, 0.11, 0.11, '#5d6673', len / 2, 0.30, 0);
        for (var gk = 0; gk < 4; gk++) {
          var gx = 0.55 + gk * (len - 1.1) / 3;
          gm.box(0.10, 0.10, 0.66, '#7c8695', gx, 1.00, -sd * 0.36);
          gm.box(0.15, 0.20, 0.15, '#cfd6df', gx, 0.88, -sd * 0.66);
          gm.box(0.09, 0.42, 0.09, '#8d97a3', gx, 1.30, -sd * 0.20);
        }
        gm.box(0.22, 0.26, 0.32, '#c8402f', 0.30, 1.36, -sd * 0.22);
        gy.box(0.14, 1.70, 0.10, '#e8b420', len, 0.85, 0);
        gy.box(len, 0.10, 0.10, '#e8b420', len / 2, 1.68, 0);
        var g1 = gm.build(S.mats); if (g1) { g1.matrixAutoUpdate = false; gg.add(g1); }
        var g2 = gy.build(S.mats); if (g2) { g2.matrixAutoUpdate = false; gg.add(g2); }
        gates.push({ g: gg, sd: sd });
      });
    }

    /* ── 파워 클램프 (스윙 암) ── */
    var cl = [];
    if (S.bank && nClamp > 0) {
      for (var ci = 0; ci < nClamp; ci++) {
        var sd2 = ci % 2 ? 1 : -1, sl = Math.floor(ci / 2);
        var cxl = (nClamp > 2 ? (-L / 2 + 0.62 + sl * ((L - 1.24) / Math.max(1, nClamp / 2 - 1))) : (sl ? 1 : -1) * L * 0.28);
        var wp = P(cxl, JY + 0.02, sd2 * (W / 2 + 0.34));
        var ryC = (o.ry || 0) + (sd2 > 0 ? Math.PI : 0);
        var idx = S.bank.add(wp[0], wp[1], wp[2], ryC);
        cl.push(idx);
        /* 클램프 베이스(실린더 블록)는 정적으로 */
        B(pl, 0.26, 0.26, 0.26, '#2b313a', cxl, JY - 0.10, sd2 * (W / 2 + 0.34));
        B(rd, 0.20, 0.06, 0.06, '#c8402f', cxl, JY + 0.14, sd2 * (W / 2 + 0.40));
      }
    }

    /* ── 지그 클램프 포스트 열 — 수직 포스트 + 빨간 공압 토글 암 + 하늘색 로케이터 ── */
    var nPost = o.posts == null ? 6 : o.posts;
    for (var pi = 0; pi < nPost; pi++) {
      var pSd = pi % 2 ? 1 : -1;
      var half = Math.max(1, Math.ceil(nPost / 2) - 1);
      var pxl = nPost > 2 ? (-L / 2 + 0.55 + Math.floor(pi / 2) * ((L - 1.1) / half)) : (pi ? 1 : -1) * L * 0.24;
      var pz2 = pSd * (W / 2 + 0.20);
      B(m, 0.11, JY + 0.62, 0.11, '#8d97a3', pxl, (JY + 0.62) / 2, pz2);
      B(m, 0.20, 0.07, 0.20, '#3f4a58', pxl, 0.06, pz2);
      B(m, 0.15, 0.12, 0.15, '#cfd6df', pxl, JY + 0.44, pz2);
      B(pl, 0.085, 0.085, 0.40, '#c8402f', pxl, JY + 0.36, pSd * (W / 2 - 0.02), pSd * 0.62, 0, 0);
      B(pl, 0.10, 0.07, 0.10, '#8d2b22', pxl, JY + 0.47, pSd * (W / 2 + 0.14));
      B(pl, 0.016, 0.30, 0.09, '#2b313a', pxl + 0.075, JY + 0.20, pSd * (W / 2 - 0.10));
      B(pl, 0.16, 0.22, 0.10, '#9ec9e8', pxl - 0.20, JY + 0.08, pSd * (W / 2 - 0.02));
      B(m, 0.05, 0.05, 0.30, '#cfd6df', pxl - 0.20, JY + 0.20, pSd * (W / 2 + 0.06));
    }
    /* 지그 위 부품을 누르는 짧은 클램프 암·스톱퍼 */
    [-1, 1].forEach(function (sd4) {
      for (var kx = -L / 2 + 0.7; kx < L / 2 - 0.4; kx += 0.85) {
        B(pl, 0.07, 0.07, 0.30, '#c8402f', kx, JY + 0.26, sd4 * (W / 2 - 0.12), -sd4 * 0.85, 0, 0);
        B(m, 0.09, 0.13, 0.09, '#9aa3ae', kx, JY + 0.12, sd4 * (W / 2 - 0.02));
      }
    });

    /* ── 실러 비드 궤적 — 로봇 노즐이 지나간 자리에 얇은 비드가 남는다 ── */
    var bead = null;
    if (o.seam && o.seam.length > 1) {
      var bpts = o.seam.map(function (q) { var w = P(q[0], q[1], q[2]); return [w[0], w[1], w[2]]; });
      var lens2 = [], tot2 = 0;
      for (var bi2 = 1; bi2 < bpts.length; bi2++) {
        var dx2 = bpts[bi2][0] - bpts[bi2 - 1][0], dy2 = bpts[bi2][1] - bpts[bi2 - 1][1], dz2 = bpts[bi2][2] - bpts[bi2 - 1][2];
        var dl = Math.sqrt(dx2 * dx2 + dy2 * dy2 + dz2 * dz2);
        lens2.push(dl); tot2 += dl;
      }
      var NB = 64;
      var beadMat = new T.MeshStandardMaterial({ color: '#43464a', roughness: 0.30, metalness: 0.10, envMap: S.mats.metal.envMap, envMapIntensity: 0.7 });
      var beadMesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), beadMat, NB);
      beadMesh.frustumCulled = false;
      beadMesh.count = 0;
      S.scene.add(beadMesh);
      var bw = 0.10, bh = 0.075;
      var _bp = new T.Vector3(), _bd = new T.Vector3(), _bq = new T.Quaternion(), _bm = new T.Matrix4(), _bs = new T.Vector3();
      var _fz = new T.Vector3(0, 0, 1), _fu = new T.Vector3(0, 1, 0);
      for (var bk2 = 0; bk2 < NB; bk2++) {
        var dist2 = (bk2 + 0.5) / NB * tot2, acc2 = 0, seg2 = 0;
        while (seg2 < lens2.length - 1 && acc2 + lens2[seg2] < dist2) { acc2 += lens2[seg2]; seg2++; }
        var f2 = lens2[seg2] > 1e-5 ? (dist2 - acc2) / lens2[seg2] : 0;
        _bp.set(
          lerp(bpts[seg2][0], bpts[seg2 + 1][0], f2),
          lerp(bpts[seg2][1], bpts[seg2 + 1][1], f2) + 0.035,
          lerp(bpts[seg2][2], bpts[seg2 + 1][2], f2));
        _bd.set(bpts[seg2 + 1][0] - bpts[seg2][0], bpts[seg2 + 1][1] - bpts[seg2][1], bpts[seg2 + 1][2] - bpts[seg2][2]).normalize();
        _bq.setFromUnitVectors(_fz, _bd);
        _bm.compose(_bp, _bq, _bs.set(bw, bh, tot2 / NB + 0.012));
        beadMesh.setMatrixAt(bk2, _bm);
      }
      beadMesh.instanceMatrix.needsUpdate = true;
      bead = { mesh: beadMesh, n: NB };
    }

    /* ── 부품 ── */
    var partM = null, partM2 = null;
    if (geo.geo) {
      partM = new T.Mesh(geo.geo, (o.part === 'frame' || o.part === 'panel') ? S.mats.metal : S.mats.panel);
      if (o.part === 'side') partM.material = S.mats.panel;
      (rot || S.scene).add(partM);
      if (!rot) { partM.position.set(ox, JY, oz); partM.rotation.y = o.ry || 0; }
      if (geo.m) {
        partM2 = new T.Mesh(geo.m, S.mats.metal);
        (rot || S.scene).add(partM2);
        if (!rot) { partM2.position.set(ox, JY, oz); partM2.rotation.y = o.ry || 0; }
      }
      partM.visible = false;
      if (partM2) partM2.visible = false;
    }

    /* ── 피더 팔레트 (첫 공정) ── */
    var feed = null;
    if (o.feed) {
      var fp = P(o.feed.lx, 0, o.feed.lz);
      var pal = mkPalletMesh(S.mats);
      pal.position.set(fp[0], 0, fp[2]);
      pal.rotation.y = o.ry || 0;
      S.scene.add(pal);
      var blanks = [];
      for (var bi = 0; bi < 3; bi++) {
        var bm = new T.Mesh(geo.geo, S.mats.metal);
        bm.position.set(fp[0], 0.34 + bi * 0.21, fp[2]);
        bm.rotation.y = o.ry || 0;
        S.scene.add(bm);
        blanks.push(bm);
      }
      feed = { pal: pal, blanks: blanks, n: blanks.length, home: blanks.map(function (b) { return b.position.clone(); }), lx: o.feed.lx, lz: o.feed.lz };
    }

    /* ── 로봇 ── */
    var riser = o.riser == null ? 0 : o.riser;
    var robs = [];
    (o.robots || []).forEach(function (r, ri) {
      var lz = r.lz || 0, lx = r.lx || 0;
      var wp = P(lx, 0, lz);
      var ry = faceRy(o.ry || 0, r.face || (lz > 0 ? 'nz' : 'pz'));
      var sgn = lz > 0 ? 1 : -1;
      var edge = sgn * (W / 2 - 0.02);
      var pts = r.pts || [
        [lx - Math.min(0.62, L * 0.24), JY + 0.16, edge],
        [lx, JY + 0.02, edge],
        [lx + Math.min(0.62, L * 0.24), JY + 0.16, edge]
      ];
      var spec = {
        x: wp[0], z: wp[2], y: riser, ry: ry, scale: r.scale || 1.26,
        kind: r.kind || 'weld', tool: r.tool || 'spot',
        group: o.group, line: o.line, tag: (o.id || 'c') + '-' + ri,
        cell: o.cellRect, rate: 0.1
      };
      if (riser > 0 && S.risers) spec.riserIdx = S.risers.add(wp[0], wp[2], ry, riser);
      S.specs.push(spec);
      var homeY = r.homeY || (r.kind === 'handler' ? 1.55 : 2.05);
      var cmd = { pt: [wp[0], homeY, wp[2]], pitch: r.kind === 'handler' ? 1.5 : 1.35, weld: false, k: 1 };
      var rob = { tag: spec.tag, spec: spec, cmd: cmd, tool: spec.tool, kind: spec.kind,
        home: [wp[0], homeY, wp[2]], lx: lx, lz: lz, sgn: sgn, s: spec.scale,
        ptsW: pts.map(function (q) { var w = P(q[0], 0, q[2]); return [w[0], q[1], w[2]]; }),
        pick: null, place: null };
      if (r.kind === 'handler' && o.feed) {
        var pickW = P(o.feed.lx, 0, o.feed.lz);
        rob.pickW = pickW;
        rob.pickXZ = [pickW[0], pickW[2]];
        var placeW = P(r.placeX != null ? r.placeX : 0, 0, r.placeZ != null ? r.placeZ : 0);
        rob.placeW = [placeW[0], JY + 0.42, placeW[2]];
        rob.feed = true;
      }
      robs.push(rob);
    });

    /* ── 상태 ── */
    var st = { p: 0, clamp: 0, part: false, phase: 'load' };
    var outWin = WP.unclamp[1];

    function update(p, dt, mode) {
      st.p = p;
      var flag = mode === 'alarm';
      var clampTarget = bsm(p, WP.clamp) * (1 - bsm(p, WP.unclamp));
      var clampNow = flag ? st.clamp : clampTarget;
      st.clamp = clampNow;
      /* ① 클램프 — 투입이 끝난 뒤 닫히고, 언클램프 창에서 열린다 */
      for (var i = 0; i < cl.length; i++) S.bank.set(cl[i], -1.02 * (1 - clampNow));
      if (cl.length) S.bank.commit();
      /* ② 포지셔너 — 클램프가 닫힌 뒤에만 돈다 */
      if (rot) {
        var a0 = bsm(p, WP.index) * (1 - bsm(p, WP.back));
        if (flag) a0 = st.rot || 0;
        st.rot = a0;
        if (pos === 'table') rot.rotation.y = (o.ry || 0) + (Math.PI / 2) * a0;
        else rot.rotation.x = (55 * Math.PI / 180) * a0;
      }
      /* ②-1 실러 비드 — 도포 구간에서만 비드가 자라고, 사이클 끝에 지워진다 */
      if (bead) {
        var bu = 0;
        if (p > 0.33 && p < 0.86) bu = clamp((p - 0.36) / 0.34, 0, 1);
        bead.mesh.count = Math.round(bu * bead.n);
      }
      /* ③ 게이트 지그 — 좌우에서 닫히며 지오메트리를 잡는다 */
      for (var gi = 0; gi < gates.length; gi++) {
        var gsd = gates[gi].sd;
        var gq = P(-L / 2 - 0.42, 0, gsd * (W / 2 + 0.10 + 1.00 * (1 - clampNow)));
        gates[gi].g.position.set(gq[0], 0, gq[2]);
      }
      /* ④ 부품 — 반출/투입/지그 안착 */
      var here = p >= WP.load[0] && p < outWin;
      st.part = here;
      if (partM) {
        partM.visible = o.always ? true : here;
        if (partM2) partM2.visible = here;
        var dx = 0;
        if (p < WP.clamp[0]) dx = lerp(-L * 0.85, 0, smoothstep(bseg(p, WP.load)));
        if (p >= outWin) dx = 0;
        partM.position.set(ox + dx * c, JY, oz - dx * s);
        partM.rotation.y = o.ry || 0;
        if (partM2) {
          partM2.position.set(partM.position.x, partM.position.y, partM.position.z);
          partM2.rotation.y = o.ry || 0;
        }
      }
      /* ⑤ 로봇 지령 */
      var welding = bin(p, WP.weld) && clampNow > 0.96 && (here || o.spine);
      var u = bseg(p, WP.weld);
      var partOn = here || o.spine;
      for (var ri2 = 0; ri2 < robs.length; ri2++) {
        var rb = robs[ri2];
        var cmd = rb.cmd;
        if (flag) { cmd.weld = false; continue; }
        if (rb.feed) {
          /* 피더 로봇: 파렛트 위 판넬을 실제로 내려가 물고 → 팔을 돌려 지그에 내려놓는다.
             판넬은 무는 순간부터 놓는 순간까지 로봇 손끝(TCP)을 그대로 따라간다. */
          var t = p;
          var stackTop = 0.34 + Math.max(0, feed ? feed.n - 1 : 2) * 0.21;
          var PX = rb.pickXZ ? rb.pickXZ[0] : rb.home[0], PZ = rb.pickXZ ? rb.pickXZ[1] : rb.home[2];
          var PL = rb.placeW || rb.home;
          if (t < 0.06) cmd.pt = rb.home;
          else if (t < 0.095) cmd.pt = [PX, stackTop + 0.68, PZ];
          else if (t < 0.12) cmd.pt = [PX, stackTop + 0.02, PZ];
          else if (t < 0.145) cmd.pt = [PX, stackTop + 0.02, PZ];
          else if (t < 0.175) cmd.pt = [PX, stackTop + 0.82, PZ];
          else if (t < 0.195) cmd.pt = [PL[0], PL[1] + 0.62, PL[2]];
          else if (t < 0.215) cmd.pt = PL;
          else if (t < 0.235) cmd.pt = PL;
          else cmd.pt = rb.home;
          cmd.weld = false; cmd.k = 1.2;
          var carrying = t >= 0.145 && t < 0.235;
          if (feed) {
            var top = feed.blanks[feed.blanks.length - 1];
            for (var bi2 = 0; bi2 < feed.blanks.length; bi2++) {
              var bk = feed.blanks[bi2];
              bk.visible = !(carrying && bi2 === feed.blanks.length - 1);
              if (!(carrying && bi2 === feed.blanks.length - 1) && feed.home[bi2]) {
                bk.position.copy(feed.home[bi2]);
                bk.rotation.y = o.ry || 0;
              }
            }
            if (carrying && top && rb.robotRef && rb.robotRef.mFlange) {
              var e2 = rb.robotRef.mFlange.elements;
              top.position.set(e2[12], e2[13], e2[14]);
              top.rotation.set(0, o.ry || 0, 0);
            }
          }
          continue;
        }
        if (welding && rb.ptsW.length) {
          var n = rb.ptsW.length;
          var k = Math.min(n - 1, Math.floor(u * n));
          cmd.pt = rb.ptsW[k];
          cmd.weld = (u * n - k) > 0.40;
          cmd.k = 1.3;
        } else {
          cmd.pt = rb.home;
          cmd.weld = false;
          cmd.k = 0.9;
        }
        st.phase = welding ? 'weld' : (clampNow > 0.5 ? 'clamped' : 'load');
      }
      return st;
    }
    return { update: update, robs: robs, st: st, part: partM, rot: rot, gates: gates, feed: feed,
      len: L, w: W, jy: JY };
  }
  /* =====================================================================
     차체 공장 바닥 · 벽 — 본라인 스파인 + 좌우 서브라인 베이 + 물류 차선
     ===================================================================== */
  function biwGround(S, X0, X1) {
    var mats = S.mats, L = X1 - X0, cx = (X0 + X1) / 2;
    var g = new T.Group();
    var fl = new MB('floor');
    fl.add(new T.PlaneGeometry(L + 40, BZ.wall * 2), null, M(cx, 0, 0, -Math.PI / 2, 0, 0));
    var fmesh = fl.build(mats);
    if (fmesh) { fmesh.material = mats.epoxy; fmesh.material.map.repeat.set(L / 9, 6); fmesh.userData.pick = 1; g.add(fmesh); }

    var yl = new MB('markY'), kw = new MB('markK'), wl = new MB('markW'), gn = new MB('markG');
    /* 북측 지게차 전용 차선 */
    kw.add(new T.PlaneGeometry(L, BZ.lane1 - BZ.lane0), null, M(cx, 0.012, (BZ.lane0 + BZ.lane1) / 2, -Math.PI / 2, 0, 0));
    [BZ.lane0 + 0.09, BZ.lane1 - 0.09].forEach(function (z) {
      yl.add(new T.PlaneGeometry(L, 0.18), null, M(cx, 0.021, z, -Math.PI / 2, 0, 0));
    });
    for (var x = X0 + 1; x < X1; x += 4.2) {
      yl.add(new T.PlaneGeometry(2.4, 0.13), null, M(x, 0.021, (BZ.lane0 + BZ.lane1) / 2, -Math.PI / 2, 0, 0));
    }
    /* 남측 지게차 차선 */
    var sLane0 = 20.2, sLane1 = 24.6;
    kw.add(new T.PlaneGeometry(L, sLane1 - sLane0), null, M(cx, 0.012, (sLane0 + sLane1) / 2, -Math.PI / 2, 0, 0));
    [sLane0 + 0.09, sLane1 - 0.09].forEach(function (z) {
      yl.add(new T.PlaneGeometry(L, 0.18), null, M(cx, 0.021, z, -Math.PI / 2, 0, 0));
    });
    /* 보행 통로 — 베이 바깥(16.6~19.4) 전 구간, 베이 없는 구간은 8.6~11.4 */
    gn.add(new T.PlaneGeometry(L, BZ.walkB1 - BZ.walkB0), null, M(cx, 0.014, (BZ.walkB0 + BZ.walkB1) / 2, -Math.PI / 2, 0, 0));
    [BZ.walkB0 + 0.08, BZ.walkB1 - 0.08].forEach(function (z) {
      wl.add(new T.PlaneGeometry(L, 0.14), null, M(cx, 0.021, z, -Math.PI / 2, 0, 0));
    });
    for (x = X0 + 1.2; x < X1; x += 2.6) {
      wl.add(new T.PlaneGeometry(1.3, 0.10), null, M(x, 0.021, (BZ.walkB0 + BZ.walkB1) / 2, -Math.PI / 2, 0, 0));
    }
    [[-160, -96], [99, 164]].forEach(function (seg) {
      gn.add(new T.PlaneGeometry(seg[1] - seg[0], BZ.walk1 - BZ.walk0), null, M((seg[0] + seg[1]) / 2, 0.014, (BZ.walk0 + BZ.walk1) / 2, -Math.PI / 2, 0, 0));
    });
    /* 안전선 · 사무·자재 구역 */
    [BZ.fence - 0.22, -BZ.fence + 0.22].forEach(function (z) {
      yl.add(new T.PlaneGeometry(L, 0.12), null, M(cx, 0.021, z, -Math.PI / 2, 0, 0));
    });
    wl.add(new T.PlaneGeometry(L, 4.4), null, M(cx, 0.011, 25.6, -Math.PI / 2, 0, 0));
    wl.add(new T.PlaneGeometry(L, 3.2), null, M(cx, 0.011, BZ.rack - 1.1, -Math.PI / 2, 0, 0));
    addMesh(g, kw, mats); addMesh(g, yl, mats); addMesh(g, wl, mats); addMesh(g, gn, mats);
    return g;
  }

  function biwWalls(S, X0, X1) {
    var mats = S.mats;
    var g = new T.Group();
    var x0 = X0 - 20, x1 = X1 + 20, L = x1 - x0, cx = (x0 + x1) / 2, H = BZ.wallH;
    var w = new MB('wall');
    w.add(new T.PlaneGeometry(L, H), null, M(cx, H / 2, -BZ.wall, 0, 0, 0));
    w.add(new T.PlaneGeometry(L, H), null, M(cx, H / 2, BZ.wall, 0, Math.PI, 0));
    w.add(new T.PlaneGeometry(BZ.wall * 2, H), null, M(x0, H / 2, 0, 0, Math.PI / 2, 0));
    w.add(new T.PlaneGeometry(BZ.wall * 2, H), null, M(x1, H / 2, 0, 0, -Math.PI / 2, 0));
    addMesh(g, w, mats);
    var gl = new MB('glassWall');
    gl.add(new T.PlaneGeometry(L, 1.6), null, M(cx, 6.9, -BZ.wall + 0.06, 0, 0, 0));
    gl.add(new T.PlaneGeometry(L, 1.6), null, M(cx, 6.9, BZ.wall - 0.06, 0, Math.PI, 0));
    addMesh(g, gl, mats);
    var m = new MB('metal'), lt = new MB('light');
    for (var x = x0 + 6; x < x1; x += 12) {
      [-BZ.wall + 0.35, BZ.wall - 0.35].forEach(function (z) {
        m.box(0.55, H, 0.55, '#8d97a3', x, H / 2, z);
        m.box(0.68, 0.4, 0.68, '#5d6673', x, 0.2, z);
      });
      m.box(0.38, 0.6, BZ.wall * 2 - 0.7, '#7c8695', x, H - 0.5, 0);
      [-2.9, 2.9, -13.5, 13.5].forEach(function (k) {
        m.box(0.16, 0.4, 0.16, '#6b7583', x, H - 1.0, k);
      });
      lt.box(3.6, 0.13, 0.36, '#f4f8ff', x, H - 1.5, 0);
      lt.box(3.6, 0.13, 0.36, '#f4f8ff', x, H - 1.5, -12.6);
      lt.box(3.6, 0.13, 0.36, '#f4f8ff', x, H - 1.5, 12.6);
    }
    m.box(L, 0.5, 0.08, '#6d7683', cx, 0.25, -BZ.wall + 0.1);
    m.box(L, 0.5, 0.08, '#6d7683', cx, 0.25, BZ.wall - 0.1);
    addMesh(g, m, mats);
    var lmesh = lt.build(mats); if (lmesh) { lmesh.material = mats.light; g.add(lmesh); }
    return g;
  }

  /* ---------- 펜스 (X방향 · Z방향 공용) ---------- */
  function biwFence(S, runs) {
    var mats = S.mats;
    var g = new T.Group();
    var post = new MB('metal'), mesh = new MB('meshFine'), kick = new MB('markY');
    var H = 2.0;
    runs.forEach(function (run) {
      var vert = run.x != null;
      var a0 = vert ? run.z0 : run.x0, a1 = vert ? run.z1 : run.x1;
      var len = a1 - a0, gaps = run.gaps || [];
      var n = Math.max(1, Math.round(Math.abs(len) / 2.4));
      function inGap(t) {
        for (var i = 0; i < gaps.length; i++) if (t > gaps[i][0] && t < gaps[i][1]) return true;
        return false;
      }
      function put(w, h, d, col, t, y, off, mb) {
        var px = vert ? run.x : t, pz = vert ? t : run.z;
        mb.box(w, h, d, col, px, y, pz, 0, vert ? Math.PI / 2 : 0, 0);
      }
      for (var i = 0; i <= n; i++) {
        var t = a0 + len * i / n;
        if (inGap(t)) continue;
        put(0.09, H + 0.06, 0.09, '#e8b420', t, (H + 0.06) / 2, 0, post);
        put(0.16, 0.05, 0.16, '#c9921a', t, H + 0.05, 0, post);
      }
      for (i = 0; i < n; i++) {
        var ta = a0 + len * i / n, tb = a0 + len * (i + 1) / n;
        if (inGap((ta + tb) / 2) || inGap(ta) || inGap(tb)) continue;
        var mid = (ta + tb) / 2, ln = tb - ta - 0.1;
        var px2 = vert ? run.x : mid, pz2 = vert ? mid : run.z;
        mesh.add(new T.PlaneGeometry(ln, H), null, M(px2, H / 2 + 0.03, pz2, 0, vert ? Math.PI / 2 : 0, 0));
        kick.box(ln, 0.16, 0.04, '#e8b420', px2, 0.08, pz2, 0, vert ? Math.PI / 2 : 0, 0);
      }
      put(Math.abs(len), 0.06, 0.06, '#d6a91c', (a0 + a1) / 2, H, 0, post);
      put(Math.abs(len), 0.05, 0.05, '#b99516', (a0 + a1) / 2, 0.55, 0, post);
      gaps.forEach(function (gp) {
        [-1, 1].forEach(function (sd) {
          var gx = sd < 0 ? gp[0] : gp[1];
          put(0.18, 2.3, 0.18, '#e8b420', gx, 1.15, 0, post);
          put(0.26, 0.06, 0.26, '#c9921a', gx, 2.31, 0, post);
        });
        /* 안전 게이트 — 흰 테두리 + 투명 아크릴 창 (살짝 열린 채) */
        var gw = Math.min(2.2, Math.abs(gp[1] - gp[0]) - 0.2);
        var gm = new MB('metal'), ga = new MB('acrylic');
        var gcx = (gp[0] + gp[1]) / 2;
        var gpx = vert ? run.x : gcx, gpz = vert ? gcx : run.z;
        var gry = vert ? Math.PI / 2 : 0;
        if (gw > 0.2) {
          gm.box(gw, 0.10, 0.07, '#eef2f7', gpx, H + 0.02, gpz, 0, gry, 0);
          gm.box(gw, 0.10, 0.07, '#eef2f7', gpx, 0.50, gpz, 0, gry, 0);
          gm.box(0.08, H - 0.4, 0.07, '#eef2f7', gpx - Math.cos(gry) * gw / 2, (H + 0.4) / 2, gpz + Math.sin(gry) * gw / 2, 0, gry, 0);
          gm.box(0.08, H - 0.4, 0.07, '#eef2f7', gpx + Math.cos(gry) * gw / 2, (H + 0.4) / 2, gpz - Math.sin(gry) * gw / 2, 0, gry, 0);
          ga.add(new T.PlaneGeometry(gw * 0.94, H - 0.66), null, M(gpx, (H + 0.5) / 2 - 0.05, gpz, 0, gry, 0));
          addMesh(g, gm, mats); addMesh(g, ga, mats);
          /* 라이트 커튼 — 초록 빔 3줄 */
          var beams = [];
          for (var bk = 0; bk < 3; bk++) {
            var bm2 = new T.Mesh(new T.BoxGeometry(gw * 0.9, 0.02, 0.02),
              new T.MeshBasicMaterial({ color: 0x43e08a, transparent: true, opacity: 0.55 }));
            if (vert) bm2.rotation.y = Math.PI / 2;
            bm2.position.set(gpx, 0.75 + bk * 0.42, gpz);
            g.add(bm2); beams.push(bm2);
          }
          if (S.dyn && S.dyn.curtains) S.dyn.curtains.push(beams);
        }
      });
    });
    addMesh(g, post, mats); addMesh(g, mesh, mats); addMesh(g, kick, mats);
    return g;
  }

  /* =====================================================================
     무빙 파트 라인 — 도어 · 후드 · 테일게이트 전용 서브라인 (본라인 옆 별도 베이)
     ---------------------------------------------------------------------
     본라인과 섞이지 않게 남측 베이(z 8.0~15.6)에 독립 구역으로 짓는다.
       · 지그/턴테이블 셀 8개 — 내판 조립 → 스폿 → 실러 → 헤밍
       · 남측 주행축(RTU) 대차 위 로봇 2대가 레일을 타고 다점을 용접
       · 동쪽 끝 이송 대차가 완성 도어를 본라인 장착 구역(z≈2)까지 내려 보낸다
       · 펜스·에폭시 구획·부품 박스·제어반까지 갖춘 작은 공장 하나
     ===================================================================== */
  function biwMovingBay(S, o) {
    var mats = S.mats, scene = S.scene;
    var x0 = o.x0, x1 = o.x1, z0 = o.z0, z1 = o.z1;
    var out = { rtu: [], cells: [] };
    /* 바닥 구획 — 진한 에폭시 + 회색 강판 데크 + 노란 경계 */
    var pad = new MB('matte'), yl = new MB('markY'), kk = new MB('markK');
    yl.box(x1 - x0 + 0.6, 0.02, 0.20, '#e8b420', (x0 + x1) / 2, 0.026, z0 + 0.4);
    yl.box(x1 - x0 + 0.6, 0.02, 0.20, '#e8b420', (x0 + x1) / 2, 0.026, z1 - 0.4);
    for (var xx = x0 + 1; xx < x1; xx += 1.1) {
      kk.box(0.5, 0.02, 0.16, '#2a3038', xx, 0.028, z1 - 0.4);
    }
    addMesh(scene, pad, mats); addMesh(scene, yl, mats); addMesh(scene, kk, mats);
    var deckG = new T.Group();
    deckG.position.set((x0 + x1) / 2, 0.018, 11.0);
    var dp = new T.Mesh(new T.PlaneGeometry(x1 - x0 - 1.0, 6.0), mats.deckPlate);
    dp.rotation.x = -Math.PI / 2;
    deckG.add(dp);
    scene.add(deckG);
    /* 펜스 — 바깥·양 끝, 게이트 2곳 */
    S.fenceRuns.push({ x0: x0, x1: x1, z: z1, gaps: [[x0 + 4, x0 + 7.0], [x1 - 12, x1 - 9]] });
    S.fenceRuns.push({ x: x0, z0: z0, z1: z1, gaps: [] });
    S.fenceRuns.push({ x: x1, z0: z0, z1: z1, gaps: [] });
    var bnMv = mkBanner(mats, scene, (x0 + x1) / 2, 'MOVING LINE', 'DOOR · HOOD · TAILGATE', '#e07a2c', z1 + 0.4, 0.72);
    bnMv.position.y = 5.5;
    /* 스테이션 — 지그/턴테이블 셀 */
    var xs = [x0 + 6, x0 + 13.5, x0 + 21, x0 + 28.5, x0 + 36, x0 + 43.5, x0 + 51, x0 + 58.5];
    var parts = ['door', 'door', 'hood', 'door', 'tail', 'door', 'hood', 'tail'];
    /* 후드 판넬 테두리를 도는 실러 비드 — 판넬 윗면(0.94)을 따라 한 바퀴 */
    var SEAM = [[-0.60, 0.95, -0.34], [0.60, 0.95, -0.34], [0.60, 0.95, 0.34], [-0.60, 0.95, 0.34], [-0.60, 0.95, -0.34]];
    xs.forEach(function (sx, i) {
      var isHem = i === 5, isSeal = i === 2, isStud = i === 3;
      var robots;
      if (isSeal) {
        robots = [
          { lz: -2.25, lx: -0.70, scale: 1.24, tool: 'sealer' },
          { lz: 2.30, lx: 0.70, scale: 1.30, tool: 'sealer' }
        ];
      } else if (isStud) {
        robots = [
          { lz: -2.25, lx: -0.70, scale: 1.22, tool: 'stud' },
          { lz: 2.30, lx: 0.00, scale: 1.26, tool: 'stud' }
        ];
      } else {
        robots = [
          { lz: -2.25, lx: -0.75, scale: 1.22 },
          { lz: -2.25, lx: 0.75, scale: 1.28 }
        ];
        if (!isHem) robots.push({ lz: 2.30, lx: 0, scale: 1.24 });
      }
      var cel = biwCell(S, {
        id: 'MV' + i, x: sx, z: 11.0, ry: 0, len: 2.6, w: 1.25, part: parts[i],
        pos: isSeal ? 'none' : 'table', clamps: 6, jy: 0.80, riser: 0.52, posts: 10,
        seam: isSeal ? SEAM : null, always: isSeal,
        group: 'moving', line: 'moving', robots: robots,
        cellRect: { x0: x0, x1: x1, z0: z0 + 0.4, z1: z1 - 0.2 }
      });
      S.cells.push(cel);
      out.cells.push(cel);
      if (isHem) mkHemmer(S, sx, 11.0, 0);
      if (isSeal) mkSealerPump(S, sx + 2.7, 9.9, Math.PI);
      if (isStud) mkStudFeeder(S, sx + 2.7, 9.9, Math.PI);
    });
    /* 부품 박스 · 빈 지그 적재 */
    mkPartsBins(S, { x: x0 + 3.0, z: z1 - 1.6, n: 6, ry: 0 });
    mkPartsBins(S, { x: x1 - 2.6, z: z1 - 1.6, n: 6, ry: 0 });
    /* 제어반 — 베이 바깥 */
    mkControlRow(S, { x0: x0 + 10, x1: x0 + 22, z: z1 + 1.9, label: 'MOVING CELL' });
    mkControlRow(S, { x0: x0 + 40, x1: x0 + 52, z: z1 + 1.9, label: 'HEMMING · SEALER' });
    /* ── 남측 주행축(RTU) — 대차 위 로봇 2대가 레일을 타고 왕복 ── */
    var railZ = z1 - 2.05;
    var rx0 = x0 + 2, rx1 = x0 + 54;
    var rtuCars = [];
    for (var ci = 0; ci < 2; ci++) {
      var tag = 'rtuMV' + ci;
      var spec = {
        x: rx0 + (rx1 - rx0) * (ci ? 0.66 : 0.34), z: railZ, y: 0.86, ry: Math.PI,
        scale: 1.5, kind: 'weld', tool: 'spot', group: 'moving', line: 'moving', tag: tag,
        moving: true, rate: 0.115,
        points: [
          [rx0 + (rx1 - rx0) * (ci ? 0.5 : 0.2), 1.05, 11.4],
          [rx0 + (rx1 - rx0) * (ci ? 0.62 : 0.32), 0.95, 10.6],
          [rx0 + (rx1 - rx0) * (ci ? 0.78 : 0.46), 1.05, 11.5]
        ],
        weld: [1, 1, 1],
        cell: { x0: x0, x1: x0 + 58, z0: z0, z1: z1 }
      };
      S.specs.push(spec);
      rtuCars.push({ spec: spec, u: ci ? 0.7 : 0.25, ph: ci ? 2.4 : 0.0, label: 'R2-' + (ci ? 'LH' : 'RH') });
    }
    out.rtu.push({ o: { x0: rx0, x1: rx1, z: railZ, gauge: 1.25, top: 0.86, cars: rtuCars }, cars: rtuCars });
    /* ── 이송 대차 — 완성 무빙 파트를 본라인 장착 구역으로 ── */
    var tx = x1 - 3.4;
    var tm = new MB('metal'), ty = new MB('markY');
    tm.box(2.6, 0.06, 0.12, '#8d97a3', tx, 0.26, 0);
    [-0.95, 0.95].forEach(function (sd) {
      tm.box(0.14, 0.20, 12.0, '#5d6673', tx + sd, 0.12, 9.4);
    });
    for (var tz = 3.6; tz < 15.4; tz += 1.5) {
      tm.box(2.3, 0.10, 0.10, '#4a525e', tx, 0.24, tz);
    }
    ty.box(2.4, 0.02, 0.16, '#e8b420', tx, 0.03, 15.2);
    addMesh(scene, tm, mats); addMesh(scene, ty, mats);
    var tg = new T.Group();
    var tcm = new MB('metal'), tcb = new MB('plastic'), tcy = new MB('markY');
    tcm.box(1.9, 0.18, 1.5, '#4a525e', 0, 0.36, 0);
    tcy.box(1.8, 0.07, 1.4, '#e8b420', 0, 0.24, 0);
    tcm.box(1.9, 0.06, 1.4, '#7c8695', 0, 0.47, 0);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
      tcm.cyl(0.13, 0.13, 0.10, 12, '#2b313a', q[0] * 0.8, 0.14, q[1] * 0.62, Math.PI / 2, 0, 0);
    });
    tcb.box(0.30, 0.26, 0.30, '#2b313a', 0.72, 0.36, 0.5);
    tcb.box(0.16, 0.20, 0.18, '#2f6fb5', -0.72, 0.36, 0.5);
    addMesh(tg, tcm, mats); addMesh(tg, tcb, mats); addMesh(tg, tcy, mats);
    /* 대차 위 도어 패널 */
    var dg2 = biwPartGeo('door');
    var dmesh = new T.Mesh(dg2.geo, mats.panel);
    dmesh.position.set(0, 0.52, 0);
    tg.add(dmesh);
    tg.position.set(tx, 0, 13.0);
    scene.add(tg);
    /* 본라인 장착 구역 — 갠트리 + 핸들링 로봇 */
    var gp = new MB('metal'), gy = new MB('markY');
    [-1, 1].forEach(function (sd) {
      gp.box(0.18, 6.0, 0.18, '#5d6673', tx + sd * 1.9, 3.0, 2.2);
      gp.box(0.22, 6.0, 0.22, '#5d6673', tx + sd * 1.9, 3.0, 7.0);
      gy.box(0.16, 0.30, 4.9, '#e8b420', tx + sd * 1.9, 5.9, 4.6);
    });
    gp.box(4.0, 0.26, 0.26, '#4a525e', tx, 5.9, 2.2);
    gp.box(4.0, 0.26, 0.26, '#4a525e', tx, 5.9, 7.0);
    addMesh(scene, gp, mats); addMesh(scene, gy, mats);
    S.specs.push({
      x: tx, z: 2.6, y: 0, ry: Math.PI, scale: 1.45, kind: 'handler', tool: 'hanger',
      group: 'moving', line: 'moving', tag: 'mvMount',
      cell: { x0: x1 - 8, x1: x1 + 2, z0: 1.2, z1: 8.0 }
    });
    mkLabel(scene, 'DOOR MOUNTING', 'MAIN LINE', tx, 6.3, 2.2, 0, 2.2, 0.8, '#12171f', '#e07a2c');
    out.transfer = { g: tg, x: tx, z0: 3.0, z1: 13.4, part: dmesh };
    return out;
  }

  /* ---------- 서브라인 베이 바닥 ---------- */
  function biwBayFloor(S, x0, x1, z0, z1, col) {
    var wt = new MB('matte'), yl = new MB('markY'), kk = new MB('markK');
    var cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    wt.add(new T.PlaneGeometry(x1 - x0, Math.abs(z1 - z0)), col || '#4d5a55',
      M(cx, 0.015, cz, -Math.PI / 2, 0, 0));
    /* 공정 구역 바닥 — 회색 강판 데크 */
    [z0 + Math.sign(z1 - z0) * 0.35, z1 - Math.sign(z1 - z0) * 0.35].forEach(function (z) {
      yl.add(new T.PlaneGeometry(x1 - x0 - 0.5, 0.12), null, M(cx, 0.023, z, -Math.PI / 2, 0, 0));
    });
    for (var x = x0 + 0.8; x < x1 - 0.4; x += 0.66) {
      kk.add(new T.PlaneGeometry(0.32, 0.14), null, M(x, 0.025, z0 + Math.sign(z1 - z0) * 0.14, -Math.PI / 2, 0, 0));
    }
    addMesh(S.scene, wt, S.mats); addMesh(S.scene, yl, S.mats); addMesh(S.scene, kk, S.mats);
    var dm = new T.Mesh(new T.PlaneGeometry(x1 - x0 - 4.0, Math.abs(z1 - z0) - 3.0), S.mats.deckPlate);
    dm.rotation.x = -Math.PI / 2;
    dm.position.set(cx, 0.017, cz);
    S.scene.add(dm);
  }

  /* ---------- 2층 이송 브리지 · 리프터 ---------- */
  function biwBridge(S, o) {
    /* o: {x, z0, z1, y, w} — Z 방향 롤러 컨베이어(2층) */
    var m = new MB('metal'), yl = new MB('markY'), kk = new MB('markK');
    var z0 = Math.min(o.z0, o.z1), z1 = Math.max(o.z0, o.z1), y = o.y || 2.32, w = o.w || 1.5;
    var len = z1 - z0, cz = (z0 + z1) / 2;
    /* 롤러 베드 · 가드 레일 · 지지 기둥 */
    m.box(w, 0.10, len, '#4a525e', o.x, y - 0.06, cz);
    for (var z = z0 + 0.14; z < z1; z += 0.28) {
      m.cyl(0.045, 0.045, w - 0.10, 8, '#9aa3ae', o.x, y, z, 0, 0, Math.PI / 2);
    }
    [-1, 1].forEach(function (sd) {
      m.box(0.07, 0.13, len, '#8d97a3', o.x + sd * (w / 2), y + 0.10, cz);
      m.box(0.07, 0.05, len, '#e8b420', o.x + sd * (w / 2), y + 0.30, cz);
      for (var pz = z0 + 0.6; pz < z1; pz += 2.6) {
        m.box(0.12, y - 0.10, 0.12, '#5d6673', o.x + sd * (w / 2), (y - 0.10) / 2, pz);
        m.box(0.24, 0.06, 0.24, '#3f4a58', o.x + sd * (w / 2), 0.03, pz);
      }
    });
    yl.add(new T.PlaneGeometry(w + 0.7, 0.10), null, M(o.x, 0.022, z0 + 0.3, -Math.PI / 2, 0, 0));
    addMesh(S.scene, m, S.mats); addMesh(S.scene, yl, S.mats);
  }

  function biwLift(S, x, z, y0, y1) {
    var m = new MB('metal'), pl = new MB('plastic'), rd = new MB('markR'), kk = new MB('markK');
    /* 리프트 타워 — 4기둥 + 스크류 + 승강 플랫폼(왕복) */
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
      m.box(0.14, y1 + 0.6, 0.14, '#5d6673', x + q[0] * 1.25, (y1 + 0.6) / 2, z + q[1] * 1.25);
      m.box(0.28, 0.08, 0.28, '#3f4a58', x + q[0] * 1.25, 0.04, z + q[1] * 1.25);
    });
    m.box(2.9, 0.14, 2.9, '#4a525e', x, y1 + 0.62, z);
    pl.box(0.5, 0.4, 0.5, '#2f6fb5', x + 1.5, 0.5, z + 1.4);
    kk.box(3.4, 0.03, 3.4, '#2a3038', x, 0.02, z);
    var plat = new T.Group();
    var pm = new MB('metal'), pml = new MB('markY');
    pm.box(2.5, 0.12, 2.5, '#8d97a3', 0, 0, 0);
    pml.box(2.56, 0.08, 0.10, '#e8b420', 0, 0.10, 1.25);
    pml.box(2.56, 0.08, 0.10, '#e8b420', 0, 0.10, -1.25);
    addMesh(plat, pm, S.mats); addMesh(plat, pml, S.mats);
    plat.position.set(x, y0, z);
    S.scene.add(plat);
    addMesh(S.scene, m, S.mats); addMesh(S.scene, pl, S.mats); addMesh(S.scene, kk, S.mats);
    return { plat: plat, x: x, z: z, y0: y0, y1: y1 };
  }

  /* ---------- 2층 행거 컨베이어 (사이드 패널 이송) ---------- */
  function biwHangerRail(S, o) {
    /* o: {x0, x1, z, y, n, side} */
    var m = new MB('metal'), yl = new MB('markY');
    var y = o.y || 3.35, len = o.x1 - o.x0, cx = (o.x0 + o.x1) / 2;
    m.box(len, 0.10, 0.10, '#5d6673', cx, y + 0.55, o.z);
    m.box(len, 0.06, 0.06, '#7c8695', cx, y + 0.40, o.z);
    for (var x = o.x0; x <= o.x1 + 0.1; x += 6) {
      m.box(0.14, y + 0.55, 0.14, '#5d6673', x, (y + 0.55) / 2, o.z + 1.6);
      m.box(0.10, 0.10, 1.7, '#5d6673', x, y + 0.55, o.z + 0.8);
      m.box(0.10, 0.10, 1.7, '#5d6673', x, y + 0.40, o.z + 0.8);
      m.box(0.32, 0.08, 0.32, '#3f4a58', x, 0.04, o.z + 1.6);
    }
    addMesh(S.scene, m, S.mats);
    return { x0: o.x0, x1: o.x1, z: o.z, y: y, n: o.n || 3, side: o.side || 1 };
  }
  /* 셀 구조물 — 덱·난간·사다리·지그·클램프·셔틀·안전 유리·드레스팩 */
  function mkMarryStruct(mats, g) {
    var X = MARRY.x, X0 = MARRY.x0, X1 = MARRY.x1, DY = MARRY.deckY,
      DZ0 = MARRY.deckZ0, DZ1 = MARRY.deckZ1, JZ = MARRY.jigZ, JY = MARRY.jigY;
    var W = X1 - X0, DC = (DZ0 + DZ1) / 2, DW = DZ1 - DZ0;
    var m = new MB('metal'), pl = new MB('plastic'), yl = new MB('markY'),
      kk = new MB('markK'), rd = new MB('markR'), wt = new MB('matte'), gl = new MB('glassWall');
    var geo = marryGeo();
    var out = {
      asmG: new T.Group(), clamps: [], stacks: [], welds: [],
      jigFrame: null, jigPanel: null, carA: null, carB: null
    };

    /* ── ① 바닥 — 셀 에폭시 구획 · 위험 표시 · 지그 작업 구역 ── */
    wt.add(new T.PlaneGeometry(W - 0.6, 5.9), '#b7c1cd', M(X, 0.019, -4.2, -Math.PI / 2, 0, 0));
    yl.add(new T.PlaneGeometry(W - 1.4, 0.14), null, M(X, 0.026, -1.42, -Math.PI / 2, 0, 0));
    yl.add(new T.PlaneGeometry(W - 1.4, 0.14), null, M(X, 0.026, -7.04, -Math.PI / 2, 0, 0));
    yl.add(new T.PlaneGeometry(0.14, 5.6), null, M(X0 + 0.9, 0.026, -4.2, -Math.PI / 2, 0, 0));
    yl.add(new T.PlaneGeometry(0.14, 5.6), null, M(X1 - 0.9, 0.026, -4.2, -Math.PI / 2, 0, 0));
    for (var gx = -1.9; gx <= 1.9; gx += 0.95) {
      yl.add(new T.PlaneGeometry(0.5, 0.1), null, M(X + gx, 0.027, JZ - 1.45, -Math.PI / 2, 0, 0));
      yl.add(new T.PlaneGeometry(0.5, 0.1), null, M(X + gx, 0.027, JZ + 1.45, -Math.PI / 2, 0, 0));
    }
    for (var hx = -1.8; hx <= 1.8; hx += 0.6) {
      kk.add(new T.PlaneGeometry(0.3, 0.16), null, M(X + hx, 0.028, JZ - 1.62, -Math.PI / 2, 0, 0));
    }

    /* ── ② 2층 메자닌 덱 ── */
    m.box(W - 0.8, 0.16, DW, '#39414c', X, DY - 0.08, DC);
    for (var dx = X0 + 0.7; dx < X1 - 0.5; dx += 1.15) {
      m.box(0.07, 0.03, DW - 0.12, '#586270', dx, DY + 0.015, DC);        /* 그레이팅 살 */
    }
    pl.box(W - 0.8, 0.10, 0.12, '#f2b21a', X, DY - 0.02, DZ1 - 0.08);      /* 앞단 노란 코너 */
    pl.box(W - 0.8, 0.10, 0.12, '#f2b21a', X, DY - 0.02, DZ0 + 0.08);
    [-7.6, -3.8, 0, 3.8, 7.6].forEach(function (dd) {
      m.box(0.20, DY - 0.16, 0.20, '#3f4a58', X + dd, (DY - 0.16) / 2, DZ0 + 0.26);
      m.box(0.20, DY - 0.16, 0.20, '#3f4a58', X + dd, (DY - 0.16) / 2, DZ1 - 0.26);
      m.box(0.18, 0.12, DW - 0.5, '#4a525e', X + dd, DY - 0.28, DC);
    });

    /* ── ③ 노란 안전 난간 (덱 앞·뒤·양 끝, 로봇 앞은 개구부) ── */
    var gaps = [[X - 3.25, X - 0.55], [X + 0.55, X + 3.25]];
    function railRun(ax, bx, az, bz) {
      var len = Math.hypot(bx - ax, bz - az);
      if (len < 0.3) return;
      var cx = (ax + bx) / 2, cz = (az + bz) / 2, ang = Math.atan2(bx - ax, bz - az);
      pl.box(0.07, 0.07, len, '#f2b21a', cx, DY + 0.98, cz, 0, ang, 0);
      pl.box(0.06, 0.06, len, '#e8b420', cx, DY + 0.56, cz, 0, ang, 0);
      pl.box(0.05, 0.14, len, '#c9921a', cx, DY + 0.10, cz, 0, ang, 0);
    }
    [[X0 + 0.45, gaps[0][0]], [gaps[0][1], gaps[1][0]], [gaps[1][1], X1 - 0.4]].forEach(function (s2) {
      railRun(s2[0], s2[1], DZ1 - 0.06, DZ1 - 0.06);
    });
    /* 북측 난간은 프레임/판넬 리프터 브리지가 들어오는 자리를 비운다 */
    railRun(X0 + 0.45, X - 3.55, DZ0 + 0.06, DZ0 + 0.06);
    railRun(X - 1.75, X + 1.75, DZ0 + 0.06, DZ0 + 0.06);
    railRun(X + 3.55, X1 - 0.4, DZ0 + 0.06, DZ0 + 0.06);
    railRun(X0 + 0.4, X0 + 0.4, DZ0 + 0.06, DZ1 - 0.06);
    railRun(X1 - 0.4, X1 - 0.4, DZ0 + 0.06, DZ1 - 0.06);
    for (var px = X0 + 0.45; px < X1 - 0.35; px += 1.24) {
      var skip = false, gi;
      for (gi = 0; gi < gaps.length; gi++) if (px > gaps[gi][0] - 0.1 && px < gaps[gi][1] + 0.1) skip = true;
      if (!skip) pl.box(0.075, 0.99, 0.075, '#f2b21a', px, DY + 0.49, DZ1 - 0.06);
      if (Math.abs(px - (X - 2.6)) > 1.0 && Math.abs(px - (X + 2.6)) > 1.0) {
        pl.box(0.075, 0.99, 0.075, '#f2b21a', px, DY + 0.49, DZ0 + 0.06);
      }
    }
    gaps.forEach(function (gp) {
      pl.box(0.085, 1.02, 0.085, '#f2b21a', gp[0], DY + 0.51, DZ1 - 0.06);
      pl.box(0.085, 1.02, 0.085, '#f2b21a', gp[1], DY + 0.51, DZ1 - 0.06);
    });

    /* ── ④ 사다리 (덱 서쪽 앞면) ── */
    var lx = X - 7.35, lz = DZ1 + 0.30;
    [-0.28, 0.28].forEach(function (dz) {
      m.box(0.07, DY + 1.05, 0.07, '#8d97a3', lx, (DY + 1.05) / 2, lz + dz);
    });
    for (var ry2 = 0.34; ry2 < DY + 0.9; ry2 += 0.30) {
      m.cyl(0.028, 0.028, 0.62, 6, '#b9c2cd', lx, ry2, lz, Math.PI / 2, 0, 0);
    }
    pl.box(0.10, 0.09, 0.74, '#f2b21a', lx, DY + 1.06, lz);

    /* ── ⑤ 메리지 지그 — 적색 클램프 테이블 ── */
    kk.box(3.60, 0.10, 2.20, '#2a3038', X, 0.05, JZ);
    [[-1.48, -0.90], [1.48, -0.90], [-1.48, 0.90], [1.48, 0.90]].forEach(function (q) {
      m.box(0.22, JY - 0.20, 0.22, '#5d6673', X + q[0], (JY - 0.20) / 2, JZ + q[1]);
      m.box(0.34, 0.10, 0.34, '#3f4a58', X + q[0], 0.09, JZ + q[1]);
    });
    rd.box(3.48, 0.18, 2.10, '#a8352a', X, JY - 0.09, JZ);
    m.box(3.30, 0.04, 1.94, '#7c8695', X, JY + 0.01, JZ);
    [[-1.20, -0.87], [1.20, -0.87], [-1.20, 0.87], [1.20, 0.87]].forEach(function (q) {
      m.cyl(0.032, 0.040, 0.10, 8, '#c6ccd6', X + q[0], JY + 0.06, JZ + q[1]);
    });
    [[-1.60, -1], [1.60, -1], [-1.60, 1], [1.60, 1]].forEach(function (q) {
      var cz = q[1];
      kk.box(0.16, 0.72, 0.16, '#2a3038', X + q[0], JY + 0.36, JZ + cz * 1.02);
      var arm = new T.Group();
      arm.position.set(X + q[0], JY + 0.62, JZ + cz * 1.02);
      var am = new MB('metal');
      am.box(0.13, 0.11, 0.46, '#c8402f', 0, 0, -cz * 0.23);
      am.box(0.15, 0.05, 0.16, '#8d2b22', 0, 0.07, -cz * 0.05);
      am.cyl(0.045, 0.045, 0.44, 8, '#d9a15c', 0, -0.19, -cz * 0.42);
      am.cyl(0.062, 0.062, 0.05, 8, '#b8863f', 0, -0.40, -cz * 0.42);
      addMesh(arm, am, mats);
      g.add(arm);
      out.clamps.push({ g: arm, open: cz < 0 ? -0.95 : 0.95 });
    });

    /* 1층 흰 가대(페데스탈) — 스팟 로봇 4대 받침 */
    [-2.1, -0.7, 0.7, 2.1].forEach(function (dxp) {
      m.box(1.16, 0.95, 1.16, '#eef2f7', X + dxp, 0.475, MARRY.spotZ);
      m.box(1.06, 0.06, 1.06, '#3f4a58', X + dxp, 0.985, MARRY.spotZ);
      kk.box(1.40, 0.08, 1.40, '#2a3038', X + dxp, 0.04, MARRY.spotZ);
      rd.box(0.10, 0.06, 1.28, '#a8352a', X + dxp, 0.90, MARRY.spotZ - 0.60);
      pl.box(1.28, 0.07, 0.16, '#f2b21a', X + dxp, 0.18, MARRY.spotZ + 0.60);
      [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]].forEach(function (bq) {
        m.cyl(0.05, 0.05, 0.06, 8, '#8d97a3', X + dxp + bq[0], 0.98, MARRY.spotZ + bq[1]);
      });
    });

    /* ── ⑥ 셔틀 레일 (지그 → 라인) ── */
    [X - 0.95, X + 0.95].forEach(function (sx) {
      m.box(0.09, 0.07, 3.40, '#6d7683', sx, 1.07, JZ + 1.58, 0.055, 0, 0);
      m.box(0.16, 0.05, 0.16, '#4a525e', sx, 0.98, JZ + 2.9);
      m.box(0.16, 0.05, 0.16, '#4a525e', sx, 1.12, JZ + 0.3);
    });
    m.box(2.10, 0.10, 0.14, '#4a525e', X, 0.92, JZ + 3.05);

    /* ── ⑦ 안전 유리 펜스 (셀 양 끝) ── */
    [X0, X1].forEach(function (fx) {
      gl.add(new T.PlaneGeometry(5.9, 1.85), null, M(fx, 1.05, -4.25, 0, Math.PI / 2, 0));
      for (var pz2 = -7.2; pz2 < -1.3; pz2 += 1.48) {
        pl.box(0.08, 2.06, 0.08, '#f2b21a', fx, 1.03, pz2);
      }
      pl.box(0.06, 0.08, 5.9, '#f2b21a', fx, 2.02, -4.25);
      m.box(0.14, 0.12, 5.9, '#8d97a3', fx, 0.06, -4.25);
    });
    /* 덱 난간에 붙인 공정 표지 — 현장 사인보드 느낌 */
    if (!TEX.marrySign) {
      var c2 = cv(512, 128), q2 = c2.getContext('2d');
      q2.fillStyle = '#1b2028'; q2.fillRect(0, 0, 512, 128);
      q2.fillStyle = '#f2b21a'; q2.fillRect(0, 0, 16, 128);
      q2.fillStyle = '#f2b21a'; q2.font = '800 40px Arial, sans-serif'; q2.textBaseline = 'middle';
      q2.fillText('REAR FLOOR', 32, 48);
      q2.fillStyle = '#cfd6df'; q2.font = '700 26px Arial, sans-serif';
      q2.fillText('FRAME + PANEL MARRY', 34, 92);
      TEX.marrySign = tex(c2);
    }
    var sg2 = new T.Sprite(new T.SpriteMaterial({ map: TEX.marrySign, transparent: true, depthWrite: false }));
    sg2.scale.set(4.4, 1.1, 1);
    sg2.position.set(X - 5.6, DY + 1.55, DZ1 - 0.12);
    g.add(sg2);

    /* ── ⑧ 드레스팩 — 덱 난간에서 로봇으로 늘어진 굵은 보라·검정 케이블 ── */
    [-1.9, 1.9].forEach(function (dx2) {
      var bx2 = X + dx2;
      mbCable(m, bx2 - 0.55, DY + 0.72, DZ1 - 0.10, bx2 - 0.30, DY + 0.34, MARRY.robotZ + 0.55, 0.34, 0.058, '#3a2a5c');
      mbCable(m, bx2 - 0.34, DY + 0.78, DZ1 - 0.10, bx2 + 0.10, DY + 0.32, MARRY.robotZ + 0.62, 0.40, 0.048, '#15181d');
      mbCable(m, bx2 + 0.42, DY + 0.70, DZ1 - 0.10, bx2 + 0.62, DY + 0.30, MARRY.robotZ + 0.25, 0.30, 0.044, '#3a2a5c');
      m.box(1.7, 0.10, 0.34, '#5d6673', bx2, DY + 0.80, DZ1 - 0.10);       /* 케이블 트레이 */
    });
    [-2.1, -0.7, 0.7, 2.1].forEach(function (dx3, i3) {
      var bx3 = X + dx3;
      mbCable(m, bx3 + 0.30, 0.95, MARRY.spotZ - 0.30, bx3 + 0.55, 0.30, DZ1 + 1.2, 0.30, 0.05, i3 % 2 ? '#3a2a5c' : '#15181d');
      mbCable(m, bx3 - 0.26, 0.95, MARRY.spotZ - 0.26, bx3 - 0.50, 0.26, DZ1 + 1.1, 0.26, 0.042, i3 % 2 ? '#15181d' : '#3a2a5c');
    });

    /* ── ⑨ 덱 앞 매거진(프레임·판넬 적재대) ── */
    [-2.60, 2.60].forEach(function (mgo) {
      var mx = X + mgo;
      m.box(2.94, 0.10, 1.70, '#3f4a58', mx, DY + 0.05, MARRY.magZ);
      m.box(2.94, 0.14, 0.10, '#2f6fb5', mx, DY + 0.22, MARRY.magZ - 0.78);
      m.box(2.94, 0.14, 0.10, '#2f6fb5', mx, DY + 0.22, MARRY.magZ + 0.78);
      [[-1.40, -0.72], [1.40, -0.72], [-1.40, 0.72], [1.40, 0.72]].forEach(function (q) {
        m.box(0.10, 0.20, 0.10, '#5d6673', mx + q[0], DY + 0.10, MARRY.magZ + q[1]);
      });
    });

    /* ── ⑩ 부품 메시 — 매거진 스택 · 운반 · 지그 결합체 ── */
    var stkMat = new T.MeshStandardMaterial({
      color: '#a3adb9', roughness: 0.46, metalness: 0.55,
      envMap: mats.metal.envMap, envMapIntensity: 0.8
    });
    var k2, mm2;
    for (k2 = 0; k2 < 3; k2++) {
      mm2 = new T.Mesh(geo.frame, mats.metal);
      mm2.position.set(X - 2.60, MARRY.magTop + k2 * 0.21, MARRY.magZ);
      mm2.scale.set(0.86, 0.86, 0.86);
      g.add(mm2); out.stacks.push(mm2);
    }
    for (k2 = 0; k2 < 3; k2++) {
      mm2 = new T.Mesh(geo.panel, stkMat);
      mm2.position.set(X + 2.60, MARRY.magTop + k2 * 0.19, MARRY.magZ);
      mm2.scale.set(0.86, 0.86, 0.86);
      g.add(mm2); out.stacks.push(mm2);
    }
    out.carA = new T.Mesh(geo.frame, mats.metal);
    out.carA.visible = false; g.add(out.carA);
    out.carB = new T.Mesh(geo.panel, stkMat);
    out.carB.visible = false; g.add(out.carB);
    out.asmG.position.set(X, JY, JZ);
    out.jigFrame = new T.Mesh(geo.frame, mats.metal);
    out.jigFrame.visible = false;
    out.asmG.add(out.jigFrame);
    out.jigPanel = new T.Mesh(geo.panel, stkMat.clone());
    out.jigPanel.position.set(0, 0.19, 0);
    out.jigPanel.visible = false;
    out.asmG.add(out.jigPanel);
    g.add(out.asmG);

    /* 스팟 로봇 타점 — 지그에 결합된 판넬의 남측 플랜지(정면에서 보이는 쪽) */
    [-2.1, -0.7, 0.7, 2.1].forEach(function (dx4, i4) {
      /* 바깥 로봇은 판넬 플랜지 끝단, 안쪽 로봇은 가운데를 친다 */
      var out2 = Math.abs(dx4) > 1.4, sg4 = dx4 < 0 ? -1 : 1;
      var cx4 = out2 ? 1.25 : 0.55;
      out.welds.push([
        [X + sg4 * (cx4 + 0.16), 1.44, JZ + 0.94],
        [X + sg4 * cx4, 1.44, JZ + 0.82],
        [X + sg4 * (cx4 - 0.14), 1.44, JZ + 0.68]
      ]);
    });

    addMesh(g, m, mats); addMesh(g, pl, mats); addMesh(g, wt, mats);
    addMesh(g, yl, mats); addMesh(g, kk, mats); addMesh(g, rd, mats); addMesh(g, gl, mats);
    return out;
  }

  var MARRY_HOT = new T.Color('#ffb457');

  /* =====================================================================
     리어플로워 메리지 — 프레임/판넬 서브라인 → 리프터 → 2층 덱 → 메리지
     ---------------------------------------------------------------------
     위상: ① 프레임 픽업·안착 → ② 판넬 메리지 → ③ 클램프 → ④ 동시 용접
           → ⑤ 언클램프 → 셔틀 → 본라인 (전 단계가 겹치지 않는다)
     ===================================================================== */
  function makeMarry2(dyn, cfg) {
    var X = MARRY.x, A = cfg.frameRobot, B = cfg.panelRobot, W = cfg.welds || [], WPT = cfg.weldPts || [];
    var S = cfg.asmG, JF = cfg.jigFrame, JP = cfg.jigPanel, CA = cfg.carA, CB = cfg.carB;
    var clamps = cfg.clamps || [], stacks = cfg.stacks || [];
    var st = { p: 0, phase: 'idle', welds: 0, done: 0, clamp: 0 };
    var homeA = [X - 1.90, 2.95, -6.02], homeB = [X + 1.90, 2.95, -6.02];
    var pickA = [X - 2.60, 3.10, MARRY.magZ], pickB = [X + 2.60, 3.10, MARRY.magZ];
    var placeA = [X - 0.95, 1.61, MARRY.jigZ], placeB = [X + 0.95, 1.79, MARRY.jigZ];
    var carryA = false, carryB = false, nF = 3, nP = 3, marryFlash = 0, wasWrap = false, frame = 0;
    var _tv = new T.Vector3();
    function at(v, a, b) { return clamp((v - a) / (b - a), 0, 1); }
    function mix(p, q, f) { return [lerp(p[0], q[0], f), lerp(p[1], q[1], f), lerp(p[2], q[2], f)]; }
    function layout() {
      for (var i = 0; i < 3; i++) {
        if (stacks[i]) { stacks[i].visible = i < nF; stacks[i].position.y = MARRY.magTop + i * 0.21; }
        if (stacks[3 + i]) { stacks[3 + i].visible = i < nP; stacks[3 + i].position.y = MARRY.magTop + i * 0.19; }
      }
    }
    function resetParts() {
      S.position.set(X, MARRY.jigY, MARRY.jigZ);
      S.visible = true;
      JF.visible = false; JP.visible = false;
      CA.visible = false; CB.visible = false;
      carryA = false; carryB = false;
      layout();
    }
    function tipOf(r) {
      var e = r.mFlange.elements, tl = TOOL_TIP[r.tool || 'spot'] * r.s;
      _tv.set(e[12] + e[4] * tl, e[13] + e[5] * tl, e[14] + e[6] * tl);
      return _tv;
    }
    function carryTo(mesh, r) {
      if (!mesh || !r || !r.mFlange) return;
      var v = tipOf(r);
      mesh.position.set(v.x, v.y - 0.13, v.z);
    }
    layout();

    function update(p, dt, mode) {
      frame++;
      var run = mode !== 'alarm';
      st.p = p;
      if (!run) { st.phase = 'alarm'; return; }
      /* 택트가 한 바퀴 돌면 새 사이클 */
      if (p < st.lastP) { resetParts(); st.done++; if (cfg.onMarried) cfg.onMarried(); }
      st.lastP = p;

      pickA[1] = MARRY.magTop + Math.max(0, nF - 1) * 0.21 + 0.39;
      pickB[1] = MARRY.magTop + Math.max(0, nP - 1) * 0.19 + 0.39;

      /* ---- A: 프레임 (덱 매거진 → 지그) ---- */
      if (A) {
        var tg, over = [pickA[0], pickA[1] + 0.52, pickA[2]];
        if (p < 0.03) tg = homeA;
        else if (p < 0.10) tg = mix(homeA, over, smoothstep(at(p, 0.03, 0.10)));
        else if (p < 0.13) tg = mix(over, pickA, smoothstep(at(p, 0.10, 0.13)));
        else if (p < 0.15) {
          tg = pickA;
          if (!carryA && nF > 0) { carryA = true; CA.visible = true; nF = Math.max(0, nF - 1); layout(); }
        } else if (p < 0.22) {
          if (carryA) tg = mix(pickA, [placeA[0], placeA[1] + 0.62, placeA[2]], smoothstep(at(p, 0.15, 0.22)));
          else tg = [pickA[0], pickA[1] + 0.5, pickA[2]];
        } else if (p < 0.26) tg = mix([placeA[0], placeA[1] + 0.62, placeA[2]], placeA, smoothstep(at(p, 0.22, 0.26)));
        else if (p < 0.29) {
          tg = placeA;
          if (carryA) { carryA = false; CA.visible = false; JF.visible = true; }
        } else tg = mix(placeA, homeA, smoothstep(at(p, 0.29, 0.37)));
        A.hs = { tgt: tg, pitch: 3.04 };
        if (carryA) carryTo(CA, A);
      }
      st.frameOn = JF.visible;

      /* ---- B: 판넬 (프레임 위로 메리지) ---- */
      if (B) {
        var tg2, over2 = [pickB[0], pickB[1] + 0.52, pickB[2]];
        if (p < 0.13) tg2 = homeB;
        else if (p < 0.19) tg2 = mix(homeB, over2, smoothstep(at(p, 0.13, 0.19)));
        else if (p < 0.22) tg2 = mix(over2, pickB, smoothstep(at(p, 0.19, 0.22)));
        else if (p < 0.24) {
          tg2 = pickB;
          if (!carryB && nP > 0) { carryB = true; CB.visible = true; nP = Math.max(0, nP - 1); layout(); }
        } else if (p < 0.31) {
          if (carryB) tg2 = mix(pickB, [placeB[0], placeB[1] + 0.62, placeB[2]], smoothstep(at(p, 0.24, 0.31)));
          else tg2 = [pickB[0], pickB[1] + 0.5, pickB[2]];
        } else if (p < 0.35) tg2 = mix([placeB[0], placeB[1] + 0.62, placeB[2]], placeB, smoothstep(at(p, 0.31, 0.35)));
        else if (p < 0.38) {
          tg2 = placeB;
          if (carryB) { carryB = false; CB.visible = false; JP.visible = true; marryFlash = 1; }
        } else tg2 = mix(placeB, homeB, smoothstep(at(p, 0.38, 0.46)));
        B.hs = { tgt: tg2, pitch: 3.04 };
        if (carryB) carryTo(CB, B);
      }
      st.partOn = JF.visible && JP.visible;

      /* ---- ③ 클램프: 두 파츠가 다 앉은 뒤 닫힌다 ---- */
      var clampF = at(p, 0.40, 0.45) * (1 - at(p, 0.68, 0.71));
      st.clamp = clampF;
      for (var ci = 0; ci < clamps.length; ci++) {
        clamps[ci].g.rotation.x = lerp(clamps[ci].open, 0, clampF);
      }
      if (marryFlash > 0 && JP && JP.material) {
        marryFlash = Math.max(0, marryFlash - dt * 1.6);
        JP.material.emissive.copy(MARRY_HOT);
        JP.material.emissiveIntensity = marryFlash * 1.1;
      }

      /* ---- ④ 동시 용접: 클램프 닫힘 + 두 파츠 안착 시에만 ---- */
      for (var wi = 0; wi < W.length; wi++) {
        var r = W[wi];
        var home = [r.x + (wi % 2 ? 0.34 : -0.34), 2.52, -2.32];
        var okWeld = p >= 0.45 && p < 0.68 && clampF > 0.97 && st.partOn;
        if (!okWeld) { r.hs = { tgt: home, pitch: 2.62 }; continue; }
        var ext = Math.min(at(p, 0.45, 0.48), 1 - at(p, 0.655, 0.68));
        var pts = WPT[wi];
        if (!pts) continue;
        var k = Math.floor((p - 0.45) * 34 + wi * 0.7);
        k = ((k % pts.length) + pts.length) % pts.length;
        var pt = pts[k] || pts[0];
        r.hs = { tgt: mix(home, [pt[0], pt[1] + 0.50, pt[2]], ext), pitch: lerp(2.62, 3.02, ext) };
        if (ext > 0.85 && ((frame + wi * 2) % 3) === 0) {
          var v = tipOf(r);
          if (dyn.sparks) dyn.sparks.emit(v.x, v.y, v.z, 'spot', 4);
          st.welds++;
        }
      }

      /* ---- ⑤ 언클램프 → 셔틀 → 본라인 ---- */
      if (p > 0.71 && p < 0.81) {
        var f = smoothstep(at(p, 0.71, 0.81));
        S.position.set(X, lerp(MARRY.jigY, 0.98, f), lerp(MARRY.jigZ, -1.55, f));
        S.visible = true;
        st.phase = 'shuttle';
      } else if (p >= 0.81) {
        if (S.visible) S.visible = false;
        st.phase = 'wait';
      } else if (p >= 0.45) st.phase = 'weld';
      else if (p >= 0.40) st.phase = 'clamp';
      else st.phase = 'load';
    }

    return {
      update: update, state: st,
      info: function () {
        return { phase: Math.round(st.p * 100) / 100, state: st.phase, welds: st.welds, done: st.done,
          rob: (A ? 1 : 0) + (B ? 1 : 0), welders: W.length, clamp: Math.round(st.clamp * 100) / 100 };
      },
      dropFrame: function () { nF = Math.min(3, nF + 1); layout(); },
      dropPanel: function () { nP = Math.min(3, nP + 1); layout(); }
    };
  }

  /* =====================================================================
     PNL ASSY — 판넬 조립 · 지그 안착 · 클램프 · 용접 · 7축 RTU 이송
     ---------------------------------------------------------------------
     현장 순서 그대로의 '물리 연속 공정'이다. 허공 스폰도, 순간 변신도 없다.
       ① 파렛트(PLT)에 쌓인 판넬을 핸들링 로봇이 손끝(TCP)을 실제로 내려
          빨간 공압 클램프 팁으로 물고, 팔을 돌려 지그 위에 내려놓는다.
          판넬은 무는 순간부터 놓는 순간까지 로봇 손끝을 따라 움직인다.
       ② 빨간 토글 클램프가 닫히고 스팟·스터드·실러 로봇이 타점과 비드를 찍는다.
       ③ 가운데 7축 리니어 주행축(RTU) 캐리지가 차체를 들어 올려 다음
          스테이션 지그로 실제로 운반해 안착시킨다 — 차체는 캐리지에 실려 간다.
       ④ 차체는 판넬이 한 장씩 붙으면서 단계별로 완성된다(중간에 뚝딱 없음).
     좌표: 라인 z ∈ [-7.4, 7.4], 로봇 손끝은 |z| ≤ 7.2, 사람은 펜스 밖.
     ===================================================================== */
  var PNL = {
    x0: -298, pitch: 12.0, n: 4, z: 0,
    jigY: 0.94, bodyY: 0.995, outX: -234, parkX: -292,
    fence: 7.5, bayN: -7.9, bayS: 7.9
  };
  /* 스테이션별로 붙는 판넬 — 0:리어플로어 프레임·판넬, 1:사이드 멤버, 2:크로스·터널 */
  var PNL_ADD = [['frame', 'panel'], ['sideL', 'sideR'], ['cross', 'tunnel'], []];
  var PNL_SPEC = {
    frame: { x: 0, y: 0.10, z: 0, w: 2.62, h: 0.20, d: 1.78 },
    panel: { x: 0, y: 0.15, z: 0, w: 2.56, h: 0.20, d: 1.90 },
    sideL: { x: 0, y: 0.16, z: -0.98, w: 3.04, h: 0.22, d: 0.30 },
    sideR: { x: 0, y: 0.16, z: 0.98, w: 3.04, h: 0.22, d: 0.30 },
    cross: { x: 0.98, y: 0.26, z: 0, w: 0.26, h: 0.18, d: 1.80 },
    tunnel: { x: -0.34, y: 0.28, z: 0, w: 2.10, h: 0.18, d: 0.46 }
  };
  var PNL_PG = {};
  /* 프레스 성형 판넬 — 평판 박스가 아니라 엠보싱 리브·플랜지·측면 보강재가
     있는 실제 차체 판넬 단면을 ExtrudeGeometry 로 굽는다. */
  var PNL_BOX = {};
  function extrudeProfile(pts, depth, bevel) {
    var sh = new T.Shape();
    sh.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) {
      var q = pts[i];
      if (q.length > 2) sh.quadraticCurveTo(q[2], q[3], q[0], q[1]);
      else sh.lineTo(q[0], q[1]);
    }
    sh.closePath();
    var g = new T.ExtrudeGeometry(sh, {
      depth: depth, bevelEnabled: true, bevelSize: bevel || 0.012,
      bevelThickness: bevel || 0.012, bevelSegments: 2, curveSegments: 10, steps: 1
    });
    g.translate(0, 0, -depth / 2);
    return g;
  }
  function pnlPartGeo(kind) {
    if (PNL_PG[kind]) return PNL_PG[kind];
    var s = PNL_SPEC[kind], mb = new MB('metal');
    var A = '#c9d1dc', B = '#b3bcc8', Cc = '#98a3b1', D = '#8b96a3';
    if (kind === 'frame') {
      /* 리어 플로어 프레임 — 좌우 사이드 멤버(압출 단면) + 크로스 멤버 + 플로어 판 */
      [-1, 1].forEach(function (sd) {
        mb.add(extrudeProfile([[-0.075, -0.075], [0.075, -0.075], [0.095, 0.0], [0.075, 0.075], [-0.075, 0.075], [-0.095, 0.0]], s.w, 0.012), B, M(0, 0, sd * 0.86, 0, Math.PI / 2, 0));
        mb.box(s.w, 0.035, 0.20, A, 0, 0.088, sd * 0.86);
      });
      [-0.95, -0.18, 0.56, 1.14].forEach(function (cx) {
        mb.add(extrudeProfile([[-0.055, -0.06], [0.055, -0.06], [0.07, 0.0], [0.055, 0.06], [-0.055, 0.06], [-0.07, 0.0]], 1.70, 0.01), B, M(cx, 0.0, 0, 0, 0, Math.PI / 2));
        mb.box(0.20, 0.045, 1.74, A, cx, 0.075, 0);
      });
      /* 플로어 판 — 엠보싱 리브 */
      mb.box(2.30, 0.035, 1.66, A, 0, 0.10, 0);
      [-0.62, 0.0, 0.62].forEach(function (cx) { mb.box(0.09, 0.028, 1.60, Cc, cx, 0.132, 0); });
      [-0.52, 0.52].forEach(function (cz) { mb.box(2.24, 0.028, 0.09, Cc, 0, 0.132, cz); });
      /* 마운트 브래킷 · 댐퍼 보스 */
      [-1.12, 1.12].forEach(function (cx) {
        [-1, 1].forEach(function (sd) {
          mb.box(0.26, 0.16, 0.24, D, cx, 0.0, sd * 0.86);
          mb.cyl(0.045, 0.045, 0.030, 10, '#cfd6df', cx, 0.088, sd * 0.86);
        });
      });
      mb.cyl(0.075, 0.075, 0.26, 10, '#5d6673', -0.9, 0.10, 0.34, 0, 0, Math.PI / 2);
      mb.box(0.30, 0.10, 0.10, '#7b8592', 1.05, 0.06, 0.55);
    } else if (kind === 'panel') {
      /* 루프/플로어 프레스 판넬 — 단면 곡선(크라운·드로잉 비드)을 눕혀 굽는다 */
      var prof = [[-0.92, 0.02], [-0.90, 0.075], [-0.62, 0.10], [-0.20, 0.115], [0.20, 0.115],
        [0.62, 0.10], [0.90, 0.075], [0.92, 0.02], [0.90, 0.0], [0.0, 0.0], [-0.90, 0.0]];
      mb.add(extrudeProfile(prof, 2.50, 0.014), A, M(0, 0, 0, 0, Math.PI / 2, 0));
      /* 엠보싱 리브 — 길이 방향 3줄 + 가로 2줄 */
      [-0.30, 0.0, 0.30].forEach(function (cx) { mb.box(0.055, 0.035, 1.74, B, cx, 0.128, 0); });
      [-0.52, 0.52].forEach(function (cz) { mb.box(2.30, 0.030, 0.055, B, 0, 0.128, cz); });
      /* 테두리 플랜지(다른 판넬과 겹치는 접합면) */
      [-1, 1].forEach(function (sd) {
        mb.add(extrudeProfile([[0.0, 0.0], [0.075, 0.0], [0.075, 0.035], [0.0, 0.045]], 2.40, 0.008), B, M(0, 0, sd * 0.93, 0, Math.PI / 2, 0));
      });
      /* 스페어타이어 웰 · 서스펜션 보스 */
      mb.cyl(0.44, 0.40, 0.09, 20, B, -0.64, 0.06, -0.46);
      mb.cyl(0.30, 0.26, 0.05, 16, Cc, -0.64, 0.105, -0.46);
      mb.cyl(0.10, 0.10, 0.06, 12, D, 0.78, 0.10, 0.52);
    } else if (kind === 'sideL' || kind === 'sideR') {
      /* 사이드 멤버/사이드 아우터 — ㄷ자 단면 + 볼트 보스 */
      var sp = [[-0.15, 0.0], [0.13, 0.0], [0.15, 0.055], [0.13, 0.11], [0.02, 0.13], [-0.13, 0.11], [-0.15, 0.055]];
      mb.add(extrudeProfile(sp, s.w, 0.012), A, M(0, 0, 0, 0, Math.PI / 2, 0));
      mb.box(2.84, 0.035, 0.28, B, 0, 0.135, 0);
      [-1.0, 0.0, 1.0].forEach(function (cx) { mb.box(0.10, 0.045, 0.24, Cc, cx, 0.16, 0); });
      [-1.2, 0, 1.2].forEach(function (cx) {
        mb.cyl(0.075, 0.075, 0.10, 12, D, cx, 0.03, 0.0);
        mb.cyl(0.045, 0.045, 0.05, 8, '#cfd6df', cx, 0.085, 0.0);
      });
      [-1.05, 0.35, 1.05].forEach(function (cx) { mb.cyl(0.05, 0.05, 0.24, 10, '#5d6673', cx, 0.16, 0.06); });
    } else if (kind === 'cross') {
      mb.add(extrudeProfile([[-0.11, 0.0], [0.11, 0.0], [0.13, 0.045], [0.11, 0.09], [-0.11, 0.09], [-0.13, 0.045]], s.d, 0.012), B, M(0, 0, 0, 0, 0, 0));
      mb.box(0.20, 0.035, s.d - 0.12, A, 0, 0.108, 0);
      [-1, 1].forEach(function (sd) { mb.box(0.22, 0.14, 0.18, D, 0, 0.02, sd * 0.86); });
      mb.cyl(0.055, 0.055, 0.10, 10, '#c9d2dc', 0, 0.12, 0.5);
    } else {
      /* 터널 — 아치 단면 */
      mb.add(extrudeProfile([[-0.23, 0.0], [0.23, 0.0], [0.21, 0.06], [0.14, 0.11], [0.0, 0.125], [-0.14, 0.11], [-0.21, 0.06]], s.w, 0.012), A, M(0, 0, 0, 0, Math.PI / 2, 0));
      mb.box(s.w - 0.3, 0.03, 0.14, B, 0, 0.14, 0);
      [-0.85, 0.85].forEach(function (cx) { mb.box(0.08, 0.09, s.d + 0.04, Cc, cx, 0.02, 0); });
    }
    PNL_PG[kind] = geoOf(mb);
    PNL_PG[kind].computeBoundingBox();
    PNL_BOX[kind] = PNL_PG[kind].boundingBox;
    return PNL_PG[kind];
  }

  function pnlAssy(S, dyn, cfg) {
    var mats = S.mats, scene = S.scene;
    var X = PNL.x0, PITCH = PNL.pitch, N = PNL.n, JY = PNL.jigY, BY = PNL.bodyY;
    var X1 = X + PITCH * N, FENCE = PNL.fence;

    /* ---------- 바닥 · 구획 ---------- */
    var q0 = new MB('matte');
    q0.add(new T.PlaneGeometry(PITCH * N + 8, 17.0), '#3a5644', M((X + X1) / 2, 0.014, 0, -Math.PI / 2, 0, 0));
    addMesh(scene, q0, mats);
    var yd = new MB('markY');
    [-1, 1].forEach(function (sd) {
      yd.add(new T.PlaneGeometry(PITCH * N + 6, 0.12), null, M((X + X1) / 2, 0.02, sd * 6.6, -Math.PI / 2, 0, 0));
    });
    addMesh(scene, yd, mats);

    /* ---------- 7축 리니어 주행축(RTU) — 레일 · 드래그체인 ---------- */
    var railLen = (PNL.outX + 6) - (X - 4), railC = ((PNL.outX + 6) + (X - 4)) / 2;
    var rl = new MB('metal'), ry2 = new MB('markY'), kk = new MB('markK');
    kk.box(railLen + 1.6, 0.05, 3.1, '#2a3038', railC, 0.025, 0);
    [-1, 1].forEach(function (sd) {
      rl.box(railLen, 0.09, 0.17, '#8d97a3', railC, 0.10, sd * 1.06);
      rl.box(railLen, 0.11, 0.24, '#5d6673', railC, 0.05, sd * 1.06);
      for (var tx = X - 3; tx < PNL.outX + 5; tx += 0.42) {
        rl.box(0.13, 0.035, 0.19, '#cfd6df', tx, 0.145, sd * 1.06);
      }
    });
    /* 케이블 트로프 + 동력 케이블 */
    rl.box(railLen, 0.06, 0.42, '#39414c', railC, 0.09, -1.86);
    rl.box(railLen, 0.16, 0.05, '#4a525e', railC, 0.16, -2.06);
    rl.box(railLen, 0.16, 0.05, '#4a525e', railC, 0.16, -1.66);
    for (var ci = 0; ci < 3; ci++) {
      rl.cyl(0.028, 0.028, railLen - 0.6, 6, ['#15181d', '#b8342c', '#2f6fb5'][ci], railC, 0.19, -1.80 + ci * 0.14, 0, 0, Math.PI / 2);
    }
    addMesh(scene, rl, mats); addMesh(scene, kk, mats); addMesh(scene, ry2, mats);

    /* ---------- 스테이션 ---------- */
    var stations = [], specs = [], cells = [];

    function mkStation(k) {
      var x = X + PITCH * (k + 0.5);
      /* 체크 강판 데크 + 노란 지그 베이스 */
      var deckG = new T.Mesh(new T.PlaneGeometry(9.6, 10.4), mats.deckPlate);
      deckG.rotation.x = -Math.PI / 2;
      deckG.position.set(x, 0.022, 0);
      scene.add(deckG);
      var jgG = new T.Group(); jgG.position.set(x, 0, 0); scene.add(jgG);
      /* ---------- 정밀 지그 — 베이스 프레임 · 서포트 브래킷 · 공압 실린더 ·
         로케이터 핀 · 빨간 클램프 암이 실제로 조립된 치구 ---------- */
      var jg = new MB('metal'), jy = new MB('markY'), jp = new MB('plastic');
      /* 베이스 프레임 — 각관 용접 프레임 + 마운팅 풋 */
      jy.box(6.0, 0.16, 2.9, '#8a7420', 0, JY - 0.13, 0);
      jg.box(6.06, 0.05, 2.96, '#c9a227', 0, JY - 0.045, 0);
      [-1, 1].forEach(function (sd) {
        jg.box(6.0, 0.14, 0.14, '#5d6673', 0, 0.30, sd * 1.42);
        jg.box(6.0, 0.05, 0.20, '#7c8695', 0, 0.39, sd * 1.42);
        jg.box(6.0, 0.10, 0.10, '#4a525e', 0, 0.62, sd * 1.44);
      });
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
        jg.box(0.24, JY - 0.16, 0.24, '#4a525e', q[0] * 2.72, (JY - 0.16) / 2 + 0.05, q[1] * 1.28);
        jg.box(0.38, 0.05, 0.38, '#3f4a58', q[0] * 2.72, 0.028, q[1] * 1.28);
        jg.cyl(0.03, 0.03, 0.06, 8, '#cfd6df', q[0] * 2.72, 0.07, q[1] * 1.28);
      });
      /* 상판 — 정밀 가공 패드(연삭면) + T 슬롯 홈 */
      jg.box(5.6, 0.06, 2.5, '#9aa4b0', 0, JY - 0.035, 0);
      [-1.5, 0, 1.5].forEach(function (cx) {
        jg.box(4.9, 0.012, 0.13, '#2f363f', cx, JY + 0.002, 0.0);
      });
      /* 서포트 브래킷 — 판넬 하면을 받치는 가공 블록 6기 */
      [[-1.12, -0.86], [1.12, -0.86], [-1.12, 0.86], [1.12, 0.86], [0.0, -0.86], [0.0, 0.86]].forEach(function (q) {
        jg.box(0.30, 0.075, 0.30, '#b9c2cd', q[0], JY + 0.035, q[1]);
        jg.box(0.22, 0.02, 0.22, '#dfe6ee', q[0], JY + 0.078, q[1]);
      });
      /* 로케이터 — 테이퍼 핀 + 부싱 + 가이드 블록 (프레임 코너를 정확히 잡는다) */
      [[-1.12, -0.86], [1.12, -0.86], [-1.12, 0.86], [1.12, 0.86]].forEach(function (q) {
        jg.cyl(0.085, 0.095, 0.06, 12, '#5d6673', q[0], JY + 0.03, q[1]);
        jg.cyl(0.045, 0.055, 0.10, 12, '#cfd6df', q[0], JY + 0.09, q[1]);
        jg.cone(0.03, 0.05, 10, '#e8eef6', q[0], JY + 0.155, q[1]);
        jg.box(0.20, 0.10, 0.06, '#2f6fb5', q[0], JY + 0.09, q[1] + (q[1] > 0 ? 0.13 : -0.13));
      });
      /* 공압 실린더 + 빨간 클램프 암(클램프 은행과 함께 움직인다) */
      for (var ci2 = 0; ci2 < 6; ci2++) {
        var sd2 = ci2 % 2 ? 1 : -1, sl2 = Math.floor(ci2 / 2);
        var cx2 = x + (-1.5 + sl2 * 1.5);
        jg.box(0.26, 0.20, 0.26, '#2b313a', cx2 - x, JY + 0.02, sd2 * 1.12);
        jg.cyl(0.055, 0.055, 0.18, 12, '#8d97a3', cx2 - x, JY + 0.20, sd2 * 1.05, 0, 0, Math.PI / 2);
        jp.add(hoseGeo([[cx2 - x - 0.1, JY + 0.10, sd2 * 1.20], [cx2 - x, JY + 0.05, sd2 * 1.30], [cx2 - x + 0.12, JY + 0.02, sd2 * 1.36]], 0.020, 8, 5), '#b8342c');
        jg.box(0.16, 0.05, 0.30, '#c9d2dc', cx2 - x, JY + 0.10, sd2 * 1.24);
      }
      /* 부품 감지 센서 · 케이블 트레이 */
      jg.box(0.10, 0.10, 0.10, '#2b313a', -2.4, JY + 0.13, 1.10);
      jg.cyl(0.02, 0.02, 0.10, 8, '#e8b420', -2.4, JY + 0.20, 1.10);
      jg.box(5.4, 0.05, 0.22, '#39414c', 0, 0.66, -1.30);
      [-1, 1].forEach(function (sd) { jg.box(5.4, 0.03, 0.04, '#2f6fb5', 0, 0.545, -1.30 + sd * 0.10); });
      addMesh(jgG, jg, mats); addMesh(jgG, jy, mats); addMesh(jgG, jp, mats);
      /* 클램프 은행 — 클램프 암 6기(레드)를 지그 옆에 붙인다 */
      var cl = [];
      for (var cb = 0; cb < 6; cb++) {
        var cbs = cb % 2 ? 1 : -1, cbl = Math.floor(cb / 2);
        cl.push(S.bank.add(x + (-1.5 + cbl * 1.5), BY + 0.30, cbs * 1.00, cbs > 0 ? Math.PI : 0));
      }

      /* 로봇 — 핸들링 2대 + 스팟 2대 (+ 스터드/실러) */
      var rob = [];
      function addRob(lx, lz, scale, tool, kind, tag) {
        var wx = x + lx, wz = lz;
        specs.push({
          x: wx, z: wz, y: 0, ry: lz > 0 ? Math.PI : 0, scale: scale,
          kind: kind || 'handler', tool: tool, group: 'pnl', line: 'pnl', tag: tag,
          cell: { x0: x - 8.5, x1: x + 8.5, z0: -7.2, z1: 7.2 }
        });
        rob.push(tag);
        return tag;
      }
      var h0 = addRob(-1.2, -2.9, 1.55, 'grip', 'handler', 'PN' + k + 'H0');
      var h1 = addRob(1.2, 2.9, 1.55, 'grip', 'handler', 'PN' + k + 'H1');
      var w0 = addRob(1.6, -2.6, 1.55, 'spot', 'weld', 'PN' + k + 'W0');
      var w1 = addRob(-1.6, 2.6, 1.55, 'spot', 'weld', 'PN' + k + 'W1');
      var extra = [];
      if (k === 1) extra.push(addRob(4.4, -3.2, 1.35, 'stud', 'weld', 'PN' + k + 'ST'));
      if (k === 2) extra.push(addRob(-4.4, 3.2, 1.35, 'sealer', 'weld', 'PN' + k + 'SL'));

      /* 파렛트 적재대 — 판넬 스택 + 라이트 커튼 + PLT 표찰 */
      var pal = [];
      (PNL_ADD[k] || []).forEach(function (kind, pi) {
        var sd3 = pi % 2 ? 1 : -1;
        var px = x + (pi % 2 ? 0.9 : -0.9) * 2.0, pz = sd3 * 4.65;
        var pg = mkPalletMesh(mats);
        pg.position.set(px, 0, pz);
        pg.scale.set(2.30, 1, 1.95);
        scene.add(pg);
        var lc = new MB('markY'), lp = new MB('metal');
        [-1, 1].forEach(function (sd4) {
          lc.box(0.12, 2.10, 0.12, '#e8b420', px + sd4 * 1.55, 1.05, pz + 0.55);
          lp.box(0.22, 0.06, 0.22, '#3f4a58', px + sd4 * 1.55, 0.03, pz + 0.55);
          lc.box(0.10, 0.10, 0.12, '#2b313a', px + sd4 * 1.55, 2.06, pz + 0.55);
        });
        addMesh(scene, lc, mats); addMesh(scene, lp, mats);
        mkLabel(scene, 'PLT', 'PNL · ' + kind.toUpperCase(), px, 1.05, pz - 1.05, 0, 0.86, 0.5, '#e8b420', '#1d222a');
        pal.push({ kind: kind, x: px, z: pz, n: 6, cap: 6, y0: 0.30, step: PNL_SPEC[kind].h + 0.04 });
      });

      var st = {
        k: k, x: x, state: k === 0 ? 'start' : 'empty', t: 0, body: null,
        add: (PNL_ADD[k] || []).slice(), clamp: 0, weldU: 0,
        cl: cl, pals: pal,
        h: [
          { tag: h0, slot: 0, robot: null, st: 'wait', t: 0, carry: '', done: true, want: false },
          { tag: h1, slot: 1, robot: null, st: 'wait', t: 0, carry: '', done: true, want: false }
        ],
        welders: [w0, w1], extras: extra, rob: rob
      };
      stations.push(st);
      cells.push({ id: 'PNL-S' + (k + 1), x: x, z: FENCE - 1.6, name: 'PNL ASSY ST-' + (k + 1), rooms: ['robot', 'welding', 'maintenance'] });
      return st;
    }
    for (var k0 = 0; k0 < N; k0++) mkStation(k0);

    /* ---------- 펜스 · 제어반 · 표찰 ---------- */
    S.fenceRuns = S.fenceRuns || [];
    S.fenceRuns.push({ x0: X - 3, x1: PNL.outX + 4, z: FENCE, gaps: [[X + 1, X + 3.6]] });
    S.fenceRuns.push({ x0: X - 3, x1: PNL.outX + 4, z: -FENCE, gaps: [] });
    S.fenceRuns.push({ x: X - 3, z0: -FENCE, z1: FENCE, gaps: [] });
    S.fenceRuns.push({ x: PNL.outX + 4, z0: -FENCE, z1: FENCE, gaps: [] });
    mkControlRow(S, { x0: X + 2, x1: X + 10, z: -9.6, ry: Math.PI, label: 'PNL ASSY CONTROL' });
    mkControl(mats, scene, dyn, X + 3.5, 9.4, Math.PI);
    mkLabel(scene, 'PNL ASSY', 'REAR FLOOR · RTU TRANSFER', (X + X1) / 2, 6.4, -6.2, 0, 7.6, 1.6, '#e8b420', '#1d222a');

    /* ---------- 판넬 인스턴스(스택 · 로봇 손 · 차체 공용) ---------- */
    var partMat = new T.MeshStandardMaterial({
      vertexColors: true, metalness: 0.62, roughness: 0.40,
      envMap: mats.metal.envMap, envMapIntensity: 0.85
    });
    var parts = {};
    Object.keys(PNL_SPEC).forEach(function (kind) {
      var im = new T.InstancedMesh(pnlPartGeo(kind), partMat, 40);
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(T.DynamicDrawUsage);
      im.count = 0;
      scene.add(im);
      parts[kind] = im;
    });
    var _pm = new T.Matrix4(), _pq = new T.Quaternion(), _pe = new T.Euler(), _pv = new T.Vector3(), _ps = new T.Vector3(1, 1, 1);

    /* ---------- 스터드 · 실러 비드 ---------- */
    var studMat = new T.MeshStandardMaterial({ color: '#c9d2dc', metalness: 0.85, roughness: 0.35 });
    var studIM = new T.InstancedMesh(new T.CylinderGeometry(0.028, 0.034, 0.14, 8), studMat, 64);
    studIM.frustumCulled = false; studIM.count = 0; scene.add(studIM);
    var beadMat = new T.MeshStandardMaterial({ color: '#5c5f63', roughness: 0.45, metalness: 0.1 });
    var beadIM = new T.InstancedMesh(new T.BoxGeometry(0.30, 0.055, 0.085), beadMat, 128);
    beadIM.frustumCulled = false; beadIM.count = 0; scene.add(beadIM);

    /* ---------- RTU 캐리지 ---------- */
    var carG = new T.Group();
    var cm = new MB('metal'), cy = new MB('markY'), cb = new MB('plastic');
    cm.box(4.2, 0.18, 2.9, '#4a525e', 0, 0.09, 0);
    cy.box(4.0, 0.06, 2.7, '#e8b420', 0, 0.21, 0);
    cm.box(4.3, 0.07, 3.0, '#7c8695', 0, 0.28, 0);
    [-1, 1].forEach(function (sd) {
      [-1, 1].forEach(function (sx) {
        cm.cyl(0.14, 0.14, 0.12, 14, '#2b313a', sx * 1.6, 0.10, sd * 1.06, Math.PI / 2, 0, 0);
      });
    });
    cb.box(0.40, 0.34, 0.40, '#2b313a', 1.9, 0.24, 0);
    cm.box(0.26, 0.20, 0.30, '#e8b420', -2.05, 0.24, 0.9);
    addMesh(carG, cm, mats); addMesh(carG, cy, mats); addMesh(carG, cb, mats);
    /* 리프트 클로 — 차체 프레임 하단(사이드 레일 밑)을 실제로 받친다.
       훅 윗면 = 프레임 하단 높이(캐리지 기준 0.742). 닫히면 레일 밑으로
       들어가고, car.lift 만큼 함께 올라가 차체를 들어 올린다. */
    var claws = [];
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
      var cg = new T.Group();
      var clm = new MB('metal'), clr = new MB('markR');
      clm.box(0.18, 0.14, 0.18, '#39414c', 0, 0.07, 0);
      clm.box(0.13, 0.52, 0.13, '#4a525e', 0, 0.36, 0);
      clr.box(0.11, 0.30, 0.11, '#c8402f', 0, 0.56, q[1] * 0.05);
      clr.box(0.12, 0.10, 0.26, '#c8402f', 0, 0.692, q[1] * 0.16);
      clr.box(0.16, 0.045, 0.20, '#8d2b22', 0, 0.735, q[1] * 0.20);
      addMesh(cg, clm, mats); addMesh(cg, clr, mats);
      cg.position.set(q[0] * 1.12, 0.28, q[1] * 0.86);
      carG.add(cg);
      claws.push(cg);
    });
    var domeMat = new T.MeshStandardMaterial({ color: '#ff8a2c', emissive: new T.Color('#ff8a2c'), emissiveIntensity: 1.9, roughness: 0.4 });
    var dome = new T.Mesh(new T.SphereGeometry(0.10, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.set(-2.05, 0.36, 0.9); carG.add(dome);
    scene.add(carG);
    var car = { x: PNL.parkX, st: 'idle', t: 0, task: null, lift: 0, claw: 0, body: null };

    /* ---------- 차체(판넬이 한 장씩 붙는 조립체) ---------- */
    var bodies = [];
    function mkBody(x) {
      var b = { x: x, y: BY, z: 0, parts: {}, studs: 0, bead: 0, hidden: false };
      bodies.push(b);
      return b;
    }

    /* ---------- 로봇 함대 ---------- */
    var fleet = makeFleet(mats, specs, dyn.look);
    dyn.fleets.push(fleet);
    scene.add(fleet.group);
    var byTag = {};
    specs.forEach(function (s, i) { byTag[s.tag] = fleet.robots[i]; });
    stations.forEach(function (st) {
      st.h.forEach(function (h) { h.robot = byTag[h.tag]; });
      st.welderR = st.welders.map(function (t) { return byTag[t]; });
      st.extraR = st.extras.map(function (t) { return byTag[t]; });
    });

    var frame = 0;

    /* 스택 최상단 판넬의 '윗면' 높이 — 지오메트리 실측 바운딩박스 기준 */
    function partTop(kind) {
      pnlPartGeo(kind);
      return (PNL_BOX[kind] ? PNL_BOX[kind].max.y : 0.1);
    }
    function stackTop(p) {
      return p.y0 + Math.max(0, p.n - 1) * p.step;
    }
    function spOf(mode) { return mode === 'alarm' ? 0 : (mode === 'teach' ? 0.4 : 1); }

    /* ---------- 핸들링 로봇: 파렛트 → 지그 (판넬이 손끝을 따라간다) ---------- */
    function stepHandler(st, h, dt, mode) {
      var r = h.robot;
      if (!r) return;
      var sp = spOf(mode);
      h.t += dt * sp;
      var pal = st.pals[h.slot];
      var home = [st.x + (h.slot ? 1.3 : -1.3), 2.4, h.slot ? 3.2 : -3.2];
      if (!pal) { r.hs = { tgt: home, pitch: 1.5 }; return; }
      var kind = pal.kind, spec = PNL_SPEC[kind];
      var topO = stackTop(pal);              /* 최상단 판넬 원점 */
      var tp = partTop(kind);                /* 판넬 윗면(원점 기준) */
      var bodyX = st.body ? st.body.x : st.x;
      var bodyY = st.body ? st.body.y : BY;
      var bodyZ = st.body ? st.body.z : 0;
      /* 안착: 판넬 원점이 bodyY+spec.y 에 정확히 오도록, 손끝은 그 윗면에 */
      var seat = [bodyX + spec.x, bodyY + spec.y + tp, bodyZ + spec.z];
      var over = [seat[0], seat[1] + 0.85, seat[2]];
      var approach = [pal.x, topO + tp + 0.75, pal.z];
      var grip = [pal.x, topO + tp + 0.004, pal.z];
      if (mode === 'alarm') { r.hs = { tgt: home, pitch: 1.5 }; h.carry = ''; return; }
      switch (h.st) {
        case 'wait':
          r.hs = { tgt: home, pitch: 1.5 };
          if (h.want && pal.n > 0) { h.st = 'approach'; h.t = 0; h.want = false; }
          break;
        case 'approach':
          r.hs = { tgt: approach, pitch: 3.02 };
          if (r.tipErr < 0.10 || h.t > 2.2) { h.st = 'down'; h.t = 0; }
          break;
        case 'down':
          r.hs = { tgt: grip, pitch: 3.06 };
          if (r.tipErr < 0.06 || h.t > 1.6) { h.st = 'grip'; h.t = 0; }
          break;
        case 'grip':
          r.hs = { tgt: grip, pitch: 3.06 };
          if (h.t > 0.45) {
            if (pal.n > 0) { pal.n--; h.carry = kind; }
            h.st = 'lift'; h.t = 0;
          }
          break;
        case 'lift':
          /* 안전 높이(Safe Z)까지 수직으로 들어올린 뒤에만 이동한다 */
          r.hs = { tgt: [pal.x, topO + tp + 1.05, pal.z], pitch: 3.02 };
          if (h.t > 0.75) { h.st = 'swing'; h.t = 0; }
          break;
        case 'swing':
          r.hs = { tgt: over, pitch: 2.55 };
          if (r.tipErr < 0.14 || h.t > 2.6) { h.st = 'place'; h.t = 0; }
          break;
        case 'place':
          r.hs = { tgt: seat, pitch: 2.98 };
          if (h.t > 0.9) { h.st = 'release'; h.t = 0; }
          break;
        case 'release':
          r.hs = { tgt: seat, pitch: 2.98 };
          if (h.t > 0.22) {
            if (h.carry) {
              if (!st.body) st.body = mkBody(st.x);
              st.body.parts[h.carry] = 1;
              h.carry = '';
            }
            h.st = 'up'; h.t = 0;
          }
          break;
        case 'up':
          r.hs = { tgt: over, pitch: 2.6 };
          if (h.t > 0.7) {
            h.st = 'wait'; h.t = 0; h.done = true;
            if (pal.n <= 0) pal.n = pal.cap;   /* 빈 파렛트는 다음 사이클에 채워진다 */
          }
          break;
      }
    }

    /* ---------- 스테이션 상태머신 ---------- */
    /* 이 스테이션 차체에서 용접할 플랜지 — 가장 바깥으로 뻗은 부품의 윗면 끝 */
    function weldFlange(st) {
      var by = st.body ? st.body.y : BY, zEdge = 0.92, topY = 0.30;
      if (st.body) {
        for (var k in st.body.parts) {
          if (!st.body.parts[k]) continue;
          var sp = PNL_SPEC[k], bb = PNL_BOX[k] || (pnlPartGeo(k), PNL_BOX[k]);
          var ze = Math.abs(sp.z) + (bb ? Math.max(Math.abs(bb.max.z), Math.abs(bb.min.z)) : 0.15);
          if (ze > zEdge) { zEdge = ze; topY = sp.y + (bb ? bb.max.y : 0.2); }
        }
      }
      return { y: by + topY - 0.015, z: zEdge - 0.025 };
    }
    function beginParts(st) {
      st.h.forEach(function (h, i) {
        h.done = !st.add[i];
        h.st = 'wait'; h.t = 0; h.carry = ''; h.want = !!st.add[i];
      });
    }
    function stepStation(st, dt, mode) {
      var sp = spOf(mode);
      st.t += dt * sp;
      var welders = st.welderR || [];
      function weldHome() {
        welders.forEach(function (r, i) {
          if (!r) return;
          r.cmd = { pt: [st.x + (i ? -1.6 : 1.6), 2.8, i ? 2.6 : -2.6], pitch: 2.6, weld: false, k: 0.9 };
        });
        (st.extraR || []).forEach(function (r) {
          if (r) r.cmd = { pt: [st.x, 2.8, 0], pitch: 2.5, weld: false, k: 0.8 };
        });
      }
      if (mode === 'alarm') {
        weldHome();
        st.h.forEach(function (h) { stepHandler(st, h, dt, mode); });
        return;
      }
      if (st.state === 'start' || st.state === 'empty') {
        weldHome();
        st.h.forEach(function (h) { stepHandler(st, h, dt, mode); });
        /* 첫 스테이션은 캐리지가 떠난 뒤에 다음 차체를 새로 조립한다 */
        if (st.k === 0 && (st.state === 'start' || (st.state === 'empty' && Math.abs(car.x - st.x) > 5.5))) {
          st.state = 'place'; st.t = 0; beginParts(st);
        }
        return;
      }
      if (st.state === 'place') {
        st.h.forEach(function (h) { stepHandler(st, h, dt, mode); });
        if (st.h.every(function (h) { return h.done; })) { st.state = 'clamp'; st.t = 0; }
        return;
      }
      if (st.state === 'clamp') {
        st.clamp = Math.min(1, st.t / 0.9);
        st.h.forEach(function (h) { stepHandler(st, h, dt, mode); });
        if (st.t > 1.0) { st.state = 'weld'; st.t = 0; }
        return;
      }
      if (st.state === 'weld') {
        var u = Math.min(1, st.t / 6.6);
        st.weldU = u;
        /* 실제 판넬 플랜지 좌표 — 조립된 부품의 실측 바운딩박스에서 뽑는다 */
        var fl = weldFlange(st);
        welders.forEach(function (r, i) {
          if (!r) return;
          var side = i ? 1 : -1;
          var pts = [[-1.25, 0], [-0.42, 0], [0.42, 0], [1.25, 0]];
          var q = Math.min(pts.length - 1, Math.floor(u * pts.length));
          var ext = Math.sin(Math.PI * clamp(u * 1.12, 0, 1));
          var home = [st.x + (i ? -1.6 : 1.6), 2.8, side * 2.6];
          var p2 = pts[q];
          r.cmd = {
            pt: [lerp(home[0], st.x + p2[0], ext), lerp(home[1], fl.y, ext), lerp(home[2], side * fl.z, ext)],
            pitch: lerp(2.6, 3.02, ext), weld: ext > 0.72 && u > 0.10 && u < 0.94, k: 1.25
          };
        });
        if (st.k === 1) {
          var sn = Math.round(clamp((u - 0.22) / 0.5, 0, 1) * 8);
          if (st.body) st.body.studs = sn;
        }
        if (st.k === 2) {
          var bd = clamp((u - 0.32) / 0.52, 0, 1);
          if (st.body) st.body.bead = bd;
        }
        (st.extraR || []).forEach(function (r) {
          if (!r) return;
          var side2 = st.k === 2 ? 1 : -1;
          var ext2 = Math.sin(Math.PI * clamp((u - 0.06) * 1.1, 0, 1));
          var byy2 = st.body ? st.body.y : BY;
          r.cmd = { pt: [st.x + side2 * 0.42, byy2 + 0.36, side2 * (fl.z - 0.06)], pitch: 3.0, weld: ext2 > 0.5, k: 1.0 };
        });
        if (st.t > 7.0) { st.state = 'open'; st.t = 0; }
        return;
      }
      if (st.state === 'open') {
        st.clamp = 1 - Math.min(1, st.t / 0.8);
        weldHome();
        if (st.t > 0.85) { st.state = 'ready'; st.t = 0; }
        return;
      }
      if (st.state === 'ready') {
        st.clamp = 0;
        weldHome();
        st.h.forEach(function (h) { stepHandler(st, h, dt, mode); });
        return;
      }
      weldHome();
    }

    /* ---------- RTU 캐리지 상태머신 ---------- */
    var SPEED = 4.4;
    function stationX(k) { return X + PITCH * (k + 0.5); }
    function stepCarriage(dt, mode) {
      var sp = spOf(mode);
      if (!sp) return;
      car.t += dt * sp;
      var tx;
      if (car.st === 'idle') {
        var task = null;
        if (stations[3] && stations[3].state === 'ready') task = { from: 3, to: 'out' };
        else {
          for (var k = 2; k >= 0; k--) {
            if (stations[k] && stations[k].state === 'ready' && stations[k + 1] && stations[k + 1].state === 'empty') {
              task = { from: k, to: k + 1 }; break;
            }
          }
        }
        if (task) { car.task = task; car.st = 'goto'; car.t = 0; }
        else { car.st = 'park'; car.t = 0; }
        return;
      }
      if (car.st === 'park') {
        var px = PNL.parkX;
        car.x += clamp(px - car.x, -SPEED * dt * sp, SPEED * dt * sp);
        if (Math.abs(car.x - px) < 0.25) car.st = 'idle';
        return;
      }
      if (car.st === 'goto') {
        tx = stationX(car.task.from);
        car.x += clamp(tx - car.x, -SPEED * dt * sp, SPEED * dt * sp);
        if (Math.abs(car.x - tx) < 0.08) { car.st = 'grip'; car.t = 0; }
        return;
      }
      if (car.st === 'grip') {
        car.claw = Math.min(1, car.t / 0.55);
        if (car.t > 0.7) {
          var st = stations[car.task.from];
          car.body = st.body; st.body = null; st.state = 'empty'; st.t = 0;
          st.clamp = 0; st.weldU = 0;
          st.h.forEach(function (h) { h.done = true; h.want = false; h.st = 'wait'; h.carry = ''; });
          car.st = 'lift'; car.t = 0;
        }
        return;
      }
      if (car.st === 'lift') {
        car.lift = Math.min(0.34, car.lift + dt * sp * 0.60);
        if (car.lift >= 0.34) { car.st = 'haul'; car.t = 0; }
        return;
      }
      if (car.st === 'haul') {
        tx = car.task.to === 'out' ? PNL.outX : stationX(car.task.to);
        car.x += clamp(tx - car.x, -SPEED * dt * sp, SPEED * dt * sp);
        if (Math.abs(car.x - tx) < 0.08) { car.st = 'lower'; car.t = 0; }
        return;
      }
      if (car.st === 'lower') {
        car.lift = Math.max(0, car.lift - dt * sp * 0.60);
        if (car.lift <= 0.001) { car.st = 'release'; car.t = 0; }
        return;
      }
      if (car.st === 'release') {
        car.claw = Math.max(0, 1 - car.t / 0.45);
        if (car.t > 0.6) {
          if (car.task.to === 'out') { outfeed(car.body); car.body = null; }
          else {
            var dst = stations[car.task.to];
            if (car.body) { car.body.x = dst.x; car.body.y = BY; car.body.z = 0; }
            dst.body = car.body; car.body = null;
            dst.state = 'place'; dst.t = 0; dst.clamp = 0; dst.weldU = 0;
            beginParts(dst);
          }
          car.st = 'idle'; car.t = 0;
        }
        return;
      }
    }
    var outBodies = [];
    function outfeed(b) {
      if (!b) return;
      b.x = PNL.outX; b.y = 0.78; b.z = 0; b.hidden = false;
      outBodies.unshift(b);
      for (var i = 0; i < outBodies.length; i++) {
        outBodies[i].x = PNL.outX + i * 3.3;
        outBodies[i].hidden = i > 2;
      }
      while (outBodies.length > 4) {
        var dead = outBodies.pop();
        var ii = bodies.indexOf(dead);
        if (ii >= 0) bodies.splice(ii, 1);
      }
    }

    /* ---------- 판넬 인스턴스 갱신 ---------- */
    function drawParts() {
      var counts = {};
      Object.keys(PNL_SPEC).forEach(function (k2) { counts[k2] = 0; });
      stations.forEach(function (st) {
        st.pals.forEach(function (p) {
          for (var i = 0; i < p.n; i++) {
            _pm.compose(_pv.set(p.x, p.y0 + i * p.step, p.z), _pq.setFromEuler(_pe.set(0, 0, 0)), _ps.set(1, 1, 1));
            parts[p.kind].setMatrixAt(counts[p.kind]++, _pm);
          }
        });
      });
      stations.forEach(function (st) {
        st.h.forEach(function (h) {
          if (!h.carry || !h.robot) return;
          var e = h.robot.mFlange.elements;
          var tl = TOOL_TIP.grip * h.robot.s + partTop(h.carry) + 0.004;
          _pm.compose(_pv.set(e[12] + e[4] * tl, e[13] + e[5] * tl, e[14] + e[6] * tl),
            _pq.setFromEuler(_pe.set(0, 0, 0)), _ps.set(1, 1, 1));
          parts[h.carry].setMatrixAt(counts[h.carry]++, _pm);
        });
      });
      if (car.body) {
        Object.keys(car.body.parts).forEach(function (kind) {
          var s = PNL_SPEC[kind], b = car.body;
          _pm.compose(_pv.set(b.x + s.x, b.y + s.y, b.z + s.z), _pq.setFromEuler(_pe.set(0, 0, 0)), _ps.set(1, 1, 1));
          parts[kind].setMatrixAt(counts[kind]++, _pm);
        });
      }
      bodies.forEach(function (b) {
        if (b.hidden) return;
        Object.keys(b.parts).forEach(function (kind) {
          if (!b.parts[kind]) return;
          var s = PNL_SPEC[kind];
          _pm.compose(_pv.set(b.x + s.x, b.y + s.y, b.z + s.z), _pq.setFromEuler(_pe.set(0, 0, 0)), _ps.set(1, 1, 1));
          parts[kind].setMatrixAt(counts[kind]++, _pm);
        });
      });
      Object.keys(parts).forEach(function (k2) {
        parts[k2].count = counts[k2];
        parts[k2].instanceMatrix.needsUpdate = true;
      });
      var sn = 0, bn = 0;
      function putStuds(b) {
        var n = b.studs || 0;
        for (var i = 0; i < n; i++) {
          _pm.compose(_pv.set(b.x - 1.35 + (i % 4) * 0.9, b.y + 0.46, b.z + (i < 4 ? -0.6 : 0.6)),
            _pq.setFromEuler(_pe.set(0, 0, 0)), _ps.set(1, 1, 1));
          if (sn < 64) studIM.setMatrixAt(sn++, _pm);
        }
      }
      function putBead(b) {
        var nb = Math.round((b.bead || 0) * 24);
        for (var j = 0; j < nb && bn < 128; j++) {
          _pm.compose(_pv.set(b.x - 1.95 + (j / 23) * 3.9, b.y + 0.34, b.z + 0.985),
            _pq.setFromEuler(_pe.set(0, 0, 0)), _ps.set(1, 1, 1));
          beadIM.setMatrixAt(bn++, _pm);
        }
        var nb2 = Math.round((b.bead || 0) * 10);
        for (var j2 = 0; j2 < nb2 && bn < 128; j2++) {
          _pm.compose(_pv.set(b.x + 0.99, b.y + 0.34, b.z - 0.9 + j2 * 0.2),
            _pq.setFromEuler(_pe.set(0, 0, Math.PI / 2)), _ps.set(1, 1, 1));
          beadIM.setMatrixAt(bn++, _pm);
        }
      }
      if (car.body) { putStuds(car.body); putBead(car.body); }
      bodies.forEach(function (b) { if (!b.hidden) { putStuds(b); putBead(b); } });
      studIM.count = sn; studIM.instanceMatrix.needsUpdate = true;
      beadIM.count = bn; beadIM.instanceMatrix.needsUpdate = true;
    }

    function update(t, dt, mode) {
      frame++;
      stations.forEach(function (st) { stepStation(st, dt, mode); });
      stepCarriage(dt, mode);
      carG.position.set(car.x, 0, 0);
      claws.forEach(function (c, i) {
        c.rotation.z = (i % 2 ? -1 : 1) * (1 - car.claw) * 0.22;
        c.position.y = 0.28 + car.lift;
      });
      if (car.body) { car.body.x = car.x; car.body.y = BY + car.lift; car.body.z = 0; }
      stations.forEach(function (st) {
        st.cl.forEach(function (idx) { S.bank.set(idx, -1.02 * (1 - st.clamp)); });
      });
      if (S.bank.commit) S.bank.commit();
      drawParts();
    }

    function audit() {
      var bad = [];
      stations.forEach(function (st) {
        st.h.concat(st.welderR).concat(st.extraR || []).forEach(function (r) {
          if (!r || !r.mFlange) return;
          var e = r.mFlange.elements, tl = r.tipLen || 0.4;
          var tx2 = e[12] + e[4] * tl, tz2 = e[14] + e[6] * tl;
          if (Math.abs(tz2) > 7.25 || tx2 < st.x - 9.5 || tx2 > st.x + 9.5) bad.push('pnlTip ' + r.tag);
        });
      });
      return bad.length;
    }

    return {
      stations: stations, bodies: bodies, carriage: car, cells: cells,
      update: update, audit: audit,
      /* 시험용 빠른 감기 — 상태기계·캐리지 시간을 앞으로 돌린다 */
      advance: function (sec) {
        var n = Math.max(1, Math.round(sec / 0.05));
        for (var i = 0; i < n; i++) update(0, 0.05, 'auto');
      },
      state: function () {
        return {
          stations: stations.map(function (st) {
            return {
              k: st.k, state: st.state, clamp: Math.round(st.clamp * 100) / 100,
              weld: Math.round(st.weldU * 100) / 100, body: !!st.body,
              held: st.h.map(function (h) { return h.carry || ''; }),
              stacks: st.pals.map(function (p) { return p.kind + ':' + p.n; })
            };
          }),
          carriage: { st: car.st, x: Math.round(car.x * 10) / 10, lift: Math.round(car.lift * 100) / 100, body: !!car.body },
          bodies: bodies.filter(function (b) { return !b.hidden; }).map(function (b) {
            return { x: Math.round(b.x), parts: Object.keys(b.parts) };
          }),
          out: outBodies.length
        };
      }
    };
  }

  /* =====================================================================
     차체 공장 한 장면 — 5개 라인 스파인 + 분기 서브라인 + 물류 · 감사
     ===================================================================== */
  function bodyChapter(scene, mats, dyn, cfg) {
    var built = clamp(cfg.built || 1, 1, 5);
    var X0 = PNL.x0 - 2, X1 = 148;
    var S = {
      scene: scene, mats: mats, specs: [], cells: [], dyn: dyn, fenceRuns: [],
      metal: new MB('metal'), plastic: new MB('plastic'), markY: new MB('markY'),
      markK: new MB('markK'), markR: new MB('markR'), matte: new MB('matte'),
      markW: new MB('markW'), bank: mkClampBank(900), risers: mkRisers(mats, 360)
    };
    scene.add(biwGround(S, X0, X1));
    scene.add(biwWalls(S, X0, X1));
    scene.add(S.bank.mesh);
    scene.add(S.risers.mesh);
    scene.add(biwTruss(S, X0, X1));

    var kit = bodyKit();
    var cars = [], cells = [], lineInfo = [], marryM = null;
    var fences = [], people = [], hangers = [], carriers = [], partMoves = [], hangCars = [];

    /* ---------- 본라인 스파인 ---------- */
    for (var li = 0; li < 5; li++) {
      var def = BIW_DEF[li];
      var on = li < built;
      var lx0 = biwX0(li), lx1 = lx0 + BIW_LEN;
      var info = { def: def, x0: lx0, x1: lx1, on: on, stations: [] };
      lineInfo.push(info);
      if (!on) {
        var pad = new MB('matte'), yl2 = new MB('markY');
        pad.box(BIW_LEN - 3, 0.07, 13.0, '#a5adb8', (lx0 + lx1) / 2, 0.04, 0);
        for (var xx = lx0 + 2; xx < lx1 - 2; xx += 1.4) {
          yl2.box(0.7, 0.02, 0.18, '#e8b420', xx, 0.09, 6.2);
          yl2.box(0.7, 0.02, 0.18, '#e8b420', xx, 0.09, -6.2);
        }
        addMesh(scene, pad, mats); addMesh(scene, yl2, mats);
        mkBanner(mats, scene, (lx0 + lx1) / 2, def.name, 'LINE NOT INSTALLED', '#64748b');
        continue;
      }
      var zone = new MB('matte');
      zone.add(new T.PlaneGeometry(BIW_LEN - 2.0, 13.6), '#3a5644', M((lx0 + lx1) / 2, 0.016, 0, -Math.PI / 2, 0, 0));
      addMesh(scene, zone, mats);
      fences.push({ x0: lx0 + 0.6, x1: lx1 - 0.6, z: -BZ.fence, gaps: def.id === 'bb' ? [[lx0 + 24, lx0 + 29.5]] : [] });
      fences.push({ x0: lx0 + 0.6, x1: lx1 - 0.6, z: BZ.fence, gaps: [[lx0 + 3, lx0 + 5.2], [lx1 - 6.4, lx1 - 4.2]] });

      /* 8 스테이션 */
      var pitch = BIW_LEN / BIW_N;
      var isMovingSpine = def.id === 'moving';
      if (isMovingSpine) {
        /* 본라인 통과 구간 — 무빙 파트는 옆 베이에서 만들어 이 장착 구역으로 들어온다 */
        scene.add(mkConveyor(mats, lx0 + 1, lx1 - 1));
        var bnMain = mkBanner(mats, scene, (lx0 + lx1) / 2, 'MAIN LINE', 'RESPOT · DOOR MOUNTING', def.color, 6.4, 0.7);
        bnMain.position.y = 8.9;
      }
      for (var k = 0; k < BIW_N && !isMovingSpine; k++) {
        var sx = lx0 + pitch * (k + 0.5);
        info.stations.push(sx);
        var isMerge = def.id === 'floor' && MARRY.stations.indexOf(k) >= 0;
        var robots = [];
        if (!isMerge) {
          var three = (def.id === 'floor' || def.id === 'side' || def.id === 'bb');
          robots = three ? [
            { lz: -2.75, lx: -1.75 }, { lz: -2.75, lx: 0 }, { lz: -2.75, lx: 1.75, scale: 1.32 },
            { lz: 2.75, lx: -1.75 }, { lz: 2.75, lx: 0 }, { lz: 2.75, lx: 1.75, scale: 1.32 }
          ] : [
            { lz: -2.75, lx: -1.05 }, { lz: -2.75, lx: 1.05 },
            { lz: 2.75, lx: -1.05 }, { lz: 2.75, lx: 1.05 }
          ];
          if (def.id === 'bb') robots.push({ lz: -2.75, lx: 0, scale: 1.34, tool: 'co2' });
          /* 스터드 · 실러 전용 로봇 — 같은 가대 위에서 툴만 다르다 */
          if (def.id === 'floor' && (k === 1 || k === 5)) {
            robots[1].tool = 'stud'; robots[1].scale = 1.28;
            mkStudFeeder(S, sx + 3.3, -4.9, 0);
          }
          if (def.id === 'bb' && k === 3) { robots[1].tool = 'stud'; robots[1].scale = 1.26; mkStudFeeder(S, sx + 3.3, -4.9, 0); }
          if (def.id === 'bb' && k === 5) { robots[2].tool = 'sealer'; robots[2].scale = 1.26; mkSealerPump(S, sx + 3.3, -4.9, Math.PI); }
          if (def.id === 'side' && k === 2) { robots[1].tool = 'sealer'; robots[1].scale = 1.24; }
          if (def.id === 'bb' && (k === 1 || k === 2)) {
            robots = [
              { lz: -3.05, lx: -1.05, scale: 1.30, pts: [[-1.55, 1.05, -1.30], [-0.55, 0.86, -1.32], [0.45, 1.05, -1.30]] },
              { lz: -3.05, lx: 1.05, scale: 1.30, pts: [[0.55, 0.86, -1.32], [1.55, 1.05, -1.30], [2.05, 0.90, -1.28]] },
              { lz: 3.05, lx: -1.05, scale: 1.30, pts: [[-1.55, 1.05, 1.30], [-0.55, 0.86, 1.32], [0.45, 1.05, 1.30]] },
              { lz: 3.05, lx: 1.05, scale: 1.30, pts: [[0.55, 0.86, 1.32], [1.55, 1.05, 1.30], [2.05, 0.90, 1.28]] }
            ];
          }
          if (def.id === 'mv' || def.id === 'moving') robots.push({ lz: 2.75, lx: 0, scale: 1.34, tool: 'hanger', kind: 'handler' });
        }
        var cel = biwCell(S, {
          id: def.id + 'S' + k, x: sx, z: 0, ry: 0, len: 4.6, w: 1.9, jy: 1.02, riser: 0.72,
          spine: true, clamps: 6, posts: 10, gates: (def.id === 'bb' && (k === 1 || k === 2)) ? 1 : 0,
          group: def.id, line: def.id, robots: robots,
          cellRect: { x0: lx0 + 0.3, x1: lx1 - 0.3, z0: -5.4, z1: 5.4 }
        });
        S.cells.push(cel);
      }
      /* 알람 셀 */
      info.cellInfo = [
        { id: def.id + '-s2', x: lx0 + pitch * 2.5, z: 5.2, name: def.name + ' ST-03', rooms: ['robot', 'welding'], ry: Math.PI },
        { id: def.id + '-s6', x: lx0 + pitch * 6.5, z: 5.2, name: def.name + ' ST-07', rooms: ['robot', 'maintenance'], ry: Math.PI }
      ];
      /* 갠트리 · 제어반 · 배너 */
      /* 오버헤드 지브/갠트리 — 흰 철골 + 서스펜디드 스폿 건 (사진 속 R1.Robot 식) */
      var gm = new MB('metal'), gy = new MB('markY'), gd = new MB('markK');
      var spans = def.id === 'floor' ? [[lx0 + 1.2, MARRY.x0 - 1.2], [MARRY.x1 + 1.2, lx1 - 1.2]] : [[lx0 + 1.2, lx1 - 1.2]];
      spans.forEach(function (sp) {
        var mid = (sp[0] + sp[1]) / 2, len = sp[1] - sp[0];
        if (len < 1) return;
        gm.box(len, 0.20, 0.26, '#e7e2d4', mid, 5.25, -1.9);
        gm.box(len, 0.20, 0.26, '#e7e2d4', mid, 5.25, 1.9);
        gy.box(len, 0.05, 0.28, '#e8b420', mid, 5.13, -1.9);
        gy.box(len, 0.05, 0.28, '#e8b420', mid, 5.13, 1.9);
        gm.box(len, 0.14, 0.14, '#e7e2d4', mid, 5.62, 0);
      });
      for (var gx = lx0 + 2.5; gx < lx1 - 2; gx += 8) {
        if (def.id === 'floor' && gx > MARRY.x0 - 1.2 && gx < MARRY.x1 + 1.2) continue;
        gm.box(0.20, 5.25, 0.20, '#e7e2d4', gx, 2.62, -1.9);
        gm.box(0.20, 5.25, 0.20, '#e7e2d4', gx, 2.62, 1.9);
        gm.box(0.20, 0.20, 4.0, '#e7e2d4', gx, 5.25, 0);
        gy.box(0.22, 0.16, 0.22, '#e8b420', gx, 0.10, -1.9);
        gy.box(0.22, 0.16, 0.22, '#e8b420', gx, 0.10, 1.9);
        /* L자 지브 암 + 서스펜디드 스폿 건 · 실러 건 */
        [-1, 1].forEach(function (sd) {
          var az2 = gx + 1.6;
          gm.box(0.16, 0.16, 3.0, '#e7e2d4', az2, 4.55, sd * 1.0);
          gm.box(0.14, 1.5, 0.14, '#cfd6df', az2, 3.85, sd * 2.3);
          gd.box(0.20, 0.16, 0.20, '#2b313a', az2, 3.10, sd * 2.3);
          gd.box(0.075, 0.30, 0.085, '#c07a36', az2, 2.92, sd * 2.3);
          gd.box(0.09, 0.08, 0.24, '#c07a36', az2, 2.78, sd * 2.38);
          gd.cyl(0.018, 0.018, 1.5, 6, '#15181d', az2 + 0.10, 3.85, sd * 2.30, 0.20, 0, 0);
          gd.cyl(0.014, 0.014, 1.4, 6, '#2f6fb5', az2 + 0.14, 3.90, sd * 2.30, 0.20, 0, 0);
        });
        if (gx === lx0 + 2.5 || gx === lx0 + 10.5) {
          mkLabel(scene, 'R1. ROBOT', def.name + ' CELL', gx + 0.12, 4.0, 1.99, 0, 0.9, 0.34, '#f2f5f9', '#1d222a');
        }
      }
      addMesh(scene, gm, mats); addMesh(scene, gy, mats); addMesh(scene, gd, mats);
      mkControl(mats, scene, dyn, lx0 + 3.4, 8.6, Math.PI);
      mkControl(mats, scene, dyn, lx1 - 3.4, 8.6, Math.PI);
      mkOpsArea(mats, scene, lx1 - 12, 18.4);
      mkBanner(mats, scene, (lx0 + lx1) / 2, def.name, def.sub, def.color);

      info.cellInfo.forEach(function (ci2) { cells.push(ci2); });
      /* 차체 — 라인 위를 흐른다 */
      for (var s = 0; s < BIW_N; s++) {
        var cx = lx0 + pitch * (s + 0.5);
        var st = Math.min(4, Math.floor(s * 5 / BIW_N));
        var bm = new T.MeshStandardMaterial({ color: '#c3cad4', roughness: 0.32, metalness: 0.72, envMap: mats.metal.envMap, envMapIntensity: 0.95 });
        var pm = new T.Mesh(kit.stages[st].p, bm);
        var tm = new T.Mesh(kit.stages[st].t, mats.metal);
        var cg = new T.Group();
        cg.add(pm); if (kit.stages[st].t) cg.add(tm);
        var skid = mkSkid(mats);
        cg.position.set(cx, 0.78, 0);
        skid.position.set(cx, 0.62, 0);
        scene.add(cg); scene.add(skid);
        cars.push({ g: cg, pm: pm, tm: tm, skid: skid, x: cx, homeX: cx, sIdx: s, line: li, stage: st, drawn: -1, mat: bm, lineId: def.id, flash: 0 });
      }
    }

    /* ---------- 서브라인 베이 공통 ---------- */
    function bay(o) {
      biwBayFloor(S, o.x0, o.x1, o.z0, o.z1, o.color);
      var outZ = o.z1;                 /* 바깥 펜스 */
      fences.push({ x0: o.x0, x1: o.x1, z: outZ, gaps: o.gaps || [] });
      fences.push({ x: o.x0, z0: o.z0, z1: o.z1, gaps: [] });
      fences.push({ x: o.x1, z0: o.z0, z1: o.z1, gaps: [] });
      if (o.name) mkBanner(mats, scene, (o.x0 + o.x1) / 2, o.name, o.sub || '', o.color || '#2f6fb5', o.z0 + Math.sign(outZ - o.z0) * 1.1, 0.72);
    }

    /* ---------- FLOOR: 프레임 · 판넬 서브라인 (본라인과 수직 분기) ---------- */
    if (built >= 1) {
      bay({ x0: -164, x1: -129.5, z0: -8.0, z1: -17.6, color: '#c3ceda',
        gaps: [[-22, -22], [-163, -158]], name: 'REAR FLOOR SUB-LINES', sub: 'FRAME · PANEL', color: '#e8b420' });
      /* 프레임 — 지그·포지셔너·스팟 2대 */
      [-153, -146.5, -140].forEach(function (fx, fi) {
        S.cells.push(biwCell(S, {
          id: 'FR' + fi, x: fx, z: -10.3, ry: 0, len: 3.4, w: 2.2, part: 'frame',
          pos: 'trunnion', clamps: 4, jy: 1.05, riser: 0.52, posts: 6, fy: 0.017 + fi * 0.001,
          group: 'floor', line: 'floor',
          robots: fi === 0
            ? [{ lz: -2.2, lx: -0.6 }, { lz: -2.2, lx: 0.7, scale: 1.3 }, { lz: -2.2, lx: -2.7, scale: 1.42, kind: 'handler', tool: 'hanger' }]
            : [{ lz: -2.2, lx: -0.6 }, { lz: -2.2, lx: 0.7, scale: 1.3 }],
          feed: fi === 0 ? { lx: -3.6, lz: -2.2 } : null,
          cellRect: { x0: -164, x1: -129.5, z0: -12.4, z1: -8.0 }
        }));
      });
      /* 판넬 — 지그·포지셔너·스팟 2대 */
      [-147, -140.5, -134].forEach(function (px, pi) {
        S.cells.push(biwCell(S, {
          id: 'PN' + pi, x: px, z: -15.2, ry: 0, len: 3.2, w: 2.1, part: 'panel',
          pos: 'trunnion', clamps: 4, jy: 1.05, riser: 0.52, posts: 6, fy: 0.02 + pi * 0.001,
          group: 'floor', line: 'floor',
          robots: pi === 0
            ? [{ lz: -2.1, lx: -0.6 }, { lz: -2.1, lx: 0.7, scale: 1.3 }, { lz: -2.1, lx: -2.7, scale: 1.42, kind: 'handler', tool: 'hanger' }]
            : [{ lz: -2.1, lx: -0.6 }, { lz: -2.1, lx: 0.7, scale: 1.3 }],
          feed: pi === 0 ? { lx: -3.5, lz: -2.1 } : null,
          cellRect: { x0: -164, x1: -129.5, z0: -17.4, z1: -13.2 }
        }));
      });
    }

    /* ---------- SIDE: LH/RH 서브라인 (본라인 양옆 대칭) → 메인벅 합류 ---------- */
    if (built >= 2) {
      bay({ x0: -66, x1: -30, z0: -8.0, z1: -17.6, color: '#c2cddb', gaps: [[-64, -59]],
        name: 'SIDE RH SUB-LINE', sub: 'INNER → OUTER', color: '#2f6fb5' });
      bay({ x0: -66, x1: -30, z0: 8.0, z1: 15.6, color: '#c2cddb', gaps: [[-64, -59]],
        name: 'SIDE LH SUB-LINE', sub: 'INNER → OUTER', color: '#2f6fb5' });
      [-58, -50, -42].forEach(function (sx2, si) {
        S.cells.push(biwCell(S, {
          id: 'RH' + si, x: sx2, z: -10.6, ry: 0, len: 4.6, w: 1.3, part: 'side',
          pos: 'trunnion', clamps: 4, jy: 1.20, riser: 0.56, posts: 6, fy: 0.017 + si * 0.001,
          group: 'side', line: 'side',
          robots: si === 0
            ? [{ lz: -2.4, lx: -1.1 }, { lz: -2.4, lx: 1.1, scale: 1.3 }, { lz: -2.4, lx: -2.9, scale: 1.42, kind: 'handler', tool: 'hanger' }]
            : [{ lz: -2.4, lx: -1.1 }, { lz: -2.4, lx: 1.1, scale: 1.3 }],
          feed: si === 0 ? { lx: -3.8, lz: -2.4 } : null,
          cellRect: { x0: -66, x1: -30, z0: -14.4, z1: -8.0 }
        }));
        S.cells.push(biwCell(S, {
          id: 'LH' + si, x: sx2, z: 10.6, ry: 0, len: 4.6, w: 1.3, part: 'side',
          pos: 'trunnion', clamps: 4, jy: 1.20, riser: 0.56, posts: 6, fy: 0.02 + si * 0.001,
          group: 'side', line: 'side',
          robots: si === 0
            ? [{ lz: 2.4, lx: -1.1 }, { lz: 2.4, lx: 1.1, scale: 1.3 }, { lz: 2.4, lx: -2.9, scale: 1.42, kind: 'handler', tool: 'hanger' }]
            : [{ lz: 2.4, lx: -1.1 }, { lz: 2.4, lx: 1.1, scale: 1.3 }],
          feed: si === 0 ? { lx: -3.8, lz: 2.4 } : null,
          cellRect: { x0: -66, x1: -30, z0: 8.0, z1: 14.4 }
        }));
      });
      /* 완성된 사이드 → 2층 행거로 메인벅 합류 */
      [-1, 1].forEach(function (sd) {
        hangers.push(biwHangerRail(S, { x0: -40, x1: -12, z: sd * 0.95, y: 3.35, n: 3, side: sd }));
      });
    }

    /* ---------- BB: 대쉬(북측) · 루프(남측) 가지 서브셀 ---------- */
    if (built >= 3) {
      bay({ x0: -9, x1: 4, z0: -8.0, z1: -15.0, color: '#c9d3de', gaps: [[-8, -4]],
        name: 'DASH SUB-CELL', sub: 'DASH PANEL · TABLE', color: '#1f9d55' });
      S.cells.push(biwCell(S, {
        id: 'DASH', x: -2.5, z: -11.2, ry: 0, len: 1.8, w: 1.5, part: 'dash',
        pos: 'table', clamps: 2, jy: 0.92, riser: 0.46, posts: 4, group: 'bb', line: 'bb',
        robots: [{ lz: -2.2, lx: -0.4 }, { lz: -2.2, lx: 0.5, scale: 1.28 }],
        cellRect: { x0: -9, x1: 4, z0: -15.0, z1: -8.0 }
      }));
      bay({ x0: 6, x1: 22, z0: 8.0, z1: 15.6, color: '#c9d3de', gaps: [[7, 11]],
        name: 'ROOF BRANCH', sub: 'ROOF PANEL', color: '#1f9d55' });
      /* 루프 패널 적재대 */
      var rs = new MB('metal'), rp = new MB('panel');
      rs.box(2.2, 0.10, 2.2, '#3f4a58', 13.5, 0.05, 11.4);
      [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].forEach(function (q) {
        rs.box(0.10, 0.55, 0.10, '#5d6673', 13.5 + q[0], 0.28, 11.4 + q[1]);
      });
      addMesh(scene, rs, mats);
      var rg = biwPartGeo('roof');
      for (var rk = 0; rk < 4; rk++) {
        var rm = new T.Mesh(rg.geo, mats.panel);
        rm.position.set(13.5, 0.62 + rk * 0.13, 11.4);
        scene.add(rm);
      }
      /* 루프 이송 레일 (남측 베이 → 본라인) */
      var rl = new MB('metal');
      rl.box(0.14, 0.14, 10.2, '#5d6673', 13.5, 3.30, 7.0);
      for (var rz = 2.4; rz < 12.4; rz += 3.4) {
        rl.box(0.16, 3.30, 0.16, '#5d6673', 13.5, 1.65, rz);
        rl.box(0.34, 0.08, 0.34, '#3f4a58', 13.5, 0.04, rz);
      }
      addMesh(scene, rl, mats);
      S.specs.push({ x: 10.6, z: 9.4, ry: Math.PI, scale: 1.5, kind: 'handler', tool: 'hanger', group: 'bb', line: 'bb', tag: 'roofA', cell: { x0: 6, x1: 22, z0: 6, z1: 15.6 } });
      S.specs.push({ x: 16.4, z: 9.4, ry: Math.PI, scale: 1.5, kind: 'handler', tool: 'hanger', group: 'bb', line: 'bb', tag: 'roofB', cell: { x0: 6, x1: 22, z0: 6, z1: 15.6 } });
    }

    /* ---------- 바닥 리니어 주행축(RTU) — 다점 용접 대차 로봇 ----------
       레일 위 대차에 로봇이 올라타 좌우로 왕복하며 타점을 따라간다.
       (본라인 고정 로봇 줄 뒤쪽에 나란히 깔아 서로 부딪치지 않는다) */
    var rtuDefs = [];
    function addRtu(o) {
      var cars = [];
      (o.robots || []).forEach(function (rc) {
        var spec = {
          x: lerp(o.x0, o.x1, rc.u == null ? 0.5 : rc.u), z: o.z, y: o.top,
          ry: rc.ry || 0, scale: rc.scale || 1.5, kind: 'weld', tool: rc.tool || 'spot',
          group: o.group, line: o.line, tag: rc.tag, moving: true, rate: rc.rate || 0.115,
          points: rc.points, weld: rc.weld, cell: o.cell
        };
        S.specs.push(spec);
        cars.push({ spec: spec, u: rc.u || 0, ph: rc.ph || 0, label: rc.label });
      });
      rtuDefs.push({ x0: o.x0, x1: o.x1, z: o.z, gauge: o.gauge || 1.25, top: o.top, cars: cars });
    }
    if (built >= 1) {
      addRtu({
        x0: -121, x1: -98, z: -3.95, top: 0.86, group: 'floor', line: 'floor',
        cell: { x0: -129, x1: -96, z0: -6.4, z1: 0.2 },
        robots: [{
          u: 0.35, ph: 0.7, scale: 1.62, ry: 0, label: 'R1-CR',
          points: [[-116, 1.05, -1.6], [-110, 0.95, -1.2], [-104, 1.05, -1.7]], weld: [1, 1, 1]
        }]
      });
    }
    if (built >= 3) {
      addRtu({
        x0: -26, x1: 30, z: -3.95, top: 0.86, group: 'bb', line: 'bb',
        cell: { x0: -30.5, x1: 33.5, z0: -6.4, z1: 0.2 },
        robots: [
          { u: 0.25, ph: 0.2, scale: 1.62, ry: 0, label: 'R2-RH', points: [[-14, 1.05, -1.7], [-8, 0.95, -1.3], [-2, 1.05, -1.7]], weld: [1, 1, 1] },
          { u: 0.68, ph: 2.9, scale: 1.62, ry: 0, label: 'R2-LH', points: [[12, 1.05, -1.6], [18, 0.95, -1.2], [24, 1.05, -1.7]], weld: [1, 1, 1] }
        ]
      });
    }

    /* ---------- MOVING: 도어·후드·테일게이트 전용 서브라인 (본라인 옆 별도 베이) ---------- */
    var movingBay = null;
    if (built >= 4) {
      movingBay = biwMovingBay(S, { x0: 28, x1: 97, z0: 8.0, z1: 15.6 });
    }

    /* ---------- COMPLETE: 수정·재검사 베이 ---------- */
    if (built >= 5) {
      bay({ x0: 100, x1: 126, z0: -8.0, z1: -15.0, color: '#c9d3de', gaps: [[101, 105]],
        name: 'REPAIR BAY', sub: 'BODY COMPLETE', color: '#8b5cf6' });
      S.cells.push(biwCell(S, {
        id: 'REP', x: 110, z: -11.2, ry: 0, len: 4.4, w: 2.0, jy: 1.02, riser: 0.52, posts: 6,
        clamps: 4, group: 'complete', line: 'complete',
        robots: [{ lz: -2.4, lx: -0.9 }, { lz: -2.4, lx: 0.9 }],
        cellRect: { x0: 100, x1: 126, z0: -15.0, z1: -8.0 }
      }));
    }

    /* ---------- 리어플로워 메리지 존 (프레임+판넬 → 2층 덱 → 본라인) ---------- */
    var marry = mkMarryStruct(mats, scene);
    mkControl(mats, scene, dyn, MARRY.x + 7.4, -1.6, Math.PI);
    /* 2층 덱 위 핸들링 로봇 2대 — 프레임 · 판넬 */
    S.specs.push({ x: MARRY.x - 1.9, y: MARRY.deckY, z: MARRY.robotZ, ry: 0, scale: 1.85,
      kind: 'handler', tool: 'hanger', group: 'marry', line: 'floor', tag: 'marryA',
      cell: { x0: MARRY.x0 - 1, x1: MARRY.x1 + 1, z0: -7.7, z1: -1.0 } });
    S.specs.push({ x: MARRY.x + 1.9, y: MARRY.deckY, z: MARRY.robotZ, ry: 0, scale: 1.85,
      kind: 'handler', tool: 'hanger', group: 'marry', line: 'floor', tag: 'marryB',
      cell: { x0: MARRY.x0 - 1, x1: MARRY.x1 + 1, z0: -7.7, z1: -1.0 } });
    /* 1층 가대 위 스팟 로봇 4대 — 지그를 둘러싸고 동시 용접 */
    [-2.1, -0.7, 0.7, 2.1].forEach(function (mds) {
      S.specs.push({ x: MARRY.x + mds, y: 0.95, z: MARRY.spotZ, ry: Math.PI, scale: 1.05,
        kind: 'handler', tool: 'spot', group: 'marry', line: 'floor',
        tag: 'marryS' + mds, cell: { x0: MARRY.x0 - 1, x1: MARRY.x1 + 1, z0: -7.7, z1: -1.0 } });
    });

    /* ---------- 리프터 · 2층 이송 브리지 (서브라인 → 덱 매거진) ---------- */
    var bridges = [];
    if (built >= 1) {
      biwLift(S, MARRY.x - 2.6, -10.3, 0.95, 2.30);
      biwLift(S, MARRY.x + 2.6, -15.2, 0.95, 2.30);
      biwBridge(S, { x: MARRY.x - 2.6, z0: -10.3, z1: MARRY.magZ, y: 2.32, w: 1.7 });
      biwBridge(S, { x: MARRY.x + 2.6, z0: -15.2, z1: MARRY.magZ, y: 2.32, w: 1.7 });
      /* 프레임/판넬 이송 캐리어 */
      var fg = biwPartGeo('frame'), pg = biwPartGeo('panel');
      [[MARRY.x - 2.6, -10.3, 'frame', fg], [MARRY.x + 2.6, -15.2, 'panel', pg]].forEach(function (cd, ci2) {
        var mesh = new T.Mesh(cd[3].geo, ci2 ? mats.panel : mats.metal);
        mesh.visible = false;
        scene.add(mesh);
        carriers.push({ mesh: mesh, x: cd[0], z0: cd[1], z1: MARRY.magZ, kind: cd[2], done: false });
      });
    }

    /* ---------- 사이드 행거 차 — LH/RH 판넬을 메인벅으로 ---------- */
    var sideGeo2 = biwSideGeo();
    hangers.forEach(function (hr) {
      for (var hk = 0; hk < hr.n; hk++) {
        var hg = new T.Group();
        var pmesh = new T.Mesh(sideGeo2.p, mats.panel);
        pmesh.position.y = -0.95;
        hg.add(pmesh);
        var hook = new MB('metal');
        hook.box(0.06, 0.70, 0.06, '#8d97a3', 0, -0.34, 0);
        hook.box(0.60, 0.09, 0.09, '#5d6673', 0, 0.0, 0);
        hook.box(0.12, 0.18, 0.12, '#4a525e', 0, -0.62, 0);
        addMesh(hg, hook, mats);
        scene.add(hg);
        hangCars.push({ g: hg, rail: hr, k: hk });
      }
    });

    /* ---------- 대쉬 셔틀 · 루프 이송 캐리어 ---------- */
    if (built >= 3) {
      var dg = biwPartGeo('dash'), rg2 = biwPartGeo('roof');
      var dm = new T.Mesh(dg.geo, mats.panel);
      dm.visible = false; scene.add(dm);
      partMoves.push({ mesh: dm, a: 0.58, b: 0.74, from: [13.5, 2.55, 10.2], to: [13.5, 1.35, 0.9] });
      var rm2 = new T.Mesh(rg2.geo, mats.panel);
      rm2.visible = false; scene.add(rm2);
      partMoves.push({ mesh: rm2, a: 0.66, b: 0.80, from: [-2.5, 2.15, -9.6], to: [-2.5, 1.05, -1.4] });
    }

    /* ---------- 로봇 함대 ---------- */
    var fleet = makeFleet(mats, S.specs, dyn.look);
    dyn.fleets.push(fleet);
    scene.add(fleet.group);
    dyn.fleet = fleet;
    var byTag = {};
    for (var fri = 0; fri < fleet.robots.length; fri++) {
      var rr = fleet.robots[fri];
      if (rr.tag) byTag[rr.tag] = rr;
    }
    S.cells.forEach(function (cl2) {
      cl2.robs.forEach(function (rb2) {
        var fr2 = byTag[rb2.tag];
        if (fr2) { fr2.cmd = rb2.cmd; rb2.robotRef = fr2; }
      });
    });

    /* ---------- RTU · 이송 대차 연결 ---------- */
    var rtus = [];
    var allRtu = rtuDefs.slice();
    if (movingBay) allRtu = allRtu.concat(movingBay.rtu.map(function (d) { return d.o; }));
    allRtu.forEach(function (def) {
      var r = mkRtu(S, def);
      def.cars.forEach(function (c) {
        if (c.spec && byTag[c.spec.tag]) c.rob = byTag[c.spec.tag];
      });
      rtus.push(r);
    });

    /* 메리지 로봇 연결 */
    var mHang = [], mSpot = [];
    for (var mri = 0; mri < fleet.robots.length; mri++) {
      var mr = fleet.robots[mri];
      if (mr.group !== 'marry') continue;
      if (mr.tool === 'hanger') mHang.push(mr); else mSpot.push(mr);
    }
    mHang.sort(function (p, q) { return p.x - q.x; });
    mSpot.sort(function (p, q) { return p.x - q.x; });
    marryM = makeMarry2(dyn, {
      frameRobot: mHang[0], panelRobot: mHang[1], welds: mSpot.slice(0, 4),
      weldPts: marry.welds,
      asmG: marry.asmG, jigFrame: marry.jigFrame, jigPanel: marry.jigPanel,
      carA: marry.carA, carB: marry.carB, clamps: marry.clamps, stacks: marry.stacks,
      onMarried: function () {
        for (var mc = 0; mc < cars.length; mc++) {
          var car = cars[mc];
          if (car.line === 0 && Math.abs(car.x - MARRY.x) < 6) {
            car.stage = Math.max(car.stage, 1);
            car.flash = 1;
            break;
          }
        }
      }
    });

    /* ---------- PNL ASSY — 판넬 조립·RTU 이송 (물리 연속 공정) ---------- */
    var pnl = pnlAssy(S, dyn, cfg);
    pnl.cells.forEach(function (c) { cells.push(c); });

    /* ---------- 펜스 · 사람 ---------- */
    fences = fences.concat(S.fenceRuns || []);
    scene.add(biwFence(S, fences));
    /* ---------- 펜스 밖 설비 줄 — 제어반 · 안돈 · 냉각기/용접제어기 · 부품 박스 ---------- */
    mkControlRow(S, { x0: -168, x1: -150, z: -18.15, label: 'FLOOR CELL' });
    mkControlRow(S, { x0: -20, x1: -2, z: -18.15, label: 'SIDE · MAIN BUCK' });
    mkControlRow(S, { x0: 46, x1: 62, z: -18.15, label: 'RESPOT CELL' });
    mkControlRow(S, { x0: -168, x1: -152, z: 16.15, ry: Math.PI, label: 'SUB-LINE CONTROL' });
    mkControlRow(S, { x0: -60, x1: -44, z: 16.15, ry: Math.PI, label: 'SIDE LH' });
    mkCoolerRack(S, -158.0, 16.2, Math.PI);
    mkCoolerRack(S, -68.0, -19.9, 0);
    mkCoolerRack(S, 8.0, 16.2, Math.PI);
    mkPartsBins(S, { x: -120.0, z: -11.5, n: 6 });
    mkPartsBins(S, { x: -96.0, z: -13.8, n: 6 });
    mkPartsBins(S, { x: -18.0, z: 12.6, n: 6 });
    mkPartsBins(S, { x: 0.0, z: 12.0, n: 6 });
    /* 셀 옆 지그·치공구 대차 */
    mkRacks(mats, scene, X0 + 8, X0 + 52, BZ.rack);
    mkRacks(mats, scene, X0 + 60, X0 + 104, BZ.rack);
    mkRacks(mats, scene, X0 + 112, X0 + 160, BZ.rack);
    mkRacks(mats, scene, X0 + 170, X0 + 260, BZ.rack);
    mkRacks(mats, scene, 20, 74, 25.6);

    for (li = 0; li < built; li++) {
      var lx0b = biwX0(li);
      var zW = (li === 1 || li === 2 || li === 3) ? 18.0 : 9.9;
      for (var pi = 0; pi < 5; pi++) {
        people.push({ role: pi === 4 ? 'lead' : 'op', x: lx0b + 8 + pi * 11, z: zW + (pi % 2) * 0.9,
          path: [[lx0b + 8 + pi * 11, zW + (pi % 2) * 0.9], [lx0b + 14 + pi * 11, zW + (pi % 2) * 0.9]], speed: 0.32 });
      }
      people.push({ role: 'eng', x: lx0b + 30, z: 6.3, path: [[lx0b + 4, 6.3], [lx0b + 58, 6.3]], speed: 0.55, state: 'work' });
      people.push({ role: 'inspect', x: lx0b + 40, z: 6.6, state: 'inspect', ry: Math.PI });
    }
    var crowd = makeCrowd(mats, people);
    dyn.crowds.push(crowd);
    scene.add(crowd.group);

    /* ---------- 물류 — 북/남 지게차 차선 ---------- */
    var forks = [];
    for (var fi2 = 0; fi2 < 5; fi2++) {
      var fk = mkForklift(mats);
      scene.add(fk.group);
      forks.push({ u: fk, z: fi2 < 4 ? (BZ.lane0 + BZ.lane1) / 2 : 22.4, i: fi2 });
    }

    /* ---------- 좌표 감사 ---------- */
    var A = { checks: 0, violations: 0, list: [], last: {} };
    var BANDS = [[BZ.inW0, BZ.inW1], [BZ.walk0, BZ.walk1], [BZ.walkB0, BZ.walkB1]];
    function audit(t) {
      A.checks++;
      var bad = [];
      for (var i = 0; i < forks.length; i++) {
        var fz = forks[i].z;
        if (fz > BZ.lane1 - 0.3 && fz < 20.2) bad.push('lift' + i + ' z=' + fz.toFixed(2));
        if (fz < BZ.lane0 + 0.3 && fz > BZ.lane1) bad.push('lift' + i + ' z=' + fz.toFixed(2));
      }
      dyn.crowds.forEach(function (cr) {
        cr.people.forEach(function (p) {
          if (p.x < X0 - 4 || p.x > X1 + 4 || Math.abs(p.z) > BZ.wall) return;
          var okB = false;
          for (var b = 0; b < BANDS.length; b++) if (p.z >= BANDS[b][0] - 0.15 && p.z <= BANDS[b][1] + 0.15) okB = true;
          if (!okB) bad.push('person z=' + p.z.toFixed(2));
          for (var ci = 0; ci < S.cells.length; ci++) {
            var r2 = S.cells[ci].robs[0] && S.cells[ci].robs[0].spec.cell;
            if (!r2) continue;
            if (p.x > r2.x0 && p.x < r2.x1 && p.z > r2.z0 && p.z < r2.z1) { bad.push('person in cell ' + ci); break; }
          }
        });
      });
      dyn.fleets.forEach(function (fl) {
        fl.robots.forEach(function (r3) {
          if (!r3.cell) return;
          var e = r3.mFlange.elements, tl = r3.tipLen;
          var tx = e[12] + e[4] * tl, tz = e[14] + e[6] * tl;
          if (tx < r3.cell.x0 - 0.25 || tx > r3.cell.x1 + 0.25 || tz < r3.cell.z0 - 0.25 || tz > r3.cell.z1 + 0.25) {
            bad.push('armTip ' + (r3.tag || r3.i) + ' x=' + tx.toFixed(1) + ' z=' + tz.toFixed(1));
          }
        });
      });
      if (bad.length) {
        A.violations += bad.length;
        A.list = bad.slice(0, 12);
        A.last = { t: t, bad: A.list };
      }
      return bad.length;
    }

    /* ---------- 갱신 ---------- */
    var clock = 0, takt = 12.0;
    var pitch2 = BIW_LEN / BIW_N;
    function stepCars(p) {
      var cyc = clock / takt;
      var stepN = Math.floor(cyc);
      var f = p >= 0.90 ? smoothstep((p - 0.90) / 0.10) : 0;
      var shift = (stepN + f) * pitch2;
      for (var i = 0; i < cars.length; i++) {
        var c3 = cars[i];
        var info2 = lineInfo[c3.line];
        if (!info2.on) { c3.g.visible = false; if (c3.skid) c3.skid.visible = false; continue; }
        var L2 = BIW_LEN - 2.0;
        var rel = (c3.homeX - info2.x0 - 1.0 + shift) % L2;
        if (rel < 0) rel += L2;
        var x = info2.x0 + 1.0 + rel;
        c3.x = x;
        c3.g.position.x = x;
        if (c3.skid) c3.skid.position.x = x;
        var stageByPos = Math.min(4, Math.floor(rel / L2 * 5));
        if (c3.stage < stageByPos) c3.stage = stageByPos;
        if (c3.drawn !== c3.stage) {
          c3.drawn = c3.stage;
          c3.pm.geometry = kit.stages[c3.stage].p;
          if (c3.tm) c3.tm.geometry = kit.stages[c3.stage].t;
        }
        if (c3.flash > 0) {
          c3.flash = Math.max(0, c3.flash - dtLast * 1.2);
          c3.mat.emissive.setRGB(c3.flash * 0.7, c3.flash * 0.42, c3.flash * 0.12);
          c3.mat.emissiveIntensity = 1;
        }
      }
    }
    var dtLast = 0.016;

    function stepCarriers(p) {
      for (var i = 0; i < carriers.length; i++) {
        var cd = carriers[i];
        var q = (p - 0.72 + 1) % 1;
        if (q > 0.20) { cd.mesh.visible = false; cd.done = false; continue; }
        cd.mesh.visible = true;
        var u = q / 0.20;
        var y, z;
        if (u < 0.34) { y = lerp(0.95, 2.32, smoothstep(u / 0.34)); z = cd.z0; }
        else { y = 2.32; z = lerp(cd.z0, cd.z1, smoothstep((u - 0.34) / 0.66)); }
        cd.mesh.position.set(cd.x, y, z);
        if (u > 0.94 && !cd.done) {
          cd.done = true;
          if (marryM) { if (cd.kind === 'frame') marryM.dropFrame(); else marryM.dropPanel(); }
        }
      }
    }

    function stepForks(t) {
      for (var i = 0; i < forks.length; i++) {
        var f = forks[i];
        var q = ((t / 52) + i * 0.19) % 1;
        var f2 = q < 0.5 ? q * 2 : (1 - q) * 2;
        var x = X0 + 28 + f2 * (X1 - X0 - 56);
        f.u.group.position.set(x, 0, f.z);
        f.u.group.rotation.y = q < 0.5 ? 0 : Math.PI;
      }
    }

    function stepHangCars(p) {
      for (var i = 0; i < hangCars.length; i++) {
        var hc = hangCars[i];
        var u = (p + hc.k / hc.rail.n) % 1;
        var x = lerp(hc.rail.x0, hc.rail.x1, u);
        var drop = u > 0.90 ? (u - 0.90) / 0.10 : 0;
        hc.g.position.set(x, hc.rail.y - drop * 1.55, hc.rail.z);
        hc.g.visible = u > 0.02 && u < 0.995;
      }
    }
    function stepPartMoves(p) {
      for (var i = 0; i < partMoves.length; i++) {
        var mv = partMoves[i];
        var u = (p - mv.a) / (mv.b - mv.a);
        if (u < 0 || u > 1) { mv.mesh.visible = false; continue; }
        mv.mesh.visible = true;
        var f = smoothstep(u);
        mv.mesh.position.set(lerp(mv.from[0], mv.to[0], f), lerp(mv.from[1], mv.to[1], f), lerp(mv.from[2], mv.to[2], f));
      }
    }

    if (typeof window !== 'undefined') {
      window.__biw = { cells: S.cells, marry: function () { return marryM; }, fleet: function () { return fleet; }, p: function () { return ((clock / takt) % 1 + 1) % 1; } };
    }
    var lastP = 0;
    function step(dt, mode) {
      clock += dt * (mode === 'alarm' ? 0 : (mode === 'teach' ? 0.35 : 1));
      var p = ((clock / takt) % 1 + 1) % 1;
      for (var i = 0; i < S.cells.length; i++) S.cells[i].update(p, dt, mode);
      if (marryM) marryM.update(p, dt, mode);
      /* 주행축 대차 — 왕복 주행(알람·티칭 모드에서는 정치) */
      var rt = mode === 'alarm' ? 0 : clock;
      for (var ri3 = 0; ri3 < rtus.length; ri3++) rtus[ri3].update(rt);
      /* 무빙 파트 이송 대차 — 베이 ⇄ 본라인 장착 구역 */
      if (movingBay && movingBay.transfer) {
        var tr = movingBay.transfer;
        var ph2 = ((clock / 22) % 1 + 1) % 1;
        var u2 = ph2 < 0.5 ? smoothstep(ph2 / 0.5) : smoothstep((1 - ph2) / 0.5);
        tr.g.position.z = lerp(tr.z1, tr.z0, u2);
        tr.g.rotation.y = 0;
        if (tr.part) tr.part.visible = true;
      }
      stepCars(p);
      if (pnl) pnl.update(clock, dt, mode);
      stepCarriers(p);
      stepForks(clock);
      stepHangCars(p);
      stepPartMoves(p);
    }
    window.__biw.tick = function (dt) { dtLast = dt; step(dt || 0.5, 'auto'); return ((clock / takt) % 1 + 1) % 1; };
    if (typeof window !== 'undefined') window.__pnl = pnl;
    return {
      cars: cars, docks: [], flow: { audit: audit, auditState: A, docks: [], lifts: forks },
      cells: cells, pnl: pnl,
      marry: marryM,
      update: function (t, dt, mode) {
        dtLast = dt;
        step(dt, mode);
      },
      marryStats: function () { return marryM ? marryM.info() : null; },
      audit: function (t) { return audit(t); }
    };
  }

  /* =====================================================================
     ② 도장 공장 — 전착 → 실러 → 프라이머 → 베이스 → 클리어 → 오븐 → 검사
     로봇 88대 · 대형 침지 탱크·부스·오븐. 차체가 흐르며 색이 입혀진다.
     ===================================================================== */
  function mkPaintBooth(mats, g, dyn, x0, x1, accent, tag) {
    var L = x1 - x0, cx = (x0 + x1) / 2, W = 9.4;
    var m = new MB('metal'), w = new MB('matte'), gl = new MB('glassWall'), lt = new MB('lightWarm');
    /* 부스 본체 — 바닥·천장 플레넘·측벽 */
    m.box(L, 0.1, W, '#dfe5ec', cx, 0.05, 0);
    /* 천장은 반투명 — 위에서 내려다봐도 부스 안 로봇과 차체가 보인다 */
    gl.add(new T.PlaneGeometry(L, W), null, M(cx, 5.55, 0, -Math.PI / 2, 0, 0));
    for (var i = 0; i < 5; i++) lt.box(L - 2, 0.08, 0.5, '#ffe9c4', cx, 5.28, -3.0 + i * 1.5);
    [-1, 1].forEach(function (sd) {
      m.box(L, 5.2, 0.16, '#cfd6df', cx, 2.6, sd * W / 2);
      gl.add(new T.PlaneGeometry(L - 0.6, 3.4), null, M(cx, 2.8, sd * (W / 2 - 0.2), 0, 0, 0));
      /* 배기 덕트 */
      for (var d = 0; d < 2; d++) {
        m.cyl(0.5, 0.5, 1.6, 12, '#9aa3ae', x0 + 2 + d * (L - 4), 6.2, sd * 3.0);
      }
    });
    m.box(0.16, 5.2, W, '#cfd6df', x0, 2.6, 0);
    m.box(0.16, 5.2, W, accent || '#2f6fb5', x1, 2.6, 0);
    /* 출입구 커튼 */
    [-1, 1].forEach(function (sd) {
      var cg = new MB('plastic');
      for (var k = 0; k < 9; k++) cg.add(new T.PlaneGeometry(0.18, 3.6), null, M(x0 + 0.1, 2.2, -3.6 + k * 0.9, 0, 0, 0));
      addMesh(g, cg, mats);
    });
    addMesh(g, m, mats); addMesh(g, w, mats); addMesh(g, gl, mats);
    /* 펜스 — 부스 앞 안전 펜스 */
    return { cx: cx, L: L };
  }

  function paintChapter(scene, mats, dyn, cfg) {
    var g = new T.Group(); scene.add(g);
    var X0 = -128, X1 = 128;
    scene.add(mkGround(mats, { x0: X0, x1: X1 }));
    scene.add(mkWalls(mats, { x0: X0, x1: X1 }));

    var specs = [], cars = [], cells = [], docks = [], rackX = [], allRuns = [];
    var COLORS = ['#cf3a30', '#2f6fd0', '#eef1f5', '#20293a', '#9aa4b1', '#1f9d55', '#e0a41e'];
    var kit = bodyKit();
    var ends = [];

    function addBoothRobots(x0, x1, n, tool, group, scale) {
      for (var i = 0; i < n; i++) {
        var sd = i % 2 === 0 ? -1 : 1;
        var rx = x0 + (x1 - x0) * (0.5 + Math.floor(i / 2) * 0.5) / Math.ceil(n / 2);
        specs.push({
          x: rx, z: sd * 2.35, ry: sd < 0 ? 0 : Math.PI, scale: scale || 1.18, kind: 'weld',
          tool: tool, group: group, rate: 0.09 + (i % 5) * 0.007,
          points: [
            [rx - 0.4, 1.15, sd * 0.95],
            [rx + 0.1, 0.85, sd * 0.92],
            [rx + 0.5, 1.35, sd * 0.95]
          ],
          weld: [tool === 'spray' ? 0 : 1, tool === 'spray' ? 0 : 1, 0]
        });
      }
    }

    /* ---------- ① 전처리 · 전착(ED) — 대형 침지 탱크 ---------- */
    var edX0 = -126, edX1 = -86;
    var t1 = mkPaintBooth(mats, g, dyn, edX0, edX1, '#2563eb', 'ED');
    var tm = new MB('metal'), wat = new MB('water');
    for (var i = 0; i < 3; i++) {
      var tx = edX0 + 6 + i * 12;
      tm.box(11, 3.0, 7.4, '#8d97a3', tx, 1.5, 0);
      tm.box(11.4, 0.3, 7.8, '#5d6673', tx, 3.05, 0);
      tm.box(0.3, 3.0, 7.4, '#e8b420', tx - 5.5, 1.5, 0);
      tm.box(0.3, 3.0, 7.4, '#e8b420', tx + 5.5, 1.5, 0);
      wat.add(new T.PlaneGeometry(10.6, 7.0), null, M(tx, 2.72, 0, -Math.PI / 2, 0, 0));
      /* 교반기 · 배관 */
      for (var k = 0; k < 3; k++) {
        tm.cyl(0.16, 0.16, 1.4, 10, '#4a525e', tx - 3 + k * 3, 3.6, -3.4);
        tm.cyl(0.34, 0.34, 0.5, 12, '#2f6fb5', tx - 3 + k * 3, 4.3, -3.4);
      }
      tm.cyl(0.28, 0.28, 6.0, 12, '#3d84cc', tx + 5.4, 3.4, 3.2, Math.PI / 2, 0, 0);
    }
    addMesh(g, tm, mats); addMesh(g, wat, mats);
    mkBanner(mats, scene, (edX0 + edX1) / 2, 'PRETREATMENT · ED', 'DIP TANK × 3', '#2563eb');
    ends.push({ x: edX0, x1: edX1, kind: 'ed' });

    /* ---------- ② 실러(PVC) 셀 × 4 ---------- */
    var slX0 = -84;
    for (i = 0; i < 4; i++) {
      var bx = slX0 + i * 12;
      mkPaintBooth(mats, g, dyn, bx, bx + 10, '#0ea5e9', 'SEALER');
      addBoothRobots(bx + 1, bx + 9, 8, 'co2', 'sealer', 1.14);
      allRuns.push({ x0: bx, x1: bx + 10, z: -6.2, gaps: [[bx + 4, bx + 6]] });
    }
    mkBanner(mats, scene, slX0 + 20, 'SEALER CELL', 'PVC · 32 ROBOTS', '#0ea5e9');
    ends.push({ x: slX0, x1: slX0 + 46, kind: 'sealer' });

    /* ---------- ③ 프라이머 부스 × 2 ---------- */
    var prX0 = -36;
    for (i = 0; i < 2; i++) {
      var px = prX0 + i * 15;
      mkPaintBooth(mats, g, dyn, px, px + 13, '#64748b', 'PRIMER');
      addBoothRobots(px + 1, px + 12, 8, 'spray', 'primer', 1.2);
    }
    mkBanner(mats, scene, prX0 + 14, 'PRIMER BOOTH', '16 SPRAY ROBOTS', '#64748b');
    ends.push({ x: prX0, x1: prX0 + 30, kind: 'primer' });

    /* ---------- ④ 베이스코트 × 2 ---------- */
    var bcX0 = -4;
    for (i = 0; i < 2; i++) {
      var bx2 = bcX0 + i * 17;
      mkPaintBooth(mats, g, dyn, bx2, bx2 + 15, '#e07a2c', 'BASECOAT');
      addBoothRobots(bx2 + 1, bx2 + 14, 10, 'spray', 'base', 1.2);
    }
    mkBanner(mats, scene, bcX0 + 16, 'BASECOAT BOOTH', '20 SPRAY ROBOTS', '#e07a2c');
    ends.push({ x: bcX0, x1: bcX0 + 34, kind: 'base' });

    /* ---------- ⑤ 클리어코트 × 2 ---------- */
    var ccX0 = 32;
    for (i = 0; i < 2; i++) {
      var cx2 = ccX0 + i * 17;
      mkPaintBooth(mats, g, dyn, cx2, cx2 + 15, '#8b5cf6', 'CLEARCOAT');
      addBoothRobots(cx2 + 1, cx2 + 14, 10, 'spray', 'clear', 1.2);
    }
    mkBanner(mats, scene, ccX0 + 16, 'CLEARCOAT BOOTH', '20 SPRAY ROBOTS', '#8b5cf6');
    ends.push({ x: ccX0, x1: ccX0 + 34, kind: 'clear' });

    /* ---------- ⑥ 대형 건조 오븐 ---------- */
    var ovX0 = 68, ovX1 = 104;
    var om = new MB('metal'), olt = new MB('lightWarm');
    om.box(ovX1 - ovX0, 0.12, 8.2, '#6d7683', (ovX0 + ovX1) / 2, 0.06, 0);
    om.box(ovX1 - ovX0, 0.4, 8.2, '#8d97a3', (ovX0 + ovX1) / 2, 6.2, 0);
    [-1, 1].forEach(function (sd) {
      om.box(ovX1 - ovX0, 6.2, 0.2, '#9aa3ae', (ovX0 + ovX1) / 2, 3.1, sd * 4.1);
      for (var k = 0; k < 12; k++) {
        var hx = ovX0 + 2 + k * 2.9;
        olt.box(2.2, 0.08, 0.24, '#ffb066', hx, 5.9, sd * 3.4);
        olt.box(0.24, 0.08, 2.2, '#ff8a3c', hx, 5.9, sd * 2.2);
      }
      for (k = 0; k < 6; k++) om.cyl(0.36, 0.36, 1.2, 10, '#7c8695', ovX0 + 4 + k * 6, 6.8, sd * 3.2);
    });
    addMesh(g, om, mats);
    var ol = new T.Mesh(new T.BoxGeometry(ovX1 - ovX0 - 2, 5.6, 0.05), new T.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.16 }));
    ol.position.set((ovX0 + ovX1) / 2, 3.0, 3.9); g.add(ol);
    var ol2 = ol.clone(); ol2.position.z = -3.9; g.add(ol2);
    mkBanner(mats, scene, (ovX0 + ovX1) / 2, 'BAKE OVEN', '180°C · 30 MIN', '#e07a2c');
    ends.push({ x: ovX0, x1: ovX1, kind: 'oven' });

    /* ---------- ⑦ 도장 검사실 ---------- */
    var inX0 = 108, inX1 = 126;
    mkPaintBooth(mats, g, dyn, inX0, inX1, '#1f9d55', 'INSPECT');
    var im = new MB('metal'), il = new MB('light');
    for (i = 0; i < 3; i++) {
      il.box(0.5, 0.12, 2.6, '#ffffff', inX0 + 4 + i * 6, 3.6, 0);
    }
    addMesh(g, im, mats);
    var ild = new MB('light');
    ild.box(14, 0.1, 0.4, '#ffffff', (inX0 + inX1) / 2, 3.8, 2.2);
    ild.box(14, 0.1, 0.4, '#ffffff', (inX0 + inX1) / 2, 3.8, -2.2);
    addMesh(g, ild, mats);
    mkBanner(mats, scene, (inX0 + inX1) / 2, 'PAINT INSPECTION', '외관 검사 · 보수', '#1f9d55');
    ends.push({ x: inX0, x1: inX1, kind: 'inspect' });

    /* ---------- 컨베이어 · 차체 흐름 ---------- */
    g.add(mkConveyor(mats, X0 + 2, X1 - 2));
    var NC = 11;
    for (i = 0; i < NC; i++) {
      var cx3 = X0 + 6 + i * (X1 - X0 - 12) / (NC - 1);
      var bm = new T.MeshStandardMaterial({ color: '#b9bfc8', roughness: 0.35, metalness: 0.6, envMap: mats.metal.envMap, envMapIntensity: 0.9 });
      var pm = new T.Mesh(kit.stages[4].p, bm);
      var tm2 = new T.Mesh(kit.stages[4].t, mats.metal);
      var cg = new T.Group(); cg.add(pm); if (kit.stages[4].t) cg.add(tm2);
      cg.position.set(cx3, 0.78, 0);
      var skid = mkSkid(mats); skid.position.set(cx3, 0.62, 0);
      scene.add(cg); scene.add(skid);
      cars.push({ g: cg, pm: pm, tm: tm2, skid: skid, x: cx3, homeX: cx3, i: i, mat: bm,
        color: new T.Color(COLORS[i % COLORS.length]), paintT: 0, stage: 4, drawn: 4 });
    }

    /* ---------- 펜스 · 갠트리 · 제어반 ---------- */
    g.add(mkFence(mats, allRuns.length ? allRuns : [{ x0: X0 + 2, x1: X1 - 2, z: -6.2, gaps: [] }]));
    var gm = new MB('metal');
    gm.box(X1 - X0 - 6, 0.2, 0.26, '#4a525e', 0, 5.0, -5.6);
    gm.box(X1 - X0 - 6, 0.2, 0.26, '#4a525e', 0, 5.0, 5.6);
    for (var gx = X0 + 4; gx < X1 - 4; gx += 10) {
      gm.box(0.14, 5.0, 0.14, '#5d6673', gx, 2.5, -5.6);
      gm.box(0.14, 5.0, 0.14, '#5d6673', gx, 2.5, 5.6);
    }
    addMesh(g, gm, mats);
    mkControl(mats, g, dyn, X0 + 8, 7.2, Math.PI);
    mkControl(mats, g, dyn, X1 - 8, 7.2, Math.PI);
    mkOpsArea(mats, g, 96, 15.4);

    /* ---------- 도료 키친 (지게차가 드럼을 나른다) ---------- */
    var rackG = new T.Group();
    mkRacks(mats, rackG, X0 + 10, X0 + 52, PL.zRack);
    g.add(rackG);
    for (i = 0; i < 14; i++) rackX.push(X0 + 14 + i * 3.1);
    var km = new MB('metal');
    km.box(12, 4.2, 8, '#eef2f7', 40, 2.1, -19.0);
    km.box(12.4, 0.3, 8.4, '#cfd6df', 40, 4.3, -19.0);
    addMesh(g, km, mats);
    var dr = new MB('plastic');
    for (i = 0; i < 6; i++) {
      dr.cyl(0.32, 0.32, 0.9, 14, i % 2 ? '#2f6fb5' : '#c8402f', 36 + (i % 3) * 1.2, 0.45, -17.0 + Math.floor(i / 3) * 1.4);
    }
    addMesh(g, dr, mats);
    docks.push({ x: 40, part: 'drum', line: 'paint', stageLevel: 4, jigZ: 0, handler: null });
    docks.push({ x: 46, part: 'drum', line: 'paint', stageLevel: 4, jigZ: 0, handler: null });
    var dockMk = mkDock(mats, g, 40, dyn); dockMk = dockMk;
    mkDock(mats, g, 46, dyn);

    /* ---------- 로봇 */ 
    var fleet = makeFleet(mats, specs, dyn.look);
    dyn.fleets.push(fleet);
    scene.add(fleet.group);
    dyn.fleet = fleet;

    /* ---------- 사람 ---------- */
    var people = [];
    for (i = 0; i < 8; i++) {
      people.push({ role: i % 3 ? 'paint' : 'lead', x: X0 + 12 + i * 26, z: 8.8 + (i % 2) * 1.2,
        path: [[X0 + 12 + i * 26, 8.8 + (i % 2) * 1.2], [X0 + 12 + i * 26 + 8, 8.8 + (i % 2) * 1.2]], speed: 0.3 });
    }
    people.push({ role: 'eng', x: 0, z: 6.4, path: [[X0 + 6, 6.4], [X1 - 6, 6.4]], speed: 0.6 });
    people.push({ role: 'inspect', x: 118, z: 3.2, state: 'inspect', ry: Math.PI });
    people.push({ role: 'inspect', x: 114, z: -2.6, state: 'inspect', ry: 0 });
    var crowd = makeCrowd(mats, people);
    dyn.crowds.push(crowd);
    scene.add(crowd.group);

    var flow = makeFlow(scene, mats, dyn, { docks: docks, rackX: rackX, lifts: 2, x0: X0, x1: X1 });
    dyn.flow = flow;
    /* 도장 챕터의 도크는 드럼이라 핸들러 로봇이 없다 → 상태머신만 돌린다 */
    flow.docks.forEach(function (d) { d.st = 'waitEmpty'; d.empty = true; d.layers = 0; });

    cells.push({ id: 'sealer', x: -70, z: 6.2, name: '실러 셀', rooms: ['robot', 'factory'], ry: Math.PI });
    cells.push({ id: 'base', x: 10, z: 6.2, name: '베이스 부스', rooms: ['robot', 'maintenance'], ry: Math.PI });
    cells.push({ id: 'oven', x: 86, z: 6.2, name: '건조 오븐', rooms: ['factory', 'maintenance'], ry: Math.PI });
    cells.push({ id: 'clear', x: 50, z: 6.2, name: '클리어 부스', rooms: ['robot', 'factory'], ry: Math.PI });

    /* ---------- 차체 색 진행 ---------- */
    function stageOf(x) {
      if (x < edX1) return 0;          /* 전착 전 — 회색 */
      if (x < prX0) return 0.2;        /* 실러 */
      if (x < bcX0) return 0.45;       /* 프라이머 */
      if (x < ccX0) return 0.7;        /* 베이스 */
      if (x < ovX0) return 0.86;       /* 클리어 */
      return 1;                        /* 완성 */
    }
    function stepCars(t, dt, mode) {
      var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.3 : 1);
      var L2 = X1 - X0 - 12, pitch = L2 / NC;
      var total = t * sp * 0.5;
      var shift = (total % L2);
      for (var i = 0; i < cars.length; i++) {
        var c = cars[i];
        var rel = (c.homeX - (X0 + 6) + shift) % L2; if (rel < 0) rel += L2;
        var x = X0 + 6 + rel;
        c.x = x;
        var y = 0.78;
        /* 전착조에 잠겼다 나온다 */
        if (x > edX0 + 2 && x < edX1 - 2) {
          var k = (x - (edX0 + 2)) / (edX1 - 4);
          y = 0.78 - Math.sin(clamp(k, 0, 1) * Math.PI) * 2.1;
        }
        c.g.position.set(x, y, 0);
        if (c.skid) { c.skid.position.set(x, Math.max(0.62, y - 0.16), 0); }
        var pt = stageOf(x);
        if (Math.abs(pt - c.paintT) > 0.001) {
          c.paintT = pt;
          var base = new T.Color('#b9bfc8'), primer = new T.Color('#dfe3e8');
          var col = base.clone().lerp(primer, clamp(pt / 0.45, 0, 1));
          if (pt > 0.45) col.lerp(c.color, clamp((pt - 0.45) / 0.4, 0, 1));
          c.mat.color.copy(col);
          c.mat.roughness = 0.42 - pt * 0.3;
          c.mat.metalness = 0.45 + pt * 0.35;
        }
      }
    }

    return {
      cars: cars, cells: cells, flow: flow,
      update: function (t, dt, mode) { flow.update(t, dt, mode); stepCars(t, dt, mode); },
      audit: function (t) { return flow.audit(t); }
    };
  }
  /* =====================================================================
     ③ 의장 공장 — 트림1/2 → 섀시 도킹 → 글라스 → 시트 → 휠 → 도어 재장착
     로봇 56대 + 작업자 40여 명 + 부품 대차·지게차 물류
     ===================================================================== */
  function mkAsmKit(mats) {
    var K = {};
    var gl = new T.MeshStandardMaterial({ color: '#1b2735', metalness: 0.9, roughness: 0.08, envMap: mats.metal.envMap, envMapIntensity: 1.4, transparent: true, opacity: 0.86 });
    /* 유리 */
    var gm = new MB('plastic');
    gm.box(1.90, 0.5, 1.34, '#22303f', 0, 0.0, 0);
    K.glass = gm.build(mats);
    if (K.glass) K.glass.material = gl;
    /* 실내 — 대시보드·시트 */
    var im = new MB('plastic');
    im.box(0.34, 0.26, 1.30, '#242a33', 0.72, 0.84, 0);
    im.box(0.05, 0.18, 0.44, '#39414c', 0.52, 0.86, 0.34);
    im.box(0.05, 0.18, 0.44, '#39414c', 0.52, 0.86, -0.34);
    [[-0.22, 0.34], [-0.22, -0.34]].forEach(function (q) {
      im.box(0.46, 0.12, 0.44, '#242a33', q[0], 0.72, q[1]);
      im.box(0.12, 0.52, 0.44, '#2b313a', q[0] - 0.24, 1.0, q[1]);
      im.box(0.14, 0.16, 0.30, '#1b2028', q[0] - 0.24, 1.3, q[1]);
    });
    im.box(1.40, 0.12, 1.36, '#242a33', -1.32, 0.72, 0);
    im.box(0.10, 0.44, 1.36, '#2b313a', -1.98, 0.96, 0);
    K.interior = im.build(mats);
    /* 바퀴 */
    var wm = new MB('plastic');
    [[1.30, 0.80], [1.30, -0.80], [-1.34, 0.80], [-1.34, -0.80]].forEach(function (q) {
      wm.cyl(0.36, 0.36, 0.24, 18, '#181c22', q[0], 0.36, q[1], Math.PI / 2, 0, 0);
      wm.cyl(0.20, 0.20, 0.26, 14, '#b6bec8', q[0], 0.36, q[1], Math.PI / 2, 0, 0);
      wm.cyl(0.07, 0.07, 0.28, 8, '#8d97a3', q[0], 0.36, q[1], Math.PI / 2, 0, 0);
    });
    K.wheels = wm.build(mats);
    /* 등화 */
    var lh = new MB('plastic');
    lh.box(0.07, 0.11, 0.32, '#fff6d8', 2.11, 0.74, 0.56);
    lh.box(0.07, 0.11, 0.32, '#fff6d8', 2.11, 0.74, -0.56);
    K.head = lh.build(mats);
    if (K.head) K.head.material = new T.MeshStandardMaterial({ color: '#fff6d8', emissive: new T.Color('#ffeaa6'), emissiveIntensity: 0.2, roughness: 0.3 });
    var lt = new MB('plastic');
    lt.box(0.07, 0.11, 0.32, '#7d1f1b', -2.11, 0.76, 0.56);
    lt.box(0.07, 0.11, 0.32, '#7d1f1b', -2.11, 0.76, -0.56);
    K.tail = lt.build(mats);
    return K;
  }

  function asmChapter(scene, mats, dyn, cfg) {
    var g = new T.Group(); scene.add(g);
    var X0 = -124, X1 = 124;
    scene.add(mkGround(mats, { x0: X0, x1: X1 }));
    scene.add(mkWalls(mats, { x0: X0, x1: X1 }));

    var kit = bodyKit(), ak = mkAsmKit(mats);
    var specs = [], cars = [], cells = [], docks = [], rackX = [], allRuns = [];
    var COLORS = ['#cf3a30', '#2f6fd0', '#eef1f5', '#20293a', '#9aa4b1', '#1f9d55', '#e0a41e'];

    function cellRobots(x0, x1, n, tool, group, scale, yBase) {
      for (var i = 0; i < n; i++) {
        var sd = i % 2 === 0 ? -1 : 1;
        var rx = x0 + (x1 - x0) * (0.5 + Math.floor(i / 2) * 0.5) / Math.ceil(n / 2);
        specs.push({
          x: rx, z: sd * 2.55, ry: sd < 0 ? 0 : Math.PI, scale: scale || 1.2, kind: 'weld',
          tool: tool, group: group, rate: 0.085 + (i % 5) * 0.006,
          points: [
            [rx - 0.35, (yBase || 1.15), sd * 0.95],
            [rx + 0.15, (yBase || 1.15) + 0.25, sd * 0.92],
            [rx + 0.5, (yBase || 1.15) - 0.1, sd * 0.95]
          ],
          weld: [tool === 'nut' ? 1 : 0, tool === 'glass' ? 0 : 1, 0]
        });
      }
    }

    /* ---------- ① 트림 1 — 대시보드·배선 ---------- */
    var t1a = -120, t1b = -78;
    var tm = new MB('metal'), dd = new MB('matte');
    tm.box(t1b - t1a, 0.12, 7.6, '#c9d2dc', (t1a + t1b) / 2, 0.07, 0);
    for (var i = 0; i < 6; i++) {
      var kx = t1a + 6 + i * 7;
      tm.box(2.2, 0.9, 1.1, '#8d97a3', kx, 0.5, -4.6);
      dd.box(2.1, 0.06, 1.0, '#b08a52', kx, 0.96, -4.6);
      /* 부품 대차 */
      dd.box(1.4, 0.7, 0.9, '#3f4a58', kx + 2.4, 0.4, -5.2);
      for (var w = 0; w < 4; w++) tm.cyl(0.09, 0.09, 0.06, 8, '#181c22', kx + 2.4 + (w % 2 ? 0.5 : -0.5), 0.09, -5.2 + (w > 1 ? 0.3 : -0.3), Math.PI / 2, 0, 0);
    }
    addMesh(g, tm, mats); addMesh(g, dd, mats);
    cellRobots(t1a + 2, t1b - 2, 6, 'hanger', 'trim1', 1.15, 1.2);
    allRuns.push({ x0: t1a, x1: t1b, z: -PL.zFence, gaps: [[t1a + 18, t1a + 21], [t1a + 36, t1a + 39]] });
    mkBanner(mats, scene, (t1a + t1b) / 2, 'TRIM 1', 'DASH · WIRING', '#1f9d55');

    /* ---------- ② 트림 2 — 내장·시트 준비 ---------- */
    var t2a = -76, t2b = -34;
    cellRobots(t2a + 2, t2b - 2, 6, 'hanger', 'trim2', 1.15, 1.1);
    addMesh(g, tm, mats);
    allRuns.push({ x0: t2a, x1: t2b, z: -PL.zFence, gaps: [[t2a + 20, t2a + 23]] });
    mkBanner(mats, scene, (t2a + t2b) / 2, 'TRIM 2', 'INTERIOR · HARNESS', '#1f9d55');

    /* ---------- ③ 섀시 도킹 — 파워트레인 결합 리프트 ---------- */
    var cka = -32, ckb = -4;
    var cm = new MB('metal');
    cm.box(ckb - cka, 0.1, 8.0, '#aeb6c1', (cka + ckb) / 2, 0.06, 0);
    /* 리프트 피트 */
    cm.box(9, 1.1, 5.0, '#2a3038', (cka + ckb) / 2, 0.55, 0);
    for (i = 0; i < 4; i++) {
      cm.cyl(0.22, 0.22, 2.4, 12, '#8d97a3', cka + 6 + i * 5, 1.2, 2.6);
      cm.cyl(0.22, 0.22, 2.4, 12, '#8d97a3', cka + 6 + i * 5, 1.2, -2.6);
    }
    cm.box(ckb - cka - 2, 0.3, 5.2, '#e8b420', (cka + ckb) / 2, 2.6, 0);
    addMesh(g, cm, mats);
    cellRobots(cka + 3, ckb - 3, 10, 'nut', 'chassis', 1.25, 0.95);
    mkBanner(mats, scene, (cka + ckb) / 2, 'CHASSIS MARRIAGE', 'POWERTRAIN · SUSPENSION', '#e07a2c');

    /* ---------- ④ 글라스 ---------- */
    var gla = 0, glb = 26;
    cellRobots(gla + 2, glb - 2, 8, 'glass', 'glass', 1.22, 1.3);
    mkBanner(mats, scene, (gla + glb) / 2, 'GLASS CELL', 'WINDSCREEN · BACKLITE', '#2f6fb5');

    /* ---------- ⑤ 시트 ---------- */
    var sta = 30, stb = 52;
    cellRobots(sta + 2, stb - 2, 6, 'hanger', 'seat', 1.2, 1.0);
    mkBanner(mats, scene, (sta + stb) / 2, 'SEAT CELL', 'FRONT · REAR', '#8b5cf6');

    /* ---------- ⑥ 휠 · 너트러너 ---------- */
    var wha = 56, whb = 84;
    var wm = new MB('metal');
    for (i = 0; i < 6; i++) {
      wm.box(1.8, 0.12, 1.0, '#4a525e', wha + 4 + i * 4, 0.14, 3.4);
      wm.box(1.8, 0.12, 1.0, '#4a525e', wha + 4 + i * 4, 0.14, -3.4);
    }
    addMesh(g, wm, mats);
    cellRobots(wha + 2, whb - 2, 12, 'nut', 'wheel', 1.18, 0.72);
    mkBanner(mats, scene, (wha + whb) / 2, 'WHEEL · NUTRUNNER', '4 STATION × 3', '#e8b420');

    /* ---------- ⑦ 도어 재장착 · 최종 검사 ---------- */
    var dka = 88, dkb = 122;
    cellRobots(dka + 2, dkb - 4, 8, 'clamp', 'door', 1.18, 1.1);
    var lm = new MB('light');
    lm.box(3.0, 0.1, 3.4, '#ffffff', dkb - 12, 3.9, 0);
    addMesh(g, lm, mats);
    mkBanner(mats, scene, (dka + dkb) / 2, 'DOOR FIT · FINAL', 'INSPECTION', '#c8402f');

    /* ---------- 컨베이어 · 차체 ---------- */
    g.add(mkConveyor(mats, X0 + 2, X1 - 2));
    var NC = 12;
    for (i = 0; i < NC; i++) {
      var cx = X0 + 6 + i * (X1 - X0 - 12) / (NC - 1);
      var bm = new T.MeshStandardMaterial({ color: COLORS[i % COLORS.length], roughness: 0.24, metalness: 0.7, envMap: mats.metal.envMap, envMapIntensity: 1.05 });
      var pm = new T.Mesh(kit.stages[4].p, bm);
      var tm3 = new T.Mesh(kit.stages[4].t, mats.metal);
      var cg = new T.Group(); cg.add(pm); if (kit.stages[4].t) cg.add(tm3);
      var parts = { glass: null, interior: null, wheels: null, head: null, tail: null };
      if (ak.glass) { parts.glass = new T.Mesh(ak.glass.geometry, ak.glass.material); parts.glass.position.set(-0.05, 1.14, 0); cg.add(parts.glass); }
      if (ak.interior) { parts.interior = new T.Mesh(ak.interior.geometry, ak.interior.material); parts.interior.position.set(0, 0, 0); cg.add(parts.interior); }
      if (ak.wheels) { parts.wheels = new T.Mesh(ak.wheels.geometry, ak.wheels.material); cg.add(parts.wheels); }
      if (ak.head) { parts.head = new T.Mesh(ak.head.geometry, ak.head.material); cg.add(parts.head); }
      if (ak.tail) { parts.tail = new T.Mesh(ak.tail.geometry, ak.tail.material); cg.add(parts.tail); }
      Object.keys(parts).forEach(function (k) { if (parts[k]) parts[k].visible = false; });
      cg.position.set(cx, 0.78, 0);
      var skid = mkSkid(mats); skid.position.set(cx, 0.62, 0);
      scene.add(cg); scene.add(skid);
      cars.push({ g: cg, pm: pm, tm: tm3, skid: skid, parts: parts, x: cx, homeX: cx, i: i, mat: bm, stage: -1 });
    }

    /* ---------- 펜스 · 갠트리 ---------- */
    g.add(mkFence(mats, allRuns));
    var gm = new MB('metal');
    gm.box(X1 - X0 - 6, 0.22, 0.28, '#4a525e', 0, 5.2, -5.4);
    gm.box(X1 - X0 - 6, 0.22, 0.28, '#4a525e', 0, 5.2, 5.4);
    for (var gx = X0 + 4; gx < X1 - 4; gx += 10) {
      gm.box(0.14, 5.2, 0.14, '#5d6673', gx, 2.6, -5.4);
      gm.box(0.14, 5.2, 0.14, '#5d6673', gx, 2.6, 5.4);
    }
    addMesh(g, gm, mats);
    mkControl(mats, g, dyn, X0 + 8, 7.2, Math.PI);
    mkControl(mats, g, dyn, 8, 7.2, Math.PI);
    mkControl(mats, g, dyn, X1 - 8, 7.2, Math.PI);
    mkOpsArea(mats, g, -60, 15.4);
    mkOpsArea(mats, g, 100, 15.4);

    /* ---------- 부품 키팅 · 물류 ---------- */
    var rackG = new T.Group();
    mkRacks(mats, rackG, X0 + 8, X0 + 56, PL.zRack);
    mkRacks(mats, rackG, X0 + 60, X0 + 104, PL.zRack);
    g.add(rackG);
    for (i = 0; i < 20; i++) rackX.push(X0 + 12 + i * 3.1);
    [[-114, 'seat'], [-96, 'drum'], [-60, 'door'], [-18, 'drum'], [14, 'glass'], [44, 'seat'], [70, 'door'], [96, 'drum']].forEach(function (d) {
      mkDock(mats, g, d[0], dyn);
      docks.push({ x: d[0], part: d[1], line: 'asm', stageLevel: 0, jigZ: -4.0, handler: null });
    });

    var fleet = makeFleet(mats, specs, dyn.look);
    dyn.fleets.push(fleet);
    scene.add(fleet.group);
    dyn.fleet = fleet;

    /* ---------- 사람 (40여 명) ---------- */
    var people = [];
    for (i = 0; i < 26; i++) {
      var px = X0 + 8 + i * 9.2;
      people.push({ role: i % 7 === 0 ? 'lead' : 'op', x: px, z: 4.6 + (i % 3) * 1.1, state: i % 4 === 0 ? 'inspect' : 'work',
        ry: i % 3 === 0 ? Math.PI : 0 });
    }
    for (i = 0; i < 10; i++) {
      people.push({ role: 'op', x: X0 + 14 + i * 22, z: 9.4, path: [[X0 + 14 + i * 22, 9.4], [X0 + 14 + i * 22 + 10, 9.4]], speed: 0.34 });
    }
    people.push({ role: 'eng', x: 0, z: 6.3, path: [[X0 + 6, 6.3], [X1 - 6, 6.3]], speed: 0.6 });
    people.push({ role: 'inspect', x: 106, z: 0, state: 'inspect', ry: Math.PI });
    var crowd = makeCrowd(mats, people);
    dyn.crowds.push(crowd);
    scene.add(crowd.group);

    var flow = makeFlow(scene, mats, dyn, { docks: docks, rackX: rackX, lifts: 3, x0: X0, x1: X1 });
    dyn.flow = flow;
    flow.docks.forEach(function (d) { d.st = 'waitEmpty'; d.empty = true; d.layers = 0; });

    cells.push({ id: 'trim', x: -100, z: 6.2, name: '트림 1 라인', rooms: ['factory', 'robot'], ry: Math.PI });
    cells.push({ id: 'chassis', x: -18, z: 6.2, name: '섀시 도킹', rooms: ['robot', 'maintenance'], ry: Math.PI });
    cells.push({ id: 'wheel', x: 70, z: 6.2, name: '휠 체결 셀', rooms: ['robot', 'factory'], ry: Math.PI });
    cells.push({ id: 'door', x: 104, z: 6.2, name: '도어 재장착', rooms: ['robot', 'quality'], ry: Math.PI });

    /* ---------- 차체 진행 ---------- */
    function stageOf(x) {
      if (x < -78) return 0;     /* 트림1 전 */
      if (x < -34) return 1;     /* 트림2 */
      if (x < -4) return 2;      /* 섀시 */
      if (x < 26) return 3;      /* 글라스 */
      if (x < 52) return 4;      /* 시트 */
      if (x < 84) return 5;      /* 휠 */
      return 6;                  /* 도어 */
    }
    function stepCars(t, dt, mode) {
      var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.3 : 1);
      var L2 = X1 - X0 - 12;
      var shift = (t * sp * 0.42) % L2;
      for (var i = 0; i < cars.length; i++) {
        var c = cars[i];
        var rel = (c.homeX - (X0 + 6) + shift) % L2; if (rel < 0) rel += L2;
        var x = X0 + 6 + rel;
        c.x = x;
        c.g.position.x = x;
        if (c.skid) c.skid.position.x = x;
        var st = stageOf(x);
        if (st !== c.stage) {
          c.stage = st;
          var p = c.parts;
          if (p.interior) p.interior.visible = st >= 1;
          if (p.glass) p.glass.visible = st >= 3;
          if (p.wheels) p.wheels.visible = st >= 5;
          if (p.head) p.head.visible = st >= 6;
          if (p.tail) p.tail.visible = st >= 6;
        }
      }
    }

    return {
      cars: cars, cells: cells, flow: flow,
      update: function (t, dt, mode) { flow.update(t, dt, mode); stepCars(t, dt, mode); },
      audit: function (t) { return flow.audit(t); }
    };
  }
  /* =====================================================================
     ④ 완성차 검차 · 주행 테스트(PDI) — 신규 챕터
     롤/브레이크 다이나모 → 헤드램프 에이밍 → 수밀(샤워) 시험 →
     주행 테스트 트랙(주행·코너링·제동) → 최종 OK 출고 야드
     ===================================================================== */
  function mkWaterBooth(mats, scene, x0, x1, dyn) {
    var g = new T.Group();
    var L = x1 - x0, cx = (x0 + x1) / 2;
    var m = new MB('metal'), gl = new MB('glassWall'), wt = new MB('water');
    m.box(L, 0.12, 9.0, '#8d97a3', cx, 0.06, 0);
    m.box(L + 1, 0.35, 9.6, '#6d7683', cx, 4.4, 0);
    [-1, 1].forEach(function (sd) {
      m.box(L, 4.2, 0.18, '#9aa3ae', cx, 2.1, sd * 4.5);
      gl.add(new T.PlaneGeometry(L - 0.8, 3.4), null, M(cx, 2.2, sd * 4.4, 0, 0, 0));
      /* 노즐 헤더 */
      m.cyl(0.12, 0.12, L - 1, 10, '#3d84cc', cx, 3.9, sd * 2.2, 0, 0, Math.PI / 2);
      for (var i = 0; i < 9; i++) {
        m.cyl(0.05, 0.03, 0.2, 8, '#5d6673', x0 + 1 + i * (L - 2) / 8, 3.75, sd * 2.2);
      }
    });
    m.box(0.18, 4.2, 9.0, '#9aa3ae', x0, 2.1, 0);
    m.box(0.18, 4.2, 9.0, '#9aa3ae', x1, 2.1, 0);
    /* 배수 트렌치 */
    wt.add(new T.PlaneGeometry(L - 1, 0.9), null, M(cx, 0.14, 3.6, -Math.PI / 2, 0, 0));
    addMesh(g, m, mats); addMesh(g, gl, mats); addMesh(g, wt, mats);
    var lm = new MB('light');
    for (var li = 0; li < 6; li++) lm.box(0.6, 0.1, 2.6, '#ffffff', x0 + 1.4 + li * (L - 3) / 5, 4.1, 0);
    addMesh(g, lm, mats);

    /* 물줄기 — 인스턴스 방울이 계속 떨어진다 */
    var N = 220;
    var geo = new T.BoxGeometry(0.025, 0.34, 0.025);
    var mat = new T.MeshStandardMaterial({ color: '#cfeaff', transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.2, emissive: new T.Color('#4aa8ff'), emissiveIntensity: 0.25 });
    var inst = new T.InstancedMesh(geo, mat, N);
    inst.frustumCulled = false;
    inst.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(inst);
    var P = [];
    for (var pi = 0; pi < N; pi++) {
      P.push({ x: x0 + 0.6 + Math.random() * (L - 1.2), z: (Math.random() - 0.5) * 5.4, y: Math.random() * 4.2, v: 4 + Math.random() * 3 });
    }
    var mm = new T.Matrix4(), vv = new T.Vector3(), qq = new T.Quaternion(), ee = new T.Euler(), ss = new T.Vector3(1, 1, 1);
    var upd = function (dt) {
      for (var i2 = 0; i2 < N; i2++) {
        var p = P[i2];
        p.y -= p.v * dt;
        if (p.y < 0.15) { p.y = 4.1; p.x = x0 + 0.6 + Math.random() * (L - 1.2); p.z = (Math.random() - 0.5) * 5.4; }
        mm.compose(vv.set(p.x, p.y, p.z), qq.identity(), ss);
        inst.setMatrixAt(i2, mm);
      }
      inst.instanceMatrix.needsUpdate = true;
    };
    if (dyn) dyn.water.push(upd);
    /* 물안개 */
    var mist = new T.Sprite(new T.SpriteMaterial({ map: nozzleTexture(), color: 0xa8d8ff, transparent: true, opacity: 0.22, depthWrite: false, blending: T.AdditiveBlending }));
    mist.scale.set(L * 0.9, 4.4, 1); mist.position.set(cx, 2.2, 0);
    g.add(mist);
    return g;
  }

  function mkDynoBooth(mats, g, dyn, x0, x1) {
    var L = x1 - x0, cx = (x0 + x1) / 2;
    var m = new MB('metal'), d = new MB('deck'), lm = new MB('light');
    d.box(L, 0.1, 8.0, '#5d6673', cx, 0.06, 0);
    m.box(L, 1.0, 8.0, '#2a3038', cx, 0.55, 0);
    /* 롤러 4조 */
    for (var i = 0; i < 4; i++) {
      m.cyl(0.26, 0.26, 2.2, 14, '#9aa3ae', cx - 1.3 + (i % 2) * 2.6, 1.02, i < 2 ? 0.82 : -0.82, 0, 0, Math.PI / 2);
      m.cyl(0.10, 0.10, 2.3, 10, '#4a525e', cx - 1.3 + (i % 2) * 2.6, 1.02, i < 2 ? 0.82 : -0.82, 0, 0, Math.PI / 2);
    }
    [-1, 1].forEach(function (sd) {
      m.box(0.2, 2.6, 0.2, '#e8b420', cx + sd * (L / 2 - 0.6), 1.3, 4.0);
      m.box(0.2, 2.6, 0.2, '#e8b420', cx + sd * (L / 2 - 0.6), 1.3, -4.0);
    });
    m.box(L, 0.2, 0.2, '#e8b420', cx, 2.6, 4.0);
    m.box(L, 0.2, 0.2, '#e8b420', cx, 2.6, -4.0);
    lm.box(L - 2, 0.09, 0.3, '#ffffff', cx, 3.4, 0);
    /* 제어 콘솔 + 모니터 */
    m.box(1.4, 1.4, 0.6, '#eef2f7', x1 - 1.2, 0.7, 4.6);
    addMesh(g, m, mats); addMesh(g, d, mats); addMesh(g, lm, mats);
    var scr = new T.Mesh(new T.PlaneGeometry(1.1, 0.7), mats.screenAuto);
    scr.position.set(x1 - 1.2, 1.9, 4.6); g.add(scr);
    dyn.screens.push(scr);
    /* 배기 호스 */
    var hm = new MB('plastic');
    hm.cyl(0.13, 0.13, 3.2, 10, '#3f4a58', cx + 1.6, 2.4, -3.4);
    addMesh(g, hm, mats);
    return g;
  }

  function pdiChapter(scene, mats, dyn, cfg) {
    var g = new T.Group(); scene.add(g);
    var X0 = -132, X1 = 250;
    /* 야드·트랙 바닥 — 건물 밖까지 깔아 둔다 */
    var base = new MB('matte');
    base.add(new T.PlaneGeometry(300, 130), '#8d99a5', M(110, 0.002, 0, -Math.PI / 2, 0, 0));
    addMesh(g, base, mats);
    scene.add(mkGround(mats, { x0: X0, x1: 60 }));
    scene.add(mkWalls(mats, { x0: X0, x1: 56 }));

    var kit = bodyKit(), ak = mkAsmKit(mats);
    var cars = [], cells = [], specs = [], docks = [], rackX = [];
    var i = 0;
    var COLORS = ['#cf3a30', '#2f6fd0', '#eef1f5', '#20293a', '#9aa4b1', '#1f9d55', '#e0a41e', '#7b4bb7'];

    function fullCar(color) {
      var bm = new T.MeshStandardMaterial({ color: color, roughness: 0.22, metalness: 0.72, envMap: mats.metal.envMap, envMapIntensity: 1.15 });
      var cg = new T.Group();
      var pm = new T.Mesh(kit.stages[4].p, bm); cg.add(pm);
      if (kit.stages[4].t) cg.add(new T.Mesh(kit.stages[4].t, mats.metal));
      if (ak.glass) { var gg = new T.Mesh(ak.glass.geometry, ak.glass.material); gg.position.set(-0.05, 1.14, 0); cg.add(gg); }
      if (ak.interior) cg.add(new T.Mesh(ak.interior.geometry, ak.interior.material));
      if (ak.wheels) cg.add(new T.Mesh(ak.wheels.geometry, ak.wheels.material));
      if (ak.head) cg.add(new T.Mesh(ak.head.geometry, ak.head.material));
      if (ak.tail) cg.add(new T.Mesh(ak.tail.geometry, ak.tail.material));
      return { g: cg, mat: bm };
    }

    /* ---------- ① 롤 · 브레이크 다이나모 × 2 ---------- */
    var dy1 = -128, dy2 = -100;
    mkDynoBooth(mats, g, dyn, dy1, dy1 + 22);
    mkDynoBooth(mats, g, dyn, dy2, dy2 + 22);
    mkBanner(mats, scene, dy1 + 11, 'ROLL · BRAKE DYNO', '휠 얼라인먼트 · 제동 시험', '#2f6fb5');
    mkBanner(mats, scene, dy2 + 11, 'DYNO 2', '가속 · 소음 시험', '#2f6fb5');
    var dynoCars = [];
    [dy1 + 11, dy2 + 11].forEach(function (x, i) {
      var c = fullCar(COLORS[i % COLORS.length]);
      c.g.position.set(x, 0.95, 0);
      scene.add(c.g);
      dynoCars.push({ o: c, x: x, ph: i * 3 });
    });
    /* 정렬 로봇 4대 */
    [[dy1 + 4, -2.2], [dy1 + 18, 2.2], [dy2 + 4, -2.2], [dy2 + 18, 2.2]].forEach(function (p, i) {
      specs.push({ x: p[0], z: p[1], ry: p[1] < 0 ? 0 : Math.PI, scale: 1.05, kind: 'weld', tool: 'nut',
        group: 'dyno', rate: 0.08, points: [[p[0], 0.9, p[1] < 0 ? -0.8 : 0.8], [p[0], 0.6, p[1] < 0 ? -0.8 : 0.8], [p[0], 1.2, p[1] < 0 ? -0.8 : 0.8]], weld: [1, 0, 0] });
    });

    /* ---------- ② 헤드램프 에이밍 × 2 ---------- */
    function aimBooth(x0) {
      var L = 18, cx = x0 + L / 2;
      var m = new MB('metal');
      m.box(L, 0.12, 7.4, '#3b434e', cx, 0.06, 0);
      [-1, 1].forEach(function (sd) {
        m.box(L, 3.4, 0.2, '#2a3038', cx, 1.7, sd * 3.7);
        m.box(0.2, 3.4, 7.4, '#2a3038', x0, 1.7, 0);
      });
      m.box(L, 0.2, 7.4, '#22262d', cx, 3.5, 0);
      /* 조준 스크린 */
      m.box(0.12, 2.2, 5.4, '#dfe6ee', x0 + 15, 1.3, 0);
      addMesh(g, m, mats);
      /* 빛줄기 */
      [0.6, -0.6].forEach(function (dz, i) {
        var beam = new T.Mesh(new T.ConeGeometry(1.1, 12, 14, 1, true), new T.MeshBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0.10, depthWrite: false, side: T.DoubleSide }));
        beam.rotation.z = Math.PI / 2; beam.rotation.y = 0;
        beam.position.set(x0 + 8, 0.8, dz);
        g.add(beam);
      });
      var c = fullCar(COLORS[(x0 > 0 ? 3 : 5) % COLORS.length]);
      c.g.position.set(x0 + 6, 0.16, 0);
      scene.add(c.g);
      if (ak.head) { /* 헤드램프 점등 */ }
      return { car: c, x: x0 + 6 };
    }
    var aim1 = aimBooth(-70), aim2 = aimBooth(-48);
    mkBanner(mats, scene, -61, 'HEADLAMP AIMING', '헤드램프 광축 조정', '#e8b420');

    /* ---------- ③ 수밀(샤워) 시험 × 2 ---------- */
    [[-22, 26], [8, 30]].forEach(function (r, i) {
      scene.add(mkWaterBooth(mats, scene, r[0], r[1], dyn));
      var c = fullCar(COLORS[(i + 2) % COLORS.length]);
      c.g.position.set((r[0] + r[1]) / 2, 0.16, 0);
      scene.add(c.g);
      /* 물 맞는 차 위로 물안개 */
    });
    mkBanner(mats, scene, -8, 'WATER LEAK TEST', '수밀 시험 · 실내 누수 확인', '#0ea5e9');

    /* ---------- ④ 주행 테스트 트랙 ---------- */
    var TC = { x: 150, z: 0, R: 62, r: 34, w: 9 };
    function trackPos(u) {
      /* 스타디움 트랙 — 직선 2 + 반원 2 */
      var Ls = (TC.R - TC.r) * 2, Lc = Math.PI * TC.r;
      var total = 2 * Ls + 2 * Lc;
      var d = (((u % 1) + 1) % 1) * total;
      var x, z, hd, cx = TC.x, rr = TC.r;
      if (d < Ls) { x = cx - (TC.R - rr) + d; z = -rr; hd = 0; }
      else if (d < Ls + Lc) {
        var a1 = -Math.PI / 2 + (d - Ls) / Lc * Math.PI;
        x = cx + (TC.R - rr) + Math.cos(a1) * rr; z = Math.sin(a1) * rr; hd = a1 + Math.PI / 2;
      } else if (d < 2 * Ls + Lc) {
        x = cx + (TC.R - rr) - (d - Ls - Lc); z = rr; hd = Math.PI;
      } else {
        var a2 = Math.PI / 2 + (d - 2 * Ls - Lc) / Lc * Math.PI;
        x = cx - (TC.R - rr) + Math.cos(a2) * rr; z = Math.sin(a2) * rr; hd = a2 + Math.PI / 2;
      }
      return { x: x, z: z, hd: hd };
    }
    /* 트랙 노면 — 경로를 따라 띠를 만든다 */
    (function buildTrack() {
      var N = 240, pos = [], idx = [];
      for (var i = 0; i <= N; i++) {
        var p = trackPos(i / N), p2 = trackPos(i / N + 0.001);
        var dx = p2.x - p.x, dz = p2.z - p.z, L2 = Math.hypot(dx, dz) || 1;
        var nx = -dz / L2, nz = dx / L2;
        pos.push(p.x + nx * TC.w / 2, 0.03, p.z + nz * TC.w / 2);
        pos.push(p.x - nx * TC.w / 2, 0.03, p.z - nz * TC.w / 2);
      }
      for (i = 0; i < N; i++) {
        var a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, b, c, b, d, c);
      }
      var geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      var mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color: '#3a4149', roughness: 0.85, metalness: 0.05, envMap: mats.metal.envMap, envMapIntensity: 0.3, side: T.DoubleSide }));
      scene.add(mesh);
      /* 중앙 점선 · 연석 */
      var cm = new MB('markW'), km = new MB('markY');
      for (i = 0; i < 90; i++) {
        var p3 = trackPos(i / 90 + 0.002);
        cm.box(2.4, 0.02, 0.16, '#f2f5f9', p3.x, 0.05, p3.z, 0, -p3.hd, 0);
      }
      for (i = 0; i < 120; i++) {
        var p4 = trackPos(i / 120), p5 = trackPos(i / 120 + 0.002);
        var dx2 = p5.x - p4.x, dz2 = p5.z - p4.z, LL = Math.hypot(dx2, dz2) || 1;
        var nx2 = -dz2 / LL, nz2 = dx2 / LL;
        [-1, 1].forEach(function (sd) {
          km.box(0.9, 0.16, 0.5, i % 2 ? '#e8b420' : '#f2f5f9', p4.x + nx2 * sd * (TC.w / 2 + 0.4), 0.08, p4.z + nz2 * sd * (TC.w / 2 + 0.4), 0, -p4.hd, 0);
        });
      }
      addMesh(g, cm, mats); addMesh(g, km, mats);
      /* 잔디 */
      var gr = new MB('matte');
      gr.box(TC.R * 2 + 30, 0.02, TC.r * 2 + 30, '#3f6b43', TC.x, 0.005, 0);
      addMesh(g, gr, mats);
    })();

    var trackCars = [];
    for (var i = 0; i < 5; i++) {
      var c = fullCar(COLORS[i % COLORS.length]);
      scene.add(c.g);
      trackCars.push({ o: c, u: i / 5, sp: 0.012 + (i % 3) * 0.002 });
    }
    mkBanner(mats, scene, 150, 'TEST TRACK', '주행 · 코너링 · 제동', '#c8402f');

    /* ---------- ⑤ OK 출고 야드 ---------- */
    var ym = new MB('markW');
    ym.add(new T.PlaneGeometry(90, 46), null, M(214, 0.03, 0, -Math.PI / 2, 0, 0));
    addMesh(g, ym, mats);
    var yardCars = [];
    for (i = 0; i < 18; i++) {
      var c2 = fullCar(COLORS[i % COLORS.length]);
      var col = i % 6, row = Math.floor(i / 6);
      c2.g.position.set(180 + col * 6.4, 0.16, -14 + row * 12);
      c2.g.rotation.y = Math.PI / 2;
      scene.add(c2.g);
      yardCars.push(c2);
    }
    /* 카 캐리어 */
    var tr = new MB('metal'), tp = new MB('plastic');
    tp.box(9.0, 1.2, 2.5, '#e8eef6', 208, 2.4, 16);
    tp.box(2.4, 2.0, 2.3, '#2f6fb5', 203, 2.0, 16);
    tp.box(2.2, 1.2, 2.2, '#1b2735', 203, 2.4, 16);
    tr.box(0.12, 1.6, 2.4, '#4a525e', 212, 1.8, 16);
    for (i = 0; i < 4; i++) {
      tr.cyl(0.5, 0.5, 0.3, 12, '#181c22', 204 + i * 1.6, 0.5, 14.7, Math.PI / 2, 0, 0);
      tr.cyl(0.5, 0.5, 0.3, 12, '#181c22', 204 + i * 1.6, 0.5, 17.3, Math.PI / 2, 0, 0);
    }
    addMesh(g, tr, mats); addMesh(g, tp, mats);
    mkBanner(mats, scene, 214, 'OK YARD', '출고 대기 · 선적', '#1f9d55');

    /* ---------- 펜스 · 제어 · 사람 ---------- */
    g.add(mkFence(mats, [
      { x0: dy1 - 2, x1: dy2 + 24, z: -PL.zFence, gaps: [[dy1 - 2, dy1], [dy2 + 24, dy2 + 26]] },
      { x0: -26, x1: 40, z: -PL.zFence, gaps: [[-26, -24], [38, 40]] }
    ]));
    mkControl(mats, g, dyn, dy1 - 3, 6.6, Math.PI);
    mkControl(mats, g, dyn, 4, 6.6, Math.PI);
    mkOpsArea(mats, g, -120, 15.6);

    var fleet = makeFleet(mats, specs, dyn.look);
    dyn.fleets.push(fleet);
    scene.add(fleet.group);
    dyn.fleet = fleet;

    var people = [];
    for (i = 0; i < 8; i++) {
      people.push({ role: 'inspect', x: -120 + i * 22, z: 5.6 + (i % 2) * 0.9, state: 'inspect', ry: Math.PI });
    }
    people.push({ role: 'lead', x: -110, z: 9.4, path: [[-110, 9.4], [-40, 9.4]], speed: 0.4 });
    people.push({ role: 'eng', x: -60, z: 6.3, path: [[-128, 6.3], [40, 6.3]], speed: 0.7 });
    /* 트랙 검사원 · 테스트 드라이버 */
    [[80, -40], [220, -40], [220, 40], [80, 40]].forEach(function (p) {
      people.push({ role: 'inspect', x: p[0], z: p[1], state: 'inspect', ry: Math.PI });
    });
    for (i = 0; i < 6; i++) {
      people.push({ role: 'op', x: 176 + i * 7, z: -8, state: 'work', ry: 0 });
    }
    var crowd = makeCrowd(mats, people);
    dyn.crowds.push(crowd);
    scene.add(crowd.group);

    var flow = makeFlow(scene, mats, dyn, { docks: docks, rackX: rackX, lifts: 1, x0: X0, x1: 60 });
    dyn.flow = flow;

    cells.push({ id: 'dyno', x: dy1, z: 6.2, name: '롤 다이나모', rooms: ['robot', 'factory'], ry: Math.PI });
    cells.push({ id: 'water', x: -8, z: 6.2, name: '수밀 시험 부스', rooms: ['factory', 'quality'], ry: Math.PI });
    cells.push({ id: 'aim', x: -61, z: 6.2, name: '에이밍 부스', rooms: ['quality', 'factory'], ry: Math.PI });

    return {
      cars: cars, cells: cells, flow: flow,
      update: function (t, dt, mode) {
        flow.update(t, dt, mode);
        var sp = mode === 'alarm' ? 0 : (mode === 'teach' ? 0.3 : 1);
        /* 다이나모 — 바퀴가 굴러가듯 차체가 미세하게 떨린다 */
        for (var i = 0; i < dynoCars.length; i++) {
          var dc = dynoCars[i];
          dc.o.g.position.y = 0.95 + Math.sin(t * 18 + dc.ph) * 0.008 * sp;
        }
        /* 트랙 주행 */
        for (i = 0; i < trackCars.length; i++) {
          var tc = trackCars[i];
          tc.u += tc.sp * dt * sp;
          var p = trackPos(tc.u);
          tc.o.g.position.set(p.x, 0.05, p.z);
          tc.o.g.rotation.y = -p.hd;
        }
      },
      audit: function (t) { return flow.audit(t); }
    };
  }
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

  /* ---------- 챕터 진입점 ---------- */
  function carLine(scene, mats, dyn, chapter) {
    if (chapter === 'paint') return paintChapter(scene, mats, dyn, { th: dyn.th, look: dyn.look });
    if (chapter === 'asm') return asmChapter(scene, mats, dyn, { th: dyn.th, look: dyn.look });
    if (chapter === 'pdi') return pdiChapter(scene, mats, dyn, { th: dyn.th, look: dyn.look });
    return bodyChapter(scene, mats, dyn, { th: dyn.th, look: dyn.look, built: dyn.built });
  }

  /* 알람이 뜨는 셀 — 챕터 빌더가 넘겨준 목록을 쓴다(좌표 하드코딩 없음) */
  var CAR_CELLS = { body: [], paint: [], asm: [], pdi: [] };

  /* ---------- 카메라 시점 ---------- */
  var CAR_VIEWS = {
    body: {
      full: { az: 0.70, polar: 0.76, dist: 320, t: [0, 4, 0] },
      z1: { az: 0.88, polar: 0.80, dist: 74, t: [-128, 2.0, 0] },
      z2: { az: 0.86, polar: 0.82, dist: 68, t: [-48, 2.0, 0] },
      z3: { az: 0.86, polar: 0.82, dist: 70, t: [2, 2.0, 0] },
      z4: { az: 0.86, polar: 0.82, dist: 68, t: [66, 2.0, 0] },
      z5: { az: 0.86, polar: 0.82, dist: 68, t: [131, 2.0, 0] },
      pnl: { az: 1.02, polar: 0.94, dist: 46, t: [-270, 2.0, 0] },
      pnl1: { az: 1.58, polar: 1.02, dist: 15.5, t: [-287.8, 1.7, -1.0] },
      marry: { az: 1.05, polar: 0.95, dist: 30, t: [-141, 2.2, -8.6] },
      side: { az: 1.02, polar: 0.92, dist: 32, t: [-46, 2.2, 5.2] },
      detail: { az: 2.10, polar: 1.16, dist: 17, t: [-152, 1.7, -10.5] }
    },
    paint: {
      full: { az: 0.72, polar: 1.02, dist: 168, t: [0, 5.0, 0] },
      z1: { az: 0.82, polar: 1.00, dist: 44, t: [-106, 2.4, 0] },
      z2: { az: 0.82, polar: 1.00, dist: 50, t: [-56, 2.4, 0] },
      z3: { az: 0.82, polar: 1.00, dist: 52, t: [16, 2.4, 0] },
      z4: { az: 0.82, polar: 1.00, dist: 48, t: [90, 2.4, 0] },
      detail: { az: 0.62, polar: 1.16, dist: 16, t: [-70, 2.6, -1.0] }
    },
    asm: {
      full: { az: 0.80, polar: 0.96, dist: 200, t: [0, 5.5, 0] },
      z1: { az: 0.82, polar: 0.94, dist: 52, t: [-100, 2.2, 0] },
      z2: { az: 0.82, polar: 0.94, dist: 46, t: [-18, 2.2, 0] },
      z3: { az: 0.82, polar: 0.94, dist: 50, t: [40, 2.2, 0] },
      z4: { az: 0.82, polar: 0.94, dist: 52, t: [92, 2.2, 0] },
      detail: { az: 0.58, polar: 1.10, dist: 18, t: [-18, 2.0, 0] }
    },
    pdi: {
      full: { az: 0.92, polar: 0.58, dist: 300, t: [60, 6, 0] },
      z1: { az: 0.86, polar: 0.88, dist: 58, t: [-108, 2.2, 0] },
      z2: { az: 0.86, polar: 0.88, dist: 44, t: [-8, 2.2, 0] },
      z3: { az: 0.80, polar: 0.74, dist: 150, t: [150, 4, 0] },
      z4: { az: 0.86, polar: 0.80, dist: 74, t: [212, 2.4, 0] },
      detail: { az: 0.58, polar: 1.08, dist: 19, t: [-110, 2.0, 0] }
    }
  };

  var CAR_CH = {
    body: {
      id: 'body', tag: 'BIW 01',
      hall: { x0: -172, x1: 148, z: 27 }, wallH: 10,
      fog: 0x33404d, fogD: 0.0007,
      floorTint: '#dfe4ea', pit: '#151a21', deck: '#272e38', aisle: '#6b727c',
      wall: '#d7dbe1', wallBase: '#7d858f', wallTrim: '#c2c7ce', glassTint: '#dbeafe',
      pipes: ['#3d6ea8', '#8b939e', '#c9a227'],
      zones: [[-170, -96, '#e8b420'], [-96, -31, '#2563eb'], [-31, 34, '#1f9d55'], [34, 99, '#e07a2c'], [99, 170, '#8b5cf6']],
      signColors: ['#e8b420', '#2f6fb5', '#1f9d55', '#e07a2c', '#8b5cf6'],
      hemi: [0xe8f1ff, 0x2b333d, 0.92], key: [0xfff8ee, 1.62], fill: [0xa9c8ff, 0.55],
      lamps: [[0xffcf9a, 0.7], [0xbfe3ff, 0.6]],
      views: CAR_VIEWS.body,
      props: { fence: false, office: false, racks: false, signs: false, conveyor: false, hazard: false }
    },
    paint: {
      id: 'paint', tag: 'PAINT 02',
      hall: { x0: -128, x1: 128, z: 22 }, wallH: 9,
      fog: 0xdde7f2, fogD: 0.0014,
      floorTint: '#e6ebf1', pit: '#c3ccd7', deck: '#dde5ee', aisle: '#cfd9e4',
      wall: '#eef3f9', wallBase: '#b7c2cf', wallTrim: '#d5dee8', glassTint: '#dceeff',
      pipes: ['#3d9b8f', '#8fb4dd', '#2f6fb5'],
      zones: [[-128, -84, '#2563eb'], [-84, -36, '#0ea5e9'], [-36, 32, '#e07a2c'], [32, 128, '#8b5cf6']],
      signColors: ['#2f6fb5', '#0ea5e9', '#e07a2c', '#8b5cf6'],
      hemi: [0xf2f8ff, 0xcfdae6, 0.98], key: [0xffffff, 1.45], fill: [0xcfe6ff, 0.55],
      lamps: [[0xffe6a8, 0.5], [0xbfe3ff, 0.55]],
      views: CAR_VIEWS.paint,
      props: { fence: false, office: false, racks: false, signs: false, conveyor: false, hazard: false }
    },
    asm: {
      id: 'asm', tag: 'ASSY 03',
      hall: { x0: -124, x1: 124, z: 22 }, wallH: 9,
      fog: 0x0d141a, fogD: 0.0015,
      floorTint: '#dfe6e2', pit: '#141d1a', deck: '#243029', aisle: '#6d7a74',
      wall: '#d6ded9', wallBase: '#79847e', wallTrim: '#bcc6c0', glassTint: '#d7f2e4',
      pipes: ['#2f8f6a', '#8b939e', '#c9a227'],
      zones: [[-124, -34, '#1f9d55'], [-34, 0, '#2f6fb5'], [0, 56, '#8b5cf6'], [56, 124, '#e07a2c']],
      signColors: ['#1f9d55', '#2f6fb5', '#8b5cf6', '#e07a2c'],
      hemi: [0xe8fff4, 0x1b2521, 0.76], key: [0xfff6ea, 1.42], fill: [0xbfe8d4, 0.44],
      lamps: [[0xd9ffe9, 0.46], [0xbff5d8, 0.46]],
      views: CAR_VIEWS.asm,
      props: { fence: false, office: false, racks: false, signs: false, conveyor: false, hazard: false }
    },
    pdi: {
      id: 'pdi', tag: 'PDI 04',
      hall: { x0: -132, x1: 250, z: 46 }, wallH: 8,
      fog: 0x101820, fogD: 0.0011,
      floorTint: '#d8dde4', pit: '#151a21', deck: '#272e38', aisle: '#6b727c',
      wall: '#ddf0e6', wallBase: '#7d8a83', wallTrim: '#c2cdc7', glassTint: '#dbeafe',
      pipes: ['#3d6ea8', '#8b939e', '#c9a227'],
      zones: [[-132, -40, '#2f6fb5'], [-40, 40, '#0ea5e9'], [40, 200, '#c8402f'], [200, 250, '#1f9d55']],
      signColors: ['#2f6fb5', '#0ea5e9', '#c8402f', '#1f9d55'],
      hemi: [0xeaf4ff, 0x1d232b, 0.92], key: [0xfff8ec, 1.5], fill: [0xa9c8ff, 0.5],
      lamps: [[0xffd9a8, 0.4], [0xbfe3ff, 0.4]],
      views: CAR_VIEWS.pdi,
      props: { fence: false, office: false, racks: false, signs: false, conveyor: false, hazard: false }
    }
  };

  /* ---------- 자리(슬롯) — 챕터마다 놓이는 위치가 다르다 ---------- */
  var SLOT_CH = {
    body: {
      bodyR1: [-150, 0, 13.2], bodyR2: [-146.4, 0, 13.2], bodyR3: [-142.8, 0, 13.2],
      paintR1: [-139.2, 0, 13.2], paintR2: [-135.6, 0, 13.2],
      asmR1: [-132.0, 0, 13.2], asmR2: [-128.4, 0, 13.2],
      control: [-124.0, 0, 13.6], bench: [-120.0, 0.98, 15.6], wall: [-120.0, 2.0, 16.9]
    },
    paint: {
      paintR1: [-112, 0, 13.2], paintR2: [-108.4, 0, 13.2],
      bodyR1: [-116, 0, 13.2], bodyR2: [-119.6, 0, 13.2], bodyR3: [-123.2, 0, 13.2],
      asmR1: [-104.8, 0, 13.2], asmR2: [-101.2, 0, 13.2],
      control: [-97, 0, 13.6], bench: [-93, 0.98, 15.6], wall: [-93, 2.0, 16.9]
    },
    asm: {
      asmR1: [-112, 0, 13.2], asmR2: [-108.4, 0, 13.2],
      bodyR1: [-116, 0, 13.2], bodyR2: [-119.6, 0, 13.2], bodyR3: [-123.2, 0, 13.2],
      paintR1: [-104.8, 0, 13.2], paintR2: [-101.2, 0, 13.2],
      control: [-97, 0, 13.6], bench: [-93, 0.98, 15.6], wall: [-93, 2.0, 16.9]
    },
    pdi: {
      bodyR1: [-120, 0, 13.2], bodyR2: [-116.4, 0, 13.2], bodyR3: [-112.8, 0, 13.2],
      paintR1: [-109.2, 0, 13.2], paintR2: [-105.6, 0, 13.2],
      asmR1: [-102.0, 0, 13.2], asmR2: [-98.4, 0, 13.2],
      control: [-94.0, 0, 13.6], bench: [-90.0, 0.98, 15.6], wall: [-90.0, 2.0, 16.9]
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
      fog: 0x0d1219, fogD: 0.0011,
      floorTint: '#e2e6ec', pit: '#151a21', deck: '#272e38', aisle: '#6b727c',
      wall: '#d7dbe1', wallBase: '#7d858f', wallTrim: '#c2c7ce', glassTint: '#dbeafe',
      pipes: ['#3d6ea8', '#8b939e', '#c9a227'],
      zones: [[-11.2, -3.5, '#e8b420'], [-3.3, 2.3, '#2563eb'], [2.5, 11.2, '#1f9d55']],
      signColors: ['#e8b420', '#2f6fb5', '#1f9d55'],
      hemi: [0xdfeaff, 0x1d232b, 0.66], key: [0xfff6ea, 1.42], fill: [0xa9c8ff, 0.42],
      lamps: [[0xffcf9a, 0.5], [0xbfe3ff, 0.42]],
      views: CAR_VIEWS.body,
      /* 자동차 공장은 4개 대공장 챕터(순서대로 해금) — 차체 → 도장 → 의장 → 검차·주행시험 */
      chapters: { body: CAR_CH.body, paint: CAR_CH.paint, asm: CAR_CH.asm, pdi: CAR_CH.pdi },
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
    var H0 = th.hall || { x0: -14.3, x1: 14.3, z: 5.3 };
    var wide = (H0.x1 - H0.x0) > 100;
    var d1 = new T.DirectionalLight(th.key[0], th.key[1]); d1.position.set(wide ? 80 : 16, wide ? 90 : 26, wide ? 60 : 16); scene.add(d1);
    var d2 = new T.DirectionalLight(th.fill[0], th.fill[1]); d2.position.set(wide ? -90 : -20, wide ? 70 : 14, wide ? -60 : -16); scene.add(d2);
    /* 3점 조명 — 키 · 필 · 림(뒤에서 윤곽을 살리는 차가운 하이라이트) */
    var d3 = new T.DirectionalLight(0xdcebff, th.rim == null ? 0.5 : th.rim);
    d3.position.set(wide ? 40 : 8, wide ? 46 : 18, wide ? -120 : -22);
    scene.add(d3);
    var p1 = new T.PointLight(th.lamps[0][0], th.lamps[0][1], wide ? 120 : 30, 2); p1.position.set(H0.x0 + (wide ? 40 : 8), 2.6, -Math.min(H0.z, 20) + 1.4); scene.add(p1);
    var p2 = new T.PointLight(th.lamps[1][0], th.lamps[1][1], wide ? 140 : 34, 2); p2.position.set((H0.x0 + H0.x1) / 2, 3.4, 0); scene.add(p2);
    var alarmLight = new T.PointLight(0xff4433, 0, 40, 2); alarmLight.position.set(-2.0, 3.4, 1.0); scene.add(alarmLight);

    var props = th.props || { fence: true, office: true, racks: true, signs: true, conveyor: true };
    if (!sub) {
      scene.add(makeGround(mats, th));
      scene.add(makeWalls(mats, th));
      if (props.conveyor !== false) scene.add(makeConveyor(mats));
      if (props.fence !== false) scene.add(makeFence(mats));
      if (props.office !== false) scene.add(makeOffice(mats));
      if (props.racks !== false) scene.add(makeRacks(mats));
      if (props.signs !== false) scene.add(makeSigns(mats, th));
    }
    var lineTowers = makeLineTowers(mats);
    if (!sub) scene.add(lineTowers.group);

    var dyn = {
      robots: [], screens: [], towers: [], curtains: [], items: {}, markers: {}, motion: [],
      fleets: [], crowds: [], water: [], flow: null, th: th, look: look || {}, chapter: chapter || '',
      built: clamp(built || 1, 1, 5)
    };
    lineTowers.towers.forEach(function (tw) { dyn.towers.push(tw); });
    dyn.sparks = makeSparks(scene, 1800);
    var pickRoots = [];
    var world = line.build(scene, mats, dyn, chapter);
    if (world && world.cells) CAR_CELLS[chapter] = world.cells;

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
      var lim = biwX0(clamp(built, 1, 5) - 1, built) + BIW_LEN;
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
      var ex = c.x + 0.8, ez = c.z + (c.z >= 0 ? 0.95 : -0.95);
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
      for (var c3 = 0; c3 < dyn.water.length; c3++) dyn.water[c3](dt);
      dyn.sparks.update(dt);
      /* 좌표 분리 감사 — 지게차·사람·로봇 팔이 구역을 넘는지 주기적으로 검사 */
      if (world && world.audit && (auditFrame++ % 20) === 0) {
        try { world.audit(t); } catch (e) { }
      }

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
    var auditFrame = 0;

    return {
      scene: scene, dyn: dyn, pickRoots: pickRoots, setGear: setGear, update: update,
      line: line.id, chapter: chapter, world: world, th: th,
      raiseTrouble: raiseTrouble, clearTrouble: clearTrouble, beacon: function () { return beacon; },
      setTone: function (fn) { rendererTone = fn; },
      setEnvLook: setEnvLook,
      cells: liveCells,
      audit: function () {
        if (world && world.flow) return { checks: world.flow.auditState.checks, violations: world.flow.auditState.violations, list: world.flow.auditState.list };
        return { checks: 0, violations: 0, list: [] };
      },
      setRobotColor: function (hex) { dyn.fleets.forEach(function (f) { f.setColor(hex); }); },
      setActiveFrac: function (f) { dyn.fleets.forEach(function (fl) { fl.setActiveFrac(f); }); },
      stats: function () {
        var robots = 0, active = 0, workers = 0;
        dyn.fleets.forEach(function (f) { robots += f.count; active += f.activeCount(); });
        dyn.crowds.forEach(function (c) { workers += c.count; });
        var s2 = { robots: robots, active: active, workers: workers, cells: liveCells().length };
        if (world && world.marryStats) s2.marry = world.marryStats();
        return s2;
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
  /* 개발용 훅 — 로봇 한 대를 스튜디오에서 굽어 보기 위한 것(앱 화면에는 안 쓰임) */
  window.__WS3KIT = function (hex) { return { kit: buildRobotKit(hex || '#ef6c1a'), RK: RK, TIP: TOOL_TIP }; };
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
  var VIEW_ALIAS = { body: 'z1', paint: 'z2', asm: 'z3', pdi: 'z4', full: 'full' };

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

  /* =====================================================================
     👷 걷어다니기(3인칭 산책 모드) — 안전모 쓴 내 캐릭터
     ---------------------------------------------------------------------
     공장 녹색 보행로(안전 펜스 밖 통로)만 걸어 다닌다. 펜스·설비·지게차
     차선은 막혀 있어 벽에 부딪히면 미끄러지듯 통로를 따라간다.
     카메라는 동물의 숲처럼 캐릭터 뒤 위에서 부드럽게 따라오고, 드래그로
     시야를 돌리고 핀치·휠로 당겨 볼 수 있다.
     ===================================================================== */
  /* =====================================================================
     👷 내 캐릭터 — 둥근 머리·안전모(바이저)·둥근 어깨·조끼·부츠를 갖춘
     깔끔한 현장 엔지니어. 마인크래프트식 각진 블록 인간을 대체한다.
     뼈대: 엉덩이 → 허벅지 → 무릎 → 정강이 → 부츠 / 어깨 → 위팔 → 팔꿈치 → 손
     ===================================================================== */
  function buildEngineer(mats) {
    var g = new T.Group();
    var skin = '#e8b48c', skinD = '#d19a72';
    var vest = '#c9e21f', vestD = '#a9bf18';
    var shirt = '#2f4d86', shirtD = '#263e6d';
    var pants = '#2b3550', pantsD = '#222b42';
    var boot = '#1b1f27', bootHi = '#2f3540', refl = '#e9eef6', helmetC = '#f2b705', helmetD = '#d9a104';

    function sph(mb, r, col, x, y, z, sx, sy, sz) {
      mb.add(new T.SphereGeometry(r, 16, 12), col, M(x, y, z, 0, 0, 0, sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    }
    function cap(mb, r, h, col, x, y, z) {
      mb.add(new T.CylinderGeometry(r, r, h, 16), col, M(x, y, z));
    }

    /* ---------- 다리 (엉덩이 피벗) ---------- */
    var legs = [];
    [-1, 1].forEach(function (sd) {
      var hip = new T.Group();
      hip.position.set(sd * 0.105, 0.92, 0);
      var thigh = new MB('plastic');
      /* 허벅지 — 둥근 사각 기둥 */
      thigh.add(new T.CylinderGeometry(0.085, 0.075, 0.42, 12), pants, M(0, -0.21, 0));
      sph(thigh, 0.088, pants, 0, -0.02, 0, 1, 0.9, 1);
      /* 무릎 패드 */
      sph(thigh, 0.062, pantsD, 0, -0.42, 0.03, 1, 0.8, 0.9);
      /* 정강이 + 부츠 */
      var knee = new T.Group();
      knee.position.set(0, -0.44, 0);
      thigh.box(0.15, 0.16, 0.15, pantsD, 0, 0.0, 0);
      var shin = new MB('plastic');
      shin.add(new T.CylinderGeometry(0.072, 0.062, 0.38, 12), pants, M(0, -0.20, 0));
      /* 안전화 — 앞코가 둥글게 */
      shin.box(0.15, 0.09, 0.30, boot, 0, -0.40, 0.05);
      sph(shin, 0.075, boot, 0, -0.40, 0.19, 1.0, 0.7, 1.2);
      shin.box(0.155, 0.045, 0.10, bootHi, 0, -0.352, -0.04);
      shin.box(0.05, 0.02, 0.24, '#3b434f', 0, -0.442, 0.05);
      addMesh(knee, shin, mats);
      addMesh(hip, thigh, mats);
      hip.add(knee);
      g.add(hip);
      legs.push({ hip: hip, knee: knee, sd: sd });
    });

    /* ---------- 몸통 ---------- */
    var torso = new MB('plastic');
    /* 골반 · 벨트 */
    torso.add(new T.CylinderGeometry(0.155, 0.145, 0.14, 16), pants, M(0, 0.95, 0, 0, 0, 0, 1, 1, 0.72));
    torso.box(0.33, 0.05, 0.24, '#1b2233', 0, 1.02, 0);
    torso.box(0.075, 0.06, 0.03, '#c9d2dc', 0, 1.02, 0.125);
    /* 셔츠 몸통 — 허리에서 어깨로 퍼지는 둥근 몸 */
    torso.add(new T.CylinderGeometry(0.175, 0.145, 0.34, 20), shirt, M(0, 1.20, 0, 0, 0, 0, 1, 1, 0.78));
    sph(torso, 0.172, shirt, 0, 1.355, 0, 1.0, 0.72, 0.8);
    /* 안전 조끼 — 몸을 감싸는 튜브 + 반사띠 2줄 + 앞여밈 */
    torso.add(new T.CylinderGeometry(0.196, 0.182, 0.30, 20, 1, true), vest, M(0, 1.235, 0, 0, 0, 0, 1, 1, 0.80));
    torso.add(new T.CylinderGeometry(0.199, 0.196, 0.040, 20, 1, true), refl, M(0, 1.185, 0, 0, 0, 0, 1, 1, 0.80));
    torso.add(new T.CylinderGeometry(0.192, 0.190, 0.040, 20, 1, true), refl, M(0, 1.300, 0, 0, 0, 0, 1, 1, 0.80));
    torso.box(0.035, 0.30, 0.03, vestD, 0, 1.235, 0.158);
    torso.box(0.035, 0.30, 0.03, vestD, 0, 1.235, -0.158);
    /* 가슴 주머니 · 명찰 */
    torso.box(0.070, 0.048, 0.008, '#e9eef6', -0.072, 1.228, 0.156);
    torso.box(0.078, 0.030, 0.008, '#1b2233', 0.082, 1.288, 0.156);
    /* 어깨 — 둥근 패드 */
    [-1, 1].forEach(function (sd) { sph(torso, 0.072, vestD, sd * 0.178, 1.352, 0, 1, 0.9, 0.95); });
    addMesh(g, torso, mats);

    /* ---------- 팔 (어깨 피벗) ---------- */
    var arms = [];
    [-1, 1].forEach(function (sd) {
      var sh = new T.Group();
      sh.position.set(sd * 0.196, 1.352, 0);
      var upper = new MB('plastic');
      upper.add(new T.CylinderGeometry(0.068, 0.060, 0.26, 12), shirt, M(0, -0.14, 0));
      sph(upper, 0.07, vestD, 0, -0.01, 0, 0.95, 0.85, 0.95);
      upper.box(0.115, 0.10, 0.115, vest, 0, -0.06, 0);
      var elbow = new T.Group();
      elbow.position.set(0, -0.27, 0);
      var fore = new MB('plastic');
      fore.add(new T.CylinderGeometry(0.055, 0.048, 0.24, 12), skin, M(0, -0.12, 0));
      fore.box(0.09, 0.05, 0.09, shirtD, 0, -0.005, 0);
      /* 장갑 — 둥근 주먹 */
      sph(fore, 0.062, '#2b3138', 0, -0.26, 0.005, 1, 0.95, 1.05);
      sph(fore, 0.045, '#3a424c', 0, -0.27, 0.05, 1, 0.8, 0.8);
      addMesh(elbow, fore, mats);
      addMesh(sh, upper, mats);
      sh.add(elbow);
      g.add(sh);
      arms.push({ shoulder: sh, elbow: elbow, sd: sd });
    });

    /* ---------- 목 · 머리 · 안전모 ---------- */
    var headG = new T.Group();
    headG.position.set(0, 1.42, 0);
    var hd = new MB('plastic');
    hd.add(new T.CylinderGeometry(0.052, 0.058, 0.08, 12), skinD, M(0, 0.03, 0));
    sph(hd, 0.126, skin, 0, 0.148, 0, 1, 1.02, 0.96);          /* 둥근 머리 */
    sph(hd, 0.03, skinD, -0.118, 0.145, 0, 1, 1.2, 0.8);        /* 귀 */
    sph(hd, 0.03, skinD, 0.118, 0.145, 0, 1, 1.2, 0.8);
    /* 눈·눈썹 */
    [-1, 1].forEach(function (sd) {
      hd.add(new T.SphereGeometry(0.016, 10, 8), '#2b2119', M(sd * 0.045, 0.155, 0.108, 0, 0, 0, 1, 1.2, 0.6));
      hd.box(0.038, 0.010, 0.012, '#3b2b22', sd * 0.045, 0.183, 0.108);
    });
    hd.box(0.028, 0.012, 0.012, '#b5765c', 0, 0.118, 0.112);    /* 입 */
    /* 안전모 — 둥근 캡 + 앞챙 + 턱끈 */
    hd.add(new T.SphereGeometry(0.132, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), helmetC, M(0, 0.175, 0, 0, 0, 0, 1, 1.06, 1));
    hd.add(new T.CylinderGeometry(0.133, 0.138, 0.022, 20), helmetD, M(0, 0.178, 0));
    hd.box(0.17, 0.022, 0.10, helmetD, 0, 0.176, 0.125);        /* 앞챙 */
    hd.box(0.045, 0.030, 0.155, helmetD, 0, 0.262, 0);          /* 크라운 리브 */
    hd.box(0.155, 0.030, 0.030, '#2f353d', 0, 0.198, 0.098);     /* 바이저(고글) — 이마 위 */
    hd.box(0.165, 0.012, 0.034, '#4a525c', 0, 0.218, 0.096);
    hd.box(0.012, 0.09, 0.012, '#3b2b22', -0.10, 0.115, 0.05);  /* 턱끈 */
    hd.box(0.012, 0.09, 0.012, '#3b2b22', 0.10, 0.115, 0.05);
    /* 무전기 · 헤드셋 마이크 */
    hd.box(0.04, 0.07, 0.03, '#22262b', 0.155, 0.10, 0.02);
    hd.add(new T.CylinderGeometry(0.006, 0.006, 0.10, 6), '#22262b', M(0.09, 0.10, 0.10, 0.5, 0, 0.4));
    addMesh(headG, hd, mats);
    g.add(headG);

    g.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    return { group: g, legs: legs, arms: arms, head: headG };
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
    var camera = new T.PerspectiveCamera(38, 1, 0.4, 1400);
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

    /* 장면을 걷어낼 때 지오메트리만 버린다 — 재질은 태그별로 캐시해 다시 쓴다 */
    function disposeScene(f) {
      f.scene.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.isInstancedMesh && o.dispose) o.dispose();
      });
    }

    function gearNow() {
      var g = {};
      for (var s in factory.dyn.items) g[s] = factory.dyn.items[s].id;
      return g;
    }

    /* 라인 전환 — 장면만 갈아 끼운다(렌더러·환경맵·카메라는 그대로) */
    /* 새 장면을 먼저 짓고, 성공했을 때만 옛 장면을 걷어낸다(짓다 실패해도 화면 유지) */
    function rebuild(nextLine, nextChapter, nextBuilt) {
      var g = gearNow();
      var nm = getMats(renderer, LINES[nextLine].tag);
      var nf;
      try { nf = makeFactory(nm, {}, nextLine, nextChapter, look, nextBuilt); }
      catch (e) {
        window.FQB3D.err = String(e) + ' @ build ' + nextLine + '/' + nextChapter +
          (e && e.stack ? ' | ' + String(e.stack).split('\n').slice(0, 4).join(' | ') : '');
        if (window.console) console.warn('[3D build]', e);
        return false;
      }
      var old = factory;
      factory = nf; mats = nm; lineId = nextLine; chapter = nextChapter; built = nextBuilt;
      scene = nf.scene;
      nf.setEnvLook(look.env);
      nf.setActiveFrac(look.activeFrac);
      nf.setGear(g);
      setMode(mode);
      if (troubleCell) nf.raiseTrouble(troubleCell);
      if (walker) { nf.scene.add(walker.group); }
      if (WALK.on) {
        var wsp = walkSpawn();
        WALK.x = wsp[0]; WALK.z = wsp[1]; WALK.yaw = wsp[2]; WALK.speed = 0;
        walker.group.position.set(WALK.x, 0, WALK.z);
        want.target.set(WALK.x, 1.52, WALK.z);
        cam.target.set(WALK.x, 1.52, WALK.z);
      }
      if (old && old !== nf) disposeScene(old);
      api.view('full');
      return true;
    }
    function setLine(id) {
      id = LINES[id] ? id : 'car';
      if (id === lineId) return lineId;
      var nc = LINES[id].chapters ? 'body' : '';
      var nb = LINES[id].chapters ? Math.max(1, built) : 1;
      rebuild(id, nc, nb);
      return lineId;
    }
    function setChapter(id) {
      var L = LINES[lineId];
      if (!L.chapters) return chapter;
      id = L.chapters[id] ? id : 'body';
      if (id === chapter) return chapter;
      rebuild(lineId, id, built);
      return chapter;
    }
    var troubleCell = null;
    /* ---------------- 걷어다니기(3인칭 산책 모드) ---------------- */
    var walker = null;
    var WALK = {
      on: false, x: 0, z: 0, yaw: Math.PI, speed: 0, phase: 0,
      joy: { x: 0, y: 0 }, keys: { f: 0, b: 0, l: 0, r: 0 },
      nearId: '', nearName: '', nearT: 0, idle: 0
    };
    function angDiff(a, b) {
      var d = (b - a) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      return d;
    }
    function walkerNow() {
      if (walker) return walker;
      walker = buildEngineer(mats);
      var sh = blob(1.05, 0.9, 0.44);
      sh.position.y = 0.015;
      walker.group.add(sh);
      walker.group.visible = false;
      walker.group.traverse(function (o) { if (o.isMesh) o.frustumCulled = false; });
      factory.scene.add(walker.group);
      return walker;
    }
    function walkZones() {
      var zs = [], h;
      if (lineId === 'car' && chapter === 'body') {
        zs.push([-297.5, 146, 8.0, 20.4]);
        zs.push([-297.5, 146, -20.4, -8.0]);
        zs.push([132, 146, -20.4, 20.4]);
        zs.push([-297.5, -284, -20.4, 20.4]);
        /* PNL 라인 안쪽 보행로 — 게이트로 들어가 로봇 옆을 걸어 볼 수 있다 */
        zs.push([PNL.x0 - 2, PNL.outX + 6, 5.6, 7.3]);
        zs.push([PNL.x0 - 2, PNL.outX + 6, -7.3, -5.6]);
        zs.push([PNL.x0 + 1.0, PNL.x0 + 3.6, 6.8, 8.4]);
        zs.push([PNL.x0 + 1.0, PNL.x0 + 3.6, -8.4, -6.8]);
        return zs;
      }
      var L = LINES[lineId], C = (L.chapters && L.chapters[chapter]) || L;
      h = C.hall || { x0: -14.3, x1: 14.3, z: 8 };
      zs.push([h.x0 + 2, h.x1 - 2, 7.0, h.z - 1.6]);
      zs.push([h.x0 + 2, h.x1 - 2, -h.z + 1.6, -7.0]);
      zs.push([h.x0 + 2, h.x0 + 13, -h.z + 1.6, h.z - 1.6]);
      zs.push([h.x1 - 13, h.x1 - 2, -h.z + 1.6, h.z - 1.6]);
      return zs;
    }
    function walkBlocks() {
      var b = [];
      if (lineId === 'car' && chapter === 'body') {
        b.push([-66, -30, 7.5, 16.2], [6, 22, 7.5, 16.2], [28, 97, 7.5, 16.2]);
        b.push([-164, -129.5, -18.2, -7.5], [-66, -30, -18.2, -7.5], [-9, 4, -15.5, -7.5], [100, 126, -15.5, -7.5]);
        b.push([PNL.x0 - 3, PNL.outX + 5, -5.5, 5.5]);
        b.push([-168, -150, -10.1, -8.8], [-20, -2, -10.1, -8.8], [46, 62, -10.1, -8.8], [PNL.x0 + 2, PNL.x0 + 11, -10.3, -8.9]);
        for (var li = 0; li < 5; li++) {
          var lx1b = biwX0(li) + BIW_LEN;
          b.push([lx1b - 17.0, lx1b - 7.0, 15.8, 21.2]);
        }
        return b;
      }
      var L = LINES[lineId], C = (L.chapters && L.chapters[chapter]) || L;
      var h = C.hall || { x0: -14.3, x1: 14.3, z: 8 };
      b.push([h.x0, h.x1, -7.2, 7.2]);
      return b;
    }
    function walkFree(x, z) {
      var m = 0.45, zs = walkZones(), bs = walkBlocks(), i, ok = false;
      for (i = 0; i < zs.length; i++) {
        var r = zs[i];
        if (x > r[0] + m && x < r[1] - m && z > r[2] + m && z < r[3] - m) { ok = true; break; }
      }
      if (!ok) return false;
      for (i = 0; i < bs.length; i++) {
        var q = bs[i];
        if (x > q[0] - m && x < q[1] + m && z > q[2] - m && z < q[3] + m) return false;
      }
      return true;
    }
    function walkSpawn() {
      var zs = walkZones();
      var tx = want.target.x, tz = want.target.z;
      var best = null, bd = 1e9;
      for (var i = 0; i < zs.length; i++) {
        var r = zs[i];
        var cx = clamp(tx, r[0] + 1.2, r[1] - 1.2);
        var cz = clamp(tz, r[2] + 1.2, r[3] - 1.2);
        if (!walkFree(cx, cz)) {
          cz = (r[2] + r[3]) / 2;
          if (!walkFree(cx, cz)) cx = clamp(cx, r[0] + 1.4, r[1] - 1.4);
        }
        var d = Math.hypot(cx - tx, cz - tz);
        if (walkFree(cx, cz) && d < bd) { bd = d; best = [cx, cz]; }
      }
      if (!best) {
        var z0 = zs[0];
        best = [(z0[0] + z0[1]) / 2, (z0[2] + z0[3]) / 2];
      }
      /* 통로가 길게 뻗은 축을 바라보게 — 라인을 따라 시원하게 펼쳐진다 */
      var yaw;
      var zi = -1, zd = 1e9;
      for (var j = 0; j < zs.length; j++) {
        var r2 = zs[j];
        if (best[0] > r2[0] && best[0] < r2[1] && best[1] > r2[2] && best[1] < r2[3]) {
          var dd = Math.abs((r2[0] + r2[1]) / 2 - best[0]) + Math.abs((r2[2] + r2[3]) / 2 - best[1]);
          if (dd < zd) { zd = dd; zi = j; }
        }
      }
      var zr = zi >= 0 ? zs[zi] : zs[0];
      if ((zr[1] - zr[0]) > (zr[3] - zr[2]) * 1.6) {
        yaw = best[0] < (zr[0] + zr[1]) / 2 ? Math.PI / 2 : -Math.PI / 2;
        if (Math.abs(want.target.x - best[0]) > 6) yaw = want.target.x > best[0] ? Math.PI / 2 : -Math.PI / 2;
      } else {
        yaw = best[1] >= 0 ? Math.PI : 0;
      }
      /* 그 방향으로 한 걸음도 못 나가면 돌아선다(벽·펜스 앞에서 시작하지 않게) */
      function stepFree(y2) {
        return walkFree(best[0] + Math.sin(y2) * 1.1, best[1] + Math.cos(y2) * 1.1);
      }
      if (!stepFree(yaw)) {
        if (stepFree(yaw + Math.PI)) yaw = yaw + Math.PI;
        else if (stepFree(Math.PI / 2)) yaw = Math.PI / 2;
        else if (stepFree(-Math.PI / 2)) yaw = -Math.PI / 2;
      }
      return [best[0], best[1], yaw];
    }
    function walkStep(dt) {
      if (!WALK.on) return;
      var w = walkerNow();
      var fx = -Math.sin(want.az), fz = -Math.cos(want.az);
      var rx = -Math.cos(want.az), rz = Math.sin(want.az);
      var ix = (WALK.keys.r ? 1 : 0) - (WALK.keys.l ? 1 : 0) + WALK.joy.x;
      var iz = (WALK.keys.f ? 1 : 0) - (WALK.keys.b ? 1 : 0) - WALK.joy.y;
      var mag = Math.hypot(ix, iz);
      if (mag > 1) { ix /= mag; iz /= mag; mag = 1; }
      var wantSpd = 3.1 * mag;
      WALK.speed += (wantSpd - WALK.speed) * (1 - Math.exp(-dt * 6.5));
      if (mag > 0.08) {
        var dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
        var yy = Math.atan2(dx, dz);
        WALK.yaw += clamp(angDiff(WALK.yaw, yy), -dt * 5.2, dt * 5.2);
        WALK.idle = 0;
      } else WALK.idle += dt;
      if (WALK.speed > 0.06) {
        var dist = WALK.speed * dt;
        var nst = Math.max(1, Math.min(5, Math.ceil(dist / 0.28)));
        var sd = dist / nst;
        for (var si = 0; si < nst; si++) {
          var mvx = Math.sin(WALK.yaw) * sd, mvz = Math.cos(WALK.yaw) * sd;
          var nx = WALK.x + mvx, nz = WALK.z + mvz;
          if (walkFree(nx, nz)) { WALK.x = nx; WALK.z = nz; }
          else if (walkFree(nx, WALK.z)) { WALK.x = nx; }
          else if (walkFree(WALK.x, nz)) { WALK.z = nz; }
          else break;
        }
        WALK.phase += dist * 2.6;
      } else WALK.phase += dt * 0.8;
      /* 자연스러운 걷기 — 골반 스윙 · 무릎 굽힘 · 팔꿈치 스윙 · 상하 바운스 */
      var amp = Math.min(0.62, WALK.speed * 0.17);
      var p0 = WALK.phase;
      for (var li = 0; li < w.legs.length; li++) {
        var L = w.legs[li], ph = p0 + (L.sd > 0 ? Math.PI : 0);
        var hipr = Math.sin(ph) * amp;
        L.hip.rotation.x = hipr;
        /* 뒤로 차는 다리는 무릎이 굽고, 앞으로 디디는 다리는 펴진다 */
        L.knee.rotation.x = Math.max(0, -Math.sin(ph - 0.55)) * amp * 1.5 + 0.06;
        L.hip.rotation.z = L.sd * 0.02;
      }
      for (var ai = 0; ai < w.arms.length; ai++) {
        var A = w.arms[ai], ap = p0 + (A.sd > 0 ? 0 : Math.PI);
        A.shoulder.rotation.x = -Math.sin(ap) * amp * 0.78;
        A.shoulder.rotation.z = A.sd * (0.12 + Math.min(0.06, WALK.speed * 0.015));
        A.elbow.rotation.x = 0.18 + Math.max(0, Math.sin(ap)) * amp * 0.65;
      }
      var bob = Math.abs(Math.cos(p0)) * 0.035 * Math.min(1, WALK.speed / 3);
      w.group.position.set(WALK.x, bob, WALK.z);
      w.group.rotation.y = WALK.yaw;
      /* 걸을 때는 몸을 살짝 앞으로 — 정지하면 바로 선다 */
      w.group.rotation.x = -Math.min(0.06, WALK.speed * 0.016);
      want.target.set(WALK.x, 1.52, WALK.z);
      want.dist = clamp(want.dist, 2.6, 18);
      want.polar = clamp(want.polar, 0.55, 1.46);
      if (WALK.idle > 1.1) want.az += clamp(angDiff(want.az, WALK.yaw + Math.PI), -dt * 1.1, dt * 1.1);
      WALK.nearT -= dt;
      if (WALK.nearT <= 0) {
        WALK.nearT = 0.35;
        var cs = [];
        try { cs = factory.cells ? (factory.cells() || []) : []; } catch (e) { cs = []; }
        var best = null, bd = 14;
        for (var i = 0; i < cs.length; i++) {
          var c = cs[i];
          if (!c || c.x == null) continue;
          var d2 = Math.hypot(c.x - WALK.x, c.z - WALK.z);
          if (d2 < bd) { bd = d2; best = c; }
        }
        var id = best ? best.id : '';
        if (id !== WALK.nearId) {
          WALK.nearId = id;
          WALK.nearName = best ? best.name : '';
          if (cfg.onNear) {
            try { cfg.onNear(best ? { id: id, name: best.name, x: best.x, z: best.z, dist: Math.round(bd * 10) / 10 } : null); }
            catch (e) { }
          }
        }
      }
    }
    function walkKeys(on) {
      if (on) {
        window.addEventListener('keydown', onKeyDown, false);
        window.addEventListener('keyup', onKeyUp, false);
      } else {
        window.removeEventListener('keydown', onKeyDown, false);
        window.removeEventListener('keyup', onKeyUp, false);
        WALK.keys.f = WALK.keys.b = WALK.keys.l = WALK.keys.r = 0;
        WALK.joy.x = WALK.joy.y = 0;
      }
    }
    function onKeyDown(e) {
      if (!WALK.on) return;
      var k = e.key.toLowerCase(), used = true;
      if (k === 'w' || k === 'arrowup') WALK.keys.f = 1;
      else if (k === 's' || k === 'arrowdown') WALK.keys.b = 1;
      else if (k === 'a' || k === 'arrowleft') WALK.keys.l = 1;
      else if (k === 'd' || k === 'arrowright') WALK.keys.r = 1;
      else used = false;
      if (used && e.preventDefault) e.preventDefault();
    }
    function onKeyUp(e) {
      if (!WALK.on) return;
      var k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') WALK.keys.f = 0;
      else if (k === 's' || k === 'arrowdown') WALK.keys.b = 0;
      else if (k === 'a' || k === 'arrowleft') WALK.keys.l = 0;
      else if (k === 'd' || k === 'arrowright') WALK.keys.r = 0;
    }
    function setWalk(on) {
      on = !!on;
      if (on === WALK.on) return WALK.on;
      WALK.on = on;
      var w = walkerNow();
      w.group.visible = on;
      if (on) {
        var sp = walkSpawn();
        WALK.x = sp[0]; WALK.z = sp[1]; WALK.yaw = sp[2];
        WALK.speed = 0; WALK.idle = 0; WALK.nearId = ''; WALK.nearT = 0;
        w.group.position.set(WALK.x, 0, WALK.z);
        w.group.rotation.y = WALK.yaw;
        want.az = WALK.yaw + Math.PI;
        want.polar = 1.34;
        want.dist = 7.6;
        want.target.set(WALK.x, 1.52, WALK.z);
        cam.az = want.az; cam.polar = want.polar; cam.dist = want.dist;
        cam.target.set(WALK.x, 1.52, WALK.z);
        camera.fov = 60; camera.updateProjectionMatrix();
        walkKeys(true);
        if (cfg.onWalk) { try { cfg.onWalk(true); } catch (e) { } }
      } else {
        walkKeys(false);
        camera.fov = camera.aspect > 1.02 ? 50 : 52; camera.updateProjectionMatrix();
        if (cfg.onWalk) { try { cfg.onWalk(false); } catch (e) { } }
        if (cfg.onNear) { try { cfg.onNear(null); } catch (e) { } }
        api.view(api.viewKey || 'full');
      }
      return WALK.on;
    }


    function loop(now) {
      raf = requestAnimationFrame(loop);
      var raw = last ? (now - last) / 1000 : 0.016;
      var dt = Math.min(0.05, raw);
      last = now;
      t0 += dt;
      /* 걷기는 실제 경과 시간으로 — 느린 기기에서도 발이 땅에 붙는다 */
      try { walkStep(Math.min(0.2, raw)); } catch (e) { }
      applyCamera(dt);
      try { factory.update(t0, dt, mode); }
      catch (e) {
        if (!window.FQB3D.updErr) { window.FQB3D.updErr = String(e) + ' @ ' + (e && e.stack ? String(e.stack).split('\n').slice(0, 4).join(' | ') : ''); }
      }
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
          want.dist = clamp(want.dist * (pinch / d), 5, 620);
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
    /* 캔버스 좌표(CSS px) → 레이캐스트 → 설비/자리 선택. 탭과 테스트 훅이 같은 경로를 쓴다. */
    var tapDbg = { calls: 0, hits: 0, last: '' };
    function pickAt(px, py, w, h) {
      tapDbg.calls++;
      ndc.x = (px / w) * 2 - 1;
      ndc.y = -(py / h) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      var roots = factory.pickRoots.slice();
      var bc = factory.beacon();
      if (bc && bc.group.visible) roots.push(bc.group);
      var hits = raycaster.intersectObjects(roots, true);
      tapDbg.hits = hits.length;
      tapDbg.last = hits.length ? String(hits[0].object.type) : '';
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
    function onUp(e) {
      if (!pointers[e.pointerId]) { pointers = {}; drag = null; pinch = null; return; }
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) pinch = null;
      var was = drag;
      drag = null;
      if (!was || was.moved > 9 || Date.now() - was.t > 550) return;
      var p = localXY(e);
      pickAt(p.x, p.y, p.w, p.h);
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
      want.dist = clamp(want.dist * (1 + (e.deltaY > 0 ? 0.08 : -0.08)), 5, 620);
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
        var x0 = -172, x1 = biwX0(clamp(built, 1, 5) - 1) + BIW_LEN + 2;
        var span = x1 - x0;
        return { az: v.az, polar: v.polar, dist: Math.max(40, span * 0.62), t: [(x0 + x1) / 2, Math.max(5, span * 0.028), 0] };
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
        rebuild(lineId, chapter, n);
        return built;
      },
      built: function () { return built; },
      view: function (key) {
        key = VIEW_ALIAS[key] || key;
        api.viewKey = key;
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
      zoom: function (f) { want.dist = clamp(want.dist * f, 5, 620); },
      camState: function () {
        return { az: cam.az, polar: cam.polar, dist: cam.dist, t: [cam.target.x, cam.target.y, cam.target.z],
                 wantDist: want.dist, pos: [camera.position.x, camera.position.y, camera.position.z] };
      },
      pop: function (slot) {
        var it = factory.dyn.items[slot];
        if (it) { it.g.userData.popT = 1; if (it.g.userData.robot) it.g.userData.robot.cycle(); }
      },
      /* 걷어다니기(3인칭 산책) */
      setWalk: setWalk,
      walk: function () { return WALK.on; },
      walkInput: function (x, y) {
        WALK.joy.x = clamp(Number(x) || 0, -1, 1);
        WALK.joy.y = clamp(Number(y) || 0, -1, 1);
      },
      walkState: function () {
        return {
          on: WALK.on, x: Math.round(WALK.x * 10) / 10, z: Math.round(WALK.z * 10) / 10,
          speed: Math.round(WALK.speed * 100) / 100, near: WALK.nearId, nearName: WALK.nearName,
          free: walkFree(WALK.x, WALK.z)
        };
      },
      walkPlace: function (x, z) {
        if (walkFree(x, z)) { WALK.x = x; WALK.z = z; WALK.nearT = 0; return true; }
        return false;
      },
      /* 알람 셀 — 보전 출동 연출 */
      trouble: function (cellId) {
        var c = factory.raiseTrouble(cellId || null);
        troubleCell = c;
        return c;
      },
      clearTrouble: function () { troubleCell = null; factory.clearTrouble(); },
      cells: function () { return factory.cells ? factory.cells() : []; },
      audit: function () { return factory.audit ? factory.audit() : { checks: 0, violations: 0, list: [] }; },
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
      dbg: function () {
        var b = new T.Box3().setFromObject(factory.scene);
        return {
          cam: [Math.round(camera.position.x), Math.round(camera.position.y), Math.round(camera.position.z)],
          tgt: [Math.round(want.target.x), Math.round(want.target.y), Math.round(want.target.z)],
          dist: Math.round(cam.dist), children: factory.scene.children.length,
          box: [b.min.toArray().map(Math.round), b.max.toArray().map(Math.round)],
          info: renderer.info.render, updErr: window.FQB3D.updErr || ''
        };
      },
      /* 테스트·점검용 — 캐진스 CSS 좌표를 탭으로 처리한다(사용자 탭과 같은 경로) */
      tapAt: function (x, y) {
        pickAt(x, y, canvas.clientWidth, canvas.clientHeight);
        return tapDbg;
      },
      tapDbg: function () { return tapDbg; },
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
      var cam = new T.PerspectiveCamera(40, 680 / 452, 0.4, 1400);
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
    mount: function (canvas, cfg) {
      try { return mount(canvas, cfg); }
      catch (e) {
        window.FQB3D.err = String(e) + ' @ ' + (e && e.stack ? String(e.stack).split('\n').slice(0, 5).join(' | ') : '');
        if (window.console) console.warn('[3D]', e);
        return null;
      }
    },
    snapshot: snapshot,
    lines: LINES,
    slots: SLOT_DEF,
    robotItems: ROBOT_KIND
  };
})();
