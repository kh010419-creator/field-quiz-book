#!/usr/bin/env python3
"""37일 차(2026-12-21) 언어팩 — '내 기록 백업·복원'(기기 변경·저장값 삭제 대비) 문구 19개.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  ※ 포인트는 라이브(익명 로그인)에서 서버 잔액이 정본이라 '포인트 이전'을 약속하지 않는다 —
    백업 파일의 state 에는 남지만 화면 문구·요약 줄에는 넣지 않는다(오프라인/로컬 모드에서만 그대로 복원).
  1) '내 기록 백업'                       내 포인트 화면 섹션 제목
  2) '기기 변경·저장값 삭제 대비'          섹션 오른쪽 작은 말
  3) '푼 문제·수첩·오답 노트·출석·티어·내가 낸 문제·영수증을 파일 하나로 내려받아, 다른 기기에서 불러올 수 있어요.'
  4) '푼 문제 {a} · 수첩 {b} · 출석 {d}일'   지금 기록 한 줄
  5) '내 기록 내보내기 (.json)'            내보내기 버튼
  6) '백업 파일 불러오기'                  불러오기 버튼
  7) '백업 파일에는 이 기기에 저장된 내 기록만 들어 있어요. 남에게 공유하지 마세요.'
  8) '백업 파일을 내려받았어요'            내보내기 토스트
  9) '백업 파일을 읽을 수 없어요. 이 앱에서 내보낸 .json 파일을 골라 주세요.'
 10) '백업 파일이 너무 커요 (최대 8MB)'
 11) '백업 불러오기'                      확인 시트 제목·aria-label
 12) '이 백업으로 이 기기의 기록을 바꿀까요?'
 13) '지금 이 기기의 기록은 백업 내용으로 바뀝니다. 되돌릴 수 없어요.'
 14) '이 백업 불러오기'                   확인 시트의 확인 버튼
 15) '백업을 불러왔어요 · 푼 문제 {a} · 수첩 {b}'   불러오기 완료 토스트
 16) '백업 날짜'                          확인 시트 요약 줄 이름
 17) '불러올 백업이 없어요'                확인할 백업이 없을 때 토스트
 18) '백업 파일을 읽지 못했어요'           파일 읽기 실패 토스트

자리표시자는 반드시 ASCII 중괄호로 둔다(36일 차 불변식).

사용: python3 tools/i18n-day37.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '내 기록 백업': {
        'en': 'Back up my record',
        'ja': '記録をバックアップ',
        'zh': '备份我的记录',
        'es': 'Copia de seguridad de mi historial',
        'de': 'Meinen Fortschritt sichern',
        'fr': 'Sauvegarder mon historique',
        'pt': 'Backup do meu histórico',
        'vi': 'Sao lưu dữ liệu của tôi',
        'id': 'Cadangkan data saya',
        'hi': 'मेरा रिकॉर्ड बैकअप करें',
        'ar': 'نسخ سجلي احتياطيًا',
    },
    '기기 변경·저장값 삭제 대비': {
        'en': 'For a new device or cleared storage',
        'ja': '機種変更・保存データ削除に備えて',
        'zh': '应对换机或清除数据',
        'es': 'Para cambiar de dispositivo o borrar datos',
        'de': 'Für Gerätewechsel oder gelöschte Daten',
        'fr': 'Pour changer d’appareil ou effacer les données',
        'pt': 'Para trocar de aparelho ou apagar dados',
        'vi': 'Phòng khi đổi máy hoặc xoá dữ liệu',
        'id': 'Untuk ganti perangkat atau hapus data',
        'hi': 'फ़ोन बदलने या डेटा मिटने से बचाव',
        'ar': 'لتغيير الجهاز أو مسح البيانات',
    },
    '푼 문제·수첩·오답 노트·출석·티어·내가 낸 문제·영수증을 파일 하나로 내려받아, 다른 기기에서 불러올 수 있어요.': {
        'en': 'Download your solved questions, notebook, miss notes, attendance, tier, authored questions and receipts as one file, then load it on another device.',
        'ja': '解いた問題・ノート・間違いノート・出席・ティア・出題した問題・レシートを1つのファイルに保存し、別の端末で読み込めます。',
        'zh': '把做过的题、笔记本、错题本、出席、段位、我出的题和收据下载为一个文件，可在另一台设备上导入。',
        'es': 'Descarga en un solo archivo tus preguntas resueltas, cuaderno, notas de errores, asistencia, nivel, preguntas creadas y recibos, y cárgalo en otro dispositivo.',
        'de': 'Gelöste Fragen, Notizbuch, Fehlernotizen, Anwesenheit, Stufe, eigene Fragen und Belege als eine Datei herunterladen und auf einem anderen Gerät laden.',
        'fr': 'Téléchargez en un seul fichier vos questions résolues, carnet, notes d’erreurs, assiduité, palier, questions créées et reçus, puis chargez-le sur un autre appareil.',
        'pt': 'Baixe em um único arquivo as questões resolvidas, caderno, notas de erros, presença, nível, questões criadas e recibos, e carregue em outro aparelho.',
        'vi': 'Tải xuống trong một tệp: câu đã làm, sổ tay, sổ câu sai, điểm danh, cấp bậc, câu bạn đặt và biên lai — rồi mở trên máy khác.',
        'id': 'Unduh dalam satu berkas: soal yang dikerjakan, buku catatan, catatan salah, kehadiran, tingkat, soal yang kamu buat, dan kuitansi — lalu muat di perangkat lain.',
        'hi': 'हल किए सवाल, नोटबुक, ग़लत नोट्स, उपस्थिति, टियर, आपके बनाए सवाल और रसीदें एक ही फ़ाइल में डाउनलोड करें और दूसरे फ़ोन पर खोलें।',
        'ar': 'نزّل الأسئلة التي حللتها والدفتر وملاحظات الأخطاء والحضور والمستوى والأسئلة التي كتبتها والإيصالات في ملف واحد، ثم حمّله على جهاز آخر.',
    },
    '푼 문제 {a} · 수첩 {b} · 출석 {d}일': {
        'en': '{a} solved · {b} saved · {d}-day streak',
        'ja': '解いた問題 {a} · ノート {b} · 連続 {d}日',
        'zh': '已做 {a} 题 · 笔记本 {b} · 连续 {d} 天',
        'es': '{a} resueltas · cuaderno {b} · racha {d} días',
        'de': '{a} gelöst · Notizbuch {b} · {d} Tage in Folge',
        'fr': '{a} résolues · carnet {b} · {d} jours de suite',
        'pt': '{a} resolvidas · caderno {b} · sequência {d} dias',
        'vi': 'Đã làm {a} câu · sổ tay {b} · chuỗi {d} ngày',
        'id': '{a} dikerjakan · catatan {b} · {d} hari beruntun',
        'hi': '{a} हल · नोटबुक {b} · लगातार {d} दिन',
        'ar': '{a} سؤالًا محلولًا · الدفتر {b} · {d} يومًا متتاليًا',
    },
    '내 기록 내보내기 (.json)': {
        'en': 'Export my record (.json)',
        'ja': '記録を書き出す（.json）',
        'zh': '导出我的记录（.json）',
        'es': 'Exportar mi historial (.json)',
        'de': 'Meinen Fortschritt exportieren (.json)',
        'fr': 'Exporter mon historique (.json)',
        'pt': 'Exportar meu histórico (.json)',
        'vi': 'Xuất dữ liệu của tôi (.json)',
        'id': 'Ekspor data saya (.json)',
        'hi': 'मेरा रिकॉर्ड निर्यात करें (.json)',
        'ar': 'تصدير سجلي (.json)',
    },
    '백업 파일 불러오기': {
        'en': 'Load a backup file',
        'ja': 'バックアップファイルを読み込む',
        'zh': '导入备份文件',
        'es': 'Cargar un archivo de copia',
        'de': 'Backup-Datei laden',
        'fr': 'Charger un fichier de sauvegarde',
        'pt': 'Carregar um arquivo de backup',
        'vi': 'Mở tệp sao lưu',
        'id': 'Muat berkas cadangan',
        'hi': 'बैकअप फ़ाइल खोलें',
        'ar': 'تحميل ملف نسخة احتياطية',
    },
    '백업 파일에는 이 기기에 저장된 내 기록만 들어 있어요. 남에게 공유하지 마세요.': {
        'en': 'A backup file holds only the record stored on this device. Don’t share it with others.',
        'ja': 'バックアップファイルにはこの端末に保存された記録だけが入っています。他の人と共有しないでください。',
        'zh': '备份文件只包含本机保存的记录，请勿分享给他人。',
        'es': 'El archivo de copia solo contiene el historial guardado en este dispositivo. No lo compartas con otros.',
        'de': 'Eine Backup-Datei enthält nur den auf diesem Gerät gespeicherten Fortschritt. Teile sie nicht mit anderen.',
        'fr': 'Un fichier de sauvegarde ne contient que l’historique enregistré sur cet appareil. Ne le partagez pas.',
        'pt': 'O arquivo de backup contém apenas o histórico salvo neste aparelho. Não compartilhe com outras pessoas.',
        'vi': 'Tệp sao lưu chỉ chứa dữ liệu được lưu trên máy này. Đừng chia sẻ cho người khác.',
        'id': 'Berkas cadangan hanya berisi data yang tersimpan di perangkat ini. Jangan dibagikan ke orang lain.',
        'hi': 'बैकअप फ़ाइल में केवल इसी फ़ोन में सहेजा गया रिकॉर्ड होता है। इसे दूसरों के साथ साझा न करें।',
        'ar': 'ملف النسخة الاحتياطية يحتوي فقط على السجل المحفوظ في هذا الجهاز. لا تشاركه مع الآخرين.',
    },
    '백업 파일을 내려받았어요': {
        'en': 'Backup file downloaded',
        'ja': 'バックアップファイルを保存しました',
        'zh': '已下载备份文件',
        'es': 'Archivo de copia descargado',
        'de': 'Backup-Datei heruntergeladen',
        'fr': 'Fichier de sauvegarde téléchargé',
        'pt': 'Arquivo de backup baixado',
        'vi': 'Đã tải tệp sao lưu',
        'id': 'Berkas cadangan diunduh',
        'hi': 'बैकअप फ़ाइल डाउनलोड हो गई',
        'ar': 'تم تنزيل ملف النسخة الاحتياطية',
    },
    '백업 파일을 읽을 수 없어요. 이 앱에서 내보낸 .json 파일을 골라 주세요.': {
        'en': 'Can’t read this backup file. Choose a .json file exported from this app.',
        'ja': 'バックアップファイルを読み込めません。このアプリで書き出した .json ファイルを選んでください。',
        'zh': '无法读取备份文件。请选择本应用导出的 .json 文件。',
        'es': 'No se puede leer este archivo. Elige un .json exportado desde esta app.',
        'de': 'Diese Backup-Datei kann nicht gelesen werden. Wähle eine aus dieser App exportierte .json-Datei.',
        'fr': 'Impossible de lire ce fichier. Choisissez un fichier .json exporté depuis cette app.',
        'pt': 'Não foi possível ler este arquivo. Escolha um .json exportado deste app.',
        'vi': 'Không đọc được tệp sao lưu. Hãy chọn tệp .json được xuất từ ứng dụng này.',
        'id': 'Tidak bisa membaca berkas cadangan. Pilih berkas .json yang diekspor dari aplikasi ini.',
        'hi': 'यह बैकअप फ़ाइल पढ़ी नहीं जा सकी। इस ऐप से निर्यात की गई .json फ़ाइल चुनें।',
        'ar': 'تعذّرت قراءة ملف النسخة الاحتياطية. اختر ملف .json تم تصديره من هذا التطبيق.',
    },
    '백업 파일이 너무 커요 (최대 8MB)': {
        'en': 'The backup file is too large (8 MB max)',
        'ja': 'バックアップファイルが大きすぎます（最大8MB）',
        'zh': '备份文件过大（最大 8MB）',
        'es': 'El archivo es demasiado grande (máx. 8 MB)',
        'de': 'Die Backup-Datei ist zu groß (max. 8 MB)',
        'fr': 'Le fichier est trop volumineux (8 Mo max)',
        'pt': 'O arquivo é grande demais (máx. 8 MB)',
        'vi': 'Tệp sao lưu quá lớn (tối đa 8MB)',
        'id': 'Berkas cadangan terlalu besar (maks. 8MB)',
        'hi': 'बैकअप फ़ाइल बहुत बड़ी है (अधिकतम 8MB)',
        'ar': 'ملف النسخة الاحتياطية كبير جدًا (الحد 8MB)',
    },
    '백업 불러오기': {
        'en': 'Load backup',
        'ja': 'バックアップを読み込む',
        'zh': '导入备份',
        'es': 'Cargar copia',
        'de': 'Backup laden',
        'fr': 'Charger la sauvegarde',
        'pt': 'Carregar backup',
        'vi': 'Mở bản sao lưu',
        'id': 'Muat cadangan',
        'hi': 'बैकअप खोलें',
        'ar': 'تحميل النسخة الاحتياطية',
    },
    '이 백업으로 이 기기의 기록을 바꿀까요?': {
        'en': 'Replace this device’s record with this backup?',
        'ja': 'このバックアップでこの端末の記録を置き換えますか？',
        'zh': '要用这份备份替换本机的记录吗？',
        'es': '¿Reemplazar el historial de este dispositivo con esta copia?',
        'de': 'Den Fortschritt dieses Geräts durch dieses Backup ersetzen?',
        'fr': 'Remplacer l’historique de cet appareil par cette sauvegarde ?',
        'pt': 'Substituir o histórico deste aparelho por este backup?',
        'vi': 'Thay dữ liệu trên máy này bằng bản sao lưu này?',
        'id': 'Ganti data di perangkat ini dengan cadangan ini?',
        'hi': 'इस फ़ोन का रिकॉर्ड इस बैकअप से बदलें?',
        'ar': 'هل تستبدل سجل هذا الجهاز بهذه النسخة الاحتياطية؟',
    },
    '지금 이 기기의 기록은 백업 내용으로 바뀝니다. 되돌릴 수 없어요.': {
        'en': 'This device’s current record will be replaced by the backup. This cannot be undone.',
        'ja': 'この端末の現在の記録はバックアップの内容に置き換わります。元に戻せません。',
        'zh': '本机当前记录将变为备份内容，无法撤销。',
        'es': 'El historial actual de este dispositivo se reemplazará por la copia. No se puede deshacer.',
        'de': 'Der aktuelle Fortschritt dieses Geräts wird durch das Backup ersetzt. Das lässt sich nicht rückgängig machen.',
        'fr': 'L’historique actuel de cet appareil sera remplacé par la sauvegarde. Action irréversible.',
        'pt': 'O histórico atual deste aparelho será substituído pelo backup. Isso não pode ser desfeito.',
        'vi': 'Dữ liệu hiện tại trên máy này sẽ bị thay bằng bản sao lưu. Không thể hoàn tác.',
        'id': 'Data saat ini di perangkat ini akan diganti dengan isi cadangan. Tidak bisa dibatalkan.',
        'hi': 'इस फ़ोन का मौजूदा रिकॉर्ड बैकअप से बदल जाएगा। इसे वापस नहीं किया जा सकता।',
        'ar': 'سيُستبدل السجل الحالي لهذا الجهاز بمحتوى النسخة الاحتياطية. لا يمكن التراجع.',
    },
    '이 백업 불러오기': {
        'en': 'Load this backup',
        'ja': 'このバックアップを読み込む',
        'zh': '导入这份备份',
        'es': 'Cargar esta copia',
        'de': 'Dieses Backup laden',
        'fr': 'Charger cette sauvegarde',
        'pt': 'Carregar este backup',
        'vi': 'Mở bản sao lưu này',
        'id': 'Muat cadangan ini',
        'hi': 'यह बैकअप खोलें',
        'ar': 'تحميل هذه النسخة الاحتياطية',
    },
    '백업을 불러왔어요 · 푼 문제 {a} · 수첩 {b}': {
        'en': 'Backup loaded · {a} solved · {b} saved',
        'ja': 'バックアップを読み込みました · 解いた問題 {a} · ノート {b}',
        'zh': '已导入备份 · 已做 {a} 题 · 笔记本 {b}',
        'es': 'Copia cargada · {a} resueltas · cuaderno {b}',
        'de': 'Backup geladen · {a} gelöst · Notizbuch {b}',
        'fr': 'Sauvegarde chargée · {a} résolues · carnet {b}',
        'pt': 'Backup carregado · {a} resolvidas · caderno {b}',
        'vi': 'Đã mở bản sao lưu · {a} câu đã làm · sổ tay {b}',
        'id': 'Cadangan dimuat · {a} dikerjakan · catatan {b}',
        'hi': 'बैकअप खुल गया · {a} हल · नोटबुक {b}',
        'ar': 'تم تحميل النسخة الاحتياطية · {a} محلول · الدفتر {b}',
    },
    '백업 날짜': {
        'en': 'Backup date',
        'ja': 'バックアップ日',
        'zh': '备份日期',
        'es': 'Fecha de la copia',
        'de': 'Backup-Datum',
        'fr': 'Date de sauvegarde',
        'pt': 'Data do backup',
        'vi': 'Ngày sao lưu',
        'id': 'Tanggal cadangan',
        'hi': 'बैकअप की तारीख़',
        'ar': 'تاريخ النسخة الاحتياطية',
    },
    '불러올 백업이 없어요': {
        'en': 'There is no backup to load',
        'ja': '読み込むバックアップがありません',
        'zh': '没有可导入的备份',
        'es': 'No hay ninguna copia para cargar',
        'de': 'Kein Backup zum Laden vorhanden',
        'fr': 'Aucune sauvegarde à charger',
        'pt': 'Não há backup para carregar',
        'vi': 'Không có bản sao lưu để mở',
        'id': 'Tidak ada cadangan untuk dimuat',
        'hi': 'खोलने के लिए कोई बैकअप नहीं है',
        'ar': 'لا توجد نسخة احتياطية للتحميل',
    },
    '백업 파일을 읽지 못했어요': {
        'en': 'Couldn’t read the backup file',
        'ja': 'バックアップファイルを読み込めませんでした',
        'zh': '无法读取备份文件',
        'es': 'No se pudo leer el archivo de copia',
        'de': 'Die Backup-Datei konnte nicht gelesen werden',
        'fr': 'Impossible de lire le fichier de sauvegarde',
        'pt': 'Não foi possível ler o arquivo de backup',
        'vi': 'Không đọc được tệp sao lưu',
        'id': 'Tidak bisa membaca berkas cadangan',
        'hi': 'बैकअप फ़ाइल पढ़ी नहीं जा सकी',
        'ar': 'تعذّرت قراءة ملف النسخة الاحتياطية',
    },
}

# 37일 차 초안에서 썼다가 '포인트 이전'을 약속해 부정확했던 키 — 사전에서 지운다.
OLD_KEYS = [
    '푼 문제·포인트·수첩·오답 노트·출석·티어·내가 낸 문제·영수증을 파일 하나로 내려받아, 다른 기기에서 불러올 수 있어요.',
    '푼 문제 {a} · 포인트 {p}P · 수첩 {b} · 출석 {d}일',
    '백업을 불러왔어요 · 푼 문제 {a} · {p}P',
    '포인트',
]


def main():
    check = '--check' in sys.argv
    bad = 0
    for lang in LANGS:
        p = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        pack = json.load(open(p, encoding='utf-8'))
        d = pack['dict']
        changed = []
        for ok_ in OLD_KEYS:
            if ok_ in d:
                del d[ok_]
                changed.append(ok_)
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
