/* =============================================================================
   스마트 팩토리 타이쿤 v2 — 2.5D 아이소메트릭 렌더 코어 (Kroong Studio)
   -----------------------------------------------------------------------------
   · 모든 도형은 '아이소 단위(u,v)'로 Path2D에 구워 두고, 화면에서는 균일
     스케일 한 번만 건다. → 줌/팬을 해도 벡터가 다시 래스터되지 않아 항상 선명.
   · 면 단위 명암(라이트 벡터) · 접지 그림자 · 금속 패널 그라데이션 ·
     스파크/스모크 파티클 · 아이소 텍스트 라벨
   ============================================================================= */
(function () {
  'use strict';
  var PI = Math.PI, TAU = PI * 2;

  /* 아이소 투영 상수 — 살짝 눕힌 2:1 쿼터뷰 */
  var KX = 0.965, KY = 0.505, HY = 0.945;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function U(x, z) { return (x - z) * KX; }
  function V(x, y, z) { return (x + z) * KY - (y || 0) * HY; }

  /* 시드 난수 — 바닥 얼룩/스크래치가 매번 달라지지 않게 */
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ───────────────────────────── 색 · 명암 ───────────────────────────── */
  var RGB = {}, SHADE = {};
  function rgb(h) {
    if (RGB[h]) return RGB[h];
    var s = h.charAt(0) === '#' ? h.slice(1) : h;
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    var n = parseInt(s, 16);
    var out = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    RGB[h] = out;
    return out;
  }
  /* t>0 밝게, t<0 어둡게. 알파는 0..1 */
  function sh(h, t, a) {
    t = Math.round((t || 0) * 24) / 24;
    var A = a == null ? 1 : a;
    var key = h + '|' + t + '|' + A;
    var hit = SHADE[key];
    if (hit) return hit;
    var c = rgb(h), r, g, b;
    if (t >= 0) {
      r = c[0] + (255 - c[0]) * t; g = c[1] + (255 - c[1]) * t; b = c[2] + (255 - c[2]) * t;
    } else {
      var m = 1 + t; r = c[0] * m; g = c[1] * m; b = c[2] * m;
    }
    var out = A >= 1
      ? 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')'
      : 'rgba(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ',' + A.toFixed(3).replace(/0+$/, '') + ')';
    if (out.charAt(out.length - 1) === '.') out = out.slice(0, -1) + '0)';
    SHADE[key] = out;
    return out;
  }
  function alpha(h, a) { return sh(h, 0, a); }

  var C = {
    floor: '#7d838c', floorHi: '#a4aab2', floorLo: '#656b74',
    seam: '#51565e', seamHi: '#b0b5bd',
    markY: '#d8a52a', markW: '#c9ced4', markG: '#3f8f68',
    steel: '#9aa1aa', steelD: '#7c838c', steelDD: '#5a6068',
    dark: '#2b3037', darker: '#1b1f25', black: '#14171b',
    panel: '#c6cbd2', panelD: '#a8aeb6', white: '#e6e9ed',
    yellow: '#e0a022', yellowD: '#b57b12', orange: '#e1731d',
    orangeD: '#b4530d', red: '#cf3b34', green: '#3fb972',
    blue: '#2f6bb5', blueD: '#1e4677', cyan: '#4fd4d0',
    rubber: '#23262b', cable: '#1e2126', alloy: '#b9bfc7',
    glass: '#25404f', glow: '#ffd27a', wood: '#a67c4a',
    concrete: '#6f757d', rust: '#8a5a33', servo: '#c9a227'
  };

  /* ───────────────────────────── 경로 도우미 ───────────────────────────── */
  function poly(pts, close) {
    var p = new Path2D(), i;
    p.moveTo(pts[0][0], pts[0][1]);
    for (i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
    if (close !== false) p.closePath();
    return p;
  }
  function rectP(u0, v0, u1, v1) {
    var p = new Path2D();
    p.rect(u0, v0, u1 - u0, v1 - v0);
    return p;
  }
  function ellipseP(u, v, rx, ry) {
    var p = new Path2D();
    p.ellipse(u, v, Math.max(0.001, rx), Math.max(0.001, ry), 0, 0, TAU);
    return p;
  }
  function arcP(u, v, rx, ry, a0, a1, ccw) {
    var p = new Path2D();
    p.ellipse(u, v, Math.max(0.001, rx), Math.max(0.001, ry), 0, a0, a1, !!ccw);
    return p;
  }
  /* 3D 점 → 아이소 단위 */
  function uv(p) { return [U(p[0], p[2]), V(p[0], p[1], p[2])]; }
  function uv3(x, y, z) { return [U(x, z), V(x, y, z)]; }

  /* ───────────────────────────── 라이트 ───────────────────────────── */
  var LX = -0.34, LY = 0.93, LZ = 0.42;
  (function () {
    var l = Math.sqrt(LX * LX + LY * LY + LZ * LZ);
    LX /= l; LY /= l; LZ /= l;
  })();
  /* 카메라 쪽을 향하는 벡터(면 가시성 판정) */
  var VX = 0.62, VY = 0.55, VZ = 0.62;
  (function () {
    var l = Math.sqrt(VX * VX + VY * VY + VZ * VZ);
    VX /= l; VY /= l; VZ /= l;
  })();

  function lit(nx, ny, nz, base) {
    var d = nx * LX + ny * LY + nz * LZ;
    return clamp(base + d * 0.42, -0.85, 0.92);
  }

  /* ───────────────────────────── 표시 리스트 ─────────────────────────────
     a = [path, fill, stroke, lineWidth, ...] 평면 배열 (GC 최소화)
     imgs = [{img,u,v,w,h,rot,alpha}] — 마지막에 그린다 */
  function DL() { this.a = []; this.img = null; }
  DL.prototype.push = function (p, f, s, w) {
    if (!p) return this;
    this.a.push(p, f || 'rgba(0,0,0,0)', s || null, w || 0);
    return this;
  };
  DL.prototype.pol = function (pts, f, s, w) { return this.push(poly(pts), f, s, w); };
  DL.prototype.line = function (pts, s, w, f) {
    var p = poly(pts, false);
    this.a.push(p, f || 'rgba(0,0,0,0)', null, 0);
    this.a.push(null, null, s, w);
    return this;
  };
  DL.prototype.draw = function (ctx) {
    var a = this.a, i, p;
    for (i = 0; i < a.length; i += 4) {
      p = a[i];
      if (!p) {
        var st = a[i + 2];
        if (st) {
          ctx.strokeStyle = st; ctx.lineWidth = a[i + 3];
          var prev = a[i - 4];
          if (prev) ctx.stroke(prev);
        }
        continue;
      }
      ctx.fillStyle = a[i + 1];
      ctx.fill(p);
      if (a[i + 2]) { ctx.strokeStyle = a[i + 2]; ctx.lineWidth = a[i + 3]; ctx.stroke(p); }
    }
    if (this.img) {
      for (i = 0; i < this.img.length; i++) {
        var im = this.img[i];
        ctx.save();
        ctx.translate(im.u, im.v);
        if (im.rot) ctx.rotate(im.rot);
        if (im.al != null && im.al < 1) ctx.globalAlpha = im.al;
        ctx.drawImage(im.img, -im.w * im.cx, -im.h * im.cy, im.w, im.h);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    return this;
  };
  /* u,v = 기준점. cx,cy = 기준점이 이미지에서 차지하는 비율(0.5,1 → 하단 중앙) */
  DL.prototype.img1 = function (img, u, v, w, h, rot, al, cx, cy) {
    (this.img || (this.img = [])).push({
      img: img, u: u, v: v, w: w, h: h, rot: rot || 0, al: al,
      cx: cx == null ? 0.5 : cx, cy: cy == null ? 1 : cy
    });
    return this;
  };

  /* ───────────────────────────── 3D 프리미티브 ───────────────────────────── */

  /* 임의 평면 사각형 (금속 패널·경사면) */
  function quad3(dl, p0, p1, p2, p3, hex, o) {
    o = o || {};
    var a = uv(p0), b = uv(p1), c = uv(p2), d = uv(p3);
    var e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    var e2 = [p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]];
    var nx = e1[1] * e2[2] - e1[2] * e2[1];
    var ny = e1[2] * e2[0] - e1[0] * e2[2];
    var nz = e1[0] * e2[1] - e1[1] * e2[0];
    var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    if (nx * VX + ny * VY + nz * VZ < 0) { nx = -nx; ny = -ny; nz = -nz; }
    var t = lit(nx, ny, nz, o.bias || 0);
    var fill = o.fill || sh(hex, t, o.alpha);
    var p = poly([a, b, c, d]);
    if (o.g2 && ISO.ctx && !ISO.noGrad) {
      var v0 = Math.min(a[1], b[1], c[1], d[1]), v1 = Math.max(a[1], b[1], c[1], d[1]);
      var gg = ISO.ctx.createLinearGradient(0, v0, 0, v1);
      gg.addColorStop(0, o.g2[0]);
      gg.addColorStop(1, o.g2[1]);
      fill = gg;
    }
    dl.push(p, fill, o.edge ? alpha('#ffffff', o.edgeA || 0.16) : null, o.edge ? (o.edgeW || 0.018) : 0);
    return t;
  }

  /* 축 정렬 박스 */
  function box(dl, x0, y0, z0, x1, y1, z1, hex, o) {
    o = o || {};
    var top = o.topK == null ? 0.30 : o.topK;
    var fx = o.xK == null ? -0.30 : o.xK;
    var fz = o.zK == null ? -0.02 : o.zK;
    if (o.top !== false) {
      dl.pol([[U(x0, z0), V(x0, y1, z0)], [U(x1, z0), V(x1, y1, z0)],
        [U(x1, z1), V(x1, y1, z1)], [U(x0, z1), V(x0, y1, z1)]], sh(hex, top));
    }
    if (o.fz !== false) {
      dl.pol([[U(x0, z1), V(x0, y0, z1)], [U(x1, z1), V(x1, y0, z1)],
        [U(x1, z1), V(x1, y1, z1)], [U(x0, z1), V(x0, y1, z1)]], sh(hex, fz));
    }
    if (o.fx !== false) {
      dl.pol([[U(x1, z0), V(x1, y0, z0)], [U(x1, z1), V(x1, y0, z1)],
        [U(x1, z1), V(x1, y1, z1)], [U(x1, z0), V(x1, y1, z0)]], sh(hex, fx));
    }
    if (o.rim) {
      dl.line([[U(x0, z0), V(x0, y1, z0)], [U(x1, z0), V(x1, y1, z0)],
        [U(x1, z1), V(x1, y1, z1)]], alpha('#ffffff', o.rimA || 0.18), 0.022);
      dl.line([[U(x0, z1), V(x0, y0, z1)], [U(x1, z1), V(x1, y0, z1)],
        [U(x1, z0), V(x1, y0, z0)]], alpha('#000000', 0.22), 0.02);
    }
    return dl;
  }

  /* 임의 방향 보 (로봇 암·경사 기둥·프레임) */
  var _v1 = [0, 0, 0], _v2 = [0, 0, 0], _v3 = [0, 0, 0];
  function beam(dl, a, b, w, h, hex, o) {
    o = o || {};
    var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
    var d = [dx / len, dy / len, dz / len];
    /* 수평 수직 벡터 */
    var rx = d[2], ry = 0, rz = -d[0];
    var rl = Math.sqrt(rx * rx + rz * rz);
    if (rl < 1e-4) { rx = 1; rz = 0; rl = 1; }
    rx /= rl; rz /= rl;
    var ux = d[1] * rz - d[2] * ry;
    var uy = d[2] * rx - d[0] * rz;
    var uz = d[0] * ry - d[1] * rx;
    var hw = w * 0.5, hh = h * 0.5;
    var c = [[0, 0], [0, 0], [0, 0], [0, 0]];
    var i, sx, sy, sz;
    for (i = 0; i < 4; i++) {
      sx = (i === 1 || i === 2) ? 1 : -1;
      sy = (i >= 2) ? 1 : -1;
      c[i][0] = rx * hw * sx + ux * hh * sy;
      c[i][1] = ry * hw * sx + uy * hh * sy;
      c[i][2] = rz * hw * sx + uz * hh * sy;
    }
    var A = [], B = [];
    for (i = 0; i < 4; i++) {
      A.push([a[0] + c[i][0], a[1] + c[i][1], a[2] + c[i][2]]);
      B.push([b[0] + c[i][0], b[1] + c[i][1], b[2] + c[i][2]]);
    }
    /* 면 4개: 법선 = right, -right, up, -up */
    var faces = [
      { n: [rx, ry, rz], q: [A[1], B[1], B[2], A[2]] },
      { n: [-rx, -ry, -rz], q: [A[3], B[3], B[0], A[0]] },
      { n: [ux, uy, uz], q: [A[2], B[2], B[3], A[3]] },
      { n: [-ux, -uy, -uz], q: [A[0], B[0], B[1], A[1]] }
    ];
    for (i = 0; i < 4; i++) {
      var f = faces[i];
      if (f.n[0] * VX + f.n[1] * VY + f.n[2] * VZ <= 0.012) continue;
      quad3(dl, f.q[0], f.q[1], f.q[2], f.q[3], hex, { bias: o.bias || 0 });
    }
    /* 캡 (양 끝) */
    if (o.caps !== false) {
      var nd = [d[0], d[1], d[2]];
      if (nd[0] * VX + nd[1] * VY + nd[2] * VZ > 0) {
        dl.pol([uv(A[0]), uv(A[1]), uv(A[2]), uv(A[3])], sh(hex, lit(nd[0], nd[1], nd[2], -0.05)));
      }
      var nb = [-d[0], -d[1], -d[2]];
      if (nb[0] * VX + nb[1] * VY + nb[2] * VZ > 0) {
        dl.pol([uv(B[0]), uv(B[1]), uv(B[2]), uv(B[3])], sh(hex, lit(nb[0], nb[1], nb[2], -0.05)));
      }
    }
    if (o.rim) {
      dl.line([uv(A[2]), uv(B[2])], alpha('#ffffff', 0.2), Math.max(0.012, w * 0.05));
    }
    return dl;
  }

  /* 수직 원기둥 */
  function vcyl(dl, x, z, r, y0, y1, hex, o) {
    o = o || {};
    var cu = U(x, z), cv0 = V(x, y0, z), cv1 = V(x, y1, z);
    var rx = r * KX, ry = r * KY;
    var p = new Path2D();
    p.moveTo(cu - rx, cv1);
    p.lineTo(cu - rx, cv0);
    p.ellipse(cu, cv0, rx, ry, 0, PI, 0, true);
    p.lineTo(cu + rx, cv1);
    p.ellipse(cu, cv1, rx, ry, 0, 0, PI, true);
    p.closePath();
    dl.push(p, sh(hex, -0.16 + (o.bias || 0)));
    /* 좌측 하이라이트 */
    var hp = new Path2D();
    hp.moveTo(cu - rx * 0.86, cv1 - ry * 0.1);
    hp.lineTo(cu - rx * 0.86, cv0 + ry * 0.25);
    hp.ellipse(cu, cv0, rx * 0.86, ry * 0.86, 0, PI, PI * 0.92, true);
    dl.push(hp, sh(hex, 0.12 + (o.bias || 0)));
    dl.push(ellipseP(cu, cv1, rx, ry), sh(hex, 0.3 + (o.bias || 0)));
    if (o.rim !== false) dl.push(arcP(cu, cv1, rx, ry, 0, TAU), null, alpha('#ffffff', 0.16), 0.015);
    return dl;
  }

  /* 구 관절 */
  function sph(dl, x, y, z, r, hex) {
    var cu = U(x, z), cv = V(x, y, z);
    var rr = r * 0.92;
    dl.push(ellipseP(cu, cv, rr * KX, rr * (KY + 0.28)), sh(hex, -0.16));
    dl.push(ellipseP(cu - rr * 0.16, cv - rr * 0.2, rr * 0.62 * KX, rr * 0.58), sh(hex, 0.26));
    dl.push(ellipseP(cu - rr * 0.26, cv - rr * 0.34, rr * 0.26 * KX, rr * 0.2), sh(hex, 0.5));
  }

  /* 바닥 원 (마킹·광원) */
  function disc(dl, x, z, r, fill, y) {
    var cu = U(x, z), cv = V(x, y || 0, z);
    dl.push(ellipseP(cu, cv, r * KX, r * KY), fill);
  }
  function ring(dl, x, z, r, color, w, y) {
    var cu = U(x, z), cv = V(x, y || 0, z);
    dl.push(arcP(cu, cv, r * KX, r * KY, 0, TAU), null, color, w);
  }

  /* ───────────────────────────── 텍스트 라벨 ───────────────────────────── */
  var TEXTS = {};
  /* opts: {size, color, weight, bg, pad, rot, w, h, sub, subColor, subSize} */
  function textSprite(str, o) {
    o = o || {};
    var key = str + '|' + (o.size || 20) + '|' + (o.color || '#fff') + '|' + (o.bg || '') + '|' +
      (o.weight || 800) + '|' + (o.sub || '') + '|' + (o.mono ? 1 : 0);
    if (TEXTS[key]) return TEXTS[key];
    var size = o.size || 20;
    var pad = o.pad == null ? size * 0.42 : o.pad;
    var c = document.createElement('canvas');
    var g = c.getContext('2d');
    var font = (o.weight || 800) + ' ' + size + 'px ' +
      (o.mono ? 'ui-monospace,Menlo,Consolas,monospace' : '-apple-system,"Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif');
    g.font = font;
    var w1 = g.measureText(str).width;
    var subW = 0;
    var subSize = o.subSize || Math.round(size * 0.62);
    if (o.sub) { g.font = '700 ' + subSize + 'px -apple-system,"Apple SD Gothic Neo",sans-serif'; subW = g.measureText(o.sub).width; }
    var W = Math.ceil(Math.max(w1, subW) + pad * 2);
    var H = Math.ceil(size * 1.24 + pad * 2 + (o.sub ? subSize * 1.3 : 0));
    c.width = W; c.height = H;
    g = c.getContext('2d');
    if (o.bg) {
      g.fillStyle = o.bg;
      var r = Math.min(H * 0.28, 8);
      g.beginPath();
      g.moveTo(r, 0); g.lineTo(W - r, 0); g.quadraticCurveTo(W, 0, W, r);
      g.lineTo(W, H - r); g.quadraticCurveTo(W, H, W - r, H); g.lineTo(r, H);
      g.quadraticCurveTo(0, H, 0, H - r); g.lineTo(0, r); g.quadraticCurveTo(0, 0, r, 0);
      g.fill();
      if (o.border) { g.strokeStyle = o.border; g.lineWidth = 2; g.stroke(); }
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = font;
    g.fillStyle = o.color || '#fff';
    g.fillText(str, W / 2, pad + size * 0.58);
    if (o.sub) {
      g.font = '700 ' + subSize + 'px -apple-system,"Apple SD Gothic Neo",sans-serif';
      g.fillStyle = o.subColor || 'rgba(180,196,214,.85)';
      g.fillText(o.sub, W / 2, pad + size * 1.12 + subSize * 0.55);
    }
    var sp = { c: c, w: W, h: H, size: size, pad: pad };
    TEXTS[key] = sp;
    return sp;
  }
  /* 벽면(수직면)용: 아이소 각도로 눕힌 텍스트 */
  function wallText(dl, str, x, y, z, faceZ, opts) {
    /* faceZ: 1 → +z 면, 0 → +x 면 */
    opts = opts || {};
    var sp = textSprite(str, opts);
    var sc = (opts.h || 0.7) / sp.h;
    var rot = faceZ ? Math.atan2(KY, KX) : Math.atan2(KY, -KX);
    dl.img1(sp.c, U(x, z), V(x, y, z), sp.w * sc, sp.h * sc, rot, opts.alpha);
  }

  /* ───────────────────────────── 접지 그림자 ───────────────────────────── */
  var SHADOW = null;
  function shadowSprite() {
    if (SHADOW) return SHADOW;
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(6,9,13,.62)');
    gr.addColorStop(0.5, 'rgba(6,9,13,.34)');
    gr.addColorStop(1, 'rgba(6,9,13,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    SHADOW = c;
    return c;
  }
  function shadow(dl, x, z, rx, rz, a) {
    var cu = U(x, z), cv = V(x, 0, z);
    dl.img1(shadowSprite(), cu, cv, rx * 2.1 * KX, rz * 2.1 * KY, 0, a == null ? 1 : a, 0.5, 0.5);
  }
  var GLOW = null;
  function glowSprite() {
    if (GLOW) return GLOW;
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,226,176,.55)');
    gr.addColorStop(0.45, 'rgba(255,206,140,.20)');
    gr.addColorStop(1, 'rgba(255,190,110,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    GLOW = c;
    return c;
  }
  /* 바닥 조명 풀 */
  function glow(dl, x, z, rx, rz, a) {
    dl.img1(glowSprite(), U(x, z), V(x, 0, z), rx * 2 * KX, rz * 2 * KY, 0, a == null ? 1 : a, 0.5, 0.5);
  }

  /* ───────────────────────────── 파티클 ───────────────────────────── */
  function FX() {
    this.sp = [];      /* 스파크 */
    this.sm = [];      /* 스모크 */
    this.flag = [];    /* "+₩" 표시 */
  }
  FX.prototype.spark = function (x, y, z, n, o) {
    o = o || {};
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU, sp = rnd(0.6, 2.6) * (o.power || 1);
      this.sp.push({
        x: x, y: y, z: z,
        vx: Math.cos(a) * sp * 0.6, vy: rnd(0.4, 2.4) * (o.power || 1), vz: Math.sin(a) * sp * 0.6,
        life: rnd(0.28, 0.72), t: 0, hot: Math.random()
      });
      if (this.sp.length > 420) this.sp.shift();
    }
  };
  FX.prototype.smoke = function (x, y, z, n, o) {
    o = o || {};
    for (var i = 0; i < n; i++) {
      this.sm.push({
        x: x + rnd(-0.14, 0.14), y: y, z: z + rnd(-0.14, 0.14),
        vx: rnd(-0.14, 0.14), vy: rnd(0.35, 0.9), vz: rnd(-0.14, 0.14),
        r: rnd(0.1, 0.22), life: rnd(0.8, 1.7), t: 0
      });
      if (this.sm.length > 160) this.sm.shift();
    }
  };
  FX.prototype.update = function (dt) {
    var i, p;
    for (i = this.sp.length - 1; i >= 0; i--) {
      p = this.sp[i];
      p.t += dt;
      if (p.t > p.life) { this.sp.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= 7.2 * dt; p.vx *= 0.985; p.vz *= 0.985;
      if (p.y < 0.02) { p.y = 0.02; p.vy *= -0.32; p.vx *= 0.6; p.vz *= 0.6; }
    }
    for (i = this.sm.length - 1; i >= 0; i--) {
      p = this.sm[i];
      p.t += dt;
      if (p.t > p.life) { this.sm.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vx *= 0.99; p.vz *= 0.99; p.vy *= 0.995;
      p.r += dt * 0.3;
    }
  };
  FX.prototype.drawSmoke = function (dl) {
    var i, p, cu, cv, a;
    for (i = 0; i < this.sm.length; i++) {
      p = this.sm[i];
      a = 0.085 * (1 - p.t / p.life);
      cu = U(p.x, p.z); cv = V(p.x, p.y, p.z);
      dl.push(ellipseP(cu, cv, p.r * KX, p.r * KY), alpha('#c8ccd2', a));
    }
  };
  FX.prototype.drawSparks = function (dl) {
    var i, p, cu, cv, a, k;
    for (i = 0; i < this.sp.length; i++) {
      p = this.sp[i];
      k = 1 - p.t / p.life;
      a = clamp(k * 1.25, 0, 1);
      cu = U(p.x, p.z); cv = V(p.x, p.y, p.z);
      var col = p.hot > 0.55 ? '#ffe9b0' : '#ffb44a';
      dl.push(ellipseP(cu, cv, 0.035 + k * 0.02, 0.035 + k * 0.02), alpha(col, a * 0.95));
      dl.push(ellipseP(cu, cv, 0.11 * k + 0.02, 0.1 * k + 0.02), alpha('#ff8a1e', a * 0.22));
    }
  };

  /* ───────────────────────────── 카메라 ───────────────────────────── */
  function Camera() {
    this.tx = -5; this.ty = 1.0; this.tz = -2.0;
    this.zoom = 1; this.s = 26; this.ox = 0; this.oy = 0;
    this.w = 390; this.h = 844; this.dpr = 2;
    this.home = { tx: -5, ty: 1.0, tz: -2.0, zoom: 1 };
  }
  Camera.prototype.setView = function (w, h, dpr) {
    this.w = Math.max(1, w); this.h = Math.max(1, h); this.dpr = dpr || 1;
    var short = Math.min(w, h);
    /* 라인 전체가 한눈에 들어오도록 아이소 단위를 조금 낮춘다 (v2.1) */
    this.base = clamp(short / 20.5, 13, 30);
    if (w > 900) this.base = clamp(h / 29, 16, 30);
    this.recalc();
  };
  Camera.prototype.recalc = function () {
    this.s = this.base * this.zoom;
    this.ox = this.w * 0.5 - U(this.tx, this.tz) * this.s;
    this.oy = this.h * (this.w > 700 ? 0.535 : 0.55) - V(this.tx, this.ty, this.tz) * this.s;
  };
  Camera.prototype.toScreen = function (x, y, z) {
    return [this.ox + U(x, z) * this.s, this.oy + V(x, y, z) * this.s];
  };
  Camera.prototype.toWorld = function (sx, sy, y) {
    var du = (sx - this.ox) / this.s, dv = (sy - this.oy) / this.s;
    dv += (y || 0) * HY;
    var x = (du / KX + dv / KY) * 0.5;
    var z = (dv / KY - du / KX) * 0.5;
    return [x, z];
  };
  Camera.prototype.pan = function (dx, dy) {
    var du = dx / this.s, dv = dy / this.s;
    this.tx -= (du / KX + dv / KY) * 0.5;
    this.tz -= (dv / KY - du / KX) * 0.5;
    this.recalc();
  };
  Camera.prototype.zoomBy = function (f, sx, sy) {
    sx = sx == null ? this.w / 2 : sx; sy = sy == null ? this.h / 2 : sy;
    var before = this.toWorld(sx, sy, 0);
    this.zoom = clamp(this.zoom * f, 0.6, 1.9);
    this.recalc();
    var after = this.toWorld(sx, sy, 0);
    this.tx += before[0] - after[0];
    this.tz += before[1] - after[1];
    this.recalc();
  };
  Camera.prototype.focus = function (x, y, z, zoom) {
    this.tx = x; this.ty = y == null ? 1 : y; this.tz = z;
    if (zoom) this.zoom = zoom;
    this.recalc();
  };
  /* 화면 → 월드 (y=0 평면) */
  Camera.prototype.groundAt = function (sx, sy) { return this.toWorld(sx, sy, 0); };

  /* ───────────────────────────── 내보내기 ───────────────────────────── */
  var ISO = {
    PI: PI, KX: KX, KY: KY, HY: HY,
    clamp: clamp, lerp: lerp, rnd: rnd, ease: ease, rng: rng,
    U: U, V: V, uv: uv, uv3: uv3,
    rgb: rgb, sh: sh, alpha: alpha, C: C,
    poly: poly, rectP: rectP, ellipseP: ellipseP, arcP: arcP,
    DL: DL, quad3: quad3, box: box, beam: beam, vcyl: vcyl, sph: sph,
    disc: disc, ring: ring, shadow: shadow, glow: glow, glowSprite: glowSprite,
    textSprite: textSprite, wallText: wallText,
    FX: FX, Camera: Camera,
    lit: lit, LX: LX, LY: LY, LZ: LZ, ctx: null
  };
  window.ISO = ISO;
})();
