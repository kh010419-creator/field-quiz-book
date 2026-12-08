#!/usr/bin/env python3
"""현장지식 퀴즈북 — 심화(유료) 220문항 확충 시드 생성기.

tools/d10_data_*.py 의 (방, 질문, 정답, 오답3, 해설) 표를 받아
seeds/d10-mfg.js · d10-tech.js · d10-life.js 를 만든다. 전부 deep: true(유료 심화).

- 기존 seeds 파일 뒤에 붙으므로 문제 id는 seed-1040부터 이어진다.
- 정답 번호는 파일마다 0~3이 고르게 나오도록 고정 시드로 섞는다.
사용: python3 tools/make_seeds_deep10.py
"""

import importlib.util
import os
import random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")

FILES = [
    ("d10-mfg.js", "심화 220문항 확충 — 제조·설비 11개 분야 81문항",
     ["robot", "electric", "factory", "cnc", "pneumatic", "welding", "hvac", "quality",
      "logistics", "maintenance", "cad"]),
    ("d10-tech.js", "심화 220문항 확충 — IT·기술 5개 분야 43문항",
     ["semiconductor", "sensor", "it", "data", "energy"]),
    ("d10-life.js", "심화 220문항 확충 — 생활·전문 6개 분야 52문항",
     ["kitchen", "coffee", "auto", "fire", "construction", "fun"]),
]
MODULES = ["d10_data_mfg", "d10_data_tech", "d10_data_life"]

AUTHORS = {
    "robot": ["로봇 12년차", "시운전 8년차", "PLC 11년차"],
    "electric": ["전기 14년차", "계전 9년차"],
    "factory": ["생산 11년차", "안전 13년차", "공정 8년차"],
    "cnc": ["가공 13년차", "CNC 10년차", "선반 9년차"],
    "pneumatic": ["공압 12년차", "유압 10년차"],
    "welding": ["용접 14년차", "비파괴 10년차"],
    "hvac": ["냉동 13년차", "공조 9년차"],
    "quality": ["품질 13년차", "측정 8년차"],
    "logistics": ["물류 12년차", "창고 8년차"],
    "maintenance": ["보전 12년차", "신뢰성 9년차"],
    "cad": ["설계 11년차", "금형 9년차"],
    "semiconductor": ["장비 10년차", "공정 12년차"],
    "sensor": ["계측 10년차", "계기 9년차"],
    "it": ["네트워크 11년차", "제어 9년차"],
    "data": ["데이터 7년차", "분석 9년차"],
    "energy": ["ESS 8년차", "태양광 10년차"],
    "kitchen": ["주방 11년차", "조리 8년차"],
    "coffee": ["바리스타 8년차", "로스터 10년차"],
    "auto": ["정비 13년차", "전장 9년차"],
    "fire": ["소방 12년차", "방재 8년차"],
    "construction": ["시공 11년차", "현장 14년차"],
    "fun": ["과학 상식", "원리 노트"],
}


def load(mod):
    path = os.path.join(TOOLS, mod + ".py")
    spec = importlib.util.spec_from_file_location(mod, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.GROUP


def js(s):
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


def balance_table():
    path = os.path.join(TOOLS, "d10_balance.py")
    spec = importlib.util.spec_from_file_location("d10_balance", path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.BALANCE, m.NUDGE, m.NUDGE2, m.NUDGE3


def apply_balance(items):
    """정답이 단독 최장이 되지 않게 오답 보기 길이를 보정한다(보기 길이 균형)."""
    table, nudge, nudge2, nudge3 = balance_table()
    out, bad = [], []
    for i, (room, q, correct, wrongs, ex) in enumerate(items):
        w = list(wrongs)
        for slot, text in table.get(i, {}).items():
            w[slot] = text
        for slot, text in nudge.get(i, {}).items():
            w[slot] = text
        for slot, text in nudge2.get(i, {}).items():
            w[slot] = text
        for slot, text in nudge3.get(i, {}).items():
            w[slot] = text
        if len(correct) >= max(len(x) for x in w):
            bad.append((i, room, len(correct), [len(x) for x in w]))
        out.append((room, q, correct, w, ex))
    if bad:
        print("보기 길이 균형 미달 %d건" % len(bad))
        for row in bad:
            print("  #%d %s A%d w%s" % row)
    return out


def build():
    items = []
    for mod in MODULES:
        items.extend(load(mod))
    items = apply_balance(items)

    by_room = {}
    for it in items:
        by_room.setdefault(it[0], []).append(it)

    total = 0
    for fname, title, rooms in FILES:
        rows = []
        for room in rooms:
            rows.extend(by_room[room])
        n = len(rows)
        slots = [i % 4 for i in range(n)]
        random.Random(20261208 + n).shuffle(slots)
        out = []
        for i, row in enumerate(rows):
            room, q, correct, wrongs, ex = row
            ai = slots[i]
            opts = list(wrongs)
            opts.insert(ai, correct)
            assert len(opts) == 4, (room, q)
            assert len({o.strip() for o in opts}) == 4, (room, q)
            author = AUTHORS[room][i % len(AUTHORS[room])]
            line = "    {\n"
            line += "      room: %s, author: %s, useful: %d, solves: %d, defenses: %d, ago: %d, deep: true,\n" % (
                js(room), js(author), 6 + (i * 3) % 4, 9 + (i * 5) % 27, 2 + (i * 3) % 4, 12 + (i * 11) % 150)
            line += "      q: %s,\n" % js(q)
            line += "      opts: [%s], ans: %d,\n" % (", ".join(js(o) for o in opts), ai)
            line += "      ex: %s\n" % js(ex)
            line += "    },\n"
            out.append(line)
        body = "".join(out)
        head = ("/* 현장지식 퀴즈북 — %s\n"
                " * 기존 문항 뒤에 붙는다. 문제 id는 로드 순서(seed-N)라 이 파일 안의 순서를 바꾸지 않는다.\n"
                " * 전부 유료 심화(deep: true) 문항이다. */\n"
                "(function (global) {\n  'use strict';\n  (global.FQB_SEEDS = (global.FQB_SEEDS || []).concat([\n" % title)
        tail = "  ]));\n})(window);\n"
        path = os.path.join(ROOT, "seeds", fname)
        with open(path, "w", encoding="utf-8") as fp:
            fp.write(head + body + tail)
        print("%s: %d문항 · 정답 분포 %s" % (fname, n, [slots.count(k) for k in range(4)]))

    for room in sorted(by_room):
        print("  %-14s %3d" % (room, len(by_room[room])))
        total += len(by_room[room])
    print("합계 %d문항 (seed-1040 ~ seed-%d)" % (total, 1039 + total))


if __name__ == "__main__":
    build()
