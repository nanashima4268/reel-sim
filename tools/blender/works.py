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

class Field:
    """a height over a grid that remembers which plane is on top at every point, so that the edges between planes can be cut exactly"""
    def __init__(self, X, Y, low):
        self.X, self.Y, self.low = X, Y, low; self.H = np.full(X.shape, float(low)); self.A = np.zeros(X.shape); self.B = np.zeros(X.shape); self.P = np.zeros(X.shape, int); self.n = 1
    def lay(self, near, planes, keep=None):
        """`planes` [(height, slope in x, slope in y)] over the points `near`: their lowest, where it stands above what is there"""
        z = np.array([p[0] for p in planes]); k = np.argmin(z, 0); q = np.arange(z.shape[1]); z = z[k, q]; up = z > self.H[near] + 1e-6
        if keep is not None: up &= keep
        a = np.array([np.broadcast_to(p[1], z.shape) for p in planes])[k, q]; b = np.array([np.broadcast_to(p[2], z.shape) for p in planes])[k, q]
        for F, v in ((self.H, z), (self.A, a), (self.B, b), (self.P, self.n + k)): t = F[near]; t[up] = v[up]; F[near] = t
        self.n += len(planes)
    def clip(self, z):
        """cuts everything above the height z(x, y), a smooth surface: no edges are sought there"""
        cut = self.H > z; self.H = np.where(cut, z, self.H); self.P = np.where(cut, 0, self.P)

def shards(F, S, steep=5.0, g=random):
    """raises the field by crystals: (x, y, direction, length, half width, height at the root, height at the tip), each cut by a few planes"""
    low = F.low
    for x, y, a, L, w, h0, h1 in S:
        c, s = math.cos(a), math.sin(a); U = (F.X - x) * c + (F.Y - y) * s; V = -(F.X - x) * s + (F.Y - y) * c
        near = (U > -w - 2) & (U < L + 2) & (abs(V) < w + 2)
        e, k0, k1, f, t, m, q, r = g.uniform(-0.35, 0.35) * w, g.uniform(0.25, 0.6), g.uniform(0.35, 0.95), g.uniform(-0.25, 0.25), g.uniform(0.3, 1.0), L * g.uniform(0.55, 0.78), g.uniform(0.15, 0.4), g.uniform(-0.3, 0.3)
        if not near.any(): continue
        u, v = U[near], V[near]; d = (h1 - h0) / L; roof = h0 + d * u; tip = w / (L - m); G = lambda gu, gv: (gu * c - gv * s, gu * s + gv * c)
        F.lay(near, [(roof - (v - e) * k0, *G(d, -k0)), (roof + (v - e) * k1, *G(d, k1)), (roof - t + f * v, *G(d, f)), (low + (w - v) * steep, *G(0, -steep)), (low + (w + v) * steep, *G(0, steep)),
                     (low + ((L - u) * tip - v) * steep, *G(-tip * steep, -steep)), (low + ((L - u) * tip + v) * steep, *G(-tip * steep, steep)), (roof - (u - m) * q - v * r, *G(d - q, -r)), (low + (u + w) * steep, *G(steep, 0))])
    return F

def tidy(o, flat, sharp):
    """joins the triangles that lie in one plane"""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.dissolve_limit(b, angle_limit=math.radians(flat), use_dissolve_boundaries=False, verts=b.verts, edges=b.edges); bmesh.ops.triangulate(b, faces=[f for f in b.faces if len(f.verts) > 4]); b.to_mesh(o.data); b.free()
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); o.data.set_sharp_from_angle(angle=math.radians(sharp)); return o

def cut(name, F, m, thick=2.5, soften=10, flat=2.0, sharp=12):
    """the field as a moulding with exact edges: points next to an edge between two planes are moved onto it, then every plane becomes one face"""
    H, low = F.H, F.low + 0.02; s = F.X[0, 1] - F.X[0, 0]; PX, PY, Z = F.X.copy(), F.Y.copy(), H.copy(); best = np.full(H.shape, 0.5 * s + 1e-9); on = np.zeros(H.shape, bool); In = H > low
    for ax, sg in ((1, 1), (1, -1), (0, 1), (0, -1)):
        W = np.roll(H, -sg, ax); a = F.A if ax else F.B; aw = np.roll(a, -sg, ax); ok = (F.P != np.roll(F.P, -sg, ax)) & (F.P > 0) & (np.roll(F.P, -sg, ax) > 0) & In & np.roll(In, -sg, ax)
        edge = [slice(None)] * 2; edge[ax] = -1 if sg > 0 else 0; ok[tuple(edge)] = False
        with np.errstate(divide='ignore', invalid='ignore'): t = (W - aw * s * sg - H) / (a - aw)
        ok &= np.isfinite(t) & (t * sg > 0) & (abs(t) < best); t = np.where(ok, t, 0); best = np.where(ok, abs(t), best); on |= ok
        PX = np.where(ok, F.X + (t if ax else 0), PX); PY = np.where(ok, F.Y + (0 if ax else t), PY); Z = np.where(ok, H + a * t, Z)
    back = np.maximum(low, np.minimum(blur(H, soften) - thick, Z - 0.5)); vs = []; fs = []; top = {}; bot = {}; cuts = {}
    def T(q):
        if q not in top: top[q] = len(vs); vs.append((PX[q], PY[q], Z[q])); bot[q] = len(vs); vs.append((PX[q], PY[q], back[q]))
        return top[q]
    def C(a, b):
        k = (a, b) if a < b else (b, a)
        if k not in cuts: t = (low - Z[a]) / (Z[b] - Z[a]); cuts[k] = len(vs); vs.append((PX[a] + (PX[b] - PX[a]) * t, PY[a] + (PY[b] - PY[a]) * t, low))
        return cuts[k]
    any_ = In[:-1, :-1] | In[1:, :-1] | In[:-1, 1:] | In[1:, 1:]
    for j, i in zip(*(q.tolist() for q in np.nonzero(any_))):
        ring = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]; full = In[j, i] and In[j, i + 1] and In[j + 1, i + 1] and In[j + 1, i]
        if full:
            p = [T(q) for q in ring]; b = [bot[q] for q in ring]; o = [on[q] for q in ring]
            fs += [(p[1], p[2], p[3]), (p[1], p[3], p[0])] if (o[1] and o[3] and not (o[0] and o[2])) else [(p[0], p[1], p[2]), (p[0], p[2], p[3])]
            fs.append(tuple(reversed(b))); continue
        f = []; g = []
        for a, b in zip(ring, ring[1:] + ring[:1]):
            if In[a]: f.append(T(a)); g.append(bot[a])
            if In[a] != In[b]: c = C(a, b); f.append(c); g.append(c)
        if len(f) > 2: fs.append(tuple(f)); fs.append(tuple(reversed(g)))
    return tidy(mesh(name, vs, fs, m, sharp), flat, sharp)

def rooted(F, start):
    """drops what is not joined to the cells in `start`: nothing floats"""
    H, low = F.H, F.low; on = H > low + 0.05; seen = on & start
    while True:
        P = np.pad(seen, 1); more = on & (P[1:-1, 1:-1] | P[:-2, 1:-1] | P[2:, 1:-1] | P[1:-1, :-2] | P[1:-1, 2:])
        if (more == seen).all(): F.H = np.where(seen, H, low); return F
        seen = more

def grid(x0, x1, y0, y1, step):
    return np.meshgrid(np.arange(x0, x1 + step, step), np.arange(y0, y1 + step, step))

def ball(x, y, z, m): return lathe('ball', [(max(0.001, 5.5 * math.sin(math.pi * i / 32)), -5.5 * math.cos(math.pi * i / 32)) for i in range(33)], m, (x, y, z), 64)

# ------------------------------------------------------------------------------------------------ materials
class M: pass

def paint(o, f, name='paint'):
    """colours a mesh by place: f(x, y, z in mm) -> rgb"""
    me = o.data; n = len(me.vertices); co = np.empty(n * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) / K
    c = np.ones((n, 4)); c[:, :3] = f(co[:, 0], co[:, 1], co[:, 2]); me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.ravel()); return o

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

