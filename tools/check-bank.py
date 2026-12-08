#!/usr/bin/env python3
"""현장지식 퀴즈북 — 문항 은행 품질 검사 (node 없이 실행).

seeds/*.js 를 읽어 분야별 문항 수, 보기 4개·중복, 정답 노출, 해설 길이,
같은 방 안 85% 이상 유사 문항, 신규 문항 정답 번호 분포, 도해 연결을 검사한다.

사용: python3 tools/check-bank.py
"""
import glob
import os
import re
import sys
from collections import Counter, defaultdict
from itertools import combinations

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED_DIR = os.path.join(ROOT, "seeds")

TARGET = {
    "robot": 65, "electric": 65, "factory": 65,
}
OTHER_MIN = 42
TOTAL_MIN = 1216
DEEP_PER_ROOM = 10        # 분야별 유료 심화(deep) 문항 수 — 2026-12-08 심화 220문항 확충
NEW_FROM = 622          # 3차 확충 문항의 첫 id (seed-622)
IMG_KIND_MIN = 28       # 도해 종류 수 (3차에서 8종 추가)
NEW_ANSWER_MIN = 0.22
NEW_ANSWER_MAX = 0.28

# 보기 길이 편향 가드 (2026-12 보기 길이 균형 작업):
# 정답만 길게 쓰면 "긴 문장이 답" 공략이 가능해지므로 전수 비율로 막는다.
LEN_UNIQUE_MAX = 0.32      # 정답이 단독 최장인 문항 비율 상한
LEN_TIE_MAX = 0.50         # 동률 포함 최장 비율 상한
LEN_SHORTEST_MAX = 0.15    # 반대 편향(정답이 단독 최단) 비율 상한
LEN_GAP_MAX = 2.0          # 정답 평균 길이 - 오답 평균 길이 상한

OBJ_RE = re.compile(r"\n    \{")


def unescape(s):
    return s.replace("\\'", "'").replace("\\\\", "\\")


def field(block, key, default=""):
    m = re.search(r"(?:^|\n)\s*" + key + r":\s*'((?:\\.|[^'])*)'", block, re.S)
    return unescape(m.group(1)) if m else default


def seed_order():
    """index.html이 불러오는 순서 = 문제 id(seed-N) 순서"""
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    return [os.path.join(ROOT, m) for m in re.findall(r'<script src="(seeds/[^"]+\.js)"', html)
            if not m.endswith("rooms.js")]


def parse():
    problems = []
    for path in seed_order():
        text = open(path, encoding="utf-8").read()
        # 배열 안의 객체만: 줄 시작 4칸 + {
        for block in OBJ_RE.split(text)[1:]:
            room = field(block, "room")
            if not room:
                continue
            q = field(block, "q")
            ex = field(block, "ex")
            ans_m = re.search(r"\bans:\s*([0-3])", block)
            ans = int(ans_m.group(1)) if ans_m else -1
            opts_m = re.search(r"\bopts:\s*\[(.*?)\]\s*,\s*ans:", block, re.S)
            opts = []
            if opts_m:
                opts = [unescape(x) for x in re.findall(r"'((?:\\.|[^'])*)'", opts_m.group(1), re.S)]
            img = field(block, "img")
            deep = bool(re.search(r"\bdeep:\s*true", block))
            problems.append(dict(room=room, q=q, ex=ex, ans=ans, opts=opts, img=img,
                                 deep=deep, file=os.path.basename(path)))
    return problems


def norm_key(s):
    return re.sub(r"[\s.,·、。!?~'\"()\[\]{}<>/\\:;\-_+*=]", "", (s or "").lower())


def shingles(s):
    s = norm_key(s)
    return {s[i:i + 2] for i in range(len(s) - 1)}


def similarity(a, b):
    A, B = shingles(a), shingles(b)
    if not A or not B:
        return 0.0
    hit = len(A & B)
    return 2 * hit / (len(A) + len(B))


