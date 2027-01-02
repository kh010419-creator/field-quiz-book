#!/usr/bin/env python3
"""50일 차(2027-01-02) 언어팩 보강 — 전자책 장 끝 '이 분야 문제 풀기' 2문구 × 11개 언어.

전자책(읽기)에서 그 분야 문제(10초 퀴즈)로 넘어가는 다리를 놓으면서 화면에 새 문구 두 개가 생겼다.
  - '읽은 내용을 10초 문제로 확인해 보세요'  (장 끝 안내 줄)
  - '이 분야 문제 풀기'                      (장 끝 버튼)
새 저장 키 0 · 포인트·한도와 무관. 배치고사 결과 제목은 기존 키('배치고사')를 그대로 쓴다(새 키 0).

사용: python3 tools/i18n-day50.py [--check]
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
    # 📖 장 끝 안내 줄
    '읽은 내용을 10초 문제로 확인해 보세요': [
        'Check what you just read with 10-second questions',
        '読んだ内容を10秒の問題で確認しましょう',
        '用10秒问题检验刚读过的内容',
        'Comprueba lo que acabas de leer con preguntas de 10 segundos',
        'Prüfe das Gelesene mit 10-Sekunden-Fragen',
        'Vérifiez ce que vous venez de lire avec des questions de 10 secondes',
        'Teste o que acabou de ler com perguntas de 10 segundos',
        'Kiểm tra điều vừa đọc bằng câu hỏi 10 giây',
        'Uji yang baru dibaca dengan soal 10 detik',
        'जो अभी पढ़ा उसे 10 सेकंड के सवालों से जाँचें',
        'اختبر ما قرأته للتو بأسئلة مدتها 10 ثوانٍ'],
    # 🎯 장 끝 버튼 — 그 분야 방 열기 ('이 분야부터 풀기'(49일 차)와 다른 문구다)
    '이 분야 문제 풀기': [
        'Solve questions in this field',
        'この分野の問題を解く',
        '做这个领域的题',
        'Resolver preguntas de este campo',
        'Fragen in diesem Feld lösen',
        'Résoudre les questions de ce domaine',
        'Resolver questões desta área',
        'Làm câu hỏi lĩnh vực này',
        'Kerjakan soal bidang ini',
        'इस क्षेत्र के सवाल हल करें',
        'حل أسئلة هذا المجال'],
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
                if k in dic and dic[k] != v:
                    problems.append('%s 이미 다른 값(덮어쓰지 않음): %s' % (lang, k[:28]))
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
        print('통과 — 11개 언어 × %d문구 · 사전 %d키로 통일 · 한국어 잔존 0 · 자리표시자 일치'
              % (len(T), sizes[0]))
        return 0
    if problems:
        print('문제:', problems[:10])
        return 1
    print('완료 — %d문구 × %d개 언어' % (len(T), len(LANGS)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
