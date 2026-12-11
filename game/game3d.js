/* =============================================================================
   스마트 팩토리 타이쿤 — 3D 공장 엔진 (Kroong Studio)
   -----------------------------------------------------------------------------
   · 6축 로봇(테이퍼 암·구 관절·드레스팩 튜브) 과 실제 차체 실루엣(Extrude+bevel)
   · PBR 재질(로봇 도장 / 금속 지그 / 고무 케이블 / 에폭시 바닥) + 소프트 섀도
   · 오빗/쿼터뷰 ↔ 동물의 숲식 워킹 모드(카메라 기준 이동 · 벽 미끄러짐)
   ============================================================================= */
(function () {
  'use strict';
  var T = window.THREE;
  if (!T) { window.SF3D = { available: false }; return; }
  var PI = Math.PI;

  /* ---------------------------------------------------------------- 유틸 */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function angDiff(a, b) { var d = b - a; while (d > PI) d -= PI * 2; while (d < -PI) d += PI * 2; return d; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  var _o = new T.Object3D();
  function M(x, y, z, rx, ry, rz, sx, sy, sz) {
    _o.position.set(x || 0, y || 0, z || 0);
    _o.rotation.set(rx || 0, ry || 0, rz || 0);
    _o.scale.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    _o.updateMatrix();
    return _o.matrix.clone();
  }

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
      if (g.attributes.color) col.set(g.attributes.color.array, o * 3);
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

  /* 정점 색을 구워 한 재질로 합치는 빌더 — 그리기 호출을 아낀다 */
  function MB(key) { this.g = []; this.k = key || 'metal'; }
  MB.prototype.add = function (geo, color, m) {
    var g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g.applyMatrix4(m);
    var n = g.attributes.position.count, arr = new Float32Array(n * 3);
    var c = new T.Color(color == null ? '#ffffff' : color);
    if (c.convertSRGBToLinear) c.convertSRGBToLinear();
    for (var i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new T.BufferAttribute(arr, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    this.g.push(g);
    return this;
  };
  MB.prototype.box = function (w, h, d, col, x, y, z, rx, ry, rz) {
    return this.add(new T.BoxGeometry(w, h, d), col, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.cyl = function (rt, rb, h, seg, col, x, y, z, rx, ry, rz) {
    return this.add(new T.CylinderGeometry(rt, rb, h, seg || 18), col, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.sph = function (r, col, x, y, z, sx, sy, sz, seg) {
    return this.add(new T.SphereGeometry(r, seg || 16, Math.max(8, (seg || 16) - 4)), col, M(x, y, z, 0, 0, 0, sx, sy, sz));
  };
  MB.prototype.cap = function (r, len, col, x, y, z, rx, ry, rz) {
    return this.add(new T.CapsuleGeometry(r, len, 6, 14), col, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.cone = function (r, h, seg, col, x, y, z, rx, ry, rz) {
    return this.add(new T.ConeGeometry(r, h, seg || 16), col, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.torus = function (r, tube, col, x, y, z, rx, ry, rz, arc) {
    return this.add(new T.TorusGeometry(r, tube, 10, 22, arc == null ? PI * 2 : arc), col, M(x, y, z, rx, ry, rz));
  };
  MB.prototype.tube = function (pts, r, col, seg, rad) {
    var v = [];
    for (var i = 0; i < pts.length; i++) v.push(new T.Vector3(pts[i][0], pts[i][1], pts[i][2]));
    var curve = new T.CatmullRomCurve3(v);
    return this.add(new T.TubeGeometry(curve, seg || 22, r, rad || 8, false), col, null);
  };
  MB.prototype.extrude = function (shape, opt, col, m) {
    var g = new T.ExtrudeGeometry(shape, opt);
    return this.add(g, col, m || null);
  };
  MB.prototype.build = function (mats, opts) {
    if (!this.g.length) return null;
    var geo = mergeGeoms(this.g);
    var mesh = new T.Mesh(geo, mats[this.k] || mats.metal);
    if (opts && opts.shadow !== false) { mesh.castShadow = true; mesh.receiveShadow = true; }
    mesh.matrixAutoUpdate = false;
    return mesh;
  };

  function addMesh(group, mb, mats, opts) {
    var m = mb.build(mats, opts);
    if (m) group.add(m);
    return m;
  }

  /* ---------------------------------------------------------------- 팔레트 */
  var C = {
    floor: '#3c4553', floorSeam: '#2b323c',
    wall: '#4a5568', wallHi: '#68758c', ceil: '#232a36',
    steel: '#9aa6b6', steelD: '#5d6878', steelL: '#cfd8e4',
    dark: '#252b34', darker: '#161a21', black: '#0d1015',
    orange: '#f4761f', orangeD: '#c25510',
    yellow: '#e8b420', blue: '#2b6fd6', red: '#d9382c', green: '#1f9d55',
    body: '#dfe5ee', bodyD: '#b9c2ce',
    rubber: '#1b1f26', glass: '#9ec6e8', gold: '#d3a02a'
  };

  /* ---------------------------------------------------------------- 텍스처 */
  function cv(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function tex(canvas, rx, ry) {
    var t = new T.CanvasTexture(canvas);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if (rx) t.repeat.set(rx, ry || rx);
    t.anisotropy = 4;
    try { if (T.sRGBEncoding != null) t.encoding = T.sRGBEncoding; } catch (e) { }
    return t;
  }

  function floorTexture() {
    var c = cv(512, 512), x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 512, 512);
    g.addColorStop(0, '#5a6473'); g.addColorStop(0.5, '#4c5665'); g.addColorStop(1, '#525c6b');
    x.fillStyle = g; x.fillRect(0, 0, 512, 512);
    /* 에폭시 반점 */
    for (var i = 0; i < 2600; i++) {
      var a = Math.random() * 0.06;
      x.fillStyle = (Math.random() < 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + a + ')';
      var s = Math.random() * 5 + 1;
      x.fillRect(Math.random() * 512, Math.random() * 512, s, s);
    }
    /* 타일 이음새 */
    x.strokeStyle = 'rgba(20,26,34,.55)'; x.lineWidth = 2;
    for (var k = 0; k <= 512; k += 128) {
      x.beginPath(); x.moveTo(k, 0); x.lineTo(k, 512); x.stroke();
      x.beginPath(); x.moveTo(0, k); x.lineTo(512, k); x.stroke();
    }
    x.strokeStyle = 'rgba(255,255,255,.04)'; x.lineWidth = 1;
    for (k = 1; k <= 512; k += 128) {
      x.beginPath(); x.moveTo(k + 2, 0); x.lineTo(k + 2, 512); x.stroke();
      x.beginPath(); x.moveTo(0, k + 2); x.lineTo(512, k + 2); x.stroke();
    }
    return c;
  }

  function hazardTexture() {
    var c = cv(128, 128), x = c.getContext('2d');
    x.fillStyle = '#e8b420'; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = '#1a1d23'; x.lineWidth = 22;
    for (var i = -128; i < 256; i += 44) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 128, 128); x.stroke();
    }
    return c;
  }

  function fenceTexture() {
    var c = cv(64, 64), x = c.getContext('2d');
    x.clearRect(0, 0, 64, 64);
    x.strokeStyle = 'rgba(196,208,224,.85)'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 64); x.stroke();
    x.beginPath(); x.moveTo(64, 0); x.lineTo(0, 64); x.stroke();
    x.strokeStyle = 'rgba(196,208,224,.5)'; x.lineWidth = 2;
    x.strokeRect(1, 1, 62, 62);
    return c;
  }

  function signTexture(text, sub, bg, fg) {
    var c = cv(512, 128), x = c.getContext('2d');
    x.fillStyle = bg || '#111821'; x.fillRect(0, 0, 512, 128);
    x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(0, 0, 512, 8);
    x.fillStyle = fg || '#e8eefb';
    x.font = '800 52px system-ui,-apple-system,"Apple SD Gothic Neo",sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, 256, sub ? 52 : 64);
    if (sub) {
      x.fillStyle = 'rgba(255,255,255,.45)';
      x.font = '700 26px ui-monospace,Menlo,monospace';
      x.fillText(sub, 256, 98);
    }
    return c;
  }

  function screenTexture(kind, tag) {
    var c = cv(256, 160), x = c.getContext('2d');
    var alarm = kind === 'alarm';
    x.fillStyle = alarm ? '#1a0708' : '#04121a'; x.fillRect(0, 0, 256, 160);
    x.strokeStyle = alarm ? '#ff4d4d' : '#1f6f8b'; x.lineWidth = 4; x.strokeRect(2, 2, 252, 156);
    x.fillStyle = alarm ? '#ff6b6b' : '#43d9ff';
    x.font = '800 22px ui-monospace,Menlo,monospace';
    x.fillText(alarm ? 'ALARM' : 'AUTO', 16, 34);
    x.fillStyle = '#9fb3c8'; x.font = '700 15px ui-monospace,Menlo,monospace';
    x.fillText(tag || 'LINE 01', 16, 60);
    for (var i = 0; i < 6; i++) {
      var y = 78 + i * 13;
      x.fillStyle = 'rgba(130,170,200,.22)'; x.fillRect(16, y, 224, 6);
      x.fillStyle = alarm ? '#ff6b6b' : (i % 2 ? '#43d9ff' : '#39c07a');
      x.fillRect(16, y, 40 + Math.random() * 170, 6);
    }
    if (alarm) { x.fillStyle = '#ff4d4d'; x.font = '800 13px ui-monospace,monospace'; x.fillText('STOP', 210, 34); }
    return c;
  }

  function shadowTexture() {
    var c = cv(128, 128), x = c.getContext('2d');
    var g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.55, 'rgba(0,0,0,.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return c;
  }

  function glowTexture() {
    var c = cv(64, 64), x = c.getContext('2d');
    var g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,235,200,.55)');
    g.addColorStop(1, 'rgba(255,180,90,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return c;
  }

  function sparkTexture() {
    var c = cv(32, 32), x = c.getContext('2d');
    var g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(0.4, 'rgba(255,190,80,.9)');
    g.addColorStop(1, 'rgba(255,120,20,0)');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    return c;
  }

  /* ---------------------------------------------------------------- 재질 */
  function lin(hex) { var c = new T.Color(hex); if (c.convertSRGBToLinear) c.convertSRGBToLinear(); return c; }
  function makeMaterials(env) {
    var m = {};
    function std(o) {
      o.envMap = env; o.envMapIntensity = o.envMapIntensity == null ? 0.75 : o.envMapIntensity;
      o.vertexColors = true; return new T.MeshStandardMaterial(o);
    }
    /* 로봇 도장 — 살짝 번들거리는 산업용 오렌지 */
    m.paint = std({ metalness: 0.30, roughness: 0.38, envMapIntensity: 0.45 });
    /* 금속 지그·프레임 */
    m.metal = std({ metalness: 0.85, roughness: 0.32, envMapIntensity: 0.70 });
    /* 너무 거친 주물·베이스 */
    m.cast = std({ metalness: 0.42, roughness: 0.72, envMapIntensity: 0.5 });
    /* 고무·케이블 */
    m.rubber = std({ metalness: 0.02, roughness: 0.95, envMapIntensity: 0.25 });
    /* 플라스틱·패널 */
    m.plastic = std({ metalness: 0.12, roughness: 0.55, envMapIntensity: 0.6 });
    /* 차체 강판 */
    m.body = std({ metalness: 0.55, roughness: 0.32, envMapIntensity: 0.70 });
    m.floor = new T.MeshStandardMaterial({
      map: tex(floorTexture(), 9, 6), color: lin('#9aa4b4'), metalness: 0.12, roughness: 0.78,
      envMap: env, envMapIntensity: 0.22
    });
    m.wall = new T.MeshStandardMaterial({
      color: lin('#37435a'), metalness: 0.10, roughness: 0.92, envMap: env, envMapIntensity: 0.18
    });
    m.ceil = new T.MeshStandardMaterial({ color: lin(C.ceil), metalness: 0.2, roughness: 0.8, envMap: env, envMapIntensity: 0.2 });
    m.glass = new T.MeshStandardMaterial({
      color: lin('#bcdcf5'), transparent: true, opacity: 0.16, metalness: 0.1, roughness: 0.05,
      side: T.DoubleSide, depthWrite: false, envMap: env, envMapIntensity: 1.3
    });
    m.win = new T.MeshStandardMaterial({
      color: lin('#8fc4ea'), emissive: lin('#3f6f9a'), emissiveIntensity: 0.45,
      metalness: 0.2, roughness: 0.12, transparent: true, opacity: 0.75,
      envMap: env, envMapIntensity: 1.2
    });
    m.fence = new T.MeshStandardMaterial({
      map: tex(fenceTexture(), 6, 2), transparent: true, alphaTest: 0.1, side: T.DoubleSide,
      metalness: 0.7, roughness: 0.45, color: lin('#e2e9f4'), envMap: env, envMapIntensity: 0.6
    });
    m.hazard = new T.MeshStandardMaterial({
      map: tex(hazardTexture(), 4, 1), roughness: 0.78, metalness: 0.1,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
    });
    m.flat = function (col, rough, metal, emis, ei) {
      return new T.MeshStandardMaterial({
        color: lin(col), roughness: rough == null ? 0.7 : rough, metalness: metal == null ? 0.05 : metal,
        emissive: lin(emis || '#000000'), emissiveIntensity: ei || 0,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
        envMap: env, envMapIntensity: 0.2
      });
    };
    m.markW = m.flat('#ccd6e4', 0.8, 0.02);
    m.markY = m.flat('#e8b420', 0.8, 0.02, '#e8b420', 0.18);
    m.markG = m.flat('#2c4540', 0.88, 0.03);
    m.markK = m.flat('#333b47', 0.85, 0.05);
    m.markR = m.flat('#c8402f', 0.8, 0.02);
    m.lamp = new T.MeshBasicMaterial({ color: '#ffffff' });
    m.signMat = function (text, sub, bg, fg) {
      return new T.MeshStandardMaterial({ map: tex(signTexture(text, sub, bg, fg)), roughness: 0.7, metalness: 0.05, emissive: new T.Color(0xffffff), emissiveIntensity: 0.04 });
    };
    m.shadow = new T.MeshBasicMaterial({ map: tex(shadowTexture()), transparent: true, depthWrite: false, opacity: 0.5 });
    m.glow = new T.SpriteMaterial({ map: tex(sparkTexture()), transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.9 });
    m.halo = new T.SpriteMaterial({ map: tex(glowTexture()), transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.0, color: '#ff3b3b' });
    m.spark = new T.PointsMaterial({
      map: tex(sparkTexture()), size: 0.11, transparent: true, depthWrite: false,
      blending: T.AdditiveBlending, color: '#ffc46b', sizeAttenuation: true
    });
    return m;
  }

  function getEnv(renderer) {
    var s = new T.Scene();
    var c = cv(64, 64), x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#dfeaf8'); g.addColorStop(0.42, '#8b98ab');
    g.addColorStop(0.6, '#4d5765'); g.addColorStop(1, '#171c24');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    var sg = new T.SphereGeometry(12, 24, 16);
    var st = new T.CanvasTexture(c); st.mapping = T.EquirectangularReflectionMapping;
    s.add(new T.Mesh(sg, new T.MeshBasicMaterial({ map: st, side: T.BackSide })));
    var pg = new T.PlaneGeometry(7, 4);
    [[-6, 5, -6], [6, 5, -4], [0, 7, 6], [-2, 3, 8]].forEach(function (p) {
      var mm = new T.Mesh(pg, new T.MeshBasicMaterial({ color: 0xffffff }));
      mm.position.set(p[0], p[1], p[2]); mm.lookAt(0, 1, 0); s.add(mm);
    });
    var pm = new T.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    var rt = pm.fromScene(s, 0.02);
    pm.dispose(); sg.dispose(); pg.dispose();
    s.traverse(function (o) { if (o.material) o.material.dispose(); });
    return rt.texture;
  }

  /* ================================================================ 작업자 */
  function buildEngineer(mats) {
    var g = new T.Group();
    var skin = '#e8b48c', skinD = '#cf9668';
    var vest = '#c9e21f', vestD = '#a2b815';
    var shirt = '#2f4d86', shirtD = '#22385f';
    var pants = '#2b3550', pantsD = '#1f2840';
    var boot = '#171b22', bootHi = '#2f3540', refl = '#eef3fa';
    var helmetC = '#f2b705', helmetD = '#d09b00';

    function sph(mb, r, col, x, y, z, sx, sy, sz) {
      mb.add(new T.SphereGeometry(r, 18, 14), col, M(x, y, z, 0, 0, 0, sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    }

    var legs = [];
    [-1, 1].forEach(function (sd) {
      var hip = new T.Group(); hip.position.set(sd * 0.10, 0.92, 0);
      var thigh = new MB('plastic');
      thigh.add(new T.CylinderGeometry(0.088, 0.072, 0.40, 16), pants, M(0, -0.20, 0));
      sph(thigh, 0.086, pants, 0, -0.01, 0, 1, 0.86, 1);
      sph(thigh, 0.058, pantsD, 0, -0.41, 0.012, 1, 0.8, 0.9);
      var knee = new T.Group(); knee.position.set(0, -0.43, 0);
      var shin = new MB('plastic');
      shin.add(new T.CylinderGeometry(0.070, 0.058, 0.36, 16), pants, M(0, -0.19, 0));
      /* 안전화 — 앞코가 둥근 캡슐 */
      shin.add(new T.CapsuleGeometry(0.062, 0.18, 5, 12), boot, M(0, -0.40, 0.055, PI / 2, 0, 0));
      shin.box(0.13, 0.055, 0.16, boot, 0, -0.375, -0.02);
      shin.add(new T.CylinderGeometry(0.066, 0.066, 0.035, 14), bootHi, M(0, -0.352, 0.05));
      addMesh(knee, shin, mats);
      addMesh(hip, thigh, mats);
      hip.add(knee); g.add(hip);
      legs.push({ hip: hip, knee: knee, sd: sd });
    });

    var torso = new MB('plastic');
    torso.add(new T.CylinderGeometry(0.150, 0.140, 0.13, 22), pants, M(0, 0.955, 0, 0, 0, 0, 1, 1, 0.74));
    torso.add(new T.TorusGeometry(0.148, 0.017, 8, 22), '#171f2e', M(0, 1.018, 0, PI / 2, 0, 0, 1, 0.76, 1));
    torso.add(new T.CylinderGeometry(0.176, 0.146, 0.33, 24), shirt, M(0, 1.20, 0, 0, 0, 0, 1, 1, 0.78));
    sph(torso, 0.170, shirt, 0, 1.352, 0, 1.0, 0.7, 0.8);
    /* 조끼 — 몸을 감싸는 튜브 + 반사띠 */
    torso.add(new T.CylinderGeometry(0.196, 0.181, 0.29, 26, 1, true), vest, M(0, 1.232, 0, 0, 0, 0, 1, 1, 0.80));
    torso.add(new T.CylinderGeometry(0.1995, 0.1965, 0.036, 26, 1, true), refl, M(0, 1.180, 0, 0, 0, 0, 1, 1, 0.80));
    torso.add(new T.CylinderGeometry(0.1945, 0.1915, 0.036, 26, 1, true), refl, M(0, 1.298, 0, 0, 0, 0, 1, 1, 0.80));
    torso.box(0.030, 0.29, 0.028, vestD, 0, 1.232, 0.150);
    torso.box(0.030, 0.29, 0.028, vestD, 0, 1.232, -0.150);
    torso.box(0.062, 0.042, 0.008, '#eef3fa', -0.070, 1.226, 0.152);
    torso.box(0.070, 0.026, 0.008, '#1b2233', 0.080, 1.284, 0.152);
    [-1, 1].forEach(function (sd) { sph(torso, 0.070, vestD, sd * 0.176, 1.350, 0, 1, 0.9, 0.95); });
    addMesh(g, torso, mats);

    var arms = [];
    [-1, 1].forEach(function (sd) {
      var sh = new T.Group(); sh.position.set(sd * 0.194, 1.350, 0);
      var upper = new MB('plastic');
      upper.add(new T.CylinderGeometry(0.066, 0.058, 0.25, 16), shirt, M(0, -0.135, 0));
      sph(upper, 0.068, vestD, 0, -0.005, 0, 0.95, 0.85, 0.95);
      upper.add(new T.CylinderGeometry(0.062, 0.062, 0.075, 16), vest, M(0, -0.062, 0));
      var elbow = new T.Group(); elbow.position.set(0, -0.26, 0);
      var fore = new MB('plastic');
      fore.add(new T.CylinderGeometry(0.054, 0.046, 0.23, 16), skin, M(0, -0.115, 0));
      fore.add(new T.CylinderGeometry(0.052, 0.052, 0.045, 14), shirtD, M(0, -0.006, 0));
      sph(fore, 0.060, '#2b3138', 0, -0.245, 0.004, 1, 0.95, 1.05);
      addMesh(elbow, fore, mats);
      addMesh(sh, upper, mats);
      sh.add(elbow); g.add(sh);
      arms.push({ shoulder: sh, elbow: elbow, sd: sd });
    });

    var headG = new T.Group(); headG.position.set(0, 1.42, 0);
    var hd = new MB('plastic');
    hd.add(new T.CylinderGeometry(0.050, 0.056, 0.075, 14), skinD, M(0, 0.03, 0));
    sph(hd, 0.122, skin, 0, 0.145, 0, 1, 1.02, 0.96);
    sph(hd, 0.028, skinD, -0.116, 0.142, 0, 1, 1.2, 0.8);
    sph(hd, 0.028, skinD, 0.116, 0.142, 0, 1, 1.2, 0.8);
    [-1, 1].forEach(function (sd) {
      hd.add(new T.SphereGeometry(0.015, 12, 10), '#2b2119', M(sd * 0.044, 0.152, 0.104, 0, 0, 0, 1, 1.2, 0.6));
      hd.box(0.036, 0.009, 0.010, '#3b2b22', sd * 0.044, 0.180, 0.104);
    });
    hd.box(0.026, 0.010, 0.010, '#b5765c', 0, 0.116, 0.108);
    /* 안전모 — 반구 캡 + 앞챙 + 크라운 리브 */
    hd.add(new T.SphereGeometry(0.130, 24, 14, 0, PI * 2, 0, PI * 0.56), helmetC, M(0, 0.170, 0, 0, 0, 0, 1, 1.08, 1));
    hd.add(new T.CylinderGeometry(0.132, 0.137, 0.020, 24), helmetD, M(0, 0.174, 0));
    hd.add(new T.CylinderGeometry(0.128, 0.132, 0.016, 24, 1, true, PI * 0.15, PI * 0.7), helmetD, M(0, 0.174, 0.006, 0, 0, 0, 1, 1, 1.18));
    hd.box(0.042, 0.028, 0.150, helmetD, 0, 0.258, 0);
    hd.box(0.150, 0.028, 0.026, '#2f353d', 0, 0.196, 0.096);
    hd.box(0.160, 0.010, 0.030, '#4a525c', 0, 0.214, 0.094);
    addMesh(headG, hd, mats);
    g.add(headG);

    g.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { group: g, legs: legs, arms: arms, head: headG };
  }

  /* ================================================================ 6축 로봇 */
  var TOOL_TIP = { grip: 0.34, spot: 0.48, stud: 0.44, sealer: 0.50, none: 0.20 };

  function buildArm(mats, kind) {
    var ORANGE = '#ff6a12', ORANGE_D = '#b8480a', DARK = '#242a33', DARK2 = '#151920';
    var STEEL = '#b6c0cf', STEEL_D = '#79838f';
    var g = new T.Group();

    /* ── 베이스 (바닥 고정) ── */
    var base = new MB('cast');
    base.cyl(0.74, 0.80, 0.09, 34, DARK2, 0, 0.045, 0);
    base.cyl(0.66, 0.72, 0.05, 34, '#39414d', 0, 0.11, 0);
    for (var i = 0; i < 6; i++) {
      var a = i / 6 * PI * 2;
      base.cyl(0.052, 0.052, 0.035, 10, STEEL_D, Math.cos(a) * 0.68, 0.135, Math.sin(a) * 0.68);
    }
    addMesh(g, base, mats);

    var yaw = new T.Group(); yaw.position.y = 0.135; g.add(yaw);
    var ped = new MB('paint');
    ped.cyl(0.44, 0.50, 0.30, 34, ORANGE_D, 0, 0.15, 0);
    ped.cyl(0.40, 0.44, 0.13, 34, ORANGE, 0, 0.365, 0);
    ped.torus(0.415, 0.022, '#2a3038', 0, 0.30, 0, PI / 2, 0, 0, PI * 2);
    addMesh(yaw, ped, mats);

    var sh = new T.Group(); sh.position.y = 0.46; yaw.add(sh);
    var shBody = new MB('paint');
    /* 어깨 하우징 — 가로축 실린더 + 구 관절 커버 */
    shBody.cyl(0.265, 0.265, 0.50, 30, ORANGE, 0, 0.02, 0, 0, 0, PI / 2);
    shBody.sph(0.272, ORANGE_D, 0.25, 0.02, 0, 0.72, 0.95, 0.95);
    shBody.sph(0.272, ORANGE_D, -0.25, 0.02, 0, 0.72, 0.95, 0.95);
    /* 상부 암 — 위로 갈수록 가늘어지는 테이퍼 */
    shBody.cyl(0.150, 0.215, 1.20, 26, ORANGE, 0, 0.62, 0);
    shBody.cyl(0.143, 0.143, 0.10, 26, ORANGE_D, 0, 1.20, 0);
    /* 암 옆 리브 */
    [-1, 1].forEach(function (sd) {
      shBody.box(0.030, 0.94, 0.075, ORANGE_D, sd * 0.160, 0.60, 0);
    });
    shBody.cyl(0.10, 0.10, 0.30, 18, '#1f242c', 0, 0.10, 0.20, PI / 2, 0, 0);
    addMesh(sh, shBody, mats);

    /* 드레스팩 — 어깨에서 팔꿈치로 흐르는 검은 튜브 */
    var cab = new MB('rubber');
    cab.tube([[0.16, 0.06, -0.20], [0.22, 0.44, -0.26], [0.19, 0.90, -0.20], [0.14, 1.16, -0.06]], 0.036, '#191d24', 28, 8);
    cab.tube([[0.14, 1.16, -0.06], [0.10, 1.24, 0.02]], 0.032, '#191d24', 10, 8);
    addMesh(sh, cab, mats);

    var el = new T.Group(); el.position.y = 1.22; sh.add(el);
    var elbow = new MB('paint');
    elbow.cyl(0.175, 0.175, 0.40, 26, '#2a3038', 0, 0, 0, 0, 0, PI / 2);
    elbow.sph(0.182, ORANGE_D, 0.20, 0, 0, 0.7, 0.9, 0.9);
    elbow.sph(0.182, ORANGE_D, -0.20, 0, 0, 0.7, 0.9, 0.9);
    /* 전완 — 테이퍼 */
    elbow.cyl(0.118, 0.168, 1.06, 24, ORANGE, 0, 0.54, 0);
    elbow.cyl(0.126, 0.126, 0.07, 24, ORANGE_D, 0, 1.06, 0);
    addMesh(el, elbow, mats);

    var wr = new T.Group(); wr.position.y = 1.10; el.add(wr);
    var wrist = new MB('metal');
    wrist.cyl(0.105, 0.105, 0.14, 22, '#3a424e', 0, 0, 0);
    wrist.sph(0.115, '#2c333d', 0, 0.06, 0, 1, 0.9, 1);
    addMesh(wr, wrist, mats);

    var wp = new T.Group(); wp.position.y = 0.10; wr.add(wp);
    var wb = new MB('metal');
    wb.cyl(0.092, 0.086, 0.13, 20, '#454e5b', 0, 0.06, 0);
    wb.sph(0.095, '#333b46', 0, 0.11, 0, 1, 0.85, 1);
    wb.cyl(0.070, 0.070, 0.045, 18, STEEL, 0, 0.145, 0);
    addMesh(wp, wb, mats);

    var toolG = new T.Group(); toolG.position.y = 0.16; wp.add(toolG);
    buildTool(toolG, kind, mats);

    return {
      group: g, yaw: yaw, sh: sh, el: el, wr: wr, wp: wp, tool: toolG,
      tipLen: TOOL_TIP[kind] || 0.2,
      /* 현재 관절각 (부드럽게 따라가기) */
      a: 0.5, b: -0.9, y: 0, w: 0
    };
  }

  function buildTool(parent, kind, mats) {
    var mt = new MB('metal'), rp = new MB('rubber'), pk = new MB('plastic');
    if (kind === 'grip') {
      /* 판넬 그리퍼 — 손바닥 + 두 손가락 + 진공컵 */
      pk.box(0.20, 0.10, 0.16, '#2f3742', 0, 0.02, 0);
      mt.cyl(0.052, 0.052, 0.06, 16, '#8d97a6', 0, 0.075, 0);
      [-1, 1].forEach(function (sd) {
        mt.box(0.030, 0.20, 0.055, '#9aa6b6', sd * 0.083, 0.16, 0.03);
        mt.box(0.030, 0.055, 0.10, '#9aa6b6', sd * 0.083, 0.245, 0.075);
      });
      [-1, 1].forEach(function (sd) {
        rp.cyl(0.032, 0.038, 0.022, 14, '#1a1d23', sd * 0.055, 0.10, -0.055, PI / 2, 0, 0);
      });
      addMesh(parent, pk, mats); addMesh(parent, mt, mats); addMesh(parent, rp, mats);
      parent.userData.kind = 'grip';
    } else if (kind === 'spot') {
      /* 스폿 건 — C형 암 + 전극 팁 */
      pk.cyl(0.075, 0.085, 0.14, 18, '#2f3742', 0, 0.05, 0);
      pk.box(0.085, 0.24, 0.10, '#37404c', 0, 0.14, -0.03);
      mt.cyl(0.030, 0.030, 0.22, 12, '#9aa6b6', 0, 0.24, 0.075, PI / 2, 0, 0);
      mt.cyl(0.028, 0.028, 0.24, 12, '#8d97a6', 0.02, 0.24, 0.19, 0, 0, PI / 2);
      mt.cyl(0.024, 0.014, 0.10, 12, '#c8a26a', 0.02, 0.19, 0.30);
      mt.cyl(0.018, 0.010, 0.08, 10, '#c8a26a', 0.02, 0.29, 0.30);
      rp.tube([[0.06, 0.02, -0.06], [0.12, 0.10, -0.10], [0.14, 0.20, -0.06]], 0.022, '#191d24', 12, 6);
      addMesh(parent, pk, mats); addMesh(parent, mt, mats); addMesh(parent, rp, mats);
      parent.userData.kind = 'spot';
    } else if (kind === 'stud') {
      /* 스터드 건 — 건 바디 + 척 + 스터드 공급 호스 */
      pk.cyl(0.070, 0.062, 0.15, 18, '#2f3742', 0, 0.05, 0);
      pk.box(0.075, 0.16, 0.075, '#37404c', 0, 0.14, -0.02);
      mt.cyl(0.040, 0.032, 0.13, 14, '#a9b3c1', 0, 0.24, 0);
      mt.cyl(0.026, 0.020, 0.05, 12, '#c8a26a', 0, 0.315, 0);
      rp.tube([[0.06, 0.03, -0.05], [0.16, 0.09, -0.13], [0.20, 0.02, -0.24]], 0.028, '#191d24', 14, 7);
      addMesh(parent, pk, mats); addMesh(parent, mt, mats); addMesh(parent, rp, mats);
      parent.userData.kind = 'stud';
    } else if (kind === 'sealer') {
      /* 실러 노즐 — 각도형 건 + 토출 노즐 + 호스 */
      pk.cyl(0.065, 0.075, 0.13, 18, '#2f3742', 0, 0.05, 0);
      pk.box(0.070, 0.13, 0.090, '#37404c', 0, 0.15, 0.02);
      mt.cyl(0.030, 0.024, 0.20, 14, '#a9b3c1', 0, 0.30, 0.05, 0.24, 0, 0);
      mt.cone(0.024, 0.09, 14, '#7d8694', 0, 0.40, 0.075, 0.30, 0, 0);
      rp.tube([[0.04, 0.05, -0.06], [0.12, 0.14, -0.12], [0.16, 0.10, -0.26]], 0.026, '#191d24', 14, 7);
      addMesh(parent, pk, mats); addMesh(parent, mt, mats); addMesh(parent, rp, mats);
      parent.userData.kind = 'sealer';
    }
  }

  /* 로봇 팔을 목표점(로봇 로컬 좌표)으로 향하게 — 2링크 IK + 손목 정렬 */
  var _v = new T.Vector3();
  var L1 = 1.22, L2 = 1.10, SH_Y = 0.46 + 0.135;   /* 어깨 높이 */

  function armAim(arm, lx, ly, lz, toolPitch, dt, k) {
    /* 손목(=플랜지) 목표 */
    var fy = ly + (toolPitch > 1.2 ? arm.tipLen : arm.tipLen * 0.45);
    var r = Math.sqrt(lx * lx + lz * lz);
    var h = fy - SH_Y;
    var yy = Math.atan2(lx, lz);
    var d = Math.sqrt(r * r + h * h);
    var dmax = L1 + L2 - 0.06, dmin = 0.42;
    if (d > dmax) { var sc = dmax / d; r *= sc; h *= sc; d = dmax; }
    if (d < dmin) { var sc2 = dmin / Math.max(0.001, d); r *= sc2; h *= sc2; d = dmin; }
    var cb = clamp((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1);
    var b = Math.acos(cb);                        /* 팔꿈치 각 */
    var ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * Math.max(0.001, d)), -1, 1);
    var a = Math.atan2(r, h) - Math.acos(ca);
    var wrist = (toolPitch == null ? PI : toolPitch) - (a + b);

    var kk = 1 - Math.exp(-(dt || 0.016) * (k || 12));
    arm.y += angDiff(arm.y, yy) * kk;
    arm.a += (a - arm.a) * kk;
    arm.b += (b - arm.b) * kk;
    arm.w += (wrist - arm.w) * kk;
    arm.yaw.rotation.y = arm.y;
    arm.sh.rotation.x = arm.a;
    arm.el.rotation.x = arm.b;
    arm.wp.rotation.x = arm.w;
  }

  /* ============================================================== 차체(BIW) */
  function bodyShape() {
    var s = new T.Shape();
    s.moveTo(-2.14, 0.48);
    s.quadraticCurveTo(-2.22, 0.66, -2.02, 0.74);
    s.quadraticCurveTo(-1.55, 0.90, -0.80, 0.95);
    s.quadraticCurveTo(-0.62, 0.99, -0.52, 1.03);
    s.lineTo(1.48, 1.03);
    s.quadraticCurveTo(1.80, 1.02, 1.96, 0.96);
    s.quadraticCurveTo(2.14, 0.88, 2.14, 0.56);
    s.quadraticCurveTo(2.14, 0.40, 2.00, 0.37);
    /* 뒤 휠 아치 */
    s.lineTo(1.92, 0.35);
    s.absarc(1.42, 0.35, 0.50, 0, PI, false);
    s.lineTo(-0.92, 0.35);
    /* 앞 휠 아치 */
    s.absarc(-1.42, 0.35, 0.50, 0, PI, false);
    s.lineTo(-2.00, 0.37);
    s.quadraticCurveTo(-2.14, 0.40, -2.14, 0.48);
    return s;
  }

  function roofShape() {
    var s = new T.Shape();
    s.moveTo(-0.10, 1.40);
    s.quadraticCurveTo(0.50, 1.47, 1.28, 1.40);
    s.lineTo(1.28, 1.335);
    s.quadraticCurveTo(0.50, 1.40, -0.10, 1.335);
    s.closePath();
    return s;
  }

  var ROOF_GEO = null;
  function roofPanelGeo() {
    if (ROOF_GEO) return ROOF_GEO;
    var geo = new T.ExtrudeGeometry(roofShape(), {
      depth: 1.54, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02,
      bevelSegments: 2, curveSegments: 8, steps: 1
    });
    geo.translate(-0.59, -1.40, -0.77);
    ROOF_GEO = geo;
    return geo;
  }
  function roofMesh(mats) {
    var mb = new MB('body');
    mb.add(roofPanelGeo(), '#e7ecf4', null);
    mb.box(1.32, 0.028, 0.05, '#c2cbd8', 0, 0.035, 0.74);
    mb.box(1.32, 0.028, 0.05, '#c2cbd8', 0, 0.035, -0.74);
    return mb.build(mats);
  }

  function buildCarShell(mats) {
    var g = new T.Group();
    var bodyMB = new MB('body');
    var geo = new T.ExtrudeGeometry(bodyShape(), {
      depth: 1.62, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.045,
      bevelSegments: 3, curveSegments: 12, steps: 1
    });
    geo.translate(0, 0, -0.81);
    bodyMB.add(geo, '#dfe5ee', null);
    /* 도어 컷 라인 · 벨트 라인 몰딩 */
    bodyMB.box(0.012, 0.012, 1.70, '#aab3c0', 0.55, 1.02, 0);
    bodyMB.box(0.012, 0.012, 1.70, '#aab3c0', -0.55, 1.02, 0);
    bodyMB.box(0.012, 0.012, 1.70, '#aab3c0', 1.48, 1.02, 0);
    /* 휠 하우스(아치 안쪽을 막는 어두운 내벽) */
    [-1.42, 1.42].forEach(function (wx) {
      bodyMB.add(new T.CylinderGeometry(0.49, 0.49, 1.20, 20, 1, true, 0, PI), '#20262e',
        M(wx, 0.36, 0, PI / 2, 0, 0, 1, 1, 1));
    });
    /* 사이드 실 · 범퍼 */
    bodyMB.box(2.55, 0.10, 0.055, '#c6cedb', 0, 0.40, 0.86);
    bodyMB.box(2.55, 0.10, 0.055, '#c6cedb', 0, 0.40, -0.86);
    /* 실내 — 루프가 얹히기 전에는 열린 캐빈이 보인다 */
    bodyMB.box(1.86, 0.03, 1.50, '#232a34', 0.50, 1.040, 0);
    bodyMB.box(0.12, 0.26, 1.44, '#2d3642', -0.30, 1.16, 0);   /* 대시보드 */
    [-1, 1].forEach(function (sd) {
      bodyMB.box(0.52, 0.22, 0.44, '#39424f', 0.30, 1.15, sd * 0.38);
      bodyMB.box(0.10, 0.34, 0.44, '#2a323d', 0.60, 1.20, sd * 0.38);
      bodyMB.box(0.50, 0.20, 0.44, '#39424f', 0.98, 1.15, sd * 0.38);
      bodyMB.box(0.10, 0.32, 0.44, '#2a323d', 1.25, 1.19, sd * 0.38);
    });
    /* 본넷 · 트렁크 컷 라인 */
    bodyMB.box(0.012, 0.03, 1.62, '#a9b3c2', -0.52, 1.005, 0);
    bodyMB.box(0.012, 0.03, 1.62, '#a9b3c2', 1.50, 1.005, 0);
    bodyMB.box(0.86, 0.012, 0.05, '#b6c0cf', -1.30, 0.945, 0.80);
    bodyMB.box(0.86, 0.012, 0.05, '#b6c0cf', -1.30, 0.945, -0.80);
    /* 헤드/테일 램프 자리 */
    bodyMB.box(0.06, 0.12, 0.34, '#c9d6e6', -2.11, 0.80, 0.52);
    bodyMB.box(0.06, 0.12, 0.34, '#c9d6e6', -2.11, 0.80, -0.52);
    bodyMB.box(0.06, 0.10, 0.30, '#b1564a', 2.12, 0.78, 0.55);
    bodyMB.box(0.06, 0.10, 0.30, '#b1564a', 2.12, 0.78, -0.55);
    /* 도어 손잡이 · 아웃사이드 미러 */
    bodyMB.box(0.16, 0.035, 0.04, '#9aa6b6', 0.05, 0.98, 0.845);
    bodyMB.box(0.16, 0.035, 0.04, '#9aa6b6', 0.05, 0.98, -0.845);
    bodyMB.box(0.10, 0.07, 0.16, '#2f3844', -0.30, 1.02, 0.93);
    bodyMB.box(0.10, 0.07, 0.16, '#2f3844', -0.30, 1.02, -0.93);
    bodyMB.cyl(0.055, 0.055, 1.42, 12, '#b3bccb', -2.13, 0.52, 0, 0, 0, PI / 2);
    bodyMB.cyl(0.055, 0.055, 1.42, 12, '#b3bccb', 2.13, 0.46, 0, 0, 0, PI / 2);
    addMesh(g, bodyMB, mats);

    /* 기둥(A/B/C) — 실제 차체처럼 가는 원형 필러 */
    var pil = new MB('body');
    [-1, 1].forEach(function (sd) {
      var z = sd * 0.815;
      pil.add(new T.CylinderGeometry(0.035, 0.042, 0.52, 10), '#cdd5e2', M(-0.36, 1.24, z, 0, 0, 0.42));
      pil.add(new T.CylinderGeometry(0.038, 0.038, 0.44, 10), '#cdd5e2', M(0.60, 1.24, z, 0, 0, 0));
      pil.add(new T.CylinderGeometry(0.040, 0.046, 0.52, 10), '#cdd5e2', M(1.44, 1.22, z, 0, 0, -0.30));
      /* 루프 레일 */
      pil.box(1.42, 0.035, 0.045, '#b9c2ce', 0.58, 1.40, sd * 0.76);
    });
    addMesh(g, pil, mats);

    /* 유리 (루프가 얹히면 함께 보인다) */
    var glassG = new T.Group(); g.add(glassG);
    var gl = new MB('body');
    [-1, 1].forEach(function (sd) {
      gl.box(0.92, 0.30, 0.012, '#2b3c50', 0.02, 1.20, sd * 0.828);
      gl.box(0.74, 0.28, 0.012, '#2b3c50', 1.02, 1.19, sd * 0.828);
    });
    gl.box(0.62, 0.012, 1.38, '#2b3c50', -0.16, 1.315, 0, 0, 0, -0.62);
    gl.box(0.50, 0.012, 1.38, '#2b3c50', 1.28, 1.32, 0, 0, 0, 0.52);
    addMesh(glassG, gl, mats);
    glassG.visible = false;

    /* 루프 판넬 (픽업 로봇이 얹는 부품) */
    var roofG = new T.Group(); g.add(roofG);
    roofG.position.set(0.59, 1.40, 0);
    roofG.add(roofMesh(mats));
    roofG.visible = false;

    /* 스키드 */
    var sk = new MB('metal');
    sk.box(2.10, 0.07, 1.30, '#5f6a78', 0, 0.17, 0);
    sk.box(1.90, 0.10, 0.10, '#3d454f', 0, 0.28, 0.56);
    sk.box(1.90, 0.10, 0.10, '#3d454f', 0, 0.28, -0.56);
    [-0.75, 0.75].forEach(function (x) {
      sk.cyl(0.055, 0.055, 1.22, 12, '#2f363f', x, 0.10, 0, PI / 2, 0, 0);
    });
    sk.box(0.06, 0.10, 1.10, '#8d97a6', 1.02, 0.23, 0);
    sk.box(0.06, 0.10, 1.10, '#8d97a6', -1.02, 0.23, 0);
    addMesh(g, sk, mats);

    /* 접지 그림자 */
    var sp = new T.Mesh(new T.PlaneGeometry(5.0, 2.6), mats.shadow);
    sp.rotation.x = -PI / 2; sp.position.y = 0.012; g.add(sp);

    return { group: g, glass: glassG, roof: roofG };
  }

  /* ================================================================ 설비 */
  function shadowBlob(mats, w, d, x, z, op) {
    var m = new T.Mesh(new T.PlaneGeometry(w, d), mats.shadow);
    m.rotation.x = -PI / 2; m.position.set(x || 0, 0.014, z || 0);
    if (op != null) { m.material = mats.shadow.clone(); m.material.opacity = op; }
    m.renderOrder = 1;
    return m;
  }

  function stackLight(mats, x, y, z) {
    var g = new T.Group(); g.position.set(x, y, z);
    var pole = new MB('metal');
    pole.cyl(0.035, 0.035, 0.90, 10, '#8d97a6', 0, 0.45, 0);
    pole.cyl(0.09, 0.09, 0.03, 14, '#2a3138', 0, 0.90, 0);
    addMesh(g, pole, mats);
    var red = new T.MeshBasicMaterial({ color: '#4a1414' });
    var amb = new T.MeshBasicMaterial({ color: '#4a3a10' });
    var grn = new T.MeshBasicMaterial({ color: '#104a26' });
    var lamps = {};
    [['red', red, 1.06], ['amber', amb, 1.20], ['green', grn, 1.34]].forEach(function (L) {
      var m = new T.Mesh(new T.CylinderGeometry(0.075, 0.075, 0.11, 16), L[1]);
      m.position.y = L[2]; g.add(m); lamps[L[0]] = m;
    });
    var cap = new T.Mesh(new T.CylinderGeometry(0.078, 0.068, 0.05, 16), mats.lamp);
    cap.position.y = 1.42; g.add(cap);
    return { group: g, lamps: lamps, red: red, amb: amb, grn: grn };
  }

  function signPlate(mats, text, sub, x, y, z, ry, w, h, bg, fg) {
    var g = new T.Group();
    var post = new MB('metal');
    post.cyl(0.028, 0.028, y, 8, '#6c7686', 0, y / 2, -0.02);
    addMesh(g, post, mats);
    var mat = mats.signMat(text, sub, bg, fg);
    mat.side = T.FrontSide;
    var back = new T.Mesh(new T.PlaneGeometry((w || 1.1) + 0.06, (h || 0.28) + 0.06),
      new T.MeshStandardMaterial({ color: lin('#20262f'), roughness: 0.85, metalness: 0.25 }));
    back.position.set(0, y, -0.012);
    back.rotation.y = PI;
    g.add(back);
    var pl = new T.Mesh(new T.PlaneGeometry(w || 1.1, h || 0.28), mat);
    pl.position.set(0, y, 0);
    g.add(pl);
    g.position.set(x, 0, z);
    g.rotation.y = ry || 0;
    return g;
  }

  function controlBox(mats, w, h, d, tag, alarm) {
    var g = new T.Group();
    var body = new MB('metal');
    body.box(w, h, d, '#4a535f', 0, h / 2, 0);
    body.box(w * 0.98, 0.04, d * 1.02, '#333a45', 0, h * 0.02, 0);
    body.box(w * 0.97, h * 0.07, d * 1.04, '#2b323c', 0, h * 0.97, 0);
    addMesh(g, body, mats);
    var scr = new T.Mesh(new T.PlaneGeometry(w * 0.62, h * 0.34),
      new T.MeshBasicMaterial({ map: tex(screenTexture(alarm ? 'alarm' : 'auto', tag)) }));
    scr.position.set(0, h * 0.62, d / 2 + 0.006);
    g.add(scr);
    var btn = new MB('plastic');
    for (var i = 0; i < 4; i++) btn.cyl(0.022, 0.022, 0.016, 12, i === 0 ? '#c8402f' : (i === 1 ? '#2f7d5c' : '#8d97a6'), -w * 0.26 + i * 0.075, h * 0.32, d / 2 + 0.012, PI / 2, 0, 0);
    addMesh(g, btn, mats);
    return { group: g, screen: scr };
  }

  function fenceRun(mats, len, x, z, ry) {
    var g = new T.Group();
    var f = new T.Mesh(new T.PlaneGeometry(len, 1.5), mats.fence);
    f.position.y = 0.95; g.add(f);
    var post = new MB('metal');
    var n = Math.max(2, Math.round(len / 1.6));
    for (var i = 0; i <= n; i++) {
      var px = -len / 2 + (len / n) * i;
      post.cyl(0.032, 0.032, 1.75, 10, '#7d8794', px, 0.87, 0);
      post.cyl(0.075, 0.075, 0.05, 12, '#39414d', px, 0.03, 0);
    }
    post.box(len, 0.05, 0.05, '#7d8794', 0, 1.70, 0);
    post.box(len, 0.05, 0.05, '#7d8794', 0, 0.22, 0);
    addMesh(g, post, mats);
    g.position.set(x, 0, z); g.rotation.y = ry || 0;
    return g;
  }

  /* ─────────────────────────── 스테이션 정의 ─────────────────────────── */
  var STATIONS = [
    { id: 'pick', name: '판넬 픽업', en: 'PANEL PICK-UP', x: -12.4, work: 1.5, side: 1, tool: 'grip' },
    { id: 'jig', name: '지그 안착', en: 'JIG & CLAMP', x: -7.9, work: 0.9, side: -1, tool: 'none' },
    { id: 'spot', name: '스폿 용접', en: 'SPOT WELDING', x: -3.1, work: 1.7, side: -1, tool: 'spot' },
    { id: 'stud', name: '스터드 용접', en: 'STUD WELDING', x: 1.7, work: 1.3, side: 1, tool: 'stud', need: 'stud' },
    { id: 'sealer', name: '실러 도포', en: 'SEALER', x: 6.3, work: 1.2, side: -1, tool: 'sealer', need: 'sealer' },
    { id: 'hang', name: '행거 이송', en: 'HANGER', x: 10.6, work: 1.1, side: 0, tool: 'none', need: 'hanger' }
  ];
  var ENTRY_X = -16.6, EXIT_X = 17.2, TRAVEL = 5.6;

  function laneZ(laneId) { return laneId === 'B' ? 4.9 : -4.9; }

  /* 로봇 스테이션 본체 */
  function makeRobotStation(mats, st, facing) {
    var g = new T.Group();
    /* 바닥 안전판 */
    var plate = new MB('metal');
    plate.box(1.95, 0.035, 1.95, '#3b434f', 0, 0.018, 0);
    plate.box(1.82, 0.02, 0.09, '#e8b420', 0, 0.037, 0.90);
    plate.box(1.82, 0.02, 0.09, '#e8b420', 0, 0.037, -0.90);
    plate.box(0.09, 0.02, 1.82, '#e8b420', 0.90, 0.037, 0);
    plate.box(0.09, 0.02, 1.82, '#e8b420', -0.90, 0.037, 0);
    addMesh(g, plate, mats);
    g.add(shadowBlob(mats, 2.9, 2.9, 0, 0, 0.42));

    var arm = buildArm(mats, st.tool);
    arm.group.position.set(0, 0, 0);
    arm.group.rotation.y = facing === 1 ? 0 : PI;  /* 로봇이 라인을 바라본다 */
    g.add(arm.group);

    /* 케이블 덕트 · 공압 유닛 */
    var aux = new MB('metal');
    aux.box(0.52, 1.20, 0.40, '#4a535f', -0.92, 0.60, -0.78);
    aux.cyl(0.050, 0.050, 1.18, 10, '#8d97a6', -0.92, 0.60, -0.56);
    addMesh(g, aux, mats);

    /* 판넬 픽업 셀 — 루프 판넬 랙 + 손에 쥐는 판넬 */
    if (st.id === 'pick') {
      var rack = new MB('metal');
      rack.box(1.55, 0.06, 1.05, '#5d6878', -1.85, 0.62, 0.02);
      [-0.72, 0.72].forEach(function (rx) {
        rack.box(0.07, 0.62, 0.07, '#3d454f', -1.85 + rx, 0.31, 0.46);
        rack.box(0.07, 0.62, 0.07, '#3d454f', -1.85 + rx, 0.31, -0.42);
      });
      rack.cyl(0.030, 0.030, 1.30, 8, '#8d97a6', -1.85, 0.80, 0.50);
      rack.cyl(0.030, 0.030, 1.30, 8, '#8d97a6', -1.85, 0.80, -0.46);
      addMesh(g, rack, mats);
      var stack = new T.Group(); stack.position.set(-1.85, 0.70, 0.02); g.add(stack);
      for (var pi = 0; pi < 3; pi++) {
        var pm = roofMesh(mats);
        pm.position.y = pi * 0.075;
        pm.scale.set(0.98, 1, 0.98);
        stack.add(pm);
      }
      /* 로봇 손에 쥐는 판넬 */
      var carry = roofMesh(mats);
      carry.position.set(0, -0.30, 0);
      carry.visible = false;
      arm.tool.add(carry);
      arm.carry = carry;
      arm.stack = stack;
    }

    return { group: g, arm: arm };
  }

  function makeJigStation(mats) {
    var g = new T.Group();
    var base = new MB('metal');
    /* 지그 베이스 프레임 */
    base.box(3.4, 0.12, 0.30, '#5d6878', 0, 0.30, 1.02);
    base.box(3.4, 0.12, 0.30, '#5d6878', 0, 0.30, -1.02);
    base.box(0.30, 0.12, 2.34, '#5d6878', -1.55, 0.30, 0);
    base.box(0.30, 0.12, 2.34, '#5d6878', 1.55, 0.30, 0);
    [-1.55, 0, 1.55].forEach(function (x) {
      base.cyl(0.06, 0.06, 0.30, 10, '#3d454f', x, 0.15, 1.02);
      base.cyl(0.06, 0.06, 0.30, 10, '#3d454f', x, 0.15, -1.02);
    });
    addMesh(g, base, mats);
    g.add(shadowBlob(mats, 3.8, 2.8, 0, 0, 0.34));

    /* 클램프 4개 — 작업 중에 닫힌다 */
    var clamps = [];
    [[-1.35, 0.95], [1.35, 0.95], [-1.35, -0.95], [1.35, -0.95]].forEach(function (p) {
      var c = new T.Group(); c.position.set(p[0], 0.36, p[1]);
      var b = new MB('metal');
      b.cyl(0.075, 0.09, 0.34, 14, '#9aa6b6', 0, 0.17, 0);
      b.box(0.10, 0.26, 0.10, '#c8a26a', 0, 0.42, 0);
      addMesh(c, b, mats);
      var java = new T.Group(); java.position.set(0, 0.53, 0);
      var ja = new MB('metal');
      ja.box(0.16, 0.09, 0.42, '#b6c0cf', 0, 0, 0.16, 0.35, 0, 0);
      addMesh(java, ja, mats);
      c.add(java);
      g.add(c);
      clamps.push({ g: c, jaw: java, side: p[1] > 0 ? 1 : -1 });
    });

    /* 위치 결정 핀 · 센서 */
    var pins = new MB('metal');
    [-0.5, 0.5].forEach(function (z) {
      [-1.2, 1.2].forEach(function (x) {
        pins.cyl(0.022, 0.03, 0.10, 10, '#c8a26a', x, 0.40, z);
      });
    });
    addMesh(g, pins, mats);

    return { group: g, clamps: clamps };
  }

  function makeHangerStation(mats, lane) {
    var g = new T.Group();
    var zA = -2.9, zB = 2.9;
    /* 기둥 */
    var post = new MB('metal');
    [[zA], [zB]].forEach(function (pz) {
      post.box(0.26, 4.30, 0.26, '#5d6878', 0, 2.15, pz[0]);
      post.box(0.55, 0.16, 0.55, '#3d454f', 0, 0.08, pz[0]);
      post.box(0.44, 0.10, 0.40, '#8d97a6', 0, 3.10, pz[0]);
    });
    /* 상부 빔 */
    var span = Math.abs(zB - zA) + 0.5;
    post.box(0.30, 0.34, span, '#6c7686', 0, 4.35, (zA + zB) / 2);
    post.box(0.42, 0.10, span, '#8d97a6', 0, 4.55, (zA + zB) / 2);
    addMesh(g, post, mats);

    /* 트러스 사재 */
    var tr = new MB('metal');
    for (var i = 0; i < 7; i++) {
      var zz = zA + 0.5 + i * ((span - 1) / 6);
      tr.cyl(0.028, 0.028, 0.62, 8, '#5d6878', 0, 4.20, zz, 0.72, 0, 0, 1);
    }
    addMesh(g, tr, mats);

    /* 캐리지 + 훅 */
    var car = new T.Group(); car.position.set(0, 4.20, 0);
    var cb = new MB('metal');
    cb.box(0.62, 0.22, 0.55, '#8d97a6', 0, 0, 0);
    cb.cyl(0.09, 0.09, 0.66, 12, '#2f363f', 0, 0.10, 0, 0, 0, PI / 2);
    addMesh(car, cb, mats);
    var rig = new T.Group(); car.add(rig);
    var rope = new MB('metal');
    [-0.18, 0.18].forEach(function (x) {
      rope.cyl(0.016, 0.016, 0.9, 6, '#c3cede', x, -0.45, 0);
    });
    addMesh(rig, rope, mats);
    var spreader = new T.Group(); rig.add(spreader);
    var sp = new MB('metal');
    sp.box(0.90, 0.10, 1.70, '#f4761f', 0, -0.92, 0);
    sp.box(0.14, 0.14, 0.14, '#2f363f', 0, -0.86, 0.72);
    sp.box(0.14, 0.14, 0.14, '#2f363f', 0, -0.86, -0.72);
    [-0.72, 0.72].forEach(function (z) {
      sp.cyl(0.045, 0.045, 0.22, 10, '#c8a26a', 0, -1.03, z);
    });
    addMesh(spreader, sp, mats);
    g.add(car);

    return { group: g, carriage: car, rig: rig, zA: zA, zB: zB };
  }

  function makeExitArch(mats) {
    var g = new T.Group();
    var m = new MB('metal');
    [-1.35, 1.35].forEach(function (z) {
      m.box(0.34, 3.20, 0.34, '#5d6878', 0, 1.60, z);
      m.box(0.62, 0.14, 0.62, '#3d454f', 0, 0.07, z);
      m.box(0.30, 0.44, 0.10, '#8d97a6', 0, 2.10, z * 0.90);
    });
    m.box(0.34, 0.44, 3.04, '#6c7686', 0, 3.30, 0);
    m.box(0.14, 0.30, 2.60, '#2a3138', 0, 3.00, 0);
    addMesh(g, m, mats);
    var beam = new T.Mesh(new T.PlaneGeometry(2.4, 0.05), new T.MeshBasicMaterial({ color: '#7fe3ff', transparent: true, opacity: 0.5 }));
    beam.rotation.x = -PI / 2; beam.position.set(0, 0.02, 0); g.add(beam);
    return { group: g };
  }

  /* ================================================================ 홀 */
  function makeHall(mats) {
    var g = new T.Group();
    var HX = 18.5, HZ = 11.4;

    /* 바닥 */
    var floor = new T.Mesh(new T.PlaneGeometry(HX * 2, HZ * 2), mats.floor);
    floor.rotation.x = -PI / 2; floor.receiveShadow = true; g.add(floor);

    /* 보행 통로 · 안전 표시 */
    function flat(w, d, x, z, mat) {
      var p = new T.Mesh(new T.PlaneGeometry(w, d), mat);
      p.rotation.x = -PI / 2; p.position.set(x, 0.008, z);
      p.receiveShadow = true; g.add(p);
      return p;
    }
    flat(31.5, 2.86, 0, 0, mats.markG);
    flat(31.5, 0.08, 0, 1.43, mats.markW);
    flat(31.5, 0.08, 0, -1.43, mats.markW);
    /* 라인 하부 스틸 플레이트 */
    flat(34.0, 4.3, 0, -4.9, mats.markK);
    flat(34.0, 4.3, 0, 4.9, mats.markK);
    /* 라인 경계 위험 표시 */
    [-2.78, -7.02].forEach(function (z) { flat(34.0, 0.10, 0, z, mats.markY); });
    [2.78, 7.02].forEach(function (z) { flat(34.0, 0.10, 0, z, mats.markY); });
    /* 통로 화살표 */
    for (var ax = -12; ax <= 12; ax += 6) {
      flat(0.9, 0.22, ax, 0.55, mats.markW);
      flat(0.28, 0.34, ax + 0.55, 0.55, mats.markW);
    }
    /* 출입구 크로스존 */
    flat(2.6, 3.4, -15.4, 0, mats.markK);
    flat(2.6, 3.4, 15.4, 0, mats.markK);

    /* 벽 */
    var wallMat = mats.wall;
    function wall(w, h, x, z, ry) {
      var m = new T.Mesh(new T.PlaneGeometry(w, h), wallMat);
      m.position.set(x, h / 2, z); m.rotation.y = ry; m.receiveShadow = true; g.add(m);
      return m;
    }
    wall(HX * 2, 7.2, 0, -HZ, 0);
    wall(HX * 2, 7.2, 0, HZ, PI);
    wall(HZ * 2, 7.2, -HX, 0, PI / 2);
    wall(HZ * 2, 7.2, HX, 0, -PI / 2);

    /* 벽 하부 스커트 · 창밴드 */
    var band = new MB('metal');
    band.box(HX * 2, 0.55, 0.10, '#3b434f', 0, 0.27, -HZ + 0.06);
    band.box(HX * 2, 0.55, 0.10, '#3b434f', 0, 0.27, HZ - 0.06);
    band.box(0.10, 0.55, HZ * 2, '#3b434f', -HX + 0.06, 0.27, 0);
    band.box(0.10, 0.55, HZ * 2, '#3b434f', HX - 0.06, 0.27, 0);
    /* 상부 창 */
    for (var wx = -15; wx <= 15; wx += 5) {
      band.box(3.4, 1.10, 0.06, '#2f3a4a', wx, 5.30, -HZ + 0.08);
      band.box(3.4, 1.10, 0.06, '#2f3a4a', wx, 5.30, HZ - 0.08);
    }
    for (var wz = -8; wz <= 8; wz += 5) {
      band.box(0.06, 1.10, 3.4, '#2f3a4a', -HX + 0.08, 5.30, wz);
      band.box(0.06, 1.10, 3.4, '#2f3a4a', HX - 0.08, 5.30, wz);
    }
    addMesh(g, band, mats);

    /* 창밤(발광) */
    var win = new MB('plastic');
    for (wx = -15; wx <= 15; wx += 5) {
      win.box(3.2, 0.92, 0.03, '#8fc4ea', wx, 5.30, -HZ + 0.14);
      win.box(3.2, 0.92, 0.03, '#8fc4ea', wx, 5.30, HZ - 0.14);
    }
    var winMesh = win.build(mats);
    if (winMesh) { winMesh.material = mats.win; g.add(winMesh); }

    /* 천장은 그리지 않는다(디오라마 컷어웨이 뷰) — 조명 기구만 벽 상단에 붙인다 */
    var lampMB = new MB('plastic');
    for (var lx2 = -14; lx2 <= 14; lx2 += 4) {
      lampMB.box(1.5, 0.06, 0.26, '#fff6e2', lx2, 6.55, -HZ + 1.2);
      lampMB.box(1.5, 0.06, 0.26, '#fff6e2', lx2, 6.55, HZ - 1.2);
      lampMB.cyl(0.02, 0.02, 0.5, 6, '#4a535f', lx2 - 0.6, 6.8, -HZ + 1.2);
      lampMB.cyl(0.02, 0.02, 0.5, 6, '#4a535f', lx2 - 0.6, 6.8, HZ - 1.2);
    }
    var lm2 = lampMB.build(mats);
    if (lm2) { lm2.material = new T.MeshBasicMaterial({ color: 0xfff2d8 }); g.add(lm2); }

    /* 출입 도어 */
    var door = new MB('metal');
    door.box(6.4, 4.6, 0.24, '#2f3742', -HX + 0.15, 2.30, 0, 0, PI / 2, 0);
    door.box(6.4, 4.6, 0.24, '#2f3742', HX - 0.15, 2.30, 0, 0, PI / 2, 0);
    door.box(5.4, 3.9, 0.10, '#151a21', -HX + 0.30, 1.95, 0, 0, PI / 2, 0);
    door.box(5.4, 3.9, 0.10, '#151a21', HX - 0.30, 1.95, 0, 0, PI / 2, 0);
    addMesh(g, door, mats);

    /* 입고 커튼(차가 나타나는 자리를 가린다) */
    var curtain = new T.Mesh(new T.PlaneGeometry(4.2, 3.6),
      new T.MeshStandardMaterial({ color: lin('#1b2129'), roughness: 0.9, metalness: 0.1, transparent: true, opacity: 0.92 }));
    curtain.position.set(ENTRY_X - 0.55, 1.8, -4.9); curtain.rotation.y = PI / 2; g.add(curtain);
    var curtain2 = curtain.clone(); curtain2.position.z = 4.9; g.add(curtain2);

    /* 벽면 정비 랙 · 부품 선반 */
    var rack = new MB('metal');
    for (var rz = -9.2; rz <= 9.2; rz += 6) {
      rack.box(0.55, 2.20, 2.6, '#4a535f', -HX + 0.85, 1.10, rz);
      rack.box(0.62, 0.06, 2.7, '#333a45', -HX + 0.85, 2.20, rz);
      for (var ry = 0.5; ry < 2.1; ry += 0.55) rack.box(0.58, 0.04, 2.5, '#8d97a6', -HX + 0.85, ry, rz);
    }
    addMesh(g, rack, mats);

    return { group: g, HX: HX, HZ: HZ };
  }

  /* ───────────────── 차체 라인 (한 라인 = 한 그룹) ───────────────── */
  function makeLane(mats, laneId) {
    var g = new T.Group();
    var z = laneZ(laneId);
    g.position.z = z;
    var cells = {};

    /* 컨베이어 레일 */
    var rail = new MB('metal');
    var x0 = -16.9, x1 = 17.4;
    rail.box(x1 - x0, 0.08, 0.13, '#8d97a6', (x0 + x1) / 2, 0.05, 0.62);
    rail.box(x1 - x0, 0.08, 0.13, '#8d97a6', (x0 + x1) / 2, 0.05, -0.62);
    /* 데크 — 레일 사이를 채워 컨베이어로 읽히게 */
    rail.box(x1 - x0, 0.05, 1.16, '#2f3742', (x0 + x1) / 2, 0.11, 0);
    rail.box(x1 - x0, 0.10, 0.09, '#4a535f', (x0 + x1) / 2, 0.17, 0.60);
    rail.box(x1 - x0, 0.10, 0.09, '#4a535f', (x0 + x1) / 2, 0.17, -0.60);
    /* 촘촘한 롤러 — 컨베이어 느낌 */
    for (var rx = x0 + 0.35; rx <= x1; rx += 0.42) {
      rail.cyl(0.052, 0.052, 1.14, 8, '#6e7a89', rx, 0.145, 0, PI / 2, 0, 0);
    }
    for (var sx = x0; sx <= x1; sx += 2.4) {
      rail.box(0.09, 0.09, 1.30, '#3d454f', sx, 0.055, 0);
    }
    addMesh(g, rail, mats);

    var cars = [];
    var car = buildCarShell(mats);
    car.group.position.set(ENTRY_X, 0, 0);
    g.add(car.group);
    cars.push(car);

    /* 스테이션 */
    var sts = [];
    STATIONS.forEach(function (st) {
      var holder = new T.Group();
      holder.position.x = st.x;
      var facing = st.side >= 0 ? -1 : 1;   /* 로봇이 라인(z)을 바라본다 */
      var zz = st.side * 2.35;
      var station = null;

      if (st.tool !== 'none') {
        var rs = makeRobotStation(mats, st, facing);
        rs.group.position.z = zz;
        holder.add(rs.group);
        station = { kind: 'robot', arm: rs.arm };
      } else if (st.id === 'jig') {
        var js = makeJigStation(mats);
        js.group.position.z = zz;
        holder.add(js.group);
        station = { kind: 'jig', clamps: js.clamps };
      } else if (st.id === 'hang') {
        var hs = makeHangerStation(mats, laneId);
        holder.add(hs.group);
        station = { kind: 'hang', car: hs.carriage, rig: hs.rig, zA: hs.zA, zB: hs.zB };
      }

      /* 조명탑 + 명판 */
      var sl = stackLight(mats, 0, 0, zz + (st.side >= 0 ? 0.55 : -0.55));
      holder.add(sl.group);
      var signZ = (laneId === 'B' ? -3.30 : 3.30);
      var sp2 = signPlate(mats, st.name, st.en, 1.55, 2.32, signZ, (laneId === 'B' ? PI : 0), 0.95, 0.24);
      holder.add(sp2);

      /* 셀 컨트롤 박스 */
      if (st.id !== 'hang') {
        var cbox = controlBox(mats, 0.55, 1.15, 0.30, 'CELL ' + st.id.toUpperCase());
        cbox.group.position.set(1.55, 0, zz - st.side * 1.15);
        cbox.group.rotation.y = st.side >= 0 ? PI : 0;
        holder.add(cbox.group);
      }

      /* 돌발 알람 표시(붉은 할로) */
      var halo = new T.Sprite(mats.halo.clone());
      halo.material.opacity = 0;
      halo.scale.set(4, 4, 1);
      halo.position.set(0, 1.6, zz);
      holder.add(halo);

      var alarmLight = new T.PointLight(0xff2b2b, 0, 9, 2);
      alarmLight.position.set(0, 2.2, zz);
      holder.add(alarmLight);

      var key = laneId + ':' + st.id;
      g.add(holder);
      cells[st.id] = {
        id: st.id, key: key, name: st.name, lane: laneId,
        x: st.x, z: z + zz, station: station, holder: holder,
        stack: sl, halo: halo, light: alarmLight, screen: null,
        active: !st.need, alarmed: false, workT: 0
      };
      sts.push(cells[st.id]);
    });

    /* 출하 검사 아치 */
    var arch = makeExitArch(mats);
    arch.group.position.x = 14.6;
    g.add(arch.group);

    return { id: laneId, z: z, group: g, cells: cells, stations: sts, cars: cars };
  }

  /* ============================================================ 컨트롤러 */
  function create(canvas, opts) {
    opts = opts || {};
    var renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    } catch (e) { return null; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    try { renderer.outputEncoding = T.sRGBEncoding; } catch (e) { }
    try { renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92; } catch (e) { }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.setClearColor(0x070d17, 0);

    var env = getEnv(renderer);
    var mats = makeMaterials(env);
    var scene = new T.Scene();
    scene.fog = new T.Fog(0x0c1420, 52, 125);

    /* ─ 조명 ─ */
    var hemi = new T.HemisphereLight(0xc4dbff, 0x232c39, 0.55);
    scene.add(hemi);
    var amb = new T.AmbientLight(0x8fa8c8, 0.10);
    scene.add(amb);
    var sun = new T.DirectionalLight(0xfff1da, 1.75);
    sun.position.set(16, 24, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -26; sun.shadow.camera.right = 26;
    sun.shadow.camera.top = 22; sun.shadow.camera.bottom = -22;
    sun.shadow.camera.near = 4; sun.shadow.camera.far = 70;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    scene.add(sun);
    var fill = new T.DirectionalLight(0x8fb6ff, 0.26);
    fill.position.set(-18, 14, -16);
    scene.add(fill);

    var hall = makeHall(mats);
    scene.add(hall.group);

    var laneA = makeLane(mats, 'A');
    scene.add(laneA.group);
    var laneB = makeLane(mats, 'B');
    laneB.group.visible = false;
    scene.add(laneB.group);
    var lanes = [laneA, laneB];

    /* PLC 부스 (알람 대상 'plc') */
    var booth = new T.Group();
    booth.position.set(-16.2, 0, 8.6);
    var bb = new MB('metal');
    bb.box(3.2, 2.7, 2.2, '#4a535f', 0, 1.35, 0);
    bb.box(3.3, 0.14, 2.3, '#333a45', 0, 2.72, 0);
    addMesh(booth, bb, mats);
    var bglass = new T.Mesh(new T.PlaneGeometry(2.7, 1.2), mats.win);
    bglass.position.set(0, 1.75, 1.11); booth.add(bglass);
    var bstack = stackLight(mats, 1.6, 0, 1.1); booth.add(bstack.group);
    var bhalo = new T.Sprite(mats.halo.clone()); bhalo.material.opacity = 0; bhalo.scale.set(4, 4, 1);
    bhalo.position.set(0, 1.7, 0); booth.add(bhalo);
    var plight = new T.PointLight(0xff2b2b, 0, 9, 2); plight.position.set(0, 2.4, 0); booth.add(plight);
    scene.add(booth);
    var plcCell = {
      id: 'plc', key: 'PLC', name: '메인 PLC', lane: 'A', x: -16.2, z: 8.6,
      station: null, stack: bstack, halo: bhalo, light: plight, active: true, alarmed: false
    };

    /* 작업자 */
    var eng = buildEngineer(mats);
    eng.group.visible = false;
    scene.add(eng.group);
    var WALK = {
      on: false, x: 0, z: 0, yaw: PI, speed: 0, phase: 0, idle: 0,
      keys: { f: 0, b: 0, l: 0, r: 0 }, joy: { x: 0, y: 0 },
      nearId: '', nearT: 0, dirX: 0, dirZ: 0
    };

    /* 불꽃 파티클 */
    var SPARK_N = 220;
    var sparkGeo = new T.BufferGeometry();
    var sparkPos = new Float32Array(SPARK_N * 3);
    var sparkVel = new Float32Array(SPARK_N * 3);
    var sparkLife = new Float32Array(SPARK_N);
    for (var si = 0; si < SPARK_N; si++) { sparkPos[si * 3 + 1] = -99; sparkLife[si] = 0; }
    sparkGeo.setAttribute('position', new T.BufferAttribute(sparkPos, 3));
    var sparks = new T.Points(sparkGeo, mats.spark);
    sparks.frustumCulled = false;
    scene.add(sparks);
    var sparkHead = 0;
    function emitSpark(x, y, z, n) {
      for (var i = 0; i < n; i++) {
        var k = sparkHead; sparkHead = (sparkHead + 1) % SPARK_N;
        sparkPos[k * 3] = x + rnd(-0.03, 0.03);
        sparkPos[k * 3 + 1] = y + rnd(-0.03, 0.03);
        sparkPos[k * 3 + 2] = z + rnd(-0.03, 0.03);
        sparkVel[k * 3] = rnd(-1.6, 1.6);
        sparkVel[k * 3 + 1] = rnd(1.2, 3.4);
        sparkVel[k * 3 + 2] = rnd(-1.6, 1.6);
        sparkLife[k] = rnd(0.24, 0.55);
      }
    }
    function updateSparks(dt) {
      var any = false;
      for (var i = 0; i < SPARK_N; i++) {
        if (sparkLife[i] <= 0) continue;
        any = true;
        sparkLife[i] -= dt;
        sparkVel[i * 3 + 1] -= 11 * dt;
        sparkPos[i * 3] += sparkVel[i * 3] * dt;
        sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
        sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
        if (sparkLife[i] <= 0) sparkPos[i * 3 + 1] = -99;
      }
      if (any) sparkGeo.attributes.position.needsUpdate = true;
    }

    /* ─ 카메라 ─ */
    var camera = new T.PerspectiveCamera(44, 1, 0.35, 220);
    var HOME = { az: -1.46, polar: 1.07, dist: 19, tx: -4, ty: 1.25, tz: -4.7 };
    var cam = { az: HOME.az, polar: HOME.polar, dist: HOME.dist, target: new T.Vector3(HOME.tx, HOME.ty, HOME.tz) };
    var want = { az: HOME.az, polar: HOME.polar, dist: HOME.dist, target: cam.target.clone() };

    function applyCamera(dt, snap) {
      var k = snap ? 1 : 1 - Math.exp(-dt * 8);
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
      if (camera.position.y < 0.8) camera.position.y = 0.8;
      camera.lookAt(cam.target);
    }

    function resize() {
      var w = canvas.clientWidth || window.innerWidth;
      var h = canvas.clientHeight || window.innerHeight;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    /* ─ 라인 상태 ─ */
    var STATE = {
      started: false, paused: true, speed: 1, alarm: null, produced: 0,
      cfg: { stud: false, sealer: false, hanger: false, lineB: false, taktMul: 1 },
      produced: 0
    };
    var timelines = { A: null, B: null };
    var laneT = { A: 0, B: 0 };

    function buildTimeline(laneId) {
      var segs = [], curv = ENTRY_X, t = 0;
      var active = STATIONS.filter(function (st) { return !st.need || STATE.cfg[st.need]; });
      active.forEach(function (st) {
        var dist = Math.abs(st.x - curv);
        if (dist > 0.01) {
          var md = dist / TRAVEL;
          segs.push({ type: 'move', x0: curv, x1: st.x, t0: t, dur: md, cell: null });
          t += md;
        }
        var w = st.work;
        segs.push({ type: 'work', x0: st.x, x1: st.x, t0: t, dur: w, cell: st.id });
        t += w;
        curv = st.x;
      });
      var lastX = curv;
      var md2 = Math.abs(EXIT_X - lastX) / TRAVEL;
      segs.push({ type: 'move', x0: lastX, x1: EXIT_X, t0: t, dur: md2, cell: null });
      t += md2;
      return { segs: segs, total: t };
    }
    function timelineOf(laneId) {
      var base = buildTimeline(laneId);
      var mul = STATE.cfg.taktMul;
      base.segs.forEach(function (s) { s.t0 *= mul; s.dur *= mul; });
      base.total *= mul;
      return base;
    }
    function refreshTimelines() {
      timelines.A = timelineOf('A');
      timelines.B = timelineOf('B');
      if (laneT.A > timelines.A.total) laneT.A = 0;
      if (laneT.B > timelines.B.total) laneT.B = 0;
    }
    refreshTimelines();

    function segAt(tl, t) {
      var s = tl.segs;
      for (var i = 0; i < s.length; i++) if (t >= s[i].t0 && t < s[i].t0 + s[i].dur) return s[i];
      return s[s.length - 1];
    }

    /* ─ 셀 상태 적용 ─ */
    function setCellActive(cell, on) {
      if (!cell) return;
      cell.active = on;
      if (cell.station && cell.station.kind === 'robot') cell.station.arm.group.visible = on;
      if (cell.holder) {
        cell.holder.visible = on || cell.id === 'jig' || cell.id === 'hang';
      }
    }

    function applyConfig(cfg) {
      STATE.cfg.stud = !!cfg.stud;
      STATE.cfg.sealer = !!cfg.sealer;
      STATE.cfg.hanger = !!cfg.hanger;
      STATE.cfg.lineB = !!cfg.lineB;
      STATE.cfg.taktMul = cfg.taktMul || 1;
      ['A', 'B'].forEach(function (lid) {
        var lane = lid === 'A' ? laneA : laneB;
        lane.group.visible = lid === 'A' || STATE.cfg.lineB;
      });
      laneB.group.visible = STATE.cfg.lineB;
      STATIONS.forEach(function (st) {
        ['A', 'B'].forEach(function (lid) {
          var lane = lid === 'A' ? laneA : laneB;
          var cell = lane.cells[st.id];
          if (!cell) return;
          var on = !st.need || STATE.cfg[st.need];
          if (cell.station && cell.station.kind === 'robot') {
            cell.station.arm.group.visible = on;
          }
          cell.holder.visible = on;
          cell.active = on;
        });
      });
      refreshTimelines();
    }

    /* ─ 알람 ─ */
    var alarmCells = [];
    function cellByKey(key) {
      if (key === 'PLC') return plcCell;
      var p = String(key).split(':');
      var lane = p[0] === 'B' ? laneB : laneA;
      return lane.cells[p[1]] || null;
    }
    function setAlarmVisual(cell, on) {
      if (!cell) return;
      cell.alarmed = on;
      var st = cell.stack;
      if (st) {
        st.red.color.set(on ? '#ff2b2b' : '#4a1414');
        st.amb.color.set(on ? '#ffb020' : '#4a3a10');
        st.grn.color.set(on ? '#0a2a16' : '#104a26');
      }
      if (cell.halo) {
        cell.halo.material.opacity = on ? 0.85 : 0;
      }
      if (cell.light) cell.light.intensity = on ? 5.5 : 0;
    }
    function setAlarm(key) {
      var cell = cellByKey(key);
      if (!cell) return false;
      if (STATE.alarm && STATE.alarm !== key) { setAlarmVisual(cellByKey(STATE.alarm), false); }
      STATE.alarm = key;
      setAlarmVisual(cell, true);
      return true;
    }
    function clearAlarm() {
      if (STATE.alarm) setAlarmVisual(cellByKey(STATE.alarm), false);
      STATE.alarm = null;
    }

    /* ─ 로 посвящений ─ */
    var _tmp = new T.Vector3();
    function updateStation(cell, dt, workT, car) {
      var st = cell.station;
      if (!st) return;
      var t = performance.now() / 1000;
      if (st.kind === 'robot') {
        var arm = st.arm;
        var zLocal = (cell.lane === 'B' ? 4.9 : -4.9);
        /* 로봇 로컬 좌표계에서의 목표 */
        if (workT >= 0 && !cell.alarmed) {
          var p = workT;
          
          if (cell.id === 'pick') {
            /* 랙에서 루프 판넬을 집어 차체 위로 */
            var lx, ly, lz;
            if (p < 0.30) {
              lx = -1.85; lz = 0.05;
              ly = lerp(1.55, 0.92, smooth(p / 0.30));
            } else if (p < 0.52) {
              lx = -1.85; lz = 0.05;
              ly = lerp(0.92, 1.62, smooth((p - 0.30) / 0.22));
            } else if (p < 0.82) {
              var k2 = smooth((p - 0.52) / 0.30);
              lx = lerp(-1.85, 0.0, k2);
              lz = lerp(0.05, 2.02, k2);
              ly = 1.62 - Math.sin(k2 * PI) * 0.12;
            } else {
              lx = 0.0; lz = 2.02; ly = lerp(1.62, 1.48, smooth((p - 0.82) / 0.18));
            }
            armAim(arm, lx, ly, lz, PI, dt, 10);
            if (arm.carry) {
              arm.carry.visible = p > 0.30 && p < 0.93;
              arm.carry.rotation.x = -(arm.a + arm.b + arm.w);
            }
            if (arm.stack) arm.stack.visible = p < 0.34 || p > 0.93;
            if (car) car.roof.visible = p > 0.92;
          } else if (cell.id === 'spot') {
            /* 용접 시퀀스 — 4점을 순서대로 */
            var n = 4, idx = Math.min(n - 1, Math.floor(p * n)), sub = p * n - idx;
            var spots = [-1.05, -0.35, 0.35, 1.05];
            var lx2 = spots[idx];
            var dip = Math.max(0, Math.sin(clamp((sub - 0.35) / 0.5, 0, 1) * PI));
            armAim(arm, lx2 * 0.92, 0.92 - dip * 0.05, 1.42 - dip * 0.06, PI, dt, 13);
            if (dip > 0.55 && t - (cell._lastSpark || 0) > 0.045) {
              cell._lastSpark = t;
              arm.tool.getWorldPosition(_tmp);
              emitSpark(_tmp.x, _tmp.y, _tmp.z, 5);
            }
          } else if (cell.id === 'stud') {
            var m = 3, i2 = Math.min(m - 1, Math.floor(p * m)), s2 = p * m - i2;
            var ps = [-0.9, 0, 0.9];
            var dip2 = Math.max(0, Math.sin(clamp((s2 - 0.4) / 0.45, 0, 1) * PI));
            armAim(arm, ps[i2], 1.62 - dip2 * 0.10, 1.72 - dip2 * 0.05, PI, dt, 14);
            if (dip2 > 0.5 && t - (cell._lastSpark2 || 0) > 0.06) {
              cell._lastSpark2 = t;
              arm.tool.getWorldPosition(_tmp);
              emitSpark(_tmp.x, _tmp.y, _tmp.z, 3);
            }
          } else if (cell.id === 'sealer') {
            var lx3 = lerp(-1.5, 1.4, p);
            armAim(arm, lx3, lerp(0.98, 1.06, p), 1.30, PI * 0.96, dt, 8);
          }
        } else {
          /* 대기 자세 */
          var idle = Math.sin(t * 0.7) * 0.06;
          armAim(arm, 0.35 + idle, 1.95 + idle * 0.4, 0.75, PI * 0.95, dt, 3.5);
          if (arm.carry) arm.carry.visible = false;
          if (arm.stack) arm.stack.visible = true;
        }
      } else if (st.kind === 'jig') {
        st.clamps.forEach(function (c) {
          var target = (workT >= 0 && !cell.alarmed) ? 0.55 : 0.0;
          c.jaw.rotation.x += (target * c.side - c.jaw.rotation.x) * Math.min(1, dt * 8);
        });
      } else if (st.kind === 'hang') {
        var car2 = st.car;
        var drop = (workT >= 0 && !cell.alarmed) ? 1 : 0;
        var yT = drop ? 2.05 : 3.10;
        st.rig.position.y += (yT - st.rig.position.y) * Math.min(1, dt * 3.2);
        if (workT >= 0 && !cell.alarmed) {
          car2.position.z += (0 - car2.position.z) * Math.min(1, dt * 3);
        }
      }
    }

    /* ─ 차체 이동 ─ */
    function updateLane(lane, lid, dt) {
      var tl = timelines[lid];
      if (!tl) return;
      if (STATE.cfg.lineB === false && lid === 'B') return;
      var running = STATE.started && !STATE.paused && !STATE.alarm;
      var prev = laneT[lid];
      if (running) laneT[lid] += dt * STATE.speed;
      if (laneT[lid] >= tl.total) {
        laneT[lid] -= tl.total;
        /* 한 대 출하 */
        STATE.produced++;
        if (running && opts.onProduce) { try { opts.onProduce(lid, STATE.speed); } catch (e) { if (window.console) console.warn('produce cb', e); } }
        lane.cars.forEach(function (c) { c.roof.visible = false; c.glass.visible = false; });
        prev = 0;
      }
      var t = laneT[lid];
      var seg = segAt(tl, t);
      var p = clamp((t - seg.t0) / Math.max(0.0001, seg.dur), 0, 1);
      var x = seg.type === 'move' ? lerp(seg.x0, seg.x1, p) : seg.x0;
      var car = lane.cars[0];
      car.group.position.x = x;
      /* 살짝 흔들림 */
      car.group.position.y = seg.type === 'move' ? Math.sin(t * 26) * 0.006 : 0;

      /* 셀 작업 진행도 */
      lane.stations.forEach(function (cell) {
        var wt = (seg.type === 'work' && seg.cell === cell.id) ? p : -1;
        if (wt >= 0 && cell.active) {
          cell.workT = wt;
          updateStation(cell, dt, wt, car);
        } else {
          cell.workT = -1;
          updateStation(cell, dt, -1, car);
        }
      });
      /* 루프/유리 상태 */
      if (seg.type === 'move' && seg.x0 > 0 && lane.cars[0].roof.visible === false) {
        /* 픽업 이후 라인을 지나면 닫힌 차체 */
      }
      if (car.roof.visible) car.glass.visible = true;
    }

    /* ─ 걷기 ─ */
    var zones = [
      [-17.2, 17.2, -1.60, 1.60],      /* 중앙 보행 통로 */
      [-17.2, 17.2, 7.5, 10.4],        /* 바깥 통로 (뒤) */
      [-17.2, 17.2, -10.4, -7.5],      /* 바깥 통로 (앞) */
      [-17.2, -15.2, -10.4, 10.4],     /* 입고 쪽 연결 통로 */
      [15.2, 17.2, -10.4, 10.4]        /* 출하 쪽 연결 통로 */
    ];
    var blocks = [
      [-15.2, 15.2, -7.45, -2.40],
      [-15.2, 15.2, 2.40, 7.45],
      [-17.6, -14.4, 7.3, 10.0],
      [14.0, 15.4, -1.6, 1.6]
    ];
    function walkFree(x, z) {
      var m = 0.36, i, ok = false;
      for (i = 0; i < zones.length; i++) {
        var r = zones[i];
        if (x > r[0] + m && x < r[1] - m && z > r[2] + m && z < r[3] - m) { ok = true; break; }
      }
      if (!ok) return false;
      for (i = 0; i < blocks.length; i++) {
        var q = blocks[i];
        if (x > q[0] - m && x < q[1] + m && z > q[2] - m && z < q[3] + m) return false;
      }
      return true;
    }
    function walkSpawn() { return [0, 0, PI / 2]; }

    function walkStep(dt) {
      if (!WALK.on) return;
      var w = eng;
      /* 카메라가 보는 방향 = 화면 위쪽. 화면 기준으로 이동한다 */
      var az = want.az;
      var fx = -Math.sin(az), fz = -Math.cos(az);
      var rx = Math.cos(az), rz = -Math.sin(az);
      var ix = (WALK.keys.r ? 1 : 0) - (WALK.keys.l ? 1 : 0) + WALK.joy.x;
      var iz = (WALK.keys.f ? 1 : 0) - (WALK.keys.b ? 1 : 0) - WALK.joy.y;
      var mag = Math.sqrt(ix * ix + iz * iz);
      if (mag > 1) { ix /= mag; iz /= mag; mag = 1; }
      var wantSpd = 3.35 * mag;
      WALK.speed += (wantSpd - WALK.speed) * (1 - Math.exp(-dt * 9));
      if (mag > 0.06) {
        var dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
        var dl = Math.sqrt(dx * dx + dz * dz) || 1;
        dx /= dl; dz /= dl;
        WALK.dirX = dx; WALK.dirZ = dz;
        var yy = Math.atan2(dx, dz);
        WALK.yaw += clamp(angDiff(WALK.yaw, yy), -dt * 7, dt * 7);
        WALK.idle = 0;
      } else {
        WALK.idle += dt;
        WALK.dirX = 0; WALK.dirZ = 0;
      }
      if (WALK.speed > 0.05) {
        var dist = WALK.speed * dt;
        var steps = Math.max(1, Math.min(6, Math.ceil(dist / 0.15)));
        var sd = dist / steps;
        for (var s = 0; s < steps; s++) {
          var nx = WALK.x + WALK.dirX * sd, nz = WALK.z + WALK.dirZ * sd;
          if (walkFree(nx, nz)) { WALK.x = nx; WALK.z = nz; }
          else if (walkFree(nx, WALK.z)) { WALK.x = nx; }
          else if (walkFree(WALK.x, nz)) { WALK.z = nz; }
          else break;
        }
        WALK.phase += dist * 3.0;
      } else {
        WALK.phase += dt * 0.9;
      }
      var amp = Math.min(0.66, WALK.speed * 0.19);
      var p0 = WALK.phase;
      for (var li = 0; li < w.legs.length; li++) {
        var L = w.legs[li], ph = p0 + (L.sd > 0 ? PI : 0);
        L.hip.rotation.x = Math.sin(ph) * amp;
        L.knee.rotation.x = Math.max(0, -Math.sin(ph - 0.5)) * amp * 1.45 + 0.06;
        L.hip.rotation.z = L.sd * 0.02;
      }
      for (var ai = 0; ai < w.arms.length; ai++) {
        var A = w.arms[ai], ap = p0 + (A.sd > 0 ? 0 : PI);
        A.shoulder.rotation.x = -Math.sin(ap) * amp * 0.82;
        A.shoulder.rotation.z = A.sd * (0.13 + Math.min(0.05, WALK.speed * 0.014));
        A.elbow.rotation.x = 0.20 + Math.max(0, Math.sin(ap)) * amp * 0.6;
      }
      var bob = Math.abs(Math.cos(p0)) * 0.032 * Math.min(1, WALK.speed / 3);
      w.group.position.set(WALK.x, bob, WALK.z);
      w.group.rotation.y = WALK.yaw;
      w.group.rotation.x = -Math.min(0.05, WALK.speed * 0.014);

      want.target.set(WALK.x, 1.35, WALK.z);
      want.dist = clamp(want.dist, 3.0, 14);
      want.polar = clamp(want.polar, 0.55, 1.34);
      /* 가만히 있으면 캐릭터 뒤로 카메라가 따라온다 */
      if (WALK.idle > 0.9 && WALK.speed < 0.15) {
        want.az += clamp(angDiff(want.az, WALK.yaw + PI), -dt * 1.4, dt * 1.4);
      }
      WALK.nearT -= dt;
      if (WALK.nearT <= 0) {
        WALK.nearT = 0.25;
        var best = null, bd = 7.0;
        for (var c in laneA.cells) {
          var cell = laneA.cells[c];
          if (!cell.active) continue;
          var d = Math.hypot(cell.x - WALK.x, cell.z - WALK.z);
          if (d < bd) { bd = d; best = cell; }
        }
        if (STATE.cfg.lineB) {
          for (var c2 in laneB.cells) {
            var cell2 = laneB.cells[c2];
            if (!cell2.active) continue;
            var d2 = Math.hypot(cell2.x - WALK.x, cell2.z - WALK.z);
            if (d2 < bd) { bd = d2; best = cell2; }
          }
        }
        var pd = Math.hypot(plcCell.x - WALK.x, plcCell.z - WALK.z);
        if (pd < bd) { bd = pd; best = plcCell; }
        var id = best ? best.key : '';
        if (id !== WALK.nearId) {
          WALK.nearId = id;
          if (opts.onNear) {
            try { opts.onNear(best ? { key: best.key, name: best.name, id: best.id, alarmed: best.alarmed } : null); } catch (e) { }
          }
        }
      }
    }

    /* ─ 입력 ─ */
    var ptrs = {}, drag = null, pinchD = 0;
    function onDown(e) {
      if (e.target !== canvas) return;
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
      var ids = Object.keys(ptrs);
      if (ids.length === 1) {
        drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
      } else if (ids.length === 2) {
        var a = ptrs[ids[0]], b = ptrs[ids[1]];
        pinchD = Math.hypot(a.x - b.x, a.y - b.y);
        drag = null;
      }
    }
    function onMove(e) {
      if (!ptrs[e.pointerId]) return;
      ptrs[e.pointerId].x = e.clientX; ptrs[e.pointerId].y = e.clientY;
      var ids = Object.keys(ptrs);
      if (ids.length >= 2) {
        var a = ptrs[ids[0]], b = ptrs[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchD > 0) want.dist = clamp(want.dist * (pinchD / Math.max(1, d)), 8, 60);
        pinchD = d;
        return;
      }
      if (drag && e.pointerId === drag.id) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.x = e.clientX; drag.y = e.clientY;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        want.az -= dx * 0.0062;
        want.polar = clamp(want.polar - dy * 0.0052, 0.36, 1.45);
      }
    }
    function onUp(e) {
      if (drag && e.pointerId === drag.id) {
        var dt = performance.now() - drag.t;
        if (drag.moved < 9 && dt < 420) tap(drag.x0, drag.y0);
        drag = null;
      }
      delete ptrs[e.pointerId];
      if (Object.keys(ptrs).length < 2) pinchD = 0;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) { }
    }
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('lostpointercapture', function (e) { delete ptrs[e.pointerId]; drag = null; pinchD = 0; });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      want.dist = clamp(want.dist + e.deltaY * 0.020, 8, 60);
    }, { passive: false });

    /* 탭 → 셀 선택 */
    var ray = new T.Raycaster(), ndc = new T.Vector2(), pickables = [];
    function tap(cx, cy) {
      var r = canvas.getBoundingClientRect();
      ndc.x = ((cx - r.left) / r.width) * 2 - 1;
      ndc.y = -((cy - r.top) / r.height) * 2 + 1;
      ray.setFromCamera(ndc, camera);
      var list = [];
      [laneA, laneB].forEach(function (lane) {
        if (!lane.group.visible) return;
        for (var k in lane.cells) {
          var cell = lane.cells[k];
          if (!cell.active) continue;
          list.push(cell.holder);
        }
      });
      list.push(booth);
      var hits = ray.intersectObjects(list, true);
      if (!hits.length) return;
      var o = hits[0].object, cell = null;
      while (o && !cell) {
        [laneA, laneB].forEach(function (lane) {
          for (var k in lane.cells) {
            if (lane.cells[k].holder === o) cell = lane.cells[k];
          }
        });
        if (o === booth) cell = plcCell;
        o = o.parent;
      }
      if (cell && opts.onCellTap) {
        try { opts.onCellTap({ key: cell.key, name: cell.name, id: cell.id, alarmed: cell.alarmed }); } catch (e) { }
      }
    }

    /* 키보드 */
    var keyHelp = {
      'w': 'f', 'arrowup': 'f', 's': 'b', 'arrowdown': 'b',
      'a': 'l', 'arrowleft': 'l', 'd': 'r', 'arrowright': 'r'
    };
    function onKey(e, down) {
      if (!WALK.on) return;
      var k = String(e.key || '').toLowerCase();
      var m = keyHelp[k];
      if (!m) return;
      WALK.keys[m] = down ? 1 : 0;
      if (e.preventDefault) e.preventDefault();
    }
    window.addEventListener('keydown', function (e) { onKey(e, true); }, { passive: false });
    window.addEventListener('keyup', function (e) { onKey(e, false); }, { passive: false });
    window.addEventListener('blur', function () {
      WALK.keys.f = WALK.keys.b = WALK.keys.l = WALK.keys.r = 0;
      WALK.joy.x = WALK.joy.y = 0;
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        WALK.keys.f = WALK.keys.b = WALK.keys.l = WALK.keys.r = 0;
        WALK.joy.x = WALK.joy.y = 0;
      }
    });

    /* ─ 루프 ─ */
    var raf = 0, last = 0, running = true;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      var raw = last ? (now - last) / 1000 : 0.016;
      last = now;
      var dt = Math.min(0.08, raw);

      if (STATE.started && !STATE.paused) {
        updateLane(laneA, 'A', dt);
        if (STATE.cfg.lineB) updateLane(laneB, 'B', dt);
      } else {
        laneA.stations.forEach(function (c) { updateStation(c, dt, c.workT, laneA.cars[0]); });
      }
      /* 알람 셀 — 로봇은 멈춘 채 대기 */
      if (STATE.alarm) {
        var ac = cellByKey(STATE.alarm);
        if (ac) {
          var pulse = 0.5 + 0.5 * Math.sin(now / 160);
          if (ac.halo) ac.halo.material.opacity = 0.45 + pulse * 0.45;
          if (ac.light) ac.light.intensity = 3.0 + pulse * 4.0;
        }
      } else {
        for (var k in laneA.cells) if (laneA.cells[k].halo) laneA.cells[k].halo.material.opacity = 0;
        for (var k2 in laneB.cells) if (laneB.cells[k2].halo) laneB.cells[k2].halo.material.opacity = 0;
        if (plcCell.halo) plcCell.halo.material.opacity = 0;
      }
      updateSparks(dt);
      if (WALK.on) walkStep(Math.min(0.2, raw));
      /* 오빗 뷰 — 라인을 따라 차체를 부드럽게 따라간다 */
      if (!WALK.on && now > (STATE.focusT || 0)) {
        var lead = laneA.cars[0].group.position.x;
        var tx = clamp(lead, -9, 9);
        want.target.x += (tx - want.target.x) * (1 - Math.exp(-dt * 1.1));
        want.target.z += (-4.7 - want.target.z) * (1 - Math.exp(-dt * 1.1));
        want.target.y += (1.25 - want.target.y) * (1 - Math.exp(-dt * 1.1));
      }
      applyCamera(dt);
      renderer.render(scene, camera);
    }

    /* ─ 공개 API ─ */
    var api = {
      available: true,
      start: function () { STATE.started = true; STATE.paused = false; },
      setPaused: function (p) { STATE.paused = !!p; },
      setSpeed: function (s) { STATE.speed = s === 2 ? 2 : 1; },
      setConfig: function (cfg) { applyConfig(cfg); },
      setAlarm: function (key) { return setAlarm(key); },
      clearAlarm: clearAlarm,
      cells: function () {
        var out = [{ key: plcCell.key, id: 'plc', name: plcCell.name, x: plcCell.x, z: plcCell.z, active: true }];
        ['A', 'B'].forEach(function (lid) {
          var lane = lid === 'A' ? laneA : laneB;
          if (lid === 'B' && !STATE.cfg.lineB) return;
          lane.stations.forEach(function (c) {
            if (c.active) out.push({ key: c.key, id: c.id, name: c.name, x: c.x, z: c.z, active: true });
          });
        });
        return out;
      },
      cycleSeconds: function () {
        var tl = timelines.A;
        return tl ? tl.total / STATE.speed : 0;
      },
      focusCell: function (key) {
        var c = cellByKey(key);
        if (!c) return false;
        want.target.set(c.x, 1.7, c.z);
        want.dist = 12; want.polar = 1.00;
        STATE.focusT = performance.now() + 4200;
        return true;
      },
      resetView: function () {
        STATE.focusT = 0;
        want.az = HOME.az; want.polar = HOME.polar; want.dist = HOME.dist;
        want.target.set(HOME.tx, HOME.ty, HOME.tz);
      },
      setWalk: function (on) {
        on = !!on;
        if (on === WALK.on) return WALK.on;
        WALK.on = on;
        eng.group.visible = on;
        if (on) {
          var sp = walkSpawn();
          WALK.x = sp[0]; WALK.z = sp[1]; WALK.yaw = PI; WALK.speed = 0; WALK.idle = 0; WALK.nearId = ''; WALK.nearT = 0;
          eng.group.position.set(WALK.x, 0, WALK.z);
          camera.fov = 64; camera.updateProjectionMatrix();
          WALK.yaw = sp[2];
          want.az = sp[2] + PI; want.polar = 0.98; want.dist = 8.4;
          want.target.set(WALK.x, 1.35, WALK.z);
          cam.az = want.az; cam.polar = want.polar; cam.dist = want.dist;
          cam.target.set(WALK.x, 1.45, WALK.z);
          applyCamera(0, true);
        } else {
          camera.fov = 44; camera.updateProjectionMatrix();
          api.resetView();
        }
        return WALK.on;
      },
      walkState: function () {
        return {
          on: WALK.on, x: WALK.x, z: WALK.z, yaw: WALK.yaw, speed: WALK.speed,
          keys: WALK.keys, joy: WALK.joy, near: WALK.nearId
        };
      },
      joy: function (x, y) { WALK.joy.x = x; WALK.joy.y = y; },
      walkPlace: function (x, z) {
        if (!walkFree(x, z)) return false;
        WALK.x = x; WALK.z = z; WALK.speed = 0;
        eng.group.position.set(x, 0, z);
        want.target.set(x, 1.45, z);
        return true;
      },
      walkFree: function (x, z) { return walkFree(x, z); },
      screenOf: function (x, y, z) {
        var v = new T.Vector3(x, y, z).project(camera);
        return {
          x: (v.x * 0.5 + 0.5) * canvas.clientWidth,
          y: (-v.y * 0.5 + 0.5) * canvas.clientHeight
        };
      },
      camera: function () { return { az: cam.az, polar: cam.polar, dist: cam.dist, x: camera.position.x, y: camera.position.y, z: camera.position.z }; },
      _view: function (az, polar, dist, tx, ty, tz, fov) {
        want.az = az; want.polar = polar; want.dist = dist;
        if (tx != null) { want.target.set(tx, ty, tz); cam.target.set(tx, ty, tz); }
        cam.az = az; cam.polar = polar; cam.dist = dist;
        if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
      },
      stats: function () { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, produced: STATE.produced, laneT: laneT.A, total: timelines.A ? timelines.A.total : 0, x: laneA.cars[0].group.position.x }; },
      /* 테스트용 시뮬레이션 건너뛰기 — 화면 없이 라인을 진행시킨다 */
      simStep: function (sec) {
        var left = Math.min(600, +sec || 0);
        while (left > 0) {
          var d = Math.min(0.05, left); left -= d;
          if (STATE.started && !STATE.paused) {
            updateLane(laneA, 'A', d);
            if (STATE.cfg.lineB) updateLane(laneB, 'B', d);
          }
        }
        return STATE.produced;
      },
      debug: function () {
        var out = { laneA: laneA.group.visible, laneB: laneB.group.visible, cells: [], kids: [] };
        ['A', 'B'].forEach(function (lid) {
          var lane = lid === 'A' ? laneA : laneB;
          for (var k in lane.cells) {
            var c = lane.cells[k];
            var p = new T.Vector3(); c.holder.getWorldPosition(p);
            out.cells.push({ key: c.key, vis: c.holder.visible, active: c.active,
              x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, kids: c.holder.children.length });
          }
        });
        scene.traverse(function (o) { if (o.isMesh && o.geometry) out.kids.push(o.geometry.attributes.position.count); });
        out.meshCount = out.kids.length;
        delete out.kids;
        return out;
      },
      resize: resize,
      destroy: function () { running = false; cancelAnimationFrame(raf); renderer.dispose(); }
    };

    resize();
    applyCamera(0, true);
    requestAnimationFrame(frame);
    return api;
  }

  window.__SF3D_BUILD = 'b7-2251';
  window.SF3D = { available: true, create: create, stations: STATIONS };
})();
