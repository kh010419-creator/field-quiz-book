#!/usr/bin/env python3
"""31일 차(2026-12-15) 언어팩 — 오늘의 5문제 '구성 보기 + 다른 문제로 바꾸기' 문구 7개.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '오늘의 문제는 이 분야에서 나와요'            (분야 칩 줄 aria-label)
  2) '다른 {n}문제'                               (바꾸기 버튼)
  3) '새 {n}문제로 바뀌었어요 · 오늘은 더 바꿀 수 없어요'
  4) '이미 푼 문제가 있어 세트를 바꾸지 않았어요'
  5) '오늘은 이미 바꿨어요 · 내일 다시 바꿀 수 있어요'
  6) '한 문제 더 풀기'                            (완주 결과 시트)
  7) '오늘은 새 세트를 만들 문제가 없어요 · 랜덤 공부로 이어갈게요'

{n} 자리표시자는 반드시 ASCII 중괄호로 둔다(아랍어에서 자리표시자를 아랍 문자로
바꿔 버린 사고가 28일 차에 있었다).

사용: python3 tools/i18n-day31.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '오늘의 문제는 이 분야에서 나와요': {
        'en': "Today's questions come from these fields",
        'ja': '今日の問題はこの分野から出ます',
        'zh': '今天的题目来自这些领域',
        'es': 'Las preguntas de hoy salen de estos campos',
        'de': 'Die heutigen Fragen kommen aus diesen Bereichen',
        'fr': 'Les questions du jour viennent de ces domaines',
        'pt': 'As perguntas de hoje vêm destas áreas',
        'vi': 'Câu hỏi hôm nay đến từ các lĩnh vực này',
        'id': 'Soal hari ini berasal dari bidang ini',
        'hi': 'आज के प्रश्न इन क्षेत्रों से हैं',
        'ar': 'أسئلة اليوم من هذه المجالات',
    },
    '다른 {n}문제': {
        'en': 'Another {n} questions',
        'ja': '別の{n}問にする',
        'zh': '换{n}道题',
        'es': 'Otras {n} preguntas',
        'de': 'Andere {n} Fragen',
        'fr': 'D’autres {n} questions',
        'pt': 'Outras {n} perguntas',
        'vi': '{n} câu khác',
        'id': '{n} soal lain',
        'hi': 'दूसरे {n} प्रश्न',
        'ar': '{n} أسئلة أخرى',
    },
    '새 {n}문제로 바뀌었어요 · 오늘은 더 바꿀 수 없어요': {
        'en': 'Switched to {n} new questions · one swap a day',
        'ja': '新しい{n}問に変わりました · 変更は1日1回までです',
        'zh': '已换成{n}道新题 · 每天只能更换一次',
        'es': 'Cambiado a {n} preguntas nuevas · solo un cambio al día',
        'de': 'Auf {n} neue Fragen gewechselt · einmal pro Tag möglich',
        'fr': 'Passé à {n} nouvelles questions · un changement par jour',
        'pt': 'Trocado por {n} perguntas novas · só uma troca por dia',
        'vi': 'Đã đổi sang {n} câu mới · mỗi ngày đổi một lần',
        'id': 'Diganti ke {n} soal baru · sekali sehari',
        'hi': '{n} नए प्रश्नों पर आ गया · दिन में एक बार ही बदल सकते हैं',
        'ar': 'تم التبديل إلى {n} أسئلة جديدة · التبديل مرة واحدة في اليوم',
    },
    '이미 푼 문제가 있어 세트를 바꾸지 않았어요': {
        'en': 'You already answered some — the set stays as it is',
        'ja': 'すでに解いた問題があるため、セットはそのままです',
        'zh': '已经有答过的题，题目组保持不变',
        'es': 'Ya respondiste algunas · el set se queda como está',
        'de': 'Du hast schon Fragen beantwortet · das Set bleibt',
        'fr': 'Vous avez déjà répondu à certaines · le set reste inchangé',
        'pt': 'Você já respondeu algumas · o conjunto fica como está',
        'vi': 'Bạn đã trả lời một số câu · bộ câu hỏi giữ nguyên',
        'id': 'Kamu sudah menjawab sebagian · set tetap sama',
        'hi': 'आप कुछ प्रश्न हल कर चुके हैं · सेट वैसा ही रहेगा',
        'ar': 'أجبت عن بعض الأسئلة · ستبقى المجموعة كما هي',
    },
    '오늘은 이미 바꿨어요 · 내일 다시 바꿀 수 있어요': {
        'en': 'Already swapped today · you can swap again tomorrow',
        'ja': '今日はもう変えました · 明日また変えられます',
        'zh': '今天已经换过了 · 明天可以再换',
        'es': 'Ya lo cambiaste hoy · podrás cambiarlo mañana',
        'de': 'Heute schon gewechselt · morgen wieder möglich',
        'fr': 'Déjà changé aujourd’hui · de nouveau demain',
        'pt': 'Já trocou hoje · pode trocar de novo amanhã',
        'vi': 'Hôm nay đã đổi rồi · mai có thể đổi lại',
        'id': 'Hari ini sudah diganti · besok bisa lagi',
        'hi': 'आज पहले ही बदल लिया · कल फिर बदल सकते हैं',
        'ar': 'تم التبديل اليوم بالفعل · يمكنك التبديل غدًا',
    },
    '한 문제 더 풀기': {
        'en': 'Answer one more',
        'ja': 'もう1問解く',
        'zh': '再答一题',
        'es': 'Responder una más',
        'de': 'Noch eine Frage',
        'fr': 'Une question de plus',
        'pt': 'Responder mais uma',
        'vi': 'Làm thêm một câu',
        'id': 'Jawab satu lagi',
        'hi': 'एक और प्रश्न हल करें',
        'ar': 'أجب عن سؤال آخر',
    },
    '오늘은 새 세트를 만들 문제가 없어요 · 랜덤 공부로 이어갈게요': {
        'en': 'No questions left for a new set today · carrying on with random study',
        'ja': '今日は新しいセットを作れる問題がありません · ランダム学習に進みます',
        'zh': '今天没有可组成新题组的题目 · 转到随机学习',
        'es': 'Hoy no quedan preguntas para un set nuevo · seguimos con el estudio aleatorio',
        'de': 'Heute keine Fragen für ein neues Set · weiter mit Zufallslernen',
        'fr': 'Plus de questions pour un nouveau set · on continue en étude aléatoire',
        'pt': 'Não há perguntas para um novo conjunto hoje · seguindo com o estudo aleatório',
        'vi': 'Hôm nay không còn câu để tạo bộ mới · chuyển sang học ngẫu nhiên',
        'id': 'Tidak ada soal untuk set baru hari ini · lanjut ke belajar acak',
        'hi': 'आज नए सेट के लिए प्रश्न नहीं हैं · यादृच्छिक अध्ययन पर चलते हैं',
        'ar': 'لا توجد أسئلة لإنشاء مجموعة جديدة اليوم · ننتقل إلى الدراسة العشوائية',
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
