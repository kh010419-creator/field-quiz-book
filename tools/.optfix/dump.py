import importlib.util, sys, collections
spec = importlib.util.spec_from_file_location("cb", "tools/check-bank.py")
cb = importlib.util.module_from_spec(spec); spec.loader.exec_module(cb)
P = cb.parse()
target = sys.argv[1]
lo = int(sys.argv[2]) if len(sys.argv) > 2 else 0
hi = int(sys.argv[3]) if len(sys.argv) > 3 else 10**9
idx = collections.Counter()
for p in P:
    i = idx[p['file']]; idx[p['file']] += 1
    if p['file'] != target or not (lo <= i < hi):
        continue
    a = p['ans']
    wrongs = [o for k, o in enumerate(p['opts']) if k != a]
    mx = max(len(o) for o in p['opts'])
    flag = 'U' if (len(p['opts'][a]) == mx and [len(o) for o in p['opts']].count(mx) == 1) else ' '
    print("%s%d L=%d W=%s" % (flag, i, len(p['opts'][a]), [len(w) for w in wrongs]))
    print(" Q:", p['q'])
    print(" A:", p['opts'][a])
    print(" W:", " | ".join(wrongs))
    print(" E:", p['ex'])
