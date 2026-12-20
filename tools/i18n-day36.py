#!/usr/bin/env python3
"""36일 차(2026-12-20) 언어팩 — '다시 풀기'(오늘의 세트 틀린 문제 · 수첩 찜한 문제) 문구 15개.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '틀린 문제만 다시 풀기 ({n}개)'      오늘의 5문제 완주 결과 시트 버튼
  2) '다시 풀기 {i}/{n}'                  다시 풀기 질문 카드 상단 위치
  3) '지금 한 번 더 풀어 보는 연습이에요. 적립은 없고, 틀리면 오답 노트에 담겨 내일 다시 나와요.'
  4) '10초 안에 다시 고르면 돼요'         다시 풀기 타이머 안내
  5) '정답·해설은 그대로 · 포인트 적립 없음'
  6) '다시 맞혔어요'
  7) '다시 맞혔어요 · 내일 복습에서 한 번 더 확인해요'
  8) '내일 복습에서 한 번 더 확인해요'
  9) '아직이에요. 해설을 보고 한 번 더 풀어 보세요'
 10) '해설을 보고 한 번 더 풀어 보세요'
 11) '다시 도전'
 12) '다시 풀기 마치기'
 13) '다시 풀기를 마쳤어요'
 14) '지금 다시 풀 수 있는 틀린 문제가 없어요'
 15) '지금은 이 문제를 다시 풀 수 없어요'
 16) '답을 고르면 돼요'                 다시 풀기 하단 버튼('답을 고르면 적립' 대신)
 17) '오늘의 {n}문제 보너스는 이미 지급됐어요.'  서버가 '오늘 이미 지급'을 돌려줄 때 토스트
     (기존에는 '오늘의 ' + 5 + '문제 보너스는…' 문자열 붙이기라 다른 언어에서 규칙이 조각만 바꿔
      아랍어 화면에 아랍어+한국어가 섞여 보였습니다 — 36일 차 라이브 검수에서 발견)

자리표시자는 반드시 ASCII 중괄호로 둔다.

사용: python3 tools/i18n-day36.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '틀린 문제만 다시 풀기 ({n}개)': {
        'en': 'Retry the wrong ones ({n})',
        'ja': '間違えた問題だけ解き直す（{n}問）',
        'zh': '只重做答错的题（{n} 道）',
        'es': 'Reintentar solo las falladas ({n})',
        'de': 'Nur die falschen noch einmal ({n})',
        'fr': 'Refaire seulement les ratées ({n})',
        'pt': 'Refazer só as erradas ({n})',
        'vi': 'Làm lại chỉ câu sai ({n})',
        'id': 'Ulangi hanya yang salah ({n})',
        'hi': 'सिर्फ़ ग़लत सवाल दोबारा करें ({n})',
        'ar': 'إعادة حل الأسئلة الخاطئة فقط ({n})',
    },
    '다시 풀기 {i}/{n}': {
        'en': 'Retry {i}/{n}',
        'ja': '解き直し {i}/{n}',
        'zh': '重做 {i}/{n}',
        'es': 'Reintento {i}/{n}',
        'de': 'Nochmal {i}/{n}',
        'fr': 'Reprise {i}/{n}',
        'pt': 'Refazer {i}/{n}',
        'vi': 'Làm lại {i}/{n}',
        'id': 'Ulangi {i}/{n}',
        'hi': 'दोबारा {i}/{n}',
        'ar': 'إعادة الحل {i}/{n}',
    },
    '지금 한 번 더 풀어 보는 연습이에요. 적립은 없고, 틀리면 오답 노트에 담겨 내일 다시 나와요.': {
        'en': 'A quick practice run. No points are added, and a miss goes into your miss notes for tomorrow.',
        'ja': '今もう一度解く練習です。ポイント付与はなく、間違えると明日の復習に加わります。',
        'zh': '现在再练一遍。不发放积分，答错会加入明天的错题复习。',
        'es': 'Es una práctica rápida. No suma puntos y, si fallas, la pregunta vuelve mañana en tus notas de errores.',
        'de': 'Eine kurze Übungsrunde. Es gibt keine Punkte, und ein Fehler landet in deinen Fehlernotizen für morgen.',
        'fr': 'C’est un simple entraînement. Aucun point n’est ajouté, et une erreur rejoint vos notes d’erreurs pour demain.',
        'pt': 'É só uma prática rápida. Não soma pontos e, se errar, a questão volta amanhã nas suas anotações de erros.',
        'vi': 'Đây chỉ là một lượt luyện nhanh. Không cộng điểm, và nếu sai, câu sẽ vào sổ câu sai để ôn lại vào ngày mai.',
        'id': 'Ini latihan singkat. Tidak ada poin, dan jika salah, soal masuk catatan salah untuk besok.',
        'hi': 'यह बस एक तेज़ अभ्यास है। कोई अंक नहीं जुड़ता, और ग़लत होने पर सवाल कल के लिए ग़लत नोट्स में चला जाता है।',
        'ar': 'هذا تدريب سريع فقط. لا تُضاف نقاط، وإن أخطأت ينتقل السؤال إلى ملاحظات الأخطاء للغد.',
    },
    '10초 안에 다시 고르면 돼요': {
        'en': 'Pick again within 10 s',
        'ja': '10秒以内にもう一度選べます',
        'zh': '10 秒内再选一次即可',
        'es': 'Elige otra vez en 10 s',
        'de': 'Wähle innerhalb von 10 s noch einmal',
        'fr': 'Choisissez encore en 10 s',
        'pt': 'Escolha de novo em 10 s',
        'vi': 'Chọn lại trong 10 giây',
        'id': 'Pilih lagi dalam 10 detik',
        'hi': '10 सेकंड में दोबारा चुनें',
        'ar': 'اختر مرة أخرى خلال 10 ثوانٍ',
    },
    '정답·해설은 그대로 · 포인트 적립 없음': {
        'en': 'Answer and explanation as usual · no points added',
        'ja': '正解・解説はそのまま · ポイント付与なし',
        'zh': '答案·解析照常显示 · 不发放积分',
        'es': 'Respuesta y explicación igual que siempre · sin puntos',
        'de': 'Antwort und Erklärung wie gewohnt · keine Punkte',
        'fr': 'Réponse et explication comme d’habitude · aucun point',
        'pt': 'Resposta e explicação como sempre · sem pontos',
        'vi': 'Đáp án và giải thích như thường · không cộng điểm',
        'id': 'Jawaban dan penjelasan seperti biasa · tanpa poin',
        'hi': 'उत्तर और व्याख्या पहले जैसे · कोई अंक नहीं',
        'ar': 'الإجابة والشرح كما هو · بلا نقاط',
    },
    '다시 맞혔어요': {
        'en': 'Correct this time',
        'ja': '今度は正解',
        'zh': '这次答对了',
        'es': 'Esta vez acertaste',
        'de': 'Diesmal richtig',
        'fr': 'Bonne réponse cette fois',
        'pt': 'Agora acertou',
        'vi': 'Lần này đã đúng',
        'id': 'Kali ini benar',
        'hi': 'इस बार सही',
        'ar': 'إجابة صحيحة هذه المرة',
    },
    '다시 맞혔어요 · 내일 복습에서 한 번 더 확인해요': {
        'en': 'Correct this time · you will check it again tomorrow in review',
        'ja': '今度は正解 · 明日の復習でもう一度確認します',
        'zh': '这次答对了 · 明天复习时再确认一次',
        'es': 'Esta vez acertaste · lo repasarás otra vez mañana',
        'de': 'Diesmal richtig · morgen in der Wiederholung prüfst du sie noch einmal',
        'fr': 'Bonne réponse cette fois · vous la revérifierez demain en révision',
        'pt': 'Agora acertou · você confere de novo amanhã na revisão',
        'vi': 'Lần này đã đúng · ngày mai ôn tập sẽ kiểm tra lại một lần nữa',
        'id': 'Kali ini benar · besok kamu cek lagi saat ulangan',
        'hi': 'इस बार सही · कल दोहराव में इसे फिर जाँचेंगे',
        'ar': 'إجابة صحيحة هذه المرة · ستراجعها مرة أخرى غدًا',
    },
    '내일 복습에서 한 번 더 확인해요': {
        'en': 'You will check it again tomorrow in review',
        'ja': '明日の復習でもう一度確認します',
        'zh': '明天复习时再确认一次',
        'es': 'Lo repasarás una vez más mañana',
        'de': 'Morgen in der Wiederholung prüfst du sie noch einmal',
        'fr': 'Vous la revérifierez demain en révision',
        'pt': 'Você confere de novo amanhã na revisão',
        'vi': 'Ngày mai ôn tập sẽ kiểm tra lại một lần nữa',
        'id': 'Besok kamu cek lagi saat ulangan',
        'hi': 'कल दोहराव में इसे एक बार और जाँचेंगे',
        'ar': 'ستراجعها مرة أخرى غدًا في المراجعة',
    },
    '아직이에요. 해설을 보고 한 번 더 풀어 보세요': {
        'en': 'Not quite. Read the explanation and try once more',
        'ja': 'まだです。解説を見てもう一度解いてみましょう',
        'zh': '还不对。看解析后再做一次',
        'es': 'Casi. Lee la explicación e inténtalo una vez más',
        'de': 'Noch nicht. Lies die Erklärung und versuche es noch einmal',
        'fr': 'Pas tout à fait. Lisez l’explication et réessayez encore une fois',
        'pt': 'Quase. Leia a explicação e tente mais uma vez',
        'vi': 'Chưa đúng. Đọc giải thích rồi thử làm lại một lần nữa',
        'id': 'Belum tepat. Baca penjelasan lalu coba sekali lagi',
        'hi': 'अभी नहीं। व्याख्या पढ़कर एक बार और कोशिश करें',
        'ar': 'ليس بعد. اقرأ الشرح وحاول مرة أخرى',
    },
    '해설을 보고 한 번 더 풀어 보세요': {
        'en': 'Read the explanation and try once more',
        'ja': '解説を見てもう一度解いてみましょう',
        'zh': '看解析后再做一次',
        'es': 'Lee la explicación e inténtalo una vez más',
        'de': 'Lies die Erklärung und versuche es noch einmal',
        'fr': 'Lisez l’explication et réessayez encore une fois',
        'pt': 'Leia a explicação e tente mais uma vez',
        'vi': 'Đọc giải thích rồi thử làm lại một lần nữa',
        'id': 'Baca penjelasan lalu coba sekali lagi',
        'hi': 'व्याख्या पढ़कर एक बार और कोशिश करें',
        'ar': 'اقرأ الشرح وحاول مرة أخرى',
    },
    '다시 도전': {
        'en': 'Try again',
        'ja': 'もう一度挑戦',
        'zh': '再试一次',
        'es': 'Intentar de nuevo',
        'de': 'Noch einmal versuchen',
        'fr': 'Réessayer',
        'pt': 'Tentar de novo',
        'vi': 'Thử lại',
        'id': 'Coba lagi',
        'hi': 'फिर कोशिश करें',
        'ar': 'حاول مرة أخرى',
    },
    '다시 풀기 마치기': {
        'en': 'Finish retrying',
        'ja': '解き直しを終える',
        'zh': '结束重做',
        'es': 'Terminar el reintento',
        'de': 'Nochmal-Runde beenden',
        'fr': 'Terminer la reprise',
        'pt': 'Concluir o reforço',
        'vi': 'Kết thúc làm lại',
        'id': 'Selesai mengulang',
        'hi': 'दोबारा करना समाप्त करें',
        'ar': 'إنهاء إعادة الحل',
    },
    '다시 풀기를 마쳤어요': {
        'en': 'Retry round finished',
        'ja': '解き直しを終えました',
        'zh': '重做完成',
        'es': 'Ronda de reintento terminada',
        'de': 'Nochmal-Runde abgeschlossen',
        'fr': 'Reprise terminée',
        'pt': 'Rodada de reforço concluída',
        'vi': 'Đã hoàn tất lượt làm lại',
        'id': 'Putaran ulang selesai',
        'hi': 'दोबारा करने का दौर पूरा',
        'ar': 'انتهت جولة إعادة الحل',
    },
    '지금 다시 풀 수 있는 틀린 문제가 없어요': {
        'en': 'No wrong questions left to retry right now',
        'ja': '今すぐ解き直せる間違い問題はありません',
        'zh': '现在没有可以重做的错题',
        'es': 'Ahora no hay preguntas falladas para reintentar',
        'de': 'Gerade keine falschen Fragen zum Wiederholen',
        'fr': 'Aucune question ratée à refaire pour l’instant',
        'pt': 'Nenhuma questão errada para refazer agora',
        'vi': 'Hiện không có câu sai nào để làm lại',
        'id': 'Tidak ada soal salah untuk diulang sekarang',
        'hi': 'अभी दोबारा करने के लिए कोई ग़लत सवाल नहीं',
        'ar': 'لا توجد أسئلة خاطئة لإعادة حلها الآن',
    },
    '지금은 이 문제를 다시 풀 수 없어요': {
        'en': 'This question cannot be retried right now',
        'ja': '今はこの問題を解き直せません',
        'zh': '现在不能重做这道题',
        'es': 'Esta pregunta no se puede reintentar ahora',
        'de': 'Diese Frage lässt sich gerade nicht wiederholen',
        'fr': 'On ne peut pas refaire cette question pour l’instant',
        'pt': 'Não é possível refazer esta questão agora',
        'vi': 'Hiện không thể làm lại câu này',
        'id': 'Soal ini tidak bisa diulang sekarang',
        'hi': 'अभी इस सवाल को दोबारा नहीं किया जा सकता',
        'ar': 'لا يمكن إعادة حل هذا السؤال الآن',
    },
    '답을 고르면 돼요': {
        'en': 'Pick an answer',
        'ja': '答えを選んでください',
        'zh': '请选择答案',
        'es': 'Elige una respuesta',
        'de': 'Wähle eine Antwort',
        'fr': 'Choisissez une réponse',
        'pt': 'Escolha uma resposta',
        'vi': 'Hãy chọn một đáp án',
        'id': 'Pilih jawaban',
        'hi': 'उत्तर चुनें',
        'ar': 'اختر إجابة',
    },
    '오늘의 {n}문제 보너스는 이미 지급됐어요.': {
        'en': "Today's {n}-question bonus has already been awarded",
        'ja': '今日の{n}問ボーナスはすでに付与済みです',
        'zh': '今天的 {n} 题奖励已经发放过了',
        'es': 'El bono de las {n} preguntas de hoy ya se otorgó',
        'de': 'Der Bonus für die heutigen {n} Fragen wurde bereits gutgeschrieben',
        'fr': 'Le bonus des {n} questions du jour a déjà été attribué',
        'pt': 'O bônus das {n} perguntas de hoje já foi concedido',
        'vi': 'Thưởng {n} câu hỏi hôm nay đã được cộng rồi',
        'id': 'Bonus {n} soal hari ini sudah diberikan',
        'hi': 'आज के {n} प्रश्नों का बोनस पहले ही दिया जा चुका है',
        'ar': 'مكافأة أسئلة اليوم الـ {n} مُنحت بالفعل',
    },
}


# 자리표시자 깨짐 수리(36일 차 발견) — 힌디어·아랍어 사전 일부 문장 틀에
# {a}·{b}·{n}·{l}·{c} 를 현지 문자로 음차한 값({ए}/{बी}/{एन}/{एल}/{सी}, {أ}/{ب}/{ن}/{ل}/{ج})이
# 들어가 숫자 대신 글자가 보였다. i18nTpl 은 ASCII 중괄호만 채우므로 이를 되돌린다.
PLACEHOLDER_FIX = {
    'hi': {'{ए}': '{a}', '{बी}': '{b}', '{एन}': '{n}', '{एल}': '{l}', '{सी}': '{c}'},
    'ar': {'{أ}': '{a}', '{ب}': '{b}', '{ج}': '{c}', '{ن}': '{n}', '{ل}': '{l}'},
    # 스페인어·포르투갈어는 관사 un/um이 자리표시자처럼 중괄호에 싸여 i18nTpl이 지웠다({a} 자리)
    'es': {'{un}': '{a}'},
    'pt': {'{um}': '{a}'},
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
        if lang in PLACEHOLDER_FIX:
            mp = PLACEHOLDER_FIX[lang]
            for ko in list(d.keys()):
                v = d.get(ko)
                if not isinstance(v, str):
                    continue
                nv = v
                for a, b in mp.items():
                    if a in nv:
                        nv = nv.replace(a, b)
                if nv != v:
                    d[ko] = nv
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
