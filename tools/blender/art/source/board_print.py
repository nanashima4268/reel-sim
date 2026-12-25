"""
Puts the print of the board together: the ice (board-cg), and over it what a printer adds to such a sheet: dark ground beside the
rail with a scale, a compass card behind the start, the crew in broken frames, the name, a few words.
  uv run --offline --no-project --with fonttools --with brotli --with pillow --with numpy python tools/blender/art/source/board_print.py
Writes beside itself: board-print.webp (the colours, 434 x 462 mm) and board-press.png (red: hot-stamped foil, green: flat graphics
that take no frost, blue: where there is ink at all). The figures and board-cg.webp lie beside it (a newer board-cg-4k.png in out/art3 is taken first).
"""
import base64, io, math, os, random, subprocess, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ART = os.path.dirname(HERE); ROOT = os.path.abspath(HERE + '/../../../..')
sys.path.insert(0, ART)
import vec, title_shape
from marks import matrix
RAW = ROOT + '/out/art3/'
W, H = 3848, 4096; PX, PY = 217.0, 231.0; MM = W / 2 / PX
Image.MAX_IMAGE_PIXELS = None

def first(*names):
    return next((RAW + n if os.path.exists(RAW + n) else HERE + '/' + n for n in names if os.path.exists(RAW + n) or os.path.exists(HERE + '/' + n)), None)
def soft(a, r):
    """a blur of the width of a gaussian of r pixels: three running means"""
    a = np.asarray(a, np.float32); q = max(1, round((math.sqrt(4 * r * r + 1) - 1) / 2))
    if r < 0.4: return a
    for ax in (0, 1):
        for _ in range(3):
            c = np.cumsum(np.pad(a, [(q + 1, q) if i == ax else (0, 0) for i in (0, 1)], 'edge'), ax, dtype=np.float64); n = a.shape[ax]
            a = ((c[2 * q + 1:] - c[:-2 * q - 1]) if ax == 0 else (c[:, 2 * q + 1:] - c[:, :-2 * q - 1])).astype(np.float32) / (2 * q + 1)
    return a
def opened(a, k):
    """without its bright lines thinner than 2k pixels"""
    for best in (np.minimum, np.maximum):
        for ax in (0, 1): a = best.reduce([np.roll(a, d, ax) for d in range(-k, k + 1)])
    return a
def smooth(v, a, b): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
Y, X = np.mgrid[0:H, 0:W].astype(np.float32); X = X / MM - PX; Y = PY - Y / MM     # millimetres, y up
def spot(x, y, rx, ry): return np.exp(-(((X - x) / rx) ** 2 + ((Y - y) / ry) ** 2))
def reach(): return np.hypot(X, Y - np.clip(Y, -14, 14))                            # from the middle of the round field

