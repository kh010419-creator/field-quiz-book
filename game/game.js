/* =============================================================================
   스마트 팩토리 타이쿤 v2.1 — 게임 루프 · 경제 · 테크트리 · 돌발 트러블슈팅
   (Kroong Studio)
   -----------------------------------------------------------------------------
   v2.1 개편점
   · 처음부터 완성차를 찍지 않는다. 프레스 단품 라인에서 시작해 헴밍·도어
     서브라인 → BIW 차체 라인 순서로 공정을 키운다.
   · 단품 라인도 알람(금형·헴밍·용접·치수)이 발생하므로 초반부터 트러블슈팅
     루프가 돌아간다.
   · 콤보·알람 시간 압박·다음 목표(퀘스트)·자리 비운 사이 생산·사운드 추가.
   ============================================================================= */
(function () {
  'use strict';

  /* ───────────────────────────── 미션 데이터 ───────────────────────────── */
  /* 단품(프레스·도어) 라인 — 초반부터 발생 */
  var M_PARTS = [
    {
      id: 'bdc', cells: ['press'], reward: 150000,
      title: '프레스 하사점(BDC) 편차 · 판넬 주름',
      code: 'PRESS · BDC DEVIATION',
      symptom: [
        '성형 판넬 플랜지부에 <b>주름</b>이 좌우 비대칭으로 생깁니다.',
        '슬라이드 하사점이 좌 <b>0.0mm</b> / 우 <b>+0.8mm</b>로 어긋납니다.',
        '다이 쿠션 압력이 <b>120 → 85 bar</b>로 떨어졌습니다.'
      ],
      hint: '프레스 성형 조건\n· 슬라이드 평행도(좌우 편차 0.1mm 이내) 확인\n· 다이 쿠션 공기압 120bar 복원\n· 하형 클램프 볼트 재체결 → 시험 타발 3매',
      opts: [
        { t: '슬라이드 평행도와 다이 쿠션 압력을 확인하고, 하형 클램프를 재체결한 뒤 시험 타발 3매로 확인한다.', ok: true, why: '주름과 좌우 편차가 같이 나오면 성형 하중이 한쪽으로 쏠린 것입니다. 평행도 → 쿠션압 → 클램프 순서로 잡고 시험 타발로 검증합니다.' },
        { t: '성형 속도를 절반으로 낮춰 주름이 덜 생기게 한다.', ok: false, why: '속도를 낮추면 사이클만 늘고, 하중 편차와 쿠션 부족은 그대로 남습니다.' },
        { t: '판넬 두께를 두꺼운 소재로 바꿔 주름을 눌러 편다.', ok: false, why: '소재를 바꾸면 강성·중량 규격이 틀어집니다. 원인은 금형 쪽에 있습니다.' }
      ]
    },
    {
      id: 'double', cells: ['ds'], reward: 120000,
      title: '더블 블랭크 검출 · 2장 동시 투입',
      code: 'DESTACKER · DOUBLE BLANK',
      symptom: [
        '프레스 투입부에서 <b>더블 블랭크</b> 알람이 반복됩니다.',
        '블랭크가 2장 겹쳐 들어가 <b>금형 과부하</b>가 걸립니다.',
        '검출 센서 값이 정상 1장인데도 <b>상시 검출</b>입니다.'
      ],
      hint: '블랭크 공급기\n· 더블 블랭크 센서(초음파) 감도·거리 재설정\n· 블랭크 유분 과다 / 자석 분리기 상태\n· 1장씩 수동 공급해 센서 출력 확인',
      opts: [
        { t: '블랭크 유분과 자석 분리기를 확인하고 센서 감도·거리를 재설정한 뒤 1장 수동 공급으로 출력을 확인한다.', ok: true, why: '상시 검출은 센서 세팅 또는 블랭크 들러붙음이 원인입니다. 분리 상태 → 센서 재설정 → 수동 검증 순서가 맞습니다.' },
        { t: '검출 센서를 꺼서 알람이 안 뜨게 한다.', ok: false, why: '2장이 그대로 들어가면 금형이 깨집니다. 안전 검출을 끄는 조치는 금지입니다.' },
        { t: '프레스 속도를 올려 2장이 겹칠 시간을 줄인다.', ok: false, why: '원인을 덮을 뿐, 오히려 과부하 충격이 커집니다.' }
      ]
    },
    {
      id: 'diescratch', cells: ['press'], reward: 130000,
      title: '금형 이물 · 판넬 스크래치 반복',
      code: 'DIE · SCRATCH',
      symptom: [
        '판넬 표면 같은 위치에 <b>3~5mm 스크래치</b>가 반복됩니다.',
        '성형 후 <b>도장 공정에서 전량 재작업</b> 판정이 납니다.',
        '금형 면에 미세한 <b>알루미늄 눌어붙음</b>이 보입니다.'
      ],
      hint: '성형 금형\n· 다이 면 이물·눌어붙음(갤링) 확인\n· 금형 세척 후 스폿팅(청색 맞춤)\n· 성형유 도포량 점검',
      opts: [
        { t: '다이 면 이물과 눌어붙음을 세척으로 제거하고, 스폿팅으로 접촉 상태를 확인한 뒤 성형유를 재조정한다.', ok: true, why: '같은 위치 반복 스크래치는 금형 면 이물·갤링이 원인입니다. 세척 → 스폿팅 → 윤활 순서로 잡습니다.' },
        { t: '판넬을 연마해서 스크래치를 지운 뒤 그대로 납품한다.', ok: false, why: '연마는 판 두께를 줄여 강도와 도장 밀착을 해칩니다.' },
        { t: '금형을 예비품으로 통째로 교체한다.', ok: false, why: '세척으로 잡히는 문제에 금형 교체는 다운타임만 커집니다.' }
      ]
    },
    {
      id: 'hemcrack', cells: ['hem'], reward: 160000,
      title: '도어 헴밍 크랙 · 헴 폭 부족',
      code: 'HEMMING · CRACK',
      symptom: [
        '도어 아우터 헴부에 <b>크랙</b>이 발생해 폐기율이 6%입니다.',
        '헴 폭이 <b>8mm → 5mm</b>로 좁아졌습니다.',
        '프리헴 단계에서 이미 판넬이 <b>벌어져</b> 있습니다.'
      ],
      hint: '헴밍 셀\n· 프리헴 → 파이널헴 순서와 헴 다이 R 확인\n· 헴 다이 마모(모서리 R 0.5 초과)\n· 판넬 코팅 두께·헴 높이 재설정',
      opts: [
        { t: '헴 다이 R 마모를 확인하고 프리헴·파이널헴 스트로크를 재설정한 뒤 헴 폭 8mm로 시험 성형한다.', ok: true, why: '헴 폭이 줄고 프리헴에서 벌어지면 다이 R 마모와 스트로크 부족입니다. 다이 확인 → 스트로크 재설정이 정답입니다.' },
        { t: '헴 압력을 최대로 올려 한 번에 접어 버린다.', ok: false, why: '과도한 압력은 코팅을 깨 크랙을 더 키웁니다.' },
        { t: '크랙 난 도어는 실러로 덮어 출하한다.', ok: false, why: '구조 강도와 방청 성능이 무너집니다. 출하 불가입니다.' }
      ]
    },
    {
      id: 'doorweld', cells: ['pweld'], reward: 155000,
      title: '도어 스폿 너겟 부족 · 팁 마모',
      code: 'SPOT · NUGGET LOW',
      symptom: [
        '너겟 지름이 <b>3.2mm</b> 규격 미달이 12% 나옵니다.',
        '용접부 <b>스패터</b>가 많고 판넬에 자국이 남습니다.',
        '팁 선단이 <b>평탄부 ∅6 이상</b>으로 퍼졌습니다.'
      ],
      hint: '도어 스폿 용접\n· 팁 드레싱(∅4~∅5 유지)\n· 전류 9kA / 가압력 2.8kN / 통전 12cyc\n· 션트(분류) 발생 여부 확인',
      opts: [
        { t: '팁을 드레싱하고 전류·가압력·통전 시간을 재설정한 뒤 시험 용접 3점으로 너겟을 확인한다.', ok: true, why: '팁이 퍼지면 접촉 저항이 올라가 너겟이 작아집니다. 드레싱 → 조건 재설정 → 시험 용접이 표준입니다.' },
        { t: '전류만 30% 올려 붙인다.', ok: false, why: '마모된 팁에 전류만 올리면 스패터·판넬 변형이 늘어납니다.' },
        { t: '너겟 규격 기준을 2.8mm로 낮춘다.', ok: false, why: '기준을 낮추면 실제 강도 부족 도어가 출하됩니다.' }
      ]
    },
    {
      id: 'doorqc', cells: ['pqc'], reward: 145000,
      title: '도어 치수 NG · 갭 편차 반복',
      code: 'QC · DIMENSION NG',
      symptom: [
        '도어 갭이 규격 <b>±0.3mm</b> 대비 최대 <b>0.9mm</b> 벌어집니다.',
        '같은 차종에서만 반복되고, 재측정하면 값이 조금씩 다릅니다.',
        '검사 마스터 이미지 등록일이 <b>6개월 전</b>입니다.'
      ],
      hint: '치수·비전 검사\n· 마스터(기준) 재등록\n· 게이지 마모·측정자세 확인\n· 조명·렌즈 오염, GRR 재측정',
      opts: [
        { t: '마스터를 재등록하고 게이지 마모·조명을 확인한 뒤 같은 시료를 3회 반복 측정해 재현성을 본다.', ok: true, why: '재측정마다 값이 흔들리면 제품이 아니라 검사 조건 문제입니다. 마스터 → 게이지 → 조명 → 반복 측정 순서입니다.' },
        { t: '규격 공차를 ±0.9mm로 넓혀 통과시킨다.', ok: false, why: '공차를 풀면 조립 단계에서 도어가 맞지 않아 라인 전체가 섭니다.' },
        { t: '검사 공정을 하루 건너뛰고 생산량을 맞춘다.', ok: false, why: '품질 게이트를 없애는 조치로 클레임·리콜로 이어집니다.' }
      ]
    },
    {
      id: 'vacuum2', cells: ['ds'], reward: 130000,
      title: '블랭크 이송 진공 흡착 실패',
      code: 'TRANSFER · VACUUM LOW',
      symptom: [
        '블랭크 이송이 3회 중 1회 실패해 프레스가 <b>공회전</b>합니다.',
        '진공 게이지가 <b>-45 → -26 kPa</b>로 떨어졌습니다.',
        '흡착컵 주변에 <b>기름때와 이물</b>이 끼어 있습니다.'
      ],
      hint: '진공 이젝터 · 흡착컵\n· 컵 마모·이물 / 이젝터 필터 막힘\n· 정상 -45kPa 이상\n· 컵 교체 후 흡착 시험 3회',
      opts: [
        { t: '흡착컵 마모와 이물을 확인하고 이젝터 필터를 청소한 뒤 -45kPa 회복과 흡착 3회를 확인한다.', ok: true, why: '진공 저하는 대부분 컵 마모·필터 막힘입니다. 청소·교체 후 게이지로 확인해야 합니다.' },
        { t: '로봇을 더 세게 눌러 블랭크를 집는다.', ok: false, why: '블랭크 변형과 컵 손상만 늘어납니다.' },
        { t: '이송 속도를 두 배로 올려 빨리 지나간다.', ok: false, why: '흡착이 불안정한 상태에서 속도를 올리면 낙하 사고가 납니다.' }
      ]
    },
    {
      id: 'guncool', cells: ['pweld'], reward: 150000,
      title: '용접 건 과열 · 냉각수 유량 저하',
      code: 'WELD GUN · COOLING',
      symptom: [
        '용접 건 트랜스 <b>과열 알람</b>이 30분마다 뜹니다.',
        '냉각수 유량이 <b>6 → 3 L/min</b>, 온도는 42℃까지 올라갑니다.',
        '건 케이블 피복이 <b>갈라져</b> 보입니다.'
      ],
      hint: '스폿 건 냉각 계통\n· 냉각수 유량·온도(공급 25℃ 이하)\n· 케이블 단선·피복 손상\n· 드레인·에어 혼입 확인',
      opts: [
        { t: '냉각수 유량과 온도, 케이블 피복을 확인하고 에어 혼입을 빼낸 뒤 유량 6L/min 회복을 확인한다.', ok: true, why: '과열 + 유량 저하는 냉각 계통 막힘·에어 혼입·케이블 손상이 원인입니다. 유량 확인이 먼저입니다.' },
        { t: '과열 알람 설정값을 올려 계속 용접한다.', ok: false, why: '트랜스 소손으로 이어집니다. 알람은 보호 장치입니다.' },
        { t: '용접 속도를 올려 건이 쉬는 시간을 줄인다.', ok: false, why: '쉴 시간을 줄이면 온도는 더 빨리 올라갑니다.' }
      ]
    }
  ];

  /* BIW(차체) 라인 — 판넬 투입·지그 이후 */
  var M_BIW = [
    {
      id: 'strobe', cells: ['biw_in', 'jig', 'spot'], reward: 240000,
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
      id: 'carmatch', cells: ['spot', 'biw_in', 'jig'], reward: 260000,
      title: '차종 매치 에러 (SUB203 NEB)',
      code: 'SUB203 NEB · R0201/R0160',
      symptom: [
        'HMI에 <b>SUB203 NEB</b>가 뜨고 로봇이 다른 차종 프로그램을 잡습니다.',
        '<b>R0201</b>을 보내야 하는데 <b>R0160</b>으로 인식됩니다.',
        '차종 번호 <b>90</b>이 <b>26</b>으로 읽힙니다.'
      ],
      hint: 'PLC → 로봇 차종 비트\n· 차종 90 = 0101 1010 (SN07 + SN04 + SN02)\n· UO[17]에서 SN07 비트가 누락 → 26(0001 1010)으로 읽힘\n· SN07 / UO[17] 매핑표 확인',
      opts: [
        { t: 'UO[17]의 SN07 비트 매핑을 복구하고 차종을 다시 판별시킨다.', ok: true, why: '90이 26으로 읽히는 건 64비트(SN07)가 빠졌기 때문입니다. 매핑 복구 후 재판별이 정답입니다.' },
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
      id: 'interlock', cells: ['jig', 'spot', 'biw_in'], reward: 200000,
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
      id: 'fanuc', cells: ['spot', 'stud', 'biw_in'], reward: 280000,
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
      id: 'skid', cells: ['hang', 'biw_in'], reward: 190000,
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
      id: 'vacuum', cells: ['biw_in'], reward: 210000,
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
      id: 'motn023', cells: ['spot', 'stud', 'sealer', 'biw_in', 'jig'], reward: 230000,
      title: '모션 감시 과부하 (MOTN-023)',
      code: 'MOTN-023 · MOTION OVERLOAD',
      symptom: [
        'J2축에서 <b>MOTN-023</b> 과부하 알람이 반복됩니다.',
        '가감속 구간에서만 발생하고, 등속 구간에서는 정상입니다.',
        '암이 뻗은 자세에서 부하율이 <b>95%</b>까지 올라갑니다.'
      ],
      hint: 'FANUC 모션 감시\n· MOTN-023 = 축 토크/속도 감시 한계 초과\n· 티칭 포인트(특히 손목 자세) 확인\n· 부하율 80% 이하로 자세 재조정',
      opts: [
        { t: '티칭 포인트의 손목 자세와 접근 경로를 다시 잡아 부하율을 80% 이하로 낮춘다.', ok: true, why: '등속은 정상이고 가감속에서만 뜨는 과부하는 관성 부하 문제입니다. 자세·경로를 줄이는 것이 정답입니다.' },
        { t: '감시 한계값을 올려 알람이 뜨지 않게 한다.', ok: false, why: '한계를 풀면 감속기와 서보에 실제 과부하가 누적되어 수명이 급격히 줄어듭니다.' },
        { t: '속도를 50%로 고정해 생산한다.', ok: false, why: '택트만 두 배가 되고 원인은 남습니다.' }
      ]
    },
    {
      id: 'intp651', cells: ['biw_in', 'spot', 'jig'], reward: 225000,
      title: '프로그램 정지 · 인터럽트 (INTP-651)',
      code: 'INTP-651 · PAUSE / INTERRUPT',
      symptom: [
        '사이클 중간에 로봇이 <b>일시정지</b> 상태로 멈춥니다.',
        '펜던트에 <b>INTP-651</b>이 표시되고 재출발이 되지 않습니다.',
        '같은 위치에서만 멈추고, 리셋하면 한 사이클은 정상입니다.'
      ],
      hint: '인터럽트/정지 입력\n· INTP-651 = 프로그램 일시정지(hold) 상태\n· 안전도어·라이트커튼·외부 hold 신호 확인\n· 정지 원인 해소 후 RESET → START',
      opts: [
        { t: '외부 HOLD 신호(안전도어·라이트커튼)와 펜던트 정지 입력을 확인하고 원인 해소 후 리셋한다.', ok: true, why: 'INTP-651은 정지 입력이 살아 있는 상태입니다. 입력 원인을 없애야 재출발이 됩니다.' },
        { t: '전원을 껐다 켜서 강제로 초기화한다.', ok: false, why: '정지 입력이 남아 있으면 투입 직후 같은 위치에서 다시 멈춥니다.' },
        { t: 'HOLD 신호를 점퍼로 묶어 무시한다.', ok: false, why: '안전 관련 정지 신호를 무력화하는 조치입니다.' }
      ]
    },
    {
      id: 'vision', cells: ['inspect'], reward: 240000,
      title: '비전 검사 NG · 조명 열화',
      code: 'VISION · INSPECT NG',
      symptom: [
        '비전 검사에서 <b>용접 너겟 위치 NG</b>가 15% 발생합니다.',
        '같은 차체를 재검하면 <b>OK</b>로 나옵니다.',
        '링 조명이 한쪽만 어둡고, 측정값 편차가 커졌습니다.'
      ],
      hint: '비전 검사 게이트\n· 조명 밝기·균일도 확인(링 조명 열화)\n· 카메라 초점·렌즈 오염\n· 마스터(기준) 이미지 재등록 후 GRR 확인',
      opts: [
        { t: '링 조명 밝기와 렌즈 오염을 확인하고 마스터 이미지를 재등록한 뒤 재검한다.', ok: true, why: '같은 차체가 재검에서 OK면 제품이 아니라 검사 조건(조명·기준)이 흔들린 것입니다. 조명·렌즈·마스터 순으로 잡습니다.' },
        { t: 'NG 판정 기준(임계값)을 넓혀 불량을 통과시킨다.', ok: false, why: '검사 기준을 풀면 실제 불량이 출하로 흘러갑니다.' },
        { t: '검사 공정을 건너뛰고 생산량을 맞춘다.', ok: false, why: '품질 게이트를 없애는 조치로, 클레임과 리콜로 이어집니다.' }
      ]
    }
  ];

  var MISSIONS = M_PARTS.concat(M_BIW);

  var CELL_LABEL = {
    ds: '블랭크 공급 셀', press: '프레스 성형 셀', hem: '헴밍·도어 조립 셀',
    pweld: '도어 스폿 용접 셀', pqc: '치수·비전 검사 셀',
    biw_in: '판넬 투입 셀', jig: '지그 안착 셀', spot: '스폿 용접 셀',
    sealer: '실러 도포 셀', stud: '스터드 용접 셀', inspect: '비전 검사 셀', hang: '행거 이송 셀'
  };
  var LANE_LABEL = { P: '단품', A: 'BIW', B: 'B라인' };

  /* ───────────────────────────── 상태 ───────────────────────────── */
  var SAVE_KEY = 'kroong.smartfactory.v2';
  var OLD_KEY = 'kroong.smartfactory.v1';
  var MAX_MONEY = 9e11;

  function freshState() {
    return {
      money: 500000, parts: 0, bodies: 0, combo: 1, bestCombo: 1,
      lines: {
        hem: false, pweld: false, pqc: false,
        biw: false, spot: false, sealer: false, stud: false, inspect: false, hang: false,
        lineB: false
      },
      spd: 0, maint: 0, tune: 0,
      sound: true, seen: false, claimed: [], lastTs: 0, rate: 0
    };
  }
  var S = freshState();

  /* ───────────────────────────── 밸런스 ───────────────────────────── */
  var PRICE = {
    hem: 700000, pweld: 650000, pqc: 900000,
    biw: 1800000, spot: 1400000,
    sealer: 3200000, stud: 2600000, inspect: 2200000, hang: 3600000,
    lineB: 14000000
  };
  var SPD_PRICE = [450000, 1100000, 2600000];
  var MAINT_PRICE = [400000, 900000, 2000000];
  var TUNE_BASE = 800000;

  function tuneCost() { return Math.round(TUNE_BASE * Math.pow(1.55, S.tune)); }
  function taktMul() { return Math.pow(0.9, S.spd); }

  function partValue() {
    var v = 16000;
    if (S.lines.hem) v += 9000;
    if (S.lines.pweld) v += 7000;
    if (S.lines.pqc) v += 5000;
    return Math.round(v * Math.pow(1.05, S.tune));
  }
  function bodyValue() {
    var v = 150000;
    if (S.lines.sealer) v += 60000;
    if (S.lines.stud) v += 50000;
    if (S.lines.inspect) v += 40000;
    if (S.lines.hang) v += 70000;
    return Math.round(v * Math.pow(1.08, S.tune));
  }
  function rates() {
    var part = partValue() / Math.max(0.5, sf ? sf.partCycle() : 3.4);
    var body = 0;
    if (S.lines.biw && sf) {
      body = bodyValue() / Math.max(0.5, sf.bodyCycle()) * (S.lines.lineB ? 2 : 1);
    }
    return { part: part, body: body, total: part + body };
  }

  /* ───────────────────────────── DOM ───────────────────────────── */
  var el = {};
  ['uiMoney', 'uiParts', 'uiBodies', 'uiPerSec', 'uiStatus', 'uiStatusPill', 'uiCombo',
    'uiPhase', 'quest', 'questTitle', 'questDesc', 'questBar', 'questGo',
    'alarmBar', 'alarmCell', 'alarmCode', 'alarmGo', 'walkUI', 'joy', 'joyKnob',
    'btnInteract', 'interactTxt', 'btnExitWalk', 'dock', 'btnShop', 'btnAlarm', 'alarmBtnTxt',
    'btnReset', 'dockHint', 'toast', 'popLayer', 'flash', 'shop', 'shopList', 'shopMoney',
    'mission', 'missionCard', 'mCell', 'mCode', 'mTitle', 'mSymptoms', 'mHint', 'mReward', 'mLoss',
    'mOpts', 'mResult', 'mClose', 'confirm', 'cOk', 'cCancel', 'intro', 'btnStart', 'btnSpeed',
    'btnWalk', 'btnSound', 'introFoot', 'nogl'].forEach(function (id) { el[id] = document.getElementById(id); });

  var sf = null;
  var started = false;
  var alarmTimer = 0, alarmGap = 34, alarmCooldown = 8, alarmClock = 0;
  var curMission = null, missionCell = null, retryUntil = 0, retryT = null;
  var forcedMission = false;
  var manualCd = 0;
  var lastSave = 0, lastTick = performance.now();
  var secAcc = 0;
  var rateCache = { part: 0, body: 0, total: 0 };
  var shipSfxT = -9, pressSfxT = -9;

  /* ───────────────────────────── 유틸 ───────────────────────────── */
  function won(n) { return '₩' + Math.round(n).toLocaleString('ko-KR'); }
  function wonShort(n) {
    if (n >= 100000000) return '₩' + (n / 100000000).toFixed(2) + '억';
    if (n >= 10000) return '₩' + Math.round(n / 10000).toLocaleString('ko-KR') + '만';
    return won(n);
  }
  function toast(msg, kind, ms) {
    el.toast.textContent = msg;
    el.toast.className = 'toast' + (kind ? ' ' + kind : '');
    el.toast.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.hidden = true; }, ms || 2400);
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
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }

  /* ───────────────────────────── 사운드 ───────────────────────────── */
  var AC = null;
  function audio() {
    if (!S.sound) return null;
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; }
    }
    if (AC && AC.state === 'suspended') { try { AC.resume(); } catch (e) { } }
    return AC;
  }
  function tone(freq, dur, type, vol, slide) {
    var c = audio();
    if (!c) return;
    var t0 = c.currentTime;
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol || 0.05, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, hp) {
    var c = audio();
    if (!c) return;
    var n = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, n, c.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = c.createBufferSource();
    src.buffer = buf;
    var f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp || 1800;
    var g = c.createGain();
    g.gain.value = vol || 0.05;
    src.connect(f); f.connect(g); g.connect(c.destination);
    src.start();
  }
  function sfx(kind) {
    if (!S.sound) return;
    if (kind === 'press') { tone(78, 0.16, 'sine', 0.055, 42); }
    else if (kind === 'weld') { noise(0.1, 0.028, 2600); }
    else if (kind === 'ship') { tone(880, 0.08, 'triangle', 0.035); tone(1320, 0.1, 'triangle', 0.028); }
    else if (kind === 'ok') { tone(660, 0.09, 'square', 0.04); tone(990, 0.14, 'square', 0.032); }
    else if (kind === 'fail') { tone(220, 0.22, 'sawtooth', 0.05, 120); }
    else if (kind === 'alarm') { tone(740, 0.18, 'square', 0.05); setTimeout(function () { tone(520, 0.22, 'square', 0.045); }, 160); }
    else if (kind === 'buy') { tone(520, 0.08, 'triangle', 0.045); setTimeout(function () { tone(780, 0.12, 'triangle', 0.04); }, 70); }
  }

  /* ───────────────────────────── 저장 ───────────────────────────── */
  function save() {
    try {
      rateCache = rates();
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 2,
        money: Math.round(S.money), parts: S.parts, bodies: S.bodies,
        combo: S.combo, best: S.bestCombo, lines: S.lines,
        spd: S.spd, maint: S.maint, tune: S.tune, sound: S.sound,
        claimed: S.claimed, seen: true, rate: Math.round(rateCache.total),
        ts: Date.now()
      }));
    } catch (e) { }
  }

  function sanitize(d) {
    if (!d || typeof d !== 'object') return null;
    var out = freshState();
    var money = +d.money;
    out.money = isFinite(money) && money >= 0 ? Math.min(MAX_MONEY, money) : 500000;
    out.parts = Math.max(0, +d.parts || 0);
    out.bodies = Math.max(0, +d.bodies || 0);
    out.combo = Math.max(1, Math.min(9, +d.combo || 1));
    out.bestCombo = Math.max(out.combo, +d.best || 1);
    out.spd = Math.max(0, Math.min(3, +d.spd || 0));
    out.maint = Math.max(0, Math.min(3, +d.maint || 0));
    out.tune = Math.max(0, Math.min(60, +d.tune || 0));
    out.sound = d.sound !== false;
    out.seen = !!d.seen;
    out.claimed = Array.isArray(d.claimed) ? d.claimed.filter(function (x) { return typeof x === 'string'; }) : [];
    out.lastTs = +d.ts || 0;
    out.rate = Math.max(0, +d.rate || 0);
    if (d.lines && typeof d.lines === 'object') {
      Object.keys(out.lines).forEach(function (k) { out.lines[k] = !!d.lines[k]; });
    }
    return out;
  }

  /* v1(완성차 스타트) 세이브 → v2(단품 스타트) 안전 마이그레이션 */
  function migrateV1() {
    var raw = null;
    try { raw = localStorage.getItem(OLD_KEY); } catch (e) { return null; }
    if (!raw) return null;
    var d;
    try { d = JSON.parse(raw); } catch (e) { return null; }
    if (!d || typeof d !== 'object') return null;
    var out = freshState();
    var money = +d.money;
    out.money = isFinite(money) && money >= 0 ? Math.min(MAX_MONEY, money) : 800000;
    out.parts = 0;
    out.bodies = Math.max(0, +d.produced || 0);
    out.combo = Math.max(1, Math.min(9, +d.combo || 1));
    out.bestCombo = Math.max(out.combo, +d.best || 1);
    var rob = d.rob || {};
    /* v1에서 BIW 설비를 산 사람은 이미 차체 단계까지 온 것으로 본다 */
    var anyBiw = !!(rob.sealer || rob.stud || rob.hanger || rob.inspect || rob.lineB);
    out.lines.hem = anyBiw;
    out.lines.pweld = anyBiw;
    out.lines.pqc = anyBiw;
    out.lines.biw = anyBiw;
    out.lines.spot = anyBiw;
    out.lines.sealer = !!rob.sealer;
    out.lines.stud = !!rob.stud;
    out.lines.inspect = !!rob.inspect;
    out.lines.hang = !!rob.hanger;
    out.lines.lineB = !!rob.lineB;
    out.spd = Math.max(0, Math.min(3, +d.spd || 0));
    out.maint = Math.max(0, Math.min(3, +d.maint || 0));
    out.tune = Math.max(0, Math.min(60, +d.tuning || 0));
    out.seen = true;
    out.lastTs = +d.ts || 0;
    out.migrated = true;
    return out;
  }

  function load() {
    var parsed = null;
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw) parsed = sanitize(JSON.parse(raw));
    } catch (e) { parsed = null; }
    if (!parsed) parsed = migrateV1();
    if (parsed) {
      S = parsed;
      if (!Array.isArray(S.claimed)) S.claimed = [];
    }
    /* 손상 세이브로 흰 화면이 되지 않도록 항상 기본값 보정 */
    if (!S.lines) S = freshState();
  }

  function resetAll() {
    try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(OLD_KEY); } catch (e) { }
    S = freshState();
    curMission = null; missionCell = null;
    if (retryT) { clearInterval(retryT); retryT = null; }
    el.mission.hidden = true; el.alarmBar.hidden = true;
    if (sf) { sf.clearAlarm(); sf.setAlarmCode(''); }
    alarmTimer = 0; alarmGap = 34; cooldownReset();
    applyCfg();
    syncHud();
    save();
    toast('공장을 초기화했습니다 · 프레스 단품 라인부터', 'warn');
    closeShop();
  }
  function cooldownReset() { alarmCooldown = 8; manualCd = 0; }

  /* ───────────────────────────── HUD ───────────────────────────── */
  function setText(node, txt) {
    if (!node) return;
    if (node.__t === txt) return;
    node.__t = txt; node.textContent = txt;
  }
  function phaseOf() {
    if (S.lines.lineB) return { n: 6, name: '2라인 양산' };
    if (S.lines.hang) return { n: 5, name: 'BIW 완성차' };
    if (S.lines.biw) return { n: 4, name: 'BIW 차체 라인' };
    if (S.lines.pqc) return { n: 3, name: '도어 완성 라인' };
    if (S.lines.hem) return { n: 2, name: '도어 서브라인' };
    return { n: 1, name: '프레스 단품' };
  }
  function syncHud() {
    setText(el.uiMoney, won(S.money));
    setText(el.uiParts, String(S.parts));
    setText(el.uiBodies, String(S.bodies));
    rateCache = rates();
    setText(el.uiPerSec, wonShort(rateCache.total));
    setText(el.uiCombo, '콤보 ×' + S.combo);
    el.uiCombo.className = 'pill' + (S.combo > 1 ? ' combo' : ' ghost');
    var p = phaseOf();
    setText(el.uiPhase, p.n + '단계 · ' + p.name);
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
    var afford = affordableCount();
    setText(el.dockHint, afford > 0 ? '살 수 있는 것 ' + afford : '자금을 모으세요');
    if (curMission) {
      setText(el.mReward, won(missionReward()));
      setText(el.mLoss, '정지 손실 ' + wonShort(laneRate()) + '/초');
    }
    updateQuest();
    if (manualCd > 0) setText(el.alarmBtnTxt, Math.ceil(manualCd) + 's');
    else setText(el.alarmBtnTxt, '돌발');
  }
  function layoutAlarm() {
    if (!el.alarmBar || !document.getElementById('hud')) return;
    var h = document.getElementById('hud').offsetHeight;
    el.alarmBar.style.top = Math.max(96, h + 4) + 'px';
  }

  /* ───────────────────────────── 다음 목표 ───────────────────────────── */
  var QUESTS = [
    { id: 'hem', title: '도어 헴밍·조립 셀 증설', desc: '판넬에 힌지를 붙여 도어 어셈블리로 납품', price: PRICE.hem, done: function () { return S.lines.hem; }, bonus: 80000 },
    { id: 'pweld', title: '도어 스폿 용접 셀 증설', desc: '도어 어셈블리 용접으로 단가 상승', price: PRICE.pweld, done: function () { return S.lines.pweld; }, bonus: 90000 },
    { id: 'pqc', title: '치수 검사 게이트', desc: '출하 치수 검사로 단품 신뢰 등급 확보', price: PRICE.pqc, done: function () { return S.lines.pqc; }, bonus: 100000 },
    { id: 'biw', title: 'BIW 메인 라인 착공', desc: '판넬 투입·지그를 세워 차체 조립 시작', price: PRICE.biw, done: function () { return S.lines.biw; }, bonus: 150000 },
    { id: 'spot', title: '차체 스폿 용접 2기', desc: '차체 골격을 실제로 붙입니다', price: PRICE.spot, done: function () { return S.lines.spot; }, bonus: 150000 },
    { id: 'sealer', title: '실러 도포 로봇', desc: '방수·방청 비드로 차체당 단가 상승', price: PRICE.sealer, done: function () { return S.lines.sealer; }, bonus: 180000 },
    { id: 'stud', title: '스터드 용접 셀', desc: '스터드 용접 공정 추가', price: PRICE.stud, done: function () { return S.lines.stud; }, bonus: 180000 },
    { id: 'inspect', title: '비전 검사 게이트', desc: '출하 검사로 완성차 품질 확보', price: PRICE.inspect, done: function () { return S.lines.inspect; }, bonus: 180000 },
    { id: 'hang', title: '행거 이송·출하', desc: '완성차 출하 라인을 완성합니다', price: PRICE.hang, done: function () { return S.lines.hang; }, bonus: 250000 },
    { id: 'lineB', title: 'B라인 증설', desc: '두 번째 차체 라인으로 생산량 2배', price: PRICE.lineB, done: function () { return S.lines.lineB; }, bonus: 400000 }
  ];
  function nextQuest() {
    for (var i = 0; i < QUESTS.length; i++) if (!QUESTS[i].done()) return QUESTS[i];
    return null;
  }
  function updateQuest() {
    var q = nextQuest();
    if (!q) {
      setText(el.questTitle, '전 공정 완성!');
      setText(el.questDesc, '로봇 튜닝·예지보전으로 수익을 더 키워보세요');
      el.questBar.style.width = '100%';
      setText(el.questGo, '관리');
      return;
    }
    var pr = S.money / q.price;
    setText(el.questTitle, '다음: ' + q.title);
    setText(el.questDesc, q.desc + ' · ' + wonShort(q.price) + (pr >= 1 ? ' · 지금 가능' : ''));
    el.questBar.style.width = Math.max(2, Math.min(100, pr * 100)).toFixed(1) + '%';
    el.questBar.classList.toggle('ok', pr >= 1);
    setText(el.questGo, pr >= 1 ? '증설' : Math.round(pr * 100) + '%');
  }
  function claimQuests() {
    var got = [];
    QUESTS.forEach(function (q) {
      if (q.done() && S.claimed.indexOf(q.id) < 0) {
        S.claimed.push(q.id);
        S.money = Math.min(MAX_MONEY, S.money + q.bonus);
        got.push(q);
      }
    });
    if (got.length) {
      var q = got[got.length - 1];
      setTimeout(function () {
        toast('단계 완료 · ' + q.title + ' (+' + wonShort(q.bonus) + ')', 'good', 3200);
        sfx('ok');
      }, 260);
    }
  }

  /* ───────────────────────────── 3D 설정 ───────────────────────────── */
  function applyCfg() {
    if (!sf) return;
    sf.setConfig({
      hem: S.lines.hem, pweld: S.lines.pweld, pqc: S.lines.pqc,
      biw: S.lines.biw, spot: S.lines.spot, sealer: S.lines.sealer,
      stud: S.lines.stud, inspect: S.lines.inspect, hang: S.lines.hang,
      lineB: S.lines.lineB, taktMul: taktMul()
    });
    syncHud();
  }

  /* ───────────────────────────── 미션 ───────────────────────────── */
  function availableCells() { return sf ? sf.cells() : []; }

  function pickAlarm() {
    var cells = availableCells();
    if (!cells.length) return null;
    var ids = {};
    cells.forEach(function (c) { ids[c.id] = true; });
    var avail = MISSIONS.filter(function (m) {
      return m.cells.some(function (cid) { return ids[cid]; });
    });
    if (!avail.length) return null;
    var m = avail[Math.floor(Math.random() * avail.length)];
    var cellIds = m.cells.filter(function (cid) { return ids[cid]; });
    var cid = cellIds[Math.floor(Math.random() * cellIds.length)];
    var cand = cells.filter(function (c) { return c.id === cid; });
    var cell = cand[Math.floor(Math.random() * cand.length)];
    return { mission: m, cell: cell };
  }

  function laneRate() {
    rateCache = rates();
    if (!missionCell) return rateCache.total;
    if (missionCell.lane === 'B' || missionCell.lane === 'A') return rateCache.body;
    return rateCache.part;
  }
  function missionReward() {
    if (!curMission) return 0;
    var decay = 1 - 0.35 * Math.min(1, alarmClock / 90);
    var comboMul = 1 + 0.15 * (S.combo - 1);
    var maintMul = 1 + 0.12 * S.maint;
    var forcedMul = forcedMission ? 0.6 : 1;
    return Math.round(curMission.reward * decay * comboMul * maintMul * forcedMul);
  }

  function triggerAlarm(force) {
    if (!started) return;
    if (curMission) return;
    if (!force && alarmCooldown > 0) return;
    var pick = pickAlarm();
    if (!pick) return;
    /* 같은 미션이 다시 걸려도 풀 수 있도록 상태를 매번 초기화한다 */
    pick.mission.done = false;
    curMission = pick.mission;
    missionCell = pick.cell;
    forcedMission = !!force;
    alarmClock = 0;
    sf.setAlarm(pick.cell.key);
    if (sf.setAlarmCode) sf.setAlarmCode(pick.mission.code);
    flash();
    vibrate([35, 45, 35]);
    sfx('alarm');
    var shortName = (LANE_LABEL[pick.cell.lane] || '') + ' ' + (CELL_LABEL[pick.cell.id] || pick.cell.name);
    el.alarmCell.textContent = shortName.trim();
    el.alarmCode.textContent = pick.mission.code + ' · 라인 정지';
    el.alarmBar.hidden = false;
    showMission();
    syncHud();
    layoutAlarm();
    save();
  }

  function showMission() {
    if (!curMission) return;
    var m = curMission;
    el.mCell.textContent = missionCell
      ? ((LANE_LABEL[missionCell.lane] || '') + ' ' + (CELL_LABEL[missionCell.id] || missionCell.name)).trim()
      : '공장';
    el.mCode.textContent = m.code;
    el.mTitle.innerHTML = m.title;
    el.mSymptoms.innerHTML = m.symptom.map(function (s) { return '<li>' + s + '</li>'; }).join('');
    el.mHint.textContent = m.hint;
    setText(el.mReward, won(missionReward()));
    setText(el.mLoss, '정지 손실 ' + wonShort(laneRate()) + '/초');
    if (!m.done) {
      el.mResult.hidden = true;
      el.mResult.innerHTML = '';
      el.mClose.hidden = true;
    }
    retryUntil = 0;
    renderOpts();
    el.mission.hidden = false;
    el.missionCard.scrollTop = 0;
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
    var m = curMission;
    if (m.done) return;
    var all = el.mOpts.querySelectorAll('.opt');
    for (var i = 0; i < all.length; i++) { all[i].classList.add('dim'); all[i].disabled = true; }

    if (opt.ok) {
      btn.classList.remove('dim'); btn.classList.add('ok');
      var reward = missionReward();
      S.money = Math.min(MAX_MONEY, S.money + reward);
      S.combo = Math.min(9, S.combo + 1);
      S.bestCombo = Math.max(S.bestCombo, S.combo);
      m.done = true;
      el.mResult.hidden = false;
      el.mResult.className = 'm-result good';
      el.mResult.innerHTML = '<b>조치 완료 — 라인 복구</b><br>' + opt.why +
        '<br><br><b>보상 ' + won(reward) + '</b> · 콤보 ×' + S.combo +
        (S.maint ? ' · 예지보전 +' + Math.round(0.12 * S.maint * 100) + '%' : '');
      el.mClose.hidden = false;
      el.mClose.textContent = '라인 재가동';
      pop('+' + won(reward), 50, 44, true);
      sfx('ok');
      vibrate(24);
    } else {
      btn.classList.remove('dim'); btn.classList.add('no');
      var broke = S.combo > 1;
      S.combo = 1;
      el.mResult.hidden = false;
      el.mResult.className = 'm-result bad';
      el.mResult.innerHTML = '<b>조치 실패 — 재점검</b><br>' + opt.why +
        '<br><br>5초 뒤 다시 조치할 수 있습니다.' + (broke ? '<br><span class="combo-lost">콤보가 초기화되었습니다</span>' : '');
      retryUntil = performance.now() + 5000;
      el.mClose.hidden = true;
      sfx('fail');
      vibrate(60);
      if (retryT) clearInterval(retryT);
      retryT = setInterval(function () {
        var left = Math.ceil((retryUntil - performance.now()) / 1000);
        var cd = el.mResult.querySelector('.cd');
        if (left <= 0) {
          clearInterval(retryT); retryT = null;
          el.mResult.innerHTML = '<b>재점검 준비 완료</b><br>다시 조치를 선택하세요.';
          el.mResult.className = 'm-result';
          renderOpts();
        } else {
          if (!cd) {
            cd = document.createElement('div');
            cd.className = 'cd';
            el.mResult.appendChild(cd);
          }
          cd.textContent = '재점검까지 ' + left + '초';
        }
      }, 250);
    }
    syncHud();
    save();
  }

  function closeMission() {
    if (!curMission) return;
    if (!curMission.done) { el.mission.hidden = true; return; }
    if (retryT) { clearInterval(retryT); retryT = null; }
    el.mission.hidden = true;
    el.alarmBar.hidden = true;
    curMission = null;
    missionCell = null;
    forcedMission = false;
    if (sf) { sf.clearAlarm(); if (sf.setAlarmCode) sf.setAlarmCode(''); }
    alarmTimer = 0;
    alarmGap = 32 + 9 * S.maint + Math.random() * 12;
    alarmCooldown = 6;
    flash();
    toast('라인 재가동 · 콤보 ×' + S.combo, 'good');
    syncHud();
    save();
  }

  /* ───────────────────────────── 상점 ───────────────────────────── */
  function itemDef(id) {
    var d = {
      hem: { ico: '🚪', name: '도어 헴밍·조립 셀', desc: '판넬에 힌지·헴밍 → 도어 어셈블리 · 단품 +₩9,000' },
      pweld: { ico: '⚡', name: '도어 스폿 용접 셀', desc: '도어 어셈블리 용접 · 단품 +₩7,000' },
      pqc: { ico: '📐', name: '치수 검사 게이트', desc: '출하 치수 검사 · 단품 +₩5,000' },
      biw: { ico: '🏗️', name: 'BIW 메인 라인 착공', desc: '판넬 투입 + 지그 안착 · 차체 ₩150,000부터' },
      spot: { ico: '🤖', name: '차체 스폿 용접 2기', desc: '차체 골격 용접 · 차체 완성' },
      sealer: { ico: '🧴', name: '실러 도포 로봇', desc: '방수·방청 비드 · 차체 +₩60,000' },
      stud: { ico: '🔩', name: '스터드 용접 셀', desc: '스터드 용접 공정 · 차체 +₩50,000' },
      inspect: { ico: '🔎', name: '비전 검사 게이트', desc: '출하 검사 · 차체 +₩40,000' },
      hang: { ico: '🏭', name: '행거 이송·출하', desc: '완성차 출하 · 차체 +₩70,000' },
      lineB: { ico: '🏢', name: 'B라인 증설', desc: '두 번째 차체 라인 · 차체 생산 2배' }
    }[id];
    return d;
  }
  var REQ = {
    hem: null, pweld: 'hem', pqc: 'pweld',
    biw: 'pqc', spot: 'biw', sealer: 'spot', stud: 'sealer',
    inspect: 'stud', hang: 'inspect', lineB: 'hang'
  };
  var SHOP = [
    {
      sec: '1 · 단품 라인 (프레스 → 도어)',
      items: ['hem', 'pweld', 'pqc']
    },
    {
      sec: '2 · 차체(BIW) 라인',
      items: ['biw', 'spot', 'sealer', 'stud', 'inspect', 'hang', 'lineB']
    }
  ];

  function affordableCount() {
    var n = 0;
    ['hem', 'pweld', 'pqc', 'biw', 'spot', 'sealer', 'stud', 'inspect', 'hang', 'lineB'].forEach(function (id) {
      if (!S.lines[id] && S.money >= PRICE[id] && reqOk(id)) n++;
    });
    if (S.spd < 3 && S.money >= SPD_PRICE[S.spd]) n++;
    if (S.maint < 3 && S.money >= MAINT_PRICE[S.maint]) n++;
    if (S.money >= tuneCost()) n++;
    return n;
  }
  function reqOk(id) {
    var r = REQ[id];
    return !r || !!S.lines[r];
  }

  function buy(id) {
    if (id === 'spd') {
      if (S.spd >= 3) return;
      var price = SPD_PRICE[S.spd];
      if (S.money < price) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
      S.money -= price; S.spd++;
      toast('라인 택트 ' + Math.round(taktMul() * 100) + '% · 사이클 단축', 'good');
    } else if (id === 'maint') {
      if (S.maint >= 3) return;
      var mp = MAINT_PRICE[S.maint];
      if (S.money < mp) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
      S.money -= mp; S.maint++;
      toast('자동 예지보전 Lv.' + S.maint + ' · 알람 간격 증가', 'good');
    } else if (id === 'tune') {
      var tc = tuneCost();
      if (S.money < tc) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
      S.money -= tc; S.tune++;
      toast('로봇 튜닝 · 단가 +5%', 'good');
    } else if (PRICE[id] != null) {
      if (!reqOk(id)) { toast('선행 공정을 먼저 증설하세요', 'bad'); sfx('fail'); return; }
      if (S.lines[id]) return;
      var p = PRICE[id];
      if (S.money < p) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
      S.money -= p;
      S.lines[id] = true;
      toast(
        id === 'biw' ? 'BIW 라인 착공 · 판넬이 차체 라인으로 흐릅니다' :
          id === 'lineB' ? 'B라인 가동 · 차체 생산 2배' :
            id === 'hem' ? '헴밍 셀 가동 · 도어 어셈블리 납품 시작' :
              '셀 가동 시작', 'good');
      sfx('buy');
      vibrate(18);
    } else return;

    applyCfg();
    claimQuests();
    renderShop();
    syncHud();
    save();
  }

  function renderShop() {
    el.shopList.innerHTML = '';
    SHOP.forEach(function (grp) {
      var sec = document.createElement('div');
      sec.className = 'sh-sec';
      var h = document.createElement('h3');
      h.textContent = grp.sec;
      sec.appendChild(h);
      grp.items.forEach(function (id) {
        var it = itemDef(id);
        var owned = !!S.lines[id];
        var locked = !reqOk(id);
        var price = PRICE[id];
        var can = !owned && !locked && S.money >= price;
        var card = document.createElement('div');
        card.className = 'card' + (owned ? ' max' : (locked ? ' locked' : ''));
        var sub = it.desc;
        if (locked) sub = '선행: ' + itemDef(REQ[id]).name;
        card.innerHTML =
          '<div class="cico">' + it.ico + '</div>' +
          '<div class="cbody"><b>' + it.name + '</b><span>' + sub + '</span></div>' +
          '<button class="buy ' + (owned ? 'done' : (can ? '' : 'no')) + '" type="button">' +
          (owned ? '가동 중' : (locked ? '잠김' : won(price))) + '</button>';
        var btn = card.querySelector('.buy');
        if (!owned && !locked) btn.addEventListener('click', function () { buy(id); });
        sec.appendChild(card);
      });
      el.shopList.appendChild(sec);
    });

    /* 라인 · 관리 */
    var sec2 = document.createElement('div');
    sec2.className = 'sh-sec';
    sec2.innerHTML = '<h3>3 · 라인 · 관리</h3>';
    sec2.appendChild(upgradeCard('spd', '⚡', '라인 택트 단축', '모든 라인 사이클 −10%',
      SPD_PRICE[Math.min(2, S.spd)], S.spd, 3));
    sec2.appendChild(upgradeCard('maint', '🛠️', '자동 예지보전', '알람 간격 +25% · 보상 +12%',
      MAINT_PRICE[Math.min(2, S.maint)], S.maint, 3));
    sec2.appendChild(upgradeCard('tune', '📈', '로봇 튜닝', '단가 +5% (반복 구매)',
      tuneCost(), S.tune, 0));
    el.shopList.appendChild(sec2);
  }

  function upgradeCard(id, ico, name, desc, price, lvl, max) {
    var card = document.createElement('div');
    var maxed = max > 0 && lvl >= max;
    var can = !maxed && S.money >= price;
    card.className = 'card' + (maxed ? ' max' : '');
    var pips = '';
    if (max > 0) {
      pips = '<div class="pips">';
      for (var i = 0; i < max; i++) pips += '<i class="' + (i < lvl ? 'on' : '') + '"></i>';
      pips += '</div>';
    } else if (lvl > 0) {
      pips = '<div class="pips"><i class="on"></i><i class="' + (lvl >= 1 ? 'on' : '') + '"></i><i class="' + (lvl >= 2 ? 'on' : '') + '"></i></div>';
    }
    card.innerHTML =
      '<div class="cico">' + ico + '</div>' +
      '<div class="cbody"><b>' + name + (max > 0 ? ' Lv.' + lvl : ' ×' + lvl) + '</b><span>' + desc + '</span>' + pips + '</div>' +
      '<button class="buy ' + (maxed ? 'done' : (can ? '' : 'no')) + '" type="button">' +
      (maxed ? '최대' : won(price)) + '</button>';
    var btn = card.querySelector('.buy');
    if (!maxed) btn.addEventListener('click', function () { buy(id); });
    return card;
  }

  function openShop() { renderShop(); el.shop.hidden = false; }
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
    if (!r) { joyEnd(); el.btnInteract.hidden = true; }
    else toast('조이스틱·방향키로 걸어 다니세요', '', 1800);
    layoutAlarm();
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
    var appEl = document.getElementById('app');
    if (appEl && !S.seen) appEl.classList.add('intro-open');
    sf = window.SF3D && window.SF3D.create ? window.SF3D.create(document.getElementById('scene'), {
      onProduce: function (laneId, kind) {
        var v = kind === 'biw' ? bodyValue() : partValue();
        S.money = Math.min(MAX_MONEY, S.money + v);
        if (kind === 'biw') S.bodies++; else S.parts++;
        if (S.parts % 5 === 0 || kind === 'biw') {
          pop('+' + wonShort(v), 50, kind === 'biw' ? 44 : 58, kind === 'biw');
        }
        var now = performance.now() / 1000;
        if (now - shipSfxT > 1.1) { shipSfxT = now; sfx('ship'); }
        syncHud();
      },
      onBeat: function (kind) {
        if (kind === 'press') {
          var now = performance.now() / 1000;
          if (now - pressSfxT > 0.85) { pressSfxT = now; sfx('press'); }
        }
      },
      onNear: nearCell,
      onCellTap: function (info) {
        if (!info) return;
        if (info.alarmed) {
          el.alarmBar.hidden = false;
          showMission();
        } else {
          toast((CELL_LABEL[info.id] || info.name) + ' · 정상 가동', '', 1500);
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
    layoutAlarm();
    setTimeout(layoutAlarm, 600);

    var offGain = 0;
    if (S.seen && S.lastTs) {
      var away = (Date.now() - S.lastTs) / 1000;
      if (away > 180) {
        offGain = Math.min(away, 8 * 3600) * Math.max(0, S.rate) * 0.5;
        if (offGain > 5000) {
          S.money = Math.min(MAX_MONEY, S.money + offGain);
        } else offGain = 0;
      }
    }

    function beginGame(first) {
      var ap = document.getElementById('app');
      if (ap) ap.classList.remove('intro-open');
      el.intro.classList.add('out');
      setTimeout(function () { el.intro.style.display = 'none'; }, 520);
      if (started) return;
      started = true;
      sf.start();
      el.walkUI.hidden = true;
      audio();
      if (first) {
        toast('가동 시작 · 프레스 단품 ' + won(partValue()) + '/EA', 'good', 3000);
      }
      if (offGain > 0) {
        setTimeout(function () {
          toast('자리를 비운 사이 +' + wonShort(offGain) + ' (50% 효율)', 'good', 4200);
        }, 1200);
      }
      save();
    }

    if (S.seen) el.btnStart.textContent = '이어서 가동';
    el.btnStart.addEventListener('click', function () { beginGame(true); });

    if (S.seen) {
      el.intro.style.display = 'none';
      el.intro.classList.add('out');
      beginGame(false);
    }

    el.btnShop.addEventListener('click', openShop);
    el.quest.addEventListener('click', openShop);
    document.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-close');
        if (t === 'shop') closeShop();
        if (t === 'confirm') el.confirm.hidden = true;
      });
    });
    el.btnReset.addEventListener('click', function () { el.confirm.hidden = false; });
    el.cCancel.addEventListener('click', function () { el.confirm.hidden = true; });
    el.cOk.addEventListener('click', function () { el.confirm.hidden = true; resetAll(); });

    el.btnAlarm.addEventListener('click', function () {
      if (curMission) {
        el.alarmBar.hidden = false;
        showMission();
        return;
      }
      if (manualCd > 0) { toast('돌발 점검은 ' + Math.ceil(manualCd) + '초 뒤 가능합니다', 'warn'); return; }
      alarmCooldown = 0;
      triggerAlarm(true);
      if (curMission) {
        manualCd = 45;
        toast('돌발 미션 발생 · 보상 60%', 'warn');
      }
    });
    el.btnSpeed.addEventListener('click', function () {
      var fast = el.btnSpeed.classList.toggle('on');
      sf.setSpeed(fast ? 2 : 1);
      el.btnSpeed.querySelector('span').textContent = fast ? '2x' : '1x';
      toast(fast ? '2배속' : '1배속', '', 1200);
    });
    el.btnSound.addEventListener('click', function () {
      S.sound = !S.sound;
      el.btnSound.querySelector('span').textContent = S.sound ? '🔊' : '🔇';
      el.btnSound.classList.toggle('off', !S.sound);
      if (S.sound) sfx('ok');
      save();
    });
    el.btnSound.querySelector('span').textContent = S.sound ? '🔊' : '🔇';
    el.btnSound.classList.toggle('off', !S.sound);

    el.btnWalk.addEventListener('click', function () { setWalk(!sf.walkState().on); });
    var zi = document.getElementById('btnZoomIn'), zo = document.getElementById('btnZoomOut');
    if (zi) zi.addEventListener('click', function () { if (sf.zoomIn) sf.zoomIn(); });
    if (zo) zo.addEventListener('click', function () { if (sf.zoomOut) sf.zoomOut(); });
    el.btnExitWalk.addEventListener('click', function () { setWalk(false); });
    el.alarmGo.addEventListener('click', function () {
      if (curMission) showMission();
      else el.alarmBar.hidden = true;
    });
    el.btnInteract.addEventListener('click', function () {
      var w = sf.walkState();
      var cell = availableCells().filter(function (c) { return c.key === w.near; })[0];
      if (!cell) { toast('가까이 있는 설비가 없습니다', '', 1500); return; }
      if (curMission) { showMission(); return; }
      toast((CELL_LABEL[cell.id] || cell.name) + ' · 정상 가동 · ' + cell.name, '', 1600);
    });
    el.mClose.addEventListener('click', closeMission);
    el.mission.addEventListener('click', function (e) {
      if (e.target === el.mission && curMission && curMission.done) closeMission();
    });

    window.addEventListener('resize', function () {
      if (sf) sf.resize();
      layoutAlarm();
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { if (sf) sf.resize(); layoutAlarm(); }, 260);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) save();
      else syncHud();
    });
    setInterval(function () { if (started) save(); }, 8000);
    window.addEventListener('pagehide', save);

    requestAnimationFrame(loop);
  }

  /* ───────────────────────────── 메인 루프 ───────────────────────────── */
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.2, (now - lastTick) / 1000);
    lastTick = now;
    if (!started || !sf) return;

    if (!curMission) {
      alarmCooldown -= dt;
      alarmTimer += dt;
      if (alarmTimer > alarmGap && alarmCooldown <= 0) {
        alarmTimer = 0;
        triggerAlarm(false);
      }
    } else if (!curMission.done) {
      alarmClock += dt;
      if (secAcc > 0.5) setText(el.mReward, won(missionReward()));
    }
    if (manualCd > 0) manualCd = Math.max(0, manualCd - dt);

    secAcc += dt;
    if (secAcc > 0.5) {
      secAcc = 0;
      syncHud();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
