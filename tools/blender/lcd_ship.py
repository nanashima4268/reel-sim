"""
The ship of the LCD (decision 0036), path-traced once for each place (src/front/pachi/lcd/stages.ts) and laid into the sea by
the game (ship.ts there). 1 unit = 1 m, x to her bow, y up, the waterline at y = 0. Run through lcd.sh, which hands over
the camera; the light of the place is here. Navy plates and rivets, a thin orange band, a polished wedge for a bow, one
unbroken row of windows round a low bridge, one huge searchlight on its roof. No flag, no number.
"""
from kit import *
import mathutils, re, sys

PLACES = json.load(open(ROOT + '/src/front/pachi/lcd/places.json'))
ramp = lambda x: max(0.0, min(1.0, x))
LEN = 34.0
FOOT = -0.6
CUT = 0.835  # where the wedge begins
beam = lambda s: 3.5 * (1 - ramp((s - 0.58) / 0.42) ** 1.8) * (0.74 + 0.26 * ramp(s * 6) ** 0.55)
deck = lambda s: 2.75 + 0.55 * ramp((0.25 - s) / 0.25) ** 2 + 3.7 * ramp((s - 0.36) / 0.64) ** 1.5
def spot(s, v, side, out=0.0):
    x = -LEN / 2 + s * LEN + ramp((s - 0.6) / 0.4) ** 1.3 * 5.6 * (v - 0.18) - ramp((0.06 - s) / 0.06) * 0.9 * (1 - v)
    flare = 0.72 + 0.28 * ramp(v / 0.62) ** 0.8 + 0.015 * ramp((v - 0.62) / 0.38)
    return Vector((x, FOOT + v * (deck(s) - FOOT), side * (beam(s) * flare + out)))
def outward(s, v, side):
    e = 0.004; a = spot(s + e, v, side) - spot(s - e, v, side); b = spot(s, min(1, v + e), side) - spot(s, v - e if v + e > 1 else v, side)
    n = a.cross(b) * side
    return n.normalized() if n.length else Vector((0, 0, side))

class Mesh:
    """collects faces, with a number per face corner that the materials read as `v`"""
    def __init__(self): self.p = []; self.f = []; self.v = []; self.smooth = []
    def grid(self, rows, v=0.5, smooth=True, flip=False):
        base = len(self.p); n = len(rows[0])
        for r in rows: self.p += [tuple(q) for q in r]
        for i in range(len(rows) - 1):
            for j in range(n - 1):
                a = base + i * n + j; q = (a, a + 1, a + n + 1, a + n)
                self.f.append(tuple(reversed(q)) if flip else q); self.v.append(v); self.smooth.append(smooth)
    def poly(self, pts, v=0.5):
        pts = list(pts); base = len(self.p); self.p += [tuple(q) for q in pts]; self.f.append(tuple(range(base, base + len(pts)))); self.v.append(v); self.smooth.append(False)
    def make(self, name, m, bevel=0, auto=None):
        me = bpy.data.meshes.new(name); me.from_pydata(self.p, [], self.f)
        for p, s in zip(me.polygons, self.smooth): p.use_smooth = s
        a = me.color_attributes.new('v', 'FLOAT_COLOR', 'CORNER')
        k = 0
        for f, v in zip(self.f, self.v):
            for _ in f: a.data[k].color = (v, v, v, 1); k += 1
        o = put(name, me, m)
        if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 2; b.limit_method = 'ANGLE'
        return o
def put(name, me, m, at=None):
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    if m: me.materials.append(m)
    if at is not None: o.matrix_world = at if isinstance(at, mathutils.Matrix) else mathutils.Matrix.Translation(Vector(at))
    if PARENT[0]: o.parent = PARENT[0]
    return o
