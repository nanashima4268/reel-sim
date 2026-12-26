"""Puts the tiles of a picture together (cloud.ts): <out.png> <w>x<h> <overlap on each side> <x>,<y>,<tile.png>..."""
import sys
import numpy as np, OpenImageIO as oiio
out, size, pad, *tiles = sys.argv[1:]; w, h = map(int, size.split('x')); pad = int(pad)
total = np.zeros((h, w, 4)); weight = np.zeros((h, w, 1))
def ramp(n, at, whole):
    """1 within a tile, falling to 0 over the overlap with the next one"""
    r = np.ones(n); f = (np.arange(2 * pad) + 0.5) / (2 * pad)
    if at > 0: r[:2 * pad] = f
    if at + n < whole: r[-2 * pad:] = np.minimum(r[-2 * pad:], f[::-1])
    return r
for t in tiles:
    x, y, name = t.split(',', 2); x, y = int(x), int(y); p = oiio.ImageBuf(name).get_pixels(oiio.FLOAT); b, a = p.shape[:2]  # colours come multiplied by their alpha
    if p.shape[2] < 4: p = np.concatenate([p[..., :3], np.ones((b, a, 1))], 2)
    k = (ramp(b, y, h)[:, None] * ramp(a, x, w))[..., None]; total[y:y + b, x:x + a] += p * k; weight[y:y + b, x:x + a] += k
q = total / np.maximum(weight, 1e-9); clear = q[..., 3].min() < 0.999
if clear: q[..., :3] /= np.maximum(q[..., 3:], 1e-4)
q = np.ascontiguousarray(np.rint(np.clip(q[..., :4 if clear else 3], 0, 1) * 255).astype('uint8'))
spec = oiio.ImageSpec(w, h, q.shape[2], 'uint8'); spec.attribute('oiio:UnassociatedAlpha', 1)
f = oiio.ImageOutput.create(out); f.open(out, spec); f.write_image(q); f.close()
if weight.min() <= 0: print('AURORA cloud: a gap between the tiles')
