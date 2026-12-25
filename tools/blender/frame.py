"""The outer frame and the door of machine p1: beams, hinges, lock, speakers, the opening with its glass, and the ice with its lamps."""
import bmesh, numpy as np
from mathutils import Matrix, noise
from mathutils.geometry import delaunay_2d_cdt
from kit import *
import kit

F = DATA['frame']
X, TOP, BOTTOM, FACE = F['half'], F['top'], F['bottom'], F['face']
HI, RO = F['high'], F['opening']
# aurora.py shows the lamps coloured as the game does at rest, to judge the picture; the game's own pictures (bake.py) are taken in white
LOOK = not any('bake' in a for a in __import__('sys').argv)
TINT = [(0.05, 0.3, 1), (0.03, 0.55, 0.95), (0.04, 0.95, 0.5), (0.06, 0.32, 1), (0.06, 0.32, 1), (0.04, 0.95, 0.5), (0.03, 0.55, 0.95), (0.05, 0.3, 1)]

# ---------------------------------------------------------------- shapes

def mesh(name, vs, fs, m, smooth=False, at=(0, 0, 0)):
    me = bpy.data.meshes.new(name); me.from_pydata([(x * K, y * K, z * K) for x, y, z in vs], [], fs); me.update()
    if smooth: me.shade_smooth()
    return obj(bpy.data.objects.new(name, me), m, at)

def stadium(r, n=64):
    """the opening's outline moved out: half circles of radius r round (0, +-HI)"""
    return [(r * math.cos(a), HI + r * math.sin(a)) for a in [math.pi * i / n for i in range(n + 1)]] + [(r * math.cos(a), -HI + r * math.sin(a)) for a in [math.pi + math.pi * i / n for i in range(n + 1)]]

def ring(name, prof, m, n=96, closed=True):
    """a profile [(radius, z)] carried round the opening"""
    k = 2 * n + 2; vs = []; fs = []
    for r, z in prof: vs += [(x, y, z) for x, y in stadium(r, n)]
    for j in range(len(prof) if closed else len(prof) - 1):
        a = j * k; b = (j + 1) % len(prof) * k
        for i in range(k): i2 = (i + 1) % k; fs.append((a + i, a + i2, b + i2, b + i))
    o = mesh(name, vs, fs, m); o.data.shade_smooth(); e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(38); return o

def curl(prof, r, n=4):
    """a profile with its corners rounded"""
    out = []
    for i, p in enumerate(prof):
        p = Vector(p); a = Vector(prof[i - 1]) - p; b = Vector(prof[(i + 1) % len(prof)]) - p
        k = min(r, a.length * 0.45, b.length * 0.45); a = p + a.normalized() * k; b = p + b.normalized() * k
        for j in range(n + 1): t = j / n; q = a * (1 - t) ** 2 + p * 2 * t * (1 - t) + b * t * t; out.append((q.x, q.y))
    return out

def turned(pts): return pts if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) > 0 else pts[::-1]

def inset(pts, d):
    """a polygon moved inwards by d (outwards when negative)"""
    pts = turned(pts); out = []; n = len(pts)
    for i in range(n):
        p, a, b = Vector(pts[i]), Vector(pts[i - 1]), Vector(pts[(i + 1) % n]); u = (p - a).normalized(); v = (b - p).normalized()
        nu, nv = Vector((-u.y, u.x)), Vector((-v.y, v.x)); s = nu + nv; k = max(0.35, 1 + nu.dot(nv)); q = p + s * (d / k); out.append((q.x, q.y))
    return out

def solid(pts, levels, name='solid'):
    """a closed body whose outline is moved in by `d` at height z: levels [(d, z)] from the bottom up. No material yet: for cutting"""
    pts = turned(pts); n = len(pts); vs = []; fs = []
    for d, z in levels: vs += [(x, y, z) for x, y in inset(pts, d)]
    for j in range(len(levels) - 1):
        for i in range(n): i2 = (i + 1) % n; fs.append((j * n + i, j * n + i2, j * n + n + i2, j * n + n + i))
    me = bpy.data.meshes.new(name); me.from_pydata([(x * K, y * K, z * K) for x, y, z in vs], [], fs + [tuple(range(n))[::-1], tuple(range((len(levels) - 1) * n, len(levels) * n))])
    return me

def hull(pts):
    b = bmesh.new()
    for p in pts: b.verts.new([c * K for c in p])
    r = bmesh.ops.convex_hull(b, input=b.verts); bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS')
    bmesh.ops.dissolve_limit(b, angle_limit=0.02, verts=b.verts, edges=b.edges); bmesh.ops.recalc_face_normals(b, faces=b.faces)
    me = bpy.data.meshes.new('hull'); b.to_mesh(me); b.free(); return me

def shrink(me, t):
    """the points of a convex body whose faces are moved in by t"""
    P = np.array([(*p.normal, p.normal.dot(p.center) / K - t) for p in me.polygons]); n = len(P)
    i, j, k = [a.ravel() for a in np.meshgrid(*[np.arange(n)] * 3, indexing='ij')]; s = (i < j) & (j < k); i, j, k = i[s], j[s], k[s]
    A = np.stack([P[i, :3], P[j, :3], P[k, :3]], 1); d = np.stack([P[i, 3], P[j, 3], P[k, 3]], 1); ok = np.abs(np.linalg.det(A)) > 1e-3
    v = np.linalg.solve(A[ok], d[ok][..., None])[..., 0]; v = v[(v @ P[:, :3].T <= P[:, 3] + 1e-3).all(1)]
    return [tuple(q) for q in np.unique(v.round(3), axis=0)]

def cut(base, others, how, name='cut'):
    """base joined with, cut by or limited to the other bodies"""
    if not others: return base
    c = bpy.data.collections.new('cut'); a = bpy.data.objects.new(name, base); tmp = [a]; bpy.context.collection.objects.link(a)
    for me in others: o = bpy.data.objects.new('t', me); c.objects.link(o); tmp.append(o)
    bpy.context.scene.collection.children.link(c)
    b = a.modifiers.new('b', 'BOOLEAN'); b.operation = how; b.operand_type = 'COLLECTION'; b.collection = c; b.solver = 'MANIFOLD'
    out = bpy.data.meshes.new_from_object(a.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    for o in tmp: bpy.data.objects.remove(o)
    bpy.data.collections.remove(c); return out

def tidy(me, angle=0.5, near=0.04):
    b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=near * K)
    bmesh.ops.dissolve_limit(b, angle_limit=math.radians(angle), verts=b.verts, edges=b.edges); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free(); me.materials.clear(); return me

def round_off(o, r, seg=2, angle=18):
    o.data.shade_smooth(); b = o.modifiers.new('r', 'BEVEL'); b.width = r * K; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(angle); b.harden_normals = True; b.use_clamp_overlap = True
    return o

def body(name, me, m, r=0.6, seg=3): return round_off(obj(bpy.data.objects.new(name, tidy(me)), m), r, seg)

def inside(p, pts):
    x, y = p; c = False
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0: c = not c
    return c

def gap_to(p, pts):
    """distance to a polygon's line"""
    q = Vector(p); best = 1e9
    for a, b in zip(pts, pts[1:] + pts[:1]):
        a, b = Vector(a), Vector(b); d = b - a; t = max(0, min(1, (q - a).dot(d) / max(d.length_squared, 1e-9))); best = min(best, (q - a - d * t).length)
    return best

