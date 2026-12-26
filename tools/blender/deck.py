"""Everything below the opening: both trays, the wheel with its lens, the lending panel, the handle, the plate at the foot.
The front leans in the plane of DATA.deck (plane), every trim is laid on it; what balls touch comes from there too.
Moving parts carry the names of src/front/pachi/deck.ts and have their origin at the pivot used there."""
import numpy as np
from mathutils import Matrix
from kit import *

D = DATA['deck']; FR = DATA['frame']; FACE = FR['face']; LEAN = D['lean']; FOLD = D['fold']
BX, BY = FR['button']; HX, HY = FR['handle']; FOOT = FR['foot']; BOT = FR['bottom']; BOWL = D['bowl']; DR = BOWL['drain']
M = {}
LOOK = not any('bake' in a for a in __import__('sys').argv); TINT = (0.12, 0.42, 1)  # the game colours the lamps itself: only pictures to look at are taken in colour

# ---------------------------------------------------------------- numbers
def S(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bell(x, w): return np.exp(-(np.asarray(x, float) / w) ** 2)
_a, _b, _c = D['planes'][1][0], D['planes'][2][1], D['planes'][1][2]
def plane(x, y):
    """the leaning front of the unit, its two folds rounded"""
    d = np.abs(np.asarray(x, float)) - FOLD
    return _a + _b * 0.5 * (d + np.sqrt(d * d + 90)) + _c * np.asarray(y, float)
_wall = np.array(D['tray']['wall']); _floor = np.array(D['tray']['floor'])
def wall(x): return np.interp(x, _wall[:, 0], _wall[:, 1])
def floor(x): return np.interp(x, _floor[:, 0], _floor[:, 1])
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
    if peel: nm = lump(noise(peel_scale, 1.5), 0.003 * peel); nm = lump(noise(0.32, 1), 0.05 * peel, nm)
    if hair:
        lines = None
        for i, turn in enumerate(((0.3, 0.2, 0.15), (0.1, 0.5, 1.3), (0.7, 0.1, 2.3))):
            q = clamp(band(noise(3.0, 1, (14, 0.12, 14), turn), 0.72, 0.76)); lines = q if lines is None else math_('MAXIMUM', lines, q)
        lines = math_('MULTIPLY', lines, clamp(band(noise(0.6, 2), 0.42, 0.62)))
        r = math_('ADD', r, math_('MULTIPLY', lines, 0.3 * hair)); nm = lump(lines, 0.0004 * hair, nm)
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
    M['navy'] = finish(p('navy', (0.003, 0.0165, 0.074), Metallic=0.9, Roughness=0.3, Coat_Weight=1.0, Coat_IOR=1.5), peel=0.12, flake=1.2, var=(0, 0.04), hair=0.3, dust=0.25)  # flakes in a dark lacquer: all its colour comes from what it mirrors
    M['shade'] = finish(p('shade', (0.012, 0.034, 0.1), Metallic=0.35, Roughness=0.36, Specular_IOR_Level=0.1, Coat_Weight=0.6, Coat_IOR=1.5), peel=0.5, flake=0.5, var=(0, 0.1), hair=0.5, dust=0.5)
    M['silver'] = finish(p('silver', (0.44, 0.46, 0.49), Metallic=1.0, Roughness=0.125, Coat_Weight=0.3, Coat_IOR=1.5), peel=0.25, var=(0, 0.05), hair=0.1, dust=0.2)
    M['worn'] = finish(p('worn', (0.44, 0.46, 0.49), Metallic=1.0, Roughness=0.15, Coat_Weight=0.35, Coat_IOR=1.5), peel=0.25, var=(-0.05, 0.12), hair=1.0, dust=0.3)  # where balls and nails scrape
    M['cast'] = finish(p('cast', (0.5, 0.52, 0.55), Metallic=1.0, Roughness=0.26), peel=0.4, grain=0.16, grain_scale=9, var=(0, 0.1), hair=0.5, dust=0.5)
    M['chrome'] = finish(p('chrome', (0.84, 0.855, 0.875), Metallic=1.0, Roughness=0.03), peel=0.7, peel_scale=2.2, var=(0, 0.08), hair=0.5, dust=0.5)
    M['horn'] = finish(p('horn', (0.8, 0.815, 0.835), Metallic=1.0, Roughness=0.11), peel=0.8, peel_scale=1.6, var=(0, 0.14), hair=1.0, dust=0.4)
    M['claw'] = finish(p('claw', (0.66, 0.675, 0.695), Metallic=1.0, Roughness=0.27), peel=0.5, var=(-0.04, 0.08), hair=0.8, dust=0.3)
    M['brass'] = finish(p('brass', (0.5, 0.345, 0.14), Metallic=1.0, Roughness=0.25), peel=0.4, var=(0, 0.16), hair=0.5, dust=0.4)
    M['satin'] = finish(p('satin', (0.6, 0.62, 0.64), Metallic=1.0, Roughness=0.24), peel=0.5, var=(0, 0.1), hair=0.4, dust=0.5)
    M['gloss'] = finish(p('gloss', (0.010, 0.0105, 0.012), Roughness=0.05, Specular_IOR_Level=0.6), peel=0.7, peel_scale=5, var=(0, 0.07), hair=0.4, dust=0.7)
    M['bed'] = finish(p('bed', (0.008, 0.012, 0.024), Roughness=0.12), var=(0, 0.06), hair=0.2)
    M['grain'] = finish(p('grain', (0.032, 0.033, 0.035), Roughness=0.4), grain=1.0, grain_scale=13, var=(0, 0.12), dust=0.7)
    M['rib'] = finish(p('rib', (0.05, 0.052, 0.058), Roughness=0.36), grain=0.35, grain_scale=15, var=(0, 0.12), dust=0.5)
    M['foot'] = finish(p('foot', (0.022, 0.023, 0.025), Roughness=0.3, Coat_Weight=0.25, Coat_Roughness=0.2), grain=0.35, grain_scale=16, var=(0, 0.14), hair=0.6, dust=0.9)
    M['tray'] = finish(p('tray', (0.05, 0.053, 0.06), Roughness=0.27), grain=0.5, grain_scale=12, var=(0, 0.1), dust=0.4, rub=((0.085, 0.087, 0.092), 0.14))
    M['rubber'] = finish(p('rubber', (0.014, 0.014, 0.015), Roughness=0.62), var=(0, 0.1), dust=1.0)
    M['zinc'] = finish(p('zinc', (0.62, 0.63, 0.64), Metallic=1.0, Roughness=0.2), peel=0.4, var=(0, 0.16), hair=0.6)
    M['milk'] = finish(p('milk', (0.6, 0.63, 0.67), Roughness=0.2, Subsurface_Weight=0.3, Coat_Weight=0.6, Coat_Roughness=0.05), peel=0.4, var=(0, 0.12), hair=0.7)
    M['hole'] = p('hole', (0.004, 0.004, 0.005), Roughness=0.6)
    M['white'] = p('white', (0.8, 0.82, 0.82), Roughness=0.42); M['cup'] = finish(p('cup', (0.78, 0.83, 0.88), Roughness=0.3), var=(0, 0.15))
    M['foil'] = finish(p('foil', (0.5, 0.54, 0.6), Metallic=1.0, Roughness=0.3), var=(0, 0.1))
    M['ice'] = clear('deck.ice', (0.9, 0.965, 1, 1), 1.5, 0.012, 0.05); M['icein'] = clear('deck.icein', (0.7, 0.88, 1, 1), 1.5, 0.03, 0)
    M['milky'] = milky('deck.milky')
    M['iceblue'] = clear('deck.iceblue', (0.55, 0.8, 1, 1), 1.5, 0.03, 0)
    M['clear'] = clear('deck.clear', wave=0.05)
    M['smoke'] = rough(clear('deck.smoke', (0.8, 0.82, 0.85, 1), r=0.02, wave=0.03), 0.012, 0.075, 0.9)  # fingers have been on it
    M['orange'] = clear('deck.orange', (1.0, 0.27, 0.015, 1), 1.5, 0.015, 0.03)
    M['ball'] = finish(p('ball', (0.75, 0.75, 0.74), Metallic=1.0, Roughness=0.05), var=(0, 0.08))
def milky(name):
    """resin with a white filler: light from lamps behind it spreads, light from outside comes back pale"""
    m = clear(name, (0.9, 0.95, 1, 1), 1.45, 0.35, 0); n = m.node_tree.nodes; l = m.node_tree.links; out = n['Material Output']; old = out.inputs[0].links[0].from_socket
    t = n.new('ShaderNodeBsdfTranslucent'); t.inputs[0].default_value = (0.8, 0.88, 0.95, 1); d = n.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (0.8, 0.86, 0.92, 1)
    a = n.new('ShaderNodeMixShader'); a.inputs[0].default_value = 0.6; b = n.new('ShaderNodeMixShader'); b.inputs[0].default_value = 0.72
    l.new(t.outputs[0], a.inputs[1]); l.new(d.outputs[0], a.inputs[2]); l.new(old, b.inputs[1]); l.new(a.outputs[0], b.inputs[2]); l.new(b.outputs[0], out.inputs[0]); return m

def halo(name, mid_, rim, r):
    """a milky sheet with lamps behind it: brightest in the middle"""
    m = glow(name, (1, 1, 1), 1); n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (0.7, 0.7, 0.68, 1); b.inputs['Roughness'].default_value = 0.5
    co = n.new('ShaderNodeTexCoord'); ln = n.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; mr = n.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'
    for k, v in (('From Min', 0), ('From Max', r * K), ('To Min', mid_), ('To Max', rim)): mr.inputs[k].default_value = v
    l.new(co.outputs['Object'], ln.inputs[0]); l.new(ln.outputs['Value'], mr.inputs['Value']); l.new(mr.outputs[0], b.inputs['Emission Strength']); return m
def bolt(x, y, z, r=3.0, m='zinc', well=True):
    """a pan head sunk in a round well"""
    if well: lathe('well', [(r + 1.5, 0.05), (r + 1.3, 0.5), (r + 0.5, 0.55), (r + 0.4, -0.6), (0.001, -0.6)][::-1], M['grain'], (x, y, z), 32)
    screw(x, y, z - 0.5 + (0 if well else 0.5), r, M[m], M['hole'])

# ---------------------------------------------------------------- mouldings
def way(P, step=3.0, close=False, n=4):
    """a line in any number of dimensions whose last value is the radius of the corner, laid out in short steps"""
    P = np.asarray(P, float); X, R = P[:, :-1], P[:, -1]; k = len(X); out = []
    for i in range(k):
        if R[i] <= 0 or (not close and i in (0, k - 1)): out.append(X[i]); continue
        a, b = X[i - 1] - X[i], X[(i + 1) % k] - X[i]; la, lb = np.linalg.norm(a), np.linalg.norm(b); r = min(R[i], la * 0.45, lb * 0.45)
        for t in np.linspace(0, 1, n + 1): out.append((X[i] + a / la * r) * (1 - t) ** 2 + X[i] * 2 * t * (1 - t) + (X[i] + b / lb * r) * t * t)
    q = [out[0]]
    for a, b in zip(out, out[1:] + (out[:1] if close else [])):
        m = max(1, int(np.linalg.norm(b - a) / step)); q += [a + (b - a) * j / m for j in range(1, m + 1)]
    return np.array(q[:-1] if close else q)
def solid(name, rings, mats, crease=26, caps=True, pick=None, close=False):
    """a body through closed rings of points; edges sharper than `crease` stay edges. `pick(j)`: which material lies after point j of a ring"""
    import bmesh
    R = np.asarray(rings, float); m, n = R.shape[:2]; I = np.arange(m * n).reshape(m, n); J = np.vstack([I, I[:1]]) if close else I; J2 = np.roll(J, -1, 1)
    F = np.stack([J[:-1], J2[:-1], J2[1:], J[1:]], -1).reshape(-1, 4); mats = mats if isinstance(mats, list) else [mats]
    me = bpy.data.meshes.new(name); me.from_pydata((R.reshape(-1, 3) * K).tolist(), [], F.tolist() + ([I[0][::-1].tolist(), I[-1].tolist()] if caps and not close else []))
    for q in mats: me.materials.append(q)
    if pick: me.polygons.foreach_set('material_index', [pick(j) for _ in range(len(J) - 1) for j in range(n)] + ([0, 0] if caps and not close else []))
    b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=0.002); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(crease)); return obj(bpy.data.objects.new(name, me), None)
