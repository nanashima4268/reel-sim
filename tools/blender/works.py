"""
The clear mouldings and mechanisms on the board: the great structure round the LCD with its stage, warp and ice, the
crystal and what moves it, the mouths and their doors, the covers over the right-hand way.
Balls touch the lines of DATA.board.walls at 0.75 mm, so every wall here is 1.5 mm thick there, from the board (z 0) to GAP.
"""
import sys
import numpy as np
from kit import *

B = DATA['board']; GAP = DATA['gap']; LCD = DATA['frame']['lcd']
TRY = {}  # WORKS_TRY=1: lamps in the game's colours, a few balls and a count of triangles; WORKS_ONLY=ice,screen: only these

# ------------------------------------------------------------------------------------------------ shapes
def offset(pts, d, closed=False):
    """moves a line to its left by d (mitred)"""
    P = np.array(pts, float); n = len(P); out = []
    for i in range(n):
        a = P[i] - P[i - 1] if closed or i else None; b = P[(i + 1) % n] - P[i] if closed or i < n - 1 else None
        na = nb = None
        if a is not None: a = a / np.hypot(*a); na = np.array([-a[1], a[0]])
        if b is not None: b = b / np.hypot(*b); nb = np.array([-b[1], b[0]])
        if na is None: q = nb
        elif nb is None: q = na
        else: m = na + nb; q = m / max(0.35, m @ na)
        out.append(tuple(P[i] + q * d))
    return out

def rounded(pts, r, closed=False, n=5, step=0):
    """rounds the corners of a line; `step` also divides its straight parts"""
    if closed: q = soft(pts, r, n)
    else:
        q = [tuple(pts[0])]
        for i in range(1, len(pts) - 1): q += soft([pts[i - 1], pts[i], pts[i + 1]], r, n)[n + 1:2 * n + 2]
        q.append(tuple(pts[-1]))
    if not step: return q
    out = []
    for a, b in zip(q, q[1:] + ([q[0]] if closed else [])):
        k = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) // step))
        out += [(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k) for j in range(k)]
    return out if closed else out + [q[-1]]

def mesh(name, vs, fs, m, sharp=32, at=(0, 0, 0)):
    """vertices in mm"""
    me = bpy.data.meshes.new(name); me.from_pydata([(x * K, y * K, z * K) for x, y, z in vs], [], fs); me.validate()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(sharp))
    return obj(bpy.data.objects.new(name, me), m, at)

def sweep(name, line, prof, m, closed=False, r=5, fillet=0.45, sharp=32, n=5):
    """a section [(distance to the left, z)], a closed ring, drawn along a line whose corners are rounded by r"""
    p = soft(prof, fillet, 3) if fillet else prof
    rings = []
    for d, z in p:
        rings.append([(x, y, z) for x, y in rounded(offset(line, d, closed), r, closed, n)])
    k = len(rings); c = len(rings[0]); vs = [v for ring in rings for v in ring]; fs = []
    for j in range(k):
        for i in range(c if closed else c - 1):
            i2 = (i + 1) % c; j2 = (j + 1) % k
            fs.append((j * c + i, j * c + i2, j2 * c + i2, j2 * c + i))
    if not closed: fs += [tuple(j * c for j in range(k)), tuple(j * c + c - 1 for j in reversed(range(k)))]
    o = mesh(name, vs, fs, m, sharp); return fix(o)

def fix(o):
    """turns the faces outwards"""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free(); return o

def distance(X, Y, poly):
    """signed distance to a closed polygon, positive inside"""
    d = np.full(X.shape, 1e9); inside = np.zeros(X.shape, bool)
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        dx, dy = x1 - x0, y1 - y0; u = np.clip(((X - x0) * dx + (Y - y0) * dy) / (dx * dx + dy * dy + 1e-12), 0, 1)
        d = np.minimum(d, np.hypot(X - x0 - u * dx, Y - y0 - u * dy))
        with np.errstate(divide='ignore', invalid='ignore'): inside ^= ((y0 > Y) != (y1 > Y)) & (X < (x1 - x0) * (Y - y0) / (y1 - y0) + x0)
    return np.where(inside, d, -d)

def blur(H, k):
    for _ in range(k):
        P = np.pad(H, 1, mode='edge'); H = (P[1:-1, 1:-1] * 2 + P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:]) / 6
    return H

def relief(name, X, Y, H, low, m, thick=2.5, soften=10, sharp=40):
    """a moulding whose front is the height H over a grid; it ends where H falls to `low`, and is hollow from behind"""
    low = low + 0.02; ny, nx = H.shape; In = H > low
    back = np.maximum(low, np.minimum(blur(H, soften) - thick, H - 0.5))
    vs = []; fs = []; top = {}; bot = {}; cut = {}
    xs, ys = X[0], Y[:, 0]
    def T(j, i):
        if (j, i) not in top: top[j, i] = len(vs); vs.append((xs[i], ys[j], H[j, i])); bot[j, i] = len(vs); vs.append((xs[i], ys[j], back[j, i]))
        return top[j, i]
    def C(a, b):
        k = (a, b) if a < b else (b, a)
        if k not in cut:
            ha, hb = H[a], H[b]; t = (low - ha) / (hb - ha); cut[k] = len(vs)
            vs.append((xs[a[1]] + (xs[b[1]] - xs[a[1]]) * t, ys[a[0]] + (ys[b[0]] - ys[a[0]]) * t, low))
        return cut[k]
    any_ = In[:-1, :-1] | In[1:, :-1] | In[:-1, 1:] | In[1:, 1:]
    for j, i in zip(*np.nonzero(any_)):
        ring = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]; f = []; g = []
        for a, b in zip(ring, ring[1:] + ring[:1]):
            if In[a]: f.append(T(*a)); g.append(bot[a])
            if In[a] != In[b]: c = C(a, b); f.append(c); g.append(c)
        if len(f) > 2: fs.append(tuple(f)); fs.append(tuple(reversed(g)))
    return tidy(mesh(name, vs, fs, m, sharp), 1.2, sharp)

def tidy(o, flat, sharp):
    """joins the triangles that lie in one plane"""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.dissolve_limit(b, angle_limit=math.radians(flat), use_dissolve_boundaries=False, verts=b.verts, edges=b.edges); bmesh.ops.triangulate(b, faces=[f for f in b.faces if len(f.verts) > 4]); b.to_mesh(o.data); b.free()
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); o.data.set_sharp_from_angle(angle=math.radians(sharp)); return o

def grid(x0, x1, y0, y1, step):
    return np.meshgrid(np.arange(x0, x1 + step, step), np.arange(y0, y1 + step, step))

def ball(x, y, z, m): return lathe('ball', [(max(0.001, 5.5 * math.sin(math.pi * i / 32)), -5.5 * math.cos(math.pi * i / 32)) for i in range(33)], m, (x, y, z), 64)

# ------------------------------------------------------------------------------------------------ materials
class M: pass

def paint(o, f, name='paint'):
    """colours a mesh by place: f(x, y, z in mm) -> rgb"""
    me = o.data; n = len(me.vertices); co = np.empty(n * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) / K
    c = np.ones((n, 4)); c[:, :3] = f(co[:, 0], co[:, 1], co[:, 2]); me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.ravel()); return o

def facets(o, f, seed, lo=0.15, hi=1.5, name='shine'):
    """like paint(), but every facet has one brightness of its own, as cut resin has over a lamp; the dark ones have the deeper colour"""
    me = o.data; g = np.random.default_rng(seed); n = len(me.polygons); c = np.empty(n * 3); me.polygons.foreach_get('center', c); c = c.reshape(-1, 3) / K; k = np.empty(n, 'i4'); me.polygons.foreach_get('loop_total', k)
    v = np.ones((n, 4)); q = f(c[:, 0], c[:, 1], c[:, 2]); t = g.uniform(lo, hi, n)[:, None] ** 1.3; deep = np.where(q[:, 2:] > q[:, :1], np.array([[1.9, 1.25, 0.8]]), np.array([[0.8, 1.3, 1.7]]))
    v[:, :3] = q * np.where(t < 1, t ** deep, t); v = np.repeat(v, k, 0); v[:, :3] *= g.uniform(0.35, 1.65, len(v))[:, None]; me.color_attributes.new(name, 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', v.ravel()); return o

def shatter(o, seed, high, cuts=1):
    """cuts every facet into smaller ones that lie a little askew"""
    import bmesh
    g = random.Random(seed); b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.triangulate(b, faces=b.faces[:]); old = set(b.verts); bmesh.ops.subdivide_edges(b, edges=b.edges[:], cuts=cuts, use_grid_fill=True)
    for v in b.verts:
        if v not in old: v.co.z += g.uniform(-high, high) * K
    b.to_mesh(o.data); b.free(); o.data.set_sharp_from_angle(angle=math.radians(3)); return o

def turned(name, prof, q, at=(0, 0, 0), n=48):
    """a closed section turned about z: a ring that is open in the middle"""
    c = len(prof); vs = [(at[0] + r * math.cos(2 * math.pi * i / n), at[1] + r * math.sin(2 * math.pi * i / n), at[2] + h) for r, h in prof for i in range(n)]
    return fix(mesh(name, vs, [(j * n + i, j * n + (i + 1) % n, (j + 1) % c * n + (i + 1) % n, (j + 1) % c * n + i) for j in range(c) for i in range(n)], q, 38))

def edged(m, r=0.12):
    """rounds the edges of a mesh that has none, as every tool leaves them"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; e = n.new('ShaderNodeBevel'); e.samples = 4; e.inputs['Radius'].default_value = r * K
    old = b.inputs['Normal'].links
    if old: l.new(e.outputs[0], old[0].from_node.inputs['Normal'])
    else: l.new(e.outputs[0], b.inputs['Normal'])
    return m

def scuffed(m, much=0.22):
    """hairlines from cloths and from balls: seen only where something shines in them"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; co = n.new('ShaderNodeTexCoord'); out = None
    for turn, seed in ((0.5, 0), (-0.9, 7.3)):
        mp = n.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0.2, 0.3, turn); mp.inputs['Scale'].default_value = (0.35, 26, 3); mp.inputs['Location'].default_value = (seed, seed, seed); x = n.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = 1.6; x.inputs['Detail'].default_value = 2
        r = n.new('ShaderNodeMapRange'); r.inputs[1].default_value = 0.66; r.inputs[2].default_value = 0.72; r.inputs[4].default_value = much; l.new(co.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], x.inputs['Vector']); l.new(x.outputs[0], r.inputs[0])
        a = n.new('ShaderNodeMath'); a.operation = 'ADD'; l.new(r.outputs[0], a.inputs[0])
        if out: l.new(out, a.inputs[1])
        else:
            old = b.inputs['Roughness'].links
            if old: l.new(old[0].from_socket, a.inputs[1])
            else: a.inputs[1].default_value = b.inputs['Roughness'].default_value
        out = a.outputs[0]
    l.new(out, b.inputs['Roughness']); return m

def painted(m):
    n = m.node_tree.nodes; l = m.node_tree.links; a = n.new('ShaderNodeVertexColor'); a.layer_name = 'paint'
    for q in list(n):
        if q.type == 'BSDF_PRINCIPLED': l.new(a.outputs[0], q.inputs['Base Color'])
        elif q.type in ('BSDF_TRANSLUCENT', 'BSDF_DIFFUSE'): l.new(a.outputs[0], q.inputs[0])
    return m

def diffuser(name, gloss=0.25):
    """a thin milky sheet that glows where lamps stand behind it"""
    m = mat(name, Base_Color=(0.8, 0.83, 0.85, 1), Roughness=gloss); n = m.node_tree.nodes; l = m.node_tree.links
    t = n.new('ShaderNodeBsdfTranslucent'); t.inputs[0].default_value = (0.85, 0.88, 0.9, 1); mx = n.new('ShaderNodeMixShader'); mx.inputs[0].default_value = 0.55
    l.new(n['Principled BSDF'].outputs[0], mx.inputs[1]); l.new(t.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n['Material Output'].inputs[0]); return m

