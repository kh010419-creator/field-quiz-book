/* =============================================================================
   SMART FACTORY TYCOON v3.2 — 설비(프레스·컨베이어·안전펜스·AGV·게이트)
   · 800톤 프레스: 개방 프레임 + 타이로드·크라운 리브·슬라이드·금형 클램프·사다리
   ============================================================================= */
(function () {
  'use strict';
  var L = window.SFL, T = window.THREE;

  function grp(x, y, z) { var g = new T.Group(); g.position.set(x || 0, y || 0, z || 0); return g; }
  function add(p, m) { p.add(m); return m; }

  /* ───────────────────────── 800톤 프레스 (v3.2 고밀도 조형) ───────────────────────── */
  L.press = function (opt) {
    opt = opt || {};
    var g = new T.Group();
    var iron = L.mat('castIron'), steel = L.mat('steelDark'), plate = L.mat('steel');
    var paint = L.mat('paintWhite'), yel = L.mat('safetyYellow'), blk = L.mat('blackOxide');

    /* ── 기초 · 베드 ── */
    add(g, L.box(4.5, 0.16, 3.5, 0.06, L.mat('concrete'), [0, 0.08, 0]));
    add(g, L.box(4.1, 0.06, 3.1, 0.03, steel, [0, 0.19, 0]));
    /* 베드 주물 (아래로 갈수록 넓어지는 테이퍼) */
    add(g, L.box(3.7, 0.26, 2.7, 0.10, paint, [0, 0.35, 0]));
    add(g, L.box(3.9, 0.34, 2.85, 0.12, paint, [0, 0.62, 0]));
    add(g, L.box(3.94, 0.05, 2.9, 0.02, plate, [0, 0.815, 0]));
    /* 베드 리브 · 앵커 볼트 */
    [-1.5, -0.5, 0.5, 1.5].forEach(function (x) {
      [-1, 1].forEach(function (s) {
        add(g, L.box(0.12, 0.30, 0.10, 0.02, iron, [x, 0.62, s * 1.44]));
      });
    });
    [[-1.75, -1.25], [1.75, -1.25], [-1.75, 1.25], [1.75, 1.25]].forEach(function (p) {
      add(g, L.cylMesh(0.09, 0.09, 0.14, iron, [p[0], 0.80, p[1]], null, 8));
      add(g, L.cylMesh(0.045, 0.045, 0.10, plate, [p[0], 0.87, p[1]], null, 6));
    });
    /* 볼스터 · T홈 */
    add(g, L.box(3.30, 0.20, 2.10, 0.04, plate, [0, 0.93, 0]));
    for (var ts = 0; ts < 7; ts++) {
      add(g, L.box(3.16, 0.022, 0.06, 0.008, blk, [0, 1.035, -0.84 + ts * 0.28]));
    }
    /* 하형 · 금형 클램프 · 다이 센서 */
    add(g, L.box(2.55, 0.34, 1.62, 0.05, L.mat('panelDark'), [0, 1.19, 0]));
    add(g, L.box(2.40, 0.06, 1.48, 0.02, plate, [0, 1.39, 0]));
    [[-1.24, 0], [1.24, 0], [0, -0.78], [0, 0.78]].forEach(function (p) {
      add(g, L.box(0.26, 0.10, 0.18, 0.03, yel, [p[0], 1.20, p[1]]));
      add(g, L.box(0.08, 0.20, 0.08, 0.02, steel, [p[0], 1.08, p[1]]));
    });
    /* 다이 쿠션 실린더 · 유압 배관 */
    add(g, L.cylMesh(0.16, 0.16, 0.42, steel, [0, 0.58, 0], null, 14));
    add(g, L.mesh(L.tube([[-0.9, 0.70, 1.30], [-1.35, 0.55, 1.42], [-1.85, 0.45, 1.30]], 0.035, 14, 6), L.mat('hoseBlue')));
    add(g, L.mesh(L.tube([[0.9, 0.70, 1.30], [1.35, 0.55, 1.42], [1.85, 0.45, 1.30]], 0.035, 14, 6), L.mat('hoseBlue')));

    /* ── 업라이트(프레임 기둥) — 플랜지 + 웨브 + 거셋 ── */
    var UPX = 1.62, UPZ = 1.02;
    [[-UPX, -UPZ], [UPX, -UPZ], [-UPX, UPZ], [UPX, UPZ]].forEach(function (p) {
      var s = p[0] < 0 ? -1 : 1;
      /* 기둥 본체 */
      add(g, L.box(0.30, 2.62, 0.44, 0.05, paint, [p[0], 2.16, p[1]]));
      /* 앞뒤 플랜지 */
      add(g, L.box(0.44, 2.62, 0.10, 0.02, paint, [p[0], 2.16, p[1] - 0.20]));
      add(g, L.box(0.44, 2.62, 0.10, 0.02, paint, [p[0], 2.16, p[1] + 0.20]));
      /* 안쪽 가이드 레일 (슬라이드가 타는 면) */
      add(g, L.box(0.07, 2.50, 0.16, 0.02, plate, [p[0] - s * 0.17, 2.16, p[1]]));
      /* 거셋 (베드 연결) */
      add(g, L.box(0.42, 0.40, 0.08, 0.02, iron, [p[0] - s * 0.16, 1.02, p[1]], [0, 0, s * 0.5]));
      add(g, L.box(0.42, 0.34, 0.08, 0.02, iron, [p[0] - s * 0.16, 3.32, p[1]], [0, 0, -s * 0.5]));
      /* 기둥 볼트 라인 */
      for (var ib = 0; ib < 5; ib++) {
        add(g, L.cylMesh(0.022, 0.022, 0.02, blk, [p[0], 1.35 + ib * 0.45, p[1] + 0.255], [Math.PI / 2, 0, 0], 6));
      }
      /* 급유 배관 (기둥 → 크라운) */
      add(g, L.mesh(L.tube([[p[0] + s * 0.18, 0.95, p[1]], [p[0] + s * 0.24, 1.7, p[1] + 0.1], [p[0] + s * 0.22, 2.9, p[1] + 0.12], [p[0] + s * 0.16, 3.5, p[1] + 0.1]], 0.018, 14, 5), L.mat('hoseBlue')));
    });

    /* ── 타이로드 (크라운 위로 너트가 보인다) ── */
    [[-UPX, -UPZ], [UPX, -UPZ], [-UPX, UPZ], [UPX, UPZ]].forEach(function (p) {
      add(g, L.cylMesh(0.055, 0.055, 3.95, plate, [p[0], 2.55, p[1]], null, 12));
      /* 크라운 위 너트 (육각) */
      add(g, L.cylMesh(0.16, 0.16, 0.24, steel, [p[0], 4.70, p[1]], null, 6));
      add(g, L.cylMesh(0.10, 0.10, 0.06, plate, [p[0], 4.85, p[1]], null, 6));
      /* 하부 너트 */
      add(g, L.cylMesh(0.14, 0.14, 0.20, steel, [p[0], 0.98, p[1]], null, 6));
    });

    /* ── 크라운 (상·하판 + 리브 + 측면 패널) ── */
    add(g, L.box(3.94, 0.20, 2.84, 0.05, iron, [0, 3.44, 0]));              /* 하판 */
    add(g, L.box(3.86, 0.62, 2.60, 0.10, paint, [0, 3.86, 0]));             /* 본체 */
    add(g, L.box(4.04, 0.16, 2.78, 0.04, paint, [0, 4.26, 0]));             /* 상판 */
    add(g, L.box(4.08, 0.05, 2.82, 0.02, paint, [0, 4.37, 0]));             /* 상판 커버 */
    /* 상판 리브 (앞뒤 5개 · 좌우 3개) */
    for (var rb = 0; rb < 5; rb++) {
      var rx = -1.44 + rb * 0.72;
      [-1, 1].forEach(function (sz) {
        add(g, L.box(0.07, 0.50, 0.14, 0.02, paint, [rx, 3.86, sz * 1.36]));
      });
    }
    [-1, 1].forEach(function (sx) {
      for (var k2 = 0; k2 < 3; k2++) {
        add(g, L.box(0.14, 0.50, 0.07, 0.02, paint, [sx * 1.99, 3.86, -0.84 + k2 * 0.84]));
      }
      /* 크라운 측면 통풍 루버 */
      for (var lv = 0; lv < 7; lv++) {
        add(g, L.box(0.02, 0.022, 1.6, 0.005, blk, [sx * 1.945, 3.66 + lv * 0.058, 0]));
      }
    });
    /* 크라운 전면 명판 · 볼트 */
    add(g, L.box(1.55, 0.40, 0.02, 0.01, plate, [0, 3.98, 1.311]));
    add(g, L.cylMesh(0.03, 0.03, 0.02, blk, [-1.7, 3.62, 1.31], [Math.PI / 2, 0, 0], 6));
    add(g, L.cylMesh(0.03, 0.03, 0.02, blk, [1.7, 3.62, 1.31], [Math.PI / 2, 0, 0], 6));

    /* ── 크라운 위: 유압 실린더 · 모터 · 플라이휠 가드 · 급유 매니폴드 ── */
    add(g, L.cylMesh(0.34, 0.38, 0.24, paint, [0, 4.50, 0], null, 20));
    add(g, L.cylMesh(0.44, 0.46, 0.58, L.mat('paintYellow'), [0, 4.86, 0], null, 20));
    add(g, L.cylMesh(0.16, 0.16, 0.70, plate, [0, 5.30, 0], null, 14));
    add(g, L.cylMesh(0.30, 0.30, 0.10, iron, [0, 5.00, 0], null, 18));
    L.bolts(g, 8, 0.40, 4.62, blk, 0.024);
    /* 압력계 (실린더 옆) */
    add(g, L.cylMesh(0.10, 0.10, 0.06, plate, [0.56, 4.72, 0.20], [Math.PI / 2, 0, 0], 14));
    add(g, L.cylMesh(0.085, 0.085, 0.03, L.mat('glassLens'), [0.56, 4.72, 0.235], [Math.PI / 2, 0, 0], 14));
    /* 모터 + 플라이휠 가드 */
    var mtr = grp(-1.10, 4.55, 0.62);
    add(mtr, L.box(1.05, 0.62, 0.74, 0.08, paint, [0, 0.30, 0]));
    add(mtr, L.box(1.08, 0.10, 0.78, 0.03, iron, [0, 0.0, 0]));
    for (var mf = 0; mf < 6; mf++) {
      add(mtr, L.box(0.90, 0.035, 0.035, 0.01, blk, [0, 0.10 + mf * 0.09, 0.38]));
    }
    add(mtr, L.cylMesh(0.09, 0.09, 0.20, iron, [0.60, 0.30, 0], [0, 0, Math.PI / 2], 12));
    add(mtr, L.box(0.16, 0.16, 0.30, 0.03, L.mat('paintOrange'), [-0.60, 0.30, 0]));   /* 팬 커버 */
    g.add(mtr);
    add(g, L.mesh(L.tube([[-0.58, 4.65, 0.62], [-0.25, 4.72, 0.35], [-0.05, 4.80, 0.20]], 0.05, 14, 6), L.mat('rubber')));
    /* 급유 매니폴드 */
    add(g, L.box(0.34, 0.16, 0.20, 0.03, steel, [1.30, 4.52, -0.55]));
    for (var lp = 0; lp < 4; lp++) {
      add(g, L.cylMesh(0.016, 0.016, 0.10, plate, [1.30, 4.44, -0.55 + lp * 0.05], null, 6));
    }
    add(g, L.mesh(L.tube([[1.45, 4.52, -0.55], [1.70, 4.40, -0.75], [1.80, 4.10, -0.90]], 0.02, 12, 5), L.mat('hoseBlue')));
    /* 리프팅 러그 4개 */
    [[-1.72, -1.18], [1.72, -1.18], [-1.72, 1.18], [1.72, 1.18]].forEach(function (p) {
      add(g, L.box(0.26, 0.12, 0.30, 0.03, yel, [p[0], 4.52, p[1]]));
      add(g, L.mesh(L.torus(0.10, 0.026, 14, 6), plate, [p[0], 4.61, p[1]], [0, Math.PI / 2, 0]));
    });

    /* ── 내부 백패널 · 작업등 · 하부 에이프런 (창 안이 검게 비지 않게) ── */
    add(g, L.box(3.02, 2.10, 0.06, 0.02, paint, [0, 2.16, -1.06]));
    add(g, L.box(2.94, 0.05, 0.10, 0.02, L.mat('glowWhite'), [0, 3.30, 0.62]));
    add(g, L.box(2.94, 0.05, 0.10, 0.02, L.mat('glowWhite'), [0, 3.30, -0.62]));
    add(g, L.box(3.02, 0.42, 0.06, 0.02, paint, [0, 1.38, 1.02]));
    add(g, L.box(3.02, 0.42, 0.06, 0.02, paint, [0, 1.38, -1.02]));

    /* ── 프론트/백 프레임 윈도 (개방형) ── */
    [-1, 1].forEach(function (sz) {
      /* 상·하 크로스 멤버 */
      add(g, L.box(3.05, 0.26, 0.16, 0.03, paint, [0, 3.28, sz * UPZ]));
      add(g, L.box(3.05, 0.22, 0.14, 0.03, paint, [0, 1.10, sz * UPZ]));
      /* 가드 메쉬 (성긴 창) */
      var gm = L.mat('meshMat').clone();
      gm.map = L.tex('mesh').clone(); gm.map.needsUpdate = true;
      gm.map.wrapS = gm.map.wrapT = T.RepeatWrapping;
      gm.map.repeat.set(22, 9);
      var mesh = new T.Mesh(L.rbox(3.0, 2.02, 0.04, 0.01), gm);
      mesh.position.set(0, 2.19, sz * (UPZ + 0.02));
      g.add(mesh);
      /* 창 프레임 세로 살 */
      [-1.5, -0.5, 0.5, 1.5].forEach(function (mx) {
        add(g, L.box(0.07, 2.02, 0.08, 0.02, yel, [mx, 2.19, sz * (UPZ + 0.03)]));
      });
    });
    /* 앞면 안전 게이트 (경첩 + 체인 + 손잡이) */
    var gate = new T.Group();
    add(gate, L.box(3.0, 0.08, 0.08, 0.02, yel, [0, 0.98, 0]));
    add(gate, L.box(3.0, 0.08, 0.08, 0.02, yel, [0, 0.06, 0]));
    [-1.46, 1.46].forEach(function (gx) {
      add(gate, L.box(0.08, 1.06, 0.08, 0.02, yel, [gx, 0.52, 0]));
    });
    var gmeshMat = L.mat('meshMat').clone();
    gmeshMat.map = L.tex('mesh').clone(); gmeshMat.map.needsUpdate = true;
    gmeshMat.map.wrapS = gmeshMat.map.wrapT = T.RepeatWrapping;
    gmeshMat.map.repeat.set(26, 10);
    var gmesh = new T.Mesh(new T.PlaneGeometry(2.9, 0.96), gmeshMat);
    gmesh.position.set(0, 0.52, 0);
    gate.add(gmesh);
    gate.position.set(0, 0.02, UPZ + 1.12);
    g.add(gate);
    /* 게이트 슬라이드 레일 */
    add(g, L.box(0.10, 0.06, 2.30, 0.02, steel, [-1.62, 1.04, UPZ + 0.60]));
    add(g, L.box(0.10, 0.06, 2.30, 0.02, steel, [1.62, 1.04, UPZ + 0.60]));
    /* 라이트 커튼 (앞 게이트 안쪽) */
    [-1, 1].forEach(function (s) {
      add(g, L.box(0.09, 1.55, 0.09, 0.02, blk, [s * 1.86, 0.80, UPZ + 1.30]));
      add(g, L.box(0.05, 1.15, 0.02, 0.008, L.mat('curtainGlow'), [s * 1.86, 0.82, UPZ + 1.30 - s * 0.05]));
    });

    /* ── 슬라이드(램) + 상형 + 가이드 슈 ── */
    var ram = grp(0, 2.35, 0);
    add(ram, L.box(3.02, 0.52, 1.94, 0.06, steel, [0, 0, 0]));
    add(ram, L.box(2.90, 0.34, 0.03, 0.02, paint, [0, -0.01, 0.985]));
    add(ram, L.box(3.06, 0.10, 1.98, 0.02, iron, [0, -0.22, 0]));
    add(ram, L.box(2.72, 0.12, 1.66, 0.03, plate, [0, -0.31, 0]));
    /* 상형 + 클램프 + 쿠션 핀 */
    add(ram, L.box(2.46, 0.40, 1.50, 0.05, L.mat('panelDark'), [0, -0.56, 0]));
    add(ram, L.box(2.30, 0.06, 1.38, 0.02, plate, [0, -0.79, 0]));
    [[-0.95, 0], [0.95, 0], [0, -0.62], [0, 0.62]].forEach(function (p) {
      add(ram, L.box(0.20, 0.09, 0.14, 0.02, yel, [p[0], -0.50, p[1]]));
    });
    /* 가이드 슈 8개 (기둥 레일을 감싼다) */
    [[-UPX, -UPZ], [UPX, -UPZ], [-UPX, UPZ], [UPX, UPZ]].forEach(function (p) {
      var s = p[0] < 0 ? -1 : 1;
      [-0.26, 0.26].forEach(function (dy) {
        add(ram, L.box(0.16, 0.18, 0.30, 0.02, iron, [p[0] - s * 0.06, dy, p[1]]));
        add(ram, L.box(0.10, 0.06, 0.20, 0.01, L.mat('aluminum'), [p[0] - s * 0.16, dy, p[1]]));
      });
    });
    /* 램 상단 피스톤 로드 연결부 */
    add(ram, L.cylMesh(0.18, 0.18, 0.24, plate, [0, 0.36, 0], null, 14));
    add(ram, L.cylMesh(0.11, 0.11, 0.50, steel, [0, 0.60, 0], null, 12));
    g.add(ram);
    /* 램 급유 호스 */
    [-1, 1].forEach(function (s2) {
      add(g, L.mesh(L.tube([[s2 * 1.30, 3.40, 1.12], [s2 * 1.48, 3.05, 1.18], [s2 * 1.44, 2.72, 1.10], [s2 * 1.30, 2.55, 0.98]], 0.032, 14, 6), L.mat('rubber')));
    });

    /* ── HMI · 조작반 · 스택램프 · 톤수 게이지 ── */
    var cab = grp(2.55, 0, 1.55);
    add(cab, L.box(0.80, 1.45, 0.48, 0.05, paint, [0, 0.73, 0]));
    add(cab, L.box(0.86, 0.06, 0.54, 0.02, iron, [0, 1.48, 0]));
    add(cab, L.box(0.66, 0.48, 0.04, 0.01, L.mat('monitor'), [0, 1.18, 0.25]));
    var scr = new T.Mesh(new T.PlaneGeometry(0.60, 0.42), new T.MeshBasicMaterial({
      map: L.hmiTex([
        { t: 'PRESS 800T', c: '#7fc4ff' },
        { t: 'STROKE 148/150' },
        { t: 'DIE  D-01', c: '#9fe6b6' },
        { t: 'LOAD  62%' },
        { t: 'SPM  22' }
      ], { title: 'CELL P-02' }),
      transparent: true
    }));
    scr.position.set(0, 1.18, 0.272);
    cab.add(scr);
    add(cab, L.box(0.54, 0.08, 0.30, 0.02, steel, [0, 0.92, 0.27]));
    /* 버튼 3개 */
    add(cab, L.cylMesh(0.045, 0.045, 0.03, L.mat('green'), [-0.14, 0.98, 0.29], [Math.PI / 2, 0, 0], 10));
    add(cab, L.cylMesh(0.045, 0.045, 0.03, L.mat('red'), [0, 0.98, 0.29], [Math.PI / 2, 0, 0], 10));
    add(cab, L.cylMesh(0.045, 0.045, 0.03, L.mat('amber'), [0.14, 0.98, 0.29], [Math.PI / 2, 0, 0], 10));
    /* 톤수 게이지 (원형 다이얼) */
    add(cab, L.cylMesh(0.13, 0.13, 0.04, plate, [0.0, 1.46, 0.02], [Math.PI / 2, 0, 0], 18));
    add(cab, L.cylMesh(0.105, 0.105, 0.02, L.mat('glassLens'), [0.0, 1.46, 0.045], [Math.PI / 2, 0, 0], 18));
    var lamp = L.stackLight(true);
    lamp.position.set(-0.26, 1.55, 0);
    cab.add(lamp);
    g.add(cab);

    /* ── 유압 유닛 (어큐뮬레이터 · 펌프 · 오일 탱크) ── */
    var hp = grp(-2.75, 0, 1.05);
    add(hp, L.box(1.10, 0.85, 1.00, 0.06, paint, [0, 0.43, 0]));
    add(hp, L.box(1.14, 0.08, 1.04, 0.02, iron, [0, 0.88, 0]));
    add(hp, L.cylMesh(0.20, 0.22, 0.70, paint, [0.30, 1.18, 0], null, 14));
    add(hp, L.cylMesh(0.10, 0.10, 0.45, plate, [-0.24, 1.16, 0], null, 10));
    add(hp, L.cylMesh(0.07, 0.07, 0.10, blk, [-0.24, 1.42, 0], null, 8));
    for (var hb = 0; hb < 5; hb++) {
      add(hp, L.box(0.90, 0.03, 0.03, 0.01, blk, [0, 0.18 + hb * 0.12, 0.51]));
    }
    /* 오일 사이트 · 압력계 */
    add(hp, L.cylMesh(0.06, 0.06, 0.03, L.mat('glassLens'), [-0.42, 0.62, 0.52], [Math.PI / 2, 0, 0], 12));
    add(hp, L.box(0.10, 0.26, 0.02, 0.005, L.mat('glassLens'), [0.16, 0.62, 0.52]));
    add(hp, L.mesh(L.tube([[0.30, 1.45, 0], [0.55, 1.62, 0.25], [0.95, 1.55, 0.45], [1.35, 1.35, 0.35]], 0.04, 16, 6), plate));
    g.add(hp);

    /* ── 정비 캣워크 · 사다리 (크라운 위 접근) ── */
    var cw = grp(-2.05, 4.40, 0);
    add(cw, L.box(0.95, 0.05, 2.30, 0.02, L.mat('steelDark'), [0, 0, 0]));
    for (var cg2 = 0; cg2 < 9; cg2++) {
      add(cw, L.box(0.88, 0.02, 0.03, 0.006, L.mat('steel'), [0, 0.035, -1.02 + cg2 * 0.255]));
    }
    [-1, 1].forEach(function (s3) {
      add(cw, L.box(0.05, 0.95, 0.05, 0.01, yel, [s3 * 0.44, 0.50, -1.10]));
      add(cw, L.box(0.05, 0.95, 0.05, 0.01, yel, [s3 * 0.44, 0.50, 1.10]));
      add(cw, L.box(0.05, 0.05, 2.24, 0.01, yel, [s3 * 0.44, 0.96, 0]));
      add(cw, L.box(0.05, 0.05, 2.24, 0.01, yel, [s3 * 0.44, 0.50, 0]));
      add(cw, L.box(0.55, 0.05, 0.05, 0.01, yel, [s3 * 0.20, 0.96, 0]));
    });
    g.add(cw);
    /* 사다리 */
    var ld = grp(2.05, 0, -1.15);
    [-1, 1].forEach(function (s4) {
      add(ld, L.box(0.06, 4.45, 0.06, 0.01, yel, [s4 * 0.26, 2.22, 0]));
    });
    for (var rung = 0; rung < 11; rung++) {
      add(ld, L.box(0.46, 0.035, 0.035, 0.008, steel, [0, 0.35 + rung * 0.38, 0]));
    }
    /* 사다리 상단 안전 케이지 (링 + 세로 바) */
    [2.62, 3.42].forEach(function (cy) {
      add(ld, L.mesh(L.torus(0.42, 0.022, 16, 5), yel, [0, cy, 0.24], [Math.PI / 2, 0, 0]));
    });
    [-1, 1].forEach(function (s5) {
      add(ld, L.box(0.03, 0.86, 0.03, 0.006, yel, [s5 * 0.40, 3.02, 0.24]));
    });
    g.add(ld);

    /* ── 명판 800T ── */
    var pl = new T.Mesh(new T.PlaneGeometry(1.20, 0.32), new T.MeshBasicMaterial({
      map: L.labelTex('800 T', { w: 512, h: 136, size: 92, color: '#f4e2a0', bg: '#24272b', border: '#8d949c' }), transparent: false
    }));
    pl.position.set(0, 3.98, 1.318);
    g.add(pl);
    /* 크라운 전면 경고 라벨 */
    var wl = new T.Mesh(new T.PlaneGeometry(0.66, 0.18), new T.MeshBasicMaterial({
      map: L.labelTex('DANGER · CRUSH', { w: 384, h: 96, size: 40, color: '#ffe08a', bg: '#141414', border: '#ffb020' }), transparent: false
    }));
    wl.position.set(1.38, 3.98, 1.318);
    g.add(wl);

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
  /* v3.4 — 컨베이어 벨트 표면과 스크롤 애니메이션 (정지한 롤러만 있으면 멈춰 보임) */
  var BELT_TEX = null, BELTS = [];
  L.clearBelts = function () { BELTS.length = 0; };
  L.scrollBelts = function (dt) {
    if (!dt) return;
    for (var i = 0; i < BELTS.length; i++) {
      var b = BELTS[i];
      b.offset.x -= dt * 1.15;
      if (b.offset.x < -1000) b.offset.x += 1000;
    }
  };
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
    /* 벨트 표면 — 미끄러지며 흐르는 슬랫 패턴 */
    if (!BELT_TEX) {
      BELT_TEX = L.canvasTex(64, 64, function (gg, cw, ch) {
        gg.fillStyle = '#252b32'; gg.fillRect(0, 0, cw, ch);
        for (var k = 0; k < cw; k += 16) {
          gg.fillStyle = 'rgba(0,0,0,.5)'; gg.fillRect(k, 0, 4, ch);
          gg.fillStyle = 'rgba(190,210,235,.14)'; gg.fillRect(k + 4, 0, 2, ch);
        }
        gg.fillStyle = 'rgba(140,165,195,.10)'; gg.fillRect(0, 8, cw, 3);
        gg.fillStyle = 'rgba(0,0,0,.28)'; gg.fillRect(0, 52, cw, 3);
      }, { aniso: 4 });
    }
    var bt = BELT_TEX.clone();
    bt.needsUpdate = true;
    bt.wrapS = bt.wrapT = T.RepeatWrapping;
    bt.repeat.set(Math.max(2, Math.round(len / 0.62)), 1);
    BELTS.push(bt);
    var belt = new T.Mesh(new T.PlaneGeometry(len - 0.06, w * 0.74),
      new T.MeshStandardMaterial({ map: bt, color: 0xb7c1cc, roughness: 0.74, metalness: 0.22 }));
    belt.rotation.x = -Math.PI / 2;
    belt.position.set(0, h + 0.086, 0);
    belt.receiveShadow = true;
    g.add(belt);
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
  /* ───────────────────────── 출하 트럭 (v3.5) ─────────────────────────
     교대 납품이 끝나면 도크로 들어와 짐을 싣고 나가는 5톤 윙바디.
     차체는 상자 하나가 아니라 캡·도어선·휠하우스·범퍼·미러·테일램프·
     윙 도어까지 잡아 실루엣이 트럭으로 읽히게 한다. */
  L.truck = function () {
    var g = new T.Group();
    var cabBody = L.mat('paintWhite'), panel = L.mat('paintWhite'), box = L.mat('panelDark'), st = L.mat('steelDark');
    var rub = L.mat('rubber'), glass = L.mat('glassDark'), lamp = L.mat('red');
    /* 섀시 레일 */
    add(g, L.box(6.6, 0.22, 1.5, 0.04, st, [0, 0.72, 0]));
    /* 캡 (앞쪽 -x) */
    add(g, L.box(1.85, 1.35, 2.16, 0.18, cabBody, [-2.25, 1.55, 0]));
    add(g, L.box(1.55, 0.62, 1.98, 0.10, cabBody, [-2.35, 2.35, 0]));
    add(g, L.box(1.30, 0.52, 1.92, 0.04, glass, [-2.50, 2.32, 0]));
    [-1, 1].forEach(function (s) {
      add(g, L.box(0.95, 0.46, 0.06, 0.02, glass, [-2.25, 2.28, s * 1.10]));
      /* 미러 */
      add(g, L.box(0.06, 0.34, 0.06, 0.02, st, [-3.02, 2.30, s * 1.22]));
      add(g, L.box(0.05, 0.26, 0.16, 0.02, st, [-3.02, 2.22, s * 1.30]));
    });
    /* 범퍼 · 헤드램프 · 그릴 */
    add(g, L.box(0.30, 0.44, 2.20, 0.06, st, [-3.14, 0.92, 0]));
    add(g, L.box(0.14, 0.22, 0.44, 0.03, L.mat('glowWhite'), [-3.10, 1.28, -0.78]));
    add(g, L.box(0.14, 0.22, 0.44, 0.03, L.mat('glowWhite'), [-3.10, 1.28, 0.78]));
    for (var gr = 0; gr < 4; gr++) add(g, L.box(0.06, 0.07, 1.20, 0.01, st, [-3.09, 1.02 + gr * 0.10, 0]));
    /* 윙바디 (짐칸) */
    add(g, L.box(4.55, 2.30, 2.28, 0.06, panel, [0.55, 2.02, 0]));
    add(g, L.box(4.62, 0.10, 2.34, 0.02, L.mat('aluminum'), [0.55, 3.18, 0]));
    /* 측면 러브레일 · 업라이트 (상자 실루엣이 검은 덩어리로 보이지 않게) */
    [1.13, -1.13].forEach(function (s2) {
      add(g, L.box(4.5, 0.08, 0.05, 0.01, L.mat('aluminum'), [0.55, 1.35, s2]));
      add(g, L.box(4.5, 0.06, 0.04, 0.01, L.mat('aluminum'), [0.55, 2.95, s2]));
      [-1.5, -0.4, 0.7, 1.8].forEach(function (dx) {
        add(g, L.box(0.10, 2.24, 0.05, 0.01, st, [dx, 2.02, s2]));
      });
    });
    /* 회사 색 띠 (측면 하단) */
    [1.16, -1.16].forEach(function (s3) {
      add(g, L.box(4.40, 0.22, 0.03, 0.01, L.mat('safetyYellow'), [0.55, 1.16, s3]));
    });
    /* 윙 도어 패널 이음매 */
    for (var d2 = 0; d2 < 4; d2++) {
      add(g, L.box(0.04, 2.14, 0.03, 0.01, st, [-1.35 + d2 * 1.12, 2.02, 1.16]));
    }
    add(g, L.box(0.10, 2.10, 2.30, 0.02, L.mat('aluminum'), [2.84, 2.02, 0]));
    /* 테일램프 · 번호판 */
    add(g, L.box(0.10, 0.20, 0.30, 0.02, lamp, [2.90, 0.96, -0.85]));
    add(g, L.box(0.10, 0.20, 0.30, 0.02, lamp, [2.90, 0.96, 0.85]));
    add(g, L.box(0.06, 0.24, 0.72, 0.01, L.mat('reflective'), [2.92, 1.28, 0]));
    /* 휠하우스 · 바퀴 (앞 2 + 뒤 4) */
    [[-2.25, -1.06], [-2.25, 1.06], [1.35, -1.06], [1.35, 1.06], [2.35, -1.06], [2.35, 1.06]].forEach(function (p) {
      add(g, L.cylMesh(0.52, 0.52, 0.34, rub, [p[0], 0.56, p[1]], [Math.PI / 2, 0, 0], 18));
      add(g, L.cylMesh(0.26, 0.26, 0.36, L.mat('aluminum'), [p[0], 0.56, p[1]], [Math.PI / 2, 0, 0], 14));
    });
    /* 적재 판넬 (짐칸 안) */
    [-0.5, 0, 0.5].forEach(function (dz) {
      add(g, L.box(3.6, 0.05, 0.62, 0.02, L.mat('panel'), [0.4, 0.94, dz]));
    });
    g.add(L.shadowDecal(7.4, 3.4, 0.55));
    g.userData.keep = true;
    return g;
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
