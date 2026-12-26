"""
The four letters of the sign, 極光航路, as outlines drawn stroke by stroke over the chosen design (source/title-a.png), and the
geometry that chisels them. Numbers alone: used by art.py in Blender and by prints.py.
The strokes are drawn on the design's own grid (y down); letters() gives millimetres, y up, the sign's middle at 0, 0.
Every part is one piece with its holes, and 11 to 18 grid units (1.5 to 2.4 mm) stay open between two parts.
"""
import math, random

W = 286.0                       # millimetres over all
X0, X1, SQUASH = 14.0, 2160.0, 0.86
# (x, y) or (x, y, b): the edge to the next point is a curve pulled b units to the right of the way
PARTS = [
    # 極: the tree, the lintel with its hook, the mouth, the hand, the ground
    [[(340, 34, -20), (166, 203), (209, 193), (192, 274), (113, 295), (127, 262), (14, 370), (181, 330, -7), (24, 592), (172, 464), (125, 692), (226, 566), (250, 405), (263, 466), (281, 402), (260, 338), (266, 310), (300, 302), (364, 236), (277, 254)]],
    [[(682, 101, -6), (322, 178), (334, 231), (401, 218, 5), (332, 324), (432, 302, -7), (404, 476), (390, 489), (334, 496, -6), (392, 538), (440, 512), (454, 486), (487, 290), (504, 243), (433, 256), (472, 204, -8), (558, 198)]],
    [[(290, 338), (303, 368), (289, 501, -10), (394, 463), (414, 334), (400, 324, -6), (340, 346)], [(366, 378), (360, 430), (334, 436), (340, 384)]],
    [[(680, 230), (500, 277), (508, 318), (581, 302), (548, 361), (528, 330), (498, 340), (521, 412), (462, 520), (536, 463), (560, 502), (650, 456), (626, 447), (582, 402)]],
    [[(198, 650, -14), (544, 588), (526, 630, 12), (678, 494), (272, 583), (274, 541)]],
    # 光
    [[(798, 328), (790, 228, -8), (684, 162), (728, 276)]],
    [[(1124, 180), (991, 228), (1068, 105), (931, 203), (880, 318)]],
    [[(458, 690, 18), (740, 569, 14), (835, 414), (806, 396), (858, 390), (819, 564), (838, 618), (1016, 578), (1086, 476), (1030, 498), (1042, 411, -10), (970, 510, -5), (906, 524), (935, 380), (1032, 365), (1090, 304), (841, 339), (921, 124), (887, 160), (906, 38, -14), (827, 154), (816, 342), (630, 366), (650, 420), (752, 405, -9), (690, 514, -16)]],
    # 航: the boat with its two drops, the lid, the legs
    [[(929, 680, 14), (1132, 544, 16), (1176, 395), (1242, 376), (1222, 508), (1212, 516), (1166, 523), (1207, 564), (1191, 634), (1280, 529), (1305, 356), (1347, 313), (1310, 316), (1323, 220), (1353, 172), (1240, 198), (1338, 84, -8), (1216, 128), (1176, 210), (1114, 216), (1131, 242), (1117, 354), (1056, 368, -7), (1078, 432), (1108, 418, -15), (1064, 540, -7)], [(1258, 234), (1248, 328), (1182, 342), (1195, 248)]],
    [[(1240, 260), (1205, 267), (1200, 324), (1235, 314)]],
    [[(1178, 489), (1213, 470), (1222, 401), (1187, 412)]],
    [[(1554, 225), (1602, 166), (1489, 184), (1502, 132), (1548, 80, -8), (1424, 124), (1429, 142), (1419, 196), (1343, 211), (1348, 258)]],
    [[(1210, 645, 14), (1373, 506, 14), (1424, 332), (1456, 328), (1406, 600), (1527, 554), (1575, 494), (1566, 476), (1576, 396, -10), (1512, 486), (1493, 490), (1522, 330), (1556, 283), (1508, 252), (1482, 272), (1430, 284), (1366, 276), (1372, 302, -20), (1284, 544, -6)]],
    # 路: the foot, the comer, the mouth
    [[(1484, 662, 10), (1716, 524, 14), (1796, 434), (1722, 465), (1733, 378), (1800, 352), (1789, 308), (1738, 332), (1744, 284), (1780, 272), (1793, 248), (1812, 156), (1854, 77, -8), (1666, 139, -7), (1598, 126), (1622, 172), (1607, 318), (1681, 298), (1664, 488), (1642, 496), (1661, 332), (1587, 348), (1604, 368), (1590, 516), (1568, 526)], [(1680, 255), (1692, 180), (1748, 164), (1735, 242)]],
    [[(2158, 58, -6), (1954, 119), (1983, 64), (2026, 26, -10), (1902, 60), (1856, 156), (1806, 258), (1790, 282), (1872, 219), (1902, 266, -10), (1742, 417), (1806, 393), (1886, 351), (1940, 314), (1990, 358), (2030, 398), (2057, 411, -16), (2160, 296), (2086, 300, -8), (1989, 262, -11)], [(1987, 156), (1936, 226), (1900, 190), (1914, 173)]],
    [[(1820, 399), (1880, 402), (1990, 378), (2017, 410), (2003, 486), (2126, 453, 8), (1925, 610), (1940, 539), (1860, 560, 6), (1756, 628, -8), (1796, 520)], [(1956, 416), (1944, 490), (1870, 504), (1879, 430)]],
]
# the plate behind the letters, millimetres from the sign's middle: broken like ice, about 5 mm outside the letters
PLATE = [(-147.4, -0.5), (-102, 42), (-95.5, 40.5), (-90, 29.5), (-53, 35), (-45, 26), (-38, 28), (-27.5, 41.2), (-20.5, 40), (-14.5, 31.6), (-2, 33.8), (7.4, 27.6), (32, 36.6), (42, 32.2), (61.6, 37.1), (71, 31.4), (123.5, 43), (133, 38.4), (143.6, 39.5), (147.6, 35),
         (138, 19), (139.6, 15), (147.8, 9), (147, 3.5), (141, -3.5), (142.6, -13.8), (113.6, -33.8), (102.6, -30), (88.4, -35.8), (79, -29.3), (53.4, -40), (33, -29.4), (18, -37.4), (3.4, -30.8), (-19.6, -41.6), (-27.6, -35.6), (-35, -34.9), (-44, -29.8),
         (-80.4, -42.8), (-85, -42.3), (-92, -34.4), (-120, -38.9), (-128, -43), (-132.5, -41), (-136, -33), (-146, -28.5), (-146, -23.4), (-140, -12), (-141.5, -8)]

