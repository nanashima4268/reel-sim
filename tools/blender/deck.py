"""Everything below the opening: both trays, the wheel with its lens, the lending panel, the handle, the plate at the foot.
The hull is lofted: Z(x, y) is the skin of the upper unit, every trim follows it. What balls touch comes from DATA.deck.
Moving parts carry the names of src/front/pachi/deck.ts and have their origin at the pivot used there."""
import numpy as np
from mathutils import Matrix
from kit import *

D = DATA['deck']; FR = DATA['frame']; FACE = FR['face']; LEAN = D['lean']; FOLD = D['fold']
BX, BY = FR['button']; HX, HY = FR['handle']; FOOT = FR['foot']; BOT = FR['bottom']; BOWL = D['bowl']; DR = BOWL['drain']
M = {}

# ---------------------------------------------------------------- numbers
def S(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bell(x, w): return np.exp(-(np.asarray(x, float) / w) ** 2)
_a, _b, _c = D['planes'][1][0], D['planes'][2][1], D['planes'][1][2]
def plane(x, y):
    """the leaning front of the unit, its two folds rounded"""
    d = np.abs(np.asarray(x, float)) - FOLD
    return _a + _b * 0.5 * (d + np.sqrt(d * d + 90)) + _c * np.asarray(y, float)
def Z(x, y):
    """the hull: over the plane it stands more upright, so that the tray behind it has its room"""
    return plane(x, y) + 13 * S(-301, -252, y) * S(66, 104, np.abs(x))
_wall = np.array(D['tray']['wall']); _floor = np.array(D['tray']['floor'])
def wall(x): return np.interp(x, _wall[:, 0], _wall[:, 1])
def floor(x): return np.interp(x, _floor[:, 0], _floor[:, 1])
def crest(x): a = np.abs(x); return -236.5 - 5.5 * S(62, 100, a) - 4 * S(92, 240, a)
def belt(x): a = np.abs(x); return -331.5 + 8 * S(92, 160, a) + 3 * S(170, 250, a) - 15 * bell(x, 46)
def half(x): return 5.6 + 1.6 * S(70, 170, np.abs(x))
def rr(x, y, x0, x1, y0, y1, r):
    """distance from a rounded rectangle, negative inside"""
    qx = np.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r; qy = np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
def seg(x, y, ax, ay, bx, by):
    t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
    return np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
def rpoly(pts, n=5):
    """a line whose corners (x, y, r) are rounded; the count of points does not depend on the sizes"""
    out = []; P = [np.array(p[:2], float) for p in pts]; k = len(P)
    for i, p in enumerate(pts):
        r = p[2] if len(p) > 2 else 0
        if not r: out.append(tuple(P[i])); continue
        a, b = P[i - 1] - P[i], P[(i + 1) % k] - P[i]; la, lb = np.linalg.norm(a), np.linalg.norm(b); r = min(r, la * 0.48, lb * 0.48)
        for j in range(n + 1): t = j / n; out.append(tuple((P[i] + a / la * r) * (1 - t) ** 2 + P[i] * 2 * t * (1 - t) + (P[i] + b / lb * r) * t * t))
    return out
def ring(x0, x1, y0, y1, r, n=8): return rpoly([(x0, y0, r), (x1, y0, r), (x1, y1, r), (x0, y1, r)], n)

# ---------------------------------------------------------------- meshes
_lathe = lathe
def lathe(*a, **k):
    """kit.lathe without the lids it puts on open ends"""
    import bmesh
    o = _lathe(*a, **k); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if len(f.verts) > 4], context='FACES_ONLY'); bm.to_mesh(o.data); bm.free(); return o
def mesh(name, V, F, m, at=(0, 0, 0), smooth=True):
    me = bpy.data.meshes.new(name); V = np.asarray(V, float).reshape(-1, 3) * K; F = np.asarray(F, int)
    me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel()); k = F.shape[1]
    me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel()); me.polygons.add(len(F))
    me.polygons.foreach_set('loop_start', np.arange(0, F.size, k)); me.polygons.foreach_set('use_smooth', np.full(len(F), smooth)); me.update(calc_edges=True); me.validate()
    return obj(bpy.data.objects.new(name, me), m, at)
def grid(name, P, m, cu=False, cv=False, keep=None, flip=False, solid=0, at=(0, 0, 0), smooth=True):
    """a net of points [u, v, 3]; its face looks along du x dv"""
    P = np.asarray(P, float); nu, nv = P.shape[:2]; I = np.arange(nu * nv).reshape(nu, nv)
    if cu: I = np.vstack([I, I[:1]])
    if cv: I = np.hstack([I, I[:, :1]])
    F = np.stack([I[:-1, :-1], I[1:, :-1], I[1:, 1:], I[:-1, 1:]], -1)
    if flip: F = F[..., ::-1]
    F = F[keep] if keep is not None else F.reshape(-1, 4)
    o = mesh(name, P, F, m, at, smooth)
    if solid: s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = solid * K; s.offset = -1
    return o
def sweep(name, path, sec, m, out=None, close=False, cap=True, size=None, flip=False):
    """a closed section [(outward, up)] carried along a line; `out` is what outward means at every point"""
    P = np.asarray(path, float); T = np.gradient(P, axis=0) if not close else np.roll(P, -1, 0) - np.roll(P, 1, 0)
    T /= np.linalg.norm(T, axis=1)[:, None]; O = np.asarray(out, float) * np.ones_like(P); O = O - (O * T).sum(1)[:, None] * T; O /= np.linalg.norm(O, axis=1)[:, None]; U = np.cross(O, T)
    s = np.asarray(sec, float); s = s[None] if s.ndim == 2 else s
    if size is not None: s = s * np.asarray(size)[:, None, None]
    V = P[:, None] + O[:, None] * s[..., :1] + U[:, None] * s[..., 1:]
    if cap and not close: V = np.concatenate([V[:1].mean(1, keepdims=True) + (V[:1] - V[:1].mean(1, keepdims=True)) * 1e-3, V[:1], V, V[-1:], V[-1:].mean(1, keepdims=True) + (V[-1:] - V[-1:].mean(1, keepdims=True)) * 1e-3])
    return grid(name, V, m, cu=close, cv=True, flip=flip)
def facets(name, P, m, rnd, flip):
    """a net broken into flat triangles"""
    nu, nv = P.shape[:2]; I = np.arange(nu * nv).reshape(nu, nv); a, b, c, d = I[:-1, :-1].ravel(), I[1:, :-1].ravel(), I[1:, 1:].ravel(), I[:-1, 1:].ravel(); w = rnd.random(len(a)) < 0.5
    F = np.concatenate([np.where(w[:, None], np.stack([a, b, c], 1), np.stack([a, b, d], 1)), np.where(w[:, None], np.stack([a, c, d], 1), np.stack([b, c, d], 1))])
    return mesh(name, P, F[:, ::-1] if flip else F, m, smooth=False)
def normal(x, y):
    e = 0.5; n = np.stack([-(Z(x + e, y) - Z(x - e, y)) / (2 * e), -(Z(x, y + e) - Z(x, y - e)) / (2 * e), np.ones_like(np.asarray(x, float) * y)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)
class placed:
    """what is made inside is moved by this matrix (its position in mm)"""
    def __init__(self, at, rot=None, shear=None):
        R = (rot or Matrix()).to_4x4(); self.shear = shear
        if shear: R = Matrix(((1, 0, 0, 0), (0, 1, 0, 0), (shear[0], shear[1], 1, 0), (0, 0, 0, 1)))
        self.m = Matrix.Translation([c * K for c in at]) @ R
    def __enter__(self): self.was = set(bpy.data.objects); return self
    def __exit__(self, *a):
        new = [o for o in bpy.data.objects if o not in self.was]
        if self.shear:  # an object cannot hold a shear, its mesh can
            bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
            for o in new:
                me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(self.m @ o.matrix_basis); q = bpy.data.objects.new(o.name, me); bpy.context.collection.objects.link(q)
                q['layer'] = o['layer']; q.lightgroup = o.lightgroup; bpy.data.objects.remove(o)
        else:
            for o in new: o.matrix_basis = self.m @ o.matrix_basis
def fuse(name, objs, at, rot=None, group=None):
    """one object out of many, its origin at `at`"""
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); inv = (Matrix.Translation([c * K for c in at]) @ (rot or Matrix()).to_4x4()).inverted()
    import bmesh
    bm = bmesh.new(); mats = []
    for o in objs:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(inv @ o.matrix_basis)
        if (inv @ o.matrix_basis).determinant() < 0: me.flip_normals()
        w = o.data.materials[0] if o.data.materials else None
        if w not in mats: mats.append(w)
        for p in me.polygons: p.material_index = mats.index(w)
        bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for w in mats: me.materials.append(w)
    layer_ = objs[0]['layer']; g = group or objs[0].lightgroup
    for o in objs: bpy.data.objects.remove(o)
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.matrix_basis = inv.inverted(); o['layer'] = layer_
    if g: o.lightgroup = g
    return o
