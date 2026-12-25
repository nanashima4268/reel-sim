"""
What surrounds the LCD's figures (decision 0036), path-traced on one sheet: a ship's wheel, crests of ice crystal, the
navigator's eight instruments, a held ball, the ice shelf the balls lie on. 1 unit = 100 pixels of the sheet, x right,
y up from its lower left corner. Crystals and ball are grey on purpose: the game gives them each figure's colour.
Run: zsh tools/blender/lcd-parts.sh <out.png> [scale] [samples] [crop]
"""
from kit import *
import mathutils, mathutils.noise
from lcd_ship import Mesh, PARENT, cube, light, nodes, put, steel, tube, turned, hexa
W, H = 20.48, 10.24
V3 = Vector

def group(x, y, z=0, rot=(0, 0, 0), s=1.0):
    g = bpy.data.objects.new('g', None); bpy.context.collection.objects.link(g); g.location = (x, y, z); g.rotation_euler = rot; g.scale = (s, s, s); PARENT[0] = g; return g
def slab(pts, depth, m, at=(0, 0, 0), bevel=0.02, holes=(), turn=0.0, parent=True):
    c = bpy.data.curves.new('slab', 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'; c.extrude = max(0.001, depth / 2 - bevel); c.bevel_depth = bevel; c.bevel_resolution = 2; c.offset = -bevel
    for ring in (pts, *holes):
        s = c.splines.new('POLY'); s.points.add(len(ring) - 1); s.use_cyclic_u = True
        for q, p in zip(s.points, ring): q.co = (p[0], p[1], 0, 1)
    o = put('slab', c, m, at); o.rotation_euler = (0, 0, turn); return o
def disc(r, n=48): return [(r * math.cos(6.28318 * i / n), r * math.sin(6.28318 * i / n)) for i in range(n)]
def ring(r, w, m, at=(0, 0, 0), axis='z', n=96): return turned([(r + w * math.cos(a), w * math.sin(a)) for a in [6.28318 * k / 16 for k in range(17)]], m, at, axis, n)
def ball(r, m, at, n=32): return turned([(max(0.0005, r * math.sin(a)), -r * math.cos(a)) for a in [3.14159 * i / 20 for i in range(21)]], m, at, 'y', n)

def crystal(m, root, angle, long, wide, lean, rnd, turn=None):
    """a hexagonal prism that tapers a little and ends in uneven faces"""
    n = 6; t = rnd.random() if turn is None else turn; q = Mesh(); k = [rnd.uniform(0.78, 1.22) for _ in range(n)]
    lo = [V3((math.cos((i + t) * 1.0472) * wide * k[i] * 0.72, 0, math.sin((i + t) * 1.0472) * wide * k[i] * 0.72)) for i in range(n)]
    sh = [V3((v.x * 1.38, long * rnd.uniform(0.70, 0.84), v.z * 1.38)) for v in lo]; tip = V3((rnd.uniform(-0.25, 0.25) * wide, long, rnd.uniform(-0.2, 0.2) * wide))
    q.grid([[*lo, lo[0]], [*sh, sh[0]]], 0.5, False, flip=True)
    for i in range(n): q.poly([sh[(i + 1) % n], sh[i], tip])
    q.poly(lo)
    o = q.make('crystal', m, 0.0); w = o.modifiers.new('w', 'WELD'); w.merge_threshold = 0.0005; b = o.modifiers.new('b', 'BEVEL'); b.width = wide * 0.045; b.segments = 1
    o.location = root; o.rotation_euler = mathutils.Euler((lean, 0, angle - math.pi / 2)); return o
def crest(at, spread, m, seed, mist):
    """crystals that grow out of one root: large ones behind, small ones at the foot. `spread`: (first, last) angle"""
    rnd = random.Random(seed); g = group(*at)
    a0, a1 = spread; n = 7
    for i in range(n):
        u = (i + 0.5) / n + rnd.uniform(-0.04, 0.04); mid = 1 - abs(u - 0.5) * 2
        crystal(m, (0.10 * math.cos(a0), 0.0, -0.5 + 0.25 * (i % 2)), a0 + (a1 - a0) * u, 1.9 + 1.9 * mid ** 0.8 * rnd.uniform(0.85, 1.12), 0.22 + 0.10 * mid, 0.10 * (i % 2) - 0.05, rnd)
    for i in range(11):
        u = rnd.random(); crystal(m, (rnd.uniform(-0.2, 0.2), rnd.uniform(-0.15, 0.15), 0.15 + 0.3 * rnd.random()), a0 - 0.15 + (a1 - a0 + 0.3) * u, rnd.uniform(0.7, 1.7), rnd.uniform(0.09, 0.17), rnd.uniform(0, 0.35), rnd)
    PARENT[0] = None

def ice(name, clear=0.75, r=0.06, tone=0.95, cracks=0.35):
    """ice crystal: clear, with veils of fine cracks inside, frost here and there"""
    m = mat(name, Base_Color=(tone, tone, tone, 1), Roughness=r, IOR=1.33, Transmission_Weight=clear); n, l, b = nodes(m)
    geo = n.new('ShaderNodeNewGeometry'); tx = n.new('ShaderNodeTexNoise'); tx.inputs['Scale'].default_value = 1.4; tx.inputs['Detail'].default_value = 8; tx.inputs['Roughness'].default_value = 0.7; l.new(geo.outputs['Position'], tx.inputs['Vector'])
    vo = n.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = 1.5; l.new(geo.outputs['Position'], vo.inputs['Vector'])
    mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.0; mr.inputs['From Max'].default_value = 0.05; mr.inputs['To Min'].default_value = clear * cracks; mr.inputs['To Max'].default_value = clear; l.new(vo.outputs[0], mr.inputs[0]); l.new(mr.outputs[0], b.inputs['Transmission Weight'])
    r1 = n.new('ShaderNodeMapRange'); r1.inputs['From Min'].default_value = 0.45; r1.inputs['From Max'].default_value = 0.75; r1.inputs['To Min'].default_value = r; r1.inputs['To Max'].default_value = 0.42; l.new(tx.outputs[0], r1.inputs[0]); l.new(r1.outputs[0], b.inputs['Roughness'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.35; bp.inputs['Distance'].default_value = 0.06; l.new(tx.outputs[0], bp.inputs['Height']); l.new(bp.outputs[0], b.inputs['Normal'])
    return m

def wheel(x, y, brass, chrome, dark, wood):
    group(x, y); R = 1.72
    turned([(R - 0.17, -0.12), (R - 0.19, 0.0), (R - 0.15, 0.13), (R - 0.04, 0.17), (R - 0.02, 0.13), (R + 0.02, 0.13), (R + 0.04, 0.17), (R + 0.15, 0.13), (R + 0.19, 0.0), (R + 0.17, -0.12)], brass, axis='z', n=128)
    ring(R - 0.40, 0.035, chrome); ring(0.52, 0.06, brass, (0, 0, 0.05)); turned([(0.50, -0.1), (0.50, 0.08), (0.36, 0.16), (0.30, 0.16), (0.27, 0.24), (0.12, 0.30), (0.001, 0.31)], brass, axis='z', n=48)
    for i in range(8):
        o = group(x, y, 0, (0, 0, i * math.pi / 4))
        turned([(0.055, 0.45), (0.085, 0.62), (0.055, 0.80), (0.075, 1.0), (0.055, 1.25), (0.075, 1.40), (0.075, 1.56)], brass, axis='y', n=20)
        turned([(0.10, 1.90), (0.13, 1.93), (0.13, 1.99), (0.08, 2.02), (0.075, 2.05), (0.115, 2.16), (0.135, 2.32), (0.125, 2.44), (0.07, 2.52), (0.001, 2.53)], wood, axis='y', n=24); ring(0.10, 0.03, brass, (0, 1.90, 0), 'y', 24)
        for k in (-0.24, 0.24): o = turned([(0.055, 0.12), (0.05, 0.19), (0.001, 0.21)], chrome, (R * math.sin(k), R * math.cos(k), 0), 'z', 14)
        slab([(-0.10, -0.13), (0.10, -0.13), (0.10, 0.13), (-0.10, 0.13)], 0.10, chrome, (0, R, 0.16), 0.02)
    PARENT[0] = None

def instruments(x0, y0, brass, chrome, dark, cream, red, glass, amber, rope):
    cell = lambda i, turn=0.0, s=1.0: group(x0 + 2.56 * (i % 4) + 1.28, y0 - 2.56 * (i // 4) - 1.28, 0, (0, 0, turn), s)
    # an anchor with a rope round it
    cell(0, -0.22); ring(0.19, 0.055, brass, (0, 0.92, 0)); tube([(0, 0.76, 0), (0, -0.90, 0)], 0.10, chrome, res=4); turned([(0.13, 0.62), (0.16, 0.66), (0.16, 0.76), (0.11, 0.80)], brass, axis='y', n=24)
    tube([(-0.56, 0.46, 0), (0.56, 0.46, 0)], 0.075, brass, res=4); [ball(0.11, brass, (s * 0.58, 0.46, 0)) for s in (-1, 1)]
    arc = [(0.80 * math.sin(a), -0.12 - 0.80 * math.cos(a), 0) for a in [-1.2 + 2.4 * i / 24 for i in range(25)]]; tube(arc, 0.115, chrome, res=4)
    for s in (-1, 1): slab([(-0.26, -0.05), (0, 0.42), (0.26, -0.05), (0, 0.06)], 0.13, chrome, (s * 0.77, -0.40, 0), 0.035, turn=s * -0.12)
    tube([(0.20 * math.sin(t * 1.9) * (1.6 - 0.2 * t), 0.86 - t * 0.42, 0.17 * math.cos(t * 1.9)) for t in [i * 0.08 for i in range(52)]], 0.045, rope, res=2)
    # the ship's bell
    cell(1, 0.14); turned([(0.0005, 0.72), (0.20, 0.71), (0.36, 0.60), (0.43, 0.36), (0.46, 0.0), (0.55, -0.30), (0.74, -0.50), (0.76, -0.58), (0.70, -0.62), (0.60, -0.56), (0.45, -0.3)], brass, axis='y', n=72)
    for y, r in ((0.32, 0.445), (0.24, 0.45), (-0.16, 0.51)): ring(r, 0.022, brass, (0, y, 0), 'y', 72)
    ring(0.17, 0.05, chrome, (0, 0.88, 0)); ball(0.15, dark, (0.05, -0.70, 0)); tube([(0.05, -0.80, 0), (0.08, -1.02, 0.02), (0.05, -1.16, 0)], 0.045, rope)
    # a compass
    cell(2, 0.10); turned([(0.70, -0.10), (0.92, -0.10), (0.96, 0.0), (0.92, 0.14), (0.84, 0.18), (0.78, 0.15), (0.76, 0.05)], brass, axis='z', n=96); slab(disc(0.78, 64), 0.06, dark, (0, 0, 0.0), 0.01)
    for i in range(72):
        a = i * 6.28318 / 72; o = cube(0.012 if i % 6 else 0.024, 0.06 if i % 6 else 0.10, 0.01, cream, (0.70 * math.sin(a), 0.70 * math.cos(a), 0.04), 0); o.rotation_euler = (0, 0, -a)
    for i in range(16):
        L = 0.60 if i % 4 == 0 else 0.42 if i % 2 == 0 else 0.26; a = -i * 6.28318 / 16; w = 0.11 if i % 4 == 0 else 0.075
        for s, m in ((1, chrome if i % 4 else (red if i == 0 else cream)), (-1, dark if i % 4 == 0 and i else brass if i % 4 else red)):
            q = Mesh(); z = 0.10 + (0.04 if i % 4 == 0 else 0.02 if i % 2 == 0 else 0); q.poly([(0, L, 0.05), (0, 0, z + 0.05), (s * w, w, 0.05)] if s < 0 else [(0, 0, z + 0.05), (0, L, 0.05), (s * w, w, 0.05)]); o = q.make('ray', m); o.rotation_euler = (0, 0, a)
    ball(0.09, brass, (0, 0, 0.17)); ring(0.15, 0.045, brass, (0, 1.10, 0)); slab([(-0.10, 0.90), (0.10, 0.90), (0.06, 1.02), (-0.06, 1.02)], 0.14, brass, bevel=0.03); turned([(0.77, 0.16), (0.60, 0.24), (0.30, 0.29), (0.0005, 0.30)], glass, axis='z', n=64)
    # a storm lantern
    cell(3, -0.10); turned([(0.0005, -0.98), (0.52, -0.98), (0.56, -0.90), (0.52, -0.76), (0.40, -0.68), (0.36, -0.60), (0.0005, -0.60)], brass, axis='y', n=64); turned([(0.34, -0.58), (0.46, -0.30), (0.47, 0.0), (0.38, 0.28), (0.32, 0.36)], amber, axis='y', n=64)
    turned([(0.34, 0.34), (0.42, 0.38), (0.42, 0.46), (0.30, 0.54), (0.30, 0.62), (0.44, 0.66), (0.40, 0.74), (0.18, 0.84), (0.0005, 0.85)], brass, axis='y', n=64)
    for i in range(6): a = i * 1.0472 + 0.2; tube([(r * math.cos(a), y, r * math.sin(a)) for r, y in ((0.40, -0.66), (0.55, -0.30), (0.56, 0.0), (0.46, 0.32), (0.40, 0.42))], 0.022, chrome)
    for y, r in ((-0.30, 0.55), (0.02, 0.56)): ring(r, 0.020, chrome, (0, y, 0), 'y', 64)
    tube([(0.58 * math.cos(a), 0.40 + 0.72 * math.sin(a), 0) for a in [3.14159 * i / 24 for i in range(25)]], 0.030, chrome)
    # a telescope, drawn out
    g = cell(4); g.rotation_euler = mathutils.Euler((0.35, 0.5, -0.80)); turned([(0.28, 1.12), (0.33, 1.10), (0.34, 0.90), (0.30, 0.86)], brass, axis='y', n=56); turned([(0.30, 0.86), (0.30, 0.16)], dark, axis='y', n=56); turned([(0.30, 0.20), (0.335, 0.17), (0.335, 0.02), (0.24, -0.02)], brass, axis='y', n=56); turned([(0.235, 0.0), (0.235, -0.52)], brass, axis='y', n=56); turned([(0.235, -0.48), (0.275, -0.52), (0.275, -0.62), (0.18, -0.65), (0.18, -1.04), (0.24, -1.08), (0.24, -1.20), (0.0005, -1.21)], brass, axis='y', n=56); slab(disc(0.28), 0.02, glass, (0, 1.10, 0), 0.004).rotation_euler = (math.pi / 2, 0, 0)
    for y in (0.78, 0.26): ring(0.30, 0.02, brass, (0, y, 0), 'y', 56)
    # a sextant
    cell(5, 0.12); A = [-math.pi / 2 - 0.60 + 1.20 * i / 30 for i in range(31)]; c0 = (0, 0.85)
    slab([(1.72 * math.cos(a), c0[1] + 1.72 * math.sin(a)) for a in A] + [(1.48 * math.cos(a), c0[1] + 1.48 * math.sin(a)) for a in reversed(A)], 0.10, brass)
    for i in range(46): a = -math.pi / 2 - 0.55 + 1.10 * i / 45; o = cube(0.014, 0.10 if i % 5 == 0 else 0.06, 0.012, dark, (1.62 * math.cos(a), c0[1] + 1.62 * math.sin(a), 0.055), 0); o.rotation_euler = (0, 0, a + math.pi / 2)
    for s in (-1, 1): slab([(0, 0.97), (s * 0.10, 0.92), (s * 0.97, -0.52), (s * 0.83, -0.56)], 0.08, brass)
    slab([(-0.55, -0.02), (0.55, -0.02), (0.55, 0.07), (-0.55, 0.07)], 0.07, brass); slab([(-0.06, 0.95), (0.06, 0.95), (0.42, -0.86), (0.24, -0.90)], 0.05, chrome, (0, 0, 0.11)); slab([(-0.12, -0.10), (0.12, -0.10), (0.12, 0.10), (-0.12, 0.10)], 0.14, chrome, (0.33, -0.82, 0.13), turn=0.2)
    o = turned([(0.0005, -0.42), (0.13, -0.42), (0.13, -0.30), (0.10, -0.28), (0.10, 0.10), (0.15, 0.14), (0.15, 0.36), (0.0005, 0.37)], chrome, (-0.34, 0.30, 0.22), 'x', 32); ball(0.13, chrome, (0, 0.85, 0.10)); slab([(-0.15, -0.12), (0.15, -0.12), (0.15, 0.12), (-0.15, 0.12)], 0.05, glass, (0.42, 0.34, 0.16)); slab([(-0.17, -0.14), (0.17, -0.14), (0.17, 0.14), (-0.17, 0.14)], 0.05, brass, (0.42, 0.34, 0.12))
    # the pole star
    cell(6)
    for i in range(16):
        L, w = ((1.16, 0.17) if i % 4 == 0 else (0.80, 0.14) if i % 2 == 0 else (0.52, 0.08)); a = -i * 6.28318 / 16; z = 0.20 if i % 2 == 0 else 0.10
        for s in (-1, 1): q = Mesh(); q.poly([(0, L, 0), (0, 0, z), (s * w, w * 1.1, 0)] if s < 0 else [(0, 0, z), (0, L, 0), (s * w, w * 1.1, 0)]); o = q.make('ray', brass if s < 0 or i % 2 else chrome); o.rotation_euler = (0, 0, a)
    ring(0.62, 0.045, brass, (0, 0, -0.04)); ring(0.72, 0.02, chrome, (0, 0, -0.04)); ball(0.16, chrome, (0, 0, 0.14)); ring(0.20, 0.03, brass, (0, 0, 0.17))
    # the chronometer
    cell(7, 0.10); turned([(0.72, -0.16), (0.90, -0.14), (0.95, 0.0), (0.90, 0.14), (0.80, 0.18), (0.75, 0.12)], chrome, axis='z', n=96); ring(0.93, 0.03, brass, (0, 0, 0.02)); slab(disc(0.76, 64), 0.05, cream, (0, 0, 0.02), 0.01)
    for i in range(60):
        a = i * 6.28318 / 60; o = cube(0.012 if i % 5 else 0.040 if i % 15 else 0.06, 0.05 if i % 5 else 0.15, 0.012, dark, ((0.69 if i % 5 else 0.63) * math.sin(a), (0.69 if i % 5 else 0.63) * math.cos(a), 0.055), 0); o.rotation_euler = (0, 0, -a)
    for a, L, w in ((-0.95, 0.40, 0.05), (0.92, 0.58, 0.035)): slab([(-w, -0.12), (w, -0.12), (w * 0.8, L * 0.6), (w * 1.5, L * 0.68), (0, L), (-w * 1.5, L * 0.68), (-w * 0.8, L * 0.6)], 0.03, dark, (0, 0, 0.09), 0.006, turn=-a)
    ball(0.06, brass, (0, 0, 0.10)); turned([(0.08, 0.92), (0.08, 1.0), (0.15, 1.02), (0.15, 1.12), (0.0005, 1.16)], brass, axis='y', n=24); ring(0.20, 0.04, brass, (0, 1.24, 0)); turned([(0.75, 0.15), (0.55, 0.22), (0.0005, 0.27)], glass, axis='z', n=64)
    PARENT[0] = None

def shelf(brass, chrome, dark, m, snow, amber):
    """a held ball; the ice the balls lie on, broken at its front, with a steel band; the place of the ball in play"""
    # a thin clear shell, a dark ground, before it a star of cut faces that shines, rings round it
    group(1.0, 1.0); shell = clear('shell', wave=0, r=0.01, ior=1.22); ball(0.74, shell, (0, 0, 0), 64)
    slab(disc(0.70, 64), 0.05, mat('ground', Base_Color=(0.02, 0.02, 0.022, 1), Roughness=0.25), (0, 0, -0.18), 0.02)
    for r, w in ((0.60, 0.018), (0.50, 0.010)): ring(r, w, light('ring', (1, 1, 1), 0.55), (0, 0, -0.10))
    for i in range(12):
        L, w = ((0.60, 0.125) if i % 2 == 0 else (0.34, 0.075)); a = i * math.pi / 6
        for side, power in ((-1, 1.5), (1, 0.42)):
            q = Mesh(); q.poly([(0, L, 0), (0, 0, 0.12), (side * w, w, 0)] if side < 0 else [(0, 0, 0.12), (0, L, 0), (side * w, w, 0)]); o = q.make('ray', light('ray', (1, 1, 1), power)); o.location = (0, 0, -0.08); o.rotation_euler = (0, 0, a)
    ring(0.775, 0.050, brass, (0, 0, 0), 'z')
    for i in range(4): a = i * math.pi / 2 + math.pi / 4; ball(0.075, brass, (0.775 * math.cos(a), 0.775 * math.sin(a), 0.04), 14)
    PARENT[0] = None
    for k, (x, y, w, n) in enumerate(((2.3, 0.75, 6.6, 26), (9.3, 0.75, 2.7, 12))):
        group(x, y); rnd = random.Random(40 + k); top = []; low = []
        for i in range(n + 1): u = i / n; top.append(V3((w * u, 0.10 * rnd.uniform(-1, 1) * (0 < i < n), 0.55 + 0.22 * rnd.uniform(-1, 1)))); low.append(V3((w * u + rnd.uniform(-0.1, 0.1), -0.62 - 0.5 * math.sin(3.14159 * u) ** 0.5 * rnd.uniform(0.25, 1.0), 0.18 + 0.22 * rnd.uniform(-1, 1))))
        mid = [(a + b) / 2 + V3((rnd.uniform(-0.1, 0.1), rnd.uniform(-0.12, 0.12), rnd.uniform(0.0, 0.25))) for a, b in zip(top, low)]
        back = [V3((p.x, 0.10 + 0.05 * rnd.random(), -0.7)) for p in top]
        q = Mesh(); q.grid([back, top, mid, low, [V3((p.x, p.y, -0.5)) for p in low]], 0.5, False, flip=True); o = q.make('ice', m[2]); t = o.modifiers.new('t', 'TRIANGULATE')
        # snow lies on it, thick and soft
        q = Mesh(); N = 60; q.grid([[V3((w * (-0.01 + 1.02 * i / N), 0.05 + h * (0.6 + 0.8 * noise1(i * 0.31 + k * 9, z * 2)) * min(1, 8 * min(i / N + 0.01, 1.01 - i / N)), z)) for i in range(N + 1)] for z, h in ((-0.7, 0.10), (-0.3, 0.16), (0.1, 0.18), (0.4, 0.15), (0.58, 0.07), (0.64, -0.03), (0.60, -0.10))], 0.5, True, flip=True); q.make('snow', snow)
        for i in range(int(n * 1.2)): u = rnd.random(); h = rnd.uniform(0.15, 0.6); turned([(0.07, 0.05), (0.055, -h * 0.4), (0.02, -h * 0.85), (0.001, -h)], m[2], (w * u, -0.62 - 0.35 * math.sin(3.14159 * u) ** 0.5, 0.25), 'y', 8)
        PARENT[0] = None
    # a brass cradle with an amber lamp for the ball in play
    group(13.6, 0.85); turned([(1.05, -0.30), (1.10, -0.22), (0.98, -0.12), (0.70, -0.08), (0.60, 0.0), (0.66, 0.16), (0.60, 0.20), (0.50, 0.05), (0.0005, -0.02)], brass, axis='y', n=8); turned([(0.80, -0.16), (0.86, -0.12), (0.86, -0.06), (0.78, -0.03)], amber, axis='y', n=64); PARENT[0] = None
def noise1(a, b): return mathutils.noise.noise(V3((a, b, 0.3))) * 0.5 + 0.5

def studio():
    """dark all round, long soft lamps left, right and above, so that metal shows black against white; one warm lamp"""
    for q in list(bpy.data.objects):
        if q.type == 'LIGHT' or q.get('layer') == 'hall': bpy.data.objects.remove(q)
    w = bpy.data.worlds.new('studio'); bpy.context.scene.world = w; w.use_nodes = True; n = w.node_tree.nodes; l = w.node_tree.links; bg = n['Background']
    co = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Generated'], sep.inputs[0]); mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -1; l.new(sep.outputs[1], mr.inputs[0]); cr = n.new('ShaderNodeValToRGB'); e = cr.color_ramp.elements
    e[0].position = 0.0; e[0].color = (0.02, 0.03, 0.05, 1); e[1].position = 1; e[1].color = (0.10, 0.13, 0.18, 1)
    for p, c in ((0.47, (0.03, 0.04, 0.06, 1)), (0.50, (1.0, 1.05, 1.15, 1)), (0.56, (0.35, 0.42, 0.52, 1)), (0.66, (0.03, 0.04, 0.06, 1))): q = cr.color_ramp.elements.new(p); q.color = c
    l.new(mr.outputs[0], cr.inputs[0]); l.new(cr.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 0.9
    c = V3((W / 2, H / 2, 0))
    def area(at, size, power, color=(1, 1, 1)):
        L = bpy.data.lights.new('a', 'AREA'); L.shape = 'RECTANGLE'; L.size, L.size_y = size; L.energy = power; L.color = color; o = bpy.data.objects.new('a', L); bpy.context.collection.objects.link(o); o.location = at; o.rotation_euler = (c - V3(at)).to_track_quat('-Z', 'Y').to_euler()
    area((-14, 16, 22), (10, 18), 9000); area((34, 14, 16), (6, 22), 6000, (0.85, 0.93, 1)); area((10, 40, 6), (40, 8), 9000); area((8, -18, 14), (30, 5), 2400, (1, 0.62, 0.30)); 
    # behind: narrow lamps only, so that clear ice shows dark and bright through itself
    for x, w in ((-4, 1.2), (5.5, 1.6), (13, 1.0), (24, 1.6)): area((x, 5, -22), (w, 30), 700 * w, (0.9, 0.96, 1))

def build():
    brass = steel('brass', (3, 3, 3), (0.80, 0.50, 0.17, 1), (0.10, 0.34)); chrome = steel('chrome', (3, 3, 3), (0.80, 0.83, 0.88, 1), (0.05, 0.24)); dark = mat('enamel', Base_Color=(0.012, 0.035, 0.10, 1), Roughness=0.25, Coat_Weight=0.6)
    cream = mat('cream', Base_Color=(0.80, 0.74, 0.60, 1), Roughness=0.45); red = mat('red', Base_Color=(0.85, 0.12, 0.015, 1), Roughness=0.35, Emission_Color=(1, 0.18, 0.02, 1), Emission_Strength=0.25); glass = clear('glass', wave=0, r=0.02); amber = mat('amber', Base_Color=(1, 0.32, 0.03, 1), Roughness=0.12, Emission_Color=(1, 0.36, 0.04, 1), Emission_Strength=1.1); rope = mat('rope', Base_Color=(0.55, 0.40, 0.22, 1), Roughness=0.9)
    wood = steel('handle', (2, 2, 2), (0.70, 0.40, 0.13, 1), (0.14, 0.30)); snow = mat('snow', Base_Color=(0.80, 0.87, 0.95, 1), Roughness=0.8, Subsurface_Weight=0.4, Subsurface_Radius=(0.1, 0.2, 0.3))
    bump(snow, 3.0, 0.5, 0.05, 6)
    m = [ice('crest', 1.0, 0.03, 0.62, 0.93), ice('ball', 1.0, 0.015), ice('shelf', 0.92, 0.08, 0.60, 0.75)]
    wheel(2.6, H - 2.6, brass, chrome, dark, wood)
    crest((7.7, H - 4.55, 0), (0.55, 2.75), m[0], 3, None)
    crest((7.7, H - 8.55, 0), (0.62, 2.62), m[0], 11, None)
    instruments(10.24, H, brass, chrome, dark, cream, red, glass, amber, rope)
    shelf(brass, chrome, dark, m, snow, amber); studio()
    s = bpy.context.scene; s.render.film_transparent = True
    def look(*a): s.view_settings.view_transform = 'Filmic'; s.view_settings.look = 'High Contrast'; s.view_settings.exposure = 0.0
    bpy.app.handlers.render_init.append(look); bpy.app.handlers.render_pre.append(look)