def area(p): return 0.5 * sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p)))
def bend(ring, step=0.6):
    """a curve becomes as many straight edges as its bow needs"""
    out = []
    for i, q in enumerate(ring):
        x, y = q[:2]; b = q[2] if len(q) > 2 else 0; u, v = ring[(i + 1) % len(ring)][:2]; l = math.hypot(u - x, v - y); out.append((x, y))
        if b:
            c = ((x + u) / 2 - b * (v - y) / l, (y + v) / 2 + b * (u - x) / l); n = max(3, round(math.sqrt(abs(b) / 2 / step) * 1.6))
            out += [((1 - t) ** 2 * x + 2 * t * (1 - t) * c[0] + t * t * u, (1 - t) ** 2 * y + 2 * t * (1 - t) * c[1] + t * t * v) for t in (j / n for j in range(1, n))]
    return out
def blunt(ring, wide=3.6):
    """no moulded point is a needle: sharp ones end `wide` units across"""
    out = []; n = len(ring)
    for i in range(n):
        a, p, b = ring[i - 1], ring[i], ring[(i + 1) % n]; u = (a[0] - p[0], a[1] - p[1]); v = (b[0] - p[0], b[1] - p[1]); lu, lv = math.hypot(*u), math.hypot(*v)
        g = math.acos(max(-1, min(1, (u[0] * v[0] + u[1] * v[1]) / lu / lv)))
        if g < 0.9: k = min(wide / 2 / math.sin(g / 2), lu * 0.4, lv * 0.4); out += [(p[0] + u[0] / lu * k, p[1] + u[1] / lu * k), (p[0] + v[0] / lv * k, p[1] + v[1] / lv * k)]
        else: out.append(p)
    return out
