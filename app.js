/* 현장지식 퀴즈북 — 앱 로직 */
(function () {
  'use strict';

  /* ---------- 상수 ---------- */
  var HOUR = 36e5;
  var REVEAL_MS = 48 * HOUR;
  var PRICE = 19000;
  var NET_PRICE = 16646;   /* 19,000원 웹 PG 결제 실수령 (수수료 2,354원 · 12.39%) */
  var PASS_PRICE = 2700;   /* 긴급 열람 3회 묶음 정가 · 1회 900원꼴 (2,700원 실수령 2,365원) */
  var PASS_USES = 3;       /* 묶음 1건에 포함된 1시간 열람 횟수 */
  var MIN_WITHDRAW = 5000;
  var DAILY_LIMIT = 3;
  var POOL_RATE = 0.6;     /* 정가 대비 출제자 풀 (실수령의 68.5%) → 운영자 마진 27.6% */
  var USEFUL_WEIGHT = 6;   /* 유익함 가중치: 유익함 1개 = 정답 6건 */
  var CAP_PROBLEM = 0.40;  /* 문제(권)별 지분 상한 */
  var CAP_AUTHOR = 0.40;   /* 출제자별 시즌 누적 지분 상한 */
  var BLIND_MS = 10000;    /* 미해결 문제 열람 즉시 시작되는 10초 */
  var LS_KEY = 'fqb.state.v2';
  var USEFUL_DAILY = 10;   /* 하루 '유익함' 상한 — 다중 계정 품앗이로 유익함을 몰아주는 것을 완화 */
  var FREEZE_EVERY = 4;    /* 연속 출석 4일마다 보호권 1장 */
  var FREEZE_MAX = 2;      /* 보유 가능한 보호권 최대 2장 */
  var DAY_MIN_MS = 20 * 36e5;  /* 하루 출석 인정 최소 실제 경과시간 (기기 시계 되돌림 차단) */
  var REVIEW_DAILY = 3;    /* 오답 복습 완료 적립 하루 상한 */
  var REVIEW_POINT = 1;    /* 복습 완료 1문제당 적립 */
  var REVIEW_MAX = 40;     /* 복습 목록 최대 보관 수 */
  var VBADGE_MIN = 3;      /* '검증 출제자' 배지: 유익함 검증을 통과한 문제 3개 이상 */
  var PASS_WARN_MS = 3 * HOUR;  /* 열람권 만료 임박 안내 (3시간 이내) */
  /* 데모 시뮬레이션 버튼은 ?demo=1 에서만 노출 — 실사용 화면에서 포인트 파밍에 쓰이지 않게 */
  var DEMO = (function () { try { return /[?&]demo=1(&|$)/.test(location.search); } catch (e) { return false; } })();

  /* 현장 가이드 연계 — 로봇·제조현장 방에서만, 정답·해설을 본 뒤에만 노출한다.
     풀이 중(10초 타이머)에는 어떤 광고·외부 링크도 띄우지 않는 원칙을 지킨다. */
  var GUIDE_URL = 'https://kh010419-creator.github.io/robot-commissioning-ebook/';
  var GUIDE_SAMPLE_URL = 'https://7070553352872.gumroad.com/l/sample-en-free';

  var ROOMS = [
    {
      id: 'robot', emoji: '🤖', name: '자동화로봇·PLC', desc: '설치·시운전·티칭 현장 감각',
      tint: '#eaf0ff', sold: 34,
      intro: '설치부터 양산 대응까지, 매뉴얼에는 순서만 있고 감각은 없는 일들.',
      deep: '심화 · 인터록과 통신 트러블슈팅'
    },
    {
      id: 'kitchen', emoji: '🍳', name: '요리·외식업', desc: '육수·불 조절·염도 실전',
      tint: '#fff2e6', sold: 52,
      intro: '주방에서 몸으로 익힌 불과 간의 기준. 레시피에는 안 적히는 것들.',
      deep: '심화 · 염도 설계와 위생 관리'
    },
    {
      id: 'electric', emoji: '⚡', name: '전기·설비', desc: '차단기·결선·측정 기본기',
      tint: '#e9f7ef', sold: 27,
      intro: '결선 한 가닥, 차단기 한 개에서 갈리는 현장 실수.',
      deep: '심화 · 절연저항과 접지 측정'
    },
    {
      id: 'factory', emoji: '🏭', name: '제조현장·안전', desc: '양산 대응·품질·위험작업',
      tint: '#fdf1e7', sold: 18,
      intro: '초물부터 라인 정지까지, 공정이 돌아간 뒤에 배우는 것들.',
      deep: '심화 · 양산 대응과 위험작업 절차'
    },
    {
      id: 'fun', emoji: '🧠', name: '상식·넌센스', desc: '수도·사자성어·넌센스 워밍업',
      tint: '#f3edff', sold: 0, free: true,
      intro: '수도·사자성어·넌센스로 몸풀기. 여기선 점수보다 웃음이 먼저입니다.',
      deep: ''
    }
  ];

  /* 초기 샘플 문제 — 실제 현장 용어·기준으로 작성 (seed-0 ~ seed-15) */
  var BASE_SEEDS = [
    {
      room: 'robot', author: '로봇 9년차', useful: 8, solves: 14, ago: 62,
      q: '로봇 보고대를 바닥에 고정할 때, 진동과 하중이 계속 걸리는 로봇 본체 쪽에 쓰는 앵커는?',
      opts: ['케미칼앙카', '웨지앙카', '스프링너트', '리벳너트'], ans: 0,
      ex: '보고대처럼 진동·하중이 큰 곳은 케미칼앙카로 고정한다. 정치건·ATD·ATE 같은 주변 설비는 주로 웨지앙카를 쓴다. 둘을 바꿔 시공하면 풀림이나 바닥 크랙으로 이어지고, 나중에 로봇 정밀도가 흔들린다.'
    },
    {
      room: 'robot', author: '로봇 12년차', useful: 6, solves: 9, ago: 27,
      q: '스폿 용접 팁을 자동으로 깎아 다듬는 장치를 현장에서 부르는 약자는?',
      opts: ['ATC', 'ATD', 'ATE', 'TC'], ans: 1,
      ex: 'ATC는 공구 자동 교체(Auto Tool Change), ATD는 팁 드레싱(Auto Tip Dresser), ATE는 팁 자동 교환, TC는 용접기 타이머 컨트롤러다. 팁이 뭉개지면 용접 품질이 바로 떨어지므로 ATD 관리 주기가 중요하다.'
    },
    {
      room: 'robot', author: '로봇 7년차', useful: 9, solves: 21, defenses: 5, ago: 41, promo: '인스타 @plc_note',
      q: '화낙(FANUC) 티칭에서 CNT 값을 크게 주면 어떻게 되는가?',
      opts: [
        '코너에서 완전히 정지한 뒤 다음 점으로 이동한다',
        '코너 감속이 줄고 궤적이 둥글게 이어져 사이클 타임이 짧아진다',
        '속도 오버라이드가 100%로 고정된다',
        '충돌 감지 기능이 꺼진다'
      ], ans: 1,
      ex: 'CNT(Continuous)는 코너 블렌딩 값이다. 값이 클수록 코너를 덜 꺾고 부드럽게 이어서 빨라지지만 위치 정밀도는 떨어진다. 실러 타점이나 정밀 삽입 구간에서는 CNT를 낮춰야 위치가 밀리지 않는다.'
    },
    {
      room: 'robot', author: '로봇 5년차', useful: 4, solves: 0, defenses: 3, ago: 6,
      q: '도면에 4G 6sq로 적힌 전선에서 6sq가 뜻하는 것은?',
      opts: ['길이 6m', '도체 단면적 6mm²', '허용전류 6A', '절연 등급 600V'], ans: 1,
      ex: '4G는 심선 4가닥, 6sq는 도체 단면적 6스퀘어(6mm²)다. 같은 4가닥이라도 2.5sq와 6sq는 허용전류가 크게 다르므로, 기존 배선과 같은 굵기인지 눈으로 확인하지 않고 그대로 따라 깔면 안 된다.'
    },
    {
      room: 'kitchen', author: '중식 12년차', useful: 7, solves: 18, defenses: 4, ago: 70, promo: '수완동 ○○국수',
      q: '국물 요리의 간(염도)을 마지막에 잡는 이유로 가장 맞는 것은?',
      opts: [
        '끓이면서 수분이 날아가 염도가 올라가기 때문에',
        '소금을 나중에 넣어야 간이 더 강하게 느껴져서',
        '초반에 넣은 소금은 조리 중에 다 없어져서',
        '마지막에 넣어야 국물 색이 맑아져서'
      ], ans: 0,
      ex: '조리 중 수분이 증발하면 같은 소금량에도 염도가 올라간다. 그래서 처음엔 0.7~0.8%로 약하게 잡아 두고, 마무리에서 1% 근처로 맞춘다. 처음부터 1%로 맞추면 졸아들면서 짜진다.'
    },
    {
      room: 'kitchen', author: '한식 10년차', useful: 6, solves: 11, defenses: 2, ago: 33, promo: '광주 ○○한정식',
      q: '맑은 육수를 낼 때 잡내를 줄이는 첫 단계로 맞는 것은?',
      opts: [
        '끓는 물에 재료를 넣고 센 불로 끓인다',
        '찬물에 재료를 넣고 끓어오르면 불을 낮춰 거품을 걷는다',
        '소금을 처음부터 넣고 끓인다',
        '재료를 기름에 볶은 뒤 물을 붓는다'
      ], ans: 1,
      ex: '찬물부터 시작하면 단백질이 천천히 우러나고, 끓어오를 때 올라온 거품을 걷어내기 쉽다. 처음부터 센 불로 끓이면 거품이 부서져 국물이 탁해지고 잡내가 남는다.'
    },
    {
      room: 'kitchen', author: '양식 8년차', useful: 5, solves: 8, defenses: 1, ago: 52, promo: '○○비스트로 수완점',
      q: '파스타 면을 삶아 건질 때 면수를 한 컵 남겨두는 이유는?',
      opts: [
        '면을 식히기 위해',
        '소스가 타지 않게 물을 더 넣기 위해',
        '전분이 든 면수로 소스를 유화시켜 농도와 감칠맛을 잡기 위해',
        '남은 면을 보관하기 위해'
      ], ans: 2,
      ex: '면수에는 전분이 녹아 있어 소스와 섞으면 유화가 되면서 농도가 잡히고 맛이 붙는다. 기름만으로 볶으면 소스가 겉돌아서 면과 따로 논다.'
    },
    {
      room: 'kitchen', author: '외식 15년차', useful: 1, solves: 0, defenses: 2, ago: 3,
      q: '국물 1L를 염도 1%로 맞추려면 소금은 몇 g 정도 넣어야 하는가?',
      opts: ['약 3g', '약 10g', '약 30g', '약 100g'], ans: 1,
      ex: '1%는 총량의 100분의 1이다. 물 1L가 약 1kg이므로 소금 10g이 1%다. 간장·된장처럼 염분이 있는 양념을 먼저 넣었다면 그만큼 빼고 계산해야 한다.'
    },
    {
      room: 'electric', author: '전기 15년차', useful: 8, solves: 16, ago: 80,
      q: '3상 유도전동기의 Y-Δ 기동을 하는 목적은?',
      opts: [
        '기동 시 권선에 걸리는 전압을 낮춰 기동전류를 줄인다',
        '운전 중 회전속도를 2배로 올린다',
        '역상 운전을 막는다',
        '절연저항을 측정하기 위해'
      ], ans: 0,
      ex: 'Y결선으로 기동하면 권선에 걸리는 전압이 1/√3로 낮아져 기동전류가 1/3 수준으로 줄어든다. 어느 정도 회전한 뒤 Δ로 전환해 정격 운전을 한다.'
    },
    {
      room: 'electric', author: '설비 10년차', useful: 6, solves: 12, defenses: 3, ago: 29, promo: '인스타 @sulbi.tip',
      q: '누전차단기(ELB)와 배선용차단기(MCB)의 차이로 맞는 것은?',
      opts: [
        'ELB는 과부하만, MCB는 단락만 차단한다',
        'ELB는 누설(지락) 전류를 검출해 차단하고, MCB는 과부하·단락을 차단한다',
        '둘은 이름만 다르고 기능이 같다',
        'MCB는 3상 전용이고 ELB는 단상 전용이다'
      ], ans: 1,
      ex: 'ELB는 영상변류기로 누설전류를 검출해 감전·화재를 막고, MCB는 과전류(과부하·단락)를 차단한다. 누전으로 차단됐는데 MCB만 올려놓으면 원인은 그대로 남는다.'
    },
    {
      room: 'electric', author: '전기 9년차', useful: 4, solves: 6, ago: 45, reports: 2,
      q: '220V 단상 전열기 2kW에 흐르는 전류는 약 얼마인가?',
      opts: ['약 4.5A', '약 9A', '약 18A', '약 220A'], ans: 1,
      ex: 'P = V × I 이므로 I = 2000 ÷ 220 ≈ 9.1A. 차단기 용량과 전선 굵기를 고를 때 이 전류를 기준으로 여유를 둔다.'
    },
    {
      room: 'electric', author: '설비 6년차', useful: 3, solves: 0, defenses: 7, ago: 9,
      q: '3상 유도전동기 결선에서 세 가닥 중 두 가닥을 맞바꾸면 어떻게 되는가?',
      opts: [
        '회전방향이 반대로 바뀐다',
        '회전속도가 두 배가 된다',
        '전류가 절반으로 줄어든다',
        '아무 변화가 없다'
      ], ans: 0,
      ex: '3상의 상 순서가 바뀌면 회전 자계의 방향이 바뀌어 모터가 반대로 돈다. 반드시 전원을 차단하고 작업해야 하며, 펌프처럼 방향이 정해진 설비는 시운전 전에 확인한다.'
    },
    {
      room: 'robot', author: '크로옹', mine: true, useful: 3, solves: 3, defenses: 2, ago: 30,
      q: '로봇을 처음 상하차할 때 쓰는 H빔 운반용 받침대를 현장에서 부르는 말은?',
      opts: ['스키드 빠레트', '보고대', '웨지앙카', '드레스팩'], ans: 0,
      ex: '로봇을 옮길 때 로봇을 얹어 두는 H빔 받침대를 스키드 빠레트라고 부른다. 보고대는 로봇을 지지하는 철골 베이스로, 다른 업체가 만들어 와서 초기 운반 때 함께 오지 않는 경우가 많다. 드레스팩은 로봇 암의 외부 배선·공압을 보호하는 하네스다.'
    },
    {
      room: 'fun', author: '퀴즈 수집가', useful: 5, solves: 22, ago: 36,
      q: '캐나다의 수도는 어디일까요? (가장 큰 도시는 토론토입니다)',
      opts: ['토론토', '밴쿠버', '오타와', '몬트리올'], ans: 2,
      ex: '캐나다에서 인구가 가장 많은 도시는 토론토지만 수도는 오타와다. 호주(시드니·멜버른이 아니라 캔버라), 브라질(리우가 아니라 브라질리아), 터키(이스탄불이 아니라 앙카라)도 같은 함정이다.'
    },
    {
      room: 'fun', author: '상식방 운영자', useful: 6, solves: 17, ago: 50,
      q: '‘전화위복(轉禍爲福)’의 뜻으로 맞는 것은?',
      opts: ['겉과 속이 다르다', '화가 바뀌어 오히려 복이 된다', '어려울 때 도움을 준다', '근심이 사라지고 기쁨이 온다'], ans: 1,
      ex: '화(禍)가 전(轉)해서 복(福)이 된다는 뜻. 잘못된 일이 오히려 좋은 결과로 이어질 때 쓴다. 비슷한 말로 새옹지마(塞翁之馬)가 있다.'
    },
    {
      room: 'fun', author: '넌센스 담당', useful: 3, solves: 9, defenses: 2, ago: 14,
      q: '세상에서 가장 큰 개는 무엇일까요?',
      opts: ['무지개', '하늘개', '달개', '별개'], ans: 0,
      ex: '‘무지(무지하다)+개’ 말장난. 무지개는 선명하지만 하늘에 걸린 다리라 잡히지 않는다. 이런 문제는 10초 안에 웃고 넘어가면 됩니다.'
    }
  ];

  /* 확충 문제 은행 (seed-extra.js) — 기본 16문항 뒤에 이어 붙인다.
     문제 id가 seed-<순서>로 매겨지므로 새 문제는 항상 배열 끝에 추가한다.
     형식이 깨진 항목은 앱이 멈추지 않도록 여기서 거른다. */
  var EXTRA_SEEDS = (window.FQB_EXTRA_SEEDS || []).filter(function (s) {
    if (!s || typeof s.q !== 'string' || typeof s.ex !== 'string') return false;
    if (!Array.isArray(s.opts) || s.opts.length !== 4) return false;
    if (typeof s.ans !== 'number' || s.ans < 0 || s.ans > 3) return false;
    if (s.opts.some(function (o) { return typeof o !== 'string' || !o; })) return false;
    return ROOMS.some(function (r) { return r.id === s.room; });
  });
  var SEEDS = BASE_SEEDS.concat(EXTRA_SEEDS);

  /* 신고 사유 — reports 테이블(schema.sql)의 reason 코드와 같다 */
  var REPORT_REASONS = [
    { code: 'wrong', label: '틀린 정답', hint: '정답이나 해설이 사실과 다름' },
    { code: 'spam', label: '스팸·광고', hint: '홍보·링크·도배' },
    { code: 'abuse', label: '욕설·비방', hint: '비하·혐오 표현' },
    { code: 'etc', label: '기타', hint: '그 밖의 문제' }
  ];

  /* ---------- 유틸 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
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
  function roomOf(id) {
    for (var i = 0; i < ROOMS.length; i++) if (ROOMS[i].id === id) return ROOMS[i];
    return ROOMS[0];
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
  /* 문자 2-gram Dice 계수 (0~1) */
  function similarity(a, b) {
    var A = shingles(normKey(a)), B = shingles(normKey(b));
    if (!A.length || !B.length) return 0;
    var set = dict(), hit = 0, i;
    for (i = 0; i < A.length; i++) set[A[i]] = 1;
    for (i = 0; i < B.length; i++) if (has(set, B[i])) hit++;
    return 2 * hit / (A.length + B.length);
  }
  function opMargin(price) {
    var net = Math.round(price * NET_PRICE / PRICE);
    var pool = Math.round(price * POOL_RATE);
    return { net: net, pool: pool, op: net - pool, pct: (net - pool) / price * 100 };
  }

  /* ---------- 상태 ---------- */
  var state, ui;

  function addLedger(label, amount, kind, extra) {
    var e = { id: 'led-' + (++seq), ts: Date.now(), label: label, amount: amount, kind: kind, status: 'done' };
    if (extra) for (var k in extra) e[k] = extra[k];
    state.ledger.push(e);
    return e;
  }
  var seq = 0;

  function seedState() {
    var now = Date.now();
    seq = 0;
    var problems = SEEDS.map(function (s, i) {
      return {
        id: 'seed-' + i, roomId: s.room, question: s.q, options: s.opts, answer: s.ans,
        explain: s.ex, author: s.author, mine: false, createdAt: now - s.ago * HOUR,
        solves: s.solves, useful: s.useful, defenses: s.defenses || 0, promo: s.promo || '',
        reports: s.reports || 0, status: 'open', mine: !!s.mine, deep: !!s.deep
      };
    });

    var ledger = [];
    function past(days, label, amount, kind, status, extra) {
      var e = { id: 'led-seed-' + (++seq), ts: now - days * 24 * HOUR, label: label, amount: amount, kind: kind, status: status || 'done' };
      if (extra) for (var k in extra) e[k] = extra[k];
      ledger.push(e);
    }
    past(9, '전자책 수익 정산 · 로봇·PLC 방 기여 14%', 4939, 'payout', 'done');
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

    return {
      v: 2, points: points, ledger: ledger, problems: problems,
      /* 문제 id·방 id를 키로 쓰는 맵은 처음부터 null 프로토타입으로 만든다.
         ('__proto__' 같은 id가 Object.prototype을 건드리지 못하게) */
      solved: dict(), picks: dict(), usefulByMe: dict(), reportsByMe: dict(), tried: dict(), wrong: dict(),
      created: dict(), paid: dict(), rankings: rankings, myPromo: '',
      attend: { last: ystKey, days: 4, passes: 0, freezes: 1, lastTs: now - 24 * HOUR },
      passes24: dict(), shortPass: dict(), shortUses: 0, passSpend: 0,
      usefulDay: { d: todayKey(), n: 0 }, reviewDay: { d: todayKey(), n: 0 }, lastSeenTs: now,
      reveals: {},
      notices: mySeed ? [{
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
      .slice(0, 500).map(function (p, i) {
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
          deep: !!p.deep,
          status: (p.status === 'revealed' || p.status === 'review' || p.status === 'seized') ? p.status : 'open',
          revealedAt: p.revealedAt ? num(p.revealedAt, 0, 0, now + 864e5) : undefined,
          reviewedAt: p.reviewedAt ? num(p.reviewedAt, 0, 0, now + 864e5) : undefined
        };
      })
      /* 본문·보기가 비어 있는 항목은 화면에 의미가 없으므로 버린다 (변조된 저장값 대비) */
      .filter(function (p) { return p.question && p.options.some(function (o) { return !!o; }); });
    if (!s.problems.length) return null;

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
    s.picks = numMap(s.picks, -1, 3);
    s.created = numMap(s.created, 0, 99);
    s.passes24 = numMap(s.passes24, 0, now + 7 * 864e5);
    s.shortPass = numMap(s.shortPass, 0, now + 7 * 864e5);
    s.reveals = numMap(s.reveals, 0, now + 864e5);

    s.attend = s.attend && typeof s.attend === 'object' ? s.attend : {};
    s.attend.last = /^\d{4}-\d{2}-\d{2}$/.test(String(s.attend.last || '')) ? s.attend.last : '';
    s.attend.days = Math.floor(num(s.attend.days, 0, 0, 3650));
    s.attend.passes = Math.floor(num(s.attend.passes, 0, 0, 99));
    s.attend.freezes = Math.floor(num(s.attend.freezes, 0, 0, FREEZE_MAX));
    s.attend.lastTs = num(s.attend.lastTs, 0, 0, now + 864e5);

    s.usefulDay = s.usefulDay && typeof s.usefulDay === 'object' ? s.usefulDay : {};
    s.usefulDay.d = txt(s.usefulDay.d, 10);
    s.usefulDay.n = Math.floor(num(s.usefulDay.n, 0, 0, USEFUL_DAILY));

    s.reviewDay = s.reviewDay && typeof s.reviewDay === 'object' ? s.reviewDay : {};
    s.reviewDay.d = txt(s.reviewDay.d, 10);
    s.reviewDay.n = Math.floor(num(s.reviewDay.n, 0, 0, REVIEW_DAILY));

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

    if (!s.rankings || typeof s.rankings !== 'object') s.rankings = {};
    Object.keys(s.rankings).forEach(function (rid) {
      var rows = Array.isArray(s.rankings[rid]) ? s.rankings[rid] : [];
      s.rankings[rid] = rows.filter(function (r) { return r && typeof r === 'object'; }).slice(0, 20).map(function (r) {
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
    if (store) store.save(state);
  }

  function clearStore() {
    if (store) { store.reset(); return; }
    try { localStorage.removeItem(LS_KEY); } catch (e) { /* 무시 */ }
  }

  ui = { tab: 'rooms', roomId: null, quiz: null, reader: null, sheet: null, addRoom: 'robot', correct: -1, rankKind: 'correct', rankOpen: false, reportPid: null, reportReason: '', reportNote: '' };
  state = load();

  function findProblem(id) {
    for (var i = 0; i < state.problems.length; i++) if (state.problems[i].id === id) return state.problems[i];
    return null;
  }
  function isUnsolved(p) { return p.status === 'open' && p.solves === 0; }
  /* 신고 3회로 자동 비공개(검토 대기)된 문제와 회수된 문제는 목록·전자책에서 빠진다 */
  function isReview(p) { return !!p && p.status === 'review'; }
  function isHidden(p) {
    return !!p && (p.status === 'seized' || p.status === 'review');
  }
  /* 도전 전 가림 대상: 아직 아무도 못 푼 남의 문제 */
  function mustBlind(p) {
    return !!p && !p.mine && p.status === 'open' && (p.solves || 0) === 0 && !state.solved[p.id];
  }
  /* 가려진 문제 미리보기 (본문은 DOM에 넣지 않는다) */
  function blindPreview(big) {
    return '<span class="blind-q' + (big ? ' big' : '') + '" role="img" aria-label="도전 전 가려진 문제">' +
      '<i style="width:94%"></i><i style="width:' + (big ? '71' : '58') + '%"></i></span>';
  }
  function isVerified(p) {
    return !isHidden(p) && p.useful >= 2 && (p.solves > 0 || p.status === 'revealed');
  }
  /* 무료 방(상식·넌센스)은 전자책 편찬 대상이 아니다 */
  function isBookProblem(p) {
    return isVerified(p) && !roomOf(p.roomId).free;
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
      ? '<span class="vbadge" title="유익함 검증을 통과한 문제 ' + VBADGE_MIN + '개 이상">✓ 검증 출제자</span>'
      : '';
  }

  /* ---------- 연속 출석 ---------- */
  var freezeUsedToday = false;
  function ensureAttendance() {
    if (!state.attend) state.attend = { last: '', days: 0, passes: 0, freezes: 0, lastTs: 0 };
    var a = state.attend, t = todayKey(), now = Date.now();
    if (a.last === t) return false;
    var diff = 99;
    if (a.last) {
      diff = Math.round((new Date(t + 'T00:00:00') - new Date(a.last + 'T00:00:00')) / 864e5);
    }
    /* 기기 시계를 돌려 하루씩 출석을 쌓는 것 차단:
       날짜가 뒤로 가면 진행하지 않고, 실제 경과가 20시간 미만이면 새 날로 세지 않는다 */
    var rollback = a.last && diff < 0;
    var tooSoon = (a.lastTs || 0) > 0 && (now - a.lastTs) < DAY_MIN_MS;
    if (rollback || tooSoon) return false;

    var usedFreeze = false;
    if (diff === 2 && (a.freezes || 0) > 0) {   /* 하루를 빠져도 보호권 1장으로 연속 유지 */
      a.freezes -= 1;
      usedFreeze = true;
      a.days = (a.days || 0) + 1;
    } else {
      a.days = diff === 1 ? (a.days || 0) + 1 : 1;
    }
    a.last = t;
    a.lastTs = now;
    var granted = false;
    if (a.days % 7 === 0) { a.passes = (a.passes || 0) + 1; granted = true; }
    if (a.days % FREEZE_EVERY === 0 && (a.freezes || 0) < FREEZE_MAX) a.freezes = (a.freezes || 0) + 1;
    freezeUsedToday = usedFreeze;
    save();
    return granted;
  }

  function chapterOpen(roomId) {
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
  function latestNotice() {
    var list = (state.notices || []).filter(function (n) { return !n.read; });
    return list[0] || null;
  }

  /* ---------- 실시간 미해결 TOP 1 ---------- */
  function topUnsolved(roomId) {
    var list = state.problems.filter(function (p) {
      return p.status === 'open' && p.solves === 0 && (!roomId || p.roomId === roomId);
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

  /* ---------- 렌더: 상단바 ---------- */
  function renderAppbar() {
    var el = $('#appbar');
    var title = '', sub = '', showBack = false, showChip = true;

    if (ui.tab === 'rooms' && ui.roomId) {
      showBack = true;
      var r = roomOf(ui.roomId);
      title = r.name;
      sub = '문제 ' + state.problems.filter(function (p) { return p.roomId === r.id && !isHidden(p); }).length + '개';
    } else if (ui.tab === 'rooms') {
      title = '현장지식 퀴즈북';
      sub = '현장 경험이 한 권의 책이 되는 곳';
    } else if (ui.tab === 'add') {
      title = '문제 출제하기';
      sub = '오늘 ' + (state.created[todayKey()] || 0) + ' / ' + DAILY_LIMIT + '문제';
    } else if (ui.tab === 'ebook') {
      title = '실시간 전자책';
      sub = '검증된 문제만 편찬됩니다';
    } else {
      title = '내 포인트';
      sub = '적립 내역과 정산';
    }

    var chip = showChip
      ? '<div class="point-chip" data-act="go-points">' + fmtNum(state.points) + '<span class="p">P</span></div>'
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
      var on = (ui.tab === t.id) || (t.id === 'rooms' && ui.tab === 'rooms');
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
      '<span class="top1-meta">' + r.emoji + ' ' + esc(r.name) + ' · ' + (p.mine ? '내가 낸 문제' : esc(p.author)) +
      (p.defenses ? ' · <b>방어 ' + p.defenses + '회</b>' : '') + '</span>' +
      (p.promo ? '<span class="top1-promo">' + esc(p.promo) + '</span>' : '') +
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
        '<span class="who">' + (best ? '정답왕 ' + esc(best.name) + ' · ' + best.correct + '정답' : '아직 기록 없음') + '</span>' +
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
      '<span class="rb"><b>' + esc(r.name) + badge + vBadge(r.me ? 'me' : r.name) + '</b>' +
      (r.promo ? '<span class="promo">' + esc(r.promo) + '</span>' : '') + '</span>' +
      '<span class="rs">' + value + unit + '<em>' + other + '</em></span></li>';
  }

  /* ---------- 화면: 퀴즈 방 목록 ---------- */
  function viewRooms() {
    var todaySolved = state.ledger.filter(function (e) {
      return e.kind === 'solve' && e.status === 'done' && dayLabel(e.ts) === '오늘';
    }).length;
    var unsolvedTotal = state.problems.filter(isUnsolved).length;

    var html = '';
    html += '<section class="hero">' +
      '<div class="eyebrow">현장 실무 지식 · 실시간 편찬</div>' +
      '<h1>아는 사람만 아는 것,<br>10초 안에 꺼내 보세요.</h1>' +
      '<p>현장에서 부딪혀 아는 지식만 문제가 됩니다. 맞히면 적립되고, 검증된 문제는 그대로 한 권의 책이 됩니다.</p>' +
      '<div class="hero-actions">' +
      '<button class="btn-light" data-act="go-add">문제 내기</button>' +
      '<button class="btn-ghost" data-act="tab" data-tab="ebook">전자책 보기</button>' +
      '</div></section>';

    var nt = latestNotice();
    if (nt) {
      html += '<div class="notice">' +
        '<button class="nbody" data-act="quiz" data-pid="' + esc(nt.pid) + '">' +
        '<span class="ni">🔔</span>' +
        '<span class="nc"><b>방금 ' + nt.amount + '명이 내 문제에 걸렸어요</b>' +
        '<span>' + esc(nt.text) + '</span></span>' +
        '<span class="np">+' + nt.amount + 'P</span>' +
        '</button>' +
        '<button class="nx" data-act="notice-close" aria-label="알림 닫기">' +
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
        '</div>';
    }

    html += '<div class="strip">' +
      '<div class="cell"><div class="k">오늘 푼 문제</div><div class="v">' + todaySolved + '<em>개</em></div></div>' +
      '<div class="cell"><div class="k">미해결 문제</div><div class="v">' + unsolvedTotal + '<em>개</em></div></div>' +
      '<div class="cell"><div class="k">내 포인트</div><div class="v">' + fmtNum(state.points) + '<em>P</em></div></div>' +
      '</div>';

    /* 오늘 성적을 한 줄 챌린지로 복사 — 퀴즈를 한 문제라도 맞힌 날에만 */
    var st = solveStats();
    if (st.n > 0) {
      html += '<button class="today-share" data-act="challenge-copy" data-pid="">' +
        '<span class="ts-i">📋</span>' +
        '<span class="ts-t"><b>' + statsLine() + '</b><span>10초 챌린지 결과를 복사해 카톡·오픈채팅에 붙여넣기</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    }

    /* 열람권 만료 임박 — 가장 전환 의도가 높은 순간이므로 첫 화면 위쪽에 둔다 */
    var ep = expiringPass();
    if (ep) {
      html += '<button class="passwarn" data-act="tab" data-tab="ebook">' +
        '<span class="pw-i">⏳</span>' +
        '<span class="pw-t"><b>' + esc(roomOf(ep.roomId).name) + ' 심화 열람이 ' + fmtLeft(ep.left) + ' 뒤 잠깁니다</b>' +
        '<span>지금 소장하면 계속 볼 수 있어요 · ' +
        (state.passSpend > 0 ? '차액 ' : '') + fmtNum(upgradePrice()) + '원</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    }

    var top = topUnsolved(null);
    if (top) {
      html += '<section class="sec"><div class="sec-head"><h2>아무도 못 푼 문제</h2><span class="more">가장 오래 남은 1문제</span></div>' +
        topBanner(top) + '</section>';
    }

    /* 오답 복습 — 한 번 틀린 문제를 다시 풀어 보는 자리 (맞히면 목록에서 빠짐) */
    var wrongs = wrongList();
    if (wrongs.length) {
      var wnext = wrongs.slice().sort(function (a, b) { return b.createdAt - a.createdAt; })[0];
      html += '<button class="reviewrow" data-act="review" data-pid="' + esc(wnext.id) + '">' +
        '<span class="fl">🔁</span>' +
        '<span class="sb"><b>틀린 문제 ' + wrongs.length + '개 다시 풀기</b>' +
        '<span>맞히면 복습 목록에서 빠지고 +' + REVIEW_POINT + 'P · 하루 ' + REVIEW_DAILY + '문제까지</span></span>' +
        '<span class="cnt">' + wrongs.length + '</span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    }

    var a = state.attend || { days: 0, passes: 0 };
    var toGo = (7 - (a.days % 7 || 7)) % 7;
    if (a.days % 7 === 0 && a.days > 0) toGo = 7;
    html += '<button class="streakrow" data-act="tab" data-tab="points">' +
      '<span class="fl">🔥</span>' +
      '<span class="sb"><b>' + a.days + '일 연속 출석</b>' +
      '<span>' + (a.passes > 0
        ? '무료 열람권 ' + a.passes + '장 보유 · 유료 챕터 24시간 열람'
        : (toGo === 7 ? '오늘 달성! 내일부터 새로 시작' : toGo + '일 더 출석하면 유료 챕터 24시간 열람권')) +
        ((a.freezes || 0) > 0 ? ' · 보호권 ' + a.freezes + '장' : '') + '</span></span>' +
      '<span class="sdots">' + [1,2,3,4,5,6,7].map(function (i) {
        return '<i class="' + (i <= ((a.days - 1) % 7) + 1 ? 'on' : '') + '"></i>';
      }).join('') + '</span>' +
      '</button>';

    html += '<section class="sec"><div class="sec-head"><h2>분야별 방</h2><span class="more">' + ROOMS.length + '개 분야</span></div>' +
      '<div class="room-list">';
    ROOMS.forEach(function (r) {
      var ps = state.problems.filter(function (p) { return p.roomId === r.id && !isHidden(p); });
      var un = ps.filter(isUnsolved).length;
      var verified = ps.filter(isBookProblem).length;
      html += '<button class="room" data-act="open-room" data-room="' + r.id + '">' +
        '<span class="tile" style="background:' + r.tint + '">' + r.emoji + '</span>' +
        '<span class="body"><span class="nm">' + esc(r.name) + '</span><span class="ds">' + esc(r.desc) + '</span>' +
        '<span class="meta"><span class="tag">문제 ' + ps.length + '</span>' +
        (un ? '<span class="tag warn">미해결 ' + un + '</span>' : '<span class="tag ok">전부 풀림</span>') +
        (r.free ? '<span class="tag free">무료 · 유입용</span>' : (verified ? '<span class="tag brand">책 수록 ' + verified + '</span>' : '')) +
        '</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    });
    html += '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>분야별 주간 랭킹</h2><span class="more">정답왕 1위</span></div>' +
      '<div class="card rankmini">';
    ROOMS.forEach(function (r) {
      var res = rankFor(r.id, 'correct');
      var one = res.top[0];
      html += '<button class="rkminirow" data-act="open-room" data-room="' + r.id + '">' +
        '<span class="em">' + r.emoji + '</span>' +
        '<span class="nm">' + esc(r.name) + '</span>' +
        '<span class="who">' + (one ? esc(one.name) + ' · ' + one.correct + '정답' + (one.promo ? ' · ' + esc(one.promo) : '') : '기록 없음') + '</span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>';
    });
    html += '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>이번 주 편찬 현황</h2><span class="more" data-act="tab" data-tab="ebook">전체 보기</span></div>' +
      '<div class="card" style="padding:15px 16px">' +
      '<div class="stat-line"><span>검증을 통과한 문제</span><b>' + state.problems.filter(isBookProblem).length + '문항</b></div>' +
      '<div class="stat-line"><span>자동 공개 대기 중</span><b>' + state.problems.filter(isUnsolved).length + '문항</b></div>' +
      '<div class="stat-line"><span>내 출제 검증 대기</span><b>' + state.problems.filter(function (p) { return p.mine && p.useful < 2 && !isHidden(p); }).length + '문항</b></div>' +
      '</div></section>';

    return html;
  }

  /* ---------- 화면: 방 상세 ---------- */
  function viewRoom() {
    var r = roomOf(ui.roomId);
    var ps = state.problems.filter(function (p) { return p.roomId === r.id && !isHidden(p); });
    ps.sort(function (a, b) {
      var sa = (state.solved[a.id] ? 1 : 0) - (state.solved[b.id] ? 1 : 0);
      if (sa !== 0) return sa;
      return b.createdAt - a.createdAt;
    });
    var un = ps.filter(isUnsolved).length;

    var html = '<section class="room-hero">' +
      '<div class="top"><span class="tile" style="background:' + r.tint + '">' + r.emoji + '</span>' +
      '<div><h1>' + esc(r.name) + '</h1><div class="sub">' + esc(r.desc) + '</div></div></div>' +
      '<p class="desc">' + esc(r.intro) + '</p>' +
      '<div class="stats"><div><b>' + ps.length + '</b>문제</div><div><b>' + un + '</b>미해결</div>' +
      (r.free
        ? '<div><b>1P</b>정답 적립</div>'
        : '<div><b>' + ps.filter(isBookProblem).length + '</b>책 수록</div>') +
      '</div></section>';

    if (r.free) {
      html += '<div class="free-note"><b>무료 방</b> · 여기 문제는 전자책에 편찬되지 않고, 정답 적립도 <b>1P</b>입니다.<br>' +
        '가볍게 풀며 앱에 익숙해지고, 전문 방에서 지식을 쌓아 보세요.</div>';
    }

    var roomTop = topUnsolved(r.id);
    if (roomTop) html += topBanner(roomTop);

    html += rankCard(r.id);

    if (un > 0) {
      html += '<div class="sim-line"><span>미해결 문제는 48시간 뒤 정답이 자동 공개됩니다.</span>' +
        (DEMO ? '<button class="sim-btn" data-act="simulate48" data-room="' + r.id + '">48시간 경과 시뮬레이션</button>' : '') + '</div>';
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
        ? '<span class="cd" data-left="' + (p.createdAt + REVEAL_MS) + '">' + fmtHMS(left) + ' 후 자동 공개</span>'
        : '';

      html += '<button class="' + cls + '" data-act="quiz" data-pid="' + esc(p.id) + '">' +
        '<span class="top">' + badge + '<span class="by">' + (p.mine ? '내가 낸 문제' : esc(p.author)) + '</span></span>' +
        (mustBlind(p)
          ? '<span class="q blind">' + blindPreview(false) + '</span>'
          : '<p class="q">' + esc(p.question) + '</p>') +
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
    html += '<div class="card" style="padding:14px 15px;margin-top:8px">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px">' +
      '<div><div style="font-size:12.5px;font-weight:700">오늘 출제 ' + used + ' / ' + DAILY_LIMIT + '</div>' +
      '<div class="small muted" style="margin-top:2px">하루 3문제까지. 검증되면 전자책에 실립니다.</div></div>' +
      '<div class="counter-dots">' + dots + '</div></div></div>';

    html += '<form id="addForm" novalidate>';
    html += '<div class="form-sec"><label class="lb">분야 <span class="hint">방을 고르세요</span></label>' +
      '<div class="chips" id="roomChips">';
    ROOMS.forEach(function (r) {
      html += '<button type="button" class="chip' + (ui.addRoom === r.id ? ' on' : '') + '" data-act="pick-room" data-room="' + r.id + '">' + r.emoji + ' ' + esc(r.name) + '</button>';
    });
    html += '</div></div>';

    html += '<div class="form-sec"><label class="lb" for="f-q">질문 <span class="hint"><span id="qLen">0</span>자 · 최소 10자</span></label>' +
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
      'placeholder="예: 수완동 ○○국수 / 인스타 @○○kitchen">' +
      '<div class="small muted" style="margin-top:6px">랭킹 TOP 3와 미해결 TOP 1에 함께 노출됩니다.</div></div>';

    html += '<div class="form-sec"><label class="lb" for="f-ex">실전 해설 <span class="hint"><span id="exLen">0</span>자 · 최소 10자</span></label>' +
      '<textarea class="field" id="f-ex" placeholder="왜 그런지, 현장에서 어떻게 확인하는지 적어 주세요." maxlength="500"></textarea></div>';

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
  function viewEbook() {
    var verified = state.problems.filter(isBookProblem);
    var candidates = state.problems.filter(function (p) {
      return p.mine && !isHidden(p) && !roomOf(p.roomId).free && !isVerified(p);
    });
    var chapters = ROOMS.filter(function (r) { return !r.free; }).map(function (r) {
      var items = verified.filter(function (p) { return p.roomId === r.id; });
      return {
        room: r,
        items: items.filter(function (p) { return !p.deep; }),
        deep: items.filter(function (p) { return p.deep; })
      };
    }).filter(function (c) { return c.items.length > 0; });

    var html = '';
    html += '<div class="book">' +
      '<div class="kicker">FIELD KNOWLEDGE · VOL.1</div>' +
      '<h2>현장에서 배운 것들<br>2026 실무 지식</h2>' +
      '<div class="vol">' + chapters.length + '개 분야 · ' + verified.length + '문항 · 실시간 편찬</div>' +
      '<div class="bline"></div>' +
      '<div class="bmeta"><div><b>' + verified.length + '</b>검증 문항</div><div><b>' + fmtNum(PASS_PRICE) + '원</b>긴급 3회</div><div><b>' + fmtNum(19000) + '원</b>전체 소장</div></div>' +
      '<button class="read" data-act="open-reader">전자책 읽기 (미리보기)</button>' +
      ((state.shortUses || 0) > 0
        ? '<div class="passchip" style="margin-top:10px">긴급 열람 ' + state.shortUses + '회 남음 · 챕터에서 사용</div>'
        : '') +
      '</div>';

    html += '<section class="sec"><div class="sec-head"><h2>목차</h2><span class="live"><i></i>LIVE</span></div>' +
      '<div class="card" style="padding:4px 16px">';
    if (!chapters.length) {
      html += '<div class="empty" style="border:0">아직 검증된 문항이 없어요.</div>';
    }
    chapters.forEach(function (c, i) {
      html += '<div class="toc-item"><span class="n">' + pad(i + 1) + '</span>' +
        '<span class="t">' + esc(c.room.name) + '<small>' + c.items.length + '문항 · ' + esc(c.room.desc) + '</small></span>' +
        '<span class="tag brand">공개</span></div>';
      html += '<div class="toc-item"><span class="n">' + pad(i + 1) + '-심화</span>' +
        '<span class="t">' + esc(c.room.deep) + '<small>유료 챕터 · ' + (c.deep.length ? '심화 ' + c.deep.length + '문항' : '준비 중') + '</small></span>' +
        '<span class="tag ' + (chapterOpen(c.room.id) ? 'ok' : 'warn') + '">' +
        (chapterOpen(c.room.id) === 'paid' ? '소장' : (chapterOpen(c.room.id) === 'pass24' ? '24시간' : (chapterOpen(c.room.id) === 'pass1h' ? '1시간' : '잠금'))) + '</span></div>';
    });
    html += '</div></section>';

    if (candidates.length) {
      html += '<section class="sec"><div class="sec-head"><h2>전자책 후보</h2><span class="more">검증 대기 ' + candidates.length + '건</span></div>' +
        '<div class="card" style="padding:4px 16px">';
      candidates.forEach(function (p) {
        var need = Math.max(0, 2 - p.useful);
        html += '<div class="toc-item"><span class="n">' + (p.useful >= 2 ? '공개' : '대기') + '</span>' +
          '<span class="t">' + esc(p.question.slice(0, 34)) + (p.question.length > 34 ? '…' : '') +
          '<small>' + esc(roomOf(p.roomId).name) + ' · 유익함 ' + p.useful + '/2' +
          (need > 0 ? ' · ' + need + '개 더 필요' : '') + '</small></span>' +
          '<span class="tag ' + (p.useful >= 2 ? 'brand' : 'warn') + '">' + (p.useful >= 2 ? '검증 통과' : '검증 대기') + '</span></div>';
      });
      html += '</div></section>';
    }

    html += '<section class="sec"><div class="sec-head"><h2>수익 정산 풀</h2><span class="more">분야별 분리 정산</span></div>';
    ROOMS.filter(function (r) { return !r.free; }).forEach(function (r) {
      var sold = r.sold + (state.paid[r.id] ? 1 : 0);
      var pool = Math.round(sold * PRICE * POOL_RATE);
      var c = contributions(r.id);
      html += '<div class="pool">' +
        '<div class="head"><span class="nm">' + r.emoji + ' ' + esc(r.name) + '</span>' +
        (state.paid[r.id] ? '<span class="tag ok">소장 1권</span>' : '<span class="tag">판매 ' + sold + '권</span>') + '</div>' +
        '<div class="amount tnum">' + fmtNum(pool) + '원</div>' +
        '<div class="formula">' + sold + '권 × ' + fmtNum(PRICE) + '원 × ' + (POOL_RATE * 100) + '% · 출제자 몫</div>' +
        '<div class="bars">';
      if (!c.list.length) {
        html += '<div class="small muted">아직 검증된 기여가 없습니다.</div>';
      }
      c.list.slice(0, 3).forEach(function (x) {
        html += '<div class="bar-row' + (x.key === 'me' ? ' me' : '') + '">' +
          '<div class="top"><b>' + esc(x.name) + '</b><span>' + x.pct.toFixed(0) + '% · ' + fmtNum(pool * x.pct / 100) + '원</span></div>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + Math.max(3, x.pct).toFixed(1) + '%"></div></div></div>';
      });
      var me = c.list.filter(function (x) { return x.key === 'me'; })[0];
      html += '<div class="small muted" style="margin-top:2px">내 기여 ' + (me ? me.pct.toFixed(0) + '% · ' + fmtNum(pool * me.pct / 100) + '원' : '0% · 문제를 내고 유익함을 받으면 쌓입니다') + '</div>';
      if (c.undistributed > 0.5) {
        html += '<div class="small muted">상한(문제당 ' + (CAP_PROBLEM * 100) + '%) 초과 미지분 ' + c.undistributed.toFixed(0) + '% · 운영자 몫으로 귀속</div>';
      }
      html += '</div></div>';
    });
    html += '</section>';

    html += '<section class="sec"><div class="sec-head"><h2>수익 구조</h2><span class="more">결제 1건 기준</span></div>' +
      '<div class="card" style="padding:6px 16px">';
    [PRICE, PASS_PRICE].forEach(function (price) {
      var m = opMargin(price);
      html += '<div class="rev-block"><div class="rev-h">' + (price === PRICE ? '전체 소장판 · ' : '긴급 열람 3회 묶음 · ') + fmtNum(price) + '원' +
        (price === PRICE ? '' : ' <span class="small muted">(1회 900원)</span>') + '</div>' +
        '<div class="stat-line"><span>정가</span><b>' + fmtNum(price) + '원</b></div>' +
        '<div class="stat-line"><span>PG 수수료 12.39%</span><b>−' + fmtNum(price - m.net) + '원</b></div>' +
        '<div class="stat-line"><span>실수령</span><b>' + fmtNum(m.net) + '원</b></div>' +
        '<div class="stat-line"><span>출제자 풀 ' + (POOL_RATE * 100) + '%</span><b>' + fmtNum(m.pool) + '원</b></div>' +
        '<div class="stat-line strong"><span>운영자 몫 · 마진 ' + m.pct.toFixed(1) + '%</span><b>' + fmtNum(m.op) + '원</b></div></div>';
    });
    /* 묶음 구매자 → 소장판 업그레이드 (차액 결제) */
    var upAmt = PRICE - PASS_PRICE;
    var um = opMargin(upAmt);
    html += '<div class="rev-block"><div class="rev-h">소장 전환 업그레이드 · ' + fmtNum(upAmt) + '원 ' +
      '<span class="small muted">(3회 묶음 구매자 차액)</span></div>' +
      '<div class="stat-line"><span>이미 낸 묶음</span><b>' + fmtNum(PASS_PRICE) + '원</b></div>' +
      '<div class="stat-line"><span>차액 결제</span><b>' + fmtNum(upAmt) + '원</b></div>' +
      '<div class="stat-line"><span>PG 수수료 12.39%</span><b>−' + fmtNum(upAmt - um.net) + '원</b></div>' +
      '<div class="stat-line"><span>출제자 풀 ' + (POOL_RATE * 100) + '%</span><b>' + fmtNum(um.pool) + '원</b></div>' +
      '<div class="stat-line strong"><span>운영자 몫 · 마진 ' + um.pct.toFixed(1) + '%</span><b>' + fmtNum(um.op) + '원</b></div>' +
      '<div class="small muted" style="margin-top:4px;line-height:1.5">두 번 결제해도 PG 수수료 합계는 ' +
      fmtNum((upAmt - um.net) + (PASS_PRICE - opMargin(PASS_PRICE).net)) + '원으로 같아 마진 손실이 없습니다. 누적 결제 ' + fmtNum(PRICE) + '원.</div></div>';

    html += '</div>' +
      '<div class="rules" style="margin-top:10px"><ul>' +
      '<li>출제자 풀 ' + (POOL_RATE * 100) + '%는 <b>유익함 가중치 ' + USEFUL_WEIGHT + '배</b>로 나뉩니다. 유익함 1개 = 정답 ' + USEFUL_WEIGHT + '건.</li>' +
      '<li>긴급 열람은 <b>1시간 × 3회 묶음 ' + fmtNum(PASS_PRICE) + '원</b>(회당 900원) 상품 하나로만 판매합니다.</li>' +
      '<li>3회 묶음을 산 뒤 소장판으로 바꾸면 <b>이미 낸 ' + fmtNum(PASS_PRICE) + '원을 빼고 ' + fmtNum(upAmt) + '원</b>만 결제합니다.</li>' +
      '<li>지분은 매달 초기화되지 않고 쌓입니다. 대신 <b>문제당 ' + (CAP_PROBLEM * 100) + '%, 출제자당 시즌 ' + (CAP_AUTHOR * 100) + '%</b> 상한을 넘지 않습니다.</li>' +
      '<li>상한을 넘은 몫은 운영자 몫으로 돌아가 다른 분야 풀을 키우는 재원이 됩니다.</li>' +
      '<li>광고는 풀이 10초 중에는 사용하지 않습니다. 정답·해설을 본 뒤 화면에서만 노출합니다.</li>' +
      '</ul></div>' +
      '<div class="small muted" style="margin-top:8px;line-height:1.55">판매 권수·기여도는 데모용 샘플 값입니다.</div>' +
      '</section>';

    return html;
  }

  /* 상한을 넘는 지분을 잘라내는 물채우기 분배 */
  function capShares(scores, cap) {
    var n = scores.length;
    if (!n) return [];
    var share = scores.slice();
    var free = scores.map(function () { return true; });
    var remaining = 1;
    for (var it = 0; it < n + 2; it++) {
      var freeSum = 0;
      for (var i = 0; i < n; i++) if (free[i]) freeSum += scores[i];
      if (freeSum <= 0) break;
      var over = false;
      for (var j = 0; j < n; j++) {
        if (free[j] && remaining * scores[j] / freeSum > cap + 1e-9) {
          share[j] = cap; free[j] = false; remaining -= cap; over = true;
        }
      }
      if (remaining <= 1e-9) {
        for (var m = 0; m < n; m++) if (free[m]) share[m] = 0;
        break;
      }
      if (!over) {
        for (var k = 0; k < n; k++) if (free[k]) share[k] = remaining * scores[k] / freeSum;
        break;
      }
    }
    return share;
  }

  /* 문제별 상한(권별)을 먼저 적용한 뒤 출제자별 시즌 상한 적용 */
  function contributions(roomId) {
    var items = [];
    state.problems.forEach(function (p) {
      if (p.roomId !== roomId || !isBookProblem(p)) return;
      items.push({ p: p, score: USEFUL_WEIGHT * (p.useful || 0) + (p.solves || 0) });
    });

    /* 문제(권)별 지분 상한: 한 문제가 풀의 15%를 넘지 않도록 점수를 깎는다 */
    var vals = items.map(function (x) { return x.score; });
    for (var it = 0; it < 40; it++) {
      var sum = vals.reduce(function (a, b) { return a + b; }, 0);
      if (sum <= 0) break;
      var changed = false;
      for (var i = 0; i < vals.length; i++) {
        if (vals[i] / sum > CAP_PROBLEM + 1e-9) { vals[i] = sum * CAP_PROBLEM; changed = true; }
      }
      if (!changed) break;
    }

    var map = dict();
    items.forEach(function (x, i) {
      var p = x.p;
      var key = p.mine ? 'me' : p.author;
      var o = has(map, key) ? map[key] : (map[key] = { key: key, name: p.mine ? '나' : p.author, score: 0, count: 0 });
      o.score += vals[i];
      o.count += 1;
    });

    var list = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.score - a.score; });
    var total = list.reduce(function (s, x) { return s + x.score; }, 0);
    var shares = capShares(list.map(function (x) { return x.score; }), CAP_AUTHOR);
    var given = 0;
    list.forEach(function (x, i) { x.pct = (shares[i] || 0) * 100; given += x.pct; });
    return { list: list, total: total, undistributed: Math.max(0, 100 - given) };
  }

  /* 내 문제별 지분 — '지분이 쌓이는' 화면용 */
  function myShares() {
    var totalScore = 0;
    state.problems.forEach(function (p) {
      if (isBookProblem(p)) totalScore += USEFUL_WEIGHT * (p.useful || 0) + (p.solves || 0);
    });
    var list = state.problems.filter(function (p) { return p.mine && isBookProblem(p); }).map(function (p) {
      var score = USEFUL_WEIGHT * (p.useful || 0) + (p.solves || 0);
      var pct = totalScore > 0 ? Math.min(CAP_PROBLEM * 100, score / totalScore * 100) : 0;
      return {
        q: p.question.slice(0, 20) + (p.question.length > 20 ? '…' : ''),
        useful: p.useful, solves: p.solves, score: score, pct: pct
      };
    }).sort(function (a, b) { return b.score - a.score; });
    var total = list.reduce(function (s, x) { return s + x.pct; }, 0);
    return { list: list, total: Math.min(total, CAP_AUTHOR * 100) };
  }

  /* ---------- 화면: 내 포인트 ---------- */
  function viewPoints() {
    var solvedCount = state.problems.filter(function (p) { return state.solved[p.id]; }).length;
    var authored = state.problems.filter(function (p) { return p.mine && !isHidden(p); }).length;
    var defenses = state.ledger.filter(function (e) { return e.kind === 'defense' && e.status === 'done'; }).length;
    var pendingP = state.ledger.filter(function (e) { return e.status === 'pending'; }).reduce(function (s, e) { return s + e.amount; }, 0);
    var reviewCount = state.problems.filter(isReview).length;
    var gap = Math.max(0, MIN_WITHDRAW - state.points);
    var pct = Math.min(100, state.points / MIN_WITHDRAW * 100);

    var html = '';
    html += '<div class="balance">' +
      '<div class="k">출금 가능 포인트</div>' +
      '<div class="v">' + fmtNum(state.points) + '<small>P</small></div>' +
      '<div class="prog"><div class="bar"><div class="fill" style="width:' + pct.toFixed(1) + '%"></div></div>' +
      '<div class="txt"><span>최소 출금 ' + fmtNum(MIN_WITHDRAW) + 'P</span><span>' +
      (gap > 0 ? fmtNum(gap) + 'P 더 필요' : '출금 가능') + '</span></div></div>' +
      '<div class="pending">검증 대기 <b>' + fmtNum(pendingP) + 'P</b> · 유익함 2개를 받으면 확정</div>' +
      '</div>';

    html += '<div class="grid3">' +
      '<div class="mcell"><div class="k">푼 문제</div><div class="v">' + solvedCount + '</div></div>' +
      '<div class="mcell"><div class="k">내가 낸 문제</div><div class="v">' + authored + '</div></div>' +
      '<div class="mcell"><div class="k">방어 성공</div><div class="v">' + defenses + '</div></div>' +
      '</div>';

    var at = state.attend || { days: 0, passes: 0 };
    var inWeek = ((at.days - 1) % 7) + 1;
    html += '<section class="sec"><div class="sec-head"><h2>연속 출석</h2><span class="more">7일마다 열람권 1장</span></div>' +
      '<div class="card streakcard">' +
      '<div class="sh"><span class="fl">🔥</span><b>' + at.days + '일 연속</b>' +
      '<span class="sm">' + (at.days >= 7 ? '이번 주 달성' : (7 - inWeek) + '일 남음') + '</span></div>' +
      '<div class="streak-dots">' + [1,2,3,4,5,6,7].map(function (i) {
        return '<i class="' + (i <= inWeek ? 'on' : '') + '"></i>';
      }).join('') + '</div>' +
      '<p class="small muted" style="margin-top:9px;line-height:1.55">7일 연속 출석하면 <b>유료 챕터 1개를 24시간 열람</b>할 수 있는 권한을 받습니다. 24시간이 지나면 다시 잠깁니다.</p>' +
      '<div class="stat-line" style="margin-top:8px"><span>출석 보호권</span><b>' + (at.freezes || 0) + ' / ' + FREEZE_MAX + '장</b></div>' +
      '<p class="small muted" style="margin-top:7px;line-height:1.5">연속 ' + FREEZE_EVERY + '일마다 보호권 1장이 쌓입니다. 하루를 빼먹어도 보호권이 있으면 연속 출석이 이어집니다(최대 ' + FREEZE_MAX + '장).</p>' +
      (at.passes > 0
        ? '<div class="passchip">무료 열람권 ' + at.passes + '장 보유 · 전자책 잠금 챕터에서 사용</div>'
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
          return '<div class="rlog-row"><span class="rl rl-' + esc(r.code) + '">' + esc(r.label || '기타') + '</span>' +
            '<span class="rt">' + esc((pp ? pp.question : r.pid).slice(0, 20)) + '…<em>' + dayLabel(r.ts) + '</em></span></div>';
        }).join('') + '</div>';
      })() +
      (DEMO ? '<button class="sim-btn" data-act="review-sim"' + (reviewCount ? '' : ' disabled') + '>운영자 승인 시뮬레이션</button>' : '') +
      '</div></section>';

    /* 내 출제 지분이 쌓이는 화면 */
    var mySh = myShares();
    html += '<section class="sec"><div class="sec-head"><h2>내 출제 지분</h2><span class="more">시즌 누적</span></div>' +
      '<div class="card" style="padding:14px 16px">';
    if (!mySh.list.length) {
      html += '<p class="small muted" style="line-height:1.55">아직 전자책에 실린 내 문제가 없어요. 문제를 내고 <b>유익함 2개</b>를 받으면 지분이 쌓입니다.</p>';
    } else {
      mySh.list.forEach(function (x) {
        html += '<div class="stat-line"><span>' + esc(x.q) + '</span><b>' + x.pct.toFixed(0) + '%</b></div>';
      });
      html += '<div class="stat-line strong"><span>이번 시즌 내 지분 합계</span><b>' + mySh.total.toFixed(0) + '%</b></div>' +
        '<div class="small muted" style="margin-top:6px;line-height:1.5">점수 = 유익함 × ' + USEFUL_WEIGHT + ' + 정답 수 · 문제당 ' + (CAP_PROBLEM * 100) + '% · 출제자당 시즌 ' + (CAP_AUTHOR * 100) + '% 상한</div>';
    }
    html += '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>출금</h2><span class="more">5,000P 단위</span></div>' +
      '<div class="card" style="padding:14px 16px">' +
      '<div class="stat-line"><span>출금 가능 금액</span><b>' + fmtNum(state.points) + 'P</b></div>' +
      '<div class="stat-line"><span>정산 방식</span><b>전자책 판매 수익 기반</b></div>' +
      '<button class="btn block" style="margin-top:6px" data-act="withdraw"' + (gap > 0 ? ' disabled' : '') + '>' +
      (gap > 0 ? fmtNum(gap) + 'P 더 모으면 출금 신청' : '출금 신청하기') + '</button>' +
      '<p class="small muted" style="margin-top:9px;line-height:1.5">실제 정산은 사업자등록과 결제사(PG) 심사 이후에 열립니다. 지금은 화면 동작을 확인하는 시뮬레이션입니다.</p>' +
      '</div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>적립 내역</h2><span class="more">' + state.ledger.length + '건</span></div>' +
      '<div class="card" style="padding:2px 16px"><div class="ledger">';
    var rows = state.ledger.slice().sort(function (a, b) { return b.ts - a.ts; });
    if (!rows.length) html += '<div class="empty" style="border:0">아직 내역이 없습니다.</div>';
    rows.forEach(function (e) {
      var sign = e.amount > 0 ? '+' : (e.amount < 0 ? '−' : '');
      var cls = e.status === 'pending' ? 'hold' : (e.status === 'rejected' ? 'cancel' : (e.amount > 0 ? 'plus' : 'minus'));
      var iconMap = { solve: '✓', author: '✎', defense: '★', payout: '₩', seize: '!', withdraw: '↓' };
      var statusTxt = e.status === 'pending' ? ' · 검증 대기' : (e.status === 'rejected' ? ' · 운영자 회수' : '');
      html += '<div class="led-row"><span class="ic">' + (iconMap[e.kind] || '·') + '</span>' +
        '<span class="tx"><span class="l">' + esc(e.label) + '</span><span class="d">' + dayLabel(e.ts) + statusTxt + '</span></span>' +
        '<span class="am ' + cls + '">' + (e.amount > 0 ? '+' : (e.amount < 0 ? '−' : '')) + Math.abs(e.amount) + 'P</span></div>';
    });
    html += '</div></div></section>';

    html += '<section class="sec"><div class="sec-head"><h2>규칙</h2></div>' +
      '<div class="rules" style="margin-top:0"><ul>' +
      '<li>전문 방 정답 <b>+5P</b> · 출제 <b>+5P</b>(유익함 2개 시 확정)</li>' +
      '<li>무료 방(상식·넌센스) 정답 <b>+1P</b> · 유입용이라 적립이 작습니다</li>' +
      '<li>방어 <b>+1P</b> · 도전자가 오답·시간초과로 놓치거나 48시간 미해결이면 출제자에게 적립</li>' +
      '<li>포인트 1P는 1원으로 계산합니다. 신고 3회가 쌓이면 문제는 자동 비공개(검토 대기)되고, 포인트 회수는 운영자 승인 후에 진행됩니다.</li>' +
      '<li>신고는 <b>직접 도전한 문제</b>만 가능하고, 내가 낸 문제는 신고할 수 없습니다. 사유(틀린 정답·스팸·욕설·기타)를 골라 접수합니다.</li>' +
      '<li>내가 낸 문제는 직접 풀어도 포인트·방어 적립이 없습니다.</li>' +
      '<li>유익함은 <b>직접 푼 문제</b>에만, 하루 ' + USEFUL_DAILY + '개까지 줄 수 있습니다.</li>' +
      '<li>틀린 문제는 홈의 <b>틀린 문제 다시 풀기</b>에서 다시 풀 수 있습니다. 맞히면 복습 목록에서 빠지고 하루 ' + REVIEW_DAILY + '문제까지 1P가 적립됩니다.</li>' +
      '<li>책에 실린 문제가 ' + VBADGE_MIN + '개 이상인 출제자에게는 랭킹·전자책에 <b>검증 출제자</b> 배지가 붙습니다.</li>' +
      '<li>연속 ' + FREEZE_EVERY + '일마다 출석 보호권 1장(최대 ' + FREEZE_MAX + '장). 하루 빼먹어도 보호권이 있으면 연속이 이어집니다.</li>' +
      '<li>출석·출제 한도는 기기 시계를 돌려도 늘어나지 않습니다(경과 20시간 미만은 새 날로 세지 않음).</li>' +
      '<li>최소 출금 ' + fmtNum(MIN_WITHDRAW) + 'P, 계좌이체 수수료를 고려한 단위입니다.</li>' +
      '<li>미해결 문제는 48시간 뒤 정답이 자동 공개됩니다.</li>' +
      '<li>지금 화면의 문제·랭킹·판매 권수는 데모용 샘플입니다.</li>' +
      '</ul></div>' +
      '<div style="text-align:center;margin-top:18px">' +
      (DEMO
        ? '<button class="sim-btn" data-act="reset">데모 데이터 초기화</button> ' +
          '<button class="sim-btn" data-act="demo-off">데모 모드 끄기</button>'
        : '<button class="sim-btn" data-act="demo-on">데모 모드 켜기 (시뮬레이션 버튼)</button>') +
      '</div>' +
      '</section>';

    return html;
  }

  /* ---------- 렌더 ---------- */
  function render() {
    var screen = $('#screen');
    var y = screen.scrollTop;
    if (ui.tab === 'rooms') screen.innerHTML = ui.roomId ? viewRoom() : viewRooms();
    else if (ui.tab === 'add') screen.innerHTML = viewAdd();
    else if (ui.tab === 'ebook') screen.innerHTML = viewEbook();
    else screen.innerHTML = viewPoints();
    screen.scrollTop = y;
    renderAppbar();
    renderTabbar();
    renderOverlay();
  }

  /* ---------- 퀴즈 오버레이 ---------- */
  var quizTimer = null;

  /* ---------- 10초 챌린지 결과 ---------- */
  function fmtSec(ms) {
    if (ms == null || !isFinite(ms)) return '';
    return ms < 1000 ? '1초 이내' : (ms / 1000).toFixed(1) + '초';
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
    return '오늘 ' + st.n + '문제 정답' + (st.avg != null ? ' · 평균 ' + fmtSec(st.avg) : '');
  }
  function appUrl() {
    return location.origin + location.pathname;
  }
  /* 카톡·오픈채팅·커뮤니티에 그대로 붙여넣는 문구. 가려진 문제의 본문은 절대 넣지 않는다. */
  function challengeText(pid) {
    var head = '🧠 10초 현장 퀴즈 챌린지';
    var st = solveStats();
    var stat = st.n > 0 ? statsLine() : '';
    if (!pid) {
      return head + '\n' + (stat || '현장 실무 지식, 10초 안에 풀어보세요') + '\n' +
        (stat ? '현장 실무 지식, 10초 안에 맞혀보세요\n' : '') + appUrl() + '\n#현장지식퀴즈북';
    }
    var p = findProblem(pid);
    if (!p) return '';
    var r = roomOf(p.roomId);
    var correct = state.picks[pid] === p.answer;
    var ms = correct ? solveMs(pid) : null;
    var mine = (correct ? '정답' : '이번엔 못 맞힘') + (ms != null ? ' · ' + fmtSec(ms) : '');
    return head + '\n' + r.emoji + ' ' + r.name + ' · ' + mine + '\n' +
      (stat ? stat + '\n' : '') +
      '이 문제, 10초 안에 맞힐 수 있나요?\n' + shareLink(p.id) + '\n#현장지식퀴즈북';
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
      '<a class="g-btn" href="' + GUIDE_URL + '" target="_blank" rel="noopener noreferrer">무료로 보기</a>' +
      '<a class="g-link" href="' + GUIDE_SAMPLE_URL + '" target="_blank" rel="noopener noreferrer">영문 맛보기 PDF 14쪽</a>' +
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
    var t0 = Date.now();
    if (ui.quiz) ui.quiz.startedAt = t0;
    clearInterval(quizTimer);
    paintTimer(span, span);
    quizTimer = setInterval(function () {
      if (!ui.quiz || ui.quiz.blind) { clearInterval(quizTimer); return; }
      var rem = span - (Date.now() - t0) / 1000;
      if (rem <= 0) {
        clearInterval(quizTimer);
        paintTimer(0, span);
        answerQuiz(-1, true);
        return;
      }
      paintTimer(rem, span);
    }, 80);
  }

  function openQuiz(pid) {
    var p = findProblem(pid);
    if (!p) return;
    var answered = !!state.solved[pid];
    var blind = mustBlind(p);
    var seenAt = (state.reveals || {})[pid];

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
      ui.quiz = { id: pid, answered: false, blind: false, choice: null, timedOut: false };
      renderOverlay();
      startQuizTimer(leftMs);
      return;
    }

    ui.quiz = {
      id: pid, answered: answered, blind: blind,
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

  function recordAnswer(p, idx, timedOut, ms, review) {
    var correct = !timedOut && idx === p.answer;
    /* 내가 낸 문제는 직접 풀어도 포인트·방어 적립 없음 (자기 적립 어뷰징 차단) */
    if (p.mine) {
      state.solved[p.id] = true;
      state.tried[p.id] = true;
      state.picks[p.id] = idx;
      if (state.reveals) delete state.reveals[p.id];
      return { correct: correct, gain: 0, self: true };
    }
    state.solved[p.id] = true;
    state.picks[p.id] = idx;
    if (state.reveals) delete state.reveals[p.id];

    /* 복습 모드 — 이미 한 번 본 문제를 다시 푸는 것.
       문제의 풀이 수·방어 수는 건드리지 않고, 맞히면 복습 목록에서 빠지며
       하루 3문제까지 1P를 준다(같은 문제는 한 번만). */
    if (review) {
      if (!correct) return { correct: false, gain: 0, review: true };
      if (!has(state.wrong, p.id)) return { correct: true, gain: 0, review: true, done: true };
      delete state.wrong[p.id];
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
    if (correct) {
      delete state.wrong[p.id];
      if (!first || hasSolveRecord(p.id)) { gain = 0; return { correct: true, gain: 0, repeat: true }; }
      p.solves = (p.solves || 0) + 1;
      state.points += gain;
      addLedger('정답 적립 · ' + roomOf(p.roomId).name, gain, 'solve', {
        problemId: p.id, roomId: p.roomId,
        ms: (ms == null || !isFinite(ms)) ? undefined : Math.round(Math.max(0, Math.min(BLIND_MS, ms)))
      });
    } else {
      if (first) p.defenses = (p.defenses || 0) + 1;
      state.wrong[p.id] = true;
    }
    return { correct: correct, gain: gain };
  }

  /* 이 문제로 이미 적립된 정답 기록이 있는가 (적립 내역 기준) */
  function hasSolveRecord(pid) {
    return state.ledger.some(function (e) {
      return e.problemId === pid && e.kind === 'solve' && e.status !== 'rejected';
    });
  }

  /* ---------- 오답 복습 ---------- */
  function wrongList() {
    return state.problems.filter(function (p) {
      return has(state.wrong, p.id) && !isHidden(p) && !p.mine && !roomOf(p.roomId).free;
    });
  }
  function openReview(pid) {
    var p = findProblem(pid);
    if (!p || !has(state.wrong, p.id) || isHidden(p)) return;
    clearInterval(quizTimer);
    ui.quiz = { id: pid, answered: false, blind: false, choice: null, timedOut: false, review: true, gain: 0 };
    renderOverlay();
    startQuizTimer();
  }
  function nextReview(excludeId) {
    var list = wrongList().filter(function (p) { return p.id !== excludeId; });
    list.sort(function (a, b) { return b.createdAt - a.createdAt; });
    return list[0] || null;
  }

  function answerQuiz(idx, timedOut) {
    if (!ui.quiz || ui.quiz.answered) return;
    clearInterval(quizTimer);
    var p = findProblem(ui.quiz.id);
    if (!p) return;
    var elapsed = ui.quiz.startedAt ? (Date.now() - ui.quiz.startedAt) : null;
    var res = recordAnswer(p, idx, timedOut, elapsed, !!ui.quiz.review);
    ui.quiz.answered = true;
    ui.quiz.choice = idx;
    ui.quiz.timedOut = !!timedOut;
    ui.quiz.gain = res.gain || 0;
    ui.quiz.reviewDone = !!res.done;
    save();
    render();
    if (res.self) toast(res.correct ? '정답입니다. 내가 낸 문제는 직접 풀어도 적립되지 않아요.' : '내가 낸 문제는 직접 풀어도 적립되지 않아요.');
    else if (res.review) {
      if (res.correct) toast(res.gain ? '복습 완료 · +' + res.gain + 'P' : '복습 완료. 이 문제는 복습 목록에서 빠졌어요.');
      else if (timedOut) toast('시간 초과! 해설을 보고 다시 도전해 보세요.');
      else toast('아직이에요. 해설을 보고 다시 도전해 보세요.');
    }
    else if (res.repeat) toast('이 문제는 이미 적립된 문제예요.');
    else if (res.correct) toast('정답이에요. +' + res.gain + 'P 적립됐습니다.');
    else if (timedOut) toast('시간 초과! 해설을 확인해 보세요.');
    else toast('아쉬워요. 해설을 확인해 보세요.');
  }

  function viewQuiz() {
    var q = ui.quiz;
    var p = findProblem(q.id);
    if (!p) return '';
    var r = roomOf(p.roomId);
    var answered = q.answered;
    var correct = answered && q.choice === p.answer;

    var html = '<div class="quiz">';
    html += '<div class="quiz-top"><span class="roomtag">' + r.emoji + ' ' + esc(r.name) +
      (r.free ? ' · 무료 방' : '') + (q.review ? ' · 복습' : '') + '</span><span class="spacer"></span>' +
      '<button class="icon-btn" data-act="quiz-close" aria-label="닫기">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>';

    html += '<div class="quiz-scroll">';

    if (q.blind) {
      /* 미해결 문제: 본문을 DOM에 넣지 않고 도전 전까지 가려 둔다 */
      var leftToReveal = p.createdAt + REVEAL_MS - Date.now();
      html += '<div class="blind-gate">' +
        '<div class="bg-ic">🔒</div>' +
        '<h2 class="bg-h">아직 아무도 못 푼 문제예요</h2>' +
        '<p class="bg-p">도전하기를 누르는 순간 문제가 열리고 <b>10초</b> 타이머가 시작됩니다.<br>검색할 시간은 없습니다.</p>' +
        '<div class="bg-meta"><span>출제 ' + (p.mine ? '내가 낸 문제' : esc(p.author)) + '</span>' +
        '<span>유익함 ' + p.useful + '</span><span>방어 ' + (p.defenses || 0) + '회</span></div>' +
        '<div class="bg-cd">' + fmtHMS(leftToReveal) + ' 뒤 정답 자동 공개</div>' +
        '</div>';
      html += '<div class="quiz-note" style="margin-top:16px">' +
        '<div>누구나 검색할 수 있는 문제로 점수를 만들 수 없게, 열람 시점부터 시간을 셉니다.</div>' +
        '<div>이미 열어본 문제는 남은 시간만 주어집니다.</div>' +
        '</div>';
    } else if (!answered) {
      if (q.review) {
        html += '<div class="review-note">🔁 <b>복습</b> · 이미 본 문제예요. 맞히면 복습 목록에서 빠지고 <b>+' + REVIEW_POINT + 'P</b>(하루 ' + REVIEW_DAILY + '문제까지)를 받습니다.</div>';
      }
      html += '<div class="timer-wrap"><div class="timer" id="timerWrap">' +
        '<svg width="54" height="54" viewBox="0 0 54 54"><circle cx="27" cy="27" r="23" fill="none" stroke="#eef0f4" stroke-width="4"/>' +
        '<circle id="timerRing" cx="27" cy="27" r="23" fill="none" stroke="#2b59ff" stroke-width="4" stroke-linecap="round" stroke-dasharray="144.5" stroke-dashoffset="0"/></svg>' +
        '<div class="num" id="timerNum">10</div></div>' +
        '<div class="timer-label">' + (q.review ? '10초 안에 다시 고르면 복습 완료.<br>해설은 이미 본 그대로예요.' : '10초 안에 답을 골라야 적립됩니다.<br>검색할 시간은 없어요.') + '</div></div>';

      html += '<h1 class="q-big">' + esc(p.question) + '</h1>';
      html += '<div class="qmeta"><span>출제 ' + (p.mine ? '내가 낸 문제' : esc(p.author)) + '</span><span>유익함 ' + p.useful + '</span><span>푼 사람 ' + p.solves + '</span></div>';
      if (p.promo) html += '<div class="qpromo">' + esc(p.promo) + '</div>';
      html += '<div class="quiz-fill"></div>';
      html += '<div class="opts">';
      p.options.forEach(function (o, i) {
        html += '<button class="opt" data-act="answer" data-idx="' + i + '"><span class="key">' + (i + 1) + '</span><span>' + esc(o) + '</span></button>';
      });
      html += '</div>';
      var rate = r.free ? 1 : 5;
      html += q.review
        ? '<div class="quiz-note"><div>복습 · 정답을 맞히면 <b>+' + REVIEW_POINT + 'P</b>, 틀리면 해설만 열립니다</div>' +
          '<div>이미 ' + p.solves + '명이 맞힌 문제입니다 · 유익함 ' + p.useful + '개</div></div>'
        : '<div class="quiz-note">' +
          '<div>정답 <b>+' + rate + 'P</b> · 오답과 시간 초과는 해설만 열립니다</div>' +
          (p.solves === 0
            ? '<div>아직 아무도 못 푼 문제 · <b>' + fmtHMS(p.createdAt + REVEAL_MS - Date.now()) + '</b> 뒤 정답 자동 공개</div>'
            : '<div>지금까지 ' + p.solves + '명이 도전했고, 유익함 ' + p.useful + '개를 받았습니다</div>') +
          '</div>';
    } else {
      var verdict = correct ? '정답입니다' : (q.timedOut ? '시간 초과' : '오답입니다');
      if (q.review) verdict = correct ? '복습 완료' : '아직이에요';
      var shownGain = q.review ? (q.gain || 0) : (correct ? (r.free ? 1 : 5) : 0);
      html += '<div class="result-head"><span class="verdict ' + (correct ? 'ok' : 'no') + '">' + verdict + '</span>' +
        (shownGain > 0 ? '<span class="gain">+' + shownGain + 'P</span>' : '') + '</div>';
      if (q.review) {
        html += '<div class="review-res">' + (correct
          ? '이 문제는 복습 목록에서 빠졌습니다.' + (q.gain ? ' +' + q.gain + 'P 적립.' : '')
          : '아직 복습 목록에 남아 있어요. 해설을 보고 다시 도전해 보세요.') + '</div>';
      }
      html += '<h1 class="q-big" style="margin-top:10px">' + esc(p.question) + '</h1>';
      html += '<div class="opts">';
      p.options.forEach(function (o, i) {
        var cls = 'opt';
        if (i === p.answer) cls += ' correct';
        else if (i === q.choice) cls += ' wrong';
        else cls += ' dim';
        html += '<div class="' + cls + '"><span class="key">' + (i + 1) + '</span><span>' + esc(o) + '</span></div>';
      });
      html += '</div>';

      html += '<div class="explain"><div class="lab">정답</div>' +
        '<div class="ans">' + (p.answer + 1) + '. ' + esc(p.options[p.answer]) + '</div>' +
        '<p>' + esc(p.explain) + '</p></div>';

      var usefulOn = !!state.usefulByMe[p.id];
      var reportOn = !!state.reportsByMe[p.id];
      html += '<div class="fb">' +
        '<button class="' + (usefulOn ? 'on' : '') + '" data-act="useful" data-pid="' + esc(p.id) + '">유익함 ' + p.useful + '</button>' +
        '<button class="' + (reportOn ? 'on' : '') + '" data-act="report" data-pid="' + esc(p.id) + '">엉터리 신고 ' + p.reports + '/3</button>' +
        '</div>';
      html += '<p class="small muted" style="margin-top:10px;line-height:1.55">유익함 2개를 받은 문제만 전자책에 실립니다. 신고 3회가 쌓이면 자동 비공개(검토 대기)로 전환되고, 포인트 회수는 운영자 승인 후에 진행됩니다.</p>';

      /* 10초 챌린지 결과 — 카톡·오픈채팅에 그대로 붙여넣는 문구를 복사한다 */
      var myMs = correct ? solveMs(p.id) : null;
      var todayStat = solveStats();
      html += '<div class="challenge">' +
        '<div class="ch-top"><span class="ch-k">10초 챌린지</span>' +
        '<span class="ch-stat">' + verdict + (myMs != null ? ' · ' + fmtSec(myMs) : '') + '</span></div>' +
        (todayStat.n > 1 ? '<div class="ch-today">' + statsLine() + '</div>' : '') +
        '<button class="ch-btn" data-act="challenge-copy" data-pid="' + esc(p.id) + '">결과 복사 · 카톡에 붙여넣기</button>' +
        '<button class="share-btn ch-share" data-act="share" data-pid="' + esc(p.id) + '">공유 시트 열기</button>' +
        '</div>';

      /* 정답·해설을 다 본 뒤에만 — 로봇·제조현장 방에서 현장 가이드로 이어진다 */
      if (p.roomId === 'robot' || p.roomId === 'factory') html += guideBanner();
    }

    html += '</div>';

    html += '<div class="quiz-foot">';
    if (q.blind) {
      html += '<button class="btn sec" data-act="quiz-close">나가기</button>' +
        '<button class="btn" data-act="reveal-challenge">도전하기 · 10초 시작</button>';
    } else if (answered) {
      if (q.review) {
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
        '<button class="btn" data-act="skip" disabled id="skipBtn">답을 고르면 적립</button>';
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
  function qaHtml(p, n) {
    return '<div class="qa"><div class="q"><span class="qn">Q' + (n + 1) + '</span><span>' + esc(p.question) + '</span></div>' +
      '<div class="a">' + esc(p.options[p.answer]) + '</div>' +
      '<p class="ex">' + esc(p.explain) + '</p>' +
      '<div class="by">' + (p.mine ? '내가 낸 문제' : esc(p.author)) + vBadge(p.mine ? 'me' : p.author) + (p.promo ? ' · ' + esc(p.promo) : '') +
      ' · 유익함 ' + p.useful + '</div></div>';
  }

  function viewReader() {
    var verified = state.problems.filter(isBookProblem);
    var chapters = ROOMS.filter(function (r) { return !r.free; }).map(function (r) {
      var items = verified.filter(function (p) { return p.roomId === r.id; });
      return {
        room: r,
        items: items.filter(function (p) { return !p.deep; }),
        deep: items.filter(function (p) { return p.deep; })
      };
    }).filter(function (c) { return c.items.length > 0 || c.deep.length > 0; });

    var html = '<div class="reader"><div class="reader-top">' +
      '<button class="icon-btn" data-act="close-reader" aria-label="닫기">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<span class="ttl">현장에서 배운 것들 · 2026</span>' +
      '<span class="pg">' + verified.length + '문항</span></div>' +
      '<div class="reader-scroll">';

    html += '<div class="r-cover"><div class="k">FIELD KNOWLEDGE VOL.1</div>' +
      '<h2>현장에서 배운 것들<br>2026 실무 지식</h2>' +
      '<div class="v">현장 엔지니어·주방장·전기기사가 직접 남긴 ' + verified.length + '문항</div>' +
      '<div class="rule"></div>' +
      '<div class="small muted">유익함 검증을 통과한 문제만 실시간으로 편찬됩니다.<br>마지막 갱신 ' + dayLabel(Date.now()) + '</div></div>';

    html += '<div class="r-toc"><h3>목차</h3><ol>';
    chapters.forEach(function (c, i) {
      html += '<li><span class="i">' + pad(i + 1) + '</span><span>' + esc(c.room.name) +
        '<span class="s">' + c.items.length + '문항' + (c.deep.length ? ' + 심화 ' + c.deep.length : '') + ' · ' +
        (state.paid[c.room.id] ? '심화 포함' : (chapterOpen(c.room.id) === 'pass1h' ? '1시간 열람 중' : '심화 챕터 잠금')) + '</span></span></li>';
    });
    html += '</ol></div>';

    chapters.forEach(function (c, ci) {
      html += '<section class="chapter"><div class="chead"><div class="cnum">CHAPTER ' + pad(ci + 1) + '</div>' +
        '<h2>' + c.room.emoji + ' ' + esc(c.room.name) + '</h2>' +
        '<div class="csub">' + esc(c.room.intro) + '</div></div>';
      c.items.forEach(function (p, qi) {
        html += qaHtml(p, qi);
      });
      html += lockedBlock(c.room, c.deep);
      html += '</section>';
    });

    html += '<div style="margin-top:30px;text-align:center" class="small muted">— 끝 —</div>';
    /* 전자책을 끝까지 읽은 사람에게만 현장 가이드로 이어진다 */
    html += guideBanner();
    html += '</div></div>';
    return html;
  }

  /* 긴급 열람 묶음을 이미 산 사람의 소장판 차액 (누적 19,000원을 넘지 않게) */
  function upgradePrice() {
    return Math.max(0, PRICE - Math.min(num(state.passSpend, 0, 0, PRICE), PRICE));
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
      '<span class="dh-n">' + list.length + '문항</span></div>';

    if (open === 'paid') {
      return '<div class="locked unlocked">' + head + body +
        '<div class="small" style="line-height:1.7;color:#2f5d4a">전체 소장판에 포함된 심화 챕터입니다. 계속 열람할 수 있습니다.</div></div>';
    }
    if (open === 'pass24' || open === 'pass1h') {
      var until = open === 'pass24' ? state.passes24[room.id] : state.shortPass[room.id];
      return '<div class="locked unlocked">' + head + body +
        '<div class="small" style="line-height:1.7;color:#2f5d4a">' +
        (open === 'pass24' ? '24시간 열람권' : '긴급 열람 1회') + '로 열린 심화 챕터입니다.<br>' +
        '<span class="pass-left" data-pass-left="' + until + '">남은 시간 ' + fmtLeft(passLeft(room.id)) + '</span>' +
        ' 후 다시 잠깁니다.</div></div>';
    }
    return '<div class="locked">' +
      '<div class="blur" aria-hidden="true">' +
      (list.length
        ? list.map(function (p) { return esc(p.question); }).join('<br>')
        : '심화 문항을 준비 중입니다.') +
      '</div>' +
      '<div class="veil"><div class="lockic">🔒</div>' +
      '<div class="lt">' + esc(room.deep) + '</div>' +
      '<div class="ls">이 분야 심화 ' + list.length + '문항 · 유료 챕터<br>긴급 열람 1회=1시간 · 3회 2,700원</div>' +
      '<div class="buy-opts">' +
      (uses > 0
        ? '<button class="buy" data-act="use-1h" data-room="' + room.id + '">긴급 열람 1회 사용 · 남은 ' + uses + '회</button>'
        : '<button class="buy" data-act="buy-1h" data-room="' + room.id + '">긴급 열람 3회 묶음 · ' + fmtNum(PASS_PRICE) + '원</button>') +
      '<button class="buy ghost" data-act="buy" data-room="' + room.id + '">' +
      (function () {
        var up = upgradePrice();
        return (up > 0 && up < PRICE)
          ? '소장판 업그레이드 · 나머지 ' + fmtNum(up) + '원 <span class="small muted">(이미 낸 ' + fmtNum(PRICE - up) + '원 차감)</span>'
          : '전체 소장판 · ' + fmtNum(PRICE) + '원';
      })() + '</button>' +
      ((state.attend && state.attend.passes > 0)
        ? '<button class="buy pass-buy" data-act="use-pass" data-room="' + room.id + '">무료 열람권 사용 · 24시간</button>'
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
    if (ui.sheet === 'withdraw') html += withdrawSheet();
    else if (ui.sheet === 'report') html += reportSheet();
    root.innerHTML = html;

    var appbar = $('#appbar');
    if (ui.quiz || ui.reader) appbar.style.visibility = 'hidden';
    else appbar.style.visibility = '';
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
      chips += '<button class="chip' + (amt === all ? ' on' : '') + '" data-act="w-amt" data-v="' + all + '">전액 ' + fmtNum(all) + 'P</button>';
    }
    return '<div class="sheet-wrap" data-act="sheet-close"><div class="sheet" data-stop="1">' +
      '<h3>출금 신청</h3><div class="sub">최소 ' + fmtNum(MIN_WITHDRAW) + 'P부터 신청할 수 있어요.</div>' +
      '<div class="amt-opts">' + chips + '</div>' +
      '<div class="rows"><div class="row"><span>출금 포인트</span><b>' + fmtNum(amt) + 'P</b></div>' +
      '<div class="row"><span>입금 계좌</span><b>등록 계좌 · 시뮬레이션</b></div>' +
      '<div class="row"><span>신청 후 잔액</span><b>' + fmtNum(Math.max(0, state.points - amt)) + 'P</b></div></div>' +
      '<div class="acts"><button class="btn sec" data-act="sheet-close">취소</button>' +
      '<button class="btn" data-act="w-confirm" data-v="' + amt + '">신청하기</button></div>' +
      '</div></div>';
  }

  function openReportSheet(pid) {
    var p = findProblem(pid);
    if (!p) return;
    if (state.reportsByMe[pid]) { toast('이미 신고한 문제예요.'); return; }
    if (isHidden(p)) { toast('이미 비공개·검토 중인 문제예요.'); return; }
    if (p.mine) { toast('내가 낸 문제는 신고할 수 없어요.'); return; }
    if (!state.solved[pid]) { toast('직접 도전한 뒤에만 신고할 수 있어요.'); return; }
    ui.reportPid = pid;
    ui.reportReason = '';
    ui.reportNote = '';
    ui.sheet = 'report';
    renderOverlay();
  }

  /* 신고 사유 선택 시트 — 사유 없는 신고를 막아 운영자 검토 비용을 줄인다 */
  function reportSheet() {
    var p = findProblem(ui.reportPid);
    if (!p) return '';
    var picked = ui.reportReason || '';
    return '<div class="sheet-wrap" data-act="sheet-close"><div class="sheet" data-stop="1">' +
      '<h3>신고 사유 선택</h3>' +
      '<div class="sub">접수된 사유는 운영자 검토 화면에 그대로 표시됩니다.</div>' +
      '<div class="reason-list">' +
      REPORT_REASONS.map(function (r) {
        return '<button class="reason' + (picked === r.code ? ' on' : '') + '" data-act="report-reason" data-code="' + r.code + '" aria-pressed="' + (picked === r.code ? 'true' : 'false') + '">' +
          '<span class="rdot"></span><span class="rtx"><span class="rt">' + esc(r.label) + '</span>' +
          '<span class="rs">' + esc(r.hint) + '</span></span></button>';
      }).join('') + '</div>' +
      '<div class="reason-sum">' + esc(p.question.slice(0, 34)) + (p.question.length > 34 ? '…' : '') +
      ' · 지금까지 신고 ' + p.reports + '/3</div>' +
      '<input type="text" class="field" id="reportNote" maxlength="60" autocomplete="off" value="' + esc(ui.reportNote || '') + '" ' +
      'placeholder="한 줄 메모 (선택) — 예: 해설의 압력 단위가 틀렸어요">' +
      '<div class="acts"><button class="btn sec" data-act="sheet-close">취소</button>' +
      '<button class="btn" data-act="report-submit"' + (picked ? '' : ' disabled') + '>' +
      (picked ? '신고 접수' : '사유를 고르면 접수') + '</button></div>' +
      '</div></div>';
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
    var text = '현장지식 퀴즈북 · ' + roomOf(p.roomId).name + '\n' +
      (blind ? '아직 아무도 못 푼 문제. 10초 안에 도전해 보세요.' : '"' + p.question + '"\n10초 안에 정답을 골라보세요.');
    if (navigator.share) {
      navigator.share({ title: '현장지식 퀴즈북', text: text, url: url }).then(function () {
        toast('공유했어요.');
      }, function () { /* 사용자가 취소 */ });
      return;
    }
    copyText(text + '\n' + url).then(function (ok) {
      toast(ok ? '공유 링크를 복사했어요.' : '공유 링크: ' + url);
    });
  }
  /* ?p=<문제ID> 로 들어오면 그 문제를 바로 연다 (가려진 문제면 게이트부터) */
  function handleDeepLink() {
    var pid = '';
    try { pid = new URLSearchParams(location.search).get('p') || ''; } catch (e) { pid = ''; }
    /* 앱이 만드는 id 문자만 받는다 (길이·문자 집합 제한) */
    pid = String(pid).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    if (!pid) return false;
    var p = findProblem(pid);
    if (!p) { toast('공유된 문제를 찾을 수 없어요. 데모 데이터가 초기화됐을 수 있어요.'); return false; }
    ui.tab = 'rooms';
    ui.roomId = p.roomId;
    if (isHidden(p)) { toast('이 문제는 지금 공개되지 않아요.'); render(); return true; }
    openQuiz(p.id);
    return true;
  }

  /* ---------- 이벤트 ---------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');

    /* 시트 바깥을 눌러 닫기 (내부 클릭은 무시) */
    if (act === 'sheet-close' && ev.target.closest('[data-stop]')) return;

    switch (act) {
      case 'tab':
        ui.tab = t.getAttribute('data-tab');
        ui.roomId = null;
        $('#screen').scrollTop = 0;
        render();
        break;
      case 'go-points':
        ui.tab = 'points'; ui.roomId = null; $('#screen').scrollTop = 0; render();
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
      case 'room-back':
        ui.roomId = null; $('#screen').scrollTop = 0; render();
        break;
      case 'quiz':
        openQuiz(t.getAttribute('data-pid'));
        break;
      case 'review':
        openReview(t.getAttribute('data-pid'));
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
        renderOverlay();
        break;
      case 'close-reader':
        ui.reader = null;
        renderOverlay();
        break;
      case 'buy':
        buyRoom(t.getAttribute('data-room'));
        break;
      case 'buy-1h':
        buyPassBundle();
        break;
      case 'use-1h':
        useShort(t.getAttribute('data-room'));
        break;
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
        ui.sheet = null;
        renderOverlay();
        break;
      case 'pick-room':
        ui.addRoom = t.getAttribute('data-room');
        [].forEach.call(document.querySelectorAll('#roomChips .chip'), function (c) {
          c.classList.toggle('on', c.getAttribute('data-room') === ui.addRoom);
        });
        break;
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
    if (ev.target.id === 'reportNote') {
      ui.reportNote = ev.target.value;
    }
    if (ev.target.id === 'f-q') {
      var n = ev.target.value.trim().length;
      var el = document.getElementById('qLen');
      if (el) { el.textContent = n; el.style.color = n >= 10 ? '#0e9f6e' : '#d43b3b'; }
    }
    if (ev.target.id === 'f-ex') {
      var m = ev.target.value.trim().length;
      var el2 = document.getElementById('exLen');
      if (el2) { el2.textContent = m; el2.style.color = m >= 10 ? '#0e9f6e' : '#d43b3b'; }
    }
  });

  document.addEventListener('submit', function (ev) {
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
      return fail('오늘 출제 한도(' + DAILY_LIMIT + '문제)를 다 채웠어요. 내일 다시 가능합니다.');
    }

    var qEl = document.getElementById('f-q');
    var exEl = document.getElementById('f-ex');
    var q = clean(qEl.value);
    var ex = clean(exEl.value);
    var opts = [0, 1, 2, 3].map(function (i) { return clean(document.getElementById('opt-' + i).value); });

    if (q.length < 10) return fail('질문이 너무 짧아요. 10자 이상으로 적어 주세요. (' + q.length + '자)', qEl);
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

    /* 복붙·유사 문제 차단: 정규화 동일 또는 문자 유사도 85% 이상이면 반려 */
    var dup = state.problems.some(function (p) {
      return p.status !== 'seized' && (normKey(p.question) === normKey(q) || similarity(p.question, q) >= 0.85);
    });
    if (dup) return fail('같은·비슷한 질문이 이미 있어요. 다른 각도로 적어 주세요.');

    /* 한 줄 홍보에 링크·전화번호 금지 (스팸·외부 유도 차단) */
    var promoEl = document.getElementById('f-promo');
    var promo = promoEl ? clean(promoEl.value) : '';
    if (promo && /(https?:\/\/|www\.|\b\w+\.(com|net|kr|co|io|me)\b|\b01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}\b)/i.test(promo)) {
      return fail('한 줄 홍보에 링크·전화번호는 넣을 수 없어요. 가게명·지역·채널명만 적어 주세요.', promoEl);
    }
    if (promo) state.myPromo = promo;

    var p = {
      id: 'p-' + Date.now(), roomId: ui.addRoom, question: q, options: opts, answer: ui.correct,
      explain: ex, author: '크로옹', mine: true, createdAt: Date.now(),
      solves: 0, useful: 0, reports: 0, defenses: 0, promo: promo, status: 'open'
    };
    state.problems.unshift(p);
    state.created[todayKey()] = (state.created[todayKey()] || 0) + 1;
    addLedger('출제 포인트 · 검증 대기', 5, 'author', { status: 'pending', problemId: p.id, roomId: p.roomId });
    save();

    ui.tab = 'rooms'; ui.roomId = p.roomId;
    ui.correct = -1;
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

  function buyRoom(roomId) {
    if (chapterOpen(roomId) === 'paid') { toast('이미 소장 중인 챕터예요.'); return; }
    var up = upgradePrice();
    ROOMS.forEach(function (r) { if (!r.free) state.paid[r.id] = true; });
    save();
    render();
    toast((up > 0 && up < PRICE)
      ? '소장판 업그레이드 결제(시뮬레이션) · ' + fmtNum(PRICE) + '원 − ' + fmtNum(PRICE - up) + '원 = ' + fmtNum(up) + '원. 모든 심화 챕터가 계속 열립니다.'
      : fmtNum(PRICE) + '원 전체 소장판 결제(시뮬레이션). 모든 심화 챕터가 계속 열립니다.');
  }

  /* 긴급 열람 3회 묶음(2,700원) 결제 — 1회씩 챕터에서 사용 */
  function buyPassBundle() {
    state.shortUses = (state.shortUses || 0) + PASS_USES;
    state.passSpend = Math.min(PRICE, (state.passSpend || 0) + PASS_PRICE);
    save();
    render();
    toast(fmtNum(PASS_PRICE) + '원 긴급 열람 3회 묶음 결제(시뮬레이션). 1시간 열람 3회가 충전됐어요.');
  }

  function useShort(roomId) {
    if (chapterOpen(roomId) === 'paid') { toast('이미 소장 중인 챕터예요.'); return; }
    if ((state.shortUses || 0) <= 0) { toast('남은 긴급 열람이 없어요. 3회 묶음(2,700원)을 먼저 구매해 주세요.'); return; }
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
      els[i].textContent = fmtHMS(left) + ' 후 자동 공개';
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
    if (ui.quiz) { clearInterval(quizTimer); ui.quiz = null; render(); }
    else if (ui.reader) { ui.reader = null; renderOverlay(); }
    else if (ui.sheet) { ui.sheet = null; renderOverlay(); }
  });

  /* ---------- 시작 ---------- */
  var streakNow = ensureAttendance();
  if (sweep()) save();
  render();
  if (streakNow) {
    toast('7일 연속 출석 달성! 유료 챕터 24시간 열람권 1장이 지급됐어요.');
  }
  if (freezeUsedToday) {
    toast('어제 하루를 빼먹었지만 출석 보호권 1장으로 연속 출석이 이어졌어요.');
  }
  handleDeepLink();

  /* 서버(api) 모드면 시작할 때 서버 스냅숏을 당겨온다. 실패하면 로컬 캐시로 그대로 동작한다. */
  if (store && store.mode === 'api') {
    store.sync().then(function (res) {
      if (res && res.ok && res.state) { state = res.state; save(); render(); }
    });
  }

  /* 테스트·디버그용 (화면에는 영향 없음) */
  window.__app = {
    state: function () { return state; },
    ui: ui,
    demo: DEMO,
    shareLink: shareLink,
    challengeText: challengeText,
    solveStats: solveStats,
    wrong: function () { return wrongList().map(function (p) { return p.id; }); },
    verifiedCount: verifiedCount,
    dataStatus: function () { return store ? store.status() : null; },
    sync: function () { return store ? store.sync() : null; },
    reset: function () {
      clearStore();
      state = seedState(); ensureAttendance(); save(); render();
    }
  };
})();
