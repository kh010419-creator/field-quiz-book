import importlib.util, statistics as st, sys
from collections import Counter
spec = importlib.util.spec_from_file_location("cb", "tools/check-bank.py")
cb = importlib.util.module_from_spec(spec); spec.loader.exec_module(cb)
P0=cb.parse(); cnt=Counter(); P=[]
for x in P0:
    x=dict(x); x["idx"]=cnt[x["file"]]; cnt[x["file"]]+=1; P.append(x)
th=float(sys.argv[1]); files=sys.argv[2:] or None
n=0
for p in P:
    if files and p['file'] not in files: continue
    L=[len(o) for o in p['opts']]; a=L[p['ans']]
    wrong=[k for k in range(4) if k!=p['ans']]
    d=a-st.mean(L[k] for k in wrong)
    if d<th: continue
    k=max(wrong,key=lambda x:L[x])
    print("%s %d d%+.0f a%d|%s|%d:%d %s"%(p['file'][:-3],p['idx'],d,a,p['opts'][p['ans']],k,L[k],p['opts'][k]))
    n+=1
print("##",n,file=sys.stderr)
