#!/usr/bin/env python3
"""39일 차(2026-12-23) 언어팩 — 📝 '내 메모'(해설 아래 한 줄 정리) 문구 9개.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '내 메모'                              메모 상자 제목 · 입력창 aria-label · 백업 요약 줄 라벨
  2) '한 줄 정리 · 최대 80자'                메모 상자 머리 오른쪽
  3) '한 줄 정리 · 예: 우리 라인은 3초'       입력창 placeholder
  4) '메모 저장'                             저장 버튼
  5) '메모 지우기'                           지우기 버튼(메모가 있을 때만)
  6) '메모를 저장했어요'                      저장 토스트
  7) '메모를 지웠어요'                        삭제 토스트
  8) '메모를 입력해 주세요'                   빈 저장 토스트
  9) '이 기기에만 저장돼요 · 수첩 검색에도 걸려요' 안내 줄

자리표시자는 반드시 ASCII 중괄호로 둔다(36일 차 불변식).

사용: python3 tools/i18n-day39.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '내 메모': {
        'en': 'My note',
        'ja': 'メモ',
        'zh': '我的笔记',
        'es': 'Mi nota',
        'de': 'Meine Notiz',
        'fr': 'Ma note',
        'pt': 'Minha nota',
        'vi': 'Ghi chú của tôi',
        'id': 'Catatan saya',
        'hi': 'मेरा नोट',
        'ar': 'ملاحظتي',
    },
    '한 줄 정리 · 최대 80자': {
        'en': 'One-line summary · up to 80 characters',
        'ja': '一行まとめ · 最大80文字',
        'zh': '一行总结 · 最多 80 字',
        'es': 'Resumen en una línea · máx. 80 caracteres',
        'de': 'Einzeilige Zusammenfassung · max. 80 Zeichen',
        'fr': 'Résumé en une ligne · max. 80 caractères',
        'pt': 'Resumo em uma linha · até 80 caracteres',
        'vi': 'Tóm tắt một dòng · tối đa 80 ký tự',
        'id': 'Ringkasan satu baris · maks. 80 karakter',
        'hi': 'एक पंक्ति में सारांश · अधिकतम 80 अक्षर',
        'ar': 'ملخص في سطر · حتى 80 حرفًا',
    },
    '한 줄 정리 · 예: 우리 라인은 3초': {
        'en': 'One-line summary · e.g. 3 s on our line',
        'ja': '一行まとめ · 例：うちのラインは3秒',
        'zh': '一行总结 · 例：我们产线是3秒',
        'es': 'Resumen en una línea · ej.: en nuestra línea son 3 s',
        'de': 'Einzeilige Zusammenfassung · z. B. an unserer Linie 3 s',
        'fr': 'Résumé en une ligne · ex. : 3 s sur notre ligne',
        'pt': 'Resumo em uma linha · ex.: na nossa linha são 3 s',
        'vi': 'Tóm tắt một dòng · VD: dây chuyền của tôi là 3 giây',
        'id': 'Ringkasan satu baris · mis. di lini kami 3 detik',
        'hi': 'एक पंक्ति में सारांश · उदा. हमारी लाइन पर 3 सेकंड',
        'ar': 'ملخص في سطر · مثال: في خطنا 3 ثوانٍ',
    },
    '메모 저장': {
        'en': 'Save note',
        'ja': 'メモを保存',
        'zh': '保存笔记',
        'es': 'Guardar nota',
        'de': 'Notiz speichern',
        'fr': 'Enregistrer la note',
        'pt': 'Salvar nota',
        'vi': 'Lưu ghi chú',
        'id': 'Simpan catatan',
        'hi': 'नोट सहेजें',
        'ar': 'احفظ الملاحظة',
    },
    '메모 지우기': {
        'en': 'Delete note',
        'ja': 'メモを削除',
        'zh': '删除笔记',
        'es': 'Borrar nota',
        'de': 'Notiz löschen',
        'fr': 'Supprimer la note',
        'pt': 'Apagar nota',
        'vi': 'Xóa ghi chú',
        'id': 'Hapus catatan',
        'hi': 'नोट हटाएँ',
        'ar': 'احذف الملاحظة',
    },
    '메모를 저장했어요': {
        'en': 'Note saved',
        'ja': 'メモを保存しました',
        'zh': '已保存笔记',
        'es': 'Nota guardada',
        'de': 'Notiz gespeichert',
        'fr': 'Note enregistrée',
        'pt': 'Nota salva',
        'vi': 'Đã lưu ghi chú',
        'id': 'Catatan disimpan',
        'hi': 'नोट सहेजा गया',
        'ar': 'تم حفظ الملاحظة',
    },
    '메모를 지웠어요': {
        'en': 'Note deleted',
        'ja': 'メモを削除しました',
        'zh': '已删除笔记',
        'es': 'Nota borrada',
        'de': 'Notiz gelöscht',
        'fr': 'Note supprimée',
        'pt': 'Nota apagada',
        'vi': 'Đã xóa ghi chú',
        'id': 'Catatan dihapus',
        'hi': 'नोट हटा दिया गया',
        'ar': 'تم حذف الملاحظة',
    },
    '메모를 입력해 주세요': {
        'en': 'Please enter a note',
        'ja': 'メモを入力してください',
        'zh': '请输入笔记内容',
        'es': 'Escribe una nota',
        'de': 'Bitte gib eine Notiz ein',
        'fr': 'Veuillez saisir une note',
        'pt': 'Digite uma nota',
        'vi': 'Hãy nhập ghi chú',
        'id': 'Masukkan catatan',
        'hi': 'कृपया नोट लिखें',
        'ar': 'يرجى إدخال ملاحظة',
    },
    '이 기기에만 저장돼요 · 수첩 검색에도 걸려요': {
        'en': 'Stored on this device only · searchable in your notebook',
        'ja': 'この端末にのみ保存 · ノート検索にも反映',
        'zh': '仅保存在本设备 · 笔记本搜索也能找到',
        'es': 'Se guarda solo en este dispositivo · también aparece en la búsqueda del cuaderno',
        'de': 'Nur auf diesem Gerät gespeichert · auch in der Notizbuchsuche zu finden',
        'fr': 'Enregistré uniquement sur cet appareil · aussi trouvé par la recherche du carnet',
        'pt': 'Salvo somente neste dispositivo · também aparece na busca do caderno',
        'vi': 'Chỉ lưu trên thiết bị này · cũng hiện khi tìm trong sổ tay',
        'id': 'Hanya tersimpan di perangkat ini · ikut muncul di pencarian buku catatan',
        'hi': 'केवल इसी डिवाइस में सहेजा · नोटबुक खोज में भी मिलेगा',
        'ar': 'يُحفظ على هذا الجهاز فقط · ويظهر في بحث الدفتر أيضًا',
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
