#!/usr/bin/env python3
"""44일 차(2026-12-28) 언어팩 — 홈 화면에 남아 있던 한국어 잔재 2곳(문자열 붙이기)을 문장 틀로.

  배경: 지식 지도 숫자가 정확해진 홈 화면(오답 1개를 풀면 바로 보인다)에서 영어 화면에
        `Saved 0 · 오답 1`(빠른 실행 '내 수첩' 타일) · `복습 1 scheduled`(복습 예약 줄 제목)이
        한국어로 남아 있었다. 둘 다 '문자열 + 숫자' 를 붙여 놓아 사전 키가 빗나간 자리다.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '찜한 문제 {n}개'          — 홈 '내 수첩' 타일 부제 (전: '찜한 문제 ' + n + '개')
  2) '오답 {n}'                 — 같은 줄에 덧붙는 오답 수 (전: ' · 오답 ' + n) · en Missed
  3) '복습 예약 {n}개 대기 중'   — 복습 예약 줄 제목 (전: '복습 예약 ' + n + '개 대기 중')
                                    ja/zh/de/es/fr/pt/id/hi 는 41일 차에 고친 '복습'(復習·复习·Wiederholung·
                                    Repaso·Révision·Revisão·Ulasan·दोहराव) 말을 그대로 쓴다.

자리표시자는 반드시 ASCII 중괄호로 둔다(36일 차 불변식). {n}만 쓴다.

사용: python3 tools/i18n-day44.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '찜한 문제 {n}개': {
        'en': 'Saved {n}',
        'ja': '保存した問題 {n}件',
        'zh': '已收藏题目 {n} 个',
        'es': 'Guardadas {n}',
        'de': 'Gespeichert {n}',
        'fr': 'Enregistrées : {n}',
        'pt': 'Salvas: {n}',
        'vi': 'Đã lưu: {n}',
        'id': 'Tersimpan: {n}',
        'hi': 'सहेजे गए: {n}',
        'ar': 'المحفوظة: {n}',
    },
    '오답 {n}': {
        'en': 'Missed {n}',
        'ja': '不正解 {n}',
        'zh': '错题 {n}',
        'es': 'Falladas {n}',
        'de': 'Falsch {n}',
        'fr': 'Ratées {n}',
        'pt': 'Erradas {n}',
        'vi': 'Sai {n}',
        'id': 'Salah {n}',
        'hi': 'गलत {n}',
        'ar': 'أخطاء {n}',
    },
    '복습 예약 {n}개 대기 중': {
        'en': '{n} scheduled for review',
        'ja': '復習予定 {n}件が待機中',
        'zh': '已安排复习 {n} 个',
        'es': '{n} en espera de repaso',
        'de': '{n} zur Wiederholung vorgemerkt',
        'fr': '{n} en attente de révision',
        'pt': '{n} na fila para revisão',
        'vi': '{n} câu chờ ôn tập',
        'id': '{n} menunggu ulasan',
        'hi': '{n} दोहराव के लिए कतार में',
        'ar': '{n} في انتظار المراجعة',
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
            print('%-3s 미반영 %d개: %s' % (lang, len(changed), changed[:3]))
            continue
        with open(p, 'w', encoding='utf-8') as f:
            json.dump(pack, f, ensure_ascii=False, separators=(',', ':'))
        print('%-3s %d개 반영: %s' % (lang, len(changed), ', '.join(changed[:3])))
    if check:
        print('통과 — 11개 언어 반영 완료' if not bad else '%d개 언어 미반영' % bad)
        return 1 if bad else 0
    print('완료 — %d개 언어' % len(LANGS))
    return 0


if __name__ == '__main__':
    sys.exit(main())
