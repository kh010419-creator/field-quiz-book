#!/usr/bin/env python3
"""29일 차 새 문구 9개 × 11개 언어 추가(내 지식 지도 · 심화 맛보기 CTA · 무벌점 안내).

  python3 tools/i18n-day29.py

- 영어·10개 언어를 이 파일에 직접 쓴다(기계번역 대신 사람이 고른 표현).
  Sololearn·WordUp 리뷰에서 온 화면이라 '무료/잃는 포인트/지도' 어휘가 서로 어긋나지
  않게 언어별로 한 번에 맞췄다.
- 기존 문구는 건드리지 않고 새 키만 병합한다(다른 날 문구 회귀 방지).
- 자리표시자({a})가 사라지거나 한국어가 남은 항목은 실패로 표시한다.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']
HANGUL = re.compile('[가-힣]')
PH = re.compile(r'\{[a-z]+\}')

NEW = {
    '답을 본 김에, 같은 분야 심화 1문항을 무료로 읽어 보세요': {
        'en': "Now that you've seen the answer, read one free deep-dive question from this field",
        'ja': '答えを見たついでに、同じ分野の深掘り1問を無料で読んでみましょう',
        'zh': '看完答案后，顺便免费阅读本领域 1 道进阶题',
        'es': 'Ahora que viste la respuesta, lee gratis 1 pregunta avanzada de este campo',
        'de': 'Nachdem du die Antwort gesehen hast, lies eine kostenlose Vertiefungsfrage aus diesem Bereich',
        'fr': 'Maintenant que vous avez vu la réponse, lisez gratuitement 1 question approfondie de ce domaine',
        'pt': 'Agora que você viu a resposta, leia grátis 1 pergunta avançada deste campo',
        'vi': 'Vừa xem đáp án, hãy đọc miễn phí 1 câu hỏi chuyên sâu cùng lĩnh vực',
        'id': 'Setelah melihat jawabannya, baca gratis 1 soal pendalaman dari bidang ini',
        'hi': 'उत्तर देखने के बाद, इसी क्षेत्र का 1 गहन प्रश्न मुफ़्त पढ़ें',
        'ar': 'بعد أن رأيت الإجابة، اقرأ مجانًا سؤالًا متقدمًا واحدًا من هذا المجال',
    },
    '심화 맛보기 무료로 보기': {
        'en': 'See the free deep sample',
        'ja': '深掘りサンプルを無料で見る',
        'zh': '免费查看进阶样例',
        'es': 'Ver la muestra avanzada gratis',
        'de': 'Kostenlose Vertiefungsprobe ansehen',
        'fr': "Voir l'extrait approfondi gratuit",
        'pt': 'Ver a amostra avançada grátis',
        'vi': 'Xem mẫu chuyên sâu miễn phí',
        'id': 'Lihat contoh pendalaman gratis',
        'hi': 'गहन नमूना मुफ़्त देखें',
        'ar': 'شاهد العينة المتقدمة مجانًا',
    },
    '틀려도 잃는 포인트는 없어요 · 이 문제는 내일 복습으로 다시 나옵니다': {
        'en': 'A wrong answer costs no points · this question comes back tomorrow for review',
        'ja': '間違えてもポイントは減りません · この問題は明日また復習に出ます',
        'zh': '答错也不扣积分 · 这道题明天会再出现在复习中',
        'es': 'Fallar no cuesta puntos · esta pregunta volverá mañana para repasar',
        'de': 'Ein Fehler kostet keine Punkte · diese Frage kommt morgen zur Wiederholung',
        'fr': 'Une erreur ne coûte aucun point · cette question revient demain en révision',
        'pt': 'Errar não custa pontos · esta pergunta volta amanhã para revisão',
        'vi': 'Trả lời sai không mất điểm · câu hỏi này sẽ trở lại vào ngày mai để ôn tập',
        'id': 'Salah tidak mengurangi poin · soal ini muncul lagi besok untuk diulang',
        'hi': 'गलत होने पर अंक नहीं कटते · यह प्रश्न कल दोहराने के लिए फिर आएगा',
        'ar': 'الإجابة الخاطئة لا تُنقص النقاط · يعود هذا السؤال غدًا للمراجعة',
    },
    '내 지식 지도': {
        'en': 'My knowledge map',
        'ja': '私の知識マップ',
        'zh': '我的知识地图',
        'es': 'Mi mapa de conocimiento',
        'de': 'Meine Wissenskarte',
        'fr': 'Ma carte des connaissances',
        'pt': 'Meu mapa de conhecimento',
        'vi': 'Bản đồ kiến thức của tôi',
        'id': 'Peta pengetahuan saya',
        'hi': 'मेरा ज्ञान नक्शा',
        'ar': 'خريطة معرفتي',
    },
    '{a}%를 알고 있어요': {
        'en': 'You know {a}%',
        'ja': '{a}% 習得済み',
        'zh': '已掌握 {a}%',
        'es': 'Sabes el {a}%',
        'de': 'Du kennst {a}%',
        'fr': 'Vous connaissez {a}%',
        'pt': 'Você sabe {a}%',
        'vi': 'Bạn đã biết {a}%',
        'id': 'Anda tahu {a}%',
        'hi': 'आप {a}% जानते हैं',
        'ar': 'تعرف {a}%',
    },
    '아는 문제': {
        'en': 'Known',
        'ja': '習得済み',
        'zh': '已掌握',
        'es': 'Sabidas',
        'de': 'Gewusst',
        'fr': 'Connues',
        'pt': 'Sabidas',
        'vi': 'Đã biết',
        'id': 'Diketahui',
        'hi': 'ज्ञात',
        'ar': 'معروفة',
    },
    '틀린 적': {
        'en': 'Missed before',
        'ja': '間違えたことあり',
        'zh': '曾答错',
        'es': 'Falladas antes',
        'de': 'Schon verfehlt',
        'fr': 'Déjà ratées',
        'pt': 'Já erradas',
        'vi': 'Từng sai',
        'id': 'Pernah salah',
        'hi': 'पहले गलत',
        'ar': 'أخطأت فيها',
    },
    '안 푼 문제': {
        'en': 'Not tried',
        'ja': '未挑戦',
        'zh': '未作答',
        'es': 'Sin intentar',
        'de': 'Unversucht',
        'fr': 'Non tentées',
        'pt': 'Não tentadas',
        'vi': 'Chưa thử',
        'id': 'Belum dicoba',
        'hi': 'अभी नहीं',
        'ar': 'لم تُحل',
    },
    '안 푼 문제부터 풀기': {
        'en': 'Start with untried questions',
        'ja': '未挑戦の問題から解く',
        'zh': '从未作答的题目开始',
        'es': 'Empezar por las no intentadas',
        'de': 'Mit unversuchten Fragen beginnen',
        'fr': 'Commencer par les non tentées',
        'pt': 'Começar pelas não tentadas',
        'vi': 'Bắt đầu với câu chưa thử',
        'id': 'Mulai dari soal yang belum dicoba',
        'hi': 'जो प्रश्न नहीं किए उनसे शुरू करें',
        'ar': 'ابدأ بالأسئلة التي لم تُحل',
    },
}


def main():
    bad = []
    for lang in LANGS:
        path = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        data = json.load(open(path, encoding='utf-8'))
        added = 0
        for ko, tr in NEW.items():
            t = tr.get(lang, '')
            if not t or HANGUL.search(t):
                bad.append((lang, ko, t))
                continue
            if sorted(PH.findall(ko)) != sorted(PH.findall(t)):
                bad.append((lang, ko, t))
                continue
            if ko not in data['dict']:
                added += 1
            data['dict'][ko] = t
        json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
        print('  %s: 새 문구 %d개 · 전체 %d' % (lang, added, len(data['dict'])))

    if bad:
        print('\n확인이 필요한 항목 %d:' % len(bad))
        for lang, ko, t in bad:
            print('  %s | %s -> %r' % (lang, ko, t))
        return 1
    print('\n11개 언어 자리표시자·한국어 검사 통과')
    return 0


if __name__ == '__main__':
    sys.exit(main())