def materials():
    m = M()
    # clear polycarbonate and ABS: hardly yellow, waves from the mould, a slightly dull skin in places
    m.resin = dusty(rough(hazy(clear('w.resin', (0.955, 0.975, 0.98, 1), 1.53, 0.03, 0.014), 0.05), 0.008, 0.06, 1.6))
    m.worn = dusty(rough(bump(hazy(clear('w.worn', (0.95, 0.97, 0.975, 1), 1.53, 0.1, 0), 0.15), 45, 0.1, 0.004, 4, (0.25, 1, 1)), 0.06, 0.3, 3))  # where balls roll
    m.thin = dusty(scuffed(clear('w.thin', (0.98, 0.99, 0.99, 1), 1.53, 0.02, 0.01)))
    m.frost = clear('w.frost', (0.95, 0.98, 1, 1), 1.5, 0.32, 0)
    m.lens = hazy(clear('w.lens', (0.93, 0.97, 1, 1), 1.53, 0.1, 0), 0.12)
    m.pearl = shining(painted(diffuser('w.pearl')))
    m.ice = dusty(edged(hazy(clear('w.ice', (0.93, 0.975, 1.0, 1), 1.5, 0.03, 0.08), 0.04)), share=0.05)
    m.amber = edged(clear('w.amber', (1.0, 0.36, 0.03, 1), 1.55, 0.05, 0.03), 0.55)
    m.zinc = rough(bump(mat('w.zinc', Base_Color=(0.74, 0.78, 0.83, 1), Metallic=1.0), 26, 0.08, 0.006, 4), 0.2, 0.42, 7)
    m.satin = rough(bump(mat('w.satin', Base_Color=(0.7, 0.72, 0.75, 1), Metallic=1.0), 60, 0.12, 0.004, 3), 0.28, 0.42, 5)
    m.steel = rough(mat('w.steel', Base_Color=(0.66, 0.66, 0.67, 1), Metallic=1.0), 0.16, 0.3, 6)
    m.gold = rough(mat('w.gold', Base_Color=(0.94, 0.62, 0.27, 1), Metallic=1.0), 0.1, 0.26, 6)
    m.silvered = painted(rough(mat('w.silvered', Base_Color=(0.85, 0.88, 0.92, 1), Metallic=1.0), 0.04, 0.14, 3))  # vacuum-plated, some of it under coloured lacquer
    m.lit = shining(painted(rough(mat('w.lit', Base_Color=(0.85, 0.88, 0.92, 1), Metallic=1.0), 0.05, 0.16, 3)))
    m.plate = scuffed(rough(bump(mat('w.plating', Base_Color=(0.86, 0.88, 0.9, 1), Metallic=1.0), 2.2, 0.05, 0.02), 0.06, 0.18, 4), much=0.14)
    m.frosted = rough(bump(mat('w.frosted', Base_Color=(0.16, 0.34, 0.55, 1), Metallic=1.0), 22, 0.8, 0.03, 1), 0.3, 0.45, 5)
    m.pale = scuffed(rough(bump(mat('w.pale', Base_Color=(0.46, 0.58, 0.71, 1), Metallic=1.0), 5, 0.3, 0.02, 4, (0.25, 1.6, 1)), 0.16, 0.36, 2.5), much=0.12)  # plating dulled and washed with grey-blue: under the hall's lamps bright chrome is a white stripe
    m.grain = rough(bump(mat('w.grain', Base_Color=(0.02, 0.035, 0.075, 1), Metallic=0.6), 22, 0.9, 0.03, 1), 0.25, 0.4, 5)  # leather grain between plated lines
    m.black = rough(bump(mat('w.black', Base_Color=(0.013, 0.014, 0.017, 1)), 34, 0.22, 0.004), 0.38, 0.6, 4)
    m.navy = rough(bump(mat('w.navy', Base_Color=(0.012, 0.02, 0.05, 1)), 34, 0.15, 0.004), 0.22, 0.4, 3)
    m.milk = mat('w.milk', Base_Color=(0.8, 0.82, 0.82, 1), Roughness=0.4, Subsurface_Weight=0.3)
    m.frosty = clear('w.frosty', (0.93, 0.975, 1, 1), 1.46, 0.16, 0.3)
    m.wires = [mat(f'w.wire{i}', Base_Color=(*c, 1), Roughness=0.45) for i, c in enumerate(((0.5, 0.02, 0.02), (0.75, 0.72, 0.68), (0.02, 0.02, 0.03), (0.02, 0.09, 0.4)))]
    m.door = rough(mat('w.door', Base_Color=(0.8, 0.83, 0.87, 1), Metallic=1.0), 0.12, 0.3, 4)
    m.pcb = rough(mat('w.pcb', Base_Color=(0.66, 0.7, 0.7, 1)), 0.35, 0.55, 3)
    m.rubber = bump(mat('w.rubber', Base_Color=(0.02, 0.02, 0.022, 1), Roughness=0.7), 40, 0.3, 0.004)
    return m

TINT = {'board': (0.06, 0.36, 1.0), 'crystal': (1, 0.9, 0.8), 'mouths': (1, 0.9, 0.8)}
def light(group, power):
    """the material of a lamp: white, but for a trial"""
    key = f'w.lamp.{group}.{power}'
    c = TINT.get(group, (1, 1, 1)) if TRY else (1, 1, 1)
    return bpy.data.materials.get(key) or glow(key, c, power)

def pan(x, y, z, m, r=3.0, up=1.1, washer=True):
    """a zinc screw with a low head and a true cross recess, never turned the same way"""
    up = min(up, 0.36 * r); w = r * 0.15; q = r * 0.58; a = random.random() * 3; c, s = math.cos(a), math.sin(a)
    cross = [(w, q), (w, w), (q, w), (q, -w), (w, -w), (w, -q), (-w, -q), (-w, -w), (-q, -w), (-q, w), (-w, w), (-w, q)]
    ring = [(r * math.cos(math.pi * i / 16), r * math.sin(math.pi * i / 16)) for i in range(32)]
    put = lambda P: [(x + u * c - v * s, y + u * s + v * c) for u, v in P]
    plate('screw', put(ring), z, z + up, m.zinc, 0.3 * up + 0.12, holes=[put(cross)], res=2)
    lathe('screw.floor', [(r * 0.8, z + 0.02), (r * 0.6, z + up * 0.3), (0.001, z + up * 0.12)], m.steel, (x, y, 0), 24)
    if washer: lathe('washer', [(r * 1.16, z - 0.35), (r * 1.18, z - 0.05), (r * 1.1, z + 0.06), (r * 0.6, z + 0.06)], m.zinc, (x, y, 0), 40)

# ------------------------------------------------------------------------------------------------ the structure in the middle
# its outer edge from the right end of the stage over the top to the warp, and on to the stage's left end
OUTER = [(128, -32), (150, -22), (150, 84), (118, 138), (64, 164), (0, 172), (-64, 164), (-118, 138), (-150, 84), (-150, 62)]
CROWN = [(136.2, -28.27), *OUTER[1:]]  # it stops short of the stage's end wall, which the balls touch
FLOOR = [(-128, -32), (-90, -42), (-46, -49), (-29, -51.5), (-8.5, -52.5), (8.5, -52.5), (29, -51.5), (46, -49), (90, -42), (128, -32)]
def floor_at(x):
    for (a, p), (b, q) in zip(FLOOR, FLOOR[1:]):
        if a <= x <= b: return p + (q - p) * (x - a) / (b - a)
    return -32

def along(line, step, d=0.0, start=0.0):
    """points at even steps along a line, d to its left, with the direction there"""
    q = offset(line, d); out = []; s = start
    for a, b in zip(q, q[1:]):
        k = math.hypot(b[0] - a[0], b[1] - a[1]); u = ((b[0] - a[0]) / k, (b[1] - a[1]) / k)
        while s <= k: out.append((a[0] + u[0] * s, a[1] + u[1] * s, math.atan2(u[1], u[0]), len(out))); s += step
        s -= k
    return out