def shining(m):
    """the lamps behind a milky sheet: their light on it is painted, since thousands of tiny lamps behind sheets drown in noise"""
    n = m.node_tree.nodes; a = n.new('ShaderNodeVertexColor'); a.layer_name = 'shine'; b = n['Principled BSDF']
    m.node_tree.links.new(a.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1; return m

def sheet(name, outline, z, m, group, spots, hue, peak=3.0, wide=3.0, floor=0.35, res=0.85, thick=0.7, grain=1.6):
    """a milky moulding with a fine lozenge grain; `spots` (x, y, strength) are the lamps behind it, `hue` a colour or a function of place"""
    xs = [p[0] for p in outline]; ys = [p[1] for p in outline]; X, Y = grid(min(xs) - 1, max(xs) + 1, min(ys) - 1, max(ys) + 1, res)
    H = np.minimum(z + 1.0 + 0.35 * abs(((X + Y) / grain % 1) - 0.5) + 0.35 * abs(((X - Y) / grain % 1) - 0.5), z + distance(X, Y, outline) * 4)
    o = relief(name, X, Y, H, z, m.pearl, thick, 6, 40); tint = np.array(TINT.get(group, (1, 1, 1)) if TRY else (1, 1, 1))
    if not callable(hue): c = hue; hue = lambda x, y, z: np.tile(np.array(c, float), (len(x), 1))
    paint(o, hue)
    def f(x, y, z):
        e = np.full(len(x), floor)
        for a, b, k in spots: e += k * np.exp(-((x - a) ** 2 + (y - b) ** 2) / (2 * wide * wide))
        return hue(x, y, z) * (peak * e)[:, None] * tint
    paint(o, f, 'shine'); return lamp(o, group)

def hazy(m, k):
    """no resin is quite clear: a share k of the light is thrown back by haze, scuffs and dust"""
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Transmission Weight'].default_value = 1 - k; return m

def dusty(m, scale=9, size=0.05, share=0.12, tone=(0.75, 0.74, 0.72, 1)):
    """dust that has settled: specks of 0.1 mm here and there"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']
    co = n.new('ShaderNodeTexCoord'); vo = n.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = scale
    near = n.new('ShaderNodeMath'); near.operation = 'LESS_THAN'; near.inputs[1].default_value = size
    sep = n.new('ShaderNodeSeparateColor'); some = n.new('ShaderNodeMath'); some.operation = 'LESS_THAN'; some.inputs[1].default_value = share
    both = n.new('ShaderNodeMath'); both.operation = 'MULTIPLY'
    l.new(co.outputs['Object'], vo.inputs['Vector']); l.new(vo.outputs['Distance'], near.inputs[0]); l.new(vo.outputs['Color'], sep.inputs[0]); l.new(sep.outputs[0], some.inputs[0])
    l.new(near.outputs[0], both.inputs[0]); l.new(some.outputs[0], both.inputs[1])
    w = b.inputs['Transmission Weight'].default_value
    mr = n.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = w; mr.inputs['To Max'].default_value = 0; l.new(both.outputs[0], mr.inputs[0]); l.new(mr.outputs[0], b.inputs['Transmission Weight'])
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = b.inputs['Base Color'].default_value; mx.inputs[7].default_value = tone
    l.new(both.outputs[0], mx.inputs[0]); l.new(mx.outputs[2], b.inputs['Base Color'])
    return m

def aged(m, tone=(0.16, 0.075, 0.025, 1)):
    """brass that has been to sea: brown where nobody rubs it, bright on every edge"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; bright = b.inputs['Base Color'].default_value[:]
    ao = n.new('ShaderNodeAmbientOcclusion'); ao.samples = 4; ao.inputs['Distance'].default_value = 1.6 * K; co = n.new('ShaderNodeTexCoord'); x = n.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = 5; x.inputs['Detail'].default_value = 5; l.new(co.outputs['Object'], x.inputs['Vector'])
    k = n.new('ShaderNodeMapRange'); k.inputs[1].default_value = 0.3; k.inputs[2].default_value = 0.75; k.inputs[3].default_value = 0.72; k.inputs[4].default_value = 1.12; l.new(x.outputs[0], k.inputs[0]); q = n.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.use_clamp = True; l.new(ao.outputs['AO'], q.inputs[0]); l.new(k.outputs[0], q.inputs[1])
    r = n.new('ShaderNodeMapRange'); r.inputs[1].default_value = 0.35; r.inputs[2].default_value = 0.85; l.new(q.outputs[0], r.inputs[0]); mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = tone; mx.inputs[7].default_value = bright; l.new(r.outputs[0], mx.inputs[0]); l.new(mx.outputs[2], b.inputs['Base Color'])
    g = n.new('ShaderNodeMapRange'); g.inputs[3].default_value = 0.5; g.inputs[4].default_value = 0.2; l.new(q.outputs[0], g.inputs[0]); l.new(g.outputs[0], b.inputs['Roughness']); return edged(bump(m, 30, 0.06, 0.004, 3), 0.16)

def materials():
    m = M()
    # clear polycarbonate and ABS: hardly yellow, waves from the mould, a slightly dull skin in places
    m.resin = dusty(rough(hazy(clear('w.resin', (0.955, 0.975, 0.98, 1), 1.53, 0.03, 0.014), 0.05), 0.008, 0.06, 1.6))
    m.worn = dusty(rough(bump(hazy(clear('w.worn', (0.95, 0.97, 0.975, 1), 1.53, 0.1, 0), 0.15), 45, 0.1, 0.004, 4, (0.25, 1, 1)), 0.06, 0.3, 3))  # where balls roll
    m.thin = dusty(scuffed(clear('w.thin', (0.98, 0.99, 0.99, 1), 1.53, 0.02, 0.01)))
    m.frost = clear('w.frost', (0.95, 0.98, 1, 1), 1.5, 0.32, 0)
    m.pearl = shining(painted(diffuser('w.pearl')))
    m.zinc = rough(bump(mat('w.zinc', Base_Color=(0.74, 0.78, 0.83, 1), Metallic=1.0), 26, 0.08, 0.006, 4), 0.2, 0.42, 7)
    m.satin = rough(bump(mat('w.satin', Base_Color=(0.7, 0.72, 0.75, 1), Metallic=1.0), 60, 0.12, 0.004, 3), 0.28, 0.42, 5)
    m.steel = rough(mat('w.steel', Base_Color=(0.66, 0.66, 0.67, 1), Metallic=1.0), 0.16, 0.3, 6)
    m.plated = rough(mat('w.plated', Base_Color=(0.92, 0.94, 0.97, 1), Metallic=1.0), 0.1, 0.24, 4)
    m.gilt = edged(rough(mat('w.gilt', Base_Color=(1.0, 0.66, 0.26, 1), Metallic=0.6, Coat_Weight=0.4), 0.28, 0.42, 5), 0.16)  # gold paint: bright from every side, where plating shows the dark of the aisle
    m.brass = aged(mat('w.brass', Base_Color=(0.78, 0.5, 0.19, 1), Metallic=1.0))
    m.hull = rough(bump(mat('w.hull', Base_Color=(0.008, 0.03, 0.12, 1), Metallic=0.35, Coat_Weight=1.0, Coat_Roughness=0.04), 1.6, 0.05, 0.02, 1), 0.24, 0.4, 2)  # deep blue lacquer under gloss
    m.orange = rough(mat('w.orange', Base_Color=(0.9, 0.17, 0.012, 1), Coat_Weight=1.0), 0.25, 0.4, 3)
    m.paintwork = rough(mat('w.paintwork', Base_Color=(0.025, 0.085, 0.24, 1), Metallic=0.2, Coat_Weight=1.0, Coat_Roughness=0.1), 0.3, 0.45, 3)  # a ship's, lighter than the lacquer or she would be lost in the night
    m.dark = rough(bump(mat('w.dark', Base_Color=(0.004, 0.006, 0.014, 1)), 34, 0.15, 0.004), 0.28, 0.45, 3)
    m.blue = edged(hazy(clear('w.blue', (0.62, 0.87, 1.0, 1), 1.5, 0.012, 0.04), 0.01), 0.2)
    m.arm = edged(hazy(clear('w.arm', (0.86, 0.95, 1.0, 1), 1.5, 0.015, 0.05), 0.015), 0.25)
    m.honey = clear('w.honey', (1.0, 0.55, 0.12, 1), 1.55, 0.03, 0.02)
    m.gold = edged(rough(mat('w.gold', Base_Color=(1.0, 0.7, 0.33, 1), Metallic=1.0), 0.16, 0.32, 6), 0.16)
    m.lit = shining(painted(rough(mat('w.lit', Base_Color=(0.85, 0.88, 0.92, 1), Metallic=1.0), 0.05, 0.16, 3)))
    m.black = rough(bump(mat('w.black', Base_Color=(0.013, 0.014, 0.017, 1)), 34, 0.22, 0.004), 0.38, 0.6, 4)
    m.milk = mat('w.milk', Base_Color=(0.8, 0.82, 0.82, 1), Roughness=0.4, Subsurface_Weight=0.3)
    m.wires = [mat(f'w.wire{i}', Base_Color=(*c, 1), Roughness=0.45) for i, c in enumerate(((0.5, 0.02, 0.02), (0.75, 0.72, 0.68), (0.02, 0.02, 0.03), (0.02, 0.09, 0.4)))]
    m.door = rough(mat('w.door', Base_Color=(0.8, 0.83, 0.87, 1), Metallic=1.0), 0.12, 0.3, 4)
    m.pcb = rough(mat('w.pcb', Base_Color=(0.66, 0.7, 0.7, 1)), 0.35, 0.55, 3)
    m.rubber = bump(mat('w.rubber', Base_Color=(0.02, 0.02, 0.022, 1), Roughness=0.7), 40, 0.3, 0.004)
    return m

TINT = {'board': (0.06, 0.36, 1.0), 'crystal': (1, 0.9, 0.8), 'mouths': (1, 0.9, 0.8)}
AZURE = (0.0, 0.11, 1.0)
def ember(k):
    """an amber lamp from its edge (0) to its middle (1)"""
    k = np.clip(np.asarray(k, float), 0, 1)[..., None]; return np.array([1.0, 0.2, 0.01]) * (1 - k) + np.array([1.0, 0.6, 0.2]) * k
def round_spot(x, y, r): return lambda X, Y, Z: ember(1.1 - np.hypot(X - x, Y - y) / r)
def cut_spot(x, y, r, n=18):
    """the same through a lens that is cut crosswise at its back"""
    def f(X, Y, Z): t = np.arctan2(X - x, Y - y) * n / 2; q = np.hypot(X - x, Y - y) / r * 7; return ember(1.1 - q / 7) * (0.35 + 0.95 * abs(np.sin(t + q)) * abs(np.sin(t - q)) + 0.5 * np.clip(1 - q / 3, 0, 1))[:, None]
    return f

def pan(x, y, z, m, r=3.0, up=1.1, washer=True):
    """a zinc screw with a low head and a true cross recess, never turned the same way"""
    up = min(up, 0.36 * r); w = r * 0.15; q = r * 0.58; a = random.random() * 3; c, s = math.cos(a), math.sin(a)
    cross = [(w, q), (w, w), (q, w), (q, -w), (w, -w), (w, -q), (-w, -q), (-w, -w), (-q, -w), (-q, w), (-w, w), (-w, q)]
    ring = [(r * math.cos(math.pi * i / 16), r * math.sin(math.pi * i / 16)) for i in range(32)]
    put = lambda P: [(x + u * c - v * s, y + u * s + v * c) for u, v in P]
    plate('screw', put(ring), z, z + up, m.zinc, 0.3 * up + 0.12, holes=[put(cross)], res=2)
    lathe('screw.floor', [(r * 0.8, z + 0.02), (r * 0.6, z + up * 0.3), (0.001, z + up * 0.12)], m.steel, (x, y, 0), 24)
    if washer: lathe('washer', [(r * 1.16, z - 0.35), (r * 1.18, z - 0.05), (r * 1.1, z + 0.06), (r * 0.6, z + 0.06)], m.zinc, (x, y, 0), 40)

# ------------------------------------------------------------------------------------------------ what a ship is made of
def ccw(ring): return ring if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) > 0 else ring[::-1]

def disc(x, y, r, n=36): return [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]

def rivet(x, y, z, r, q, n=16): return lathe('rivet', [(r, -0.3), (r, 0.12 * r), (r * 0.9, 0.42 * r), (r * 0.55, 0.7 * r), (0.001, 0.8 * r)], q, (x, y, z), n)

def rope(name, line, z, r, m, lay=13.0, corner=7):
    """a laid rope cast in one piece: three strands round one another, the half that is seen"""
    step = 0.8; L = even(line, step, corner); n = 21; vs = []; fs = []
    for x, y, a, i in L:
        for j in range(n):
            t = math.radians(-40 + 260 * j / (n - 1)); q = r * (0.76 + 0.24 * abs(math.cos(1.5 * (t - 2 * math.pi * i * step / lay))) ** 0.8); u = q * math.cos(t); vs.append((x - math.sin(a) * u, y + math.cos(a) * u, z + q * math.sin(t)))
    for i in range(len(L) - 1): fs += [(i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1) for j in range(n - 1)]
    o = fix(mesh(name, vs, fs, m, 50))
    for q in (L[0], L[-1]):
        with placed(q[0], q[1], q[2]): lathe('ferrule', [(r * 1.0, -4), (r * 1.22, -3.7), (r * 1.22, -2.4), (r * 1.08, -2.1), (r * 1.08, 2.1), (r * 1.22, 2.4), (r * 1.22, 3.7), (r * 1.0, 4), (0.001, 4)], m, (0, 0, z), 28, (0, math.pi / 2, 0))
    return o

def neon(name, line, d0, d1, z, m, hue=AZURE, peak=4.0, group='board', pitch=9.0, corner=6):
    """a line of light: a milky strip over a row of lamps, a little brighter over each"""
    L = even(offset(line, (d0 + d1) / 2), 1.5, corner); w = (d1 - d0) / 2; vs = []; fs = []; lit = []
    for x, y, a, i in L:
        k = 0.55 + 0.45 * math.cos(math.pi * i * 1.5 / pitch) ** 2
        for u, h, q in ((-w, -0.5, 0.35), (-w * 0.6, 0.2, 0.8), (0, 0.4, 1.0), (w * 0.6, 0.2, 0.8), (w, -0.5, 0.35)): vs.append((x - math.sin(a) * u, y + math.cos(a) * u, z + h)); lit.append(k * q)
    for i in range(len(L) - 1): fs += [(5 * i + j, 5 * i + 5 + j, 5 * i + 6 + j, 5 * i + 1 + j) for j in range(4)]
    o = fix(mesh(name, vs, fs, m.pearl, 60)); lit = np.array(lit)[:, None]; tint = np.array(TINT.get(group, (1, 1, 1)) if TRY else (1, 1, 1)); hot = np.clip(lit * 1.25 - 0.95, 0, 1)
    paint(o, lambda x, y, z: np.tile(np.array(hue) * 0.5 + 0.1, (len(x), 1))); paint(o, lambda x, y, z: (np.array(hue) * (1 - hot) + np.array([0.35, 0.75, 1.0]) * hot) * lit * peak * tint, 'shine'); return lamp(o, group)

def hull(name, ring, z0, z1, m, rim=0.9, corner=1.6, holes=()):
    """a plate of the ship's side: deep blue lacquer in a rim of old brass"""
    ring = ccw(ring); plate(name, ring, z0, z1, m.hull, 0.3, corner=corner, holes=holes)
    return sweep(name + '.rim', ring, [(-0.35, z1 - 0.9), (-0.35, z1 + rim * 0.65), (0.05, z1 + rim), (rim * 0.8, z1 + rim), (rim * 1.2, z1 + rim * 0.6), (rim * 1.25, z1 - 0.9)], m.brass, closed=True, r=corner, fillet=0.2)

def fresnel(name, x, y, r, z, high, q, rings=5, n=56):
    """a lamp's lens: a bull's eye in stepped rings"""
    prof = [(r, z - 0.8), (r, z)]; dome = lambda t: z + high * (1 - t * t)
    for i in range(rings): a, b = 1 - 0.62 * i / rings, 1 - 0.62 * (i + 1) / rings; prof += [(r * (a - 0.02), dome(a) + 0.1), (r * (b + 0.015), dome(b) + high * 0.02), (r * b, dome(b) - high * 0.12)]
    prof += [(r * 0.36, dome(0.36)), (r * 0.25, dome(0.18)), (r * 0.12, dome(0.05)), (0.001, dome(0))]; o = lathe(name, prof, q, (x, y, 0), n); o.data.set_sharp_from_angle(angle=math.radians(28)); return o

def porthole(x, y, z, r, m, peak=9.0, bolts=8, turn=0.2):
    """a ship's window: a heavy cast ring with nuts and two wing screws, thick glass, a cabin lit behind it"""
    turned('port', [(r * 0.62, -1.2), (r * 0.62, 1.2), (r * 0.65, 2.3), (r * 0.72, 2.9), (r * 0.8, 2.7), (r * 0.84, 1.7), (r * 0.98, 1.5), (r * 1.05, 0.9), (r * 1.06, -0.4)], m.brass, (x, y, z), 64)
    for i in range(bolts): a = 2 * math.pi * i / bolts + turn; rivet(x + r * 0.93 * math.cos(a), y + r * 0.93 * math.sin(a), z + 1.5, r * 0.085, m.brass, 12)
    fresnel('port.glass', x, y, r * 0.63, z + 1.5, 1.7, m.honey, 4, 48)
    sheet('port.glow', disc(x, y, r * 0.64), z - 0.6, m, 'mouths', [(x, y + r * 0.1, 1.0)], cut_spot(x, y, r * 0.5, 16), peak * 1.3, r * 0.3, 0.14, 0.35)
    for s in (0.6, 0.6 + math.pi):
        with placed(x + r * 0.74 * math.cos(s), y + r * 0.74 * math.sin(s), s): lathe('dog', [(r * 0.13, 0), (r * 0.13, 1.6), (r * 0.09, 2.0), (0.001, 2.1)], m.brass, (0, 0, z + 2.4), 16); box('dog.wing', -r * 0.07, r * 0.07, -r * 0.27, r * 0.27, z + 3.0, z + 4.3, m.brass, 0.25)

