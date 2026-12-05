#!/usr/bin/env python3
"""영어 원본(i18n/en-*.js)을 언어팩 표준 형식(i18n/en/*.json)으로 옮긴다. (2026-12-05 1회 실행 완료 — 원본 JS는 삭제됨)

  i18n/en-ui.js    → i18n/en/ui.json    { "dict": {한국어: English}, "rules": [[정규식, 치환], ...] }
  i18n/en-rooms.js → i18n/en/rooms.json { "rooms": {id: {name,desc,intro,deep}}, "cats": [...] }

이후 모든 언어(ja·zh·es…)는 같은 형식의 i18n/<lang>/ui.json · rooms.json · questions.json 을 쓴다.
사용: python3 tools/i18n-source.py
"""
import ast
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_obj(src, head):
    i = src.index(head) + len(head)
    j = src.index(';\n})(window);', i)
    if 'global.FQB_EN_CATS' in src[i:j]:
        j = i + src[i:j].index('global.FQB_EN_CATS')
        j = src.rindex(';', i, j)
    body = src[i:j].strip()
    body = re.sub(r'([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:', r'\1"\2":', body)
    try:
        return json.loads(body)
    except ValueError:
        return ast.literal_eval(body)   # 작은따옴표로 쓴 JS 문자열


def main():
    ui_src = open(os.path.join(ROOT, 'i18n/en-ui.js'), encoding='utf-8').read()
    ui = load_obj(ui_src, 'global.FQB_EN_UI = ')
    rooms_src = open(os.path.join(ROOT, 'i18n/en-rooms.js'), encoding='utf-8').read()
    rooms = load_obj(rooms_src, 'global.FQB_EN_ROOMS = ')
    cats_src = rooms_src[rooms_src.index('global.FQB_EN_CATS = ') + len('global.FQB_EN_CATS = '):]
    cats_src = cats_src[:cats_src.index(';')]
    cats_src = re.sub(r'([{]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:', r'\1"\2":', cats_src)
    cats_src = re.sub(r'([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:', r'\1"\2":', cats_src.strip())
    try:
        cats = json.loads(cats_src)
    except ValueError:
        cats = ast.literal_eval(cats_src)

    os.makedirs(os.path.join(ROOT, 'i18n/en'), exist_ok=True)
    json.dump({'dict': ui['dict'], 'rules': ui['rules']},
              open(os.path.join(ROOT, 'i18n/en/ui.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    json.dump({'rooms': rooms, 'cats': cats},
              open(os.path.join(ROOT, 'i18n/en/rooms.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    print('en/ui.json  dict %d · rules %d' % (len(ui['dict']), len(ui['rules'])))
    print('en/rooms.json rooms %d · cats %d' % (len(rooms), len(cats)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
