#!/usr/bin/env python3
"""기계번역이 뜻을 놓친 개별 문구 수정 표.

ROOM_FIX[(방 id, 항목)][언어] = 문구   — 분야 카드에 바로 보이는 줄
WORD_FIX[한국어 원문][언어] = 문구     — 사전(dict) 값
"""

ROOM_FIX = {
    ('logistics', 'desc'): {
        'ja': '積載・動線・安全', 'zh': '装载·动线·安全', 'es': 'Carga, flujo, seguridad',
        'de': 'Verladung, Wegeführung, Sicherheit', 'fr': 'Chargement, circulation, sécurité',
        'pt': 'Carga, fluxo, segurança', 'vi': 'Xếp hàng, luồng di chuyển, an toàn',
        'id': 'Pemuatan, alur, keselamatan', 'hi': 'लोडिंग, मार्ग, सुरक्षा', 'ar': 'تحميل، مسارات، سلامة',
    },
    ('auto', 'desc'): {
        'ja': '診断・消耗品・電装', 'zh': '诊断·易损件·电器', 'es': 'Diagnóstico, consumibles, electricidad',
        'de': 'Diagnose, Verschleißteile, Elektrik', 'fr': "Diagnostic, pièces d'usure, électricité",
        'pt': 'Diagnóstico, peças de desgaste, elétrica', 'vi': 'Chẩn đoán, phụ tùng hao mòn, điện xe',
        'id': 'Diagnosa, suku cadang, kelistrikan', 'hi': 'निदान, घिसे पुर्जे, इलेक्ट्रिकल',
        'ar': 'تشخيص، قطع استهلاكية، كهرباء',
    },
}

WORD_FIX = {
    '알림 닫기': {'ja': '閉じる', 'zh': '关闭', 'es': 'Cerrar', 'de': 'Schließen', 'fr': 'Fermer',
              'pt': 'Fechar', 'vi': 'Đóng', 'id': 'Tutup', 'hi': 'बंद करें', 'ar': 'إغلاق'},
    '실력 티어': {'ja': '実力ティア', 'zh': '实力段位', 'es': 'Nivel de habilidad', 'de': 'Könnensstufe',
              'fr': 'Niveau de compétence', 'pt': 'Nível de habilidade', 'vi': 'Hạng kỹ năng',
              'id': 'Tingkat kemampuan', 'hi': 'कौशल स्तर', 'ar': 'مستوى المهارة'},
    '배치고사': {'ja': '腕試しテスト', 'zh': '定级测试', 'es': 'Prueba de nivel', 'de': 'Einstufungstest',
             'fr': 'Test de niveau', 'pt': 'Teste de nivelamento', 'vi': 'Bài kiểm tra xếp hạng',
             'id': 'Tes penempatan', 'hi': 'स्तर परीक्षण', 'ar': 'اختبار تحديد المستوى'},
    '전부 풀림': {'ja': '全解放', 'zh': '全部解锁', 'es': 'Todo desbloqueado', 'de': 'Alles frei',
             'fr': 'Tout débloqué', 'pt': 'Tudo liberado', 'vi': 'Đã mở hết', 'id': 'Semua terbuka',
             'hi': 'सब खुला', 'ar': 'الكل مفتوح'},
    '관리자 열기 / Admin': dict.fromkeys(['ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar'], 'Admin'),
    '내 수첩': {'ja': 'マイノート', 'zh': '我的笔记', 'es': 'Mi cuaderno', 'de': 'Mein Notizbuch',
             'fr': 'Mon carnet', 'pt': 'Meu caderno', 'vi': 'Sổ tay của tôi', 'id': 'Catatan saya',
             'hi': 'मेरा नोटबुक', 'ar': 'دفتر ملاحظاتي'},
    '무료 방': {'ja': '無料ルーム', 'zh': '免费房间', 'es': 'Sala gratis', 'de': 'Gratisraum',
             'fr': 'Salle gratuite', 'pt': 'Sala grátis', 'vi': 'Phòng miễn phí', 'id': 'Ruang gratis',
             'hi': 'मुफ़्त कमरा', 'ar': 'غرفة مجانية'},
}


def room_fix(lang, rid, field, fallback):
    row = ROOM_FIX.get((rid, field))
    if row and lang in row:
        return row[lang]
    return fallback


def word_fix(lang, ko, fallback):
    row = WORD_FIX.get(ko)
    if row and lang in row:
        return row[lang]
    return fallback
