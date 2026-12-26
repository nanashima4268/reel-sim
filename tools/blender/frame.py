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
TINT = [(0.28, 0.84, 2.0), (0.21, 0.91, 1.5), (0.08, 1.05, 0.64), (0.28, 0.84, 2.0), (0.28, 0.84, 2.0), (0.08, 1.05, 0.64), (0.21, 0.91, 1.5), (0.28, 0.84, 2.0)]  # what photo-cabinet.ts multiplies the white with, on the average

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

def run(rows, n=9):
    """a smooth curve through rows of numbers (x, y, width, height ...)"""
    q = [np.array(r, float) for r in (rows[0], *rows, rows[-1])]; out = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        for j in range(n): t = j / n; out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return [*out, q[-1]]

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

def relief(outline, z_edge, points, base, lines=(), name='relief'):
    """a faceted plate: its outline at z_edge (a number or a list), then points (x, y, z) joined by flat faces; `lines` are ridges, pairs of points"""
    pts = turned(outline); ze = z_edge if isinstance(z_edge, (list, tuple)) else [z_edge] * len(pts)
    if pts != list(outline): ze = list(ze)[::-1]
    n = len(pts); flat = [Vector(p) for p in pts] + [Vector(p[:2]) for p in points]
    v2, _, tris, *_ = delaunay_2d_cdt(flat, [(i, (i + 1) % n) for i in range(n)] + [(a + n, b + n) for a, b in lines], [], 1, 1e-4)
    top = [(p.x, p.y, ze[i] if i < n else points[min(i - n, len(points) - 1)][2]) for i, p in enumerate(v2)]; k = len(top)
    vs = top + [(x, y, base) for x, y in pts]; fs = [tuple(q) for q in tris] + [(k + i, k + (i + 1) % n, (i + 1) % n, i) for i in range(n)] + [tuple(range(k, k + n))[::-1]]
    me = bpy.data.meshes.new(name); me.from_pydata([(x * K, y * K, z * K) for x, y, z in vs], [], fs); return me

def trim(name, rows, k, prof, mats, pick, n=9, r=0.22):
    """an ornament swept along a curve, k = 1 right or -1 left: rows (x, y, width, height of its top); prof(width) gives its section as (across, up), the last and first points lie in its back"""
    path = run(rows, n); rings = []
    for i, (x, y, w, z) in enumerate(path):
        a, b = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]; d = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        rings.append([(k * (x - d.y * v), y + d.x * v, z + h) for v, h in prof(max(0.5, w))])
    o = loft(name, rings, mats, 28, True, pick)
    if r: b = o.modifiers.new('r', 'BEVEL'); b.width = r * K; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(32); b.harden_normals = True; b.use_clamp_overlap = True
    return o

def cable(name, r, z, thick, m, turn=21.0, step=1.1):
    """a laid rope of three strands round the opening, as far as it is seen"""
    n = 13; half = math.pi * r; L = 2 * half + 4 * HI; k = round(L / step); vs = []; d, q = 0.44 * thick, 0.56 * thick; w = 2 * math.pi * round(L / turn) / L
    for i in range(k):
        s = L * i / k; sx = 1
        if s < half: a = s / r; c, e = (r * math.cos(a), HI + r * math.sin(a)), (math.cos(a), math.sin(a))
        elif s < half + 2 * HI: c, e = (-r, HI - (s - half)), (-1, 0)
        elif s < 2 * half + 2 * HI: a = math.pi + (s - half - 2 * HI) / r; c, e = (r * math.cos(a), -HI + r * math.sin(a)), (math.cos(a), math.sin(a))
        else: c, e = (r, -HI + s - 2 * half - 2 * HI), (1, 0)
        for j in range(n):
            t = math.radians(-40 + 260 * j / (n - 1)); far = 0
            for g in range(3):
                u = t - (w * s + g * 2 * math.pi / 3); h = q * q - (d * math.sin(u)) ** 2
                if h > 0: far = max(far, d * math.cos(u) + math.sqrt(h))
            vs.append((c[0] + e[0] * far * math.cos(t), c[1] + e[1] * far * math.cos(t), z + far * math.sin(t)))
    return mesh(name, vs, [(i * n + j, i * n + j + 1, (i + 1) % k * n + j + 1, (i + 1) % k * n + j) for i in range(k) for j in range(n - 1)], m, True)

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

def prismatic(name, tint):
    """a solid crystal, made standing on its root: clear as glass, milky only at the root, where the light goes in"""
    m = glowing(name, tint, 0.0, 0.008); n = m.node_tree.nodes; l = m.node_tree.links; co = n.new('ShaderNodeTexCoord'); x = n.new('ShaderNodeSeparateXYZ'); r = n.new('ShaderNodeValToRGB')
    l.new(co.outputs['Generated'], x.inputs[0]); l.new(x.outputs[2], r.inputs[0]); e = r.color_ramp.elements; r.color_ramp.interpolation = 'EASE'
    e[0].position = 0.02; e[0].color = (0.12,) * 3 + (1,); e[1].position = 0.6; e[1].color = (0.004,) * 3 + (1,); q = e.new(0.26); q.color = (0.02,) * 3 + (1,)
    mix = n['Material Output'].inputs[0].links[0].from_node; l.new(r.outputs[0], mix.inputs[0]); return m

