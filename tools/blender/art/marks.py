"""Pictograms, drawn by hand on a square of 100 with the origin in its middle (y down). Each takes a print, a place and a size in millimetres."""
import math

def put(p, d, x, y, s, fill='none', line=None, lw=6, rot=0, rule=None, cap='round', op=None):
    return p.path(d, fill, line, lw, cap, at=(x, y), k=s / 100, rot=rot, rule=rule, op=op)
def disc(cx, cy, r): return f'M {cx - r} {cy} a {r} {r} 0 1 0 {2 * r} 0 a {r} {r} 0 1 0 {-2 * r} 0 Z'

def triangle(p, x, y, s, fill='#f6c800', ink='#141414', line=True):
    """the sign for danger: a rounded triangle, the mark tapering downwards"""
    put(p, 'M 0 -43 L 49 41 L -49 41 Z', x, y, s, ink if line else fill, ink if line else fill, 9)
    put(p, 'M 0 -35 L 41.5 36.5 L -41.5 36.5 Z', x, y, s, fill, fill, 6)
    put(p, 'M -5.6 -15 Q -5.6 -20 0 -20 Q 5.6 -20 5.6 -15 L 3.2 13 Q 3 15.6 0 15.6 Q -3 15.6 -3.2 13 Z ' + disc(0, 25.4, 5), x, y, s, ink)
def triangle_line(p, x, y, s, ink, lw=6):
    put(p, 'M 0 -40 L 46 38 L -46 38 Z', x, y, s, 'none', ink, lw)
    put(p, 'M -5 -14 Q -5 -19 0 -19 Q 5 -19 5 -14 L 3 13 Q 3 15 0 15 Q -3 15 -3 13 Z ' + disc(0, 24.6, 4.6), x, y, s, ink)
def bar(p, x, y, s, ink='#d3202c', ground=None, lw=9):
    """forbidden: the ring and its slash, over what is drawn before"""
    if ground: p.circle(x, y, s * 0.48, ground)
    put(p, disc(0, 0, 45), x, y, s, 'none', ink, lw); put(p, 'M -31.8 -31.8 L 31.8 31.8', x, y, s, 'none', ink, lw, cap='butt')

# a right hand, the forefinger out, seen from its back
POINT = 'M -9 -46 q 0 -6.4 6.4 -6.4 q 6.4 0 6.4 6.4 l 0 33 q 1 -3.4 5.8 -3.4 q 5.4 0 6 4.6 q 1.4 -2.6 5.4 -2.4 q 5 .3 5.4 4.8 q 1.4 -1.8 4.6 -1.6 q 5 .4 5 6.6 l 0 21 q 0 9 -4.4 16 l 0 14.4 l -31 0 l 0 -10 q -8.6 -6.6 -14 -17.6 l -8.6 -17 q -2.6 -5.4 1.4 -7.6 q 4 -2 7.6 2.2 l 4 5.4 Z'
FOLD = 'M 3.8 -14 l 0 12 M 15.6 -11.4 l 0 10 M 26.4 -8.6 l 0 9'
def finger(p, x, y, s, ink, paper=None, lw=4.4, rot=0):
    if paper: put(p, POINT, x, y, s, paper, ink, lw, rot); put(p, FOLD, x, y, s, 'none', ink, lw * 0.8, rot)
    else: put(p, POINT, x, y, s, ink, rot=rot)
# an open hand
PALM = 'M -17 46 q -14 -13 -20 -29 l -7 -17 q -2 -6 3 -7.6 q 4.6 -1.4 7.4 3.4 l 7 11 l 0 -40 q 0 -6 5.4 -6 q 5.4 0 5.4 6 l 0 25 l 1.6 0 l 0 -32 q 0 -6 5.5 -6 q 5.5 0 5.5 6 l 0 32 l 1.6 0 l 0 -28 q 0 -6 5.4 -6 q 5.4 0 5.4 6 l 0 30 l 1.6 0 l 0 -19 q 0 -5.6 5 -5.6 q 5 0 5 5.6 l 0 37 q 0 21 -13 32.6 Z'
def palm(p, x, y, s, ink, rot=0): put(p, PALM, x, y, s, ink, rot=rot)