PARENT = [None]
def cube(w, h, d, m, at, bevel=0.03, turn=None):
    me = bpy.data.meshes.new('box'); x, y, z = w / 2, h / 2, d / 2
    vs = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    me.from_pydata(vs, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    o = put('box', me, m, at)
    if turn: o.rotation_euler = turn
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = min(bevel, min(w, h, d) * 0.3); b.segments = 2
    return o
def tube(pts, r, m, cyclic=False, res=2):
    c = bpy.data.curves.new('tube', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = res; c.use_fill_caps = True
    s = c.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = cyclic
    for q, p in zip(s.points, pts): q.co = (*p, 1)
    s.use_smooth = True
    return put('tube', c, m)
def turned(prof, m, at=(0, 0, 0), axis='y', n=64, sharp=True):
    """(radius, height) about an axis"""
    rows = []
    for r, h in prof:
        row = []
        for i in range(n + 1):
            a = 2 * math.pi * i / n; c, s = math.cos(a) * r, math.sin(a) * r
            row.append((c, h, -s) if axis == 'y' else (h, c, s) if axis == 'x' else (c, s, h))
        rows.append(row)
    q = Mesh(); q.grid(rows, flip=True); o = q.make('turned', m)
    e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(28)
    b = o.modifiers.new('b', 'BEVEL'); b.width = 0.012; b.segments = 1
    o.modifiers.move(1, 0)
    o.location = at
    return o
def oval(a, b, y, k=2.5, n=96, x0=0.0):
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n; c, s = math.cos(t), math.sin(t); e = 2 / k
        out.append(Vector((x0 + math.copysign(abs(c) ** e, c) * a, y, math.copysign(abs(s) ** e, s) * b)))
    return out
def wall(a, b, y0, y1, m, x0, lean=1.0, k=2.5, plates=0, seed=1):
    """an upright wall round an oval; with plates: set side by side, riveted"""
    lo, hi = oval(a, b, y0, k, 192, x0), oval(a * lean, b * lean, y1, k, 192, x0)
    q = Mesh(); q.grid([[*r, r[0]] for r in (hi, lo)]); q.make('wall', m)
    if not plates: return
    rnd = random.Random(seed); edges = sorted(rnd.uniform(-0.2, 0.2) / plates + i / plates for i in range(plates))
    p = Mesh()
    for i in range(plates):
        t0, t1 = edges[i] * 192 + 0.4, (edges[(i + 1) % plates] + (1 if i == plates - 1 else 0)) * 192 - 0.4
        out = 0.035 + rnd.random() * 0.025
        def along(line, t, d):
            i0 = math.floor(t); f = t - i0; u, w = line[i0 % 192], line[(i0 + 1) % 192]; n = (w - u).cross(Vector((0, 1, 0))).normalized()
            return u.lerp(w, f) - n * d * -1
        steps = 10; xs = [t0 + (t1 - t0) * j / steps for j in range(steps + 1)]
        rows = []
        for f, d in ((0.94, 0), (0.93, out), (0.07, out), (0.06, 0)):
            rows.append([along(lo, xs[0], 0).lerp(along(hi, xs[0], 0), f), *[along(lo, t, d).lerp(along(hi, t, d), f) for t in xs], along(lo, xs[-1], 0).lerp(along(hi, xs[-1], 0), f)])
        p.grid(rows, rnd.random())
        h = y1 - y0
        for f in (0.13, 0.87):
            L = sum((along(lo, xs[j + 1], 0) - along(lo, xs[j], 0)).length for j in range(steps)); c = max(2, int(L / 0.2))
            for j in range(c): t = xs[0] + (xs[-1] - xs[0]) * (j + 0.5) / c; RIVETS.append((along(lo, t, out).lerp(along(hi, t, out), f), 0.028))
        for e in (0.25, 0.75):
            t = xs[0] + 0.5 if e < 0.5 else xs[-1] - 0.5
            for j in range(int(h / 0.2)): RIVETS.append((along(lo, t, out).lerp(along(hi, t, out), 0.2 + 0.6 * j / max(1, int(h / 0.2) - 1)), 0.028))
    p.make('plates', m)
def lid(a, b, y, m, x0, k=2.5):
    q = Mesh(); q.poly(reversed(oval(a, b, y, k, 96, x0))); return q.make('lid', m)
RIVETS = []
def rivets(m):
    """all heads in one mesh: a low dome of 13 points"""
    q = Mesh()
    for c, r in RIVETS:
        n = 7; ring = [(math.cos(6.28318 * i / n), math.sin(6.28318 * i / n)) for i in range(n)]
        base = len(q.p)
        # a small ball: cheap, and right from every side
        for h, k in ((-0.8, 0.6), (0.0, 1.0), (0.8, 0.6)): q.p += [(c[0] + u * k * r, c[1] + h * r, c[2] + w * k * r) for u, w in ring]
        for j in range(2):
            for i in range(n): a, b = base + j * n + i, base + j * n + (i + 1) % n; q.f.append((a, a + n, b + n, b)); q.v.append(0.5); q.smooth.append(True)
        q.f.append(tuple(base + 2 * n + n - 1 - i for i in range(n))); q.v.append(0.5); q.smooth.append(True)
    q.make('rivets', m)

# --- materials
def nodes(m): return m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']
def iron(name, color, snow=0.0, metal=0.75, r=(0.30, 0.62), streak=1.0):
    """painted plate: each with a tone of its own, streaks of rust and melt water, snow where it faces up"""
    m = mat(name, Metallic=metal); n, l, b = nodes(m)
    geo = n.new('ShaderNodeNewGeometry'); at = n.new('ShaderNodeAttribute'); at.attribute_name = 'v'
    mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.6, 0.16, 1.6); l.new(geo.outputs['Position'], mp.inputs[0])
    tx = n.new('ShaderNodeTexNoise'); tx.inputs['Scale'].default_value = 1.7; tx.inputs['Detail'].default_value = 7; tx.inputs['Roughness'].default_value = 0.65; l.new(mp.outputs[0], tx.inputs['Vector'])
    fine = n.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 5.0; fine.inputs['Detail'].default_value = 8; l.new(geo.outputs['Position'], fine.inputs['Vector'])
    def mathn(op, a, c=None, d=None, clamp=False):
        q = n.new('ShaderNodeMath'); q.operation = op; q.use_clamp = clamp
        for i, v in enumerate((a, c, d)):
            if v is None: continue
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: l.new(v, q.inputs[i])
        return q.outputs[0]
    tone = mathn('MULTIPLY_ADD', at.outputs['Fac'], 0.75, 0.62)
    tone = mathn('MULTIPLY', tone, mathn('MULTIPLY_ADD', tx.outputs[0], 1.5 * streak, 1.0 - 0.75 * streak))
    mix = n.new('ShaderNodeVectorMath'); mix.operation = 'SCALE'; mix.inputs[0].default_value = color; l.new(tone, mix.inputs['Scale'])
    # rust, seldom
    rust = mathn('MULTIPLY', mathn('SUBTRACT', tx.outputs[0], 0.62, clamp=True), 2.6 * streak, clamp=True)
    c1 = n.new('ShaderNodeMix'); c1.data_type = 'RGBA'; l.new(rust, c1.inputs['Factor']); l.new(mix.outputs[0], c1.inputs['A']); c1.inputs['B'].default_value = (0.16, 0.06, 0.025, 1)
    last = c1.outputs['Result']; rr = n.new('ShaderNodeMapRange'); rr.inputs['From Min'].default_value = 0.35; rr.inputs['From Max'].default_value = 0.68; rr.inputs['To Min'].default_value = r[0]; rr.inputs['To Max'].default_value = r[1]; l.new(fine.outputs[0], rr.inputs[0]); rough1 = rr.outputs[0]
    if snow:
        sep = n.new('ShaderNodeSeparateXYZ'); l.new(geo.outputs['Normal'], sep.inputs[0])
        lies = mathn('MULTIPLY', mathn('SUBTRACT', mathn('ADD', sep.outputs[1], mathn('MULTIPLY_ADD', fine.outputs[0], 0.9, -0.45)), 1.0 - 0.55 * snow, clamp=True), 7.0, clamp=True)
        c2 = n.new('ShaderNodeMix'); c2.data_type = 'RGBA'; l.new(lies, c2.inputs['Factor']); l.new(last, c2.inputs['A']); c2.inputs['B'].default_value = (0.78, 0.84, 0.92, 1); last = c2.outputs['Result']
        l.new(mathn('MULTIPLY', mathn('SUBTRACT', 1.0, lies), metal), b.inputs['Metallic'])
        rough1 = mathn('MAXIMUM', rough1, mathn('MULTIPLY', lies, 0.85))
    l.new(last, b.inputs['Base Color']); l.new(rough1, b.inputs['Roughness'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.25; bp.inputs['Distance'].default_value = 0.05; l.new(fine.outputs[0], bp.inputs['Height']); l.new(bp.outputs[0], b.inputs['Normal'])
    return m
def steel(name, stretch, color=(0.72, 0.76, 0.82, 1), r=(0.16, 0.42), dent=0.35):
    """polished, brushed and scored by the ice"""
    m = mat(name, Base_Color=color, Metallic=1.0); n, l, b = nodes(m)
    geo = n.new('ShaderNodeNewGeometry'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; l.new(geo.outputs['Position'], mp.inputs[0])
    tx = n.new('ShaderNodeTexNoise'); tx.inputs['Scale'].default_value = 3; tx.inputs['Detail'].default_value = 9; tx.inputs['Roughness'].default_value = 0.7; l.new(mp.outputs[0], tx.inputs['Vector'])
    rr = n.new('ShaderNodeMapRange'); rr.inputs['From Min'].default_value = 0.35; rr.inputs['From Max'].default_value = 0.65; rr.inputs['To Min'].default_value = r[0]; rr.inputs['To Max'].default_value = r[1]; l.new(tx.outputs[0], rr.inputs[0]); l.new(rr.outputs[0], b.inputs['Roughness'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = dent; bp.inputs['Distance'].default_value = 0.04; l.new(tx.outputs[0], bp.inputs['Height']); l.new(bp.outputs[0], b.inputs['Normal'])
    return m
def light(name, color, power): return mat(name, Base_Color=(0, 0, 0, 1), Emission_Color=(*color, 1), Emission_Strength=power, Roughness=0.3)

def hull(paint, edge, wedge, band, port):
    base = Mesh()
    for side in (1, -1):
        base.grid([[spot(CUT * i / 80, v / 10, side) for v in range(11)] for i in range(81)], 0.1, flip=side > 0)
    stern = [spot(0, v / 10, 1) for v in range(11)] ; base.grid([stern, [spot(0, v / 10, -1) for v in range(11)]], 0.3, flip=True)
    base.make('hull', paint['dark'])
    rnd = random.Random(31); p = Mesh()
    rows = [0.0, 0.27, 0.50, 0.72, 0.93]
    for side in (1, -1):
        for r in range(4):
            v0, v1 = rows[r], rows[r + 1]; s = -rnd.random() * 0.05
            while s < CUT:
                w = rnd.uniform(0.066, 0.105); a, b = max(0.002, s), min(CUT - 0.002, s + w); s += w
                if CUT - b < 0.03: b = CUT - 0.002; s = 1
                if b - a < 0.02: continue
                gs, gv, out = 0.0009, 0.007, 0.045 + rnd.random() * 0.035
                ss = [a + gs + (b - a - 2 * gs) * i / 8 for i in range(9)]; vs = [v0 + gv + (v1 - v0 - 2 * gv) * i / 4 for i in range(5)]
                def on(u, v, o1): return spot(u, v, side) + outward(u, v, side) * o1
                # hammered a little: no plate is flat
                dent = [(rnd.uniform(0.2, 0.8), rnd.uniform(0.2, 0.8), rnd.uniform(-0.03, 0.02)) for _ in range(2)]
                def lift(i, j): return out + sum(d * math.exp(-((i / 8 - x) ** 2 + (j / 4 - y) ** 2) * 9) for x, y, d in dent)
                g = [[on(u, v, 0.0 if (ii in (0, 10) or jj in (0, 6)) else lift(i, j)) for jj, (j, v) in enumerate([(0, vs[0]), *enumerate(vs), (4, vs[-1])])] for ii, (i, u) in enumerate([(0, ss[0]), *enumerate(ss), (8, ss[-1])])]
                p.grid(g, rnd.random(), flip=side > 0)
                L = (on(ss[-1], vs[2], 0) - on(ss[0], vs[2], 0)).length; H = (on(ss[4], vs[-1], 0) - on(ss[4], vs[0], 0)).length
                for i in range(int(L / 0.24)):
                    u = ss[0] + (ss[-1] - ss[0]) * (i + 0.5) / int(L / 0.24)
                    for e in (0.085 / H, 1 - 0.085 / H): v = vs[0] + (vs[-1] - vs[0]) * e; RIVETS.append((on(u, v, out), 0.036))
                for i in range(int(H / 0.22)):
                    v = vs[0] + (vs[-1] - vs[0]) * (i + 0.5) / int(H / 0.22)
                    for e in (0.09 / L, 1 - 0.09 / L): u = ss[0] + (ss[-1] - ss[0]) * e; RIVETS.append((on(u, v, out), 0.036))
    p.make('plating', paint['hull'])
    for side in (1, -1):
        # the band just over the water, strakes, the cap of the bulwark
        def strip(y0, y1, out, m, end=CUT):
            q = Mesh(); line = [i / 70 * end for i in range(71)]; sh = lambda s, y: (y - FOOT) / (deck(s) - FOOT)
            q.grid([[spot(s, sh(s, y), side) + Vector((0, 0, side * o1)) for y, o1 in ((y0, 0), (y0 + 0.02, out), (y1 - 0.02, out), (y1, 0))] for s in line], 0.5, flip=side > 0); q.make('strip', m)
        strip(0.52, 0.80, 0.13, band); strip(0.84, 0.90, 0.11, edge)
        tube([spot(CUT * i / 60, 0.715, side, 0.07) for i in range(61)], 0.075, edge)
        tube([spot(CUT * i / 60, 1.0, side, 0.0) for i in range(61)], 0.085, paint['snowy'])
        for i in range(17):
            s = 0.07 + i * 0.026
            if i in (4, 5, 11): continue
            c = spot(s, 0.60, side, 0.10); turn = 0 if side > 0 else math.pi
            o = turned([(0.13, -0.05), (0.21, -0.05), (0.22, 0.02), (0.18, 0.06), (0.145, 0.05), (0.14, 0.0)], edge, c, 'z', 20); o.rotation_euler = (0, turn, 0)
            q = Mesh(); q.poly([(0.145 * math.cos(6.28318 * k / 16), 0.145 * math.sin(6.28318 * k / 16), 0.0) for k in range(16)]); o = q.make('port', port[1] if i % 5 == 2 else port[0]); o.location = c; o.rotation_euler = (0, turn, 0)
        # hawse pipe and anchor
        c = spot(0.775, 0.60, side, 0.10); n = outward(0.775, 0.60, side); rot = n.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        g = bpy.data.objects.new('anchor', None); bpy.context.collection.objects.link(g); g.matrix_world = mathutils.Matrix.Translation(c) @ rot; PARENT[0] = g
        turned([(0.22, -0.1), (0.46, 0.0), (0.44, 0.10), (0.30, 0.10), (0.22, 0.0)], paint['dark'], (0, 0.42, 0), 'z', 28)
        tube([(0, 0.35, 0.10), (0, -0.75, 0.16)], 0.10, edge); tube([(0.62 * math.sin(a), -0.35 - 0.55 * math.cos(a) + 0.12, 0.16) for a in [(-1.25 + 2.5 * i / 14) for i in range(15)]], 0.10, edge)
        for k in (-1, 1): cube(0.30, 0.42, 0.12, edge, (k * 0.60, -0.28, 0.17), 0.03, (0, 0, k * -0.3))
        cube(0.7, 0.14, 0.16, edge, (0, 0.05, 0.14)); PARENT[0] = None
        # freeing ports, draught marks, fenders on ropes
        for i in range(12): cube(0.55, 0.16, 0.10, paint['black'], spot(0.10 + i * 0.055, 0.955, side, -0.03), 0.02)
        for i in range(4):
            s = 0.13 + i * 0.12; c = spot(s, 0.98, side, 0.15); tube([c, c + Vector((0, -0.75, 0.03 * side))], 0.025, paint['rope'])
            o = turned([(0.17 + 0.12 * math.cos(a), 0.12 * math.sin(a)) for a in [6.28318 * k / 12 for k in range(13)]], paint['black'], c + Vector((0, -1.0, 0.05 * side)), 'z', 20)
    # --- the wedge: flat faces that meet in a knife; a plate laid on the hull, bolted along its rear edge
    lo, hi, up = spot(1, 0, 1), spot(1, 1, 1), 0.5
    lo.z = hi.z = 0; hi.x += 0.35; hi.y += 0.12
    # four strakes a side, welded edge to edge, each a little proud of a dark base
    q = Mesh(); base = Mesh(); inner = lambda k, side, o: spot(CUT - 0.012, k, side, o); stem = lambda k, side: lo.lerp(hi, k) + Vector((-0.10, 0, side * 0.10))
    for side in (1, -1):
        def mid(k, d): return (inner(k, side, 0.13).lerp(stem(k, side), 0.5) + Vector((0, 0, side * (0.16 + 0.05 * math.sin(3.14159 * k) + d))))
        base.grid([[inner(k, side, -0.02) for k in (0, 0.5, 1)], [inner(k, side, 0.08) for k in (0, 0.5, 1)], [mid(k, -0.05) for k in (0, 0.5, 1)], [lo.lerp(hi, k) for k in (0, 0.5, 1)]], 0.5, False, flip=side > 0)
        top = [inner(1, side, 0.13), mid(1, 0), stem(1, side), hi]; q.grid([[Vector((a.x, a.y, 0)) for a in top], top], 0.5, False, flip=side < 0)
        cuts = [0, 0.27, 0.52, 0.76, 1.0]
        for r in range(4):
            v0, v1 = cuts[r] + 0.004, cuts[r + 1] - 0.004; ks = [v0, v0 + 0.012, v1 - 0.012, v1]; sink = [-0.05, 0.0, 0.0, -0.05]; lift = 0.012 * ((r * 7) % 3)
            z = lambda k, d: Vector((0, 0, side * (d + lift)))
            q.grid([[inner(k, side, 0.06) for k in ks], [inner(k, side, 0.13) + z(k, d) for k, d in zip(ks, sink)], [mid(k, d + lift) for k, d in zip(ks, sink)], [stem(k, side) + z(k, d) for k, d in zip(ks, sink)], [lo.lerp(hi, k) for k in ks]], 0.3 + 0.2 * r, False, flip=side > 0)
        for i in range(12): c = spot(CUT - 0.004, 0.04 + i * 0.083, side, 0.150); RIVETS.append((c, 0.062))
        for k in (0.27, 0.52, 0.76):
            for i in range(14):
                u = (i + 1) / 15; c = (inner(k + 0.022, side, 0.13).lerp(mid(k + 0.022, 0), u * 2) if u < 0.5 else mid(k + 0.022, 0).lerp(stem(k + 0.022, side), u * 2 - 1)); RIVETS.append((c + Vector((0, 0, side * 0.03)), 0.034))
    base.make('wedgebase', paint['dark']); o = q.make('wedge', wedge, 0.012)
    # the stem bar takes the first blow: brightest
    tube([lo.lerp(hi, k / 8) + Vector((0.03, 0, 0)) for k in range(9)], 0.085, steel('stem', (1, 1, 1), (0.86, 0.88, 0.92, 1), (0.10, 0.26)))
    for side in (1, -1): tube([spot(CUT - 0.01, 1, side, 0.10), (spot(CUT - 0.01, 1, side, 0.10) + hi) / 2 + Vector((0, 0, side * 0.12)), hi], 0.09, edge)

def bridge(paint, edge, glass, X=0.8):
    # deck, a casing along it, tiers
    d = Mesh(); d.grid([[Vector((spot(s, 0.93, 1).x, deck(s) - 0.40, k * beam(s) * 0.98)) for k in (1, 0, -1)] for s in [i / 60 for i in range(61)]], 0.5); d.make('deck', paint['deck'])
    wall(9.6, 2.35, 2.1, 3.55, paint['house'], -2.2, 0.985, 5, 13, 3); lid(9.55, 2.33, 3.56, paint['deck'], -2.2, 5)
    wall(9.7, 2.45, 3.50, 3.62, paint['snowy'], -2.2, 1, 5)
    wall(5.9, 2.75, 3.5, 4.55, paint['house'], X, 0.97, 2.4, 11, 5)
    wall(6.05, 2.95, 4.50, 4.68, edge, X, 1, 2.4); lid(6.05, 2.95, 4.68, paint['deck'], X, 2.4)
    # the row of windows: warm light behind panes, posts between them, leaning out
    N = 34; lo, hi = oval(5.45, 2.62, 4.68, 2.4, N, X), oval(5.75, 2.88, 5.78, 2.4, N, X)
    back = Mesh(); back.grid([[*[a.lerp(b, 1.0) * 1.0 for a, b in zip(hi, hi)], hi[0]], [*lo, lo[0]]]); back.make('band', paint['black'])
    q = Mesh()
    rnd = random.Random(8); out = lambda p, d: p + Vector((p.x - X, 0, p.z * 2.4)).normalized() * d
    for i in range(N):
        a, b, c, e = lo[i], lo[(i + 1) % N], hi[(i + 1) % N], hi[i]
        f = lambda u, v: out(a.lerp(b, u).lerp(e.lerp(c, u), v), 0.02)
        q.grid([[f(0.03, 0.90), f(0.97, 0.90)], [f(0.03, 0.12), f(0.97, 0.12)]], rnd.uniform(0.35, 1.0), False)
        cube(0.10, 1.13, 0.16, edge, out((a + e) / 2, 0.05), 0.02, (0, math.atan2(-(a.z), a.x - X) , 0))
    q.make('panes', glass)
    for y, r in ((4.76, 0.0), (5.70, 0.20)): tube([out(p, 0.05) for p in oval(5.45 + r * 1.3, 2.62 + r, y, 2.4, 96, X)], 0.055, edge, True)
    # the roof, thick, with snow and ice on its edge
    prof = [(5.72, 2.86, 5.76), (6.25, 3.30, 5.80), (6.32, 3.36, 5.88), (6.30, 3.34, 6.08), (6.16, 3.22, 6.16)]
    r = Mesh(); r.grid([[*oval(a, b, y, 2.4, 96, X), oval(a, b, y, 2.4, 96, X)[0]] for a, b, y in reversed(prof)]); r.make('roof', paint['snowy']); lid(6.16, 3.22, 6.16, paint['deck'], X, 2.4)
    rnd = random.Random(77); rim = oval(6.27, 3.32, 5.82, 2.4, 240, X); ice = mat('icicle', Base_Color=(0.75, 0.9, 1, 1), Roughness=0.12, Transmission_Weight=0.6, IOR=1.31, Emission_Color=(0.3, 0.6, 1, 1), Emission_Strength=0.05)
    i = 0
    while i < 240:
        h = rnd.random() ** 2 * 0.55 + 0.08; turned([(0.055, 0.03), (0.045, -h * 0.35), (0.02, -h * 0.8), (0.002, -h)], ice, rim[i], 'y', 7); i += rnd.randint(1, 6)
    wall(3.5, 2.15, 6.12, 6.95, paint['house'], X + 0.3, 0.95, 2.3, 7, 9); lid(3.42, 2.10, 6.96, paint['deck'], X + 0.3, 2.3); wall(3.55, 2.2, 6.86, 7.0, edge, X + 0.3, 1, 2.3)
    # rails: on the roof, round the lower tier, aft
    def rail(line, h, cyclic=False, every=1):
        for k in (0.5, 1.0): tube([p + Vector((0, h * k, 0)) for p in line], 0.022 if k < 1 else 0.03, edge, cyclic, 1)
        for p in line[::every]: tube([p, p + Vector((0, h, 0))], 0.026, edge, False, 1)
    rail(oval(6.02, 3.12, 6.16, 2.4, 36, X), 0.62, True); rail(oval(5.95, 2.88, 4.68, 2.4, 40, X), 0.55, True)
    for side in (1, -1): rail([spot(i / 26 * 0.42, 1, side, -0.05) for i in range(27)], 0.80)
    # doors, vents, ladders, lamps, pipes on the houses
    warm = light('lamp', (1, 0.62, 0.22), 7)
    for side in (1, -1):
        for x in (-9.2, -6.0, -2.6, 1.2, 4.6):
            cube(0.72, 1.12, 0.09, paint['hull'], (x, 2.92, side * 2.40), 0.04); cube(0.10, 0.10, 0.10, edge, (x + 0.24, 2.9, side * 2.47))
            turned([(0.0, 0.10), (0.07, 0.08), (0.09, 0.0)], warm, (x + 0.75, 3.30, side * 2.44), 'z', 12); cube(0.26, 0.07, 0.22, edge, (x + 0.75, 3.44, side * 2.50))
        for x in (-10.4, -8.0): turned([(0.2, 0), (0.2, 0.55), (0.42, 0.60), (0.46, 0.78), (0.30, 0.92), (0.001, 0.98)], paint['snowy'], (x, 3.55, side * 1.4), 'y', 28)
        tube([(-4.2, 3.6, side * 2.1), (-4.2, 4.4, side * 2.1), (-4.5, 4.7, side * 2.0), (-5.2, 4.7, side * 1.7)], 0.10, edge)
        # a covered boat in its davits
        o = turned([(0.02, -1.55), (0.30, -1.2), (0.50, -0.6), (0.55, 0.0), (0.50, 0.6), (0.30, 1.2), (0.02, 1.55)], paint['cover'], (-7.0, 4.75, side * 2.55), 'x', 20); o.scale = (1, 0.85, 0.85)
        for x in (-8.1, -5.9): tube([(x, 3.55, side * 2.2), (x, 4.7, side * 1.95), (x, 5.35, side * 2.15), (x, 5.45, side * 2.5), (x, 5.05, side * 2.6)], 0.055, edge)
    # a low funnel, a mast with its lamps, capstans and bollards on the fore deck
    wall(1.5, 0.9, 3.5, 6.1, paint['house'], -11.0, 0.86, 2.4, 6, 12); wall(1.37, 0.82, 5.35, 5.70, BAND[0], -11.0, 0.985, 2.4); lid(1.28, 0.76, 6.10, paint['black'], -11.0, 2.4)
    for z in (-0.35, 0.35): tube([(-11.0, 6.0, z), (-11.0, 6.75, z)], 0.17, edge)
    tube([(-4.4, 3.5, 0), (-4.4, 10.1, 0)], 0.11, edge); tube([(-4.4, 8.6, -1.3), (-4.4, 8.6, 1.3)], 0.055, edge); tube([(-4.4, 9.4, -0.7), (-4.4, 9.4, 0.7)], 0.045, edge); cube(0.18, 0.26, 1.7, paint['snowy'], (-4.15, 7.7, 0)); turned([(0.001, 0.14), (0.10, 0.09), (0.13, 0), (0.10, -0.09), (0.001, -0.14)], light('red', (1, 0.12, 0.05), 9), (-4.4, 10.2, 0))
    y0 = lambda x: deck((x + LEN / 2) / LEN) - 0.40
    for z in (-0.9, 0.9): turned([(0.5, 0), (0.42, 0.12), (0.28, 0.35), (0.28, 0.6), (0.46, 0.78), (0.44, 0.9), (0.001, 0.95)], paint['snowy'], (11.2, y0(11.2), z), 'y', 24)
    cube(2.2, 0.55, 2.0, paint['house'], (8.4, y0(8.4) + 0.35, 0), 0.08)
    for x in (9.9, 12.9, 14.6):
        for z in (-1, 1): turned([(0.16, 0), (0.15, 0.55), (0.24, 0.60), (0.24, 0.70), (0.001, 0.76)], paint['snowy'], (x, y0(x), z * beam((x + 17) / 34) * 0.7), 'y', 18)
    tube([(18.6, 5.6, 0), (18.4, 7.7, 0)], 0.05, edge)

BAND = [None]
def searchlight(paint, edge, brass, at=(1.1, 8.95, 0)):
    g = bpy.data.objects.new('light', None); bpy.context.collection.objects.link(g); g.location = at; PARENT[0] = g
    for z in (-1.92, 1.92):
        cube(0.80, 2.1, 0.22, paint['house'], (-0.25, -0.95, z), 0.06); turned([(0.001, 0.2), (0.36, 0.2), (0.42, 0.12), (0.42, -0.12)], brass, (-0.25, 0, z * 1.02), 'z', 28)
        for k in range(6): a = k * 1.0472; RIVETS2.append((g, (-0.25 + 0.27 * math.cos(a), 0.27 * math.sin(a), z + math.copysign(0.23, z))))
    cube(1.5, 0.35, 4.1, paint['house'], (-0.25, -1.95, 0), 0.08); turned([(1.6, 0), (1.55, 0.18), (1.0, 0.25), (0.9, 0.42)], edge, (-0.25, -2.12, 0), 'y', 48)
    h = bpy.data.objects.new('tilt', None); bpy.context.collection.objects.link(h); h.parent = g; PARENT[0] = h
    k = 1.22; P = lambda prof: [(r * k, x * k) for r, x in prof]
    body = [(0.02, -2.35), (0.45, -2.3), (0.62, -2.08), (0.66, -1.78), (0.98, -1.62), (1.10, -1.38), (1.17, -1.32), (1.17, -1.17), (1.08, -1.14), (1.10, -0.9), (1.25, -0.88), (1.25, -0.72), (1.13, -0.70), (1.17, -0.42), (1.33, -0.40), (1.33, -0.22), (1.22, -0.20), (1.27, 0.2)]
    turned(P(body), paint['lamp'], axis='x', n=72)
    turned(P([(1.27, 0.2), (1.62, 0.23), (1.70, 0.31), (1.70, 0.72), (1.63, 0.80), (1.47, 0.80), (1.42, 0.62)]), edge, axis='x', n=72)
    for i in range(24):
        a = i / 24 * 6.28318; turned([(0.075, -0.02), (0.075, 0.08), (0.045, 0.12), (0.001, 0.12)], brass, (0.80 * k, 1.555 * k * math.cos(a), 1.555 * k * math.sin(a)), 'x', 10)
        if i % 2 == 0: o = cube(1.35 * k, 0.17, 0.07, paint['lamp'], (-0.55 * k, 1.23 * k * math.cos(a), 1.23 * k * math.sin(a)), 0.02, (a, 0, 0))
    # the glass: a stepped lens, white in the middle and orange outside, a grid before it
    m = bpy.data.materials.new('lens'); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links; n.clear()
    co = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Object'], sep.inputs[0])
    cb = n.new('ShaderNodeCombineXYZ'); l.new(sep.outputs[1], cb.inputs[0]); l.new(sep.outputs[2], cb.inputs[1]); ln = n.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; l.new(cb.outputs[0], ln.inputs[0])
    d = n.new('ShaderNodeMath'); d.operation = 'DIVIDE'; l.new(ln.outputs['Value'], d.inputs[0]); d.inputs[1].default_value = 1.45 * k
    cr = n.new('ShaderNodeValToRGB'); e = cr.color_ramp.elements; e[0].position = 0.0; e[0].color = (1, 0.93, 0.70, 1); e[1].position = 1.0; e[1].color = (0.80, 0.20, 0.012, 1)
    for p, c in ((0.26, (1, 0.82, 0.42, 1)), (0.55, (1, 0.50, 0.09, 1))): q = cr.color_ramp.elements.new(p); q.color = c
    l.new(d.outputs[0], cr.inputs[0])
    w = n.new('ShaderNodeMath'); w.operation = 'SINE'; w2 = n.new('ShaderNodeMath'); w2.operation = 'MULTIPLY'; w2.inputs[1].default_value = 47; l.new(d.outputs[0], w2.inputs[0]); l.new(w2.outputs[0], w.inputs[0])
    st = n.new('ShaderNodeMath'); st.operation = 'MULTIPLY_ADD'; l.new(w.outputs[0], st.inputs[0]); st.inputs[1].default_value = 0.22; st.inputs[2].default_value = 0.86
    em = n.new('ShaderNodeEmission'); l.new(cr.outputs[0], em.inputs[0]); l.new(st.outputs[0], em.inputs[1]); ou = n.new('ShaderNodeOutputMaterial'); l.new(em.outputs[0], ou.inputs[0])
    R = 1.47 * k; turned([(R * math.sin(t * 0.5) / math.sin(0.5), 0.60 * k + 0.32 * (math.cos(t * 0.5) - math.cos(0.5)) / (1 - math.cos(0.5))) for t in [1 - i / 10 for i in range(11)]], m, axis='x', n=72)
    for i in (-2, -1, 0, 1, 2):
        c = i * 0.56; b = math.sqrt(max(0, (1.45 * k) ** 2 - c * c)); tube([(1.02 * k, c, -b), (1.02 * k, c, b)], 0.030, paint['black']); tube([(1.03 * k, -b, c), (1.03 * k, b, c)], 0.030, paint['black'])
    turned(P([(1.71, 0.70), (1.78, 1.28), (1.74, 1.29), (1.67, 0.72)]), paint['snowy'], axis='x', n=72)
    PARENT[0] = None
    def aim(way):
        g.rotation_euler = mathutils.Matrix.Rotation(way[0], 3, 'Y').to_euler(); h.rotation_euler = (0, 0, way[1])
        return Vector(at), mathutils.Matrix.Rotation(way[0], 3, 'Y') @ mathutils.Matrix.Rotation(way[1], 3, 'Z') @ Vector((1, 0, 0))
    return aim
RIVETS2 = []

def crew(paint, at):
    """the navigator at the rail, about 25 pixels high: a silhouette"""
    coat = mat('coat', Base_Color=(0.03, 0.06, 0.15, 1), Roughness=0.7); hair = mat('hair', Base_Color=(0.01, 0.01, 0.02, 1), Roughness=0.35); skin = mat('skin', Base_Color=(0.42, 0.20, 0.10, 1), Roughness=0.6); trim = light('trim', (1, 0.3, 0.03), 0.8)
    x, y, z = at; o = turned([(0.30, 0), (0.27, 0.3), (0.20, 0.75), (0.22, 1.0), (0.23, 1.2), (0.10, 1.33), (0.001, 1.34)], coat, at, 'y', 20); o.scale = (1, 1, 0.8)
    turned([(0.305, 0.0), (0.302, 0.05)], trim, at, 'y', 20).scale = (1, 1, 0.8); turned([(0.14, 1.28), (0.16, 1.42)], coat, at, 'y', 16)
    for r, c, m in ((0.135, (0.02, 1.53, 0), skin), (0.15, (-0.025, 1.575, 0), hair)): turned([(r * math.sin(a), -r * math.cos(a)) for a in [0.01 + 3.12 * i / 10 for i in range(11)]], m, (x + c[0], y + c[1], z), 'y', 16)
    tube([(x - 0.12, y + 1.60, z), (x - 0.34, y + 1.58, z + 0.03), (x - 0.52, y + 1.44, z + 0.06), (x - 0.68, y + 1.40, z + 0.02)], 0.05, hair)
    tube([(x, y + 1.18, z + 0.2), (x + 0.14, y + 0.94, z + 0.26), (x + 0.38, y + 0.86, z + 0.2)], 0.06, coat); tube([(x, y + 1.18, z - 0.2), (x + 0.14, y + 0.94, z - 0.26), (x + 0.38, y + 0.86, z - 0.2)], 0.06, coat)

# --- the light of each place: key (colour, strength, direction it comes from), rim, sky low / middle / high, what lies below
def hexa(h): c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)
LIGHT = [
    dict(key=('#bcd8ff', 4.2), rim=('#58c8ff', 6.0), low='#2f8fd0', mid='#0c2f70', high='#04102e', sky=1.0, below='#0a2a52', warm=1.0),
    dict(key=('#ffc8a8', 2.6), rim=('#ff7a3c', 5.0), low='#ff8a5c', mid='#5a4ac0', high='#181a6c', sky=1.0, below='#3a2060', warm=0.9),
    dict(key=('#d8f2ff', 3.6), rim=('#a8ecff', 3.0), low='#7fd0dc', mid='#3f9ab4', high='#0c4a6a', sky=1.15, below='#2a7890', warm=1.2),
    dict(key=('#dce8ff', 4.6), rim=('#e8f0ff', 8.0), low='#5a9cf0', mid='#1c48b0', high='#081450', sky=1.0, below='#122c70', warm=0.9),
    # full ahead under a burning sky, then the ship head on as she breaks through (lcd/omens.ts)
    dict(key=('#ffd0b0', 2.6), rim=('#ff5410', 13.0), low='#ff7a34', mid='#3c3a86', high='#0a0c30', sky=0.95, below='#1c2050', warm=1.5),
    dict(key=('#cfe8ff', 4.4), rim=('#ff5a18', 15.0), rim2=('#ff7a28', 11.0), low='#8fc4ff', mid='#2c5cb0', high='#0a1644', sky=0.85, below='#14305c', warm=1.6),
    # the searchlight alone, near
    dict(key=('#cfe0ff', 3.4), rim=('#ff6a20', 9.0), low='#6a90d0', mid='#1c3c84', high='#060e2c', sky=0.8, below='#0c1a3c', warm=1.2),
]
def lighting(o, place, lamp, way):
    s = bpy.context.scene
    for q in list(bpy.data.objects):
        if q.type == 'LIGHT' or q.get('layer') == 'hall': bpy.data.objects.remove(q)
    w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True; n = w.node_tree.nodes; l = w.node_tree.links; bg = n['Background']
    co = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Generated'], sep.inputs[0]); mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -1; l.new(sep.outputs[1], mr.inputs[0])
    cr = n.new('ShaderNodeValToRGB'); e = cr.color_ramp.elements; e[0].position = 0.0; e[0].color = (*hexa(o['below']), 1); e[1].position = 1; e[1].color = (*hexa(o['high']), 1)
    for p, c in ((0.485, o['below']), (0.505, o['low']), (0.60, o['mid'])): q = cr.color_ramp.elements.new(p); q.color = (*hexa(c), 1)
    l.new(mr.outputs[0], cr.inputs[0]); l.new(cr.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = o['sky']
    def sun(d, c, p, size):
        L = bpy.data.lights.new('sun', 'SUN'); L.energy = p; L.color = hexa(c); L.angle = math.radians(size); q = bpy.data.objects.new('sun', L); bpy.context.collection.objects.link(q); q.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler()
    eye, to = Vector(place['eye']), Vector(place['to']); back = eye - to; back.y = 0; back.normalize(); right = Vector((0, 1, 0)).cross(back)
    k = place['sun']; key = right * k[0] + Vector((0, k[1], 0)) + back * k[2]
    sun(key, o['key'][0], o['key'][1], 4); sun(right * -k[0] * 0.8 + Vector((0, 0.35, 0)) - back * 0.8, o['rim'][0], o['rim'][1], 8)
    if 'rim2' in o: sun(right * k[0] * 1.6 + Vector((0, 0.25, 0)) - back * 0.7, o['rim2'][0], o['rim2'][1], 8)
    # the lamps of the ship on herself
    def point(p, power, r=0.3, c=(1, 0.45, 0.10)):
        L = bpy.data.lights.new('p', 'POINT'); L.energy = power * o['warm']; L.color = c; L.shadow_soft_size = r; q = bpy.data.objects.new('p', L); bpy.context.collection.objects.link(q); q.location = p; q.visible_glossy = False
    for i in range(12): a = i / 12 * 6.28318; point((0.8 + 7.0 * math.cos(a), 5.1, 3.9 * math.sin(a)), 26)
    point(lamp + way * 3.2, 420, 0.8); point(lamp + way * 9 + Vector((0, -1.0, 0)), 260, 1.0)

def build():
    want = [int(i) for i in os.environ.get('LCD_PLACES', '0').split(',')]
    paint = dict(hull=iron('hull', (0.045, 0.072, 0.135), 0.0), dark=iron('dark', (0.010, 0.017, 0.035), 0.0, 0.5, (0.45, 0.8)), house=iron('house', (0.036, 0.060, 0.115), 0.55, r=(0.32, 0.6)), snowy=iron('snowy', (0.09, 0.13, 0.21), 0.95), deck=iron('deckpaint', (0.05, 0.08, 0.14), 1.25, 0.2, (0.6, 0.9)), lamp=iron('lampbody', (0.045, 0.070, 0.125), 0.5, 0.85, (0.24, 0.5)),
                 black=mat('black', Base_Color=(0.006, 0.009, 0.018, 1), Roughness=0.5), rope=mat('rope', Base_Color=(0.36, 0.27, 0.15, 1), Roughness=0.9), cover=iron('cover', (0.55, 0.15, 0.03), 0.9, 0.0, (0.6, 0.8)))
    edge = steel('edge', (0.8, 0.8, 0.8), (0.40, 0.46, 0.56, 1), (0.25, 0.5)); wedge = steel('wedge', (0.35, 3.0, 0.35), (0.80, 0.84, 0.90, 1), (0.18, 0.27), 0.05); brass = steel('brass', (2, 2, 2), (0.62, 0.36, 0.12, 1), (0.2, 0.45))
    band = mat('band', Base_Color=(0.85, 0.17, 0.012, 1), Roughness=0.45, Emission_Color=(1, 0.16, 0.01, 1), Emission_Strength=0.55); BAND[0] = band
    glass = light('glass', (1, 0.44, 0.07), 1.0); n, l, b = nodes(glass)
    # panes: each a little different, darker towards the sill where desks and people stand
    at = n.new('ShaderNodeAttribute'); at.attribute_name = 'v'; geo = n.new('ShaderNodeNewGeometry'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(geo.outputs['Position'], sep.inputs[0]); mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 4.75; mr.inputs['From Max'].default_value = 5.55; mr.inputs['To Min'].default_value = 0.35; mr.inputs['To Max'].default_value = 1.35; l.new(sep.outputs[1], mr.inputs[0])
    tx = n.new('ShaderNodeTexNoise'); tx.inputs['Scale'].default_value = 2.2; l.new(geo.outputs['Position'], tx.inputs['Vector'])
    k1 = n.new('ShaderNodeMath'); k1.operation = 'MULTIPLY'; l.new(mr.outputs[0], k1.inputs[0]); l.new(at.outputs['Fac'], k1.inputs[1]); k2 = n.new('ShaderNodeMath'); k2.operation = 'MULTIPLY'; l.new(k1.outputs[0], k2.inputs[0]); k3 = n.new('ShaderNodeMath'); k3.operation = 'MULTIPLY_ADD'; k3.inputs[1].default_value = 2.4; k3.inputs[2].default_value = 0.2; l.new(tx.outputs[0], k3.inputs[0]); l.new(k3.outputs[0], k2.inputs[1])
    l.new(k2.outputs[0], b.inputs['Emission Strength'])
    cr = n.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color = (0.75, 0.16, 0.01, 1); cr.color_ramp.elements[1].color = (1, 0.66, 0.22, 1); l.new(k1.outputs[0], cr.inputs[0]); l.new(cr.outputs[0], b.inputs['Emission Color'])
    port = (light('port', (1, 0.42, 0.08), 1.0), light('portdark', (0.6, 0.15, 0.02), 0.25))
    hull(paint, edge, wedge, band, port); bridge(paint, edge, glass); aim = searchlight(paint, edge, brass)
    crew(paint, (6.6, 4.68, 1.35))
    for g, p in RIVETS2: PARENT[0] = g; turned([(0.05, -0.05), (0.05, 0.05), (0.001, 0.07)], edge, p, 'z', 8)
    PARENT[0] = None; rivets(paint['hull'])
    # water: cuts her at the waterline and throws light up at her side
    q = Mesh(); q.poly([(-90, 0, 90), (90, 0, 90), (90, 0, -90), (-90, 0, -90)]); o = q.make('sea', mat('sea', Roughness=0.3)); o.is_holdout = True; sea = o.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color']
    def place(i): sea.default_value = (*hexa(LIGHT[i]['below']), 1); lighting(LIGHT[i], PLACES[i], *aim(PLACES[i]['beam']))
    series(want, place, lambda i: PLACES[i])

def level(at, look, fov, w, h):
    """kit.camera with y up whichever way it looks"""
    c = camera(at, look, fov, w, h); o = bpy.context.scene.camera; b = (Vector(at) - Vector(look)).normalized(); r = Vector((0, 1, 0)).cross(b).normalized(); u = b.cross(r)
    o.rotation_euler = mathutils.Matrix(((r.x, u.x, b.x), (r.y, u.y, b.y), (r.z, u.z, b.z))).to_euler(); return c

def series(want, place, view):
    """takes the pictures want[1:] at once and leaves the scene ready for want[0]: one turn in the queue serves them all"""
    s = bpy.context.scene; s.render.film_transparent = True; arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
    def look(*a): s.view_settings.view_transform = 'Filmic'; s.view_settings.look = 'High Contrast'; s.view_settings.exposure = 0.35
    bpy.app.handlers.render_init.append(look); bpy.app.handlers.render_pre.append(look)
    w, h = map(int, arg('--size', '520x382').split('x')); out = next((a for a in sys.argv if a.endswith('.png')), '')
    for i in want[1:]:
        place(i); p = view(i); level([v * 10 for v in p['eye']], [v * 10 for v in p['to']], p['fov'], w, h)
        r = s.render; r.use_border = r.use_crop_to_border = True; x0, y0, x1, y1 = p['crop']; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0, x1, 1 - y1, 1 - y0
        r.engine = 'CYCLES'; c = s.cycles; c.samples = int(arg('--samples', '32')); c.use_adaptive_sampling = True; c.adaptive_threshold = 0.04; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
        c.max_bounces = 8; c.sample_clamp_indirect = 8; c.caustics_reflective = c.caustics_refractive = False; r.threads_mode = 'FIXED'; r.threads = int(arg('--threads', '6'))
        r.image_settings.file_format = 'PNG'; r.filepath = os.path.abspath(re.sub(r'(-\d)?\.png$', f'-{i}.png', out)); bpy.ops.render.render(write_still=True)
    place(want[0]); sys.modules['__main__'].camera = level