def main():
    problems = parse()
    bad = []

    def fail(msg):
        bad.append(msg)

    if len(problems) < TOTAL_MIN:
        fail("총 문항 %d < %d" % (len(problems), TOTAL_MIN))

    by_room = Counter(p["room"] for p in problems)
    for room, cnt in sorted(by_room.items()):
        need = TARGET.get(room, OTHER_MIN)
        if cnt < need:
            fail("분야 %s 문항 %d < 기준 %d" % (room, cnt, need))

    for i, p in enumerate(problems):
        tag = "%s/%s" % (p["room"], (p["q"] or "")[:18])
        if len(p["q"].strip()) < 10:
            fail("[%s] 질문 10자 미만" % tag)
        if len(p["opts"]) != 4:
            fail("[%s] 보기 4개 아님 (%d)" % (tag, len(p["opts"])))
            continue
        keys = [norm_key(o) for o in p["opts"]]
        if len(set(keys)) != 4 or any(not k for k in keys):
            fail("[%s] 보기 중복 또는 빈 보기" % tag)
        if not (0 <= p["ans"] < 4):
            fail("[%s] 정답 인덱스 오류" % tag)
            continue
        ans_key = norm_key(p["opts"][p["ans"]])
        if len(ans_key) >= 4 and ans_key in norm_key(p["q"]):
            fail("[%s] 정답이 질문에 노출" % tag)
        if len(p["ex"].strip()) < 30:
            fail("[%s] 해설 30자 미만" % tag)
        if any(len(o) > 118 for o in p["opts"]):
            fail("[%s] 보기 118자 초과" % tag)
        if p["img"] and not os.path.exists(os.path.join(ROOT, p["img"])):
            fail("[%s] 도해 파일 없음 %s" % (tag, p["img"]))

    # 분야별 유료 심화(deep) 문항 수
    deep_by_room = Counter(p["room"] for p in problems if p["deep"])
    for room in sorted(by_room):
        if deep_by_room.get(room, 0) != DEEP_PER_ROOM:
            fail("분야 %s 심화 문항 %d (기준 %d)" % (room, deep_by_room.get(room, 0), DEEP_PER_ROOM))
    deep_total = sum(deep_by_room.values())

    # 같은 방 안 유사도 85% 이상
    per_room = defaultdict(list)
    for p in problems:
        per_room[p["room"]].append(p)
    dup = 0
    for room, items in per_room.items():
        for a, b in combinations(items, 2):
            sim = similarity(a["q"], b["q"])
            if sim >= 0.85:
                dup += 1
                fail("유사 %.2f [%s] %s / %s" % (sim, room, a["q"][:22], b["q"][:22]))

    # 신규 문항 정답 번호 분포
    new = problems[NEW_FROM:]
    new_dist = Counter(p["ans"] for p in new)
    total_new = len(new)
    shares = {k: new_dist.get(k, 0) / max(1, total_new) for k in range(4)}
    for k, share in shares.items():
        if not (NEW_ANSWER_MIN <= share <= NEW_ANSWER_MAX):
            fail("신규 정답 %d번 비율 %.1f%% (22~28%% 벗어남)" % (k, share * 100))

    print("총 문항 %d / 22개 분야" % len(problems))
    print("분야 분포: " + ", ".join("%s %d" % (r, by_room[r]) for r in sorted(by_room)))
    print("심화(유료) 문항 %d · 분야별 %s" % (deep_total, " ".join(
        "%s %d" % (r, deep_by_room.get(r, 0)) for r in sorted(by_room))))
    print("신규 문항 %d · 정답 분포 %s (%.1f%% / %.1f%% / %.1f%% / %.1f%%)" % (
        total_new, [new_dist.get(i, 0) for i in range(4)],
        shares[0] * 100, shares[1] * 100, shares[2] * 100, shares[3] * 100))
    img_kinds = len({p["img"] for p in problems if p["img"]})
    print("도해 연결 문항 %d종/문항 %d개" % (img_kinds, sum(1 for p in problems if p["img"])))
    if img_kinds < IMG_KIND_MIN:
        fail("도해 종류 %d < %d" % (img_kinds, IMG_KIND_MIN))
    print("유사 85%% 이상 %d건" % dup)

    # 보기 길이 편향 검사
    longest = tie = shortest = 0
    ans_len = wrong_len = 0
    for p in problems:
        if len(p["opts"]) != 4:
            continue
        L = [len(o) for o in p["opts"]]
        a = L[p["ans"]]
        w = [L[k] for k in range(4) if k != p["ans"]]
        ans_len += a
        wrong_len += sum(w)
        if a > max(w):
            longest += 1
        if a >= max(w):
            tie += 1
        if a < min(w):
            shortest += 1
    n = max(1, len(problems))
    ans_avg = ans_len / n
    wrong_avg = wrong_len / (3 * n)
    gap = ans_avg - wrong_avg
    print("보기 길이: 정답 단독 최장 %d(%.1f%%) · 동률 포함 %d(%.1f%%) · 단독 최단 %d(%.1f%%) · 정답 %.2f자/오답 %.2f자 (차 %+.2f)" % (
        longest, 100 * longest / n, tie, 100 * tie / n, shortest, 100 * shortest / n,
        ans_avg, wrong_avg, gap))
    if longest / n > LEN_UNIQUE_MAX:
        fail("보기 길이 편향: 정답 단독 최장 %.1f%% > %.0f%%" % (100 * longest / n, 100 * LEN_UNIQUE_MAX))
    if tie / n > LEN_TIE_MAX:
        fail("보기 길이 편향: 동률 포함 최장 %.1f%% > %.0f%%" % (100 * tie / n, 100 * LEN_TIE_MAX))
    if shortest / n > LEN_SHORTEST_MAX:
        fail("보기 길이 편향: 정답 단독 최단 %.1f%% > %.0f%%" % (100 * shortest / n, 100 * LEN_SHORTEST_MAX))
    if abs(gap) > LEN_GAP_MAX:
        fail("보기 길이 편향: 정답-오답 평균 차 %+.2f자 (|%.1f| 초과)" % (gap, LEN_GAP_MAX))

    if bad:
        print("\n=== 문제 %d건 ===" % len(bad))
        for msg in bad[:60]:
            print("FAIL", msg)
        return 1
    print("\n모든 규칙 통과")
    return 0


if __name__ == "__main__":
    sys.exit(main())
