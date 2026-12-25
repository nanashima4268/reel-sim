"""Parts and materials for the path-traced pachinko machine (1 unit = 10 mm, x right, y up, z to the player)."""
import bpy, json, math, os, random
from mathutils import Matrix, Vector
K = 0.1  # units per mm
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
DATA = json.load(open(ROOT + '/out/blend/data.json'))

# Every object belongs to a layer, which decides how the game shows it:
#   base   stands still behind or beside the balls: photographed into the picture the game projects on its shape
#   front  stands still before the balls on the board (clear covers): photographed on its own, laid over the balls
#   move   moves or is lit by the play: drawn by the game itself, so it is hidden when the pictures are taken
#   hall   everything that is not the machine
_layer = ['base']
class layer:
    def __init__(self, name): self.name = name
    def __enter__(self): _layer.append(self.name)
    def __exit__(self, *a): _layer.pop()

# Lamps of the machine are photographed one group at a time in white, and coloured by the game:
#   hall  ice0..ice7 (the LEDs in the frame, from the lower left up over the title and down to the lower right)
#   crystal  mouths  board  lens  lcd
GROUPS = ['hall', *[f'ice{i}' for i in range(8)], 'crystal', 'mouths', 'board', 'lens', 'lcd']
def lamp(o, group):
    """a lamp or a shining part belongs to a group"""
    assert group in GROUPS, group
    o.lightgroup = group
    return o

def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, **p):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    for k, v in p.items(): b.inputs[k.replace('_', ' ')].default_value = v
    return m

def bump(m, scale, strength, dist=0.02, detail=2.0, stretch=None):
    """an uneven surface: moulding waves, brushing, orange peel"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']
    co = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); tx = n.new('ShaderNodeTexNoise'); bp = n.new('ShaderNodeBump')
    tx.inputs['Scale'].default_value = scale; tx.inputs['Detail'].default_value = detail
    if stretch: mp.inputs['Scale'].default_value = stretch
    bp.inputs['Strength'].default_value = strength; bp.inputs['Distance'].default_value = dist
    l.new(co.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], tx.inputs['Vector']); l.new(tx.outputs[0], bp.inputs['Height']); l.new(bp.outputs[0], b.inputs['Normal'])
    return m

def rough(m, lo, hi, scale):
    """wear and finger grease: the gloss differs from place to place"""
    n = m.node_tree.nodes; l = m.node_tree.links; b = n['Principled BSDF']
    co = n.new('ShaderNodeTexCoord'); tx = n.new('ShaderNodeTexNoise'); mr = n.new('ShaderNodeMapRange')
    tx.inputs['Scale'].default_value = scale; tx.inputs['Detail'].default_value = 6
    mr.inputs['From Min'].default_value = 0.35; mr.inputs['From Max'].default_value = 0.7; mr.inputs['To Min'].default_value = lo; mr.inputs['To Max'].default_value = hi
    l.new(co.outputs['Object'], tx.inputs['Vector']); l.new(tx.outputs[0], mr.inputs[0]); l.new(mr.outputs[0], b.inputs['Roughness'])
    return m

def clear(name, tint=(0.96, 0.985, 1, 1), ior=1.49, r=0.02, wave=0.12):
    """moulded resin. Light passes it on its way to what lies behind, so the inside is not black"""
    m = mat(name, Base_Color=tint, IOR=ior, Roughness=r, Transmission_Weight=1.0)
    if wave: bump(m, 0.9, wave, 0.03, 1.0)
    n = m.node_tree.nodes; l = m.node_tree.links; out = n['Material Output']; b = n['Principled BSDF']
    lp = n.new('ShaderNodeLightPath'); tr = n.new('ShaderNodeBsdfTransparent'); mx = n.new('ShaderNodeMixShader')
    tr.inputs[0].default_value = tuple(0.93 * c for c in tint[:3]) + (1,)
    l.new(lp.outputs['Is Shadow Ray'], mx.inputs[0]); l.new(b.outputs[0], mx.inputs[1]); l.new(tr.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs[0])
    return m

def glow(name, color, power):
    m = mat(name, Base_Color=(0, 0, 0, 1), Emission_Color=(*color, 1), Emission_Strength=power)
    return m

def obj(o, m, at=(0, 0, 0), rot=None):
    bpy.context.collection.objects.link(o)
    if m: o.data.materials.append(m)
    o.location = [c * K for c in at]
    if rot: o.rotation_euler = rot
    o['layer'] = _layer[-1]
    return o

def plate(name, pts, z0, z1, m, r=0.4, holes=(), corner=0.0, res=3):
    """a slab with rounded edges; `corner` rounds its outline"""
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'
    t = (z1 - z0) / 2 - r
    c.extrude = max(t, 0) * K; c.bevel_depth = r * K; c.bevel_resolution = res; c.offset = -r * K
    for ring in (pts, *holes):
        q = soft(ring, corner) if corner else ring
        s = c.splines.new('POLY'); s.points.add(len(q) - 1); s.use_cyclic_u = True
        for p, (x, y) in zip(s.points, q): p.co = (x * K, y * K, 0, 1)
    o = obj(bpy.data.objects.new(name, c), m, (0, 0, (z0 + z1) / 2))
    return o

def soft(pts, r, n=5):
    out = []
    for i, p in enumerate(pts):
        p = Vector(p); a = Vector(pts[i - 1]) - p; b = Vector(pts[(i + 1) % len(pts)]) - p
        k = min(r, a.length * 0.45, b.length * 0.45); a = p + a.normalized() * k; b = p + b.normalized() * k
        for j in range(n + 1):
            t = j / n; q = a * (1 - t) ** 2 + p * 2 * t * (1 - t) + b * t * t; out.append((q.x, q.y))
    return out

def lathe(name, prof, m, at=(0, 0, 0), n=48, rot=None, smooth=True, bev=True):
    """(radius, height) turned about z"""
    vs = []; fs = []
    for r, h in prof:
        for i in range(n): a = 2 * math.pi * i / n; vs.append((r * K * math.cos(a), r * K * math.sin(a), h * K))
    for j in range(len(prof) - 1):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n; fs.append((a, b, b + n, a + n))
    if prof[0][0] > 0: fs.append(tuple(reversed(range(n))))
    if prof[-1][0] > 0: fs.append(tuple(range((len(prof) - 1) * n, len(prof) * n)))
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); me.validate()
    o = obj(bpy.data.objects.new(name, me), m, at, rot)
    if smooth:
        for p in me.polygons: p.use_smooth = len(p.vertices) == 4
    return o

def box(name, x0, x1, y0, y1, z0, z1, m, r=0.3):
    me = bpy.data.meshes.new(name); X = ((x1 - x0) / 2 * K, (y1 - y0) / 2 * K, (z1 - z0) / 2 * K)
    vs = [(sx * X[0], sy * X[1], sz * X[2]) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    me.from_pydata(vs, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    o = obj(bpy.data.objects.new(name, me), m, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    if r: b = o.modifiers.new('b', 'BEVEL'); b.width = r * K; b.segments = 3
    return o

def screw(x, y, z, r, m, dark):
    """a pan head with a cross recess"""
    lathe('screw', [(r * 0.98, 0), (r, 0.25 * r), (r * 0.9, 0.5 * r), (r * 0.62, 0.66 * r), (r * 0.3, 0.72 * r), (0.001, 0.73 * r)], m, (x, y, z), 40)
    a = random.random() * 3
    for k in (0, math.pi / 2):
        o = box('cross', -r * 0.55, r * 0.55, -r * 0.13, r * 0.13, 0, r * 0.1, dark, 0.06 * r); o.location = (x * K, y * K, (z + 0.69 * r) * K); o.rotation_euler = (0, 0, a + k)

def facing(at, look):
    """turned from `at` to `look` with y up (z where that is the way it looks); Blender's own tracking takes z for up"""
    f = (Vector(look) - Vector(at)).normalized()
    r = f.cross(Vector((0, 0, -1) if abs(f.y) > 0.999 else (0, 1, 0))).normalized()
    return Matrix((r, r.cross(f), -f)).transposed().to_euler()

