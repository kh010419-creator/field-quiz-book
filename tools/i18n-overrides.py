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
    '마지막 갱신 {d}': {'ja': '最終更新 {d}', 'zh': '最后更新 {d}', 'es': 'Última actualización {d}',
                     'de': 'Zuletzt aktualisiert {d}', 'fr': 'Dernière mise à jour {d}',
                     'pt': 'Última atualização {d}', 'vi': 'Cập nhật lần cuối {d}',
                     'id': 'Terakhir diperbarui {d}', 'hi': 'अंतिम अद्यतन {d}', 'ar': 'آخر تحديث {d}'},
    # 책 표지·목차 한 줄 (숫자가 문장 안에 들어가는 틀 — {n}{d}{state} 자리표시자는 그대로 둔다)
    '현장 엔지니어·주방장·전기기사가 직접 남긴 {n}문항': {
        'ja': '現場エンジニア・シェフ・電気技師が寄せた {n}問', 'zh': '现场工程师、厨师、电工留下的 {n} 道题',
        'es': 'Preguntas de ingenieros, cocineros y electricistas: {n}',
        'de': 'Fragen von Technikern, Köchen und Elektrikern: {n}',
        'fr': 'Questions de techniciens, chefs et électriciens : {n}',
        'pt': 'Perguntas de engenheiros, cozinheiros e eletricistas: {n}',
        'vi': 'Câu hỏi từ kỹ sư hiện trường, đầu bếp và thợ điện: {n}',
        'id': 'Pertanyaan dari teknisi lapangan, koki, dan teknisi listrik: {n}',
        'hi': 'फील्ड इंजीनियर, शेफ और इलेक्ट्रीशियन के {n} प्रश्न',
        'ar': 'أسئلة من مهندسي الميدان والطهاة والفنيين: {n}'},
    '{n}문항 + 심화 {d} · {state}': {
        'ja': '{n}問 + 深掘り {d} · {state}', 'zh': '{n} 题 + 深入 {d} · {state}',
        'es': '{n} preguntas + {d} a fondo · {state}', 'de': '{n} Fragen + {d} vertieft · {state}',
        'fr': '{n} questions + {d} approfondies · {state}', 'pt': '{n} perguntas + {d} aprofundadas · {state}',
        'vi': '{n} câu hỏi + {d} chuyên sâu · {state}', 'id': '{n} pertanyaan + {d} mendalam · {state}',
        'hi': '{n} प्रश्न + {d} गहन · {state}', 'ar': '{n} سؤال + {d} متقدم · {state}'},
    '{n}문항 · {state}': {
        'ja': '{n}問 · {state}', 'zh': '{n} 题 · {state}', 'es': '{n} preguntas · {state}',
        'de': '{n} Fragen · {state}', 'fr': '{n} questions · {state}', 'pt': '{n} perguntas · {state}',
        'vi': '{n} câu hỏi · {state}', 'id': '{n} pertanyaan · {state}', 'hi': '{n} प्रश्न · {state}',
        'ar': '{n} سؤال · {state}'},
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
