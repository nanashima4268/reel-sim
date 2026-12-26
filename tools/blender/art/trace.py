"""
Outlines of flat black lettering on white, as rings of points for title_shape.roof:
  python3 tools/blender/art/trace.py <out.json> <name>=<picture.png> ...
Each picture gives {"size": [w, h], "parts": [[outer, hole, ...], ...]}: pixels, y up, material on the left.
"""
import json, math, sys
import numpy as np
from PIL import Image, ImageFilter

def rings(a):
    """follows the edge between pixels, material on its left (y down); corners shared by two pieces are kept apart"""
    h, w = a.shape; p = np.zeros((h + 2, w + 2), bool); p[1:-1, 1:-1] = a; go = {}
    for y in range(h + 1):
        for x in range(w + 1):
            c = (p[y, x], p[y, x + 1], p[y + 1, x], p[y + 1, x + 1])
            if c[2] != c[3]: go.setdefault(((x, y), (x, y + 1)) if c[3] else ((x, y + 1), (x, y)), 1)
            if c[1] != c[3]: go.setdefault(((x, y), (x + 1, y)) if c[1] else ((x + 1, y), (x, y)), 1)
    out = {}
    for s, e in go: out.setdefault(s, []).append(e)
    done = []
    while out:
        s = next(iter(out)); r = [s]; d = None; q = s
        while True:
            n = out[q]
            if len(n) > 1 and d: n.sort(key=lambda e: -(d[0] * (e[1] - q[1]) - d[1] * (e[0] - q[0])))
            e = n.pop(0)
            if not n: del out[q]
            d = (e[0] - q[0], e[1] - q[1]); q = e
            if q == s: break
            r.append(q)
        done.append(r)
    return done
def thin(r, eps):
    """Douglas and Peucker on a ring, from its two farthest points"""
    a = np.array(r, float); i0 = int(((a - a.mean(0)) ** 2).sum(1).argmax()); a = np.roll(a, -i0, 0); i1 = int(((a - a[0]) ** 2).sum(1).argmax()); keep = {0, i1}; todo = [(0, i1), (i1, len(a))]
    b = np.vstack([a, a[:1]])
    while todo:
        i, j = todo.pop()
        if j - i < 2: continue
        d = b[j] - b[i]; l = math.hypot(*d) or 1; k = np.abs(d[0] * (b[i + 1:j, 1] - b[i, 1]) - d[1] * (b[i + 1:j, 0] - b[i, 0])) / l; m = int(k.argmax())
        if k[m] > eps: keep.add(i + 1 + m); todo += [(i, i + 1 + m), (i + 1 + m, j)]
    return [tuple(map(float, a[i])) for i in sorted(keep)]
area = lambda r: 0.5 * sum(r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1] for i in range(len(r)))
def inside(p, r):
    c = False
    for (x0, y0), (x1, y1) in zip(r, r[1:] + r[:1]):
        if (y0 > p[1]) != (y1 > p[1]) and p[0] < (x1 - x0) * (p[1] - y0) / (y1 - y0) + x0: c = not c
    return c
def trace(f, eps=2.2, least=60):
    im = Image.open(f).convert('L').filter(ImageFilter.GaussianBlur(1.6)); a = np.asarray(im) < 128; h, w = a.shape
    rs = [[(x, h - y) for x, y in thin(r, eps)] for r in rings(a) if len(r) > least]; rs = [r for r in rs if len(r) > 2]
    outer = [r for r in rs if area(r) > 0]; holes = [r for r in rs if area(r) < 0]; parts = [[r] for r in outer]
    for q in holes: min((p for p in parts if inside(q[0], p[0])), key=lambda p: area(p[0])).append(q)
    return {'size': [w, h], 'parts': [[[[round(x, 1), round(y, 1)] for x, y in r] for r in p] for p in parts]}
if __name__ == '__main__':
    d = {}
    for s in sys.argv[2:]: n, f = s.split('=', 1); d[n] = trace(f); print(n, d[n]['size'], 'parts', len(d[n]['parts']), 'holes', sum(len(p) - 1 for p in d[n]['parts']), 'points', sum(len(r) for p in d[n]['parts'] for r in p))
    json.dump(d, open(sys.argv[1], 'w'), separators=(',', ':'))
