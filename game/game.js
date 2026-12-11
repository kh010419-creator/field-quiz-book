/* =============================================================================
   스마트 팩토리 타이쿤 — 게임 루프 · 경제 · 돌발 트러블슈팅 (Kroong Studio)
   ============================================================================= */
(function () {
  'use strict';

  /* ───────────────────────────── 미션 데이터 (현장 고장 시나리오) ─────────── */
  var MISSIONS = [
    {
      id: 'strobe', cells: ['pick', 'plc', 'spot'], reward: 240000,
      title: 'PNS 스트로브(UI[17]) 타이밍 불량',
      code: 'PNS STROBE · UO[17]',
      symptom: [
        '차종 판별 직후 로봇이 약 <b>150ms</b> 늦게 출발합니다.',
        '간헐적으로 <b>ABORT</b>가 재호출되어 같은 사이클이 두 번 돕니다.',
        '판넬 픽업 위치가 매번 3~5mm씩 어긋납니다.'
      ],
      hint: '래더 50번대\n· UO[17] 스트로브가 차종 번호(R0201) 세팅보다 먼저 ON\n· 스트로브 펄스 폭 80ms 유지 여부 확인\n· 차종 세팅 완료 → 스트로브 출력 순서',
      opts: [
        { t: '차종 번호 세팅이 끝난 뒤 스트로브를 출력하도록 래더 순서를 바꾸고 150ms 지연을 준다.', ok: true, why: '스트로브가 먼저 들어가면 로봇은 이전 차종 데이터로 출발합니다. 인터록(차종 세팅 완료 → 스트로브)과 지연 150ms가 정답입니다.' },
        { t: '로봇 속도를 100%에서 70%로 감속해 여유를 만든다.', ok: false, why: '증상(늦게 출발·ABORT 재호출)의 원인은 속도가 아니라 신호 순서입니다. 감속하면 택트만 늘어납니다.' },
        { t: '서보 앰프를 예비품으로 교체한다.', ok: false, why: '서보 알람이 없는데 앰프를 바꾸면 원인은 그대로 남고 다운타임만 길어집니다.' }
      ]
    },
    {
      id: 'carmatch', cells: ['spot', 'plc', 'pick'], reward: 260000,
      title: '차종 매치 에러 (SUB203 NEB)',
      code: 'SUB203 NEB · R0201/R0160',
      symptom: [
        'HMI에 <b>SUB203 NEB</b>가 뜨고 로봇이 다른 차종 프로그램을 잡습니다.',
        '<b>R0201</b>을 보내야 하는데 <b>R0160</b>으로 인식됩니다.',
        '차종 번호 <b>90</b>이 <b>26</b>으로 읽힙니다.'
      ],
      hint: 'PLC → 로봇 차종 비트\n· 차종 90 = 0101 1010 (SN07 + SN04 + SN02)\n· UO[17]에서 SNO7 비트가 누락 → 26(0001 1010)으로 읽힘\n· SN07 / UO[17] 매핑표 확인',
      opts: [
        { t: 'UO[17]의 SNO7 비트 매핑을 복구하고 차종을 다시 판별시킨다.', ok: true, why: '90이 26으로 읽히는 건 64비트(SN07)가 빠졌기 때문입니다. 매핑 복구 후 재판별이 정답입니다.' },
        { t: 'R0160 프로그램을 강제로 로드해 생산을 이어간다.', ok: false, why: '다른 차종 프로그램으로 계속 돌리면 지그·용접 좌표가 전부 틀어져 대량 불량이 됩니다.' },
        { t: '펜던트에서 프로그램 번호를 직접 입력한다.', ok: false, why: '임시방편일 뿐 다음 사이클에 같은 에러가 반복됩니다.' }
      ]
    },
    {
      id: 'studtip', cells: ['stud'], reward: 220000,
      title: '스터드 용접 불량 · 팁 마모',
      code: 'STUD WELD · TIP WEAR',
      symptom: [
        '스터드 인장 시험에서 <b>규격 미달</b>이 나옵니다.',
        '용접부가 검게 산화되고 스터드가 살짝 기웁니다.',
        '팁 끝 평탄부가 <b>4mm</b>를 넘게 벌어졌습니다.'
      ],
      hint: '스터드 용접기\n· 팁 평탄부 ∅4 → ∅6 이상이면 드레싱\n· 전류 12kA / 가압력 3.5kN 기준\n· 드레싱 후 3점 시험 용접',
      opts: [
        { t: '팁을 드레싱하고 전류·가압력을 재점검한 뒤 시험용접 3점으로 확인한다.', ok: true, why: '팁 평탄부가 벌어지면 접촉 저항이 올라가 용융이 부족합니다. 드레싱 → 전류/가압력 확인 → 시험용접이 표준 조치입니다.' },
        { t: '전류만 20% 올려서 붙여 본다.', ok: false, why: '마모된 팁에 전류만 올리면 스패터와 판넬 변형이 생깁니다.' },
        { t: '스터드 피더 호퍼를 비우고 새 스터드로 채운다.', ok: false, why: '스터드 자체보다 팁 접촉면 문제입니다.' }
      ]
    },
    {
      id: 'sealer', cells: ['sealer'], reward: 210000,
      title: '실러(Sealer) 토출 압력 저하',
      code: 'SEALER · PRESSURE LOW',
      symptom: [
        '비드 폭이 <b>4mm → 2mm</b>로 가늘어졌습니다.',
        '토출이 간헐적으로 끊겨 비드가 점선처럼 됩니다.',
        '펌프 압력이 <b>4.2 → 2.6 bar</b>로 떨어졌습니다.'
      ],
      hint: '실러 공급 유닛\n· 노즐 막힘 / 에어 라인 누설 / 압력 조절 밸브\n· 퍼지 후 압력 재확인\n· 비드 시험 토출로 폭·높이 확인',
      opts: [
        { t: '노즐을 퍼지하고 압력 조절 밸브·에어 라인 누설을 점검한 뒤 시험 토출한다.', ok: true, why: '압력 저하의 흔한 원인은 노즐 막힘과 라인 누설입니다. 퍼지 → 누설 점검 → 시험 토출 순으로 확인합니다.' },
        { t: '로봇 이송 속도를 2배로 올려 비드를 얇게 편다.', ok: false, why: '이미 가는 비드를 더 빠르게 지나가면 방수·방청 성능이 더 떨어집니다.' },
        { t: '실러 카트리지만 새것으로 교체한다.', ok: false, why: '카트리지가 비지 않았다면 압력 문제는 배관·밸브 쪽입니다.' }
      ]
    },
    {
      id: 'interlock', cells: ['plc', 'spot', 'jig'], reward: 200000,
      title: '안전 인터록 차단 (Safe_Cir Monitor1)',
      code: 'SAFE_CIR · EXT_IT',
      symptom: [
        '라인 전체가 정지하고 HMI에 <b>Safe_Cir Monitor1 fault</b>가 표시됩니다.',
        '펜스 도어 램프가 점멸하고 <b>EXT_IT</b> 신호가 끊겼습니다.',
        '로봇은 서보 ON 상태로 대기 중입니다.'
      ],
      hint: '안전 회로\n· 펜스 도어 / 라이트커튼 / 비상정지 체인\n· 구역 내 인원·공구 확인 후 도어 닫힘\n· 인터록 리셋 → 서보 ON 재확인',
      opts: [
        { t: '구역 안 인원과 공구를 확인하고 펜스 도어를 닫은 뒤 인터록을 리셋한다.', ok: true, why: '안전 회로는 열린 도어·차단된 라이트커튼에서 끊깁니다. 사람 확인 → 도어 닫힘 → 리셋이 정답입니다.' },
        { t: '인터록을 바이패스 점퍼로 막고 생산을 재개한다.', ok: false, why: '안전 장치 무력화는 중대 재해로 이어집니다. 절대 금지 조치입니다.' },
        { t: '메인 전원을 차단했다가 다시 투입한다.', ok: false, why: '원인이 남아 있으면 재투입 직후 같은 알람이 반복됩니다.' }
      ]
    },
    {
      id: 'fanuc', cells: ['spot', 'stud', 'pick'], reward: 280000,
      title: '화낙 SYST-016 / SRVO-062 알람',
      code: 'FANUC SYST-016 · SRVO-062',
      symptom: [
        '펜던트에 <b>SYST-016</b>과 <b>SRVO-062 BZAL</b>이 동시에 표시됩니다.',
        '축 위치가 풀린 듯 로봇이 홈 자세에서 벗어나 있습니다.',
        '전원 투입 때마다 같은 알람이 다시 뜹니다.'
      ],
      hint: 'FANUC 컨트롤러\n· SRVO-062 = 엔코더 배터리 방전(BZAL)\n· SYST-016 = 프로그램 실행/정지 상태 확인\n· 배터리 교체 후 마스터링 데이터 확인',
      opts: [
        { t: '프로그램 정지 상태를 확인하고 배터리 교체 후 마스터링을 재확인한 뒤 재개한다.', ok: true, why: 'BZAL은 배터리 방전으로 엔코더 위치가 소실된 상태입니다. 배터리 교체 → 마스터링 확인이 순서입니다.' },
        { t: '알람 리셋을 반복해 계속 돌린다.', ok: false, why: '위치가 풀린 채로 움직이면 충돌·치명 불량이 발생합니다.' },
        { t: '마스터 데이터를 초기화하고 바로 생산한다.', ok: false, why: '마스터링 없이 운전하면 좌표계가 전부 틀어집니다.' }
      ]
    },
    {
      id: 'jigclamp', cells: ['jig'], reward: 200000,
      title: '지그 클램프 미체결 · 판넬 밀림',
      code: 'JIG CLAMP · SENSOR',
      symptom: [
        '클램프 <b>#3</b> 센서가 체결을 감지하지 못합니다.',
        '판넬이 5mm 밀린 상태로 용접되어 변형이 발생합니다.',
        '에어 실린더 동작음이 약해졌습니다.'
      ],
      hint: '지그 클램프\n· 실린더 에어 압력 5kgf/㎠\n· 근접센서 갭 1.5mm\n· 재클램핑 후 판넬 유동 확인',
      opts: [
        { t: '에어 실린더 압력과 센서 갭을 재조정하고 재클램핑 후 판넬 유동을 확인한다.', ok: true, why: '압력 부족과 센서 갭 이탈이 겹친 전형적인 증상입니다. 압력·갭 조정 → 재클램핑 확인이 정답입니다.' },
        { t: '용접 속도를 올려 밀리기 전에 마무리한다.', ok: false, why: '판넬이 고정되지 않은 상태의 용접은 변형을 더 키웁니다.' },
        { t: '작업자가 손으로 판넬을 눌러 고정한다.', ok: false, why: '자동 사이클에서 사람이 지그에 손을 넣는 것은 안전사고 위험입니다.' }
      ]
    },
    {
      id: 'skid', cells: ['hang', 'plc'], reward: 190000,
      title: '스키드 걸림 · 근접센서 오검출',
      code: 'CONVEYOR · SKID JAM',
      symptom: [
        '스키드가 스토퍼 <b>1m</b> 전에서 멈춥니다.',
        '근접센서가 물체 없이도 <b>상시 ON</b>입니다.',
        '하류 스테이션이 빈 채로 대기합니다.'
      ],
      hint: '이송 컨베이어\n· 근접센서 감지거리·오염 확인\n· 스토퍼 에어 압력\n· 수동 복귀 후 자동 복귀 시험',
      opts: [
        { t: '센서 감지거리와 오염을 확인하고 스토퍼 에어 압력을 점검한 뒤 수동 복귀한다.', ok: true, why: '상시 ON은 센서 오염·거리 이탈이 원인입니다. 센서와 스토퍼를 함께 보고 수동 복귀하는 것이 안전합니다.' },
        { t: '스토퍼를 강제로 열어 흘려보낸다.', ok: false, why: '스키드가 충돌하며 차체가 낙하할 수 있습니다.' },
        { t: '인버터 주파수를 올려 모터 힘으로 밀어낸다.', ok: false, why: '걸림 원인을 덮을 뿐 모터·체인에 과부하를 줍니다.' }
      ]
    },
    {
      id: 'vacuum', cells: ['pick'], reward: 210000,
      title: '판넬 진공 흡착 실패 (그리퍼 압력 저하)',
      code: 'GRIPPER · VACUUM LOW',
      symptom: [
        '판넬 픽업이 3회 중 1회 실패합니다.',
        '진공 게이지가 <b>-45 → -28 kPa</b>로 떨어졌습니다.',
        '흡착컵에서 미세한 이물이 보입니다.'
      ],
      hint: '진공 이젝터\n· 흡착컵 마모 / 이물 / 필터 막힘\n· 정상 -45kPa 이상\n· 컵 교체 후 흡착 시험 3회',
      opts: [
        { t: '흡착컵 마모와 이물을 확인하고 이젝터 필터를 청소한 뒤 진공을 재측정한다.', ok: true, why: '진공 저하는 대부분 컵 마모·필터 막힘입니다. 청소·교체 후 -45kPa 회복을 확인해야 합니다.' },
        { t: '로봇을 더 세게 눌러 판넬을 집는다.', ok: false, why: '판넬 변형과 컵 손상만 늘어납니다.' },
        { t: '픽업 속도를 두 배로 올려 빨리 지나간다.', ok: false, why: '흡착이 불안정한 상태에서 속도를 올리면 낙하 사고로 이어집니다.' }
      ]
    },
    {
      id: 'motn023', cells: ['spot', 'stud', 'sealer', 'pick', 'jig'], reward: 230000,
      title: '모션 감시 과부하 (MOTN-023)',
      code: 'MOTN-023 · MOTION OVERLOAD',
      symptom: [
        'J2축에서 <b>MOTN-023</b> 과부하 알람이 반복됩니다.',
        '가감속 구간에서만 발생하고, 등속 구간에서는 정상입니다.',
        '암이 뻗은 자세에서 부하율이 <b>95%</b>까지 올라갑니다.',
      ],
      hint: 'FANUC 모션 감시\n· MOTN-023 = 축 토크/속도 감시 한계 초과\n· 티칭 포인트(특히 손목 자세) 확인\n· 부하율 80% 이하로 자세 재조정',
      opts: [
        { t: '티칭 포인트의 손목 자세와 접근 경로를 다시 잡아 부하율을 80% 이하로 낮춘다.', ok: true, why: '등속은 정상이고 가감속에서만 뜨는 과부하는 관성 부하 문제입니다. 자세·경로를 줄이는 것이 정답입니다.' },
        { t: '감시 한계값을 올려 알람이 뜨지 않게 한다.', ok: false, why: '한계를 풀면 감속기와 서보에 실제 과부하가 누적되어 수명이 급격히 줄어듭니다.' },
        { t: '속도를 50%로 고정해 생산한다.', ok: false, why: '택트만 두 배가 되고 원인은 남습니다.' },
      ]
    },
    {
      id: 'intp651', cells: ['plc', 'spot', 'jig', 'pick'], reward: 225000,
      title: '프로그램 정지 · 인터럽트 (INTP-651)',
      code: 'INTP-651 · PAUSE / INTERRUPT',
      symptom: [
        '사이클 중간에 로봇이 <b>일시정지</b> 상태로 멈춥니다.',
        '펜던트에 <b>INTP-651</b>이 표시되고 재출발이 되지 않습니다.',
        '같은 위치에서만 멈추고, 리셋하면 한 사이클은 정상입니다.',
      ],
      hint: '인터럽트/정지 입력\n· INTP-651 = 프로그램 일시정지(hold) 상태\n· 안전도어·라이트커튼·외부 hold 신호 확인\n· 정지 원인 해소 후 RESET → START',
      opts: [
        { t: '외부 HOLD 신호(안전도어·라이트커튼)와 펜던트 정지 입력을 확인하고 원인 해소 후 리셋한다.', ok: true, why: 'INTP-651은 정지 입력이 살아 있는 상태입니다. 입력 원인을 없애야 재출발이 됩니다.' },
        { t: '전원을 껐다 켜서 강제로 초기화한다.', ok: false, why: '정지 입력이 남아 있으면 투입 직후 같은 위치에서 다시 멈춥니다.' },
        { t: 'HOLD 신호를 점퍼로 묶어 무시한다.', ok: false, why: '안전 관련 정지 신호를 무력화하는 조치입니다.' },
      ]
    },
    {
      id: 'vision', cells: ['inspect'], reward: 240000,
      title: '비전 검사 NG · 조명 열화',
      code: 'VISION · INSPECT NG',
      symptom: [
        '비전 검사에서 <b>용접 너겟 위치 NG</b>가 15% 발생합니다.',
        '같은 차체를 재검하면 <b>OK</b>로 나옵니다.',
        '링 조명이 한쪽만 어둡고, 측정값 편차가 커졌습니다.',
      ],
      hint: '비전 검사 게이트\n· 조명 밝기·균일도 확인(링 조명 열화)\n· 카메라 초점·렌즈 오염\n· 마스터(기준) 이미지 재등록 후 GRR 확인',
      opts: [
        { t: '링 조명 밝기와 렌즈 오염을 확인하고 마스터 이미지를 재등록한 뒤 재검한다.', ok: true, why: '같은 차체가 재검에서 OK면 제품이 아니라 검사 조건(조명·기준)이 흔들린 것입니다. 조명·렌즈·마스터 순으로 잡습니다.' },
        { t: 'NG 판정 기준(임계값)을 넓혀 불량을 통과시킨다.', ok: false, why: '검사 기준을 풀면 실제 불량이 출하로 흘러갑니다.' },
        { t: '검사 공정을 건너뛰고 생산량을 맞춘다.', ok: false, why: '품질 게이트를 없애는 조치로, 클레임과 리콜로 이어집니다.' },
      ]
    }
  ];

  var CELL_LABEL = {
    pick: '판넬 픽업 셀', jig: '지그 안착 셀', spot: '스폿 용접 셀',
    stud: '스터드 용접 셀', sealer: '실러 도포 셀', inspect: '비전 검사 셀',
    hang: '행거 이송 셀', plc: '메인 PLC'
  };
  var LANE_LABEL = { A: 'A라인', B: 'B라인' };

  /* ───────────────────────────── 상태 ───────────────────────────── */
  var SAVE_KEY = 'kroong.smartfactory.v1';
  var S = {
    money: 800000, produced: 0, combo: 1, bestCombo: 1,
    rob: { stud: false, sealer: false, hanger: false, lineB: false, inspect: false },
    spd: 0, maint: 0, tuning: 0,
    muted: false, seen: false
  };
  var PRICE = {
    stud: 900000, sealer: 1200000, hanger: 2000000, lineB: 5000000, inspect: 1400000,
    spd: [600000, 1500000, 3500000],
    maint: [400000, 900000, 2000000],
    tune: 800000
  };
  function tuneCost() { return Math.round(PRICE.tune * Math.pow(1.55, S.tuning)); }
  function taktMul() { return Math.pow(0.82, S.spd); }
  function carValue() {
    var v = 120000;
    if (S.rob.stud) v += 70000;
    if (S.rob.sealer) v += 70000;
    if (S.rob.hanger) v += 90000;
    if (S.rob.inspect) v += 60000;
    return Math.round(v * Math.pow(1.08, S.tuning));
  }

  var el = {};
  ['uiMoney', 'uiProduced', 'uiPerSec', 'uiStatus', 'uiStatusPill', 'uiCombo', 'uiTakt',
    'alarmBar', 'alarmCell', 'alarmCode', 'alarmGo', 'walkUI', 'joy', 'joyKnob',
    'btnInteract', 'interactTxt', 'btnExitWalk', 'dock', 'btnShop', 'btnAlarm', 'btnReset',
    'dockHint', 'toast', 'popLayer', 'flash', 'shop', 'shopList', 'shopMoney',
    'mission', 'missionCard', 'mCell', 'mCode', 'mTitle', 'mSymptoms', 'mHint',
    'mOpts', 'mResult', 'mClose', 'intro', 'btnStart', 'btnSpeed', 'btnWalk',
    'nogl'].forEach(function (id) { el[id] = document.getElementById(id); });

  var sf = null;
  var started = false;
  var alarmTimer = 0, alarmGap = 46, alarmCooldown = 14;
  var curMission = null, missionCell = null, retryUntil = 0, retryT = null;
  var lastSave = 0, lastTick = performance.now();
  var secAcc = 0, secMoneyStart = 0;

  /* ───────────────────────────── 유틸 ───────────────────────────── */
  function won(n) { return '₩' + Math.round(n).toLocaleString('ko-KR'); }
  function wonShort(n) {
    if (n >= 100000000) return '₩' + (n / 100000000).toFixed(2) + '억';
    if (n >= 10000) return '₩' + Math.round(n / 10000).toLocaleString('ko-KR') + '만';
    return won(n);
  }
  function toast(msg, kind) {
    el.toast.textContent = msg;
    el.toast.className = 'toast' + (kind ? ' ' + kind : '');
    el.toast.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.hidden = true; }, 2400);
  }
  function flash() {
    el.flash.classList.remove('on');
    void el.flash.offsetWidth;
    el.flash.classList.add('on');
  }
  function pop(text, x, y, gold) {
    var d = document.createElement('div');
    d.className = 'pop' + (gold ? ' gold' : '');
    d.textContent = text;
    d.style.left = (x || 50) + '%';
    d.style.top = (y || 55) + '%';
    el.popLayer.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1200);
  }

  /* ───────────────────────────── 저장 ───────────────────────────── */
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        money: S.money, produced: S.produced, combo: S.combo, best: S.bestCombo,
        rob: S.rob, spd: S.spd, maint: S.maint, tuning: S.tuning, seen: true,
        ts: Date.now()
      }));
    } catch (e) { }
  }
  function load() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (!d) return;
      S.money = +d.money || 0;
      S.produced = +d.produced || 0;
      S.combo = Math.max(1, +d.combo || 1);
      S.bestCombo = Math.max(1, +d.best || 1);
      S.rob = { stud: !!(d.rob && d.rob.stud), sealer: !!(d.rob && d.rob.sealer), hanger: !!(d.rob && d.rob.hanger), lineB: !!(d.rob && d.rob.lineB), inspect: !!(d.rob && d.rob.inspect) };
      S.spd = Math.min(3, Math.max(0, +d.spd || 0));
      S.maint = Math.min(3, Math.max(0, +d.maint || 0));
      S.tuning = Math.max(0, +d.tuning || 0);
      S.seen = !!d.seen;
    } catch (e) { }
  }
  function resetAll() {
    if (!window.confirm('공장을 처음 상태로 되돌립니다.\n저장된 자금·설비·생산 기록이 모두 사라집니다.')) return;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { }
    S.money = 800000; S.produced = 0; S.combo = 1; S.bestCombo = 1;
    S.rob = { stud: false, sealer: false, hanger: false, lineB: false, inspect: false };
    S.spd = 0; S.maint = 0; S.tuning = 0;
    applyCfg();
    syncHud();
    save();
    toast('공장을 초기화했습니다', 'warn');
    closeShop();
  }

  /* ───────────────────────────── HUD ───────────────────────────── */
  var hudCache = {};
  function setText(node, txt) {
    if (!node) return;
    if (node.__t === txt) return;
    node.__t = txt; node.textContent = txt;
  }
  function syncHud() {
    var m = document.getElementById('uiMoney');
    if (m) setText(m, won(S.money));
    setText(el.uiProduced, String(S.produced));
    var ip = el.uiProduced;
    if (ip && !ip.querySelector('.unit')) {
      var u = document.createElement('span'); u.className = 'unit'; u.textContent = '대'; ip.appendChild(u);
    }
    var per = sf ? (carValue() * (S.rob.lineB ? 2 : 1)) / Math.max(0.6, sf.cycleSeconds()) : 0;
    setText(el.uiPerSec, won(per));
    setText(el.uiCombo, '콤보 ×' + S.combo);
    el.uiCombo.className = 'pill' + (S.combo > 1 ? ' combo' : ' ghost');
    setText(el.uiTakt, '택트 ' + (sf ? sf.cycleSeconds().toFixed(1) : '–') + '초');
    var st = document.getElementById('uiStatus');
    var pill = document.getElementById('uiStatusPill');
    if (curMission) {
      setText(st, '알람 정지');
      if (pill) pill.className = 'pill alarm';
    } else {
      setText(st, '정상 가동');
      if (pill) pill.className = 'pill';
    }
    if (el.shopMoney) setText(el.shopMoney, '보유 ' + won(S.money));
  }

  /* ───────────────────────────── 3D 설정 ───────────────────────────── */
  function applyCfg() {
    if (!sf) return;
    sf.setConfig({
      stud: S.rob.stud, sealer: S.rob.sealer, hanger: S.rob.hanger,
      lineB: S.rob.lineB, inspect: S.rob.inspect, taktMul: taktMul()
    });
    sf.setSpeed(1);
    el.btnSpeed.querySelector('span').textContent = '1x';
    el.btnSpeed.classList.remove('on');
    syncHud();
  }

  /* ───────────────────────────── 미션 ───────────────────────────── */
  function availableCells() {
    return sf ? sf.cells() : [];
  }
  function pickAlarm() {
    var cells = availableCells();
    if (!cells.length) return null;
    var byKey = {};
    cells.forEach(function (c) { byKey[c.key] = c; });
    var avail = MISSIONS.filter(function (m) {
      return m.cells.some(function (cid) {
        return cells.some(function (c) { return c.id === cid; });
      });
    });
    if (!avail.length) return null;
    var m = avail[Math.floor(Math.random() * avail.length)];
    var cellIds = m.cells.filter(function (cid) {
      return cells.some(function (c) { return c.id === cid; });
    });
    var cid = cellIds[Math.floor(Math.random() * cellIds.length)];
    var cand = cells.filter(function (c) { return c.id === cid; });
    var cell = cand[Math.floor(Math.random() * cand.length)];
    return { mission: m, cell: cell };
  }

  function triggerAlarm(force) {
    if (!started) return;
    if (curMission) return;
    if (!force && alarmCooldown > 0) return;
    var pick = pickAlarm();
    if (!pick) return;
    curMission = pick.mission;
    missionCell = pick.cell;
    window.__CURM = curMission;
    sf.setAlarm(pick.cell.key);
    if (sf.setAlarmCode) sf.setAlarmCode(pick.mission.code);
    flash();
    var shortName = (LANE_LABEL[pick.cell.lane] || '') + ' ' + (CELL_LABEL[pick.cell.id] || pick.cell.name);
    if (pick.cell.id === 'plc') shortName = '메인 PLC';
    el.alarmCell.textContent = shortName;
    el.alarmCode.textContent = pick.mission.code + ' · 라인 정지';
    el.alarmBar.hidden = false;
    showMission();
    syncHud();
    save();
  }

  function showMission() {
    if (!curMission) return;
    var m = curMission;
    el.mCell.textContent = missionCell ? ((LANE_LABEL[missionCell.lane] || '') + ' ' + (CELL_LABEL[missionCell.id] || missionCell.name)).trim() : '공장';
    el.mCode.textContent = m.code;
    el.mTitle.innerHTML = m.title;
    el.mSymptoms.innerHTML = m.symptom.map(function (s) { return '<li>' + s + '</li>'; }).join('');
    el.mHint.textContent = m.hint;
    el.mResult.hidden = true;
    el.mResult.innerHTML = '';
    el.mClose.hidden = true;
    retryUntil = 0;
    renderOpts();
    el.mission.hidden = false;
  }

  function renderOpts() {
    var m = curMission;
    if (!m) return;
    el.mOpts.innerHTML = '';
    m.opts.forEach(function (o, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt';
      b.innerHTML = '<span class="k">' + 'ABC'[i] + '</span><span class="t">' + o.t + '</span>';
      b.addEventListener('click', function () { choose(o, b); });
      el.mOpts.appendChild(b);
    });
  }

  function choose(opt, btn) {
    if (!curMission) return;
    if (performance.now() < retryUntil) return;
    if (curMission.done) return;
    var m = curMission;
    var all = el.mOpts.querySelectorAll('.opt');
    for (var i = 0; i < all.length; i++) {
      all[i].classList.add('dim');
      all[i].disabled = true;
    }
    if (opt.ok) {
      btn.classList.remove('dim'); btn.classList.add('ok');
      var bonus = 1 + 0.2 * (S.combo - 1);
      var maint = 1 + 0.12 * S.maint;
      var reward = Math.round(m.reward * bonus * maint);
      S.money += reward;
      S.produced += 2;
      S.combo = Math.min(9, S.combo + 1);
      S.bestCombo = Math.max(S.bestCombo, S.combo);
      m.done = true;
      el.mResult.hidden = false;
      el.mResult.className = 'm-result good';
      el.mResult.innerHTML =
        '<b>조치 완료 — 라인 복구</b><br>' + opt.why +
        '<br><br><b>보상 ' + won(reward) + '</b> · 콤보 ×' + S.combo +
        (S.maint ? ' · 예지보전 +' + Math.round((maint - 1) * 100) + '%' : '');
      el.mClose.hidden = false;
      el.mClose.textContent = '라인 재가동';
      pop('+' + won(reward), 50, 46, true);
    } else {
      btn.classList.remove('dim'); btn.classList.add('no');
      el.mResult.hidden = false;
      el.mResult.className = 'm-result bad';
      el.mResult.innerHTML = '<b>조치 실패 — 재점검</b><br>' + opt.why + '<br><br>5초 뒤 다시 조치할 수 있습니다.';
      retryUntil = performance.now() + 5000;
      el.mClose.hidden = true;
      /* 남은 시간 표시 */
      var wrap = el.mOpts;
      if (retryT) clearInterval(retryT);
      retryT = setInterval(function () {
        var left = Math.ceil((retryUntil - performance.now()) / 1000);
        if (left <= 0) {
          clearInterval(retryT); retryT = null;
          el.mResult.innerHTML = '<b>재점검 준비 완료</b><br>다시 조치를 선택하세요.';
          var bs = el.mOpts.querySelectorAll('.opt');
          for (var j = 0; j < bs.length; j++) {
            bs[j].classList.remove('dim', 'no');
            bs[j].disabled = false;
          }
          el.mOpts.innerHTML = '';
          renderOpts();
        } else {
          el.mResult.querySelector('b') ;
          if (!el.mResult.querySelector('.cd')) {
            var cd = document.createElement('div');
            cd.className = 'cd';
            cd.style.cssText = 'margin-top:8px;font-size:11px;opacity:.8';
            el.mResult.appendChild(cd);
          }
          el.mResult.querySelector('.cd').textContent = '재점검까지 ' + left + '초';
        }
      }, 300);
    }
    syncHud();
    save();
  }

  function closeMission(resume) {
    if (!curMission) return;
    var done = curMission.done;
    if (!done) {
      el.mission.hidden = true;
      return;
    }
    if (retryT) { clearInterval(retryT); retryT = null; }
    el.mission.hidden = true;
    el.alarmBar.hidden = true;
    curMission = null;
    missionCell = null;
    if (sf) { sf.clearAlarm(); if (sf.setAlarmCode) sf.setAlarmCode(''); }
    alarmTimer = 0;
    alarmGap = 40 + 14 * S.maint + Math.random() * 12;
    flash();
    toast('라인 재가동 · 콤보 ×' + S.combo, 'good');
    syncHud();
    save();
  }

  /* ───────────────────────────── 상점 ───────────────────────────── */
  var SHOP = [
    {
      sec: '로봇 · 설비 해금',
      items: [
        { id: 'stud', ico: '🔩', name: '스터드 로봇 셀', desc: '스터드 용접 공정 추가 · 차체당 +₩70,000', price: function () { return PRICE.stud; }, owned: function () { return S.rob.stud; } },
        { id: 'sealer', ico: '🧴', name: '실러 로봇 셀', desc: '실러 도포 공정 추가 · 차체당 +₩70,000', price: function () { return PRICE.sealer; }, owned: function () { return S.rob.sealer; } },
        { id: 'hanger', ico: '🏗️', name: '행거 이송 로봇', desc: '행거 이송 공정 추가 · 차체당 +₩90,000', price: function () { return PRICE.hanger; }, owned: function () { return S.rob.hanger; } },
        { id: 'inspect', ico: '🔎', name: '비전 검사 게이트', desc: '출하 검사 공정 추가 · 차체당 +₩60,000', price: function () { return PRICE.inspect; }, owned: function () { return S.rob.inspect; } }
      ]
    },
    {
      sec: '라인',
      items: [
        {
          id: 'spd', ico: '⚡', name: '라인 사이클 가속', desc: '택트 −18% · 사이클이 빨라집니다',
          lvl: function () { return S.spd; }, max: 3,
          price: function () { return PRICE.spd[Math.min(2, S.spd)]; },
          owned: function () { return S.spd >= 3; }
        },
        { id: 'lineB', ico: '🏭', name: 'B라인 증설', desc: '두 번째 라인 동시 가동 · 생산량 2배', price: function () { return PRICE.lineB; }, owned: function () { return S.rob.lineB; } }
      ]
    },
    {
      sec: '관리',
      items: [
        {
          id: 'maint', ico: '🛠️', name: '자동 예지보전', desc: '알람 간격 +35% · 미션 보상 +12%',
          lvl: function () { return S.maint; }, max: 3,
          price: function () { return PRICE.maint[Math.min(2, S.maint)]; },
          owned: function () { return S.maint >= 3; }
        },
        {
          id: 'tune', ico: '📈', name: '로봇 튜닝', desc: '생산 단가 +8% (반복 구매)',
          lvl: function () { return S.tuning; },
          price: function () { return tuneCost(); },
          owned: function () { return false; }
        }
      ]
    }
  ];

  function buy(id) {
    var price = 0, ok = false;
    if (id === 'stud' || id === 'sealer' || id === 'hanger' || id === 'lineB' || id === 'inspect') {
      price = PRICE[id];
      if (S.money < price) { toast('자금이 부족합니다', 'bad'); return; }
      S.money -= price;
      if (id === 'lineB') S.rob.lineB = true; else S.rob[id] = true;
      ok = true;
      toast((id === 'lineB' ? 'B라인 가동 시작' : (id === 'inspect' ? '비전 검사 게이트 가동' : '셀 가동 시작')), 'good');
    } else if (id === 'spd') {
      if (S.spd >= 3) return;
      price = PRICE.spd[S.spd];
      if (S.money < price) { toast('자금이 부족합니다', 'bad'); return; }
      S.money -= price; S.spd++; ok = true;
      toast('택트 ' + Math.round(taktMul() * 100) + '% · 라인 가속', 'good');
    } else if (id === 'maint') {
      if (S.maint >= 3) return;
      price = PRICE.maint[S.maint];
      if (S.money < price) { toast('자금이 부족합니다', 'bad'); return; }
      S.money -= price; S.maint++; ok = true;
      toast('예지보전 Lv.' + S.maint + ' · 알람 간격 증가', 'good');
    } else if (id === 'tune') {
      price = tuneCost();
      if (S.money < price) { toast('자금이 부족합니다', 'bad'); return; }
      S.money -= price; S.tuning++; ok = true;
      toast('로봇 튜닝 +8% · 단가 ' + wonShort(carValue()), 'good');
    }
    if (ok) {
      applyCfg();
      renderShop();
      syncHud();
      save();
    }
  }

  function renderShop() {
    el.shopList.innerHTML = '';
    var affordable = 0;
    SHOP.forEach(function (grp) {
      var sec = document.createElement('div');
      sec.className = 'sh-sec';
      var h = document.createElement('h3');
      h.textContent = grp.sec;
      sec.appendChild(h);
      grp.items.forEach(function (it) {
        var owned = it.owned ? it.owned() : false;
        var price = it.price();
        var can = !owned && S.money >= price;
        if (can) affordable++;
        var card = document.createElement('div');
        card.className = 'card' + (owned ? ' max' : '');
        var pips = '';
        if (it.max) {
          pips = '<div class="pips">';
          for (var i = 0; i < it.max; i++) pips += '<i class="' + (i < it.lvl() ? 'on' : '') + '"></i>';
          pips += '</div>';
        } else if (it.id === 'tune') {
          pips = '<div class="pips"><i class="on"></i><i class="' + (it.lvl() >= 1 ? 'on' : '') + '"></i><i class="' + (it.lvl() >= 2 ? 'on' : '') + '"></i></div>';
        }
        card.innerHTML =
          '<div class="cico">' + it.ico + '</div>' +
          '<div class="cbody"><b>' + it.name + '</b><span>' + it.desc + '</span>' + pips + '</div>' +
          '<button class="buy ' + (owned ? 'done' : (can ? '' : 'no')) + '" type="button">' +
          (owned ? '가동 중' : won(price)) + '</button>';
        var btn = card.querySelector('.buy');
        if (!owned) btn.addEventListener('click', function () { buy(it.id); });
        sec.appendChild(card);
      });
      el.shopList.appendChild(sec);
    });
    el.dockHint.textContent = affordable > 0 ? '살 수 있는 것 ' + affordable : '자금을 모으세요';
  }

  function openShop() {
    renderShop();
    el.shop.hidden = false;
  }
  function closeShop() { el.shop.hidden = true; }

  /* ───────────────────────────── 워킹 모드 ───────────────────────────── */
  var joyActive = false, joyId = null;
  function joySet(e) {
    var r = el.joy.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = e.clientX - cx, dy = e.clientY - cy;
    var max = r.width * 0.32;
    var len = Math.hypot(dx, dy);
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    el.joyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    if (sf) sf.joy(dx / max, dy / max);
  }
  function joyEnd() {
    joyActive = false; joyId = null;
    el.joyKnob.style.transform = '';
    if (sf) sf.joy(0, 0);
  }
  function bindJoystick() {
    el.joy.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      joyActive = true; joyId = e.pointerId;
      try { el.joy.setPointerCapture(e.pointerId); } catch (err) { }
      joySet(e);
    });
    el.joy.addEventListener('pointermove', function (e) {
      if (!joyActive || e.pointerId !== joyId) return;
      e.preventDefault(); e.stopPropagation();
      joySet(e);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) {
      el.joy.addEventListener(ev, function (e) {
        if (e.pointerId != null && e.pointerId !== joyId) return;
        e.preventDefault(); e.stopPropagation();
        joyEnd();
      });
    });
    document.addEventListener('pointerup', function () { if (joyActive) joyEnd(); });
    window.addEventListener('blur', function () { joyEnd(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) joyEnd(); });
    el.joy.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function setWalk(on) {
    if (!sf) return;
    var r = sf.setWalk(on);
    el.walkUI.hidden = !r;
    el.dock.style.display = r ? 'none' : 'flex';
    el.btnWalk.classList.toggle('on', r);
    el.alarmBar.style.top = r ? 'calc(150px + env(safe-area-inset-top,0px))' : '';
    if (!r) { joyEnd(); el.btnInteract.hidden = true; }
    else toast('조이스틱·방향키로 걸어 다니세요', '');
  }

  function nearCell(info) {
    if (!info) { el.btnInteract.hidden = true; return; }
    el.btnInteract.hidden = false;
    var nm = (CELL_LABEL[info.id] || info.name);
    if (info.alarmed) {
      el.interactTxt.textContent = '점검 · ' + nm;
      el.btnInteract.classList.add('alarm');
    } else {
      el.interactTxt.textContent = nm;
      el.btnInteract.classList.remove('alarm');
    }
  }

  /* ───────────────────────────── 시작 ───────────────────────────── */
  function boot() {
    load();
    sf = window.SF3D && window.SF3D.create ? window.SF3D.create(document.getElementById('scene'), {
      onProduce: function (laneId) {
        var v = carValue();
        S.money += v;
        S.produced += 1;
        if (S.produced % 5 === 0) pop('+' + wonShort(v), 50, 52, false);
        syncHud();
      },
      onNear: nearCell,
      onCellTap: function (info) {
        if (!info) return;
        if (info.alarmed) {
          el.alarmBar.hidden = false;
          showMission();
        } else {
          toast((CELL_LABEL[info.id] || info.name) + ' · 정상 가동', '');
          sf.focusCell(info.key);
          setTimeout(function () { if (!sf.walkState().on) sf.resetView(); }, 2600);
        }
      }
    }) : null;

    if (!sf) {
      el.nogl.hidden = false;
      el.btnStart.disabled = true;
      return;
    }
    window.__SF = sf;
    window.__GAME = S;
    applyCfg();
    syncHud();
    renderShop();
    bindJoystick();

    function beginGame(first) {
      el.intro.classList.add('out');
      setTimeout(function () { el.intro.style.display = 'none'; }, 520);
      if (started) return;
      started = true;
      sf.start();
      el.walkUI.hidden = true;
      if (first) toast('공장 가동 시작 · ' + wonShort(carValue()) + '/대', 'good');
      save();
    }
    el.btnStart.addEventListener('click', function () { beginGame(true); });

    /* 다시 방문한 사용자는 인트로를 건너뛰고 바로 가동 */
    if (S.seen) beginGame(false);

    el.btnShop.addEventListener('click', openShop);
    document.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', closeShop);
    });
    el.btnReset.addEventListener('click', resetAll);
    el.btnAlarm.addEventListener('click', function () {
      if (curMission) { showMission(); return; }
      alarmCooldown = 0;
      triggerAlarm(true);
      toast('돌발 미션 발생', 'warn');
    });
    el.btnSpeed.addEventListener('click', function () {
      var fast = el.btnSpeed.classList.toggle('on');
      sf.setSpeed(fast ? 2 : 1);
      el.btnSpeed.querySelector('span').textContent = fast ? '2x' : '1x';
    });
    el.btnWalk.addEventListener('click', function () { setWalk(!sf.walkState().on); });
    var zi = document.getElementById('btnZoomIn'), zo = document.getElementById('btnZoomOut');
    if (zi) zi.addEventListener('click', function () { if (sf.zoomIn) sf.zoomIn(); });
    if (zo) zo.addEventListener('click', function () { if (sf.zoomOut) sf.zoomOut(); });
    el.btnExitWalk.addEventListener('click', function () { setWalk(false); });
    el.alarmGo.addEventListener('click', function () { if (curMission) showMission(); });
    el.btnInteract.addEventListener('click', function () {
      var w = sf.walkState();
      var cell = availableCells().filter(function (c) { return c.key === w.near; })[0];
      if (!cell) { toast('가까이 있는 설비가 없습니다', ''); return; }
      if (curMission) { showMission(); return; }
      toast((CELL_LABEL[cell.id] || cell.name) + ' · 정상 가동', '');
    });
    el.mClose.addEventListener('click', function () { closeMission(true); });

    /* 첫 방문이면 인트로 유지 */
    if (S.seen) { /* 이미 한 번 시작한 사용자 — 바로 가동 */ }

    window.addEventListener('resize', function () { if (sf) sf.resize(); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { if (sf) sf.resize(); }, 260); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });
    setInterval(function () { if (started) save(); }, 8000);

    requestAnimationFrame(loop);
  }

  /* ───────────────────────────── 메인 루프 ───────────────────────────── */
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.2, (now - lastTick) / 1000);
    lastTick = now;
    if (!started || !sf) { return; }

    if (!curMission) {
      alarmCooldown -= dt;
      alarmTimer += dt;
      if (alarmTimer > alarmGap && alarmCooldown <= 0) {
        alarmTimer = 0;
        triggerAlarm(false);
      }
    }

    /* 초당 수익 표시 갱신 */
    secAcc += dt;
    if (secAcc > 0.55) {
      secAcc = 0;
      syncHud();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
