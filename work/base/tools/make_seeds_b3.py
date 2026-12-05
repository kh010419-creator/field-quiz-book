#!/usr/bin/env python3
"""현장지식 퀴즈북 — 3차 대량 확충 시드 생성기.

tools/b3_data_*.py 의 (방, 질문, 정답, 오답3, 해설, 도해) 표를 받아
seeds/b3-mfg.js · b3-tech.js · b3-life.js 를 만든다.

정답 번호(0~3)는 파일마다 같은 비율이 되도록 고정 시드로 섞어 배치한다.
사용: python3 tools/make_seeds_b3.py

주의: 2026-12-04 보기 길이 균형 작업으로 seeds/b3-*.js 의 보기 문장을 직접 손봤기 때문에
지금 이 스크립트를 다시 돌리면 그 수정이 b3_data_*.py 의 옛 문장으로 되돌아간다.
재생성이 필요하면 b3_data_*.py 의 보기 문장을 먼저 현재 seeds/ 내용에 맞춰 고친 뒤 실행한다.
(검증: 이 작업 전에는 재생성 결과가 seeds/ 와 완전히 일치했다)
"""
import importlib.util
import os
import random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")

FILES = [
    ("b3-mfg.js", "3차 대량 확충 — 제조·설비 9개 분야 184문항",
     ["robot", "electric", "factory", "cnc", "pneumatic", "welding", "hvac", "quality", "logistics"]),
    ("b3-tech.js", "3차 대량 확충 — IT·기술 4개 분야 72문항",
     ["semiconductor", "sensor", "it", "data"]),
    ("b3-life.js", "3차 대량 확충 — 생활·전문 9개 분야 162문항",
     ["kitchen", "coffee", "auto", "fire", "construction", "tax", "labor", "realestate", "fun"]),
]
MODULES = ["b3_data_mfg1", "b3_data_mfg2", "b3_data_tech", "b3_data_life1", "b3_data_life2"]

AUTHORS = {
    "robot": ["로봇 11년차", "시운전 9년차", "안전 12년차", "로봇 15년차", "PLC 8년차", "티칭 7년차", "로봇 18년차", "설비 10년차"],
    "electric": ["전기 12년차", "설비 9년차", "전기 17년차", "계전 11년차", "전기 8년차", "안전 14년차"],
    "factory": ["안전 12년차", "생산 10년차", "품질 9년차", "현장 15년차", "공정 8년차", "안전 18년차"],
    "cnc": ["가공 12년차", "CNC 9년차", "선반 15년차", "밀링 10년차", "가공 7년차"],
    "pneumatic": ["공압 10년차", "유압 12년차", "설비 8년차", "정비 14년차"],
    "welding": ["용접 13년차", "배관 11년차", "용접 18년차", "비파괴 9년차"],
    "hvac": ["공조 12년차", "냉동 15년차", "설비 9년차", "공조 8년차"],
    "quality": ["품질 12년차", "측정 9년차", "품질 16년차", "검사 8년차"],
    "logistics": ["물류 11년차", "창고 9년차", "지게차 14년차", "물류 7년차"],
    "semiconductor": ["공정 9년차", "장비 12년차", "클린룸 8년차", "공정 14년차"],
    "sensor": ["계측 11년차", "계기 9년차", "자동화 13년차", "계측 7년차"],
    "it": ["네트워크 10년차", "제어 8년차", "IT 12년차", "설비 9년차"],
    "data": ["데이터 8년차", "분석 10년차", "AI 6년차", "품질 9년차"],
    "kitchen": ["주방 12년차", "조리 9년차", "셰프 16년차", "외식 10년차"],
    "coffee": ["바리스타 9년차", "로스터 11년차", "제과 8년차", "바리스타 6년차"],
    "auto": ["정비 15년차", "정비 9년차", "전장 12년차", "튜닝 8년차"],
    "fire": ["소방 18년차", "소방설비 12년차", "방재 9년차", "안전 14년차"],
    "construction": ["현장소장 20년차", "시공 12년차", "설비 9년차", "마감 11년차"],
    "tax": ["세무사 11년차", "경리 9년차", "회계 14년차", "세무 7년차"],
    "labor": ["노무사 9년차", "인사 12년차", "노무 14년차", "총무 8년차"],
    "realestate": ["중개사 14년차", "경매 11년차", "중개 8년차", "권리분석 16년차"],
    "fun": ["상식 모음", "넌센스", "퀴즈방", "상식 모음"],
}