# ------------------------------------------------------------------ the ice
def ground():
    """the computed picture, graded: deep water and night, a few faces brilliant, the rest held back; the ship's light warms the middle"""
    a = np.asarray(Image.open(first('board-cg-4k.png', 'board-cg.webp')).convert('RGB').resize((W, H), Image.LANCZOS), np.float32) / 255
    lum = a @ np.array([0.25, 0.6, 0.15], np.float32); wide = soft(lum, 60); r = reach()
    # the computer drew a white line round every block; on a print that reads as a pen, so most of it goes
    plain = np.stack([soft(opened(a[..., i], 6), 2.5) for i in range(3)], -1); thin = np.clip((lum - plain @ np.array([0.25, 0.6, 0.15], np.float32)) * 5 - 0.15, 0, 1) * 0.86 * (1 - 0.6 * smooth(soft(lum, 30), 0.34, 0.58))
    a = a + (plain - a) * thin[..., None]; lum = a @ np.array([0.25, 0.6, 0.15], np.float32)
    # snow is what is pale; it falls off into blue shade towards the player and the rim
    pale = smooth(lum, 0.38, 0.75) * smooth(1 - (a.max(-1) - a.min(-1)), 0.35, 0.75)
    hold = 0.50 + 0.62 * spot(10, -96, 120, 34) + 0.30 * spot(165, 45, 40, 90) + 0.25 * spot(-185, 30, 40, 90)
    hold *= 1 - 0.62 * smooth(-Y, 122, 178); hold *= 1 - 0.55 * smooth(r, 178, 214); hold = np.clip(hold, 0.13, 1.15)
    near = smooth(-Y, 118, 165)[..., None]; fine = np.stack([soft(a[..., i], 7) for i in range(3)], -1); a = a + (fine - a) * near * 0.62   # what lies near the player is out of the picture's focus
    crest = np.clip((lum - wide - 0.10) * 2.6, 0, 1) * smooth(lum, 0.5, 0.85) * (1 - 0.55 * near[..., 0])
    b = np.clip((a - 0.035) / 0.965, 0, 1) ** 1.30; k = hold + (1.05 - hold) * crest * 0.35
    b *= k[..., None]
    # what is in shade is bluer, not greyer
    shade = np.clip((1 - k) * pale, 0, 1)[..., None]; b *= 1 - shade * np.array([0.62, 0.36, 0.0], np.float32)
    # the lamp of the ship: amber on the snow that faces it, and a path in the water
    warm = 1.0 * spot(18, -101, 74, 13) + 0.75 * spot(88, -84, 46, 12) + 0.55 * spot(-100, -98, 34, 14) + 0.5 * spot(150, -40, 26, 30); warm = np.clip(warm, 0, 1) * (0.25 + 0.75 * pale)
    b = b * (1 - warm[..., None]) + b.max(-1, keepdims=True) * np.array([1.16, 0.60, 0.20], np.float32) * warm[..., None]
    path = spot(4, -112, 20, 26) * (1 - pale) * smooth(lum, 0.16, 0.5); b += path[..., None] * np.array([0.85, 0.36, 0.06], np.float32)
    # colours a printer would call for
    g = b.mean(-1, keepdims=True); return np.clip(g + (b - g) * 1.14, 0, 1)

def inked():
    """where there is ink: the old cut, moved to the edges of the new picture"""
    s = np.asarray(Image.open(HERE + '/board-shapes.png').convert('L').resize((W, H), Image.BICUBIC), np.float32) / 255
    a = np.asarray(Image.open(first('board-cg-4k.png', 'board-cg.webp')).convert('RGB').resize((W, H), Image.LANCZOS), np.float32) / 255
    old = soft(s, 3 * MM); near = (old > 0.04) & (old < 0.96) & (Y > -92)
    # ice is blue or white, the light of the sky is green to teal, the night is dark
    ice = smooth(a[..., 2] - a[..., 1], 0.02, 0.09) * smooth(a[..., 2], 0.27, 0.42) + smooth(a.min(-1), 0.42, 0.60); ice = soft(ice, 0.6 * MM) > 0.42
    m = np.where(near, ice, s > 0.5).astype(np.float32); m[Y < -88] = 1
    # cut half a millimetre inside, where the picture's edge is still bright: no dark seam against the light behind
    return smooth(soft(soft(m, 0.9 * MM) > 0.5, 0.62 * MM), 0.84, 0.94)

# ------------------------------------------------------------------ what lies over it, drawn twice: in colour, and what the press does
class Sheet:
    """x right, y up, millimetres from the board's middle"""
    def __init__(s): s.c = vec.Print(2 * PX, 2 * PY); s.p = vec.Print(2 * PX, 2 * PY)
    def d(s, pts, shut=True): return 'M ' + ' L '.join(f'{x + PX:.3f} {PY - y:.3f}' for x, y in pts) + (' Z' if shut else '')
    def path(s, pts, fill='none', line=None, lw=0.2, foil=False, op=None, shut=True, cap='round', d=None):
        d = d or s.d(pts, shut); s.c.path(d, fill, line, lw, cap, op=op); k = '#ff0' if foil else '#0f0'
        s.p.path(d, k if fill != 'none' else 'none', k if line else None, lw, cap, op=op)
    def circle(s, x, y, r, fill='none', line=None, lw=0.2, foil=False, op=None):
        s.c.circle(x + PX, PY - y, r, fill, line, lw, op); k = '#ff0' if foil else '#0f0'; s.p.circle(x + PX, PY - y, r, k if fill != 'none' else 'none', k if line else None, lw, op)
    def text(s, t, x, y, size, fill='#fff', foil=False, **k):
        s.c.text(t, x + PX, PY - y, size, fill, **k); q = dict(k); k2 = '#ff0' if foil else '#0f0'
        if q.get('rim'): q['rim'] = ('#0f0', q['rim'][1]) if isinstance(q['rim'], tuple) else q['rim']
        s.p.text(t, x + PX, PY - y, size, k2, **q)
    def image(s, im, x0, y1, w, h, op=1.0, green=True):
        """a picture with its upper left corner at x0, y1"""
        def tag(q): f = io.BytesIO(); q.save(f, 'PNG', compress_level=1); return f'<image x="{x0 + PX:.3f}" y="{PY - y1:.3f}" width="{w:.3f}" height="{h:.3f}" preserveAspectRatio="none" opacity="{op}" xlink:href="data:image/png;base64,{base64.b64encode(f.getvalue()).decode()}"/>'
        s.c.raw(tag(im)); k = Image.new('RGBA', im.size, (0, 255 if green else 0, 0, 0)); k.putalpha(im.getchannel('A')); s.p.raw(tag(k))
    def raster(s, which):
        f = f'{ROOT}/out/art/board-{which}.svg'; os.makedirs(os.path.dirname(f), exist_ok=True); open(f, 'w').write(getattr(s, which).svg())
        subprocess.run(['rsvg-convert', '-w', str(W), '-h', str(H), '--unlimited', '-o', f[:-3] + 'png', f], check=True); return np.asarray(Image.open(f[:-3] + 'png').convert('RGBA'), np.float32) / 255

