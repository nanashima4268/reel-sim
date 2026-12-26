"""
How light becomes a picture, for the trial pictures (aurora.py) and for the game (bake_pack.py) alike: the glow a lens puts round
hot lamps, then the curve of a good camera. Colours keep their strength up to white, and what is dark goes black.
Light is linear Rec.709; 1 is white paper in the hall.
"""
import numpy as np
EXPOSURE, STRENGTH, DEPTH = -0.6, 1.04, 1.1
# how far the glow reaches (mm on the machine) and how much of the light goes there
GLOW = ((1.5, 0.035), (4, 0.022), (12, 0.013), (36, 0.008))

def shown(x):
    """light → sRGB, 0 to 1"""
    x = np.asarray(x, 'f4') * 2 ** EXPOSURE; l = x @ np.array([0.2126, 0.7152, 0.0722], 'f4'); x = np.maximum(0, l[..., None] + (x - l[..., None]) * STRENGTH)
    x = np.minimum(1, x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14)) ** DEPTH; return np.where(x <= 0.0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - 0.055)

def _half(x):
    x = np.pad(x, ((0, x.shape[0] % 2), (0, x.shape[1] % 2), (0, 0)), 'edge'); return (x[0::2, 0::2] + x[1::2, 0::2] + x[0::2, 1::2] + x[1::2, 1::2]) / 4
def _back(x, h, w):
    """twice as large, smooth"""
    for ax, n in ((0, h), (1, w)):
        m = x.shape[ax]; at = np.clip((np.arange(n) + 0.5) / 2 - 0.5, 0, m - 1); i = at.astype(int); j = np.minimum(i + 1, m - 1); f = (at - i).astype('f4').reshape((-1, 1, 1) if ax == 0 else (1, -1, 1))
        x = np.take(x, i, ax) * (1 - f) + np.take(x, j, ax) * f
    return x
def _soft(x):
    for ax in (0, 1): p = np.pad(x, [(1, 1) if a == ax else (0, 0) for a in range(3)], 'edge'); n = x.shape[ax]; x = (np.take(p, range(n), ax) + 2 * np.take(p, range(1, n + 1), ax) + np.take(p, range(2, n + 2), ax)) / 4
    return x
def glow(x, mm):
    """`mm`: how much of the machine a pixel shows. Each share is spread at a size where it is a few pixels wide; then they are added up on the way back"""
    x = np.asarray(x, 'f4'); hot = np.minimum(x, 60); sizes = [hot.shape[:2]]; shares = {}; k = 0
    for far, share in GLOW:
        while mm * 2 ** k < far * 0.7 and min(hot.shape[:2]) > 8: hot = _half(hot); sizes.append(hot.shape[:2]); k += 1
        q = share * _soft(_soft(hot)); shares[k] = shares[k] + q if k in shares else q
    sum_ = shares.pop(k)
    for i in range(k - 1, -1, -1): sum_ = _back(sum_, *sizes[i]); sum_ = sum_ + shares[i] if i in shares else sum_
    return x * (1 - sum(s for _, s in GLOW)) + sum_

def develop(exr, png, mm, exposure=0.0):
    """the light Blender has written → a picture; the light is thrown away"""
    import os, OpenImageIO as oiio
    a = np.nan_to_num(oiio.ImageBuf(exr).get_pixels(oiio.FLOAT)); os.remove(exr); x = a[..., :3]
    if a.shape[2] > 3 and a[..., 3].min() < 0.999:
        # something cut out: its own colour under its edge, and no glow, which would end where it ends
        k = np.clip(a[..., 3:4], 0, 1); x = np.concatenate([shown(x / np.maximum(k, 1e-3) * 2 ** exposure), k], -1)
    else: x = shown(glow(x, mm) * 2 ** exposure)
    q = np.ascontiguousarray(np.rint(x * 255).astype('u1')); f = oiio.ImageOutput.create(png); d = oiio.ImageSpec(q.shape[1], q.shape[0], q.shape[2], 'uint8')
    if q.shape[2] == 4: d.attribute('oiio:UnassociatedAlpha', 1)
    f.open(png, d); f.write_image(q); f.close()