def fracture(name, pts, z, m, rnd, lo=3.5, hi=15.0, high=4.5, thick=2.4, edge_step=6.0):
    """a sheet of broken ice over an outline: facets from small to large in clouds, both faces alike, so that every break shows as a bright double line"""
    pts = turned(pts); xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; edge = []; seed = Vector((rnd.uniform(0, 99), rnd.uniform(0, 99), 0))
    for a, b in zip(pts, pts[1:] + pts[:1]):
        n = max(1, round(math.dist(a, b) / edge_step)); edge += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    got = []
    for _ in range(5000):
        q = (rnd.uniform(min(xs), max(xs)), rnd.uniform(min(ys), max(ys))); r = lo + (hi - lo) * max(0, min(1, 0.5 + 0.9 * noise.noise(Vector((q[0], q[1], 0)) / 19 + seed))) ** 1.4
        if inside(q, pts) and gap_to(q, pts) > lo * 0.6 and all((q[0] - x) ** 2 + (q[1] - y) ** 2 > (0.5 * (r + s)) ** 2 for x, y, s in got): got.append((*q, r))
    n = len(edge); v2, _, tris, *_ = delaunay_2d_cdt([Vector(p) for p in edge] + [Vector(g[:2]) for g in got], [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-4)
    k = len(v2); lift = [0 if i < n else rnd.uniform(-1, 1) * high * min(1, 0.35 + (got[i - n][2] if i - n < len(got) else lo) / hi) for i in range(k)]
    vs = [(p.x, p.y, z(p.x, p.y) + lift[i]) for i, p in enumerate(v2)] + [(p.x, p.y, z(p.x, p.y) + lift[i] * 0.94 - thick) for i, p in enumerate(v2)]
    return mesh(name, vs, [tuple(q) for q in tris] + [(a + k, c + k, b + k) for a, b, c in tris] + [(i, i + k, (i + 1) % n + k, (i + 1) % n) for i in range(n)], m)

def loft(name, rings, mats, crease=30, caps=True, pick=None):
    """a smooth body through closed rings of points, all of one count: `pick(i, j)` says which material lies between points j and j + 1 after ring i"""
    n = len(rings[0]); fs = []; look = []
    for i in range(len(rings) - (1 if caps else 0)):
        a = i * n; b = (i + 1) % len(rings) * n
        for j in range(n): j2 = (j + 1) % n; fs.append((a + j, a + j2, b + j2, b + j)); look.append(pick(i, j) if pick else 0)
    if caps: fs += [tuple(range(n))[::-1], tuple(range((len(rings) - 1) * n, len(rings) * n))]; look += [0, 0]
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(c * K for c in p) for r in rings for p in r], [], fs)
    mats = mats if isinstance(mats, (list, tuple)) else [mats]
    for m in mats: me.materials.append(m)
    me.polygons.foreach_set('material_index', look)
    b = bmesh.new(); b.from_mesh(me); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(crease)); return obj(bpy.data.objects.new(name, me), None)

def carve(o, bodies):
    """holes cut into a finished body, which keeps its materials"""
    c = bpy.data.collections.new('carve'); bpy.context.scene.collection.children.link(c); tmp = []
    for me in bodies: q = bpy.data.objects.new('t', me); c.objects.link(q); tmp.append(q)
    b = o.modifiers.new('b', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.operand_type = 'COLLECTION'; b.collection = c; b.solver = 'MANIFOLD'
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(30))
    for q in tmp: bpy.data.objects.remove(q)
    bpy.data.collections.remove(c); return o

def relief(outline, z_edge, points, base, lines=(), name='relief'):
    """a faceted plate: its outline at z_edge (a number or a list), then points (x, y, z) joined by flat faces; `lines` are ridges, pairs of points"""
    pts = turned(outline); ze = z_edge if isinstance(z_edge, (list, tuple)) else [z_edge] * len(pts)
    if pts != list(outline): ze = list(ze)[::-1]
    n = len(pts); flat = [Vector(p) for p in pts] + [Vector(p[:2]) for p in points]
    v2, _, tris, *_ = delaunay_2d_cdt(flat, [(i, (i + 1) % n) for i in range(n)] + [(a + n, b + n) for a, b in lines], [], 1, 1e-4)
    top = [(p.x, p.y, ze[i] if i < n else points[min(i - n, len(points) - 1)][2]) for i, p in enumerate(v2)]; k = len(top)
    vs = top + [(x, y, base) for x, y in pts]; fs = [tuple(q) for q in tris] + [(k + i, k + (i + 1) % n, (i + 1) % n, i) for i in range(n)] + [tuple(range(k, k + n))[::-1]]
    me = bpy.data.meshes.new(name); me.from_pydata([(x * K, y * K, z * K) for x, y, z in vs], [], fs); return me

# ---------------------------------------------------------------- materials

class Stuff: pass

def wear(m, lo, hi, scale=0.22):
    """gloss that drifts slowly over a part, a little duller where fingers and cloths go"""
    n = m.node_tree.nodes; l = m.node_tree.links; co = n.new('ShaderNodeTexCoord'); tx = n.new('ShaderNodeTexNoise'); mr = n.new('ShaderNodeMapRange')
    tx.inputs['Scale'].default_value = scale; tx.inputs['Detail'].default_value = 1.5; mr.inputs['From Min'].default_value = 0.35; mr.inputs['From Max'].default_value = 0.65; mr.inputs['To Min'].default_value = lo; mr.inputs['To Max'].default_value = hi
    l.new(co.outputs['Object'], tx.inputs['Vector']); l.new(tx.outputs[0], mr.inputs[0]); l.new(mr.outputs[0], n['Principled BSDF'].inputs['Roughness']); return m

def hairlines(m, much, scale=9.0, turns=(0.5, -0.9, 1.9)):
    """fine scratches that lie in a few directions, seen only in the gloss"""
    n = m.node_tree.nodes; l = m.node_tree.links; s = n['Principled BSDF'].inputs['Roughness']; co = n.new('ShaderNodeTexCoord'); old = s.links[0].from_socket if s.links else None; base = s.default_value
    for i, a in enumerate(turns):
        mp = n.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, a); mp.inputs['Scale'].default_value = (0.35, scale, 1); mp.inputs['Location'].default_value = (i * 7.3, i * 3.1, 0); x = n.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = 4; x.inputs['Detail'].default_value = 3
        q = n.new('ShaderNodeMapRange'); q.inputs[1].default_value = 0.64; q.inputs[2].default_value = 0.72; q.inputs[4].default_value = much; ad = n.new('ShaderNodeMath'); ad.inputs[0].default_value = base
        l.new(co.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], x.inputs['Vector']); l.new(x.outputs[0], q.inputs[0]); l.new(q.outputs[0], ad.inputs[1])
        if old: l.new(old, ad.inputs[0])
        old = ad.outputs[0]
    l.new(old, s); return m

