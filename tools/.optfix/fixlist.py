import importlib.util, statistics as st, sys
spec = importlib.util.spec_from_file_location("cb", "tools/check-bank.py")
cb = importlib.util.module_from_spec(spec); spec.loader.exec_module(cb)
f = sys.argv[1]; lo = int(sys.argv[2]); hi = int(sys.argv[3])
P = [p for p in cb.parse() if p['file'] == f]
for i, p in enumerate(P):
    if not (lo <= i < hi): continue
    L = [len(o) for o in p['opts']]; a = L[p['ans']]
    o = [L[k] for k in range(4) if k != p['ans']]
    d = a - st.mean(o)
    if abs(d) <= 3: continue
    wrongs = [(k, len(x), x) for k, x in enumerate(p['opts']) if k != p['ans']]
    print("%d a=%d(%s) w=%s d=%+.1f" % (i, a, p['opts'][p['ans']], [w[1] for w in wrongs], d))
    print("   ", " || ".join("%d:%s" % (w[0], w[2]) for w in wrongs))