def berg(name, at, m, seed=1, group='board', peak=1.5, layer_z=0.0):
    """a cluster of large crystals: blue resin over silvered ones lit from their roots. `at`: (x, y, direction in degrees, length, half width, z)"""
    g = random.Random(seed); tint = np.array(TINT.get(group, (1, 1, 1)) if TRY else (1, 1, 1))
    for x, y, d, L, W, z in at:
        a = math.radians(d); z += layer_z; icicle(name + '.ice', x, y, a, L, W, z + 1.9, W * 0.62 + 1.2, m.blue, g, 0.35)
        o = icicle(name + '.silver', x, y, a, L * 0.93, W * 0.86, z, 1.6, m.lit, g, 0); far = lambda X, Y: np.clip(1 - np.hypot(X - x, Y - y) / (L * 1.05), 0, 1)[:, None]
        shatter(o, int(x * 5 + y), 0.4); paint(o, lambda X, Y, Z: np.array([0.8, 0.92, 1.0]) * far(X, Y) + np.array([0.12, 0.42, 0.85]) * (1 - far(X, Y)))
        facets(o, lambda X, Y, Z: (np.array([0.10, 0.45, 1.0]) * far(X, Y) ** 1.5 + np.array([0.003, 0.07, 0.42]) * (1 - far(X, Y))) * peak * tint, int(x * 13 + y * 7 + 9000), 0.06, 1.5); lamp(o, group)

def windows(x0, y0, x1, y1, high, z, m, pitch=6.4, peak=5.0):
    """the long row of a bridge's windows, lit: a strip of amber glass in a brass frame with bars"""
    L = math.hypot(x1 - x0, y1 - y0) / 2; h = high / 2
    with placed((x0 + x1) / 2, (y0 + y1) / 2, math.atan2(y1 - y0, x1 - x0)):
        ring = [(-L, -h), (L, -h), (L, h), (-L, h)]; n = max(2, round(2 * L / pitch)); spots = [(-L + (i + 0.5) * 2 * L / n, 0, 1) for i in range(n)]
        sheet('win.glow', offset(ring, -0.2, True), z, m, 'mouths', spots, lambda X, Y, Z: ember(0.8 - abs(Y) / h), peak, 1.7, 0.16, 0.5, 0.4); plate('win.glass', ring, z + 1.5, z + 2.3, m.honey, 0.15, corner=0.8)
        sweep('win.rim', ring, [(-0.7, z + 0.4), (-0.7, z + 2.7), (-0.4, z + 3.1), (0.2, z + 3.1), (0.45, z + 2.7), (0.45, z + 1.4)], m.brass, closed=True, r=0.9, fillet=0.15)
        for i in range(1, n): x = -L + i * 2 * L / n; box('win.bar', x - 0.4, x + 0.4, -h, h, z + 1.6, z + 2.8, m.brass, 0.2)

# ------------------------------------------------------------------------------------------------ the structure in the middle
# its outer edge from the right end of the stage over the top to the warp, and on to the stage's left end
OUTER = [(128, -32), (150, -22), (150, 84), (118, 138), (64, 164), (0, 172), (-64, 164), (-118, 138), (-150, 84), (-150, 62)]
CROWN = [(136.2, -28.27), *OUTER[1:]]  # it stops short of the stage's end wall, which the balls touch
FLOOR = [(-128, -32), (-90, -42), (-46, -49), (-29, -51.5), (-8.5, -52.5), (8.5, -52.5), (29, -51.5), (46, -49), (90, -42), (128, -32)]
def floor_at(x):
    for (a, p), (b, q) in zip(FLOOR, FLOOR[1:]):
        if a <= x <= b: return p + (q - p) * (x - a) / (b - a)
    return -32

# the rope lies round the window; between it and the ring's two sides are plates of the ship's side
ROPE = [(121.5, 1.5), (121.5, 105.4), (108.7, 127.1), (60, 150.8), (0, 158.3), (-60, 150.8), (-108.7, 127.1), (-121.5, 105.4), (-121.5, 6)]
def centre(m):
    # the flange on the board, 1.7 mm, with ears for the screws
    sweep('flange', OUTER, [(-2.0, 0.12), (-2.0, 1.1), (-1.5, 1.7), (0.4, 1.7), (0.4, 0.12)], m.resin, r=6, fillet=0.25)
    # the outer wall that the balls touch, clear, with a line of light in it; the crystal passes over what lies inside, so that stays under 12
    sweep('crown', CROWN, [(-0.75, 0.2), (-0.62, 17.2), (0.2, 18.2), (1.5, 18.2), (2.1, 17.4), (2.5, 12.0), (5.3, 11.3), (5.5, 10.4), (5.0, 9.5), (2.1, 9.9), (0.9, 9.2), (0.8, 0.2)], m.resin, r=6, fillet=0.35)
    neon('crown.line', CROWN, 2.0, 4.9, 7.2, m, peak=4.5); sweep('crown.bed', CROWN, [(0.9, 4.0), (0.9, 5.6), (5.6, 5.6), (5.6, 4.0)], m.dark, r=6, fillet=0.2)
    # a strake of the ship's side in blue lacquer, a bead of brass, rivets
    sweep('strake', CROWN, [(5.3, 4), (5.4, 10.2), (6.2, 10.7), (8.8, 10.9), (11.2, 10.4), (11.9, 9.2), (12.0, 4)], m.hull, r=6, fillet=0.4)
    sweep('strake.bead', CROWN, [(5.1, 10.0), (5.1, 11.2), (5.5, 11.6), (6.0, 11.6), (6.4, 11.2), (6.4, 10.0)], m.brass, r=6, fillet=0.25)
    for x, y, a, i in even(offset(CROWN, 9.0), 8.6, 5)[1:-1]: rivet(x, y, 10.8, 1.25, m.brass)
    # the crown's lower end is closed by a wall of its own
    sweep('crown.end', [(135.1, -28.77), (136.8, -28.0)], [(-0.75, 0.2), (-0.6, 18.4), (2.3, 18.4), (3.2, 12.2), (12.4, 11.2), (12.6, 0.2)], m.resin, r=0.1, fillet=0.5)
    rope('rope', ROPE, 8.4, 2.35, m.gold)
    # between rope and display it is dark, as deep as the board
    sweep('lip', ROPE, [(-3.0, 5.2), (1.6, 6.6), (2.2, 6.0), (-7.0, -33), (-9, -33), (-3.0, 4.0)], m.dark, r=7, fillet=0.2)
    sides(m)
    # straps of brass over the corners of the ring, over the rope as well, a screw in each
    for (x0, y0), (x, y), (x1, y1) in zip(OUTER, OUTER[1:], OUTER[2:]):
        if y < 100 or not x: continue
        a, b = math.atan2(y - y0, x - x0), math.atan2(y1 - y, x1 - x); mid = (a + b) / 2; t = (b - a) / 2
        with placed(x, y, mid):
            n = lambda u, d: (u - math.tan(t) * d * (1 if u > 0 else -1), d)
            ring = [n(-5.6, 5.0), n(5.6, 5.0), n(6.6, 8), n(4.4, 11.4), n(4.4, 16.6), n(-4.4, 16.6), n(-4.4, 11.4), n(-6.6, 8)]
            plate('strap', ring, 7.4, 11.5, m.brass, 0.5, corner=1.2); pan(0, 8.4, 11.4, m, 2.1, 0.6)
    # what holds it: screws through the ears, pins beside them, marks of the ejector pins
    ears = [(-137.5, 124, 0.9), (-92, 156.5, 0.6), (92, 156.5, -0.6), (139, 124, -0.9), (155.5, 30, 0)]
    for x, y, a in ears:
        lathe('ear', [(5.2, 0.1), (5.2, 1.0), (4.6, 1.75), (3.6, 1.8), (1.4, 1.8)], m.resin, (x, y, 0), 40); pan(x, y, 1.8, m, 2.7)

    # the warp's way down: a tube of clear resin on the inside of the left edge
    inner = [(-150, 62), (-134, 56), (-134, 8), (-116, -20)]; outer = [(-150, 40), (-150, 2), (-128, -32)]
    wall = [(-0.75, 0.2), (-0.7, 18.2), (0.7, 18.2), (0.75, 0.2)]
    sweep('warp.in', inner, wall, m.resin, r=5, fillet=0.35); sweep('warp.out', outer, wall, m.resin, r=5, fillet=0.35)
    sweep('warp.flange', outer, [(-0.6, 0.12), (-0.6, 1.7), (-1.5, 1.6), (-2.0, 1.0), (-2.0, 0.12)], m.resin, r=6, fillet=0.2)
    lathe('warp.ear', [(4.6, 0.1), (4.6, 1.2), (4.0, 1.8), (1.3, 1.8)], m.resin, (-154.5, -3, 0), 36); pan(-154.5, -3, 1.8, m, 2.5)
    back = [(-150, 61), (-134, 55), (-134, 8), (-117, -19), (-128, -31), (-149.5, 1.5), (-149.5, 40)]
    plate('warp.back', back, 0.1, 0.9, m.thin, 0.2, corner=2)
    # its mouth: a lip above and below, turned outwards, on ribs
    sweep('warp.lip.up', [(-150.5, 62.2), (-146, 60.5), (-142, 59)], [(0.75, 0.3), (0.75, 18.2), (2.4, 18.2), (2.8, 17.4), (1.7, 16.4), (1.6, 0.3)], m.resin, r=3, fillet=0.3)
    plate('warp.cheek', [(-150.4, 64), (-150.4, 80), (-146, 83), (-139, 74), (-135.6, 58.6)], 0.3, 1.9, m.resin, 0.5, corner=2)
    for i in range(4): y = 66 + i * 4.2; box('warp.rung', -147.8, -139.5 + i * 0.6, y - 0.4, y + 0.4, 1.8, 6.5, m.resin, 0.25)
    lathe('warp.eye', [(3.4, 1.8), (3.3, 3.4), (2.8, 3.8), (1.6, 3.8), (1.4, 2)], m.resin, (-143.8, 61.8, 0), 32)
    # fins on its back that slow the ball, as in every warp
    for i in range(9): y = 50 - i * 5.2; box('warp.fin', -148.6, -135.4, y - 0.35, y + 0.35, 0.8, 1.35, m.resin, 0.25)

def sides(m):
    """left and right of the window: the ship's side with lit portholes, and the glass that shows how much oil is left"""
    right = [(144.6, -17), (144.6, 82.6), (131.4, 104.6), (123.9, 104.6), (123.9, 3), (134.6, 0.5), (138, -14)]; left = [(-144.6, 62.4), (-144.6, 82.6), (-131.4, 104.6), (-123.9, 104.6), (-123.9, 7), (-132.7, 7), (-132.7, 57.6)]
    for ring in (right, left): hull('side', ring, 3, 12.0, m, 0.9, 2.0)
    for y in (74, 46.5, 19): porthole(134.3, y, 12.0, 9.6, m, turn=y)
    porthole(-134.0, 80, 12.0, 9.8, m, turn=1)
    # laps of the plates, and their rivets
    for x0, x1, y in ((125.6, 143.2, 60.2), (125.6, 143.2, 32.7), (126, 143.2, 5.2), (-131.4, -125.4, 65)):
        box('lap', x0, x1, y - 0.45, y + 0.45, 11.8, 12.35, m.hull, 0.25)
        for i in range(n := int((x1 - x0) / 4.2)): rivet(x0 + (i + 0.5) * (x1 - x0) / n, y - 1.9, 12.0, 0.8, m.brass, 12)
    for x, y in ((128, 98.5), (133.2, 96), (140.6, -4), (140.6, -11), (-128, 98.5), (-133.2, 96), (-140, 66.6)): rivet(x, y, 12.0, 0.9, m.brass, 12)
    # the gauge: a tube of glass between two brass cocks, a scale beside it
    x, y0, y1 = -127.3, 17, 53; up = (-math.pi / 2, 0, 0)
    for y, k in ((y0, 1), (y1, -1)):
        lathe('cock', [(0.001, -4.2), (2.4, -4.2), (2.6, -3.8), (2.6, -1.4), (3.1, -1.2), (3.1, 1.2), (2.6, 1.4), (2.6, 3.4), (2.2, 3.8), (1.6, 3.8)], m.brass, (x, y, 15.2), 28, up if k > 0 else (math.pi / 2, 0, 0)); lathe('cock.foot', [(3.3, 0), (3.3, 0.8), (1.9, 1.2), (1.9, 3)], m.brass, (x, y, 11.8), 28)
    lathe('gauge.glass', [(2.1, 0), (2.1, y1 - y0)], m.thin, (x, y0, 15.2), 28, up)
    o = lathe('gauge.oil', [(0.001, 0), (1.5, 0), *[(1.5, 2.0 * i) for i in range(1, 18)], (0.001, 34)], m.pearl, (x, y0, 15.2), 24, up); n = len(o.data.vertices)
    paint(o, lambda X, Y, Z: np.tile((0.9, 0.35, 0.05), (len(X), 1))); paint(o, lambda X, Y, Z: ember(0.25 + 0.6 * np.cos(Z / 5.5) ** 2) * (1.5 + 4 * np.cos(Z / 5.5) ** 2)[:, None], 'shine'); lamp(o, 'mouths')
    plate('scale', [(-132.0, y0 + 1), (-130.2, y0 + 1), (-130.2, y1 - 1), (-132.0, y1 - 1)], 12, 13, m.brass, 0.15)
    for i in range(12): y = y0 + 3 + i * 2.7; w = 1.5 if i % 4 == 0 else 0.8; box('scale.tick', -132.0, -132.0 + w, y - 0.16, y + 0.16, 12.9, 13.12, m.dark, 0)

def name_plate(m):
    """over the crystal: the machine's name in gilded letters on a plate of blue lacquer, a lamp at each end"""
    ring = [(-49, 164.5), (-41, 157.4), (41, 157.4), (49, 164.5), (42, 174.4), (12, 176.2), (0, 178.4), (-12, 176.2), (-42, 174.4)]; hull('name', ring, 19.7, 21.6, m, 1.7, 1.5)
    inner = offset(ccw(ring), 3.2, True); sweep('name.line', inner, [(0, 21.4), (0, 22.0), (0.45, 22.0), (0.45, 21.4)], m.gold, closed=True, r=1, fillet=0.1)
    try:
        import art
        T = art._shape()
        for part in T.letters(68):
            part = [[(x, y + 166.5) for x, y in r] for r in part]; grown = [T.grow(r, 0.7) for r in part]
            plate('name.shade', grown[0], 21.4, 22.6, m.dark, 0.1, holes=grown[1:]); plate('name.letter', part[0], 21.6, 24.0, m.gilt, 0.22, holes=part[1:], res=2)
    except Exception as e: print('AURORA no letters', e)
    for s in (-1, 1): bulb(s * 41.6, 165.4, 21.6, 3.0, m)

