#!/usr/bin/env python3
"""28일 차 새 문구 중 기계번역이 어색한 것만 손으로 고친다(자리표시자는 라틴 글자 고정).

  python3 tools/i18n-day28-fix.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

FIX = {
    'ja': {
        '{n}/{m} 완독': '{n}/{m} 章読了',
        '심화 챕터 · 1회 = 1시간 열람': '深掘り章 · 1回 = 1時間',
        '완독': '読了',
        '읽는 중': '読書中',
    },
    'zh': {
        '심화 챕터 · 1회 = 1시간 열람': '深入章节 · 1次 = 1小时',
        '완독': '已读',
        '읽는 중': '阅读中',
    },
    'de': {
        '완독': 'Gelesen',
        '읽는 중': 'Liest gerade',
        '이어 읽기': 'Weiterlesen',
    },
    'fr': {
        '완독': 'Lu',
        '읽는 중': 'Lecture en cours',
    },
    'es': {
        '읽는 중': 'Leyendo',
    },
    'pt': {
        '읽는 중': 'Lendo',
    },
    'vi': {
        '읽는 중': 'Đang đọc',
    },
    'hi': {
        '이어 읽기': 'पढ़ना जारी रखें',
        '완독': 'पूर्ण',
        '읽는 중': 'पढ़ रहे हैं',
    },
    'ar': {
        '{n}/{m} 완독': '{n}/{m} فصول مقروءة',
        '이어 읽기 · CHAPTER {n}': 'متابعة · الفصل {n}',
        '완독': 'مقروء',
        '읽는 중': 'قيد القراءة',
    },
}


def main():
    for lang, rows in FIX.items():
        p = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        data = json.load(open(p, encoding='utf-8'))
        for k, v in rows.items():
            data['dict'][k] = v
        json.dump(data, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
        print('%s: %d개 수정' % (lang, len(rows)))


if __name__ == '__main__':
    main()