def guide(name, tint, power):
    """the rod of milky resin that carries a lamp's light up into a crystal: near white at its foot, gone two thirds of the way up"""
    m = glow(name, tint, power); n = m.node_tree.nodes; l = m.node_tree.links; co = n.new('ShaderNodeTexCoord'); x = n.new('ShaderNodeSeparateXYZ'); r = n.new('ShaderNodeMapRange'); q = n.new('ShaderNodeMath'); q.operation = 'POWER'; q.inputs[1].default_value = 4
    k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = power; r.inputs[3].default_value = 1; r.inputs[4].default_value = 0.2
    l.new(co.outputs['Generated'], x.inputs[0]); l.new(x.outputs[2], r.inputs[0]); l.new(r.outputs[0], q.inputs[0]); l.new(q.outputs[0], k.inputs[0]); l.new(k.outputs[0], n['Principled BSDF'].inputs['Emission Strength']); return m

def smoke(name, through, spread, color):
    """a dark sheet before the lamps: each shows through it as a hot point in a pool of its own light, and between them it stays black"""
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links; n.clear(); out = n.new('ShaderNodeOutputMaterial')
    t = n.new('ShaderNodeBsdfTransparent'); t.inputs[0].default_value = (through,) * 3 + (1,); s = n.new('ShaderNodeBsdfTranslucent'); s.inputs[0].default_value = (*color, 1); g = n.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = 0.12
    a = n.new('ShaderNodeMixShader'); a.inputs[0].default_value = spread; f = n.new('ShaderNodeFresnel'); f.inputs[0].default_value = 1.4; b = n.new('ShaderNodeMixShader')
    l.new(t.outputs[0], a.inputs[1]); l.new(s.outputs[0], a.inputs[2]); l.new(f.outputs[0], b.inputs[0]); l.new(a.outputs[0], b.inputs[1]); l.new(g.outputs[0], b.inputs[2]); l.new(b.outputs[0], out.inputs[0]); return m

def pane(name):
    """a glass pane as one sheet: nothing but its reflection, and a trace of green. Bare glass mirrors 4% at each of its two faces, so the
    two panes together 15%, which lies over the board as a veil; these are coated: 1.2% a pane, 2.4% together seen from the front"""
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links; n.clear()
    out = n.new('ShaderNodeOutputMaterial'); t = n.new('ShaderNodeBsdfTransparent'); t.inputs[0].default_value = (0.972, 0.985, 0.978, 1); g = n.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = 0.01
    f = n.new('ShaderNodeFresnel'); f.inputs[0].default_value = 1.5; k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = 0.3; x = n.new('ShaderNodeMixShader')
    # Blender turns the index round behind a face, as if the light were leaving solid glass: one sheet would mirror all that comes slantwise
    b = n.new('ShaderNodeNewGeometry'); i = n.new('ShaderNodeMath'); i.operation = 'MULTIPLY_ADD'; i.inputs[1].default_value = 1 / 1.5 - 1.5; i.inputs[2].default_value = 1.5; l.new(b.outputs['Backfacing'], i.inputs[0]); l.new(i.outputs[0], f.inputs[0])
    l.new(f.outputs[0], k.inputs[0]); l.new(k.outputs[0], x.inputs[0]); l.new(t.outputs[0], x.inputs[1]); l.new(g.outputs[0], x.inputs[2]); l.new(x.outputs[0], out.inputs[0]); return m

