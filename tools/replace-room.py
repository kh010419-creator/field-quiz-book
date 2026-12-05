#!/usr/bin/env python3
"""기존 분야 문항 블록을 새 문항(JSON)으로 갈아 끼운다.

문항 id는 index.html 로드 순서로 매겨지므로, 블록 수와 자리를 유지하면
기존 seed-N id가 그대로 보존된다(저장값·번역 키가 깨지지 않게).

사용: python3 tools/replace-room.py work/new-energy.json ...
  - 항목에 "replace": "tax"  → 그 방 블록을 파일 순서대로 차례로 대체한다.
  - 항목에 "target": "seed-215" → 그 id의 블록 하나만 대체한다(부분 교체용).
  나머지 필드: room, q, opts[4], ans, ex, author, useful, solves, defenses, ago, deep?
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


def room_of(body):
    m = re.search(r"(?:^|\n)\s*room:\s*'([^']+)'", body)
    return m.group(1) if m else ""


def render(it):
    head = ("      room: '%s', author: '%s', useful: %d, solves: %d, defenses: %d, ago: %d%s,"
            % (it["room"], esc(it["author"]), it["useful"], it["solves"],
               it["defenses"], it["ago"], ", deep: true" if it.get("deep") else ""))
    opts = ", ".join("'%s'" % esc(o) for o in it["opts"])
    return ("%s\n      q: '%s',\n      opts: [%s], ans: %d,\n      ex: '%s'"
            % (head, esc(it["q"]), opts, it["ans"], esc(it["ex"])))


def main():
    by_room, by_id = {}, {}
    for path in sys.argv[1:]:
        for it in json.load(open(os.path.join(ROOT, path), encoding="utf-8")):
            if it.get("target"):
                by_id[it["target"]] = it
            else:
                by_room.setdefault(it.get("replace", it["room"]), []).append(it)

    idx = -1
    total = 0
    for rel in seed_order():
        path = os.path.join(ROOT, rel)
        text = open(path, encoding="utf-8").read()
        out, pos, changed = [], 0, 0
        for m in BLOCK_RE.finditer(text):
            idx += 1
            body = m.group(1)
            item = None
            if "seed-%d" % idx in by_id:
                item = by_id.pop("seed-%d" % idx)
            else:
                room = room_of(body)
                if by_room.get(room):
                    item = by_room[room].pop(0)
            if item is None:
                continue
            out.append(text[pos:m.start(1)])
            out.append(render(item))
            pos = m.end(1)
            changed += 1
        if not changed:
            continue
        out.append(text[pos:])
        open(path, "w", encoding="utf-8").write("".join(out))
        print("%-24s %d blocks replaced" % (rel, changed))
        total += changed

    left = {k: len(v) for k, v in by_room.items() if v}
    print("replaced", total, "blocks")
    if left or by_id:
        print("!! 남은 문항", left, list(by_id))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
