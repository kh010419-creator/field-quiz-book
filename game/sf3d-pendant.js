/* =============================================================================
   SMART FACTORY TYCOON v3.0 — 티치 펜던트 UI (Kroong Studio)
   · T1 미시운전 / AUTO 생산 · JOINT·WORLD 조그 · 포인트 저장·재생
   · 간섭 구역 인터록(WAIT DI) · 충돌 알람 리셋
   ============================================================================= */
window.SFP = (function () {
  'use strict';
  var sf = null, cur = null, tag = 'SPOT', jogMode = 'joint', hold = null;
  var openState = false, uiT = 0, flashT = 0, presetArm = 0;
  var el = {};
  var TAGS = [
    { k: 'HOME', t: '대기/HOME', c: 'home' },
    { k: 'VIA', t: '경유/VIA', c: 'via' },
    { k: 'PICK', t: '픽업/PICK', c: 'pick' },
    { k: 'SPOT', t: '타점/SPOT', c: 'spot' },
    { k: 'PLACE', t: '안착/PLACE', c: 'place' },
    { k: 'WAIT', t: 'WAIT/DI', c: 'wait' }
  ];
  var JOINT_LABEL = ['J1', 'J2', 'J3', 'J4', 'J5', 'J6'];

  function $(id) { return document.getElementById(id); }
  function h(tagName, cls, html) {
    var e = document.createElement(tagName);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function toast(msg, ms) {
    var t = el.toast;
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('on'); }, ms || 1800);
  }

  function init(api) {
    sf = api;
    el.root = $('pendant');
    if (!el.root) return;
    ['pdLabel', 'pdCell', 'pdChips', 'pdT1', 'pdAuto', 'pdServo', 'pdStat', 'pdLed', 'pdStepNo',
      'pdPad', 'pdRecord', 'pdTagRow', 'pdOV', 'pdProgList', 'pdPreset', 'pdStep', 'pdDel',
      'pdRetrain', 'pdInterlock', 'pdZone', 'pdAlarm', 'pdReset', 'pdAlarmBar', 'pdAlarmTxt',
      'pdAlarmReset', 'pdAlarmFix', 'pdToast', 'pdClose', 'pdJogMode', 'pdTapHint', 'pdRun', 'pdEmpty',
      'pdProgPane', 'pdJogPane', 'pdSafePane', 'pdTabs', 'pdCycle', 'pdAutoBox', 'pdAutoSteps', 'pdAutoStep',
      'pdStepOne', 'pdCycleT', 'pdPov', 'pdUp', 'pdDown', 'pdBpSave', 'pdBpLoad', 'pdBpInfo',
      'pdValidate', 'pdValidateOut'].forEach(function (id) {
        el[id] = $(id);
      });
    el.toast = el.pdToast;
    buildPad();
    buildTags();
    bind();
    refreshList();
    sfTick(0);
  }

  /* ── 패드 생성 ── */
  function buildPad() {
    var pad = el.pdPad;
    pad.innerHTML = '';
    if (jogMode === 'joint') {
      for (var r = 0; r < 2; r++) {
        for (var j = 0; j < 6; j++) {
          var dir = r === 0 ? -1 : 1;
          var b = h('button', 'pd-key' + (r === 0 ? ' minus' : ' plus'), '<b>' + JOINT_LABEL[j] + '</b><span>' + (r === 0 ? '−' : '+') + '</span>');
          b.dataset.j = j;
          b.dataset.dir = dir;
          pad.appendChild(b);
        }
      }
    } else {
      ['X', 'Y', 'Z'].forEach(function (ax, i) {
        [-1, 1].forEach(function (dir) {
          var b = h('button', 'pd-key' + (dir < 0 ? ' minus' : ' plus'), '<b>' + ax + '</b><span>' + (dir < 0 ? '−' : '+') + '</span>');
          b.dataset.w = i;
          b.dataset.dir = dir;
          pad.appendChild(b);
        });
      });
      pad.classList.add('world');
    }
    if (jogMode === 'joint') pad.classList.remove('world');
    Array.prototype.forEach.call(pad.querySelectorAll('button'), function (b) {
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        if (!cur) return;
        var info = sf.robot(cur);
        if (info.mode !== 'T1') {
          toast('AUTO 중에는 조그할 수 없습니다 · T1으로 전환하세요', 2200);
          return;
        }
        if (!info.servo) {
          sf.setServo(cur, true);
          toast('SERVO ON · 이제 조그할 수 있습니다', 1600);
          refresh();
          return;
        }
        hold = { j: b.dataset.j != null ? +b.dataset.j : null, w: b.dataset.w != null ? +b.dataset.w : null, dir: +b.dataset.dir, pid: e.pointerId };
        b.classList.add('down');
        try { b.setPointerCapture(e.pointerId); } catch (err) { }
      });
      function up(e) {
        if (e && hold && hold.pid != null && e.pointerId != null && e.pointerId !== hold.pid) return;
        hold = null; b.classList.remove('down');
      }
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      /* v3.4 — hasPointerCapture 는 함수인데 불리언처럼 썼던 버그 수정 + 전역 해제 폴백 */
      b.addEventListener('pointerleave', function (e) {
        var cap = false;
        try { cap = b.hasPointerCapture && b.hasPointerCapture(e.pointerId); } catch (err) { cap = false; }
        if (!cap) up(e);
      });
      b.addEventListener('lostpointercapture', function (e) {
        /* 캡처만 잃었을 뿐 같은 손가락이 더 누르고 있을 수 있다 → pointerup 전역에서 해제 */
        if (hold && hold.pid === e.pointerId && b.classList.contains('down')) {
          try { if (e.buttons === 0) up(e); } catch (err) { }
        }
      });
      b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    });
    if (!window.__pdHoldClear) {
      window.__pdHoldClear = true;
      ['pointerup', 'pointercancel'].forEach(function (ev) {
        window.addEventListener(ev, function (e) {
          if (hold && hold.pid != null && e.pointerId === hold.pid) {
            hold = null;
            Array.prototype.forEach.call(el.pdPad.querySelectorAll('button.down'), function (x) { x.classList.remove('down'); });
          }
        });
      });
      window.addEventListener('blur', function () {
        hold = null;
        Array.prototype.forEach.call(el.pdPad.querySelectorAll('button.down'), function (x) { x.classList.remove('down'); });
      });
    }
  }
  function buildTags() {
    el.pdTagRow.innerHTML = '';
    TAGS.forEach(function (t) {
      var b = h('button', 'pd-tag ' + t.c, t.t);
      b.dataset.tag = t.k;
      if (t.k === tag) b.classList.add('on');
      b.addEventListener('click', function () {
        tag = t.k;
        Array.prototype.forEach.call(el.pdTagRow.children, function (c) { c.classList.toggle('on', c.dataset.tag === tag); });
      });
      el.pdTagRow.appendChild(b);
    });
  }

  function bind() {
    el.pdClose.addEventListener('click', close);
    el.pdT1.addEventListener('click', function () { if (cur) { sf.setMode(cur, 'T1'); refresh(); } });
    el.pdAuto.addEventListener('click', function () {
      if (!cur) return;
      var info = sf.robot(cur);
      if (!info.ready) { toast('먼저 포인트를 2개 이상 저장하거나 권장 프로그램을 불러오세요', 2600); return; }
      /* v3.3 — AUTO 직전 경로 검증. 인터록이 꺼진 채 겹치는 궤적이면 먼저 경고한다. */
      var v = runValidate(true);
      if (v && v.risk && v.risk !== 'safe' && !info.interlock) {
        toast('경로 겹침 ' + v.min.toFixed(2) + 'm · 인터록을 켜거나 경로를 수정하세요', 3000);
      }
      sf.setMode(cur, 'AUTO');
      sf.setAutoRun(cur, true);
      toast('AUTO 생산 시작 · 저장한 궤적 그대로 재생합니다');
      refresh();
    });
    if (el.pdValidate) el.pdValidate.addEventListener('click', function () {
      runValidate(false);
    });
    el.pdServo.addEventListener('click', function () {
      if (!cur) return;
      var info = sf.robot(cur);
      sf.setServo(cur, !info.servo);
      refresh();
    });
    Array.prototype.forEach.call(el.pdTabs.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(el.pdTabs.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
        [el.pdJogPane, el.pdProgPane, el.pdSafePane].forEach(function (p) { p.hidden = true; });
        var pane = b.dataset.tab === 'jog' ? el.pdJogPane : b.dataset.tab === 'prog' ? el.pdProgPane : el.pdSafePane;
        pane.hidden = false;
      });
    });
    el.pdRecord.addEventListener('click', function () {
      if (!cur) return;
      var p = sf.recordPoint(cur, tag);
      if (!p) { toast('T1 모드에서만 저장할 수 있습니다'); return; }
      var n = sf.robot(cur).count;
      toast('P' + n + ' 저장 · ' + tagLabel(tag) + ' (J1 ' + Math.round(p.j[0] * 57.3) + '° …)');
      refresh();
    });
    Array.prototype.forEach.call(el.pdOV.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () {
        if (!cur) return;
        sf.setOverride(cur, +b.dataset.ov);
        Array.prototype.forEach.call(el.pdOV.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
      });
    });
    el.pdPreset.addEventListener('click', function () {
      if (!cur) return;
      var info = sf.robot(cur);
      /* v3.4 — 브라우저 window.confirm(앱 밖 네이티브 대화상자) 대신 두 번 누르기 확인 */
      if (info.count > 0 && Date.now() > presetArm) {
        presetArm = Date.now() + 3200;
        toast('저장된 포인트를 교체합니다 · 한 번 더 누르면 진행', 2600);
        return;
      }
      presetArm = 0;
      sf.loadPreset(cur);
      toast('권장 포인트를 불러왔습니다 · 조그로 미세조정 후 AUTO');
      refresh();
    });
    el.pdStep.addEventListener('click', function () {
      if (!cur) return;
      var info = sf.robot(cur);
      if (!info.count) { toast('저장된 포인트가 없습니다'); return; }
      sf.setMode(cur, 'T1');
      sf.stepTo(cur, info.sel);
      toast('P' + (info.sel + 1) + ' 로 이동');
      refresh();
    });
    el.pdDel.addEventListener('click', function () {
      if (!cur) return;
      var info = sf.robot(cur);
      if (!info.count) return;
      sf.deletePoint(cur, info.sel);
      toast('P' + (info.sel + 1) + ' 삭제');
      refresh();
    });
    el.pdRetrain.addEventListener('click', function () {
      if (!cur) return;
      var info = sf.robot(cur);
      if (!info.count) return;
      sf.retrainPoint(cur, info.sel);
      toast('P' + (info.sel + 1) + ' 현재 자세로 재티칭');
      refresh();
    });
    el.pdInterlock.addEventListener('click', function () {
      if (!cur) return;
      var info = sf.robot(cur);
      sf.setInterlock(cur, !info.interlock);
      toast(!info.interlock ? '간섭 구역 인터록 ON · 상대 로봇이 지나갈 때까지 WAIT' : '인터록 OFF · 간섭 구역에서 충돌할 수 있습니다', 2400);
      refresh();
    });
    el.pdReset.addEventListener('click', function () {
      sf.resetAlarm();
      refresh();
    });
    el.pdAlarmReset.addEventListener('click', function () { sf.resetAlarm(); hideAlarmBar(); refresh(); });
    if (el.pdAlarmFix) el.pdAlarmFix.addEventListener('click', function () {
      sf.fixInterlock(); hideAlarmBar(); refresh();
      toast('간섭 구역 인터록을 켜고 라인을 재가동했습니다', 2400);
    });
    el.pdJogMode.addEventListener('click', function () {
      jogMode = jogMode === 'joint' ? 'world' : 'joint';
      el.pdJogMode.textContent = jogMode === 'joint' ? 'JOINT · 관절' : 'WORLD · 직교';
      buildPad();
    });
    var btnRobot = $('btnRobot');
    if (btnRobot) btnRobot.addEventListener('click', function () {
      var list = sf.robots();
      if (!list.length) {
        toast('아직 세운 로봇이 없습니다 · 상점에서 헴밍·스폿 셀을 증설하세요', 2600);
        var shopBtn = $('btnShop');
        if (shopBtn) setTimeout(function () { shopBtn.click(); }, 420);
        return;
      }
      var pick = list.filter(function (r) { return !r.ready; })[0] || list[0];
      openRobot(pick.id);
    });
    /* ── 신규 v3.2: 단계 실행 · POV · 순서 · 블루프린트 ── */
    if (el.pdStepOne) el.pdStepOne.addEventListener('click', function () {
      if (!cur) return;
      var info = sf.robot(cur);
      if (!info.count) { toast('저장된 포인트가 없습니다'); return; }
      if (info.running) sf.setAutoRun(cur, false);
      sf.setMode(cur, 'T1');
      var next = (info.sel + 1) % info.count;
      sf.stepTo(cur, next);
      toast('한 단계 · P' + (next + 1) + '로 이동', 1400);
      refresh();
    });
    if (el.pdPov) el.pdPov.addEventListener('click', function () {
      if (!cur) return;
      var on = sf.pov && sf.pov() === cur;
      var r = sf.setPov ? sf.setPov(on ? null : cur) : null;
      el.pdPov.classList.toggle('on', !!r);
      toast(r ? '로봇 공구 시점 · 다시 누르면 해제' : '로봇 시점 해제', 1600);
      if (!r) sf.resetView();
    });
    if (el.pdUp) el.pdUp.addEventListener('click', function () {
      if (!cur) return;
      var i = sf.movePoint(cur, sf.robot(cur).sel, -1);
      if (i < 0) toast('더 올릴 수 없습니다', 1200); else toast('P' + (i + 2) + ' ↔ P' + (i + 1) + ' 순서 교체', 1400);
      refresh();
    });
    if (el.pdDown) el.pdDown.addEventListener('click', function () {
      if (!cur) return;
      var i = sf.movePoint(cur, sf.robot(cur).sel, 1);
      if (i < 0) toast('더 내릴 수 없습니다', 1200); else toast('P' + i + ' ↔ P' + (i + 1) + ' 순서 교체', 1400);
      refresh();
    });
    if (el.pdBpSave) el.pdBpSave.addEventListener('click', function () {
      if (!cur) return;
      var ok = sf.saveBlueprint(cur, '1');
      toast(ok ? '티칭 프로그램을 슬롯 1에 저장했습니다' : '포인트 2개 이상 필요', 2200);
      updateBp();
    });
    if (el.pdBpLoad) el.pdBpLoad.addEventListener('click', function () {
      if (!cur) return;
      var n = sf.loadBlueprint(cur, '1');
      toast(n ? '슬롯 1 불러오기 · P' + n + '개' : '슬롯 1에 저장된 프로그램이 없습니다', 2200);
      refresh(); updateBp();
    });
    window.addEventListener('resize', function () { });
  }

  function tagLabel(k) {
    for (var i = 0; i < TAGS.length; i++) if (TAGS[i].k === k) return TAGS[i].t;
    return k;
  }

  /* ── 로봇 목록 ── */
  function refreshList() {
    if (!el.pdChips) return;
    var list = sf ? sf.robots() : [];
    el.pdChips.innerHTML = '';
    if (!list.length) {
      el.pdChips.appendChild(h('span', 'pd-nochips', '로봇 없음 · 셀 증설 필요'));
      return;
    }
    list.forEach(function (r) {
      var b = h('button', 'pd-chip' + (r.id === cur ? ' on' : ''), '<i class="dot ' + statusCls(r) + '"></i>' + r.label);
      b.addEventListener('click', function () { openRobot(r.id); });
      el.pdChips.appendChild(b);
    });
  }
  function statusCls(r) {
    if (r.status && r.status.indexOf('충돌') >= 0) return 'bad';
    if (!r.ready) return 'new';
    if (r.mode === 'AUTO' && r.running) return 'ok';
    if (r.mode === 'AUTO') return 'idle';
    return 't1';
  }

  function openRobot(id) {
    var info = sf.robot(id);
    if (!info) return;
    cur = id;
    open();
    sf.selectRobot(id);
    /* 충돌로 멈춘 상태면 안전(인터록) 탭을 바로 보여준다 */
    if (sf.collision && sf.collision() && el.pdTabs) {
      var sb = el.pdTabs.querySelector('button[data-tab=safe]');
      if (sb) sb.click();
    }
    refresh();
  }
  function open() {
    if (!el.root) return;
    el.root.hidden = false;
    requestAnimationFrame(function () { el.root.classList.add('on'); });
    openState = true;
    document.body.classList.add('pd-open');
    if (sf && sf.setFrameBias) sf.setFrameBias(0.34);
  }
  function close() {
    if (!el.root) return;
    if (sf && sf.pov && sf.pov()) { sf.setPov(null); if (sf.resetView) sf.resetView(); }
    if (sf && sf.setFrameBias) sf.setFrameBias(0);
    el.root.classList.remove('on');
    openState = false;
    document.body.classList.remove('pd-open');
    hold = null;
    setTimeout(function () { if (!openState) el.root.hidden = true; }, 260);
  }

  /* ── v3.3 경로 검증 ── */
  function runValidate(silent) {
    if (!cur || !sf.validate) return null;
    var r = sf.validate(cur);
    var box = el.pdValidateOut;
    if (!box) return r;
    if (!r || !r.ok) {
      box.hidden = false;
      box.className = 'pd-vout';
      box.innerHTML = '<b>검증 불가</b><span>' +
        (r && r.reason === 'no-program' ? '포인트를 2개 이상 저장해야 검증할 수 있습니다.' : '로봇을 먼저 선택하세요.') + '</span>';
      return r;
    }
    var pair = r.pair ? r.pair[0] + ' ↔ ' + r.pair[1] : '';
    box.hidden = false;
    if (r.risk === 'safe') {
      box.className = 'pd-vout ok';
      box.innerHTML = '<b>안전 · 최소 ' + r.min.toFixed(2) + 'm</b><span>한 사이클 동안 상대 로봇과 겹치는 구간이 없습니다. ' + pair + '</span>';
    } else if (r.risk === 'warn') {
      box.className = 'pd-vout warn';
      box.innerHTML = '<b>간섭 위험 · 최소 ' + r.min.toFixed(2) + 'm</b><span>' + r.at.toFixed(1) + '초 지점 · ' + pair +
        ' — 인터록을 켜면 한 대가 WAIT DI로 비켜갑니다.</span>' +
        '<button type="button" data-vfix>인터록 켜기</button>';
    } else {
      box.className = 'pd-vout bad';
      box.innerHTML = '<b>충돌 예상 · ' + r.min.toFixed(2) + 'm</b><span>' + r.at.toFixed(1) + '초 지점 · ' + pair +
        ' — 이대로 AUTO면 부딪힙니다. 인터록 ON 또는 경로 재티칭이 필요합니다.</span>' +
        '<button type="button" data-vfix>인터록 켜기</button>';
    }
    var fx = box.querySelector('[data-vfix]');
    if (fx) fx.addEventListener('click', function () {
      sf.setInterlock(cur, true);
      toast('간섭 구역 인터록 ON · WAIT DI로 순서를 지킵니다', 2400);
      refresh();
    });
    if (!silent) toast(r.risk === 'safe' ? '경로 검증 · 안전' : '경로 검증 · ' + (r.risk === 'crash' ? '충돌 예상' : '간섭 위험'), 2200);
    return r;
  }

  /* ── 상태 렌더 ── */
  function refresh() {
    if (!cur || !sf) return;
    var info = sf.robot(cur);
    if (!info) return;
    el.pdLabel.textContent = info.label;
    el.pdCell.textContent = info.cellName + (info.zone ? ' · 간섭구역 ' + info.zone : '');
    el.pdT1.classList.toggle('on', info.mode === 'T1');
    el.pdAuto.classList.toggle('on', info.mode === 'AUTO');
    el.pdServo.classList.toggle('on', info.servo);
    el.pdServo.innerHTML = info.servo ? 'SERVO ON' : 'SERVO OFF';
    el.pdStat.textContent = info.status;
    el.pdLed.className = 'led ' + (info.collision ? 'bad' : info.mode === 'AUTO' && info.running ? 'ok' : info.servo ? 'on' : 'off');
    el.pdStepNo.textContent = info.count ? ('P' + (info.sel + 1) + ' / ' + info.count) : '– / 0';
    if (el.pdCycleT) el.pdCycleT.textContent = info.cycle ? ('사이클 ' + info.cycle.toFixed(1) + 's') : '–';
    if (el.pdPov) el.pdPov.classList.toggle('on', !!(sf.pov && sf.pov() === cur));
    el.pdCycle.textContent = 'J1 ' + info.pose[0] + '° · J2 ' + info.pose[1] + '° · J3 ' + info.pose[2] +
      '° · J4 ' + info.pose[3] + '° · J5 ' + info.pose[4] + '° · J6 ' + info.pose[5] + '°\n' +
      'X ' + info.tip.x + ' · Y ' + info.tip.y + ' · Z ' + info.tip.z;
    el.pdRun.hidden = info.mode !== 'AUTO';
    el.pdRun.classList.toggle('run', !info.running);
    el.pdRun.innerHTML = info.running ? '■ 정지' : '▶ 재생';
    el.pdEmpty.hidden = info.count > 0;

    var sheet = document.querySelector('#pendant .pd-sheet');
    if (sheet) sheet.classList.toggle('auto', info.mode === 'AUTO');
    if (el.pdAutoBox) {
      el.pdAutoBox.hidden = info.mode !== 'AUTO';
      if (info.mode === 'AUTO') {
        el.pdAutoStep.textContent = 'P' + (info.step + 1) + ' / ' + info.count;
        el.pdAutoSteps.innerHTML = '';
        info.points.forEach(function (p) {
          var c = document.createElement('span');
          c.className = 'pd-astep ' + tagCls(p.tag) + (p.i === info.step ? ' on' : '');
          c.textContent = 'P' + (p.i + 1);
          el.pdAutoSteps.appendChild(c);
        });
      }
    }
    /* 인터록 */
    el.pdInterlock.classList.toggle('on', info.interlock);
    el.pdInterlock.innerHTML = '<span>간섭 구역 인터록 (WAIT DI)</span><em>' + (info.interlock ? 'ON' : 'OFF') + '</em>';
    el.pdZone.textContent = info.zone
      ? (info.interlock ? '다른 로봇이 구역을 비울 때까지 WAIT 지점에서 대기합니다.' : '인터록이 꺼져 있습니다. 두 로봇이 동시에 구역에 들어가면 실제로 충돌합니다.')
      : '이 로봇은 단독 셀이라 간섭 구역이 없습니다.';

    /* 포인트 목록 */
    var list = el.pdProgList;
    list.innerHTML = '';
    if (!info.count) {
      list.appendChild(h('div', 'pd-empty', '저장된 포인트가 없습니다.<br>조그로 자세를 잡고 <b>포인트 저장</b>을 누르세요.'));
    } else {
      info.points.forEach(function (p) {
        var row = h('div', 'pd-prow' + (p.i === info.sel ? ' on' : ''));
        var main = h('button', 'pmain', '<b>P' + (p.i + 1) + '</b><span class="pmeta">' + (p.j ? ('J1 ' + Math.round(p.j[0] * 57.3) + '° · J2 ' + Math.round(p.j[1] * 57.3) + '° · J3 ' + Math.round(p.j[2] * 57.3) + '°') : '') + '</span>');
        main.addEventListener('click', function () {
          sf.setMode(cur, 'T1');
          sf.stepTo(cur, p.i);
          refresh();
        });
        row.appendChild(main);
        var tg = h('button', 'tg ' + tagCls(p.tag), tagLabel(p.tag));
        tg.title = '누를 때마다 태그 변경';
        tg.addEventListener('click', function (e) {
          e.stopPropagation();
          var idx = 0;
          for (var ti = 0; ti < TAGS.length; ti++) if (TAGS[ti].k === p.tag) idx = ti;
          var nx = TAGS[(idx + 1) % TAGS.length].k;
          sf.retagPoint(cur, p.i, nx);
          toast('P' + (p.i + 1) + ' 태그 → ' + tagLabel(nx), 1500);
          refresh();
        });
        row.appendChild(tg);
        list.appendChild(row);
      });
    }
    refreshList();
    updateBp();
    if (el.pdAlarmTxt) updateAlarm();
  }
  function tagCls(k) {
    for (var i = 0; i < TAGS.length; i++) if (TAGS[i].k === k) return TAGS[i].c;
    return '';
  }
  function updateBp() {
    if (!el.pdBpInfo || !sf || !sf.blueprintInfo) return;
    var b = sf.blueprintInfo('1');
    el.pdBpInfo.textContent = b
      ? ('슬롯 1 · ' + b.from + ' · P' + b.count + '개 · 불러오면 현재 프로그램을 덮어씁니다')
      : '다른 로봇에 같은 프로그램을 붙여넣을 수 있습니다. (슬롯 1 비어 있음)';
  }

  function updateAlarm() {
    var c = sf.collision();
    if (!el.pdAlarm || !el.pdAlarmTxt) return;
    if (c) {
      el.pdAlarm.hidden = false;
      el.pdAlarmTxt.innerHTML = '<b>COLLISION DETECTED</b><span>로봇 간섭 충돌 · ' + c.ids.join(' ↔ ') + '</span>' +
        '<em>' + (c.t < 1 ? '방금' : Math.round(c.t) + '초 전') + ' · ' + (c.lane || '') + '라인 정지</em>';
      showAlarmBar();
    } else {
      el.pdAlarm.hidden = true;
      hideAlarmBar();
    }
  }
  function showAlarmBar() {
    if (!el.pdAlarmBar) return;
    el.pdAlarmBar.hidden = false;
    el.pdAlarmBar.classList.add('on');
  }
  function hideAlarmBar() {
    if (!el.pdAlarmBar) return;
    el.pdAlarmBar.classList.remove('on');
    setTimeout(function () { if (!el.pdAlarmBar.classList.contains('on')) el.pdAlarmBar.hidden = true; }, 250);
  }

  function sfTick(dt) {
    if (hold && cur) {
      var step = Math.max(0.008, Math.min(0.05, dt));
      if (hold.j != null) sf.jogJoint(cur, hold.j, hold.dir, step);
      else if (hold.w != null) sf.jogWorld(cur, hold.w, hold.dir, step);
    }
    if (!openState) return;
    uiT += dt;
    if (uiT > 0.14) { uiT = 0; refresh(); }
  }

  /* ── 미시운전 필요 알림 ── */
  function needTeach(cellKey) {
    var list = sf.robots().filter(function (r) { return r.cellKey === cellKey && !r.ready; });
    if (!list.length) return;
    var hint = $('pdHint');
    if (!hint) return;
    hint.hidden = false;
    hint.innerHTML = '<span class="ico">🦾</span><div><b>' + list[0].label + '</b><span>미시운전 · 펜던트로 티칭이 필요합니다</span></div>' +
      '<button type="button">펜던트 열기</button>';
    hint.querySelector('button').onclick = function () { hint.hidden = true; openRobot(list[0].id); };
    clearTimeout(hint._h);
    hint._h = setTimeout(function () { hint.hidden = true; }, 12000);
  }
  function onAlarm(c) {
    showAlarmBar();
    if (el.pdAlarmTxt) updateAlarm();
    /* 충돌 안내는 pdAlarmBar(조치 버튼 포함) 하나로 통일 — 힌트 배너를 겹쳐 띄우지 않는다 */
  }
  function clearAlarm() { hideAlarmBar(); if (el.pdAlarm) el.pdAlarm.hidden = true; }

  return {
    init: init, open: openRobot, close: close, refresh: refresh, refreshList: refreshList,
    tick: sfTick, needTeach: needTeach, onAlarm: onAlarm, clearAlarm: clearAlarm,
    isOpen: function () { return openState; }
  };
})();
