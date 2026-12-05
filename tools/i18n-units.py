#!/usr/bin/env python3
"""언어별 숫자·단위 규칙 표 (UI 규칙 치환값).

app.js 는 "12문제 남음" 같은 문장을 규칙(regex)으로 조각조각 바꾼다. 그 치환값을
기계번역에 맡기면 "$1 uses" 같은 자리표시자와 단위가 엉키므로, 숫자·단위가 붙는
규칙만 여기서 언어별로 직접 정한다. 나머지 규칙은 자리표시자를 보호해 번역한다.

키는 i18n/en/ui.json rules 의 정규식 원문 그대로다.
"""
import re

UNIT = {
    'ja': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1勝 $2敗', r'(\d[\d,]*)\s*승': '$1勝', r'(\d[\d,]*)\s*패': '$1敗',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1人', r'(\d[\d,]*)\s*건': '$1件',
        r'(\d[\d,]*)\s*회': '$1回', r'(\d[\d,]*)\s*초': '$1秒', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1時間', r'(\d[\d,]*)\s*일': '$1日',
        r'(\d[\d,]*)\s*분(?!야)': '$1分', r'(\d[\d,]*)\s*장': '$1',
        r'째': '日目', r'장비': '装備', r'로봇 셀': 'ロボットセル', r'문제': '問', r'문항': '問',
        r'심화': '深掘り', r'미해결': '未解決', r'무료': '無料', r'정답': '正解', r'방어': '防御',
        r'해금': '解放', r'오늘': '今日', r'맞짱': '対戦',
    },
    'zh': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1胜 $2负', r'(\d[\d,]*)\s*승': '$1胜', r'(\d[\d,]*)\s*패': '$1负',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1人', r'(\d[\d,]*)\s*건': '$1件',
        r'(\d[\d,]*)\s*회': '$1次', r'(\d[\d,]*)\s*초': '$1秒', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1小时', r'(\d[\d,]*)\s*일': '$1天',
        r'(\d[\d,]*)\s*분(?!야)': '$1分钟', r'(\d[\d,]*)\s*장': '$1',
        r'째': '天', r'장비': '装备', r'로봇 셀': '机器人单元', r'문제': '题', r'문항': '题',
        r'심화': '深入', r'미해결': '未解决', r'무료': '免费', r'정답': '正确', r'방어': '防守',
        r'해금': '解锁', r'오늘': '今天', r'맞짱': '对战',
    },
    'es': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1G $2P', r'(\d[\d,]*)\s*승': '$1G', r'(\d[\d,]*)\s*패': '$1P',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1', r'(\d[\d,]*)\s*건': '$1',
        r'(\d[\d,]*)\s*회': '$1 usos', r'(\d[\d,]*)\s*초': '$1 s', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1 h', r'(\d[\d,]*)\s*일': '$1 días',
        r'(\d[\d,]*)\s*분(?!야)': '$1 min', r'(\d[\d,]*)\s*장': '$1',
        r'째': 'º', r'장비': 'equipo', r'로봇 셀': 'celda robot', r'문제': ' preguntas', r'문항': ' preguntas',
        r'심화': 'a fondo', r'미해결': 'sin resolver', r'무료': 'gratis', r'정답': 'correctas',
        r'방어': 'defensas', r'해금': 'desbloqueado', r'오늘': 'Hoy', r'맞짱': 'duelos',
    },
    'de': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1S $2N', r'(\d[\d,]*)\s*승': '$1S', r'(\d[\d,]*)\s*패': '$1N',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1', r'(\d[\d,]*)\s*건': '$1',
        r'(\d[\d,]*)\s*회': '$1×', r'(\d[\d,]*)\s*초': '$1 s', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1 Std.', r'(\d[\d,]*)\s*일': '$1 Tage',
        r'(\d[\d,]*)\s*분(?!야)': '$1 Min.', r'(\d[\d,]*)\s*장': '$1',
        r'째': '.', r'장비': 'Ausrüstung', r'로봇 셀': 'Roboterzelle', r'문제': ' Fragen', r'문항': ' Fragen',
        r'심화': 'vertieft', r'미해결': 'ungelöst', r'무료': 'gratis', r'정답': 'richtig',
        r'방어': 'Verteidigungen', r'해금': 'freigeschaltet', r'오늘': 'Heute', r'맞짱': 'Duelle',
    },
    'fr': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1V $2D', r'(\d[\d,]*)\s*승': '$1V', r'(\d[\d,]*)\s*패': '$1D',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1', r'(\d[\d,]*)\s*건': '$1',
        r'(\d[\d,]*)\s*회': '$1 fois', r'(\d[\d,]*)\s*초': '$1 s', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1 h', r'(\d[\d,]*)\s*일': '$1 j',
        r'(\d[\d,]*)\s*분(?!야)': '$1 min', r'(\d[\d,]*)\s*장': '$1',
        r'째': 'e', r'장비': 'équipement', r'로봇 셀': 'cellule robot', r'문제': ' questions', r'문항': ' questions',
        r'심화': 'approfondi', r'미해결': 'non résolu', r'무료': 'gratuit', r'정답': 'bonnes',
        r'방어': 'défenses', r'해금': 'débloqué', r'오늘': "Aujourd'hui", r'맞짱': 'duels',
    },
    'pt': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1V $2D', r'(\d[\d,]*)\s*승': '$1V', r'(\d[\d,]*)\s*패': '$1D',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1', r'(\d[\d,]*)\s*건': '$1',
        r'(\d[\d,]*)\s*회': '$1 usos', r'(\d[\d,]*)\s*초': '$1 s', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1 h', r'(\d[\d,]*)\s*일': '$1 dias',
        r'(\d[\d,]*)\s*분(?!야)': '$1 min', r'(\d[\d,]*)\s*장': '$1',
        r'째': 'º', r'장비': 'equipamento', r'로봇 셀': 'célula robot', r'문제': ' perguntas', r'문항': ' perguntas',
        r'심화': 'aprofundado', r'미해결': 'não resolvido', r'무료': 'grátis', r'정답': 'certas',
        r'방어': 'defesas', r'해금': 'desbloqueado', r'오늘': 'Hoje', r'맞짱': 'duelos',
    },
    'vi': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1T $2B', r'(\d[\d,]*)\s*승': '$1T', r'(\d[\d,]*)\s*패': '$1B',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1', r'(\d[\d,]*)\s*건': '$1',
        r'(\d[\d,]*)\s*회': '$1 lần', r'(\d[\d,]*)\s*초': '$1 giây', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1 giờ', r'(\d[\d,]*)\s*일': '$1 ngày',
        r'(\d[\d,]*)\s*분(?!야)': '$1 phút', r'(\d[\d,]*)\s*장': '$1',
        r'째': ' thứ', r'장비': 'thiết bị', r'로봇 셀': 'buồng robot', r'문제': ' câu hỏi', r'문항': ' câu hỏi',
        r'심화': 'chuyên sâu', r'미해결': 'chưa giải', r'무료': 'miễn phí', r'정답': 'đúng',
        r'방어': 'phòng thủ', r'해금': 'đã mở', r'오늘': 'Hôm nay', r'맞짱': 'đối kháng',
    },
    'id': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1M $2K', r'(\d[\d,]*)\s*승': '$1M', r'(\d[\d,]*)\s*패': '$1K',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1', r'(\d[\d,]*)\s*건': '$1',
        r'(\d[\d,]*)\s*회': '$1×', r'(\d[\d,]*)\s*초': '$1 dtk', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1 jam', r'(\d[\d,]*)\s*일': '$1 hari',
        r'(\d[\d,]*)\s*분(?!야)': '$1 mnt', r'(\d[\d,]*)\s*장': '$1',
        r'째': ' ke-', r'장비': 'peralatan', r'로봇 셀': 'sel robot', r'문제': ' soal', r'문항': ' soal',
        r'심화': 'mendalam', r'미해결': 'belum terpecahkan', r'무료': 'gratis', r'정답': 'benar',
        r'방어': 'pertahanan', r'해금': 'terbuka', r'오늘': 'Hari ini', r'맞짱': 'duel',
    },
    'hi': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1जीत $2हार', r'(\d[\d,]*)\s*승': '$1जीत', r'(\d[\d,]*)\s*패': '$1हार',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1', r'(\d[\d,]*)\s*건': '$1',
        r'(\d[\d,]*)\s*회': '$1 बार', r'(\d[\d,]*)\s*초': '$1 से', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1 घं', r'(\d[\d,]*)\s*일': '$1 दिन',
        r'(\d[\d,]*)\s*분(?!야)': '$1 मिनट', r'(\d[\d,]*)\s*장': '$1',
        r'째': 'वाँ', r'장비': 'उपकरण', r'로봇 셀': 'रोबोट सेल', r'문제': ' प्रश्न', r'문항': ' प्रश्न',
        r'심화': 'गहन', r'미해결': 'अनसुलझा', r'무료': 'मुफ़्त', r'정답': 'सही',
        r'방어': 'बचाव', r'해금': 'अनलॉक', r'오늘': 'आज', r'맞짱': 'मुकाबला',
    },
    'ar': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1ف $2خ', r'(\d[\d,]*)\s*승': '$1ف', r'(\d[\d,]*)\s*패': '$1خ',
        r'(\d[\d,]*)\s*종': '$1', r'(\d[\d,]*)\s*명': '$1', r'(\d[\d,]*)\s*건': '$1',
        r'(\d[\d,]*)\s*회': '$1 مرات', r'(\d[\d,]*)\s*초': '$1 ث', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1 س', r'(\d[\d,]*)\s*일': '$1 يوم',
        r'(\d[\d,]*)\s*분(?!야)': '$1 د', r'(\d[\d,]*)\s*장': '$1',
        r'째': '', r'장비': 'معدات', r'로봇 셀': 'خلية روبوت', r'문제': ' أسئلة', r'문항': ' أسئلة',
        r'심화': 'متقدم', r'미해결': 'غير محلول', r'무료': 'مجاني', r'정답': 'صحيحة',
        r'방어': 'دفاعات', r'해금': 'مفتوح', r'오늘': 'اليوم', r'맞짱': 'مبارزات',
    },
    'en': {
        r'(\d[\d,]*)\s*승 (\d[\d,]*)\s*패': '$1W $2L', r'(\d[\d,]*)\s*승': '$1W', r'(\d[\d,]*)\s*패': '$1L',
        r'(\d[\d,]*)\s*회': '$1 uses', r'(\d[\d,]*)\s*초': '$1 s', r'(\d[\d,]*)\s*원': '₩$1',
        r'(\d[\d,]*)\s*P': '$1P', r'(\d[\d,]*)\s*시간': '$1 h', r'(\d[\d,]*)\s*일': '$1 days',
        r'(\d[\d,]*)\s*분(?!야)': '$1 min', r'째': ' in', r'장비': 'gear', r'로봇 셀': 'Robot cell',
        r'문제': '\u00a0questions', r'문항': '\u00a0questions', r'심화': 'deep', r'미해결': 'unsolved',
        r'무료': 'free', r'정답': 'correct', r'방어': 'defences', r'해금': 'unlocked', r'오늘': 'Today', r'맞짱': 'duels',
    },
}

