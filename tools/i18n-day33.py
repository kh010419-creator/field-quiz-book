#!/usr/bin/env python3
"""33일 차(2026-12-17) 언어팩 — 완주 결과의 '문제 줄을 누르면 해설 다시 보기' 문구 1개.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '문제를 누르면 해설을 다시 봅니다'   (완주 결과 시트의 각 문제 줄 버튼 aria-label + 안내 줄)

{n} 같은 자리표시자는 없다. 나중에 자리표시자를 넣을 때도 반드시 ASCII 중괄호로 둔다
(아랍어에서 자리표시자를 아랍 문자로 바꿔 버린 사고가 28일 차에 있었다).

사용: python3 tools/i18n-day33.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '문제를 누르면 해설을 다시 봅니다': {
        'en': 'Tap a question to see its explanation again',
        'ja': '問題を押すと解説をもう一度見られます',
        'zh': '点击题目可再次查看解析',
        'es': 'Toca una pregunta para ver su explicación de nuevo',
        'de': 'Tippe auf eine Frage, um die Erklärung erneut zu sehen',
        'fr': 'Touchez une question pour revoir son explication',
        'pt': 'Toque em uma pergunta para ver a explicação de novo',
        'vi': 'Nhấn vào câu hỏi để xem lại phần giải thích',
        'id': 'Ketuk soal untuk melihat penjelasannya lagi',
        'hi': 'किसी प्रश्न पर टैप करके उसकी व्याख्या फिर देखें',
        'ar': 'اضغط على السؤال لترى شرحه مرة أخرى',
    },
}


def main():
    check = '--check' in sys.argv
    bad = 0
    for lang in LANGS:
        p = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        pack = json.load(open(p, encoding='utf-8'))
        d = pack['dict']
        changed = []
        for ko, table in NEW.items():
            want = table[lang]
            if d.get(ko) != want:
                d[ko] = want
                changed.append(ko)
        if not changed:
            continue
        if check:
            bad += 1
            print('%-3s 미반영 %d개: %s' % (lang, len(changed), changed[:2]))
            continue
        with open(p, 'w', encoding='utf-8') as f:
            json.dump(pack, f, ensure_ascii=False, separators=(',', ':'))
        print('%-3s %d개 반영' % (lang, len(changed)))
    if check:
        return 1 if bad else 0
    print('완료 — %d개 언어' % len(LANGS))
    return 0


if __name__ == '__main__':
    sys.exit(main())