def centre(m):
    # the flange on the board, 1.7 mm, with ears for the screws
    sweep('flange', OUTER, [(-5.2, 0.12), (-5.2, 1.0), (-4.5, 1.7), (0.4, 1.7), (0.4, 0.12)], m.resin, r=6, fillet=0.25)
    # the outer wall, a groove, a broad slope over lenses, a bead, and the fall to the window: a shell of 1.6 mm
    top = [(-0.75, 0.2), (-0.62, 17.2), (0.2, 18.2), (1.7, 18.2), (2.2, 17.5), (2.6, 13.4), (3.3, 13.3), (8.4, 10.9), (8.9, 12.2), (9.9, 12.4), (10.5, 11.8), (11.6, 6.5), (14.4, 3.2), (14.7, 0.4)]
    under = [(13.2, 0.4), (12.9, 2.2), (10.2, 5.4), (9.3, 9.0), (3.2, 11.7), (1.0, 11.9), (0.8, 0.2)]
    sweep('crown', CROWN, top + under, m.resin, r=6, fillet=0.4)
    lenses('crown.lens', CROWN, 1.8, 9.2, 8.6, 6.3, 2.3, m)
    for x, y, a, i in along(CROWN, 12.5, 5.4, 4): led(x, y, 1.0, a, m, power=34 if i % 2 else 20)
    plate('crown.board', offset(CROWN, 1.6) + offset(CROWN, 9.4)[::-1], 0.25, 1.0, m.pcb, 0.15)
    # a graduation like a compass bowl's on the slope, every fifth stroke long; screws' heads and rivets on the inner step
    for x, y, a, i in along(CROWN, 3.1, 5.9, 2):
        long = i % 5 == 0; w = 1.9 if long else 0.95
        o = box('tick', -0.27, 0.27, -w, w, -0.5, 0.55, m.resin, 0.16); o.location = (x * K, y * K, 12.05 * K); o.rotation_mode = 'ZYX'; o.rotation_euler = (-0.44, 0, a)
    # a plated band falls from the bead to the ice, in five lengths that butt with a gap
    i = [k for k, p in enumerate(OUTER) if p[1] > 100]; mid = lambda a, b, t: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    cuts = [[(137.4, -27.73), OUTER[1], mid(OUTER[1], OUTER[2], 0.62)], [mid(OUTER[1], OUTER[2], 0.624), OUTER[2], OUTER[3], mid(OUTER[3], OUTER[4], 0.6)], [mid(OUTER[3], OUTER[4], 0.61), *OUTER[4:7], mid(OUTER[6], OUTER[7], 0.4)], [mid(OUTER[6], OUTER[7], 0.41), OUTER[7], *OUTER[8:]]]
    for q in cuts:
        sweep('trim', q, [(10.6, 11.4), (10.9, 12.9), (11.6, 13.1), (12.1, 12.4), (12.5, 9.4), (13.1, 8.9), (15.6, 6.2), (16.0, 5.4), (15.9, 4.2), (14.8, 4.0), (12.0, 7.4), (11.0, 10.8)], m.plate, r=6, fillet=0.3)
        for x, y, a, i in even(offset(q, 14.4), 4.6, 6)[1:-1]: lathe('bead', [(0.9, -0.9), (0.9, 0.3), (0.62, 0.72), (0.001, 0.9)], m.plate, (x, y, 7.5), 14)
    for x, y, a, i in along(CROWN, 27, 9.4, 13):
        lathe('port', [(2.6, -2), (2.6, 0.9), (2.35, 1.3), (1.9, 1.3), (1.6, 1.0), (1.5, -0.6), (0.001, -0.7)], m.resin, (x, y, 12.1), 32)
    # its lower end is closed by a wall of its own
    sweep('crown.end', [(135.1, -28.77), (136.8, -28.0)], [(-0.75, 0.2), (-0.6, 18.4), (2.3, 18.4), (3.2, 14.2), (12.4, 13.9), (13.6, 10.2), (16.4, 7.4), (16.4, 0.2)], m.resin, r=0.1, fillet=0.5)
    # joints at its corners, silver over the lenses, each with a screw
    for (x0, y0), (x, y), (x1, y1) in zip(OUTER, OUTER[1:], OUTER[2:]):
        if y < -10: continue
        a, b = math.atan2(y - y0, x - x0), math.atan2(y1 - y, x1 - x); mid = (a + b) / 2; t = (b - a) / 2
        with placed(x, y, mid):
            n = lambda u, d: (u - math.tan(t) * d * (1 if u > 0 else -1), d)
            ring = [n(-5.4, 2.7), n(5.4, 2.7), n(6.6, 6), n(4.6, 10.2), n(-4.6, 10.2), n(-6.6, 6)]
            plate('joint', ring, 11.4, 14.3, m.satin, 0.55, corner=1.4); plate('joint.top', offset(ring, 1.2, True), 14.2, 14.9, m.navy, 0.25, corner=1.0)
            pan(0, 6.2, 14.9, m, 2.0, 0.8)
    # what holds it: screws through the ears, pins beside them, marks of the ejector pins
    ears = [(-137.5, 124, 0.9), (-92, 156.5, 0.6), (92, 156.5, -0.6), (139, 124, -0.9), (155.5, 30, 0)]
    for x, y, a in ears:
        lathe('ear', [(5.2, 0.1), (5.2, 1.0), (4.6, 1.75), (3.6, 1.8), (1.4, 1.8)], m.resin, (x, y, 0), 40); pan(x, y, 1.8, m, 2.7)

    # the warp's way down: a tube of clear resin on the inside of the left edge
    inner = [(-150, 62), (-134, 56), (-134, 8), (-116, -20)]; outer = [(-150, 40), (-150, 2), (-128, -32)]
    wall = [(-0.75, 0.2), (-0.7, 18.2), (0.7, 18.2), (0.75, 0.2)]
    sweep('warp.in', inner, wall, m.resin, r=5, fillet=0.35); sweep('warp.out', outer, wall, m.resin, r=5, fillet=0.35)
    sweep('warp.flange', outer, [(-0.6, 0.12), (-0.6, 1.7), (-4.6, 1.6), (-5.2, 1.0), (-5.2, 0.12)], m.resin, r=6, fillet=0.2)
    for y in range(4, 38, 5): box('warp.rib', -154, -150.9, y - 0.4, y + 0.4, 1.7, 9 - (y % 3), m.resin, 0.25)
    lathe('warp.ear', [(4.6, 0.1), (4.6, 1.2), (4.0, 1.8), (1.3, 1.8)], m.resin, (-154.5, -3, 0), 36); pan(-154.5, -3, 1.8, m, 2.5)
    back = [(-150, 61), (-134, 55), (-134, 8), (-117, -19), (-128, -31), (-149.5, 1.5), (-149.5, 40)]
    plate('warp.back', back, 0.1, 0.9, m.thin, 0.2, corner=2)
    # its mouth: a lip above and below, turned outwards, on ribs
    sweep('warp.lip.up', [(-157, 64.4), (-150, 62), (-146, 60.5)], [(0.75, 0.3), (0.75, 18.2), (2.4, 18.2), (2.8, 17.4), (1.7, 16.4), (1.6, 0.3)], m.resin, r=3, fillet=0.3)
    plate('warp.cheek', [(-150.4, 64), (-150.4, 80), (-146, 83), (-139, 74), (-135.6, 58.6)], 0.3, 1.9, m.resin, 0.5, corner=2)
    for i in range(4): y = 66 + i * 4.2; box('warp.rung', -147.8, -139.5 + i * 0.6, y - 0.4, y + 0.4, 1.8, 6.5, m.resin, 0.25)
    lathe('warp.eye', [(3.4, 1.8), (3.3, 3.4), (2.8, 3.8), (1.6, 3.8), (1.4, 2)], m.resin, (-143.8, 61.8, 0), 32)
    # fins on its back that slow the ball, as in every warp
    for i in range(9): y = 50 - i * 5.2; box('warp.fin', -148.6, -135.4, y - 0.35, y + 0.35, 0.8, 1.35, m.resin, 0.25)

def cover_warp(m):
    """before the balls"""
    ring = [(-152.5, 63.2), (-133, 57), (-133, 7.6), (-115, -20), (-121.5, -25.5), (-127.5, -33.6), (-151.4, 1.6), (-152.5, 39)]
    plate('warp.cover', ring, 19.2, 21.0, m.thin, 0.6, corner=3)
    sweep('warp.lip', offset(ring, -1.4, True), [(-0.8, 20.8), (-0.6, 21.9), (0.6, 21.9), (0.8, 20.8)], m.resin, closed=True, r=4, fillet=0.35)
    # moulded chevrons show the way
    for i in range(3):
        y = 34 - i * 6; p = [(-146.5, y + 3), (-142, y), (-137.5, y + 3)]
        sweep('warp.arrow', p, [(-0.7, 20.9), (-0.45, 21.7), (0.45, 21.7), (0.7, 20.9)], m.resin, r=1, fillet=0.2)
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
    # a ship's bow in the middle, where the ball falls: three folded plates of clear resin
    for i, (w, h, z) in enumerate(((7.4, 0, 23.6), (5.4, -2.2, 24.4), (3.4, -4.2, 25.0))):
        sweep('bow', [(-w, -48.4 + h), (0, -55.5 + h * 0.8), (w, -48.4 + h)], [(-0.9, 21.2), (-0.65, z), (0.5, z), (0.9, 21.2)], m.resin, r=0.8, fillet=0.35)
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