GOLD, INK, WHITE, AMBER = '#f0b850', '#02050c', '#f4f8fc', '#ff9a1f'
def ring(r, a):
    """a point of the round field's outline"""
    a = math.radians(a); return (r * math.cos(a), r * math.sin(a) + (14 if math.sin(a) > 0 else -14))
def turned(pts, x, y, deg=0, k=1.0): c, s = math.cos(math.radians(deg)) * k, math.sin(math.radians(deg)) * k; return [(x + c * p[0] - s * p[1], y + s * p[0] + c * p[1]) for p in pts]

def lane(S):
    """the way up beside the rail lies in the dark; a scale like that of a ship's compass runs along it"""
    out = [ring(224, a) for a in range(134, 283)]; inn = [ring(200.2, a) for a in range(134, 283)]
    S.path(out + inn[::-1], S.c.grad([(0, '#050d1d', 0), (0.12, '#040a17'), (1, '#02050b')]))
    S.path([ring(200.2, a) for a in range(145, 283)], line='#1f4f86', lw=0.35, shut=False)
    for i in range(146 * 2, 252 * 2 + 1):
        a = i / 2; big = i % 20 == 0; mid = i % 10 == 0
        if i % 2 and not 200 < a < 236: continue
        S.path([ring(201.4, a), ring(201.4 + (4.6 if big else 3.2 if mid else 1.7), a)], line=AMBER if big else '#7fb3e0', lw=0.42 if big else 0.24, shut=False, cap='butt')
        if big: x, y = ring(208.6, a); S.text(f'{(450 - int(a)) % 360:03d}', x, y, 3.3, '#cfe4f6', font='L', track=0.08, rot=180 - a)
    a = 222.5; S.path([ring(206.2, a - 0.45), ring(206.2, a + 0.45), ring(203.4, a)], AMBER)

def compass(S, x=0.0, y=-133.0, r=46.0):
    """the card behind the start: gold on night"""
    S.circle(x, y, r + 1.9, WHITE); S.circle(x, y, r + 1.1, INK)
    S.circle(x, y, r, S.c.radial([(0, '#16407c'), (0.55, '#0a1f45'), (1, '#030914')]))
    S.circle(x, y, r - 0.7, line=GOLD, lw=1.3, foil=True); S.circle(x, y, r - 7.6, line=GOLD, lw=0.45, foil=True)
    for i in range(72):
        a = math.radians(i * 5); long = i % 6 == 0; q = [(x + (r - 2.0) * math.cos(a), y + (r - 2.0) * math.sin(a)), (x + (r - (4.0 if long else 3.0)) * math.cos(a), y + (r - (4.0 if long else 3.0)) * math.sin(a))]
        if i % 9: S.path(q, line=GOLD, lw=0.5 if long else 0.25, foil=True, shut=False, cap='butt')
    for i, t in enumerate(('E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE')):
        a = math.radians(i * 45); S.text(t, x + (r - 4.4) * math.cos(a), y + (r - 4.4) * math.sin(a), 4.6 if i % 2 == 0 else 3.0, GOLD if i % 2 else WHITE, font='L', rot=90 - i * 45)
    for n, a, b, t in ((8, 0.44, 0.045, 22.5), (4, 0.62, 0.10, 45), (4, 0.80, 0.115, 0)):
        for i in range(n):
            q = math.radians(t + 360 * i / n); u = (math.cos(q), math.sin(q)); v = (-u[1], u[0]); R = r
            tip = (x + a * R * u[0], y + a * R * u[1]); l = (x + b * R * (u[0] + v[0]), y + b * R * (u[1] + v[1])); m = (x + b * R * (u[0] - v[0]), y + b * R * (u[1] - v[1]))
            S.path([tip, l, (x, y)], GOLD, foil=True); S.path([tip, m, (x, y)], '#4a2a0a'); S.path([tip, l, (x, y), m], line='#130a03', lw=0.18)

