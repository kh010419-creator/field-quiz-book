#!/usr/bin/env python3
"""40일 차(2026-12-24) 언어팩 — ↩ '되돌리기'(실수로 지운 메모·뺀 수첩을 5초 안에 되돌림) 문구 3개.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '되돌리기'                토스트 안의 되돌리기 버튼
  2) '메모를 되돌렸어요'        메모 삭제·덮어쓰기를 되돌린 뒤 토스트
  3) '내 수첩에 다시 담았어요.'  수첩에서 뺀 문제를 되돌려 다시 담은 뒤 토스트
  ('메모를 지웠어요'·'메모를 저장했어요'·'내 수첩에서 뺐어요.'는 기존 키를 그대로 쓴다.)

자리표시자는 반드시 ASCII 중괄호로 둔다(36일 차 불변식).

사용: python3 tools/i18n-day40.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '되돌리기': {
        'en': 'Undo',
        'ja': '元に戻す',
        'zh': '撤销',
        'es': 'Deshacer',
        'de': 'Rückgängig',
        'fr': 'Annuler',
        'pt': 'Desfazer',
        'vi': 'Hoàn tác',
        'id': 'Urungkan',
        'hi': 'पूर्ववत करें',
        'ar': 'تراجع',
    },
    '메모를 되돌렸어요': {
        'en': 'Note restored',
        'ja': 'メモを元に戻しました',
        'zh': '已恢复笔记',
        'es': 'Nota restaurada',
        'de': 'Notiz wiederhergestellt',
        'fr': 'Note rétablie',
        'pt': 'Nota restaurada',
        'vi': 'Đã khôi phục ghi chú',
        'id': 'Catatan dipulihkan',
        'hi': 'नोट वापस आ गया',
        'ar': 'تمت استعادة الملاحظة',
    },
    '내 수첩에 다시 담았어요.': {
        'en': 'Saved back to your notebook.',
        'ja': 'ノートに戻しました。',
        'zh': '已重新保存到笔记本。',
        'es': 'Guardado de nuevo en tu cuaderno.',
        'de': 'Wieder im Notizbuch gespeichert.',
        'fr': 'De nouveau dans votre bloc-notes.',
        'pt': 'Salvo novamente no seu caderno.',
        'vi': 'Đã lưu lại vào sổ tay của bạn.',
        'id': 'Disimpan lagi ke buku catatan Anda.',
        'hi': 'आपकी नोटबुक में फिर से सहेजा गया।',
        'ar': 'أُعيد الحفظ في دفتر ملاحظاتك.',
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