def mirrored(o):
    """the same shape for the other side"""
    me = o.data.copy(); me.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
    if o.type == 'MESH': me.flip_normals()
    q = bpy.data.objects.new(o.name, me); bpy.context.collection.objects.link(q); q.location = (-o.location.x, o.location.y, o.location.z); q['layer'] = o['layer']; return q

def wings(m):
    """plated reliefs under the stage's edge: spikes of ice swept outwards over a grained field, in a rim with barbs"""
    z = 21.1; g = random.Random(4)
    long = [(44.5, -57.2), (57, -55.8), (67, -56.8), (65, -53.8), (76, -51.6), (87.5, -51.4), (85, -48.4), (94, -45.4), (104.5, -44.0), (102, -41.2), (117, -33.2), (100, -35.6), (84, -39.0), (66, -42.4), (52, -44.0), (45, -44.4), (42.4, -50)]
    short = [(9.4, -59.4), (13, -59.4), (19.5, -56.8), (24, -57.0), (29.5, -58.6), (28.8, -55.6), (35, -52.4), (29.6, -49.8), (32, -45.4), (20, -45.6), (10.6, -45.8), (8.6, -50)]
    for ring, S, beads in ((long, [(45.6, -54.2, 65.6, -55.9, 2.2), (46, -50.6, 86, -50.6, 3.0), (47.5, -47.2, 103, -43.3, 3.0), (58, -44.2, 115, -34.2, 2.7), (70, -52, 80, -51.9, 0.8)], [(66 + i * 2.6, -47.9 + i * 0.5) for i in range(7)]),
                    (short, [(10.6, -57.4, 28.4, -57.0, 2.2), (10.2, -53.2, 33.8, -52.4, 2.8), (11, -48.6, 30.8, -46.6, 2.4)], [(20 + i * 2.4, -49.9 + i * 0.12) for i in range(4)])):
        made = [plate('wing.field', ring, z - 0.2, z + 0.6, m.frosted, 0.2, corner=0.5), *[icicle('wing.ice', x, y, math.atan2(q - y, p - x), math.hypot(p - x, q - y), w * 0.9, z + 0.4, w * 0.8 + 0.3, m.pale, g, 0.12) for x, y, p, q, w in S],
                sweep('wing.rim', ring, [(-0.35, z - 0.3), (-0.32, z + 1.6), (-0.05, z + 2.1), (0.3, z + 2.1), (0.7, z + 1.5), (0.8, z + 0.6), (0.8, z - 0.3)], m.plate, closed=True, r=0.7, fillet=0.2, n=3)]
        made += [lathe('bead', [(0.75, 0), (0.72, 0.35), (0.45, 0.72), (0.001, 0.85)], m.plate, (x, y, z + 0.5), 14) for x, y in beads]
        for o in made: mirrored(o)

def ice(m):
    """broken ice round the window, moulded in one piece, over boards with lamps"""
    X, Y = grid(-140, 146, -52, 166, 0.7); low = -33.0; F = Field(X, Y, low)
    edge = [(130, -22), (143.6, -15), (143.6, 81), (110.8, 132), (61, 155.4), (0, 163.2), (-61, 155.4), (-110.8, 132), (-131.6, 99), (-131.6, 8), (-115, -19), (-118, -30)]
    floor = [(x, floor_at(x) + 1.5 + 0.004 * abs(x)) for x in np.linspace(-118, 128, 24)]
    region = edge + floor
    inside = distance(X, Y, region)
    S = []
    rim = edge[:-1]
    rows = [(6.5, 3.0, (9, 20), (3.4, 6.2)), (4.4, 0.0, (4, 10), (2.6, 4.6)), (5.2, -2.5, (6, 11), (3, 5)), (12, 4.0, (18, 32), (3.6, 6.0))]
    for step, into, long, wide in rows:
        for x, y, a, i in along(rim, step, into, random.uniform(0, 3)):
            top = max(0, min(1, (y - 118) / 22)); over = abs(x) < 122 and y > 122   # the mechanism passes before the ice there
            z0 = -23.5 if over else random.uniform(-6, 3.5); z1 = z0 - random.uniform(4, 15)
            L = random.uniform(*long) * (0.62 if abs(x) > 100 and y < 105 else 1.0) * (0.8 if over else 1)
            S.append((x + random.uniform(-1, 1), y + random.uniform(-1, 1), a + math.pi / 2 + random.gauss(0, 0.34) + (0.25 if x > 0 else -0.25) * top, L, random.uniform(*wide), z0, z1))
    for x in np.arange(-116, 128, 4.6):
        k = abs(x) / 128
        S.append((x + random.uniform(-1.5, 1.5), floor_at(x) - 1, math.pi / 2 + random.gauss(0, 0.38), random.choice((6, 8, 10, 13, 16)) * random.uniform(0.85, 1.15) + 8 * k ** 4, random.uniform(3.0, 6.0), random.uniform(-19, -8), random.uniform(-27, -20)))
    random.shuffle(S); shards(F, S)
    foot = distance(X, Y, offset(OUTER, 15.0) + [(-133, 0), (0, -80), (128, -40)])
    F.clip(np.minimum(low + inside * 5, np.where(foot < 0.4, -0.7 + np.minimum(0, foot) * 0.3, 99)))
    cut('ice', rooted(F, inside < 2.5), m.ice, 2.4, 14)
    # white boards with lamps behind it
    pts = along(rim, 8.3, 6.0, 4)
    for x, y, a, i in pts:
        led(x, y, -38.2, a + random.uniform(-0.05, 0.05), m, s=0.75)
    ring = offset(rim, -14); plate('ice.board', ring + offset(rim, 6)[::-1], -40.4, -39.0, m.pcb, 0.2)
    lenses('reveal', rim, 0.5, -10.5, -33.8, -34.6, 2.2, m)
    for x, y, a, i in along(rim, 11, -5.5, 6): led(x, y, -38.6, a, m, power=22)
    # the wall of the hole in the board, with fine flutes that carry the light
    sweep('reveal.wall', rim, [(-1.0, -10.3), (-2.6, -33), (-1.4, -33), (0.2, -10.3)], m.lens, r=2, fillet=0.2)
    for x in range(-108, 121, 12): led(x + random.uniform(-2, 2), floor_at(x) + 4.6, -38.2, 0.1, m, s=0.7)
    plate('ice.board', [(-118, -34), (-90, -43), (-46, -50), (46, -50), (90, -43), (124, -34), (124, -27), (90, -36), (46, -43), (-46, -43), (-90, -36), (-118, -27)], -40.4, -39.0, m.pcb, 0.2)

