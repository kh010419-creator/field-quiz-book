#!/usr/bin/env python3
"""45일 차(2026-12-29) 언어팩 보강 — 비한국어 UI 에 남아 있던 한국어 잔재 29문구를
11개 언어 ui.json 사전에 번역해 넣는다(문장 틀 `{n}`·`{a}`·`{r}` … 자리표시자 포함).

배경: 44일 차 en 전 화면 스캔에서 숫자가 문장 안에 붙는 안내문(티어·주간 리포트·퀴즈 콤보·
적립 내역·작업실 공정 이름 등)이 번역되지 않고 부분 번역(예: `10 s씩 5 questions로 …`,
`correct 적립 · …`, `free 방`)으로 남았다. app.js 가 i18nTpl('문장 틀', {...}) 로 렌더하고,
그 문장 틀 키를 여기서 11개 언어 사전에 넣는다.

사용: python3 tools/i18n-day45.py [--check]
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
    '틀린 적 {n}개 다시 풀기': [
        'Retry {n} missed', '間違えた {n}問を復習', '重做答错的 {n} 题', 'Repasar las {n} falladas',
        'Die {n} verfehlten Fragen wiederholen', 'Réviser les {n} ratées', 'Revisar as {n} erradas',
        'Ôn lại {n} câu từng sai', 'Ulangi {n} yang pernah salah', 'गलत किए {n} प्रश्न दोहराएँ',
        'راجع {n} مما أخطأت فيه'],
    '제작자': [
        'Creator', '製作者', '制作者', 'Creador', 'Ersteller', 'Créateur', 'Criador', 'Người tạo',
        'Pembuat', 'निर्माता', 'المنشئ'],
    '{n}번 틀림': [
        '{n} misses', '{n}回間違え', '错 {n} 次', '{n} fallos', '{n}× verfehlt', '{n} erreurs',
        '{n} erros', 'sai {n} lần', '{n} kali salah', '{n} बार गलत', '{n} أخطاء'],
    '🎲 <b>랜덤 공부</b> · 이미 누군가 맞힌 문제만 나옵니다. 처음 푸는 문제만 적립됩니다.': [
        '🎲 <b>Random practice</b> · Only questions someone has solved. You earn on first solves.',
        '🎲 <b>ランダム練習</b> · 誰かが正解した問題だけが出ます。初回の正解だけポイントが付きます。',
        '🎲 <b>随机练习</b> · 只出已有人答对的题目。首次作答正确才有积分。',
        '🎲 <b>Práctica aleatoria</b> · Solo preguntas que alguien ya acertó. Solo ganas puntos la primera vez.',
        '🎲 <b>Zufälliges Üben</b> · Nur Fragen, die schon jemand gelöst hat. Punkte gibt es nur beim ersten Lösen.',
        '🎲 <b>Pratique aléatoire</b> · Seulement les questions déjà résolues par quelqu’un. Les points ne comptent qu’à la première résolution.',
        '🎲 <b>Prática aleatória</b> · Só perguntas que alguém já acertou. Só pontua na primeira vez.',
        '🎲 <b>Thực hành ngẫu nhiên</b> · Chỉ những câu đã có người trả lời đúng. Chỉ tính điểm lần đầu.',
        '🎲 <b>Latihan acak</b> · Hanya soal yang sudah pernah dijawab benar. Poin hanya untuk jawaban pertama.',
        '🎲 <b>यादृच्छिक अभ्यास</b> · केवल वे प्रश्न जिन्हें किसी ने सही किया हो। अंक केवल पहली बार सही करने पर।',
        '🎲 <b>ممارسة عشوائية</b> · أسئلة أجاب عنها أحدهم فقط. الرصيد لأول حل فقط.'],
    '🔥 {n}연속 정답': [
        '🔥 {n} in a row', '🔥 {n}連続正解', '🔥 连对 {n} 题', '🔥 {n} aciertos seguidos',
        '🔥 {n} richtig in Folge', '🔥 {n} bonnes réponses d’affilée', '🔥 {n} acertos seguidos',
        '🔥 Đúng {n} câu liên tiếp', '🔥 {n} benar berturut-turut', '🔥 लगातार {n} सही',
        '🔥 {n} صحيحة متتالية'],
    '🔥 {n}연속 정답 · 최고 기록!': [
        '🔥 {n} in a row · New best!', '🔥 {n}連続正解 · 自己ベスト更新！', '🔥 连对 {n} 题 · 新纪录！',
        '🔥 {n} aciertos seguidos · ¡Nuevo récord!', '🔥 {n} richtig in Folge · Neuer Rekord!',
        '🔥 {n} bonnes réponses d’affilée · Nouveau record !', '🔥 {n} acertos seguidos · Novo recorde!',
        '🔥 Đúng {n} câu liên tiếp · Kỷ lục mới!', '🔥 {n} benar berturut-turut · Rekor baru!',
        '🔥 लगातार {n} सही · नया रिकॉर्ड!', '🔥 {n} صحيحة متتالية · أفضل نتيجة!'],
    '{n}초': [
        '{n} s', '{n}秒', '{n} 秒', '{n} s', '{n} s', '{n} s', '{n} s', '{n} giây', '{n} dtk',
        '{n} सेकंड', '{n} ث'],
    '오늘 {n}문제 정답': [
        '{n} correct today', '今日 {n}問正解', '今天答对 {n} 题', '{n} aciertos hoy', 'Heute {n} richtig',
        '{n} bonnes réponses aujourd’hui', '{n} acertos hoje', 'Hôm nay đúng {n} câu',
        '{n} benar hari ini', 'आज {n} सही', '{n} صحيحة اليوم'],
    '평균 {t}': [
        'avg {t}', '平均 {t}', '平均 {t}', 'prom. {t}', 'Ø {t}', 'moy. {t}', 'média {t}', 'TB {t}',
        'rata-rata {t}', 'औसत {t}', 'المتوسط {t}'],
    '최근 7일 · {n}일 참여': [
        'Last 7 days · {n} active days', '直近7日 · {n}日参加', '最近 7 天 · 参与 {n} 天',
        'Últimos 7 días · {n} días activos', 'Letzte 7 Tage · {n} aktive Tage',
        '7 derniers jours · {n} jours actifs', 'Últimos 7 dias · {n} dias ativos',
        '7 ngày qua · hoạt động {n} ngày', '7 hari terakhir · {n} hari aktif',
        'पिछले 7 दिन · {n} दिन सक्रिय', 'آخر 7 أيام · {n} أيام نشطة'],
    '10초씩 {n}문제로 시작 티어를 정합니다.': [
        '{n} questions at 10 s each set your starting tier.',
        '10秒ずつ {n}問で開始ティアを決めます。',
        '每题 10 秒，共 {n} 题，决定你的起始等级。',
        '{n} preguntas de 10 s cada una definen tu nivel inicial.',
        '{n} Fragen mit je 10 s legen deine Startstufe fest.',
        '{n} questions de 10 s chacune déterminent votre niveau de départ.',
        '{n} perguntas de 10 s cada definem seu nível inicial.',
        '{n} câu, mỗi câu 10 giây, quyết định cấp độ khởi đầu của bạn.',
        '{n} soal masing-masing 10 dtk menentukan tingkat awalmu.',
        '10 सेकंड प्रत्येक {n} प्रश्न आपका शुरुआती स्तर तय करते हैं।',
        '{n} أسئلة بمدة 10 ثوانٍ لكل سؤال تحدد مستواك الابتدائي.'],
    '배치고사 시작 · {n}문제': [
        'Start placement · {n} questions', '腕試しテスト開始 · {n}問', '开始定级测试 · {n} 题',
        'Empezar prueba de nivel · {n} preguntas', 'Einstufungstest starten · {n} Fragen',
        'Commencer le test de niveau · {n} questions', 'Iniciar teste de nivelamento · {n} perguntas',
        'Bắt đầu kiểm tra xếp hạng · {n} câu', 'Mulai tes penempatan · {n} soal',
        'स्तर परीक्षण शुरू करें · {n} प्रश्न', 'ابدأ اختبار تحديد المستوى · {n} أسئلة'],
    '티어 경험치는 포인트·적립과 별개인 재미 요소입니다. 대신 승급전은 10초씩 {a}문제를 풀고 {b}문제를 맞혀야 통과합니다. 실패해도 경험치 {c}%로 복구되어 다시 도전할 수 있어요.': [
        'Tier XP is just for fun and separate from points. To promote, answer {a} questions at 10 s each and get {b} right. If you fail, your gauge recovers to {c}% so you can try again.',
        'ティア経験値はポイントとは別の楽しみの要素です。昇進試験は10秒ずつ{a}問を解き、{b}問正解で合格です。失敗しても経験値は{c}%まで戻り、再挑戦できます。',
        '等级经验是与积分无关的趣味要素。晋升测试为每题 10 秒共 {a} 题，需答对 {b} 题才能通过。失败后经验恢复至 {c}%，可再次挑战。',
        'La XP de nivel es un extra sin relación con los puntos. Para ascender responde {a} preguntas de 10 s cada una y acierta {b}. Si fallas, la barra vuelve al {c}% y puedes reintentar.',
        'Stufen-XP ist nur ein Spaß-Element und unabhängig von Punkten. Für eine Beförderung beantwortest du {a} Fragen mit je 10 s und brauchst {b} richtige. Bei Fehlschlag erholt sich dein Balken auf {c}%, damit du es erneut versuchen kannst.',
        'L’XP de niveau est un élément ludique, séparé des points. Pour monter, répondez à {a} questions de 10 s chacune et réussissez-en {b}. En cas d’échec, la jauge revient à {c}% pour réessayer.',
        'A XP de nível é um extra sem relação com os pontos. Para subir de nível, responda {a} perguntas de 10 s cada e acerte {b}. Se falhar, a barra volta a {c}% para tentar de novo.',
        'Kinh nghiệm cấp bậc chỉ để vui, tách biệt với điểm. Thi thăng cấp gồm {a} câu, mỗi câu 10 giây, cần đúng {b} câu. Nếu trượt, thanh kinh nghiệm hồi lại {c}% để bạn thử lại.',
        'XP tingkat hanya untuk kesenangan dan terpisah dari poin. Tes promosi berisi {a} soal @10 dtk dan kamu harus benar {b}. Jika gagal, pengalaman pulih ke {c}% untuk mencoba lagi.',
        'स्तर XP केवल मनोरंजन है और अंकों से अलग है। प्रोन्नति परीक्षा में 10 सेकंड प्रत्येक {a} प्रश्न हैं और {b} सही चाहिए। असफल होने पर अनुभव {c}% तक लौट आता है, फिर कोशिश कर सकते हैं।',
        'خبرة المستوى مجرد عنصر ترفيهي مستقل عن النقاط. اختبار الترقية {a} أسئلة بمدة 10 ثوانٍ لكل سؤال وتحتاج {b} صحيحة. عند الرسوب يعود الشريط إلى {c}% لتتمكن من المحاولة مجددًا.'],
    '내 티어({t})와 점수를 담아 링크를 만들고, 상대는 같은 {n}문제를 풀어 점수를 견줍니다.': [
        'We make a link with your tier ({t}) and score; your opponent answers the same {n} questions and the scores are compared.',
        '自分のティア（{t}）とスコアを入れたリンクを作ります。相手も同じ{n}問を解いてスコアを比べます。',
        '生成包含你的等级（{t}）和分数的链接，对方回答同样的 {n} 题后比较分数。',
        'Creamos un enlace con tu nivel ({t}) y tu puntuación; el rival responde las mismas {n} preguntas y se comparan los puntos.',
        'Wir erstellen einen Link mit deiner Stufe ({t}) und deinem Ergebnis; der Gegner beantwortet dieselben {n} Fragen und die Punkte werden verglichen.',
        'On crée un lien avec ton niveau ({t}) et ton score ; l’adversaire répond aux mêmes {n} questions et les scores sont comparés.',
        'Criamos um link com o seu nível ({t}) e sua pontuação; o adversário responde às mesmas {n} perguntas e as pontuações são comparadas.',
        'Tạo liên kết gồm cấp bậc ({t}) và điểm của bạn; đối thủ trả lời cùng {n} câu để so điểm.',
        'Kami buat tautan berisi tingkat ({t}) dan skormu; lawan menjawab {n} soal yang sama lalu skor dibandingkan.',
        'आपके स्तर ({t}) और अंक के साथ लिंक बनता है; प्रतिद्वंद्वी वही {n} प्रश्न हल करता है और अंकों की तुलना होती है।',
        'ننشئ رابطًا يحمل مستواك ({t}) ونتيجتك؛ يجيب الخصم عن الأسئلة {n} نفسها ثم تُقارن النتائج.'],
    '전적 {w}승 {d}무 {l}패 · 점수·적립과는 무관한 재미 대결입니다.': [
        'Record {w}W {d}D {l}L · just for fun, no points involved.',
        '戦績 {w}勝 {d}分 {l}敗 · ポイントとは無関係の楽しい対決です。',
        '战绩 {w}胜 {d}平 {l}负 · 与积分无关的趣味对决。',
        'Balance {w}G {d}E {l}P · duelo divertido sin relación con los puntos.',
        'Bilanz {w}S {d}U {l}N · ein Spaß-Duell ohne Punkte.',
        'Bilan {w}V {d}N {l}D · duel ludique sans rapport avec les points.',
        'Desempenho {w}V {d}E {l}D · duelo só por diversão, sem pontos.',
        'Thành tích {w} thắng {d} hòa {l} thua · đấu cho vui, không liên quan điểm.',
        'Rekor {w}M {d}S {l}K · duel seru tanpa kaitannya dengan poin.',
        'रिकॉर्ड {w}जीत {d}ड्रॉ {l}हार · अंकों से अलग मजेदार मुकाबला।',
        'السجل {w} فوز {d} تعادل {l} خسارة · مباراة للتسلية لا علاقة لها بالنقاط.'],
    '{r}이 이번 주 약점이에요 — {n}문제 중 {c}문제 정답({a}%). 같은 분야 3문제만 더 풀어 보세요.': [
        '{r} is your weak spot this week — {c} of {n} correct ({a}%). Solve three more in the same field.',
        '今週の弱点は{r}です — {n}問中{c}問正解（{a}%）。同じ分野をあと3問解いてみましょう。',
        '本周的弱项是{r} — {n} 题中答对 {c} 题（{a}%）。再做 3 道同领域的题。',
        '{r} es tu punto débil esta semana — {c} de {n} correctas ({a}%). Resuelve tres más del mismo campo.',
        '{r} ist diese Woche deine Schwachstelle — {c} von {n} richtig ({a}%). Löse noch drei aus demselben Bereich.',
        '{r} est ton point faible cette semaine — {c} sur {n} correctes ({a}%). Résous trois questions de plus dans le même domaine.',
        '{r} é seu ponto fraco esta semana — {c} de {n} corretas ({a}%). Resolva mais três do mesmo campo.',
        '{r} là điểm yếu tuần này của bạn — đúng {c}/{n} ({a}%). Hãy giải thêm 3 câu cùng lĩnh vực.',
        '{r} adalah titik lemahmu minggu ini — benar {c} dari {n} ({a}%). Kerjakan 3 soal lagi di bidang yang sama.',
        'इस सप्ताह आपकी कमजोर कड़ी {r} है — {n} में {c} सही ({a}%)। उसी क्षेत्र के 3 प्रश्न और हल करें।',
        'نقطة ضعفك هذا الأسبوع هي {r} — {c} من {n} صحيحة ({a}%). حل ثلاثة أسئلة أخرى في المجال نفسه.'],
    '이번 주 정답률 {a}% — 현장 감각이 살아 있어요.': [
        '{a}% correct this week — your field instincts are sharp.',
        '今週の正答率{a}% — 現場の感覚が研ぎ澄まされています。',
        '本周正确率 {a}% — 现场直觉很敏锐。',
        '{a}% de acierto esta semana — tu instinto de campo está afinado.',
        'Diese Woche {a}% richtig — dein Gespür fürs Feld ist wach.',
        '{a}% de bonnes réponses cette semaine — votre instinct de terrain est vif.',
        '{a}% de acerto esta semana — seu instinto de campo está afiado.',
        '{a}% đúng tuần này — trực giác hiện trường của bạn đang nhạy bén.',
        '{a}% benar minggu ini — insting lapanganmu masih tajam.',
        'इस सप्ताह {a}% सही — आपकी फील्ड समझ तेज है।',
        '{a}% صحيحة هذا الأسبوع — حسّك الميداني حاضر.'],
    '가장 약한 {r}만 보완하면 더 올라갑니다.': [
        ' Cover your weakest one, {r}, to climb higher.',
        '最も弱点の{r}だけ補えばさらに上がります。',
        '补强最弱的{r}，还能再提升。',
        ' Refuerza {r}, el más débil, y subirás más.',
        ' Stärke nur das schwächste Feld {r} und du kletterst weiter.',
        ' Renforce le plus faible, {r}, pour monter encore.',
        ' Reforce apenas o mais fraco, {r}, e suba mais.',
        ' Bổ sung phần yếu nhất là {r} để tiến xa hơn.',
        ' Perkuat yang paling lemah, {r}, agar makin naik.',
        ' केवल सबसे कमजोर {r} को सुधारें तो और ऊपर जाएंगे।',
        ' عزّز أضعف مجال وهو {r} لترتفع أكثر.'],
    '이번 주 {n}일 풀었어요. 꾸준함이 정답률보다 오래 갑니다.': [
        'You practised on {n} days this week. Consistency outlasts accuracy.',
        '今週は{n}日解きました。続けることが正答率より長く効きます。',
        '本周参与了 {n} 天。坚持比正确率走得更远。',
        'Has practicado {n} días esta semana. La constancia dura más que el porcentaje.',
        'Diese Woche an {n} Tagen geübt. Beständigkeit hält länger als die Genauigkeit.',
        'Vous avez pratiqué {n} jours cette semaine. La régularité dure plus que le pourcentage.',
        'Você praticou em {n} dias esta semana. A constância dura mais que a taxa de acerto.',
        'Tuần này bạn đã làm {n} ngày. Duy trì đều đặn bền hơn tỷ lệ đúng.',
        'Kamu berlatih {n} hari minggu ini. Konsistensi lebih awet daripada persentase benar.',
        'इस सप्ताह आपने {n} दिन हल किया। निरंतरता सटीकता से ज़्यादा टिकती है।',
        'تدربت {n} أيام هذا الأسبوع. الاستمرار يدوم أطول من نسبة الإجابات الصحيحة.'],
    '이번 주 {n}문제 · 정답률 {a}%. 하루 3문제면 다음 주에 비교가 됩니다.': [
        '{n} questions this week · {a}% correct. Three a day and next week you get a comparison.',
        '今週 {n}問 · 正答率{a}%。1日3問なら来週から比較できます。',
        '本周 {n} 题 · 正确率 {a}%。每天 3 题，下周就能对比。',
        '{n} preguntas esta semana · {a}% de acierto. Con tres al día tendrás comparativa la próxima semana.',
        '{n} Fragen diese Woche · {a}% richtig. Drei am Tag und nächste Woche gibt es einen Vergleich.',
        '{n} questions cette semaine · {a}% de réussite. Trois par jour et la semaine prochaine vous pourrez comparer.',
        '{n} perguntas esta semana · {a}% de acerto. Com três por dia, na próxima semana já dá para comparar.',
        'Tuần này {n} câu · đúng {a}%. Mỗi ngày 3 câu thì tuần sau sẽ có dữ liệu so sánh.',
        '{n} soal minggu ini · {a}% benar. Tiga soal sehari agar minggu depan bisa dibandingkan.',
        'इस सप्ताह {n} प्रश्न · {a}% सही। रोज़ 3 प्रश्न करें तो अगले सप्ताह तुलना मिलेगी।',
        '{n} سؤالًا هذا الأسبوع · {a}% صحيحة. ثلاثة يوميًا تعطيك مقارنة الأسبوع القادم.'],
    '⚡ 출퇴근 카드 · {n}장': [
        '⚡ Commute cards · {n}', '⚡ 通勤カード · {n}枚', '⚡ 通勤卡 · {n} 张', '⚡ Tarjetas de viaje · {n}',
        '⚡ Pendelkarten · {n}', '⚡ Cartes de trajet · {n}', '⚡ Cartões de trajeto · {n}',
        '⚡ Thẻ đi lại · {n} thẻ', '⚡ Kartu perjalanan · {n} kartu', '⚡ यात्रा कार्ड · {n}',
        '⚡ بطاقات التنقل · {n}'],
    '정답 적립 · {r}': [
        'Correct · {r}', '正解クレジット · {r}', '答对积分 · {r}', 'Acierto · {r}', 'Richtig · {r}',
        'Bonne réponse · {r}', 'Acerto · {r}', 'Trả lời đúng · {r}', 'Jawaban benar · {r}',
        'सही उत्तर · {r}', 'إجابة صحيحة · {r}'],
    '정답 · 너무 빠른 제출(적립 제외) · {r}': [
        'Correct · too fast (no credit) · {r}', '正解 · 速すぎる (クレジットなし) · {r}',
        '正确 · 太快（不计分） · {r}', 'Correcto · demasiado rápido (sin crédito) · {r}',
        'Richtig · zu schnell (keine Gutschrift) · {r}', 'Correct · trop rapide (pas de crédit) · {r}',
        'Correto · rápido demais (sem crédito) · {r}', 'Đúng · quá nhanh (không tính điểm) · {r}',
        'Benar · terlalu cepat (tanpa kredit) · {r}', 'सही · बहुत तेज़ (कोई श्रेय नहीं) · {r}',
        'صحيح · سريع جدًا (بدون رصيد) · {r}'],
    '복습 완료 · {r}': [
        'Review done · {r}', '復習完了 · {r}', '复习完成 · {r}', 'Repaso hecho · {r}',
        'Wiederholung fertig · {r}', 'Révision faite · {r}', 'Revisão concluída · {r}',
        'Ôn tập xong · {r}', 'Ulasan selesai · {r}', 'दोहराव पूरा · {r}', 'اكتملت المراجعة · {r}'],
    '오늘의 {n}문제 완료': [
        "Today's {n} questions done", '今日の{n}問を完了', '完成今日 {n} 题', 'Hechas las {n} de hoy',
        'Heutige {n} Fragen erledigt', 'Les {n} questions du jour terminées',
        'As {n} perguntas de hoje concluídas', 'Hoàn thành {n} câu hôm nay', 'Selesai {n} soal hari ini',
        'आज के {n} प्रश्न पूरे', 'أتممت أسئلة اليوم {n}'],
    '오늘의 {n}문제 완료 · 오늘 이미 지급': [
        "Today's {n} questions done · already paid today", '今日の{n}問を完了 · 本日は支給済み',
        '完成今日 {n} 题 · 今日已发放', 'Hechas las {n} de hoy · ya acreditado hoy',
        'Heutige {n} Fragen erledigt · heute schon gutgeschrieben',
        'Les {n} questions du jour terminées · déjà crédité aujourd’hui',
        'As {n} perguntas de hoje concluídas · já creditado hoje',
        'Hoàn thành {n} câu hôm nay · hôm nay đã trả', 'Selesai {n} soal hari ini · sudah dibayarkan hari ini',
        'आज के {n} प्रश्न पूरे · आज ही दिया जा चुका', 'أتممت أسئلة اليوم {n} · صُرف اليوم'],
    '언더바디 · 리어 플로워 메리지': [
        'Underbody · Rear floor marriage', 'アンダーボディ・リアフロア結合', '下车体 · 后地板拼合',
        'Bajocarrocería · Unión de piso trasero', 'Unterboden · Heckboden-Hochzeit',
        'Bas de caisse · Mariage plancher arrière', 'Subcarroceria · Casamento do piso traseiro',
        'Gầm xe · Ghép sàn sau', 'Underbody · Penyatuan lantai belakang', 'अंडरबॉडी · रियर फ्लोर मैरिज',
        'الهيكل السفلي · دمج الأرضية الخلفية'],
    '리어 메리지(프레임·판넬)': [
        'Rear marriage (frame · panel)', 'リアメインメリッジ（フレーム・パネル）', '后部拼合（车架·面板）',
        'Unión trasera (bastidor · panel)', 'Heck-Hochzeit (Rahmen · Paneel)',
        'Mariage arrière (châssis · panneau)', 'Casamento traseiro (chassi · painel)',
        'Ghép phần sau (khung · tấm)', 'Penyatuan belakang (rangka · panel)',
        'रियर मैरिज (फ्रेम · पैनल)', 'الدمج الخلفي (الإطار · اللوحة)'],
    '사이드 합류': [
        'Side merge', 'サイド合流', '侧围合流', 'Encuentro lateral', 'Seiten-Zusammenführung',
        'Jonction latérale', 'Junção lateral', 'Ghép phần hông', 'Penyatuan samping', 'साइड विलय',
        'التقاء الجانب'],
}

# 2차 — 깊은 화면(첫 방문 튜토리얼·티어 배치고사·맞짱) 스캔에서 추가로 찾은 31문구
T2 = {
    '전문 방 정답 <b>+5P</b> · 무료 방(상식·넌센스) <b>+1P</b>': [
        'Expert room correct <b>+5P</b> · Free room (trivia) <b>+1P</b>',
        '専門ルーム正解 <b>+5P</b> · 無料ルーム（常識・ナンセンス）<b>+1P</b>',
        '专业房间答对 <b>+5P</b> · 免费房间（常识·脑筋急转弯）<b>+1P</b>',
        'Acierto en sala experta <b>+5P</b> · Sala gratis (trivia) <b>+1P</b>',
        'Richtig im Expertenraum <b>+5P</b> · Gratisraum (Trivia) <b>+1P</b>',
        'Bonne réponse salle expert <b>+5P</b> · Salle gratuite (devinettes) <b>+1P</b>',
        'Acerto em sala especialista <b>+5P</b> · Sala grátis (trivia) <b>+1P</b>',
        'Đúng ở phòng chuyên môn <b>+5P</b> · Phòng miễn phí (đố vui) <b>+1P</b>',
        'Benar di ruang ahli <b>+5P</b> · Ruang gratis (kuis iseng) <b>+1P</b>',
        'विशेष कमरे में सही <b>+5P</b> · मुफ़्त कमरा (सामान्य ज्ञान) <b>+1P</b>',
        'إجابة صحيحة في الغرفة المتخصصة <b>+5P</b> · الغرفة المجانية (ثقافة عامة) <b>+1P</b>'],
    '홈의 <b>틀린 문제 다시 풀기</b> · 맞히면 하루 3문제까지 <b>+1P</b>': [
        'On home, <b>retry your misses</b> · up to 3 a day when solved for <b>+1P</b>',
        'ホームの<b>間違えた問題をやり直す</b> · 正解すると1日3問まで<b>+1P</b>',
        '在首页<b>重做做错的题</b> · 每天答对最多 3 题可得 <b>+1P</b>',
        'En inicio, <b>rehacer las falladas</b> · hasta 3 al día si aciertas por <b>+1P</b>',
        'Auf der Startseite <b>verfehlte Fragen wiederholen</b> · bis zu 3 pro Tag, wenn richtig, für <b>+1P</b>',
        'Sur l’accueil, <b>refaire les questions ratées</b> · jusqu’à 3 par jour réussies pour <b>+1P</b>',
        'Em início, <b>refazer as erradas</b> · até 3 por dia acertando para <b>+1P</b>',
        'Ở trang chủ, <b>làm lại câu sai</b> · đúng tối đa 3 câu/ngày để được <b>+1P</b>',
        'Di beranda, <b>ulangi soal yang salah</b> · benar hingga 3 soal sehari untuk <b>+1P</b>',
        'होम पर <b>गलत प्रश्न फिर से हल करें</b> · सही करने पर प्रतिदिन 3 तक <b>+1P</b>',
        'في الرئيسية <b>أعد حل ما أخطأت فيه</b> · حتى 3 يوميًا عند الإجابة الصحيحة بـ <b>+1P</b>'],
    '7일 연속 출석하면 <b>유료 챕터 24시간 열람권</b> 1장': [
        'A 7-day streak gives <b>a 24-hour pass for a paid chapter</b>',
        '7日連続で出席すると<b>有料チャプター24時間閲覧券</b>が1枚もらえます',
        '连续出勤 7 天可获得 <b>付费章节 24 小时阅读券</b> 1 张',
        'Con 7 días seguidos ganas <b>un pase de 24 h para un capítulo de pago</b>',
        'Bei 7 Tagen in Folge gibt es <b>einen 24-Stunden-Pass für ein kostenpflichtiges Kapitel</b>',
        '7 jours d’affilée donnent <b>un pass 24 h pour un chapitre payant</b>',
        'Com 7 dias seguidos você ganha <b>um passe de 24 h para um capítulo pago</b>',
        'Điểm danh 7 ngày liên tiếp nhận <b>1 vé đọc chương trả phí 24 giờ</b>',
        'Hadir 7 hari berturut-turut dapat <b>1 tiket baca bab berbayar 24 jam</b>',
        '7 दिन लगातार उपस्थिति पर <b>भुगतान अध्याय 24 घंटे का पास</b> 1 मिलता है',
        '7 أيام متتالية حضور تمنحك <b>تصريح قراءة 24 ساعة لفصل مدفوع</b>'],
    '하루 3문제까지 출제 · <b>유익함 2개</b>를 받으면 전자책에 수록': [
        'Ask up to 3 questions a day · get <b>2 helpful votes</b> to enter the eBook',
        '1日3問まで出題 · <b>役に立つ 2票</b>を得ると電子書籍に収録',
        '每天最多出题 3 题 · 获得 <b>2 个有用</b> 即收录电子书',
        'Hasta 3 preguntas al día · con <b>2 votos útiles</b> entra en el eBook',
        'Bis zu 3 Fragen pro Tag · mit <b>2 hilfreichen Stimmen</b> ins eBook',
        'Jusqu’à 3 questions par jour · avec <b>2 votes utiles</b>, intégrée à l’eBook',
        'Até 3 perguntas por dia · com <b>2 votos úteis</b> entra no eBook',
        'Đăng tối đa 3 câu/ngày · được <b>2 lượt hữu ích</b> sẽ vào sách điện tử',
        'Tanya hingga 3 soal sehari · dapat <b>2 suara bermanfaat</b> masuk eBook',
        'प्रतिदिन 3 प्रश्न तक पूछें · <b>2 उपयोगी</b> वोट मिलने पर ई-बुक में शामिल',
        'انشر حتى 3 أسئلة يوميًا · احصل على <b>تصويتين مفيدين</b> لتدخل الكتاب'],
    '누가 내 문제를 틀리면 알림과 함께 <b>방어 +1P</b>': [
        'When someone misses your question you get an alert and <b>defence +1P</b>',
        '誰かが自分の問題を間違えると通知と<b>防御 +1P</b>',
        '有人答错你的题时会收到通知和 <b>防御 +1P</b>',
        'Si alguien falla tu pregunta, recibes aviso y <b>defensa +1P</b>',
        'Verfehlt jemand deine Frage, gibt es eine Meldung und <b>Verteidigung +1P</b>',
        'Si quelqu’un rate ta question, tu reçois une alerte et <b>défense +1P</b>',
        'Se alguém errar sua pergunta, você recebe aviso e <b>defesa +1P</b>',
        'Ai làm sai câu hỏi của bạn sẽ nhận thông báo và <b>phòng thủ +1P</b>',
        'Jika ada yang salah di soalmu, muncul notifikasi dan <b>pertahanan +1P</b>',
        'जब कोई आपका प्रश्न गलत करता है तो सूचना मिलती है और <b>रक्षा +1P</b>',
        'إذا أخطأ أحد في سؤالك يصلك إشعار و<b>دفاع +1P</b>'],
    '책에 {v}문제 이상 실리면 <b>검증 출제자</b> 배지': [
        'Get {v} or more questions into the book for the <b>verified author</b> badge',
        '本に{v}問以上収録されると<b>検証済み著者</b>バッジ',
        '书中有 {v} 题以上收录即可获得<b>认证出题者</b>徽章',
        'Con {v} o más preguntas en el libro ganas la insignia de <b>autor verificado</b>',
        'Ab {v} Fragen im Buch gibt es das Abzeichen <b>geprüfter Autor</b>',
        'À partir de {v} questions dans le livre, badge <b>auteur vérifié</b>',
        'Com {v} ou mais perguntas no livro, você ganha o selo <b>autor verificado</b>',
        'Có từ {v} câu trong sách sẽ nhận huy hiệu <b>người ra đề đã xác minh</b>',
        'Dengan {v} soal atau lebih di buku, dapat lencana <b>penyusun terverifikasi</b>',
        'पुस्तक में {v} या अधिक प्रश्न होने पर <b>सत्यापित लेखक</b> बैज मिलता है',
        'عند وجود {v} سؤالًا أو أكثر في الكتاب تحصل على شارة <b>مؤلف موثّق</b>'],
    '최고 티어 · {t}': [
        'Top tier · {t}', '最高ティア · {t}', '最高等级 · {t}', 'Nivel máximo · {t}', 'Höchste Stufe · {t}',
        'Niveau max · {t}', 'Nível máximo · {t}', 'Cấp cao nhất · {t}', 'Tingkat tertinggi · {t}',
        'शीर्ष स्तर · {t}', 'أعلى مستوى · {t}'],
    '{t} · XP {n}%': ['{t} · XP {n}%'] * 11,
    '{t} 승급까지 {n} XP': [
        '{n} XP to promote to {t}', '{t}昇進まで {n} XP', '晋升到 {t} 还需 {n} XP', '{n} XP para ascender a {t}',
        '{n} XP bis zur Beförderung zu {t}', '{n} XP pour passer {t}', '{n} XP para subir a {t}',
        'Còn {n} XP để thăng lên {t}', '{n} XP lagi untuk naik ke {t}', '{t} में पदोन्नति के लिए {n} XP और',
        '{n} XP للترقي إلى {t}'],
    '게이지가 100%가 되면 승급전이 열립니다. 정답 1문제마다 +{n} XP': [
        'The promotion test opens at 100% gauge. Each correct answer adds +{n} XP',
        'ゲージが100%になると昇進試験が開きます。正解1問ごとに+{n} XP',
        '进度满 100% 时开启晋升测试。每答对 1 题 +{n} XP',
        'La prueba de ascenso se abre al 100% de la barra. Cada acierto suma +{n} XP',
        'Bei 100 % öffnet sich der Beförderungstest. Jede richtige Antwort gibt +{n} XP',
        'Le test de promotion s’ouvre à 100 % de jauge. Chaque bonne réponse ajoute +{n} XP',
        'O teste de promoção abre com a barra em 100%. Cada acerto soma +{n} XP',
        'Thanh đạt 100% sẽ mở kỳ thi thăng cấp. Mỗi câu đúng được +{n} XP',
        'Tes promosi terbuka saat bar 100%. Setiap jawaban benar menambah +{n} XP',
        'गेज 100% होने पर पदोन्नति परीक्षा खुलती है। हर सही उत्तर पर +{n} XP',
        'يفتح اختبار الترقية عند اكتمال المؤشر 100%. كل إجابة صحيحة تضيف +{n} XP'],
    '{n}번 도전': [
        '{n} attempts', '{n}回挑戦', '挑战 {n} 次', '{n} intentos', '{n} Versuche', '{n} essais',
        '{n} tentativas', '{n} lần thử', '{n} kali coba', '{n} प्रयास', '{n} محاولات'],
    '정답 {n}': [
        '{n} correct', '正解 {n}', '答对 {n}', '{n} correctas', '{n} richtig', '{n} bonnes', '{n} certas',
        'Đúng {n}', 'Benar {n}', '{n} सही', '{n} صحيحة'],
    '10초씩 {a}문제 · 시작 티어를 정합니다. 점수·포인트와는 무관합니다.': [
        '{a} questions at 10 s each · Sets your starting tier. No effect on points.',
        '10秒ずつ{a}問 · 開始ティアを決めます。得点・ポイントとは無関係です。',
        '每题 10 秒共 {a} 题 · 决定起始等级。与积分无关。',
        '{a} preguntas de 10 s cada una · Define tu nivel inicial. Sin relación con los puntos.',
        '{a} Fragen mit je 10 s · Legt deine Startstufe fest. Ohne Einfluss auf Punkte.',
        '{a} questions de 10 s chacune · Détermine votre niveau de départ. Sans effet sur les points.',
        '{a} perguntas de 10 s cada · Define seu nível inicial. Sem relação com pontos.',
        '{a} câu, mỗi câu 10 giây · Quyết định cấp khởi đầu. Không liên quan điểm.',
        '{a} soal @10 dtk · Menentukan tingkat awal. Tidak terkait poin.',
        '10 सेकंड प्रत्येक {a} प्रश्न · शुरुआती स्तर तय करते हैं। अंकों से कोई संबंध नहीं।',
        '{a} أسئلة بمدة 10 ثوانٍ لكل سؤال · تحدد مستواك الابتدائي. لا علاقة لها بالنقاط.'],
    '10초씩 {a}문제 · {b}문제를 맞히면 승급합니다. 점수·포인트와는 무관합니다.': [
        '{a} questions at 10 s each · Get {b} right to promote. No effect on points.',
        '10秒ずつ{a}問 · {b}問正解で昇進します。得点・ポイントとは無関係です。',
        '每题 10 秒共 {a} 题 · 答对 {b} 题即可晋升。与积分无关。',
        '{a} preguntas de 10 s cada una · Acierta {b} para ascender. Sin relación con los puntos.',
        '{a} Fragen mit je 10 s · {b} richtig zum Aufsteigen. Ohne Einfluss auf Punkte.',
        '{a} questions de 10 s chacune · {b} bonnes réponses pour monter. Sans effet sur les points.',
        '{a} perguntas de 10 s cada · Acerte {b} para subir de nível. Sem relação com pontos.',
        '{a} câu, mỗi câu 10 giây · Đúng {b} câu để thăng cấp. Không liên quan điểm.',
        '{a} soal @10 dtk · Benar {b} untuk naik tingkat. Tidak terkait poin.',
        '10 सेकंड प्रत्येक {a} प्रश्न · {b} सही पर पदोन्नति। अंकों से कोई संबंध नहीं।',
        '{a} أسئلة بمدة 10 ثوانٍ لكل سؤال · أجب عن {b} منها بشكل صحيح للترقي. لا علاقة لها بالنقاط.'],
    '배치고사 {a} / {b}': [
        'Placement {a} / {b}', '腕試しテスト {a} / {b}', '定级测试 {a} / {b}', 'Prueba de nivel {a} / {b}',
        'Einstufungstest {a} / {b}', 'Test de niveau {a} / {b}', 'Teste de nivelamento {a} / {b}',
        'Kiểm tra xếp hạng {a} / {b}', 'Tes penempatan {a} / {b}', 'स्तर परीक्षण {a} / {b}',
        'اختبار تحديد المستوى {a} / {b}'],
    '시작 티어는 <b>{t}</b>입니다.': [
        'Your starting tier is <b>{t}</b>.', '開始ティアは<b>{t}</b>です。', '你的起始等级是 <b>{t}</b>。',
        'Tu nivel inicial es <b>{t}</b>.', 'Deine Startstufe ist <b>{t}</b>.',
        'Votre niveau de départ est <b>{t}</b>.', 'Seu nível inicial é <b>{t}</b>.',
        'Cấp khởi đầu của bạn là <b>{t}</b>.', 'Tingkat awalmu adalah <b>{t}</b>.',
        'आपका शुरुआती स्तर <b>{t}</b> है।', 'مستواك الابتدائي هو <b>{t}</b>.'],
    '이제 문제를 맞힐 때마다 게이지가 차오릅니다. 100%가 되면 3판 2선승 승급전이 열립니다.': [
        'Now every correct answer fills your gauge. At 100% the best-of-three promotion test opens.',
        'これから正解するたびにゲージがたまります。100%になると3本勝負の昇進試験が開きます。',
        '之后每答对一题进度就会上涨。满 100% 时开启三局两胜的晋升测试。',
        'Ahora cada acierto llena la barra. Al 100% se abre la prueba de ascenso al mejor de tres.',
        'Jede richtige Antwort füllt jetzt deinen Balken. Bei 100 % öffnet sich der Beförderungstest im Best-of-Three.',
        'Chaque bonne réponse remplit désormais votre jauge. À 100 %, le test de promotion en trois manches s’ouvre.',
        'Agora cada acerto enche a barra. Em 100% abre o teste de promoção melhor de três.',
        'Giờ mỗi câu đúng sẽ tích đầy thanh. Đạt 100% sẽ mở kỳ thi thăng cấp thắng 2 trong 3.',
        'Sekarang setiap jawaban benar mengisi bar. Saat 100% terbuka tes promosi best-of-three.',
        'अब हर सही उत्तर पर गेज भरता है। 100% पर तीन में दो जीत वाली पदोन्नति परीक्षा खुलती है।',
        'الآن كل إجابة صحيحة تملأ المؤشر. عند 100% يفتح اختبار الترقية (الفوز بجولتين من ثلاث).'],
    '한 문제 차이': [
        'One question short', 'あと1問', '差一题', 'A una pregunta', 'Eine Frage fehlt',
        'À une question près', 'Faltou uma pergunta', 'Thiếu đúng một câu', 'Kurang satu soal',
        'बस एक प्रश्न कम', 'سؤال واحد ينقص'],
    '승급에는 {n}문제가 필요합니다': [
        'Promotion needs {n} correct answers', '昇進には{n}問の正解が必要です', '晋升需要答对 {n} 题',
        'El ascenso requiere {n} aciertos', 'Für die Beförderung brauchst du {n} richtige Antworten',
        'La promotion demande {n} bonnes réponses', 'A promoção exige {n} acertos',
        'Thăng cấp cần đúng {n} câu', 'Promosi butuh {n} jawaban benar',
        'पदोन्नति के लिए {n} सही उत्तर चाहिए', 'الترقية تحتاج {n} إجابات صحيحة'],
    '경험치가 {n}%로 복구됐어요. 문제를 더 맞혀 게이지를 다시 채우면 바로 재도전할 수 있습니다.': [
        'Your XP recovered to {n}%. Answer more correctly to refill the gauge and try again right away.',
        '経験値は{n}%まで回復しました。もっと正解してゲージを埋めればすぐ再挑戦できます。',
        '经验已恢复到 {n}%。再答对几题把进度填满，就能马上再挑战。',
        'La XP se recuperó al {n}%. Acierta más para llenar la barra y volver a intentarlo enseguida.',
        'Deine XP sind auf {n}% zurückgesetzt. Beantworte mehr richtig, fülle den Balken und tritt sofort wieder an.',
        'L’XP est revenue à {n}%. Répondez juste pour remplir la jauge et retentez tout de suite.',
        'A XP voltou para {n}%. Acerte mais para encher a barra e tente de novo na hora.',
        'Kinh nghiệm hồi lại {n}%. Hãy đúng thêm để đầy thanh và thử lại ngay.',
        'XP kembali ke {n}%. Jawab lebih banyak dengan benar agar bar penuh dan langsung coba lagi.',
        'अनुभव {n}% पर लौट आया। और सही कर के गेज भरें और तुरंत फिर कोशिश करें।',
        'عادت الخبرة إلى {n}%. أجب عن المزيد بشكل صحيح لملء المؤشر وإعادة المحاولة فورًا.'],
    '🧰 내 작업실: {w}': [
        '🧰 My workshop: {w}', '🧰 マイ作業場: {w}', '🧰 我的工坊：{w}', '🧰 Mi taller: {w}',
        '🧰 Meine Werkstatt: {w}', '🧰 Mon atelier : {w}', '🧰 Minha oficina: {w}', '🧰 Xưởng của tôi: {w}',
        '🧰 Bengkelku: {w}', '🧰 मेरी कार्यशाला: {w}', '🧰 ورشتي: {w}'],
    '스마트 팩토리 · 로봇 {n}대 · 설비 {m}종': [
        'Smart factory · {n} robots · {m} machines', 'スマート工場 · ロボット{n}台 · 設備{m}種',
        '智能工厂 · 机器人 {n} 台 · 设备 {m} 种', 'Fábrica inteligente · {n} robots · {m} equipos',
        'Smart Factory · {n} Roboter · {m} Anlagen', 'Usine intelligente · {n} robots · {m} équipements',
        'Fábrica inteligente · {n} robôs · {m} equipamentos', 'Nhà máy thông minh · {n} robot · {m} thiết bị',
        'Pabrik pintar · {n} robot · {m} mesin', 'स्मार्ट फैक्ट्री · {n} रोबोट · {m} उपकरण',
        'المصنع الذكي · {n} روبوت · {m} معدات'],
    '⚔️ 1:1 맞짱 준비 · {i} / {n}': [
        '⚔️ 1:1 duel prep · {i} / {n}', '⚔️ 1:1 対決の準備 · {i} / {n}', '⚔️ 1:1 对决准备 · {i} / {n}',
        '⚔️ Preparando duelo 1:1 · {i} / {n}', '⚔️ 1:1-Duell vorbereiten · {i} / {n}',
        '⚔️ Préparation du duel 1:1 · {i} / {n}', '⚔️ Preparando duelo 1:1 · {i} / {n}',
        '⚔️ Chuẩn bị đấu 1:1 · {i} / {n}', '⚔️ Siapkan duel 1:1 · {i} / {n}',
        '⚔️ 1:1 मुकाबले की तैयारी · {i} / {n}', '⚔️ تحضير مباراة 1:1 · {i} / {n}'],
    '⚔️ {u}님과의 맞짱 · {i} / {n}': [
        '⚔️ Duel with {u} · {i} / {n}', '⚔️ {u}さんとの対決 · {i} / {n}', '⚔️ 与 {u} 的对决 · {i} / {n}',
        '⚔️ Duelo con {u} · {i} / {n}', '⚔️ Duell mit {u} · {i} / {n}', '⚔️ Duel avec {u} · {i} / {n}',
        '⚔️ Duelo com {u} · {i} / {n}', '⚔️ Đấu với {u} · {i} / {n}', '⚔️ Duel dengan {u} · {i} / {n}',
        '⚔️ {u} के साथ मुकाबला · {i} / {n}', '⚔️ مباراة مع {u} · {i} / {n}'],
    '내 정답 {n}': [
        'My correct: {n}', '自分の正解 {n}', '我答对 {n}', 'Mis aciertos: {n}', 'Meine richtigen: {n}',
        'Mes bonnes : {n}', 'Meus acertos: {n}', 'Đúng của tôi: {n}', 'Benarku: {n}', 'मेरे सही: {n}',
        'صحيحة لي: {n}'],
    '내가 먼저 {n}문제를 풀고 도전장 링크를 만들어요. 점수·적립과는 무관합니다.': [
        'I answer {n} questions first and make a challenge link. It does not affect points.',
        '先に自分が{n}問を解いて挑戦状リンクを作ります。得点・ポイントとは無関係です。',
        '我先答 {n} 题并生成挑战链接。与积分无关。',
        'Respondo primero {n} preguntas y creo el enlace de reto. Sin relación con los puntos.',
        'Ich beantworte zuerst {n} Fragen und erstelle einen Herausforderungslink. Ohne Einfluss auf Punkte.',
        'Je réponds d’abord à {n} questions et je crée un lien de défi. Sans effet sur les points.',
        'Respondo primeiro {n} perguntas e crio o link do desafio. Sem relação com pontos.',
        'Tôi trả lời {n} câu trước rồi tạo liên kết thách đấu. Không liên quan điểm.',
        'Aku menjawab {n} soal dulu lalu membuat tautan tantangan. Tidak terkait poin.',
        'मैं पहले {n} प्रश्न हल करके चुनौती लिंक बनाता हूँ। अंकों से कोई संबंध नहीं।',
        'أجيب أولًا عن {n} أسئلة ثم أنشئ رابط التحدي. لا علاقة له بالنقاط.'],
    '{u}님의 점수는 <b>{s} / {n}</b> · 같은 {n}문제를 10초씩 풀어 보세요.': [
        "{u}'s score is <b>{s} / {n}</b> · Answer the same {n} questions at 10 s each.",
        '{u}さんのスコアは<b>{s} / {n}</b> · 同じ{n}問を10秒ずつ解いてみましょう。',
        '{u} 的得分是 <b>{s} / {n}</b> · 来答同样的 {n} 题，每题 10 秒。',
        'La puntuación de {u} es <b>{s} / {n}</b> · Responde las mismas {n} preguntas a 10 s cada una.',
        '{u}s Ergebnis ist <b>{s} / {n}</b> · Beantworte dieselben {n} Fragen mit je 10 s.',
        'Le score de {u} est <b>{s} / {n}</b> · Répondez aux mêmes {n} questions de 10 s chacune.',
        'A pontuação de {u} é <b>{s} / {n}</b> · Responda às mesmas {n} perguntas a 10 s cada.',
        'Điểm của {u} là <b>{s} / {n}</b> · Hãy giải cùng {n} câu, mỗi câu 10 giây.',
        'Skor {u} adalah <b>{s} / {n}</b> · Jawab {n} soal yang sama @10 dtk.',
        '{u} का स्कोर <b>{s} / {n}</b> है · वही {n} प्रश्न 10 सेकंड प्रत्येक में हल करें।',
        'نتيجة {u} هي <b>{s} / {n}</b> · أجب عن الأسئلة {n} نفسها بمدة 10 ثوانٍ لكل سؤال.'],
    '맞짱은 점수·적립과 무관한 재미 대결입니다 · 전적 {w}승 {d}무 {l}패': [
        'Duels are just for fun · record {w}W {d}D {l}L', '対決は得点と無関係の楽しい勝負です · 戦績 {w}勝 {d}分 {l}敗',
        '对决与积分无关，纯属娱乐 · 战绩 {w}胜 {d}平 {l}负', 'Los duelos son solo diversión · balance {w}G {d}E {l}P',
        'Duelle sind nur Spaß · Bilanz {w}S {d}U {l}N', 'Les duels sont juste pour le fun · bilan {w}V {d}N {l}D',
        'Duelos são só diversão · desempenho {w}V {d}E {l}D', 'Đấu là cho vui · thành tích {w} thắng {d} hòa {l} thua',
        'Duel hanya untuk seru · rekor {w}M {d}S {l}K', 'मुकाबले केवल मज़े के लिए हैं · रिकॉर्ड {w}जीत {d}ड्रॉ {l}हार',
        'المباريات للتسلية فقط · السجل {w} فوز {d} تعادل {l} خسارة'],
    '수첩 종류': [
        'Notebook type', 'ノートの種類', '笔记本种类', 'Tipo de cuaderno', 'Notizbuch-Art',
        'Type de carnet', 'Tipo de caderno', 'Loại sổ tay', 'Jenis buku catatan', 'नोटबुक प्रकार',
        'نوع المفكرة'],
    '관리자 열기': [
        'Open admin', '管理者を開く', '打开管理', 'Abrir administración', 'Admin öffnen',
        'Ouvrir admin', 'Abrir admin', 'Mở quản trị', 'Buka admin', 'एडमिन खोलें',
        'افتح لوحة الإدارة'],
    '유익함 검증을 통과한 문제 {n}개 이상': [
        'Questions passing helpfulness review: {n} or more',
        '役に立つ検証を通過した問題 {n}問以上',
        '通过有益性验证的题目 {n} 题以上',
        'Preguntas que superan la verificación de utilidad: {n} o más',
        'Fragen, die die Nützlichkeitsprüfung bestanden haben: {n} oder mehr',
        'Questions validées par les votes utiles : {n} ou plus',
        'Perguntas aprovadas na verificação de utilidade: {n} ou mais',
        'Câu đã vượt qua kiểm duyệt hữu ích: từ {n} câu trở lên',
        'Soal yang lolos verifikasi manfaat: {n} atau lebih',
        'उपयोगी सत्यापन पास करने वाले प्रश्न {n} या अधिक',
        'أسئلة اجتازت تحقق الفائدة: {n} أو أكثر'],
}


def main():
    check = '--check' in sys.argv
    problems = []
    ALL = dict(T)
    ALL.update(T2)
    for i, lang in enumerate(LANGS):
        p = os.path.join(ROOT, 'i18n', lang, 'ui.json')
        d = json.load(open(p, encoding='utf-8'))
        dic = d['dict']
        before = len(dic)
        for k, vals in ALL.items():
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
        if check:
            sizes = len(dic)
            if sizes != before:  # keys unchanged
                pass
        else:
            with open(p, 'w', encoding='utf-8') as f:
                f.write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
            print('%s +%d키 → %d키' % (lang, len(dic) - before, len(dic)))
        # 금지 문자열 검사
        for k, v in dic.items():
            if '이강호' in (v or '') or 'NQ6' in (v or ''):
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
        print('통과 — 11개 언어 × %d문구 · 사전 %d키로 통일 · 한국어 잔존 0 · 자리표시자 일치' % (len(ALL), sizes[0]))
        return 0
    print('완료 — %d문구 × %d개 언어' % (len(ALL), len(LANGS)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
