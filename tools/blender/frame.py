"""The outer frame and the door of machine p1: beams, hinges, lock, speakers, the opening with its glass, and the ice with its lamps."""
import bmesh, numpy as np
from mathutils import Matrix
from mathutils.geometry import delaunay_2d_cdt
from kit import *
import kit

F = DATA['frame']
X, TOP, BOTTOM, FACE = F['half'], F['top'], F['bottom'], F['face']
HI, RO = F['high'], F['opening']
# ICE_LOOK=1 colours the lamps as the game does at rest, to judge the picture; the game's own pictures are taken in white
LOOK = os.environ.get('ICE_LOOK')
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

def crackle(name, pts, z, m, step=5.0, high=2.4, thick=1.6, rnd=random):
    """a sheet of small broken facets over an outline: `z(x, y)` is its height, both faces are cut differently"""
    pts = turned(pts); xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; edge = []
    for a, b in zip(pts, pts[1:] + pts[:1]):
        n = max(1, round(math.dist(a, b) / step)); edge += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    grid = []; y = min(ys)
    while y < max(ys):
        x = min(xs)
        while x < max(xs):
            q = (x + rnd.uniform(-0.48, 0.48) * step, y + rnd.uniform(-0.48, 0.48) * step)
            if inside(q, pts) and gap_to(q, pts) > step * 0.45: grid.append(q)
            x += step
        y += step * 0.87
    n = len(edge); v2, _, tris, *_ = delaunay_2d_cdt([Vector(p) for p in edge + grid], [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-4)
    k = len(v2); lift = [rnd.uniform(-1, 1) ** 3 * high if i >= n else 0 for i in range(k)]; back = [rnd.uniform(-1, 1) * high * 0.6 if i >= n else 0 for i in range(k)]
    vs = [(p.x, p.y, z(p.x, p.y) + lift[i]) for i, p in enumerate(v2)] + [(p.x, p.y, z(p.x, p.y) - thick - max(0, high * 0.3 - back[i])) for i, p in enumerate(v2)]
    return mesh(name, vs, [tuple(t) for t in tris] + [(a + k, c + k, b + k) for a, b, c in tris] + [(i, i + k, (i + 1) % n + k, (i + 1) % n)[::-1] for i in range(n)], m)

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

def pane(name):
    """a glass pane as one sheet: nothing but its reflection, and a trace of green"""
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links; n.clear()
    out = n.new('ShaderNodeOutputMaterial'); t = n.new('ShaderNodeBsdfTransparent'); t.inputs[0].default_value = (0.972, 0.985, 0.978, 1); g = n.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = 0.01
    f = n.new('ShaderNodeFresnel'); f.inputs[0].default_value = 1.5; k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = 1.7; x = n.new('ShaderNodeMixShader')
    l.new(f.outputs[0], k.inputs[0]); l.new(k.outputs[0], x.inputs[0]); l.new(t.outputs[0], x.inputs[1]); l.new(g.outputs[0], x.inputs[2]); l.new(x.outputs[0], out.inputs[0]); return m

def stuff():
    s = Stuff()
    s.silver = flake('silver', (0.68, 0.705, 0.74), 0.88, 0.27, 0.5, 0.05)
    s.navy = flake('navy', (0.004, 0.017, 0.07), 0.25, 0.2, 1.0, 0.12)
    s.gloss = rough(mat('gloss', Base_Color=(0.006, 0.006, 0.008, 1), Coat_Weight=0.5, Coat_Roughness=0.03), 0.06, 0.2, 1.3)
    s.black = bump(rough(mat('grain', Base_Color=(0.016, 0.017, 0.019, 1)), 0.42, 0.6, 2), 26, 0.35, 0.006, 5)
    s.chrome = rough(mat('chrome', Base_Color=(0.86, 0.88, 0.9, 1), Metallic=1.0), 0.03, 0.12, 2.2)
    s.zinc = rough(bump(mat('zinc', Base_Color=(0.7, 0.71, 0.7, 1), Metallic=1.0), 2, 0.04, 0.01, 4, (1, 9, 1)), 0.2, 0.42, 3)
    s.alu = rough(bump(mat('alu', Base_Color=(0.68, 0.69, 0.7, 1), Metallic=1.0), 5, 0.12, 0.01, 6, (8, 0.3, 8)), 0.28, 0.46, 1)
    s.steel = mat('steel', Base_Color=(0.3, 0.31, 0.32, 1), Metallic=1.0, Roughness=0.34)
    s.hole = mat('hole', Base_Color=(0.004, 0.004, 0.005, 1), Roughness=0.6)
    s.pcb = rough(mat('pcb', Base_Color=(0.8, 0.82, 0.82, 1)), 0.3, 0.5, 4)
    s.cup = mat('cup', Base_Color=(0.84, 0.88, 0.92, 1), Roughness=0.28)
    s.ice = glowing('ice', (0.8, 0.925, 1.0, 1), 0.09, 0.012)
    s.frost = glowing('frost', (0.86, 0.95, 1.0, 1), 0.3, 0.13)
    s.core = [glowing('core' + str(i), (0.92, 0.97, 1, 1), a, r) for i, (a, r) in enumerate(((0.22, 0.03), (0.42, 0.08), (0.75, 0.2)))]
    s.led = mat('led', Base_Color=(0.85, 0.85, 0.82, 1), Roughness=0.4)
    s.ply = mat('ply', Base_Color=(0.55, 0.4, 0.24, 1), Roughness=0.62)
    s.slit = [glow('slit', TINT[2] if LOOK else (1, 1, 1), 9)] * 2
    s.ply2 = mat('ply2', Base_Color=(0.4, 0.27, 0.15, 1), Roughness=0.7)
    s.pane = pane('pane')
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
        if rnd.random() < 0.6:  # solid ones bend what lies behind, and have air caught in them
            c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices) / K; air += [(c.x + rnd.gauss(0, 5), c.y + rnd.gauss(0, 7), max(FLOOR + 4, c.z + rnd.uniform(-4, 1)), rnd.uniform(0.25, 0.55) if rnd.random() < 0.8 else rnd.uniform(0.7, 1.1)) for _ in range(rnd.randint(2, 7))]; continue
        q = shrink(me, wall)
        if len(q) > 3: core.append(hull([(x, y, z if z > FLOOR + 1 else FLOOR - 7) for x, y, z in q]))
    inner = cut(floe[1](wall), core, 'UNION'); inner = cut(inner, [solid(region, [(wall, FLOOR - 9), (wall + 2.6, 160)])], 'INTERSECT')
    if free: outer = cut(outer, list(free), 'UNION')
    if pocket: outer = cut(outer, [pocket], 'DIFFERENCE')
    me = tidy(cut(outer, [inner], 'DIFFERENCE'), 1.0, 0.7); o = obj(bpy.data.objects.new(name, me), s.ice); me.materials.append(s.frost)
    for p in me.polygons:
        if p.normal.z > 0.15 and p.area > 0.3 and rnd.random() < 0.1: p.material_index = 1
    vs = []; fs = []; n = 8
    for x, y, z, r in air:
        a = len(vs); vs += [(x + r * math.sin(math.pi * j / 6) * math.cos(2 * math.pi * i / n), y + r * math.sin(math.pi * j / 6) * math.sin(2 * math.pi * i / n), z + r * math.cos(math.pi * j / 6)) for j in range(1, 6) for i in range(n)] + [(x, y, z + r), (x, y, z - r)]
        fs += [(a + j * n + i, a + j * n + (i + 1) % n, a + (j + 1) * n + (i + 1) % n, a + (j + 1) * n + i) for j in range(4) for i in range(n)] + [(a + 5 * n, a + (i + 1) % n, a + i) for i in range(n)] + [(a + 5 * n + 1, a + 4 * n + i, a + 4 * n + (i + 1) % n) for i in range(n)]
    if vs: mesh('air', vs, fs, s.ice, True)
    return round_off(o, 0.75, 3)