def curl(pts, n=3):
    """a closed section (x, y, radius of the corner)"""
    return np.array(rpoly(pts, n))
def pebble(rows, m, name, rnd, flip, r=0.0, jog=0.0):
    o = facets(name, rows, m, rnd, flip)
    if r: b = o.modifiers.new('r', 'BEVEL'); b.width = r * K; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(12); b.harden_normals = True; o.data.shade_smooth()
    return o

# ---------------------------------------------------------------- the upper unit
WIN = (-218, -86, -310, -275); PAN = (100, 220, -309.5, -270.5); DRUM = 67.0
# the frame round the sunk face: inner edge, outer edge, how sharp the corner is
HOOP = [(65, -254, 53, -238, 0), (112, -253, 104, -237.5, 1), (124, -256.5, 118, -241.5, 1), (219, -259.5, 226, -244.5, 3), (235, -272, 250.4, -259, 3), (238.5, -289, 250.6, -302, 3), (224, -313, 237, -318.6, 3), (150, -313.6, 150, -319.2, 8), (100, -319, 100, -324.6, 8), (40, -331, 40, -336.6, 0)]
CREST = [(0, -237.5), (104, -237.5), (118, -241.5), (226, -244.5), (250, -259)]
def crest(x): return np.interp(np.abs(x), [p[0] for p in CREST], [p[1] for p in CREST])
def lower_edge(x): return np.interp(np.abs(x), [40, 100, 150, 237, 250.6], [-336.6, -324.6, -319.2, -318.6, -316])
def face(x, y):
    """the sunk navy face: hollow under the frame, swelling towards the middle, so that it takes the light of the ceiling in one long streak"""
    a = np.abs(x); t = np.clip((-253 - y) / 64, 0, 1); d = -7.6 + 5.6 * np.sin(math.pi * t) ** 0.9 * S(243, 222, a) + 1.2 * S(100, 70, a)
    # a chine runs along it, and round either opening the face is dished
    d = d + 1.1 * S(-263.5, -265.0, y - 0.02 * (a - 150)) * S(236, 224, a)
    for q in (WIN, PAN): d = d - 1.6 * S(5.5, 2.5, rr(x, y, *q, 7))
    return d
def Z(x, y): return plane(x, y)
def upper():
    X = np.linspace(-243, 243, 290); Y = np.linspace(-338, -250, 64); x, y = np.meshgrid(X, Y, indexing='ij'); mid = lambda q: (q[:-1, :-1] + q[1:, 1:]) / 2
    r = np.hypot(x - BX, (y - BY) / 0.947); grid('face', np.stack([x, y, plane(x, y) + face(x, y)], -1), M['navy'], keep=(mid(rr(x, y, *WIN, 7)) > 0.9) & (mid(rr(x, y, *PAN, 7)) > 0.6) & (mid(r) > 60) & (mid(y - lower_edge(x)) > 0.5))
    for k in (-1, 1):
        P = way(HOOP, 4); I, O = P[:, :2] * [k, 1], P[:, 2:4] * [k, 1]; cut_ = int(np.argmin(np.abs(P[:, 2] - 118) + np.abs(P[:, 3] + 241.5)))
        rings = []
        for i, o in zip(I, O):
            w = float(np.linalg.norm(o - i)); u = (o - i) / w; s = min(1, w / 13); bk = float(plane(*o)) - 9 - (float(plane(*o)) - 56) * float(S(0.55, 0.85, abs(u[0]))); z = lambda t: float(plane(*(i + u * t)))
            sec = [(0, z(0) - 10, 0), (0, z(0) + 2.6 * s, 0.7), (0.36 * w, z(0.36 * w) + 8.2 * s, 1.0), (0.66 * w, z(0.66 * w) + 5.0 * s, 0.4), (0.68 * w, z(0.68 * w) + 4.1 * s, 0.25), (0.98 * w, z(w) + 0.8 * s, 1.5), (w, z(w) - 8, 0.5), (w - 0.6, bk, 0), (w - 3, bk - 0.5, 0), (3, z(0) - 11, 0)]
            rings.append([(i[0] + u[0] * a, i[1] + u[1] * a, b) for a, b in curl(sec)])
        # two mouldings: the joint shows as a dark line, the inner one stands a hair higher
        a_ = np.array(rings[:cut_ + 1]); a_[..., 2] += 0.5; e_ = a_[:1].mean(1, keepdims=True); a_ = np.concatenate([e_ + (a_[:1] - e_) * [1, 0.86, 0.9], a_[:1] + [0.9 * k, 0, 0], a_[1:]]); solid('frame', a_, M['silver']); b_ = np.array(rings[cut_:]); b_[0] += (b_[1] - b_[0]) * 0.22; solid('frame', b_, M['silver'])
        solid('frame joint', [np.array(rings[cut_]) * [1, 1, 1] + [-0.8 * k, 0, -1.6], np.array(rings[cut_]) + [1.6 * k, 0, -1.6]], M['hole'])
    sill(); ferrules(); under(); window(); tray(); lending()
def sill_low(x):
    a = np.abs(x); mid_ = np.interp(a, [0, 34, 62, 100, 150, 236, 250], [-361.5, -358, -351.5, -346, -342.5, -338.5, -331]); right = np.interp(a, [0, 34, 62, 98, 128, 150, 250], [-361.5, -358, -351.5, -345, -334, -330.6, -329.6])
    return np.where(np.asarray(x) > 0, right, mid_)