class made:
    """collects what is made inside"""
    def __enter__(self): self.was = set(bpy.data.objects); return self
    def __exit__(self, *a): self.new = [o for o in bpy.data.objects if o not in self.was]

# ---------------------------------------------------------------- materials
def finish(m, peel=0.0, peel_scale=6, grain=0.0, grain_scale=14, flake=0.0, var=(0.0, 0.12), hair=0.0, dust=0.0, rub=None):
    """the skin of a used part: waves of the mould, grain, metal flakes, smears of hands, hairlines of cloths, dust on what looks up"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; co = n.new('ShaderNodeTexCoord').outputs['Object']
    def math_(op, a, c=None, clamp=False):
        q = n.new('ShaderNodeMath'); q.operation = op; q.use_clamp = clamp
        for i, v in enumerate((a, c)):
            if v is None: continue
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: l.new(v, q.inputs[i])
        return q.outputs[0]
    def noise(scale, detail=2.0, stretch=None, rot=None, rough=0.5):
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = detail; t.inputs['Roughness'].default_value = rough
        if stretch:
            p = n.new('ShaderNodeMapping'); p.inputs['Scale'].default_value = stretch; p.inputs['Rotation'].default_value = rot or (0, 0, 0); l.new(co, p.inputs[0]); l.new(p.outputs[0], t.inputs['Vector'])
        else: l.new(co, t.inputs['Vector'])
        return t.outputs[0]
    def band(v, lo, hi): return math_('MULTIPLY', math_('SUBTRACT', v, lo), 1 / (hi - lo))
    def clamp(v): return math_('MINIMUM', math_('MAXIMUM', v, 0.0), 1.0)
    def lump(h, dist, prev=None, strength=1.0):
        q = n.new('ShaderNodeBump'); q.inputs['Strength'].default_value = strength; q.inputs['Distance'].default_value = dist; l.new(h, q.inputs['Height'])
        if prev: l.new(prev, q.inputs['Normal'])
        return q.outputs[0]
    base = b.inputs['Roughness'].default_value; r = math_('ADD', math_('MULTIPLY', clamp(band(noise(0.32, 2, rough=0.45), 0.25, 0.8)), var[1] - var[0]), base + var[0])
    nm = None
    if peel: nm = lump(noise(peel_scale, 1.5), 0.01 * peel); nm = lump(noise(0.32, 1), 0.05 * peel, nm)
    if hair:
        lines = None
        for i, turn in enumerate(((0.3, 0.2, 0.15), (0.1, 0.5, 1.3), (0.7, 0.1, 2.3))):
            q = clamp(band(noise(3.0, 1, (14, 0.12, 14), turn), 0.72, 0.76)); lines = q if lines is None else math_('MAXIMUM', lines, q)
        lines = math_('MULTIPLY', lines, clamp(band(noise(0.6, 2), 0.42, 0.62)))
        r = math_('ADD', r, math_('MULTIPLY', lines, 0.3 * hair)); nm = lump(lines, 0.0015 * hair, nm)
    clean_ = nm
    if grain:
        v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = grain_scale; l.new(co, v.inputs['Vector'])
        nm = lump(math_('ADD', v.outputs['Distance'], math_('MULTIPLY', noise(grain_scale * 0.7, 3), 0.8)), 0.012 * grain, nm)
    if flake:
        v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 26; l.new(co, v.inputs['Vector']); nm = lump(v.outputs['Color'], 0.006 * flake, nm)
    if rub:  # polished by what slides on it: (colour, gloss)
        w = clamp(band(math_('ADD', math_('MULTIPLY', noise(2.2, 4, (0.35, 1.2, 1.2), (0, 0.3, 0)), 0.6), math_('MULTIPLY', noise(0.35, 3), 0.55)), 0.58, 0.74))
        mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = b.inputs['Base Color'].default_value; mx.inputs[7].default_value = (*rub[0], 1); l.new(w, mx.inputs[0]); l.new(mx.outputs[2], b.inputs['Base Color'])
        r = math_('SUBTRACT', r, math_('MULTIPLY', w, rub[1]))
    l.new(clamp(r), b.inputs['Roughness'])
    if nm: l.new(nm, b.inputs['Normal'])
    if clean_: l.new(clean_, b.inputs['Coat Normal'])
    if b.inputs['Coat Weight'].default_value > 0: l.new(clamp(math_('MULTIPLY', math_('SUBTRACT', r, base + var[0]), 0.9)), b.inputs['Coat Roughness'])
    if dust:
        g = n.new('ShaderNodeNewGeometry').outputs['Normal']; up = n.new('ShaderNodeSeparateXYZ'); l.new(g, up.inputs[0])
        spots = math_('ADD', math_('MULTIPLY', clamp(band(noise(38, 1), 0.7, 0.76)), 0.7), math_('MULTIPLY', clamp(band(noise(0.5, 3), 0.3, 0.9)), 0.05))
        f = math_('MULTIPLY', math_('MULTIPLY', clamp(band(up.outputs[1], 0.25, 0.9)), spots), dust)
        out = n['Material Output']; s = n.new('ShaderNodeBsdfDiffuse'); s.inputs[0].default_value = (0.42, 0.4, 0.37, 1); mx = n.new('ShaderNodeMixShader')
        l.new(clamp(f), mx.inputs[0]); l.new(b.outputs[0], mx.inputs[1]); l.new(s.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs[0])
    return m

def materials():
    M.clear()
    p = lambda name, c, **k: mat('deck.' + name, Base_Color=(*c, 1), **k)
    M['navy'] = finish(p('navy', (0.006, 0.018, 0.075), Metallic=0.55, Roughness=0.34, Coat_Weight=1.0, Coat_IOR=1.5), peel=0.5, flake=0.8, var=(0, 0.05), hair=0.3, dust=0.6)
    M['silver'] = finish(p('silver', (0.5, 0.52, 0.55), Metallic=1.0, Roughness=0.25, Coat_Weight=0.8, Coat_IOR=1.5), peel=0.5, flake=0.12, var=(0, 0.1), hair=0.6, dust=0.7)
    M['chrome'] = finish(p('chrome', (0.83, 0.84, 0.85), Metallic=1.0, Roughness=0.035), peel=0.7, peel_scale=2.2, var=(0, 0.09), hair=0.5, dust=0.5)
    M['satin'] = finish(p('satin', (0.6, 0.62, 0.64), Metallic=1.0, Roughness=0.24), peel=0.5, var=(0, 0.1), hair=0.4, dust=0.5)
    M['gloss'] = finish(p('gloss', (0.006, 0.0062, 0.007), Roughness=0.045, Specular_IOR_Level=0.55), peel=0.7, peel_scale=5, var=(0, 0.06), hair=0.35, dust=0.8)
    M['grain'] = finish(p('grain', (0.024, 0.0245, 0.026), Roughness=0.42), grain=1.0, grain_scale=13, var=(0, 0.12), dust=0.7)
    M['tray'] = finish(p('tray', (0.018, 0.0185, 0.02), Roughness=0.26), grain=0.5, grain_scale=12, var=(0, 0.1), dust=0.4, rub=((0.045, 0.046, 0.048), 0.14))
    M['rubber'] = finish(p('rubber', (0.012, 0.012, 0.013), Roughness=0.62), var=(0, 0.1), dust=1.0)
    M['zinc'] = finish(p('zinc', (0.62, 0.63, 0.64), Metallic=1.0, Roughness=0.2), peel=0.4, var=(0, 0.16), hair=0.6)
    M['milk'] = finish(p('milk', (0.62, 0.67, 0.74), Roughness=0.16, Subsurface_Weight=0.35, Coat_Weight=0.5), peel=0.5, var=(0, 0.12), hair=0.7)
    M['hole'] = p('hole', (0.004, 0.004, 0.005), Roughness=0.6)
    M['white'] = p('white', (0.8, 0.82, 0.82), Roughness=0.42)
    M['ice'] = clear('deck.ice', (0.74, 0.88, 1, 1), 1.5, 0.1, 0); M['foil'] = finish(p('foil', (0.5, 0.54, 0.6), Metallic=1.0, Roughness=0.3), var=(0, 0.1))
    M['iceblue'] = clear('deck.iceblue', (0.55, 0.8, 1, 1), 1.5, 0.03, 0)
    M['clear'] = clear('deck.clear', wave=0.05); M['frost'] = clear('deck.frost', (0.93, 0.96, 1, 1), r=0.42, wave=0)
    M['smoke'] = clear('deck.smoke', (0.8, 0.82, 0.85, 1), r=0.02, wave=0.03)
    M['orange'] = clear('deck.orange', (1.0, 0.36, 0.03, 1), 1.5, 0.015, 0.03)
    M['ball'] = finish(p('ball', (0.75, 0.75, 0.74), Metallic=1.0, Roughness=0.05), var=(0, 0.08))

def bolt(x, y, z, r=3.0, m='zinc', well=True):
    """a pan head sunk in a round well"""
    if well: lathe('well', [(r + 1.5, 0.05), (r + 1.3, 0.5), (r + 0.5, 0.55), (r + 0.4, -0.6), (0.001, -0.6)][::-1], M['grain'], (x, y, z), 32)
    screw(x, y, z - 0.5 + (0 if well else 0.5), r, M[m], M['hole'])

# ---------------------------------------------------------------- the upper unit
WIN = (-224, -84, -313, -276); PAN = (98, 228, -314, -270)
def skin(x, y):
    """what is moulded into the hull: a hollow between the rim and the chine, a sill, the seat of the wheel"""
    a = np.abs(x); d = np.zeros_like(x)
    chine = -262 - 7 * S(240, 90, a); top = crest(x) - 11
    t = np.clip((y - chine) / np.maximum(top - chine, 1), 0, 1); d -= 4.5 * np.sin(np.pi * t) ** 0.8 * S(68, 100, a) * S(250, 225, a)
    r = np.hypot(x - BX, (y - BY) * 1.02); d -= 3.5 * S(76, 63, r); d += 0.9 * S(1.5, 0.7, np.abs((r - 65.2) % 4.2 - 2.1)) * S(64.5, 66, r) * S(82, 80, r) * S(30, 24, np.abs(y - BY) * (1 + (r - 66) / 40))
    d -= 5 * S(243, 252, a)
    low = belt(x) + half(x); s1 = low + 5.4; wing = S(92, 96, a) * S(244, 240, a)
    d -= 0.55 * S(0.75, 0.3, np.abs(y - s1)) * wing
    q = (a - 97) % 9.2 - 4.6; h = y - (low + 2.9); r2 = np.hypot(q, h) / 1.05; d += 0.6 * np.sqrt(np.clip(1 - r2 * r2, 0, 1)) * wing
    return d
def shield(x, y): return np.hypot(x, y - BY) - 82 - 10 * S(-300, -262, y) + 8 * S(-306, -336, y)
def upper():
    xs = np.linspace(-250, 250, 720); vs = np.concatenate([np.linspace(0, 0.13, 26)[:-1], np.linspace(0.13, 1, 76)]); x = np.repeat(xs[:, None], len(vs), 1)
    hi, lo = crest(xs) - 9.5, belt(xs) + half(xs) + 0.6; y = lo[:, None] + (hi - lo)[:, None] * vs[None]
    win = rr(x, y, *WIN, 9); pan = rr(x, y, *PAN, 7)
    z = Z(x, y) - 3 + skin(x, y)
    mid = lambda q: (q[:-1, :-1] + q[1:, 1:]) / 2
    # behind the lens there is a well
    r = np.hypot(x - BX, y - BY); keep = (mid(win) > 1.2) & (mid(pan) > 0.6) & (mid(r) > 60.5)
    # the shield round the wheel is a part of its own, let into the wings with a step and a gap
    edge = shield(x, y); z = z - 1.7 * S(0.2, 0.9, edge) * S(2.0, 1.2, edge) * 1.6 + 1.3 * S(0.3, -0.7, edge); e_ = mid(edge)
    for nm, m_, k_ in (('hull', 'navy', e_ > 0.75), ('shield', 'gloss', e_ <= 0.75)): grid(nm, np.stack([x, y, z], -1), M[m_], keep=keep & k_, solid=2.2)
    # rim: a silver rail over a shadow gap, with a bright bead under it
    X = np.linspace(-251, 251, 628); O = normal(X, crest(X) - 8)
    end = np.sqrt(np.clip(1 - ((np.abs(X) - 238).clip(0) / 13.2) ** 2, 0.02, 1))
    # it is widest beside the wheel and thins to the ends, with a hard ridge that catches the light
    k = (0.62 + 0.38 * S(236, 70, np.abs(X)))[:, None, None]; tall = np.array([5.2, 5.6, 3.4, -1.5, -7.0, -8.4, -8.0])
    sec = np.stack([np.array(rpoly([(-11, tall[0], 1.0), (0.5, tall[1], 1.6), (5.6, tall[2], 0.7), (7.4, tall[3], 1.0), (3.4, tall[4] - 6 * float(q), 0.9), (0.2, tall[5] - 6 * float(q), 0.6), (-10, tall[6] - 6 * float(q), 0.4)], 4)) for q in S(170, 64, np.abs(X)) * S(30, 64, np.abs(X))])
    rail = np.stack([X, crest(X) - 5.0, Z(X, crest(X) - 5.0) - 5 - 8 * (1 - end)], -1)
    for a, b in ((-252, -106.2), (-105.4, 105.4), (106.2, 252)):
        q = (X >= a) & (X <= b); sweep('rail', rail[q], (sec * (0.86 + 0.14 * k))[q], M['silver'], O[q], size=(0.5 + 0.5 * end)[q])
    bead = lambda name, off, r, m, back=0.0: sweep(name, np.stack([X, off, Z(X, off) - 2.6 + back - 9 * (1 - end)], -1), [(r * math.cos(t), 0.8 * r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 17)[:-1]], m, normal(X, off))
    bead('bead', belt(X) + half(X) + 1.0, 1.35, M['chrome'], 0.4); bead('bead', belt(X) - half(X) - 1.2, 1.1, M['chrome'], -2.4)
    # along the lower edge a bar of clear resin, smooth outside and cut like ice inside, before a bright trough with lamps
    L = np.linspace(-248, 248, 420); e2 = np.sqrt(np.clip(1 - ((np.abs(L) - 238).clip(0) / 11) ** 2, 0.02, 1)); T = np.linspace(-1, 1, 15); l_, t_ = np.meshgrid(L, T, indexing='ij'); hh = (half(L) * (0.4 + 0.6 * e2))[:, None]
    skin_ = lambda l, t, e, h: np.stack([l, belt(l) + h * t, Z(l, belt(l)) + 1.0 - 10 * (1 - e) - 4.2 * np.abs(t) ** 2.6], -1)
    grid('ice bar', skin_(l_, t_, e2[:, None], hh), M['clear'])
    G = np.linspace(-247, 247, 58); T = np.array([-1, -0.35, 0.38, 1.0]); g_, t_ = np.meshgrid(G, T, indexing='ij'); rnd = np.random.default_rng(5); e3 = np.sqrt(np.clip(1 - ((np.abs(G) - 238).clip(0) / 11) ** 2, 0.02, 1))[:, None]
    j = rnd.uniform(-1, 1, (3, *g_.shape)); j[1][:, [0, -1]] = 0; g_ = g_ + j[0] * 3.4; t2 = np.clip(t_ + j[1] * 0.22, -1, 1)
    P = skin_(g_, t2, e3, half(g_) * (0.4 + 0.6 * e3)); P[..., 2] -= 3.6 + 2.4 * (j[2] * 0.5 + 0.5) - 2.6 * np.abs(t2) ** 3; facets('ice bar inside', P, M['ice'], rnd, True)
    P = skin_(g_, t_, e3, half(g_) * (0.45 + 0.6 * e3)); P[..., 2] -= 9.5 - 3.8 * np.abs(t_) + 1.4 * j[0]; facets('trough', P, M['foil'], rnd, False)
    led = glow('deck.led', (1, 1, 1), 70)
    for x_ in np.arange(-232, 233, 14.5) + rnd.uniform(-1.6, 1.6, 33):
        y_ = float(belt(x_)); lamp(box('led', x_ - 1.8, x_ + 1.8, y_ - 1.4, y_ + 1.4, float(Z(x_, y_)) - 8.4, float(Z(x_, y_)) - 7.4, led, 0.2), 'ice0' if x_ < 0 else 'ice7')
    # under the unit: a closed floor with ribs, seen from the lower tray
    U = np.linspace(-248, 248, 200); W = np.linspace(0, 1, 14); u = np.repeat(U[:, None], 14, 1); w = np.repeat(W[None], 200, 0)
    yy = np.repeat((belt(U) - half(U) - 0.4)[:, None], 14, 1); front_ = Z(u, yy) - 9; grid('under', np.stack([u, yy + 1.5 * w, front_ + (FACE - front_) * w], -1), M['grain'], flip=False)
    for x_ in range(-225, 226, 25):
        y_ = float(belt(x_) - half(x_)); plate('rib', [(-(float(Z(x_, y_)) - 16), 0), (-(FACE + 1), 0), (-(FACE + 1), -5), (-(FACE + 30), -5), (-(float(Z(x_, y_)) - 18), -1.5)], -0.7, 0.7, M['grain'], 0.3).matrix_basis = Matrix.Translation((x_ * K, y_ * K, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    window(); tray(); lending()

def follow(name, line, sec, m, dz=0.0, base=Z):
    """a trim that runs on the hull along a closed line"""
    q = np.array(line, float); x, y = q[:, 0], q[:, 1]
    return sweep(name, np.stack([x, y, base(x, y) - 3 + dz], -1), sec, m, normal(x, y), close=True)
def dense(line, step=2.0):
    out = []
    for i, a in enumerate(line):
        b = line[(i + 1) % len(line)]; k = max(1, int(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k) for j in range(k)]
    return out
def window():
    """the window over the balls: a bright frame, a dark gasket, a pane set back in it"""
    x0, x1, y0, y1 = WIN
    follow('window frame', dense(ring(x0 - 1, x1 + 1, y0 - 1, y1 + 1, 10)), rpoly([(-3, 1.8, 0.3), (1.2, 2.0, 0.7), (1.8, 0.2, 0.8), (-0.6, -2.2, 0.6), (-6, -2.4, 0.3), (-6, 0, 0)], 4), M['chrome'])
    follow('gasket', dense(ring(x0 + 1.6, x1 - 1.6, y0 + 1.6, y1 - 1.6, 8)), rpoly([(0, 1.4, 0.3), (0, -1.1, 0.5), (-2.4, -1.1, 0.3), (-2.4, 1.4, 0)], 3), M['rubber'], -2.4)
    X = np.linspace(x0, x1, 40); Y = np.linspace(y0, y1, 14); x, y = np.meshgrid(X, Y, indexing='ij')
    with layer('front'): grid('DECK.pane', np.stack([x, y, Z(x, y) - 7.4], -1), M['clear'], solid=1.6, keep=(rr(x, y, x0, x1, y0, y1, 9)[:-1, :-1] < 1) & (rr(x, y, x0, x1, y0, y1, 9)[1:, 1:] < 1))

def tray():
    """inside the upper tray"""
    G = np.array(D['tray']['groove']); t = D['tray']; x0, x1 = t['x0'], t['x1']
    grid('tray floor', G, M['tray'], flip=True)
    xs = _wall[:, 0]; V = np.linspace(0, 1, 9)
    rise = np.minimum(t['top'], crest(xs) - 4)
    x = np.repeat(xs[:, None], 9, 1); fl = floor(xs)[:, None]; y = fl + (rise[:, None] - fl) * V[None]
    lim = Z(x, y) - 5.6; z = np.minimum(np.repeat(wall(xs)[:, None], 9, 1) + 0.8 * V[None] ** 2, lim)
    hole = (x > WIN[0] + 1) & (x < WIN[1] - 1) & (y > WIN[2] + 4) & (y < WIN[3] - 1); m_ = (hole[:-1, :-1] & hole[1:, 1:])
    grid('tray wall', np.stack([x, y, z], -1), M['tray'], keep=~m_)
    # the ledge between the wall and the rail
    c = np.linspace(0, 1, 5)[None]; zi = z[:, -1:]; zo = np.maximum(Z(xs, crest(xs) - 5)[:, None] - 13, zi + 0.2); yl = rise[:, None] + (crest(xs)[:, None] - 1.2 - rise[:, None]) * S(0, 0.25, c)
    grid('ledge', np.stack([np.repeat(xs[:, None], 5, 1), yl, zi + (zo - zi) * c], -1), M['gloss'])
    # a bright lip where the hand goes in, on the edge between the ledge and the wall
    e_ = np.stack([xs, rise + 0.5, zi[:, 0] + 1.0], -1)
    sweep('tray lip', e_, rpoly([(-1.7, -2.2, 0.3), (-1.7, 0.4, 0.8), (-0.6, 1.3, 0.8), (1.6, 1.0, 0.7), (2.4, -0.6, 0.4), (0, -1, 0.3)], 4), M['chrome'], (0, 0, 1))
    # the top right of the tray: one moulding with a seat for the key and a field for the notice
    X = np.linspace(x1 + 1, 248, 230); q = np.linspace(0, 1, 90); x = np.repeat(X[:, None], 90, 1); zo = Z(X, crest(X) - 5)[:, None] - 13; z = FACE + 1 + (zo - FACE - 1) * q[None]
    y = crest(x) - 1.6 - 1.2 * S(0.3, -0.5, rr(x, z, 98, 130, FACE + 24, FACE + 66, 4)) - 0.7 * S(0.3, -0.5, rr(x, z, 143, 229, FACE + 8, FACE + 32, 4)) - 0.8 * S(1.4, 0.6, np.abs(z - (zo - 6)))
    grid('shelf', np.stack([x, y, z], -1), M['gloss'], flip=True)
    for x_, z_ in ((92, FACE + 10), (238, FACE + 10)):
        with placed((x_, float(crest(x_)) - 1.6, z_), Matrix.Rotation(-math.pi / 2, 4, 'X')): bolt(0, 0, 0.1, 2.6)
    label('warn-button', 186, float(crest(147) + crest(225)) / 2 - 2.0, FACE + 20, 78, Matrix.Rotation(math.atan2(float(crest(225) - crest(147)), 78), 4, 'Z') @ Matrix.Rotation(-math.pi / 2, 4, 'X')); label('drain-label', 114, float(crest(114)) - 1.5, FACE + 17, 20, Matrix.Rotation(-math.pi / 2, 4, 'X'))
    box('stop', x1 - 1, x1 + 3, float(floor(x1)) - 2, t['top'] + 0.6, FACE, t['back'] + t['lane'] + 4, M['gloss'], 0.8)
    # the back wall with the mouth, its frame and what is moulded round it
    mo = D['mouth']['upper']; X = np.linspace(-250, 250, 420); Y = np.linspace(-340, FR['ice'], 90); x, y = np.meshgrid(X, Y, indexing='ij')
    s = rr(x, y, mo['x'] - mo['w'] / 2, mo['x'] + mo['w'] / 2, mo['y'] - mo['h'] / 2, mo['y'] + mo['h'] / 2, 4)
    h = 1.0 * S(9, 7.5, s) - 0.5 * S(1.2, 0.4, np.abs(y - (-256))) * (x > -160) - 0.5 * S(1.2, 0.4, np.abs(y - (-250))) * (x > -160)
    m_ = lambda q: (q[:-1, :-1] + q[1:, 1:]) / 2
    grid('tray back', np.stack([x, y, np.full_like(x, t['back'] - 1.2) + h], -1), M['tray'], keep=(m_(s) > 0.5))
    pocket(mo, t['back'])
    # the key that lets the balls down
    top = t['top']; box('purge seat', 102.6, 125.4, top - 6, top - 0.4, FACE + 28.6, FACE + 61.4, M['hole'], 0.2)
    with layer('move'), made() as k:
        box('p', 104, 124, top, top + 5, FACE + 30, FACE + 60, M['gloss'], 1.8)
        for i in range(5): box('p', 106.5, 121.5, top + 4, top + 5.7, FACE + 36 + i * 4, FACE + 37.6 + i * 4, M['gloss'], 0.5)
    fuse('DECK.purge', k.new, (114, top + 5, FACE + 45))

def label(name, x, y, z, w=None, turn=None, tint=None):
    """a print by its own size (art/sizes.json), its middle at (x, y, z)"""
    f = f'{ROOT}/tools/blender/art/sizes.json'
    if not os.path.exists(f) or not os.path.exists(f'{ROOT}/tools/blender/art/{name}.png'): return
    a, b = json.load(open(f))[name]; k = (w or a) / a / 2
    o = decal(name, -a * k, a * k, -b * k, b * k, 0); o.matrix_basis = Matrix.Translation((x * K, y * K, z * K)) @ (turn or Matrix()).to_4x4(); return o
def bright(o):
    if o: b = o.data.materials[0].node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (1, 1, 1, 1); b.inputs['Emission Strength'].default_value = 0.12
def pocket(mo, z):
    """a mouth balls are paid through: bright frame, dark throat with its flap"""
    x0, x1, y0, y1 = mo['x'] - mo['w'] / 2, mo['x'] + mo['w'] / 2, mo['y'] - mo['h'] / 2, mo['y'] + mo['h'] / 2
    q = np.array(dense(ring(x0 - 0.6, x1 + 0.6, y0 - 0.6, y1 + 0.6, 4.5)))
    sweep('mouth frame', np.stack([q[:, 0], q[:, 1], np.full(len(q), z)], -1), rpoly([(-2, 2.0, 0), (0.8, 2.2, 0.6), (1.5, 0.8, 0.6), (0.4, -1, 0.6), (-9, -1.2, 0)], 4), M['chrome'], (0, 0, 1), close=True)
    for a, b, c, d in ((x0, x0 + 0.8, y0, y1), (x1 - 0.8, x1, y0, y1), (x0, x1, y0, y0 + 0.8), (x0, x1, y1 - 0.8, y1)): box('throat', a - 0.7, b + 0.7, c - 0.7, d + 0.7, z - 40, z - 2, M['grain'], 0.2)
    box('throat end', x0 - 1, x1 + 1, y0 - 1, y1 + 1, z - 41, z - 40, M['hole'], 0)
    box('flap', x0 + 1.4, x1 - 1.4, y0 + 5, y1 - 0.8, z - 19, z - 17.6, M['zinc'], 0.4)

def lending():
    """a pocket whose face lies in the leaning plane, under smoked resin: figures, two keys with their lamps"""
    x0, x1, y0, y1 = PAN; b, c = D['planes'][2][1], D['planes'][2][2]; zero = D['planes'][2][0]
    P = lambda x, y: zero + b * np.asarray(x) + c * np.asarray(y)
    q = np.array(dense(ring(x0, x1, y0, y1, 7.6), 1.5))
    # walls from the hull down to the panel, a bright line round the edge
    lip = Z(q[:, 0], q[:, 1]) - 3 + skin(q[:, 0], q[:, 1]); inn = np.array(dense(ring(x0, x1, y0, y1, 7.6), 1.5)); ctr = np.array([(x0 + x1) / 2, (y0 + y1) / 2]); inn = inn + (ctr - inn) / np.linalg.norm(ctr - inn, axis=1)[:, None] * 1.6
    low = P(inn[:, 0], inn[:, 1]) - 3.2
    V = np.stack([np.stack([q[:, 0] + (inn[:, 0] - q[:, 0]) * t, q[:, 1] + (inn[:, 1] - q[:, 1]) * t, np.maximum(lip, low + 1.2) * (1 - t) + low * t + d], -1) for t, d in ((-0.35, -0.4), (-0.1, 0.35), (0.25, 0.3), (0.45, -0.3), (1, 0), (1.6, 0))], 1)
    grid('panel wall', V, M['gloss'], cu=True, flip=False)
    with placed((0, 0, zero), shear=(b, c)):
        box('panel', x0 + 1, x1 - 1, y0 + 1, y1 - 1, -14, -9, M['grain'], 0.4)
        plate('cover', ring(x0 + 1.9, x1 - 1.9, y0 + 1.9, y1 - 1.9, 6), -5.4, -2.4, M['smoke'], 0.5, holes=[ring(x - 13, x + 13, -305.5 + 0.4, -285.9, 3)[::-1] for x in (170, 202)])
        box('figures back', 107, 147, -303, -283, -9, -7.7, M['hole'], 0.1)
        plate('print bed', ring(x0 + 2, x1 - 2, y0 + 2, y1 - 2, 5), -7.4, -5.8, M['gloss'], 0.1, holes=[ring(107.6, 146.4, -302.4, -283.6, 1)[::-1]] + [ring(x - 13, x + 13, -305.4, -285.6, 3)[::-1] for x in (170, 202)])
        bright(label('balance-label', 127, -278.6, -5.7, 13))
        for x in (170, 202):
            plate('key ring', ring(x - 13.6, x + 13.6, -306, -285, 3.6), -3.2, -1.2, M['chrome'], 0.5, holes=[ring(x - 12.5, x + 12.5, -304.4, -286.6, 2.8)[::-1]])
            bright(label(['lend-label', 'return-label'][x > 180], x, -279.4, -5.7, 13))
            box('key well', x - 13, x + 13, -305.3, -285.7, -7.5, -5.5, M['hole'], 0.2)
    with layer('move'):
        for i, x in enumerate((170, 202)):
            with made() as k, placed((0, 0, zero), shear=(b, c)):
                plate('k', ring(x - 12, x + 12, -304, -287, 2.6), -4, 4.4, M['milk'], 1.1, res=5)
                plate('k', ring(x - 9, x + 9, -296.6, -294.4, 1.05), 4.1, 4.62, M['chrome'], 0.15)
            fuse(['DECK.lend', 'DECK.back'][i], k.new, (x, -295.5, float(P(x, -295.5)) + 4.5))
        with made() as k, placed((127, -293, float(P(127, -293)) - 7.3), shear=(b, c)):
            red = glow('deck.figure', (1, 0.05, 0.02), 5)
            for i, d in enumerate('  5'): digit(d, -12.4 + i * 12.4, 0, red)
        if k.new: fuse('DECK.card', k.new, (127, -293, float(P(127, -293)) - 7.3), group='hall')
def digit(d, x, y, m):
    on = {'0': 'abcdef', '5': 'afgcd', ' ': ''}[d]; w, h, t = 3.1, 5.2, 0.62
    at = {'a': (0, h, 1), 'd': (0, -h, 1), 'g': (0, 0, 1), 'f': (-w, h / 2, 0), 'b': (w, h / 2, 0), 'e': (-w, -h / 2, 0), 'c': (w, -h / 2, 0)}
    for s in on:
        a, b, flat = at[s]; l_ = (w if flat else h / 2) - 0.35; q = [(-l_, 0), (-l_ + t, t), (l_ - t, t), (l_, 0), (l_ - t, -t), (-l_ + t, -t)]
        if not flat: q = [(-v, u) for u, v in q]
        plate('d', [(x + a + u + 0.12 * (b + v), y + b + v) for u, v in q], 0, 0.12, m, 0.02)

# ---------------------------------------------------------------- the wheel
def wheel():
    at = (BX, BY, float(plane(BX, BY)) - 1); R = Matrix.Rotation(-math.atan(LEAN), 4, 'X')
    with placed(at, R):
        lathe('seat', [(63.4, -18), (63.4, -0.6), (62.8, 0.8), (61.4, 1.3), (60, 0.8), (59.4, -0.6), (59.2, -9)][::-1], M['chrome'], n=160)
        A = np.linspace(0, 2 * math.pi, 41)[:-1]; R_ = np.array([50.5, 53.4, 56.4, 59.4]); rnd = np.random.default_rng(9); j = rnd.uniform(-1, 1, (3, 40, 4)); a_, r_ = np.meshgrid(A, R_, indexing='ij'); a2 = a_ + j[0] * 0.05; r2 = r_ + j[1] * 1.0 * np.array([0, 1, 1, 0])
        ringed = lambda a, r, h: np.stack([r * np.cos(a), r * np.sin(a), h], -1)
        for nm, m_, P in (('ice collar', 'ice', ringed(a2, r2, np.array([2.6, 3.4, 1.8, 0.2]) + 1.7 * j[2])), ('ice collar back', 'ice', ringed(a_, r2, -4.5 + 1.6 * j[1])), ('collar foil', 'foil', ringed(a_, r_, -9 + 1.5 * j[2]))):
            P = np.concatenate([P, P[:1]]); facets(nm, P, M[m_], rnd, nm != 'ice collar back')
        led = glow('deck.led2', (1, 1, 1), 60)
        for i in range(20): a = (i + 0.5) * math.pi / 10; o = lamp(box('led', 53.6, 57, -1.5, 1.5, -8, -7, led, 0.2), 'ice0' if math.cos(a) < 0 else 'ice7'); o.matrix_basis = Matrix.Rotation(a, 4, 'Z') @ o.matrix_basis
        # the rim: bright, grooved, with a satin band that carries the pins
        lathe('rim', [(38.6, 1), (38.9, 9), (39.6, 11.2), (41, 12.6), (42.2, 13), (43.0, 12.8), (43.2, 12.2), (43.8, 12.1), (44.2, 12.8), (45.2, 13.9), (47, 14), (48.6, 13), (49.7, 11), (50.2, 8.5), (50.0, 5.5), (49.2, 3), (48.9, 2.2), (49.6, 1.6), (49.6, 0)][::-1], M['chrome'], n=160)
        for i in range(72):  # a scale of fine notches on the inner slope, long every ninth
            a = i * math.pi / 36; l_ = 1.5 if i % 9 else 2.6; o = box('notch', 40.0, 40.0 + l_, -0.16, 0.16, 12.2, 13.25, M['hole'], 0); o.matrix_basis = Matrix.Rotation(a, 4, 'Z') @ o.matrix_basis
        for i in range(8):
            a = i * math.pi / 4; pin(a)
            b = a + math.pi / 8; lathe('stud', [(2.3, -0.4), (2.3, 0.3), (2.0, 0.6), (1.75, 0.55), (1.7, 0.2), (1.2, 0.75), (0.001, 1.0)][::1], M['satin'], (46.7 * math.cos(b), 46.7 * math.sin(b), 13.7), 24)
        lathe('gasket', [(39.6, -1), (39.6, 7.5), (39.2, 8.6), (38.7, 8.8), (38.7, -1)][::-1], M['rubber'], n=96)
        # under the lens: a white cup, a board with lamps
        lathe('cup', [(37.6, 5.5), (36.8, 5.5), (27, -10), (0.001, -10)], M['white'], n=72)
        g = glow('deck.lens', (1, 1, 1), 48)
        for k, r in ((5, 8), (13, 21)):
            for i in range(k): a = 2 * math.pi * i / k + 0.2; lamp(box('led', r * math.cos(a) - 1.7, r * math.cos(a) + 1.7, r * math.sin(a) - 1.7, r * math.sin(a) + 1.7, -10, -9, g, 0.2), 'lens')
    with layer('move'), made() as k, placed(at, R): lens()
    n = Matrix.Translation([c * K for c in at]) @ R @ Matrix.Translation((0, 0, 5 * K))
    fuse('DECK.button', k.new, [c / K for c in n.translation], R.to_3x3())
def pin(a):
    """a belaying pin in its ferrule"""
    q = [(5.2, -2.5), (5.2, 0.6), (4.7, 1.2), (3.4, 1.4), (3.0, 1.9), (3.0, 2.8), (3.7, 3.3), (3.7, 4.0), (2.9, 4.6), (2.5, 5.6), (2.8, 7.2), (3.6, 9.6), (4.2, 12), (4.35, 13.8), (4.0, 15.6), (3.0, 17), (1.5, 17.7), (0.001, 17.9)]
    fine = []
    for (r0, h0), (r1, h1) in zip(q, q[1:]): fine += [(r0, h0), (r0 * 0.75 + r1 * 0.25, h0 * 0.75 + h1 * 0.25), (r0 * 0.25 + r1 * 0.75, h0 * 0.25 + h1 * 0.75)]
    o = lathe('pin', q[:1] + [f for i, f in enumerate(fine) if i % 3] + q[-1:], M['chrome'], n=40); o.matrix_basis = Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((48.6 * K, 0, 7.6 * K)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
def lens():
    """a signal lamp's lens: smooth outside, stepped inside, over a grid of ribs"""
    z0 = 5; N = 28; top = [(38.4 * math.sin(t), 2 + 20 * math.cos(t)) for t in np.linspace(math.pi / 2, 0, N)]; top[-1] = (0.001, 22)
    inner = []
    for i in range(11):
        r0 = 36 - i * 3.2; r1 = max(r0 - 3.2, 0.3); h = lambda r: 17.0 * math.sqrt(max(0, 1 - (r / 38.4) ** 2)) - 0.4
        inner += [(r0, h(r0) - 0.2), (r1 + 0.25, h(r0) + 0.9 + 0.12 * i)]
    prof = [(38.4, -3)] + [(r, h) for r, h in top]
    lathe('b', prof, M['orange'], (0, 0, z0), 96)
    ins = [(36.6, -3), (36.6, -1)] + inner + [(0.001, inner[-1][1])]
    A = np.linspace(0, 2 * math.pi, 145)[:-1]; rib = np.tile([0, 0.7], 72); fade = [0 if r < 9 or h < 0 else 1 for r, h in ins]
    grid('b', [[(r * math.cos(a), r * math.sin(a), h - q * f) for (r, h), f in zip(ins, fade)] for a, q in zip(A, rib)], M['orange'], cu=True, flip=True, at=(0, 0, z0), smooth=False)
    lathe('b', [(38.4, -3), (36.6, -3)], M['orange'], (0, 0, z0), 128)

