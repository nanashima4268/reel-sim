"""
Lettering for everyone: the sign over the machine, and the prints as PNG with a clear ground (made by art/prints.py).
SIZES has every print's name with its width and height in millimetres. Place one with
  art.put('warn-tray', x, y, z)            its middle at x, y, flat at z; returns the object, turn it as needed
  art.put('plate-rating', x, y, z, 'metal')  kind of print: silk, paper, film (glossy), metal, foil, lit
or with kit.decal(name, x0, x1, y0, y1, z).
"""
import json
from kit import *

HERE = ROOT + '/tools/blender/art'
SIZES = {k: tuple(v) for k, v in json.load(open(HERE + '/sizes.json')).items()}

def stock(name, kind='silk', power=1.0):
    """a print's material. silk: ink straight on the part. paper: matt card. film: a sticker under gloss. metal: aluminium with black anodising.
    foil: hot-stamped, mirrors. lit: light shines through it from behind"""
    key = f'art.{name}.{kind}.{power}'
    if key in bpy.data.materials: return bpy.data.materials[key]
    m = mat(key, Roughness=dict(silk=0.42, paper=0.72, film=0.22, metal=0.34, foil=0.16, lit=0.3)[kind], Specular_IOR_Level=0.45)
    f = f'{HERE}/{name}.png'
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f, check_existing=True); t.extension = 'CLIP'
    l.new(t.outputs['Color'], b.inputs['Base Color']); l.new(t.outputs['Alpha'], b.inputs['Alpha'])
    if kind == 'metal':
        # bare letters are metal, the anodised ground is not
        v = n.new('ShaderNodeRGBToBW'); r = n.new('ShaderNodeMapRange'); r.inputs[1].default_value = 0.12; r.inputs[2].default_value = 0.4; l.new(t.outputs['Color'], v.inputs[0]); l.new(v.outputs[0], r.inputs[0]); l.new(r.outputs[0], b.inputs['Metallic'])
        bump(m, 40, 0.06, 0.002, 2, (1, 30, 1))
    elif kind == 'foil': b.inputs['Metallic'].default_value = 1; bump(m, 24, 0.12, 0.002, 3)
    elif kind == 'film': bump(m, 5, 0.12, 0.006, 2)
    elif kind == 'paper': bump(m, 1.2, 0.05, 0.03, 2)
    elif kind == 'lit': l.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = power
    if kind in ('silk', 'film', 'paper'): wear(m, t, kind)
    if kind in ('silk', 'film', 'paper'):
        r0 = b.inputs['Roughness'].default_value; rough(m, r0 * 0.75, r0 * 1.3, 3)
    return m

