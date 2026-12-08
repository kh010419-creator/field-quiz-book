#!/usr/bin/env python3
"""출제자 표기('로봇 12년차')를 영어('Robotics · 12 yrs')로 바꾸는 표.

i18n/en/questions.json 을 만들 때 각 문항의 a 값으로 넣는다.
"""
FIELD = {
    '3D': '3D', 'AI': 'AI', 'BOM': 'BOM', 'CMMS': 'CMMS', 'CMP': 'CMP', 'CNC': 'CNC',
    'EMS': 'EMS', 'ESS': 'ESS', 'IT': 'IT', 'ML': 'ML', 'PLC': 'PLC', 'PLM': 'PLM',
    'TIG': 'TIG', 'TPM': 'TPM',
    '가공': 'Machining', '감리': 'Site supervision', '건축': 'Construction', '검사': 'Inspection',
    '계기': 'Instruments', '계전': 'Protection relays', '계측': 'Instrumentation', '계통': 'Grid',
    '계획': 'Planning', '공압': 'Pneumatics', '공정': 'Process', '공조': 'HVAC',
    '교정': 'Calibration', '그라인더': 'Grinding', '금형': 'Tool & die', '기계': 'Mechanical',
    '기구': 'Mechanical design', '냉각': 'Cooling', '냉동': 'Refrigeration', '냉장물류': 'Cold chain',
    '네트워크': 'Networks', '노광': 'Lithography', '노이즈': 'Noise', '단열': 'Insulation',
    '대응': 'Response', '데이터': 'Data', '도면': 'Drafting', '도장': 'Painting', '디젤': 'Diesel',
    '로봇': 'Robotics', '로스터': 'Roasting', '루트코즈': 'Root cause', '마감': 'Finishing',
    '모델링': 'Modelling', '물류': 'Logistics', '밀링': 'Milling', '바리스타': 'Barista',
    '반도체': 'Semiconductor', '방수': 'Waterproofing', '방재': 'Fire prevention', '배관': 'Piping',
    '배터리': 'Battery', '베어링': 'Bearings', '베이커': 'Baker', '베이커리': 'Bakery',
    '보안': 'Security', '보전': 'Maintenance', '분석': 'Analysis', '비파괴': 'NDT',
    '상식': 'Trivia', '생산': 'Production', '생산기술': 'Mfg engineering', '선반': 'Lathe',
    '설계': 'Design', '설비': 'Facilities', '세정': 'Cleaning', '셰프': 'Chef', '소방': 'Fire',
    '소방설비': 'Fire systems', '시공': 'Site work', '시설': 'Facilities', '시운전': 'Commissioning',
    '식각': 'Etching', '신뢰성': 'Reliability', '안전': 'Safety', '양식': 'Western kitchen',
    '얼라인먼트': 'Alignment', '에스프레소': 'Espresso', '엑셀': 'Excel', '외식': 'Food service',
    '용접': 'Welding', '운영': 'Operations', '운전': 'Operations', '위생': 'Hygiene', '유량': 'Flow',
    '유압': 'Hydraulics', '윤활': 'Lubrication', '인버터': 'Inverters', '인프라': 'Infrastructure',
    '입고': 'Receiving', '자동화': 'Automation', '자재': 'Materials', '장비': 'Equipment',
    '장애': 'Incidents', '재고': 'Inventory', '전기': 'Electrical', '전동기': 'Motors',
    '전력': 'Power', '전장': 'Auto electrics', '점검': 'Inspection', '정렬': 'Alignment',
    '정밀': 'Precision', '정비': 'Maintenance', '제과': 'Pastry', '제어': 'Controls',
    '제연': 'Smoke control', '제조': 'Manufacturing', '조리': 'Kitchen', '조립': 'Assembly',
    '주방': 'Kitchen', '중식': 'Chinese kitchen', '지게차': 'Forklift', '지표': 'Metrics',
    '진단': 'Diagnostics', '진동': 'Vibration', '창고': 'Warehouse', '철근': 'Rebar',
    '측정': 'Metrology', '케이블': 'Cabling', '클린룸': 'Cleanroom', '타이어': 'Tyres',
    '타일': 'Tiling', '태양광': 'Solar', '토목': 'Civil', '통계': 'Statistics', '튜닝': 'Tuning',
    '티칭': 'Teaching', '판금': 'Sheet metal', '품질': 'Quality', '피난': 'Evacuation',
    '피킹': 'Picking', '하이브리드': 'Hybrid', '한식': 'Korean kitchen', '핸드드립': 'Pour-over',
    '현장': 'Field', '현장소장': 'Site manager', '과학 상식': 'Science', '원리 노트': 'Principles', '형틀': 'Formwork', '회전기': 'Rotating equipment',
    '훈련': 'Training', '히트펌프': 'Heat pump'
}
SPECIAL = {
    '넌센스': 'Brain teaser', '넌센스 담당': 'Brain teaser host', '상식 모음': 'Trivia',
    '상식 수집가': 'Trivia collector', '상식방 운영자': 'Trivia host', '퀴즈 수집가': 'Quiz collector',
    '퀴즈방': 'Quiz room', '크로옹': 'Kroong', '원리 노트': 'Principles', '과학 상식': 'Science'
}


def author_en(name):
    name = (name or '').strip()
    if name in SPECIAL:
        return SPECIAL[name]
    parts = name.split()
    if len(parts) == 2 and parts[1].endswith('년차'):
        yrs = parts[1][:-2]
        base = FIELD.get(parts[0], parts[0])
        return '%s · %s yrs' % (base, yrs)
    return name
