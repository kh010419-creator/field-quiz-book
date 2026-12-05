#!/usr/bin/env python3
"""app.js 에서 화면에 나가는 한국어 문자열 리터럴만 뽑는다(주석·정규식 제외).

사용: python3 tools/extract-ui-strings.py > work/ui-strings.txt
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def strings(src):
    out = []
    i, n = 0, len(src)
    while i < n:
        c = src[i]
        if c == '/' and i + 1 < n and src[i + 1] == '/':
            j = src.find('\n', i)
            i = n if j < 0 else j + 1
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '*':
            j = src.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        if c in '\'"`':
            q = c
            i += 1
            buf = []
            while i < n:
                ch = src[i]
                if ch == '\\':
                    e = src[i + 1] if i + 1 < n else ''
                    buf.append({'n': '\n', 't': '\t', 'r': '\r'}.get(e, e))
                    i += 2
                    continue
                if ch == q:
                    i += 1
                    break
                buf.append(ch)
                i += 1
            out.append(''.join(buf))
            continue
        i += 1
    return out


def main():
    src = open(os.path.join(ROOT, 'app.js'), encoding='utf-8').read()
    seen = []
    for s in strings(src):
        if re.search(r'[가-힣]', s) and s not in seen:
            seen.append(s)
    if '--json' in sys.argv:
        json.dump(seen, open(os.path.join(ROOT, 'work/ui-strings.json'), 'w'), ensure_ascii=False, indent=0)
        print(len(seen))
        return 0
    for s in seen:
        print(s)
    print('총 %d개' % len(seen), file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main())