def sill_high(x): a = np.abs(x); return np.where(a < 56, np.minimum(-336.6, BY - 0.947 * np.sqrt(np.clip(68 ** 2 - a ** 2, 0, None))), lower_edge(x)) - 0.5
def sill():
    """a heavy bar of clear resin under the frame: its outside ground smooth, its inside broken like ice, before a white trough with lamps"""
    X = np.linspace(-240, 240, 121); rings = []
    size = lambda x: np.clip((sill_high(x) - sill_low(x)) / 20, 0.5, 1.05)
    for x in X:
        t, b_ = float(sill_high(x)), float(sill_low(x)); h = t - b_; k = float(size(x)); z = lambda y: float(plane(x, y))
        rings.append([(x, y, q) for y, q in curl([(t, z(t) - 7, 0), (t, z(t) + 3.0, 0.8), (t - 0.30 * h, z(t - 0.3 * h) + 11.5 * k, 1.3), (b_ + 0.26 * h, z(b_ + 0.26 * h) + 11.0 * k, 1.3), (b_, z(b_) + 2.5, 1.0), (b_, z(b_) - 9, 0)])])
    grid('sill', np.array(rings), M['ice'], flip=True)
    rnd = np.random.default_rng(12); xs = [-241.0]
    while xs[-1] < 238: xs.append(xs[-1] + rnd.uniform(7, 17))
    xs = np.array(xs[:-1] + [241.0]); n = len(xs); hi, lo = sill_high(xs), sill_low(xs); h = hi - lo; fat = size(xs)
    def net(v, d, jy, jd, jx):
        P = np.zeros((n, len(v), 3)); j = rnd.uniform(-1, 1, (3, n, len(v))); inner = np.array([0] + [1] * (len(v) - 2) + [0]); ends = np.where((np.arange(n) == 0) | (np.arange(n) == n - 1), 0, 1)[:, None]
        P[..., 0] = xs[:, None] + j[0] * jx * inner * ends; P[..., 1] = hi[:, None] - (np.array(v) + j[1] * jy * inner) * h[:, None]
        P[..., 2] = plane(P[..., 0], P[..., 1]) + (np.array(d) + j[2] * jd * inner) * fat[:, None]; return P
    pebble(net([0.03, 0.2, 0.45, 0.7, 0.88, 0.97], [-4, 5.0, 6.0, 5.5, 3, -6], 0.08, 3.4, 3.2), M['icein'], 'sill inside', rnd, False)
    pebble(net([0.0, 0.0, 0.2, 0.5, 0.8, 0.99, 0.99], [2, -7, -13, -15, -13, -8, 0], 0.03, 2.4, 2), M['cup'], 'trough', rnd, False)
    o = bpy.data.objects['trough']; o.data.materials.append(M['foil']); o.data.polygons.foreach_set('material_index', (rnd.random(len(o.data.polygons)) < 0.15).astype(int))
    x = -234.0; side = 1
    while x < 236:
        q = float(sill_high(x) + sill_low(x)) / 2 + side * 0.13 * float(sill_high(x) - sill_low(x)); side = -side
        led(x, q, float(plane(x, q)) - 9.8 * float(size(x)), 'ice0' if x < 0 else 'ice7'); x += rnd.uniform(15.5, 20)
def ferrules():
    """what holds the ends of the bar"""
    for k in (-1, 1):
        rings = []
        for a, g in ((238.5, 0.3), (239.2, 0.9), (246, 0.9), (250.0, 0.4), (250.8, -0.8)):
            x = k * a; t, b_ = float(sill_high(x)) + 0.4, float(sill_low(x)) - g; p = float(plane(x, (t + b_) / 2)); w = (t - b_) / 20 * 11 + 1
            rings.append([(x, y, z) for y, z in curl([(t, p - 14, 0), (t, p + 3 + g, 0.6), (t - 0.36 * (t - b_), p + w + g, 1.0), (t - 0.72 * (t - b_), p + w + g - 0.6, 1.0), (b_, p + 1, 0.8), (b_, 50, 0), (b_ + 2, 48, 0)])])
        solid('ferrule', rings, M['silver'])
def led(x, y, z, group, r=1.6, power=2200):
    q = f'led.{group}.{power}'; m = M.get(q) or M.setdefault(q, glow('deck.' + q, TINT if LOOK else (1, 1, 1), power))
    box('led', x - 2.4, x + 2.4, y - 2.4, y + 2.4, z - 3.5, z - 0.2, M['white'], 0.2); lamp(lathe('led', [(r, -0.2), (r * 0.85, 0.4), (r * 0.4, 0.7), (0.001, 0.75)], m, (x, y, z), 14), group)
