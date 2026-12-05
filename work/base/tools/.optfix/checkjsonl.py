#!/usr/bin/env python3
"""JSONL 초안의 보기 길이 균형을 적용 전에 미리 본다."""
import json, statistics as st, sys
for n, line in enumerate(open(sys.argv[1], encoding='utf-8'), 1):
    line = line.strip()
    if not line or line.startswith('//'):
        continue
    d = json.loads(line)
    a = d.get('a', '')
    w = d.get('w', [])
    if not a or len(w) != 3:
        print("%s#%s a 미정/보기 %d" % (d['file'], d['i'], len(w)))
        continue
    diff = len(a) - st.mean(len(x) for x in w)
    flag = '' if abs(diff) <= 3 else '  <-- 조정'
    print("%s#%d a=%d w=%s %+.1f%s" % (d['file'], d['i'], len(a), [len(x) for x in w], diff, flag))