def letters(w=W):
    k = w / (X1 - X0); out = []
    ys = [q[1] for part in PARTS for r in part for q in r]; my = (min(ys) + max(ys)) / 2
    for part in PARTS:
        rings = [[((x - (X0 + X1) / 2) * k, -(y - my) * k * SQUASH) for x, y in blunt(bend(r))] for r in part]
        out.append([r if (area(r) > 0) == (i == 0) else r[::-1] for i, r in enumerate(rings)])
    return out

def grow(ring, d, limit=2.2):
    """the outline moved out by d (its material on the left); sharp points are cut off"""
    out = []; n = len(ring)
    for i in range(n):
        a, p, b = ring[i - 1], ring[i], ring[(i + 1) % n]
        u = (p[0] - a[0], p[1] - a[1]); v = (b[0] - p[0], b[1] - p[1]); lu, lv = math.hypot(*u), math.hypot(*v); u = (u[0] / lu, u[1] / lu); v = (v[0] / lv, v[1] / lv)
        n1 = (u[1], -u[0]); n2 = (v[1], -v[0]); c = 1 + n1[0] * n2[0] + n1[1] * n2[1]; turn = u[0] * v[1] - u[1] * v[0]
        if turn > 0 and 2 / max(c, 1e-6) > limit * limit:
            # a point: the end is square, `limit` times d away
            h = math.hypot(n1[0] + n2[0], n1[1] + n2[1]); m = ((n1[0] + n2[0]) / h, (n1[1] + n2[1]) / h) if h > 1e-6 else u
            for q, t in ((n1, u), (n2, (-v[0], -v[1]))):
                s = (limit - (q[0] * m[0] + q[1] * m[1])) / max(t[0] * m[0] + t[1] * m[1], 1e-6); out.append((p[0] + d * (q[0] + t[0] * s), p[1] + d * (q[1] + t[1] * s)))
        else: out.append((p[0] + d * (n1[0] + n2[0]) / c, p[1] + d * (n1[1] + n2[1]) / c))
    return out

class V:
    __slots__ = ('p', 'v', 'a', 'b', 'next', 'prev', 'seg')