def lamps(chain, group, s, z=BED, step=15.0, power=330):
    """white LEDs along a line, all of one group: housings, and the small windows that shine"""
    pts = []; left = step / 2
    for a, b in zip(chain, chain[1:]):
        d = math.dist(a, b)
        while left < d: pts.append((a[0] + (b[0] - a[0]) * left / d, a[1] + (b[1] - a[1]) * left / d, math.atan2(b[1] - a[1], b[0] - a[0]))); left += step
        left -= d
    def boxes(w, h, z0, z1):
        vs = []; fs = []
        for x, y, t in pts:
            n = len(vs); c, q = math.cos(t), math.sin(t)
            for zz in (z0, z1):
                for u, v in ((-w, -h), (w, -h), (w, h), (-w, h)): vs.append((x + u * c - v * q, y + u * q + v * c, zz))
            fs += [(n + 4, n + 5, n + 6, n + 7)] + [(n + i, n + (i + 1) % 4, n + 4 + (i + 1) % 4, n + 4 + i) for i in range(4)]
        return vs, fs
    mesh('led', *boxes(2.5, 1.9, z, z + 1.5), s.led)
    g = int(group[3:]); lamp(mesh('led.' + group, *boxes(1.7, 1.25, z + 1.4, z + 1.56), glow('led.' + group, TINT[g] if LOOK else (1, 1, 1), power)), group)
    return pts

