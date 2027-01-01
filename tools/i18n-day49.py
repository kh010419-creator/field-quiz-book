#!/usr/bin/env python3
"""49일 차(2027-01-01) 언어팩 보강 — 숫자 + '방어' 합성어 띄어쓰기 수리 × 11개 언어.

48일 차 라이브 검수(영문 랭킹 펼침)에서 `18 correct` 옆이 `4defences`·`0defences`로 붙어 나왔다.
원인: '정답'에는 숫자 규칙 `(\\d[\\d,]*)정답` → `$1 correct` 가 있는데 '방어'에는 맨 낱말 규칙
`방어` → `defences` 뿐이라 `4방어` → `4defences` 로 붙었다. 같은 자리의 `방어 3회` 도
`회` 규칙($1 uses)이 먼저 먹어 `defences 3 uses` 라는 어색한 문구가 됐다.

푸는 규칙 3개(언어마다 `(\\d[\\d,]*)\\s*회` 규칙 **앞**에 넣는다 — 회 규칙이 먼저 먹지 않게):
  A  (\\d[\\d,]*)\\s*방어          → 4방어 / 0방어 (랭킹 줄: 값+단위)
  B1 방어\\s*(\\d[\\d,]*)\\s*회    → 방어 3회 (상단 배너·문제 머리)
  B2 방어\\s*(\\d[\\d,]*)          → 방어 3 (이달의 고수·문제 머리)
사전(dict) 키는 그대로 1,988개 — 새 문구 없음.

사용: python3 tools/i18n-day49.py [--check]
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']
HANGUL = re.compile(r'[가-힣]')

# 숫자 먼저(A·B2) / '방어 N회'(B1) — ja·zh는 '정답' 규칙(正解 $1 · 正确 $1)처럼 숫자를 뒤에 쓴다
BASE = {
    'en': '$1 defences',
    'ja': '防御 $1',
    'zh': '防守 $1',
    'es': '$1 defensas',
    'de': '$1 Verteidigungen',
    'fr': '$1 défenses',
    'pt': '$1 defesas',
    'vi': '$1 phòng thủ',
    'id': '$1 pertahanan',
    'hi': '$1 बचाव',
    'ar': '$1 دفاعات',
}
CNT = {'ja': '防御 $1回', 'zh': '防守 $1次'}   # 나머지 언어는 BASE 와 같다

PAT_A = r'(\d[\d,]*)\s*방어'
PAT_B1 = r'방어\s*(\d[\d,]*)\s*회'
PAT_B2 = r'방어\s*(\d[\d,]*)'
ANCHOR = r'(\d[\d,]*)\s*회'

# 1일 때는 단수형 — '1 defences' 같은 어색한 복수형을 피한다(영·독·프·서·포어만 해당, 나머지는 형태 변화 없음)
SINGULAR = {
    'en': [r'\b1 defences\b', '1 defence'],
    'de': [r'\b1 Verteidigungen\b', '1 Verteidigung'],
    'fr': [r'\b1 défenses\b', '1 défense'],
    'es': [r'\b1 defensas\b', '1 defensa'],
    'pt': [r'\b1 defesas\b', '1 defesa'],
}


def rules_for(lang):
    base = BASE[lang]
    out = [
        [PAT_A, base],
        [PAT_B1, CNT.get(lang, base)],
        [PAT_B2, base],
    ]
    if lang in SINGULAR:
        out.append(SINGULAR[lang])
    return out


def main():
    check = '--check' in sys.argv
    problems = []
    for lang in LANGS:
        p = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        d = json.load(open(p, encoding='utf-8'))
        rules = d['rules']
        want = rules_for(lang)
        pats = [r[0] for r in want]

        if check:
            pos = [i for i, r in enumerate(rules) if r[0] in pats]
            ai = [i for i, r in enumerate(rules) if r[0] == ANCHOR]
            if lang in SINGULAR:
                si = [i for i, r in enumerate(rules) if r[0] == SINGULAR[lang][0]]
                if len(si) != 1 or rules[si[0]][1] != SINGULAR[lang][1]:
                    problems.append('%s 단수 규칙 없음/값 다름' % lang)
                elif not (si[0] < ai[0]):
                    problems.append('%s 단수 규칙 위치: 회 규칙보다 뒤' % lang)
            else:
                if any(r[0] in [v[0] for v in SINGULAR.values()] for r in rules):
                    problems.append('%s 쓰지 않는 단수 규칙 있음' % lang)
            if len(pos) != len(want):
                problems.append('%s 규칙 누락: %d/3' % (lang, len(pos)))
            else:
                if not (ai and max(pos) < ai[0]):
                    problems.append('%s 규칙 위치: 회 규칙보다 뒤' % lang)
                for pat, rep in want:
                    cur = [r for r in rules if r[0] == pat]
                    if not cur or cur[0][1] != rep:
                        problems.append('%s 값 다름: %s' % (lang, pat))
            for _, rep in want:
                if HANGUL.search(rep):
                    problems.append('%s 한국어 잔존: %s' % (lang, rep))
            continue

        # 이미 있으면 빼고 다시 꽂는다(멱등)
        rules = [r for r in rules if r[0] not in pats]
        ai = [i for i, r in enumerate(rules) if r[0] == ANCHOR]
        if not ai:
            problems.append('%s 앵커(회 규칙) 없음' % lang)
            continue
        at = ai[0]
        for k, r in enumerate(want):
            rules.insert(at + k, r)
        d['rules'] = rules
        with open(p, 'w', encoding='utf-8') as f:
            f.write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
        print('%s 규칙 +%d개 → 총 %d' % (lang, len(want), len(rules)))

    # 시험: 규칙을 JS와 같은 순서로(앞에서부터) 적용해 본다
    samples = ['4방어', '0방어', '방어 3회', '방어 0회', '방어 1회', '방어 4', '방어 12', '1방어', '1정답', '0방어']
    for lang in LANGS:
        d = json.load(open(os.path.join(ROOT, 'i18n', lang, 'ui.json'), encoding='utf-8'))
        rx = [(re.compile(r[0]), r[1]) for r in d['rules']]
        for s in samples:
            out, hit = s, False
            if s in d['dict']:
                out = d['dict'][s]
            else:
                for cre, rep in rx:
                    if cre.search(out):
                        cre2 = re.compile(cre.pattern)   # count=1 (JS replace 와 같이 첫 번째만)
                        out = cre2.sub(rep.replace('$1', r'\g<1>'), out, count=1)
                        hit = True
            if not hit and s not in d['dict']:
                problems.append('%s 변환 실패: %s' % (lang, s))
            if lang in ('en', 'ja', 'zh') and not check:
                print('   %s %-8s → %s' % (lang, s, out))
    if check:
        if problems:
            print('문제 %d건:' % len(problems))
            for x in problems[:40]:
                print('  -', x)
            return 1
        sizes = [len(json.load(open(os.path.join(ROOT, 'i18n', l, 'ui.json'), encoding='utf-8'))['dict']) for l in LANGS]
        rc = [len(json.load(open(os.path.join(ROOT, 'i18n', l, 'ui.json'), encoding='utf-8'))['rules']) for l in LANGS]
        if len(set(sizes)) != 1:
            print('사전 키 수가 언어마다 다름:', sizes)
            return 1
        if any(x not in (108, 109) for x in rc):
            print('규칙 수 이상:', rc)
            return 1
        print('통과 — 11개 언어 × 규칙 3개(방어 합성어) + 단수형 5개 언어 · 회 규칙 앞 배치 · 사전 %d키 통일 · 규칙 %d~%d개'
              % (sizes[0], min(rc), max(rc)))
        return 0
    if problems:
        print('문제:', problems[:10])
        return 1
    print('완료 — 규칙 3개 × %d개 언어 추가' % len(LANGS))
    return 0


if __name__ == '__main__':
    sys.exit(main())
