#!/usr/bin/env python3
"""보기(opts) 배열만 id 단위로 갈아 끼운다 — 보기 길이 균형·표현 다듬기용.

사용: python3 tools/apply-options.py work/rebalance-energy.json ...
  JSON: {"seed-230": ["보기0","보기1","보기2","보기3"], ...}
  정답 번호(ans)는 건드리지 않는다. 보기 개수는 반드시 4개.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLOCK_RE = re.compile(r"\n    \{\n(.*?)\n    \}", re.S)


def esc(s):
    return s.replace('\\', '\\\\').replace("'", "\\'")


def seed_order():
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    return [m for m in re.findall(r'<script src="(seeds/[^"]+\.js)"', html)
            if not m.endswith("rooms.js")]


def main():
    fixes = {}
    for path in sys.argv[1:]:
        fixes.update(json.load(open(os.path.join(ROOT, path), encoding="utf-8")))

    idx = -1
    done = 0
    for rel in seed_order():
        path = os.path.join(ROOT, rel)
        text = open(path, encoding="utf-8").read()
        out, pos, changed = [], 0, 0
        for m in BLOCK_RE.finditer(text):
            idx += 1
            key = "seed-%d" % idx
            if key not in fixes:
                continue
            opts = fixes[key]
            if len(opts) != 4:
                print("!! %s 보기 개수 %d" % (key, len(opts)))
                continue
            body = m.group(1)
            new_line = "\n      opts: [%s], ans: " % ", ".join("'%s'" % esc(o) for o in opts)
            body2 = re.sub(r"\n      opts: \[.*?\], ans: ", lambda _m: new_line, body, flags=re.S, count=1)
            if body2 == body:
                # 이미 같은 보기 — 바꿀 것이 없다
                done += 1
                continue
            out.append(text[pos:m.start(1)])
            out.append(body2)
            pos = m.end(1)
            changed += 1
        if not changed:
            continue
        out.append(text[pos:])
        open(path, "w", encoding="utf-8").write("".join(out))
        done += changed
    print("options replaced:", done, "/", len(fixes))
    return 0 if done == len(fixes) else 1


if __name__ == "__main__":
    sys.exit(main())