LINES = ((5.0, INK, False), (3.8, WHITE, False), (2.9, INK, False), (2.1, GOLD, True), (0.7, INK, False))
def frame(S, pts, inner):
    """a broken frame as such prints have them: white, black, a gold line, black, then what `inner` draws"""
    d = S.d(pts)
    S.path(None, INK, d=d); S.c.clip(d, lambda: inner(S.c))
    for lw, c, foil in LINES: S.path(None, 'none', c, lw, foil=foil, d=d)

def rays(S, pts, x, y, n, bright, dark, core, seed, turn=0.0):
    rnd = random.Random(seed)
    def _(p):
        p.path(S.d(pts), dark); a = turn
        while a < turn + 360:
            w = rnd.uniform(2.5, 9); b = a + w * rnd.uniform(0.3, 0.75); q = [(x, y)] + [(x + 220 * math.cos(math.radians(t)), y + 220 * math.sin(math.radians(t))) for t in (a, b)]; p.path(S.d(q), bright, op=round(rnd.uniform(0.25, 0.9), 2)); a += w
        p.circle(x + PX, PY - y, 300, p.radial([(0, core), (0.05, core, 0.75), (0.20, core, 0)])); p.circle(x + PX, PY - y, 300, p.radial([(0, '#000', 0), (0.22, '#000', 0), (0.42, '#000', 0.8), (1, '#000', 0.9)]))
    return _

def crew(name, high, flip=False, line=0.55, dark=0.45):
    """a cut-out with the edge line of a printed figure: white, then dark, then a soft shadow. Height in mm; returns the picture and its size in mm"""
    f = first(*name) if isinstance(name, tuple) else first(name)
    if not f: return None
    im = Image.open(f).convert('RGBA'); im = im.crop(im.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox()); px = MM * 1.25; w = round(im.width * high * px / im.height); im = im.resize((w, round(high * px)), Image.LANCZOS)
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    pad = round(4 * px); big = Image.new('RGBA', (im.width + 2 * pad, im.height + 2 * pad)); big.paste(im, (pad, pad)); a = np.asarray(big, np.float32) / 255; al = a[..., 3]
    def fat(d): r = d * px; return smooth(soft(al, r * 0.62), 0.030, 0.12)
    q = a[..., :3]; q = np.clip(q + 0.35 * (q - np.stack([soft(q[..., i], 1.6) for i in range(3)], -1)), 0, 1)
    white, black = fat(line * 1.6), fat((line + dark) * 1.7); shade = np.roll(soft(black, 1.6 * px), (round(1.6 * px), round(1.0 * px)), (0, 1)) * 0.65; shade[:round(1.7 * px)] = 0; shade[:, :round(1.1 * px)] = 0
    out = np.zeros_like(a); acc = np.zeros_like(al)
    for c, m in ((np.array([0.0, 0.01, 0.03]), shade), (np.array([0.01, 0.02, 0.05]), black), (np.array([0.97, 0.985, 1.0]), white), (q, al)):
        out[..., :3] = (c * m[..., None] + out[..., :3] * (acc * (1 - m))[..., None]) / np.maximum(m + acc * (1 - m), 1e-5)[..., None]; acc = m + acc * (1 - m)
    out[..., 3] = acc; return Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA'), big.width / px, big.height / px, pad / px