RAIL = [(-236, 237), (-199, 241), (-160, 254.6), (-119, 254.6), (-111, 250), (-92, 250), (-84, 255.6), (81, 255.6), (89, 250), (108, 250), (116, 255), (146, 255), (172, 247.5), (191, 245)]
def rail_at(y):
    for (y0, x0), (y1, x1) in zip(RAIL, RAIL[1:]):
        if y0 <= y <= y1: return x0 + (x1 - x0) * (y - y0) / (y1 - y0)
    return RAIL[0][1] if y < RAIL[0][0] else RAIL[-1][1]
def along(y0, y1, d=0.7): return [(rail_at(y) - d, y) for y in [y0, *[p[0] for p in RAIL if y0 < p[0] < y1], y1]]

# the crystals of the right half: height angle (or y in the middle), distance, turn off the frame's line, length, width, height, whether the tip stands out over the black ring
LOW = [(-66, 242, 6, 92, 22, 30, 0), (-55, 250, -12, 96, 32, 46, 0), (-46, 266, 8, 118, 40, 54, 0), (-43, 239, 17, 74, 18, 30, 1), (-35, 249, -9, 104, 30, 56, 0), (-29, 239, 14, 58, 17, 38, 0), (-50, 292, -24, 84, 32, 42, 0), (-60, 268, -20, 76, 24, 36, 0)]
MID = [(-68, 243, 5, 84, 22, 42, 0), (-34, 247, -6, 92, 18, 50, 0), (-8, 236, 9, 66, 15, 36, 1), (22, 243, 4, 98, 21, 54, 0), (52, 249, -7, 72, 16, 47, 0), (74, 237, 9, 62, 15, 38, 0)]
UP = [(29, 241, -5, 98, 26, 50, 0), (37, 254, 10, 116, 36, 64, 0), (32, 234, 13, 62, 15, 34, 1), (46, 249, -9, 112, 34, 66, 0), (49, 274, 5, 84, 30, 52, 0), (55, 238, 11, 86, 22, 50, 1), (61, 256, -7, 92, 30, 58, 0), (40, 274, -22, 72, 24, 44, 0)]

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
    upper = arc(229, 24.0, 62, True, 12) + [(120, 226.5), (150, 240), (171, 241), (175.5, 242), (190.5, 225.8), (215, 220.4), (239.6, 208.6), (rail_at(190.5) - 0.7, 199)] + along(106.5, 190.5)[::-1]
    for name, region, tall, rows in (('low', lower, lambda y: 36 + 14 * (y + 236) / 130, LOW), ('mid', middle, lambda y: 40, MID), ('up', upper, lambda y: 46 + 12 * (y - 100) / 130, UP)):
        region = flip(region); own, free = crystals(k, rows, rnd, rows is MID); lump('ICE.' + name, region, ground(region, tall, rnd, 17 if rows is MID else 25), own, s, rnd, free=free); channel(region, s, rnd)
    g = (lambda i: f'ice{7 - i}') if k > 0 else (lambda i: f'ice{i}'); side = lambda pts: [(k * x, y) for x, y in pts]
    lamps(side([(92, -226), (150, -210), (190, -190), (214, -168), (234, -132), (240, -114)]), g(0), s); lamps(side([(120, -227), (214, -224)] + ([(215, -200)] if k > 0 else [(232, -222)]) + [(236, -194), (246, -160), (247, -120)]), g(0), s)
    lamps(side([(238, -90), (243, -80), (243, 78), (238, 88)]), g(1), s, step=12)
    lamps(side([(242, 112), (236, 130), (222, 160), (196, 190), (164, 214), (128, 226)]), g(2), s); lamps(side([(249, 114), (247, 148), (238, 184), (214, 210), (176, 230)]), g(2), s)