def stuff():
    s = Stuff()
    s.silver = flake('silver', (0.68, 0.705, 0.74), 0.88, 0.27, 0.5, 0.03)
    s.satin = flake('satin', (0.62, 0.64, 0.675), 0.94, 0.27, 0.12, 0.012)
    s.navy = flake('navy', (0.004, 0.017, 0.07), 0.25, 0.2, 1.0, 0.12)
    s.gloss = rough(mat('gloss', Base_Color=(0.006, 0.006, 0.008, 1), Coat_Weight=0.5, Coat_Roughness=0.03), 0.06, 0.2, 1.3)
    s.black = bump(rough(mat('grain', Base_Color=(0.016, 0.017, 0.019, 1)), 0.42, 0.6, 2), 26, 0.35, 0.006, 5)
    s.chrome = rough(mat('chrome', Base_Color=(0.86, 0.88, 0.9, 1), Metallic=1.0), 0.03, 0.12, 2.2)
    s.zinc = rough(bump(mat('zinc', Base_Color=(0.7, 0.71, 0.7, 1), Metallic=1.0), 2, 0.04, 0.01, 4, (1, 9, 1)), 0.2, 0.42, 3)
    s.alu = rough(bump(mat('alu', Base_Color=(0.68, 0.69, 0.7, 1), Metallic=1.0), 5, 0.12, 0.01, 6, (8, 0.3, 8)), 0.28, 0.46, 1)
    s.steel = mat('steel', Base_Color=(0.3, 0.31, 0.32, 1), Metallic=1.0, Roughness=0.34)
    s.plug = bump(mat('plug', Base_Color=(0.66, 0.66, 0.64, 1), Metallic=1.0, Roughness=0.24), 6, 0.03, 0.004, 5, (14, 0.6, 1))
    s.hole = mat('hole', Base_Color=(0.004, 0.004, 0.005, 1), Roughness=0.6)
    s.ice = glowing('ice', (0.88, 0.96, 1.0, 1), 0.0045, 0.012)
    s.frost = glowing('frost', (0.88, 0.96, 1.0, 1), 0.1, 0.3)
    s.tin = rough(mat('tin', Base_Color=(0.62, 0.64, 0.68, 1), Metallic=1.0), 0.17, 0.3, 2.5); s.well = mat('well', Base_Color=(0.002, 0.006, 0.022, 1), Roughness=0.3, Coat_Weight=0.4); s.smoke = smoke('smoke', 0.3, 0.3, (0.3, 0.5, 0.75)); s.prism = prismatic('prism', (0.86, 0.955, 1.0, 1))
    for m in (s.ice, s.frost, s.prism): lit_deep(m)
    s.gold = rough(bump(mat('gold', Base_Color=(0.88, 0.60, 0.235, 1), Metallic=1.0), 1.6, 0.05, 0.02, 2), 0.09, 0.2, 1.7); s.umber = mat('umber', Base_Color=(0.05, 0.026, 0.01, 1), Metallic=0.5, Roughness=0.42)
    s.plated = rough(bump(mat('plated', Base_Color=(0.80, 0.82, 0.85, 1), Metallic=1.0), 1.1, 0.05, 0.02, 2), 0.1, 0.2, 1.4)
    s.guide = [guide(f'guide.{i}', TINT[i] if LOOK else (1, 1, 1), 3.8) for i in range(8)]
    s.led = mat('led', Base_Color=(0.85, 0.85, 0.82, 1), Roughness=0.4)
    s.ply = mat('ply', Base_Color=(0.55, 0.4, 0.24, 1), Roughness=0.62)
    s.slit = [glow('slit', TINT[2] if LOOK else (1, 1, 1), 7)] * 2
    s.ply2 = mat('ply2', Base_Color=(0.4, 0.27, 0.15, 1), Roughness=0.7)
    s.pane = pane('pane'); s.print = mat('scale', Base_Color=(0.62, 0.65, 0.68, 1), Metallic=0.6, Roughness=0.35)
    hairlines(s.plug, 0.3, 14); hairlines(s.gloss, 0.09); hairlines(s.silver, 0.07); hairlines(s.chrome, 0.12, 12); hairlines(s.gold, 0.08, 11); hairlines(s.plated, 0.06, 10)
    for m, a in ((s.silver, 0.14), (s.satin, 0.12), (s.navy, 0.1), (s.gloss, 0.05), (s.black, 0.2), (s.gold, 0.1), (s.plated, 0.1)): dust(m, a)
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

def lamps(chains, group, s, step=21.0, power=440, z=FLOOR - 9.2):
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

RAIL = [(-236, 226), (-199, 228), (-150, 240), (-100, 247.5), (-40, 251), (30, 251.5), (90, 249), (140, 243.5), (212, 235)]
def rail_at(y):
    """the silver member's inner edge: it widens softly towards the corners"""
    y = max(RAIL[0][0], min(RAIL[-1][0], y)); i = max(0, max(j for j, q in enumerate(RAIL[:-1]) if q[0] <= y)); q = [RAIL[max(0, i - 1)], RAIL[i], RAIL[i + 1], RAIL[min(len(RAIL) - 1, i + 2)]]; t = (y - q[1][0]) / (q[2][0] - q[1][0]); a, b, c, d = [p[1] for p in q]
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
def along(y0, y1, d=0.8, step=6.0):
    n = max(1, round((y1 - y0) / step)); return [(rail_at(y) - d, y) for y in [y0 + (y1 - y0) * i / n for i in range(n + 1)]]