def stand(S, name, x, foot, high, within=None, waist=0.0, **k):
    """a figure whose middle is at x and whose lower edge is at `foot`; under `waist` it ends at the frame `within`, whose line then runs before it"""
    im, w, h, pad = crew(name, high, **k)
    if not within: S.image(im, x - w / 2, foot + h - pad, w, h); return
    low = [p if p[1] < waist else None for p in within]; i = next(i for i in range(len(low)) if low[i] and not low[i - 1]); run = []
    while low[i % len(low)]: run.append(low[i % len(low)]); i += 1
    n = len(within); j = within.index(run[0]); a, b = within[j - 1], within[i % n]
    cross = lambda p, q: (p[0] + (q[0] - p[0]) * (waist - p[1]) / (q[1] - p[1]), waist)
    run = [cross(a, run[0]), *run, cross(b, run[-1])]; far = 90 if run[-1][0] > run[0][0] else -90
    ring_ = [(x - far * 2, waist), *run, (x + far * 2, waist), (x + far * 2, waist + 300), (x - far * 2, waist + 300)]; d = S.d(ring_)
    for p in (S.c, S.p): p.n += 1; p.defs.append(f'<clipPath id="c{p.n}"><path d="{d}"/></clipPath>'); p.raw(f'<g clip-path="url(#c{p.n})">')
    S.image(im, x - w / 2, foot + h - pad, w, h)
    for p in (S.c, S.p): p.raw('</g>')
    for lw, c, foil in LINES: S.path(run, line=c, lw=lw, foil=foil, shut=False, cap='butt')

def shard(pts, seed, rough=1.2):
    """straight edges broken like ice"""
    rnd = random.Random(seed); out = []
    for a, b in zip(pts, pts[1:] + pts[:1]):
        out.append(a); l = math.dist(a, b); u = ((b[1] - a[1]) / l, -(b[0] - a[0]) / l)
        if l > 34: t = rnd.uniform(0.35, 0.65); d = rnd.uniform(-rough, rough); out.append((a[0] + (b[0] - a[0]) * t + u[0] * d, a[1] + (b[1] - a[1]) * t + u[1] * d))
    return out

def name(S, x, y, w, turn=0.0):
    """the machine's name in the letters of its sign, chiselled by the printer: light from above left"""
    parts = title_shape.letters(w); k = w / title_shape.W; at = lambda r: turned(r, x, y, turn)
    whole = ' '.join(S.d(at(r)) for part in parts for r in part)
    for lw, c, foil in ((8.6, INK, False), (6.4, WHITE, False), (5.0, INK, False), (3.0, GOLD, True), (1.5, INK, False)): S.path(None, 'none', c, lw * w / 110, foil=foil, d=whole)
    L = (-0.45, 0.80, 0.40)
    for part in parts:
        S.path(None, '#0a2a5c', d=' '.join(S.d(at(r)) for r in part)); facets, _ = title_shape.roof(part, [30])
        for f in facets:
            (x0, y0, t0), (x1, y1, t1) = f[0], f[1]; l = math.hypot(x1 - x0, y1 - y0)
            if l < 1e-6: continue
            n = ((y1 - y0) / l * 0.72, -(x1 - x0) / l * 0.72, 0.69); v = max(0.0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]); cy = sum(p[1] for p in f) / len(f) / (18 * w / 110)
            t = min(1, max(0, (v - 0.02) * 1.35)); lo, mid, hi = np.array([10, 44, 110]), np.array([120, 196, 246]), np.array([255, 255, 255])
            c = lo + (mid - lo) * min(1, t * 1.8) if t < 0.55 else mid + (hi - mid) * min(1, (t - 0.55) / 0.4); c = c * (1 + 0.10 * cy); c = np.clip(c, 0, 255)
            S.path(at([p[:2] for p in f]), '#%02x%02x%02x' % tuple(int(q) for q in c), line='#%02x%02x%02x' % tuple(int(q) for q in c), lw=0.05)

