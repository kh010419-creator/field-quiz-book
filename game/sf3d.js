/* =============================================================================
   SMART FACTORY TYCOON v3.0 — 3D 공장 씬 · 시뮬레이션 (Kroong Studio)
   -----------------------------------------------------------------------------
   · THREE.js r149 · PBR · 그림자 · 아이소풍 앵글 카메라
   · 6축 로봇을 펜던트로 직접 조그·티칭 → 저장한 궤적 그대로 AUTO 재생
   · 간섭 구역 인터록(WAIT DI) · 미설정 시 실제 충돌 정지
   ============================================================================= */
window.SF3D = (function () {
  'use strict';
  var T = window.THREE, L = window.SFL;
  if (!T || !L) return { available: false };
  if (T.ColorManagement) { T.ColorManagement.legacyMode = false; T.ColorManagement.enabled = true; }

  /* ───────────────────────── 라인 정의 ───────────────────────── */
  var LANE = {
    P: { id: 'P', z: 7.6, x0: -19.2, x1: 13.6, speed: 1.55, gap: 5.6, kind: 'part', max: 5 },
    A: { id: 'A', z: -4.6, x0: -19.2, x1: 14.0, speed: 0.92, gap: 8.6, kind: 'biw', max: 4 },
    B: { id: 'B', z: 2.3, x0: -19.2, x1: 14.0, speed: 0.92, gap: 8.6, kind: 'biw', max: 4 }
  };
  var P_ST = [
    { id: 'ds', x: -16.4, dwell: 1.2, tag: 'P-01', name: '블랭크 공급' },
    { id: 'press', x: -10.8, dwell: 1.9, tag: 'P-02', name: '프레스 성형' },
    { id: 'hem', x: -5.2, dwell: 1.5, tag: 'P-03', name: '헴밍·조립', key: 'hem' },
    { id: 'pweld', x: 0.4, dwell: 1.4, tag: 'P-04', name: '스폿 용접', key: 'pweld' },
    { id: 'pqc', x: 6.0, dwell: 1.1, tag: 'P-05', name: '치수·비전 검사', key: 'pqc' }
  ];
  var A_ST = [
    { id: 'biw_in', x: -15.6, dwell: 2.0, tag: 'A-01', name: '판넬 투입', key: 'biw' },
    { id: 'jig', x: -11.0, dwell: 2.6, tag: 'A-02', name: '지그 안착', key: 'biw' },
    { id: 'spot', x: -6.4, dwell: 3.0, tag: 'A-03', name: '스폿 용접', key: 'spot' },
    { id: 'sealer', x: -1.8, dwell: 2.4, tag: 'A-04', name: '실러 도포', key: 'sealer' },
    { id: 'stud', x: 2.8, dwell: 2.2, tag: 'A-05', name: '스터드 용접', key: 'stud' },
    { id: 'inspect', x: 7.4, dwell: 1.8, tag: 'A-06', name: '비전 검사', key: 'inspect' },
    { id: 'hang', x: 12.0, dwell: 2.2, tag: 'A-07', name: '행거 이송', key: 'hang' }
  ];
  var STATIONS = { P: P_ST, A: A_ST, B: A_ST };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* ───────────────────────── 3x3 선형계 ───────────────────────── */
  function inv3(m) {
    var a = m[0][0], b = m[0][1], c = m[0][2],
      d = m[1][0], e = m[1][1], f = m[1][2],
      g = m[2][0], h = m[2][1], i = m[2][2];
    var A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
    var det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-12) return null;
    var id = 1 / det;
    return [
      [A * id, (c * h - b * i) * id, (b * f - c * e) * id],
      [B * id, (a * i - c * g) * id, (c * d - a * f) * id],
      [C * id, (b * g - a * h) * id, (a * e - b * d) * id]
    ];
  }
  function mul3(m, v) {
    return [
      m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
      m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
      m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]
    ];
  }

  /* ───────────────────────── create ───────────────────────── */
  function create(canvas, opts) {
    opts = opts || {};
    var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    /* v3.3 — 저사양(절전) 모드: 픽셀비 1·그림자 끔·파티클 감소 */
    var QUALITY = 'high';
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    /* GPU 메모리 부족으로 컨텍스트를 잃으면 흰 화면 대신 복구를 시도한다 */
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      var n = document.getElementById('nogl');
      if (n) { n.textContent = '그래픽 메모리가 부족해 3D 화면을 다시 불러오는 중입니다…'; n.hidden = false; }
    }, false);
    canvas.addEventListener('webglcontextrestored', function () {
      var n = document.getElementById('nogl');
      if (n) n.hidden = true;
      try { resize(); } catch (err) { }
    }, false);

    var scene = new T.Scene();
    scene.background = new T.Color(0x080c11);
    scene.fog = new T.Fog(0x0b1117, 70, 210);

    var camera = new T.PerspectiveCamera(34, 1, 0.4, 220);
    camera.position.set(12, 22, 28);

    /* 환경맵 */
    var envTex = L.buildEnvMap(renderer);
    scene.environment = envTex;
    L.setEnv(envTex);

    /* ── 조명 ── */
    /* 개념 렌더처럼 위에서 비스듬히 떨어지는 강한 키 + 차가운 하늘 반사광 */
    var hemi = new T.HemisphereLight(0x9dbde4, 0x1a1c20, 0.26);
    scene.add(hemi);
    var key = new T.DirectionalLight(0xfffaf3, 3.1);
    key.position.set(13, 32, 14);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -30; key.shadow.camera.right = 30;
    key.shadow.camera.top = 26; key.shadow.camera.bottom = -26;
    key.shadow.camera.near = 2; key.shadow.camera.far = 90;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.03;
    scene.add(key);
    scene.add(key.target);
    key.target.position.set(-4, 0, 1);

    var rim = new T.DirectionalLight(0x86aaff, 0.34);
    rim.position.set(-26, 15, -20);
    scene.add(rim);

    var fill = new T.DirectionalLight(0xffd7a8, 0.20);
    fill.position.set(-12, 7, 30);
    scene.add(fill);


    /* 셀 스포트 (그림자 없이 밝기만) — 바닥을 태우지 않도록 낮고 좁게 */
    var CELL_LIGHTS = [];
    [[-16.4, 7.6], [-5.2, 7.6], [0.4, 7.6], [-11, -6.2], [-11, 4.0], [-1.8, -2.8], [2.8, -2.8], [-1.8, 4.5], [2.8, 4.5]].forEach(function (p) {
      var pl = new T.PointLight(0xffe7c8, 2.4, 9.0, 2);
      pl.position.set(p[0], 5.8, p[1]);
      scene.add(pl);
      CELL_LIGHTS.push(pl);
    });

    /* ── 바닥 · 벽 ── */
    var world = new T.Group();
    scene.add(world);

    /* ── 바닥: 노후 콘크리트 (골재·균열·오일얼룩·타설 이음매) ── */
    var floorMat = new T.MeshStandardMaterial({
      map: L.tex('concreteA'), color: 0xc6c8c7, roughness: 1.0, metalness: 0.05,
      roughnessMap: L.tex('concreteR'), normalMap: L.tex('concreteN'), envMapIntensity: 0.14
    });
    floorMat.normalScale = new T.Vector2(0.9, 0.9);
    var floor = new T.Mesh(new T.PlaneGeometry(76, 52), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(-3.5, 0, 4.2);
    floor.receiveShadow = true;
    world.add(floor);

    /* ── 바닥 데칼: 대형 오염 · 기름 얼룩 · 타이어 자국 · 배수 그레이팅 ── */
    world.add(L.decal(L.tex('macroA'), 76, 52, { x: -3.5, z: 4.2, opacity: 0.55, y: 0.008, order: 1 }));
    var stainTex = L.tex('stainA');
    [[-11.9, 10.7, 4.6, 3.0, 0.2], [-5.4, 10.3, 3.6, 2.4, 1.1], [0.6, 10.1, 3.0, 2.1, 2.2],
     [-11.2, 4.3, 3.8, 2.5, 0.6], [-1.4, 4.1, 3.2, 2.1, 1.7], [7.4, 4.0, 2.6, 1.7, 0.9],
     [-6.6, 6.5, 2.2, 1.5, 2.4], [3.6, 6.3, 2.0, 1.4, 0.4], [-16.6, 8.4, 3.0, 2.0, 1.2]
    ].forEach(function (s) {
      world.add(L.decal(stainTex, s[2], s[3], { x: s[0], z: s[1], rot: s[4], opacity: 0.55, color: 0x8a8074, y: 0.0105 }));
    });
    /* 지게차·AGV가 다니는 통로의 타이어 자국 */
    var trackTex = L.texRep('trackA', 6, 1);
    [[-4.0, 5.05, 30, 1.9, 0.34], [2.0, 12.2, 26, 1.9, 0.26]].forEach(function (t) {
      world.add(L.decal(trackTex, t[2], t[3], { x: t[0], z: t[1], opacity: t[4], y: 0.0095 }));
    });
    /* 배수 그레이팅 — 개념 렌더의 바닥 채널 */
    function grate(x, z, len, rot) {
      var g = new T.Group();
      var chan = new T.Mesh(new T.PlaneGeometry(len, 0.66), new T.MeshBasicMaterial({ color: 0x1b2026 }));
      chan.rotation.x = -Math.PI / 2; chan.position.y = 0.006;
      g.add(chan);
      var gm = new T.MeshStandardMaterial({
        map: L.texRep('grateA', len / 2.4, 1), metalness: 0.92, roughness: 0.42,
        normalMap: L.texRep('grateN', len / 2.4, 1), envMapIntensity: 1.0
      });
      gm.normalScale = new T.Vector2(0.85, 0.85);
      var gr = new T.Mesh(new T.PlaneGeometry(len, 0.62), gm);
      gr.rotation.x = -Math.PI / 2; gr.position.y = 0.0145;
      g.add(gr);
      g.position.set(x, 0, z);
      if (rot) g.rotation.y = rot;
      world.add(g);
      return g;
    }
    grate(-2.6, 13.9, 12.4, 0);
    grate(11.2, -7.4, 10.5, 0);
    grate(-13.2, 1.2, 8.4, 0);

    /* 바닥 안전 라인 · 구획 (도장이 벗겨진 황색) */
    function mark(w, d, x, z, texName, rot, rep) {
      var t = L.texRep(texName, rep ? rep[0] : Math.max(1, Math.round(w / 1.2)), rep ? rep[1] : 1);
      var mat = new T.MeshStandardMaterial({
        map: t, transparent: true, opacity: 0.86, depthWrite: false,
        roughness: 0.68, metalness: 0.06, envMapIntensity: 0.25
      });
      var m = new T.Mesh(new T.PlaneGeometry(w, d), mat);
      m.rotation.x = -Math.PI / 2;
      if (rot) m.rotation.z = rot;
      m.position.set(x, 0.013, z);
      m.renderOrder = 2;
      world.add(m);
      return m;
    }
    /* 노란 통행 경계선 */
    function lineMark(w, d, x, z, color) {
      var t = L.texRep('wornA', Math.max(1, w / 1.8), 1);
      var m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshStandardMaterial({
        map: t, color: color == null ? 0xd8a716 : color, transparent: true, opacity: 0.9,
        roughness: 0.62, metalness: 0.05, depthWrite: false, envMapIntensity: 0.3
      }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.014, z); m.renderOrder = 2;
      world.add(m);
    }
    lineMark(34.5, 0.12, -2.4, 4.95);
    lineMark(34.5, 0.12, -2.4, 5.15);
    lineMark(34.5, 0.12, -2.4, -1.55);
    lineMark(34.5, 0.12, -2.4, -1.35);
    /* 안전 표시 (로봇 셀 앞 해저드) */
    [-16.4, -11.0, -5.2, -1.8, 0.4, 2.8].forEach(function (x, i) {
      mark(3.8, 1.15, x, i < 3 ? 9.55 : -2.55, 'stripe');
    });
    /* 통로 화살표 */
    mark(2.4, 0.9, -18, 5.05, 'stripe', Math.PI / 2);
    /* 셀 명판 */
    world.add(L.floorText('PRESS 800T', 4.2, 1.05, { color: '#c9a227', opacity: 0.55 }));
    world.children[world.children.length - 1].position.set(-10.8, 0.016, 12.2);
    world.add(L.floorText('BIW LINE A', 5.4, 1.35, { color: '#5f9ad0', opacity: 0.4 }));
    world.children[world.children.length - 1].position.set(-9, 0.016, -8.9);
    world.add(L.floorText('BIW LINE B', 5.4, 1.35, { color: '#4fb9b4', opacity: 0.4 }));
    world.children[world.children.length - 1].position.set(-9, 0.016, -0.4);
    world.add(L.floorText('KROONG STUDIO', 3.6, 0.9, { color: '#8fa3c2', opacity: 0.35 }));
    world.children[world.children.length - 1].position.set(3.4, 0.016, 12.6);

    /* 뒤 벽 */
    var wall = L.wall(46, 7.2);
    wall.position.set(-3, 0, -11.9);
    world.add(wall);
    /* 좌우 벽 */
    var wallL = L.wall(32, 7.2);
    wallL.position.set(-25.4, 0, 3.5); wallL.rotation.y = Math.PI / 2;
    world.add(wallL);
    var wallR = L.wall(20, 6.2);
    wallR.position.set(19.2, 0, 7.5); wallR.rotation.y = -Math.PI / 2;
    world.add(wallR);

    /* 후방 벽 상단 등기구 (천장 구조물은 화면을 가려 생략) */
    for (var lx = -22; lx <= 18; lx += 5) {
      var fixture = new T.Group();
      fixture.add(L.box(3.2, 0.10, 0.30, 0.03, L.mat('steelDark'), [0, 0, 0]));
      fixture.add(L.box(3.0, 0.05, 0.22, 0.02, L.mat('glowWhite'), [0, -0.06, 0]));
      fixture.position.set(lx, 6.55, -9.5);
      world.add(fixture);
    }
    /* 바닥 안전 펜스 (라인 바깥) */
    var fenceBack = L.fence(40);
    fenceBack.position.set(-4, 0, -9.2);
    world.add(fenceBack);
    var fenceR = L.fence(18); fenceR.position.set(15.6, 0, 1.0); fenceR.rotation.y = Math.PI / 2; world.add(fenceR);

    /* 공장 비품 — 공구함 · 팔레트 · 소화기 · 기둥 표지 */
    function cabinet(x, z, rot, w, h, d, col) {
      var g = new T.Group();
      g.add(L.box(w, h, d, 0.04, L.mat(col || 'paintWhite'), [0, h / 2, 0]));
      g.add(L.box(w * 0.92, 0.02, 0.02, 0.005, L.mat('steelDark'), [0, h * 0.55, d / 2 + 0.01]));
      g.add(L.box(w * 0.92, 0.02, 0.02, 0.005, L.mat('steelDark'), [0, h * 0.35, d / 2 + 0.01]));
      g.position.set(x, 0, z); g.rotation.y = rot || 0;
      world.add(g);
    }
    cabinet(-20.5, 10.6, 0, 1.2, 1.6, 0.6);
    cabinet(-20.5, 9.0, 0, 1.2, 1.6, 0.6, 'paintYellow');
    cabinet(14.6, 9.2, -1.2, 1.0, 1.5, 0.55);

    /* 유압 밸브 블록 — 프레스 앞 유지보수 구역 (개념 렌더 전경의 매니폴드) */
    function valveBlock(x, z, rot) {
      var g = new T.Group();
      var iron = L.mat('castIron'), st = L.mat('steel'), hose = L.mat('hoseBlue');
      g.add(L.box(1.10, 0.62, 0.72, 0.05, L.mat('paintWhite'), [0, 0.31, 0]));
      g.add(L.box(1.14, 0.06, 0.76, 0.02, st, [0, 0.62, 0]));
      g.add(L.box(0.98, 0.10, 0.58, 0.02, iron, [0, 0.69, 0]));
      /* 밸브 솔레노이드 · 조절 핸들 */
      for (var i = 0; i < 5; i++) {
        var vx = -0.40 + i * 0.20;
        g.add(L.box(0.10, 0.30, 0.12, 0.02, L.mat('blackOxide'), [vx, 0.80, 0.10]));
        g.add(L.cylMesh(0.035, 0.035, 0.06, L.mat('red'), [vx, 0.98, 0.10], null, 8));
        g.add(L.cylMesh(0.016, 0.016, 0.30, hose, [vx, 0.72, -0.20], [0.5, 0, 0], 6));
        g.add(L.cylMesh(0.020, 0.020, 0.26, st, [vx, 0.60, 0.34], [Math.PI / 2, 0, 0], 6));
      }
      /* 압력계 */
      g.add(L.cylMesh(0.075, 0.075, 0.05, st, [0.46, 0.86, 0.06], [Math.PI / 2, 0, 0], 12));
      g.add(L.cylMesh(0.062, 0.062, 0.02, L.mat('glassLens'), [0.46, 0.86, 0.10], [Math.PI / 2, 0, 0], 12));
      /* 바닥 배관 */
      g.add(L.mesh(L.tube([[-0.5, 0.10, -0.34], [-0.6, 0.06, -0.6], [-0.55, 0.05, -1.0]], 0.035, 14, 6), hose));
      g.position.set(x, 0, z);
      g.rotation.y = rot || 0;
      world.add(g);
      return g;
    }
    valveBlock(-8.3, 11.4, 0.18);
    valveBlock(-6.5, 12.1, -0.35);

    /* 제어반 뱅크 + 케이블 트레이 — 프레스 뒤 설비 */
    function cabinetBank(x, z, rot) {
      var g = new T.Group();
      var body = L.mat('paintWhite'), st = L.mat('steelDark'), iron = L.mat('castIron');
      for (var i = 0; i < 3; i++) {
        var cx = -1.05 + i * 1.05;
        g.add(L.box(0.98, 1.95, 0.60, 0.04, body, [cx, 0.98, 0]));
        g.add(L.box(0.90, 0.26, 0.02, 0.01, L.mat('monitor'), [cx, 1.62, 0.31]));
        g.add(L.box(0.86, 0.04, 0.03, 0.01, st, [cx, 1.02, 0.315]));
        g.add(L.box(0.10, 0.03, 0.03, 0.01, st, [cx + 0.36, 1.18, 0.32]));
        /* 통풍 루버 */
        for (var k = 0; k < 6; k++) {
          g.add(L.box(0.74, 0.012, 0.02, 0.004, L.mat('blackOxide'), [cx, 0.52 + k * 0.05, 0.312]));
        }
        g.add(L.box(1.00, 0.05, 0.62, 0.01, iron, [cx, 1.98, 0]));
      }
      /* 상단 케이블 트레이 */
      g.add(L.box(3.10, 0.05, 0.36, 0.02, st, [0, 2.12, 0]));
      g.add(L.box(3.10, 0.16, 0.03, 0.01, st, [0, 2.20, 0.17]));
      g.add(L.box(3.10, 0.16, 0.03, 0.01, st, [0, 2.20, -0.17]));
      for (var c = 0; c < 5; c++) {
        g.add(L.cylMesh(0.05, 0.05, 2.9, L.mat('rubber'), [-1.4 + c * 0.03, 2.20, -0.10 + c * 0.05], [0, 0, Math.PI / 2], 8));
      }
      g.position.set(x, 0, z);
      g.rotation.y = rot || 0;
      world.add(g);
      return g;
    }
    cabinetBank(-15.2, 4.05, 0);
    cabinetBank(12.9, 5.6, Math.PI);

    /* 바닥 케이블 트레이 (프레스 → 벽) */
    var tray = new T.Group();
    tray.add(L.box(0.52, 0.06, 6.0, 0.02, L.mat('steelDark'), [0, 0.03, 0]));
    tray.add(L.box(0.04, 0.10, 6.0, 0.01, L.mat('steelDark'), [0.26, 0.09, 0]));
    tray.add(L.box(0.04, 0.10, 6.0, 0.01, L.mat('steelDark'), [-0.26, 0.09, 0]));
    for (var cb = 0; cb < 4; cb++) {
      tray.add(L.cylMesh(0.045, 0.045, 5.6, L.mat('rubber'), [-0.12 + cb * 0.08, 0.10, 0], [Math.PI / 2, 0, 0], 8));
    }
    tray.position.set(-13.6, 0, 1.9);
    world.add(tray);

    /* 현장 잡자재 — 여분 금형 · 공구 카트 · 케이블 코일 · 용접 차광막
       (개념 렌더처럼 프레스 셀 앞을 채워 밀도를 높인다) */
    function spareDie(x, z, rot) {
      var g = new T.Group();
      var st = L.mat('steelDark'), iron = L.mat('castIron'), y = L.mat('safetyYellow');
      g.add(L.box(1.15, 0.13, 1.45, 0.03, L.mat('wood'), [0, 0.07, 0]));
      g.add(L.box(1.02, 0.34, 1.3, 0.05, iron, [0, 0.31, 0]));
      g.add(L.box(0.9, 0.16, 1.16, 0.03, st, [0, 0.55, 0]));
      [-1, 1].forEach(function (s) {
        g.add(L.box(0.14, 0.18, 0.14, 0.03, y, [s * 0.36, 0.7, 0.42]));
        g.add(L.box(0.14, 0.18, 0.14, 0.03, y, [s * 0.36, 0.7, -0.42]));
      });
      g.add(L.box(0.5, 0.03, 0.28, 0.01, L.mat('panelDark'), [0, 0.64, 0]));
      g.position.set(x, 0, z); g.rotation.y = rot || 0;
      world.add(g);
      return g;
    }
    spareDie(-12.3, 12.5, 0.22);
    spareDie(3.6, 12.6, -0.4);

    function toolCart(x, z, rot) {
      var g = new T.Group();
      var body = L.mat('paintYellow'), st = L.mat('steelDark'), iron = L.mat('castIron');
      g.add(L.box(0.72, 0.06, 0.46, 0.02, st, [0, 0.60, 0]));
      g.add(L.box(0.68, 0.5, 0.42, 0.03, body, [0, 0.34, 0]));
      for (var d = 0; d < 4; d++) {
        g.add(L.box(0.62, 0.09, 0.02, 0.008, st, [0, 0.16 + d * 0.11, 0.215]));
        g.add(L.box(0.26, 0.015, 0.03, 0.004, L.mat('steel'), [0, 0.19 + d * 0.11, 0.228]));
      }
      g.add(L.box(0.76, 0.04, 0.5, 0.02, iron, [0, 0.61, 0]));
      [[-0.28, -0.17], [0.28, -0.17], [-0.28, 0.17], [0.28, 0.17]].forEach(function (p) {
        g.add(L.cylMesh(0.06, 0.06, 0.05, L.mat('rubber'), [p[0], 0.06, p[1]], [0, 0, Math.PI / 2], 10));
      });
      /* 상판 위 공구 */
      g.add(L.box(0.34, 0.06, 0.09, 0.01, L.mat('steel'), [-0.1, 0.66, 0.05]));
      g.add(L.cylMesh(0.05, 0.05, 0.16, L.mat('copper'), [0.2, 0.68, -0.1], [0, 0, Math.PI / 2], 10));
      g.position.set(x, 0, z); g.rotation.y = rot || 0;
      world.add(g);
      return g;
    }
    toolCart(-7.5, 10.0, 0.35);
    toolCart(-1.6, 10.1, -0.2);

    function cableCoil(x, z, r) {
      var g = new T.Group();
      var rb = L.mat('rubber');
      for (var i = 0; i < 3; i++) {
        var t = L.mesh(L.torus(r, 0.028, 22, 6), rb, [0, 0.03 + i * 0.05, 0], [Math.PI / 2, 0, 0]);
        g.add(t);
      }
      g.add(L.cylMesh(r * 0.9, r * 0.9, 0.12, L.mat('blackOxide'), [0, 0.06, 0], null, 14));
      g.position.set(x, 0.02, z);
      world.add(g);
      return g;
    }
    cableCoil(-14.5, 12.7, 0.34);
    cableCoil(-9.6, 13.0, 0.3);
    cableCoil(1.4, 12.4, 0.28);

    function weldScreen(x, z, rot) {
      var g = new T.Group();
      var y = L.mat('safetyYellow'), st = L.mat('steelDark');
      [-1, 1].forEach(function (s) {
        g.add(L.box(0.07, 1.95, 0.07, 0.02, y, [s * 0.85, 0.98, 0]));
        g.add(L.box(0.3, 0.03, 0.3, 0.01, st, [s * 0.85, 0.015, 0]));
      });
      g.add(L.box(1.8, 0.06, 0.06, 0.02, y, [0, 1.92, 0]));
      var curt = new T.Mesh(new T.PlaneGeometry(1.66, 1.7), new T.MeshStandardMaterial({
        color: 0x1b1f24, roughness: 0.92, metalness: 0.05, side: T.DoubleSide
      }));
      curt.position.set(0, 1.02, 0.01);
      curt.castShadow = true;
      g.add(curt);
      g.position.set(x, 0, z); g.rotation.y = rot || 0;
      world.add(g);
      return g;
    }
    weldScreen(-3.1, 9.95, 0.1);
    /* 소화기 */
    var ext = new T.Group();
    ext.add(L.cylMesh(0.11, 0.11, 0.55, L.mat('red'), [0, 0.3, 0], null, 12));
    ext.add(L.cylMesh(0.05, 0.05, 0.10, L.mat('blackOxide'), [0, 0.63, 0], null, 8));
    ext.position.set(-19.4, 0, 12.4);
    world.add(ext);

    /* 지게차 */
    var forklift = new T.Group();
    var fy = L.mat('paintYellow'), fs = L.mat('steelDark');
    forklift.add(L.box(1.5, 0.55, 1.1, 0.08, fy, [0, 0.55, 0]));
    forklift.add(L.box(0.75, 0.55, 0.9, 0.06, fy, [-0.35, 1.05, 0]));
    forklift.add(L.box(0.08, 2.4, 0.08, 0.02, fs, [0.82, 1.2, 0.45]));
    forklift.add(L.box(0.08, 2.4, 0.08, 0.02, fs, [0.82, 1.2, -0.45]));
    forklift.add(L.box(0.06, 0.10, 1.0, 0.02, fs, [0.95, 0.28, 0]));
    forklift.add(L.box(0.06, 0.10, 1.0, 0.02, fs, [0.95, 0.06, 0]));
    [[-0.45, -0.55], [0.45, -0.55], [-0.45, 0.55], [0.45, 0.55]].forEach(function (p) {
      forklift.add(L.cylMesh(0.24, 0.24, 0.18, L.mat('rubber'), [p[0], 0.24, p[1]], [Math.PI / 2, 0, 0], 14));
    });
    forklift.position.set(6.5, 0, 13.4);
    forklift.rotation.y = -0.5;
    world.add(forklift);

    /* 파렛트 · 자재 */
    var rnd = L.rng(5);
    for (var i = 0; i < 5; i++) {
      var pal = new T.Group();
      pal.add(L.box(1.2, 0.12, 1.0, 0.02, L.mat('wood'), [0, 0.07, 0]));
      for (var k = 0; k < 3; k++) {
        pal.add(L.box(0.9 + rnd() * 0.2, 0.04, 0.8, 0.01, L.mat('panelDark'), [0, 0.16 + k * 0.06, 0]));
      }
      pal.position.set(-22.5 + (i % 2) * 1.6, 0, 11.5 - Math.floor(i / 2) * 2.2);
      pal.rotation.y = rnd() * 0.3;
      world.add(pal);
    }

    /* 드럼 · 콘 · 케이블 릴 */
    var drumSpots = [[-19.2, 8.6], [-18.6, 8.6], [-18.9, 9.3], [10.8, 11.0], [11.5, 11.2], [13.2, 12.6]];
    drumSpots.forEach(function (p, i) {
      var d = L.drum(i % 3 === 0 ? 'drumRed' : 'drumBlue');
      d.position.set(p[0], 0, p[1]);
      d.rotation.y = i * 0.7;
      world.add(d);
    });
    [[-13.4, 11.4], [-12.6, 11.9], [5.4, 11.4], [6.2, 12.0], [14.2, 10.4]].forEach(function (p) {
      var c = L.cone(); c.position.set(p[0], 0, p[1]); world.add(c);
    });
    var reel = L.cableReel();
    reel.position.set(-21.6, 0.46, 6.8); reel.rotation.y = 0.4;
    world.add(reel);

    /* ── 접지 그림자 — 모든 설비가 바닥에 무겁게 앉도록 ── */
    var worldShadow = L.shadowBatch(0.58), worldSoft = L.shadowBatch(0.26);
    [
      [-10.8, 7.6, 5.2, 4.2], [-16.4, 9.65, 2.6, 2.1],
      [-20.5, 10.6, 1.7, 1.1], [-20.5, 9.0, 1.7, 1.1], [14.6, 9.2, 1.4, 1.0],
      [6.5, 13.4, 2.4, 1.9], [-21.6, 6.8, 1.2, 1.0],
      [-8.3, 11.4, 1.6, 1.2], [-6.5, 12.1, 1.6, 1.2],
      [-15.2, 4.05, 3.5, 0.95], [12.9, 5.6, 3.5, 0.95], [-13.6, 1.9, 0.9, 6.2],
      [-22.5, 11.5, 1.6, 1.4], [-20.9, 9.3, 1.6, 1.4], [-21.0, 7.1, 1.6, 1.4]
    ].forEach(function (s) { worldShadow.add(s[0], s[1], s[2], s[3]); });
    [[-19.2, 8.6], [-18.6, 8.6], [-18.9, 9.3], [10.8, 11.0], [11.5, 11.2], [13.2, 12.6]].forEach(function (p) {
      worldShadow.add(p[0], p[1], 0.82, 0.82);
    });
    [[-13.4, 11.4], [-12.6, 11.9], [5.4, 11.4], [6.2, 12.0], [14.2, 10.4]].forEach(function (p) {
      worldShadow.add(p[0], p[1], 0.44, 0.44);
    });
    /* 프레스·지그 주변의 넓고 옅은 환경 그림자 */
    [[-10.8, 7.6, 9.0, 7.0], [-5.2, 7.6, 6.0, 4.6], [0.4, 7.6, 6.0, 4.6], [-16.4, 9.4, 5.0, 4.4]].forEach(function (s) {
      worldSoft.add(s[0], s[1], s[2], s[3]);
    });
    worldShadow.build(world);
    worldSoft.build(world);

    /* 지게차 · 통행 인원 */
    L.mergeByMaterial(world);

    /* ── 상태 ── */
    var STATE = {
      started: false, paused: false, speed: 1, clock: 0,
      cfg: { hem: false, pweld: false, pqc: false, biw: false, spot: false, sealer: false, stud: false, inspect: false, hang: false, lineB: false, die: 'door', dieStop: false, pressStop: false, powerCut: false, autozoom: true, taktMul: 1, pressMul: 1, mastery: {} },
      alarm: null, alarmCode: '', collision: null, alarmT: 0,
      changed: 0, frames: 0
    };
    /* 현장 이력 — 공장 리포트에 누적 (v3.2) */
    var HIST = { collisions: 0, waits: 0, cycles: 0, teaches: 0, lastCollision: -1, lastTeach: -1 };
    var infoOn = false, povId = null, frameBias = 0;
    var _sizeV = null;
    var DIM = { press: 0 };

    /* ── 라인 객체 ── */
    var lanes = {};
    ['P', 'A', 'B'].forEach(function (id) {
      lanes[id] = { id: id, def: LANE[id], built: false, stations: [], cars: [], spawnT: 0, ema: 0, lastExit: 0 };
    });
    var robots = [];          /* {id,label,kind,cell,rig,zone,mode,...} */
    var ROBOT_BY_ID = {};
    var workers = [];
    var agvs = [];
    var laneGroups = { P: null, A: null, B: null };
    var cellBeacons = {};

    /* ── 카메라 ── */
    var cam = { tx: -7, ty: 1.35, tz: 2.0, dist: 34, az: 0.56, el: 0.80, fov: 34, aspect: 1 };
    var camTarget = { tx: -7, tz: 2.0, dist: 34 };
    var followT = 0;
    /* v3.3 — 라인 프리셋 시점은 사용자가 직접 움직일 때까지 유지한다 */
    var camHold = false, elHold = null;
    var shake = 0;

    /* 카메라가 공장 밖/벽 뒤로 나가 검은 화면이 되지 않게 작업 구역으로 제한 */
    var CAM_LIM = { x0: -20.8, x1: 14.8, z0: -10.2, z1: 12.6, d0: 10.5, d1: 44, el0: 0.16, el1: 1.15 };
    function clampCam() {
      cam.tx = clamp(cam.tx, CAM_LIM.x0, CAM_LIM.x1);
      cam.tz = clamp(cam.tz, CAM_LIM.z0, CAM_LIM.z1);
      cam.dist = clamp(cam.dist, CAM_LIM.d0, CAM_LIM.d1);
      cam.el = clamp(cam.el, CAM_LIM.el0, CAM_LIM.el1);
    }
    function applyCam() {
      clampCam();
      if (povId) {
        var prb = ROBOT_BY_ID[povId];
        if (prb) {
          var tip = prb.rig.tipWorld().clone();
          var fl = prb.rig.markers.flange.getWorldPosition(new T.Vector3());
          var dir = tip.clone().sub(fl).normalize();
          if (!isFinite(dir.x)) dir.set(1, 0, 0);
          camera.position.set(tip.x + dir.x * 0.14, tip.y + dir.y * 0.14 + 0.06, tip.z + dir.z * 0.14);
          camera.up.set(0, 1, 0);
          camera.lookAt(tip.x + dir.x * 3.0, tip.y + dir.y * 3.0, tip.z + dir.z * 3.0);
          return;
        }
      }
      var ca = Math.cos(cam.el), sa = Math.sin(cam.el);
      var dist = cam.dist;
      var px = cam.tx + Math.sin(cam.az) * ca * dist;
      var pz = cam.tz + Math.cos(cam.az) * ca * dist;
      /* 카메라가 벽 밖으로 나가면(검은 화면) 먼저 각도를 세워 건물 안으로 넣고,
         그래도 안 되면 거리를 당긴다. (v3.3 — 넓은 화면에서 거리만 줄여
         프레스 클로즈업이 되던 문제) */
      var k = 1, elUse = cam.el;
      function fit(cur, base, lo, hi) {
        if (cur > hi && cur > base) k = Math.min(k, (hi - base) / (cur - base));
        else if (cur < lo && cur < base) k = Math.min(k, (lo - base) / (cur - base));
      }
      for (var it = 0; it < 3; it++) {
        ca = Math.cos(elUse);
        px = cam.tx + Math.sin(cam.az) * ca * dist;
        pz = cam.tz + Math.cos(cam.az) * ca * dist;
        /* 카메라가 지붕 위 높이(>9m)라면 벽 밖으로 나가도 위에서 내려다보므로 허용.
           낮은 높이에서 벽 뒤로 가면 검은 화면이 되니 그때만 거리를 당긴다. */
        var high = (cam.ty + Math.sin(elUse) * dist) > 9;
        k = 1;
        fit(px, cam.tx, high ? -32 : -21.2, high ? 28 : 15.0);
        fit(pz, cam.tz, high ? -24 : -10.6, high ? 26 : 13.2);
        if (k >= 0.999) break;
        elUse = Math.min(1.05, elUse + 0.10);
      }
      if (k < 1) { dist = Math.max(9, dist * k); }
      ca = Math.cos(elUse); sa = Math.sin(elUse);
      camera.position.set(
        cam.tx + Math.sin(cam.az) * ca * dist,
        cam.ty + sa * dist,
        cam.tz + Math.cos(cam.az) * ca * dist
      );
      if (shake > 0.001) {
        camera.position.x += (Math.random() - 0.5) * shake;
        camera.position.y += (Math.random() - 0.5) * shake;
      }
      camera.lookAt(cam.tx, cam.ty * 0.72, cam.tz);
      if (!_sizeV && T.Vector2) _sizeV = new T.Vector2();
      if (_sizeV) {
        renderer.getSize(_sizeV);
        if (frameBias > 0.001) camera.setViewOffset(_sizeV.x, _sizeV.y, 0, _sizeV.y * frameBias, _sizeV.x, _sizeV.y);
        else if (camera.view && camera.view.enabled) camera.clearViewOffset();
      }
    }
    function resize() {
      var w = canvas.clientWidth || window.innerWidth;
      var h = canvas.clientHeight || window.innerHeight;
      var dpr = QUALITY === 'lite' ? 1 : Math.min(2, window.devicePixelRatio || 1);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      cam.aspect = w / Math.max(1, h);
      camera.aspect = cam.aspect;
      /* 세로 화면은 시야가 좁으니 화각을 넓힌다 */
      cam.fov = cam.aspect < 0.8 ? 56 : cam.aspect < 1.2 ? 42 : 34;
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
      applyCam();
    }

    /* ── 그래픽 품질 (v3.3) ──
       저사양 폰·발열이 심한 기기에서 그림자 패스와 고해상도 렌더를 끈다. */
    function setQuality(q) {
      var nq = q === 'lite' ? 'lite' : 'high';
      if (nq === QUALITY) return QUALITY;
      QUALITY = nq;
      renderer.setPixelRatio(QUALITY === 'lite' ? 1 : Math.min(2, window.devicePixelRatio || 1));
      renderer.shadowMap.enabled = QUALITY !== 'lite';
      if (key) key.castShadow = QUALITY !== 'lite';
      if (key && key.shadow) {
        var ms = QUALITY === 'lite' ? 1024 : 2048;
        if (key.shadow.mapSize.x !== ms) {
          key.shadow.mapSize.set(ms, ms);
          if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
        }
      }
      if (floor) floor.receiveShadow = QUALITY !== 'lite';
      resize();
      return QUALITY;
    }

    /* ── 6축 로봇 생성 ── */
    var ZONES = {};
    function makeRobot(spec) {
      var rig = L.robot({ kind: spec.kind, x: spec.x, z: spec.z, yaw: spec.yaw, main: spec.main });
      rig.group.userData.robotId = spec.id;
      /* 주물 페데스탈이 바닥에 닿는 접지 그림자 */
      var rsh = L.shadowDecal(1.75, 1.75, 0.55);
      rsh.userData.robotId = spec.id;
      rig.group.add(rsh);
      world.add(rig.group);
      var rb = {
        id: spec.id, label: spec.label, kind: spec.kind, cellKey: spec.cellKey,
        rig: rig, zone: spec.zone || null, x: spec.x, z: spec.z, yaw: spec.yaw,
        mode: 'T1', servo: false, override: 0.5,
        program: [], sel: 0,
        interlock: false,
        auto: { running: false, idx: 0, from: null, to: null, t: 0, dur: 0, phase: 'idle', dwell: 0 },
        status: 'SERVO OFF', blocked: false, waitT: 0, sparkT: 0, inZone: false,
        home: spec.home || [0, 1.30, -1.70, 0, -0.15, 0],
        zoneBox: spec.zoneBox || null
      };
      rig.setPose(rb.home);
      ROBOT_BY_ID[rb.id] = rb;
      robots.push(rb);
      loadProgram(rb);
      restoreAuto(rb);
      try { buildPath(rb); } catch (e) { }
      return rb;
    }

    function loadProgram(rb) {
      try {
        var raw = localStorage.getItem('kroong.sf3d.prog.' + rb.id);
        if (!raw) return;
        var p = JSON.parse(raw);
        if (Array.isArray(p) && p.length) {
          rb.program = p.filter(function (q) { return q && Array.isArray(q.j) && q.j.length === 6; })
            .map(function (q) { return { j: q.j.map(Number), tag: q.tag || 'VIA' }; });
        }
      } catch (e) { }
    }
    function saveProgram(rb) {
      try {
        localStorage.setItem('kroong.sf3d.prog.' + rb.id, JSON.stringify(rb.program));
        localStorage.setItem('kroong.sf3d.auto.' + rb.id, rb.mode === 'AUTO' && rb.auto.running ? '1' : '0');
        localStorage.setItem('kroong.sf3d.il.' + rb.id, rb.interlock ? '1' : '0');
      } catch (e) { }
    }
    function restoreAuto(rb) {
      try {
        if (localStorage.getItem('kroong.sf3d.il.' + rb.id) === '1') rb.interlock = true;
        if (localStorage.getItem('kroong.sf3d.auto.' + rb.id) === '1' && rb.program.length >= 2) {
          rb.mode = 'AUTO'; rb.servo = true;
          startAuto(rb);
        }
      } catch (e) { }
    }

    /* ── 라인 건설 ── */
    function clearLane(id) {
      var g = laneGroups[id];
      if (g) { world.remove(g); g.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }
      laneGroups[id] = null;
      lanes[id].stations.forEach(function (c) {
        /* v3.6 — 비콘(알람·주의)은 world 에 붙으므로 라인 재건설 때 함께 치운다 */
        [c.beacon, c.warnBeacon].forEach(function (bg) {
          if (!bg) return;
          world.remove(bg);
          bg.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        });
        c.beacon = null; c.warnBeacon = null;
      });
      lanes[id].stations = [];
      lanes[id].cars.length = 0;
      /* 이 라인의 인포뷰 라벨 제거 */
      if (labelGroup) {
        for (var li = labelGroup.children.length - 1; li >= 0; li--) {
          var lbl = labelGroup.children[li];
          if (lbl.userData && lbl.userData.lane === id) {
            labelGroup.remove(lbl);
            if (lbl.material && lbl.material.dispose) lbl.material.dispose();
          }
        }
      }
      /* 이 라인의 로봇 제거 */
      if (g) {
        for (var i = robots.length - 1; i >= 0; i--) {
          if (robots[i].cellKey.split(':')[0] === id) {
            if (robots[i].pathG) { world.remove(robots[i].pathG); clearChildren(robots[i].pathG); }
            delete ROBOT_BY_ID[robots[i].id];
            robots.splice(i, 1);
          }
        }
      }
    }

    function buildLane(id) {
      clearLane(id);
      var def = LANE[id];
      var g = new T.Group();
      laneGroups[id] = g;
      world.add(g);
      var isP = id === 'P';
      var active = isP ? true : !!STATE.cfg.biw;
      if (!active) {
        lanes[id].built = false;
        addBayMark(g, id);
        rebuildDynObs();
        return;
      }

      /* 컨베이어 */
      var ry = 0.62;
      if (isP) {
        g.add(L.conveyor(6.6, { w: 1.35, h: ry }).translateX(-15.9));
        g.add(L.conveyor(22.6, { w: 1.35, h: ry }).translateX(2.3));
      } else {
        g.add(L.conveyor(33.2, { w: 1.5, h: ry }).translateX(-2.6));
      }

      var lastRobots = {};
      /* 셀·지그·컨베이어 접지 그림자 (라인별로 병합 → 드로우콜 2회) */
      var laneShadow = L.shadowBatch(0.52), laneSoft = L.shadowBatch(0.24);
      if (isP) {
        laneSoft.add(-15.9, def.z, 6.6, 1.7);
        laneSoft.add(2.3, def.z, 22.6, 1.7);
      } else {
        laneSoft.add(-2.6, def.z, 33.2, 1.9);
      }

      STATIONS[id].forEach(function (st, si) {
        var cell = {
          key: id + ':' + st.id, id: st.id, name: st.name, lane: id, tag: st.tag,
          x: st.x, z: def.z, dwell: st.dwell, active: false, alarmed: false,
          robotIds: [], blocked: false, kind: def.kind,
          /* v3.3 — 병목 계측: 유닛이 로봇 티칭/인터록 때문에 서 있던 시간 */
          waitT: 0, served: 0
        };
        if (st.key) cell.active = !!STATE.cfg[st.key]; else cell.active = true;
        if (isP && (st.id === 'ds' || st.id === 'press')) cell.active = true;
        lanes[id].stations.push(cell);
        if (!cell.active) return;

        var sx = st.x, sz = def.z;
        /* 스테이션 접지 그림자 */
        if (st.id === 'press') laneShadow.add(sx, sz, 4.6, 3.4);
        else if (st.id === 'ds') laneShadow.add(sx, sz + 2.05, 1.6, 2.4);
        else if (st.id === 'hem' || st.id === 'pweld') laneShadow.add(sx, sz, 3.0, 2.2);
        else if (st.id === 'jig' || st.id === 'spot') laneShadow.add(sx, sz, 3.4, 2.5);
        else if (st.id === 'sealer') laneShadow.add(sx, sz, 3.1, 2.2);
        else if (st.id === 'stud') laneShadow.add(sx, sz, 2.8, 2.1);
        else if (st.id === 'pqc' || st.id === 'inspect') laneShadow.add(sx, sz, 1.8, 2.3);
        else laneShadow.add(sx, sz, 2.6, 2.0);
        /* 스테이션별 설비 */
        if (isP) {
          if (st.id === 'ds') {
            var ds = L.destacker();
            ds.group.position.set(sx, 0, sz + 2.05);
            ds.group.rotation.y = Math.PI / 2;
            L.mergeByMaterial(ds.group);
            g.add(ds.group);
          } else if (st.id === 'press') {
            var pr = L.press();
            pr.group.position.set(sx, 0, sz);
            L.mergeByMaterial(pr.ram);
            L.mergeByMaterial(pr.group);
            g.add(pr.group);
            DIM.press = pr;
            addSign(g, 'P-02 · 800T PRESS', sx, 2.95, sz + 3.15);
          } else if (st.id === 'hem') {
            var hem = L.jig({ w: 2.4, d: 1.7 });
            hem.group.position.set(sx, 0.62, sz);
            L.mergeByMaterial(hem.group);
            g.add(hem.group);
            var pn = L.panel({ type: 'door' });
            pn.position.set(sx, 1.42, sz);
            L.mergeByMaterial(pn);
            g.add(pn);
            cell.panel = pn;
            addSign(g, 'P-03 · HEM', sx, 2.45, sz + 2.55);
          } else if (st.id === 'pweld') {
            var jg = L.jig({ w: 2.4, d: 1.7 });
            jg.group.position.set(sx, 0.62, sz);
            L.mergeByMaterial(jg.group);
            g.add(jg.group);
            var pn2 = L.panel({ type: 'door' });
            pn2.position.set(sx, 1.42, sz);
            L.mergeByMaterial(pn2);
            g.add(pn2);
            cell.panel = pn2;
            addSign(g, 'P-04 · SPOT', sx, 2.45, sz + 2.55);
          } else if (st.id === 'pqc') {
            var vg = L.visionGate();
            vg.position.set(sx, 0, sz);
            L.mergeByMaterial(vg);
            g.add(vg);
            addSign(g, 'P-05 · VISION QC', sx, 2.9, sz + 1.3);
          }
        } else {
          /* BIW 라인 */
          if (st.id === 'biw_in') {
            var hb = L.conveyor(3.4, { w: 1.55, h: 0.62 });
            hb.position.set(sx - 1.8, 0, sz);
            g.add(hb);
            addSign(g, st.tag + ' · PANEL IN', sx, 2.4, sz + 2.2);
          } else if (st.id === 'jig' || st.id === 'spot') {
            var jig = L.jig({ w: 2.7, d: 1.9 });
            jig.group.position.set(sx, 0.62, sz);
            L.mergeByMaterial(jig.group);
            g.add(jig.group);
            var pnl = L.panel({ type: st.id === 'spot' ? 'door' : 'door' });
            pnl.position.set(sx, 1.44, sz);
            L.mergeByMaterial(pnl);
            g.add(pnl);
            cell.body = pnl;
            addSign(g, st.tag + ' · ' + (st.id === 'jig' ? 'FIXTURE' : 'SPOT'), sx, 2.7, sz + 2.6);
          } else if (st.id === 'sealer') {
            var jg2 = L.jig({ w: 2.5, d: 1.7 });
            jg2.group.position.set(sx, 0.62, sz);
            L.mergeByMaterial(jg2.group);
            g.add(jg2.group);
            var sc = L.sealerCabinet();
            sc.position.set(sx - 2.4, 0, sz + 2.2); L.mergeByMaterial(sc); g.add(sc);
            addSign(g, 'A-04 · SEALER', sx, 2.7, sz + 2.6);
          } else if (st.id === 'stud') {
            var sf2 = L.studFeeder();
            sf2.position.set(sx - 2.2, 0, sz + 2.3); L.mergeByMaterial(sf2); g.add(sf2);
            addSign(g, 'A-05 · STUD', sx, 2.6, sz + 2.5);
          } else if (st.id === 'inspect') {
            var vg2 = L.visionGate();
            vg2.position.set(sx, 0, sz); L.mergeByMaterial(vg2); g.add(vg2);
            addSign(g, 'A-06 · VISION', sx, 2.9, sz + 1.4);
          } else if (st.id === 'hang') {
            var hg = L.hangGantry(4.2);
            hg.group.position.set(sx, 0, sz);
            hg.trolley.userData.keep = true;
            L.mergeByMaterial(hg.group);
            g.add(hg.group);
            cell.gantry = hg;
            addSign(g, 'A-07 · HANGER', sx, 4.6, sz + 1.2);
          }
        }

        addCellLabel(g, cell);

        /* 로봇 배치 */
        var rspec = null;
        if (isP) {
          if (st.id === 'hem') rspec = [{ kind: 'spot', dz: 2.05, yaw: Math.PI / 2, label: 'SPOT P-3', zone: null }];
          if (st.id === 'pweld') rspec = [{ kind: 'spot', dz: 2.05, yaw: Math.PI / 2, label: 'SPOT P-4', zone: null }];
        } else {
          if (st.id === 'biw_in') rspec = [{ kind: 'pick', dz: 2.2, yaw: Math.PI / 2, label: 'HAND ' + id + '-1', zone: null }];
          if (st.id === 'jig') rspec = [
            { kind: 'spot', dz: 1.9, yaw: Math.PI / 2, label: 'SPOT ' + id + '-1', zone: id + '-JIG' },
            { kind: 'spot', dz: -1.9, yaw: -Math.PI / 2, label: 'SPOT ' + id + '-2', zone: id + '-JIG', main: L.mat('paintOrange') }
          ];
          if (st.id === 'spot') rspec = [{ kind: 'spot', dz: 1.95, yaw: Math.PI / 2, label: 'SPOT ' + id + '-3', zone: null }];
          if (st.id === 'sealer') rspec = [{ kind: 'sealer', dz: 2.0, yaw: Math.PI / 2, label: 'SEAL ' + id + '-1', zone: null }];
          if (st.id === 'stud') rspec = [{ kind: 'stud', dz: 2.0, yaw: Math.PI / 2, label: 'STUD ' + id + '-1', zone: null }];
        }
        if (rspec) {
          rspec.forEach(function (rs, ri) {
            var rid = id + '-' + st.id.toUpperCase() + '-' + (ri + 1);
            var zoneBox = null;
            if (rs.zone) {
              /* 간섭 구역 = 판넬 작업 영역(공구가 실제로 겹치는 구간)만 잡는다.
                 셀 전체를 잡으면 HOME조차 구역 안이 되어 인터록이 서로를 영구히 막는다. */
              zoneBox = { x0: sx - 0.95, x1: sx + 0.95, z0: def.z - 0.62, z1: def.z + 0.62, y0: 0.95, y1: 1.95 };
              if (!ZONES[rs.zone]) ZONES[rs.zone] = { name: rs.zone, robots: [], box: zoneBox };
            }
            var rb = makeRobot({
              id: rid, label: rs.label, kind: rs.kind, cellKey: cell.key,
              x: sx, z: def.z + rs.dz, yaw: rs.yaw, zone: rs.zone, zoneBox: zoneBox
            });
            cell.robotIds.push(rid);
            if (rs.zone) ZONES[rs.zone].robots.push(rid);
            /* 셀 입구 라이트 커튼 (상류 1개) */
            var cu = L.curtain(1.55);
            cu.position.set(sx - 1.95, 0, def.z);
            cu.rotation.y = Math.PI / 2;
            g.add(cu);
          });
        }
      });
      L.mergeByMaterial(g);
      laneShadow.build(g);
      laneSoft.build(g);
      lanes[id].built = true;
      if (id === 'B') { try { buildZoneBoxes(); updateLabels(); } catch (e) { } }
      rebuildDynObs();
    }

    /* 미착공 라인 — 점선 확장 부지 표시 */
    function addBayMark(parent, id) {
      var def = LANE[id];
      var yel = L.mat('floorLine');
      var geo = L.rbox(0.7, 0.012, 0.10, 0.004);
      var z0 = def.z - 1.5, z1 = def.z + 1.5;
      for (var x = def.x0; x < def.x1; x += 1.4) {
        [z0, z1].forEach(function (z) {
          var m = new T.Mesh(geo, yel);
          m.position.set(x + 0.35, 0.016, z);
          m.receiveShadow = false;
          parent.add(m);
        });
      }
      for (var z = z0; z <= z1; z += 1.0) {
        [def.x0, def.x1].forEach(function (x) {
          var m = new T.Mesh(geo, yel);
          m.rotation.y = Math.PI / 2;
          m.position.set(x, 0.016, z);
          parent.add(m);
        });
      }
      var lbl = L.floorText(id === 'B' ? '확장 부지 B' : '확장 부지 A', 3.4, 0.85, { color: '#c9a227', opacity: 0.34 });
      lbl.position.set((def.x0 + def.x1) / 2, 0.017, def.z);
      parent.add(lbl);
    }

    function addSign(parent, text, x, y, z) {
      /* 공중에 뜨지 않도록 기둥 + 브래킷에 달아 둔다 */
      var post = L.box(0.055, y + 0.22, 0.055, 0.01, L.mat('steelDark'), [x - 0.66, (y + 0.22) / 2, z]);
      post.castShadow = true;
      parent.add(post);
      parent.add(L.box(0.12, 0.12, 0.08, 0.015, L.mat('steelDark'), [x - 0.66, y + 0.2, z]));
      parent.add(L.box(0.72, 0.04, 0.04, 0.008, L.mat('steelDark'), [x - 0.30, y + 0.22, z]));
      var s = new T.Mesh(new T.PlaneGeometry(1.14, 0.25), new T.MeshBasicMaterial({
        map: L.labelTex(text, { w: 512, h: 112, size: 52, color: '#dbe8f8', bg: '#16222f', border: '#42618c' }),
        transparent: true, opacity: 0.94
      }));
      s.position.set(x, y, z);
      s.userData.tag = 'sign';
      parent.add(s);
      parent.add(L.box(1.20, 0.03, 0.03, 0.008, L.mat('steelDark'), [x, y - 0.14, z]));
    }

    /* ───────────────────────── IK ───────────────────────── */
    var _v = new T.Vector3(), _v2 = new T.Vector3();
    function ikSolve(rb, targetWorld, seed) {
      var pose = (seed ? seed.slice() : rb.rig.pose.slice());
      var iters = 26, eps = 0.002, lam = 0.09;
      var J = [];
      for (var it = 0; it < iters; it++) {
        rb.rig.setPose(pose);
        rb.rig.markers.tip.getWorldPosition(_v);
        var ex = targetWorld.x - _v.x, ey = targetWorld.y - _v.y, ez = targetWorld.z - _v.z;
        var err = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (err < 0.006) break;
        J.length = 0;
        for (var j = 0; j < 6; j++) {
          var p2 = pose.slice();
          p2[j] += eps;
          rb.rig.setPose(p2);
          rb.rig.markers.tip.getWorldPosition(_v2);
          J.push([(_v2.x - _v.x) / eps, (_v2.y - _v.y) / eps, (_v2.z - _v.z) / eps]);
        }
        var A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        for (var a = 0; a < 3; a++) {
          for (var b = 0; b < 3; b++) {
            var sm = 0;
            for (var k = 0; k < 6; k++) sm += J[k][a] * J[k][b];
            A[a][b] = sm + (a === b ? lam * lam : 0);
          }
        }
        var Iv = inv3(A);
        if (!Iv) break;
        var y = mul3(Iv, [ex, ey, ez]);
        var moved = 0;
        for (var q = 0; q < 6; q++) {
          var dq = J[q][0] * y[0] + J[q][1] * y[1] + J[q][2] * y[2];
          if (q === 3 || q === 5) dq *= 0.45;      /* 손목 롤은 덜 움직이게 */
          dq = clamp(dq, -0.18, 0.18);
          var nv = clamp(pose[q] + dq, rb.rig.limits[q][0], rb.rig.limits[q][1]);
          moved += Math.abs(nv - pose[q]);
          pose[q] = nv;
        }
        if (moved < 1e-4) break;
      }
      rb.rig.setPose(pose);
      return pose;
    }

    /* ───────────────────────── 권장 프로그램 ───────────────────────── */
    function presetProgram(rb) {
      var toWorld = function (lx, ly, lz) {
        /* 로봇 로컬(+X 정면) → 월드 */
        var s = Math.sin(rb.yaw), c = Math.cos(rb.yaw);
        return new T.Vector3(rb.x + lx * c + lz * s, ly, rb.z - lx * s + lz * c);
      };
      var deep = rb.zone ? 2.16 : 1.62;
      var A, B, C;
      if (rb.kind === 'pick') {
        A = toWorld(0.85, 1.55, 0); B = toWorld(1.45, 1.45, 0); C = toWorld(1.62, 1.02, 0);
      } else if (rb.kind === 'sealer') {
        A = toWorld(0.95, 1.6, 0); B = toWorld(1.45, 1.5, 0); C = toWorld(1.68, 1.12, 0);
      } else if (rb.kind === 'stud') {
        A = toWorld(0.9, 1.55, 0); B = toWorld(1.4, 1.45, 0); C = toWorld(1.62, 1.10, 0);
      } else {
        if (rb.zone) {
          /* 간섭 구역 로봇의 HOME은 구역 밖으로 빼둔다 (인터록이 서로를 막지 않게) */
          A = toWorld(0.50, 1.90, 0); B = toWorld(1.15, 1.72, 0);
        } else {
          A = toWorld(0.9, 1.62, 0); B = toWorld(1.45, 1.58, 0);
        }
        C = toWorld(deep, 1.32, 0);
      }
      var p0 = rb.program.length ? rb.program[0].j : rb.rig.pose.slice();
      var seed = rb.zone ? [0, 1.15, -1.25, 0, -0.85, 0] : [0, 0.95, -1.05, 0, -0.9, 0];
      var j0 = ikSolve(rb, A, seed.slice());
      var j1 = ikSolve(rb, B, j0.slice());
      var j2 = ikSolve(rb, C, [0, 0.85, -0.85, 0, -0.55, 0]);
      if (!j2 || j2.length !== 6) j2 = ikSolve(rb, C, j1.slice());
      var prog = [
        { j: j0.slice(), tag: 'HOME' },
        { j: j1.slice(), tag: 'VIA' },
        { j: j2.slice(), tag: 'SPOT' },
        { j: j2.map(function (v, i) { return v + (i === 0 ? 0.10 : i === 4 ? -0.06 : 0); }), tag: 'SPOT' },
        { j: j1.slice(), tag: 'VIA' }
      ];
      rb.rig.setPose(p0);
      return prog;
    }

    /* ═════════════════════════ 입자(스파크) ═════════════════════════ */
    var PN = 420;
    var pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3);
    var pVel = new Float32Array(PN * 3), pLife = new Float32Array(PN), pMax = new Float32Array(PN);
    var pGeo = new T.BufferGeometry();
    pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new T.BufferAttribute(pCol, 3));
    for (var pi = 0; pi < PN; pi++) { pPos[pi * 3 + 1] = -999; pLife[pi] = 0; }
    var sparkTex = L.canvasTex(64, 64, function (g, w, h) {
      var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.35, 'rgba(255,210,120,.85)');
      gr.addColorStop(1, 'rgba(255,120,20,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    var pMat = new T.PointsMaterial({
      size: 0.13, map: sparkTex, vertexColors: true, transparent: true,
      blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    var points = new T.Points(pGeo, pMat);
    points.frustumCulled = false;
    scene.add(points);
    var pHead = 0;
    function burst(pos, n, hot) {
      if (QUALITY === 'lite') n = Math.max(2, Math.round(n * 0.5));
      for (var i = 0; i < n; i++) {
        var k = pHead = (pHead + 1) % PN;
        pPos[k * 3] = pos.x + (Math.random() - 0.5) * 0.06;
        pPos[k * 3 + 1] = pos.y + (Math.random() - 0.5) * 0.06;
        pPos[k * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.06;
        var sp = 0.6 + Math.random() * 1.9;
        var th = Math.random() * Math.PI * 2, ph = Math.random() * 1.4;
        pVel[k * 3] = Math.cos(th) * Math.sin(ph) * sp;
        pVel[k * 3 + 1] = Math.abs(Math.cos(ph)) * sp * 0.9 + 0.4;
        pVel[k * 3 + 2] = Math.sin(th) * Math.sin(ph) * sp;
        pLife[k] = pMax[k] = 0.35 + Math.random() * (hot ? 0.75 : 0.4);
        var c = hot ? [1.0, 0.55 + Math.random() * 0.4, 0.18] : [1.0, 0.85, 0.5];
        pCol[k * 3] = c[0]; pCol[k * 3 + 1] = c[1]; pCol[k * 3 + 2] = c[2];
      }
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.color.needsUpdate = true;
    }
    function updateParticles(dt) {
      var any = false;
      for (var i = 0; i < PN; i++) {
        if (pLife[i] <= 0) continue;
        any = true;
        pLife[i] -= dt;
        pVel[i * 3 + 1] -= 9.2 * dt;
        pPos[i * 3] += pVel[i * 3] * dt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
        if (pPos[i * 3 + 1] < 0.02) { pPos[i * 3 + 1] = 0.02; pVel[i * 3 + 1] *= -0.32; pVel[i * 3] *= 0.6; pVel[i * 3 + 2] *= 0.6; }
        var f = Math.max(0, pLife[i] / pMax[i]);
        pCol[i * 3] *= (0.94 + f * 0.06);
        if (pLife[i] <= 0) pPos[i * 3 + 1] = -999;
      }
      if (any) { pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true; }
    }

    /* 용접 불빛 */
    var weldLight = new T.PointLight(0xffa040, 0, 4, 2);
    scene.add(weldLight);
    var weldT = 0;

    /* ═════════════════════════ 차량(부품) ═════════════════════════ */
    var TPL = {};
    function templates() {
      if (TPL.part) return;
      var p = new T.Group();
      p.add(L.box(1.25, 0.06, 0.9, 0.02, L.mat('steelDark'), [0, 0.03, 0]));
      p.add(L.box(1.15, 0.04, 0.8, 0.01, L.mat('safetyYellow'), [0, 0.07, 0]));
      var blank = L.box(1.0, 0.03, 1.1, 0.01, L.mat('panel'), [0, 0.11, 0]);
      blank.name = 'blank'; p.add(blank);
      var pnl = L.panel({ type: 'door' });
      pnl.position.set(0, 0.13, 0); pnl.name = 'panel'; pnl.visible = false;
      p.add(pnl);
      L.mergeByMaterial(p);
      p.userData.blank = p.getObjectByName('blank');
      p.userData.panel = p.getObjectByName('panel');
      TPL.part = p;

      var b = new T.Group();
      var sk = L.skid(); L.mergeByMaterial(sk); b.add(sk);
      var body = L.carBody(); L.mergeByMaterial(body); body.position.y = 0.3; b.add(body);
      TPL.biw = b;
    }
    templates();

    /* ═════════════════════════ 라인 시뮬레이션 ═════════════════════════ */
    /* v3.6 — 오버드라이브는 프레스 라인(P)에만 적용한다.
       taktMul 은 전 라인 공통(택트 단축 업그레이드·특성), pressMul 은 P 전용. */
    function laneTakt(id) {
      return (STATE.cfg.taktMul || 1) * (id === 'P' ? (STATE.cfg.pressMul || 1) : 1);
    }
    function laneStopped(id) {
      if (STATE.collision && STATE.collision.lane === id) return true;
      /* v3.7 — 계약전력 초과로 차단기가 트립되면 모든 라인이 선다 (Satisfactory식 파워 트립) */
      if (STATE.cfg.powerCut) return true;
      if (id === 'P' && STATE.cfg.dieStop) return true;
      /* v3.5 — 금형 수명 소진(연마 필요)으로 프레스 라인을 세운다 */
      if (id === 'P' && STATE.cfg.pressStop) return true;
      var st = lanes[id].stations;
      for (var i = 0; i < st.length; i++) if (st[i].alarmed) return true;
      return false;
    }
    function activeStations(id) {
      return lanes[id].stations.filter(function (c) { return c.active; });
    }
    function cellByKey(key) {
      for (var id in lanes) {
        var arr = lanes[id].stations;
        for (var i = 0; i < arr.length; i++) if (arr[i].key === key) return arr[i];
      }
      return null;
    }
    function laneCells() {
      var out = [];
      ['P', 'A', 'B'].forEach(function (id) {
        if (!lanes[id].built) return;
        activeStations(id).forEach(function (c) {
          out.push({ key: c.key, id: c.id, name: c.name, x: c.x, z: c.z, lane: c.lane, kind: c.kind });
        });
      });
      return out;
    }

    function spawnCar(lane) {
      var def = lane.def;
      var grp = (def.kind === 'part' ? TPL.part : TPL.biw).clone(true);
      grp.position.set(def.x0 - 2.2, def.kind === 'part' ? 0.66 : 0.64, def.z);
      world.add(grp);
      lane.cars.push({
        x: def.x0 - 2.2, lane: lane.id, group: grp, served: {}, dwell: 0,
        target: null, y: def.kind === 'part' ? 0.66 : 0.64, pressed: false, stopped: 0
      });
    }

    function nextStation(lane, car) {
      var list = activeStations(lane.id);
      for (var i = 0; i < list.length; i++) {
        var st = list[i];
        if (st.x > car.x + 0.25 && !car.served[st.id]) return st;
      }
      return null;
    }

    function robotReadyFor(cell) {
      for (var i = 0; i < cell.robotIds.length; i++) {
        var rb = ROBOT_BY_ID[cell.robotIds[i]];
        if (!rb) continue;
        if (rb.program.length < 2) return false;
        if (rb.mode !== 'AUTO' || !rb.servo || !rb.auto.running) return false;
        if (rb.blocked) return false;
      }
      return true;
    }

    var DBG = { dt: 0, calls: 0 };
    function updateLane(lane, dt) {
      if (!lane.built) return;
      DBG.dt += dt; DBG.calls++;
      var def = lane.def;
      var stopped = laneStopped(lane.id);
      lane.spawnT -= dt;
      var last = lane.cars[lane.cars.length - 1];
      if (!stopped && lane.spawnT <= 0 && lane.cars.length < def.max && (!last || last.x > def.x0 + def.gap * 0.85)) {
        spawnCar(lane);
        lane.spawnT = 0.5;
      }
      for (var i = lane.cars.length - 1; i >= 0; i--) {
        var car = lane.cars[i];
        var exitX = def.x1 + 2.4;
        if (car.x > exitX) {
          world.remove(car.group);
          lane.cars.splice(i, 1);
          var iv = STATE.clock - lane.lastExit;
          if (lane.lastExit && iv > 0.4 && iv < 120) lane.ema = lane.ema ? lane.ema * 0.7 + iv * 0.3 : iv;
          lane.lastExit = STATE.clock;
          if (opts.onProduce) { try { opts.onProduce(lane.id, def.kind); } catch (e) { } }
          continue;
        }
        if (stopped) continue;

        var laneTm = laneTakt(lane.id);
        /* 프레스 안에서 램이 내려오는 동안 정지 */
        if (car.waitPress > 0) { car.waitPress -= dt; continue; }

        if (car.dwell > 0) { car.dwell -= dt; continue; }

        if (!car.target) car.target = nextStation(lane, car);
        var tgt = car.target;
        var tx = tgt ? tgt.x : exitX;
        var dx = tx - car.x;
        if (Math.abs(dx) < 0.05) {
          if (tgt) {
            var cell = cellByKey(lane.id + ':' + tgt.id);
            if (cell && cell.robotIds.length && !robotReadyFor(cell)) {
              cell.blocked = true;
              cell.waitT += dt;
              car.stopped += dt;
              needTeach(cell);
              continue;
            }
            if (cell) { cell.blocked = false; cell.served++; }
            car.served[tgt.id] = 1;
            car.target = null;
            /* v3.4 — 공정 숙련도: 레벨당 그 스테이션 작업(정지) 시간 −1.5% */
            var mlv = (STATE.cfg.mastery && STATE.cfg.mastery[tgt.id]) || 0;
            var mdw = 1 - 0.015 * Math.min(5, mlv);
            car.dwell = tgt.dwell * laneTm * mdw;
            if (tgt.id === 'press') {
              car.waitPress = 1.05;
              pressPulse();
            }
            if (tgt.id === 'hem' || tgt.id === 'pweld') {
              if (car.group.userData.blank) car.group.userData.blank.visible = false;
              if (car.group.userData.panel) car.group.userData.panel.visible = true;
            }
            if (tgt.id === 'jig' || tgt.id === 'spot') car.pressed = true;
            if (tgt.id === 'hang' && cell && cell.gantry) cell.gantry.trolley.position.x = 1.2;
            continue;
          }
          /* 출구 */
          car.x += 1.2 * dt * 6;
          continue;
        }
        var sp = def.speed * laneTm;
        car.x += Math.sign(dx) * Math.min(Math.abs(dx), sp * dt);

        /* 높이 보정 (프레스 안) */
        var pressCell = cellByKey(lane.id + ':press');
        var inPress = pressCell && Math.abs(car.x - pressCell.x) < 1.5;
        var ty = def.kind === 'part' ? 0.66 : 0.64;
        if (inPress) ty = 1.18;
        car.y += (ty - car.y) * Math.min(1, dt * 6);
        car.group.position.set(car.x, car.y, def.z);
      }
    }

    function needTeach(cell) {
      cell.hintT = 1.0;
      if (!cell.hintShown || !cell.hintCool || STATE.clock - cell.hintCool > 14) {
        cell.hintShown = true; cell.hintCool = STATE.clock;
        if (opts.onNeedTeach) { try { opts.onNeedTeach(cell.key); } catch (e) { } }
        if (window.SFP && window.SFP.needTeach) window.SFP.needTeach(cell.key);
      }
    }

    /* ── 프레스 램 ── */
    var pressAnim = 0;
    function pressPulse() {
      pressAnim = 1.0;
      if (opts.onBeat) { try { opts.onBeat('press'); } catch (e) { } }
      if (DIM.press) {
        var p = DIM.press.group.position;
        setTimeout(function () {
          burst(new T.Vector3(p.x, 1.5, p.z + 1.2), 26, false);
        }, 320);
      }
    }

    /* ═════════════════════════ 로봇 제어 ═════════════════════════ */
    function liftTo(rb, pose) {
      rb.rig.setPose(pose);
    }
    function pointTip(rb, pt) {
      var back = rb.rig.pose.slice();
      rb.rig.setPose(pt.j);
      var v = rb.rig.markers.tip.getWorldPosition(new T.Vector3());
      rb.rig.setPose(back);
      return v;
    }
    function inZone(rb, p) {
      var z = rb.zoneBox; if (!z) return false;
      return p.x > z.x0 && p.x < z.x1 && p.z > z.z0 && p.z < z.z1 && p.y > z.y0 && p.y < z.y1;
    }
    function zoneOccupied(rb) {
      var z = ZONES[rb.zone]; if (!z) return false;
      /* 다른 로봇이 구역을 예약했으면 들어가지 않는다 (동시 진입 = 충돌) */
      if (z.owner && z.owner !== rb.id) {
        var ow = ROBOT_BY_ID[z.owner];
        if (ow && ow.mode === 'AUTO' && ow.auto.running && ow.auto.phase !== 'wait') return true;
      }
      for (var i = 0; i < z.robots.length; i++) {
        var o = ROBOT_BY_ID[z.robots[i]];
        if (!o || o === rb) continue;
        /* 실제로 AUTO로 돌고 있는 로봇만 구역을 점유한 것으로 본다 */
        if (o.mode !== 'AUTO' || !o.servo || !o.auto.running) continue;
        if (o.auto.phase === 'wait') continue;
        var pts = o.rig.pointsWorld(o._pts || (o._pts = []));
        for (var k = 1; k < pts.length; k++) if (inZone(rb, pts[k])) return true;
        if (inZone(rb, o.rig.tipWorld())) return true;
      }
      return false;
    }

    function zoneOwnerActive(z, selfId) {
      if (!z || !z.owner || z.owner === selfId) return false;
      var ow = ROBOT_BY_ID[z.owner];
      return !!(ow && ow.mode === 'AUTO' && ow.servo && ow.auto.running && ow.auto.phase !== 'wait');
    }
    /* 간섭 구역 진입 허가 — 한 번에 한 대만 구역을 점유한다 */
    function zonePermit(rb, tp) {
      if (!rb.interlock || !rb.zone) return true;
      var z = ZONES[rb.zone];
      if (!z) return true;
      if (!inZone(rb, tp)) {
        if (z.owner === rb.id && !inZone(rb, rb.rig.tipWorld())) z.owner = null;
        return true;
      }
      if (zoneOwnerActive(z, rb.id)) return false;
      z.owner = rb.id;
      return true;
    }

    function startAuto(rb) {
      if (rb.program.length < 2) { rb.auto.running = false; return false; }
      rb.auto.running = true;
      rb.auto.idx = 0;
      rb.auto.cycStart = STATE.clock;
      rb.auto.lastCycle = 0;
      rb.auto.dwell = 0;
      if (!zonePermit(rb, pointTip(rb, rb.program[0]))) {
        rb.auto.phase = 'wait';
        rb.auto.waitT = 0;
        rb.auto.from = null;
        rb.status = 'WAIT DI · 대기';
        HIST.waits++;
        return true;
      }
      rb.auto.from = rb.rig.pose.slice();
      rb.auto.to = rb.program[0].j.slice();
      rb.auto.t = 0;
      rb.auto.dur = Math.max(0.35, moveDuration(rb.auto.from, rb.auto.to, rb));
      rb.auto.phase = 'move';
      return true;
    }
    function moveDuration(a, b, rb) {
      var m = 0;
      for (var i = 0; i < 6; i++) m = Math.max(m, Math.abs(b[i] - a[i]));
      var sp = 1.5 * (rb.override || 0.5) + 0.25;
      return Math.max(0.3, m / sp);
    }

    function releaseZone(rb) {
      if (!rb || !rb.zone) return;
      var z = ZONES[rb.zone];
      if (z && z.owner === rb.id) z.owner = null;
    }

    function updateRobot(rb, dt) {
      var a = rb.auto;      if (!rb.servo) { rb.status = 'SERVO OFF'; releaseZone(rb); return; }
      if (rb.mode !== 'AUTO') { rb.status = 'T1 · 수동'; releaseZone(rb); return; }
      if (!a.running) { rb.status = 'AUTO 정지'; releaseZone(rb); return; }
      if (STATE.collision && rb.cellKey.split(':')[0] === STATE.collision.lane) { rb.status = '충돌 정지'; return; }

      if (a.phase === 'wait') {
        rb.status = 'WAIT DI · 대기'; rb.waitT += dt;
        var zw = rb.zone ? ZONES[rb.zone] : null;
        if (zoneOwnerActive(zw, rb.id)) return;
        if (!zoneOccupied(rb)) {
          var wpt = rb.program[a.idx];
          if (wpt) {
            a.from = rb.rig.pose.slice();
            a.to = wpt.j.slice();
            a.dur = Math.max(0.3, moveDuration(a.from, a.to, rb));
            a.t = 0;
            a.phase = 'move';
            if (zw) zw.owner = rb.id;
          } else { a.phase = 'idle'; }
        }
        return;
      }
      if (a.phase === 'dwell') {
        rb.status = 'AUTO · ' + (rb.program[a.idx] ? rb.program[a.idx].tag : '');
        a.dwell -= dt;
        if (rb.program[a.idx] && rb.program[a.idx].tag === 'SPOT' && Math.random() < dt * 22) {
          var tip = rb.rig.tipWorld();
          burst(tip, 2, true);
          weldLight.position.copy(tip); weldLight.intensity = 5; weldT = 0.12;
          rb.sparkT = 0.2;
          /* v3.4 — 용접 스파크 구간에서 스폿 용접음(쿵/지지직)을 울리게 */
          if (opts.onBeat) { try { opts.onBeat('weld'); } catch (e) { } }
        }
        if (a.dwell <= 0) advance(rb);
        return;
      }
      if (a.phase === 'move') {
        a.t += dt / Math.max(0.05, a.dur);
        var k = Math.min(1, a.t);
        var e = k * k * (3 - 2 * k);
        var pose = [];
        for (var i = 0; i < 6; i++) pose[i] = a.from[i] + (a.to[i] - a.from[i]) * e;
        rb.rig.setPose(pose);
        rb.status = 'AUTO 이동';
        if (a.t >= 1) {
          rb.rig.setPose(a.to);
          if (rb.program[a.idx]) {
            a.phase = 'dwell';
            a.dwell = dwellFor(rb.program[a.idx].tag);
            rb.sel = a.idx;
          } else { a.idx = 0; a.phase = 'dwell'; a.dwell = 0.2; }
        }
      }
    }
    function dwellFor(tag) {
      return tag === 'SPOT' ? 0.85 : tag === 'PICK' ? 0.5 : tag === 'PLACE' ? 0.5 : tag === 'WAIT' ? 0.3 : tag === 'HOME' ? 0.35 : 0.1;
    }
    function advance(rb) {
      var a = rb.auto, n = rb.program.length;
      var next = (a.idx + 1) % Math.max(1, n);
      var npt = rb.program[next];
      if (!npt) { a.running = false; return; }
      /* 간섭 구역 진입 전 인터록 확인 — 구역은 한 번에 한 대만 */
      if (!zonePermit(rb, pointTip(rb, npt))) {
        a.idx = next; a.phase = 'wait'; a.waitT = 0; a.from = null;
        rb.status = 'WAIT DI · 대기';
        HIST.waits++;
        return;
      }
      /* 한 사이클(마지막 → 첫 포인트) 완료 시간 기록 */
      if (next === 0) {
        HIST.cycles++;
        if (a.cycStart != null) a.lastCycle = Math.max(0.2, STATE.clock - a.cycStart);
        a.cycStart = STATE.clock;
      }
      a.from = rb.rig.pose.slice();
      a.to = npt.j.slice();
      a.idx = next; a.t = 0;
      a.dur = moveDuration(a.from, a.to, rb);
      a.phase = 'move';
    }

    /* ── 충돌 검사 ── */
    function segDist(p1, q1, p2, q2) {
      var ux = q1.x - p1.x, uy = q1.y - p1.y, uz = q1.z - p1.z;
      var vx = q2.x - p2.x, vy = q2.y - p2.y, vz = q2.z - p2.z;
      var wx = p1.x - p2.x, wy = p1.y - p2.y, wz = p1.z - p2.z;
      var a = ux * ux + uy * uy + uz * uz;
      var b = ux * vx + uy * vy + uz * vz;
      var c = vx * vx + vy * vy + vz * vz;
      var d = ux * wx + uy * wy + uz * wz;
      var e = vx * wx + vy * wy + vz * wz;
      var D = a * c - b * b, sc, tc;
      if (D < 1e-8) { sc = 0; tc = (b > c ? d / b : e / c); }
      else { sc = (b * e - c * d) / D; tc = (a * e - b * d) / D; }
      sc = clamp(sc, 0, 1); tc = clamp(tc, 0, 1);
      var dx = p1.x + ux * sc - (p2.x + vx * tc);
      var dy = p1.y + uy * sc - (p2.y + vy * tc);
      var dz = p1.z + uz * sc - (p2.z + vz * tc);
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    var GRACE = 0;
    function checkCollision() {
      if (STATE.collision || GRACE > 0) return;
      for (var zk in ZONES) {
        var z = ZONES[zk];
        var rs = z.robots.map(function (id) { return ROBOT_BY_ID[id]; }).filter(Boolean);
        for (var i = 0; i < rs.length; i++) {
          for (var j = i + 1; j < rs.length; j++) {
            var a = rs[i], b = rs[j];
            if (a.mode !== 'AUTO' || b.mode !== 'AUTO' || !a.servo || !b.servo) continue;
            if (!a.auto.running || !b.auto.running) continue;
            var pa = a.rig.pointsWorld(a._pts || (a._pts = []));
            var pb = b.rig.pointsWorld(b._pts || (b._pts = []));
            var best = 99, bp = null;
            for (var m = 0; m < pa.length - 1; m++) {
              for (var n = 0; n < pb.length - 1; n++) {
                var d = segDist(pa[m], pa[m + 1], pb[n], pb[n + 1]);
                if (d < best) {
                  best = d;
                  bp = new T.Vector3().addVectors(pa[m], pb[n]).multiplyScalar(0.5);
                }
              }
            }
            if (best < 0.22) {
              doCollision(a, b, bp);
              return;
            }
            /* 둘 다 인터록 ON이면 부딪히기 전에 한 대를 WAIT DI로 세운다 */
            if (best < 0.55 && a.interlock && b.interlock) {
              var y = (a.id > b.id) ? a : b;
              if (y.auto.phase !== 'wait') {
                y.auto.phase = 'wait'; y.auto.waitT = 0; y.auto.from = null;
                y.status = 'WAIT DI · 대기';
                releaseZone(y);
                HIST.waits++;
              }
            }
          }
        }
      }
    }
    function doCollision(a, b, pos) {
      HIST.collisions++;
      HIST.lastCollision = Math.round(STATE.clock * 10) / 10;
      Object.keys(ZONES).forEach(function (k) { ZONES[k].owner = null; });
      STATE.collision = { t: 0, pos: pos ? pos.clone() : new T.Vector3(a.x, 1.2, a.z), ids: [a.id, b.id], lane: a.cellKey.split(':')[0] };
      /* 충돌 지점으로 화면을 옮겨 무엇이 부딪혔는지 보이게 */
      if (STATE.cfg.autozoom) {
        var cp = STATE.collision.pos;
        camTarget.tx = clamp(cp.x, -20, 14);
        camTarget.tz = clamp(cp.z, -9.5, 12);
        camTarget.dist = Math.min(camTarget.dist, 15);
        followT = performance.now() + 9000;
      }
      burst(pos, 120, true);
      weldLight.position.copy(pos); weldLight.intensity = 22; weldT = 0.6;
      shake = 0.55;
      if (opts.onCollision) { try { opts.onCollision({ robots: [a.id, b.id] }); } catch (e) { } }
      var fl = document.getElementById('pdFlash');
      if (fl) { fl.classList.add('on'); setTimeout(function () { fl.classList.remove('on'); }, 520); }
      if (window.SFP) window.SFP.onAlarm(STATE.collision);
    }

    /* ═════════════════════════ 카메라 · 입력 ═════════════════════════ */
    /* 화면 비율에 따른 기본 앵글 — 개념 렌더처럼 낮은 ¾ 시점 */
    function homeEl() { return cam.aspect < 0.82 ? 0.80 : 0.74; }
    function homeView() {
      var portrait = cam.aspect < 0.82;
      var el = homeEl();
      var xs = [], zs = [], built = false;
      ['P', 'A', 'B'].forEach(function (id) {
        if (!lanes[id].built) return;
        activeStations(id).forEach(function (c) { xs.push(c.x); zs.push(c.z); built = true; });
      });
      if (!built) return { tx: -10.8, tz: 7.2, dist: portrait ? 20 : 28, az: portrait ? 1.12 : 0.62 };
      var min, max, zmin, zmax;
      if (portrait) {
        /* 세로 화면: 프레스 셀 + 헴/스폿 셀만 크게 담는다.
           라인 전체를 담으면 원경이 돼서 로봇·PBR 질감이 안 보인다. */
        var pxs = [], pzs = [];
        activeStations('P').forEach(function (c) { pxs.push(c.x); pzs.push(c.z); });
        if (!pxs.length) { pxs = xs; pzs = zs; }
        var focusX = -10.8, half = 5.0;              /* 800톤 프레스 중심 */
        var pxmin = Math.min.apply(null, pxs), pxmax = Math.max.apply(null, pxs);
        min = Math.max(pxmin - 1.6, focusX - half);
        max = Math.min(pxmax + 1.6, focusX + half);
        if (max - min < 8) { min = focusX - 4.4; max = focusX + 4.4; }
        zmin = Math.min.apply(null, pzs) - 3.8;
        zmax = Math.max.apply(null, pzs) + 4.2;
      } else {
        min = Math.min.apply(null, xs) - 4; max = Math.max.apply(null, xs) + 4.5;
        zmin = Math.min.apply(null, zs) - 3.4; zmax = Math.max.apply(null, zs) + 3.6;
        /* 데스크톱은 라인 전체를 담으면 원경이 되어 프레스 클로즈업/탑뷰로
           망가지므로, 20m 폭만 ¾ 시점으로 보여주고 ‘전체’ 버튼에 맡긴다 */
        var minSpan = 14, maxSpanX = 20, minZ = 11.0;
        if (max - min > maxSpanX) { var mc1 = (min + max) / 2; min = mc1 - maxSpanX / 2; max = mc1 + maxSpanX / 2; }
        if (max - min < minSpan) { var mc0 = (min + max) / 2; min = mc0 - minSpan / 2; max = mc0 + minSpan / 2; }
        if (zmax - zmin < minZ) { var zc0 = (zmin + zmax) / 2; zmin = zc0 - minZ / 2; zmax = zc0 + minZ / 2; }
      }
      var cx = (min + max) / 2, cz = (zmin + zmax) / 2;
      var az = portrait ? 1.12 : 0.62;
      /* 바운딩 박스 8개 꼭짓점을 카메라 화면축에 투영해 필요한 거리 계산 */
      var tanV = Math.tan(cam.fov * Math.PI / 360);
      var tanH = tanV * cam.aspect;
      var ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
      var fx = -sa * ce, fy = -se, fz = -ca * ce;
      var rx = ca, ry = 0, rz = -sa;
      var ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
      var need = 0;
      for (var i = 0; i < 8; i++) {
        var px = (i & 1 ? max : min) - cx;
        var py = (i & 2 ? 4.6 : 0) - 1.25;
        var pz = (i & 4 ? zmax : zmin) - cz;
        var dx = px * rx + py * ry + pz * rz;
        var dy = px * ux + py * uy + pz * uz;
        var df = -(px * fx + py * fy + pz * fz);
        need = Math.max(need, Math.abs(dx) / tanH + df, Math.abs(dy) / tanV + df);
      }
      return { tx: cx, tz: cz, dist: clamp(need * 0.90, portrait ? 13 : 18, 64), az: az };
    }
    var HOME = { tx: -8, tz: 4, dist: 34 };
    function resetView() {
      var h = homeView();
      HOME = h;
      camHold = false;
      elHold = null;
      followT = 0;
      camTarget.tx = h.tx; camTarget.tz = h.tz; camTarget.dist = h.dist;
      if (h.az != null) cam.az = h.az;
    }

    var ptrs = {}, drag = null, pinch = 0;
    function ndc(e) {
      var r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1, px: e.clientX - r.left, py: e.clientY - r.top };
    }
    canvas.addEventListener('pointerdown', function (e) {
      if (WALK.on) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(ptrs);
      if (ids.length === 1) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: 0 };
      else if (ids.length === 2) {
        var a = ptrs[ids[0]], b = ptrs[ids[1]];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
        pinchAng = Math.atan2(b.y - a.y, b.x - a.x);
        drag = null;
      }
    });
    var pinchAng = null;
    canvas.addEventListener('pointermove', function (e) {
      if (WALK.on) return;
      if (!ptrs[e.pointerId]) return;
      ptrs[e.pointerId].x = e.clientX; ptrs[e.pointerId].y = e.clientY;
      var ids = Object.keys(ptrs);
      if (ids.length >= 2) {
        var a = ptrs[ids[0]], b = ptrs[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) camTarget.dist = clamp(camTarget.dist * (pinch / d), 12, 75);
        pinch = d; followT = performance.now() + 6000; camHold = false; elHold = null;
        /* v3.4 — 두 손가락 비틀기로 카메라 회전 (앞·옆면을 볼 수 있게) */
        var ang = Math.atan2(b.y - a.y, b.x - a.x);
        if (pinchAng != null) {
          var da = ang - pinchAng;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          if (Math.abs(da) < 0.5) { cam.az -= da; HOME.az = cam.az; }
        }
        pinchAng = ang;
        return;
      }
      if (drag && e.pointerId === drag.id) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.x = e.clientX; drag.y = e.clientY;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        if (drag.moved > 5) panBy(dx, dy);
      }
    });
    function onUp(e) {
      if (drag && e.pointerId === drag.id) {
        var dt = performance.now() - drag.t;
        if (drag.moved < 9 && dt < 500) tapAt(drag.x0, drag.y0);
      }
      delete ptrs[e.pointerId];
      if (Object.keys(ptrs).length < 2) { pinch = 0; pinchAng = null; }
      drag = null;
    }
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      camTarget.dist = clamp(camTarget.dist * (e.deltaY < 0 ? 0.9 : 1.11), 12, 75);
      followT = performance.now() + 5000;
      camHold = false; elHold = null;
    }, { passive: false });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    function panBy(dx, dy) {
      var k = cam.dist * 0.0016;
      var rx = Math.cos(cam.az), rz = -Math.sin(cam.az);
      var fx = -Math.sin(cam.az), fz = -Math.cos(cam.az);
      camTarget.tx = clamp(camTarget.tx - rx * dx * k + fx * dy * k * 1.2, -26, 20);
      camTarget.tz = clamp(camTarget.tz - rz * dx * k + fz * dy * k * 1.2, -10.5, 15);
      followT = performance.now() + 6000;
      camHold = false;
      elHold = null;
    }

    var ray = new T.Raycaster();
    var _m = new T.Vector2();
    function tapAt(px, py) {
      var r = canvas.getBoundingClientRect();
      _m.x = (px / r.width) * 2 - 1;
      _m.y = -(py / r.height) * 2 + 1;
      ray.setFromCamera(_m, camera);
      var hits = ray.intersectObjects(robotPickList, false);
      for (var i = 0; i < hits.length; i++) {
        var o = hits[i].object, id = null;
        while (o) { if (o.userData && o.userData.robotId) { id = o.userData.robotId; break; } o = o.parent; }
        if (id && ROBOT_BY_ID[id]) { openRobot(id); return; }
      }
      /* 셀 탭 */
      var best = null, bd = 80;
      laneCells().forEach(function (c) {
        var v = new T.Vector3(c.x, 1.2, c.z).project(camera);
        if (v.z > 1) return;
        var sx = (v.x * 0.5 + 0.5) * r.width, sy = (-v.y * 0.5 + 0.5) * r.height;
        var d = Math.hypot(sx - px, sy - py);
        if (d < bd) { bd = d; best = c; }
      });
      if (best && opts.onCellTap) {
        var cell = cellByKey(best.key);
        try { opts.onCellTap({ key: best.key, name: best.name, id: best.id, lane: best.lane, alarmed: !!(cell && cell.alarmed) }); } catch (e) { }
      }
    }
    var robotPickList = [];
    function refreshPick() {
      robotPickList = [];
      robots.forEach(function (r) {
        r.rig.group.traverse(function (o) { if (o.isMesh) { o.userData.robotId = r.id; robotPickList.push(o); } });
      });
    }

    /* ═════════════════════════ 워킹 모드 ═════════════════════════ */
    var WALK = { on: false, x: -14, z: 5.0, yaw: 0, phase: 0, keys: {}, joy: { x: 0, y: 0 }, jsx: 0, jsy: 0, near: '' };
    var player = L.worker({ vest: 'blue', name: 'KROONG' });
    player.position.set(WALK.x, 0, WALK.z);
    world.add(player);
    var npcs = [];
    function addNpc(x, z, yaw, route, vest) {
      var w = L.worker({ vest: vest || 'orange' });
      w.position.set(x, 0, z);
      world.add(w);
      npcs.push({ g: w, x: x, z: z, yaw: yaw, t: Math.random() * 10, route: route || null, ri: 0, speed: 0.9 });
    }
    addNpc(-18.5, 5.05, 0, [[-18.5, 5.05], [-4, 5.05]], 'orange');
    addNpc(6.2, 5.05, Math.PI, [[6.2, 5.05], [-9, 5.05]], 'orange');
    addNpc(-13.5, -1.2, Math.PI / 2, null, 'orange');
    addNpc(9.5, 12.2, -Math.PI / 2, [[9.5, 12.2], [-14, 12.2]], 'orange');

    function walkFree(x, z) {
      if (x < -23.6 || x > 17.8 || z < -9.0 || z > 16.6) return false;
      var obs = OBSTACLES;
      for (var i = 0; i < obs.length; i++) {
        var o = obs[i];
        if (x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) return false;
      }
      /* v3.4 — BIW A/B 라인 설비도 통과하지 못하게 막는다 (예전엔 라인 위를 그냥 걸어 다녔다) */
      for (var d = 0; d < dynObs.length; d++) {
        var q = dynObs[d];
        if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) return false;
      }
      /* 로봇 몸체도 장애물 */
      for (var r = 0; r < robots.length; r++) {
        if (Math.hypot(x - robots[r].x, z - robots[r].z) < 0.78) return false;
      }
      return true;
    }
    var dynObs = [];
    function rebuildDynObs() {
      dynObs.length = 0;
      ['A', 'B'].forEach(function (id) {
        if (!lanes[id].built) return;
        activeStations(id).forEach(function (c) {
          var hw = c.id === 'hang' ? 2.6 : c.id === 'biw_in' ? 2.4 : 1.75;
          var hd = c.id === 'hang' ? 1.7 : 1.75;
          dynObs.push({ x0: c.x - hw, x1: c.x + hw, z0: c.z - hd, z1: c.z + hd });
        });
      });
    }
    /* 설비 충돌 박스 */
    var OBSTACLES = [
      { x0: -12.9, x1: -8.7, z0: 5.9, z1: 9.3 },   /* 프레스 */
      { x0: -17.9, x1: -14.9, z0: 9.0, z1: 11.2 }, /* 디스태커 */
      { x0: -7.0, x1: -3.4, z0: 6.4, z1: 9.2 },    /* 헴 지그 */
      { x0: -1.4, x1: 2.2, z0: 6.4, z1: 9.2 },     /* 스폿 지그 */
      { x0: -12.4, x1: 14.2, z0: -5.6, z1: -3.6 }, /* A 컨베이어 */
      { x0: -12.4, x1: 14.2, z0: 1.3, z1: 3.3 },   /* B 컨베이어 */
      { x0: -12.4, x1: 14.2, z0: 6.6, z1: 8.6 }    /* P 컨베이어 */
    ];

    function setWalk(on) {
      on = !!on;
      if (on === WALK.on) return WALK.on;
      WALK.on = on;
      WALK.keys = {}; WALK.joy.x = 0; WALK.joy.y = 0; WALK.jsx = 0; WALK.jsy = 0;
      if (on) {
        WALK.x = clamp(cam.tx, -22, 16);
        WALK.z = clamp(cam.tz + 2.0, -8, 15);
        if (!walkFree(WALK.x, WALK.z)) { WALK.z = 5.05; }
        player.position.set(WALK.x, 0, WALK.z);
        player.visible = true;
        followT = 0;
      } else {
        resetView();
      }
      return WALK.on;
    }
    function stepWalk(dt) {
      if (!isFinite(dt) || dt < 0) dt = 0;
      dt = Math.min(dt, 0.06);
      var jx = WALK.joy.x, jy = WALK.joy.y;
      if (WALK.keys.l) jx -= 1;
      if (WALK.keys.r) jx += 1;
      if (WALK.keys.f) jy -= 1;
      if (WALK.keys.b) jy += 1;
      var mag = Math.hypot(jx, jy);
      if (mag > 1) { jx /= mag; jy /= mag; mag = 1; }
      var kk = 1 - Math.exp(-dt * 26);
      WALK.jsx += (jx - WALK.jsx) * kk;
      WALK.jsy += (jy - WALK.jsy) * kk;
      var ax = Math.cos(cam.az), az = -Math.sin(cam.az);   /* 화면 오른쪽 */
      var fx = -Math.sin(cam.az), fz = -Math.cos(cam.az);  /* 화면 위(앞) */
      var dx = ax * WALK.jsx + fx * (-WALK.jsy);
      var dz = az * WALK.jsx + fz * (-WALK.jsy);
      var moving = Math.hypot(WALK.jsx, WALK.jsy) > 0.12;
      if (moving) {
        var sp = 3.5;
        var nx = WALK.x + dx * sp * dt, nz = WALK.z + dz * sp * dt;
        if (walkFree(nx, WALK.z)) WALK.x = nx;
        if (walkFree(WALK.x, nz)) WALK.z = nz;
        WALK.yaw = Math.atan2(dx, dz);
        WALK.phase += dt * 7.4;
      }
      player.position.set(WALK.x, 0, WALK.z);
      var targetYaw = WALK.yaw;
      var d = ((targetYaw - player.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      player.rotation.y += d * Math.min(1, dt * 9);
      player.userData.walk(WALK.phase, moving, 1);
      camTarget.tx = WALK.x; camTarget.tz = WALK.z; camTarget.dist = 9.5;

      var best = null, bd = 4.6;
      laneCells().forEach(function (c) {
        var d2 = Math.hypot(c.x - WALK.x, c.z - WALK.z);
        if (d2 < bd) { bd = d2; best = c; }
      });
      var key = best ? best.key : '';
      if (key !== WALK.near) {
        WALK.near = key;
        if (opts.onNear) {
          var cell = best ? cellByKey(key) : null;
          try { opts.onNear(best ? { key: best.key, name: best.name, id: best.id, lane: best.lane, alarmed: !!(cell && cell.alarmed) } : null); } catch (e) { }
        }
      }
    }
    var KEYMAP = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r' };
    window.addEventListener('keydown', function (e) {
      if (!WALK.on) return;
      var m = KEYMAP[String(e.key || '').toLowerCase()];
      if (!m) return;
      WALK.keys[m] = 1;
      if (e.preventDefault) e.preventDefault();
    }, { passive: false });
    window.addEventListener('keyup', function (e) {
      var m = KEYMAP[String(e.key || '').toLowerCase()];
      if (!m) return;
      WALK.keys[m] = 0;
    });
    window.addEventListener('blur', function () { WALK.keys = {}; WALK.jsx = 0; WALK.jsy = 0; });

    /* ═════════════════════════ NPC ═════════════════════════ */
    function updateNpcs(dt, t) {
      npcs.forEach(function (n) {
        if (!n.route) {
          n.g.userData.walk(t + n.t, false, 0);
          return;
        }
        var p = n.route[n.ri];
        var dx = p[0] - n.x, dz = p[1] - n.z;
        var d = Math.hypot(dx, dz);
        if (d < 0.15) { n.ri = (n.ri + 1) % n.route.length; n.t += 2.5; }
        else {
          n.x += dx / d * n.speed * dt; n.z += dz / d * n.speed * dt;
          var yaw = Math.atan2(dx, dz);
          var dd = ((yaw - n.g.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          n.g.rotation.y += dd * Math.min(1, dt * 6);
          n.g.userData.walk(t * 1.05 + n.t, true, 1);
        }
        n.g.position.set(n.x, 0, n.z);
      });
    }

    /* ═════════════════════════ AGV ═════════════════════════ */
    function addAgv(x, z, rot) {
      var g = L.agv();
      g.position.set(x, 0, z); g.rotation.y = rot || 0;
      world.add(g);
      agvs.push({ g: g, x: x, z: z, dir: 1, t: Math.random() * 5 });
    }
    addAgv(-19.5, 12.9, 0);
    addAgv(11.8, 12.9, Math.PI);
    function updateAgvs(dt, t) {
      agvs.forEach(function (a, i) {
        a.g.position.x += a.dir * 0.55 * dt;
        if (a.g.position.x > 13) { a.dir = -1; a.g.rotation.y = Math.PI; }
        if (a.g.position.x < -21) { a.dir = 1; a.g.rotation.y = 0; }
      });
    }

    /* ═════════════════════════ 출하 트럭 (v3.5) ═════════════════════════
       납품이 끝난 교대에만 도크로 들어와 정차했다가 빠져나간다.
       대기 중에는 보이지 않으므로 상시 드로우콜 부담은 없다. */
    var TRUCK = { g: null, state: 'off', x: 0, t: 0 };
    function ensureTruck() {
      if (TRUCK.g) return TRUCK.g;
      var g = L.truck();
      g.scale.set(0.82, 0.82, 0.82);
      g.visible = false;
      world.add(g);
      TRUCK.g = g;
      return g;
    }
    function dispatchTruck(kind) {
      var g = ensureTruck();
      TRUCK.state = 'in';
      TRUCK.x = 25.5;
      TRUCK.t = 0;
      TRUCK.kind = kind || 'ship';
      g.visible = true;
      g.position.set(TRUCK.x, 0, 10.9);
      g.rotation.y = 0;
      return true;
    }
    function updateTruck(dt) {
      var g = TRUCK.g;
      if (!g || TRUCK.state === 'off') return;
      TRUCK.t += dt;
      if (TRUCK.state === 'in') {
        TRUCK.x -= dt * 5.2;
        if (TRUCK.x <= 15.6) { TRUCK.x = 15.6; TRUCK.state = 'wait'; TRUCK.t = 0; }
      } else if (TRUCK.state === 'wait') {
        if (TRUCK.t > 5.5) { TRUCK.state = 'out'; TRUCK.t = 0; }
      } else if (TRUCK.state === 'out') {
        TRUCK.x += dt * 5.6;
        if (TRUCK.x > 30) { TRUCK.state = 'off'; g.visible = false; }
      }
      g.position.x = TRUCK.x;
    }
    function setAlarm(key) {
      var c = cellByKey(key);
      if (!c) return false;
      if (STATE.alarm && STATE.alarm !== key) {
        var prev = cellByKey(STATE.alarm);
        if (prev) prev.alarmed = false;
      }
      STATE.alarm = key;
      c.alarmed = true;
      c.beacon = c.beacon || makeBeacon(c.x, c.z);
      c.beacon.visible = true;
      burst(new T.Vector3(c.x, 1.6, c.z), 60, true);
      return true;
    }
    function clearAlarm() {
      if (STATE.alarm) {
        var c = cellByKey(STATE.alarm);
        if (c) { c.alarmed = false; if (c.beacon) c.beacon.visible = false; }
      }
      STATE.alarm = null;
      STATE.alarmCode = '';
    }
    var beaconGeo = null;
    function makeBeacon(x, z, color, scale) {
      var col = color || 0xff3b3b;
      var g = new T.Group();
      var ring = new T.Mesh(new T.RingGeometry(0.9, 1.15, 28), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
      g.add(ring);
      var cone = new T.Mesh(new T.ConeGeometry(0.55, 2.6, 16, 1, true), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, side: T.DoubleSide, depthWrite: false }));
      cone.position.y = 1.3;
      g.add(cone);
      g.position.set(x, 0, z);
      if (scale && scale !== 1) g.scale.set(scale, scale, scale);
      world.add(g);
      return g;
    }
    /* v3.6 — 알람이 아닌 '주의' 상태(금형 수명 소진·연마)를 3D 씬에 호박색 비콘으로 표시 */
    function setWarn(key, on) {
      var c = cellByKey(key);
      if (!c) return false;
      if (on) {
        if (!c.warnBeacon) {
          c.warnBeacon = makeBeacon(c.x, c.z, 0xffb020, 0.82);
          c.warnBeacon.children.forEach(function (m) { if (m.material) m.material.opacity = Math.min(m.material.opacity, 0.34); });
        }
        c.warn = true;
        c.warnBeacon.visible = true;
      } else {
        c.warn = false;
        if (c.warnBeacon) c.warnBeacon.visible = false;
      }
      return true;
    }

    /* ═════════════ v3.17 — 3D 황금기 조명 · 분기 S 축하 버스트 ═════════════
       v3.18 — 황금기 이중 링 회전 · 3D 골든 버스트(Clicker Heroes Clickables)
       v3.19 — 혼돈 계약 등급별 조명(Hades Chaos Gate) · 보스 교대 표식 · 제비뽑기 연출 */
    var GOLDEN = false, goldRing = null, goldRing2 = null, goldBursts = 0, chalT = 0, chalRing = null;
    var CHAOSGRADE = null, BOSSRULE = null, chaosRing = null, bossRing = null, shrineRing = null, shrineT = 0, shrineSpins = 0, bossMarks = 0;
    var chaosGate = null, chaosGateCore = null, gateMarks = 0;   /* v3.20 — 3D 혼돈 게이트(Risk of Rain 2 Teleporter) */
    /* v3.21 — Diablo IV Sigil Tier: 혼돈 게이트 등급별 크기·파티클 · DMC Style Rank: 5연속 3D 금빛 후광 */
    var chaosGateSparks = null, gateSparksN = 0, STREAK = 0, streakRing = null;
    /* v3.22 — DMC 스타일 SSS 이중 링 · RollerCoaster Tycoon 정비 등급 분진/광택 */
    var sssRing = null, MAINTTIER = 1, maintDust = null, maintCleanRing = null;
    var GATE_SCALE = { low: 0.78, mid: 1.0, high: 1.32 }, GATE_SPARKS = { low: 0, mid: 10, high: 26 };
    function ensureGateSparks() {
      if (chaosGateSparks || !chaosGate) return;
      var N = 26, arr = new Float32Array(N * 3);
      for (var i = 0; i < N; i++) {
        var a = (i / N) * Math.PI * 2 + (i % 3) * 0.4, rr = 1.55 + 0.22 + (i % 5) * 0.07;
        arr[i * 3] = Math.cos(a) * rr; arr[i * 3 + 1] = Math.sin(a) * rr; arr[i * 3 + 2] = ((i % 7) - 3) * 0.16;
      }
      var geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(arr, 3));
      var mat = new T.PointsMaterial({ color: 0xb98cff, size: 0.16, transparent: true, opacity: 0.85, depthWrite: false });
      chaosGateSparks = new T.Points(geo, mat);
      chaosGate.add(chaosGateSparks);
    }
    var CHAOSCOL = {
      low: { key: 0xd7c4ff, hemi: 0x8f82c8, ring: 0xb98cff, ci: 3.3 },
      mid: { key: 0xffc9a4, hemi: 0xb5826e, ring: 0xff9a6b, ci: 3.4 },
      high: { key: 0xff9898, hemi: 0xc26a6a, ring: 0xff5a5a, ci: 3.5 }
    };
    function applyGolden() {
      if (GOLDEN) {
        key.color.setHex(0xffdfa0); key.intensity = 3.55;
        hemi.color.setHex(0xc9b27a); hemi.intensity = 0.32;
      } else {
        key.color.setHex(0xfffaf3); key.intensity = 3.1;
        hemi.color.setHex(0x9dbde4); hemi.intensity = 0.26;
      }
      var cc = CHAOSGRADE ? CHAOSCOL[CHAOSGRADE] : null;
      if (cc) { key.color.setHex(cc.key); key.intensity = cc.ci; hemi.color.setHex(cc.hemi); hemi.intensity = 0.28; }
      if (GOLDEN && !goldRing) {
        var g = new T.Mesh(new T.RingGeometry(6.4, 7.4, 48), new T.MeshBasicMaterial({ color: 0xffc94d, transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false }));
        g.rotation.x = -Math.PI / 2; g.position.set((LANE.P.x0 + LANE.P.x1) / 2, 0.04, 1.4);
        world.add(g); goldRing = g;
      }
      if (GOLDEN && !goldRing2) {
        var g2 = new T.Mesh(new T.RingGeometry(2.6, 3.3, 40), new T.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.18, side: T.DoubleSide, depthWrite: false }));
        g2.rotation.x = -Math.PI / 2; g2.position.set((LANE.P.x0 + LANE.P.x1) / 2, 0.05, 1.4);
        world.add(g2); goldRing2 = g2;
      }
      if (goldRing) goldRing.visible = GOLDEN;
      if (goldRing2) goldRing2.visible = GOLDEN;
      if (cc && !chaosRing) {
        var g3 = new T.Mesh(new T.RingGeometry(8.2, 9.0, 48), new T.MeshBasicMaterial({ color: 0xb98cff, transparent: true, opacity: 0.24, side: T.DoubleSide, depthWrite: false }));
        g3.rotation.x = -Math.PI / 2; g3.position.set((LANE.P.x0 + LANE.P.x1) / 2, 0.045, 1.4);
        world.add(g3); chaosRing = g3;
      }
      if (chaosRing) { chaosRing.visible = !!cc; if (cc) chaosRing.material.color.setHex(cc.ring); }
      /* v3.20 — 혼돈 계약 중이면 라인 앞쪽에 등급 색 관문(토러스 + 발광 판)이 서고 회전한다 */
      if (cc && !chaosGate) {
        var gg = new T.Group();
        var tor = new T.Mesh(new T.TorusGeometry(1.55, 0.17, 10, 36), new T.MeshBasicMaterial({ color: 0xb98cff, transparent: true, opacity: 0.9 }));
        gg.add(tor);
        var disc = new T.Mesh(new T.CircleGeometry(1.38, 32), new T.MeshBasicMaterial({ color: 0xb98cff, transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false }));
        gg.add(disc);
        gg.position.set(cam.aspect < 0.82 ? -9.5 : 3.0, 1.85, cam.aspect < 0.82 ? 10.6 : 4.7);   /* 세로 화면은 프레스 앞, 가로 화면은 B라인 앞 빈 바닥 */
        world.add(gg); chaosGate = gg; chaosGateCore = { tor: tor, disc: disc }; gateMarks++;
      }
      if (chaosGate) {
        chaosGate.visible = !!cc;
        if (cc) {
          chaosGateCore.tor.material.color.setHex(cc.ring); chaosGateCore.disc.material.color.setHex(cc.ring);
          chaosGate.scale.setScalar(GATE_SCALE[CHAOSGRADE] || 1);   /* v3.21 — 등급별 크기: 소 0.78 · 중 1.0 · 대 1.32 */
          ensureGateSparks();
          gateSparksN = GATE_SPARKS[CHAOSGRADE] || 0;
          if (chaosGateSparks) {
            chaosGateSparks.material.color.setHex(cc.ring);
            chaosGateSparks.visible = gateSparksN > 0;
            chaosGateSparks.geometry.setDrawRange(0, gateSparksN);
          }
        } else { gateSparksN = 0; if (chaosGateSparks) chaosGateSparks.visible = false; }
      }
      if (STREAK >= 5 && !streakRing) {
        var sr = new T.Mesh(new T.RingGeometry(5.2, 5.7, 56), new T.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.3, side: T.DoubleSide, depthWrite: false }));
        sr.rotation.x = -Math.PI / 2; sr.position.set((LANE.P.x0 + LANE.P.x1) / 2, 0.07, 1.4);
        world.add(sr); streakRing = sr;
      }
      if (streakRing) streakRing.visible = STREAK >= 5;
      /* v3.22 — 7연속(SSS) 전용 이중 금빛 링 */
      if (STREAK >= 7 && !sssRing) {
        var sr2 = new T.Mesh(new T.RingGeometry(6.1, 6.6, 60), new T.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.34, side: T.DoubleSide, depthWrite: false }));
        sr2.rotation.x = -Math.PI / 2; sr2.position.set((LANE.P.x0 + LANE.P.x1) / 2, 0.085, 1.4);
        world.add(sr2); sssRing = sr2;
      }
      if (sssRing) sssRing.visible = STREAK >= 7;
      if (BOSSRULE && !bossRing) {
        var g4 = new T.Mesh(new T.RingGeometry(4.2, 4.65, 44), new T.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0.5, side: T.DoubleSide, depthWrite: false }));
        g4.rotation.x = -Math.PI / 2; g4.position.set((LANE.P.x0 + LANE.P.x1) / 2, 0.065, 2.0);
        world.add(g4); bossRing = g4;
      }
      if (bossRing) bossRing.visible = !!BOSSRULE;
    }
    function setGolden(on) { GOLDEN = !!on; applyGolden(); return GOLDEN; }
    function setChaos(grade) { CHAOSGRADE = (grade && CHAOSCOL[grade]) ? grade : null; applyGolden(); return CHAOSGRADE; }
    function setStreak(n) { STREAK = Math.max(0, Math.round(+n || 0)); applyGolden(); return STREAK; }   /* v3.21 — DMC 5연속(SS) 후광 · v3.22 — 7연속(SSS) 이중 링 */
    /* v3.22 — RollerCoaster Tycoon Inspection: 정비 등급 절약=분진 · 집중=광택 링 */
    function setMaint(tier) {
      var t = Math.round(+tier);
      MAINTTIER = (t === 0 || t === 2) ? t : 1;
      if (MAINTTIER === 0 && !maintDust) {
        var N = 22, arr = new Float32Array(N * 3), pcx = (LANE.P.x0 + LANE.P.x1) / 2;
        for (var i = 0; i < N; i++) { var a = (i / N) * Math.PI * 2, rr = 0.6 + (i % 5) * 0.6; arr[i * 3] = pcx + Math.cos(a) * rr; arr[i * 3 + 1] = 0.12 + (i % 6) * 0.16; arr[i * 3 + 2] = 1.4 + Math.sin(a) * rr * 0.6; }
        var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(arr, 3));
        maintDust = new T.Points(geo, new T.PointsMaterial({ color: 0xb9a68f, size: 0.2, transparent: true, opacity: 0.5, depthWrite: false }));
        world.add(maintDust);
      }
      if (MAINTTIER === 2 && !maintCleanRing) {
        var cr = new T.Mesh(new T.RingGeometry(2.3, 2.62, 44), new T.MeshBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.26, side: T.DoubleSide, depthWrite: false }));
        cr.rotation.x = -Math.PI / 2; cr.position.set((LANE.P.x0 + LANE.P.x1) / 2, 0.075, 1.4);
        world.add(cr); maintCleanRing = cr;
      }
      if (maintDust) maintDust.visible = MAINTTIER === 0;
      if (maintCleanRing) maintCleanRing.visible = MAINTTIER === 2;
      return MAINTTIER;
    }
    function setBoss(rule) { BOSSRULE = rule || null; if (BOSSRULE) bossMarks++; applyGolden(); return BOSSRULE; }
    function shrineBurst() {
      shrineSpins++;
      var cx = (LANE.P.x0 + LANE.P.x1) / 2, cz = 1.4;
      burst(new T.Vector3(cx, 1.5, cz), 26, false);
      burst(new T.Vector3(cx, 2.1, cz + 0.6), 12, true);
      if (!shrineRing) {
        var rg = new T.Mesh(new T.RingGeometry(1.2, 1.8, 40), new T.MeshBasicMaterial({ color: 0xffb45e, transparent: true, opacity: 0.5, side: T.DoubleSide, depthWrite: false }));
        rg.rotation.x = -Math.PI / 2; rg.position.set(cx, 0.075, cz);
        world.add(rg); shrineRing = rg;
      }
      shrineRing.visible = true; shrineRing.scale.set(1, 1, 1); shrineRing.material.opacity = 0.5; shrineT = 1.4;
      return true;
    }
    /* v3.18 — 3D 골든 버스트: 황금 블랭크·램프 수령 시 라인 위로 금빛 파티클이 퍼진다 */
    function goldBurst() {
      goldBursts++;
      var cx = (LANE.P.x0 + LANE.P.x1) / 2, cz = 1.4;
      burst(new T.Vector3(cx, 1.7, cz), 36, true);
      burst(new T.Vector3(cx - 6, 1.2, cz + 1.2), 16, true);
      burst(new T.Vector3(cx + 6, 1.2, cz - 1.2), 16, true);
      if (goldRing2) goldRing2.visible = true;
      return true;
    }
    function celebrate() {
      ['P', 'A', 'B'].forEach(function (id) {
        var l = lanes[id];
        if (!l || !l.built) return;
        var st = activeStations(id);
        if (!st.length) return;
        var c = st[Math.floor(st.length / 2)];
        burst(new T.Vector3(c.x, 1.8, c.z), 64, true);
      });
      if (!chalRing) {
        var rg = new T.Mesh(new T.RingGeometry(1.6, 2.05, 44), new T.MeshBasicMaterial({ color: 0xffd45e, transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false }));
        rg.rotation.x = -Math.PI / 2; rg.position.set((LANE.P.x0 + LANE.P.x1) / 2, 0.05, 2.4);
        world.add(rg); chalRing = rg;
      }
      chalRing.visible = true; chalRing.scale.set(1, 1, 1); chalRing.material.opacity = 0.55;
      chalT = 1.6;
      return true;
    }

    /* ═════════════════ v3.2 — 티칭 궤적 · 간섭구역 · 인포뷰 오버레이 ═════════════════ */
    var TAGCOL = { HOME: 0x5ec8ff, VIA: 0x9fb3cc, PICK: 0x4fd4a0, SPOT: 0xffa63c, PLACE: 0x9a7bff, WAIT: 0xff5f5f };
    var zoneGroup = null, labelGroup = null;
    function ensureOverlays() {
      /* v3.4 — 인포뷰를 켜기 전에는 셀 라벨·간섭구역이 보이지 않게 초기 상태를 명시 */
      if (!zoneGroup) { zoneGroup = new T.Group(); zoneGroup.userData.keep = true; zoneGroup.visible = infoOn; world.add(zoneGroup); }
      if (!labelGroup) { labelGroup = new T.Group(); labelGroup.userData.keep = true; labelGroup.visible = infoOn; world.add(labelGroup); }
    }
    function clearChildren(g) {
      while (g.children.length) {
        var c = g.children.pop();
        if (c.geometry) c.geometry.dispose();
        if (c.material && c.material.dispose) c.material.dispose();
      }
    }
    /* 로봇 티칭 경로 — 포인트를 실제 IK 자세로 풀어 공구 끝 궤적을 그린다 */
    function buildPath(rb) {
      ensureOverlays();
      if (!rb.pathG) { rb.pathG = new T.Group(); rb.pathG.userData.keep = true; world.add(rb.pathG); }
      var g = rb.pathG;
      clearChildren(g);
      if (!rb.program || rb.program.length < 1) { g.visible = false; return; }
      var save = rb.rig.pose.slice();
      var pts = [];
      rb.program.forEach(function (p) {
        rb.rig.setPose(p.j);
        pts.push(rb.rig.tipWorld().clone());
      });
      rb.rig.setPose(save);
      var pos = [], col = [];
      var seq = pts.slice();
      if (pts.length >= 2) seq.push(pts[0]);
      seq.forEach(function (v) {
        pos.push(v.x, v.y + 0.015, v.z);
        col.push(0.35, 0.78, 1.0);
      });
      var geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      var line = new T.Line(geo, new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
      line.renderOrder = 7;
      g.add(line);
      pts.forEach(function (v, i) {
        var tag = (rb.program[i] && rb.program[i].tag) || 'VIA';
        var isSel = (i === rb.sel);
        var m = new T.Mesh(new T.SphereGeometry(isSel ? 0.105 : 0.062, 14, 10),
          new T.MeshBasicMaterial({ color: TAGCOL[tag] || 0x9fb3cc, transparent: true, opacity: isSel ? 1 : 0.85, depthWrite: false }));
        m.position.copy(v); m.position.y += 0.015;
        m.renderOrder = 8;
        g.add(m);
        if (isSel) {
          var ring = new T.Mesh(new T.TorusGeometry(0.17, 0.014, 8, 22), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
          ring.position.copy(m.position);
          ring.rotation.x = -Math.PI / 2;
          ring.renderOrder = 8;
          g.add(ring);
        }
      });
      g.visible = infoOn || selected === rb.id;
    }
    function refreshPaths() {
      robots.forEach(function (rb) {
        if (rb.pathG) rb.pathG.visible = (infoOn || selected === rb.id) && rb.program.length >= 2;
      });
    }
    /* 간섭 구역 와이어프레임 */
    function buildZoneBoxes() {
      ensureOverlays();
      clearChildren(zoneGroup);
      Object.keys(ZONES).forEach(function (k) {
        var z = ZONES[k];
        var b = z.box;
        var geo = new T.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0);
        var edges = new T.LineSegments(new T.EdgesGeometry(geo), new T.LineBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.85, depthWrite: false }));
        edges.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
        edges.renderOrder = 6;
        zoneGroup.add(edges);
        var floorQ = new T.Mesh(new T.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0),
          new T.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.13, depthWrite: false, side: T.DoubleSide }));
        floorQ.rotation.x = -Math.PI / 2;
        floorQ.position.set((b.x0 + b.x1) / 2, 0.02, (b.z0 + b.z1) / 2);
        zoneGroup.add(floorQ);
        var lbl = new T.Sprite(new T.SpriteMaterial({
          map: L.labelTex('INTERLOCK ' + k, { w: 384, h: 96, size: 40, color: '#ffd479', bg: '#2a1c04', border: '#ffb020' }),
          transparent: true, depthWrite: false
        }));
        lbl.position.set((b.x0 + b.x1) / 2, b.y1 + 1.05, (b.z0 + b.z1) / 2);
        lbl.scale.set(2.3, 0.58, 1);
        zoneGroup.add(lbl);
      });
      zoneGroup.visible = infoOn;
    }
    /* 셀 정보 라벨 (인포뷰) */
    function addCellLabel(parent, cell) {
      ensureOverlays();
      var txt = cell.tag + '  ' + cell.dwell.toFixed(1) + 's';
      var s = new T.Sprite(new T.SpriteMaterial({
        map: L.labelTex(txt, { w: 320, h: 96, size: 46, color: cell.lane === 'P' ? '#ffd479' : '#9fd3ff', bg: '#0a1420', border: '#3a5578' }),
        transparent: true, depthWrite: false
      }));
      s.position.set(cell.x, 2.42, cell.z + 0.2);
      s.scale.set(1.9, 0.57, 1);
      s.userData.lane = cell.lane;
      s.userData.cellKey = cell.key;
      labelGroup.add(s);
      cell.label = s;
    }
    function updateLabels() {
      if (!labelGroup) return;
      labelGroup.visible = infoOn;
      labelGroup.children.forEach(function (s) {
        if (!s.userData.cellKey) return;
        var c = cellByKey(s.userData.cellKey);
        if (c) s.material.opacity = c.alarmed ? 0.45 : 1;
      });
    }

    /* ═════════════════════════ 로봇 API (펜던트) ═════════════════════════ */
    var selected = null;
    function listRobots() {
      return robots.map(function (r) {
        return {
          id: r.id, label: r.label, kind: r.kind, cellKey: r.cellKey, mode: r.mode,
          ready: r.program.length >= 2, running: !!r.auto.running, servo: r.servo,
          interlock: r.interlock, zone: r.zone, status: r.status,
          points: r.program.length, selected: selected === r.id,
          cycle: Math.round((r.auto.lastCycle || 0) * 10) / 10,
        };
      });
    }
    function openRobot(id) {
      var rb = ROBOT_BY_ID[id];
      if (!rb) return false;
      selected = id;
      followT = performance.now() + 600000;
      focusRobot(rb);
      refreshPaths();
      if (window.SFP) window.SFP.open(id);
      return true;
    }
    function focusRobot(rb) {
      var c = cellByKey(rb.cellKey);
      var cx = rb.x, cz = rb.z;
      camTarget.tx = cx - 0.6; camTarget.tz = cz + (cz > 4 ? 0.9 : 0.4);
      camTarget.dist = 11;
      followT = performance.now() + 600000;
    }
    function jogJoint(id, j, dir, dt) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return;
      if (rb.mode !== 'T1') return;
      rb.servo = true;
      var pose = rb.rig.pose.slice();
      var step = (0.55 + rb.override * 1.5) * dt * dir;
      pose[j] = clamp(pose[j] + step, rb.rig.limits[j][0], rb.rig.limits[j][1]);
      rb.rig.setPose(pose);
      rb.status = 'T1 조그 J' + (j + 1);
    }
    function jogWorld(id, axis, dir, dt) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return;
      if (rb.mode !== 'T1') return;
      rb.servo = true;
      var tip = rb.rig.tipWorld().clone();
      var step = (0.35 + rb.override) * dt * dir;
      var v = new T.Vector3();
      if (axis === 0) v.set(step, 0, 0);
      else if (axis === 1) v.set(0, step, 0);
      else v.set(0, 0, step);
      ikSolve(rb, tip.add(v), rb.rig.pose.slice());
      rb.status = 'T1 조그 ' + 'XYZ'[axis];
    }
    function recordPoint(id, tag) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return null;
      if (rb.mode !== 'T1') return null;
      var p = { j: rb.rig.pose.map(function (v) { return Math.round(v * 10000) / 10000; }), tag: tag || 'VIA' };
      rb.program.push(p);
      rb.sel = rb.program.length - 1;
      HIST.teaches++; HIST.lastTeach = Math.round(STATE.clock * 10) / 10;
      saveProgram(rb);
      buildPath(rb);
      return p;
    }
    function deletePoint(id, i) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return;
      rb.program.splice(i, 1);
      rb.sel = Math.max(0, Math.min(rb.sel, rb.program.length - 1));
      saveProgram(rb); buildPath(rb);
    }
    function movePoint(id, i, dir) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return -1;
      var j = i + (dir < 0 ? -1 : 1);
      if (j < 0 || j >= rb.program.length) return -1;
      var tmp = rb.program[i]; rb.program[i] = rb.program[j]; rb.program[j] = tmp;
      rb.sel = j;
      saveProgram(rb); buildPath(rb);
      return j;
    }
    function retagPoint(id, i, tag) {
      var rb = ROBOT_BY_ID[id]; if (!rb || !rb.program[i]) return;
      rb.program[i].tag = tag; saveProgram(rb); buildPath(rb);
    }
    function retrainPoint(id, i) {
      var rb = ROBOT_BY_ID[id]; if (!rb || !rb.program[i]) return;
      rb.program[i].j = rb.rig.pose.slice();
      HIST.teaches++; HIST.lastTeach = Math.round(STATE.clock * 10) / 10;
      saveProgram(rb); buildPath(rb);
    }
    function stepTo(id, i) {
      var rb = ROBOT_BY_ID[id]; if (!rb || !rb.program[i]) return;
      rb.mode = 'T1';
      var from = rb.rig.pose.slice(), to = rb.program[i].j.slice();
      rb.move = { from: from, to: to, t: 0, dur: Math.max(0.4, moveDuration(from, to, rb)) };
      rb.sel = i;
    }
    function setMode(id, mode) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return;
      rb.mode = mode === 'AUTO' ? 'AUTO' : 'T1';
      saveProgram(rb);
      if (rb.mode === 'AUTO') {
        rb.servo = rb.servo || true;
        if (rb.program.length >= 2) startAuto(rb);
        rb.status = rb.program.length >= 2 ? 'AUTO 준비' : '프로그램 없음';
      } else {
        rb.auto.running = false;
        releaseZone(rb);
        rb.status = 'T1 · 수동';
      }
    }
    function setServo(id, on) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return;
      rb.servo = !!on;
    }
    function setAutoRun(id, run) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return;
      if (run) { rb.servo = true; startAuto(rb); }
      else { rb.auto.running = false; releaseZone(rb); }
      saveProgram(rb);
    }
    function setInterlock(id, on) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return;
      rb.interlock = !!on;
      saveProgram(rb);
    }
    function loadPreset(id) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return null;
      rb.program = presetProgram(rb);
      rb.sel = 0;
      saveProgram(rb);
      rb.rig.setPose(rb.home);
      buildPath(rb);
      return rb.program.length;
    }
    /* 블루프린트 — 티칭 프로그램을 슬롯에 저장하고 다른 로봇에 붙여넣기 */
    function saveBlueprint(id, slot) {
      var rb = ROBOT_BY_ID[id]; if (!rb || rb.program.length < 2) return false;
      try {
        localStorage.setItem('kroong.sf3d.bp.' + slot, JSON.stringify({ at: Date.now(), from: rb.label, prog: rb.program }));
        return true;
      } catch (e) { return false; }
    }
    function blueprintInfo(slot) {
      try {
        var raw = localStorage.getItem('kroong.sf3d.bp.' + slot);
        if (!raw) return null;
        var d = JSON.parse(raw);
        return { from: d.from, count: (d.prog || []).length, at: d.at };
      } catch (e) { return null; }
    }
    function loadBlueprint(id, slot) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return 0;
      try {
        var raw = localStorage.getItem('kroong.sf3d.bp.' + slot);
        if (!raw) return 0;
        var d = JSON.parse(raw);
        if (!d || !Array.isArray(d.prog) || d.prog.length < 2) return 0;
        rb.program = d.prog.filter(function (q) { return q && Array.isArray(q.j) && q.j.length === 6; })
          .map(function (q) { return { j: q.j.map(Number), tag: q.tag || 'VIA' }; });
        rb.sel = 0;
        saveProgram(rb); buildPath(rb);
        return rb.program.length;
      } catch (e) { return 0; }
    }
    function fixInterlock() {
      var ids = STATE.collision ? STATE.collision.ids.slice() : [];
      ids.forEach(function (id) {
        var rb = ROBOT_BY_ID[id];
        if (rb && rb.zone) rb.interlock = true;
      });
      resetAlarm();
      /* 복구 후에는 두 로봇을 HOME으로 되돌리고 다시 AUTO로 세운다 (구역 밖에서 순차 진입) */
      ids.forEach(function (id) {
        var rb = ROBOT_BY_ID[id]; if (!rb) return;
        var home = rb.program[0] ? rb.program[0].j : rb.home;
        rb.rig.setPose(home);
        rb.move = null;
        rb.auto.running = false;
        rb.auto.phase = 'idle';
        rb.auto.from = null;
        releaseZone(rb);
        if (rb.program.length >= 2) { rb.mode = 'AUTO'; rb.servo = true; startAuto(rb); }
        saveProgram(rb);
      });
    }
    function resetAlarm() {
      if (!STATE.collision) return;
      STATE.collision = null;
      Object.keys(ZONES).forEach(function (k) { ZONES[k].owner = null; });
      GRACE = 1.4;
      shake = 0;
      if (window.SFP) window.SFP.clearAlarm();
    }
    function robotInfo(id) {
      var rb = ROBOT_BY_ID[id]; if (!rb) return null;
      var c = cellByKey(rb.cellKey);
      var tip = rb.rig.markers.tip.getWorldPosition(new T.Vector3());
      var zl = rb.zoneBox;
      return {
        id: rb.id, label: rb.label, kind: rb.kind, mode: rb.mode, servo: rb.servo,
        override: rb.override, status: rb.status, interlock: rb.interlock, zone: rb.zone,
        zoneName: zl ? (rb.zone || '') : '', points: rb.program.map(function (p, i) { return { i: i, tag: p.tag, j: p.j }; }), count: rb.program.length,
        sel: rb.sel, running: !!rb.auto.running, step: rb.auto.idx,
        cycle: Math.round((rb.auto.lastCycle || 0) * 10) / 10, waitT: Math.round(rb.waitT * 10) / 10,
        pose: rb.rig.pose.map(function (v) { return Math.round(v * 180 / Math.PI); }),
        tip: { x: +tip.x.toFixed(2), y: +tip.y.toFixed(2), z: +tip.z.toFixed(2) },
        cellName: c ? c.name : '', ready: rb.program.length >= 2,
        inZone: rb.zone ? inZone(rb, tip) : false,
        collision: !!STATE.collision
      };
    }

    /* ═════════════════════════ 설정 반영 ═════════════════════════ */
    function setConfig(cfg) {
      /* 라인 구조(셀 해금·금형)가 바뀔 때만 씬을 다시 세운다.
         택트·금형교체 플래그까지 rebuild 하면 업그레이드 순간 모든 유닛이
         재스폰되고 진행이 리셋된다(v2.2에서 고쳤던 회귀). */
      /* v3.4 — 금형(die)은 3D 형상을 바꾸지 않는다. 예전에는 die 가 바뀔 때마다
         전체 라인을 재건설해 BIW 라인의 유닛·로봇·카메라까지 초기화됐다.
         이제 P 라인 금형 교체는 다운타임(12초)만 줄 뿐 씬을 건드리지 않는다. */
      var keys = ['hem', 'pweld', 'pqc', 'biw', 'spot', 'sealer', 'stud', 'inspect', 'hang', 'lineB'];
      var changed = false;
      keys.forEach(function (k) {
        if (cfg[k] !== undefined && cfg[k] !== STATE.cfg[k]) { STATE.cfg[k] = cfg[k]; changed = true; }
      });
      if (cfg.die !== undefined) STATE.cfg.die = cfg.die;
      if (cfg.taktMul !== undefined) STATE.cfg.taktMul = cfg.taktMul;
      if (cfg.pressMul !== undefined) STATE.cfg.pressMul = +cfg.pressMul || 1;
      if (cfg.mastery !== undefined) STATE.cfg.mastery = cfg.mastery || {};
      if (cfg.dieStop !== undefined) STATE.cfg.dieStop = !!cfg.dieStop;
      if (cfg.powerCut !== undefined) STATE.cfg.powerCut = !!cfg.powerCut;
      if (cfg.pressStop !== undefined) STATE.cfg.pressStop = !!cfg.pressStop;
      if (cfg.autozoom !== undefined) STATE.cfg.autozoom = !!cfg.autozoom;
      if (!changed) return;
      rebuildAll();
    }
    function rebuildAll() {
      ZONES = {};
      if (L.clearBelts) L.clearBelts();
      robots.length = 0;
      Object.keys(ROBOT_BY_ID).forEach(function (k) { delete ROBOT_BY_ID[k]; });
      ['P', 'A', 'B'].forEach(buildLane);
      refreshPick();
      resetView();
      if (window.SFP) window.SFP.refreshList();
    }

    /* ═════════════════════════ 루프 ═════════════════════════ */
    var raf = 0, last = 0, running = true;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      var raw = last ? (now - last) / 1000 : 0.016;
      last = now;
      if (!running) return;
      /* v3.3 — 20fps 이하에서도 시뮬레이션 시간이 실제 시간과 어긋나지 않게 상한을 0.2s로 */
      var dt = Math.min(0.2, raw) * STATE.speed;
      /* v3.4 — 일시정지·교대 특성 선택 중에는 시뮬레이션 시계도 멈춘다.
         (예전엔 정지 중에도 clock 이 흘러 재개 직후 택트 EMA가 정지 시간을 먹고 수익률이 폭락했다) */
      if (!(STATE.started && STATE.paused)) STATE.clock += dt;
      if (STATE.collision) STATE.collision.t += raw;
      if (GRACE > 0) GRACE -= raw;

      if (STATE.started && !STATE.paused) {
        ['P', 'A', 'B'].forEach(function (id) { updateLane(lanes[id], dt); });
        robots.forEach(function (rb) { updateRobot(rb, dt); });
        checkCollision();
      }
      /* 카메라 이동 */
      var follow = WALK.on || now < followT || camHold;
      var lerpK = 1 - Math.exp(-raw * (WALK.on ? 7 : 3.2));
      cam.tx += (camTarget.tx - cam.tx) * lerpK;
      cam.tz += (camTarget.tz - cam.tz) * lerpK;
      cam.dist += (camTarget.dist - cam.dist) * lerpK * 0.85;
      if (!follow && !WALK.on) {
        var h = HOME;
        if (h.az != null) cam.az += (h.az - cam.az) * (1 - Math.exp(-raw * 0.8));
        cam.tx += (h.tx - cam.tx) * (1 - Math.exp(-raw * 0.5));
        cam.tz += (h.tz - cam.tz) * (1 - Math.exp(-raw * 0.5));
        cam.dist += (h.dist - cam.dist) * (1 - Math.exp(-raw * 0.5));
        camTarget.tx = cam.tx; camTarget.tz = cam.tz; camTarget.dist = cam.dist;
      }
      cam.el = WALK.on ? 0.42 : (elHold != null ? elHold : homeEl());
      shake = Math.max(0, shake - raw * 1.4);
      applyCam();

      /* 연출 */
      if (pressAnim > 0) {
        pressAnim = Math.max(0, pressAnim - raw * 0.85);
        var pulse = Math.sin(Math.PI * (1 - pressAnim / 1.0));
        if (DIM.press) DIM.press.setRam(2.35 - pulse * 0.78);
      }
      if (weldT > 0) { weldT -= raw; if (weldT <= 0) weldLight.intensity = 0; }
      /* v3.17 — 황금기 링 숨쉬기 · 분기 S 축하 링 퍼짐 · v3.18 — 이중 링 회전 */
      if (GOLDEN && goldRing) goldRing.material.opacity = 0.16 + 0.08 * Math.sin(now / 480);
      if (GOLDEN && goldRing2) { goldRing2.rotation.z = now / 3200; goldRing2.material.opacity = 0.14 + 0.07 * Math.sin(now / 360 + 1.4); }
      /* v3.19 — 혼돈 조명 링 회전 · 보스 표식 숨쉬기 · 제비뽑기 링 퍼짐 */
      if (CHAOSGRADE && chaosRing) { chaosRing.rotation.z = -now / 4200; chaosRing.material.opacity = 0.18 + 0.08 * Math.sin(now / 520); }
      if (CHAOSGRADE && chaosGate && chaosGate.visible) { chaosGate.position.set(cam.aspect < 0.82 ? -9.5 : 3.0, 1.85, cam.aspect < 0.82 ? 10.6 : 4.7); chaosGateCore.tor.rotation.z = now / 900; chaosGate.rotation.y = 0.35 * Math.sin(now / 2400); chaosGateCore.disc.material.opacity = 0.16 + 0.1 * Math.sin(now / 300); }
      if (CHAOSGRADE && chaosGateSparks && chaosGateSparks.visible) { chaosGateSparks.rotation.z = -now / (CHAOSGRADE === 'high' ? 380 : 900); chaosGateSparks.material.opacity = 0.6 + 0.3 * Math.sin(now / 260); }   /* v3.21 — 등급별 파티클 회전 */
      if (STREAK >= 5 && streakRing && streakRing.visible) { streakRing.rotation.z = now / 2000; streakRing.material.opacity = 0.24 + 0.14 * Math.sin(now / 320); }   /* v3.21 — 스트릭 후광 숨쉬기 */
      if (STREAK >= 7 && sssRing && sssRing.visible) { sssRing.rotation.z = -now / 900; sssRing.material.opacity = 0.28 + 0.18 * Math.sin(now / 180); }   /* v3.22 — SSS 이중 링 */
      if (maintDust && maintDust.visible) { maintDust.rotation.y = now / 5200; maintDust.material.opacity = 0.42 + 0.14 * Math.sin(now / 340); }   /* v3.22 — 절약 정비 분진 */
      if (maintCleanRing && maintCleanRing.visible) { maintCleanRing.rotation.z = now / 1700; maintCleanRing.material.opacity = 0.2 + 0.12 * Math.sin(now / 240); }   /* v3.22 — 집중 정비 광택 */
      if (BOSSRULE && bossRing) { bossRing.rotation.z = now / 2800; bossRing.material.opacity = 0.36 + 0.2 * Math.sin(now / 260); }
      if (shrineT > 0) {
        shrineT -= raw;
        if (shrineRing) {
          var skt = Math.max(0, shrineT / 1.4);
          var sks = 1 + (1 - skt) * 2.6;
          shrineRing.scale.set(sks, sks, sks);
          shrineRing.material.opacity = 0.5 * skt;
          if (shrineT <= 0) shrineRing.visible = false;
        }
      }
      if (chalT > 0) {
        chalT -= raw;
        if (chalRing) {
          var ck = Math.max(0, chalT / 1.6);
          var cs = 1 + (1 - ck) * 3.2;
          chalRing.scale.set(cs, cs, cs);
          chalRing.material.opacity = 0.55 * ck;
          if (chalT <= 0) chalRing.visible = false;
        }
      }
      updateParticles(raw);
      if (L.scrollBelts) L.scrollBelts(STATE.paused ? 0 : dt);
      updateNpcs(Math.min(0.05, raw), STATE.clock);
      updateAgvs(Math.min(0.05, raw), STATE.clock);
      updateTruck(Math.min(0.2, raw));
      if (WALK.on) stepWalk(Math.min(0.05, raw));

      /* 로봇 STEP 이동 */
      robots.forEach(function (rb) {
        if (rb.move) {
          rb.move.t += raw / rb.move.dur;
          var k = Math.min(1, rb.move.t);
          var e = k * k * (3 - 2 * k);
          var pose = [];
          for (var i = 0; i < 6; i++) pose[i] = rb.move.from[i] + (rb.move.to[i] - rb.move.from[i]) * e;
          rb.rig.setPose(pose);
          if (k >= 1) rb.move = null;
        }
      });
      if (window.SFP && window.SFP.tick) window.SFP.tick(raw);
      renderer.render(scene, camera);
      STATE.frames++;
    }

    /* ═════════════════════════ 공개 API ═════════════════════════ */
    /* ── v3.3 티칭 경로 사전 검증 ──
       저장한 프로그램을 시간축으로 샘플링해 같은 셀/간섭구역 로봇과
       실제 팔(링크) 최소거리를 계산한다. AUTO로 돌리기 전에 충돌을 예측한다. */
    function progTimeline(rb) {
      var pr = rb.program, segs = [], total = 0;
      for (var i = 0; i < pr.length; i++) {
        var a = pr[i].j, b = pr[(i + 1) % pr.length].j;
        var dur = Math.max(0.3, moveDuration(a, b, rb));
        var dw = dwellFor(pr[(i + 1) % pr.length].tag);
        segs.push({ from: a, to: b, dur: dur, dwell: dw, t0: total });
        total += dur + dw;
      }
      return { segs: segs, total: Math.max(0.4, total) };
    }
    function poseAtTime(tl, t) {
      t = ((t % tl.total) + tl.total) % tl.total;
      for (var i = 0; i < tl.segs.length; i++) {
        var s = tl.segs[i];
        if (t <= s.t0 + s.dur + s.dwell) {
          var k = Math.max(0, Math.min(1, (t - s.t0) / s.dur));
          var e = k * k * (3 - 2 * k);
          var pose = [];
          for (var j = 0; j < 6; j++) pose[j] = s.from[j] + (s.to[j] - s.from[j]) * e;
          return pose;
        }
      }
      return tl.segs[tl.segs.length - 1].to;
    }
    function validateProgram(id) {
      var rb = ROBOT_BY_ID[id];
      if (!rb) return { ok: false, reason: 'no-robot' };
      if (!rb.program || rb.program.length < 2) return { ok: false, reason: 'no-program' };
      var others = robots.filter(function (r) {
        return r !== rb && r.program && r.program.length >= 2 &&
          (r.cellKey === rb.cellKey || (r.zone && rb.zone && r.zone === rb.zone));
      });
      if (!others.length) return { ok: true, risk: 'safe', min: 9.99, at: 0, pair: null, checked: 0 };
      var mine = progTimeline(rb);
      var backA = rb.rig.pose.slice();
      var best = 9.99, at = 0, pair = null, checked = 0;
      var step = STATE.paused ? 0.07 : 0.06;
      var pa = [], pb = [];
      others.forEach(function (o) {
        var ot = progTimeline(o);
        var backB = o.rig.pose.slice();
        var span = Math.max(mine.total, ot.total);
        for (var t = 0; t <= span; t += step) {
          rb.rig.setPose(poseAtTime(mine, t));
          o.rig.setPose(poseAtTime(ot, t));
          pa = rb.rig.pointsWorld(pa); pb = o.rig.pointsWorld(pb);
          checked++;
          for (var i = 0; i < pa.length - 1; i++) {
            for (var j = 0; j < pb.length - 1; j++) {
              var d = segDist(pa[i], pa[i + 1], pb[j], pb[j + 1]);
              if (d < best) { best = d; at = t; pair = [rb.id, o.id]; }
            }
          }
        }
        o.rig.setPose(backB);
      });
      rb.rig.setPose(backA);
      return {
        ok: true, risk: best < 0.22 ? 'crash' : best < 0.55 ? 'warn' : 'safe',
        min: Math.round(best * 1000) / 1000, at: Math.round(at * 10) / 10,
        pair: pair, checked: checked
      };
    }

    /* ── v3.3 스테이션 병목 계측 ── */
    function stationStats() {
      var out = [];
      ['P', 'A', 'B'].forEach(function (id) {
        if (!lanes[id].built) return;
        lanes[id].stations.forEach(function (c) {
          if (!c.active) return;
          out.push({
            key: c.key, id: c.id, name: c.name, tag: c.tag, lane: id,
            served: c.served || 0, wait: Math.round((c.waitT || 0) * 10) / 10,
            robots: c.robotIds.length, blocked: !!c.blocked
          });
        });
      });
      var el = Math.max(1, STATE.clock);
      out.forEach(function (s) { s.waitPct = Math.min(100, Math.round((s.wait / el) * 100)); });
      out.sort(function (a, b) { return b.wait - a.wait; });
      return out;
    }

    /* ── v3.3 라인 프리셋 시점 ── */
    function focusLane(id) {
      var l = lanes[id];
      if (!l || !l.built) return false;
      var st = activeStations(id);
      if (!st.length) return false;
      var xs = st.map(function (c) { return c.x; });
      var cx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2;
      var portrait = cam.aspect < 0.82;
      /* 세로 화면은 라인 전체를 담으면 원경이 되므로 2~3셀 폭만 본다 */
      var span = portrait ? Math.min(13, Math.max(9, Math.max.apply(null, xs) - Math.min.apply(null, xs))) :
        Math.max(7, Math.max.apply(null, xs) - Math.min.apply(null, xs) + 4.8);
      var tanV = Math.tan(cam.fov * Math.PI / 360), tanH = tanV * cam.aspect;
      var needH = (span / 2) / Math.max(0.08, tanH);
      var needV = (portrait ? 3.2 : 4.6) / Math.max(0.06, tanV);
      camTarget.tx = clamp(cx, CAM_LIM.x0, CAM_LIM.x1);
      camTarget.tz = clamp(l.def.z, CAM_LIM.z0, CAM_LIM.z1);
      camTarget.dist = clamp(Math.max(needH, needV) * (portrait ? 1.05 : 1.04), portrait ? 13 : 15, 52);
      camHold = true;
      elHold = null;
      followT = 0;
      return true;
    }

    /* 전체 보기 — 지금까지 세운 라인을 한 화면에 최대한 담는다 */
    function viewAll() {
      var xs = [], zs = [], built = false;
      ['P', 'A', 'B'].forEach(function (id) {
        if (!lanes[id].built) return;
        activeStations(id).forEach(function (c) { xs.push(c.x); zs.push(c.z); built = true; });
      });
      if (!built) return false;
      var minX = Math.min.apply(null, xs) - 3.5, maxX = Math.max.apply(null, xs) + 4.2;
      var minZ = Math.min.apply(null, zs) - 3.4, maxZ = Math.max.apply(null, zs) + 3.6;
      var tanV = Math.tan(cam.fov * Math.PI / 360), tanH = tanV * cam.aspect;
      var need = Math.max((maxX - minX) / 2 / Math.max(0.08, tanH), (maxZ - minZ) / 2 / Math.max(0.06, tanV) * 1.25) + 3;
      camTarget.tx = clamp((minX + maxX) / 2, CAM_LIM.x0, CAM_LIM.x1);
      camTarget.tz = clamp((minZ + maxZ) / 2, CAM_LIM.z0, CAM_LIM.z1);
      camTarget.dist = clamp(need, 16, 58);
      camHold = true;
      elHold = 0.98;
      followT = 0;
      return true;
    }

    function theoryCycle(lane) {
      var def = lane.def;
      var maxDwell = 0, sumDwell = 0;
      var tm = laneTakt(lane.id), mm = STATE.cfg.mastery || {};
      activeStations(lane.id).forEach(function (c) {
        var dw = c.dwell * (1 - 0.015 * Math.min(5, mm[c.id] || 0));
        maxDwell = Math.max(maxDwell, dw);
        sumDwell += dw;
      });
      var span = def.x1 - def.x0;
      return Math.max(0.5, Math.max(def.gap / def.speed,
        (span / def.speed + sumDwell) / Math.max(1, def.max), maxDwell * 1.18) * tm);
    }
    function laneCycle(lane) {
      var def = lane.def;
      var maxDwell = 0;
      var tmC = laneTakt(lane.id), mmC = STATE.cfg.mastery || {};
      activeStations(lane.id).forEach(function (c) { maxDwell = Math.max(maxDwell, c.dwell * (1 - 0.015 * Math.min(5, mmC[c.id] || 0))); });
      var span = def.x1 - def.x0, sumDwell = 0;
      activeStations(lane.id).forEach(function (c) { sumDwell += c.dwell * (1 - 0.015 * Math.min(5, mmC[c.id] || 0)); });
      var theory = Math.max(def.gap / def.speed,
        (span / def.speed + sumDwell) / Math.max(1, def.max), maxDwell * 1.18) * tmC;
      if (lane.ema > 0.4) theory = Math.max(theory * 0.8, lane.ema);
      /* 라인이 막혀 생산이 끊기면 체감 택트가 늘어난다 (HUD 수익률 과장 방지) */
      if (STATE.started && lane.lastExit && STATE.clock - lane.lastExit > 14) {
        theory = Math.max(theory, Math.min(90, STATE.clock - lane.lastExit));
      }
      return theory;
    }
    var api = {
      available: true,
      start: function () { STATE.started = true; STATE.paused = false; },
      setPaused: function (p) { STATE.paused = !!p; },
      setSpeed: function (s) { STATE.speed = (s === 2 || s === 3) ? s : 1; },
      setQuality: setQuality,
      quality: function () { return QUALITY; },
      validate: validateProgram,
      stationStats: stationStats,
      focusLane: focusLane,
      viewAll: viewAll,
      setConfig: setConfig,
      setAlarm: setAlarm,
      setAlarmCode: function (c) { STATE.alarmCode = c || ''; },
      /* v3.17 — 3D 황금기 조명 · 분기 S 축하 */
      setGolden: setGolden,
      golden: function () { return GOLDEN; },
      celebrate: celebrate,
      goldBurst: goldBurst,
      goldFx: function () { return { golden: GOLDEN, bursts: goldBursts, ring: !!(goldRing && goldRing.visible), ring2: !!(goldRing2 && goldRing2.visible) }; },
      /* v3.19 — 혼돈 등급 조명 · 보스 교대 표식 · 제비뽑기 연출 · 설정 진단 */
      setChaos: setChaos, setBoss: setBoss, shrineBurst: shrineBurst, setStreak: setStreak, setMaint: setMaint,
      chaosFx: function () { return { grade: CHAOSGRADE, ring: !!(chaosRing && chaosRing.visible), gate: !!(chaosGate && chaosGate.visible), gateMarks: gateMarks, gateScale: CHAOSGRADE ? (GATE_SCALE[CHAOSGRADE] || 1) : 0, gateSparks: gateSparksN, hex: CHAOSGRADE ? CHAOSCOL[CHAOSGRADE].ring.toString(16) : null, keyHex: key.color.getHexString() }; },
      streakFx: function () { return { n: STREAK, rank: STREAK >= 7 ? 'SSS' : (STREAK >= 5 ? 'SS' : (STREAK >= 4 ? 'S' : (STREAK >= 3 ? 'A' : (STREAK >= 2 ? 'B' : (STREAK >= 1 ? 'C' : ''))))), halo: !!(streakRing && streakRing.visible), sss: !!(sssRing && sssRing.visible) }; },
      maintFx: function () { return { tier: MAINTTIER, dust: !!(maintDust && maintDust.visible), clean: !!(maintCleanRing && maintCleanRing.visible) }; },
      bossFx: function () { return { on: !!BOSSRULE, rule: BOSSRULE, ring: !!(bossRing && bossRing.visible), marks: bossMarks }; },
      shrineFx: function () { return { spins: shrineSpins, ring: !!(shrineRing && shrineRing.visible) }; },
      cfg: function () { return { taktMul: STATE.cfg.taktMul, pressMul: STATE.cfg.pressMul }; },
      clearAlarm: clearAlarm,
      setWarn: setWarn,
      setDieChange: function (on) { STATE.cfg.dieStop = !!on; },
      dispatchTruck: dispatchTruck,
      truck: function () { return { state: TRUCK.state, x: Math.round(TRUCK.x * 10) / 10, visible: TRUCK.g ? TRUCK.g.visible : false }; },
      resetCycle: function (id) { var l = lanes[id || 'P']; if (l) l.ema = 0; },
      resumeCycle: function (id) { var l = lanes[id || 'P']; if (l) l.lastExit = STATE.clock; },
      laneStatus: function () {
        return ['P', 'A', 'B'].map(function (id) {
          var l = lanes[id];
          if (!l.built) return { id: id, built: false };
          return {
            id: id, built: true, stopped: laneStopped(id), cycle: laneCycle(l),
            cars: l.cars.length, alarmed: STATE.alarm && STATE.alarm.indexOf(id + ':') === 0,
            dieStop: id === 'P' && !!STATE.cfg.dieStop,
            pressStop: id === 'P' && !!STATE.cfg.pressStop,
            pressMul: id === 'P' ? (STATE.cfg.pressMul || 1) : 1
          };
        });
      },
      mapState: function () {
        var cells = [], cars = [];
        ['P', 'A', 'B'].forEach(function (id) {
          var l = lanes[id];
          if (!l.built) return;
          activeStations(id).forEach(function (c) {
            cells.push({ x: c.x, z: c.z, lane: id, id: c.id, alarmed: !!c.alarmed, warn: !!c.warn });
          });
          l.cars.forEach(function (c) { cars.push({ x: c.x, z: l.def.z, biw: l.def.kind === 'biw' }); });
        });
        var al = STATE.alarm ? cellByKey(STATE.alarm) : null;
        var rbts = robots.filter(function (r) { return r.mode === 'AUTO' && r.auto.running; })
          .map(function (r) { return { x: r.x, z: r.z, id: r.id }; });
        return { cells: cells, cars: cars, robots: rbts, lines: ['P', 'A', 'B'].map(function (id) {
          return { id: id, built: !!lanes[id].built, z: LANE[id].z, x0: LANE[id].x0, x1: LANE[id].x1 };
        }), view: { x: cam.tx, z: cam.tz, dist: cam.dist }, alarm: al ? { x: al.x, z: al.z } : null };
      },
      setCam: function (o) {
        o = o || {};
        if (o.tx != null) { camTarget.tx = o.tx; cam.tx = o.tx; }
        if (o.tz != null) { camTarget.tz = o.tz; cam.tz = o.tz; }
        if (o.dist != null) { camTarget.dist = o.dist; cam.dist = o.dist; }
        if (o.az != null) cam.az = o.az;
        if (o.el != null) cam.el = o.el;
        if (o.ty != null) cam.ty = o.ty;
        followT = performance.now() + 600000;
        applyCam();
      },
      lookAt: function (x, z) {
        camTarget.tx = clamp(x, -25, 19); camTarget.tz = clamp(z, -10, 15);
        followT = performance.now() + 6000;
      },
      cells: laneCells,
      cellInfo: function (key) {
        var c = cellByKey(key);
        return c ? { key: c.key, id: c.id, name: c.name, x: c.x, z: c.z, active: c.active, alarmed: c.alarmed } : null;
      },
      cycleSeconds: function () { return laneCycle(STATE.cfg.biw ? lanes.A : lanes.P); },
      partCycle: function () { return laneCycle(lanes.P); },
      bodyCycle: function () { return laneCycle(lanes.A); },
      /* v3.4 — OEE 성능(Performance) 계산용 이론 택트 (EMA·정지 영향 없는 순수 이론값) */
      theoryCycle: function (id) {
        var l = lanes[id || 'P'];
        return l && l.built ? theoryCycle(l) : (id === 'A' ? 8.0 : 5.4);
      },
      /* v3.4 — 카메라 회전 (버튼·키보드 Q/E·두 손가락 비틀기) */
      rotateCam: function (d) {
        cam.az += (+d || 0);
        HOME.az = cam.az;
        elHold = null;
        camHold = false;
        followT = performance.now() + 8000;
        applyCam();
        return cam.az;
      },
      /* v3.4 — 로봇·간섭 이력 영속화 */
      loadHist: function (h) {
        if (!h || typeof h !== 'object') return;
        ['collisions', 'waits', 'cycles', 'teaches'].forEach(function (k) {
          var v = +h[k];
          if (isFinite(v) && v >= 0) HIST[k] = Math.round(v);
        });
        if (typeof h.lastCollision === 'number') HIST.lastCollision = h.lastCollision;
        if (typeof h.lastTeach === 'number') HIST.lastTeach = h.lastTeach;
      },
      lineB: function () { return !!STATE.cfg.lineB; },
      focusCell: function (k) {
        var c = cellByKey(k); if (!c) return false;
        camTarget.tx = c.x; camTarget.tz = c.z; camTarget.dist = Math.min(camTarget.dist, 18);
        camHold = false; elHold = null;
        followT = performance.now() + 7000;
        return true;
      },
      resetView: function () { resetView(); },
      home: function () { povId = null; resetView(); return true; },
      setInfoView: function (on) {
        infoOn = !!on;
        ensureOverlays();
        buildZoneBoxes();
        updateLabels();
        refreshPaths();
        return infoOn;
      },
      infoView: function () { return infoOn; },
      setPov: function (id) {
        povId = (id && ROBOT_BY_ID[id]) ? id : null;
        return povId;
      },
      /* 펜던트가 화면 아래를 차지할 때 피사체를 위로 올려 보여준다 (0~0.5) */
      setFrameBias: function (v) {
        frameBias = clamp(+v || 0, 0, 0.5);
        applyCam();
        return frameBias;
      },
      pov: function () { return povId; },
      history: function () {
        return {
          collisions: HIST.collisions, waits: HIST.waits, cycles: HIST.cycles, teaches: HIST.teaches,
          lastCollision: HIST.lastCollision, lastTeach: HIST.lastTeach,
          auto: robots.filter(function (r) { return r.mode === 'AUTO' && r.auto.running; }).length,
          taught: robots.filter(function (r) { return r.program.length >= 2; }).length,
          points: robots.reduce(function (n, r) { return n + r.program.length; }, 0),
          robots: robots.length, info: infoOn, pov: povId
        };
      },
      zoomIn: function () { camTarget.dist = clamp(camTarget.dist * 0.82, 12, 75); followT = performance.now() + 5000; },
      zoomOut: function () { camTarget.dist = clamp(camTarget.dist * 1.2, 12, 75); followT = performance.now() + 5000; },
      setWalk: setWalk,
      walkState: function () {
        return { on: WALK.on, x: WALK.x, z: WALK.z, yaw: WALK.yaw, speed: Math.hypot(WALK.jsx, WALK.jsy), keys: WALK.keys, joy: WALK.joy, near: WALK.near };
      },
      joy: function (x, y) { WALK.joy.x = x; WALK.joy.y = y; },
      resize: function () { resize(); },
      stats: function () { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, robots: robots.length, clock: STATE.clock }; },
      simStep: function (sec) {
        var left = Math.min(1200, +sec || 0);
        while (left > 0) {
          var d = Math.min(0.05, left); left -= d;
          STATE.clock += d;
          if (!STATE.started || STATE.paused) break;
          ['P', 'A', 'B'].forEach(function (id) { updateLane(lanes[id], d); });
          robots.forEach(function (rb) { updateRobot(rb, d); });
          checkCollision();
          if (STATE.collision) break;
        }
        return STATE.clock;
      },
      /** 펜던트 */
      robots: listRobots,
      robot: robotInfo,
      openRobot: openRobot,
      selectRobot: function (id) { if (ROBOT_BY_ID[id]) { selected = id; focusRobot(ROBOT_BY_ID[id]); } },
      jogJoint: jogJoint, jogWorld: jogWorld, recordPoint: recordPoint, deletePoint: deletePoint,
      retagPoint: retagPoint, retrainPoint: retrainPoint, stepTo: stepTo, movePoint: movePoint,
      saveBlueprint: saveBlueprint, loadBlueprint: loadBlueprint, blueprintInfo: blueprintInfo,
      setMode: setMode, setServo: setServo, setAutoRun: setAutoRun, setInterlock: setInterlock,
      loadPreset: loadPreset, resetAlarm: resetAlarm, fixInterlock: fixInterlock, collision: function () { return STATE.collision; },
      setOverride: function (id, v) { var r = ROBOT_BY_ID[id]; if (r) r.override = v; },
      destroy: function () { running = false; cancelAnimationFrame(raf); renderer.dispose(); },
      _debug: { groups: laneGroups, world: world, dbg: DBG, camera: cam, camTarget: camTarget, hold: function () { return { camHold: camHold, elHold: elHold, followT: followT }; }, cam3: camera, state: STATE, robots: ROBOT_BY_ID, ik: ikSolve, preset: presetProgram, lane: LANES(), scene: scene, renderer: renderer, lights: { key: key, hemi: hemi, rim: rim, fill: fill, cells: CELL_LIGHTS }, floor: floor }
    };
    function LANES() { return lanes; }

    resize();
    buildLane('P');
    buildLane('A');
    buildLane('B');
    refreshPick();
    resetView();
    if (window.SFP) { try { window.SFP.init(api); } catch (e) { } }
    cam.tx = camTarget.tx; cam.tz = camTarget.tz; cam.dist = camTarget.dist;
    applyCam();
    requestAnimationFrame(frame);
    return api;
  }

  return { available: true, create: create, version: '3.22' };
})();
