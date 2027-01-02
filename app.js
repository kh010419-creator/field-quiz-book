/* 현장지식 퀴즈북 — 앱 로직 */
(function () {
  'use strict';

  /* ---------- 상수 ---------- */
  var HOUR = 36e5;
  var REVEAL_MS = 48 * HOUR;
  var PRICE = 19000;
  var PASS_PRICE = 3300;   /* 긴급 열람 3회 묶음 정가 · 1회 1,100원꼴 (2026-12-18 2,700 → 3,300) */
  var PASS_USES = 3;       /* 묶음 1건에 포함된 1시간 열람 횟수 */
  /* 리필권 — 이미 묶음을 산 사람이 1회만 더 필요할 때. 묶음(1회 1,100원꼴)보다
     비싸지만 3,300원을 다시 내지 않아도 되게 한 선택지다. */
  var REFILL_PRICE = 2200;
  var REFILL_USES = 1;
  /* 🎁 포인트 교환 — 500P를 1시간 긴급 열람 1회로 바꾼다. 출금 최소(5,000P)까지
     기다리지 않고 쌓인 포인트를 바로 쓸 수 있게 한 보상이다. 현금 결제 누적
     (passSpend)과는 완전히 분리한다: 포인트로 받은 열람권이 소장판 차액
     (19,000 − 현금 결제액)을 깎으면 포인트를 현금처럼 쓰는 어뷰징이 된다. */
  var PASS_POINTS = 500;
  var EXCH_MAX = 30;       /* 기기에 남기는 교환 내역 최대 건수 */
  var MIN_WITHDRAW = 5000;
  /* 🧾 구매 영수증 — 낸 금액의 기록. 종류는 이 넷뿐이고(값은 번역 사전의 키),
     금액·시각·주문번호만 남긴다. 포인트·소장 권한과는 완전히 분리된 표시 전용 값이다. */
  var ORDER_KINDS = {
    keep: '전체 소장판',
    upgrade: '소장판 업그레이드 (차액)',
    bundle: '긴급 열람 3회 묶음',
    refill: '리필권 1회'
  };
  var ORDERS_MAX = 30;
  var DAILY_LIMIT = 3;
  var BLIND_MS = 10000;    /* 미해결 문제 열람 즉시 시작되는 10초 */
  var LS_KEY = 'fqb.state.v2';
  /* 전자책 열람 안내 4줄 — 언어별 문장 틀(i18n/<언어>/ui.json 사전의 키가 되는 한국어 원문) */
  var EBOOK_RULE = [
    '<b>긴급 열람 3회 묶음 · {a}원</b> — 1회 {b}원꼴, 1회당 1시간. 챕터에서 1회씩 사용합니다.',
    '<b>전체 소장판 · {a}원</b> — 모든 심화 챕터를 계속 열람합니다.',
    '3회 묶음을 산 뒤 소장판으로 바꾸면 <b>이미 낸 {a}원을 빼고 {b}원</b>만 결제합니다.',
    '{a}일 연속 출석하면 <b>24시간 무료 열람권</b> 1장을 받아 심화 챕터 하나를 열 수 있습니다.'
  ];
  /* 🔓 제작자 전체 열람 — 이 기기 localStorage 한 칸에만 켜지는 스위치 */
  var OWNER_KEY = 'fqb.owner.v1';
  var OWNER_CODE = 'fqb-kroong-1204';   /* ?owner=<코드> 로 들어오면 켜진다 */
  var USEFUL_DAILY = 10;   /* 하루 '유익함' 상한 — 다중 계정 품앗이로 유익함을 몰아주는 것을 완화 */
  var FREEZE_EVERY = 4;    /* 연속 출석 4일마다 보호권 1장 */
  var FREEZE_MAX = 2;      /* 보유 가능한 보호권 최대 2장 */
  var DAY_MIN_MS = 20 * 36e5;  /* 하루 출석 인정 최소 실제 경과시간 (기기 시계 되돌림 차단) */
  var REVIEW_DAILY = 3;    /* 오답 복습 완료 적립 하루 상한 */
  var REVIEW_POINT = 1;    /* 복습 완료 1문제당 적립 */
  var REVIEW_MAX = 40;     /* 복습 목록 최대 보관 수 */
  var MISS_MAX = 9;        /* 문제별 '몇 번 틀렸는지' 기록 상한 — 오답 노트 정렬·표시에만 쓴다 */
  var VBADGE_MIN = 3;      /* '검증 출제자' 배지: 유익함 검증을 통과한 문제 3개 이상 */
  var PASS_WARN_MS = 3 * HOUR;  /* 열람권 만료 임박 안내 (3시간 이내) */
  var REPORT_DAILY = 5;    /* 하루 신고 상한 — 한 계정이 검토 대기열을 도배하는 것을 완화 */
  var DAILY_SET = 5;       /* 오늘의 5문제 — 매일 바뀌는 짧은 세트 */
  var DAILY_BONUS = 2;     /* 오늘의 5문제를 다 풀면 +2P (하루 1회) */
  var HOME_ROOM_MIN = 5;   /* '내 분야'로 인정하는 최소 시도 수 — 한두 문제로 취향을 정하지 않는다 */
  var SUBMIT_MIN_MS = 400; /* 이보다 빠른 정답은 적립하지 않는다 — 서버(fn_record_attempt)와 같은 기준 */
  var SUBMIT_GAP_MS = 700; /* 연속 제출 최소 간격 — 연타·매크로로 문제를 쓸어담는 것을 완화 */
  /* ⚔️ 1:1 맞짱 · 📸 현장 사진 · 🆘 긴급 SOS (2차 기능) */
  var DUEL_N = 5;              /* 맞짱 문제 수 — 양쪽이 똑같은 5문제를 푼다 */
  var DUEL_VER = 1;            /* 링크 페이로드 버전 */
  var DUEL_NICK_RX = /^[가-힣A-Za-z0-9 ._@-]{1,14}$/;  /* 링크에 실리는 닉네임 형식 */
  var PHOTO_W = 720;           /* 첨부 사진 가로 최대 px — canvas에서 축소 */
  var PHOTO_H = 960;           /* 세로 최대 px (세로 사진 대비) */
  var PHOTO_MAX = 170000;      /* data URL 최대 길이(약 125KB) — localStorage 보호 */
  var PHOTO_RAW_MAX = 12 * 1024 * 1024;  /* 원본 파일 최대 12MB */
  var SOS_DAILY = 3;           /* 하루 SOS 글 상한 */
  /* 🧠 간격 반복 복습 — Brainscape의 confidence-based repetition을 3단계로 줄인 것.
     무한 반복이 아니라 '한 번 본 문제를 잊을 때쯤 다시' 보게 하는 장치다. */
  var SRS_DAY = 864e5;
  var SRS_IV = { 1: 1, 2: 3 };   /* 1단계 → 하루 뒤, 2단계 → 사흘 뒤, 3단계 = 완전 정복 */
  var SRS_MAX = 300;            /* 기기에 보관하는 복습 예약 최대 수 */
  /* 📝 내 메모 (39일 차) — 문제별 한 줄 정리 길이 상한. 기기 로컬(state.notes)에만 남기고
     포인트·열람권·랭킹과는 무관하다. */
  var MEMO_MAX = 80;
  /* ↩ 되돌리기 (40일 차) — 실수로 지운 메모·뺀 수첩을 토스트에서 한 번 눌러 되돌리는 시간 창(ms).
     되돌리기 함수는 메모리(undoCtx)에만 두고 저장 키·서버·포인트·권한과는 무관하다. */
  var UNDO_MS = 5000;
  var SOS_MAX = 60;            /* 기기에 보관하는 SOS 글 수 */
  var SOS_ANSWERS_MAX = 20;    /* 글 하나에 붙는 답변 수 */
  var SOS_ANSWERS_DAILY = 10;  /* 하루 답변 상한 — 여러 글에 같은 답을 뿌리는 도배를 완화 */
  /* 📈 이번 주 리포트 — 하루에 같은 문제는 한 번만 세는 '푼 문제' 기록.
     포인트·적립과 무관한 자기 점검용이라 기기에만 남긴다(최근 2주치). */
  var WEEK_LOG_MAX = 600;
  /* 데모 시뮬레이션 버튼은 ?demo=1 에서만 노출 — 실사용 화면에서 포인트 파밍에 쓰이지 않게 */
  var DEMO = (function () { try { return /[?&]demo=1(&|$)/.test(location.search); } catch (e) { return false; } })();

  /* ---------- 운영자 숨김 목록 (moderation.js) ----------
     서버에 남아 있는 테스트·신고 문항을 앱 화면과 개수 집계에서 뺀다. uuid 비교는
     하이픈·대소문자를 무시하고 '문자/숫자만' 남겨서 한다(저장값 표기가 달라도 잡힌다). */
  var MOD_HIDDEN = (function () {
    var set = Object.create(null);
    var src = (window.FQB_MODERATION && window.FQB_MODERATION.hiddenQuestionIds) || [];
    if (!Array.isArray(src)) return set;
    src.slice(0, 500).forEach(function (id) {
      var k = String(id == null ? '' : id).replace(/[^A-Za-z0-9]/g, '').toLowerCase();
      if (k.length >= 16) set[k] = 1;
    });
    return set;
  })();
  function modHiddenId(id) {
    var k = String(id == null ? '' : id).replace(/[^A-Za-z0-9]/g, '').toLowerCase();
    return !!(k && MOD_HIDDEN[k]);
  }

  /* ---------- 현장 실력 티어 (재미용) ----------
     포인트·적립과 완전히 분리된 '경험치'다. 정답을 맞히면 10 XP가 쌓이고,
     게이지가 100%가 되면 3판 2선승 승급전이 열린다. 실패해도 70%로 복구되어
     다시 맞히면 재도전할 수 있다 — 돈이 걸리지 않으므로 파밍·중복 적립 걱정이 없다. */
  var TIERS = [
    { id: 'rookie', name: '견습생', emoji: '🔧', desc: '현장 용어와 순서를 익히는 중' },
    { id: 'worker', name: '실무자', emoji: '🛠', desc: '기본 점검은 손에 익었다' },
    { id: 'trouble', name: '트러블슈터', emoji: '🧰', desc: '문제가 보이면 원인부터 좁힌다' },
    { id: 'ace', name: '라인 에이스', emoji: '⚙️', desc: '라인을 세우고 다시 돌린다' },
    { id: 'master', name: '마스터 엔지니어', emoji: '🏆', desc: '현장이 묻고 답을 듣는 사람' }
  ];
  var TIER_XP_STEP = 10;      /* 정답 1문제마다 쌓이는 티어 경험치 */
  var TIER_XP_MAX = 100;      /* 게이지 100%에서 승급전 도전 */
  var TIER_FAIL_XP = 70;      /* 승급전 실패 시 복구되는 경험치 */
  var PLACE_N = 5;            /* 배치고사 문항 수 (10초씩) */
  var BO3_N = 3;              /* 승급전 3판 */
  var BO3_NEED = 2;           /* 3판 중 2판 이상 맞히면 승급 */
  /* 공개물에 쓰는 닉네임 — 실명은 화면·문구 어디에도 넣지 않는다 */
  var MY_NICK = '크로옹';
  /* 홈 빠른 실행 타일 아이콘 — 색을 바꾸지 않는 한 가지 선(line) 아이콘으로 통일한다 */
  var TILE_IC = {
    study: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5h3.2l9.8 9h3.5"/><path d="M3.5 16.5h3.2l9.8-9h3.5"/><path d="M18 4.5l2.5 3-2.5 3"/><path d="M18 13.5l2.5 3-2.5 3"/></svg>',
    flash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="3"/><path d="M3 10.5h18"/><path d="M7 14.5h3"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4.5h10a1 1 0 0 1 1 1v14l-6-4-6 4v-14a1 1 0 0 1 1-1z"/></svg>',
    tier: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5.5 20v-6"/><path d="M12 20V9"/><path d="M18.5 20V4"/></svg>',
    duel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3 5.5 14h5l-1 7 8-11h-5l.5-7z"/></svg>',
    sos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 7.8v4.6"/><path d="M12 16.1h.01"/></svg>'
  };
  /* ---------- 🏭 나만의 스마트 팩토리 (차체 → 도장 → 의장) ----------
     문제를 풀어 모은 기록이 '내 공장'의 로봇·설비로 보이게 한다. 해금 조건은 저장값이
     아니라 실제 풀이 기록(solved·ledger·duelRec)에서 매번 다시 계산한다 — localStorage를
     고쳐도 없는 로봇이 열리지 않는다. 저장하는 것은 '자리별 설비'뿐이다.
     3D 장면은 workshop3d.js(Three.js 로컬 번들)가 그리고, 이 파일은 자리·해금·문구만 안다. */
  /* 자리 10곳 — 3개 공정(로봇 7대) + 제어·안전 + 작업자 코너 */
  var WS_SLOTS = [
    { id: 'bodyR1', label: '차체 로봇 자리 {n}', n: 1, zone: 'body' },
    { id: 'bodyR2', label: '차체 로봇 자리 {n}', n: 2, zone: 'body' },
    { id: 'bodyR3', label: '차체 로봇 자리 {n}', n: 3, zone: 'body' },
    { id: 'paintR1', label: '도장 로봇 자리 {n}', n: 1, zone: 'paint' },
    { id: 'paintR2', label: '도장 로봇 자리 {n}', n: 2, zone: 'paint' },
    { id: 'asmR1', label: '의장 로봇 자리 {n}', n: 1, zone: 'asm' },
    { id: 'asmR2', label: '의장 로봇 자리 {n}', n: 2, zone: 'asm' },
    { id: 'control', label: '제어·안전 설비', zone: 'line' },
    { id: 'bench', label: '작업자 작업대', zone: 'office' },
    { id: 'wall', label: '작업자 벽면', zone: 'office' }
  ];
  /* 공정 3개 + 제어·안전 + 작업자 코너 — 화면의 구역 카드와 장비 도감 묶음에 쓴다 */
  var WS_ZONES = [
    { id: 'body', name: '차체 공정', emoji: '🤖', color: '#e8b420' },
    { id: 'paint', name: '도장 공정', emoji: '🎨', color: '#2f6fb5' },
    { id: 'asm', name: '의장 공정', emoji: '🔧', color: '#1f9d55' },
    { id: 'line', name: '제어·안전', emoji: '🛡️', color: '#64748b' },
    { id: 'office', name: '작업자 코너', emoji: '🧰', color: '#8b5cf6' }
  ];
  /* 4개 산업 라인 — 같은 자리·같은 설비를 산업별 공정 흐름으로 다시 보여 준다.
     자리(body/paint/asm)는 그대로라 저장값·해금 조건을 한 벌만 두면 된다. */
  var WS_LINES = [
    {
      id: 'car', emoji: '🚗', short: '자동차', name: '자동차 라인',
      chapters: true,
      zones: [
        { name: '차체 공정', emoji: '🤖', color: '#e8b420' },
        { name: '도장 공정', emoji: '🎨', color: '#2f6fb5' },
        { name: '의장 공정', emoji: '🔧', color: '#1f9d55' }
      ]
    },
    {
      id: 'fab', emoji: '💎', short: '반도체', name: '반도체 팹',
      zones: [
        { name: '웨이퍼 투입', emoji: '💠', color: '#2563eb' },
        { name: '노광·식각', emoji: '🔬', color: '#e0a41e' },
        { name: '패키징·검사', emoji: '📦', color: '#0ea5e9' }
      ]
    },
    {
      id: 'ess', emoji: '🔋', short: '배터리', name: '배터리·ESS 라인',
      zones: [
        { name: '셀 적층·조립', emoji: '🧱', color: '#1f9d55' },
        { name: '충방전·에이징', emoji: '🔌', color: '#c9a227' },
        { name: '모듈·팩 조립', emoji: '🔩', color: '#0d9488' }
      ]
    },
    {
      id: 'power', emoji: '⚡', short: '전력·제어', name: '전력·제어 라인',
      zones: [
        { name: '수전·변압', emoji: '🏗️', color: '#c9a227' },
        { name: '제어·보호반', emoji: '🛡️', color: '#2dd4bf' },
        { name: '배전·부하', emoji: '⚙️', color: '#e07a2c' }
      ]
    }
  ];
  /* ---------- 자동차 공장 3개 챕터 (순서대로 해금) ----------
     차체(BIW) → 도장 → 의장. 3D는 workshop3d.js 가 챕터별 장면을 따로 그린다. */
  var WS_CHAPS = [
    {
      id: 'body', emoji: '🏗️', name: '차체 공장', sub: 'BIW · 로봇 {n}대', robots: 254, cond: { k: 'base' },
      zones: [
        { name: '플로어 라인', emoji: '🟨', color: '#e8b420' },
        { name: '사이드 라인', emoji: '🟦', color: '#2f6fb5' },
        { name: 'BB 라인', emoji: '🟩', color: '#1f9d55' },
        { name: '무빙 라인', emoji: '🟧', color: '#e07a2c' },
        { name: '바디 컴플릿', emoji: '⬜', color: '#8b5cf6' }
      ]
    },
    {
      id: 'paint', emoji: '🎨', name: '도장 공장', sub: '도장 · 로봇 {n}대', robots: 88, cond: { k: 'total', n: 15 },
      zones: [
        { name: '전착·침지', emoji: '🔵', color: '#2563eb' },
        { name: '실러·프라이머', emoji: '🩵', color: '#0ea5e9' },
        { name: '베이스·클리어', emoji: '🟠', color: '#e07a2c' },
        { name: '오븐·검사', emoji: '🟣', color: '#8b5cf6' }
      ]
    },
    {
      id: 'asm', emoji: '🔧', name: '의장 공장', sub: '의장 · 로봇 {n}대', robots: 56, cond: { k: 'total', n: 40 },
      zones: [
        { name: '트림·내장', emoji: '🟩', color: '#1f9d55' },
        { name: '섀시 도킹', emoji: '🟦', color: '#2f6fb5' },
        { name: '글라스·시트', emoji: '🟪', color: '#8b5cf6' },
        { name: '휠·도어', emoji: '🟠', color: '#e07a2c' }
      ]
    },
    {
      id: 'pdi', emoji: '🧪', name: '검차·주행테스트 공장', sub: 'PDI · 테스트 트랙', robots: 4, cond: { k: 'total', n: 70 },
      zones: [
        { name: '다이나모·에이밍', emoji: '🟦', color: '#2f6fb5' },
        { name: '수밀 시험', emoji: '🩵', color: '#0ea5e9' },
        { name: '주행 트랙', emoji: '🟥', color: '#c8402f' },
        { name: 'OK 야드', emoji: '🟩', color: '#1f9d55' }
      ]
    }
  ];
  /* 로봇 도색 테마 — 탭하면 공장 전체 로봇 색이 바로 바뀐다 */
  var WS_ROBOT_THEMES = [
    { id: 'orange', color: '#ef6c1a', name: '오렌지', sub: '가와사키 · 현대', cond: { k: 'base' } },
    { id: 'yellow', color: '#f2b21a', name: '옐로우', sub: '화낙', cond: { k: 'total', n: 10 } },
    { id: 'white', color: '#e9eef4', name: '화이트', sub: 'ABB', cond: { k: 'total', n: 20 } },
    { id: 'steel', color: '#6b7784', name: '다크 스틸', sub: '중장비', cond: { k: 'total', n: 30 } }
  ];
  var WS_ENVS = [
    { id: 'day', name: '주간 가동', emoji: '☀️', cond: { k: 'base' } },
    { id: 'night', name: '야간 가동', emoji: '🌙', cond: { k: 'total', n: 5 } }
  ];
  /* 차체 공장 5개 라인 — 한 줄씩 '설치'해서 260여 대 공장을 완성한다 */
  var WS_BIW_LINES = [
    { id: 'floor', emoji: '🟨', name: '플로어 라인', sub: '언더바디 · 리어 플로워 메리지', robots: 56, cond: { k: 'base' } },
    { id: 'side', emoji: '🟦', name: '사이드 라인', sub: '인너·아우터 LH/RH', robots: 62, cond: { k: 'total', n: 5 } },
    { id: 'bb', emoji: '🟩', name: 'BB 라인', sub: '메인벅 · 루프 · 리스폿', robots: 54, cond: { k: 'total', n: 12 } },
    { id: 'moving', emoji: '🟧', name: '무빙 라인', sub: '도어 · 후드 · 테일게이트', robots: 48, cond: { k: 'total', n: 20 } },
    { id: 'complete', emoji: '⬜', name: '바디 컴플릿', sub: '정도 검사 · 도장 반출', robots: 34, cond: { k: 'total', n: 30 } }
  ];

  /* 자리마다 다른 공정 이름 — 로봇 자리는 '로봇 n호'로 부른다 */
  var WS_ROBOT = { arm: 1, arm2: 1, arm3: 1, spray: 1, spray2: 1, asm: 1, asm2: 1 };
  /* 해금 조건 — base(기본) · total(총 N문제) · room(분야 N문제) · daily(오늘의 5문제 완주) · duel(맞짱) */
  var WS_COND = {
    base: { k: 'base' },
    total5: { k: 'total', n: 5 },
    total10: { k: 'total', n: 10 },
    total15: { k: 'total', n: 15 },
    robot3: { k: 'room', rid: 'robot', n: 3, label: '로봇' },
    robot10: { k: 'room', rid: 'robot', n: 10, label: '로봇' },
    electric3: { k: 'room', rid: 'electric', n: 3, label: '전기' },
    factory3: { k: 'room', rid: 'factory', n: 3, label: '제조현장' },
    fire3: { k: 'room', rid: 'fire', n: 3, label: '소방' },
    semi3: { k: 'room', rid: 'semiconductor', n: 3, label: '반도체' },
    daily: { k: 'daily' },
    duel: { k: 'duel' }
  };
  /* 등급 4단계 — 모으는 맛을 만드는 축. 색은 styles.css의 .g-*와 1:1로 맞춘다. */
  var WS_GRADE = { common: '일반', rare: '레어', epic: '에픽', master: '마스터' };
  var WS_GRADE_ORDER = ['common', 'rare', 'epic', 'master'];
  /* 설비 21종 — 로봇 7대(차체 3 · 도장 2 · 의장 2) + 제어·안전 5 + 작업자 코너 9.
     cond는 기존 해금 조건 그대로다(포인트·티어·맞짱 등 실제 기록). */
  var WS_ITEMS = [
    { id: 'arm', name: '6축 로봇팔', slot: 'bodyR1', cond: WS_COND.base, grade: 'rare', zone: 'body', emoji: '🤖' },
    { id: 'arm2', name: '6축 로봇팔 2호', slot: 'bodyR2', cond: WS_COND.total5, grade: 'rare', zone: 'body', emoji: '🤖' },
    { id: 'arm3', name: '6축 로봇팔 3호', slot: 'bodyR3', cond: WS_COND.total15, grade: 'epic', zone: 'body', emoji: '🤖' },
    { id: 'spray', name: '도장 스프레이 로봇', slot: 'paintR1', cond: WS_COND.robot3, grade: 'rare', zone: 'paint', emoji: '🎨' },
    { id: 'spray2', name: '도장 스프레이 로봇 2호', slot: 'paintR2', cond: WS_COND.total10, grade: 'epic', zone: 'paint', emoji: '🎨' },
    { id: 'asm', name: '의장 조립 로봇', slot: 'asmR1', cond: WS_COND.factory3, grade: 'epic', zone: 'asm', emoji: '🔧' },
    { id: 'asm2', name: '의장 조립 로봇 2호', slot: 'asmR2', cond: WS_COND.daily, grade: 'master', zone: 'asm', emoji: '🔧' },
    { id: 'plc', name: 'PLC 제어랙', slot: 'control', cond: WS_COND.factory3, grade: 'rare', zone: 'line', emoji: '🖥️' },
    { id: 'tower', name: '3색 경광등', slot: 'control', cond: WS_COND.base, grade: 'common', zone: 'line', emoji: '🚨' },
    { id: 'hmi', name: 'HMI 패널', slot: 'control', cond: WS_COND.robot3, grade: 'rare', zone: 'line', emoji: '📟' },
    { id: 'curtain', name: '안전 라이트 커튼', slot: 'control', cond: WS_COND.total15, grade: 'epic', zone: 'line', emoji: '🔦' },
    { id: 'ext', name: '소화기', slot: 'control', cond: WS_COND.fire3, grade: 'rare', zone: 'line', emoji: '🧯' },
    { id: 'meter', name: '디지털 멀티미터', slot: 'bench', cond: WS_COND.electric3, grade: 'rare', zone: 'office', emoji: '🔌' },
    { id: 'pendant', name: '티칭 펜던트', slot: 'bench', cond: WS_COND.robot10, grade: 'master', zone: 'office', emoji: '🎛️' },
    { id: 'coffee', name: '작업실 커피머신', slot: 'bench', cond: WS_COND.daily, grade: 'master', zone: 'office', emoji: '☕' },
    { id: 'toolbox', name: '공구함', slot: 'bench', cond: WS_COND.total10, grade: 'epic', zone: 'office', emoji: '🧰' },
    { id: 'boots', name: '안전화', slot: 'bench', cond: WS_COND.total15, grade: 'epic', zone: 'office', emoji: '🥾' },
    { id: 'trophy', name: '1:1 트로피', slot: 'bench', cond: WS_COND.duel, grade: 'master', zone: 'office', emoji: '🏆' },
    { id: 'helmet', name: '안전모', slot: 'wall', cond: WS_COND.base, grade: 'common', zone: 'office', emoji: '⛑️' },
    { id: 'sign', name: '안전 수칙 표지', slot: 'wall', cond: WS_COND.total5, grade: 'common', zone: 'office', emoji: '🪧' },
    { id: 'wafer', name: '웨이퍼 액자', slot: 'wall', cond: WS_COND.semi3, grade: 'master', zone: 'office', emoji: '💠' }
  ];

  /* 데모 시드의 '최초 해결자' — 데모 랭킹에 이미 있는 닉네임만 돌려 쓴다(새 사람을 지어내지 않는다) */
  var DEMO_FIRST = {
    robot: ['로봇 12년차', '로봇 7년차', '로봇 9년차', '로봇 5년차'],
    kitchen: ['중식 12년차', '한식 10년차', '양식 8년차', '외식 15년차'],
    electric: ['전기 15년차', '설비 10년차', '전기 9년차'],
    fun: ['넌센스 담당', '퀴즈 수집가', '상식방 운영자']
  };
  function demoFirstSolver(roomId, i) {
    var list = DEMO_FIRST[roomId];
    if (!list || !list.length) return '';
    return list[Math.abs(i) % list.length];
  }

  /* 현장 가이드 연계 — 로봇·제조현장 방에서만, 정답·해설을 본 뒤에만 노출한다.
     풀이 중(10초 타이머)에는 어떤 광고·외부 링크도 띄우지 않는 원칙을 지킨다. */
  var GUIDE_URL = 'https://kh010419-creator.github.io/robot-commissioning-ebook/';
  var GUIDE_SAMPLE_URL = 'https://7070553352872.gumroad.com/l/sample-en-free';

  /* 분야 정의는 seeds/rooms.js(window.FQB_ROOMS), 문항은 seeds/*.js가 단일 출처다.
     서버(Supabase)에서 받아 온 방은 ROOMS 뒤에 덧붙인다. */
  var CATS = (window.FQB_CATS || [{ id: 'all', label: '전체' }]).slice();
  var ROOMS = (window.FQB_ROOMS || []).slice();

  /* ---------- 언어 (12개) ----------
     ko는 원문 그대로다. 나머지 11개 언어는 i18n/<코드>/ 언어팩(ui.json·rooms.json·questions.json)을
     그 언어를 처음 고를 때만 받아온다(lazy) — 첫 화면 로딩을 무겁게 하지 않는다.
     브라우저 언어가 목록에 있으면 그 언어로 열리고, 없으면 영어로 연다.
     URL ?lang=xx · localStorage · 상단 언어 버튼(선택 시트)으로 바꾼다. */
  var LANGS = [
    { c: 'ko', s: 'KO', n: '한국어', t: '현장지식 퀴즈북 · 10초 현장 퀴즈 챌린지' },
    { c: 'en', s: 'EN', n: 'English', t: 'Field Quiz Book · 10-second field quiz' },
    { c: 'ja', s: 'JA', n: '日本語', t: '現場知識クイズブック · 10秒現場クイズ' },
    { c: 'zh', s: 'ZH', n: '简体中文', t: '现场知识问答书 · 10秒现场问答' },
    { c: 'es', s: 'ES', n: 'Español', t: 'Field Quiz Book · quiz de campo en 10 segundos' },
    { c: 'de', s: 'DE', n: 'Deutsch', t: 'Field Quiz Book · 10-Sekunden-Feldquiz' },
    { c: 'fr', s: 'FR', n: 'Français', t: 'Field Quiz Book · quiz terrain en 10 secondes' },
    { c: 'pt', s: 'PT', n: 'Português', t: 'Field Quiz Book · quiz de campo em 10 segundos' },
    { c: 'vi', s: 'VI', n: 'Tiếng Việt', t: 'Field Quiz Book · quiz hiện trường 10 giây' },
    { c: 'id', s: 'ID', n: 'Bahasa Indonesia', t: 'Field Quiz Book · kuis lapangan 10 detik' },
    { c: 'hi', s: 'HI', n: 'हिन्दी', t: 'फील्ड क्विज़ बुक · 10 सेकंड फील्ड क्विज़' },
    { c: 'ar', s: 'AR', n: 'العربية', t: 'كتاب أسئلة الميدان · اختبار ميداني في 10 ثوانٍ', rtl: true }
  ];
  var LANG_KEY = 'fqb.lang.v1';
  var LANG_CODES = LANGS.map(function (l) { return l.c; });
  function langOf(code) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].c === code) return LANGS[i];
    return LANGS[0];
  }
  var LANG = (function () {
    try {
      var m = /[?&]lang=([a-zA-Z-]{2,7})(?:&|$)/.exec(location.search);
      if (m) {
        var q = m[1].toLowerCase().split('-')[0];
        if (LANG_CODES.indexOf(q) >= 0) return q;
      }
    } catch (e) { /* 무시 */ }
    try {
      var saved = localStorage.getItem(LANG_KEY);
      if (saved && LANG_CODES.indexOf(saved) >= 0) return saved;
    } catch (e) { /* 무시 */ }
    try {
      var nav = String(navigator.language || navigator.userLanguage || 'ko').toLowerCase();
      var b = nav.split('-')[0];
      if (LANG_CODES.indexOf(b) >= 0) return b;
      return 'en';   /* 목록에 없는 언어권은 영어로 */
    } catch (e) { return 'ko'; }
  })();
  function isKO() { return LANG === 'ko'; }
  function isEN() { return LANG === 'en'; }
  function isRTL() { return !!langOf(LANG).rtl; }
  var ROOMS_KO = ROOMS.map(function (r) { var o = {}; for (var k in r) o[k] = r[k]; return o; });
  var CATS_KO = CATS.map(function (c) { var o = {}; for (var k in c) o[k] = c[k]; return o; });

  /* ---------- 언어팩 로딩 (lazy) ----------
     i18n/<코드>/ui.json      UI 문구 사전 {dict, rules}
     i18n/<코드>/rooms.json   분야 이름·설명·소개·심화
     i18n/<코드>/questions.json  1,216문항(질문·보기·해설·출제자)
     한 언어팩은 한 번만 받고 기억한다. 주소에 버전을 붙여 캐시가 옛 팩을 돌려주지 않게 한다. */
  var PACK = {};              /* code → { ui, rooms } */
  var PACK_LOADING = {};
  var QDATA = {};             /* code → { seed-N: {q,o,e,a} } */
  var Q_LOADING = {};
  var PACK_VERSION = 'i18n64-2027-01-02';
  function fetchJson(path) {
    return fetch(path + '?v=' + PACK_VERSION, { cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  function loadPack(code) {
    if (code === 'ko') return Promise.resolve(true);
    if (PACK[code]) return Promise.resolve(true);
    if (PACK_LOADING[code]) return PACK_LOADING[code];
    PACK_LOADING[code] = Promise.all([fetchJson('i18n/' + code + '/ui.json'), fetchJson('i18n/' + code + '/rooms.json')])
      .then(function (res) {
        PACK_LOADING[code] = null;
        if (!res[0] || !res[1]) return false;
        PACK[code] = { ui: res[0], rooms: res[1] };
        return true;
      });
    return PACK_LOADING[code];
  }
  function loadQuestions(code) {
    if (code === 'ko') return Promise.resolve(true);
    if (QDATA[code]) return Promise.resolve(true);
    if (Q_LOADING[code]) return Q_LOADING[code];
    Q_LOADING[code] = fetchJson('i18n/' + code + '/questions.json').then(function (data) {
      Q_LOADING[code] = null;
      if (!data) return false;
      QDATA[code] = data;
      return true;
    });
    return Q_LOADING[code];
  }

  function localizeRooms() {
    var pack = LANG !== 'ko' && PACK[LANG] ? PACK[LANG].rooms : null;
    var tr = pack && pack.rooms ? pack.rooms : null;
    ROOMS.forEach(function (r, i) {
      var ko = ROOMS_KO[i] || r;
      var t = tr && tr[r.id];
      r.name = t && t.name ? t.name : ko.name;
      r.desc = t && t.desc ? t.desc : ko.desc;
      r.intro = t && t.intro ? t.intro : ko.intro;
      r.deep = t && t.deep ? t.deep : ko.deep;
    });
    var trCats = pack && pack.cats ? pack.cats : null;
    CATS.forEach(function (c, i) {
      var ko = CATS_KO[i] || c;
      var t = trCats && trCats.filter(function (x) { return x.id === c.id; })[0];
      c.label = t && t.label ? t.label : ko.label;
    });
  }

  /* 문항 검증 — 형식이 깨진 항목 하나로 앱 전체가 멈추지 않게 거른다.
     id는 배열 위치(seed-N)로 매기므로 기본 16 → 4일 차 44 → 신규 순서를 지킨다. */
  function validSeed(s) {
    if (!s || typeof s.q !== 'string' || typeof s.ex !== 'string') return false;
    if (!Array.isArray(s.opts) || s.opts.length !== 4) return false;
    if (typeof s.ans !== 'number' || s.ans < 0 || s.ans > 3) return false;
    if (s.opts.some(function (o) { return typeof o !== 'string' || !o; })) return false;
    return ROOMS.some(function (r) { return r.id === s.room; });
  }
  var SEEDS = (window.FQB_CORE_SEEDS || []).filter(validSeed)
    .concat((window.FQB_SEEDS || []).filter(validSeed));
  /* 원문(한국어) 보관 — 다른 언어로 전환했다가 돌아올 때 되돌린다 */
  var SEEDS_KO = SEEDS.map(function (s) {
    return { q: s.q, opts: s.opts.slice(), ex: s.ex, author: s.author };
  });

  /* 시드·저장값의 문항 문장을 선택한 언어로 맞춘다. 문제·보기·해설·출제자만 바꾸고
     포인트·기록 같은 저장값은 건드리지 않는다. */
  function localizeSeeds() {
    var data = LANG !== 'ko' && QDATA[LANG] ? QDATA[LANG] : null;
    SEEDS.forEach(function (s, i) {
      var ko = SEEDS_KO[i];
      if (!ko) return;
      var t = data ? data['seed-' + i] : null;
      s.q = t && t.q ? t.q : ko.q;
      s.opts = t && t.o && t.o.length === 4 ? t.o : ko.opts;
      s.ex = t && t.e ? t.e : ko.ex;
      s.author = t && t.a ? t.a : ko.author;
    });
    if (typeof state !== 'undefined' && state && state.problems) {
      state.problems.forEach(function (p) {
        var m = /^seed-(\d+)$/.exec(p.id);
        if (!m) return;
        var s = SEEDS[+m[1]];
        if (!s) return;
        p.question = s.q; p.options = s.opts; p.explain = s.ex; p.author = s.author;
      });
      (state.notices || []).forEach(function (nt) {
        var m2 = /^seed-(\d+)$/.exec(nt.pid || '');
        if (!m2) return;
        var s2 = SEEDS[+m2[1]];
        if (s2) nt.text = s2.q.slice(0, 22) + '…';
      });
    }
  }

  /* ---------- UI 문구 번역 (화면을 그린 뒤 입힌다) ----------
     i18n/<코드>/ui.json 의 사전(dict)과 규칙(rules)을 쓴다. 텍스트 노드와
     aria-label·placeholder·title·alt 속성만 바꾸므로 마크업은 손대지 않는다. */
  var UI_DICT = null, UI_RULES = null;
  function initUiDict() {
    if (UI_DICT !== null) return;
    var src = (PACK[LANG] && PACK[LANG].ui) || {};
    UI_DICT = src.dict || {};
    UI_RULES = (src.rules || []).map(function (r) {
      try { return [new RegExp(r[0]), r[1]]; } catch (e) { return null; }
    }).filter(Boolean);
  }
  function trCore(core) {
    if (!core) return null;
    initUiDict();
    if (Object.prototype.hasOwnProperty.call(UI_DICT, core)) return UI_DICT[core];
    var out = core, hit = false;
    for (var i = 0; i < UI_RULES.length; i++) {
      if (UI_RULES[i][0].test(out)) { out = out.replace(UI_RULES[i][0], UI_RULES[i][1]); hit = true; }
    }
    return hit ? out : null;
  }
  /* 문장 틀 + 값 채우기 — 숫자·가격이 문장 안에 들어가는 안내문은 사전에 틀을 넣어 두고
     {a} 같은 자리만 바꾼다(원문 한국어가 그대로 키가 된다). */
  function i18nTpl(ko, vars) {
    var s = ko;
    if (!isKO() && PACK[LANG]) {
      initUiDict();
      var t = UI_DICT[ko];
      if (typeof t === 'string' && t) s = t;
    }
    return s.replace(/\{(\w+)\}/g, function (_, k) {
      return vars && vars[k] != null ? String(vars[k]) : '';
    });
  }
  var TR_ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
  function translateDom(root) {
    if (isKO() || !PACK[LANG]) return;
    var host = root || document.body;
    if (!host) return;
    var walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null);
    var n = walker.currentNode, guard = 0;
    while (n && guard++ < 40000) {   /* 전자책 리더는 노드가 2만4천 개라 2만 상한에서 뒤쪽 챕터가 한국어로 남았다 */
      if (n.nodeType === 3) {
        var raw = n.nodeValue;
        var hostEl = n.parentElement;
        if (hostEl && hostEl.closest && hostEl.closest('noscript,script,style,.lang-btn,.lang-row,.admin-input')) {
          n = walker.nextNode();
          continue;
        }
        if (raw && /[가-힣]/.test(raw)) {
          var lead = /^\s*/.exec(raw)[0];
          var tail = /\s*$/.exec(raw)[0];
          var core = raw.slice(lead.length, raw.length - tail.length);
          var out = trCore(core);
          if (out != null && out !== core) n.nodeValue = lead + out.replace(/[ \t]{2,}/g, ' ') + tail;
        }
      } else if (n.nodeType === 1 && n !== host && n.tagName !== 'SCRIPT' && n.tagName !== 'STYLE') {
        for (var i = 0; i < TR_ATTRS.length; i++) {
          var v = n.getAttribute(TR_ATTRS[i]);
          if (v && /[가-힣]/.test(v)) {
            var o = trCore(v.trim());
            if (o != null) n.setAttribute(TR_ATTRS[i], o);
          }
        }
      }
      n = walker.nextNode();
    }
  }

  /* 화면이 다시 그려지거나 토스트처럼 나중에 붙는 문구도 선택한 언어로 바꾼다 */
  var trTimer = 0, trBusy = false, trObs = null;
  function scheduleTr() {
    if (trTimer) return;
    trTimer = setTimeout(function () {
      trTimer = 0;
      trBusy = true;
      try { translateDom(document.body); } catch (e) { /* 무시 */ }
      trBusy = false;
    }, 30);
  }
  function watchDom() {
    if (isKO() || trObs || !window.MutationObserver) return;
    trObs = new MutationObserver(function (muts) {
      if (trBusy) return;
      for (var i = 0; i < muts.length; i++) {
        if (muts[i].addedNodes && muts[i].addedNodes.length) { scheduleTr(); return; }
      }
    });
    trObs.observe(document.body, { childList: true, subtree: true });
  }

  /* 언어를 바꾼 뒤 화면 전체를 다시 그린다 */
  function applyLang() {
    document.documentElement.lang = LANG;
    document.documentElement.dir = isRTL() ? 'rtl' : 'ltr';
    document.documentElement.classList.toggle('rtl', isRTL());
    localizeRooms();
    localizeSeeds();
    if (typeof render === 'function' && state) {
      try { render(); } catch (e) { /* 아직 초기화 전이면 무시 */ }
      translateDom(document.body);
    }
    document.documentElement.classList.remove('i18n-wait');
    watchDom();
    try { document.title = langOf(LANG).t || document.title; } catch (e) { /* 무시 */ }
  }
  localizeRooms();
  if (!isKO()) document.documentElement.classList.add('i18n-wait');

  function setLang(next, opts) {
    var want = LANG_CODES.indexOf(next) >= 0 ? next : 'ko';
    try { localStorage.setItem(LANG_KEY, want); } catch (e) { /* 무시 */ }
    LANG = want;
    UI_DICT = null; UI_RULES = null;
    try {
      var url = new URL(location.href);
      url.searchParams.set('lang', want);
      history.replaceState(null, '', url.toString());
    } catch (e) { /* 무시 */ }
    if (want === 'ko') {
      applyLang();
      if (opts && opts.toast) toast('한국어로 바뀌었어요');
      return;
    }
    document.documentElement.classList.add('i18n-wait');
    Promise.all([loadPack(want), loadQuestions(want)]).then(function (res) {
      if (LANG !== want) return;
      if (!res[0]) {
        /* 언어팩을 못 받으면 한국어로 되돌린다 — 반쪽짜리 화면을 보여 주지 않는다 */
        LANG = 'ko'; UI_DICT = null; UI_RULES = null;
        applyLang();
        toast('이 언어팩을 불러오지 못했어요. 한국어로 열었습니다.');
        return;
      }
      applyLang();
      if (opts && opts.toast) toast(langOf(want).n);
    });
  }


  /* 신고 사유 — reports 테이블(schema.sql)의 reason 코드와 같다 */
  var REPORT_REASONS = [
    { code: 'wrong', label: '틀린 정답', hint: '정답이나 해설이 사실과 다름' },
    { code: 'context', label: '현장마다 다름', hint: '다른 현장·브랜드는 기준이 다름' },
    { code: 'spam', label: '스팸·광고', hint: '홍보·링크·도배' },
    { code: 'abuse', label: '욕설·비방', hint: '비하·혐오 표현' },
    { code: 'etc', label: '기타', hint: '그 밖의 문제' }
  ];
  /* 신고 3회 누적 시 자동 보류(검토 대기) — 현장 차이 제보도 같은 기준으로 센다 */
  var HOLD_REPORTS = 3;

  /* ---------- 유틸 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  /* 시간 측정은 performance.now()(단조 시계)로 한다. 기기 시계를 돌리거나
     스피드핵으로 Date.now()를 건드려도 10초 타이머·경과 시간이 흔들리지 않는다. */
  function mono() {
    try { return (window.performance && performance.now) ? performance.now() : Date.now(); }
    catch (e) { return Date.now(); }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtHMS(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return pad(h) + ':' + pad(m) + ':' + pad(sec);
  }
  function fmtNum(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function dayLabel(ts) {
    var d = new Date(ts);
    if (todayKey() === d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())) return '오늘';
    return (d.getMonth() + 1) + '.' + pad(d.getDate());
  }
  function findRoom(id) {
    for (var i = 0; i < ROOMS.length; i++) if (ROOMS[i].id === id) return ROOMS[i];
    return null;
  }
  function roomOf(id) {
    return findRoom(id) || ROOMS[0] || { id: 'robot', name: '자동화로봇·PLC', emoji: '🤖', desc: '', intro: '', deep: '', tint: '#eef2f7' };
  }
  function catLabel(catId) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === catId) return CATS[i].label;
    return '기타';
  }
  /* 출제자 이름에 붙은 경력(‘로봇 12년차’ → 12년)과 한 줄 홍보의 채널 종류를 배지로 보여 준다.
     명예·홍보 목적만 담고 금전·수익 배분 이야기는 넣지 않는다. */
  function careerOf(name) {
    var m = /(\d+)\s*년차/.exec(String(name || ''));
    return m ? m[1] + '년' : '';
  }
  function channelOf(promo) {
    var s = String(promo || '');
    if (/인스타|instagram|@[a-z0-9._]+/i.test(s)) return { cls: 'ig', label: '인스타' };
    if (/유튜브|youtube|유튜버/i.test(s)) return { cls: 'yt', label: '유튜브' };
    if (/블로그|blog|티스토리|네이버/i.test(s)) return { cls: 'bg', label: '블로그' };
    if (/가게|식당|국수|정비|상회|마트|카페|베이커리|미용|스튜디오/.test(s)) return { cls: 'shop', label: '가게' };
    return null;
  }
  /* 출제자 한 줄 홍보 — '인스타 @...' 처럼 채널 이름이 앞에 붙는다. 채널 이름만 번역한다. */
  function promoText(t) {
    return String(t || '').replace(/^(인스타|유튜브|블로그|가게)/, function (m) { return i18nTpl(m, {}); });
  }
  function authorBadges(name, promo, authorKey) {
    var out = '';
    var car = careerOf(name);
    if (car) out += '<span class="abadge career" title="현장 경력">' + esc(car) + '</span>';
    var ch = channelOf(promo);
    if (ch) out += '<span class="abadge ch-' + ch.cls + '" title="외부 채널">' + esc(ch.label) + '</span>';
    out += vBadge(authorKey);
    return out;
  }
  /* 보이지 않는 문자·연속 공백 제거 (도배·중복 우회 방지) */
  function clean(s) {
    return String(s == null ? '' : s)
      .replace(/[\u200B-\u200D\uFEFF\u0000-\u001F]/g, '')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }
  /* 숫자 필드 정규화: 변조된 저장값(문자열 등)이 innerHTML 속성으로 새어 들어가지 않게 한다 */
  function num(v, def, min, max) {
    var n = typeof v === 'string' ? Number(v) : v;
    if (typeof n !== 'number' || !isFinite(n)) n = def;
    if (min != null && n < min) n = min;
    if (max != null && n > max) n = max;
    return (typeof n === 'number' && isFinite(n)) ? n : def;
  }
  function txt(v, max) { return clean(v).slice(0, max || 200); }
  /* 공개 입력(문제·SOS) 공통 위험 문구 검사 — 링크·전화·메일·반복 문자
     서버 questions_validate()와 같은 기준을 앱에서 먼저 본다. */
  function textRisk(s) {
    var t = String(s == null ? '' : s);
    if (/(https?:\/\/|www\.)/i.test(t)) return 'link';
    if (/([a-z0-9-]+\.)+(com|net|kr|co|io|me|org)\b/i.test(t)) return 'link';
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(t)) return 'mail';
    if (/(\+?82[-.\s]?)?0?1[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}/.test(t) ||
        /\b0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}\b/.test(t)) return 'phone';
    if (/(.)\1{9,}/.test(t)) return 'repeat';
    return '';
  }
  function textRiskMsg(code) {
    return code === 'link' ? '링크는 넣을 수 없어요.'
      : code === 'mail' ? '메일 주소는 넣을 수 없어요.'
        : code === 'phone' ? '전화번호는 넣을 수 없어요. 현장·브랜드 이름으로 적어 주세요.'
          : '같은 문자를 너무 많이 반복했어요. 자연스럽게 적어 주세요.';
  }
  /* 도해 이미지 경로 — 레포 안 assets/ 폴더의 png·webp만 허용한다.
     저장값 변조로 외부 URL이나 javascript:가 <img src>에 들어가지 않게 막는다. */
  function imgOk(src) {
    return /^assets\/[a-z0-9-]+\.(png|webp)$/.test(String(src == null ? '' : src));
  }
  /* 현장 사진 — 브라우저 canvas에서 줄여 JPEG data URL로만 보관한다.
     저장값 변조로 외부 URL이나 javascript:가 <img src>에 들어가지 않게 형식과 길이를 다시 본다. */
  function photoOk(src) {
    var s = String(src == null ? '' : src);
    return s.length > 64 && s.length <= PHOTO_MAX &&
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
  }
  function imgSrcOk(src) { return imgOk(src) || photoOk(src); }
  /* 중복·유사 문제 검사용 정규화 (공백·문장부호 무시) */
  /* 사용자 문자열을 키로 쓰는 조회는 프로토타입 키(__proto__·constructor·toString)와
     부딪히지 않도록 null 프로토타입 객체에 담는다. 일반 객체에 담으면
     author가 '__proto__'인 문제 하나로 Object.prototype이 오염되거나,
     보기 텍스트가 'constructor'일 때 중복으로 잘못 반려된다. */
  function dict() { return Object.create(null); }
  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function normKey(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[\s.,·、。!?~'"()\[\]{}<>\/\\:;\-_+*=]/g, '');
  }
  function shingles(s) {
    var out = dict(), i;
    for (i = 0; i < s.length - 1; i++) out[s.substr(i, 2)] = 1;
    return Object.keys(out);
  }
  /* ---------- 링크 페이로드 (1:1 맞짱) ----------
     URL에 실을 값은 Base64URL로 감싸고, 닉네임·티어·점수·문제 ID를 서명(체크섬)해
     손으로 고친 링크가 '다른 사람의 도전장'으로 둔갑하지 않게 한다. */
  function hash32(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  function hex8(n) { return ('00000000' + (n >>> 0).toString(16)).slice(-8); }
  function b64url(s) {
    var bin = '';
    try {
      var bytes = new TextEncoder().encode(s);
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    } catch (e) {
      bin = unescape(encodeURIComponent(s));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64url(s) {
    var t = String(s == null ? '' : s).replace(/-/g, '+').replace(/_/g, '/');
    while (t.length % 4) t += '=';
    var bin = atob(t), out = '';
    for (var i = 0; i < bin.length; i++) out += '%' + ('00' + bin.charCodeAt(i).toString(16)).slice(-2);
    try { return decodeURIComponent(out); } catch (e) { return ''; }
  }

  /* 문자 2-gram Dice 계수 (0~1) */
  function similarity(a, b) {
    var A = shingles(normKey(a)), B = shingles(normKey(b));
    if (!A.length || !B.length) return 0;
    var set = dict(), hit = 0, i;
    for (i = 0; i < A.length; i++) set[A[i]] = 1;
    for (i = 0; i < B.length; i++) if (has(set, B[i])) hit++;
    return 2 * hit / (A.length + B.length);
  }

  /* ---------- 상태 ---------- */
  var state, ui, cloud = null;

  function addLedger(label, amount, kind, extra) {
    var e = { id: 'led-' + (++seq), ts: Date.now(), label: label, amount: amount, kind: kind, status: 'done' };
    if (extra) for (var k in extra) e[k] = extra[k];
    state.ledger.push(e);
    return e;
  }
  var seq = 0;

  /* 시드 한 건 → 앱 문제 객체. 새 시드를 기존 저장값에 덧붙일 때도 같은 규칙을 쓴다. */
  function problemFromSeed(s, i, now) {
    return {
      id: 'seed-' + i, roomId: s.room, question: s.q, options: s.opts, answer: s.ans,
      explain: s.ex, author: s.author, mine: false, createdAt: now - s.ago * HOUR,
      solves: s.solves, useful: s.useful, defenses: s.defenses || 0, promo: s.promo || '',
      reports: s.reports || 0, status: 'open', mine: !!s.mine, deep: !!s.deep,
      img: imgOk(s.img) ? s.img : '', imgCaption: txt(s.imgCaption, 100),
      photo: photoOk(s.photo) ? s.photo : '',
      /* 이 문제를 가장 먼저 맞힌 사람 — 아무도 못 잡은 상태에서 처음 맞히면 기록된다 */
      firstSolver: ''
    };
  }

  /* 🆘 현장 긴급 SOS — 처음 열어도 빈 게시판이 아니도록 현장 사례 3건을 넣어 둔다.
     글쓴이는 닉네임이고, 채택된 답변이 있는 글은 '해결'로 보인다. */
  function sosSeedState(now) {
    return [
      {
        id: 'sos-seed-1', roomId: 'robot', title: '펜던트에 SERVO-1430 알람이 계속 뜹니다',
        body: '전원을 넣고 축을 움직이면 곧바로 SERVO-1430이 뜨고 서보가 꺼집니다. 브레이크는 정상으로 들리는 것 같고 다른 축은 괜찮습니다. 확인해 볼 순서가 있을까요?',
        author: '현장 3년차', mine: false, createdAt: now - 5 * HOUR,
        answers: [
          { id: 'sa-seed-1', author: '로봇 12년차', body: '알람 코드가 서보 과부하 계열이면 먼저 축을 손으로 돌려 걸리는 곳이 있는지 보세요. 기계적 간섭이 없으면 브레이크 해제 타이밍과 엔코더 케이블 체결을 확인합니다.', ts: now - 4 * HOUR, mine: false, adopted: false },
          { id: 'sa-seed-2', author: 'PLC 14년차', body: '같은 축만 그러면 드라이브 파라미터(부하율·감속)를 확인하고 서보 모듈과 모터 사이 케이블을 한 번 갈아 보세요. 케이블 단선 직전에도 같은 알람이 납니다.', ts: now - 3 * HOUR, mine: false, adopted: true }
        ],
        adoptedId: 'sa-seed-2', status: 'solved'
      },
      {
        id: 'sos-seed-2', roomId: 'electric', title: '분전반 차단기를 올리면 바로 떨어집니다',
        body: '분전반 메인 차단기를 올리면 잠깐 붙었다가 바로 떨어집니다. 부하는 다 내려 둔 상태인데도 그러는데 어디부터 확인해야 할까요?',
        author: '설비 9년차', mine: false, createdAt: now - 26 * HOUR,
        answers: [
          { id: 'sa-seed-3', author: '전기 15년차', body: '부하를 모두 내렸는데도 떨어지면 누전이나 차단기 자체 고장을 먼저 봅니다. 메거로 절연저항을 재고, 차단기 2차 측을 분리한 뒤 올려 보세요.', ts: now - 25 * HOUR, mine: false, adopted: true }
        ],
        adoptedId: 'sa-seed-3', status: 'solved'
      },
      {
        id: 'sos-seed-3', roomId: 'factory', title: '컨베이어가 간헐적으로 멈추고 알람 이력이 없습니다',
        body: '컨베이어가 하루에 두세 번씩 멈추는데 HMI 알람 이력에는 남는 게 없습니다. 안전 회로 쪽인지 프로그램 쪽인지 어떻게 좁혀야 할까요?',
        author: '생산 6년차', mine: false, createdAt: now - 40 * 60000,
        answers: [], adoptedId: '', status: 'open'
      }
    ];
  }

  function seedState() {
    var now = Date.now();
    seq = 0;
    var problems = SEEDS.map(function (s, i) { return problemFromSeed(s, i, now); });
    /* 이미 맞힌 데모 문제에는 그 방 랭킹의 닉네임을 '최초 해결자'로 붙여 둔다.
       아무도 못 푼 문제(solves 0)에는 절대 붙이지 않는다. */
    problems.forEach(function (p, i) {
      if (!p.mine && (p.solves || 0) > 0) p.firstSolver = demoFirstSolver(p.roomId, i);
    });

    var ledger = [];
    function past(days, label, amount, kind, status, extra) {
      var e = { id: 'led-seed-' + (++seq), ts: now - days * 24 * HOUR, label: label, amount: amount, kind: kind, status: status || 'done' };
      if (extra) for (var k in extra) e[k] = extra[k];
      ledger.push(e);
    }
    past(9, '전자책 채택 적립 · 로봇·PLC 방', 4939, 'payout', 'done');
    past(8, '출제 포인트 확정', 5, 'author', 'done', { roomId: 'robot' });
    past(8, '출제 포인트 확정', 5, 'author', 'done', { roomId: 'kitchen' });
    past(7, '방어 보너스 · 도전자 오답', 1, 'defense', 'done', { roomId: 'robot' });
    past(6, '정답 적립', 5, 'solve', 'done', { roomId: 'robot' });
    past(6, '정답 적립', 5, 'solve', 'done', { roomId: 'robot' });
    past(5, '정답 적립', 5, 'solve', 'done', { roomId: 'kitchen' });
    past(5, '정답 적립', 5, 'solve', 'done', { roomId: 'kitchen' });
    past(4, '운영자 승인 회수 · 신고 3회 누적', -5, 'seize', 'done', { roomId: 'robot' });
    /* 신고가 누적된 문제를 푼 기록 — 운영자 승인 시 함께 회수되는 예시 */
    var flaggedSeed = problems.filter(function (x) { return (x.reports || 0) >= 2; })[0];
    if (flaggedSeed) {
      past(6, '정답 적립', 5, 'solve', 'done', { roomId: flaggedSeed.roomId, problemId: flaggedSeed.id });
    }
    past(3, '정답 적립', 5, 'solve', 'done', { roomId: 'robot' });
    past(3, '출제 포인트 확정', 5, 'author', 'done', { roomId: 'robot' });
    past(2, '정답 적립', 5, 'solve', 'done', { roomId: 'electric' });
    past(2, '정답 적립', 5, 'solve', 'done', { roomId: 'electric' });
    past(1, '정답 적립', 5, 'solve', 'done', { roomId: 'kitchen' });
    past(1, '정답 적립', 5, 'solve', 'done', { roomId: 'fun' });

    var mySeed = problems.filter(function (p) { return p.mine; })[0];
    if (mySeed) {
      past(0, '방어 보너스 · 도전자 오답', 2, 'defense', 'done', { roomId: 'robot', problemId: mySeed.id });
    }

    var points = ledger.filter(function (e) { return e.status === 'done'; })
      .reduce(function (s, e) { return s + e.amount; }, 0);

    var rankings = {
      robot: [
        { name: '로봇 12년차', correct: 18, defenses: 4, promo: '' },
        { name: '로봇 7년차', correct: 15, defenses: 6, promo: '인스타 @plc_note' },
        { name: '로봇 9년차', correct: 12, defenses: 2, promo: '' },
        { name: '로봇 5년차', correct: 9, defenses: 1, promo: '' }
      ],
      kitchen: [
        { name: '중식 12년차', correct: 21, defenses: 5, promo: '수완동 ○○국수' },
        { name: '한식 10년차', correct: 17, defenses: 3, promo: '광주 ○○한정식' },
        { name: '양식 8년차', correct: 14, defenses: 2, promo: '○○비스트로 수완점' },
        { name: '외식 15년차', correct: 11, defenses: 4, promo: '' }
      ],
      electric: [
        { name: '전기 15년차', correct: 19, defenses: 6, promo: '' },
        { name: '설비 10년차', correct: 14, defenses: 4, promo: '인스타 @sulbi.tip' },
        { name: '전기 9년차', correct: 10, defenses: 2, promo: '' }
      ],
      fun: [
        { name: '넌센스 담당', correct: 25, defenses: 1, promo: '' },
        { name: '퀴즈 수집가', correct: 19, defenses: 0, promo: '' },
        { name: '상식방 운영자', correct: 13, defenses: 3, promo: '' }
      ]
    };

    var yst = new Date(now - 24 * HOUR);
    var ystKey = yst.getFullYear() + '-' + pad(yst.getMonth() + 1) + '-' + pad(yst.getDate());

    /* 첫 방문(서버 연결)에는 만들어 낸 적립 내역을 깔지 않는다.
       예전에는 5,002P짜리 샘플 원장이 먼저 그려지고 익명 로그인이 끝나는 순간
       서버 잔액(0P)으로 덮여, 새로 온 사람이 '포인트가 0으로 떨어지는' 화면을 봤다.
       서버가 정본인 환경에서는 시드도 0P·빈 원장으로 시작하고, 샘플 원장은
       ?demo=1 이나 서버를 쓰지 않는 로컬 실행에서만 쓴다. */
    var serverFirst = !DEMO && cloudAllowed();
    /* 첫 방문(서버)에는 '내가 낸 문제'도 없다 — 시드의 예시 문제는 남의 문제로 보여 준다 */
    if (serverFirst) problems.forEach(function (p) { if (p.mine) p.mine = false; });

    return {
      v: 2, points: serverFirst ? 0 : points, ledger: serverFirst ? [] : ledger, problems: problems,
      /* 문제 id·방 id를 키로 쓰는 맵은 처음부터 null 프로토타입으로 만든다.
         ('__proto__' 같은 id가 Object.prototype을 건드리지 못하게) */
      solved: dict(), picks: dict(), usefulByMe: dict(), reportsByMe: dict(), tried: dict(), wrong: dict(), miss: dict(),
      created: dict(), paid: dict(), rankings: rankings, myPromo: '',
      attend: serverFirst ? { last: '', days: 0, passes: 0, freezes: 0, lastTs: 0, pend: '' }
        : { last: ystKey, days: 4, passes: 0, freezes: 1, lastTs: now - 24 * HOUR, pend: '' },
      passes24: dict(), shortPass: dict(), shortUses: 0, passSpend: 0,
      /* 500P로 바꾼 열람권 — exchangedP는 '서버 잔액에서 빼야 할 몫'(새로고침 때 500P가
         되살아나지 않게), exchanges는 교환 내역(최대 30건, 표시 전용) */
      exchangedP: 0, exchanges: [],
      usefulDay: { d: todayKey(), n: 0 }, reviewDay: { d: todayKey(), n: 0 }, reportDay: { d: todayKey(), n: 0 }, lastSeenTs: now,
      dailyDay: '', dailyIds: [], dailySwap: '', orders: [],
      roomStats: {}, combo: 0, bestCombo: 0, bestMs: null, answerLog: [], bestSet: { ok: 0, total: DAILY_SET, runs: 0, at: 0, day: '' },
      reveals: {},
      /* 📖 전자책 읽기 진행 — 완독한 장(done)·마지막으로 본 장과 위치(last). 표시 전용이라
         권한·결제와 무관하고, 서버 잔액·포인트에도 손대지 않는다. */
      read: { at: dict(), done: dict(), last: { room: '', y: 0 } },
      /* 🔖 내 수첩(북마크) · 📊 실력 티어 (포인트와 무관한 재미 요소) */
      bookmarks: dict(),
      /* 📝 내 메모 — 문제 id → 한 줄 정리(최대 80자). 표시 전용, 권한과 무관 */
      notes: dict(),
      /* 🔠 질문 카드 글자 크게 보기 — 보기 설정(boolean)만 저장, 권한·포인트와 무관 */
      textBig: false,
      tier: { i: 0, xp: 0, placed: false, tries: 0 },
      /* ⚔️ 1:1 맞짱 전적 · 🆘 현장 SOS */
      duelRec: { w: 0, d: 0, l: 0 },
      /* 🧰 나의 현장 작업실 — 기본은 로봇 셀 + 안전모 한 점 */
      workshop: { gear: { bodyR1: 'arm', control: 'tower', wall: 'helmet' }, duel: 0 },
      sos: sosSeedState(now), sosDay: { d: todayKey(), n: 0 },
      /* 🧠 간격 반복 복습 예약 — 기본값은 비어 있다 */
      srs: dict(),
      notices: (!serverFirst && mySeed) ? [{
        id: 'n-seed', ts: now - 55 * 60000, amount: 2, pid: mySeed.id, read: false,
        text: mySeed.question.slice(0, 22) + '…'
      }] : []
    };
  }

  /* ---------- 저장 데이터 정규화 ----------
     localStorage는 사용자가 고칠 수 있는 값이다. 숫자·문자열 타입을 강제하지 않으면
     createdAt 같은 값이 문자열로 바뀌어 innerHTML 속성(`data-left="..."`)에 주입될 수 있다. */
  function normalize(s) {
    if (!s || typeof s !== 'object') return null;
    if (!Array.isArray(s.problems) || !s.problems.length) return null;
    var now = Date.now();
    var usedIds = dict();

    s.points = Math.round(num(s.points, 0, 0, 1e9));
    s.shortUses = Math.floor(num(s.shortUses, 0, 0, 99));
    s.passSpend = num(s.passSpend, 0, 0, PRICE);
    s.myPromo = txt(s.myPromo, 40);
    s.lastSeenTs = num(s.lastSeenTs, now, 0, now + 864e5);

    s.problems = s.problems.filter(function (p) { return p && typeof p === 'object'; })
      /* 문항 은행이 600개를 넘어도 사용자가 낸 문제가 뒤에서 잘리지 않게 2000개까지 보관한다. */
      .slice(0, 2000).map(function (p, i) {
        var opts = Array.isArray(p.options) ? p.options.slice(0, 4) : [];
        while (opts.length < 4) opts.push('');
        /* id는 앱이 만드는 값(seed-N, p-<시각>)만 허용한다. localStorage에 넣은
           '__proto__' 같은 id가 상태 맵 조회를 오염시키지 못하게 문자 집합을 좁힌다. */
        var pid = String(p.id == null ? '' : p.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
        if (!pid) pid = 'p-fix-' + i;
        if (has(usedIds, pid)) pid = pid + '-' + i;
        usedIds[pid] = 1;
        return {
          id: pid,
          roomId: roomOf(txt(p.roomId, 20)).id,
          question: txt(p.question, 200),
          options: opts.map(function (o) { return txt(o, 120); }),
          answer: Math.floor(num(p.answer, 0, 0, 3)),
          explain: txt(p.explain, 500),
          author: txt(p.author, 24),
          mine: !!p.mine,
          createdAt: num(p.createdAt, now, 0, now + 864e5),
          solves: Math.floor(num(p.solves, 0, 0, 1e7)),
          useful: Math.floor(num(p.useful, 0, 0, 1e7)),
          defenses: Math.floor(num(p.defenses, 0, 0, 1e7)),
          reports: Math.floor(num(p.reports, 0, 0, 99)),
          promo: txt(p.promo, 40),
          /* 서버(questions 테이블)의 문제 uuid — 답안·신고·유익함을 서버에 남길 때 쓴다 */
          dbId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(p.dbId || ''))
            ? String(p.dbId).toLowerCase() : undefined,
          /* 도해 경로는 레포 안 assets/ 상대경로만 허용 (외부 URL·javascript: 차단) */
          img: imgOk(p.img) ? p.img : '',
          imgCaption: txt(p.imgCaption, 100),
          /* 현장 사진 — data:image JPEG/PNG/WebP만, 길이 상한 이하만 */
          photo: photoOk(p.photo) ? p.photo : '',
          deep: !!p.deep,
          status: (p.status === 'revealed' || p.status === 'review' || p.status === 'seized') ? p.status : 'open',
          /* 최초 해결자 닉네임 — 공개 화면에 실명이 들어가지 않게 24자만 남긴다 */
          firstSolver: txt(p.firstSolver, 24),
          revealedAt: p.revealedAt ? num(p.revealedAt, 0, 0, now + 864e5) : undefined,
          reviewedAt: p.reviewedAt ? num(p.reviewedAt, 0, 0, now + 864e5) : undefined
        };
      })
      /* 본문·보기가 비어 있는 항목은 화면에 의미가 없으므로 버린다 (변조된 저장값 대비) */
      .filter(function (p) { return p.question && p.options.some(function (o) { return !!o; }); })
      /* 서버에서 받아 온 문항(db-…)인데 uuid가 없는 항목은 옛 병합이 남긴 잔여물이다.
         uuid가 없으면 운영자 숨김 목록과도 맞출 수 없어 정리 대상에서 빠지므로 버린다. */
      .filter(function (p) { return p.id.indexOf('db-') !== 0 || !!p.dbId; });
    if (!s.problems.length) return null;

    /* 새 시드가 추가된 뒤에도 기존 저장값을 쓰는 사용자가 622문항을 모두 보게 한다.
       이미 있는 seed-N(풀었거나 신고로 숨긴 문제 포함)은 건드리지 않고 빠진 것만 덧붙인다. */
    var haveSeed = dict();
    s.problems.forEach(function (p) { if (p.id.indexOf('seed-') === 0) haveSeed[p.id] = 1; });
    SEEDS.forEach(function (sd, i) {
      if (has(haveSeed, 'seed-' + i)) return;
      s.problems.push(problemFromSeed(sd, i, now));
    });

    /* 2026-12-05 글로벌 개편 — 회계·세무/노무·인사/부동산·경매 자리에 배터리ESS·CAD·설비보전
       문항이 들어갔다. id(seed-N)는 그대로라 저장된 문제가 옛 방 이름을 들고 남아 있으면
       새 방은 0문항으로 보이고 옛 방에 문항이 남는다. 시드와 방·본문이 다른 항목만 맞춰 준다.
       푼 기록·신고·유익함 같은 사용자 값은 그대로 둔다. */
    var seedAt = dict();
    SEEDS.forEach(function (sd, i) { seedAt['seed-' + i] = sd; });
    s.problems.forEach(function (p) {
      var sd = seedAt[p.id];
      if (!sd || p.mine || p.dbId) return;
      if (p.roomId === sd.room && p.question === sd.q) return;
      p.roomId = sd.room;
      p.question = sd.q;
      p.options = sd.opts.slice(0, 4);
      p.answer = sd.ans;
      p.explain = sd.ex;
      p.author = sd.author;
      p.deep = !!sd.deep;
    });

    /* 운영자 숨김 문항(moderation.js) — 이미 저장된 것도 목록·집계에서 뺀다.
       서버 행을 지우기 전까지 화면에 '서버 점검…' 같은 진단 문항이 남지 않게 하는 장치다. */
    s.problems = s.problems.filter(function (p) { return !isModHidden(p); });

    /* 도해가 없던 시절에 저장된 상태를 쓰는 사용자도 그림을 볼 수 있게,
       시드 문제에 한해 비어 있는 img/imgCaption만 채운다(사용자가 고친 값은 그대로 둔다). */
    var seedImg = dict();
    SEEDS.forEach(function (sd, i) {
      if (imgOk(sd.img)) seedImg['seed-' + i] = { img: sd.img, cap: txt(sd.imgCaption, 100) };
    });
    s.problems.forEach(function (p) {
      if (imgOk(p.img) || !has(seedImg, p.id)) return;
      p.img = seedImg[p.id].img;
      if (!p.imgCaption) p.imgCaption = seedImg[p.id].cap;
    });

    /* '최초 해결자'가 없던 시절 저장값에도 이미 맞힌 시드 문제는 데모 랭킹의 닉네임을 채운다.
       아직 아무도 못 푼 문제(solves 0)에는 붙이지 않는다. */
    s.problems.forEach(function (p) {
      if (p.firstSolver || !p.id || p.id.indexOf('seed-') !== 0) return;
      if (!(p.solves > 0)) return;
      var idx = parseInt(p.id.slice(5), 10);
      if (!isFinite(idx) || idx < 0 || idx >= SEEDS.length) return;
      p.firstSolver = demoFirstSolver(SEEDS[idx].room, idx);
    });

    function boolMap(o) {
      var r = dict();
      if (o && typeof o === 'object') for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[txt(k, 40)] = !!o[k];
      return r;
    }
    function numMap(o, min, max) {
      var r = dict();
      if (o && typeof o === 'object') for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[txt(k, 40)] = Math.round(num(o[k], 0, min, max));
      return r;
    }
    s.solved = boolMap(s.solved);
    s.usefulByMe = boolMap(s.usefulByMe);
    s.reportsByMe = boolMap(s.reportsByMe);
    /* 도전 이력(tried)이 없던 저장값은 '푼 문제'를 도전한 것으로 채운다.
       solved를 지우고 다시 풀어 포인트를 다시 받는 되풀이를 막는 두 번째 겹이다. */
    s.tried = boolMap(s.tried);
    for (var trk in s.solved) if (has(s.solved, trk)) s.tried[trk] = true;
    /* 오답 복습 목록 — 지금 존재하는 문제만 남기고 최근 40개까지만 */
    s.wrong = boolMap(s.wrong);
    var present = dict();
    s.problems.forEach(function (p) { present[p.id] = 1; });
    Object.keys(s.wrong).forEach(function (k) { if (!has(present, k)) delete s.wrong[k]; });
    Object.keys(s.wrong).slice(REVIEW_MAX).forEach(function (k) { delete s.wrong[k]; });
    /* 🧠 간격 반복 예약 — 지금 존재하는 문제만 남기고 최대 SRS_MAX개.
       저장값을 고쳐 '곧 복습'으로 바꿔도 예약 시간은 다시 검산된다. */
    var srsIn = (s.srs && typeof s.srs === 'object') ? s.srs : {};
    var srsOut = dict();
    Object.keys(srsIn).slice(0, SRS_MAX * 2).forEach(function (k) {
      if (!has(present, k)) return;
      var e = srsIn[k];
      if (!e || typeof e !== 'object') return;
      var stage = Math.floor(num(e.s, 1, 1, 2));
      var at = Math.floor(num(e.at, 0, 0, now + 366 * SRS_DAY));
      srsOut[txt(k, 40)] = { s: stage, at: at };
    });
    s.srs = srsOut;
    /* 문제별 오답 횟수 — 존재하는 문제만, 1~MISS_MAX 정수만. 복습 목록에 없는 문제는 버린다
       (완전 정복한 문제의 옛 횟수가 오답 노트에 남아 혼동을 주지 않게). */
    var missIn = (s.miss && typeof s.miss === 'object') ? s.miss : {};
    var missOut = dict();
    Object.keys(missIn).slice(0, SRS_MAX).forEach(function (k) {
      if (!has(present, k) || !has(s.wrong, k)) return;
      var mn = Math.floor(num(missIn[k], 0, 0, MISS_MAX));
      if (mn > 0) missOut[txt(k, 40)] = mn;
    });
    s.miss = missOut;
    /* 📝 내 메모 — 지금 존재하는 문제 id만, 한 줄·80자까지만 남긴다.
       dict()에 담고 has()로만 꺼내 '__proto__'·constructor 같은 키가 프로토타입을 건드리지 못하게 하고,
       제어문자·연속 공백은 clean()으로 지운다(저장값 변조 대비). */
    var notesIn = (s.notes && typeof s.notes === 'object' && !Array.isArray(s.notes)) ? s.notes : {};
    var notesOut = dict();
    Object.keys(notesIn).slice(0, SRS_MAX * 2).forEach(function (k) {
      if (!has(present, k)) return;
      if (typeof notesIn[k] !== 'string') return;   /* 문자열만 — 객체·숫자가 '[object Object]'로 굳지 않게 */
      var nv = clean(notesIn[k]).replace(/\s+/g, ' ').slice(0, MEMO_MAX);
      if (nv) notesOut[txt(k, 40)] = nv;
    });
    s.notes = notesOut;
    /* 오늘의 세트도 지금 있는 문제만 — 변조된 '__proto__'·없는 id가 저장값에 남지 않게 */
    s.dailyIds = s.dailyIds.filter(function (id) { return has(present, id); });
    /* 신고 사유 기록 — 운영자 검토 화면과 reports 테이블로 넘길 값 */
    s.reportLog = (Array.isArray(s.reportLog) ? s.reportLog : []).filter(function (r) { return r && typeof r === 'object'; })
      .slice(-60).map(function (r) {
        return {
          pid: txt(r.pid, 40),
          code: txt(r.code, 12),
          label: txt(r.label, 20),
          note: txt(r.note, 60),
          ts: num(r.ts, now, 0, now + 864e5),
          roomId: r.roomId ? roomOf(txt(r.roomId, 20)).id : undefined
        };
      });
    s.paid = boolMap(s.paid);
    /* 🧾 구매 영수증 — 저장값을 고칠 수 있으므로 종류·금액·시각·주문번호를 다시 자른다.
       이 값은 표시 전용이라 소장 권한(state.paid)·포인트에는 영향이 없고,
       이상한 값이 들어오면 조용히 버린다(프로토타입 오염도 has()로 막는다). */
    s.orders = (Array.isArray(s.orders) ? s.orders : [])
      .filter(function (o) { return o && typeof o === 'object' && has(ORDER_KINDS, o.kind); })
      .slice(-ORDERS_MAX)
      .map(function (o) {
        return {
          id: /^OR-\d{6}-[0-9A-Z]{4}$/.test(String(o.id || '')) ? String(o.id) : 'OR-000000-0000',
          kind: o.kind,
          amt: Math.round(num(o.amt, 0, 0, PRICE)),
          at: num(o.at, 0, 0, now + 864e5)
        };
      });
    /* 🎁 500P 교환 — 저장값을 고칠 수 있으므로 금액·시각·번호를 다시 자른다.
       exchangedP는 서버 잔액에서 빼는 값이라 상한을 두고, 교환 내역은 표시 전용이다. */
    s.exchangedP = Math.floor(num(s.exchangedP, 0, 0, 1e9));
    s.exchanges = (Array.isArray(s.exchanges) ? s.exchanges : [])
      .filter(function (e) { return e && typeof e === 'object'; })
      .slice(-EXCH_MAX)
      .map(function (e) {
        return {
          id: /^EX-\d{6}-[0-9A-Z]{4}$/.test(String(e.id || '')) ? String(e.id) : 'EX-000000-0000',
          p: Math.round(num(e.p, 0, 0, PRICE)),
          at: num(e.at, 0, 0, now + 864e5)
        };
      });
    s.picks = numMap(s.picks, -1, 3);
    /* 서버 쓰기 상태 — 오늘 이미 남긴 유입원 기록과, 서버에 올린 내 문제 */
    s.visitDay = txt(s.visitDay, 80);
    /* 📖 읽기 진행 — 저장값을 고칠 수 있으므로 방은 실재하는 분야만, 시각은 범위를 자른다. */
    var rdIn = (s.read && typeof s.read === 'object') ? s.read : {};
    s.read = { at: dict(), done: dict(), last: { room: '', y: 0 } };
    ['at', 'done'].forEach(function (k) {
      var src = (rdIn[k] && typeof rdIn[k] === 'object') ? rdIn[k] : {};
      Object.keys(src).slice(0, 40).forEach(function (rid) {
        var rdRoom = findRoom(rid);
        if (!rdRoom || rdRoom.free) return;
        var ts = num(src[rid], 0, 0, now + 864e5);
        if (ts > 0) s.read[k][rid] = ts;
      });
    });
    var lastIn = (rdIn.last && typeof rdIn.last === 'object') ? rdIn.last : {};
    var lastRoom = txt(lastIn.room, 20);
    s.read.last = {
      room: has(s.read.at, lastRoom) ? lastRoom : '',
      y: Math.floor(num(lastIn.y, 0, 0, 5e4))
    };
    s.cloudPushed = numMap(s.cloudPushed, 0, now + 864e5);
    s.cloudUser = /^[0-9a-f-]{36}$/i.test(String(s.cloudUser || '')) ? String(s.cloudUser).toLowerCase() : '';
    /* 서버 포인트 화면 상태 — 온라인일 때만 채워진다 */
    s.pointsAt = Math.floor(num(s.pointsAt, 0, 0, now + 864e5));
    s.cloudPending = Math.floor(num(s.cloudPending, 0, 0, 1e9));
    s.dailyClaimedServer = !!s.dailyClaimedServer;
    s.cloudLedger = (Array.isArray(s.cloudLedger) ? s.cloudLedger : []).slice(0, 30).filter(function (e) { return e && typeof e === 'object'; })
      .map(function (e) {
        return {
          kind: txt(e.kind, 12), label: txt(e.label, 80),
          amount: Math.round(num(e.amount, 0, -1e7, 1e7)),
          status: (e.status === 'pending' || e.status === 'rejected') ? e.status : 'done',
          ts: num(e.ts, now, 0, now + 864e5)
        };
      });

    /* 분야별 실력(정답률)·연속 정답·개인 최고 기록 — 저장값 변조에 대비해 범위를 강제한다.
       roomStats는 '실제로 존재하는 방'만 남기고 정답 수가 시도 수를 넘지 않게 자른다. */
    var rsIn = (s.roomStats && typeof s.roomStats === 'object') ? s.roomStats : {};
    var rsOut = dict();
    Object.keys(rsIn).slice(0, 40).forEach(function (rid) {
      var row = rsIn[rid];
      if (!row || typeof row !== 'object') return;
      var a = Math.floor(num(row.a, 0, 0, 1e6));
      if (!a) return;
      var c = Math.floor(num(row.c, 0, 0, 1e6));
      rsOut[roomOf(txt(rid, 20)).id] = { a: a, c: Math.min(c, a) };
    });
    s.roomStats = rsOut;
    s.combo = Math.floor(num(s.combo, 0, 0, 999));
    s.bestCombo = Math.floor(num(s.bestCombo, 0, 0, 999));
    s.bestMs = s.bestMs == null ? null : Math.round(num(s.bestMs, 0, 1, BLIND_MS));
    /* 🏅 오늘의 5문제 개인 최고 — 내 기록은 열람권·구독과 무관하게 항상 보여 준다.
       저장값을 고쳐도 이 숫자만 바뀌고 포인트·적립·해금에는 영향이 없도록 범위를 다시 자른다. */
    var bsIn = (s.bestSet && typeof s.bestSet === 'object') ? s.bestSet : {};
    var bsTotal = Math.floor(num(bsIn.total, DAILY_SET, 1, 20));
    s.bestSet = {
      ok: Math.floor(num(bsIn.ok, 0, 0, bsTotal)),
      total: bsTotal,
      runs: Math.floor(num(bsIn.runs, 0, 0, 1e6)),
      at: num(bsIn.at, 0, 0, now + 864e5),
      day: /^\d{4}-\d{2}-\d{2}$/.test(String(bsIn.day || '')) ? String(bsIn.day) : ''
    };
    s.answerLog = (Array.isArray(s.answerLog) ? s.answerLog : []).slice(-20)
      .map(function (t) { return Math.round(num(t, 0, 0, 6e5)); });
    s.created = numMap(s.created, 0, 99);
    /* 열람권 만료 시각 — 실제로 발급하는 값은 24시간권(now+24h)·긴급 1회권(now+1h)뿐이다.
       저장값·백업 파일을 고쳐 7일짜리로 늘리지 못하게 실제 상한으로 자른다. */
    s.passes24 = numMap(s.passes24, 0, now + 24 * HOUR);
    s.shortPass = numMap(s.shortPass, 0, now + HOUR);
    s.reveals = numMap(s.reveals, 0, now + 864e5);

    /* 🔖 내 수첩 — 지금 존재하는 문제만 남긴다(지워진 문제의 id가 수첩에 남지 않게) */
    s.bookmarks = boolMap(s.bookmarks);
    /* 🔠 글자 크게 보기 — true/false만 허용한다(문자열·숫자·객체·__proto__가 들어와도 꺼짐으로 되돌린다) */
    s.textBig = s.textBig === true;
    var liveIds = dict();
    s.problems.forEach(function (p) { liveIds[p.id] = 1; });
    Object.keys(s.bookmarks).forEach(function (k) { if (!has(liveIds, k)) delete s.bookmarks[k]; });

    /* 📊 실력 티어 — 저장값을 고쳐도 범위를 벗어나지 않게 다시 검산한다 */
    var tierIn = (s.tier && typeof s.tier === 'object') ? s.tier : {};
    var tierPlaced = tierIn.placed === true;
    s.tier = {
      /* 배치를 마치지 않았으면 티어는 견습생에서 시작한다(저장값 조작으로 상위 티어를 주장하지 못하게) */
      i: tierPlaced ? Math.floor(num(tierIn.i, 0, 0, TIERS.length - 1)) : 0,
      xp: Math.floor(num(tierIn.xp, 0, 0, TIER_XP_MAX)),
      placed: tierPlaced,
      tries: Math.floor(num(tierIn.tries, 0, 0, 9999))
    };

    /* ⚔️ 맞짱 전적 — 0~9999 범위, 없는 값은 0 */
    var drIn = (s.duelRec && typeof s.duelRec === 'object') ? s.duelRec : {};
    s.duelRec = {
      w: Math.floor(num(drIn.w, 0, 0, 9999)),
      d: Math.floor(num(drIn.d, 0, 0, 9999)),
      l: Math.floor(num(drIn.l, 0, 0, 9999))
    };

    /* 🏭 나의 스마트 팩토리 — 자리별 설비만 저장한다.
       해금 여부는 풀이 기록에서 매번 다시 세므로, 없는 id·슬롯이 다른 설비·중복 설비는
       조용히 버리고 기본값으로 되돌린다. */
    /* 이 기능이 없던 저장값에는 기본 라인(안전모 한 점)을 준다. 사용자가 직접 비운
       상태(gear가 빈 객체)는 그대로 둔다. */
    var wsIn = (s.workshop && typeof s.workshop === 'object') ? s.workshop : { gear: { wall: 'helmet' } };
    var wsGearIn = (wsIn.gear && typeof wsIn.gear === 'object') ? wsIn.gear : null;
    /* 옛 2D 작업실 저장값(자리 이름 wallL·floorL…)은 새 공정 자리로 옮겨 준다 */
    if (wsGearIn) {
      var WS_OLD = { shelf: 'wall', wallL: 'control', wallR: 'wall', desk: 'bench', floorL: 'bodyR1', floorR: 'bodyR1' };
      var moved = {};
      for (var ok2 in wsGearIn) {
        var nk = WS_OLD[ok2];
        var wid0 = txt(wsGearIn[ok2], 24);
        if (!wid0) continue;
        if (nk && wsItem(wid0) && wsItem(wid0).slot === nk && !moved[nk]) { moved[nk] = wid0; continue; }
        moved[ok2] = wid0;
      }
      wsGearIn = moved;
    }
    var wsGearOut = {}, wsUsed = dict();
    WS_SLOTS.forEach(function (sl) {
      var wid = txt(wsGearIn ? wsGearIn[sl.id] : '', 24);
      if (!wid || has(wsUsed, wid)) return;
      var wit = wsItem(wid);
      if (!wit || wit.slot !== sl.id) return;
      wsUsed[wid] = 1;
      wsGearOut[sl.id] = wit.id;
    });
    s.workshop = {
      gear: wsGearOut, duel: wsIn.duel ? 1 : 0, line: wsLineOk(wsIn.line),
      chapter: wsChapOk(wsIn.chapter), look: wsLookOk(wsIn.look),
      built: Math.floor(num(wsIn.built, 1, 1, 5)),
      fixes: Math.floor(num(wsIn.fixes, 0, 0, 9999))
    };

    /* 🆘 현장 SOS — 글이 고칠 수 있는 저장값이므로 필드를 전부 다시 다듬는다.
       - 방은 지금 있는 방만, 사진은 data URL 형식·길이를 통과한 것만
       - 답변은 id가 겹치지 않게 하고, 채택은 실제 답변 하나만 가리키게 한다 */
    var sosIn = Array.isArray(s.sos) ? s.sos : sosSeedState(now);
    var sosOut = [];
    var sosIds = dict();
    (sosIn || []).slice(0, SOS_MAX).forEach(function (x, i) {
      if (!x || typeof x !== 'object') return;
      var sid = String(x.id == null ? '' : x.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || ('sos-fix-' + i);
      if (has(sosIds, sid)) sid = sid + '-' + i;
      sosIds[sid] = 1;
      var ansIn = Array.isArray(x.answers) ? x.answers : [];
      var ansIds = dict();
      var answers = ansIn.slice(0, SOS_ANSWERS_MAX).filter(function (a) { return a && typeof a === 'object'; })
        .map(function (a, j) {
          var aid = String(a.id == null ? '' : a.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || ('sa-fix-' + i + '-' + j);
          if (has(ansIds, aid)) aid = aid + '-' + j;
          ansIds[aid] = 1;
          return {
            id: aid, author: txt(a.author, 24) || '익명', body: txt(a.body, 500),
            ts: num(a.ts, now, 0, now + 864e5), mine: !!a.mine, adopted: !!a.adopted
          };
        })
        .filter(function (a) { return !!a.body; });
      var adoptedId = txt(x.adoptedId, 40);
      var adopted = null;
      answers.forEach(function (a) { if (a.id === adoptedId) adopted = a; });
      if (!adopted) adoptedId = '';
      answers.forEach(function (a) { a.adopted = !!adoptedId && a.id === adoptedId; });
      sosOut.push({
        id: sid, roomId: roomOf(txt(x.roomId, 20)).id, title: txt(x.title, 60), body: txt(x.body, 500),
        photo: photoOk(x.photo) ? x.photo : '', author: txt(x.author, 24) || '익명', mine: !!x.mine,
        createdAt: num(x.createdAt, now, 0, now + 864e5), answers: answers,
        adoptedId: adoptedId, status: adoptedId ? 'solved' : 'open'
      });
    });
    s.sos = sosOut.filter(function (x) { return !!x.title && !!x.body; });
    s.sosDay = s.sosDay && typeof s.sosDay === 'object' ? s.sosDay : {};
    s.sosDay.d = txt(s.sosDay.d, 10);
    s.sosDay.n = Math.floor(num(s.sosDay.n, 0, 0, SOS_DAILY));

    s.attend = s.attend && typeof s.attend === 'object' ? s.attend : {};
    s.attend.last = /^\d{4}-\d{2}-\d{2}$/.test(String(s.attend.last || '')) ? s.attend.last : '';
    s.attend.days = Math.floor(num(s.attend.days, 0, 0, 3650));
    s.attend.passes = Math.floor(num(s.attend.passes, 0, 0, 99));
    s.attend.freezes = Math.floor(num(s.attend.freezes, 0, 0, FREEZE_MAX));
    s.attend.lastTs = num(s.attend.lastTs, 0, 0, now + 864e5);
    /* 34일 차 — 자정 전후 첫 방문의 '대기 출석' 날짜(YYYY-MM-DD). 형식이 아니면 버린다 */
    s.attend.pend = /^\d{4}-\d{2}-\d{2}$/.test(String(s.attend.pend || '')) ? s.attend.pend : '';

    s.usefulDay = s.usefulDay && typeof s.usefulDay === 'object' ? s.usefulDay : {};
    s.usefulDay.d = txt(s.usefulDay.d, 10);
    s.usefulDay.n = Math.floor(num(s.usefulDay.n, 0, 0, USEFUL_DAILY));

    s.reviewDay = s.reviewDay && typeof s.reviewDay === 'object' ? s.reviewDay : {};
    s.reviewDay.d = txt(s.reviewDay.d, 10);
    s.reviewDay.n = Math.floor(num(s.reviewDay.n, 0, 0, REVIEW_DAILY));

    /* 신고 하루 상한 카운터 — 저장값 변조로 상한을 넘지 못하게 다시 센다 */
    s.reportDay = s.reportDay && typeof s.reportDay === 'object' ? s.reportDay : {};
    s.reportDay.d = txt(s.reportDay.d, 10);
    s.reportDay.n = Math.floor(num(s.reportDay.n, 0, 0, REPORT_DAILY));

    /* 오늘의 세트 — 날짜(todayKey)와 문제 id만 보관하고, id는 앱이 쓰는 문자 집합만 허용 */
    s.dailyDay = /^\d{4}-\d{2}-\d{2}$/.test(String(s.dailyDay || '')) ? s.dailyDay : '';
    s.dailyIds = (Array.isArray(s.dailyIds) ? s.dailyIds : [])
      .filter(function (id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id); })
      .slice(0, DAILY_SET);
    /* 세트 바꾸기 기록 — 날짜 하나뿐이다. 저장값을 고쳐 다른 날짜를 넣어도
       todayKey()와 같아야만 '오늘 바꿨다'로 인정된다(하루 1회 상한 유지). */
    s.dailySwap = /^\d{4}-\d{2}-\d{2}$/.test(String(s.dailySwap || '')) ? String(s.dailySwap) : '';

    s.ledger = (Array.isArray(s.ledger) ? s.ledger : []).filter(function (e) { return e && typeof e === 'object'; })
      .slice(-500).map(function (e, i) {
        return {
          id: txt(e.id, 40) || ('led-fix-' + i),
          ts: num(e.ts, now, 0, now + 864e5),
          label: txt(e.label, 80),
          amount: Math.round(num(e.amount, 0, -1e7, 1e7)),
          kind: txt(e.kind, 12),
          status: (e.status === 'pending' || e.status === 'rejected') ? e.status : 'done',
          problemId: e.problemId ? txt(e.problemId, 40) : undefined,
          roomId: e.roomId ? roomOf(txt(e.roomId, 20)).id : undefined,
          ms: e.ms != null ? Math.round(num(e.ms, 0, 0, BLIND_MS)) : undefined
        };
      });

    s.notices = (Array.isArray(s.notices) ? s.notices : []).filter(function (n) { return n && typeof n === 'object'; })
      .slice(0, 8).map(function (n) {
        return {
          id: txt(n.id, 40), ts: num(n.ts, now, 0, now + 864e5),
          amount: Math.floor(num(n.amount, 0, 0, 99)), pid: txt(n.pid, 40),
          text: txt(n.text, 60), read: !!n.read
        };
      });

    /* 📈 이번 주 리포트 기록 — 최근 3주 밖의 날짜·이상한 id는 버리고, 하루 한 문제 중복도 다시 센다 */
    var wkIn = Array.isArray(s.weekLog) ? s.weekLog : [];
    var wkOut = [], wkSeen = dict(), wkCut = dayKeyBack(21);
    wkIn.slice(-WEEK_LOG_MAX * 2).forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      var ed = String(e.d || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ed) || ed < wkCut) return;   /* YYYY-MM-DD는 문자열 비교로도 날짜 순서가 맞다 */
      var ep = txt(e.p, 40);
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(ep)) return;
      if (has(wkSeen, ed + '|' + ep)) return;
      wkSeen[ed + '|' + ep] = 1;
      wkOut.push({ d: ed, r: roomOf(txt(e.r, 20)).id, p: ep, c: e.c ? 1 : 0 });
    });
    s.weekLog = wkOut.slice(-WEEK_LOG_MAX);

    /* SOS 답변 하루 상한 카운터 */
    s.sosAnsDay = s.sosAnsDay && typeof s.sosAnsDay === 'object' ? s.sosAnsDay : {};
    s.sosAnsDay.d = txt(s.sosAnsDay.d, 10);
    s.sosAnsDay.n = Math.floor(num(s.sosAnsDay.n, 0, 0, SOS_ANSWERS_DAILY));

    /* 랭킹 저장값 — 키를 그대로 객체에 넣으면 '__proto__' 같은 이름이 프로토타입을 건드린다.
       프로토타입 없는 사전(dict)에 담고 위험한 이름은 버린다. */
    var rankIn = (s.rankings && typeof s.rankings === 'object') ? s.rankings : {};
    s.rankings = dict();
    Object.keys(rankIn).slice(0, 40).forEach(function (rid) {
      if (/^(__proto__|constructor|prototype)$/.test(rid)) return;
      var rows = Array.isArray(rankIn[rid]) ? rankIn[rid] : [];
      s.rankings[roomOf(txt(rid, 20)).id] = rows.filter(function (r) { return r && typeof r === 'object'; }).slice(0, 20).map(function (r) {
        return { name: txt(r.name, 24), promo: txt(r.promo, 40), correct: Math.floor(num(r.correct, 0, 0, 1e6)), defenses: Math.floor(num(r.defenses, 0, 0, 1e6)) };
      });
    });
    return s;
  }

  /* ---------- 저장소 ----------
     화면·로직은 data-adapter.js의 인터페이스만 쓴다. 서버(DB)로 옮길 때는
     mode: 'api', apiBase: '…'로 바꿔 끼우면 이 파일은 그대로 둔다. */
  var store = window.FQBData ? window.FQBData.createAdapter({
    key: LS_KEY, normalize: normalize, seed: seedState,
    mode: (window.FQB_CONFIG && window.FQB_CONFIG.mode) || 'local',
    apiBase: (window.FQB_CONFIG && window.FQB_CONFIG.apiBase) || ''
  }) : null;

  function load() {
    if (store) return store.load().state;
    return seedState();
  }

  function save() {
    if (!store) return false;
    var ok = store.save(state);
    /* 현장 사진이 쌓이면 localStorage 한도를 넘을 수 있다 — 조용히 실패하지 않게 한 번 알린다 */
    if (ok === false && !saveWarned) {
      saveWarned = true;
      toast('기기 저장 공간이 부족해 방금 내용을 저장하지 못했어요. 사진이 붙은 문제를 줄인 뒤 다시 시도해 주세요.');
    }
    return ok;
  }
  var saveWarned = false;

  function clearStore() {
    if (store) { store.reset(); return; }
    try { localStorage.removeItem(LS_KEY); } catch (e) { /* 무시 */ }
  }

  /* ---------- 🔓 제작자 전체 열람 모드 ----------
     앱 소유자(제작자 크로옹)가 자기 콘텐츠를 한 번에 눈으로 확인하기 위한 기기 로컬 스위치다.
     서버·DB·다른 사람 화면은 건드리지 않는다 — 실제 권한 값(state.paid·shortPass 등)을
     쓰는 대신 잠금 판정마다 ownerOn()을 먼저 보게 해서, 끄면 원래 잠금이 그대로 돌아온다.
     켜기: ?owner=<코드> · 끄기: ?owner=off 또는 화면의 [끄기] */
  var OWNER = ownerLoad();
  var ownerJustOn = false;
  function ownerLoad() {
    try { return localStorage.getItem(OWNER_KEY) === '1'; } catch (e) { return false; }
  }
  function ownerOn() { return OWNER; }
  function ownerSet(on) {
    OWNER = !!on;
    try {
      if (OWNER) localStorage.setItem(OWNER_KEY, '1');
      else localStorage.removeItem(OWNER_KEY);
    } catch (e) { /* 저장이 막힌 브라우저 — 이번 방문에만 적용된다 */ }
  }
  /* 주소의 ?owner= 처리 — 켜고 나면 주소창에서 파라미터를 지워 공유·화면 캡처에 남지 않게 한다 */
  function ownerFromUrl() {
    var sp = null;
    try { sp = new URLSearchParams(location.search); } catch (e) { return; }
    if (!sp.has('owner')) return;
    var v = String(sp.get('owner') || '');
    if (v === OWNER_CODE) { ownerSet(true); ownerJustOn = true; }
    else if (/^(off|0|false|no)$/i.test(v)) ownerSet(false);
    else return;   /* 다른 값은 무시 — 오타·짐작으로 켜지지 않게 */
    try {
      sp.delete('owner');
      var q = sp.toString();
      history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
    } catch (e) { /* file:// 등 — 주소는 그대로 둔다 */ }
  }

  ui = { tab: 'rooms', roomId: null, quiz: null, reader: null, sheet: null, addRoom: 'robot', correct: -1, rankKind: 'correct', rankOpen: false, reportPid: null, reportReason: '', reportNote: '', tut: null, admin: false, zoom: null, roomCat: 'all', roomQuery: '', bookCat: 'all', bookQuery: '', readerJump: null, readerDeep: false, readerResume: false, daily: null, dailyResult: null, retry: null, addPhoto: '', sosPhoto: '', sosRoom: 'robot', sosWrite: false, sosOpen: null, duel: null, duelIntro: null, duelResult: null, wsSheet: null, nbTab: 'save', nbQuery: '', nbDay: null, wkDay: null, backup: null };
  state = load();
  ensureDaily();

  function findProblem(id) {
    for (var i = 0; i < state.problems.length; i++) if (state.problems[i].id === id) return state.problems[i];
    return null;
  }
  /* 운영자 숨김 문항 — 서버 문항이면 dbId, 로컬 문항이면 id로 판정한다.
     화면 목록·전자책·개수 집계('N문항')에서 모두 빠진다. */
  function isModHidden(p) {
    if (!p) return false;
    if (modHiddenId(p.dbId) || (p.id && p.id.indexOf('db-') === 0 && modHiddenId(p.id.slice(3)))) return true;
    /* 테스트가 남긴 진단 문항은 uuid 목록에 없어도 본문 모양으로 걸러 낸다.
       '서버 점검 1205-103752-…' 처럼 날짜·시각이 박힌 문장만 대상이라 일반 사용자 글이 걸릴 일은 없다.
       (uuid 목록은 지우기 전 임시 차단용 — 새 테스트 문항이 생길 때마다 숫자가 틀어지는 것을 막는다) */
    if (p.dbId && modHiddenBody(p.question)) return true;
    return false;
  }
  /* 33일 차 — 서버 문항을 state.problems에 합칠 때도 같은 모양 필터를 건다.
     전에는 목록·전자책에서만 걸러서, 합친 직후의 지식 지도 숫자가 서버 테스트 문항까지
     세어 1,249로 부풀었다(저장소 1,216과 불일치). 모양이 같은 서버 문항은 아예 붙이지 않는다. */
  function modHiddenBody(q) {
    return /^(서버 점검|라이브 점검|프로브 질문)\s*\d{4}-\d{4,6}/.test(String(q || ''));
  }
  function isUnsolved(p) { return p.status === 'open' && p.solves === 0; }
  /* 신고 3회로 자동 비공개(검토 대기)된 문제와 회수된 문제는 목록·전자책에서 빠진다 */
  function isReview(p) { return !!p && p.status === 'review'; }
  function isHidden(p) {
    return !!p && (p.status === 'seized' || p.status === 'review');
  }
  /* 도전 전 가림 대상: 아직 아무도 못 푼 남의 문제.
     내가 한 번 열어봤어도 목록에서는 계속 가린다 — 누군가 맞히거나 48시간이 지나
     공개(revealed)되기 전에는 문제 본문·보기를 목록에 노출하지 않는다. */
  function mustBlind(p) {
    /* 🔓 제작자 전체 열람 — 가려지는 미해결 문제도 본문까지 확인한다(읽기 전용) */
    if (OWNER) return false;
    return !!p && !p.mine && p.status === 'open' && (p.solves || 0) === 0;
  }
  /* 가려진 문제 미리보기 (본문은 DOM에 넣지 않는다) */
  function blindPreview(big) {
    return '<span class="blind-q' + (big ? ' big' : '') + '" role="img" aria-label="도전 전 가려진 문제">' +
      '<i style="width:94%"></i><i style="width:' + (big ? '71' : '58') + '%"></i></span>';
  }
  function isVerified(p) {
    return !isHidden(p) && !isModHidden(p) && p.useful >= 2 && (p.solves > 0 || p.status === 'revealed');
  }
  /* 무료 방(상식·넌센스)은 전자책 편찬 대상이 아니다 */
  function isBookProblem(p) {
    return isVerified(p) && !roomOf(p.roomId).free;
  }

  /* ---------- 🔖 내 수첩 (문제 북마크) ----------
     내가 찜한 문제만 모아 보는 개인 수첩. 저장은 이 기기의 localStorage(state)에만 한다.
     미해결 문제는 목록과 같은 규칙으로 본문을 가리고(도전 전 비노출), 누르면 10초 게이트를 거친다. */
  function isBookmark(p) {
    return !!p && !!state.bookmarks && has(state.bookmarks, p.id) && !!state.bookmarks[p.id];
  }
  /* 수첩에 보여도 되는가 — 신고로 가려진 문제는 빼고, 미해결은 '가린 채로' 보여 준다 */
  function notebookList() {
    return state.problems.filter(function (p) {
      return isBookmark(p) && !isHidden(p);
    });
  }
  function starBtn(p, cls) {
    var on = isBookmark(p);
    return '<button class="star-btn' + (on ? ' on' : '') + (cls ? ' ' + cls : '') + '" data-act="bookmark" data-pid="' + esc(p.id) +
      '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + (on ? '내 수첩에서 빼기' : '내 수첩에 담기') + '">' +
      '<span class="star-i" aria-hidden="true">' + (on ? '★' : '☆') + '</span>' +
      '<span class="star-t">' + (on ? '수첩에 담김' : '내 수첩') + '</span></button>';
  }
  function toggleBookmark(pid) {
    var p = findProblem(pid);
    if (!p) return;
    if (isHidden(p)) { toast('지금은 공개되지 않은 문제예요.'); return; }
    state.bookmarks = state.bookmarks || dict();
    var adding = !isBookmark(p);
    if (adding) state.bookmarks[p.id] = true;
    else delete state.bookmarks[p.id];
    save();
    /* 읽기 화면은 다시 그리면 읽던 자리를 잃으므로 별 버튼만 바꾸고,
       그 밖의 화면(문제·카드·수첩·홈)은 수첩 개수까지 함께 새로 그린다. */
    if (ui.reader && !ui.quiz && !ui.flash && !ui.tierQuiz) paintStarButtons(p);
    else render();
    if (adding) {
      toast('내 수첩에 담았어요. 홈의 🔖 내 수첩에서 모아 볼 수 있어요.');
    } else {
      /* 40일 차 — 실수로 수첩에서 뺀 문제는 5초 안에 [되돌리기]로 다시 담는다 */
      toastUndo(i18nTpl('내 수첩에서 뺐어요.'), function () {
        var q = findProblem(pid);
        if (!q || isHidden(q)) return;
        state.bookmarks = state.bookmarks || dict();
        state.bookmarks[q.id] = true;
        save();
        if (ui.reader && !ui.quiz && !ui.flash && !ui.tierQuiz) paintStarButtons(q);
        else render();
        toast(i18nTpl('내 수첩에 다시 담았어요.'));
      });
    }
  }
  /* ---------- 🔠 글자 크기 (기본 / 크게) ----------
     AMBOSS Qbank 최신 리뷰 1순위 불만('질문 글자가 너무 작다 · 크기 조절이 없다')과
     34일 차 UWorld '카드 글자 확대' 요청을 반영했다. 질문 카드(퀴즈·출퇴근 카드)의
     문제·보기·해설 글자만 키우고 레이아웃·색은 그대로 둔다. 설정은 이 기기에만 저장하며
     포인트·열람권·잠금 여부에는 어떤 영향도 주지 않는다. */
  function textSizeBtn() {
    var on = state.textBig === true;
    return '<button class="txbtn' + (on ? ' on' : '') + '" data-act="text-size" aria-label="글자 크기" aria-pressed="' + (on ? 'true' : 'false') + '">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M2.5 19 7.7 5l5.2 14"/><path d="M4.4 14.2h6.6"/><path d="M15 19l3.2-8.5L21.4 19"/><path d="M16.1 16.3h4.2"/></svg></button>';
  }
  function toggleTextBig() {
    state.textBig = !(state.textBig === true);
    save();
    var cards = document.querySelectorAll('.quiz');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('bigtext', !!state.textBig);
    var btns = document.querySelectorAll('[data-act="text-size"]');
    for (var j = 0; j < btns.length; j++) {
      btns[j].classList.toggle('on', !!state.textBig);
      btns[j].setAttribute('aria-pressed', state.textBig ? 'true' : 'false');
    }
    toast(state.textBig ? '글자를 크게 표시해요' : '기본 글자 크기로 돌려놨어요');
  }
  function paintStarButtons(p) {
    var on = isBookmark(p);
    var nodes = document.querySelectorAll('[data-act="bookmark"][data-pid="' + p.id + '"]');
    for (var i = 0; i < nodes.length; i++) {
      var b = nodes[i];
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('aria-label', on ? '내 수첩에서 빼기' : '내 수첩에 담기');
      var si = b.querySelector('.star-i'), st = b.querySelector('.star-t');
      if (si) si.textContent = on ? '★' : '☆';
      if (st) st.textContent = on ? '수첩에 담김' : '내 수첩';
    }
  }

  /* ---------- 🏆 최초 해결자 ----------
     아무도 못 맞힌 문제(solves 0)를 처음 맞히면 닉네임을 남기고, 해설 상단에 배지로 보여 준다.
     DB 문제는 서버에 그 열이 없어도 로컬 기록만으로 안전하게 동작한다. */
  function firstSolverBadge(p, compact) {
    if (!p || !p.firstSolver) return '';
    if (compact) {
      return '<span class="fs-chip" title="아무도 못 맞힌 문제를 처음 맞힌 사람">' + esc(i18nTpl('🏆 최초 해결자 {n}', { n: i18nTpl(p.firstSolver) })) + '</span>';
    }
    return '<div class="first-solver" role="note"><span class="fs-i" aria-hidden="true">🏆</span>' +
      '<span class="fs-t">최초 해결자<b>' + esc(i18nTpl(p.firstSolver)) + '</b></span></div>';
  }

  /* ---------- 📊 실력 티어 ---------- */
  function tierState() {
    if (!state.tier || typeof state.tier !== 'object') state.tier = { i: 0, xp: 0, placed: false, tries: 0 };
    return state.tier;
  }
  function tierOf(i) {
    var k = Math.max(0, Math.min(TIERS.length - 1, Math.floor(i) || 0));
    return TIERS[k];
  }
  function tierMaxed() { return tierState().i >= TIERS.length - 1; }
  function tierGauge() {
    var t = tierState();
    return Math.max(0, Math.min(TIER_XP_MAX, Math.round(t.xp)));
  }
  function canPromo() {
    var t = tierState();
    return !!t.placed && !tierMaxed() && t.xp >= TIER_XP_MAX;
  }
  /* 퀴즈에서 정답을 맞힐 때마다 — 포인트와 무관한 재미 경험치라 중복·파밍이 문제되지 않는다 */
  function tierGain() {
    var t = tierState();
    if (!t.placed || tierMaxed()) return 0;
    var before = t.xp;
    t.xp = Math.min(TIER_XP_MAX, t.xp + TIER_XP_STEP);
    return t.xp - before;
  }

  /* 검증 출제자 — 유익함 검증을 통과해 책에 실린 문제가 3개 이상인 사람.
     (Kahoot!의 '검증 크리에이터' 배지처럼, 실력 있는 출제자가 눈에 띄게 한다) */
  function verifiedCount(authorKey) {
    var n = 0;
    state.problems.forEach(function (p) {
      if (!isBookProblem(p)) return;
      if ((p.mine ? 'me' : p.author) === authorKey) n++;
    });
    return n;
  }
  function vBadge(authorKey) {
    return verifiedCount(authorKey) >= VBADGE_MIN
      ? '<span class="vbadge" title="' + esc(i18nTpl('유익함 검증을 통과한 문제 {n}개 이상', { n: VBADGE_MIN })) + '">✓ 검증 출제자</span>'
      : '';
  }

  /* ---------- 연속 출석 ---------- */
  var freezeUsedToday = false;
  var pendSettledDay = '';   /* 이번 실행에서 대기 출석이 정산된 날짜 — 시작 안내(toast)용 */
  function attendDiff(fromKey, toKey) {
    return Math.round((new Date(toKey + 'T00:00:00') - new Date(fromKey + 'T00:00:00')) / 864e5);
  }
  /* 한 날짜의 출석을 실제로 기록한다(diff는 a.last로부터의 날짜 차이, ts는 그 출석을 인정한 시각) */
  function attendCommit(a, dayKey, ts) {
    var diff = a.last ? attendDiff(a.last, dayKey) : 99;
    var usedFreeze = false;
    if (diff === 2 && (a.freezes || 0) > 0) {   /* 하루를 빠져도 보호권 1장으로 연속 유지 */
      a.freezes -= 1;
      usedFreeze = true;
      a.days = (a.days || 0) + 1;
    } else {
      a.days = diff === 1 ? (a.days || 0) + 1 : 1;
    }
    a.last = dayKey;
    a.lastTs = ts;
    var granted = false;
    if (a.days % 7 === 0) { a.passes = (a.passes || 0) + 1; granted = true; }
    if (a.days % FREEZE_EVERY === 0 && (a.freezes || 0) < FREEZE_MAX) a.freezes = (a.freezes || 0) + 1;
    if (usedFreeze) freezeUsedToday = true;
    return granted;
  }
  function ensureAttendance() {
    if (!state.attend) state.attend = { last: '', days: 0, passes: 0, freezes: 0, lastTs: 0, pend: '' };
    var a = state.attend, t = todayKey(), now = Date.now();
    if (a.last === t) {
      if (a.pend) { a.pend = ''; save(); }   /* 오늘 출석은 이미 인정됐다 — 남은 대기값은 버린다 */
      return false;
    }
    var diff = a.last ? attendDiff(a.last, t) : 99;
    /* 기기 시계를 돌려 하루씩 출석을 쌓는 것 차단:
       날짜가 뒤로 가면 진행하지 않고, 실제 경과가 20시간 미만이면 새 날로 세지 않는다 */
    var rollback = a.last && diff < 0;
    if (rollback) return false;

    /* 34일 차 — 자정 전후 첫 방문(어제 23:30 출석 → 오늘 08:00 방문)은 20시간이 안 돼
       오늘 출석을 바로 인정할 수 없다. 그런데 그냥 버리면 오늘 다시 안 열었을 때
       내일 출석이 '하루 빠짐'으로 처리돼 연속이 끊긴다(Peak·Lumosity 리뷰 1순위 불만
       '스트릭이 사라진다'). 그래서 '오늘 왔음'을 대기(pend)로 남겨 두고, 같은 날
       20시간이 지난 뒤나 다음 날 다시 열었을 때 그 날짜의 출석을 인정한다.
       20시간 간격 규칙은 그대로다 — 정산 시각(lastTs)은 '그 날짜가 인정될 수 있게 된
       가장 이른 시각(이전 출석 + 20시간)'을 넘지 않는다. */
    var pend = /^\d{4}-\d{2}-\d{2}$/.test(String(a.pend || '')) ? a.pend : '';
    /* 출석한 날·그 이전·오늘 이후(시계 되돌림)는 대기로 인정하지 않는다 */
    if (pend && (!a.last || pend <= a.last || pend > t)) pend = '';
    var granted = false;
    if (pend && (now - (a.lastTs || 0)) >= DAY_MIN_MS) {
      var settleTs = Math.min(now, (a.lastTs || 0) + DAY_MIN_MS);
      if (attendCommit(a, pend, settleTs)) granted = true;
      pendSettledDay = pend;
      pend = '';
      a.pend = '';
      if (a.last === t) { save(); return granted; }
      diff = attendDiff(a.last, t);
    }
    var tooSoon = (a.lastTs || 0) > 0 && (now - a.lastTs) < DAY_MIN_MS;
    if (tooSoon) {
      if (diff >= 1 && pend !== t) a.pend = t;   /* 오늘 방문을 대기로 남긴다 */
      save();
      return granted;
    }
    if (attendCommit(a, t, now)) granted = true;
    a.pend = '';
    save();
    return granted;
  }

  function chapterOpen(roomId) {
    if (OWNER) return 'owner';   /* 제작자 전체 열람 — 결제·열람권과 무관하게 이 화면에서만 */
    if (state.paid[roomId]) return 'paid';
    var p24 = (state.passes24 || {})[roomId];
    if (p24 && p24 > Date.now()) return 'pass24';
    var p1 = (state.shortPass || {})[roomId];
    if (p1 && p1 > Date.now()) return 'pass1h';
    return '';
  }

  function passLeft(roomId) {
    var p24 = (state.passes24 || {})[roomId];
    if (p24 && p24 > Date.now()) return p24 - Date.now();
    var p1 = (state.shortPass || {})[roomId];
    if (p1 && p1 > Date.now()) return p1 - Date.now();
    return 0;
  }

  function fmtLeft(ms) {
    var m = Math.max(0, Math.ceil(ms / 60000));
    if (m >= 60) return Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + (m % 60) + '분' : '');
    return m + '분';
  }

  /* 3시간 안에 끝나는 열람권 (홈 만료 임박 안내용) */
  function expiringPass() {
    var now = Date.now(), best = null;
    ['passes24', 'shortPass'].forEach(function (k) {
      var m = state[k] || {};
      Object.keys(m).forEach(function (rid) {
        var until = m[rid];
        if (!(until > now) || until - now > PASS_WARN_MS) return;
        if (!best || until < best.until) best = { roomId: rid, until: until, left: until - now, kind: k };
      });
    });
    return best;
  }

  /* ---------- 알림 ---------- */
  function pushNotice(amount, pid, text) {
    state.notices = state.notices || [];
    state.notices.unshift({ id: 'n-' + Date.now(), ts: Date.now(), amount: amount, pid: pid, text: text, read: false });
    state.notices = state.notices.slice(0, 8);
  }
  /* 알림은 '지금 볼 수 있는 문제'만 가리킨다. 신고로 숨겨진(검토 대기·회수)
     문제의 알림이 남아 있으면 알림 버튼으로 본문이 열리는 우회로가 된다. */
  function latestNotice() {
    var list = (state.notices || []).filter(function (n) {
      if (n.read) return false;
      var p = n.pid ? findProblem(n.pid) : null;
      return !!p && !isHidden(p);
    });
    return list[0] || null;
  }
  /* 알림 문구도 같은 가림 규칙을 따른다 — 아직 아무도 못 푼 문제는 본문 대신 안내만. */
  function noticeText(n) {
    var p = n && n.pid ? findProblem(n.pid) : null;
    if (p && isUnsolved(p)) return '아직 아무도 못 푼 문제입니다 · 도전하면 열립니다';
    return (n && n.text) || '';
  }

  /* ---------- 실시간 미해결 TOP 1 ---------- */
  function topUnsolved(roomId) {
    var list = state.problems.filter(function (p) {
      return p.status === 'open' && p.solves === 0 && !isModHidden(p) && (!roomId || p.roomId === roomId);
    });
    if (!list.length) return null;
    list.sort(function (a, b) {
      var sa = (Date.now() - a.createdAt) / HOUR + (a.defenses || 0) * 2;
      var sb = (Date.now() - b.createdAt) / HOUR + (b.defenses || 0) * 2;
      return sb - sa;
    });
    return list[0];
  }

  /* ---------- 주간 랭킹 ---------- */
  function weeklyMine(roomId) {
    var since = Date.now() - 7 * 24 * HOUR;
    var c = 0, d = 0;
    state.ledger.forEach(function (e) {
      if (e.status !== 'done' || e.ts < since || e.roomId !== roomId) return;
      if (e.kind === 'solve') c++;
      if (e.kind === 'defense') d++;
    });
    return { correct: c, defenses: d };
  }

  function rankFor(roomId, kind) {
    var rows = (state.rankings[roomId] || []).map(function (r) {
      return { name: r.name, promo: r.promo || '', correct: r.correct || 0, defenses: r.defenses || 0, me: false };
    });
    var mine = weeklyMine(roomId);
    rows.push({ name: '나', promo: state.myPromo || '', correct: mine.correct, defenses: mine.defenses, me: true });

    var key = kind === 'defense' ? 'defenses' : 'correct';
    rows = rows.filter(function (r) { return r[key] > 0; });
    rows.sort(function (a, b) { return (b[key] - a[key]) || (a.me ? 1 : -1); });
    rows.forEach(function (r, i) { r.rank = i + 1; });

    var top = rows.slice(0, 3);
    var meRow = rows.filter(function (r) { return r.me; })[0];
    var meInTop = meRow && meRow.rank <= 3;
    return { top: top, me: meInTop ? null : meRow, key: key };
  }

  function hoursLabel(ms) {
    var h = Math.max(0, Math.floor(ms / HOUR));
    if (h >= 24) return Math.floor(h / 24) + '일 ' + (h % 24) + '시간째';
    if (h >= 1) return h + '시간째';
    return Math.max(1, Math.floor(ms / 60000)) + '분째';
  }

  /* ---------- 48시간 자동 공개 ---------- */
  function sweep() {
    var now = Date.now(), changed = false;
    state.problems.forEach(function (p) {
      if (p.status === 'open' && p.solves === 0 && now - p.createdAt >= REVEAL_MS) {
        p.status = 'revealed';
        p.revealedAt = now;
        changed = true;
        if (p.mine) {
          state.points += 1;
          addLedger('방어 보너스 · 48시간 미해결', 1, 'defense', { problemId: p.id, roomId: p.roomId });
          toast('48시간 동안 아무도 못 풀었어요. 정답이 공개되고 방어 보너스 +1P가 적립됐어요.');
        }
      }
    });
    if (changed) save();
    return changed;
  }

  /* ---------- 토스트 ---------- */
  function toast(msg) {
    var root = $('#toasts');
    if (!root) return;
    undoCtx = null;   /* 새 토스트가 이전 되돌리기 토스트를 밀어낸다 — 그 되돌리기는 더 이상 유효하지 않다 */
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .25s, transform .25s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(function () { el.remove(); }, 260);
    }, 2400);
    while (root.children.length > 1) root.removeChild(root.firstChild);
  }
  /* ---------- ↩ 되돌리기 토스트 (40일 차) ----------
     Mochi 최근 리뷰 108건 분석(2026-12-07): '스와이프가 실수로 눌려 카드를 넘긴다 · 되돌리기가 없다'.
     Clozemaster 저평점 50건 분석(SayMei 2026-12-02): '실수로 초기화되는 불편' 18%.
     실수로 지운 메모·뺀 수첩을 같은 자리 토스트의 [되돌리기] 한 번으로 되돌린다.
     되돌리기 동작은 메모리의 undoCtx 에만 잠시 두고(저장 안 함) 포인트·열람권·권한과 무관하다. */
  var undoCtx = null;
  function toastUndo(msg, fn, ms) {
    var root = $('#toasts');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast toast-undo';
    var sp = document.createElement('span');
    sp.className = 'toast-t';
    sp.textContent = msg;
    el.appendChild(sp);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo-btn';
    btn.setAttribute('data-act', 'undo');
    btn.textContent = i18nTpl('되돌리기');
    el.appendChild(btn);
    root.appendChild(el);
    while (root.children.length > 1) root.removeChild(root.firstChild);
    var mine = { fn: fn };
    undoCtx = mine;
    setTimeout(function () {
      if (undoCtx === mine) undoCtx = null;
      if (el.parentNode) el.remove();
    }, ms || UNDO_MS);
  }
  function clearUndo() {
    undoCtx = null;
    var els = document.querySelectorAll('.toast-undo');
    for (var i = 0; i < els.length; i++) els[i].remove();
  }

  /* 🔓 화면 상단 제작자 칩 — 켜져 있을 때만 그려진다(일반 사용자 화면에는 나오지 않는다).
     누르면 즉시 일반 사용자 상태로 돌아간다. */
  function ownerBar(txt) {
    if (!OWNER) return '';
    return '<div class="ownerbar" role="status">' +
      '<span class="ob-i" aria-hidden="true">🔓</span>' +
      '<span class="ob-t"><b>제작자 전체 열람 중</b><span>' + esc(txt || '이 기기에서만 잠금을 풀었습니다') + '</span></span>' +
      '<button class="ob-off" data-act="owner-off" aria-label="제작자 전체 열람 끄기">끄기</button></div>';
  }

  /* ---------- 렌더: 상단바 ---------- */
  function renderAppbar() {
    var el = $('#appbar');
    var title = '', sub = '', showBack = false, showChip = true;

    if (ui.tab === 'rooms' && ui.roomId) {
      showBack = true;
      var r = roomOf(ui.roomId);
      title = r.name;
      sub = '문제 ' + state.problems.filter(function (p) { return p.roomId === r.id && !isHidden(p) && !isModHidden(p); }).length + '개';
    } else if (ui.tab === 'rooms') {
      title = '현장지식 퀴즈북';
      sub = '현장 경험이 한 권의 책이 되는 곳';
    } else if (ui.tab === 'add') {
      title = '문제 출제하기';
      sub = '오늘 ' + (state.created[todayKey()] || 0) + ' / ' + DAILY_LIMIT + '문제';
    } else if (ui.tab === 'ebook') {
      title = '실시간 전자책';
      sub = '검증된 문제만 편찬됩니다';
    } else if (ui.tab === 'notebook') {
      showBack = true;
      if (ui.nbTab === 'wrong' && weakList().length) {
        title = '📕 오답 노트';
        sub = i18nTpl('틀린 문제 {a}개', { a: weakList().length });
      } else {
        title = '🔖 내 수첩';
        sub = '찜한 문제 ' + notebookList().length + '개';
      }
    } else if (ui.tab === 'tier') {
      showBack = true;
      var tt = tierState();
      title = '📊 내 실력 티어';
      sub = !tt.placed ? i18nTpl('배치고사 전') : (tierMaxed() ? i18nTpl('최고 티어 · {t}', { t: i18nTpl(tierOf(tt.i).name) }) : i18nTpl('{t} · XP {n}%', { t: i18nTpl(tierOf(tt.i).name), n: tierGauge() }));
    } else if (ui.tab === 'sos') {
      showBack = true;
      title = '🆘 현장 긴급 SOS';
      sub = i18nTpl('답변 대기 {a}건 · 해결 {b}건', { a: openSosCount(), b: sosList().length - openSosCount() });
    } else if (ui.tab === 'workshop') {
      showBack = true;
      title = '🏭 내 스마트 팩토리';
      sub = wsSummary().text;
    } else {
      title = '내 포인트';
      sub = '적립 내역과 출금';
    }

    var chip = showChip
      ? '<button class="lang-btn" data-act="lang" aria-label="' + (isKO() ? '언어 바꾸기' : 'Language') + '">' + langOf(LANG).s + '</button>' +
        '<button class="guide-btn" data-act="tut-open" aria-label="이용 안내 다시 보기">?</button>' +
        '<div class="point-chip" data-act="go-points">' + fmtNum(state.points) + '<span class="p">P</span></div>'
      : '';

    el.innerHTML =
      (showBack
        ? '<button class="back-btn" data-act="room-back" aria-label="뒤로">' +
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>'
        : '') +
      '<div class="appbar-title"><span class="t">' + esc(title) + '</span><span class="s">' + esc(sub) + '</span></div>' +
      chip;
    el.classList.toggle('scrolled', $('#screen').scrollTop > 4);
  }

  /* ---------- 렌더: 탭바 ---------- */
  var ICONS = {
    rooms: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3.6" y="3.6" width="7.2" height="7.2" rx="2.2"/><rect x="13.2" y="3.6" width="7.2" height="7.2" rx="2.2"/><rect x="3.6" y="13.2" width="7.2" height="7.2" rx="2.2"/><rect x="13.2" y="13.2" width="7.2" height="7.2" rx="2.2"/></svg>',
    add: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.4"/><path d="M12 8.6v6.8M8.6 12h6.8"/></svg>',
    ebook: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 6.4c-1.5-1.4-3.6-2-6.4-2v13.2c2.8 0 4.9.6 6.4 2 1.5-1.4 3.6-2 6.4-2V4.4c-2.8 0-4.9.6-6.4 2z"/><path d="M12 6.4v13.2"/></svg>',
    points: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 8.6h16v8.8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 8.6 6.6 4.6h10.8L20 8.6"/><circle cx="16.2" cy="14" r="1.1" fill="currentColor" stroke="none"/></svg>'
  };
  function renderTabbar() {
    var tabs = [
      { id: 'rooms', label: '퀴즈 방' },
      { id: 'add', label: '출제하기' },
      { id: 'ebook', label: '전자책' },
      { id: 'points', label: '내 포인트' }
    ];
    var pending = state.problems.filter(function (p) { return p.mine && p.useful < 2 && !isHidden(p); }).length;
    $('#tabbar').innerHTML = tabs.map(function (t) {
      var on = (ui.tab === t.id) || (t.id === 'rooms' && (ui.tab === 'rooms' || ui.tab === 'notebook' || ui.tab === 'tier' || ui.tab === 'sos' || ui.tab === 'workshop'));
      var dot = (t.id === 'add' && pending > 0) ? '<i class="dot"></i>' : '';
      return '<button class="tab' + (on ? ' on' : '') + '" data-act="tab" data-tab="' + t.id + '" aria-current="' + (on ? 'page' : 'false') + '">' +
        '<span class="tabwrap">' + ICONS[t.id] + dot + '</span>' + t.label + '</button>';
    }).join('');
  }

  /* ---------- 조각: 미해결 TOP 1 배너 ---------- */
  function topBanner(p) {
    if (!p) return '';
    var r = roomOf(p.roomId);
    var blind = mustBlind(p);
    return '<button class="top1" data-act="quiz" data-pid="' + esc(p.id) + '">' +
      '<span class="top1-h"><span class="live"><i></i>LIVE</span><span class="tag warn">실시간 미해결 TOP 1</span>' +
      '<span class="top1-time">' + hoursLabel(Date.now() - p.createdAt) + '</span></span>' +
      (blind
        ? '<span class="top1-q">' + blindPreview(true) + '</span>'
        : '<p class="top1-q">' + esc(p.question) + '</p>') +
      '<span class="top1-meta">' + esc(r.emoji) + ' ' + esc(r.name) + ' · ' + (p.mine ? '내가 낸 문제' : esc(p.author) + authorBadges(p.author, p.promo, p.author)) +
      (p.defenses ? ' · <b>방어 ' + p.defenses + '회</b>' : '') + '</span>' +
      (p.promo ? '<span class="top1-promo">' + esc(promoText(p.promo)) + '</span>' : '') +
      '<span class="top1-cta">' + (blind ? '가려진 문제 · 도전하면 열립니다 →' : '10초 도전하기 →') + '</span>' +
      '</button>';
  }

  /* ---------- 조각: 주간 랭킹 ---------- */
  function rankCard(roomId) {
    var kind = ui.rankKind || 'correct';
    var res = rankFor(roomId, kind);
    var unit = kind === 'defense' ? '방어' : '정답';

    if (!ui.rankOpen) {
      var best = rankFor(roomId, 'correct').top[0];
      return '<button class="rankcard rank-collapsed" data-act="rank-open">' +
        '<span class="h">이번 주 랭킹</span>' +
        '<span class="who">' + (best ? esc(i18nTpl('정답왕 {n} · {c}정답', { n: i18nTpl(best.name), c: best.correct })) : '아직 기록 없음') + '</span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>' +
        '</button>';
    }

    var html = '<div class="rankcard">' +
      '<div class="rank-head"><span class="h">이번 주 랭킹</span>' +
      '<span class="seg">' +
      '<button class="' + (kind === 'correct' ? 'on' : '') + '" data-act="rank-kind" data-kind="correct">정답왕</button>' +
      '<button class="' + (kind === 'defense' ? 'on' : '') + '" data-act="rank-kind" data-kind="defense">방어왕</button>' +
      '</span></div>';

    html += '<ol class="rank-list">';
    if (!res.top.length) {
      html += '<li class="rk-empty">아직 이번 주 기록이 없어요. 첫 문제를 풀어 보세요.</li>';
    }
    res.top.forEach(function (r) {
      html += rankRow(r, unit, r[res.key]);
    });
    if (res.me) {
      html += '<li class="rk-sep"></li>';
      html += rankRow(res.me, unit, res.me[res.key]);
    }
    html += '</ol></div>';
    return html;
  }

  function rankRow(r, unit, value) {
    var other = unit === '방어' ? r.correct + '정답' : r.defenses + '방어';
    var badge = r.rank === 1
      ? '<span class="rk-badge ' + (unit === '방어' ? 'def' : 'ans') + '">' + unit + '왕</span>'
      : '';
    return '<li class="rk' + (r.me ? ' me' : '') + ' rk-' + r.rank + '">' +
      '<span class="rn">' + r.rank + '</span>' +
      '<span class="rb"><b>' + esc(r.me ? i18nTpl('나') : r.name) + badge + vBadge(r.me ? 'me' : r.name) + '</b>' +
      (r.promo ? '<span class="promo">' + esc(r.promo) + '</span>' : '') + '</span>' +
      '<span class="rs">' + value + unit + '<em>' + other + '</em></span></li>';
  }

  /* ---------- 홈: 분야 필터·검색·현장 고수 ---------- */
  function roomMatches(r) {
    var cat = ui.roomCat || 'all';
    var q = normKey(ui.roomQuery);
    /* 검색어가 있으면 카테고리를 넘어 전체 분야에서 찾는다 (없는 결과로 헤매지 않게) */
    if (!q) return cat === 'all' || r.category === cat;
    var hay = [r.name, r.desc, r.intro, r.deep, catLabel(r.category), r.id].join(' ');
    return normKey(hay).indexOf(q) >= 0;
  }
  function filteredRooms() { return ROOMS.filter(roomMatches); }
  function roomProblems(r) {
    return state.problems.filter(function (p) { return p.roomId === r.id && !isHidden(p) && !isModHidden(p); });
  }
  /* 📈 분야별 내 진도 — IXL의 '부모가 읽는 진도'(SmartScore) 호평을 옮기되, IXL 최대 불만인
     '한 문제 틀리면 점수가 깎인다'와 반대로 푼 문제 수만 센다. 틀려도 줄지 않고(틀린 적은 지도에서 따로 셈),
     새 저장값·포인트·열람권·랭킹과 무관하다(표시 전용, state.solved 읽기만). */
  function roomProgress(r) {
    var room = typeof r === 'string' ? roomOf(r) : (r && r.id ? r : roomOf(''));
    var ps = roomProblems(room);
    var total = ps.length;
    var done = 0;
    ps.forEach(function (p) { if (state.solved[p.id]) done += 1; });
    done = Math.max(0, Math.min(total, done));
    var pct = total ? Math.min(100, Math.round(done / total * 100)) : 0;
    return { id: room.id, done: done, total: total, left: total - done, pct: pct };
  }
  function roomCountText() {
    var list = filteredRooms();
    var n = list.reduce(function (s, r) { return s + roomProblems(r).length; }, 0);
    var head = (ui.roomCat && ui.roomCat !== 'all') || ui.roomQuery ? '검색 ' : '';
    return head + list.length + '개 분야 · ' + n + '문항';
  }
  function roomCardHtml(r) {
    var ps = roomProblems(r);
    var un = ps.filter(isUnsolved).length;
    var verified = ps.filter(isBookProblem).length;
    var pr = roomProgress(r);
    return '<button class="room" data-act="open-room" data-room="' + esc(r.id) + '">' +
      '<span class="tile" style="background:' + esc(r.tint || '#eef2f7') + '">' + esc(r.emoji) + '</span>' +
      '<span class="body"><span class="nm">' + esc(r.name) + '</span><span class="ds">' + esc(r.desc) + '</span>' +
      '<span class="meta"><span class="tag">' + ps.length + '문항</span>' +
      (un ? '<span class="tag warn">미해결 ' + un + '</span>' : '<span class="tag ok">전부 풀림</span>') +
      (r.free ? '<span class="tag free">무료</span>' : (verified ? '<span class="tag brand">책 ' + verified + '</span>' : '')) +
      '</span>' +
      (pr.done > 0
        ? '<span class="rp-mini"><span class="rp-bar" aria-hidden="true"><i style="width:' + pr.pct + '%"></i></span>' +
          '<span class="rp-t">' + esc(i18nTpl('내 진도 {a} / {b}', { a: pr.done, b: pr.total })) + '</span></span>'
        : '') +
      '</span>' +
      '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
      '</button>';
  }
  function roomListHtml() {
    var list = filteredRooms();
    if (!list.length) {
      return '<div class="empty room-empty">검색 결과가 없어요.<br><span class="small muted">다른 말로 찾거나 전체 분야를 보세요.</span>' +
        '<div style="margin-top:10px"><button class="sim-btn" data-act="room-filter-reset">전체 분야 보기</button></div></div>';
    }
    return '<div class="room-grid">' + list.map(roomCardHtml).join('') + '</div>';
  }
  /* 검색은 입력할 때마다 목록 영역만 갈아 끼운다 — 입력창 포커스가 끊기지 않게 */
  function patchRoomList() {
    var area = document.getElementById('roomListArea');
    if (area) area.innerHTML = roomListHtml();
    var cnt = document.getElementById('roomCount');
    if (cnt) cnt.textContent = roomCountText();
    var sx = document.querySelector('.searchbox .sx');
    if (sx) sx.hidden = !ui.roomQuery;
  }
  /* 이달의 현장 고수 — 명예·홍보 기록만. 수익·지분 같은 금전 표현은 쓰지 않는다. */
  function monthMasters(limit) {
    var map = dict();
    state.problems.forEach(function (p) {
      if (!p || p.mine || isHidden(p) || roomOf(p.roomId).free) return;
      var key = p.author || '익명';
      var m = map[key];
      if (!m) {
        m = map[key] = { name: key, promo: p.promo || '', useful: 0, defenses: 0, solves: 0, book: 0, rooms: dict(), score: 0 };
      }
      m.useful += p.useful || 0;
      m.defenses += p.defenses || 0;
      m.solves += p.solves || 0;
      if (isBookProblem(p)) m.book += 1;
      m.rooms[p.roomId] = 1;
      if (!m.promo && p.promo) m.promo = p.promo;
    });
    return Object.keys(map).map(function (k) {
      var m = map[k];
      m.score = m.useful * 2 + m.defenses * 3 + Math.min(30, m.solves) + m.book * 4;
      m.roomCount = Object.keys(m.rooms).length;
      return m;
    }).filter(function (m) { return m.book >= 1 || m.defenses >= 2; })
      .sort(function (a, b) { return b.score - a.score || b.book - a.book; })
      .slice(0, limit || 5);
  }

  /* 📊 내 지식 지도 — '아는 문제 · 틀린 적 있는 문제 · 아직 안 푼 문제'.
     저장값을 새로 만들지 않고 이미 있는 solved·tried·picks에서 매번 다시 센다. 그래서 앱을 다시
     열어도 숫자가 어긋나지 않고(WordUp 리뷰: '데이터가 일관되지 않다'), 값을 고쳐도
     포인트·열람권·소장 권한 어디에도 닿지 않는다(표시 전용). 홈과 내 포인트가 같이 쓴다.
     44일 차: '아는 문제'는 **마지막 풀이가 정답이고 오답 노트에 남지 않은** 문제만 센다 —
     solved는 정답·오답 구분 없이 '한 번이라도 풀었다'는 표시라 오답으로 푼 문제까지
     '아는 문제'로 부풀렸다. 정오 기준은 오늘의 결과·챌린지 문구가 이미 쓰는
     state.picks[pid] === p.answer 와 같고, 다시 풀기·복습에서 오답 노트에 들어간 문제는
     사흘 뒤 마지막 복습을 맞혀 완전히 정복(state.wrong에서 빠짐)할 때까지 '틀린 적'으로 둔다.
     45일 차: '틀린 적'은 오답 노트에 실제로 올라가는 문제(isWrongBook)만 센다 — 지도 숫자·
     홈 '오답 N'·오답 노트 목록이 같은 함수 하나를 써서 항상 일치한다. 무료 방(상식·넌센스)도
     이제 오답 노트에 올라간다(전에는 지도 '틀린 적 1'인데 오답 노트 0줄이었다). */
  function knowledgeStats() {
    var total = state.problems.length;
    var known = 0, wrong = 0;
    state.problems.forEach(function (p) {
      var ok = state.solved[p.id] && state.picks[p.id] === p.answer && !has(state.wrong, p.id);
      if (ok) known += 1;
      else if (isWrongBook(p)) wrong += 1;
    });
    var fresh = Math.max(0, total - known - wrong);
    var raw = total ? known / total * 100 : 0;
    /* 1,216문항에서 1문제면 0.08% — 0%로 반짝이면 '아는 게 없다'로 읽히므로 10% 미만은 소수 한 자리 */
    var pct = raw < 10 ? (Math.round(raw * 10) / 10) : Math.round(raw);
    return { total: total, known: known, wrong: wrong, fresh: fresh, pct: pct, raw: raw };
  }

  /* ---------- 화면: 퀴즈 방 목록 ---------- */
  function viewRooms() {
    var todaySolved = state.ledger.filter(function (e) {
      return e.kind === 'solve' && e.status === 'done' && dayLabel(e.ts) === '오늘';
    }).length;
    var unsolvedTotal = state.problems.filter(function (p) { return isUnsolved(p) && !isModHidden(p); }).length;

    var html = '';

    html += ownerBar('스마트 팩토리·심화 챕터·미해결 문제까지 전부 열려 있어요');

    /* 내 프로필 · 티어 — 앱을 열자마자 '내 앱'이라는 감각과 지금 위치가 한 줄로 보이게 */
    var tNow = tierState();
    var tCur = tierOf(tNow.i);
    var drec = duelRec();
    var duelN = drec.w + drec.d + drec.l;
    html += '<button class="mebar" data-act="open-me" aria-label="내 프로필과 실력 티어 열기">' +
      '<span class="mb-av" aria-hidden="true">' + tCur.emoji + '</span>' +
      '<span class="mb-id"><b>' + esc(MY_NICK) + '</b><span class="mb-tier">' + esc(tCur.name) + '</span></span>' +
      '<span class="mb-meta">오늘 <b>' + todaySolved + '문제</b> · 맞짱 <b>' +
      (duelN ? drec.w + '승 ' + drec.l + '패' : '0승 0패') + '</b></span>' +
      '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>' +
      '</button>';

    /* 🏭 내 스마트 팩토리 — 한 줄. 누르면 바로 그 화면으로 */
    var wsm = wsSummary();
    var zoneChips = WS_ZONES.slice(0, 3).map(function (z) {
      var n = wsm.items.filter(function (x) { return x.zone === z.id; }).length;
      return '<i style="background:' + z.color + (n ? '' : ';opacity:.25') + '"></i>';
    }).join('');
    html += '<button class="wsbar" data-act="open-workshop">' +
      '<span class="wsb-ic" aria-hidden="true">🏭</span>' +
      '<span class="wsb-t"><b>' + esc(i18nTpl('내 스마트 팩토리', {})) + '</b><span>' +
      esc(i18nTpl('로봇 {a}대 · 설비 {b}종', { a: wsm.robots, b: wsm.count - wsm.robots })) + '</span></span>' +
      '<span class="wsb-ics" aria-hidden="true">' + zoneChips + '</span>' +
      '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>' +
      '</button>';

    html += '<section class="hero">' +
      '<img class="hero-art" src="assets/home-hero.jpg" alt="" width="1100" height="575" decoding="async">' +
      '<div class="hero-in">' +
      '<div class="eyebrow">현장 실무 지식 · 실시간 편찬</div>' +
      '<h1>아는 사람만 아는 것,<br>10초 안에 꺼내 보세요</h1>' +
      '<div class="hero-actions">' +
      '<button class="btn-light" data-act="go-add">문제 내기</button>' +
      '<button class="btn-ghost" data-act="tab" data-tab="ebook">전자책</button>' +
      '</div></div></section>';

    var nt = latestNotice();
    if (nt) {
      html += '<div class="notice">' +
        '<button class="nbody" data-act="quiz" data-pid="' + esc(nt.pid) + '">' +
        '<span class="ni">🔔</span>' +
        '<span class="nc"><b>방금 ' + nt.amount + '명이 내 문제에 걸렸어요</b>' +
        '<span>' + esc(noticeText(nt)) + '</span></span>' +
        '<span class="np">+' + nt.amount + 'P</span>' +
        '</button>' +
        '<button class="nx" data-act="notice-close" aria-label="알림 닫기">' +
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
        '</div>';
    }

    /* 오늘의 5문제 — 매일 바뀌는 짧은 세트 (매일 한 판 리듬, 시작·진행률 유지) */
    var dp = dailyProgress();
    if (dp.total) {
      var dpLeft = dp.left.length;
      html += '<button class="dailycard' + (dpLeft ? '' : ' done') + '" data-act="open-daily">' +
        '<span class="dc-head"><span class="dc-k">오늘의 ' + dp.total + '문제</span>' +
        '<span class="dc-n">' + dp.done + ' / ' + dp.total + '</span></span>' +
        '<span class="dc-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + dp.total + '" aria-valuenow="' + dp.done + '"><i style="width:' + Math.round((dp.done / dp.total) * 100) + '%"></i></span>' +
        '<span class="dc-sub">' + (dpLeft
          ? esc(i18nTpl('10초씩 {n}문제 남음 · 완주 +{p}P', { n: dpLeft, p: DAILY_BONUS }))
          : esc(i18nTpl('오늘 완주 · +{n}P 적립', { n: DAILY_BONUS }))) + '</span>' +
        '<span class="dc-go">' + (dpLeft ? '이어서 풀기' : '내일 또') +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg></span>' +
        '</button>';
      /* 오늘의 세트 구성 — 어느 분야에서 나오는지 먼저 보여 주고, 아직 시작 전이면
         하루 1번 '다른 문제로 바꾸기'를 준다(Uptime 리뷰: 앱이 골라 주기만 하면 고를 수 없다). */
      if (dp.ids && dp.ids.length) {
        var canSwap = dp.done === 0 && !dailySwapUsed();
        html += '<div class="dc-row">' +
          '<span class="dc-rooms" aria-label="' + esc(i18nTpl('오늘의 문제는 이 분야에서 나와요')) + '">' +
          dailyRoomsHtml(dp.ids) + '</span>' +
          (canSwap ? '<button class="dc-swap" data-act="daily-swap">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>' +
            esc(i18nTpl('다른 {n}문제', { n: dp.total })) + '</button>' : '') +
          '</div>';
      }
    }

    /* 📊 내 지식 지도 — 홈 요약 (Headway 리뷰: 홈이 '오늘 몇 개 소비했나'만 세고 '무엇을 알게
       됐나'는 보여 주지 않는다). 29일 차에 내 포인트에 넣은 지도를 홈으로 올려, 하루 소비량
       (내 바·오늘의 5문제) 옆에 '아는 문항'을 같이 둔다. 누르면 내 포인트의 지도 전체로 간다. */
    var ks = knowledgeStats();
    var ksRight = ks.known > 0
      ? esc(i18nTpl('{a}%를 알고 있어요', { a: ks.pct }))
      : esc(i18nTpl('{n}문항', { n: fmtNum(ks.total) }));
    var ksMeta = (ks.known + ks.wrong) > 0
      ? esc(i18nTpl('아는 문제')) + ' <b>' + ks.known + '</b> · ' + esc(i18nTpl('틀린 적')) + ' <b>' + ks.wrong +
        '</b> · ' + esc(i18nTpl('안 푼 문제')) + ' <b>' + fmtNum(ks.fresh) + '</b>'
      : esc(i18nTpl('아직 아는 문제가 없어요 · 첫 문제를 풀면 여기에 채워집니다'));
    html += '<button class="hkmrow' + (ks.known > 0 ? '' : ' cold') + '" data-act="tab" data-tab="points" ' +
      'aria-label="' + esc(i18nTpl('내 지식 지도 — 내 포인트에서 자세히 보기')) + '">' +
      '<span class="hk-ic" aria-hidden="true">📊</span>' +
      '<span class="hk-body">' +
      '<span class="hk-top"><b>' + esc(i18nTpl('내 지식 지도')) + '</b><span class="hk-pct">' + ksRight + '</span></span>' +
      ((ks.known + ks.wrong) > 0
        ? '<span class="hk-bar" role="img" aria-label="' + ksRight + '">' +
          '<i class="k1" style="width:' + (ks.total ? ks.known / ks.total * 100 : 0).toFixed(1) + '%"></i>' +
          '<i class="k2" style="width:' + (ks.total ? ks.wrong / ks.total * 100 : 0).toFixed(1) + '%"></i></span>'
        : '') +
      '<span class="hk-meta">' + ksMeta + '</span>' +
      '</span>' +
      '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>' +
      '</button>';

    /* 빠른 실행 — 색 배너 대신 같은 모양의 3열 타일 6칸으로 한 화면에 정돈 */
    var studyN = studyPool().length;
    var flashN = flashPool('all').length;
    html += '<div class="qgrid">';
    if (studyN) {
      html += '<button class="studycard tile" data-act="open-study">' +
        '<span class="tile-i" aria-hidden="true">' + TILE_IC.study + '</span>' +
        '<b>랜덤 공부</b><span class="hc-s">' + fmtNum(studyN) + '문제</span></button>';
    }
    if (flashN) {
      html += '<button class="studycard flashcard tile" data-act="open-flash">' +
        '<span class="tile-i" aria-hidden="true">' + TILE_IC.flash + '</span>' +
        '<b>출퇴근 카드</b><span class="hc-s">' + fmtNum(flashN) + '장 · 타이머 없이</span></button>';
    }
    html += '<div class="hub2">' +
      '<button class="hubcard tile" data-act="open-notebook">' +
      '<span class="tile-i" aria-hidden="true">' + TILE_IC.bookmark + '</span>' +
      '<b>내 수첩</b><span class="hc-s">' + esc(i18nTpl('찜한 문제 {n}개', { n: notebookList().length })) +
      (weakList().length ? ' · ' + esc(i18nTpl('오답 {n}', { n: weakList().length })) : '') + '</span></button>' +
      '<button class="hubcard tile" data-act="open-tier">' +
      '<span class="tile-i" aria-hidden="true">' + TILE_IC.tier + '</span>' +
      '<b>실력 티어</b><span class="hc-s">' + (tNow.placed
        ? esc(i18nTpl(tCur.name)) + (tierMaxed() ? ' · ' + esc(i18nTpl('최고')) : ' · XP ' + tierGauge() + '%' + (canPromo() ? ' · ' + esc(i18nTpl('승급전')) : ''))
        : '5문제 배치고사') + '</span></button>' +
      '</div>' +
      '<div class="dash2">' +
      '<button class="dashcard tile duelhub" data-act="duel-create">' +
      '<span class="tile-i" aria-hidden="true">' + TILE_IC.duel + '</span>' +
      '<b>1:1 현장 맞짱</b><span class="hc-s">' +
      (duelN ? drec.w + '승 ' + drec.l + '패' : '5문제 도전장') + '</span></button>' +
      '<button class="dashcard tile" data-act="open-sos">' +
      '<span class="tile-i" aria-hidden="true">' + TILE_IC.sos + '</span>' +
      '<b>현장 긴급 SOS</b><span class="hc-s">답변 대기 ' + openSosCount() + '건</span></button>' +
      '</div></div>';

    /* 아무도 못 푼 문제 — 홈의 유일한 '지금 열려 있는 도전' */
    var top = topUnsolved(null);
    if (top) {
      html += '<section class="sec"><div class="sec-head"><h2>아무도 못 푼 문제</h2><span class="more">미해결 ' + unsolvedTotal + '개 중 1문제</span></div>' +
        topBanner(top) + '</section>';
    }

    /* 열람권 만료 임박 — 전환 의도가 가장 높은 순간이라 홈 위쪽에 둔다 */
    var ep = expiringPass();
    if (ep) {
      html += '<button class="passwarn" data-act="tab" data-tab="ebook">' +
        '<span class="pw-i">⏳</span>' +
        '<span class="pw-t"><b>' + esc(roomOf(ep.roomId).name) + ' 심화 열람이 ' + fmtLeft(ep.left) + ' 뒤 잠깁니다</b>' +
        '<span>' + (state.passSpend > 0 ? '차액 ' : '') + fmtNum(upgradePrice()) + '원에 계속 보기</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    }

    /* 오답 복습 — 한 번 틀린 문제를 다시 풀어 보는 자리 (맞히면 복습 목록에서 빠짐) */
    var wrongs = wrongList();
    var waiting = srsWaitingCount();
    if (wrongs.length) {
      var wnext = wrongs.slice().sort(function (a, b) { return b.createdAt - a.createdAt; })[0];
      html += '<button class="reviewrow" data-act="review" data-pid="' + esc(wnext.id) + '">' +
        '<span class="fl">🔁</span>' +
        '<span class="sb"><b>틀린 문제 ' + wrongs.length + '개 다시 풀기</b>' +
        '<span>맞히면 사흘 뒤 한 번 더 · ' + (waiting ? '예약 ' + waiting + '개 대기 중 · ' : '') + '+' + REVIEW_POINT + 'P · 하루 ' + REVIEW_DAILY + '문제까지</span></span>' +
        '<span class="cnt">' + wrongs.length + '</span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    } else if (waiting) {
      html += '<button class="reviewrow" data-act="review-all-waiting" data-due="' + (SRS_IV[1] * 24) + '">' +
        '<span class="fl">🧠</span>' +
        '<span class="sb"><b>' + esc(i18nTpl('복습 예약 {n}개 대기 중', { n: waiting })) + '</b>' +
        '<span>잊을 때쯤 다시 나옵니다 — 오늘 틀린 문제는 내일, 맞힌 문제는 사흘 뒤에 복습돼요</span></span>' +
        '<span class="cnt">' + waiting + '</span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    }

    /* 오늘 성적을 한 줄 챌린지로 복사 — 퀴즈를 한 문제라도 맞힌 날에만 */
    var st = solveStats();
    if (st.n > 0) {
      html += '<button class="today-share" data-act="challenge-copy" data-pid="">' +
        '<span class="ts-i">📋</span>' +
        '<span class="ts-t"><b>' + statsLine() + '</b><span>결과 문구를 복사해 카톡에 붙여넣기</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    }

    var a = state.attend || { days: 0, passes: 0 };
    var toGo = (7 - (a.days % 7 || 7)) % 7;
    if (a.days % 7 === 0 && a.days > 0) toGo = 7;
    /* 자정 전후 첫 방문이 대기 상태면 — 오늘 방문이 버려진 게 아니라는 걸 보여 준다 */
    var pendToday = !!(a.pend && a.pend === todayKey());
    var streakHtml = '<button class="streakrow" data-act="tab" data-tab="points">' +
      '<span class="fl">🔥</span>' +
      '<span class="sb"><b>' + esc(i18nTpl('{n}일 연속 출석', { n: a.days })) + '</b>' +
      '<span>' + (a.passes > 0
        ? esc(i18nTpl('무료 열람권 {n}장 보유 · 유료 챕터 24시간', { n: a.passes }))
        : (toGo === 7 ? '오늘 달성! 내일부터 새로 시작' : esc(i18nTpl('{n}일 더 → 챕터 24시간 열람권', { n: toGo })))) +
        ((a.freezes || 0) > 0 ? ' · ' + esc(i18nTpl('보호권 {n}장', { n: a.freezes })) : '') + '</span>' +
      (pendToday ? '<span class="pexp">' + esc(i18nTpl('방문 확인 · 잠시 뒤 출석으로 인정돼요')) + '</span>' : '') + '</span>' +
      '<span class="sdots">' + [1,2,3,4,5,6,7].map(function (i) {
        return '<i class="' + (i <= ((a.days - 1) % 7) + 1 ? 'on' : '') + '"></i>';
      }).join('') + '</span>' +
      '</button>';

    html += '<section class="sec" id="roomsSec"><div class="sec-head"><h2>분야별 방</h2><span class="more" id="roomCount">' + roomCountText() + '</span></div>' +
      '<div class="room-filter">' +
      '<div class="catbar" role="tablist" aria-label="분야 카테고리">' +
      CATS.map(function (c) {
        return '<button class="catchip' + ((ui.roomCat || 'all') === c.id ? ' on' : '') + '" role="tab" aria-selected="' + ((ui.roomCat || 'all') === c.id ? 'true' : 'false') + '" data-act="room-cat" data-cat="' + c.id + '">' + esc(c.label) + '</button>';
      }).join('') +
      '</div>' +
      '<div class="searchbox"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>' +
      '<input id="roomSearch" type="search" inputmode="search" autocomplete="off" enterkeyhint="search" placeholder="분야 검색 · 예: 전기, 지게차, 세무" value="' + esc(ui.roomQuery || '') + '" aria-label="분야 검색">' +
      '<button class="sx" data-act="room-search-clear" aria-label="검색어 지우기"' + (ui.roomQuery ? '' : ' hidden') + '>✕</button></div>' +
      '</div>' +
      '<div id="roomListArea">' + roomListHtml() + '</div></section>';

    /* 출석 스트릭 — 방 목록 아래, 내 활동을 모아 두는 자리 */
    html += streakHtml;

    /* 이달의 현장 고수 — 수익·지분 대신 명예와 홍보 기록으로 출제 동기를 만든다 */
    var masters = monthMasters(5);
    if (masters.length) {
      html += '<section class="sec"><div class="sec-head"><h2>이달의 현장 고수</h2><span class="more">책 수록 · 방어 기록</span></div>' +
        '<div class="card masters">';
      masters.forEach(function (m, i) {
        html += '<div class="master-row' + (i === 0 ? ' top' : '') + '">' +
          '<span class="mr-n">' + (i + 1) + '</span>' +
          '<span class="mr-b"><b>' + esc(m.name) + authorBadges(m.name, m.promo, m.name) +
          (i === 0 ? '<span class="rk-badge ans">이달의 고수</span>' : '') + '</b>' +
          '<span class="mr-m">책 수록 ' + m.book + ' · 방어 ' + m.defenses + ' · 정답 ' + m.solves + ' · ' + m.roomCount + '개 분야</span>' +
          (m.promo ? '<span class="mr-p">' + esc(m.promo) + '</span>' : '') +
          '</span></div>';
      });
      html += '</div></section>';
    }

    html += '<section class="sec"><div class="sec-head"><h2>분야별 주간 랭킹</h2><span class="more">정답왕 1위</span></div>' +
      '<div class="card rankmini">';
    var rankRooms = filteredRooms().map(function (r) { return { r: r, res: rankFor(r.id, 'correct') }; })
      .filter(function (x) { return x.res.top[0]; })
      .sort(function (a, b) { return b.res.top[0].correct - a.res.top[0].correct; })
      .slice(0, 6);
    if (!rankRooms.length) html += '<div class="rkminirow"><span class="who">아직 이번 주 기록이 없어요. 첫 문제를 풀어 보세요.</span></div>';
    rankRooms.forEach(function (x) {
      var one = x.res.top[0];
      html += '<button class="rkminirow" data-act="open-room" data-room="' + x.r.id + '">' +
        '<span class="em">' + esc(x.r.emoji) + '</span>' +
        '<span class="nm">' + esc(x.r.name) + '</span>' +
        '<span class="who">' + esc(one.me ? i18nTpl('나') : one.name) + authorBadges(one.name, one.promo, one.name) + ' · ' + one.correct + '정답' +
        (one.promo ? ' · ' + esc(one.promo) : '') + '</span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    });
    html += '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>이번 주 편찬 현황</h2><span class="more" data-act="tab" data-tab="ebook">전체 보기</span></div>' +
      '<div class="card" style="padding:15px 16px">' +
      '<div class="stat-line"><span>검증을 통과한 문제</span><b>' + state.problems.filter(isBookProblem).length + '문항</b></div>' +
      '<div class="stat-line"><span>자동 공개 대기 중</span><b>' + state.problems.filter(function (p) { return isUnsolved(p) && !isModHidden(p); }).length + '문항</b></div>' +
      '<div class="stat-line"><span>내 출제 검증 대기</span><b>' + state.problems.filter(function (p) { return p.mine && p.useful < 2 && !isHidden(p); }).length + '문항</b></div>' +
      '</div></section>';

    /* 검색 유입용 공개 Q&A 아카이브 — 이미 정답이 검증된 문항만 모은 정적 페이지 */
    html += '<div class="seo-foot"><a href="guide/">📚 분야별 공개 Q&amp;A 아카이브</a>' +
      '<span>누구나 검색으로 볼 수 있는 정답 공개 문항 모음</span></div>';

    return html;
  }

  /* ================= 🏭 나만의 스마트 팩토리 ================= */
  /* 자동차 라인에서만 쓰는 로봇 역할 이름 — 실제 현장 호칭으로 보여 준다.
     다른 라인에서는 장비 이름(6축 로봇팔 N호)을 그대로 쓴다. */
  var WS_ROLE_CAR = {
    arm: '스팟 용접 로봇', arm2: 'CO2 아크 용접 로봇', arm3: '행거 핸들링 로봇',
    spray: '프라이머·실러 로봇', spray2: '컬러 스프레이 벨 로봇',
    asm: '글라스 석션 로봇', asm2: '휠 너트러너 로봇'
  };
  function wsItemKo(x) {
    if (!x) return '';
    return (wsLineDef().id === 'car' && WS_ROLE_CAR[x.id]) ? WS_ROLE_CAR[x.id] : x.name;
  }
  function wsItemName(x) {
    if (!x) return '';
    var ko = wsItemKo(x);
    return ko === x.name ? ko : i18nTpl(ko, {});
  }
  function wsState() {
    if (!state.workshop || typeof state.workshop !== 'object') state.workshop = { gear: {} };
    if (!state.workshop.gear || typeof state.workshop.gear !== 'object') state.workshop.gear = {};
    return state.workshop;
  }
  /* 라인 id는 정해진 4개만 — 저장값을 고쳐도 다른 장면이 열리지 않는다 */
  function wsLineOk(id) {
    id = String(id == null ? '' : id);
    for (var i = 0; i < WS_LINES.length; i++) if (WS_LINES[i].id === id) return id;
    return 'car';
  }
  function wsLineDef() {
    var id = wsLineOk(wsState().line);
    for (var i = 0; i < WS_LINES.length; i++) if (WS_LINES[i].id === id) return WS_LINES[i];
    return WS_LINES[0];
  }
  /* 공정 자리(body/paint/asm)의 이름·색은 지금 고른 라인을 따른다 */
  function wsZoneMeta(zid) {
    var idx = zid === 'body' ? 0 : (zid === 'paint' ? 1 : (zid === 'asm' ? 2 : -1));
    if (idx >= 0) return wsLineDef().zones[idx];
    for (var i = 0; i < WS_ZONES.length; i++) if (WS_ZONES[i].id === zid) return WS_ZONES[i];
    return WS_ZONES[0];
  }
  function wsZoneName(zid) { return i18nTpl(wsZoneMeta(zid).name, {}); }
  /* 3단계 줌 — 전체 라인 + 지금 라인의 공정 + 투입 도크 줌인 */
  function wsViews() {
    var L = wsLineDef();
    if (L.chapters) {
      var C = wsChapDef();
      var vs = [{ id: 'full', label: '전체 공장' }, { id: 'detail', label: '판넬 투입 도크' }];
      /* 차체 공장은 현장 리어플로워라인 메리지 존을 따로 보여 준다 */
      if (C.id === 'body') {
        vs.push({ id: 'pnl', label: '판넬 조립·RTU 이송(PNL ASSY)' });
        vs.push({ id: 'marry', label: '리어 메리지(프레임·판넬)' });
        vs.push({ id: 'side', label: '사이드 합류' });
      }
      return vs.concat(C.zones.map(function (z, i) {
        return { id: 'z' + (i + 1), label: z.name };
      }));
    }
    return [
      { id: 'full', label: '전체 라인' },
      { id: 'z1', label: L.zones[0].name },
      { id: 'z2', label: L.zones[1].name },
      { id: 'z3', label: L.zones[2].name }
    ];
  }
  function wsItem(id) {
    for (var i = 0; i < WS_ITEMS.length; i++) if (WS_ITEMS[i].id === id) return WS_ITEMS[i];
    return null;
  }
  function wsSlot(id) {
    for (var i = 0; i < WS_SLOTS.length; i++) if (WS_SLOTS[i].id === id) return WS_SLOTS[i];
    return null;
  }
  function wsZone(id) {
    for (var i = 0; i < WS_ZONES.length; i++) if (WS_ZONES[i].id === id) return WS_ZONES[i];
    return WS_ZONES[0];
  }
  function wsSlotLabel(sl) {
    if (!sl) return '';
    return sl.n ? i18nTpl(sl.label, { n: sl.n }) : i18nTpl(sl.label, {});
  }
  /* 이름 뒤 조사 — 한국어에서만 쓴다(다른 언어는 i18nTpl 틀이 처리) */
  function wsJosa(n) {
    var c = n ? n.charCodeAt(n.length - 1) : 0;
    if (c < 0xAC00 || c > 0xD7A3) return '을(를)';
    return (c - 0xAC00) % 28 ? '을' : '를';
  }
  /* 사전에 있는 이름·자리 이름을 그 언어로 */
  function wsTrText(v) {
    if (isKO()) return v;
    initUiDict();
    var t = UI_DICT[v];
    return (typeof t === 'string' && t) ? t : v;
  }
  /* 해금 판정 — 모두 실제 기록에서 센다 */
  function wsTotalSolved() {
    var n = 0;
    state.problems.forEach(function (p) { if (state.solved[p.id]) n++; });
    return n;
  }
  function wsRoomSolved(rid) {
    var n = 0;
    state.problems.forEach(function (p) { if (p.roomId === rid && state.solved[p.id]) n++; });
    return n;
  }
  function wsDailyDone() {
    return state.ledger.some(function (e) { return e.kind === 'daily' && e.status !== 'rejected'; });
  }
  function wsDuelDone() {
    var d = state.duelRec || {};
    if ((d.w || 0) + (d.d || 0) + (d.l || 0) > 0) return true;
    return !!wsState().duel;
  }
  function wsCondState(c) {
    /* 🔓 제작자 전체 열람 — 로봇 7대·설비 14종을 전부 해금 상태로 본다.
       저장값은 '어디에 무엇을 놓았는지'뿐이라, 끄면 원래 해금 조건대로 돌아간다. */
    if (OWNER) return { on: true, now: (c && (c.k === 'total' || c.k === 'room')) ? c.n : 0, need: (c && (c.k === 'total' || c.k === 'room')) ? c.n : 0 };
    if (!c || c.k === 'base') return { on: true, now: 0, need: 0 };
    if (c.k === 'total') return { on: wsTotalSolved() >= c.n, now: wsTotalSolved(), need: c.n };
    if (c.k === 'room') return { on: wsRoomSolved(c.rid) >= c.n, now: wsRoomSolved(c.rid), need: c.n };
    if (c.k === 'daily') return { on: wsDailyDone(), now: 0, need: 0 };
    if (c.k === 'duel') return { on: wsDuelDone(), now: 0, need: 0 };
    return { on: false, now: 0, need: 0 };
  }
  function wsCondText(c, short) {
    if (!c || c.k === 'base') return short ? i18nTpl('기본', {}) : i18nTpl('기본으로 열려 있어요', {});
    if (c.k === 'total') return short
      ? i18nTpl('총 {n}문제', { n: c.n })
      : i18nTpl('총 {n}문제를 풀면 해금돼요', { n: c.n });
    if (c.k === 'room') return short
      ? i18nTpl('{l} {n}문제', { l: wsTrText(c.label), n: c.n })
      : i18nTpl('{l} 방에서 {n}문제를 풀면 해금돼요', { l: wsTrText(c.label), n: c.n });
    if (c.k === 'daily') return short ? i18nTpl('오늘 5문제 완주', {}) : i18nTpl('오늘의 5문제를 한 번 완주하면 해금돼요', {});
    if (c.k === 'duel') return short ? i18nTpl('맞짱 1승·참여', {}) : i18nTpl('1:1 맞짱에서 이기거나 도전장을 보내면 해금돼요', {});
    return '';
  }
  /* 이 자리에 놓인 설비 id — 잠긴 설비(저장값 변조)는 없는 것으로 친다 */
  function wsEquippedId(slot) {
    var id = wsState().gear[slot];
    var it = id ? wsItem(id) : null;
    if (!it || it.slot !== slot) return '';
    return wsCondState(it.cond).on ? it.id : '';
  }
  function wsEquipped() {
    var out = [];
    WS_SLOTS.forEach(function (s) {
      var id = wsEquippedId(s.id);
      if (id) out.push(wsItem(id));
    });
    return out;
  }
  function wsRobots() {
    return wsEquipped().filter(function (x) { return !!WS_ROBOT[x.id]; }).length;
  }
  function wsSummary() {
    var list = wsEquipped(), robots = wsRobots();
    return {
      items: list, count: list.length, robots: robots, name: '스마트 팩토리',
      text: i18nTpl('스마트 팩토리', {}) + ' · ' + i18nTpl('로봇 {a}대 · 설비 {b}종', { a: robots, b: list.length - robots })
    };
  }
  /* 공유 문구용 한 줄 */
  function wsLine() {
    var w = wsSummary(), robots = w.robots;
    return i18nTpl('스마트 팩토리 · 로봇 {n}대 · 설비 {m}종', { n: robots, m: w.count - robots });
  }
  function wsNextGoal() {
    var best = null;
    WS_ITEMS.forEach(function (x) {
      var st = wsCondState(x.cond);
      if (st.on) return;
      var left = (x.cond.k === 'total' || x.cond.k === 'room') ? (x.cond.n - st.now) : 99;
      if (!best || left < best.left) best = { name: x.name, left: left, cond: x.cond, zone: x.zone };
    });
    return best;
  }

  /* ---------- 자동차 공장 챕터 UI ---------- */
  function wsChapTabsHtml() {
    return '<div class="ws3-chaps" role="tablist" aria-label="' + esc(i18nTpl('공장 챕터', {})) + '">' +
      WS_CHAPS.map(function (c) {
        var st = wsChapOn(c), on = c.id === wsChapDef().id;
        var sub = st.on ? i18nTpl(c.sub, { n: c.robots || 0 }) : i18nTpl('{n}문제를 풀면 열려요', { n: st.need });
        return '<button class="ws3-chap' + (on ? ' on' : '') + (st.on ? '' : ' locked') + '" data-act="ws-chap" data-chap="' + c.id + '"' +
          ' role="tab" aria-selected="' + (on ? 'true' : 'false') + '">' +
          '<span class="wc-em" aria-hidden="true">' + (st.on ? c.emoji : '🔒') + '</span>' +
          '<span class="wc-t"><b>' + esc(i18nTpl(c.name, {})) + '</b><i>' + esc(sub) + '</i></span></button>';
      }).join('') + '</div>';
  }
  function wsLookHtml() {
    var th = wsTheme(), env = wsEnv();
    return '<div class="ws3-look">' +
      '<span class="wl-k">' + esc(i18nTpl('로봇 도색', {})) + '</span>' +
      '<div class="wl-row">' + WS_ROBOT_THEMES.map(function (t) {
        var st = wsCondState(t.cond), on = t.id === th.id;
        return '<button class="wl-sw' + (on ? ' on' : '') + (st.on ? '' : ' lock') + '" data-act="ws-look-robot" data-theme="' + t.id + '"' +
          ' style="--sw:' + t.color + '" aria-label="' + esc(i18nTpl(t.name, {})) + '"><i></i></button>';
      }).join('') + '</div>' +
      '<span class="wl-k">' + esc(i18nTpl('조명', {})) + '</span>' +
      '<div class="wl-row">' + WS_ENVS.map(function (e) {
        var st = wsCondState(e.cond), on = e.id === env.id;
        return '<button class="wl-env' + (on ? ' on' : '') + (st.on ? '' : ' lock') + '" data-act="ws-look-env" data-env="' + e.id + '">' +
          '<span aria-hidden="true">' + (st.on ? e.emoji : '🔒') + '</span>' + esc(i18nTpl(e.name, {})) + '</button>';
      }).join('') + '</div>' +
      '</div>';
  }

  /* ---------- 3D 무대 (canvas는 화면을 다시 그려도 살아 있게 보관한다) ---------- */
  var WS3 = {
    canvas: null, ctl: null, mode: 'auto', view: 'full', tipTimer: 0,
    alarmTimer: 0, trouble: null, trWrong: null, trWin: false,
    walk: false, near: null, hintT: 0
  };
  function wsChapOk(id) {
    id = String(id == null ? '' : id);
    for (var i = 0; i < WS_CHAPS.length; i++) if (WS_CHAPS[i].id === id) return id;
    return 'body';
  }
  function wsChapDef() {
    var id = wsChapOk(wsState().chapter);
    for (var i = 0; i < WS_CHAPS.length; i++) if (WS_CHAPS[i].id === id) return WS_CHAPS[i];
    return WS_CHAPS[0];
  }
  function wsChapOn(c) {
    if (OWNER) return { on: true, now: 0, need: 0 };
    if (!c || !c.cond || c.cond.k === 'base') return { on: true, now: 0, need: 0 };
    var now = wsTotalSolved();
    return { on: now >= c.cond.n, now: now, need: c.cond.n };
  }
  function wsBuilt() {
    var b = parseInt(wsState().built, 10);
    if (!(b >= 1)) b = 1;
    return Math.min(5, Math.max(1, b));
  }
  function wsBiwCondOn(L) {
    if (OWNER) return { on: true, now: 0, need: 0 };
    if (!L || !L.cond || L.cond.k === 'base') return { on: true, now: 0, need: 0 };
    var now = wsTotalSolved();
    return { on: now >= L.cond.n, now: now, need: L.cond.n };
  }
  function wsBiwRobots() {
    var n = 0, b = wsBuilt();
    for (var i = 0; i < b && i < WS_BIW_LINES.length; i++) n += WS_BIW_LINES[i].robots;
    return n;
  }
  function wsBiwHtml() {
    var b = wsBuilt(), html = '';
    html += '<div class="ws-biws"><div class="wsb-head"><b>' + esc(i18nTpl('차체 라인 설치', {})) + '</b>' +
      '<span>' + esc(i18nTpl('{a}/{b} 설치 · 로봇 {c}대', { a: b, b: 5, c: wsBiwRobots() })) + '</span></div><div class="wsb-list">';
    WS_BIW_LINES.forEach(function (L, i) {
      var done = i < b, next = i === b;
      var st = wsBiwCondOn(L);
      var cls = done ? ' done' : (next && st.on ? ' next' : ' lock');
      html += '<div class="wsb-row' + cls + '">' +
        '<span class="wsb-em" aria-hidden="true">' + (done ? L.emoji : (next && st.on ? '🔧' : '🔒')) + '</span>' +
        '<span class="wsb-t"><b>' + esc(i18nTpl(L.name, {})) + '</b><i>' + esc(i18nTpl(L.sub, {})) + '</i></span>';
      if (done) html += '<span class="wsb-s">' + esc(i18nTpl('설치됨', {})) + ' · ' + L.robots + '</span>';
      else if (next && st.on) html += '<button class="wsb-b" data-act="ws-build" data-line="' + L.id + '">' + esc(i18nTpl('설치', {})) + '</button>';
      else if (next) html += '<span class="wsb-s">' + esc(i18nTpl('{n}문제', { n: st.need })) + ' · ' + st.now + '/' + st.need + '</span>';
      else html += '<span class="wsb-s">' + esc(i18nTpl('대기', {})) + '</span>';
      html += '</div>';
    });
    html += '</div></div>';
    return html;
  }
  function wsLookOk(l) {
    l = (l && typeof l === 'object') ? l : {};
    var r = 'orange', e = 'day', i;
    for (i = 0; i < WS_ROBOT_THEMES.length; i++) if (WS_ROBOT_THEMES[i].id === l.robot) r = l.robot;
    if (l.env === 'night') e = 'night';
    return { robot: r, env: e };
  }
  function wsLook() {
    var s = wsState();
    if (!s.look || typeof s.look !== 'object') s.look = wsLookOk(null);
    return s.look;
  }
  function wsTheme() {
    var id = wsLook().robot;
    for (var i = 0; i < WS_ROBOT_THEMES.length; i++) if (WS_ROBOT_THEMES[i].id === id) return WS_ROBOT_THEMES[i];
    return WS_ROBOT_THEMES[0];
  }
  function wsEnv() { return wsLook().env === 'night' ? WS_ENVS[1] : WS_ENVS[0]; }
  /* 퀴즈 진행도에 따른 가동 로봇 비율 — 제작자 모드는 항상 100% */
  function wsLineFrac() {
    if (OWNER) return 1;
    var n = wsTotalSolved(), steps = [0, 15, 40, 80, 150], fr = [0.55, 0.68, 0.8, 0.9, 1], k = 0;
    for (var i = 0; i < steps.length; i++) if (n >= steps[i]) k = i;
    return fr[k];
  }
  function ws3ApplyLook() {
    if (!WS3.ctl) return;
    WS3.ctl.setLook({ robot: wsTheme().color, env: wsEnv().id });
    WS3.ctl.setActiveFrac(wsLineFrac());
  }
  function ws3HudStats() {
    var el = document.getElementById('ws3-hud');
    if (!el) return;
    var s = null;
    try { s = (WS3.ctl && WS3.ctl.stats) ? WS3.ctl.stats() : null; } catch (e) { s = null; }
    if (!s || !s.robots) { el.hidden = true; return; }
    el.hidden = false;
    var jph = Math.max(1, Math.round(s.active * 0.236));
    var rate = Math.round(s.active / s.robots * 1000) / 10;
    el.innerHTML = '<span class="wh"><b>' + s.active + '</b><i>/' + s.robots + '</i> ' + esc(i18nTpl('가동', {})) + '</span>' +
      '<span class="wh">JPH <b>' + jph + '</b></span>' +
      '<span class="wh">' + esc(i18nTpl('가동률', {})) + ' <b>' + rate + '%</b></span>' +
      (s.workers ? '<span class="wh">👷 <b>' + s.workers + '</b></span>' : '');
  }

  /* ---------- 보전 출동 알람 ---------- */
  function wsTroublePick(cell) {
    var rooms = (cell && cell.rooms) || [];
    function ok(p) { return p && p.question && Array.isArray(p.options) && p.options.length >= 2 && p.answer != null; }
    var pool = state.problems.filter(function (p) { return ok(p) && rooms.indexOf(p.roomId) >= 0; });
    if (!pool.length) pool = state.problems.filter(ok);
    var KEY = /(원인|조치|대책|해결|점검|확인|고장|알람|이상|불량|대응|복구|세팅|보정)/;
    var pref = pool.filter(function (p) { return KEY.test(p.question); });
    if (pref.length) pool = pref;
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }
  function wsTroubleStart(force, cellId) {
    var ctl = WS3.ctl;
    if (!ctl || !ctl.cells) return false;
    var cells = [];
    try { cells = ctl.cells() || []; } catch (e) { cells = []; }
    if (!cells.length) return false;
    var cell = null, ci;
    if (cellId) for (ci = 0; ci < cells.length; ci++) if (cells[ci].id === cellId) cell = cells[ci];
    if (!cell) cell = cells[Math.floor(Math.random() * cells.length)];
    WS3.trouble = { cell: cell.id, name: cell.name, q: wsTroublePick(cell) };
    WS3.trWrong = null; WS3.trWin = false;
    try { ctl.trouble(cell.id); } catch (e) { }
    ws3Hud();
    return true;
  }
  function wsTroubleOpen() {
    if (!WS3.trouble) { if (!wsTroubleStart(true)) return; }
    ui.wsTrouble = 1;
    renderOverlay();
  }
  function wsTroubleSheet() {
    var T = WS3.trouble;
    if (!T) return '';
    var q = T.q;
    var html = '<div class="sheet-wrap" data-act="ws-tr-close"><div class="sheet ws-tr" data-stop="1" role="dialog" aria-modal="true">' +
      '<div class="tr-top"><span class="tr-beacon" aria-hidden="true">🚨</span>' +
      '<span class="tr-t"><b>' + esc(i18nTpl('보전 긴급 호출', {})) + '</b><span>' + esc(T.name || '') + '</span></span></div>' +
      '<p class="tr-msg">' + esc(i18nTpl('지금 {a}에 트러블이 발생해 보전이 출동했습니다. 어떻게 해결할까요?', { a: T.name || '' })) + '</p>';
    if (q) {
      html += '<div class="tr-q">' + esc(q.question) + '</div>';
      (q.options || []).forEach(function (o, i) {
        var cls = '';
        if (WS3.trWin) cls = (i === q.answer ? ' right' : ' dim');
        else if (WS3.trWrong != null) cls = (i === q.answer ? ' right' : (i === WS3.trWrong ? ' wrong' : ' dim'));
        html += '<button class="tr-opt' + cls + '" data-act="ws-tr-answer" data-i="' + i + '"' +
          ((WS3.trWin || WS3.trWrong != null) ? ' disabled' : '') + '>' +
          '<span class="tr-i">' + (i + 1) + '</span><span class="tr-o">' + esc(o) + '</span></button>';
      });
    }
    if (WS3.trWin) {
      html += '<div class="tr-ok"><b>✅ ' + esc(i18nTpl('보전 조치 완료 · 라인 재가동', {})) + '</b>' +
        '<span>' + esc(i18nTpl('정답입니다. 보전팀이 조치하고 라인을 다시 돌립니다.', {})) + '</span>' +
        (q && q.explain ? '<em>' + esc(q.explain) + '</em>' : '') + '</div>' +
        '<button class="btn block" data-act="ws-tr-close">' + esc(i18nTpl('닫기', {})) + '</button>';
    } else if (WS3.trWrong != null) {
      html += '<div class="tr-ng"><b>' + esc(i18nTpl('아쉬워요. 정답은 {a}입니다.', { a: q ? q.options[q.answer] : '' })) + '</b>' +
        (q && q.explain ? '<em>' + esc(q.explain) + '</em>' : '') + '</div>' +
        '<button class="btn block" data-act="ws-tr-again">' + esc(i18nTpl('다른 문제로 다시', {})) + '</button>' +
        '<button class="btn sec block" data-act="ws-tr-close">' + esc(i18nTpl('닫기', {})) + '</button>';
    } else {
      html += '<button class="btn sec block" data-act="ws-tr-close">' + esc(i18nTpl('닫기', {})) + '</button>';
    }
    html += '</div></div>';
    return html;
  }

  var WS_MODES = [
    { id: 'auto', en: 'AUTO', ko: '정상가동' },
    { id: 'alarm', en: 'ALARM', ko: '알람' },
    { id: 'teach', en: 'TEACH', ko: '교시' }
  ];
  function ws3Gear() {
    var g = {};
    WS_SLOTS.forEach(function (s) { var id = wsEquippedId(s.id); if (id) g[s.id] = id; });
    return g;
  }
  /* ---------- 걷어다니기: 가상 스틱 · 가까운 공정 카드 ---------- */
  function ws3Near(n) {
    WS3.near = n || null;
    var el = document.getElementById('ws3-near');
    var nm = document.getElementById('ws3-near-name');
    if (!el || !nm) return;
    /* 가까운 공정이 없어도 필은 남는다 — 지금 서 있는 라인 이름을 보여 준다 */
    var vname = '';
    try { var vs = wsViews(); var cur = vs.filter(function (v) { return v.id === WS3.view; })[0]; vname = cur ? i18nTpl(cur.label, {}) : ''; } catch (e) { }
    nm.textContent = (n && n.name) || vname || wsLineDef().name || 'LINE';
    el.classList.toggle('off', !n);
    var bs = el.querySelectorAll('.wp-b:not(.exit)');
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('dim', !n);
  }
  function ws3Walk(on) {
    WS3.walk = !!on;
    if (WS3.ctl && WS3.ctl.setWalk) { try { WS3.ctl.setWalk(WS3.walk); } catch (e) { } }
    var stg = document.querySelector('.ws3-stage');
    if (stg) {
      stg.classList.toggle('walking', WS3.walk);
      /* 걸어다닐 때는 무대를 화면 가득 펼친다 — 조이스틱이 탭바에 가리지 않게 */
      if (WS3.walk) {
        WS3.wasBig = stg.classList.contains('big');
        stg.classList.add('big');
        document.body.classList.add('ws3-big');
      } else if (!WS3.wasBig) {
        stg.classList.remove('big');
        document.body.classList.remove('ws3-big');
      }
      WS3.wasBig = false;
    }
    var ov = document.getElementById('ws3-walk');
    if (ov) ov.hidden = !WS3.walk;
    var btn = document.querySelector('.ws3-walkb');
    if (btn) {
      btn.classList.toggle('on', WS3.walk);
      btn.setAttribute('aria-pressed', WS3.walk ? 'true' : 'false');
      var lab = btn.querySelector('.wk-t');
      if (lab) lab.textContent = i18nTpl(WS3.walk ? '걸어다니기 종료' : '걸어다니기', {});
    }
    ws3Near(WS3.walk ? WS3.near : null);
    var hint = document.getElementById('ws3-hint');
    if (hint) {
      if (WS3.walk) {
        hint.hidden = false;
        clearTimeout(WS3.hintT);
        WS3.hintT = setTimeout(function () { if (hint) hint.hidden = true; }, 4200);
      } else hint.hidden = true;
    }
    ws3BindStick();
    if (WS3.ctl && WS3.ctl.resize) setTimeout(function () { try { WS3.ctl.resize(); } catch (e) { } }, 40);
  }
  function ws3BindStick() {
    var el = document.getElementById('ws3-stick');
    if (!el || el.__bound) return;
    el.__bound = 1;
    var knob = el.querySelector('i');
    var pid = null;
    function setFrom(e) {
      var r = el.getBoundingClientRect();
      var dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      var dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      var m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      if (knob) knob.style.transform = 'translate(' + (dx * 30).toFixed(1) + 'px,' + (dy * 30).toFixed(1) + 'px)';
      if (WS3.ctl && WS3.ctl.walkInput) WS3.ctl.walkInput(dx, dy);
    }
    el.addEventListener('pointerdown', function (e) {
      pid = e.pointerId;
      try { el.setPointerCapture(pid); } catch (err) { }
      setFrom(e);
      e.preventDefault();
    });
    el.addEventListener('pointermove', function (e) {
      if (pid !== e.pointerId) return;
      setFrom(e);
      e.preventDefault();
    });
    function end(e) {
      if (pid !== e.pointerId) return;
      pid = null;
      if (knob) knob.style.transform = '';
      if (WS3.ctl && WS3.ctl.walkInput) WS3.ctl.walkInput(0, 0);
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  function ws3Mount() {
    var host = document.getElementById('ws3d-host');
    if (!host) { ws3Pause(); return; }
    if (!window.FQB3D || !window.FQB3D.ok) { ws3Fallback(host); return; }
    if (!WS3.canvas) {
      var cv = document.createElement('canvas');
      cv.className = 'ws3-canvas';
      cv.setAttribute('aria-label', i18nTpl('3D 스마트 팩토리', {}));
      WS3.canvas = cv;
      WS3.ctl = window.FQB3D.mount(cv, {
        gear: ws3Gear(), mode: WS3.mode, line: wsLineDef().id,
        chapter: wsChapDef().id,
        built: wsBuilt(),
        look: { robot: wsTheme().color, env: wsEnv().id, activeFrac: wsLineFrac() },
        onItem: function (id) { ws3Tip(id); },
        onSlot: function (slot) { wsOpenSheet(slot); },
        onTrouble: function () { wsTroubleOpen(); },
        onNear: function (n) { ws3Near(n); },
        onWalk: function (on) { WS3.walk = !!on; }
      });
      if (!WS3.ctl) { WS3.canvas = null; ws3Fallback(host); return; }
    }
    window.__ws3 = WS3.ctl;
    host.appendChild(WS3.canvas);
    if (WS3.ctl.line && WS3.ctl.line() !== wsLineDef().id) WS3.ctl.setLine(wsLineDef().id);
    if (WS3.ctl.chapter && WS3.ctl.chapter() !== wsChapDef().id) WS3.ctl.setChapter(wsChapDef().id);
    if (WS3.ctl.built && WS3.ctl.built() !== wsBuilt()) WS3.ctl.setBuilt(wsBuilt());
    WS3.ctl.setGear(ws3Gear());
    ws3ApplyLook();
    WS3.ctl.setMode(WS3.mode);
    if (WS3.view && WS3.ctl.view) WS3.ctl.view(WS3.view);
    WS3.ctl.resize();
    WS3.ctl.resume();
    if (WS3.walk && WS3.ctl.setWalk) WS3.ctl.setWalk(true);
    ws3BindStick();
    ws3Hud();
    ws3ArmAlarm();
  }
  /* 가동 중 알람은 저절로 한 번씩 — 보전이 뛰어가는 걸 볼 수 있게 */
  function ws3ArmAlarm() {
    if (WS3.alarmTimer) clearInterval(WS3.alarmTimer);
    WS3.alarmTimer = setInterval(function () {
      if (!WS3.ctl || document.hidden || WS3.trouble) return;
      if (!WS3.ctl.isRunning || !WS3.ctl.isRunning()) return;
      wsTroubleStart(false);
    }, 55000);
  }
  function ws3Pause() {
    if (WS3.ctl) WS3.ctl.pause();
    if (WS3.alarmTimer) { clearInterval(WS3.alarmTimer); WS3.alarmTimer = 0; }
  }
  function ws3HudSave() { if (WS3.ctl) WS3.ctl.setMode(WS3.mode); }
  function ws3Fallback(host) {
    var list = wsEquipped();
    host.innerHTML = '<div class="ws3-fb"><span class="ws3-fb-i">🏭</span><p>' +
      esc(i18nTpl('3D 화면을 열 수 없어 간단 보기로 보여드려요.', {})) + '</p>' +
      '<div class="ws3-fb-row">' + WS_ZONES.map(function (z) {
        var n = list.filter(function (x) { return x.zone === z.id; }).length;
        return '<span>' + wsZoneMeta(z.id).emoji + ' ' + esc(wsZoneName(z.id)) + ' ' + n + '</span>';
      }).join('') + '</div></div>';
  }
  function wsStatusText() {
    var n = wsRobots();
    if (WS3.mode === 'alarm') return i18nTpl('알람 정지', {});
    if (WS3.mode === 'teach') return i18nTpl('교시 중', {});
    return i18nTpl('가동 중 · 로봇 {n}대', { n: n });
  }
  function ws3Hud() {
    var stage = document.querySelector('.ws3-stage');
    if (!stage) return;
    /* 모드 줄은 다시 그려 상태가 확실히 남게 한다 */
    var modesEl = document.querySelector('.ws3-modes');
    if (modesEl) {
      modesEl.innerHTML = WS_MODES.map(function (m) {
        return '<button class="ws3-mode' + (WS3.mode === m.id ? ' on' : '') + ' m-' + m.id + '" data-act="ws-mode" data-mode="' + m.id + '">' +
          '<b>' + m.en + '</b><i>' + esc(i18nTpl(m.ko, {})) + '</i></button>';
      }).join('');
    }
    var i, vs = document.querySelectorAll('.ws3-viewbtn');
    for (i = 0; i < vs.length; i++) vs[i].classList.toggle('on', vs[i].getAttribute('data-view') === WS3.view);
    stage.classList.toggle('is-alarm', WS3.mode === 'alarm');
    stage.classList.toggle('is-teach', WS3.mode === 'teach');
    var st = document.getElementById('ws3-status');
    if (st) {
      st.className = 'ws3-status ' + WS3.mode;
      st.innerHTML = '<i class="dot"></i>' + esc(wsStatusText());
    }
    ws3HudStats();
  }
  function ws3Tip(id) {
    var it = wsItem(id);
    var el = document.getElementById('ws3-tip');
    if (!it || !el) return;
    var z = wsZone(it.zone);
    el.innerHTML = '<span class="wt-em">' + it.emoji + '</span><span class="wt-tx"><b>' + esc(wsItemName(it)) + '</b>' +
      '<span>' + esc(wsZoneName(it.zone)) + ' · ' + esc(WS_GRADE[it.grade]) + ' · ' + esc(wsStatusText()) + '</span></span>' +
      '<button class="wt-x" data-act="ws-tip-close" aria-label="' + esc(i18nTpl('닫기', {})) + '">×</button>';
    el.hidden = false;
    if (WS3.tipTimer) clearTimeout(WS3.tipTimer);
    WS3.tipTimer = setTimeout(function () {
      var e = document.getElementById('ws3-tip');
      if (e) e.hidden = true;
    }, 4600);
  }
  function ws3Snap() {
    try {
      return (window.FQB3D && window.FQB3D.ok)
        ? window.FQB3D.snapshot(ws3Gear(), WS3.mode, wsLineDef().id, wsChapDef().id, { robot: wsTheme().color, env: wsEnv().id }, wsBuilt())
        : '';
    } catch (e) { return ''; }
  }
  /* 티어 화면 카드 그림 — 화면이 먼저 뜨고, 그림은 조금 뒤에 채운다 */
  function ws3CardArt() {
    var box = document.getElementById('ws-card-art');
    if (!box) return;
    var url = ws3Snap();
    box.innerHTML = url ? '<img src="' + url + '" alt="">' : '<span class="ws-card-fb">🏭</span>';
  }
  /* 방금 놓은 설비가 눈에 들어오게 */
  function wsReveal(slot) {
    if (WS3.ctl) WS3.ctl.pop(slot);
  }

  function wsItemCard(x) {
    var st = wsCondState(x.cond), on = st.on, eq = wsEquippedId(x.slot) === x.id;
    var sub = eq ? i18nTpl('배치됨', {}) : (on ? i18nTpl('눌러서 놓기', {}) : '🔒 ' + wsCondText(x.cond, true) + (st.need ? ' · ' + st.now + '/' + st.need : ''));
    return '<button class="witem g-' + x.grade + (on ? '' : ' locked') + (eq ? ' on' : '') + '" data-act="ws-pick" data-item="' + x.id + '">' +
      '<span class="witem-art"><span class="witem-em">' + x.emoji + '</span><span class="witem-g">' + esc(WS_GRADE[x.grade]) + '</span></span>' +
      '<b>' + esc(wsItemName(x)) + '</b><span class="witem-s">' + esc(sub) + '</span></button>';
  }

  function viewWorkshop() {
    var list = wsEquipped();
    var gearN = list.length, robotN = wsRobots();
    var onN = WS_ITEMS.filter(function (x) { return wsCondState(x.cond).on; }).length;
    var wrongs = wrongList();
    var wk = weekReport();
    var html = ownerBar('자동차·반도체·배터리·전력 4개 산업 라인 · 로봇 7대 · 설비 21종 전부 해금 · 자유롭게 배치해 보세요');

    html += '<section class="ws3-hero">' +
      '<div class="ws3-head"><span class="ws3-k">🏭 ' + esc(i18nTpl('스마트 팩토리', {})) + '</span>' +
      '<span class="ws3-c">' + esc(i18nTpl('로봇 {a}대 · 설비 {b}종', { a: robotN, b: gearN - robotN })) + '</span></div>' +
      '<div class="ws3-lines" role="tablist" aria-label="' + esc(i18nTpl('산업 라인 선택', {})) + '">' +
      WS_LINES.map(function (L) {
        var on = L.id === wsLineDef().id;
        return '<button class="ws3-line' + (on ? ' on' : '') + '" data-act="ws-line" data-line="' + L.id + '"' +
          ' role="tab" aria-selected="' + (on ? 'true' : 'false') + '">' +
          '<span class="wl-em" aria-hidden="true">' + L.emoji + '</span>' +
          '<b>' + esc(i18nTpl(L.short, {})) + '</b></button>';
      }).join('') + '</div>' +
      (wsLineDef().id === 'car' ? wsChapTabsHtml() : '') +
      (wsLineDef().id === 'car' && wsChapDef().id === 'body' ? wsBiwHtml() : '') +
      '<div class="ws-hint">👆 ' + esc(i18nTpl('라인을 고르고 공정 버튼으로 확대해 보세요 · 손가락으로 돌려 볼 수 있어요', {})) + '</div>' +
      '<div class="ws3-stage' + (WS3.walk ? ' walking' : '') + '">' +
      '<div class="ws3-host" id="ws3d-host"></div>' +
      '<button class="ws3-walkb' + (WS3.walk ? ' on' : '') + '" data-act="ws-walk" aria-pressed="' + (WS3.walk ? 'true' : 'false') + '">' +
      '<span aria-hidden="true">🚶</span><span class="wk-t">' + esc(i18nTpl(WS3.walk ? '걸어다니기 종료' : '걸어다니기', {})) + '</span></button>' +
      '<div class="ws3-hud" id="ws3-hud" hidden></div>' +
      '<div class="ws3-status auto" id="ws3-status"><i class="dot"></i>' + esc(wsStatusText()) + '</div>' +
      '<div class="ws3-tools">' +
      '<button class="ws3-tool" data-dir="in" data-act="ws-zoom" aria-label="' + esc(i18nTpl('확대', {})) + '">＋</button>' +
      '<button class="ws3-tool" data-act="ws-zoom" data-dir="out" aria-label="' + esc(i18nTpl('축소', {})) + '">－</button>' +
      '<button class="ws3-tool" data-act="ws-reset" aria-label="' + esc(i18nTpl('시점 초기화', {})) + '">⟲</button>' +
      '<button class="ws3-tool" data-act="ws-big" aria-label="' + esc(i18nTpl('확대 보기', {})) + '">⤢</button>' +
      '</div>' +
      '<div class="ws3-views">' + wsViews().map(function (v) {
        return '<button class="ws3-viewbtn' + (WS3.view === v.id ? ' on' : '') + '" data-act="ws-view" data-view="' + v.id + '">' + esc(i18nTpl(v.label, {})) + '</button>';
      }).join('') + '</div>' +
      '<div class="ws3-tip" id="ws3-tip" hidden></div>' +
      '<div class="ws3-walk" id="ws3-walk"' + (WS3.walk ? '' : ' hidden') + '>' +
      '<div class="wkw-stick" id="ws3-stick" role="application" aria-label="' + esc(i18nTpl('이동 조이스틱', {})) + '"><i></i></div>' +
      /* 한 줄 플로팅 필 — 공정명 + 점검·알람 아이콘 + 나가기. 화면을 가리지 않는다 */
      '<div class="wkw-pill" id="ws3-near">' +
      '<i class="wp-dot" aria-hidden="true"></i>' +
      '<b id="ws3-near-name"></b>' +
      '<button class="wp-b" data-act="ws-near-check" aria-label="' + esc(i18nTpl('점검', {})) + '" title="' + esc(i18nTpl('점검', {})) + '">🔧</button>' +
      '<button class="wp-b alarm" data-act="ws-near-alarm" aria-label="' + esc(i18nTpl('알람 해결', {})) + '" title="' + esc(i18nTpl('알람 해결', {})) + '">🚨</button>' +
      '<button class="wp-b exit" data-act="ws-walk" aria-label="' + esc(i18nTpl('걸어다니기 종료', {})) + '" title="' + esc(i18nTpl('걸어다니기 종료', {})) + '">✕</button>' +
      '</div>' +
      '<span class="wkw-hint" id="ws3-hint">' + esc(i18nTpl('가상 스틱으로 걸어 다녀요 · 화면을 끌면 시야가 돌아가요', {})) + '</span>' +
      '</div>' +
      '</div>' +
      '<div class="ws3-modes">' + WS_MODES.map(function (m) {
        return '<button class="ws3-mode' + (WS3.mode === m.id ? ' on' : '') + ' m-' + m.id + '" data-act="ws-mode" data-mode="' + m.id + '">' +
          '<b>' + m.en + '</b><i>' + esc(i18nTpl(m.ko, {})) + '</i></button>';
      }).join('') + '</div>' +
      (wsLineDef().id === 'car' ? wsLookHtml() : '') +
      '<div class="ws-quick">' +
      '<button class="ws-qb" data-act="ws-fill">🪄 ' + esc(i18nTpl('한 번에 채우기', {})) + '</button>' +
      '<button class="ws-qb" data-act="ws-clear-all">🧹 ' + esc(i18nTpl('전부 비우기', {})) + '</button>' +
      (OWNER ? '<button class="ws-qb qb-al" data-act="ws-trouble">🚨 ' + esc(i18nTpl('현장 트러블 테스트', {})) + '</button>' : '') +
      '</div>' +
      '</section>';

    /* 라인 상태 — 미복습 오답이 있으면 알람으로 이어 준다 */
    if (wrongs.length) {
      html += '<button class="ws-alarm" data-act="review" data-pid="' + esc(wrongs[0].id) + '">' +
        '<span class="wa-i">⚠️</span><span class="wa-t"><b>' + esc(i18nTpl('알람 · 미복습 오답 {n}개', { n: wrongs.length })) + '</b>' +
        '<span>' + esc(i18nTpl('오답을 풀면 라인이 다시 정상 가동합니다', {})) + '</span></span>' +
        '<span class="wa-go">' + esc(i18nTpl('오답 풀기', {})) + '</span></button>';
    } else {
      html += '<div class="ws-ok"><span class="ok-i">✅</span><span>' + esc(i18nTpl('오늘 복습할 오답이 없어요. 라인이 정상 가동 중입니다.', {})) + '</span></div>';
    }
    if (wk.weak.length && wk.weak[0].acc < 70) {
      html += '<div class="ws-weak">📉 ' + esc(i18nTpl('약점 분야 {a} · 정답률 {b}% — 이 분야 3문제면 라인이 더 튼튼해져요', { a: wk.weak[0].room.name, b: wk.weak[0].acc })) + '</div>';
    }

    /* 공정별 배치 — 누르면 그 공정으로 확대 */
    html += '<section class="sec"><div class="sec-head"><h2>' + esc(i18nTpl('공정별 배치', {})) + '</h2>' +
      '<span class="more">' + esc(i18nTpl('탭해서 확대', {})) + '</span></div><div class="ws3-zone-grid">' +
      WS_LINES[0].zones.map(function (z0, zi) {
        var zid = ['body', 'paint', 'asm'][zi];
        var zm = wsZoneMeta(zid);
        var zs = WS_ITEMS.filter(function (x) { return x.zone === zid; });
        var got = zs.filter(function (x) { return wsCondState(x.cond).on; }).length;
        var placed = zs.filter(function (x) { return wsEquippedId(x.slot) === x.id; }).length;
        var rob = zs.filter(function (x) { return !!WS_ROBOT[x.id] && wsCondState(x.cond).on; }).length;
        return '<button class="ws3-zc" data-act="ws-zone" data-zone="' + zid + '" data-view="z' + (zi + 1) + '" style="--zc:' + zm.color + '">' +
          '<span class="z-ic">' + zm.emoji + '</span>' +
          '<b>' + esc(wsZoneName(zid)) + '</b>' +
          '<span class="z-sub">' + esc(i18nTpl('배치 {b} / 해금 {a}', { a: rob, b: placed })) + '</span>' +
          '<span class="z-bar"><i style="width:' + Math.round(got / zs.length * 100) + '%"></i></span>' +
          '</button>';
      }).join('') + '</div></section>';

    /* 등급별 수집 현황 */
    html += '<div class="ws-grades">' + WS_GRADE_ORDER.map(function (g) {
      var all = WS_ITEMS.filter(function (x) { return x.grade === g; });
      var got = all.filter(function (x) { return wsCondState(x.cond).on; }).length;
      return '<span class="ws-gr g-' + g + (got ? '' : ' none') + '"><i>' + esc(WS_GRADE[g]) + '</i><b>' + got + '<em>/' + all.length + '</em></b></span>';
    }).join('') + '</div>';

    var goal = wsNextGoal();
    if (goal) {
      var gname = esc(i18nTpl(goal.name, {}));
      var gtxt = goal.left < 99
        ? i18nTpl('{a}까지 {b}문제 남았어요', { a: gname, b: goal.left })
        : (goal.cond.k === 'daily' ? i18nTpl('오늘의 5문제를 완주하면 {a}이 열려요', { a: gname })
          : i18nTpl('1:1 맞짱에 참여하면 {a}이 열려요', { a: gname }));
      html += '<div class="ws-next"><span class="ws-next-ic" aria-hidden="true">🔓</span><span>' + gtxt + '</span></div>';
    }

    /* 장비 도감 — 공정별 묶음 */
    html += '<section class="sec"><div class="sec-head"><h2>' + esc(i18nTpl('장비 도감', {})) + '</h2>' +
      '<span class="more">' + esc(i18nTpl('{a}종 배치 · {b}종 해금', { a: gearN, b: onN })) + '</span></div>';
    WS_ZONES.forEach(function (z) {
      var items = WS_ITEMS.filter(function (x) { return x.zone === z.id; });
      if (!items.length) return;
      html += '<div class="ws3-zgrp"><div class="ws3-zgh"><i style="background:' + wsZoneMeta(z.id).color + '"></i>' +
        '<b>' + esc(wsZoneName(z.id)) + '</b><span>' + items.length + '</span></div>' +
        '<div class="ws-items">' + items.map(wsItemCard).join('') + '</div></div>';
    });
    html += '<div class="ws-note">' + esc(i18nTpl('문제를 풀면 로봇과 설비가 하나씩 늘어납니다. 포인트·적립과는 무관한 재미 요소예요.', {})) + '</div></section>';

    return html;
  }

  /* 자리 시트 열기 — 3D 캔버스 탭과 설비 카드가 같은 길을 쓴다 */
  function wsOpenSheet(slot) {
    if (!wsSlot(slot)) return;
    ui.wsSheet = slot;
    ui.wsSheetAt = Date.now();
    renderOverlay();
  }

  /* 자리 시트 — 그 자리에 놓을 수 있는 설비와 상태 */
  function wsSheet() {
    var slot = wsSlot(ui.wsSheet);
    if (!slot) return '';
    var eq = wsEquippedId(slot.id);
    var z = wsZone(slot.zone);
    var html = '<div class="sheet-wrap" data-act="ws-sheet-close"><div class="sheet ws-sheet" data-stop="1">' +
      '<h3>' + esc(wsSlotLabel(slot)) + '</h3><div class="sub">' + esc(wsZoneName(slot.zone)) + ' · ' + esc(i18nTpl('놓을 설비를 고르세요.', {})) + '</div><div class="ws-picks">';
    WS_ITEMS.forEach(function (x) {
      if (x.slot !== slot.id) return;
      var st = wsCondState(x.cond), on = st.on, is = eq === x.id;
      var sub = on ? (is ? i18nTpl('지금 이 자리에 있어요', {}) : i18nTpl('눌러서 이 자리에 놓기', {}))
        : '🔒 ' + wsCondText(x.cond) + (st.need ? ' (' + st.now + '/' + st.need + ')' : '');
      html += '<button class="ws-pickrow g-' + x.grade + (on ? '' : ' locked') + (is ? ' on' : '') + '" data-act="ws-equip" data-item="' + x.id + '">' +
        '<span class="wi" aria-hidden="true">' + x.emoji + '</span>' +
        '<span class="wt"><b>' + esc(wsItemName(x)) + '<em class="wt-g">' + esc(WS_GRADE[x.grade]) + '</em></b><span>' + esc(sub) + '</span></span>' +
        '<span class="go">' + (is ? '✓' : (on ? i18nTpl('놓기', {}) : i18nTpl('잠김', {}))) + '</span></button>';
    });
    html += '</div>';
    if (eq) html += '<button class="btn sec block" data-act="ws-clear" data-slot="' + slot.id + '">' + esc(i18nTpl('이 자리 비우기', {})) + '</button>';
    html += '<button class="btn block" data-act="ws-sheet-close">' + esc(i18nTpl('닫기', {})) + '</button></div></div>';
    return html;
  }

  /* ---------- 화면: 방 상세 ---------- */
  function viewRoom() {
    var r = roomOf(ui.roomId);
    var ps = state.problems.filter(function (p) { return p.roomId === r.id && !isHidden(p) && !isModHidden(p); });
    ps.sort(function (a, b) {
      var sa = (state.solved[a.id] ? 1 : 0) - (state.solved[b.id] ? 1 : 0);
      if (sa !== 0) return sa;
      return b.createdAt - a.createdAt;
    });
    var un = ps.filter(isUnsolved).length;
    var pr = roomProgress(r);

    var html = ownerBar('가려진 미해결 문제도 이 화면에서는 본문·보기·해설까지 보입니다') +
      '<section class="room-hero">' +
      '<div class="top"><span class="tile" style="background:' + esc(r.tint || '#eef2f7') + '">' + esc(r.emoji) + '</span>' +
      '<div><h1>' + esc(r.name) + '</h1><div class="sub">' + esc(r.desc) + '</div></div></div>' +
      '<p class="desc">' + esc(r.intro) + '</p>' +
      '<div class="stats"><div><b>' + ps.length + '</b>문제</div><div><b>' + un + '</b>미해결</div>' +
      (r.free
        ? '<div><b>1P</b>정답 적립</div>'
        : '<div><b>' + ps.filter(isBookProblem).length + '</b>책 수록</div>') +
      '</div>' +
      '<div class="room-prog" role="progressbar" aria-valuemin="0" aria-valuemax="' + pr.total + '" aria-valuenow="' + pr.done + '" ' +
      'aria-label="' + esc(i18nTpl('내 진도 {a} / {b} · {p}%', { a: pr.done, b: pr.total, p: pr.pct })) + '">' +
      '<div class="rp-t">' + esc(i18nTpl('내 진도 {a} / {b} · {p}%', { a: pr.done, b: pr.total, p: pr.pct })) + '</div>' +
      '<div class="rp-bar"><i style="width:' + pr.pct + '%"></i></div></div>' +
      '</section>';

    if (r.free) {
      html += '<div class="free-note"><b>무료 방</b> · 여기 문제는 전자책에 편찬되지 않고, 정답 적립도 <b>1P</b>입니다.<br>' +
        '가볍게 풀며 앱에 익숙해지고, 전문 방에서 지식을 쌓아 보세요.</div>';
    }

    var roomTop = topUnsolved(r.id);
    if (roomTop) html += topBanner(roomTop);

    html += rankCard(r.id);

    if (un > 0) {
      html += '<div class="sim-line"><span>미해결 문제는 48시간 뒤 정답이 자동 공개됩니다.</span>' +
        (DEMO ? '<button class="sim-btn" data-act="simulate48" data-room="' + r.id + '">' + esc(i18nTpl('{h}시간 경과 시뮬레이션', { h: 48 })) + '</button>' : '') + '</div>';
    } else {
      html += '<div class="sim-line"><span>지금은 미해결 문제가 없어요. 새 문제를 내면 48시간 타이머가 걸립니다.</span>' +
        '<button class="sim-btn" data-act="go-add">출제</button></div>';
    }

    html += '<div class="qlist">';
    if (!ps.length) {
      html += '<div class="empty">아직 이 방에 문제가 없어요.<br>첫 문제를 남겨 보세요.</div>';
    }
    ps.forEach(function (p) {
      var mineSolved = !!state.solved[p.id];
      var badge, cls = 'qrow';
      if (p.status === 'revealed') { badge = '<span class="tag ok">정답 공개</span>'; cls += ' revealed'; }
      else if (mineSolved) { badge = '<span class="tag">내가 푼 문제</span>'; cls += ' done'; }
      else if (p.solves === 0) {
        badge = '<span class="tag warn">' + (roomTop && roomTop.id === p.id ? '미해결 TOP 1' : '미해결 · 정답 비공개') + '</span>';
      }
      else { badge = '<span class="tag brand">풀 수 있어요</span>'; }

      var left = p.createdAt + REVEAL_MS - Date.now();
      var cd = (p.status === 'open' && p.solves === 0)
        ? '<span class="cd" data-left="' + (p.createdAt + REVEAL_MS) + '">' + esc(i18nTpl('{t} 후 자동 공개', { t: fmtHMS(left) })) + '</span>'
        : '';

      /* 가린 문제도 제작자 모드에서는 본문이 그대로 보인다는 것을 표시 */
      var badgeOwner = (OWNER && p.status === 'open' && (p.solves || 0) === 0) ? '<span class="tag owner">🔓 제작자</span>' : '';
      html += '<button class="' + cls + '" data-act="quiz" data-pid="' + esc(p.id) + '">' +
        '<span class="top">' + badge + badgeOwner + '<span class="by">' + (p.mine ? '내가 낸 문제' : esc(p.author) + authorBadges(p.author, p.promo, p.author)) + '</span></span>' +
        (mustBlind(p)
          ? '<span class="q blind">' + blindPreview(false) + '</span>'
          : '<p class="q">' + esc(p.question) + '</p>' +
            (photoOk(p.photo) ? '<span class="qthumb"><img src="' + esc(p.photo) + '" alt="현장 사진" loading="lazy" decoding="async"></span>' : '')) +
        '<span class="bottom"><span>유익함 ' + p.useful + '</span><span>푼 사람 ' + p.solves + '</span>' +
        (p.defenses ? '<span>방어 ' + p.defenses + '</span>' : '') +
        (mustBlind(p) ? '<span class="blindhint">도전 전 가림 · 10초</span>' : '') + cd + '</span>' +
        '</button>';
    });
    html += '</div>';
    return html;
  }

  /* ---------- 화면: 출제 ---------- */
  function viewAdd() {
    var used = state.created[todayKey()] || 0;
    var dots = '';
    for (var i = 0; i < DAILY_LIMIT; i++) dots += '<i class="' + (i < used ? 'on' : '') + '"></i>';

    var html = '';
    html += '<div class="card" style="padding:12px 14px;margin-top:8px">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px">' +
      '<div style="font-size:12.5px;font-weight:700">오늘 출제 ' + used + ' / ' + DAILY_LIMIT + '</div>' +
      '<div class="counter-dots">' + dots + '</div></div></div>';

    html += '<form id="addForm" novalidate>';
    html += '<div class="form-sec"><label class="lb">분야 <span class="hint">' + ROOMS.length + '개 방 · 카테고리별</span></label>' +
      '<div id="roomChips" class="room-chips">';
    var usedCat = dict();
    CATS.forEach(function (cat) {
      if (cat.id === 'all') return;
      var rs = ROOMS.filter(function (r) { return r.category === cat.id; });
      if (!rs.length) return;
      usedCat[cat.id] = 1;
      html += '<div class="cg"><span class="cgl">' + esc(cat.label) + '</span><div class="chips">' +
        rs.map(function (r) {
          return '<button type="button" class="chip' + (ui.addRoom === r.id ? ' on' : '') + '" data-act="pick-room" data-room="' + esc(r.id) + '">' + esc(r.emoji) + ' ' + esc(r.name) + '</button>';
        }).join('') + '</div></div>';
    });
    var rest = ROOMS.filter(function (r) { return !has(usedCat, r.category); });
    if (rest.length) {
      html += '<div class="cg"><span class="cgl">기타</span><div class="chips">' + rest.map(function (r) {
        return '<button type="button" class="chip' + (ui.addRoom === r.id ? ' on' : '') + '" data-act="pick-room" data-room="' + esc(r.id) + '">' + esc(r.emoji) + ' ' + esc(r.name) + '</button>';
      }).join('') + '</div></div>';
    }
    html += '</div></div>';

    html += '<div class="form-sec"><label class="lb" for="f-q">질문 <span class="hint" id="qHint">' + esc(i18nTpl('{n}자 · 최소 10자', { n: 0 })) + '</span></label>' +
      '<textarea class="field" id="f-q" placeholder="예: 보고대 고정에 쓰는 앵커는 무엇인가?" maxlength="200"></textarea></div>';

    html += '<div class="form-sec"><label class="lb">보기 4개 <span class="hint">오른쪽 ‘정답’을 눌러 지정</span></label>' +
      '<div class="opt-rows" id="optRows">';
    for (var k = 0; k < 4; k++) {
      html += '<div class="opt-row" data-idx="' + k + '"><span class="mark">' + (k + 1) + '</span>' +
        '<input type="text" id="opt-' + k + '" placeholder="보기 ' + (k + 1) + '" maxlength="120" autocomplete="off">' +
        '<button type="button" class="pick" data-act="pick-answer" data-idx="' + k + '">정답</button></div>';
    }
    html += '</div></div>';

    html += '<div class="form-sec"><label class="lb" for="f-promo">한 줄 홍보 <span class="hint">선택 · 가게명·지역·채널</span></label>' +
      '<input type="text" class="field" id="f-promo" maxlength="40" autocomplete="off" ' +
      'placeholder="예: 수완동 ○○국수 / 인스타 @○○kitchen"></div>';

    html += '<div class="form-sec"><label class="lb" for="f-ex">실전 해설 <span class="hint" id="exHint">' + esc(i18nTpl('{n}자 · 최소 10자', { n: 0 })) + '</span></label>' +
      '<textarea class="field" id="f-ex" placeholder="왜 그런지, 현장에서 어떻게 확인하는지 적어 주세요." maxlength="500"></textarea></div>';

    /* 📸 현장 사진 — 글 대신 사진 한 장으로 내는 실물 퀴즈.
       선택 사항이고, 올리면 브라우저에서 가로 720px·JPEG로 줄여 저장한다. */
    html += '<div class="form-sec"><label class="lb" for="photoInput">📷 현장 사진 <span class="hint">선택 · 가로 ' + PHOTO_W + 'px로 자동 축소</span></label>' +
      '<input type="file" id="photoInput" class="photo-input" accept="image/jpeg,image/png,image/webp" aria-label="현장 사진 첨부">' +
      '<div id="photoBox" class="photo-box"' + (photoOk(ui.addPhoto) ? '' : ' hidden') + '>' + photoPreviewHtml(ui.addPhoto, 'add') + '</div>' +
      '<div class="small muted" style="margin-top:6px;line-height:1.5">펜던트 알람·결선·마모는 사진 한 장으로. 미해결 문제 사진은 도전 전까지 가립니다.</div></div>';

    html += '<div id="addErr" class="form-err" hidden></div>';

    html += '<div class="form-foot"><button class="btn block" type="submit" id="addSubmit">문제 등록하기</button></div>';
    html += '</form>';

    html += '<div class="rules"><div class="h">1차 자동 검수 기준</div><ul>' +
      '<li>질문 10자 미만, 보기 누락, 정답 미지정은 등록되지 않습니다.</li>' +
      '<li>해설이 없는 문제는 지식으로 쌓이지 않아 반려됩니다.</li>' +
      '<li>출제 포인트 5P는 ‘유익함’ 2개를 받아야 확정됩니다.</li>' +
      '<li>엉터리 신고 3회가 쌓이면 문제는 자동 비공개(검토 대기)되고, 포인트 회수는 운영자 승인 후에 진행됩니다.</li>' +
      '</ul></div>';

    return html;
  }

  /* ---------- 화면: 전자책 ---------- */
  /* 전자책 챕터 = 검증 문항이 있는 분야. 번호는 목차와 읽기 화면이 같은 순서를 쓴다. */
  function bookChapters() {
    var verified = state.problems.filter(isBookProblem);
    var n = 0;
    return ROOMS.filter(function (r) { return !r.free; }).map(function (r) {
      var items = verified.filter(function (p) { return p.roomId === r.id; });
      return {
        room: r,
        items: items.filter(function (p) { return !p.deep; }),
        deep: items.filter(function (p) { return p.deep; })
      };
    }).filter(function (c) { return c.items.length > 0 || c.deep.length > 0; })
      .map(function (c) { c.no = ++n; return c; });
  }
  function bookMatches(c) {
    var q = normKey(ui.bookQuery);
    /* 검색어가 있으면 카테고리를 넘어 전체 분야에서 찾는다 (홈 검색과 같은 규칙) */
    if (!q) return (ui.bookCat || 'all') === 'all' || c.room.category === ui.bookCat;
    return normKey([c.room.name, c.room.desc, c.room.intro, c.room.deep, catLabel(c.room.category)].join(' ')).indexOf(q) >= 0;
  }
  function bookCountText() {
    var list = bookChapters().filter(bookMatches);
    var n = list.reduce(function (s, c) { return s + c.items.length + c.deep.length; }, 0);
    var head = (ui.bookCat && ui.bookCat !== 'all') || ui.bookQuery ? '검색 ' : '';
    return head + list.length + '개 분야 · ' + n + '문항';
  }
  function tocChapterHtml(c) {
    var open = chapterOpen(c.room.id);
    var dn = readDone(c.room.id);
    var reading = !dn && !!readBucket('at')[c.room.id];
    var stateTxt = open === 'owner' ? '🔓 제작자' : (open === 'paid' ? '소장' : (open === 'pass24' ? '24시간' : (open === 'pass1h' ? '1시간' : '잠금')));
    var chev = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
    return '<div class="toc-chapter">' +
      '<div class="toc-ch-head"><span class="toc-no">' + pad(c.no) + '</span>' +
      '<span class="toc-ch-t">' + esc(c.room.emoji) + ' ' + esc(c.room.name) +
      ((dn || reading) ? ' <em class="rdtag ' + (dn ? 'done' : 'now') + '">' + esc(i18nTpl(dn ? '완독' : '읽는 중', {})) + '</em>' : '') +
      '<small>' + esc(c.room.desc) + '</small></span>' +
      '<span class="toc-ch-c">' + esc(i18nTpl('{n}문항', { n: c.items.length })) + (open === 'owner' ? ' · 🔓' : '') +
        '<small>' + esc(i18nTpl('약 {n}분', { n: readMin(c.items) })) + '</small></span></div>' +
      '<div class="toc-rows">' +
      '<button class="toc-item" data-act="open-chapter" data-room="' + esc(c.room.id) + '">' +
      '<span class="n">본문</span><span class="t">' + esc(i18nTpl('{n}문항 무료 공개', { n: c.items.length })) + '</span><span class="tag brand">공개</span>' + chev + '</button>' +
      '<button class="toc-item" data-act="open-chapter" data-room="' + esc(c.room.id) + '" data-deep="1">' +
      '<span class="n">심화</span><span class="t">' + esc(c.room.deep || '심화 챕터') +
      '<small>' + (c.deep.length ? esc(i18nTpl('심화 {n}문항', { n: c.deep.length })) : '심화 준비 중') + '</small></span>' +
      '<span class="tag ' + (open ? 'ok' : 'warn') + '">' + stateTxt + '</span>' + chev + '</button>' +
      '</div></div>';
  }
  function bookListHtml() {
    var all = bookChapters();
    var list = all.filter(bookMatches);
    if (!list.length) {
      return '<div class="empty book-empty">' + (all.length
        ? '검색 결과가 없어요.<br><span class="small muted">다른 말로 찾거나 전체 분야를 보세요.</span>'
        : '아직 검증된 문항이 없어요.') +
        (all.length ? '<div style="margin-top:10px"><button class="sim-btn" data-act="book-filter-reset">전체 분야 보기</button></div>' : '') +
        '</div>';
    }
    var h = '';
    var usedCat = dict();
    CATS.forEach(function (cat) {
      if (cat.id === 'all') return;
      var rows = list.filter(function (c) { return c.room.category === cat.id; });
      if (!rows.length) return;
      usedCat[cat.id] = 1;
      var qn = rows.reduce(function (s, c) { return s + c.items.length + c.deep.length; }, 0);
      h += '<div class="toc-group" data-cat="' + cat.id + '">' +
        '<div class="toc-group-head"><span>' + esc(cat.label) + '</span><span>' + rows.length + '개 분야 · ' + qn + '문항</span></div>' +
        '<div class="card toc-card">' + rows.map(tocChapterHtml).join('') + '</div></div>';
    });
    var rest = list.filter(function (c) { return !usedCat[c.room.category]; });
    if (rest.length) {
      h += '<div class="toc-group"><div class="toc-group-head"><span>기타</span><span>' + rest.length + '개 분야</span></div>' +
        '<div class="card toc-card">' + rest.map(tocChapterHtml).join('') + '</div></div>';
    }
    return h;
  }
  /* 검색은 입력할 때마다 목록 영역만 갈아 끼운다 — 입력창 포커스가 끊기지 않게 */
  function patchBookList() {
    var area = document.getElementById('bookListArea');
    if (area) area.innerHTML = bookListHtml();
    var cnt = document.getElementById('bookCount');
    if (cnt) cnt.textContent = bookCountText();
    var bar = document.querySelector('.book-filter');
    var sx = bar ? bar.querySelector('.sx') : null;
    if (sx) sx.hidden = !ui.bookQuery;
    var chips = bar ? bar.querySelectorAll('[data-act="book-cat"]') : [];
    for (var i = 0; i < chips.length; i++) {
      var on = chips[i].getAttribute('data-cat') === (ui.bookCat || 'all');
      chips[i].classList.toggle('on', on);
      chips[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }
  function viewEbook() {
    var verified = state.problems.filter(isBookProblem);
    var candidates = state.problems.filter(function (p) {
      return p.mine && !isHidden(p) && !roomOf(p.roomId).free && !isVerified(p);
    });
    var chapters = bookChapters();
    var rs = readStats();
    var started = readStarted();
    var resume = readResumeChapter();

    var html = ownerBar('심화 챕터 전체가 열려 있습니다 · 결제·열람권과 무관') +
      '<div class="book">' +
      '<div class="kicker">FIELD KNOWLEDGE · VOL.1</div>' +
      '<h2>현장에서 배운 것들<br>2026 실무 지식</h2>' +
      '<div class="vol">' + chapters.length + '개 분야 · ' + verified.length + '문항 · 실시간 편찬</div>' +
      '<div class="bline"></div>' +
      '<div class="bmeta"><div><b>' + verified.length + '</b>검증 문항</div><div><b>' + fmtNum(PASS_PRICE) + '원</b>긴급 3회</div><div><b>' + fmtNum(PRICE) + '원</b>전체 소장</div></div>' +
      /* 읽기 진행 — 어디까지 읽었는지 보이고, 다음에 볼 장을 화면이 정해 준다 */
      '<div class="readprog">' +
      '<div class="rp-bar"><i style="width:' + Math.round(rs.done / Math.max(1, rs.total) * 100) + '%"></i></div>' +
      '<div class="rp-row"><b>' + esc(i18nTpl('{n}/{m} 완독', { n: rs.done, m: rs.total })) + '</b>' +
      (started && resume ? '<span>' + esc(i18nTpl('이어 읽기 · CHAPTER {n}', { n: pad(resume.no) })) + ' ' +
        esc(resume.room.emoji + ' ' + resume.room.name) + '</span>' : '') +
      '</div></div>' +
      '<button class="read" data-act="open-reader"' + (started ? ' data-resume="1"' : '') + '>' +
      esc(started ? i18nTpl('이어 읽기', {}) : '전자책 읽기 (미리보기)') + '</button>' +
      (started ? '<button class="read-again" data-act="open-reader">' + esc(i18nTpl('처음부터 읽기', {})) + '</button>' : '') +
      ((state.shortUses || 0) > 0
        ? '<div class="passchip" style="margin-top:10px">긴급 열람 ' + state.shortUses + '회 남음 · 챕터에서 사용</div>'
        : '') +
      '</div>';

    html += '<section class="sec"><div class="sec-head"><h2>목차</h2><span class="more" id="bookCount">' + bookCountText() + '</span></div>' +
      '<div class="book-filter">' +
      '<div class="catbar" role="tablist" aria-label="전자책 분야 분류">' +
      CATS.map(function (c) {
        var n = c.id === 'all' ? chapters.length : chapters.filter(function (x) { return x.room.category === c.id; }).length;
        var on = (ui.bookCat || 'all') === c.id;
        return '<button class="catchip' + (on ? ' on' : '') + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" data-act="book-cat" data-cat="' + c.id + '">' +
          esc(c.label) + ' <em>' + n + '</em></button>';
      }).join('') +
      '</div>' +
      '<div class="searchbox"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>' +
      '<input id="bookSearch" type="search" inputmode="search" autocomplete="off" enterkeyhint="search" placeholder="분야 찾기 · 예: 전기, 세무, 로봇" value="' + esc(ui.bookQuery || '') + '" aria-label="전자책 분야 검색">' +
      '<button class="sx" data-act="book-search-clear" aria-label="검색어 지우기"' + (ui.bookQuery ? '' : ' hidden') + '>✕</button></div>' +
      '</div>' +
      '<div id="bookListArea">' + bookListHtml() + '</div></section>';

    if (candidates.length) {
      html += '<section class="sec"><div class="sec-head"><h2>전자책 후보</h2><span class="more">검증 대기 ' + candidates.length + '건</span></div>' +
        '<div class="card" style="padding:4px 16px">';
      candidates.forEach(function (p) {
        var need = Math.max(0, 2 - p.useful);
        /* 내가 낸 문제라도 아무도 못 푼 상태면 본문을 목록에 다시 보여 주지 않는다 */
        var blind = p.status === 'open' && (p.solves || 0) === 0;
        html += '<div class="toc-item"><span class="n">' + (p.useful >= 2 ? '공개' : '대기') + '</span>' +
          '<span class="t">' + (blind ? '가려진 문제 · 도전하면 열립니다' : esc(p.question.slice(0, 34)) + (p.question.length > 34 ? '…' : '')) +
          '<small>' + esc(roomOf(p.roomId).name) + ' · ' + esc(i18nTpl('유익함 {n}/2', { n: p.useful })) +
          (need > 0 ? ' · ' + esc(i18nTpl('{n}개 더 필요', { n: need })) : '') + '</small></span>' +
          '<span class="tag ' + (p.useful >= 2 ? 'brand' : 'warn') + '">' + (p.useful >= 2 ? '검증 통과' : '검증 대기') + '</span></div>';
      });
      html += '</div></section>';
    }

    /* 열람 안내 — 구매자가 알아야 하는 가격·혜택만 남긴다.
       (수익 배분·수수료·마진 같은 내부 정산 구조는 화면에 노출하지 않는다) */
    var upAmt = PRICE - PASS_PRICE;
    html += '<section class="sec"><div class="sec-head"><h2>열람 안내</h2><span class="more">심화 챕터 기준</span></div>' +
      '<div class="rules" style="margin-top:0"><ul>' +
      '<li>' + i18nTpl(EBOOK_RULE[0], { a: fmtNum(PASS_PRICE), b: fmtNum(Math.round(PASS_PRICE / PASS_USES)) }) + '</li>' +
      '<li>' + i18nTpl(EBOOK_RULE[1], { a: fmtNum(PRICE) }) + '</li>' +
      '<li>' + i18nTpl(EBOOK_RULE[2], { a: fmtNum(PASS_PRICE), b: fmtNum(upAmt) }) + '</li>' +
      '<li>' + i18nTpl(EBOOK_RULE[3], { a: 7 }) + '</li>' +
      '</ul></div>' +
      '<div class="small muted" style="margin-top:8px;line-height:1.55">지금 화면의 문제·랭킹은 데모용 샘플 값입니다.</div>' +
      '</section>';

    return html;
  }

  /* ---------- 화면: 내 포인트 ---------- */
  /* 적립 내역 문구 — 저장된 label은 한국어 원문이라(기기 저장·서버 기록 모두) 다른 언어에서는
     kind·roomId 로 같은 문장을 그 언어 문장 틀로 다시 만든다. 모르는 label은 그대로 둔다. */
  function ledgerLabelText(e) {
    var label = String(e && e.label || '');
    if (isKO() || !PACK[LANG] || !e) return label;
    var rn = e.roomId && roomOf(e.roomId) ? roomOf(e.roomId).name : '';
    if (e.kind === 'solve') {
      if (label.indexOf('빠른 제출') >= 0) return i18nTpl('정답 · 너무 빠른 제출(적립 제외) · {r}', { r: rn });
      return i18nTpl('정답 적립 · {r}', { r: rn });
    }
    if (e.kind === 'review') return i18nTpl('복습 완료 · {r}', { r: rn });
    if (e.kind === 'daily') return label.indexOf('이미 지급') >= 0
      ? i18nTpl('오늘의 {n}문제 완료 · 오늘 이미 지급', { n: DAILY_SET })
      : i18nTpl('오늘의 {n}문제 완료', { n: DAILY_SET });
    if (e.kind === 'author') return i18nTpl('출제 포인트 · 검증 대기');
    if (e.kind === 'withdraw') return i18nTpl('출금 신청 (시뮬레이션)');
    if (e.kind === 'defense') {
      if (label.indexOf('48시간') >= 0) return i18nTpl('방어 보너스 · 48시간 미해결');
      if (label.indexOf('도전자') >= 0) return i18nTpl('방어 보너스 · 도전자 오답');
    }
    return label;
  }
  /* 분야별 실력 — 처음 도전한 문제만 세어 정답률을 낸다(같은 문제 반복으로 부풀지 않게).
     약한 분야부터 보여 주고, 틀린 문제가 남아 있으면 바로 복습으로 이어진다. */
  function skillRowsHtml() {
    var rows = [];
    Object.keys(state.roomStats || {}).forEach(function (rid) {
      var s = state.roomStats[rid];
      if (!s || !s.a) return;
      var r = roomOf(rid);
      var wrong = state.problems.filter(function (p) { return p.roomId === r.id && has(state.wrong, p.id); })[0];
      rows.push({ room: r, a: s.a, c: s.c, acc: Math.round(s.c / s.a * 100), wrong: wrong || null });
    });
    if (!rows.length) {
      return '<p class="small muted" style="line-height:1.55">문제를 3개 이상 풀면 분야별 정답률이 여기에 쌓입니다. 약한 분야부터 다시 풀 수 있어요.</p>';
    }
    rows.sort(function (x, y) { return x.acc - y.acc || y.a - x.a; });
    var totalA = 0, totalC = 0, h = '';
    rows.forEach(function (row) { totalA += row.a; totalC += row.c; });
    h += '<div class="skill-top"><b>' + esc(i18nTpl('전체 정답률 {a}%', { a: Math.round(totalC / totalA * 100) })) + '</b><span>' + esc(i18nTpl('{n}문제 도전', { n: totalA })) + '</span></div>';
    h += '<div class="skill-list">';
    rows.slice(0, 6).forEach(function (row) {
      h += '<div class="skill-row">' +
        '<span class="sk-n">' + esc(row.room.emoji) + ' ' + esc(row.room.name) + '</span>' +
        '<span class="sk-bar"><i class="' + (row.acc < 50 ? 'low' : (row.acc >= 80 ? 'high' : '')) + '" style="width:' + row.acc + '%"></i></span>' +
        '<span class="sk-v">' + row.acc + '%<em>' + row.c + '/' + row.a + '</em></span>' +
        (row.wrong ? '<button class="sk-btn" data-act="review" data-pid="' + esc(row.wrong.id) + '">복습</button>' : '') +
        '</div>';
    });
    h += '</div>';
    return h;
  }

  function viewPoints() {
    /* 서버에 연결돼 있으면 잔액·적립 내역 모두 서버 기록을 보여 준다(기기 저장값은 오프라인 폴백). */
    var onServer = serverBalanceOn();
    var ledgerRows = onServer ? (state.cloudLedger || []) : state.ledger;
    var solvedCount = state.problems.filter(function (p) { return state.solved[p.id]; }).length;
    var authored = state.problems.filter(function (p) { return p.mine && !isHidden(p); }).length;
    var defenses = ledgerRows.filter(function (e) { return e.kind === 'defense' && e.status === 'done'; }).length;
    var pendingP = ledgerRows.filter(function (e) { return e.status === 'pending'; }).reduce(function (s, e) { return s + e.amount; }, 0);
    var reviewCount = state.problems.filter(isReview).length;
    var gap = Math.max(0, MIN_WITHDRAW - state.points);
    var pct = Math.min(100, state.points / MIN_WITHDRAW * 100);

    var html = '';
    html += '<div class="balance">' +
      '<div class="k">출금 가능 포인트</div>' +
      '<div class="v">' + fmtNum(state.points) + '<small>P</small></div>' +
      '<div class="prog"><div class="bar"><div class="fill" style="width:' + pct.toFixed(1) + '%"></div></div>' +
      '<div class="txt"><span>' + esc(i18nTpl('최소 출금 {a}P', { a: fmtNum(MIN_WITHDRAW) })) + '</span><span>' +
      (gap > 0 ? esc(i18nTpl('{a}P 더 필요', { a: fmtNum(gap) })) : '출금 가능') + '</span></div></div>' +
      '<div class="pending">검증 대기 <b>' + fmtNum(pendingP) + 'P</b> · ' + esc(i18nTpl('유익함 {n}개를 받으면 확정', { n: 2 })) + '</div>' +
      (onServer ? '<div class="srcnote">☁️ 서버에 저장된 포인트가 기준입니다 · 이 기기의 저장값을 고쳐도 올라가지 않습니다</div>' : '') +
      ((state.bestMs || state.bestCombo || (state.bestSet && state.bestSet.runs)) ? '<div class="recline">' +
        (state.bestMs ? '<span>⚡ 개인 최고 <b>' + fmtSec(state.bestMs) + '</b></span>' : '') +
        (state.bestCombo ? '<span>🔥 최고 <b>' + esc(i18nTpl('{n}연속', { n: state.bestCombo })) + '</b></span>' : '') +
        ((state.bestSet && state.bestSet.runs)
          ? '<span>🏅 ' + esc(i18nTpl('내 최고 {a}/{b}', { a: state.bestSet.ok, b: state.bestSet.total })) + '</span>' : '') + '</div>' : '') +
      '</div>';

    html += '<div class="grid3">' +
      '<div class="mcell"><div class="k">푼 문제</div><div class="v">' + solvedCount + '</div></div>' +
      '<div class="mcell"><div class="k">내가 낸 문제</div><div class="v">' + authored + '</div></div>' +
      '<div class="mcell"><div class="k">방어 성공</div><div class="v">' + defenses + '</div></div>' +
      '</div>';

    /* 📊 내 지식 지도 — WordUp 리뷰에서 가장 많이 칭찬받은 기능(아는 단어/모르는 단어의 지도)을
       1,216문항으로 옮긴 것. '아는 문제 · 틀린 적 있는 문제 · 아직 안 푼 문제'를 한 줄로 보여 주고
       안 푼 문제로 바로 이어진다. 표시 전용이라 포인트·열람권·소장 권한과 무관하다.
       30일 차: 같은 셈을 홈 요약(knowledgeStats)과 함께 쓴다. */
    var kmS = knowledgeStats();
    var kmTotal = kmS.total, kmKnown = kmS.known, kmWrong = kmS.wrong, kmNew = kmS.fresh, kmPct = kmS.pct;
    html += '<section class="sec"><div class="sec-head"><h2>📊 ' + esc(i18nTpl('내 지식 지도')) + '</h2>' +
      '<span class="more">' + esc(i18nTpl('{a}%를 알고 있어요', { a: kmPct })) + '</span></div>' +
      '<div class="card km-card">' +
      '<div class="km-bar" role="img" aria-label="' + esc(i18nTpl('{a}%를 알고 있어요', { a: kmPct })) + '">' +
      '<i class="k1" style="width:' + (kmTotal ? kmKnown / kmTotal * 100 : 0).toFixed(1) + '%"></i>' +
      '<i class="k2" style="width:' + (kmTotal ? kmWrong / kmTotal * 100 : 0).toFixed(1) + '%"></i>' +
      '</div>' +
      '<div class="km-legend">' +
      '<span class="e1"><i></i>' + esc(i18nTpl('아는 문제')) + ' <b>' + kmKnown + '</b></span>' +
      '<span class="e2"><i></i>' + esc(i18nTpl('틀린 적')) + ' <b>' + kmWrong + '</b></span>' +
      '<span class="e3"><i></i>' + esc(i18nTpl('안 푼 문제')) + ' <b>' + kmNew + '</b></span>' +
      '</div>' +
      '<div class="km-foot"><span>' + esc(i18nTpl('{n}문항', { n: fmtNum(kmTotal) })) + '</span>' +
      '<div class="km-acts">' +
      (kmWrong > 0 ? '<button class="km-btn km-wrong" data-act="km-wrong">' + esc(i18nTpl('틀린 적 {n}개 다시 풀기', { n: kmWrong })) + '</button>' : '') +
      '<button class="km-btn" data-act="open-study">' + esc(i18nTpl('안 푼 문제부터 풀기')) + '</button></div></div>' +
      '</div></section>';

    var at = state.attend || { days: 0, passes: 0 };
    var inWeek = ((at.days - 1) % 7) + 1;
    /* 🎁 500P → 1시간 열람권 — 출금 최소(5,000P)까지 기다리지 않고 바로 쓸 수 있는 보상.
       500P 미만이면 남은 포인트를 숫자로 보여 주고 버튼을 잠근다. */
    var exPts = Math.floor(num(state.points, 0, 0, 1e9));
    var exLeft = Math.max(0, PASS_POINTS - exPts);
    var exPct = Math.min(100, exPts / PASS_POINTS * 100);
    var exN = (state.exchanges || []).length;
    var exLast = exN ? state.exchanges[state.exchanges.length - 1] : null;
    var exFull = (state.shortUses || 0) >= 99;
    var exBtn = exLeft > 0
      ? esc(i18nTpl('{a}P 더 모으면 교환 가능', { a: fmtNum(exLeft) }))
      : (exFull
        ? esc(i18nTpl('긴급 열람은 99회까지 보관할 수 있어요 · 먼저 사용해 주세요'))
        : esc(i18nTpl('{a}P로 1시간 열람권 교환', { a: fmtNum(PASS_POINTS) })));
    /* 🧭 다음 한 걸음 — Kinnu 리뷰(주제를 오가다 깊이가 안 쌓인다) 대응.
       앱이 분야를 정해 주지 않고, 내 기록 중 가장 약한 분야 하나만 근거와 함께
       먼저 보여 준다(누르면 그 분야로 바로 이동). 기록이 없으면 카드를 띄우지 않는다. */
    var nextRow = null;
    Object.keys(state.roomStats || {}).forEach(function (rid) {
      var s = state.roomStats[rid];
      if (!s || !s.a) return;
      var acc = s.c / s.a;
      if (!nextRow || acc < nextRow.acc) nextRow = { rid: rid, acc: acc, a: s.a, c: s.c };
    });
    if (nextRow) {
      var nr = roomOf(nextRow.rid);
      var nrLeft = state.problems.filter(function (p) {
        return p.roomId === nr.id && !state.solved[p.id] && !isHidden(p);
      }).length;
      var nrPct = Math.round(nextRow.acc * 100);
      html += '<section class="sec"><div class="sec-head"><h2>🧭 ' + esc(i18nTpl('다음 한 걸음')) + '</h2>' +
        '<span class="more">' + esc(i18nTpl('가장 약한 분야')) + '</span></div>' +
        '<div class="card next-step">' +
        '<div class="ns-top"><span class="ns-n">' + esc(nr.emoji) + ' ' + esc(nr.name) + '</span>' +
        '<span class="ns-acc">' + nrPct + '%</span></div>' +
        '<div class="ns-bar"><i class="' + (nrPct < 50 ? 'low' : (nrPct >= 80 ? 'high' : '')) + '" style="width:' + nrPct + '%"></i></div>' +
        '<p class="small muted" style="margin-top:8px;line-height:1.5">' +
        (nrLeft > 0
          ? esc(i18nTpl('{a}% 정답률 · 아직 안 푼 {n}문제', { a: nrPct, n: nrLeft }))
          : esc(i18nTpl('이 분야는 다 풀었어요'))) + '</p>' +
        '<button class="btn block ns-btn" data-act="open-room" data-room="' + esc(nr.id) + '">' + esc(i18nTpl('이 분야부터 풀기')) + '</button>' +
        '</div></section>';
    }

    html += '<section class="sec"><div class="sec-head"><h2>🎁 ' + esc(i18nTpl('포인트로 열람권')) + '</h2>' +
      '<span class="more">' + esc(i18nTpl('{a}P → 1시간', { a: fmtNum(PASS_POINTS) })) + '</span></div>' +
      '<div class="card ex-card">' +
      '<div class="ex-top"><span class="ex-art" aria-hidden="true">🎟</span>' +
      '<span class="ex-tx"><b>' + esc(i18nTpl('긴급 열람권 · 1시간')) + '</b>' +
      '<span>' + esc(i18nTpl('{a}P를 쓰면 잠긴 심화 챕터 하나를 1시간 열람합니다.', { a: fmtNum(PASS_POINTS) })) + '</span></span>' +
      '<span class="ex-p">' + fmtNum(PASS_POINTS) + 'P</span></div>' +
      '<div class="ex-bar"><i style="width:' + exPct.toFixed(1) + '%"></i></div>' +
      '<div class="ex-meta"><span>' + esc(i18nTpl('보유 {a}P', { a: fmtNum(exPts) })) + '</span><span>' +
      (exLeft > 0 ? Math.round(exPct) + '%' : esc(i18nTpl('지금 교환할 수 있어요'))) + '</span></div>' +
      '<button class="btn block ex-btn" data-act="exchange-500"' + ((exLeft > 0 || exFull) ? ' disabled' : '') + '>' + exBtn + '</button>' +
      '<div class="ex-count"><span>' + esc(i18nTpl('남은 긴급 열람 {n}회', { n: state.shortUses || 0 })) + '</span>' +
      '<span>' + esc(i18nTpl('포인트 교환 {n}회', { n: exN })) + '</span></div>' +
      (exLast ? '<div class="ex-note">' + esc(i18nTpl('마지막 교환 {d}', { d: ordWhen(exLast.at) })) + '</div>' : '') +
      '<div class="ex-note">' + esc(i18nTpl('포인트로 받은 열람권은 소장판 차액(현금 결제)에서 빠지지 않아요.')) + '</div>' +
      '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>연속 출석</h2><span class="more">7일마다 열람권 1장</span></div>' +
      '<div class="card streakcard">' +
      '<div class="sh"><span class="fl">🔥</span><b>' + esc(i18nTpl('{n}일 연속', { n: at.days })) + '</b>' +
      '<span class="sm">' + (at.days >= 7 ? '이번 주 달성' : esc(i18nTpl('{n}일 남음', { n: 7 - inWeek }))) + '</span></div>' +
      '<div class="streak-dots">' + [1,2,3,4,5,6,7].map(function (i) {
        return '<i class="' + (i <= inWeek ? 'on' : '') + '"></i>';
      }).join('') + '</div>' +
      '<p class="small muted" style="margin-top:9px;line-height:1.55">' + i18nTpl('7일 연속 출석하면 <b>유료 챕터 1개를 24시간 열람</b>할 수 있는 권한을 받습니다. 24시간이 지나면 다시 잠깁니다.') + '</p>' +
      '<div class="stat-line" style="margin-top:8px"><span>출석 보호권</span><b>' + esc(i18nTpl('{a} / {b}장', { a: at.freezes || 0, b: FREEZE_MAX })) + '</b></div>' +
      '<p class="small muted" style="margin-top:7px;line-height:1.5">' + esc(i18nTpl('연속 {a}일마다 보호권 1장이 쌓입니다. 하루를 빼먹어도 보호권이 있으면 연속 출석이 이어집니다(최대 {b}장).', { a: FREEZE_EVERY, b: FREEZE_MAX })) + '</p>' +
      (at.passes > 0
        ? '<div class="passchip">' + esc(i18nTpl('무료 열람권 {n}장 보유 · 전자책 잠금 챕터에서 사용', { n: at.passes })) + '</div>'
        : '') +
      (DEMO ? '<div style="margin-top:11px"><button class="sim-btn" data-act="streak-sim">7일 연속 시뮬레이션</button></div>' : '') +
      '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>내 문제 방어 알림</h2><span class="more">도전자 오답 시 +1P</span></div>' +
      '<div class="card" style="padding:14px 16px">' +
      '<p class="small muted" style="line-height:1.55">누군가 내 문제를 틀리면 바로 알려드립니다. 알림은 홈 상단에 표시되고, 방어 1회당 1P가 적립됩니다.</p>' +
      (DEMO
        ? '<div style="display:flex;gap:8px;margin-top:11px"><button class="sim-btn" data-act="defense-sim">방어 알림 테스트 (2명)</button>' +
          '<button class="sim-btn" data-act="useful-sim">유익함 2개 받기</button></div>'
        : '') +
      '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>운영자 검토</h2><span class="more">신고 3회 → 자동 비공개</span></div>' +
      '<div class="card" style="padding:14px 16px">' +
      '<p class="small muted" style="line-height:1.55">신고 3회가 쌓이면 문제만 <b>자동 비공개(검토 대기)</b>로 돌리고, 포인트 회수는 운영자가 내용을 확인하고 승인한 뒤에 진행합니다. 신고만으로 포인트가 사라지지 않습니다.</p>' +
      '<div class="stat-line"><span>검토 대기</span><b>' + reviewCount + '건</b></div>' +
      (function () {
        var rlog = (state.reportLog || []).slice(-3).reverse();
        if (!rlog.length) return '<p class="small muted" style="line-height:1.5">신고가 들어오면 사유(틀린 정답 / 스팸·광고 / 욕설·비방 / 기타)와 함께 이곳에 쌓입니다.</p>';
        return '<div class="rlog">' + rlog.map(function (r) {
          var pp = findProblem(r.pid);
          var ptxt = pp
            ? (mustBlind(pp) ? '가려진 문제 · 아직 아무도 못 풀었어요' : pp.question.slice(0, 20) + '…')
            : r.pid;
          return '<div class="rlog-row"><span class="rl rl-' + esc(r.code) + '">' + esc(r.label || '기타') + '</span>' +
            '<span class="rt">' + esc(ptxt) + '<em>' + dayLabel(r.ts) + '</em></span></div>';
        }).join('') + '</div>';
      })() +
      (DEMO ? '<button class="sim-btn" data-act="review-sim"' + (reviewCount ? '' : ' disabled') + '>운영자 승인 시뮬레이션</button>' : '') +
      '</div></section>';

    /* 내 문제 성과 — 지분·정산 같은 내부 배분 대신, 책에 실린 내 문제의 반응만 보여준다 */
    var myBook = state.problems.filter(function (p) { return p.mine && isBookProblem(p); });
    html += '<section class="sec"><div class="sec-head"><h2>내 문제 성과</h2><span class="more">전자책 수록</span></div>' +
      '<div class="card" style="padding:14px 16px">';
    if (!myBook.length) {
      html += '<p class="small muted" style="line-height:1.55">아직 전자책에 실린 내 문제가 없어요. 문제를 내고 <b>유익함 2개</b>를 받으면 책에 실립니다.</p>';
    } else {
      myBook.forEach(function (p) {
        html += '<div class="stat-line"><span>' + esc(p.question.slice(0, 20)) + (p.question.length > 20 ? '…' : '') + '</span>' +
          '<b>유익함 ' + p.useful + ' · 정답 ' + p.solves + '</b></div>';
      });
      html += '<div class="stat-line strong"><span>책에 실린 내 문제</span><b>' + myBook.length + '개</b></div>' +
        '<div class="small muted" style="margin-top:6px;line-height:1.5">' + i18nTpl('유익함을 받은 문제가 전자책에 실리고, 책에 {n}개 이상 실리면 <b>검증 출제자</b> 배지가 붙습니다.', { n: VBADGE_MIN }) + '</div>';
    }
    html += '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>출금</h2><span class="more">5,000P 단위</span></div>' +
      '<div class="card" style="padding:14px 16px">' +
      '<div class="stat-line"><span>출금 가능 금액</span><b>' + fmtNum(state.points) + 'P</b></div>' +
      '<div class="stat-line"><span>포인트 환산</span><b>1P = 1원</b></div>' +
      '<button class="btn block" style="margin-top:6px" data-act="withdraw"' + (gap > 0 ? ' disabled' : '') + '>' +
      (gap > 0 ? esc(i18nTpl('{a}P 더 모으면 출금 신청', { a: fmtNum(gap) })) : '출금 신청하기') + '</button>' +
      '<p class="small muted" style="margin-top:9px;line-height:1.5">실제 출금은 사업자등록과 결제사 심사 이후에 열립니다. 지금은 화면 동작을 확인하는 시뮬레이션입니다.</p>' +
      '</div></section>';

    /* 🧾 구매 영수증 — 낸 돈의 기록. 결제 기록이 이 기기에만 남는다는 사실을 숨기지 않고
       주문번호를 보여 준다(Drops 1순위 불만: 평생 구매가 사라졌는데 되살릴 곳이 없음). */
    var ords = orderList();
    var ordSum = 0;
    ords.forEach(function (o) { ordSum += o.amt; });
    var lastOrd = ords.length ? ords[ords.length - 1] : null;
    html += '<section class="sec"><div class="sec-head"><h2>' + esc(i18nTpl('구매 영수증')) + '</h2>' +
      '<span class="more">' + (ords.length ? i18nTpl('{n}건 · 합계 {a}원', { n: ords.length, a: fmtNum(ordSum) }) : esc(i18nTpl('기록 없음'))) + '</span></div>' +
      '<div class="card" style="padding:14px 16px">' +
      (lastOrd
        ? '<div class="stat-line"><span>' + esc(i18nTpl('낸 금액 합계')) + '</span><b>' + wonText(ordSum) + '</b></div>' +
          '<div class="stat-line"><span>' + esc(i18nTpl('마지막 결제')) + '</span><b>' + esc(i18nTpl(ORDER_KINDS[lastOrd.kind])) + ' · ' + esc(dayLabel(lastOrd.at)) + '</b></div>' +
          '<div class="small muted" style="line-height:1.5">' + esc(i18nTpl('주문번호를 캡처해 두면 기기를 바꿔도 복원을 요청할 수 있어요.')) + '</div>'
        : '<p class="small muted" style="line-height:1.55">' + esc(i18nTpl('열람권이나 소장판을 결제하면 여기에 영수증이 남아요.')) + '</p>') +
      '<button class="btn block sec" style="margin-top:8px" data-act="ord-open">' + esc(i18nTpl('영수증 보기')) + '</button>' +
      '</div></section>';

    /* 📦 내 기록 백업·복원 — 기기 변경·저장값 삭제 대비(37일 차) */
    html += backupSectionHtml();

    html += '<section class="sec"><div class="sec-head"><h2>분야별 실력</h2><span class="more">약한 분야부터</span></div>' +
      '<div class="card" style="padding:12px 16px">' + skillRowsHtml() + '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>적립 내역</h2><span class="more">' + (onServer
      ? esc(i18nTpl('{n}건 · 서버', { n: ledgerRows.length }))
      : esc(i18nTpl('{n}건', { n: ledgerRows.length }))) + '</span></div>' +
      '<div class="card" style="padding:2px 16px"><div class="ledger">';
    var rows = ledgerRows.slice().sort(function (a, b) { return b.ts - a.ts; });
    if (!rows.length) html += '<div class="empty-led">' + (onServer ? '서버에 쌓인 적립 내역이 아직 없습니다.' : '아직 내역이 없습니다.') +
      '<span>' + i18nTpl('문제를 하나 맞히면 <b>+5P</b>부터 쌓입니다. 오늘의 {n}문제를 완주하면 <b>+{p}P</b> 더.', { n: DAILY_SET, p: DAILY_BONUS }) + '</span></div>';
    rows.forEach(function (e) {
      var sign = e.amount > 0 ? '+' : (e.amount < 0 ? '−' : '');
      var cls = e.status === 'pending' ? 'hold' : (e.status === 'rejected' ? 'cancel' : (e.amount > 0 ? 'plus' : 'minus'));
      var iconMap = { solve: '✓', author: '✎', defense: '★', payout: '₩', seize: '!', withdraw: '↓', daily: '🔥', review: '↻', pass: '🎟' };
      var statusTxt = e.status === 'pending' ? ' · 검증 대기' : (e.status === 'rejected' ? ' · 운영자 회수' : '');
      html += '<div class="led-row"><span class="ic">' + (iconMap[e.kind] || '·') + '</span>' +
        '<span class="tx"><span class="l">' + esc(ledgerLabelText(e)) + '</span><span class="d">' + dayLabel(e.ts) + statusTxt + '</span></span>' +
        '<span class="am ' + cls + '">' + sign + Math.abs(e.amount) + 'P</span></div>';
    });
    html += '</div></div></section>';

    /* 규칙은 핵심만 — 자세한 설명은 첫 방문 튜토리얼로 옮겼다 */
    html += '<section class="sec"><div class="sec-head"><h2>규칙</h2><button class="more" data-act="tut-open">자세히</button></div>' +
      '<div class="rules" style="margin-top:0"><ul>' +
      '<li>' + i18nTpl('전문 방 정답 <b>+5P</b> · 무료 방(상식·넌센스) <b>+1P</b> · 방어 <b>+1P</b>') + '</li>' +
      '<li>' + i18nTpl('출제 <b>+5P</b>는 <b>유익함 {n}개</b>를 받아야 확정됩니다. 출제는 하루 {m}문제까지.', { n: 2, m: DAILY_LIMIT }) + '</li>' +
      '<li>' + i18nTpl('틀린 문제는 <b>하루 뒤</b> 복습 · 맞히면 사흘 뒤 한 번 더 보고 하루 {n}문제까지 <b>+{p}P</b>', { n: REVIEW_DAILY, p: REVIEW_POINT }) + '</li>' +
      '<li>신고 3회가 쌓이면 문제는 자동 비공개(검토 대기)되고, 포인트 회수는 운영자 승인 후에 진행됩니다.</li>' +
      '<li>' + i18nTpl('유익함은 직접 푼 문제에만 하루 {n}개까지 · 미해결 문제는 <b>48시간</b> 뒤 정답 자동 공개', { n: USEFUL_DAILY }) + '</li>' +
      '<li>' + i18nTpl('최소 출금 {a}P · 1P = 1원', { a: fmtNum(MIN_WITHDRAW) }) + '</li>' +
      '</ul></div>' +
      '<div style="text-align:center;margin-top:14px">' +
      '<button class="sim-btn" data-act="tut-open">이용 안내 다시 보기</button></div>' +
      '<div class="small muted" style="text-align:center;margin-top:10px;line-height:1.5">지금 화면의 문제·랭킹은 데모용 샘플입니다.</div>' +
      '<div style="text-align:center;margin-top:14px">' +
      (DEMO
        ? '<button class="sim-btn" data-act="reset">데모 데이터 초기화</button> ' +
          '<button class="sim-btn" data-act="demo-off">데모 모드 끄기</button>'
        : '<button class="sim-btn" data-act="demo-on">데모 모드 켜기 (시뮬레이션 버튼)</button>') +
      '</div>' +
      '</section>';

    return html;
  }

  /* ---------- 📦 내 기록 백업·복원 (37일 차) ----------
     Pocket Prep·Brainscape 리뷰의 단골 불만: 기기 변경·앱 업데이트·로그인 풀림으로
     '쌓아 둔 진도와 기록이 사라진다'(2026-11 PissedConsumer '진도 유실' · justuseapp 'progress erased').
     이 앱의 기록은 이 기기 브라우저에만 저장되므로, 파일 하나로 내려받아 다른 기기에서
     그대로 불러올 수 있게 한다.
     · 내보내기: 이 앱 표식(app/format)이 든 .json — 서버 세션 값(cloudUser 등)은 뺀다.
     · 불러오기: 파일 크기(8MB)·표식·problems 배열 수를 먼저 확인한 뒤 normalize()로 전부 다시 다듬는다.
       임의의 JSON을 통째로 state에 넣지 않는다 — 포인트·열람권 범위·XSS 문자·__proto__는 normalize가 거른다.
     · 불러오기는 확인 시트에서 한 번 더 동의해야 바뀐다. 포인트·열람권·소장 규칙은 그대로다. */
  var BACKUP_APP = 'field-quiz-book';
  var BACKUP_FORMAT = 1;
  var BACKUP_MAX_BYTES = 8 * 1024 * 1024;
  var BACKUP_MAX_PROBLEMS = 3000;
  /* 기기·세션에 딸린 서버 값은 백업 파일에 넣지 않는다(다른 기기에서 덮어쓰면 안 되는 값) */
  var BACKUP_SKIP = { cloudUser: 1, cloudPushed: 1, cloudPending: 1, pointsAt: 1, cloudLedger: 1, dailyClaimedServer: 1, visitDay: 1, _wAmt: 1 };

  function backupText() {
    var plain = {};
    Object.keys(state).forEach(function (k) {
      if (BACKUP_SKIP[k]) return;
      plain[k] = state[k];
    });
    return JSON.stringify({ app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), state: plain });
  }
  function backupFileName() {
    var d = new Date();
    return 'field-quiz-book-backup-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
  }
  function backupInfo(st) {
    var solved = 0, mine = 0;
    (st.problems || []).forEach(function (p) {
      if (!p) return;
      if (st.solved && st.solved[p.id]) solved++;
      if (p.mine) mine++;
    });
    var bm = 0, wr = 0;
    Object.keys(st.bookmarks || {}).forEach(function (k) { if (st.bookmarks[k]) bm++; });
    Object.keys(st.wrong || {}).forEach(function (k) { if (st.wrong[k]) wr++; });
    return {
      solved: solved, mine: mine, points: st.points || 0, bookmarks: bm, wrong: wr,
      memos: Object.keys(st.notes || {}).length,
      days: (st.attend && st.attend.days) || 0, orders: (st.orders || []).length
    };
  }
  function exportBackup() {
    try {
      var blob = new Blob([backupText()], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = backupFileName();
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try { document.body.removeChild(a); } catch (e) { /* 무시 */ }
        try { URL.revokeObjectURL(url); } catch (e2) { /* 무시 */ }
      }, 1500);
      toast(i18nTpl('백업 파일을 내려받았어요'));
    } catch (e) {
      toast(i18nTpl('백업 파일을 읽지 못했어요'));
    }
  }
  function backupReject() {
    ui.backup = null;
    toast(i18nTpl('백업 파일을 읽을 수 없어요. 이 앱에서 내보낸 .json 파일을 골라 주세요.'));
  }
  function parseBackup(text) {
    if (typeof text !== 'string' || !text || text.length > BACKUP_MAX_BYTES) return null;
    var obj;
    try { obj = JSON.parse(text); } catch (e) { return null; }
    if (!obj || typeof obj !== 'object' || obj.app !== BACKUP_APP || obj.format !== BACKUP_FORMAT) return null;
    var st = obj.state;
    if (!st || typeof st !== 'object' || Array.isArray(st)) return null;
    if (!Array.isArray(st.problems) || !st.problems.length || st.problems.length > BACKUP_MAX_PROBLEMS) return null;
    var clean;
    try { clean = normalize(st); } catch (e2) { return null; }
    if (!clean) return null;
    if (clean._wAmt != null) delete clean._wAmt;
    var at = '';
    if (typeof obj.exportedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(obj.exportedAt)) at = obj.exportedAt.slice(0, 10);
    return { state: clean, at: at, info: backupInfo(clean) };
  }
  function handleBackupFile(file) {
    if (!file) return;
    if (file.size > BACKUP_MAX_BYTES) { toast(i18nTpl('백업 파일이 너무 커요 (최대 8MB)')); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var got = parseBackup(String(reader.result || ''));
      if (!got) { backupReject(); return; }
      ui.backup = got;
      ui.sheet = 'backup';
      renderOverlay();
    };
    reader.onerror = function () { toast(i18nTpl('백업 파일을 읽지 못했어요')); };
    reader.readAsText(file);
  }
  function applyBackup() {
    var b = ui.backup;
    if (!b || !b.state) { toast(i18nTpl('불러올 백업이 없어요')); return; }
    ui.backup = null;
    ui.sheet = null;
    /* 화면·세션을 함께 정리한다 — 복원 전에 열려 있던 문제·다시 풀기·오늘의 세트·맞짱·티어·SOS
       세션이 남아 이전 상태의 문제 id를 가리키지 않게(진행 중 타이머도 멈춘다). */
    ui.quiz = null; ui.reader = null; ui.flash = null;
    ui.retry = null; ui.daily = null; ui.dailyResult = null;
    ui.duel = null; ui.duelIntro = null; ui.duelResult = null;
    ui.tierQuiz = null; ui.tierResult = null;
    ui.sosOpen = null; ui.zoom = null;
    ui.nbQuery = '';
    ui.nbDay = null;
    clearUndo();   /* 40일 차 — 백업으로 상태를 갈아 끼우면 이전 상태를 가리키던 되돌리기는 버린다 */
    clearInterval(quizTimer); clearInterval(tierTimer); clearInterval(duelTimer);
    state = b.state;
    ensureAttendance();
    ensureDaily();
    save();
    render();
    renderOverlay();
    var info = backupInfo(state);
    toast(i18nTpl('백업을 불러왔어요 · 푼 문제 {a} · 수첩 {b}', { a: info.solved, b: info.bookmarks }));
  }
  function backupSheet() {
    var b = ui.backup;
    if (!b) return '';
    var inf = b.info;
    function row(label, val) {
      return '<div class="stat-line"><span>' + esc(i18nTpl(label)) + '</span><b>' + val + '</b></div>';
    }
    return '<div class="sheet-wrap" data-act="sheet-close"><div class="sheet bk-sheet" data-stop="1" role="dialog" aria-modal="true" aria-label="' + esc(i18nTpl('백업 불러오기')) + '">' +
      '<h3>📦 ' + esc(i18nTpl('백업 불러오기')) + '</h3>' +
      '<div class="sub">' + esc(i18nTpl('이 백업으로 이 기기의 기록을 바꿀까요?')) + '</div>' +
      '<div class="bk-sum">' +
      row('푼 문제', inf.solved) +
      row('내 수첩', inf.bookmarks) +
      row('오답 노트', inf.wrong) +
      row('내 메모', inf.memos) +
      row('연속 출석', esc(i18nTpl('{n}일 연속', { n: inf.days }))) +
      row('내가 낸 문제', inf.mine) +
      row('구매 영수증', esc(i18nTpl('{n}건', { n: inf.orders }))) +
      (b.at ? row('백업 날짜', esc(b.at)) : '') +
      '</div>' +
      '<div class="ord-note bk-warn">' + esc(i18nTpl('지금 이 기기의 기록은 백업 내용으로 바뀝니다. 되돌릴 수 없어요.')) + '</div>' +
      '<div class="acts" style="margin-top:12px">' +
      '<button class="btn sec" data-act="sheet-close">' + esc(i18nTpl('취소')) + '</button>' +
      '<button class="btn" data-act="backup-confirm">' + esc(i18nTpl('이 백업 불러오기')) + '</button>' +
      '</div></div></div>';
  }
  function backupSectionHtml() {
    var inf = backupInfo(state);
    return '<section class="sec"><div class="sec-head"><h2>📦 ' + esc(i18nTpl('내 기록 백업')) + '</h2>' +
      '<span class="more">' + esc(i18nTpl('기기 변경·저장값 삭제 대비')) + '</span></div>' +
      '<div class="card bk-card" style="padding:14px 16px">' +
      '<p class="small muted" style="line-height:1.55">' + esc(i18nTpl('푼 문제·수첩·오답 노트·출석·티어·내가 낸 문제·영수증을 파일 하나로 내려받아, 다른 기기에서 불러올 수 있어요.')) + '</p>' +
      '<div class="bk-now">' + esc(i18nTpl('푼 문제 {a} · 수첩 {b} · 출석 {d}일', { a: inf.solved, b: inf.bookmarks, d: inf.days })) + '</div>' +
      '<div class="bk-acts">' +
      '<button class="btn block" data-act="backup-export">' + esc(i18nTpl('내 기록 내보내기 (.json)')) + '</button>' +
      '<button class="btn block sec" data-act="backup-import">' + esc(i18nTpl('백업 파일 불러오기')) + '</button>' +
      '</div>' +
      '<p class="small muted" style="margin-top:9px;line-height:1.5">' + esc(i18nTpl('백업 파일에는 이 기기에 저장된 내 기록만 들어 있어요. 남에게 공유하지 마세요.')) + '</p>' +
      '<input id="backupFile" class="bk-file" type="file" accept="application/json,.json" hidden aria-hidden="true" tabindex="-1">' +
      '</div></section>';
  }

  /* ---------- 렌더 ---------- */
  function render() {
    var screen = $('#screen');
    var y = screen.scrollTop;
    if (ui.tab === 'rooms') screen.innerHTML = ui.roomId ? viewRoom() : viewRooms();
    else if (ui.tab === 'add') screen.innerHTML = viewAdd();
    else if (ui.tab === 'ebook') screen.innerHTML = viewEbook();
    else if (ui.tab === 'notebook') screen.innerHTML = viewNotebook();
    else if (ui.tab === 'tier') screen.innerHTML = viewTier();
    else if (ui.tab === 'sos') screen.innerHTML = viewSos();
    else if (ui.tab === 'workshop') { screen.innerHTML = viewWorkshop(); ws3Mount(); }
    else screen.innerHTML = viewPoints();
    screen.scrollTop = y;
    if (ui.tab !== 'workshop') ws3Pause();
    if (ui.tab === 'tier' && document.getElementById('ws-card-art')) setTimeout(ws3CardArt, 40);
    renderAppbar();
    renderTabbar();
    renderOverlay();
    if (!isKO() && PACK[LANG]) { translateDom($('#appbar')); translateDom($('#tabbar')); translateDom(screen); }
  }

  /* ---------- 퀴즈 오버레이 ---------- */
  var quizTimer = null;
  var lastSubmitMono = 0;   /* 직전 제출 시각(단조 시계) — 연속 초고속 제출 판별 */

  /* ---------- 10초 챌린지 결과 ---------- */
  function fmtSec(ms) {
    if (ms == null || !isFinite(ms)) return '';
    return ms < 1000 ? i18nTpl('1초 이내') : i18nTpl('{n}초', { n: (ms / 1000).toFixed(1) });
  }
  /* 오늘 정답 수와 평균 풀이 시간 — 정답 적립 기록(ledger)만 센다. 없는 값을 지어내지 않는다. */
  function solveStats() {
    var n = 0, sum = 0, cnt = 0;
    state.ledger.forEach(function (e) {
      if (e.kind !== 'solve' || e.status !== 'done' || dayLabel(e.ts) !== '오늘') return;
      n++;
      if (typeof e.ms === 'number' && e.ms >= 0) { sum += e.ms; cnt++; }
    });
    return { n: n, avg: cnt ? sum / cnt : null };
  }
  /* 이 문제를 맞히는 데 걸린 시간 (기록이 없으면 null) */
  function solveMs(pid) {
    var ms = null;
    state.ledger.forEach(function (e) {
      if (e.problemId === pid && e.kind === 'solve' && e.status === 'done' && typeof e.ms === 'number') ms = e.ms;
    });
    return ms;
  }
  function statsLine() {
    var st = solveStats();
    return i18nTpl('오늘 {n}문제 정답', { n: st.n }) + (st.avg != null ? ' · ' + i18nTpl('평균 {t}', { t: fmtSec(st.avg) }) : '');
  }
  function appUrl() {
    return location.origin + location.pathname;
  }
  /* 카톡·오픈채팅·커뮤니티에 그대로 붙여넣는 문구. 가려진 문제의 본문은 절대 넣지 않는다. */
  /* 47일 차 — 복사되는 공유 문구도 화면과 같은 언어로 만든다(46일 차 잔여: 클립보드 문구 한국어 고정).
     문장 틀은 사전 키로 두고 숫자·이름은 vars로 채운다. ko는 원문 그대로. */
  function challengeText(pid) {
    var head = i18nTpl('🧠 10초 현장 퀴즈 챌린지');
    var tag = i18nTpl('#현장지식퀴즈북');
    var st = solveStats();
    var stat = st.n > 0 ? statsLine() : '';
    if (!pid) {
      return head + '\n' + (stat || i18nTpl('현장 실무 지식, 10초 안에 풀어보세요')) + '\n' +
        (stat ? i18nTpl('현장 실무 지식, 10초 안에 맞혀보세요') + '\n' : '') + appUrl() + '\n' + tag;
    }
    var p = findProblem(pid);
    if (!p) return '';
    var r = roomOf(p.roomId);
    var correct = state.picks[pid] === p.answer;
    var ms = correct ? solveMs(pid) : null;
    var mine = i18nTpl(correct ? '정답' : '이번엔 못 맞힘') + (ms != null ? ' · ' + fmtSec(ms) : '');
    return head + '\n' + r.emoji + ' ' + r.name + ' · ' + mine + '\n' +
      (stat ? stat + '\n' : '') +
      i18nTpl('이 문제, 10초 안에 맞힐 수 있나요?') + '\n' + shareLink(p.id) + '\n' + tag;
  }
  function copyChallenge(pid) {
    var text = challengeText(pid);
    if (!text) { toast('공유할 결과가 아직 없어요.'); return; }
    copyText(text).then(function (ok) {
      toast(ok ? '10초 챌린지 문구를 복사했어요. 카톡·오픈채팅에 붙여넣으세요.' : '복사가 막혔어요. 공유 버튼을 눌러 주세요.');
    });
  }
  /* 현장 가이드 배너 — 정답·해설 아래, 그리고 전자책 마지막 장에서만 */
  function guideBanner() {
    return '<div class="guide">' +
      '<div class="g-head"><span class="g-ic">📘</span>' +
      '<span class="g-tx"><b>로봇 시운전·티칭 현장 가이드</b>' +
      '<span>0~1년 차가 화면 순서대로 따라 하는 252쪽 · 목차와 기초 점검 퀴즈 3문항은 무료</span></span></div>' +
      '<div class="g-acts">' +
      '<a class="g-btn" href="' + GUIDE_URL + '" target="_blank" rel="noopener noreferrer">' + esc(i18nTpl('무료로 보기', {})) + '</a>' +
      '<a class="g-link" href="' + GUIDE_SAMPLE_URL + '" target="_blank" rel="noopener noreferrer">' + esc(i18nTpl('영문 맛보기 PDF 14쪽', {})) + '</a>' +
      '</div></div>';
  }

  function paintTimer(rem, span) {
    var num = document.getElementById('timerNum');
    var ring = document.getElementById('timerRing');
    var wrap = document.getElementById('timerWrap');
    if (!num || !ring) return;
    var total = span || 10;
    var r = 23, c = 2 * Math.PI * r;
    num.textContent = Math.ceil(rem) + '';
    ring.setAttribute('stroke-dasharray', c.toFixed(1));
    ring.setAttribute('stroke-dashoffset', (c * (1 - rem / total)).toFixed(1));
    ring.setAttribute('stroke', rem <= 3 ? '#d43b3b' : '#2b59ff');
    if (wrap) wrap.classList.toggle('danger', rem <= 3);
  }

  /* leftMs를 주면 그 시간만큼만 준다 (열람 기록이 있는 문제 재진입용) */
  function startQuizTimer(leftMs) {
    var span = (leftMs == null ? BLIND_MS : leftMs) / 1000;
    var t0 = mono();
    if (ui.quiz) ui.quiz.startedAt = t0;
    clearInterval(quizTimer);
    paintTimer(span, span);
    quizTimer = setInterval(function () {
      if (!ui.quiz || ui.quiz.blind) { clearInterval(quizTimer); return; }
      var rem = span - (mono() - t0) / 1000;
      if (rem <= 0) {
        clearInterval(quizTimer);
        paintTimer(0, span);
        answerQuiz(-1, true);
        return;
      }
      paintTimer(rem, span);
    }, 80);
  }

  function openQuiz(pid, daily, study) {
    var p = findProblem(pid);
    if (!p) return;
    /* 다른 문제로 넘어갈 때 이전 문제의 타이머가 새 문제를 시간 초과시키지 않게 정리 */
    clearInterval(quizTimer);
    /* 검토 대기·회수된 문제는 알림·딥링크·내부 호출 어느 경로로도 열지 않는다 */
    if (isHidden(p)) { ui.daily = null; toast('이 문제는 지금 공개되지 않아요.'); return; }
    ui.daily = daily || null;
    var answered = !!state.solved[pid];
    var blind = mustBlind(p);
    var seenAt = (state.reveals || {})[pid];

    /* 🔓 제작자 전체 열람 — 미해결 문제는 풀이·적립·서버 기록에 손대지 않고 읽기 전용으로 연다.
       10초 게이트·타이머를 걸지 않고 답을 고를 수 없게 해서 solves·포인트가 오르지 않는다. */
    if (OWNER && !answered && (p.solves || 0) === 0) {
      ui.quiz = { id: pid, answered: false, blind: false, ownerView: true, choice: null, timedOut: false };
      renderOverlay();
      return;
    }

    /* 이미 한 번 열어본 미해결 문제: 남은 시간만 주고, 이미 지났으면 시간 초과 처리 */
    if (blind && seenAt) {
      var leftMs = BLIND_MS - (Date.now() - seenAt);
      if (leftMs <= 0) {
        var r = recordAnswer(p, -1, true);
        ui.quiz = { id: pid, answered: true, blind: false, choice: -1, timedOut: true };
        save();
        renderOverlay();
        toast('열람한 지 10초가 지나 시간 초과로 처리됐어요.');
        return;
      }
      ui.quiz = { id: pid, answered: false, blind: false, choice: null, timedOut: false, study: !!study };
      renderOverlay();
      startQuizTimer(leftMs);
      return;
    }

    ui.quiz = {
      id: pid, answered: answered, blind: blind, study: !!study,
      /* 이미 푼 문제를 다시 열었을 뿐 — 이번에 적립된 포인트가 아니므로 결과 머리의 +P 배지·콤보를 보여 주지 않는다 */
      reopen: answered,
      choice: answered ? (state.picks[pid] == null ? -1 : state.picks[pid]) : null,
      timedOut: answered && state.picks[pid] === -1
    };
    renderOverlay();
    if (answered) paintTimer(0);
    else if (!blind) startQuizTimer();   /* 이미 풀린 문제는 기존처럼 바로 10초 */
  }

  /* 도전하기를 눌러 문제를 연 순간부터 10초 예산이 흐른다 */
  function revealChallenge() {
    if (!ui.quiz || !ui.quiz.blind) return;
    var pid = ui.quiz.id;
    state.reveals = state.reveals || {};
    if (!state.reveals[pid]) state.reveals[pid] = Date.now();
    ui.quiz.blind = false;
    save();
    renderOverlay();
    startQuizTimer();
  }

  function recordAnswer(p, idx, timedOut, ms, review, rapid, retry) {
    var correct = !timedOut && idx === p.answer;
    weekLogPush(p, correct);   /* 📈 이번 주 리포트 — 내 문제는 세지 않는다 */
    /* 티어 경험치 — 정답을 맞힐 때마다 쌓인다. 포인트·문제 풀이 수와 무관한 재미 요소다.
       (내가 낸 문제는 제외 — 자기 문제로 게이지를 채우는 것은 실력이 아니다.
        다시 풀기도 제외 — 같은 문제를 반복해 게이지를 채우지 못한다) */
    if (correct && !p.mine && !retry) tierGain();
    /* 사람이 30자 넘는 현장 문제를 읽고 0.4초 안에 고를 수는 없다. 직전 제출과 0.7초 안에
       이어진 제출도 사람의 풀이로 보지 않는다. 적립만 막고 풀이 기록은 남긴다(서버도 같은 기준). */
    var tooFast = correct && ((ms != null && ms < SUBMIT_MIN_MS) || !!rapid);
    /* 내가 낸 문제는 직접 풀어도 포인트·방어 적립 없음 (자기 적립 어뷰징 차단) */
    if (p.mine) {
      state.solved[p.id] = true;
      state.tried[p.id] = true;
      state.picks[p.id] = idx;
      if (state.reveals) delete state.reveals[p.id];
      return { correct: correct, gain: 0, self: true };
    }
    var prevPick = has(state.picks, p.id) ? state.picks[p.id] : null;
    state.solved[p.id] = true;
    state.picks[p.id] = idx;
    if (state.reveals) delete state.reveals[p.id];

    /* 🔁 다시 풀기(36일 차 · Knowt '틀린 것만 다시'·Vocabulary.com '찜한 목록 연습') —
       방금 틀렸거나 수첩에 찜해 둔 문제를 그 자리에서 한 번 더 푼다.
       적립·풀이 수·방어 수·티어·콤보·간격 반복 승급은 건드리지 않는다(포인트는 문제당 한 번,
       오늘 틀린 문제는 내일 복습 그대로). 틀리면 오답 노트에 담아 내일 다시 나오게 한다.
       이전에 고른 답(state.picks)은 그대로 둬 오늘의 결과 기록이 바뀌지 않게 한다. */
    if (retry) {
      if (prevPick == null) delete state.picks[p.id]; else state.picks[p.id] = prevPick;
      if (!correct) {
        state.wrong[p.id] = true;
        missBump(p.id);
        srsSchedule(p.id, SRS_IV[1]);
        return { correct: false, gain: 0, retry: true };
      }
      return { correct: true, gain: 0, retry: true };
    }

    /* 복습 모드 — 이미 한 번 본 문제를 다시 푸는 것.
       문제의 풀이 수·방어 수는 건드리지 않고, 맞히면 복습 목록에서 빠지며
       하루 3문제까지 1P를 준다(같은 문제는 한 번만). */
    if (review) {
      if (!correct) { missBump(p.id); srsSchedule(p.id, SRS_IV[1]); return { correct: false, gain: 0, review: true }; }
      if (!has(state.wrong, p.id)) return { correct: true, gain: 0, review: true, done: true };
      /* 🧠 맞혔으면 바로 끝이 아니라 사흘 뒤 한 번 더 본다 — 완전 정복 전 마지막 확인.
         이미 사흘 예약이 있었던 문제(2회째 맞힘)는 여기서 완전 정복 처리한다.
         사흘 예약이 생기는 동안에는 state.wrong에 그대로 둔다 — 예약 시간이 되면
         복습 목록에 다시 나타나고, 그때 또 맞히면 목록에서 빠진다. */
      if (srsStageOf(p.id) >= 2) { srsClear(p.id); delete state.wrong[p.id]; missClear(p.id); }
      else srsSchedule(p.id, 2);   /* 사흘 뒤 예약 — SRS_IV[2]=3(일)이 아니라 '단계 2'를 넘긴다 */
      var rt = todayKey();
      if (!state.reviewDay || state.reviewDay.d !== rt) state.reviewDay = { d: rt, n: 0 };
      var rgain = 0;
      if (state.reviewDay.n < REVIEW_DAILY) {
        state.reviewDay.n += 1;
        rgain = REVIEW_POINT;
        state.points += rgain;
        addLedger('복습 완료 · ' + roomOf(p.roomId).name, rgain, 'review', { problemId: p.id, roomId: p.roomId });
      }
      return { correct: true, gain: rgain, review: true, done: true };
    }

    /* 적립은 문제당 한 번. solved 같은 표시를 지우고 다시 풀어도
       tried(도전 이력)와 적립 내역(ledger)이 남아 있어 다시 적립되지 않는다. */
    var first = !has(state.tried, p.id);
    state.tried[p.id] = true;
    var gain = roomOf(p.roomId).free ? 1 : 5;

    /* 분야별 실력 — 같은 문제를 다시 푼 것은 세지 않는다(처음 도전만) */
    if (first) {
      var rs = state.roomStats[p.roomId] || (state.roomStats[p.roomId] = { a: 0, c: 0 });
      rs.a += 1;
      if (correct) rs.c = Math.min(rs.a, (rs.c || 0) + 1);
    }
    /* 연속 정답(콤보)과 개인 최고 기록 */
    if (correct) {
      state.combo = (state.combo || 0) + 1;
      if (state.combo > (state.bestCombo || 0)) state.bestCombo = state.combo;
      if (ms != null && isFinite(ms) && ms >= SUBMIT_MIN_MS && (!state.bestMs || Math.round(ms) < state.bestMs)) {
        state.bestMs = Math.round(ms);
      }
    } else {
      state.combo = 0;
      /* 🧠 간격 반복 예약 — 복습 밖에서 틀린 문제는 '하루 뒤 다시'가 기본이다.
         복습 화면에서의 오답은 위 review 분기에서 이미 처리된다(여기서 예약을 다시
         만들면 사흘 예약이 하루 예약으로 되돌아가 무한 미루기가 된다). */
      if (!review) srsSchedule(p.id, SRS_IV[1]);
    }

    if (correct && !review) {
      delete state.wrong[p.id];
      missClear(p.id);
      srsClear(p.id);   /* 정답이면 간격 반복 예약도 끝낸다(복습 완료 = 목록에서 빠짐) */
      if (!first || hasSolveRecord(p.id)) { gain = 0; return { correct: true, gain: 0, repeat: true, fast: tooFast }; }
      /* 아무도 못 맞힌 문제를 내가 처음 맞혔다면 '최초 해결자'로 남긴다 */
      if ((p.solves || 0) === 0 && !p.firstSolver) p.firstSolver = MY_NICK;
      p.solves = (p.solves || 0) + 1;
      if (tooFast) {
        addLedger('정답 · 너무 빠른 제출(적립 제외) · ' + roomOf(p.roomId).name, 0, 'solve', {
          problemId: p.id, roomId: p.roomId,
          ms: (ms == null || !isFinite(ms)) ? undefined : Math.round(Math.max(0, Math.min(BLIND_MS, ms)))
        });
        return { correct: true, gain: 0, fast: true };
      }
      state.points += gain;
      addLedger('정답 적립 · ' + roomOf(p.roomId).name, gain, 'solve', {
        problemId: p.id, roomId: p.roomId,
        ms: (ms == null || !isFinite(ms)) ? undefined : Math.round(Math.max(0, Math.min(BLIND_MS, ms)))
      });
    } else {
      if (first) p.defenses = (p.defenses || 0) + 1;
      state.wrong[p.id] = true;
      missBump(p.id);
    }
    return { correct: correct, gain: gain, fast: tooFast };
  }

  /* 이 문제로 이미 적립된 정답 기록이 있는가 (적립 내역 기준) */
  function hasSolveRecord(pid) {
    return state.ledger.some(function (e) {
      return e.problemId === pid && e.kind === 'solve' && e.status !== 'rejected';
    });
  }

  /* ---------- 🧠 간격 반복 복습 (Brainscape식 3단계 축약판) ----------
     틀린 문제를 '하루 뒤' → 맞히면 '사흘 뒤' → 또 맞히면 '완전 정복'으로 넘긴다.
     목록이 계속 쌓여 부담이 되지 않게 기기당 최대 SRS_MAX개만 보관한다. */
  function srsMap() {
    if (!state.srs || typeof state.srs !== 'object') state.srs = dict();
    return state.srs;
  }
  /* stage: 1 = 하루 뒤(틀림 직후), 2 = 사흘 뒤(1회 맞힘), 0 = 예약 없음 */
  function srsStageOf(pid) {
    var m = srsMap(), e = m[pid];
    if (!e || typeof e !== 'object') return 0;
    var st = Math.floor(num(e.s, 1, 1, 2));
    /* at 도래 여부와 무관하게 '몇 단계까지 왔는지'를 본다 — 도래한 예약을
       1단계로 되돌리지 않으려는 목적이다(맞힘 → 사흘 → 완전 정복 순서 유지) */
    return st;
  }
  function srsSchedule(pid, stage) {
    if (!pid || !stage) return;
    var m = srsMap();
    var prev = m[pid];
    /* 이미 예약된 문제는 '미루지 않는다' — 단, 한 단계 올라가는 예약(1→2)은 갱신한다.
       같은 단계로 다시 예약하는 것(틀림 반복)은 최초 예약을 유지해 무한 미루기를 막는다. */
    if (prev && typeof prev === 'object') {
      var prevStage = Math.floor(num(prev.s, 1, 1, 2));
      if (stage <= prevStage) return;
      delete m[pid];
    }
    m[pid] = { s: stage === 2 ? 2 : 1, at: Math.round(Date.now() + (stage === 2 ? 3 : 1) * SRS_DAY) };
    var keys = Object.keys(m);
    if (keys.length > SRS_MAX) {
      keys.slice(0, keys.length - SRS_MAX).forEach(function (k) { delete m[k]; });
    }
  }
  function srsClear(pid) {
    var m = srsMap();
    if (has(m, pid)) delete m[pid];
  }
  /* 복습 목록 = 지금 '다시 풀 시간이 된' 문제만. 예약 시간이 안 된 문제는 목록에서 숨지만
     state.wrong에는 그대로 남는다(예약 시간이 되면 다시 나타난다). */
  function srsDue(pid) {
    var m = srsMap(), e = m[pid];
    if (!e || typeof e !== 'object') return true;
    var at = Math.floor(num(e.at, 0, 0, Date.now() + 366 * SRS_DAY));
    return at < Date.now();
  }
  /* 📅 복습 예정 (41일 차) — 오답 노트에 다가오는 복습 부담을 날짜별로 미리 보여 준다.
     WaniKani의 'Review Forecast'와 '복습이 산처럼 쌓여 번아웃' 리뷰에서 착안했다.
     읽기 전용 계산이라 저장값·포인트·권한과는 무관하다(새 저장 키 0).
     반환값: 0 = 오늘 도래, 1 = 내일, 3 = 사흘 뒤 … */
  function srsDaysLeft(pid) {
    var m = srsMap(), e = m[pid];
    if (!e || typeof e !== 'object') return 0;
    var at = Math.floor(num(e.at, 0, 0, Date.now() + 366 * SRS_DAY));
    var left = at - Date.now();
    if (left <= 0) return 0;
    return Math.max(1, Math.ceil(left / SRS_DAY));
  }
  /* 오답 노트에 남은 문제를 도래한 날짜별로 센다 — { order: [0, 1, 3], n: { d0: 2, d1: 1, d3: 3 } } */
  function srsForecast() {
    var counts = {}, order = [];
    weakList().forEach(function (p) {
      var d = srsDaysLeft(p.id);
      var k = 'd' + d;
      if (!has(counts, k)) { counts[k] = 0; order.push(d); }
      counts[k] += 1;
    });
    order.sort(function (a, b) { return a - b; });
    return { order: order, n: counts };
  }
  function srsDayLabel(d) {
    if (d <= 0) return i18nTpl('오늘');
    if (d === 1) return i18nTpl('내일');
    return i18nTpl('{d}일 뒤', { d: d });
  }

  /* ---------- 오답 복습 ---------- */
  /* 문제별 오답 횟수 — '몇 번 틀렸는지'만 센다. 포인트·풀이 수와 무관하고,
     오답 노트 정렬과 '3번 틀림' 표시에만 쓴다(Memrise의 Difficult Words 참고). */
  function missMap() {
    if (!state.miss || typeof state.miss !== 'object') state.miss = dict();
    return state.miss;
  }
  function missOf(pid) {
    var m = missMap(), v = m[pid];
    return typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(MISS_MAX, Math.floor(v))) : 0;
  }
  function missBump(pid) {
    if (!pid) return;
    var m = missMap();
    m[pid] = Math.min(MISS_MAX, missOf(pid) + 1);
  }
  function missClear(pid) {
    var m = missMap();
    if (has(m, pid)) delete m[pid];
  }
  /* 오답 노트 — 지금 복습 목록에 남아 있는 문제 전부(예약 대기 포함).
     지금 풀 수 있는 문제를 먼저, 그 안에서 많이 틀린 순 → 최근 출제 순. */
  /* 오답 노트에 올라가는 문제 — 지식 지도의 '틀린 적', 홈 타일 '오답 N', 오늘 복습 목록이
     모두 이 함수 하나를 쓴다(숫자와 목록 일치).
     45일 차: 무료 방(상식·넌센스) 오답도 포함한다. 전에는 weakList가 무료 방을 빠뜨려
     지도에 '틀린 적 1'이 남는데 오답 노트는 0줄이었고, 복습으로 지울 경로가 없었다.
     숨김(seized·검토 대기)·운영자 숨김·내가 낸 문제는 계속 빠진다(복습 대상이 아니다). */
  function isWrongBook(p) {
    return !!p && has(state.wrong, p.id) && !isHidden(p) && !isModHidden(p) && !p.mine;
  }
  function weakList() {
    return state.problems.filter(isWrongBook).sort(function (a, b) {
      var da = srsDue(a.id) ? 0 : 1, db = srsDue(b.id) ? 0 : 1;
      if (da !== db) return da - db;
      var ma = missOf(a.id), mb = missOf(b.id);
      if (ma !== mb) return mb - ma;
      return b.createdAt - a.createdAt;
    });
  }
  function wrongList() {
    return state.problems.filter(function (p) { return isWrongBook(p) && srsDue(p.id); });
  }
  /* 예약까지 남은 문제 수 — 홈 복습 줄의 'N개 예약' 표시에 쓴다 */
  function srsWaitingCount() {
    return state.problems.filter(function (p) { return isWrongBook(p) && !srsDue(p.id); }).length;
  }
  function openReview(pid) {
    var p = findProblem(pid);
    if (!p || !has(state.wrong, p.id) || isHidden(p)) return;
    clearInterval(quizTimer);
    ui.daily = null;
    ui.quiz = { id: pid, answered: false, blind: false, choice: null, timedOut: false, review: true, gain: 0 };
    renderOverlay();
    startQuizTimer();
  }
  function nextReview(excludeId) {
    var list = wrongList().filter(function (p) { return p.id !== excludeId; });
    list.sort(function (a, b) { return b.createdAt - a.createdAt; });
    return list[0] || null;
  }

  /* ---------- 🔁 다시 풀기 (36일 차) ----------
     Knowt 리뷰(2026-10-12 App Store): "세트를 마치자마자 틀린 것이나 별표 한 것을 다시 보고 싶다",
     Knowt 도움말의 '틀린 문제만 다시 응시' 와 Vocabulary.com 의 '찜한 목록을 언제든 다시 연습,
     어려운 항목은 자동으로 복습 목록에' 에서 착안했다.
     · 오늘의 5문제 완주 결과 → 틀린 문제만 다시 풀기
     · 내 수첩(찜한 문제) → 다시 풀기
     적립·풀이 수·간격 반복 승급은 그대로이고(내일 복습 일정 불변), 틀리면 오답 노트에 담긴다.
     미해결 문제(가림 대상)는 수첩에서도 다시 풀기 대상이 아니다 — 10초 도전 게이트를 우회하지 못한다. */
  function openRetry(pid) {
    var p = findProblem(pid);
    if (!p || isHidden(p) || mustBlind(p) || !state.solved[pid]) return;
    clearInterval(quizTimer);
    ui.daily = null;
    ui.quiz = {
      id: pid, answered: false, blind: false, choice: null, timedOut: false,
      retry: true, retryFrom: ui.retry ? ui.retry.from : '', gain: 0
    };
    renderOverlay();
    startQuizTimer();
  }
  function startDailyRetry() {
    var d = ui.dailyResult;
    if (!d) return;
    var ids = [];
    d.rows.forEach(function (r) {
      if (!r.done || r.ok) return;
      var p = findProblem(r.id);
      if (p && !isHidden(p) && !mustBlind(p) && state.solved[r.id]) ids.push(r.id);
    });
    if (!ids.length) { toast(i18nTpl('지금 다시 풀 수 있는 틀린 문제가 없어요')); return; }
    /* 결과 시트는 잠시 숨기고(시트가 퀴즈 위에 깔린다) 세션에 담아 둔다 — 나가거나 마치면 돌아온다 */
    ui.retry = { ids: ids, i: 0, from: 'daily', sheet: d };
    ui.dailyResult = null;
    openRetry(ids[0]);
  }
  function startNotebookRetry(pid) {
    var p = findProblem(pid);
    if (!p || isHidden(p) || mustBlind(p) || !state.solved[pid] || p.mine || !isBookmark(p)) {
      toast(i18nTpl('지금은 이 문제를 다시 풀 수 없어요'));
      return;
    }
    var ids = notebookList().filter(function (x) {
      return !x.mine && !!state.solved[x.id] && !mustBlind(x);
    }).map(function (x) { return x.id; });
    var i = ids.indexOf(pid);
    if (i < 0) { ids = [pid]; i = 0; }
    ui.retry = { ids: ids, i: i, from: 'notebook' };
    openRetry(pid);
  }
  /* 47일 차 — 수첩 검색 결과를 그대로 '다시 풀기' 세션으로 연다(Anki 필터 덱: 검색 → 그 문제만 학습).
     찾은 줄 중 다시 풀 수 있는 것(이미 푼 문제 · 가림 아님 · 내 문제 아님)만 담는다. 저장값 0. */
  function foundRetryIds(st) {
    if (!st || st.tab !== 'save') return [];
    return st.shown.filter(function (p) {
      return p && !p.mine && !!state.solved[p.id] && !mustBlind(p) && !isHidden(p);
    }).map(function (p) { return p.id; });
  }
  function startFoundRetry() {
    var ids = foundRetryIds(nbTabState());
    if (!ids.length) { toast(i18nTpl('지금은 이 문제를 다시 풀 수 없어요')); return; }
    ui.retry = { ids: ids, i: 0, from: 'search' };
    openRetry(ids[0]);
  }
  function retryHasNext() {
    var s = ui.retry;
    if (!s) return null;
    for (var i = s.i + 1; i < s.ids.length; i++) {
      var p = findProblem(s.ids[i]);
      if (p && !isHidden(p) && !mustBlind(p)) return p;
    }
    return null;
  }
  function retryNext() {
    var s = ui.retry;
    if (!s) return;
    for (var i = s.i + 1; i < s.ids.length; i++) {
      var p = findProblem(s.ids[i]);
      if (p && !isHidden(p) && !mustBlind(p)) { s.i = i; openRetry(p.id); return; }
    }
    finishRetry();
  }
  function finishRetry() {
    var s = ui.retry;
    clearInterval(quizTimer);
    ui.quiz = null;
    ui.retry = null;
    /* 오늘의 세트에서 시작했으면 결과 시트로, 수첩에서 시작했으면 수첩으로 돌아간다 */
    if (s && s.from === 'daily' && s.sheet) ui.dailyResult = s.sheet;
    save();
    render();
    toast(i18nTpl('다시 풀기를 마쳤어요'));
  }

  /* ---------- 오늘의 5문제 (매일 바뀌는 짧은 세트) ----------
     Sporcle의 '매일 한 판' 리듬(플레이 스트릭·배지)에서 착안했다.
     ① 날짜+문제 id 해시로 그날만의 순서를 만든다 → 매일 다른 5문제
     ② 한 번 시작한 세트는 하루 동안 고정한다(풀수록 세트가 바뀌면 진행률이 안 보인다)
     ③ 틀린 문제를 최대 2개 섞고, 한 분야가 3문제를 넘지 않게 한다 */
  function dayHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  /* 오늘의 세트 구성을 한 줄로 — 어느 분야에서 나오는지 모른 채 시작하지 않게.
     분야 이름은 길어서(예: '냉동공조·HVAC' / 'Refrigeration & HVAC') 앞의 두 곳만 적고
     나머지는 +N으로 접는다. +N은 잘린 이름 바깥에 두어 긴 영어 이름에서도 사라지지 않는다.
     이모지는 쓰지 않는다 — 같은 이모지가 OS마다 다르게 그려져 줄 높이와 폭이 들쭉날쭉한다. */
  function dailyRoomsHtml(ids) {
    var rows = [], idx = {};
    ids.forEach(function (id) {
      var p = findProblem(id);
      if (!p) return;
      if (idx[p.roomId] == null) { idx[p.roomId] = rows.length; rows.push({ id: p.roomId, name: roomOf(p.roomId).name, n: 0 }); }
      rows[idx[p.roomId]].n++;
    });
    /* 내 분야를 맨 앞에 — 문제 수가 적더라도 '오늘은 내 분야부터'가 눈에 보이게 한다. */
    var fav = homeRoomId();
    rows.sort(function (a, b) {
      if (a.id === fav && b.id !== fav) return -1;
      if (b.id === fav && a.id !== fav) return 1;
      return b.n - a.n;
    });
    var shown = rows.slice(0, 2), rest = rows.length - shown.length;
    return '<span class="dc-rn">' + shown.map(function (c) { return esc(c.name); }).join(' · ') + '</span>' +
      (rest > 0 ? '<span class="dc-more">· +' + rest + '</span>' : '');
  }
  function dailyPool() {
    return state.problems.filter(function (p) {
      /* 아무도 못 푼 문제(가림·10초 게이트)와 내 문제는 세트에서 뺀다 */
      return !isHidden(p) && !isModHidden(p) && !p.mine && !roomOf(p.roomId).free && (p.solves || 0) > 0 && !state.solved[p.id];
    });
  }
  /* ---------- 내 분야 (32일 차) ----------
     Knowunity 리뷰 500건 분석에서 1~2★ 39건 중 14건이 결제·한도 불만이었고, 반대로 4~5★
     호평에는 "personalized to your own use"(내가 쓰는 대로 맞춰 준다)가 반복해서 나온다.
     Uptime 리뷰는 그 반대였다 — "앱이 골라 준 것만 받고 내 학습을 고를 수 없다".
     31일 차에 '세트에 내 분야를 넣을지'를 관찰 뒤로 미뤄 두었지만 관찰할 사용자가 아직 없으므로
     기본값을 정한다: 5문제 중 **1문제만** 내가 가장 많이 푼 분야에서 넣고 나머지 4문제는
     그대로 22개 분야에서 뽑는다(발견은 유지). 그 분야에서 5문제 이상 푼 기록이 있을 때만 인정하고,
     저장값은 이미 있는 roomStats를 읽기만 한다(새 저장 키 0, 포인트·권한과 무관). */
  function homeRoomId() {
    var best = '', bestN = 0;
    Object.keys(state.roomStats || {}).forEach(function (rid) {
      var s = state.roomStats[rid];
      if (!s || !s.a) return;
      var n = Math.floor(num(s.a, 0, 0, 1e6));
      if (n >= HOME_ROOM_MIN && n > bestN) { bestN = n; best = roomOf(rid).id; }
    });
    if (!best) return '';
    return roomOf(best).free ? '' : best;   /* 상식·넌센스 방은 세트 풀에 없다 */
  }
  function dailyPick(salt, avoid) {
    var key = todayKey() + (salt ? '#' + salt : '');
    var pool = dailyPool(), wrongs = [], others = [];
    /* '다른 문제로 바꾸기'로 다시 뽑을 때는 방금 받은 세트를 빼고 고른다 —
       바꿨는데 같은 문제가 또 나오면 바꾼 것이 없다. 뺀 뒤 5개를 못 채우면
       (문제가 얼마 남지 않은 사용자) 원래 풀에서 채운다. */
    if (avoid && avoid.length) {
      var kept = pool.filter(function (p) { return avoid.indexOf(p.id) < 0; });
      if (kept.length >= DAILY_SET) pool = kept;
    }
    pool.forEach(function (p) { (has(state.wrong, p.id) ? wrongs : others).push(p); });
    function byHash(a, b) { return dayHash(key + '|' + a.id) - dayHash(key + '|' + b.id); }
    wrongs.sort(byHash); others.sort(byHash);
    var ids = [], perRoom = dict(), wrongTaken = 0;
    function push(p) {
      if (ids.length >= DAILY_SET) return false;
      if (ids.indexOf(p.id) >= 0) return false;   /* 내 분야 1문제와 뒤에 뽑힌 문제가 겹치지 않게 */
      if ((perRoom[p.roomId] || 0) >= 2) return false;
      perRoom[p.roomId] = (perRoom[p.roomId] || 0) + 1;
      ids.push(p.id);
      return true;
    }
    /* 내 분야 1문제를 세트 맨 앞에 — 그 분야에 아직 안 푼 문제가 남아 있을 때만.
       구성 줄(dailyRoomsHtml)은 개수 순으로 정렬하므로 같은 1문제라도 이 분야가 먼저 보인다. */
    var favRoom = homeRoomId();
    if (favRoom) {
      var favPool = pool.filter(function (p) { return p.roomId === favRoom; }).sort(byHash);
      if (favPool.length) push(favPool[0]);
    }
    wrongs.forEach(function (p) { if (wrongTaken < 2 && push(p)) wrongTaken++; });
    others.forEach(function (p) { push(p); });
    /* 분야별 2문제 제한 때문에 5개를 못 채우면 제한을 풀고 채운다 */
    if (ids.length < DAILY_SET) {
      pool.forEach(function (p) { if (ids.length < DAILY_SET && ids.indexOf(p.id) < 0) ids.push(p.id); });
    }
    return ids;
  }
  /* 하루의 세트는 앱을 처음 열 때 한 번 고정한다 — 방에서 문제를 푸는 사이
     세트가 바뀌면 '오늘 몇 개 남았나'가 흔들리므로 날짜가 바뀔 때만 새로 뽑는다. */
  function ensureDaily() {
    if (state.dailyDay === todayKey() && Array.isArray(state.dailyIds)) return;
    state.dailyDay = todayKey();
    state.dailyIds = dailyPick();
    save();
  }
  function todayDailyIds() {
    if (state.dailyDay === todayKey() && Array.isArray(state.dailyIds)) {
      return state.dailyIds.filter(function (id) {
        var p = findProblem(id);
        return !!p && !isHidden(p);
      });
    }
    return dailyPick();
  }
  function dailyProgress() {
    var all = todayDailyIds(), done = 0, left = [];
    all.forEach(function (id) {
      if (state.solved[id]) done++;
      else left.push(id);
    });
    return { ids: all, left: left, done: done, total: all.length };
  }
  function dailyBonusToday() {
    return state.ledger.some(function (e) {
      return e.kind === 'daily' && e.status !== 'rejected' && dayLabel(e.ts) === '오늘';
    });
  }
  /* ---------- 오늘의 세트 바꾸기 (하루 1회) ----------
     Uptime 리뷰(TechRadar 2025-03-30): 무료 사용자가 '앱이 골라 준 해킹'만 받고
     다른 것을 고를 수 없으면 "학습 선택권이 없어 의미가 없다"고 떠난다.
     우리는 22개 분야에서 5문제를 기계적으로 뽑으므로, 오늘 세트가 전부 낯선 분야면
     하루 1번 갈아탈 수 있게 한다. 이미 시작한 세트는 바꿀 수 없다(진행률·기록 보존). */
  function dailySwapUsed() {
    return state.dailySwap === todayKey();
  }
  function dailySwapSet() {
    var prog = dailyProgress();
    if (!prog.total) { openDaily(); return; }
    if (prog.done > 0) { toast(i18nTpl('이미 푼 문제가 있어 세트를 바꾸지 않았어요')); return; }
    if (dailySwapUsed()) { toast(i18nTpl('오늘은 이미 바꿨어요 · 내일 다시 바꿀 수 있어요')); return; }
    state.dailyDay = todayKey();
    state.dailySwap = todayKey();
    state.dailyIds = dailyPick(2, prog.ids);
    ui.daily = null;   /* 예전 세트로 이어 풀던 상태가 남아 있으면 새 세트와 어긋난다 */
    save();
    render();
    toast(i18nTpl('새 {n}문제로 바뀌었어요 · 오늘은 더 바꿀 수 없어요', { n: state.dailyIds.length }));
  }
  /* 세트를 다 풀었으면 하루 1회 +2P. 적립 내역으로 중복 지급을 막는다.
     서버에 연결돼 있으면 서버가 5문제를 확인한 뒤에만 지급한다(fn_claim_daily_bonus). */
  function dailyMaybeBonus() {
    var prog = dailyProgress();
    if (!prog.total || prog.left.length) return 0;
    if (dailyBonusToday()) return 0;
    if (serverBalanceOn()) { cloudDailyBonus(prog.ids); return 0; }
    state.points += DAILY_BONUS;
    addLedger('오늘의 ' + DAILY_SET + '문제 완료', DAILY_BONUS, 'daily');
    return DAILY_BONUS;
  }
  function openDaily() {
    ensureDaily();
    var prog = dailyProgress();
    if (!prog.total) {
      /* 막다른 길을 만들지 않는다 — Mimo 리뷰에서 가장 많은 불만(15%)이
         'Oops, something went wrong'으로 화면이 멈추는 것이었다.
         세트를 만들 문제가 없으면 무료로 계속 풀 수 있는 다음 행동을 바로 준다. */
      if (studyPool().length) {
        toast(i18nTpl('오늘은 새 세트를 만들 문제가 없어요 · 랜덤 공부로 이어갈게요'));
        openStudy();
      } else {
        toast('오늘의 문제를 준비 중이에요. 잠시 뒤 다시 열어 주세요.');
      }
      return;
    }
    if (!prog.left.length) {
      toast('오늘의 ' + prog.total + '문제는 이미 다 풀었어요. 내일 새 문제가 나옵니다.');
      return;
    }
    openQuiz(prog.left[0], { ids: prog.left.slice(), i: 0, total: prog.total });
    cloudEvent('daily_start', { meta: { total: prog.total, done: prog.done } });
  }
  function dailyNext() {
    var set = ui.daily;
    if (!set) return;
    var next = set.i + 1;
    while (next < set.ids.length && state.solved[set.ids[next]]) next++;
    if (next >= set.ids.length) { dailyFinish(); return; }
    openQuiz(set.ids[next], { ids: set.ids, i: next, total: set.total });
  }
  function dailyFinish() {
    clearInterval(quizTimer);
    var got = dailyMaybeBonus();
    var already = dailyBonusToday();
    var prog = dailyProgress();
    cloudEvent('daily_complete', { meta: { total: prog.total, done: prog.done } });
    save();
    ui.quiz = null;
    ui.daily = null;
    ui.tab = 'rooms';
    ui.roomId = null;
    $('#screen').scrollTop = 0;
    /* 완주 결과는 사라지는 토스트로만 알리지 않는다 — 5문제 결과를 한 화면에 모아
       보여 주고, 틀린 분야가 있으면 그 분야 심화 해설로 바로 이어진다. */
    ui.dailyResult = dailyResultBuild(got);
    render();
    if (ui.dailyResult && ui.dailyResult.total) return;
    toast(got
      ? i18nTpl('오늘 모두 마쳤어요 ·') + ' +' + got + i18nTpl('P 적립! 내일 새 문제가 나옵니다.')
      : (already ? i18nTpl('오늘의 세트를 마쳤어요 ·') + ' +' + DAILY_BONUS + i18nTpl('P는 마지막 문제에서 적립됐습니다')
        : i18nTpl('오늘의 세트를 마쳤어요. 내일 새 문제가 나옵니다.')));
  }

  /* 오늘의 5문제 완주 결과 — 문제별 정오와 틀린 분야를 모은다.
     심화 해설로 이어질 분야는 '심화 문항이 실제로 있는 분야' 중 틀린 개수가 많은 쪽을 고른다. */
  function dailyResultBuild(got) {
    var prog = dailyProgress();
    var ids = (prog.ids && prog.ids.length) ? prog.ids : (state.dailyIds || []);
    var rows = [], wrongRooms = [], correctN = 0;
    var chapters = bookChapters();
    ids.forEach(function (id) {
      var p = findProblem(id);
      if (!p || isHidden(p)) return;
      var pick = state.picks[id];
      var done = !!state.solved[id];
      var ok = done && pick != null && pick === p.answer;
      if (ok) correctN++;
      else {
        var slot = null;
        wrongRooms.forEach(function (w) { if (w.roomId === p.roomId) slot = w; });
        if (!slot) { slot = { roomId: p.roomId, n: 0 }; wrongRooms.push(slot); }
        slot.n++;
      }
      rows.push({ id: id, roomId: p.roomId, q: p.question, ok: ok, done: done });
    });
    var deepRooms = wrongRooms.filter(function (w) {
      var r = roomOf(w.roomId);
      if (!r || r.free) return false;
      return chapters.some(function (c) { return c.room.id === w.roomId && c.deep.length > 0; });
    });
    deepRooms.sort(function (a, b) { return b.n - a.n; });
    return {
      rows: rows, total: rows.length, correct: correctN, wrong: rows.length - correctN,
      wrongRooms: wrongRooms, deepRoom: deepRooms.length ? deepRooms[0].roomId : '', got: got || 0,
      best: bestSetRecord(correctN, rows.length)
    };
  }

  /* 오늘의 세트를 마쳤을 때 개인 최고를 갱신한다 — 포인트·적립은 건드리지 않고
     결과 화면에 보여 줄 숫자만 만든다. 저장값을 고쳐도 남에게 피해가 가지 않는다. */
  function bestSetRecord(correct, total) {
    var b = state.bestSet || { ok: 0, total: DAILY_SET, runs: 0, at: 0, day: '' };
    var before = Math.floor(num(b.runs, 0, 0, 1e6));
    var prevOk = Math.floor(num(b.ok, 0, 0, 20));
    var first = before === 0;
    var isNew = !first && correct > prevOk;
    var t = Math.max(1, Math.min(20, Math.floor(num(total, DAILY_SET, 1, 20))));
    b.runs = Math.min(1e6, before + 1);
    b.total = t;
    if (first || correct > prevOk) {
      b.ok = Math.max(0, Math.min(t, Math.floor(num(correct, 0, 0, t))));
      b.at = Date.now();
      b.day = todayKey();
    }
    b.ok = Math.min(b.ok, b.total);
    state.bestSet = b;
    return { ok: b.ok, total: b.total, runs: b.runs, prevOk: Math.min(prevOk, b.total), first: first, isNew: isNew };
  }

  /* 틀린 분야 심화 해설 열기 — 열람 권한이 있으면 바로, 없으면 구매 시트로 안내한다 */
  function openDailyDeep() {
    var dr = ui.dailyResult;
    if (!dr || !dr.deepRoom) return;
    var roomId = dr.deepRoom;
    var open = chapterOpen(roomId);
    if (open) { openDeep(roomId); return; }
    if ((state.shortUses || 0) > 0) {
      openDeep(roomId, true);
      return;
    }
    /* 아직 열람권이 없다 — 어떤 선택지가 있는지 한 번에 보여 주고 이탈 지점을 기록한다 */
    ui.passRoom = roomId;
    ui.sheet = 'pass';
    renderOverlay();
    cloudEvent('upgrade_click', { meta: { price: PASS_PRICE, from: 'daily_deep', room: roomId } });
  }

  function openDeep(roomId, useOneHour) {
    if (useOneHour) useShort(roomId);
    if (!chapterOpen(roomId)) return;
    ui.dailyResult = null;
    ui.sheet = null;
    ui.reader = true;
    ui.readerJump = roomId;
    ui.readerDeep = true;
    renderOverlay();
  }

  /* ---------- 랜덤 공부 ----------
     이미 누군가 정답을 맞힌(공개된) 문제만 모아 한 문제씩 낸다.
     아무도 못 푼 미해결 문제는 풀에 절대 넣지 않는다. 점수·적립은 기존 규칙 그대로다:
     처음 푸는 문제만 적립되고, 이미 푼 문제는 해설만 다시 본다. */
  function studyPool() {
    return state.problems.filter(function (p) {
      return !isHidden(p) && !isModHidden(p) && !p.mine && (p.solves || 0) > 0;
    });
  }
  function shuffleIds(ids) {
    for (var i = ids.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = ids[i]; ids[i] = ids[j]; ids[j] = t;
    }
    return ids;
  }
  function studyIds(roomId) {
    var fresh = [], seen = [];
    studyPool().forEach(function (p) {
      if (roomId && p.roomId !== roomId) return;   /* 약점 분야만 골라 풀기 */
      (state.solved[p.id] || state.tried[p.id] ? seen : fresh).push(p.id);
    });
    /* 아직 안 풀어본 문제를 먼저 — 다 돌면 이미 본 문제를 복습으로 이어 준다 */
    return shuffleIds(fresh).concat(shuffleIds(seen));
  }
  function openStudy() {
    var pool = studyPool();
    if (!pool.length) { toast('아직 공개된 문제가 없어요. 누군가 맞힌 문제부터 랜덤 공부에 나옵니다.'); return; }
    ui.study = { ids: studyIds(), i: 0, room: null };
    openQuiz(ui.study.ids[0], null, true);
  }
  /* 이번 주 리포트의 약점 분야 — 같은 분야 문제만 이어서 풀게 한다 */
  function openStudyRoom(roomId) {
    var ids = studyIds(roomId);
    if (!ids.length) {
      toast('이 분야에서 지금 풀 수 있는 문제가 없어요. 누군가 맞힌 문제가 쌓이면 열립니다.');
      return;
    }
    ui.study = { ids: ids, i: 0, room: roomId };
    openQuiz(ids[0], null, true);
  }
  function studyNext() {
    var s = ui.study;
    if (!s) return;
    var pid = null;
    for (var tries = 0; tries < 8; tries++) {
      s.i += 1;
      if (s.i >= s.ids.length) {
        var prev = s.ids[s.ids.length - 1];
        s.ids = studyIds(s.room);
        if (s.ids.length > 1 && s.ids[0] === prev) {
          var tmp = s.ids[0]; s.ids[0] = s.ids[s.ids.length - 1]; s.ids[s.ids.length - 1] = tmp;
        }
        s.i = 0;
      }
      var p = findProblem(s.ids[s.i]);
      if (p && !isHidden(p) && (p.solves || 0) > 0) { pid = p.id; break; }
    }
    if (!pid) { toast('지금은 공부할 문제가 더 없어요.'); return; }
    openQuiz(pid, null, true);
  }

  function answerQuiz(idx, timedOut) {
    /* 제작자 읽기 전용 화면에서는 풀이가 성립하지 않는다 — 적립·기록을 건드리지 않는다 */
    if (ui.quiz && ui.quiz.ownerView) return;
    if (!ui.quiz || ui.quiz.answered) return;
    clearInterval(quizTimer);
    var p = findProblem(ui.quiz.id);
    if (!p) return;
    var elapsed = ui.quiz.startedAt != null ? Math.max(0, Math.round(mono() - ui.quiz.startedAt)) : null;
    /* 직전 제출과 0.7초 안에 이어진 제출은 사람이 읽고 고른 것으로 보지 않는다(적립만 제외).
       화면을 막지 않아 정상 사용자는 그대로 풀 수 있고, 매크로로 문제를 쓸어담는 적립만 끊긴다. */
    var rapid = !!lastSubmitMono && (mono() - lastSubmitMono) < SUBMIT_GAP_MS;
    var promoBefore = canPromo();
    var retryMode = !!ui.quiz.retry;
    var res = recordAnswer(p, idx, timedOut, elapsed, !!ui.quiz.review, rapid, retryMode);
    if (!ui.quiz.review && !retryMode) cloudAttempt(p, res.correct, timedOut, elapsed, idx);
    if (!ui.quiz.review && res.correct && res.fast) {
      toast('정답이지만 너무 빨라서 적립되지 않았어요. 문제를 읽고 고르면 적립됩니다.');
    }
    if (elapsed != null) {
      state.answerLog = (state.answerLog || []).concat([elapsed]).slice(-20);
      lastSubmitMono = mono();
    }
    ui.quiz.answered = true;
    ui.quiz.choice = idx;
    ui.quiz.timedOut = !!timedOut;
    ui.quiz.gain = res.gain || 0;
    ui.quiz.reviewDone = !!res.done;
    /* 📕 심화 맛보기 카드 — 답을 본 이 순간에만, 분야당 한 번(세션) 결정해 둔다.
       렌더 때마다 판단하면 재렌더에서 카드가 사라지거나 두 번 세어진다. */
    if (!ui.quiz.review && !ui.quiz.study && !retryMode && deepCtaEligible(p)) {
      ui.quiz.deepCta = true;
      deepCtaSeen[p.roomId] = 1;
      deepCtaShown += 1;
    } else {
      ui.quiz.deepCta = false;
    }
    var dailyGot = ui.daily ? dailyMaybeBonus() : 0;
    save();
    render();
    if (res.self) toast(res.correct ? '정답입니다. 내가 낸 문제는 직접 풀어도 적립되지 않아요.' : '내가 낸 문제는 직접 풀어도 적립되지 않아요.');
    else if (res.retry) {
      if (res.correct) toast(i18nTpl(res.correct && ui.quiz.retryFrom === 'daily' ? '다시 맞혔어요 · 내일 복습에서 한 번 더 확인해요' : '다시 맞혔어요'));
      else toast(i18nTpl('아직이에요. 해설을 보고 한 번 더 풀어 보세요'));
    }
    else if (res.review) {
      if (res.correct) toast(res.gain ? i18nTpl('복습 완료 · +{n}P', { n: res.gain }) : i18nTpl('복습 완료. 이 문제는 복습 목록에서 빠졌어요.'));
      else if (timedOut) toast('시간 초과! 해설을 보고 다시 도전해 보세요.');
      else toast('아직이에요. 해설을 보고 다시 도전해 보세요.');
    }
    else if (res.repeat) toast('이 문제는 이미 적립된 문제예요.');
    else if (res.correct) toast(i18nTpl('정답이에요. +{n}P 적립됐습니다.', { n: res.gain }));
    else if (timedOut) toast('시간 초과! 해설을 확인해 보세요.');
    else toast('아쉬워요. 해설을 확인해 보세요.');
    if (dailyGot) toast(i18nTpl('오늘의 {a}문제 완료 · +{b}P 적립!', { a: DAILY_SET, b: dailyGot }));
    if (!promoBefore && canPromo()) toast('📊 티어 게이지가 가득 찼어요. 승급전에 도전할 수 있습니다!');
  }

  function viewQuiz() {
    var q = ui.quiz;
    var p = findProblem(q.id);
    if (!p) return '';
    var r = roomOf(p.roomId);
    var answered = q.answered;
    var ownerView = !!q.ownerView;
    var retry = !!q.retry;   /* 🔁 다시 풀기 모드(오늘의 세트 틀린 문제 · 수첩 찜한 문제) */
    var correct = answered && q.choice === p.answer;
    /* 세트 안에서 지금 몇 번째인지 — 이미 푼 것까지 포함한 오늘 진행 위치 */
    var dpos = (ui.daily && ui.daily.ids[ui.daily.i] === p.id)
      ? Math.min((ui.daily.total - ui.daily.ids.length) + ui.daily.i + 1, ui.daily.total) : 0;
    /* 다시 풀기 세션 안에서 몇 번째인지 */
    var rpos = (retry && ui.retry && ui.retry.ids[ui.retry.i] === p.id) ? Math.min(ui.retry.i + 1, ui.retry.ids.length) : 0;

    var html = '<div class="quiz' + (state.textBig === true ? ' bigtext' : '') + '">';
    html += '<div class="quiz-top"><span class="roomtag">' + esc(r.emoji) + ' ' + esc(r.name) +
      (r.free ? ' · ' + esc(i18nTpl('무료 방')) : '') + (ownerView ? ' · 🔓 ' + esc(i18nTpl('제작자')) : '') +
      (retry ? ' · ' + esc(rpos && ui.retry && ui.retry.ids.length > 1 ? i18nTpl('다시 풀기 {i}/{n}', { i: rpos, n: ui.retry.ids.length }) : i18nTpl('다시 풀기')) :
        (q.review ? ' · ' + esc(i18nTpl('복습')) + (missOf(p.id) >= 2 ? ' · ' + esc(i18nTpl('{n}번 틀림', { n: missOf(p.id) })) : '') : '')) +
      (q.study ? ' · 🎲 ' + esc(i18nTpl('랜덤 공부')) : '') +
      (!q.review && !retry && !answered && (state.combo || 0) >= 2 ? ' · 🔥' + esc(i18nTpl('{n}연속', { n: state.combo })) : '') +
      (dpos ? ' · ' + esc(i18nTpl('오늘의 {n}문제 {i}/{n}', { n: ui.daily.total, i: dpos })) : '') + '</span><span class="spacer"></span>' +
      textSizeBtn() +
      '<button class="icon-btn" data-act="quiz-close" aria-label="닫기">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>';

    html += '<div class="quiz-scroll">';
    if (q.study) {
      html += '<div class="study-note">' + i18nTpl('🎲 <b>랜덤 공부</b> · 이미 누군가 맞힌 문제만 나옵니다. 처음 푸는 문제만 적립됩니다.') + '</div>';
    }
    if (q.blind) {
      /* 미해결 문제: 본문을 DOM에 넣지 않고 도전 전까지 가려 둔다 */
      var leftToReveal = p.createdAt + REVEAL_MS - Date.now();
      html += '<div class="blind-gate">' +
        '<div class="bg-ic">🔒</div>' +
        '<h2 class="bg-h">아직 아무도 못 푼 문제예요</h2>' +
        '<p class="bg-p">도전하기를 누르는 순간 문제가 열리고 <b>10초</b> 타이머가 시작됩니다.<br>검색할 시간은 없습니다.</p>' +
        '<div class="bg-meta"><span>출제 ' + (p.mine ? '내가 낸 문제' : esc(p.author)) + '</span>' +
        '<span>유익함 ' + p.useful + '</span><span>방어 ' + (p.defenses || 0) + '회</span></div>' +
        '<div class="bg-cd">' + esc(i18nTpl('{t} 뒤 정답 자동 공개', { t: fmtHMS(leftToReveal) })) + '</div>' +
        '</div>';
      html += '<div class="quiz-note" style="margin-top:16px">' +
        '<div>열람 시점부터 10초를 셉니다.</div>' +
        '</div>';
    } else if (ownerView) {
      /* 🔓 제작자 전체 열람 — 일반 사용자에게는 가려지는 미해결 문제를 읽기 전용으로 보여 준다.
         정답·해설까지 그대로 보이고, 답을 고르는 버튼이 없어 풀이 수·포인트는 변하지 않는다. */
      html += '<div class="owner-view-note">' + i18nTpl('🔓 <b>제작자 전체 열람</b> · 미해결 문제라 일반 사용자에게는 도전 전까지 가려집니다. 이 화면은 읽기 전용입니다.') + '</div>';
      html += '<h1 class="q-big" style="margin-top:10px">' + esc(p.question) + '</h1>';
      html += '<div class="qmeta"><span>출제 ' + (p.mine ? '내가 낸 문제' : esc(p.author) + authorBadges(p.author, p.promo, p.author)) + '</span>' +
        '<span>유익함 ' + p.useful + '</span><span>푼 사람 ' + p.solves + '</span><span>방어 ' + (p.defenses || 0) + '회</span></div>';
      if (p.promo) html += '<div class="qpromo">' + esc(promoText(p.promo)) + '</div>';
      html += photoHtml(p, 'in-quiz');
      html += '<div class="opts">';
      p.options.forEach(function (o, i) {
        html += '<div class="opt' + (i === p.answer ? ' correct' : ' dim') + '"><span class="key">' + (i + 1) + '</span><span>' + esc(o) + '</span></div>';
      });
      html += '</div>';
      html += '<div class="explain"><div class="lab">정답</div>' +
        '<div class="ans">' + (p.answer + 1) + '. ' + esc(p.options[p.answer]) + '</div>' +
        '<p>' + esc(p.explain) + '</p>' + photoHtml(p, 'in-explain') + figHtml(p) + '</div>';
      html += '<div class="small muted" style="margin-top:10px;line-height:1.6">' +
        esc(i18nTpl('정답 자동 공개까지 {t} 남았습니다. 제작자 모드를 끄면 도전 전 가림이 그대로 적용됩니다.', { t: fmtHMS(p.createdAt + REVEAL_MS - Date.now()) })) + '</div>';
    } else if (!answered) {
      if (q.review) {
        html += '<div class="review-note">🔁 <b>복습</b> · 이미 본 문제예요. 맞히면 사흘 뒤 한 번 더 보고 <b>+' + REVIEW_POINT + 'P</b>(하루 ' + REVIEW_DAILY + '문제까지)를 받습니다.</div>';
      } else if (retry) {
        html += '<div class="review-note">🔁 <b>' + esc(i18nTpl('다시 풀기')) + '</b> · ' + esc(i18nTpl('지금 한 번 더 풀어 보는 연습이에요. 적립은 없고, 틀리면 오답 노트에 담겨 내일 다시 나와요.')) + '</div>';
      }
      html += '<div class="timer-wrap"><div class="timer" id="timerWrap">' +
        '<svg width="54" height="54" viewBox="0 0 54 54"><circle cx="27" cy="27" r="23" fill="none" stroke="#eef0f4" stroke-width="4"/>' +
        '<circle id="timerRing" cx="27" cy="27" r="23" fill="none" stroke="#2b59ff" stroke-width="4" stroke-linecap="round" stroke-dasharray="144.5" stroke-dashoffset="0"/></svg>' +
        '<div class="num" id="timerNum">10</div></div>' +
        '<div class="timer-label">' + (q.review ? '10초 안에 다시 고르면 복습 완료' : (retry ? esc(i18nTpl('10초 안에 다시 고르면 돼요')) : (q.study ? '처음 푸는 문제만 10초 안에 적립' : '10초 안에 고르면 적립'))) + '</div></div>';

      html += '<h1 class="q-big">' + esc(p.question) + '</h1>';
      html += '<div class="qmeta"><span>출제 ' + (p.mine ? '내가 낸 문제' : esc(p.author) + authorBadges(p.author, p.promo, p.author)) + '</span><span>유익함 ' + p.useful + '</span><span>푼 사람 ' + p.solves + '</span></div>';
      if (p.promo) html += '<div class="qpromo">' + esc(promoText(p.promo)) + '</div>';
      /* 현장 사진 — 도전 게이트를 지난 뒤에만 본문과 함께 보인다 */
      html += photoHtml(p, 'in-quiz');
      html += '<div class="quiz-fill"></div>';
      html += '<div class="opts">';
      p.options.forEach(function (o, i) {
        html += '<button class="opt" data-act="answer" data-idx="' + i + '"><span class="key">' + (i + 1) + '</span><span>' + esc(o) + '</span></button>';
      });
      html += '</div>';
      /* 🖮 48일 차 — 마우스·키보드가 있는 기기에서만 보이는 단축키 안내(CSS 미디어 쿼리). */
      html += '<div class="kbd-hint" aria-hidden="true">⌨️ ' + esc(i18nTpl('키보드 1~4로 답 고르기 · Enter로 다음')) + '</div>';
      if (q.study) html += '<button class="study-skip" data-act="study-next">🎲 이 문제 건너뛰고 다음 문제</button>';
      var rate = r.free ? 1 : 5;
      html += retry
        ? '<div class="quiz-note"><div>' + esc(i18nTpl('정답·해설은 그대로 · 포인트 적립 없음')) + '</div></div>'
        : (q.review
        ? '<div class="quiz-note"><div>복습 · 정답을 맞히면 <b>+' + REVIEW_POINT + 'P</b>, 틀리면 해설만 열립니다</div>' +
          '<div>이미 ' + p.solves + '명이 맞힌 문제입니다 · 유익함 ' + p.useful + '개</div></div>'
        : '<div class="quiz-note">' +
          '<div>정답 <b>+' + rate + 'P</b> · 오답·시간 초과는 해설만</div>' +
          (p.solves === 0
            ? '<div>' + i18nTpl('<b>{t}</b> 뒤 정답 자동 공개', { t: fmtHMS(p.createdAt + REVEAL_MS - Date.now()) }) + '</div>'
            : '') +
          '</div>');
    } else {
      var verdict = correct ? '정답입니다' : (q.timedOut ? '시간 초과' : '오답입니다');
      if (q.review) verdict = correct ? '복습 완료' : '아직이에요';
      if (retry) verdict = correct ? '다시 맞혔어요' : '아직이에요';
      var shownGain = (q.reopen || retry) ? 0 : (q.review ? (q.gain || 0) : (q.study ? (correct ? (q.gain || 0) : 0) : (correct ? (r.free ? 1 : 5) : 0)));
      html += '<div class="result-head"><span class="verdict ' + (correct ? 'ok' : 'no') + '">' + verdict + '</span>' +
        (shownGain > 0 ? '<span class="gain">+' + shownGain + 'P</span>' : '') + '</div>';
      if (!q.reopen && !q.review && !retry && correct && (state.combo || 0) >= 2) {
        html += '<div class="combo">' + esc((state.bestCombo || 0) === state.combo
          ? i18nTpl('🔥 {n}연속 정답 · 최고 기록!', { n: state.combo })
          : i18nTpl('🔥 {n}연속 정답', { n: state.combo })) + '</div>';
      }
      /* Sololearn 리뷰('hearts'가 실수를 벌한다)와 반대로 — 틀린 것은 벌이 아니라 예약이다.
         해설만 열리고 잃는 포인트는 없으며, 하루 뒤 복습으로 다시 나온다(기기 저장 SRS). */
      if (!q.review && !correct) {
        html += '<div class="no-loss">🔁 ' + esc(i18nTpl('틀려도 잃는 포인트는 없어요 · 이 문제는 내일 복습으로 다시 나옵니다')) + '</div>';
      }
      if (q.review) {
        html += '<div class="review-res">' + (correct
          ? '사흘 뒤 마지막 복습이 예약됐습니다.' + (q.gain ? ' +' + q.gain + 'P 적립.' : '')
          : '아직 복습 목록에 남아 있어요. 해설을 보고 다시 도전해 보세요.') + '</div>';
      } else if (retry) {
        html += '<div class="review-res">' + (correct
          ? esc(i18nTpl(q.retryFrom === 'daily' ? '내일 복습에서 한 번 더 확인해요' : '다시 맞혔어요'))
          : esc(i18nTpl('해설을 보고 한 번 더 풀어 보세요'))) + '</div>';
      }
      html += '<h1 class="q-big" style="margin-top:10px">' + esc(p.question) + '</h1>';
      /* Chegg 리뷰: 무료 AI가 답을 대신 쓰는 시대에 값을 갖는 것은 '누가 이 답을 세웠나'다.
         해설을 읽는 바로 그 화면에 출제자·검증 배지·유익함(다른 현장인의 검증)을 함께 둔다.
         경력 배지는 이름에 이미 들어 있어('로봇 5년차') 여기서는 검증 배지만 붙인다. */
      html += '<div class="qmeta"><span>출제 ' + (p.mine ? '내가 낸 문제' : esc(p.author) + vBadge(p.author)) + '</span>' +
        '<span>유익함 ' + p.useful + '</span><span>푼 사람 ' + p.solves + '</span></div>';
      html += '<div class="opts">';
      p.options.forEach(function (o, i) {
        var cls = 'opt';
        if (i === p.answer) cls += ' correct';
        else if (i === q.choice) cls += ' wrong';
        else cls += ' dim';
        html += '<div class="' + cls + '"><span class="key">' + (i + 1) + '</span><span>' + esc(o) + '</span></div>';
      });
      html += '</div>';

      html += '<div class="explain">' + firstSolverBadge(p) + '<div class="lab">정답</div>' +
        '<div class="ans">' + (p.answer + 1) + '. ' + esc(p.options[p.answer]) + '</div>' +
        '<p>' + esc(p.explain) + '</p>' + photoHtml(p, 'in-explain') + figHtml(p) +
        '<div class="field-note"><span>현장·브랜드마다 기준이 다를 수 있어요.</span>' +
        '<button class="fn-btn" data-act="supplement" data-pid="' + esc(p.id) + '">보충 의견·예외 제보</button></div></div>';
      /* 해설을 본 뒤 내 수첩에 담기/빼기 */
      html += '<div class="q-actions">' + starBtn(p) + '</div>';
      /* 📝 내 메모 — 해설을 읽고 내 말로 남기는 한 줄(기기 로컬 · 수첩 검색에 걸림) */
      html += memoBoxHtml(p);

      var usefulOn = !!state.usefulByMe[p.id];
      var reportOn = !!state.reportsByMe[p.id];
      html += '<div class="fb">' +
        '<button class="' + (usefulOn ? 'on' : '') + '" data-act="useful" data-pid="' + esc(p.id) + '">유익함 ' + p.useful + '</button>' +
        '<button class="' + (reportOn ? 'on' : '') + '" data-act="report" data-pid="' + esc(p.id) + '">신고 ' + p.reports + '/3</button>' +
        '</div>';
      html += '<p class="small muted" style="margin-top:10px;line-height:1.5">유익함 2개면 전자책 수록 · 신고 3회면 자동 비공개</p>';
      /* 📕 답을 본 직후 — 이 분야 심화가 잠겨 있으면 1문항 무료 맛보기로 값을 보여 준다 */
      if (!q.review && !q.study && q.deepCta) html += deepCtaHtml(p);

      /* 10초 챌린지 결과 — 카톡·오픈채팅에 그대로 붙여넣는 문구를 복사한다 */
      var myMs = correct ? solveMs(p.id) : null;
      var todayStat = solveStats();
      var isBest = correct && myMs != null && state.bestMs != null && Math.round(myMs) === state.bestMs;
      html += '<div class="challenge">' +
        '<div class="ch-top"><span class="ch-k">10초 챌린지</span>' +
        '<span class="ch-stat">' + esc(i18nTpl(verdict)) + (myMs != null ? ' · ' + fmtSec(myMs) : '') +
        (isBest ? ' · ' + esc(i18nTpl('개인 최고')) : '') + '</span></div>' +
        (todayStat.n > 1 ? '<div class="ch-today">' + statsLine() + '</div>' : '') +
        '<button class="ch-btn" data-act="challenge-copy" data-pid="' + esc(p.id) + '">결과 복사 · 카톡에 붙여넣기</button>' +
        '<button class="share-btn ch-share" data-act="share" data-pid="' + esc(p.id) + '">공유 시트 열기</button>' +
        '</div>';

      /* 정답·해설을 다 본 뒤에만 — 로봇·제조현장 방에서 현장 가이드로 이어진다 */
      if (p.roomId === 'robot' || p.roomId === 'factory') html += guideBanner();
    }

    html += '</div>';

    html += '<div class="quiz-foot">';
    if (ownerView) {
      var ownerNext = nextUnsolved(p.roomId, p.id);
      html += '<button class="btn sec" data-act="quiz-close">닫기</button>';
      if (ownerNext) html += '<button class="btn" data-act="quiz" data-pid="' + esc(ownerNext.id) + '">다음 문제</button>';
    } else if (q.blind) {
      html += '<button class="btn sec" data-act="quiz-close">나가기</button>' +
        '<button class="btn" data-act="reveal-challenge">도전하기 · 10초 시작</button>';
    } else if (answered) {
      if (q.study) {
        html += '<button class="btn sec" data-act="quiz-close">나가기</button>' +
          '<button class="btn" data-act="study-next">다음 랜덤 문제 🎲</button>';
      } else if (ui.daily) {
        var dleft = dailyProgress().left.length;
        html += '<button class="btn sec" data-act="quiz-close">나가기</button>' +
          '<button class="btn" data-act="daily-next">' + (dleft ? '다음 문제 (' + dleft + '남음)' : '오늘의 세트 마치기') + '</button>';
      } else if (q.retry) {
        var rnext = retryHasNext();
        html += '<button class="btn sec" data-act="quiz-close">나가기</button>';
        if (!correct) {
          html += '<button class="btn" data-act="retry" data-pid="' + esc(p.id) + '">' + esc(i18nTpl('다시 도전')) + '</button>';
        } else if (rnext) {
          html += '<button class="btn" data-act="retry-next">' + esc(i18nTpl('다음 문제')) + '</button>';
        } else {
          html += '<button class="btn" data-act="retry-end">' + esc(i18nTpl('다시 풀기 마치기')) + '</button>';
        }
      } else if (q.review) {
        var nextRev = nextReview(p.id);
        html += '<button class="btn sec" data-act="quiz-close">닫기</button>';
        if (!correct) {
          html += '<button class="btn" data-act="review" data-pid="' + esc(p.id) + '">다시 도전</button>';
        } else if (nextRev) {
          html += '<button class="btn" data-act="review" data-pid="' + esc(nextRev.id) + '">다음 복습 문제</button>';
        } else {
          html += '<button class="btn" data-act="review-end">복습 끝 · 전자책 보기</button>';
        }
      } else {
        var next = nextUnsolved(p.roomId, p.id);
        html += '<button class="btn sec" data-act="quiz-close">닫기</button>';
        if (next) html += '<button class="btn" data-act="quiz" data-pid="' + esc(next.id) + '">다음 문제</button>';
        else html += '<button class="btn" data-act="go-add">나도 출제하기</button>';
      }
    } else {
      html += '<button class="btn sec" data-act="quiz-close" style="flex:0 0 auto;padding-left:22px;padding-right:22px">나가기</button>' +
        '<button class="btn" data-act="skip" disabled id="skipBtn">' + (retry ? esc(i18nTpl('답을 고르면 돼요')) : '답을 고르면 적립') + '</button>';
    }
    html += '</div></div>';
    return html;
  }

  function nextUnsolved(roomId, excludeId) {
    var ps = state.problems.filter(function (p) {
      return p.roomId === roomId && p.id !== excludeId && !isHidden(p) && !state.solved[p.id];
    });
    ps.sort(function (a, b) { return (a.solves === 0 ? 0 : 1) - (b.solves === 0 ? 0 : 1); });
    return ps[0] || null;
  }

  /* ---------- 전자책 리더 ---------- */
  /* 실전해설 도해 — 정답을 본 뒤에만 나온다. 경로는 assets/ 상대경로만 허용(imgOk),
     캐션은 esc()를 거치므로 <img>로 들어가는 값에 태그가 삼킬 여지가 없다. */
  function figHtml(p) {
    if (!p || !imgOk(p.img)) return '';
    var tcap = p.imgCaption ? i18nTpl(p.imgCaption, {}) : '';
    var cap = tcap ? '<figcaption>' + esc(tcap) + '</figcaption>' : '';
    return '<figure class="qfig">' +
      '<button type="button" class="qfig-btn" data-act="zoom-img" data-src="' + esc(p.img) +
      '" data-cap="' + esc(p.imgCaption || '') + '" aria-label="실전해설 도해 크게 보기">' +
      '<img src="' + esc(p.img) + '" alt="' + esc(tcap || '실전해설 도해') + '" loading="lazy" decoding="async">' +
      '<span class="qfig-zoom" aria-hidden="true">크게 보기</span></button>' + cap + '</figure>';
  }

  /* ---------- 📸 현장 사진 ----------
     첨부 사진은 문제·해설·출퇴근 카드·전자책·SOS에서 같은 규칙으로 보여 준다.
     미해결 문제는 호출하는 쪽에서 아예 그리지 않는다(도전 게이트 전 비노출). */
  function photoImg(src, attrs, cls) {
    if (!photoOk(src)) return '';
    return '<figure class="qphoto' + (cls ? ' ' + cls : '') + '">' +
      '<button type="button" class="qphoto-btn"' + (attrs || '') + ' aria-label="현장 사진 크게 보기">' +
      '<img src="' + esc(src) + '" alt="현장 사진" loading="lazy" decoding="async">' +
      '<span class="qphoto-zoom">크게 보기</span></button></figure>';
  }
  function photoHtml(p, cls) {
    if (!p || !photoOk(p.photo)) return '';
    return photoImg(p.photo, ' data-act="zoom-photo" data-pid="' + esc(p.id) + '"', cls);
  }
  /* 출제·SOS 폼의 미리보기 — 사진을 바꾸면 이 조각만 다시 그려서 입력 중인 글을 지키다. */
  function photoPreviewHtml(data, which) {
    if (!photoOk(data)) return '';
    return '<img class="photo-prev" src="' + esc(data) + '" alt="' + esc(i18nTpl('첨부한 현장 사진 미리보기')) + '">' +
      '<div class="photo-meta"><span>' + esc(i18nTpl('{n}KB · 자동 축소됨', { n: Math.round(data.length * 0.75 / 1024) })) + '</span>' +
      '<button type="button" class="photo-del" data-act="photo-remove" data-which="' + esc(which) + '">' + esc(i18nTpl('사진 빼기')) + '</button></div>';
  }
  /* 원본 사진을 canvas에서 가로 720px 이하·JPEG로 줄인다. 세 단계(품질·크기)로
     다시 시도해 저장소 상한(PHOTO_MAX) 안에 들어오는 첫 결과를 쓴다. */
  function photoResize(file, cb) {
    var fr = new FileReader();
    fr.onerror = function () { cb('사진을 읽지 못했어요. 다른 사진으로 다시 시도해 주세요.'); };
    fr.onload = function () {
      var img = new Image();
      img.onerror = function () { cb('사진을 열지 못했어요. JPG·PNG·WebP로 다시 올려 주세요.'); };
      img.onload = function () {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h) { cb('사진 크기를 확인하지 못했어요.'); return; }
        var scale = Math.min(1, PHOTO_W / w, PHOTO_H / h);
        var tries = [[0.72, 1], [0.62, 0.9], [0.52, 0.78]];
        var best = '';
        for (var i = 0; i < tries.length; i++) {
          var tw = Math.max(1, Math.round(w * scale * tries[i][1]));
          var th = Math.max(1, Math.round(h * scale * tries[i][1]));
          var cv = document.createElement('canvas');
          cv.width = tw; cv.height = th;
          var ctx = cv.getContext('2d');
          if (!ctx) break;
          /* 투명 PNG를 JPEG로 바꿀 때 배경이 검게 나오지 않게 흰색을 깐다 */
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tw, th);
          ctx.drawImage(img, 0, 0, tw, th);
          var out = '';
          try { out = cv.toDataURL('image/jpeg', tries[i][0]); } catch (e) { out = ''; }
          if (out && out.length <= PHOTO_MAX) { best = out; break; }
          if (out) best = out;
        }
        if (!photoOk(best)) { cb('사진이 너무 커요. 조금 더 작은 사진으로 올려 주세요.'); return; }
        cb('', best);
      };
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  }
  function setPhoto(which, data) {
    if (which === 'sos') ui.sosPhoto = data || ''; else ui.addPhoto = data || '';
    paintPhotoBox(which);
    if (data) toast(i18nTpl('사진을 첨부했어요 · {n}KB', { n: Math.round(data.length * 0.75 / 1024) }));
  }
  function paintPhotoBox(which) {
    var box = document.getElementById(which === 'sos' ? 'sosPhotoBox' : 'photoBox');
    if (!box) return;
    var data = which === 'sos' ? ui.sosPhoto : ui.addPhoto;
    box.innerHTML = photoPreviewHtml(data, which);
    box.hidden = !photoOk(data);
  }
  function pickPhoto(input, which) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    input.value = '';   /* 같은 파일을 다시 골라도 change가 오게 */
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) { toast('JPG·PNG·WebP 사진만 올릴 수 있어요.'); return; }
    if (file.size > PHOTO_RAW_MAX) { toast('사진이 너무 커요. 12MB 이하로 올려 주세요.'); return; }
    toast('사진을 줄이는 중…');
    photoResize(file, function (err, data) {
      if (err) { toast(err); return; }
      setPhoto(which, data);
    });
  }

  function qaHtml(p, n) {
    return '<div class="qa"><div class="q"><span class="qn">Q' + (n + 1) + '</span><span>' + esc(p.question) + '</span></div>' +
      '<div class="a">' + esc(p.options[p.answer]) + '</div>' +
      '<p class="ex">' + esc(p.explain) + '</p>' + photoHtml(p, 'in-explain') + figHtml(p) +
      '<div class="field-note quiet">현장·브랜드마다 기준이 다를 수 있어요.</div>' +
      '<div class="by"><span class="qa-auth">' + (p.mine ? '내가 낸 문제' : esc(p.author)) + authorBadges(p.author, p.promo, p.mine ? 'me' : p.author) + (p.promo ? ' · ' + esc(promoText(p.promo)) : '') + '</span>' +
      ' · ' + esc(i18nTpl('유익함 {n}', { n: p.useful })) + firstSolverBadge(p, true) + starBtn(p, 'mini') + '</div></div>';
  }

  /* ---------- 화면: 전자책 읽기 ----------
     분야가 22개라 목차로 나갔다 들어오지 않아도 되게, 상단에 분야 전환 칩과
     장 끝 이전/다음 이동을 둔다. 지금 보는 분야는 상단에 계속 표시된다. */
  function chapterNavHtml(chapters, i) {
    var prev = chapters[i - 1], next = chapters[i + 1];
    function btn(c, dir) {
      if (!c) return '<span class="chnav-btn ghost" aria-hidden="true"></span>';
      return '<button class="chnav-btn" data-act="reader-jump" data-room="' + esc(c.room.id) + '">' +
        '<span class="dir">' + (dir === 'prev' ? '← 이전 분야' : '다음 분야 →') + '</span>' +
        '<b>' + esc(c.room.emoji) + ' ' + esc(c.room.name) + '</b></button>';
    }
    return '<div class="chnav">' + btn(prev, 'prev') +
      '<button class="chnav-btn mid" data-act="reader-toc">목차</button>' + btn(next, 'next') + '</div>';
  }
  /* 📖 50일 차 — 장 끝에서 그 분야 문제로 넘어가는 다리.
     DataCamp 리뷰('짧게 설명한 직후 바로 손으로 풀게 할 때 남는다')와
     Osmosis 리뷰('영상마다 붙은 확인 문제가 없다')에서 착안.
     전자책은 읽기 전용이라 적립·권한과 무관하고, 누르면 읽던 자리를 저장하고 그 분야 방을 연다. */
  function chapterQuizHtml(room) {
    if (!room) return '';
    return '<div class="ch-quiz">' +
      '<div class="cq-t">📖 ' + esc(i18nTpl('읽은 내용을 10초 문제로 확인해 보세요')) + '</div>' +
      '<button class="btn block cq-btn" data-act="reader-quiz" data-room="' + esc(room.id) + '">🎯 ' + esc(i18nTpl('이 분야 문제 풀기')) + '</button>' +
      '</div>';
  }
  function viewReader() {
    var verified = state.problems.filter(isBookProblem);
    var chapters = bookChapters();
    var first = chapters[0];
    var rs = readStats();

    var html = '<div class="reader"><div class="reader-top">' +
      '<button class="icon-btn" data-act="close-reader" aria-label="닫기">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<div class="rt-t"><span class="ttl">현장에서 배운 것들 · 2026</span>' +
      '<span class="rnow" id="readerNow">' + (first ? 'CHAPTER ' + pad(first.no) + ' · ' + esc(first.room.name) : '') + '</span></div>' +
      '<span class="pg">' + verified.length + '문항</span></div>' +
      '<div class="reader-rail" role="tablist" aria-label="분야 전환">' +
      chapters.map(function (c) {
        var dn = readDone(c.room.id);
        return '<button class="rchip' + (dn ? ' done' : '') + '" role="tab" data-act="reader-jump" data-room="' + esc(c.room.id) + '" ' +
          'data-no="' + pad(c.no) + '" data-name="' + esc(c.room.emoji + ' ' + c.room.name) + '">' +
          '<span class="rn">' + c.no + '</span>' + esc(c.room.emoji) + ' ' + esc(c.room.name) +
          (dn ? '<span class="rck" aria-hidden="true">✓</span>' : '') + '</button>';
      }).join('') +
      '</div>' +
      '<div class="reader-scroll">';

    html += '<div class="r-cover"><div class="k">FIELD KNOWLEDGE VOL.1</div>' +
      '<h2>현장에서 배운 것들<br>2026 실무 지식</h2>' +
      '<div class="v">' + esc(i18nTpl('현장 엔지니어·주방장·전기기사가 직접 남긴 {n}문항', { n: verified.length })) + '</div>' +
      '<div class="rule"></div>' +
      '<div class="small muted">' + esc(i18nTpl('유익함 검증을 통과한 문제만 실시간으로 편찬됩니다.', {})) +
      '<br>' + esc(i18nTpl('마지막 갱신 {d}', { d: dayLabel(Date.now()) })) + '</div></div>';

    html += '<div class="r-toc"><h3>목차<span class="rtoc-prog">' + esc(i18nTpl('{n}/{m} 완독', { n: rs.done, m: rs.total })) + '</span></h3><ol>';
    chapters.forEach(function (c) {
      var dn = readDone(c.room.id);
      html += '<li><button class="rtoc' + (dn ? ' done' : '') + '" data-act="reader-jump" data-room="' + esc(c.room.id) + '">' +
        '<span class="i">' + pad(c.no) + '</span><span>' + esc(c.room.name) +
        '<span class="s">' + esc(tocSub(c)) + '</span></span>' +
        (dn ? '<span class="rdck" aria-hidden="true">✓</span>' : '') + '</button></li>';
    });
    html += '</ol></div>';

    chapters.forEach(function (c, ci) {
      html += '<section class="chapter" id="rch-' + esc(c.room.id) + '" data-room="' + esc(c.room.id) + '">' +
        '<div class="chead"><div class="cnum">CHAPTER ' + pad(c.no) + ' / ' + pad(chapters.length) + ' · ' + esc(catLabel(c.room.category)) +
        ' · ' + esc(i18nTpl('약 {n}분', { n: readMin(c.items) })) + '</div>' +
        '<h2>' + esc(c.room.emoji) + ' ' + esc(c.room.name) + '</h2>' +
        '<div class="csub">' + esc(c.room.intro) + '</div></div>';
      c.items.forEach(function (p, qi) {
        html += qaHtml(p, qi);
      });
      html += lockedBlock(c.room, c.deep);
      html += chapterQuizHtml(c.room);
      html += chapterNavHtml(chapters, ci);
      html += '</section>';
    });

    html += '<div style="margin-top:30px;text-align:center" class="small muted">— 끝 —</div>';
    /* 전자책을 끝까지 읽은 사람에게만 현장 가이드로 이어진다 */
    html += guideBanner();
    html += '</div></div>';
    return html;
  }

  /* 읽기 화면 분야 전환 — 목차 목록을 다시 그리지 않고 해당 챕터로 스크롤한다. */
  function readerSetNow(roomId) {
    var rail = document.querySelector('.reader-rail');
    if (!rail) return;
    var chips = rail.querySelectorAll('.rchip');
    var now = document.getElementById('readerNow');
    for (var i = 0; i < chips.length; i++) {
      var on = chips[i].getAttribute('data-room') === roomId;
      chips[i].classList.toggle('on', on);
      if (on) {
        chips[i].setAttribute('aria-current', 'true');
        var left = chips[i].offsetLeft - 14;
        if (left > 0) rail.scrollTo({ left: left, behavior: 'smooth' });
        if (now) now.textContent = 'CHAPTER ' + chips[i].getAttribute('data-no') + ' · ' + chips[i].getAttribute('data-name');
      } else {
        chips[i].removeAttribute('aria-current');
      }
    }
  }
  function readerGo(roomId) {
    var sc = document.querySelector('.reader-scroll');
    var el = document.getElementById('rch-' + roomId);
    if (!sc || !el) return;
    var top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8;
    /* 부드러운 스크롤은 지나가는 챕터의 지연 로딩 도해를 불러와 위치가 밀리므로
       분야 이동은 한 번에 이동한다(읽던 자리로 돌아오면 그대로). */
    sc.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
    readerSetNow(roomId);
  }
  function bindReader() {
    var sc = document.querySelector('.reader-scroll');
    if (!sc) return;
    var secs = Array.prototype.slice.call(sc.querySelectorAll('.chapter[data-room]'));
    if (!secs.length) return;
    var raf = 0, last = '', saveAt = 0;
    function currentId() {
      var top = sc.getBoundingClientRect().top;
      var idx = 0;
      for (var i = 0; i < secs.length; i++) {
        if (secs[i].getBoundingClientRect().top - top <= 90) idx = i;
      }
      return secs[idx].getAttribute('data-room');
    }
    /* 스크롤할 때마다 저장하면 문제 1,216개 상태를 통째로 다시 쓰게 된다 — 4초에 한 번만 */
    function saveSoon() {
      var now = Date.now();
      if (now - saveAt < 4000) return;
      saveAt = now;
      save();
    }
    /* 지금 장의 끝이 화면 안에 들어오면 완독으로 남긴다. 레일로 건너뛴 앞 장은 치지 않는다. */
    function markDone(id) {
      if (!id || readDone(id)) return;
      state.read.done[id] = Date.now();
      var chip = document.querySelector('.reader-rail .rchip[data-room="' + id + '"]');
      if (chip && !chip.querySelector('.rck')) {
        chip.classList.add('done');
        var ck = document.createElement('span');
        ck.className = 'rck';
        ck.setAttribute('aria-hidden', 'true');
        ck.textContent = '✓';
        chip.appendChild(ck);
      }
      var c = null;
      bookChapters().forEach(function (x) { if (x.room.id === id) c = x; });
      var n = readStats();
      if (READER_EVENTS_READY) cloudEvent('reader_done', { meta: { room: id, min: c ? readMin(c.items) : 0, done: n.done, total: n.total } });
      save();
    }
    sc.addEventListener('scroll', function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        var id = currentId();
        if (id !== last) { last = id; readerSetNow(id); }
        readMark(last, sc.scrollTop);
        for (var i = 0; i < secs.length; i++) {
          if (secs[i].getAttribute('data-room') !== last) continue;
          var r = secs[i].getBoundingClientRect();
          if (r.bottom - sc.getBoundingClientRect().top <= sc.clientHeight - 24) markDone(last);
          break;
        }
        saveSoon();
      });
    }, { passive: true });

    if (ui.readerJump) {
      var target = ui.readerJump;
      var deep = !!ui.readerDeep;
      ui.readerJump = null;
      ui.readerDeep = false;
      var el = document.getElementById((deep ? 'rdeep-' : 'rch-') + target);
      if (el) sc.scrollTop = Math.max(0, el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8);
      last = target;
      readerSetNow(target);
    } else if (ui.readerResume) {
      /* 이어 읽기 — 카드에 적힌 장과 같은 장으로 간다(완독한 장이면 다음 장 처음부터).
         다른 기기·다른 판에서 저장된 값이면 장 범위 밖일 수 있으므로 장 안으로 잘라 넣는다. */
      var rc = readResumeChapter();
      var rid = rc ? rc.room.id : '';
      var rel = rid ? document.getElementById('rch-' + rid) : null;
      var lastRoom = (state.read && state.read.last && state.read.last.room) || '';
      ui.readerResume = false;
      if (rel) {
        var stop = rel.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8;
        var want = lastRoom === rid ? (Number(state.read.last.y) || stop) : stop;
        sc.scrollTop = Math.max(0, Math.min(stop + rel.offsetHeight - sc.clientHeight, Math.max(stop, want)));
        last = rid;
        readerSetNow(rid);
      } else {
        last = currentId();
        readerSetNow(last);
      }
    } else {
      last = currentId();
      readerSetNow(last);
    }
  }

  /* 긴급 열람 묶음을 이미 산 사람의 소장판 차액 (누적 19,000원을 넘지 않게) */
  function upgradePrice() {
    return Math.max(0, PRICE - Math.min(num(state.passSpend, 0, 0, PRICE), PRICE));
  }

  /* 무료 맛보기 1문항 — 잠금 상태에서도 이 분야 심화의 대표 문항 하나는 결제 없이 보여 준다.
     대상은 전자책에 실린 검증 문항(isBookProblem)뿐이라 guide/ 공개 아카이브와 같은 내용이고,
     추가로 새는 문항은 없다. 풀이·적립과 무관한 읽기 전용 카드이며, 어떤 문항이 나오는지는
     새로고침마다 달라지지 않도록 '유익함 많은 순 → id 순' 고정 규칙으로 고른다. */
  function deepPreviewPick(list) {
    var pick = null;
    (list || []).forEach(function (p) {
      if (!pick) { pick = p; return; }
      var a = p.useful || 0, b = pick.useful || 0;
      if (a > b || (a === b && String(p.id) < String(pick.id))) pick = p;
    });
    return pick;
  }
  var CIRCLED = ['①', '②', '③', '④', '⑤'];
  function deepPreviewHtml(list) {
    var p = deepPreviewPick(list);
    if (!p) return '';
    var opts = (p.options || []).map(function (o, i) {
      var right = i === p.answer;
      return '<li' + (right ? ' class="on"' : '') + '>' +
        '<span class="pv-n">' + (CIRCLED[i] || (i + 1)) + '</span>' +
        '<span class="pv-o">' + esc(o) + '</span>' +
        (right ? '<span class="pv-ok">정답</span>' : '') + '</li>';
    }).join('');
    return '<div class="pv" data-pv="1" data-pid="' + esc(p.id) + '">' +
      '<div class="pv-head"><span class="pv-k">무료 맛보기</span>' +
      '<span class="pv-t">' + esc(i18nTpl('이 분야 심화 {n}문항 중 1문항', { n: list.length })) + '</span></div>' +
      '<div class="pv-q">' + esc(p.question) + '</div>' +
      '<ul class="pv-opts">' + opts + '</ul>' +
      '<p class="pv-ex"><b>해설</b> ' + esc(p.explain) + '</p>' +
      '</div>';
  }

  /* 열람권(3회 3,300원)과 소장(19,000원)을 같은 화면에서 비교한다.
     19,000 ÷ 3,300 = 5.76 → 묶음 6번(18회·19,800원)째부터 소장(19,000원)이 더 싸다는 사실을
     가격 상수에서 계산해 보여 준다(가격을 바꿔도 문구가 어긋나지 않게). */
  /* ---------- 📕 답을 본 직후의 심화 맛보기 CTA ----------
     Sololearn 리뷰(2026, Play 4.5/72.5만): "세 번째 레슨 전에 무료 연습이 끝났다",
     "돈을 내기 전에는 무엇이 열리는지 알 수 없다" — 무료 사용자가 값을 보기 전에
     지갑을 열게 하면 이탈한다. 그래서 결제 버튼이 아니라 **진짜 1문항**을 대답 직후에
     보여 준다(잠금 챕터의 무료 맛보기와 같은 문항). 결제·열람권이 이미 있는 분야에서는
     절대 뜨지 않는다 — Trivia Crack 리뷰(돈 낸 사람에게 또 결제를 조른다)의 반대. */
  function deepCtaHtml(p) {
    if (!p || p.deep) return '';
    if (roomOf(p.roomId).free) return '';
    if (chapterOpen(p.roomId)) return '';
    var c = null;
    bookChapters().forEach(function (x) { if (x.room.id === p.roomId) c = x; });
    if (!c || !c.deep || !c.deep.length) return '';    var room = c.room;
    return '<div class="deep-cta">' +
      '<div class="dc-top"><span class="dc-k">📕 ' + esc(i18nTpl('무료 맛보기')) + '</span>' +
      '<span class="dc-n">' + esc(i18nTpl('{n}문항', { n: c.deep.length })) + '</span></div>' +
      '<div class="dc-t">' + esc(String(room.deep || '').replace(/^심화\s*·\s*/, '')) + '</div>' +
      '<p class="dc-p">' + esc(i18nTpl('답을 본 김에, 같은 분야 심화 1문항을 무료로 읽어 보세요')) + '</p>' +
      '<button class="btn block dc-btn" data-act="deep-preview" data-room="' + esc(room.id) + '">' +
      esc(i18nTpl('심화 맛보기 무료로 보기')) + '</button></div>';
  }

  /* upgrade_click 이벤트 — 같은 분야를 10초 안에 다시 누른 것은 도배로 보고 한 번만 남긴다
     (events 테이블 보호). 서버가 연결돼 있지 않으면 cloudEvent가 스스로 아무 것도 하지 않는다. */
  var upgradeEvAt = { room: '', ts: 0 };
  function deepUpgradeEvent(roomId, from) {
    var now = Date.now();
    if (roomId && upgradeEvAt.room === roomId && now - upgradeEvAt.ts < 10000) return;
    upgradeEvAt = { room: roomId || '', ts: now };
    cloudEvent('upgrade_click', { meta: { price: PASS_PRICE, from: from || '', room: roomId || '' } });
  }

  /* 세션당 노출 상한 — 같은 분야에서 문제를 다섯 개 풀면 카드도 다섯 번 뜨는 것을 막는다
     (Imprint·Trivia Crack 리뷰: 같은 결제 유도 반복이 1★의 최대 원인). 분야당 한 번,
     한 번 방문에 최대 3번까지만. 재방문하면 다시 보인다(세션 메모리라 저장값 없음). */
  var deepCtaSeen = dict();
  var deepCtaShown = 0;
  function deepCtaEligible(p) {
    if (!p || p.deep) return false;
    if (roomOf(p.roomId).free) return false;
    if (chapterOpen(p.roomId)) return false;
    if (has(deepCtaSeen, p.roomId) || deepCtaShown >= 3) return false;
    var c = null;
    bookChapters().forEach(function (x) { if (x.room.id === p.roomId) c = x; });
    return !!(c && c.deep && c.deep.length);
  }

  function passCompareHtml() {
    /* 묶음을 n번 사면 처음으로 소장값을 넘는 n (3,300×6=19,800 > 19,000) */
    var n = Math.floor(PRICE / PASS_PRICE) + 1;
    var bundleN = PASS_PRICE * n;
    var prevN = n - 1;
    var prevAmt = PASS_PRICE * prevN;
    return '<div class="pv-cmp">' +
      '<div class="pv-cmp-row">' +
      '<div class="pv-cmp-o"><span class="k">열람권</span><b>' + fmtNum(PASS_PRICE) + '원</b><span>' + esc(i18nTpl('3회 · 회당 {p}원', { p: fmtNum(Math.round(PASS_PRICE / PASS_USES)) })) + '</span></div>' +
      '<span class="vs">vs</span>' +
      '<div class="pv-cmp-o best"><span class="k">소장 (추천)</span><b>' + fmtNum(PRICE) + '원</b><span>모든 분야 심화 계속</span></div>' +
      '</div>' +
      '<div class="pv-cmp-tip"><b>' + esc(i18nTpl('묶음 {n}번째부터는 소장이 이득', { n: n })) + '</b>' +
      '<span>' + esc(i18nTpl('{a}원 × {n} = {b}원({c}회). 소장 {d}원보다 비쌉니다. 묶음 {m}번({e}원)까지는 묶음이 더 쌉니다.', { a: fmtNum(PASS_PRICE), n: n, b: fmtNum(bundleN), c: PASS_USES * n, d: fmtNum(PRICE), m: prevN, e: fmtNum(prevAmt) })) + '</span></div>' +
      '</div>';
  }

  /* 목차 한 줄 — 숫자가 문장 안에 들어가므로 사전 규칙 대신 문장 틀(i18nTpl)로 만든다 */
  function tocSub(c) {
    var open = chapterOpen(c.room.id);
    var st = open === 'owner' ? '🔓 제작자 전체 열람'
      : (state.paid[c.room.id] ? '심화 포함'
        : (open === 'pass1h' || open === 'pass24' ? '1시간 열람 중' : '심화 챕터 잠금'));
    var mins = i18nTpl('약 {n}분', { n: readMin(c.items) });
    return c.deep.length
      ? i18nTpl('{n}문항 + 심화 {d} · {state} · {t}', { n: c.items.length, d: c.deep.length, state: i18nTpl(st, {}), t: mins })
      : i18nTpl('{n}문항 · {state} · {t}', { n: c.items.length, state: i18nTpl(st, {}), t: mins });
  }

  /* 읽는 데 걸리는 시간 — 읽기 전에 '얼마나 걸리는지' 먼저 보여 달라는 해외 리뷰(Imprint) 반영.
     본문·보기·해설 글자 수를 450자/분으로 나눈 어림값(최소 1분). 표시 전용이다. */
  function readMin(items) {
    var chars = 0;
    (items || []).forEach(function (p) {
      chars += String(p.q || '').length + String(p.explain || '').length;
      (p.opts || []).forEach(function (o) { chars += String(o || '').length; });
    });
    /* 글자 수 기준(450자/분)과 문항 수 기준(1문항 0.5분) 중 큰 쪽 — 한자·가나처럼 글자당 뜻이
       많은 언어에서 시간이 절반으로 깎여 보이지 않게 한다 */
    return Math.max(1, Math.round(Math.max(chars / 450, (items || []).length * 0.5)));
  }

  /* ---------- 📖 읽기 진행 — 완독·이어 읽기 ----------
     Blinkist 리뷰(150건 중 19건이 결제·해지 불만)와 Anki 리뷰(낮은 별 75건 중 21건이
     '어디서 시작해야 할지 모르겠다')의 공통 교훈은 하나다 — 읽는 앱은 '다음에 어디를 볼지'를
     화면이 정해 줘야 한다. 완독·마지막 자리는 이 기기에만 저장하고, 서버에는 reader_open·
     reader_done 이벤트만 남겨 완독률을 볼 수 있게 한다. 표시 전용이라 권한·결제와 무관하다. */
  function readBucket(k) {
    var r = state.read;
    return (r && r[k] && typeof r[k] === 'object') ? r[k] : dict();
  }
  function readDone(roomId) { return !!readBucket('done')[roomId]; }
  function readStats() {
    var chs = bookChapters();
    var done = 0;
    var bk = readBucket('done');
    chs.forEach(function (c) { if (bk[c.room.id]) done++; });
    return { total: chs.length, done: done };
  }
  /* 이어 읽을 장 — 마지막으로 본 장이 아직 완독 전이면 그 장, 아니면 첫 미완독 장 */
  function readResumeChapter() {
    var chs = bookChapters();
    if (!chs.length) return null;
    var lastId = (state.read && state.read.last && state.read.last.room) || '';
    var last = null, i;
    for (i = 0; i < chs.length; i++) if (chs[i].room.id === lastId) last = chs[i];
    if (last && !readDone(last.room.id)) return last;
    for (i = 0; i < chs.length; i++) if (!readDone(chs[i].room.id)) return chs[i];
    return last || chs[0];
  }
  /* 한 번이라도 읽기 화면을 열었는지 — 이어 읽기 버튼을 보일지 정한다 */
  function readStarted() {
    var r = state.read;
    if (!r) return false;
    var at = readBucket('at');
    return !!(r.last && r.last.room) || Object.keys(at).length > 0;
  }
  function readMark(roomId, y) {
    if (!roomId) return;
    var now = Date.now();
    state.read.at[roomId] = now;
    state.read.last = { room: roomId, y: Math.max(0, Math.min(5e4, Math.floor(y || 0))) };
  }
  /* reader_open·reader_done은 서버 events.type 허용 목록에 아직 없다 — 지금 보내면
     fn_log_event가 400을 돌려주고 브라우저 콘솔에 오류가 남는다(실측). schema.sql의
     마이그레이션(events_type_check + fn_log_event 허용 목록)을 DB에 적응한 뒤 이 값을
     true로 바꾸면 바로 계측이 시작된다. 그전까지는 기기 저장(state.read)만 쌓인다. */
  var READER_EVENTS_READY = false;
  /* reader_open 이벤트 — 어느 장을 열었고 몇 분짜리인지 남긴다(완독률의 분모).
     같은 장을 30초 안에 다시 연 것은 도배로 보고 한 번만 남긴다(이벤트 테이블 보호). */
  var readerEvAt = { room: '', ts: 0 };
  function readerOpenEvent(roomId, from, resume) {
    if (!READER_EVENTS_READY) return;
    var now = Date.now();
    if (roomId && readerEvAt.room === roomId && now - readerEvAt.ts < 30000) return;
    readerEvAt = { room: roomId || '', ts: now };
    var c = null;
    bookChapters().forEach(function (x) { if (x.room.id === roomId) c = x; });
    cloudEvent('reader_open', { meta: { room: roomId || '', min: c ? readMin(c.items) : 0, from: from || '', resume: resume ? 1 : 0 } });
  }

  function lockedBlock(room, deepItems) {
    var open = chapterOpen(room.id);
    var uses = state.shortUses || 0;
    var list = deepItems || [];
    var from = Math.max(0, state.problems.filter(function (p) {
      return p.roomId === room.id && isBookProblem(p) && !p.deep;
    }).length);
    var body = list.map(function (p, i) { return qaHtml(p, from + i); }).join('');
    var head = '<div class="deep-head"><span class="dh-k">심화</span>' +
      '<span class="dh-t">' + esc(String(room.deep || '').replace(/^심화\s*·\s*/, '')) + '</span>' +
      '<span class="dh-n">' + esc(i18nTpl('{n}문항', { n: list.length })) + '</span></div>';
    var wrapOpen = '<div id="rdeep-' + esc(room.id) + '" class="locked unlocked">';

    if (open === 'owner') {
      /* 🔓 제작자 전체 열람 — 심화 Q&A를 결제·열람권 없이 그대로 보여 준다 */
      return wrapOpen + head + body +
        '<div class="owner-note">' + i18nTpl('🔓 <b>제작자 전체 열람</b> · 이 기기 화면에서만 잠금을 풀었습니다. 결제·열람권과 무관하고, 끄면 다시 잠깁니다.') + '</div></div>';
    }
    if (open === 'paid') {
      return wrapOpen + head + body +
        '<div class="small" style="line-height:1.7;color:#2f5d4a">전체 소장판에 포함된 심화 챕터입니다. 계속 열람할 수 있습니다.</div></div>';
    }
    if (open === 'pass24' || open === 'pass1h') {
      var until = open === 'pass24' ? state.passes24[room.id] : state.shortPass[room.id];
      return wrapOpen + head + body +
        '<div class="small" style="line-height:1.7;color:#2f5d4a">' +
        (open === 'pass24' ? '24시간 열람권' : '긴급 열람 1회') + '로 열린 심화 챕터입니다.<br>' +
        '<span class="pass-left" data-pass-left="' + until + '">남은 시간 ' + fmtLeft(passLeft(room.id)) + '</span>' +
        ' 후 다시 잠깁니다.</div></div>';
    }
    return '<div id="rdeep-' + esc(room.id) + '" class="locked">' +
      deepPreviewHtml(list) +
      '<div class="veil plain"><div class="lockic">🔒</div>' +
      '<div class="lt">' + esc(String(room.deep || '').replace(/^심화\s*·\s*/, '')) + '</div>' +
      '<div class="ls">' + (list.length
        ? esc(i18nTpl('이 분야 심화 {n}문항 중 1문항만 무료 · 나머지 {m}문항은 열람권 필요', { n: list.length, m: list.length - 1 }))
        : esc(i18nTpl('심화 문항을 준비 중입니다.', {}))) +
      '<br>' + esc(i18nTpl('긴급 열람 1회=1시간 · 3회 {p}원', { p: fmtNum(PASS_PRICE) })) + '</div>' +
      passCompareHtml() +
      '<div class="buy-opts">' +
      (uses > 0
        ? '<button class="buy" data-act="use-1h" data-room="' + room.id + '">' + esc(i18nTpl('긴급 열람 1회 사용 · 남은 {n}회', { n: uses })) + '</button>'
        : '<button class="buy" data-act="buy-1h" data-room="' + room.id + '">' + esc(i18nTpl('긴급 열람 3회 묶음 · {p}원', { p: fmtNum(PASS_PRICE) })) + '</button>') +
      (refillEligible()
        ? '<button class="buy ghost refill" data-act="pass-sheet" data-room="' + room.id + '">' + esc(i18nTpl('리필권 1회 · {p}원 (다른 구성 보기)', { p: fmtNum(REFILL_PRICE) })) + '</button>'
        : '') +
      '<button class="buy ghost" data-act="buy" data-room="' + room.id + '">' +
      (function () {
        var up = upgradePrice();
        return (up > 0 && up < PRICE)
          ? esc(i18nTpl('소장판 업그레이드 · 나머지 {a}원 (이미 낸 {b}원 차감)', { a: fmtNum(up), b: fmtNum(PRICE - up) }))
          : esc(i18nTpl('전체 소장판 · {p}원', { p: fmtNum(PRICE) }));
      })() + '</button>' +
      ((state.attend && state.attend.passes > 0)
        ? '<button class="buy pass-buy" data-act="use-pass" data-room="' + room.id + '">' + esc(i18nTpl('무료 열람권 사용 · 24시간', {})) + '</button>'
        : '') +
      '</div></div>';
  }

  /* ---------- 오버레이 ---------- */
  function renderOverlay() {
    var root = $('#overlays');
    var tr = $('#toasts');
    if (tr && ui.sheet) tr.innerHTML = '';
    var html = '';
    if (ui.quiz) html += viewQuiz();
    else if (ui.reader) html += viewReader();
    if (ui.flash) html += viewFlash();
    if (ui.tierQuiz) html += viewTierQuiz();
    if (ui.duel) html += viewDuelQuiz();
    if (ui.duelIntro) html += viewDuelIntro();
    /* 완주 결과는 아래에 깔고, 구매 시트·결제 완료 시트는 그 위에 올린다 */
    if (ui.dailyResult) html += viewDailyResult();
    if (ui.sheet === 'withdraw') html += withdrawSheet();
    else if (ui.sheet === 'orders') html += ordersSheet();
    else if (ui.sheet === 'backup') html += backupSheet();
    else if (ui.sheet === 'report') html += reportSheet();
    else if (ui.sheet === 'paydone') html += payDoneSheet();
    else if (ui.sheet === 'pass') html += passSheet();
    else if (ui.sosOpen) html += viewSosDetail();
    if (ui.duelResult) html += viewDuelResult();
    if (ui.wsSheet) html += wsSheet();
    if (ui.wsTrouble) html += wsTroubleSheet();
    if (ui.zoom) html += zoomView();
    if (ui.tut !== null) html += viewTutorial();
    if (ui.admin) html += adminSheet();
    if (ui.tierResult) html += viewTierResult();
    root.innerHTML = html;
    /* 시트·오버레이는 render()를 거치지 않고 바로 그려진다(i18nTpl을 거치지 않은 글자가 남는다).
       영어·일본어 화면에서 결제 시트가 한국어로 뜨던 문제를 여기서 막는다.
       ⚠ 한 번에 #overlays 전체를 넘기면 독서 화면(책 전체)이 2만 노드를 넘어
       뒤에 붙은 시트까지 번역기가 도달하지 못한다 → 겹친 것마다 따로 돌린다. */
    if (!isKO() && PACK[LANG]) {
      for (var oi = 0; oi < root.children.length; oi++) translateDom(root.children[oi]);
    }

    var appbar = $('#appbar');
    if (ui.quiz || ui.reader || ui.flash || ui.tierQuiz || ui.duel || ui.duelIntro) appbar.style.visibility = 'hidden';
    else appbar.style.visibility = '';
    if (ui.reader) bindReader();
  }

  /* ---------- 언어 선택 시트 (12개) ---------- */
  function langSheet() {
    var rows = LANGS.map(function (l) {
      return '<button class="lang-row' + (l.c === LANG ? ' on' : '') + '" data-act="set-lang" data-lang="' + l.c + '" lang="' + l.c +
        '" dir="' + (l.rtl ? 'rtl' : 'ltr') + '"><span class="lr-n">' + esc(l.n) + '</span>' +
        '<span class="lr-s">' + l.s + '</span>' + (l.c === LANG ? '<span class="lr-chk" aria-hidden="true">✓</span>' : '') + '</button>';
    }).join('');
    return '<div class="sheet-wrap" data-act="sheet-close"><div class="sheet lang-sheet" data-stop="1" role="dialog" aria-modal="true" aria-label="언어 선택">' +
      '<h3>언어 선택</h3><div class="sub">12개 언어로 앱을 쓸 수 있어요. 고른 언어는 이 기기에 기억됩니다.</div>' +
      '<div class="lang-list">' + rows + '</div>' +
      '<div class="acts"><button class="btn sec" data-act="sheet-close">닫기</button></div>' +
      '</div></div>';
  }

  /* ---------- 관리자(제작자) 열기 시트 ----------
     일반 사용자에게는 코드 힌트를 주지 않는다. 틀린 값은 그냥 열리지 않고, 맞는 코드일 때만
     이 기기의 전체 열람 스위치(?owner= 와 같은 상태)가 켜진다. */
  function adminSheet() {
    return '<div class="tut" role="dialog" aria-modal="true" aria-label="관리자 열기">' +
      '<div class="tut-card admin-card">' +
      '<div class="tut-top"><span class="tut-brand">Admin</span>' +
      '<button class="tut-skip" data-act="admin-close">닫기</button></div>' +
      '<div class="tut-body">' +
      '<h2 class="tut-h">관리자 열기 / Admin</h2>' +
      '<p class="tut-p">관리자 코드를 입력하면 이 기기에서 전체 열람이 켜집니다.</p>' +
      '<input id="owner-code" class="admin-input" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Code" aria-label="관리자 코드">' +
      '<div class="acts admin-acts"><button class="btn sec" data-act="admin-close">취소</button>' +
      '<button class="btn" data-act="admin-submit">' + esc(i18nTpl('확인')) + '</button></div>' +
      '</div></div></div>';
  }

  function withdrawSheet() {
    var max = state.points;
    var all = Math.floor(max / 1000) * 1000;
    var amt = state._wAmt || Math.min(max, Math.max(MIN_WITHDRAW, all));
    if (amt > max) amt = max;
    var quick = [5000, 10000, 20000].filter(function (v) { return v <= max; });
    var chips = quick.map(function (v) {
      return '<button class="chip' + (amt === v ? ' on' : '') + '" data-act="w-amt" data-v="' + v + '">' + fmtNum(v) + 'P</button>';
    }).join('');
    if (all >= MIN_WITHDRAW && quick.indexOf(all) < 0) {
      chips += '<button class="chip' + (amt === all ? ' on' : '') + '" data-act="w-amt" data-v="' + all + '">' + esc(i18nTpl('전액 {n}P', { n: fmtNum(all) })) + '</button>';
    }
    return '<div class="sheet-wrap" data-act="sheet-close"><div class="sheet" data-stop="1">' +
      '<h3>출금 신청</h3><div class="sub">' + esc(i18nTpl('최소 {n}P부터 신청할 수 있어요.', { n: fmtNum(MIN_WITHDRAW) })) + '</div>' +
      '<div class="amt-opts">' + chips + '</div>' +
      '<div class="rows"><div class="row"><span>출금 포인트</span><b>' + fmtNum(amt) + 'P</b></div>' +
      '<div class="row"><span>입금 계좌</span><b>등록 계좌 · 시뮬레이션</b></div>' +
      '<div class="row"><span>신청 후 잔액</span><b>' + fmtNum(Math.max(0, state.points - amt)) + 'P</b></div></div>' +
      '<div class="acts"><button class="btn sec" data-act="sheet-close">취소</button>' +
      '<button class="btn" data-act="w-confirm" data-v="' + amt + '">' + esc(i18nTpl('신청하기')) + '</button></div>' +
      '</div></div>';
  }

  /* 오늘의 5문제 완주 결과 시트 — 결과를 한 번에 보여 주고, 틀린 분야가 있으면
     '심화 해설 보기'로 이어진다(이미 열람 권한이 있으면 바로, 없으면 구매 시트로). */
  function viewDailyResult() {
    var d = ui.dailyResult;
    if (!d) return '';
    /* 33일 차 — 푼 문제 줄은 누르면 그 문제의 정답·해설을 다시 연다.
       Gauth 리뷰(하위 리뷰 791건 분석): '답만 주고 왜인지 설명이 없다'(43건)가 단골 불만이고,
       Peak 리뷰는 '다시 보거나 다시 풀 수 없다'가 1★의 이유였다. 완주 결과는 점수만 보여 주고
       끝나지 않고, 틀린 문제부터 바로 해설로 이어져야 한다. 건너뛴(안 푼) 문제는 열지 않는다. */
    var rowsHtml = d.rows.map(function (r, i) {
      var room = roomOf(r.roomId);
      var inner = '<span class="dl-k">' + (i + 1) + '</span>' +
        '<span class="dl-q">' + esc(r.q.length > 26 ? r.q.slice(0, 26) + '…' : r.q) + '</span>' +
        '<span class="dl-r">' + esc(room.emoji) + ' ' + esc(room.name) + '<em>' + (r.ok ? '정답' : (r.done ? '오답' : '건너뜀')) + '</em></span>';
      if (!r.done) return '<div class="dl-row ' + (r.ok ? 'ok' : 'no') + '">' + inner + '</div>';
      return '<button type="button" class="dl-row tap ' + (r.ok ? 'ok' : 'no') + '" data-act="daily-row" data-pid="' + esc(r.id) + '" aria-label="' + esc(i18nTpl('문제를 누르면 해설을 다시 봅니다')) + '">' +
        inner + '<svg class="dl-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>';
    }).join('');
    var anyTap = d.rows.some(function (r) { return r.done; });
    var sub = i18nTpl('정답 {a} · 오답 {b} · {c}문제', { a: d.correct, b: d.wrong, c: d.total });
    var body = '';
    if (d.wrong > 0) {
      var names = d.wrongRooms.map(function (w) {
        var r = roomOf(w.roomId);
        return '<span class="dl-chip">' + esc(r.emoji) + ' ' + esc(r.name) + ' <b>' + w.n + '</b></span>';
      }).join('');
      body += '<div class="dl-deep">' +
        '<div class="dl-dt">오늘 틀린 분야</div>' +
        '<div class="dl-chips">' + names + '</div>';
      /* 🔁 틀린 문제만 지금 다시 풀기 — Knowt 리뷰('세트를 마치자마자 틀린 것을 다시')에서 착안.
         적립·내일 복습 예약은 그대로, 결과 시트는 세션에 담아 두었다가 마치면 돌아온다. */
      var retryN = 0;
      d.rows.forEach(function (r) { if (r.done && !r.ok) retryN++; });
      if (retryN > 0) {
        body += '<button class="btn sec block dl-retry" data-act="daily-retry">' +
          esc(i18nTpl('틀린 문제만 다시 풀기 ({n}개)', { n: retryN })) + '</button>';
      }
      if (d.deepRoom) {
        var left = state.shortUses || 0;
        var freePass = (state.attend && state.attend.passes) || 0;
        var already = chapterOpen(d.deepRoom);
        /* 무료로 어디까지 되는지 먼저 밝힌다 — 값을 묻기 전에 (Quizlet 리뷰의 1순위 불만이 '결과를 본 뒤에야 유료임을 알게 되는 것') */
        if (!already) body += '<div class="dl-note free">잠긴 챕터에서도 1문항은 무료로 볼 수 있어요.</div>';
        body += '<button class="btn block dl-buy" data-act="daily-deep">' +
          (already ? '틀린 분야 심화 해설 보기 · 계속 열람' : '오늘 틀린 분야 심화 해설 보기 (1시간 열람권 1회 차감)') + '</button>' +
          '<div class="dl-note">' + (already
            ? '이미 이 분야 심화 챕터가 열려 있어요. 바로 이어서 봅니다.'
            : (left > 0
            ? '긴급 열람 ' + left + '회 남음 · 1회를 써서 1시간 동안 엽니다'
              : (freePass > 0 ? '24시간 무료 열람권 ' + freePass + '장이 있어요 — 구매 시트에서 고를 수 있습니다'
                : (refillEligible()
                  ? esc(i18nTpl('열람권이 없어요 · {p}원 3회 묶음 또는 {r}원 리필권', { p: fmtNum(PASS_PRICE), r: fmtNum(REFILL_PRICE) }))
                  : esc(i18nTpl('열람권이 없어요 · {p}원 3회 묶음으로 열 수 있어요', { p: fmtNum(PASS_PRICE) })))))) + '</div>';
      } else {
        body += '<div class="dl-note">이 분야는 심화 챕터를 아직 준비 중이에요. 대신 틀린 문제는 내일 복습으로 다시 나옵니다.</div>';
      }
      body += '</div>';
    } else {
      body += '<div class="dl-all">🎉 오늘 5문제를 모두 맞혔어요. 내일 새 문제가 준비됩니다.</div>';
    }
    /* 개인 최고 — 지금까지의 내 기록과 오늘을 나란히 보여 준다. 무료로, 결과 화면에서 바로. */
    var best = d.best;
    var bestHtml = '';
    if (best && best.total) {
      bestHtml = '<div class="dl-best">' +
        '<span class="db-l">🏅 ' + esc(i18nTpl('내 최고 {a}/{b}', { a: best.ok, b: best.total })) + '</span>' +
        (best.first ? '<em class="db-t">' + esc(i18nTpl('첫 기록')) + '</em>'
          : (best.isNew ? '<em class="db-t new">' + esc(i18nTpl('🎉 신기록!')) + '</em>' : '')) +
        '<span class="db-r">' + esc(i18nTpl('{n}회 완주', { n: best.runs })) + '</span></div>';
    }
    return '<div class="sheet-wrap" data-act="daily-result-close"><div class="sheet dl-sheet" data-stop="1">' +
      '<div class="dl-top"><span class="dl-ic" aria-hidden="true">🔥</span>' +
      '<div><h3>' + esc(i18nTpl('오늘의 {n}문제 완주', { n: d.total || DAILY_SET })) + '</h3><div class="sub">' + esc(sub) + '</div></div>' +
      (d.got > 0 ? '<span class="dl-gain">+' + d.got + 'P</span>' : '') + '</div>' +
      bestHtml +
      '<div class="dl-rows">' + rowsHtml + '</div>' +
      (anyTap ? '<div class="dl-tap">' + esc(i18nTpl('문제를 누르면 해설을 다시 봅니다')) + '</div>' : '') +
      body +
      '<div class="acts" style="margin-top:12px"><button class="btn" data-act="daily-more">' +
      esc(i18nTpl('한 문제 더 풀기')) + '</button></div>' +
      '<div class="acts"><button class="btn sec" data-act="daily-result-close">홈으로</button>' +
      '<button class="btn sec" data-act="tab" data-tab="ebook">전자책 보기</button></div>' +
      '</div></div>';
  }

  /* 리필권을 제안할 조건 — 이미 긴급 열람 묶음을 산 적이 있고, 남은 횟수가 1회 이하 */
  function refillEligible() {
    return num(state.passSpend, 0, 0, PRICE) > 0 && (state.shortUses || 0) <= 1;
  }

  /* 긴급 열람권 구매 시트 — 3회 묶음과 리필권(1회)을 함께 보여 준다.
     소장판(19,000원)·차액 결제는 기존 흐름 그대로 아래에 둔다. */
  function passSheet() {
    var roomId = ui.passRoom || '';
    var room = roomId ? roomOf(roomId) : null;
    var up = upgradePrice();
    var canUp = up > 0 && up < PRICE;
    var freePass = (state.attend && state.attend.passes) || 0;
    /* 무료/열람권 경계를 숫자로 먼저 밝힌다 — Brainly 리뷰의 1순위 불만이
       '무료 한도가 어디인지 모른 채 답이 흐려지는 것'이었다. 우리는 어디까지 무료인지 적는다. */
    var deepN = 0;
    bookChapters().forEach(function (c) { if (room && c.room.id === room.id) deepN += c.deep.length; });
    var h = '<div class="sheet-wrap" data-act="sheet-close"><div class="sheet pass-sheet" data-stop="1">' +
      '<h3>긴급 열람권</h3>' +
      '<div class="sub">' + (room ? esc(room.emoji) + ' ' + esc(room.name) + ' · ' : '') +
      esc(i18nTpl('심화 챕터 · 1회 = 1시간 열람', {})) + '</div>' +
      '<div class="pass-bound">' +
      '<div class="pb-row"><b class="pb-free">' + esc(i18nTpl('무료')) + '</b><span>' +
      esc(i18nTpl('오늘의 5문제 · 분야별 3문제 · 오답 복습 · 심화 1문항')) + '</span></div>' +
      (deepN > 1 ? '<div class="pb-row"><b class="pb-pass">' + esc(i18nTpl('열람권')) + '</b><span>' +
        esc(i18nTpl('이 분야 심화 {n}문항 전체 · 1회 1시간', { n: deepN })) + '</span></div>' : '') +
      '</div>' +
      '<div class="pass-opts">';
    h += '<button class="pass-opt main" data-act="pass-buy-bundle" data-room="' + esc(roomId) + '">' +
      '<span class="po-l"><span class="po-t">긴급 열람 3회 묶음</span><span class="po-s">' + esc(i18nTpl('한 번에 3회 · 1회 {p}원꼴', { p: fmtNum(Math.round(PASS_PRICE / PASS_USES)) })) + '</span></span>' +
      '<span class="po-p">' + fmtNum(PASS_PRICE) + '원</span></button>';
    if (refillEligible()) {
      h += '<button class="pass-opt" data-act="pass-buy-refill" data-room="' + esc(roomId) + '">' +
        '<span class="po-l"><span class="po-t">리필권 1회</span><span class="po-s">이미 묶음을 산 분께 · 이번 한 번만</span></span>' +
        '<span class="po-p">' + fmtNum(REFILL_PRICE) + '원</span></button>';
    }
    h += '<button class="pass-opt ghost" data-act="pass-buy-paid" data-room="' + esc(roomId) + '">' +
      '<span class="po-l"><span class="po-t">' + (canUp ? '소장판으로 올리기' : '전체 소장판') + '</span>' +
      '<span class="po-s">모든 분야 심화 챕터를 계속 열람</span></span>' +
      '<span class="po-p">' + fmtNum(canUp ? up : PRICE) + '원</span></button>';
    if (freePass > 0) {
      h += '<button class="pass-opt free" data-act="use-pass-from-sheet" data-room="' + esc(roomId) + '">' +
        '<span class="po-l"><span class="po-t">무료 열람권 사용</span><span class="po-s">' + freePass + '장 보유 · 24시간 열람</span></span>' +
        '<span class="po-p">0원</span></button>';
    }
    h += '</div>';
    h += '<div class="pass-freeline">' + esc(i18nTpl('정답·해설 미리보기와 내 기록은 열람권 없이도 계속 무료예요')) + '</div>' +
      /* Blinkist 리뷰 150건 중 19건·별 1점 31건 중 17건이 '결제·갱신·해지' 불만이었다.
         우리는 구독이 아니라 1회 결제라는 사실을 결제 직전 화면에 적어 둔다(돈을 내는 자리). */
      '<div class="pass-oneshot">' + esc(i18nTpl('1회 결제 · 구독 아님 · 자동으로 다시 결제되지 않아요', {})) + '</div>';
    if (canUp) h += '<div class="dl-note" style="text-align:center">' +
      esc(i18nTpl('이미 낸 {a}원을 빼고 차액만 결제해요 · 전체 {b}원', { a: fmtNum(PRICE - up), b: fmtNum(PRICE) })) + '</div>';
    h += '<p class="small muted" style="margin-top:10px;line-height:1.5;text-align:center">지금은 화면 동작을 확인하는 시뮬레이션입니다.</p>' +
      '<div class="acts" style="margin-top:10px"><button class="btn sec" data-act="sheet-close">닫기</button></div>' +
      '</div></div>';
    return h;
  }

  /* 긴급 열람 3회 묶음 결제 직후 — 가장 만족이 큰 순간에 소장판 차액을 한 번만 권한다.
     가격·결제는 기존 소장판(upgradePrice) 흐름을 그대로 쓰고, 화면에는 구매자가 알아야 할 금액만 적는다. */
  function payDoneSheet() {
    var up = upgradePrice();
    var canUp = up > 0 && up < PRICE;
    /* 리필권(1회) 결제도 같은 시트를 쓴다 — 문구·금액만 다르다 */
    var refill = ui.pdKind === 'refill';
    return '<div class="sheet-wrap" data-act="sheet-close"><div class="sheet pd-sheet" data-stop="1">' +
      '<div class="pd-top"><span class="pd-check" aria-hidden="true">✓</span>' +
      '<div><h3>결제 완료</h3><div class="sub">' +
      (refill ? '긴급 열람 1회가 충전됐어요 · 1회 1시간' : '긴급 열람 3회가 충전됐어요 · 1회 1시간') + '</div></div></div>' +
      '<div class="rows"><div class="row"><span>결제 금액</span><b>' + fmtNum(refill ? REFILL_PRICE : PASS_PRICE) + '원</b></div>' +
      '<div class="row"><span>남은 긴급 열람</span><b>' + fmtNum(state.shortUses || 0) + '회</b></div>' +
      (ui.pdOrd ? '<div class="row"><span>' + esc(i18nTpl('주문번호')) + '</span><b>' + esc(ui.pdOrd.id) + '</b></div>' : '') +
      '</div>' +
      (canUp
        ? '<div class="pd-up"><div class="pd-t">' + (refill ? '한 번만 더 볼 때마다 다시 결제하는 대신' : '3회를 다 쓴 뒤에도 계속 보려면') + '</div>' +
          '<div class="pd-s">심화 챕터 전체를 계속 열람하는 소장판으로 바꿀 수 있어요.</div>' +
          '<button class="btn block pd-buy" data-act="paydone-upgrade">' +
          esc(i18nTpl('차액 {a}원으로 소장하기', { a: fmtNum(up) })) + '</button>' +
          '<div class="pd-note">' +
          esc(i18nTpl('이미 낸 {a}원을 빼고 차액만 결제해요 · 전체 {b}원', { a: fmtNum(PRICE - up), b: fmtNum(PRICE) })) + '</div></div>'
        : '') +
      '<div class="acts" style="margin-top:12px">' +
      '<button class="btn sec" data-act="ord-open">' + esc(i18nTpl('영수증 보기')) + '</button>' +
      '<button class="btn sec" data-act="sheet-close">' +
      (refill ? '이번 한 번만 볼게요' : '일단 3회만 볼게요') + '</button></div>' +
      '<div class="pass-oneshot">' + esc(i18nTpl('1회 결제 · 구독 아님 · 자동으로 다시 결제되지 않아요', {})) + '</div>' +
      '<p class="small muted" style="margin-top:10px;line-height:1.5;text-align:center">지금은 화면 동작을 확인하는 시뮬레이션입니다.</p>' +
      '</div></div>';
  }

  function openReportSheet(pid, preset) {
    var p = findProblem(pid);
    if (!p) return;
    if (state.reportsByMe[pid]) { toast('이미 신고한 문제예요.'); return; }
    if (isHidden(p)) { toast('이미 비공개·검토 중인 문제예요.'); return; }
    if (p.mine) { toast('내가 낸 문제는 신고할 수 없어요.'); return; }
    if (!state.solved[pid]) { toast('직접 도전한 뒤에만 의견을 보낼 수 있어요.'); return; }
    ui.reportPid = pid;
    ui.reportReason = preset || '';
    ui.reportNote = '';
    ui.sheet = 'report';
    renderOverlay();
  }

  /* 신고 사유 선택 시트 — 사유 없는 신고를 막아 운영자 검토 비용을 줄인다 */
  function reportSheet() {
    var p = findProblem(ui.reportPid);
    if (!p) return '';
    var picked = ui.reportReason || '';
    var sup = picked === 'context';
    return '<div class="sheet-wrap" data-act="sheet-close"><div class="sheet" data-stop="1">' +
      '<h3>' + (sup ? '보충 의견 · 현장 예외 제보' : '신고 사유 선택') + '</h3>' +
      '<div class="sub">' + (sup
        ? '같은 분야라도 현장·브랜드마다 기준이 다를 수 있어요. 어디서 어떻게 다른지 알려 주시면 검토에 반영합니다.'
        : '접수된 사유는 운영자 검토 화면에 그대로 표시됩니다.') + '</div>' +
      '<div class="reason-list">' +
      REPORT_REASONS.map(function (r) {
        return '<button class="reason' + (picked === r.code ? ' on' : '') + '" data-act="report-reason" data-code="' + r.code + '" aria-pressed="' + (picked === r.code ? 'true' : 'false') + '">' +
          '<span class="rdot"></span><span class="rtx"><span class="rt">' + esc(r.label) + '</span>' +
          '<span class="rs">' + esc(r.hint) + '</span></span></button>';
      }).join('') + '</div>' +
      '<div class="reason-sum">' + esc(p.question.slice(0, 34)) + (p.question.length > 34 ? '…' : '') +
      ' · 지금까지 신고 ' + p.reports + '/3</div>' +
      '<input type="text" class="field" id="reportNote" maxlength="60" autocomplete="off" value="' + esc(ui.reportNote || '') + '" ' +
      'placeholder="' + (sup ? '예: ○○브랜드 설비는 기준 압력이 0.5MPa예요' : '한 줄 메모 (선택) — 예: 해설의 압력 단위가 틀렸어요') + '">' +
      '<div class="acts"><button class="btn sec" data-act="sheet-close">취소</button>' +
      '<button class="btn" data-act="report-submit"' + (picked ? '' : ' disabled') + '>' +
      (picked ? '신고 접수' : '사유를 고르면 접수') + '</button></div>' +
      '</div></div>';
  }

  /* ---------- 첫 방문 안내(튜토리얼) ----------
     처음 온 사람에게 규칙을 화면 하나로 보여 주고, 본 뒤에는 다시 뜨지 않는다.
     상단 '?'·포인트 탭 '자세히'로 언제든 다시 연다. 내부 수익 구조·정산 이야기는 담지 않는다. */
  var TUT_KEY = 'fqb.tutorial.v1';
  var TUT_SLIDES = [
    {
      ic: '⏱', h: '10초 안에, 현장 지식',
      p: '현장에서 부딪혀 아는 것만 문제가 됩니다. 타이머가 끝나기 전에 답을 골라야 적립됩니다.',
      li: [
        '전문 방 정답 <b>+5P</b> · 무료 방(상식·넌센스) <b>+1P</b>',
        '10초를 넘기면 오답 처리 · 검색할 시간은 없습니다',
        '아무도 못 푼 문제는 도전 전까지 본문이 가려지고, 48시간 뒤 정답이 자동 공개됩니다'
      ]
    },
    {
      ic: '🔁', h: '틀린 문제는 다시, 매일 이어서',
      p: '틀린 문제를 그냥 지나치지 않게 복습과 출석으로 다시 돌아옵니다.',
      li: [
        '홈의 <b>틀린 문제 다시 풀기</b> · 맞히면 하루 3문제까지 <b>+1P</b>',
        '7일 연속 출석하면 <b>유료 챕터 24시간 열람권</b> 1장',
        '연속 4일마다 보호권 1장 — 하루를 빠져도 연속 출석이 이어집니다'
      ]
    },
    {
      ic: '✍️', h: '문제를 내면 한 권의 책이 됩니다',
      p: '내가 아는 것을 문제로 남기면, 검증을 거쳐 전자책에 실립니다.',
      li: [
        '하루 3문제까지 출제 · <b>유익함 2개</b>를 받으면 전자책에 수록',
        '책에 {v}문제 이상 실리면 <b>검증 출제자</b> 배지',
        '누가 내 문제를 틀리면 알림과 함께 <b>방어 +1P</b>'
      ]
    },
    {
      ic: '📖', h: '전자책 · 심화 챕터',
      p: '검증된 문제가 분야별 챕터로 엮입니다. 심화 챕터는 유료로 열립니다.',
      li: [
        '긴급 열람 <b>3회 {p}원</b> (1회 1시간)',
        '전체 소장판 <b>{f}원</b> · 3회 산 뒤엔 차액 <b>{u}원</b>',
        '7일 출석 무료 열람권으로 24시간 열람'
      ]
    }
  ];
  function tutSeen() {
    try { return localStorage.getItem(TUT_KEY) === '1'; } catch (e) { return true; }
  }
  function markTutSeen() {
    try { localStorage.setItem(TUT_KEY, '1'); } catch (e) { /* 저장 실패해도 진행 */ }
  }

  function viewTutorial() {
    var i = Math.max(0, Math.min(TUT_SLIDES.length - 1, ui.tut | 0));
    var s = TUT_SLIDES[i];
    var last = i === TUT_SLIDES.length - 1;
    var dots = TUT_SLIDES.map(function (_, k) {
      return '<i class="' + (k === i ? 'on' : '') + '"></i>';
    }).join('');
    return '<div class="tut" role="dialog" aria-modal="true" aria-label="이용 안내">' +
      '<div class="tut-card">' +
      '<div class="tut-top"><span class="tut-brand">현장지식 퀴즈북</span>' +
      '<button class="tut-skip" data-act="tut-close">건너뛰기</button></div>' +
      '<div class="tut-body">' +
      '<div class="tut-ic" aria-hidden="true">' + s.ic + '</div>' +
      '<div class="tut-step">' + (i + 1) + ' / ' + TUT_SLIDES.length + '</div>' +
      '<h2 class="tut-h">' + s.h + '</h2>' +
      '<p class="tut-p">' + s.p + '</p>' +
      '<ul class="tut-li">' + s.li.map(function (x) { return '<li>' + i18nTpl(x, { p: fmtNum(PASS_PRICE), f: fmtNum(PRICE), u: fmtNum(PRICE - PASS_PRICE), v: VBADGE_MIN }) + '</li>'; }).join('') + '</ul>' +
      '</div>' +
      '<div class="tut-foot">' +
      '<div class="tut-dots" aria-hidden="true">' + dots + '</div>' +
      '<div class="tut-acts">' +
      (i > 0 ? '<button class="btn sec" data-act="tut-prev">이전</button>' : '') +
      '<button class="btn" data-act="' + (last ? 'tut-close' : 'tut-next') + '">' + (last ? '시작하기' : '다음') + '</button>' +
      '</div></div>' +
      '<div class="tut-admin-row"><button class="tut-admin" data-act="admin-open">관리자 열기 / Admin</button></div>' +
      '</div></div>';
  }

  /* ---------- 도해 크게 보기 ---------- */
  function zoomView() {
    var z = ui.zoom;
    var isPhoto = !!z.photo;
    return '<div class="zoom-wrap" role="dialog" aria-modal="true" aria-label="' + (isPhoto ? '현장 사진 크게 보기' : '도해 크게 보기') + '">' +
      '<div class="zoom-bar"><span class="zoom-ttl">' + (isPhoto ? '📷 현장 사진' : '실전해설 도해') + '</span>' +
      '<button class="zoom-x" data-act="zoom-x" aria-label="닫기">✕</button></div>' +
      '<div class="zoom-body" data-act="zoom-close">' +
      '<div class="zoom-inner" data-stop="1">' +
      '<img class="zoom-img" src="' + esc(z.src) + '" alt="' + esc(z.cap || (isPhoto ? '현장 사진' : '실전해설 도해')) + '" data-act="zoom-toggle">' +
      '</div></div>' +
      '<div class="zoom-cap">' + (z.cap ? esc(i18nTpl(z.cap, {})) : '') +
      '<span class="zoom-hint">한 번 누르면 더 크게 볼 수 있어요</span></div>' +
      '</div>';
  }

  /* ---------- 공유 · 딥링크 ---------- */
  function shareLink(pid) {
    return location.origin + location.pathname + '?p=' + encodeURIComponent(pid);
  }
  function copyText(s) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = s;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        return true;
      } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(s).then(function () { return true; }, fallback);
    }
    return Promise.resolve(fallback());
  }
  /* 결과 화면 → 공유 링크. 가려진(미해결) 문제는 본문을 싣지 않는다 */
  function shareProblem(pid) {
    var p = findProblem(pid);
    if (!p) return;
    var url = shareLink(p.id);
    var blind = mustBlind(p);
    var title = i18nTpl('현장지식 퀴즈북');
    var text = title + ' · ' + roomOf(p.roomId).name + '\n' +
      (blind ? i18nTpl('아직 아무도 못 푼 문제. 10초 안에 도전해 보세요.')
             : '"' + p.question + '"\n' + i18nTpl('10초 안에 정답을 골라보세요.'));
    if (navigator.share) {
      navigator.share({ title: title, text: text, url: url }).then(function () {
        toast('공유했어요.');
      }, function () { /* 사용자가 취소 */ });
      return;
    }
    copyText(text + '\n' + url).then(function (ok) {
      toast(ok ? '공유 링크를 복사했어요.' : '공유 링크: ' + url);
    });
  }
  /* ---------- 공유·초대 파라미터 (제로 마찰 진입) ----------
     ?p=·?q=는 문제, ?tier=는 티어 화면, ?src=는 유입원. 이 중 하나라도 있으면
     첫 방문이어도 4장짜리 이용 안내를 건너뛰고 해당 화면부터 보여 준다. */
  function shareParams() {
    var out = { pid: '', tier: false, src: '', duel: '', any: false };
    try {
      var sp = new URLSearchParams(location.search);
      out.pid = sp.get('p') || sp.get('q') || '';
      out.src = sp.get('src') || '';
      out.duel = sp.get('duel') || '';
      out.tier = sp.has('tier') && !/^(0|false|no)$/i.test(sp.get('tier') || '');
    } catch (e) { /* 구형 브라우저 — 공유 진입 없이 평소대로 */ }
    out.pid = String(out.pid).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    out.src = String(out.src).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
    out.duel = String(out.duel).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 900);
    out.any = !!out.pid || !!out.src || out.tier || !!out.duel;
    return out;
  }
  /* ?p=<문제ID>·?q=<문제ID> 로 들어오면 그 문제를 바로, ?tier 로는 티어 화면,
     ?duel= 로는 1:1 맞짱 도전장을 연다. */
  function handleDeepLink() {
    var sp = shareParams();
    /* 공유·초대 링크로 온 첫 방문자는 안내 대신 내용부터 (안내는 다음 방문에) */
    if (sp.any) ui.tut = null;
    if (sp.duel) {
      var g = duelParse(sp.duel);
      var okAll = !!g && g.q.every(function (id) {
        var p = findProblem(id);
        return !!p && !isHidden(p) && (p.solves || 0) > 0;
      });
      if (!okAll) {
        toast('도전장의 문제를 지금 앱에서 찾지 못했어요. 카톡에서 받은 링크를 그대로 눌러 주세요.');
        render();
        return false;
      }
      ui.tab = 'rooms';
      ui.roomId = null;
      ui.duelIntro = g;
      render();
      return true;
    }
    if (sp.tier) {
      ui.tab = 'tier';
      ui.roomId = null;
      $('#screen').scrollTop = 0;
      render();
      if (!tierState().placed) toast('10초씩 ' + PLACE_N + '문제면 내 현장 실력 티어를 알 수 있어요.');
      return true;
    }
    if (!sp.pid) return false;
    var p = findProblem(sp.pid);
    if (!p) { toast('공유된 문제를 찾을 수 없어요. 데모 데이터가 초기화됐을 수 있어요.'); render(); return false; }
    ui.tab = 'rooms';
    ui.roomId = p.roomId;
    if (isHidden(p)) { toast('이 문제는 지금 공개되지 않아요.'); render(); return true; }
    openQuiz(p.id);
    return true;
  }

  /* ================= 🔖 내 수첩 · ⚡ 출퇴근 카드 · 📊 실력 티어 (17일 차) ================= */

  /* ---------- ⚡ 출퇴근 카드 ----------
     이미 누군가 정답을 맞힌 공개 문제만, 타이머 없이 한 장씩 넘긴다.
     카드를 누르면 정답·해설·도해가 펼쳐지고 다음 카드로 바로 넘어간다.
     미해결 문제(solves 0)는 이 풀에 절대 들어오지 않는다. */
  function flashPool(cat) {
    return state.problems.filter(function (p) {
      if (isHidden(p) || isModHidden(p) || p.mine || (p.solves || 0) <= 0) return false;
      if (!cat || cat === 'all') return true;
      return roomOf(p.roomId).category === cat;
    });
  }
  function openFlash(cat) {
    var pool = flashPool(cat);
    if (!pool.length) { toast('아직 누군가 맞힌 문제가 없어요. 공개 문제가 생기면 카드로 나옵니다.'); return; }
    clearInterval(quizTimer);
    clearInterval(tierTimer);
    ui.quiz = null;
    ui.tierQuiz = null;
    ui.flash = { ids: shuffleIds(pool.map(function (p) { return p.id; })), i: 0, room: cat || 'all', open: false };
    renderOverlay();
  }
  function closeFlash() { ui.flash = null; renderOverlay(); }
  function flashFlip() {
    if (!ui.flash) return;
    ui.flash.open = !ui.flash.open;
    renderOverlay();
  }
  function flashStep(d) {
    var f = ui.flash;
    if (!f) return;
    var n = f.ids.length;
    if (!n) { closeFlash(); return; }
    f.i = ((f.i + d) % n + n) % n;
    f.open = false;
    renderOverlay();
  }
  function viewFlash() {
    var f = ui.flash;
    var ids = f.ids.filter(function (id) {
      var x = findProblem(id);
      return !!x && !isHidden(x) && (x.solves || 0) > 0;
    });
    if (!ids.length) return '';
    if (f.i >= ids.length) f.i = 0;
    var p = findProblem(ids[f.i]);
    if (!p) return '';
    var r = roomOf(p.roomId);
    var html = '<div class="quiz flash' + (state.textBig === true ? ' bigtext' : '') + '" role="dialog" aria-modal="true" aria-label="출퇴근 카드">' +
      '<div class="quiz-top"><span class="roomtag">' + esc(i18nTpl('⚡ 출퇴근 카드 · {n}장', { n: ids.length })) + '</span>' +
      '<span class="spacer"></span><span class="fx-n">' + (f.i + 1) + ' / ' + ids.length + '</span>' +
      textSizeBtn() +
      '<button class="icon-btn" data-act="flash-close" aria-label="닫기">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<div class="catbar flash-cats" role="tablist" aria-label="분야 선택">' +
      CATS.map(function (c) {
        var on = (f.room || 'all') === c.id;
        return '<button class="catchip' + (on ? ' on' : '') + '" role="tab" aria-selected="' + (on ? 'true' : 'false') +
          '" data-act="flash-cat" data-cat="' + esc(c.id) + '">' + esc(c.label) + '</button>';
      }).join('') + '</div>' +
      '<div class="flash-scroll">' +
      '<button class="flash-card' + (f.open ? ' open' : '') + '" data-act="flash-flip">' +
      '<span class="fc-room">' + esc(r.emoji) + ' ' + esc(r.name) + '</span>' +
      '<span class="fc-q">' + esc(p.question) + '</span>' +
      (photoOk(p.photo) ? '<span class="fc-photo"><img src="' + esc(p.photo) + '" alt="현장 사진" loading="lazy" decoding="async"></span>' : '') +
      '<span class="fc-hint">' + (f.open ? '질문만 다시 보기' : '탭하면 정답·해설') + '</span></button>';
    if (f.open) {
      html += '<div class="flash-ans">' + firstSolverBadge(p) +
        '<div class="fa-lab">정답</div>' +
        '<div class="fa-a">' + (p.answer + 1) + '. ' + esc(p.options[p.answer]) + '</div>' +
        '<p>' + esc(p.explain) + '</p>' + photoHtml(p, 'in-explain') + figHtml(p) +
        '<div class="field-note quiet">현장·브랜드마다 기준이 다를 수 있어요.</div>' +
        '<div class="q-actions">' + starBtn(p) + '</div></div>';
    }
    html += '</div><div class="quiz-foot">' +
      '<button class="btn sec" data-act="flash-prev">← 이전</button>' +
      (f.open
        ? '<button class="btn" data-act="flash-next">다음 카드 →</button>'
        : '<button class="btn" data-act="flash-open">정답·해설 보기</button>') +
      '</div></div>';
    return html;
  }

  /* ---------- 🔖 내 수첩 화면 ---------- */
  /* 🔎 수첩 검색 (38일 차 — Vaia(구 StudySmarter) App Store 리뷰 2024-10-17: "세트가 쌓이면
     검색창이 없어 컴퓨터에서 Ctrl+F까지 해야 했다"). 찜한 문제·오답 노트를 질문·보기·해설·분야 이름으로 거른다.
     · 검색어는 이 화면을 보는 동안만 메모리(ui.nbQuery)에 둔다 — 새 저장 키 0.
     · 가려진 미해결 문제(도전 전)는 본문·보기·해설을 검색 대상에 넣지 않고 분야 이름만 본다.
       검색 결과의 유무로 가린 문제의 내용을 미리 알아내지 못하게 한다.
     · 입력할 때마다 목록 영역(#nbListArea)만 다시 그려 입력 포커스가 끊기지 않는다. */
  /* ---------- 📝 내 메모 (39일 차) ----------
     Busuu 리뷰: 무료 사용자가 남기는 '보정(corrections)'이 짧고 틀려서 배울 게 없다는 불만이 반복되고,
     NeuroNation 리뷰: '개인화된 훈련(내 기록에 맞춰진 계획)'이 호평의 축이었다.
     남이 쓴 한 줄이 아니라 **내가 해설을 읽고 남기는 한 줄**을 그 문제에 붙여, 다시 볼 때 내 말로
     기억나게 한다. state.notes(문제 id → 80자)에만 저장하고 포인트·열람권·랭킹·서버와는 무관하다. */
  function memoOf(pid) { return has(state.notes, pid) ? String(state.notes[pid] || '') : ''; }
  function memoClean(raw) { return clean(raw).replace(/\s+/g, ' ').slice(0, MEMO_MAX); }
  function paintMemoBox(pid) {
    var box = document.getElementById('memoBox');
    var clr = document.querySelector('[data-act="memo-clear"]');
    var inp = document.getElementById('memoInput');
    var m = memoOf(pid);
    if (box) box.classList.toggle('has', !!m);
    if (clr) clr.hidden = !m;
    if (inp) { inp.value = m; }
  }
  /* 40일 차 — 메모 저장·삭제 뒤 5초 동안 [되돌리기]. 되돌리기 때도 같은 정리(clean·80자)를 다시 거친다. */
  function undoMemo(pid, prev) {
    var p = findProblem(pid);
    if (!p || isHidden(p)) return;
    var v = memoClean(prev);
    if (!v) return;
    if (!state.notes || typeof state.notes !== 'object') state.notes = dict();
    state.notes[pid] = v;
    save();
    paintMemoBox(pid);
    toast(i18nTpl('메모를 되돌렸어요'));
  }
  function saveMemo(pid, raw) {
    var p = findProblem(pid);
    if (!p || isHidden(p)) return;
    var v = memoClean(raw);
    if (!v) { toast(i18nTpl('메모를 입력해 주세요')); return; }
    if (!state.notes || typeof state.notes !== 'object') state.notes = dict();
    var prev = memoOf(pid);
    state.notes[pid] = v;
    save();
    paintMemoBox(pid);
    if (prev && prev !== v) toastUndo(i18nTpl('메모를 저장했어요'), function () { undoMemo(pid, prev); });
    else toast(i18nTpl('메모를 저장했어요'));
  }
  function clearMemo(pid) {
    var prev = memoOf(pid);
    if (state.notes && has(state.notes, pid)) { delete state.notes[pid]; save(); }
    paintMemoBox(pid);
    if (prev) toastUndo(i18nTpl('메모를 지웠어요'), function () { undoMemo(pid, prev); });
    else toast(i18nTpl('메모를 지웠어요'));
  }
  function memoBoxHtml(p) {
    var m = memoOf(p.id);
    return '<div class="memo' + (m ? ' has' : '') + '" id="memoBox">' +
      '<div class="memo-h"><b>📝 ' + esc(i18nTpl('내 메모')) + '</b><span>' + esc(i18nTpl('한 줄 정리 · 최대 80자')) + '</span></div>' +
      '<input id="memoInput" class="memo-in" type="text" maxlength="' + MEMO_MAX + '" autocomplete="off" enterkeyhint="done" ' +
      'placeholder="' + esc(i18nTpl('한 줄 정리 · 예: 우리 라인은 3초')) + '" value="' + esc(m) + '" aria-label="' + esc(i18nTpl('내 메모')) + '">' +
      '<div class="memo-acts">' +
      '<button class="memo-btn" data-act="memo-save" data-pid="' + esc(p.id) + '">' + esc(i18nTpl('메모 저장')) + '</button>' +
      '<button class="memo-btn ghost" data-act="memo-clear" data-pid="' + esc(p.id) + '"' + (m ? '' : ' hidden') + '>' + esc(i18nTpl('메모 지우기')) + '</button>' +
      '</div>' +
      '<div class="memo-tip">' + esc(i18nTpl('이 기기에만 저장돼요 · 수첩 검색에도 걸려요')) + '</div>' +
      '</div>';
  }

  function nbQueryKey() { return normKey(String(ui.nbQuery || '').slice(0, 60)); }
  function nbMatches(p) {
    var q = nbQueryKey();
    if (!q) return true;
    var r = roomOf(p.roomId);
    var hay = [r.name, r.emoji];
    /* 가림(미해결) 문제는 분야 이름만 — 내 메모도 같은 규칙으로 검색에 넣지 않는다 */
    if (!mustBlind(p)) hay = hay.concat([p.question, p.options.join(' '), p.explain, memoOf(p.id)]);
    return normKey(hay.join(' ')).indexOf(q) >= 0;
  }
  function nbTabState() {
    var save = notebookList();
    var wrong = weakList();
    var tab = (ui.nbTab === 'wrong' && wrong.length) ? 'wrong' : 'save';
    var all = tab === 'wrong' ? wrong : save;
    /* 42일 차 — 복습 예정 칩을 누르면 그 날짜에 돌아오는 복습만 보여 준다(Seneca Cram Mode·JetPunk 카테고리 탭).
       날짜 필터는 화면 상태(ui.nbDay)일 뿐 저장값·포인트·열람권과 무관하다. */
    var day = (tab === 'wrong' && ui.nbDay != null) ? ui.nbDay : null;
    var pool = day == null ? all : all.filter(function (p) { return srsDaysLeft(p.id) === day; });
    return { tab: tab, save: save, wrong: wrong, all: all, day: day, pool: pool, shown: pool.filter(nbMatches) };
  }
  function nbCountText() {
    var st = nbTabState();
    return i18nTpl('{a}개 찾음 · 전체 {b}개', { a: st.shown.length, b: st.pool.length });
  }
  function nbSearchBoxHtml() {
    return '<div class="nb-tools">' +
      '<div class="searchbox nb-search">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>' +
      '<input id="nbSearch" type="search" inputmode="search" autocomplete="off" enterkeyhint="search" maxlength="60" placeholder="' + esc(i18nTpl('수첩 검색 · 예: 용접, 지게차, 안전')) + '" value="' + esc(ui.nbQuery || '') + '" aria-label="' + esc(i18nTpl('수첩 검색')) + '">' +
      '<button class="sx" data-act="nb-search-clear" aria-label="' + esc(i18nTpl('검색어 지우기')) + '"' + (ui.nbQuery ? '' : ' hidden') + '>✕</button></div>' +
      '<div class="nb-found" id="nbCount"' + (ui.nbQuery ? '' : ' hidden') + '>' + esc(nbCountText()) + '</div>' +
      '</div>';
  }
  /* 찜한 문제 목록 — 미해결은 가린 채로, 이미 푼 문제만 '다시 풀기' 버튼 */
  function nbSaveRowsHtml(list) {
    var html = '<div class="nb-list">';
    list.forEach(function (p) {
      var r = roomOf(p.roomId);
      var blind = mustBlind(p);
      var mineSolved = !!state.solved[p.id];
      var label = p.mine ? '내가 낸 문제' : (mineSolved ? '내가 푼 문제' : (blind ? '미해결' : '풀 수 있어요'));
      html += '<div class="nb-row">' +
        '<button class="nb-main" data-act="quiz" data-pid="' + esc(p.id) + '">' +
        '<span class="nb-top"><span class="tag">' + esc(r.emoji) + ' ' + esc(r.name) + '</span>' +
        '<span class="tag' + (blind ? ' warn' : (mineSolved || p.mine ? '' : ' brand')) + '">' + label + '</span></span>' +
        (blind
          ? '<span class="nb-q blind">' + blindPreview(false) + '</span>'
          : '<span class="nb-q">' + esc(p.question) + '</span>') +
        ((!blind && memoOf(p.id)) ? '<span class="nb-memo">📝 ' + esc(memoOf(p.id)) + '</span>' : '') +
        '<span class="nb-meta">유익함 ' + p.useful + ' · 푼 사람 ' + p.solves +
        (p.firstSolver ? ' · 🏆 ' + esc(i18nTpl(p.firstSolver)) : '') + '</span></button>' +
        /* 🔁 다시 풀기 — Vocabulary.com 리뷰('마스터한 단어도 다시 학습하고 싶다')·'찜한 목록 연습'에서 착안.
           이미 푼 문제만(가림 대상 제외, 내가 낸 문제 제외) 연다 — 미해결 문제의 10초 게이트를 우회하지 않는다. */
        ((mineSolved && !blind && !p.mine)
          ? '<button class="sk-btn" data-act="nb-retry" data-pid="' + esc(p.id) + '">' + esc(i18nTpl('다시 풀기')) + '</button>'
          : '') +
        starBtn(p, 'mini') + '</div>';
    });
    html += '</div>';
    return html;
  }
  /* 오답 노트 목록 — 지금 복습할 문제는 '다시 풀기', 예약 대기 문제는 남은 시간을 보여 준다.
     본문은 수첩과 같은 규칙으로 가린다(아직 아무도 못 푼 문제는 미리보기만). */
  function nbWeakRowsHtml(list) {
    var html = '<div class="nb-list">';
    list.forEach(function (p) {
      var r = roomOf(p.roomId);
      var blind = mustBlind(p);
      var days = srsDaysLeft(p.id);
      var due = days === 0;
      var miss = missOf(p.id);
      var q = blind ? '<span class="nb-q blind">' + blindPreview(false) + '</span>'
        : '<span class="nb-q">' + esc(p.question) + '</span>';
      if (!blind && memoOf(p.id)) q += '<span class="nb-memo">📝 ' + esc(memoOf(p.id)) + '</span>';
      var meta = miss >= 2 ? '<span class="nb-meta"><b class="nb-miss">' + miss + '번 틀림</b></span>' : '';
      var tags = '<span class="nb-top"><span class="tag">' + esc(r.emoji) + ' ' + esc(r.name) + '</span>' +
        (due ? '<span class="tag brand">' + esc(i18nTpl('복습')) + '</span>'
             : '<span class="tag warn">' + esc(srsDayLabel(days)) + '</span>') + '</span>';
      html += '<div class="nb-row">' +
        (due
          ? '<button class="nb-main" data-act="review" data-pid="' + esc(p.id) + '">' + tags + q + meta + '</button>'
          : '<div class="nb-main pad">' + tags + q + meta + '</div>') +
        '<button class="sk-btn" data-act="review" data-pid="' + esc(p.id) + '">다시 풀기</button>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }
  function nbListHtml() {
    var st = nbTabState();
    if (!st.all.length) {
      return st.tab === 'wrong'
        ? '<div class="empty nb-empty">아직 오답이 없어요.<br>' +
          '<div style="margin-top:12px"><button class="sim-btn" data-act="tab" data-tab="rooms">문제 풀러 가기</button></div></div>'
        : '<div class="empty nb-empty">아직 담은 문제가 없어요.<br>' +
          '<span class="small muted">문제를 풀고 해설 화면의 ⭐ 내 수첩을 눌러 보세요.</span>' +
          '<div style="margin-top:12px"><button class="sim-btn" data-act="tab" data-tab="rooms">문제 풀러 가기</button></div></div>';
    }
    if (!st.shown.length) {
      if (st.day != null && !ui.nbQuery) {
        return '<div class="empty nb-empty">' + esc(i18nTpl('이 날짜에 복습할 문제가 없어요')) +
          '<div style="margin-top:12px"><button class="sim-btn" data-act="nb-day-clear">' + esc(i18nTpl('전체 보기')) + '</button></div></div>';
      }
      return '<div class="empty nb-empty">' + esc(i18nTpl('수첩에서 찾는 문제가 없어요')) +
        '<br><span class="small muted">' + esc(i18nTpl('다른 말로 찾아보세요.')) + '</span>' +
        '<div style="margin-top:12px"><button class="sim-btn" data-act="nb-search-clear">' + esc(i18nTpl('검색어 지우기')) + '</button></div></div>';
    }
    if (st.tab === 'wrong') return nbWeakRowsHtml(st.shown);
    var out = nbSaveRowsHtml(st.shown);
    /* 47일 차 — 검색으로 찾은 문제를 한 번에 다시 풀기(Anki 필터 덱). 2문제 이상일 때만 단추를 보여 준다 */
    var fids = ui.nbQuery ? foundRetryIds(st) : [];
    if (fids.length >= 2) {
      out += '<div class="nb-found-act"><button type="button" class="btn block" data-act="nb-retry-found">' +
        esc(i18nTpl('찾은 {n}문제 다시 풀기', { n: fids.length })) + '</button></div>';
    }
    return out;
  }
  /* 검색은 입력할 때마다 목록 영역만 갈아 끼운다 — 입력창 포커스가 끊기지 않게 */
  function patchNotebookList() {
    var area = document.getElementById('nbListArea');
    if (area) area.innerHTML = nbListHtml();
    var cnt = document.getElementById('nbCount');
    if (cnt) { cnt.hidden = !ui.nbQuery; cnt.textContent = nbCountText(); }
    var sx = document.querySelector('.nb-search .sx');
    if (sx) sx.hidden = !ui.nbQuery;
  }
  /* 📅 복습 예정 — 오답 노트 상단의 날짜별 복습 개수(오늘 · 내일 · N일 뒤).
     오답이 하나도 없으면 아무것도 그리지 않는다. 검색어와 무관하게 전체 복습 기준이다. */
  function nbForecastHtml() {
    var f = srsForecast();
    if (!f.order.length) return '';
    var chips = f.order.map(function (d) {
      var sel = ui.nbDay === d;
      return '<button type="button" class="nf-c' + (d === 0 ? ' on' : '') + (sel ? ' sel' : '') + '" data-act="nb-day" data-days="' + d + '" aria-pressed="' + (sel ? 'true' : 'false') + '">' +
        '<span class="nf-l">' + esc(srsDayLabel(d)) + '</span><b>' + f.n['d' + d] + '</b></button>';
    }).join('');
    return '<div class="nb-fc" id="nbForecast" role="group" aria-label="' + esc(i18nTpl('복습 예정')) + '">' +
      '<span class="nf-h">📅 ' + esc(i18nTpl('복습 예정')) + '</span>' +
      '<div class="nf-chips">' + chips + '</div></div>';
  }
  /* 날짜 칩으로 거른 상태 — 무엇을 거르고 있는지와 전체 보기 단추를 보여 준다 */
  function nbFilterHtml() {
    if (ui.nbDay == null) return '';
    return '<div class="nb-filt" id="nbFilter">' +
      '<span>' + esc(i18nTpl('{day} 복습만 보는 중', { day: srsDayLabel(ui.nbDay) })) + '</span>' +
      '<button type="button" data-act="nb-day-clear">' + esc(i18nTpl('전체 보기')) + '</button></div>';
  }
  function viewNotebook() {
    var st = nbTabState();
    var list = st.save, weak = st.wrong, tab = st.tab;
    var html = '<section class="nb-hero">' +
      '<div class="nb-k">🔖 나만의 현장 수첩</div>' +
      '<h1>' + (tab === 'wrong' ? '오답 노트' : esc(i18nTpl('내가 찜한 문제 {n}개', { n: list.length }))) + '</h1>' +
      '<p>' + (tab === 'wrong'
        ? '틀린 문제가 많이 틀린 순으로 모입니다.'
        : '문제를 풀고 해설 화면의 ⭐를 누르면 여기에 모입니다. 누르면 바로 다시 풀거나 해설을 볼 수 있어요.') + '</p>' +
      '<div class="nb-note">' + (tab === 'wrong'
        ? '예약된 복습은 잊을 때쯤 자동으로 나옵니다. 오늘 틀린 문제는 내일, 맞힌 문제는 사흘 뒤예요.'
        : '아직 아무도 못 푼 문제는 수첩에서도 본문을 가려 둡니다. 누르면 10초 도전이 시작됩니다.') + '</div>' +
      '</section>';
    /* 찜 / 오답 — 한 화면에서 두 노트를 오간다(오답이 있을 때만 단추를 보여 준다) */
    if (list.length || weak.length) {
      html += '<div class="nb-seg" role="tablist" aria-label="수첩 종류">' +
        '<button role="tab" aria-selected="' + (tab === 'save' ? 'true' : 'false') + '" class="nb-segbtn' + (tab === 'save' ? ' on' : '') + '" data-act="nb-tab" data-nbtab="save">찜한 문제 <b>' + list.length + '</b></button>' +
        (weak.length
          ? '<button role="tab" aria-selected="' + (tab === 'wrong' ? 'true' : 'false') + '" class="nb-segbtn' + (tab === 'wrong' ? ' on' : '') + '" data-act="nb-tab" data-nbtab="wrong">오답 <b>' + weak.length + '</b></button>'
          : '') +
        '</div>';
    }
    if (tab === 'wrong') html += nbForecastHtml();
    if (tab === 'wrong') html += nbFilterHtml();
    if (st.all.length) html += nbSearchBoxHtml();
    html += '<div id="nbListArea">' + nbListHtml() + '</div>';
    return html;
  }

  /* ---------- 📊 실력 티어 ---------- */
  /* ---------- 📈 이번 주 리포트 ----------
     Elevate(주간 리포트·분야별 숙련도)와 NYT Games(개인 결산 통계)에서 가져온 형태.
     최근 7일 동안 '하루에 한 번' 손떤 문제만 세어 정답률·약점 분야를 낸다.
     같은 문제를 반복해 수치를 부풀리지 못하고, 포인트·적립과도 완전히 분리돼 있다. */
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  /* 주간 리포트 막대의 요일 이름(다른 언어) — 한 글자 사전 키와 겹치지 않게 전용 키 */
  var WEEKDAY_KEYS = { '일': '일요일', '월': '월요일', '화': '화요일', '수': '수요일', '목': '목요일', '금': '금요일', '토': '토요일' };
  function dayKeyBack(back) {
    var d = new Date();
    d.setHours(12, 0, 0, 0);   /* 자정 경계에서 날짜가 튀지 않게 정오를 기준으로 */
    d.setDate(d.getDate() - back);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function weekLogPush(p, correct) {
    if (!p || p.mine) return;
    var d = todayKey();
    if (!Array.isArray(state.weekLog)) state.weekLog = [];
    var log = state.weekLog;
    for (var i = log.length - 1; i >= 0; i--) {
      if (log[i] && log[i].d === d && log[i].p === p.id) return;   /* 하루에 같은 문제는 한 번 */
    }
    log.push({ d: d, r: p.roomId, p: p.id, c: correct ? 1 : 0 });
    if (log.length > WEEK_LOG_MAX) log.splice(0, log.length - WEEK_LOG_MAX);
  }
  function weekReport() {
    var days = [], daySet = dict(), prevSet = dict();
    for (var i = 6; i >= 0; i--) {
      var dt = new Date();
      dt.setHours(12, 0, 0, 0);
      dt.setDate(dt.getDate() - i);
      var row = { key: dayKeyBack(i), w: WEEKDAYS[dt.getDay()], n: 0, c: 0, today: i === 0 };
      days.push(row);
      daySet[row.key] = row;
    }
    for (var j = 7; j <= 13; j++) prevSet[dayKeyBack(j)] = 1;
    var cur = { n: 0, c: 0 }, prev = { n: 0, c: 0 }, rooms = dict();
    (Array.isArray(state.weekLog) ? state.weekLog : []).forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      if (has(daySet, e.d)) {
        var day = daySet[e.d];
        day.n += 1; day.c += e.c ? 1 : 0;
        cur.n += 1; cur.c += e.c ? 1 : 0;
        var rm = rooms[e.r] || (rooms[e.r] = { r: e.r, n: 0, c: 0 });
        rm.n += 1; rm.c += e.c ? 1 : 0;
      } else if (has(prevSet, e.d)) {
        prev.n += 1; prev.c += e.c ? 1 : 0;
      }
    });
    var acc = cur.n ? Math.round(cur.c / cur.n * 100) : 0;
    /* 지난 주와 버를 만한 표본이 있을 때만 비교한다(2문제 차이로 '상승'이라 말하지 않게) */
    var prevAcc = prev.n >= 3 ? Math.round(prev.c / prev.n * 100) : null;
    var list = Object.keys(rooms).map(function (k) {
      var x = rooms[k];
      x.acc = Math.round(x.c / x.n * 100);
      x.room = roomOf(x.r);
      return x;
    }).sort(function (a, b) { return a.acc - b.acc || b.n - a.n; });
    var weak = list.filter(function (x) { return x.n >= 3; });
    if (weak.length < 2) weak = list.filter(function (x) { return x.n >= 2; });
    return {
      days: days, n: cur.n, c: cur.c, acc: acc,
      prevN: prev.n, prevAcc: prevAcc, delta: prevAcc == null ? null : acc - prevAcc,
      rooms: list, weak: weak.slice(0, 2),
      activeDays: days.filter(function (d) { return d.n > 0; }).length
    };
  }
  function weekTip(w) {
    if (!w.n) return i18nTpl('이번 주 기록이 아직 없어요. 3문제만 풀면 첫 리포트가 열립니다.');
    if (w.weak.length && w.weak[0].acc < 60) {
      var x = w.weak[0];
      return i18nTpl('{r}이 이번 주 약점이에요 — {n}문제 중 {c}문제 정답({a}%). 같은 분야 3문제만 더 풀어 보세요.', { r: x.room.name, n: x.n, c: x.c, a: x.acc });
    }
    if (w.acc >= 80) {
      return i18nTpl('이번 주 정답률 {a}% — 현장 감각이 살아 있어요.', { a: w.acc }) +
        (w.weak.length ? i18nTpl('가장 약한 {r}만 보완하면 더 올라갑니다.', { r: w.weak[0].room.name }) : '');
    }
    if (w.activeDays >= 4) return i18nTpl('이번 주 {n}일 풀었어요. 꾸준함이 정답률보다 오래 갑니다.', { n: w.activeDays });
    return i18nTpl('이번 주 {n}문제 · 정답률 {a}%. 하루 3문제면 다음 주에 비교가 됩니다.', { n: w.n, a: w.acc });
  }
  function weekShareText() {
    var w = weekReport();
    if (!w.n) return '';
    return i18nTpl('🧠 이번 주 현장 퀴즈 {n}문제 · 정답률 {a}%', { n: w.n, a: w.acc }) +
      (w.weak.length ? '\n' + i18nTpl('약점 분야: {r}', { r: w.weak[0].room.name }) : '') +
      '\n' + i18nTpl('10초로 내 현장 실력 확인하기') + '\n' + appUrl() + '?src=week\n' + i18nTpl('#현장지식퀴즈북');
  }
  function weekSectionHtml() {
    var w = weekReport();
    var max = 1;
    w.days.forEach(function (d) { if (d.n > max) max = d.n; });
    var wkSel = ui.wkDay || '';
    var bars = w.days.map(function (d) {
      var h = d.n ? 10 + Math.round(d.n / max * 40) : 4;
      /* 요일 글자 — ko는 짧은 한 글자, 다른 언어는 한 글자 키('일'=day, '수'=number)가 사전에서 엉뚱하게 번역되므로 요일 전용 키로 이름을 쓴다 */
      var wLab = isKO() ? d.w : i18nTpl(WEEKDAY_KEYS[d.w] || d.w);
      var inner = '<i style="height:' + h + 'px"></i><em>' + esc(wLab) + '</em>';
      var cls = 'wk-d' + (d.today ? ' today' : '') + (d.n ? ' has' : '') + (wkSel === d.key && d.n ? ' sel' : '');
      if (!d.n) return '<span class="' + cls + '">' + inner + '</span>';
      /* 기록이 있는 날은 버튼 — 누르면 그날 푼 문제가 아래에 펼쳐진다(GeoGuessr 데일리 결과 다시 보기·RemNote 학습 통계) */
      return '<button type="button" class="' + cls + '" data-act="wk-day" data-key="' + esc(d.key) + '"' +
        ' aria-pressed="' + (wkSel === d.key ? 'true' : 'false') + '"' +
        ' aria-label="' + esc(i18nTpl('{d} · {n}문제', { d: d.key.slice(5).replace('-', '.'), n: d.n })) + '">' + inner + '</button>';
    }).join('');
    var dayHtml = '';
    if (wkSel) {
      var selDay = null;
      w.days.forEach(function (d) { if (d.key === wkSel) selDay = d; });
      if (selDay && selDay.n) {
        /* 목록에 실제로 보이는 문제만 센다 — 숨김(seized)·운영자 숨김 문제는 목록에서 빠지므로 머리 숫자도 맞춘다 */
        var dayList = [], dayOk = 0;
        (Array.isArray(state.weekLog) ? state.weekLog : []).forEach(function (e) {
          if (!e || e.d !== wkSel) return;
          var dp = findProblem(e.p);
          if (!dp || isHidden(dp) || isModHidden(dp)) return;
          var drm = roomOf(dp.roomId);
          var dq = dp.question.length > 30 ? dp.question.slice(0, 30) + '…' : dp.question;
          if (e.c) dayOk++;
          dayList.push('<button type="button" class="dl-row tap ' + (e.c ? 'ok' : 'no') + '" data-act="wk-open" data-pid="' + esc(dp.id) + '">' +
            '<span class="dl-q">' + esc(dq) + '</span>' +
            '<span class="dl-r">' + esc(drm.emoji) + ' ' + esc(drm.name) + '<em>' + esc(i18nTpl(e.c ? '정답' : '오답')) + '</em></span>' +
            '<svg class="dl-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>');
        });
        if (dayList.length) {
          dayHtml = '<div class="wk-day-list">' +
            '<div class="wk-day-head"><b>' + esc(i18nTpl('{d} · {n}문제', { d: selDay.key.slice(5).replace('-', '.'), n: dayList.length })) + '</b>' +
            '<span>' + esc(i18nTpl('정답 {a} · 오답 {b}', { a: dayOk, b: dayList.length - dayOk })) + '</span>' +
            '<button type="button" data-act="wk-day" data-key="">' + esc(i18nTpl('닫기')) + '</button></div>' +
            dayList.join('') +
            '<div class="dl-tap">' + esc(i18nTpl('문제를 누르면 해설을 다시 봅니다')) + '</div></div>';
        }
      }
    }
    var delta = '';
    if (w.delta != null) {
      var up = w.delta >= 0;
      delta = '<span class="wk-delta ' + (up ? 'up' : 'down') + '">' +
        (up ? '▲' : '▼') + ' ' + Math.abs(w.delta) + '%p <em>지난 주</em></span>';
    }
    var weakHtml = '';
    if (w.weak.length) {
      weakHtml = '<div class="wk-weak">' + w.weak.map(function (x) {
        return '<div class="wk-w">' +
          '<span class="wk-wn">' + esc(x.room.emoji) + ' ' + esc(x.room.name) + '</span>' +
          '<span class="wk-wv">' + x.acc + '%<em>' + x.c + '/' + x.n + '</em></span>' +
          '<button class="wk-btn" data-act="study-room" data-room="' + esc(x.room.id) + '">' + esc(i18nTpl('{n}문제 풀기', { n: 3 })) + '</button>' +
          '</div>';
      }).join('') + '</div>';
    }
    var acts = w.n
      ? '<div class="wk-acts"><button class="btn sec" data-act="week-share">리포트 복사</button>' +
        '<button class="btn" data-act="open-study">랜덤 공부</button></div>'
      : '<div class="wk-acts"><button class="btn block" data-act="open-daily">오늘의 5문제 시작</button></div>';
    return '<section class="sec"><div class="sec-head"><h2>📈 이번 주 리포트</h2>' +
      '<span class="more">' + esc(i18nTpl('최근 7일 · {n}일 참여', { n: w.activeDays })) + '</span></div>' +
      '<div class="card week-card">' +
      '<div class="wk-top"><div class="wk-big"><b>' + w.n + '문제</b>' +
      '<span>' + (w.n ? '정답률 ' + w.acc + '%' : '기록 없음') + '</span></div>' + delta + '</div>' +
      '<div class="wk-bars">' + bars + '</div>' +
      dayHtml +
      weakHtml +
      '<p class="wk-tip">' + esc(weekTip(w)) + '</p>' +
      acts +
      '</div></section>';
  }

  function viewTier() {
    var t = tierState();
    var cur = tierOf(t.i);
    var next = t.i < TIERS.length - 1 ? TIERS[t.i + 1] : null;
    var html = '<section class="tier-hero">' +
      '<div class="th-k">📊 내 현장 실력 티어</div>' +
      '<div class="th-badge" aria-hidden="true">' + esc(cur.emoji) + '</div>' +
      '<h1>' + esc(cur.name) + '</h1><p>' + esc(cur.desc) + '</p>';
    if (!t.placed) {
      html += '<div class="th-none">' + esc(i18nTpl('아직 배치고사를 보지 않았어요.')) + '<br>' + esc(i18nTpl('10초씩 {n}문제로 시작 티어를 정합니다.', { n: PLACE_N })) + '</div>' +
        '<button class="btn block" data-act="tier-place">' + esc(i18nTpl('배치고사 시작 · {n}문제', { n: PLACE_N })) + '</button>';
    } else if (tierMaxed()) {
      html += '<div class="th-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><i style="width:100%"></i></div>' +
        '<div class="th-max">🏆 최고 티어입니다. 현장이 묻는 자리에 오르셨습니다.</div>';
    } else {
      var g = tierGauge();
      html += '<div class="th-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + g + '"><i style="width:' + g + '%"></i></div>' +
        '<div class="th-xp"><b>' + g + '%</b><span>' +
        (canPromo() ? esc(i18nTpl('게이지 가득 · 승급전 도전 가능')) : (next ? esc(i18nTpl('{t} 승급까지 {n} XP', { t: i18nTpl(next.name), n: TIER_XP_MAX - g })) : '')) +
        '</span></div>' +
        (canPromo()
          ? '<button class="btn block promo" data-act="tier-bo3">' + esc(i18nTpl('🔥 승급전 도전! · 3판 2선승')) + '</button>'
          : '<div class="th-lock">' + esc(i18nTpl('게이지가 100%가 되면 승급전이 열립니다. 정답 1문제마다 +{n} XP', { n: TIER_XP_STEP })) + '</div>');
    }
    html += '</section>';

    /* 📈 이번 주 리포트 — 내 실적을 숫자로 보는 자리(티어 화면). 홈은 그대로 두었다. */
    html += weekSectionHtml();

    html += '<section class="sec"><div class="sec-head"><h2>티어 단계</h2>' +
      '<span class="more">' + (t.placed ? esc(i18nTpl('{n}번 도전', { n: t.tries || 0 })) : '배치 전') + '</span></div>' +
      '<div class="card tier-ladder">' +
      TIERS.map(function (x, i) {
        var on = i === t.i, done = i < t.i;
        return '<div class="tl-row' + (on ? ' on' : '') + (done ? ' done' : '') + '">' +
          '<span class="tl-i" aria-hidden="true">' + (done ? '✓' : esc(x.emoji)) + '</span>' +
          '<span class="tl-b"><b>' + esc(x.name) + '</b><span>' + esc(x.desc) + '</span></span>' +
          (on ? '<span class="tl-tag">지금</span>' : '') + '</div>';
      }).join('') + '</div></section>';

    html += '<div class="th-note">' + esc(i18nTpl('티어 경험치는 포인트·적립과 별개인 재미 요소입니다. 대신 승급전은 10초씩 {a}문제를 풀고 {b}문제를 맞혀야 통과합니다. 실패해도 경험치 {c}%로 복구되어 다시 도전할 수 있어요.', { a: BO3_N, b: BO3_NEED, c: TIER_FAIL_XP })) + '</div>';

    /* 🏭 내 스마트 팩토리 — 티어 화면에서 내 공장을 한눈에 (자랑·공유 문구에도 들어간다) */
    var wsm = wsSummary();
    html += '<section class="sec"><div class="sec-head"><h2>🏭 ' + esc(i18nTpl('내 스마트 팩토리', {})) + '</h2>' +
      '<span class="more" data-act="open-workshop">' + esc(i18nTpl('꾸미기', {})) + '</span></div>' +
      '<button class="ws-card" data-act="open-workshop" aria-label="' + esc(i18nTpl('내 스마트 팩토리 열기', {})) + '">' +
      '<span class="ws-card-art" id="ws-card-art"><span class="ws-card-fb">🏭</span></span>' +
      '<span class="ws-card-t"><b>' + esc(i18nTpl('스마트 팩토리', {})) + '</b><span>' +
      esc(i18nTpl('로봇 {a}대 · 설비 {b}종', { a: wsm.robots, b: wsm.count - wsm.robots })) +
      '</span></span></button></section>';

    /* ⚔️ 1:1 맞짱 — 내 티어를 걸고 친구에게 5문제 도전장을 보낸다 */
    var drec = duelRec();
    html += '<button class="btn block sec duel-btn" data-act="duel-create">⚔️ 친구에게 1:1 맞짱 걸기 · 5문제</button>' +
      '<div class="small muted" style="text-align:center;margin-top:8px;line-height:1.5">' + esc(i18nTpl('내 티어({t})와 점수를 담아 링크를 만들고, 상대는 같은 {n}문제를 풀어 점수를 견줍니다.', { t: i18nTpl(cur.name), n: DUEL_N })) + '<br>' +
      esc(i18nTpl('전적 {w}승 {d}무 {l}패 · 점수·적립과는 무관한 재미 대결입니다.', { w: drec.w, d: drec.d, l: drec.l })) + '</div>';
    return html;
  }

  /* 배치고사·승급전 — 공개 문제(이미 누군가 맞힌 문제)에서만 낸다. 점수·적립은 건드리지 않는다. */
  var tierTimer = null;
  function startTierQuiz(kind) {
    var t = tierState();
    if (kind === 'bo3' && !canPromo()) { toast('승급전은 게이지가 100%일 때만 도전할 수 있어요.'); return; }
    if (kind === 'place' && t.placed) { toast('이미 배치고사를 마쳤어요. 문제를 맞혀 게이지를 채우면 승급전이 열립니다.'); return; }
    var n = kind === 'place' ? PLACE_N : BO3_N;
    var pool = flashPool('all');
    if (pool.length < n) { toast('공개 문제가 아직 ' + n + '개보다 적어요. 누군가 맞힌 문제가 쌓이면 다시 도전할 수 있어요.'); return; }
    clearInterval(quizTimer);
    clearInterval(tierTimer);
    ui.quiz = null;
    ui.flash = null;
    ui.daily = null;
    ui.study = null;
    ui.retry = null;
    ui.tierResult = null;
    ui.tierQuiz = { kind: kind, ids: studyIds().slice(0, n), i: 0, got: 0, answered: false, choice: null, timedOut: false, startedAt: null };
    renderOverlay();
    startTierTimer();
  }
  function startTierTimer() {
    var q = ui.tierQuiz;
    if (!q) return;
    var span = BLIND_MS / 1000;
    var t0 = mono();
    q.startedAt = t0;
    clearInterval(tierTimer);
    paintTimer(span, span);
    tierTimer = setInterval(function () {
      if (!ui.tierQuiz || ui.tierQuiz.answered) { clearInterval(tierTimer); return; }
      var rem = span - (mono() - t0) / 1000;
      if (rem <= 0) { clearInterval(tierTimer); paintTimer(0, span); tierAnswer(-1, true); return; }
      paintTimer(rem, span);
    }, 80);
  }
  function tierAnswer(idx, timedOut) {
    var q = ui.tierQuiz;
    if (!q || q.answered) return;
    clearInterval(tierTimer);
    var p = findProblem(q.ids[q.i]);
    if (!p) { tierNext(); return; }
    if (!timedOut && idx === p.answer) q.got += 1;
    /* 49일 차 — 배치고사에서 틀린 분야를 세어 둔다(Zutobi·SkillCat 리뷰: 진단에서 멈추지 않고 다음 할 일로). */
    else { q.miss = q.miss || {}; q.miss[p.roomId] = (q.miss[p.roomId] || 0) + 1; }
    q.answered = true;
    q.choice = idx;
    q.timedOut = !!timedOut;
    renderOverlay();
  }
  function tierNext() {
    var q = ui.tierQuiz;
    if (!q) return;
    clearInterval(tierTimer);
    if (q.i + 1 >= q.ids.length) { tierFinish(); return; }
    q.i += 1;
    q.answered = false;
    q.choice = null;
    q.timedOut = false;
    q.startedAt = null;
    renderOverlay();
    startTierTimer();
  }
  function tierQuit() {
    clearInterval(tierTimer);
    ui.tierQuiz = null;
    renderOverlay();
  }
  function tierFinish() {
    clearInterval(tierTimer);
    var q = ui.tierQuiz;
    if (!q) return;
    var t = tierState();
    var res;
    t.tries = (t.tries || 0) + 1;
    if (q.kind === 'place') {
      /* 0~1 → 견습생 / 2 → 실무자 / 3 → 트러블슈터 / 4~5 → 라인 에이스.
         마스터는 배치로 바로 주지 않는다 — 승급전으로만 오른다. */
      var start = q.got >= 4 ? 3 : (q.got === 3 ? 2 : (q.got === 2 ? 1 : 0));
      t.i = Math.max(t.i, start);
      t.placed = true;
      t.xp = 0;
      /* 49일 차 — 많이 틀린 분야 하나를 '약점 분야'로 결과 시트에 보여 주고 바로 그 방으로 이어 준다.
         표시 전용(저장값·포인트·열람권과 무관) · 다 맞혔으면 약점 분야 없음. */
      var missRooms = q.miss || {};
      var weakRoom = Object.keys(missRooms).sort(function (a, b) {
        return missRooms[b] - missRooms[a] || (a < b ? -1 : 1);
      })[0] || null;
      res = { kind: 'place', got: q.got, total: q.ids.length, tier: TIERS[t.i], weakRoom: weakRoom };
    } else if (q.got >= BO3_NEED) {
      var from = t.i;
      t.i = Math.min(TIERS.length - 1, t.i + 1);
      t.xp = 0;
      res = { kind: 'bo3', win: true, got: q.got, total: q.ids.length, from: TIERS[from], to: TIERS[t.i] };
    } else {
      t.xp = Math.min(TIER_FAIL_XP, TIER_XP_MAX);
      res = { kind: 'bo3', win: false, got: q.got, total: q.ids.length, from: TIERS[t.i], to: TIERS[t.i] };
    }
    save();
    ui.tierQuiz = null;
    ui.tierResult = res;
    ui.tab = 'tier';
    ui.roomId = null;
    $('#screen').scrollTop = 0;
    render();
  }
  function tierShareText() {
    var cur = tierOf(tierState().i);
    return i18nTpl('🏆 내 현장 실력 티어는 "{t}"', { t: i18nTpl(cur.name) }) + '\n' +
      i18nTpl('🧰 내 작업실: {w}', { w: wsLine() }) + '\n' +
      i18nTpl('10초 현장 퀴즈로 너도 티어를 확인해 봐') + '\n' +
      appUrl() + '?tier=1\n' + i18nTpl('#현장지식퀴즈북');
  }
  function viewTierQuiz() {
    var q = ui.tierQuiz;
    var p = findProblem(q.ids[q.i]);
    if (!p) return '';
    var r = roomOf(p.roomId);
    var label = q.kind === 'place' ? i18nTpl('배치고사') : '🔥 ' + i18nTpl('승급전');
    var html = '<div class="quiz tierq" role="dialog" aria-modal="true" aria-label="' + esc(label) + '">' +
      '<div class="quiz-top"><span class="roomtag">📊 ' + esc(label) + ' · ' + (q.i + 1) + ' / ' + q.ids.length + '</span>' +
      '<span class="spacer"></span><span class="tq-got">' + esc(i18nTpl('정답 {n}', { n: q.got })) + '</span>' +
      '<button class="icon-btn" data-act="tier-quit" aria-label="나가기">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<div class="quiz-scroll">' +
      '<div class="tier-note">' + (q.kind === 'place'
        ? esc(i18nTpl('10초씩 {a}문제 · 시작 티어를 정합니다. 점수·포인트와는 무관합니다.', { a: PLACE_N }))
        : esc(i18nTpl('10초씩 {a}문제 · {b}문제를 맞히면 승급합니다. 점수·포인트와는 무관합니다.', { a: BO3_N, b: BO3_NEED }))) + '</div>';
    if (!q.answered) {
      html += '<div class="timer-wrap"><div class="timer" id="timerWrap">' +
        '<svg width="54" height="54" viewBox="0 0 54 54"><circle cx="27" cy="27" r="23" fill="none" stroke="#eef0f4" stroke-width="4"/>' +
        '<circle id="timerRing" cx="27" cy="27" r="23" fill="none" stroke="#2b59ff" stroke-width="4" stroke-linecap="round" stroke-dasharray="144.5" stroke-dashoffset="0"/></svg>' +
        '<div class="num" id="timerNum">10</div></div>' +
        '<div class="timer-label">10초 안에 답을 고르세요.<br>시간이 지나도 해설은 볼 수 있어요.</div></div>' +
        '<h1 class="q-big">' + esc(p.question) + '</h1>' +
        '<div class="qmeta"><span>' + esc(r.emoji) + ' ' + esc(r.name) + '</span><span>푼 사람 ' + p.solves + '</span></div>' +
        '<div class="quiz-fill"></div><div class="opts">' +
        p.options.map(function (o, i) {
          return '<button class="opt" data-act="tier-answer" data-idx="' + i + '"><span class="key">' + (i + 1) + '</span><span>' + esc(o) + '</span></button>';
        }).join('') + '</div>';
      html += '<div class="kbd-hint" aria-hidden="true">⌨️ ' + esc(i18nTpl('키보드 1~4로 답 고르기 · Enter로 다음')) + '</div>';
    } else {
      var correct = !q.timedOut && q.choice === p.answer;
      html += '<div class="result-head"><span class="verdict ' + (correct ? 'ok' : 'no') + '">' +
        (correct ? '정답입니다' : (q.timedOut ? '시간 초과' : '오답입니다')) + '</span>' +
        '<span class="tq-prog">' + q.got + ' / ' + q.ids.length + '</span></div>' +
        '<h1 class="q-big" style="margin-top:10px">' + esc(p.question) + '</h1><div class="opts">' +
        p.options.map(function (o, i) {
          var cls = 'opt';
          if (i === p.answer) cls += ' correct';
          else if (i === q.choice) cls += ' wrong';
          else cls += ' dim';
          return '<div class="' + cls + '"><span class="key">' + (i + 1) + '</span><span>' + esc(o) + '</span></div>';
        }).join('') + '</div>' +
        '<div class="explain">' + firstSolverBadge(p) + '<div class="lab">정답</div>' +
        '<div class="ans">' + (p.answer + 1) + '. ' + esc(p.options[p.answer]) + '</div>' +
        '<p>' + esc(p.explain) + '</p>' + figHtml(p) + '</div>';
    }
    html += '</div><div class="quiz-foot">';
    if (!q.answered) {
      html += '<button class="btn sec" data-act="tier-quit">나가기</button>' +
        '<button class="btn" disabled>답을 고르면 진행</button>';
    } else {
      html += '<button class="btn sec" data-act="tier-quit">그만두기</button>' +
        '<button class="btn" data-act="tier-next">' +
        (q.i + 1 >= q.ids.length ? (q.kind === 'place' ? '결과 보기' : '승급 결과 보기') : '다음 문제 →') + '</button>';
    }
    html += '</div></div>';
    return html;
  }
  function viewTierResult() {
    var r = ui.tierResult;
    if (!r) return '';
    var html = '<div class="sheet-wrap" data-act="tier-result-close"><div class="sheet tier-sheet" data-stop="1">';
    if (r.kind === 'place') {
      var tname = i18nTpl(r.tier.name);
      html += '<div class="tw-ic" aria-hidden="true">' + esc(r.tier.emoji) + '</div>' +
        /* 50일 차 — 49일 차 검수에서 '배치고사 0 / 5'의 낱말 사이가 붙어 보였다(19px 굵은 글씨의
           한 칸 띄어쓰기는 4px뿐). 이름과 점수를 따로 놓고 점수 앞에 칸을 둔다. */
        '<h3>' + esc(i18nTpl('배치고사')) + ' <span class="tw-score">' + esc(r.got + ' / ' + r.total) + '</span></h3>' +
        '<div class="sub">' + i18nTpl('시작 티어는 <b>{t}</b>입니다.', { t: esc(tname) }) + '</div>' +
        '<div class="tw-tier">' + esc(r.tier.emoji) + ' ' + esc(tname) + '</div>' +
        (r.weakRoom
          ? '<div class="tw-weak">' +
            '<div class="tw-weak-l">' + esc(i18nTpl('약점 분야: {r}', { r: roomOf(r.weakRoom).name })) + '</div>' +
            '<button class="btn sec block" data-act="tier-weak-room" data-room="' + esc(r.weakRoom) + '">' + esc(i18nTpl('이 분야부터 풀기')) + '</button></div>'
          : '') +
        '<p class="tw-p">' + esc(i18nTpl('이제 문제를 맞힐 때마다 게이지가 차오릅니다. 100%가 되면 3판 2선승 승급전이 열립니다.')) + '</p>' +
        '<button class="btn block" data-act="tier-result-close">' + esc(i18nTpl('내 티어 보기')) + '</button>';
    } else if (r.win) {
      html += '<div class="tw-ic" aria-hidden="true">🎉</div>' +
        '<h3>승급 성공!</h3>' +
        '<div class="sub">' + r.got + ' / ' + r.total + ' · ' + esc(r.from.name) + ' → <b>' + esc(r.to.name) + '</b></div>' +
        '<div class="tw-tier">' + esc(r.to.emoji) + ' ' + esc(i18nTpl(r.to.name)) + '</div>' +
        '<p class="tw-p">' + esc(i18nTpl(r.to.desc)) + '. ' +
        esc(i18nTpl(r.to === TIERS[TIERS.length - 1] ? '최고 티어에 올랐습니다. 현장이 묻는 자리까지 왔어요.' : '다음 게이지를 채워 한 단계 더 올라가 보세요.')) + '</p>' +
        '<div class="tw-ws">' + esc(i18nTpl('🧰 내 작업실: {w}', { w: wsLine() })) + '</div>' +
        '<button class="btn block tw-share" data-act="tier-share">단톡방에 자랑하기 · 문구 복사</button>' +
        '<button class="btn sec block" data-act="tier-result-close">닫기</button>';
    } else {
      html += '<div class="tw-ic" aria-hidden="true">😤</div>' +
        '<h3>' + esc(i18nTpl('한 문제 차이')) + '</h3>' +
        '<div class="sub">' + r.got + ' / ' + r.total + ' · ' + esc(i18nTpl('승급에는 {n}문제가 필요합니다', { n: BO3_NEED })) + '</div>' +
        '<p class="tw-p">' + esc(i18nTpl('경험치가 {n}%로 복구됐어요. 문제를 더 맞혀 게이지를 다시 채우면 바로 재도전할 수 있습니다.', { n: TIER_FAIL_XP })) + '</p>' +
        '<button class="btn block" data-act="tier-result-close">' + esc(i18nTpl('계속 풀기')) + '</button>';
    }
    html += '<div class="small muted tw-note">티어는 포인트·적립과 무관한 재미 요소입니다.</div></div></div>';
    return html;
  }

  /* ================= ⚔️ 1:1 현장 맞짱 · 🆘 현장 긴급 SOS (2차 기능) ================= */

  /* ---------- ⚔️ 1:1 현장 맞짱 ----------
     공개 문제 5개를 양쪽이 똑같이 10초씩 풀고 점수를 겨루는 링크 대결.
     링크(?_duel=)에 닉네임·티어·점수·문제 5개를 Base64URL로 담고 체크섬으로 변조를 막는다.
     점수·적립과는 무관한 재미 요소라 반복해도 포인트 파밍이 되지 않는다. */
  function duelPool() {
    return state.problems.filter(function (p) {
      return !isHidden(p) && !isModHidden(p) && !p.mine && (p.solves || 0) > 0 &&
        /^seed-\d+$/.test(p.id) && !roomOf(p.roomId).free;
    });
  }
  /* 다섯 분야에서 하나씩 — 한 분야 문제만 다섯 개 나오지 않게 고른다 */
  function duelSet() {
    var byRoom = dict(), out = [];
    duelPool().forEach(function (p) { (byRoom[p.roomId] = byRoom[p.roomId] || []).push(p.id); });
    shuffleIds(Object.keys(byRoom)).forEach(function (rid) {
      if (out.length >= DUEL_N) return;
      out.push(shuffleIds(byRoom[rid].slice())[0]);
    });
    if (out.length < DUEL_N) {
      shuffleIds(duelPool().map(function (p) { return p.id; })).forEach(function (id) {
        if (out.length < DUEL_N && out.indexOf(id) < 0) out.push(id);
      });
    }
    return out.slice(0, DUEL_N);
  }
  function duelSig(d) {
    return hex8(hash32(['fqbduel', d.v, d.n, d.t, d.s, d.q.join(',')].join('|')));
  }
  function duelLink(ids, score) {
    var t = tierState();
    var d = {
      v: DUEL_VER, n: MY_NICK, t: t.placed ? t.i : 0,
      s: Math.floor(num(score, 0, 0, DUEL_N)), q: ids.slice(0, DUEL_N)
    };
    d.c = duelSig(d);
    return appUrl() + '?duel=' + b64url(JSON.stringify(d));
  }
  function duelParse(str) {
    try {
      if (!str || String(str).length > 900) return null;
      var raw = unb64url(str);
      if (!raw || raw.length > 600) return null;
      var d = JSON.parse(raw);
      if (!d || d.v !== DUEL_VER || typeof d.n !== 'string' || !DUEL_NICK_RX.test(d.n)) return null;
      if (typeof d.t !== 'number' || typeof d.s !== 'number' || !Array.isArray(d.q) || d.q.length !== DUEL_N) return null;
      var q = d.q.filter(function (id) { return typeof id === 'string' && /^seed-\d{1,4}$/.test(id); });
      if (q.length !== DUEL_N) return null;
      var s = { v: d.v, n: d.n, t: Math.floor(num(d.t, 0, 0, TIERS.length - 1)), s: Math.floor(num(d.s, 0, 0, DUEL_N)), q: q };
      if (d.c !== duelSig(s)) return null;
      return s;
    } catch (e) { return null; }
  }
  function duelTier(t) { return tierOf(Math.floor(num(t, 0, 0, TIERS.length - 1))); }
  function duelRec() {
    var r = state.duelRec && typeof state.duelRec === 'object' ? state.duelRec : {};
    return { w: Math.floor(num(r.w, 0, 0, 9999)), d: Math.floor(num(r.d, 0, 0, 9999)), l: Math.floor(num(r.l, 0, 0, 9999)) };
  }

  var duelTimer = null;
  function startDuelCreate() {
    if (duelPool().length < DUEL_N) { toast('맞짱을 걸 공개 문제가 아직 부족해요. 문제가 쌓이면 열립니다.'); return; }
    clearInterval(quizTimer); clearInterval(tierTimer); clearInterval(duelTimer);
    ui.quiz = null; ui.flash = null; ui.tierQuiz = null; ui.daily = null; ui.study = null;
    ui.tierResult = null; ui.duelResult = null; ui.duelIntro = null;
    ui.duel = { mode: 'create', ids: duelSet(), i: 0, got: 0, answered: false, choice: null, timedOut: false, startedAt: null };
    renderOverlay();
    startDuelTimer();
  }
  function acceptDuelIntro() {
    var g = ui.duelIntro;
    if (!g) return;
    var ids = g.q.filter(function (id) {
      var p = findProblem(id);
      return !!p && !isHidden(p) && (p.solves || 0) > 0;
    });
    if (ids.length !== DUEL_N) { toast('도전장의 문제를 지금 앱에서 찾지 못했어요. 새로고침 후 다시 열어 주세요.'); return; }
    clearInterval(quizTimer); clearInterval(tierTimer); clearInterval(duelTimer);
    ui.quiz = null; ui.flash = null; ui.tierQuiz = null; ui.daily = null; ui.study = null;
    ui.duelIntro = null; ui.duelResult = null;
    ui.duel = { mode: 'accept', ids: ids.slice(), sender: g, i: 0, got: 0, answered: false, choice: null, timedOut: false, startedAt: null };
    renderOverlay();
    startDuelTimer();
  }
  function startDuelTimer() {
    var q = ui.duel;
    if (!q) return;
    var span = BLIND_MS / 1000;
    var t0 = mono();
    q.startedAt = t0;
    clearInterval(duelTimer);
    paintTimer(span, span);
    duelTimer = setInterval(function () {
      if (!ui.duel || ui.duel.answered) { clearInterval(duelTimer); return; }
      var rem = span - (mono() - t0) / 1000;
      if (rem <= 0) { clearInterval(duelTimer); paintTimer(0, span); duelAnswer(-1, true); return; }
      paintTimer(rem, span);
    }, 80);
  }
  function duelAnswer(idx, timedOut) {
    var q = ui.duel;
    if (!q || q.answered) return;
    clearInterval(duelTimer);
    var p = findProblem(q.ids[q.i]);
    if (!p) { duelNext(); return; }
    if (!timedOut && idx === p.answer) q.got += 1;
    q.answered = true;
    q.choice = idx;
    q.timedOut = !!timedOut;
    renderOverlay();
  }
  function duelNext() {
    var q = ui.duel;
    if (!q) return;
    clearInterval(duelTimer);
    if (q.i + 1 >= q.ids.length) { duelFinish(); return; }
    q.i += 1; q.answered = false; q.choice = null; q.timedOut = false; q.startedAt = null;
    renderOverlay();
    startDuelTimer();
  }
  function duelQuit() {
    clearInterval(duelTimer);
    ui.duel = null;
    renderOverlay();
  }
  function duelFinish() {
    clearInterval(duelTimer);
    var q = ui.duel;
    if (!q) return;
    ui.duel = null;
    if (q.mode === 'create') {
      /* 도전장을 보낸 것도 참여 — 작업실 트로피 해금 조건 */
      wsState().duel = 1;
      ui.duelResult = { mode: 'create', got: q.got, total: q.ids.length, ids: q.ids.slice(), link: duelLink(q.ids, q.got) };
    } else {
      var s = q.sender;
      var res = q.got > s.s ? 'win' : (q.got === s.s ? 'draw' : 'lose');
      var rec = state.duelRec && typeof state.duelRec === 'object' ? state.duelRec : (state.duelRec = { w: 0, d: 0, l: 0 });
      if (res === 'win') rec.w += 1;
      else if (res === 'draw') rec.d += 1;
      else rec.l += 1;
      ui.duelResult = { mode: 'accept', got: q.got, total: q.ids.length, ids: q.ids.slice(), sender: s, res: res, link: duelLink(q.ids, q.got) };
    }
    save();
    ui.tab = 'rooms';
    ui.roomId = null;
    $('#screen').scrollTop = 0;
    render();
  }
  function duelText(r) {
    if (!r) return '';
    var ws = i18nTpl('🧰 내 작업실: {w}', { w: wsLine() });
    var tag = i18nTpl('#현장지식퀴즈북');
    if (r.mode === 'create') {
      return i18nTpl('⚔️ 현장 맞짱 도전장 — 나 {g} / {t} ({u})', { g: r.got, t: r.total, u: MY_NICK }) + '\n' +
        ws + '\n' +
        i18nTpl('똑같은 5문제를 10초씩. 나보다 많이 맞히면 이겨요.') + '\n' + r.link + '\n' + tag;
    }
    var head = i18nTpl(r.res === 'win' ? '이겼다' : (r.res === 'draw' ? '비겼다' : '졌다'));
    return i18nTpl('⚔️ 현장 맞짱 결과 — {h} {g} : {s} ({u})', { h: head, g: r.got, s: r.sender.s, u: r.sender.n }) + '\n' +
      ws + '\n' +
      i18nTpl('같은 5문제로 역도전 받아줘.') + '\n' + r.link + '\n' + tag;
  }
  function copyDuel() {
    var r = ui.duelResult;
    if (!r) return;
    copyText(duelText(r)).then(function (ok) {
      toast(ok ? (r.mode === 'create' ? '도전장 링크를 복사했어요. 카톡에 붙여넣으세요.' : '역도전 링크를 복사했어요.') : '복사가 막혔어요. 공유 버튼을 눌러 주세요.');
    });
  }
  function shareDuel() {
    var r = ui.duelResult;
    if (!r) return;
    var text = duelText(r);
    if (navigator.share) {
      navigator.share({ title: '현장지식 퀴즈북 · 1:1 맞짱', text: text }).then(function () { toast('공유했어요.'); }, function () { });
      return;
    }
    copyText(text).then(function (ok) { toast(ok ? '공유 문구를 복사했어요.' : '복사가 막혔어요.'); });
  }
  function viewDuelQuiz() {
    var q = ui.duel;
    var p = findProblem(q.ids[q.i]);
    if (!p) return '';
    var r = roomOf(p.roomId);
    var head = q.mode === 'create'
      ? i18nTpl('⚔️ 1:1 맞짱 준비 · {i} / {n}', { i: q.i + 1, n: q.ids.length })
      : i18nTpl('⚔️ {u}님과의 맞짱 · {i} / {n}', { u: q.sender.n, i: q.i + 1, n: q.ids.length });
    var html = '<div class="quiz duelq" role="dialog" aria-modal="true" aria-label="1:1 맞짱">' +
      '<div class="quiz-top"><span class="roomtag">' + esc(head) + '</span>' +
      '<span class="spacer"></span><span class="tq-got">' + esc(i18nTpl('내 정답 {n}', { n: q.got })) + '</span>' +
      '<button class="icon-btn" data-act="duel-quit" aria-label="나가기">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<div class="quiz-scroll">' +
      '<div class="duel-note ' + (q.mode === 'accept' ? 'vs' : '') + '">' +
      (q.mode === 'create'
        ? esc(i18nTpl('내가 먼저 {n}문제를 풀고 도전장 링크를 만들어요. 점수·적립과는 무관합니다.', { n: DUEL_N }))
        : i18nTpl('{u}님의 점수는 <b>{s} / {n}</b> · 같은 {n}문제를 10초씩 풀어 보세요.', { u: esc(q.sender.n), s: q.sender.s, n: q.ids.length })) +
      '</div>';
    if (!q.answered) {
      html += '<div class="timer-wrap"><div class="timer" id="timerWrap">' +
        '<svg width="54" height="54" viewBox="0 0 54 54"><circle cx="27" cy="27" r="23" fill="none" stroke="#eef0f4" stroke-width="4"/>' +
        '<circle id="timerRing" cx="27" cy="27" r="23" fill="none" stroke="#2b59ff" stroke-width="4" stroke-linecap="round" stroke-dasharray="144.5" stroke-dashoffset="0"/></svg>' +
        '<div class="num" id="timerNum">10</div></div>' +
        '<div class="timer-label">10초 안에 답을 고르세요.<br>시간이 지나도 해설은 볼 수 있어요.</div></div>' +
        '<h1 class="q-big">' + esc(p.question) + '</h1>' +
        '<div class="qmeta"><span>' + esc(r.emoji) + ' ' + esc(r.name) + '</span><span>푼 사람 ' + p.solves + '</span></div>' +
        photoHtml(p, 'in-quiz') +
        '<div class="quiz-fill"></div><div class="opts">' +
        p.options.map(function (o, i) {
          return '<button class="opt" data-act="duel-answer" data-idx="' + i + '"><span class="key">' + (i + 1) + '</span><span>' + esc(o) + '</span></button>';
        }).join('') + '</div>';
      html += '<div class="kbd-hint" aria-hidden="true">⌨️ ' + esc(i18nTpl('키보드 1~4로 답 고르기 · Enter로 다음')) + '</div>';
    } else {
      var correct = !q.timedOut && q.choice === p.answer;
      html += '<div class="result-head"><span class="verdict ' + (correct ? 'ok' : 'no') + '">' +
        (correct ? '정답입니다' : (q.timedOut ? '시간 초과' : '오답입니다')) + '</span>' +
        '<span class="tq-prog">' + q.got + ' / ' + q.ids.length + '</span></div>' +
        '<h1 class="q-big" style="margin-top:10px">' + esc(p.question) + '</h1><div class="opts">' +
        p.options.map(function (o, i) {
          var cls = 'opt';
          if (i === p.answer) cls += ' correct';
          else if (i === q.choice) cls += ' wrong';
          else cls += ' dim';
          return '<div class="' + cls + '"><span class="key">' + (i + 1) + '</span><span>' + esc(o) + '</span></div>';
        }).join('') + '</div>' +
        '<div class="explain">' + firstSolverBadge(p) + '<div class="lab">정답</div>' +
        '<div class="ans">' + (p.answer + 1) + '. ' + esc(p.options[p.answer]) + '</div>' +
        '<p>' + esc(p.explain) + '</p>' + photoHtml(p, 'in-explain') + figHtml(p) + '</div>';
    }
    html += '</div><div class="quiz-foot">';
    if (!q.answered) {
      html += '<button class="btn sec" data-act="duel-quit">나가기</button>' +
        '<button class="btn" disabled>답을 고르면 진행</button>';
    } else {
      html += '<button class="btn sec" data-act="duel-quit">그만두기</button>' +
        '<button class="btn" data-act="duel-next">' +
        (q.i + 1 >= q.ids.length ? '결과 보기' : '다음 문제 →') + '</button>';
    }
    html += '</div></div>';
    return html;
  }
  function viewDuelIntro() {
    var g = ui.duelIntro;
    if (!g) return '';
    var rooms = g.q.map(function (id) { var p = findProblem(id); return p ? roomOf(p.roomId) : null; }).filter(Boolean);
    var t = duelTier(g.t);
    return '<div class="duel-wrap" role="dialog" aria-modal="true" aria-label="1:1 맞짱 도전장">' +
      '<div class="duel-card">' +
      '<div class="duel-k">⚔️ 1:1 현장 맞짱</div>' +
      '<h2 class="duel-h">' + i18nTpl('{u}님의<br>5문제 도전장', { u: esc(g.n) }) + '</h2>' +
      '<div class="duel-sub">' + esc(t.emoji) + ' ' + i18nTpl('{t} · 상대 점수 <b>{s} / {n}</b>', { t: i18nTpl(t.name), s: g.s, n: DUEL_N }) + '</div>' +
      '<p class="duel-p">똑같은 5문제를 10초씩 풀고 점수를 견줘요. 상대보다 많이 맞히면 승리입니다.<br>점수·적립과는 무관한 재미 대결입니다.</p>' +
      '<div class="duel-rooms">' + rooms.map(function (r) { return '<span class="dchip">' + esc(r.emoji) + ' ' + esc(r.name) + '</span>'; }).join('') + '</div>' +
      '<button class="btn block" data-act="duel-accept">도전 수락 · 5문제 시작</button>' +
      '<button class="btn sec block" data-act="duel-intro-close">나가기</button>' +
      '</div></div>';
  }
  function viewDuelResult() {
    var r = ui.duelResult;
    if (!r) return '';
    var html = '<div class="sheet-wrap" data-act="duel-result-close"><div class="sheet duel-sheet" data-stop="1">';
    if (r.mode === 'create') {
      html += '<div class="duel-ic" aria-hidden="true">⚔️</div>' +
        '<h3>도전장 완성!</h3>' +
        '<div class="sub">' + esc(MY_NICK) + ' · ' + esc(i18nTpl(tierOf(tierState().i).name)) + ' · <b>' + r.got + ' / ' + r.total + '</b></div>' +
        '<p class="duel-p">카톡·오픈채팅에 링크를 붙여넣으면, 상대는 똑같은 5문제를 풀고 바로 점수를 견줄 수 있어요.</p>' +
        '<div class="duel-link"><code>' + esc(r.link) + '</code></div>' +
        '<div class="duel-ws">' + esc(i18nTpl('🧰 내 작업실: {w}', { w: wsLine() })) + '</div>' +
        '<button class="btn block" data-act="duel-copy">도전장 링크 복사</button>' +
        '<button class="btn sec block" data-act="duel-share">공유 시트 열기</button>' +
        '<div class="duel-note">링크에는 닉네임·티어·점수·문제 5개만 담깁니다. 실명은 들어가지 않습니다.</div>';
    } else {
      var win = r.res === 'win', draw = r.res === 'draw';
      html += '<div class="duel-ic" aria-hidden="true">' + (win ? '🏆' : (draw ? '🤝' : '😤')) + '</div>' +
        '<h3>' + (win ? '승리!' : (draw ? '무승부' : '패배')) + '</h3>' +
        '<div class="duel-score"><span class="me">나 <b>' + r.got + '</b></span><span class="vs">:</span>' +
        '<span class="you"><b>' + r.sender.s + '</b> ' + esc(r.sender.n) + '</span></div>' +
        '<p class="duel-p">' + (win ? '같은 5문제에서 상대를 앞섰습니다. 이 도전장을 돌려보내면 상대가 같은 문제로 다시 도전합니다.'
          : (draw ? '점수가 똑같습니다. 같은 5문제로 한 번 더 겨뤄 보세요.'
            : '이번엔 상대가 앞섰습니다. 같은 5문제 링크를 돌려보내면 바로 재대결입니다.')) + '</p>' +
        '<div class="duel-link"><code>' + esc(r.link) + '</code></div>' +
        '<button class="btn block" data-act="duel-copy">역도전 링크 복사</button>' +
        '<button class="btn sec block" data-act="duel-share">공유 시트 열기</button>' +
        '<div class="duel-note">' + esc(i18nTpl('맞짱은 점수·적립과 무관한 재미 대결입니다 · 전적 {w}승 {d}무 {l}패', { w: duelRec().w, d: duelRec().d, l: duelRec().l })) + '</div>';
    }
    html += '<div class="acts" style="margin-top:12px"><button class="btn sec" data-act="duel-result-close">닫기</button></div></div></div>';
    return html;
  }

  /* ---------- 🆘 현장 긴급 SOS ----------
     현장에서 막힌 증상을 올리면 다른 사용자가 답하고, 글쓴이가 베스트 답변을 채택한다.
     기록은 이 기기(state.sos)에 남고, 입력 검증은 문제 출제와 같은 기준을 쓴다. */
  function sosList() {
    return (state.sos || []).slice().sort(function (a, b) { return b.createdAt - a.createdAt; });
  }
  function openSosCount() {
    return (state.sos || []).filter(function (x) { return x.status !== 'solved'; }).length;
  }
  function findSos(id) {
    var list = state.sos || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function viewSos() {
    var list = sosList();
    var open = openSosCount(), solved = list.length - open;
    var today = state.sosDay && state.sosDay.d === todayKey() ? state.sosDay.n : 0;
    var html = '<section class="sos-hero">' +
      '<div class="sos-k">🆘 현장 긴급 SOS</div>' +
      '<h1>막혔을 때, 답을 받는 곳</h1>' +
      '<p>펜던트 알람·차단기·설비 정지처럼 현장에서 바로 막힌 증상을 사진과 함께 올리면 그 분야 선배들이 해결 순서를 답합니다.</p>' +
      '<div class="sos-stat"><span>답변 대기 <b>' + open + '</b></span><span>해결 <b>' + solved + '</b></span><span>오늘 <b>' + today + ' / ' + SOS_DAILY + '</b></span></div>' +
      '<button class="btn block" data-act="sos-write">🆘 증상 올리기</button>' +
      '</section>';
    if (ui.sosWrite) html += sosFormHtml();
    html += '<section class="sec"><div class="sec-head"><h2>올라온 질문</h2><span class="more">' + list.length + '건</span></div><div class="sos-list">';
    if (!list.length) html += '<div class="empty">아직 올라온 질문이 없어요. 첫 증상을 남겨 보세요.</div>';
    list.forEach(function (p) {
      var r = roomOf(p.roomId);
      html += '<button class="sos-row" data-act="sos-open" data-id="' + esc(p.id) + '">' +
        '<span class="sos-top"><span class="tag">' + esc(r.emoji) + ' ' + esc(r.name) + '</span>' +
        '<span class="tag ' + (p.status === 'solved' ? 'ok' : 'warn') + '">' + (p.status === 'solved' ? '해결' : '답변 대기') + '</span></span>' +
        '<span class="sos-t">' + esc(p.title) + '</span>' +
        '<span class="sos-meta">' + (p.mine ? esc(i18nTpl('내가 올린 글')) : esc(i18nTpl(p.author))) + ' · ' + esc(i18nTpl(dayLabel(p.createdAt))) + ' · ' + esc(i18nTpl('답변 {n}', { n: p.answers.length })) + '</span>' +
        (photoOk(p.photo) ? '<span class="qthumb"><img src="' + esc(p.photo) + '" alt="현장 사진" loading="lazy" decoding="async"></span>' : '') +
        '</button>';
    });
    html += '</div></section>';
    return html;
  }
  function sosFormHtml() {
    var html = '<form id="sosForm" class="card sos-form" novalidate>' +
      '<div class="sec-head" style="margin:0 0 10px"><h2>증상 올리기</h2><span class="more">' + esc(i18nTpl('하루 {n}건', { n: SOS_DAILY })) + '</span></div>' +
      '<label class="lb">분야</label><div class="chips" id="sosRooms">' +
      ROOMS.filter(function (r) { return !r.free; }).map(function (r) {
        return '<button type="button" class="chip' + ((ui.sosRoom || 'robot') === r.id ? ' on' : '') + '" data-act="sos-room" data-room="' + esc(r.id) + '">' + esc(r.emoji) + ' ' + esc(r.name) + '</button>';
      }).join('') + '</div>' +
      '<div class="form-sec"><label class="lb" for="sosTitle">제목 <span class="hint"><span id="sosTitleLen">0</span>/' + esc(i18nTpl('60 · 최소 5자')) + '</span></label>' +
      '<input type="text" class="field" id="sosTitle" maxlength="60" autocomplete="off" placeholder="예: 펜던트에 SERVO-1430 알람이 계속 뜹니다"></div>' +
      '<div class="form-sec"><label class="lb" for="sosBody">증상 설명 <span class="hint">최소 20자</span></label>' +
      '<textarea class="field" id="sosBody" maxlength="500" placeholder="언제부터, 무엇을 했을 때, 어떤 증상인지 적어 주세요. 해 본 것은 함께 적으면 답이 빨라집니다."></textarea></div>' +
      '<div class="form-sec"><label class="lb" for="sosPhotoInput">📷 사진 <span class="hint">선택 · 가로 ' + PHOTO_W + 'px로 자동 축소</span></label>' +
      '<input type="file" id="sosPhotoInput" class="photo-input" accept="image/jpeg,image/png,image/webp" aria-label="현장 사진 첨부">' +
      '<div id="sosPhotoBox" class="photo-box"' + (photoOk(ui.sosPhoto) ? '' : ' hidden') + '>' + photoPreviewHtml(ui.sosPhoto, 'sos') + '</div></div>' +
      '<div id="sosErr" class="form-err" hidden></div>' +
      '<button class="btn block" type="submit">SOS 올리기</button>' +
      '<div class="small muted" style="margin-top:8px;line-height:1.5">링크·전화·메일은 넣을 수 없어요. 사진은 이 기기에만 저장됩니다.</div>' +
      '</form>';
    return html;
  }
  function viewSosDetail() {
    var p = findSos(ui.sosOpen);
    if (!p) return '';
    var r = roomOf(p.roomId);
    var adopted = (p.answers || []).filter(function (a) { return a.adopted; })[0];
    var html = '<div class="sheet-wrap" data-act="sos-close"><div class="sheet sos-sheet" data-stop="1">' +
      '<div class="sos-dtop"><span class="tag">' + esc(r.emoji) + ' ' + esc(r.name) + '</span>' +
      '<span class="tag ' + (p.status === 'solved' ? 'ok' : 'warn') + '">' + (p.status === 'solved' ? '해결' : '답변 대기') + '</span></div>' +
      '<h3>' + esc(p.title) + '</h3>' +
      '<div class="sub">' + (p.mine ? esc(i18nTpl('내가 올린 글')) : esc(i18nTpl(p.author))) + ' · ' + esc(i18nTpl(dayLabel(p.createdAt))) + '</div>' +
      '<p class="sos-body">' + esc(p.body) + '</p>' +
      (photoOk(p.photo) ? photoImg(p.photo, ' data-act="zoom-photo" data-sos="' + esc(p.id) + '"', 'in-sos') : '') +
      (adopted ? '<div class="sos-best"><b>✅ 채택된 베스트 답변</b><p>' + esc(adopted.body) + '</p><span>' + esc(i18nTpl(adopted.author)) + '</span></div>' : '') +
      '<div class="sos-anshead">' + esc(i18nTpl('답변 {n}개', { n: (p.answers || []).length })) + '</div>';
    if (!(p.answers || []).length) html += '<p class="small muted">아직 답변이 없어요. 이 분야를 아는 사람이면 답을 남겨 주세요.</p>';
    (p.answers || []).forEach(function (a) {
      html += '<div class="sos-ans' + (a.adopted ? ' adopted' : '') + '">' +
        '<div class="sos-anshead2"><b>' + (a.mine ? esc(i18nTpl('나')) : esc(i18nTpl(a.author))) + '</b>' +
        '<span>' + dayLabel(a.ts) + '</span>' +
        (a.adopted ? '<span class="tag ok">베스트</span>' : '') + '</div>' +
        '<p>' + esc(a.body) + '</p>' +
        (p.mine && !p.adoptedId && !a.mine
          ? '<button class="sos-adopt" data-act="sos-adopt" data-post="' + esc(p.id) + '" data-answer="' + esc(a.id) + '">' + esc(i18nTpl('이 답변 채택')) + '</button>'
          : '') +
        '</div>';
    });
    html += '<div class="sos-answerform"><label class="lb" for="sosAnswerBody">내 답변 <span class="hint">최소 10자</span></label>' +
      '<textarea class="field" id="sosAnswerBody" maxlength="400" placeholder="어디부터 확인하면 좋을지, 꼭 확인할 것을 적어 주세요."></textarea>' +
      '<div id="sosAnswerErr" class="form-err" hidden></div>' +
      '<button class="btn block" data-act="sos-answer-submit" data-post="' + esc(p.id) + '">' + esc(i18nTpl('답변 남기기')) + '</button></div>' +
      (DEMO && p.mine && !p.adoptedId
        ? '<button class="sim-btn" style="margin-top:10px" data-act="sos-sim-answer" data-post="' + esc(p.id) + '">' + esc(i18nTpl('데모: 다른 사람 답변 받기 (채택 연습)')) + '</button>'
        : '') +
      '<div class="acts" style="margin-top:10px"><button class="btn sec" data-act="sos-close">닫기</button></div>' +
      '<p class="small muted" style="margin-top:10px;line-height:1.5">해결된 답변은 나중에 검증을 거쳐 문제은행에 다시 들어갈 수 있어요.</p>' +
      '</div></div>';
    return html;
  }
  function sosSubmit() {
    var errEl = document.getElementById('sosErr');
    function fail(msg, field) {
      if (errEl) { errEl.hidden = false; errEl.textContent = msg; }
      if (field) { try { field.focus(); } catch (e) { } }
      toast(msg);
    }
    if (errEl) errEl.hidden = true;
    var day = todayKey();
    if (!state.sosDay || state.sosDay.d !== day) state.sosDay = { d: day, n: 0 };
    if (state.sosDay.n >= SOS_DAILY) return fail(i18nTpl('SOS 글은 하루 {n}건까지 올릴 수 있어요. 내일 다시 열립니다.', { n: SOS_DAILY }));
    var tEl = document.getElementById('sosTitle'), bEl = document.getElementById('sosBody');
    var title = clean(tEl ? tEl.value : ''), body = clean(bEl ? bEl.value : '');
    if (title.length < 5) return fail(i18nTpl('제목을 5자 이상 적어 주세요. ({n}자)', { n: title.length }), tEl);
    if (body.length < 20) return fail(i18nTpl('증상을 20자 이상 적어 주세요. ({n}자)', { n: body.length }), bEl);
    var risk = textRisk(title + ' ' + body);
    if (risk) return fail(textRiskMsg(risk), bEl);
    var dup = (state.sos || []).some(function (x) { return x.mine && normKey(x.title) === normKey(title); });
    if (dup) return fail(i18nTpl('같은 제목의 글을 이미 올렸어요. 다른 표현으로 적어 주세요.'), tEl);
    state.sos = state.sos || [];
    var post = {
      id: 'sos-' + Date.now(), roomId: ui.sosRoom || 'robot', title: title, body: body,
      photo: photoOk(ui.sosPhoto) ? ui.sosPhoto : '', author: MY_NICK, mine: true,
      createdAt: Date.now(), answers: [], adoptedId: '', status: 'open'
    };
    state.sos.unshift(post);
    state.sosDay.n += 1;
    state.sos = state.sos.slice(0, SOS_MAX);
    ui.sosPhoto = '';
    ui.sosWrite = false;
    save();
    render();
    toast(i18nTpl('SOS를 올렸어요. 답변이 달리면 이 글에서 확인할 수 있어요.'));
  }
  function sosAnswer(postId) {
    var p = findSos(postId);
    if (!p) return;
    var el = document.getElementById('sosAnswerBody');
    var errEl = document.getElementById('sosAnswerErr');
    var body = clean(el ? el.value : '');
    function fail(m) { if (errEl) { errEl.hidden = false; errEl.textContent = m; } toast(m); }
    if (body.length < 10) return fail(i18nTpl('답변을 10자 이상 적어 주세요. ({n}자)', { n: body.length }));
    var risk = textRisk(body);
    if (risk) return fail(textRiskMsg(risk));
    var day = todayKey();
    if (!state.sosAnsDay || state.sosAnsDay.d !== day) state.sosAnsDay = { d: day, n: 0 };
    if (state.sosAnsDay.n >= SOS_ANSWERS_DAILY) return fail(i18nTpl('답변은 하루 {n}개까지 남길 수 있어요. 내일 다시 열립니다.', { n: SOS_ANSWERS_DAILY }));
    p.answers = p.answers || [];
    if (p.answers.length >= SOS_ANSWERS_MAX) return fail(i18nTpl('이 글에는 답변이 가득 찼어요.'));
    if (p.answers.some(function (a) { return a.mine && normKey(a.body) === normKey(body); })) return fail(i18nTpl('같은 답변을 이미 올렸어요.'));
    p.answers.push({ id: 'sa-' + Date.now(), author: MY_NICK, body: body, ts: Date.now(), mine: true, adopted: false });
    state.sosAnsDay.n += 1;
    save();
    render();
    toast(i18nTpl('답변을 남겼어요. 글쓴이가 채택하면 베스트 답변이 됩니다.'));
  }
  function sosAdopt(postId, answerId) {
    var p = findSos(postId);
    if (!p) return;
    if (!p.mine) { toast(i18nTpl('글쓴이만 베스트 답변을 채택할 수 있어요.')); return; }
    if (p.adoptedId) { toast(i18nTpl('이미 베스트 답변을 채택했어요.')); return; }
    var a = (p.answers || []).filter(function (x) { return x.id === answerId; })[0];
    if (!a) return;
    if (a.mine) { toast(i18nTpl('내가 쓴 답변은 채택할 수 없어요.')); return; }
    a.adopted = true;
    p.adoptedId = a.id;
    p.status = 'solved';
    save();
    render();
    toast(i18nTpl('베스트 답변으로 채택했어요. {name}님의 해결 순서가 이 글의 답이 됩니다.', { name: i18nTpl(a.author || '답변자') }));
  }

  /* ---------- 이벤트 ---------- */
  /* 관리자 코드 입력창에서 Enter — 확인 버튼과 같은 동작 */
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter') return;
    var el = ev.target;
    if (el && el.id === 'memoInput') {
      ev.preventDefault();
      var mbtn = document.querySelector('[data-act="memo-save"]');
      if (mbtn) mbtn.click();
      return;
    }
    if (!el || el.id !== 'owner-code') return;
    ev.preventDefault();
    var btn = document.querySelector('[data-act="admin-submit"]');
    if (btn) btn.click();
  });

  /* 📦 백업 파일 선택 — 화면이 다시 그려져도 동작하도록 document에 맡는다 */
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el && el.id === 'backupFile') {
      handleBackupFile(el.files && el.files[0]);
    }
  });

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');

    /* 시트·도해·튜토리얼 바깥을 눌러 닫기 (내부 클릭은 무시)
       t가 data-stop 안쪽의 버튼이면 그 버튼 자신의 동작(취소 등)을 따른다.
       33일 차 — 일별 완주 결과 시트도 같이: 전에는 안내 글·줄을 누르면 시트가 닫혔다 */
    if ((act === 'sheet-close' || act === 'zoom-close' || act === 'daily-result-close') && !t.closest('[data-stop]') && ev.target.closest('[data-stop]')) return;

    switch (act) {
      case 'lang':
        ui.sheet = 'lang';
        renderOverlay();
        break;
      case 'set-lang':
        ui.sheet = null;
        renderOverlay();
        setLang(t.getAttribute('data-lang'), { toast: true });
        break;
      case 'admin-open':
        ui.admin = true;
        renderOverlay();
        break;
      case 'admin-close':
        ui.admin = false;
        renderOverlay();
        break;
      case 'admin-submit': {
        var codeBox = $('#owner-code');
        var codeVal = codeBox ? String(codeBox.value || '').trim() : '';
        if (!codeVal) { toast('관리자 코드를 입력해 주세요.'); break; }
        if (codeVal === OWNER_CODE) {
          ownerSet(true);
          ui.admin = false;
          ui.tut = null;
          ui.quiz = null; ui.sheet = null; ui.wsSheet = null;
          renderOverlay();
          render();
          toast('🔓 제작자 전체 열람 모드가 켜졌어요. 이 기기에서만 모든 잠금이 풀립니다.');
        } else {
          /* 틀린 코드 — 열리지 않는다. 어떤 값이 맞는지는 알려 주지 않는다. */
          toast('코드를 확인해 주세요.');
          if (codeBox) { codeBox.value = ''; codeBox.focus(); }
        }
        break;
      }
      case 'tab':
        ui.tab = t.getAttribute('data-tab');
        ui.roomId = null;
        ui.sosOpen = null;
        ui.wsSheet = null;
        ui.nbDay = null;
        ui.wkDay = null;
        ui.dailyResult = null;   /* 완주 결과 시트에서 바로 탭으로 이동할 때 */
        $('#screen').scrollTop = 0;
        render();
        break;
      case 'go-points':
        ui.tab = 'points'; ui.roomId = null; $('#screen').scrollTop = 0; render();
        break;
      case 'owner-off':
        /* 제작자 전체 열람 끄기 — 열려 있던 화면도 바로 일반 사용자 상태로 다시 그린다 */
        ownerSet(false);
        ui.quiz = null; ui.sheet = null; ui.wsSheet = null; ui.reader = null;
        renderOverlay();
        render();
        toast('제작자 전체 열람을 꼈어요. 일반 사용자 화면으로 돌아갑니다.');
        break;
      case 'go-add':
        ui.tab = 'add'; ui.roomId = null; $('#screen').scrollTop = 0; render();
        break;
      case 'open-room':
        ui.tab = 'rooms';
        ui.roomId = t.getAttribute('data-room');
        ui.rankOpen = false;
        $('#screen').scrollTop = 0;
        render();
        break;
      case 'room-cat':
        ui.roomCat = t.getAttribute('data-cat') || 'all';
        render();
        break;
      case 'room-search-clear':
        ui.roomQuery = '';
        render();
        break;
      case 'room-filter-reset':
        ui.roomCat = 'all';
        ui.roomQuery = '';
        render();
        break;
      case 'room-back':
        ui.tab = 'rooms'; ui.roomId = null; ui.wsSheet = null; $('#screen').scrollTop = 0; render();
        break;
      case 'quiz':
        ui.study = null;
        openQuiz(t.getAttribute('data-pid'));
        break;
      case 'open-study':
        openStudy();
        break;
      case 'study-room':
        openStudyRoom(t.getAttribute('data-room') || '');
        break;
      case 'week-share':
        (function () {
          var wt = weekShareText();
          if (!wt) { toast('이번 주 기록이 아직 없어요. 3문제만 풀면 리포트가 열립니다.'); return; }
          copyText(wt).then(function (ok) {
            toast(ok ? '이번 주 리포트를 복사했어요. 단톡방에 붙여넣으세요.' : '복사가 막혔어요. 화면을 잠시 눌러 직접 복사해 주세요.');
          });
        })();
        break;
      case 'open-flash':
        openFlash('all');
        break;
      case 'flash-close':
        closeFlash();
        break;
      case 'flash-flip':
      case 'flash-open':
        flashFlip();
        break;
      case 'flash-next':
        flashStep(1);
        break;
      case 'flash-prev':
        flashStep(-1);
        break;
      case 'flash-cat':
        openFlash(t.getAttribute('data-cat') || 'all');
        break;
      case 'bookmark':
        toggleBookmark(t.getAttribute('data-pid'));
        break;
      case 'text-size':
        toggleTextBig();
        break;
      case 'open-notebook':
        ui.tab = 'notebook';
        ui.roomId = null;
        ui.nbTab = 'save';
        ui.nbQuery = '';
        ui.nbDay = null;
        $('#screen').scrollTop = 0;
        render();
        break;
      /* 📊 지식 지도 → 오답 노트: 지도의 '틀린 적'에서 바로 그 목록으로 들어간다(45일 차) */
      case 'km-wrong':
        ui.tab = 'notebook';
        ui.roomId = null;
        ui.nbTab = 'wrong';
        ui.nbQuery = '';
        ui.nbDay = null;
        $('#screen').scrollTop = 0;
        render();
        break;
      case 'nb-tab':
        ui.nbTab = t.getAttribute('data-nbtab') === 'wrong' ? 'wrong' : 'save';
        ui.nbQuery = '';
        ui.nbDay = null;
        render();
        break;
      case 'nb-day': {
        var nbDay = parseInt(t.getAttribute('data-days'), 10);
        if (!isFinite(nbDay) || nbDay < 0 || nbDay > 366) break;
        ui.nbTab = 'wrong';
        ui.nbDay = (ui.nbDay === nbDay) ? null : nbDay;
        render();
        break;
      }
      case 'nb-day-clear':
        ui.nbDay = null;
        render();
        break;
      case 'nb-search-clear':
        ui.nbQuery = '';
        render();
        break;
      case 'memo-save': {
        var memoPid = t.getAttribute('data-pid') || '';
        var memoInp = document.getElementById('memoInput');
        saveMemo(memoPid, memoInp ? memoInp.value : '');
        break;
      }
      case 'memo-clear':
        clearMemo(t.getAttribute('data-pid') || '');
        break;
      case 'undo': {
        /* 40일 차 — 방금 한 동작(메모 삭제·덮어쓰기·수첩 빼기)을 한 번만 되돌린다 */
        ev.preventDefault();
        var undoFn = undoCtx ? undoCtx.fn : null;
        undoCtx = null;
        var utoast = t.closest ? t.closest('.toast') : null;
        if (utoast) utoast.remove();
        if (typeof undoFn === 'function') undoFn();
        break;
      }
      case 'open-me':
      case 'open-tier':
        ui.tab = 'tier';
        ui.roomId = null;
        ui.wkDay = null;
        $('#screen').scrollTop = 0;
        render();
        break;
      case 'wk-day': {
        /* 📈 주간 리포트의 날짜 막대 → 그날 푼 문제 펼치기(메모리 전용, 저장 안 함) */
        var wkey = t.getAttribute('data-key') || '';
        ui.wkDay = (wkey && ui.wkDay !== wkey) ? wkey : null;
        render();
        break;
      }
      case 'wk-open': {
        /* 그날 푼 문제 줄 → 정답·해설 다시 보기(이미 푼 문제는 재열람 모드 — 적립·기록 그대로) */
        var wpid = t.getAttribute('data-pid') || '';
        var wp = wpid ? findProblem(wpid) : null;
        if (!wp || isHidden(wp) || isModHidden(wp)) { toast(i18nTpl('이 문제는 지금 공개되지 않아요.')); break; }
        openQuiz(wpid);
        break;
      }
      case 'tier-place':
        startTierQuiz('place');
        break;
      case 'tier-bo3':
        startTierQuiz('bo3');
        break;
      case 'tier-answer':
        tierAnswer(parseInt(t.getAttribute('data-idx'), 10), false);
        break;
      case 'tier-next':
        tierNext();
        break;
      case 'tier-quit':
        tierQuit();
        break;
      case 'tier-result-close':
        ui.tierResult = null;
        renderOverlay();
        break;
      case 'tier-weak-room':
        /* 49일 차 — 배치고사 결과의 약점 분야 방으로 바로 이동(결과 시트는 닫는다) */
        ui.tierResult = null;
        ui.tab = 'rooms';
        ui.roomId = t.getAttribute('data-room') || null;
        ui.rankOpen = false;
        $('#screen').scrollTop = 0;
        render();
        break;
      case 'tier-share':
        copyText(tierShareText()).then(function (ok) {
          toast(ok ? '자랑 문구를 복사했어요. 단톡방에 붙여넣으세요.' : '복사가 막혔어요. 주소를 길게 눌러 복사해 주세요.');
        });
        break;
      case 'duel-create':
        startDuelCreate();
        break;
      case 'duel-accept':
        acceptDuelIntro();
        break;
      case 'duel-answer':
        duelAnswer(parseInt(t.getAttribute('data-idx'), 10), false);
        break;
      case 'duel-next':
        duelNext();
        break;
      case 'duel-quit':
        duelQuit();
        break;
      case 'duel-copy':
        copyDuel();
        break;
      case 'duel-share':
        shareDuel();
        break;
      case 'duel-result-close':
        ui.duelResult = null;
        renderOverlay();
        break;
      case 'duel-intro-close':
        ui.duelIntro = null;
        renderOverlay();
        break;
      case 'open-sos':
        ui.tab = 'sos';
        ui.roomId = null;
        $('#screen').scrollTop = 0;
        render();
        break;
      case 'open-workshop':
        ui.tab = 'workshop';
        ui.roomId = null;
        ui.wsSheet = null;
        $('#screen').scrollTop = 0;
        render();
        break;
      case 'ws-line': {
        var lid = wsLineOk(t.getAttribute('data-line'));
        if (lid === wsLineDef().id) break;
        wsState().line = lid;
        WS3.view = 'full';
        save();
        render();
        break;
      }
      case 'ws-mode': {
        var wm = t.getAttribute('data-mode');
        WS3.mode = (wm === 'alarm' || wm === 'teach') ? wm : 'auto';
        if (WS3.ctl) ws3HudSave();
        ws3Hud();
        break;
      }
      case 'ws-view': {
        WS3.view = t.getAttribute('data-view') || 'full';
        if (WS3.ctl) WS3.ctl.view(WS3.view);
        ws3Hud();
        break;
      }
      case 'ws-reset':
        WS3.view = 'full';
        if (WS3.ctl) WS3.ctl.reset();
        ws3Hud();
        break;
      case 'ws-zoom':
        if (WS3.ctl) WS3.ctl.zoom(t.getAttribute('data-dir') === 'in' ? 0.8 : 1.25);
        break;
      case 'ws-big': {
        /* 3D 무대를 화면 가득 펼쳐 본다 — 펜스·지게차·판넬 픽업을 크게 확인 */
        var stg = document.querySelector('.ws3-stage');
        if (!stg) break;
        var bigOn = stg.classList.toggle('big');
        document.body.classList.toggle('ws3-big', bigOn);
        if (WS3.ctl) setTimeout(function () { try { WS3.ctl.resize(); } catch (e) { } }, 60);
        break;
      }
      case 'ws-tip-close': {
        var tip = document.getElementById('ws3-tip');
        if (tip) tip.hidden = true;
        break;
      }
      case 'ws-pick': {
        var pit = wsItem(t.getAttribute('data-item'));
        if (!pit) break;
        var pst = wsCondState(pit.cond);
        if (!pst.on) {
          toast(wsCondText(pit.cond) + (pst.need ? ' (지금 ' + pst.now + '/' + pst.need + ')' : ''));
          break;
        }
        if (wsEquippedId(pit.slot) === pit.id) {
          delete wsState().gear[pit.slot];
          save(); render();
          toast(i18nTpl('{a}{j} 치워 두었어요.', { a: wsItemName(pit), j: isKO() ? wsJosa(wsItemKo(pit)) : '' }));
          break;
        }
        wsState().gear[pit.slot] = pit.id;
        save(); render(); wsReveal(pit.slot);
        toast(i18nTpl('{a}{j} {b}에 놓았어요.', {
          a: wsItemName(pit), j: isKO() ? wsJosa(wsItemKo(pit)) : '',
          b: wsSlotLabel(wsSlot(pit.slot))
        }));
        break;
      }
      case 'ws-chap': {
        var cid = t.getAttribute('data-chap'), cdef = null, ci3;
        for (ci3 = 0; ci3 < WS_CHAPS.length; ci3++) if (WS_CHAPS[ci3].id === cid) cdef = WS_CHAPS[ci3];
        if (!cdef) break;
        var cst = wsChapOn(cdef);
        if (!cst.on) {
          toast(i18nTpl('{n}문제를 풀면 열려요', { n: cst.need }) + ' (지금 ' + cst.now + '/' + cst.need + ')');
          break;
        }
        wsState().chapter = cdef.id;
        WS3.view = 'full';
        WS3.trouble = null; WS3.trWin = false; WS3.trWrong = null;
        save();
        render();
        break;
      }
      case 'ws-zone': {
        var zid2 = t.getAttribute('data-zone'), vk = t.getAttribute('data-view') || 'z1';
        if (wsLineDef().id === 'car') {
          var chid = zid2 === 'paint' ? 'paint' : (zid2 === 'asm' ? 'asm' : 'body');
          var cdef2 = null, ci4;
          for (ci4 = 0; ci4 < WS_CHAPS.length; ci4++) if (WS_CHAPS[ci4].id === chid) cdef2 = WS_CHAPS[ci4];
          var cst2 = wsChapOn(cdef2);
          if (!cst2.on) {
            toast(i18nTpl('{n}문제를 풀면 열려요', { n: cst2.need }) + ' (지금 ' + cst2.now + '/' + cst2.need + ')');
            break;
          }
          wsState().chapter = chid;
          WS3.view = chid === 'body' ? 'z1' : 'z2';
          save();
          render();
        } else {
          WS3.view = vk;
          if (WS3.ctl) WS3.ctl.view(vk);
          ws3Hud();
        }
        break;
      }
      case 'ws-look-robot': {
        var tid = t.getAttribute('data-theme'), tdef = null, ti2;
        for (ti2 = 0; ti2 < WS_ROBOT_THEMES.length; ti2++) if (WS_ROBOT_THEMES[ti2].id === tid) tdef = WS_ROBOT_THEMES[ti2];
        if (!tdef) break;
        var tst = wsCondState(tdef.cond);
        if (!tst.on) {
          toast(i18nTpl('{n}문제를 풀면 열려요', { n: tst.need }) + ' (지금 ' + tst.now + '/' + tst.need + ')');
          break;
        }
        wsLook().robot = tdef.id;
        save();
        render();
        toast(i18nTpl('로봇 도색을 {a}(으)로 바꿨어요.', { a: i18nTpl(tdef.name, {}) }));
        break;
      }
      case 'ws-look-env': {
        var eid = t.getAttribute('data-env'), edef = null, ei;
        for (ei = 0; ei < WS_ENVS.length; ei++) if (WS_ENVS[ei].id === eid) edef = WS_ENVS[ei];
        if (!edef) break;
        var est2 = wsCondState(edef.cond);
        if (!est2.on) {
          toast(i18nTpl('{n}문제를 풀면 열려요', { n: est2.need }) + ' (지금 ' + est2.now + '/' + est2.need + ')');
          break;
        }
        wsLook().env = edef.id;
        save();
        render();
        break;
      }
      case 'ws-walk':
        ws3Walk(!WS3.walk);
        break;
      case 'ws-near-check': {
        var nc = WS3.near;
        if (!nc) { toast(i18nTpl('점검할 공정에 더 가까이 가 주세요.', {})); break; }
        if (WS3.ctl && WS3.ctl.trouble) WS3.ctl.trouble(nc.id);
        toast(i18nTpl('{a} 점검 — 로봇·클램프·안돈을 살펴보세요.', { a: nc.name }));
        setTimeout(function () { try { if (WS3.ctl) WS3.ctl.clearTrouble(); } catch (e) { } }, 6000);
        break;
      }
      case 'ws-near-alarm': {
        var nc2 = WS3.near;
        if (!nc2) { toast(i18nTpl('알람을 낼 공정에 더 가까이 가 주세요.', {})); break; }
        wsTroubleStart(true, nc2.id);
        wsTroubleOpen();
        break;
      }
      case 'ws-trouble':
        wsTroubleStart(true);
        wsTroubleOpen();
        break;
      case 'ws-trouble-open':
        wsTroubleOpen();
        break;
      case 'ws-tr-answer': {
        var T2 = WS3.trouble;
        if (!T2 || !T2.q || WS3.trWin) break;
        var ai = parseInt(t.getAttribute('data-i'), 10);
        if (ai === T2.q.answer) {
          WS3.trWin = true; WS3.trWrong = null;
          WS3.trFixed = true;
          wsState().fixes = Math.min(9999, (wsState().fixes || 0) + 1);
          if (WS3.ctl) WS3.ctl.clearTrouble();
          save();
          ws3Hud();
        } else {
          WS3.trWrong = ai;
        }
        renderOverlay();
        break;
      }
      case 'ws-tr-again': {
        var cellId = WS3.trouble && WS3.trouble.cell;
        WS3.trWrong = null; WS3.trWin = false;
        if (cellId && WS3.ctl) {
          var cells2 = [];
          try { cells2 = WS3.ctl.cells() || []; } catch (e) { cells2 = []; }
          var cel2 = null, ci5;
          for (ci5 = 0; ci5 < cells2.length; ci5++) if (cells2[ci5].id === cellId) cel2 = cells2[ci5];
          WS3.trouble = { cell: cellId, name: cel2 ? cel2.name : (WS3.trouble && WS3.trouble.name) || '', q: wsTroublePick(cel2) };
        }
        renderOverlay();
        break;
      }
      case 'ws-tr-close':
        /* 배경(시트 바깥)을 눌렀을 때만 닫는다 — 시트 안쪽 클릭은 그대로 둔다 */
        if (t.classList.contains('sheet-wrap') && ev.target.closest('[data-stop]')) break;
        ui.wsTrouble = 0;
        if (WS3.trWin) WS3.trouble = null;
        WS3.trWin = false; WS3.trWrong = null;
        renderOverlay();
        break;
      case 'ws-build': {
        var nl = WS_BIW_LINES[wsBuilt()];
        if (!nl) break;
        var nst = wsBiwCondOn(nl);
        if (!nst.on) {
          toast(i18nTpl('{n}문제를 풀면 설치할 수 있어요', { n: nst.need }) + ' (지금 ' + nst.now + '/' + nst.need + ')');
          break;
        }
        wsState().built = Math.min(5, wsBuilt() + 1);
        save();
        render();
        toast(i18nTpl('{a} 설치 완료 · 로봇 {b}대 투입', { a: i18nTpl(nl.name, {}), b: nl.robots }));
        break;
      }
      case 'ws-fill': {
        var filled = 0;
        WS_SLOTS.forEach(function (s2) {
          var best = null;
          WS_ITEMS.forEach(function (x) {
            if (x.slot !== s2.id || !wsCondState(x.cond).on) return;
            if (!best || WS_GRADE_ORDER.indexOf(x.grade) > WS_GRADE_ORDER.indexOf(best.grade)) best = x;
          });
          if (best) { wsState().gear[s2.id] = best.id; filled++; }
        });
        save(); render();
        toast(filled ? i18nTpl('모은 설비 {n}종을 한 번에 놓았어요.', { n: filled }) : i18nTpl('아직 놓을 수 있는 설비가 없어요.', {}));
        break;
      }
      case 'ws-clear-all':
        wsState().gear = {};
        save(); render();
        toast(i18nTpl('공장을 비웠어요.', {}));
        break;
      case 'ws-slot':
        wsOpenSheet(t.getAttribute('data-slot'));
        break;
      case 'ws-equip': {
        var eit = wsItem(t.getAttribute('data-item'));
        if (!eit) break;
        var est = wsCondState(eit.cond);
        if (!est.on) {
          toast(wsCondText(eit.cond) + (est.need ? ' (지금 ' + est.now + '/' + est.need + ')' : ''));
          break;
        }
        wsState().gear[eit.slot] = eit.id;
        ui.wsSheet = null;
        save(); render(); wsReveal(eit.slot);
        toast(i18nTpl('{a}{j} 놓았어요.', { a: wsItemName(eit), j: isKO() ? wsJosa(wsItemKo(eit)) : '' }));
        break;
      }
      case 'ws-clear':
        delete wsState().gear[t.getAttribute('data-slot')];
        ui.wsSheet = null;
        save(); render();
        toast(i18nTpl('자리를 비웠어요.', {}));
        break;
      case 'ws-sheet-close':
        /* 캔버스를 탭한 손가락이 같은 위치의 시트 배경을 다시 눌러 바로 닫히는 것을 막는다 */
        if (Date.now() - (ui.wsSheetAt || 0) < 450) break;
        ui.wsSheet = null;
        renderOverlay();
        break;
      case 'sos-write':
        ui.sosWrite = !ui.sosWrite;
        render();
        break;
      case 'sos-room':
        ui.sosRoom = t.getAttribute('data-room') || 'robot';
        [].forEach.call(document.querySelectorAll('#sosRooms .chip'), function (c) {
          c.classList.toggle('on', c.getAttribute('data-room') === ui.sosRoom);
        });
        break;
      case 'sos-open':
        ui.sosOpen = t.getAttribute('data-id');
        renderOverlay();
        break;
      case 'sos-close':
        ui.sosOpen = null;
        renderOverlay();
        break;
      case 'sos-answer-submit':
        sosAnswer(t.getAttribute('data-post'));
        break;
      case 'sos-adopt':
        sosAdopt(t.getAttribute('data-post'), t.getAttribute('data-answer'));
        break;
      case 'sos-sim-answer': {
        var sp2 = findSos(t.getAttribute('data-post'));
        if (!sp2) break;
        sp2.answers = sp2.answers || [];
        sp2.answers.push({
          id: 'sa-sim-' + Date.now(), author: '전기 15년차',
          body: '2차 측을 분리한 상태에서 차단기를 올려 보세요. 그래도 떨어지면 차단기 고장이고, 안 떨어지면 부하 측 누전입니다. 메거로 절연저항을 재고 분기별로 하나씩 올려 원인 회로를 좁힙니다.',
          ts: Date.now(), mine: false, adopted: false
        });
        save();
        render();
        toast(i18nTpl('데모: 다른 사용자의 답변이 달렸어요. 아래에서 채택해 보세요.'));
        break;
      }
      case 'study-next':
        studyNext();
        break;
      case 'review':
        openReview(t.getAttribute('data-pid'));
        break;
      case 'retry':
        openRetry(t.getAttribute('data-pid'));
        break;
      case 'retry-next':
        retryNext();
        break;
      case 'retry-end':
        finishRetry();
        break;
      case 'daily-retry':
        startDailyRetry();
        break;
      case 'nb-retry':
        startNotebookRetry(t.getAttribute('data-pid') || '');
        break;
      case 'nb-retry-found':
        startFoundRetry();
        break;
      case 'review-all-waiting':
        /* 예약 대기 문항은 아직 시간이 안 된 것 — 눌러도 예약 화면(없음) 대신 안내만 한다 */
        toast('예약된 복습은 잊을 때쯤 자동으로 나옵니다. 오늘 틀린 문제는 내일, 맞힌 문제는 사흘 뒤예요.');
        break;
      case 'open-daily':
        openDaily();
        break;
      case 'daily-next':
        dailyNext();
        break;
      case 'review-end':
        clearInterval(quizTimer);
        ui.quiz = null;
        ui.tab = 'ebook';
        ui.roomId = null;
        $('#screen').scrollTop = 0;
        render();
        break;
      case 'reveal-challenge':
        revealChallenge();
        break;
      case 'quiz-close':
        clearInterval(quizTimer);
        ui.quiz = null;
        ui.daily = null;
        ui.study = null;
        /* 다시 풀기 중에 나가면: 오늘의 세트에서 시작했으면 완주 결과 시트로 돌아간다 */
        if (ui.retry && ui.retry.from === 'daily' && ui.retry.sheet) ui.dailyResult = ui.retry.sheet;
        ui.retry = null;
        render();
        break;
      case 'answer':
        answerQuiz(parseInt(t.getAttribute('data-idx'), 10), false);
        break;
      case 'useful':
        markUseful(t.getAttribute('data-pid'));
        break;
      case 'share':
        shareProblem(t.getAttribute('data-pid'));
        break;
      case 'challenge-copy':
        copyChallenge(t.getAttribute('data-pid') || '');
        break;
      case 'demo-on':
        try { location.href = location.pathname + '?demo=1'; } catch (e) { }
        break;
      case 'demo-off':
        try { location.href = location.pathname; } catch (e) { }
        break;
      case 'report':
        openReportSheet(t.getAttribute('data-pid'));
        break;
      case 'supplement':
        openReportSheet(t.getAttribute('data-pid'), 'context');
        break;
      case 'report-reason':
        ui.reportReason = t.getAttribute('data-code') || '';
        renderOverlay();
        break;
      case 'report-submit':
        if (ui.reportPid) reportProblem(ui.reportPid, ui.reportReason);
        break;
      case 'notice-close':
        ev.stopPropagation();
        (state.notices || []).forEach(function (n) { n.read = true; });
        save(); render();
        break;
      case 'streak-sim': {
        var a0 = state.attend;
        var y = new Date(Date.now() - 24 * HOUR);
        a0.last = y.getFullYear() + '-' + pad(y.getMonth() + 1) + '-' + pad(y.getDate());
        a0.days = 6;
        a0.lastTs = Date.now() - 24 * HOUR;
        save();
        var got = ensureAttendance();
        render();
        toast(got ? '7일 연속 달성! 유료 챕터 24시간 열람권 1장을 받았어요.' : '출석일을 7일로 맞췄어요.');
        break;
      }
      case 'defense-sim':
        simulateDefense();
        break;
      case 'useful-sim':
        simulateUseful();
        break;
      case 'review-sim':
        simulateApprove();
        break;
      case 'exchange-500':
        exchangePass500();
        break;
      case 'use-pass': {
        var rid = t.getAttribute('data-room');
        if (!state.attend || !state.attend.passes) { toast('사용할 무료 열람권이 없어요.'); break; }
        state.attend.passes -= 1;
        state.passes24 = state.passes24 || {};
        state.passes24[rid] = Date.now() + 24 * HOUR;
        save(); render();
        toast('24시간 열람권을 사용했어요. 내일 이맘때 다시 잠깁니다.');
        break;
      }
      case 'rank-open':
        ui.rankOpen = !ui.rankOpen;
        render();
        break;
      case 'rank-kind':
        ui.rankKind = t.getAttribute('data-kind');
        render();
        break;
      case 'simulate48':
        simulate48(t.getAttribute('data-room'));
        break;
      case 'open-reader':
        ui.reader = true;
        ui.readerJump = null;
        ui.readerDeep = false;
        ui.readerResume = !!t.getAttribute('data-resume');
        (function () {
          var c = readResumeChapter();
          var first = bookChapters()[0];
          readerOpenEvent(ui.readerResume && c ? c.room.id : (first ? first.room.id : ''), ui.readerResume ? 'resume' : 'cover', ui.readerResume);
        })();
        renderOverlay();
        break;
      case 'open-chapter':
        ui.reader = true;
        ui.readerJump = t.getAttribute('data-room') || null;
        ui.readerDeep = !!t.getAttribute('data-deep');
        ui.readerResume = false;
        readerOpenEvent(ui.readerJump || '', 'toc', false);
        renderOverlay();
        break;
      /* 📕 결과 화면의 심화 맛보기 — 잠금 챕터로 바로 이동해 진짜 1문항만 보여 준다.
         풀이 중이던 퀴즈·세트 상태는 닫고, 열람권·소장이 없으면 잠금 화면(맛보기 1문항)이
         그대로 뜬다. upgrade_click은 서버 허용 목록에 이미 있는 이벤트다. */
      case 'deep-preview': {
        var dpr = t.getAttribute('data-room') || '';
        if (!findRoom(dpr)) break;
        deepUpgradeEvent(dpr, 'quiz_result');
        clearInterval(quizTimer);
        ui.quiz = null; ui.daily = null; ui.study = null;
        ui.reader = true;
        ui.readerJump = dpr;
        ui.readerDeep = true;
        ui.readerResume = false;
        readerOpenEvent(dpr, 'quiz_result', false);
        renderOverlay();
        break;
      }
      case 'reader-jump':
        readerGo(t.getAttribute('data-room'));
        break;
      case 'reader-toc': {
        var rsc = document.querySelector('.reader-scroll');
        if (rsc) rsc.scrollTo({ top: 0, behavior: 'auto' });
        break;
      }
      /* 📖 50일 차 — 전자책 장 끝 '이 분야 문제 풀기'. 읽던 자리를 남기고 독서 화면을 닫아
         그 분야 방을 연다. 아는 방 id일 때만 움직이고(모르면 아무 일도 없음), 적립·권한은 그대로. */
      case 'reader-quiz': {
        var rqId = t.getAttribute('data-room') || '';
        if (!findRoom(rqId)) break;
        (function () {
          var rqSc = document.querySelector('.reader-scroll');
          if (rqSc && state.read.last && state.read.last.room) readMark(state.read.last.room, rqSc.scrollTop);
        })();
        ui.reader = null;
        ui.readerResume = false;
        ui.tab = 'rooms';
        ui.roomId = rqId;
        ui.rankOpen = false;
        save();
        $('#screen').scrollTop = 0;
        render();
        break;
      }
      case 'book-cat':
        ui.bookCat = t.getAttribute('data-cat') || 'all';
        patchBookList();
        break;
      case 'book-search-clear':
        ui.bookQuery = '';
        render();
        break;
      case 'book-filter-reset':
        ui.bookCat = 'all';
        ui.bookQuery = '';
        render();
        break;
      case 'close-reader':
        (function () {
          var rsc = document.querySelector('.reader-scroll');
          if (rsc && state.read.last && state.read.last.room) readMark(state.read.last.room, rsc.scrollTop);
        })();
        ui.reader = null;
        ui.readerResume = false;
        save();
        render();
        break;
      case 'buy':
        buyRoom(t.getAttribute('data-room'));
        break;
      case 'buy-1h':
        buyPassBundle();
        break;
      case 'paydone-upgrade':
        ui.sheet = null;
        cloudEvent('upgrade_click', { meta: { price: upgradePrice() } });
        buyRoom(null);
        break;
      case 'use-1h':
        useShort(t.getAttribute('data-room'));
        break;
      case 'daily-deep':
        openDailyDeep();
        break;
      case 'daily-result-close':
        ui.dailyResult = null;
        renderOverlay();
        break;
      case 'daily-row': {
        /* 완주 결과의 문제 줄 → 그 문제의 정답·해설을 다시 본다. 이미 푼 문제라 적립·기록은 그대로. */
        var rowPid = t.getAttribute('data-pid') || '';
        var rowP = rowPid ? findProblem(rowPid) : null;
        if (!rowP || !state.solved[rowPid] || isHidden(rowP)) { toast(i18nTpl('이 문제는 지금 공개되지 않아요.')); break; }
        ui.dailyResult = null;
        openQuiz(rowPid);
        break;
      }
      case 'daily-swap':
        dailySwapSet();
        break;
      case 'daily-more':
        /* 완주 결과에서 끝내지 않고 무료로 한 문제 더 — Mimo 리뷰의 '한도에 막힌 화면' 반대. */
        ui.dailyResult = null;
        renderOverlay();
        openStudy();
        break;
      case 'pass-sheet':
        ui.passRoom = t.getAttribute('data-room') || '';
        ui.sheet = 'pass';
        renderOverlay();
        cloudEvent('upgrade_click', { meta: { price: PASS_PRICE, from: 'chapter', room: ui.passRoom } });
        break;
      case 'pass-buy-bundle':
        ui.passRoom = t.getAttribute('data-room') || '';
        buyPassBundle();
        break;
      case 'pass-buy-refill':
        ui.passRoom = t.getAttribute('data-room') || '';
        buyRefill();
        break;
      case 'pass-buy-paid': {
        var paidRoom = t.getAttribute('data-room') || '';
        ui.sheet = null;
        cloudEvent('upgrade_click', { meta: { price: upgradePrice(), from: 'pass_sheet' } });
        buyRoom(null);
        break;
      }
      case 'ord-open':
        ui.sheet = 'orders';
        renderOverlay();
        break;
      case 'backup-export':
        exportBackup();
        break;
      case 'backup-import': {
        var bkFile = $('#backupFile');
        if (!bkFile) { toast(i18nTpl('백업 파일을 읽지 못했어요')); break; }
        bkFile.value = '';
        bkFile.click();
        break;
      }
      case 'backup-confirm':
        applyBackup();
        break;
      case 'ord-copy':
        copyText(ordersText()).then(function (ok) {
          toast(ok ? '영수증을 복사했어요. 메모나 카톡에 붙여넣어 두세요.' : '복사가 막혔어요. 화면을 캡처해 주세요.');
        });
        break;
      case 'use-pass-from-sheet': {
        var freeRoom = t.getAttribute('data-room') || '';
        if (!state.attend || !state.attend.passes) { toast('사용할 무료 열람권이 없어요.'); break; }
        state.attend.passes -= 1;
        state.passes24 = state.passes24 || {};
        state.passes24[freeRoom] = Date.now() + 24 * HOUR;
        save();
        openDeep(freeRoom);
        toast('24시간 열람권을 사용했어요. 내일 이맘때 다시 잠깁니다.');
        break;
      }
      case 'withdraw':
        if (state.points < MIN_WITHDRAW) { toast('최소 ' + fmtNum(MIN_WITHDRAW) + 'P부터 출금할 수 있어요.'); break; }
        state._wAmt = Math.min(state.points, MIN_WITHDRAW);
        ui.sheet = 'withdraw';
        renderOverlay();
        break;
      case 'w-amt':
        state._wAmt = parseInt(t.getAttribute('data-v'), 10);
        renderOverlay();
        break;
      case 'w-confirm': {
        var v = parseInt(t.getAttribute('data-v'), 10);
        if (!v || v < MIN_WITHDRAW || v > state.points) { toast('출금 가능한 금액이 아니에요.'); break; }
        state.points -= v;
        addLedger('출금 신청 (시뮬레이션)', -v, 'withdraw');
        ui.sheet = null;
        save();
        render();
        toast(fmtNum(v) + 'P 출금을 신청했어요. (시뮬레이션)');
        break;
      }
      case 'sheet-close':
        if (ui.sheet === 'backup') ui.backup = null;
        ui.sheet = null;
        renderOverlay();
        break;
      case 'tut-open':
        ui.tut = 0;
        renderOverlay();
        break;
      case 'tut-next':
        ui.tut = Math.min(TUT_SLIDES.length - 1, (ui.tut | 0) + 1);
        renderOverlay();
        break;
      case 'tut-prev':
        ui.tut = Math.max(0, (ui.tut | 0) - 1);
        renderOverlay();
        break;
      case 'tut-close':
        markTutSeen();
        ui.tut = null;
        renderOverlay();
        break;
      case 'zoom-img': {
        var src = t.getAttribute('data-src') || '';
        if (!imgOk(src)) { toast('도해를 열 수 없어요.'); break; }
        ui.zoom = { src: src, cap: t.getAttribute('data-cap') || '' };
        renderOverlay();
        break;
      }
      case 'zoom-close':
      case 'zoom-x':
        ui.zoom = null;
        renderOverlay();
        break;
      case 'zoom-toggle': {
        var zinner = t.closest('.zoom-inner');
        if (zinner) zinner.classList.toggle('big');
        break;
      }
      case 'pick-room':
        ui.addRoom = t.getAttribute('data-room');
        [].forEach.call(document.querySelectorAll('#roomChips .chip'), function (c) {
          c.classList.toggle('on', c.getAttribute('data-room') === ui.addRoom);
        });
        break;
      case 'photo-remove': {
        var which = t.getAttribute('data-which') === 'sos' ? 'sos' : 'add';
        if (which === 'sos') ui.sosPhoto = ''; else ui.addPhoto = '';
        paintPhotoBox(which);
        break;
      }
      case 'zoom-photo': {
        var src = '';
        var pid = t.getAttribute('data-pid');
        var pp = pid ? findProblem(pid) : null;
        if (pp) src = pp.photo || '';
        if (!src) {
          var sosId = t.getAttribute('data-sos');
          var post = (state.sos || []).filter(function (x) { return x.id === sosId; })[0];
          if (post) src = post.photo || '';
        }
        if (!photoOk(src)) { toast('사진을 열 수 없어요.'); break; }
        ui.zoom = { src: src, cap: '현장 사진', photo: true };
        renderOverlay();
        break;
      }
      case 'pick-answer':
        ui.correct = parseInt(t.getAttribute('data-idx'), 10);
        [].forEach.call(document.querySelectorAll('#optRows .opt-row'), function (row) {
          var on = parseInt(row.getAttribute('data-idx'), 10) === ui.correct;
          row.classList.toggle('on', on);
          row.querySelector('.pick').textContent = on ? '정답 ✓' : '정답';
        });
        break;
      case 'reset':
        if (confirm('데모 데이터를 처음 상태로 되돌릴까요?')) {
          clearStore();
          state = seedState();
          ui.tab = 'rooms'; ui.roomId = null; ui.quiz = null; ui.reader = null;
          ensureAttendance();
          save();
          render();
          toast('데모 데이터를 초기화했어요.');
        }
        break;
      default:
        break;
    }
  });

  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'roomSearch') {
      ui.roomQuery = ev.target.value;
      patchRoomList();
    }
    if (ev.target.id === 'bookSearch') {
      ui.bookQuery = ev.target.value;
      patchBookList();
    }
    if (ev.target.id === 'nbSearch') {
      ui.nbQuery = ev.target.value;
      patchNotebookList();
    }
    if (ev.target.id === 'reportNote') {
      ui.reportNote = ev.target.value;
    }
    if (ev.target.id === 'f-q') {
      var n = ev.target.value.trim().length;
      var el = document.getElementById('qHint');
      if (el) { el.textContent = i18nTpl('{n}자 · 최소 10자', { n: n }); el.style.color = n >= 10 ? '#0e9f6e' : '#d43b3b'; }
    }
    if (ev.target.id === 'f-ex') {
      var m = ev.target.value.trim().length;
      var el2 = document.getElementById('exHint');
      if (el2) { el2.textContent = i18nTpl('{n}자 · 최소 10자', { n: m }); el2.style.color = m >= 10 ? '#0e9f6e' : '#d43b3b'; }
    }
  });

  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'photoInput') pickPhoto(ev.target, 'add');
    if (ev.target.id === 'sosPhotoInput') pickPhoto(ev.target, 'sos');
  });

  document.addEventListener('submit', function (ev) {
    if (ev.target.id === 'sosForm') {
      ev.preventDefault();
      sosSubmit();
      return;
    }
    if (ev.target.id !== 'addForm') return;
    ev.preventDefault();
    submitProblem();
  });

  function submitProblem() {
    var errEl = document.getElementById('addErr');
    function fail(msg, field) {
      errEl.hidden = false;
      errEl.textContent = msg;
      if (field) { field.focus(); field.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      toast(msg);
    }
    errEl.hidden = true;

    if ((state.created[todayKey()] || 0) >= DAILY_LIMIT) {
      return fail(i18nTpl('오늘 출제 한도({n}문제)를 다 채웠어요. 내일 다시 가능합니다.', { n: DAILY_LIMIT }));
    }

    var qEl = document.getElementById('f-q');
    var exEl = document.getElementById('f-ex');
    var q = clean(qEl.value);
    var ex = clean(exEl.value);
    var opts = [0, 1, 2, 3].map(function (i) { return clean(document.getElementById('opt-' + i).value); });

    if (q.length < 10) return fail(i18nTpl('질문이 너무 짧아요. 10자 이상으로 적어 주세요. ({n}자)', { n: q.length }), qEl);
    if (opts.some(function (o) { return !o; })) {
      return fail('보기 4개를 모두 채워 주세요.', document.getElementById('opt-' + opts.indexOf('')));
    }
    if (ui.correct < 0) return fail('보기 중 하나를 정답으로 지정해 주세요.');
    if (ex.length < 10) return fail('실전 해설을 10자 이상 적어 주세요. 해설이 없으면 반려됩니다.', exEl);

    /* 보기 4개가 서로 달라야 한다 — '보기 4개가 다 같은 문제'는 퀴즈앱 최다 불만 */
    var optKeys = opts.map(normKey), optSeen = dict(), dupIdx = -1;
    for (var oi = 0; oi < optKeys.length; oi++) {
      if (has(optSeen, optKeys[oi])) { dupIdx = oi; break; }
      optSeen[optKeys[oi]] = oi;
    }
    if (dupIdx >= 0) return fail('보기가 서로 겹칩니다. 보기 4개를 다르게 적어 주세요.', document.getElementById('opt-' + dupIdx));

    /* 정답이 질문 문장 안에 그대로 적힌 문제 금지 ('문제 안에 답이 있는' 유형) */
    var ansKey = normKey(opts[ui.correct]);
    if (ansKey.length >= 4 && normKey(q).indexOf(ansKey) >= 0) {
      return fail('정답이 질문 안에 그대로 적혀 있어요. 질문을 고쳐 주세요.', qEl);
    }

    /* 링크·메일·도배 금지 — 서버 questions_validate()와 같은 규칙(두 번째 겹) */
    var allText = q + ' ' + ex + ' ' + opts.join(' ');
    if (/(https?:\/\/|www\.)/i.test(allText)) {
      return fail('문제·보기·해설에는 링크를 넣을 수 없어요.', qEl);
    }
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(allText)) {
      return fail('메일 주소는 문제에 넣을 수 없어요.', qEl);
    }
    if (/(.)\1{9,}/.test(allText)) {
      return fail('같은 문자를 너무 많이 반복했어요. 문제를 자연스럽게 적어 주세요.', qEl);
    }

    /* 복붙·유사 문제 차단: 정규화 동일 또는 문자 유사도 85% 이상이면 반려 */
    var dup = state.problems.some(function (p) {
      return p.status !== 'seized' && (normKey(p.question) === normKey(q) || similarity(p.question, q) >= 0.85);
    });
    if (dup) return fail('같은·비슷한 질문이 이미 있어요. 다른 각도로 적어 주세요.');

    /* 한 줄 홍보에 링크·전화번호·메일 금지 (스팸·외부 유도 차단) */
    var promoEl = document.getElementById('f-promo');
    var promo = promoEl ? clean(promoEl.value).slice(0, 40) : '';
    if (promo && /(https?:\/\/|www\.|\b\w+\.(com|net|kr|co|io|me)\b|\b01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}\b|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i.test(promo)) {
      return fail('한 줄 홍보에 링크·전화번호·메일은 넣을 수 없어요. 가게명·지역·채널명만 적어 주세요.', promoEl);
    }
    if (promo && /(.)\1{7,}/.test(promo)) {
      return fail('한 줄 홍보에 같은 문자를 너무 많이 반복했어요.', promoEl);
    }
    if (promo) state.myPromo = promo;

    var p = {
      id: 'p-' + Date.now(), roomId: ui.addRoom, question: q, options: opts, answer: ui.correct,
      explain: ex, author: '크로옹', mine: true, createdAt: Date.now(),
      solves: 0, useful: 0, reports: 0, defenses: 0, promo: promo, status: 'open',
      photo: photoOk(ui.addPhoto) ? ui.addPhoto : ''
    };
    state.problems.unshift(p);
    state.created[todayKey()] = (state.created[todayKey()] || 0) + 1;
    addLedger('출제 포인트 · 검증 대기', 5, 'author', { status: 'pending', problemId: p.id, roomId: p.roomId });
    save();
    cloudPushProblem(p);

    ui.tab = 'rooms'; ui.roomId = p.roomId;
    ui.correct = -1;
    ui.addPhoto = '';
    $('#screen').scrollTop = 0;
    render();
    toast('문제를 등록했어요. 방에 바로 올라갔고, 유익함 2개를 받으면 포인트가 확정됩니다.');
  }

  function markUseful(pid) {
    if (state.usefulByMe[pid]) { toast('이미 유익함을 눌렀어요.'); return; }
    var p = findProblem(pid);
    if (!p) return;
    if (p.mine) { toast('내가 낸 문제에는 유익함을 줄 수 없어요.'); return; }
    /* 직접 도전한 문제만 — 계정을 돌려가며 유익함만 몰아주는 품앗이를 막는다 */
    if (!state.solved[pid]) { toast('직접 풀어본 문제에만 유익함을 줄 수 있어요.'); return; }
    var t = todayKey();
    if (!state.usefulDay || state.usefulDay.d !== t) state.usefulDay = { d: t, n: 0 };
    if (state.usefulDay.n >= USEFUL_DAILY) { toast('유익함은 하루 ' + USEFUL_DAILY + '개까지 줄 수 있어요.'); return; }
    state.usefulByMe[pid] = true;
    state.usefulDay.n += 1;
    p.useful += 1;
    cloudUseful(p);
    var confirmed = false;
    if (p.mine && p.useful >= 2) {
      state.ledger.forEach(function (e) {
        if (e.problemId === pid && e.status === 'pending') {
          e.status = 'done';
          state.points += e.amount;
          confirmed = true;
        }
      });
    }
    save();
    render();
    toast(confirmed
      ? '유익함 2개를 받아 출제 포인트 5P가 확정됐어요.'
      : '유익함으로 표시했어요. 이 문제가 전자책 후보에 반영됩니다.');
  }

  function reportProblem(pid, code) {
    var reason = null;
    for (var i = 0; i < REPORT_REASONS.length; i++) if (REPORT_REASONS[i].code === code) reason = REPORT_REASONS[i];
    if (!reason) { toast('신고 사유를 먼저 골라 주세요.'); return; }
    if (state.reportsByMe[pid]) { toast('이미 신고한 문제예요.'); return; }
    var p = findProblem(pid);
    if (!p) return;
    if (isHidden(p)) { toast('이미 비공개·검토 중인 문제예요.'); return; }
    if (p.mine) { toast('내가 낸 문제는 신고할 수 없어요.'); return; }
    if (!state.solved[pid]) { toast('직접 도전한 뒤에만 신고할 수 있어요.'); return; }
    /* 신고 하루 상한 — 한 계정이 검토 대기열을 통째로 도배하는 것을 완화 */
    var rkToday = todayKey();
    if (!state.reportDay || state.reportDay.d !== rkToday) state.reportDay = { d: rkToday, n: 0 };
    if (state.reportDay.n >= REPORT_DAILY) { toast('신고는 하루 ' + REPORT_DAILY + '건까지 할 수 있어요. 내일 다시 열립니다.'); return; }
    state.reportDay.n += 1;
    state.reportsByMe[pid] = true;
    p.reports = (p.reports || 0) + 1;
    /* 사유는 남겨 두고, 포인트 회수는 운영자가 내용을 보고 승인할 때만 */
    state.reportLog = (state.reportLog || []).concat([{
      pid: pid, code: reason.code, label: reason.label, note: txt(ui.reportNote, 60), ts: Date.now(), roomId: p.roomId
    }]).slice(-60);
    var flagged = p.reports >= 3;
    if (flagged) {
      p.status = 'review';
      p.reviewedAt = Date.now();
    }
    if (cloud && cloud.isSignedIn && cloud.isSignedIn()) {
      cloudReport(p, reason.code, ui.reportNote);
    }
    ui.sheet = null; ui.reportPid = null; ui.reportReason = ''; ui.reportNote = '';
    save();
    if (flagged) { clearInterval(quizTimer); ui.quiz = null; }
    render();
    toast(flagged
      ? '신고 3회 누적 · 사유: ' + reason.label + '. 문제를 자동 비공개(검토 대기)로 돌렸습니다. 포인트 회수는 운영자 승인 후에 진행합니다.'
      : '신고를 접수했어요. (' + p.reports + '/3) · 사유: ' + reason.label);
  }

  /* 운영자 승인 — 검토 대기 문제를 회수하고 관련 포인트를 회수한다 */
  function approveReview(pid) {
    var p = findProblem(pid);
    if (!p || !isReview(p)) return false;
    p.status = 'seized';
    p.seizedAt = Date.now();
    var lost = 0;
    state.ledger.forEach(function (e) {
      if (e.problemId === pid && (e.status === 'done' || e.status === 'pending')) {
        if (e.status === 'done') lost += e.amount;
        e.status = 'rejected';
      }
    });
    if (lost) state.points -= lost;
    save();
    render();
    toast('운영자 승인 완료 · 문제를 회수하고 관련 포인트 ' + fmtNum(lost) + 'P를 회수했어요.');
    return true;
  }

  function simulateApprove() {
    var p = state.problems.filter(isReview)[0];
    if (!p) { toast('검토 대기 중인 문제가 없어요. 신고 3회를 먼저 채워 주세요.'); return; }
    approveReview(p.id);
  }

  function simulate48(roomId) {
    var now = Date.now(), n = 0;
    state.problems.forEach(function (p) {
      if (p.roomId === roomId && p.status === 'open' && p.solves === 0) {
        p.createdAt = now - 49 * HOUR;
        n++;
      }
    });
    if (!n) { toast('미해결 문제가 없어 시뮬레이션할 대상이 없어요.'); return; }
    save();
    var changed = sweep();
    render();
    if (!changed) toast(n + '개 문제를 48시간 경과 상태로 옮겼어요.');
    else if (!state.problems.some(function (p) { return p.mine; })) {
      toast('48시간이 지나 정답이 자동 공개됐어요.');
    }
  }

  function simulateUseful() {
    var p = state.problems.filter(function (x) { return x.mine && !isHidden(x) && x.useful < 2; })[0];
    if (!p) { toast('유익함을 더 받을 내 문제가 없어요. 먼저 문제를 출제해 주세요.'); return; }
    p.useful = 2;
    var confirmed = false;
    state.ledger.forEach(function (e) {
      if (e.problemId === p.id && e.status === 'pending') {
        e.status = 'done';
        state.points += e.amount;
        confirmed = true;
      }
    });
    save();
    render();
    toast(confirmed
      ? '다른 참여자 2명이 유익함을 눌렀어요. 출제 포인트 5P가 확정됐습니다.'
      : '유익함 2개를 받았어요.');
  }

  function simulateDefense() {
    var mine = state.problems.filter(function (p) { return p.mine && !isHidden(p); });
    if (!mine.length) { toast('먼저 내 문제를 출제해 주세요.'); return; }
    var p = mine[0];
    var n = 2;
    p.defenses = (p.defenses || 0) + n;
    state.points += n;
    addLedger('방어 보너스 · 도전자 오답', n, 'defense', { problemId: p.id, roomId: p.roomId });
    pushNotice(n, p.id, p.question);
    save();
    render();
    toast('방어 알림: ' + n + '명이 내 문제에 걸렸어요. +' + n + 'P');
  }

  /* ---------- 🧾 구매 영수증 ----------
     Drops 리뷰의 1순위 불만은 “평생 구매했는데 어느 날 프리미엄이 사라졌고 되살릴 버튼이 없다”였다.
     우리 소장·열람권도 지금은 이 기기 저장소에만 남으므로, 낸 돈의 기록(주문번호·금액·시각)을
     화면에 남겨 캡처·복사해 둘 수 있게 한다. 실제 결제(PG)가 붙으면 이 주문번호로 계정 복원을 건다. */
  function ordWhen(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  /* 금액 표기 — 한국어는 '3,300원', 다른 언어는 '₩3,300'(원화 기호는 그대로 쓴다) */
  function wonText(amt) { return isKO() ? fmtNum(amt) + '원' : '₩' + fmtNum(amt); }
  function orderList() {
    return Array.isArray(state.orders)
      ? state.orders.filter(function (o) { return o && has(ORDER_KINDS, o.kind); })
      : [];
  }
  /* 주문번호 — 날짜 6자리 + 4자리 코드. 같은 사람이 같은 날 여러 번 사도 겹치지 않게
     주문 순번을 섞는다. 서버가 없어도 사용자가 불러 줄 수 있는 식별자 역할만 한다. */
  function orderCode(at, n) {
    var d = new Date(at);
    var day = String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate());
    var seedN = ((Math.floor(at / 1000) ^ ((n + 1) * 2654435761)) >>> 0);
    var code = '';
    for (var i = 0; i < 4; i++) {
      code += '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'[seedN % 36];
      seedN = Math.floor(seedN / 36);
    }
    return 'OR-' + day + '-' + code;
  }
  function addOrder(kind, amt) {
    if (!has(ORDER_KINDS, kind)) return null;
    var at = Date.now();
    var list = orderList().slice();
    var o = {
      id: orderCode(at, list.length),
      kind: kind,
      amt: Math.round(num(amt, 0, 0, PRICE)),
      at: at
    };
    list.push(o);
    state.orders = list.slice(-ORDERS_MAX);
    save();
    return o;
  }
  /* 복사용 영수증 본문 — 줄마다 문장 틀(사전 키)로 만들어 12개 언어에서도 섞이지 않는다. */
  function ordersText() {
    var ords = orderList();
    var sum = 0;
    ords.forEach(function (o) { sum += o.amt; });
    var lines = [
      i18nTpl('현장지식 퀴즈북 구매 영수증'),
      i18nTpl('합계 {a}원 · {n}건', { a: fmtNum(sum), n: ords.length })
    ];
    ords.slice().reverse().forEach(function (o) {
      lines.push('- ' + ordWhen(o.at) + ' ' + i18nTpl(ORDER_KINDS[o.kind]) + ' ' + wonText(o.amt) + ' (' + o.id + ')');
    });
    lines.push(i18nTpl('기기를 바꿀 때 이 영수증으로 복원을 요청할 수 있어요.'));
    return lines.join('\n');
  }
  function ordersSheet() {
    var ords = orderList();
    var sum = 0;
    ords.forEach(function (o) { sum += o.amt; });
    var rows = ords.slice().reverse().map(function (o) {
      var isKeep = (o.kind === 'keep' || o.kind === 'upgrade');
      return '<div class="ord-row">' +
        '<span class="or-ic" aria-hidden="true">' + (isKeep ? '📚' : '🎟') + '</span>' +
        '<span class="or-tx"><b>' + esc(i18nTpl(ORDER_KINDS[o.kind])) + '</b>' +
        '<em>' + esc(ordWhen(o.at)) + ' · ' + wonText(o.amt) + '</em>' +
        '<code>' + esc(o.id) + '</code></span></div>';
    }).join('');
    return '<div class="sheet-wrap" data-act="sheet-close"><div class="sheet ord-sheet" data-stop="1" role="dialog" aria-modal="true" aria-label="구매 영수증">' +
      '<h3>🧾 ' + esc(i18nTpl('구매 영수증')) + '</h3>' +
      '<div class="sub">' + esc(i18nTpl('이 기기에 남은 결제 기록이에요 · {n}건 · 합계 {a}원', { n: ords.length, a: fmtNum(sum) })) + '</div>' +
      (ords.length
        ? '<div class="ord-list">' + rows + '</div>'
        : '<div class="ord-empty">' + esc(i18nTpl('구매 기록이 아직 없어요.')) +
          '<span>' + esc(i18nTpl('열람권이나 소장판을 결제하면 여기에 영수증이 남아요.')) + '</span></div>') +
      '<div class="ord-note">' + esc(i18nTpl('소장·열람권은 지금 이 기기(브라우저)에만 저장돼요. 기기를 바꾸거나 인터넷 기록을 지우면 풀릴 수 있으니, 영수증을 캡처해 두세요.')) +
      '<br>' + esc(i18nTpl('실제 결제가 열리면 계정에 남아 자동으로 복원됩니다.')) + '</div>' +
      '<div class="acts" style="margin-top:12px">' +
      (ords.length ? '<button class="btn sec" data-act="ord-copy">' + esc(i18nTpl('영수증 복사')) + '</button>' : '') +
      '<button class="btn" data-act="sheet-close">' + esc(i18nTpl('닫기')) + '</button></div>' +
      '</div></div>';
  }

  function buyRoom(roomId) {
    if (chapterOpen(roomId) === 'paid') { toast('이미 소장 중인 챕터예요.'); return; }
    var up = upgradePrice();
    var upNow = up > 0 && up < PRICE;
    addOrder(upNow ? 'upgrade' : 'keep', upNow ? up : PRICE);
    ROOMS.forEach(function (r) { if (!r.free) state.paid[r.id] = true; });
    save();
    render();
    toast((upNow && up < PRICE)
      ? '소장판 업그레이드 결제(시뮬레이션) · ' + fmtNum(PRICE) + '원 − ' + fmtNum(PRICE - up) + '원 = ' + fmtNum(up) + '원. 모든 심화 챕터가 계속 열립니다.'
      : fmtNum(PRICE) + '원 전체 소장판 결제(시뮬레이션). 모든 심화 챕터가 계속 열립니다.');
  }

  /* 긴급 열람 3회 묶음(3,300원) 결제 — 1회씩 챕터에서 사용 */
  function buyPassBundle() {
    state.shortUses = (state.shortUses || 0) + PASS_USES;
    state.passSpend = Math.min(PRICE, (state.passSpend || 0) + PASS_PRICE);
    addOrder('bundle', PASS_PRICE);
    save();
    ui.pdKind = 'bundle';
    ui.pdOrd = orderList().slice(-1)[0];
    ui.sheet = 'paydone';   /* 결제 완료 시트 — 여기서만 소장판 차액을 권한다 */
    render();
  }

  /* 리필권(2,200원 · 1회) — 이미 묶음을 산 사람이 1회만 더 필요할 때.
     낸 금액은 누적에 더해 소장판 차액에서 빼 준다(3,300원 흐름과 같은 규칙). */
  function buyRefill() {
    state.shortUses = (state.shortUses || 0) + REFILL_USES;
    state.passSpend = Math.min(PRICE, (state.passSpend || 0) + REFILL_PRICE);
    addOrder('refill', REFILL_PRICE);
    save();
    ui.pdKind = 'refill';
    ui.pdOrd = orderList().slice(-1)[0];
    ui.sheet = 'paydone';
    render();
  }

  /* 🎁 500P → 1시간 긴급 열람 1회 교환
     - 검증: 보유 포인트가 500P 이상일 때만. 500P 미만·음수 차감은 실행하지 않는다.
     - 차감: 포인트 −500P, 긴급 열람 +1회(전자책 잠금 챕터에서 1회 1시간 사용).
     - 기록: 적립 내역에 −500P 한 줄 + 교환 내역(주문번호 EX-…)을 기기에 남긴다.
     - 현금 누적(passSpend)은 건드리지 않는다 → 소장판 차액이 깎이지 않는다.
       현금 결제 기록(state.orders)에도 '0원 주문'을 넣지 않는다(영수증 합계를 흐리지 않게). */
  function exchangePass500() {
    var pts = Math.floor(num(state.points, 0, 0, 1e9));
    var need = PASS_POINTS - pts;
    if (need > 0) {
      toast(i18nTpl('포인트가 부족해요 · {a}P 더 모아 주세요', { a: fmtNum(need) }));
      return false;
    }
    var uses = Math.floor(num(state.shortUses, 0, 0, 99));
    if (uses >= 99) {
      toast(i18nTpl('긴급 열람은 99회까지 보관할 수 있어요 · 먼저 사용해 주세요'));
      return false;
    }
    var at = Date.now();
    state.points = pts - PASS_POINTS;   /* 500P 이상일 때만 오므로 0 미만이 되지 않는다 */
    state.shortUses = uses + 1;
    state.exchangedP = Math.min(1e9, Math.floor(num(state.exchangedP, 0, 0, 1e9)) + PASS_POINTS);
    var list = (state.exchanges || []).slice();
    list.push({ id: 'EX-' + orderCode(at, list.length).slice(3), p: PASS_POINTS, at: at });
    state.exchanges = list.slice(-EXCH_MAX);
    addLedger(i18nTpl('긴급 열람권 1시간 교환 · {a}P', { a: fmtNum(PASS_POINTS) }), -PASS_POINTS, 'pass');
    save();
    render();
    toast(i18nTpl('{a}P로 1시간 열람권 1장을 받았어요 · 남은 {n}회', { a: fmtNum(PASS_POINTS), n: state.shortUses }));
    return true;
  }

  function useShort(roomId) {
    if (chapterOpen(roomId) === 'paid') { toast('이미 소장 중인 챕터예요.'); return; }
    if ((state.shortUses || 0) <= 0) { toast(i18nTpl('남은 긴급 열람이 없어요. 3회 묶음({p}원)을 먼저 구매해 주세요.', { p: fmtNum(PASS_PRICE) })); return; }
    state.shortUses -= 1;
    state.shortPass = state.shortPass || {};
    state.shortPass[roomId] = Date.now() + 60 * 60 * 1000;
    save();
    render();
    toast('긴급 열람 1회 사용 · 한 시간 뒤 다시 잠깁니다. (남은 ' + state.shortUses + '회)');
  }

  /* ---------- 주기 갱신 ---------- */
  setInterval(function () {
    var pl = document.querySelectorAll('[data-pass-left]');
    for (var k = 0; k < pl.length; k++) {
      var left = Number(pl[k].getAttribute('data-pass-left')) - Date.now();
      if (left <= 0) { render(); return; }
      pl[k].textContent = '남은 시간 ' + fmtLeft(left);
    }
    var els = document.querySelectorAll('[data-left]');
    var now = Date.now();
    for (var i = 0; i < els.length; i++) {
      var left = Number(els[i].getAttribute('data-left')) - now;
      if (left <= 0) { if (sweep()) render(); return; }
      els[i].textContent = i18nTpl('{t} 후 자동 공개', { t: fmtHMS(left) });
    }
  }, 1000);

  (function () {
    var screen = $('#screen');
    screen.addEventListener('scroll', function () {
      var appbar = $('#appbar');
      if (appbar) appbar.classList.toggle('scrolled', screen.scrollTop > 4);
    }, { passive: true });
  })();

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    /* 가장 위에 떠 있는 것부터 닫는다 — 결제 완료 시트는 읽기 화면 위에 열린다 */
    if (ui.tut !== null) { markTutSeen(); ui.tut = null; renderOverlay(); }
    else if (ui.duelResult) { ui.duelResult = null; renderOverlay(); }
    else if (ui.tierResult) { ui.tierResult = null; renderOverlay(); }
    else if (ui.sheet) { ui.sheet = null; renderOverlay(); }
    else if (ui.sosOpen) { ui.sosOpen = null; renderOverlay(); }
    else if (ui.zoom) { ui.zoom = null; renderOverlay(); }
    else if (ui.duelIntro) { ui.duelIntro = null; renderOverlay(); }
    else if (ui.duel) { duelQuit(); }
    else if (ui.tierQuiz) { tierQuit(); }
    else if (ui.flash) { closeFlash(); }
    else if (ui.quiz) {
      clearInterval(quizTimer); ui.quiz = null; ui.daily = null; ui.study = null;
      if (ui.retry && ui.retry.from === 'daily' && ui.retry.sheet) ui.dailyResult = ui.retry.sheet;
      ui.retry = null; render();
    }
    else if (ui.reader) { ui.reader = null; renderOverlay(); }
  });

  /* ---------- 🖮 데스크톱 키보드 단축키 (48일 차) ----------
     타이머가 도는 10초 퀴즈에서 마우스로 보기를 찾아 누르는 시간을 아낀다(Seterra — 타이머 두고 답을 클릭/타이핑).
     · 퀴즈(일반·오늘의 5문제·복습·다시 풀기·랜덤 공부)·배치고사·승급전·1:1 맞짱: 1~4(또는 A~D) → 보기, Enter → 아래 주 버튼(도전하기·다음 문제)
     · 출퇴근 카드: Space/Enter → 뒤집기·다음 카드, ←/→ → 이전·다음 장
     입력창에 글자를 칠 때(input·textarea)와 버튼에 포커스가 있을 때의 Enter는 건드리지 않는다(브라우저 기본 클릭에 맡긴다).
     시트·도해·튜토리얼·결과 시트가 위에 떠 있으면 아무것도 하지 않는다. 새 저장 키 0 · 포인트·한도와 무관. */
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    var el = e.target;
    var tag = el && el.tagName ? el.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el && el.isContentEditable)) return;
    if (ui.sheet || ui.zoom || ui.tut !== null || ui.sosOpen || ui.duelIntro || ui.tierResult || ui.duelResult || ui.dailyResult || ui.wsSheet || ui.wsTrouble || ui.admin || ui.reader) return;
    var box = document.getElementById('overlays');
    if (!box) return;
    var k = e.key || '';
    var lk = k.length === 1 ? k.toLowerCase() : '';
    /* 빈 문자열('Enter'·'ArrowLeft'는 길이 1이 아니라 lk='')이면 indexOf('')=0이 되므로 반드시 lk가 있을 때만 찾는다 */
    var idx = lk ? '1234'.indexOf(lk) : -1;
    if (idx < 0 && lk) idx = 'abcd'.indexOf(lk);
    var optSel = ui.tierQuiz ? '[data-act="tier-answer"]' : (ui.duel ? '[data-act="duel-answer"]' : (ui.quiz ? '[data-act="answer"]' : null));
    if (optSel) {
      if (idx >= 0) {
        var ob = box.querySelector(optSel + '[data-idx="' + idx + '"]');
        if (ob) { e.preventDefault(); ob.click(); }
        return;
      }
      if (k === 'Enter' && tag !== 'BUTTON' && tag !== 'A') {
        var pb = box.querySelector('.quiz-foot .btn:not(.sec):not([disabled])');
        if (pb) { e.preventDefault(); pb.click(); }
      }
      return;
    }
    if (ui.flash) {
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        var fb = box.querySelector(k === 'ArrowLeft' ? '[data-act="flash-prev"]' : '[data-act="flash-next"]');
        if (fb) { e.preventDefault(); fb.click(); }
        return;
      }
      if (k === ' ' || k === 'Enter') {
        if (tag === 'BUTTON' || tag === 'A') return;
        var sb = box.querySelector('.quiz-foot .btn:not(.sec):not([disabled])');
        if (sb) { e.preventDefault(); sb.click(); }
      }
    }
  });

  /* ---------- 시작 ---------- */
  /* ?owner=<코드> · ?owner=off — 제작자 전체 열람 스위치를 먼저 반영한다 */
  ownerFromUrl();
  /* 공유·초대 링크(?p·?q·?tier·?src)로 온 첫 방문자는 이용 안내 대신 내용부터 보여 준다 */
  if (!tutSeen() && !shareParams().any && !ownerOn()) ui.tut = 0;
  var streakNow = ensureAttendance();
  if (sweep()) save();
  render();
  if (!isKO()) {
    /* 첫 화면은 한국어로 그려 두고, 언어팩이 도착하면 그 언어로 다시 그린다(i18n-wait로 가려 둔다) */
    Promise.all([loadPack(LANG), loadQuestions(LANG)]).then(function (res) {
      if (!res[0]) LANG = 'ko';
      applyLang();
      showPendNote();
    });
  }
  /* 대기해 둔 방문이 출석으로 정산됐을 때 — 더 큰 소식(7일 달성·보호권)이 없으면 알린다.
     다른 언어는 언어팩이 올라온 뒤에 번역된 문장으로 띄우기 위해 showPendNote를 미룬다. */
  var pendNote = (pendSettledDay && !streakNow && !freezeUsedToday) ? state.attend.days : 0;
  function showPendNote() {
    if (pendNote) toast(i18nTpl('방문이 출석으로 인정됐어요 · {n}일 연속', { n: pendNote }));
  }
  if (ownerJustOn) toast('🔓 제작자 전체 열람 모드가 켜졌어요. 이 기기에서만 모든 잠금이 풀립니다.');
  if (streakNow) {
    toast('7일 연속 출석 달성! 유료 챕터 24시간 열람권 1장이 지급됐어요.');
  }
  if (freezeUsedToday) {
    toast('어제 하루를 빼먹었지만 출석 보호권 1장으로 연속 출석이 이어졌어요.');
  }
  if (isKO()) showPendNote();
  handleDeepLink();

  /* 서버(api) 모드면 시작할 때 서버 스냅숏을 당겨온다. 실패하면 로컬 캐시로 그대로 동작한다. */
  if (store && store.mode === 'api') {
    store.sync().then(function (res) {
      if (res && res.ok && res.state) { state = res.state; save(); render(); }
    });
  }
  /* Supabase 카탈로그(방·문제)를 합쳐 온다. 실패·빈 DB면 조용히 시드/로컬로 계속한다. */
  initCloud();

  /* ---------- Supabase 연동 / PWA ----------
     서버 카탈로그는 ‘합쳐서’ 쓴다. 서버가 비었거나 실패해도 시드·로컬 저장값이 남아
     빈 화면이 되지 않는다. 쓰기는 로그인 세션이 있을 때만 조용히 시도한다.
     로컬(127.0.0.1·file)에서는 자동 호출하지 않고 ?cloud=1로만 켠다. */
  function cloudAllowed() {
    var cfg = window.FQB_SUPABASE || {};
    if (!cfg.url || !(cfg.anonKey || cfg.key) || cfg.enabled === false) return false;
    try {
      if (location.protocol === 'https:') return true;
      return /[?&]cloud=1(&|$)/.test(location.search);
    } catch (e) { return false; }
  }

  /* 서버에만 남아 있는 옛 방(한국 법·제도 전용이던 tax·labor·realestate)은
     2026-12-05 글로벌 개편으로 앱에서 내렸다 — 카탈로그에 있어도 붙이지 않는다. */
  var RETIRED_ROOMS = { tax: 1, labor: 1, realestate: 1 };
  function mergeCloudRoom(r) {
    if (!r || typeof r.id !== 'string' || !/^[a-z0-9_-]{1,20}$/i.test(r.id)) return false;
    if (RETIRED_ROOMS[r.id]) return false;
    if (findRoom(r.id)) return false;
    ROOMS.push({
      id: r.id,
      emoji: txt(r.emoji, 4) || '📌',
      name: txt(r.name, 20) || r.id,
      desc: txt(r.description || r.desc, 40),
      intro: txt(r.intro, 120),
      deep: txt(r.deep_title || r.deep, 40),
      free: r.kind === 'free',
      category: txt(r.category, 8) || '',
      tint: '#eef2f7',
      remote: true
    });
    return true;
  }

  function mergeCloudQuestion(q) {
    if (!q || !q.id || typeof q.body !== 'string') return false;
    /* 운영자가 숨긴 문항(uuid 일치)은 목록에 붙이지도 않는다 — 이미 저장된 것은 아래에서 뺀다 */
    if (modHiddenId(q.id)) return false;
    var rid = String(q.room_id || '');
    if (!findRoom(rid)) return false;
    var pid = 'db-' + String(q.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
    if (pid === 'db-' || findProblem(pid)) return false;
    var opts = Array.isArray(q.options) ? q.options.slice(0, 4).map(function (o) { return txt(o, 120); }) : [];
    if (opts.length !== 4 || opts.some(function (o) { return !o; })) return false;
    var question = txt(q.body, 200);
    var explain = txt(q.explanation, 500);
    if (question.length < 10 || explain.length < 10) return false;
    /* 테스트가 남긴 진단용 문항('서버 점검 1216-…' 모양)은 서버에 있어도 앱으로 붙이지 않는다 */
    if (modHiddenBody(question)) return false;
    var created = q.created_at ? Date.parse(q.created_at) : NaN;
    if (!isFinite(created)) created = Date.now();
    state.problems.push({
      id: pid, roomId: rid, question: question, options: opts,
      dbId: /^[0-9a-f-]{36}$/i.test(String(q.id)) ? String(q.id).toLowerCase() : undefined,
      answer: Math.floor(num(q.answer_index, 0, 0, 3)), explain: explain,
      author: txt(q.author_label, 24) || '익명', mine: false,
      createdAt: Math.min(created, Date.now()),
      solves: Math.floor(num(q.solves, 0, 0, 1e7)),
      useful: Math.floor(num(q.useful_count, 0, 0, 1e7)),
      defenses: Math.floor(num(q.defenses, 0, 0, 1e7)),
      reports: Math.floor(num(q.report_count, 0, 0, 99)),
      promo: txt(q.promo, 40), status: 'open', deep: false, img: '', imgCaption: ''
    });
    return true;
  }

  function mergeCloud(cat) {
    if (!cat || cat.ok === false) return 0;
    var n = 0;
    (cat.rooms || []).forEach(function (r) { if (mergeCloudRoom(r)) n++; });
    (cat.questions || []).forEach(function (q) { if (mergeCloudQuestion(q)) n++; });
    if (n) {
      state.cloud = { rooms: (cat.rooms || []).length, questions: (cat.questions || []).length, at: Date.now() };
      save();
      render();
    }
    return n;
  }

  function cloudPushProblem(p) {
    if (!cloud || !cloud.pushQuestion) return;
    state.cloudPushed = state.cloudPushed || dict();
    if (has(state.cloudPushed, p.id)) return;
    cloud.pushQuestion(p).then(function (res) {
      if (res && res.ok) {
        var row = res.row || {};
        if (/^[0-9a-f-]{36}$/i.test(String(row.id || ''))) p.dbId = String(row.id).toLowerCase();
        state.cloudPushed[p.id] = Date.now();
        save();
      }
    });
  }

  /* ---------- 서버 쓰기 (2026-12-03) ----------
     익명 세션 위에서 RPC로만 쓴다. 실패는 화면에 드러내지 않고 로컬 저장값으로
     계속 동작한다(오프라인·서버 장애 폴백). DB가 본인 소유·중복·일일 상한을 다시 검사한다. */

  /* ---------- 포인트 서버 정본 (2026-12-03, v3.9) ----------
     온라인 익명 세션에서는 profiles.points_balance가 정본이다. 기기의 localStorage를
     고쳐도 화면 포인트가 올라가지 않는다. 서버가 없을 때(오프라인·로컬 모드)만 저장값을 쓴다. */
  var serverBal = null;
  function serverBalanceOn() { return !!(cloud && serverBal != null); }
  function setServerBalance(bal) {
    if (typeof bal !== 'number' || !isFinite(bal)) return null;
    serverBal = Math.max(0, Math.round(bal));
    /* 포인트로 이미 바꾼 열람권 몫은 서버 잔액에서 빼서 보여 준다. 교환은 아직
       기기 안에서만 일어나 서버에 차감 기록이 없으므로, 그냥 서버 잔액을 쓰면
       새로고침할 때마다 500P가 되살아나 열람권만 남는다(무한 교환). */
    var shown = Math.max(0, serverBal - Math.floor(num(state.exchangedP, 0, 0, 1e9)));
    if (state.points !== shown) state.points = shown;
    state.pointsAt = Date.now();
    return serverBal;
  }

  function syncServerProfile() {
    if (!cloud || !cloud.myProfile) return;
    cloud.myProfile().then(function (res) {
      if (!res || !res.ok) return;
      var row = Array.isArray(res.data) ? res.data[0] : res.data;
      if (!row) return;
      setServerBalance(row.balance);
      state.cloudPending = Math.round(num(row.pending, 0, 0, 1e9));
      state.dailyClaimedServer = !!row.daily_claimed;
      save();
      if (ui.tab === 'points' || ui.tab === 'rooms') render();
    });
  }

  /* 서버 원장(최근 20건) — 포인트 화면의 적립 내역을 서버 기록으로 보여 준다 */
  function syncServerLedger() {
    if (!cloud || !cloud.pullLedger) return;
    cloud.pullLedger(20).then(function (res) {
      if (!res || !res.ok || !Array.isArray(res.data)) return;
      state.cloudLedger = res.data.map(function (r) {
        var ts = Date.parse(r.created_at);
        return {
          kind: txt(r.kind, 12), label: txt(r.label, 80),
          amount: Math.round(num(r.amount, 0, -1e7, 1e7)),
          status: r.status === 'pending' ? 'pending' : (r.status === 'rejected' ? 'rejected' : 'done'),
          ts: isFinite(ts) ? ts : Date.now()
        };
      });
      save();
      if (ui.tab === 'points') render();
    });
  }

  /* 오늘의 5문제 보너스 — 서버가 5문제·오늘 풀이를 확인하고 지급한다 */
  function cloudDailyBonus(ids) {
    if (!cloud || !cloud.claimDailyBonus) return;
    cloud.claimDailyBonus(ids).then(function (res) {
      if (!res || !res.ok) return;
      var row = Array.isArray(res.data) ? res.data[0] : res.data;
      if (!row) return;
      setServerBalance(row.balance);
      if (row.awarded > 0) {
        addLedger('오늘의 ' + DAILY_SET + '문제 완료', row.awarded, 'daily');
        save();
        toast(i18nTpl('오늘의 {a}문제 완료 · +{b}P 적립!', { a: DAILY_SET, b: row.awarded }));
      } else if (row.reason === 'already' && !dailyBonusToday()) {
        /* 다른 기기에서 이미 받은 경우 — 이 기기에서도 다시 시도하지 않게 표시만 남긴다 */
        addLedger('오늘의 ' + DAILY_SET + '문제 완료 · 오늘 이미 지급', 0, 'daily');
        save();
        toast(i18nTpl('오늘의 {n}문제 보너스는 이미 지급됐어요.', { n: DAILY_SET }));
      }
      render();
    });
  }

  function sourceTag() {
    try {
      var m = /[?&]src=([A-Za-z0-9_-]{1,32})/.exec(location.search);
      return m ? m[1].toLowerCase() : '';
    } catch (e) { return ''; }
  }

  function cloudEvent(type, opts) {
    if (!cloud || !cloud.logEvent) return;
    cloud.logEvent(type, opts || {});
  }

  /* ?src= 유입원 기록 — 같은 날·같은 유입원은 서버도 한 번만 받는다 */
  function cloudVisit() {
    if (!cloud || !cloud.logEvent) return;
    var src = sourceTag();
    var mark = todayKey() + '|' + src;
    if (state.visitDay === mark) return;
    cloud.logEvent('visit', { src: src }).then(function (res) {
      if (res && res.ok) { state.visitDay = mark; save(); }
    });
  }

  /* 답안 기록 — 시드 문제도 서버에 남긴다(한 문제당 한 번).
     서버가 지급한 포인트·잔액을 그대로 받아 화면 포인트를 맞춘다. */
  function cloudAttempt(p, correct, timedOut, ms, idx) {
    if (!cloud || !cloud.recordAttempt || !p) return;
    cloud.recordAttempt({
      key: p.dbId || p.id, room: p.roomId,
      picked: timedOut ? -1 : (idx == null ? -1 : idx),
      timedOut: !!timedOut, elapsed: ms || 0, correct: !!correct
    }).then(function (res) {
      if (!res || !res.ok) return;
      var row = Array.isArray(res.data) ? res.data[0] : res.data;
      if (!row) return;
      if (typeof row.balance === 'number') { setServerBalance(row.balance); save(); }
      if (row.saved) syncServerLedger();
    });
  }

  /* 유익함 — DB 문제는 question_votes(하루 10개), 시드 문제는 이벤트로 남긴다 */
  function cloudUseful(p) {
    if (!cloud || !p) return;
    if (p.dbId && cloud.voteUseful) { cloud.voteUseful(p.dbId); return; }
    cloudEvent('useful', { room: p.roomId, key: p.id });
  }

  function cloudReport(p, code, note) {
    if (!cloud || !cloud.pushReport) return;
    cloud.pushReport({ code: code, note: note }, (p && (p.dbId || p.id)) || '');
  }

  function initCloud() {
    if (!cloudAllowed() || !window.FQBData || !window.FQBData.createSupabase) return null;
    try {
      cloud = window.FQBData.createSupabase({
        url: window.FQB_SUPABASE.url,
        key: window.FQB_SUPABASE.anonKey || window.FQB_SUPABASE.key
      });
    } catch (e) { cloud = null; return null; }
    cloud.pullCatalog(500).then(function (cat) {
      if (cat && cat.ok) {
        cloud.lastCatalog = { rooms: (cat.rooms || []).length, questions: (cat.questions || []).length, at: Date.now() };
        mergeCloud(cat);
      }
    });
    /* 익명 로그인 세션 연결 — 실패해도 로컬 모드로 계속 동작한다 */
    cloud.ensureSession().then(function (res) {
      if (res && res.ok) {
        state.cloudUser = (res.user && res.user.id) || (cloud.session && cloud.session.user_id) || '';
        save();
        cloudVisit();
        /* 서버 포인트 정본·원장을 읽어 화면을 서버 값으로 맞춘다 */
        syncServerProfile();
        syncServerLedger();
      }
    });
    return cloud;
  }

  /* ---------- PWA: 새 버전 알림 · 오프라인 안내 ----------
     서비스 워커는 앱 껍데기를 캐시해서 빠르지만, 새로 배포해도 예전 화면에 머물기 쉽다.
     새 워커가 '설치 완료' 상태가 되면 배너로 알리고, 누를 때만 새 워커로 바꿔 새로고침한다. */
  var reloadingForUpdate = false;
  function showUpdateBanner(reg) {
    if (!document.getElementById('phone') || document.querySelector('.update-banner')) return;
    var el = document.createElement('div');
    el.className = 'update-banner';
    el.setAttribute('role', 'status');
    var txt = document.createElement('span');
    txt.textContent = '✨ 새 버전이 나왔어요';
    var go = document.createElement('button');
    go.type = 'button';
    go.className = 'ub-go';
    go.textContent = '지금 새로고침';
    go.addEventListener('click', function () {
      reloadingForUpdate = true;
      go.disabled = true;
      go.textContent = '새로고침 중…';
      var waiting = reg && reg.waiting;
      if (waiting) {
        waiting.postMessage({ type: 'SKIP_WAITING' });
        /* 메시지를 못 받는 브라우저를 위해 잠시 뒤 한 번 더 확인한다 */
        setTimeout(function () { if (reloadingForUpdate) location.reload(); }, 1500);
      } else {
        location.reload();
      }
    });
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'ub-x';
    x.setAttribute('aria-label', '나중에');
    x.textContent = '✕';
    x.addEventListener('click', function () { el.remove(); });
    el.appendChild(txt);
    el.appendChild(go);
    el.appendChild(x);
    document.getElementById('phone').appendChild(el);
  }

  function offlineBadge() {
    var old = document.getElementById('offlineBadge');
    if (navigator.onLine) { if (old) old.remove(); return; }
    if (old || !document.getElementById('phone')) return;
    var el = document.createElement('div');
    el.id = 'offlineBadge';
    el.className = 'offline-badge';
    el.textContent = '오프라인 · 저장된 문제로 계속 풀 수 있어요';
    document.getElementById('phone').appendChild(el);
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        /* 이전 방문의 워커가 이미 새 버전을 기다리고 있는 경우 */
        if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner(reg);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(reg);
          });
        });
        /* 앱을 다시 열 때마다 새 배포가 있는지 조용히 확인한다 */
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState !== 'visible') return;
          reg.update().catch(function () { /* 확인 실패는 무시 */ });
        });
      }).catch(function () { /* 오프라인 캐시는 부가 기능 */ });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (reloadingForUpdate) location.reload();
      });
    });
  }

  window.addEventListener('offline', function () {
    /* 배지가 계속 떠 있으므로 토스트를 겹쳐 띄우지 않는다(화면을 가리지 않게) */
    offlineBadge();
  });
  window.addEventListener('online', function () {
    offlineBadge();
    toast('다시 연결됐어요. 새 기록을 서버로 보냅니다.');
  });
  offlineBadge();

  /* 테스트·디버그용 (화면에는 영향 없음) */
  window.__app = {
    state: function () { return state; },
    saveNow: function () { save(); },
    /* 동기화 계산을 테스트할 수 있게 노출 — 서버 잔액이 들어왔을 때 화면 포인트가
       어떻게 되는지(500P 교환 몫 차감)를 실제 코드 경로로 확인한다. */
    setServerBalance: function (b) { return setServerBalance(b); },
    ui: ui,
    demo: DEMO,
    owner: function () { return ownerOn(); },
    shareLink: shareLink,
    challengeText: challengeText,
    solveStats: solveStats,
    wrong: function () { return wrongList().map(function (p) { return p.id; }); },
    weak: function () {
      return weakList().map(function (p) { return { id: p.id, room: p.roomId, miss: missOf(p.id), due: srsDue(p.id) }; });
    },
    miss: function (pid) { return missOf(pid); },
    forecast: function () { return srsForecast(); },
    roomProgress: function (rid) { return roomProgress(rid); },
    knowledge: function () { return knowledgeStats(); },
    daysLeft: function (pid) { return srsDaysLeft(pid); },
    daily: function () {
      var prog = dailyProgress();
      return { day: state.dailyDay, total: prog.total, done: prog.done, left: prog.left.slice(), ids: todayDailyIds().slice() };
    },
    verifiedCount: verifiedCount,
    bookmarks: function () {
      return Object.keys(state.bookmarks || {}).filter(function (k) { return !!state.bookmarks[k]; });
    },
    notebook: function () {
      return notebookList().map(function (p) { return { id: p.id, blind: mustBlind(p), q: mustBlind(p) ? '' : p.question }; });
    },
    tier: function () {
      var t = tierState();
      return {
        i: t.i, name: tierOf(t.i).name, xp: Math.round(t.xp), gauge: tierGauge(),
        placed: !!t.placed, tries: t.tries || 0, canPromo: canPromo(), maxed: tierMaxed(), max: TIERS.length - 1
      };
    },
    tierShare: function () { return tierShareText(); },
    week: function () {
      var w = weekReport();
      return {
        n: w.n, c: w.c, acc: w.acc, prevN: w.prevN, prevAcc: w.prevAcc, delta: w.delta,
        activeDays: w.activeDays, days: w.days.map(function (d) { return { key: d.key, w: d.w, n: d.n, c: d.c, today: d.today }; }),
        weak: w.weak.map(function (x) { return { room: x.room.id, name: x.room.name, n: x.n, c: x.c, acc: x.acc }; }),
        rooms: w.rooms.map(function (x) { return { room: x.room.id, n: x.n, c: x.c, acc: x.acc }; }),
        tip: weekTip(w), share: weekShareText(), log: (state.weekLog || []).length
      };
    },
    workshop: function () {
      var w = wsSummary(), gear = {};
      WS_SLOTS.forEach(function (s2) { var id = wsEquippedId(s2.id); if (id) gear[s2.id] = id; });
      return {
        zone: 'smart-factory', mode: WS3.mode, view: WS3.view,
        gear: gear, count: w.count, robots: w.robots, line: wsLine(),
        lineId: wsLineDef().id, lineName: wsLineDef().name,
        views: wsViews().map(function (v) { return v.label; }),
        zones: WS_ZONES.map(function (z) {
          var zs = WS_ITEMS.filter(function (x) { return x.zone === z.id; });
          return {
            id: z.id, name: z.name, total: zs.length,
            on: zs.filter(function (x) { return wsCondState(x.cond).on; }).length,
            placed: zs.filter(function (x) { return wsEquippedId(x.slot) === x.id; }).length
          };
        }),
        items: WS_ITEMS.map(function (x) {
          var st = wsCondState(x.cond);
          return { id: x.id, name: x.name, slot: x.slot, zone: x.zone, on: st.on, now: st.now, need: st.need, eq: wsEquippedId(x.slot) === x.id };
        })
      };
    },
    tierQuiz: function () {
      var q = ui.tierQuiz;
      return q ? { kind: q.kind, i: q.i, got: q.got, total: q.ids.length, answered: !!q.answered } : null;
    },
    flash: function () {
      var f = ui.flash;
      return f ? { i: f.i, total: f.ids.length, open: !!f.open, room: f.room } : null;
    },
    firstSolvers: function () {
      return state.problems.filter(function (p) { return !!p.firstSolver; })
        .map(function (p) { return { id: p.id, name: p.firstSolver, solves: p.solves }; });
    },
    duel: function () {
      var q = ui.duel;
      return q ? { mode: q.mode, i: q.i, got: q.got, total: q.ids.length, answered: !!q.answered, ids: q.ids.slice(), sender: q.sender || null } : null;
    },
    duelIntro: function () {
      var g = ui.duelIntro;
      return g ? { n: g.n, t: g.t, s: g.s, q: g.q.slice() } : null;
    },
    duelResult: function () { return ui.duelResult; },
    duelLink: function (ids, score) { return duelLink(ids || duelSet(), score || 0); },
    duelParse: function (s) { return duelParse(s); },
    duelPool: function () { return duelPool().map(function (p) { return p.id; }); },
    duelRec: function () { return duelRec(); },
    sos: function () {
      return (state.sos || []).map(function (x) {
        return { id: x.id, title: x.title, roomId: x.roomId, mine: x.mine, status: x.status, answers: x.answers.length, adoptedId: x.adoptedId, photo: photoOk(x.photo) };
      });
    },
    photoOk: function (s) { return photoOk(s); },
    photo: function (pid) { var p = findProblem(pid); return p && p.photo ? p.photo.length : 0; },
    dataStatus: function () { return store ? store.status() : null; },
    cloud: function () {
      return {
        ready: !!cloud, signedIn: !!(cloud && cloud.isSignedIn && cloud.isSignedIn()),
        lastError: cloud ? cloud.lastError : '', rooms: ROOMS.length,
        info: state.cloud || null,
        catalog: cloud && cloud.lastCatalog ? cloud.lastCatalog : null,
        user: (cloud && cloud.session && cloud.session.user_id) || state.cloudUser || '',
        src: sourceTag(), visitDay: state.visitDay || ''
      };
    },
    cloudSignIn: function (email, password) {
      return cloud ? (password ? cloud.signInWithPassword(email, password) : cloud.signInAnonymously()) : null;
    },
    rooms: function () { return ROOMS.map(function (r) { return r.id; }); },
    roomCatalog: function () { return ROOMS.slice(); },
    sync: function () { return store ? store.sync() : null; },
    reset: function () {
      clearUndo();
      clearStore();
      ui.nbDay = null;
      state = seedState(); ensureAttendance(); ensureDaily(); save(); render();
    }
  };
})();
