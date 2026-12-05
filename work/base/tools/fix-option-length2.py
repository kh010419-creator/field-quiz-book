#!/usr/bin/env python3
"""보기 길이 2차 보정 — 건설·소방·노무에서 정답만 길던 문항의 오답 보기를 늘린다."""
import glob
import io
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

PAIRS = [
    ('한 번에 두껍게 칠한다', '한 번에 두껍게 칠하는 것이 좋다'),
    ('콘크리트가 더 강해진다', '콘크리트가 오히려 더 강해진다'),
    ('물이 아주 많이 들어 있다', '물이 아주 많이 섞여 들어 있다'),
    ('물을 저장하기 위해서', '물을 오래 저장해 두기 위해서'),
    ('풀이 빨리 마른다', '풀이 너무 빨리 말라 버리기 때문이다'),
    ('물을 흡수시키려고 한다', '거푸집이 물을 빨아들이게 하려고'),
    ('건물 온도를 낮춘다', '건물 온도를 낮춰 주는 장치다'),
    ('현물로 대신해도 된다', '현물로 대신해 주어도 된다'),
]


def main():
    files = sorted(glob.glob(os.path.join(ROOT, 'seeds', '*.js')))
    texts = {f: io.open(f, encoding='utf-8').read() for f in files}
    bad = []
    for old, new in PAIRS:
        hits = [f for f, t in texts.items() if ("'" + old + "'") in t]
        if len(hits) != 1:
            bad.append((old, len(hits)))
            continue
        texts[hits[0]] = texts[hits[0]].replace("'" + old + "'", "'" + new + "'")
    for f, t in texts.items():
        io.open(f, 'w', encoding='utf-8').write(t)
    if bad:
        print('못 찾음/중복:', bad)
        return 1
    print('적용 %d건' % len(PAIRS))
    return 0


if __name__ == '__main__':
    sys.exit(main())