def wear(m, t, kind):
    """ink lies unevenly, cloths and hands take a little of it off, grime stays along the scratches"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; co = n.new('ShaderNodeTexCoord')
    def noise(scale, detail, lo, hi, a, z, stretch=None, turn=0.0):
        mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch or (1, 1, 1); mp.inputs['Rotation'].default_value = (0, 0, turn); x = n.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail
        r = n.new('ShaderNodeMapRange'); r.inputs[1].default_value = lo; r.inputs[2].default_value = hi; r.inputs[3].default_value = a; r.inputs[4].default_value = z; l.new(co.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], x.inputs['Vector']); l.new(x.outputs[0], r.inputs[0]); return r.outputs[0]
    def times(p, q): k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; l.new(p, k.inputs[0]); l.new(q, k.inputs[1]); return k.outputs[0]
    dense = times(noise(2.2, 4, 0.3, 0.7, 0.9, 1.0), noise(60, 2, 0.3, 0.7, 0.95, 1.0)); h = n.new('ShaderNodeVectorMath'); h.operation = 'SCALE'; l.new(t.outputs['Color'], h.inputs[0]); l.new(dense, h.inputs['Scale']); l.new(h.outputs[0], b.inputs['Base Color'])
    if kind == 'silk':
        # pinholes, and hairlines where the ink is gone
        a = times(noise(75, 2, 0.24, 0.30, 0.25, 1.0), noise(6, 3, 0.27, 0.31, 0.35, 1.0, (0.12, 14, 1), 0.5)); l.new(times(t.outputs['Alpha'], a), b.inputs['Alpha'])

def put(name, x, y, z, kind='silk', k=1.0, power=1.0, rot=0.0):
    w, h = SIZES[name]
    if kind in THICK and name in GROUND: o = sheet(name, w * k, h * k, GROUND[name] * k, kind)
    else: o = decal(name, -w * k / 2, w * k / 2, -h * k / 2, h * k / 2, 0, stock(name, kind, power))
    o.location = (x * K, y * K, z * K); o.rotation_euler = (0, 0, rot); return o

GROUND = json.load(open(HERE + '/ground.json')) if os.path.exists(HERE + '/ground.json') else {}
THICK = dict(film=0.09, paper=0.22, metal=0.6)  # millimetres

def sheet(name, w, h, r, kind):
    """a sticker, a card or a plate: it has an edge, and film and paper never lie quite flat: a corner lifts, a little air is left under them"""
    from mathutils.geometry import delaunay_2d_cdt
    t = THICK[kind]; rnd = random.Random(name); n = 7; ring = []; r = max(r, 0.12); b = 0.0 if kind == 'metal' else min(w, h)
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (r - w / 2, h / 2 - r, 90), (r - w / 2, r - h / 2, 180), (w / 2 - r, r - h / 2, 270)): ring += [(cx + r * math.cos(math.radians(a0 + 90 * i / n)), cy + r * math.sin(math.radians(a0 + 90 * i / n))) for i in range(n + 1)]
    m = len(ring); nx, ny = max(2, min(26, round(w / max(b * 0.07, 1)))) if b else 1, max(2, min(26, round(h / max(b * 0.07, 1)))) if b else 1
    pts = [(-w / 2 + w * i / nx, -h / 2 + h * j / ny) for i in range(1, nx) for j in range(1, ny)] if b else []
    v2, _, tris, *_ = delaunay_2d_cdt([Vector(p) for p in ring + pts], [(i, (i + 1) % m) for i in range(m)], [], 1, 1e-5)
    curl = [(sx, sy, rnd.random() ** 4 * 0.022 * b, rnd.uniform(0.1, 0.22) * b) for sx in (-1, 1) for sy in (-1, 1)] if b else []; air = [(rnd.uniform(-0.4, 0.4) * w, rnd.uniform(-0.4, 0.4) * h, rnd.uniform(0.03, 0.07), rnd.uniform(0.9, 2.2)) for _ in range(rnd.randrange(4))] if kind == 'film' else []
    def up(p):
        z = 0.0
        for sx, sy, a, reach in curl: d = (w / 2 - sx * p[0] + h / 2 - sy * p[1]) / max(reach, 1e-3); z += min(a, 0.22 if kind == 'paper' else 0.6) * max(0, 1 - d) ** 2
        for ax, ay, a, q in air: z += a * math.exp(-((p[0] - ax) ** 2 + (p[1] - ay) ** 2) / q ** 2)
        return z
    top = [(p.x, p.y, up(p) + t) for p in v2]; low = [(x, y, up((x, y))) for x, y in ring]; c = len(top); e = min(0.05, t * 0.3)
    vs = [(q[0] * K, q[1] * K, q[2] * K) for q in top + low]; fs = [tuple(q) for q in tris]; fs += [(c + i, c + (i + 1) % m, (i + 1) % m, i) for i in range(m)]
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); uv = me.uv_layers.new(); me.materials.append(stock(name, kind)); me.materials.append(core(kind))
    for p in me.polygons:
        p.use_smooth = len(p.vertices) == 3; p.material_index = int(len(p.vertices) == 4)
        for i in p.loop_indices: q = me.vertices[me.loops[i].vertex_index].co; uv.data[i].uv = (min(0.9995, max(0.0005, q.x / K / w + 0.5)), min(0.9995, max(0.0005, q.y / K / h + 0.5)))
    return obj(bpy.data.objects.new('decal.' + name, me), None)

def core(kind):
    """what a cut edge shows"""
    key = 'art.edge.' + kind
    if key in bpy.data.materials: return bpy.data.materials[key]
    return mat(key, Base_Color=dict(film=(0.72, 0.73, 0.72, 1), paper=(0.6, 0.58, 0.54, 1), metal=(0.7, 0.71, 0.72, 1))[kind], Roughness=0.3 if kind == 'metal' else 0.6, Metallic=1.0 if kind == 'metal' else 0.0)

# ------------------------------------------------------------------ the sign
# Built as such signs are: a plate of lacquered relief in a bright frame, a body with painted sides, a milky core that light fills and
# that shows as a fine line round every stroke, and on it a cap of ABS, chiselled, metallised in a vacuum.
LED = 5                                                        # strength of its lamps
TITLE_Z = DATA['frame']['face'] + DATA['frame']['brow'] + 14   # the back of its plate
CHISEL = [(0, 0), (0.8, 1.05), (1.1, 1.05), (1.25, 0.85), (1.75, 1.36), (2.25, 1.76), (2.8, 2.08), (3.4, 2.33), (4.1, 2.55)]  # inset and height
TITLE_TOP = 21.0                                               # how far it stands out of that

def _shape():
    import importlib.util
    sp = importlib.util.spec_from_file_location('title_shape', HERE + '/title_shape.py'); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m

def round_edges(m, r=0.25, keep=None):
    """edges catch light although the mesh is sharp: the normal is turned near them"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; e = n.new('ShaderNodeBevel'); e.inputs['Radius'].default_value = r * K; e.samples = 4
    old = b.inputs['Normal'].links
    if old: l.new(e.outputs[0], old[0].from_node.inputs['Normal'])
    else: l.new(e.outputs[0], b.inputs['Normal'])
    return m