def panel(name, at, look, w, h, radiance, color=(1, 1, 1), group='hall'):
    """a shining rectangle: `radiance` 1 is as bright as white paper under full light"""
    L = bpy.data.lights.new(name, 'AREA'); L.shape = 'RECTANGLE'; L.size = w * K; L.size_y = h * K; L.color = color
    L.energy = radiance * math.pi * math.pi * (w * K) * (h * K) / math.pi * 1.0
    o = bpy.data.objects.new(name, L); bpy.context.collection.objects.link(o); o.location = [c * K for c in at]; o['layer'] = 'hall'
    o.rotation_euler = facing(at, look); return lamp(o, group)

def camera(at, look, fov, w, h):
    c = bpy.data.cameras.new('cam'); c.lens_unit = 'FOV'; c.sensor_fit = 'VERTICAL'; c.angle = math.radians(fov); c.clip_start = 1; c.clip_end = 5000
    o = bpy.data.objects.new('cam', c); bpy.context.collection.objects.link(o); o.location = [v * K for v in at]
    o.rotation_euler = facing(at, look)
    s = bpy.context.scene; s.camera = o; s.render.resolution_x = w; s.render.resolution_y = h; return c

def art(name, size=None):
    """a print by the graphic designer, tools/blender/art/<name>.png: its material (colour and, where the picture is clear, nothing). Grey until it is there"""
    f = f'{ROOT}/tools/blender/art/{name}.png'
    key = 'art.' + name
    if key in bpy.data.materials: return bpy.data.materials[key]
    m = mat(key, Base_Color=(0.5, 0.5, 0.5, 1), Roughness=0.38)
    if os.path.exists(f):
        n = m.node_tree.nodes; l = m.node_tree.links; t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); t.extension = 'CLIP'
        l.new(t.outputs['Color'], n['Principled BSDF'].inputs['Base Color']); l.new(t.outputs['Alpha'], n['Principled BSDF'].inputs['Alpha'])
    return m

def decal(name, x0, x1, y0, y1, z, m=None):
    """a print laid flat at z, its picture filling the rectangle"""
    me = bpy.data.meshes.new(name); me.from_pydata([(x0 * K, y0 * K, 0), (x1 * K, y0 * K, 0), (x1 * K, y1 * K, 0), (x0 * K, y1 * K, 0)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(); 
    for i, q in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[i].uv = q
    return obj(bpy.data.objects.new('decal.' + name, me), m or art(name), (0, 0, z))
