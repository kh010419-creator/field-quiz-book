import json, subprocess, textwrap, sys

tests = [
 "미해결 13 중 1문제",
 "미해결 13",
 "책 200",
 "찜한 문제 0",
 "답변 대기 1",
 "10초씩 5문제 남음 · 완주 +2P",
 "1일 22시간째",
 "25개 분야 · 1053 questions",
 "넌센스 담당 · 25정답",
 "안전 12년차",
 "품질 9년차",
 "6 분야",
 "책 수록 20 · 방어 40 · 정답 542 · 6 분야",
 "📚 분야별 공개 Q&A 아카이브",
 "답변 대기 0",
 "오늘 0문제 · 맞짱 0승 0패",
 "🔥 7일 연속 출석 무료 열람권 1장 보유 · 유료 챕터 24시간 · 보호권 1장",
 "미해결 13 중 1문제",
 "정답률 82%",
 "상위 12%",
 "5문제 남음",
 "실무자",
 "현장 경력",
 "검증 출제자",
 "외부 채널",
 "동시 접속 3명",
 "남은 시간 2분",
 "2시간 전",
 "3일 전",
 "이번 주",
 "지난 주",
 "방금 2명이 내 문제에 걸렸어요",
]

js = r"""
var window = {};
%s
var UI = window.FQB_EN_UI, DICT = UI.dict, RULES = UI.rules;
function tr(s) {
  if (Object.prototype.hasOwnProperty.call(DICT, s)) return DICT[s];
  var out = s;
  for (var i = 0; i < RULES.length; i++) {
    var re = new RegExp(RULES[i][0], 'g');
    out = out.replace(re, RULES[i][1]);
  }
  return out;
}
var tests = %s;
var res = [];
for (var i = 0; i < tests.length; i++) res.push([tests[i], tr(tests[i])]);
JSON.stringify(res);
""" % (open('i18n/en-ui.js', encoding='utf-8').read(), json.dumps(tests, ensure_ascii=False))

open('/tmp/t.js','w',encoding='utf-8').write(js)
out = subprocess.run(['python3','-c','''
import quickjs,sys
ctx=quickjs.Context()
print(ctx.eval(open("/tmp/t.js",encoding="utf-8").read()))
'''], capture_output=True, text=True)
if out.returncode != 0:
    print(out.stderr[-2000:]); sys.exit(1)
res = json.loads(out.stdout.strip())
import re
hangul = re.compile(r'[가-힣]')
for src, dst in res:
    flag = '  <-- HANGUL' if hangul.search(dst) else ''
    print(f'{src!r:55} -> {dst!r}{flag}')