def roof(rings, stops, seed=5):
    """
    A straight skeleton: the outline moves inwards at an even pace, and what every edge sweeps is one facet of the chiselled letter.
    Returns facets as lists of (x, y, inset) and, at the last stop, the outlines that are left. `stops`: insets where facets are cut.
    """
    rnd = random.Random(seed); rings = [[(x + rnd.uniform(-1e-5, 1e-5), y + rnd.uniform(-1e-5, 1e-5)) for x, y in r] for r in rings]
    E = []; loops = []; out = []
    for r in rings:
        n = len(r); base = len(E); vs = []
        for i in range(n):
            (x0, y0), (x1, y1) = r[i], r[(i + 1) % n]; l = math.hypot(x1 - x0, y1 - y0); d = ((x1 - x0) / l, (y1 - y0) / l); nn = (-d[1], d[0]); E.append((d, nn, nn[0] * x0 + nn[1] * y0))
        for i in range(n): v = V(); v.p = r[i]; v.a = base + (i - 1) % n; v.b = base + i; vs.append(v)
        for i, v in enumerate(vs): v.next = vs[(i + 1) % n]; v.prev = vs[i - 1]; v.seg = ([(*r[i], 0.0)], [(*r[(i + 1) % n], 0.0)])
        loops.append(vs)
    live = [v for l in loops for v in l]
    def speed(v):
        a, b = E[v.a][1], E[v.b][1]; c = a[0] * b[1] - a[1] * b[0]
        v.v = (a if abs(c) < 1e-9 else ((b[1] - a[1]) / c, (a[0] - b[0]) / c))
    for v in live: speed(v)
    def close(s, *mid):
        q = s[0] + list(mid) + s[1][::-1]; k = [q[0]]
        for p in q[1:]:
            if math.dist(p, k[-1]) > 1e-4: k.append(p)
        while len(k) > 2 and math.dist(k[0], k[-1]) < 1e-4: k.pop()
        if len(k) > 2: out.append(k)
    t = 0.0; stops = list(stops); left = []
    for _ in range(4000):
        if not live: break
        best = (stops[0] - t, 'stop', None, None) if stops else (1e9, 'stop', None, None)
        for v in live:
            w = v.next; d = E[v.b][0]; gap = (w.p[0] - v.p[0]) * d[0] + (w.p[1] - v.p[1]) * d[1]; shut = (v.v[0] - w.v[0]) * d[0] + (v.v[1] - w.v[1]) * d[1]
            if shut > 1e-12:
                s = max(gap / shut, 0.0)
                if s < best[0]: best = (s, 'edge', v, w)
        for r in live:
            da, db = E[r.a][0], E[r.b][0]
            if da[0] * db[1] - da[1] * db[0] >= -1e-9: continue
            for v in live:
                if v is r or v.next is r: continue
                d, n, c = E[v.b]; k = n[0] * r.v[0] + n[1] * r.v[1] - 1
                if k > -1e-9: continue
                s = (c + t - n[0] * r.p[0] - n[1] * r.p[1]) / k
                if s < -1e-7 or s >= best[0]: continue
                s = max(s, 0.0); w = v.next; q = r.p[0] + r.v[0] * s, r.p[1] + r.v[1] * s
                a = (v.p[0] + v.v[0] * s - q[0]) * d[0] + (v.p[1] + v.v[1] * s - q[1]) * d[1]; b = (w.p[0] + w.v[0] * s - q[0]) * d[0] + (w.p[1] + w.v[1] * s - q[1]) * d[1]
                if a <= 1e-6 and b >= -1e-6: best = (s, 'split', r, v)
        s, kind, v, w = best
        if s > 1e8: break
        t += s
        for q in live: q.p = (q.p[0] + q.v[0] * s, q.p[1] + q.v[1] * s)
        if kind == 'stop':
            stops.pop(0)
            for q in live: a, b = (*q.p, t), (*q.next.p, t); close(q.seg, a, b); q.seg = ([a], [b])
            if not stops:
                seen = set()
                for q in live:
                    if id(q) in seen: continue
                    ring = []; z = q
                    while id(z) not in seen: seen.add(id(z)); ring.append(z.p); z = z.next
                    left.append(ring)
                break
        elif kind == 'edge':
            P = (*v.p, t); close(v.seg, P); v.prev.seg[1].append(P); w.seg[0].append(P)
            v.b = w.b; v.seg = w.seg; v.next = w.next; w.next.prev = v; live.remove(w); speed(v)
        else:
            r, P = v, (*v.p, t); a, b = w, w.next; close(a.seg, (*a.p, t), P, (*b.p, t)); r.prev.seg[1].append(P); r.seg[0].append(P)
            m = V(); m.p = r.p; m.a = a.b; m.b = r.b; m.seg = r.seg; m.next = r.next; r.next.prev = m; m.prev = a
            r.b = a.b; r.next = b; b.prev = r; r.seg = ([P], [(*b.p, t)]); a.next = m; a.seg = ([(*a.p, t)], [P]); live.append(m); speed(r); speed(m)
        for q in list(live):
            # a loop of two edges is a ridge: both facets end on it
            if q in live and q.next.next is q:
                z = q.next; a, b = (*q.p, t), (*z.p, t); close(q.seg, a, b); close(z.seg, b, a); live.remove(q); live.remove(z)
            elif q in live and q.next is q: live.remove(q)
    return out, left