def dust(m, much=0.3):
    """what cloths do not reach: grey bloom on faces that look up, in clouds and specks"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; g = n.new('ShaderNodeNewGeometry'); x = n.new('ShaderNodeSeparateXYZ'); up = n.new('ShaderNodeMapRange'); up.inputs[1].default_value = 0.35; up.inputs[2].default_value = 0.95
    co = n.new('ShaderNodeTexCoord'); c = n.new('ShaderNodeTexNoise'); c.inputs['Scale'].default_value = 4.5; c.inputs['Detail'].default_value = 8; r = n.new('ShaderNodeMapRange'); r.inputs[1].default_value = 0.38; r.inputs[2].default_value = 0.68; r.inputs[4].default_value = much
    k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; l.new(g.outputs['True Normal'], x.inputs[0]); l.new(x.outputs[1], up.inputs[0]); l.new(co.outputs['Object'], c.inputs['Vector']); l.new(c.outputs[0], r.inputs[0]); l.new(up.outputs[0], k.inputs[0]); l.new(r.outputs[0], k.inputs[1])
    for name, soft_ in (('Base Color', (0.36, 0.35, 0.33, 1)), ('Metallic', 0), ('Roughness', 0.85)):
        s = b.inputs[name]; old = s.links[0].from_socket if s.links else None; q = n.new('ShaderNodeMix'); q.data_type = 'RGBA' if name == 'Base Color' else 'FLOAT'; i = (6, 7, 2) if name == 'Base Color' else (2, 3, 0)
        q.inputs[i[0]].default_value = s.default_value; q.inputs[i[1]].default_value = soft_
        if old: l.new(old, q.inputs[i[0]])
        l.new(k.outputs[0], q.inputs[0]); l.new(q.outputs[i[2]], s)
    return m

def flake(name, color, metal, r, coat=0.0, grain=0.05):
    """lacquer with metal in it over a moulded part: fine glitter, orange peel, gloss that differs from place to place"""
    m = mat(name, Base_Color=(*color, 1), Metallic=metal, Coat_Weight=coat, Coat_Roughness=0.06); wear(m, r, r * 1.22)
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; co = n.new('ShaderNodeTexCoord')
    v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 55; w = n.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = 7
    b1 = n.new('ShaderNodeBump'); b1.inputs['Strength'].default_value = 0.05; b1.inputs['Distance'].default_value = 0.02
    nm = n.new('ShaderNodeVectorMath'); nm.operation = 'SUBTRACT'; nm.inputs[1].default_value = (0.5,) * 3; sc = n.new('ShaderNodeVectorMath'); sc.operation = 'SCALE'; sc.inputs['Scale'].default_value = grain
    ad = n.new('ShaderNodeVectorMath'); ad.operation = 'ADD'; nz = n.new('ShaderNodeVectorMath'); nz.operation = 'NORMALIZE'
    for q in (v, w): l.new(co.outputs['Object'], q.inputs['Vector'])
    l.new(w.outputs[0], b1.inputs['Height']); l.new(v.outputs['Color'], nm.inputs[0]); l.new(nm.outputs[0], sc.inputs[0]); l.new(sc.outputs[0], ad.inputs[0]); l.new(b1.outputs[0], ad.inputs[1]); l.new(ad.outputs[0], nz.inputs[0]); l.new(nz.outputs[0], b.inputs['Normal'])
    l.new(b1.outputs[0], b.inputs['Coat Normal']); return m

def glowing(name, tint, milk, r):
    """resin that passes the picture behind it and also shines where light falls into it: `milk` is the share that scatters"""
    m = clear(name, tint, 1.5, r, 0.05); n = m.node_tree.nodes; l = m.node_tree.links; out = n['Material Output']; old = out.inputs[0].links[0].from_socket
    t = n.new('ShaderNodeBsdfTranslucent'); t.inputs[0].default_value = (0.82, 0.93, 1, 1); d = n.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (0.8, 0.92, 1, 1)
    a = n.new('ShaderNodeMixShader'); a.inputs[0].default_value = 0.35; b = n.new('ShaderNodeMixShader'); b.inputs[0].default_value = milk
    l.new(t.outputs[0], a.inputs[1]); l.new(d.outputs[0], a.inputs[2]); l.new(old, b.inputs[1]); l.new(a.outputs[0], b.inputs[2]); l.new(b.outputs[0], out.inputs[0]); return m

def lit_deep(m, depth=8):
    """light that has turned about in the resin `depth` times counts as scattered: cut off there it would leave black splinters"""
    n = m.node_tree.nodes; l = m.node_tree.links; out = n['Material Output'].inputs[0]; old = out.links[0].from_socket
    p = n.new('ShaderNodeLightPath'); g = n.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = depth; d = n.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (0.6, 0.74, 0.85, 1); x = n.new('ShaderNodeMixShader')
    l.new(p.outputs['Ray Depth'], g.inputs[0]); l.new(g.outputs[0], x.inputs[0]); l.new(old, x.inputs[1]); l.new(d.outputs[0], x.inputs[2]); l.new(x.outputs[0], out); return m

def pane(name):
    """a glass pane as one sheet: nothing but its reflection, and a trace of green"""
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links; n.clear()
    out = n.new('ShaderNodeOutputMaterial'); t = n.new('ShaderNodeBsdfTransparent'); t.inputs[0].default_value = (0.972, 0.985, 0.978, 1); g = n.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = 0.01
    f = n.new('ShaderNodeFresnel'); f.inputs[0].default_value = 1.5; k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = 1.7; x = n.new('ShaderNodeMixShader')
    # Blender turns the index round behind a face, as if the light were leaving solid glass: one sheet would mirror all that comes slantwise
    b = n.new('ShaderNodeNewGeometry'); i = n.new('ShaderNodeMath'); i.operation = 'MULTIPLY_ADD'; i.inputs[1].default_value = 1 / 1.5 - 1.5; i.inputs[2].default_value = 1.5; l.new(b.outputs['Backfacing'], i.inputs[0]); l.new(i.outputs[0], f.inputs[0])
    l.new(f.outputs[0], k.inputs[0]); l.new(k.outputs[0], x.inputs[0]); l.new(t.outputs[0], x.inputs[1]); l.new(g.outputs[0], x.inputs[2]); l.new(x.outputs[0], out.inputs[0]); return m

def stuff():
    s = Stuff()
    s.silver = flake('silver', (0.68, 0.705, 0.74), 0.88, 0.27, 0.5, 0.03)
    s.navy = flake('navy', (0.004, 0.017, 0.07), 0.25, 0.2, 1.0, 0.12)
    s.gloss = rough(mat('gloss', Base_Color=(0.006, 0.006, 0.008, 1), Coat_Weight=0.5, Coat_Roughness=0.03), 0.06, 0.2, 1.3)
    s.black = bump(rough(mat('grain', Base_Color=(0.016, 0.017, 0.019, 1)), 0.42, 0.6, 2), 26, 0.35, 0.006, 5)
    s.chrome = rough(mat('chrome', Base_Color=(0.86, 0.88, 0.9, 1), Metallic=1.0), 0.03, 0.12, 2.2)
    s.zinc = rough(bump(mat('zinc', Base_Color=(0.7, 0.71, 0.7, 1), Metallic=1.0), 2, 0.04, 0.01, 4, (1, 9, 1)), 0.2, 0.42, 3)
    s.alu = rough(bump(mat('alu', Base_Color=(0.68, 0.69, 0.7, 1), Metallic=1.0), 5, 0.12, 0.01, 6, (8, 0.3, 8)), 0.28, 0.46, 1)
    s.steel = mat('steel', Base_Color=(0.3, 0.31, 0.32, 1), Metallic=1.0, Roughness=0.34)
    s.plug = bump(mat('plug', Base_Color=(0.66, 0.66, 0.64, 1), Metallic=1.0, Roughness=0.24), 6, 0.03, 0.004, 5, (14, 0.6, 1))
    s.hole = mat('hole', Base_Color=(0.004, 0.004, 0.005, 1), Roughness=0.6)
    s.vapour = rough(mat('vapour', Base_Color=(0.88, 0.9, 0.93, 1), Metallic=1.0), 0.05, 0.16, 1.5)
    s.cup = rough(mat('cup', Base_Color=(0.8, 0.85, 0.9, 1)), 0.25, 0.45, 2)
    s.ice = glowing('ice', (0.88, 0.96, 1.0, 1), 0.0045, 0.012)
    s.drip = glowing('drip', (0.9, 0.97, 1.0, 1), 0.07, 0.02)
    s.frost = glowing('frost', (0.88, 0.96, 1.0, 1), 0.1, 0.3)
    s.sheet = clear('sheet.ice', (0.6, 0.85, 1, 1), 1.47, 0.03, 0.2)
    for m in (s.ice, s.frost, s.sheet, s.drip): lit_deep(m)
    s.led = mat('led', Base_Color=(0.85, 0.85, 0.82, 1), Roughness=0.4)
    s.ply = mat('ply', Base_Color=(0.55, 0.4, 0.24, 1), Roughness=0.62)
    s.slit = [glow('slit', TINT[2] if LOOK else (1, 1, 1), 9)] * 2
    s.ply2 = mat('ply2', Base_Color=(0.4, 0.27, 0.15, 1), Roughness=0.7)
    s.pane = pane('pane'); s.print = mat('scale', Base_Color=(0.62, 0.65, 0.68, 1), Metallic=0.6, Roughness=0.35)
    hairlines(s.plug, 0.3, 14); hairlines(s.gloss, 0.09); hairlines(s.silver, 0.07); hairlines(s.chrome, 0.12, 12)
    for m, a in ((s.silver, 0.14), (s.navy, 0.14), (s.gloss, 0.06), (s.black, 0.2)): dust(m, a)
    return s

# ---------------------------------------------------------------- the ice

FLOOR, BED = 36.0, 21.0  # where the resin sits on the door, and the lamps' board in its channel

def arc(r, a0, a1, up, n=14):
    c = HI if up else -HI; return [(r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), c + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

def shard(x, y, turn, length, wide, high, rnd, z0=FLOOR - 4):
    """one broken crystal lying on the frame, pointing along `turn`: a blunt root, a ridge off the middle, a sharp tip"""
    c, s = math.cos(turn), math.sin(turn); pts = []
    def put(u, v, z): pts.append((x + u * c - v * s, y + u * s + v * c, z))
    L, W = length / 2, wide / 2; j = lambda a: rnd.uniform(1 - a, 1 + a); e = rnd.choice((-1, 1)) * rnd.uniform(0.15, 0.5) * W; tip = rnd.uniform(-0.35, 0.35) * W; low = max(z0, FLOOR) + high * 0.22
    for z, k in ((z0, 1.0), (low, 0.93)):
        for u, v in ((-L, -W * 0.45), (-L * 0.9, W * 0.5), (-L * 0.1, W), (L * 0.42, W * 0.72), (L * (1.0 if z == z0 else 1.03), tip), (L * 0.3, -W * 0.86), (-L * 0.35, -W)): put(u * k * j(0.04), v * k * j(0.07), z)
    put(-L * rnd.uniform(0.45, 0.65), e * 0.4, FLOOR + high * rnd.uniform(0.7, 0.9)); put(L * rnd.uniform(0.02, 0.2), e, FLOOR + high); put(L * rnd.uniform(0.5, 0.66), (e + tip) * 0.6, FLOOR + high * rnd.uniform(0.6, 0.8))
    return hull(pts)

def ground(region, tall, rnd, step=24.0):
    """the broken floe between the crystals: few large flat faces. Returns the outside and, thinner by the wall, the inside"""
    pts = []; xs = [p[0] for p in region]; ys = [p[1] for p in region]
    for _ in range(900):
        q = (rnd.uniform(min(xs), max(xs)), rnd.uniform(min(ys), max(ys)))
        if inside(q, region) and gap_to(q, region) > step * 0.32 and all(math.dist(q, p) > step * rnd.uniform(0.75, 1.3) for p in pts): pts.append(q)
    z = [FLOOR + max(9, tall(p[1]) * rnd.uniform(0.3, 0.72)) for p in pts]; region = turned(region)
    return relief(region, [FLOOR + rnd.uniform(7, 12) for _ in region], [(*p, h) for p, h in zip(pts, z)], FLOOR), lambda wall: relief(region, FLOOR + 5, [(*p, h - wall * 1.15) for p, h in zip(pts, z)], FLOOR - 7)

def lump(name, region, floe, shards, s, rnd, wall=2.8, pocket=None, free=()):
    """one moulding: floe and crystals melted together within an outline, hollow behind, with the lamps' channel under it. The tips in `free` stand out over the outline"""
    outer = cut(floe[0], shards, 'UNION'); outer = cut(outer, [solid(region, [(0, FLOOR), (2.6, 160)])], 'INTERSECT')
    core = []; air = []
    for me in shards:
        if rnd.random() < 0.4:  # solid ones bend what lies behind, and have air caught in them
            c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices) / K; air += [(c.x + rnd.gauss(0, 5), c.y + rnd.gauss(0, 7), max(FLOOR + 4, c.z + rnd.uniform(-4, 1)), rnd.uniform(0.25, 0.55) if rnd.random() < 0.8 else rnd.uniform(0.7, 1.1)) for _ in range(rnd.randint(2, 7))]; continue
        q = shrink(me, wall)
        if len(q) > 3: core.append(hull([(x, y, z if z > FLOOR + 1 else FLOOR - 7) for x, y, z in q]))
    inner = cut(floe[1](wall), core, 'UNION'); inner = cut(inner, [solid(region, [(wall, FLOOR - 9), (wall + 2.6, 160)])], 'INTERSECT')
    if free: outer = cut(outer, list(free), 'UNION')
    if pocket: outer = cut(outer, [pocket], 'DIFFERENCE')
    me = tidy(cut(outer, [inner], 'DIFFERENCE'), 1.0, 0.7); o = obj(bpy.data.objects.new(name, me), s.ice); me.materials.append(s.frost)
    for p in me.polygons:
        if p.normal.z > 0.15 and 0.08 < p.area < 0.9 and rnd.random() < 0.1: p.material_index = 1
    vs = []; fs = []; n = 8
    for x, y, z, r in air:
        a = len(vs); vs += [(x + r * math.sin(math.pi * j / 6) * math.cos(2 * math.pi * i / n), y + r * math.sin(math.pi * j / 6) * math.sin(2 * math.pi * i / n), z + r * math.cos(math.pi * j / 6)) for j in range(1, 6) for i in range(n)] + [(x, y, z + r), (x, y, z - r)]
        fs += [(a + j * n + i, a + j * n + (i + 1) % n, a + (j + 1) * n + (i + 1) % n, a + (j + 1) * n + i) for j in range(4) for i in range(n)] + [(a + 5 * n, a + (i + 1) % n, a + i) for i in range(n)] + [(a + 5 * n + 1, a + 4 * n + i, a + 4 * n + (i + 1) % n) for i in range(n)]
    # turned inside out: they are air in the resin
    if vs: mesh('air', vs, fs, s.ice, True).data.flip_normals()
    return round_off(o, 0.75, 3)

