#!/usr/bin/env python3
"""보기 길이 균형 작업용 — 오버라이드(JSONL)를 seeds/*.js 에 적용한다.

오버라이드 한 줄: {"file":"b3-mfg.js","i":12,"a":"정답 문장","w":["오답1","오답2","오답3"]}
  * i 는 seeds/<file> 안의 문항 순번(0부터).
  * a/w 는 그대로 화면에 나갈 문장. 정답 위치(ans)는 그대로 두고,
    오답은 기존 순서를 유지한 채 끼워 넣는다.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SEED = os.path.join(ROOT, "seeds")

OBJ_RE = re.compile(r"\n    \{")


def js(s):
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


def render_opts(opts, indent=6):
    one = "opts: [" + ", ".join(js(o) for o in opts) + "]"
    if len(one) + indent <= 165:
        return one
    pad = " " * (indent + 2)
    return "opts: [\n" + ",\n".join(pad + js(o) for o in opts) + "\n" + " " * indent + "]"


def apply_file(fname, edits):
    path = os.path.join(SEED, fname)
    text = open(path, encoding="utf-8").read()
    parts = OBJ_RE.split(text)
    head = parts[0]
    blocks = parts[1:]
    if not edits:
        return 0
    done = set()
    for i, ed in edits:
        if i in done:
            raise SystemExit("중복 인덱스 %s#%d" % (fname, i))
        done.add(i)
        block = blocks[i]
        m = re.search(r"opts:\s*\[(.*?)\]\s*,\s*ans:\s*([0-3])", block, re.S)
        if not m:
            raise SystemExit("opts 못 찾음 %s#%d" % (fname, i))
        ai = int(m.group(2))
        cur = [x for x in re.findall(r"'((?:\\.|[^'])*)'", m.group(1), re.S)]
        if len(cur) != 4:
            raise SystemExit("기존 보기 해석 실패 %s#%d" % (fname, i))
        cur = [c.replace("\\'", "'").replace("\\\\", "\\") for c in cur]
        if "a" in ed and "w" not in ed and "wr" in ed:
            opts = list(cur)
            opts[ai] = ed["a"]
            for k, v in ed["wr"].items():
                opts[int(k)] = v
        elif "a" in ed and "w" in ed:
            if len(ed["w"]) != 3 or not ed["a"]:
                raise SystemExit("보기 개수 오류 %s#%d" % (fname, i))
            opts = list(ed["w"])
            opts.insert(ai, ed["a"])
        elif "a" in ed:
            opts = list(cur)
            opts[ai] = ed["a"]
        elif "wr" in ed:
            opts = list(cur)
            for k, v in ed["wr"].items():
                opts[int(k)] = v
        elif "w" in ed:
            if len(ed["w"]) != 3:
                raise SystemExit("보기 개수 오류 %s#%d" % (fname, i))
            opts = list(ed["w"])
            opts.insert(ai, cur[ai])
        else:
            raise SystemExit("변경 내용 없음 %s#%d" % (fname, i))
        block = block[:m.start()] + render_opts(opts) + ", ans: %d" % ai + block[m.end():]
        blocks[i] = block
    out = head + "".join("\n    {" + b for b in blocks)
    open(path, "w", encoding="utf-8").write(out)
    return len(done)


def main(argv):
    path = argv[1]
    targets = set(argv[2:])
    by_file = {}
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if not line or line.startswith("//"):
            continue
        ed = json.loads(line)
        by_file.setdefault(ed["file"], []).append((ed["i"], ed))
    total = 0
    for fname, edits in by_file.items():
        if targets and fname not in targets:
            continue
        n = apply_file(fname, edits)
        total += n
        print("%-16s %d문항 적용" % (fname, n))
    print("합계 %d" % total)


if __name__ == "__main__":
    main(sys.argv)