def speaker(p, x, y, s, ink, waves=2):
    put(p, 'M -44 -15 L -27 -15 L -5 -34 L -5 34 L -27 15 L -44 15 Z', x, y, s, ink, ink, 4)
    for i in range(waves):
        r = 16 + 14 * i; put(p, f'M {6 + 5 * i} {-r} A {r * 1.25} {r * 1.25} 0 0 1 {6 + 5 * i} {r}', x, y, s, 'none', ink, 7)
def sun(p, x, y, s, ink, r=17, a=27, b=42, n=8):
    p.circle(x, y, r * s / 100, ink)
    for i in range(n):
        c, d = math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n); put(p, f'M {a * c:.2f} {a * d:.2f} L {b * c:.2f} {b * d:.2f}', x, y, s, 'none', ink, 7.5)
def steps(p, x, y, w, h, ink, n=5):
    """rising bars from less to more"""
    b = w / (n * 1.45 - 0.45)
    for i in range(n): k = h * (0.28 + 0.72 * i / (n - 1)); p.rect(x + i * b * 1.45, y + h / 2 - k, b, k, ink, b * 0.12)
def arrow(p, x, y, s, ink, rot=0, tail=True):
    put(p, 'M 0 38 L -34 -2 L -14 -2 L -14 -36 L 14 -36 L 14 -2 L 34 -2 Z' if tail else 'M 0 26 L -36 -20 L 36 -20 Z', x, y, s, ink, ink, 5, rot)
def ball(p, x, y, r, ink): p.circle(x, y, r, ink); p.path(f'M {x - r * 0.58} {y - r * 0.22} A {r * 0.62} {r * 0.62} 0 0 1 {x - r * 0.05} {y - r * 0.62}', 'none', '#fff', r * 0.17)
def card(p, x, y, s, ink, paper='none'):
    p.rect(x - s * 0.5, y - s * 0.315, s, s * 0.63, paper, s * 0.05, ink, s * 0.05); p.rect(x - s * 0.5, y - s * 0.17, s, s * 0.13, ink)
    p.path(f'M {x - s * 0.36} {y + s * 0.15} h {s * 0.32}', 'none', ink, s * 0.05)
def cigarette(p, x, y, s, ink):
    put(p, 'M -42 8 H 20 V 21 H -42 Z M 24 8 H 31 V 21 H 24 Z M 35 8 H 42 V 21 H 35 Z', x, y, s, ink)
    put(p, 'M 38 1 C 38 -8 30 -9 24 -10 C 15 -11 13 -21 21 -26 M 28 1 C 27 -3 22 -4 17 -4 C 5 -5 3 -17 9 -24', x, y, s, 'none', ink, 5)
def socket(p, x, y, s, ink):
    """a plug on its lead"""
    put(p, 'M -22 -14 H 22 V 6 Q 22 22 6 24 L 6 30 L -6 30 L -6 24 Q -22 22 -22 6 Z M -14 -40 H -6 V -18 H -14 Z M 6 -40 H 14 V -18 H 6 Z', x, y, s, ink, ink, 4)
    put(p, 'M 0 30 C 0 46 -18 40 -22 48', x, y, s, 'none', ink, 6)
def person(p, x, y, s, ink):
    put(p, disc(0, -36, 10) + ' M -17 -20 Q -17 -24 -12 -24 L 12 -24 Q 17 -24 17 -20 L 17 12 Q 17 15 14 15 Q 11 15 11 12 L 11 -10 L 9.4 -10 L 9.4 44 Q 9.4 48 5.6 48 Q 1.6 48 1.6 44 L 1.6 14 L -1.6 14 L -1.6 44 Q -1.6 48 -5.6 48 Q -9.4 48 -9.4 44 L -9.4 -10 L -11 -10 L -11 12 Q -11 15 -14 15 Q -17 15 -17 12 Z', x, y, s, ink)