def leds(chain, step=22.0):
    """points along a line, with the way it runs"""
    pts = []; left = step / 2
    for a, b in zip(chain, chain[1:]):
        d = math.dist(a, b)
        while left < d: pts.append((a[0] + (b[0] - a[0]) * left / d, a[1] + (b[1] - a[1]) * left / d, math.atan2(b[1] - a[1], b[0] - a[0]))); left += step
        left -= d
    return pts

def lamps(chains, group, s, step=21.0, power=4200, z=BED):
    """white LEDs along lines, all of one group: housings with a round window that shines"""
    pts = [p for c in chains for p in leds(c, step)]; n = 14; vs = []; fs = []; vs2 = []; fs2 = []
    for x, y, t in pts:
        c, q = math.cos(t), math.sin(t); a = len(vs)
        for zz, w in ((z, 2.6), (z + 1.5, 2.5)): vs += [(x + (u * c - v * q) * w, y + (u * q + v * c) * w, zz) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        fs += [(a + 4, a + 5, a + 6, a + 7)] + [(a + i, a + (i + 1) % 4, a + 4 + (i + 1) % 4, a + 4 + i) for i in range(4)]
        a = len(vs2)
        for r, zz in ((2.0, z + 1.5), (1.7, z + 2.1), (0.9, z + 2.4)): vs2 += [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), zz) for i in range(n)]
        fs2 += [(a + j * n + i, a + j * n + (i + 1) % n, a + (j + 1) * n + (i + 1) % n, a + (j + 1) * n + i) for j in range(2) for i in range(n)] + [tuple(range(a + 2 * n, a + 3 * n))]
    mesh('led', vs, fs, s.led); g = int(group[3:]); lamp(mesh('led.' + group, vs2, fs2, glow('led.' + group, TINT[g] if LOOK else (1, 1, 1), power)), group); return pts

RAIL = [(-236, 238), (-212, 238), (-150, 251.6), (-60, 252.2), (60, 252.2), (130, 251.6), (178, 246), (200, 244)]
def rail_at(y):
    """the silver member's inner edge: it widens softly towards the corners"""
    for (y0, x0), (y1, x1) in zip(RAIL, RAIL[1:]):
        if y0 <= y <= y1: t = (y - y0) / (y1 - y0); return x0 + (x1 - x0) * t * t * (3 - 2 * t)
    return RAIL[0][1] if y < RAIL[0][0] else RAIL[-1][1]
def along(y0, y1, d=0.8, step=6.0):
    n = max(1, round((y1 - y0) / step)); return [(rail_at(y) - d, y) for y in [y0 + (y1 - y0) * i / n for i in range(n + 1)]]