def metallised(name='metallised', color=(0.83, 0.85, 0.88, 1), lo=0.045, hi=0.15):
    """aluminium laid on lacquered ABS in a vacuum: a mirror that swims a little, with faint clouds and hairlines"""
    m = mat(name, Base_Color=color, Metallic=1.0); rough(m, lo, hi, 1.3)
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; co = n.new('ShaderNodeTexCoord'); last = None
    for scale, strength, dist, stretch in ((0.55, 0.35, 0.05, (1, 1, 1)), (9, 0.05, 0.006, (1, 1, 1)), (3, 0.035, 0.003, (0.35, 30, 1))):
        mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; mp.inputs['Rotation'].default_value = (0, 0, 0.35 if stretch[0] != 1 else 0)
        tx = n.new('ShaderNodeTexNoise'); tx.inputs['Scale'].default_value = scale; tx.inputs['Detail'].default_value = 2; bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = strength; bp.inputs['Distance'].default_value = dist
        l.new(co.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], tx.inputs['Vector']); l.new(tx.outputs[0], bp.inputs['Height'])
        if last: l.new(last.outputs[0], bp.inputs['Normal'])
        last = bp
    l.new(last.outputs[0], b.inputs['Normal'])
    # the first bump takes the turned edges
    first = [x for x in n if x.type == 'BUMP' and not x.inputs['Normal'].links][0]; e = n.new('ShaderNodeBevel'); e.inputs['Radius'].default_value = 0.28 * K; e.samples = 4; l.new(e.outputs[0], first.inputs['Normal'])
    return m

