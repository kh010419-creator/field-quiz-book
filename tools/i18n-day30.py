#!/usr/bin/env python3
"""30일 차(2026-12-14) 언어팩 — 홈 지식 지도 요약 문구 2개 추가 + '출제' 라벨 정정.

새 문구(사람이 쓴 번역표 — 기계번역을 그대로 쓰지 않는다)
  1) '아직 아는 문제가 없어요 · 첫 문제를 풀면 여기에 채워집니다'  (홈 지도 영 상태)
  2) '내 지식 지도 — 내 포인트에서 자세히 보기'                    (aria-label)

정정: 사전의 '출제'가 동사(영어 Ask / 스페인어 Preguntar / 일본어 聞く …)로 번역돼 있어
      문제 화면에서 'Ask Kroong'처럼 읽혔다. 출제자 이름 앞에 붙는 말이므로
      'By / Von / Par …' 형태로 바꾼다(일본어·중국어는 '出題/出题人').

사용: python3 tools/i18n-day30.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    '아직 아는 문제가 없어요 · 첫 문제를 풀면 여기에 채워집니다': {
        'en': 'No known questions yet · answer one and the map fills in',
        'ja': 'まだ習得した問題はありません · 1問解くとここに表示されます',
        'zh': '还没有已掌握的题目 · 答对一题就会显示在这里',
        'es': 'Aún no hay preguntas sabidas · responde una y el mapa se llena',
        'de': 'Noch keine gewussten Fragen · beantworte eine, dann füllt sich die Karte',
        'fr': 'Aucune question connue pour l’instant · répondez-en une et la carte se remplit',
        'pt': 'Ainda não há perguntas sabidas · responda uma e o mapa se preenche',
        'vi': 'Chưa có câu nào đã biết · trả lời một câu là bản đồ sẽ được điền',
        'id': 'Belum ada soal yang diketahui · jawab satu soal dan peta akan terisi',
        'hi': 'अभी कोई ज्ञात प्रश्न नहीं · एक प्रश्न हल करें तो यहाँ भर जाएगा',
        'ar': 'لا توجد أسئلة معروفة بعد · أجب عن سؤال واحد وستمتلئ الخريطة',
    },
    '내 지식 지도 — 내 포인트에서 자세히 보기': {
        'en': 'My knowledge map — see the details in My points',
        'ja': '私の知識マップ — 私のポイントで詳しく見る',
        'zh': '我的知识地图 — 在我的积分中查看详情',
        'es': 'Mi mapa de conocimiento — ver el detalle en mis puntos',
        'de': 'Meine Wissenskarte — Details unter Meine Punkte',
        'fr': 'Ma carte des connaissances — voir le détail dans Mes points',
        'pt': 'Meu mapa de conhecimento — ver detalhes em Meus pontos',
        'vi': 'Bản đồ kiến thức của tôi — xem chi tiết trong Điểm của tôi',
        'id': 'Peta pengetahuan saya — lihat detail di Poin saya',
        'hi': 'मेरा ज्ञान नक्शा — मेरे अंक में विस्तार देखें',
        'ar': 'خريطة معرفتي — اعرض التفاصيل في نقاطي',
    },
}

# '출제' 는 출제자 이름 앞에 붙는 라벨이다 — 동사가 아니라 '~이 낸' 의 뜻으로.
ASKLABEL = {
    'en': 'By', 'ja': '出題', 'zh': '出题人', 'es': 'Por', 'de': 'Von', 'fr': 'Par',
    'pt': 'Por', 'vi': 'Bởi', 'id': 'Oleh', 'hi': 'द्वारा', 'ar': 'بواسطة',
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
        if d.get('출제') != ASKLABEL[lang]:
            d['출제'] = ASKLABEL[lang]
            changed.append('출제')
        if not changed:
            continue
        if check:
            bad += 1
            print('%-3s 미반영 %d개: %s' % (lang, len(changed), changed[:3]))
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