# the crystals of the right half: height angle (or y in the middle), distance, turn off the frame's line, length, width, height, whether the tip stands out over the black ring
LOW = [(-66, 242, 6, 92, 22, 30, 0), (-55, 250, -12, 96, 32, 46, 0), (-46, 266, 8, 118, 40, 54, 0), (-43, 238, 25, 72, 19, 32, 1), (-59, 238, 24, 66, 16, 24, 1), (-30, 236.5, 22, 60, 15, 34, 1), (-70, 236, 17, 60, 12, 18, 1), (-35, 249, -9, 104, 30, 56, 0), (-29, 243, 10, 58, 20, 44, 0), (-50, 292, -24, 84, 32, 42, 0), (-60, 268, -20, 76, 24, 36, 0)]
MID = [(-68, 243, 5, 84, 22, 42, 0), (-34, 247, -6, 92, 18, 50, 0), (-8, 237, 13, 66, 15, 40, 1), (22, 243, 4, 98, 21, 54, 0), (52, 249, -7, 72, 16, 47, 0), (74, 237, 9, 62, 15, 38, 0)]
UP = [(29, 241, -5, 98, 26, 50, 0), (37, 254, 10, 116, 36, 64, 0), (31, 237, 24, 66, 17, 40, 1), (43, 238, 28, 70, 18, 46, 1), (46, 249, -9, 112, 34, 66, 0), (49, 274, 5, 84, 30, 52, 0), (56, 239, 24, 76, 20, 52, 1), (61, 256, -7, 92, 30, 58, 0), (40, 274, -22, 72, 24, 44, 0)]

def crystals(k, rows, rnd, flat=False):
    out = ([], [])
    for a, r, d, l, w, h, over in rows:
        a += rnd.gauss(0, 5 if flat else 1.6); r += rnd.gauss(0, 1.2); d += rnd.gauss(0, 4); l *= rnd.uniform(0.86, 1.14); w *= rnd.uniform(0.85, 1.15); h *= rnd.uniform(0.86, 1.12)
        x, y, t = (r, a, math.pi / 2) if flat else (r * math.cos(math.radians(a)), math.copysign(HI, a) + r * math.sin(math.radians(a)), math.radians(a + 90))
        t += math.radians(d); out[over].append(shard(k * x, y, t if k > 0 else math.pi - t, l, w, h, rnd, 43.0 if over else FLOOR - 4))
    return out

def ice_right(k, s, seed):
    """the ice at one side, k = 1 right or -1 left: three mouldings one above the other"""
    rnd = random.Random(seed); flip = lambda pts: turned([(k * x, y) for x, y in pts]); foot = -198.6 if k > 0 else -234.6
    lower = arc(229, 288, 335.4, False, 16) + along(foot, -109.5)[::-1] + ([(226, foot - 4), (224.6, -234.6)] if k > 0 else []) + [(72, -234.6)]
    middle = arc(229, -20.0, 0, False, 6) + arc(229, 0, 19.6, True, 5) + along(-93.5, 90.5)[::-1]
    n = [i for i, p in enumerate(HORN) if p[1] > 243 and p[0] < 180][-1]; under = [p for p in inset(HORN, -0.9)[n:] if p[1] > 199 or p[0] < 243]
    upper = arc(229, 24.0, 62, True, 12) + [(120, 226.5), (150, 240), (171, 242.5)] + under + along(106.5, 197)[::-1]
    regions = {}
    for name, region, tall, rows in (('low', lower, lambda y: 36 + 14 * (y + 236) / 130, LOW), ('mid', middle, lambda y: 40, MID), ('up', upper, lambda y: 46 + 12 * (y - 100) / 130, UP)):
        region = flip(region); own, free = crystals(k, rows, rnd, rows is MID); lump('ICE.' + name, region, ground(region, tall, rnd, 17 if rows is MID else 25), own, s, rnd, free=free); regions[name] = region
    g = (lambda i: f'ice{7 - i}') if k > 0 else (lambda i: f'ice{i}'); side = lambda pts: [(k * x, y) for x, y in pts]
    low = lamps([side([(92, -226), (150, -210), (190, -190), (214, -168), (234, -132), (240, -114)]), side([(120, -227), (205, -224)] + ([(212, -200)] if k > 0 else [(228, -222)]) + [(230, -194), (243, -160), (246, -118)])], g(0), s)
    mid = lamps([side([(236, -90), (242, -80), (242, 78), (237, 88)])], g(1), s, 17)
    up = lamps([side([(241, 112), (236, 130), (222, 160), (196, 190), (164, 214), (128, 226)]), side([(246, 122), (243, 156), (232, 188), (204, 207), (172, 226)])], g(2), s)
    for name, pts in (('low', low), ('mid', mid), ('up', up)): channel(regions[name], s, rnd, pts)

def channel(region, s, rnd, lit):
    """behind a moulding: a dish whose silvered facets rise between the lamps, so that each stands in a pool of its own, and a sheet of broken ice before them"""
    r = inset(region, 1.4); me = solid(r, [(0, FLOOR - 0.6), (1.2, BED)])  # open upwards: seen from inside
    b = bmesh.new(); b.from_mesh(me); b.faces.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.faces[-1], b.faces[-2]], context='FACES_ONLY'); b.to_mesh(me); b.free(); obj(bpy.data.objects.new('tub', me), s.cup)
    far = lambda x, y: min(math.dist((x, y), p[:2]) for p in lit)
    o = fracture('mirror', inset(region, 2.0), lambda x, y: BED + 1.0 + 8.5 * min(1, max(0, far(x, y) - 3) / 11) ** 1.3, s.cup, rnd, 3.0, 8.0, 1.2, 0.4); o.data.materials.append(s.vapour)
    for p in o.data.polygons: p.material_index = int(rnd.random() < 0.14)
    o = fracture('core', inset(region, 3.2), lambda x, y: FLOOR - 0.5, s.sheet, rnd, 5, 19, 3.6); o.data.materials.append(s.frost)
    for p in o.data.polygons: p.material_index = int(rnd.random() < 0.25)

# ---------------------------------------------------------------- the crest with the seat of the title

SEAT = FACE + F['brow'] + 10.6  # where the title's plate stands

def seat():
    """the outline of the title's plate, whose letters and plate are made by art.py"""
    try: import art as prints; return [(x, y + F['title']['y']) for x, y in prints._shape().PLATE]
    except Exception: return [(-153, 279), (-124, 311), (124, 311), (153, 279), (120, 241), (-120, 241)]

# where they hang under the title, how long, how thick, how far they stand out: in clumps, no two alike
ICICLES = [(-117, 221, 27, 8, 13), (-108, 227, 36, 10, 17), (-99, 230, 20, 7, 12), (-24, 245, 24, 8, 13), (-14, 245, 34, 9, 16), (-6, 246, 17, 6, 11), (80, 236, 23, 8, 13), (89, 233, 38, 10, 17), (98, 230, 29, 9, 14)]

def icicle(x, y, length, wide, high, rnd, s):
    """one that has run down and frozen: a stout root, waists where it stopped and went on, a long tip that leans a little"""
    lean = rnd.uniform(-0.06, 0.06) - x * 0.0005; vs = []; n = 20; m = 26; p1, p2 = rnd.uniform(0, 6), rnd.uniform(0, 6)
    for j in range(m + 1):
        t = j / m; r = (1 - t) ** 0.85 * (0.62 + 0.38 * math.exp(-(t / 0.2) ** 2)) * (1 + 0.07 * math.sin(t * length / 5.5 * 2 * math.pi / 1.6 + p1) * (1 - t)) + 0.035 * math.sqrt(max(0, 1 - t ** 8)); cx = x + length * (t * lean + 0.012 * math.sin(t * 5 + p2)); cz = 43.4 + high * 0.55 * (0.45 + 0.55 * (1 - t))
        for i in range(n): a = 2 * math.pi * i / n; w = r * (1 + 0.06 * math.sin(3 * a + p1 + t * 2) + 0.04 * math.sin(5 * a + p2)); vs.append((cx + wide / 2 * w * math.cos(a), y - length * t, max(40.6, cz + high / 2 * w * math.sin(a))))
    fs = [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for j in range(m) for i in range(n)] + [tuple(range(n)), tuple(range(m * n, m * n + n))[::-1]]
    return mesh('ICE.icicle', vs, fs, s.drip, True)

