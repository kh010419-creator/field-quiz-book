#!/usr/bin/env python3
"""43일 차(2026-12-27) 언어팩 — 출제(add) 폼의 길이·한도 검증 토스트, 사진 첨부 토스트,
그리고 📈 분야별 내 진도(푼 문제 / 전체) 문구.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  출제 폼 검증
  1) '질문이 너무 짧아요. 10자 이상으로 적어 주세요. ({n}자)'   — 42일 차에 발견한 en 한국어 잔재
  2) '오늘 출제 한도({n}문제)를 다 채웠어요. 내일 다시 가능합니다.' — 결합 문자열이라 규칙이 '오늘 출제'만 바꿔
                                                                'Posted today 한도(3 questions)…'로 깨지던 문장
  현장 사진
  3) '사진을 첨부했어요 · {n}KB'                                 — 숫자 KB가 붙어 사전의 '사진을 첨부했어요 ·'와 빗나감
  7) '{n}KB · 자동 축소됨'                                       — 사진 미리보기 메타(라이브 검수에서 발견 — '1KB · 자동 축소됨')
  8) '사진 빼기'                                                 — 사진 미리보기 삭제 단추(사전에 키가 없었음)
  분야별 내 진도
  4) '내 진도 {a} / {b}'                                         — 홈 분야별 방 카드(푼 문제가 1개 이상일 때만)
  5) '내 진도 {a} / {b} · {p}%'                                  — 분야 상세 히어로
  출제 폼 글자 수 안내
  6) '{n}자 · 최소 10자'                                         — '<span id=qLen>0</span>자 · 최소 10자' 로 숫자와 접미사를
                                                                쪼개 두어 en '8characters', ja '8文字数', ar '8الشخصيات'
                                                                처럼 붙어 나오던 카운터를 문장 틀로 바꾼다

출제 폼 라벨 번역 바로잡기(FIX — 기계번역이 뜻을 잘못 옮긴 값만)
  - '분야'   zh 场地→领域 · de Feld→Bereich · fr Champ→Domaine · pt Campo→Área · vi Cánh đồng→Lĩnh vực · hi मैदान→क्षेत्र
             (앱 규칙 'N개 분야'가 쓰는 말과 같은 낱말로 맞춘다)
  - '실전 해설'  zh 字段解释→实战解析 · fr Explication du champ→Explication de terrain
  - '한 줄 홍보' zh 一线促销→一行宣传 · es 소문자→Promoción de una línea · vi Khuyến mãi một dòng→Giới thiệu một dòng
             · ar الترويج لخط واحد→ترويج من سطر واحد
  - '오른쪽 ‘정답’을 눌러 지정'  ja 修正→正解 · es Corregir→Respuesta correcta · de Korrekt→Richtige Antwort
             · fr Corriger→Bonne réponse · pt Correto→Resposta correta · vi Đúng→Đáp án đúng · id Benar→Jawaban benar
             · hi सही→सही उत्तर · ar صحيح→الإجابة الصحيحة · zh 正确→正确答案  (바로 옆 단추 '정답' 번역과 같은 말로)
  - '📷 현장 사진' vi Ảnh trang web→Ảnh hiện trường · fr 📷Photo→📷 Photo
  - '현장 사진 첨부' vi Ảnh trang web→Ảnh hiện trường
  - '예: 보고대 고정에 쓰는 앵커는 무엇인가?'  fr luminaire→support · vi Mỏ neo→Bu lông neo · id Jangkar→Baut jangkar
             · es artefacto→soporte · pt base de fixação→base de um suporte
  - '왜 그런지, 현장에서 어떻게 확인하는지 적어 주세요.'  vi trên trang web→tại hiện trường · es Explique→Explica
  - '1차 자동 검수 기준'  zh 首次通过自动检查→首轮自动检查标准 · ar تمرير الشيكات…→معايير الفحص التلقائي الأولي
             · hi प्रथम-पास…→पहले चरण की स्वचालित जाँच के मानदंड

자리표시자는 반드시 ASCII 중괄호로 둔다(36일 차 불변식). {a}{b}{p}{n}은 키에 있는 것만 쓴다.

사용: python3 tools/i18n-day43.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '질문이 너무 짧아요. 10자 이상으로 적어 주세요. ({n}자)': {
        'en': 'The question is too short. Use at least 10 characters. ({n})',
        'ja': '質問が短すぎます。10文字以上で入力してください。（{n}文字）',
        'zh': '问题太短了。请至少写 10 个字。（{n} 字）',
        'es': 'La pregunta es demasiado corta. Escribe al menos 10 caracteres. ({n})',
        'de': 'Die Frage ist zu kurz. Schreibe mindestens 10 Zeichen. ({n})',
        'fr': 'La question est trop courte. Saisissez au moins 10 caractères. ({n})',
        'pt': 'A pergunta é curta demais. Escreva pelo menos 10 caracteres. ({n})',
        'vi': 'Câu hỏi quá ngắn. Hãy viết ít nhất 10 ký tự. ({n})',
        'id': 'Pertanyaan terlalu pendek. Tulis minimal 10 karakter. ({n})',
        'hi': 'प्रश्न बहुत छोटा है। कम से कम 10 अक्षर लिखें। ({n})',
        'ar': 'السؤال قصير جدًا. اكتب 10 أحرف على الأقل. ({n})',
    },
    '오늘 출제 한도({n}문제)를 다 채웠어요. 내일 다시 가능합니다.': {
        'en': "You have used today's posting limit ({n} questions). You can post again tomorrow.",
        'ja': '今日の出題上限（{n}問）に達しました。明日また出題できます。',
        'zh': '今天的出题上限（{n} 题）已用完，明天可以再来。',
        'es': 'Has alcanzado el límite de publicación de hoy ({n} preguntas). Podrás volver mañana.',
        'de': 'Du hast das heutige Fragelimit ({n} Fragen) erreicht. Morgen geht es wieder.',
        'fr': 'Vous avez atteint la limite de publication du jour ({n} questions). Vous pourrez réessayer demain.',
        'pt': 'Você atingiu o limite de perguntas de hoje ({n} perguntas). Pode voltar amanhã.',
        'vi': 'Bạn đã đạt giới hạn đăng câu hỏi hôm nay ({n} câu). Ngày mai có thể đăng tiếp.',
        'id': 'Kamu sudah mencapai batas bertanya hari ini ({n} pertanyaan). Bisa lagi besok.',
        'hi': 'आज की प्रश्न सीमा ({n} प्रश्न) पूरी हो गई। कल फिर कर सकते हैं।',
        'ar': 'لقد استنفدت حد النشر اليومي ({n} أسئلة). يمكنك المحاولة غدًا.',
    },
    '사진을 첨부했어요 · {n}KB': {
        'en': 'Photo attached · {n}KB',
        'ja': '写真を添付しました · {n}KB',
        'zh': '已附上照片 · {n}KB',
        'es': 'Foto adjuntada · {n}KB',
        'de': 'Foto angehängt · {n}KB',
        'fr': 'Photo jointe · {n}KB',
        'pt': 'Foto anexada · {n}KB',
        'vi': 'Đã đính kèm ảnh · {n}KB',
        'id': 'Foto dilampirkan · {n}KB',
        'hi': 'फ़ोटो जोड़ी गई · {n}KB',
        'ar': 'تم إرفاق الصورة · {n}KB',
    },
    '내 진도 {a} / {b}': {
        'en': 'My progress {a} / {b}',
        'ja': '進捗 {a} / {b}',
        'zh': '我的进度 {a} / {b}',
        'es': 'Mi progreso {a} / {b}',
        'de': 'Mein Fortschritt {a} / {b}',
        'fr': 'Ma progression {a} / {b}',
        'pt': 'Meu progresso {a} / {b}',
        'vi': 'Tiến độ của tôi {a} / {b}',
        'id': 'Progres saya {a} / {b}',
        'hi': 'मेरी प्रगति {a} / {b}',
        'ar': 'تقدّمي {a} / {b}',
    },
    '내 진도 {a} / {b} · {p}%': {
        'en': 'My progress {a} / {b} · {p}%',
        'ja': '進捗 {a} / {b} · {p}%',
        'zh': '我的进度 {a} / {b} · {p}%',
        'es': 'Mi progreso {a} / {b} · {p}%',
        'de': 'Mein Fortschritt {a} / {b} · {p}%',
        'fr': 'Ma progression {a} / {b} · {p}%',
        'pt': 'Meu progresso {a} / {b} · {p}%',
        'vi': 'Tiến độ của tôi {a} / {b} · {p}%',
        'id': 'Progres saya {a} / {b} · {p}%',
        'hi': 'मेरी प्रगति {a} / {b} · {p}%',
        'ar': 'تقدّمي {a} / {b} · {p}%',
    },
    '{n}자 · 최소 10자': {
        'en': '{n} characters · 10 minimum',
        'ja': '{n}文字 · 最小10文字',
        'zh': '{n} 个字符 · 最少 10 个',
        'es': '{n} caracteres · mínimo 10',
        'de': '{n} Zeichen · mindestens 10',
        'fr': '{n} caractères · 10 minimum',
        'pt': '{n} caracteres · mínimo 10',
        'vi': '{n} ký tự · tối thiểu 10',
        'id': '{n} karakter · minimal 10',
        'hi': '{n} अक्षर · न्यूनतम 10',
        'ar': '{n} حرف · 10 كحد أدنى',
    },
    '{n}KB · 자동 축소됨': {
        'en': '{n}KB · auto-compressed',
        'ja': '{n}KB · 自動圧縮',
        'zh': '{n}KB · 已自动压缩',
        'es': '{n}KB · comprimido automáticamente',
        'de': '{n}KB · automatisch komprimiert',
        'fr': '{n} Ko · compressé automatiquement',
        'pt': '{n}KB · compactado automaticamente',
        'vi': '{n}KB · tự động nén',
        'id': '{n}KB · dikompresi otomatis',
        'hi': '{n}KB · स्वतः संपीड़ित',
        'ar': '{n}KB · مضغوط تلقائيًا',
    },
    '사진 빼기': {
        'en': 'Remove photo',
        'ja': '写真を外す',
        'zh': '移除照片',
        'es': 'Quitar foto',
        'de': 'Foto entfernen',
        'fr': 'Retirer la photo',
        'pt': 'Remover foto',
        'vi': 'Bỏ ảnh',
        'id': 'Hapus foto',
        'hi': 'फ़ोटो हटाएँ',
        'ar': 'إزالة الصورة',
    },
}

# 출제 폼 라벨 번역 바로잡기 — (언어, 키) → 자연스러운 값
FIX = {
    ('zh', '분야'): '领域',
    ('de', '분야'): 'Bereich',
    ('fr', '분야'): 'Domaine',
    ('pt', '분야'): 'Área',
    ('vi', '분야'): 'Lĩnh vực',
    ('hi', '분야'): 'क्षेत्र',
    ('zh', '실전 해설'): '实战解析',
    ('fr', '실전 해설'): 'Explication de terrain',
    ('zh', '한 줄 홍보'): '一行宣传',
    ('es', '한 줄 홍보'): 'Promoción de una línea',
    ('vi', '한 줄 홍보'): 'Giới thiệu một dòng',
    ('ar', '한 줄 홍보'): 'ترويج من سطر واحد',
    ('ja', '오른쪽 ‘정답’을 눌러 지정'): '右側の「正解」をタップして指定',
    ('zh', '오른쪽 ‘정답’을 눌러 지정'): '点击右侧的“正确答案”进行标记',
    ('es', '오른쪽 ‘정답’을 눌러 지정'): 'Toca «Respuesta correcta» a la derecha para marcarla.',
    ('de', '오른쪽 ‘정답’을 눌러 지정'): 'Tippen Sie rechts auf „Richtige Antwort“, um es zu markieren.',
    ('fr', '오른쪽 ‘정답’을 눌러 지정'): 'Appuyez sur « Bonne réponse » à droite pour le marquer.',
    ('pt', '오른쪽 ‘정답’을 눌러 지정'): 'Toque em “Resposta correta” à direita para marcá-la.',
    ('vi', '오른쪽 ‘정답’을 눌러 지정'): 'Nhấn vào “Đáp án đúng” ở bên phải để đánh dấu.',
    ('id', '오른쪽 ‘정답’을 눌러 지정'): 'Ketuk “Jawaban benar” di sebelah kanan untuk menandainya.',
    ('hi', '오른쪽 ‘정답’을 눌러 지정'): 'दाईं ओर "सही उत्तर" पर टैप करके चिह्नित करें।',
    ('ar', '오른쪽 ‘정답’을 눌러 지정'): 'اضغط على "الإجابة الصحيحة" على اليمين لوضع العلامة.',
    ('vi', '📷 현장 사진'): '📷 Ảnh hiện trường',
    ('fr', '📷 현장 사진'): '📷 Photo du site',
    ('vi', '현장 사진 첨부'): 'Đính kèm ảnh hiện trường',
    ('fr', '예: 보고대 고정에 쓰는 앵커는 무엇인가?'): "par ex. Quelle ancre est utilisée pour fixer la base d'un support ?",
    ('vi', '예: 보고대 고정에 쓰는 앵커는 무엇인가?'): 'Ví dụ: Bu lông neo nào được dùng để cố định đế gá?',
    ('id', '예: 보고대 고정에 쓰는 앵커는 무엇인가?'): 'misalnya Baut jangkar apa yang digunakan untuk memasang dudukan fixture?',
    ('es', '예: 보고대 고정에 쓰는 앵커는 무엇인가?'): 'p.ej. ¿Qué anclaje se utiliza para fijar la base de un soporte?',
    ('pt', '예: 보고대 고정에 쓰는 앵커는 무엇인가?'): 'por exemplo Qual âncora é usada para fixar a base de um suporte?',
    ('vi', '왜 그런지, 현장에서 어떻게 확인하는지 적어 주세요.'): 'Giải thích lý do và cách bạn kiểm tra tại hiện trường.',
    ('es', '왜 그런지, 현장에서 어떻게 확인하는지 적어 주세요.'): 'Explica por qué y cómo lo compruebas en el sitio.',
    ('zh', '1차 자동 검수 기준'): '首轮自动检查标准',
    ('ar', '1차 자동 검수 기준'): 'معايير الفحص التلقائي الأولي',
    ('hi', '1차 자동 검수 기준'): 'पहले चरण की स्वचालित जाँच के मानदंड',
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
        for (lg, key), want in FIX.items():
            if lg == lang and d.get(key) != want:
                d[key] = want
                changed.append(key)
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
