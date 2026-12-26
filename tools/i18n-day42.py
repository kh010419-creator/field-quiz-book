#!/usr/bin/env python3
"""42일 차(2026-12-26) 언어팩 — 🆘 SOS 화면 한국어 잔재 제거(닉네임·답변 수·하루 한도·채택/답변 단추·안내 토스트)
+ 🗓 복습 날짜 칩 필터(그 날짜 복습만 보기) 문구.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  SOS
  1) '답변 {n}'                 SOS 목록 메타의 답변 수
  2) '답변 {n}개'               SOS 상세의 답변 머리
  3) '답변 대기 {a}건 · 해결 {b}건'  상단 막대 부제
  4) '하루 {n}건'               SOS 글쓰기 폼의 하루 상한
  5) '제목을 5자 이상 적어 주세요. ({n}자)'      길이 검증 토스트
  6) '증상을 20자 이상 적어 주세요. ({n}자)'
  7) '답변을 10자 이상 적어 주세요. ({n}자)'
  8) 'SOS 글은 하루 {n}건까지 올릴 수 있어요. 내일 다시 열립니다.'
  9) '답변은 하루 {n}개까지 남길 수 있어요. 내일 다시 열립니다.'
 10) '베스트 답변으로 채택했어요. {name}님의 해결 순서가 이 글의 답이 됩니다.'
 11) '이 답변 채택'            채택 단추
 12) '답변 남기기'             답변 등록 단추
 13) '데모: 다른 사람 답변 받기 (채택 연습)'  데모 전용 단추
  복습 날짜 필터
 14) '{day} 복습만 보는 중'    필터 줄(오늘 · 내일 · N일 뒤가 {day}로 들어간다 — 언어마다 어순이 달라
                               '{day}'를 뒤에 두는 번역을 쓴다)
 15) '이 날짜에 복습할 문제가 없어요'
  ('전체 보기'·'60 · 최소 5자'·'복습 예정'·'오늘'·'내일'·'{d}일 뒤'·닉네임 사전은 기존 키를 그대로 쓴다.)

자리표시자는 반드시 ASCII 중괄호로 둔다(36일 차 불변식).

사용: python3 tools/i18n-day42.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '답변 {n}': {
        'en': 'Answers: {n}',
        'ja': '回答 {n}',
        'zh': '{n} 个回答',
        'es': 'Respuestas: {n}',
        'de': 'Antworten: {n}',
        'fr': 'Réponses : {n}',
        'pt': 'Respostas: {n}',
        'vi': '{n} câu trả lời',
        'id': '{n} jawaban',
        'hi': '{n} उत्तर',
        'ar': '{n} إجابة',
    },
    '답변 {n}개': {
        'en': 'Answers: {n}',
        'ja': '回答 {n}件',
        'zh': '{n} 个回答',
        'es': 'Respuestas: {n}',
        'de': 'Antworten: {n}',
        'fr': 'Réponses : {n}',
        'pt': 'Respostas: {n}',
        'vi': '{n} câu trả lời',
        'id': '{n} jawaban',
        'hi': '{n} उत्तर',
        'ar': '{n} إجابة',
    },
    '답변 대기 {a}건 · 해결 {b}건': {
        'en': '{a} awaiting answers · {b} solved',
        'ja': '回答待ち {a}件 · 解決済み {b}件',
        'zh': '{a} 条等待回答 · {b} 条已解决',
        'es': '{a} esperando respuesta · {b} resueltas',
        'de': '{a} warten auf Antwort · {b} gelöst',
        'fr': '{a} en attente · {b} résolues',
        'pt': '{a} aguardando resposta · {b} resolvidas',
        'vi': '{a} chờ trả lời · {b} đã giải quyết',
        'id': '{a} menunggu jawaban · {b} selesai',
        'hi': '{a} उत्तर की प्रतीक्षा · {b} हल',
        'ar': '{a} بانتظار إجابة · {b} تم حلها',
    },
    '하루 {n}건': {
        'en': 'up to {n} a day',
        'ja': '1日{n}件まで',
        'zh': '每天 {n} 条',
        'es': 'hasta {n} al día',
        'de': 'bis zu {n} pro Tag',
        'fr': "jusqu'à {n} par jour",
        'pt': 'até {n} por dia',
        'vi': 'tối đa {n} bài mỗi ngày',
        'id': 'maksimal {n} per hari',
        'hi': 'प्रतिदिन {n} तक',
        'ar': 'حتى {n} في اليوم',
    },
    '제목을 5자 이상 적어 주세요. ({n}자)': {
        'en': 'Title needs at least 5 characters. ({n})',
        'ja': 'タイトルは5文字以上で入力してください。({n}文字)',
        'zh': '标题至少写 5 个字。（{n} 字）',
        'es': 'El título necesita al menos 5 caracteres. ({n})',
        'de': 'Der Titel braucht mindestens 5 Zeichen. ({n})',
        'fr': 'Le titre doit faire au moins 5 caractères. ({n})',
        'pt': 'O título precisa de pelo menos 5 caracteres. ({n})',
        'vi': 'Tiêu đề cần ít nhất 5 ký tự. ({n})',
        'id': 'Judul minimal 5 karakter. ({n})',
        'hi': 'शीर्षक कम से कम 5 अक्षर का होना चाहिए। ({n})',
        'ar': 'العنوان يحتاج 5 أحرف على الأقل. ({n})',
    },
    '증상을 20자 이상 적어 주세요. ({n}자)': {
        'en': 'Describe the symptom in at least 20 characters. ({n})',
        'ja': '症状は20文字以上で入力してください。({n}文字)',
        'zh': '症状至少写 20 个字。（{n} 字）',
        'es': 'Describe el síntoma en al menos 20 caracteres. ({n})',
        'de': 'Beschreibe das Symptom mit mindestens 20 Zeichen. ({n})',
        'fr': 'Décrivez le symptôme avec au moins 20 caractères. ({n})',
        'pt': 'Descreva o sintoma com pelo menos 20 caracteres. ({n})',
        'vi': 'Mô tả triệu chứng ít nhất 20 ký tự. ({n})',
        'id': 'Jelaskan gejala minimal 20 karakter. ({n})',
        'hi': 'लक्षण कम से कम 20 अक्षरों में लिखें। ({n})',
        'ar': 'صف العارض بما لا يقل عن 20 حرفًا. ({n})',
    },
    '답변을 10자 이상 적어 주세요. ({n}자)': {
        'en': 'Answer needs at least 10 characters. ({n})',
        'ja': '回答は10文字以上で入力してください。({n}文字)',
        'zh': '回答至少写 10 个字。（{n} 字）',
        'es': 'La respuesta necesita al menos 10 caracteres. ({n})',
        'de': 'Die Antwort braucht mindestens 10 Zeichen. ({n})',
        'fr': 'La réponse doit faire au moins 10 caractères. ({n})',
        'pt': 'A resposta precisa de pelo menos 10 caracteres. ({n})',
        'vi': 'Câu trả lời cần ít nhất 10 ký tự. ({n})',
        'id': 'Jawaban minimal 10 karakter. ({n})',
        'hi': 'उत्तर कम से कम 10 अक्षरों का होना चाहिए। ({n})',
        'ar': 'الإجابة تحتاج 10 أحرف على الأقل. ({n})',
    },
    'SOS 글은 하루 {n}건까지 올릴 수 있어요. 내일 다시 열립니다.': {
        'en': 'You can post up to {n} SOS posts a day. It reopens tomorrow.',
        'ja': 'SOSの投稿は1日{n}件まで。明日また開きます。',
        'zh': 'SOS 帖子每天最多发 {n} 条，明天重新开放。',
        'es': 'Puedes publicar hasta {n} avisos SOS al día. Se reabre mañana.',
        'de': 'Du kannst bis zu {n} SOS-Beiträge pro Tag posten. Morgen geht es wieder.',
        'fr': "Vous pouvez publier jusqu'à {n} messages SOS par jour. Cela rouvre demain.",
        'pt': 'Você pode postar até {n} mensagens SOS por dia. Reabre amanhã.',
        'vi': 'Bạn có thể đăng tối đa {n} bài SOS mỗi ngày. Mở lại vào ngày mai.',
        'id': 'Anda bisa memposting hingga {n} postingan SOS per hari. Dibuka lagi besok.',
        'hi': 'आप प्रतिदिन {n} तक SOS पोस्ट कर सकते हैं। कल फिर खुलेगा।',
        'ar': 'يمكنك نشر {n} رسائل SOS في اليوم على الأكثر. يُفتح مجددًا غدًا.',
    },
    '답변은 하루 {n}개까지 남길 수 있어요. 내일 다시 열립니다.': {
        'en': 'You can post up to {n} answers a day. It reopens tomorrow.',
        'ja': '回答は1日{n}件まで投稿できます。明日また開きます。',
        'zh': '回答每天最多发 {n} 条，明天重新开放。',
        'es': 'Puedes dejar hasta {n} respuestas al día. Se reabre mañana.',
        'de': 'Du kannst bis zu {n} Antworten pro Tag posten. Morgen geht es wieder.',
        'fr': "Vous pouvez laisser jusqu'à {n} réponses par jour. Cela rouvre demain.",
        'pt': 'Você pode deixar até {n} respostas por dia. Reabre amanhã.',
        'vi': 'Bạn có thể để lại tối đa {n} câu trả lời mỗi ngày. Mở lại vào ngày mai.',
        'id': 'Anda bisa meninggalkan hingga {n} jawaban per hari. Dibuka lagi besok.',
        'hi': 'आप प्रतिदिन {n} तक उत्तर दे सकते हैं। कल फिर खुलेगा।',
        'ar': 'يمكنك ترك {n} إجابات في اليوم على الأكثر. يُفتح مجددًا غدًا.',
    },
    '베스트 답변으로 채택했어요. {name}님의 해결 순서가 이 글의 답이 됩니다.': {
        'en': 'Accepted as the best answer. The steps by {name} become the answer on this post.',
        'ja': 'ベストアンサーに採用しました。{name}さんの解決手順がこの投稿の答えになります。',
        'zh': '已采纳为最佳答案。{name} 的解决步骤将成为本帖的答案。',
        'es': 'Aceptada como mejor respuesta. Los pasos de {name} serán la respuesta de este post.',
        'de': 'Als beste Antwort akzeptiert. Die Schritte von {name} werden zur Antwort dieses Beitrags.',
        'fr': 'Acceptée comme meilleure réponse. Les étapes de {name} deviennent la réponse de ce message.',
        'pt': 'Aceita como melhor resposta. Os passos de {name} viram a resposta deste post.',
        'vi': 'Đã chấp nhận làm câu trả lời hay nhất. Các bước của {name} sẽ là đáp án của bài này.',
        'id': 'Diterima sebagai jawaban terbaik. Langkah {name} menjadi jawaban di postingan ini.',
        'hi': 'सर्वोत्तम उत्तर के रूप में स्वीकार किया। {name} के चरण इस पोस्ट का उत्तर बनेंगे।',
        'ar': 'تم قبوله كأفضل إجابة. خطوات {name} ستصبح إجابة هذا المنشور.',
    },
    '이 답변 채택': {
        'en': 'Accept this answer',
        'ja': 'この回答を採用',
        'zh': '采纳这个回答',
        'es': 'Aceptar esta respuesta',
        'de': 'Diese Antwort akzeptieren',
        'fr': 'Accepter cette réponse',
        'pt': 'Aceitar esta resposta',
        'vi': 'Chấp nhận câu trả lời này',
        'id': 'Terima jawaban ini',
        'hi': 'यह उत्तर स्वीकारें',
        'ar': 'اقبل هذه الإجابة',
    },
    '답변 남기기': {
        'en': 'Post answer',
        'ja': '回答を投稿',
        'zh': '发布回答',
        'es': 'Publicar respuesta',
        'de': 'Antwort posten',
        'fr': 'Publier la réponse',
        'pt': 'Postar resposta',
        'vi': 'Đăng câu trả lời',
        'id': 'Kirim jawaban',
        'hi': 'उत्तर पोस्ट करें',
        'ar': 'انشر الإجابة',
    },
    '데모: 다른 사람 답변 받기 (채택 연습)': {
        'en': 'Demo: get an answer from someone else (accept practice)',
        'ja': 'デモ: 他の人の回答を受け取る（採用の練習）',
        'zh': '演示：收到别人的回答（练习采纳）',
        'es': 'Demo: recibir la respuesta de otra persona (práctica de aceptar)',
        'de': 'Demo: Antwort von jemand anderem erhalten (Akzeptieren üben)',
        'fr': "Démo : recevoir la réponse de quelqu'un d'autre (entraînement à l'acceptation)",
        'pt': 'Demo: receber a resposta de outra pessoa (prática de aceitar)',
        'vi': 'Bản demo: nhận câu trả lời từ người khác (luyện chấp nhận)',
        'id': 'Demo: dapatkan jawaban dari orang lain (latihan menerima)',
        'hi': 'डेमो: किसी और से जवाब पाएँ (स्वीकार करने का अभ्यास)',
        'ar': 'تجربة: استلم إجابة من شخص آخر (تدرب على القبول)',
    },
    '{day} 복습만 보는 중': {
        'en': 'Reviews only · {day}',
        'ja': '復習のみ · {day}',
        'zh': '只看复习 · {day}',
        'es': 'Solo repasos · {day}',
        'de': 'Nur Wiederholungen · {day}',
        'fr': 'Révisions seulement · {day}',
        'pt': 'Só revisões · {day}',
        'vi': 'Chỉ ôn tập · {day}',
        'id': 'Hanya ulangan · {day}',
        'hi': 'केवल दोहराव · {day}',
        'ar': 'مراجعات فقط · {day}',
    },
    '이 날짜에 복습할 문제가 없어요': {
        'en': 'No reviews left for this day',
        'ja': 'この日の復習は残っていません',
        'zh': '这一天没有要复习的题了',
        'es': 'No quedan repasos para este día',
        'de': 'Für diesen Tag sind keine Wiederholungen mehr übrig',
        'fr': 'Plus de révisions pour ce jour',
        'pt': 'Não há mais revisões para este dia',
        'vi': 'Không còn bài ôn tập nào cho ngày này',
        'id': 'Tidak ada ulangan tersisa untuk tanggal ini',
        'hi': 'इस दिन के लिए कोई दोहराव नहीं बचा',
        'ar': 'لا توجد مراجعات متبقية لهذا اليوم',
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
            print('%-3s 미반영 %d개: %s' % (lang, len(changed), changed[:3]))
            continue
        with open(p, 'w', encoding='utf-8') as f:
            json.dump(pack, f, ensure_ascii=False, separators=(',', ':'))
        print('%-3s %d개 반영: %s' % (lang, len(changed), ', '.join(changed[:3])))
    if check:
        return 1 if bad else 0
    print('완료 — %d개 언어' % len(LANGS))
    return 0


if __name__ == '__main__':
    sys.exit(main())