def channel(region, s, rnd):
    """the white cup behind a moulding, its floor the lamps' board, and the sheet of small facets before the lamps"""
    r = inset(region, 1.4); me = solid(r, [(0, FLOOR - 0.6), (1.2, BED)]); f = me.polygons[-1]  # open upwards: seen from inside
    b = bmesh.new(); b.from_mesh(me); b.faces.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.faces[-1], b.faces[-2]], context='FACES_ONLY'); b.to_mesh(me); b.free(); obj(bpy.data.objects.new('tub', me), s.cup)
    crackle('mirror', inset(region, 2.4), lambda x, y: BED + 0.7, s.cup, 9, 0.6, 0.4, rnd)
    o = crackle('core', inset(region, 3.2), lambda x, y: FLOOR + 3.2, s.core[0], 3.1, 1.7, 1.1, rnd)
    for m in s.core[1:]: o.data.materials.append(m)
    for p in o.data.polygons: q = rnd.random(); p.material_index = 0 if q < 0.45 else 1 if q < 0.8 else 2

# ---------------------------------------------------------------- the crest with the seat of the title

SEAT = FACE + F['brow'] + 10.6  # where the title's plate stands

def seat():
    """the outline of the title's plate, whose letters and plate are made by art.py"""
    try: import art as prints; return [(x, y + F['title']['y']) for x, y in prints._shape().PLATE]
    except Exception: return [(-153, 279), (-124, 311), (124, 311), (153, 279), (120, 241), (-120, 241)]

def crest(s):
    rnd = random.Random(71); low = arc(229.4, 63, 117, True, 18)
    peak = [(-120, 228), (-150, 241.5), (-170, 243), (-170, 262), (-172, 300), (-165, 318), (-144, 309), (-126, 321), (-101, 312), (-72, 322), (-38, 313), (-9, 322), (4, 320), (33, 314), (58, 322), (92, 311), (118, 321), (139, 312), (163, 319), (172, 301), (170, 262), (170, 243), (150, 241.5), (120, 228)]
    region = turned(low + peak); sh = []
    plate = inset(turned(seat()), -1.1)
    for i in range(30):
        a = 2 * math.pi * (i + rnd.uniform(-0.3, 0.3)) / 30; c, q = math.cos(a), math.sin(a)
        x = 154 * math.copysign(abs(c) ** 0.5, c); y = 277 + 35 * math.copysign(abs(q) ** 0.6, q); far = abs(x) > 135
        sh.append(shard(x, y, math.atan2(q * (1.5 if far else 0.9), c) + rnd.gauss(0, 0.22), rnd.uniform(56, 84), rnd.uniform(20, 32), (76 if far else 62) + rnd.uniform(-10, 14), rnd))
    lump('ICE.crest', region, ground(region, lambda y: 78, rnd, 26), sh, s, rnd, 2.8, solid(plate, [(0, SEAT), (-0.8, 190)])); channel(region, s, rnd)
    for k, g in ((1, 'ice4'), (-1, 'ice3')):
        f = lambda pts: [(k * x, y) for x, y in pts]
        lamps(f([(4, 313), (60, 313), (120, 311), (160, 306)]), g, s, step=15); lamps(f([(6, 247), (60, 243), (104, 232), (140, 244), (158, 256), (158, 300)]), g, s, step=15); lamps(f([(146, 252), (146, 304)]), g, s, step=15)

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