def runner(p, x, y, s, ink, rot=0):
    """leaves through a door to the left"""
    put(p, disc(-9, -37, 8.6), x, y, s, ink)
    put(p, 'M -8 -22 L 10 -16 L 14 6', x, y, s, 'none', ink, 15); put(p, 'M 13 4 L -7 18 L -5 40 L -15 42', x, y, s, 'none', ink, 9.6); put(p, 'M 14 4 L 23 24 L 42 27', x, y, s, 'none', ink, 9.6)
    put(p, 'M -9 -20 L -22 -7 L -34 -14', x, y, s, 'none', ink, 7.6); put(p, 'M 9 -17 L 24 -8 L 28 7', x, y, s, 'none', ink, 7.6)
def button_jump(p, x, y, s, ink, burst):
    """a big push button that springs up at a hand"""
    pts = []
    for i in range(26):
        a = math.pi * (1 + i / 25); r = 46 if i % 2 else 33; pts.append(f'{r * 1.02 * math.cos(a):.1f} {6 + r * math.sin(a):.1f}')
    put(p, 'M ' + ' L '.join(pts) + ' Z', x, y, s, burst)
    put(p, 'M -25 8 C -25 -15 25 -15 25 8 C 25 13 -25 13 -25 8 Z', x, y, s, '#101114', ink, 5); put(p, 'M -15 -3 Q -8 -9 2 -9', x, y, s, 'none', ink, 3.4)
    put(p, 'M -36 26 C -36 14 36 14 36 26 L 36 36 C 36 48 -36 48 -36 36 Z', x, y, s, '#101114', ink, 5); put(p, 'M -36 26 C -36 37 36 37 36 26', x, y, s, 'none', ink, 4)
def rose(p, x, y, r, ink, ring=True):
    """the compass of the machine"""
    for n, a, b, t in ((4, 0.66, 0.13, 45), (4, 1.0, 0.16, 0)):
        for i in range(n):
            q = math.radians(t + 360 * i / n); u = (math.sin(q), -math.cos(q)); v = (math.cos(q), math.sin(q))
            p.path(f'M {x + a * r * u[0]:.3f} {y + a * r * u[1]:.3f} L {x + b * r * (u[0] + v[0]):.3f} {y + b * r * (u[1] + v[1]):.3f} L {x} {y} Z', ink)
            p.path(f'M {x + a * r * u[0]:.3f} {y + a * r * u[1]:.3f} L {x + b * r * (u[0] - v[0]):.3f} {y + b * r * (u[1] - v[1]):.3f} L {x} {y} Z', ink, op=0.55)
    if ring: p.circle(x, y, r * 0.52, 'none', ink, r * 0.035); p.circle(x, y, r * 0.58, 'none', ink, r * 0.015)
def barcode(p, x, y, w, h, seed, ink='#16171a'):
    """black lines that carry nothing"""
    v = seed; at = 0.0; bars = []
    while at < 95:
        v = (v * 1103515245 + 12345) % 2147483648; a = 1 + (v >> 9) % 3; b = 1 + (v >> 15) % 3; bars.append((at, a)); at += a + b
    k = w / (bars[-1][0] + bars[-1][1])
    for a, b in bars: p.rect(x + a * k, y, b * k, h, ink)
def matrix(p, x, y, w, seed, ink='#16171a', n=18):
    """a square code that carries nothing: its frame is a data matrix's, its cells are chance"""
    c = w / n; v = seed; p.rect(x, y, c, w, ink); p.rect(x, y + w - c, w, c, ink)
    for i in range(1, n): 
        if i % 2 == 0: p.rect(x + i * c, y, c, c, ink); p.rect(x + w - c, y + w - c - i * c, c, c, ink)
    for j in range(1, n - 1):
        for i in range(1, n - 1):
            v = (v * 1103515245 + 12345) % 2147483648
            if (v >> 12) % 2: p.rect(x + i * c, y + j * c, c * 1.02, c * 1.02, ink)
