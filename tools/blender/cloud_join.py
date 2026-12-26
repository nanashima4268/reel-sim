"""Puts the tiles of a picture together (cloud.ts): <out.png> <w>x<h> <overlap on each side> <x>,<y>,<tile.png>..."""
import sys
import numpy as np, OpenImageIO as oiio
out, size, pad, *tiles = sys.argv[1:]; w, h = map(int, size.split('x')); pad = int(pad)
total = np.zeros((h, w, 3)); weight = np.zeros((h, w, 1))
def ramp(n, at, whole):
    """1 within a tile, falling to 0 over the overlap with the next one"""
    r = np.ones(n); f = (np.arange(2 * pad) + 0.5) / (2 * pad)
    if at > 0: r[:2 * pad] = f
    if at + n < whole: r[-2 * pad:] = np.minimum(r[-2 * pad:], f[::-1])
    return r
for t in tiles:
    x, y, name = t.split(',', 2); x, y = int(x), int(y); p = oiio.ImageBuf(name).get_pixels(oiio.FLOAT)[..., :3]; b, a = p.shape[:2]
    k = (ramp(b, y, h)[:, None] * ramp(a, x, w))[..., None]; total[y:y + b, x:x + a] += p * k; weight[y:y + b, x:x + a] += k
q = np.rint(np.clip(total / np.maximum(weight, 1e-9), 0, 1) * 255).astype('uint8')
f = oiio.ImageOutput.create(out); f.open(out, oiio.ImageSpec(w, h, 3, 'uint8')); f.write_image(q); f.close()
if weight.min() <= 0: print('AURORA cloud: a gap between the tiles')