def hero(k, x, y, z, turn, rise, length, wide, rnd, s, group):
    """a great clear prism of six smooth faces, standing on (x, y, z) and pointing along `turn` in the picture, `rise` degrees out of it"""
    pts = []; a0 = rnd.uniform(0, math.pi / 3); w = wide / 2; tip = (rnd.uniform(-0.35, 0.35) * w, rnd.uniform(-0.35, 0.35) * w); lean = rnd.uniform(0, 6)
    for i in range(6):
        a = a0 + math.pi / 3 * i + rnd.uniform(-0.2, 0.2); r = w * rnd.uniform(0.84, 1.12); c, q = r * math.cos(a), 0.86 * r * math.sin(a); up = 0.76 + 0.12 * math.cos(a - lean) + rnd.uniform(-0.03, 0.03)
        pts += [(0.84 * c, 0.84 * q, 0), (1.0 * c, 1.0 * q, length * 0.3), (0.9 * c, 0.9 * q, length * up)]
    pts.append((*tip, length)); t, u = math.radians(turn), math.radians(rise); d = Vector((k * math.cos(t) * math.cos(u), math.sin(t) * math.cos(u), math.sin(u)))
    o = round_off(obj(bpy.data.objects.new('ICE.hero', hull(pts)), s.prism), 0.4, 2, 12); o.matrix_basis = Matrix.Translation(Vector((k * x, y, z)) * K) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    if length < 30: return o
    # its light: a thin blade of resin on the axis, broken off unevenly
    b = [(w * f * math.cos(a0 + 1.2 * i), w * g * math.sin(a0 + 1.2 * i), 1.0 + length * h * rnd.uniform(0.9, 1.1)) for f, g, h in ((0.42, 0.16, 0), (0.26, 0.09, 0.2), (0.1, 0.04, 0.42)) for i in range(5)] + [(0.05 * w, 0.02 * w, length * 0.55)]
    q = lamp(obj(bpy.data.objects.new('hero.' + group, hull(b)), s.guide[int(group[3:])]), group); q.matrix_basis = o.matrix_basis; return o

# the great crystals of the right half: foot, direction, degrees out of the picture, length, width
UP = [(199, 188, 54, -56, 13, 103, 31), (222, 180, 47, -77, 7, 92, 18), (197, 195, 52, 149, 12, 100, 30), (180, 194, 46, 122, 9, 44, 16), (212, 197, 50, -18, 24, 42, 18), (188, 184, 44, -92, 8, 46, 15)]
MID = [(241, -15, 52, 86, 8, 92, 20), (243, -4, 51, -87, 7, 84, 18), (236, -12, 44, 104, 14, 34, 9)]
LOW = [(200, -196, 53, 56, 12, 102, 31), (217, -190, 46, 79, 7, 84, 18), (194, -200, 50, 195, 9, 92, 27), (196, -206, 47, 16, 14, 46, 19), (186, -190, 43, 92, 7, 48, 15)]

def ice_right(k, s, seed):
    """the ice at one side, k = 1 right or -1 left: three mouldings one above the other, large quiet faces over black, and the clusters that burst from them"""
    rnd = random.Random(seed); flip = lambda pts: turned([(k * x, y) for x, y in pts]); foot = -198.6 if k > 0 else -234.6
    lower = arc(231, 288, 337.9, False, 16) + along(foot, -100.6)[::-1] + ([(226, foot - 4), (224.6, -234.6)] if k > 0 else []) + [(72, -234.6)]
    middle = arc(231, -21.8, 0, False, 6) + arc(231, 0, 21.8, True, 6) + along(-99.8, 99.8)[::-1]
    n = [i for i, p in enumerate(HORN) if p[1] > 243 and p[0] < 180][-1]; under = [p for p in inset(HORN, -0.9)[n:] if p[0] < 236]
    upper = arc(231, 22.1, 62, True, 12) + [(120, 228), (150, 240), (171, 242.5)] + under + along(100.6, 206)[::-1]
    g = (lambda i: f'ice{7 - i}') if k > 0 else (lambda i: f'ice{i}'); side = lambda pts: [(k * x, y) for x, y in pts]
    lit = {'low': [[(92, -226), (150, -212), (196, -200), (212, -176), (228, -144), (238, -112)], [(120, -229), (205, -226)], [(222, -190), (238, -150)]],
           'mid': [[(240, -92), (242, -60), (242, 60), (240, 92)]], 'up': [[(238, 108), (228, 146), (208, 180), (190, 198), (160, 214), (126, 224)], [(240, 140), (234, 178), (222, 202), (196, 212)]]}
    for i, (name, region, tall, rows, step) in enumerate((('low', lower, 17, LOW, 46), ('mid', middle, 13, MID, 44), ('up', upper, 19, UP, 46))):
        region = flip(region); chips = []
        for x, y, z, d, up, l, w in rows:
            hero(k, x + rnd.gauss(0, 1.5), y + rnd.gauss(0, 2), z, d + rnd.gauss(0, 4), up + rnd.gauss(0, 2), l * rnd.uniform(0.92, 1.06), w * rnd.uniform(0.93, 1.07), rnd, s, g(i))
            for _ in range(1): a = math.radians(d + rnd.choice((-1, 1)) * rnd.uniform(25, 75)); q = rnd.uniform(0.3, 0.7) * w; chips.append(shard(k * (x + q * math.cos(a)), y + q * math.sin(a), a if k > 0 else math.pi - a, rnd.uniform(17, 30), rnd.uniform(6, 10), rnd.uniform(16, 24), rnd))
        lump('ICE.' + name, region, ground(region, lambda y: tall / 0.51, rnd, step), chips, s, rnd); channel(region, s, rnd, lamps([side(c) for c in lit[name]], g(i), s, 24 if name != 'mid' else 15.5))