# 사전(dict) 값 중 기계번역이 뜻을 잘못 잡는 핵심 용어 — 언어별로 직접 지정한다.
GLOSSARY = {
    '크로옹': dict.fromkeys(['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar'], 'Kroong'),
    '정답': {'ja': '正解', 'zh': '正确答案', 'es': 'Respuesta correcta', 'de': 'Richtige Antwort',
            'fr': 'Bonne réponse', 'pt': 'Resposta correta', 'vi': 'Đáp án đúng', 'id': 'Jawaban benar',
            'hi': 'सही उत्तर', 'ar': 'الإجابة الصحيحة'},
    '오답': {'ja': '不正解', 'zh': '错误答案', 'es': 'Respuesta incorrecta', 'de': 'Falsche Antwort',
            'fr': 'Mauvaise réponse', 'pt': 'Resposta errada', 'vi': 'Đáp án sai', 'id': 'Jawaban salah',
            'hi': 'गलत उत्तर', 'ar': 'إجابة خاطئة'},
    '해설': {'ja': '解説', 'zh': '解析', 'es': 'Explicación', 'de': 'Erklärung', 'fr': 'Explication',
            'pt': 'Explicação', 'vi': 'Giải thích', 'id': 'Penjelasan', 'hi': 'व्याख्या', 'ar': 'الشرح'},
    '출금 신청': {'ja': '出金申請', 'zh': '提现申请', 'es': 'Solicitar retiro', 'de': 'Auszahlung beantragen',
              'fr': 'Demander un retrait', 'pt': 'Solicitar saque', 'vi': 'Yêu cầu rút tiền',
              'id': 'Ajukan penarikan', 'hi': 'निकासी अनुरोध', 'ar': 'طلب سحب'},
    '심화 챕터': {'ja': '深掘りチャプター', 'zh': '深入章节', 'es': 'Capítulo avanzado', 'de': 'Vertiefungskapitel',
              'fr': 'Chapitre approfondi', 'pt': 'Capítulo avançado', 'vi': 'Chương chuyên sâu',
              'id': 'Bab mendalam', 'hi': 'गहन अध्याय', 'ar': 'الفصل المتقدم'},
}

