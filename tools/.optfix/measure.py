import importlib.util, statistics as st, collections, sys
spec = importlib.util.spec_from_file_location("cb", "tools/check-bank.py")
cb = importlib.util.module_from_spec(spec); spec.loader.exec_module(cb)
P = cb.parse()
n = len(P); uniq = tie = 0
al = []; wl = []
per = collections.defaultdict(lambda: [0, 0, 0, []])
bad = []
for p in P:
    L = [len(o) for o in p['opts']]; a = L[p['ans']]; mx = max(L)
    others = [L[i] for i in range(4) if i != p['ans']]
    u = (a == mx and others.count(mx) == 0)
    al.append(a); wl.extend(others)
    uniq += u; tie += (a == mx)
    for d, k in ((per, p['room']), ):
        s = d[k]; s[0] += 1; s[1] += u; s[2] += (a == mx); s[3].append(a - st.mean(others))
    if abs(a - st.mean(others)) > 3 or a > 48:
        bad.append((p['file'], p['room'], p['q'][:20], a, [len(o) for o in p['opts']]))
print("총 %d · 정답 단독 최장 %d (%.1f%%) · 동률 포함 최장 %d (%.1f%%) · 정답평균 %.2f 오답평균 %.2f 차 %+.2f"
      % (n, uniq, uniq / n * 100, tie, tie / n * 100, st.mean(al), st.mean(wl), st.mean(al) - st.mean(wl)))
print("정답 %d~? 편차 3자 초과 또는 48자 초과 문항: %d" % (0, len(bad)))
if len(sys.argv) > 1:
    for b in bad:
        print("  %s %s %s L=%d %s" % b)
