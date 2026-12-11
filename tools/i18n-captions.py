#!/usr/bin/env python3
"""도해 캡션(figcaption) 번역 — 31개 캡션 × 10개 언어를 각 언어 ui.json 사전에 넣는다.

한국어 캡션을 키로, 영어 원문(work/captions-en.json)을 거쳐 각 언어로 옮긴다.
번역은 tools/i18n-translate.py 의 request_batch·캐시를 그대로 쓴다(이미 쓰는 경로).

  python3 tools/i18n-captions.py            # en + 10개 언어
  python3 tools/i18n-captions.py --check     # 지금 언어팩에 들어 있는지 검사만
"""
import json
import os
import re
import sys
from importlib import import_module

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
_TR = import_module('i18n-translate')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KR = json.load(open(os.path.join(ROOT, 'work/captions-kr.json'), encoding='utf-8'))
EN = json.load(open(os.path.join(ROOT, 'work/captions-en.json'), encoding='utf-8'))
FIX = json.load(open(os.path.join(ROOT, 'work/captions-fix.json'), encoding='utf-8'))
CAPS = [c for _, c in KR]
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']
HANGUL = re.compile(r'[가-힣]')


def ui_path(lang):
    return os.path.join(ROOT, 'i18n', lang, 'ui.json')


def load_ui(lang):
    return json.load(open(ui_path(lang), encoding='utf-8'))


def save_ui(lang, ui):
    tmp = ui_path(lang) + '.tmp'
    json.dump(ui, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False)
    os.replace(tmp, ui_path(lang))


def check():
    bad = 0
    for lang in LANGS:
        ui = load_ui(lang)
        miss = [c for c in CAPS if c not in ui['dict']]
        print('%-3s %s' % (lang, ('OK %d' % len(CAPS)) if not miss else ('MISSING %d' % len(miss))))
        bad += len(miss)
    return bad


def main():
    if '--check' in sys.argv:
        return 0 if check() == 0 else 1

    # 1) 한국어 → 영어 (원문 그대로 넣는다 — en 사전의 값이 영어 문장)
    ui = load_ui('en')
    for ko in CAPS:
        ui['dict'][ko] = EN[ko]
    save_ui('en', ui)
    print('en  +%d' % len(CAPS))

    # 2) 영어 원문 → 10개 언어
    for lang in LANGS:
        if lang == 'en':
            continue
        cache = _TR.load_cache(lang)
        todo = [EN[c] for c in CAPS if EN[c] not in cache]
        if todo:
            got = _TR.translate_all(todo, lang, 'en')
            cache.update(got)
            _TR.save_cache(lang, cache)
        ui = load_ui(lang)
        empty = []
        for c in CAPS:
            val = FIX.get(lang, {}).get(c) or cache.get(EN[c], '')
            if not val or HANGUL.search(val):
                empty.append(c)
                val = val or EN[c]
            ui['dict'][c] = val
        save_ui(lang, ui)
        print('%s  +%d%s' % (lang, len(CAPS), ('  (의심 %d)' % len(empty)) if empty else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
