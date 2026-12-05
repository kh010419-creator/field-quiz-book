#!/usr/bin/env python3
"""seeds/*.js 를 index.html 순서대로 덤프한다(작업 보조용).

사용: python3 tools/dump-seeds.py [room|--all] [--json out.json]
  - room 을 주면 그 방 문항만 id·파일과 함께 사람이 읽기 쉬운 형태로 출력
  - --json 이면 앱과 같은 순서의 {id, room, q, opts, ans, ex, file} 목록을 저장
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def unescape(s):
    return s.replace("\\'", "'").replace('\\\\', '\\')


def field(block, key, default=""):
    m = re.search(r"(?:^|\n)\s*" + key + r":\s*'((?:\\.|[^'])*)'", block, re.S)
    return unescape(m.group(1)) if m else default


def seed_order():
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    return [os.path.join(ROOT, m) for m in re.findall(r'<script src="(seeds/[^"]+\.js)"', html)
            if not m.endswith("rooms.js")]


def parse():
    problems = []
    for path in seed_order():
        text = open(path, encoding="utf-8").read()
        for block in re.split(r"\n    \{", text)[1:]:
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
            problems.append(dict(id="seed-%d" % len(problems), room=room, q=q, opts=opts,
                                 ans=ans, ex=ex, author=field(block, "author"),
                                 file=os.path.basename(path)))
    return problems


def main():
    args = sys.argv[1:]
    room = None
    out = None
    if "--json" in args:
        out = args[args.index("--json") + 1]
    for a in args:
        if not a.startswith("--"):
            room = a
    problems = parse()
    if out:
        json.dump(problems, open(os.path.join(ROOT, out), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
        print("saved", out, len(problems), "problems")
        return 0
    show = [p for p in problems if room is None or p["room"] == room]
    for p in show:
        print("%s [%s] ans=%d" % (p["id"], p["room"], p["ans"]))
        print("  Q:", p["q"])
        for i, o in enumerate(p["opts"]):
            print("   %d)%s %s" % (i, "*" if i == p["ans"] else " ", o))
        print("  E:", p["ex"])
    print("total", len(problems), "shown", len(show))
    return 0


if __name__ == "__main__":
    sys.exit(main())
