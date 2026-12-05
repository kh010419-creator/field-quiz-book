#!/usr/bin/env python3
"""i18n/en/q-<room>.json 들을 하나의 i18n/en/questions.json 으로 합친다.

- 각 문항에 출제자 영어 표기(a)를 붙인다(tools/author-en.py)
- 누락·형식 오류·한국어가 남은 항목을 보고한다
사용: python3 tools/build-en-questions.py [--strict]
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from importlib import import_module  # noqa: E402

author_en = import_module('author-en').author_en
HANGUL = re.compile(r'[가-힣]')


def main():
    strict = '--strict' in sys.argv
    authors = {x['id']: x['a'] for x in json.load(open(os.path.join(ROOT, 'work/authors.json'), encoding='utf-8'))}
    rooms = {x['id']: x['room'] for x in json.load(open(os.path.join(ROOT, 'work/authors.json'), encoding='utf-8'))}
    merged, missing, broken, hangul = {}, [], [], []
    for path in sorted(glob.glob(os.path.join(ROOT, 'i18n/en/q-*.json'))):
        data = json.load(open(path, encoding='utf-8'))
        for key, val in data.items():
            if not isinstance(val, dict) or not val.get('q') or len(val.get('o') or []) != 4 or not val.get('e'):
                broken.append('%s (%s)' % (key, os.path.basename(path)))
                continue
            if HANGUL.search(val['q'] + ''.join(val['o']) + val['e']):
                hangul.append('%s (%s)' % (key, os.path.basename(path)))
            merged[key] = {'q': val['q'], 'o': val['o'], 'e': val['e'], 'a': authors.get(key, '')}
    for key in authors:
        if key not in merged:
            missing.append(key)
    out = os.path.join(ROOT, 'i18n/en/questions.json')
    json.dump(merged, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
    print('merged %d / %d 문항 (누락 %d)' % (len(merged), len(authors), len(missing)))
    print('형식 오류 %d · 한국어 남음 %d' % (len(broken), len(hangul)))
    if broken:
        print('  broken:', broken[:10])
    if hangul:
        print('  hangul:', hangul[:10])
    by_room = {}
    for key in merged:
        by_room[rooms.get(key, '?')] = by_room.get(rooms.get(key, '?'), 0) + 1
    print('방별:', ', '.join('%s %d' % (k, v) for k, v in sorted(by_room.items())))
    if strict and (missing or broken or hangul):
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
