#!/usr/bin/env python3
"""심화 220문항 — 새 176문항(seed-1040~1215)의 영어 원본을 만든다.

- 한국어 원문(tools/d10_data_*.py + 보기 길이 보정표)을 구글 번역(ko→en)으로 옮긴다.
- 결과를 i18n/en/q-<room>.json 에 덧붙이고, work/authors.json 에 출제자 표기를 추가한다.
- 캐시: work/i18n-cache/en-from-ko.json (재실행 시 이어서)
사용: python3 tools/d10-translate-en.py [--dry]
      (이어서 python3 tools/build-en-questions.py --strict)
"""

import concurrent.futures
import importlib.util
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")
sys.path.insert(0, TOOLS)
from importlib import import_module  # noqa: E402

TR = import_module("i18n-translate")
AUTHOR = import_module("author-en").author_en
CACHE = os.path.join(ROOT, "work/i18n-cache/en-from-ko.json")
START = 1040
HANGUL = re.compile(r"[가-힣]")


def load(mod):
    path = os.path.join(TOOLS, mod + ".py")
    spec = importlib.util.spec_from_file_location(mod, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def items():
    ms = load("make_seeds_deep10")
    data = []
    for mod in ms.MODULES:
        data.extend(load(mod).GROUP)
    return ms.apply_balance(data)


def translate(strings):
    cache = json.load(open(CACHE, encoding="utf-8")) if os.path.exists(CACHE) else {}
    todo = [s for s in dict.fromkeys(strings)
            if s.strip() and HANGUL.search(s) and (s not in cache or HANGUL.search(cache[s]))]
    print("번역할 문장 %d (캐시 %d)" % (len(todo), len(cache)))
    batches = TR.chunks(todo, "en")
    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(TR.request_batch, b, "en", "ko"): b for b in batches}
        for fut in concurrent.futures.as_completed(futs):
            b = futs[fut]
            for src, dst in zip(b, fut.result()):
                cache[src] = dst
            done += len(b)
            if done % 200 < len(b):
                print("  %d / %d" % (done, len(todo)))
                json.dump(cache, open(CACHE, "w", encoding="utf-8"), ensure_ascii=False)
    json.dump(cache, open(CACHE, "w", encoding="utf-8"), ensure_ascii=False)
    return cache


def main():
    dry = "--dry" in sys.argv
    rows = items()
    qs = [r[1] for r in rows]
    opts = [r[2] for r in rows] + [o for r in rows for o in r[3]]
    exs = [r[4] for r in rows]
    if dry:
        print("문항 %d · 보기 %d · 해설 %d" % (len(qs), len(opts), len(exs)))
        return 0
    cache = translate(qs + opts + exs)

    authors = json.load(open(os.path.join(ROOT, "work/authors.json"), encoding="utf-8"))
    known = {a["id"] for a in authors}
    per_room = {}
    bad = []
    for n, (room, q, cor, wrongs, ex) in enumerate(rows):
        key = "seed-%d" % (START + n)
        entry = {"q": cache.get(q, q),
                 "o": [cache.get(cor, cor)] + [cache.get(w, w) for w in wrongs],
                 "e": cache.get(ex, ex)}
        if any(HANGUL.search(x) for x in [entry["q"], entry["e"]] + entry["o"]):
            bad.append(key)
        per_room.setdefault(room, {})[key] = entry
        if key not in known:
            # 출제자 표기는 빌더가 붙인 순서와 같게 맞춘다(문항 순서 기준)
            authors.append({"id": key, "room": room, "author": "", "a": ""})
            known.add(key)

    if bad:
        print("한국어가 남은 문항 %d: %s" % (len(bad), bad[:10]))
        return 1

    for room, data in per_room.items():
        path = os.path.join(ROOT, "i18n/en/q-%s.json" % room)
        cur = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
        cur.update(data)
        json.dump(cur, open(path, "w", encoding="utf-8"), ensure_ascii=False)
        print("  i18n/en/q-%s.json +%d" % (room, len(data)))

    # 출제자: 시드 파일에 실제로 들어간 값과 맞춘다
    seed_authors = seed_author_map()
    for a in authors:
        if a["id"] in seed_authors:
            a["author"] = seed_authors[a["id"]][1]
            a["a"] = AUTHOR(a["author"])
    json.dump(authors, open(os.path.join(ROOT, "work/authors.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print("authors.json %d명" % len(authors))
    return 0


def seed_author_map():
    """seeds/d10-*.js 에서 id 순서대로 (room, author) 를 읽는다."""
    out = {}
    n = START
    for name in ("d10-mfg.js", "d10-tech.js", "d10-life.js"):
        text = open(os.path.join(ROOT, "seeds", name), encoding="utf-8").read()
        for block in re.split(r"\n    \{", text)[1:]:
            m = re.search(r"room: '([a-z]+)', author: '([^']*)'", block)
            if not m:
                continue
            out["seed-%d" % n] = (m.group(1), m.group(2))
            n += 1
    return out


if __name__ == "__main__":
    sys.exit(main())
