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
    # 아랍어는 자리표시자 {a}·{n}의 라틴 글자까지 아랍 문자로 바꿔 버린다 → 숫자 틀은 고정한다
    '{n}건 · 합계 {a}원': {'ar': '{n} · الإجمالي ₩{a}'},
    '합계 {a}원 · {n}건': {'ar': 'الإجمالي ₩{a} · {n}'},
    # '소장(collection)'을 'Erhebung(수집/징수)'·'collecte'로 옮긴 오역을 바로잡는다
    '소장·열람권은 지금 이 기기(브라우저)에만 저장돼요. 기기를 바꾸거나 인터넷 기록을 지우면 풀릴 수 있으니, 영수증을 캡처해 두세요.': {
        'de': 'Sammlung und Pässe werden nur auf diesem Gerät (Browser) gespeichert. Bei einem Gerätewechsel oder wenn Sie Browserdaten löschen, können sie verloren gehen – bewahren Sie deshalb eine Kopie dieses Belegs auf.',
        'fr': "La collection et les laissez-passer sont enregistrés uniquement sur cet appareil (navigateur). Un changement d'appareil ou l'effacement des données de navigation peut les faire perdre : gardez une copie de ce reçu.",
        'ar': 'يتم حفظ المجموعة والتصاريح على هذا الجهاز (المتصفح) فقط. قد يؤدي تبديل الجهاز أو مسح بيانات التصفح إلى فقدانها، لذا احتفظ بنسخة من هذا الإيصال.',
    },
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
    # 🎁 500P → 1시간 열람권 교환 (2026-12-09) — 기계번역이 '{a}P'의 P를 아랍·힌디 문자로 바꾸거나
    # '포인트로 열람권'을 '시험 합격'으로 옮겼다. 자리표시자는 라틴 문자 그대로 고정한다.
    '포인트로 열람권': {
        'ja': 'ポイントでパス', 'zh': '积分换通行证', 'es': 'Pases con puntos',
        'de': 'Pässe mit Punkten', 'fr': 'Pass avec des points', 'pt': 'Passes com pontos',
        'vi': 'Đổi điểm lấy vé', 'id': 'Tukar poin jadi tiket', 'hi': 'पॉइंट से पास',
        'ar': 'تصاريح بالنقاط'},
    '{a}P → 1시간': {
        'ja': '{a}P → 1時間', 'zh': '{a}P → 1小时', 'es': '{a}P → 1 hora',
        'de': '{a}P → 1 Stunde', 'fr': '{a}P → 1 heure', 'pt': '{a}P → 1 hora',
        'vi': '{a}P → 1 giờ', 'id': '{a}P → 1 jam', 'hi': '{a}P → 1 घंटा',
        'ar': '{a}P → ساعة واحدة'},
    '긴급 열람권 · 1시간': {
        'ja': 'クイックアクセス · 1時間', 'zh': '快速通行证 · 1小时', 'es': 'Pase de acceso rápido · 1 hora',
        'de': 'Schnellzugangspass · 1 Stunde', 'fr': 'Pass accès rapide · 1 heure',
        'pt': 'Passe de acesso rápido · 1 hora', 'vi': 'Vé truy cập nhanh · 1 giờ',
        'id': 'Tiket akses cepat · 1 jam', 'hi': 'त्वरित पहुँच पास · 1 घंटा',
        'ar': 'تصريح وصول سريع · ساعة واحدة'},
    '{a}P를 쓰면 잠긴 심화 챕터 하나를 1시간 열람합니다.': {
        'ja': '{a}Pを使うと、ロックされた深掘りチャプター1つを1時間閲覧できます。',
        'zh': '使用 {a}P 可解锁一个锁定的深入章节，为期 1 小时。',
        'es': 'Con {a}P abres un capítulo detallado bloqueado durante 1 hora.',
        'de': 'Mit {a}P öffnest du ein gesperrtes Vertiefungskapitel für 1 Stunde.',
        'fr': 'Avec {a}P, ouvrez un chapitre approfondi verrouillé pendant 1 heure.',
        'pt': 'Com {a}P você abre um capítulo aprofundado bloqueado por 1 hora.',
        'vi': 'Dùng {a}P để mở một chương chuyên sâu đang khóa trong 1 giờ.',
        'id': 'Pakai {a}P untuk membuka satu bab mendalam yang terkunci selama 1 jam.',
        'hi': '{a}P से एक बंद गहन अध्याय 1 घंटे के लिए खुलता है।',
        'ar': 'بـ {a}P تفتح فصلاً متعمقاً مغلقاً لمدة ساعة واحدة.'},
    '보유 {a}P': {
        'ja': '所持 {a}P', 'zh': '持有 {a}P', 'es': 'Tienes {a}P', 'de': 'Bestand: {a}P',
        'fr': 'Solde : {a}P', 'pt': 'Você tem {a}P', 'vi': 'Bạn có {a}P', 'id': 'Poin kamu {a}P',
        'hi': 'आपके पास {a}P', 'ar': 'لديك {a}P'},
    '{a}P 더 모으면 교환 가능': {
        'ja': 'あと{a}Pで交換できます', 'zh': '再攒 {a}P 即可兑换', 'es': 'Te faltan {a}P para canjear',
        'de': 'Noch {a}P bis zum Umtausch', 'fr': 'Encore {a}P pour échanger',
        'pt': 'Faltam {a}P para trocar', 'vi': 'Còn {a}P nữa để đổi', 'id': 'Kurang {a}P lagi untuk tukar',
        'hi': '{a}P और जुटाएँ तो बदल सकते हैं', 'ar': 'تحتاج {a}P إضافية للتبديل'},
    '지금 교환할 수 있어요': {
        'ja': '今すぐ交換できます', 'zh': '现在可以兑换', 'es': 'Ya puedes canjear', 'de': 'Jetzt umtauschbar',
        'fr': 'Vous pouvez échanger', 'pt': 'Você já pode trocar', 'vi': 'Bạn có thể đổi ngay',
        'id': 'Bisa ditukar sekarang', 'hi': 'अब बदल सकते हैं', 'ar': 'يمكنك التبديل الآن'},
    '{a}P로 1시간 열람권 교환': {
        'ja': '{a}Pで1時間パスと交換', 'zh': '用 {a}P 兑换 1 小时通行证',
        'es': 'Canjear {a}P por un pase de 1 hora', 'de': '{a}P gegen einen 1-Stunden-Pass tauschen',
        'fr': 'Échanger {a}P contre un pass d’1 heure', 'pt': 'Trocar {a}P por um passe de 1 hora',
        'vi': 'Đổi {a}P lấy vé 1 giờ', 'id': 'Tukar {a}P dengan tiket 1 jam',
        'hi': '{a}P से 1 घंटे का पास लें', 'ar': 'بدّل {a}P بتصريح ساعة واحدة'},
    '긴급 열람은 99회까지 보관할 수 있어요 · 먼저 사용해 주세요': {
        'ja': 'クイックアクセスは99回まで保管できます · 先に1回使ってください',
        'zh': '快速通行证最多可存 99 次 · 请先用一次',
        'es': 'Puedes guardar hasta 99 accesos rápidos · usa uno primero',
        'de': 'Bis zu 99 Schnellzugriffe möglich · nutze zuerst einen',
        'fr': 'Jusqu’à 99 accès rapides · utilisez-en un d’abord',
        'pt': 'Você pode guardar até 99 acessos rápidos · use um primeiro',
        'vi': 'Chỉ giữ được tối đa 99 lượt · hãy dùng một lượt trước',
        'id': 'Maksimal 99 akses cepat · pakai satu dulu',
        'hi': 'अधिकतम 99 त्वरित पास रख सकते हैं · पहले एक इस्तेमाल करें',
        'ar': 'يمكنك الاحتفاظ بـ 99 تصريحاً كحد أقصى · استخدم واحداً أولاً'},
    '남은 긴급 열람 {n}회': {
        'ja': '残りクイックアクセス {n}回', 'zh': '剩余快速通行证 {n}次',
        'es': 'Accesos rápidos restantes: {n}', 'de': 'Schnellzugriffe übrig: {n}',
        'fr': 'Accès rapides restants : {n}', 'pt': 'Acessos rápidos restantes: {n}',
        'vi': 'Lượt truy cập nhanh còn lại: {n}', 'id': 'Akses cepat tersisa: {n}',
        'hi': 'शेष त्वरित पास: {n}', 'ar': 'التصاريح السريعة المتبقية: {n}'},
    '포인트 교환 {n}회': {
        'ja': 'ポイント交換 {n}回', 'zh': '积分兑换 {n}次', 'es': 'Canjes con puntos: {n}',
        'de': 'Umtausch mit Punkten: {n}', 'fr': 'Échanges avec des points : {n}',
        'pt': 'Trocas com pontos: {n}', 'vi': 'Đã đổi bằng điểm: {n}', 'id': 'Tukar dengan poin: {n}',
        'hi': 'पॉइंट से बदला: {n}', 'ar': 'التبديل بالنقاط: {n}'},
    '마지막 교환 {d}': {
        'ja': '最後の交換 {d}', 'zh': '最近兑换 {d}', 'es': 'Último canje {d}',
        'de': 'Letzter Umtausch {d}', 'fr': 'Dernier échange {d}', 'pt': 'Última troca {d}',
        'vi': 'Lần đổi gần nhất {d}', 'id': 'Tukar terakhir {d}', 'hi': 'पिछला बदलाव {d}',
        'ar': 'آخر تبديل {d}'},
    '포인트로 받은 열람권은 소장판 차액(현금 결제)에서 빠지지 않아요.': {
        'ja': 'ポイントで受け取ったパスは、コレクション版の差額（現金決済）から差し引かれません。',
        'zh': '用积分获得的通行证不会抵扣收藏版的差额（现金支付）。',
        'es': 'El pase obtenido con puntos no se descuenta del precio de la versión completa (pago en efectivo).',
        'de': 'Ein mit Punkten erhaltener Pass wird nicht vom Differenzbetrag der Gesamtausgabe (Barzahlung) abgezogen.',
        'fr': 'Le pass obtenu avec des points n’est pas déduit du prix de la version complète (paiement en espèces).',
        'pt': 'O passe obtido com pontos não é descontado do valor da versão completa (pagamento em dinheiro).',
        'vi': 'Vé nhận bằng điểm không được trừ vào phần chênh lệch của bản đầy đủ (thanh toán tiền mặt).',
        'id': 'Tiket dari poin tidak dipotongkan dari selisih versi lengkap (bayar tunai).',
        'hi': 'पॉइंट से मिला पास फुल कलेक्शन के अंतर (नकद भुगतान) से नहीं घटता।',
        'ar': 'التصريح المكتسب بالنقاط لا يُخصم من فرق النسخة الكاملة (المدفوع نقداً).'},
    '포인트가 부족해요 · {a}P 더 모아 주세요': {
        'ja': 'ポイントが足りません · あと{a}P必要です', 'zh': '积分不足 · 还需 {a}P',
        'es': 'Faltan puntos · te faltan {a}P', 'de': 'Zu wenig Punkte · noch {a}P nötig',
        'fr': 'Points insuffisants · il manque {a}P', 'pt': 'Pontos insuficientes · faltam {a}P',
        'vi': 'Không đủ điểm · còn thiếu {a}P', 'id': 'Poin kurang · kurang {a}P',
        'hi': 'पॉइंट कम हैं · {a}P और चाहिए', 'ar': 'النقاط غير كافية · تحتاج {a}P'},
    '{a}P로 1시간 열람권 1장을 받았어요 · 남은 {n}회': {
        'ja': '{a}Pで1時間パスを1枚受け取りました · 残り{n}回',
        'zh': '已用 {a}P 换到 1 张 1 小时通行证 · 剩余 {n} 次',
        'es': 'Canjeaste {a}P por 1 pase de 1 hora · quedan {n}',
        'de': '{a}P gegen 1 1-Stunden-Pass getauscht · noch {n}',
        'fr': '1 pass d’1 heure obtenu pour {a}P · {n} restant(s)',
        'pt': 'Você trocou {a}P por 1 passe de 1 hora · restam {n}',
        'vi': 'Đã đổi {a}P lấy 1 vé 1 giờ · còn {n} lượt',
        'id': 'Dapat 1 tiket 1 jam dengan {a}P · sisa {n}',
        'hi': '{a}P से 1 घंटे का 1 पास मिला · {n} शेष',
        'ar': 'حصلت على تصريح ساعة واحدة مقابل {a}P · المتبقي {n}'},
    '긴급 열람권 1시간 교환 · {a}P': {
        'ja': '1時間パス交換 · {a}P', 'zh': '兑换 1 小时通行证 · {a}P',
        'es': 'Canje de pase de 1 hora · {a}P', 'de': '1-Stunden-Pass getauscht · {a}P',
        'fr': 'Échange pass 1 heure · {a}P', 'pt': 'Troca de passe de 1 hora · {a}P',
        'vi': 'Đổi vé 1 giờ · {a}P', 'id': 'Tukar tiket 1 jam · {a}P',
        'hi': '1 घंटे का पास बदला · {a}P', 'ar': 'تبديل تصريح ساعة · {a}P'},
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