def crest(s):
    rnd = random.Random(71); low = arc(229.4, 63, 117, True, 18)
    peak = [(-120, 228), (-150, 241.5), (-170, 243), (-170, 262), (-172, 300), (-165, 318), (-144, 309), (-126, 321), (-101, 312), (-72, 322), (-38, 313), (-9, 322), (4, 320), (33, 314), (58, 322), (92, 311), (118, 321), (139, 312), (163, 319), (172, 301), (170, 262), (170, 243), (150, 241.5), (120, 228)]
    region = turned(low + peak); sh = []
    plate = inset(turned(seat()), -1.1)
    for i in range(19):
        a = 2 * math.pi * (i + rnd.uniform(-0.3, 0.3)) / 19; c, q = math.cos(a), math.sin(a)
        x = 154 * math.copysign(abs(c) ** 0.5, c); y = 277 + 35 * math.copysign(abs(q) ** 0.6, q); far = abs(x) > 135
        sh.append(shard(x, y, math.atan2(q * (1.5 if far else 0.9), c) + rnd.gauss(0, 0.22), rnd.uniform(60, 90), rnd.uniform(32, 48), (52 if far else 62) + rnd.uniform(-10, 14), rnd))
    lump('ICE.crest', region, ground(region, lambda y: 78, rnd, 38), sh, s, rnd, 2.8, solid(plate, [(0, SEAT), (-0.8, 190)]))
    for q in ICICLES: icicle(*q, rnd, s)
    lit = []
    for k, g in ((1, 'ice4'), (-1, 'ice3')):
        f = lambda pts: [(k * x, y) for x, y in pts]
        lit += lamps([f([(4, 313), (60, 313), (120, 311), (160, 306)]), f([(6, 247), (60, 243), (104, 232), (140, 244), (158, 256), (158, 300)])], g, s, 17)
    channel(region, s, rnd, lit)

# ---------------------------------------------------------------- the speakers

def net(name, r, m, pitch=2.35, hole=0.84, dome=3.2, thick=0.7):
    """a pressed steel sheet with round holes in rows, bulging a little"""
    n = 10; vs = []; fs = []; seen = {}
    def v(x, y, back=0):
        q = min(1, math.hypot(x, y) / r); key = (round(x, 2), round(y, 2), back)
        if key not in seen: seen[key] = len(vs); vs.append((x, y, dome * (1 - q * q) - back * thick))
        return seen[key]
    R = pitch / math.sqrt(3); rows = int(r / (pitch * 0.866)) + 1
    for j in range(-rows, rows + 1):
        for i in range(-rows - 1, rows + 2):
            x = (i + 0.5 * (j % 2)) * pitch; y = j * pitch * 0.866
            if math.hypot(x, y) > r - pitch * 0.6: continue
            six = [(x + R * math.cos(math.pi / 6 + math.pi / 3 * a), y + R * math.sin(math.pi / 6 + math.pi / 3 * a)) for a in range(6)]
            solid_ = math.hypot(x, y) > r - pitch * 1.6
            if solid_: fs.append([v(*p) for p in six]); continue
            hs = [(x + hole * math.cos(math.pi / 6 + math.pi / 6 * a), y + hole * math.sin(math.pi / 6 + math.pi / 6 * a)) for a in range(12)]
            for a in range(6):
                p, q = v(*six[a]), v(*six[(a + 1) % 6]); h0, h1, h2 = v(*hs[2 * a]), v(*hs[2 * a + 1]), v(*hs[(2 * a + 2) % 12])
                fs += [(p, q, h1), (p, h1, h0), (q, h2, h1)]
            for a in range(12): fs.append((v(*hs[a]), v(*hs[(a + 1) % 12]), v(*hs[(a + 1) % 12], 1), v(*hs[a], 1)))
    return mesh(name, vs, fs, m)

HORN = soft([(259.6, 192), (259.6, 312), (250, 320), (184, 320), (173.4, 309), (173.4, 262), (178, 242), (194, 226), (218, 220.5), (240, 209), (252, 192)], 11, 8)

def polar(line, x0, y0, n):
    """how far an outline is from a point inside it, all round"""
    out = []
    for i in range(n):
        dx, dy = math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n); best = 1e9
        for (ax, ay), (bx, by) in zip(line, line[1:] + line[:1]):
            ex, ey = bx - ax, by - ay; q = dx * ey - dy * ex
            if abs(q) < 1e-9: continue
            u = ((ax - x0) * ey - (ay - y0) * ex) / q; v = ((ax - x0) * dy - (ay - y0) * dx) / q
            if u > 0 and -1e-6 <= v <= 1 + 1e-6: best = min(best, u)
        out.append(best)
    return out

