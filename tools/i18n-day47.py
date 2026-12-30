#!/usr/bin/env python3
"""47일 차(2026-12-30) 언어팩 보강 — 클립보드 공유 문구 다국어화 + 수첩 검색 '찾은 N문제 다시 풀기'.

46일 차 잔여: 화면 밖(클립보드)으로 복사되는 공유 문구가 한국어 고정이었다
(challengeText · weekShareText · duelText · tierShareText · shareProblem).
문장 틀을 사전 키로 정리하고, 수첩 검색 결과 일괄 다시 풀기 단추 문구를 더한다.
한 글자 키('는'→pays) 충돌이 번역문에 남아 있던 규칙 문장 1개(en·pt)도 바로잡는다.

사용: python3 tools/i18n-day47.py [--check]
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
    # 🧠 10초 챌린지 · 주간 리포트 공유 문구
    '🧠 이번 주 현장 퀴즈 {n}문제 · 정답률 {a}%': [
        "🧠 This week's field quiz: {n} questions · {a}% correct",
        '🧠 今週のフィールドクイズ {n}問 · 正答率{a}%',
        '🧠 本周现场测验 {n} 题 · 正确率 {a}%',
        '🧠 Prueba de campo de esta semana: {n} preguntas · {a}% correctas',
        '🧠 Feldquiz dieser Woche: {n} Fragen · {a}% richtig',
        '🧠 Quiz sur le terrain de la semaine : {n} questions · {a}% de réussite',
        '🧠 Teste de campo desta semana: {n} perguntas · {a}% de acerto',
        '🧠 Trắc nghiệm thực địa tuần này: {n} câu · đúng {a}%',
        '🧠 Kuis lapangan minggu ini: {n} soal · {a}% benar',
        '🧠 इस सप्ताह की फ़ील्ड प्रश्नोत्तरी: {n} प्रश्न · {a}% सही',
        '🧠 اختبار المجال الميداني لهذا الأسبوع: {n} سؤالًا · {a}% صحيحة'],
    '약점 분야: {r}': [
        'Weak field: {r}', '苦手分野：{r}', '弱项领域：{r}', 'Campo débil: {r}', 'Schwaches Feld: {r}',
        'Champ faible : {r}', 'Campo fraco: {r}', 'Trường yếu: {r}', 'Bidang lemah: {r}',
        'कमज़ोर क्षेत्र: {r}', 'مجال ضعيف: {r}'],
    # ⚔️ 1:1 맞짱 도전장·결과 공유 문구
    '⚔️ 현장 맞짱 도전장 — 나 {g} / {t} ({u})': [
        '⚔️ Field duel challenge — me {g} / {t} ({u})',
        '⚔️ フィールドデュエルチャレンジ — 私 {g} / {t} ({u})',
        '⚔️ 现场决斗挑战 — 我 {g} / {t} ({u})',
        '⚔️ Desafío de duelo de campo — yo {g} / {t} ({u})',
        '⚔️ Feldduell-Herausforderung – ich {g} / {t} ({u})',
        '⚔️ Défi duel sur le terrain — moi {g} / {t} ({u})',
        '⚔️ Desafio de duelo de campo — eu {g} / {t} ({u})',
        '⚔️ Thử thách đấu tay đôi — tôi {g} / {t} ({u})',
        '⚔️ Tantangan duel lapangan — saya {g} / {t} ({u})',
        '⚔️ फ़ील्ड द्वंद्व चुनौती — मैं {g} / {t} ({u})',
        '⚔️ تحدي المبارزة الميدانية — أنا {g} / {t} ({u})'],
    '⚔️ 현장 맞짱 결과 — {h} {g} : {s} ({u})': [
        '⚔️ Duel result — {h} {g} : {s} ({u})',
        '⚔️ デュエル結果 — {h} {g} : {s} ({u})',
        '⚔️ 决斗结果 — {h} {g} : {s} ({u})',
        '⚔️ Resultado del duelo — {h} {g} : {s} ({u})',
        '⚔️ Duellergebnis — {h} {g} : {s} ({u})',
        '⚔️ Résultat du duel — {h} {g} : {s} ({u})',
        '⚔️ Resultado do duelo — {h} {g} : {s} ({u})',
        '⚔️ Kết quả trận đấu — {h} {g} : {s} ({u})',
        '⚔️ Hasil duel — {h} {g} : {s} ({u})',
        '⚔️ द्वंद्व परिणाम — {h} {g} : {s} ({u})',
        '⚔️ نتيجة المبارزة — {h} {g} : {s} ({u})'],
    # 🏆 티어 자랑 문구
    '🏆 내 현장 실력 티어는 "{t}"': [
        '🏆 My field tier is "{t}"', '🏆 私のフィールド実力ティアは「{t}」', '🏆 我的现场实力等级是“{t}”',
        '🏆 Mi nivel de campo es "{t}"', '🏆 Meine Feldstufe ist „{t}“', '🏆 Mon niveau de terrain est « {t} »',
        '🏆 Meu nível de campo é "{t}"', '🏆 Cấp độ thực địa của tôi là "{t}"',
        '🏆 Tingkat lapangan saya adalah "{t}"', '🏆 मेरा फ़ील्ड स्तर "{t}" है', '🏆 رتبتي الميدانية هي "{t}"'],
    # 🔖 수첩 검색 결과 일괄 다시 풀기 (Anki 필터 덱)
    '찾은 {n}문제 다시 풀기': [
        'Retry the {n} found', '見つかった{n}問を解き直す', '重做找到的 {n} 题', 'Rever las {n} encontradas',
        'Die {n} gefundenen wiederholen', 'Réessayer les {n} trouvées', 'Rever as {n} encontradas',
        'Thử lại {n} câu tìm thấy', 'Coba lagi {n} yang ditemukan', 'मिले {n} प्रश्न दोबारा हल करें',
        'أعد حل {n} التي وجدتها'],
}

# 기존 키 번역 바로잡기 — 한 글자 사전 키('는'→pays)가 번역문 안에 남아 있던 문장 (en·pt)
FIX = {
    '출제 <b>+5P</b>는 <b>유익함 {n}개</b>를 받아야 확정됩니다. 출제는 하루 {m}문제까지.': {
        'en': 'Asking a question earns <b>+5P</b> once it gets <b>{n} helpful votes</b>. Up to {m} questions a day.',
        'pt': 'Perguntar rende <b>+5P</b> ao receber <b>{n} votos de útil</b>. Até {m} perguntas por dia.',
    }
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
        for k, by_lang in FIX.items():
            if lang in by_lang:
                if check:
                    if dic.get(k) != by_lang[lang]:
                        problems.append('%s 고침 미적용: %s' % (lang, k[:24]))
                    if 'pays' in (dic.get(k) or '') or 'paga' in (dic.get(k) or ''):
                        problems.append('%s 한 글자 키 잔재: %s' % (lang, k[:24]))
                else:
                    dic[k] = by_lang[lang]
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
        print('통과 — 11개 언어 × %d문구 + 고침 %d · 사전 %d키로 통일 · 한국어 잔존 0 · 자리표시자 일치'
              % (len(T), len(FIX), sizes[0]))
        return 0
    print('완료 — %d문구 × %d개 언어 + 고침 %d' % (len(T), len(LANGS), len(FIX)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
