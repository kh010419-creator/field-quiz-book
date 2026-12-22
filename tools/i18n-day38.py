#!/usr/bin/env python3
"""38일 차(2026-12-22) 언어팩 — 🔎 '수첩 검색'(찜한 문제·오답 노트를 키워드로 거르기) 문구 5개.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '수첩 검색'                         입력창 aria-label
  2) '수첩 검색 · 예: 용접, 지게차, 안전'   입력창 placeholder
  3) '{a}개 찾음 · 전체 {b}개'              검색 중 결과 수 줄
  4) '수첩에서 찾는 문제가 없어요'          검색 결과 없음 제목
  5) '다른 말로 찾아보세요.'                검색 결과 없음 안내
  6) '내가 찜한 문제 {n}개'               수첩 제목(문자열 붙이기로 '내가 Saved 3'처럼 섞이던 것 — 문장 틀)
  ※ '검색어 지우기'는 기존 키(홈·전자책 검색에서 이미 11개 언어로 번역됨)를 그대로 쓴다.

자리표시자는 반드시 ASCII 중괄호로 둔다(36일 차 불변식).

사용: python3 tools/i18n-day38.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '수첩 검색': {
        'en': 'Search notebook',
        'ja': 'ノートを検索',
        'zh': '搜索笔记本',
        'es': 'Buscar en el cuaderno',
        'de': 'Notizbuch durchsuchen',
        'fr': 'Rechercher dans le carnet',
        'pt': 'Buscar no caderno',
        'vi': 'Tìm trong sổ tay',
        'id': 'Cari di buku catatan',
        'hi': 'नोटबुक खोजें',
        'ar': 'ابحث في الدفتر',
    },
    '수첩 검색 · 예: 용접, 지게차, 안전': {
        'en': 'Search notebook · e.g. welding, forklift, safety',
        'ja': 'ノートを検索 · 例：溶接、フォークリフト、安全',
        'zh': '搜索笔记本 · 例如：焊接、叉车、安全',
        'es': 'Buscar en el cuaderno · ej.: soldadura, montacargas, seguridad',
        'de': 'Notizbuch durchsuchen · z. B. Schweißen, Gabelstapler, Sicherheit',
        'fr': 'Rechercher dans le carnet · ex. : soudage, chariot élévateur, sécurité',
        'pt': 'Buscar no caderno · ex.: solda, empilhadeira, segurança',
        'vi': 'Tìm trong sổ tay · VD: hàn, xe nâng, an toàn',
        'id': 'Cari di buku catatan · mis. las, forklift, keselamatan',
        'hi': 'नोटबुक खोजें · उदा. वेल्डिंग, फ़ोर्कलिफ़्ट, सुरक्षा',
        'ar': 'ابحث في الدفتر · مثال: اللحام، الرافعة الشوكية، السلامة',
    },
    '{a}개 찾음 · 전체 {b}개': {
        'en': '{a} found · {b} total',
        'ja': '{a}件見つかりました · 全{b}件',
        'zh': '找到 {a} 个 · 共 {b} 个',
        'es': '{a} encontradas · {b} en total',
        'de': '{a} gefunden · {b} insgesamt',
        'fr': '{a} trouvées · {b} au total',
        'pt': '{a} encontradas · {b} no total',
        'vi': 'Tìm thấy {a} · tổng {b}',
        'id': '{a} ditemukan · total {b}',
        'hi': '{a} मिले · कुल {b}',
        'ar': 'وُجد {a} · الإجمالي {b}',
    },
    '수첩에서 찾는 문제가 없어요': {
        'en': 'No matching questions in your notebook',
        'ja': 'ノートに該当する問題がありません',
        'zh': '笔记本里没有符合条件的题目',
        'es': 'No hay preguntas que coincidan en tu cuaderno',
        'de': 'Keine passenden Fragen im Notizbuch',
        'fr': 'Aucune question correspondante dans le carnet',
        'pt': 'Nenhuma questão corresponde no caderno',
        'vi': 'Không có câu hỏi phù hợp trong sổ tay',
        'id': 'Tidak ada soal yang cocok di buku catatan',
        'hi': 'नोटबुक में मेल खाता कोई सवाल नहीं',
        'ar': 'لا توجد أسئلة مطابقة في الدفتر',
    },
    '내가 찜한 문제 {n}개': {
        'en': 'Saved questions: {n}',
        'ja': '保存した問題 {n}件',
        'zh': '我收藏的题目 {n} 个',
        'es': 'Preguntas guardadas: {n}',
        'de': 'Gespeicherte Fragen: {n}',
        'fr': 'Questions enregistrées : {n}',
        'pt': 'Questões salvas: {n}',
        'vi': 'Câu đã lưu: {n}',
        'id': 'Soal tersimpan: {n}',
        'hi': 'सहेजे गए सवाल: {n}',
        'ar': 'الأسئلة المحفوظة: {n}',
    },
    '다른 말로 찾아보세요.': {
        'en': 'Try another word.',
        'ja': '別の言葉で探してみてください。',
        'zh': '换个词试试。',
        'es': 'Prueba con otra palabra.',
        'de': 'Versuche ein anderes Wort.',
        'fr': 'Essayez un autre mot.',
        'pt': 'Tente outra palavra.',
        'vi': 'Hãy thử từ khóa khác.',
        'id': 'Coba kata lain.',
        'hi': 'दूसरा शब्द आज़माएँ।',
        'ar': 'جرّب كلمة أخرى.',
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