def under():
    """the floor under the unit with its ribs, and the light that falls from the bar into the lower tray"""
    U = np.linspace(-249, 249, 200); W = np.linspace(0, 1, 14); u = np.repeat(U[:, None], 14, 1); w = np.repeat(W[None], 200, 0)
    yy = np.repeat((sill_low(U) + 1.2)[:, None], 14, 1); front_ = plane(u, yy) - 9; grid('under', np.stack([u, yy + 2.5 * w, front_ + (FACE - front_) * w], -1), M['grain'])
    for x_ in range(-225, 226, 25):
        y_ = float(sill_low(x_)) + 1.4; f = float(plane(x_, y_)); plate('rib', [(-(f - 12), 0), (-(FACE + 1), 0), (-(FACE + 1), -5), (-(FACE + 26), -5), (-(f - 14), -1.2)], -0.7, 0.7, M['grain'], 0.3).matrix_basis = Matrix.Translation((x_ * K, y_ * K, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    for x_, g in ((-190, 'ice0'), (-115, 'ice0'), (-50, 'ice0'), (45, 'ice7'), (100, 'ice7')):
        y_ = float(sill_low(x_)) + 0.4; f = float(plane(x_, y_)) - 40; box('strip', x_ - 24, x_ + 24, y_ - 0.9, y_ + 1.5, f - 3, f + 3, M['white'], 0.4); m = M.get('spill.' + g) or M.setdefault('spill.' + g, glow('deck.spill.' + g, TINT if LOOK else (1, 1, 1), 26)); lamp(box('strip', x_ - 22, x_ + 22, y_ - 1.2, y_ - 0.8, f - 1.7, f + 1.7, m, 0), g)

def follow(name, line, sec, m, dz=0.0, base=None):
    """a trim that runs on the face along a closed line"""
    q = np.array(line, float); x, y = q[:, 0], q[:, 1]; base = base or (lambda a, b: plane(a, b) - 4.5)
    return sweep(name, np.stack([x, y, base(x, y) + dz], -1), sec, m, normal(x, y), close=True)
def dense(line, step=2.0):
    out = []
    for i, a in enumerate(line):
        b = line[(i + 1) % len(line)]; k = max(1, int(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k) for j in range(k)]
    return out
def window():
    """the window over the balls: a bright frame, a dark gasket, a pane set back in it"""
    x0, x1, y0, y1 = WIN; z = lambda a, b: plane(a, b) - 6.5
    follow('window frame', dense(ring(x0 - 1.5, x1 + 1.5, y0 - 1.5, y1 + 1.5, 9), 4), rpoly([(-3, 2.6, 0.3), (1.6, 2.8, 0.9), (2.9, 1.0, 0.8), (2.3, -0.6, 0.5), (0.4, -2.0, 0.5), (-4, -2.2, 0.3), (-4, 0, 0)], 4), M['chrome'], base=z)
    follow('gasket', dense(ring(x0 + 1.0, x1 - 1.0, y0 + 1.0, y1 - 1.0, 7), 4), rpoly([(1.0, 1.4, 0.3), (0.8, -1.3, 0.6), (-2.4, -1.3, 0.3), (-2.4, 1.4, 0)], 3), M['rubber'], base=z)
    X = np.linspace(x0, x1, 40); Y = np.linspace(y0, y1, 14); x, y = np.meshgrid(X, Y, indexing='ij')
    with layer('front'): grid('DECK.pane', np.stack([x, y, plane(x, y) - 7.2], -1), M['clear'], solid=1.6, keep=(rr(x, y, x0, x1, y0, y1, 8)[:-1, :-1] < 1) & (rr(x, y, x0, x1, y0, y1, 8)[1:, 1:] < 1))

def tray():
    """inside the upper tray"""
    G = np.array(D['tray']['groove']); t = D['tray']; x0, x1 = t['x0'], t['x1']
    grid('tray floor', G, M['tray'], flip=True)
    xs = _wall[:, 0]; V = np.linspace(0, 1, 9)
    rise = np.minimum(t['top'], crest(xs) - 5)
    x = np.repeat(xs[:, None], 9, 1); fl = floor(xs)[:, None]; y = fl + (rise[:, None] - fl) * V[None]
    lim = plane(x, y) + face(x, y) - 1.4; z = np.minimum(np.repeat(wall(xs)[:, None], 9, 1) + 0.8 * V[None] ** 2, lim)
    hole = (x > WIN[0] + 1) & (x < WIN[1] - 1) & (y > WIN[2] + 4) & (y < WIN[3] - 1); m_ = (hole[:-1, :-1] & hole[1:, 1:])
    grid('tray wall', np.stack([x, y, z], -1), M['tray'], keep=~m_)
    # the ledge between the wall and the rail
    c = np.linspace(0, 1, 5)[None]; zi = z[:, -1:]; zo = np.maximum(Z(xs, crest(xs))[:, None] - 8, zi + 0.2); yl = rise[:, None] + (crest(xs)[:, None] - 1.2 - rise[:, None]) * S(0, 0.25, c)
    grid('ledge', np.stack([np.repeat(xs[:, None], 5, 1), yl, zi + (zo - zi) * c], -1), M['gloss'])
    # a bright lip where the hand goes in, on the edge between the ledge and the wall
    e_ = np.stack([xs, rise + 0.5, zi[:, 0] + 1.0], -1)
    sweep('tray lip', e_, rpoly([(-1.7, -2.2, 0.3), (-1.7, 0.4, 0.8), (-0.6, 1.3, 0.8), (1.6, 1.0, 0.7), (2.4, -0.6, 0.4), (0, -1, 0.3)], 4), M['chrome'], (0, 0, 1))
    label('warn-tray', 66.5, float(crest(66)) - 0.9, 90, 31, Matrix.Rotation(-math.pi / 2, 4, 'X'))
    # the top right of the tray: one moulding with a seat for the key and a field for the notice
    X = np.linspace(x1 + 1, 248, 110); q = np.linspace(0, 1, 48); x = np.repeat(X[:, None], 48, 1); zo = Z(X, crest(X))[:, None] - 8; z = FACE + 1 + (zo - FACE - 1) * q[None]
    y = crest(x) - 1.6 - 1.2 * S(0.3, -0.5, rr(x, z, 98, 130, FACE + 24, FACE + 66, 4)) - 0.7 * S(0.3, -0.5, rr(x, z, 143, 229, FACE + 8, FACE + 32, 4)) - 0.8 * S(1.4, 0.6, np.abs(z - (zo - 6)))
    grid('shelf', np.stack([x, y, z], -1), M['foot'], flip=True)
    for x_, z_ in ((92, FACE + 10), (238, FACE + 10)):
        with placed((x_, float(crest(x_)) - 1.6, z_), Matrix.Rotation(-math.pi / 2, 4, 'X')): bolt(0, 0, 0.1, 2.6)
    label('warn-button', 186, float(crest(147) + crest(225)) / 2 - 2.0, FACE + 20, 78, Matrix.Rotation(math.atan2(float(crest(225) - crest(147)), 78), 4, 'Z') @ Matrix.Rotation(-math.pi / 2, 4, 'X')); label('drain-label', 114, float(crest(114)) - 1.5, FACE + 17, 20, Matrix.Rotation(-math.pi / 2, 4, 'X'))
    box('stop', x1 - 1, x1 + 3, float(floor(x1)) - 2, t['top'] + 0.6, FACE, t['back'] + t['lane'] + 4, M['gloss'], 0.8)
    back_wall()
    # the key that lets the balls down
    top = t['top']; box('purge seat', 102.6, 125.4, top - 6, top - 0.4, FACE + 28.6, FACE + 61.4, M['hole'], 0.2)
    with layer('move'), made() as k:
        box('p', 104, 124, top, top + 5, FACE + 30, FACE + 60, M['gloss'], 1.8)
        for i in range(5): box('p', 106.5, 121.5, top + 4, top + 5.7, FACE + 36 + i * 4, FACE + 37.6 + i * 4, M['gloss'], 0.5)
    fuse('DECK.purge', k.new, (114, top + 5, FACE + 45))

def back_wall():
    """the wall behind the upper tray: a plate round the mouth, a sunk field of upright ribs, a lacquered band under the glass with a bright bead at its foot.
    Balls lie against z = back, so nothing stands out before that"""
    mo = D['mouth']['upper']; bk = D['tray']['back']; m_ = lambda q: (q[:-1, :-1] + q[1:, 1:]) / 2; x1 = D['tray']['x1'] + 2
    X = np.concatenate([[-250, -240], np.linspace(-232, -152, 58), np.linspace(-148, -110, 6), np.linspace(-107.8, -96, 12), np.linspace(-90, 70, 14), np.linspace(73, 79, 6), [x1]]); Y = np.concatenate([[-340, -320, -308], np.linspace(-305, -299, 6), np.linspace(-295, -287, 4), np.linspace(-285.4, -242, 38)]); x, y = np.meshgrid(X, Y, indexing='ij')
    s = rr(x, y, mo['x'] - mo['w'] / 2, mo['x'] + mo['w'] / 2, mo['y'] - mo['h'] / 2, mo['y'] + mo['h'] / 2, 4)
    f = rr(x, y, -101, 76, -303, -253, 5); q = rr(x, y, mo['x'] - 34, mo['x'] + 34, mo['y'] - 23, mo['y'] + 13.6, 7)
    h = -7.6 * S(0.6, -1.4, f) - 0.8 * S(1.0, 0.3, np.abs(x + 106.5)) - 1.6 * S(0.5, -1.0, q) + 1.4 * S(-3.6, -5.0, q)
    grid('tray back', np.stack([x, y, np.full_like(x, bk - 1.2) + h], -1), M['tray'], keep=(m_(s) > 0.5))
    X = np.linspace(x1, 250, 40); Y = np.linspace(-340, FR['ice'], 10); x, y = np.meshgrid(X, Y, indexing='ij'); grid('tray back', np.stack([x, y, np.full_like(x, bk - 1.2)], -1), M['tray'])
    for i in range(20):  # the ribs lean a little, as the drawing of a mould wants it
        a = -94.5 + i * 8.6; box('wall rib', a - 1.15, a + 1.15, -304, -252, bk - 8, bk - 1.4, M['rib'], 0.8)
    box('wall rib', -101, 76, -279.6, -277.6, bk - 8, bk - 2.4, M['rib'], 0.6)
    P = [(bk - 4, -248.4, 0), (bk - 0.9, -248.4, 0.3), (bk - 0.1, -247.6, 0.5), (bk - 0.1, -240.6, 1.0), (bk - 1.7, -239.0, 0.8), (bk - 14, -238.4, 0), (bk - 14, -246, 0)]
    solid('band', [[(v, b_, a_) for a_, b_ in curl(P)] for v in np.linspace(-249, x1, 60)], M['navy'])
    sweep('band bead', np.stack([np.linspace(-249, x1, 60), np.full(60, -248.7), np.full(60, bk - 1.0)], -1), rpoly([(-1.6, -0.9, 0.2), (0.6, -0.9, 0.6), (0.9, 0, 0.5), (0.6, 0.9, 0.6), (-1.6, 0.9, 0.2)], 3), M['chrome'], (0, 0, 1))
    pocket(mo, bk - 1.6, 4.6)
    for v, w in ((-239, -254.5), (-239, -296), (-115, -254.5), (-115, -296), (80.5, -254.5)): bolt(v, w, bk - 2.0, 2.1)
    label('warn-pinch', -139, -264, bk - 1.05, 24); label('sticker-check', -139, -284, bk - 1.05, 9.5)
def label(name, x, y, z, w=None, turn=None, tint=None):
    """a print by its own size (art/sizes.json), its middle at (x, y, z)"""
    f = f'{ROOT}/tools/blender/art/sizes.json'
    if not os.path.exists(f) or not os.path.exists(f'{ROOT}/tools/blender/art/{name}.png'): return
    a, b = json.load(open(f))[name]; k = (w or a) / a / 2
    o = decal(name, -a * k, a * k, -b * k, b * k, 0); o.matrix_basis = Matrix.Translation((x * K, y * K, z * K)) @ (turn or Matrix()).to_4x4(); return o
def bright(o):
    if o: b = o.data.materials[0].node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (1, 1, 1, 1); b.inputs['Emission Strength'].default_value = 0.12
def pocket(mo, z, wide=2.0):
    """a mouth balls are paid through: bright frame with a sloping inside, dark throat with its flap"""
    x0, x1, y0, y1 = mo['x'] - mo['w'] / 2, mo['x'] + mo['w'] / 2, mo['y'] - mo['h'] / 2, mo['y'] + mo['h'] / 2
    q = np.array(dense(ring(x0 - 0.6, x1 + 0.6, y0 - 0.6, y1 + 0.6, 4.5)))
    sweep('mouth frame', np.stack([q[:, 0], q[:, 1], np.full(len(q), z)], -1), rpoly([(-2, wide, 0), (0.8, wide + 0.2, 0.6), (1.5, wide * 0.6, 0.6), (0.4, -1, 0.6), (-9, -1.2, 0)], 4), M['chrome'], (0, 0, 1), close=True)
    for a, b, c, d in ((x0, x0 + 0.8, y0, y1), (x1 - 0.8, x1, y0, y1), (x0, x1, y0, y0 + 0.8), (x0, x1, y1 - 0.8, y1)): box('throat', a - 0.7, b + 0.7, c - 0.7, d + 0.7, z - 40, z - 2, M['grain'], 0.2)
    box('throat end', x0 - 1, x1 + 1, y0 - 1, y1 + 1, z - 41, z - 40, M['hole'], 0)
    box('flap', x0 + 1.4, x1 - 1.4, y0 + 5, y1 - 0.8, z - 19, z - 17.6, M['zinc'], 0.4)

def lending():
    """a pocket whose face lies in the leaning plane, under smoked resin: figures, two keys with their lamps"""
    x0, x1, y0, y1 = PAN; b, c = D['planes'][2][1], D['planes'][2][2]; zero = D['planes'][2][0]
    P = lambda x, y: zero + b * np.asarray(x) + c * np.asarray(y)
    follow('panel frame', dense(ring(x0 - 1.4, x1 + 1.4, y0 - 1.4, y1 + 1.4, 8.4), 3), rpoly([(-3, 2.4, 0.3), (1.0, 2.6, 0.8), (2.2, 1.0, 0.7), (1.8, -0.8, 0.5), (0.2, -1.6, 0.5), (-6, -1.7, 0.3), (-6, 0, 0)], 4), M['gloss'], base=lambda a, b_: plane(a, b_) - 6.6)
    with placed((0, 0, zero), shear=(b, c)):
        box('panel', x0 - 1, x1 + 1, y0 - 1, y1 + 1, -14, -9, M['grain'], 0.4)
        plate('cover', ring(x0 - 0.6, x1 + 0.6, y0 - 0.6, y1 + 0.6, 7), -5.4, -3.2, M['smoke'], 0.5, holes=[ring(x - 13, x + 13, -305.5 + 0.4, -285.9, 3.4)[::-1] for x in (170, 202)])
        box('figures back', 107, 147, -303, -283, -9, -7.7, M['hole'], 0.1)
        plate('print bed', ring(x0, x1, y0, y1, 6), -7.4, -5.8, M['bed'], 0.1, holes=[ring(107.6, 146.4, -302.4, -283.6, 1)[::-1]] + [ring(x - 13, x + 13, -305.4, -285.6, 3)[::-1] for x in (170, 202)])
        bright(label('balance-label', 115.5, -278.6, -5.7, 13))
        for x in (170, 202):
            plate('key ring', ring(x - 13.9, x + 13.9, -306.2, -284.8, 4.2), -4.4, -1.7, M['chrome'], 0.7, holes=[ring(x - 12.5, x + 12.5, -304.4, -286.6, 3)[::-1]], res=4)
            lamp(box('key lamp', x - 11, x + 11, -302.5, -288.5, -8.2, -8.0, glow('deck.key', (0.9, 0.95, 1), 0.9), 0), 'hall')
    with layer('move'):
        for i, x in enumerate((170, 202)):
            with made() as k, placed((0, 0, zero), shear=(b, c)):
                # a cap with a dished top, its legend printed under a clear skin
                X = np.linspace(-1, 1, 29); u, v = np.meshgrid(X, X, indexing='ij'); q = np.maximum(np.abs(u), np.abs(v)); ang = np.arctan2(v, u); hx, hy = 12.0, 8.5
                sx = np.sign(u) * np.abs(u) ** 0.9; sy = np.sign(v) * np.abs(v) ** 0.9
                n_ = 7.0; k_ = (np.abs(np.cos(ang)) ** n_ + np.abs(np.sin(ang)) ** n_) ** (-1 / n_); px = q * k_ * np.cos(ang) * hx; py = q * k_ * np.sin(ang) * hy
                h = 4.5 - 0.45 * (1 - q ** 2) + 0 * px - 1.5 * np.clip((q - 0.86) / 0.14, 0, 1) ** 2.4
                grid('k', np.stack([x + px, -295.5 + py, h], -1), M['milk']); e = np.concatenate([np.arange(29) * 29, 28 * 29 + np.arange(1, 29), (np.arange(27, -1, -1)) * 29 + 28, np.arange(27, 0, -1)])
                rim_ = np.stack([x + px, -295.5 + py, h], -1).reshape(-1, 3)[e]; grid('k', np.stack([rim_, rim_ * [1, 1, 0] + [0, 0, -4]], 1), M['milk'], cu=True, flip=True)
                label(['key-lend', 'key-return'][i], x, -295.5, 4.22, 12.5)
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
    at = (BX, BY, float(plane(BX, BY)) + 1); R = Matrix.Rotation(-math.atan(LEAN), 4, 'X')
    with placed(at, R):
        # a drum carries it, with a ring of milky resin let into its shoulder
        lathe('drum', [(66.5, -46), (66.5, -10), (68.5, -8.5), (69.6, -5.5), (69.4, -3.2), (68.2, -1.8), (66.4, -1.6), (65.6, -2.6), (65.4, -9)][::-1], M['gloss'], n=180)
        lathe('ring light', [(57.0, -3), (57.2, 0.6), (58.4, 2.2), (60.6, 2.6), (63.4, 1.6), (65.0, -0.6), (65.3, -3.4)][::-1], M['clear'], n=180); lathe('ring milk', [(57.6, -3.6), (58.6, 0.4), (60.6, 0.9), (63.0, 0.0), (64.4, -1.8), (64.7, -4)][::-1], M['milky'], n=140)
        lathe('ring trough', [(57, -4), (58, -11), (64, -11), (65, -4)][::-1], M['white'], n=100)
        rnd = random.Random(4)
        for i in range(24):
            a = (i + 0.5) * math.pi / 12 + rnd.uniform(-0.02, 0.02); led(61 * math.cos(a), 61 * math.sin(a), -9.6, 'ice0' if math.cos(a) < 0 else 'ice7', 1.3, 110)
        # the rim: bright lips, between them a cast band that carries the pins
        lathe('rim', [(38.7, 0), (38.9, 9), (39.5, 11.4), (40.9, 12.9), (42.4, 13.3), (43.6, 12.9), (44.0, 12.0), (44.1, 10.8)][::-1], M['chrome'], n=180)
        lathe('band', [(44.0, 10.6), (44.6, 11.3), (46, 11.9), (49, 12.2), (52, 11.4), (53.4, 10.2), (53.7, 9.6)][::-1], M['cast'], n=180)
        lathe('rim', [(53.6, 9.4), (53.9, 10.4), (54.8, 10.7), (55.9, 10.0), (56.8, 7.8), (57.0, 4), (56.6, 0), (56.4, -8)][::-1], M['chrome'], n=180)
        for i in range(96):  # the scale of a compass on the inner slope
            a = i * math.pi / 48; l_ = 1.1 if i % 12 else 2.0; o = box('notch', 40.0, 40.0 + l_, -0.13, 0.13, 11.9, 12.95, M['hole'], 0); o.matrix_basis = Matrix.Rotation(a, 4, 'Z') @ o.matrix_basis
        for i in range(8):
            a = i * math.pi / 4; pin(a); b = a + math.pi / 8
            for q in (-0.13, 0.13): lathe('stud', [(1.75, -0.6), (1.75, 0.35), (1.45, 0.7), (0.9, 0.9), (0.001, 1.0)], M['brass'], (49 * math.cos(b + q), 49 * math.sin(b + q), 12.1), 20)
        lathe('gasket', [(39.6, -1), (39.6, 7.5), (39.2, 8.6), (38.7, 8.8), (38.7, -1)][::-1], M['rubber'], n=96)
        # under the lens: a white cup, a round board with its lamps behind a milky sheet
        lathe('cup', [(37.6, 5.5), (36.8, 5.5), (31, -9), (0.001, -9)], M['white'], n=72)
        for r, n in ((0, 1), (11, 6), (21, 12)):
            for i in range(n):
                a = 2 * math.pi * i / n + r; x, y = r * math.cos(a), r * math.sin(a); box('led', x - 2, x + 2, y - 2, y + 2, -9, -7.6, M['white'], 0.2); lamp(lathe('led', [(1.5, -7.6), (1.2, -7.0), (0.001, -6.7)], M.get('lens') or M.setdefault('lens', glow('deck.lens', (1, 1, 1), 260)), (x, y, 0), 16), 'lens')
        lamp(lathe('diffuser', [(0.001, -8.6), (30.5, -8.8)][::-1], halo('deck.lens.sheet', 0.75, 0.25, 34), n=48), 'lens')
    with layer('move'), made() as k, placed(at, R): lens()
    n = Matrix.Translation([c * K for c in at]) @ R @ Matrix.Translation((0, 0, 5 * K))
    fuse('DECK.button', k.new, [c / K for c in n.translation], R.to_3x3())
def pin(a):
    """a spoke's grip: a square foot cast on the band, a turned neck, the swelling the hand takes, a button at its end"""
    q = [(4.1, -3), (4.1, 0.2), (3.5, 0.9), (2.7, 1.1), (2.4, 1.7), (2.4, 2.6), (3.6, 3.0), (3.9, 3.7), (3.6, 4.4), (2.7, 4.7), (2.45, 5.8), (2.9, 8.0), (3.7, 10.6), (4.25, 13.2), (4.3, 15.4), (3.8, 17.4), (2.9, 18.7), (2.5, 19.3), (2.7, 19.8), (3.0, 20.4), (2.8, 21.2), (1.7, 21.9), (0.001, 22.1)]
    fine = []
    for (r0, h0), (r1, h1) in zip(q, q[1:]): fine += [(r0 * 0.75 + r1 * 0.25, h0 * 0.75 + h1 * 0.25), (r0 * 0.25 + r1 * 0.75, h0 * 0.25 + h1 * 0.75)]
    T = Matrix.Rotation(a, 4, 'Z'); o = lathe('pin', q[:1] + fine + q[-1:], M['chrome'], n=20); o.matrix_basis = T @ Matrix.Translation((50.6 * K, 0, 8.6 * K)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    o = plate('pin foot', [(44.8, -5.4), (53.2, -4.7), (53.2, 4.7), (44.8, 5.4)], 8, 13.6, M['cast'], 0.9, corner=1.6); o.matrix_basis = T @ o.matrix_basis
    s = made()
    with s: screw(47.6, 0, 13.6, 1.7, M['zinc'], M['hole'])
    for o in s.new: o.matrix_basis = T @ o.matrix_basis
def lens():
    """a signal lamp's lens: smooth outside; inside small pillows in the middle, stepped rings round them"""
    z0 = 5; N = 30; top = [(38.4 * math.sin(t) ** 0.97, 3 + 19 * math.cos(t) ** 1.05) for t in np.linspace(math.pi / 2, 0, N)]; top[-1] = (0.001, 22)
    lathe('b', [(38.4, -3)] + top, M['orange'], (0, 0, z0), 128)
    under_ = lambda r: 19.2 * np.sqrt(np.clip(1 - (r / 38.6) ** 2, 0, 1)) + 0.2
    # pillows on a honeycomb
    G = np.linspace(-25.5, 25.5, 150); x, y = np.meshgrid(G, G, indexing='ij'); p = 4.7; best = np.full_like(x, 1e9)
    for sx, sy in ((0, 0), (p / 2, p * math.sqrt(3) / 2)):
        qx = (x - sx + p / 2) % p - p / 2; qy = (y - sy + p * math.sqrt(3) / 2) % (p * math.sqrt(3)) - p * math.sqrt(3) / 2; best = np.minimum(best, qx ** 2 + qy ** 2)
    r = np.hypot(x, y); mid = (r[:-1, :-1] + r[1:, 1:]) / 2; grid('b', np.stack([x, y, under_(r) - 2.2 - 1.05 * (1 - best / 7.4)], -1), M['orange'], keep=mid < 24.6, flip=True, at=(0, 0, z0))
    ins = [(36.6, -3), (36.6, 1.0)]; r0 = 35.6
    while r0 > 25: r1 = r0 - 2.2; ins += [(r0, float(under_(r0)) - 3.0), (r1 + 0.12, float(under_(r0)) - 1.0)]; r0 = r1
    ins += [(24.4, float(under_(24.4)) - 3.2)]
    lathe('b', ins[::-1], M['orange'], (0, 0, z0), 144); lathe('b', [(36.6, -3), (38.4, -3)], M['orange'], (0, 0, z0), 128)

# ---------------------------------------------------------------- the lower tray
def bowl_line(step=3.0):
    r = [0, 14, 14, 26, 26, 14, 14, 0]; return way([(*p, r[i]) for i, p in enumerate(BOWL['path'])], step, n=10)
def brim(x, z):
    """how high the edge of the lower tray stands: low in front, climbing at both corners up to the bar over it"""
    left = -379.5 + 33.5 * np.clip((-198 - x) / 40, 0, 1); right = -379.5 + 32 * np.clip((x - 84) / 40, 0, 1); q = np.maximum(left, right); top = np.where(x < 0, -346.0, -347.5)
    return np.minimum(q, top)
def lower():
    L = bowl_line(); T = np.gradient(L, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N = np.stack([-T[:, 1], T[:, 0]], -1)
    N *= np.sign(((L - np.array([0, 60])) * N).sum(1))[:, None]; n = len(L); lo = float(FR['lower'][0])
    h = brim(L[:, 0], L[:, 1]); k_ = np.ones(5) / 5; h = np.convolve(np.pad(h, 2, mode='edge'), k_, 'valid')
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))])
    bow = bell(L[:, 0], 26) * (L[:, 1] > 100)  # the front comes to a stem in the middle
    at_ = lambda i, o, y: (L[i, 0] + N[i, 0] * o, y, L[i, 1] + N[i, 1] * o)
    body_ = lambda sec: [[at_(i, a, b) for a, b in curl(sec(i))] for i in range(n)]
    grid('bowl wall', np.stack([np.stack([L[:, 0] + N[:, 0] * o, y, L[:, 1] + N[:, 1] * o], -1) for o, y in ((-9.0, np.full(n, lo + 9)), (-7.6, np.full(n, lo + 11)), (-6.8, np.full(n, lo + 15)), (-6.4, h - 3), (-6.4, h - 1))], 1), M['tray'])
    # its edge: a bright strip inside, where balls and nails scrape, and a heavy bar of milky resin under a clear skin
    solid('brim', body_(lambda i: [(-6.6, h[i] - 6, 0), (-6.6, h[i] + 0.6, 0.9), (-5.2, h[i] + 2.2, 0.8), (-2.6, h[i] + 2.0, 0.7), (-2.3, h[i] + 0.6, 0.3), (-2.3, h[i] - 6, 0)]), M['worn'])
    bar = [(-2.2, 0.2, 0), (-1.4, 1.5, 0.8), (0.6, 1.0, 1.3), (6.6, -5.2, 1.4), (7.6, -11.5, 1.5), (5.4, -15.6, 1.0), (1.0, -16.0, 0)]
    skin_ = lambda pts, d, m, name, k=1.0: grid(name, np.array([[at_(i, a - d + bow[i] * 2.5 * S(0, -10, b), h[i] + b - d * 0.4) for a, b in curl(pts, 4)] for i in range(n)]), m, flip=True)
    skin_(bar, 0, M['clear'], 'bar'); skin_(bar, 1.3, M['milky'], 'bar milk')
    grid('bar trough', np.array([[at_(i, a, h[i] + b) for a, b in ((-2.4, 0), (-3.0, -3), (-5.5, -7), (-3, -13), (1.0, -15.9))] for i in range(n)]), M['white'])
    rnd = np.random.default_rng(3)
    for m in np.arange(8, s[-1] - 4, 17.5):
        i = int(np.argmin(np.abs(s - m - rnd.uniform(-1.5, 1.5)))); x, y, z = at_(i, -3.6, h[i] - 7.0); g = 'ice0' if x < 0 else 'ice7'
        q = M.get('led3.' + g) or M.setdefault('led3.' + g, glow('deck.led3.' + g, TINT if LOOK else (1, 1, 1), 280)); lamp(box('led', x - 1.4, x + 1.4, y - 1.2, y + 1.2, z - 1.2, z + 1.2, q, 0), g)
    # a line of light under the inner edge: from the front only what it lights is seen
    for g, pick_ in (('ice0', L[:, 0] < 0), ('ice7', L[:, 0] >= 0)):
        i_ = np.flatnonzero(pick_); m = M.get('glim.' + g) or M.setdefault('glim.' + g, glow('deck.glim.' + g, TINT if LOOK else (1, 1, 1), 46))
        lamp(grid('glim', np.array([[at_(i, -6.75, h[i] - 6.6), at_(i, -6.9, h[i] - 8.8)] for i in i_]), m), g)
    # under it a silver step and the navy hull, drawn in to the foot
    solid('step', body_(lambda i: [(-1, h[i] - 16.1, 0), (6.2 + bow[i] * 3, h[i] - 16.1, 0.5), (7.6 + bow[i] * 3, h[i] - 17.4, 0.8), (6.4 + bow[i] * 3, h[i] - 19.6, 0.6), (-1, h[i] - 19.8, 0)]), M['silver'])
    V = np.linspace(0, 1, 24); rows = []
    for v in V:
        y = (h - 19.4) + (lo - 1.5 - h + 19.4) * v; o = 5.0 + bow * 3 + 2.4 * math.sin(math.pi * min(1, v * 1.25)) - 15 * float(S(0.45, 1.0, v)) ** 1.2; rows.append(np.stack([L[:, 0] + N[:, 0] * o, y, L[:, 1] + N[:, 1] * o], -1))
    grid('apron', np.stack(rows, 1), M['navy'], flip=True)
    # bottom, floor falling to the drain
    A = np.linspace(0, 2 * math.pi, 161)[:-1]; inn = L - N * 6.2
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
    bowl_back(lo); slide(lo)
