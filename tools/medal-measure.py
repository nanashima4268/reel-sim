"""Medal look in a tray picture, the same ratios as docs/research/graphics-fidelity.md (medals):
   python3 tools/medal-measure.py <png> <x0,y0,x1,y1 medals> <x0,y0,x1,y1 black tray>
Medal pixels are those of the medal box brighter than 3x the tray's median (linear luminance)."""
import sys
import numpy as np
from PIL import Image

img = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.float64) / 255
lin = np.where(img <= 0.04045, img / 12.92, ((img + 0.055) / 1.055) ** 2.4)
Y = lin @ np.array([0.2126, 0.7152, 0.0722])
box = lambda s: tuple(int(v) for v in s.split(','))
mx0, my0, mx1, my1 = box(sys.argv[2])
tx0, ty0, tx1, ty1 = box(sys.argv[3])
tray = np.median(Y[ty0:ty1, tx0:tx1])
region, rgb = Y[my0:my1, mx0:mx1], img[my0:my1, mx0:mx1]
medal = region > 3 * tray
face = np.median(region[medal])
mx, mn = rgb.max(-1), rgb.min(-1)
sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)[medal]
mean = rgb[medal].mean(0)
print(f'tray={tray:.4f} face={face:.4f} face/tray={face / tray:.1f}')
print(f'p99/face={np.percentile(region[medal], 99) / face:.1f} max/face={region[medal].max() / face:.1f}')
print(f'highlight area >3x face={np.mean(region[medal] > 3 * face) * 100:.0f}%  >2x={np.mean(region[medal] > 2 * face) * 100:.0f}%')
print(f'saturation median={np.median(sat):.2f} p90={np.percentile(sat, 90):.2f}  mean rgb={(mean / mean.max()).round(2)}')
