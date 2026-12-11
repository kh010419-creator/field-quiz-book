/* =============================================================================
   스마트 팩토리 타이쿤 v2 — 설비 아트 (로봇 · 차체 · 컨베이어 · 지그 · 검사)
   -----------------------------------------------------------------------------
   · 6축 로봇은 실제 관절 역기구학으로 자세를 잡고, 매 프레임 빔/관절/툴을 그린다.
   · 차체는 공정 단계(stage)에 따라 조립되어 간다 — 판넬 → 플로어 → 골격 →
     스킨 → 실러 비드 → 완성. "갑자기 뚝딱"이 아니라 실제로 붙어 나간다.
   ============================================================================= */
(function () {
  'use strict';
  var I = window.ISO, C = I.C;
  var U = I.U, V = I.V, sh = I.sh, alpha = I.alpha, PI = Math.PI;
  var poly = I.poly, box = I.box, beam = I.beam, vcyl = I.vcyl, sph = I.sph;
  var quad3 = I.quad3, disc = I.disc, ring = I.ring, shadow = I.shadow;
  var cv = I.clamp, lerp = I.lerp, rnd = I.rnd, ease = I.ease;
  var wallText = I.wallText, ellipseP = I.ellipseP, arcP = I.arcP;
  var A = window.ART;

  /* ───────────────────────────── 컨베이어 ───────────────────────────── */
  A.conveyor = function (dl, x0, x1, zc, o) {
    o = o || {};
    var zw = 1.12;                      /* 레일 간격/2 */
    var y = 0.62;                       /* 롤러 상면 */
    var i, x;
    shadow(dl, (x0 + x1) / 2, zc, (x1 - x0) / 2, 1.55, 0.85);
    /* 롤러 아래 어두운 베드 (먼저) */
    quad3(dl, [x0, y - 0.24, zc - zw], [x1, y - 0.24, zc - zw], [x1, y - 0.24, zc + zw], [x0, y - 0.24, zc + zw], '#20252b', { bias: 0.02 });
    /* 롤러 */
    var gap = 0.42;
    for (x = x0 + 0.22; x < x1 - 0.16; x += gap) {
      box(dl, x - 0.09, y - 0.08, zc - zw + 0.1, x + 0.09, y, zc + zw - 0.08, '#8f97a1', { topK: 0.34, xK: 0.06, fz: 0.2, rim: true, rimA: 0.16 });
      vcyl(dl, x, zc + zw - 0.08, 0.05, y - 0.08, y, '#c2c8d0', { rim: false });
      vcyl(dl, x, zc - zw + 0.1, 0.05, y - 0.08, y, '#5a6068', { rim: false });
    }
    /* 사이드 레일 */
    box(dl, x0, y - 0.02, zc + zw - 0.06, x1, y + 0.16, zc + zw + 0.12, '#4e555e', { topK: 0.3, rim: true, rimA: 0.24 });
    box(dl, x0, y - 0.02, zc - zw - 0.12, x1, y + 0.16, zc - zw + 0.06, '#454c55', { topK: 0.2, rim: true, rimA: 0.14 });
    /* 레일 상단 하이라이트 */
    dl.line([[U(x0, zc + zw + 0.12), V(x0, y + 0.16, zc + zw + 0.12)],
      [U(x1, zc + zw + 0.12), V(x1, y + 0.16, zc + zw + 0.12)]], alpha('#ffffff', 0.26), 0.03);
    /* 체인 가드 */
    box(dl, x0, y - 0.3, zc + zw + 0.12, x1, y - 0.06, zc + zw + 0.24, '#3d434b', { topK: 0.14 });
    /* 지지대 */
    for (x = x0 + 0.6; x <= x1 - 0.4; x += 2.4) {
      box(dl, x - 0.07, 0, zc + zw - 0.02, x + 0.07, y - 0.02, zc + zw + 0.12, '#565d66', { topK: 0.16 });
      box(dl, x - 0.07, 0, zc - zw - 0.12, x + 0.07, y - 0.02, zc - zw + 0.02, '#4a5058', { topK: 0.12 });
      box(dl, x - 0.16, 0, zc + zw - 0.06, x + 0.16, 0.06, zc + zw + 0.16, '#363b42', { topK: 0.12 });
      box(dl, x - 0.16, 0, zc - zw - 0.16, x + 0.16, 0.06, zc - zw + 0.06, '#363b42', { topK: 0.12 });
      beam(dl, [x, 0.12, zc + zw - 0.02], [x, y - 0.3, zc - zw + 0.02], 0.055, 0.055, '#4a5058');
      vcyl(dl, x - 0.1, zc + zw + 0.05, 0.028, 0.06, 0.11, '#8d949d', { rim: false });
      vcyl(dl, x + 0.1, zc + zw + 0.05, 0.028, 0.06, 0.11, '#8d949d', { rim: false });
    }
    /* 구동부 */
    var dx = x1 - 1.0;
    box(dl, dx - 0.55, 0.3, zc + zw + 0.02, dx + 0.55, 0.95, zc + zw + 0.6, '#b8761c', { topK: 0.22, rim: true });
    box(dl, dx - 0.42, 0.42, zc + zw + 0.62, dx + 0.42, 0.86, zc + zw + 0.7, '#8a5810', { top: false, fx: false, fz: true });
    for (i = 0; i < 5; i++) {
      box(dl, dx - 0.4, 0.46 + i * 0.08, zc + zw + 0.71, dx + 0.4, 0.5 + i * 0.08, zc + zw + 0.72, '#5f3c0c', { top: false, fx: false, fz: true });
    }
    vcyl(dl, dx, zc + zw + 0.3, 0.12, 0.95, 1.0, '#3b4048', { rim: false });
    /* 센서 포스트 */
    if (o.sensor) {
      box(dl, o.sensor - 0.06, 0, zc + zw + 0.16, o.sensor + 0.06, 0.9, zc + zw + 0.28, '#3f454d', { topK: 0.2 });
      box(dl, o.sensor - 0.1, 0.9, zc + zw + 0.1, o.sensor + 0.1, 1.0, zc + zw + 0.34, '#22262b', { topK: 0.2 });
      disc(dl, o.sensor + 0.02, zc + zw + 0.16, 0.035, '#ff5a3c', 0.95);
    }
  };

  /* 스키드 (차체 캐리어) */
  A.skid = function (dl, x, zc, y) {
    var y0 = y || 0.16;
    shadow(dl, x, zc, 2.4, 1.2, 0.85);
    box(dl, x - 1.9, y0 + 0.14, zc - 0.42, x + 1.9, y0 + 0.3, zc + 0.42, '#3a4048', { topK: 0.08, fx: -0.12, fz: -0.06 });
    box(dl, x - 2.25, y0, zc - 0.95, x + 2.25, y0 + 0.14, zc - 0.72, '#6b727c', { topK: 0.26, rim: true, rimA: 0.2 });
    box(dl, x - 2.25, y0, zc + 0.72, x + 2.25, y0 + 0.14, zc + 0.95, '#5d646d', { topK: 0.22, rim: true, rimA: 0.14 });
    var i;
    for (i = 0; i < 3; i++) {
      var sx = x - 1.6 + i * 1.6;
      box(dl, sx - 0.09, y0 + 0.14, zc - 0.8, sx + 0.09, y0 + 0.22, zc + 0.8, '#5a616a', { topK: 0.16 });
      box(dl, sx - 0.14, y0, zc - 0.9, sx + 0.14, y0 + 0.16, zc + 0.9, '#3a4048', { topK: 0.14 });
    }
    /* 차체 받침 핀 */
    vcyl(dl, x - 1.4, zc - 0.6, 0.04, y0 + 0.14, y0 + 0.22, '#9aa1aa', { rim: false });
    vcyl(dl, x + 1.4, zc - 0.6, 0.04, y0 + 0.14, y0 + 0.22, '#9aa1aa', { rim: false });
    vcyl(dl, x - 1.4, zc + 0.6, 0.04, y0 + 0.14, y0 + 0.22, '#9aa1aa', { rim: false });
    vcyl(dl, x + 1.4, zc + 0.6, 0.04, y0 + 0.14, y0 + 0.22, '#9aa1aa', { rim: false });
    /* 앞뒤 범퍼 스톱 */
    box(dl, x + 2.15, y0 + 0.14, zc - 0.5, x + 2.3, y0 + 0.34, zc + 0.5, '#33383f', { topK: 0.14 });
  };

  /* ───────────────────────────── 차체 (BIW) ───────────────────────────── */
  /* stage: 1 플로어 · 2 골격 · 3 스킨 · 4 실러 · 5 스터드 · 6 완성 */
  A.body = function (dl, x, zc, stage, o) {
    o = o || {};
    var lens = o.lod !== false;
    var gy = 0.58;                     /* 플로어 상면 */
    var belt = 1.06, roof = 1.51, sill = 0.74;
    var X0 = x - 2.1, X1 = x + 2.1, W = 0.86;
    var mtl = o.paint || '#b3bac3';
    stage = stage || 1;

    /* far side (z < 0) 먼저 */
    var zf = zc - W, zn = zc + W;

    /* ── 1. 플로어 팬 ── */
    box(dl, x - 1.92, gy - 0.06, zc - 0.8, x + 1.92, gy, zc + 0.8, '#b6bdc6', { topK: 0.2, rim: true, rimA: 0.18 });
    box(dl, x - 1.2, gy, zc - 0.2, x + 1.2, gy + 0.09, zc + 0.2, '#aab1ba', { topK: 0.22 });
    /* 크로스 멤버 */
    var i;
    for (i = 0; i < 5; i++) {
      var mx = x - 1.6 + i * 0.75;
      box(dl, mx - 0.05, gy - 0.16, zc - 0.78, mx + 0.05, gy - 0.04, zc + 0.78, '#8f969f', { topK: 0.1, fz: -0.05 });
    }
    /* 사이드 실 */
    box(dl, x - 2.02, gy - 0.08, zf - 0.02, x + 2.02, sill, zf + 0.14, mtl, { topK: 0.26, rim: true });
    box(dl, x - 2.02, gy - 0.08, zn - 0.14, x + 2.02, sill, zn + 0.02, mtl, { topK: 0.2, rim: true });

    if (stage >= 2) {
      /* 파이어월 · 대시 */
      quad3(dl, [x + 0.86, gy, zc - 0.78], [x + 0.86, gy, zc + 0.78],
        [x + 0.92, 1.02, zc + 0.72], [x + 0.92, 1.02, zc - 0.72], '#aeb5be', { bias: 0.06 });
      /* 카울 */
      box(dl, x + 0.9, 1.0, zc - 0.7, x + 1.06, 1.1, zc + 0.7, mtl, { topK: 0.28, rim: true });
      /* 앞 크로스 멤버 */
      box(dl, x + 1.6, 0.6, zc - 0.72, x + 2.06, 0.8, zc + 0.72, '#a9b0b9', { topK: 0.18, rim: true });
      /* 리어 패널 */
      quad3(dl, [x - 2.05, gy, zc - 0.8], [x - 2.05, gy, zc + 0.8],
        [x - 1.5, 1.14, zc + 0.78], [x - 1.5, 1.14, zc - 0.78], '#b3bac3', { bias: 0.02 });
      /* 먼 쪽 기둥 */
      beam(dl, [x + 1.0, sill, zf + 0.08], [x + 0.5, roof, zf + 0.24], 0.1, 0.11, mtl);
      beam(dl, [x - 0.16, sill, zf + 0.08], [x - 0.2, roof, zf + 0.22], 0.1, 0.1, mtl);
      beam(dl, [x - 1.46, sill, zf + 0.08], [x - 1.14, roof, zf + 0.3], 0.1, 0.11, mtl);
      beam(dl, [x + 0.5, roof, zf + 0.24], [x - 1.14, roof - 0.02, zf + 0.3], 0.09, 0.09, mtl);
      /* 실내(어두운 공간) */
      quad3(dl, [x + 0.5, 1.06, zf + 0.2], [x + 0.5, 1.06, zn - 0.2], [x - 1.12, 1.06, zn - 0.22], [x - 1.12, 1.06, zf + 0.22], '#20262c', { bias: 0.12 });
      /* 지붕 크로스 보우 */
      var bows = [x + 0.5, x - 0.18, x - 0.8, x - 1.14];
      var bi;
      for (bi = 0; bi < bows.length; bi++) {
        beam(dl, [bows[bi], roof - 0.02, zf + 0.24], [bows[bi], roof - 0.02, zn - 0.24], 0.08, 0.08, '#a9b0b9');
      }
    }

    /* ── 스킨 (stage>=3) ── */
    if (stage >= 3) {
      /* 먼 쪽 창문 (어두운 유리) */
      var wz = zf + 0.02;
      quad3(dl, [x + 0.52, 1.1, wz], [x - 0.18, 1.1, wz], [x - 0.18, 1.44, wz], [x + 0.46, 1.44, wz], '#26404e', { bias: 0.12 });
      quad3(dl, [x - 0.24, 1.1, wz], [x - 1.12, 1.1, wz], [x - 1.12, 1.42, wz], [x - 0.26, 1.42, wz], '#223a47', { bias: 0.1 });
      /* 먼 쪽 도어 스킨 */
      quad3(dl, [x + 1.96, sill, zf + 0.02], [x - 1.98, sill, zf + 0.02],
        [x - 1.98, 1.06, zf + 0.02], [x + 1.96, 1.06, zf + 0.02], mtl,
        { bias: 0.02, g2: ['#767d86', '#565c64'], edge: true, edgeA: 0.10 });
    }

    /* ── 가까운 쪽 (z > 0) ── */
    if (stage >= 2) {
      beam(dl, [x + 0.5, roof, zn - 0.24], [x - 1.14, roof - 0.02, zn - 0.3], 0.09, 0.09, mtl);
      beam(dl, [x - 1.46, sill, zn - 0.08], [x - 1.14, roof, zn - 0.3], 0.1, 0.11, mtl);
      beam(dl, [x - 0.16, sill, zn - 0.08], [x - 0.2, roof, zn - 0.22], 0.1, 0.1, mtl);
      beam(dl, [x + 1.0, sill, zn - 0.08], [x + 0.5, roof, zn - 0.24], 0.1, 0.11, mtl);
      /* A필러 헤더 */
      beam(dl, [x + 0.5, roof, zn - 0.24], [x + 0.5, roof, zf + 0.24], 0.08, 0.09, '#b6bdc6');
    }
    if (stage >= 3) {
      var vn = zn - 0.02;
      /* 가까운 쪽 유리 */
      quad3(dl, [x + 0.46, 1.44, vn], [x - 0.18, 1.44, vn], [x - 0.18, 1.1, vn], [x + 0.52, 1.1, vn], '#2c4b5c',
        { bias: 0.16, g2: ['#3f6678', '#1c2d37'] });
      quad3(dl, [x - 0.26, 1.42, vn], [x - 0.26, 1.1, vn], [x - 1.12, 1.1, vn], [x - 1.12, 1.42, vn], '#284554',
        { bias: 0.14, g2: ['#3a5f70', '#1d2f39'] });
      /* 유리 반사 */
      if (lens) {
        dl.line([[U(x + 0.2, vn), V(x + 0.2, 1.36, vn)], [U(x - 0.1, vn), V(x - 0.1, 1.16, vn)]], alpha('#9fd3e6', 0.35), 0.05);
      }
      /* 가까운 쪽 도어 스킨 */
      quad3(dl, [x - 1.98, 1.06, vn], [x - 1.98, sill, vn], [x + 1.96, sill, vn], [x + 1.96, 1.06, vn], mtl,
        { bias: 0.06, g2: ['#cfd6de', '#8b949f'], edge: true, edgeA: 0.18 });
      /* 하단 그림자 · 사이드 몰딩 */
      dl.line([[U(x - 1.96, vn), V(x - 1.96, sill + 0.02, vn)], [U(x + 1.96, vn), V(x + 1.96, sill + 0.02, vn)]],
        alpha('#5b626b', 0.55), 0.05);
      /* 도어 분할선 · 손잡이 */
      if (lens) {
        dl.line([[U(x - 0.22, vn), V(x - 0.22, 0.76, vn)], [U(x - 0.22, vn), V(x - 0.22, 1.05, vn)]], alpha('#7d848d', 0.55), 0.022);
        dl.line([[U(x + 1.24, vn), V(x + 1.24, 0.76, vn)], [U(x + 1.24, vn), V(x + 1.24, 1.05, vn)]], alpha('#7d848d', 0.5), 0.02);
        box(dl, x + 0.42, 0.94, vn + 0.005, x + 0.66, 1.0, vn + 0.04, '#8b929b', { topK: 0.2 });
        box(dl, x - 0.9, 0.94, vn + 0.005, x - 0.66, 1.0, vn + 0.04, '#8b929b', { topK: 0.2 });
      }
      /* 휠 아치 (가까운 쪽) */
      var arch = function (ax, az) {
        var p = new Path2D();
        var cu = U(ax, az), cv0 = V(ax, 0, az);
        var rx = 0.44 * I.KX, ry = 0.44 * I.KY;
        p.ellipse(cu, cv0, rx, ry, 0, PI, 0, true);
        dl.push(p, null, alpha('#4a5058', 0.9), 0.09);
        var p2 = new Path2D();
        p2.ellipse(cu, cv0, rx * 0.92, ry * 0.92, 0, PI, 0, true);
        dl.push(p2, null, alpha('#2a2f36', 0.8), 0.04);
      };
      arch(x + 1.36, zn - 0.03);
      arch(x - 1.4, zn - 0.03);
      arch(x + 1.36, zf + 0.03);
      arch(x - 1.4, zf + 0.03);
      /* 루프 패널 */
      quad3(dl, [x + 0.54, roof, zn - 0.28], [x + 0.5, roof, zf + 0.26],
        [x - 1.14, roof - 0.02, zf + 0.3], [x - 1.14, roof - 0.02, zn - 0.3], '#d8dee6',
        { bias: 0.14, g2: ['#e4eaf1', '#9aa4b0'], edge: true, edgeA: 0.26 });
      /* 앞유리 */
      quad3(dl, [x + 0.52, 1.44, zn - 0.26], [x + 0.52, 1.44, zf + 0.26],
        [x + 1.0, 1.1, zf + 0.2], [x + 1.0, 1.1, zn - 0.2], '#35586a',
        { bias: 0.2, g2: ['#6b95a8', '#233744'], edge: true, edgeA: 0.14 });
      /* 뒷유리 */
      quad3(dl, [x - 1.16, 1.42, zf + 0.3], [x - 1.16, 1.42, zn - 0.3],
        [x - 1.48, 1.1, zn - 0.26], [x - 1.48, 1.1, zf + 0.26], '#2f4e5c',
        { bias: 0.16, g2: ['#557d8e', '#1f3039'] });
      /* 본넷 */
      quad3(dl, [x + 1.02, 1.1, zf + 0.22], [x + 1.02, 1.1, zn - 0.22],
        [x + 2.08, 0.88, zn - 0.18], [x + 2.08, 0.88, zf + 0.18], mtl,
        { bias: 0.2, g2: ['#dde4ec', '#96a0ab'], edge: true, edgeA: 0.22 });
      /* 프론트 페시아 */
      quad3(dl, [x + 2.08, 0.88, zf + 0.2], [x + 2.08, 0.88, zn - 0.2],
        [x + 2.1, 0.58, zn - 0.24], [x + 2.1, 0.58, zf + 0.24], '#a7aeb7', { bias: 0.05 });
      /* 헤드램프 리세스 */
      box(dl, x + 2.06, 0.74, zn - 0.36, x + 2.12, 0.84, zn - 0.14, '#5d7f8e', { topK: 0.2 });
      box(dl, x + 2.06, 0.74, zf + 0.14, x + 2.12, 0.84, zf + 0.36, '#547486', { topK: 0.2 });
      /* 그릴 */
      quad3(dl, [x + 2.11, 0.6, zf + 0.34], [x + 2.11, 0.6, zn - 0.34], [x + 2.11, 0.74, zn - 0.34], [x + 2.11, 0.74, zf + 0.34], '#33383f', { bias: 0.08 });
      for (i = 0; i < 2; i++) {
        quad3(dl, [x + 2.115, 0.62, zf + 0.38 + 0], [x + 2.115, 0.62, zn - 0.38], [x + 2.115, 0.64, zn - 0.38], [x + 2.115, 0.64, zf + 0.38], '#7d848d', { bias: 0.1 });
      }
      /* 트렁크 */
      quad3(dl, [x - 1.48, 1.1, zf + 0.24], [x - 1.48, 1.1, zn - 0.24],
        [x - 2.06, 0.92, zn - 0.2], [x - 2.06, 0.92, zf + 0.2], mtl,
        { bias: 0.14, g2: ['#d6dde5', '#8f98a3'], edge: true, edgeA: 0.18 });
      /* 리어 페시아 */
      quad3(dl, [x - 2.06, 0.92, zn - 0.22], [x - 2.06, 0.92, zf + 0.22],
        [x - 2.1, 0.6, zf + 0.26], [x - 2.1, 0.6, zn - 0.26], '#9ea5ae', { bias: 0.06 });
      /* 테일램프 */
      box(dl, x - 2.12, 0.74, zn - 0.34, x - 2.06, 0.86, zn - 0.1, '#8d2f28', { topK: 0.2 });
      box(dl, x - 2.12, 0.74, zf + 0.1, x - 2.06, 0.86, zf + 0.34, '#8d2f28', { topK: 0.2 });
      /* 사이드 미러 */
      if (lens) {
        box(dl, x + 0.7, 1.12, zn + 0.02, x + 0.88, 1.2, zn + 0.22, '#3b4149', { topK: 0.2 });
        box(dl, x + 0.7, 1.12, zf - 0.22, x + 0.88, 1.2, zf - 0.02, '#3b4149', { topK: 0.2 });
      }
      /* 판넬 단차 · 루프 레일 */
      dl.line([[U(x + 1.02, vn + 0.01), V(x + 1.02, 1.11, vn + 0.01)],
        [U(x + 2.06, vn + 0.01), V(x + 2.06, 0.89, vn + 0.01)]], alpha('#6e7680', 0.6), 0.025);
      dl.line([[U(x + 0.54, zn - 0.27), V(x + 0.54, 1.5, zn - 0.27)],
        [U(x - 1.14, zn - 0.29), V(x - 1.14, 1.48, zn - 0.29)]], alpha('#7d858f', 0.55), 0.03);
      /* 벨트라인 크롬 */
      dl.line([[U(x - 1.96, vn + 0.01), V(x - 1.96, 1.06, vn + 0.01)],
        [U(x + 1.96, vn + 0.01), V(x + 1.96, 1.06, vn + 0.01)]], alpha('#eef2f7', 0.4), 0.03);
    }
    if (stage >= 4) {
      /* 실러 비드 — 노란 회색 실런트 라인 */
      var bead = alpha('#e2cf8f', 0.85);
      dl.line([[U(x + 1.0, zn - 0.18), V(x + 1.0, 1.11, zn - 0.18)],
        [U(x + 2.05, zn - 0.14), V(x + 2.05, 0.89, zn - 0.14)]], bead, 0.045);
      dl.line([[U(x - 1.48, zn - 0.2), V(x - 1.48, 1.11, zn - 0.2)],
        [U(x - 2.04, zn - 0.16), V(x - 2.04, 0.93, zn - 0.16)]], bead, 0.045);
      dl.line([[U(x + 0.54, zn - 0.27), V(x + 0.54, 1.49, zn - 0.27)],
        [U(x - 1.14, zn - 0.29), V(x - 1.14, 1.47, zn - 0.29)]], bead, 0.04);
      /* 도어 실러 */
      dl.line([[U(x + 1.24, vn + 0.01), V(x + 1.24, 0.76, vn + 0.01)],
        [U(x + 1.24, vn + 0.01), V(x + 1.24, 1.05, vn + 0.01)]], bead, 0.035);
    }
    if (stage >= 5) {
      /* 스터드 용접 자국 */
      var sx2, sz2;
      for (sx2 = -1.3; sx2 < 1.3; sx2 += 0.32) {
        for (sz2 = -0.42; sz2 <= 0.42; sz2 += 0.42) {
          disc(dl, x + sx2, zc + sz2, 0.022, '#8d949d', roof + 0.005);
        }
      }
    }
  };

  /* ───────────────────────────── 지그 ───────────────────────────── */
  A.jig = function (dl, x, zc) {
    var i;
    shadow(dl, x, zc, 2.4, 1.5, 0.8);
    /* 베이스 프레임 */
    box(dl, x - 2.1, 0.42, zc - 1.15, x + 2.1, 0.56, zc - 1.0, '#7a828c', { topK: 0.26, rim: true });
    box(dl, x - 2.1, 0.42, zc + 1.0, x + 2.1, 0.56, zc + 1.15, '#6e767f', { topK: 0.22, rim: true });
    box(dl, x - 2.1, 0.42, zc - 1.15, x - 1.95, 0.56, zc + 1.15, '#7a828c', { topK: 0.24 });
    box(dl, x + 1.95, 0.42, zc - 1.15, x + 2.1, 0.56, zc + 1.15, '#6e767f', { topK: 0.2 });
    for (i = 0; i < 4; i++) {
      var lx = x - 1.7 + (i % 2) * 3.4, lz = zc - 0.95 + Math.floor(i / 2) * 1.9;
      box(dl, lx - 0.08, 0, lz - 0.08, lx + 0.08, 0.42, lz + 0.08, '#4b5159', { topK: 0.14 });
      box(dl, lx - 0.18, 0, lz - 0.18, lx + 0.18, 0.06, lz + 0.18, '#3b4048', { topK: 0.1 });
    }
    /* 클램프 유닛 */
    for (i = 0; i < 4; i++) {
      var cx = x - 1.5 + i * 1.0;
      var cz = i % 2 ? zc + 0.95 : zc - 0.95;
      box(dl, cx - 0.13, 0.56, cz - 0.16, cx + 0.13, 0.86, cz + 0.16, '#3b4149', { topK: 0.18, rim: true });
      box(dl, cx - 0.06, 0.86, cz - 0.05, cx + 0.2, 0.94, cz + 0.05, '#cfd4da', { topK: 0.26 });
      beam(dl, [cx + 0.18, 0.9, cz], [cx + 0.18, 1.02, cz], 0.05, 0.05, '#b9bfc7');
      /* 에어 실린더 */
      vcyl(dl, cx, cz + 0.24, 0.06, 0.56, 0.8, '#8d949d', { rim: false });
      /* 호스 */
      dl.line([[U(cx, cz + 0.24), V(cx, 0.8, cz + 0.24)],
        [U(cx - 0.2, cz + 0.36), V(cx - 0.2, 0.72, cz + 0.36)],
        [U(cx - 0.34, cz + 0.5), V(cx - 0.34, 0.52, cz + 0.5)]], '#1b1e22', 0.035);
    }
    /* 로케이팅 핀 */
    vcyl(dl, x + 0.5, zc - 0.62, 0.035, 0.56, 0.78, '#c9ced5', { rim: false });
    vcyl(dl, x - 0.7, zc + 0.62, 0.035, 0.56, 0.78, '#c9ced5', { rim: false });
    /* 밸브 매니폴드 */
    box(dl, x + 1.6, 0.56, zc + 1.05, x + 1.95, 0.78, zc + 1.2, '#2f6bb5', { topK: 0.2 });
    /* 지그 타워 · 라벨 */
    box(dl, x - 2.05, 0.56, zc + 1.02, x - 1.85, 1.5, zc + 1.18, '#4a5058', { topK: 0.16, rim: true });
    wallText(dl, 'JIG-01', x - 1.95, 1.36, zc + 1.2, 1, { size: 18, color: '#d8a52a', h: 0.14, pad: 0 });
  };

  /* ───────────────────────────── 판넬 디스태커 ───────────────────────────── */
  A.destacker = function (dl, x, zc) {
    /* 리프트 테이블 + 판넬 스택 */
    box(dl, x - 1.1, 0, zc - 0.9, x + 1.1, 0.5, zc + 0.9, '#3f454d', { topK: 0.1, rim: true });
    for (var s = 0; s < 12; s++) {
      var sy2 = 0.52 + s * 0.07;
      box(dl, x - 1.0, sy2, zc - 0.8, x + 1.0, sy2 + 0.048, zc + 0.8, '#a4acb6', { topK: 0.24, xK: -0.22, fz: -0.04 });
      dl.line([[U(x - 1.0, zc - 0.8), V(x - 1.0, sy2 + 0.05, zc - 0.8)],
        [U(x + 1.0, zc - 0.8), V(x + 1.0, sy2 + 0.05, zc - 0.8)],
        [U(x + 1.0, zc + 0.8), V(x + 1.0, sy2 + 0.05, zc + 0.8)]], alpha('#e8edf3', 0.4), 0.018);
    }
    /* 프레임 포스트 */
    var p;
    for (p = 0; p < 4; p++) {
      var px = x + (p % 2 ? 1.05 : -1.05), pz = zc + (p < 2 ? -0.92 : 0.92);
      box(dl, px - 0.06, 0, pz - 0.06, px + 0.06, 1.9, pz + 0.06, '#5f666f', { topK: 0.2 });
    }
    box(dl, x - 1.11, 1.84, zc - 0.98, x + 1.11, 1.98, zc + 0.98, '#4c525a', { topK: 0.2, rim: true });
    /* 격자 레일 */
    for (p = 0; p < 5; p++) {
      box(dl, x - 1.0 + p * 0.5, 1.8, zc - 0.9, x - 0.96 + p * 0.5, 1.86, zc + 0.9, '#3c424a', { topK: 0.1 });
    }
    /* 더블 블랭크 감지 센서 */
    box(dl, x + 0.9, 1.5, zc + 0.9, x + 1.02, 1.62, zc + 1.0, '#2b3037', { topK: 0.2 });
    disc(dl, x + 0.96, zc + 1.02, 0.03, '#3fbf72', 1.56);
    shadow(dl, x, zc, 1.4, 1.1, 0.85);
  };

  /* ───────────────────────────── 실러 공급 유닛 ───────────────────────────── */
  A.sealerUnit = function (dl, x, zc) {
    box(dl, x - 0.7, 0, zc - 0.45, x + 0.7, 1.4, zc + 0.45, '#c9ced5', { topK: 0.22, rim: true });
    box(dl, x - 0.62, 0.15, zc + 0.46, x + 0.62, 1.3, zc + 0.47, '#b6bcc4', { top: false, fx: false, fz: true });
    /* 게이지 */
    disc(dl, x - 0.3, zc + 0.49, 0.11, '#1d2229', 1.2);
    disc(dl, x - 0.3, zc + 0.5, 0.085, '#eaeef3', 1.21);
    disc(dl, x - 0.3, zc + 0.51, 0.015, '#c0392b', 1.22);
    /* 펌프 · 배관 */
    vcyl(dl, x + 0.35, zc + 0.2, 0.16, 1.4, 1.62, '#8d949d', { rim: false });
    dl.line([[U(x + 0.35, zc + 0.2), V(x + 0.35, 1.6, zc + 0.2)],
      [U(x + 0.35, zc + 0.5), V(x + 0.35, 1.45, zc + 0.5)],
      [U(x + 0.9, zc + 0.6), V(x + 0.9, 0.8, zc + 0.6)]], '#20242a', 0.06);
    /* 실러 드럼 */
    A.drum(dl, x + 1.5, zc + 0.1, '#2f6bb5');
    A.drumLabel(dl, x + 1.5, zc + 0.1, 'SEALER');
    /* 압력 조절 밸브 */
    box(dl, x - 0.6, 1.4, zc + 0.3, x - 0.2, 1.62, zc + 0.5, '#3b4149', { topK: 0.2, rim: true });
    vcyl(dl, x - 0.4, zc + 0.4, 0.09, 1.62, 1.72, '#c0392b', { rim: false });
    shadow(dl, x, zc, 0.9, 0.7, 0.7);
  };

  /* ───────────────────────────── 스터드 피더 ───────────────────────────── */
  A.studFeeder = function (dl, x, zc) {
    box(dl, x - 0.55, 0, zc - 0.4, x + 0.55, 1.1, zc + 0.4, '#c9ced5', { topK: 0.2, rim: true });
    box(dl, x - 0.5, 1.1, zc - 0.35, x + 0.5, 1.35, zc + 0.35, '#aab1ba', { topK: 0.18 });
    /* 호퍼 콘 */
    vcyl(dl, x, zc, 0.32, 1.35, 1.62, '#b6bcc4', { rim: true });
    disc(dl, x, zc, 0.3, '#5d646d', 1.63);
    disc(dl, x, zc, 0.24, '#8d949d', 1.64);
    /* 스터드 튜브 */
    dl.line([[U(x, zc), V(x, 1.62, zc)],
      [U(x + 0.1, zc + 0.18), V(x + 0.1, 1.7, zc + 0.18)],
      [U(x + 0.7, zc + 0.3), V(x + 0.7, 1.15, zc + 0.3)]], '#20242a', 0.05);
    /* 스터드 소량 */
    for (var i = 0; i < 6; i++) {
      vcyl(dl, x - 0.12 + (i % 3) * 0.12, zc - 0.08 + Math.floor(i / 3) * 0.14, 0.018, 1.64, 1.72, '#c9ced5', { rim: false });
    }
    disc(dl, x - 0.3, zc + 0.41, 0.04, '#3fbf72', 0.9);
    shadow(dl, x, zc, 0.75, 0.6, 0.7);
  };

  /* ───────────────────────────── 비전 검사 게이트 ───────────────────────────── */
  A.visionGate = function (dl, x, zc, on) {
    var z0 = zc - 1.7, z1 = zc + 1.7;
    /* 포털 */
    box(dl, x - 0.18, 0, z0 - 0.16, x + 0.18, 2.9, z0 + 0.16, '#4f555d', { topK: 0.2, rim: true });
    box(dl, x - 0.18, 0, z1 - 0.16, x + 0.18, 2.9, z1 + 0.16, '#4f555d', { topK: 0.2, rim: true });
    box(dl, x - 0.22, 2.9, z0 - 0.2, x + 0.22, 3.2, z1 + 0.2, '#585f68', { topK: 0.24, rim: true });
    /* 상단 카메라 바 */
    box(dl, x - 0.16, 2.62, z0 + 0.4, x + 0.16, 2.86, z1 - 0.4, '#2f353c', { topK: 0.18, rim: true });
    var i;
    for (i = 0; i < 4; i++) {
      var cz = z0 + 0.6 + i * ((z1 - z0 - 1.2) / 3);
      box(dl, x - 0.13, 2.45, cz - 0.1, x + 0.13, 2.62, cz + 0.1, '#1d2228', { topK: 0.2 });
      vcyl(dl, x, cz, 0.055, 2.38, 2.45, '#20242a', { rim: false });
      disc(dl, x, cz, 0.09, on ? alpha('#5fe3b0', 0.5) : alpha('#26303a', 0.6), 2.36);
      if (on) disc(dl, x, cz, 0.5, alpha('#4fd4a0', 0.06), 0.02);
    }
    /* 측면 라이트 바 (링 조명) */
    box(dl, x - 0.12, 1.0, z0 + 0.05, x + 0.12, 2.2, z0 + 0.17, on ? '#cfe9ff' : '#3a424a', { topK: 0.3 });
    box(dl, x - 0.12, 1.0, z1 - 0.17, x + 0.12, 2.2, z1 - 0.05, on ? '#cfe9ff' : '#3a424a', { topK: 0.3 });
    /* HMI 모니터 */
    box(dl, x + 0.9, 0.9, z0 - 0.05, x + 1.5, 1.85, z0 + 0.3, '#3b4149', { topK: 0.16, rim: true });
    quad3(dl, [x + 0.98, 1.15, z0 + 0.31], [x + 1.42, 1.15, z0 + 0.31],
      [x + 1.42, 1.75, z0 + 0.31], [x + 0.98, 1.75, z0 + 0.31], on ? '#2f7d78' : '#1c2a33', { bias: 0.2 });
    if (on) {
      for (i = 0; i < 5; i++) {
        dl.line([[U(x + 1.02, z0 + 0.32), V(x + 1.02, 1.24 + i * 0.1, z0 + 0.32)],
          [U(x + 1.14 + (i % 3) * 0.08, z0 + 0.32), V(x + 1.14 + (i % 3) * 0.08, 1.24 + i * 0.1, z0 + 0.32)]],
          alpha('#9ff0e2', 0.75), 0.035);
      }
    }
    /* 스캔 빛 */
    if (on) {
      quad3(dl, [x - 0.02, 0, z0 + 0.3], [x + 0.02, 0, z0 + 0.3], [x + 0.02, 2.4, z1 - 0.3], [x - 0.02, 2.4, z1 - 0.3], '#7fe8c8', { bias: 0.4, alpha: 0.10 });
    }
    shadow(dl, x, zc, 0.9, 1.9, 0.55);
  };

  /* ───────────────────────────── 행거 이송 갠트리 ───────────────────────────── */
  A.hangGantry = function (dl, x, zc) {
    var z0 = zc - 2.0, z1 = zc + 2.0;
    box(dl, x - 0.3, 0, z0 - 0.3, x + 0.3, 4.6, z0 + 0.3, '#5a616a', { topK: 0.2, rim: true });
    box(dl, x - 0.3, 0, z1 - 0.3, x + 0.3, 4.6, z1 + 0.3, '#5a616a', { topK: 0.2, rim: true });
    /* 상부 크레인 빔 */
    box(dl, x - 0.35, 4.6, z0 - 0.3, x + 0.35, 4.95, z1 + 0.3, '#d8a52a', { topK: 0.28, rim: true });
    box(dl, x - 0.25, 4.4, z0 - 0.2, x + 0.25, 4.6, z1 + 0.2, '#4c525a', { topK: 0.16 });
    /* 호이스트 트롤리 */
    box(dl, x - 0.42, 4.16, zc - 0.5, x + 0.42, 4.42, zc + 0.5, '#e0a022', { topK: 0.24, rim: true });
    box(dl, x - 0.2, 4.05, zc - 0.22, x + 0.2, 4.16, zc + 0.22, '#33383f', { topK: 0.14 });
    /* 후크 · 슬링 */
    dl.line([[U(x, zc), V(x, 4.05, zc)], [U(x, zc), V(x, 2.5, zc)]], '#2b3037', 0.05);
    for (var i = 0; i < 4; i++) {
      var sx = x + (i % 2 ? 1.3 : -1.3), sz = zc + (i < 2 ? -0.6 : 0.6);
      dl.line([[U(x, zc), V(x, 2.6, zc)], [U(sx, sz), V(sx, 1.9, sz)]], '#3b4149', 0.035);
    }
    /* 베이스 가드 */
    box(dl, x - 0.42, 0, z0 - 0.42, x + 0.42, 0.35, z0 + 0.42, '#d8a52a', { topK: 0.2 });
    box(dl, x - 0.42, 0, z1 - 0.42, x + 0.42, 0.35, z1 + 0.42, '#d8a52a', { topK: 0.2 });
    shadow(dl, x, zc, 1.0, 2.0, 0.5);
  };

  /* ───────────────────────────── HMI 스탠드 ───────────────────────────── */
  A.hmiStand = function (dl, x, zc, txt, on) {
    box(dl, x - 0.12, 0, zc - 0.12, x + 0.12, 1.5, zc + 0.12, '#3b4149', { topK: 0.18 });
    box(dl, x - 0.45, 1.5, zc - 0.08, x + 0.45, 2.1, zc + 0.12, '#2b3037', { topK: 0.16, rim: true });
    quad3(dl, [x - 0.38, 1.58, zc + 0.13], [x + 0.38, 1.58, zc + 0.13],
      [x + 0.38, 2.02, zc + 0.13], [x - 0.38, 2.02, zc + 0.13], on ? '#2f6f86' : '#1b252d', { bias: 0.25 });
    if (on) {
      for (var i = 0; i < 4; i++) {
        quad3(dl, [x - 0.32, 1.66 + i * 0.08, zc + 0.14], [x - 0.1 + (i % 2) * 0.1, 1.66 + i * 0.08, zc + 0.14],
          [x - 0.1 + (i % 2) * 0.1, 1.69 + i * 0.08, zc + 0.14], [x - 0.32, 1.69 + i * 0.08, zc + 0.14], '#a8e4f2', { bias: 0.4 });
      }
    }
    if (txt) wallText(dl, txt, x, 1.35, zc + 0.13, 1, { size: 16, color: '#c9a54a', h: 0.1, pad: 0 });
  };

  /* ───────────────────────────── 6축 로봇 ───────────────────────────── */
  function Robot(o) {
    this.x = o.x; this.z = o.z;
    this.kind = o.kind || 'spot';
    this.baseH = o.baseH == null ? 0.55 : o.baseH;
    this.yaw0 = o.yaw == null ? -PI / 2 : o.yaw;
    this.seed = o.seed || Math.random() * 6;
    this.a = [this.yaw0, 0.5, -1.5, 0.4, 0];
    this.work = o.work || null;           /* function(t) -> [x,y,z] */
    this.rate = o.rate || 5.5;
    this.tipP = [0, 0, 0];
    this.working = false;
    this.active = false;
    this.carry = false;
    this.phase = o.phase || 0;
  }
  Robot.prototype.target = function (t, active) {
    var wp = this.work ? this.work(t, active) : null;
    if (!active || !wp) {
      /* 대기 자세 — 살짝 흔들림 */
      return [this.yaw0 + Math.sin(t * 0.5 + this.seed) * 0.22, 0.42 + Math.sin(t * 0.7) * 0.04, -1.62, 0.55];
    }
    var shx = this.x, shy = this.baseH + 0.86, shz = this.z;
    var dx = wp[0] - shx, dz = wp[2] - shz;
    var r = Math.sqrt(dx * dx + dz * dz);
    var v = wp[1] - shy;
    var L1 = 1.02, L2 = 0.94;
    var d2 = r * r + v * v;
    var c3 = (d2 - L1 * L1 - L2 * L2) / (2 * L1 * L2);
    c3 = Math.max(-0.98, Math.min(0.98, c3));
    var a3 = -Math.acos(c3);
    var a2 = Math.atan2(v, r) + Math.acos(Math.max(-1, Math.min(1, (d2 + L1 * L1 - L2 * L2) / (2 * Math.sqrt(d2 || 1e-4) * L1))));
    var yaw = Math.atan2(dz, dx);
    /* yaw 각도 단축 */
    var dy = yaw - this.yaw0;
    while (dy > PI) dy -= PI * 2;
    while (dy < -PI) dy += PI * 2;
    if (dy > PI / 2) dy -= PI;
    if (dy < -PI / 2) dy += PI;
    return [yaw, a2, a3, 0.42];
  };
  Robot.prototype.step = function (dt, t, active) {
    this.active = !!active;
    var tg = this.target(t, active);
    var k = 1 - Math.exp(-dt * this.rate);
    for (var i = 0; i < 4; i++) {
      var d = tg[i] - this.a[i];
      while (d > PI) d -= PI * 2;
      while (d < -PI) d += PI * 2;
      this.a[i] += d * k;
    }
    /* 작업 진동 */
    if (active) {
      this.a[2] += Math.sin(t * 17 + this.seed) * 0.006;
      this.a[1] += Math.sin(t * 13 + this.seed) * 0.004;
    }
    /* FK — 툴 끝 좌표 */
    var L1 = 1.02, L2 = 0.94, L3 = 0.52;
    var y0 = this.baseH + 0.86;
    var c1 = Math.cos(this.a[0]), s1 = Math.sin(this.a[0]);
    var s2 = Math.sin(this.a[1]), c2 = Math.cos(this.a[1]);
    var p1 = [this.x + c1 * L1 * c2, y0 + L1 * s2, this.z + s1 * L1 * c2];
    var a23 = this.a[1] + this.a[2];
    var p2 = [p1[0] + c1 * L2 * Math.cos(a23), p1[1] + L2 * Math.sin(a23), p1[2] + s1 * L2 * Math.cos(a23)];
    var a234 = a23 + this.a[3];
    var p3 = [p2[0] + c1 * L3 * Math.cos(a234), p2[1] + L3 * Math.sin(a234), p2[2] + s1 * L3 * Math.cos(a234)];
    this.p1 = p1; this.p2 = p2; this.p3 = p3;
    this.tipP = p3;
    this.working = active;
  };
  Robot.prototype.tip = function () { return this.tipP; };
  Robot.prototype.draw = function (dl) {
    var x = this.x, z = this.z, bh = this.baseH;
    var yellow = this.kind === 'pick' ? '#c9a227' : '#e0a022';
    /* 리저 (받침대) */
    box(dl, x - 0.62, 0, z - 0.62, x + 0.62, bh, z + 0.62, '#5a626b', { topK: 0.18, rim: true, rimA: 0.12 });
    box(dl, x - 0.62, bh - 0.09, z + 0.58, x + 0.62, bh, z + 0.63, '#d8a52a', { top: false, fx: false, fz: true });
    box(dl, x - 0.62, 0, z + 0.58, x + 0.62, 0.09, z + 0.63, '#d8a52a', { top: false, fx: false, fz: true });
    /* 앵커 볼트 */
    vcyl(dl, x - 0.62, z - 0.62, 0.04, bh, bh + 0.03, '#8d949d', { rim: false });
    vcyl(dl, x + 0.62, z - 0.62, 0.04, bh, bh + 0.03, '#8d949d', { rim: false });
    vcyl(dl, x - 0.62, z + 0.62, 0.04, bh, bh + 0.03, '#8d949d', { rim: false });
    vcyl(dl, x + 0.62, z + 0.62, 0.04, bh, bh + 0.03, '#8d949d', { rim: false });
    /* 베이스 */
    vcyl(dl, x, z, 0.46, bh, bh + 0.12, '#3b4047', { rim: true });
    vcyl(dl, x, z, 0.4, bh + 0.12, bh + 0.2, yellow, { rim: true });
    /* 턴테이블 */
    vcyl(dl, x, z, 0.34, bh + 0.2, bh + 0.5, yellow, { rim: true });
    /* 케이블 덕트 */
    dl.line([[U(x - 0.34, z + 0.2), V(x - 0.34, bh + 0.3, z + 0.2)],
      [U(x - 0.5, z + 0.42), V(x - 0.5, bh + 0.6, z + 0.42)],
      [U(x - 0.42, z + 0.66), V(x - 0.42, bh + 1.0, z + 0.4)]], '#1b1e22', 0.07);
    /* 카운터 웨이트 */
    var c1 = Math.cos(this.a[0]), s1 = Math.sin(this.a[0]);
    box(dl, x - c1 * 0.42 - 0.16, bh + 0.4, z - s1 * 0.42 - 0.16,
      x - c1 * 0.42 + 0.16, bh + 0.76, z - s1 * 0.42 + 0.16, '#3b4047', { topK: 0.18, rim: true });
    /* 어깨 하우징 */
    var y0 = bh + 0.86;
    box(dl, x - 0.22, bh + 0.5, z - 0.22, x + 0.22, y0 + 0.16, z + 0.22, yellow, { topK: 0.26, rim: true });
    sph(dl, x, bh + 0.78, z, 0.26, '#2f333a');
    /* 1축 → 엘보 */
    beam(dl, [x, y0, z], this.p1, 0.3, 0.34, yellow, { bias: 0.02 });
    /* 엘보 관절 */
    sph(dl, this.p1[0], this.p1[1], this.p1[2], 0.21, '#2b2f35');
    discRing(dl, this.p1, this.a[0] + PI / 2, 0.19, yellow);
    /* 2축 → 손목 */
    beam(dl, this.p1, this.p2, 0.23, 0.26, yellow, { bias: 0.04 });
    sph(dl, this.p2[0], this.p2[1], this.p2[2], 0.15, '#2b2f35');
    /* 손목 → 툴 */
    beam(dl, this.p2, this.p3, 0.15, 0.17, '#4a5058', { bias: 0.05 });
    /* 드레스팩 케이블 (암을 따라) */
    var p1 = this.p1, p2 = this.p2, p3 = this.p3;
    dl.line([[U(x - 0.1 * c1, z - 0.1 * s1), V(x - 0.1 * c1, bh + 0.55, z - 0.1 * s1)],
      [U(p1[0] - 0.22 * c1, p1[2] - 0.22 * s1), V(p1[0] - 0.22 * c1, p1[1] - 0.16, p1[2] - 0.22 * s1)],
      [U(p2[0] - 0.16 * c1, p2[2] - 0.16 * s1), V(p2[0] - 0.16 * c1, p2[1] - 0.12, p2[2] - 0.16 * s1)],
      [U(p3[0], p3[2]), V(p3[0], p3[1], p3[2])]], '#1b1e22', 0.055);
    /* 툴 */
    this.drawTool(dl);
    /* 브랜드 플레이트 */
    wallText(dl, 'KROONG', x, bh + 0.18, z + 0.47, 1, { size: 18, color: 'rgba(30,32,36,.75)', h: 0.09, pad: 0 });
  };
  function discRing(dl, p, ang, r, col) {
    /* 관절 측면 캡(살짝 노란 링) */
    var cu = U(p[0], p[2]), cv = V(p[0], p[1], p[2]);
    var off = 0.13;
    cu += Math.cos(ang) * off * I.KX; cv += Math.sin(ang) * off * I.KY;
    dl.push(ellipseP(cu, cv, r * I.KX, r * (I.KY + 0.2)), sh(col, -0.08));
    dl.push(ellipseP(cu, cv, r * 0.6 * I.KX, r * 0.6), sh(col, 0.1));
  }
  Robot.prototype.drawTool = function (dl) {
    var p2 = this.p2, p3 = this.p3;
    var c1 = Math.cos(this.a[0]), s1 = Math.sin(this.a[0]);
    var a234 = this.a[1] + this.a[2] + this.a[3];
    var d = [c1 * Math.cos(a234), Math.sin(a234), s1 * Math.cos(a234)];
    var tip = [p3[0] + d[0] * 0.28, p3[1] + d[1] * 0.28, p3[2] + d[2] * 0.28];
    var kind = this.kind;
    if (kind === 'spot') {
      /* C형 건 */
      beam(dl, p3, tip, 0.14, 0.16, '#8d949d');
      var side = [c1 * 0.0 + d[2], 0, -d[0] * 0 - c1 * 0.0];
      var arm = [c1 * 0.16, 0, s1 * 0.16];
      beam(dl, [tip[0] + arm[0], tip[1], tip[2] + arm[2]],
        [tip[0] + arm[0] * 1.5, tip[1] - 0.26, tip[2] + arm[2] * 1.5], 0.1, 0.1, '#6f767f');
      beam(dl, [tip[0] - arm[0], tip[1], tip[2] - arm[2]],
        [tip[0] - arm[0] * 1.5, tip[1] - 0.26, tip[2] - arm[2] * 1.5], 0.1, 0.1, '#6f767f');
      vcyl(dl, tip[0], tip[2], 0.05, tip[1] - 0.34, tip[1] - 0.24, '#c9ced5', { rim: false });
      var tt = this.tipP;
      if (this.working) {
        dl.push(ellipseP(U(tt[0], tt[2]), V(tt[0], tt[1] - 0.3, tt[2]), 0.09 * I.KX, 0.09 * I.KY), alpha('#ffe9b0', 0.85));
        dl.push(ellipseP(U(tt[0], tt[2]), V(tt[0], tt[1] - 0.3, tt[2]), 0.34 * I.KX, 0.3 * I.KY), alpha('#ffb020', 0.22));
      }
      /* 건 케이블 */
      dl.line([[U(p2[0], p2[2]), V(p2[0], p2[1] + 0.1, p2[2])],
        [U(tip[0] + arm[0] * 0.4, tip[2] + arm[2] * 0.4), V(tip[0] + arm[0] * 0.4, tip[1] + 0.12, tip[2] + arm[2] * 0.4)]], '#1b1e22', 0.04);
    } else if (kind === 'sealer') {
      beam(dl, p3, tip, 0.11, 0.12, '#4a5058');
      vcyl(dl, tip[0], tip[2], 0.055, tip[1] - 0.16, tip[1], '#8d949d', { rim: false });
      dl.push(ellipseP(U(tip[0], tip[2]), V(tip[0], tip[1] - 0.17, tip[2]), 0.03 * I.KX, 0.03 * I.KY), alpha('#e2cf8f', this.working ? 0.9 : 0.4));
      if (this.working) {
        dl.line([[U(tip[0], tip[2]), V(tip[0], tip[1] - 0.18, tip[2])],
          [U(tip[0] + d[0] * 0.9, tip[2] + d[2] * 0.9), V(tip[0] + d[0] * 0.9, tip[1] - 0.22, tip[2] + d[2] * 0.9)]],
          alpha('#e2cf8f', 0.8), 0.05);
      }
    } else if (kind === 'stud') {
      beam(dl, p3, tip, 0.12, 0.13, '#5a6068');
      vcyl(dl, tip[0], tip[2], 0.06, tip[1] - 0.14, tip[1] + 0.02, '#c9ced5', { rim: false });
      vcyl(dl, tip[0], tip[2], 0.025, tip[1] - 0.2, tip[1] - 0.1, '#dfe4ea', { rim: false });
    } else {
      /* 판넬 픽업 그리퍼 */
      beam(dl, p3, tip, 0.16, 0.16, '#4a5058');
      var bx = tip[0], bz = tip[2], by = tip[1] - 0.06;
      box(dl, bx - 0.6, by - 0.08, bz - 0.12, bx + 0.6, by + 0.04, bz + 0.12, '#3b4149', { topK: 0.2, rim: true });
      for (var i = 0; i < 5; i++) {
        var cx2 = bx - 0.5 + i * 0.25;
        vcyl(dl, cx2, bz, 0.05, by - 0.22, by - 0.08, '#2b3037', { rim: false });
        if (this.carry) dl.push(ellipseP(U(cx2, bz), V(cx2, by - 0.23, bz), 0.06 * I.KX, 0.03 * I.KY), alpha('#4b5560', 0.6));
      }
      if (this.carry) {
        /* 판넬 한 장 매달림 */
        box(dl, bx - 0.9, by - 0.3, bz - 0.55, bx + 0.9, by - 0.26, bz + 0.55, '#cdd3da', { topK: 0.3, fx: -0.1, fz: 0.18, rim: true, rimA: 0.3 });
      }
    }
  };
  A.Robot = Robot;

  /* 용접 컨트롤러 · 케이블 덕트 */
  A.weldController = function (dl, x, z) {
    box(dl, x - 0.4, 0, z - 0.3, x + 0.4, 1.02, z + 0.3, '#cdd2d8', { topK: 0.2, rim: true });
    box(dl, x - 0.34, 0.35, z + 0.305, x + 0.34, 0.9, z + 0.315, '#b9bfc6', { top: false, fx: false, fz: true });
    disc(dl, x - 0.2, z + 0.32, 0.06, '#20262d', 0.82);
    disc(dl, x - 0.2, z + 0.325, 0.045, '#7ad0a8', 0.83);
    disc(dl, x + 0.06, z + 0.32, 0.035, '#c0392b', 0.72);
    box(dl, x - 0.42, 1.02, z - 0.32, x + 0.42, 1.1, z + 0.32, '#8d949d', { topK: 0.22 });
    /* 케이블 */
    dl.line([[U(x + 0.4, z + 0.2), V(x + 0.4, 0.5, z + 0.2)],
      [U(x + 0.9, z + 0.4), V(x + 0.9, 0.12, z + 0.4)],
      [U(x + 1.5, z + 0.5), V(x + 1.5, 0.06, z + 0.5)]], '#1b1e22', 0.05);
    shadow(dl, x, z, 0.5, 0.4, 0.6);
  };

  /* 안전 라이트커튼 기둥 */
  A.lightCurtain = function (dl, x, z, on) {
    box(dl, x - 0.06, 0, z - 0.06, x + 0.06, 1.2, z + 0.06, '#b9bfc7', { topK: 0.24, rim: true });
    box(dl, x - 0.08, 0.95, z - 0.08, x + 0.08, 1.22, z + 0.08, on ? '#2f6b52' : '#5a3a3a', { topK: 0.2 });
    for (var i = 0; i < 3; i++) disc(dl, x, z + 0.09, 0.028, on ? '#5fe3a0' : '#c0392b', 1.0 + i * 0.07);
  };

  /* ───────────────────────────── 엔지니어 ───────────────────────────── */
  A.engineer = function (dl, x, z, yaw, phase, moving) {
    var c = Math.cos(yaw), s = Math.sin(yaw);
    var sw = moving ? Math.sin(phase) : 0;
    var bob = moving ? Math.abs(Math.sin(phase)) * 0.03 : 0;
    var y = bob;
    /* 그림자 */
    shadow(dl, x, z, 0.5, 0.45, 0.8);
    /* 다리 */
    var l1 = [x + c * sw * 0.12, z + s * sw * 0.12];
    var l2 = [x - c * sw * 0.12, z - s * sw * 0.12];
    beam(dl, [l1[0] + 0.1, 0.02, l1[1] + 0.1], [l1[0] + 0.08, 0.72, l1[1] + 0.08], 0.14, 0.16, '#2c3340');
    beam(dl, [l2[0] - 0.1, 0.02, l2[1] - 0.1], [l2[0] - 0.08, 0.72, l2[1] - 0.08], 0.14, 0.16, '#262c37');
    /* 상체 (안전 조끼) */
    box(dl, x - 0.19, 0.68 + y, z - 0.14, x + 0.19, 1.34 + y, z + 0.14, '#d9881f', { topK: 0.22, rim: true });
    box(dl, x - 0.17, 0.9 + y, z + 0.145, x + 0.17, 1.1 + y, z + 0.16, '#e6e9ed', { top: false, fx: false, fz: true });
    /* 머리 */
    sph(dl, x, 1.5 + y, z, 0.14, '#c69a78');
    /* 안전모 */
    sph(dl, x, 1.58 + y, z, 0.15, '#e8ebef');
    box(dl, x - 0.17, 1.56 + y, z + 0.1, x + 0.17, 1.6 + y, z + 0.19, '#dfe3e8', { topK: 0.24 });
    /* 팔 */
    beam(dl, [x + 0.2, 1.3 + y, z + 0.01], [x + 0.28 - c * sw * 0.06, 0.86 + y, z + 0.24], 0.12, 0.13, '#c47a19');
    beam(dl, [x - 0.2, 1.3 + y, z - 0.01], [x - 0.26 + c * sw * 0.06, 0.86 + y, z - 0.22], 0.12, 0.13, '#c47a19');
    /* 손 · 태블릿 */
    box(dl, x + 0.3, 0.8 + y, z + 0.26, x + 0.42, 0.9 + y, z + 0.34, '#1d2228', { topK: 0.2 });
    disc(dl, x + 0.36, z + 0.35, 0.04, '#7fd8ff', 0.86 + y);
  };
})();
