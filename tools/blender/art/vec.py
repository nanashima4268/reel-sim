"""
A small typesetter for the machine's prints: millimetres in, SVG with every letter as an outline, PNG out (rsvg-convert).
Letters are never set as the typeface gives them: width, weight, spacing and the size of kana and units are chosen per line.
"""
import json, math, os, subprocess
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(HERE + '/../../..')
# BIZ UDPGothic in full (SIL OFL 1.1, the licence is public/type/bizudpgothic.txt) if it is installed; the game's subset lacks some characters
_home = os.path.expanduser('~/Library/Fonts/')
FILES = {
    'B': (_home + 'BIZUDPGothic-Bold.ttf', 'public/type/bizudpgothic.woff2'),
    'R': (_home + 'BIZUDPGothic-Regular.ttf', 'public/fonts/lend-400.woff2'),
    'L': ('public/type/barlowcondensed.woff2',),
    'D': ('public/type/delagothicone.woff2',),
    'M': ('public/fonts/ctr-round-black.woff2',),
}
_open = {}
def face(k):
    if k not in _open:
        f = next(p for p in FILES[k] if os.path.exists(os.path.join(ROOT, p)))
        t = TTFont(os.path.join(ROOT, f)); s = t.getGlyphSet(); _open[k] = (t, s, t.getBestCmap(), t['head'].unitsPerEm, t['hmtx'])
    return _open[k]

KANA = set(chr(c) for c in range(0x3041, 0x30ff)) - {'ー'}
def f(v): return f'{v:.4f}'.rstrip('0').rstrip('.')

class Run:
    """one line of letters, laid out from x = 0 with the baseline at y = 0 (y down)"""
    def __init__(s, text, size, font='B', cond=1.0, track=0.0, kana=1.0, digits=None, unit=None):
        s.d = []; s.x0 = s.y0 = 1e9; s.x1 = s.y1 = -1e9; at = 0.0
        for i, c in enumerate(text):
            k, sz, cw = font, size, cond
            if digits and (c.isdigit() or c in '.,/~%:-ACGHKMNPSTVWZ×=＝'): k, sz, cw = digits
            elif c in KANA: sz = size * kana
            t, gs, cm, em, hm = face(k)
            if ord(c) not in cm:
                k = 'B'; t, gs, cm, em, hm = face(k)
            if ord(c) not in cm: raise SystemExit(f'no letter {c!r} in {text!r}')
            g = cm[ord(c)]; q = sz / em; adv = hm[g][0] * q * cw
            pen = SVGPathPen(gs, ntos=f); gs[g].draw(TransformPen(pen, (q * cw, 0, 0, -q, at, 0))); s.d.append(pen.getCommands())
            b = BoundsPen(gs); gs[g].draw(b)
            if b.bounds:
                s.x0 = min(s.x0, at + b.bounds[0] * q * cw); s.x1 = max(s.x1, at + b.bounds[2] * q * cw); s.y0 = min(s.y0, -b.bounds[3] * q); s.y1 = max(s.y1, -b.bounds[1] * q)
            at += adv + track * size
        s.w = at - track * size