def channel(region, s, rnd, lit):
    """behind a moulding: a black dish with the lamps in it, and a smoked sheet over them"""
    me = solid(inset(region, 1.4), [(0, FLOOR - 0.6), (1.2, BED)])  # open upwards: seen from inside
    b = bmesh.new(); b.from_mesh(me); b.faces.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.faces[-2]], context='FACES_ONLY'); b.to_mesh(me); b.free(); obj(bpy.data.objects.new('tub', me), s.well)
    q = inset(region, 2.6); mesh('ICE.smoke', [(x, y, FLOOR - 2.2) for x, y in turned(q)], [tuple(range(len(q)))], s.smoke)

def gold_section(w):
    """hollow on both sides of a sharp ridge that lies off the middle, a bead along the inner edge"""
    h = min(6.5, 0.6 * w); c = [(-0.5, None), (-0.5, 0), (-0.46, 0.16), (-0.32, 0.46), (-0.18, 0.80), (-0.12, 1.0), (-0.06, 0.94), (0.08, 0.66), (0.22, 0.44), (0.34, 0.32), (0.36, 0.16), (0.40, 0.16), (0.42, 0.34), (0.5, 0.22), (0.5, None)]
    return [(v * w, -h - (9 if q is None else 0) + (q or 0) * h) for v, q in c][::-1]

def silver_section(w):
    """steps like the plates of a bow: a polished swelling, a drop, a black groove, a satin bevel"""
    f = min(1, w / 13); c = [(-0.5, -16), (-0.5, -7.4), (-0.475, -5.4), (-0.43, -3.5), (-0.36, -1.9), (-0.27, -0.7), (-0.17, -0.1), (-0.10, 0.0), (-0.05, -0.5), (0.0, -3.2), (0.03, -5.0), (0.09, -5.0), (0.11, -4.1), (0.2, -4.4), (0.32, -5.4), (0.42, -7.0), (0.48, -9.0), (0.5, -10.4), (0.5, -16)]
    return [(v * w, q * f if q > -16 else -16 + 3 * f) for v, q in c][::-1]

def ornament(k, s, rnd):
    """the plated trim over the ice: two gilded streams that part at the title and at the foot like water at a bow, and the silver blade that comes down from the speaker"""
    ring_ = lambda a, r, w, z: (r * math.cos(math.radians(a)), math.copysign(HI, a) + r * math.sin(math.radians(a)), w, z)
    gild = lambda rows, name='gilt': trim(name, [(x + rnd.gauss(0, 0.6), y + rnd.gauss(0, 0.8), w, z) for x, y, w, z in rows], k, gold_section, [s.gold, s.umber], lambda i, j: int(j == 3))
    gild([ring_(80, 232.5, 0.6, 46), ring_(66, 234.5, 7, 50), ring_(50, 236.5, 10, 53), ring_(34, 235.5, 9, 53), ring_(18, 234.5, 6.5, 51), ring_(4, 235, 4.4, 49), ring_(-5, 238, 0.6, 47)])
    gild([(96, 222, 0.6, 46), (128, 212, 8, 53), (160, 200, 11.5, 60), (196, 193, 10.5, 67), (226, 198, 6.5, 70), (246, 213, 0.6, 71)])
    gild([(166, 176, 0.6, 46), (186, 154, 8, 53), (208, 132, 9, 58), (230, 120, 6, 60), (247, 121, 0.6, 59)])
    gild([ring_(-80, 232.5, 0.6, 46), ring_(-66, 234.5, 7, 50), ring_(-50, 236.5, 10, 53), ring_(-34, 235.5, 9, 53), ring_(-18, 234.5, 6.5, 51), ring_(-6, 235.5, 4.4, 50), ring_(4, 239.5, 0.6, 50)])
    gild([(96, -222, 0.6, 46), (130, -211, 8, 53), (164, -202, 10, 58), (198, -200, 8, 60), (226, -208, 0.6, 59)])
    gild([(166, -176, 0.6, 46), (188, -156, 8, 53), (210, -136, 8.5, 57), (232, -128, 5.5, 58), (246, -133, 0.6, 57)])
    steel = lambda rows: trim('blade', rows, k, silver_section, [s.satin, s.plated, s.gloss], lambda i, j: 2 if j == 7 else 0 if j < 7 else 1, 16, 0)
    down = [(250, 250, 17, 113), (248, 222, 21, 107), (248, 192, 22, 95), (250, 152, 18, 83), (253, 106, 13.5, 75), (255.4, 54, 8.6, 70), (256.2, 2, 5, 66), (256.4, -44, 0.8, 63)]
    steel(([(198, 317.8, 0.8, 104), (226, 316.2, 8, 111), (246, 306, 12, 114), (252, 282, 13.5, 115)] if k > 0 else [(253, 286, 0.8, 108), (252, 271, 10, 114)]) + down)
    steel(([(243, -196, 26, 70), (243.4, -186, 26, 74)] if k > 0 else [(237.4, -239.5, 32, 41), (237.6, -238, 33, 55), (238, -233, 34, 67), (239, -222, 33, 73), (241, -204, 30, 75)]) + [(246, -154, 21, 75), (250.4, -100, 15, 72), (252.4, -46, 10, 66), (250.4, 14, 7, 61), (247, 66, 0.8, 57)])

