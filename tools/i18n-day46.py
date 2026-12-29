#!/usr/bin/env python3
"""46일 차(2026-12-29) 언어팩 보강 — 비한국어 UI 에 남아 있던 한국어 잔재 14문구를
11개 언어 ui.json 사전에 번역해 넣는다(문장 틀 `{n}`·`{a}`·`{p}`·`{t}`·`{u}`·`{d}` 포함).

배경: en/ja/de/ar 전 화면 스캔(주간 리포트·맞짱 수락 화면·관리자 시트·출금 시트·가린 문제
카운트다운·홈 오늘의 카드)에서 숫자·이름이 문장 안에 붙어 규칙(rules) 부분 번역으로 남은
17곳을 찾았다. app.js 가 i18nTpl('문장 틀', {...}) 로 렌더하고 문장 틀 키를 여기에 넣는다.

사용: python3 tools/i18n-day46.py [--check]
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']
HANGUL = re.compile(r'[가-힣]')
PH = re.compile(r'\{(\w+)\}')

# key → [en, ja, zh, es, de, fr, pt, vi, id, hi, ar]
T = {
    # 📈 주간 리포트 — 약점 분야 버튼 · 날짜 막대(그날 푼 문제 펼침)
    '{n}문제 풀기': [
        'Solve {n}', '{n}問を解く', '做 {n} 题', 'Resolver {n}', '{n} lösen', 'Faire {n} questions',
        'Resolver {n}', 'Làm {n} câu', 'Kerjakan {n}', '{n} प्रश्न हल करें', 'حل {n} أسئلة'],
    '{d} · {n}문제': [
        '{d} · {n} questions', '{d} · {n}問', '{d} · {n} 题', '{d} · {n} preguntas', '{d} · {n} Fragen',
        '{d} · {n} questions', '{d} · {n} perguntas', '{d} · {n} câu', '{d} · {n} soal',
        '{d} · {n} प्रश्न', '{d} · {n} أسئلة'],
    '정답 {a} · 오답 {b}': [
        'correct {a} · missed {b}', '正解 {a} · 不正解 {b}', '正确 {a} · 错误 {b}',
        'correctas {a} · falladas {b}', 'richtig {a} · falsch {b}', 'bonnes {a} · ratées {b}',
        'certas {a} · erradas {b}', 'đúng {a} · sai {b}', 'benar {a} · salah {b}',
        'सही {a} · गलत {b}', 'صحيحة {a} · خاطئة {b}'],
    # ⚔️ 맞짱 수락(도전장) 화면
    '{u}님의<br>5문제 도전장': [
        "{u}'s<br>5-question challenge", '{u}さんの<br>5問チャレンジ', '{u} 的<br>5 题挑战',
        'Reto de 5 preguntas<br>de {u}', '{u}s<br>5-Fragen-Herausforderung',
        'Le défi de 5 questions<br>de {u}', 'Desafio de 5 perguntas<br>de {u}',
        'Thử thách 5 câu<br>của {u}', 'Tantangan 5 soal<br>dari {u}',
        '{u} की<br>5 प्रश्नों की चुनौती', 'تحدي 5 أسئلة<br>من {u}'],
    '{t} · 상대 점수 <b>{s} / {n}</b>': [
        '{t} · Opponent score <b>{s} / {n}</b>', '{t} · 相手のスコア <b>{s} / {n}</b>',
        '{t} · 对方得分 <b>{s} / {n}</b>', '{t} · Puntuación rival <b>{s} / {n}</b>',
        '{t} · Gegnerpunkte <b>{s} / {n}</b>', '{t} · Score adverse <b>{s} / {n}</b>',
        '{t} · Pontos do oponente <b>{s} / {n}</b>', '{t} · Điểm đối thủ <b>{s} / {n}</b>',
        '{t} · Skor lawan <b>{s} / {n}</b>', '{t} · प्रतिद्वंद्वी स्कोर <b>{s} / {n}</b>',
        '{t} · نتيجة الخصم <b>{s} / {n}</b>'],
    # 🔐 관리자 시트 · 출금 시트
    '확인': [
        'OK', '確認', '确定', 'Aceptar', 'OK', 'OK', 'OK', 'Xác nhận', 'OK', 'ठीक', 'موافق'],
    '최소 {n}P부터 신청할 수 있어요.': [
        'You can request from {n}P.', '{n}Pから申請できます。', '满 {n}P 起可申请。',
        'Puedes solicitar desde {n}P.', 'Ab {n}P kannst du beantragen.',
        'Demande possible à partir de {n}P.', 'Você pode solicitar a partir de {n}P.',
        'Có thể yêu cầu từ {n}P.', 'Bisa diajukan mulai {n}P.',
        '{n}P से अनुरोध कर सकते हैं।', 'يمكنك الطلب من {n}P.'],
    '전액 {n}P': [
        'All {n}P', '全額 {n}P', '全部 {n}P', 'Todo {n}P', 'Gesamt {n}P', 'Tout {n}P', 'Tudo {n}P',
        'Toàn bộ {n}P', 'Semua {n}P', 'पूरा {n}P', 'الكل {n}P'],
    '신청하기': [
        'Request', '申請する', '申请', 'Solicitar', 'Beantragen', 'Demander', 'Solicitar', 'Yêu cầu',
        'Ajukan', 'अनुरोध करें', 'اطلب السحب'],
    # 🔒 가린 문제(미해결) — 정답 자동 공개 카운트다운
    '{t} 뒤 정답 자동 공개': [
        'Answer opens in {t}', '{t}後に正解が自動公開', '{t} 后自动公布答案',
        'La respuesta se abre en {t}', 'Antwort öffnet in {t}', 'Réponse ouverte dans {t}',
        'Resposta abre em {t}', 'Đáp án mở sau {t}', 'Jawaban terbuka dalam {t}',
        '{t} में उत्तर अपने आप खुलेगा', 'تُفتح الإجابة بعد {t}'],
    '<b>{t}</b> 뒤 정답 자동 공개': [
        '<b>{t}</b> until the answer opens', '<b>{t}</b> 後に正解が自動公開',
        '<b>{t}</b> 后自动公布答案', '<b>{t}</b> para abrir la respuesta',
        'Antwort öffnet in <b>{t}</b>', 'Réponse ouverte dans <b>{t}</b>', 'Abre em <b>{t}</b>',
        'Mở sau <b>{t}</b>', 'Terbuka dalam <b>{t}</b>', '<b>{t}</b> में उत्तर खुलेगा',
        'تُفتح الإجابة في <b>{t}</b>'],
    '정답 자동 공개까지 {t} 남았습니다. 제작자 모드를 끄면 도전 전 가림이 그대로 적용됩니다.': [
        'Answer auto-opens in {t}. Turn off creator mode to apply the pre-challenge blur again.',
        '正解の自動公開まで {t}。製作者モードを切ると挑戦前の伏せ表示がそのまま適用されます。',
        '距自动公布答案还有 {t}。关闭创作者模式后，挑战前的隐藏会照常生效。',
        'La respuesta se abre en {t}. Al desactivar el modo creador vuelve el ocultamiento previo al reto.',
        'Antwort öffnet in {t}. Ohne Ersteller-Modus gilt die Sperre vor dem Versuch wieder.',
        'Réponse ouverte dans {t}. Désactiver le mode créateur rétablit le masquage avant tentative.',
        'A resposta abre em {t}. Desligar o modo criador reaplica a ocultação antes da tentativa.',
        'Đáp án mở sau {t}. Tắt chế độ người tạo để áp dụng lại việc ẩn trước khi thử.',
        'Jawaban terbuka dalam {t}. Matikan mode pembuat untuk menerapkan lagi penyamaran sebelum tantangan.',
        'उत्तर {t} में खुलेगा। निर्माता मोड बंद करने पर चुनौती से पहले की कवर फिर लागू होगी।',
        'تُفتح الإجابة بعد {t}. إيقاف وضع المنشئ يعيد إخفاءها قبل المحاولة.'],
    # 🏠 홈 오늘의 5문제 카드
    '10초씩 {n}문제 남음 · 완주 +{p}P': [
        '10 s each · {n} left · finish for +{p}P', '10秒ずつ 残り{n}問 · 完走で +{p}P',
        '每题 10 秒 · 还剩 {n} 题 · 完成 +{p}P', '10 s cada una · quedan {n} · termina por +{p}P',
        'Je 10 s · {n} übrig · fertig für +{p}P', '10 s chacune · reste {n} · terminer pour +{p}P',
        '10 s cada · faltam {n} · conclua por +{p}P', '10 giây/câu · còn {n} · xong được +{p}P',
        '10 dtk tiap soal · sisa {n} · tamat +{p}P', 'हर सवाल 10 सेकंड · {n} बाकी · पूरा करने पर +{p}P',
        '10 ث لكل سؤال · بقي {n} · أكمل لتحصل على +{p}P'],
    '오늘 완주 · +{n}P 적립': [
        'Done today · +{n}P earned', '今日完走 · +{n}P 獲得', '今日完成 · 获得 +{n}P',
        'Completado hoy · +{n}P ganados', 'Heute geschafft · +{n}P erhalten',
        'Terminé aujourd’hui · +{n}P gagnés', 'Concluído hoje · +{n}P ganhos',
        'Xong hôm nay · nhận +{n}P', 'Selesai hari ini · dapat +{n}P', 'आज पूरा · +{n}P मिले',
        'أكملت اليوم · حصلت على +{n}P'],
    # 🔓 제작자(owner) 화면 두 곳
    '🔓 <b>제작자 전체 열람</b> · 미해결 문제라 일반 사용자에게는 도전 전까지 가려집니다. 이 화면은 읽기 전용입니다.': [
        '🔓 <b>Creator view</b> · Unsolved questions stay hidden for regular users until they try. This screen is read-only.',
        '🔓 <b>製作者全体閲覧</b> · 未解決の問題は一般ユーザーには挑戦まで伏せられます。この画面は閲覧専用です。',
        '🔓 <b>创作者全览</b> · 未解决的问题对普通用户会在挑战前隐藏。此页面为只读。',
        '🔓 <b>Vista de creador</b> · Las preguntas sin resolver quedan ocultas para los usuarios hasta que intentan. Esta pantalla es de solo lectura.',
        '🔓 <b>Erstelleransicht</b> · Ungelöste Fragen bleiben für normale Nutzer bis zum Versuch verborgen. Dieser Bildschirm ist schreibgeschützt.',
        '🔓 <b>Vue créateur</b> · Les questions non résolues restent masquées aux utilisateurs jusqu’à leur tentative. Cet écran est en lecture seule.',
        '🔓 <b>Visão do criador</b> · Perguntas não resolvidas ficam ocultas para usuários comuns até a tentativa. Esta tela é somente leitura.',
        '🔓 <b>Chế độ người tạo</b> · Câu chưa giải vẫn bị ẩn với người dùng thường cho đến khi họ thử. Màn hình này chỉ đọc.',
        '🔓 <b>Tampilan pembuat</b> · Soal belum terpecahkan tetap tersembunyi bagi pengguna biasa sampai mencoba. Layar ini hanya baca.',
        '🔓 <b>निर्माता दृश्य</b> · अनसुलझे प्रश्न सामान्य उपयोगकर्ताओं से प्रयास तक छिपे रहते हैं। यह स्क्रीन केवल पढ़ने के लिए है।',
        '🔓 <b>عرض المنشئ</b> · تبقى الأسئلة غير المحلولة مخفية عن المستخدمين العاديين حتى المحاولة. هذه الشاشة للقراءة فقط.'],
    # 📈 주간 리포트 막대의 요일 이름(비한국어) — 한 글자 키('일'=day, '수'=number) 사전 충돌 회피
    '일요일': ['Sun', '日', '日', 'dom', 'So', 'dim', 'dom', 'CN', 'Min', 'रवि', 'ح'],
    '월요일': ['Mon', '月', '一', 'lun', 'Mo', 'lun', 'seg', 'T2', 'Sen', 'सोम', 'ن'],
    '화요일': ['Tue', '火', '二', 'mar', 'Di', 'mar', 'ter', 'T3', 'Sel', 'मंगल', 'ث'],
    '수요일': ['Wed', '水', '三', 'mié', 'Mi', 'mer', 'qua', 'T4', 'Rab', 'बुध', 'ر'],
    '목요일': ['Thu', '木', '四', 'jue', 'Do', 'jeu', 'qui', 'T5', 'Kam', 'गुरु', 'خ'],
    '금요일': ['Fri', '金', '五', 'vie', 'Fr', 'ven', 'sex', 'T6', 'Jum', 'शुक्र', 'ج'],
    '토요일': ['Sat', '土', '六', 'sáb', 'Sa', 'sam', 'sáb', 'T7', 'Sab', 'शनि', 'س'],
    '🔓 <b>제작자 전체 열람</b> · 이 기기 화면에서만 잠금을 풀었습니다. 결제·열람권과 무관하고, 끄면 다시 잠깁니다.': [
        "🔓 <b>Creator view</b> · Unlocked on this device's screen only. It does not involve payment or passes, and locks again when turned off.",
        '🔓 <b>製作者全体閲覧</b> · この端末の画面だけでロックを解除しています。決済・閲覧券とは無関係で、切ると再びロックされます。',
        '🔓 <b>创作者全览</b> · 仅在此设备的屏幕上解锁。与付款、阅览券无关，关闭后会重新上锁。',
        '🔓 <b>Vista de creador</b> · Desbloqueado solo en la pantalla de este dispositivo. No tiene que ver con pagos ni pases; al apagarlo se bloquea de nuevo.',
        '🔓 <b>Erstelleransicht</b> · Nur auf dem Bildschirm dieses Geräts entsperrt. Unabhängig von Zahlung oder Lesepässen; beim Ausschalten sperrt es wieder.',
        '🔓 <b>Vue créateur</b> · Déverrouillé uniquement sur l’écran de cet appareil. Sans rapport avec les paiements ou les pass ; se reverrouille une fois désactivé.',
        '🔓 <b>Visão do criador</b> · Desbloqueado apenas na tela deste aparelho. Não tem relação com pagamento ou passes; ao desligar, bloqueia de novo.',
        '🔓 <b>Chế độ người tạo</b> · Chỉ mở khóa trên màn hình thiết bị này. Không liên quan thanh toán hay lượt xem; tắt đi sẽ khóa lại.',
        '🔓 <b>Tampilan pembuat</b> · Hanya terbuka di layar perangkat ini. Tidak terkait pembayaran atau tiket baca; jika dimatikan akan terkunci lagi.',
        '🔓 <b>निर्माता दृश्य</b> · केवल इसी डिवाइस की स्क्रीन पर अनलॉक। भुगतान या पास से कोई संबंध नहीं, बंद करने पर फिर लॉक हो जाता है।',
        '🔓 <b>عرض المنشئ</b> · فُتح فقط على شاشة هذا الجهاز. لا علاقة له بالدفع أو التصاريح، وعند إيقافه يُقفل من جديد.'],
}


def main():
    check = '--check' in sys.argv
    problems = []
    for i, lang in enumerate(LANGS):
        p = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        d = json.load(open(p, encoding='utf-8'))
        dic = d['dict']
        before = len(dic)
        for k, vals in T.items():
            v = vals[i]
            if check:
                cur = dic.get(k)
                if not (cur or '').strip():
                    problems.append('%s 누락: %s' % (lang, k[:28]))
                elif HANGUL.search(cur) and lang != 'ja':
                    problems.append('%s 한국어 잔존: %s' % (lang, k[:28]))
                elif set(PH.findall(cur)) != set(PH.findall(k)):
                    problems.append('%s 자리표시자 불일치: %s' % (lang, k[:28]))
                elif cur != v:
                    problems.append('%s 값 다름: %s' % (lang, k[:28]))
            else:
                dic[k] = v
        if not check:
            with open(p, 'w', encoding='utf-8') as f:
                f.write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
            print('%s +%d키 → %d키' % (lang, len(dic) - before, len(dic)))
        for k, val in dic.items():
            if '이강호' in (val or '') or 'NQ6' in (val or ''):
                problems.append('%s 금지 문자열: %s' % (lang, k[:20]))
    if check:
        if problems:
            print('문제 %d건:' % len(problems))
            for x in problems[:40]:
                print('  -', x)
            return 1
        sizes = [len(json.load(open(os.path.join(ROOT, 'i18n', l, 'ui.json'), encoding='utf-8'))['dict']) for l in LANGS]
        if len(set(sizes)) != 1:
            print('사전 키 수가 언어마다 다름:', sizes)
            return 1
        print('통과 — 11개 언어 × %d문구 · 사전 %d키로 통일 · 한국어 잔존 0 · 자리표시자 일치' % (len(T), sizes[0]))
        return 0
    print('완료 — %d문구 × %d개 언어' % (len(T), len(LANGS)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
