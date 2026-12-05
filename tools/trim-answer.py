#!/usr/bin/env python3
"""정답 보기 문장만 짧게 다듬는다 — 보기 길이 편향(정답이 길다) 완화용.

사용: python3 tools/trim-answer.py work/trim.json
  JSON: {"seed-232": "짧게 다듬은 정답 문장", ...}  (정답 위치의 보기만 교체)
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
    fixes = json.load(open(os.path.join(ROOT, sys.argv[1]), encoding="utf-8"))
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
            body = m.group(1)
            ans_m = re.search(r"\bans:\s*([0-3])", body)
            if not ans_m:
                continue
            ans = int(ans_m.group(1))
            om = re.search(r"\n      opts: \[(.*?)\], ans:", body, re.S)
            if not om:
                continue
            opts = [x for x in re.findall(r"'((?:\\.|[^'])*)'", om.group(1), re.S)]
            if len(opts) != 4:
                continue
            opts[ans] = esc(fixes[key])
            new_line = "\n      opts: [%s], ans: " % ", ".join("'%s'" % o for o in opts)
            body2 = body[:om.start()] + new_line + body[om.end():]
            out.append(text[pos:m.start(1)])
            out.append(body2)
            pos = m.end(1)
            changed += 1
        if not changed:
            continue
        out.append(text[pos:])
        open(path, "w", encoding="utf-8").write("".join(out))
        done += changed
    print("answers trimmed:", done, "/", len(fixes))
    return 0


if __name__ == "__main__":
    sys.exit(main())