def speaker(k, s, rnd):
    x0, y0, r = F['speaker']['x'], F['speaker']['y'] - 3, F['speaker']['r']; flip = lambda pts: turned([(k * x, y) for x, y in pts]); H = FACE + F['horn']
    line = flip([(260, 214), (260, 312), (252, 320), (181, 320), (175, 313), (173.4, 262), (177, 244), (192, 227), (216, 221.5), (241, 209.5), (257, 192), (260, 192)])
    under = solid(line, [(0, FACE - 1), (0, H - 24), (0.8, H - 23)]); slots = [hull([(k * (260 + a), y + b, z + c) for a in (-3, 2) for b in (0, 3) for c in (-9, 9)]) for y in range(246, 300, 8) for z in (72,)]
    body('horn.base', cut(under, slots, 'DIFFERENCE'), s.navy, 0.7)
    c0 = [(259.4, 214), (259.4, 311.6), (251.6, 319.4), (181.4, 319.4), (175.6, 312.8), (174, 262), (177.6, 244.4), (192.4, 227.6), (216.2, 222.1), (241.3, 210.1), (257.2, 192.6), (259.4, 192.6)]
    ze = [H - 9, H - 7, H - 7, H - 6, H - 9, H - 10, H - 9, H - 10, H - 11, H - 15, H - 21, H - 20]
    oct = [(x0 + (r + 6.2) * math.cos(a), y0 + (r + 6.2) * math.sin(a), H + (4.5 if math.sin(a) > 0.3 else 1.5)) for a in [math.pi / 8 + math.pi / 4 * i for i in range(8)]]
    ridge = [(197, 240, H - 0.5), (221, 233, H + 2.5), (247, 216, H - 5), (255.4, 238, H - 2)]
    cap = relief(flip(c0), ze if k > 0 else ze[::-1], [(k * x, y, z) for x, y, z in oct + ridge], H - 22, [(i, (i + 1) % 8) for i in range(8)] + [(8, 9), (9, 10), (9, 11)])
    lane = [(x0 + q * math.cos(a), y0 + q * math.sin(a)) for q, ang in ((r + 12.0, range(8)), (r + 9.2, range(7, -1, -1))) for a in [math.radians(196 + 7 * i) for i in ang]]
    lane = flip(lane); inlay = solid(inset(lane, 0.25), [(0, H - 20), (0, H - 1.6)])
    body('horn.inlay', cut(inlay, [relief(flip(c0), ze if k > 0 else ze[::-1], [(k * x, y, z - 0.9) for x, y, z in oct + ridge], H - 24, [(i, (i + 1) % 8) for i in range(8)] + [(8, 9), (9, 10), (9, 11)])], 'INTERSECT'), s.navy, 0.2)
    def cone(ra, za, rb, zb, n=72): return hull([(k * x0 + q * math.cos(2 * math.pi * i / n), y0 + q * math.sin(2 * math.pi * i / n), z) for q, z in ((ra, za), (rb, zb)) for i in range(n)])
    bars = [hull([(k * (x + u * 2.3 + v * 3.5), 229.5 + v * 5.5 - (x - 206) * 0.36, z) for u in (-1, 1) for v in (-1, 1) for z in (H - 16, H + 9)]) for x in (203, 212, 221)]
    seam = [hull([(k * (a[0] + u), a[1] + v, z) for a in p for u, v in ((-0.35, -0.35), (0.35, 0.35), (-0.35, 0.35), (0.35, -0.35)) for z in (H - 3.2, H + 20)]) for p in (((252, 200), (236, 243)), ((172, 290), (186, 296)), ((262, 262), (250, 264)))]
    cap = cut(cap, [cone(r + 3.4, H - 26, r + 4.2, H - 6), cone(r + 4.0, H - 6.01, r + 5.6, H + 6)] + seam + bars + [solid(lane, [(0, H - 24), (0, H + 20)])], 'DIFFERENCE')
    body('horn.cap', cap, s.silver, 0.8)
    lathe('horn.rim', [(r + 3.0, -16), (r + 3.3, -1), (r + 2.7, 0.6), (r + 1.5, 1.1), (r + 0.4, 0.5), (r, -0.8), (r - 0.4, -3), (r - 0.4, -16)], s.chrome, (k * x0, y0, H - 7), 96)
    o = net('FRAME.net', r + 2, s.black); o.location = (k * x0 * K, y0 * K, (H - 12.5) * K)
    lathe('cone', [(r - 1, 0), (r - 3, 0.6), (r - 6, 0.2), (r - 7, -1), (11, -10), (10.5, -9.5), (7, -7.4), (0.01, -6.6)], s.gloss, (k * x0, y0, H - 18), 64)
    # three slits of light in its chin
    for x in (203, 212, 221):
        me = hull([(k * (x + u * 2.0 + v * 3.3), 229.5 + v * 5.2 - (x - 206) * 0.36, z) for u in (-1, 1) for v in (-1, 1) for z in (H - 14, H - 2.6)]); body('slit', me, s.frost, 0.4)
        lamp(box('slit.led', k * x - 2, k * x + 2, 224 - (x - 206) * 0.36, 234 - (x - 206) * 0.36, H - 16, H - 15.4, s.slit[k > 0], 0), 'ice5' if k > 0 else 'ice2')
    for x, y in ((252.6, 305), (182, 305)): screw(k * x, y, H - 5.4, 2.4, s.zinc, s.hole)

