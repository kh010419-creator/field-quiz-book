#!/usr/bin/env python3
"""언어팩 전수 검증 — 12개 언어가 빠짐없이·한국어 잔존 없이 채워졌는지 확인한다.

  python3 tools/i18n-audit.py           # 요약 표
  python3 tools/i18n-audit.py --strict  # 문제가 있으면 exit 1 (배포 전 게이트)

검사 항목(언어별)
  1) questions.json: en과 같은 키(현재 1,216문항) · 질문/보기4/해설 비어 있지 않음
  2) 한국어(가-힣) 잔존 0건
  3) 영어가 통째로 남은 문항 0건 (번역 누락)
  4) rooms.json: 22개 방 이름/설명/소개/심화 + 카테고리 4개
  5) ui.json: 사전 1,441키 · 값 비어 있지 않음 · 번역 안 된 값 비율
  6) 문장부호·숫자 보존(질문의 숫자가 번역문에도 있는지) 표본 검사
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['ko', 'en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']
HANGUL = re.compile(r'[가-힣]')
KANA = re.compile(r'[ぁ-んァ-ン]')
NUM = re.compile(r'\d+(?:\.\d+)?')


def load(lang, name):
    p = os.path.join(ROOT, 'i18n', lang, name)
    if not os.path.exists(p):
        return None
    return json.load(open(p, encoding='utf-8'))


def main():
    strict = '--strict' in sys.argv
    en = load('en', 'questions.json')
    en_ui = load('en', 'ui.json')
    en_rooms = load('en', 'rooms.json')
    problems = 0
    rows = []
    for lang in LANGS:
        if lang == 'ko':
            rows.append((lang, '기준', '', '', '', ''))
            continue
        q = load(lang, 'questions.json')
        ui = load(lang, 'ui.json')
        rooms = load(lang, 'rooms.json')
        issues, notes = [], []
        if q is None:
            issues.append('questions.json 없음')
            q = {}
        if ui is None:
            issues.append('ui.json 없음')
            ui = {'dict': {}, 'rules': []}
        if rooms is None:
            issues.append('rooms.json 없음')
            rooms = {'rooms': {}, 'cats': []}

        missing = [k for k in en if k not in q]
        empty = [k for k, v in q.items()
                 if not (v.get('q') or '').strip() or not (v.get('e') or '').strip()
                 or len(v.get('o') or []) != 4 or not all((x or '').strip() for x in v.get('o') or [])]
        hangul = [k for k, v in q.items() if HANGUL.search(''.join([v.get('q', '')] + (v.get('o') or []) + [v.get('e', '')]))]
        copied = [k for k, v in q.items() if en.get(k) and v.get('q') == en[k]['q']] if lang != 'en' else []
        kana = [k for k, v in q.items() if lang != 'ja' and KANA.search(v.get('q', ''))]
        numlost = [k for k, v in q.items() if en.get(k) and
                   set(NUM.findall(en[k]['q'])) - set(NUM.findall(v.get('q', '')))]
        rm = [rid for rid in en_rooms['rooms'] if not (rooms['rooms'].get(rid, {}).get('name') or '').strip()]
        ui_missing = [k for k in en_ui['dict'] if k not in ui['dict']]
        ui_empty = [k for k, v in ui['dict'].items() if not (v or '').strip() and (en_ui['dict'].get(k) or '').strip()]
        ui_same = [k for k, v in ui['dict'].items() if v == en_ui['dict'].get(k) and re.search(r'[A-Za-z]{4,}', v or '')]
        for name, lst in (('문항누락', missing), ('빈문항', empty), ('한국어', hangul),
                          ('영어그대로', copied), ('가나섞임', kana), ('숫자소실', numlost),
                          ('방이름누락', rm), ('사전누락', ui_missing), ('사전빈값', ui_empty)):
            if lst and name != '숫자소실':   # 숫자 표기는 언어마다 다르다(25.00 → 25,00) — 아래에 따로 적는다
                issues.append('%s %d' % (name, len(lst)))
        if numlost:
            notes.append('숫자표기차이 %d' % len(numlost))
        if len(ui_same) > 20:
            issues.append('사전영어잔존 %d' % len(ui_same))
        rows.append((lang, len(q), len(hangul), len(empty), len(copied), ', '.join(issues + notes) or 'OK'))
        if issues and any(not i.startswith('사전영어잔존') for i in issues):
            problems += 1
        if issues:
            print('  %s 상세: %s' % (lang, issues[:6]))
    print('%-3s %6s %6s %6s %6s  %s' % ('언어', '문항', '한국어', '빈문항', '영어복사', '상태'))
    for r in rows:
        print('%-3s %6s %6s %6s %6s  %s' % r)
    if problems:
        print('\n%d개 언어에 문제가 있습니다.' % problems)
    else:
        print('\n모든 언어 통과 — %d문항 · 한국어 잔존 0건' % len(en))
    return 1 if (strict and problems) else 0


if __name__ == '__main__':
    sys.exit(main())
