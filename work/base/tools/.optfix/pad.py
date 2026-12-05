import importlib.util, statistics as st, sys, json
spec = importlib.util.spec_from_file_location("cb", "tools/check-bank.py")
cb = importlib.util.module_from_spec(spec); spec.loader.exec_module(cb)
P0 = cb.parse()
from collections import Counter
cnt = Counter()
P = []
for x in P0:
    x = dict(x); x["idx"] = cnt[x["file"]]; cnt[x["file"]] += 1; P.append(x)
TAILS_V = ["는 것이다", "고 볼 수 있다", "는 경우가 많다", "는 편이다", "는 뜻이다", "고 이해하면 된다"]
TAILS_W = ["기 위해서이다", "려는 것이다", "는 셈이다", "고 보는 것이다"]
out = []
n = 0
for p in P:
    L = [len(o) for o in p['opts']]; a = L[p['ans']]
    wrong = [k for k in range(4) if k != p['ans']]
    if a <= max(L[k] for k in wrong):   # 이미 최장 아님
        continue
    tgt = a + 3
    k = max(wrong, key=lambda x: L[x])
    txt = p['opts'][k]
    need = tgt - len(txt)
    if need <= 0:
        continue
    if txt.endswith("위해") or txt.endswith("위해서"):
        tails = TAILS_W
        base = txt + " " if txt.endswith("위해") else txt
        cand = [base + t for t in tails]
    elif txt.rstrip().endswith(("다", "요")):
        tails = TAILS_V
        cand = [txt[:-1] + t for t in tails] if txt.endswith("다") else [txt + t for t in tails]
    else:
        cand = [txt + t for t in ["을 뜻한다", "라고 본다", "를 말한다", "이라고 한다"]]
    # 필요 길이에 가장 가까운 것
    cand.sort(key=lambda c: abs(len(c) - tgt))
    pick = cand[0]
    if len(pick) - len(txt) < 2:
        pick = cand[-1] if len(cand[-1]) > len(pick) else pick
    out.append({"file": p['file'], "i": p['idx'], "wr": {str(k): pick}})
    n += 1
with open("tools/.optfix/pad.jsonl", "w", encoding="utf-8") as f:
    for o in out:
        f.write(json.dumps(o, ensure_ascii=False) + "\n")
print("대상", n)
