/* =============================================================================
   스마트 팩토리 타이쿤 v3.11 — 게임 루프 · 경제 · 테크트리 · 돌발 트러블슈팅
   (Kroong Studio)
   -----------------------------------------------------------------------------
   v3.11 개편점
   · 대출 신용 등급·장기 대출 2호(설비 확장 대출)·연체 누적 잠금·선(先)상환 크레딧(AirlineSim·ColoTycoon·STONKS-9800)
   · 현장 반장 Lv.4 승급·교대 특성 연계 시너지 4종·반장 교체/해임 인수인계 비용·교대당 1회 제한(Idle Miner Tycoon·Two Point Hospital)
   · 사내보 호평 기사 다음 교대 버프 4종·여론 역풍 누적 '열정 경영' 패널티(Anno 1800)
   · 대표 칭호 HUD 표시·칭호 선택(War Thunder·Dueling Nexus) · 싱크 교환소에 특성 리롤·번개 즉시 완료 쿠폰(Balatro·RCT Touch·Alterna Vvelt)
   · SPC 전용 미션 규칙별 보상 차등·연속 해결 스트릭(Phaser Combo Multiplier) · 명예 기부 소비처(Prestige Upgrade Economy)
   · 보완: 인증 시 브랜드·품질 미달 누적 승계, 연체 부분 상환액 크레딧, 금형 소진 중 교대 시계 정지, 저장 문자열 XSS,
     새 금형 카운트 누락, 도감·업적 변조 검증, B라인 대기 알람 동작, 정지 시간 이중 계상, 리포트 포커스 자동 갱신,
     목표 바 상태 클래스, 로봇 이력 검증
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
      title: '헴밍 크랙 · 헴 폭 부족',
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
      title: '스폿 너겟 부족 · 팁 마모',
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

  /* v3.8 — SPC Nelson 8규칙 전용 트러블슈팅 미션 (규칙 감지 시 현장 점검으로 연결한다).
     현장 알람 코드 도감에는 24종(20 + SPC 4)이 등록되며, 이 4종은 무작위 알람이 아니라
     SPC 관리도에서 규칙이 새로 감지될 때만 발생한다. */
  var M_SPC = [
    {
      id: 'spcn2', cells: ['press'], reward: 150000, special: true,
      title: 'SPC 규칙 2 · 9점 연속 평균 편중',
      code: 'SPC · N2 RUN',
      symptom: [
        '최근 9타 이상 판넬 치수 편차가 모두 <b>평균 위쪽</b>에 몰려 있습니다.',
        '평균 편차가 <b>+0.12mm</b> 쪽으로 밀려 있고 Cpk가 내려갑니다.',
        '성형 후 판넬 플랜지 높이가 <b>한쪽으로 치우쳐</b> 보입니다.'
      ],
      hint: 'SPC 규칙 2 (9점 연속 같은 편) 대응\n· 상·하형 중심(센터링) 편심 확인\n· 좌우 클램프 압력 편차·다이 쿠션 압력 재확인\n· 편심 보정 후 시험 타발 3매로 평균 복귀 확인',
      opts: [
        { t: '금형 중심(센터링) 편심과 좌우 클램프·쿠션 압력 편차를 확인해 보정하고, 시험 타발 3매로 평균 복귀를 확인한다.', ok: true, why: '9점이 계속 같은 쪽에 있으면 우연이 아니라 공정 중심이 이동한 것입니다. 센터링·압력 편차를 잡고 시험 타발로 평균이 0으로 돌아오는지 봅니다.' },
        { t: '규격 공차를 +0.20mm 넓혀 편차를 통과시킨다.', ok: false, why: '공차를 풀면 평균이 이동한 상태로 조립에 들어가 갭 불량이 됩니다.' },
        { t: '측정기 전원을 껐다 켜서 값이 다시 나오게 한다.', ok: false, why: '값이 아니라 공정 중심이 이동한 것입니다. 측정 재시작은 원인을 덮습니다.' }
      ]
    },
    {
      id: 'spcn3', cells: ['press'], reward: 170000, special: true,
      title: 'SPC 규칙 3 · 6점 연속 상승 추세',
      code: 'SPC · N3 TREND',
      symptom: [
        '치수 편차가 <b>6타 연속</b> 우상향하며 규격 상한(<b>+0.30mm</b>)에 가까워집니다.',
        '타발 수가 쌓일수록 판넬 플랜지가 <b>말려 올라가는</b> 추세입니다.',
        '금형 연마 후 경과 타발 수가 <b>70% 이상</b>입니다.'
      ],
      hint: 'SPC 규칙 3 (6점 연속 상승/하락) 대응\n· 공구 마모 드리프트 여부 확인(타발 수·연마 이력)\n· 금형 연마 후 셋업·시험 타발 3매\n· 연마 후에도 추세면 성형유·냉각 온도 점검',
      opts: [
        { t: '타발 수와 연마 이력을 확인해 공구 마모 드리프트면 금형을 연마하고, 셋업 후 시험 타발 3매로 추세가 꺾이는지 본다.', ok: true, why: '연속 상승은 마모에 의한 드리프트의 전형입니다. 연마로 기준을 되돌린 뒤 시험 타발로 추세 종료를 확인합니다.' },
        { t: '상한에 닿을 때까지 그대로 생산하고 그때 대책을 세운다.', ok: false, why: '추세를 두면 규격 이탈이 먼저 나오고 출하 불량으로 이어집니다.' },
        { t: 'SPC 규칙 3을 꺼서 경고가 안 뜨게 한다.', ok: false, why: '경고를 끄는 것은 원인을 없애지 않습니다.' }
      ]
    },
    {
      id: 'spcn6', cells: ['press'], reward: 160000, special: true,
      title: 'SPC 규칙 6 · 5점 중 4점 1σ 밖',
      code: 'SPC · N6 SHIFT',
      symptom: [
        '최근 5타 중 <b>4타</b>가 1σ 밖에 같은 편으로 쏠립니다.',
        '유압 압력계가 <b>180 → 162 bar</b>로 오르내리며 변동합니다.',
        '다이 쿠션 공기압이 <b>주기적으로 떨어졌다</b> 회복됩니다.'
      ],
      hint: 'SPC 규칙 6 대응\n· 유압 유닛 압력 변동·펌프 토출압 확인\n· 다이 쿠션 공기압·레귤레이터 누설 점검\n· 압력 안정 후 시험 타발 3매',
      opts: [
        { t: '유압 유닛 압력 변동과 다이 쿠션 공기압·레귤레이터 누설을 점검해 압력을 안정시키고, 시험 타발 3매로 확인한다.', ok: true, why: '한쪽으로 쏠린 산포는 스트로크마다 성형력이 흔들려서 생깁니다. 유압·쿠션 압력 변동을 잡는 것이 먼저입니다.' },
        { t: '판넬 소재 두께를 두껍게 바꾼다.', ok: false, why: '소재를 바꾸면 중량·강성 규격이 틀어지고 압력 변동은 남습니다.' },
        { t: '성형 속도를 올려 편차가 생길 시간을 줄인다.', ok: false, why: '속도는 압력 맥동을 키워 산포를 더 넓힙니다.' }
      ]
    },
    {
      id: 'spcn8', cells: ['press'], reward: 180000, special: true,
      title: 'SPC 규칙 8 · 8점 양쪽 1σ 밖 산포',
      code: 'SPC · N8 STRADDLE',
      symptom: [
        '최근 8타가 <b>1σ 안쪽을 한 번도 지나지 않고</b> 위·아래로 넓게 흩어집니다.',
        '같은 금형·같은 조건인데 치수가 <b>+0.25mm ~ −0.25mm</b>로 요동칩니다.',
        '블랭크 입고 로트가 <b>어제 교체</b>되었습니다.'
      ],
      hint: 'SPC 규칙 8 대응\n· 블랭크 입고 로트 두께·재질 편차 확인\n· 로트 교체 시험 타발 3매\n· 문제 로트는 격리하고 이전 정상 로트로 생산',
      opts: [
        { t: '블랭크 입고 로트의 두께 편차를 측정하고 시험 타발로 확인해, 문제 로트를 격리하고 정상 로트로 돌린다.', ok: true, why: '한쪽 쏠림 없이 양쪽으로 넓게 흩어지는 것은 공정이 아니라 소재(로트) 산포입니다. 로트를 확인·격리해야 합니다.' },
        { t: '금형을 연마하면 산포가 줄어든다.', ok: false, why: '마모는 평균을 한 방향으로 밀지 양쪽으로 넓히지 않습니다. 원인은 소재 로트입니다.' },
        { t: '전수 선별로 규격 안 제품만 출하하면 된다.', ok: false, why: '선별만 하면 산포 원인이 남아 같은 일이 반복됩니다.' }
      ]
    },
    /* v3.10 — Nelson 규칙 1·4·5·7 전용 미션 추가(도감 24 → 28종). 원인 설명은 Minitab·qmbench의 규칙 해설을 따른다. */
    {
      id: 'spcn1', cells: ['press'], reward: 140000, special: true,
      title: 'SPC 규칙 1 · 1점 3σ 밖 이탈',
      code: 'SPC · N1 SPIKE',
      symptom: [
        '최근 타발 1매가 관리도 <b>±3σ 밖</b>으로 크게 벗어났습니다.',
        '바로 앞·뒤 타발은 정상 범위라 <b>단발 이탈</b>로 보입니다.',
        '해당 판넬 플랜지에 <b>작은 찍힘</b> 같은 이물 자국이 보입니다.'
      ],
      hint: 'SPC 규칙 1 (1점 3σ 밖) 대응\n· 단발 이상치 — 블랭크 이물·금형 이물·센서 순간 노이즈·측정값 입력 오류 확인\n· 해당 판넬 격리 후 재측정\n· 시험 타발 2매로 재현 여부 확인, 재현되지 않으면 기록 오류 점검',
      opts: [
        { t: '해당 판넬을 격리해 재측정하고 블랭크·금형 이물과 센서 상태를 확인한 뒤, 시험 타발 2매로 재현 여부를 본다.', ok: true, why: '한 점만 크게 벗어나는 것은 갑작스러운 특별 원인(이물·일회성 셋업·센서 노이즈·기록 오류)입니다. 재현 확인이 먼저입니다.' },
        { t: '이탈한 한 점을 빼고 관리도를 다시 그린다.', ok: false, why: '이탈점을 지우면 관리도가 공정을 감추게 됩니다. 원인을 확인하기 전에는 빼면 안 됩니다.' },
        { t: '규격 공차를 넓혀 이탈점을 규격 안으로 넣는다.', ok: false, why: '공차를 풀면 실제 불량 판넬이 조립·출하로 나갑니다.' }
      ]
    },
    {
      id: 'spcn4', cells: ['press'], reward: 155000, special: true,
      title: 'SPC 규칙 4 · 14점 번갈아 상승·하락',
      code: 'SPC · N4 ALT',
      symptom: [
        '치수 편차가 <b>14타 연속</b> 오르락내리락 번갈아 나옵니다.',
        '짝수 타마다 <b>+0.10mm</b>, 홀수 타마다 <b>−0.10mm</b> 쪽으로 기웁니다.',
        '블랭크 공급기가 <b>좌·우 2대</b> 번갈아 투입되고 있고, 작업자가 매 타 치수를 보고 손으로 보정해 왔습니다.'
      ],
      hint: 'SPC 규칙 4 (14점 번갈아) 대응\n· 두 원인이 번갈아 작용(2대 공급기·2개 캐비티·2명 작업자) 또는 과잉 보정\n· 공급원·캐비티·담당을 하나로 고정\n· 작업자 임의 보정 중지, 표준 셋업으로 복귀 후 시험 타발 3매',
      opts: [
        { t: '블랭크 공급원(좌·우 2대)과 금형 캐비티·측정 담당을 확인해 한 공급원으로 고정하고, 작업자 임의 보정을 멈추고 표준 셋업으로 되돌린 뒤 시험 타발 3매로 확인한다.', ok: true, why: '번갈아 오르내리는 것은 두 원인이 번갈아 작용하거나 매 타 손으로 보정한 과잉 보정의 전형입니다. 원인을 하나로 고정해야 합니다.' },
        { t: '매 타마다 치수를 보고 쿠션 압력을 손으로 보정한다.', ok: false, why: '매 타 보정하는 것이 바로 이 패턴을 만드는 과잉 보정입니다.' },
        { t: '관리도 표본 간격을 늘려 번갈아 나오는 값이 안 보이게 한다.', ok: false, why: '표본을 건너뛰면 패턴만 감추고 산포 원인은 그대로 남습니다.' }
      ]
    },
    {
      id: 'spcn5', cells: ['press'], reward: 165000, special: true,
      title: 'SPC 규칙 5 · 3점 중 2점 2σ 밖',
      code: 'SPC · N5 ZONE2',
      symptom: [
        '최근 3타 중 <b>2타</b>가 평균에서 <b>2σ 밖</b> 같은 편으로 벗어났습니다.',
        '증상이 나온 타발에서 <b>형체력</b>이 순간적으로 떨어지는 소리가 납니다.',
        '하형 클램프 볼트 하나가 손으로 흔들리고, 유압계 바늘이 <b>스파이크처럼 튑니다</b>.'
      ],
      hint: 'SPC 규칙 5 (3점 중 2점 2σ 밖) 대응\n· 중간 크기의 중심 이동 신호\n· 하형 클램프 재체결, 유압 어큐뮬레이터·릴리프 밸브·펌프 압력 맥동 점검\n· 압력 안정 후 시험 타발 3매',
      opts: [
        { t: '하형 클램프를 규정 토크로 재체결하고 유압 어큐뮬레이터·릴리프 밸브·펌프 압력 맥동을 점검해 안정시킨 뒤 시험 타발 3매로 확인한다.', ok: true, why: '규칙 5는 중간 크기의 이동 신호입니다. 클램프 풀림과 유압 순간 압력 강하를 잡는 것이 먼저입니다.' },
        { t: '임팩트 렌치 하나로 클램프를 더 세게 조이고 계속 생산한다.', ok: false, why: '과도한 클램프 조임은 금형 변형과 볼트 파손을 부릅니다.' },
        { t: '성형유를 더 뿌려 소리가 나지 않게 한다.', ok: false, why: '소리는 증상이고 원인은 클램프 유격·유압 맥동입니다.' }
      ]
    },
    {
      id: 'spcn7', cells: ['press'], reward: 145000, special: true,
      title: 'SPC 규칙 7 · 15점 1σ 안 (산포 과소)',
      code: 'SPC · N7 STRATIFY',
      symptom: [
        '최근 <b>15타 연속</b> 치수 편차가 좁은 1σ 안에만 들어와 있습니다.',
        '관리도는 조용한데 실제 판넬은 <b>0.01mm 단위로 반올림</b>한 값처럼 뭉개져 보입니다.',
        '측정 위치가 타발마다 <b>모서리·가운데를 오가고</b> 있습니다.'
      ],
      hint: 'SPC 규칙 7 (15점 1σ 안) 대응\n· 과도하게 안정적으로 보이면 관리 한계가 실제보다 넓거나 데이터가 뭉개진 것\n· 측정기 분해능·반올림·측정 위치 통일\n· 서브그룹 구분(로트·캐비티) 재정의 후 관리 한계 재계산',
      opts: [
        { t: '측정기 분해능(0.01mm)과 반올림·측정 위치를 통일하고, 서브그룹 구분(로트·캐비티)을 바로잡아 재측정한 값으로 관리 한계를 다시 계산한다.', ok: true, why: '1σ 안에만 15타가 몰리는 것은 좋은 공정이 아니라 측정이 뭉개졌거나 서브그룹이 섞여 한계가 넓게 계산된 신호입니다.' },
        { t: '너무 안정적이니 아무 조치도 하지 않는다.', ok: false, why: '한계가 넓어져 있어 실제 이상을 감지하지 못하는 상태일 수 있습니다.' },
        { t: '규격 공차를 좁혀 더 빡빡하게 관리한다.', ok: false, why: '측정과 서브그룹을 바로잡기 전에 공차를 좁히면 정상 판넬이 불량으로 쏟아집니다.' }
      ]
    }
  ];
  var SPC_MISSION = { 1: 'spcn1', 2: 'spcn2', 3: 'spcn3', 4: 'spcn4', 5: 'spcn5', 6: 'spcn6', 7: 'spcn7', 8: 'spcn8' };

  var MISSIONS = M_PARTS.concat(M_BIW, M_SPC);

  var CELL_LABEL = {
    ds: '블랭크 공급 셀', press: '프레스 성형 셀', hem: '헴밍·조립 셀',
    pweld: '스폿 용접 셀', pqc: '치수·비전 검사 셀',
    biw_in: '판넬 투입 셀', jig: '지그 안착 셀', spot: '스폿 용접 셀',
    sealer: '실러 도포 셀', stud: '스터드 용접 셀', inspect: '비전 검사 셀', hang: '행거 이송 셀'
  };
  var LANE_LABEL = { P: '단품', A: 'BIW', B: 'B라인' };

  /* ───────────────────────── 단품 금형 세트 (v2.2) ─────────────────────────
     프레스 한 라인은 한 번에 금형 한 세트만 물린다. 금형을 바꾸면 라인이 잠시
     서고(금형 교체 다운타임) 단가·사이클이 달라진다. 헴밍·스폿 서브라인은
     도어뿐 아니라 후드·펜더·루프의 플랜지 마감에도 함께 쓰인다. */
  var DIES = {
    door: { name: '도어 아우터', code: 'D-01', mul: 1.00, cycle: 1.00, price: 0, ico: '🚪', note: '기본 금형 · 헴밍·스폿 서브라인과 함께 성장' },
    hood: { name: '후드 아우터', code: 'H-02', mul: 1.75, cycle: 1.08, price: 600000, ico: '🔺', note: '대형 판넬 · 단가 +75% · 사이클 +8%' },
    fender: { name: '펜더 패널', code: 'F-03', mul: 2.50, cycle: 1.18, price: 1100000, ico: '🌙', note: '곡면 판넬 · 단가 +150% · 사이클 +18%' },
    roof: { name: '루프 패널', code: 'R-04', mul: 3.30, cycle: 1.26, price: 2000000, ico: '⬜', note: '초대형 판넬 · 단가 +230% · 사이클 +26%' }
  };
  var DIE_KEYS = ['door', 'hood', 'fender', 'roof'];
  var DIE_SWAP_SEC = 12;        /* 금형 교체 다운타임 (SMED 미적용 기준) */
  /* ───────── v3.5 — 금형 타발 수명 · SMED · 전력 · SPC ─────────
     프레스 금형은 타발(stroke)마다 마모된다. 타발 수명은 금형별로 다르고
     (도어 64 · 후드 54 · 펜더 46 · 루프 40타), 한계에 닿으면 프레스가 서고
     연마(폴리싱)로 되살린다. 연마할수록 비용이 오른다. */
  var DIE_LIFE = { door: 64, hood: 54, fender: 46, roof: 40 };
  var POLISH_BASE = { door: 80000, hood: 130000, fender: 180000, roof: 230000 };
  var POLISH_SEC = 9;
  var DIE_SWAP = [12, 9, 6.5, 4.5];        /* SMED Lv.0~3 금형 교체 초 */
  var SMED_PRICE = [1400000, 3200000, 6500000];
  /* 전력 — 한국전력 산업용(을) 고압A 선택II 겨울철 계시별 단가(원/kWh).
     주간 교대는 최대부하(204.6), 야간 교대는 경부하(123.0)로 정산한다. */
  var POWER_RATE = { day: 204.6, night: 123.0 };
  var POWER_HOURS = 8;            /* 교대 1회 = 8시간 가동으로 환산 */
  var POWER_KW = { ds: 6, press: 18, hem: 7, pweld: 9, pqc: 4, biw_in: 8, jig: 6, spot: 12, sealer: 7, stud: 8, inspect: 4, hang: 5 };
  var POWER_BASE_KW = 10;         /* 조명·환기·유압 유닛 등 상시 부하 */
  var SPC_LIM = 0.30;             /* 판넬 치수 규격 ±0.30mm */
  var SPC_N = 40;
  /* 주간 현장 목표 — Hay Day Farm Pass처럼 매주 초기화되는 누적 목표·보상 트랙 */
  var WEEK_MILE = [30, 70, 120];
  var WEEK_REWARD = [250000, 700000, 1600000];
  var GRADE_MUL = { A: 1, B: 0.9, C: 0.72 };
  var SHIFT_LEN = 150;          /* 교대 1회 = 150초 */
  var REWORK_SEC = 3.4;         /* 재작업 부스 처리 시간 (1건) */
  var REWORK_BACKLOG = 10;      /* 이만큼 쌓이면 품질이 떨어지기 시작 */

  /* ───────────── v3.4 — 수주 보드 · 교대 특성 · 숙련도 · 일일 미션 ───────────── */
  var OFFER_KINDS = {
    std: { name: '표준 납품', tag: '표준', qtyMul: 1.00, payMul: 0.20, fineMul: 0.35, qmin: 0.70, qbonus: 0.10 },
    rush: { name: '긴급 소량', tag: '긴급', qtyMul: 0.55, payMul: 0.44, fineMul: 0.30, qmin: 0.80, qbonus: 0.08 },
    bulk: { name: '대량 납품', tag: '대량', qtyMul: 1.15, payMul: 0.26, fineMul: 0.40, qmin: 0.60, qbonus: 0.14 },
    /* v3.6 — 특급(VIP) 수주: 수량은 적지만 A등급 85% 요건과 파격 보수 */
    vip: { name: '특급 납품', tag: '특급', qtyMul: 0.50, payMul: 0.62, fineMul: 0.50, qmin: 0.85, qbonus: 0.25 }
  };
  var PERKS = [
    { id: 'pay', ico: '💵', name: '단가 우대', desc: '이번 교대 단품 단가 +8%' },
    { id: 'order', ico: '📋', name: '수주 우대', desc: '이번 교대 수주 성공 보수 +25%' },
    { id: 'quality', ico: '🔬', name: '정밀 검사', desc: '이번 교대 A등급 확률 +8%p' },
    { id: 'care', ico: '🧰', name: '예방 정비', desc: '이번 교대 소모품 마모 증가 −40%' },
    { id: 'alarm', ico: '🛠️', name: '신속 대응', desc: '이번 교대 알람 보상 +25%' },
    { id: 'takt', ico: '⚡', name: '택트 최적화', desc: '이번 교대 모든 라인 택트 −6%' },
    { id: 'goal', ico: '🎯', name: '목표 완화', desc: '이번 교대 수주 수량 −10% (보수는 그대로)' },
    { id: 'rework', ico: '♻️', name: '재작업 숙련', desc: '이번 교대 재작업 2배 빠름 · 회수 +50%' },
    { id: 'combo', ico: '🛡️', name: '콤보 보험', desc: '이번 교대 오답 시 콤보가 1만 줄어듭니다' }
  ];
  var PERK_BY_ID = {};
  PERKS.forEach(function (p) { PERK_BY_ID[p.id] = p; });
  var MAS_LV = [8, 20, 40, 70, 110];                /* 공정 숙련도 Lv.1~5 도달 XP */
  var OD_MAX = 100, OD_GAIN = 5.2, OD_COOL = 2.4;   /* 오버드라이브 스트레스 상승/회복 (%/초) */
  var DAILY_DEFS = [
    { kind: 'parts', name: '단품 40EA 납품', target: 40, unit: 'EA', reward: 120000, ico: '📦' },
    { kind: 'alarm', name: '알람 3건 해결', target: 3, unit: '건', reward: 150000, ico: '🛠️' },
    { kind: 'shift', name: '교대 2회 완료', target: 2, unit: '회', reward: 160000, ico: '🕐' },
    { kind: 'rework', name: '재작업 5건 복구', target: 5, unit: '건', reward: 130000, ico: '♻️' },
    { kind: 'body', name: '차체 3대 완성', target: 3, unit: '대', reward: 200000, ico: '🚗' }
  ];
  var CELL_MASTERY_NAME = {
    ds: '블랭크 공급', press: '프레스 성형', hem: '헴밍·조립', pweld: '스폿 용접', pqc: '치수 검사',
    biw_in: '판넬 투입', jig: '지그 안착', spot: '차체 스폿', sealer: '실러 도포', stud: '스터드 용접', inspect: '비전 검사', hang: '행거 이송'
  };
  var P_CELLS = ['ds', 'press', 'hem', 'pweld', 'pqc'];
  var A_CELLS = ['biw_in', 'jig', 'spot', 'sealer', 'stud', 'inspect', 'hang'];

  /* ───────── v3.6 — 작업자 사기 · 공장 조례 · 공장 등급 · 번개 수주 ───────── */
  var MORALE_DRIFT = 0.02;          /* 사기가 50을 향해 초당 회복/하락 */
  var ORDINANCES = [
    { id: 'safety', ico: '🦺', name: '안전 제일 조례', desc: '알람 간격 +10% · 알람 보상 +15%' },
    { id: 'night', ico: '🌙', name: '야간 근무 조례', desc: '야간 단가 +20%(기본 +10%) · 주간 알람 간격 −8%' },
    { id: 'quality', ico: '🔬', name: '품질 우선 조례', desc: 'A등급 확률 +4%p · 소모품 마모 +12%' }
  ];
  var ORD_BY_ID = {};
  ORDINANCES.forEach(function (o) { ORD_BY_ID[o.id] = o; });
  var RANKS = [
    { p: 0, name: '1급 공장 · 신생', ico: '🏭' },
    { p: 50, name: '2급 공장', ico: '🏭', perk: '수주 보수 +3%' },
    { p: 140, name: '3급 공장', ico: '🏭', perk: '재작업 속도 +10%' },
    { p: 300, name: '4급 공장', ico: '🏭', perk: '알람 보상 +5%' },
    { p: 550, name: '5급 공장', ico: '🏭', perk: '금형 연마비 −10%' },
    { p: 950, name: '특급 공장', ico: '🏆', perk: '단가 +3% · A등급 +1%p' }
  ];
  var FLASH_CHANCE = 0.28, FLASH_SEC = 34;

  /* ───────── v3.7 — 계약전력 · Nelson 규칙 · 등급 혜택 · 복지·교육 · 컬렉션 · 스폰서 ───────── */
  var CONTRACT_BASE = 60, CONTRACT_STEP = 20, CONTRACT_MAX = 8, CONTRACT_PRICE = 350000;
  var CONTRACT_EXCESS_PER_KW = 15000;   /* 계약전력 초과 1kW당 교대 정산 초과부가금(게임 규칙) */
  var OVER_TRIP_SEC = 10;                /* 초과 부하 지속 시 차단기 트립까지 */
  var BREAKER_SEC = 8;                   /* 차단기 트립 후 재투입까지 정지 */
  var WELFARE_PRICE = [600000, 1400000, 3200000];
  var REBUY_MIN_POLISH = 2;
  var BUNDLES = [
    { id: 'doorA', ico: '🚪', name: '도어 A등급 바구니', desc: '도어 아우터 A등급 12EA', need: 12, unit: 'EA', reward: 350000 },
    { id: 'variety', ico: '🔀', name: '차종 컬렉션', desc: '후드·펜더·루프 각 6EA', need: 18, unit: 'EA', reward: 700000 },
    { id: 'body', ico: '🚗', name: 'BIW 차체 바구니', desc: '차체 8대 납품', need: 8, unit: '대', reward: 900000 }
  ];
  var SPONSORS = [
    { id: 'quality', ico: '🔬', name: '품질 시상', desc: '이번 교대 A등급 비중 80% 이상', reward: 180000 },
    { id: 'alarm', ico: '🛠️', name: '신속 대응', desc: '알람 2건 이상 해결', reward: 200000 },
    { id: 'clean', ico: '✅', name: '무결점 교대', desc: '알람 오답 0회로 교대 완료', reward: 150000 },
    { id: 'flash', ico: '⚡', name: '번개 납품', desc: '번개 수주 1건 완료', reward: 220000 },
    { id: 'deliver', ico: '📦', name: '완납', desc: '수주 100% 달성', reward: 200000 }
  ];
  var SPONSOR_CHANCE = 0.65;
  /* ───────── v3.8 — 수요 응답(DR) · 심야 자동운전 · 작업조 · ESS · 명예 특허 · 도감 마일스톤 ───────── */
  var DR_REWARD_PER_KW = 1200;     /* 수요 응답(피크 회피) 정산: 계약전력 1kW당 보너스 */
  var DR_PENALTY = 30000;          /* 수요 응답 예약 중 계약전력 초과 시 위약금 */
  var NIGHT_AUTO_RATE_MUL = 0.90;  /* 심야 자동운전: 야간 경부하 단가 −10% */
  var NIGHT_AUTO_OFF_MUL = 0.80;   /* 심야(22~08시) 오프라인 자동 가동 효율 (기본 50% → 80%) */
  var TEAM_LV = [4, 12, 26, 46, 75];   /* 작업조 Lv.1~5 도달 XP */
  var ESS_PRICE = [900000, 2200000];
  var HONOR_PAT_MAX = 10;
  var TOUR_BASE = 180000, TOUR_BRAND = 2, TOUR_STEP = 20000;
  var CODEX_MILES = [
    { n: 6, reward: 150000, brand: 1 },
    { n: 12, reward: 350000, brand: 1.5 },
    { n: 18, reward: 600000, brand: 2 },
    { n: 24, reward: 1000000, brand: 3 },
    { n: 28, reward: 1500000, brand: 3 }
  ];
  var OVERDELIVER_MUL = 0.12, OVERDELIVER_CAP = 0.3;
  /* ───────── v3.9 — 스크랩 싱크 · 현장 반장 · 기술 연구 · 사내보 · 주간 도전 · 홍보 · 대출 ───────── */
  var SINK_PAT_MAX = 5;
  var SINK_SHOP = [
    { id: 'brand', ico: '📣', name: '브랜드 홍보 쿠폰', desc: '브랜드 품질 +2 (브랜드 최대 시 사용 불가)', cost: 1 },
    { id: 'kit', ico: '🧰', name: '정비 키트 쿠폰', desc: '소모품 마모 초기화 (마모 15%부터)', cost: 2 },
    /* v3.10 — 교환소 확장(Satisfactory AWESOME Shop): 연구 포인트 · 번개 연장 · 알람 부스트 */
    { id: 'res', ico: '🔬', name: '연구 포인트 쿠폰', desc: '연구 포인트 +5', cost: 2 },
    { id: 'flash', ico: '⚡', name: '번개 연장 쿠폰', desc: '다음(또는 진행 중) 번개 수주 +' + 12 + '초 · 최대 3회 대기', cost: 2 },
    /* v3.11 — 교환소 정리(Balatro reroll · RCT Touch/Alterna Vvelt Skip Ticket): 특성 리롤 · 번개 즉시 완료 */
    { id: 'reroll', ico: '🎁', name: '특성 리롤 쿠폰', desc: '교대 특성 3택1을 다시 뽑습니다 · 최대 3장 보관 · 교대당 1회', cost: 2 },
    { id: 'flashgo', ico: '🚀', name: '번개 즉시 완료 쿠폰', desc: '다음 번개 수주를 조건 없이 완료하고 보상을 받습니다 · 최대 3개 대기', cost: 4 },
    { id: 'alarm', ico: '🛠️', name: '알람 부스트 쿠폰', desc: '다음 알람 해결 보상 +30% · 최대 3중첩', cost: 3 },
    { id: 'pat', ico: '🏅', name: '싱크 특허 쿠폰', desc: '영구 단가 +1% (최대 5회)', cost: 4 }
  ];
  var REROLL_MAX = 3, FLASHGO_MAX = 3;
  /* ───────── v3.10 — 반장 육성 · 칭호 · 사내보 역풍 · 대출 연체/조기상환 ───────── */
  var MGR_LV = [3, 8, 15, 26];          /* v3.11 — 현장 반장 Lv.1~4 도달 교대 XP (Lv.4 승급 시 교대 특성 연계) */
  var MGR_LV_STEP = 0.25;               /* 레벨당 효과 +25% */
  var MGR_SWAP_COST = 100000;           /* v3.11 — 반장 교체·해임 인수인계 비용 (Two Point Hospital 채용·해고 비용) */
  var TITLES = ['🛡️ 무결점 수호자', '🔬 품질 명장', '🔌 절전 달인', '🔧 금형 명인', '⚡ 번개 손', '📕 도감 마스터'];
  var NEWS_ADJ_WEEK = 2;                /* 주당 보도 조정 한도 — 2회째는 여론 역풍 */
  var NEWS_BACKLASH_BRAND = 2.5, NEWS_BACKLASH_MORALE = 2;
  /* v3.11 — 여론 역풍 누적 '열정 경영' 패널티(Anno 1800 선전 남용) · 호평 기사 다음 교대 버프 */
  var NEWS_PASSION_N = 2, NEWS_PASSION_SHIFTS = 3, NEWS_PASSION_GRADE = 0.01, NEWS_PASSION_ALARM = 0.08;
  var NEWS_BUFF = {
    award: { ico: '🏆', name: '품질상 수상 효과', desc: '다음 교대 A등급 확률 +2%p' },
    invest: { ico: '🏗️', name: '설비 투자 효과', desc: '다음 교대 금형 연마비 −20%' },
    safety: { ico: '🦺', name: '무재해 효과', desc: '다음 교대 알람 간격 +8%' }
  };
  var LOAN_OVERDUE = 30000, LOAN_OVERDUE_MAX = 120000;
  /* v3.11 — 대출 2호(장기) · 신용 등급 (AirlineSim Credit System · ColoTycoon Loans · STONKS-9800 tiers) */
  var LOAN_TYPES = {
    short: { id: 'short', ico: '🏦', name: '단기 대출', amt: 1000000, shifts: 5, per: 220000, prin: 200000 },
    long: { id: 'long', ico: '🏗️', name: '설비 확장 대출', amt: 3000000, shifts: 10, per: 345000, prin: 300000 }
  };
  var CREDIT_INIT = 70, CREDIT_B = 65, CREDIT_A = 85, CREDIT_LOCK = 60;
  var CREDIT_ON_PAY = 3, CREDIT_ON_OVERDUE = -12, CREDIT_ON_DONE = 5, CREDIT_ON_SHIFT = 1, CREDIT_DOWN = 15;
  var CREDIT_A_RATE = 0.9;              /* 신용 A등급 이자 10% 할인 */
  /* v3.11 — SPC 전용 미션 규칙별 난도 보상 배율 · 연속 해결 스트릭(Phaser Combo Multiplier) */
  var SPC_RULE_MUL = { 1: 1.00, 2: 1.05, 3: 1.10, 4: 1.15, 5: 1.20, 6: 1.25, 7: 1.30, 8: 1.35 };
  var SPC_STREAK_MAX = 5, SPC_STREAK_STEP = 0.10;
  /* v3.11 — 명예 기부(프레스티지 재화 소비처, Cookie Clicker · STONKS charity) */
  var HONOR_DON = 15, HONOR_DON_BRAND = 1.5, HONOR_DON_MORALE = 3;
  var FLASH_EXT_SEC = 12, ALARM_BOOST = 0.30, SINK_EXT_MAX = 3, ALARM_BOOST_MAX = 3;
  /* Satisfactory AWESOME Sink 쿠폰 비용 곡선(1~3장 500, 이후 250×(⌈n/3⌉−1)²+1000) */
  function sinkCost(n) {
    var k = (n || 0) + 1;
    if (k <= 3) return 500;
    return 250 * Math.pow(Math.ceil(k / 3) - 1, 2) + 1000;
  }
  var MGRS = [
    { id: 'maint', ico: '🧰', name: '정비반장', desc: '소모품 마모 −15%', rank: 1 },
    { id: 'quality', ico: '🔬', name: '품질반장', desc: '단품 A등급 확률 +2%p', rank: 2 },
    { id: 'speed', ico: '⚡', name: '생산반장', desc: '모든 라인 택트 −3%', rank: 3 },
    { id: 'safety', ico: '🦺', name: '안전반장', desc: '알람 보상 +12% · 알람 간격 +6%', rank: 4 }
  ];
  var MG_BY_ID = {};
  MGRS.forEach(function (m) { MG_BY_ID[m.id] = m; });
  var RESEARCH = [
    { id: 'r_market', ico: '📈', name: '시장 예측', desc: '다음 교대 시장 시황을 미리 보여줍니다', cost: 4 },
    { id: 'r_vision', ico: '🔎', name: '비전 검사 AI', desc: '단품 A등급 확률 +2%p', cost: 6 },
    { id: 'r_sales', ico: '📋', name: '직접 영업', desc: '다음 교대부터 수주 보드에 1건 더 발행됩니다 (3 → 4건)', cost: 6 },
    { id: 'r_maint', ico: '🛠️', name: '예방정비 프로토콜', desc: '소모품 마모 −10%', cost: 6 },
    { id: 'r_logi', ico: '⏱', name: '물류 최적화', desc: '금형 교체·연마 시간 −12%', cost: 8 },
    { id: 'r_power', ico: '🔌', name: '전력 관리', desc: '전력 사용량 −5%', cost: 8 },
    { id: 'r_spc', ico: '📐', name: 'SPC 자동 분석', desc: '치수 산포(σ) −8%', cost: 8 }
  ];
  var RES_BY_ID = {};
  RESEARCH.forEach(function (r) { RES_BY_ID[r.id] = r; });
  var NEWS = [
    { id: 'award', ico: '🏆', tone: 'good', head: '우리 공장, 협력사 품질상 수상', desc: '사기 +5 · 다음 교대 A등급 +2%p', eff: { morale: 5 }, buff: 'award' },
    { id: 'invest', ico: '🏗️', tone: 'good', head: '신규 설비 투자 성공 · 생산 기반 확대', desc: '브랜드 +1.5 · 다음 교대 금형 연마비 −20%', eff: { brand: 1.5 }, buff: 'invest' },
    /* v3.10 — 기사 풀 확장(Game Dev Tycoon Random Events처럼 공장 상태 조건·가중치로 고른다) */
    { id: 'safety', ico: '🦺', tone: 'good', head: '무재해 100일 달성 · 안전 관리 모범', desc: '사기 +3 · 브랜드 +1 · 다음 교대 알람 간격 +8%', eff: { morale: 3, brand: 1 }, buff: 'safety' },
    { id: 'tech', ico: '🔬', tone: 'good', head: '스마트 팩토리 기술 도입 성공', desc: '브랜드 +2 · 연구 포인트 +3', eff: { brand: 2, res: 3 } },
    { id: 'delay', ico: '⏰', tone: 'bad', head: '납기 지연 논란 · 현장 관리 허점 지적', desc: '사기 −5', eff: { morale: -5 } },
    { id: 'claim', ico: '📨', tone: 'bad', head: '고객 클레임 보도 · 출하 품질 도마 위', desc: '브랜드 −1.5 · 사기 −2', eff: { brand: -1.5, morale: -2 } },
    { id: 'fine', ico: '📋', tone: 'bad', head: '안전 수칙 미준수 적발 · 행정 지적', desc: '사기 −3 · 브랜드 −1', eff: { morale: -3, brand: -1 } },
    { id: 'waste', ico: '♻️', tone: 'bad', head: '잉여 판넬 폐기 논란 · 환경 단체 성명', desc: '브랜드 −1 · 사기 −2', eff: { brand: -1, morale: -2 } }
  ];
  var NEWS_BY_ID = {};
  NEWS.forEach(function (n) { NEWS_BY_ID[n.id] = n; });
  var CHALLENGES = [
    { id: 'perfect', ico: '🛡️', name: '무결점 주간', desc: '알람 오답 0회로 교대 3회 완료', target: 3, reward: 500000, title: TITLES[0] },
    { id: 'quality', ico: '🔬', name: '품질 집중 주간', desc: 'A등급 85% 이상 납품 교대 2회 완료', target: 2, reward: 500000, title: TITLES[1] },
    { id: 'power', ico: '🔌', name: '절전 주간', desc: '계약전력 초과 없이 교대 3회 완료', target: 3, reward: 500000, title: TITLES[2] },
    /* v3.10 — 주간 도전 변형 2종 추가 + 도전별 칭호 */
    { id: 'nodie', ico: '🔧', name: '무교체 주간', desc: '금형 교체 없이 교대 3회 납품', target: 3, reward: 500000, title: TITLES[3] },
    { id: 'flash2', ico: '⚡', name: '번개 수집 주간', desc: '번개 수주를 완료한 교대 2회', target: 2, reward: 500000, title: TITLES[4] }
  ];
  var CH_BY_ID = {};
  CHALLENGES.forEach(function (c) { CH_BY_ID[c.id] = c; });
  var CAMP_PRICE = 300000, CAMP_MUL = 0.10, CAMP_MAX = 3;
  var NELSON = {
    1: '1점이 3σ 밖', 2: '9점 연속 같은 편', 3: '6점 연속 상승·하락', 4: '14점 번갈아',
    5: '3점 중 2점 2σ 밖', 6: '5점 중 4점 1σ 밖', 7: '15점 1σ 안', 8: '8점 1σ 밖 양쪽'
  };

  /* ───────────────────────────── 상태 ───────────────────────────── */
  var SAVE_KEY = 'kroong.smartfactory.v2';
  var OLD_KEY = 'kroong.smartfactory.v1';
  var MAX_MONEY = 9e11;

  function freshState() {
    return {
      money: 500000, parts: 0, bodies: 0, combo: 1, bestCombo: 1,
      lines: {
        hem: false, pweld: false, pqc: false, rework: false,
        biw: false, spot: false, sealer: false, stud: false, inspect: false, hang: false,
        lineB: false
      },
      spd: 0, maint: 0, tune: 0,
      sound: true, seen: false, claimed: [], lastTs: 0, rate: 0,
      /* v2.2 */
      die: 'door', dies: { door: true, hood: false, fender: false, roof: false }, dieT: 0,
      wear: { press: 0, hem: 0, pweld: 0, sealer: 0 },
      qa: { A: 0, B: 0, C: 0 },
      shift: { n: 1, night: false, left: SHIFT_LEN, goal: 18, prod: 0, match: 0, dr: false, nightAuto: false, tour: false, swaps: 0, mgrSwaps: 0, newsBuff: null },
      shifts: 0, shiftBest: 0, honor: 0, cert: 0,
      alarmSolved: 0, alarmFailed: 0, stoppedSec: 0,
      vol: { sfx: 0.85, amb: 0.55 }, haptic: true, autozoom: true,
      /* v3.3 — 수주(납품 계약) · 재작업 큐 · 업적 · 그래픽 품질 */
      order: null, rework: { q: 0, fixed: 0, lost: 0 }, ach: [], sGrades: 0,
      diff: 0, gfx: 'high', paused: false,
      /* v3.4 — 수주 보드 · 교대 특성 · 시황 · 숙련도 · 오버드라이브 · OEE · 일일 미션 */
      offers: null, perk: null, rep: 0, market: null, mastery: {},
      od: { stress: 0, on: false }, runSec: 0, prodHist: [], robotHist: null,
      /* v3.5 — 금형 타발 수명 · 전력 · SMED · SPC · 수주 품질 · 주간 목표 */
      dieLife: { door: 0, hood: 0, fender: 0, roof: 0 },
      dieHits: { door: 0, hood: 0, fender: 0, roof: 0 },
      polish: { door: 0, hood: 0, fender: 0, roof: 0 },
      dieTask: '', smed: 0, powerKwh: 0, odSec: 0, spc: [],
      shiftQa: { A: 0, B: 0, C: 0 }, week: null, claims: 0, qaFails: 0, lastPower: null,
      /* v3.6 — 사기·초물검사·자동연마·조례·5S 감사·도감·등급·번개수주 */
      morale: 55, moodlets: [], spcDie: 'door', firstOff: 0, autoPolish: false,
      ordinance: null, lastAudit: null, codex: [], flash: null, shiftAlarmSolved: 0,
      daily: null, streak: 0, lastDaily: '',
      /* v3.7 — 계약전력·차단기·Nelson·재구매·번개 콤보·등급 혜택·복지·피버·브랜드·컬렉션·스폰서 */
      contractLv: 0, peakKw: 0, overT: 0, breaker: 0, overWarned: false,
      flashStreak: 0, welfare: 0, brand: 60, reworkData: 0, spcAlert: '',
      bundle: { doorA: 0, hood: 0, fender: 0, roof: 0, bodies: 0, claimed: [] },
      sponsor: null, shiftFlashDone: 0, shiftAlarmFail: 0,
      /* v3.8 — 수요응답·심야 자동운전·작업조·공장 견학·ESS·명예 특허·도감 마일스톤·자동 수주 */
      dr: false, nightAuto: false, teams: { day: 0, night: 0 }, tour: false, tourN: 0,
      essLv: 0, essUse: 0, honorPat: 0, codexMile: [], autoOrder: false,
      /* v3.9 — 스크랩 싱크·쿠폰 · 현장 반장 · 기술 연구 · 공장 방송 · 사내보 · 시장 예측 · 홍보 · 대출 */
      sink: { pts: 0, coupons: 0, pat: 0 }, mgr: null, research: { pts: 0, done: [] },
      feed: [], news: null, nextMarket: null, camp: 0, loan: null,
      /* v3.10 — 반장 육성·칭호·사내보 조정 횟수·번개 연장·알람 부스트·재점검 잠금 */
      mgrXp: {}, titles: [], newsAdj: null, flashExt: 0, alarmBoost: 0, retryLeft: 0,
      /* v3.11 — 신용 등급·대출 선상환·사내보 버프/열정 경영·대표 칭호·리롤/즉시완료 쿠폰·SPC 스트릭·명예 기부·재롤 여부 */
      credit: CREDIT_INIT, overdueN: 0, newsBuff: null, newsBackN: 0, passion: 0, heroTitle: null,
      rerollCoupons: 0, flashAuto: 0, perkRerolled: false, spcStreak: 0, honorDon: 0
    };
  }
  var S = freshState();

  /* ───────────────────────────── 밸런스 ───────────────────────────── */
  var PRICE = {
    hem: 700000, pweld: 650000, pqc: 900000, rework: 1200000,
    biw: 1800000, spot: 1400000,
    sealer: 3200000, stud: 2600000, inspect: 2200000, hang: 3600000,
    lineB: 14000000
  };
  var SPD_PRICE = [450000, 1100000, 2600000];
  var MAINT_PRICE = [400000, 900000, 2000000];
  var TUNE_BASE = 800000;

  function tuneCost() { return Math.round(TUNE_BASE * Math.pow(1.55, S.tune)); }
  function taktMul() { return Math.pow(0.9, S.spd); }
  function honorMul() { return 1 + 0.08 * S.cert; }
  function dieDef() { return DIES[S.die] || DIES.door; }
  function dieMul() { return dieDef().mul; }
  function isDoorDie() { return S.die === 'door'; }
  function wearMax() { return Math.max(S.wear.press || 0, S.wear.hem, S.wear.pweld, S.wear.sealer); }

  /* ───────────── v3.5 도우미: 금형 수명 · SMED · 전력 · SPC ───────────── */
  function dieSwapSec() { var b0 = DIE_SWAP[Math.max(0, Math.min(3, S.smed || 0))]; return hasRes('r_logi') ? Math.round(b0 * 0.88 * 10) / 10 : b0; }
  function dieLifeMax(d) { return DIE_LIFE[d] || DIE_LIFE.door; }
  function dieLifeStrokes(d) { return Math.min(dieLifeMax(d), Math.max(0, (S.dieLife && S.dieLife[d]) || 0)); }
  function dieLifePct(d) { return dieLifeStrokes(d) / dieLifeMax(d); }
  function lifeOfCurrent() { return dieLifePct(S.die); }
  function isDieWorn() { return lifeOfCurrent() >= 1; }
  /* v3.7 — 공장 등급 인덱스 · 등급별 영구 혜택 */
  function rankIdx() {
    var pts = rankPts(), idx = 0;
    for (var i = 0; i < RANKS.length; i++) if (pts >= RANKS[i].p) idx = i;
    return idx;
  }
  /* v3.7 — 계약전력·최대수요·초과부가금 (Satisfactory 파워 트립 · 한전 최대수요 계량) */
  function contractKw() { return CONTRACT_BASE + CONTRACT_STEP * Math.max(0, Math.min(CONTRACT_MAX, S.contractLv || 0)); }
  function contractCost() { return Math.round(CONTRACT_PRICE * Math.pow(1.55, Math.max(0, Math.min(CONTRACT_MAX, S.contractLv || 0)))); }
  function powerOverKw() { return Math.max(0, powerKw() - contractKw()); }
  /* v3.7 — 새 금형 구매(폐기) 비용 · 연마 이력 초기화 */
  function rebuyCost(id) {
    var base = (POLISH_BASE[id] || POLISH_BASE.door) * 3;
    var price = ((DIES[id] || {}).price || 0) * 0.6;
    return Math.round(Math.max(base, price));
  }
  /* v3.7 — 콤보 피버(×5 이상) · 브랜드 품질(체감 품질) · 작업자 복지 기준선 */
  function feverMul() {
    var c = S.combo || 1;
    return c >= 5 ? 1 + 0.03 * Math.min(5, c - 4) : 1;
  }
  function brandMul() {
    var b = Math.max(0, Math.min(100, S.brand == null ? 60 : S.brand));
    return 0.97 + 0.06 * (b / 100);
  }
  function moraleBase() { return 50 + 4 * (S.welfare || 0); }
  function reworkBonus() { return Math.min(0.03, Math.floor((S.reworkData || 0) / 10) * 0.005); }
  function polishCost(d) {
    var n = (S.polish && S.polish[d]) || 0;
    var c = Math.round((POLISH_BASE[d] || POLISH_BASE.door) * (1 + 0.35 * n));
    if (rankIdx() >= 4) c = Math.round(c * 0.9);
    if (hasNewsBuff('invest')) c = Math.round(c * 0.8);   /* v3.11 — 사내보 설비 투자 호평: 다음 교대 연마비 −20% */
    return c;
  }
  function powerKw() {
    var kw = POWER_BASE_KW;
    activePCells().forEach(function (id) { kw += POWER_KW[id] || 0; });
    activeACells().forEach(function (id) { kw += POWER_KW[id] || 0; });
    if (S.lines.lineB) activeACells().forEach(function (id) { kw += POWER_KW[id] || 0; });
    if (S.od && S.od.on) kw *= 1.25;
    if (hasRes('r_power')) kw *= 0.95;   /* v3.9 — 기술 연구: 전력 관리 −5% */
    return Math.round(kw);
  }
  function powerRate() {
    var r = (S.shift && S.shift.night) ? POWER_RATE.night : POWER_RATE.day;
    /* v3.8 — 심야 자동운전 예약: 야간 경부하 단가 −10% (v3.9 — 교대 시작 시점 예약값 S.shift.nightAuto 기준) */
    if (S.shift && S.shift.night && S.shift.nightAuto) r *= NIGHT_AUTO_RATE_MUL;
    return r;
  }
  function shiftPowerKwh() { return Math.round(powerKw() * POWER_HOURS * 10) / 10; }
  /* ───────── v3.8 도우미: 수요응답 · 작업조 · 시너지 · ESS · 명예 특허 · 심야 겹침 ───────── */
  function drReward() { return Math.round(contractKw() * DR_REWARD_PER_KW); }
  function teamKey() { return (S.shift && S.shift.night) ? 'night' : 'day'; }
  function teamXp(k) { return (S.teams && S.teams[k]) || 0; }
  function teamLvOf(k) {
    var xp = teamXp(k), lv = 0;
    for (var i = 0; i < TEAM_LV.length; i++) if (xp >= TEAM_LV[i]) lv = i + 1;
    return lv;
  }
  function teamLv() { return teamLvOf(teamKey()); }
  function teamMul() { return 1 + 0.008 * teamLv(); }           /* 작업조 Lv당 단가 +0.8% */
  function teamGradeBonus() { return 0.003 * teamLv(); }        /* 작업조 Lv당 A등급 +0.3%p */
  function teamAlarmMul() { return 1 + 0.03 * teamLv(); }       /* 작업조 Lv당 알람 보상 +3% */
  function addTeamXp(xp) {
    if (!S.teams) S.teams = { day: 0, night: 0 };
    var k = teamKey(), before = teamLvOf(k);
    S.teams[k] = Math.min(999, (S.teams[k] || 0) + (xp || 0));
    var after = teamLvOf(k);
    if (after > before) {
      toast('👷 ' + (k === 'night' ? '야간조' : '주간조') + ' Lv.' + after + ' · 단가 +' + (0.8 * after).toFixed(1) + '% · A등급 +' + (0.3 * after).toFixed(1) + '%p · 알람 보상 +' + (3 * after) + '%', 'good', 3200);
      sfx('ok');
    }
  }
  function synergyList() {
    var out = [];
    if (S.ordinance === 'quality' && hasPerk('quality')) out.push({ id: 'qual', name: '품질 시너지', desc: 'A등급 +2%p' });
    if (S.ordinance === 'safety' && hasPerk('alarm')) out.push({ id: 'safety', name: '안전 시너지', desc: '알람 보상 +10%' });
    if (S.ordinance === 'night' && hasPerk('takt')) out.push({ id: 'night', name: '야간 시너지', desc: '택트 −3%' });
    if (rankIdx() >= 2 && hasPerk('care')) out.push({ id: 'care', name: '정비 시너지', desc: '마모 −10%' });
    /* v3.10 — 현장 반장 × 공장 조례 시너지 4종 */
    if (S.ordinance === 'quality' && hasMgr('quality')) out.push({ id: 'mgrq', name: '반장 품질 시너지', desc: 'A등급 +1.5%p' });
    if (S.ordinance === 'night' && hasMgr('speed')) out.push({ id: 'mgrs', name: '반장 야간 시너지', desc: '택트 −2%' });
    if (S.ordinance === 'safety' && hasMgr('maint')) out.push({ id: 'mgrm', name: '반장 정비 시너지', desc: '마모 −5%' });
    if (S.ordinance === 'safety' && hasMgr('safety')) out.push({ id: 'mgra', name: '반장 안전 시너지', desc: '알람 보상 +8%' });
    /* v3.11 — 반장 Lv.4 승급 × 교대 특성 시너지 4종 (Idle Miner Tycoon 승급 패시브 해금) */
    if (hasMgr('maint') && mgrLv('maint') >= 4 && hasPerk('care')) out.push({ id: 'lv4m', name: '반장 승급 시너지', desc: '마모 −10%' });
    if (hasMgr('quality') && mgrLv('quality') >= 4 && hasPerk('quality')) out.push({ id: 'lv4q', name: '반장 승급 시너지', desc: 'A등급 +3%p' });
    if (hasMgr('speed') && mgrLv('speed') >= 4 && hasPerk('takt')) out.push({ id: 'lv4s', name: '반장 승급 시너지', desc: '택트 −3%' });
    if (hasMgr('safety') && mgrLv('safety') >= 4 && hasPerk('alarm')) out.push({ id: 'lv4a', name: '반장 승급 시너지', desc: '알람 보상 +15%' });
    return out;
  }
  function hasSynergy(id) {
    var l = synergyList();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return true;
    return false;
  }
  function honorCost() { return 10 + 2 * (S.honorPat || 0); }
  function honorPatMul() { return 1 + 0.01 * (S.honorPat || 0); }
  function tourReward() { return TOUR_BASE + TOUR_STEP * rankIdx(); }
  /* 실제 시각 22:00~08:00 구간과 겹치는 초 — 심야 자동운전 복귀 보상 계산 */
  function nightOverlapSec(fromMs, toMs) {
    if (!(toMs > fromMs)) return 0;
    var total = 0, cur = fromMs, guard = 0;
    while (cur < toMs && guard++ < 400) {
      var d = new Date(cur);
      var h = d.getHours();
      var hourEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h + 1, 0, 0, 0).getTime();
      var seg = Math.min(toMs, hourEnd) - cur;
      if (seg <= 0) seg = Math.min(toMs - cur, 1000);
      if (h >= 22 || h < 8) total += seg / 1000;
      cur += seg;
    }
    return total;
  }

  /* ───────── v3.9 도우미: 싱크·반장·연구·방송·유지보수율·사내보·주간 도전·홍보·대출 ───────── */
  function sinkNextCost() { return sinkCost((S.sink && S.sink.coupons) || 0); }
  function sinkPatMul() { return 1 + 0.01 * ((S.sink && S.sink.pat) || 0); }
  function sinkAdd(pts) {
    if (!S.sink) S.sink = { pts: 0, coupons: 0, pat: 0 };
    S.sink.pts = Math.min(9999999, (S.sink.pts || 0) + Math.max(0, Math.round(pts)));
  }
  /* v3.10 — 공장 상태 가중치로 사내보 기사 선택(브랜드 높으면 호평, 마모·클레임·사기 낮음이면 악재) */
  function pickNews() {
    var b = (S.brand == null ? 60 : S.brand);
    var w = NEWS.map(function (n) {
      var x = 1;
      if (n.tone === 'good') { x += Math.max(0, (b - 55) / 30); if ((S.shifts || 0) >= 5) x += 0.3; }
      else { x += Math.max(0, (60 - maintPct()) / 30); x += (S.claims || 0) * 0.05; x += Math.max(0, ((S.morale == null ? 55 : S.morale) - 45) < 0 ? 0.6 : 0); }
      return x;
    });
    var sum = 0, i;
    for (i = 0; i < w.length; i++) sum += w[i];
    var r = Math.random() * sum;
    for (i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return NEWS[i]; }
    return NEWS[NEWS.length - 1];
  }
  function newsAdjUsed() {
    var k = weekKey();
    if (!S.newsAdj || S.newsAdj.key !== k) return 0;
    return Math.max(0, Math.min(NEWS_ADJ_WEEK, S.newsAdj.n || 0));
  }
  function hasMgr(id) { return S.mgr === id && mgrUnlocked(id); }   /* v3.10 — 등급이 내려가 잠긴 반장은 효과 정지 */
  function mgrUnlocked(id) { var d = MG_BY_ID[id]; return !!d && rankIdx() >= d.rank; }
  /* v3.10 — 현장 반장 육성 Lv.1~3(Idle Miner Tycoon·Idle Frontier): 임명된 채 교대를 마치면 XP가 쌓인다 */
  function mgrXp(id) { return (S.mgrXp && S.mgrXp[id]) || 0; }
  function mgrLv(id) { var xp = mgrXp(id), lv = 0; for (var i = 0; i < MGR_LV.length; i++) if (xp >= MGR_LV[i]) lv = i + 1; return lv; }
  function mgrPow(id) { return 1 + MGR_LV_STEP * mgrLv(id); }
  /* v3.10 — 칭호(Two Point Hospital Awards): 주간 도전 달성·도감 완성으로 획득 */
  function grantTitle(t, silent) {
    if (!Array.isArray(S.titles)) S.titles = [];
    if (S.titles.indexOf(t) >= 0) return false;
    S.titles.push(t);
    if (!silent) { toast('🏷 칭호 획득 · ' + t, 'good', 3200); feedAdd('🏷', '칭호 획득 · ' + t, 6); }
    return true;
  }
  /* v3.10 — 싱크 교환소 아이템 사용 가능 여부(브랜드 최대·마모 부족·최대 중첩·한도) */
  function sinkItemState(it) {
    var sk = S.sink || { pts: 0, coupons: 0, pat: 0 };
    if ((sk.coupons || 0) < it.cost) return { ok: false, why: '쿠폰 ' + it.cost + '장' };
    if (it.id === 'pat' && (sk.pat || 0) >= SINK_PAT_MAX) return { ok: false, why: '최대' };
    if (it.id === 'brand' && (S.brand == null ? 60 : S.brand) >= 99.5) return { ok: false, why: '브랜드 최대' };
    if (it.id === 'kit' && wearMax() < 15) return { ok: false, why: '마모 15% 미만' };
    if (it.id === 'flash' && (S.flashExt || 0) >= SINK_EXT_MAX && !(S.flash && S.flash.left > 0)) return { ok: false, why: '연장 대기 최대' };
    if (it.id === 'alarm' && (S.alarmBoost || 0) >= ALARM_BOOST_MAX) return { ok: false, why: '최대 중첩' };
    if (it.id === 'reroll' && (S.rerollCoupons || 0) >= REROLL_MAX) return { ok: false, why: '최대 3장 보관' };
    if (it.id === 'flashgo' && (S.flashAuto || 0) >= FLASHGO_MAX) return { ok: false, why: '최대 3개 대기' };
    return { ok: true, why: '쿠폰 ' + it.cost + '장' };
  }
  /* v3.10 — 쿠폰 일괄 인쇄 계획(최대 maxN장 · 포인트 합산) */
  function sinkBulkPlan(maxN) {
    if (!S.sink) S.sink = { pts: 0, coupons: 0, pat: 0 };
    var pts = S.sink.pts || 0, coupons = S.sink.coupons || 0, n = 0, cost = 0, lim = maxN || 5;
    while (n < lim) {
      var c = sinkCost(coupons + n);
      if (pts < cost + c) break;
      cost += c; n++;
    }
    return { n: n, cost: cost };
  }
  /* v3.10 — 대출 조기 상환(Cities Skylines Pay Now)
     v3.11 — 대출 2종(단기·설비 확장)·선상환 크레딧(prepaid)·신용 등급 */
  function loanDef(kind) { return LOAN_TYPES[kind] || LOAN_TYPES.short; }
  function creditGrade() {
    var c = S.credit == null ? CREDIT_INIT : S.credit;
    if (c >= CREDIT_A) return { key: 'A', name: 'A · 우량', color: '#8ff0b6' };
    if (c >= CREDIT_B) return { key: 'B', name: 'B · 양호', color: '#bcd2ff' };
    if (c >= 40) return { key: 'C', name: 'C · 주의', color: '#ffd166' };
    return { key: 'D', name: 'D · 위험', color: '#ff8f8f' };
  }
  function loanLocked() { return (S.overdueN || 0) >= 2 && (S.credit == null ? CREDIT_INIT : S.credit) < CREDIT_LOCK; }
  function loanPerFor(kind) {
    var lt = loanDef(kind);
    var interest = lt.per - lt.prin;
    if (creditGrade().key === 'A') interest = Math.round(interest * CREDIT_A_RATE);
    return lt.prin + interest;
  }
  function loanEligible(kind) {
    var lt = LOAN_TYPES[kind];
    if (!lt) return { ok: false, why: '알 수 없는 상품' };
    if (S.loan && S.loan.left > 0) return { ok: false, why: '상환 중인 대출 있음' };
    if (loanLocked()) return { ok: false, why: '신용 잠김 · ' + (S.overdueN || 0) + '회 연체' };
    if (kind === 'long' && (S.credit == null ? CREDIT_INIT : S.credit) < CREDIT_B) return { ok: false, why: '신용 B(65점) 이상 필요' };
    return { ok: true, why: '' };
  }
  function loanPayoff() {
    if (!S.loan || S.loan.left <= 0) return 0;
    var ln = S.loan, lt = loanDef(ln.kind);
    var prin = ln.prin || lt.prin;
    return Math.max(0, Math.round(ln.left * prin) + (ln.extra || 0) - (ln.prepaid || 0));
  }
  function loanSaved() {
    if (!S.loan || S.loan.left <= 0) return 0;
    var ln = S.loan, lt = loanDef(ln.kind);
    var intPer = Math.max(0, (ln.per || lt.per) - (ln.prin || lt.prin));
    return ln.left * intPer;
  }
  /* v3.11 — 사내보 호평 버프·열정 경영·대표 칭호·SPC 규칙 배율 */
  function hasNewsBuff(id) { return !!(S.shift && S.shift.newsBuff === id); }
  function hasPassion() { return (S.passion || 0) > 0; }
  function heroTitleNow() {
    if (Array.isArray(S.titles) && S.titles.length) {
      if (S.heroTitle && S.titles.indexOf(S.heroTitle) >= 0) return S.heroTitle;
      return S.titles[S.titles.length - 1];
    }
    return null;
  }
  function spcRuleMul(id) {
    var r = parseInt(String(id || '').replace('spcn', ''), 10);
    return SPC_RULE_MUL[r] || 1;
  }
  function spcStreakMul() { return 1 + SPC_STREAK_STEP * Math.min(SPC_STREAK_MAX, S.spcStreak || 0); }
  function hasRes(id) { return !!(S.research && Array.isArray(S.research.done) && S.research.done.indexOf(id) >= 0); }
  function resAdd(n) {
    if (!S.research) S.research = { pts: 0, done: [] };
    if (!Array.isArray(S.research.done)) S.research.done = [];
    S.research.pts = Math.min(999999, (S.research.pts || 0) + (n || 1));
  }
  /* Captain of Industry — 정비 상태(유지보수율) 75% 미만이면 고장 위험으로 알람이 잦아진다 */
  function maintPct() { return Math.max(0, 100 - wearMax()); }
  function maintGapMul() {
    var mp = maintPct();
    if (mp >= 75) return 1;
    return 1 - Math.min(0.18, (75 - mp) * 0.004);
  }
  function feedAdd(ico, msg, likes) {
    if (!Array.isArray(S.feed)) S.feed = [];
    S.feed.push({ ico: ico || '📣', msg: String(msg == null ? '' : msg).slice(0, 90), likes: Math.max(0, Math.min(999, Math.round(likes == null ? 3 : likes))), t: Math.round(S.runSec || 0) });
    if (S.feed.length > 12) S.feed.shift();
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function challengeFor(key) {
    var seed = 0, k = String(key || '');
    for (var i = 0; i < k.length; i++) seed = (seed * 31 + k.charCodeAt(i)) >>> 0;
    return CHALLENGES[seed % CHALLENGES.length].id;
  }
  function polishSec() { return hasRes('r_logi') ? Math.round(POLISH_SEC * 0.88 * 10) / 10 : POLISH_SEC; }

  function addDieStroke() {
    if (!S.dieLife) S.dieLife = {};
    if (!S.dieHits) S.dieHits = {};
    var d = S.die;
    var max = dieLifeMax(d);
    var n = Math.round(((S.dieLife[d] || 0) + 1) * 1000) / 1000;
    S.dieLife[d] = Math.min(max, n);
    S.dieHits[d] = (S.dieHits[d] || 0) + 1;
    var pct = S.dieLife[d] / max;
    if (pct >= 1) {
      if (sf && sf.setConfig) sf.setConfig({ pressStop: true });
      toast('⚠ ' + dieDef().name + ' 타발 수명 한계 · 프레스 정지 · 상점 4번에서 연마하세요', 'bad', 4200);
      sfx('fail'); vibrate(60);
      syncHud(); save();
    } else if (pct >= 0.8 && S.dieLife[d] === Math.ceil(max * 0.8)) {
      toast('🛠 금형 수명 ' + Math.round(pct * 100) + '% · ' + Math.ceil(max - S.dieLife[d]) + '타 남음 · 연마 준비', 'warn', 3200);
    }
  }
  function spcAdd(grade) {
    if (!Array.isArray(S.spc)) S.spc = [];
    /* 치수 편차 — 공구 마모가 평균을 밀어내고(드리프트), 속도·마모가 산포를 키운다. */
    var drift = lifeOfCurrent() * 0.22 + (S.wear.press || 0) * 0.0012;
    var sigma = 0.032 + (S.wear.press || 0) * 0.0008 + (S.spd || 0) * 0.006;
    if (hasRes('r_spc')) sigma *= 0.92;   /* v3.9 — SPC 자동 분석: 산포 −8% */
    var z = (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 0.9;
    var v = drift + z * sigma + (grade === 'C' ? 0.16 : grade === 'B' ? 0.07 : 0);
    S.spc.push(Math.round(v * 1000) / 1000);
    while (S.spc.length > SPC_N) S.spc.shift();
  }
  /* v3.7 — SPC Nelson 8규칙 (1984, Nelson) — X-bar/I 관리도용 이상 패턴 감지.
     규칙 1: 1점이 3σ 밖 · 2: 9점 연속 같은 편 · 3: 6점 연속 상승/하락 · 4: 14점 번갈아
     규칙 5: 3점 중 2점 2σ 밖 · 6: 5점 중 4점 1σ 밖 · 7: 15점 1σ 안 · 8: 8점 1σ 밖 양쪽 */
  function spcRules(a, mean, s) {
    var out = [], n = a.length, i, k;
    if (n < 4) return out;
    function zz(v) { return (v - mean) / s; }
    /* 1 — 3σ 밖 */
    for (i = 0; i < n; i++) if (Math.abs(zz(a[i])) > 3) { out.push({ r: 1, label: NELSON[1] }); break; }
    /* 2 — 9점 연속 같은 편 */
    var run = 1, side = a[0] > mean ? 1 : (a[0] < mean ? -1 : 0);
    for (i = 1; i < n; i++) {
      var sg = a[i] > mean ? 1 : (a[i] < mean ? -1 : 0);
      if (sg !== 0 && sg === side) run++; else { side = sg; run = sg === 0 ? 0 : 1; }
      if (run >= 9) { out.push({ r: 2, label: NELSON[2] }); break; }
    }
    /* 3 — 6점 연속 상승/하락 */
    if (n >= 6) {
      for (i = 5; i < n; i++) {
        var up = true, dn = true;
        for (k = i - 5; k < i; k++) { if (!(a[k + 1] > a[k])) up = false; if (!(a[k + 1] < a[k])) dn = false; }
        if (up || dn) { out.push({ r: 3, label: NELSON[3] }); break; }
      }
    }
    /* 4 — 14점 번갈아 */
    if (n >= 14) {
      for (i = 13; i < n; i++) {
        var alt = true;
        for (k = i - 13; k < i - 1; k++) {
          var d1 = a[k + 1] - a[k], d2 = a[k + 2] - a[k + 1];
          if (!(d1 * d2 < 0)) { alt = false; break; }
        }
        if (alt) { out.push({ r: 4, label: NELSON[4] }); break; }
      }
    }
    /* 5 — 3점 중 2점 2σ 밖 같은 편 */
    for (i = 2; i < n; i++) {
      var hi5 = 0, lo5 = 0;
      for (k = i - 2; k <= i; k++) { if (zz(a[k]) > 2) hi5++; if (zz(a[k]) < -2) lo5++; }
      if (hi5 >= 2 || lo5 >= 2) { out.push({ r: 5, label: NELSON[5] }); break; }
    }
    /* 6 — 5점 중 4점 1σ 밖 같은 편 */
    for (i = 4; i < n; i++) {
      var hi6 = 0, lo6 = 0;
      for (k = i - 4; k <= i; k++) { if (zz(a[k]) > 1) hi6++; if (zz(a[k]) < -1) lo6++; }
      if (hi6 >= 4 || lo6 >= 4) { out.push({ r: 6, label: NELSON[6] }); break; }
    }
    /* 7 — 15점 1σ 안 */
    if (n >= 15) {
      for (i = 14; i < n; i++) {
        var inn = true;
        for (k = i - 14; k <= i; k++) if (Math.abs(zz(a[k])) >= 1) { inn = false; break; }
        if (inn) { out.push({ r: 7, label: NELSON[7] }); break; }
      }
    }
    /* 8 — 8점 양쪽 1σ 밖 (1σ 안 없음) */
    if (n >= 8) {
      for (i = 7; i < n; i++) {
        var outS = true, hasHi = false, hasLo = false;
        for (k = i - 7; k <= i; k++) { var zk = zz(a[k]); if (Math.abs(zk) < 1) { outS = false; break; } if (zk > 0) hasHi = true; else hasLo = true; }
        if (outS && hasHi && hasLo) { out.push({ r: 8, label: NELSON[8] }); break; }
      }
    }
    return out;
  }
  function spcStats() {
    var a = Array.isArray(S.spc) ? S.spc : [];
    if (a.length < 4) return null;
    var n = a.length, sum = 0, i;
    for (i = 0; i < n; i++) sum += a[i];
    var mean = sum / n, ss = 0;
    for (i = 0; i < n; i++) ss += (a[i] - mean) * (a[i] - mean);
    var sd = Math.sqrt(ss / Math.max(1, n - 1));
    var s = Math.max(0.004, sd);
    var cp = (2 * SPC_LIM) / (6 * s);
    var cpk = Math.min(SPC_LIM - mean, SPC_LIM + mean) / (3 * s);
    var rules = spcRules(a, mean, s);
    var rise = rules.some(function (r) { return r.r === 3; });
    return { n: n, mean: mean, sd: sd, cp: cp, cpk: cpk, trend: rise, rules: rules, min: Math.min.apply(null, a), max: Math.max.apply(null, a) };
  }

  /* ───────────── v3.4 도우미: 특성 · 협력사 등급 · 시황 · 숙련도 ───────────── */
  function hasPerk(id) { return S.perk === id; }
  function repTier() { return Math.min(5, Math.floor((S.rep || 0) / 5)); }
  function repMul() { return 1 + 0.05 * repTier(); }
  function repTitle() { return ['견습 협력사', 'B급 협력사', 'A급 협력사', 'AA급 협력사', 'S급 협력사', '특급 협력사'][repTier()]; }
  function marketMul(die) { return (S.market && S.market.die === die) ? (S.market.mul || 1) : 1; }
  function priceMuls(die) {
    var m = 1;
    if (hasPerk('pay')) m *= 1.08;
    m *= marketMul(die);
    return m;
  }
  function masteryLv(xp) { var lv = 0; for (var i = 0; i < MAS_LV.length; i++) if ((xp || 0) >= MAS_LV[i]) lv = i + 1; return lv; }
  function masteryLvOf(id) { return masteryLv(S.mastery ? S.mastery[id] : 0); }
  function masteryMap() {
    var m = {};
    Object.keys(S.mastery || {}).forEach(function (k) { m[k] = masteryLv(S.mastery[k]); });
    return m;
  }
  function activePCells() {
    var out = ['ds', 'press'];
    if (S.lines.hem) out.push('hem');
    if (S.lines.pweld) out.push('pweld');
    if (S.lines.pqc) out.push('pqc');
    return out;
  }
  function activeACells() {
    if (!S.lines.biw) return [];
    var out = ['biw_in', 'jig'];
    if (S.lines.spot) out.push('spot');
    if (S.lines.sealer) out.push('sealer');
    if (S.lines.stud) out.push('stud');
    if (S.lines.inspect) out.push('inspect');
    if (S.lines.hang) out.push('hang');
    return out;
  }
  function partMasteryBonus() {
    var s = 0;
    activePCells().forEach(function (id) { s += masteryLvOf(id); });
    return s * 0.003;
  }
  function effectiveTaktMul() {
    var m = taktMul();
    if (hasPerk('takt')) m *= 0.94;
    if (hasSynergy('night')) m *= 0.97;   /* v3.8 — 야간 조례 × 택트 최적화 시너지 */
    if (hasMgr('speed')) m *= Math.max(0.8, 1 - 0.03 * mgrPow('speed'));   /* v3.9 — 생산반장: 택트 −3% (v3.10 — 레벨별 강화) */
    if (hasSynergy('mgrs')) m *= 0.98;    /* v3.10 — 생산반장 × 야간 근무 조례 */
    if (hasSynergy('lv4s')) m *= 0.97;    /* v3.11 — 생산반장 Lv.4 승급 × 택트 최적화 특성 */
    return m;
  }
  /* v3.6 — 오버드라이브는 프레스 라인(P) 전용 배율로 분리 */
  function pressTaktMul() { return (S.od && S.od.on) ? 0.72 : 1; }
  function nightMul() { return S.ordinance === 'night' ? 1.20 : 1.10; }
  /* v3.6 — 작업자 사기·무드렛 */
  function addMoodlet(id, label, ico, val, dur) {
    if (!Array.isArray(S.moodlets)) S.moodlets = [];
    var now = S.runSec || 0;
    S.moodlets = S.moodlets.filter(function (m) { return m.id !== id && (now - m.t) < m.dur; });
    S.moodlets.push({ id: id, label: label, ico: ico, val: val || 0, t: now, dur: dur || 120 });
    if (S.moodlets.length > 5) S.moodlets.shift();
  }
  function addMorale(delta, id, label, ico, dur) {
    S.morale = Math.max(0, Math.min(100, (S.morale == null ? 50 : S.morale) + delta));
    if (id) addMoodlet(id, label, ico, delta, dur);
  }
  function activeMoodlets() {
    var now = S.runSec || 0;
    return (S.moodlets || []).filter(function (m) { return (now - m.t) < m.dur; });
  }
  /* v3.6 — 공장 등급 (Kairosoft 5-star rank) */
  function rankPts() {
    return Math.floor((S.parts || 0) / 10) + (S.bodies || 0) * 3 + (S.sGrades || 0) * 4 +
      (S.alarmSolved || 0) * 2 + (S.shifts || 0) * 2 + (S.rep || 0) * 2 + (S.cert || 0) * 20;
  }
  function factoryRank() {
    var pts = rankPts(), cur = RANKS[0], next = null;
    for (var i = 0; i < RANKS.length; i++) {
      if (pts >= RANKS[i].p) cur = RANKS[i];
      else if (!next) next = RANKS[i];
    }
    var prev = cur.p, goal = next ? next.p : cur.p;
    var pct = next ? Math.max(0, Math.min(100, Math.round((pts - prev) / Math.max(1, goal - prev) * 100))) : 100;
    return { pts: pts, cur: cur, next: next, pct: pct };
  }
  /* v3.6 — 납품 예측: 남은 교대 시간에 현재 택트로 만들 수 있는 수량 */
  function forecastFor(o) {
    if (!o) return null;
    var left = Math.max(0, S.shift ? S.shift.left : 0);
    var cur = dieDef();
    var cyc = Math.max(1.2, (sf ? sf.partCycle() : 4.9) * ((DIES[o.die] || DIES.door).cycle / (cur.cycle || 1)));
    var already = 0;
    if (S.order && S.order.die === o.die && S.order.kind === o.kind && S.order.qty === o.qty && S.order.pay === o.pay) {
      already = S.shift.match || 0;
    }
    var swap = (S.die === o.die) ? 0 : dieSwapSec();
    var est = already + Math.max(0, Math.floor(Math.max(0, left - swap) / cyc));
    var need = Math.max(0, (o.qty || 0) - already);
    var needTakt = need > 0 ? Math.max(0, left - swap) / need : 0;
    return { est: est, qty: o.qty, ok: est >= o.qty, cyc: cyc, needTakt: needTakt, swap: swap };
  }
  function addMastery(cells, n) {
    if (!S.mastery) S.mastery = {};
    var up = null;
    cells.forEach(function (id) {
      var before = masteryLv(S.mastery[id] || 0);
      S.mastery[id] = Math.min(999, (S.mastery[id] || 0) + (n || 1));
      var after = masteryLv(S.mastery[id]);
      if (after > before) { up = up || { id: id, lv: after }; }
    });
    if (up) {
      var nm = CELL_MASTERY_NAME[up.id] || up.id;
      toast('🏅 공정 숙련 · ' + nm + ' Lv.' + up.lv + ' (작업 −' + (1.5 * up.lv).toFixed(1) + '% · 품질 +' + (0.3 * up.lv).toFixed(1) + '%p)', 'good', 2800);
      sfx('ok');
      if (sf && sf.setConfig) sf.setConfig({ mastery: masteryMap(), taktMul: effectiveTaktMul(), pressMul: pressTaktMul() });
    }
  }
  function marketLabel() {
    if (!S.market) return '';
    var d = DIES[S.market.die] || DIES.door;
    return d.name.replace(' 아우터', '').replace(' 패널', '') + ' +' + Math.round((S.market.mul - 1) * 100) + '%';
  }

  /* v3.7 — SPC 이상 패턴 감지 후 알림 · 추세(규칙 2·3·5·6)면 자동 연마 예약이 연마를 건다 */
  function spcAfterProduce() {
    var st = spcStats();
    if (!st) return;
    var act = st.rules.map(function (r) { return r.r; }).sort().join(',');
    var prev = (S.spcAlert || '').split(',').filter(Boolean);
    if (act) {
      var fresh = st.rules.filter(function (r) { return prev.indexOf(String(r.r)) < 0; })[0];
      if (fresh) {
        toast('⚠ SPC 이상 · Nelson 규칙 ' + fresh.r + ' — ' + fresh.label + ' · 리포트에서 관리도 확인', 'warn', 3200);
        sfx('fail');
        /* v3.8 — Nelson 규칙 전용 미션(2·3·6·8) · v3.10 — 1·4·5·7 추가로 8규칙 전부 미션과 연결(tickFactory에서 발생) */
        if (SPC_MISSION[fresh.r] && !curMission && S.dieT <= 0 && (S.breaker || 0) <= 0) spcPending = fresh.r;
      }
      S.spcAlert = act;
      /* 추세·편중 계열 이상이면 자동 연마 예약(수명 40% 이상)이 연마를 시작한다 */
      var trend = st.rules.some(function (r) { return r.r === 2 || r.r === 3 || r.r === 5 || r.r === 6; });
      if (trend && S.autoPolish && S.dieT <= 0 && !isDieWorn() && !(curMission && !curMission.done) && lifeOfCurrent() >= 0.4) {
        startPolish(true);
      }
    } else S.spcAlert = '';
  }
  /* v3.7 — 납품 컬렉션 바구니 (Stardew Valley Community Center bundle) */
  function bundleProg(b) {
    if (!S.bundle) S.bundle = { doorA: 0, hood: 0, fender: 0, roof: 0, bodies: 0, claimed: [] };
    if (b.id === 'doorA') return Math.min(b.need, S.bundle.doorA || 0);
    if (b.id === 'variety') return Math.min(6, S.bundle.hood || 0) + Math.min(6, S.bundle.fender || 0) + Math.min(6, S.bundle.roof || 0);
    if (b.id === 'body') return Math.min(b.need, S.bundle.bodies || 0);
    return 0;
  }
  function bundleAdd(kind, die) {
    if (!S.bundle) S.bundle = { doorA: 0, hood: 0, fender: 0, roof: 0, bodies: 0, claimed: [] };
    var b = S.bundle;
    if (kind === 'body') b.bodies = (b.bodies || 0) + 1;
    else if (die === 'door' && kind === 'A') b.doorA = (b.doorA || 0) + 1;
    else if (die === 'hood' || die === 'fender' || die === 'roof') b[die] = (b[die] || 0) + 1;
    else return;
    checkBundles();
  }
  function checkBundles() {
    var b = S.bundle;
    if (!b) return;
    if (!Array.isArray(b.claimed)) b.claimed = [];
    BUNDLES.forEach(function (bd) {
      if (b.claimed.indexOf(bd.id) >= 0) return;
      if (bundleProg(bd) < bd.need) return;
      b.claimed.push(bd.id);
      S.money = Math.min(MAX_MONEY, S.money + bd.reward);
      addMorale(3, 'bundle', '컬렉션 완성', '🎁', 180);
      toast('🎁 납품 컬렉션 완성 · ' + bd.name + ' +' + wonShort(bd.reward) + ' · 사기 +3', 'good', 3600);
      sfx('ok');
    });
  }
  /* v3.8 — 알람 코드 도감 마일스톤 (6/12/18/24종) */
  function checkCodexMile() {
    if (!Array.isArray(S.codexMile)) S.codexMile = [];
    var n = (S.codex || []).length;
    CODEX_MILES.forEach(function (cm) {
      if (n >= cm.n && S.codexMile.indexOf(cm.n) < 0) {
        S.codexMile.push(cm.n);
        S.money = Math.min(MAX_MONEY, S.money + cm.reward);
        S.brand = Math.min(100, (S.brand == null ? 60 : S.brand) + cm.brand);
        /* v3.10 — 도감 28종 완성 시 칭호 */
        if (cm.n >= MISSIONS.length) grantTitle(TITLES[TITLES.length - 1], true);
        toast('📕 알람 코드 도감 ' + cm.n + '종 달성 · +' + wonShort(cm.reward) + ' · 브랜드 +' + cm.brand + (cm.n >= MISSIONS.length ? ' · 칭호 ' + TITLES[TITLES.length - 1] : ''), 'good', 3600);
        sfx('ok');
      }
    });
  }

  /* 품질 등급 — 마모가 크고 라인을 과속하면 A등급 확률이 떨어진다 */
  function gradeChance() {
    var a = 0.86 + 0.03 * S.maint - wearMax() * 0.0022 - 0.03 * S.spd + partMasteryBonus() + (hasPerk('quality') ? 0.08 : 0);
    /* v3.5 — 금형 타발 수명이 70%를 넘으면 판넬 치수·표면이 흔들린다 */
    a -= Math.max(0, lifeOfCurrent() - 0.7) / 0.3 * 0.10;
    /* 재작업이 쌓이면 검사대가 밀려 등급이 떨어진다 */
    if (S.rework && S.rework.q >= REWORK_BACKLOG) a -= 0.04;
    /* v3.6 — 작업자 사기(±3.5%p) · 품질 우선 조례(+4%p) */
    a += ((S.morale == null ? 55 : S.morale) - 50) * 0.0007;
    if (S.ordinance === 'quality') a += 0.04;
    /* v3.7 — 작업자 복지·교육(+0.6%p/Lv) · 불량 분석(+0.5%p/10건) · 특급 공장(+1%p) */
    a += (S.welfare || 0) * 0.006 + reworkBonus() + (rankIdx() >= 5 ? 0.01 : 0);
    /* v3.8 — 작업조 숙련도(+0.3%p/Lv) · 품질 시너지(+2%p) */
    a += teamGradeBonus();
    if (hasSynergy('qual')) a += 0.02;
    /* v3.9 — 현장 반장(품질반장 +2%p) · 기술 연구(비전 검사 AI +2%p) · v3.10 — 반장 레벨·시너지 */
    if (hasMgr('quality')) a += 0.02 * mgrPow('quality');
    if (hasRes('r_vision')) a += 0.02;
    if (hasSynergy('mgrq')) a += 0.015;
    /* v3.11 — 사내보 호평(A등급 +2%p) · 열정 경영 페널티(−1%p) · 품질반장 Lv.4 승급 × 정밀 검사(+3%p) */
    if (hasNewsBuff('award')) a += 0.02;
    if (hasPassion()) a -= NEWS_PASSION_GRADE;
    if (hasSynergy('lv4q')) a += 0.03;
    return Math.max(0.32, Math.min(0.97, a));
  }
  function rollGrade() {
    var a = gradeChance();
    var b = 0.10 + wearMax() * 0.0009;
    var r = Math.random();
    if (r < a) return 'A';
    if (r < a + b) return 'B';
    return 'C';
  }

  function partBase() {
    var v = 16000 * dieMul();
    /* 헴밍·스폿은 도어만이 아니라 후드·펜더·루프의 플랜지 마감에도 쓰인다 */
    if (S.lines.hem) v += 9000;
    if (S.lines.pweld) v += 7000;
    if (S.lines.pqc) v += 5000;
    return v;
  }
  function partValue() {
    var v = partBase();
    if (S.shift && S.shift.night) v *= nightMul();   /* 야간 근무 수당 */
    /* v3.7 — 콤보 피버 · 브랜드 품질 · 특급 공장 단가 혜택 */
    /* v3.8 — 작업조 숙련도 · 명예 특허 단가 */
    v *= feverMul() * brandMul() * (rankIdx() >= 5 ? 1.03 : 1) * teamMul() * honorPatMul() * sinkPatMul();
    return Math.round(v * Math.pow(1.05, S.tune) * honorMul() * priceMuls(S.die));
  }
  /* 특정 금형 기준 단가 (수주 금액 산정용) */
  function partValueFor(die) {
    var d = DIES[die] || DIES.door;
    var v = 16000 * d.mul;
    if (S.lines.hem) v += 9000;
    if (S.lines.pweld) v += 7000;
    if (S.lines.pqc) v += 5000;
    if (S.shift && S.shift.night) v *= nightMul();
    v *= feverMul() * brandMul() * (rankIdx() >= 5 ? 1.03 : 1) * teamMul() * honorPatMul() * sinkPatMul();
    return Math.round(v * Math.pow(1.05, S.tune) * honorMul() * priceMuls(die));
  }
  function ownedDies() { return DIE_KEYS.filter(function (k) { return !!S.dies[k]; }); }
  function bodyValue() {
    var v = 150000;
    if (S.lines.sealer) v += 60000;
    if (S.lines.stud) v += 50000;
    if (S.lines.inspect) v += 40000;
    if (S.lines.hang) v += 70000;
    v *= brandMul() * (rankIdx() >= 5 ? 1.03 : 1) * teamMul() * honorPatMul() * sinkPatMul();
    return Math.round(v * Math.pow(1.08, S.tune) * honorMul());
  }
  function laneRates() {
    var part = partValue() / Math.max(0.5, sf ? sf.partCycle() : 3.4);
    var bodyOne = 0;
    if (S.lines.biw && sf) bodyOne = bodyValue() / Math.max(0.5, sf.bodyCycle());
    return { part: part, bodyOne: bodyOne, body: bodyOne * (S.lines.lineB ? 2 : 1) };
  }
  function rates() {
    var r = laneRates();
    return { part: r.part, body: r.body, total: r.part + r.body };
  }
  /* 금형별 예상 초당 수익 (상점 비교용) — 현재 실측 택트에 금형 사이클 비를 반영 */
  function dieRateFor(id) {
    var d = DIES[id];
    if (!d) return 0;
    var base = 16000 * d.mul;
    if (S.lines.hem) base += 9000;
    if (S.lines.pweld) base += 7000;
    if (S.lines.pqc) base += 5000;
    var v = base * Math.pow(1.05, S.tune) * honorMul() * (S.shift && S.shift.night ? nightMul() : 1) * priceMuls(id) * feverMul() * brandMul() * (rankIdx() >= 5 ? 1.03 : 1) * teamMul() * honorPatMul() * sinkPatMul();
    var cyc = (sf ? sf.partCycle() : 4.9) * (d.cycle / (dieDef().cycle || 1));
    return Math.round(v / Math.max(0.8, cyc));
  }

  /* ───────────────────────────── DOM ───────────────────────────── */
  var el = {};
  ['uiMoney', 'uiParts', 'uiBodies', 'uiPerSec', 'uiStatus', 'uiStatusPill', 'uiCombo',
    'uiPhase', 'uiDie', 'uiWear', 'quest', 'questTitle', 'questDesc', 'questBar', 'questGo',
    'shiftStrip', 'shiftIco', 'shiftName', 'shiftBar', 'shiftTxt',
    'alarmBar', 'alarmCell', 'alarmCode', 'alarmGo', 'walkUI', 'joy', 'joyKnob',
    'btnInteract', 'interactTxt', 'btnExitWalk', 'dock', 'btnShop', 'btnAlarm', 'alarmBtnTxt',
    'btnReset', 'dockHint', 'toast', 'popLayer', 'flash', 'shop', 'shopList', 'shopMoney',
    'mission', 'missionCard', 'mCell', 'mCode', 'mTitle', 'mSymptoms', 'mHint', 'mReward', 'mLoss',
    'mOpts', 'mResult', 'mClose', 'mLater', 'mDecay', 'mDecayTxt', 'confirm', 'cOk', 'cCancel', 'intro', 'btnStart', 'btnSpeed',
    'btnWalk', 'btnSound', 'btnReport', 'btnSettings', 'introFoot', 'nogl',
    'mini', 'dieBar', 'dieTxt', 'dieFill', 'dieIco', 'dieTitle', 'settings', 'report', 'reportBody', 'reportSub',
    'infoLegend',
    'volSfx', 'volSfxVal', 'volAmb', 'volAmbVal', 'optHaptic', 'optZoom', 'optGfx',
    'btnPause', 'pauseTxt',
    'offline', 'offTxt', 'offBtn', 'prestige', 'pOk', 'pCancel', 'pTxt',
    'btnOD', 'odFill', 'odPct', 'orders', 'ordCards', 'ordSub', 'ordNote', 'ordFoot', 'ordClose',
    'perk', 'perkCards', 'perkSub', 'perkSkip', 'perkSum',
    'flashBar', 'flashTitle', 'flashTxt', 'flashFill', 'uiPower', 'uiTitle'].forEach(function (id) { el[id] = document.getElementById(id); });

  var sf = null;
  var started = false;
  var alarmTimer = 0, alarmGap = 34, alarmCooldown = 8, alarmClock = 0;
  var curMission = null, missionCell = null, retryUntil = 0, retryT = null;
  var forcedMission = false;
  var alarmQueue = [];
  var gameSpeed = 1;
  var manualCd = 0;
  var miniT = 0, hudT = 0;
  var lastSave = 0, lastTick = performance.now();
  var secAcc = 0;
  var rateCache = { part: 0, body: 0, total: 0 };
  var reworkT = 0, achT = 0, paused = false, fpsAcc = 0, fpsN = 0, fpsT = 0, gfxTried = false;
  var shipSfxT = -9, pressSfxT = -9, weldSfxT = -9;
  var histAcc = 0, perkOpen = false, pressStopOn = false;
  var reportHoldT = 0;   /* v3.10 — 리포트 조작 직후 자동 새로고침 보류 시각 */
  var repNavActive = -1; /* v3.11 — 리포트 바로가기 칩 활성 인덱스(재생성 후에도 유지) */
  /* v3.8 — SPC Nelson 전용 미션 예약(규칙 번호) · 마지막 발생 시각(runSec) */
  var spcPending = 0, spcMissionT = -999;

  /* ───────────────────────────── 유틸 ───────────────────────────── */
  function won(n) { return '₩' + Math.round(n).toLocaleString('ko-KR'); }
  function wonShort(n) {
    if (n >= 100000000) return '₩' + (n / 100000000).toFixed(2) + '억';
    if (n >= 10000) return '₩' + Math.round(n / 10000).toLocaleString('ko-KR') + '만';
    return won(n);
  }
  /* v3.3 — 토스트 큐: 교대 정산·수주 안내처럼 중요한 메시지가 다음 알림에
     덮어쓰이지 않게 짧게 줄을 세워 순서대로 보여준다. */
  var toastQ = [], toastUntil = 0;
  function toast(msg, kind, ms) {
    var now = Date.now();
    if (now < toastUntil - 350) {
      if (toastQ.length < 3) toastQ.push([msg, kind, ms]);
      return;
    }
    showToast(msg, kind, ms);
  }
  function showToast(msg, kind, ms) {
    if (!el.toast) return;
    var dur = ms || 2400;
    el.toast.textContent = msg;
    el.toast.className = 'toast' + (kind ? ' ' + kind : '');
    el.toast.hidden = false;
    /* v3.5 — 토스트가 두 줄 이상이면 오버드라이브 버튼과 겹치지 않게 위로 비킨다 */
    document.body.classList.toggle('toasting', el.toast.offsetHeight > 44);
    toastUntil = Date.now() + dur;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      if (toastQ.length) { var n = toastQ.shift(); showToast(n[0], n[1], n[2]); }
      else { el.toast.hidden = true; toastUntil = 0; document.body.classList.remove('toasting'); }
    }, dur);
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
  function vibrate(p) {
    if (!S.haptic) return;
    try {
      /* v3.4 — 사용자가 아직 화면을 터치하지 않은 세션(자동 복귀 등)에서는
         크롬이 navigator.vibrate를 차단하고 콘솔 오류를 남기므로 건너뜄다 */
      if (navigator.userActivation && navigator.userActivation.hasBeenActive === false) return;
      if (navigator.vibrate) navigator.vibrate(p);
    } catch (e) { }
  }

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
  function sfxVol() { return S.vol ? Math.max(0, Math.min(1, S.vol.sfx)) : 0.85; }
  function tone(freq, dur, type, vol, slide) {
    var c = audio();
    if (!c) return;
    var t0 = c.currentTime;
    var v = (vol || 0.05) * sfxVol();
    if (v <= 0.0005) return;
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(v, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, hp) {
    var c = audio();
    if (!c) return;
    var v = (vol || 0.05) * sfxVol();
    if (v <= 0.0005) return;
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
    g.gain.value = v;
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
    /* v3.4 — 금형 교체 클랭크음 · 교대 사이렌 */
    else if (kind === 'clank') { noise(0.09, 0.06, 700); tone(150, 0.2, 'square', 0.045, 72); setTimeout(function () { noise(0.07, 0.045, 900); tone(190, 0.14, 'square', 0.035, 95); }, 150); }
    else if (kind === 'shift') { tone(440, 0.16, 'sawtooth', 0.04); setTimeout(function () { tone(660, 0.18, 'sawtooth', 0.038); }, 180); }
  }

  /* ── 공장 환경음 (v2.2) ──
     프레스 유압 저음 + 컨베이어 럼블 + 환기팬 바람을 합성해 깔아 둔다.
     볼륨은 설정에서 조절하고, 소리 토글/인트로에서는 자동으로 0이 된다. */
  var AMB = null;
  function ambGain() {
    if (!S.sound || !started) return 0;
    var v = S.vol ? S.vol.amb : 0.55;
    return Math.max(0, Math.min(1, v)) * 0.075;
  }
  function ambient(on) {
    var c = audio();
    if (!c) return;
    if (!AMB) {
      var n = Math.floor(c.sampleRate * 2.4);
      var buf = c.createBuffer(1, n, c.sampleRate);
      var d = buf.getChannelData(0);
      var last = 0;
      for (var i = 0; i < n; i++) {
        /* 럼블 = 브라운 노이즈 */
        last = (last + (Math.random() * 2 - 1) * 0.08) * 0.985;
        d[i] = last * 2.6;
      }
      var src = c.createBufferSource();
      src.buffer = buf; src.loop = true;
      var lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 0.6;
      var g = c.createGain();
      g.gain.value = 0;
      /* 유압 펌프 저음 */
      var hum = c.createOscillator();
      hum.type = 'sawtooth'; hum.frequency.value = 56;
      var humG = c.createGain(); humG.gain.value = 0.10;
      var humLp = c.createBiquadFilter();
      humLp.type = 'lowpass'; humLp.frequency.value = 150;
      /* 환기팬 공기음 */
      var fanN = Math.floor(c.sampleRate * 1.8);
      var fanBuf = c.createBuffer(1, fanN, c.sampleRate);
      var fd = fanBuf.getChannelData(0);
      for (var k = 0; k < fanN; k++) fd[k] = (Math.random() * 2 - 1) * 0.32;
      var fan = c.createBufferSource();
      fan.buffer = fanBuf; fan.loop = true;
      var fanHp = c.createBiquadFilter();
      fanHp.type = 'bandpass'; fanHp.frequency.value = 900; fanHp.Q.value = 0.5;
      var fanG = c.createGain(); fanG.gain.value = 0.05;
      src.connect(lp); lp.connect(g);
      hum.connect(humLp); humLp.connect(humG); humG.connect(g);
      fan.connect(fanHp); fanHp.connect(fanG); fanG.connect(g);
      g.connect(c.destination);
      try { src.start(); hum.start(); fan.start(); } catch (e) { }
      AMB = { g: g };
    }
    if (AMB && AMB.g) {
      try { AMB.g.gain.setTargetAtTime(on ? ambGain() : 0, c.currentTime, 0.5); } catch (e) { }
    }
  }
  function ambUpdate() { if (AMB) ambient(true); }

  /* ───────────────────────────── 저장 ───────────────────────────── */
  function save() {
    try {
      rateCache = rates();
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 3,
        money: Math.round(S.money), parts: S.parts, bodies: S.bodies,
        combo: S.combo, best: S.bestCombo, lines: S.lines,
        spd: S.spd, maint: S.maint, tune: S.tune, sound: S.sound,
        claimed: S.claimed, seen: !!(S.seen || started), rate: Math.round(rateCache.total),
        die: S.die, dies: S.dies, dieT: Math.round(S.dieT * 10) / 10,
        dieTMax: S.dieTMax || 0, dieTask: S.dieTask || '',
        dieLife: S.dieLife, dieHits: S.dieHits, polish: S.polish, smed: S.smed || 0,
        powerKwh: Math.round((S.powerKwh || 0) * 10) / 10, odSec: Math.round(S.odSec || 0),
        spc: (S.spc || []).slice(-SPC_N), shiftQa: S.shiftQa, week: S.week,
        claims: S.claims || 0, qaFails: S.qaFails || 0, lastPower: S.lastPower || null,
        handover: S.handover || null, perkDraft: S.perkDraft || null,
        wear: S.wear, qa: S.qa, shift: S.shift,
        shifts: S.shifts, shiftBest: S.shiftBest, honor: S.honor, cert: S.cert,
        alarmSolved: S.alarmSolved, alarmFailed: S.alarmFailed, stoppedSec: Math.round(S.stoppedSec),
        vol: S.vol, haptic: S.haptic, autozoom: S.autozoom,
        order: S.order, rework: S.rework, ach: S.ach, sGrades: S.sGrades, diff: S.diff, gfx: S.gfx,
        offers: S.offers, perk: S.perk, rep: S.rep, market: S.market, mastery: S.mastery,
        od: { stress: Math.round(S.od ? S.od.stress : 0), on: false },
        runSec: Math.round(S.runSec || 0), prodHist: (S.prodHist || []).slice(-30),
        robotHist: (sf && sf.history) ? (function () {
          var hh = sf.history();
          return { collisions: hh.collisions, waits: hh.waits, cycles: hh.cycles, teaches: hh.teaches, lastCollision: hh.lastCollision, lastTeach: hh.lastTeach };
        })() : S.robotHist,
        daily: S.daily, streak: S.streak, lastDaily: S.lastDaily,
        /* v3.6 */
        morale: Math.round(S.morale || 55), moodlets: (S.moodlets || []).slice(-5),
        spcDie: S.spcDie || S.die, firstOff: S.firstOff || 0, autoPolish: !!S.autoPolish,
        ordinance: S.ordinance || null, lastAudit: S.lastAudit || null,
        codex: S.codex || [], flash: S.flash || null, shiftAlarmSolved: S.shiftAlarmSolved || 0,
        /* v3.7 */
        contractLv: S.contractLv || 0, peakKw: S.peakKw || 0, breaker: Math.round((S.breaker || 0) * 10) / 10,
        overT: Math.round((S.overT || 0) * 10) / 10,
        flashStreak: S.flashStreak || 0, welfare: S.welfare || 0, brand: Math.round((S.brand == null ? 60 : S.brand) * 10) / 10,
        reworkData: S.reworkData || 0, spcAlert: S.spcAlert || '', bundle: S.bundle || null,
        sponsor: S.sponsor || null, shiftFlashDone: S.shiftFlashDone || 0, shiftAlarmFail: S.shiftAlarmFail || 0,
        /* v3.7 — 알람 카운트다운(타이머·간격)도 저장해 새로고침으로 알람을 미룰 수 없게 한다 */
        alarmTimer: Math.round(alarmTimer * 10) / 10, alarmGap: Math.round(alarmGap * 10) / 10,
        /* v3.8 — 돌발 쿨다운·알람 재발 방지 유예도 저장 */
        manualCd: Math.round(manualCd * 10) / 10, alarmCooldown: Math.round(alarmCooldown * 10) / 10,
        /* v3.8 — 수요응답·심야 자동운전·작업조·견학·ESS·명예 특허·도감 마일스톤·자동 수주 */
        dr: !!S.dr, nightAuto: !!S.nightAuto, teams: S.teams || { day: 0, night: 0 },
        tour: !!S.tour, tourN: S.tourN || 0, essLv: S.essLv || 0, essUse: S.essUse || 0,
        honorPat: S.honorPat || 0, codexMile: S.codexMile || [], autoOrder: !!S.autoOrder,
        /* v3.9 — 스크랩 싱크·쿠폰 · 현장 반장 · 기술 연구 · 공장 방송 · 사내보 · 다음 시황 · 홍보 · 대출 */
        sink: S.sink || { pts: 0, coupons: 0, pat: 0 }, mgr: S.mgr || null,
        research: S.research || { pts: 0, done: [] }, feed: (S.feed || []).slice(-12),
        news: S.news || null, nextMarket: S.nextMarket || null, camp: S.camp || 0, loan: S.loan || null,
        /* v3.10 — 반장 육성 · 칭호 · 사내보 조정 횟수 · 번개 연장 · 알람 부스트 · 재점검 잠금 */
        mgrXp: S.mgrXp || {}, titles: S.titles || [], newsAdj: S.newsAdj || null,
        flashExt: S.flashExt || 0, alarmBoost: S.alarmBoost || 0,
        /* v3.11 — 신용 등급·사내보 버프/열정 경영·대표 칭호·리롤/즉시완료 쿠폰·SPC 스트릭·명예 기부 */
        credit: S.credit == null ? CREDIT_INIT : S.credit, overdueN: S.overdueN || 0,
        newsBuff: S.newsBuff || null, newsBackN: S.newsBackN || 0, passion: S.passion || 0,
        heroTitle: S.heroTitle || null, rerollCoupons: S.rerollCoupons || 0, flashAuto: S.flashAuto || 0,
        perkRerolled: !!S.perkRerolled, spcStreak: S.spcStreak || 0, honorDon: S.honorDon || 0,
        retryLeft: (retryUntil > performance.now()) ? Math.round((retryUntil - performance.now()) / 10) / 100 : 0,
        /* 미해결 알람은 새로고침으로 회피할 수 없게 저장한다 */
        pendingAlarm: (curMission && missionCell && !curMission.done) ?
          { id: curMission.id, key: missionCell.key, clock: Math.round(alarmClock * 10) / 10, forced: !!forcedMission } : null,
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
    /* v2.2 필드 — 없는 v2.1 세이브는 기본값으로 매끄럽게 승계 */
    out.die = DIES[d.die] ? d.die : 'door';
    if (d.dies && typeof d.dies === 'object') {
      DIE_KEYS.forEach(function (k) { if (d.dies[k]) out.dies[k] = true; });
    }
    out.dies.door = true;
    if (!out.dies[out.die]) out.die = 'door';
    out.dieT = Math.max(0, Math.min(60, +d.dieT || 0));
    out.dieTMax = Math.max(0, Math.min(60, +d.dieTMax || 0));
    out.dieTask = (d.dieTask === 'polish' || d.dieTask === 'change') ? d.dieTask : '';
    /* v3.5 — 금형 타발 수명 · 연마 · SMED */
    ['door', 'hood', 'fender', 'roof'].forEach(function (k) {
      var v = d.dieLife && +d.dieLife[k];
      out.dieLife[k] = isFinite(v) && v > 0 ? Math.min(DIE_LIFE[k], v) : 0;
      var v2 = d.dieHits && +d.dieHits[k];
      out.dieHits[k] = isFinite(v2) && v2 > 0 ? Math.round(v2) : 0;
      var v3 = d.polish && +d.polish[k];
      out.polish[k] = isFinite(v3) && v3 > 0 ? Math.round(v3) : 0;
    });
    out.smed = Math.max(0, Math.min(3, Math.round(+d.smed || 0)));
    out.powerKwh = Math.max(0, Math.min(99999, +d.powerKwh || 0));
    out.odSec = Math.max(0, +d.odSec || 0);
    if (Array.isArray(d.spc)) {
      out.spc = d.spc.filter(function (v) { return isFinite(+v); }).slice(-SPC_N).map(function (v) { return Math.round(+v * 1000) / 1000; });
    }
    if (d.shiftQa && typeof d.shiftQa === 'object') {
      ['A', 'B', 'C'].forEach(function (k) { out.shiftQa[k] = Math.max(0, Math.round(+d.shiftQa[k] || 0)); });
    }
    if (d.week && typeof d.week === 'object' && typeof d.week.key === 'string') {
      out.week = {
        key: d.week.key.slice(0, 12),
        parts: Math.max(0, Math.round(+d.week.parts || 0)),
        alarms: Math.max(0, Math.round(+d.week.alarms || 0)),
        shifts: Math.max(0, Math.round(+d.week.shifts || 0)),
        bodies: Math.max(0, Math.round(+d.week.bodies || 0)),
        claimed: Array.isArray(d.week.claimed) ? d.week.claimed.filter(function (x) { return x === 0 || x === 1 || x === 2; }) : []
      };
      /* v3.9 — 주간 도전(Balatro Challenges): 주차 키로 고정된 도전 1종 */
      var chRaw = (d.week.ch && typeof d.week.ch === 'object') ? d.week.ch : null;
      var chId = (chRaw && CH_BY_ID[chRaw.id]) ? chRaw.id : challengeFor(out.week.key);
      out.week.ch = {
        id: chId,
        prog: Math.max(0, Math.min(CH_BY_ID[chId].target, Math.round(+(chRaw && chRaw.prog) || 0))),
        done: !!(chRaw && chRaw.done)
      };
    }
    out.claims = Math.max(0, Math.round(+d.claims || 0));
    out.qaFails = Math.max(0, Math.round(+d.qaFails || 0));
    if (d.lastPower && typeof d.lastPower === 'object') {
      out.lastPower = {
        kwh: Math.max(0, +d.lastPower.kwh || 0), rate: Math.max(0, +d.lastPower.rate || 0),
        cost: Math.max(0, Math.round(+d.lastPower.cost || 0)), night: !!d.lastPower.night,
        /* v3.8 — 최대수요(피크)·계약전력·초과부가금·수요응답·ESS 정산 내역도 보존 */
        peak: Math.max(0, Math.min(999, +d.lastPower.peak || 0)),
        contract: Math.max(0, Math.min(999, +d.lastPower.contract || 0)),
        excess: Math.max(0, Math.round(+d.lastPower.excess || 0)),
        drBonus: Math.max(0, Math.round(+d.lastPower.drBonus || 0)),
        drPenalty: Math.max(0, Math.round(+d.lastPower.drPenalty || 0)),
        essUse: Math.max(0, Math.min(2, Math.round(+d.lastPower.essUse || 0)))
      };
    }
    if (d.handover && typeof d.handover === 'object') {
      /* v3.9 — handover를 필드별로 재구성·검증한다. 예전에는 통째로 저장해 임의 HTML이 리포트에 주입될 수 있었다. */
      var dh = d.handover;
      var hoOut = {
        n: Math.max(0, Math.round(+dh.n || 0)), night: !!dh.night, delivered: !!dh.delivered,
        grade: ['S', 'A', 'B', 'C'].indexOf(dh.grade) >= 0 ? dh.grade : 'C',
        match: Math.max(0, Math.round(+dh.match || 0)), qty: Math.max(1, Math.min(999, Math.round(+dh.qty || 1))),
        die: DIES[dh.die] ? dh.die : 'door',
        aShare: Math.max(0, Math.min(100, Math.round(+dh.aShare || 0))), qmin: Math.max(0, Math.min(100, Math.round(+dh.qmin || 0))), qOk: !!dh.qOk,
        bonus: Math.max(0, Math.round(+dh.bonus || 0)), qbonus: Math.max(0, Math.round(+dh.qbonus || 0)),
        fine: Math.max(0, Math.round(+dh.fine || 0)), claim: Math.max(0, Math.round(+dh.claim || 0)), powerCost: Math.max(0, Math.round(+dh.powerCost || 0)),
        kwh: Math.max(0, Math.min(99999, +dh.kwh || 0)), smed: Math.max(0, Math.min(3, Math.round(+dh.smed || 0))), life: Math.max(0, Math.min(100, Math.round(+dh.life || 0))),
        alarmSolved: Math.max(0, Math.round(+dh.alarmSolved || 0)),
        peakKw: Math.max(0, Math.min(999, Math.round(+dh.peakKw || 0))), contractKw: Math.max(0, Math.min(999, Math.round(+dh.contractKw || 0))),
        excessCost: Math.max(0, Math.round(+dh.excessCost || 0)), overQty: Math.max(0, Math.min(999, Math.round(+dh.overQty || 0))), overBonus: Math.max(0, Math.round(+dh.overBonus || 0)),
        essUse: Math.max(0, Math.min(2, Math.round(+dh.essUse || 0))),
        campBonus: Math.max(0, Math.round(+dh.campBonus || 0)), loanPay: Math.max(0, Math.round(+dh.loanPay || 0)),
        /* v3.10 — 대출 연체·반장 육성 승계 */
        loanOverdue: !!dh.loanOverdue
      };
      if (dh.mgr && typeof dh.mgr === 'object' && MG_BY_ID[dh.mgr.id]) {
        hoOut.mgr = { id: dh.mgr.id, lv: Math.max(0, Math.min(3, Math.round(+dh.mgr.lv || 0))), xp: Math.max(0, Math.min(999, Math.round(+dh.mgr.xp || 0))) };
      }
      if (dh.audit && typeof dh.audit === 'object') {
        hoOut.audit = {
          n: Math.max(0, Math.round(+dh.audit.n || 0)), score: Math.max(0, Math.min(100, Math.round(+dh.audit.score || 0))),
          grade: ['S', 'A', 'B', 'C'].indexOf(dh.audit.grade) >= 0 ? dh.audit.grade : 'C',
          reward: Math.max(-1000000, Math.min(1000000, Math.round(+dh.audit.reward || 0))),
          wear: Math.max(0, Math.min(100, Math.round(+dh.audit.wear || 0))), life: Math.max(0, Math.min(100, Math.round(+dh.audit.life || 0))),
          rework: Math.max(0, Math.min(999, Math.round(+dh.audit.rework || 0))), ts: Math.max(0, +dh.audit.ts || 0)
        };
      }
      if (dh.sponsor && typeof dh.sponsor === 'object') {
        var spd = null;
        for (var spi = 0; spi < SPONSORS.length; spi++) if (SPONSORS[spi].id === dh.sponsor.id) { spd = SPONSORS[spi]; break; }
        if (spd) hoOut.sponsor = { id: spd.id, name: spd.name, ok: !!dh.sponsor.ok, reward: Math.max(0, Math.round(+dh.sponsor.reward || 0)) };
      }
      if (dh.dr && typeof dh.dr === 'object') hoOut.dr = { ok: !!dh.dr.ok, bonus: Math.max(0, Math.round(+dh.dr.bonus || 0)), penalty: Math.max(0, Math.round(+dh.dr.penalty || 0)) };
      if (dh.tour && typeof dh.tour === 'object') hoOut.tour = { ok: !!dh.tour.ok, pay: Math.max(0, Math.round(+dh.tour.pay || 0)) };
      if (dh.team && typeof dh.team === 'object') hoOut.team = { key: dh.team.key === 'night' ? 'night' : 'day', lv: Math.max(0, Math.min(5, Math.round(+dh.team.lv || 0))), xp: Math.max(0, Math.round(+dh.team.xp || 0)) };
      out.handover = hoOut;
    }
    if (Array.isArray(d.perkDraft)) {
      out.perkDraft = d.perkDraft.filter(function (id) { return typeof id === 'string' && PERK_BY_ID[id]; }).slice(0, 3);
      if (out.perkDraft.length !== 3) out.perkDraft = null;
    }
    if (d.wear && typeof d.wear === 'object') {
      ['press', 'hem', 'pweld', 'sealer'].forEach(function (k) {
        var w = +d.wear[k];
        out.wear[k] = isFinite(w) ? Math.max(0, Math.min(100, w)) : 0;
      });
    }
    if (d.qa && typeof d.qa === 'object') {
      ['A', 'B', 'C'].forEach(function (k) {
        var q = +d.qa[k];
        out.qa[k] = isFinite(q) ? Math.max(0, Math.round(q)) : 0;
      });
    }
    if (d.shift && typeof d.shift === 'object') {
      out.shift.n = Math.max(1, Math.round(+d.shift.n || 1));
      out.shift.night = out.shift.n % 2 === 0;
      var left = +d.shift.left;
      out.shift.left = isFinite(left) ? Math.max(0, Math.min(SHIFT_LEN, left)) : SHIFT_LEN;
      out.shift.goal = Math.max(1, Math.round(+d.shift.goal || 18));
      out.shift.prod = Math.max(0, Math.round(+d.shift.prod || 0));
      /* v3.4 — 수주 납품 수량(match)도 저장해서 새로고침해도 진행이 남는다 */
      out.shift.match = Math.max(0, Math.round(+d.shift.match || 0));
      /* v3.10 — 이번 교대 금형 교체 횟수(무교체 주간 도전 판정) */
      out.shift.swaps = Math.max(0, Math.min(99, Math.round(+d.shift.swaps || 0)));
      /* v3.11 — 이번 교대 반장 교체 횟수·사내보 버프 스냅샷 */
      out.shift.mgrSwaps = Math.max(0, Math.min(9, Math.round(+d.shift.mgrSwaps || 0)));
      out.shift.newsBuff = (typeof d.shift.newsBuff === 'string' && NEWS_BUFF[d.shift.newsBuff]) ? d.shift.newsBuff : null;
    }
    out.shifts = Math.max(0, Math.round(+d.shifts || 0));
    out.shiftBest = Math.max(0, Math.round(+d.shiftBest || 0));
    out.honor = Math.max(0, Math.round(+d.honor || 0));
    out.cert = Math.max(0, Math.min(99, Math.round(+d.cert || 0)));
    out.alarmSolved = Math.max(0, Math.round(+d.alarmSolved || 0));
    out.alarmFailed = Math.max(0, Math.round(+d.alarmFailed || 0));
    out.stoppedSec = Math.max(0, +d.stoppedSec || 0);
    if (d.vol && typeof d.vol === 'object') {
      out.vol.sfx = Math.max(0, Math.min(1, isFinite(+d.vol.sfx) ? +d.vol.sfx : 0.85));
      out.vol.amb = Math.max(0, Math.min(1, isFinite(+d.vol.amb) ? +d.vol.amb : 0.55));
    }
    out.haptic = d.haptic !== false;
    out.autozoom = d.autozoom !== false;
    /* v3.3 */
    if (d.order && DIES[d.order.die]) {
      var ok = OFFER_KINDS[d.order.kind] || OFFER_KINDS.std;
      out.order = {
        die: d.order.die,
        kind: (d.order.kind === 'rush' || d.order.kind === 'bulk' || d.order.kind === 'vip') ? d.order.kind : 'std',
        qty: Math.max(1, Math.min(999, Math.round(+d.order.qty || 1))),
        pay: Math.max(0, Math.round(+d.order.pay || 0)),
        fine: Math.max(0, Math.round(+d.order.fine || 0)),
        qmin: isFinite(+d.order.qmin) ? Math.max(0, Math.min(1, +d.order.qmin)) : ok.qmin,
        qbonus: isFinite(+d.order.qbonus) ? Math.max(0, Math.min(1, +d.order.qbonus)) : ok.qbonus
      };
    }
    if (d.rework && typeof d.rework === 'object') {
      out.rework.q = Math.max(0, Math.min(99, Math.round(+d.rework.q || 0)));
      out.rework.fixed = Math.max(0, Math.round(+d.rework.fixed || 0));
      out.rework.lost = Math.max(0, +d.rework.lost || 0);
    }
    /* v3.11 — 업적 id 유효성·중복 검증(임의 문자열로 업적 수를 부풀리지 못하게) */
    var achIds = {}; ACH.forEach(function (a) { achIds[a.id] = 1; });
    var seenA = {};
    out.ach = Array.isArray(d.ach) ? d.ach.filter(function (x) {
      if (typeof x !== 'string' || !achIds[x] || seenA[x]) return false;
      seenA[x] = 1; return true;
    }) : [];
    out.sGrades = Math.max(0, Math.round(+d.sGrades || 0));
    out.diff = Math.max(-6, Math.min(6, Math.round(+d.diff || 0)));
    out.gfx = d.gfx === 'lite' ? 'lite' : 'high';
    out.paused = false;
    /* v3.4 */
    if (Array.isArray(d.offers)) {
      out.offers = d.offers.filter(function (o) { return o && DIES[o.die]; }).slice(0, 4).map(function (o) {
        var ok2 = OFFER_KINDS[o.kind] || OFFER_KINDS.std;
        return {
          die: o.die,
          kind: (o.kind === 'rush' || o.kind === 'bulk' || o.kind === 'vip') ? o.kind : 'std',
          qty: Math.max(1, Math.min(999, Math.round(+o.qty || 1))),
          pay: Math.max(0, Math.round(+o.pay || 0)),
          fine: Math.max(0, Math.round(+o.fine || 0)),
          qmin: isFinite(+o.qmin) ? Math.max(0, Math.min(1, +o.qmin)) : ok2.qmin,
          qbonus: isFinite(+o.qbonus) ? Math.max(0, Math.min(1, +o.qbonus)) : ok2.qbonus
        };
      });
      if (!out.offers.length) out.offers = null;
    }
    out.perk = (typeof d.perk === 'string' && PERK_BY_ID[d.perk]) ? d.perk : null;
    out.rep = Math.max(0, Math.round(+d.rep || 0));
    if (d.market && DIES[d.market.die] && isFinite(+d.market.mul)) {
      out.market = { die: d.market.die, mul: Math.max(1, Math.min(1.6, +d.market.mul)) };
    }
    if (d.mastery && typeof d.mastery === 'object') {
      Object.keys(d.mastery).forEach(function (k) {
        var v = +d.mastery[k];
        if (isFinite(v) && v > 0 && k.length < 12) out.mastery[k] = Math.min(999, Math.floor(v));
      });
    }
    if (d.od && typeof d.od === 'object') {
      out.od = { stress: Math.max(0, Math.min(100, +d.od.stress || 0)), on: false };
    }
    out.runSec = Math.max(0, +d.runSec || 0);
    if (Array.isArray(d.prodHist)) {
      /* v3.7 — 정지 시간(d)과 등급 누적(a/b/c)도 보존해 새로고침 후에도 OEE 창(window)이 깨지지 않게 */
      out.prodHist = d.prodHist.filter(function (h) { return h && isFinite(+h.p) && isFinite(+h.m); }).slice(-30).map(function (h) {
        return {
          p: Math.max(0, Math.round(+h.p)), m: Math.max(0, Math.round(+h.m)), t: Math.max(0, Math.round(+h.t || 0)),
          d: Math.max(0, Math.round(+h.d || 0)), a: Math.max(0, Math.round(+h.a || 0)),
          b: Math.max(0, Math.round(+h.b || 0)), c: Math.max(0, Math.round(+h.c || 0))
        };
      });
    }
    /* v3.11 — 로봇 이력은 숫자 필드만 재구성 */
    if (d.robotHist && typeof d.robotHist === 'object') {
      var rhS = { collisions: 0, waits: 0, cycles: 0, teaches: 0, lastCollision: -1, lastTeach: -1 };
      ['collisions', 'waits', 'cycles', 'teaches'].forEach(function (k) {
        var v = +d.robotHist[k];
        rhS[k] = isFinite(v) && v > 0 ? Math.min(999999, Math.round(v)) : 0;
      });
      ['lastCollision', 'lastTeach'].forEach(function (k) {
        var v2 = +d.robotHist[k];
        rhS[k] = isFinite(v2) && v2 >= 0 ? Math.min(99999, v2) : -1;
      });
      out.robotHist = rhS;
    }
    if (d.daily && typeof d.daily === 'object' && typeof d.daily.kind === 'string') {
      /* v3.11 — 오늘의 미션 문자열은 저장소가 아니라 DAILY_DEFS 정의값만 사용(임의 HTML 주입 차단) */
      var ddef = null;
      for (var di = 0; di < DAILY_DEFS.length; di++) if (DAILY_DEFS[di].kind === d.daily.kind) { ddef = DAILY_DEFS[di]; break; }
      if (ddef && /^\d{4}-\d{2}-\d{2}$/.test(String(d.daily.date || ''))) {
        out.daily = {
          date: String(d.daily.date), kind: ddef.kind, name: ddef.name, ico: ddef.ico,
          target: ddef.target, unit: ddef.unit,
          prog: Math.max(0, Math.min(ddef.target, Math.round(+d.daily.prog || 0))), done: !!d.daily.done,
          reward: ddef.reward, bonus: Math.max(0, Math.round(+d.daily.bonus || 0))
        };
      }
    }
    out.streak = Math.max(0, Math.round(+d.streak || 0));
    out.lastDaily = typeof d.lastDaily === 'string' ? d.lastDaily : '';
    /* v3.6 — 사기·초물검사·자동연마·조례·5S 감사·도감·번개수주 */
    out.morale = isFinite(+d.morale) ? Math.max(0, Math.min(100, +d.morale)) : 55;
    if (Array.isArray(d.moodlets)) {
      out.moodlets = d.moodlets.filter(function (m) { return m && typeof m.id === 'string'; }).slice(-5).map(function (m) {
        return {
          id: String(m.id).slice(0, 24), label: String(m.label || '').slice(0, 40), ico: String(m.ico || '•').slice(0, 4),
          val: Math.max(-20, Math.min(20, Math.round(+m.val || 0))),
          t: Math.max(0, +m.t || 0), dur: Math.max(1, Math.min(900, +m.dur || 120))
        };
      });
    }
    out.spcDie = DIES[d.spcDie] ? d.spcDie : out.die;
    /* 금형이 바뀐 세이브면 이전 금형 SPC 샘플은 버린다 */
    if (out.spcDie !== out.die) { out.spc = []; out.spcDie = out.die; }
    out.firstOff = Math.max(0, Math.min(5, Math.round(+d.firstOff || 0)));
    out.autoPolish = !!d.autoPolish;
    out.ordinance = (typeof d.ordinance === 'string' && ORD_BY_ID[d.ordinance]) ? d.ordinance : null;
    if (d.lastAudit && typeof d.lastAudit === 'object') {
      out.lastAudit = {
        n: Math.max(0, Math.round(+d.lastAudit.n || 0)), score: Math.max(0, Math.min(100, Math.round(+d.lastAudit.score || 0))),
        grade: ['S', 'A', 'B', 'C'].indexOf(d.lastAudit.grade) >= 0 ? d.lastAudit.grade : 'C',
        reward: Math.round(+d.lastAudit.reward || 0), wear: Math.max(0, Math.round(+d.lastAudit.wear || 0)),
        life: Math.max(0, Math.round(+d.lastAudit.life || 0)), rework: Math.max(0, Math.round(+d.lastAudit.rework || 0)),
        ts: Math.max(0, +d.lastAudit.ts || 0)
      };
    }
    if (Array.isArray(d.codex)) {
      /* v3.11 — 유효한 미션 id만, 중복 제거(중복 id로 도감 28종·칭호를 조작하지 못하게) */
      var mids = {}, seenC = {}; MISSIONS.forEach(function (m) { mids[m.id] = 1; });
      out.codex = d.codex.filter(function (x) {
        if (typeof x !== 'string' || !mids[x] || seenC[x]) return false;
        seenC[x] = 1; return true;
      });
    }
    if (d.flash && typeof d.flash === 'object' && DIES[d.flash.die]) {
      out.flash = {
        die: d.flash.die, qty: Math.max(1, Math.min(20, Math.round(+d.flash.qty || 1))),
        prog: Math.max(0, Math.round(+d.flash.prog || 0)), left: Math.max(0, +d.flash.left || 0),
        dur: Math.max(1, +d.flash.dur || FLASH_SEC), reward: Math.max(0, Math.round(+d.flash.reward || 0)),
        ext: !!d.flash.ext
      };
    }
    out.shiftAlarmSolved = Math.max(0, Math.round(+d.shiftAlarmSolved || 0));
    /* v3.7 */
    out.contractLv = Math.max(0, Math.min(CONTRACT_MAX, Math.round(+d.contractLv || 0)));
    out.peakKw = Math.max(0, Math.min(999, +d.peakKw || 0));
    out.breaker = Math.max(0, Math.min(BREAKER_SEC, +d.breaker || 0));
    out.overT = Math.max(0, Math.min(OVER_TRIP_SEC, +d.overT || 0));
    out.overWarned = false;
    out.flashStreak = Math.max(0, Math.min(8, Math.round(+d.flashStreak || 0)));
    out.welfare = Math.max(0, Math.min(3, Math.round(+d.welfare || 0)));
    out.brand = isFinite(+d.brand) ? Math.max(0, Math.min(100, +d.brand)) : 60;
    out.reworkData = Math.max(0, Math.round(+d.reworkData || 0));
    out.spcAlert = typeof d.spcAlert === 'string' ? d.spcAlert.slice(0, 32) : '';
    if (d.bundle && typeof d.bundle === 'object') {
      out.bundle = {
        doorA: Math.max(0, Math.round(+d.bundle.doorA || 0)), hood: Math.max(0, Math.round(+d.bundle.hood || 0)),
        fender: Math.max(0, Math.round(+d.bundle.fender || 0)), roof: Math.max(0, Math.round(+d.bundle.roof || 0)),
        bodies: Math.max(0, Math.round(+d.bundle.bodies || 0)),
        claimed: Array.isArray(d.bundle.claimed) ? d.bundle.claimed.filter(function (x) { return typeof x === 'string'; }) : []
      };
    }
    if (d.sponsor && typeof d.sponsor === 'object' && typeof d.sponsor.id === 'string') {
      var spDef = null;
      for (var si = 0; si < SPONSORS.length; si++) if (SPONSORS[si].id === d.sponsor.id) { spDef = SPONSORS[si]; break; }
      if (spDef) out.sponsor = { id: spDef.id, done: !!d.sponsor.done };
    }
    out.shiftFlashDone = Math.max(0, Math.round(+d.shiftFlashDone || 0));
    out.shiftAlarmFail = Math.max(0, Math.round(+d.shiftAlarmFail || 0));
    out.alarmTimer = Math.max(0, Math.min(120, +d.alarmTimer || 0));
    /* v3.8 — alarmGap이 없는 v3.6 이전 세이브는 기본값을 넣지 않는다(부팅 시 syncAlarmGap이 계산한
       야간·난이도·사기 보정 간격을 34초가 덮어쓰지 않도록). 저장된 값이 있으면 그대로 복원한다. */
    if (d.alarmGap != null && isFinite(+d.alarmGap) && +d.alarmGap >= 14) out.alarmGap = Math.max(14, Math.min(64, +d.alarmGap));
    if (d.manualCd != null && isFinite(+d.manualCd)) out.manualCd = Math.max(0, Math.min(60, +d.manualCd));
    if (d.alarmCooldown != null && isFinite(+d.alarmCooldown)) out.alarmCooldown = Math.max(0, Math.min(60, +d.alarmCooldown));
    /* v3.8 — 수요응답·심야 자동운전·작업조·견학·ESS·명예 특허·도감 마일스톤·자동 수주 */
    out.dr = !!d.dr;
    out.nightAuto = !!d.nightAuto;
    if (d.teams && typeof d.teams === 'object') {
      out.teams = {
        day: Math.max(0, Math.min(999, Math.round(+d.teams.day || 0))),
        night: Math.max(0, Math.min(999, Math.round(+d.teams.night || 0)))
      };
    }
    out.tour = !!d.tour;
    out.tourN = Math.max(0, Math.min(9999, Math.round(+d.tourN || 0)));
    out.essLv = Math.max(0, Math.min(2, Math.round(+d.essLv || 0)));
    out.essUse = Math.max(0, Math.min(2, Math.round(+d.essUse || 0)));
    out.honorPat = Math.max(0, Math.min(HONOR_PAT_MAX, Math.round(+d.honorPat || 0)));
    if (Array.isArray(d.codexMile)) {
      out.codexMile = d.codexMile.filter(function (n) {
        var ok = false;
        for (var ci = 0; ci < CODEX_MILES.length; ci++) if (CODEX_MILES[ci].n === +n) ok = true;
        return ok;
      }).map(function (n) { return +n; });
    }
    out.autoOrder = !!d.autoOrder;
    /* v3.9 — 교대 시작 시점 예약 스냅샷(구세이브에는 없으므로 현재 설정값으로 보정) */
    if (d.shift && typeof d.shift === 'object' && typeof d.shift.dr === 'boolean') out.shift.dr = !!d.shift.dr; else out.shift.dr = !!out.dr;
    if (d.shift && typeof d.shift === 'object' && typeof d.shift.nightAuto === 'boolean') out.shift.nightAuto = !!d.shift.nightAuto; else out.shift.nightAuto = !!out.nightAuto;
    if (d.shift && typeof d.shift === 'object' && typeof d.shift.tour === 'boolean') out.shift.tour = !!d.shift.tour; else out.shift.tour = !!out.tour;
    /* v3.9 — 스크랩 싱크·쿠폰 · 현장 반장 · 기술 연구 · 공장 방송 · 사내보 · 다음 시황 · 홍보 · 대출 */
    out.sink = { pts: 0, coupons: 0, pat: 0 };
    if (d.sink && typeof d.sink === 'object') {
      out.sink.pts = Math.max(0, Math.min(9999999, Math.round(+d.sink.pts || 0)));
      out.sink.coupons = Math.max(0, Math.min(9999, Math.round(+d.sink.coupons || 0)));
      out.sink.pat = Math.max(0, Math.min(SINK_PAT_MAX, Math.round(+d.sink.pat || 0)));
    }
    out.mgr = (typeof d.mgr === 'string' && MG_BY_ID[d.mgr]) ? d.mgr : null;
    out.research = { pts: 0, done: [] };
    if (d.research && typeof d.research === 'object') {
      out.research.pts = Math.max(0, Math.min(999999, Math.round(+d.research.pts || 0)));
      if (Array.isArray(d.research.done)) {
        var seenR = {};
        out.research.done = d.research.done.filter(function (id) {
          if (typeof id !== 'string' || !RES_BY_ID[id] || seenR[id]) return false;
          seenR[id] = 1; return true;
        });
      }
    }
    if (Array.isArray(d.feed)) {
      out.feed = d.feed.filter(function (f) { return f && typeof f === 'object'; }).slice(-12).map(function (f) {
        return { ico: String(f.ico || '📣').slice(0, 4), msg: String(f.msg || '').slice(0, 90), likes: Math.max(0, Math.min(999, Math.round(+f.likes || 0))), t: Math.max(0, Math.round(+f.t || 0)) };
      });
    }
    if (d.news && typeof d.news === 'object' && NEWS_BY_ID[d.news.id]) {
      out.news = { n: Math.max(1, Math.min(9999, Math.round(+d.news.n || 1))), id: d.news.id, adj: !!d.news.adj, shift: Math.max(0, Math.round(+d.news.shift || 0)) };
    }
    if (d.nextMarket && DIES[d.nextMarket.die] && isFinite(+d.nextMarket.mul)) {
      out.nextMarket = { die: d.nextMarket.die, mul: Math.max(1, Math.min(1.6, +d.nextMarket.mul)) };
    }
    out.camp = Math.max(0, Math.min(CAMP_MAX, Math.round(+d.camp || 0)));
    if (d.loan && typeof d.loan === 'object' && +d.loan.left > 0) {
      /* v3.11 — 대출 2종(단기·설비 확장)·선상환 크레딧(prepaid) 검증 */
      var lnKind = (d.loan.kind === 'long') ? 'long' : 'short';
      var lnDef = LOAN_TYPES[lnKind];
      out.loan = {
        kind: lnKind,
        left: Math.max(1, Math.min(lnDef.shifts, Math.round(+d.loan.left || 1))),
        per: Math.max(0, Math.min(600000, Math.round(+d.loan.per || lnDef.per))),
        prin: Math.max(1, Math.min(400000, Math.round(+d.loan.prin || lnDef.prin))),
        extra: Math.max(0, Math.min(LOAN_OVERDUE_MAX, Math.round(+d.loan.extra || 0))),
        prepaid: Math.max(0, Math.min(lnDef.amt, Math.round(+d.loan.prepaid || 0)))
      };
      if (out.loan.per < out.loan.prin) out.loan.per = out.loan.prin;
    }
    /* v3.10 — 반장 육성 · 칭호 · 사내보 조정 횟수 · 번개 연장 · 알람 부스트 · 재점검 잠금 */
    out.mgrXp = {};
    if (d.mgrXp && typeof d.mgrXp === 'object') {
      MGRS.forEach(function (m) { var x = +d.mgrXp[m.id]; if (isFinite(x) && x > 0) out.mgrXp[m.id] = Math.min(999, Math.round(x)); });
    }
    if (Array.isArray(d.titles)) {
      out.titles = d.titles.filter(function (t) { return typeof t === 'string' && TITLES.indexOf(t) >= 0; }).filter(function (t, i, a) { return a.indexOf(t) === i; }).slice(0, TITLES.length);
    }
    if (d.newsAdj && typeof d.newsAdj === 'object' && typeof d.newsAdj.key === 'string') {
      out.newsAdj = { key: d.newsAdj.key.slice(0, 12), n: Math.max(0, Math.min(9, Math.round(+d.newsAdj.n || 0))) };
    }
    out.flashExt = Math.max(0, Math.min(SINK_EXT_MAX, Math.round(+d.flashExt || 0)));
    out.alarmBoost = Math.max(0, Math.min(ALARM_BOOST_MAX, Math.round(+d.alarmBoost || 0)));
    /* v3.11 — 신용 등급·사내보 버프/열정 경영·대표 칭호·리롤/즉시완료 쿠폰·SPC 스트릭·명예 기부 */
    out.credit = isFinite(+d.credit) ? Math.max(0, Math.min(100, Math.round(+d.credit))) : CREDIT_INIT;
    out.overdueN = Math.max(0, Math.min(99, Math.round(+d.overdueN || 0)));
    out.newsBuff = null;
    if (d.newsBuff && typeof d.newsBuff === 'string' && NEWS_BUFF[d.newsBuff]) out.newsBuff = d.newsBuff;
    out.newsBackN = Math.max(0, Math.min(9, Math.round(+d.newsBackN || 0)));
    out.passion = Math.max(0, Math.min(6, Math.round(+d.passion || 0)));
    out.heroTitle = (typeof d.heroTitle === 'string' && TITLES.indexOf(d.heroTitle) >= 0 && out.titles.indexOf(d.heroTitle) >= 0) ? d.heroTitle : null;
    out.rerollCoupons = Math.max(0, Math.min(REROLL_MAX, Math.round(+d.rerollCoupons || 0)));
    out.flashAuto = Math.max(0, Math.min(FLASHGO_MAX, Math.round(+d.flashAuto || 0)));
    out.perkRerolled = !!d.perkRerolled;
    out.spcStreak = Math.max(0, Math.min(SPC_STREAK_MAX, Math.round(+d.spcStreak || 0)));
    out.honorDon = Math.max(0, Math.min(99999, Math.round(+d.honorDon || 0)));
    out.retryLeft = Math.max(0, Math.min(20, +d.retryLeft || 0));
    if (d.pendingAlarm && typeof d.pendingAlarm === 'object' && typeof d.pendingAlarm.id === 'string' && typeof d.pendingAlarm.key === 'string') {
      var pm = null;
      for (var pi = 0; pi < MISSIONS.length; pi++) if (MISSIONS[pi].id === d.pendingAlarm.id) { pm = MISSIONS[pi]; break; }
      if (pm) out.pendingAlarm = { id: pm.id, key: String(d.pendingAlarm.key), clock: Math.max(0, +d.pendingAlarm.clock || 0), forced: !!d.pendingAlarm.forced };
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
    /* v3.9 — 공장 초기화 시에도 사용자의 화면·소리 설정(저사양 모드·볼륨·진동·자동줌)은 보존 */
    var keepCfg = { sound: S.sound, vol: S.vol, haptic: S.haptic, autozoom: S.autozoom, gfx: S.gfx };
    try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(OLD_KEY); } catch (e) { }
    S = freshState();
    Object.keys(keepCfg).forEach(function (k) { S[k] = keepCfg[k]; });
    histAcc = 0; reworkT = 0; retryUntil = 0;
    curMission = null; missionCell = null; alarmQueue = [];
    spcPending = 0; spcMissionT = -999;
    if (retryT) { clearInterval(retryT); retryT = null; }
    toastQ.length = 0; toastUntil = 0;
    el.mission.hidden = true; el.alarmBar.hidden = true;
    if (el.dieBar) el.dieBar.hidden = true;
    if (sf) { sf.clearAlarm(); if (sf.setAlarmCode) sf.setAlarmCode(''); sf.setDieChange(false); sf.setConfig({ powerCut: false }); }
    pressStopOn = false;
    if (sf && sf.setWarn) sf.setWarn('P:press', false);
    alarmTimer = 0; alarmGap = 34; cooldownReset();
    /* v3.8 — 초기화 뒤에도 일시정지·배속이 남으면 새 공장이 멈춘 채 시작한다 → 재생 상태 초기화 */
    resetPlayback();
    applyCfg();
    /* v3.9 — 보존한 소리 설정을 버튼 UI에도 다시 반영 */
    if (el.btnSound) {
      var sIcon = el.btnSound.querySelector('span');
      if (sIcon) sIcon.textContent = S.sound ? '🔊' : '🔇';
      el.btnSound.classList.toggle('off', !S.sound);
    }
    if (el.settings) syncSettings();
    startShift(1);
    syncHud();
    save();
    toast('공장을 초기화했습니다 · 프레스 단품 라인부터', 'warn');
    closeShop();
  }
  function cooldownReset() { alarmCooldown = 8; manualCd = 0; }
  function resetPlayback() {
    paused = false;
    gameSpeed = 1;
    if (sf) { sf.setPaused(false); sf.setSpeed(1); }
    if (el.btnSpeed) {
      var sp = el.btnSpeed.querySelector('span'); if (sp) sp.textContent = '1x';
      el.btnSpeed.classList.remove('on');
    }
    if (el.btnPause) {
      el.btnPause.classList.remove('on');
      var sp2 = el.btnPause.querySelector('span'); if (sp2) sp2.textContent = '⏸';
    }
    if (el.pauseTxt) el.pauseTxt.textContent = '정지';
    if (started && S.sound) ambient(true);
  }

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
    /* v3.6 — 금형 수명 소진·연마 중 프레스 정지 상태를 3D 와 비콘에 동기화 */
    var wornNow = isDieWorn() || (S.dieT > 0 && S.dieTask === 'polish');
    if (wornNow !== pressStopOn) {
      pressStopOn = wornNow;
      if (sf && sf.setConfig) sf.setConfig({ pressStop: wornNow });
      if (sf && sf.setWarn) sf.setWarn('P:press', wornNow);
    }
    var moneyTxt = won(S.money);
    setText(el.uiMoney, moneyTxt);
    /* 자릿수가 길어지면 수익 칩과 겹치지 않게 글자를 줄인다 */
    if (el.uiMoney) el.uiMoney.style.fontSize = moneyTxt.length > 12 ? '16px' : moneyTxt.length > 9 ? '18.5px' : '';
    setText(el.uiParts, String(S.parts));
    setText(el.uiBodies, String(S.bodies));
    rateCache = rates();
    setText(el.uiPerSec, wonShort(rateCache.total));
    /* v3.7 — 콤보 피버: 콤보 ×5부터 단가 보너스 */
    setText(el.uiCombo, '콤보 ×' + S.combo + (S.combo >= 5 ? ' 🔥+' + Math.round((feverMul() - 1) * 100) + '%' : ''));
    el.uiCombo.className = 'pill' + (S.combo >= 5 ? ' combo fever' : (S.combo > 1 ? ' combo' : ' ghost'));
    var p = phaseOf();
    setText(el.uiPhase, p.n + '단계 · ' + p.name);
    /* v3.11 — 대표 칭호 HUD 표시(War Thunder · Dueling Nexus Titles): 장착한 대표 칭호를 상단에 보여준다 */
    if (el.uiTitle) {
      var ht = heroTitleNow();
      if (ht) {
        el.uiTitle.hidden = false;
        setText(el.uiTitle, '🏷 ' + ht);
        el.uiTitle.title = '대표 칭호 · 리포트 공장 등급에서 변경';
      } else el.uiTitle.hidden = true;
    }
    var st = document.getElementById('uiStatus');
    var pill = document.getElementById('uiStatusPill');
    if (perkOpen) {
      setText(st, '교대 특성 선택');
      if (pill) pill.className = 'pill combo';
    } else if (paused) {
      setText(st, '일시정지');
      if (pill) pill.className = 'pill combo';
    } else if (curMission) {
      setText(st, '알람 정지');
      if (pill) pill.className = 'pill alarm';
    } else if ((S.breaker || 0) > 0) {
      setText(st, '전력 차단 · 차단기 ' + Math.ceil(S.breaker) + 's');
      if (pill) pill.className = 'pill alarm';
    } else if (S.dieT > 0) {
      setText(st, S.dieTask === 'polish' ? '금형 연마 중' : '금형 교체');
      if (pill) pill.className = 'pill combo';
    } else if (isDieWorn()) {
      setText(st, '금형 연마 필요');
      if (pill) pill.className = 'pill alarm';
    } else {
      setText(st, '정상 가동');
      if (pill) pill.className = 'pill';
    }
    if (el.shopMoney) setText(el.shopMoney, '보유 ' + won(S.money));
    var afford = affordableCount();
    var repN = reportActionsCount();
    setText(el.dockHint, afford > 0 ? '살 수 있는 것 ' + afford + (repN > 0 ? ' · 리포트 ' + repN : '') : (repN > 0 ? '리포트에서 받을 것 ' + repN : '자금을 모으세요'));
    if (curMission) {
      if (!curMission.done) setText(el.mReward, won(missionReward()));
      setText(el.mLoss, '정지 손실 ' + wonShort(laneRate()) + '/초');
    }
    /* 금형 · 수주 · 마모 · 재작업 */
    var dd = dieDef();
    var oo = S.order;
    if (el.uiDie) {
      var lp = Math.round(lifeOfCurrent() * 100);
      if (oo && oo.die !== S.die) {
        var odName = (DIES[oo.die] || DIES.door).name.replace(' 아우터', '');
        /* 좁은 화면에서는 칩이 두 줄로 늘어나지 않게 짧게 */
        setText(el.uiDie, window.innerWidth < 430 ? '수주 ' + odName : '수주 ' + odName + ' · 금형 교체');
        el.uiDie.className = 'pill ghost order-miss';
        el.uiDie.title = '수주 차종은 ' + odName + ' · 금형을 교체해야 수량에 잡힙니다';
      } else if (lp >= 100) {
        setText(el.uiDie, '금형 ' + dd.name.replace(' 아우터', '') + ' 연마');
        el.uiDie.className = 'pill ghost wear';
        el.uiDie.title = '타발 수명 소진 · 상점 4번 정비에서 연마하세요';
      } else if (lp >= 65) {
        setText(el.uiDie, '금형 ' + dd.name.replace(' 아우터', '') + ' ' + lp + '%');
        el.uiDie.className = 'pill ghost wear';
        el.uiDie.title = '타발 수명 ' + lp + '% · ' + Math.ceil(dieLifeMax(S.die) - dieLifeStrokes(S.die)) + '타 남음';
      } else {
        setText(el.uiDie, '금형 ' + dd.name.replace(' 아우터', ''));
        el.uiDie.className = 'pill ghost';
        el.uiDie.title = '타발 수명 ' + lp + '% · ' + dieLifeStrokes(S.die) + '/' + dieLifeMax(S.die) + '타';
      }
    }
    var wm = wearMax();
    if (el.uiWear) {
      if (wm >= 65) {
        el.uiWear.hidden = false;
        setText(el.uiWear, '정비 필요 ' + Math.round(wm) + '%');
        el.uiWear.className = 'pill ghost wear';
      } else if (S.rework.q >= 6) {
        el.uiWear.hidden = false;
        setText(el.uiWear, '재작업 적재 ' + S.rework.q);
        el.uiWear.className = 'pill ghost wear';
      } else el.uiWear.hidden = true;
    }
    /* v3.7 — 계약전력 초과 · 차단기 상태 칩 */
    if (el.uiPower) {
      if ((S.breaker || 0) > 0) {
        el.uiPower.hidden = false;
        setText(el.uiPower, '⚡ 차단기 트립 ' + Math.ceil(S.breaker) + 's');
        el.uiPower.className = 'pill ghost wear';
      } else if (powerOverKw() > 0) {
        el.uiPower.hidden = false;
        setText(el.uiPower, '⚡ 계약 초과 +' + powerOverKw() + 'kW ' + Math.min(OVER_TRIP_SEC, Math.floor(S.overT || 0)) + '/' + OVER_TRIP_SEC + 's');
        el.uiPower.className = 'pill ghost wear';
      } else el.uiPower.hidden = true;
    }
    /* 교대 진행 — 수주 수량 기준 */
    if (el.shiftName) {
      var sh = S.shift;
      var hp = !!curMission || S.dieT > 0 || paused || isDieWorn();
      setText(el.shiftName, (hp ? '⏸ ' : '') + '교대 ' + sh.n + ' · ' + (sh.night ? '야간' : '주간'));
      setText(el.shiftIco, sh.night ? '🌙' : '☀️');
      var doneN = oo ? (sh.match || 0) : sh.prod;
      var goalN = oo ? oo.qty : sh.goal;
      setText(el.shiftTxt, doneN + ' / ' + goalN + ' · ' + Math.max(0, Math.ceil(sh.left)) + 's');
      el.shiftBar.style.width = Math.max(1, Math.min(100, (doneN / Math.max(1, goalN)) * 100)).toFixed(1) + '%';
      el.shiftBar.classList.toggle('ok', doneN >= goalN);
      el.shiftStrip.classList.toggle('night', !!sh.night);
    }
    /* 금형 교체·연마 진행 — 알람 배너와 같은 높이(HUD 아래)에 두어 토스트·독과 겹치지 않게 */
    if (el.dieBar) {
      if (S.dieT > 0) {
        var wasHidden = el.dieBar.hidden;
        el.dieBar.hidden = false;
        var hudEl = document.getElementById('hud');
        el.dieBar.style.top = Math.max(96, (hudEl ? hudEl.offsetHeight : 0) + 4) + 'px';
        var polish = S.dieTask === 'polish';
        setText(el.dieTitle, polish ? '금형 연마 중' : '금형 교체 중');
        setText(el.dieTxt, polish ? dieDef().name + ' · 타발 수명 복원' : dieDef().name + ' 장착 중');
        if (el.dieIco) setText(el.dieIco, polish ? '🧰' : '🔧');
        el.dieFill.style.width = (100 - (S.dieT / (S.dieTMax || dieSwapSec())) * 100).toFixed(1) + '%';
        if (wasHidden) layoutAlarm();
      } else el.dieBar.hidden = true;
    }
    /* v3.6 — 번개 수주 배지 (알람·금형 작업 중에는 숨기고 타이머도 멈춘다) */
    if (el.flashBar) {
      var fl = (S.flash && !curMission && S.dieT <= 0 && (S.breaker || 0) <= 0) ? S.flash : null;
      if (fl) {
        el.flashBar.hidden = false;
        var hudF = document.getElementById('hud');
        el.flashBar.style.top = Math.max(96, (hudF ? hudF.offsetHeight : 0) + 4) + 'px';
        var fStr = S.flashStreak || 0;
        var fMul = 1 + 0.25 * Math.min(4, fStr);
        setText(el.flashTitle, '⚡ 번개 수주' + (fStr > 0 ? ' · 연속 ×' + fStr : '') + ' · ' + (DIES[fl.die] || DIES.door).name.replace(' 아우터', '').replace(' 패널', ''));
        setText(el.flashTxt, fl.prog + '/' + fl.qty + 'EA · ' + Math.max(0, Math.ceil(fl.left)) + 's · +' + wonShort(Math.round(fl.reward * fMul)));
        if (el.flashFill) el.flashFill.style.width = Math.max(0, Math.min(100, fl.prog / Math.max(1, fl.qty) * 100)).toFixed(0) + '%';
      } else el.flashBar.hidden = true;
    }
    /* v3.4 — 오버드라이브 스트레스 미터 */
    if (el.btnOD) {
      var od = S.od || { stress: 0, on: false };
      if (el.odFill) el.odFill.style.width = Math.round(od.stress) + '%';
      if (el.odPct) setText(el.odPct, Math.round(od.stress) + '%');
      el.btnOD.classList.toggle('on', !!od.on);
      el.btnOD.classList.toggle('lock', !od.on && od.stress >= 60);
    }
    if (started) ensureDaily();
    updateQuest();
    achCheck();
    if (manualCd > 0) setText(el.alarmBtnTxt, Math.ceil(manualCd) + 's');
    else setText(el.alarmBtnTxt, '돌발');
  }
  function layoutAlarm() {
    if (!el.alarmBar || !document.getElementById('hud')) return;
    var h = document.getElementById('hud').offsetHeight;
    el.alarmBar.style.top = Math.max(96, h + 4) + 'px';
    if (el.flashBar) el.flashBar.style.top = Math.max(96, h + 4) + 'px';
    /* 좁은 화면에서 HUD가 높아지면 인포뷰 범례도 그 아래로 내린다 */
    if (el.infoLegend) el.infoLegend.style.top = Math.max(96, h + 6) + 'px';
  }

  /* ───────────────────────────── 다음 목표 ───────────────────────────── */
  var QUESTS = [
    { id: 'hem', title: '헴밍·조립 셀 증설', desc: '판넬 플랜지를 접어 붙여 어셈블리로 납품', price: PRICE.hem, done: function () { return S.lines.hem; }, bonus: 80000 },
    { id: 'pweld', title: '스폿 용접 셀 증설', desc: '어셈블리 용접으로 단가 상승', price: PRICE.pweld, done: function () { return S.lines.pweld; }, bonus: 90000 },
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
  var questAction = 'shop', questRobot = null;
  function updateQuest() {
    /* v3.11 — 상태 전환 시 이전 ok 클래스가 남지 않게 먼저 정리 */
    el.questBar.classList.remove('ok');
    /* v3.7 — 차단기 트립 · 계약전력 초과를 먼저 안내 */
    if ((S.breaker || 0) > 0) {
      questAction = 'power'; questRobot = null;
      setText(el.questTitle, '전력 과부하 · 차단기 트립');
      setText(el.questDesc, '계약전력 ' + contractKw() + 'kW 초과 · ' + Math.ceil(S.breaker) + '초 뒤 재투입 · 계약전력 증설');
      el.questBar.style.width = '100%';
      el.questBar.classList.add('bad');
      setText(el.questGo, '🔌 증설');
      return;
    }
    /* v3.5 — 금형 수명이 끝나 프레스가 서 있으면 연마를 가장 먼저 안내 */
    if (isDieWorn()) {
      questAction = 'polish'; questRobot = null;
      setText(el.questTitle, '금형 연마 필요 · ' + dieDef().name);
      setText(el.questDesc, '타발 수명 소진 · 프레스 정지 · ' + wonShort(polishCost(S.die)) + ' 연마로 재가동');
      el.questBar.style.width = '100%';
      el.questBar.classList.add('bad');
      setText(el.questGo, '🧰 정비');
      return;
    }
    el.questBar.classList.remove('bad');
    /* v3.4 — 생산을 막고 있는 로봇이 있으면 증설보다 티칭·AUTO를 먼저 안내 */
    var rs = (sf && sf.robots) ? sf.robots() : [];
    var blocked = null;
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i];
      if (!(r.mode === 'AUTO' && r.running && r.servo)) { blocked = r; break; }
    }
    if (blocked) {
      questAction = 'teach'; questRobot = blocked.id;
      var teach = !blocked.ready;
      setText(el.questTitle, (teach ? '로봇 티칭 필요 · ' : '로봇 AUTO 필요 · ') + blocked.label);
      setText(el.questDesc, teach ? '공정을 막고 있습니다 · 펜던트로 조그·포인트 저장 후 AUTO 생산' : '저장된 프로그램으로 AUTO 생산을 시작하세요');
      el.questBar.style.width = '100%';
      el.questBar.classList.remove('ok');
      setText(el.questGo, '🎛 티칭');
      return;
    }
    questAction = 'shop'; questRobot = null;
    var q = nextQuest();
    if (!q) {
      setText(el.questTitle, '전 공정 완성!');
      setText(el.questDesc, '로봇 튜닝·예지보전으로 수익을 더 키워보세요');
      el.questBar.style.width = '100%';
      setText(el.questGo, '관리');
      return;
    }
    var pr = S.money / q.price;
    var eta = '';
    if (pr < 1 && rateCache.total > 1) {
      var sec = (q.price - S.money) / rateCache.total;
      eta = sec < 90 ? ' · 약 ' + Math.ceil(sec) + '초' : sec < 5400 ? ' · 약 ' + Math.ceil(sec / 60) + '분' : ' · 약 ' + (sec / 3600).toFixed(1) + '시간';
    }
    setText(el.questTitle, '다음: ' + q.title);
    setText(el.questDesc, q.desc + ' · ' + wonShort(q.price) + (pr >= 1 ? ' · 지금 가능' : eta));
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
      var sum = 0;
      got.forEach(function (g) { sum += g.bonus; });
      var q = got[got.length - 1];
      setTimeout(function () {
        toast(got.length > 1 ? '목표 ' + got.length + '개 완료 (+' + wonShort(sum) + ')' : '단계 완료 · ' + q.title + ' (+' + wonShort(q.bonus) + ')', 'good', 3200);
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
      lineB: S.lines.lineB, taktMul: effectiveTaktMul(), pressMul: pressTaktMul(),
      die: S.die, dieStop: S.dieT > 0 && S.dieTask !== 'polish',
      /* v3.6 — 연마 중(수명 100% 미만에서 시작한 연마 포함)에도 프레스는 선다 */
      pressStop: isDieWorn() || (S.dieT > 0 && S.dieTask === 'polish'), autozoom: S.autozoom,
      /* v3.7 — 계약전력 초과 차단기 트립 시 전 라인 정지 */
      powerCut: (S.breaker || 0) > 0,
      mastery: masteryMap()
    });
    if (sf.setWarn) sf.setWarn('P:press', isDieWorn() || (S.dieT > 0 && S.dieTask === 'polish'));
    applyGfx();
    syncLaneCtl();
    window.__GAME = S;   /* 디버그·검증 참조가 상태 재할당(초기화·인증) 뒤에도 최신을 보게 */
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
      /* v3.8 — SPC 전용 미션은 관리도 규칙 감지로만 발생한다 */
      if (m.special) return false;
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
    var r = laneRates();
    rateCache = rates();
    if (!missionCell) return rateCache.total;
    return r.bodyOne ? (missionCell.lane === 'P' ? r.part : r.bodyOne) : r.part;
  }
  function missionReward() {
    if (!curMission) return 0;
    var decay = 1 - 0.35 * Math.min(1, alarmClock / 90);
    var comboMul = 1 + 0.15 * (S.combo - 1);
    var maintMul = 1 + 0.12 * S.maint;
    var forcedMul = forcedMission ? 0.6 : 1;
    var mul = 1;
    if (hasPerk('alarm')) mul *= 1.25;
    if (S.ordinance === 'safety') mul *= 1.15;
    if (rankIdx() >= 3) mul *= 1.05;   /* v3.7 — 4급 공장 혜택: 알람 보상 +5% */
    mul *= teamAlarmMul();             /* v3.8 — 작업조 숙련도 알람 보상 */
    if (hasSynergy('safety')) mul *= 1.10;   /* v3.8 — 안전 시너지 */
    if (hasMgr('safety')) mul *= 1 + 0.12 * mgrPow('safety');   /* v3.9 — 안전반장 (v3.10 — 레벨별 강화) */
    if (hasSynergy('mgra')) mul *= 1.08;     /* v3.10 — 안전반장 × 안전 조례 */
    if (hasSynergy('lv4a')) mul *= 1.15;     /* v3.11 — 안전반장 Lv.4 승급 × 신속 대응 특성 */
    /* v3.11 — SPC 전용 미션 규칙별 난도 보상 배율 · 연속 해결 스트릭(+10%/연속, 최대 +50%) */
    if (curMission.special) mul *= spcRuleMul(curMission.id) * spcStreakMul();
    if (hasPassion()) mul *= 1 - NEWS_PASSION_ALARM;   /* 열정 경영 패널티: 알람 보상 −8% */
    if ((S.alarmBoost || 0) > 0) mul *= 1 + ALARM_BOOST;   /* v3.10 — 알람 부스트 쿠폰 */
    return Math.round(curMission.reward * decay * comboMul * maintMul * forcedMul * mul);
  }

  function beginAlarm(pick, force) {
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
    el.alarmCode.textContent = pick.mission.code + ' · 라인 정지' +
      (alarmQueue.length ? ' · 대기 ' + alarmQueue.length : '');
    el.alarmBar.hidden = false;
    showMission();
    syncHud();
    layoutAlarm();
    save();
  }

  function triggerAlarm(force) {
    if (!started) return;
    /* v3.7 — 금형 교체·연마 중에는 알람이 라인 정지와 겹치지 않게 열지 않는다 */
    if (S.dieT > 0 && !curMission) return;
    if (curMission) {
      /* B라인까지 있으면 두 번째 알람을 대기줄에 세워 둔다 (동시 대응) */
      if (!force && S.lines.lineB && alarmQueue.length < 2) {
        var q = pickAlarm();
        if (q) {
          alarmQueue.push(q);
          el.alarmCode.textContent = curMission.code + ' · 라인 정지 · 대기 ' + alarmQueue.length;
          toast('알람 대기 ' + alarmQueue.length + '건 · 지금 조치를 먼저 끝내세요', 'warn', 2800);
          sfx('alarm');
        }
      }
      return;
    }
    if (!force && alarmCooldown > 0) return;
    var pick = pickAlarm();
    if (!pick) return;
    beginAlarm(pick, force);
  }

  function showMission() {
    if (!curMission) return;
    if (el.mDecay) el.mDecay.style.width = '100%';
    if (el.mDecayTxt) setText(el.mDecayTxt, '100%');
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
      if (el.mLater) el.mLater.hidden = false;
    }
    /* v3.9 — 오답 5초 재점검 잠금(retryUntil)을 모달을 다시 열어도 우회하지 못하게 유지한다 */
    renderOpts();
    if (!m.done && performance.now() < retryUntil) lockMissionOpts();
    el.mission.hidden = false;
    el.missionCard.scrollTop = 0;
  }

  function startRetryTicker() {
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
  function lockMissionOpts() {
    var all = el.mOpts.querySelectorAll('.opt');
    for (var i = 0; i < all.length; i++) { all[i].classList.add('dim'); all[i].disabled = true; }
    el.mResult.hidden = false;
    el.mResult.className = 'm-result';
    el.mResult.innerHTML = '<b>재점검 대기</b><br>오답 조치 이후 5초가 지나야 다시 조치할 수 있습니다.';
    startRetryTicker();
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
    /* v3.9 — 재점검 카운트다운이 성공 결과를 덮지 않게 선택 즉시 중지 */
    if (retryT) { clearInterval(retryT); retryT = null; }
    var all = el.mOpts.querySelectorAll('.opt');
    for (var i = 0; i < all.length; i++) { all[i].classList.add('dim'); all[i].disabled = true; }

    if (opt.ok) {
      btn.classList.remove('dim'); btn.classList.add('ok');
      var reward = missionReward();
      var spcRuleUsed = m.special ? spcRuleMul(m.id) : 1;
      var spcStreakUsed = m.special ? (S.spcStreak || 0) : 0;
      var boostUsed = (S.alarmBoost || 0) > 0;   /* v3.10 — 알람 부스트 쿠폰 */
      if (boostUsed) S.alarmBoost--;
      S.money = Math.min(MAX_MONEY, S.money + reward);
      S.combo = Math.min(9, S.combo + 1);
      S.bestCombo = Math.max(S.bestCombo, S.combo);
      S.alarmSolved++;
      S.shiftAlarmSolved = (S.shiftAlarmSolved || 0) + 1;
      addMorale(4, 'alarm_ok', '알람 신속 조치', '🛠️', 120);
      var codexNew = S.codex.indexOf(m.id) < 0;
      if (codexNew) { S.codex.push(m.id); checkCodexMile(); }
      m.done = true;
      el.mResult.hidden = false;
      el.mResult.className = 'm-result good';
      el.mResult.innerHTML = '<b>조치 완료 — 라인 복구</b><br>' + opt.why +
        '<br><br><b>보상 ' + won(reward) + '</b> · 콤보 ×' + S.combo +
        (boostUsed ? ' · 🛠️ 알람 부스트 +' + Math.round(ALARM_BOOST * 100) + '% (남은 ' + (S.alarmBoost || 0) + ')' : '') +
        (S.maint ? ' · 예지보전 +' + Math.round(0.12 * S.maint * 100) + '%' : '') +
        (m.special ? '<br>📐 SPC 규칙 보상 ×' + spcRuleUsed.toFixed(2) + ' · 연속 성공 스트릭 ×' + spcStreakUsed + ' (+' + Math.round(spcStreakUsed * SPC_STREAK_STEP * 100) + '%)' : '') +
        (codexNew ? '<br>📕 알람 코드 도감 신규 등록 · ' + m.code.split(' · ')[0] + ' (' + S.codex.length + '/' + MISSIONS.length + ')' : '');
      el.mClose.hidden = false;
      el.mClose.textContent = '라인 재가동';
      if (el.mLater) el.mLater.hidden = true;
      pop('+' + won(reward), 50, 44, true);
      sfx('ok');
      vibrate(24);
      dailyAdd('alarm', 1);
      weekAdd('alarms', 1);
      resAdd(1);   /* v3.9 — 알람 조치 완료 연구 포인트 */
      /* v3.11 — SPC 전용 미션 연속 해결 스트릭(성공 +1 · 최대 5 · 오답 시 0) */
      if (m.special) S.spcStreak = Math.min(SPC_STREAK_MAX, (S.spcStreak || 0) + 1);
      feedAdd('🛠️', (m.code || '알람') + ' 조치 완료 · 콤보 ×' + S.combo + (m.special ? ' · SPC 연속 ' + S.spcStreak : ''), 1 + S.combo);
    } else {
      btn.classList.remove('dim'); btn.classList.add('no');
      var broke = S.combo > 1;
      if (hasPerk('combo') && S.combo > 1) { S.combo = S.combo - 1; broke = false; }
      else S.combo = 1;
      S.alarmFailed++;
      S.shiftAlarmFail = (S.shiftAlarmFail || 0) + 1;
      addMorale(-3, 'alarm_fail', '조치 실패', '⚠️', 120);
      var spcBroke = false;
      if (m.special && (S.spcStreak || 0) > 0) { spcBroke = true; S.spcStreak = 0; }
      feedAdd('🚨', (m.code || '알람') + ' 조치 실패 · 재점검 대기' + (spcBroke ? ' · SPC 연속 리셋' : ''), 1);
      el.mResult.hidden = false;
      el.mResult.className = 'm-result bad';
      el.mResult.innerHTML = '<b>조치 실패 — 재점검</b><br>' + opt.why +
        '<br><br>5초 뒤 다시 조치할 수 있습니다.' +
        (spcBroke ? '<br><span class="combo-lost">📐 SPC 연속 성공 스트릭이 초기화되었습니다</span>' : '') +
        (broke ? '<br><span class="combo-lost">콤보가 초기화되었습니다</span>' : (hasPerk('combo') && S.combo > 0 ? '<br><span class="combo-lost">콤보 보험 · 콤보 ×' + S.combo + ' 유지</span>' : ''));
      retryUntil = performance.now() + 5000;
      el.mClose.hidden = true;
      sfx('fail');
      vibrate(60);
      startRetryTicker();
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
    /* v3.6 — 다음 알람 간격도 사기·조례를 반영한다.
       v3.7 — 야간 근무(설비 점검 여유 감소 ×0.86)도 같이 반영해 교대 중 풀린 뒤에도 유지 */
    var nextGap = (32 + 9 * S.maint + Math.random() * 12) * gapMul();
    alarmGap = Math.max(14, Math.min(64, nextGap));
    alarmCooldown = 6;
    flash();
    toast('라인 재가동 · 콤보 ×' + S.combo, 'good');
    syncHud();
    save();
    /* 대기 중인 알람이 있으면 잠시 뒤 순서대로 올린다 */
    if (alarmQueue.length) {
      var nq = alarmQueue.shift();
      setTimeout(function () {
        if (!started || curMission) return;
        beginAlarm(nq, false);
      }, 1100);
    }
  }

  /* ───────────────────── v2.2 : 금형 · 품질 · 소모품 ───────────────────── */
  function changeDie(id) {
    if (!DIES[id] || !S.dies[id]) return;
    if (S.die === id) { toast('이미 ' + DIES[id].name + ' 금형이 물려 있습니다', '', 1600); return; }
    /* v3.5 — 알람이 살아 있는 동안 금형을 바꾸면 라인이 두 번 서고, 현장에서도 금지다 */
    if (curMission && !curMission.done) { toast('알람을 먼저 조치한 뒤 금형을 교체할 수 있습니다', 'warn', 2400); return; }
    if (S.dieT > 0) { toast('금형 작업이 끝난 뒤 바꿀 수 있습니다', 'warn', 1800); return; }
    S.die = id;
    S.dieT = dieSwapSec();
    S.dieTMax = S.dieT;
    S.dieTask = 'change';
    if (S.shift) S.shift.swaps = (S.shift.swaps || 0) + 1;   /* v3.10 — 무교체 주간 도전 판정 */
    /* v3.6 — 금형을 바꿔도 콤보를 깎지 않고 대기 알람도 유지한다.
       금형이 바뀌면 판넬이 달라지므로 SPC 샘플은 새 금형으로 다시 모은다.
       v3.7 — 샘플이 비어 있어도 spcDie를 새 금형으로 갱신(새 샘플이 이전 금형으로 오인되지 않게) */
    S.spc = []; S.spcDie = id; S.spcAlert = '';
    if (sf) { sf.setDieChange(true); if (sf.resetCycle) sf.resetCycle('P'); }
    if (el.dieBar) { el.dieBar.hidden = false; if (el.dieTxt) el.dieTxt.textContent = DIES[id].name + ' 장착 중'; }
    applyCfg();
    sfx('buy'); vibrate(24);
    renderShop(); syncHud(); save();
  }

  /* v3.5 — 금형 연마. 수명을 0으로 되돌리고 프레스를 POLISH_SEC 동안 세운다.
     자금이 모자라면 무상 긴급 연마(다운타임 2배)로 막힘을 막는다. */
  function startPolish(auto) {
    var d = S.die;
    if (S.dieT > 0) return false;
    if (curMission && !curMission.done) return false;
    var cost = polishCost(d);
    if (auto) cost = Math.round(cost * 1.15);   /* 예약 자동화 수수료 +15% */
    var free = S.money < cost;
    if (free) cost = 0;
    var pSec = polishSec();
    S.money = Math.max(0, S.money - cost);
    S.dieT = free ? Math.round(pSec * 2 * 10) / 10 : pSec;
    S.dieTMax = S.dieT;
    S.dieTask = 'polish';
    if (sf) { sf.setDieChange(true); if (sf.resetCycle) sf.resetCycle('P'); }
    var msg = free ? '🧰 자금 부족 · 무상 긴급 연마 (다운타임 2배)' :
      (auto ? '🧰 자동 연마 시작 (수명 95% 또는 SPC 이상 · 수수료 +15%) · ' + won(cost) + ' · ' + pSec + '초 정지' :
        '🧰 금형 연마 시작 · ' + won(cost) + ' · ' + pSec + '초 정지');
    toast(msg, free ? 'warn' : (auto ? '' : 'good'), 3000);
    sfx('clank');
    if (auto) { if (el.shop && !el.shop.hidden) renderShop(); }
    syncHud(); save();
    return true;
  }
  function buyPolish() {
    var d = S.die;
    if (S.dieT > 0) { toast('금형 작업이 끝난 뒤 연마할 수 있습니다', 'warn', 1800); return; }
    if (curMission && !curMission.done) { toast('알람을 먼저 조치하세요', 'warn', 2200); return; }
    if (dieLifePct(d) < 0.15) { toast('아직 연마할 필요가 없습니다 · 수명 85%부터 권장합니다', '', 2400); return; }
    startPolish(false);
    renderShop();
  }

  function buyDie(id) {
    var d = DIES[id];
    if (!d) return;
    if (!S.dies[id]) {
      if (S.money < d.price) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
      S.money -= d.price;
      S.dies[id] = true;
      toast(d.name + ' 금형 구매 · 창고에 보관했습니다', 'good', 2600);
    }
    changeDie(id);
  }

  /* v3.7 — 금형 폐기·새 금형 구매: 연마 이력(polish)을 0으로 되돌려 연마비 상승을 리셋한다.
     현재 장착 중인 금형이면 교체 다운타임(SMED)을 치르고 새 금형으로 바꿔 문다. */
  function buyRebuy(id) {
    var d = DIES[id];
    if (!d || !S.dies[id]) return;
    if (((S.polish && S.polish[id]) || 0) < REBUY_MIN_POLISH) { toast('연마 ' + REBUY_MIN_POLISH + '회 누적부터 새 금형으로 교체할 수 있습니다', '', 2200); return; }
    if (S.dieT > 0) { toast('금형 작업이 끝난 뒤 교체할 수 있습니다', 'warn', 1800); return; }
    if (curMission && !curMission.done) { toast('알람을 먼저 조치하세요', 'warn', 2200); return; }
    var cost = rebuyCost(id);
    if (S.money < cost) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
    S.money -= cost;
    if (!S.polish) S.polish = {};
    S.polish[id] = 0;
    if (!S.dieLife) S.dieLife = {};
    S.dieLife[id] = 0;
    var mounted = S.die === id;
    if (mounted) {
      S.dieT = dieSwapSec(); S.dieTMax = S.dieT; S.dieTask = 'change';
      if (S.shift) S.shift.swaps = (S.shift.swaps || 0) + 1;   /* v3.10 — 새 금형 장착도 교체 1회로 센다 */
      S.spc = []; S.spcDie = id; S.spcAlert = '';
      if (sf) { sf.setDieChange(true); if (sf.resetCycle) sf.resetCycle('P'); }
    }
    if (el.dieBar) { el.dieBar.hidden = false; if (el.dieTxt) el.dieTxt.textContent = d.name + ' 새 금형 장착 중'; }
    applyCfg();
    toast('🔁 ' + d.name + ' 새 금형 구매 · 연마 이력 초기화' + (mounted ? ' · 장착 ' + dieSwapSec() + '초' : '') + ' (−' + won(cost) + ')', 'good', 3200);
    sfx('buy'); vibrate(18);
    renderShop(); syncHud(); save();
  }

  function addWear(n) {
    var k = 1 / (1 + 0.35 * S.maint);
    if (hasPerk('care')) n *= 0.6;
    if (S.od && S.od.on) n *= 2.2;
    if (S.ordinance === 'quality') n *= 1.12;
    if (hasSynergy('care')) n *= 0.9;    /* v3.8 — 정비 시너지 */
    if (hasMgr('maint')) n *= Math.max(0.5, 1 - 0.15 * mgrPow('maint'));   /* v3.9 — 정비반장 (v3.10 — 레벨별 강화) */
    if (hasRes('r_maint')) n *= 0.90;    /* v3.9 — 예방정비 프로토콜 */
    if (hasSynergy('mgrm')) n *= 0.95;   /* v3.10 — 정비반장 × 안전 조례 */
    if (hasSynergy('lv4m')) n *= 0.90;   /* v3.11 — 정비반장 Lv.4 승급 × 예방 정비 특성 */
    S.wear.press = Math.min(100, (S.wear.press || 0) + n * 0.7 * k);
    if (S.lines.hem) S.wear.hem = Math.min(100, S.wear.hem + n * 0.85 * k);
    if (S.lines.pweld) S.wear.pweld = Math.min(100, S.wear.pweld + n * 1.05 * k);
    if (S.lines.biw && S.lines.sealer) S.wear.sealer = Math.min(100, S.wear.sealer + n * 0.8 * k);
  }
  function kitCost() { return 120000 + 80000 * S.maint; }
  function buyKit() {
    var p = kitCost();
    if (wearMax() < 15) { toast('아직 정비할 곳이 없습니다 · 마모 15%부터 정비할 수 있습니다', '', 2400); return; }
    if (S.money < p) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
    S.money -= p;
    S.wear.press = S.wear.hem = S.wear.pweld = S.wear.sealer = 0;
    toast('정비 완료 · 프레스 금형 세척 · 스폿 팁 드레싱 · 실러 노즐 교체', 'good', 3000);
    sfx('ok'); vibrate(16);
    renderShop(); syncHud(); save();
  }

  /* ───────────────────── v2.2 : 교대(주간/야간) ───────────────────── */
  /* ─────────────── v3.3 수주(납품 계약) · v3.4 수주 보드 ───────────────
     교대마다 “차종 + 수량 + 납기”가 붙은 수주를 3건 발행하고, 그중 하나를 고른다.
     수주 차종과 다른 금형으로 찍은 단품은 판매는 되지만 수량에 잡히지 않는다
     → 금형 교체 12초와의 거래. */
  function orderCycleFor(die) {
    var d = DIES[die] || DIES.door;
    var baseCyc = Math.max(2.5, Math.min(15, sf ? sf.partCycle() : 4.9));
    var cur = dieDef();
    return Math.max(2.5, Math.min(20, baseCyc * (d.cycle / (cur.cycle || 1))));
  }
  function orderBaseQty(die, n) {
    var night = n % 2 === 0;
    var cyc = orderCycleFor(die);
    /* 0.72 — 첫 교대는 첫 유닛 충전(약 28초) 때문에 실생산이 이론보다 적다.
       목표를 이론값의 72%로 잡아 첫 수주부터 달성 가능하게 한다. */
    return Math.max(4, Math.min(500, Math.round((SHIFT_LEN / cyc) * 0.72 * (night ? 1.10 : 1))));
  }
  function makeOrderKind(die, kind, n) {
    var k = OFFER_KINDS[kind] || OFFER_KINDS.std;
    var qty = Math.max(2, Math.min(600, Math.round(orderBaseQty(die, n) * k.qtyMul)));
    var pay = Math.round(partValueFor(die) * qty * k.payMul * repMul());
    return {
      die: die, kind: OFFER_KINDS[kind] ? kind : 'std', qty: qty, pay: pay, fine: Math.round(pay * k.fineMul),
      qmin: k.qmin, qbonus: k.qbonus
    };
  }
  function makeOrder(n) { return makeOrderKind(S.die || 'door', 'std', n); }
  /* v3.4 — 교대마다 시장 시황(차종 수요 변동)을 뽑는다 */
  function rollMarket(n) {
    var pool = ownedDies();
    var die = pool[Math.floor(Math.random() * pool.length)] || 'door';
    var muls = [1.20, 1.25, 1.30];
    return { die: die, mul: muls[Math.floor(Math.random() * muls.length)] };
  }
  /* v3.4 — 수주 보드: 표준/긴급/대량 3건 */
  function makeOffers(n) {
    var pool = ownedDies().slice();
    var nOff = hasRes('r_sales') ? 4 : 3;   /* v3.9 — 직접 영업 연구: 수주 1건 추가 */
    var kinds = (nOff >= 4) ? ['std', 'rush', 'bulk', 'rush'] : ['std', 'rush', 'bulk'];
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    for (var k = kinds.length - 1; k > 0; k--) { var j2 = Math.floor(Math.random() * (k + 1)); var t2 = kinds[k]; kinds[k] = kinds[j2]; kinds[j2] = t2; }
    var out = [];
    for (var o = 0; o < nOff; o++) {
      var die = pool[o % pool.length] || S.die || 'door';
      /* 시황 차종이 있으면 한 건은 그 차종으로 몰아준다 */
      if (o === 0 && S.market && ownedDies().indexOf(S.market.die) >= 0 && Math.random() < 0.7) die = S.market.die;
      out.push(makeOrderKind(die, kinds[o], n));
    }
    /* v3.6 — 특급(VIP) 수주: 교대 1회 이상 지나면 30% 확률로 한 건을 대체 */
    if ((S.shifts || 0) >= 1 && Math.random() < 0.30) {
      var vi = -1;
      for (var q = 0; q < out.length; q++) if (out[q].kind === 'std') { vi = q; break; }
      if (vi < 0) vi = Math.floor(Math.random() * out.length);
      var vdie = (S.market && ownedDies().indexOf(S.market.die) >= 0 && Math.random() < 0.5) ? S.market.die : out[vi].die;
      if (DIES[vdie] && S.dies[vdie]) out[vi] = makeOrderKind(vdie, 'vip', n);
    }
    return out;
  }
  /* v3.8 — 자동 수주 선택: 현재 금형과 맞는 수주 우선, 그 안에서 성공 보수가 가장 큰 건 */
  function pickBestOffer(offers) {
    if (!offers || !offers.length) return null;
    var best = null, bestScore = -1;
    offers.forEach(function (o) {
      var score = (o.pay || 0) + (o.die === S.die ? 1e9 : 0);
      if (score > bestScore) { bestScore = score; best = o; }
    });
    return best;
  }
  /* v3.7 — 알람 간격 배율: 난이도 적응(±)·사기(±12.5%)·조례·야간 근무(×0.86)를 한 곳에서 계산.
     예전엔 야간 ×0.86이 startShift에만 있어 알람을 해결하거나 새로고침하면 야간 페널티가 사라졌다. */
  function gapMul() {
    var m = 1 + (50 - (S.morale == null ? 55 : S.morale)) * 0.0025;
    if (S.ordinance === 'safety') m *= 1.10;
    if (S.ordinance === 'night' && !(S.shift && S.shift.night)) m *= 0.92;
    if (S.shift && S.shift.night && S.maint < 3) m *= 0.86;
    if (hasMgr('safety')) m *= 1 + 0.06 * mgrPow('safety');   /* v3.9 — 안전반장 (v3.10 — 레벨별) */
    if (hasNewsBuff('safety')) m *= 1.08;   /* v3.11 — 사내보 무재해 호평: 다음 교대 알람 간격 +8% */
    m *= maintGapMul();                  /* v3.9 — 유지보수율 75% 미만 고장 위험 */
    return m;
  }
  function syncAlarmGap() {
    /* v3.3 — RimWorld식 난이도 적응: 잘 풀면 알람이 잦아지고, 못 풀면 숨을 고른다 */
    var gap = Math.max(20, Math.min(48, 34 - (S.diff || 0) * 2.2)) * gapMul();
    alarmGap = Math.max(14, Math.min(64, gap));
  }
  function startShift(n, noToast) {
    var night = n % 2 === 0;
    /* v3.4 — 교대마다 시황과 수주 보드를 새로 발행한다.
       먼저 새 교대(주/야간)를 확정해야 수주 보수 계산에 지난 교대의 야간 수당이 섞이지 않는다.
       v3.9 — 수요 응답·심야 자동운전·견학 예약은 교대 시작 시점 값으로 고정한다(교대 막판 토글로
       정산을 소급해 받거나 회피하지 못하게). 견학 예약(S.tour)은 다음 교대 1회만 적용하고 소모한다. */
    S.shift = { n: n, night: night, left: SHIFT_LEN, goal: 1, prod: 0, match: 0,
      dr: !!S.dr, nightAuto: !!S.nightAuto, tour: !!S.tour, swaps: 0,
      mgrSwaps: 0, newsBuff: (S.newsBuff && NEWS_BUFF[S.newsBuff]) ? S.newsBuff : null };
    S.newsBuff = null;
    S.tour = false;
    S.shiftQa = { A: 0, B: 0, C: 0 };
    S.shiftAlarmSolved = 0;
    S.shiftFlashDone = 0;
    S.shiftAlarmFail = 0;
    S.powerKwh = 0;
    S.odSec = 0;
    S.peakKw = 0; S.overT = 0; S.overWarned = false;
    S.essUse = 0;   /* v3.8 — ESS 축전을 교대마다 충전 */
    if ((S.breaker || 0) > 0) { S.breaker = 0; if (sf) sf.setConfig({ powerCut: false }); }
    syncAlarmGap();
    /* v3.9 — 시장 시황을 한 교대 앞서 굴려 둔다(기술 연구 '시장 예측'으로 미리보기) */
    if (n <= 1 || !S.nextMarket || !DIES[S.nextMarket.die]) {
      S.market = rollMarket(n);
      S.nextMarket = rollMarket(n + 1);
    } else {
      S.market = { die: S.nextMarket.die, mul: S.nextMarket.mul };
      S.nextMarket = rollMarket(n + 1);
    }
    S.offers = makeOffers(n);
    /* v3.7 — 수주 객체를 복사해 offers[0]와의 별칭을 끊는다(특성 '목표 완화'에서 두 번 깎이던 버그) */
    S.order = Object.assign({}, S.offers[0]);
    /* v3.8 — 자동 수주 선택: 현재 금형에 맞는 수주 중 보수가 가장 큰 건 */
    if (S.autoOrder) { var pb = pickBestOffer(S.offers); if (pb) S.order = Object.assign({}, pb); }
    S.shift.goal = S.order.qty;
    /* v3.7 — 스폰서 보너스 미션 (Motorsport Manager 레이스 보너스 목표): 교대마다 65% 확률 */
    S.sponsor = null;
    if ((S.shifts || 0) >= 1 && Math.random() < SPONSOR_CHANCE) {
      var sd = SPONSORS[Math.floor(Math.random() * SPONSORS.length)];
      S.sponsor = { id: sd.id, done: false };
    }
    /* v3.6 — 번개 수주(시간제 사이드 오더): 교대마다 28% 확률 (v3.10 — 번개 연장 쿠폰 대기분 +12초) */
    S.flash = null;
    if ((S.shifts || 0) >= 1 && Math.random() < FLASH_CHANCE) {
      var fd = S.dies[S.die] ? S.die : 'door';
      var fq = 2 + Math.floor(Math.random() * 3);
      var fDur = FLASH_SEC, fExt = false;
      if ((S.flashExt || 0) > 0) { S.flashExt--; fDur += FLASH_EXT_SEC; fExt = true; }
      S.flash = { die: fd, qty: fq, prog: 0, left: fDur, dur: fDur, reward: Math.round(partValueFor(fd) * fq * 0.65), ext: fExt };
      /* v3.11 — 번개 즉시 완료 쿠폰(RCT Touch Tickets SKIP · Alterna Vvelt Skip Ticket): 다음 번개를 조건 없이 완료 */
      if ((S.flashAuto || 0) > 0) {
        S.flashAuto--;
        var faMul = 1 + 0.25 * Math.min(4, S.flashStreak || 0);
        var faPay = Math.round(S.flash.reward * faMul);
        var faName = (DIES[fd] || DIES.door).name.replace(' 아우터', '').replace(' 패널', '');
        S.flash = null;
        S.flashStreak = Math.min(8, (S.flashStreak || 0) + 1);
        S.shiftFlashDone = (S.shiftFlashDone || 0) + 1;
        S.money = Math.min(MAX_MONEY, S.money + faPay);
        setTimeout(function () { toast('🚀 번개 즉시 완료 쿠폰 · ' + faName + ' ' + fq + 'EA 완료 · 연속 ' + S.flashStreak + ' · +' + wonShort(faPay) + ' (남은 ' + S.flashAuto + ')', 'good', 3600); }, 800);
        feedAdd('⚡', '번개 수주 즉시 완료 쿠폰 · +' + wonShort(faPay), 4);
        sfx('ok');
      } else {
        (function (fl) {
          setTimeout(function () {
            if (S.flash === fl && !curMission) toast('⚡ 번개 수주 · ' + (DIES[fl.die] || DIES.door).name.replace(' 아우터', '').replace(' 패널', '') + ' ' + fl.qty + 'EA ' + Math.round(fl.dur) + '초 내 납품' + (fl.ext ? ' (+' + FLASH_EXT_SEC + '초 연장)' : '') + ' · +' + wonShort(fl.reward), 'good', 3600);
          }, 2000);
        })(S.flash);
      }
    }
    if (night) {
      setTimeout(function () { toast('야간 교대 시작 · 단가 +' + Math.round((nightMul() - 1) * 100) + '% · 설비 점검 여유 감소', 'warn', 3200); }, 800);
      addMorale(-1, 'night', '야간 근무', '🌙', 150);
    }
    if (!noToast) setTimeout(function () { shiftOrderToast(); }, night ? 3400 : 600);
    syncHud();
    save();
  }
  function shiftOrderToast() {
    var o = S.order;
    if (!o) return;
    var k = OFFER_KINDS[o.kind] || OFFER_KINDS.std;
    var match = S.die === o.die;
    toast('📋 수주 · ' + (DIES[o.die] || DIES.door).name + ' ' + o.qty + 'EA (' + k.tag + ') · 성공 보수 ' + wonShort(o.pay) +
      (match ? '' : ' · 금형 교체 필요'), match ? 'good' : 'warn', 3600);
    if (S.market) toast('📈 시장 시황 · ' + marketLabel() + ' 수요 · 📋 수주에서 차종 변경', 'good', 2800);
    if (S.sponsor) {
      var sp = sponsorDef();
      if (sp) toast('🤝 스폰서 보너스 미션 · ' + sp.name + ' — ' + sp.desc + ' (+' + wonShort(sp.reward) + ')', '', 3200);
    }
  }
  /* v3.7 — 스폰서 보너스 미션 */
  function sponsorDef() {
    if (!S.sponsor) return null;
    for (var i = 0; i < SPONSORS.length; i++) if (SPONSORS[i].id === S.sponsor.id) return SPONSORS[i];
    return null;
  }
  function sponsorOk(sp) {
    if (!sp) return false;
    var qq = S.shiftQa || { A: 0, B: 0, C: 0 };
    var qt = (qq.A || 0) + (qq.B || 0) + (qq.C || 0);
    var aShare = qt ? (qq.A || 0) / qt : 0;
    switch (sp.id) {
      case 'quality': return qt > 0 && aShare >= 0.80;
      case 'alarm': return (S.shiftAlarmSolved || 0) >= 2;
      case 'clean': return (S.shiftAlarmFail || 0) === 0;
      case 'flash': return (S.shiftFlashDone || 0) >= 1;
      case 'deliver': return !!(S.order && (S.shift.match || 0) >= S.order.qty);
      default: return false;
    }
  }
  /* v3.6 — 4교대마다 실시하는 5S 현장 감사 (정리·정돈·청소·청결·습관화).
     마모·금형 수명·재작업 적체·품질을 점수로 바꿔 보상/패널티를 준다. */
  function run5SAudit(delivered, qOk) {
    var wearPen = Math.max(0, wearMax() - 25) * 0.45;
    /* v3.9 — lifeOfCurrent()는 0~1 분수인데 70(퍼센트)과 비교해 감점이 항상 0이었다 → ×100 */
    var lifePen = Math.max(0, lifeOfCurrent() * 100 - 70) * 0.75;
    var rwPen = Math.min(30, (S.rework ? S.rework.q : 0) * 4);
    var qPen = (delivered && !qOk) ? 12 : 0;
    var score = Math.max(0, Math.min(100, Math.round(100 - wearPen - lifePen - rwPen - qPen)));
    var grade = score >= 90 ? 'S' : score >= 75 ? 'A' : score >= 60 ? 'B' : 'C';
    var reward = grade === 'S' ? 400000 : grade === 'A' ? 250000 : grade === 'B' ? 100000 : -150000;
    var au = {
      n: S.shifts, score: score, grade: grade, reward: reward,
      wear: Math.round(wearMax()), life: Math.round(lifeOfCurrent() * 100),
      rework: S.rework ? S.rework.q : 0, ts: Date.now()
    };
    S.lastAudit = au;
    addMorale(grade === 'S' ? 6 : grade === 'A' ? 3 : grade === 'C' ? -6 : 0,
      'audit_' + grade, '5S 감사 ' + grade + '등급', '🏅', 160);
    /* v3.7 — 5S 결과가 브랜드 품질에도 반영 */
    S.brand = Math.max(0, Math.min(100, (S.brand == null ? 60 : S.brand) + (grade === 'S' ? 0.8 : grade === 'A' ? 0.3 : grade === 'C' ? -1 : 0)));
    setTimeout(function () {
      toast('🏅 5S 현장 감사 ' + grade + ' · ' + score + '점 · ' + (reward >= 0 ? '+' : '−') + wonShort(Math.abs(reward)) +
        ' (마모 ' + au.wear + '% · 수명 ' + au.life + '% · 재작업 ' + au.rework + '건)', grade === 'C' ? 'bad' : 'good', 4200);
    }, 500);
    return au;
  }
  /* v3.9 — 공장 사내보(Anno 1800 Newspaper): 3교대마다 헤드라인 1건 · 부정 기사는 리포트에서 보도 조정 가능
     v3.10 — 기사 풀 8종 + 공장 상태 가중치(Game Dev Tycoon Random Events) · 보도 조정은 주당 2회 제한, 2회째 여론 역풍 */
  function issueNews() {
    var pick = pickNews();
    var n = Math.max(1, Math.floor((S.shifts || 0) / 3));
    S.news = { n: n, id: pick.id, adj: false, shift: S.shifts || 0 };
    var eff = pick.eff || {};
    if (eff.morale) addMorale(eff.morale, 'news', '사내보 · ' + pick.desc, '📰', 150);
    if (eff.brand) S.brand = Math.max(0, Math.min(100, (S.brand == null ? 60 : S.brand) + eff.brand));
    if (eff.res) resAdd(eff.res);   /* v3.11 — 기술 도입 호평: 연구 포인트 +3 즉시 */
    /* v3.11 — 호평 기사 다음 교대 버프(Anno 1800 긍정 기사 효과) */
    if (pick.buff && NEWS_BUFF[pick.buff]) S.newsBuff = pick.buff;
    feedAdd('📰', '사내보 제' + n + '호 · ' + pick.head, 3);
    setTimeout(function () { toast('📰 사내보 제' + n + '호 · ' + pick.head + ' (' + pick.desc + (pick.buff && NEWS_BUFF[pick.buff] ? ' · 다음 교대 버프: ' + NEWS_BUFF[pick.buff].desc : '') + ')', pick.tone === 'good' ? 'good' : 'warn', 4200); }, 4800);
    return pick;
  }
  function endShift() {
    var sh = S.shift;
    var match = Math.max(0, sh.match || 0);
    var o = S.order;
    var ratio = o && o.qty ? match / o.qty : (sh.goal ? sh.prod / sh.goal : 1);
    var delivered = !!o && ratio >= 1;
    var bonus = 0, fine = 0;
    var kk = o ? (OFFER_KINDS[o.kind] || OFFER_KINDS.std) : OFFER_KINDS.std;
    var qmin = o && o.qmin != null ? o.qmin : kk.qmin;
    var qbonusMul = o && o.qbonus != null ? o.qbonus : kk.qbonus;
    if (o) {
      if (delivered) bonus = Math.round(o.pay * (hasPerk('order') ? 1.25 : 1) * (rankIdx() >= 1 ? 1.03 : 1));
      else if (match < o.qty) fine = Math.min(Math.round(S.money), Math.round(o.fine * (1 - Math.min(1, ratio))));
    }
    /* v3.5 — 수주 품질 요건(A등급 비중). 납품했어도 품질 미달이면 고객 클레임이 붙는다. */
    var qq = S.shiftQa || { A: 0, B: 0, C: 0 };
    var qt = (qq.A || 0) + (qq.B || 0) + (qq.C || 0);
    var aShare = qt ? (qq.A || 0) / qt : 0;
    var qOk = !o || aShare >= qmin - 0.0001;
    var qbonus = 0, claim = 0;
    if (o && delivered) {
      if (qOk) qbonus = Math.round(o.pay * qbonusMul);
      else { claim = Math.round(o.pay * 0.10); S.claims = (S.claims || 0) + 1; S.qaFails = (S.qaFails || 0) + 1; }
    }
    /* v3.5 — 전력 요금 정산 (주간 최대부하 / 야간 경부하) */
    var kwh = Math.round((S.powerKwh || 0) * 10) / 10;
    var pRate = powerRate();
    var powerCost = Math.round(kwh * pRate);
    /* v3.7 — 최대수요(피크)가 계약전력을 넘으면 초과부가금 (한전 최대수요 계량 계열) */
    var cKw = contractKw();
    var peakKw = Math.max(0, Math.min(999, S.peakKw || 0));
    var excessKw = Math.max(0, peakKw - cKw);
    var excessCost = Math.round(excessKw * CONTRACT_EXCESS_PER_KW);
    /* v3.8 — ESS 축전 Lv.2: 초과부가금 −25% */
    if ((S.essLv || 0) >= 2 && excessCost > 0) excessCost = Math.round(excessCost * 0.75);
    /* v3.8 — 수요 응답(DR): 피크 ≤ 계약전력으로 교대를 마치고 납품했으면 계약전력×₩1,200 보너스,
       예약 중 초과가 났으면 위약금과 브랜드 하락 */
    var drBonus = 0, drPenalty = 0, drOk = false;
    if (sh.dr) {
      if (delivered && peakKw <= cKw) { drOk = true; drBonus = drReward(); }
      else if (excessKw > 0) { drPenalty = DR_PENALTY; S.brand = Math.max(0, (S.brand == null ? 60 : S.brand) - 0.3); }
    }
    /* v3.8 — 초과 납품 보너스: 수주 수량을 넘겨 납품한 만큼(최대 30%) 단가의 12% */
    var overQty = 0, overBonus = 0;
    if (delivered && o) {
      overQty = Math.min(Math.ceil((o.qty || 0) * OVERDELIVER_CAP), Math.max(0, match - (o.qty || 0)));
      if (overQty > 0) overBonus = Math.round(partValueFor(o.die) * overQty * OVERDELIVER_MUL);
    }
    /* v3.8 — 공장 견학(버즈): 납품·품질 충족·알람 오답 0회면 보너스와 브랜드 상승, 아니면 취소
       v3.9 — 견학 예약은 교대 시작 시점에 고정된 sh.tour 값으로 판정 */
    var tourTried = !!sh.tour, tourOk = false, tourPay = 0;
    if (tourTried) {
      tourOk = delivered && qOk && ((S.shiftAlarmFail || 0) === 0);
      if (tourOk) { tourPay = tourReward(); S.tourN = (S.tourN || 0) + 1; }
    }
    /* v3.9 — 홍보 캠페인(Game Dev Tycoon hype): 다음 교대 납품 보수 +10%/스택, 납품 시 브랜드 +1 */
    var campN = S.camp || 0, campBonus = 0;
    if (campN > 0) {
      if (delivered) { campBonus = Math.round(bonus * CAMP_MUL * campN); S.brand = Math.min(100, (S.brand == null ? 60 : S.brand) + 1); }
      S.camp = 0;
    }
    /* v3.9 — 단기 대출 상환(교대당 ₩220,000 · 5교대)
       v3.10 — 가용 자금이 부족하면 가진 만큼만 상환하고 연체료·신용 하락 (돈 없이 부채가 사라지던 탕감 차단)
       v3.11 — 대출 2종(단기·설비 확장)·선상환 크레딧(prepaid) 반영·신용 등급 증감 */
    var loanPay = 0, loanDone = false, loanOverdue = false, loanDue = 0;
    var preLoan = (S.money || 0) + bonus + qbonus + overBonus + drBonus + tourPay + campBonus - drPenalty - fine - claim - powerCost - excessCost;
    if (!S.loan || S.loan.left <= 0) {
      /* 무대출·상환 완료 교대: 신용 소폭 회복 */
      S.credit = Math.min(100, (S.credit == null ? CREDIT_INIT : S.credit) + CREDIT_ON_SHIFT);
    } else {
      var lnNow = S.loan, ltNow = loanDef(lnNow.kind);
      var perNow = lnNow.per || ltNow.per;
      var prinNow = lnNow.prin || ltNow.prin;
      var prepay = Math.max(0, lnNow.prepaid || 0);
      var baseDue = Math.min(perNow, Math.round(lnNow.left * perNow)) + (lnNow.extra || 0);
      loanDue = Math.max(0, baseDue - prepay);
      if (preLoan >= loanDue) {
        loanPay = loanDue; preLoan -= loanDue;
        var consumed = Math.min(prepay, baseDue);   /* 선상환 크레딧을 이번 회차에서 소진 */
        prepay -= consumed;
        lnNow.left--; lnNow.extra = 0;
        if (lnNow.left <= 0) {
          S.loan = null; loanDone = true;
          S.credit = Math.min(100, (S.credit == null ? CREDIT_INIT : S.credit) + CREDIT_ON_PAY + CREDIT_ON_DONE);
        } else {
          lnNow.prepaid = prepay;
          S.credit = Math.min(100, (S.credit == null ? CREDIT_INIT : S.credit) + CREDIT_ON_PAY);
        }
      } else {
        loanPay = Math.max(0, Math.floor(preLoan)); preLoan = 0;
        loanOverdue = true;
        /* v3.11 — 부분 상환액을 선상환 크레딧으로 적립(예전엔 원금·연체료 어디에도 안 남아 사라졌다) */
        lnNow.prepaid = Math.min(ltNow.amt, prepay + loanPay);
        lnNow.extra = Math.min(LOAN_OVERDUE_MAX, (lnNow.extra || 0) + LOAN_OVERDUE);
        S.credit = Math.max(0, (S.credit == null ? CREDIT_INIT : S.credit) + CREDIT_ON_OVERDUE);
        S.overdueN = Math.min(99, (S.overdueN || 0) + 1);
        S.brand = Math.max(0, (S.brand == null ? 60 : S.brand) - 1.5);
        addMorale(-3, 'loan_overdue', '대출 연체', '🏦', 150);
        /* 적립 크레딧이 남은 원금+연체료를 모두 덮으면 자동 완료 */
        if (lnNow.prepaid >= Math.round(lnNow.left * prinNow) + (lnNow.extra || 0)) {
          S.loan = null; loanDone = true;
        }
      }
    }
    /* v3.11 — 열정 경영 패널티 교대 차감 */
    if ((S.passion || 0) > 0) S.passion = Math.max(0, S.passion - 1);
    /* v3.9 — 교대가 끝나며 사라진 미완료 번개 수주는 연속 콤보를 끊는다 */
    if (S.flash && (S.flash.prog || 0) < S.flash.qty) {
      var lostStreak = S.flashStreak || 0;
      S.flashStreak = 0;
      if (lostStreak > 0) setTimeout(function () { toast('⚡ 번개 수주 미완료 · 연속 ' + lostStreak + ' 리셋', 'warn', 2600); }, 4700);
    }
    S.lastPower = {
      kwh: kwh, rate: pRate, cost: powerCost, night: !!sh.night, peak: peakKw, contract: cKw, excess: excessCost,
      drBonus: drBonus, drPenalty: drPenalty, essUse: S.essUse || 0
    };
    S.money = Math.min(MAX_MONEY, Math.max(0, preLoan));
    S.shifts++;
    if (sh.prod > S.shiftBest) S.shiftBest = sh.prod;
    var grade = ratio >= 1.15 ? 'S' : (ratio >= 1 ? 'A' : (ratio >= 0.75 ? 'B' : 'C'));
    if (grade === 'S') S.sGrades++;
    /* v3.4 — 납품 실적이 쌓이면 협력사 등급이 오르고 수주 보수가 5%씩 올라간다 */
    var oldTier = repTier();
    S.rep = Math.max(0, (S.rep || 0) + (delivered ? (grade === 'S' ? 3 : 2) : 0) - ((delivered && !qOk) ? 1 : 0));
    var newTier = repTier();
    S.diff = Math.max(-6, Math.min(6, (S.diff || 0) + (grade === 'S' ? 2 : grade === 'A' ? 1 : grade === 'B' ? -1 : -2)));
    /* v3.6 — 작업자 사기 갱신 + 4교대마다 5S 현장 감사 */
    if (delivered && qOk) addMorale(5, 'shift_ok', '수주 납품', '📦', 150);
    else if (delivered && !qOk) addMorale(-2, 'shift_qfail', '품질 미달', '📉', 150);
    else addMorale(-3, 'shift_miss', '납품 미달', '⏱️', 150);
    if (claim) addMorale(-6, 'claim', '고객 클레임', '📨', 180);
    /* v3.7 — 브랜드 품질(체감 품질): 납품 품질·클레임에 반응, 60을 향해 완만히 수렴 */
    if (delivered && qOk) S.brand = Math.min(100, (S.brand == null ? 60 : S.brand) + 0.5);
    else if (delivered && !qOk) S.brand = Math.max(0, (S.brand == null ? 60 : S.brand) - 0.6);
    else S.brand = Math.max(0, (S.brand == null ? 60 : S.brand) - 0.3);
    if (claim) S.brand = Math.max(0, (S.brand == null ? 60 : S.brand) - 3);
    /* v3.7 — 스폰서 보너스 미션 판정 */
    var sp = sponsorDef();
    var spOk = !!sp && sponsorOk(sp);
    var spReward = (sp && spOk) ? sp.reward : 0;
    if (S.sponsor && sp) S.sponsor.done = spOk;
    if (spReward) S.money = Math.min(MAX_MONEY, S.money + spReward);
    /* v3.8 — 공장 견학 결과 반영(성공: 브랜드 +2·사기 +2 / 실패: 브랜드 −1). 견학 보수는 위 정산에 포함 */
    if (tourOk) {
      S.brand = Math.min(100, (S.brand == null ? 60 : S.brand) + TOUR_BRAND);
      addMorale(2, 'tour', '공장 견학 성황', '🏭', 150);
    } else if (tourTried) {
      S.brand = Math.max(0, (S.brand == null ? 60 : S.brand) - 1);
    }
    /* v3.8 — 작업조(주간조/야간조) 경험치 */
    addTeamXp(2 + (delivered ? 2 : 0) + (qOk ? 1 : 0));
    var teamNow = { key: teamKey(), lv: teamLv(), xp: teamXp(teamKey()) };
    /* v3.10 — 현장 반장 육성: 임명 중인 반장이 교대를 마치면 XP(기본 1 · 납품 +1) → Lv.1~3(3/8/15) */
    var mgrNow = null;
    if (S.mgr && mgrUnlocked(S.mgr)) {
      if (!S.mgrXp || typeof S.mgrXp !== 'object') S.mgrXp = {};
      var mid0 = S.mgr, mLv0 = mgrLv(mid0);
      S.mgrXp[mid0] = Math.min(999, (S.mgrXp[mid0] || 0) + (delivered ? 2 : 1));
      var mLv1 = mgrLv(mid0);
      mgrNow = { id: mid0, lv: mLv1, xp: S.mgrXp[mid0] };
      if (mLv1 > mLv0) {
        toast('👷 ' + MG_BY_ID[mid0].name + ' Lv.' + mLv1 + ' · 효과 +' + Math.round(mLv1 * MGR_LV_STEP * 100) + '%', 'good', 3200);
        feedAdd('👷', MG_BY_ID[mid0].name + ' Lv.' + mLv1 + ' 달성', 5);
        if (sf) sf.setConfig({ taktMul: effectiveTaktMul(), pressMul: pressTaktMul() });
        syncAlarmGap();
      }
    }
    var audit = null;
    if (S.shifts % 4 === 0) {
      audit = run5SAudit(delivered, qOk);
      S.money = Math.min(MAX_MONEY, Math.max(0, S.money + audit.reward));
    }
    syncAlarmGap();
    /* v3.9 — 교대 완료 연구 포인트 · 공장 방송 · 사내보(3교대마다) · 주간 도전 */
    resAdd(delivered ? 3 : 2);
    feedAdd(delivered && qOk ? '📦' : (delivered ? '⚠️' : '⏱️'),
      '교대 ' + sh.n + ' 종료 · ' + (o ? (DIES[o.die] || DIES.door).name.replace(' 아우터', '') + ' ' + match + '/' + o.qty + ' · ' : '') + '평가 ' + grade + (delivered ? ' 납품' : ' 미달'),
      2 + Math.round((S.brand == null ? 60 : S.brand) / 20));
    if (S.shifts % 3 === 0) issueNews();
    var chNow = ensureWeek().ch;
    if (chNow && !chNow.done && CH_BY_ID[chNow.id]) {
      var chDef = CH_BY_ID[chNow.id], chOk = false;
      if (chDef.id === 'perfect') chOk = (S.shiftAlarmFail || 0) === 0;
      else if (chDef.id === 'quality') chOk = delivered && qOk && aShare >= 0.85;
      else if (chDef.id === 'power') chOk = excessKw === 0 && peakKw <= cKw;
      else if (chDef.id === 'nodie') chOk = delivered && (sh.swaps || 0) === 0;     /* v3.10 — 금형 교체 없이 납품 */
      else if (chDef.id === 'flash2') chOk = (S.shiftFlashDone || 0) >= 1;          /* v3.10 — 번개 수주 완료 교대 */
      if (chOk) {
        chNow.prog = Math.min(chDef.target, (chNow.prog || 0) + 1);
        if (chNow.prog >= chDef.target) {
          chNow.done = true;
          S.money = Math.min(MAX_MONEY, S.money + chDef.reward);
          if (chDef.title) grantTitle(chDef.title, true);   /* v3.10 — 도전 칭호 */
          (function (cd) {
            setTimeout(function () { toast('🎯 주간 도전 달성 · ' + cd.name + ' +' + wonShort(cd.reward) + (cd.title ? ' · 칭호 ' + cd.title : ''), 'good', 4000); feedAdd('🎯', '주간 도전 달성 · ' + cd.name, 8); }, 5200);
          })(chDef);
          sfx('ok');
        } else {
          (function (cd, pr) {
            setTimeout(function () { toast('🎯 주간 도전 진행 · ' + cd.name + ' ' + pr + '/' + cd.target, '', 2600); }, 5000);
          })(chDef, chNow.prog);
        }
      }
    }
    var line = '교대 ' + sh.n + ' 종료 · 수주 ' + (o ? (DIES[o.die] || DIES.door).name + ' ' : '') +
      match + '/' + (o ? o.qty : sh.goal) + ' · 평가 ' + grade;
    if (bonus) line += ' · 보수 +' + wonShort(bonus);
    else if (fine) line += ' · 위약금 −' + wonShort(fine);
    if (qbonus) line += ' · 품질 +' + wonShort(qbonus);
    if (claim) line += ' · 클레임 −' + wonShort(claim);
    if (powerCost) line += ' · 전력 −' + wonShort(powerCost);
    if (excessCost) line += ' · 초과부가금 −' + wonShort(excessCost);
    if (spReward) line += ' · 스폰서 +' + wonShort(spReward);
    if (overBonus) line += ' · 초과납품 ' + overQty + 'EA +' + wonShort(overBonus);
    if (drBonus) line += ' · 수요응답 +' + wonShort(drBonus);
    if (drPenalty) line += ' · DR 위약 −' + wonShort(drPenalty);
    if (tourPay) line += ' · 견학 +' + wonShort(tourPay);
    if (tourTried && !tourOk) line += ' · 견학 취소';
    if (campBonus) line += ' · 홍보 +' + wonShort(campBonus);
    if (loanPay) line += ' · 대출 상환 −' + wonShort(loanPay);
    if (loanOverdue) line += ' · 대출 연체 (연체료 +' + wonShort(LOAN_OVERDUE) + ')';
    /* v3.5 — 교대 인수인계 요약 (다음 교대 특성 모달 상단에 붙는다) */
    S.handover = {
      n: sh.n, night: !!sh.night, delivered: delivered, grade: grade,
      match: match, qty: o ? o.qty : sh.goal, die: o ? o.die : S.die,
      aShare: Math.round(aShare * 100), qmin: Math.round(qmin * 100), qOk: qOk,
      bonus: bonus, qbonus: qbonus, fine: fine, claim: claim, powerCost: powerCost,
      kwh: kwh, smed: S.smed || 0, life: Math.round(lifeOfCurrent() * 100),
      alarmSolved: S.shiftAlarmSolved || 0, audit: audit,
      /* v3.7 */ peakKw: peakKw, contractKw: cKw, excessCost: excessCost,
      sponsor: sp ? { id: sp.id, name: sp.name, ok: spOk, reward: spReward } : null,
      /* v3.8 */ overQty: overQty, overBonus: overBonus,
      dr: sh.dr ? { ok: drOk, bonus: drBonus, penalty: drPenalty } : null,
      tour: tourTried ? { ok: tourOk, pay: tourPay } : null,
      team: teamNow, essUse: S.essUse || 0,
      /* v3.9 */ campBonus: campBonus, loanPay: loanPay
      /* v3.10 */, loanOverdue: loanOverdue, loanDue: loanDue, mgr: mgrNow
    };
    dailyAdd('shift', 1);
    weekAdd('shifts', 1);
    /* 납품 교대는 출하 트럭이 도크로 들어온다 */
    if (sf && sf.dispatchTruck) { try { sf.dispatchTruck(delivered ? 'ship' : 'empty'); } catch (e) { } }
    toast(line, delivered && qOk ? 'good' : 'warn', 4200);
    if (delivered && !qOk) setTimeout(function () { toast('📉 품질 미달 · A등급 ' + Math.round(aShare * 100) + '% < 요건 ' + Math.round(qmin * 100) + '% · 클레임 −' + wonShort(claim), 'bad', 3800); }, 4400);
    if (excessCost) setTimeout(function () { toast('⚡ 계약전력 초과 · 최대수요 ' + peakKw + 'kW > ' + cKw + 'kW · 초과부가금 −' + wonShort(excessCost), 'bad', 3900); }, 3000);
    if (sp) setTimeout(function () { toast((spOk ? '🤝 스폰서 보너스 달성 · ' : '🤝 스폰서 미션 실패 · ') + sp.name + (spOk ? ' · +' + wonShort(sp.reward) : ''), spOk ? 'good' : 'warn', 3400); }, 3600);
    if (S.lastPower.drBonus) setTimeout(function () { toast('🤝 수요 응답 정산 · 피크 ' + peakKw + 'kW ≤ 계약 ' + cKw + 'kW · +' + wonShort(S.lastPower.drBonus), 'good', 3400); }, 3900);
    if (S.lastPower.drPenalty) setTimeout(function () { toast('🤝 수요 응답 위약 · 피크 ' + peakKw + 'kW > 계약 ' + cKw + 'kW · −' + wonShort(S.lastPower.drPenalty), 'bad', 3900); }, 3900);
    if (tourTried) setTimeout(function () { toast(tourOk ? '🏭 공장 견학 성황 · 브랜드 +' + TOUR_BRAND + ' · +' + wonShort(tourPay) : '🏭 공장 견학 취소 · 납품·품질·무오답 조건 미충족 · 브랜드 −1', tourOk ? 'good' : 'warn', 3600); }, 4100);
    if (newTier > oldTier) {
      setTimeout(function () { toast('🏅 협력사 등급 상승 · ' + repTitle() + ' (수주 보수 +' + Math.round(repMul() * 100 - 100) + '%)', 'good', 3600); }, 4300);
    }
    if (loanDone) setTimeout(function () { toast('🏦 대출 상환 완료 · 신용 등급 +' + CREDIT_ON_DONE, 'good', 3400); feedAdd('🏦', '대출 상환 완료', 4); }, 4900);
    if (loanOverdue) setTimeout(function () { toast('🏦 대출 연체 · 상환 ' + wonShort(loanPay) + '만 처리 · 연체료 +' + wonShort(LOAN_OVERDUE) + ' · 브랜드 −1.5 · 사기 −3', 'bad', 4200); feedAdd('🏦', '대출 연체 · 연체료 +' + wonShort(LOAN_OVERDUE), 1); }, 4600);
    sfx('shift');
    setTimeout(function () { sfx(delivered ? 'ok' : 'fail'); }, 260);
    S.perk = null;             /* 지난 교대 특성 소멸 */
    S.shiftQa = { A: 0, B: 0, C: 0 };
    S.powerKwh = 0; S.odSec = 0;
    startShift(sh.n + 1, true);
    syncHud();
    save();
    openPerkDraft();           /* v3.4 — 다음 교대에 적용할 특성 3택1 */
  }

  /* ───────────── v3.4 교대 보너스 특성 3택1 (Slay the Spire · What a Shift!) ───────────── */
  function openPerkDraft(fromSave) {
    if (!el.perk || !el.perkCards) return;
    var pick = [];
    if (fromSave && Array.isArray(S.perkDraft)) {
      pick = S.perkDraft.map(function (id) { return PERK_BY_ID[id]; }).filter(Boolean);
    }
    if (pick.length !== 3) {
      var pool = PERKS.slice();
      for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
      pick = pool.slice(0, 3);
      /* v3.5 — 선택 도중 새로고침해도 같은 3장이 다시 뜨도록 저장한다 */
      S.perkDraft = pick.map(function (p) { return p.id; });
      S.perkRerolled = false;   /* v3.11 — 새 교대 드래프트는 리롤 1회 가능 */
      save();
    }
    el.perkCards.innerHTML = '';
    pick.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'perk-item'; b.dataset.perk = p.id;
      b.innerHTML = '<span class="pi">' + p.ico + '</span><span class="pb"><b>' + p.name + '</b><span>' + p.desc + '</span></span>';
      b.addEventListener('click', function () { choosePerk(p.id); });
      el.perkCards.appendChild(b);
    });
    if (el.perkSub) setText(el.perkSub, '교대 ' + S.shift.n + ' · ' + (S.shift.night ? '야간' : '주간') + ' · 다음 교대에 적용할 특성 1개를 고르세요');
    /* v3.5 — 교대 인수인계 (지난 교대 정산 요약) */
    if (el.perkSum) {
      var ho = S.handover;
      if (ho) {
        /* v3.8 — 정산 요약에 초과납품·수요응답·견학·초과부과금까지 합쳐 순액으로 보여준다
           v3.9 — 스폰서 보너스·5S 감사 보상·홍보 캠페인·대출 상환도 포함 */
        var hoAdd = (ho.overBonus || 0) + (ho.dr && ho.dr.bonus ? ho.dr.bonus : 0) + (ho.tour && ho.tour.pay ? ho.tour.pay : 0) +
          (ho.campBonus || 0) + (ho.sponsor && ho.sponsor.ok ? (ho.sponsor.reward || 0) : 0) + (ho.audit ? (ho.audit.reward || 0) : 0);
        var hoSub = (ho.dr && ho.dr.penalty ? ho.dr.penalty : 0) + (ho.loanPay || 0);
        var hoNet = Math.max(0, (ho.bonus || 0) + (ho.qbonus || 0) + hoAdd - hoSub - (ho.fine || 0) - (ho.claim || 0));
        el.perkSum.innerHTML = '<div class="ps-row"><span>교대 ' + ho.n + ' · ' + (ho.night ? '야간' : '주간') + ' · ' + (DIES[ho.die] || DIES.door).name + '</span><em>' + ho.match + '/' + ho.qty + ' · ' + ho.grade + '</em></div>' +
          '<div class="ps-row"><span>품질 A ' + ho.aShare + '% (요건 ' + ho.qmin + '%)</span><em>' + (ho.qOk ? '충족' : '미달') + '</em></div>' +
          '<div class="ps-row"><span>정산</span><em>+' + wonShort(hoNet) + ' / 전력 −' + wonShort(ho.powerCost) + (ho.excessCost ? ' · 부가금 −' + wonShort(ho.excessCost) : '') + '</em></div>';
        el.perkSum.hidden = false;
      } else el.perkSum.hidden = true;
    }
    updatePerkRerollBtn();
    perkOpen = true;
    if (sf) sf.setPaused(true);
    el.perk.hidden = false;
    refreshSheetState();
    syncHud();
  }
  /* v3.11 — 특성 리롤 쿠폰(Balatro Shop reroll): 교대 특성 3택1을 교대당 1회 다시 뽑는다 */
  function updatePerkRerollBtn() {
    var b = document.getElementById('perkReroll');
    if (!b) return;
    var n = S.rerollCoupons || 0;
    if (n <= 0) { b.hidden = true; return; }
    b.hidden = false;
    var used = !!S.perkRerolled;
    b.disabled = used;
    b.className = 'perk-reroll' + (used ? ' dim' : '');
    b.textContent = used ? '🎁 이번 교대는 이미 다시 뽑았습니다 · 보유 ' + n + '장' : '🎁 특성 다시 뽑기 · 리롤 쿠폰 ' + n + '장 (1장 사용 · 교대당 1회)';
  }
  function rerollPerkDraft() {
    if (!perkOpen) return;
    if (S.perkRerolled) { toast('이번 교대 특성은 이미 다시 뽑았습니다', '', 2000); return; }
    if ((S.rerollCoupons || 0) < 1) { toast('리롤 쿠폰이 없습니다 · 싱크 교환소에서 2장으로 교환하세요', 'warn', 2400); return; }
    var pool = PERKS.slice();
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    var pick = pool.slice(0, 3);
    S.rerollCoupons--;
    S.perkRerolled = true;
    S.perkDraft = pick.map(function (p) { return p.id; });
    el.perkCards.innerHTML = '';
    pick.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'perk-item'; b.dataset.perk = p.id;
      b.innerHTML = '<span class="pi">' + p.ico + '</span><span class="pb"><b>' + p.name + '</b><span>' + p.desc + '</span></span>';
      b.addEventListener('click', function () { choosePerk(p.id); });
      el.perkCards.appendChild(b);
    });
    updatePerkRerollBtn();
    toast('🎁 특성 리롤 · 새 3장 (남은 쿠폰 ' + S.rerollCoupons + '장)', 'good', 2400);
    sfx('buy'); save();
  }
  function choosePerk(id) {
    if (!perkOpen) return;
    perkOpen = false;
    S.perkDraft = null;
    S.perkRerolled = false;
    if (el.perk) el.perk.hidden = true;
    S.perk = (id && PERK_BY_ID[id]) ? id : null;
    if (S.perk === 'goal') {
      /* 이번 교대 수주·수주 보드 수량을 10% 낮춘다 (보수는 유지)
         v3.7 — S.order와 offers[0]가 같은 객체일 때 두 번 깎이던 문제(0.9×0.9)를 피하도록 한 번만 적용 */
      var cut = function (o2) { if (o2) o2.qty = Math.max(2, Math.round(o2.qty * 0.9)); };
      var ord = S.order, inOff = false;
      (S.offers || []).forEach(function (o2) { if (o2 === ord) inOff = true; cut(o2); });
      if (ord && !inOff) cut(ord);
      if (S.order) S.shift.goal = S.order.qty;
    }
    if (sf) sf.setPaused(!!paused);
    applyCfg();
    refreshSheetState();
    syncHud();
    save();
    var p = PERK_BY_ID[S.perk];
    var synz = synergyList();
    toast(p ? '🎁 교대 특성 적용 · ' + p.name + ' — ' + p.desc + (synz.length ? ' · ⚡시너지 ' + synz[0].name + ' (' + synz[0].desc + ')' : '') : '이번 교대 특성은 건너뛰었습니다', p ? 'good' : '', 3400);
    if (p) sfx('ok');
    setTimeout(shiftOrderToast, 600);
  }

  /* ───────────── v3.4 수주 보드 (Hay Day · Against the Storm) ───────────── */
  function orderCanSwitch() {
    return S.dieT <= 0 && (S.shift.prod || 0) === 0 && (S.shift.match || 0) === 0;
  }
  function openOrders() {
    if (!el.orders || !S.offers || !S.offers.length) return;
    if (curMission) { toast('알람 조치를 마친 뒤 수주를 바꿀 수 있습니다', 'warn', 2200); return; }
    renderOrders();
    el.orders.hidden = false;
    refreshSheetState();
  }
  function renderOrders() {
    if (!el.ordCards) return;
    var sh = S.shift;
    setText(el.ordSub, '교대 ' + sh.n + ' · ' + (sh.night ? '🌙 야간' : '☀️ 주간') + ' · 남은 ' + Math.max(0, Math.ceil(sh.left)) + 's' +
      (S.market ? ' · 📈 시황 ' + marketLabel() : '') +
      (hasRes('r_market') && S.nextMarket ? ' · 다음 📈 ' + (DIES[S.nextMarket.die] || DIES.door).name.replace(' 아우터', '').replace(' 패널', '') + ' +' + Math.round((S.nextMarket.mul - 1) * 100) + '%' : ''));
    var can = orderCanSwitch();
    el.ordCards.innerHTML = '';
    (S.offers || []).forEach(function (o, i) {
      var d = DIES[o.die] || DIES.door;
      var k = OFFER_KINDS[o.kind] || OFFER_KINDS.std;
      var cur = S.order && S.order.die === o.die && S.order.qty === o.qty && S.order.pay === o.pay && S.order.kind === o.kind;
      var match = S.die === o.die;
      var mkt = S.market && S.market.die === o.die;
      var fc = forecastFor(o);
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ord-item' + (cur ? ' cur' : '');
      b.disabled = cur || !can;
      b.dataset.idx = i;
      b.innerHTML = '<span class="oi">' + d.ico + '</span>' +
        '<span class="ob"><b>' + d.name + ' ' + o.qty + 'EA <span class="otag ' + o.kind + '">' + k.tag + '</span>' +
        (mkt ? ' <span class="otag rush">📈 시황</span>' : '') + '</b>' +
        '<span class="' + (match ? 'ok' : 'warn') + '">' + (match ? '✓ 현재 금형과 일치' : '금형 교체 필요 (' + dieSwapSec() + '초 정지)') + '</span>' +
        '<span>단가 ' + won(partValueFor(o.die)) + '/EA · 품질 A ' + Math.round((o.qmin != null ? o.qmin : k.qmin) * 100) + '% 이상 +' + Math.round((o.qbonus != null ? o.qbonus : k.qbonus) * 100) + '%</span>' +
        '<span class="' + (fc && fc.ok ? 'ok' : 'warn') + '">예상 ' + (fc ? fc.est : '–') + '/' + o.qty + 'EA' + (fc && fc.ok ? ' ✓ 달성 가능' : ' ⚠ 미달 위험') + (match ? '' : ' · 교체 후 기준') + '</span>' +
        '<span>미달 위약금 최대 ' + won(o.fine) + '</span></span>' +
        '<span class="or"><b>' + wonShort(o.pay) + '</b><em>성공 보수</em><i>' + (cur ? '선택됨' : can ? '선택' : '고정') + '</i></span>';
      b.addEventListener('click', function () { acceptOffer(i); });
      el.ordCards.appendChild(b);
    });
    if (el.ordNote) setText(el.ordNote, can ?
      '이번 교대에 납품할 수주를 하나 고르세요. 첫 단품을 출하하기 전까지는 바꿀 수 있습니다. 긴급은 수량이 적고 보수는 높으며, 대량은 보수가 가장 크지만 위약금도 큽니다. 특급은 A등급 85%를 요구하지만 보수가 가장 큽니다.' +
      (ownedDies().length < 2 ? ' 금형을 더 사면 수주 차종이 늘어납니다.' : '') :
      '이번 교대 납품이 시작되어 수주를 바꿀 수 없습니다. 다음 교대에 새 수주가 발행됩니다.');
    if (el.ordFoot) setText(el.ordFoot, '협력사 등급 ' + repTitle() + ' · 누적 신뢰 ' + (S.rep || 0) + ' · 수주 보수 +' + Math.round(repMul() * 100 - 100) + '%');
    /* v3.8 — 자동 수주 선택 버튼 상태 */
    var oa = document.getElementById('ordAuto');
    if (oa) {
      oa.textContent = '🤖 자동 선택 ' + (S.autoOrder ? '켜짐' : '꺼짐');
      oa.className = 'm-later' + (S.autoOrder ? ' on' : '');
    }
  }
  /* v3.8 — 자동 수주 선택 토글: 켜는 순간 아직 납품 전이면 바로 적용한다 */
  function toggleAutoOrder() {
    S.autoOrder = !S.autoOrder;
    if (S.autoOrder && orderCanSwitch()) {
      var pb = pickBestOffer(S.offers);
      if (pb) {
        S.order = Object.assign({}, pb);
        S.shift.goal = S.order.qty;
      }
    }
    toast(S.autoOrder ? '🤖 자동 수주 선택 켜짐 · 교대마다 현재 금형에 맞는 가장 큰 수주를 자동 선택합니다' : '자동 수주 선택 꺼짐', S.autoOrder ? 'good' : '', 2800);
    sfx('buy');
    renderOrders(); syncHud(); save();
  }
  function acceptOffer(i) {
    if (!orderCanSwitch()) { toast('이번 교대 납품이 시작되어 수주를 바꿀 수 없습니다', 'warn', 2200); return; }
    var o = S.offers && S.offers[i];
    if (!o) return;
    S.order = { die: o.die, kind: o.kind, qty: o.qty, pay: o.pay, fine: o.fine, qmin: o.qmin, qbonus: o.qbonus };
    S.shift.goal = o.qty;
    el.orders.hidden = true;
    refreshSheetState();
    var d = DIES[o.die] || DIES.door;
    toast('📋 수주 변경 · ' + d.name + ' ' + o.qty + 'EA · 보수 ' + won(o.pay) + (S.die === o.die ? '' : ' · 금형 교체 필요'), S.die === o.die ? 'good' : 'warn', 3000);
    sfx('buy');
    syncHud(); save();
  }

  /* ───────────── v3.4 오늘의 현장 미션 · 연속 출근 ───────────── */
  function dateStr(d) {
    var dd = d || new Date();
    return dd.getFullYear() + '-' + String(dd.getMonth() + 1).padStart(2, '0') + '-' + String(dd.getDate()).padStart(2, '0');
  }
  function ensureDaily() {
    var today = dateStr();
    if (S.daily && S.daily.date === today) return;
    var defs = DAILY_DEFS.filter(function (x) { return x.kind !== 'body' || S.lines.biw; });
    var seed = 0;
    for (var i = 0; i < today.length; i++) seed = (seed * 31 + today.charCodeAt(i)) >>> 0;
    var def = defs[seed % defs.length];
    S.daily = { date: today, kind: def.kind, name: def.name, ico: def.ico, target: def.target, unit: def.unit, prog: 0, done: false, reward: def.reward, bonus: 0 };
    save();
    toast('📅 오늘의 현장 미션 · ' + def.ico + ' ' + def.name + ' (+' + wonShort(def.reward) + ')', 'good', 3600);
  }
  function dailyAdd(kind, n) {
    ensureDaily();
    var dd = S.daily;
    if (!dd || dd.done || dd.kind !== kind) return;
    dd.prog = Math.min(dd.target, (dd.prog || 0) + (n || 1));
    if (dd.prog >= dd.target) {
      dd.done = true;
      var y = new Date(); y.setDate(y.getDate() - 1);
      var yStr = dateStr(y);
      S.streak = (S.lastDaily === yStr) ? (S.streak || 0) + 1 : 1;
      S.lastDaily = dd.date;
      var bonus = dd.reward + Math.min(5, S.streak - 1) * 15000;
      S.money = Math.min(MAX_MONEY, S.money + bonus);
      dd.bonus = bonus;
      setTimeout(function () {
        toast('🏆 오늘의 현장 미션 달성 · +' + wonShort(bonus) + ' · 연속 ' + S.streak + '일', 'good', 3800);
        sfx('ok');
      }, 300);
    }
  }

  /* ───────────── v3.5 주간 현장 목표 (Hay Day Farm Pass · Melvor 시즌) ─────────────
     매주 월요일이 아니라 ISO 주차가 바뀔 때 새로 시작하는 누적 목표.
     parts·alarms·shifts·bodies를 현장 포인트로 환산해 3단계 보상을 준다. */
  function weekKey(d) {
    var dd = d ? new Date(d) : new Date();
    var t = new Date(dd.getFullYear(), dd.getMonth(), dd.getDate());
    var day = (t.getDay() + 6) % 7;            /* 월=0 */
    t.setDate(t.getDate() - day + 3);          /* 그 주 목요일 */
    var f = new Date(t.getFullYear(), 0, 4);
    var fday = (f.getDay() + 6) % 7;
    f.setDate(f.getDate() - fday + 3);
    var wk = 1 + Math.round((t - f) / 604800000);
    return t.getFullYear() + '-W' + (wk < 10 ? '0' : '') + wk;
  }
  function ensureWeek() {
    var k = weekKey();
    if (!S.week || S.week.key !== k) S.week = { key: k, parts: 0, alarms: 0, shifts: 0, bodies: 0, claimed: [], ch: { id: challengeFor(k), prog: 0, done: false } };
    if (!Array.isArray(S.week.claimed)) S.week.claimed = [];
    /* v3.9 — 주간 도전(Balatro Challenges) */
    if (!S.week.ch || !CH_BY_ID[S.week.ch.id]) S.week.ch = { id: challengeFor(k), prog: 0, done: false };
    return S.week;
  }
  function weekPts() {
    var w = ensureWeek();
    return Math.round((w.parts || 0) * 0.5 + (w.alarms || 0) * 3 + (w.shifts || 0) * 4 + (w.bodies || 0) * 8);
  }
  function weekAdd(kind, n) {
    var w = ensureWeek();
    w[kind] = (w[kind] || 0) + (n || 1);
    checkWeek();
  }
  function checkWeek() {
    var w = ensureWeek(), pts = weekPts();
    for (var i = 0; i < WEEK_MILE.length; i++) {
      if (pts >= WEEK_MILE[i] && w.claimed.indexOf(i) < 0) {
        w.claimed.push(i);
        S.money = Math.min(MAX_MONEY, S.money + WEEK_REWARD[i]);
        (function (idx, rw) {
          setTimeout(function () {
            toast('📅 주간 현장 목표 ' + (idx + 1) + '단계 달성 · +' + wonShort(rw), 'good', 3800);
            sfx('ok');
          }, 240);
        })(i, WEEK_REWARD[i]);
      }
    }
  }

  /* ───────────── v3.4 OEE (설비종합효율) ───────────── */
  /* v3.5 — OEE를 누적값이 아니라 **최근 2분 창(window)** 기준으로 계산한다.
     예전에는 전체 가동 시간 대비 누적 생산량이라 시간이 지나면 항상 100%로
     포화됐다(개선 효과가 보이지 않음). 생산 추이 샘플(4초 간격)에서 직전
     2분 구간의 생산·정지·등급 변화를 빼서 계산한다. */
  function oeeWindow() {
    var h = S.prodHist || [];
    if (h.length < 4) return null;
    var a = h[0], b = h[h.length - 1];
    var dt = Math.max(1, (b.t || 0) - (a.t || 0));
    var dp = Math.max(0, (b.p || 0) - (a.p || 0));
    var dd = Math.max(0, (b.d || 0) - (a.d || 0));
    var dA = Math.max(0, (b.a || 0) - (a.a || 0));
    var dB = Math.max(0, (b.b || 0) - (a.b || 0));
    var dC = Math.max(0, (b.c || 0) - (a.c || 0));
    return { dt: dt, dp: dp, dd: Math.min(dt, dd), dA: dA, dB: dB, dC: dC, tot: dA + dB + dC };
  }
  function computeOEE() {
    var planned = Math.max(1, S.runSec || 0);
    var down = Math.min(planned, S.stoppedSec || 0);
    var th = (sf && sf.theoryCycle) ? sf.theoryCycle('P') : 5.4;
    var w = oeeWindow();
    var A, P, Q, scope = 'win', span = 0;
    if (w && w.dt >= 20) {
      span = w.dt;
      A = Math.max(0, Math.min(1, (w.dt - w.dd) / w.dt));
      var runT = Math.max(1, w.dt - w.dd);
      P = w.dp > 0 ? Math.max(0, Math.min(1, (w.dp * th) / runT)) : 0;
      Q = w.tot > 0 ? Math.max(0, Math.min(1, (w.dA + w.dB) / w.tot)) : 0;
    } else {
      scope = 'all';
      A = Math.max(0, Math.min(1, (planned - down) / planned));
      var runT2 = Math.max(1, planned - down);
      var parts = S.parts || 0;
      P = parts > 0 ? Math.max(0, Math.min(1, (parts * th) / runT2)) : 0;
      var tot = S.qa.A + S.qa.B + S.qa.C;
      Q = tot ? Math.max(0, Math.min(1, (S.qa.A + S.qa.B) / tot)) : 0;
    }
    return {
      A: A, P: P, Q: Q, oee: A * P * Q, planned: planned, down: down, th: th, scope: scope, span: span,
      has: (scope === 'win' ? w.dp > 0 : (S.parts || 0) > 0) && planned > 5
    };
  }
  function histSvg() {
    var h = S.prodHist || [];
    if (h.length < 4) return '<p class="set-note" style="margin:6px 4px 0">가동 20초 뒤부터 최근 추이가 표시됩니다.</p>';
    var n = h.length - 1, W = 300, H = 76, padL = 2, padB = 12, top = 6;
    var dp = [], dm = [];
    for (var i = 1; i < h.length; i++) {
      dp.push(Math.max(0, h[i].p - h[i - 1].p));
      dm.push(Math.max(0, (h[i].m - h[i - 1].m) / Math.max(1, h[i].t - h[i - 1].t)));
    }
    var maxP = Math.max.apply(null, [1].concat(dp));
    var maxM = Math.max.apply(null, [1].concat(dm));
    /* 막대 폭을 제한 — 표본이 적을 때 화면을 꿰차는 거대 막대가 되지 않게 */
    var slot = (W - padL * 2) / Math.max(1, dp.length);
    var bw = Math.max(3, Math.min(18, slot - 2));
    var bars = '';
    for (var b = 0; b < dp.length; b++) {
      var bh = Math.max(1, (dp[b] / maxP) * (H - top - padB));
      bars += '<rect x="' + (padL + b * slot + (slot - bw) / 2).toFixed(1) + '" y="' + (H - padB - bh).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="1" fill="#ffb020" opacity=".75"/>';
    }
    var pts = [];
    for (var m = 0; m < dm.length; m++) {
      var x = padL + (m + 0.5) * slot, yy = H - padB - (dm[m] / maxM) * (H - top - padB);
      pts.push(x.toFixed(1) + ',' + yy.toFixed(1));
    }
    return '<div class="hist-wrap"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="최근 생산 추이">' +
      '<line x1="0" y1="' + (H - padB) + '" x2="' + W + '" y2="' + (H - padB) + '" stroke="rgba(150,180,220,.25)" stroke-width="1"/>' +
      bars + '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#5ec8ff" stroke-width="2" stroke-linejoin="round"/>' +
      '<text x="' + padL + '" y="' + (H - 2) + '" fill="#6f84a2" font-size="8">' + Math.round(h[h.length - 1].t - h[0].t) + '초 전</text>' +
      '<text x="' + (W - 2) + '" y="' + (H - 2) + '" fill="#6f84a2" font-size="8" text-anchor="end">지금</text></svg>' +
      '<div class="hist-legend"><span><i style="background:#ffb020"></i>단품 생산 (최대 ' + maxP + 'EA/4초)</span>' +
      '<span><i style="background:#5ec8ff;border-radius:50%"></i>초당 수익 (최대 ' + wonShort(maxM) + '/초)</span></div></div>';
  }

  /* v3.5 — SPC X-bar 관리도 (월드옵스 Six Sigma Catapult · qmbench 형식)
     규격 ±0.30mm(붉은 선), 공정 평균·±3σ(파란 선), 마지막 40타 편차를 선으로 그린다. */
  function spcSvg() {
    var a = Array.isArray(S.spc) ? S.spc : [];
    var st = spcStats();
    if (!st || a.length < 4) return '<p class="set-note" style="margin:6px 4px 0">4타 이상 생산하면 관리도가 그려집니다.</p>';
    var W = 300, H = 92, padL = 6, padB = 14, top = 8;
    var lo = Math.min(-SPC_LIM, st.min) - 0.02, hi = Math.max(SPC_LIM, st.max) + 0.02;
    var span = Math.max(0.12, hi - lo);
    function yy(v) { return (H - padB) - (v - lo) / span * (H - top - padB); }
    var pts = [];
    for (var i = 0; i < a.length; i++) {
      var x = padL + i * (W - padL * 2) / Math.max(1, a.length - 1);
      pts.push(x.toFixed(1) + ',' + yy(a[i]).toFixed(1));
    }
    function line(v, color, dash) {
      return '<line x1="0" y1="' + yy(v).toFixed(1) + '" x2="' + W + '" y2="' + yy(v).toFixed(1) + '" stroke="' + color +
        '" stroke-width="1"' + (dash ? ' stroke-dasharray="3 3"' : '') + '/>';
    }
    var ucl = st.mean + 3 * st.sd, lcl = st.mean - 3 * st.sd;
    return '<div class="spc-wrap"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="치수 관리도">' +
      '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="rgba(8,16,28,.55)"/>' +
      line(SPC_LIM, '#ff5f5f', true) + line(-SPC_LIM, '#ff5f5f', true) +
      line(0, 'rgba(150,180,220,.30)', false) +
      line(ucl, 'rgba(94,200,255,.55)', true) + line(lcl, 'rgba(94,200,255,.55)', true) +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#5ec8ff" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<text x="' + (W - 2) + '" y="' + (H - 2) + '" fill="#6f84a2" font-size="7" text-anchor="end">최근 ' + a.length + '타 (mm)</text></svg>' +
      '<div class="spc-legend"><span><i style="background:#ff5f5f"></i>규격 ±0.30mm</span>' +
      '<span><i style="background:#5ec8ff"></i>공정 평균 ' + (st.mean >= 0 ? '+' : '') + st.mean.toFixed(2) + '</span>' +
      '<span><i style="background:#9fb6d4"></i>±3σ ' + st.sd.toFixed(3) + '</span></div></div>';
  }

  /* ───────────── v3.4 프레스 오버드라이브 (Frostpunk overdrive) ───────────── */
  function toggleOD() {
    if (!S.od) S.od = { stress: 0, on: false };
    if (S.od.on) { S.od.on = false; toast('오버드라이브 OFF · 프레스 식히는 중', '', 1500); }
    else {
      if (S.od.stress >= 60) { toast('🔥 과열 스트레스가 높습니다 · ' + Math.ceil((S.od.stress - 60) / OD_COOL) + '초 뒤 다시 켜세요', 'warn', 2200); return; }
      if (curMission) { toast('알람 정지 중에는 오버드라이브를 켤 수 없습니다', 'warn', 1800); return; }
      S.od.on = true;
      toast('🔥 프레스 오버드라이브 · 택트 −28% · 마모 2.2배 · 스트레스 주의', 'warn', 2400);
      sfx('buy');
    }
    if (sf) sf.setConfig({ taktMul: effectiveTaktMul(), pressMul: pressTaktMul() });
    syncHud(); save();
  }

  /* ───────────────────── v3.3 업적 ───────────────────── */
  var ACH = [
    { id: 'part1', t: '첫 납품', d: '단품 1EA 출하', f: function () { return S.parts >= 1; } },
    { id: 'body1', t: '첫 차체', d: 'BIW 차체 1대 완성', f: function () { return S.bodies >= 1; } },
    { id: 'teach1', t: '첫 티칭', d: '로봇 포인트 저장', f: function () { var hh = sf && sf.history ? sf.history() : null; return !!hh && hh.teaches >= 1; } },
    { id: 'collision1', t: '첫 충돌', d: '인터록 없이 부딪힘', f: function () { var hh = sf && sf.history ? sf.history() : null; return !!hh && hh.collisions >= 1; } },
    { id: 'interlock10', t: '인터록 마스터', d: '충돌 0 · WAIT DI 10회', f: function () { var hh = sf && sf.history ? sf.history() : null; return !!hh && hh.waits >= 10 && hh.collisions === 0; } },
    { id: 'parts100', t: '100EA 납품', d: '누적 단품 100EA', f: function () { return S.parts >= 100; } },
    { id: 'parts1000', t: '1,000EA 납품', d: '누적 단품 1,000EA', f: function () { return S.parts >= 1000; } },
    { id: 'dies4', t: '금형 4종', d: '도어·후드·펜더·루프 보유', f: function () { return ownedDies().length >= 4; } },
    { id: 'cert1', t: '공장 인증', d: '프레스티지 Lv.1', f: function () { return S.cert >= 1; } },
    { id: 'alarm10', t: '정비 명수', d: '알람 10건 해결', f: function () { return S.alarmSolved >= 10; } },
    { id: 'shiftS', t: 'S 평가', d: '수주 115% 달성', f: function () { return S.sGrades >= 1; } },
    { id: 'quality90', t: '명품 라인', d: '50EA 이상 · A등급 90%', f: function () { var t = S.qa.A + S.qa.B + S.qa.C; return t >= 50 && S.qa.A / t >= 0.9; } },
    /* v3.5 */
    { id: 'polish1', t: '금형 연마', d: '타발 수명 한계 후 첫 연마', f: function () { return ((S.polish && S.polish[S.die]) || 0) >= 1; } },
    { id: 'cpk133', t: '공정 능력 1.33', d: 'Cpk 1.33 이상 유지', f: function () { var st = spcStats(); return !!st && st.cpk >= 1.33; } },
    { id: 'week1', t: '주간 목표', d: '주간 현장 목표 1단계 달성', f: function () { var w = ensureWeek(); return w.claimed.length >= 1; } },
    /* v3.10 — 칭호·반장 육성·도감 완성 */
    { id: 'title1', t: '칭호 보유', d: '주간 도전·도감 칭호 획득', f: function () { return (S.titles || []).length >= 1; } },
    { id: 'mgr3', t: '베테랑 반장', d: '현장 반장 Lv.3 달성', f: function () { for (var k in (S.mgrXp || {})) if (mgrLv(k) >= 3) return true; return false; } },
    { id: 'codex28', t: '알람 도감 마스터', d: '알람 코드 28종 등록', f: function () { return (S.codex || []).length >= MISSIONS.length; } }
  ];
  function achList() { return ACH; }
  function achCheck() {
    for (var i = 0; i < ACH.length; i++) {
      var a = ACH[i];
      if (S.ach.indexOf(a.id) >= 0) continue;
      var ok = false;
      try { ok = a.f(); } catch (e) { ok = false; }
      if (!ok) continue;
      S.ach.push(a.id);
      toast('🏅 업적 · ' + a.t, 'good', 2600);
      sfx('ok'); vibrate(12);
      save();
    }
  }

  /* ───────────────────── v2.2 : 공장 인증(프레스티지) ───────────────────── */
  function canCert() { return !!(S.lines.lineB && S.lines.hang); }
  function certHonor() { return Math.round((S.parts + S.bodies * 8) / 50) + 10 + S.cert * 5; }
  function openPrestige() {
    if (!canCert()) { toast('차체 출하(행거)와 2라인을 완성하면 인증할 수 있습니다', 'warn', 2600); return; }
    if (el.pTxt) {
      el.pTxt.innerHTML = '라인·자금·생산 라인을 초기화하고 <b>명예 ' + certHonor() + '점</b>과 ' +
        '<b>영구 단가 +8%</b>(누적 ' + (8 * S.cert) + '% → ' + (8 * (S.cert + 1)) + '%)를 받습니다.<br>' +
        '금형 세트·설정·누적 기록은 그대로 남습니다.';
    }
    el.prestige.hidden = false;
  }
  function doCert() {
    if (!canCert()) return;
    var gain = certHonor();
    var keep = {
      dies: S.dies, die: S.die, sound: S.sound, vol: S.vol, haptic: S.haptic, autozoom: S.autozoom,
      honor: S.honor + gain, cert: S.cert + 1, shifts: S.shifts, shiftBest: S.shiftBest,
      qa: S.qa, alarmSolved: S.alarmSolved, alarmFailed: S.alarmFailed, bestCombo: S.bestCombo,
      /* v3.4 — 공정 숙련도·협력사 신뢰·스트릭·오늘의 미션은 인증 뒤에도 남는다 */
      mastery: S.mastery, rep: S.rep, streak: S.streak, lastDaily: S.lastDaily, daily: S.daily,
      ach: S.ach, sGrades: S.sGrades,
      /* v3.5 — 금형 세트와 함께 연마 이력·SMED는 남긴다 */
      dieHits: S.dieHits, polish: S.polish, smed: S.smed, week: S.week, claims: S.claims,
      /* v3.6 — 조례·알람 도감·자동 연마 예약은 승계, 금형 타발 수명은 정비 후 새 출발(수명 0) */
      codex: S.codex, ordinance: S.ordinance, autoPolish: S.autoPolish,
      /* v3.7 — 복지·교육·계약전력 설비·불량 분석·번개 연속은 영구 승계 */
    /* v3.8 — 작업조·명예 특허·도감 마일스톤·수요응답·심야 자동운전·자동 수주·ESS 설비는 승계,
       금형 타발 수명·견학 예약·ESS 방전 횟수·알람 타이머는 새 출발 */
      welfare: S.welfare, contractLv: S.contractLv, reworkData: S.reworkData, flashStreak: S.flashStreak || 0,
      teams: S.teams || { day: 0, night: 0 }, honorPat: S.honorPat || 0, codexMile: S.codexMile || [],
      tourN: S.tourN || 0, essLv: S.essLv || 0, autoOrder: !!S.autoOrder, dr: !!S.dr, nightAuto: !!S.nightAuto,
      /* v3.9 — 누적 기록(도장 보너스·컬렉션 바구니·5S 감사)·화면 설정·스크랩 싱크·반장·기술 연구·공장 방송은 승계 */
      claimed: S.claimed, bundle: S.bundle, lastAudit: S.lastAudit, gfx: S.gfx,
      sink: S.sink, mgr: S.mgr, research: S.research, feed: S.feed,
      /* v3.10 — 진행 중 단기 대출·홍보 캠페인·사내보·반장 육성·칭호·조정 횟수·쿠폰 대기 효과는 승계
         (예전엔 인증 때 대출 잔액이 사라져 부채가 탕감됐다) */
      loan: S.loan, camp: S.camp || 0, news: S.news || null, newsAdj: S.newsAdj || null,
      mgrXp: S.mgrXp || {}, titles: S.titles || [], flashExt: S.flashExt || 0, alarmBoost: S.alarmBoost || 0,
      /* v3.11 — 브랜드 품질·품질 미달 누적·신용 기록·대표 칭호·리롤/즉시완료 쿠폰·SPC 스트릭·명예 기부 승계 */
      brand: S.brand == null ? 60 : S.brand, qaFails: S.qaFails || 0, credit: S.credit == null ? CREDIT_INIT : S.credit,
      overdueN: S.overdueN || 0, heroTitle: S.heroTitle || null, rerollCoupons: S.rerollCoupons || 0, flashAuto: S.flashAuto || 0,
      spcStreak: S.spcStreak || 0, honorDon: S.honorDon || 0
    };
    S = freshState();
    Object.keys(keep).forEach(function (k) { S[k] = keep[k]; });
    S.dieLife = { door: 0, hood: 0, fender: 0, roof: 0 };
    S.spcDie = S.die;
    S.seen = true;
    /* v3.8 — 이전 판의 알람 타이머·돌발 쿨다운·SPC 예약이 새 공장으로 승계되지 않게 초기화 */
    alarmTimer = 0; alarmCooldown = 8; manualCd = 0; spcPending = 0; spcMissionT = -999;
    retryUntil = 0; forcedMission = false;
    if (retryT) { clearInterval(retryT); retryT = null; }
    el.prestige.hidden = true;
    curMission = null; missionCell = null; alarmQueue = [];
    el.alarmBar.hidden = true; el.mission.hidden = true;
    if (sf) { sf.clearAlarm(); if (sf.setAlarmCode) sf.setAlarmCode(''); if (sf.setWarn) sf.setWarn('P:press', false); sf.setConfig({ powerCut: false }); }
    pressStopOn = false;
    applyCfg();
    startShift(1);
    closeShop(); syncHud(); save();
    toast('공장 인증 Lv.' + S.cert + ' · 영구 단가 +' + (8 * S.cert) + '%', 'good', 4200);
    sfx('ok');
  }

  /* ───────────────────── v2.2 : 설정 · 환경음 ───────────────────── */
  function syncSettings() {
    if (!el.settings) return;
    if (el.volSfx) { el.volSfx.value = Math.round(S.vol.sfx * 100); setText(el.volSfxVal, String(Math.round(S.vol.sfx * 100))); }
    if (el.volAmb) { el.volAmb.value = Math.round(S.vol.amb * 100); setText(el.volAmbVal, String(Math.round(S.vol.amb * 100))); }
    if (el.optHaptic) {
      el.optHaptic.className = 'set-toggle' + (S.haptic ? '' : ' off');
      el.optHaptic.querySelector('em').textContent = S.haptic ? '켜짐' : '꺼짐';
    }
    if (el.optZoom) {
      el.optZoom.className = 'set-toggle' + (S.autozoom ? '' : ' off');
      el.optZoom.querySelector('em').textContent = S.autozoom ? '켜짐' : '꺼짐';
    }
    if (el.optGfx) {
      var lite = S.gfx === 'lite';
      el.optGfx.className = 'set-toggle' + (lite ? '' : ' off');
      el.optGfx.querySelector('em').textContent = lite ? '켜짐' : '꺼짐';
    }
  }
  function applyGfx() {
    if (sf && sf.setQuality) sf.setQuality(S.gfx === 'lite' ? 'lite' : 'high');
  }
  function syncLaneCtl() {
    var lc = document.getElementById('laneCtl');
    if (!lc) return;
    ['P', 'A', 'B'].forEach(function (id) {
      var b = lc.querySelector('[data-lane="' + id + '"]');
      if (b) b.disabled = id === 'P' ? false : (id === 'A' ? !S.lines.biw : !S.lines.lineB);
    });
  }
  function openSettings() { syncSettings(); el.settings.hidden = false; refreshSheetState(); }

  /* ───────────────────── v2.2 : 공장 리포트 ───────────────────── */
  function openReport() { renderReport(); el.report.hidden = false; refreshSheetState(); }
  function adviceLine() {
    /* v3.8 — 전력 위기(차단기 트립·계약전력 초과)를 최우선으로 안내 */
    if ((S.breaker || 0) > 0) return '⚡ 차단기 트립 — ' + Math.ceil(S.breaker) + '초 뒤 재투입됩니다. 상점 5 관리의 계약전력 증설 또는 부하 절감이 필요합니다.';
    if (powerOverKw() > 0) return '⚡ 계약전력 초과 +' + powerOverKw() + 'kW — ' + Math.max(0, Math.ceil(OVER_TRIP_SEC - (S.overT || 0))) + '초 뒤 차단기 트립. 증설하거나 오버드라이브를 끄세요.';
    if (isDieWorn()) return '⛔ 금형 수명 소진 — 상점 4번 정비에서 연마하면 프레스가 다시 돕니다.';
    if (curMission && !curMission.done) return '⚠ 알람 정지 중 — 배너의 [점검]으로 조치하세요.';
    if (S.dieT > 0) return (S.dieTask === 'polish' ? '🧰 금형 연마 중' : '🔧 금형 교체 중') + ' — ' + Math.ceil(S.dieT) + '초 뒤 재가동.';
    var rl = (sf && sf.robots) ? sf.robots() : [];
    for (var i = 0; i < rl.length; i++) {
      if (!(rl[i].mode === 'AUTO' && rl[i].running && rl[i].servo)) return '🎛 ' + rl[i].label + ' 티칭/AUTO 필요 — 생산을 막고 있습니다.';
    }
    if (lifeOfCurrent() >= 0.85) return '🧰 금형 수명 ' + Math.round(lifeOfCurrent() * 100) + '% — 이번 교대 안에 연마를 잡으세요.';
    var ss = (sf && sf.stationStats) ? sf.stationStats() : [];
    if (ss.length && ss[0].waitPct >= 12) return '⚙ 병목 ' + ss[0].tag + ' ' + ss[0].name + ' · 대기 ' + ss[0].waitPct + '% — 앞 공정 택트·티칭을 보세요.';
    if (S.rework && S.rework.q >= 8) return '♻ 재작업 적체 ' + S.rework.q + '건 — 검사 기준과 마모를 확인하세요.';
    if (wearMax() >= 65) return '🧰 소모품 마모 ' + Math.round(wearMax()) + '% — 정비 키트를 쓰세요.';
    var q = nextQuest();
    if (q && S.money >= q.price) return '🏗 ' + q.title + ' 가능 — 증설로 병목을 넘기세요.';
    return '✅ 정상 — 다음 증설 목표를 향해 가동 중입니다.';
  }

  function renderReport() {
    if (!el.reportBody) return;
    var keepTop = el.reportBody.scrollTop || 0;
    /* v3.11 — 자동 새로고침 전에 포커스된 리포트 컨트롤(칩·버튼)을 기억해 두고 재생성 후 복원 */
    var focusNav = -1, focusAct = null, focusActId = null;
    var aeF = document.activeElement;
    if (aeF && el.reportBody.contains(aeF)) {
      var navF = aeF.closest ? aeF.closest('.rep-nav button') : null;
      if (navF) {
        var allNavF = el.reportBody.querySelectorAll('.rep-nav button');
        for (var fi = 0; fi < allNavF.length; fi++) if (allNavF[fi] === navF) { focusNav = fi; break; }
      } else if (aeF.dataset && aeF.dataset.act) {
        focusAct = aeF.dataset.act; focusActId = aeF.dataset.id || null;
      }
    }
    var r = rates();
    var qa = S.qa, tot = qa.A + qa.B + qa.C;
    var pa = tot ? Math.round(qa.A / tot * 100) : 0;
    var pb = tot ? Math.round(qa.B / tot * 100) : 0;
    var pc = tot ? Math.max(0, 100 - pa - pb) : 0;
    var h = [];
    h.push('<div class="rep-grid">' +
      '<div class="rep-kpi"><label>단품 생산</label><b>' + S.parts.toLocaleString('ko-KR') + '<small>EA</small></b></div>' +
      '<div class="rep-kpi"><label>차체 생산</label><b>' + S.bodies.toLocaleString('ko-KR') + '<small>대</small></b></div>' +
      '<div class="rep-kpi"><label>초당 수익</label><b>' + wonShort(r.total) + '</b></div>' +
      '<div class="rep-kpi"><label>현재 금형</label><b>' + dieDef().name + ' <small>' + dieDef().code + '</small></b></div>' +
      '<div class="rep-kpi"><label>단품 단가</label><b>' + won(partValue()) + ' <small>A급</small></b></div>' +
      '<div class="rep-kpi"><label>공장 인증</label><b>Lv.' + S.cert + ' <small>+' + (8 * S.cert) + '%</small></b></div>' +
      '</div>');

    /* v3.6 — 공장 등급 · 작업자 사기 (v3.7 — 등급 영구 혜택 · 복지 기준선) */
    var rk = factoryRank();
    var rIdx = rankIdx();
    var mo = Math.round(S.morale == null ? 55 : S.morale);
    var ml = activeMoodlets();
    h.push('<div class="rep-sec"><h3>공장 등급 · 작업자 사기</h3>' +
      '<div class="rep-line"><b>' + rk.cur.ico + ' 공장 등급</b><span>' + rk.cur.name + ' · ' + rk.pts + 'pt' + (rk.next ? ' → ' + rk.next.name + ' (' + rk.next.p + ')' : ' · 최고 등급') + '</span><span class="r">' + (rk.next ? rk.pct + '%' : 'MAX') + '</span></div>' +
      '<div class="life-bar big"><i style="width:' + rk.pct + '%"></i></div>' +
      (rIdx > 0 ? '<div class="rep-line"><b>등급 혜택</b><span>' + RANKS.slice(1, rIdx + 1).map(function (r2) { return r2.perk; }).join(' · ') + '</span></div>' : '') +
      '<div class="rep-line"><b>🏷 대표 칭호</b><span>' + (heroTitleNow() ? '🏷 ' + heroTitleNow() + ' · HUD에 표시 중' : '주간 도전 달성·알람 도감 28종 완성으로 받습니다') + '</span><span class="r">' + (S.titles || []).length + ' / ' + TITLES.length + '</span></div>' +
      '<div class="title-picks">' + TITLES.map(function (tt) {
        var ownT = (S.titles || []).indexOf(tt) >= 0;
        if (!ownT) return '<span class="title-pick off">🔒 ' + tt + '</span>';
        var onT = heroTitleNow() === tt;
        return '<button type="button" class="title-pick' + (onT ? ' on' : '') + '" data-act="title" data-id="' + tt + '">' + (onT ? '✓ ' : '') + tt + '</button>';
      }).join('') + '</div>' +
      (rk.next && rk.next.perk ? '<div class="rep-line"><b>다음 혜택</b><span>' + rk.next.name + ' 달성 시</span><span class="r">' + rk.next.perk + '</span></div>' : '') +
      '<div class="rep-line"><b>🧠 작업자 사기</b><span>' + (mo >= 75 ? '매우 높음 · 품질·알람 우대' : mo >= 60 ? '좋음' : mo >= 45 ? '보통' : mo >= 30 ? '낮음 · 알람 잦아짐' : '매우 낮음 · 품질 하락') +
      ' · A등급 확률 ' + Math.round(gradeChance() * 100) + '%</span><span class="r">' + mo + '/100</span></div>' +
      '<div class="life-bar big"><i class="' + (mo < 40 ? 'warn' : '') + '" style="width:' + mo + '%"></i></div>' +
      (ml.length ? '<div class="moodlets">' + ml.map(function (m2) {
        return '<span class="moodlet ' + (m2.val >= 0 ? 'up' : 'down') + '">' + escHtml(m2.ico) + ' ' + escHtml(m2.label) + ' ' + (m2.val >= 0 ? '+' : '') + m2.val + '</span>';
      }).join('') + '</div>' : '<p class="set-note" style="margin:6px 4px 0">최근 무드렛이 없습니다. 알람 조치·수주 납품으로 사기가 오르고, 클레임·야간 근무·적체로 떨어집니다.</p>') +
      '<p class="set-note" style="margin:6px 4px 0">사기는 기준선 ' + moraleBase() + '(복지·교육 Lv.' + (S.welfare || 0) + ' → +4/Lv)을 기준으로 완만히 돌아오며, 사기 1점당 A등급 확률 ±0.07%p·알람 간격 ∓0.25%가 됩니다.</p></div>');

    /* 품질 등급 (v3.7 — 브랜드 품질 · 불량 분석 · 콤보 피버) */
    var hasQ = tot > 0;
    var bv = Math.max(0, Math.min(100, S.brand == null ? 60 : S.brand));
    h.push('<div class="rep-sec"><h3>품질 등급 · 브랜드 품질</h3>' +
      '<div class="grade-bar">' +
      '<i style="width:' + pa + '%;background:#25c169"></i>' +
      '<i style="width:' + pb + '%;background:#ffb020"></i>' +
      '<i style="width:' + pc + '%;background:#ff5f5f"></i></div>' +
      '<div class="grade-legend">' +
      '<span><i class="sw" style="background:#25c169"></i>A ' + pa + '% (' + qa.A.toLocaleString('ko-KR') + ')</span>' +
      '<span><i class="sw" style="background:#ffb020"></i>B ' + pb + '%</span>' +
      '<span><i class="sw" style="background:#ff5f5f"></i>C ' + pc + '%</span></div>' +
      '<div class="rep-line" style="margin-top:7px"><b>🏷 브랜드 품질</b><span>납품 품질·클레임·5S 반영 · 단가 ' + (brandMul() >= 1 ? '+' : '') + Math.round((brandMul() - 1) * 100) + '%</span><span class="r">' + Math.round(bv) + '/100</span></div>' +
      '<div class="life-bar big"><i class="' + (bv < 40 ? 'warn' : '') + '" style="width:' + bv + '%"></i></div>' +
      '<div class="rep-line"><b>🔬 불량 분석</b><span>재작업 복구 누적 ' + (S.reworkData || 0) + '건 · A등급 +' + (reworkBonus() * 100).toFixed(1) + '%p (10건마다 +0.5%p·최대 +3%p)</span><span class="r">' + (reworkBonus() > 0 ? '+' + (reworkBonus() * 100).toFixed(1) + '%p' : '–') + '</span></div>' +
      '<p class="set-note" style="margin:8px 4px 0">' +
      (hasQ ? 'A등급 확률 ' + Math.round(gradeChance() * 100) + '% · 마모가 쌓이면 B/C가 늘어납니다.' : '아직 생산 기록이 없습니다 · 첫 단품을 출하하면 등급이 쌓입니다.') +
      ' 콤보 ×5부터 <b>피버</b>로 단가가 최대 +15% 오릅니다' + (S.combo >= 5 ? ' (현재 ×' + S.combo + ' 🔥+' + Math.round((feverMul() - 1) * 100) + '%)' : '') + '.' +
      '</p></div>');

    /* v3.4 설비종합효율 OEE — v3.5부터 최근 2분 창 기준 */
    var oe = computeOEE();
    h.push('<div class="rep-sec"><h3>설비종합효율 (OEE)</h3>' +
      '<div class="oee-top"><b>' + (oe.has ? Math.round(oe.oee * 100) + '%' : '–') + '</b><span>가동률 × 성능 × 품질</span>' +
      '<em>' + (oe.has ? (oe.scope === 'win' ? '최근 ' + Math.round(oe.span) + '초' : '누적') + ' · 이론 택트 ' + oe.th.toFixed(1) + 's' : '데이터 수집 중') + '</em></div>' +
      wearRow('가동률 A', oe.A * 100) +
      wearRow('성능 P', oe.P * 100) +
      wearRow('품질 Q', oe.Q * 100) +
      '<p class="set-note" style="margin:6px 4px 0">OEE = 가동률 × 성능 × 품질. 최근 2분의 정지(알람·금형 교체·연마)와 품질 등급 손실을 한 숫자로 보여줍니다.</p></div>');

    /* 라인 현황 */
    var ls = sf && sf.laneStatus ? sf.laneStatus() : [];
    var lh = '<div class="rep-sec"><h3>라인 현황</h3>';
    var names = { P: '단품(프레스)', A: 'BIW A라인', B: 'BIW B라인' };
    ls.forEach(function (l) {
      if (!l.built) {
        lh += '<div class="rep-line"><i class="led off"></i><b>' + names[l.id] + '</b><span>미착공</span><span class="r">–</span></div>';
        return;
      }
      var stop = l.stopped;
      /* v3.8 — 정지 사유를 구분(전력 차단·금형 수명 소진·금형 작업을 모두 '알람 정지'로 묶었다) */
      var stopTxt = l.dieStop ? '금형 교체' : (l.pressStop ? '금형 연마 필요' : ((S.breaker || 0) > 0 ? '전력 차단' : '알람 정지'));
      lh += '<div class="rep-line"><i class="led' + (stop ? ' stop' : '') + '"></i><b>' + names[l.id] + '</b>' +
        '<span>' + (stop ? stopTxt : '가동 중') + '</span>' +
        '<span class="r">택트 ' + l.cycle.toFixed(1) + 's</span></div>';
    });
    lh += '</div>';
    h.push(lh);

    /* v3.4 생산·수익 추이 */
    h.push('<div class="rep-sec"><h3>생산 추이 · 최근 2분</h3>' + histSvg() + '</div>');

    /* v3.5 금형 타발 수명 · 연마 */
    var dh = '<div class="rep-sec"><h3>금형 타발 수명 · 연마</h3>';
    var lp = lifeOfCurrent();
    dh += '<div class="rep-line"><b>' + dieDef().ico + ' ' + dieDef().name + '</b><span>' + dieLifeStrokes(S.die) + ' / ' + dieLifeMax(S.die) + '타' +
      (lp >= 1 ? ' · 한계' : lp >= 0.8 ? ' · 연마 권장' : ' · 정상') + '</span><span class="r">' + Math.round(lp * 100) + '%</span></div>';
    dh += '<div class="life-bar big"><i class="' + (lp >= 0.8 ? 'warn' : '') + '" style="width:' + Math.min(100, lp * 100).toFixed(0) + '%"></i></div>';
    dh += '<div class="rep-line"><b>연마 비용</b><span>누적 ' + ((S.polish && S.polish[S.die]) || 0) + '회 · 회차마다 +35%</span><span class="r">' + won(polishCost(S.die)) + '</span></div>';
    dh += '<div class="rep-line"><b>SMED 퀵체인지</b><span>금형 교체·연마 준비</span><span class="r">Lv.' + (S.smed || 0) + ' · ' + dieSwapSec() + 's</span></div>';
    dh += '<div class="rep-line"><b>초물 검사</b><span>금형 장착·연마 후 첫 2타 A등급 보장</span><span class="r">' + ((S.firstOff || 0) > 0 ? '대기 ' + S.firstOff + '타' : '–') + '</span></div>';
    dh += '<div class="rep-line"><b>자동 연마</b><span>수명 95% 또는 SPC 추세 이상 · 수수료 +15%</span><span class="r">' + (S.autoPolish ? '켜짐' : '꺼짐') + '</span></div>';
    dh += '<div class="rep-line"><b>새 금형 구매</b><span>연마 ' + ((S.polish && S.polish[S.die]) || 0) + '회 · 연마 ' + REBUY_MIN_POLISH + '회부터 · 연마 이력 초기화</span><span class="r">' + won(rebuyCost(S.die)) + '</span></div>';
    dh += '<p class="set-note" style="margin:6px 4px 0">금형은 타발할수록 마모되어 70%부터 판넬 치수가 흔들리고 A등급이 떨어집니다. 85%부터 연마를 준비하고, 연마비가 오르면 상점 3 금형 창고에서 <b>새 금형</b>으로 바꾸세요.</p></div>';
    h.push(dh);

    /* v3.5 SPC 관리도 — v3.7 Nelson 8규칙 */
    var sp = spcStats();
    var cpk = sp ? sp.cpk : 0;
    var cpkCls = cpk >= 1.33 ? 'ok' : cpk >= 1.0 ? 'warn' : 'bad';
    var ruleOn = {};
    (sp ? sp.rules : []).forEach(function (rr) { ruleOn[rr.r] = 1; });
    var rchips = '<div class="spc-rules">' + [1, 2, 3, 4, 5, 6, 7, 8].map(function (rn) {
      return '<span class="rule-chip' + (ruleOn[rn] ? ' on' : '') + '" title="' + NELSON[rn] + '">N' + rn + '</span>';
    }).join('') + '</div>';
    h.push('<div class="rep-sec"><h3>SPC 치수 관리도 · Nelson 8규칙</h3>' + spcSvg() +
      '<div class="spc-kpi"><div><label>공정 능력 Cpk</label><b class="' + cpkCls + '">' + (sp ? cpk.toFixed(2) : '–') + '</b></div>' +
      '<div><label>Cp</label><b>' + (sp ? sp.cp.toFixed(2) : '–') + '</b></div>' +
      '<div><label>이상 규칙</label><b class="' + (sp && sp.rules.length ? 'warn' : 'ok') + '">' + (sp ? (sp.rules.length ? sp.rules.map(function (rr) { return 'N' + rr.r; }).join(' ') : '안정') : '–') + '</b></div></div>' +
      rchips +
      '<div class="rep-line"><b>📐 SPC 연속 스트릭</b><span>SPC 전용 미션을 연속 해결하면 보상 +10%/연속(최대 +' + (SPC_STREAK_STEP * SPC_STREAK_MAX * 100) + '%) · 오답 시 리셋 · 규칙별 난도 보상 N1 ×1.00 → N8 ×1.35</span><span class="r">' + (S.spcStreak || 0) + ' / ' + SPC_STREAK_MAX + '</span></div>' +
      '<p class="set-note" style="margin:6px 4px 0">' +
      (sp ? ((sp.rules.length ? '⚠ 감지: ' + sp.rules.map(function (rr) { return '규칙 ' + rr.r + '(' + rr.label + ')'; }).join(', ') + '. ' : 'Nelson 8규칙 이상 없음 · ') +
        (cpk < 1.0 ? 'Cpk 1.00 미만 · 규격 이탈 위험. 금형 연마 또는 택트 하향으로 산포를 줄이세요.' :
          (sp.trend ? '6타 연속 상승(공구 마모 추세) · 연마 시점입니다.' : '공정이 규격 안에서 안정적입니다. Cpk 1.33 이상을 유지하세요.'))) : '아직 샘플이 부족합니다.') + '</p></div>');

    /* v3.5 전력 · 에너지 */
    var kw = powerKw(), kwhNow = shiftPowerKwh(), pR = powerRate();
    var costNow = Math.round(kwhNow * pR);
    var altRate = S.shift.night ? POWER_RATE.day : POWER_RATE.night * (S.nightAuto ? NIGHT_AUTO_RATE_MUL : 1);
    var diff = Math.round(kwhNow * altRate) - costNow;
    var cKw = contractKw(), overNow = powerOverKw(), pkKw = Math.max(S.peakKw || 0, kw);
    var ph = '<div class="rep-sec"><h3>전력 · 에너지 · 계약전력</h3>';
    var drEff = !!(S.shift && S.shift.dr), naEff = !!(S.shift && S.shift.nightAuto);
    ph += '<div class="rep-line"><b>계약전력</b><span>Lv.' + (S.contractLv || 0) + ' / ' + CONTRACT_MAX + ' · 최대 ' + (CONTRACT_BASE + CONTRACT_STEP * CONTRACT_MAX) + 'kW</span><span class="r" style="color:' + (overNow > 0 ? '#ff8f8f' : '#8ff0b6') + '">' + cKw + ' kW</span></div>';
    ph += '<div class="rep-line"><b>현재 부하</b><span>' + (S.od.on ? '오버드라이브 +25%' : '프레스·로봇·유틸리티') + (overNow > 0 ? ' · 계약 초과 +' + overNow + 'kW' : ' · 예비 ' + Math.max(0, cKw - kw) + 'kW') + '</span><span class="r">' + kw + ' kW</span></div>';
    ph += '<div class="rep-line"><b>최대수요</b><span>피크 부하 · 초과 시 ' + won(CONTRACT_EXCESS_PER_KW) + '/kW 부가금</span><span class="r" style="color:' + (pkKw > cKw ? '#ff8f8f' : '#8ff0b6') + '">' + pkKw + ' kW' + (pkKw > cKw ? ' (+' + (pkKw - cKw) + ')' : '') + '</span></div>';
    ph += '<div class="rep-line"><b>수요 관리</b><span>' + ((S.breaker || 0) > 0 ? '⚡ 차단기 트립 · ' + Math.ceil(S.breaker) + '초 뒤 재투입' : (overNow > 0 ? '초과 지속 ' + Math.min(OVER_TRIP_SEC, Math.floor(S.overT || 0)) + '/' + OVER_TRIP_SEC + 's → 차단기 트립' : '계약전력 이내 정상')) + '</span><span class="r" style="color:' + (overNow > 0 || (S.breaker || 0) > 0 ? '#ff8f8f' : '#8ff0b6') + '">' + ((S.breaker || 0) > 0 ? '차단' : (overNow > 0 ? '초과' : '정상')) + '</span></div>';
    ph += '<div class="rep-line"><b>교대 사용량</b><span>8시간 가동 환산</span><span class="r">' + kwhNow.toFixed(1) + ' kWh</span></div>';
    ph += '<div class="rep-line"><b>단가</b><span>' + (S.shift.night ? '야간 경부하' : '주간 최대부하') + ' · 산업용(을) 고압A</span><span class="r">' + pR.toFixed(1) + '원/kWh</span></div>';
    ph += '<div class="rep-line"><b>이번 교대 요금</b><span>정산 시 차감</span><span class="r">' + won(costNow) + '</span></div>';
    ph += '<div class="rep-line"><b>' + (S.shift.night ? '주간 전환 시' : '야간 전환 시') + '</b><span>' + (S.shift.night ? '최대부하 적용' : '경부하 할인') + '</span><span class="r " style="color:' + (diff > 0 ? '#ff8f8f' : '#8ff0b6') + '">' + (diff > 0 ? '+' : '−') + won(Math.abs(diff)) + '</span></div>';
    if (S.lastPower) ph += '<div class="rep-line"><b>지난 정산</b><span>' + (S.lastPower.night ? '야간' : '주간') + ' · ' + S.lastPower.kwh.toFixed(1) + ' kWh' + (S.lastPower.peak ? ' · 피크 ' + S.lastPower.peak + 'kW' + (S.lastPower.excess ? ' (부과금 ' + won(S.lastPower.excess) + ')' : '') : '') + (S.lastPower.drBonus ? ' · DR +' + wonShort(S.lastPower.drBonus) : '') + (S.lastPower.drPenalty ? ' · DR 위약 −' + wonShort(S.lastPower.drPenalty) : '') + '</span><span class="r">' + won(S.lastPower.cost) + '</span></div>';
    /* v3.8 — 수요 응답(DR) · 심야 자동운전 · ESS 축전 */
    ph += '<div class="rep-line"><b>🤝 수요 응답</b><span>' + (drEff ? '이번 교대 예약됨 · 피크 ≤ 계약전력 납품 시 +' + wonShort(drReward()) + ' · 초과 시 −' + wonShort(DR_PENALTY) : '피크를 계약전력 이내로 묶으면 정산 보너스 +' + wonShort(drReward()) + ' · 초과 시 −' + wonShort(DR_PENALTY)) + (S.dr !== drEff ? (S.dr ? ' · 다음 교대부터 적용' : ' · 다음 교대 해제') : '') + '</span><button type="button" class="opt-toggle' + (S.dr ? ' on' : '') + '" data-act="dr">' + (S.dr ? '예약 켜짐' : '예약') + '</button></div>';
    ph += '<div class="rep-line"><b>🌙 심야 자동운전</b><span>' + (naEff ? '이번 교대 적용 중 · ' : '') + (S.nightAuto ? '야간 전력 단가 −10% (' + (POWER_RATE.night * NIGHT_AUTO_RATE_MUL).toFixed(1) + '원/kWh) · 22~08시 복귀 보상 80%' : '켜면 야간 경부하 단가 −10% · 심야(22~08시) 오프라인 가동 80%(기본 50%)') + (S.nightAuto !== naEff ? (S.nightAuto ? ' · 다음 교대부터 적용' : ' · 다음 교대 해제') : '') + '</span><button type="button" class="opt-toggle' + (S.nightAuto ? ' on' : '') + '" data-act="night">' + (S.nightAuto ? '켜짐' : '꺼짐') + '</button></div>';
    ph += '<div class="rep-line"><b>🔋 ESS 축전</b><span>' + ((S.essLv || 0) > 0 ? 'Lv.' + S.essLv + ' · 이번 교대 ' + (S.essUse || 0) + '/' + S.essLv + '회 방전' + (S.essLv >= 2 ? ' · 초과부과금 −25%' : '') : '미설치 · 상점 5 관리에서 차단기 트립을 흡수합니다') + '</span><span class="r">' + ((S.essLv || 0) > 0 ? (S.essLv - (S.essUse || 0)) + '회 남음' : '–') + '</span></div>';
    ph += '<p class="set-note" style="margin:6px 4px 0">교대 1회를 8시간 가동으로 환산했습니다. 단가는 한전 산업용(을) 고압A 겨울철 계시별(경부하 123.0 · 최대부하 204.6원/kWh) 기준입니다. <b>계약전력</b>을 넘는 부하가 ' + OVER_TRIP_SEC + '초 지속되면 차단기 트립으로 전 라인이 ' + BREAKER_SEC + '초 정지하며, 피크가 계약전력을 넘으면 교대 정산에 초과부가금이 붙습니다. 상점 5 관리의 <b>계약전력 증설</b>로 올리세요. <b>수요 응답</b>을 예약하면 피크를 계약전력 이내로 유지한 교대에 계약전력×' + won(DR_REWARD_PER_KW) + ' 정산 보너스가 붙습니다.</p></div>';
    h.push(ph);

    /* v3.3 수주 */
    var oo = S.order;
    var oh = '<div class="rep-sec"><h3>수주 · 납품</h3>';
    if (oo) {
      var od = DIES[oo.die] || DIES.door;
      var mt = S.shift.match || 0;
      oh += '<div class="rep-line"><b>' + od.ico + ' ' + od.name + '</b><span>' +
        (S.die === oo.die ? '금형 일치' : '금형 교체 필요') + '</span><span class="r">' + mt + ' / ' + oo.qty + '</span></div>';
      oh += '<div class="rep-line"><b>성공 보수</b><span>수주 달성 시</span><span class="r">' + won(oo.pay) + '</span></div>';
      oh += '<div class="rep-line"><b>위약금</b><span>미달 시 최대</span><span class="r">−' + won(oo.fine) + '</span></div>';
      /* v3.5 — 수주 품질 요건 */
      var kk2 = OFFER_KINDS[oo.kind] || OFFER_KINDS.std;
      var qm = oo.qmin != null ? oo.qmin : kk2.qmin;
      var qb2 = oo.qbonus != null ? oo.qbonus : kk2.qbonus;
      var qq2 = S.shiftQa || { A: 0, B: 0, C: 0 };
      var qtn = (qq2.A || 0) + (qq2.B || 0) + (qq2.C || 0);
      var aNow = qtn ? Math.round((qq2.A || 0) / qtn * 100) : 0;
      var qPass = !qtn || aNow / 100 >= qm - 0.0001;
      oh += '<div class="rep-line"><b>품질 요건</b><span>A등급 ' + Math.round(qm * 100) + '% 이상 · 현재 ' +
        (qtn ? aNow + '%' : '–') + '</span><span class="r" style="color:' + (qPass ? '#8ff0b6' : '#ff8f8f') + '">+' + Math.round(qb2 * 100) + '%</span></div>';
      oh += '<div class="rep-line"><b>납기</b><span>교대 ' + S.shift.n + ' 종료까지</span><span class="r">' + Math.max(0, Math.ceil(S.shift.left)) + 's</span></div>';
      /* v3.6 — 납품 예측 */
      var fcp = forecastFor(oo);
      if (fcp) oh += '<div class="rep-line"><b>납품 예측</b><span>택트 ' + fcp.cyc.toFixed(1) + 's' + (fcp.swap ? ' · 교체 ' + fcp.swap + 's' : '') + ' · 필요 택트 ' + (fcp.needTakt > 0 ? fcp.needTakt.toFixed(1) : '0.0') + 's/EA</span><span class="r" style="color:' + (fcp.ok ? '#8ff0b6' : '#ff8f8f') + '">예상 ' + fcp.est + '/' + fcp.qty + (fcp.ok ? ' · 달성 가능' : ' · 미달 위험') + '</span></div>';
    } else {
      oh += '<div class="rep-line"><b>수주 없음</b><span>다음 교대에 발주</span><span class="r">–</span></div>';
    }
    oh += '<div class="rep-line"><b>🏅 협력사 등급</b><span>' + repTitle() + ' · 누적 신뢰 ' + (S.rep || 0) + '</span><span class="r">보수 +' + Math.round(repMul() * 100 - 100) + '%</span></div>';
    if (S.market) {
      oh += '<div class="rep-line"><b>📈 시장 시황</b><span>' + (DIES[S.market.die] || DIES.door).name + ' 수요</span><span class="r">+' + Math.round((S.market.mul - 1) * 100) + '%</span></div>';
    }
    if (hasRes('r_market') && S.nextMarket) {
      oh += '<div class="rep-line"><b>📈 다음 시황</b><span>' + (DIES[S.nextMarket.die] || DIES.door).name + ' 수요 · 시장 예측 연구</span><span class="r">+' + Math.round((S.nextMarket.mul - 1) * 100) + '%</span></div>';
    }
    if (S.perk && PERK_BY_ID[S.perk]) {
      oh += '<div class="rep-line"><b>🎁 교대 특성</b><span>이번 교대 적용 중</span><span class="r">' + PERK_BY_ID[S.perk].name + '</span></div>';
    }
    /* v3.8 — 조례 · 교대 특성 · 공장 등급 시너지 */
    var synList = synergyList();
    oh += '<div class="rep-line"><b>⚡ 시너지</b><span>' + (synList.length ? synList.map(function (s) { return s.name + ' (' + s.desc + ')'; }).join(' · ') : '조례 · 교대 특성 · 공장 등급 · 현장 반장을 조합하면 시너지가 열립니다 (품질×정밀검사 · 안전×신속대응 · 야간×택트 · 3급×예방정비 · 반장×조례 4종)') + '</span><span class="r">' + (synList.length ? synList.length + '개' : '–') + '</span></div>';
    /* v3.7 — 번개 수주 연속 콤보 · 스폰서 보너스 미션 */
    var fStr = S.flashStreak || 0;
    oh += '<div class="rep-line"><b>⚡ 번개 연속</b><span>' + (S.flash ? '진행 중 ' + S.flash.prog + '/' + S.flash.qty + 'EA · ' + Math.max(0, Math.ceil(S.flash.left)) + 's' : '번개 수주는 교대마다 28% 확률로 발생') + '</span><span class="r">' + (fStr > 0 ? '연속 ×' + fStr + ' · 보상 +' + Math.round(Math.min(4, fStr) * 25) + '%' : '×0') + '</span></div>';
    var spd2 = sponsorDef();
    oh += '<div class="rep-line"><b>🤝 스폰서 미션</b><span>' + (spd2 ? spd2.ico + ' ' + spd2.name + ' — ' + spd2.desc : '이번 교대는 스폰서 미션이 없습니다') + '</span><span class="r">' + (spd2 ? '+' + wonShort(spd2.reward) : '–') + '</span></div>';
    oh += '</div>';
    h.push(oh);

    /* v3.7 — 납품 컬렉션 바구니 (Stardew Valley Community Center) */
    if (!S.bundle) S.bundle = { doorA: 0, hood: 0, fender: 0, roof: 0, bodies: 0, claimed: [] };
    var bh2 = '<div class="rep-sec"><h3>납품 컬렉션 바구니 ' + (S.bundle.claimed || []).length + ' / ' + BUNDLES.length + '</h3>';
    BUNDLES.forEach(function (bd) {
      var got = (S.bundle.claimed || []).indexOf(bd.id) >= 0;
      var pr = bundleProg(bd);
      var pct = Math.min(100, Math.round(pr / bd.need * 100));
      bh2 += '<div class="week-row bundle-row"><b>' + bd.ico + ' ' + bd.name + '</b><span class="wb"><i class="' + (got ? 'ok' : '') + '" style="width:' + pct + '%"></i></span><em>' + pr + '/' + bd.need + ' ' + bd.unit + (got ? ' ✓' : ' · ' + wonShort(bd.reward)) + '</em></div>';
    });
    bh2 += '<p class="set-note" style="margin:6px 4px 0">' + BUNDLES.map(function (bd) { return bd.name + ' = ' + bd.desc; }).join(' · ') + '. 바구니를 채우면 보상과 사기 +3을 받습니다.</p></div>';
    h.push(bh2);

    /* 소모품 */
    h.push('<div class="rep-sec"><h3>소모품 · 예방정비</h3>' +
      '<div class="rep-line"><b>유지보수율</b><span>100 − 최대 마모 · 75% 미만이면 고장 위험으로 알람 간격 −최대 18%</span><span class="r" style="color:' + (maintPct() < 75 ? '#ff8f8f' : '#8ff0b6') + '">' + Math.round(maintPct()) + '%</span></div>' +
      wearRow('프레스 금형', S.wear.press || 0) + wearRow('헴 다이 R', S.wear.hem) +
      wearRow('스폿 팁', S.wear.pweld) + wearRow('실러 노즐', S.wear.sealer) +
      '<p class="set-note" style="margin:6px 4px 0">정비 키트 ' + won(kitCost()) + ' · 상점 4번 항목에서 교체합니다.</p></div>');

    /* v3.4 공정 숙련도 */
    var mh = '<div class="rep-sec"><h3>공정 숙련도</h3>';
    var land = {};
    activePCells().forEach(function (id) { land[id] = 1; });
    activeACells().forEach(function (id) { land[id] = 1; });
    ['press', 'ds', 'hem', 'pweld', 'pqc', 'biw_in', 'jig', 'spot', 'sealer', 'stud', 'inspect', 'hang'].forEach(function (id) {
      if (!land[id]) return;
      var lv = masteryLvOf(id), xp = (S.mastery && S.mastery[id]) || 0;
      var next = MAS_LV[lv] || MAS_LV[MAS_LV.length - 1];
      var prev = lv > 0 ? MAS_LV[lv - 1] : 0;
      var pm = lv >= 5 ? 100 : Math.max(0, Math.min(100, Math.round((xp - prev) / Math.max(1, next - prev) * 100)));
      mh += '<div class="mas-row"><b>' + (CELL_MASTERY_NAME[id] || id) + '</b><span class="mb"><i style="width:' + pm + '%"></i></span><em>Lv.' + lv + (lv < 5 ? ' · ' + xp + '/' + next : ' MAX') + '</em></div>';
    });
    mh += '<p class="set-note" style="margin:6px 4px 0">스테이션을 실제로 통과한 유닛만큼 숙련도가 쌓입니다. 레벨당 작업 시간 −1.5% · 단품 A등급 +0.3%p.</p></div>';
    h.push(mh);

    /* v3.8 — 작업조 육성 (주간조 / 야간조) */
    var tmh = '<div class="rep-sec"><h3>작업조 육성 · 주간조 / 야간조</h3>';
    [['day', '☀️ 주간조'], ['night', '🌙 야간조']].forEach(function (t) {
      var tk = t[0], txp = teamXp(tk), tlv = teamLvOf(tk);
      var tnx = TEAM_LV[tlv] || TEAM_LV[TEAM_LV.length - 1], tpv = tlv > 0 ? TEAM_LV[tlv - 1] : 0;
      var tpm = tlv >= TEAM_LV.length ? 100 : Math.max(0, Math.min(100, Math.round((txp - tpv) / Math.max(1, tnx - tpv) * 100)));
      tmh += '<div class="mas-row"><b>' + t[1] + (teamKey() === tk ? ' ●' : '') + '</b><span class="mb"><i style="width:' + tpm + '%"></i></span><em>Lv.' + tlv + (tlv < TEAM_LV.length ? ' · ' + txp + '/' + tnx : ' MAX') + '</em></div>';
    });
    tmh += '<p class="set-note" style="margin:6px 4px 0">교대를 마칠 때마다 그 조가 XP를 얻습니다(기본 2 · 납품 +2 · 품질 충족 +1). 레벨당 단가 +0.8% · A등급 +0.3%p · 알람 보상 +3%. 현재 교대 조: ' + (teamKey() === 'night' ? '야간조' : '주간조') + ' Lv.' + teamLv() + '.</p></div>';
    h.push(tmh);

    /* v3.3 재작업 */
    h.push('<div class="rep-sec"><h3>품질 · 재작업</h3>' +
      '<div class="rep-line"><b>재작업 부스</b><span>' + (S.lines.rework ? '가동 중 · 1건/' + REWORK_SEC + 's' : '미설치 · 상점 1번 항목') + '</span><span class="r">' + (S.lines.rework ? 'ON' : '–') + '</span></div>' +
      '<div class="rep-line"><b>대기</b><span>C등급 복구 대기</span><span class="r">' + S.rework.q + '건</span></div>' +
      '<div class="rep-line"><b>복구</b><span>누적 재작업 수량</span><span class="r">' + S.rework.fixed + '건</span></div>' +
      '<div class="rep-line"><b>손실</b><span>등급 하락으로 놓친 금액</span><span class="r">' + wonShort(S.rework.lost || 0) + '</span></div></div>');

    /* 교대 (v3.7 — 다음 교대 단가 %를 야간 조례까지 반영, 알람 카운트다운 상태 구분) */
    var nxtNight = (S.shift.n + 1) % 2 === 0;
    var nxtTxt = nxtNight ? '야간 · 단가 +' + Math.round((nightMul() - 1) * 100) + '% · 전력 −40%' : '주간';
    var nxState = curMission ? '알람 정지' : ((S.breaker || 0) > 0 ? '전력 차단' : (S.dieT > 0 ? '금형 작업 중' : '알람 ' + Math.max(0, Math.ceil(alarmGap - alarmTimer)) + 's'));
    h.push('<div class="rep-sec"><h3>교대 · 근무</h3>' +
      '<div class="rep-line"><b>' + (S.shift.night ? '🌙 야간' : '☀️ 주간') + '</b><span>교대 ' + S.shift.n + ' 진행 중</span>' +
      '<span class="r">' + (S.order ? (S.shift.match || 0) : S.shift.prod) + ' / ' + (S.order ? S.order.qty : S.shift.goal) + '</span></div>' +
      '<div class="rep-line"><b>누적 교대</b><span>완료 ' + S.shifts + '회</span><span class="r">최고 ' + S.shiftBest + ' EA</span></div>' +
      '<div class="rep-line"><b>🔧 이번 교대 금형 교체</b><span>무교체 주간 도전 판정 · 교체할수록 불리</span><span class="r">' + (S.shift.swaps || 0) + '회</span></div>' +
      '<div class="rep-line"><b>다음 교대</b><span>' + nxtTxt + '</span><span class="r">' + nxState + '</span></div>' +
      '<div class="rep-line"><b>난이도 적응</b><span>잘 풀수록 알람이 잦아짐</span><span class="r">' + (S.diff > 0 ? '+' : '') + S.diff + '</span></div>' +
      /* v3.8 — 작업조 · 공장 견학 */
      '<div class="rep-line"><b>👷 작업조</b><span>' + (S.shift.night ? '야간조' : '주간조') + ' Lv.' + teamLv() + ' · 단가 +' + (0.8 * teamLv()).toFixed(1) + '% · A등급 +' + (0.3 * teamLv()).toFixed(1) + '%p · 알람 +' + (3 * teamLv()) + '%</span><span class="r">' + teamXp(teamKey()) + ' XP</span></div>' +
      '<div class="rep-line"><b>🏭 공장 견학</b><span>' + (S.shift && S.shift.tour ? '이번 교대 예약됨 · 납품·품질 충족·알람 오답 0이면 +' + wonShort(tourReward()) + ' · 브랜드 +' + TOUR_BRAND : (S.tour ? '다음 교대 예약됨 · ' : '') + '예약 시 무결점 교대에 +' + wonShort(tourReward()) + ' · 브랜드 +' + TOUR_BRAND + ' · 누적 ' + (S.tourN || 0) + '회') + '</span><button type="button" class="opt-toggle' + (S.tour ? ' on' : '') + '" data-act="tour">' + (S.tour ? '다음 예약됨' : '다음 교대 예약') + '</button></div>' +
      '<div class="rep-line"><b>명예</b><span>프레스티지 점수 · 명예 특허 ×' + (S.honorPat || 0) + ' (+' + (S.honorPat || 0) + '% 단가)</span><span class="r">' + S.honor.toLocaleString('ko-KR') + '점</span></div></div>');

    /* v3.5 예지보전 · 권장 조치 */
    var nx = Math.max(0, alarmGap - alarmTimer);
    var remain = Math.max(0, Math.ceil(dieLifeMax(S.die) - dieLifeStrokes(S.die)));
    var mh2 = '<div class="rep-sec"><h3>예지보전 · 다음 고장 예측</h3>';
    mh2 += '<div class="rep-line"><b>다음 알람</b><span>난이도 적응 ' + (S.diff > 0 ? '+' : '') + S.diff + ' · 간격 ' + Math.round(alarmGap) + 's</span><span class="r">' + (curMission ? '정지 중' : ((S.breaker || 0) > 0 ? '전력 차단' : (S.dieT > 0 ? '금형 작업 중' : '약 ' + Math.ceil(nx) + 's'))) + '</span></div>';
    mh2 += '<div class="rep-line"><b>금형 잔여</b><span>' + dieDef().name + '</span><span class="r">' + remain + '타 · ' + Math.round(lifeOfCurrent() * 100) + '%</span></div>';
    mh2 += '<div class="rep-line"><b>소모품 최대</b><span>프레스·헴·스폿·실러 중</span><span class="r">' + Math.round(wearMax()) + '%</span></div>';
    mh2 += '<div class="rep-line"><b>재작업 대기</b><span>' + (S.lines.rework ? '부스 1건/' + REWORK_SEC + 's' : '부스 미설치') + '</span><span class="r">' + (S.rework ? S.rework.q : 0) + '건</span></div>';
    mh2 += '<div class="advice"><i>권장 조치</i><b>' + adviceLine() + '</b></div>';
    mh2 += '</div>';
    h.push(mh2);

    /* v3.5 주간 현장 목표 */
    var wk = ensureWeek(), wp = weekPts();
    var wh = '<div class="rep-sec"><h3>주간 현장 목표 · ' + wk.key + '</h3>';
    wh += '<div class="rep-line"><b>현장 포인트</b><span>단품×0.5 · 알람×3 · 교대×4 · 차체×8</span><span class="r">' + wp + ' pt</span></div>';
    WEEK_MILE.forEach(function (m, i) {
      var got = wk.claimed.indexOf(i) >= 0;
      var pct = Math.min(100, wp / m * 100);
      wh += '<div class="week-row"><b>' + (i + 1) + '단계 · ' + m + 'pt</b><span class="wb"><i class="' + (got ? 'ok' : '') + '" style="width:' + pct.toFixed(0) + '%"></i></span><em>' + wonShort(WEEK_REWARD[i]) + (got ? ' ✓' : '') + '</em></div>';
    });
    wh += '<p class="set-note" style="margin:6px 4px 0">주차가 바뀌면(월요일) 새 목표가 시작됩니다. 이번 주 ' + (wk.parts || 0) + 'EA납품 · 알람 ' + (wk.alarms || 0) + '건 · 교대 ' + (wk.shifts || 0) + '회.</p></div>';
    h.push(wh);

    /* v3.6 — 5S 현장 감사 */
    var la = S.lastAudit;
    var ah = '<div class="rep-sec"><h3>5S 현장 감사 · 4교대마다</h3>';
    if (la) {
      ah += '<div class="rep-line"><b>교대 ' + la.n + ' 감사</b><span>마모 ' + la.wear + '% · 수명 ' + la.life + '% · 재작업 ' + la.rework + '건</span><span class="r" style="color:' + (la.grade === 'C' ? '#ff8f8f' : '#8ff0b6') + '">' + la.grade + ' · ' + la.score + '점</span></div>';
      ah += '<div class="rep-line"><b>감사 보상</b><span>' + (la.reward >= 0 ? '현장 정리 우수' : '정리 미흡 패널티') + '</span><span class="r">' + (la.reward >= 0 ? '+' : '−') + wonShort(Math.abs(la.reward)) + '</span></div>';
    } else {
      ah += '<p class="set-note" style="margin:4px 4px 6px">다음 감사: 교대 ' + (Math.ceil((S.shifts + 1) / 4) * 4) + ' 종료 시 (S 90+ · A 75+ · B 60+ · C 패널티)</p>';
    }
    ah += '<p class="set-note" style="margin:6px 4px 0">마모·금형 수명·재작업 적체·품질 미달을 점수로 환산합니다. S +₩40만 · A +₩25만 · B +₩10만 · C −₩15만.</p></div>';
    h.push(ah);

    /* v3.6 — 공장 조례 */
    var oh2 = '<div class="rep-sec"><h3>공장 조례 · 1종 선택</h3><div class="ord-picks">';
    ORDINANCES.forEach(function (o2) {
      var on = S.ordinance === o2.id;
      oh2 += '<button type="button" class="ord-pick' + (on ? ' on' : '') + '" data-ord="' + o2.id + '"><b>' + o2.ico + ' ' + o2.name + '</b><span>' + o2.desc + '</span><em>' + (on ? '적용 중' : '선택') + '</em></button>';
    });
    oh2 += '</div><p class="set-note" style="margin:6px 4px 0">조례는 언제든 바꿀 수 있고 마지막에 고른 1종만 적용됩니다.</p></div>';
    h.push(oh2);

    /* v3.6 — 알람 코드 도감 */
    var codex = S.codex || [];
    var ch2 = '<div class="rep-sec"><h3>알람 코드 도감 ' + codex.length + ' / ' + MISSIONS.length + '</h3><div class="codex-grid">';
    MISSIONS.forEach(function (m2) {
      var got = codex.indexOf(m2.id) >= 0;
      /* v3.8 — SPC 전용 미션은 코드 앞머리가 모두 'SPC'라 구분되게 규칙 번호까지 표시 */
      var cTag = m2.special ? m2.code.replace('SPC · ', 'SPC ') : m2.code.split(' · ')[0];
      ch2 += '<span class="codex' + (got ? ' on' : '') + '"><b>' + cTag + '</b><i>' + (got ? m2.title : '???') + '</i></span>';
    });
    ch2 += '</div>' +
      '<div class="rep-line" style="margin-top:6px"><b>도감 마일스톤</b><span>' + CODEX_MILES.map(function (cm) {
        var gotM = (S.codexMile || []).indexOf(cm.n) >= 0;
        return cm.n + '종 ' + wonShort(cm.reward) + (gotM ? ' ✓' : '');
      }).join(' · ') + '</span><span class="r">' + (S.codexMile || []).length + '/' + CODEX_MILES.length + '</span></div>' +
      '<p class="set-note" style="margin:6px 4px 0">알람(SPC 전용 미션 포함)을 올바른 조치로 해결하면 해당 코드가 도감에 등록됩니다. 6·12·18·24·28종을 모으면 보상과 브랜드 상승이 있고, 28종을 완성하면 칭호 <b>' + TITLES[TITLES.length - 1] + '</b>을 받습니다.</p></div>';
    h.push(ch2);

    /* v3.9 — 공장 방송 · 기술 연구 · 현장 반장 · 스크랩 싱크 · 사내보 · 주간 도전 · 홍보 · 단기 대출 */
    var fh = '<div class="rep-sec"><h3>📣 공장 방송 · 체감 여론</h3>';
    if ((S.feed || []).length) {
      (S.feed || []).slice(-6).reverse().forEach(function (f) {
        fh += '<div class="rep-line"><i class="led"></i><b>' + escHtml(f.ico) + '</b><span>' + escHtml(f.msg) + '</span><span class="r">❤ ' + (f.likes || 0) + '</span></div>';
      });
      fh += '<p class="set-note" style="margin:6px 4px 0">교대·알람·연구·사내보 등 공장의 주요 사건이 방송에 쌓입니다. 호응(❤)은 브랜드·사기에서 나옵니다.</p>';
    } else {
      fh += '<p class="set-note" style="margin:4px 4px 6px">첫 교대가 끝나면 공장 방송에 소식이 올라옵니다.</p>';
    }
    fh += '</div>';
    h.push(fh);

    var rp = (S.research && S.research.pts) || 0;
    var rsh = '<div class="rep-sec"><h3>🔬 기술 연구 · ' + rp + ' pt</h3><div class="ord-picks">';
    RESEARCH.forEach(function (r) {
      var doneR = hasRes(r.id);
      var canR = !doneR && rp >= r.cost;
      rsh += '<button type="button" class="ord-pick' + (doneR ? ' on' : (canR ? '' : ' dim')) + '"' +
        (canR ? ' data-act="res" data-id="' + r.id + '"' : ' disabled') + '>' +
        '<b>' + r.ico + ' ' + r.name + '</b><span>' + r.desc + '</span><em>' + (doneR ? '완료 ✓' : r.cost + ' pt') + '</em></button>';
    });
    rsh += '</div><p class="set-note" style="margin:6px 4px 0">교대 완료(+2 · 납품 +1)·알람 조치(+1)·차체 완성(+1)으로 연구 포인트가 쌓입니다. 완료한 연구는 공장 인증 뒤에도 남습니다.</p></div>';
    h.push(rsh);

    var mgrSwapsUsed = (S.shift && S.shift.mgrSwaps) || 0;
    var mgrCanPay = S.money >= MGR_SWAP_COST;
    var mgrLv4Hint = {
      maint: 'Lv.4 승급: 예방 정비 특성과 마모 −10% 시너지',
      quality: 'Lv.4 승급: 정밀 검사 특성과 A등급 +3%p 시너지',
      speed: 'Lv.4 승급: 택트 최적화 특성과 택트 −3% 시너지',
      safety: 'Lv.4 승급: 신속 대응 특성과 알람 보상 +15% 시너지'
    };
    var mgh = '<div class="rep-sec"><h3>👷 현장 반장 · 1명 임명 · Lv.1~4</h3><div class="ord-picks">';
    var mgrCanAct = mgrSwapsUsed < 1 && mgrCanPay;
    MGRS.forEach(function (m) {
      var mLv = mgrLv(m.id), mXp = mgrXp(m.id);
      var mEffTxt = ' · Lv.' + mLv + '/' + MGR_LV.length + ' (효과 +' + Math.round(mLv * MGR_LV_STEP * 100) + '%)' + (mLv < MGR_LV.length ? ' · 다음 ' + mXp + '/' + MGR_LV[mLv] + ' XP' : ' · MAX');
      if (!mgrUnlocked(m.id)) {
        var wasM = (S.mgr === m.id);
        mgh += '<button type="button" class="ord-pick dim" disabled><b>' + m.ico + ' ' + m.name + (mLv > 0 ? ' · Lv.' + mLv : '') + '</b><span>' + m.desc + (wasM ? ' · 등급 회복까지 효과 대기' : '') + ' · ' + mgrLv4Hint[m.id] + '</span><em>' + RANKS[m.rank].name + ' 필요' + (wasM ? ' · 임명됨' : '') + '</em></button>';
      } else {
        var onM = hasMgr(m.id);
        var emLbl;
        if (onM) emLbl = mgrCanAct ? '임명 중 · 해임 −' + wonShort(MGR_SWAP_COST) : '임명 중';
        else if (mgrSwapsUsed >= 1) emLbl = '다음 교대';
        else if (!mgrCanPay) emLbl = '자금 부족';
        else emLbl = '임명 −' + wonShort(MGR_SWAP_COST);
        mgh += '<button type="button" class="ord-pick' + (onM ? ' on' : '') + (mgrCanAct ? '' : ' dim') + '"' + (mgrCanAct ? ' data-act="mgr" data-id="' + m.id + '"' : ' disabled') + '><b>' + m.ico + ' ' + m.name + (mLv > 0 ? ' · Lv.' + mLv : '') + '</b><span>' + m.desc + (onM ? mEffTxt : '') + ' · ' + mgrLv4Hint[m.id] + '</span><em>' + emLbl + '</em></button>';
      }
    });
    mgh += '</div><p class="set-note" style="margin:6px 4px 0">공장 등급이 오르면 새 반장이 열립니다(2급 정비 · 3급 품질 · 4급 생산 · 5급 안전). 한 번에 1명만 임명할 수 있고, 반장 교체·해임에는 인수인계 비용 ' + wonShort(MGR_SWAP_COST) + '이 들며 교대당 1회만 바꿀 수 있습니다(이번 교대 ' + mgrSwapsUsed + '/1회). 임명된 채 교대를 마치면 XP(기본 1 · 납품 +1)가 쌓여 Lv.1~4(' + MGR_LV.join('/') + ' XP)로 오르고 효과가 레벨당 +25% 강해집니다. <b>Lv.4 승급</b> 시 교대 특성과 연계 시너지가 열립니다(정비×예방 정비 · 품질×정밀 검사 · 생산×택트 최적화 · 안전×신속 대응). 등급이 내려가면 임명은 남지만 효과는 등급 회복까지 멈춥니다.</p></div>';
    h.push(mgh);

    var sk = S.sink || { pts: 0, coupons: 0, pat: 0 };
    var skNext = sinkNextCost();
    var skCan = (sk.pts || 0) >= skNext;
    var skBulk = sinkBulkPlan(5);
    var skh = '<div class="rep-sec"><h3>🔩 스크랩 싱크 · 쿠폰</h3>';
    skh += '<div class="rep-line"><b>싱크 포인트</b><span>수주 수량을 넘긴 잉여 단품이 자동 투입 · 다음 쿠폰 ' + skNext + ' pt</span><span class="r">' + (sk.pts || 0).toLocaleString('ko-KR') + ' pt</span></div>';
    skh += '<div class="rep-line"><b>🎫 쿠폰</b><span>' + (sk.coupons || 0) + '장 · 싱크 특허 ×' + (sk.pat || 0) + ' (영구 단가 +' + (sk.pat || 0) + '%) · 리롤 ×' + (S.rerollCoupons || 0) + ' · 번개 즉시완료 ×' + (S.flashAuto || 0) + ' · 번개 연장 대기 ×' + (S.flashExt || 0) + ' · 알람 부스트 ×' + (S.alarmBoost || 0) + '</span><span class="r">' + (sk.pat || 0) + ' / ' + SINK_PAT_MAX + '</span></div>';
    skh += '<div class="ord-picks" style="margin-top:6px">';
    skh += '<button type="button" class="ord-pick' + (skCan ? '' : ' dim') + '"' + (skCan ? ' data-act="sink-print"' : ' disabled') + '><b>🎫 쿠폰 인쇄</b><span>싱크 포인트 ' + skNext + ' pt를 쿠폰 1장으로</span><em>' + (skCan ? '인쇄' : '포인트 부족') + '</em></button>';
    skh += '<button type="button" class="ord-pick' + (skBulk.n > 0 ? '' : ' dim') + '"' + (skBulk.n > 0 ? ' data-act="sink-print-bulk"' : ' disabled') + '><b>🎫 쿠폰 일괄 인쇄 (최대 5장)</b><span>' + (skBulk.n > 0 ? '지금 최대 ' + skBulk.n + '장 · 합계 ' + skBulk.cost.toLocaleString('ko-KR') + ' pt' : '포인트가 모이면 한 번에 연속 인쇄합니다') + '</span><em>' + (skBulk.n > 0 ? skBulk.n + '장 인쇄' : '포인트 부족') + '</em></button>';
    SINK_SHOP.forEach(function (it) {
      var stS = sinkItemState(it);
      skh += '<button type="button" class="ord-pick' + (stS.ok ? '' : ' dim') + '"' + (stS.ok ? ' data-act="sink-buy" data-id="' + it.id + '"' : ' disabled') + '><b>' + it.ico + ' ' + it.name + '</b><span>' + it.desc + '</span><em>' + stS.why + '</em></button>';
    });
    skh += '</div><p class="set-note" style="margin:6px 4px 0">Satisfactory AWESOME Sink·Shop식 환급: 쿠폰은 인쇄할수록 비싸집니다(1~3장 500 · 이후 250×(⌈n/3⌉−1)²+1000 pt). 사용할 수 없는 상태(브랜드 최대·마모 15% 미만·최대 중첩·보관 한도)에서는 쿠폰이 소모되지 않습니다. <b>특성 리롤 쿠폰</b>은 교대 특성 3택1 화면에서(교대당 1회), <b>번개 즉시 완료 쿠폰</b>은 다음 번개 수주가 뜨면 조건 없이 완료됩니다.</p></div>';
    h.push(skh);

    var nw = S.news && NEWS_BY_ID[S.news.id] ? NEWS_BY_ID[S.news.id] : null;
    var nwh = '<div class="rep-sec"><h3>📰 공장 사내보 · ' + (S.news ? '제' + S.news.n + '호' : '발행 예정') + '</h3>';
    if (nw) {
      nwh += '<div class="rep-line"><b>' + nw.ico + ' ' + nw.head + '</b><span>' + nw.desc + (S.news.adj ? ' · 보도 조정됨' : '') + '</span><span class="r" style="color:' + (nw.tone === 'good' ? '#8ff0b6' : '#ff8f8f') + '">' + (nw.tone === 'good' ? '호평' : '악재') + '</span></div>';
      if (nw.tone === 'bad' && !S.news.adj) {
        var adjN = newsAdjUsed();
        var adjLeft = NEWS_ADJ_WEEK - adjN;
        if (adjLeft > 0) {
          var back = adjN >= 1;
          nwh += '<div class="ord-picks"><button type="button" class="ord-pick" data-act="news-adj"><b>🖊 보도 조정 (정정보도)' + (back ? ' · 2회째 여론 역풍' : '') + '</b><span>부정 기사의 효과를 되돌립니다 · ' + (back ? '브랜드 −' + NEWS_BACKLASH_BRAND + ' · 사기 −' + NEWS_BACKLASH_MORALE : '브랜드 −1') + ' · 이번 주 ' + adjN + '/' + NEWS_ADJ_WEEK + '회</span><em>' + (back ? '여론 역풍' : '브랜드 −1') + '</em></button></div>';
        } else {
          nwh += '<p class="set-note" style="margin:4px 4px 0;color:#ffb0a8">이번 주 보도 조정 한도(' + NEWS_ADJ_WEEK + '회)를 모두 썼습니다 · 다음 주에 다시 가능합니다.</p>';
        }
      }
    } else {
      nwh += '<p class="set-note" style="margin:4px 4px 6px">3교대마다 사내보가 발행됩니다. 호평은 사기·브랜드를 올리고 악재는 내립니다.</p>';
    }
    nwh += '<div class="rep-line"><b>🎁 다음 교대 버프</b><span>' + (S.newsBuff && NEWS_BUFF[S.newsBuff] ? NEWS_BUFF[S.newsBuff].ico + ' ' + NEWS_BUFF[S.newsBuff].name + ' — ' + NEWS_BUFF[S.newsBuff].desc : (S.shift && S.shift.newsBuff && NEWS_BUFF[S.shift.newsBuff] ? NEWS_BUFF[S.shift.newsBuff].ico + ' 이번 교대 적용 중 — ' + NEWS_BUFF[S.shift.newsBuff].desc : '호평 기사(품질상·설비 투자·무재해)가 나오면 다음 교대에 적용됩니다')) + '</span><span class="r">' + (S.shift && S.shift.newsBuff ? '적용 중' : (S.newsBuff ? '대기' : '–')) + '</span></div>';
    nwh += '<div class="rep-line"><b>🔥 열정 경영</b><span>' + (hasPassion() ? '여론 역풍 누적 ' + NEWS_PASSION_N + '회 → ' + S.passion + '교대 남음 · A등급 −' + Math.round(NEWS_PASSION_GRADE * 100) + '%p · 알람 보상 −' + Math.round(NEWS_PASSION_ALARM * 100) + '%' : '여론 역풍 누적 ' + (S.newsBackN || 0) + ' / ' + NEWS_PASSION_N + ' · 누적 시 ' + NEWS_PASSION_SHIFTS + '교대 열정 경영 페널티') + '</span><span class="r">' + (hasPassion() ? S.passion + '교대' : '–') + '</span></div>';
    nwh += '<p class="set-note" style="margin:6px 4px 0">기사는 공장 상태에 따라 고릅니다(브랜드가 높으면 호평, 마모·클레임·낮은 사기는 악재). 보도 조정은 이번 주 ' + newsAdjUsed() + '/' + NEWS_ADJ_WEEK + '회 사용 — 2회째는 여론 역풍이 붙습니다.</p></div>';
    h.push(nwh);

    var wkk = ensureWeek();
    var chd = CH_BY_ID[wkk.ch.id] || CHALLENGES[0];
    var chp = wkk.ch.done ? 100 : Math.min(100, Math.round((wkk.ch.prog || 0) / chd.target * 100));
    var chh = '<div class="rep-sec"><h3>🎯 주간 도전 · ' + chd.name + '</h3>' +
      '<div class="rep-line"><b>' + chd.ico + ' ' + chd.name + '</b><span>' + chd.desc + ' · 이번 주(' + wkk.key + ')</span><span class="r">' + (wkk.ch.done ? '달성 ✓' : (wkk.ch.prog || 0) + ' / ' + chd.target) + '</span></div>' +
      '<div class="life-bar big"><i style="width:' + chp + '%"></i></div>' +
      '<div class="rep-line"><b>🏷 칭호</b><span>' + (chd.title ? (wkk.ch.done ? '획득 ✓ ' : '달성 시 ') + chd.title : '이 도전에는 칭호가 없습니다') + '</span><span class="r">' + (chd.title && (S.titles || []).indexOf(chd.title) >= 0 ? '보유' : '–') + '</span></div>' +
      '<div class="rep-line"><b>보상</b><span>주차가 바뀌면 새 도전이 발행됩니다</span><span class="r">' + wonShort(chd.reward) + '</span></div></div>';
    h.push(chh);

    var campN2 = S.camp || 0;
    var cmpH = '<div class="rep-sec"><h3>📣 홍보 캠페인</h3>' +
      '<div class="rep-line"><b>예약 스택</b><span>다음 교대 납품 보수 +' + Math.round(CAMP_MUL * 100) + '%/회 (최대 ' + CAMP_MAX + '회) · 납품 시 브랜드 +1</span><span class="r">' + campN2 + ' / ' + CAMP_MAX + '</span></div>' +
      '<div class="ord-picks"><button type="button" class="ord-pick' + (campN2 < CAMP_MAX && S.money >= CAMP_PRICE ? '' : ' dim') + '"' + (campN2 < CAMP_MAX && S.money >= CAMP_PRICE ? ' data-act="campaign"' : ' disabled') + '><b>📣 홍보 캠페인 진행</b><span>다음 교대 납품 보수 +' + Math.round(CAMP_MUL * 100 * (campN2 + 1)) + '% (누적 기준) · 납품 시 브랜드 +1</span><em>' + wonShort(CAMP_PRICE) + '</em></button></div>' +
      '<p class="set-note" style="margin:6px 4px 0">Game Dev Tycoon식 하이프: 캠페인을 미리 사 둘수록 다음 교대 보수가 커지고, 납품하지 못하면 효과가 사라집니다.</p></div>';
    h.push(cmpH);

    var ln = S.loan;
    var cg = creditGrade();
    var lnh = '<div class="rep-sec"><h3>🏦 대출 · 신용 등급</h3>';
    lnh += '<div class="rep-line"><b>💳 신용 등급</b><span>' + cg.name + ' · ' + (S.credit == null ? CREDIT_INIT : S.credit) + '점 · 연체 ' + (S.overdueN || 0) + '회' + (loanLocked() ? ' · 신규 대출 잠김(신용 ' + CREDIT_LOCK + '점 미만)' : '') + (cg.key === 'A' ? ' · 이자 10% 할인' : (cg.key === 'B' || cg.key === 'C' ? ' · 설비 확장 대출은 신용 B(65점)부터' : '')) + '</span><span class="r" style="color:' + cg.color + '">' + cg.key + '</span></div>';
    if (ln && ln.left > 0) {
      var lnDef2 = loanDef(ln.kind);
      var lnPer = ln.per || lnDef2.per, lnPrin = ln.prin || lnDef2.prin;
      var loPay = loanPayoff(), loSaved = loanSaved();
      var baseDue2 = Math.min(lnPer, Math.round(ln.left * lnPer)) + (ln.extra || 0);
      var loDue = Math.max(0, baseDue2 - (ln.prepaid || 0));
      lnh += '<div class="rep-line"><b>' + lnDef2.ico + ' ' + lnDef2.name + '</b><span>교대마다 ' + wonShort(lnPer) + ' 상환 · 남은 ' + ln.left + '교대 (다음 회차 ' + wonShort(loDue) + ')</span><span class="r">' + ln.left + ' / ' + lnDef2.shifts + '</span></div>';
      if ((ln.extra || 0) > 0) lnh += '<div class="rep-line"><b>연체료</b><span>자금 부족으로 연체된 상환분에 붙은 추가금</span><span class="r" style="color:#ff8f8f">+' + won(ln.extra) + '</span></div>';
      if ((ln.prepaid || 0) > 0) lnh += '<div class="rep-line"><b>선상환 크레딧</b><span>연체 중 부분 상환액 적립 · 다음 회차와 조기 상환에서 차감됩니다</span><span class="r" style="color:#8ff0b6">−' + won(ln.prepaid) + '</span></div>';
      lnh += '<div class="ord-picks" style="margin-top:6px"><button type="button" class="ord-pick' + (S.money >= loPay ? '' : ' dim') + '"' + (S.money >= loPay ? ' data-act="loan-pay"' : ' disabled') + '><b>🏦 조기 상환</b><span>남은 원금' + ((ln.extra || 0) > 0 ? '+연체료' : '') + ((ln.prepaid || 0) > 0 ? '−선상환 크레딧' : '') + '만 갚습니다 · 남은 교대 이자 ' + wonShort(loSaved) + ' 절약</span><em>' + (S.money >= loPay ? wonShort(loPay) : '자금 부족') + '</em></button></div>';
    } else {
      ['short', 'long'].forEach(function (lk) {
        var ldef = LOAN_TYPES[lk];
        var elg2 = loanEligible(lk);
        var per2 = loanPerFor(lk);
        var totInt = (per2 - ldef.prin) * ldef.shifts;
        lnh += '<div class="ord-picks" style="margin-top:6px"><button type="button" class="ord-pick' + (elg2.ok ? '' : ' dim') + '"' + (elg2.ok ? ' data-act="loan" data-id="' + lk + '"' : ' disabled') + '><b>' + ldef.ico + ' ' + ldef.name + (lk === 'long' ? ' · 장기' : '') + '</b><span>' + wonShort(ldef.amt) + ' 입금 · ' + ldef.shifts + '교대마다 ' + wonShort(per2) + '씩 총 ' + wonShort(per2 * ldef.shifts) + ' 상환 (이자 ' + wonShort(totInt) + ')' + (lk === 'long' ? ' · 신용 B 이상' : '') + (elg2.ok ? '' : ' · ' + elg2.why) + '</span><em>' + (elg2.ok ? '이자 ' + wonShort(totInt) : elg2.why) + '</em></button></div>';
      });
    }
    lnh += '<p class="set-note" style="margin:6px 4px 0">교대 정산에서 자동 상환됩니다. 가용 자금이 모자라면 가진 만큼만 갚고 연체료 ' + wonShort(LOAN_OVERDUE) + '가 붙으며(브랜드 −1.5 · 사기 −3 · 신용 −' + Math.abs(CREDIT_ON_OVERDUE) + '), 부분 상환액은 <b>선상환 크레딧</b>으로 남아 다음 회차·조기 상환에서 차감됩니다. 정상 상환 시 신용 +' + CREDIT_ON_PAY + ' · 완납 +' + CREDIT_ON_DONE + ' · 무대출 교대 +' + CREDIT_ON_SHIFT + '. 연체 2회 누적 후 신용이 ' + CREDIT_LOCK + '점 미만이면 신규 대출이 잠기고, 정상 상환으로 회복합니다. <b>조기 상환</b>하면 남은 원금만 내고 잔여 이자를 아낍니다.</p>';
    lnh += '</div>';
    h.push(lnh);

    /* v3.5 교대 인수인계 */
    var ho = S.handover;
    var hh2 = '<div class="rep-sec"><h3>교대 인수인계 · 지난 교대</h3>';
    if (ho) {
      hh2 += '<div class="rep-line"><b>교대 ' + ho.n + ' · ' + (ho.night ? '야간' : '주간') + '</b><span>' + (DIES[ho.die] || DIES.door).name + ' ' + ho.match + '/' + ho.qty + ' · 평가 ' + ho.grade + '</span><span class="r">' + (ho.delivered ? '납품' : '미달') + '</span></div>';
      hh2 += '<div class="rep-line"><b>품질</b><span>A등급 ' + ho.aShare + '% / 요건 ' + ho.qmin + '%</span><span class="r" style="color:' + (ho.qOk ? '#8ff0b6' : '#ff8f8f') + '">' + (ho.qOk ? '충족' : '미달') + '</span></div>';
      hh2 += '<div class="rep-line"><b>정산</b><span>보수 ' + wonShort(ho.bonus + ho.qbonus) + ' · 위약 ' + wonShort(ho.fine) + ' · 클레임 ' + wonShort(ho.claim) + (ho.excessCost ? ' · 초과부가금 ' + wonShort(ho.excessCost) : '') + (ho.overBonus ? ' · 초과납품 +' + wonShort(ho.overBonus) : '') + (ho.dr && ho.dr.bonus ? ' · DR +' + wonShort(ho.dr.bonus) : '') + (ho.dr && ho.dr.penalty ? ' · DR 위약 −' + wonShort(ho.dr.penalty) : '') + (ho.tour && ho.tour.pay ? ' · 견학 +' + wonShort(ho.tour.pay) : '') + (ho.campBonus ? ' · 홍보 +' + wonShort(ho.campBonus) : '') + (ho.loanPay ? ' · 대출 상환 −' + wonShort(ho.loanPay) : '') + '</span><span class="r">전력 −' + wonShort(ho.powerCost) + '</span></div>';
      hh2 += '<p class="set-note" style="margin:6px 4px 0">금형 수명 ' + ho.life + '% · SMED Lv.' + ho.smed + ' · 이번 교대 알람 ' + (ho.alarmSolved || 0) + '건' + (ho.audit ? ' · 5S ' + ho.audit.grade + ' (' + ho.audit.score + '점)' : '') +
        (ho.peakKw ? ' · 최대수요 ' + ho.peakKw + 'kW / 계약 ' + ho.contractKw + 'kW' : '') +
        (ho.sponsor ? ' · 스폰서 ' + ho.sponsor.name + (ho.sponsor.ok ? ' ✓ +' + wonShort(ho.sponsor.reward) : ' 미달') : '') +
        (ho.mgr ? ' · 반장 ' + ((MG_BY_ID[ho.mgr.id] || {}).name || '') + ' Lv.' + ho.mgr.lv + ' (+' + ho.mgr.xp + ' XP)' : '') +
        (ho.loanOverdue ? ' · 대출 연체 (연체료 +' + wonShort(LOAN_OVERDUE) + ')' : '') +
        (ho.team ? ' · ' + (ho.team.key === 'night' ? '야간조' : '주간조') + ' Lv.' + ho.team.lv + ' (+' + ho.team.xp + ' XP)' : '') +
        (ho.tour ? ' · 견학 ' + (ho.tour.ok ? '성황 ✓ +' + wonShort(ho.tour.pay) : '취소') : '') + '.</p>';
    } else {
      hh2 += '<p class="set-note" style="margin:4px 4px 6px">첫 교대가 끝나면 정산·품질·전력 인수인계가 여기에 남습니다.</p>';
    }
    hh2 += '</div>';
    h.push(hh2);

    /* 알람 */
    var solved = S.alarmSolved, failed = S.alarmFailed, totA = solved + failed;
    h.push('<div class="rep-sec"><h3>알람 대응</h3>' +
      '<div class="rep-line"><b>해결</b><span>1차 조치 성공</span><span class="r">' + solved + '건</span></div>' +
      '<div class="rep-line"><b>재점검</b><span>오답으로 다시 조치</span><span class="r">' + failed + '건</span></div>' +
      '<div class="rep-line"><b>정확도</b><span>해결 / 전체 시도</span><span class="r">' + (totA ? Math.round(solved / totA * 100) + '%' : '–') + '</span></div>' +
      '<div class="rep-line"><b>최고 콤보</b><span>연속 무오답</span><span class="r">×' + S.bestCombo + '</span></div>' +
      '<div class="rep-line"><b>🛠️ 알람 부스트</b><span>' + ((S.alarmBoost || 0) > 0 ? '다음 알람 해결 보상 +' + Math.round(ALARM_BOOST * 100) + '% · 중첩 ' + S.alarmBoost + ' / ' + ALARM_BOOST_MAX : '싱크 쿠폰 교환소의 알람 부스트 쿠폰으로 받습니다') + '</span><span class="r">' + (S.alarmBoost || 0) + ' / ' + ALARM_BOOST_MAX + '</span></div>' +
      '<div class="rep-line"><b>누적 정지</b><span>알람·금형 교체로 선 시간</span><span class="r">' + Math.round(S.stoppedSec) + '초</span></div></div>');

    /* 로봇 · 간섭 이력 (v3.2) */
    var hi = sf && sf.history ? sf.history() : null;
    if (hi && hi.robots > 0) {
      var rh = '<div class="rep-sec"><h3>로봇 · 간섭 이력</h3>';
      rh += '<div class="rep-line"><b>가동 로봇</b><span>AUTO 생산 중</span><span class="r">' + hi.auto + ' / ' + hi.robots + ' 대</span></div>';
      rh += '<div class="rep-line"><b>티칭 완료</b><span>포인트 2개 이상</span><span class="r">' + hi.taught + ' 대 · P' + hi.points + '</span></div>';
      rh += '<div class="rep-line"><b>충돌</b><span>인터록 미설정 간섭</span><span class="r">' + hi.collisions + '건' + (hi.lastCollision >= 0 ? ' · 마지막 ' + Math.round(hi.lastCollision) + '초' : '') + '</span></div>';
      rh += '<div class="rep-line"><b>WAIT DI</b><span>인터록으로 대기한 횟수</span><span class="r">' + hi.waits + '회</span></div>';
      rh += '<div class="rep-line"><b>AUTO 사이클</b><span>프로그램 반복 횟수</span><span class="r">' + hi.cycles + '회</span></div>';
      rh += '<div class="rep-line"><b>티칭 기록</b><span>포인트 저장·재티칭</span><span class="r">' + hi.teaches + '회</span></div>';
      var rl = sf.robots ? sf.robots() : [];
      if (rl.length) {
        rh += '<div class="rep-sub">';
        rl.forEach(function (r) {
          rh += '<div class="rep-line sub"><i class="led' + (r.running ? '' : ' off') + '"></i><b>' + r.label + '</b><span>' + (r.running ? 'AUTO' : r.mode === 'AUTO' ? '정지' : 'T1') + ' · P' + r.points + '</span><span class="r">' + (r.cycle ? r.cycle.toFixed(1) + 's' : '–') + '</span></div>';
        });
        rh += '</div>';
      }
      rh += '<p class="set-note" style="margin:6px 4px 0">인터록을 켜면 상대 로봇이 구역을 비울 때까지 WAIT DI로 기다립니다. 충돌 0건 · WAIT 0회면 경로가 겹치지 않게 티칭된 상태입니다.</p></div>';
      h.push(rh);
    }

    /* v3.3 병목 · 업적 */
    var ss = sf && sf.stationStats ? sf.stationStats() : [];
    if (ss.length) {
      var bh = '<div class="rep-sec"><h3>병목 · 가동률</h3>';
      ss.slice(0, 3).forEach(function (s) {
        bh += '<div class="rep-line"><i class="led' + (s.waitPct > 0 ? ' stop' : '') + '"></i><b>' + s.tag + ' ' + s.name + '</b>' +
          '<span>대기 ' + s.wait.toFixed(0) + 's · 처리 ' + s.served + '</span><span class="r">' + s.waitPct + '%</span></div>';
      });
      bh += '<p class="set-note" style="margin:6px 4px 0">' +
        (ss[0].wait > 1 ? '병목: ' + ss[0].tag + ' ' + ss[0].name + ' · 대기 ' + ss[0].wait.toFixed(0) + 's. 펜던트 티칭/인터록을 확인하세요.' : '병목 없음 · 모든 셀이 정상 흐름입니다.') + '</p></div>';
      h.push(bh);
    }
    var ag = '<div class="rep-sec"><h3>업적 ' + S.ach.length + ' / ' + ACH.length + '</h3><div class="ach-grid">';
    /* v3.4 오늘의 현장 미션 */
    ensureDaily();
    var dd = S.daily || { name: '-', prog: 0, target: 1, unit: '', done: false, reward: 0, ico: '📅' };
    var dpct = Math.max(0, Math.min(100, Math.round((dd.prog || 0) / Math.max(1, dd.target) * 100)));
    h.push('<div class="rep-sec"><h3>오늘의 현장 미션 · 연속 ' + (S.streak || 0) + '일</h3>' +
      '<div class="daily-box"><div class="drow"><b>' + escHtml(dd.ico || '📅') + ' ' + escHtml(dd.name) + '</b><em>' + (dd.prog || 0) + ' / ' + dd.target + ' ' + escHtml(dd.unit || '') + (dd.done ? ' · 달성' : '') + '</em></div>' +
      '<div class="dbar"><i class="' + (dd.done ? 'ok' : '') + '" style="width:' + dpct + '%"></i></div>' +
      '<p>보상 ' + wonShort(dd.reward || 0) + ' + 연속 출근 보너스(최대 +' + wonShort(75000) + ') · 매일 0시에 새 미션이 발행됩니다.</p></div></div>');
    ACH.forEach(function (a) {
      var on = S.ach.indexOf(a.id) >= 0;
      ag += '<span class="ach' + (on ? ' on' : '') + '"><b>' + (on ? '✓ ' : '') + a.t + '</b><i>' + a.d + '</i></span>';
    });
    ag += '</div></div>';
    h.push(ag);

    el.reportBody.innerHTML = h.join('');
    buildReportNav();
    if (keepTop > 0) el.reportBody.scrollTop = keepTop;
    /* v3.11 — 재생성 뒤에도 칩 활성 표시와 포커스를 되살린다 */
    if (focusNav >= 0) {
      var nbF = el.reportBody.querySelectorAll('.rep-nav button')[focusNav];
      repNavActive = focusNav;
      var onCur = el.reportBody.querySelectorAll('.rep-nav button.on');
      for (var oi = 0; oi < onCur.length; oi++) onCur[oi].classList.remove('on');
      if (nbF) { nbF.classList.add('on'); if (nbF.focus) { try { nbF.focus({ preventScroll: true }); } catch (eF1) { try { nbF.focus(); } catch (eF2) { } } } }
    } else if (focusAct) {
      var selF = el.reportBody.querySelector('[data-act="' + focusAct + '"]' + (focusActId ? '[data-id="' + focusActId + '"]' : ''));
      if (!selF) selF = el.reportBody.querySelector('.opt-toggle[data-act="' + focusAct + '"]');
      if (selF && selF.focus) { try { selF.focus({ preventScroll: true }); } catch (eF3) { try { selF.focus(); } catch (eF4) { } } }
    } else if (repNavActive >= 0) {
      var nbA = el.reportBody.querySelectorAll('.rep-nav button')[repNavActive];
      if (nbA) nbA.classList.add('on');
    }
    setText(el.reportSub, '교대 ' + S.shift.n + ' · ' + (S.shift.night ? '야간' : '주간') + ' · 금형 ' + dieDef().name);
  }
  /* v3.10 — 리포트 33섹션(모바일 11화면)이 길어져 바로가기 칩 바를 상단에 고정한다 */
  function repNavLabel(name) {
    var map = [
      [/공장 등급/, '🏭 등급'], [/품질 등급/, '🏷 품질'], [/OEE/, '⚙ OEE'], [/라인 현황/, '🏗 라인'], [/생산 추이/, '📈 추이'],
      [/금형 타발/, '🔧 금형'], [/SPC/, '📐 SPC'], [/전력/, '⚡ 전력'], [/수주/, '📋 수주'], [/컬렉션/, '🎁 컬렉션'],
      [/소모품/, '🧰 정비'], [/공정 숙련도/, '🎓 숙련'], [/작업조/, '👷 작업조'], [/재작업/, '♻ 재작업'], [/교대 · 근무/, '🕐 교대'],
      [/예지보전/, '🩺 예지'], [/주간 현장 목표/, '📅 주간'], [/5S/, '🧹 5S'], [/조례/, '📜 조례'], [/도감/, '📕 도감'],
      [/방송/, '📣 방송'], [/기술 연구/, '🔬 연구'], [/현장 반장/, '👷 반장'], [/싱크/, '🔩 싱크'], [/사내보/, '📰 사내보'],
      [/주간 도전/, '🎯 도전'], [/홍보/, '📢 홍보'], [/대출/, '🏦 대출'], [/인수인계/, '🤝 인계'], [/알람 대응/, '🚨 알람'],
      [/로봇/, '🤖 로봇'], [/병목/, '🚧 병목'], [/오늘의 현장/, '📅 오늘'], [/업적/, '🏆 업적']
    ];
    for (var i = 0; i < map.length; i++) if (map[i][0].test(name)) return map[i][1];
    return name.slice(0, 6);
  }
  function buildReportNav() {
    var rb = el.reportBody;
    if (!rb) return;
    var secs = rb.querySelectorAll('.rep-sec');
    if (secs.length < 6) return;
    var nav = document.createElement('div');
    nav.className = 'rep-nav'; nav.id = 'repNav';
    Array.prototype.forEach.call(secs, function (s, i) {
      s.id = 'repsec' + i;
      var h3 = s.querySelector('h3');
      var b = document.createElement('button');
      b.type = 'button'; b.dataset.sec = String(i);
      b.textContent = repNavLabel(h3 ? h3.textContent : '');
      if (i === repNavActive) b.className = 'on';
      nav.appendChild(b);
    });
    rb.insertBefore(nav, rb.firstChild);
  }
  function wearRow(name, v) {
    var w = Math.max(0, Math.min(100, v || 0));
    return '<div class="wear-row"><b>' + name + '</b><span class="w"><i class="' + (w >= 65 ? 'warn' : '') + '" style="width:' + w.toFixed(0) + '%"></i></span><em>' + Math.round(w) + '%</em></div>';
  }

  /* ───────────────────── v2.2 : 미니맵 ───────────────────── */
  var MINI = { X0: -23, X1: 16, Z0: -12, Z1: 14 };
  /* v3.2 — 캔버스 내부 해상도를 CSS 크기×DPR로 맞춰 점·라벨이 뭉개지지 않게 */
  function miniSetup() {
    var cv = el.mini;
    if (!cv) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.max(60, cv.clientWidth || 96), h = Math.max(40, cv.clientHeight || 57);
    var tw = Math.round(w * dpr), th = Math.round(h * dpr);
    if (cv.width !== tw || cv.height !== th) { cv.width = tw; cv.height = th; }
    cv._dpr = dpr;
  }
  function drawMini() {
    var cv = el.mini;
    if (!cv || !sf || !sf.mapState) return;
    if (!cv.width || cv.width < 40) miniSetup();
    var ctx = cv.getContext('2d');
    var w = cv.width, h = cv.height, pad = Math.max(6, w * 0.04);
    ctx.clearRect(0, 0, w, h);
    function mx(x) { return pad + (x - MINI.X0) / (MINI.X1 - MINI.X0) * (w - pad * 2); }
    function mz(z) { return pad + (z - MINI.Z0) / (MINI.Z1 - MINI.Z0) * (h - pad * 2); }
    var unit = Math.max(1, w / 96);
    /* 공장 바닥 */
    ctx.fillStyle = 'rgba(74,108,152,.32)';
    ctx.fillRect(mx(-21.5), mz(-10.5), mx(14) - mx(-21.5), mz(12.6) - mz(-10.5));
    ctx.strokeStyle = 'rgba(140,180,230,.55)';
    ctx.lineWidth = unit;
    ctx.strokeRect(mx(-21.5) + 0.5, mz(-10.5) + 0.5, mx(14) - mx(-21.5) - 1, mz(12.6) - mz(-10.5) - 1);
    var st = sf.mapState();
    var color = { P: '#ffb020', A: '#4a8fff', B: '#4fd4d0' };
    var laneZ = { P: 7.6, A: -4.6, B: 2.3 };
    var built = {};
    (st.lines || []).forEach(function (l) { built[l.id] = l.built; });
    st.cells.forEach(function (c) { built[c.lane] = true; });
    ctx.font = 'bold ' + Math.round(unit * 8) + 'px ui-monospace,Menlo,monospace';
    ctx.textBaseline = 'middle';
    ['P', 'A', 'B'].forEach(function (id) {
      ctx.strokeStyle = built[id] ? color[id] : 'rgba(130,150,180,.35)';
      ctx.lineWidth = built[id] ? unit * 2.6 : unit;
      ctx.setLineDash(built[id] ? [] : [unit * 3, unit * 2]);
      ctx.beginPath();
      ctx.moveTo(mx(-19), mz(laneZ[id]));
      ctx.lineTo(mx(13.5), mz(laneZ[id]));
      ctx.stroke();
      if (built[id]) {
        ctx.setLineDash([]);
        ctx.fillStyle = color[id];
        ctx.fillText(id, mx(-21.0), mz(laneZ[id]));
      }
    });
    ctx.setLineDash([]);
    /* 스테이션 (사각형) */
    var cs = unit * 2.8;
    st.cells.forEach(function (c) {
      ctx.fillStyle = c.alarmed ? '#ff5f5f' : (c.warn ? '#ffb020' : 'rgba(226,240,255,.82)');
      ctx.fillRect(mx(c.x) - cs, mz(c.z) - cs, cs * 2, cs * 2);
    });
    /* 진행 중인 유닛 */
    var us = unit * 2.2;
    st.cars.forEach(function (c) {
      ctx.fillStyle = c.biw ? '#9fd3ff' : '#ffd166';
      ctx.fillRect(mx(c.x) - us, mz(c.z) - us, us * 2, us * 2);
    });
    /* 가동 로봇 */
    (st.robots || []).forEach(function (r) {
      ctx.beginPath();
      ctx.arc(mx(r.x), mz(r.z), unit * 2.2, 0, Math.PI * 2);
      ctx.fillStyle = '#7dffb4'; ctx.fill();
    });
    if (st.alarm) {
      var a = st.alarm;
      ctx.beginPath();
      ctx.arc(mx(a.x), mz(a.z), unit * 5.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,80,80,.95)'; ctx.lineWidth = unit * 2; ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx(a.x), mz(a.z), unit * 2.4, 0, Math.PI * 2);
      ctx.fillStyle = '#ff5f5f'; ctx.fill();
    }
    /* 현재 카메라 시점 + 화각 */
    var vx = st.view ? st.view.x : 0, vz = st.view ? st.view.z : 0;
    var vd = st.view && st.view.dist ? st.view.dist : 24;
    var spread = Math.max(unit * 5, Math.min(w * 0.30, vd * 0.11));
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = unit * 1.2;
    ctx.beginPath();
    ctx.moveTo(mx(vx), mz(vz) - spread);
    ctx.lineTo(mx(vx) - spread, mz(vz) + spread * 0.7);
    ctx.lineTo(mx(vx) + spread, mz(vz) + spread * 0.7);
    ctx.closePath();
    ctx.stroke();
  }
  function miniTap(e) {
    var cv = el.mini;
    if (!cv || !sf || !sf.lookAt) return;
    var r = cv.getBoundingClientRect();
    var w = cv.width, h = cv.height, pad = Math.max(6, w * 0.04);
    var cx = (e.clientX - r.left) / r.width * w;
    var cy = (e.clientY - r.top) / r.height * h;
    var x = MINI.X0 + (cx - pad) / (w - pad * 2) * (MINI.X1 - MINI.X0);
    var z = MINI.Z0 + (cy - pad) / (h - pad * 2) * (MINI.Z1 - MINI.Z0);
    sf.lookAt(x, z);
  }

  /* ───────────────────────────── 상점 ───────────────────────────── */
  function itemDef(id) {
    var d = {
      hem: { ico: '🚪', name: '헴밍·조립 셀', desc: '판넬 플랜지 헴밍·힌지 조립 · 단품 +₩9,000' },
      pweld: { ico: '⚡', name: '스폿 용접 셀', desc: '판넬·어셈블리 스폿 용접 · 단품 +₩7,000' },
      pqc: { ico: '📐', name: '치수 검사 게이트', desc: '출하 치수 검사 · 단품 +₩5,000' },
      rework: { ico: '🛠️', name: '재작업 부스', desc: 'C등급 단품 복구 · 건당 손실의 16% 회수' },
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
    hem: null, pweld: 'hem', pqc: 'pweld', rework: 'pqc',
    biw: 'pqc', spot: 'biw', sealer: 'spot', stud: 'sealer',
    inspect: 'stud', hang: 'inspect', lineB: 'hang'
  };
  var SHOP = [
    {
      sec: '1 · 단품 라인 (프레스 → 도어)',
      items: ['hem', 'pweld', 'pqc', 'rework']
    },
    {
      sec: '2 · 차체(BIW) 라인',
      items: ['biw', 'spot', 'sealer', 'stud', 'inspect', 'hang', 'lineB']
    }
  ];

  function affordableCount() {
    var n = 0;
    ['hem', 'pweld', 'pqc', 'rework', 'biw', 'spot', 'sealer', 'stud', 'inspect', 'hang', 'lineB'].forEach(function (id) {
      if (!S.lines[id] && S.money >= PRICE[id] && reqOk(id)) n++;
    });
    if (S.spd < 3 && S.money >= SPD_PRICE[S.spd]) n++;
    if ((S.smed || 0) < 3 && S.money >= SMED_PRICE[S.smed || 0]) n++;
    if (S.maint < 3 && S.money >= MAINT_PRICE[S.maint]) n++;
    if ((S.contractLv || 0) < CONTRACT_MAX && S.money >= contractCost()) n++;
    if ((S.welfare || 0) < 3 && S.money >= WELFARE_PRICE[S.welfare || 0]) n++;
    if ((S.essLv || 0) < 2 && S.money >= ESS_PRICE[S.essLv || 0]) n++;
    if ((S.honorPat || 0) < HONOR_PAT_MAX && (S.honor || 0) >= honorCost()) n++;
    if ((S.honor || 0) >= HONOR_DON) n++;   /* v3.11 — 명예 기부(반복) */
    if (S.money >= tuneCost()) n++;
    /* v3.9 — 금형 교체·연마·알람 중에는 연마 버튼이 비활성이라 카운트에서 제외 */
    if (S.dieT <= 0 && !(curMission && !curMission.done) && lifeOfCurrent() >= 0.15 && S.money >= polishCost(S.die)) n++;
    DIE_KEYS.forEach(function (id) {
      if (!S.dies[id] && S.money >= DIES[id].price) n++;
      /* v3.11 — 새 금형 구매(연마 이력 초기화)도 살 수 있는 것에 포함 */
      if (S.dies[id] && ((S.polish && S.polish[id]) || 0) >= REBUY_MIN_POLISH && S.dieT <= 0 && !(curMission && !curMission.done) && S.money >= rebuyCost(id)) n++;
    });
    /* v3.8 — 정비 키트는 마모 15%부터 살 수 있다(예전에는 20% 초과만 세어 15~20% 구간에서 '살 수 있는 것'이 빠졌다) */
    if (wearMax() >= 15 && S.money >= kitCost()) n++;
    return n;
  }
  /* v3.10 — 리포트 안에서 바로 받는 항목(기술 연구·싱크 쿠폰)은 상점 '살 수 있는 것'에서 분리해 따로 센다.
     상점에 없는 항목을 살 수 있는 것에 넣으면 money 0일 때도 부자가 된 것처럼 보였다. */
  function reportActionsCount() {
    var n = 0, rp = (S.research && S.research.pts) || 0;
    RESEARCH.forEach(function (r) { if (!hasRes(r.id) && rp >= r.cost) n++; });
    if (S.sink) {
      if ((S.sink.pts || 0) >= sinkNextCost()) n++;
      SINK_SHOP.forEach(function (it) { if (sinkItemState(it).ok) n++; });
    }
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
    } else if (id === 'smed') {
      /* v3.5 — SMED 금형 퀵체인지: 내부 준비를 외부 준비로 돌려 교체 시간을 줄인다 */
      if ((S.smed || 0) >= 3) return;
      var sp = SMED_PRICE[S.smed || 0];
      if (S.money < sp) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
      S.money -= sp; S.smed = (S.smed || 0) + 1;
      toast('⏱ 금형 퀵체인지 Lv.' + S.smed + ' · 교체 ' + dieSwapSec() + '초 · 연마 준비 외부화', 'good', 3000);
    } else if (id === 'contract') {
      /* v3.7 — 계약전력 증설 (+20kW): 부하가 계약전력을 넘어 차단기가 트립되는 것을 막는다 */
      if ((S.contractLv || 0) >= CONTRACT_MAX) return;
      var cc = contractCost();
      if (S.money < cc) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
      S.money -= cc; S.contractLv = (S.contractLv || 0) + 1;
      if (S.overT > 0) { S.overT = 0; S.overWarned = false; }
      toast('🔌 계약전력 증설 · ' + contractKw() + 'kW (현재 부하 ' + powerKw() + 'kW)', 'good', 3000);
    } else if (id === 'welfare') {
      /* v3.7 — 작업자 복지·교육 (Two Point Museum 직원 훈련): 기준선 사기 +4 · A등급 +0.6%p */
      if ((S.welfare || 0) >= 3) return;
      var wp = WELFARE_PRICE[S.welfare || 0];
      if (S.money < wp) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
      S.money -= wp; S.welfare = (S.welfare || 0) + 1;
      toast('🎓 작업자 복지·교육 Lv.' + S.welfare + ' · 사기 기준선 ' + moraleBase() + ' · A등급 +' + (S.welfare * 0.6).toFixed(1) + '%p', 'good', 3000);
    } else if (id === 'ess') {
      /* v3.8 — ESS 축전: 교대당 차단기 트립을 Lv회까지 흡수(부하가 그대로면 10초 뒤 재시도), Lv.2 초과부과금 −25% */
      if ((S.essLv || 0) >= 2) return;
      var esp = ESS_PRICE[S.essLv || 0];
      if (S.money < esp) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
      S.money -= esp; S.essLv = (S.essLv || 0) + 1;
      toast('🔋 ESS 축전 Lv.' + S.essLv + ' · 교대당 차단기 트립 ' + S.essLv + '회 흡수' + (S.essLv >= 2 ? ' · 초과부과금 −25%' : ''), 'good', 3000);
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
            id === 'hem' ? '헴밍 셀 가동 · 어셈블리 납품 시작' :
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

  function buyHonorPat() {
    /* v3.8 — 명예 특허 교환소: 명예 포인트로 영구 단가 +1% (최대 10회) */
    if ((S.honorPat || 0) >= HONOR_PAT_MAX) return;
    var cost = honorCost();
    if ((S.honor || 0) < cost) { toast('명예가 부족합니다 · 필요 ' + cost + '점 (보유 ' + (S.honor || 0) + '점)', 'bad', 2400); sfx('fail'); return; }
    S.honor -= cost; S.honorPat = (S.honorPat || 0) + 1;
    toast('🏅 명예 특허 ×' + S.honorPat + ' · 영구 단가 +' + S.honorPat + '% · 남은 명예 ' + S.honor + '점', 'good', 3000);
    sfx('buy'); vibrate(16);
    renderShop(); syncHud(); save();
  }
  function renderShop() {
    var keepTop = el.shopList ? el.shopList.scrollTop : 0;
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

    /* 금형 창고 — 단품 다종 */
    var secDie = document.createElement('div');
    secDie.className = 'sh-sec';
    secDie.innerHTML = '<h3>3 · 금형 창고 (단품 다종)</h3>';
    DIE_KEYS.forEach(function (id) { secDie.appendChild(dieCard(id)); });
    el.shopList.appendChild(secDie);

    /* 정비 · 소모품 */
    var secWear = document.createElement('div');
    secWear.className = 'sh-sec';
    secWear.innerHTML = '<h3>4 · 정비 · 소모품</h3>';
    var wcard = document.createElement('div');
    wcard.className = 'card' + (wearMax() < 2 ? ' max' : '');
    var wrows = wearRow('프레스 금형', S.wear.press || 0) + wearRow('헴 다이 R', S.wear.hem) +
      wearRow('스폿 팁', S.wear.pweld) + wearRow('실러 노즐', S.wear.sealer);
    wcard.innerHTML =
      '<div class="cico">🧰</div>' +
      '<div class="cbody"><b>정비 키트 · 소모품 교체</b><span>금형 세척 · 스폿 팁 드레싱 · 실러 노즐 · 헴 다이 R 복원</span>' + wrows + '</div>' +
      '<button class="buy ' + (S.money >= kitCost() && wearMax() >= 15 ? '' : 'no') + '" type="button">' + won(kitCost()) + '</button>';
    wcard.querySelector('.buy').addEventListener('click', buyKit);
    secWear.appendChild(wcard);

    /* v3.5 — 금형 연마 (타발 수명) */
    var pcard = document.createElement('div');
    var lpct = lifeOfCurrent();
    var pNeed = lpct >= 0.15;
    var pCan = pNeed && S.dieT <= 0 && !(curMission && !curMission.done);
    pcard.className = 'card polish-card' + (lpct >= 1 ? ' worn' : (lpct >= 0.8 ? ' near' : ''));
    pcard.innerHTML =
      '<div class="cico">' + (lpct >= 1 ? '⛔' : '🧰') + '</div>' +
      '<div class="cbody"><b>금형 연마 · ' + dieDef().name + '</b>' +
      '<span>타발 수명 ' + Math.round(lpct * 100) + '% · ' + dieLifeStrokes(S.die) + '/' + dieLifeMax(S.die) + '타' +
      (lpct >= 1 ? ' · 한계 도달로 프레스 정지' : ' · 85%부터 연마 권장') + '</span>' +
      '<div class="life-bar"><i class="' + (lpct >= 0.85 ? 'warn' : '') + '" style="width:' + Math.min(100, lpct * 100).toFixed(0) + '%"></i></div>' +
      '<span class="life-note">연마 ' + polishSec() + '초 정지 · 누적 ' + ((S.polish && S.polish[S.die]) || 0) + '회 · 연마할수록 비용 증가</span></div>' +
      '<button class="buy ' + (pCan ? '' : 'no') + '" type="button">' + won(polishCost(S.die)) + '</button>';
    pcard.querySelector('.buy').addEventListener('click', buyPolish);
    secWear.appendChild(pcard);

    /* v3.6 — 자동 연마 예약 (수명 95% 자동 시작, 수수료 +15%) */
    var acard = document.createElement('div');
    acard.className = 'card auto-polish-card' + (S.autoPolish ? ' on' : '');
    acard.innerHTML =
      '<div class="cico">🤖</div>' +
      '<div class="cbody"><b>자동 연마 예약</b><span>타발 수명 95%에 닿으면 자동으로 연마 시작 · 수수료 +15%</span>' +
      '<span class="life-note">알람 조치 중에는 시작하지 않고, 자금이 없으면 무상 긴급 연마로 처리합니다.</span></div>' +
      '<button class="buy ' + (S.autoPolish ? 'done' : '') + '" type="button">' + (S.autoPolish ? '켜짐' : '꺼짐') + '</button>';
    acard.querySelector('.buy').addEventListener('click', function () {
      S.autoPolish = !S.autoPolish;
      toast(S.autoPolish ? '🤖 자동 연마 예약 켜짐 · 수명 95%에서 자동 연마' : '자동 연마 예약 꺼짐', '', 2200);
      sfx('buy'); renderShop(); save();
    });
    secWear.appendChild(acard);
    el.shopList.appendChild(secWear);

    /* 라인 · 관리 */
    var sec2 = document.createElement('div');
    sec2.className = 'sh-sec';
    sec2.innerHTML = '<h3>5 · 라인 · 관리</h3>';
    sec2.appendChild(upgradeCard('spd', '⚡', '라인 택트 단축', '모든 라인 사이클 −10%',
      SPD_PRICE[Math.min(2, S.spd)], S.spd, 3));
    sec2.appendChild(upgradeCard('smed', '⏱', '금형 퀵체인지 (SMED)',
      '교체 다운타임 ' + dieSwapSec() + '초' + ((S.smed || 0) < 3 ? ' → ' + DIE_SWAP[(S.smed || 0) + 1] + '초' : ' (최소)') + ' · 연마·셋업을 외부 준비로',
      SMED_PRICE[Math.min(2, S.smed || 0)], S.smed || 0, 3));
    sec2.appendChild(upgradeCard('maint', '🛠️', '자동 예지보전', '알람 간격 +25% · 보상 +12% · 마모 −26%',
      MAINT_PRICE[Math.min(2, S.maint)], S.maint, 3));
    sec2.appendChild(upgradeCard('tune', '📈', '로봇 튜닝', '단가 +5% (반복 구매)',
      tuneCost(), S.tune, 0));
    /* v3.7 — 계약전력 증설 · 작업자 복지·교육 */
    sec2.appendChild(upgradeCard('contract', '🔌', '계약전력 증설',
      '계약전력 ' + contractKw() + 'kW → 현재 부하 ' + powerKw() + 'kW' +
      ((S.contractLv || 0) < CONTRACT_MAX ? ' · 다음 ' + (contractKw() + CONTRACT_STEP) + 'kW' : ' (최대)') + ' · 초과 시 초과부가금·차단기 트립',
      contractCost(), S.contractLv || 0, CONTRACT_MAX));
    sec2.appendChild(upgradeCard('welfare', '🎓', '작업자 복지·교육',
      '사기 기준선 +4 (현재 ' + moraleBase() + ') · A등급 +0.6%p/Lv · 알람·품질 안정',
      WELFARE_PRICE[Math.min(2, S.welfare || 0)], S.welfare || 0, 3));
    /* v3.8 — ESS 축전 · 명예 특허 교환소 */
    sec2.appendChild(upgradeCard('ess', '🔋', 'ESS 축전',
      ((S.essLv || 0) < 2 ? '교대당 차단기 트립 ' + ((S.essLv || 0) + 1) + '회 흡수' : '교대당 2회 흡수 · 초과부과금 −25%') + ' · 부하가 그대로면 10초 뒤 재시도',
      ESS_PRICE[Math.min(1, S.essLv || 0)], S.essLv || 0, 2));
    var hcard = document.createElement('div');
    var hMax = (S.honorPat || 0) >= HONOR_PAT_MAX;
    var hCan = !hMax && (S.honor || 0) >= honorCost();
    hcard.className = 'card' + (hMax ? ' max' : (hCan ? '' : ' locked'));
    hcard.innerHTML =
      '<div class="cico">🏅</div>' +
      '<div class="cbody"><b>명예 특허 ×' + (S.honorPat || 0) + '</b><span>영구 단가 +1%/회 (현재 +' + (S.honorPat || 0) + '%) · 보유 명예 ' + (S.honor || 0) + '점</span></div>' +
      '<button class="buy ' + (hMax ? 'done' : (hCan ? '' : 'no')) + '" type="button">' + (hMax ? '최대' : honorCost() + '점') + '</button>';
    if (!hMax) hcard.querySelector('.buy').addEventListener('click', buyHonorPat);
    sec2.appendChild(hcard);
    /* v3.11 — 사내 명예 기부(프레스티지 재화 반복 소비처) */
    var dcard = document.createElement('div');
    var dCan = (S.honor || 0) >= HONOR_DON;
    dcard.className = 'card' + (dCan ? '' : ' locked');
    dcard.innerHTML =
      '<div class="cico">🏛️</div>' +
      '<div class="cbody"><b>사내 명예 기부 ×' + (S.honorDon || 0) + '</b><span>명예 ' + HONOR_DON + '점으로 사기 +' + HONOR_DON_MORALE + ' · 브랜드 +' + HONOR_DON_BRAND + ' (반복 가능 · 보유 명예 ' + (S.honor || 0) + '점)</span></div>' +
      '<button class="buy ' + (dCan ? '' : 'no') + '" type="button">' + (dCan ? HONOR_DON + '점' : '명예 부족') + '</button>';
    dcard.querySelector('.buy').addEventListener('click', buyHonorDon);
    sec2.appendChild(dcard);
    el.shopList.appendChild(sec2);

    /* 공장 인증 */
    var secP = document.createElement('div');
    secP.className = 'sh-sec';
    secP.innerHTML = '<h3>6 · 공장 인증</h3>';
    var pc = document.createElement('div');
    pc.className = 'card' + (canCert() ? '' : ' locked');
    pc.innerHTML =
      '<div class="cico">🏅</div>' +
      '<div class="cbody"><b>공장 인증 Lv.' + S.cert + '</b><span>영구 단가 +' + (8 * S.cert) + '%' +
      (canCert() ? ' · 인증 시 명예 ' + certHonor() + '점 + 단가 +8%' : ' · 조건: 행거 출하 + 2라인 완성') + '</span></div>' +
      '<button class="buy ' + (canCert() ? '' : 'no') + '" type="button">' + (canCert() ? '인증' : '잠김') + '</button>';
    pc.querySelector('.buy').addEventListener('click', openPrestige);
    secP.appendChild(pc);
    el.shopList.appendChild(secP);
    /* 구매 후 목록을 다시 그려도 보던 위치를 유지한다 */
    if (keepTop > 0) el.shopList.scrollTop = keepTop;
    if (el.shop && !el.shop.hidden) syncShopNav();
  }

  /* 금형 카드 */
  function dieCard(id) {
    var d = DIES[id];
    var owned = !!S.dies[id];
    var cur = S.die === id;
    var can = owned || S.money >= d.price;
    var card = document.createElement('div');
    card.className = 'card die-card' + (cur ? ' cur' : '') + (owned ? '' : (can ? '' : ' locked'));
    card.innerHTML =
      '<div class="cico">' + d.ico + '</div>' +
      '<div class="cbody"><b>' + d.name + ' <span style="color:#8ea3c1;font-weight:800">' + d.code + '</span></b>' +
      '<span>' + d.note + '</span>' +
      (owned ? '<span class="life-note">타발 수명 ' + Math.round(dieLifePct(id) * 100) + '% · ' + dieLifeStrokes(id) + '/' + dieLifeMax(id) + '타 · 연마 ' + ((S.polish && S.polish[id]) || 0) + '회 · 누적 ' + ((S.dieHits && S.dieHits[id]) || 0) + '타</span>' : '') +
      '<span class="die-rate">예상 ' + wonShort(dieRateFor(id)) + '/초 · 택트 ' + ((sf ? sf.partCycle() : 4.9) * d.cycle / (dieDef().cycle || 1)).toFixed(1) + 's' +
      (S.market && S.market.die === id ? ' · 📈 시황 +' + Math.round((S.market.mul - 1) * 100) + '%' : '') + '</span></div>' +
      '<div class="card-btns"><button class="buy ' + (cur ? 'done' : (can ? '' : 'no')) + '" type="button">' +
      (cur ? '장착됨' : (owned ? '장착' : won(d.price))) + '</button>' +
      /* v3.7 — 연마 누적 2회 이상이면 새 금형 구매 버튼 */
      ((owned && ((S.polish && S.polish[id]) || 0) >= REBUY_MIN_POLISH) ?
        '<button class="buy rebuy' + (S.money >= rebuyCost(id) ? '' : ' no') + '" data-rebuy="' + id + '" type="button">🔁 새 금형 ' + wonShort(rebuyCost(id)) + '</button>' : '') +
      '</div>';
    var btn = card.querySelector('.buy:not(.rebuy)');
    if (!cur) btn.addEventListener('click', function () { buyDie(id); });
    var rb = card.querySelector('.rebuy');
    if (rb) rb.addEventListener('click', function () { buyRebuy(id); });
    return card;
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

  function openShop() { renderShop(); el.shop.hidden = false; refreshSheetState(); setTimeout(syncShopNav, 60); }
  function closeShop() { el.shop.hidden = true; refreshSheetState(); }
  /* v3.3 상점 섬세 내비 — 6개 섹션을 바로 찾아간다 */
  function shopGo(sec) {
    var secs = el.shopList.querySelectorAll('.sh-sec');
    if (!secs[sec]) return;
    var sc = el.shopList;
    var top = secs[sec].getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 4;
    /* 부드러운 스크롤은 저프레임 기기에서 몇 초씩 걸려 섹션 이동이 안 된 것처럼 보인다 → 즉시 이동 */
    sc.scrollTop = Math.max(0, top);
    var nav = document.getElementById('shopNav');
    if (nav) Array.prototype.forEach.call(nav.querySelectorAll('button'), function (b) { b.classList.toggle('on', +b.dataset.sec === sec); });
  }
  function syncShopNav() {
    var nav = document.getElementById('shopNav');
    if (!nav || !el.shopList) return;
    var sc = el.shopList, secs = sc.querySelectorAll('.sh-sec');
    if (!secs.length) return;
    var sTop = sc.getBoundingClientRect().top, best = 0;
    for (var i = 0; i < secs.length; i++) {
      if (secs[i].getBoundingClientRect().top - sTop <= 26) best = i;
    }
    Array.prototype.forEach.call(nav.querySelectorAll('button'), function (b) { b.classList.toggle('on', +b.dataset.sec === best); });
  }
  /* 시트·모달이 열려 있는 동안은 미니맵·줌·힌트를 가려 겹침을 없앤다 */
  function refreshSheetState() {
    var ids = ['shop', 'settings', 'report', 'mission', 'confirm', 'prestige', 'offline', 'orders', 'perk'];
    var any = false;
    ids.forEach(function (id) {
      var e = document.getElementById(id);
      if (e && !e.hidden) any = true;
    });
    document.body.classList.toggle('sheet-open', any);
  }

  /* ───────────────────────────── 워킹 모드 ───────────────────────────── */
  /* 조이스틱은 "한 손가락(pointerId)만" 추적한다.
     - 기존 document pointerup 은 pointerId 를 안 보고 아무 손가락이나 떨어지면
       joyEnd() 를 호출해, 다른 손으로 버튼·화면을 만졌다 떼면 조작이 꺼졌다.
     - 이동은 window 레벨 pointermove 로 받아, 손가락이 조이스틱 원 밖으로
       나가거나 포인터 캡처가 풀려도 같은 손가락이면 계속 따라간다. */
  var joyActive = false, joyId = null, joyRect = null;
  function joyMeasure() {
    joyRect = el.joy ? el.joy.getBoundingClientRect() : null;
    return joyRect;
  }
  function joySet(e) {
    var r = joyRect && joyRect.width ? joyRect : joyMeasure();
    if (!r || !r.width) return;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = e.clientX - cx, dy = e.clientY - cy;
    var max = r.width * 0.34;
    var len = Math.hypot(dx, dy);
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    var nx = dx / max, ny = dy / max;
    if (Math.hypot(nx, ny) < 0.1) { nx = 0; ny = 0; }   /* 손떨림 데드존 */
    if (el.joyKnob) el.joyKnob.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)';
    if (sf) sf.joy(nx, ny);
  }
  function joyEnd() {
    joyActive = false; joyId = null;
    if (el.joyKnob) el.joyKnob.style.transform = '';
    if (sf) sf.joy(0, 0);
  }
  function bindJoystick() {
    var j = el.joy;
    if (!j) return;

    j.addEventListener('pointerdown', function (e) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (joyActive && e.pointerId !== joyId) joyEnd();   /* 다른 손가락으로 새로 잡으면 그 손가락으로 넘긴다 */
      joyMeasure();
      joyActive = true; joyId = e.pointerId;
      try { j.setPointerCapture(e.pointerId); } catch (err) { }
      joySet(e);
    }, { passive: false });

    /* 같은 손가락이면 조이스틱 밖으로 나가도 계속 받는다(캡처가 풀려도 동작). */
    window.addEventListener('pointermove', function (e) {
      if (!joyActive || e.pointerId !== joyId) return;
      if (e.cancelable) e.preventDefault();
      joySet(e);
    }, { passive: false });

    /* 조이스틱을 잡은 그 손가락이 떨어지거나 취소될 때만 놓는다. */
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      window.addEventListener(ev, function (e) {
        if (joyActive && e.pointerId === joyId) joyEnd();
      });
    });

    /* 캡처 상실은 "놓기"가 아니다 — window 이벤트로 계속 추적한다. */
    j.addEventListener('lostpointercapture', function (e) {
      if (!joyActive || e.pointerId !== joyId) return;
      joyMeasure();
    });

    window.addEventListener('blur', function () { joyEnd(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) joyEnd(); });
    window.addEventListener('resize', function () { if (joyActive) joyMeasure(); });
    window.addEventListener('orientationchange', function () { setTimeout(joyMeasure, 120); });
    j.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function setWalk(on) {
    if (!sf) return;
    var r = sf.setWalk(on);
    el.walkUI.hidden = !r;
    el.dock.style.display = r ? 'none' : 'flex';
    el.btnWalk.classList.toggle('on', r);
    joyEnd();
    if (!r) el.btnInteract.hidden = true;
    else toast('조이스틱·방향키로 걸어 다니세요', '', 1800);
    setTimeout(joyMeasure, 30);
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

  /* ───────── v3.9 — 리포트 액션: 연구 · 반장 · 싱크 쿠폰 · 사내보 보도 조정 · 홍보 · 대출 ───────── */
  function buyResearch(id) {
    var r = RES_BY_ID[id];
    if (!r || hasRes(id)) return;
    if (!S.research) S.research = { pts: 0, done: [] };
    if ((S.research.pts || 0) < r.cost) { toast('연구 포인트가 부족합니다 · ' + r.cost + ' pt 필요', 'warn', 2200); sfx('fail'); return; }
    S.research.pts -= r.cost;
    S.research.done.push(id);
    toast('🔬 기술 연구 완료 · ' + r.ico + ' ' + r.name + ' — ' + r.desc, 'good', 3200);
    feedAdd('🔬', '기술 연구 완료 · ' + r.name, 5);
    syncAlarmGap();   /* v3.10 — 예방정비 프로토콜 등 알람 간격에 바로 반영 */
    sfx('ok'); vibrate(16);
  }
  function setManager(id) {
    if (!MG_BY_ID[id]) return;
    if (!mgrUnlocked(id)) { toast(RANKS[MG_BY_ID[id].rank].name + ' 이상에서 임명할 수 있습니다', 'warn', 2200); return; }
    var nextMgr = (S.mgr === id) ? null : id;
    if (nextMgr === S.mgr) return;
    /* v3.11 — 반장 교체·해임은 인수인계 비용 + 교대당 1회 제한(Two Point Hospital 채용·해고 비용) */
    if (!S.shift) S.shift = { n: 1, night: false, left: SHIFT_LEN, goal: 1, prod: 0, match: 0, swaps: 0, mgrSwaps: 0 };
    if ((S.shift.mgrSwaps || 0) >= 1) { toast('이번 교대에는 이미 반장을 변경했습니다 · 다음 교대에 바꿀 수 있습니다', 'warn', 2400); sfx('fail'); return; }
    if ((S.money || 0) < MGR_SWAP_COST) { toast('반장 인수인계 비용이 부족합니다 · ' + won(MGR_SWAP_COST) + ' 필요', 'warn', 2400); sfx('fail'); return; }
    S.money -= MGR_SWAP_COST;
    S.shift.mgrSwaps = (S.shift.mgrSwaps || 0) + 1;
    S.mgr = nextMgr;
    if (S.mgr) {
      var m = MG_BY_ID[S.mgr];
      toast('👷 현장 반장 임명 · ' + m.ico + ' ' + m.name + ' — ' + m.desc + ' (인수인계 −' + wonShort(MGR_SWAP_COST) + ')', 'good', 3200);
      feedAdd('👷', '현장 반장 임명 · ' + m.name, 4);
    } else toast('현장 반장 해임 · 인수인계 −' + wonShort(MGR_SWAP_COST) + ' · 다음 교대에 다시 임명할 수 있습니다', '', 2400);
    if (sf) sf.setConfig({ taktMul: effectiveTaktMul(), pressMul: pressTaktMul() });
    syncAlarmGap();
    sfx('buy'); vibrate(14);
  }
  function printSinkCoupon() {
    if (!S.sink) S.sink = { pts: 0, coupons: 0, pat: 0 };
    var cost = sinkNextCost();
    if ((S.sink.pts || 0) < cost) { toast('싱크 포인트가 부족합니다 · ' + cost + ' pt 필요', 'warn', 2200); sfx('fail'); return; }
    S.sink.pts -= cost;
    S.sink.coupons = (S.sink.coupons || 0) + 1;
    toast('🎫 싱크 쿠폰 인쇄 · 쿠폰 ' + S.sink.coupons + '장 · 다음 쿠폰 ' + sinkNextCost() + ' pt', 'good', 2800);
    feedAdd('🎫', '스크랩 싱크 쿠폰 인쇄 · ' + S.sink.coupons + '장', 3);
    sfx('buy'); vibrate(14);
  }
  /* v3.10 — 쿠폰 일괄 인쇄(Satisfactory AWESOME Sink: 쌓인 포인트로 가능한 만큼 연속 인쇄) */
  function printSinkCouponsBulk() {
    var plan = sinkBulkPlan(5);
    if (plan.n <= 0) { toast('일괄 인쇄할 싱크 포인트가 부족합니다 · 다음 쿠폰 ' + sinkNextCost() + ' pt', 'warn', 2400); sfx('fail'); return; }
    S.sink.pts -= plan.cost;
    S.sink.coupons = (S.sink.coupons || 0) + plan.n;
    toast('🎫 싱크 쿠폰 일괄 인쇄 · ' + plan.n + '장 (−' + plan.cost.toLocaleString('ko-KR') + ' pt) · 쿠폰 ' + S.sink.coupons + '장', 'good', 3000);
    feedAdd('🎫', '스크랩 싱크 쿠폰 일괄 인쇄 · ' + plan.n + '장', 3);
    sfx('buy'); vibrate(14);
  }
  function buySinkItem(id) {
    var it = null;
    for (var i = 0; i < SINK_SHOP.length; i++) if (SINK_SHOP[i].id === id) it = SINK_SHOP[i];
    if (!it) return;
    if (!S.sink) S.sink = { pts: 0, coupons: 0, pat: 0 };
    /* v3.10 — 사용할 수 없는 상태(브랜드 최대·마모 부족·최대 중첩)에서 쿠폰이 사라지지 않게 먼저 검사 */
    var st = sinkItemState(it);
    if (!st.ok) {
      if ((S.sink.coupons || 0) < it.cost) toast('쿠폰이 부족합니다 · ' + it.cost + '장 필요', 'warn', 2200);
      else toast(it.name + ' 사용 불가 · ' + st.why, 'warn', 2200);
      sfx('fail'); return;
    }
    if (id === 'pat') {
      S.sink.coupons -= it.cost; S.sink.pat = (S.sink.pat || 0) + 1;
      toast('🏅 싱크 특허 ×' + S.sink.pat + ' · 영구 단가 +' + S.sink.pat + '%', 'good', 2800);
      feedAdd('🏅', '싱크 특허 취득 · 영구 단가 +' + S.sink.pat + '%', 5);
    } else if (id === 'kit') {
      S.sink.coupons -= it.cost;
      S.wear.press = S.wear.hem = S.wear.pweld = S.wear.sealer = 0;
      toast('🧰 정비 키트 쿠폰 사용 · 소모품 마모 초기화', 'good', 2600);
    } else if (id === 'brand') {
      S.sink.coupons -= it.cost;
      S.brand = Math.min(100, (S.brand == null ? 60 : S.brand) + 2);
      toast('📣 브랜드 홍보 쿠폰 사용 · 브랜드 +2', 'good', 2400);
    } else if (id === 'res') {
      S.sink.coupons -= it.cost;
      resAdd(5);
      toast('🔬 연구 포인트 쿠폰 사용 · 연구 포인트 +5 (보유 ' + ((S.research && S.research.pts) || 0) + ' pt)', 'good', 2400);
    } else if (id === 'flash') {
      S.sink.coupons -= it.cost;
      if (S.flash && S.flash.left > 0) {
        S.flash.left += FLASH_EXT_SEC; S.flash.dur = (S.flash.dur || FLASH_SEC) + FLASH_EXT_SEC; S.flash.ext = true;
        toast('⚡ 번개 수주 연장 · 진행 중인 수주 +' + FLASH_EXT_SEC + '초', 'good', 2400);
      } else {
        S.flashExt = Math.min(SINK_EXT_MAX, (S.flashExt || 0) + 1);
        toast('⚡ 번개 연장 쿠폰 사용 · 다음 번개 수주 +' + FLASH_EXT_SEC + '초 (대기 ' + S.flashExt + '/' + SINK_EXT_MAX + ')', 'good', 2400);
      }
    } else if (id === 'reroll') {
      /* v3.11 — 특성 리롤 쿠폰: 보관해 두고 교대 특성 3택1에서 사용 */
      S.sink.coupons -= it.cost;
      S.rerollCoupons = Math.min(REROLL_MAX, (S.rerollCoupons || 0) + 1);
      toast('🎁 특성 리롤 쿠폰 교환 · 보유 ' + S.rerollCoupons + '/' + REROLL_MAX + '장 (교대 특성 3택1 화면에서 사용)', 'good', 2800);
      feedAdd('🎁', '특성 리롤 쿠폰 교환 · ' + S.rerollCoupons + '장', 3);
    } else if (id === 'flashgo') {
      /* v3.11 — 번개 즉시 완료 쿠폰: 다음 번개 수주를 조건 없이 완료 */
      S.sink.coupons -= it.cost;
      S.flashAuto = Math.min(FLASHGO_MAX, (S.flashAuto || 0) + 1);
      toast('🚀 번개 즉시 완료 쿠폰 교환 · 대기 ' + S.flashAuto + '/' + FLASHGO_MAX + '개 (다음 번개 수주 자동 완료)', 'good', 2800);
      feedAdd('🚀', '번개 즉시 완료 쿠폰 교환 · ' + S.flashAuto + '개', 3);
    } else if (id === 'alarm') {
      S.sink.coupons -= it.cost;
      S.alarmBoost = Math.min(ALARM_BOOST_MAX, (S.alarmBoost || 0) + 1);
      toast('🛠️ 알람 부스트 쿠폰 사용 · 다음 알람 해결 보상 +' + Math.round(ALARM_BOOST * 100) + '% (중첩 ' + S.alarmBoost + '/' + ALARM_BOOST_MAX + ')', 'good', 2400);
    }
    sfx('buy'); vibrate(14);
  }
  /* v3.10 — 단기 대출 조기 상환(Cities Skylines Pay Now) */
  function repayLoanEarly() {
    if (!S.loan || S.loan.left <= 0) return;
    var pay = loanPayoff();
    if (S.money < pay) { toast('조기 상환 자금이 부족합니다 · ' + won(pay) + ' 필요', 'warn', 2400); sfx('fail'); return; }
    var saved = loanSaved(), leftN = S.loan.left;
    S.money -= pay;
    S.loan = null;
    toast('🏦 단기 대출 조기 상환 · ' + won(pay) + ' · 남은 ' + leftN + '교대 이자 ' + won(saved) + ' 절약', 'good', 3200);
    feedAdd('🏦', '단기 대출 조기 상환 · 이자 ' + wonShort(saved) + ' 절약', 4);
    sfx('buy'); vibrate(16);
  }
  function adjustNews() {
    if (!S.news || !NEWS_BY_ID[S.news.id] || S.news.adj) return;
    var nw = NEWS_BY_ID[S.news.id];
    if (nw.tone !== 'bad') return;
    /* v3.10 — 보도 조정 주당 2회 제한 · 2회째는 여론 역풍(브랜드 −2.5 · 사기 −2) */
    var wk = weekKey();
    if (!S.newsAdj || S.newsAdj.key !== wk) S.newsAdj = { key: wk, n: 0 };
    if ((S.newsAdj.n || 0) >= NEWS_ADJ_WEEK) { toast('이번 주 보도 조정 한도(' + NEWS_ADJ_WEEK + '회)를 썼습니다 · 다음 주에 다시 할 수 있습니다', 'warn', 2600); sfx('fail'); return; }
    S.newsAdj.n = (S.newsAdj.n || 0) + 1;
    var backlash = S.newsAdj.n >= NEWS_ADJ_WEEK;
    var eff = nw.eff || {};
    if (eff.morale) addMorale(-eff.morale, 'news_fix', '보도 조정', '📰', 120);
    if (eff.brand) S.brand = Math.max(0, Math.min(100, (S.brand == null ? 60 : S.brand) - eff.brand));
    S.news.adj = true;
    if (backlash) {
      S.brand = Math.max(0, (S.brand == null ? 60 : S.brand) - NEWS_BACKLASH_BRAND);
      addMorale(-NEWS_BACKLASH_MORALE, 'news_back', '여론 역풍', '🌪️', 150);
      /* v3.11 — 여론 역풍 누적 시 '열정 경영' 패널티(Anno 1800 선전 남용 지속 페널티) */
      S.newsBackN = (S.newsBackN || 0) + 1;
      var passionOn = false;
      if (S.newsBackN >= NEWS_PASSION_N) {
        S.newsBackN = 0;
        S.passion = Math.max(S.passion || 0, NEWS_PASSION_SHIFTS);
        passionOn = true;
        feedAdd('🔥', '여론 역풍 누적 · 열정 경영 패널티 ' + NEWS_PASSION_SHIFTS + '교대', 1);
      }
      toast('🖊 보도 조정 (2회째) · 여론 역풍! 부정 기사는 되돌렸으나 브랜드 −' + NEWS_BACKLASH_BRAND + ' · 사기 −' + NEWS_BACKLASH_MORALE +
        (passionOn ? ' · 🔥 열정 경영 패널티 발동: ' + NEWS_PASSION_SHIFTS + '교대 A등급 −1%p · 알람 보상 −8%' : ' · 역풍 누적 ' + S.newsBackN + '/' + NEWS_PASSION_N), 'warn', 3800);
      feedAdd('📰', '보도 조정 2회째 · 여론 역풍 (브랜드 −' + NEWS_BACKLASH_BRAND + ')', 1);
    } else {
      S.brand = Math.max(0, (S.brand == null ? 60 : S.brand) - 1);
      toast('🖊 보도 조정 발행 · 부정 기사 효과 되돌림 · 브랜드 −1 (이번 주 ' + S.newsAdj.n + '/' + NEWS_ADJ_WEEK + '회)', 'good', 2800);
      feedAdd('📰', '보도 조정 발행 · 사내보 제' + S.news.n + '호 정정보도', 2);
    }
    sfx('buy');
  }
  function buyCampaign() {
    if ((S.camp || 0) >= CAMP_MAX) { toast('홍보 캠페인은 최대 ' + CAMP_MAX + '회까지 예약할 수 있습니다', 'warn', 2000); return; }
    if (S.money < CAMP_PRICE) { toast('자금이 부족합니다', 'bad'); sfx('fail'); return; }
    S.money -= CAMP_PRICE;
    S.camp = (S.camp || 0) + 1;
    toast('📣 홍보 캠페인 예약 · 다음 교대 납품 보수 +' + Math.round(CAMP_MUL * 100 * S.camp) + '%', 'good', 2800);
    feedAdd('📣', '홍보 캠페인 시작 · 다음 교대 보수 +' + Math.round(CAMP_MUL * 100 * S.camp) + '%', 3);
    sfx('buy'); vibrate(14);
  }
  function takeLoan(kind) {
    /* v3.11 — 대출 2종(단기·설비 확장) + 신용 등급 조건·금리 */
    kind = (kind === 'long') ? 'long' : 'short';
    var lt = LOAN_TYPES[kind];
    var elg = loanEligible(kind);
    if (!elg.ok) { toast(lt.ico + ' ' + lt.name + ' 불가 · ' + elg.why, 'warn', 2600); sfx('fail'); return; }
    var per = loanPerFor(kind);
    S.loan = { kind: kind, left: lt.shifts, per: per, prin: lt.prin, extra: 0, prepaid: 0 };
    S.money = Math.min(MAX_MONEY, (S.money || 0) + lt.amt);
    toast(lt.ico + ' ' + lt.name + ' 실행 · +' + wonShort(lt.amt) + ' · 교대마다 ' + wonShort(per) + '씩 ' + lt.shifts + '교대 상환 · 이자 ' + wonShort((per - lt.prin) * lt.shifts) + (creditGrade().key === 'A' ? ' (A등급 10% 할인)' : ''), 'good', 3600);
    feedAdd('🏦', lt.name + ' 실행 · ' + wonShort(lt.amt), 2);
    sfx('buy'); vibrate(14);
  }
  function buyHonorDon() {
    /* v3.11 — 명예 기부: 프레스티지 재화(명예)의 반복 소비처 (Cookie Clicker · STONKS charity) */
    if ((S.honor || 0) < HONOR_DON) { toast('명예가 부족합니다 · 기부에 ' + HONOR_DON + '점 필요 (보유 ' + (S.honor || 0) + '점)', 'bad', 2400); sfx('fail'); return; }
    S.honor -= HONOR_DON;
    S.honorDon = Math.min(99999, (S.honorDon || 0) + 1);
    S.brand = Math.min(100, (S.brand == null ? 60 : S.brand) + HONOR_DON_BRAND);
    addMorale(HONOR_DON_MORALE, 'honor_don', '명예 기부', '🏛️', 150);
    toast('🏛️ 사내 명예 기부 · 명예 −' + HONOR_DON + '점 · 사기 +' + HONOR_DON_MORALE + ' · 브랜드 +' + HONOR_DON_BRAND + ' (누적 ' + S.honorDon + '회)', 'good', 3000);
    feedAdd('🏛️', '사내 명예 기부 · 누적 ' + S.honorDon + '회', 5);
    sfx('buy'); vibrate(14);
    renderShop(); syncHud(); save();
  }

  /* ───────────────────────────── 시작 ───────────────────────────── */
  function boot() {
    load();
    var appEl = document.getElementById('app');
    if (appEl && !S.seen) appEl.classList.add('intro-open');
    sf = window.SF3D && window.SF3D.create ? window.SF3D.create(document.getElementById('scene'), {
      onProduce: function (laneId, kind) {
        if (kind === 'biw') {
          var vb = bodyValue();
          S.money = Math.min(MAX_MONEY, S.money + vb);
          S.bodies++;
          weekAdd('bodies', 1);
          resAdd(1);   /* v3.9 — 차체 완성 연구 포인트 */
          pop('+' + wonShort(vb), 50, 44, true);
          addMastery(activeACells(), 1);
          dailyAdd('body', 1);
          bundleAdd('body', 'A');
        } else {
          var g = rollGrade();
          /* v3.6 — 금형 장착·연마 후 첫 2타는 초물 검사: 전수 A등급 + 15% 단가 */
          var fo = (S.firstOff || 0) > 0;
          if (fo) { S.firstOff--; g = 'A'; }
          S.qa[g] = (S.qa[g] || 0) + 1;
          var vp = Math.round(partValue() * GRADE_MUL[g] * (fo ? 1.15 : 1));
          S.money = Math.min(MAX_MONEY, S.money + vp);
          S.parts++;
          S.shift.prod++;
          /* v3.5 — 금형 타발 1타 · SPC 치수 샘플 · 주간 목표 */
          if (!S.shiftQa) S.shiftQa = { A: 0, B: 0, C: 0 };
          S.shiftQa[g] = (S.shiftQa[g] || 0) + 1;
          addDieStroke();
          spcAdd(g);
          weekAdd('parts', 1);
          /* v3.7 — SPC Nelson 규칙 감지 · 추세 기반 자동 연마 */
          spcAfterProduce();
          /* v3.7 — 납품 컬렉션 바구니 (Stardew Community Center식) */
          bundleAdd(g, S.die);
          /* 수주 차종과 현재 금형이 같을 때만 수량으로 인정한다 */
          if (S.order && S.order.die === S.die) S.shift.match = (S.shift.match || 0) + 1;
          /* v3.9 — 스크랩 싱크(Satisfactory AWESOME Sink): 수주 수량을 넘긴 잉여 단품·다른 금형 단품을 포인트로 적립 */
          if (S.order && (S.order.die !== S.die || (S.shift.match || 0) > (S.order.qty || 0))) {
            sinkAdd(Math.max(10, Math.round(vp / 40)));
          }
          /* v3.6 — 번개 수주 진행·완료 (v3.7 — 연속 달성 콤보 배율) */
          if (S.flash && S.flash.die === S.die) {
            S.flash.prog++;
            if (S.flash.prog >= S.flash.qty) {
              var fs = Math.min(4, S.flashStreak || 0);
              var flr = Math.round(S.flash.reward * (1 + 0.25 * fs));
              S.flash = null;
              S.flashStreak = Math.min(8, (S.flashStreak || 0) + 1);
              S.shiftFlashDone = (S.shiftFlashDone || 0) + 1;
              S.money = Math.min(MAX_MONEY, S.money + flr);
              toast('⚡ 번개 수주 납품 완료 · 연속 ' + S.flashStreak + (fs ? ' (×' + (1 + 0.25 * fs).toFixed(2) + ')' : '') + ' · +' + wonShort(flr), 'good', 3000);
              pop('⚡+' + wonShort(flr), 50, 40, true);
              sfx('ok');
            }
          }
          if (fo && S.firstOff === 0) toast('✅ 초물 검사 통과 · 2타 A등급 확인 · 양산 전환', 'good', 2400);
          /* C등급은 재작업 행으로 → 부스가 있으면 시간을 들여 복구한다 */
          if (g === 'C') {
            S.rework.q = Math.min(99, (S.rework.q || 0) + 1);
            S.rework.lost = (S.rework.lost || 0) + Math.round(partValue() * (1 - GRADE_MUL.C));
            /* v3.7 — C등급 유출은 브랜드 품질을 깎는다 */
            S.brand = Math.max(0, (S.brand == null ? 60 : S.brand) - 0.15);
            if (S.rework.q === 3) toast('C등급 3건 적재 · 재작업 부스를 세우면 복구됩니다', 'warn', 3000);
          }
          addWear(0.9);
          if (S.parts % 5 === 0) pop('+' + wonShort(vp) + (g === 'A' ? '' : ' · ' + g), 50, 58, false);
          /* v3.4 — 공정 숙련도·일일 미션 */
          addMastery(activePCells(), 1);
          dailyAdd('parts', 1);
        }
        var now = performance.now() / 1000;
        if (now - shipSfxT > 1.1) { shipSfxT = now; sfx('ship'); }
        syncHud();
      },
      onBeat: function (kind) {
        var now = performance.now() / 1000;
        if (kind === 'press') {
          if (now - pressSfxT > 0.85) { pressSfxT = now; sfx('press'); }
        } else if (kind === 'weld') {
          /* v3.4 — v2.2부터 정의만 있고 쓰이지 않던 'weld' 사운드를 스파크에 연결 */
          if (now - weldSfxT > 0.22) { weldSfxT = now; sfx('weld'); }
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

    /* v3.3 — URL로 그래픽 모드를 고정할 수 있다 (?gfx=lite / ?gfx=high) */
    try {
      var qg = new URLSearchParams(location.search).get('gfx');
      if (qg === 'lite' || qg === 'high') { S.gfx = qg; gfxTried = true; }
    } catch (e) { }
    if (!S.rework) S.rework = { q: 0, fixed: 0, lost: 0 };
    if (!Array.isArray(S.ach)) S.ach = [];
    if (!S.mastery || typeof S.mastery !== 'object') S.mastery = {};
    if (!S.od) S.od = { stress: 0, on: false };
    S.od.on = false;
    if (!Array.isArray(S.prodHist)) S.prodHist = [];
    if (!Array.isArray(S.ach)) S.ach = [];
    if (sf && sf.loadHist && S.robotHist) { try { sf.loadHist(S.robotHist); } catch (e) { } }
    if (!S.market) S.market = rollMarket(S.shift.n);
    /* v3.9 — 다음 교대 시장 시황 미리보기(기술 연구 '시장 예측')용 */
    if (!S.nextMarket || !DIES[S.nextMarket.die]) S.nextMarket = rollMarket(S.shift.n + 1);
    if (!S.offers || !S.offers.length) S.offers = makeOffers(S.shift.n);
    /* v3.7 — 첫 부팅에도 수주 객체를 복사해 offers[0]와의 별칭을 끊는다 */
    if (!S.order) S.order = Object.assign({}, S.offers[0]);
    S.shift.match = S.shift.match || 0;
    S.shift.swaps = S.shift.swaps || 0;
    if (S.order && S.shift.goal !== S.order.qty) S.shift.goal = S.order.qty;
    if (S.order && !S.order.kind) S.order.kind = 'std';
    if (!Array.isArray(S.codex)) S.codex = [];
    if (S.spcDie !== S.die) { S.spc = []; S.spcDie = S.die; }
    if (!S.bundle) S.bundle = { doorA: 0, hood: 0, fender: 0, roof: 0, bodies: 0, claimed: [] };
    if (!Array.isArray(S.bundle.claimed)) S.bundle.claimed = [];

    applyCfg();
    syncAlarmGap();
    /* v3.7 — 저장된 알람 카운트다운·간격을 그대로 복원(새로고침으로 알람을 미루거나 야간 페널티를 날리지 않게) */
    if (isFinite(+S.alarmGap) && +S.alarmGap >= 14) alarmGap = Math.max(14, Math.min(64, +S.alarmGap));
    if (isFinite(+S.alarmTimer) && +S.alarmTimer >= 0) alarmTimer = Math.max(0, Math.min(120, +S.alarmTimer));
    /* v3.8 — 돌발 쿨다운·알람 유예도 저장값에서 복원(새로고침으로 쿨다운을 지울 수 없게) */
    if (isFinite(+S.manualCd) && +S.manualCd > 0) manualCd = Math.max(0, Math.min(60, +S.manualCd));
    if (isFinite(+S.alarmCooldown) && +S.alarmCooldown >= 0) alarmCooldown = Math.max(0, Math.min(60, +S.alarmCooldown));
    S.manualCd = undefined; S.alarmCooldown = undefined;
    syncHud();
    renderShop();
    /* v3.5 — 특성 선택 도중 새로고침했으면 같은 3장으로 다시 띄운다 */
    if (Array.isArray(S.perkDraft) && S.perkDraft.length === 3 && !S.perk) {
      setTimeout(function () { openPerkDraft(true); }, 700);
    }
    /* v3.6 — 미해결 알람 복원 (새로고침으로 알람을 회피할 수 없게) */
    if (S.pendingAlarm) {
      var pa = S.pendingAlarm; S.pendingAlarm = null;
      setTimeout(function () {
        if (curMission || !sf) return;
        var pm = null, pc = null;
        for (var i = 0; i < MISSIONS.length; i++) if (MISSIONS[i].id === pa.id) { pm = MISSIONS[i]; break; }
        var cs = availableCells();
        for (var k = 0; k < cs.length; k++) if (cs[k].key === pa.key) { pc = cs[k]; break; }
        if (!pm || !pc) return;
        pm.done = false; curMission = pm; missionCell = pc;
        forcedMission = !!pa.forced; alarmClock = Math.max(0, +pa.clock || 0);
        sf.setAlarm(pc.key); if (sf.setAlarmCode) sf.setAlarmCode(pm.code);
        el.alarmCell.textContent = ((LANE_LABEL[pc.lane] || '') + ' ' + (CELL_LABEL[pc.id] || pc.name)).trim();
        el.alarmCode.textContent = pm.code + ' · 라인 정지 · 복원';
        el.alarmBar.hidden = false;
        showMission(); layoutAlarm(); syncHud();
        /* v3.10 — 오답 5초 재점검 잠금을 새로고침으로 우회하지 못하게 저장된 잠금을 다시 건다 */
        if (S.retryLeft > 0) {
          retryUntil = performance.now() + S.retryLeft * 1000;
          lockMissionOpts();
        }
        S.retryLeft = 0;
        toast('⚠ 미해결 알람이 복원되었습니다 · 라인 정지 상태', 'warn', 2800);
      }, 80);
    }
    bindJoystick();
    layoutAlarm();
    setTimeout(layoutAlarm, 600);

    var offInfo = null;
    if (S.seen && S.lastTs) {
      var awayMs = Math.max(0, Date.now() - S.lastTs);
      var capMs = Math.min(awayMs, 8 * 3600 * 1000);
      if (capMs / 1000 > 120) {
        /* v3.8 — 심야(22~08시) 자동운전 예약: 기본 50% 대신 심야 시간대 80% 효율로 가산 */
        var offNightSec = S.nightAuto ? Math.min(capMs / 1000, nightOverlapSec(S.lastTs, S.lastTs + capMs)) : 0;
        var offDaySec = capMs / 1000 - offNightSec;
        var gain = (offDaySec * 0.5 + offNightSec * NIGHT_AUTO_OFF_MUL) * Math.max(0, S.rate);
        if (gain > 300) {
          S.money = Math.min(MAX_MONEY, S.money + gain);
          offInfo = { sec: capMs / 1000, gain: gain, capped: awayMs > 8 * 3600 * 1000, nightSec: offNightSec };
        }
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
      ambient(true);
      ensureDaily();
      /* v3.9 — 기존 세이브에 이미 모인 도감 마일스톤(6/12/18/24종)을 부팅 시 1회 지급 */
      checkCodexMile();
      if (S.shift.left <= 0) startShift(S.shift.n);
      if (first) {
        toast('가동 시작 · ' + dieDef().name + ' 금형 · ' + won(partValue()) + '/EA', 'good', 3000);
        toast('📋 수주는 교대 스트립에서 · 🎁 보너스 특성은 교대 종료 후', '', 3200);
      }
      if (offInfo) {
        setTimeout(function () {
          var hh = Math.floor(offInfo.sec / 3600), mm = Math.floor((offInfo.sec % 3600) / 60);
          var ago = hh ? hh + '시간 ' + mm + '분' : (mm ? mm + '분' : Math.round(offInfo.sec) + '초');
          if (el.offTxt) {
            el.offTxt.innerHTML = '약 <b>' + ago + '</b> 동안 라인을 비웠습니다.<br>' +
              '복귀 보상 <b>' + won(offInfo.gain) + '</b> (50% 효율' + (offInfo.capped ? ' · 최대 8시간' : '') + ')<br>' +
              (offInfo.nightSec > 0 ? '<span style="color:#ffe1a8;font-size:11.5px">🌙 심야 자동운전 · 야간 ' + Math.round(offInfo.nightSec / 60) + '분을 80% 효율로 가산</span><br>' : '') +
              '<span style="color:#8ea3c1;font-size:11.5px">예지보전을 올리면 알람이 덜 몰리고, 금형 교체를 줄이면 택트가 살아납니다.</span>';
          }
          el.offline.hidden = false;
        }, 900);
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
    el.quest.addEventListener('click', function () {
      if (questAction === 'teach' && questRobot) { sf.openRobot(questRobot); return; }
      if (questAction === 'polish') { openShop(); setTimeout(function () { shopGo(3); }, 80); return; }
      if (questAction === 'power') { openShop(); setTimeout(function () { shopGo(4); }, 80); return; }
      openShop();
    });
    document.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-close');
        if (t === 'shop') closeShop();
        if (t === 'confirm') el.confirm.hidden = true;
        if (t === 'settings') el.settings.hidden = true;
        if (t === 'report') el.report.hidden = true;
        if (t === 'prestige') el.prestige.hidden = true;
        if (t === 'orders' && el.orders) el.orders.hidden = true;
        refreshSheetState();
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
      /* v3.7 — 금형 교체·연마·차단기 트립 중에는 돌발 알람을 열지 않는다(배너 겹침·이중 정지 방지) */
      if (S.dieT > 0) { toast('금형 작업이 끝난 뒤 돌발 점검을 열 수 있습니다', 'warn', 1800); return; }
      if ((S.breaker || 0) > 0) { toast('차단기가 재투입된 뒤 돌발 점검을 열 수 있습니다', 'warn', 1800); return; }
      if (manualCd > 0) { toast('돌발 점검은 ' + Math.ceil(manualCd) + '초 뒤 가능합니다', 'warn'); return; }
      alarmCooldown = 0;
      triggerAlarm(true);
      if (curMission) {
        manualCd = 45;
        toast('돌발 미션 발생 · 보상 60%', 'warn');
      }
    });
    el.btnSpeed.addEventListener('click', function () {
      gameSpeed = gameSpeed === 1 ? 2 : (gameSpeed === 2 ? 3 : 1);
      sf.setSpeed(gameSpeed);
      el.btnSpeed.querySelector('span').textContent = gameSpeed + 'x';
      el.btnSpeed.classList.toggle('on', gameSpeed > 1);
      toast(gameSpeed + '배속', '', 1000);
    });
    /* v3.3 일시정지 */
    function setPaused(p) {
      paused = !!p;
      if (sf) sf.setPaused(paused);
      if (paused) ambient(false); else if (started) ambient(true);
      if (el.btnPause) {
        el.btnPause.classList.toggle('on', paused);
        var sp = el.btnPause.querySelector('span');
        if (sp) sp.textContent = paused ? '▶' : '⏸';
      }
      if (el.pauseTxt) el.pauseTxt.textContent = paused ? '재생' : '정지';
      syncHud();
      toast(paused ? '일시정지 · 생산·교대·알람이 멈춥니다' : '재생', '', 1600);
    }
    if (el.btnPause) el.btnPause.addEventListener('click', function () { setPaused(!paused); });
    /* v3.3 라인 프리셋 시점 */
    var laneCtl = document.getElementById('laneCtl');
    if (laneCtl) laneCtl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b || b.disabled) return;
      var id = b.dataset.lane;
      if (id === 'ALL') {
        if (sf.viewAll) sf.viewAll();
      } else if (!(sf.focusLane && sf.focusLane(id))) {
        toast('아직 착공하지 않은 라인입니다', '', 1400); return;
      }
      Array.prototype.forEach.call(laneCtl.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
      toast(id === 'ALL' ? '전체 라인 시점' : id + ' 라인 시점', '', 1200);
    });
    /* v3.3 상점 섹션 내비 */
    var shopNav = document.getElementById('shopNav');
    var navT = null;
    if (shopNav) shopNav.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (b) shopGo(+b.dataset.sec);
    });
    if (el.shopList) el.shopList.addEventListener('scroll', function () {
      clearTimeout(navT); navT = setTimeout(syncShopNav, 120);
    });
    el.btnSound.addEventListener('click', function () {
      S.sound = !S.sound;
      el.btnSound.querySelector('span').textContent = S.sound ? '🔊' : '🔇';
      el.btnSound.classList.toggle('off', !S.sound);
      if (S.sound) { sfx('ok'); ambient(true); } else ambient(false);
      save();
    });
    el.btnSound.querySelector('span').textContent = S.sound ? '🔊' : '🔇';
    el.btnSound.classList.toggle('off', !S.sound);

    el.btnWalk.addEventListener('click', function () { setWalk(!sf.walkState().on); });
    var zi = document.getElementById('btnZoomIn'), zo = document.getElementById('btnZoomOut');
    if (zi) zi.addEventListener('click', function () { if (sf.zoomIn) sf.zoomIn(); });
    if (zo) zo.addEventListener('click', function () { if (sf.zoomOut) sf.zoomOut(); });
    /* v3.2 — 기본 시점 복귀 · 공정 인포뷰 */
    var bh = document.getElementById('btnHome'), bi = document.getElementById('btnInfo');
    if (bh) bh.addEventListener('click', function () {
      if (sf.home) sf.home();
      toast('기본 시점으로 복귀', '', 1200);
    });
    if (bi) bi.addEventListener('click', function () {
      var on = sf.setInfoView ? sf.setInfoView(!sf.infoView()) : false;
      bi.classList.toggle('on', !!on);
      if (el.infoLegend) el.infoLegend.hidden = !on;
      toast(on ? '공정 인포뷰 · 셀 택트·간섭구역·티칭 궤적' : '인포뷰 끔', '', 1800);
    });
    window.addEventListener('resize', function () { setTimeout(miniSetup, 60); });
    window.addEventListener('orientationchange', function () { setTimeout(miniSetup, 150); });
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
      /* v3.4 — 셀에 로봇이 있으면 그 로봇 펜던트를 바로 연다 */
      var rl = sf.robots ? sf.robots().filter(function (r) { return r.cellKey === cell.key; }) : [];
      if (rl.length) { sf.openRobot(rl[0].id); return; }
      var st = (sf.stationStats ? sf.stationStats().filter(function (s) { return s.key === cell.key; })[0] : null);
      toast((CELL_LABEL[cell.id] || cell.name) + ' · 정상 가동' + (st ? ' · 처리 ' + st.served + ' · 대기 ' + st.wait + 's' : ''), '', 2000);
    });
    el.mClose.addEventListener('click', closeMission);
    if (el.mLater) el.mLater.addEventListener('click', function () {
      if (!curMission) return;
      el.mission.hidden = true;
      el.alarmBar.hidden = false;
      toast('알람은 그대로입니다 · 배너의 [점검]으로 돌아오세요', '', 2400);
    });
    if (el.offBtn) el.offBtn.addEventListener('click', function () { el.offline.hidden = true; });
    if (el.pOk) el.pOk.addEventListener('click', doCert);
    if (el.pCancel) el.pCancel.addEventListener('click', function () { el.prestige.hidden = true; });
    if (el.uiDie) {
      /* 금형 칩을 누르면 금형 창고로 바로 이동 */
      el.uiDie.style.cursor = 'pointer';
      el.uiDie.addEventListener('click', function () {
        openShop();
        setTimeout(function () { shopGo(2); }, 40);
      });
    }
    /* v3.4 수주 보드 · 특성 · 오버드라이브 · 카메라 회전 */
    if (el.shiftStrip) {
      el.shiftStrip.addEventListener('click', openOrders);
      el.shiftStrip.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openOrders(); }
      });
    }
    if (el.ordClose) el.ordClose.addEventListener('click', function () { el.orders.hidden = true; refreshSheetState(); });
    var ordAutoBtn = document.getElementById('ordAuto');
    if (ordAutoBtn) ordAutoBtn.addEventListener('click', toggleAutoOrder);
    if (el.perkSkip) el.perkSkip.addEventListener('click', function () { choosePerk(null); });
    var perkRb0 = document.getElementById('perkReroll');
    if (perkRb0) perkRb0.addEventListener('click', rerollPerkDraft);
    if (el.btnOD) el.btnOD.addEventListener('click', toggleOD);
    var od = document.getElementById('btnRotL'), od2 = document.getElementById('btnRotR');
    if (od) od.addEventListener('click', function () { if (sf.rotateCam) sf.rotateCam(-0.34); });
    if (od2) od2.addEventListener('click', function () { if (sf.rotateCam) sf.rotateCam(0.34); });
    if (el.btnSettings) el.btnSettings.addEventListener('click', openSettings);
    if (el.btnReport) el.btnReport.addEventListener('click', openReport);
    /* v3.6 — 리포트의 공장 조례 버튼 (이벤트 위임: 리포트가 2.5초마다 다시 그려져도 동작) */
    if (el.reportBody) el.reportBody.addEventListener('click', function (e) {
      /* v3.10 — 리포트 바로가기 칩 */
      var nb = e.target && e.target.closest ? e.target.closest('.rep-nav button') : null;
      if (nb) {
        var secN = document.getElementById('repsec' + nb.dataset.sec);
        if (secN) {
          var rbN = el.reportBody;
          var navEl = document.getElementById('repNav');
          var navH = navEl ? navEl.offsetHeight : 0;
          var topN = secN.getBoundingClientRect().top - rbN.getBoundingClientRect().top + rbN.scrollTop - navH - 6;
          rbN.scrollTop = Math.max(0, topN);
          repNavActive = +nb.dataset.sec || 0;
          Array.prototype.forEach.call(rbN.querySelectorAll('.rep-nav button'), function (x) { x.classList.toggle('on', x === nb); });
        }
        return;
      }
      /* v3.8 — 수요 응답 · 심야 자동운전 · 공장 견학 토글 */
      var tg = e.target && e.target.closest ? e.target.closest('.opt-toggle') : null;
      if (tg) {
        var act = tg.getAttribute('data-act');
        var nxtNote = ' · 다음 교대부터 적용';
        if (act === 'dr') {
          S.dr = !S.dr;
          toast(S.dr ? '🤝 수요 응답 예약 켜짐' + nxtNote + ' · 피크 ≤ 계약전력 납품 시 +' + wonShort(drReward()) + ' · 초과 시 −' + wonShort(DR_PENALTY) : '수요 응답 예약 꺼짐' + nxtNote, S.dr ? 'good' : '', 3000);
        } else if (act === 'night') {
          S.nightAuto = !S.nightAuto;
          toast(S.nightAuto ? '🌙 심야 자동운전 켜짐' + nxtNote + ' · 야간 전력 단가 −10% · 22~08시 복귀 보상 80%' : '심야 자동운전 꺼짐' + nxtNote, S.nightAuto ? 'good' : '', 3000);
        } else if (act === 'tour') {
          S.tour = !S.tour;
          toast(S.tour ? '🏭 다음 교대 공장 견학 예약 · 납품·품질 충족·오답 0이면 +' + wonShort(tourReward()) + ' · 브랜드 +' + TOUR_BRAND : '다음 교대 공장 견학 예약 취소', S.tour ? 'good' : '', 3000);
        }
        sfx('buy'); syncHud(); save(); renderReport();
        return;
      }
      var b = e.target && e.target.closest ? e.target.closest('.ord-pick, .title-pick') : null;
      if (!b || b.disabled) return;
      /* v3.9 — 기술 연구 · 현장 반장 · 싱크 쿠폰 · 사내보 · 홍보 · 대출 버튼 */
      var pact = b.dataset.act || 'ord';
      if (pact === 'res') { buyResearch(b.dataset.id); syncHud(); save(); renderReport(); return; }
      if (pact === 'mgr') { setManager(b.dataset.id); syncHud(); save(); renderReport(); return; }
      if (pact === 'sink-print') { printSinkCoupon(); syncHud(); save(); renderReport(); return; }
      if (pact === 'sink-print-bulk') { printSinkCouponsBulk(); syncHud(); save(); renderReport(); return; }
      if (pact === 'sink-buy') { buySinkItem(b.dataset.id); syncHud(); save(); renderReport(); return; }
      if (pact === 'loan-pay') { repayLoanEarly(); syncHud(); save(); renderReport(); return; }
      if (pact === 'news-adj') { adjustNews(); syncHud(); save(); renderReport(); return; }
      if (pact === 'campaign') { buyCampaign(); syncHud(); save(); renderReport(); return; }
      if (pact === 'loan') { takeLoan(b.dataset.id); syncHud(); save(); renderReport(); return; }
      if (pact === 'title') {
        var tt2 = b.dataset.id;
        if ((S.titles || []).indexOf(tt2) < 0) return;
        S.heroTitle = tt2;
        toast('🏷 대표 칭호 변경 · ' + tt2 + ' · HUD에 표시됩니다', 'good', 2400);
        sfx('buy'); syncHud(); save(); renderReport(); return;
      }
      var oid = b.dataset.ord;
      if (!ORD_BY_ID[oid]) return;
      S.ordinance = (S.ordinance === oid) ? null : oid;
      syncAlarmGap();
      if (sf) sf.setConfig({ taktMul: effectiveTaktMul(), pressMul: pressTaktMul() });
      var synNow = synergyList();
      toast(S.ordinance ? ORD_BY_ID[S.ordinance].ico + ' 공장 조례 적용 · ' + ORD_BY_ID[S.ordinance].name + (synNow.length ? ' · ⚡시너지 ' + synNow[0].name + ' (' + synNow[0].desc + ')' : '') : '공장 조례 해제', S.ordinance ? 'good' : '', 2800);
      sfx('buy');
      syncHud(); save(); renderReport();
    });
    if (el.reportBody) {
      el.reportBody.addEventListener('pointerdown', function () { reportHoldT = performance.now(); }, { passive: true });
      el.reportBody.addEventListener('focusin', function () { reportHoldT = performance.now(); });
    }
    if (el.mini) el.mini.addEventListener('click', miniTap);
    if (window.MutationObserver) {
      ['shop', 'settings', 'report', 'mission', 'confirm', 'prestige', 'offline', 'orders', 'perk'].forEach(function (id) {
        var e = document.getElementById(id);
        if (e) new MutationObserver(refreshSheetState).observe(e, { attributes: true, attributeFilter: ['hidden'] });
      });
    }
    refreshSheetState();

    var volT = null;
    function volSave() { clearTimeout(volT); volT = setTimeout(save, 600); }
    if (el.volSfx) el.volSfx.addEventListener('input', function () {
      S.vol.sfx = Math.max(0, Math.min(1, (+el.volSfx.value) / 100));
      setText(el.volSfxVal, el.volSfx.value);
      sfx('press'); volSave();
    });
    if (el.volAmb) el.volAmb.addEventListener('input', function () {
      S.vol.amb = Math.max(0, Math.min(1, (+el.volAmb.value) / 100));
      setText(el.volAmbVal, el.volAmb.value);
      ambUpdate(); volSave();
    });
    if (el.optHaptic) el.optHaptic.addEventListener('click', function () {
      S.haptic = !S.haptic; syncSettings(); vibrate(20); save();
    });
    if (el.optZoom) el.optZoom.addEventListener('click', function () {
      S.autozoom = !S.autozoom; syncSettings(); applyCfg(); save();
    });
    if (el.optGfx) el.optGfx.addEventListener('click', function () {
      S.gfx = S.gfx === 'lite' ? 'high' : 'lite';
      applyGfx(); syncSettings(); save();
      toast(S.gfx === 'lite' ? '저사양 모드 · 그림자/해상도 낮춤' : '고화질 모드 · 그림자 켜짐', '', 2000);
    });
    syncSettings();

    /* 미션 선택 키보드 단축키 (A/B/C · 1/2/3) */
    window.addEventListener('keydown', function (e) {
      if (!curMission || curMission.done || el.mission.hidden) return;
      var k = String(e.key || '').toLowerCase();
      var idx = 'abc'.indexOf(k) >= 0 ? 'abc'.indexOf(k) : ('123'.indexOf(k));
      if (idx < 0) return;
      var btns = el.mOpts.querySelectorAll('.opt');
      if (!btns[idx]) return;
      e.preventDefault();
      btns[idx].click();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (el.orders && !el.orders.hidden) { el.orders.hidden = true; refreshSheetState(); return; }
        if (curMission && !curMission.done) { el.mission.hidden = true; el.alarmBar.hidden = false; }
        else if (!el.shop.hidden) closeShop();
        else if (!el.settings.hidden) el.settings.hidden = true;
        else if (!el.report.hidden) el.report.hidden = true;
        refreshSheetState();
      }
    });
    /* v3.4 — 카메라 회전 단축키 Q / E (워킹 모드·펜던트 열림 중에는 제한) */
    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.body.classList.contains('pd-open')) return;
      if (sf.walkState && sf.walkState().on) return;
      var k = String(e.key || '').toLowerCase();
      if (k === 'q' && sf.rotateCam) sf.rotateCam(-0.32);
      else if (k === 'e' && sf.rotateCam) sf.rotateCam(0.32);
    });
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
      if (document.hidden) { save(); ambient(false); }
      else { syncHud(); if (started) ambient(true); }
    });
    setInterval(function () { if (started) save(); }, 8000);
    window.addEventListener('pagehide', save);
    if (started) drawMini();
    requestAnimationFrame(loop);
  }

  /* ───────────────────────────── 메인 루프 ───────────────────────────── */
  /* v3.7 — 계약전력 초과 지속 → 차단기 트립(Satisfactory 파워 트립) */
  function tripBreaker() {
    /* v3.8 — ESS 축전: 교대당 Lv회까지 차단기 트립을 흡수한다(부하가 그대로면 10초 뒤 다시 시도) */
    if ((S.essLv || 0) > 0 && (S.essUse || 0) < S.essLv) {
      S.essUse = (S.essUse || 0) + 1;
      S.overT = 0; S.overWarned = false;
      toast('🔋 ESS 축전 방전 · 차단기 트립 방지 (' + (S.essLv - (S.essUse || 0)) + '회 남음)', 'good', 3200);
      sfx('buy'); syncHud(); save();
      return;
    }
    S.breaker = BREAKER_SEC;
    S.overT = 0; S.overWarned = false;
    if (sf) sf.setConfig({ powerCut: true });
    toast('⚡ 전력 과부하 · 차단기 트립 · 모든 라인 정지 (' + BREAKER_SEC + '초 뒤 재투입)', 'bad', 3600);
    sfx('fail'); vibrate(70);
    syncHud(); save();
  }

  function tickFactory(dt) {
    var gdt = dt * gameSpeed;
    /* v3.4 — 오버드라이브 스트레스 · OEE 운전 시간 · 생산 추이 샘플 */
    if (!S.od) S.od = { stress: 0, on: false };
    /* v3.7 — 알람 모달·금형 작업·차단기 트립 중에는 전력 사용량과 오버드라이브 스트레스를 고정한다.
       (예전엔 알람 모달을 오래 열어둔 동안 교대 시계는 멈춘 채 전력·스트레스만 계속 쌓였다) */
    var halt = !!curMission || S.dieT > 0 || isDieWorn();
    var hold = halt || (S.breaker || 0) > 0;
    S.runSec = (S.runSec || 0) + gdt;
    if (!hold) {
      /* v3.5 — 전력 사용량(교대 1회 = 8시간 가동 환산). 오버드라이브는 부하 1.25배 */
      S.powerKwh = (S.powerKwh || 0) + powerKw() * gdt * (POWER_HOURS / SHIFT_LEN);
      if (S.od && S.od.on) S.odSec = (S.odSec || 0) + gdt;
      /* v3.7 — 최대수요(피크) 기록 + 계약전력 초과 감시 → 10초 지속 시 차단기 트립 */
      var kwNow = powerKw();
      if (kwNow > (S.peakKw || 0)) S.peakKw = kwNow;
      var overKw = kwNow - contractKw();
      if (overKw > 0) {
        S.overT = (S.overT || 0) + gdt;
        if (!S.overWarned) {
          S.overWarned = true;
          toast('⚡ 계약전력 초과 · ' + kwNow + 'kW > ' + contractKw() + 'kW · ' + OVER_TRIP_SEC + '초 지속 시 차단기 트립', 'warn', 3200);
        }
        if (S.overT >= OVER_TRIP_SEC) tripBreaker();
      } else {
        S.overT = Math.max(0, (S.overT || 0) - gdt * 2);
        if (S.overT <= 0) S.overWarned = false;
      }
    }
    /* v3.7 — 차단기 트립 카운트다운: 모든 라인 정지 후 8초 뒤 자동 재투입 */
    if ((S.breaker || 0) > 0) {
      S.breaker = Math.max(0, S.breaker - gdt);
      S.stoppedSec += gdt;
      if (S.breaker === 0) {
        if (sf) sf.setConfig({ powerCut: false });
        toast('⚡ 차단기 재투입 · 전력 복구' + (powerOverKw() > 0 ? ' (부하가 아직 계약전력 초과!)' : ''), powerOverKw() > 0 ? 'warn' : 'good', 2600);
        syncHud();
      }
    }
    if (S.od.on) {
      if (hold) {
        /* 정지 중에는 프레스가 식는다 */
        S.od.stress = Math.max(0, S.od.stress - gdt * OD_COOL);
      } else {
        S.od.stress = Math.min(OD_MAX, S.od.stress + gdt * OD_GAIN);
        if (S.od.stress >= OD_MAX) {
          S.od.on = false;
          S.wear.press = Math.min(100, (S.wear.press || 0) + 6);
          toast('🔥 프레스 과열 한계 · 오버드라이브 자동 정지 (마모 +6%)', 'bad', 3000);
          sfx('fail'); vibrate(70);
          if (sf) sf.setConfig({ taktMul: effectiveTaktMul(), pressMul: pressTaktMul() });
        }
      }
    } else if (S.od.stress > 0) {
      S.od.stress = Math.max(0, S.od.stress - gdt * OD_COOL);
    }
    histAcc += gdt;
    if (histAcc >= 4) {
      histAcc = 0;
      if (!Array.isArray(S.prodHist)) S.prodHist = [];
      S.prodHist.push({
        p: S.parts, m: Math.round(S.money), t: Math.round(S.runSec),
        d: Math.round(S.stoppedSec || 0),
        a: S.qa.A || 0, b: S.qa.B || 0, c: S.qa.C || 0
      });
      if (S.prodHist.length > 30) S.prodHist.shift();
    }
    /* v3.3 재작업 부스 — 쌓인 C등급을 한 건씩 복구해 손실의 일부를 되찾는다 */
    if (S.lines.rework && S.rework.q > 0) {
      /* v3.7 — 3급 공장 혜택: 재작업 속도 +10% */
      var rwSec = REWORK_SEC / (hasPerk('rework') ? 2 : 1) / (rankIdx() >= 2 ? 1.1 : 1);
      reworkT += gdt;
      while (S.rework.q > 0 && reworkT >= rwSec) {
        reworkT -= rwSec;
        S.rework.q--;
        S.rework.fixed = (S.rework.fixed || 0) + 1;
        var rec = Math.round(partValue() * 0.16 * (hasPerk('rework') ? 1.5 : 1));
        S.money = Math.min(MAX_MONEY, S.money + rec);
        /* v3.7 — 불량 분석 데이터 축적(10건마다 A등급 +0.5%p) · 브랜드 미세 회복 */
        S.reworkData = (S.reworkData || 0) + 1;
        S.brand = Math.min(100, (S.brand == null ? 60 : S.brand) + 0.05);
        dailyAdd('rework', 1);
        if (S.rework.fixed % 5 === 0) toast('재작업 복구 ' + S.rework.fixed + '건 · +' + wonShort(rec * 5), 'good', 2200);
        if (S.reworkData % 10 === 0) toast('🔬 불량 분석 ' + S.reworkData + '건 누적 · A등급 확률 +' + (reworkBonus() * 100).toFixed(1) + '%p', 'good', 2800);
      }
    } else if (!S.lines.rework) reworkT = 0;
    /* 금형 교체·연마 다운타임 — 단품 라인만 멈는다 */
    if (S.dieT > 0) {
      if (!curMission && (S.breaker || 0) <= 0) S.stoppedSec += gdt;   /* v3.7 — 알람·차단기와 이중 계상 방지 */
      S.dieT = Math.max(0, S.dieT - gdt);
      var dmax = S.dieTMax || dieSwapSec();
      if (el.dieFill) el.dieFill.style.width = (100 - (S.dieT / dmax) * 100).toFixed(1) + '%';
      if (S.dieT === 0) {
        var wasPolish = S.dieTask === 'polish';
        if (sf) {
          sf.setDieChange(false);
          if (sf.setWarn) sf.setWarn('P:press', false);
          if (wasPolish) sf.setConfig({ pressStop: false });
          if (sf.resetCycle) sf.resetCycle('P');
          if (sf.resumeCycle) sf.resumeCycle('P');
        }
        /* v3.6 — 금형 장착·연마 후 첫 2타는 초물 검사(전수 A등급) */
        /* v3.7 — 수명이 이미 소진된 금형으로 바꿨다면 프레스는 연마 전까지 서 있으므로 초물 검사를 걸지 않는다 */
        S.firstOff = isDieWorn() && !wasPolish ? 0 : 2;
        if (wasPolish) {
          var pd = S.die;
          if (!S.dieLife) S.dieLife = {};
          if (!S.polish) S.polish = {};
          S.dieLife[pd] = 0;
          S.polish[pd] = (S.polish[pd] || 0) + 1;
          /* 연마로 공구 마모가 사라지므로 이전 금형의 SPC 샘플도 새로 모은다 */
          S.spc = []; S.spcDie = S.die; S.spcAlert = '';
          pressStopOn = false;
          toast(dieDef().name + ' 연마 완료 · 타발 수명 100% · 프레스 재가동', 'good', 3000);
        } else if (isDieWorn()) {
          toast(dieDef().name + ' 금형 장착 완료 · 수명 소진 상태 — 연마 후 가동합니다', 'warn', 3000);
        } else {
          toast(dieDef().name + ' 금형 장착 완료 · 단품 라인 재가동', 'good', 2800);
        }
        S.dieTask = '';
        sfx('clank');
        syncHud(); save();
      }
    }
    /* v3.11 — 금형 수명 소진으로 프레스가 서 있는 동안도 정지 시간(OEE) 계상 (교대 시계·전력·스트레스는 위 hold로 정지) */
    if (isDieWorn() && !(S.dieT > 0) && !curMission && (S.breaker || 0) <= 0) S.stoppedSec += gdt;
    /* v3.6 — 자동 연마 예약: 수명 95% 도달 시 자동 시작 (수수료 +15%) */
    if (S.autoPolish && S.dieT <= 0 && (S.breaker || 0) <= 0 && !isDieWorn() && lifeOfCurrent() >= 0.95 && !(curMission && !curMission.done)) {
      startPolish(true);
    }
    /* v3.8 — SPC Nelson 규칙 전용 트러블슈팅 미션 발생 · v3.10 — 8규칙 전체 (규칙 감지 후 최소 25초 간격) */
    if (spcPending) {
      var srr = spcPending; spcPending = 0;
      var smid = SPC_MISSION[srr];
      if (smid && !curMission && S.dieT <= 0 && (S.breaker || 0) <= 0 && (S.runSec - spcMissionT) > 25) {
        var sm = null;
        for (var mi2 = 0; mi2 < M_SPC.length; mi2++) if (M_SPC[mi2].id === smid) { sm = M_SPC[mi2]; break; }
        var pcells = availableCells().filter(function (c) { return c.id === 'press'; });
        if (sm && pcells.length) {
          spcMissionT = S.runSec;
          beginAlarm({ mission: sm, cell: pcells[0] }, false);
          toast('📐 SPC 이상 패턴 감지 → 현장 점검 필요 · ' + sm.code, 'warn', 2800);
        }
      }
    }
    /* v3.6 — 사기 완만 수렴 + 재작업 적체 무드렛 (v3.7 — 복지·교육 기준선으로 수렴, 브랜드 품질도 60으로 완만히) */
    if (S.morale == null) S.morale = 55;
    var mBase = moraleBase();
    if (S.morale > mBase) S.morale = Math.max(mBase, S.morale - gdt * MORALE_DRIFT);
    else if (S.morale < mBase) S.morale = Math.min(mBase, S.morale + gdt * MORALE_DRIFT);
    if (S.brand == null) S.brand = 60;
    if (S.brand > 60) S.brand = Math.max(60, S.brand - gdt * 0.004);
    else if (S.brand < 60) S.brand = Math.min(60, S.brand + gdt * 0.004);
    if (S.rework && S.rework.q >= REWORK_BACKLOG) {
      var hasBacklogMood = false;
      var am = activeMoodlets();
      for (var mi = 0; mi < am.length; mi++) if (am[mi].id === 'backlog') { hasBacklogMood = true; break; }
      if (!hasBacklogMood) addMorale(-2, 'backlog', '재작업 적체', '♻️', 90);
    }
    /* 교대 시계 — 게임 속도에 맞춰 흐른다.
       알람으로 라인이 서 있거나 금형을 교체하는 동안은 교대 시간도 멈춘다
       (생산 기회가 없는데 목표만 깎이면 불공평하다). */
    if (!hold) {
      S.shift.left -= gdt;
      /* v3.6 — 번개 수주 타이머 (교대·알람·금형 작업과 같은 속도로 흐른다) */
      if (S.flash) {
        S.flash.left = Math.max(0, S.flash.left - gdt);
        if (S.flash.left <= 0) {
          var hadStreak = S.flashStreak || 0;
          S.flash = null;
          S.flashStreak = 0;
          toast('⚡ 번개 수주 시간 초과' + (hadStreak ? ' · 연속 ' + hadStreak + ' 리셋' : ''), hadStreak ? 'warn' : '', 2200);
        }
      }
      if (S.shift.left <= 0) endShift();
    }
    /* 알람으로 선 시간 계측 — 조치 후 모달을 열어둔 동안도 라인은 서 있으므로 포함한다
       v3.11 — 차단기 트립과 겹치면 두 번 계상되던 문제 수정 */
    if (curMission && (S.breaker || 0) <= 0) S.stoppedSec += gdt;
  }

  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.2, (now - lastTick) / 1000);
    lastTick = now;
    if (!started || !sf) return;
    if (paused || perkOpen) return;

    tickFactory(dt);
    if (perkOpen) return;

    /* v3.6 — 배속에서도 알람 간격·보상 감소·돌발 쿨다운이 게임 시간에 맞게 흐른다 */
    var gdt = dt * gameSpeed;
    if (!curMission) {
      /* 금형을 물리는 중 · 수명 소진으로 프레스가 서 있는 중에는 프레스 라인 알람이 날 수 없으므로 타이머도 세운다 */
      if (S.dieT <= 0 && !isDieWorn()) {
        alarmCooldown -= gdt;
        alarmTimer += gdt;
        if (alarmTimer > alarmGap && alarmCooldown <= 0) {
          alarmTimer = 0;
          triggerAlarm(false);
        }
      }
    } else if (!curMission.done) {
      alarmClock += gdt;
      /* v3.11 — B라인 보유 시 대기 알람(alarmQueue): 현재 알람 대응 중에도 다음 알람을 예약한다(예전엔 쌓일 경로가 없어 죽은 코드) */
      if (S.lines.lineB && alarmQueue.length < 2 && !curMission.special) {
        alarmTimer += gdt;
        if (alarmTimer > alarmGap) {
          alarmTimer = 0;
          triggerAlarm(false);
        }
      }
      if (secAcc > 0.5) {
        setText(el.mReward, won(missionReward()));
        var dp = Math.max(65, Math.round((1 - 0.35 * Math.min(1, alarmClock / 90)) * 100));
        if (el.mDecay) el.mDecay.style.width = dp + '%';
        if (el.mDecayTxt) setText(el.mDecayTxt, dp + '%');
      }
    }
    if (manualCd > 0) manualCd = Math.max(0, manualCd - gdt);

    /* v3.3 자동 저사양 감지 — 심하게 끊기는 기기는 한 번만 자동 전환 */
    if (!gfxTried && document.visibilityState !== 'hidden') {
      fpsN++; fpsT += dt;
      if (fpsT >= 4) {
        var fps = fpsN / fpsT;
        if (fps < 22 && S.gfx !== 'lite') {
          gfxTried = true; S.gfx = 'lite'; applyGfx(); syncSettings();
          toast('버벅임이 감지돼 저사양 모드로 전환했습니다 · 설정에서 되돌릴 수 있습니다', 'warn', 4200);
          save();
        }
        fpsN = 0; fpsT = 0;
      }
    }

    secAcc += dt;
    if (secAcc > 0.5) {
      secAcc = 0;
      syncHud();
    }
    miniT += dt;
    if (miniT > 0.55) { miniT = 0; drawMini(); }
    hudT += dt;
    if (hudT > 2.5) {
      hudT = 0;
      layoutAlarm();
      /* v3.5 — 리포트를 열어둔 채로도 수치가 살아 있게 2.5초마다 다시 그린다
         v3.10 — 사용자가 누르거나 포커스를 둔 직후 1.2초 동안에는 다시 그리지 않는다(버튼이 교체돼 터치·포커스가 끊기지 않게)
         v3.11 — 포커스가 리포트 안에 남아 있어도 보류 시간이 지나면 다시 그리고, 연속 재생성에서 포커스·활성 칩을 복원한다 */
      if (el.report && !el.report.hidden && (performance.now() - reportHoldT) > 1200) renderReport();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