IMG_CAPTIONS = {
    "assets/robot-safety-zone.png": "경고구역은 감속·경보, 보호구역은 정지. 구역은 로봇 정지거리와 응답시간을 더해 잡는다.",
    "assets/electric-star-delta.png": "Y로 기동해 전류를 줄이고, 회전이 오른 뒤 Δ로 넘긴다.",
    "assets/factory-oee-tree.png": "OEE = 가동률 × 성능 × 품질. 어느 요소가 손실인지 나눠 본다.",
    "assets/quality-spc-rules.png": "관리한계 안의 점도 연속 상승·한쪽 치우침이면 이상 신호로 본다.",
    "assets/pneumatic-cylinder-force.png": "추력 = 압력 × 면적. 후진은 로드 단면적만큼 면적이 작다.",
    "assets/sensor-rtd-wiring.png": "3선식은 리드선 저항을 상쇄하고, 4선식은 전류·전압 선을 나눈다.",
    "assets/it-vlan-trunk.png": "VLAN은 스위치를 나누고, 트렁크는 태그를 붙여 여러 VLAN을 한 선으로 보낸다.",
    "assets/hvac-psychrometric.png": "건구·습구·노점을 함께 봐야 냉방 부하와 결로를 판단할 수 있다.",
}


def load(mod):
    path = os.path.join(TOOLS, mod + ".py")
    spec = importlib.util.spec_from_file_location(mod, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.GROUP


def js(s):
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


def build():
    items = []
    for mod in MODULES:
        items.extend(load(mod))

    by_room = {}
    for it in items:
        by_room.setdefault(it[0], []).append(it)

    for fname, title, rooms in FILES:
        rows = []
        for room in rooms:
            rows.extend(by_room[room])
        n = len(rows)
        # 정답 번호를 파일 단위로 고르게 배치 (0/1/2/3 각 25%)
        slots = [i % 4 for i in range(n)]
        random.Random(20261202 + n).shuffle(slots)
        out = []
        for i, row in enumerate(rows):
            room, q, correct, wrongs, ex, img = (row[0], row[1], row[2], row[3], row[-2], row[-1])
            ai = slots[i]
            opts = list(wrongs)
            opts.insert(ai, correct)
            assert len(opts) == 4, (room, q)
            assert len({o.strip() for o in opts}) == 4, (room, q)
            author = AUTHORS[room][i % len(AUTHORS[room])]
            line = "    {\n"
            line += "      room: %s, author: %s, useful: %d, solves: %d, defenses: %d, ago: %d,\n" % (
                js(room), js(author), 5 + (i * 3) % 5, 12 + (i * 7) % 37, 2 + (i * 5) % 5, 15 + (i * 13) % 180)
            line += "      q: %s,\n" % js(q)
            line += "      opts: [%s], ans: %d,\n" % (", ".join(js(o) for o in opts), ai)
            line += "      ex: %s" % js(ex)
            if img:
                line += ",\n      img: %s, imgCaption: %s" % (js(img), js(IMG_CAPTIONS[img]))
            line += "\n    },\n"
            out.append(line)
        body = "".join(out)
        head = ("/* 현장지식 퀴즈북 — %s\n"
                " * 기존 문항 뒤에 붙는다. 문제 id는 로드 순서(seed-N)라 이 파일 안의 순서를 바꾸지 않는다. */\n"
                "(function (global) {\n  'use strict';\n  (global.FQB_SEEDS = (global.FQB_SEEDS || []).concat([\n" % title)
        tail = ("  ]));\n})(window);\n")
        path = os.path.join(ROOT, "seeds", fname)
        with open(path, "w", encoding="utf-8") as fp:
            fp.write(head + body + tail)
        print("%s: %d문항 · 정답 분포 %s" % (fname, n, [slots.count(k) for k in range(4)]))

    total = 0
    for room in sorted(by_room):
        print("  %-14s %3d" % (room, len(by_room[room])))
        total += len(by_room[room])
    print("합계 %d문항" % total)


if __name__ == "__main__":
    build()
