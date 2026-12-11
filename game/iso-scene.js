/* =============================================================================
   스마트 팩토리 타이쿤 v2 — 2.5D 쿼터뷰 공장 씬 (Kroong Studio)
   -----------------------------------------------------------------------------
   · 고정 아이소 시점 + 드래그 팬 / 휠·핀치 줌
   · 정적 레이어(바닥·벽·설비)는 한 번만 그려 비트맵 캐시 → 디테일 대비 초경량
   · 동적 레이어(6축 로봇·차체·엔지니어·스파크)는 매 프레임 벡터로 선명하게
   · 타이쿤 루프: 차체가 스테이션마다 정지 → 로봇 작업 → 조립 단계가 실제로 진행
   ============================================================================= */
(function () {
  'use strict';
  var I = window.ISO, A = window.ART, C = I.C;
  var U = I.U, V = I.V, clamp = I.clamp, lerp = I.lerp;

  var LANE_Z = { A: -4.6, B: 5.4 };
  var LINE_X0 = -17.4, LINE_X1 = 12.6;
  var EXIT_X = 13.1;
  var START_X = -18.6;

  var STATIONS = [
    { id: 'pick', x: -14.8, dwell: 2.9, tag: 'A-01' },
    { id: 'jig', x: -10.8, dwell: 2.9, tag: 'A-02' },
    { id: 'spot', x: -6.8, dwell: 3.4, tag: 'A-03' },
    { id: 'sealer', x: -2.8, dwell: 2.7, tag: 'A-04', key: 'sealer' },
    { id: 'stud', x: 1.2, dwell: 2.5, tag: 'A-05', key: 'stud' },
    { id: 'inspect', x: 5.0, dwell: 1.9, tag: 'A-06', key: 'inspect' },
    { id: 'hang', x: 8.8, dwell: 2.4, tag: 'A-07', key: 'hanger' }
  ];

  var CELL_NAME = {
    pick: '판넬 픽업 셀', jig: '지그 안착 셀', spot: '스폿 용접 셀', sealer: '실러 도포 셀',
    stud: '스터드 용접 셀', inspect: '비전 검사 셀', hang: '행거 이송 셀', plc: '메인 PLC'
  };

  function create(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext('2d', { alpha: true });
    var cam = new I.Camera();
    var STATE = {
      started: false, paused: false, speed: 1, alarm: null, alarmCode: '',
      cfg: { stud: false, sealer: false, hanger: false, inspect: false, lineB: false, taktMul: 1 },
      produced: 0, calls: 0, clock: 0, followT: 0, skipLayer: false, skipDyn: false
    };
    var ENV = [], LANE_ST = [];
    var layer = null, layerCtx = null;
    var LU0 = -44, LU1 = 34, LV0 = -32, LV1 = 19;
    var layerSC = 44;

    var lanes = {
      A: { id: 'A', z: LANE_Z.A, built: false, cars: [], stations: [] },
      B: { id: 'B', z: LANE_Z.B, built: false, cars: [], stations: [] }
    };
    var WALK = { on: false, x: -12, z: 1.2, yaw: Math.PI / 4, speed: 0, phase: 0, keys: {}, joy: { x: 0, y: 0 }, near: '' };
    var engineer = { x: -12, z: 1.2, yaw: Math.PI / 4, phase: 0, moving: false };
    var fx = new I.FX();
    var bgCanvas = null, vigCanvas = null;
    var robots = [];
    var DYN = [];

    /* ───────────────────────────── 크기 ───────────────────────────── */
    function resize() {
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var w = canvas.clientWidth || window.innerWidth;
      var h = canvas.clientHeight || window.innerHeight;
      cam.setView(w, h, dpr);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      buildBackdrops();
    }

    /* 배경 · 비네트는 화면 크기가 바뀔 때만 한 번 그린다 */
    function buildBackdrops() {
      var w = Math.max(1, Math.round(cam.w)), h = Math.max(1, Math.round(cam.h));
      bgCanvas = document.createElement('canvas');
      bgCanvas.width = w; bgCanvas.height = h;
      var g = bgCanvas.getContext('2d');
      var bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0a111a'); bg.addColorStop(0.5, '#0b1118'); bg.addColorStop(1, '#05080c');
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      vigCanvas = document.createElement('canvas');
      vigCanvas.width = w; vigCanvas.height = h;
      var v = vigCanvas.getContext('2d');
      var vg = v.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.30,
        w * 0.5, h * 0.5, Math.max(w, h) * 0.80);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(2,4,8,.42)');
      v.fillStyle = vg; v.fillRect(0, 0, w, h);
    }

    /* ───────────────────────────── 환경(정적) ───────────────────────────── */
    function buildEnv() {
      ENV = [];
      /* 바닥 */
      var g = new I.DL();
      A.ground(g, { x0: -28, x1: 19, z0: -11.6, z1: 15.0, drainZ: -8.0, aisleZ: 0.4 });
      ENV.push({ d: -99999, dl: g });

      /* 벽 */
      var w = new I.DL();
      A.wallX(w, -23, 15, -11.6, 8.4, {
        signX: -6.4, signText: 'BIW LINE A', signSub: 'BODY-IN-WHITE · KROONG MFG.'
      });
      A.wallZ(w, -11.6, 15.0, -23, 8.4, { door: 6.0, sign: '자재 입고', signZ: 6.0 });
      ENV.push({ d: -99990, dl: w });

      /* 천장 트러스 */
      var t = new I.DL();
      A.truss(t, -23, 15, -11.6, -8.2, 7.3);
      ENV.push({ d: -99980, dl: t });

      /* 조명 */
      var lx = [-16, -10, -4, 2, 8, 12];
      for (var i = 0; i < lx.length; i++) {
        var l = new I.DL();
        A.lamp(l, lx[i], -4.6, 6.35, true);
        ENV.push({ d: -90000, dl: l });
      }

      /* 바닥 앞쪽 난간 — 화면 밖으로 새지 않게 */
      var rail = new I.DL();
      A.fence(rail, -27.6, 14.8, 18.6, 14.8, { h: 1.05 });
      A.fence(rail, 18.4, 14.8, 18.4, -8.0, { h: 1.05 });
      ENV.push({ d: 40000, dl: rail });

      /* 벽면 디테일 */
      var wd = new I.DL();
      A.wallPanel(wd, -21.0, -11.5, 3.2);
      A.wallPanel(wd, -1.2, -11.5, 3.4);
      A.wallPanel(wd, 9.6, -11.5, 3.1);
      A.pipeRun(wd, -22.8, 14.6, -11.46, 4.05, 0.13);
      A.fireBox(wd, -13.4, -11.4);
      A.fireBox(wd, 3.2, -11.4);
      A.signBoard(wd, 2.0, 5.2, -11.42, 'SAFETY FIRST', '안전이 생산이다', 3.0, 0.9);
      A.signBoard(wd, -18.6, 5.4, -11.42, 'KROONG STUDIO', 'SMART FACTORY v2.0', 3.2, 0.9);
      ENV.push({ d: -99970, dl: wd });

      /* 메인 PLC */
      var plc = new I.DL();
      A.cabinets(plc, -21.6, -9.4, 3);
      A.stackLight(plc, -20.3, 2.1, -9.4, 'work');
      ENV.push({ d: -9.4 * 3 + -20.6, dl: plc });

      var signStart = new I.DL();
      A.signBoard(signStart, -18.4, 3.2, -10.4, 'LINE START', '판넬 투입', 3.0, 1.0);
      ENV.push({ d: -10.4 * 3 + -18.4, dl: signStart });

      /* 자재 창고 (뒤쪽) */
      var p = new I.DL();
      A.panelStack(p, -15.6, -9.4, 9);
      A.panelStack(p, -11.4, -9.5, 13);
      A.pallet(p, -19.4, -9.5, 0.7, 'sheet');
      A.pallet(p, -20.8, -10.0, 0.6, 'box');
      A.pallet(p, 6.6, -9.5, 0.8, 'box');
      A.bin(p, 0.6, -9.4, 1.0, 0.7, 0.8, '#2f6bb5');
      A.bin(p, 1.8, -9.4, 1.0, 0.7, 0.8, '#2f6bb5');
      A.drum(p, 11.4, -9.4, '#2f6bb5');
      A.drum(p, 12.2, -9.8, '#8d3a2a');
      A.rack(p, 9.9, -9.8, 2.6, 2.8, 2);
      A.rack(p, 4.2, -9.9, 2.6, 2.6, 2);
      ENV.push({ d: -9.4 * 3 + -15.6, dl: p });

      /* 2층 메자닌 */
      var mz = new I.DL();
      A.mezzanine(mz, -23, -7.6, -11.6, -9.2, 4.35);
      ENV.push({ d: -9.2 * 3 + -16, dl: mz });

      /* 앞쪽 스테이징 · 통로 소품 */
      var f = new I.DL();
      A.toolCart(f, -17.9, 2.6);
      A.cableReel(f, -3.2, 8.6);
      A.cableReel(f, -1.2, 8.9, 0.5);
      A.rack(f, 7.4, 8.7, 2.4, 2.4, 2);
      A.pallet(f, 3.4, 8.9, 0.6, 'box');
      A.bin(f, 1.0, 9.0, 1.0, 0.7, 0.8, '#276b52');
      A.drum(f, -8.4, 8.7, '#2f6bb5');
      A.drum(f, -7.6, 9.0, '#8d3a2a');
      A.cone(f, -12.4, 2.0); A.cone(f, -11.8, 2.4);
      A.signPost(f, -18.6, 3.4, '보행자 통로', 'SAFE WALK');
      A.ladder(f, -21.0, 3.2);
      A.forklift(f, 11.6, 7.6, 0.2);
      A.floorText(f, 'KROONG STUDIO', -13.5, 4.2, 5.0, '#d8b04a', 0.30);
      [-16.5, -9.4, -2.3, 4.8, 11.9].forEach(function (cx2) {
        A.crosswalk(f, cx2, 1.0, 4.8, 2.0);
      });
      A.hoseReel(f, -14.0, 2.4);
      A.hoseReel(f, -1.0, 2.7);
      A.hoseReel(f, 9.2, 2.5);
      A.palletJack(f, -12.0, 3.2, 0.5);
      A.palletJack(f, -3.6, 3.4, 0.2);
      A.palletJack(f, 6.2, 3.0, 0.7);
      A.signPost(f, -6.2, 4.2, '보행 통로', 'KEEP CLEAR');
      A.floorText(f, 'BIW LINE A', -7.0, 3.6, 4.2, '#cfd6de', 0.22);
      ENV.push({ d: 8.6 * 3 + -2, dl: f });
    }

    /* 정적 레이어 렌더 */
    function buildLayer() {
      if (!layer) {
        layer = document.createElement('canvas');
        layerCtx = layer.getContext('2d');
      }
      var wpx = Math.round((LU1 - LU0) * layerSC);
      var hpx = Math.round((LV1 - LV0) * layerSC);
      if (wpx > 3400) { var k = 3400 / wpx; wpx = 3400; hpx = Math.round(hpx * k); }
      if (layer.width !== wpx || layer.height !== hpx) { layer.width = wpx; layer.height = hpx; }
      var sx = layer.width / (LU1 - LU0), sy = layer.height / (LV1 - LV0);
      layerCtx.setTransform(1, 0, 0, 1, 0, 0);
      layerCtx.clearRect(0, 0, layer.width, layer.height);
      layerCtx.setTransform(sx, 0, 0, sy, -LU0 * sx, -LV0 * sy);
      layerCtx.imageSmoothingEnabled = true;
      var list = ENV.concat(LANE_ST).sort(function (a, b) { return a.d - b.d; });
      for (var i = 0; i < list.length; i++) {
        try { list[i].dl.draw(layerCtx); } catch (e) { }
      }
      layer.x0 = LU0; layer.y0 = LV0;
      layer.sx = sx; layer.sy = sy;
    }

    /* ───────────────────────────── 레인 ───────────────────────────── */
    function rebuildLanes() {
      LANE_ST = [];
      robots = [];
      if (!STATE.cfg.lineB) buildStaging();
      ['A', 'B'].forEach(function (lid) {
        var lane = lanes[lid];
        if (lid === 'B' && !STATE.cfg.lineB) { lane.built = false; lane.cars = []; lane.stations = []; return; }
        buildLaneStatics(lane);
        if (!lane.cars.length) spawnCars(lane);
        lane.built = true;
      });
    }

    /* B라인 자리 — 아직 증설 전이면 자재 스테이징 구역으로 채운다 */
    function buildStaging() {
      var d = new I.DL();
      var xs = [-16.4, -12.6, -8.8, -5.0, -1.2, 2.6, 6.4, 10.2];
      for (var i = 0; i < xs.length; i++) {
        var x = xs[i];
        if (i % 2 === 0) A.rack(d, x, 4.9, 2.4, 2.6 + (i % 3) * 0.2, 2);
        else A.panelStack(d, x, 5.0, 7 + (i % 4) * 2);
        A.pallet(d, x + 1.2, 7.9, 0.6, i % 2 ? 'sheet' : 'box');
        A.bin(d, x - 0.9, 8.1, 0.9, 0.62, 0.7, i % 3 ? '#2f6bb5' : '#276b52');
      }
      A.drum(d, 4.2, 8.6, '#2f6bb5');
      A.drum(d, 4.9, 9.0, '#8d3a2a');
      A.cableReel(d, 8.2, 8.8);
      A.cableReel(d, 9.6, 9.2, 0.5);
      A.toolCart(d, 12.8, 7.0);
      A.cone(d, -18.4, 5.2);
      A.cone(d, -17.8, 5.8);
      A.signPost(d, -19.0, 7.0, '자재 대기', 'STAGING');
      A.floorText(d, 'KROONG STUDIO', -12.0, 3.5, 7.0, '#d8b04a', 0.15);
      A.floorText(d, 'BIW LINE A', 1.0, 4.4, 4.6, '#cfd6de', 0.14);
      LANE_ST.push({ d: 4.9 * 3 + -12, dl: d });
    }

    function buildLaneStatics(lane) {
      lane.stations = [];
      var x;
      /* 컨베이어 */
      for (x = LINE_X0; x < LINE_X1 - 0.01; x += 3.0) {
        var dl = new I.DL();
        A.conveyor(dl, x, Math.min(LINE_X1, x + 3.05), lane.z, { sensor: (x > -4 && x < -1 ? x + 2.1 : null) });
        LANE_ST.push({ d: lane.z * 3 + x + 1.5, dl: dl });
      }
      /* 바닥 마킹 */
      var mk = new I.DL();
      A.laneMarks(mk, { z: lane.z, x0: LINE_X0, x1: LINE_X1 });
      LANE_ST.push({ d: -99960, dl: mk });

      /* 스테이션 */
      STATIONS.forEach(function (st) {
        var cell = {
          key: lane.id + ':' + st.id, id: st.id, name: CELL_NAME[st.id],
          x: st.x, z: lane.z, lane: lane.id, dwell: st.dwell,
          active: st.key ? !!STATE.cfg[st.key] : true,
          alarmed: false, robots: [], dl: new I.DL()
        };
        buildStation(cell, lane, st);
        lane.stations.push(cell);
      });

      /* 라인 뒤 펜스 (스테이션마다) */
      STATIONS.forEach(function (st) {
        var f = new I.DL();
        A.fence(f, st.x - 1.95, lane.z - 2.95, st.x + 1.95, lane.z - 2.95, {});
        LANE_ST.push({ d: (lane.z - 2.95) * 3 + st.x, dl: f });
      });
      /* 출구 표지 */
      var ex = new I.DL();
      A.signBoard(ex, EXIT_X - 0.4, 3.3, lane.z - 2.2, 'FINISH', '검사 완료', 2.4, 0.8);
      LANE_ST.push({ d: (lane.z - 2.2) * 3 + EXIT_X, dl: ex });
    }

    function spawnCars(lane) {
      lane.cars = [];
      var front = -5.4;
      for (var i = 0; i < 4; i++) {
        var cx = front - i * 6.0;
        var stg = 0;
        for (var k = 0; k < STATIONS.length; k++) {
          var stt = STATIONS[k];
          if (stt.key && !STATE.cfg[stt.key]) continue;
          if (stt.x + 0.55 < cx) stg = Math.max(stg, stageFor(stt.id));
        }
        lane.cars.push({
          x: cx, stage: stg, atStation: null, dwell: 0, done: false, moving: false, id: lane.id + i
        });
      }
    }

    /* ───────────────────────────── 스테이션 ───────────────────────────── */
    function buildStation(cell, lane, st) {
      var dl = cell.dl, x = st.x, z = lane.z;
      var nearZ = z + 2.1;

      /* 위험 구역 마킹 */
      var zone = new I.DL();
      A.cellZone(zone, x, z, 4.8, 4.4, cell.active ? (lane.id + '-' + st.tag) : '');
      LANE_ST.push({ d: -99950, dl: zone });

      if (!cell.active) {
        /* 잠긴 셀 — 빈 부지 + 공사 표지 */
        var empty = new I.DL();
        A.cone(empty, x - 1.7, z + 2.4);
        A.cone(empty, x + 1.7, z + 2.4);
        A.signPost(empty, x + 2.1, z + 2.6, '증설 슬롯', 'UPGRADE');
        LANE_ST.push({ d: z * 3 + x + 0.2, dl: empty });
        return;
      }

      if (st.id === 'pick') {
        A.destacker(dl, x - 1.6, z + 2.95);
        A.hmiStand(dl, x + 2.4, nearZ + 0.4, 'PICK', true);
      } else if (st.id === 'jig') {
        A.jig(dl, x, z);
        A.hmiStand(dl, x + 2.9, nearZ + 0.6, 'JIG', true);
        A.toolCart(dl, x + 3.1, z - 1.5);
      } else if (st.id === 'spot') {
        A.hmiStand(dl, x + 3.2, nearZ + 0.4, 'WELD', true);
        A.bin(dl, x - 2.8, nearZ + 1.2, 0.7, 0.55, 0.6, '#8d3a2a');
      } else if (st.id === 'sealer') {
        A.sealerUnit(dl, x + 2.7, z + 1.2);
        A.drum(dl, x + 3.7, z + 2.1, '#2f6bb5');
      } else if (st.id === 'stud') {
        A.studFeeder(dl, x + 2.4, z + 1.7);
        A.bin(dl, x - 2.4, z + 2.2, 0.6, 0.5, 0.5, '#276b52');
      } else if (st.id === 'inspect') {
        A.visionGate(dl, x, z, true);
      } else if (st.id === 'hang') {
        A.hangGantry(dl, x, z);
      }

      /* 로봇 셀 부속 — 용접 컨트롤러 · 라이트커튼 */
      if (st.id === 'spot' || st.id === 'stud' || st.id === 'sealer') {
        A.weldController(dl, x - 2.2, z + 2.55);
      }
      var lc = new I.DL();
      A.lightCurtain(lc, x - 1.75, z + 2.62, true);
      A.lightCurtain(lc, x + 1.75, z + 2.62, true);
      LANE_ST.push({ d: (z + 2.62) * 3 + x, dl: lc });

      /* 매달린 스테이션 표지 */
      var hs = new I.DL();
      A.hangSign(hs, x, 5.7, z, lane.id + '-' + st.tag.replace('A-', ''), st.label, st.id === 'hang');
      LANE_ST.push({ d: 70000 + x, dl: hs });

      /* 스택 라이트 · 볼라드 */
      var post = new I.DL();
      A.stackLight(post, x + 2.75, 0, z + 3.0, 'work');
      A.bollard(post, x - 2.35, z + 2.62);
      A.bollard(post, x + 2.35, z + 2.62);
      LANE_ST.push({ d: (z + 3.0) * 3 + x + 2.75, dl: post });

      LANE_ST.push({ d: z * 3 + x, dl: dl });

      /* 로봇 */
      if (st.id === 'pick' || st.id === 'sealer' || st.id === 'stud' || st.id === 'spot') {
        var list = [];
        if (st.id === 'spot') {
          list.push({ x: x - 0.95, z: z + 2.0, kind: 'spot', side: 1 });
          list.push({ x: x + 0.95, z: z - 2.0, kind: 'spot', side: -1 });
        } else {
          list.push({
            x: x + (st.id === 'pick' ? 0.2 : 0), z: z + 2.0,
            kind: st.id === 'pick' ? 'pick' : st.id, side: 1
          });
        }
        list.forEach(function (r, idx) {
          var rb = new A.Robot({
            x: r.x, z: r.z, kind: r.kind, baseH: 0.55,
            yaw: r.side > 0 ? -Math.PI / 2 : Math.PI / 2,
            phase: idx * 2.1 + st.x,
            work: workFn(st, z, idx, r.side)
          });
          cell.robots.push(rb);
          robots.push({ cell: cell, rb: rb, sparkT: 0 });
        });
      }
    }

    function workFn(st, z, idx, side) {
      var zc = z;
      function cx() { return st.x; }
      if (st.id === 'pick') {
        return function (t, active, cell) {
          var ph = (t * 0.5 + 0.15) % 1;
          var carX = cell && cell.nearX != null ? Math.max(st.x - 1.9, Math.min(st.x + 1.9, cell.nearX)) : st.x;
          if (ph < 0.42) return [st.x - 1.45, 1.55, zc + 2.95];   /* 판넬 스택 */
          if (ph < 0.58) return [st.x - 1.0, 1.92, zc + 1.9];     /* 들어올림 */
          return [carX, 0.98, zc];                                /* 스키드에 안착 */
        };
      }
      if (st.id === 'spot') {
        return function (t, active, cell) {
          var ph = (t * 0.7 + idx * 0.37) % 1;
          var s2 = Math.sin(ph * Math.PI * 2);
          var carX = cell && cell.nearX != null ? cell.nearX : st.x;
          var tx = Math.max(st.x - 2.0, Math.min(st.x + 2.0, carX + (side > 0 ? 0.5 : -0.8) + s2 * 0.45));
          return [tx, 1.02 + Math.cos(ph * Math.PI * 2) * 0.26, zc + side * 0.76];
        };
      }
      if (st.id === 'sealer') {
        return function (t, active, cell) {
          var ph = (t * 0.34) % 1;
          var carX = cell && cell.nearX != null ? cell.nearX : st.x;
          var tx = Math.max(st.x - 2.1, Math.min(st.x + 2.1, carX + 1.6 - ph * 3.2));
          return [tx, 1.16, zc + 0.78];
        };
      }
      if (st.id === 'stud') {
        return function (t, active, cell) {
          var ph = (t * 0.62) % 1;
          var carX = cell && cell.nearX != null ? cell.nearX : st.x;
          var tx = Math.max(st.x - 2.0, Math.min(st.x + 2.0, carX - 1.2 + ph * 2.4));
          return [tx, 1.52, zc + 0.3 * Math.sin(ph * Math.PI * 2)];
        };
      }
      return null;
    }

    /* ───────────────────────────── 알람 ───────────────────────────── */
    function cellByKey(key) {
      for (var l in lanes) {
        var arr = lanes[l].stations;
        for (var i = 0; i < arr.length; i++) if (arr[i].key === key) return arr[i];
      }
      return null;
    }
    function laneCells() {
      var out = [];
      ['A', 'B'].forEach(function (lid) {
        if (lid === 'B' && !STATE.cfg.lineB) return;
        lanes[lid].stations.forEach(function (c) {
          if (c.active) out.push({ key: c.key, id: c.id, name: c.name, x: c.x, z: c.z, active: true });
        });
      });
      return out;
    }
    function cellInfo(key) {
      var c = cellByKey(key);
      if (!c) return null;
      return { key: c.key, id: c.id, name: c.name, x: c.x, z: c.z, active: c.active, alarmed: c.alarmed };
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
      /* 알람이 난 셀로 카메라를 옮겨 배지가 바로 보이게 */
      cam.zoom = Math.max(cam.zoom, 1.12);
      cam.tx = c.x + 0.4; cam.tz = c.z;
      cam.recalc();
      STATE.followT = performance.now() + 9000;
      return true;
    }
    function clearAlarm() {
      if (STATE.alarm) {
        var c = cellByKey(STATE.alarm);
        if (c) c.alarmed = false;
      }
      STATE.alarm = null;
    }

    /* ───────────────────────────── 설정 ───────────────────────────── */
    function setConfig(cfg) {
      var changed = false;
      ['stud', 'sealer', 'hanger', 'inspect', 'lineB'].forEach(function (k) {
        if (!!cfg[k] !== !!STATE.cfg[k]) changed = true;
      });
      var takt = cfg.taktMul || 1;
      if (takt !== STATE.cfg.taktMul) changed = true;
      STATE.cfg.stud = !!cfg.stud;
      STATE.cfg.sealer = !!cfg.sealer;
      STATE.cfg.hanger = !!cfg.hanger;
      STATE.cfg.inspect = !!cfg.inspect;
      STATE.cfg.lineB = !!cfg.lineB;
      STATE.cfg.taktMul = takt;
      if (changed) {
        rebuildLanes();
        buildLayer();
      }
    }

    /* ───────────────────────────── 업데이트 ───────────────────────────── */
    function laneSpeed(lane) { return 1.45 / (STATE.cfg.taktMul || 1); }

    function updateLane(lane, dt) {
      if (!lane.built) return;
      var cars = lane.cars;
      cars.sort(function (a, b) { return b.x - a.x; });
      var i, c;
      for (i = 0; i < cars.length; i++) {
        c = cars[i];
        if (c.done) continue;
        var next = null;
        for (var si = 0; si < lane.stations.length; si++) {
          var st = lane.stations[si];
          if (!st.active) continue;
          if (st.x > c.x + 0.12) { next = st; break; }
        }
        var stopX = next ? next.x : EXIT_X;
        var ahead = cars[i - 1];
        var limit = ahead ? ahead.x - 5.35 : 1e9;
        var target = Math.min(stopX, limit);
        var speed = laneSpeed(lane);
        var stopped = STATE.paused || !!STATE.alarm;

        if (!stopped && !c.atStation) {
          if (c.x < target - 0.03) {
            c.x = Math.min(target, c.x + speed * dt);
            c.moving = true;
          } else {
            c.moving = false;
          }
        }
        /* 스테이션 통과 구간 — 해당 셀 로봇이 작업한다 */
        c.nearCell = null;
        for (var sj = 0; sj < lane.stations.length; sj++) {
          var stj = lane.stations[sj];
          if (!stj.active) continue;
          if (Math.abs(c.x - stj.x) < 2.5) { c.nearCell = stj; break; }
        }
        c.stage = Math.max(c.stage, stageAt(lane, c.x));
        if (c.x >= EXIT_X - 0.06) {
          c.x = EXIT_X;
          c.done = true;
          STATE.produced++;
          if (opts.onProduce) { try { opts.onProduce(lane.id); } catch (e) { } }
        }
      }
      for (i = cars.length - 1; i >= 0; i--) if (cars[i].done) cars.splice(i, 1);
      var tail = cars[cars.length - 1];
      if (cars.length < 4 && (!tail || tail.x > START_X + 6.3)) {
        cars.push({ x: START_X, stage: 0, atStation: null, dwell: 0, done: false, moving: true });
      }
    }

    /* 위치 기반 조립 단계 — 스테이션을 지나면 단계가 올라간다(되돌아가지 않음) */
    function stageAt(lane, x) {
      var stg = 0;
      for (var i = 0; i < lane.stations.length; i++) {
        var st = lane.stations[i];
        if (!st.active) continue;
        if (x > st.x + 0.55) stg = Math.max(stg, stageFor(st.id));
      }
      return stg;
    }

    function stageFor(id) {
      return ({ pick: 1, jig: 3, spot: 3, sealer: 4, stud: 5, inspect: 6, hang: 6 })[id] || 0;
    }

    function updateRobots(dt) {
      var t = STATE.clock;
      for (var i = 0; i < robots.length; i++) {
        var r = robots[i];
        var cell = r.cell;
        var work = false;
        if (STATE.started && !STATE.paused && !STATE.alarm) {
          var lane = lanes[cell.lane];
          for (var ci = 0; ci < lane.cars.length; ci++) {
            var c = lane.cars[ci];
            if (c.nearCell === cell) {
              work = true;
              cell.nearX = c.x;
              cell.nearT = (cell.nearT || 0) + dt;
              break;
            }
          }
          if (!work) { cell.nearX = null; cell.nearT = 0; }
        }
        r.rb.cellRef = cell;
        r.rb.step(dt, t, work);
        if (r.rb.kind === 'pick') r.rb.carry = work && ((t * 0.42 + 0.15) % 1) > 0.5;
        if (work && (r.rb.kind === 'spot' || r.rb.kind === 'stud')) {
          r.sparkT -= dt;
          if (r.sparkT <= 0) {
            r.sparkT = 0.07;
            var tp = r.rb.tip();
            fx.spark(tp[0], tp[1] - 0.12, tp[2], 2, { power: 1.05 });
            if (Math.random() < 0.25) fx.smoke(tp[0], tp[1] + 0.1, tp[2], 1, {});
          }
        }
      }
      fx.update(dt);
    }

    /* ───────────────────────────── 그리기 ───────────────────────────── */
    function drawFrame(now) {
      var dpr = cam.dpr, s = cam.s, ox = cam.ox, oy = cam.oy;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, cam.w, cam.h);
      else { ctx.fillStyle = '#080d14'; ctx.fillRect(0, 0, cam.w, cam.h); }

      if (layer && !STATE.skipLayer) {
        var kx = (s * dpr) / layer.sx, ky = (s * dpr) / layer.sy;
        ctx.setTransform(kx, 0, 0, ky, (ox + layer.x0 * s) * dpr, (oy + layer.y0 * s) * dpr);
        ctx.drawImage(layer, 0, 0);
      }
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);

      /* 차체 접지 그림자 — 바닥 패스에서 먼저 */
      var shDL = new I.DL();
      var i;
      for (var sl in lanes) {
        if (sl === 'B' && !STATE.cfg.lineB) continue;
        var ln0 = lanes[sl];
        for (i = 0; i < ln0.cars.length; i++) {
          var c0 = ln0.cars[i];
          if (c0.x < LINE_X0 - 1.4) continue;
          I.shadow(shDL, c0.x, ln0.z, c0.stage >= 1 ? 2.35 : 2.2, 1.15, c0.stage >= 1 ? 0.75 : 0.4);
        }
      }
      shDL.draw(ctx);

      DYN.length = 0;
      for (i = 0; i < robots.length; i++) {
        var r = robots[i];
        if (r.cell.lane === 'B' && !STATE.cfg.lineB) continue;
        r.d = r.rb.z * 3 + r.rb.x;
        DYN.push(r);
      }
      for (var lid in lanes) {
        var lane = lanes[lid];
        if (lid === 'B' && !STATE.cfg.lineB) continue;
        for (i = 0; i < lane.cars.length; i++) {
          var c = lane.cars[i];
          if (c.x < LINE_X0 - 1.4) continue;
          DYN.push({ d: lane.z * 3 + c.x + 2.1, car: c, lane: lane });
        }
      }
      if (WALK.on) DYN.push({ d: engineer.z * 3 + engineer.x, eng: true });
      DYN.sort(function (a, b) { return a.d - b.d; });

      STATE.calls = 0;
      if (STATE.skipDyn) DYN.length = 0;
      for (i = 0; i < DYN.length; i++) {
        var o = DYN[i];
        var dl;
        if (o.car) { drawCar(ctx, o.car, o.lane); continue; }
        else if (o.eng) { dl = new I.DL(); A.engineer(dl, engineer.x, engineer.z, engineer.yaw, engineer.phase, engineer.moving); }
        else if (o.rb) { dl = new I.DL(); o.rb.draw(dl); }
        else continue;
        dl.draw(ctx);
        STATE.calls += dl.a.length / 4;
      }

      /* 비전 검사 하이라이트 */
      var lanes2 = ['A', 'B'];
      for (var li = 0; li < lanes2.length; li++) {
        var ln = lanes[lanes2[li]];
        if (lanes2[li] === 'B' && !STATE.cfg.lineB) continue;
        for (i = 0; i < ln.cars.length; i++) {
          var cc = ln.cars[i];
          if (cc.nearCell && cc.nearCell.id === 'inspect' && Math.abs(cc.x - cc.nearCell.x) < 1.6) {
            var gl = new I.DL();
            gl.push(I.ellipseP(U(cc.x, ln.z), V(cc.x, 1.05, ln.z), 2.3 * I.KX, 1.3 * I.KY), I.alpha('#6fe4c0', 0.08));
            gl.draw(ctx);
          }
        }
      }

      var pd = new I.DL();
      fx.drawSmoke(pd);
      pd.draw(ctx);
      var sd = new I.DL();
      fx.drawSparks(sd);
      ctx.globalCompositeOperation = 'lighter';
      sd.draw(ctx);
      ctx.globalCompositeOperation = 'source-over';

      if (STATE.alarm) {
        var ac = cellByKey(STATE.alarm);
        if (ac) drawBadge(ac, now);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (vigCanvas) ctx.drawImage(vigCanvas, 0, 0, cam.w, cam.h);
    }

    /* 차체 · 스키드 지오메트리 캐시 — 단계별로 한 번만 만들어 재사용 */
    var CAR_CACHE = {}, SKID_DL = null;
    function carDL(stage, lod) {
      var key = stage + '_' + (lod ? 1 : 0);
      if (CAR_CACHE[key]) return CAR_CACHE[key];
      var dl = new I.DL();
      A.body(dl, 0, 0, stage, { lod: lod });
      CAR_CACHE[key] = dl;
      return dl;
    }
    function skidDL() {
      if (!SKID_DL) { SKID_DL = new I.DL(); A.skid(SKID_DL, 0, 0, 0.16); }
      return SKID_DL;
    }
    function drawCar(ctx, car, lane) {
      var x = car.x, z = lane.z;
      var tx = U(x, z), ty = V(x, 0, z);
      ctx.save();
      ctx.translate(tx, ty);
      skidDL().draw(ctx);
      if (car.stage >= 1) carDL(car.stage, cam.zoom > 0.7).draw(ctx);
      ctx.restore();
      STATE.calls += 40;
    }

    function drawBadge(cell, now) {
      var p = cam.toScreen(cell.x, 3.05, cell.z);
      var dpr = cam.dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var s = clamp(cam.s / 26, 0.8, 1.35);
      var pulse = 0.5 + 0.5 * Math.sin(now / 220);
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.arc(0, 0, 19 + pulse * 7, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,70,70,' + (0.14 + pulse * 0.26) + ')';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7, 15); ctx.lineTo(7, 15); ctx.lineTo(0, 27);
      ctx.closePath();
      ctx.fillStyle = 'rgba(176,24,24,.95)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(198,32,32,.97)';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = 'rgba(255,196,196,.92)';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '900 18px system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 1);
      var txt = STATE.alarmCode || 'ALARM';
      ctx.font = '800 9.5px ui-monospace,Menlo,monospace';
      var w = ctx.measureText(txt).width + 13;
      roundRect(ctx, -w / 2, 31, w, 16, 5);
      ctx.fillStyle = 'rgba(12,16,22,.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,90,90,.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ffb3b3';
      ctx.fillText(txt, 0, 39.5);
      ctx.restore();
    }
    function roundRect(c, x, y, w, h, r) {
      c.beginPath();
      c.moveTo(x + r, y);
      c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
      c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
      c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
      c.closePath();
    }

    /* ───────────────────────────── 입력 ───────────────────────────── */
    function clampCam() {
      cam.tx = clamp(cam.tx, -22, 14);
      cam.tz = clamp(cam.tz, -11, 11);
      cam.recalc();
    }
    var ptrs = {}, drag = null, pinch = 0;
    function onDown(e) {
      if (e.target !== canvas) return;
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
      var ids = Object.keys(ptrs);
      if (ids.length === 1) {
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: 0 };
      } else if (ids.length === 2) {
        var a = ptrs[ids[0]], b = ptrs[ids[1]];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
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
        if (pinch > 0 && d > 0) {
          cam.zoomBy(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
          clampCam();
          STATE.followT = performance.now() + 6000;
        }
        pinch = d;
        return;
      }
      if (drag && e.pointerId === drag.id) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.x = e.clientX; drag.y = e.clientY;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        if (drag.moved > 6) {
          cam.pan(dx, dy);
          clampCam();
          STATE.followT = performance.now() + 6000;
        }
      }
    }
    function onUp(e) {
      if (drag && e.pointerId === drag.id) {
        var dt = performance.now() - drag.t;
        if (drag.moved < 8 && dt < 450) tap(drag.x0, drag.y0);
        drag = null;
      }
      delete ptrs[e.pointerId];
      if (Object.keys(ptrs).length < 2) pinch = 0;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) { }
    }
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('lostpointercapture', function (e) { delete ptrs[e.pointerId]; drag = null; pinch = 0; });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      cam.zoomBy(e.deltaY < 0 ? 1.12 : 0.89, e.clientX, e.clientY);
      clampCam();
      STATE.followT = performance.now() + 5000;
    }, { passive: false });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    function tap(cx, cy) {
      var best = null, bd = 1e9;
      var list = laneCells();
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        var p = cam.toScreen(c.x, 1.1, c.z);
        var d = Math.hypot(p[0] - cx, p[1] - cy);
        if (d < 74 && d < bd) { bd = d; best = c; }
      }
      if (!best) return;
      var cell = cellByKey(best.key);
      if (opts.onCellTap) {
        try { opts.onCellTap({ key: best.key, name: best.name, id: best.id, alarmed: !!(cell && cell.alarmed) }); } catch (e) { }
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
      if (!WALK.on) return;
      var m = KEYMAP[String(e.key || '').toLowerCase()];
      if (!m) return;
      WALK.keys[m] = 0;
    });

    function walkFree(x, z) { return x > -21.4 && x < 13.6 && z > -12.6 && z < 12.6; }

    function stepWalk(dt) {
      var jx = WALK.joy.x, jy = WALK.joy.y;
      if (WALK.keys.l) jx -= 1;
      if (WALK.keys.r) jx += 1;
      if (WALK.keys.f) jy -= 1;
      if (WALK.keys.b) jy += 1;
      var mag = Math.hypot(jx, jy);
      if (mag > 1) { jx /= mag; jy /= mag; mag = 1; }
      var sp = 3.4;
      var dx = (jx + jy) * 0.7071, dz = (jy - jx) * 0.7071;
      var moving = mag > 0.08;
      if (moving) {
        var nx = WALK.x + dx * sp * dt, nz = WALK.z + dz * sp * dt;
        if (walkFree(nx, WALK.z)) WALK.x = nx;
        if (walkFree(WALK.x, nz)) WALK.z = nz;
        WALK.yaw = Math.atan2(dz, dx);
        WALK.phase += dt * 9;
      }
      WALK.speed = moving ? mag : 0;
      engineer.x = WALK.x; engineer.z = WALK.z;
      engineer.yaw = WALK.yaw; engineer.phase = WALK.phase; engineer.moving = moving;
      cam.tx = WALK.x; cam.tz = WALK.z; cam.recalc();

      var best = null, bd = 4.4;
      var list = laneCells();
      for (var i = 0; i < list.length; i++) {
        var d = Math.hypot(list[i].x - WALK.x, list[i].z - WALK.z);
        if (d < bd) { bd = d; best = list[i]; }
      }
      var key = best ? best.key : '';
      if (key !== WALK.near) {
        WALK.near = key;
        var cell = best ? cellByKey(key) : null;
        if (opts.onNear) {
          try { opts.onNear(best ? { key: best.key, name: best.name, id: best.id, alarmed: !!(cell && cell.alarmed) } : null); } catch (e) { }
        }
      }
    }

    /* ───────────────────────────── 루프 ───────────────────────────── */
    var raf = 0, last = 0, running = true;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      var raw = last ? (now - last) / 1000 : 0.016;
      last = now;
      var dt = Math.min(0.06, raw) * STATE.speed;
      if (STATE.started && !STATE.paused) {
        STATE.clock += dt;
        updateLane(lanes.A, dt);
        if (STATE.cfg.lineB) updateLane(lanes.B, dt);
        updateRobots(dt);
      } else {
        updateRobots(0);
        fx.update(Math.min(0.06, raw));
      }
      if (WALK.on) stepWalk(Math.min(0.06, raw));
      if (!WALK.on && now > STATE.followT) {
        var tx = cam.tx;
        var focus = null, fd = 1e9;
        ['A', 'B'].forEach(function (lid) {
          if (lid === 'B' && !STATE.cfg.lineB) return;
          lanes[lid].cars.forEach(function (c) {
            var score = (c.nearCell ? (c.nearCell.robots.length ? -22 : -10) : 0) + Math.abs(c.x + 3);
            if (score < fd) { fd = score; focus = c; }
          });
        });
        if (focus) tx = focus.x + 0.6;
        var tz = STATE.cfg.lineB ? 0.2 : -4.2;
        var k = 1 - Math.exp(-dt * 0.5);
        cam.tx += (tx - cam.tx) * k;
        cam.tz += (tz - cam.tz) * k;
        cam.recalc();
      }
      drawFrame(now);
    }

    /* ───────────────────────────── API ───────────────────────────── */
    var api = {
      available: true,
      start: function () { STATE.started = true; STATE.paused = false; },
      setPaused: function (p) { STATE.paused = !!p; },
      setSpeed: function (s) { STATE.speed = s === 2 ? 2 : 1; },
      setConfig: function (cfg) { setConfig(cfg || {}); },
      setAlarm: function (key) { return setAlarm(key); },
      setAlarmCode: function (code) { STATE.alarmCode = code || ''; },
      clearAlarm: clearAlarm,
      cells: laneCells,
      cellInfo: cellInfo,
      cycleSeconds: function () {
        var travel = (EXIT_X - START_X) / laneSpeed(lanes.A);
        var n = 4.0;
        return Math.max(3.6, travel / n);
      },
      focusCell: function (key) {
        var c = cellByKey(key);
        if (!c) return false;
        cam.zoom = Math.max(cam.zoom, 1.3);
        cam.tx = c.x; cam.tz = c.z;
        cam.recalc();
        STATE.followT = performance.now() + 7000;
        return true;
      },
      resetView: function () {
        cam.tx = -6.2; cam.tz = STATE.cfg.lineB ? 0.2 : -4.4; cam.ty = 1; cam.zoom = 1;
        cam.recalc();
        STATE.followT = 0;
      },
      zoomIn: function () { cam.zoomBy(1.18); clampCam(); STATE.followT = performance.now() + 5000; },
      zoomOut: function () { cam.zoomBy(0.85); clampCam(); STATE.followT = performance.now() + 5000; },
      setWalk: function (on) {
        on = !!on;
        if (on === WALK.on) return WALK.on;
        WALK.on = on;
        if (on) {
          WALK.x = clamp(cam.tx, -20, 12);
          WALK.z = clamp(cam.tz + 3.6, -10, 10);
          WALK.yaw = Math.PI / 4; WALK.phase = 0; WALK.near = '';
          engineer.x = WALK.x; engineer.z = WALK.z;
          cam.zoom = 1.35; cam.tx = WALK.x; cam.tz = WALK.z; cam.recalc();
          STATE.followT = 0;
        } else {
          api.resetView();
        }
        return WALK.on;
      },
      walkState: function () {
        return { on: WALK.on, x: WALK.x, z: WALK.z, yaw: WALK.yaw, speed: WALK.speed, keys: WALK.keys, joy: WALK.joy, near: WALK.near };
      },
      joy: function (x, y) { WALK.joy.x = x; WALK.joy.y = y; },
      walkPlace: function (x, z) {
        if (!walkFree(x, z)) return false;
        WALK.x = x; WALK.z = z; engineer.x = x; engineer.z = z;
        cam.tx = x; cam.tz = z; cam.recalc();
        return true;
      },
      walkFree: walkFree,
      screenOf: function (x, y, z) { return cam.toScreen(x, y, z); },
      _worldAt: function (sx, sy) { var w = cam.toWorld(sx, sy, 0); return { x: w[0], z: w[1] }; },
      _view: function (tx, tz, zoom, base) {
        if (base) cam.base = base;
        cam.tx = tx; cam.tz = tz; cam.ty = 1;
        if (zoom) cam.zoom = zoom;
        cam.recalc();
        STATE.followT = performance.now() + 600000;
        return [cam.s, cam.ox, cam.oy];
      },
      camera: function () { return { az: Math.PI / 4, polar: 0.9, dist: 20 / cam.zoom, x: cam.tx, y: cam.ty, z: cam.tz }; },
      stats: function () {
        var lead = lanes.A.cars[0] ? lanes.A.cars[0].x : 0;
        return { calls: STATE.calls, tris: STATE.calls * 2, produced: STATE.produced, laneT: 0, total: api.cycleSeconds(), x: lead };
      },
      simStep: function (sec) {
        var left = Math.min(1200, +sec || 0);
        while (left > 0) {
          var d = Math.min(0.05, left); left -= d;
          if (STATE.started && !STATE.paused) {
            STATE.clock += d;
            updateLane(lanes.A, d);
            if (STATE.cfg.lineB) updateLane(lanes.B, d);
            updateRobots(d);
          }
        }
        return STATE.produced;
      },
      resize: resize,
      _demoCar: function (x, stage) {
        lanes.A.cars.length = 0;
        lanes.A.cars.push({ x: x, stage: stage == null ? 3 : stage, atStation: null, dwell: 0, done: false });
      },
      destroy: function () { running = false; cancelAnimationFrame(raf); },
      _flags: function (a, b) { STATE.skipLayer = !!a; STATE.skipDyn = !!b; },
      _cars: function () { return lanes.A.cars.map(function (c) { return { x: Math.round(c.x*10)/10, stage: c.stage, at: c.nearCell ? c.nearCell.id : null }; }); },
      debug: function () {
        return {
          laneA: lanes.A.cars.length, laneB: lanes.B.cars.length, robots: robots.length,
          statics: ENV.length + LANE_ST.length, w: cam.w, h: cam.h, zoom: cam.zoom, s: cam.s
        };
      }
    };

    resize();
    buildEnv();
    rebuildLanes();
    buildLayer();
    cam.tx = -6.2; cam.tz = STATE.cfg.lineB ? 0.2 : -4.4; cam.ty = 1; cam.zoom = 1;
    cam.recalc();
    requestAnimationFrame(frame);
    return api;
  }

  window.SF3D = { available: true, create: create, version: '2.0' };
})();