def bowl_back(lo):
    """the back of the lower tray: two sunk fields with slanting ribs either side of the mouth, screwed on at the corners"""
    X = np.linspace(BOWL['x0'] - 2, BOWL['x1'] + 4, 190); Y = np.linspace(lo, -334, 40); x, y = np.meshgrid(X, Y, indexing='ij'); mo = D['mouth']['lower']
    s_ = rr(x, y, mo['x'] - mo['w'] / 2, mo['x'] + mo['w'] / 2, mo['y'] - mo['h'] / 2, mo['y'] + mo['h'] / 2, 8); h_ = 7 * S(16, 7, s_) - 1.5 * S(5.5, 4.5, s_)
    for x0, x1, side in ((-228, -104, -1), (-8, 122, 1)):
        f = rr(x + side * 0.35 * (y + 368), y, x0, x1, -393, -350, 5); inside = S(0.4, -1.4, f); h_ = h_ + 5.0 * S(9, 0.5, f) * S(16, 24, s_) - 5.0 * inside
        q = (x + side * 0.35 * (y + 368) - x0) % 15.5 - 7.75; h_ = h_ + inside * S(-3, -8, f) * 3.4 * np.exp(-(q / 2.6) ** 4)
    m_ = lambda q: (q[:-1, :-1] + q[1:, 1:]) / 2
    grid('bowl back', np.stack([x, y, FACE + 1.4 + h_], -1), M['shade'], keep=m_(s_) > 0.6); pocket(mo, FACE + 7)
    for x_ in (-236, -98, -14, 128): bolt(x_, -345, FACE + 1.6 + 5 * (x_ in (-98, -14)), 2.1)