# ---------------------------------------------------------------- the frame and the door

def claw(k, y, s):
    """a bracket that holds two mouldings of ice where they meet"""
    a = [(259.9, -9, 34), (259.9, 9, 34), (227, -5.5, 34), (227, 5.5, 34), (259.9, -8, 66), (259.9, 8, 66), (256, -4.4, 83), (256, 4.4, 83), (243, -4, 84), (243, 3.6, 84), (227, -5.5, 41), (227, 5.5, 41), (232, 0.2, 60)]
    b = [(251, -2.2, 80), (251, 2.2, 80), (257, -2.6, 81), (257, 2.6, 81), (240, -1.6, 85.4), (240, 1.4, 85.4), (252, 0, 90), (235, 0, 68), (260.6, -2, 60), (260.6, 2, 60)]
    f = lambda p: hull([(k * x, y + v * (1 if k > 0 else 0.96), z) for x, v, z in p]); body('claw', f(a), s.silver, 0.7); body('claw.blade', f(b), s.chrome, 0.5)

def lock(s):
    line = [(227.4, -236), (260, -236), (260, -199.4), (253, -199.4), (227.4, -203.4)]; x, y, z = 244, -217.5, 57
    q = lambda r, z0, z1, n=48: hull([(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), h) for h in (z0, z1) for i in range(n)])
    body('lock.block', cut(solid(line, [(0, FACE - 1), (0.5, z - 3), (3, z)]), [q(10.6, 40, 80)], 'DIFFERENCE'), s.silver, 0.7)
    lathe('lock.ring', [(10.3, -9), (10.3, 0.6), (9.7, 1.4), (8.4, 1.6), (7.7, 1.1), (7.3, 0.2), (7.2, -9)], s.chrome, (x, y, z), 72)
    slot = [hull([(x + a, y + b, h) for a in (-0.75, 0.75) for b in (-4.6, 4.6) for h in (z - 9, z + 9)]), hull([(x + a, y + b, h) for a in (-1.5, 1.5) for b in (-1.2, 1.4) for h in (z - 9, z + 9)])]
    body('lock.plug', cut(q(6.9, z - 14, z - 1.1), slot, 'DIFFERENCE'), s.zinc, 0.25)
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
        for y in (BOTTOM + 40, -260, 40, TOP - 40): lathe('post.screw', [(4, 0), (4, 0.4), (3, 1.4), (0.01, 1.9)], s.zinc, (k * (X - 1.2), y, -50), 28, (0, math.radians(90 * k), 0))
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
        # the bright edge that holds the ice
        y0 = -198.8 if k > 0 else -236; line = along(y0, 191, 0) + [(260, 191), (260, y0)]; n = len(line); me = [(258.2, y, 54 + 9 * min(1, (260 - rail_at(y)) / 16)) for y in (y0 + 3, -196 if k < 0 else -190, -160, -119, -111, -92, -84, -30, 30, 81, 89, 108, 116, 146, 172, 189)]
        me = [((rail_at(y) + 260) / 2 + 0.6, y, z) for _, y, z in me]; ze = [47] * (n - 2) + [45, 45]
        body('edge', relief([(k * x, y) for x, y in line], ze, [(k * x, y, z) for x, y, z in me], FACE + 8.4, [(i, i + 1) for i in range(len(me) - 1)]), s.silver, 0.5)
        body('edge.base', solid(turned([(k * x, y) for x, y in line]), [(0.5, FACE - 1), (0.5, FACE + 7.8)]), s.navy, 0.4)

def opening(s):
    """the throat down to the balls, the glass unit in its metal frame"""
    ring('throat', curl([(216.2, -3), (216.6, 29), (218.6, 37), (221.5, 40.2), (226, 40.4), (228.2, 38.2), (228.2, 30), (224, 20), (224, -3)], 1.6), s.gloss)
    ring('glass.frame', curl([(213.8, 18.4), (213.8, 19.2), (215.2, 19.4), (215.2, 27.2), (214.2, 27.6), (214.2, 28.8), (216.9, 28.8), (216.9, 18.4)], 0.25, 2), s.steel)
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