def bulb(x, y, z, r, m, peak=9):
    """a small lamp in a brass ring"""
    turned('bulb.ring', [(r * 1.4, -0.3), (r * 1.4, 0.9), (r * 1.2, 1.5), (r * 1.02, 1.3), (r * 0.98, 0.2)], m.brass, (x, y, z), 32); fresnel('bulb.lens', x, y, r, z + 1.0, r * 0.55, m.honey, 3, 32)
    sheet('bulb.glow', disc(x, y, r * 0.95, 24), z - 0.7, m, 'mouths', [(x, y, 1)], round_spot(x, y, r * 0.7), peak, r * 0.5, 0.2, 0.35, 0.4)

def cover_warp(m):
    """before the balls"""
    ring = [(-152.5, 63.2), (-133, 57), (-133, 7.6), (-115, -20), (-121.5, -25.5), (-127.5, -33.6), (-151.4, 1.6), (-152.5, 39)]
    plate('warp.cover', ring, 19.2, 21.0, m.thin, 0.6, corner=3)
    sweep('warp.lip', offset(ring, -1.4, True), [(-0.8, 20.8), (-0.6, 21.9), (0.6, 21.9), (0.8, 20.8)], m.resin, closed=True, r=4, fillet=0.35)
    # gilded chevrons show the way
    for i in range(3):
        y = 34 - i * 6; p = [(-146.5, y + 3), (-142, y), (-137.5, y + 3)]
        sweep('warp.arrow', p, [(-0.8, 20.9), (-0.5, 21.8), (0.5, 21.8), (0.8, 20.9)], m.gold, r=1, fillet=0.2)
    for x, y in ((-137.6, 50.5), (-131, -23)): lathe('warp.boss', [(2.6, 19.4), (2.4, 21.6), (1.9, 22.1), (1.3, 22.1), (1.2, 20)], m.resin, (x, y, 0), 28)

def stage(m):
    # floors in three pieces: between them, and through the groove in the middle, balls fall towards the start mouth
    prof = lambda t: [(0.75, 18.6), (0.75, 0.1), (-0.75, 0.1), (-0.75 - t, 18.6)]
    left = [p for p in FLOOR if p[0] <= -46]; right = [p for p in FLOOR if p[0] >= 46]
    sweep('stage.l', left, prof(0.15), m.worn, r=14, fillet=0.35, n=9); sweep('stage.r', [*right, (134, -10)], prof(0.15), m.worn, r=6, fillet=0.35, n=9)
    for s in (-1, 1):
        sweep('stage.m', sorted([(s * 8.5, -52.5), (s * 29, -51.5)]), prof(0.4), m.worn, r=1, fillet=0.5)
    # under them the outer edge, and ribs between
    for s in (-1, 1):
        e = sorted([(s * 128, -32), (s * 46, -53)])
        sweep('keel', e, [(-0.75, 0.2), (-0.75, 17.6), (0.6, 17.6), (0.75, 0.2)], m.resin, r=2, fillet=0.35)
        for i, x in enumerate((60, 73, 86, 99, 112)):
            y0 = -53 + (x - 46) * 21 / 82 + 0.6; y1 = floor_at(x) - 0.7
            if y1 - y0 > 0.6: box('stage.rib', s * x - 0.5, s * x + 0.5, y0, y1, 1, 15.5 + (i % 2), m.resin, 0.2)
    # the flange under the stage: one piece from side to side, with the ears between the ways the balls fall
    low = [(-130, -36), (-90, -46), (-50, -56.5), (-30, -59.5), (-24, -65), (-14.5, -65), (-10, -59.8), (10, -59.8), (14.5, -65), (24, -65), (30, -59.5), (50, -56.5), (90, -46), (130, -36)]
    up = [(130, -31), (90, -41.2), (46, -51.6), (28, -53.6), (0, -54.6), (-28, -53.6), (-46, -51.6), (-90, -41.2), (-130, -31)]
    plate('stage.flange', low + up, 0.12, 1.75, m.resin, 0.5, corner=4)
    for s in (-1, 1):
        lathe('stage.seat', [(3.9, 1.6), (3.9, 2.2), (3.4, 2.5), (1.4, 2.5)], m.resin, (s * 19.2, -61, 0), 36); pan(s * 19.2, -61, 2.4, m, 2.8, 1.5)
        for x, y, r in ((s * 26.4, -57.6, 1.15), (s * 106, -40.4, 1.2)): lathe('pin', [(r, -6), (r, 1.7), (r * 0.8, 2.1), (0.001, 2.1)], m.frost, (x, y, 0), 20)
        lathe('mark', [(2.4, 1.74), (2.4, 1.8), (2.2, 1.8), (2.2, 1.74)], m.resin, (s * 70, -48.7, 0), 36)
        x, y = s * 63.5, -54.2
        lathe('stage.ear', [(5, 0.12), (5, 1.2), (4.4, 1.8), (1.3, 1.8)], m.resin, (x, y, 0), 36); pan(x, y, 1.8, m, 2.7)
    for s in (-1, 1):
        for i, x in enumerate(np.linspace(50, 121, 10)):
            y = floor_at(s * x) + 0.75; lathe('dimple', [(1.5, 0), (1.45, 0.22), (1.1, 0.3), (0.001, 0.3)], m.resin, (s * x, y - 0.12, 15.6), 20, (-math.pi / 2, 0, 0))
        # a bridge under the lip carries the middle piece, open where the balls fall
        plate('stage.arm', [(s * 9.4, -53.6), (s * 28.2, -52.6), (s * 26.5, -57.4), (s * 21.5, -58.6), (s * 13, -58.2), (s * 10.6, -56.6)], 1.8, 16.4, m.resin, 0.6, corner=1.2, holes=[[(s * 12.6, -55.0), (s * 25.4, -54.4), (s * 23.8, -56.4), (s * 14.4, -56.4)]])
    # behind the balls the floor runs on, rises like a beach and carries the ice before the window
    P = [(x, floor_at(x)) for x in np.linspace(-124, 124, 63)]
    sweep('beach', P, [(0.7, -0.3), (0.9, -6), (1.8, -14), (4.2, -24), (8.5, -33), (7.1, -34), (2.8, -25), (0.4, -14.5), (-0.6, -6), (-0.8, -0.3)], m.resin, r=0.1, fillet=0, n=1)
    for z in (-7, -13, -19): sweep('beach.step', P, [(0.8 + (-z / 14) ** 2 * 1.2, z + 0.5), (1.6 + (-z / 14) ** 2 * 1.2, z + 0.4), (1.7 + (-z / 14) ** 2 * 1.2, z - 0.6), (0.9 + (-z / 14) ** 2 * 1.2, z - 1.4)], m.resin, r=0.1, fillet=0, n=1)

def apron(m):
    """the stage's front: what keeps the balls on it, before them"""
    top = [(-125, -25), (-90, -35.5), (-46, -42.5), (-24, -45), (-9, -46), (-4.5, -49.5), (4.5, -49.5), (9, -46), (24, -45), (46, -42.5), (90, -35.5), (125, -25)]
    bottom = [(126.5, -33.5), (90, -47.5), (50, -57), (33, -58.5), (26, -56.8), (12, -58), (0, -63.5), (-12, -58), (-26, -56.8), (-33, -58.5), (-50, -57), (-90, -47.5), (-126.5, -33.5)]
    plate('apron', bottom[::-1] + top[::-1], 19.2, 21.0, m.resin, 0.55, corner=3)
    # a heavy lip along its upper edge and a second step under it
    sweep('apron.lip', offset(top, -1.3), [(-1.2, 20.8), (-0.9, 23.3), (0.8, 23.4), (1.3, 22.6), (1.35, 20.8)], m.resin, r=3, fillet=0.5)
    sweep('apron.step', offset(top, -5.2), [(-1.6, 20.9), (-1.2, 21.9), (1.1, 22.1), (1.5, 20.9)], m.resin, r=4, fillet=0.4)
    low = offset(bottom, 1.2)
    sweep('apron.edge', low, [(-0.9, 20.8), (-0.6, 22.2), (0.6, 22.2), (0.9, 20.8)], m.resin, r=3, fillet=0.4)
    wings(m)
    # a ship's bow in the middle, where the ball falls: folded plates of clear resin edged with brass
    for w, h, z, q in ((7.4, 0, 23.4, m.resin), (5.2, -2.2, 24.2, m.brass), (3.0, -4.2, 24.8, m.resin)):
        sweep('bow', [(-w, -48.4 + h), (0, -55.5 + h * 0.8), (w, -48.4 + h)], [(-0.9, 21.2), (-0.65, z), (0.5, z), (0.9, 21.2)], q, r=0.8, fillet=0.35)
    for s in (-1, 1):
        # hollow posts from the flange to the apron, a screw in each
        x, y = s * 63.5, -51.6
        for x, y in ((s * 120.6, -30.6),):
            lathe('apron.seat', [(4.0, 20.8), (3.9, 22.6), (3.4, 23.1), (2.5, 23.1), (2.4, 21.4)], m.resin, (x, y, 0), 40); pan(x, y, 21.4, m, 2.2, 1.2)
        for i in range(9):
            x = s * (36 + i * 8.6)
            if 34 < abs(x) < 117: continue
            y = floor_at(x) - 1.6
            lathe('stud', [(1.0, 20.9), (0.95, 21.6), (0.6, 22.0), (0.001, 22.1)], m.resin, (x, y, 0), 18)

def wings(m):
    """the ship's side along the stage's front: blue lacquer edged with brass that ends in a point, a row of lit windows in it, rivets"""
    z = 20.9
    for s in (-1, 1):
        side = lambda P: [(s * x, y) for x, y in P]
        hull('bulwark', side([(43.4, -47.6), (62, -44.4), (92, -38.6), (113, -32.9), (128.5, -28.2), (118, -37.0), (92, -49.6), (62, -58.6), (49, -61.6), (43.2, -58)]), z, z + 1.6, m, 1.2, 1.2)
        a, b = (52.5, -52.9), (101.5, -40.7); windows(s * a[0], a[1], s * b[0], b[1], 5.4, z + 0.9, m) if s > 0 else windows(s * b[0], b[1], s * a[0], a[1], 5.4, z + 0.9, m)
        for i in range(9): x = 52 + i * 5.6; rivet(s * x, -59.4 + (x - 52) * 0.268, z + 1.6, 0.75, m.brass, 12)
        for x, y in ((106.6, -38.9), (111.4, -37.0), (116, -34.6), (46.8, -55.8)): rivet(s * x, y, z + 1.6, 0.85, m.brass, 12)
        hull('bulwark', side([(10.2, -47.2), (22, -46.4), (33.4, -46.2), (30.2, -51), (33.6, -57.0), (24, -60.6), (14, -59.8), (9.4, -55)]), z, z + 1.6, m, 1.2, 1.2)
        bulb(s * 20.6, -53.2, z + 1.6, 3.6, m)
        for x, y in ((12.6, -50), (28.6, -48.8), (28.6, -56.6), (13.6, -56.8)): rivet(s * x, y, z + 1.6, 0.8, m.brass, 12)

def ice(m):
    """great crystals that have grown into the corners of the window, over lamps"""
    wall = [(143.4, 82), (143.4, -15), (130, -22)]
    sweep('reveal', wall[::-1], [(-1.0, 3), (-1.0, -33), (0.2, -33), (0.2, 3)], m.dark, r=2, fillet=0)
    sweep('reveal', [(-131.6, 99), (-131.6, 8), (-115, -19), (-118, -30)], [(-1.0, 3), (-1.0, -33), (0.2, -33), (0.2, 3)], m.dark, r=2, fillet=0)
    # before the display, behind the balls
    berg('ice', [(134, -30, 112, 34, 6.6, -14), (139, -22, 128, 27, 6.0, -8), (126, -36, 98, 25, 6.0, -20), (116, -38, 84, 15, 5.0, -24), (107, -41, 101, 10, 3.8, -22)], m, 3, peak=2.2)
    berg('ice', [(-117, -36, 80, 22, 5.6, -20), (-108, -39, 97, 13, 4.6, -24), (-99, -41, 78, 9, 3.6, -22)], m, 5, peak=2.2)
    # over the ship's side and the ring
    berg('ice', [(141.5, -14, 104, 20, 4.8, 12.4), (143.4, -4, 121, 15, 4.0, 13.4), (137.5, -3, 78, 11, 3.4, 12.6)], m, 7, peak=1.6)