def slide(lo):
    """the slide that opens the drain, in a block let into the front edge"""
    x0, x1 = DR['x'] - 42, DR['x'] + 38; sx, sy = DR['x'] - 16, lo + 16.5; zs = float(plane(0, FR['lower'][1])) + 5
    f = lambda x: 1.0 - S(0, 9, x0 + 9 - x) - S(0, 9, x - x1 + 9); X = np.concatenate([np.linspace(x0, x0 + 9, 6), np.linspace(x0 + 10, x1 - 10, 20), np.linspace(x1 - 9, x1, 6)])
    fz = lambda x: zs + 9.4 - max(0.0, -FOLD - x) * 0.3667
    solid('slide block', [[(x, b, fz(x) + a - 4.0 * (1 - f(x))) for a, b in curl([(-22, -376.6, 0), (-9, -376.6, 1.0), (-1.2, -382.6, 1.4), (0, -386, 0.6), (0, -399.4, 0.6), (-1.6, -402.6, 1.0), (-22, -403.4, 0)])] for x in X], M['worn'])
    q = lambda x, dz: fz(x) + dz
    y0, y1 = sy - 5.6, sy + 5.6; a, b = x0 + 7, x1 - 5
    # the channel is a dark inlay with a raised lip; it follows the fold of the front
    ln = np.array(dense(ring(a, b, y0, y1, 5.2), 1.5)); sweep('slot lip', np.stack([ln[:, 0], ln[:, 1], [q(v, 0) for v in ln[:, 0]]], -1), rpoly([(-1, 0.9, 0.2), (0.8, 0.9, 0.5), (0.9, 0, 0.4), (0.3, -0.7, 0.3), (-1, -0.7, 0.2)], 3), M['chrome'], (0, 0, 1), close=True)
    U = np.linspace(a, b, 30); V = np.linspace(y0, y1, 9); x, y = np.meshgrid(U, V, indexing='ij'); m_ = rr(x, y, a, b, y0, y1, 5.2); grid('slot', np.stack([x, y, np.vectorize(fz)(x) + 0.15], -1), M['hole'], keep=(m_[:-1, :-1] < 0.8) & (m_[1:, 1:] < 0.8))
    o = label('drain-label', DR['x'] + 13, sy, fz(DR['x']) + 0.3, 20)
    with layer('move'), made() as k:
        z = q(-70, 0); plate('s', ring(sx - 13, sx + 13, sy - 4.4, sy + 4.4, 3.4), z - 1.5, z + 5.0, M['gloss'], 1.1, res=5)
        for i in range(6): plate('s', ring(sx - 8 + i * 3.2 - 0.6, sx - 8 + i * 3.2 + 0.6, sy - 3, sy + 3, 0.55), z + 4.6, z + 5.8, M['gloss'], 0.4)
    fuse('DECK.slide', k.new, (sx, sy, z + 3))

