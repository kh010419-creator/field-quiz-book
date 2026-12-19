#!/usr/bin/env python3
"""35일 차(2026-12-19) 언어팩 — 질문 카드 '글자 크게 보기' 문구 3개.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '글자 크기'                   (질문 카드 상단 아이콘 버튼 aria-label)
  2) '글자를 크게 표시해요'        (글자 크게를 켰을 때 토스트)
  3) '기본 글자 크기로 돌려놨어요' (글자 크게를 껐을 때 토스트)
  4) '오늘의 {n}문제 {i}/{n}'      (질문 카드 상단 '오늘의 5문제 1/5' — 기존에는 조각 규칙이
                                   '오늘 -> Today' 만 바꿔 'Today의 5 questions'로 남던 것 수정)

자리표시자는 반드시 ASCII 중괄호로 둔다.

사용: python3 tools/i18n-day35.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '글자 크기': {
        'en': 'Text size',
        'ja': '文字サイズ',
        'zh': '字号',
        'es': 'Tamaño de texto',
        'de': 'Textgröße',
        'fr': 'Taille du texte',
        'pt': 'Tamanho do texto',
        'vi': 'Cỡ chữ',
        'id': 'Ukuran teks',
        'hi': 'टेक्स्ट आकार',
        'ar': 'حجم الخط',
    },
    '글자를 크게 표시해요': {
        'en': 'Showing larger text',
        'ja': '文字を大きく表示します',
        'zh': '已放大显示文字',
        'es': 'Mostrando texto más grande',
        'de': 'Größere Schrift wird angezeigt',
        'fr': 'Affichage en texte plus grand',
        'pt': 'Exibindo texto maior',
        'vi': 'Đang hiển thị chữ lớn hơn',
        'id': 'Menampilkan teks lebih besar',
        'hi': 'बड़े अक्षरों में दिखाया जा रहा है',
        'ar': 'يتم عرض نص أكبر',
    },
    '기본 글자 크기로 돌려놨어요': {
        'en': 'Back to the default text size',
        'ja': '標準の文字サイズに戻しました',
        'zh': '已恢复默认字号',
        'es': 'De vuelta al tamaño de texto predeterminado',
        'de': 'Zurück zur Standardschriftgröße',
        'fr': 'Retour à la taille de texte par défaut',
        'pt': 'De volta ao tamanho de texto padrão',
        'vi': 'Đã trở lại cỡ chữ mặc định',
        'id': 'Kembali ke ukuran teks bawaan',
        'hi': 'डिफ़ॉल्ट टेक्स्ट आकार पर वापस',
        'ar': 'العودة إلى حجم الخط الافتراضي',
    },
    '오늘의 {n}문제 {i}/{n}': {
        'en': "Today's {n} questions {i}/{n}",
        'ja': '今日の{n}問 {i}/{n}',
        'zh': '今日 {n} 题 {i}/{n}',
        'es': 'Hoy: {n} preguntas {i}/{n}',
        'de': 'Heute {n} Fragen {i}/{n}',
        'fr': 'Aujourd’hui : {n} questions {i}/{n}',
        'pt': 'Hoje: {n} perguntas {i}/{n}',
        'vi': 'Hôm nay {n} câu {i}/{n}',
        'id': 'Hari ini {n} soal {i}/{n}',
        'hi': 'आज के {n} प्रश्न {i}/{n}',
        'ar': 'أسئلة اليوم {n} · {i}/{n}',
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
