/* =============================================================================
   SMART FACTORY TYCOON v3.0 — 설비(프레스·컨베이어·안전펜스·AGV·게이트)
   ============================================================================= */
(function () {
  'use strict';
  var L = window.SFL, T = window.THREE;

  function grp(x, y, z) { var g = new T.Group(); g.position.set(x || 0, y || 0, z || 0); return g; }
  function add(p, m) { p.add(m); return m; }

  /* ───────────────────────── 800톤 프레스 ───────────────────────── */
  L.press = function (opt) {
    opt = opt || {};
    var g = new T.Group();
    var iron = L.mat('castIron'), steel = L.mat('steelDark'), paint = L.mat('paintWhite');
    var yel = L.mat('safetyYellow');

    /* 기초 · 볼스터 */
    add(g, L.box(4.0, 0.18, 3.0, 0.05, L.mat('concrete'), [0, 0.09, 0]));
    add(g, L.box(3.4, 0.55, 2.4, 0.08, paint, [0, 0.46, 0]));
    add(g, L.box(3.5, 0.06, 2.5, 0.02, L.mat('steel'), [0, 0.74, 0]));
    /* 몸체 판넬 도어 · 경첩 · 핸들 (정비 해치) */
    add(g, L.box(2.1, 0.42, 0.02, 0.008, L.mat('steelDark'), [-0.5, 0.46, 1.212]));
    [-1.5, 1.5].forEach(function (hz) {
      add(g, L.cylMesh(0.03, 0.03, 0.10, L.mat('steel'), [0.55, 0.32 + (hz > 0 ? 0 : 0.28), 1.222], null, 8));
    });
    add(g, L.box(0.26, 0.04, 0.04, 0.01, L.mat('steel'), [0.36, 0.46, 1.232]));
    /* 압력계 · 오일 레벨 사이트 */
    add(g, L.cylMesh(0.07, 0.07, 0.05, L.mat('steelDark'), [1.45, 0.60, 1.215], [Math.PI / 2, 0, 0], 12));
    add(g, L.cylMesh(0.055, 0.055, 0.02, L.mat('glassLens'), [1.45, 0.60, 1.242], [Math.PI / 2, 0, 0], 12));
    add(g, L.box(0.05, 0.14, 0.02, 0.006, L.mat('glassLens'), [-1.55, 0.50, 1.215]));
    /* 볼스터 T홈 */
    for (var i = 0; i < 6; i++) {
      add(g, L.box(2.9, 0.02, 0.05, 0.005, L.mat('blackOxide'), [0, 0.775, -0.9 + i * 0.36]));
    }
    /* 4개 컬럼 (원통 + 칼라) */
    [[-1.3, -0.95], [1.3, -0.95], [-1.3, 0.95], [1.3, 0.95]].forEach(function (p) {
      add(g, L.cylMesh(0.16, 0.18, 2.75, iron, [p[0], 2.15, p[1]], null, 18));
      add(g, L.cylMesh(0.24, 0.24, 0.16, steel, [p[0], 1.35, p[1]], null, 16));
      add(g, L.cylMesh(0.24, 0.24, 0.16, steel, [p[0], 3.05, p[1]], null, 16));
      add(g, L.box(0.5, 0.12, 0.5, 0.03, steel, [p[0], 0.90, p[1]]));
    });
    /* 크라운 */
    add(g, L.box(3.5, 0.85, 2.35, 0.16, paint, [0, 3.86, 0]));
    add(g, L.box(3.53, 0.16, 2.38, 0.03, iron, [0, 3.50, 0]));          /* 하단 띠 */
    add(g, L.box(2.4, 0.34, 0.06, 0.02, iron, [0, 3.86, 1.19]));         /* 전면 그릴 */
    for (var gr = 0; gr < 7; gr++) {
      add(g, L.box(2.3, 0.018, 0.02, 0.005, L.mat('steel'), [0, 3.74 + gr * 0.04, 1.225]));
    }
    /* 크라운 판넬 이음매 · 볼트 라인 · 점검 해치 */
    [-0.9, 0, 0.9].forEach(function (px) {
      add(g, L.box(0.012, 0.83, 0.012, 0.003, steel, [px, 3.86, 1.176]));
    });
    add(g, L.box(3.4, 0.012, 0.012, 0.003, steel, [0, 4.24, 1.176]));
    add(g, L.box(3.4, 0.012, 0.012, 0.003, steel, [0, 3.62, 1.176]));
    for (var bx = 0; bx < 7; bx++) {
      add(g, L.cylMesh(0.022, 0.022, 0.016, L.mat('steelDark'), [-1.5 + bx * 0.5, 4.18, 1.19], [Math.PI / 2, 0, 0], 6));
      add(g, L.cylMesh(0.022, 0.022, 0.016, L.mat('steelDark'), [-1.5 + bx * 0.5, 3.68, 1.19], [Math.PI / 2, 0, 0], 6));
    }
    /* 옆면 통풍 루버 */
    [-1, 1].forEach(function (s) {
      for (var lv = 0; lv < 9; lv++) {
        add(g, L.box(0.02, 0.02, 1.5, 0.005, L.mat('blackOxide'), [s * 1.762, 3.62 + lv * 0.06, 0]));
      }
      add(g, L.box(0.04, 0.56, 1.66, 0.02, L.mat('steelDark'), [s * 1.75, 3.86, 0]));
    });
    add(g, L.box(3.0, 0.18, 1.9, 0.05, paint, [0, 4.36, 0]));
    /* 리프팅 러그 */
    [[-1.4, -0.9], [1.4, -0.9], [-1.4, 0.9], [1.4, 0.9]].forEach(function (p) {
      add(g, L.box(0.22, 0.16, 0.22, 0.04, yel, [p[0], 4.53, p[1]]));
      add(g, L.box(0.10, 0.14, 0.10, 0.02, iron, [p[0], 4.62, p[1]]));
    });
    /* 유압 실린더 */
    add(g, L.cylMesh(0.42, 0.46, 0.75, L.mat('paintYellow'), [0, 4.35, 0], null, 20));
    add(g, L.cylMesh(0.16, 0.16, 0.55, L.mat('steel'), [0, 4.85, 0], null, 14));
    add(g, L.cylMesh(0.30, 0.30, 0.10, steel, [0, 4.78, 0], null, 16));
    /* 배관 · 어큐뮬레이터 */
    add(g, L.mesh(L.tube([[0.4, 4.35, 0.4], [1.0, 4.2, 0.8], [1.4, 3.4, 1.0], [1.5, 1.2, 1.1]], 0.045, 20, 7), L.mat('steel')));
    add(g, L.cylMesh(0.13, 0.13, 0.9, L.mat('paintWhite'), [1.55, 2.0, 1.15], null, 12));
    /* 램 (애니메이션) */
    var ram = grp(0, 2.35, 0);
    add(ram, L.box(3.0, 0.55, 1.95, 0.10, steel, [0, 0, 0]));
    add(ram, L.box(3.04, 0.10, 1.99, 0.03, iron, [0, -0.24, 0]));
    add(ram, L.box(2.7, 0.10, 1.7, 0.03, steel, [0, -0.32, 0]));
    /* 상형(다이) */
    add(ram, L.box(2.4, 0.42, 1.45, 0.06, L.mat('steelDark'), [0, -0.58, 0]));
    add(ram, L.box(2.3, 0.05, 1.35, 0.02, L.mat('panelDark'), [0, -0.80, 0]));
    /* 가이드 슬리브 */
    [[-1.3, -0.95], [1.3, -0.95], [-1.3, 0.95], [1.3, 0.95]].forEach(function (p) {
      add(ram, L.cylMesh(0.22, 0.22, 0.34, iron, [p[0], 0.3, p[1]], null, 14));
    });
    g.add(ram);
    /* 램 급유 호스 */
    [-1, 1].forEach(function (s2) {
      add(g, L.mesh(L.tube([[s2 * 0.9, 3.52, 0.9], [s2 * 1.05, 3.1, 1.0], [s2 * 1.0, 2.7, 0.95], [s2 * 0.9, 2.55, 0.85]], 0.035, 14, 6), L.mat('rubber')));
    });
    /* 하형 */
    add(g, L.box(2.5, 0.30, 1.5, 0.05, L.mat('steelDark'), [0, 0.95, 0]));
    add(g, L.box(2.3, 0.05, 1.35, 0.02, L.mat('panelDark'), [0, 1.12, 0]));
    /* 방호 울타리 (앞면 메쉬) */
    var guardMat = L.mat('meshMat').clone();
    guardMat.map = L.tex('mesh').clone(); guardMat.map.needsUpdate = true;
    guardMat.map.wrapS = guardMat.map.wrapT = T.RepeatWrapping;
    guardMat.map.repeat.set(6, 3);
    add(g, new T.Mesh(L.rbox(3.3, 1.65, 0.06, 0.02), guardMat).translateY(1.9).translateZ(1.28));
    add(g, L.box(3.4, 0.08, 0.10, 0.02, yel, [0, 2.75, 1.28]));
    add(g, L.box(3.4, 0.08, 0.10, 0.02, yel, [0, 1.08, 1.28]));
    add(g, L.box(0.10, 1.7, 0.10, 0.02, yel, [-1.65, 1.9, 1.28]));
    add(g, L.box(0.10, 1.7, 0.10, 0.02, yel, [1.65, 1.9, 1.28]));
    /* HMI · 조작반 */
    var cab = grp(2.35, 0, 1.7);
    add(cab, L.box(0.72, 1.5, 0.5, 0.05, paint, [0, 0.75, 0]));
    add(cab, L.box(0.62, 0.46, 0.04, 0.01, L.mat('monitor'), [0, 1.18, 0.26]));
    /* 점등된 HMI 화면 */
    var scr = new T.Mesh(new T.PlaneGeometry(0.56, 0.40), new T.MeshBasicMaterial({
      map: L.hmiTex([
        { t: 'PRESS 800T', c: '#7fc4ff' },
        { t: 'STROKE 148/150' },
        { t: 'DIE  D-01', c: '#9fe6b6' },
        { t: 'SPM  22' }
      ], { title: 'CELL P-02' }),
      transparent: true
    }));
    scr.position.set(0, 1.18, 0.283);
    cab.add(scr);
    add(cab, L.box(0.5, 0.06, 0.3, 0.02, steel, [0, 0.92, 0.28]));
    add(cab, L.cylMesh(0.06, 0.06, 0.03, L.mat('red'), [0.22, 1.02, 0.28], [Math.PI / 2, 0, 0], 12));
    var lamp = L.stackLight(true);
    lamp.position.set(-0.1, 1.56, 0);
    cab.add(lamp);
    g.add(cab);
    /* 유압 유닛 */
    var hp = grp(-2.45, 0, 0.9);
    add(hp, L.box(1.0, 0.75, 0.9, 0.06, L.mat('paintWhite'), [0, 0.38, 0]));
    add(hp, L.cylMesh(0.16, 0.18, 0.55, L.mat('paintWhite'), [0.36, 0.95, 0], null, 12));
    add(hp, L.cylMesh(0.10, 0.10, 0.4, L.mat('steel'), [-0.28, 0.95, 0], null, 10));
    add(hp, L.mesh(L.tube([[0, 0.7, 0], [0.3, 1.0, 0.2], [0.9, 1.2, 0.3], [1.4, 1.4, 0.2]], 0.04, 16, 6), L.mat('steel')));
    g.add(hp);
    /* 명판 800T */
    var plate = new T.Mesh(new T.PlaneGeometry(1.3, 0.34), new T.MeshBasicMaterial({
      map: L.labelTex('800 T', { w: 512, h: 136, size: 92, color: '#f4e2a0', bg: '#24272b', border: '#8d949c' }), transparent: false
    }));
    plate.position.set(0, 3.9, 1.185);
    g.add(plate);

    return {
      group: g, ram: ram, ramY: 2.0,
      setRam: function (v) { ram.position.y = v; }
    };
  };

  /* ───────────────────────── 블랭크 공급기 (디스태커) ───────────────────────── */
  L.destacker = function () {
    var g = new T.Group();
    var st = L.mat('steelDark'), yel = L.mat('safetyYellow');
    /* 팔레트 */
    add(g, L.box(1.9, 0.14, 1.4, 0.03, L.mat('concrete'), [0, 0.07, 0]));
    add(g, L.box(1.8, 0.06, 1.3, 0.02, L.mat('steel'), [0, 0.16, 0]));
    /* 블랭크 적재 */
    var n = 14, bh = 0.012;
    for (var i = 0; i < n; i++) {
      add(g, L.box(1.62, bh, 1.18, 0.02, L.mat('panel'), [0, 0.2 + i * (bh + 0.004), 0]));
    }
    add(g, L.box(1.66, 0.02, 1.2, 0.02, L.mat('panelDark'), [0, 0.2 + n * (bh + 0.004), 0]));
    /* 리프트 프레임 */
    [[-0.9, -0.62], [0.9, -0.62], [-0.9, 0.62], [0.9, 0.62]].forEach(function (p) {
      add(g, L.box(0.08, 1.5, 0.08, 0.02, st, [p[0], 0.75, p[1]]));
    });
    add(g, L.box(2.0, 0.10, 1.36, 0.02, st, [0, 1.5, 0]));
    add(g, L.box(1.9, 0.06, 0.10, 0.02, yel, [0, 1.58, 0.64]));
    add(g, L.box(1.9, 0.06, 0.10, 0.02, yel, [0, 1.58, -0.64]));
    /* 흡착 빔 */
    var beam = new T.Group();
    add(beam, L.box(0.16, 0.16, 1.4, 0.03, L.mat('aluminum'), [0, 0, 0]));
    for (var k = 0; k < 5; k++) {
      var pz = -0.56 + k * 0.28;
      add(beam, L.cylMesh(0.014, 0.014, 0.18, st, [0, -0.16, pz], null, 8));
      add(beam, L.cylMesh(0.045, 0.032, 0.05, L.mat('rubber'), [0, -0.27, pz], null, 10));
    }
    add(beam, L.cylMesh(0.05, 0.05, 0.3, L.mat('steel'), [0.1, 0.18, 0], null, 10));
    beam.position.set(0, 1.2, 0);
    g.add(beam);
    /* 안전 커튼 */
    add(g, L.box(0.06, 1.2, 0.06, 0.01, yel, [-1.05, 0.6, 0.72]));
    add(g, L.box(0.06, 1.2, 0.06, 0.01, yel, [-1.05, 0.6, -0.72]));
    return { group: g, beam: beam };
  };

  /* ───────────────────────── 롤러 컨베이어 ───────────────────────── */
  L.conveyor = function (len, opt) {
    opt = opt || {};
    var g = new T.Group();
    var st = L.mat('steelDark'), yel = L.mat('safetyYellow'), al = L.mat('aluminum');
    var w = opt.w || 1.25, h = opt.h || 0.62;
    /* 사이드 레일 */
    add(g, L.box(len, 0.12, 0.10, 0.02, st, [0, h, -w / 2]));
    add(g, L.box(len, 0.12, 0.10, 0.02, st, [0, h, w / 2]));
    add(g, L.box(len, 0.04, 0.08, 0.01, yel, [0, h + 0.08, -w / 2]));
    add(g, L.box(len, 0.04, 0.08, 0.01, yel, [0, h + 0.08, w / 2]));
    /* 다리 */
    var legs = Math.max(2, Math.round(len / 2.6));
    for (var i = 0; i <= legs; i++) {
      var x = -len / 2 + (len / legs) * i;
      [-1, 1].forEach(function (s) {
        add(g, L.box(0.09, h, 0.09, 0.015, st, [x, h / 2, s * (w / 2 - 0.06)]));
        add(g, L.box(0.24, 0.03, 0.24, 0.01, st, [x, 0.015, s * (w / 2 - 0.06)]));
      });
      add(g, L.box(0.06, 0.06, w * 0.9, 0.01, st, [x, h * 0.45, 0]));
    }
    /* 롤러 (인스턴스) */
    var gap = 0.17, n = Math.max(2, Math.floor(len / gap));
    var rGeo = L.cyl(0.045, 0.045, w * 0.86, 10);
    var inst = new T.InstancedMesh(rGeo, al, n);
    var m4 = new T.Matrix4(), q = new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, 0, 0));
    for (var k = 0; k < n; k++) {
      m4.compose(new T.Vector3(-len / 2 + 0.1 + k * gap, h + 0.03, 0), q, new T.Vector3(1, 1, 1));
      inst.setMatrixAt(k, m4);
    }
    inst.castShadow = true; inst.receiveShadow = true;
    g.add(inst);
    /* 기어드 모터 */
    add(g, L.box(0.22, 0.22, 0.22, 0.03, st, [len / 2 - 0.2, h - 0.05, w / 2 + 0.1]));
    add(g, L.cylMesh(0.08, 0.08, 0.16, L.mat('paintYellow'), [len / 2 - 0.2, h - 0.05, w / 2 + 0.24], [Math.PI / 2, 0, 0], 10));
    return g;
  };

  /* ───────────────────────── 안전 펜스 ───────────────────────── */
  L.fence = function (len, opt) {
    opt = opt || {};
    var g = new T.Group();
    var yel = L.mat('safetyYellow'), st = L.mat('steelDark');
    var h = opt.h || 2.0;
    /* 메쉬 패널 — 길이에 맞춰 격자 반복 */
    var mt = L.mat('meshMat').clone();
    mt.map = L.tex('mesh').clone();
    mt.map.needsUpdate = true;
    mt.map.wrapS = mt.map.wrapT = T.RepeatWrapping;
    mt.map.repeat.set(Math.max(1, Math.round(len / 1.1)), Math.max(1, Math.round((h - 0.1) / 1.1)));
    var mesh = new T.Mesh(new T.PlaneGeometry(len, h - 0.1), mt);
    mesh.position.set(0, h / 2, 0);
    mesh.castShadow = false; mesh.receiveShadow = true;
    g.add(mesh);
    /* 프레임 */
    add(g, L.box(len, 0.07, 0.07, 0.02, yel, [0, h, 0]));
    add(g, L.box(len, 0.05, 0.05, 0.02, st, [0, 0.06, 0]));
    add(g, L.box(len, 0.04, 0.04, 0.01, st, [0, h * 0.5, 0]));
    var posts = Math.max(2, Math.ceil(len / 2.4) + 1);
    for (var i = 0; i < posts; i++) {
      var x = -len / 2 + (len / (posts - 1)) * i;
      add(g, L.box(0.09, h + 0.12, 0.09, 0.02, yel, [x, (h + 0.12) / 2, 0]));
      add(g, L.box(0.26, 0.03, 0.26, 0.01, st, [x, 0.02, 0]));
    }
    g.userData.keep = true;
    return g;
  };

  /* ───────────────────────── 라이트 커튼 ───────────────────────── */
  L.curtain = function (h, opt) {
    opt = opt || {};
    var g = new T.Group();
    var yel = L.mat('safetyYellow'), st = L.mat('steelDark');
    h = h || 1.6;
    [-1, 1].forEach(function (s) {
      add(g, L.box(0.085, h, 0.085, 0.02, st, [0, h / 2, s * 0.55]));
      add(g, L.box(0.045, h * 0.72, 0.02, 0.008, L.mat('curtainGlow'), [0, h * 0.52, s * 0.55 + (s > 0 ? -0.046 : 0.046)]));
      add(g, L.box(0.26, 0.03, 0.26, 0.01, st, [0, 0.015, s * 0.55]));
    });
    g.userData.keep = true;
    return g;
  };

  /* ───────────────────────── AGV ───────────────────────── */
  L.agv = function () {
    var g = new T.Group();
    var body = L.mat('paintWhite'), st = L.mat('steelDark');
    add(g, L.box(1.5, 0.26, 0.95, 0.12, body, [0, 0.26, 0]));
    add(g, L.box(1.4, 0.08, 0.86, 0.03, st, [0, 0.42, 0]));
    /* 범퍼 */
    add(g, L.box(1.56, 0.10, 0.98, 0.05, L.mat('rubber'), [0, 0.14, 0]));
    /* 바퀴 */
    [[-0.5, -0.36], [0.5, -0.36], [-0.5, 0.36], [0.5, 0.36]].forEach(function (p) {
      add(g, L.cylMesh(0.14, 0.14, 0.10, L.mat('rubber'), [p[0], 0.14, p[1]], [Math.PI / 2, 0, 0], 14));
    });
    /* 센서 타워 */
    add(g, L.box(0.10, 0.55, 0.10, 0.02, st, [-0.62, 0.72, 0]));
    add(g, L.cylMesh(0.11, 0.11, 0.12, L.mat('blackOxide'), [-0.62, 1.02, 0], null, 12));
    add(g, L.cylMesh(0.085, 0.085, 0.02, L.mat('monitor'), [-0.62, 1.09, 0], null, 12));
    var led = new T.Mesh(L.rbox(1.3, 0.03, 0.03, 0.01), L.mat('ledStrip'));
    led.position.set(0, 0.47, 0.44);
    g.add(led);
    /* 적재물 */
    add(g, L.box(1.2, 0.5, 0.8, 0.03, L.mat('panelDark'), [0, 0.7, 0]));
    g.add(L.shadowDecal(1.9, 1.35, 0.5));
    g.userData.keep = true;
    return g;
  };

  /* ───────────────────────── 비전 게이트 ───────────────────────── */
  L.visionGate = function () {
    var g = new T.Group();
    var st = L.mat('steelDark'), al = L.mat('aluminum');
    [-1, 1].forEach(function (s) {
      add(g, L.box(0.14, 2.1, 0.14, 0.02, st, [0, 1.05, s * 0.95]));
    });
    add(g, L.box(0.16, 0.16, 2.05, 0.03, st, [0, 2.1, 0]));
    /* 카메라 */
    add(g, L.box(0.16, 0.16, 0.16, 0.03, L.mat('blackOxide'), [0.1, 2.0, 0]));
    add(g, L.cylMesh(0.07, 0.07, 0.10, L.mat('steel'), [0.1, 1.90, 0], [Math.PI / 2, 0, 0], 12));
    add(g, L.cylMesh(0.05, 0.05, 0.02, L.mat('glassLens'), [0.1, 1.845, 0], null, 12));
    /* 링 조명 */
    add(g, L.cylMesh(0.28, 0.28, 0.05, L.mat('ringLight'), [0.1, 1.80, 0], [Math.PI / 2, 0, 0], 18));
    /* 모니터 */
    add(g, L.box(0.5, 0.36, 0.06, 0.02, st, [-0.9, 1.4, 0.9]));
    add(g, L.box(0.44, 0.30, 0.02, 0.01, L.mat('monitor'), [-0.9, 1.4, 0.94]));
    g.userData.keep = true;
    return g;
  };

  /* ───────────────────────── 행거 이송 갠트리 ───────────────────────── */
  L.hangGantry = function (span) {
    var g = new T.Group();
    var st = L.mat('steelDark'), yel = L.mat('safetyYellow');
    span = span || 4;
    [-1, 1].forEach(function (s) {
      add(g, L.box(0.16, 4.2, 0.16, 0.03, st, [s * span / 2, 2.1, 0]));
      add(g, L.box(0.4, 0.06, 0.4, 0.02, st, [s * span / 2, 0.03, 0]));
    });
    add(g, L.box(span + 0.4, 0.22, 0.18, 0.03, yel, [0, 4.2, 0]));
    var trolley = new T.Group();
    add(trolley, L.box(0.5, 0.22, 0.36, 0.04, st, [0, 0, 0]));
    add(trolley, L.cylMesh(0.05, 0.05, 1.4, L.mat('steel'), [0, -0.72, 0], null, 8));
    add(trolley, L.box(0.22, 0.12, 0.10, 0.03, L.mat('steel'), [0, -1.44, 0]));
    add(trolley, L.box(0.10, 0.30, 0.10, 0.02, L.mat('paintOrange'), [0, -1.62, 0]));
    trolley.position.set(0, 4.0, 0);
    g.add(trolley);
    return { group: g, trolley: trolley };
  };

  /* ───────────────────────── 실러 유닛 · 스터드 피더 ───────────────────────── */
  L.sealerCabinet = function () {
    var g = new T.Group();
    var paint = L.mat('paintWhite'), st = L.mat('steelDark');
    add(g, L.box(0.9, 1.3, 0.65, 0.06, paint, [0, 0.65, 0]));
    add(g, L.box(0.8, 0.32, 0.03, 0.01, L.mat('monitor'), [0, 1.02, 0.34]));
    add(g, L.cylMesh(0.22, 0.22, 0.7, L.mat('hoseBlue'), [0.62, 0.7, 0], null, 16));
    add(g, L.cylMesh(0.05, 0.05, 0.5, st, [0.62, 1.28, 0], null, 8));
    var lamp = L.stackLight(true); lamp.position.set(-0.3, 1.32, 0.18); g.add(lamp);
    return g;
  };
  L.studFeeder = function () {
    var g = new T.Group();
    var st = L.mat('steelDark');
    add(g, L.box(0.7, 1.1, 0.7, 0.06, L.mat('paintWhite'), [0, 0.55, 0]));
    add(g, L.cylMesh(0.26, 0.18, 0.5, L.mat('glassDark'), [0, 1.35, 0], null, 14));
    add(g, L.cylMesh(0.05, 0.05, 0.7, L.mat('hoseBlue'), [0.42, 0.9, 0], null, 8));
    return g;
  };

  /* ───────────────────────── 벽 · 기둥 · 크레인 ───────────────────────── */
  L.wall = function (len, h, opt) {
    opt = opt || {};
    var g = new T.Group();
    var wallMat = L.mat('wallMat');
    var m = new T.Mesh(new T.PlaneGeometry(len, h), wallMat);
    m.position.set(0, h / 2, 0);
    m.receiveShadow = true;
    g.add(m);
    /* 창 (하부 채광) */
    var winMat = L.mat('window');
    for (var x = -len / 2 + 3; x < len / 2 - 1; x += 7.5) {
      var w = new T.Mesh(new T.PlaneGeometry(5.4, 1.5), winMat);
      w.position.set(x, h * 0.62, 0.02);
      g.add(w);
      var fr = L.box(5.6, 0.08, 0.12, 0.02, L.mat('steelDark'), [x, h * 0.62 + 0.79, 0.04]);
      g.add(fr);
      var fr2 = L.box(5.6, 0.08, 0.12, 0.02, L.mat('steelDark'), [x, h * 0.62 - 0.79, 0.04]);
      g.add(fr2);
      var mu = L.box(0.08, 1.55, 0.10, 0.02, L.mat('steelDark'), [x, h * 0.62, 0.04]);
      g.add(mu);
    }
    /* 기둥 (I빔) */
    var cols = Math.max(2, Math.round(len / 8) + 1);
    for (var i = 0; i < cols; i++) {
      var cx = -len / 2 + 0.4 + (len - 0.8) / (cols - 1) * i;
      var col = new T.Group();
      col.add(L.box(0.34, h, 0.10, 0.02, L.mat('steelDark'), [0, 0, 0]));
      col.add(L.box(0.10, h, 0.30, 0.02, L.mat('steelDark'), [0, 0, 0]));
      col.add(L.box(0.34, h, 0.10, 0.02, L.mat('steelDark'), [0, 0, 0]));
      col.position.set(cx, h / 2, 0.2);
      g.add(col);
      g.add(L.box(0.5, 0.06, 0.5, 0.02, L.mat('steelDark'), [cx, 0.03, 0.2]));
    }
    /* 배관 · 케이블 트레이 */
    var pipe = L.mesh(L.cyl(0.09, 0.09, len - 1, 10), L.mat('steel'), [0, h * 0.86, 0.45], [0, 0, Math.PI / 2]);
    g.add(pipe);
    var pipe2 = L.mesh(L.cyl(0.055, 0.055, len - 1, 8), L.mat('hoseBlue'), [0, h * 0.80, 0.52], [0, 0, Math.PI / 2]);
    g.add(pipe2);
    g.add(L.box(len - 1, 0.10, 0.34, 0.02, L.mat('steelDark'), [0, h * 0.72, 0.30]));
    return g;
  };

  L.gantryCrane = function (span, y, opt) {
    opt = opt || {};
    var g = new T.Group();
    var yel = L.mat('safetyYellow'), st = L.mat('steelDark');
    /* 주 girder */
    add(g, L.box(span, 0.55, 0.45, 0.05, yel, [0, y, 0]));
    add(g, L.box(span, 0.10, 0.50, 0.02, st, [0, y + 0.30, 0]));
    /* 트롤리 · 후크 */
    var tr = new T.Group();
    add(tr, L.box(0.7, 0.35, 0.7, 0.05, st, [0, -0.15, 0]));
    add(tr, L.cylMesh(0.04, 0.04, 1.6, L.mat('steel'), [0, -1.1, 0], null, 6));
    add(tr, L.box(0.18, 0.20, 0.12, 0.03, L.mat('paintOrange'), [0, -1.95, 0]));
    tr.position.set(opt.x || 0, y - 0.05, 0);
    g.add(tr);
    /* 레일 */
    add(g, L.box(span + 1, 0.15, 0.15, 0.03, st, [0, y + 0.45, -2.2]));
    add(g, L.box(span + 1, 0.15, 0.15, 0.03, st, [0, y + 0.45, 2.2]));
    return { group: g, trolley: tr };
  };

  /* 드럼통 · 라바콘 · 케이블 릴 */
  L.drum = function (color) {
    var g = new T.Group();
    var m = L.mat(color || 'drumBlue');
    g.add(L.cylMesh(0.29, 0.29, 0.86, m, [0, 0.43, 0], null, 16));
    g.add(L.cylMesh(0.305, 0.305, 0.05, L.mat('steelDark'), [0, 0.28, 0], null, 16));
    g.add(L.cylMesh(0.305, 0.305, 0.05, L.mat('steelDark'), [0, 0.58, 0], null, 16));
    g.add(L.cylMesh(0.30, 0.30, 0.03, L.mat('steelDark'), [0, 0.87, 0], null, 16));
    return g;
  };
  L.cone = function () {
    var g = new T.Group();
    g.add(L.box(0.26, 0.03, 0.26, 0.01, L.mat('blackOxide'), [0, 0.015, 0]));
    g.add(L.cylMesh(0.02, 0.10, 0.52, L.mat('coneOrange'), [0, 0.28, 0], null, 10));
    g.add(L.cylMesh(0.062, 0.075, 0.10, L.mat('reflective'), [0, 0.34, 0], null, 10));
    return g;
  };
  L.cableReel = function () {
    var g = new T.Group();
    [-1, 1].forEach(function (s) {
      g.add(L.cylMesh(0.42, 0.42, 0.06, L.mat('wood'), [0, 0, s * 0.26], [Math.PI / 2, 0, 0], 18));
    });
    g.add(L.cylMesh(0.30, 0.30, 0.46, L.mat('rubber'), [0, 0, 0], [Math.PI / 2, 0, 0], 16));
    g.add(L.box(0.9, 0.06, 0.06, 0.02, L.mat('steelDark'), [0, -0.44, 0]));
    return g;
  };

  /* ───────────────────────── 바닥 · 마킹 ───────────────────────── */
  L.floorMark = function (w, d, matName) {
    var m = new T.Mesh(new T.PlaneGeometry(w, d), L.mat(matName));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.012;
    m.receiveShadow = false;
    return m;
  };
  L.floorText = function (text, w, h, opt) {
    opt = opt || {};
    var m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({
      map: L.labelTex(text, { w: opt.pw || 512, h: opt.ph || 128, size: opt.size || 70, color: opt.color || '#e8b419', bg: opt.bg || null }),
      transparent: true, opacity: opt.opacity == null ? 0.9 : opt.opacity, depthWrite: false
    }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = opt.rot || 0;
    m.position.y = 0.014;
    return m;
  };

})();