# ---------------------------------------------------------------- the handle
def stadium(a, r, over=70.0):
    """how far the housing of the handle reaches in a direction: a half circle below, straight sides above"""
    c, s = abs(math.cos(a)), math.sin(a); return r if s <= 0 else min(r / max(c, 1e-6), over / max(s, 1e-6))
def bay():
    """the housing the handle stands in: a U of silver round a deep black dish"""
    A = np.concatenate([np.linspace(-math.pi, 0, 73), np.linspace(0, math.pi, 61)[1:-1]]); rings = []
    for a in A:
        R_ = stadium(a, 60.3); up = float(S(-0.2, 0.7, math.sin(a))); i0 = 51.2 if math.sin(a) <= 0 else min(R_ - 9, 51.2 + 4 * up)
        sec = [(i0, FACE + 6, 0), (i0 + 0.8, FACE + 26, 0.9), (i0 + 2.2, FACE + 27.4, 0.8), (R_ - 3.4, FACE + 25.0, 1.6), (R_ - 0.3, FACE + 20.6, 1.4), (R_, FACE + 5, 0.5), (R_ - 1, FACE - 2, 0), (i0 + 3, FACE - 2, 0)]
        rings.append([(HX + d * math.cos(a), HY + d * math.sin(a), z) for d, z in curl(sec)])
    solid('bay', rings, M['silver'], close=True)
    lathe('dish', [(55.5, 23), (52.0, 21.6), (50.8, 19), (49.8, 9), (48.6, 6.6), (47.2, 6.0), (0.001, 6.0)], M['shade'], (HX, HY, FACE), 128)
    # fins of the moulding run down the wall of the dish
    for i in range(40):
        a = -math.pi + (i + 0.5) * math.pi / 20; o = box('fin', 48.9, 51.2, -0.45, 0.45, 7, 19, M['shade'], 0.3); o.matrix_basis = Matrix.Translation((HX * K, HY * K, FACE * K)) @ Matrix.Rotation(a, 4, 'Z') @ o.matrix_basis
    for i in range(4): a = (i + 0.5) * math.pi / 2; bolt(HX + 42.4 * math.cos(a), HY + 42.4 * math.sin(a), FACE + 6.1, 1.9)
    label('handle-scale', HX, HY, FACE + 6.14, 95)
def handle():
    bay()
    at = (HX - 4, HY, FACE + 4); R = Matrix.Rotation(0.18, 4, 'Y')
    with placed(at, R):
        # neck: a rounded square at the foot, a waist, a collar
        A = np.linspace(0, 2 * math.pi, 97)[:-1]; prof = [(38, 0), (37.6, 4), (37.2, 5), (36.8, 7), (35.4, 14), (33.8, 22), (33.2, 29), (34.6, 36), (37, 42), (38.4, 45), (38.6, 46.4), (38.2, 47), (37.4, 47), (37.4, 48.4), (38, 48.6), (38, 50), (30, 50)]
        q = [prof[0]]
        for a, b in zip(prof, prof[1:]): q += [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in (0.33, 0.67, 1)]
        V = np.array([[(r_ * (1 + 0.05 * S(34, 6, h) * (np.abs(np.cos(2 * a)) ** 3) - 0.03 * S(6, 16, h) * S(44, 30, h) * abs(math.cos(4 * a)) ** 4) * math.cos(a), r_ * (1 + 0.05 * S(34, 6, h) * (np.abs(np.cos(2 * a)) ** 3) - 0.03 * S(6, 16, h) * S(44, 30, h) * abs(math.cos(4 * a)) ** 4) * math.sin(a), h) for r_, h in q] for a in A], float)
        grid('HANDLE.neck', V, M['gloss'], cu=True)
        lathe('hood', [(33.6, 57), (33.6, 60), (32.0, 60.4), (20, 58)][::-1], M['gloss'], n=96)
        with placed((0, 0, 3.7), Matrix.Scale(0.94, 3)): dome()
    with layer('move'):
        with made() as k, placed(at, R):
            with placed((-37, -21, 38), Matrix.Rotation(0.5, 4, 'Z')):
                plate('s', ring(-4.5, 4.5, -10, 10, 4), -6, 6, M['gloss'], 1.6, res=5)
                for i in range(4): plate('s', ring(-2.6, 2.6, -5 + i * 3.2 - 0.5, -5 + i * 3.2 + 0.5, 0.5), 5.5, 6.6, M['gloss'], 0.3)
        w = Matrix.Translation(at) @ R; p = lambda v: tuple(w @ Vector(v)); fuse('HANDLE.stop', k.new, p((-36, -20, 38)), R.to_3x3())
        with made() as k, placed(at, R), placed((0, 0, 51)): turning()
        fuse('HANDLE', k.new, p((0, 0, 51)), R.to_3x3())