class Print:
    def __init__(s, w, h): s.w, s.h, s.o, s.defs, s.n = w, h, [], [], 0
    def raw(s, x): s.o.append(x); return s
    def rect(s, x, y, w, h, fill='none', r=0, line=None, lw=0.2, op=None):
        return s.raw(f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(r)}" fill="{fill}"' + (f' stroke="{line}" stroke-width="{f(lw)}"' if line else '') + (f' opacity="{op}"' if op else '') + '/>')
    def path(s, d, fill='none', line=None, lw=0.2, cap='round', at=None, k=1, rot=0, op=None, rule=None):
        t = f' transform="translate({f(at[0])} {f(at[1])}) rotate({rot}) scale({k})"' if at else ''
        return s.raw(f'<path d="{d}" fill="{fill}"' + (f' fill-rule="{rule}"' if rule else '') + (f' stroke="{line}" stroke-width="{f(lw)}" stroke-linecap="{cap}" stroke-linejoin="round"' if line else '') + (f' opacity="{op}"' if op else '') + t + '/>')
    def circle(s, x, y, r, fill='none', line=None, lw=0.2, op=None):
        return s.raw(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{fill}"' + (f' stroke="{line}" stroke-width="{f(lw)}"' if line else '') + (f' opacity="{op}"' if op else '') + '/>')
    def grad(s, stops, x1=0, y1=0, x2=0, y2=1):
        s.n += 1; k = f'g{s.n}'
        s.defs.append(f'<linearGradient id="{k}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a[0]}"' if a else '') + '/>' for o, c, *a in stops) + '</linearGradient>'); return f'url(#{k})'
    def radial(s, stops, cx=0.5, cy=0.5, r=0.5, fx=None, fy=None):
        s.n += 1; k = f'g{s.n}'
        s.defs.append(f'<radialGradient id="{k}" cx="{cx}" cy="{cy}" r="{r}" fx="{cx if fx is None else fx}" fy="{cy if fy is None else fy}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a[0]}"' if a else '') + '/>' for o, c, *a in stops) + '</radialGradient>'); return f'url(#{k})'
    def clip(s, d, body):
        """what `body` draws is seen only inside the path d"""
        s.n += 1; k = f'c{s.n}'; s.defs.append(f'<clipPath id="{k}"><path d="{d}"/></clipPath>'); s.raw(f'<g clip-path="url(#{k})">'); body(); return s.raw('</g>')
    def text(s, t, x, y, size, fill='#fff', font='B', align='c', cond=1.0, track=0.0, kana=1.0, fat=0.0, rim=None, room=None, digits=None, skew=0, rot=0, base=False):
        """y is the middle of the letters (or with `base` their baseline); `fat` adds weight all round, `rim` = (colour, width) runs outside, `room` narrows the line until it fits"""
        r = Run(t, size, font, cond, track, kana, digits)
        if room and r.w > room: r = Run(t, size, font, cond * room / r.w, track * room / r.w, kana, digits and (digits[0], digits[1], digits[2] * room / r.w))
        ref = Run('国' if font in 'BRD' and any(ord(c) > 0x3000 for c in t) else 'H', size if not digits or any(ord(c) > 0x3000 for c in t) else digits[1], font)
        dy = 0 if base else -(ref.y0 + ref.y1) / 2
        dx = {'c': -(r.x0 + r.x1) / 2, 'l': -r.x0, 'r': -r.x1}[align]
        tr = f' transform="translate({f(x)} {f(y)})' + (f' rotate({rot})' if rot else '') + (f' skewX({-skew})' if skew else '') + f' translate({f(dx)} {f(dy)})"'
        d = ''.join(r.d)
        if rim: s.raw(f'<path d="{d}" fill="{rim[0]}" stroke="{rim[0]}" stroke-width="{f(2 * rim[1] + 2 * fat * size)}" stroke-linejoin="round"{tr}/>')
        s.raw(f'<path d="{d}" fill="{fill}"' + (f' stroke="{fill}" stroke-width="{f(2 * fat * size)}" stroke-linejoin="round"' if fat else '') + f'{tr}/>')
        s.last = r; return r.x1 - r.x0
    def lines(s, ts, x, y, size, step, **k):
        for i, t in enumerate(ts): s.text(t, x, y + i * step, size, **k)
        return s
    def column(s, t, x, y, size, step=1.02, **k):
        """upright Japanese: letters one under another from y down; long marks turn"""
        for i, c in enumerate(t):
            s.text('｜' if c == 'ー' else c, x, y + (i + 0.5) * size * step, size, **k)
        return s
    def sum(s, parts, x, y, align='c', gap=0.0):
        """words of different size on one baseline: (text, size, options)"""
        rs = [Run(t, z, o.get('font', 'B'), o.get('cond', 1.0), o.get('track', 0)) for t, z, o in parts]
        w = sum(r.x1 - r.x0 for r in rs) + gap * (len(rs) - 1); at = {'c': x - w / 2, 'l': x, 'r': x - w}[align]
        for r, (t, z, o) in zip(rs, parts): s.text(t, at, y, z, align='l', base=True, **o); at += r.x1 - r.x0 + gap
        return w
    def svg(s): return f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {f(s.w)} {f(s.h)}" width="{f(s.w)}" height="{f(s.h)}"><defs>{"".join(s.defs)}</defs>{"".join(s.o)}</svg>'
    def save(s, name, px, how=None):
        """px: pixels to the millimetre; how: the press it comes from (see press)"""
        svg = f'{ROOT}/out/art/{name}.svg'; os.makedirs(os.path.dirname(svg), exist_ok=True); open(svg, 'w').write(s.svg())
        subprocess.run(['rsvg-convert', '-w', str(round(s.w * px)), '-h', str(round(s.h * px)), '--unlimited', '-o', f'{HERE}/{name}.png', svg], check=True)
        if how: press(f'{HERE}/{name}.png', px, how, name)

