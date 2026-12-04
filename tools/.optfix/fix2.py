import importlib.util, statistics as st, sys
from collections import Counter
spec = importlib.util.spec_from_file_location("cb", "tools/check-bank.py")
cb = importlib.util.module_from_spec(spec); spec.loader.exec_module(cb)
P0 = cb.parse(); cnt = Counter(); P = []
for x in P0:
    x = dict(x); x["idx"] = cnt[x["file"]]; cnt[x["file"]] += 1; P.append(x)
f = sys.argv[1]
for p in P:
    if p['file'] != f: continue
    L = [len(o) for o in p['opts']]; a = L[p['ans']]
    wrong = [k for k in range(4) if k != p['ans']]
    if a <= max(L[k] for k in wrong): continue
    k = max(wrong, key=lambda x: L[x])
    print("%d|a%d %s|%d:%d %s" % (p['idx'], a, p['opts'][p['ans']], k, L[k], p['opts'][k]))