def speaker(k, s, rnd):
    """a moulded housing round the speaker: a silver shoulder that runs down into the side member, a dark dish in it, slits of light"""
    x0, y0, r = F['speaker']['x'], F['speaker']['y'] - 3, F['speaker']['r']; H = FACE + F['horn']; rc = r + 8.0; N = 240; line = turned(HORN)
    R = polar(line, x0, y0, N); R_at = lambda a: R[round(a / (2 * math.pi) * N) % N]
    def low(a): # the height of the shoulder's outer edge: it falls towards the tail
        y = y0 + R_at(a) * math.sin(a); t = max(0, min(1, (y - 190) / 62)); t = t * t * (3 - 2 * t); return 66 + (H - 13 - 66) * t
    split = lambda a: rc + (R_at(a) - rc) * 0.47
    def top(a, q): # the surface at distance q
        u = max(0, min(1, (R_at(a) - q) / max(0.1, R_at(a) - rc))); e, h = low(a), H - low(a)
        return e + h * (0.6 * math.sin(u / 0.53 * math.pi / 2) if u < 0.53 else 0.6 - 0.05 + 0.45 * ((u - 0.53) / 0.47) ** 2.4)
    def section(i):
        a = 2 * math.pi * i / N; o, m = R[i], split(a); e = min(2.6, (o - m) * 0.5); g = low(a) - 33 + 21 * max(0, 1 - (low(a) - 66) / 20); q = [(o, FACE - 1), (o, g), (o - 1.1, g + 0.5), (o - 1.1, g + 1.7), (o - 0.1, g + 2.3)]
        z = top(a, o - e); q += [(o - e + e * math.cos(t) - 0.12, z - e + e * math.sin(t)) for t in [math.pi / 2 * j / 5 for j in range(5)]]
        n1, n2 = 9, 9; q += [(o - e + (m + 0.35 - o + e) * j / n1, top(a, o - e + (m + 0.35 - o + e) * j / n1)) for j in range(n1 + 1)]
        q += [(m + 0.35, top(a, m) - 1.7), (m - 0.35, top(a, m) - 1.7)]
        q += [(m - 0.35 + (rc - m + 0.35) * j / n2, top(a, m - 0.4 + (rc - m + 0.35) * j / n2)) for j in range(n2 + 1)]
        q += [(rc - 0.5, H + 0.35), (rc - 1.2, H + 0.4), (rc - 1.9, H), (r + 4.4, H - 5.4), (r + 3.7, H - 6), (r + 3.7, H - 24), (r + 9, FACE - 1)]
        return [(k * (x0 + d * math.cos(a)), y0 + d * math.sin(a), z) for d, z in q]
    dark = 5 + 5 + 9 + 1  # from here on the dish is navy
    o = loft('horn', [section(i) for i in range(N)], [s.silver, s.navy], 32, False, lambda i, j: int(dark < j < dark + 14 or j < 1))
    at = lambda a, q: (k * (x0 + q * math.cos(a)), y0 + q * math.sin(a))
    def pill(a, q0, q1, w, z0, z1):
        c, d = math.cos(a), math.sin(a); return hull([(k * (x0 + (q + w * math.cos(t) * e) * c - w * math.sin(t) * d), y0 + (q + w * math.cos(t) * e) * d + w * math.sin(t) * c, z) for q, e in ((q0, -1), (q1, 1)) for t in [math.pi * j / 10 - math.pi / 2 for j in range(11)] for z in (z0(q), z1(q))])
    slits = [math.radians(d) for d in (197, 209, 221, 233, 245, 257, 269, 281)]; holes = [pill(a, rc + 2.2, split(a) - 2.6, 1.55, lambda q: H - 34, lambda q: H + 20) for a in slits]
    # sunk screws, and vents in its flank
    sunk = [(math.radians(45.5), 7.5), (math.radians(143), 6.6), (math.radians(222), 5.2)]
    for a, d in sunk: x, y = at(a, R_at(a) - d); z = top(a, R_at(a) - d); holes.append(hull([(x + q * math.cos(math.pi * i / 14), y + q * math.sin(math.pi * i / 14), h) for i in range(28) for q, h in ((3.0, z - 4.5), (3.5, z + 4))])); screw(x, y, z - 4.4, 2.5, s.zinc, s.hole)
    holes += [hull([(k * (260 + a), y + b + c * 0.35, 84 + c) for a in (-3, 2) for b in (0, 2.4) for c in (-8, 8)]) for y in range(252, 300, 7)]
    carve(o, holes)
    glint = []
    for a in slits:
        body('slit', pill(a, rc + 2.2, split(a) - 2.6, 1.3, lambda q: H - 30, lambda q: top(a, q) - 0.9), s.frost, 0.3); x, y = at(a, (rc + split(a)) / 2); glint.append((x, y))
    n = len(glint); w = 1.2; lamp(mesh('slit.led', [(x + u * w, y + v * w, H - 31) for x, y in glint for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [tuple(range(4 * i, 4 * i + 4)) for i in range(n)], s.slit[k > 0]), 'ice5' if k > 0 else 'ice2')
    lathe('horn.rim', [(r + 3.3, -16), (r + 3.6, -1), (r + 3.0, 0.7), (r + 1.8, 1.2), (r + 0.6, 0.6), (r, -0.8), (r - 0.4, -3), (r - 0.4, -16)], s.chrome, (k * x0, y0, H - 7.2), 96)
    o = net('FRAME.net', r + 2, s.black); o.location = (k * x0 * K, y0 * K, (H - 12.5) * K)
    lathe('cone', [(r - 1, 0), (r - 3, 0.6), (r - 6, 0.2), (r - 7, -1), (11, -10), (10.5, -9.5), (7, -7.4), (0.01, -6.6)], s.gloss, (k * x0, y0, H - 18), 64)

# ---------------------------------------------------------------- the frame and the door

def claw(k, y, s):
    """a cast clamp over the joint of two mouldings of ice, from the side member to the ring: a channel down its middle, a screw"""
    q = math.sqrt(226 ** 2 - (abs(y) - HI) ** 2)  # where the ring's outer edge is at this height
    path = [(q - 1.6, 40.6, 3.6), (q - 1.2, 43.4, 4.0), (q + 0.6, 45.0, 4.3), (q + 6, 46.6, 4.9), (228, 49.6, 6.0), (234, 53, 7.0), (240, 58.6, 8.2), (246, 64.6, 9.6), (251, 67.2, 10.2), (255, 66.8, 10.4), (258, 64.4, 10.4), (259.9, 60.6, 10.4), (260.7, 55.6, 10.2), (260.9, 50, 9.8)]; rings = []
    for i, (x, z, h) in enumerate(path):
        b = 40.2 if x < q + 9 else FACE; c = [(-h, b), (-h, z - 2.6), (-h * 0.93, z - 1.3), (-h * 0.8, z - 0.55), (-h * 0.3, z), (-h * 0.24, z - 0.3), (-h * 0.21, z - 1.3)]
        rings.append([(k * x, y + v, max(b, q)) for v, q in c + [(-v, q) for v, q in c[::-1]]])
    loft('claw', rings, [s.silver, s.navy], 32, True, lambda i, j: int(j == 6))
    lathe('claw.cup', [(4.6, -3), (4.6, 0.9), (4.2, 1.5), (3.6, 1.6), (3.3, 1.2), (3.2, -0.6), (0.01, -0.6)], s.chrome, (k * 250.6, y, 66.6), 48); screw(k * 250.6, y, 66.0, 2.5, s.zinc, s.hole)

def rail(k, y0, y1, s):
    """the silver member down the side of the door, one moulding with a dark channel in its slope"""
    rings = []; n = round((y1 - y0) / 7); o = 259.8
    for i in range(n + 1):
        y = y0 + (y1 - y0) * i / n; a = rail_at(y); w = o - a; t = 55.5 + 9.5 * min(1, (w - 7) / 13); c = max(0, 1 - (y - y0) / 30) if k > 0 else 0; t -= 8 * c * c; f = lambda u: (o - 0.24 * w - u * 0.76 * w, t + 0.8 - (t + 0.8 - FACE - 12) * u ** 1.35)
        g0, g1 = f(0.34), f(0.7); d = min(1.1, w * 0.09)
        prof = [(o, FACE - 1), (o, 45.6), (o - 0.8, 46.3), (o - 0.8, 47.7), (o, 48.4), (o - 0.5, t - 1.8), (o - 0.9, t - 0.6), (o - 0.12 * w, t + 0.5), f(0), f(0.17), g0, (g0[0] - 0.2, g0[1] - d - 0.2), (g1[0] + 0.2, g1[1] - d), g1, f(0.86), (a + 0.3, FACE + 12.4), (a, FACE + 11.4), (a, FACE - 1)]
        rings.append([(k * x, y, z) for x, z in curl(prof, 1.0, 3)])
    loft('rail', rings, [s.silver, s.navy], 28, True, lambda i, j: int(43 <= j <= 51))

def lock(s):
    """the lock in a cast housing that carries on the side member: a shoulder, a dark dish, the ring of the cylinder"""
    x, y, z = 242.6, -217.6, 58; N = 160; line = turned(soft([(259.8, -235.6), (259.8, -199.7), (239, -199.7), (229.5, -204), (226, -212), (225.6, -235.6)], 7, 8)); R = polar(line, x, y, N); rc = 11.6
    def section(i):
        a = 2 * math.pi * i / N; o = R[i]; e = min(3.2, (o - rc) * 0.42); m = rc + (o - rc) * 0.36; q = [(o, FACE - 1), (o, 45.6), (o - 0.8, 46.3), (o - 0.8, 47.7), (o, 48.4)]
        top = z - 1.4; q += [(o - e + e * math.cos(t) - 0.1, top - e + e * math.sin(t)) for t in [math.pi / 2 * j / 5 for j in range(6)]]
        q += [(o - e + (m + 0.3 - o + e) * j / 3, top + 0.6 * math.sin(math.pi / 2 * j / 3)) for j in range(1, 4)] + [(m + 0.3, z - 2.4), (m - 0.2, z - 2.5), (rc + 0.5, z - 2.0), (rc, z - 1.4), (10.9, z - 1.2), (10.6, z - 1.8), (10.6, z - 16), (13, FACE - 1)]
        return [(x + d * math.cos(a), y + d * math.sin(a), h) for d, h in q]
    loft('lock.block', [section(i) for i in range(N)], [s.silver, s.navy], 32, False, lambda i, j: int(13 <= j <= 15))
    q = lambda r, z0, z1, n=48: hull([(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), h) for h in (z0, z1) for i in range(n)])
    lathe('lock.ring', [(10.3, -9), (10.3, 0.6), (9.7, 1.4), (8.4, 1.6), (7.7, 1.1), (7.3, 0.2), (7.2, -9)], s.chrome, (x, y, z), 72)
    slot = [hull([(x + a, y + b, h) for a in (-1.0, 1.0) for b in (-4.8, 4.8) for h in (z - 9, z + 9)]), hull([(x + a, y + b, h) for a in (-2.1, 2.1) for b in (-1.7, 1.9) for h in (z - 9, z + 9)])]
    body('lock.plug', cut(q(6.9, z - 14, z - 1.1), slot, 'DIFFERENCE'), s.plug, 0.25); box('keyway', x - 1.9, x + 1.9, y - 4.7, y + 4.7, z - 9.2, z - 4.5, s.hole, 0)
    for a in (0, math.pi / 2): lathe('tick', [(0.55, 0), (0.45, 0.25), (0.001, 0.25)], s.hole, (x + 8.95 * math.sin(a), y + 8.95 * math.cos(a), z + 1.35), 16)

