/* 현장지식 퀴즈북 — 분야(방) 정의 22개
 *
 * 문항 파일(seeds/*.js)과 앱(app.js)이 함께 쓰는 단일 출처다.
 *   category: mfg(제조·설비) / tech(IT·기술) / life(생활·전문)
 *   free: true 인 방은 전자책에 편찬되지 않고 정답 적립이 1P다.
 *   tint: 홈 카드 타일 배경색, deep: 유료 심화 챕터 제목
 *
 * 방 id는 저장값(state.problems[].roomId)과 Supabase rooms.id에 그대로 쓰이므로
 * 이미 배포된 id(robot·kitchen·electric·factory·fun)는 바꾸지 않는다.
 * 2026-12-05: 한국 법·제도 전용이던 tax(회계·세무)·labor(노무·인사)·realestate(부동산·경매)를
 *             전 세계 현장 공통 분야인 energy·cad·maintenance 로 교체했다.
 *             (문항 id seed-N 은 그대로 두고 방 이름만 바꿨으므로 저장값이 깨지지 않는다)
 */
(function (global) {
  'use strict';

  global.FQB_ROOMS = [
    /* ---------- 제조·설비 ---------- */
    {
      id: 'robot', emoji: '🤖', name: '자동화로봇·PLC', category: 'mfg',
      desc: '설치·시운전·티칭 현장 감각', tint: '#eaf0ff',
      intro: '설치부터 양산 대응까지, 매뉴얼에는 순서만 있고 감각은 없는 일들.',
      deep: '심화 · 인터록과 통신 트러블슈팅'
    },
    {
      id: 'electric', emoji: '⚡', name: '전기·설비', category: 'mfg',
      desc: '차단기·결선·측정 기본기', tint: '#e9f7ef',
      intro: '결선 한 가닥, 차단기 한 개에서 갈리는 현장 실수.',
      deep: '심화 · 절연저항과 접지 측정'
    },
    {
      id: 'factory', emoji: '🏭', name: '제조현장·안전', category: 'mfg',
      desc: '양산 대응·품질·위험작업', tint: '#fdf1e7',
      intro: '초물부터 라인 정지까지, 공정이 돌아간 뒤에 배우는 것들.',
      deep: '심화 · 양산 대응과 위험작업 절차'
    },
    {
      id: 'cnc', emoji: '⚙️', name: '기계가공·CNC', category: 'mfg',
      desc: '공구·이송·치수 관리', tint: '#eef1f7',
      intro: '도면 치수와 실제 치수 사이, 공구와 이송에서 갈리는 하루.',
      deep: '심화 · 공구 수명과 진동 제어'
    },
    {
      id: 'pneumatic', emoji: '🛠️', name: '유압·공압', category: 'mfg',
      desc: '실린더·밸브·압력 세팅', tint: '#eaf6f8',
      intro: '공기 한 줄, 오일 한 방울로 움직임이 달라지는 설비들.',
      deep: '심화 · 유압 회로와 압력 손실'
    },
    {
      id: 'welding', emoji: '🔥', name: '용접·배관', category: 'mfg',
      desc: '전류·각도·이음매', tint: '#fdeeea',
      intro: '비드 하나에 전류와 손각도가 다 담긴다. 눈으로 보고 소리로 아는 일.',
      deep: '심화 · 용접 결함과 비파괴 검사'
    },
    {
      id: 'hvac', emoji: '❄️', name: '냉동공조·HVAC', category: 'mfg',
      desc: '냉매·과열도·압축기', tint: '#eaf3fb',
      intro: '시원하지 않다는 말 하나에서 압력과 온도를 읽어 내는 일.',
      deep: '심화 · 냉매 충전과 성능 시험'
    },
    {
      id: 'quality', emoji: '📏', name: '품질·측정', category: 'mfg',
      desc: '공차·게이지·검사', tint: '#eef7ee',
      intro: '0.01mm와 합격 판정 사이, 측정기보다 먼저 의심할 것들.',
      deep: '심화 · 측정 불확도와 MSA'
    },
    {
      id: 'logistics', emoji: '🚚', name: '물류·지게차', category: 'mfg',
      desc: '적재·동선·안전', tint: '#fdf4e4',
      intro: '창고 한 칸의 동선이 하루 적재량과 사고를 가른다.',
      deep: '심화 · 창고 동선과 적재 설계'
    },
    {
      id: 'maintenance', emoji: '🔧', name: '설비보전·TPM', category: 'mfg',
      desc: '예방·예지·신뢰성 관리', tint: '#eaf4ee',
      intro: '멈춘 뒤에 고치는 사람과, 멈추기 전에 아는 사람의 차이.',
      deep: '심화 · 예지보전과 고장 분석'
    },
    {
      id: 'cad', emoji: '📐', name: 'CAD·기구설계', category: 'mfg',
      desc: '도면·공차·조립 설계', tint: '#eef3f0',
      intro: '도면 한 줄의 공차가 가공비와 조립 성패를 가른다.',
      deep: '심화 · GD&T와 공차 설계'
    },

    /* ---------- IT·기술 ---------- */
    {
      id: 'semiconductor', emoji: '💧', name: '반도체·클린룸', category: 'tech',
      desc: '파티클·진공·공정', tint: '#eef4fb',
      intro: '먼지 하나가 수율을 바꾸는 방. 보이지 않는 기준을 지키는 일.',
      deep: '심화 · 진공 장비와 파티클 관리'
    },
    {
      id: 'sensor', emoji: '📡', name: '계측·센서', category: 'tech',
      desc: '4~20mA·캘리브레이션', tint: '#edf2f9',
      intro: '계측은 믿는 게 아니라 맞추는 것. 영점과 스팬부터 확인한다.',
      deep: '심화 · 노이즈와 계측 오차'
    },
    {
      id: 'it', emoji: '🖥️', name: 'IT·네트워크', category: 'tech',
      desc: 'IP·스위치·장애 대응', tint: '#eef0ff',
      intro: '케이블은 꽂혀 있는데 안 되는 이유를 한 단계씩 좁히는 일.',
      deep: '심화 · VLAN과 통신 장애 추적'
    },
    {
      id: 'data', emoji: '🧮', name: '데이터·AI', category: 'tech',
      desc: '표·지표·모델 검증', tint: '#f0eefe',
      intro: '표 한 장에서 숫자가 거짓말하는 지점을 찾아내는 일.',
      deep: '심화 · 데이터 품질과 과적합'
    },
    {
      id: 'energy', emoji: '🔋', name: '배터리·신재생 ESS', category: 'tech',
      desc: '셀·BMS·태양광·PCS', tint: '#eaf7ef',
      intro: '직류와 화학이 만나는 현장. 전압 하나가 화재와 수명을 가른다.',
      deep: '심화 · 열폭주 예방과 계통 연동'
    },

    /* ---------- 생활·전문 ---------- */
    {
      id: 'kitchen', emoji: '🍳', name: '요리·외식업', category: 'life',
      desc: '육수·불 조절·염도 실전', tint: '#fff2e6',
      intro: '주방에서 몸으로 익힌 불과 간의 기준. 레시피에는 안 적히는 것들.',
      deep: '심화 · 염도 설계와 위생 관리'
    },
    {
      id: 'coffee', emoji: '☕', name: '커피·베이커리', category: 'life',
      desc: '추출·발효·온도', tint: '#f7f0e8',
      intro: '같은 원두, 같은 기계인데 매장마다 다른 한 잔이 나오는 이유.',
      deep: '심화 · 추출 변수와 발효 설계'
    },
    {
      id: 'auto', emoji: '🚗', name: '자동차정비', category: 'life',
      desc: '진단·소모품·전장', tint: '#eaf1f6',
      intro: '소리와 냄새, 계기판 하나로 고장을 좁히는 일.',
      deep: '심화 · 진단 스캐너와 전장 추적'
    },
    {
      id: 'fire', emoji: '🧯', name: '소방·방재', category: 'life',
      desc: '감지기·소화설비·대피', tint: '#fdeeee',
      intro: '평소엔 보이지 않다가, 필요할 때만 작동해야 하는 설비들.',
      deep: '심화 · 소방 설비 점검과 피난 설계'
    },
    {
      id: 'construction', emoji: '🏗️', name: '건축·시공', category: 'life',
      desc: '콘크리트·방수·마감', tint: '#f2f0ea',
      intro: '보이지 않게 넣은 것들이 나중에 하자로 드러나는 일.',
      deep: '심화 · 공정 관리와 하자 대응'
    },
    {
      id: 'fun', emoji: '🧠', name: '상식·넌센스', category: 'life', free: true,
      desc: '세계 상식·논리·넌센스 워밍업', tint: '#f3edff',
      intro: '세계 상식과 논리 퀴즈로 몸풀기. 여기선 점수보다 웃음이 먼저입니다.',
      deep: ''
    }
  ];

  /* 홈 화면 카테고리 필터 — 순서 그대로 노출된다 */
  global.FQB_CATS = [
    { id: 'all', label: '전체' },
    { id: 'mfg', label: '제조·설비' },
    { id: 'tech', label: 'IT·기술' },
    { id: 'life', label: '생활·전문' }
  ];
})(window);