def even(line, step, r=12):
    """points at even steps along a line whose corners are rounded, with the direction there turning evenly"""
    q = rounded(line, r, False, 10); s = [0]
    for a, b in zip(q, q[1:]): s.append(s[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    n = int(s[-1] / step); t = np.linspace(0, s[-1], n + 1); x = np.interp(t, s, [p[0] for p in q]); y = np.interp(t, s, [p[1] for p in q]); dx, dy = np.gradient(x), np.gradient(y)
    return [(x[i], y[i], math.atan2(dy[i], dx[i]), i) for i in range(n + 1)]

def lenses(name, line, d0, d1, z0, z1, pitch, m, r=6):
    """a strip of little pyramids under the resin, that breaks the lamps up"""
    n = max(2, round(abs(d1 - d0) / pitch * 2)); L = even(offset(line, (d0 + d1) / 2), pitch / 2); rows = []
    for j in range(n + 1):
        d = d0 + (d1 - d0) * j / n; e = d - (d0 + d1) / 2
        rows.append([(x - math.sin(a) * e, y + math.cos(a) * e, z0 + (z1 - z0) * j / n + (0.75 if (i + j) % 2 else -0.2) * (1 if (i % 2 or j % 2) else 1)) for x, y, a, i in L])
    c = len(L); vs = [v for q in rows for v in q]; vs += [(x, y, z - 1.6) for x, y, z in vs]; fs = []; N = (n + 1) * c
    for j in range(n):
        for i in range(c - 1):
            a, b, d, e = j * c + i, j * c + i + 1, (j + 1) * c + i + 1, (j + 1) * c + i
            fs += ([(a, b, d), (a, d, e)] if (i + j) % 2 else [(a, b, e), (b, d, e)])
    k = len(fs); fs.append(tuple(range(N, N + c)) + tuple(reversed(range(N + n * c, N + n * c + c))))
    rim = [i for i in range(c)] + [j * c + c - 1 for j in range(1, n + 1)] + [n * c + i for i in reversed(range(c - 1))] + [j * c for j in reversed(range(1, n))]
    fs = fs[:k]
    for j in range(n):
        for i in range(c - 1): a, b, d, e = (N + v for v in (j * c + i, j * c + i + 1, (j + 1) * c + i + 1, (j + 1) * c + i)); fs.append((e, d, b, a))
    fs += [(a, N + a, N + b, b) for a, b in zip(rim, rim[1:] + rim[:1])]
    return fix(mesh(name, vs, fs, m.lens, 5))

def led(x, y, z, a, m, group='board', power=26, s=1.0):
    for q, w, h, z0, z1 in ((m.milk, 1.75, 1.4, 0, 0.9), (light(group, power), 1.2, 1.0, 0.9, 0.98)):
        o = box('led', -w * s, w * s, -h * s, h * s, z0, z1, q, 0.15 if z0 == 0 else 0); o.location = (x * K, y * K, (z + (z0 + z1) / 2) * K); o.rotation_euler = (0, 0, a)
        if z0: lamp(o, group)

def screen(m):
    """the display: a picture that shines through a dull pane, in a black tray with rounded corners"""
    x0, x1, y0, y1, z = (LCD[k] for k in ('x0', 'x1', 'y0', 'y1', 'z')); z += 6
    q = mat('w.lcd', Base_Color=(0.006, 0.006, 0.008, 1), Roughness=0.23, Emission_Strength=1.55)
    n = q.node_tree.nodes; l = q.node_tree.links; f = ROOT + '/out/blend/lcd.png'
    if os.path.exists(f): t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); t.extension = 'EXTEND'; l.new(t.outputs['Color'], n['Principled BSDF'].inputs['Emission Color'])
    lamp(decal('LCD', x0, x1, y0, y1, z, q), 'lcd').name = 'LCD'
    w = [(x0 + 3, y0 + 3), (x1 - 3, y0 + 3), (x1 - 3, y1 - 3), (x0 + 3, y1 - 3)]
    sweep('lcd.bezel', w, [(0, z + 0.4), (0, z + 1.6), (-1.6, z + 3.4), (-4.6, z + 3.4), (-4.6, z + 0.4)], m.black, closed=True, r=7, fillet=0.3)
    sweep('lcd.line', w, [(-2.4, z + 3.2), (-2.4, z + 4.0), (-3.5, z + 4.0), (-3.5, z + 3.2)], m.satin, closed=True, r=7.5, fillet=0.2)

# ------------------------------------------------------------------------------------------------ the crystal and what moves it
HEART = (0, 142)
ARMS = [(90, 16, 9, 1, 0), (24, 44, 12.5, 3, 0), (-9, 85, 15.5, 5, 1.3), (-45, 58, 14.5, 4, 0), (-90, 46, 14, 3, 1.3)]  # direction, length, half width, teeth, height
BETWEEN = [(58, 24, 6.5, 2), (8, 50, 7.5, 3), (-27, 58, 8.5, 3), (-67, 42, 8, 3)]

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
    mesh and its ridges; `sides` of one make the half of an arm that is parted down the middle"""
    c, s = math.cos(a), math.sin(a); vs = []; fs = []; ridges = []; Z = lambda u: high * (1 - 0.62 * (u / L) ** 1.3); wide = lambda u: W * math.sin(math.pi * min(1, 0.1 + 0.9 * (u / L) ** 0.8)) ** 0.75
    def V(u, v, h): u = L * (u / L * grow if u else 0); v *= grow; v += gap * (sides[0] if len(sides) == 1 else 0); vs.append((at[0] + u * c - v * s, at[1] + u * s + v * c, z + h)); return len(vs) - 1
    U = [L * (0.93 * i / teeth) ** 0.92 * (1 + (g.uniform(-0.05, 0.05) if 0 < i < teeth else 0)) for i in range(teeth)] + [L]
    S = [V(u, 0, Z(u)) for u in U]; B = [V(u, 0, 0) for u in U]; line = [vs[q] for q in S]; ridges.append(line)
    for sd in sides:
        N, T, M = [], [], []
        for i in range(teeth):
            d = U[i + 1] - U[i]; un = U[i] + 0.1 * d; ut = min(U[i] + d * g.uniform(1.02, 1.16), 0.96 * L); vt = max(1.6, wide(U[i] + 0.55 * d) * g.uniform(0.92, 1.08)) * (1 if i < teeth - 1 else 0.62)
            if i == teeth - 1: ut = U[i] + 0.5 * d
            N.append((un, max(1.1, wide(un) * 0.46), high * rim * 0.75)); T.append((ut, vt, high * rim)); k = g.uniform(0.4, 0.5); M.append((U[i] * 0.62 + ut * 0.38, vt * k, Z(U[i] + 0.4 * d) * g.uniform(0.66, 0.78)))
        n = [V(u, sd * v, h) for u, v, h in N] + [S[-1]]; nb = [V(u, sd * v, 0) for u, v, h in N] + [B[-1]]; t = [V(u, sd * v, h) for u, v, h in T]; tb = [V(u, sd * v, 0) for u, v, h in T]; q = [V(u, sd * v, h) for u, v, h in M]
        for i in range(teeth):
            fs += [(S[i], n[i], q[i]), (n[i], t[i], q[i]), (t[i], n[i + 1], q[i]), (S[i + 1], S[i], q[i])] + ([(n[i + 1], S[i + 1], q[i])] if i < teeth - 1 else [])
            fs += [(nb[i], tb[i], t[i], n[i]), (tb[i], nb[i + 1], n[i + 1], t[i])]; fs += [(B[i], nb[i], tb[i]), (B[i], tb[i], nb[i + 1])] + ([(B[i], nb[i + 1], B[i + 1])] if i < teeth - 1 else [])
            base = vs[S[i]]; ridges.append([base, vs[q[i]], vs[t[i]]])
        fs.append((B[0], S[0], n[0], nb[0]))
    if len(sides) == 1: fs += [(B[i], B[i + 1], S[i + 1], S[i]) for i in range(teeth)]
    o = fix(mesh(name, vs, fs, m, 6))
    return (bevel(o, soft_, 2, 7) if soft_ else o), ridges

def heart(co):
    """0 at the tips to 1 in the lantern"""
    return np.clip(1.35 - np.hypot(co[0] - HEART[0], co[1] - HEART[1]) / 30, 0, 1)[:, None]

def broken(x, y, size, seed, lo, hi):
    """a brightness for each of many cells, as facets seen through facets have"""
    g = np.random.default_rng(seed); w, h = x.max() - x.min() + 1, y.max() - y.min() + 1; n = max(4, int(w * h / size ** 2)); a = g.uniform(x.min(), x.max(), n); b = g.uniform(y.min(), y.max(), n); v = g.uniform(lo, hi, n)
    tilt = g.normal(0, 0.05, (n, 2)); out = np.empty(len(x))
    for i in range(0, len(x), 4000):
        dx, dy = x[i:i + 4000, None] - a, y[i:i + 4000, None] - b; k = np.argmin(abs(dx) + abs(dy) + 0.5 * abs(dx + dy), 1); r = np.arange(len(k)); out[i:i + 4000] = v[k] + tilt[k, 0] * dx[r, k] + tilt[k, 1] * dy[r, k]
    return np.clip(out, 0.1, 2)[:, None]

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
    """two halves of a great snowflake, each on a carriage: arms of clear resin, under them silvered facets washed with amber
    lacquer towards the heart, and flat light pipes between the two"""
    for k in (1, -1):
        g = random.Random(3301 if k > 0 else 6607); before = set(bpy.data.objects)
        def silver(x, y, z):
            f = np.clip(heart((x, y)) * 1.2 - 0.1, 0, 1); b = np.clip(np.hypot(x - HEART[0], y - HEART[1]) / 46 - 0.35, 0, 1)[:, None]
            return (np.array([0.82, 0.88, 0.93]) * (1 - b) + np.array([0.38, 0.66, 0.92]) * b) * (1 - f) + np.array([0.98, 0.38, 0.04]) * f
        for ang, L, W, teeth, up in ARMS:
            upright = abs(ang) == 90; a = math.radians(ang if k > 0 or upright else 180 - ang); sides = ((-k if ang > 0 else k),) if upright else (1, -1); z = 11.2 + up; gap = 0.22 if upright else 0
            leaf('arm', HEART, a, L, W, teeth, z, 7.2, m.ice, sides, 1.0, 0.3, g, gap=gap)
            o, ridges = leaf('silver', HEART, a, L, W, teeth, z - 3.6, 2.7, m.silvered, sides, 0.9, 0.12, g, gap=gap + 0.2); paint(o, silver)
            for i, r in enumerate(ridges): pipe('pipe', [(x + (0.5 * k if upright and i == 0 else 0), y, q + 0.35) for x, y, q in r], 0.5 if i == 0 else 0.32, m, 'crystal', 3.4)
        # smaller, frosted, between the arms and behind them
        for ang, L, W, teeth in BETWEEN: leaf('twig', HEART, math.radians(ang if k > 0 else 180 - ang), L, W, teeth, 4.6, 3.4, m.frosty, (1, -1), 1.0, 0.25, g)
        # the lantern in the middle: a cut amber stone over a gilded cup
        if k > 0:
            n = 12; R = [(8.7, 17.0, 0), (9.0, 17.3, 0), (9.0, 18.4, 0), (7.4, 20.8, 0.5), (5.0, 22.3, 0)]; vs = []; c = len(R)
            for r, z, t in R:
                for i in range(n): b = 2 * math.pi * (i + t) / n + math.pi / 12; vs.append((r * math.cos(b), HEART[1] + r * math.sin(b), z))
            fs = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(2) for i in range(n)]
            for i in range(n): p, q = 2 * n + i, 2 * n + (i + 1) % n; u, v = 3 * n + i, 3 * n + (i + 1) % n; w, x = 4 * n + i, 4 * n + (i + 1) % n; fs += [(p, q, u), (q, v, u), (u, x, w), (u, v, x)]
            fs += [tuple(reversed(range(n))), tuple(range(4 * n, 5 * n))]; bevel(fix(mesh('stone', vs, fs, m.amber, 6)), 0.2, 2, 8)
            cup = [(r, z) for r, z in ((8.6, 16.6), (8.4, 16.0), (4.6, 13.2), (2.2, 12.9), (0.001, 12.9))]; lathe('stone.cup', cup, m.gold, (0, HEART[1], 0), 16, smooth=False)
            sheet('glow', [(4.4 * math.cos(i * math.pi / 12), HEART[1] + 4.4 * math.sin(i * math.pi / 12)) for i in range(24)], 13.2, m, 'crystal', [(0, HEART[1], 1.2)], (1.0, 0.55, 0.22), 9, 2.4, 0.3, 0.4)
            for n, a, b, t in ((4, 2.6, 0.7, math.pi / 4), (4, 4.6, 0.8, 0)):
                ring = [((a if i % 2 == 0 else b) * math.sin(math.pi * i / n + t), (a if i % 2 == 0 else b) * math.cos(math.pi * i / n + t)) for i in range(2 * n)]
                vs = [(x, HEART[1] + y, 22.32) for x, y in ring] + [(0, HEART[1], 23.2 if a > 3 else 22.8), (0, HEART[1], 22.3)]; fs = [(i, (i + 1) % (2 * n), 2 * n) for i in range(2 * n)] + [((i + 1) % (2 * n), i, 2 * n + 1) for i in range(2 * n)]
                mesh('star', vs, fs, m.gold, 5)
            lathe('stone.ring', [(8.8, 12.5), (10.2, 12.8), (10.6, 18.0), (10.3, 19.2), (9.8, 19.6), (9.3, 19.3), (9.15, 18.2), (9.15, 16.4)], m.satin, (0, HEART[1], 0), 48)
            for i in range(12): b = math.pi * (i + 0.5) / 6; lathe('claw', [(0.75, 18.4), (0.7, 19.7), (0.45, 20.0), (0.001, 20.1)], m.gold, (9.75 * math.cos(b), HEART[1] + 9.75 * math.sin(b), 0), 12)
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
        plate('rail.plate', [(k * 26, 135), (k * 112, 135), (k * 112, 157.5), (k * 26, 157.5)], -26, -24.6, m.navy, 0.4, corner=3, holes=[[(k * a, 143.4), (k * (a + 15), 143.4), (k * (a + 15), 149.8), (k * a, 149.8)] for a in (66, 85)])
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
        q = painted(rough(mat(name, Base_Color=(*tone, 1), Metallic=1.0), 0.07, 0.2, 5)); n = q.node_tree.nodes; l = q.node_tree.links
        # paint fills the hollows: where the attribute is dark it is lacquer, not metal
        a = next(x for x in n if x.type == 'VERTEX_COLOR'); r = n.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = 0.35; r.inputs['From Max'].default_value = 0.5
        l.new(a.outputs['Alpha'], r.inputs[0]); l.new(r.outputs[0], n['Principled BSDF'].inputs['Metallic'])
    return q

def emblem(name, ring, at, m, kind, z, tone, lacquer, res=0.27):
    """a plated relief: a compass's rose, a snow crystal or a letter, with lacquer in its hollows"""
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
    o.data.color_attributes.new('paint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.column_stack([c, metal]).ravel()); return o

GOLD = (0.95, 0.66, 0.3); SILVER = (0.84, 0.86, 0.89)

def cup(m, x, y, half, deep, start):
    """a pocket of clear resin on a plate screwed to the board, with a shield before it"""
    k = 1.0 if start else 0.86; w = half + 13 * k; X = lambda pts: [(x + a, y + b) for a, b in pts]
    # the plate on the board: an arch over the mouth, two ears
    ring = [(-w - 4.6, -8), (-w - 2.5, -13.5), (-half - 2.6, -deep - 4), (-5 * k, -31 * k), (5 * k, -31 * k), (half + 2.6, -deep - 4), (w + 2.5, -13.5), (w + 4.6, -8), (w + 1.5, -1.5), (half + 4, 4.6), (half - 1, 7.0), (-half + 1, 7.0), (-half - 4, 4.6), (-w - 1.5, -1.5)]
    way = [(-half + 0.6, 1.8), (-half + 1.6, -deep + 1.6), (half - 1.6, -deep + 1.6), (half - 0.6, 1.8), (half - 2.4, 4.4), (-half + 2.4, 4.4)]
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
        plate('cheek', X([(s * (half + 1.9), 1.6), (s * (half + 3.3), 0.4), (s * (half + 3.0), -deep + 2), (s * 5.2 * k, -29 * k), (s * 3.9 * k, -28.4 * k), (s * (half + 1.3), -deep + 2)]), 1.6, 17.8, m.resin, 0.5, corner=1)
        for b in (-6.5, -13): box('cup.rib', *sorted((x + s * (half + 3.0), x + s * (half + 5.8))), y + b - 0.45, y + b + 0.45, 1.8, 8.5, m.resin, 0.25)
    box('cup.floor', x - half + 1.6, x + half - 1.6, y - deep + 0.8, y - deep + 1.6, 0.4, 17, m.resin, 0.25)

def shield(m, x, y, half, deep, start):
    """before the pocket: a thick frame of clear resin, a plated relief set in it, a lamp behind"""
    k = 1.0 if start else 0.86; X = lambda pts, g=0: [(x + a, y + b) for a, b in pts]
    if start: ring = [(-13.4, -1.6), (-12.0, -16.5), (-5.2, -32), (5.2, -32), (12.0, -16.5), (13.4, -1.6), (7.6, -4.2), (-7.6, -4.2)]
    else: ring = [(-11.0, -3.6), (-11.4, -13), (-6.2, -23.5), (6.2, -23.5), (11.4, -13), (11.0, -3.6), (5.4, -1.8), (-5.4, -1.8)]
    ring = X(ring); area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])); ring = ring if area > 0 else ring[::-1]
    z = 17.9
    # the frame: cut at 45 degrees outside, a step inside that the relief lies in
    sweep('shield', ring, [(0.3, z), (-0.5, z + 1.0), (-0.3, z + 3.2), (1.5, z + 5.0), (2.4, z + 5.0), (2.9, z + 4.4), (3.0, z + 2.2), (2.2, z + 1.8), (2.1, z)], m.resin, closed=True, r=1.8, fillet=0.35)
    inner = offset(ring, 2.5, True); c = (x, y - (17.2 if start else 12.6))
    emblem('rose' if start else 'snow', soft(inner, 1.2), c, m, 'rose' if start else 'snow', z + 1.6, GOLD if start else SILVER, (0.09, 0.012, 0.004) if start else (0.01, 0.05, 0.16))
    if start:
        # a cut stone the colour of a lantern in the middle of the rose, lit from behind
        gem = lathe('gem', [(2.9, 0), (2.9, 0.9), (1.9, 2.3), (0.001, 2.45)], m.amber, (c[0], c[1], z + 3.1), 8, smooth=False); bevel(gem, 0.12, 2, 10); led(c[0], c[1], z + 2.2, 0.4, m, 'mouths', 12, 0.9)
        lathe('claw', [(3.5, 0), (3.5, 1.1), (3.1, 1.4), (2.75, 1.2), (2.75, 0)], m.gold, (c[0], c[1], z + 3.0), 40)
    # amber edges glow round the relief: a lens strip behind the frame
    glass = m.amber if start else m.lens
    sweep('shield.lens', ring, [(2.0, z - 1.4), (2.0, z - 0.2), (0.9, z - 0.2), (0.9, z - 1.4)], glass, closed=True, r=1.6, fillet=0.2)
    sheet('shield.glow', ring, z - 2.6, m, 'mouths', [(a + (b - a) * 0.5, p + (q - p) * 0.5, 0.8) for (a, p), (b, q) in zip(ring, ring[1:] + ring[:1])], (0.42, 0.19, 0.055) if start else (0.2, 0.27, 0.36), 2.6 if start else 1.2, 1.9, 0.05)