# ---------------------------------------------------------------- the crest with the seat of the title

SEAT = FACE + F['brow'] + 10.6  # where the title's plate stands

def seat():
    """the outline of the title's plate, whose letters and plate are made by art.py"""
    try: import art as prints; return [(x, y + F['title']['y']) for x, y in prints._shape().PLATE]
    except Exception: return [(-153, 279), (-124, 311), (124, 311), (153, 279), (120, 241), (-120, 241)]

CREST = [(150, 252, 50, -24, 12, 38, 25), (149, 276, 52, 6, 16, 36, 27), (150, 300, 50, 31, 10, 40, 22), (136, 244, 46, -58, 8, 26, 15)]  # at the ends of the title, right half
PEAKS = [(-118, 88, 33, 22), (-92, 70, 36, 27), (-52, 101, 37, 25), (-14, 82, 39, 30), (26, 97, 36, 24), (62, 76, 38, 28), (98, 104, 37, 24), (122, 84, 31, 19)]  # over it: where, direction, length, width

def crest(s):
    """behind the title: a black block it stands on, and round it the ice it breaks out of"""
    rnd = random.Random(71); low = arc(231, 63, 117, True, 18)
    peak = [(-120, 229.5), (-150, 241.5), (-170, 243), (-170, 262), (-171, 300), (-163, 314), (-120, 316), (-60, 313), (0, 316), (60, 313), (120, 316), (163, 314), (171, 300), (170, 262), (170, 243), (150, 241.5), (120, 229.5)]
    region = turned(low + peak); plate_ = turned(seat())
    lump('ICE.crest', region, ground(region, lambda y: 30, rnd, 44), [], s, rnd)
    obj(bpy.data.objects.new('seat', solid(plate_, [(9, FLOOR + 3), (7, SEAT - 6), (0.6, SEAT - 0.4)])), s.navy)
    for k in (1, -1):
        for x, y, z, d, up, l, w in CREST: hero(k, x + rnd.gauss(0, 1.5), y + rnd.gauss(0, 2), z, d + rnd.gauss(0, 5), up, l * rnd.uniform(0.94, 1.06), w * rnd.uniform(0.92, 1.08), rnd, s, 'ice4' if k > 0 else 'ice3')
    for x, d, l, w in PEAKS: hero(1, x, 323 - l - rnd.uniform(0, 4), 58, d, 6, l, w, rnd, s, 'ice4' if x > 0 else 'ice3')
    lit = []
    for k, g in ((1, 'ice4'), (-1, 'ice3')):
        f = lambda pts: [(k * x, y) for x, y in pts]
        lit += lamps([f([(8, 306), (60, 303), (120, 304), (152, 300)]), f([(100, 235), (140, 246), (156, 262), (158, 290)])], g, s, 25)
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