# 첫 화면에 바로 보이는 문구 — 기계번역이 뜻을 놓치는 것만 직접 지정한다.
GLOSSARY.update({
    '아는 사람만 아는 것,': {'ja': '現場を知る人だけが知っていること、', 'zh': '只有内行人知道的事，',
        'es': 'Lo que solo saben los que están en planta,', 'de': 'Was nur Praktiker wissen,',
        'fr': 'Ce que seuls les habitués savent,', 'pt': 'O que só quem está na planta sabe,',
        'vi': 'Điều chỉ người trong nghề biết,', 'id': 'Yang hanya diketahui orang lapangan,',
        'hi': 'जो सिर्फ़ मैदानी लोग जानते हैं,', 'ar': 'ما يعرفه أهل الميدان فقط،'},
    '10초 안에 꺼내 보세요': {'ja': '10秒で引き出してください', 'zh': '10秒内拿出来',
        'es': 'sácalo en 10 segundos', 'de': 'in 10 Sekunden abrufen', 'fr': 'sortez-le en 10 secondes',
        'pt': 'mostre em 10 segundos', 'vi': 'lấy ra trong 10 giây', 'id': 'keluarkan dalam 10 detik',
        'hi': '10 सेकंड में निकालें', 'ar': 'استخرجها في 10 ثوانٍ'},
    '전부 풀림': {'ja': '全解放', 'zh': '全部解锁', 'es': 'Todo desbloqueado', 'de': 'Alles frei',
        'fr': 'Tout débloqué', 'pt': 'Tudo liberado', 'vi': 'Đã mở hết', 'id': 'Semua terbuka',
        'hi': 'सब खुला', 'ar': 'الكل مفتوح'},
    '현장 실무 지식 · 실시간 편찬': {'ja': '現場実務知識・リアルタイム編纂', 'zh': '现场实务知识 · 实时编纂',
        'es': 'Conocimiento de planta · compilado en vivo', 'de': 'Praxiswissen · live zusammengestellt',
        'fr': 'Savoir de terrain · compilé en direct', 'pt': 'Conhecimento de campo · compilado ao vivo',
        'vi': 'Kiến thức hiện trường · biên soạn trực tiếp', 'id': 'Pengetahuan lapangan · disusun langsung',
        'hi': 'फ़ील्ड ज्ञान · लाइव संकलन', 'ar': 'معرفة ميدانية · تُجمَّع مباشرة'},
})


def rule_for(lang, rx, fallback):
    return UNIT.get(lang, {}).get(rx, fallback)


def gloss_for(lang, ko, fallback):
    row = GLOSSARY.get(ko)
    if row and lang in row:
        return row[lang]
    return fallback


if __name__ == '__main__':
    for lg, tbl in UNIT.items():
        print(lg, len(tbl), 'rules')
