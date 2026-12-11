/* =============================================================================
   스마트 팩토리 타이쿤 v2 — 환경 아트 (바닥 · 벽 · 펜스 · 소품)
   -----------------------------------------------------------------------------
   모든 함수는 아이소 단위 Path2D를 DL(표시 리스트)에 담는다. 정적 오브젝트는
   한 번만 빌드해 매 프레임 그대로 재사용하므로 디테일을 아무리 넣어도 가볍다.
   ============================================================================= */
(function () {
  'use strict';
  var I = window.ISO, C = I.C;
  var U = I.U, V = I.V, sh = I.sh, alpha = I.alpha, PI = Math.PI;
  var poly = I.poly, box = I.box, beam = I.beam, vcyl = I.vcyl, sph = I.sph;
  var quad3 = I.quad3, disc = I.disc, ring = I.ring, shadow = I.shadow, glow = I.glow;
  var wallText = I.wallText, ellipseP = I.ellipseP, arcP = I.arcP, textSprite = I.textSprite;
  var rng = I.rng, clamp = I.clamp;

  var A = window.ART = window.ART || {};
  var PAT = { mesh: null, hatch: null, grip: null, grate: null };
  var CTX = null;

  A.build = function (ctx) {
    CTX = ctx || CTX;
    if (ctx) I.ctx = ctx;
    if (!CTX) return;
    /* 안전 펜스 메쉬 */
    if (!PAT.mesh) {
      var c = document.createElement('canvas');
      c.width = c.height = 16;
      var g = c.getContext('2d');
      g.strokeStyle = 'rgba(176,190,208,.30)';
      g.lineWidth = 1.1;
      for (var i = -16; i <= 32; i += 6) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 16); g.stroke();
        g.beginPath(); g.moveTo(i + 16, 0); g.lineTo(i, 16); g.stroke();
      }
      PAT.mesh = CTX.createPattern(c, 'repeat');
      if (PAT.mesh.setTransform && window.DOMMatrix) {
        PAT.mesh.setTransform(new DOMMatrix([0.020, 0, 0, 0.020, 0, 0]));
      }
    }
    /* 노란/검정 해저드 스트라이프 */
    if (!PAT.hatch) {
      var h2 = document.createElement('canvas');
      h2.width = h2.height = 16;
      var g2 = h2.getContext('2d');
      g2.fillStyle = '#d8a52a'; g2.fillRect(0, 0, 16, 16);
      g2.strokeStyle = 'rgba(24,26,30,.92)';
      g2.lineWidth = 5;
      for (var j = -16; j <= 32; j += 11) {
        g2.beginPath(); g2.moveTo(j, 0); g2.lineTo(j + 16, 16); g2.stroke();
      }
      PAT.hatch = CTX.createPattern(h2, 'repeat');
      if (PAT.hatch.setTransform && window.DOMMatrix) {
        PAT.hatch.setTransform(new DOMMatrix([0.045, 0, 0, 0.045, 0, 0]));
      }
    }
    /* 바닥 그레이팅 */
    if (!PAT.grate) {
      var h3 = document.createElement('canvas');
      h3.width = h3.height = 12;
      var g3 = h3.getContext('2d');
      g3.fillStyle = '#2b3037'; g3.fillRect(0, 0, 12, 12);
      g3.fillStyle = '#565d66';
      g3.fillRect(0, 0, 12, 3);
      g3.fillRect(0, 6, 12, 3);
      PAT.grate = CTX.createPattern(h3, 'repeat');
      if (PAT.grate.setTransform && window.DOMMatrix) {
        PAT.grate.setTransform(new DOMMatrix([0.05, 0, 0, 0.05, 0, 0]));
      }
    }
  };

  /* ───────────────────────────── 바닥 마킹 도우미 ───────────────────────── */
  function bandX(dl, x0, x1, z, w, fill) {
    dl.pol([[U(x0, z - w / 2), V(x0, 0, z - w / 2)], [U(x1, z - w / 2), V(x1, 0, z - w / 2)],
      [U(x1, z + w / 2), V(x1, 0, z + w / 2)], [U(x0, z + w / 2), V(x0, 0, z + w / 2)]], fill);
  }
  function bandZ(dl, z0, z1, x, w, fill) {
    dl.pol([[U(x - w / 2, z0), V(x - w / 2, 0, z0)], [U(x + w / 2, z0), V(x + w / 2, 0, z0)],
      [U(x + w / 2, z1), V(x + w / 2, 0, z1)], [U(x - w / 2, z1), V(x - w / 2, 0, z1)]], fill);
  }
  function paintRect(dl, x0, x1, z0, z1, fill) {
    dl.pol([[U(x0, z0), V(x0, 0, z0)], [U(x1, z0), V(x1, 0, z0)],
      [U(x1, z1), V(x1, 0, z1)], [U(x0, z1), V(x0, 0, z1)]], fill);
  }
  A.bandX = bandX; A.bandZ = bandZ; A.paintRect = paintRect;

  function hatchFrame(dl, x0, x1, z0, z1, w) {
    if (PAT.hatch) {
      dl.pol([[U(x0, z0), V(x0, 0, z0)], [U(x1, z0), V(x1, 0, z0)],
        [U(x1, z0 + w), V(x1, 0, z0 + w)], [U(x0, z0 + w), V(x0, 0, z0 + w)]], PAT.hatch);
      dl.pol([[U(x0, z1 - w), V(x0, 0, z1 - w)], [U(x1, z1 - w), V(x1, 0, z1 - w)],
        [U(x1, z1), V(x1, 0, z1)], [U(x0, z1), V(x0, 0, z1)]], PAT.hatch);
      dl.pol([[U(x0, z0), V(x0, 0, z0)], [U(x0 + w, z0), V(x0 + w, 0, z0)],
        [U(x0 + w, z1), V(x0 + w, 0, z1)], [U(x0, z1), V(x0, 0, z1)]], PAT.hatch);
      dl.pol([[U(x1 - w, z0), V(x1 - w, 0, z0)], [U(x1, z0), V(x1, 0, z0)],
        [U(x1, z1), V(x1, 0, z1)], [U(x1 - w, z1), V(x1 - w, 0, z1)]], PAT.hatch);
    } else {
      bandX(dl, x0, x1, z0 + w / 2, w, C.markY);
      bandX(dl, x0, x1, z1 - w / 2, w, C.markY);
    }
  }
  A.hatchFrame = hatchFrame;

  /* ───────────────────────────── 공장 바닥 ───────────────────────────── */
  A.ground = function (dl, o) {
    var x0 = o.x0, x1 = o.x1, z0 = o.z0, z1 = o.z1;
    var rand = rng(9137);
    /* 바닥 전체(어두운 이음부) */
    dl.pol([[U(x0, z0), V(x0, 0, z0)], [U(x1, z0), V(x1, 0, z0)],
      [U(x1, z1), V(x1, 0, z1)], [U(x0, z1), V(x0, 0, z1)]], '#22272d');

    /* 2m 강판 패널 — 패널마다 미세하게 다른 톤, 위에서 아래로 밝아짐 */
    var pk = 2.0, gx, gz;
    for (gx = x0; gx < x1 - 0.01; gx += pk) {
      for (gz = z0; gz < z1 - 0.01; gz += pk) {
        var ax = gx, bx = Math.min(x1, gx + pk), az = gz, bz2 = Math.min(z1, gz + pk);
        var t = rand();
        var col = t > 0.86 ? '#474e57' : (t > 0.55 ? '#414850' : (t > 0.24 ? '#3c434b' : '#373e45'));
        var depthT = ((gx + gz) - (x0 + z0)) / ((x1 - x0) + (z1 - z0)) * 0.16 - 0.02;
        dl.pol([[U(ax + 0.025, az + 0.025), V(ax + 0.025, 0, az + 0.025)],
          [U(bx - 0.025, az + 0.025), V(bx - 0.025, 0, az + 0.025)],
          [U(bx - 0.025, bz2 - 0.025), V(bx - 0.025, 0, bz2 - 0.025)],
          [U(ax + 0.025, bz2 - 0.025), V(ax + 0.025, 0, bz2 - 0.025)]], sh(col, depthT));
        /* 패널 상단 엣지 하이라이트 */
        dl.line([[U(ax + 0.03, az + 0.03), V(ax + 0.03, 0, az + 0.03)],
          [U(bx - 0.03, az + 0.03), V(bx - 0.03, 0, az + 0.03)]], alpha('#ffffff', 0.05), 0.016);
      }
    }
    /* 이음부 하이라이트 */
    for (gx = x0; gx <= x1; gx += pk) {
      dl.line([[U(gx, z0), V(gx, 0, z0)], [U(gx, z1), V(gx, 0, z1)]], alpha('#ffffff', 0.035), 0.016);
    }
    /* 조명 풀 — 라인 위쪽에서 따뜻하게 */
    for (var lz2 = z0 + 3; lz2 < z1; lz2 += 5.2) {
      glow(dl, x0 + (x1 - x0) * 0.5 + Math.sin(lz2) * 2, lz2, 10, 7.5, 0.34);
    }

    /* 세월의 흔적 — 얼룩 · 오일 자국 · 스크래치 */
    var i, px, pz, r;
    for (i = 0; i < 110; i++) {
      px = x0 + rand() * (x1 - x0); pz = z0 + rand() * (z1 - z0);
      r = 0.4 + rand() * 2.6;
      disc(dl, px, pz, r, alpha('#262c33', 0.06 + rand() * 0.10));
    }
    for (i = 0; i < 34; i++) {
      px = x0 + rand() * (x1 - x0); pz = z0 + rand() * (z1 - z0);
      r = 0.5 + rand() * 1.6;
      disc(dl, px, pz, r, alpha('#0b0e12', 0.13));
      disc(dl, px - 0.22, pz - 0.22, r * 0.5, alpha('#aab3bd', 0.06));
    }
    for (i = 0; i < 70; i++) {
      px = x0 + rand() * (x1 - x0); pz = z0 + rand() * (z1 - z0);
      var a = rand() * PI;
      dl.line([[U(px, pz), V(px, 0, pz)],
        [U(px + Math.cos(a) * 1.1, pz + Math.sin(a) * 1.1), V(px + Math.cos(a) * 1.1, 0, pz + Math.sin(a) * 1.1)]],
        alpha('#d4dae1', 0.05), 0.018);
    }

    /* 배수 그레이팅 (차체 라인 뒤편) */
    if (o.drainZ != null) {
      var gz2 = o.drainZ;
      paintRect(dl, x0 + 2, x1 - 2, gz2 - 0.22, gz2 + 0.22, PAT.grate || '#3a4048');
      bandX(dl, x0 + 2, x1 - 2, gz2 - 0.28, 0.06, '#22262c');
      bandX(dl, x0 + 2, x1 - 2, gz2 + 0.28, 0.06, '#22262c');
    }

    /* 중앙 통로 — 흰 점선 + 보행 화살표 */
    if (o.aisleZ != null) {
      var az2 = o.aisleZ;
      bandZ(dl, -14, 14, -20.2, 0.12, alpha('#d7dce2', 0.5));
      bandZ(dl, -14, 14, -20.2, 0.06, alpha('#d7dce2', 0.28));
      for (var ax2 = -19; ax2 < 14; ax2 += 1.4) {
        if (Math.floor(ax2) % 3 === 0) continue;
        bandX(dl, ax2, ax2 + 0.7, az2, 0.1, alpha('#d7dce2', 0.42));
      }
    }
  };

  /* 라인별 바닥 마킹 (레인 가장자리 · 위험 구역 · 라벨) */
  A.laneMarks = function (dl, lane) {
    var z = lane.z, x0 = lane.x0, x1 = lane.x1;
    /* 컨베이어 좌우 안전선 */
    bandX(dl, x0 - 0.6, x1 + 0.8, z - 2.35, 0.13, alpha(C.markY, 0.92));
    bandX(dl, x0 - 0.6, x1 + 0.8, z - 2.18, 0.07, alpha(C.markY, 0.55));
    bandX(dl, x0 - 0.6, x1 + 0.8, z + 2.18, 0.07, alpha(C.markY, 0.55));
    bandX(dl, x0 - 0.6, x1 + 0.8, z + 2.35, 0.13, alpha(C.markY, 0.92));
    /* 통행 방향 화살표 */
    var ax;
    for (ax = x0; ax < x1 - 1.2; ax += 3.2) {
      var zz = z + 2.75;
      paintRect(dl, ax, ax + 0.75, zz - 0.09, zz + 0.09, alpha('#d9dee4', 0.5));
      dl.pol([[U(ax + 0.75, zz - 0.3), V(ax + 0.75, 0, zz - 0.3)],
        [U(ax + 1.15, zz), V(ax + 1.15, 0, zz)],
        [U(ax + 0.75, zz + 0.3), V(ax + 0.75, 0, zz + 0.3)]], alpha('#d9dee4', 0.5));
    }
  };

  /* 스테이션 위험 구역 · 로봇 원 */
  A.cellZone = function (dl, x, z, w, d, label) {
    hatchFrame(dl, x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0.16);
    if (label) {
      wallText(dl, label, x, 0.02, z + d / 2 + 0.55, 1,
        { size: 26, color: 'rgba(232,238,246,.72)', h: 0.42, pad: 0 });
    }
  };

  /* ───────────────────────────── 벽 · 구조물 ───────────────────────────── */
  /* 뒤쪽 벽 (z = zc, +z 면이 보임) */
  A.wallX = function (dl, x0, x1, zc, h, o) {
    o = o || {};
    var rand = rng(o.seed || 331);
    /* 기본 벽면 */
    quad3(dl, [x0, 0, zc], [x1, 0, zc], [x1, h, zc], [x0, h, zc], o.base || '#5f666f', { bias: -0.12 });
    /* 골판 패널 세로 줄무늬 */
    var step = 0.34, x;
    for (x = x0; x < x1 - 0.01; x += step) {
      var t = ((x - x0) / step) % 2 < 1 ? 0.06 : -0.03;
      quad3(dl, [x, 0.02, zc], [x + step * 0.52, 0.02, zc], [x + step * 0.52, h, zc], [x, h, zc],
        '#4b525b', { bias: t, edge: false });
    }
    /* 하단 걸레받이 */
    quad3(dl, [x0, 0, zc], [x1, 0, zc], [x1, 0.6, zc], [x0, 0.6, zc], '#262b31', { bias: 0.04 });
    /* 상단 창호 밴드 — 푸른 빛 */
    if (o.windows !== false) {
      var wy0 = h * 0.62, wy1 = h * 0.86;
      quad3(dl, [x0 + 1, wy0, zc], [x1 - 1, wy0, zc], [x1 - 1, wy1, zc], [x0 + 1, wy1, zc], '#37525f', { bias: 0.12 });
      for (x = x0 + 1; x < x1 - 1.05; x += 2.4) {
        quad3(dl, [x, wy0 + 0.08, zc - 0.01], [x + 2.1, wy0 + 0.08, zc - 0.01],
          [x + 2.1, wy1 - 0.08, zc - 0.01], [x, wy1 - 0.08, zc - 0.01], '#4d6f80', { bias: 0.1 });
        quad3(dl, [x, wy0 + 0.08, zc - 0.02], [x + 1.0, wy0 + 0.08, zc - 0.02],
          [x + 1.0, wy1 - 0.3, zc - 0.02], [x, wy1 - 0.3, zc - 0.02], '#7fa6b8', { bias: 0.15, alpha: 0.35 });
      }
      quad3(dl, [x0 + 1, wy1, zc], [x1 - 1, wy1, zc], [x1 - 1, wy1 + 0.12, zc], [x0 + 1, wy1 + 0.12, zc], '#4c535c', { bias: 0.1 });
    }
    /* 기둥 */
    var px = x0 + 3;
    while (px < x1 - 1) {
      box(dl, px - 0.26, 0, zc - 0.5, px + 0.26, h, zc + 0.34, '#767d86', { topK: 0.2 });
      box(dl, px - 0.26, 0, zc - 0.5, px + 0.26, h, zc + 0.34, '#767d86', { top: false, fx: true, fz: true });
      /* 기둥 하단 보호대 */
      box(dl, px - 0.3, 0, zc - 0.54, px + 0.3, 0.9, zc + 0.38, '#d8a52a', { topK: 0.26, rim: true });
      for (var s = 0; s < 4; s++) {
        box(dl, px - 0.3, 0.14 + s * 0.19, zc + 0.38, px + 0.3, 0.25 + s * 0.19, zc + 0.41, '#1d2126', { top: false, fx: false, fz: true });
      }
      px += 6.4;
    }
    /* 벽 배관 · 케이블 트레이 */
    var py = h * 0.46;
    quad3(dl, [x0, py, zc + 0.1], [x1, py, zc + 0.1], [x1, py + 0.18, zc + 0.1], [x0, py + 0.18, zc + 0.1], '#8d949d', { bias: 0.06 });
    quad3(dl, [x0, py + 0.04, zc + 0.1], [x1, py + 0.04, zc + 0.1], [x1, py + 0.07, zc + 0.1], [x0, py + 0.07, zc + 0.1], '#c8cdd4', { bias: 0.2 });
    quad3(dl, [x0, h * 0.52, zc + 0.12], [x1, h * 0.52, zc + 0.12], [x1, h * 0.52 + 0.12, zc + 0.12], [x0, h * 0.52 + 0.12, zc + 0.12], '#6a7079', { bias: 0.0 });
    for (x = x0 + 1.4; x < x1 - 0.4; x += 3.1) {
      box(dl, x - 0.06, h * 0.44, zc + 0.02, x + 0.06, h * 0.54, zc + 0.2, '#525860', { topK: 0.12 });
    }
    /* 벽면 안전 표지판 */
    if (o.signX != null) {
      var sx = o.signX;
      box(dl, sx - 2.1, h * 0.44, zc - 0.04, sx + 2.1, h * 0.44 + 1.05, zc + 0.06, '#1f242a', { topK: 0.1, rim: true });
      wallText(dl, o.signText || 'BIW LINE A', sx, h * 0.44 + 0.86, zc + 0.08, 1,
        { size: 40, color: '#f3f6fa', h: 0.58, weight: 900, pad: 6 });
      wallText(dl, o.signSub || 'BODY-IN-WHITE · KROONG MFG.', sx, h * 0.44 + 0.42, zc + 0.08, 1,
        { size: 20, color: '#c9a54a', h: 0.24, weight: 800, pad: 4 });
    }
  };

  /* 왼쪽 벽 (x = xc, +x 면이 보임) */
  A.wallZ = function (dl, z0, z1, xc, h, o) {
    o = o || {};
    quad3(dl, [xc, 0, z0], [xc, 0, z1], [xc, h, z1], [xc, h, z0], o.base || '#575e67', { bias: -0.14 });
    var step = 0.34, z;
    for (z = z0; z < z1 - 0.01; z += step) {
      var t = ((z - z0) / step) % 2 < 1 ? 0.055 : -0.035;
      quad3(dl, [xc, 0.02, z], [xc, 0.02, z + step * 0.52], [xc, h, z + step * 0.52], [xc, h, z], '#474e57', { bias: t });
    }
    quad3(dl, [xc, 0, z0], [xc, 0, z1], [xc, 0.55, z1], [xc, 0.55, z0], '#3b4149', { bias: 0.05 });
    /* 롤업 도어 */
    if (o.door) {
      var dz = o.door;
      quad3(dl, [xc + 0.02, 0, dz - 2.6], [xc + 0.02, 0, dz + 2.6], [xc + 0.02, 5.2, dz + 2.6], [xc + 0.02, 5.2, dz - 2.6], '#4b525a', { bias: 0.02 });
      for (var yy = 0.15; yy < 5.1; yy += 0.28) {
        quad3(dl, [xc + 0.04, yy, dz - 2.6], [xc + 0.04, yy, dz + 2.6], [xc + 0.04, yy + 0.14, dz + 2.6], [xc + 0.04, yy + 0.14, dz - 2.6], '#5c636c', { bias: 0.04 });
      }
      box(dl, xc - 0.1, 0, dz - 2.75, xc + 0.3, 5.35, dz + 2.75, '#3a4048', { top: false, fx: true, fz: false });
      /* 도어 하단 해저드 */
      quad3(dl, [xc + 0.06, 0.05, dz - 2.6], [xc + 0.06, 0.05, dz + 2.6], [xc + 0.06, 0.5, dz + 2.6], [xc + 0.06, 0.5, dz - 2.6], '#d8a52a', { bias: 0.1 });
    }
    /* 벽 등 */
    for (var lz = z0 + 3; lz < z1 - 1; lz += 5.5) {
      box(dl, xc + 0.02, h * 0.58, lz - 0.5, xc + 0.16, h * 0.58 + 0.16, lz + 0.5, '#2b3037', { topK: 0.1 });
      quad3(dl, [xc + 0.17, h * 0.56, lz - 0.45], [xc + 0.17, h * 0.56, lz + 0.45],
        [xc + 0.17, h * 0.58, lz + 0.45], [xc + 0.17, h * 0.58, lz - 0.45], '#ffe6b0', { bias: 0.5 });
    }
    if (o.sign) {
      wallText(dl, o.sign, xc + 0.1, h * 0.62, o.signZ || z0 + 4, 0,
        { size: 34, color: '#eef2f7', h: 0.7, weight: 900, pad: 8, bg: 'rgba(24,28,34,.72)' });
    }
  };

  /* 천장 트러스 (뒤쪽 상단을 채워 밀도를 준다) */
  A.truss = function (dl, x0, x1, z0, z1, y) {
    var x, i;
    for (x = x0; x <= x1; x += 3.2) {
      box(dl, x - 0.12, y, z0, x + 0.12, y + 0.3, z1, '#585f68', { topK: 0.18, rim: true });
      box(dl, x - 0.1, y - 0.5, z0, x + 0.1, y, z0 + 0.1, '#4c525a', { topK: 0.12 });
      box(dl, x - 0.1, y - 0.5, z1 - 0.1, x + 0.1, y, z1, '#4c525a', { topK: 0.12 });
      for (i = 0; i < 4; i++) {
        var zz = z0 + (z1 - z0) * (i / 4);
        beam(dl, [x, y - 0.1, zz], [x, y + 0.24, zz + (z1 - z0) / 4], 0.07, 0.07, '#4f555d');
      }
    }
    box(dl, x0, y + 0.06, z0, x1, y + 0.3, z0 + 0.22, '#5d646d', { topK: 0.2 });
    box(dl, x0, y + 0.06, z1 - 0.22, x1, y + 0.3, z1, '#5d646d', { topK: 0.2 });
    /* 케이블 트레이 */
    box(dl, x0, y - 0.7, (z0 + z1) / 2 - 0.5, x1, y - 0.62, (z0 + z1) / 2 + 0.5, '#454b53', { topK: 0.1 });
    for (x = x0 + 0.4; x < x1; x += 0.55) {
      box(dl, x, y - 0.86, (z0 + z1) / 2 - 0.42, x + 0.12, y - 0.66, (z0 + z1) / 2 + 0.42, '#2c3138', { top: false, fx: false, fz: true });
    }
  };

  /* 매달린 산업용 조명 */
  A.lamp = function (dl, x, z, y, on) {
    box(dl, x - 0.04, y, z - 0.04, x + 0.04, y + 1.4, z + 0.04, '#3a4048');
    box(dl, x - 0.52, y - 0.26, z - 0.38, x + 0.52, y, z + 0.38, '#7d848d', { topK: 0.26, rim: true });
    quad3(dl, [x - 0.44, y - 0.28, z - 0.32], [x + 0.44, y - 0.28, z - 0.32],
      [x + 0.44, y - 0.28, z + 0.32], [x - 0.44, y - 0.28, z + 0.32], '#ffe9bd', { bias: 0.6 });
    box(dl, x - 0.15, y - 0.34, z - 0.15, x + 0.15, y - 0.27, z + 0.15, '#fff6dc', { topK: 0.9 });
    if (on) {
      glow(dl, x, z, 6.2, 4.6, 0.85);
      /* 빛 기둥 */
      dl.pol([[U(x - 0.44, z - 0.32), V(x - 0.44, y - 0.3, z - 0.32)],
        [U(x + 0.44, z - 0.32), V(x + 0.44, y - 0.3, z - 0.32)],
        [U(x + 2.9, z + 2.2), V(x + 2.9, 0, z + 2.2)],
        [U(x - 2.9, z + 2.2), V(x - 2.9, 0, z + 2.2)]], alpha('#ffe4b0', 0.035));
      dl.pol([[U(x + 0.44, z - 0.32), V(x + 0.44, y - 0.3, z - 0.32)],
        [U(x + 0.44, z + 0.32), V(x + 0.44, y - 0.3, z + 0.32)],
        [U(x + 2.9, z - 2.2), V(x + 2.9, 0, z - 2.2)],
        [U(x + 2.9, z + 2.2), V(x + 2.9, 0, z + 2.2)]], alpha('#ffe4b0', 0.03));
    }
  };

  /* ───────────────────────────── 안전 펜스 ───────────────────────────── */
  /* (x0,z0) → (x1,z1) 직선 펜스. gap: [a,b] 0..1 구간 개구부 */
  A.fence = function (dl, x0, z0, x1, z1, o) {
    o = o || {};
    var h = o.h || 2.0;
    var dx = x1 - x0, dz = z1 - z0;
    var len = Math.sqrt(dx * dx + dz * dz);
    if (len < 0.2) return;
    var n = Math.max(1, Math.round(len / 2.0));
    var i, t0, t1;
    for (i = 0; i < n; i++) {
      t0 = i / n; t1 = (i + 1) / n;
      if (o.gap && t0 >= o.gap[0] - 0.001 && t1 <= o.gap[1] + 0.001) continue;
      var ax = x0 + dx * t0, az = z0 + dz * t0;
      var bx = x0 + dx * t1, bz = z0 + dz * t1;
      /* 메쉬 — 세로 철망 + 가로 와이어 */
      var seg = Math.max(4, Math.round((len / n) / 0.11));
      for (var k = 1; k < seg; k++) {
        var tt = k / seg;
        var px = ax + (bx - ax) * tt, pz = az + (bz - az) * tt;
        dl.line([[U(px, pz), V(px, 0.24, pz)], [U(px, pz), V(px, h - 0.14, pz)]],
          alpha('#c6d0db', 0.20), 0.012);
      }
      for (var w = 0; w < 5; w++) {
        var yy = 0.34 + w * ((h - 0.5) / 4);
        dl.line([[U(ax, az), V(ax, yy, az)], [U(bx, bz), V(bx, yy, bz)]], alpha('#c6d0db', 0.16), 0.012);
      }
      /* 상·하 레일 */
      beam(dl, [ax, h - 0.12, az], [bx, h - 0.12, bz], 0.07, 0.1, '#d8a52a');
      beam(dl, [ax, 0.22, az], [bx, 0.22, bz], 0.06, 0.08, '#c69a24');
      /* 킥 플레이트 */
      quad3(dl, [ax, 0.02, az], [bx, 0.02, bz], [bx, 0.2, bz], [ax, 0.2, az], '#b7911f', { bias: 0.04 });
      /* 포스트 */
      box(dl, ax - 0.055, 0, az - 0.055, ax + 0.055, h, az + 0.055, '#d8a52a', { topK: 0.24, rim: true });
      box(dl, ax - 0.075, 0, az - 0.075, ax + 0.075, 0.26, az + 0.075, '#33373d', { top: false });
    }
  };

  /* ───────────────────────────── 소품 ───────────────────────────── */
  /* 판넬 적재 랙 (스탬핑 패널 스택) */
  A.panelStack = function (dl, x, z, n) {
    var i;
    n = n || 10;
    shadow(dl, x, z, 1.5, 1.2, 0.9);
    /* 팔레트 */
    box(dl, x - 1.32, 0, z - 1.0, x + 1.32, 0.13, z + 1.0, '#6b5133', { topK: 0.12, rim: true });
    for (i = 0; i < 3; i++) {
      box(dl, x - 1.28, 0.02, z - 0.92 + i * 0.9, x + 1.28, 0.1, z - 0.62 + i * 0.9, '#4a3823', { top: false, fx: false, fz: true });
    }
    /* 판넬 — 장마다 어두운 간격 + 상단 하이라이트 */
    for (i = 0; i < n; i++) {
      var y = 0.16 + i * 0.075;
      box(dl, x - 1.14, y, z - 0.86, x + 1.14, y + 0.052, z + 0.86, '#9fa7b1', { topK: 0.26, xK: -0.22, fz: -0.06 });
      dl.line([[U(x - 1.14, z - 0.86), V(x - 1.14, y + 0.054, z - 0.86)],
        [U(x + 1.14, z - 0.86), V(x + 1.14, y + 0.054, z - 0.86)],
        [U(x + 1.14, z + 0.86), V(x + 1.14, y + 0.054, z + 0.86)]], alpha('#e8edf3', 0.45), 0.018);
    }
    /* 상단 판넬 */
    var ty = 0.16 + n * 0.075;
    box(dl, x - 1.1, ty, z - 0.82, x + 1.1, ty + 0.04, z + 0.82, '#c3cbd4', { topK: 0.34, xK: -0.16, fz: 0.06, rim: true, rimA: 0.3 });
    /* 상단 결속선 */
    for (i = 0; i < 2; i++) {
      var bx2 = x - 0.55 + i * 1.1;
      dl.line([[U(bx2 - 0.03, z - 0.82), V(bx2 - 0.03, ty + 0.045, z - 0.82)],
        [U(bx2 - 0.03, z + 0.82), V(bx2 - 0.03, ty + 0.045, z + 0.82)]], alpha('#2e333a', 0.55), 0.035);
    }
    /* 받침 다리 */
    box(dl, x - 1.26, 0, z - 0.94, x - 1.12, 0.16, z - 0.8, '#3f454d');
    box(dl, x + 1.12, 0, z - 0.94, x + 1.26, 0.16, z - 0.8, '#3f454d');
    box(dl, x - 1.26, 0, z + 0.8, x - 1.12, 0.16, z + 0.94, '#3f454d');
    box(dl, x + 1.12, 0, z + 0.8, x + 1.26, 0.16, z + 0.94, '#3f454d');
  };

  /* 제어반 클러스터 */
  A.cabinets = function (dl, x, z, n, o) {
    o = o || {};
    var i, w = 0.95, d = 0.62, h = 2.05;
    for (i = 0; i < n; i++) {
      var cx = x + i * (w + 0.06);
      box(dl, cx - w / 2, 0, z - d / 2, cx + w / 2, h, z + d / 2, o.color || '#cdd2d8', { topK: 0.24, rim: true, rimA: 0.22 });
      /* 도어 라인 */
      box(dl, cx - w / 2 + 0.06, 0.12, z + d / 2 - 0.006, cx + w / 2 - 0.06, h - 0.1, z + d / 2 + 0.004, o.door || '#c2c7ce', { top: false, fx: false, fz: true });
      /* 통풍구 */
      for (var v = 0; v < 5; v++) {
        box(dl, cx - 0.35, 0.35 + v * 0.11, z + d / 2 + 0.01, cx + 0.35, 0.4 + v * 0.11, z + d / 2 + 0.02, '#7d838b', { top: false, fx: false, fz: true });
      }
      /* 손잡이 */
      box(dl, cx + w / 2 - 0.16, 1.0, z + d / 2 + 0.01, cx + w / 2 - 0.1, 1.2, z + d / 2 + 0.06, '#3a3f46', { topK: 0.2 });
      /* HMI 스크린 */
      if (i === n - 1) {
        box(dl, cx - 0.3, 1.25, z + d / 2 - 0.02, cx + 0.3, 1.72, z + d / 2 + 0.03, '#1a2028', { topK: 0.1, rim: true });
        quad3(dl, [cx - 0.26, 1.3, z + d / 2 + 0.035], [cx + 0.26, 1.3, z + d / 2 + 0.035],
          [cx + 0.26, 1.66, z + d / 2 + 0.035], [cx - 0.26, 1.66, z + d / 2 + 0.035], '#3f8fa0', { bias: 0.25 });
        for (var s = 0; s < 4; s++) {
          quad3(dl, [cx - 0.22, 1.36 + s * 0.07, z + d / 2 + 0.04], [cx - 0.05 + (s % 2) * 0.12, 1.36 + s * 0.07, z + d / 2 + 0.04],
            [cx - 0.05 + (s % 2) * 0.12, 1.39 + s * 0.07, z + d / 2 + 0.04], [cx - 0.22, 1.39 + s * 0.07, z + d / 2 + 0.04], '#9fe6e0', { bias: 0.5 });
        }
        /* 버튼 · 램프 */
        disc(dl, cx - 0.16, z + d / 2 + 0.03, 0.045, '#c53b33', 1.9);
        disc(dl, cx - 0.02, z + d / 2 + 0.03, 0.045, '#3fbf72', 1.9);
        disc(dl, cx + 0.12, z + d / 2 + 0.03, 0.045, '#e0a022', 1.9);
      } else {
        /* 계기 · 라벨 */
        disc(dl, cx, z + d / 2 + 0.03, 0.09, '#20262d', 1.55);
        disc(dl, cx, z + d / 2 + 0.035, 0.07, '#dfe6ee', 1.56);
        disc(dl, cx, z + d / 2 + 0.04, 0.012, '#c53b33', 1.57);
      }
      /* 상단 팬 */
      box(dl, cx - 0.28, h, z - 0.22, cx + 0.28, h + 0.06, z + 0.22, '#8b929a', { topK: 0.2 });
    }
    /* 케이블 트레이 */
    box(dl, x - 0.6, h + 0.1, z - 0.3, x + n * (w + 0.06) - 0.5, h + 0.2, z + 0.3, '#4c525a', { topK: 0.14 });
    shadow(dl, x + n * 0.5, z, n * 0.7, 0.9, 0.85);
  };

  /* 삼각 스택 라이트 */
  A.stackLight = function (dl, x, y, z, state) {
    box(dl, x - 0.03, y, z - 0.03, x + 0.03, y + 0.28, z + 0.03, '#3b4046');
    var cols = state === 'alarm' ? ['#ff4d4d', '#ffb020', '#2a2f36']
      : (state === 'work' ? ['#3a0f0f', '#ffb020', '#2fd977'] : ['#4a1515', '#4a3a12', '#1f7a45']);
    for (var i = 0; i < 3; i++) {
      vcyl(dl, x, z, 0.075, y + 0.28 + i * 0.11, y + 0.36 + i * 0.11, cols[2 - i], { rim: false });
    }
    box(dl, x - 0.09, y + 0.6, z - 0.09, x + 0.09, y + 0.66, z + 0.09, '#34393f', { topK: 0.2 });
    if (state === 'alarm') disc(dl, x, z, 0.5, alpha('#ff4d4d', 0.16), y + 0.6);
  };

  /* 드럼통 */
  A.drum = function (dl, x, z, col) {
    vcyl(dl, x, z, 0.3, 0, 0.86, col || '#2f6bb5');
    vcyl(dl, x, z, 0.305, 0.28, 0.32, '#c9ced5', { rim: false });
    vcyl(dl, x, z, 0.305, 0.6, 0.64, '#c9ced5', { rim: false });
    disc(dl, x, z, 0.3, sh(col || '#2f6bb5', 0.12), 0.87);
    shadow(dl, x, z, 0.42, 0.42, 0.8);
  };
  A.drumLabel = function (dl, x, z, txt) {
    wallText(dl, txt, x, 0.5, z + 0.3, 1, { size: 20, color: '#f2f5f8', h: 0.16, pad: 2, weight: 900 });
  };

  /* 공구 카트 */
  A.toolCart = function (dl, x, z) {
    box(dl, x - 0.55, 0.12, z - 0.34, x + 0.55, 1.0, z + 0.34, '#d9611c', { topK: 0.24, rim: true });
    for (var i = 0; i < 4; i++) {
      box(dl, x - 0.52, 0.2 + i * 0.2, z + 0.345, x + 0.52, 0.33 + i * 0.2, z + 0.36, '#8f3d0e', { top: false, fx: false, fz: true });
    }
    box(dl, x - 0.58, 1.0, z - 0.37, x + 0.58, 1.07, z + 0.37, '#2f333a', { topK: 0.3 });
    vcyl(dl, x - 0.42, z + 0.28, 0.09, 0, 0.16, '#1e2126', { rim: false });
    vcyl(dl, x + 0.42, z + 0.28, 0.09, 0, 0.16, '#1e2126', { rim: false });
    vcyl(dl, x - 0.42, z - 0.28, 0.09, 0, 0.16, '#1e2126', { rim: false });
    vcyl(dl, x + 0.42, z - 0.28, 0.09, 0, 0.16, '#1e2126', { rim: false });
    shadow(dl, x, z, 0.7, 0.5, 0.8);
  };

  /* 사각 부품 박스 */
  A.bin = function (dl, x, z, w, h, d, col) {
    box(dl, x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, col || '#2f6bb5', { topK: 0.2, rim: true });
    box(dl, x - w / 2 - 0.03, h - 0.1, z - d / 2 - 0.03, x + w / 2 + 0.03, h + 0.02, z + d / 2 + 0.03, '#d9dee4', { topK: 0.2 });
    wallText(dl, 'KROONG', x, h * 0.62, z + d / 2 + 0.01, 1, { size: 18, color: 'rgba(255,255,255,.55)', h: 0.14, pad: 0 });
    shadow(dl, x, z, w * 0.6, d * 0.6, 0.7);
  };

  /* 소화기 · 소화전 */
  A.fireBox = function (dl, x, z) {
    box(dl, x - 0.3, 1.0, z - 0.14, x + 0.3, 1.7, z + 0.14, '#b5352e', { topK: 0.2, rim: true });
    box(dl, x - 0.24, 1.06, z + 0.145, x + 0.24, 1.64, z + 0.15, '#8d2a24', { top: false, fx: false, fz: true });
    wallText(dl, 'FIRE', x, 1.45, z + 0.16, 1, { size: 16, color: '#fff', h: 0.12, pad: 0 });
  };

  /* 안전 콘 */
  A.cone = function (dl, x, z) {
    vcyl(dl, x, z, 0.19, 0, 0.05, '#2a2e34', { rim: false });
    vcyl(dl, x, z, 0.15, 0.05, 0.4, '#e0621f', { rim: false });
    vcyl(dl, x, z, 0.11, 0.4, 0.62, '#e0621f', { rim: false });
    vcyl(dl, x, z, 0.135, 0.2, 0.26, '#eceff3', { rim: false });
  };

  /* 벽면 파이프 헤더 + 밸브 */
  A.pipeRun = function (dl, x0, x1, z, y, r) {
    var x;
    for (x = x0; x <= x1; x += 0.01) { /* placeholder */ break; }
    quad3(dl, [x0, y - r, z], [x1, y - r, z], [x1, y + r, z], [x0, y + r, z], '#7f868f', { bias: 0.12 });
    quad3(dl, [x0, y - r * 0.28, z - 0.01], [x1, y - r * 0.28, z - 0.01], [x1, y + r * 0.18, z - 0.01], [x0, y + r * 0.18, z - 0.01], '#c3c9d1', { bias: 0.18 });
    for (x = x0 + 0.6; x < x1; x += 1.3) {
      box(dl, x - 0.08, y - r - 0.1, z - 0.02, x + 0.08, y + r + 0.1, z + 0.02, '#565c64', { topK: 0.12 });
    }
    for (x = x0 + 2.2; x < x1; x += 4.4) {
      vcyl(dl, x, z - 0.18, 0.1, y - 0.16, y + 0.34, '#c0392b', { rim: false });
      box(dl, x - 0.24, y + 0.3, z - 0.24, x + 0.24, y + 0.36, z - 0.08, '#9c2f23', { topK: 0.2 });
    }
  };

  /* 벽면 전기 패널 · 케이블 드롭 */
  A.wallPanel = function (dl, x, z, y) {
    box(dl, x - 0.5, y, z - 0.12, x + 0.5, y + 0.75, z + 0.18, '#b9bfc6', { topK: 0.2, rim: true });
    box(dl, x - 0.44, y + 0.08, z + 0.185, x + 0.44, y + 0.67, z + 0.19, '#a8aeb6', { top: false, fx: false, fz: true });
    disc(dl, x - 0.3, z + 0.2, 0.04, '#c53b33', y + 0.6);
    disc(dl, x - 0.15, z + 0.2, 0.04, '#3fbf72', y + 0.6);
    for (var i = 0; i < 3; i++) {
      dl.line([[U(x + 0.2 + i * 0.08, z + 0.2), V(x + 0.2 + i * 0.08, y, z + 0.2)],
        [U(x + 0.24 + i * 0.08, z + 0.24), V(x + 0.24 + i * 0.08, y - 0.5, z + 0.26)],
        [U(x + 0.3 + i * 0.08, z + 0.3), V(x + 0.3 + i * 0.08, y - 1.0, z + 0.32)]], '#1b1e22', 0.03);
    }
  };

  /* 바닥 대기 팔레트 (자재) */
  A.pallet = function (dl, x, z, h, kind) {
    box(dl, x - 0.6, 0, z - 0.5, x + 0.6, 0.14, z + 0.5, C.wood, { topK: 0.16, rim: true });
    for (var i = 0; i < 3; i++) {
      box(dl, x - 0.58, 0.02 + i * 0.04, z - 0.44 + i * 0.0, x + 0.58, 0.06 + i * 0.04, z + 0.46, '#8a6238', { top: false, fx: false, fz: true });
    }
    if (kind === 'sheet') {
      for (var s = 0; s < 8; s++) {
        box(dl, x - 0.52, 0.16 + s * 0.05, z - 0.42, x + 0.52, 0.196 + s * 0.05, z + 0.42, '#c3c9d1', { topK: 0.35, rim: true, rimA: 0.25 });
      }
    } else {
      box(dl, x - 0.5, 0.16, z - 0.42, x + 0.5, 0.16 + (h || 0.6), z + 0.42, '#9a6636', { topK: 0.2, rim: true });
      box(dl, x - 0.5, 0.16 + (h || 0.6) * 0.5, z + 0.43, x + 0.5, 0.2 + (h || 0.6) * 0.5, z + 0.45, '#d9c9a8', { top: false, fx: false, fz: true });
    }
    shadow(dl, x, z, 0.8, 0.7, 0.75);
  };

  /* 지게차 */
  A.forklift = function (dl, x, z, yaw) {
    var c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    function P(dx, dz) { return [x + dx * c - dz * s, z + dx * s + dz * c]; }
    var p;
    /* 차체 */
    box(dl, x - 0.9, 0.25, z - 0.6, x + 0.55, 1.0, z + 0.6, '#e0a022', { topK: 0.2, rim: true });
    box(dl, x + 0.1, 1.0, z - 0.5, x + 0.55, 1.55, z + 0.5, '#2b3037', { topK: 0.25, rim: true });
    box(dl, x - 0.75, 1.0, z - 0.42, x + 0.05, 1.4, z + 0.42, '#33383f', { topK: 0.15 });
    /* 카운터웨이트 */
    box(dl, x - 1.05, 0.3, z - 0.55, x - 0.9, 0.9, z + 0.55, '#3b4048', { topK: 0.2 });
    /* 마스트 */
    box(dl, x + 0.6, 0.2, z - 0.15, x + 0.72, 2.3, z - 0.06, '#5a6068', { topK: 0.2 });
    box(dl, x + 0.6, 0.2, z + 0.06, x + 0.72, 2.3, z + 0.15, '#5a6068', { topK: 0.2 });
    box(dl, x + 0.6, 2.2, z - 0.16, x + 0.74, 2.3, z + 0.16, '#4c525a', { topK: 0.2 });
    /* 포크 */
    box(dl, x + 0.72, 0.12, z - 0.5, x + 1.9, 0.2, z - 0.36, '#7d848d', { topK: 0.3 });
    box(dl, x + 0.72, 0.12, z + 0.36, x + 1.9, 0.2, z + 0.5, '#7d848d', { topK: 0.3 });
    /* 바퀴 */
    vcyl(dl, x - 0.62, z + 0.52, 0.3, 0, 0.2, '#1c1f23', { rim: false });
    vcyl(dl, x - 0.62, z - 0.52, 0.3, 0, 0.2, '#1c1f23', { rim: false });
    vcyl(dl, x + 0.3, z + 0.5, 0.24, 0, 0.16, '#1c1f23', { rim: false });
    vcyl(dl, x + 0.3, z - 0.5, 0.24, 0, 0.16, '#1c1f23', { rim: false });
    /* 경광등 */
    vcyl(dl, x + 0.34, z, 0.09, 1.55, 1.68, '#e0a022', { rim: false });
    disc(dl, x + 0.34, z, 0.35, alpha('#ffb020', 0.12), 1.7);
    shadow(dl, x, z, 1.5, 0.9, 0.8);
  };

  /* 벽 사인 보드 (자유 텍스트) */
  A.signBoard = function (dl, x, y, z, txt, sub, w, h) {
    box(dl, x - w / 2, y - h / 2, z - 0.05, x + w / 2, y + h / 2, z + 0.05, '#20252b', { topK: 0.1, rim: true });
    wallText(dl, txt, x, y + h * 0.12, z + 0.07, 1, { size: 40, color: '#f2f6fa', h: h * 0.42, weight: 900, pad: 2 });
    if (sub) wallText(dl, sub, x, y - h * 0.2, z + 0.07, 1, { size: 20, color: '#d8a52a', h: h * 0.2, weight: 800, pad: 2 });
  };

  /* 바닥 횡단보도 */
  A.crosswalk = function (dl, x, z0, z1, w) {
    var i, n = Math.floor((z1 - z0) / 0.55);
    for (i = 0; i < n; i++) {
      if (i % 2) continue;
      var z = z0 + i * 0.55;
      dl.pol([[U(x - w / 2, z), V(x - w / 2, 0, z)], [U(x + w / 2, z), V(x + w / 2, 0, z)],
        [U(x + w / 2, z + 0.34), V(x + w / 2, 0, z + 0.34)], [U(x - w / 2, z + 0.34), V(x - w / 2, 0, z + 0.34)]],
        alpha('#cfd6de', 0.22));
    }
  };

  /* 호스 릴 */
  A.hoseReel = function (dl, x, z) {
    box(dl, x - 0.16, 0, z - 0.16, x + 0.16, 1.5, z + 0.16, '#5a616a', { topK: 0.2 });
    vcyl(dl, x, z, 0.26, 1.1, 1.34, '#c0562a', { rim: true });
    vcyl(dl, x, z, 0.1, 1.31, 1.36, '#3a4048', { rim: false });
    dl.line([[U(x, z), V(x, 1.1, z)], [U(x + 0.5, z + 0.4), V(x + 0.5, 0.5, z + 0.4)],
      [U(x + 1.1, z + 0.5), V(x + 1.1, 0.06, z + 0.5)]], '#1b1e22', 0.055);
    shadow(dl, x, z, 0.3, 0.3, 0.5);
  };

  /* 팔레트 잭 */
  A.palletJack = function (dl, x, z, yaw) {
    var c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    box(dl, x - 0.5, 0.08, z - 0.24, x + 0.5, 0.2, z + 0.24, '#c0561f', { topK: 0.24 });
    box(dl, x + 0.5, 0.2, z - 0.1, x + 0.62, 1.15, z + 0.1, '#2f333a', { topK: 0.2 });
    box(dl, x + 0.62, 1.1, z - 0.3, x + 0.7, 1.22, z + 0.3, '#3f454d', { topK: 0.22 });
    box(dl, x - 0.5, 0.02, z - 0.3, x - 0.05, 0.1, z - 0.16, '#7d848d', { topK: 0.2 });
    box(dl, x - 0.5, 0.02, z + 0.16, x - 0.05, 0.1, z + 0.3, '#7d848d', { topK: 0.2 });
    vcyl(dl, x + 0.42, z, 0.1, 0, 0.14, '#1c1f23', { rim: false });
    shadow(dl, x, z, 0.6, 0.3, 0.5);
  };

  /* 매달린 스테이션 표지 */
  A.hangSign = function (dl, x, y, z, tag, label, warn) {
    dl.line([[U(x - 0.7, z), V(x - 0.7, y + 0.34, z)], [U(x - 0.7, z), V(x - 0.7, y + 1.9, z)]], '#4e545c', 0.03);
    dl.line([[U(x + 0.7, z), V(x + 0.7, y + 0.34, z)], [U(x + 0.7, z), V(x + 0.7, y + 1.9, z)]], '#4e545c', 0.03);
    box(dl, x - 0.86, y - 0.3, z - 0.04, x + 0.86, y + 0.34, z + 0.04, warn ? '#c58f1c' : '#20262d', { topK: 0.2, rim: true, rimA: 0.24 });
    box(dl, x - 0.86, y - 0.3, z + 0.045, x + 0.86, y - 0.26, z + 0.05, '#c9a227', { top: false, fx: false, fz: true });
    wallText(dl, tag + '  ' + label, x, y + 0.1, z + 0.06, 1, { size: 26, color: warn ? '#241a06' : '#f2d17a', h: 0.17, weight: 900, pad: 2 });
  };

  /* ───────────────────────────── 추가 산업 소품 ───────────────────────────── */
  A.bollard = function (dl, x, z) {
    vcyl(dl, x, z, 0.09, 0, 0.82, '#d8a52a', { rim: true });
    vcyl(dl, x, z, 0.095, 0.52, 0.62, '#e8ebef', { rim: false });
    vcyl(dl, x, z, 0.13, 0, 0.05, '#33373d', { rim: false });
    shadow(dl, x, z, 0.18, 0.18, 0.6);
  };

  A.cableReel = function (dl, x, z, r) {
    r = r || 0.62;
    var p = new Path2D();
    /* 축을 x 방향으로 눕힌 릴 */
    var wx = r * 0.55;
    vcyl(dl, x - wx, z, r, 0.06, 0.12, '#6b5133', { rim: false });
    vcyl(dl, x + wx, z, r, 0.06, 0.12, '#6b5133', { rim: false });
    box(dl, x - wx, 0.12, z - r * 0.8, x + wx, 0.12 + r * 1.2, z + r * 0.8, '#23262b', { topK: 0.12, fz: 0.06 });
    vcyl(dl, x - wx, z, r * 0.86, 0.12, 0.18, '#4a3823', { rim: false });
    vcyl(dl, x + wx, z, r * 0.86, 0.12, 0.18, '#4a3823', { rim: false });
    vcyl(dl, x - wx, z, r * 0.35, 0.12, 0.2, '#6b5133', { rim: false });
    shadow(dl, x, z, r * 1.2, r, 0.7);
  };

  A.rack = function (dl, x, z, w, h, levels) {
    levels = levels || 2;
    w = w || 2.2; h = h || 2.6;
    var zz = 0.55, i;
    for (i = 0; i < 2; i++) {
      var xx = x - w / 2 + i * w;
      box(dl, xx - 0.06, 0, z - zz - 0.06, xx + 0.06, h, z - zz + 0.06, '#e0731c', { topK: 0.2, rim: true });
      box(dl, xx - 0.06, 0, z + zz - 0.06, xx + 0.06, h, z + zz + 0.06, '#e0731c', { topK: 0.16, rim: true });
    }
    for (i = 0; i < levels + 1; i++) {
      var y = 0.25 + i * ((h - 0.3) / levels);
      box(dl, x - w / 2, y, z - zz, x + w / 2, y + 0.09, z + zz, '#8d949d', { topK: 0.2, rim: true });
      /* 적재물 */
      if (i < levels) {
        box(dl, x - w / 2 + 0.2, y + 0.09, z - 0.42, x - 0.1, y + 0.52, z + 0.42, '#a9743f', { topK: 0.18, rim: true });
        box(dl, x + 0.25, y + 0.09, z - 0.38, x + w / 2 - 0.2, y + 0.42, z + 0.38, '#b9c0c8', { topK: 0.24, rim: true });
      }
    }
    shadow(dl, x, z, w * 0.62, zz * 1.4, 0.55);
  };

  A.ladder = function (dl, x, z, yaw) {
    var i;
    for (i = 0; i < 2; i++) {
      box(dl, x - 0.3 + i * 0.6, 0, z - 0.05, x - 0.24 + i * 0.6, 2.6, z + 0.05, '#b9bfc7', { topK: 0.2 });
    }
    for (i = 0; i < 8; i++) {
      box(dl, x - 0.3, 0.25 + i * 0.3, z - 0.04, x + 0.3, 0.28 + i * 0.3, z + 0.04, '#8d949d', { topK: 0.22 });
    }
  };

  A.signPost = function (dl, x, z, txt, sub) {
    vcyl(dl, x, z, 0.05, 0, 1.5, '#8d949d', { rim: false });
    box(dl, x - 0.55, 1.15, z - 0.04, x + 0.55, 1.75, z + 0.04, '#c9a227', { topK: 0.16, rim: true });
    wallText(dl, txt, x, 1.6, z + 0.05, 1, { size: 30, color: '#1c1a12', h: 0.22, weight: 900, pad: 1 });
    if (sub) wallText(dl, sub, x, 1.3, z + 0.05, 1, { size: 18, color: '#2b2618', h: 0.12, weight: 800, pad: 1 });
    shadow(dl, x, z, 0.2, 0.2, 0.5);
  };

  /* 2층 메자닌 (뒤쪽 배경 밀도) */
  A.mezzanine = function (dl, x0, x1, z0, z1, y) {
    var x, i;
    /* 기둥 */
    for (x = x0 + 0.6; x < x1; x += 4.6) {
      box(dl, x - 0.12, 0, z0 + 0.2, x + 0.12, y, z0 + 0.44, '#4e545c', { topK: 0.16 });
      box(dl, x - 0.12, 0, z1 - 0.44, x + 0.12, y, z1 - 0.2, '#4e545c', { topK: 0.16 });
      beam(dl, [x, 0.3, z0 + 0.3], [x, y - 0.2, z1 - 0.3], 0.09, 0.09, '#3f454d');
    }
    /* 데크 */
    box(dl, x0, y, z0, x1, y + 0.16, z1, '#5b626b', { topK: 0.18, rim: true });
    /* 데크 위 적재물 */
    for (x = x0 + 1.8; x < x1 - 1; x += 3.4) {
      box(dl, x - 0.5, y + 0.16, z0 + 0.6, x + 0.5, y + 0.75, z0 + 1.5, '#a9743f', { topK: 0.2, rim: true });
      box(dl, x - 0.4, y + 0.16, z0 + 1.7, x + 0.4, y + 0.6, z0 + 2.4, '#2f6bb5', { topK: 0.18, rim: true });
    }
    /* 난간 */
    var rh = 1.05;
    for (x = x0; x <= x1; x += 1.6) {
      box(dl, x - 0.04, y + 0.16, z1 - 0.16, x + 0.04, y + 0.16 + rh, z1 - 0.06, '#d8a52a', { topK: 0.2 });
    }
    box(dl, x0, y + rh, z1 - 0.16, x1, y + rh + 0.08, z1 - 0.06, '#c69a24', { topK: 0.2 });
    box(dl, x0, y + 0.55, z1 - 0.15, x1, y + 0.62, z1 - 0.08, '#c69a24', { topK: 0.16 });
    /* 계단 */
    for (i = 0; i < 12; i++) {
      box(dl, x1 - 0.1, i * (y / 12), z1 - 1.6 + i * 0.22, x1 + 0.9, i * (y / 12) + 0.09, z1 - 1.36 + i * 0.22, '#6a717a', { topK: 0.2 });
    }
    box(dl, x1 + 0.82, 0, z1 - 1.7, x1 + 0.9, y * 0.55, z1 - 1.2, '#8d949d', { top: false });
  };

  /* 바닥 스텐실 (평면 텍스트) */
  A.floorText = function (dl, txt, x, z, w, color, alphaV) {
    var sp = textSprite(txt, { size: 44, color: color || '#e7bf55', weight: 900, pad: 2 });
    var hh = sp.h * 0.62;
    var sc = w / sp.w;
    var rot = Math.atan2(I.KY, I.KX);
    dl.img1(sp.c, U(x, z), V(x, 0, z), sp.w * sc, hh * sc, rot, alphaV == null ? 0.55 : alphaV, 0.5, 0.5);
  };
})();