# (gain, wander of the edge, slip between the inks) in millimetres
PRESS = {'silk': (0.02, 0.012, 0.0), 'label': (0.012, 0.006, 0.028), 'offset': (0.03, 0.0, 0.05)}
def press(path, px, how, seed):
    """ink is not a vector: corners fill in a little, edges wander, and the four colours never lie quite on one another"""
    import numpy as np, zlib; from PIL import Image
    rnd = np.random.default_rng(zlib.crc32(seed.encode())); gain, wander, slip = (v * px for v in PRESS[how]); im = Image.open(path).convert('RGBA'); a = np.asarray(im, np.float32) / 255; h, w = a.shape[:2]
    def soft(q, r):
        if r < 0.2: return q
        n = max(1, round(2.6 * r)); g = np.exp(-0.5 * (np.arange(-n, n + 1) / r) ** 2).astype(np.float32); g /= g.sum()
        for ax in (0, 1):
            t = np.pad(q, [(n, n) if ax == i else (0, 0) for i in (0, 1)], 'edge'); m = q.shape[ax]
            q = sum(g[i] * (t[i:i + m] if ax == 0 else t[:, i:i + m]) for i in range(2 * n + 1))
        return q
    move = lambda q, dx, dy: np.asarray(Image.fromarray(q.astype(np.float32)).transform((w, h), Image.AFFINE, (1, 0, dx, 0, 1, dy), Image.BICUBIC), np.float32)
    al = a[..., 3]; rgb = a[..., :3]
    if slip:
        k = 1 - rgb.max(-1); ink = [rgb.max(-1) - rgb[..., i] for i in range(3)]; d = rnd.normal(0, slip * 0.6, (4, 2)); d[3] = 0
        # the black plate moves nothing: it is what one reads
        ink = [soft(move(q, *d[i]), gain) for i, q in enumerate(ink)]; k = soft(k, gain * 0.5); rgb = np.stack([1 - k - q for q in ink], -1)
    if wander:
        n = np.asarray(Image.fromarray(soft(rnd.normal(0, 1, (h // 3 + 2, w // 3 + 2)).astype(np.float32), 1.1)).resize((w, h), Image.BICUBIC), np.float32); n = n / (n.std() + 1e-6)
        s = soft(al, max(gain, 0.7)); e = np.clip((s - 0.44 + n * 0.04) * 2.6 + 0.5, 0, 1); solid = al.min() > 0.99; al = al if solid else np.where((s > 0.02) & (s < 0.98), np.minimum(e, 1), al) * np.where(al.max() < 0.95, al.max(), 1)
    out = np.concatenate([rgb, al[..., None]], -1); Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(path, compress_level=7)
