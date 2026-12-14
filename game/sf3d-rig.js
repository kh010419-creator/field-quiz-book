/* =============================================================================
   SMART FACTORY TYCOON v3.0 — 리깅(6축 로봇 · 작업자 · 판넬 · 지그)
   ============================================================================= */
(function () {
  'use strict';
  var L = window.SFL, T = window.THREE;

  var PT = {
    paintYellow: 0xe8b31c,
    paintOrange: 0xd8551b
  };

  /* ───────────────────────── 6축 로봇 ───────────────────────── */
  /*  base → J1(Y) → J2(Z) → J3(Z) → J4(X) → J5(Z) → J6(X) → 공구
      모든 링크는 +X 방향으로 뻗는다.  */
  L.robot = function (opt) {
    opt = opt || {};
    var kind = opt.kind || 'spot';
    var main = opt.main || L.mat(kind === 'pick' ? 'paintOrange' : kind === 'sealer' ? 'paintWhite' : kind === 'stud' ? 'steelDark' : 'paintYellow');
    var g = new T.Group();
    var cIron = L.mat('castIron'), cDark = L.mat('blackOxide');

    function grp(parent, x, y, z) {
      var o = new T.Group();
      o.position.set(x || 0, y || 0, z || 0);
      parent.add(o);
      return o;
    }
    function addM(parent, mesh) { parent.add(mesh); return mesh; }
    function conduit(parent, pts, r) {
      var m = L.mesh(L.tube(pts, r || 0.026, 26, 7), L.mat('conduitMat'));
      m.castShadow = true;
      parent.add(m);
      return m;
    }

    /* ── 바닥 플레이트 + 주물 페데스탈 ── */
    var base = grp(g, 0, 0, 0);
    addM(base, L.cylMesh(0.62, 0.66, 0.06, cIron, [0, 0.03, 0], null, 24));
    addM(base, L.cylMesh(0.46, 0.52, 0.10, cIron, [0, 0.10, 0], null, 8));
    addM(base, L.cylMesh(0.36, 0.44, 0.40, cIron, [0, 0.33, 0], null, 8));
    addM(base, L.cylMesh(0.34, 0.36, 0.06, cIron, [0, 0.55, 0], null, 8));
    /* 주물 리브 */
    for (var i = 0; i < 4; i++) {
      var a = i / 4 * Math.PI * 2 + Math.PI / 8;
      addM(base, L.box(0.06, 0.32, 0.10, 0.02, cIron,
        [Math.cos(a) * 0.40, 0.30, Math.sin(a) * 0.40], [0, -a, 0]));
    }
    L.bolts(base, 8, 0.56, 0.065, L.mat('steelDark'), 0.03);
    /* 케이블 그랜드 · 접지선 */
    addM(base, L.cylMesh(0.05, 0.05, 0.14, cDark, [0.30, 0.12, 0.30], [0, 0, 0], 10));

    /* ── J1 회전 베이스 ── */
    var j1 = grp(base, 0, 0.58, 0);
    var b1 = grp(j1, 0, 0, 0);
    addM(b1, L.cylMesh(0.30, 0.34, 0.10, cIron, [0, 0.05, 0], null, 12));
    addM(b1, L.box(0.46, 0.38, 0.56, 0.09, main, [0, 0.29, 0]));
    addM(b1, L.box(0.26, 0.18, 0.40, 0.05, main, [-0.20, 0.42, 0]));
    /* J2 서보 모터 하우징 (뒤쪽) */
    addM(b1, L.mesh(L.cyl(0.17, 0.17, 0.44, 18), cIron, [-0.20, 0.34, 0], [Math.PI / 2, 0, 0]));
    addM(b1, L.cylMesh(0.10, 0.10, 0.06, L.mat('steelDark'), [-0.20, 0.34, 0.24], [Math.PI / 2, 0, 0], 14));
    addM(b1, L.cylMesh(0.10, 0.10, 0.06, L.mat('steelDark'), [-0.20, 0.34, -0.24], [Math.PI / 2, 0, 0], 14));
    /* 브레이크 커버 · 명판 */
    addM(b1, L.box(0.02, 0.14, 0.20, 0.01, L.mat('steel'), [-0.03, 0.34, 0.315]));
    L.mergeRigidColored(b1);

    /* 백 케이블 (J1 뒤 → 베이스) */
    conduit(b1, [[-0.20, 0.22, 0.20], [-0.30, 0.10, 0.26], [-0.34, -0.20, 0.30], [-0.30, -0.42, 0.26]], 0.032);

    /* ── J2 (어깨) ── */
    var j2 = grp(j1, 0.10, 0.26, 0);
    var b2 = grp(j2, 0, 0, 0);
    addM(b2, L.mesh(L.cyl(0.185, 0.185, 0.50, 20), cIron, [0, 0, 0], [Math.PI / 2, 0, 0]));
    addM(b2, L.cylMesh(0.11, 0.11, 0.08, L.mat('steelDark'), [0, 0, 0.28], [Math.PI / 2, 0, 0], 16));
    /* 하완 (테이퍼) */
    addM(b2, L.box(0.95, 0.26, 0.30, 0.09, main, [0.52, 0, 0]));
    addM(b2, L.box(0.30, 0.22, 0.24, 0.07, main, [0.12, 0, 0]));
    addM(b2, L.box(0.16, 0.30, 0.26, 0.06, main, [0.96, 0, 0]));
    /* 판넬 이음매 · 볼트 라인 (도장면이 한 덩어리로 보이지 않게) */
    addM(b2, L.box(0.008, 0.24, 0.008, 0.002, cDark, [0.36, 0, 0.152]));
    addM(b2, L.box(0.008, 0.24, 0.008, 0.002, cDark, [0.68, 0, 0.152]));
    addM(b2, L.box(0.008, 0.24, 0.008, 0.002, cDark, [0.36, 0, -0.152]));
    addM(b2, L.box(0.008, 0.24, 0.008, 0.002, cDark, [0.68, 0, -0.152]));
    for (var sb = 0; sb < 4; sb++) {
      addM(b2, L.cylMesh(0.012, 0.012, 0.012, L.mat('steel'), [0.30 + sb * 0.16, 0.115, 0], null, 6));
    }
    /* 감속기 커버 */
    addM(b2, L.cylMesh(0.12, 0.12, 0.06, L.mat('steelDark'), [0.98, 0, 0.16], [Math.PI / 2, 0, 0], 14));
    L.mergeRigidColored(b2);
    conduit(b2, [[0.14, 0.12, 0.13], [0.42, 0.20, 0.15], [0.72, 0.16, 0.14], [0.90, 0.06, 0.12]], 0.028);

    /* ── J3 (엘보) ── */
    var j3 = grp(j2, 0.99, 0, 0);
    var b3 = grp(j3, 0, 0, 0);
    addM(b3, L.mesh(L.cyl(0.145, 0.145, 0.36, 18), cIron, [0, 0, 0], [Math.PI / 2, 0, 0]));
    addM(b3, L.box(0.80, 0.20, 0.24, 0.07, main, [0.42, 0, 0]));
    addM(b3, L.box(0.20, 0.24, 0.26, 0.06, main, [0.04, 0, 0]));
    addM(b3, L.cylMesh(0.095, 0.095, 0.07, L.mat('steelDark'), [0.84, 0, 0.15], [Math.PI / 2, 0, 0], 12));
    /* 용접 변압기 (스폿) */
    if (kind === 'spot') {
      addM(b3, L.box(0.30, 0.16, 0.20, 0.03, cDark, [0.34, 0.17, 0]));
      addM(b3, L.box(0.24, 0.03, 0.16, 0.01, L.mat('steel'), [0.34, 0.26, 0]));
    }
    L.mergeRigidColored(b3);
    conduit(b3, [[0.10, 0.10, 0.11], [0.34, 0.16, 0.12], [0.58, 0.12, 0.11], [0.74, 0.04, 0.09]], 0.024);

    /* ── J4 / J5 / J6 손목 ── */
    var j4 = grp(j3, 0.84, 0, 0);
    var b4 = grp(j4, 0, 0, 0);
    addM(b4, L.mesh(L.cyl(0.10, 0.10, 0.24, 16), main, [0.12, 0, 0], [0, 0, Math.PI / 2]));
    addM(b4, L.cylMesh(0.078, 0.078, 0.05, L.mat('steelDark'), [0.22, 0, 0], [0, 0, Math.PI / 2], 14));
    L.mergeRigidColored(b4);

    var j5 = grp(j4, 0.26, 0, 0);
    var b5 = grp(j5, 0, 0, 0);
    addM(b5, L.box(0.16, 0.17, 0.17, 0.045, cIron, [0.04, 0, 0]));
    addM(b5, L.cylMesh(0.085, 0.085, 0.20, main, [0.04, 0, 0], [0, 0, Math.PI / 2], 14));
    L.mergeRigidColored(b5);

    var j6 = grp(j5, 0.17, 0, 0);
    var b6 = grp(j6, 0, 0, 0);
    addM(b6, L.cylMesh(0.075, 0.075, 0.06, L.mat('steel'), [0.02, 0, 0], [0, 0, Math.PI / 2], 16));
    addM(b6, L.cylMesh(0.05, 0.05, 0.03, L.mat('steelDark'), [0.06, 0, 0], [0, 0, Math.PI / 2], 12));
    /* 공구 */
    var toolTip = 0.40;
    if (kind === 'spot') {
      addM(b6, L.box(0.10, 0.14, 0.14, 0.02, cDark, [0.10, 0, 0]));
      addM(b6, L.box(0.20, 0.07, 0.09, 0.02, L.mat('steelDark'), [0.22, 0, 0]));
      /* C 프레임 */
      addM(b6, L.box(0.09, 0.30, 0.10, 0.02, cDark, [0.30, 0.14, 0]));
      addM(b6, L.box(0.09, 0.30, 0.10, 0.02, cDark, [0.30, -0.14, 0]));
      addM(b6, L.box(0.10, 0.08, 0.10, 0.02, cDark, [0.30, 0.29, 0]));
      addM(b6, L.box(0.10, 0.08, 0.10, 0.02, cDark, [0.30, -0.29, 0]));
      /* 전극 팁 (동) */
      addM(b6, L.cylMesh(0.026, 0.040, 0.13, L.mat('copper'), [0.30, 0.215, 0], [0, 0, 0], 10));
      addM(b6, L.cylMesh(0.026, 0.040, 0.13, L.mat('copper'), [0.30, -0.215, 0], [0, 0, 0], 10));
      addM(b6, L.cylMesh(0.018, 0.018, 0.04, L.mat('copperHot'), [0.30, 0.135, 0], [0, 0, 0], 8));
      addM(b6, L.cylMesh(0.018, 0.018, 0.04, L.mat('copperHot'), [0.30, -0.135, 0], [0, 0, 0], 8));
      toolTip = 0.31;
    } else if (kind === 'pick') {
      addM(b6, L.box(0.14, 0.16, 0.16, 0.02, cDark, [0.10, 0, 0]));
      /* 진공 그리퍼 프레임 */
      addM(b6, L.box(0.30, 0.07, 0.52, 0.02, L.mat('aluminum'), [0.26, 0, 0]));
      addM(b6, L.box(0.26, 0.06, 0.06, 0.02, L.mat('aluminum'), [0.30, 0, 0.22]));
      addM(b6, L.box(0.26, 0.06, 0.06, 0.02, L.mat('aluminum'), [0.30, 0, -0.22]));
      for (var cx = 0; cx < 3; cx++) {
        for (var cz = 0; cz < 2; cz++) {
          var px = 0.18 + cx * 0.12, pz = cz ? 0.20 : -0.20;
          addM(b6, L.cylMesh(0.012, 0.012, 0.09, L.mat('steel'), [px, -0.07, pz], [0, 0, 0], 8));
          addM(b6, L.cylMesh(0.042, 0.030, 0.05, L.mat('rubber'), [px, -0.13, pz], [0, 0, 0], 10));
          addM(b6, L.cylMesh(0.008, 0.008, 0.06, L.mat('hoseBlue'), [px + 0.03, -0.03, pz], [0, 0, 0], 6));
        }
      }
      toolTip = 0.42;
    } else if (kind === 'sealer') {
      addM(b6, L.box(0.12, 0.13, 0.13, 0.02, cDark, [0.08, 0, 0]));
      addM(b6, L.cylMesh(0.05, 0.055, 0.16, L.mat('steelDark'), [0.20, 0, 0], [0, 0, Math.PI / 2], 12));
      addM(b6, L.cylMesh(0.016, 0.010, 0.12, L.mat('steel'), [0.32, 0, 0], [0, 0, Math.PI / 2], 8));
      conduit(b6, [[0.02, 0.06, 0.06], [-0.02, 0.14, 0.10], [-0.10, 0.10, 0.14]], 0.020);
      toolTip = 0.36;
    } else {
      /* stud gun */
      addM(b6, L.box(0.12, 0.12, 0.12, 0.02, cDark, [0.08, 0, 0]));
      addM(b6, L.cylMesh(0.045, 0.045, 0.24, L.mat('steelDark'), [0.22, 0, 0], [0, 0, Math.PI / 2], 12));
      addM(b6, L.cylMesh(0.012, 0.012, 0.06, L.mat('copper'), [0.35, 0, 0], [0, 0, Math.PI / 2], 8));
      conduit(b6, [[0.02, 0.05, 0.05], [-0.04, 0.12, 0.10], [-0.12, 0.08, 0.12]], 0.018);
      toolTip = 0.38;
    }
    L.mergeRigidColored(b6);

    /* 관절 마커 (충돌·IK 계산용) */
    function marker(parent, x, y, z) {
      var o = new T.Object3D(); o.position.set(x, y, z); parent.add(o); return o;
    }
    var mk = {
      shoulder: marker(j2, 0, 0, 0),
      elbow: marker(j3, 0, 0, 0),
      wrist: marker(j4, 0, 0, 0),
      wrist2: marker(j5, 0, 0, 0),
      flange: marker(j6, 0, 0, 0),
      tip: marker(j6, toolTip, 0, 0)
    };

    g.rotation.y = opt.yaw || 0;
    g.position.set(opt.x || 0, 0, opt.z || 0);
    g.userData.keep = true;

    var robot = {
      group: g, joints: [j1, j2, j3, j4, j5, j6], markers: mk,
      kind: kind, pose: [0, 0, 0, 0, 0, 0],
      limits: [
        [-2.97, 2.97], [-1.20, 1.74], [-2.79, 1.22],
        [-3.32, 3.32], [-2.09, 2.09], [-6.28, 6.28]
      ],
      tipLen: toolTip,
      setPose: function (p) {
        for (var i = 0; i < 6; i++) {
          var v = L.clamp(p[i], robot.limits[i][0], robot.limits[i][1]);
          robot.pose[i] = v;
          robot.joints[i].rotation.set(0, 0, 0);
          if (i === 0) robot.joints[0].rotation.y = v;
          else if (i === 3 || i === 5) robot.joints[i].rotation.x = v;
          else robot.joints[i].rotation.z = v;
        }
        g.updateMatrixWorld(true);
        return robot;
      },
      tipWorld: function (out) {
        g.updateMatrixWorld(true);
        return mk.tip.getWorldPosition(out || robot._v || (robot._v = new T.Vector3()));
      },
      pointsWorld: function (out) {
        g.updateMatrixWorld(true);
        var o = out || [];
        ['shoulder', 'elbow', 'wrist', 'wrist2', 'flange', 'tip'].forEach(function (k, i) {
          o[i] = o[i] || new T.Vector3();
          mk[k].getWorldPosition(o[i]);
        });
        return o;
      }
    };
    /* 안전 표찰 */
    var tagMat = new T.MeshBasicMaterial({
      map: L.labelTex('6-AXIS', { w: 128, h: 64, size: 26, color: '#f4d24a' }), transparent: true
    });
    var tag = new T.Mesh(new T.PlaneGeometry(0.16, 0.08), tagMat);
    tag.position.set(-0.06, 0.36, 0.312); b1.add(tag);
    return robot;
  };

  /* ───────────────────────── 판넬 형상 ───────────────────────── */
  function roundedRect(shape, x, y, w, h, r) {
    shape.moveTo(x + r, y);
    shape.lineTo(x + w - r, y);
    shape.quadraticCurveTo(x + w, y, x + w, y + r);
    shape.lineTo(x + w, y + h - r);
    shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    shape.lineTo(x + r, y + h);
    shape.quadraticCurveTo(x, y + h, x, y + h - r);
    shape.lineTo(x, y + r);
    shape.quadraticCurveTo(x, y, x + r, y);
    return shape;
  }

  /* 차문 아우터 판넬 — 눌러 찍은 형상(리브·벨트라인) 포함, XZ 평면에 눕힌다 */
  L.panelGeo = function (type) {
    type = type || 'door';
    var g;
    if (type === 'door') {
      var w = 1.12, h = 1.30, t = 0.035;
      var s = new T.Shape();
      roundedRect(s, -w / 2, -h / 2, w, h, 0.10);
      var hole = new T.Path();
      roundedRect(hole, -0.40, 0.14, 0.80, 0.40, 0.08);
      s.holes.push(hole);
      g = new T.ExtrudeGeometry(s, {
        depth: t, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008,
        bevelSegments: 2, curveSegments: 10, steps: 1
      });
      g.rotateX(-Math.PI / 2);
      g.center();
    } else {
      /* 후드/루프 등 대형 판넬 */
      var w2 = 1.55, h2 = 1.75;
      var s2 = new T.Shape();
      roundedRect(s2, -w2 / 2, -h2 / 2, w2, h2, 0.28);
      g = new T.ExtrudeGeometry(s2, {
        depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012,
        bevelSegments: 2, curveSegments: 12, steps: 1
      });
      g.rotateX(-Math.PI / 2);
      g.center();
    }
    return g;
  };

  /* 판넬 한 장 (지그에 물린 상태) */
  L.panel = function (opt) {
    opt = opt || {};
    var g = new T.Group();
    var mat = L.mat('panel');
    var m = new T.Mesh(L.panelGeo(opt.type), mat);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    /* 벨트라인 리브 */
    var rib = L.box(1.04, 0.03, 0.035, 0.012, L.mat('panelDark'), [0, 0.045, 0.10]);
    g.add(rib);
    var rib2 = L.box(0.98, 0.028, 0.03, 0.012, L.mat('panelDark'), [0, 0.03, -0.42]);
    g.add(rib2);
    return g;
  };

  /* ───────────────────────── 지그 (도어/BIW 정밀 지그) — v3.2 주물 베이스 + 클램프 유닛 ───────────────────────── */
  L.jig = function (opt) {
    opt = opt || {};
    var g = new T.Group();
    var yellow = L.mat('safetyYellow'), steel = L.mat('steelDark'), plate = L.mat('steel'), iron = L.mat('castIron');
    var al = L.mat('aluminum'), blk = L.mat('blackOxide');
    var W = opt.w || 2.5, D = opt.d || 1.6;

    /* 주물 베이스 (테이퍼 + 리브 + 앵커) */
    g.add(L.box(W + 0.30, 0.08, D + 0.30, 0.05, iron, [0, 0.04, 0]));
    g.add(L.box(W + 0.10, 0.12, D + 0.10, 0.06, iron, [0, 0.14, 0]));
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        g.add(L.box(0.26, 0.12, 0.26, 0.03, iron, [sx * (W / 2 - 0.02), 0.06, sz * (D / 2 - 0.02)]));
        g.add(L.cylMesh(0.045, 0.045, 0.05, plate, [sx * (W / 2 - 0.02), 0.14, sz * (D / 2 - 0.02)], null, 6));
        /* 코너 거셋 */
        g.add(L.box(0.30, 0.34, 0.06, 0.02, iron, [sx * (W / 2 - 0.20), 0.34, sz * (D / 2 - 0.16)], [0, 0, sx * 0.35]));
      });
    });
    /* 다리 4개 + 레벨링 패드 + 크로스 브레이스 */
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p) {
      var lx = p[0] * (W / 2 - 0.14), lz = p[1] * (D / 2 - 0.14);
      g.add(L.box(0.13, 0.42, 0.13, 0.02, steel, [lx, 0.36, lz]));
      g.add(L.cylMesh(0.075, 0.075, 0.09, blk, [lx, 0.21, lz], null, 10));
      g.add(L.cylMesh(0.09, 0.09, 0.03, plate, [lx, 0.17, lz], null, 10));
      g.add(L.cylMesh(0.018, 0.018, 0.03, plate, [lx, 0.46, lz + 0.075], [Math.PI / 2, 0, 0], 6));
    });
    [-1, 1].forEach(function (sz) {
      g.add(L.box(W - 0.30, 0.07, 0.07, 0.01, steel, [0, 0.30, sz * (D / 2 - 0.14)]));
    });
    [-1, 1].forEach(function (sx) {
      g.add(L.box(0.07, 0.07, D - 0.30, 0.01, steel, [sx * (W / 2 - 0.14), 0.30, 0]));
    });
    /* 상부 프레임 (사각관 2단) */
    [-1, 1].forEach(function (sz) {
      g.add(L.box(W, 0.14, 0.14, 0.03, steel, [0, 0.55, sz * D / 2]));
      g.add(L.box(W - 0.18, 0.09, 0.10, 0.02, al, [0, 0.65, sz * (D / 2 - 0.10)]));
    });
    [-1, 1].forEach(function (sx) {
      g.add(L.box(0.14, 0.14, D, 0.03, steel, [sx * W / 2, 0.55, 0]));
    });
    /* 공구판 (T홈) */
    g.add(L.box(W - 0.34, 0.05, D - 0.42, 0.02, al, [0, 0.69, 0]));
    for (var ts = 0; ts < 5; ts++) {
      g.add(L.box(W - 0.44, 0.012, 0.045, 0.004, blk, [0, 0.717, -0.32 + ts * 0.16]));
    }
    /* 판넬 받침 패드 · 로케이팅 핀 + 부시 */
    g.add(L.box(W - 0.56, 0.05, D - 0.58, 0.02, L.mat('panelDark'), [0, 0.735, 0]));
    for (var i = 0; i < 4; i++) {
      var px = (i % 2 ? 1 : -1) * (W / 2 - 0.52), pz = (i < 2 ? 1 : -1) * (D / 2 - 0.46);
      g.add(L.cylMesh(0.055, 0.055, 0.05, iron, [px, 0.73, pz], null, 12));
      g.add(L.cylMesh(0.026, 0.030, 0.12, al, [px, 0.79, pz], null, 10));
      g.add(L.cylMesh(0.034, 0.034, 0.02, steel, [px, 0.855, pz], null, 10));
    }
    /* 벨트라인 받침 (판넬 하중) */
    [-0.34, 0.34].forEach(function (bx) {
      g.add(L.box(0.10, 0.05, D - 0.86, 0.02, L.mat('rubber'), [bx, 0.76, 0]));
    });

    /* 클램프 유닛 4개 (토글 + 공압 실린더 + 호스 + 손잡이) */
    var cl = [];
    [[-W / 2 + 0.34, -D / 2 + 0.12], [W / 2 - 0.34, -D / 2 + 0.12],
     [-W / 2 + 0.34, D / 2 - 0.12], [W / 2 - 0.34, D / 2 - 0.12]].forEach(function (p) {
      var inz = -Math.sign(p[1]);
      g.add(L.box(0.16, 0.10, 0.22, 0.02, iron, [p[0], 0.755, p[1]]));
      g.add(L.box(0.11, 0.36, 0.13, 0.02, steel, [p[0], 0.95, p[1]]));
      g.add(L.box(0.20, 0.16, 0.20, 0.02, iron, [p[0], 1.16, p[1]]));
      /* 클램프 암 + 패드 */
      var arm = L.box(0.07, 0.05, 0.36, 0.02, yellow, [p[0], 1.06, p[1] + inz * 0.17]);
      g.add(arm); cl.push(arm);
      g.add(L.cylMesh(0.04, 0.04, 0.05, L.mat('rubber'), [p[0], 1.03, p[1] + inz * 0.34], null, 10));
      /* 토글 링크 */
      g.add(L.mesh(L.tube([[p[0] + 0.06, 1.14, p[1]], [p[0] + 0.10, 1.10, p[1] + inz * 0.10], [p[0] + 0.03, 1.06, p[1] + inz * 0.16]], 0.014, 10, 5), steel));
      /* 손잡이 */
      g.add(L.cylMesh(0.018, 0.018, 0.16, steel, [p[0] + 0.09, 1.12, p[1] - inz * 0.04], [0, 0, -0.5], 8));
      g.add(L.cylMesh(0.032, 0.032, 0.10, blk, [p[0] + 0.15, 1.05, p[1] - inz * 0.07], [0, 0, -0.5], 10));
      /* 공압 실린더 */
      g.add(L.cylMesh(0.05, 0.05, 0.26, plate, [p[0] - Math.sign(p[0]) * 0.07, 0.90, p[1]], null, 12));
      g.add(L.cylMesh(0.018, 0.018, 0.16, L.mat('hoseBlue'), [p[0] - Math.sign(p[0]) * 0.07, 0.76, p[1] + 0.06], null, 8));
    });
    /* 공압 매니폴드 · 배관 (지그 옆) */
    g.add(L.box(0.16, 0.30, 0.34, 0.03, blk, [W / 2 + 0.20, 0.72, -D / 2 + 0.30]));
    g.add(L.cylMesh(0.05, 0.05, 0.10, L.mat('red'), [W / 2 + 0.20, 0.90, -D / 2 + 0.30], null, 10));
    g.add(L.mesh(L.tube([[W / 2 + 0.20, 0.62, -D / 2 + 0.30], [W / 2 + 0.14, 0.50, -D / 2 + 0.44], [W / 2 + 0.02, 0.44, -D / 2 + 0.52]], 0.026, 12, 5), L.mat('hoseBlue')));
    /* 지그 ID 명판 */
    var tag = new T.Mesh(new T.PlaneGeometry(0.34, 0.12), new T.MeshBasicMaterial({
      map: L.labelTex(opt.tag || 'JIG-A02', { w: 384, h: 128, size: 54, color: '#d7e4f4', bg: '#111820', border: '#41587a' }), transparent: false
    }));
    tag.position.set(-W / 2 + 0.42, 0.62, D / 2 + 0.075);
    g.add(tag);
    /* 센서 브래킷 (판넬 유무 확인) */
    g.add(L.box(0.06, 0.10, 0.06, 0.01, steel, [W / 2 - 0.50, 0.86, D / 2 - 0.30]));
    g.add(L.cylMesh(0.022, 0.022, 0.05, L.mat('amber'), [W / 2 - 0.50, 0.92, D / 2 - 0.30], [Math.PI / 2, 0, 0], 10));

    return { group: g, panelY: 0.80, clamps: cl };
  };



  /* ───────────────────────── 작업자(사람) ───────────────────────── */
  L.worker = function (opt) {
    opt = opt || {};
    var g = new T.Group();
    var skin = L.mat('skin'), vest = L.mat(opt.vest === 'blue' ? 'vestBlue' : 'vestOrange');
    var denim = L.mat('denim'), boot = L.mat('boot'), helmet = L.mat(opt.helmet || 'safetyYellow');
    var band = L.mat('reflective');

    var hips = new T.Group(); hips.position.y = 0.92; g.add(hips);
    hips.add(L.box(0.30, 0.20, 0.20, 0.05, denim, [0, 0, 0]));

    /* 다리 */
    function leg(sx) {
      var hip = new T.Group(); hip.position.set(sx * 0.10, -0.02, 0); hips.add(hip);
      hip.add(L.mesh(L.cyl(0.075, 0.062, 0.42, 12), denim, [0, -0.21, 0]));
      var knee = new T.Group(); knee.position.set(0, -0.42, 0); hip.add(knee);
      knee.add(L.mesh(L.cyl(0.060, 0.050, 0.40, 12), denim, [0, -0.20, 0]));
      var foot = new T.Group(); foot.position.set(0, -0.40, 0); knee.add(foot);
      foot.add(L.box(0.11, 0.09, 0.26, 0.035, boot, [0, -0.03, 0.05]));
      foot.add(L.box(0.115, 0.035, 0.20, 0.01, L.mat('rubber'), [0, -0.075, 0.04]));
      return { hip: hip, knee: knee, foot: foot };
    }
    var legL = leg(-1), legR = leg(1);

    /* 상체 */
    var torso = new T.Group(); torso.position.set(0, 0.10, 0); hips.add(torso);
    torso.add(L.box(0.34, 0.50, 0.23, 0.06, vest, [0, 0.27, 0]));
    /* 반사 밴드 */
    torso.add(L.box(0.355, 0.032, 0.245, 0.01, band, [0, 0.35, 0]));
    torso.add(L.box(0.355, 0.032, 0.245, 0.01, band, [0, 0.23, 0]));
    /* 어깨 스트랩 (앞면만) */
    torso.add(L.box(0.045, 0.30, 0.014, 0.006, band, [-0.095, 0.40, 0.121]));
    torso.add(L.box(0.045, 0.30, 0.014, 0.006, band, [0.095, 0.40, 0.121]));
    /* 어깨 */
    var shL = new T.Group(); shL.position.set(-0.20, 0.44, 0); torso.add(shL);
    var shR = new T.Group(); shR.position.set(0.20, 0.44, 0); torso.add(shR);
    function arm(sh, sx) {
      sh.add(L.mesh(L.cyl(0.056, 0.05, 0.30, 10), vest, [0, -0.15, 0]));
      var elb = new T.Group(); elb.position.set(0, -0.30, 0); sh.add(elb);
      elb.add(L.mesh(L.cyl(0.048, 0.042, 0.28, 10), skin, [0, -0.14, 0]));
      elb.add(L.box(0.075, 0.10, 0.06, 0.025, L.mat('boot'), [0, -0.30, 0]));
      return { sh: sh, elb: elb };
    }
    var armL = arm(shL, -1), armR = arm(shR, 1);

    /* 목 · 머리 · 안전모 */
    var head = new T.Group(); head.position.set(0, 0.56, 0); torso.add(head);
    head.add(L.mesh(L.cyl(0.05, 0.055, 0.08, 10), skin, [0, 0.01, 0]));
    head.add(L.mesh(L.sphere(0.108, 18, 14), skin, [0, 0.13, 0]));
    /* 얼굴 */
    head.add(L.box(0.035, 0.014, 0.012, 0.006, L.mat('hair'), [-0.035, 0.15, 0.10]));
    head.add(L.box(0.035, 0.014, 0.012, 0.006, L.mat('hair'), [0.035, 0.15, 0.10]));
    head.add(L.box(0.055, 0.012, 0.012, 0.005, L.mat('hair'), [0, 0.095, 0.10]));
    /* 안전모 */
    var dome = new T.Mesh(new T.SphereGeometry(0.138, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54), helmet);
    dome.position.set(0, 0.135, 0); dome.scale.set(1, 0.92, 1.06);
    dome.castShadow = true; head.add(dome);
    head.add(L.mesh(L.cyl(0.165, 0.175, 0.024, 22), helmet, [0, 0.155, 0.008], [0.08, 0, 0]));
    head.add(L.box(0.032, 0.045, 0.27, 0.014, helmet, [0, 0.252, 0]));
    /* 두건/목 보호 */
    head.add(L.mesh(L.cyl(0.075, 0.09, 0.07, 12), L.mat('denim'), [0, 0.02, 0]));

    g.userData.parts = { hips: hips, torso: torso, head: head, legL: legL, legR: legR, armL: armL, armR: armR };
    /* 발밑 접지 그림자 — 사람이 바닥에 딛고 서 있게 */
    g.add(L.shadowDecal(0.66, 0.56, 0.5));
    var ph = 0;
    g.userData.walk = function (t, moving, speed) {
      var p = g.userData.parts;
      var amp = moving ? 0.55 : 0.06;
      var sw = Math.sin(t * 7.4) * amp;
      p.legL.hip.rotation.x = sw;
      p.legR.hip.rotation.x = -sw;
      p.legL.knee.rotation.x = Math.max(0, -Math.sin(t * 7.4 - 0.9)) * 0.85 * (moving ? 1 : 0.15);
      p.legR.knee.rotation.x = Math.max(0, -Math.sin(t * 7.4 - 0.9 + Math.PI)) * 0.85 * (moving ? 1 : 0.15);
      p.legL.foot.rotation.x = -sw * 0.35;
      p.legR.foot.rotation.x = sw * 0.35;
      p.armL.sh.rotation.x = -sw * 0.7;
      p.armR.sh.rotation.x = sw * 0.7;
      p.armL.elb.rotation.x = -0.18 - Math.max(0, sw) * 0.5;
      p.armR.elb.rotation.x = -0.18 - Math.max(0, -sw) * 0.5;
      p.armL.sh.rotation.z = 0.06; p.armR.sh.rotation.z = -0.06;
      p.hips.position.y = 0.92 + (moving ? Math.abs(Math.sin(t * 7.4)) * 0.022 : Math.sin(t * 1.6) * 0.006);
      p.torso.rotation.z = (moving ? Math.sin(t * 7.4) * 0.03 : 0) + Math.sin(t * 0.7) * 0.01;
      if (!moving) {
        p.head.rotation.y = Math.sin(t * 0.5) * 0.22;
        p.torso.rotation.x = Math.sin(t * 1.2) * 0.012;
      } else {
        p.head.rotation.y = Math.sin(t * 0.8) * 0.05;
        p.torso.rotation.x = 0.04;
      }
    };
    /* 이름표 (실명 금지) */
    var nm = opt.name || '';
    if (nm) {
      var pl = new T.Mesh(new T.PlaneGeometry(0.14, 0.055), new T.MeshBasicMaterial({
        map: L.labelTex(nm, { w: 128, h: 48, size: 26, bg: '#0e1a28', color: '#cfe6ff' }), transparent: true
      }));
      pl.position.set(0.09, 0.30, 0.122); torso.add(pl);
    }
    g.traverse(function (o) {
      if (o.isMesh && (!o.material || !o.material.transparent)) { o.castShadow = true; o.receiveShadow = true; }
    });
    return g;
  };

  /* ───────────────────────── BIW 차체 ───────────────────────── */
  L.carBody = function (opt) {
    opt = opt || {};
    var g = new T.Group();
    var white = L.mat('panel'), dark = L.mat('panelDark');
    /* 플로어 팬 */
    g.add(L.box(3.9, 0.10, 1.62, 0.05, white, [0, 0.55, 0]));
    /* 사이드 프레임 (도어 개구부) */
    [-1, 1].forEach(function (s) {
      var sShape = new T.Shape();
      roundedRect(sShape, -1.85, -0.42, 3.7, 0.84, 0.10);
      [[-1.55, -0.02], [0.10, -0.02]].forEach(function (p) {
        var h = new T.Path(); roundedRect(h, p[0], p[1], 1.35, 0.44, 0.06);
        sShape.holes.push(h);
      });
      var geo = new T.ExtrudeGeometry(sShape, { depth: 0.07, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 8 });
      geo.rotateY(Math.PI / 2);
      var m = new T.Mesh(geo, white);
      m.position.set(0, 0.95, s * 0.80);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
      /* 루프 레일 */
      g.add(L.box(2.2, 0.09, 0.09, 0.03, white, [-0.1, 1.36, s * 0.62]));
    });
    /* 루프 */
    var roof = L.box(2.3, 0.08, 1.44, 0.10, white, [-0.15, 1.38, 0]);
    g.add(roof);
    /* A/B/C 필러 */
    [-1, 1].forEach(function (s) {
      g.add(L.box(0.10, 0.62, 0.10, 0.02, white, [-1.35, 1.12, s * 0.72], [0.28, 0, 0]));
      g.add(L.box(0.10, 0.62, 0.10, 0.02, white, [0.95, 1.14, s * 0.72], [-0.2, 0, 0]));
      g.add(L.box(0.10, 0.52, 0.10, 0.02, white, [1.75, 1.12, s * 0.74], [-0.42, 0, 0]));
    });
    /* 카울 · 리어 패널 */
    g.add(L.box(0.12, 0.52, 1.5, 0.03, white, [-1.86, 1.10, 0], [0, 0, 0.18]));
    g.add(L.box(0.16, 0.60, 1.55, 0.04, white, [1.92, 1.05, 0], [0, 0, -0.3]));
    /* 프론트 후드 */
    g.add(L.box(1.15, 0.09, 1.5, 0.06, white, [-1.25, 1.03, 0], [0, 0, 0.10]));
    /* 시트 플로어 터널 */
    g.add(L.box(2.4, 0.12, 0.26, 0.04, dark, [-0.2, 0.63, 0]));
    /* 스폿 용접 자국 */
    var rnd = L.rng(9);
    var wmat = L.mat('weldMark');
    for (var i = 0; i < 16; i++) {
      var wx = -1.7 + rnd() * 3.4, wz = (rnd() > 0.5 ? 1 : -1) * 0.84;
      var wd = new T.Mesh(new T.CircleGeometry(0.022, 8), wmat);
      wd.position.set(wx, 0.95 + rnd() * 0.35, wz + (wz > 0 ? 0.04 : -0.04));
      wd.rotation.y = wz > 0 ? 0 : Math.PI;
      g.add(wd);
    }
    g.userData.keep = true;
    return g;
  };

  /* 스키드 (이송 팔레트) */
  L.skid = function () {
    var g = new T.Group();
    var st = L.mat('steelDark'), y = L.mat('safetyYellow');
    g.add(L.box(3.4, 0.10, 1.5, 0.02, st, [0, 0.05, 0]));
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        g.add(L.box(0.10, 0.28, 0.10, 0.02, st, [sx * 1.55, 0.20, sz * 0.62]));
      });
    });
    g.add(L.box(3.2, 0.05, 0.08, 0.02, y, [0, 0.12, 0.72]));
    return g;
  };

})();