# ---------------------------------------------------------------- the lower tray
def bowl_line(step=2.0):
    P = [tuple(p) for p in BOWL['path']]; r = [0, 14, 14, 26, 26, 14, 14, 0]; q = []
    for i, p in enumerate(P): q.append((*p, r[i]))
    line = rpoly(q, 10)[:]; out = []
    for a, b in zip(line, line[1:]):
        k = max(1, int(math.dist(a, b) / step)); out += [(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k) for j in range(k)]
    return np.array(out + [line[-1]])
def lower():
    Y0 = BOWL['lip']; L = bowl_line(); T = np.gradient(L, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N = np.stack([-T[:, 1], T[:, 0]], -1)  # outward
    mid = np.array([0, 60]); N *= np.sign(((L - mid) * N).sum(1))[:, None]
    ends = 33 * S(0, 1, np.clip((np.interp(np.arange(len(L)), np.arange(len(L)), np.where((L[:, 0] < -238) | (L[:, 0] > 126), 1, 0)) * (118 - L[:, 1]) / 60), 0, 1)); h = Y0 + ends
    n = len(L); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))])
    def ring_(o, y): return np.stack([L[:, 0] + N[:, 0] * o, np.broadcast_to(y, n), L[:, 1] + N[:, 1] * o], -1)
    # inner wall, silver lip, bead, hull going under
    lo = float(FR['lower'][0])
    grid('bowl wall', np.stack([ring_(-6 - 2.5 * (1 - t) ** 2, (lo + 9) * (1 - t) + (h - 2) * t) for t in np.linspace(0, 1, 7)], 1), M['tray'], flip=False)
    out = np.stack([N[:, 0], np.zeros(n), N[:, 1]], -1)
    cap_ = rpoly([(-5.2, -3, 0.4), (-5.2, 2.0, 1.4), (-2.6, 3.4, 1.6), (3.6, 3.0, 1.0), (6.0, 0.8, 0.7), (5.4, -0.6, 0.5), (1, -1.2, 0.4), (-1, -3, 0.4)], 5)
    sweep('lip', ring_(-1.6, h - 3.4), cap_, M['silver'], out)
    sweep('lip under', ring_(-1.6, h - 16.2), rpoly([(-1, 1.6, 0.3), (2.6, 1.4, 0.3), (5.6, 0.6, 0.6), (5.8, -0.8, 0.7), (3.0, -2.6, 0.7), (-1, -2.8, 0.3)], 4), M['silver'], out)
    # the rim itself is a light pipe: a round front with cross ribs behind it, lamps in a white trough
    a_ = np.linspace(-1, 1, 13); f_ = np.linspace(0, s[-1], int(s[-1] / 0.9)); at_ = lambda o, y: np.stack([np.interp(f_, s, L[:, 0] + N[:, 0] * o), np.interp(f_, s, h) + y, np.interp(f_, s, L[:, 1] + N[:, 1] * o)], -1)
    grid('pipe', np.stack([at_(3.6 - 2.2 * abs(t) ** 2.4, -9.8 + 5.4 * t) for t in a_], 1), M['frost'], flip=True)
    rib = 0.55 * np.abs(np.sin(np.arange(len(f_)) * math.pi / 4))
    back_ = lambda t: at_(0, -9.8 + 5.4 * t) + np.stack([np.interp(f_, s, N[:, 0]), 0 * f_, np.interp(f_, s, N[:, 1])], -1) * (0.6 - rib)[:, None]
    grid('pipe back', np.stack([back_(t) for t in np.linspace(-1, 1, 3)], 1), M['clear'], smooth=False)
    grid('pipe trough', np.stack([at_(o_, -9.8 + 5.6 * t) for t, o_ in ((-1, 0.5), (-0.9, -5), (0.9, -5), (1, 0.5))], 1), M['white'], flip=True)
    led = glow('deck.led3', (1, 1, 1), 20); mids = np.arange(9, s[-1] - 5, 10.6); p_ = at_(-4.2, -9.8)
    for m_ in mids:
        x_, y_, z_ = (np.interp(m_, f_, p_[:, i]) for i in range(3)); lamp(box('led', x_ - 1.5, x_ + 1.5, y_ - 1.4, y_ + 1.4, z_ - 0.8, z_ + 0.8, led, 0.2), 'ice0' if x_ < 0 else 'ice7')
    V = np.linspace(0, 1, 26); depth = h - 18.6 - (lo - 1.5)
    o = np.stack([0.6 + 0.8 * S(0.0, 0.2, v) - 13 * S(0.35, 1.0, v) ** 1.3 for v in V])
    # seams of the plating
    q = np.stack([ring_(o[i], h - 18.6 - depth * v) for i, v in enumerate(V)], 1)
    grid('apron', q, M['navy'], flip=True, solid=2)
    # bottom, floor falling to the drain
    A = np.linspace(0, 2 * math.pi, 161)[:-1]; inn = ring_(-6, 0)[:, [0, 2]]
    def reach(a):
        d = np.array([math.cos(a), math.sin(a)]); best = (FACE - DR['z']) / d[1] if d[1] < -1e-6 else 1e3; p = inn - [DR['x'], DR['z']]
        for a_, b_ in zip(p, p[1:]):
            e = b_ - a_; det = d[0] * e[1] - d[1] * e[0]
            if abs(det) > 1e-9:
                t = (a_[0] * e[1] - a_[1] * e[0]) / det; u = (a_[0] * d[1] - a_[1] * d[0]) / det
                if t > 0 and -1e-6 <= u <= 1 + 1e-6: best = min(best, t)
        return best
    far = np.array([reach(a) for a in A]); fz = lambda x, z: FR['lower'][0] + 10 + 0.045 * np.maximum(0, np.hypot(x - DR['x'], z - DR['z']) - DR['r'])
    t = np.linspace(0, 1, 26)[None]; r = DR['r'] + (far[:, None] - DR['r']) * t; x = DR['x'] + r * np.cos(A)[:, None]; z = DR['z'] + r * np.sin(A)[:, None]
    grid('bowl floor', np.stack([x, fz(x, z), z], -1), M['tray'], cu=True, flip=True)
    c = lathe('collar', [(DR['r'] - 1.2, -11), (DR['r'] - 1.2, -0.6), (DR['r'] - 0.4, 0.3), (DR['r'] + 1.2, 0.5), (DR['r'] + 3, 0.1), (DR['r'] + 3.6, -0.8)][::-1], M['chrome'], (0, 0, 0), 72); c.matrix_basis = Matrix.Translation((DR['x'] * K, (lo + 10) * K, DR['z'] * K)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')
    with layer('move'), made() as k:
        o = lathe('l', [(0.001, 0), (4, 0), (4.4, 0.6), (5.4, 0.6), (5.8, 0), (13.4, 0), (14.4, -0.7), (14.4, -2.4)][::-1], M['gloss'], n=48); o.matrix_basis = Matrix.Translation((DR['x'] * K, (lo + 6) * K, DR['z'] * K)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')
    fuse('DECK.lid', k.new, (DR['x'], lo + 5, DR['z']))
    box('under bowl', BOWL['x0'] + 8, BOWL['x1'] - 8, lo - 1, lo + 0.5, FACE, 90, M['grain'], 0.4)
    # the back with the mouth and a deep relief
    X = np.linspace(BOWL['x0'] - 2, BOWL['x1'] + 4, 380); Y = np.linspace(lo, -336, 84); x, y = np.meshgrid(X, Y, indexing='ij'); mo = D['mouth']['lower']
    s_ = rr(x, y, mo['x'] - mo['w'] / 2, mo['x'] + mo['w'] / 2, mo['y'] - mo['h'] / 2, mo['y'] + mo['h'] / 2, 8); h_ = 1.6 * S(9, 7.8, s_)
    for x0, x1, c in ((-238, -100, 0), (-12, 126, 1)):
        f = rr(x, y, x0, x1, -396, -343, 6); g = 1e9
        for ax, ay, az in ((0.10, 0.05, 2.2), (-0.12, 0.07, 1.6), (0.02, -0.16, 1.8), (0.16, -0.08, 3.4), (-0.05, 0.2, 3.0)): g = np.minimum(g, az + (x - (x0 + x1) / 2 + 24 * c) * ax * 0.6 + (y + 368) * ay * 1.4)
        h_ = h_ + S(0, -2.0, f) * np.clip(g, -2.4, 6)
    m_ = lambda q: (q[:-1, :-1] + q[1:, 1:]) / 2
    grid('bowl back', np.stack([x, y, FACE + 1.4 + h_], -1), M['gloss'], keep=m_(s_) > 0.6); pocket(mo, FACE + 3)
    label('warn-tray', -168, -350.6, FACE + 7.6, 54)
    for x_ in (-236, -98, -14, 125): bolt(x_, -341.5, FACE + 1.9, 2.1)
    keel()
    # the slide that opens the drain, in its slot
    zs = float(plane(0, FR['lower'][1])) + 5; sx, sy = DR['x'] - 14, lo + 18
    plate('slot', ring(DR['x'] - 34, DR['x'] + 34, lo + 11, lo + 25, 5), zs - 6, zs + 2.8, M['gloss'], 0.9, holes=[ring(DR['x'] - 31, DR['x'] + 31, lo + 13, lo + 23, 3.6)[::-1]]); box('slot floor', DR['x'] - 32, DR['x'] + 32, lo + 12, lo + 24, zs - 5, zs - 0.5, M['hole'], 0.2)
    with layer('move'), made() as k:
        plate('s', ring(sx - 16, sx + 16, sy - 4.5, sy + 4.5, 2.6), zs - 0.4, zs + 5.6, M['silver'], 1.0)
        for i in range(6): plate('s', ring(sx - 8.6 + i * 3 - 0.55, sx - 8.6 + i * 3 + 0.55, sy - 3, sy + 3, 0.5), zs + 5.2, zs + 6.3, M['silver'], 0.35)
    fuse('DECK.slide', k.new, (sx, sy, zs + 3))
def keel():
    """the bow that carries the wheel down to the lip of the lower tray"""
    u = np.linspace(-1, 1, 61); v = np.linspace(0, 1, 60); lo_ = -400.0
    v_, k = np.meshgrid(v, u, indexing='ij'); w = 8 + 24 * v_ ** 2.4; x = k * w; top = BY - np.sqrt(63.6 ** 2 - x ** 2); y = lo_ + (top - lo_) * v_
    zc = plane(0, y) + 8.5 - 9 * S(-388, -402, y); f = np.abs(k)
    z = zc - 15 * f ** 1.25 - 1.6 * S(0.5, 0.56, f) * S(0.95, 0.8, v_) * S(0.0, 0.1, v_) - 6 * S(0.86, 1, f) ** 2
    P = np.stack([x, y, z], -1); q = (f[:-1, :-1] + f[1:, 1:]) / 2; inlay = (q < 0.53) & (v_[1:, 1:] < 0.93)
    grid('keel', P, M['silver'], flip=True, solid=3, keep=~inlay); grid('keel', P, M['navy'], flip=True, solid=3, keep=inlay)
    P = np.stack([np.zeros(60), y[:, 30], zc[:, 30] + 0.1], -1)[4:-2]; sweep('stem', P, [(2.0 * math.cos(t), 2.0 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 17)[:-1]], M['chrome'], (0, 0.3, 1), size=0.7 + 0.5 * np.linspace(0, 1, len(P)))

# ---------------------------------------------------------------- the handle
def handle():
    # the bay it stands in
    X = np.linspace(BOWL['x1'] + 3, 257, 150); Y = np.linspace(FOOT, -330, 100); x, y = np.meshgrid(X, Y, indexing='ij'); r = np.hypot(x - HX, y - HY)
    e = rr(x, y, BOWL['x1'] + 3, 257, FOOT + 1, -300, 6)
    z = FACE + 23 - 22 * S(66, 52, r) ** 0.8 + 5 * S(222, 238, x) * S(-380, -345, y) - 1.0 * S(1.2, 0.4, np.abs(r - 68)) - 5 * S(-4, 0, e) ** 2
    grid('bay', np.stack([x, y, z], -1), M['silver'], solid=2)
    lathe('flange', [(50.5, -3), (50.5, 4), (50, 5), (48.9, 5.4), (47.4, 5.4), (46.9, 6), (46.7, 7.4), (46, 8), (0.001, 8)][::-1], M['gloss'], (HX, HY, FACE), 96)
    for i in range(4): a = (i + 0.5) * math.pi / 2; bolt(HX + 42.2 * math.cos(a), HY + 42.2 * math.sin(a), FACE + 8, 1.9)
    label('handle-scale', HX, HY, FACE + 8.12, 97)
    at = (HX - 4, HY, FACE + 4); R = Matrix.Rotation(0.18, 4, 'Y')
    with placed(at, R):
        # neck: a rounded square at the foot, a waist, a collar
        A = np.linspace(0, 2 * math.pi, 129)[:-1]; prof = [(38, 0), (37.6, 4), (37.2, 5), (36.8, 7), (35.4, 14), (33.8, 22), (33.2, 29), (34.6, 36), (37, 42), (38.4, 45), (38.6, 46.4), (38.2, 47), (37.4, 47), (37.4, 48.4), (38, 48.6), (38, 50), (30, 50)]
        q = [prof[0]]
        for a, b in zip(prof, prof[1:]): q += [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in (0.33, 0.67, 1)]
        V = np.array([[(r_ * (1 + 0.05 * S(34, 6, h) * (np.abs(np.cos(2 * a)) ** 3) - 0.03 * S(6, 16, h) * S(44, 30, h) * abs(math.cos(4 * a)) ** 4) * math.cos(a), r_ * (1 + 0.05 * S(34, 6, h) * (np.abs(np.cos(2 * a)) ** 3) - 0.03 * S(6, 16, h) * S(44, 30, h) * abs(math.cos(4 * a)) ** 4) * math.sin(a), h) for r_, h in q] for a in A], float)
        grid('HANDLE.neck', V, M['gloss'], cu=True)
        lathe('hood', [(37.2, 57), (37.2, 62), (36.4, 64.4), (35.6, 65), (35, 64.6), (34.4, 58), (20, 58)][::-1], M['gloss'], n=96)
        dome()
    with layer('move'):
        with made() as k, placed(at, R):
            with placed((-37, -21, 38), Matrix.Rotation(0.5, 4, 'Z')):
                plate('s', ring(-4.5, 4.5, -10, 10, 4), -6, 6, M['gloss'], 1.6, res=5)
                for i in range(4): plate('s', ring(-2.6, 2.6, -5 + i * 3.2 - 0.5, -5 + i * 3.2 + 0.5, 0.5), 5.5, 6.6, M['gloss'], 0.3)
        w = Matrix.Translation(at) @ R; p = lambda v: tuple(w @ Vector(v)); fuse('HANDLE.stop', k.new, p((-36, -20, 38)), R.to_3x3())
        with made() as k, placed(at, R), placed((0, 0, 51)): turning()
        fuse('HANDLE', k.new, p((0, 0, 51)), R.to_3x3())
def turning():
    """a thin plated shell round the cap; three hooked lugs, its back edge cut in waves"""
    A = np.linspace(0, 2 * math.pi, 361)[:-1]
    def lug(a):
        s = 0
        for c in (96, 214, 332):
            d = (math.degrees(a) - c + 180) % 360 - 180; s = max(s, float(S(-9, 0, d) * S(44, 0, d) ** 1.15))
        return s
    def pet(a): return max(float(S(46, 0, abs((math.degrees(a) - c + 180) % 360 - 180 - 10))) for c in (96, 214, 332))
    out = []
    for a in A:
        g, p = lug(a), pet(a); b = -1 - 7.5 * p  # where its back edge is
        o = [(36.6, b + 1.2), (37.8, b), (38.8, b + 0.6), (39.2, b + 2)] + [(39.2 + (9.4 * g) * math.sin(math.pi * t) ** 0.75 + 0.9 * t, b + 2 + (15.5 - b) * t) for t in np.linspace(0.06, 0.94, 14)] + [(40.0, 17.8), (39.8, 19.2), (38.9, 20.2), (37.8, 20.5), (36.8, 20.1), (36.4, 19), (36.2, 14), (36.2, b + 3)]
        out.append([(r * math.cos(a), r * math.sin(a), h) for r, h in o])
    grid('h', out, M['chrome'], cu=True, cv=True)
def dome():
    """a deep clear cap, fluted inside; under it a compass rose over a dark dial"""
    z0 = 62; R0, H = 34.2, 25
    prof = [(R0, -3), (R0, 0)] + [(R0 * math.cos(t) ** 0.94, H * math.sin(t)) for t in np.linspace(0.05, math.pi / 2, 30)]; prof[-1] = (0.001, H)
    lathe('HANDLE.cap', prof, M['clear'], (0, 0, z0), 128)
    lathe('cap foot', [(R0 - 2.6, 0), (R0, -3)][::-1], M['clear'], (0, 0, z0), 128)
    A = np.linspace(0, 2 * math.pi, 577)[:-1]; T = np.linspace(0, math.pi / 2 - 0.02, 26)
    fl = lambda a, t: 0.9 * abs(math.sin(24 * a)) ** 0.7 * S(1.2, 0.3, t)
    V = [[((R0 - 2.6 - fl(a, t)) * math.cos(t) ** 0.94 * math.cos(a), (R0 - 2.6 - fl(a, t)) * math.cos(t) ** 0.94 * math.sin(a), (H - 2.6) * math.sin(t)) for t in T] for a in A]
    grid('cap inside', V, M['clear'], cu=True, flip=True, at=(0, 0, z0))
    with placed((0, 0, z0 - 3)):
        lathe('dial', [(0.001, 0), (27, 0), (30, 2.4), (31, 2.6), (31.4, 2)][::-1], M['gloss'], n=96)
        label('handle-cap', 0, 0, 0.12, 48)
        lathe('dial ring', [(26.8, 0), (26.8, 0.9), (26, 1.3), (25.2, 0.9), (25.2, 0)], M['chrome'], n=96)
        lathe('dial slope', [(24.6, 0.3), (25.4, 0.9), (30.2, 4.6), (31.2, 4.8), (31.6, 4.0)][::-1], M['satin'], n=96)
        for i in range(48):
            o = box('tick', 26.2, 29.4 if i % 4 else 30.0, -0.22 - 0.2 * (i % 4 == 0), 0.22 + 0.2 * (i % 4 == 0), 0, 0.3, M['hole'], 0); o.matrix_basis = Matrix.Rotation(i * math.pi / 24, 4, 'Z') @ Matrix.Translation((27.8 * K, 0, 2.85 * K)) @ Matrix.Rotation(-0.655, 4, 'Y') @ Matrix.Translation((-27.8 * K, 0, 0)) @ o.matrix_basis
        star(17, 4.6, 5.5, M['foil'], math.pi / 4, 4, 1); star(22, 5.2, 9, M['foil'], 0, 4, 1.4)
        star(22.8, 6.0, 13, M['iceblue'], 0, 4, 1.8)
        lathe('hub', [(3.0, 9), (3.0, 14.6), (2.5, 15.8), (1.2, 16.6), (0.001, 16.8)], M['orange'], n=32); lathe('hub seat', [(4.0, 8), (4.0, 13.4), (3.5, 14), (3.0, 13.6)], M['chrome'], n=32)
def star(r1, r0, h, m, turn, k, z=0):
    """points with a ridge, standing on a low skirt"""
    n = 2 * k; P = [((r1 if i % 2 == 0 else r0) * math.sin(math.pi * i / k + turn), (r1 if i % 2 == 0 else r0) * math.cos(math.pi * i / k + turn)) for i in range(n)]
    V = [(x, y, z + 0.6) for x, y in P] + [(x, y, z) for x, y in P] + [(0, 0, z + h)]
    F = [(n * 2, (i + 1) % n, i) for i in range(n)]; o = mesh('rose', V, F, m, smooth=False); b = o.modifiers.new('b', 'BEVEL'); b.width = 0.02; b.segments = 2; b.limit_method = 'ANGLE'
    mesh('rose', V, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], m, smooth=False)

# ---------------------------------------------------------------- the foot
def foot():
    X = np.linspace(-258, 258, 420); Y = np.linspace(BOT + 1, FOOT - 1, 96); x, y = np.meshgrid(X, Y, indexing='ij')
    e = rr(x, y, -258, 258, BOT + 1, FOOT - 1, 5); z = FACE + 2 - 4 * S(-3, 0, e) ** 2
    f = rr(x, y, -232, 232, BOT + 11, FOOT - 11, 12); z = z - 1.8 * S(0, -2.4, f)
    # soundings of a chart: low terraces round an unseen shoal
    d = 26 * np.sin(x / 61 + 0.6) + 17 * np.sin(y / 17 + x / 90) + 13 * np.sin(x / 27 - y / 23) + 0.35 * np.abs(x); lev = d / 9; st = np.floor(lev) + S(0.0, 0.22, lev % 1)
    z = z + 0.55 * st * 0.4 * S(-6, -12, f)
    grid('foot', np.stack([x, y, z], -1), M['grain'], solid=2)
    for sx in (-1, 1):
        for yy in (BOT + 13, FOOT - 14): bolt(sx * 245, yy, FACE + 2.0, 3.1)
    label('sticker-serial', 196, BOT + 21, FACE + 1.2, 40); label('sticker-check', 163, BOT + 21, FACE + 1.2, 11)
    box('foot shelf', -257, 257, FOOT - 2, FOOT + 1.5, -6, FACE + 1.5, M['grain'], 0.6)
def cheeks():
    """the sides of the door carried down beside the trays, with a hard edge down their middle"""
    y = np.linspace(-237.5, FOOT + 1.5, 70); deep = 16 + 22 * S(-240, -290, y) - 14 * S(-345, -405, y)
    for s in (-1, 1):
        P = np.stack([np.full(70, s * 251.0), y, FACE + deep], -1)
        q = np.stack([np.array(rpoly([(-d - 4, 7.6, 0.2), (-4, 7.6, 0.8), (-0.5, 5.4, 0.8), (1.6, 0.4, 0.7), (-3.5, -6.6, 0.8), (-9, -7.2, 0.6), (-d - 4, -7.2, 0.2)], 4)) for d in deep])
        q[..., 1] *= s; sweep('cheek', P, q, M['silver'], (0, 0, 1), flip=s < 0)
def door():
    """the lower half of the door behind it all"""
    box('door', -259, 259, FOOT + 1, FR['ice'] + 1, FACE - 12, FACE - 2.5, M['grain'], 1.0)

def balls():
    """a handful in either tray, to judge the picture with: the game draws its own"""
    r = 5.5; pts = []
    def drop(pick, fl, n, lim):
        for _ in range(n):
            best = None
            for _ in range(60):
                x, z = pick(); y = fl(x, z) + r
                for p in pts:
                    d = (p[0] - x) ** 2 + (p[2] - z) ** 2
                    if d < 4 * r * r: y = max(y, p[1] + math.sqrt(4 * r * r - d))
                if best is None or y < best[1]: best = (x, y, z)
            if best[1] < lim: pts.append(best)
    G = np.array(D['tray']['groove']); fl = lambda x, z: float(floor(x)) + 2.2 * max(0, 1 - 6 * (wall(x) + 2 - z) / (wall(x) + 2 - 37))
    def up(): x = random.uniform(-215, 76); return x, random.uniform(37 + r, max(37 + r + 0.05, float(wall(x)) - r))
    for i in range(12): pts.append((78 - i * 11.05, fl(78 - i * 11.05, 43) + r, 43.0))
    drop(up, fl, 95, -278); n = len(pts)
    low = lambda x, z: FR['lower'][0] + 10 + 0.045 * max(0, math.hypot(x - DR['x'], z - DR['z']) - DR['r'])
    drop(lambda: (random.uniform(-190, 60), random.uniform(42, 112)), low, 26, -385)
    s = lathe('ball', [(max(0.001, r * math.sin(math.pi * i / 24)), -r * math.cos(math.pi * i / 24)) for i in range(25)], M['ball'], pts[0], 40)
    for p in pts[1:]: o = bpy.data.objects.new('DECK.balls', s.data); bpy.context.collection.objects.link(o); o.location = [c * K for c in p]; o['layer'] = 'move'; o.rotation_euler = (random.random() * 6, random.random() * 6, 0)

def count(was):
    dg = bpy.context.evaluated_depsgraph_get(); print('AURORA deck triangles', sum(len(p.vertices) - 2 for o in bpy.data.objects if o not in was and o.type in ('MESH', 'CURVE') and not o.name.startswith('DECK.balls') for p in o.evaluated_get(dg).to_mesh().polygons))
def build():
    was = set(bpy.data.objects); materials(); door(); cheeks(); upper(); wheel(); lower(); handle(); foot()
    if os.environ.get('AURORA_BALLS', '1') != '0':
        with layer('move'): balls()
    if os.environ.get('AURORA_COUNT'): count(was)