def words(S):
    S.text('AURORA ROUTE', -52, -191.0, 6.0, AMBER, font='L', track=0.34, rim=(INK, 2.0))
    # called out over the captain, along the rail
    t = '進路、真北。'; at = [0, 1.0, 1.72, 2.42, 3.42, 4.18]
    for rim, c, foil in ((2.7, INK, False), (2.1, AMBER, False), (1.35, INK, False), (0, WHITE, False)):
        for q, u in zip(t, at):
            x, y = turned([((u - 2.0) * 12.6, 0)], 106, -170.5, 27)[0]; k = 13.2 if q not in '、。' else 11
            S.text(q, x, y, k, c, rot=-27, skew=8, fat=0.028, **(dict(rim=(c, rim)) if rim else {}))

def labels():
    """the small white card such boards carry by law's custom: what it pays, its name, how often it hits; a code that carries nothing"""
    K = '#17181b'; p = vec.Print(37, 13.4)
    p.path('M 0.9 4.4 L 34.9 0.1 Q 36.8 -0.1 36.8 1.6 V 12 Q 36.8 13.2 35.6 13.2 H 1.4 Q 0.2 13.2 0.2 12 V 5.4 Q 0.2 4.5 0.9 4.4 Z', '#e9ecec'); matrix(p, 1.9, 5.5, 6.6, 40961, n=16)
    p.text('1&3&5&15', 35.6, 3.2, 2.5, K, 'L', 'r', 1.15, 0.05); p.rect(0.2, 4.75, 36.6, 0.14, K); p.text('P極光航路', 10.2, 6.9, 2.75, K, align='l', track=0.03); p.rect(10.2, 8.75, 25.4, 0.22, K)
    p.text('大当り確率 1/199.8', 10.2, 10.1, 1.55, K, 'R', 'l'); p.text('AR1-003017', 35.6, 11.9, 1.55, K, 'R', 'r'); p.save('source/board-cert', 22)

def main():
    if os.path.exists(RAW + 'board-cg-4k.png'): Image.open(RAW + 'board-cg-4k.png').convert('RGB').save(HERE + '/board-cg.webp', quality=88, method=6)
    labels(); S = Sheet()
    compass(S)
    left = shard([(-226, -26), (-190, -40), (-176, -30), (-158, -43), (-116, -36), (-122, -56), (-88, -70), (-104, -92), (-101, -118), (-78, -146), (-104, -150), (-112, -200), (-226, -200)], 'navigator')
    frame(S, left, rays(S, left, -150, -84, 40, '#17d39a', '#03262f', '#c8ffe4', 'n'))
    stand(S, 'navigator-smile.webp', -152, -176, 128)
    right = shard([(62, -230), (63, -197), (39, -177), (58, -152), (50, -128), (78, -122), (90, -99), (112, -110), (136, -90), (150, -104), (226, -96), (226, -230)], 'captain')
    frame(S, right, rays(S, right, 112, -138, 40, '#ff9d1e', '#5a1c04', '#ffe39a', 'c'))
    stand(S, 'captain-stand.webp', 109, -224, 118)
    high = shard([(146, 32), (160, 52), (150, 74), (162, 90), (156, 112), (178, 106), (186, 124), (230, 100), (230, 34), (204, 30), (186, 40), (170, 26)], 'engineer')
    frame(S, high, rays(S, high, 184, 78, 34, '#5b7dff', '#12093f', '#d8e0ff', 'e'))
    stand(S, 'engineer-laugh.webp', 189, 27, 67, within=high, waist=45)
    lane(S)
    name(S, -51, -171, 108, 3.0); words(S)
    bg = ground(); ink = inked(); c, p = S.raster('c'), S.raster('p'); al = c[..., 3:]
    out = bg * (1 - al) + c[..., :3] * al
    # black ink runs out into the rim
    press = np.stack([p[..., 0] * p[..., 3] * al[..., 0], p[..., 3] * al[..., 0], np.maximum(ink, al[..., 0])], -1)
    Image.fromarray((out * 255 + 0.5).astype(np.uint8)).save(HERE + '/board-print.webp', quality=93, method=6)
    Image.fromarray((np.clip(press, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((W // 2, H // 2), Image.LANCZOS).save(HERE + '/board-press.png', optimize=True)
    q = out * press[..., 2:] + np.array([0.0, 0.02, 0.06]) * (1 - press[..., 2:]); Image.fromarray((np.clip(q, 0, 1) * 255).astype(np.uint8)).resize((W // 3, H // 3), Image.LANCZOS).save(ROOT + '/out/art/board-print-look.png')

if __name__ == '__main__': main()