def mouths(m):
    for q in B['mouths']:
        if q['id'] not in ('heso', 'side'): continue
        start = q['id'] == 'heso'; cup(m, (q['x0'] + q['x1']) / 2, q['y'] + 2, 9, 16 if start else 13, start)
def shields(m):
    for q in B['mouths']:
        if q['id'] in ('heso', 'side'): start = q['id'] == 'heso'; shield(m, (q['x0'] + q['x1']) / 2, q['y'] + 2, 9, 16 if start else 13, start)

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
    for q in B['walls']:
        if q.get('door') or q.get('rail') or q.get('flap'): continue
        key = (q['x0'], q['y0'], q['x1'], q['y1'])
        if key in ((213, 0, 202, -4), (171, -15, 166, -17), (210, -40, 186, -48), (126, -68, 116, -71), (106, -84, 101, -86), (62, -99.5, 58, -101)):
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

def fronts(m):
    """their fronts: thick clear resin with a plated frame, a bar of cut amber lenses, a name plate and screws"""
    for i, tall in TALL.items():
        x, y, a, h = door_of(i); z = 18.4
        with placed(x, y, a):
            ring = [(-h - 6.5, 2.0), (-h - 7.5, -0.5), (-h - 7.5, -tall + 2), (-h - 5.5, -tall - 1.5), (h + 5.5, -tall - 1.5), (h + 7.5, -tall + 2), (h + 7.5, -0.5), (h + 6.5, 2.0)]
            plate('front', ring, z, z + 2.0, m.thin, 0.5, corner=1.6)
            sweep('front.edge', ring, [(0.1, z + 1.9), (0.3, z + 3.9), (0.9, z + 4.4), (2.0, z + 4.4), (2.8, z + 3.4), (2.9, z + 1.9)], m.resin, closed=True, r=2.2, fillet=0.4)
            name = {'big': ('plate-big', 0.78), 'den': ('plate-den', 0.86)}.get(i); up = 5.4 if name else 0
            lo, hi = -tall + 2.4 + up, -3.4; mid = (lo + hi) / 2; b = h - 2.6
            if i == 'v':
                r2 = [(-9.5, lo), (9.5, lo), (9.5, hi), (-9.5, hi)]; emblem('v', soft(r2, 1.6), (0, mid), m, 'v', z + 2.0, GOLD, (0.05, 0.008, 0.004)); bars = [(-b, -11), (11, b)]
            elif i == 'big':
                bars = [(-b, -1.0), (1.0, b)]
            else: bars = [(-b, b)]
            if name:
                # its name, hot-stamped on a dark strip in a groove
                w = 13.5 if i == 'den' else 25; strip = [(-w, -tall + 1.9), (w, -tall + 1.9), (w, -tall + 6.4), (-w, -tall + 6.4)]
                plate('name.strip', strip, z + 1.9, z + 2.6, m.navy, 0.2, corner=0.8); sweep('name.rim', strip, [(0.0, z + 1.9), (0.0, z + 3.0), (0.5, z + 3.0), (0.6, z + 1.9)], m.satin, closed=True, r=0.8, fillet=0.12)
                try: import art; art.put(name[0], 0, -tall + 4.15, z + 2.66, 'silk', name[1])
                except Exception as e: print('AURORA no print', name, e)
            # between lamps and frame a grained plate in a plated rim, its corners cut
            p = h - 0.6; q = 3.2; face = [(-p, -tall + 0.6), (p, -tall + 0.6), (p, -1.4 - q), (p - q, -1.4), (-p + q, -1.4), (-p, -1.4 - q)]
            plate('bezel', face, z + 1.9, z + 2.3, m.grain, 0.15, corner=0.8, holes=[[(u0 + 0.5, lo + 0.5), (u1 - 0.5, lo + 0.5), (u1 - 0.5, hi - 0.5), (u0 + 0.5, hi - 0.5)] for u0, u1 in bars]); sweep('bezel.rim', face, [(-0.3, z + 1.8), (-0.25, z + 2.9), (0.05, z + 3.3), (0.45, z + 3.3), (0.8, z + 2.9), (0.9, z + 2.2)], m.plate, closed=True, r=1.0, fillet=0.18)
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
    sweep('bar.frame', ring, [(-0.2, z + 1.9), (-0.1, z + 3.6), (0.3, z + 4.1), (0.8, z + 4.1), (1.15, z + 3.6), (1.35, z + 1.9)], m.plate, closed=True, r=1.6, fillet=0.2)
    a0, a1, b0, b1 = u0 + 1.2, u1 - 1.2, lo + 1.2, hi - 1.2; nx, ny = max(2, round((a1 - a0) / 3.1)), max(2, round((b1 - b0) / 3.1)); vs = []; fs = []; w = nx + 1
    dome = lambda x, y: 1.5 * (1 - (2 * (x - a0) / (a1 - a0) - 1) ** 4) * (1 - (2 * (y - b0) / (b1 - b0) - 1) ** 2)
    for j in range(ny + 1):
        for i in range(nx + 1): x, y = a0 + (a1 - a0) * i / nx, b0 + (b1 - b0) * j / ny; vs.append((x, y, z + 2.5 + dome(x, y)))
    for j in range(ny):
        for i in range(nx):
            x, y = a0 + (a1 - a0) * (i + 0.5) / nx, b0 + (b1 - b0) * (j + 0.5) / ny; k = len(vs); vs.append((x, y, z + 3.35 + dome(x, y))); p = j * w + i; fs += [(p, p + 1, k), (p + 1, p + w + 1, k), (p + w + 1, p + w, k), (p + w, p, k)]
    rim = [i for i in range(w)] + [j * w + nx for j in range(1, ny + 1)] + [ny * w + i for i in reversed(range(nx))] + [j * w for j in reversed(range(1, ny))]; k = len(vs)
    vs += [(vs[i][0], vs[i][1], z + 1.0) for i in rim]; c = len(rim); fs += [(rim[i], k + i, k + (i + 1) % c, rim[(i + 1) % c]) for i in range(c)] + [tuple(k + i for i in reversed(range(c)))]
    fix(mesh('bar.lens', vs, fs, m.amber, 5))
    n = max(2, round((u1 - u0) / 7.5)); spots = [(u0 + (j + 0.5) * (u1 - u0) / n, (lo + hi) / 2, 1) for j in range(n)]
    sheet('bar.glow', [(u0 + 0.8, lo + 0.8), (u1 - 0.8, lo + 0.8), (u1 - 0.8, hi - 0.8), (u0 + 0.8, hi - 0.8)], z - 1.6, m, 'mouths', spots, (1, 0.6, 0.3), 1.25, 1.3, 0.03)
    box('bar.board', u0 + 0.3, u1 - 0.3, lo + 0.3, hi - 0.3, z - 4.4, z - 3.6, m.pcb, 0.1); box('bar.back', u0 + 0.1, u1 - 0.1, lo + 0.1, hi - 0.1, z - 5.2, z - 4.5, m.black, 0.2)