def even(line, step, r=12):
    """points at even steps along a line whose corners are rounded, with the direction there turning evenly"""
    q = rounded(line, r, False, 10); s = [0]
    for a, b in zip(q, q[1:]): s.append(s[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    n = int(s[-1] / step); t = np.linspace(0, s[-1], n + 1); x = np.interp(t, s, [p[0] for p in q]); y = np.interp(t, s, [p[1] for p in q]); dx, dy = np.gradient(x), np.gradient(y)
    return [(x[i], y[i], math.atan2(dy[i], dx[i]), i) for i in range(n + 1)]

def screen(m):
    """the display: a picture that shines through a dull pane, in a black tray with rounded corners"""
    x0, x1, y0, y1, z = (LCD[k] for k in ('x0', 'x1', 'y0', 'y1', 'z')); z += 6
    q = mat('w.lcd', Base_Color=(0.003, 0.003, 0.004, 1), Roughness=0.23, Emission_Strength=1.25)
    n = q.node_tree.nodes; l = q.node_tree.links; f = ROOT + '/out/blend/lcd.png'
    if os.path.exists(f): t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); t.extension = 'EXTEND'; l.new(t.outputs['Color'], n['Principled BSDF'].inputs['Emission Color'])
    lamp(decal('LCD', x0, x1, y0, y1, z, q), 'lcd').name = 'LCD'
    w = [(x0 + 3, y0 + 3), (x1 - 3, y0 + 3), (x1 - 3, y1 - 3), (x0 + 3, y1 - 3)]
    sweep('lcd.bezel', w, [(0, z + 0.4), (0, z + 1.6), (-1.6, z + 3.4), (-4.6, z + 3.4), (-4.6, z + 0.4)], m.black, closed=True, r=7, fillet=0.3)

# ------------------------------------------------------------------------------------------------ the crystal and what moves it
HEART = (0, 142)
ARMS = [(90, 16.5, 9.5, 1, 0), (27, 43, 13.5, 2, 0), (-9, 88, 19, 3, 1.3), (-47, 60, 16.5, 3, 0), (-90, 50, 15.5, 3, 1.3)]  # direction, length, half width, teeth, height
BETWEEN = [(59, 22, 6, 1), (9, 58, 8, 2), (-28, 62, 8.5, 2), (-68, 46, 7.5, 2)]

class placed:
    """what is made inside stands turned by `a` round (x, y)"""
    def __init__(self, x, y, a=0): self.t = (x, y, a)
    def __enter__(self): self.old = set(bpy.data.objects)
    def __exit__(self, *e):
        x, y, a = self.t; c, s = math.cos(a), math.sin(a)
        for o in set(bpy.data.objects) - self.old:
            if o.parent: continue
            l = o.location; o.location = (x * K + l.x * c - l.y * s, y * K + l.x * s + l.y * c, l.z); r = o.rotation_euler
            if r.x or r.y: o.rotation_mode = 'QUATERNION'; from mathutils import Quaternion; o.rotation_quaternion = Quaternion((0, 0, 1), a) @ r.to_quaternion()
            else: r.z += a

def bevel(o, w, seg=2, angle=12):
    b = o.modifiers.new('b', 'BEVEL'); b.width = w * K; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(angle); b.use_clamp_overlap = True; b.harden_normals = False; return o

def leaf(name, at, a, L, W, teeth, z, high, m, sides=(1, -1), grow=1.0, soft_=0.35, g=random, rim=0.2, gap=0.0):
    """an arm of a snow crystal moulded in one piece: a ridge along it, one to the tip of every tooth, valleys to the notches between. Returns the
    mesh, its ridges and its outline; `sides` of one make the half of an arm that is parted down the middle"""
    c, s = math.cos(a), math.sin(a); vs = []; fs = []; ridges = []; Z = lambda u: high * (1 - 0.62 * (u / L) ** 1.3); wide = lambda u: W * math.sin(math.pi * min(1, 0.07 + 0.93 * (u / L) ** 1.15)) ** 0.85
    def V(u, v, h): u = L * (u / L * grow if u else 0); v *= grow; v += gap * (sides[0] if len(sides) == 1 else 0); vs.append((at[0] + u * c - v * s, at[1] + u * s + v * c, z + h)); return len(vs) - 1
    U = [L * (0.93 * i / teeth) ** 0.92 * (1 + (g.uniform(-0.05, 0.05) if 0 < i < teeth else 0)) for i in range(teeth)] + [L]
    S = [V(u, 0, Z(u)) for u in U]; B = [V(u, 0, 0) for u in U]; line = [vs[q] for q in S]; ridges.append(line); edge = {}
    for sd in sides:
        N, T, M = [], [], []
        for i in range(teeth):
            d = U[i + 1] - U[i]; un = U[i] + 0.1 * d; ut = min(U[i] + d * g.uniform(1.02, 1.16), 0.96 * L); vt = max(1.6, wide(U[i] + 0.55 * d) * g.uniform(0.92, 1.08)) * (1 if i < teeth - 1 else 0.62)
            if i == teeth - 1: ut = U[i] + 0.5 * d
            N.append((un, max(1.1, wide(un) * 0.46), high * rim * 0.75)); T.append((ut, vt, high * rim)); k = g.uniform(0.4, 0.5); M.append((U[i] * 0.62 + ut * 0.38, vt * k, Z(U[i] + 0.4 * d) * g.uniform(0.66, 0.78)))
        n = [V(u, sd * v, h) for u, v, h in N] + [S[-1]]; nb = [V(u, sd * v, 0) for u, v, h in N] + [B[-1]]; t = [V(u, sd * v, h) for u, v, h in T]; tb = [V(u, sd * v, 0) for u, v, h in T]; q = [V(u, sd * v, h) for u, v, h in M]
        edge[sd] = [vs[v][:2] for pair in zip(n, t) for v in pair]
        for i in range(teeth):
            fs += [(S[i], n[i], q[i]), (n[i], t[i], q[i]), (t[i], n[i + 1], q[i]), (S[i + 1], S[i], q[i])] + ([(n[i + 1], S[i + 1], q[i])] if i < teeth - 1 else [])
            fs += [(nb[i], tb[i], t[i], n[i]), (tb[i], nb[i + 1], n[i + 1], t[i])]; fs += [(B[i], nb[i], tb[i]), (B[i], tb[i], nb[i + 1])] + ([(B[i], nb[i + 1], B[i + 1])] if i < teeth - 1 else [])
            base = vs[S[i]]; ridges.append([base, vs[q[i]], vs[t[i]]])
        fs.append((B[0], S[0], n[0], nb[0]))
    if len(sides) == 1: fs += [(B[i], B[i + 1], S[i + 1], S[i]) for i in range(teeth)]
    root, tip = vs[S[0]][:2], vs[S[-1]][:2]; ring = [root, *edge.get(1, []), tip, *reversed(edge.get(-1, []))]
    o = fix(mesh(name, vs, fs, m, 6))
    return (bevel(o, soft_, 2, 7) if soft_ else o), ridges, ccw(ring)

def heart(co):
    """0 at the tips to 1 in the lantern"""
    return np.clip(1.5 - np.hypot(co[0] - HEART[0], co[1] - HEART[1]) / 36, 0, 1)[:, None]

def pipe(name, pts, w, m, group, peak):
    """a flat light pipe of milky resin along a ridge: amber where it leaves the lantern, the colour of ice at its end"""
    P = [Vector(p) for p in pts]; vs = []; fs = []; q = []
    for a, b in zip(P, P[1:]): q += [a.lerp(b, k / 4) for k in range(4)]
    q.append(P[-1])
    for i, p in enumerate(q):
        d = (q[min(i + 1, len(q) - 1)] - q[max(i - 1, 0)]); n = Vector((-d.y, d.x, 0)).normalized(); k = w * (1 - 0.55 * i / (len(q) - 1))
        vs += [tuple(p + n * k), tuple(p + Vector((0, 0, 0.45))), tuple(p - n * k), tuple(p - Vector((0, 0, 0.8)))]
    for i in range(len(q) - 1): fs += [(4 * i + j, 4 * i + (j + 1) % 4, 4 * i + 4 + (j + 1) % 4, 4 * i + 4 + j) for j in range(4)]
    fs += [(3, 2, 1, 0), tuple(4 * len(q) - 4 + j for j in range(4))]; o = fix(mesh(name, vs, fs, m.pearl, 50)); tint = np.array(TINT.get(group, (1, 1, 1)) if TRY else (1, 1, 1))
    def shine(x, y, z): f = heart((x, y)); return (np.array([1.0, 0.3, 0.02]) * f + np.array([0.5, 0.72, 0.95]) * (1 - f)) * peak * (0.25 + 0.75 * f) * tint
    paint(o, lambda x, y, z: np.array([0.5, 0.16, 0.02]) * heart((x, y)) + np.array([0.55, 0.62, 0.7]) * (1 - heart((x, y)))); paint(o, shine, 'shine'); return lamp(o, group)

def crystal(m):
    """two halves of a great snowflake, each on a carriage: broad arms of clear resin over silvered facets that are lit amber round the heart
    and blue towards the tips, on dark plates with a gilded edge, so that it stands out from the display behind it"""
    tint = np.array(TINT['crystal'] if TRY else (1, 1, 1))
    for k in (1, -1):
        g = random.Random(3301 if k > 0 else 6607); before = set(bpy.data.objects)
        def silver(x, y, z):
            f = heart((x, y)) ** 2; return np.array([0.75, 0.9, 1.0]) * (1 - f) + np.array([1.0, 0.5, 0.12]) * f
        def shine(x, y, z):
            """from the lantern outwards: nearly white, amber, the paleness of ice, blue at the tips"""
            r = np.hypot(x - HEART[0], y - HEART[1]); f = heart((x, y)); hot = np.clip(1.35 - r / 24, 0, 1)[:, None]
            return ((np.array([1.0, 0.22, 0.01]) * (1 - hot) + np.array([1.0, 0.55, 0.16]) * hot) * f ** 2.2 * (1.5 + 5.5 * hot) + np.array([0.5, 0.78, 1.0]) * (1 - f) ** 0.8 * np.clip(1.5 - r / 75, 0.15, 1)[:, None] * 1.0 + np.array([0.0, 0.1, 0.8]) * np.clip(r / 50 - 0.5, 0, 1)[:, None] * 0.6) * tint
        for ang, L, W, teeth, up in ARMS:
            upright = abs(ang) == 90; a = math.radians(ang if k > 0 or upright else 180 - ang); sides = ((-k if ang > 0 else k),) if upright else (1, -1); z = 15.4 + up; gap = 0.22 if upright else 0
            _, ridges, ring = leaf('arm', HEART, a, L, W, teeth, z, 7.2, m.arm, sides, 1.0, 0.3, g, gap=gap)
            o, _, _ = leaf('silver', HEART, a, L, W, teeth, z - 2.4, 1.9, m.lit, sides, 0.94, 0, g, gap=gap + 0.2); shatter(o, k * 50 + ang, 0.45, 2 if L > 40 else 1); paint(o, silver); facets(o, shine, int(ang * 7 + 900 + k), 0.03, 1.75); lamp(o, 'crystal')
            if upright:
                # the plate of half an arm ends where the other half begins
                back = [(max(0.1, x * k) * k, y) for x, y in offset(ring, -2.2, True)]
            else: back = offset(ring, -2.2, True)
            plate('back', back, z - 3.0 - up * 0.5, z - 2.2, m.dark, 0.1); sweep('back.rim', back, [(-0.3, z - 2.9), (-0.3, z - 1.4), (0.0, z - 1.1), (0.45, z - 1.1), (0.7, z - 1.4), (0.7, z - 2.9)], m.gold, closed=True, r=0.4, fillet=0.12, n=2)
            for i, r in enumerate(ridges[:1]): pipe('pipe', [(x + (0.5 * k if upright and i == 0 else 0), y, z + 0.1 + (q - z) * 0.35) for x, y, q in r], 0.55, m, 'crystal', 5)
        # smaller ones of blue resin between the arms, behind them
        for ang, L, W, teeth in BETWEEN: leaf('twig', HEART, math.radians(ang if k > 0 else 180 - ang), L, W, teeth, 8.6, 3.0, m.blue, (1, -1), 1.0, 0.25, g)
        # the lantern in the middle: a cut amber stone in a gilded bezel, lit from below
        if k > 0:
            n = 12; Y = HEART[1]; R = [(10.2, 20.4, 0), (10.6, 20.7, 0), (10.6, 21.6, 0), (8.6, 24.0, 0.5), (5.6, 25.3, 0)]; vs = []
            for r, z, t in R:
                for i in range(n): b = 2 * math.pi * (i + t) / n + math.pi / 12; vs.append((r * math.cos(b), Y + r * math.sin(b), z))
            fs = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(2) for i in range(n)]
            for i in range(n): p, q = 2 * n + i, 2 * n + (i + 1) % n; u, v = 3 * n + i, 3 * n + (i + 1) % n; w, x = 4 * n + i, 4 * n + (i + 1) % n; fs += [(p, q, u), (q, v, u), (u, x, w), (u, v, x)]
            fs += [tuple(reversed(range(n))), tuple(range(4 * n, 5 * n))]; bevel(fix(mesh('stone', vs, fs, m.honey, 6)), 0.2, 2, 8)
            lathe('stone.cup', [(0.001, 17.2), (10.4, 17.2), (10.4, 17.5), (0.001, 17.5)], m.gold, (0, Y, 0), 24)
            sheet('glow', disc(0, Y, 9.0), 17.6, m, 'crystal', [(0, Y, 1.0)], cut_spot(0, Y, 7.0, 12), 17, 3.8, 0.14, 0.35)
            turned('stone.ring', [(10.5, 13), (13.0, 13.4), (13.4, 19.0), (13.0, 20.8), (12.2, 21.6), (11.4, 21.6), (10.8, 20.9), (10.7, 19.4)], m.gold, (0, Y, 0), 64)
            for i in range(24): b = math.pi * i / 12; rivet(12.0 * math.cos(b), Y + 12.0 * math.sin(b), 21.5, 0.55, m.gold, 10)
            for i in range(8): b = math.pi * (i + 0.5) / 4; lathe('claw', [(1.0, 20.6), (0.95, 22.0), (0.6, 22.5), (0.001, 22.6)], m.gold, (10.9 * math.cos(b), Y + 10.9 * math.sin(b), 0), 14)
        # the arm that holds it, black, with the carriage that runs on the rods
        plate('bracket', [(k * 1.0, 139), (k * 30, 139), (k * 44, 141), (k * 62, 141), (k * 62, 152), (k * 40, 152), (k * 28, 156), (k * 1.0, 156)], -3.6, -1.2, m.black, 0.5, corner=2, holes=[[(k * 12, 143), (k * 26, 143), (k * 26, 152), (k * 12, 152)]])
        box('carriage', *sorted((k * 45, k * 63)), 136.8, 156.6, -20.5, -9, m.satin, 0.9); box('carriage.top', *sorted((k * 47.5, k * 60.5)), 139.5, 151.0, -9.2, -3.4, m.black, 0.7)
        for y in (140.6, 152.6):
            for x in (44.4, 63.6): o = lathe('bush', [(2.05, -1.0), (3.4, -1.0), (3.5, -0.6), (3.5, 0.6), (3.2, 1.0), (2.05, 1.0)], m.gold, (k * x, y, -15), 28, (0, math.pi / 2, 0))
        for x, y in ((49.5, 142.2), (58.5, 142.2), (54, 148.6)): pan(k * x, y, -1.2, m, 1.9, 1.0)
        for x, y in ((8, 142), (34, 147)): pan(k * x, y, -1.2, m, 1.7, 0.9)
        pivot = bpy.data.objects.new(f'CRYSTAL.{k}', None); bpy.context.collection.objects.link(pivot); pivot.location = (0, HEART[1] * K, 0); pivot['layer'] = 'move'
        for o in set(bpy.data.objects) - before - {pivot}: o.location.y -= HEART[1] * K; o.parent = pivot; o.name = f'CRYSTAL.{k}.{o.name.split(".")[0]}'

