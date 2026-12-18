#!/usr/bin/env python3
"""34일 차(2026-12-18) 언어팩 — 자정 전후 '대기 출석' 문구 2개.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '방문 확인 · 잠시 뒤 출석으로 인정돼요'       (홈 연속 출석 줄의 대기 안내)
  2) '방문이 출석으로 인정됐어요 · {n}일 연속'     (대기 출석이 정산됐을 때 시작 토스트)

{n} 같은 자리표시자는 반드시 ASCII 중괄호로 둔다
(아랍어에서 자리표시자를 아랍 문자로 바꿔 버린 사고가 28일 차에 있었다).

사용: python3 tools/i18n-day34.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '방문 확인 · 잠시 뒤 출석으로 인정돼요': {
        'en': 'Visit noted · will count as attendance shortly',
        'ja': '訪問を確認 · まもなく出席として反映されます',
        'zh': '已记录访问 · 稍后计为签到',
        'es': 'Visita registrada · se contará como asistencia en breve',
        'de': 'Besuch notiert · wird in Kürze als Anwesenheit gezählt',
        'fr': 'Visite enregistrée · comptée comme présence sous peu',
        'pt': 'Visita registrada · contará como presença em breve',
        'vi': 'Đã ghi nhận lượt truy cập · sớm tính điểm danh',
        'id': 'Kunjungan tercatat · segera dihitung sebagai kehadiran',
        'hi': 'विज़िट दर्ज हुई · थोड़ी देर में उपस्थिति में गिनी जाएगी',
        'ar': 'تم تسجيل الزيارة · ستُحسب كحضور قريبًا',
    },
    '방문이 출석으로 인정됐어요 · {n}일 연속': {
        'en': 'Visit counted · {n}-day streak',
        'ja': '訪問が出席として反映されました · {n}日連続',
        'zh': '访问已计为签到 · 连续 {n} 天',
        'es': 'Visita contada como asistencia · racha de {n} días',
        'de': 'Besuch als Anwesenheit gezählt · {n}-Tage-Serie',
        'fr': 'Visite comptée comme présence · série de {n} jours',
        'pt': 'Visita contada como presença · série de {n} dias',
        'vi': 'Lượt truy cập đã tính điểm danh · chuỗi {n} ngày',
        'id': 'Kunjungan dihitung sebagai kehadiran · streak {n} hari',
        'hi': 'विज़िट उपस्थिति में गिनी गई · {n} दिन की लय',
        'ar': 'تم احتساب الزيارة كحضور · سلسلة {n} أيام',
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
