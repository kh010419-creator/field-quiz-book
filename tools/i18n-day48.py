#!/usr/bin/env python3
"""48일 차(2026-12-31) 언어팩 보강 — 데스크톱 키보드 단축키 안내 1문구 · 랭킹 '방어왕' × 11개 언어.

47일 차까지: 퀴즈 보기는 마우스·손가락으로만 고를 수 있었다. 타이머가 도는 10초 동안
보기를 찾아 누르는 시간을 아끼도록 1~4 / Enter / ←→ / Space 단축키를 붙이고,
마우스·키보드가 있는 기기에서만 보이는 안내 한 줄을 퀴즈·배치고사·맞짱에 더한다.
새 저장 키 0 · 포인트·한도와 무관.

사용: python3 tools/i18n-day48.py [--check]
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']
HANGUL = re.compile(r'[가-힣]')
PH = re.compile(r'\{(\w+)\}')

# key → [en, ja, zh, es, de, fr, pt, vi, id, hi, ar]
T = {
    # 🖮 데스크톱 키보드 단축키 안내 (퀴즈·배치고사·승급전·맞짱의 답 고르기 전)
    '키보드 1~4로 답 고르기 · Enter로 다음': [
        'Press 1–4 to pick an answer · Enter for next',
        'キーボードの1〜4で答えを選ぶ · Enterで次へ',
        '按 1~4 选择答案 · Enter 进入下一题',
        'Pulsa 1–4 para responder · Enter para seguir',
        'Mit 1–4 antworten · Enter für weiter',
        'Appuyez sur 1–4 pour répondre · Entrée pour la suite',
        'Pressione 1–4 para responder · Enter para avançar',
        'Nhấn 1–4 để chọn đáp án · Enter để tiếp tục',
        'Tekan 1–4 untuk menjawab · Enter untuk lanjut',
        'उत्तर चुनने के लिए 1–4 दबाएँ · अगले के लिए Enter',
        'اضغط 1–4 لاختيار الإجابة · Enter للتالي'],
    # 🥈 주간 랭킹 '방어왕' — 규칙('방어'→defences)이 '방어왕'을 'defences왕'으로 잘라 놓던 것 (en 등)
    '방어왕': [
        'Top defender',
        '防御王',
        '防御王',
        'Rey de defensas',
        'Verteidigungskönig',
        'Roi des défenses',
        'Rei das defesas',
        'Vua phòng thủ',
        'Raja pertahanan',
        'गढ़ का राजा',
        'ملك الدفاعات'],
}

def main():
    check = '--check' in sys.argv
    problems = []
    for i, lang in enumerate(LANGS):
        p = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        d = json.load(open(p, encoding='utf-8'))
        dic = d['dict']
        before = len(dic)
        for k, vals in T.items():
            v = vals[i]
            if check:
                cur = dic.get(k)
                if not (cur or '').strip():
                    problems.append('%s 누락: %s' % (lang, k[:28]))
                elif HANGUL.search(cur) and lang != 'ja':
                    problems.append('%s 한국어 잔존: %s' % (lang, k[:28]))
                elif set(PH.findall(cur)) != set(PH.findall(k)):
                    problems.append('%s 자리표시자 불일치: %s' % (lang, k[:28]))
                elif cur != v:
                    problems.append('%s 값 다름: %s' % (lang, k[:28]))
            else:
                dic[k] = v
        if not check:
            with open(p, 'w', encoding='utf-8') as f:
                f.write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
            print('%s +%d키 → %d키' % (lang, len(dic) - before, len(dic)))
        for k, val in dic.items():
            if '이강호' in (val or '') or 'NQ6' in (val or ''):
                problems.append('%s 금지 문자열: %s' % (lang, k[:20]))
    if check:
        if problems:
            print('문제 %d건:' % len(problems))
            for x in problems[:40]:
                print('  -', x)
            return 1
        sizes = [len(json.load(open(os.path.join(ROOT, 'i18n', l, 'ui.json'), encoding='utf-8'))['dict']) for l in LANGS]
        if len(set(sizes)) != 1:
            print('사전 키 수가 언어마다 다름:', sizes)
            return 1
        print('통과 — 11개 언어 × %d문구 · 사전 %d키로 통일 · 한국어 잔존 0 · 자리표시자 일치'
              % (len(T), sizes[0]))
        return 0
    print('완료 — %d문구 × %d개 언어' % (len(T), len(LANGS)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
