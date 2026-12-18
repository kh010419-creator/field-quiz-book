#!/usr/bin/env python3
"""묶음 가격 2,700 → 3,300원(회당 1,100원) 반영 — 가격 문구 11개 언어.

2026-12-18 요청 작업. 가격 숫자가 문장에 박혀 있던 문구를 문장 틀({p}·{a}·{b}…)로
바꾸고, 11개 언어 번역을 사람이 직접 채운다. 옛 가격이 박힌 키는 지운다.

사용: python3 tools/i18n-price3300.py [--check]
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']

NEW = {
    # EBOOK_RULE[0] — 전자책 열람 안내 첫 줄 (회당 값은 {b}로 계산)
    '<b>긴급 열람 3회 묶음 · {a}원</b> — 1회 {b}원꼴, 1회당 1시간. 챕터에서 1회씩 사용합니다.': {
        'en': '<b>3-use quick access bundle · ₩{a}</b> — about ₩{b} per use, 1 hour each. Use one at a time in a chapter.',
        'ja': '<b>クイックアクセス3回パック · ₩{a}</b> — 1回あたり約₩{b}、1回1時間。章ごとに1回ずつ使用します。',
        'zh': '<b>快速访问 3 次套装 · ₩{a}</b> — 每次约 ₩{b}，每次 1 小时。每章使用一次。',
        'es': '<b>Paquete de 3 accesos rápidos · ₩{a}</b> — unos ₩{b} por uso, 1 hora cada uno. Se usa uno por capítulo.',
        'de': '<b>Paket mit 3 Schnellzugriffen · ₩{a}</b> — je etwa ₩{b}, 1 Stunde pro Nutzung. Wird im Kapitel einzeln verbraucht.',
        'fr': '<b>Forfait de 3 accès rapides · ₩{a}</b> — environ ₩{b} par accès, 1 heure chacun. À utiliser un par chapitre.',
        'pt': '<b>Pacote de 3 acessos rápidos · ₩{a}</b> — cerca de ₩{b} cada, 1 hora por uso. Use um por capítulo.',
        'vi': '<b>Gói 3 lượt truy cập nhanh · ₩{a}</b> — khoảng ₩{b} mỗi lượt, 1 giờ mỗi lượt. Dùng từng lượt trong mỗi chương.',
        'id': '<b>Paket 3 akses cepat · ₩{a}</b> — sekitar ₩{b} per akses, 1 jam sekali pakai. Pakai satu per bab.',
        'hi': '<b>3 बार त्वरित पहुँच बंडल · ₩{a}</b> — प्रति उपयोग लगभग ₩{b}, हर बार 1 घंटा। प्रति अध्याय एक बार प्रयोग करें।',
        'ar': '<b>حزمة 3 وصول سريع · ₩{a}</b> — نحو ₩{b} لكل استخدام، ساعة واحدة لكل مرة. تُستخدم مرة واحدة في كل فصل.',
    },
    # 열람권 vs 소장 비교 제목
    '묶음 {n}번째부터는 소장이 이득': {
        'en': 'From the {n}th bundle on, the full collection is cheaper',
        'ja': '{n}回目のパックからフルコレクションがお得',
        'zh': '从第 {n} 次购买套装起，买合集更划算',
        'es': 'Desde el paquete n.º {n}, sale mejor la colección completa',
        'de': 'Ab dem {n}. Paket lohnt sich die Gesamtsammlung',
        'fr': 'À partir du {n}e forfait, la collection complète est plus avantageuse',
        'pt': 'A partir do {n}º pacote, a coleção completa compensa mais',
        'vi': 'Từ gói thứ {n} trở đi, mua bộ đầy đủ sẽ lợi hơn',
        'id': 'Mulai paket ke-{n}, koleksi lengkap lebih hemat',
        'hi': '{n}वें बंडल के बाद पूरा संग्रह लेना ज़्यादा फ़ायदेमंद है',
        'ar': 'ابتداءً من الحزمة رقم {n}، تصبح المجموعة الكاملة أوفر',
    },
    # 열람권 vs 소장 비교 근거
    '{a}원 × {n} = {b}원({c}회). 소장 {d}원보다 비쌉니다. 묶음 {m}번({e}원)까지는 묶음이 더 쌉니다.': {
        'en': '₩{a} × {n} = ₩{b} ({c} uses) — more than the ₩{d} collection. Up to bundle {m} (₩{e}), bundles are cheaper.',
        'ja': '₩{a} × {n} = ₩{b}（{c}回）。コレクション ₩{d} より高くなります。{m}回目（₩{e}）まではパックの方が安いです。',
        'zh': '₩{a} × {n} = ₩{b}（{c} 次）。比 ₩{d} 的合集更贵。买 {m} 次（₩{e}）以内套装更划算。',
        'es': '₩{a} × {n} = ₩{b} ({c} usos): cuesta más que la colección de ₩{d}. Hasta el paquete {m} (₩{e}), los paquetes salen más baratos.',
        'de': '₩{a} × {n} = ₩{b} ({c} Nutzungen) – mehr als die Sammlung für ₩{d}. Bis zum {m}. Paket (₩{e}) sind die Pakete günstiger.',
        'fr': '₩{a} × {n} = ₩{b} ({c} accès) : plus cher que la collection à ₩{d}. Jusqu’au {m}e forfait (₩{e}), les forfaits restent plus avantageux.',
        'pt': '₩{a} × {n} = ₩{b} ({c} usos) — mais caro que a coleção de ₩{d}. Até o {m}º pacote (₩{e}), os pacotes saem mais baratos.',
        'vi': '₩{a} × {n} = ₩{b} ({c} lượt) — đắt hơn bộ đầy đủ ₩{d}. Đến gói thứ {m} (₩{e}) thì mua gói vẫn rẻ hơn.',
        'id': '₩{a} × {n} = ₩{b} ({c} akses) — lebih mahal dari koleksi ₩{d}. Sampai paket ke-{m} (₩{e}), paket lebih hemat.',
        'hi': '₩{a} × {n} = ₩{b} ({c} बार) — यह ₩{d} के संग्रह से ज़्यादा है। {m}वें बंडल (₩{e}) तक बंडल सस्ते पड़ते हैं।',
        'ar': '₩{a} × {n} = ₩{b} ({c} استخدامات) — أغلى من المجموعة بـ ₩{d}. حتى الحزمة رقم {m} (₩{e}) تبقى الحزم أوفر.',
    },
    # 오늘의 5문제 결과 — 열람권 없음 안내 2종
    '열람권이 없어요 · {p}원 3회 묶음 또는 {r}원 리필권': {
        'en': 'No pass · ₩{p} bundle of 3 or ₩{r} refill',
        'ja': 'パスがありません · ₩{p} の3回パック、または ₩{r} の補充',
        'zh': '没有通行证 · ₩{p} 的 3 次套装或 ₩{r} 的补充',
        'es': 'Sin pase · paquete de 3 por ₩{p} o recarga por ₩{r}',
        'de': 'Kein Pass · 3er-Paket für ₩{p} oder Nachfüllen für ₩{r}',
        'fr': 'Aucun laissez-passer · forfait de 3 à ₩{p} ou recharge à ₩{r}',
        'pt': 'Sem passe · pacote de 3 por ₩{p} ou recarga por ₩{r}',
        'vi': 'Không có lượt · gói 3 lượt ₩{p} hoặc nạp thêm ₩{r}',
        'id': 'Tidak ada akses · paket 3 akses ₩{p} atau isi ulang ₩{r}',
        'hi': 'कोई पास नहीं · ₩{p} का 3 बार बंडल या ₩{r} का रिफिल',
        'ar': 'لا يوجد تصريح · حزمة 3 استخدامات بـ ₩{p} أو إعادة تعبئة بـ ₩{r}',
    },
    '열람권이 없어요 · {p}원 3회 묶음으로 열 수 있어요': {
        'en': 'No pass · open it with the ₩{p} bundle of 3',
        'ja': 'パスがありません · ₩{p} の3回パックで開けます',
        'zh': '没有通行证 · 可用 ₩{p} 的 3 次套装打开',
        'es': 'Sin pase · puedes abrirlo con el paquete de 3 por ₩{p}',
        'de': 'Kein Pass · mit dem 3er-Paket für ₩{p} öffnen',
        'fr': 'Aucun laissez-passer · ouvrez-le avec le forfait de 3 à ₩{p}',
        'pt': 'Sem passe · abra com o pacote de 3 por ₩{p}',
        'vi': 'Không có lượt · mở bằng gói 3 lượt ₩{p}',
        'id': 'Tidak ada akses · buka dengan paket 3 akses ₩{p}',
        'hi': 'कोई पास नहीं · ₩{p} के 3 बार बंडल से खोलें',
        'ar': 'لا يوجد تصريح · افتحه بحزمة 3 استخدامات بـ ₩{p}',
    },
    # 구매 시트의 묶음 옵션 부제
    '한 번에 3회 · 1회 {p}원꼴': {
        'en': '3 at once · about ₩{p} each',
        'ja': '一度に3回 · 1回あたり約₩{p}',
        'zh': '一次 3 次 · 每次约 ₩{p}',
        'es': '3 de una vez · unos ₩{p} cada uno',
        'de': '3 auf einmal · je etwa ₩{p}',
        'fr': '3 d’un coup · environ ₩{p} chacun',
        'pt': '3 de uma vez · cerca de ₩{p} cada',
        'vi': '3 lượt một lần · khoảng ₩{p} mỗi lượt',
        'id': '3 akses sekaligus · sekitar ₩{p} per akses',
        'hi': 'एक बार में 3 · प्रत्येक लगभग ₩{p}',
        'ar': '3 دفعة واحدة · نحو ₩{p} لكل مرة',
    },
    # 긴급 열람이 없을 때 토스트
    '남은 긴급 열람이 없어요. 3회 묶음({p}원)을 먼저 구매해 주세요.': {
        'en': 'No quick accesses left. Buy the 3-use bundle (₩{p}) first.',
        'ja': 'クイックアクセスが残っていません。先に3回パック（₩{p}）を購入してください。',
        'zh': '没有剩余的快速访问次数。请先购买 3 次套装（₩{p}）。',
        'es': 'No quedan accesos rápidos. Compra primero el paquete de 3 (₩{p}).',
        'de': 'Keine Schnellzugriffe mehr übrig. Kaufe zuerst das 3er-Paket (₩{p}).',
        'fr': 'Plus d’accès rapide disponible. Achetez d’abord le forfait de 3 (₩{p}).',
        'pt': 'Não há mais acessos rápidos. Compre primeiro o pacote de 3 (₩{p}).',
        'vi': 'Không còn lượt truy cập nhanh. Hãy mua gói 3 lượt (₩{p}) trước.',
        'id': 'Akses cepat sudah habis. Beli paket 3 akses (₩{p}) terlebih dahulu.',
        'hi': 'कोई त्वरित पहुँच शेष नहीं है। पहले 3 बार वाला बंडल (₩{p}) खरीदें।',
        'ar': 'لا توجد وصولات سريعة متبقية. اشترِ حزمة 3 استخدامات (₩{p}) أولاً.',
    },
    # 도움말 슬라이드 4 — 가격 두 줄 (HTML 한 덩어리로 번역)
    '긴급 열람 <b>3회 {p}원</b> (1회 1시간)': {
        'en': '<b>3 quick accesses · ₩{p}</b> (1 hour each)',
        'ja': 'クイックアクセス <b>3回 · ₩{p}</b>（1回1時間）',
        'zh': '快速访问 <b>3 次 · ₩{p}</b>（每次 1 小时）',
        'es': 'Acceso rápido <b>3 usos ₩{p}</b> (1 hora cada uno)',
        'de': 'Schnellzugriff <b>3 Nutzungen ₩{p}</b> (1 Stunde pro Nutzung)',
        'fr': 'Accès rapide <b>3 utilisations ₩{p}</b> (1 heure chacun)',
        'pt': 'Acesso rápido <b>3 usos ₩{p}</b> (1 hora cada)',
        'vi': 'Truy cập nhanh <b>3 lượt ₩{p}</b> (1 giờ mỗi lượt)',
        'id': 'Akses cepat <b>3 akses ₩{p}</b> (1 jam per akses)',
        'hi': 'त्वरित पहुँच <b>3 बार ₩{p}</b> (हर बार 1 घंटा)',
        'ar': 'وصول سريع <b>3 استخدامات ₩{p}</b> (ساعة واحدة لكل مرة)',
    },
    '전체 소장판 <b>{f}원</b> · 3회 산 뒤엔 차액 <b>{u}원</b>': {
        'en': 'Full collection <b>₩{f}</b> · after the 3-use bundle, pay only <b>₩{u}</b> more',
        'ja': 'フルコレクション <b>₩{f}</b> · 3回パックの後は差額 <b>₩{u}</b>',
        'zh': '完整合集 <b>₩{f}</b> · 买过 3 次套装后补差价 <b>₩{u}</b>',
        'es': 'Colección completa <b>₩{f}</b> · tras el paquete de 3, solo <b>₩{u}</b> de diferencia',
        'de': 'Gesamtsammlung <b>₩{f}</b> · nach dem 3er-Paket nur noch <b>₩{u}</b> Differenz',
        'fr': 'Collection complète <b>₩{f}</b> · après le forfait de 3, différence <b>₩{u}</b>',
        'pt': 'Coleção completa <b>₩{f}</b> · após o pacote de 3, diferença de <b>₩{u}</b>',
        'vi': 'Bộ sưu tập đầy đủ <b>₩{f}</b> · sau gói 3 lượt, chỉ thêm <b>₩{u}</b>',
        'id': 'Koleksi lengkap <b>₩{f}</b> · setelah paket 3 akses, cukup tambah <b>₩{u}</b>',
        'hi': 'पूरा संग्रह <b>₩{f}</b> · 3 बार वाले बंडल के बाद केवल अंतर <b>₩{u}</b>',
        'ar': 'المجموعة الكاملة <b>₩{f}</b> · بعد حزمة 3 استخدامات، الفرق فقط <b>₩{u}</b>',
    },
}

# 기존 번역의 자리표시자 깨짐 정정(베트남어 EBOOK_RULE[1]의 `{a` 누락 → ₩19,000이 안 나오던 것)
FIX = {
    '<b>전체 소장판 · {a}원</b> — 모든 심화 챕터를 계속 열람합니다.': {
        'vi': '<b>Bộ sưu tập đầy đủ · ₩{a}</b> — mọi chương chuyên sâu vẫn mở.',
    },
}

# 가격이 박혀 있던 옛 키 — 문장 틀로 바꾸면서 더 이상 쓰지 않는다
OLD = [
    '— 1회 900원꼴, 1회당 1시간. 챕터에서 1회씩 사용합니다.',
    '3회 · 회당 900원',
    '묶음 7번 이상이면 소장이 이득',
    '2,700원 × 7',
    '열람권이 없어요 · 2,700원 3회 묶음 또는 2,200원 리필권',
    '열람권이 없어요 · 2,700원 3회 묶음으로 열 수 있어요',
    '한 번에 3회 · 1회 900원꼴',
    '3회 2,700원',
    '16,300원',
    '남은 긴급 열람이 없어요. 3회 묶음(2,700원)을 먼저 구매해 주세요.',
    '<b>긴급 열람 3회 묶음 · {a}원</b> — 1회 900원꼴, 1회당 1시간. 챕터에서 1회씩 사용합니다.',
    '3회 산 뒤엔 차액',
    '{a}원 × 7 = {b}원({c}회)이 소장값과 맞먹고, 그보다 더 보면 소장이 더 쌉니다.',
]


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
        for ko, table in FIX.items():
            if lang in table and d.get(ko) != table[lang]:
                d[ko] = table[lang]
                changed.append('fix:' + ko[:20])
        for ko in OLD:
            if ko in d:
                del d[ko]
                changed.append('-' + ko)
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
