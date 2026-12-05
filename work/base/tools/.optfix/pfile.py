import importlib.util, statistics as st, sys
spec = importlib.util.spec_from_file_location("cb", "tools/check-bank.py")
cb = importlib.util.module_from_spec(spec); spec.loader.exec_module(cb)
f = sys.argv[1]
lo = int(sys.argv[2]) if len(sys.argv) > 2 else 0
hi = int(sys.argv[3]) if len(sys.argv) > 3 else 10**9
P = [p for p in cb.parse() if p['file'] == f]
ds = []
for i, p in enumerate(P):
    if not (lo <= i < hi): continue
    L = [len(o) for o in p['opts']]; a = L[p['ans']]; o = [L[k] for k in range(4) if k != p['ans']]
    d = a - st.mean(o); ds.append(d)
    mx = max(L)
    print("%d a=%d w=%s d=%+.1f%s" % (i, a, o, d, " MAX" if a == mx and o.count(mx) == 0 else ""))
print("평균 편차 %+.2f · |d|>4 %d/%d" % (st.mean(ds), sum(1 for d in ds if abs(d) > 4), len(ds)))
