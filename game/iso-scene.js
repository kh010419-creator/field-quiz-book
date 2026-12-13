/* =============================================================================
   스마트 팩토리 타이쿤 v2.1 — 2.5D 쿼터뷰 공장 씬 (Kroong Studio)
   -----------------------------------------------------------------------------
   · 고정 아이소 시점 + 드래그 팬 / 휠·핀치 줌
   · 1단계: 단품 라인(P) — 블랭크 → 프레스 성형 → 헴밍·스폿 → 치수검사 → 납품
   · 2단계: BIW 차체 라인(A·B) — 판넬 투입 → 지그 → 스폿 → 실러 → 스터드 →
            비전 → 행거 출하. 판넬은 단품 라인에서 브리지 컨베이어로 공급된다.
   · 정적 레이어(바닥·벽·설비)는 한 번만 그려 비트맵 캐시, 동적 레이어(로봇·
     단품·차체·프레스 램·엔지니어·스파크)만 매 프레임 벡터로 그린다.
   ============================================================================= */
(function () {
  'use strict';
  var I = window.ISO, A = window.ART, C = I.C;
  var U = I.U, V = I.V, clamp = I.clamp, lerp = I.lerp;

  /* ── 라인 정의 ─────────────────────────────────────────────────────────── */
  var LANE = {
    P: { z: 7.6, x0: -17.6, x1: 8.2, exitX: 8.8, startX: -19.2, gap: 5.6, speed: 1.55, max: 5 },
    A: { z: -4.6, x0: -17.6, x1: 13.9, exitX: 14.5, startX: -19.0, gap: 4.6, speed: 0.46, max: 4 },
    B: { z: 2.3, x0: -17.6, x1: 13.9, exitX: 14.5, startX: -19.0, gap: 4.6, speed: 0.46, max: 4 }
  };

  /* 단품 라인 스테이션 */
  var P_ST = [
    { id: 'ds', x: -16.4, dwell: 1.2, tag: 'P-01', label: '블랭크 공급' },
    { id: 'press', x: -10.8, dwell: 1.8, tag: 'P-02', label: '프레스 성형' },
    { id: 'hem', x: -5.2, dwell: 1.5, tag: 'P-03', label: '헴밍·조립', key: 'hem' },
    { id: 'pweld', x: 0.4, dwell: 1.4, tag: 'P-04', label: '스폿 용접', key: 'pweld' },
    { id: 'pqc', x: 6.0, dwell: 1.1, tag: 'P-05', label: '치수·비전 검사', key: 'pqc' }
  ];
  /* BIW 라인 스테이션 */
  var A_ST = [
    { id: 'biw_in', x: -15.6, dwell: 2.2, tag: 'A-01', label: '판넬 투입', key: 'biw' },
    { id: 'jig', x: -11.0, dwell: 2.6, tag: 'A-02', label: '지그 안착', key: 'biw' },
    { id: 'spot', x: -6.4, dwell: 3.0, tag: 'A-03', label: '스폿 용접', key: 'spot' },
    { id: 'sealer', x: -1.8, dwell: 2.5, tag: 'A-04', label: '실러 도포', key: 'sealer' },
    { id: 'stud', x: 2.8, dwell: 2.3, tag: 'A-05', label: '스터드 용접', key: 'stud' },
    { id: 'inspect', x: 7.4, dwell: 1.8, tag: 'A-06', label: '비전 검사', key: 'inspect' },
    { id: 'hang', x: 12.0, dwell: 2.2, tag: 'A-07', label: '행거 이송', key: 'hang' }
  ];

  var CELL_NAME = {
    ds: '블랭크 공급 셀', press: '프레스 성형 셀', hem: '헴밍·조립 셀',
    pweld: '스폿 용접 셀', pqc: '치수·비전 검사 셀',
    biw_in: '판넬 투입 셀', jig: '지그 안착 셀', spot: '스폿 용접 셀',
    sealer: '실러 도포 셀', stud: '스터드 용접 셀', inspect: '비전 검사 셀', hang: '행거 이송 셀'
  };
  function stageFor(id) {
    return ({ ds: 0, press: 1, hem: 2, pweld: 2, pqc: 3,
      biw_in: 1, jig: 3, spot: 3, sealer: 4, stud: 5, inspect: 6, hang: 6 })[id] || 0;
  }

  function create(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext('2d', { alpha: true });
    var cam = new I.Camera();
    var STATE = {
      started: false, paused: false, speed: 1, alarm: null, alarmLane: null, alarmCode: '',
      cfg: {
        hem: false, pweld: false, pqc: false,
        biw: false, spot: false, sealer: false, stud: false, inspect: false, hang: false,
        lineB: false, taktMul: 1,
        die: 'door', dieStop: false, autozoom: true
      },
      produced: 0, bodies: 0, calls: 0, clock: 0, followT: 0,
      skipLayer: false, skipDyn: false
    };
    var ENV = [], LANE_ST = [];
    var layer = null, layerCtx = null;
    var LU0 = -44, LU1 = 34, LV0 = -32, LV1 = 19;
    var layerSC = 44;
    var lanes = {
      P: { id: 'P', z: LANE.P.z, kind: 'part', built: false, cars: [], stations: [], def: LANE.P },
      A: { id: 'A', z: LANE.A.z, kind: 'biw', built: false, cars: [], stations: [], def: LANE.A },
      B: { id: 'B', z: LANE.B.z, kind: 'biw', built: false, cars: [], stations: [], def: LANE.B }
    };
    var WALK = { on: false, x: -12, z: 4.2, yaw: Math.PI / 4, speed: 0, phase: 0, keys: {}, joy: { x: 0, y: 0 }, jsx: 0, jsy: 0, near: '' };
    var engineer = { x: -12, z: 4.2, yaw: Math.PI / 4, phase: 0, moving: false };
    var fx = new I.FX();
    var bgCanvas = null, vigCanvas = null;
    var robots = [];
    var presses = [];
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
      var g = new I.DL();
      A.ground(g, { x0: -28, x1: 19, z0: -11.6, z1: 13.8, drainZ: -8.0, aisleZ: 12.0 });
      ENV.push({ d: -99999, dl: g });

      var w = new I.DL();
      A.wallX(w, -23, 15, -11.6, 8.4, {
        signX: -6.4, signText: 'SMART FACTORY', signSub: 'KROONG MFG. · PRESS / BIW'
      });
      A.wallZ(w, -11.6, 15.0, -23, 8.4, { door: 6.0, sign: '자재 입고', signZ: 6.0 });
      ENV.push({ d: -99990, dl: w });

      var t = new I.DL();
      A.truss(t, -23, 15, -11.6, -8.2, 7.3);
      ENV.push({ d: -99980, dl: t });

      var lx = [-16, -10, -4, 2, 8, 12];
      for (var i = 0; i < lx.length; i++) {
        var l = new I.DL();
        A.lamp(l, lx[i], -4.6, 6.35, true);
        ENV.push({ d: -90000, dl: l });
        var l2 = new I.DL();
        A.lamp(l2, lx[i] + 1.4, 7.6, 6.35, true);
        ENV.push({ d: -90000, dl: l2 });
      }

      var rail = new I.DL();
      A.fence(rail, -27.6, 13.6, 18.6, 13.6, { h: 1.05 });
      A.fence(rail, 18.4, 13.6, 18.4, -8.0, { h: 1.05 });
      ENV.push({ d: 40000, dl: rail });

      var wd = new I.DL();
      A.wallPanel(wd, -21.0, -11.5, 3.2);
      A.wallPanel(wd, -1.2, -11.5, 3.4);
      A.wallPanel(wd, 9.6, -11.5, 3.1);
      A.pipeRun(wd, -22.8, 14.6, -11.46, 4.05, 0.13);
      A.fireBox(wd, -13.4, -11.4);
      A.fireBox(wd, 3.2, -11.4);
      A.signBoard(wd, 2.0, 5.2, -11.42, 'SAFETY FIRST', '안전이 생산이다', 3.0, 0.9);
      A.signBoard(wd, -18.6, 5.4, -11.42, 'KROONG STUDIO', 'SMART FACTORY v2.1', 3.2, 0.9);
      ENV.push({ d: -99970, dl: wd });

      var plc = new I.DL();
      A.cabinets(plc, -21.6, -9.4, 3);
      A.stackLight(plc, -20.3, 2.1, -9.4, 'work');
      ENV.push({ d: -9.4 * 3 + -20.6, dl: plc });

      var p = new I.DL();
      A.panelStack(p, -17.4, -9.4, 9);
      A.panelStack(p, -13.2, -9.5, 13);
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

      var mz = new I.DL();
      A.mezzanine(mz, -23, -7.6, -11.6, -9.2, 4.35);
      ENV.push({ d: -9.2 * 3 + -16, dl: mz });

      /* 앞쪽(보행 통로 · 스테이징) */
      var f = new I.DL();
      A.toolCart(f, -20.4, 11.6);
      A.cableReel(f, -6.2, 12.2);
      A.cableReel(f, -4.4, 12.5, 0.5);
      A.rack(f, 10.4, 12.0, 2.4, 2.4, 2);
      A.pallet(f, 4.6, 12.4, 0.6, 'box');
      A.bin(f, 1.4, 12.5, 1.0, 0.7, 0.8, '#276b52');
      A.drum(f, -11.4, 12.2, '#2f6bb5');
      A.drum(f, -10.6, 12.5, '#8d3a2a');
      A.cone(f, -17.4, 10.9); A.cone(f, -16.8, 11.3);
      A.signPost(f, -18.8, 12.2, '보행자 통로', 'SAFE WALK');
      A.ladder(f, -21.6, 11.8);
      A.forklift(f, 13.6, 11.2, 0.2);
      A.floorText(f, 'KROONG STUDIO', -13.5, 12.2, 5.0, '#d8b04a', 0.26);
      [-16.5, -9.4, -2.3, 4.8, 11.9].forEach(function (cx2) {
        A.crosswalk(f, cx2, 11.2, 12.9, 2.0);
      });
      A.hoseReel(f, -14.0, 11.0);
      A.hoseReel(f, -1.0, 11.3);
      A.hoseReel(f, 9.2, 11.1);
      A.palletJack(f, -12.0, 11.8, 0.5);
      A.palletJack(f, -3.6, 12.0, 0.2);
      A.palletJack(f, 6.2, 11.6, 0.7);
      A.signPost(f, -6.2, 10.8, '보행 통로', 'KEEP CLEAR');
      ENV.push({ d: 12.2 * 3 + -2, dl: f });
    }

    /* 정적 레이어 렌더 */
    function buildLayer() {
      if (!layer) {
        layer = document.createElement('canvas');
        layerCtx = layer.getContext('2d');
        A.build(layerCtx);
        I.ctx = layerCtx;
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
      I.ctx = layerCtx;
      var list = ENV.concat(LANE_ST).sort(function (a, b) { return a.d - b.d; });
      for (var i = 0; i < list.length; i++) {
        try { list[i].dl.draw(layerCtx); } catch (e) { }
      }
      layer.x0 = LU0; layer.y0 = LV0;
      layer.sx = sx; layer.sy = sy;
    }

    /* ───────────────────────────── 라인 구성 ───────────────────────────── */
    function rebuildLanes() {
      LANE_ST = [];
      robots = [];
      presses = [];
      I.ctx = layerCtx || ctx;
      buildPartLane();
      if (STATE.cfg.biw) buildBiwLane(lanes.A); else buildBiwSite();
      if (STATE.cfg.lineB) buildBiwLane(lanes.B); else buildBLot();
      if (STATE.cfg.biw) {
        var br = new I.DL();
        A.bridge(br, -16.9, LANE.P.z - 0.2, LANE.A.z + 2.4, 3.05);
        LANE_ST.push({ d: -16.9 * 3 + 10, dl: br });
      }
    }

    /* ── 단품 라인 (블랭크 → 프레스 → 헴밍 → 스폿 → 검사 → 납품) ── */
    function buildPartLane() {
      var lane = lanes.P;
      lane.stations = [];
      lane.built = true;
      var d, x;

      /* 컨베이어 — 프레스 자리는 끊는다 */
      var segs = [[LANE.P.x0, -13.15], [-8.45, LANE.P.x1]];
      for (var s = 0; s < segs.length; s++) {
        for (x = segs[s][0]; x < segs[s][1] - 0.01; x += 2.8) {
          d = new I.DL();
          A.conveyor(d, x, Math.min(segs[s][1], x + 2.85), lane.z, { sensor: (x > 1.4 && x < 4.2 ? x + 1.6 : null) });
          LANE_ST.push({ d: lane.z * 3 + x + 1.4, dl: d });
        }
      }
      var mk = new I.DL();
      A.laneMarks(mk, { z: lane.z, x0: LANE.P.x0, x1: LANE.P.x1 });
      LANE_ST.push({ d: -99960, dl: mk });

      /* 단품 라인 위 작업 조명 풀 — 시작 화면에서 시선이 라인으로 */
      var gl = new I.DL();
      [-13.5, -8.0, -2.6, 2.6].forEach(function (gx) { I.glow(gl, gx, lane.z, 6.0, 4.0, 0.5); });
      LANE_ST.push({ d: -99958, dl: gl });

      P_ST.forEach(function (st) {
        var cell = {
          key: 'P:' + st.id, id: st.id, name: CELL_NAME[st.id], x: st.x, z: lane.z,
          lane: 'P', kind: 'part', dwell: st.dwell, tag: st.tag,
          active: st.key ? !!STATE.cfg[st.key] : true,
          alarmed: false, robots: [], dl: new I.DL()
        };
        buildPartStation(cell, st);
        lane.stations.push(cell);
      });

      /* 스테이션 뒤 펜스 */
      P_ST.forEach(function (st) {
        var f = new I.DL();
        A.fence(f, st.x - 1.95, lane.z - 2.95, st.x + 1.95, lane.z - 2.95, {});
        LANE_ST.push({ d: (lane.z - 2.95) * 3 + st.x, dl: f });
      });

      /* 납품장 */
      var ship = new I.DL();
      A.shipStack(ship, 9.0, lane.z + 2.9, 6);
      A.shipStack(ship, 11.3, lane.z + 3.0, 4);
      A.signBoard(ship, 10.3, 2.6, lane.z - 2.6, 'PARTS DOCK', '단품 납품', 2.8, 0.9);
      LANE_ST.push({ d: (lane.z + 3.0) * 3 + 10, dl: ship });

      spawnUnits(lane);
    }

    function buildPartStation(cell, st) {
      var dl = cell.dl, x = st.x, z = cell.z;
      var zone = new I.DL();
      A.cellZone(zone, x, z, 4.6, 4.3, cell.active ? ('P-' + st.tag.split('-')[1]) : '');
      LANE_ST.push({ d: -99950, dl: zone });

      if (!cell.active) {
        var empty = new I.DL();
        A.cone(empty, x - 1.6, z + 2.3);
        A.cone(empty, x + 1.6, z + 2.3);
        A.signPost(empty, x + 2.1, z + 2.5, '증설 슬롯', 'UPGRADE');
        LANE_ST.push({ d: z * 3 + x + 0.2, dl: empty });
      } else if (st.id === 'ds') {
        A.blankPallet(dl, x - 1.9, z + 2.5, 14);
        A.blankPallet(dl, x + 1.9, z + 2.5, 10);
        A.hmiStand(dl, x + 3.0, z + 1.7, 'BLANK', true);
      } else if (st.id === 'press') {
        A.pressFrame(dl, x, z);
        presses.push({ cell: cell, x: x, z: z, wasDown: false });
      } else if (st.id === 'hem') {
        A.hemUnit(dl, x, z);
        A.drum(dl, x + 2.6, z + 2.6, '#2f6bb5');
      } else if (st.id === 'pweld') {
        A.weldController(dl, x - 2.3, z + 2.5);
        A.bin(dl, x - 2.8, z + 3.1, 0.7, 0.55, 0.6, '#8d3a2a');
        A.hmiStand(dl, x + 3.0, z + 1.6, 'SPOT', true);
      } else if (st.id === 'pqc') {
        A.visionGate(dl, x, z, true);
      }

      var lc = new I.DL();
      A.lightCurtain(lc, x - 1.75, z + 2.55, true);
      A.lightCurtain(lc, x + 1.75, z + 2.55, true);
      LANE_ST.push({ d: (z + 2.55) * 3 + x, dl: lc });

      var hs = new I.DL();
      A.hangSign(hs, x, 5.7, z, st.tag, st.label, st.id === 'pweld');
      LANE_ST.push({ d: 70000 + x, dl: hs });

      var post = new I.DL();
      A.stackLight(post, x + 2.55, 0, z + 2.9, 'work');
      A.bollard(post, x - 2.35, z + 2.55);
      A.bollard(post, x + 2.35, z + 2.55);
      LANE_ST.push({ d: (z + 2.9) * 3 + x + 2.55, dl: post });
      LANE_ST.push({ d: z * 3 + x, dl: dl });

      if (!cell.active) return;

      /* 로봇 배치 */
      var list = [];
      if (st.id === 'ds') list.push({ x: x + 0.3, z: z + 2.05, kind: 'pick', side: 1 });
      else if (st.id === 'press') {
        list.push({ x: x - 2.55, z: z + 2.05, kind: 'pick', side: 1 });
      } else if (st.id === 'hem') list.push({ x: x + 0.1, z: z + 2.05, kind: 'spot', side: 1 });
      else if (st.id === 'pweld') list.push({ x: x, z: z + 2.05, kind: 'spot', side: 1 });
      list.forEach(function (r, idx) {
        var rb = new A.Robot({
          x: r.x, z: r.z, kind: r.kind, baseH: 0.55,
          yaw: -Math.PI / 2, phase: idx * 2.1 + st.x,
          work: partWork(st, r)
        });
        cell.robots.push(rb);
        robots.push({ cell: cell, rb: rb, sparkT: 0 });
      });
    }

    function partWork(st, r) {
      var z = LANE.P.z;
      if (st.id === 'ds') {
        return function (t, active, cell) {
          var ph = (t * 0.42) % 1;
          if (ph < 0.45) return [st.x - 1.9, 1.32, z + 2.5];
          if (ph < 0.6) return [st.x - 1.0, 1.5, z + 1.6];
          return [st.x, 0.82, z];
        };
      }
      if (st.id === 'press') {
        return function (t, active, cell) {
          var ph = (t * 0.5 + 0.2) % 1;
          if (ph < 0.3) return [st.x - 2.15, 0.86, z];
          if (ph < 0.5) return [st.x - 1.2, 1.12, z + 0.2];
          return [st.x, 1.18, z];
        };
      }
      if (st.id === 'hem') {
        return function (t, active, cell) {
          var ph = (t * 0.36) % 1;
          var carX = cell && cell.nearX != null ? cell.nearX : st.x;
          var tx = Math.max(st.x - 1.4, Math.min(st.x + 1.4, carX + 1.3 - ph * 2.6));
          return [tx, 1.06, z + 0.62];
        };
      }
      if (st.id === 'pweld') {
        return function (t, active, cell) {
          var ph = (t * 0.66) % 1;
          var s2 = Math.sin(ph * Math.PI * 2);
          var carX = cell && cell.nearX != null ? cell.nearX : st.x;
          var tx = Math.max(st.x - 1.5, Math.min(st.x + 1.5, carX + 0.5 + s2 * 0.4));
          return [tx, 1.0 + Math.cos(ph * Math.PI * 2) * 0.16, z + 0.66];
        };
      }
      return null;
    }

    /* ── BIW 차체 라인 ── */
    function buildBiwLane(lane) {
      lane.stations = [];
      lane.built = true;
      var x;
      for (x = LANE.A.x0; x < LANE.A.x1 - 0.01; x += 3.0) {
        var dl = new I.DL();
        A.conveyor(dl, x, Math.min(LANE.A.x1, x + 3.05), lane.z, { sensor: (x > -4 && x < -1 ? x + 2.1 : null) });
        LANE_ST.push({ d: lane.z * 3 + x + 1.5, dl: dl });
      }
      var mk = new I.DL();
      A.laneMarks(mk, { z: lane.z, x0: LANE.A.x0, x1: LANE.A.x1 });
      LANE_ST.push({ d: -99960, dl: mk });
      var gl = new I.DL();
      [-13.0, -6.0, 1.0, 8.0].forEach(function (gx) { I.glow(gl, gx, lane.z, 6.0, 4.0, 0.42); });
      LANE_ST.push({ d: -99958, dl: gl });

      A_ST.forEach(function (st) {
        var cell = {
          key: lane.id + ':' + st.id, id: st.id, name: CELL_NAME[st.id],
          x: st.x, z: lane.z, lane: lane.id, kind: 'biw', dwell: st.dwell, tag: st.tag,
          active: st.key ? !!STATE.cfg[st.key] : true,
          alarmed: false, robots: [], dl: new I.DL()
        };
        buildBiwStation(cell, lane, st);
        lane.stations.push(cell);
      });

      A_ST.forEach(function (st) {
        var f = new I.DL();
        A.fence(f, st.x - 1.95, lane.z - 2.95, st.x + 1.95, lane.z - 2.95, {});
        LANE_ST.push({ d: (lane.z - 2.95) * 3 + st.x, dl: f });
      });
      var ex = new I.DL();
      A.signBoard(ex, LANE.A.exitX - 0.4, 3.3, lane.z - 2.2, 'FINISH', '완성차 출하', 2.4, 0.8);
      LANE_ST.push({ d: (lane.z - 2.2) * 3 + LANE.A.exitX, dl: ex });

      spawnUnits(lane);
    }

    function buildBiwStation(cell, lane, st) {
      var dl = cell.dl, x = st.x, z = lane.z;
      var nearZ = z + 2.1;
      var zone = new I.DL();
      A.cellZone(zone, x, z, 4.8, 4.4, cell.active ? (lane.id + '-' + st.tag.split('-')[1]) : '');
      LANE_ST.push({ d: -99950, dl: zone });

      if (!cell.active) {
        var empty = new I.DL();
        A.cone(empty, x - 1.7, z + 2.4);
        A.cone(empty, x + 1.7, z + 2.4);
        A.signPost(empty, x + 2.1, z + 2.6, '증설 슬롯', 'UPGRADE');
        LANE_ST.push({ d: z * 3 + x + 0.2, dl: empty });
        return;
      }

      if (st.id === 'biw_in') {
        A.destacker(dl, x - 1.6, z + 2.95);
        A.hmiStand(dl, x + 2.4, nearZ + 0.4, 'PANEL', true);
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

      if (st.id === 'spot' || st.id === 'stud' || st.id === 'sealer') {
        A.weldController(dl, x - 2.2, z + 2.55);
      }
      var lc = new I.DL();
      A.lightCurtain(lc, x - 1.75, z + 2.62, true);
      A.lightCurtain(lc, x + 1.75, z + 2.62, true);
      LANE_ST.push({ d: (z + 2.62) * 3 + x, dl: lc });

      var hs = new I.DL();
      A.hangSign(hs, x, 5.7, z, lane.id + '-' + st.tag.split('-')[1], st.label, st.id === 'hang');
      LANE_ST.push({ d: 70000 + x, dl: hs });

      var post = new I.DL();
      A.stackLight(post, x + 2.75, 0, z + 3.0, 'work');
      A.bollard(post, x - 2.35, z + 2.62);
      A.bollard(post, x + 2.35, z + 2.62);
      LANE_ST.push({ d: (z + 3.0) * 3 + x + 2.75, dl: post });
      LANE_ST.push({ d: z * 3 + x, dl: dl });

      if (st.id === 'biw_in' || st.id === 'sealer' || st.id === 'stud' || st.id === 'spot') {
        var list = [];
        if (st.id === 'spot') {
          list.push({ x: x - 0.95, z: z + 2.0, kind: 'spot', side: 1 });
          list.push({ x: x + 0.95, z: z - 2.0, kind: 'spot', side: -1 });
        } else {
          list.push({
            x: x + (st.id === 'biw_in' ? 0.2 : 0), z: z + 2.0,
            kind: st.id === 'biw_in' ? 'pick' : st.id, side: 1
          });
        }
        list.forEach(function (r, idx) {
          var rb = new A.Robot({
            x: r.x, z: r.z, kind: r.kind, baseH: 0.55,
            yaw: r.side > 0 ? -Math.PI / 2 : Math.PI / 2,
            phase: idx * 2.1 + st.x,
            work: biwWork(st, z, idx, r.side)
          });
          cell.robots.push(rb);
          robots.push({ cell: cell, rb: rb, sparkT: 0 });
        });
      }
    }

    function biwWork(st, z, idx, side) {
      var zc = z;
      if (st.id === 'biw_in') {
        return function (t, active, cell) {
          var ph = (t * 0.5 + 0.15) % 1;
          var carX = cell && cell.nearX != null ? Math.max(st.x - 1.9, Math.min(st.x + 1.9, cell.nearX)) : st.x;
          if (ph < 0.42) return [st.x - 1.45, 1.55, zc + 2.95];
          if (ph < 0.58) return [st.x - 1.0, 1.92, zc + 1.9];
          return [carX, 0.98, zc];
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

    /* BIW 라인 착공 전 부지 */
    function buildBiwSite() {
      var lane = lanes.A;
      lane.built = false;
      lane.cars = [];
      lane.stations = [];
      var d = new I.DL();
      A.constructSite(d, -17.0, 12.0, lane.z);
      LANE_ST.push({ d: lane.z * 3 - 4, dl: d });
    }
    /* B라인 예정 부지 */
    function buildBLot() {
      var lane = lanes.B;
      lane.built = false;
      lane.cars = [];
      lane.stations = [];
      var d = new I.DL();
      A.hatchFrame(d, -16.4, 11.4, lane.z - 2.0, lane.z + 2.0, 0.18);
      A.signPost(d, 9.6, lane.z + 2.2, 'B라인 예정', 'EXPANSION');
      A.rack(d, -15.0, lane.z, 2.4, 2.4, 2);
      A.pallet(d, -11.2, lane.z + 0.4, 0.6, 'sheet');
      A.pallet(d, -9.6, lane.z - 0.5, 0.5, 'box');
      LANE_ST.push({ d: lane.z * 3 - 3, dl: d });
    }

    /* ───────────────────────────── 단위(제품) ───────────────────────────── */
    function spawnUnits(lane) {
      lane.cars = [];
      var front = -6.0;
      for (var i = 0; i < lane.def.max; i++) {
        var ux = front - i * lane.def.gap;
        var stg = 0;
        for (var k = 0; k < lane.stations.length; k++) {
          var stt = lane.stations[k];
          if (!stt.active) continue;
          if (stt.x + 0.55 < ux) stg = Math.max(stg, stageFor(stt.id));
        }
        lane.cars.push({
          x: ux, stage: stg, served: {}, dwell: 0, done: false, moving: false,
          nearCell: null, working: false, id: lane.id + i
        });
      }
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
      ['P', 'A', 'B'].forEach(function (lid) {
        var lane = lanes[lid];
        if (!lane.built) return;
        lane.stations.forEach(function (c) {
          if (c.active) out.push({
            key: c.key, id: c.id, name: c.name, x: c.x, z: c.z,
            lane: c.lane, kind: c.kind, active: true
          });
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
      STATE.alarmLane = c.lane;
      c.alarmed = true;
      if (STATE.cfg.autozoom) {
        cam.zoom = Math.max(cam.zoom, 1.12);
        cam.tx = c.x + 0.4; cam.tz = c.z;
        cam.recalc();
        STATE.followT = performance.now() + 9000;
      }
      return true;
    }
    function clearAlarm() {
      if (STATE.alarm) {
        var c = cellByKey(STATE.alarm);
        if (c) c.alarmed = false;
      }
      STATE.alarm = null;
      STATE.alarmLane = null;
    }
    /* 알람은 해당 라인만 세운다 — 다른 라인은 계속 돈다 */
    function laneStopped(laneId) {
      return STATE.paused || (!!STATE.alarm && STATE.alarmLane === laneId) ||
        (laneId === 'P' && !!STATE.cfg.dieStop);
    }

    /* ───────────────────────────── 설정 ───────────────────────────── */
    /* 단품 금형별 사이클 배율 — 금형이 무거울수록 택트가 길다 */
    var DIE_CYCLE = { door: 1, hood: 1.18, fender: 1.34, roof: 1.46 };
    function setConfig(cfg) {
      cfg = cfg || {};
      var keys = ['hem', 'pweld', 'pqc', 'biw', 'spot', 'sealer', 'stud', 'inspect', 'hang', 'lineB'];
      var rebuild = false;
      keys.forEach(function (k) { if (!!cfg[k] !== !!STATE.cfg[k]) rebuild = true; });
      var die = cfg.die || 'door';
      if (die !== STATE.cfg.die) rebuild = true;
      /* 택트 단축(spd)은 렌더 구조를 바꾸지 않는다 — 유닛을 다시 스폰하면
         사던 유닛이 순간이동해 보이므로 속도만 갱신한다. */
      keys.forEach(function (k) { STATE.cfg[k] = !!cfg[k]; });
      STATE.cfg.die = DIE_CYCLE[die] ? die : 'door';
      STATE.cfg.dieStop = !!cfg.dieStop;
      STATE.cfg.autozoom = cfg.autozoom !== false;
      STATE.cfg.taktMul = cfg.taktMul || 1;
      if (rebuild) {
        rebuildLanes();
        buildLayer();
      }
    }

    /* ───────────────────────────── 업데이트 ───────────────────────────── */
    function laneSpeed(lane) {
      var dc = lane.id === 'P' ? (DIE_CYCLE[STATE.cfg.die] || 1) : 1;
      return (lane.def.speed || 1.4) / (STATE.cfg.taktMul || 1) / dc;
    }
    function laneCycle(lane) {
      /* 이론값 = 유닛 간격 통과시간 + 가장 긴 스테이션 정지(작업) 시간 */
      var theory = lane.def.gap / laneSpeed(lane);
      var maxD = 0;
      for (var i = 0; i < lane.stations.length; i++) {
        var st = lane.stations[i];
        if (st.active && st.dwell > maxD) maxD = st.dwell;
      }
      theory += maxD;
      return lane.ema ? Math.max(0.6, lane.ema) : theory;
    }

    function updateLane(lane, dt) {
      if (!lane.built) return;
      var cars = lane.cars;
      cars.sort(function (a, b) { return b.x - a.x; });
      var stopped = laneStopped(lane.id);
      /* 라인이 서 있던 구간은 택트 표본에서 뺀다 — 알람·금형 교체로 선 시간이
         사이클에 섞이면 초당 수익·택트가 실제보다 훨씬 느리게 표시된다. */
      if (stopped) lane.wasStopped = true;
      else if (lane.wasStopped) { lane.wasStopped = false; lane.skipIv = true; }
      var i, c;

      for (i = 0; i < cars.length; i++) {
        c = cars[i];
        if (c.done) continue;
        var next = null;
        for (var si = 0; si < lane.stations.length; si++) {
          var st = lane.stations[si];
          if (!st.active || c.served[st.key]) continue;
          if (st.x > c.x - 0.05) { next = st; break; }
        }
        var ahead = cars[i - 1];
        var limit = ahead ? ahead.x - lane.def.gap : 1e9;
        var stopX = next ? next.x : lane.def.exitX;
        var target = Math.min(stopX, limit);
        var speed = laneSpeed(lane);

        /* 스테이션 정지 = 로봇 작업 시간 */
        if (c.dwell > 0 && !stopped) {
          c.dwell -= dt;
          c.nearCell = next || c.nearCell;
          c.working = true;
          c.stage = Math.max(c.stage, stageFor(c.nearCell ? c.nearCell.id : ''));
          if (c.dwell <= 0) {
            c.dwell = 0;
            c.served[c.nearCell ? c.nearCell.key : key] = 1;
            c.nearCell = null; c.working = false;
          }
          continue;
        }

        c.working = false;
        c.moving = false;
        if (!stopped) {
          if (c.x < target - 0.02) {
            c.x = Math.min(target, c.x + speed * dt);
            c.moving = true;
          } else if (next && Math.abs(c.x - next.x) < 0.06) {
            c.served[next.key] = 1;
            c.dwell = next.dwell;
            c.nearCell = next;
            c.working = true;
          }
        }
        if (c.working) continue;

        /* 이동 중 근접 셀 (로봇 팔이 따라가는 구간) */
        c.nearCell = null;
        for (var sj = 0; sj < lane.stations.length; sj++) {
          var stj = lane.stations[sj];
          if (!stj.active) continue;
          if (Math.abs(c.x - stj.x) < 2.2) { c.nearCell = stj; break; }
        }
        c.stage = Math.max(c.stage, stageAt(lane, c.x));

        if (c.x >= lane.def.exitX - 0.06) {
          c.x = lane.def.exitX;
          c.done = true;
          /* 실제 배출 간격을 재서 택트 표시에 쓴다 (이론값 아님) */
          if (lane.lastExit && STATE.clock > lane.lastExit && !lane.skipIv) {
            var iv = STATE.clock - lane.lastExit;
            if (iv > 0.25 && iv < 180) lane.ema = lane.ema ? (lane.ema * 0.65 + iv * 0.35) : iv;
          }
          lane.skipIv = false;
          lane.lastExit = STATE.clock;
          STATE.produced++;
          if (lane.kind === 'biw') STATE.bodies++;
          if (opts.onProduce) { try { opts.onProduce(lane.id, lane.kind); } catch (e) { } }
        }
      }
      for (i = cars.length - 1; i >= 0; i--) if (cars[i].done) cars.splice(i, 1);

      var tail = cars[cars.length - 1];
      if (cars.length < lane.def.max && (!tail || tail.x > lane.def.startX + lane.def.gap)) {
        cars.push({
          x: lane.def.startX, stage: 0, served: {}, dwell: 0, done: false,
          moving: true, nearCell: null, working: false
        });
      }
    }
    var key = '';

    function stageAt(lane, x) {
      var stg = 0;
      for (var i = 0; i < lane.stations.length; i++) {
        var st = lane.stations[i];
        if (!st.active) continue;
        if (x > st.x + 0.55) stg = Math.max(stg, stageFor(st.id));
      }
      return stg;
    }

    function updateRobots(dt) {
      var t = STATE.clock;
      for (var i = 0; i < robots.length; i++) {
        var r = robots[i];
        var cell = r.cell;
        var work = false;
        if (STATE.started && !laneStopped(cell.lane)) {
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

    /* 프레스 램 — 하사점에서 '쿵' (비트 콜백) */
    function updatePress(dt) {
      if (!presses.length) return;
      var beat = false;
      for (var i = 0; i < presses.length; i++) {
        var p = presses[i];
        if (!STATE.started || laneStopped('P')) continue;
        var ph = (STATE.clock * 0.52 + i * 0.3) % 1;
        var down = ph < 0.16 ? ph / 0.16 : (ph < 0.42 ? 1 : Math.max(0, 1 - (ph - 0.42) / 0.58));
        p.y = 1.09 + 0.55 * (1 - down);
        var isDown = down > 0.92;
        if (isDown && !p.wasDown) {
          beat = true;
          var c = p.cell;
          if (c.nearCell && Math.abs(c.nearCell.x - p.x) < 1.6) {
            fx.spark(p.x, 1.0, p.z, 3, { power: 0.5 });
          }
        }
        p.wasDown = isDown;
      }
      if (beat && opts.onBeat) { try { opts.onBeat('press'); } catch (e) { } }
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
      I.ctx = ctx;

      var i, lid;
      var shDL = new I.DL();
      for (lid in lanes) {
        var ln = lanes[lid];
        if (!ln.built) continue;
        for (i = 0; i < ln.cars.length; i++) {
          var c0 = ln.cars[i];
          if (c0.x < ln.def.x0 - 1.4) continue;
          if (ln.kind === 'biw') I.shadow(shDL, c0.x, ln.z, c0.stage >= 1 ? 2.35 : 2.2, 1.15, c0.stage >= 1 ? 0.75 : 0.4);
          else I.shadow(shDL, c0.x, ln.z, 1.35, 0.7, 0.55);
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
      for (lid in lanes) {
        var lane = lanes[lid];
        if (!lane.built) continue;
        for (i = 0; i < lane.cars.length; i++) {
          var c = lane.cars[i];
          if (c.x < lane.def.x0 - 1.4) continue;
          DYN.push({ d: lane.z * 3 + c.x + 2.1, car: c, lane: lane });
        }
      }
      for (i = 0; i < presses.length; i++) {
        var pr = presses[i];
        DYN.push({ d: pr.z * 3 + pr.x + 0.2, press: pr });
      }
      if (STATE.cfg.biw) {
        for (i = 0; i < 4; i++) {
          var bz = LANE.P.z - 0.2 - ((STATE.clock * 0.9 + i * 3.3) % 12.6);
          DYN.push({ d: bz * 3 + -16.9, bridge: bz });
        }
      }
      /* 물류 AGV 2대 + 순찰 작업자 — 정지 화면에서도 공장이 살아 움직인다 */
      for (i = 0; i < 2; i++) {
        var span = 31.0;
        var uu = ((STATE.clock * (i ? -0.85 : 1.1) + i * 14) % span + span) % span;
        var ax = -20.0 + uu;
        DYN.push({ d: (10.4 + (i ? 0.35 : -0.35)) * 3 + ax + 1.2, agv: { x: ax, z: 10.4 + (i ? 0.35 : -0.35), dir: i ? -1 : 1, load: i } });
      }
      var pt2 = (STATE.clock * 0.42) % 2;
      var tri = pt2 < 1 ? pt2 : 2 - pt2;
      var wx = -18.5 + tri * 30.0;
      DYN.push({ d: 9.35 * 3 + wx, worker: { x: wx, z: 9.35, yaw: pt2 < 1 ? 0 : Math.PI, phase: STATE.clock * 6.5 } });
      if (WALK.on) DYN.push({ d: engineer.z * 3 + engineer.x, eng: true });
      DYN.sort(function (a, b) { return a.d - b.d; });

      STATE.calls = 0;
      if (STATE.skipDyn) DYN.length = 0;
      var tmp = new I.DL();
      for (i = 0; i < DYN.length; i++) {
        var o = DYN[i];
        if (o.car) { drawUnit(ctx, o.car, o.lane); continue; }
        if (o.press) {
          tmp.a.length = 0; tmp.img = null;
          A.pressRam(tmp, o.press.x, o.press.z, o.press.y == null ? 1.6 : o.press.y);
          tmp.draw(ctx);
          continue;
        }
        if (o.bridge != null) {
          tmp.a.length = 0; tmp.img = null;
          A.bridgePanel(tmp, -16.9, o.bridge, 3.05);
          tmp.draw(ctx);
          continue;
        }
        if (o.agv) {
          tmp.a.length = 0; tmp.img = null;
          A.agv(tmp, o.agv.x, o.agv.z, o.agv.dir, o.agv.load);
          tmp.draw(ctx);
          STATE.calls += tmp.a.length / 4;
          continue;
        }
        if (o.worker) {
          var wdl = new I.DL();
          A.engineer(wdl, o.worker.x, o.worker.z, o.worker.yaw, o.worker.phase, true);
          wdl.draw(ctx);
          STATE.calls += wdl.a.length / 4;
          continue;
        }
        var dl;
        if (o.eng) { dl = new I.DL(); A.engineer(dl, engineer.x, engineer.z, engineer.yaw, engineer.phase, engineer.moving); }
        else if (o.rb) { dl = new I.DL(); o.rb.draw(dl); }
        else continue;
        dl.draw(ctx);
        STATE.calls += dl.a.length / 4;
      }

      /* 비전 검사 하이라이트 */
      ['A', 'B'].forEach(function (l2) {
        var ln2 = lanes[l2];
        if (!ln2.built) return;
        for (var k = 0; k < ln2.cars.length; k++) {
          var cc = ln2.cars[k];
          if (cc.nearCell && (cc.nearCell.id === 'inspect' || cc.nearCell.id === 'pqc') && Math.abs(cc.x - cc.nearCell.x) < 1.8) {
            var gl = new I.DL();
            gl.push(I.ellipseP(U(cc.x, ln2.z), V(cc.x, 1.05, ln2.z), 2.3 * I.KX, 1.3 * I.KY), I.alpha('#6fe4c0', 0.09));
            gl.draw(ctx);
          }
        }
      });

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

    /* 제품 지오메트리 캐시 */
    var UNIT_CACHE = {}, SKID_DL = null;
    function carDL(stage, lod) {
      var k = stage + '_' + (lod ? 1 : 0);
      if (UNIT_CACHE[k]) return UNIT_CACHE[k];
      var dl = new I.DL();
      A.body(dl, 0, 0, stage, { lod: lod });
      UNIT_CACHE[k] = dl;
      return dl;
    }
    function partDL(stage) {
      var kind = STATE.cfg.die || 'door';
      var k = 'p' + kind + stage;
      if (UNIT_CACHE[k]) return UNIT_CACHE[k];
      var dl = new I.DL();
      A.partUnit(dl, stage, { kind: kind });
      UNIT_CACHE[k] = dl;
      return dl;
    }
    function skidDL() {
      if (!SKID_DL) { SKID_DL = new I.DL(); A.skid(SKID_DL, 0, 0, 0.16); }
      return SKID_DL;
    }
    function drawUnit(ctx, car, lane) {
      var tx = U(car.x, lane.z), ty = V(car.x, 0, lane.z);
      ctx.save();
      ctx.translate(tx, ty);
      if (lane.kind === 'biw') {
        skidDL().draw(ctx);
        if (car.stage >= 1) carDL(car.stage, cam.zoom > 0.7).draw(ctx);
      } else {
        partDL(Math.max(1, car.stage)).draw(ctx);
      }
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
      cam.tx = clamp(cam.tx, -22, 15);
      cam.tz = clamp(cam.tz, -11, 12.6);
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
        if (d < 78 && d < bd) { bd = d; best = c; }
      }
      if (!best) return;
      var cell = cellByKey(best.key);
      if (opts.onCellTap) {
        try {
          opts.onCellTap({ key: best.key, name: best.name, id: best.id, lane: best.lane, alarmed: !!(cell && cell.alarmed) });
        } catch (e) { }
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
      /* 워킹 모드를 벗어난 뒤에 떼도 키가 눌린 채로 남지 않게 항상 초기화 */
      var m = KEYMAP[String(e.key || '').toLowerCase()];
      if (!m) return;
      WALK.keys[m] = 0;
    });
    /* 창 포커스를 잃으면(앱 전환·모달) 눌린 키를 놓친 것으로 보고 비운다. */
    window.addEventListener('blur', function () {
      WALK.keys = {};
      WALK.jsx = 0; WALK.jsy = 0;
    });

    function walkFree(x, z) { return x > -21.4 && x < 13.6 && z > -10.2 && z < 12.8; }

    function stepWalk(dt) {
      if (!isFinite(dt) || dt < 0) dt = 0;
      if (dt > 0.06) dt = 0.06;             /* 백그라운드 복귀·프레임 드랍 시 순간이동 방지 */
      var tx = WALK.joy.x, ty = WALK.joy.y;
      if (WALK.keys.l) tx -= 1;
      if (WALK.keys.r) tx += 1;
      if (WALK.keys.f) ty -= 1;
      if (WALK.keys.b) ty += 1;
      var tm = Math.hypot(tx, ty);
      if (tm > 1) { tx /= tm; ty /= tm; }
      /* 입력을 살짝 평탄화해 pointermove 가 뜨문뜨문 들어와도 이동이 끊겨 보이지 않게 */
      var kk = 1 - Math.exp(-dt * 40);
      WALK.jsx += (tx - WALK.jsx) * kk;
      WALK.jsy += (ty - WALK.jsy) * kk;
      var jx = WALK.jsx, jy = WALK.jsy;
      var mag = Math.hypot(jx, jy);
      if (mag > 1) { jx /= mag; jy /= mag; mag = 1; }
      var sp = 3.6;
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
      var k = best ? best.key : '';
      if (k !== WALK.near) {
        WALK.near = k;
        var cell = best ? cellByKey(k) : null;
        if (opts.onNear) {
          try {
            opts.onNear(best ? { key: best.key, name: best.name, id: best.id, lane: best.lane, alarmed: !!(cell && cell.alarmed) } : null);
          } catch (e) { }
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
        updateLane(lanes.P, dt);
        if (STATE.cfg.biw) updateLane(lanes.A, dt);
        if (STATE.cfg.lineB) updateLane(lanes.B, dt);
        updateRobots(dt);
        updatePress(dt);
      } else {
        updateRobots(0);
        fx.update(Math.min(0.06, raw));
      }
      if (WALK.on) stepWalk(Math.min(0.06, raw));
      if (!WALK.on && now > STATE.followT) {
        /* 자동 추적 대신 기본 구도로 천천히 돌아온다 (구도가 흔들리지 않게) */
        var home = homeView();
        var kk = 1 - Math.exp(-dt * 0.9);
        cam.tx += (home.tx - cam.tx) * kk;
        cam.tz += (home.tz - cam.tz) * kk;
        cam.recalc();
      }
      drawFrame(now);
    }

    /* ───────────────────────────── API ───────────────────────────── */
    function homeView() {
      var wide = cam.w > 900;
      if (STATE.cfg.biw) {
        return { tx: wide ? -4.0 : -7.0, tz: wide ? -1.0 : (STATE.cfg.lineB ? 1.4 : -0.6) };
      }
      return { tx: wide ? -4.0 : -9.2, tz: wide ? 2.0 : (LANE.P.z - 2.2) };
    }
    function defaultView() {
      var h = homeView();
      cam.tx = h.tx; cam.tz = h.tz;
      cam.ty = 1; cam.zoom = 1;
      cam.recalc();
    }

    var api = {
      available: true,
      start: function () { STATE.started = true; STATE.paused = false; },
      setPaused: function (p) { STATE.paused = !!p; },
      setSpeed: function (s) { STATE.speed = s === 2 ? 2 : 1; },
      setConfig: function (cfg) { setConfig(cfg || {}); },
      setAlarm: function (k2) { return setAlarm(k2); },
      setAlarmCode: function (code) { STATE.alarmCode = code || ''; },
      clearAlarm: clearAlarm,
      setDieChange: function (on) { STATE.cfg.dieStop = !!on; },
      resetCycle: function (id) { var l = lanes[id || 'P']; if (l) l.ema = 0; },
      resumeCycle: function (id) {
        var l = lanes[id || 'P'];
        if (l) { l.lastExit = STATE.clock; l.skipIv = true; }
      },
      laneStatus: function () {
        var out = [];
        ['P', 'A', 'B'].forEach(function (id) {
          var l = lanes[id];
          if (!l.built) { out.push({ id: id, built: false }); return; }
          out.push({
            id: id, built: true, stopped: laneStopped(id), cycle: laneCycle(l),
            cars: l.cars.length, alarmed: STATE.alarmLane === id,
            dieStop: id === 'P' && !!STATE.cfg.dieStop
          });
        });
        return out;
      },
      mapState: function () {
        var cells = [], cars = [];
        ['P', 'A', 'B'].forEach(function (id) {
          var l = lanes[id];
          if (!l.built) return;
          l.stations.forEach(function (c) {
            if (!c.active) return;
            cells.push({ x: c.x, z: c.z, lane: id, id: c.id, alarmed: !!c.alarmed });
          });
          l.cars.forEach(function (c) {
            if (c.x >= l.def.x0 - 1.4) cars.push({ x: c.x, z: l.z, biw: l.kind === 'biw' });
          });
        });
        var al = STATE.alarm ? cellByKey(STATE.alarm) : null;
        return {
          cells: cells, cars: cars, view: { x: cam.tx, z: cam.tz },
          alarm: al ? { x: al.x, z: al.z } : null
        };
      },
      lookAt: function (x, z) {
        cam.tx = clamp(x, -22, 15); cam.tz = clamp(z, -11, 12.6);
        cam.recalc(); STATE.followT = performance.now() + 6000;
      },
      cells: laneCells,
      cellInfo: cellInfo,
      /* 실제 시뮬레이션과 같은 처리량 기준 택트(초/개) */
      cycleSeconds: function () {
        var lane = STATE.cfg.biw ? lanes.A : lanes.P;
        return laneCycle(lane);
      },
      partCycle: function () { return laneCycle(lanes.P); },
      bodyCycle: function () { return laneCycle(lanes.A); },
      lineB: function () { return !!STATE.cfg.lineB; },
      focusCell: function (k2) {
        var c = cellByKey(k2);
        if (!c) return false;
        cam.zoom = Math.max(cam.zoom, 1.3);
        cam.tx = c.x; cam.tz = c.z;
        cam.recalc();
        STATE.followT = performance.now() + 7000;
        return true;
      },
      resetView: function () { defaultView(); STATE.followT = 0; },
      zoomIn: function () { cam.zoomBy(1.18); clampCam(); STATE.followT = performance.now() + 5000; },
      zoomOut: function () { cam.zoomBy(0.85); clampCam(); STATE.followT = performance.now() + 5000; },
      setWalk: function (on) {
        on = !!on;
        if (on === WALK.on) return WALK.on;
        WALK.on = on;
        /* 모드를 드나들 때 입력을 비운다 — 눌린 채 남은 방향키·조이스틱 값 때문에
           다시 들어왔을 때 저절로 걷는 현상을 막는다. */
        WALK.keys = {}; WALK.joy.x = 0; WALK.joy.y = 0; WALK.jsx = 0; WALK.jsy = 0; WALK.speed = 0;
        if (on) {
          WALK.x = clamp(cam.tx, -20, 12);
          WALK.z = clamp(cam.tz + 3.2, -9, 11);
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
        var lead = lanes.A.cars[0] ? lanes.A.cars[0].x : (lanes.P.cars[0] ? lanes.P.cars[0].x : 0);
        return {
          calls: STATE.calls, tris: STATE.calls * 2, produced: STATE.produced,
          bodies: STATE.bodies, laneT: 0, total: api.cycleSeconds(), x: lead
        };
      },
      simStep: function (sec) {
        var left = Math.min(2400, +sec || 0);
        while (left > 0) {
          var d = Math.min(0.05, left); left -= d;
          if (STATE.started && !STATE.paused) {
            STATE.clock += d;
            updateLane(lanes.P, d);
            if (STATE.cfg.biw) updateLane(lanes.A, d);
            if (STATE.cfg.lineB) updateLane(lanes.B, d);
            updateRobots(d);
            updatePress(d);
          }
        }
        return STATE.produced;
      },
      resize: resize,
      _demoCar: function (x, stage) {
        lanes.A.cars.length = 0;
        lanes.A.cars.push({ x: x, stage: stage == null ? 3 : stage, served: {}, dwell: 0, done: false, nearCell: null });
      },
      destroy: function () { running = false; cancelAnimationFrame(raf); },
      _flags: function (a, b) { STATE.skipLayer = !!a; STATE.skipDyn = !!b; },
      _cars: function () {
        return lanes.P.cars.concat(lanes.A.cars).map(function (c) {
          return { x: Math.round(c.x * 10) / 10, stage: c.stage, at: c.nearCell ? c.nearCell.id : null };
        });
      },
      debug: function () {
        return {
          laneP: lanes.P.cars.length, laneA: lanes.A.cars.length, laneB: lanes.B.cars.length,
          robots: robots.length, statics: ENV.length + LANE_ST.length,
          w: cam.w, h: cam.h, zoom: cam.zoom, s: cam.s, biw: !!STATE.cfg.biw
        };
      }
    };

    resize();
    buildLayer();
    buildEnv();
    rebuildLanes();
    buildLayer();
    defaultView();
    requestAnimationFrame(frame);
    return api;
  }

  window.SF3D = { available: true, create: create, version: '2.1' };
})();