def hinge(y, up, s):
    """two pressed leaves of steel, one on the frame and one on the door, on a pin"""
    for dy, x1, z1, t in ((0, 58, 18, 2.3), (-3.6 * up, 44, 23, 2.0)):
        pts = [(-X + x1, -40), (-X + x1, -6), (-X + x1 - 8, 2), (-X + 27, z1)] + [(-X + 14 + 12 * math.cos(a), z1 + 12 * math.sin(a)) for a in [math.pi * i / 14 for i in range(15)]] + [(-X + 1.5, -40)]
        o = plate('hinge', turned(pts), -t / 2, t / 2, s.zinc, 0.35); o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, (y + dy) * K, 0)
    # kit's lathe turns about z; here the pin stands
    o = lathe('pin', [(3.6, -9), (3.8, -8.4), (3.8, 1.4), (5.6, 1.6), (5.6, 2.6), (4.8, 3.6), (0.01, 4.1)], s.zinc, (-X + 14, y, 20), 36, (math.radians(-90 * up), 0, 0))
    for x, z in ((-X + 38, -10), (-X + 48, -26)): lathe('rivet', [(3.4, 0), (3.2, 0.8), (2.2, 1.5), (0.01, 1.8)], s.zinc, (x, y + 1.2 * up, z), 28, (math.radians(-90 * up), 0, 0))

def shell(s):
    """what stands in the island: ribbed posts, laminated beams; before it the body and the door, each with its own gap"""
    z0, z1 = F['shell']
    for k in (1, -1):
        prof = [(X - 18, z0), (X - 0.6, z0)]
        z = z0 + 5
        while z < z1 - 6: prof += [(X - 0.6, z), (X - 2.4, z + 0.7), (X - 2.4, z + 2.6), (X - 0.6, z + 3.3)]; z += 5.6
        prof += [(X - 0.6, z1 - 1), (X - 1.6, z1), (X - 18, z1)]
        o = plate('post', turned([(k * x, z) for x, z in prof]), BOTTOM + 18, TOP - 18, s.alu, 0.2); o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, (TOP + BOTTOM) / 2 * K, 0)
        for y in (BOTTOM + 40, -260, 40, TOP - 40): lathe('post.screw', [(4, 0), (4, 0.4), (3, 1.4), (0.01, 1.9)], s.zinc, (k * (X - 2.2), y, -50), 28, (0, math.radians(90 * k), 0))
    for y0, y1 in ((TOP - 20, TOP), (BOTTOM, BOTTOM + 20)):
        for i in range(7): z = z0 + (z1 - z0) * i / 7; box('ply', -X + 0.5, X - 0.5, y0, y1, z, z + (z1 - z0) / 7 - 0.06, s.ply if i % 2 else s.ply2, 0.12)
    box('works', -X + 24, X - 24, BOTTOM + 66, TOP - 24, F['rear'], z0 + 4, s.black, 2)
    foot = F['foot']; hole = [stadium(224.5)]; rect = lambda d: [(-X + d, foot + d), (X - d, foot + d), (X - d, TOP - 3 - d), (-X + d, TOP - 3 - d)]
    plate('body.steel', rect(1.5), z1 + 0.2, z1 + 1.8, s.zinc, 0.2, hole); plate('body', rect(2.6), z1 + 1.8, 3.6, s.black, 0.8, hole, 4)
    plate('door', rect(0.4), 5.0, BED - 0.2, s.black, 1.0, hole, 4)
    wall = turned([(k * x, y) for k in (1, -1) for x, y in ([(X - 1, foot + 1), (X - 1, TOP - 4)][::k])]); plate('door.wall', wall, BED - 0.4, FACE, s.black, 0.8, [inset(wall, 3.2)], 0)
    plate('door.apron', [(-X + 4, foot + 4), (X - 4, foot + 4), (X - 4, -236), (-X + 4, -236)], BED - 0.4, FACE - 0.4, s.black, 1.0)
    for k in (1, -1):
        # the sides of the door: a rail with breaks, clips of the mouldings behind it
        for a, b in ((-404, -300), (-292, -150), (-142, 40), (48, 180), (188, 314)): box('door.rail', *sorted((k * (X - 2), k * (X - 0.05))), a, b, 9, 16.5, s.black, 0.5)
        for y in (-350, -205, -60, 110, 250): box('clip', *sorted((k * (X - 2.4), k * (X - 1.0))), y - 7, y + 7, 23.4, 31, s.hole, 0.4); box('clip.tongue', *sorted((k * (X - 2), k * (X - 0.7))), y - 4.6, y + 4.6, 24.6, 30, s.black, 0.4)
        rail(k, -198.8 if k > 0 else -236, 206, s)

def opening(s):
    """the throat down to the balls, the glass unit in its metal frame"""
    ring('throat', curl([(216.2, -3), (216.4, 8), (217.0, 8.6), (217.1, 17), (217.7, 17.6), (217.9, 29), (219.4, 35.4), (220.2, 36), (220.7, 38.6), (221.6, 39.6), (225.6, 39.9), (226.2, 39.2), (226.5, 38), (228.4, 37), (228.4, 30), (224, 20), (224, -3)], 0.7, 3), s.gloss)
    ring('throat.line', curl([(226.4, 38), (226.4, 40.1), (227.6, 40.1), (228.1, 39.2), (228.1, 36)], 0.45, 3), s.chrome)
    ring('glass.frame', curl([(213.8, 18.4), (213.8, 19.2), (215.2, 19.4), (215.2, 27.2), (214.2, 27.6), (214.2, 28.8), (217.3, 28.8), (217.3, 18.4)], 0.25, 2), s.steel)
    # the ring is graduated like a compass, printed in silver
    vs = []; fs = []
    for i in range(180):
        a = 2 * math.pi * i / 180; long = 0 if i % 5 else 1; w = 0.32 if long else 0.2; d = (math.cos(a), math.sin(a)); c = HI if d[1] > 1e-6 else -HI if d[1] < -1e-6 else 0; n = len(vs)
        for q, v in ((222.3, -w), (224.9 if long else 223.7, -w), (224.9 if long else 223.7, w), (222.3, w)): vs.append((q * d[0] - v * d[1], c + q * d[1] + v * d[0], 39.99 + (0 if q > 222 else 0)))
        fs.append((n, n + 1, n + 2, n + 3))
    mesh('throat.scale', vs, fs, s.print)
    with layer('front'):
        for z in (19.8, 27.0): o = mesh('GLASS.pane', [(x, y, z) for x, y in stadium(215.4)], [tuple(range(130))], s.pane)

def build():
    s = stuff(); shell(s); opening(s); crest(s); lock(s); hinge(TOP - 1.4, 1, s); hinge(F['foot'] - 3, -1, s)
    for k, seed in ((1, 11), (-1, 29)):
        ice_right(k, s, seed); speaker(k, s, random.Random(seed)); claw(k, -101.5, s); claw(k, 98.5, s)
    try: import art as prints
    except ImportError: prints = None
    if hasattr(prints, 'title'): prints.title()
    if hasattr(prints, 'put') and 'warn-pinch' in prints.SIZES:
        o = prints.put('warn-pinch', 0, 0, 0, 'film', 0.86); o.matrix_basis = Matrix.Translation((-(X - 0.92) * K, -118 * K, 27.2 * K)) @ Matrix(((0, 0, -1, 0), (1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
