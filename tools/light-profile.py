# Usage: python3 -I tools/light-profile.py <img> <x0> <y0> <x1> <y1> [--w 3] [--pxmm 9.7] [--print]
# Luminance profile along a line (linear-light Y from sRGB, averaged over +-w px across the line).
# Reports: base = median of the first and last 12% of samples, peak, peak/base, FWHM of the peak above base,
# 10-90% width of the rising and falling flanks of the main peak, and the dip (min/base) for contact shadows.
# All values are ratios inside one picture; exposure, tone curve and compression make absolutes meaningless.
import sys, numpy as np
from PIL import Image
a=sys.argv[1:]; f=a[0]; x0,y0,x1,y1=map(float,a[1:5])
opt={'--w':'3','--pxmm':'0'}; flags=set()
i=5
while i<len(a):
    if a[i] in opt: opt[a[i]]=a[i+1]; i+=2
    else: flags.add(a[i]); i+=1
w=int(opt['--w']); pxmm=float(opt['--pxmm'])
im=np.asarray(Image.open(f).convert('RGB')).astype(np.float64)/255
lin=np.where(im<=0.04045,im/12.92,((im+0.055)/1.055)**2.4)
Y=lin@np.array([0.2126,0.7152,0.0722])
L=int(np.hypot(x1-x0,y1-y0)); t=np.linspace(0,1,L+1)
dx,dy=(x1-x0)/max(L,1),(y1-y0)/max(L,1); nx,ny=-dy,dx
prof=[]
for tt in t:
    xs=x0+(x1-x0)*tt; ys=y0+(y1-y0)*tt; v=[]
    for k in range(-w,w+1):
        xi=int(round(xs+nx*k)); yi=int(round(ys+ny*k))
        if 0<=yi<Y.shape[0] and 0<=xi<Y.shape[1]: v.append(Y[yi,xi])
    prof.append(np.mean(v))
p=np.array(prof); n=max(1,int(len(p)*0.12))
base=np.median(np.r_[p[:n],p[-n:]]); ip=int(np.argmax(p)); pk=p[ip]; im_=int(np.argmin(p)); mn=p[im_]
def fw(level):
    l=ip
    while l>0 and p[l]>level: l-=1
    r=ip
    while r<len(p)-1 and p[r]>level: r+=1
    return l,r
l50,r50=fw(base+(pk-base)*0.5); l10,r10=fw(base+(pk-base)*0.1); l90,r90=fw(base+(pk-base)*0.9)
mm=lambda v: f"{v/pxmm:.2f}mm" if pxmm>0 else ""
print(f"len={len(p)}px base={base:.4f} peak={pk:.4f}@{ip} peak/base={pk/max(base,1e-5):.2f} min={mn:.4f}@{im_} min/base={mn/max(base,1e-5):.2f}")
print(f"FWHM={r50-l50}px {mm(r50-l50)}  rise10-90={l90-l10}px {mm(l90-l10)}  fall90-10={r10-r90}px {mm(r10-r90)}  width10={r10-l10}px")
if '--print' in flags:
    step=max(1,len(p)//60)
    print(' '.join(f"{i}:{p[i]:.3f}" for i in range(0,len(p),step)))
if '--period' in flags:
    # dominant spacing of a repeating pattern (holes, ribs, louvres) from the autocorrelation
    q=p-np.convolve(p,np.ones(15)/15,mode='same'); q=q[7:-7]; q=q-q.mean()
    ac=np.correlate(q,q,'full')[len(q)-1:]; ac/=ac[0]
    lag=next((i for i in range(2,len(ac)-1) if ac[i]<0),2)
    k=lag+int(np.argmax(ac[lag:len(ac)//2])); print(f"period={k}px {mm(k)} ac={ac[k]:.2f}")