def turning():
    """a thin plated shell round the cap; three hooked horns for the fingers, its back edge cut in waves"""
    A = np.linspace(0, 2 * math.pi, 289)[:-1]; at_ = (96, 214, 332)
    turn_ = lambda a, c: (math.degrees(a) - c + 180) % 360 - 180
    # steep and hollow on the side the finger pushes, long and soft on the other
    lug = lambda a: max(float(S(-6, -0.5, turn_(a, c)) * (1 - np.clip(turn_(a, c) / 54, 0, 1)) ** 1.6) for c in at_)
    pet = lambda a: max(float(S(50, 0, abs(turn_(a, c) - 12))) for c in at_)
    out = []
    for a in A:
        g, p = lug(a), pet(a); b = -1 - 8.5 * p; top = 36.4
        # a round back that stands furthest out near the front, so that the claw shows beside the ring from straight ahead
        side = [(top + 0.6 + 12.4 * g * (math.sin(math.pi * min(1, 0.06 + t * 0.9)) ** 0.6 * (0.55 + 0.47 * t)) + 0.5 * t, b + 2 + (15.4 - b) * t) for t in np.linspace(0.04, 0.96, 17)]
        o = [(34.4, b + 1.2), (35.4, b), (36.4, b + 0.6), (36.8, b + 2)] + side + [(37.5 + 2.6 * g, 17.6), (37.1 + 1.4 * g, 19.0), (36.0, 20.0), (35.2, 20.3), (34.4, 19.8), (34.1, 18.8), (34.0, 14), (34.0, b + 3)]
        out.append([(r * math.cos(a), r * math.sin(a), h) for r, h in o])
    # the ring is plated, the claws are blasted before plating: they take light from everywhere
    out = np.array(out); g_ = np.array([lug(a) for a in A]); claw = np.zeros((len(A), out.shape[1]), bool); claw[:, 4:21] = (np.minimum(g_, np.roll(g_, -1)) > 0.03)[:, None]
    grid('h', out, M['horn'], cu=True, cv=True, keep=~claw); grid('h', out, M['claw'], cu=True, cv=True, keep=claw)
def dome():
    """a deep clear cap, fluted inside; under it a compass rose over a dark dial"""
    z0 = 62; R0, H = 34.2, 25
    prof = [(R0, -3), (R0, 0)] + [(R0 * math.cos(t) ** 0.94, H * math.sin(t)) for t in np.linspace(0.05, math.pi / 2, 30)]; prof[-1] = (0.001, H)
    lathe('HANDLE.cap', prof, M['clear'], (0, 0, z0), 128)
    lathe('cap foot', [(R0 - 2.6, 0), (R0, -3)][::-1], M['clear'], (0, 0, z0), 128)
    A = np.linspace(0, 2 * math.pi, 289)[:-1]; T = np.linspace(0, math.pi / 2 - 0.02, 22)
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
        star(17, 4.6, 5.5, M['foil'], math.pi / 4, 4, 1); star(22.6, 6.0, 11, M['brass'], 0, 4, 1.4)
        lathe('hub', [(3.0, 9), (3.0, 14.6), (2.5, 15.8), (1.2, 16.6), (0.001, 16.8)], M['orange'], n=32); lathe('hub seat', [(4.0, 8), (4.0, 13.4), (3.5, 14), (3.0, 13.6)], M['chrome'], n=32)
def star(r1, r0, h, m, turn, k, z=0):
    """points with a ridge, standing on a low skirt"""
    n = 2 * k; P = [((r1 if i % 2 == 0 else r0) * math.sin(math.pi * i / k + turn), (r1 if i % 2 == 0 else r0) * math.cos(math.pi * i / k + turn)) for i in range(n)]
    V = [(x, y, z + 0.6) for x, y in P] + [(x, y, z) for x, y in P] + [(0, 0, z + h)]
    F = [(n * 2, (i + 1) % n, i) for i in range(n)]; o = mesh('rose', V, F, m, smooth=False); b = o.modifiers.new('b', 'BEVEL'); b.width = 0.02; b.segments = 2; b.limit_method = 'ANGLE'
    mesh('rose', V, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], m, smooth=False)

# ---------------------------------------------------------------- the foot
def foot():
    X = np.linspace(-258, 258, 160); Y = np.linspace(BOT + 1, FOOT - 1, 42); x, y = np.meshgrid(X, Y, indexing='ij')
    e = rr(x, y, -258, 258, BOT + 1, FOOT - 1, 5); z = FACE + 2 - 4 * S(-3, 0, e) ** 2
    f = rr(x, y, -234, 234, BOT + 10, FOOT - 9, 10); z = z - 2.4 * S(0, -1.6, f)
    # broad blades fan out from the middle, as the frazil lies on new ice
    q = (x / (30 + 0.5 * (y - BOT)) + 0.02 * y) % 1; z = z + 1.5 * S(-3, -9, f) * S(0, 0.12, q) * (1 - q) ** 0.8
    grid('foot', np.stack([x, y, z], -1), M['foot'])
    for sx in (-1, 1):
        for yy in (BOT + 13, FOOT - 14): bolt(sx * 246, yy, FACE + 2.0, 3.1)
    box('sticker bed', 124, 222, BOT + 13, BOT + 31, FACE, FACE + 1.7, M['foot'], 0.4); label('sticker-serial', 196, BOT + 22, FACE + 1.78, 40); label('sticker-check', 160, BOT + 22, FACE + 1.78, 11); label('sticker-lot', 137, BOT + 22, FACE + 1.78, 19)
    box('foot shelf', -257, 257, FOOT - 2, FOOT + 1.5, -6, FACE + 1.5, M['grain'], 0.6)
def cheeks():
    """the side members of the door carried down beside the trays"""
    for k in (-1, 1):
        P = way([(-237, 65, 240, 0), (-290, 74, 243, 30), (-330, 68, 243, 20), (FOOT + 1.5 if k < 0 else -334, 52 if k < 0 else 68, 245, 0)], 4); rings = []
        for y, t, a in P:
            w = 259.8 - a; rings.append([(k * u, y, z) for u, z in curl([(259.8, FACE - 1, 0), (259.8, 45.6, 0.4), (259, 46.6, 0.2), (259, 47.6, 0.2), (259.8, 48.6, 0.4), (259.6, t - 1.2, 0.9), (259.8 - 0.22 * w, t + 0.6, 0.9), (a + 0.4 * w, t - 7, 0.5), (a + 0.38 * w, t - 8, 0.3), (a + 0.6, FACE + 12, 0.7), (a, FACE + 10.6, 0.5), (a, FACE - 1, 0)])])
        solid('cheek', rings, M['silver'])
def door():
    """the lower half of the door behind it all"""
    box('door', -259, 259, FOOT + 1, -312, FACE - 12, FACE - 2.5, M['grain'], 1.0); box('door', -259, 259, -313, FR['ice'] + 1, FACE - 14, FACE - 9, M['grain'], 0.6)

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
    dg = bpy.context.evaluated_depsgraph_get(); q = {}
    for o in bpy.data.objects:
        if o not in was and o.type in ('MESH', 'CURVE') and not o.name.startswith('DECK.balls'): k = o.name.split('.0')[0]; q[k] = q.get(k, 0) + sum(len(p.vertices) - 2 for p in o.evaluated_get(dg).to_mesh().polygons)
    print('AURORA deck triangles', sum(q.values()), sorted(((v, k) for k, v in q.items()), reverse=True)[:14])
def clears(was):
    """the least room round the handle through its whole turn"""
    from mathutils.bvhtree import BVHTree
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); h = bpy.data.objects['HANDLE']; pts = [v.co.copy() for v in h.data.vertices][::3]; V, F = [], []; names = []
    for o in bpy.data.objects:
        if o in was or o == h or o.type not in ('MESH', 'CURVE') or o.name.startswith(('HANDLE.cap', 'HANDLE.neck', 'cap', 'hood', 'dial', 'DECK.balls')): continue
        c = [o.matrix_world @ Vector(q) for q in o.bound_box]
        if max(q.x for q in c) < 11 or max(q.y for q in c) < -47 or min(q.y for q in c) > -30: continue
        me = o.evaluated_get(dg).to_mesh(); k = len(V); V += [o.matrix_world @ v.co for v in me.vertices]; F += [tuple(k + i for i in p.vertices) for p in me.polygons]; names += [o.name] * len(me.polygons)
    t = BVHTree.FromPolygons(V, F); worst = []
    for a in range(0, 118, 9):
        m = h.matrix_basis @ Matrix.Rotation(-math.radians(a), 4, 'Z'); out = [q for q in (m @ p for p in pts) if (q - m.translation).length > 3.9]
        d = min(((t.find_nearest(q)[3], names[t.find_nearest(q)[2]], [round(c / K) for c in q]) for q in out), key=lambda q: q[0]); worst.append((round(d[0] / K, 1), a, d[1], d[2]))
    print('AURORA handle clears by mm (turn, next to, where)', sorted(worst)[:4])
def build():
    was = set(bpy.data.objects); materials(); door(); cheeks(); upper(); wheel(); lower(); handle(); foot()
    if os.environ.get('AURORA_BALLS', '1') != '0':
        with layer('move'): balls()
    if os.environ.get('AURORA_TURN'): o = bpy.data.objects['HANDLE']; o.matrix_basis = o.matrix_basis @ Matrix.Rotation(-math.radians(float(os.environ['AURORA_TURN'])), 4, 'Z')
    if os.environ.get('AURORA_COUNT'): count(was); clears(was)

