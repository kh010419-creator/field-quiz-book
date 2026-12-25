#!/usr/bin/env python3
"""41일 차(2026-12-25) 언어팩 — 📅 '복습 예정'(오답 노트의 날짜별 복습 개수 칩·예약 날짜 태그) 문구 3개
+ 기존 '복습' 낱말의 뜻 오류 정리.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '복습 예정'   오답 노트 상단 칩 묶음의 제목(aria-label)
  2) '내일'        내일 도래하는 복습 칩 라벨 · 오답 행의 예약 태그
  3) '{d}일 뒤'    N일 뒤 도래하는 복습 칩 라벨 · 태그(예: 사흘 뒤 → '3일 뒤')
  ('오늘'·'복습'은 기존 키를 그대로 쓴다.)

기존 키 뜻 정리
  - '복습' 이 ja 'レビュー' · zh '审查' · de 'Rezension' · es 'Revisar' · fr 'Revoir' ·
    pt 'Análise' · id 'Tinjauan' · hi 'समीक्षा' 로 기계번역되어 '복습(공부)' 뜻이 아니었다.
    오늘 날짜 칩·태그 옆에 바로 쓰이므로 공부 문맥의 낱말로 바로잡는다.

자리표시자는 반드시 ASCII 중괄호로 둔다(36일 차 불변식).

사용: python3 tools/i18n-day41.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '복습 예정': {
        'en': 'Review forecast',
        'ja': '復習予定',
        'zh': '复习计划',
        'es': 'Próximos repasos',
        'de': 'Wiederholungsplan',
        'fr': 'Révisions à venir',
        'pt': 'Revisões futuras',
        'vi': 'Lịch ôn tập',
        'id': 'Jadwal ulangan',
        'hi': 'आगामी दोहराव',
        'ar': 'مراجعات قادمة',
    },
    '내일': {
        'en': 'Tomorrow',
        'ja': '明日',
        'zh': '明天',
        'es': 'Mañana',
        'de': 'Morgen',
        'fr': 'Demain',
        'pt': 'Amanhã',
        'vi': 'Ngày mai',
        'id': 'Besok',
        'hi': 'कल',
        'ar': 'غدًا',
    },
    '{d}일 뒤': {
        'en': 'in {d} days',
        'ja': '{d}日後',
        'zh': '{d}天后',
        'es': 'en {d} días',
        'de': 'in {d} Tagen',
        'fr': 'dans {d} jours',
        'pt': 'em {d} dias',
        'vi': 'sau {d} ngày',
        'id': '{d} hari lagi',
        'hi': '{d} दिन बाद',
        'ar': 'بعد {d} أيام',
    },
}

# 기존 키 '복습' 뜻 정리 — en(Review) · vi(Ôn tập) · ar(مراجعة)는 이미 맞다.
FIX = {
    '복습': {
        'ja': '復習',
        'zh': '复习',
        'es': 'Repaso',
        'de': 'Wiederholung',
        'fr': 'Révision',
        'pt': 'Revisão',
        'id': 'Ulasan',
        'hi': 'दोहराव',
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
        for ko, table in FIX.items():
            if lang in table and d.get(ko) != table[lang]:
                d[ko] = table[lang]
                changed.append(ko + '(fix)')
        if not changed:
            continue
        if check:
            bad += 1
            print('%-3s 미반영 %d개: %s' % (lang, len(changed), changed[:3]))
            continue
        with open(p, 'w', encoding='utf-8') as f:
            json.dump(pack, f, ensure_ascii=False, separators=(',', ':'))
        print('%-3s %d개 반영: %s' % (lang, len(changed), ', '.join(changed[:4])))
    if check:
        return 1 if bad else 0
    print('완료 — %d개 언어' % len(LANGS))
    return 0


if __name__ == '__main__':
    sys.exit(main())