HORN = soft([(259.6, 224), (259.6, 312), (250, 320), (184, 320), (173.4, 309), (173.4, 262), (178, 242), (194, 226), (217, 217.5), (238, 212.5), (253, 215)], 11, 16)
HORN_L = soft([(-259.6, 224), (-259.6, 291), (-236, 321), (-184, 320), (-173.4, 309), (-173.4, 262), (-178, 242), (-194, 226), (-217, 217.5), (-238, 212.5), (-253, 215)], 9, 16)  # its corner makes room for the hinge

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
    """a moulded housing round the speaker: a black shoulder, a bright bead round the dish in it, whose lower half shines"""
    x0, y0, r = F['speaker']['x'], F['speaker']['y'] - 3, F['speaker']['r']; H = FACE + F['horn']; rc = r + 8.0; N = 320; line = turned(HORN if k > 0 else [(-x, y) for x, y in HORN_L])
    R = polar(line, x0, y0, N); R = [sum(R[(i + j) % N] for j in range(-4, 5)) / 9 for i in range(N)]; R_at = lambda a: (lambda u: R[int(u) % N] * (1 - u % 1) + R[(int(u) + 1) % N] * (u % 1))(a % (2 * math.pi) / (2 * math.pi) * N)
    def low(a): # the height of the shoulder's outer edge: it falls towards the tail
        y = y0 + R_at(a) * math.sin(a); t = max(0, min(1, (y - 190) / 62)); t = t * t * (3 - 2 * t); return 66 + (H - 13 - 66) * t
    split = lambda a: rc + (R_at(a) - rc) * 0.47
    def top(a, q): # the surface at distance q
        u = max(0, min(1, (R_at(a) - q) / max(0.1, R_at(a) - rc))); e, h = low(a), H - low(a)
        return e + h * (0.6 * math.sin(u / 0.53 * math.pi / 2) if u < 0.53 else 0.6 - 0.05 + 0.45 * ((u - 0.53) / 0.47) ** 2.4)
    brim = lambda a: top(a, split(a) + 0.01)  # the two halves of that surface part here
    def section(i):
        a = 2 * math.pi * i / N; o, m = R[i], split(a); e = min(2.6, (o - m) * 0.5); g = low(a) - 33 + 21 * max(0, 1 - (low(a) - 66) / 20); q = [(o, FACE - 1), (o, g), (o - 1.1, g + 0.5), (o - 1.1, g + 1.7), (o - 0.1, g + 2.3)]
        z = top(a, o - e); q += [(o - e + e * math.cos(t) - 0.12, z - e + e * math.sin(t)) for t in [math.pi / 2 * j / 5 for j in range(5)]]
        n1, n2 = 9, 9; q += [(o - e + (m + 0.35 - o + e) * j / n1, top(a, o - e + (m + 0.35 - o + e) * j / n1)) for j in range(n1 + 1)]
        q += [(m + 0.35 - 0.95 * (1 - math.cos(t)), brim(a) + 1.1 * math.sin(t)) for t in [math.pi * j / 6 for j in range(1, 6)]] + [(m - 1.6, brim(a) - 1.7)]
        q += [(m - 1.7 + (rc - m + 1.7) * j / n2, top(a, m - 1.7 + (rc - m + 1.7) * j / n2)) for j in range(n2 + 1)]
        q += [(rc - 0.5, H + 0.35), (rc - 1.2, H + 0.4), (rc - 1.9, H), (r + 4.4, H - 5.4), (r + 3.7, H - 6), (r + 3.7, H - 24), (r + 9, FACE - 1)]
        return [(k * (x0 + d * math.cos(a)), y0 + d * math.sin(a), z) for d, z in q]
    o = loft('horn', [section(i) for i in range(N)], [s.navy, s.gloss, s.plated], 32, False, lambda i, j: 2 if 19 <= j <= 24 else int(j > 24))
    at = lambda a, q: (k * (x0 + q * math.cos(a)), y0 + q * math.sin(a))
    for a, d in ((math.radians(143), 6.4), (math.radians(230), 4.4)):  # screws in dark cups
        x, y = at(a, R_at(a) - d); z = top(a, R_at(a) - d); lathe('horn.cup', [(3.7, -2), (3.7, 0.7), (3.3, 1.0), (2.9, 0.7), (2.8, -1.5), (0.01, -1.5)], s.gloss, (x, y, z), 32); screw(x, y, z - 1.3, 2.3, s.zinc, s.hole)
    # the light in the bead: a line of milky resin, laid on the same places round
    on = [i for i in range(N) if 176 <= 360 * i / N <= 300]; at_ = lambda i, d, h: (lambda a: (k * (x0 + (split(a) + d) * math.cos(a)), y0 + (split(a) + d) * math.sin(a), brim(a) + h))(2 * math.pi * i / N)
    lamp(mesh('horn.led', [at_(i, d, h) for i in on for d, h in ((0.3, 0.9), (-0.2, 1.45), (-0.95, 1.45), (-1.45, 0.9))], [(4 * i + j, 4 * i + j + 1, 4 * i + j + 5, 4 * i + j + 4) for i in range(len(on) - 1) for j in range(3)], s.slit[k > 0], True), 'ice5' if k > 0 else 'ice2')
    lathe('horn.rim', [(r + 3.3, -16), (r + 3.6, -1), (r + 3.0, 0.7), (r + 1.8, 1.2), (r + 0.6, 0.6), (r, -0.8), (r - 0.4, -3), (r - 0.4, -16)], s.chrome, (k * x0, y0, H - 7.2), 96)
    o = net('FRAME.net', r + 2, s.black); o.location = (k * x0 * K, y0 * K, (H - 12.5) * K)
    lathe('cone', [(r - 1, 0), (r - 3, 0.6), (r - 6, 0.2), (r - 7, -1), (11, -10), (10.5, -9.5), (7, -7.4), (0.01, -6.6)], s.gloss, (k * x0, y0, H - 18), 64)

# ---------------------------------------------------------------- the frame and the door

def rail(k, y0, y1, s):
    """the silver member down the side of the door, one moulding with a dark channel in its slope"""
    rings = []; n = round((y1 - y0) / 7); o = 259.8
    for i in range(n + 1):
        y = y0 + (y1 - y0) * i / n; a = rail_at(y); w = o - a; t = 54 + 6 * min(1, (w - 7) / 13); c = max(0, 1 - (y - y0) / 30) if k > 0 else 0; t -= 8 * c * c; f = lambda u: (o - 0.24 * w - u * 0.76 * w, t + 0.8 - (t + 0.8 - FACE - 12) * u ** 1.35)
        g0, g1 = f(0.34), f(0.7); d = min(1.1, w * 0.09)
        prof = [(o, FACE - 1), (o, 45.6), (o - 0.8, 46.3), (o - 0.8, 47.7), (o, 48.4), (o - 0.5, t - 1.8), (o - 0.9, t - 0.6), (o - 0.12 * w, t + 0.5), f(0), f(0.17), g0, (g0[0] - 0.2, g0[1] - d - 0.2), (g1[0] + 0.2, g1[1] - d), g1, f(0.86), (a + 0.3, FACE + 12.4), (a, FACE + 11.4), (a, FACE - 1)]
        rings.append([(k * x, y, z) for x, z in curl(prof, 1.0, 3)])
    loft('rail', rings, [s.navy, s.gloss], 28, True, lambda i, j: int(43 <= j <= 51))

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