def dusty(m, much=0.8, color=(0.34, 0.33, 0.31, 1)):
    """what looks up in a hall collects dust, thickest on ledges nobody wipes"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']; out = n['Material Output']
    g = n.new('ShaderNodeNewGeometry'); x = n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Normal'], x.inputs[0]); up = n.new('ShaderNodeMapRange'); up.inputs[1].default_value = 0.72; up.inputs[2].default_value = 1.0; l.new(x.outputs['Y'], up.inputs[0])
    co = n.new('ShaderNodeTexCoord'); t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 26; t.inputs['Detail'].default_value = 5; l.new(co.outputs['Object'], t.inputs['Vector']); r = n.new('ShaderNodeMapRange'); r.inputs[1].default_value = 0.42; r.inputs[2].default_value = 0.68; r.inputs[4].default_value = much; l.new(t.outputs[0], r.inputs[0])
    k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; l.new(up.outputs[0], k.inputs[0]); l.new(r.outputs[0], k.inputs[1]); d = n.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = color; mx = n.new('ShaderNodeMixShader')
    src = out.inputs[0].links[0].from_socket; l.new(k.outputs[0], mx.inputs[0]); l.new(src, mx.inputs[1]); l.new(d.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs[0]); return m

def spots(m, pitch, lo, hi, reach=0.62):
    """light from single LEDs behind milky resin: brighter over each of them"""
    n = m.node_tree.nodes; l = m.node_tree.links; co = n.new('ShaderNodeTexCoord'); v = n.new('ShaderNodeTexVoronoi'); v.voronoi_dimensions = '2D'; v.inputs['Scale'].default_value = 1 / (pitch * K); v.inputs['Randomness'].default_value = 0.35
    r = n.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs[1].default_value = 0; r.inputs[2].default_value = reach; r.inputs[3].default_value = hi; r.inputs[4].default_value = lo
    l.new(co.outputs['Object'], v.inputs['Vector']); l.new(v.outputs['Distance'], r.inputs[0]); l.new(r.outputs[0], n['Principled BSDF'].inputs['Emission Strength']); return m

def specks(m, cell=0.9, share=0.10, size=0.13, color=(0.62, 0.61, 0.58, 1)):
    """single grains and fibres of dust on what nobody wipes; `cell` and `size` in millimetres"""
    n = m.node_tree.nodes; l = m.node_tree.links; out = n['Material Output']; co = n.new('ShaderNodeTexCoord'); v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 1 / (cell * K); x = n.new('ShaderNodeSeparateColor')
    pick = n.new('ShaderNodeMath'); pick.operation = 'LESS_THAN'; pick.inputs[1].default_value = share; grain = n.new('ShaderNodeMapRange'); grain.inputs[1].default_value = size / cell * 0.5; grain.inputs[2].default_value = size / cell; grain.inputs[3].default_value = 0.75; grain.inputs[4].default_value = 0
    k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; d = n.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = color; mx = n.new('ShaderNodeMixShader'); src = out.inputs[0].links[0].from_socket
    l.new(co.outputs['Object'], v.inputs['Vector']); l.new(v.outputs['Color'], x.inputs[0]); l.new(x.outputs[0], pick.inputs[0]); l.new(v.outputs['Distance'], grain.inputs[0]); l.new(pick.outputs[0], k.inputs[0]); l.new(grain.outputs[0], k.inputs[1])
    l.new(k.outputs[0], mx.inputs[0]); l.new(src, mx.inputs[1]); l.new(d.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs[0]); return m

def hot(m, pitch, power):
    """LEDs on a board seen through the resin over them: a small hot core, a wide halo"""
    n = m.node_tree.nodes; l = m.node_tree.links; co = n.new('ShaderNodeTexCoord'); v = n.new('ShaderNodeTexVoronoi'); v.voronoi_dimensions = '2D'; v.inputs['Scale'].default_value = 1 / (pitch * K); v.inputs['Randomness'].default_value = 0.3
    c = n.new('ShaderNodeValToRGB'); c.color_ramp.interpolation = 'EASE'; e = c.color_ramp.elements; e[0].position = 0.06; e[0].color = (1, 1, 1, 1); e[1].position = 0.75; e[1].color = (0.012, 0.012, 0.012, 1); q = e.new(0.13); q.color = (0.22, 0.22, 0.22, 1); q = e.new(0.35); q.color = (0.05, 0.05, 0.05, 1)
    k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = power; l.new(co.outputs['Object'], v.inputs['Vector']); l.new(v.outputs['Distance'], c.inputs[0]); l.new(c.outputs[0], k.inputs[0]); l.new(k.outputs[0], n['Principled BSDF'].inputs['Emission Strength']); return m

def candy(name, color, r=0.16):
    """tinted lacquer over a silvered face"""
    m = mat(name, Base_Color=color, Metallic=1.0, Coat_Weight=1.0, Coat_Roughness=0.04, Coat_IOR=1.5); rough(m, r * 0.8, r * 1.5, 2); bump(m, 5, 0.05, 0.01, 3); return m

def mesh(name, faces, m, at=(0, 0, 0)):
    """facets given as lists of points in millimetres; points that coincide are joined"""
    vs = []; ix = {}; fs = []
    for f in faces:
        q = []
        for p in f:
            k = tuple(round(c * 2000) for c in p)
            if k not in ix: ix[k] = len(vs); vs.append([c * K for c in p])
            if not q or q[-1] != ix[k]: q.append(ix[k])
        if q[0] == q[-1]: q.pop()
        if len(set(q)) == len(q) > 2: fs.append(q)
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); me.validate(); return obj(bpy.data.objects.new(name, me), m, at)

def wall(rings0, z0, rings1, z1):
    return [[(*a0, z0), (*b0, z0), (*b1, z1), (*a1, z1)] for r0, r1 in zip(rings0, rings1) for a0, b0, b1, a1 in zip(r0, r0[1:] + r0[:1], r1[1:] + r1[:1], r1)]

def shift(ring, d):
    """an outline moved out by d (a number or one for every point); keeps its points"""
    out = []; n = len(ring)
    for i in range(n):
        a, p, b = Vector(ring[i - 1]), Vector(ring[i]), Vector(ring[(i + 1) % n]); u = (p - a).normalized(); v = (b - p).normalized(); m = Vector((u.y + v.y, -u.x - v.x))
        q = p + m * ((d[i] if isinstance(d, list) else d) / max(m.length_squared / 2, 0.55)); out.append((q.x, q.y))
    return out

def broken(ring, step, high, rnd, keep=0.5):
    """an outline filled with points and joined to triangles: points as (x, y, z), those of the outline first with z = None"""
    from mathutils.geometry import delaunay_2d_cdt
    n = len(ring); xs = [p[0] for p in ring]; ys = [p[1] for p in ring]; pts = []; near = lambda q, a, b: (Vector(q) - Vector(a) - (Vector(b) - Vector(a)) * max(0, min(1, (Vector(q) - Vector(a)).dot(Vector(b) - Vector(a)) / (Vector(b) - Vector(a)).length_squared))).length
    for _ in range(round(14 * (max(xs) - min(xs)) * (max(ys) - min(ys)) / step ** 2)):
        q = (rnd.uniform(min(xs), max(xs)), rnd.uniform(min(ys), max(ys)))
        if inside(ring, q) and all((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 > (step * rnd.uniform(0.7, 1.25)) ** 2 for p in pts) and min(near(q, a, b) for a, b in zip(ring, ring[1:] + ring[:1])) > step * keep: pts.append(q)
    v2, _, tris, *_ = delaunay_2d_cdt([Vector(p) for p in ring + pts], [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-4)
    return [(p.x, p.y, high() if i >= n else None) for i, p in enumerate(v2)], [tuple(t) for t in tris]

def ice_slab(P, at, m, silver, rnd):
    """the plate under the letters: one moulding of blue resin, broken like a floe, cut in small facets behind, over a silvered sheet"""
    n = len(P); lip = [rnd.uniform(6.5, 11.5) for _ in P]; in1 = [-rnd.uniform(0.3, 1.0) for _ in P]; in2 = [-rnd.uniform(2.2, 5.2) for _ in P]
    r0, r1, r2, r3 = shift(P, -0.9), shift(P, in1), shift(P, in2), shift(P, -1.6)
    top, ft = broken(r2, 13, lambda: rnd.uniform(3.6, 7.4), rnd, 0.42); low, fl = broken(r3, 4.6, lambda: 1.7 + rnd.uniform(0, 1.5), rnd)
    z1 = [z * rnd.uniform(0.45, 0.7) for z in lip]
    A = [(*p, 0.9) for p in r0]; B = [(*p, z) for p, z in zip(r1, z1)]; C = [(*p[:2], lip[i] if p[2] is None else p[2]) for i, p in enumerate(top)]; D = [(*p[:2], 1.4 if p[2] is None else p[2]) for p in low]
    vs = A + B + C + D; b, c, d = n, 2 * n, 2 * n + len(C); fs = [tuple(k + c for k in t) for t in ft] + [tuple(k + d for k in t)[::-1] for t in fl]
    for i in range(n):
        j = (i + 1) % n
        for lo, hi in ((0, b), (b, c)): fs += [(lo + i, lo + j, hi + j), (lo + i, hi + j, hi + i)] if rnd.random() < 0.5 else [(lo + i, lo + j, hi + i), (lo + j, hi + j, hi + i)]
        fs.append((d + i, d + j, j, i))
    me = bpy.data.meshes.new('ice'); me.from_pydata([[q * K for q in v] for v in vs], [], fs); me.validate(); o = obj(bpy.data.objects.new('title.ice', me), m, at)
    e = o.modifiers.new('b', 'BEVEL'); e.width = 0.4 * K; e.segments = 2; e.limit_method = 'ANGLE'; e.angle_limit = math.radians(24); e.harden_normals = True; me.shade_smooth()
    # the sheet that throws the light back
    g, fg = broken(shift(P, -2), 3.4, lambda: rnd.uniform(0.0, 0.9), rnd); me = bpy.data.meshes.new('sheet'); me.from_pydata([(x * K, y * K, (z or 0) * K) for x, y, z in g], [], fg); lamp(obj(bpy.data.objects.new('title.sheet', me), silver, at), 'crystal')

def title(x=0.0, y=None, z=TITLE_Z):
    """the sign 極光航路, 296 x 86 mm with its plate, standing on z; its light belongs to `crystal`"""
    T = _shape(); y = DATA['frame']['title']['y'] if y is None else y; at = (x, y, z); parts = T.letters(); rnd = random.Random('title')
    chrome = metallised('title.chrome', (0.90, 0.905, 0.915, 1), 0.035, 0.12); specks(chrome); paint = round_edges(rough(bump(mat('title.side', Base_Color=(0.01, 0.035, 0.13, 1), Metallic=0.6, Coat_Weight=1.0, Coat_Roughness=0.05), 60, 0.25, 0.002, 3), 0.24, 0.4, 4), 0.2); dusty(paint)
    # white light in amber resin, sunk between the cap and the wall
    milk = mat('title.milk', Base_Color=(0.8, 0.36, 0.08, 1), Roughness=0.3, Emission_Color=(1, 0.33, 0.04, 1), Emission_Strength=1.8); spots(milk, 9.5, 0.9, 7.0, 0.55)
    blue = clear('title.ice', (0.055, 0.30, 1.0, 1), 1.49, 0.015, 0.05); specks(blue, 1.3, 0.12, 0.15); silver = rough(mat('title.silver', Base_Color=(0.86, 0.89, 0.94, 1), Metallic=0.8, Emission_Color=(1, 1, 1, 1)), 0.14, 0.34, 1.5); hot(silver, 12.4, LED)
    tray = dusty(round_edges(rough(bump(mat('title.tray', Base_Color=(0.012, 0.013, 0.016, 1)), 26, 0.3, 0.006, 5), 0.38, 0.55, 2), 0.4), 0.7); zinc = metallised('title.screw', (0.75, 0.76, 0.78, 1), 0.15, 0.35); hole = mat('title.hole', Base_Color=(0.004, 0.004, 0.005, 1), Roughness=0.6)
    P = T.PLATE if T.area(T.PLATE) > 0 else T.PLATE[::-1]; fine = []
    for a, b in zip(P, P[1:] + P[:1]):
        n = max(1, round(math.dist(a, b) / 11)); fine += [(a[0] + (b[0] - a[0]) * i / n + (rnd.uniform(-0.7, 0.7) if i else 0), a[1] + (b[1] - a[1]) * i / n + (rnd.uniform(-0.7, 0.7) if i else 0)) for i in range(n)]
    # a black tray, a tenth of its rim seen round the ice
    mesh('title.tray', [[(*p, -3) for p in shift(fine, 0.6)][::-1], [(*p, -0.2) for p in shift(fine, -0.4)]] + wall([shift(fine, 0.6)], -3, [shift(fine, 0.5)], 2.4) + wall([shift(fine, 0.5)], 2.4, [shift(fine, -0.4)], 2.4) + wall([shift(fine, -0.4)], 2.4, [shift(fine, -0.4)], -0.2), tray, at)
    ice_slab(fine, at, blue, silver, rnd)
    body = []; line = []; cap = []; base = 17.2
    for part in parts:
        out = lambda d: [T.grow(r, d) for r in part]
        body += wall(out(1.15), 0.5, out(0.72), base - 1.4) + wall(out(0.72), base - 1.4, out(0.62), base - 1.25) + wall(out(0.62), base - 1.25, out(0.40), base - 1.25) + wall(out(0.40), base - 1.25, out(0.38), base - 3.2); line += wall(out(0.42), base - 2.6, out(-0.6), base - 2.6)
        cap += wall(out(-0.12), base - 3.1, out(0.0), base)
        # its edge is chamfered, then a narrow groove, then slopes hollow like a ground blade: every one carries a sweep of the hall
        facets, _ = T.roof(part, [p[0] for p in CHISEL[1:]] + [30])
        def h(t):
            for (t0, h0), (t1, h1) in zip(CHISEL, CHISEL[1:] + [(30, CHISEL[-1][1] + (30 - CHISEL[-1][0]) * 0.24)]):
                if t <= t1: return base + h0 + (h1 - h0) * (t - t0) / (t1 - t0)
        cap += [[(px, py, h(t)) for px, py, t in f[::-1]] for f in facets]
    soft_curves(mesh('title.body', body, paint, at)); lamp(mesh('title.line', line, milk, at), 'crystal'); soft_curves(mesh('title.cap', cap, chrome, at))
    for sx, sy in ((-128, 9), (136, 33.4)): lathe('title.boss', [(3.4, 0.5), (3.2, 7.4), (2.8, 7.9), (1.2, 7.9)], paint, (x + sx, y + sy, z), 40); screw(x + sx, y + sy, z + 7.8, 2.0, zinc, hole)

def soft_curves(o, angle=16):
    """the short facets of a curved stroke run into one another, its ridges stay"""
    me = o.data; me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(angle)); return o

def inside(P, q):
    c = False
    for (x0, y0), (x1, y1) in zip(P, P[1:] + P[:1]):
        if (y0 > q[1]) != (y1 > q[1]) and q[0] < (x1 - x0) * (q[1] - y0) / (y1 - y0) + x0: c = not c
    return c

def build():
    title()