# ------------------------------------------------------------------------------------------------ the right-hand way
def gate(m):
    q = next(q for q in B['mouths'] if q['id'] == 'gate'); x0, x1, y = q['x0'] - 1, q['x1'] + 1, q['y']
    ring = [(x0 - 7, y - 11), (x1 + 7, y - 11), (x1 + 8, y + 2), (x1 + 4, y + 11), (x0 - 4, y + 11), (x0 - 8, y + 2)]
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
    emblem('snow', soft(offset(ring, 2.9, True), 1.5), (c, y - 0.8), m, 'snow', 19.4, SILVER, (0.01, 0.06, 0.18))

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
    for ring, posts, ways in ((a, [(147.4, 70, 18.4), (147.4, 0, 18.4), (206.2, 57, 15.6), (207.5, 11, 1.8)], [[(158, 84), (158, 50), (165, 38), (165, 6)], [(196, 84), (190, 62), (200, 42), (204, 14)]]), (c, [(134.5, -47, 1.8), (205.5, -29, 1.8)], [[(146, -40), (172, -33.5), (202, -23)], [(140, -53.5), (184, -39.5)]])):
        area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(ring, ring[1:] + ring[:1])); ring = ring if area > 0 else ring[::-1]
        plate('cover', ring, z, z + 1.8, m.thin, 0.5, corner=4)
        sweep('cover.edge', ring, [(0.15, z + 1.7), (0.3, z + 3.0), (0.8, z + 3.4), (1.6, z + 3.4), (2.1, z + 2.8), (2.3, z + 1.7)], m.resin, closed=True, r=4, fillet=0.35)
        for x, y, z0 in posts:
            lathe('cover.post', [(3.4, z0), (2.9, z - 0.1), (2.9, z + 0.1)], m.resin, (x, y, 0), 32); lathe('cover.seat', [(3.9, z + 1.6), (3.8, z + 3.0), (3.4, z + 3.4), (2.6, z + 3.4), (2.5, z + 2.0)], m.resin, (x, y, 0), 40); pan(x, y, z + 2.1, m, 2.3, 1.0, False)
        for w in ways: sweep('cover.rib', w, [(-0.8, z + 1.7), (-0.55, z + 2.7), (0.55, z + 2.7), (0.8, z + 1.7)], m.resin, r=5, fillet=0.3)
    # moulded arrows: this way
    for x, y, t in ((178, 70, 0), (177, 62, 0), (176, 54, 0), (166, -44.5, -1.25), (158.5, -47, -1.25)):
        with placed(x, y, t): sweep('cover.arrow', [(-5.2, 3), (0, -1.6), (5.2, 3)], [(-1.0, z + 1.7), (-0.6, z + 2.6), (0.6, z + 2.6), (1.0, z + 1.7)], m.resin, r=0.8, fillet=0.3)

