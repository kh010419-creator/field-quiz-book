#!/usr/bin/env python3
"""28일 차 새 문구(읽기 진행·1회 결제) 7개 × 10개 언어 추가.

  python3 tools/i18n-day28.py

- 영어 원본은 여기(new_en)에 직접 쓰고, i18n/en/ui.json 에 넣는다.
- 나머지 10개 언어는 tools/i18n-translate.py 의 번역·캐시 경로를 그대로 쓴다.
- 기존 문구는 건드리지 않고 새 키만 병합한다(다른 날 문구 회귀 방지).
- 자리표시자({n}·{m})가 사라지거나 한국어가 남은 항목은 실패로 표시한다.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from importlib import import_module  # noqa: E402
TR = import_module('i18n-translate')

LANGS = ['ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']
HANGUL = re.compile('[가-힣]')

NEW_EN = {
    '{n}/{m} 완독': '{n}/{m} chapters read',
    '이어 읽기 · CHAPTER {n}': 'Continue · CHAPTER {n}',
    '이어 읽기': 'Continue reading',
    '처음부터 읽기': 'Start from the beginning',
    '완독': 'Finished',
    '읽는 중': 'Reading',
    '1회 결제 · 구독 아님 · 자동으로 다시 결제되지 않아요':
        'One-time payment · not a subscription · you are never charged again',
    '심화 챕터 · 1회 = 1시간 열람': 'Deep chapter · 1 use = 1 hour',
}

PH = re.compile(r'\{[a-z]+\}')


def main():
    en_path = os.path.join(ROOT, 'i18n/en/ui.json')
    en = json.load(open(en_path, encoding='utf-8'))
    added = 0
    for k, v in NEW_EN.items():
        if k not in en['dict']:
            en['dict'][k] = v
            added += 1
    json.dump(en, open(en_path, 'w', encoding='utf-8'), ensure_ascii=False)
    print('en: 새 문구 %d개 추가 (전체 %d)' % (added, len(en['dict'])))

    bad = []
    for lang in LANGS:
        cache = TR.translate_all(list(NEW_EN.values()), lang, 'en')
        p = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        data = json.load(open(p, encoding='utf-8'))
        for ko, eng in NEW_EN.items():
            t = cache.get(eng, '')
            if not t or t.strip() == eng.strip() or HANGUL.search(t):
                bad.append((lang, ko, t))
                continue
            if sorted(PH.findall(ko)) != sorted(PH.findall(t)):
                bad.append((lang, ko, t))
                continue
            data['dict'][ko] = t
        json.dump(data, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
        print('  %s: %d문구' % (lang, len(data['dict'])))

    if bad:
        print('\n확인이 필요한 항목 %d:' % len(bad))
        for lang, ko, t in bad:
            print('  %s | %s -> %r' % (lang, ko, t))
        return 1
    print('\n전 언어 자리표시자·한국어 검사 통과')
    return 0


if __name__ == '__main__':
    sys.exit(main())