def drive(m):
    """rods, blocks, rack, motors: what stands still"""
    for k in (-1, 1):
        for y in (140.6, 152.6): lathe('rod', [(1.7, 0), (1.95, 0.3), (1.95, 88.7), (1.7, 89)], m.steel, (k * 28 if k > 0 else -117, y, -15), 28, (0, math.pi / 2, 0))
        plate('block', [(k * 107, 134), (k * 119, 134), (k * 119, 152), (k * 113, 158), (k * 107, 158)], -22, -10.6, m.black, 0.8, corner=1.2)
        for y in (137, 146.6): pan(k * 113, y, -10.6, m, 2.2, 1.2)
        plate('rail.plate', [(k * 26, 135), (k * 112, 135), (k * 112, 157.5), (k * 26, 157.5)], -26, -24.6, m.dark, 0.4, corner=3, holes=[[(k * a, 143.4), (k * (a + 15), 143.4), (k * (a + 15), 149.8), (k * a, 149.8)] for a in (66, 85)])
        box('rack', *sorted((k * 64, k * 106)), 145.2, 147.4, -18, -14.5, m.milk, 0.2)
        for i in range(27): box('tooth', k * (65.4 + i * 1.5) - 0.38, k * (65.4 + i * 1.5) + 0.38, 144.2, 145.4, -18, -14.5, m.milk, 0.15)
        # motor with its gear
        x = 92 if k > 0 else -78
        lathe('motor', [(9.6, -37), (10, -36.6), (10, -24.4), (9.6, -24)], m.satin, (x, 139.2, 0), 48); lathe('shaft', [(1, -24), (1, -13.6), (0.8, -13.4)], m.steel, (x, 139.2, 0), 16)
        n = 14; ring = [(x + r * math.cos(math.pi * i / n * 0.5), 139.2 + r * math.sin(math.pi * i / n * 0.5)) for i in range(4 * n) for r in [5.4 if (i // 2) % 2 else 4.4]]
        plate('gear', ring, -18, -14.4, m.milk, 0.2); lathe('hub', [(2.4, -14.5), (2.4, -12.6), (2.2, -12.4), (1.1, -12.4)], m.milk, (x, 139.2, 0), 24)
        # its cable
        for i in range(4): tube('wire', [(x + k * 8, 137 + i * 1.15, -30), (x + k * 14, 133 + i * 1.1, -28), (x + k * 22, 131 + i * 1.0, -29.5), (x + k * 30, 126 + i, -34)], 0.52, m.wires[i])

def tube(name, pts, r, q):
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r * K; c.bevel_resolution = 3; c.resolution_u = 8; c.use_fill_caps = True
    s = c.splines.new('BEZIER'); s.bezier_points.add(len(pts) - 1)
    for p, v in zip(s.bezier_points, pts): p.co = [t * K for t in v]; p.handle_left_type = p.handle_right_type = 'AUTO'
    return obj(bpy.data.objects.new(name, c), q)

# ------------------------------------------------------------------------------------------------ the mouths
def plated(m, name, tone):
    q = bpy.data.materials.get(name)
    if not q:
        q = shining(painted(rough(mat(name, Base_Color=(*tone, 1), Metallic=1.0), 0.14, 0.3, 5))); n = q.node_tree.nodes; l = q.node_tree.links
        # paint fills the hollows: where the attribute is dark it is lacquer, not metal
        a = next(x for x in n if x.type == 'VERTEX_COLOR' and x.layer_name == 'paint'); r = n.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = 0.35; r.inputs['From Max'].default_value = 0.5
        l.new(a.outputs['Alpha'], r.inputs[0]); l.new(r.outputs[0], n['Principled BSDF'].inputs['Metallic'])
    return q

def emblem(name, ring, at, m, kind, z, tone, lacquer, res=0.27, lit=(0, 0, 0)):
    """a plated relief: a compass's rose, a snow crystal or a letter, with lacquer in its hollows that light shines through"""
    xs = [p[0] for p in ring]; ys = [p[1] for p in ring]; X, Y = grid(min(xs) - 0.3, max(xs) + 0.3, min(ys) - 0.3, max(ys) + 0.3, res)
    dx, dy = X - at[0], Y - at[1]; r = np.hypot(dx, dy); t = np.arctan2(dx, dy); D = distance(X, Y, ring); H = np.zeros(X.shape); tau = 2 * math.pi
    bar = lambda f, w, h: np.maximum(0, h * np.minimum(1, (w - f) * 1.6 / w))
    H = np.maximum(H, bar(abs(D - 1.0), 0.75, 1.0))   # its rim
    if kind == 'rose':
        saw = abs(((t / tau * 28) % 1) - 0.5) * 2; H = np.maximum(H, np.where(r > 6.6, 0.42 * saw * np.clip((r - 6.6) / 1.2, 0, 1), 0))
        H = np.maximum(H, bar(abs(r - 5.6), 0.8, 1.15)); H = np.maximum(H, np.where(abs(r - 5.6) < 0.7, 1.15 + 0.12 * (np.cos(t * 36) > 0.3), 0))
        for n, long, wide, h, turn in ((4, 4.6, 1.15, 1.0, math.pi / 4), (4, 8.6, 1.6, 1.9, 0)):
            q = (t + turn + math.pi / n) % (tau / n) - math.pi / n; u, v = r * np.cos(q), r * np.sin(q); w = wide * np.clip(1 - u / long, 0, 1) + 0.0
            H = np.maximum(H, np.where((abs(v) < w) & (u < long), h * (1 - abs(v) / np.maximum(w, 1e-3)) * (0.35 + 0.65 * (1 - u / long)) + 0.45, 0))
    elif kind == 'snow':
        q = (t + math.pi / 6) % (tau / 6) - math.pi / 6; u, v = r * np.cos(q), abs(r * np.sin(q)); R = min(max(xs) - at[0], max(ys) - at[1]) - 2.0
        H = np.maximum(H, np.where(u < R, bar(v, 0.55, 1.0), 0))
        for a, b in ((0.42, 0.34), (0.68, 0.24)):
            e = abs((u - R * a) - v * 0.62) / 1.18; H = np.maximum(H, np.where(v < R * b, bar(e, 0.42, 0.9), 0))
        H = np.maximum(H, np.where(r < 1.5, 1.5 - 0.5 * r / 1.5, 0)); H = np.maximum(H, bar(abs(r - R - 0.55), 0.45, 0.8))
    elif kind == 'v':
        a = [(-6.6, 5.6), (-3.3, 5.6), (0, -1.6), (3.3, 5.6), (6.6, 5.6), (1.5, -5.8), (-1.5, -5.8)]; e = distance(dx, dy, a); H = np.maximum(H, np.clip(e * 1.5, 0, 1.7)); H = np.maximum(H, bar(abs(e + 0.95), 0.32, 0.6))
        H = np.maximum(H, np.where(e < -1.8, 0.22 * abs(((dx + dy) / 1.1 % 1) - 0.5) * 2, 0))
    elif kind == 'waves':
        w = np.sin(dx * 0.62 + 0.9 * np.sin(dy * 0.5)) ; H = np.maximum(H, bar(abs(((dy + 0.55 * w) / 2.1 % 1) - 0.5) * 2.1, 0.36, 0.7) * (D > 1.6))
        H = np.maximum(H, 0)
    raised = H.copy(); H = np.minimum(H + 0.8, D * 6)
    o = relief(name, X, Y, H + z, z, plated(m, 'w.plate', tone), 0.5, 4, 42)
    co = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3) / K
    metal = (co[:, 2] > z + 0.8 + 0.2).astype(float); c = np.array(lacquer)[None] * (1 - metal[:, None]) + np.array(tone)[None] * metal[:, None]
    o.data.color_attributes.new('paint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.column_stack([c, metal]).ravel())
    if any(lit): far = np.hypot(co[:, 0] - at[0], co[:, 1] - at[1]) / 9; paint(o, lambda x, y, z_: np.array(lit) * ((1 - metal) * np.clip(1.25 - far, 0.1, 1))[:, None], 'shine'); lamp(o, 'board')
    return o

GOLD = (0.95, 0.66, 0.3); SILVER = (0.93, 0.95, 0.98)

def cup(m, x, y, half, deep, start):
    """a pocket of clear resin on a plate screwed to the board, with a shield before it"""
    k = 1.0 if start else 0.86; w = half + 13 * k; X = lambda pts: [(x + a, y + b) for a, b in pts]
    # the plate on the board: an arch over the mouth, two ears
    ring = [(-w - 4.6, -8), (-w - 2.5, -13.5), (-half - 2.6, -deep - 4), (-5 * k, -31 * k), (5 * k, -31 * k), (half + 2.6, -deep - 4), (w + 2.5, -13.5), (w + 4.6, -8), (w + 1.5, -1.5), (half + 4, 3.8), (half - 1, 5.2), (-half + 1, 5.2), (-half - 4, 3.8), (-w - 1.5, -1.5)]
    way = [(-half + 0.6, 1.4), (-half + 1.6, -deep + 1.6), (half - 1.6, -deep + 1.6), (half - 0.6, 1.4), (half - 2.4, 3.2), (-half + 2.4, 3.2)]
    plate('cup.plate', X(ring), 0.12, 2.0, m.resin, 0.5, corner=3.2, holes=[soft(X(way), 1.2)])
    for s in (-1, 1):
        lathe('cup.seat', [(3.9, 1.8), (3.8, 2.5), (3.3, 2.7), (1.2, 2.7)], m.resin, (x + s * w, y - 7.6, 0), 36); pan(x + s * w, y - 7.6, 2.6, m, 2.75, 1.0)
        lathe('pin', [(1.15, -7), (1.15, 2.0), (0.9, 2.5), (0.001, 2.5)], m.frost, (x + s * (w - 4.6), y - 1.6, 0), 20)
        lathe('mark', [(2.1, 1.98), (2.1, 2.05), (1.95, 2.05), (1.95, 1.98)], m.resin, (x + s * (half + 4.4), y - 14.5, 0), 32)
    # the pocket: walls that the balls touch are the lines of the board's data; it leans to the back
    line = [(-half - 0.75, 0), (-half + 1, -deep), (half - 1, -deep), (half + 0.75, 0)]
    sweep('cup.wall', X(line), [(0.75, 0.3), (0.75, 17.6), (0.4, 18.2), (-0.7, 18.2), (-0.95, 17.6), (-1.0, 0.3)], m.resin, r=2.2, fillet=0.3)
    for s in (-1, 1):
        # cheeks beside it, with rounded shoulders, and ribs to the plate
        plate('cheek', X([(s * (half + 1.0), 1.0), (s * (half + 1.9), 0.2), (s * (half + 1.6), -deep + 2), (s * 5.2 * k, -29 * k), (s * 3.9 * k, -28.4 * k), (s * (half + 0.4), -deep + 2)]), 1.6, 17.8, m.resin, 0.5, corner=1)
        for b in (-6.5, -13): box('cup.rib', *sorted((x + s * (half + 1.6), x + s * (half + 5.4))), y + b - 0.45, y + b + 0.45, 1.8, 3.2, m.resin, 0.25)
    box('cup.floor', x - half + 1.6, x + half - 1.6, y - deep + 0.8, y - deep + 1.6, 0.4, 17, m.resin, 0.25)

def burst(name, ring, at, r0, z, q, rays=44, high=1.0):
    """a plated field of rays that run out from a lamp to the outline: every one catches another part of the hall"""
    def reach(a):
        dx, dy = math.sin(a), math.cos(a); out = []
        for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
            ex, ey = x1 - x0, y1 - y0; k = dx * ey - dy * ex
            if abs(k) > 1e-9:
                u, v = ((x0 - at[0]) * ey - (y0 - at[1]) * ex) / k, ((x0 - at[0]) * dy - (y0 - at[1]) * dx) / k
                if u > 0 and -1e-9 <= v <= 1 + 1e-9: out.append(u)
        return max(r0 + 0.01, min(out, default=r0))
    vs = []; fs = []; w = 2 * math.pi / rays
    for i in range(rays):
        for k in range(5): a = (i + k / 4) * w; r = reach(a); h = z + 0.3 + (high if k == 2 else high * 0.35 if k in (1, 3) else 0); vs += [(at[0] + q_ * math.sin(a), at[1] + q_ * math.cos(a), h) for q_ in (r0, r)]
        b = 10 * i; fs += [(b + 2 * k, b + 2 * k + 1, b + 2 * k + 3, b + 2 * k + 2) for k in range(4)]
    return mesh(name, vs, fs, q, 8)

def lantern(m, x, y):
    """before the start mouth, to be found at once: the ship's great lamp in a gilded ring with a compass rose, on wings of blue lacquer"""
    X = lambda pts: [(x + a, y + b) for a, b in pts]; z = 18.5; cy = y - 18.4
    ring = [(-20.5, -2.6), (-26.5, -9.4), (-22.5, -22), (-15.2, -29.6), (-14.4, -38.6), (14.4, -38.6), (15.2, -29.6), (22.5, -22), (26.5, -9.4), (20.5, -2.6), (13, -5.2), (-13, -5.2)]
    hull('lantern', X(ring), z, z + 1.7, m, 1.9, 1.4); burst('lantern.rays', offset(ccw(X(ring)), 1.4, True), (x, cy), 13.8, z + 1.6, m.plated)
    # the ring: a wide gilded bezel with a knurled edge and a graduation
    turned('lantern.ring', [(9.6, 0), (9.6, 3.2), (10.1, 4.6), (10.8, 5.0), (11.6, 4.6), (11.9, 3.7), (13.5, 3.3), (14.2, 2.6), (14.5, 1.4), (14.5, 0)], m.gold, (x, cy, z + 1.6), 96)
    for i in range(48):
        a = 2 * math.pi * i / 48
        with placed(x + 12.75 * math.cos(a), cy + 12.75 * math.sin(a), a): box('lantern.mark', -0.75 if i % 4 else -1.0, 0.75 if i % 4 else 1.0, -0.2, 0.2, z + 4.9, z + 5.35, m.gold if i % 4 else m.dark, 0.1)
    fresnel('lantern.lens', x, cy, 9.7, z + 3.6, 2.7, m.honey, 5, 72); sheet('lantern.glow', disc(x, cy, 9.6), z + 1.2, m, 'mouths', [(x, cy, 1.0)], cut_spot(x, cy, 7.5), 17, 4.2, 0.2, 0.3)
    # the rose stands before the light, dark against it, gilded on its ridges
    for n, long, wide, h, turn in ((4, 5.6, 1.1, 0.5, math.pi / 4), (4, 9.9, 1.5, 0.8, 0)):
        vs = [(x, cy, z + 6.6 + h), (x, cy, z + 6.2)]; fs = []
        for i in range(2 * n): b = math.pi * i / n + turn; r = long if i % 2 == 0 else wide; vs.append((x + r * math.sin(b), cy + r * math.cos(b), z + (5.0 if i % 2 == 0 and long > 9 else 6.2)))
        for i in range(2 * n): fs += [(0, 2 + i, 2 + (i + 1) % (2 * n)), (1, 2 + (i + 1) % (2 * n), 2 + i)]
        fix(mesh('rose', vs, fs, m.gilt, 5))
    for s in (-1, 1):
        bulb(x + s * 20.6, y - 10.2, z + 2.8, 2.5, m)
        for a, b in ((19.6, -5.0), (20.2, -20.6), (16.6, -26.0)): rivet(x + s * a, y + b, z + 2.4, 0.9, m.brass, 12)
    plate('start.seat', X([(-12.6, -37.8), (12.6, -37.8), (12.6, -31.4), (-12.6, -31.4)]), z + 1.6, z + 3.3, m.dark, 0.2, corner=1); strip = X([(-12, -37.2), (12, -37.2), (12, -31.9), (-12, -31.9)]); sweep('start.rim', strip, [(-0.1, z + 3.1), (-0.1, z + 4.0), (0.6, z + 4.0), (0.7, z + 3.1)], m.gold, closed=True, r=0.8, fillet=0.12)
    label('plate-start', x, y - 34.55, z + 3.4, 1.12)

def label(name, x, y, z, k=1.0, power=2.2):
    """lettering that light shines through"""
    try: import art; lamp(art.put(name, x, y, z, 'lit', k, power), 'mouths')
    except Exception as e: print('AURORA no print', name, e)

def shield(m, x, y, half, deep):
    """before a prize mouth: a frame of old brass, in it a plated snow crystal on blue lacquer, light round its edge"""
    X = lambda pts: [(x + a, y + b) for a, b in pts]; z = 17.9
    ring = ccw(X([(-11.0, -3.6), (-11.4, -13), (-6.2, -23.5), (6.2, -23.5), (11.4, -13), (11.0, -3.6), (5.4, -1.8), (-5.4, -1.8)]))
    sweep('shield', ring, [(0.3, z), (-0.5, z + 0.8), (-0.3, z + 2.6), (0.6, z + 3.7), (1.5, z + 3.7), (2.2, z + 3.0), (2.4, z + 1.8), (2.1, z)], m.brass, closed=True, r=1.8, fillet=0.35)
    emblem('snow', soft(offset(ring, 2.2, True), 1.2), (x, y - 12.6), m, 'snow', z + 1.0, SILVER, (0.004, 0.025, 0.12), lit=(0.004, 0.12, 0.75))

def mouths(m):
    for q in B['mouths']:
        if q['id'] not in ('heso', 'side'): continue
        start = q['id'] == 'heso'; cup(m, (q['x0'] + q['x1']) / 2, q['y'] + 2, 9, 16 if start else 13, start)
def shields(m):
    for q in B['mouths']:
        if q['id'] in ('heso', 'side'): x, y = (q['x0'] + q['x1']) / 2, q['y'] + 2; lantern(m, x, y) if q['id'] == 'heso' else shield(m, x, y, 9, 13)

def door_of(i):
    w = next(w for w in B['walls'] if w.get('door') == i); a = (w['x0'], w['y0']); b = (w['x1'], w['y1'])
    if a[0] > b[0]: a, b = b, a
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, math.atan2(b[1] - a[1], b[0] - a[0]), math.hypot(b[0] - a[0], b[1] - a[1]) / 2)
TALL = {'den': 20, 'big': 24, 'v': 21}
def beds(m):
    """the housings of the mouths with doors: what stands behind and beside the balls"""
    for i, tall in TALL.items():
        x, y, a, h = door_of(i)
        with placed(x, y, a):
            r = [(-h - 6, 2.2), (-h - 7, -1), (-h - 6, -tall - 1.5), (h + 6, -tall - 1.5), (h + 7, -1), (h + 6, 2.2)]
            plate('bed', r, 0.12, 2.0, m.resin, 0.5, corner=2.5, holes=[[(-h - 0.6, 0.9), (-h - 0.6, -13), (h + 0.6, -13), (h + 0.6, 0.9)]])
            for s in (-1, 1):
                plate('bed.end', [(s * (h + 1.0), -0.9), (s * (h + 5.6), -0.9), (s * (h + 5.6), -tall), (s * (h + 1.0), -tall)], 1.8, 17.8, m.resin, 0.6, corner=1.2, holes=[[(s * (h + 2.3), -3.0), (s * (h + 4.4), -3.0), (s * (h + 4.4), -tall + 2), (s * (h + 2.3), -tall + 2)]])
            box('bed.floor', -h - 1, h + 1, -tall, -tall + 1.5, 1.8, 17.8, m.resin, 0.4)
            box('bed.dark', -h - 0.8, h + 0.8, -tall + 1.5, -12.6, 2.0, 2.6, m.black, 0.2)
            n = int(h / 5)
            for j in range(-n, n + 1): box('bed.rib', j * 4.6 - 0.4, j * 4.6 + 0.4, -tall + 1.4, -13.2, 2.4, 13, m.resin, 0.2)
    # the floors beside the doors
    W = B['walls']
    for i, q in enumerate(W):
        if any(W[j].get('door') for j in (i - 1, i + 1) if 0 <= j < len(W)) and not q.get('door'):
            l = sorted([(q['x0'], q['y0']), (q['x1'], q['y1'])]); sweep('sill', l, [(0.75, 0.2), (0.75, 18.4), (-0.75, 18.4), (-1.1, 0.2)], m.worn, r=1, fillet=0.35)

def doors(m):
    """plates the balls roll over; open, they have slid back into the board"""
    for i in TALL:
        x, y, a, h = door_of(i); old = set(bpy.data.objects)
        o = sweep('door', [(-h + 0.35, 0), (h - 0.35, 0)], [(0.75, 0.3), (0.75, 16.6), (0.3, 17.6), (-0.6, 17.6), (-0.9, 16.8), (-0.75, 0.3)], m.door, r=0.1, fillet=0.25)
        parts = [o]
        # a rolled edge in front, and low bars that slow the balls
        for j in range(int(h / 4.2)):
            for s in (-1, 1): parts.append(box('bar', s * (j + 0.5) * 8.4 - 0.5, s * (j + 0.5) * 8.4 + 0.5, 0.6, 1.05, 2, 16, m.door, 0.2))
        o = parts[0]; o.name = f'DOOR.{i}'; o.location = (x * K, y * K, 0); o.rotation_euler = (0, 0, a)
        for q in parts[1:]: q.parent = o

def big_v(m, x, y, z):
    """the sign of the mouth that carries the run on: a letter of light in a gilded edge"""
    a = ccw([(x + u * 1.18, y + v * 1.12) for u, v in ((-7.0, 6.2), (-3.0, 6.2), (0, -1.2), (3.0, 6.2), (7.0, 6.2), (1.9, -6.4), (-1.9, -6.4))])
    plate('v.bed', [(x - 10.4, y - 8.4), (x + 10.4, y - 8.4), (x + 10.4, y + 8.4), (x - 10.4, y + 8.4)], z, z + 0.6, m.dark, 0.1, corner=1.4)
    sheet('v.glow', a, z + 0.1, m, 'mouths', [(x - 5, y + 4, 1), (x + 5, y + 4, 1), (x, y - 4, 1)], lambda X, Y, Z: ember(np.full(len(X), 0.75)), 9, 3.4, 0.5, 0.4, 0.4); plate('v.glass', a, z + 1.5, z + 2.5, m.honey, 0.2)
    sweep('v.rim', a, [(-1.0, z + 0.5), (-0.95, z + 2.2), (-0.6, z + 2.9), (0.0, z + 3.0), (0.25, z + 2.5), (0.25, z + 0.5)], m.gold, closed=True, r=0.5, fillet=0.15)

def fronts(m):
    """their fronts: thick clear resin with a plated frame, a bar of cut amber lenses, a name plate and screws"""
    for i, tall in TALL.items():
        x, y, a, h = door_of(i); z = 18.4
        with placed(x, y, a):
            ring = [(-h - 6.5, 2.0), (-h - 7.5, -0.5), (-h - 7.5, -tall + 2), (-h - 5.5, -tall - 1.5), (h + 5.5, -tall - 1.5), (h + 7.5, -tall + 2), (h + 7.5, -0.5), (h + 6.5, 2.0)]
            plate('front', ring, z, z + 2.0, m.thin, 0.5, corner=1.6)
            sweep('front.edge', ring, [(0.1, z + 1.9), (0.3, z + 3.9), (0.9, z + 4.4), (2.0, z + 4.4), (2.8, z + 3.4), (2.9, z + 1.9)], m.resin, closed=True, r=2.2, fillet=0.4)
            name = {'big': ('plate-big', 0.98), 'den': ('plate-den', 0.92)}.get(i); up = 6.6 if name else 0
            lo, hi = -tall + 2.4 + up, -3.4; mid = (lo + hi) / 2; b = h - 2.6
            if i == 'v':
                big_v(m, 0, mid, z + 2.0); bars = [(-b, -11.4), (11.4, b)]
            elif i == 'big':
                bars = [(-b, -1.0), (1.0, b)]
            else: bars = [(-b, b)]
            if name:
                # its name, hot-stamped on a dark strip in a groove
                w = h - 1.6; strip = [(-w, -tall + 1.8), (w, -tall + 1.8), (w, -tall + 7.4), (-w, -tall + 7.4)]
                plate('name.strip', strip, z + 1.9, z + 2.6, m.dark, 0.2, corner=0.8); sweep('name.rim', strip, [(0.0, z + 1.9), (0.0, z + 3.0), (0.5, z + 3.0), (0.6, z + 1.9)], m.gold, closed=True, r=0.8, fillet=0.12)
                label(name[0], 0, -tall + 4.6, z + 2.66, name[1])
            # between lamps and frame a grained plate in a plated rim, its corners cut
            p = h - 0.6; q = 3.2; face = [(-p, -tall + 0.6), (p, -tall + 0.6), (p, -1.4 - q), (p - q, -1.4), (-p + q, -1.4), (-p, -1.4 - q)]
            plate('bezel', face, z + 1.9, z + 2.3, m.hull, 0.15, corner=0.8, holes=[[(u0 + 0.5, lo + 0.5), (u1 - 0.5, lo + 0.5), (u1 - 0.5, hi - 0.5), (u0 + 0.5, hi - 0.5)] for u0, u1 in bars]); sweep('bezel.rim', face, [(-0.3, z + 1.8), (-0.25, z + 2.9), (0.05, z + 3.3), (0.45, z + 3.3), (0.8, z + 2.9), (0.9, z + 2.2)], m.brass, closed=True, r=1.0, fillet=0.18)
            for u0, u1 in bars: lens_bar(m, u0, u1, lo, hi, z)
            for s in (-1, 1):
                for v in ((-4.2, -tall + 3.4) if i == 'big' else (mid,)):
                    lathe('front.seat', [(3.5, 1.9), (3.4, 3.2), (3.0, 3.5), (2.2, 3.5), (2.1, 2.2)], m.resin, (s * (h + 2.6), v, z), 36); pan(s * (h + 2.6), v, z + 2.3, m, 1.95, 0.8, False)

def mark(text, x, y, z, m, high=1.7, a=0.0, up=0.18):
    """raised letters as the toolmaker cuts them into a mould: the resin's name, the cavity's number"""
    c = bpy.data.curves.new('mark', 'FONT'); c.body = text; c.size = high * 1.4 * K; c.extrude = up * K; c.resolution_u = 2; c.align_x = 'CENTER'; c.space_character = 1.08
    return obj(bpy.data.objects.new('mark', c), m, (x, y, z), (0, 0, a))

def marks(m):
    mark('>PC<', -141.6, 20, 1.0, m.frost, 1.8, math.pi / 2); mark('W-2', -145.4, 12, 1.0, m.frost, 1.5, math.pi / 2)
    mark('>PC<', 57, -53.2, 1.8, m.resin, 1.4, 0.27); mark('3', -56.5, -53.4, 1.8, m.resin, 1.4, -0.27)
    mark('L', -92, 151.2, 1.75, m.resin, 1.8, 0.5); mark('R', 92, 151.2, 1.75, m.resin, 1.8, -0.5)
    for i, q in enumerate(q for q in B['mouths'] if q['id'] in ('heso', 'side')):
        x = (q['x0'] + q['x1']) / 2; mark(str(i + 1), x + 14.6, q['y'] + 3.4, 2.0, m.resin, 1.5)

def lens_bar(m, u0, u1, lo, hi, z):
    """an amber lens cut into little pyramids on its face, in a plated frame, over a board with a few white lamps"""
    ring = [(u0, lo), (u1, lo), (u1, hi), (u0, hi)]
    sweep('bar.frame', ring, [(-0.2, z + 1.9), (-0.1, z + 3.6), (0.3, z + 4.1), (0.8, z + 4.1), (1.15, z + 3.6), (1.35, z + 1.9)], m.gold, closed=True, r=1.6, fillet=0.2)
    a0, a1, b0, b1 = u0 + 1.2, u1 - 1.2, lo + 1.2, hi - 1.2; nx, ny = max(2, round((a1 - a0) / 3.1)), max(2, round((b1 - b0) / 3.1)); vs = []; fs = []; w = nx + 1
    dome = lambda x, y: 1.5 * (1 - (2 * (x - a0) / (a1 - a0) - 1) ** 4) * (1 - (2 * (y - b0) / (b1 - b0) - 1) ** 2)
    for j in range(ny + 1):
        for i in range(nx + 1): x, y = a0 + (a1 - a0) * i / nx, b0 + (b1 - b0) * j / ny; vs.append((x, y, z + 2.5 + dome(x, y)))
    for j in range(ny):
        for i in range(nx):
            x, y = a0 + (a1 - a0) * (i + 0.5) / nx, b0 + (b1 - b0) * (j + 0.5) / ny; k = len(vs); vs.append((x, y, z + 3.35 + dome(x, y))); p = j * w + i; fs += [(p, p + 1, k), (p + 1, p + w + 1, k), (p + w + 1, p + w, k), (p + w, p, k)]
    rim = [i for i in range(w)] + [j * w + nx for j in range(1, ny + 1)] + [ny * w + i for i in reversed(range(nx))] + [j * w for j in reversed(range(1, ny))]; k = len(vs)
    vs += [(vs[i][0], vs[i][1], z + 1.0) for i in rim]; c = len(rim); fs += [(rim[i], k + i, k + (i + 1) % c, rim[(i + 1) % c]) for i in range(c)] + [tuple(k + i for i in reversed(range(c)))]
    fix(mesh('bar.lens', vs, fs, m.honey, 5))
    n = max(2, round((u1 - u0) / 7.5)); spots = [(u0 + (j + 0.5) * (u1 - u0) / n, (lo + hi) / 2, 1) for j in range(n)]
    sheet('bar.glow', [(u0 + 0.8, lo + 0.8), (u1 - 0.8, lo + 0.8), (u1 - 0.8, hi - 0.8), (u0 + 0.8, hi - 0.8)], z - 1.6, m, 'mouths', spots, lambda X, Y, Z: ember(0.9 - abs(Y - (lo + hi) / 2) / (hi - lo) * 1.8), 6.5, 2.5, 0.12)
    box('bar.board', u0 + 0.3, u1 - 0.3, lo + 0.3, hi - 0.3, z - 4.4, z - 3.6, m.pcb, 0.1); box('bar.back', u0 + 0.1, u1 - 0.1, lo + 0.1, hi - 0.1, z - 5.2, z - 4.5, m.black, 0.2)

# ------------------------------------------------------------------------------------------------ the right-hand way
def gate(m):
    q = next(q for q in B['mouths'] if q['id'] == 'gate'); x0, x1, y = q['x0'] - 1, q['x1'] + 1, q['y']
    ring = [(x0 - 7, y - 11), (x1 + 7, y - 11), (x1 + 8, y + 2), (x1 + 1, y + 9.5), (x0 - 1, y + 9.5), (x0 - 8, y + 2)]
    plate('gate.plate', ring, 0.12, 1.9, m.resin, 0.5, corner=3, holes=[[(x0 + 3, y - 7), (x1 - 3, y - 7), (x1 - 3, y + 6), (x0 + 3, y + 6)]])
    for s, x in ((-1, x0), (1, x1)):
        sweep('gate.wall', [(x, y - 8), (x, y + 8)], [(-0.75, 0.3), (-0.7, 18.3), (0.7, 18.3), (0.75, 0.3)], m.resin, r=1, fillet=0.35)
        box('gate.sensor', *sorted((x + s * 1.0, x + s * 4.6)), y - 5, y + 5, 1.8, 14.5, m.black, 0.5)   # the coil the balls pass
        lathe('gate.seat', [(2.9, 1.7), (2.9, 2.3), (2.5, 2.5), (1, 2.5)], m.resin, (x + s * 3.6, y + (8 if s < 0 else -8), 0), 28); pan(x + s * 3.6, y + (8 if s < 0 else -8), 2.4, m, 2.0, 0.8)
    box('gate.back', x0 + 3.2, x1 - 3.2, y - 6.6, y + 5.6, -9.5, -8.6, m.black, 0.2)

def gate_front(m):
    q = next(q for q in B['mouths'] if q['id'] == 'gate'); x0, x1, y = q['x0'] - 1, q['x1'] + 1, q['y']; c = (x0 + x1) / 2
    ring = [(x0 - 3.5, y - 8), (c - 4, y - 12.5), (c + 4, y - 12.5), (x1 + 3.5, y - 8), (x1 + 3.5, y + 6), (x1 - 1, y + 10.5), (x0 + 1, y + 10.5), (x0 - 3.5, y + 6)]
    sweep('gate.frame', ring, [(0, 18.6), (0.1, 21.6), (0.8, 22.6), (2.2, 22.6), (3.0, 21.4), (3.1, 18.6)], m.resin, closed=True, r=2, fillet=0.4)
    emblem('snow', soft(offset(ring, 2.9, True), 1.5), (c, y - 0.8), m, 'snow', 19.4, SILVER, (0.004, 0.025, 0.12), lit=(0.004, 0.12, 0.75))

def stopper(m):
    """what stops a full shot: a rubber strip on a clear block in the corner between it and the rail"""
    soft_ = [q for q in B['walls'] if q.get('soft')]; l = [(soft_[-1]['x1'], soft_[-1]['y1']), *[(q['x0'], q['y0']) for q in reversed(soft_)]]
    sweep('rubber', l, [(0.75, 0.4), (0.75, 17), (-0.75, 17), (-0.75, 0.4)], m.rubber, r=2.5, fillet=0.4)
    # the ball strikes the strip from above and from the left: the block stands behind it, against the rail
    o = [(209.2, 66.6), (198.3, 58.3), (211.8, 42.9), (212.2, 50), (211.2, 59)]
    plate('stopper', o, 0.2, 15.5, m.resin, 0.7, corner=1.2, holes=[[(207.4, 61.8), (202.6, 58.2), (208.9, 51), (209.4, 55)]]); lathe('stopper.seat', [(3.0, 1), (3.0, 3), (1.2, 3)], m.resin, (206.8, 57.2, 0), 30); pan(206.8, 57.2, 3, m, 2.0)

def way_cover(m):
    z = 19.4
    a = [(144.5, 80), (144.5, -8), (152, -12.5), (168, -7), (204, 5), (211.5, 9), (211.5, 34), (206.5, 47), (209, 62), (204.5, 78), (197, 91), (178, 96), (160, 92)]
    c = [(134, -36.5), (150, -31.5), (168, -28), (206, -14.5), (210.5, -19), (210, -36), (186, -45), (128.5, -64), (127, -52)]
    for ring, posts, ways in ((a, [(147.4, 70, 18.4), (147.4, 0, 18.4), (206.2, 57, 15.6), (207.5, 11, 1.8)], []), (c, [(134.5, -47, 1.8), (205.5, -29, 1.8)], [[(140, -53.5), (184, -39.5)]])):
        area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(ring, ring[1:] + ring[:1])); ring = ring if area > 0 else ring[::-1]
        plate('cover', ring, z, z + 1.8, m.thin, 0.5, corner=4)
        sweep('cover.edge', ring, [(0.15, z + 1.7), (0.3, z + 3.0), (0.8, z + 3.4), (1.6, z + 3.4), (2.1, z + 2.8), (2.3, z + 1.7)], m.resin, closed=True, r=4, fillet=0.35)
        for x, y, z0 in posts:
            lathe('cover.post', [(3.4, z0), (2.9, z - 0.1), (2.9, z + 0.1)], m.resin, (x, y, 0), 32); lathe('cover.seat', [(3.9, z + 1.6), (3.8, z + 3.0), (3.4, z + 3.4), (2.6, z + 3.4), (2.5, z + 2.0)], m.resin, (x, y, 0), 40); pan(x, y, z + 2.1, m, 2.3, 1.0, False)
        for w in ways: sweep('cover.rib', w, [(-0.8, z + 1.7), (-0.55, z + 2.7), (0.55, z + 2.7), (0.8, z + 1.7)], m.resin, r=5, fillet=0.3)
    # moulded arrows: this way
    for x, y, t in ((173, -40.6, -1.25), (165.5, -43.1, -1.25), (158, -45.6, -1.25)):
        with placed(x, y, t): sweep('cover.arrow', [(-5.2, 3), (0, -1.6), (5.2, 3)], [(-1.0, z + 1.7), (-0.6, z + 2.6), (0.6, z + 2.6), (1.0, z + 1.7)], m.gold, r=0.8, fillet=0.3)

def icicle(name, x, y, a, L, W, z, high, m, g, soft_=0.3):
    """a crystal cut by a few planes: two flanks from a ridge, a long point, a chamfer at the root"""
    c, s = math.cos(a), math.sin(a); e = g.uniform(-0.3, 0.3) * W; k0, k1 = g.uniform(0.22, 0.4), g.uniform(0.45, 0.62); t = g.uniform(-0.2, 0.2) * W
    rim = [(0, -0.72 * W), (k0 * L, -W), (k1 * L, -0.74 * W), (L, t - 0.05 * W), (L, t + 0.05 * W), (k1 * L * 1.08, 0.68 * W), (k0 * L * 0.8, W), (0, 0.7 * W)]; top = [(0.03 * L, e * 0.7, 0.62), (k0 * L * 0.9, e, 1.0), (k1 * L * 1.05, e * 0.8 + t * 0.2, 0.86), (0.9 * L, t, 0.34)]
    V = lambda u, v, h: (x + u * c - v * s, y + u * s + v * c, z + h); vs = [V(u, v, 0) for u, v in rim] + [V(u, v, high * 0.2) for u, v in rim] + [V(u, v, high * h) for u, v, h in top]
    fs = [tuple(reversed(range(8)))] + [(i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i) for i in range(8)]; r = lambda i: 8 + i; q = lambda i: 16 + i
    fs += [(r(7), r(0), q(0)), (r(0), r(1), q(1)), (r(0), q(1), q(0)), (r(1), r(2), q(2)), (r(1), q(2), q(1)), (r(2), r(3), q(3)), (r(2), q(3), q(2)), (r(3), r(4), q(3)), (r(4), r(5), q(3)), (r(5), q(2), q(3)), (r(5), r(6), q(2)), (r(6), q(1), q(2)), (r(6), r(7), q(1)), (r(7), q(0), q(1))]
    o = fix(mesh(name, vs, fs, m, 6)); return bevel(o, soft_, 2, 7) if soft_ else o

def shore(m):
    """under the big mouth, where no ball comes: the ship seen from ahead, breaking the ice, her great lamp lit"""
    region = [(203, -72), (176, -82), (146, -92), (117, -101), (119, -112), (131, -118), (141, -129), (152, -126), (164, -133), (174, -118), (184, -109), (192, -92), (201, -82)][::-1]; tint = np.array(TINT['board'] if TRY else (1, 1, 1))
    def night(X, Y, Z):
        """a curtain of northern light over a dark horizon"""
        v = Y + 97 - (X - 150) * 0.30 - 2.5 * np.sin(X / 9); fold = 0.45 + 0.55 * np.abs(np.sin(X * 0.55 + 1.6 * np.sin(X * 0.13))) ** 1.5
        return np.array([0.004, 0.03, 0.14]) + np.array([0.01, 0.75, 0.38]) * (np.where(v > 0, np.exp(-v / 6.5), np.exp(v / 1.6)) * fold)[:, None]
    sheet('shore.sky', offset(region, 0.6, True), 2.6, m, 'board', [(153, -100, 1.0)], night, 1.0, 40, 0.3, 0.8)
    sweep('shore.rim', region, [(-0.4, 3.2), (-0.4, 13.4), (0.1, 14.4), (0.9, 14.4), (1.3, 13.4), (1.2, 3.2)], m.brass, closed=True, r=1.5, fillet=0.25)
    prow(m, 151, -113.0, 0.80)
    berg('floe', [(131, -112, 118, 15, 4.4, 5), (126, -106, 150, 9, 3.2, 6), (170, -117, 62, 24, 5.6, 5), (179, -107, 48, 21, 5.2, 7), (187, -95, 66, 15, 4.4, 6), (176, -110, 86, 19, 4.6, 10), (192, -86, 38, 10, 3.2, 8)], m, 11, peak=2.0)
    berg('floe', [(145, -123, 172, 13, 3.6, 13), (146, -126, 200, 7, 2.8, 15), (157, -123, 8, 13, 3.6, 13), (156.5, -126, -40, 7, 2.8, 15), (151, -127.5, 262, 4.5, 2.6, 16), (148, -122, 140, 6, 2.2, 17), (154.5, -122, 40, 6, 2.2, 17)], m, 12, peak=2.6)

def prow(m, cx, cy, k):
    """an icebreaker's bow from ahead: flared sides of blue plate, a wedge of bare steel at the stem, a stripe over the water, a low bridge with its windows, the lamp"""
    def S(u, v, s, up=0.0):
        """a point of the side s: u from the stem outwards, v from the deck down to the water"""
        half = 25.5 - 12.5 * v ** 0.7; return (cx + k * s * (half * u + up * 0.4), cy + k * (8.5 + 5.5 * (1 - u) ** 1.7 - v * (29 - 6 * u ** 1.5)), 4 + k * (17.5 - 16.5 * u ** (1.25 - 0.35 * v) - 2.6 * v + up))
    def patch(name, f, q, up=0.0, nu=22, nv=16):
        for s in (1, -1):
            vs = [S(*f(i / nu, j / nv), s, up) for j in range(nv + 1) for i in range(nu + 1)]; w = nu + 1; o = mesh(name, vs, [(j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i) for j in range(nv) for i in range(nu)], q, 40)
            b = o.modifiers.new('t', 'SOLIDIFY'); b.thickness = 0.5 * K; b.offset = 0; fix(o)
    patch('ship.side', lambda u, v: (u, v), m.paintwork)
    patch('ship.steel', lambda u, v: (u * (0.10 + 0.34 * v ** 1.4), 0.30 + 0.70 * v), m.steel, 0.5)
    patch('ship.stripe', lambda u, v: (0.27 + 0.73 * u, 0.56 + 0.10 * v), m.orange, 0.35, 16, 3); patch('ship.lap', lambda u, v: (0.06 + 0.94 * u, 0.335 + 0.02 * v), m.paintwork, 0.45, 18, 2)
    for s in (1, -1):
        pts = [S(i / 16, 0, s, 0.4) for i in range(17)]; tube('ship.rail', pts, 0.62, m.brass)
        for v in (0.12, 0.29, 0.40, 0.60):
            for i in range(9):
                u = 0.12 + i * 0.105
                if u > 0.10 + 0.34 * max(0, (v - 0.3) / 0.7) ** 1.4 + 0.05: x, y, z = S(u, v, s, 0.35); rivet(x, y, z, 0.42, m.hull, 10)
        x, y, z = S(0.46, 0.2, s, 0.5); lathe('ship.hawse', [(1.5, -1), (1.5, 0.3), (1.2, 0.6), (0.9, 0.4), (0.8, -0.6), (0.001, -0.6)], m.brass, (x, y, z), 24)
    # the bridge and the lamp on it
    q = lambda pts: [(cx + k * x, cy + k * y) for x, y in pts]
    plate('ship.house', q([(-19, 6), (19, 6), (17.5, 14.5), (14, 19.6), (-14, 19.6), (-17.5, 14.5)]), 4.5, 8.5, m.paintwork, 0.6, corner=2.2); plate('ship.roof', q([(-15.5, 18.6), (15.5, 18.6), (13, 21), (-13, 21)]), 4.8, 10.0, m.satin, 0.5, corner=1)
    windows(cx - 14.5 * k, cy + 14.6 * k, cx + 14.5 * k, cy + 14.6 * k, 3.6, 8.2, m, 4.4, 6.5)
    x, y, r = cx, cy + 25.2 * k, 4.6
    turned('ship.lamp', [(r * 0.94, 6), (r * 1.12, 6.6), (r * 1.18, 13.0), (r * 1.08, 13.8), (r * 0.98, 13.5), (r * 0.94, 11.4)], m.brass, (x, y, 0), 48); fresnel('ship.lens', x, y, r, 12.4, 1.6, m.honey, 3, 40); sheet('ship.glow', disc(x, y, r * 0.95), 10.2, m, 'mouths', [(x, y, 1)], round_spot(x, y, r), 13, 3, 0.4, 0.4)

def near_nails():
    """tells which parts cut a nail"""
    g = bpy.context.evaluated_depsgraph_get(); hits = {}; N = np.array([(q['x'], q['y'], q.get('tx', 0), q.get('ty', 0)) for q in B['nails']])
    for o in bpy.data.objects:
        if o.type not in ('MESH', 'CURVE', 'FONT') or not o.data.materials or not o.data.materials[0] or not o.data.materials[0].name.startswith('w.'): continue
        e = o.evaluated_get(g); me = e.to_mesh(); n = len(me.vertices); c = np.empty(n * 3); me.vertices.foreach_get('co', c); M_ = np.array(o.matrix_world); P = (c.reshape(-1, 3) @ M_[:3, :3].T + M_[:3, 3]) / K; e.to_mesh_clear()
        P = P[(P[:, 2] > -8) & (P[:, 2] < 18.3)]
        for x, y, tx, ty in N:
            z = P[:, 2]; d = np.hypot(P[:, 0] - x - tx * z, P[:, 1] - y - ty * z); r = np.where(z < 1.6, 1.4, np.where(z < 14.4, 0.95, 2.1))
            if (d < r).any(): hits[o.name.split('.')[0]] = hits.get(o.name.split('.')[0], []) + [(round(x), round(y), round(float((d - r).min()), 2))]
    print('AURORA parts in nails:', hits)

def standin(m):
    """a board to look through while board.py is not in the picture"""
    plate('board', [(-216, -226), (216, -226), (216, 226), (-216, 226)], -72, -70, mat('w.back', Base_Color=(0.05, 0.12, 0.2, 1), Roughness=0.5), 0.3)

def build():
    if os.environ.get('WORKS_TRY'): TRY['on'] = 1
    m = materials()
    if 'board' not in ' '.join(sys.argv).split('--parts')[-1].split()[0]: standin(m)
    ok = os.environ.get('WORKS_ONLY', '').split(',') if os.environ.get('WORKS_ONLY') else None
    base = [marks, centre, stage, ice, screen, drive, mouths, beds, gate, stopper]; front = [cover_warp, name_plate, apron, shields, fronts, gate_front, way_cover, shore]; move = [crystal, doors]
    for f in base:
        if not ok or f.__name__ in ok: f(m)
    with layer('front'):
        for f in front:
            if not ok or f.__name__ in ok: f(m)
    with layer('move'):
        for f in move:
            if not ok or f.__name__ in ok: f(m)
    if TRY:
        big = {}
        for o in bpy.data.objects:
            if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name.startswith('w.'): k = o.name.split('.')[0]; big[k] = big.get(k, 0) + sum(len(f.vertices) - 2 for f in o.data.polygons)
        print('AURORA', sorted(big.items(), key=lambda q: -q[1])[:14])
        print('AURORA works triangles', sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and (o.data.materials[0].name.startswith('w.') or o.data.materials[0].name.startswith('art.'))))
        near_nails()
        for x, y, z in ((-142, 20, 9), (-60, -40.6, 8), (3, -98, 9), (74, -39, 8)): ball(x, y, z, m.steel)