def icicle(name, x, y, a, L, W, z, high, m, g, soft_=0.3):
    """a crystal cut by a few planes: two flanks from a ridge, a long point, a chamfer at the root"""
    c, s = math.cos(a), math.sin(a); e = g.uniform(-0.3, 0.3) * W; k0, k1 = g.uniform(0.22, 0.4), g.uniform(0.45, 0.62); t = g.uniform(-0.2, 0.2) * W
    rim = [(0, -0.72 * W), (k0 * L, -W), (k1 * L, -0.74 * W), (L, t - 0.05 * W), (L, t + 0.05 * W), (k1 * L * 1.08, 0.68 * W), (k0 * L * 0.8, W), (0, 0.7 * W)]; top = [(0.03 * L, e * 0.7, 0.62), (k0 * L * 0.9, e, 1.0), (k1 * L * 1.05, e * 0.8 + t * 0.2, 0.86), (0.9 * L, t, 0.34)]
    V = lambda u, v, h: (x + u * c - v * s, y + u * s + v * c, z + h); vs = [V(u, v, 0) for u, v in rim] + [V(u, v, high * 0.2) for u, v in rim] + [V(u, v, high * h) for u, v, h in top]
    fs = [tuple(reversed(range(8)))] + [(i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i) for i in range(8)]; r = lambda i: 8 + i; q = lambda i: 16 + i
    fs += [(r(7), r(0), q(0)), (r(0), r(1), q(1)), (r(0), q(1), q(0)), (r(1), r(2), q(2)), (r(1), q(2), q(1)), (r(2), r(3), q(3)), (r(2), q(3), q(2)), (r(3), r(4), q(3)), (r(4), r(5), q(3)), (r(5), q(2), q(3)), (r(5), r(6), q(2)), (r(6), q(1), q(2)), (r(6), r(7), q(1)), (r(7), q(0), q(1))]
    o = fix(mesh(name, vs, fs, m, 6)); return bevel(o, soft_, 2, 7) if soft_ else o

def shore(m):
    """ice before the balls where none comes, under the big mouth: icicles of clear resin over silvered ones, in a plated rim"""
    region = [(203, -72), (190, -77), (176, -82), (160, -87), (146, -92), (132, -96.5), (117, -101), (119, -112), (131, -118), (141, -129), (152, -126), (164, -133), (174, -118), (184, -109), (192, -92), (201, -82)][::-1]
    up = [(203, -72), (176, -82), (146, -92), (117, -101)]; g = random.Random(9); tint = np.array(TINT['board'] if TRY else (1, 1, 1)); spots = [(g.uniform(120, 200), g.uniform(-126, -76), g.uniform(0.5, 1.3)) for i in range(18)]
    def room(x, y, a, L):
        """how long it may be before it leaves the region"""
        u = np.linspace(0.3 * L, L, 60); d = distance(x + u * math.cos(a), y + u * math.sin(a), region); out = np.nonzero(d < 0.8)[0]; return u[out[0]] if len(out) else L
    plate('shore.back', region, 3.4, 4.4, m.frosted, 0.3, corner=1.5); sweep('shore.rim', region, [(-0.4, 3.2), (-0.4, 13.4), (0.1, 14.2), (0.7, 14.1), (1.0, 13.0), (0.8, 3.2)], m.plate, closed=True, r=1.5, fillet=0.2)
    for step, off, long, wide, z, high, clear_ in ((8.5, 3.5, (15, 24), (4, 5.6), 4.2, 4.2, False), (13.5, 2.2, (30, 46), (6.2, 8.2), 6.4, 6.6, True), (19, 1.6, (13, 19), (5, 6.6), 9.6, 5.6, True)):
        for x, y, a, i in along(up, step, off, step * g.uniform(0.3, 0.6)):
            a += math.pi / 2 + g.gauss(0, 0.09); L = room(x, y, a, g.uniform(*long)); W = min(g.uniform(*wide), 0.34 * L)
            if L < 6: continue
            if clear_: icicle('shore.ice', x, y, a, L, W, z + 1.7, high, m.ice, g)
            o = icicle('shore.silver', x, y, a, L * 0.95, W * 0.9, z, 2.6 if clear_ else high, m.lit, g, 0); lamp(o, 'board')
            deep = lambda X, Y: np.clip(1.15 - np.hypot(X - x, Y - y) / 34, 0, 1)[:, None]
            paint(o, lambda X, Y, Z: np.array([0.74, 0.88, 0.97]) * deep(X, Y) + np.array([0.12, 0.42, 0.8]) * (1 - deep(X, Y)))
            paint(o, lambda X, Y, Z: sum(k * np.exp(-((X - p) ** 2 + (Y - q) ** 2) / 20) for p, q, k in spots)[:, None] * 0.6 * tint, 'shine')

def standin(m):
    """a board to look through while board.py is not in the picture"""
    plate('board', [(-216, -226), (216, -226), (216, 226), (-216, 226)], -72, -70, mat('w.back', Base_Color=(0.05, 0.12, 0.2, 1), Roughness=0.5), 0.3)

def build():
    if os.environ.get('WORKS_TRY'): TRY['on'] = 1
    m = materials()
    if 'board' not in ' '.join(sys.argv).split('--parts')[-1].split()[0]: standin(m)
    ok = os.environ.get('WORKS_ONLY', '').split(',') if os.environ.get('WORKS_ONLY') else None
    base = [marks, centre, stage, ice, screen, drive, mouths, beds, gate, stopper]; front = [cover_warp, apron, shields, fronts, gate_front, way_cover, shore]; move = [crystal, doors]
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
        for x, y, z in ((-142, 20, 9), (-60, -40.6, 8), (3, -98, 9), (74, -39, 8)): ball(x, y, z, m.steel)