def hinge_top(s):
    """the upper hinge as it is seen from the front: two thick leaves of steel on a pin, in a black recess beside the speaker"""
    x, z = -250.6, 88; box('hinge.seat', -259.6, -236, 298, 323.4, BED, FACE + 3, s.black, 1.2)
    leaf = lambda r: [(-259.4, FACE), (-259.4, z - 4)] + [(x + r * math.cos(a), z + r * math.sin(a)) for a in [math.pi * (1.0 - i / 16) for i in range(17)]] + [(x + r, z - 6), (-239.6, z - 22), (-239.6, FACE)]
    for y, h, r in ((303.2, 2.6, 8.6), (320.2, 2.6, 8.6), (317.2, 2.0, 7.4)): o = plate('hinge.leaf', turned([(a, -b) for a, b in leaf(r)]), -h / 2, h / 2, s.zinc, 0.4); o.rotation_euler = (math.radians(-90), 0, 0); o.location = (0, y * K, 0)
    up = (math.radians(-90), 0, 0); lathe('hinge.sleeve', [(4.0, 304.6), (6.4, 304.8), (6.4, 315.8), (4.0, 316)], s.black, (x, 0, z), 40, up); lathe('hinge.pin', [(0.01, 298.2), (2.6, 298.4), (3.4, 299.4), (3.4, 301.8), (3.4, 321.4), (5.4, 321.5), (5.4, 323.4), (4.6, 324.4), (0.01, 324.8)], s.plug, (x, 0, z), 40, up)
    box('hinge.web', -259.4, -257.2, 302, 321.4, FACE, z - 5, s.zinc, 0.4)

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
        rail(k, -198.8 if k > 0 else -236, 214, s)

def opening(s):
    """the throat down to the balls, the glass unit in its metal frame"""
    ring('throat', curl([(216.2, -3), (216.4, 8), (217.0, 8.6), (217.1, 17), (217.7, 17.6), (217.9, 31), (218.0, 35.4), (218.4, 36.4), (221.6, 36.4), (221.8, 36.6), (225.2, 36.6), (225.6, 37.6), (230.4, 37.6), (230.4, 30), (224, 20), (224, -3)], 0.6, 3), s.gloss)
    ring('throat.line', [(219.9 - 1.75 * math.cos(a), 36.2 + 2.6 * math.sin(a)) for a in [math.pi * i / 10 for i in range(11)]], s.plated); cable('throat.cable', 227.9, 39.0, 3.7, s.tin)
    ring('glass.frame', curl([(213.8, 18.4), (213.8, 19.2), (215.2, 19.4), (215.2, 27.2), (214.2, 27.6), (214.2, 28.8), (217.3, 28.8), (217.3, 18.4)], 0.25, 2), s.steel)
    # the ring is graduated like a compass, printed in silver
    vs = []; fs = []
    for i in range(180):
        a = 2 * math.pi * i / 180; long = 0 if i % 5 else 1; w = 0.32 if long else 0.2; d = (math.cos(a), math.sin(a)); c = HI if d[1] > 1e-6 else -HI if d[1] < -1e-6 else 0; n = len(vs)
        for q, v in ((222.5, -w), (225.0 if long else 223.8, -w), (225.0 if long else 223.8, w), (222.5, w)): vs.append((q * d[0] - v * d[1], c + q * d[1] + v * d[0], 36.66))
        fs.append((n, n + 1, n + 2, n + 3))
    mesh('throat.scale', vs, fs, s.print)
    with layer('front'):
        for z in (19.8, 27.0): o = mesh('GLASS.pane', [(x, y, z) for x, y in stadium(215.4)], [tuple(range(130))], s.pane)

def build():
    old = set(bpy.data.objects); s = stuff(); shell(s); opening(s); crest(s); lock(s); hinge_top(s); hinge(F['foot'] - 3, -1, s)
    for k, seed in ((1, 11), (-1, 29)):
        ice_right(k, s, seed); speaker(k, s, random.Random(seed)); ornament(k, s, random.Random(seed + 5))
    try: import art as prints
    except ImportError: prints = None
    if hasattr(prints, 'title'): prints.title()
    if hasattr(prints, 'put') and 'warn-pinch' in prints.SIZES:
        o = prints.put('warn-pinch', 0, 0, 0, 'film', 0.86); o.matrix_basis = Matrix.Translation((-(X - 0.92) * K, -118 * K, 27.2 * K)) @ Matrix(((0, 0, -1, 0), (1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    if __import__('os').environ.get('AURORA_COUNT'):
        dg = bpy.context.evaluated_depsgraph_get(); n = {}
        for o in set(bpy.data.objects) - old:
            if o.type in ('MESH', 'CURVE'): me = o.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); q = o.name.split('.0')[0]; n[q] = n.get(q, 0) + len(me.loop_triangles)
        print('AURORA frame triangles', sum(n.values()), sorted(n.items(), key=lambda q: -q[1])[:12])
