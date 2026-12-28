#!/usr/bin/env python3
"""44일 차(2026-12-28) 언어팩 정리 — 43일 차에 '이제 안 쓰는 키'로 기록된 죽은 사전 키 4개를
11개 언어 ui.json 에서 지운다.

지우는 키(43일 차 i18n-day43.py 가 문장 틀로 바꾸면서 더 이상 app.js 가 쓰지 않는다)
  1) '질문이 너무 짧아요. 10자 이상으로 적어 주세요. ('   → 지금은 '… ({n}자)' 문장 틀
  2) '오늘 출제 한도('                                     → 지금은 '오늘 출제 한도({n}문제)를 …' 문장 틀
  3) '자 · 최소 10자'                                      → 지금은 '{n}자 · 최소 10자' 문장 틀
  4) 'KB · 자동 축소됨'                                    → 지금은 '{n}KB · 자동 축소됨' 문장 틀 (fr 오역 Ko · compressé)

확인: app.js 에 이 네 문자열이 (문장 틀이 아닌 죽은 키 형태로) 남아 있지 않은지 검사한다.
`--check` 는 지우지 않고 남아 있으면 exit 1.

사용: python3 tools/i18n-day44-cleanup.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']
DEAD = [
    '질문이 너무 짧아요. 10자 이상으로 적어 주세요. (',
    '오늘 출제 한도(',
    '자 · 최소 10자',
    'KB · 자동 축소됨',
]


def main():
    check = '--check' in sys.argv
    app = open(os.path.join(ROOT, 'app.js'), encoding='utf-8').read()
    # 문장 틀('… ({n}자)' · '{n}자 · 최소 10자' · '{n}KB · 자동 축소됨')은 죽은 키를 접두사로
    # 품고 있으므로, 따옴표까지 닫힌 '죽은 키 리터럴'만 본다.
    used = [k for k in DEAD if ("'" + k + "'") in app]
    if used:
        print('app.js 에서 아직 쓰는 키:', used)
        return 1
    left = {}
    for lang in LANGS:
        p = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        d = json.load(open(p, encoding='utf-8'))
        dic = d['dict']
        hit = [k for k in DEAD if k in dic]
        if hit:
            left[lang] = hit
            if not check:
                for k in hit:
                    del dic[k]
                with open(p, 'w', encoding='utf-8') as f:
                    f.write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    if check:
        if left:
            print('남은 죽은 키:', left)
            return 1
        print('통과 — 11개 언어에 죽은 키 0 (%d키)' % len(DEAD))
        return 0
    print('지움: %s' % ', '.join('%s %d' % (l, len(v)) for l, v in left.items()) if left else '지울 키 없음(이미 정리됨)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
