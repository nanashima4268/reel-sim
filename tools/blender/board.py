"""
The playfield: a 10 mm clear sheet printed on its back, rails, nails, the windmill, the out hole, and the works that are
seen through the sheet. Everything behind the sheet is ours to invent, but nothing a ball touches is typed here: it comes from DATA.
"""
from kit import *
import numpy as np
import art as prints
from mathutils import Matrix, noise
from mathutils.geometry import delaunay_2d_cdt

B = DATA['board']; F = DATA['frame']
PI = math.pi
HIGH = F['high']
# the picture's rectangle on the board (half sizes), the same as the game's print
PX, PY = 217.0, 231.0
BACK = -10.0
# the structure in the middle stands in this hole (src/front/pachi/board.ts, `inner`)
INNER = [(-133, 60), (-133, 100), (-112, 134), (-62, 158), (0, 166), (62, 158), (112, 134), (146, 82), (146, -20), (126, -29), (46, -50), (-46, -50), (-126, -29), (-133, 0)]
SOURCE = ROOT + '/tools/blender/art/source/'

# ---------------------------------------------------------------- small tools

def arc(cx, cy, r, a0, a1, n):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

def field(r, n=72):
    """the opening's outline: two half circles with a straight piece between"""
    return arc(0, HIGH, r, 0, 180, n) + arc(0, -HIGH, r, 180, 360, n)

def inside(p, poly):
    x, y = p; c = False; j = len(poly) - 1
    for i in range(len(poly)):
        (xi, yi), (xj, yj) = poly[i], poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
        j = i
    return c

def in_field(x, y, r): return math.hypot(x, y - max(-HIGH, min(HIGH, y))) < r

def grown(poly, k):
    """the outline moved out by k (in if negative); for plain outlines"""
    area = sum(poly[i - 1][0] * poly[i][1] - poly[i][0] * poly[i - 1][1] for i in range(len(poly)))
    s = 1 if area > 0 else -1; out = []; n = len(poly)
    for i in range(n):
        a, p, b = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        u = (p - a).normalized(); v = (b - p).normalized()
        m = Vector((u.y + v.y, -u.x - v.x)); q = m.length_squared
        if q < 1e-6: m = Vector((u.y, -u.x)); q = 2
        out.append(tuple(p + m * (2 * k * s / q if q > 0.6 else k * s)))
    return out

def solid(name, vs, fs, m, at=(0, 0, 0), bevel=0.0, segs=2, smooth=False, angle=0.5):
    me = bpy.data.meshes.new(name); me.from_pydata([(x * K, y * K, z * K) for x, y, z in vs], [], fs); me.validate(); me.update()
    o = obj(bpy.data.objects.new(name, me), m, at)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel * K; b.segments = segs; b.limit_method = 'ANGLE'; b.angle_limit = angle; b.use_clamp_overlap = True; b.harden_normals = False
    if smooth: me.shade_smooth()
    return o

def sweep(name, path, prof, m, closed=False, smooth=True, caps=True, shift=None):
    """a profile of (offset to the right of the way, z), run along a flat path"""
    n = len(path); k = len(prof); vs = []; fs = []
    for i in range(n):
        a = Vector(path[i - 1] if closed or i else path[0]); b = Vector(path[(i + 1) % n] if closed or i < n - 1 else path[-1]); d = (b - a).normalized()
        for off, z in prof:
            if shift: off, z = shift(i, off, z)
            vs.append((path[i][0] + d.y * off, path[i][1] - d.x * off, z))
    for i in range(n if closed else n - 1):
        for j in range(k): a, b = i * k + j, i * k + (j + 1) % k; c = (i + 1) % n * k; fs.append((a, b, c + (j + 1) % k, c + j))
    if caps and not closed: fs += [tuple(reversed(range(k))), tuple(range((n - 1) * k, n * k))]
    o = solid(name, vs, fs, m)
    if smooth:
        bpy.context.view_layer.objects.active = o
        o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(35))
    return o

def tube(name, pts, r, m, res=3):
    """a round wire through points in mm"""
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r * K; c.bevel_resolution = res; c.resolution_u = 6; c.use_fill_caps = True
    s = c.splines.new('BEZIER'); s.bezier_points.add(len(pts) - 1)
    for p, q in zip(s.bezier_points, pts): p.co = [v * K for v in q]; p.handle_left_type = p.handle_right_type = 'AUTO'
    return obj(bpy.data.objects.new(name, c), m)

def twin(o, at, rot=None, scale=None):
    """another one of the same mesh"""
    q = o.copy(); bpy.context.collection.objects.link(q); q.location = [c * K for c in at]
    if rot: q.rotation_euler = rot
    if scale: q.scale = scale
    return q

class Tree:
    """a short hand for shader nodes"""
    def __init__(self, m): self.m = m; self.n = m.node_tree.nodes; self.l = m.node_tree.links
    def add(self, kind, **k):
        x = self.n.new('ShaderNode' + kind)
        for a, b in k.items():
            if hasattr(x, a): setattr(x, a, b)
            else: x.inputs[a.replace('_', ' ')].default_value = b
        return x
    def to(self, a, b): self.l.new(a, b)
    def math(self, op, a, b=0.0, c=None):
        x = self.n.new('ShaderNodeMath'); x.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            else: self.l.new(v, x.inputs[i])
        return x.outputs[0]
    def step(self, v, a, b):
        """0 below a, 1 over b"""
        x = self.n.new('ShaderNodeMapRange'); x.inputs[1].default_value = a; x.inputs[2].default_value = b; self.l.new(v, x.inputs[0]); return x.outputs[0]
    def noise(self, scale, detail=3.0, stretch=None, rough=0.55):
        t = self.add('TexNoise', Scale=scale, Detail=detail, Roughness=rough); co = self.n.new('ShaderNodeTexCoord'); out = co.outputs['Object']
        if stretch: mp = self.n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; self.l.new(out, mp.inputs[0]); out = mp.outputs[0]
        self.l.new(out, t.inputs['Vector']); return t.outputs[0]
    def mix(self, f, a, b):
        """colours"""
        x = self.n.new('ShaderNodeMix'); x.data_type = 'RGBA'
        for i, v in ((0, f), (6, a), (7, b)):
            if isinstance(v, (int, float, tuple)): x.inputs[i].default_value = v if not isinstance(v, tuple) else (*v[:3], 1)
            else: self.l.new(v, x.inputs[i])
        return x.outputs[2]
    def shader(self, f, a, b):
        x = self.n.new('ShaderNodeMixShader')
        if isinstance(f, (int, float)): x.inputs[0].default_value = f
        else: self.l.new(f, x.inputs[0])
        self.l.new(a, x.inputs[1]); self.l.new(b, x.inputs[2]); return x.outputs[0]

# ---------------------------------------------------------------- the print

def pixels(path, grey=False):
    im = bpy.data.images.load(path); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    return a.reshape(h, w, 4)

def blur(a, s):
    """gaussian, by the fourier way; the border is held"""
    k = int(3 * s) + 1; a = np.pad(a, k, 'edge'); h, w = a.shape
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.rfftfreq(w)[None]
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (PI * s) ** 2 * (fy * fy + fx * fx)), (h, w))[k:-k, k:-k].astype(np.float32)

def distance(mask, far):
    """to the nearest set pixel, up to `far` pixels"""
    h, w = mask.shape; g = np.where(mask, 0, far + 1).astype(np.float32)
    for y in range(1, h): g[y] = np.minimum(g[y], g[y - 1] + 1)
    for y in range(h - 2, -1, -1): g[y] = np.minimum(g[y], g[y + 1] + 1)
    q = g * g; best = q.copy()
    for d in range(1, far + 1):
        best[:, d:] = np.minimum(best[:, d:], q[:, :-d] + d * d); best[:, :-d] = np.minimum(best[:, :-d], q[:, d:] + d * d)
    return np.sqrt(np.minimum(best, far * far))

def no_islands(mask, least, step=3):
    """patches smaller than `least` mm2, of ink or of clear, go over to what is round them"""
    small = mask[::step, ::step]; h, w = small.shape; seen = np.zeros((h, w), bool); mm2 = (2 * PX / w) ** 2; out = mask.copy()
    for y0 in range(h):
        for x0 in np.nonzero(~seen[y0])[0]:
            if seen[y0, x0]: continue
            v = small[y0, x0]; todo = [(y0, int(x0))]; seen[y0, x0] = True; got = []
            while todo:
                y, x = todo.pop(); got.append((y, x))
                for a, b in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= a < h and 0 <= b < w and not seen[a, b] and small[a, b] == v: seen[a, b] = True; todo.append((a, b))
            if len(got) * mm2 < least:
                for y, x in got: out[max(0, (y - 1) * step):(y + 2) * step, max(0, (x - 1) * step):(x + 2) * step] = not v
    return out

_sd = None
def shape_field():
    """signed distance to the edge of the printed shapes in mm, positive in the ink"""
    global _sd
    f = SOURCE + 'board-shapes.png'
    if not os.path.exists(f): return None
    a = pixels(f)[:, :, 0]; h, w = a.shape
    a = a[:h // 2 * 2, :w // 2 * 2]; a = (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    # specks and frayed edges of the painting are no shapes a printer would cut
    a = blur(a, 4.4) > 0.5; row = lambda y: int((y + PY) / 2 / PY * a.shape[0]); a[row(-117):row(-86)] = True
    a = no_islands(a, 420); a = blur(a.astype(np.float32), 3.4); ink = a > 0.5; mm = 2 * PX / ink.shape[1]
    _sd = blur((distance(~ink, 60) - distance(ink, 60)) * mm, 2.4)
    im = bpy.data.images.new('board-sd', ink.shape[1], ink.shape[0], float_buffer=True, is_data=True)
    q = np.ones((*_sd.shape, 4), np.float32); q[..., :3] = _sd[..., None] / 40 + 0.5; im.pixels.foreach_set(q.ravel()); im.pack()
    return im

def ink(x, y):
    """mm inside the ink at a place on the board"""
    if _sd is None: return -9
    h, w = _sd.shape; return float(_sd[min(h - 1, max(0, int((y + PY) / 2 / PY * h))), min(w - 1, max(0, int((x + PX) / 2 / PX * w)))])

def printed_art():
    """the painting without its pen: thin dark strokes are closed, so that ice meets ice by light and shade; then a little crisper"""
    a = pixels(SOURCE + 'board-art.png')
    def over(q, f, k):
        for ax in (0, 1): q = f.reduce([np.roll(q, d, ax) for d in range(-k, k + 1)])
        return q
    # scraps of night sky left inside the cut outline take the colour of the ice beside them
    night = np.clip((0.22 - blur(a[:, :, :3].max(2) * np.array(0.6) + a[:, :, 1] * 0.4, 1)) * 20, 0, 1); night[:int((-82 + PY) / 2 / PY * len(a))] = 0
    for c in range(3): q = a[:, :, c]; a[:, :, c] = q * (1 - night) + blur(over(q, np.maximum, 14), 3) * 0.8 * night
    for c in range(3):
        q = a[:, :, c]; shut = blur(over(over(q, np.maximum, 3), np.minimum, 3), 0.7); w = np.clip((shut - q - 0.05) * 6, 0, 1) * 0.5
        q = q * (1 - w) + shut * w; a[:, :, c] = np.clip(q + 0.3 * (q - blur(q, 1.0)) + 0.2 * (q - blur(q, 5)), 0, 1)
    # alpha: how thin the ink is. Only the deep water between the far floes is left almost clear
    g = blur(a[:, :, :3] @ np.array([0.2, 0.7, 0.1], np.float32), 3); g[int((-88 + PY) / 2 / PY * len(g)):] = 1; a[:, :, 3] = blur(np.clip((0.30 - g) * 12, 0, 1), 2)
    im = bpy.data.images.new('board-ink', a.shape[1], a.shape[0], alpha=True); im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(np.clip(a, 0, 1).ravel()); im.pack(); return im

def print_mat():
    """ink on the back of the sheet: the picture, a dark line, a white line, a dark line. Under the light places lies white ink, which hides
    what is behind; the blue ones let the lamps through, the deepest are left almost clear"""
    m = bpy.data.materials.new('board.print'); m.use_nodes = True; t = Tree(m); t.n.remove(t.n['Principled BSDF']); out = t.n['Material Output']
    def at(dx=0.0, dy=0.0):
        co = t.add('TexCoord'); mp = t.add('Mapping'); mp.inputs['Scale'].default_value = (10 / 2 / PX, 10 / 2 / PY, 1); mp.inputs['Location'].default_value = (0.5 + dx / 2 / PX, 0.5 + dy / 2 / PY, 0)
        t.to(co.outputs['Object'], mp.inputs[0]); return mp.outputs[0]
    # the four colours sit a hair off the lines
    im = t.add('TexImage'); im.image = printed_art(); im.extension = 'EXTEND'; im.interpolation = 'Cubic'; t.to(at(0.22, -0.16), im.inputs[0])
    ds = t.add('TexImage'); ds.image = shape_field(); ds.extension = 'EXTEND'; ds.interpolation = 'Cubic'; t.to(at(), ds.inputs[0])
    d = t.math('MULTIPLY', t.math('SUBTRACT', ds.outputs[0], 0.5), 40.0)
    lum = t.add('RGBToBW'); t.to(im.outputs[0], lum.inputs[0]); light = t.step(lum.outputs[0], 0.10, 0.55)
    # the painting is soft from near by: frost, bubbles and hair cracks finer than its pixels are laid over it
    frost = t.step(t.noise(8, 12, (1.5, 0.7, 1), 0.78), 0.36, 0.64); vo = t.add('TexVoronoi', feature='DISTANCE_TO_EDGE', Scale=1.0); wob = t.add('TexNoise', Scale=1.6, Detail=8, Roughness=0.65)
    co = t.add('TexCoord').outputs['Object']; t.to(co, wob.inputs['Vector']); bent = t.add('VectorMath', operation='MULTIPLY_ADD'); t.to(wob.outputs[1], bent.inputs[0]); bent.inputs[1].default_value = (0.9, 0.9, 0); t.to(co, bent.inputs[2])
    mp = t.add('Mapping'); mp.inputs['Scale'].default_value = (1.5, 0.7, 1); t.to(bent.outputs[0], mp.inputs[0]); t.to(mp.outputs[0], vo.inputs['Vector'])
    crack = t.math('MULTIPLY', t.math('SUBTRACT', 1.0, t.step(vo.outputs['Distance'], 0.0, 0.034)), t.step(t.noise(0.9, 3), 0.44, 0.66))
    even = t.math('ADD', t.math('ADD', 0.74, t.math('MULTIPLY', frost, 0.42)), t.math('MULTIPLY', crack, 0.55)); hs = t.add('HueSaturation', Saturation=0.96); deep = t.add('Gamma', Gamma=1.45); t.to(im.outputs[0], deep.inputs[0]); t.to(deep.outputs[0], hs.inputs['Color']); t.to(t.math('MULTIPLY', even, 1.12), hs.inputs['Value'])
    # The light of the lamps behind is worked out here and shines from the ink itself: found by chance through the sheet, among the many
    # lamps of the frame, it was lost in pictures of few samples
    v = t.add('TexVoronoi', Scale=10 / 18, Randomness=0.35); v.voronoi_dimensions = '2D'; t.to(t.add('TexCoord').outputs['Object'], v.inputs['Vector'])
    spot = t.math('POWER', t.math('SUBTRACT', 1.0, t.step(v.outputs['Distance'], 0.0, 0.85)), 1.6)
    lamps = t.math('MULTIPLY', t.math('ADD', 0.72, t.math('MULTIPLY', spot, 0.62)), t.math('ADD', 0.45, t.math('MULTIPLY', t.step(t.noise(0.22, 2), 0.34, 0.66), 0.75)))
    flat = t.add('BsdfDiffuse'); lit = t.add('Emission'); t.to(hs.outputs[0], flat.inputs[0])
    sat = t.add('HueSaturation', Value=1.0); t.to(t.math('SUBTRACT', 1.10, t.math('MULTIPLY', light, 0.12)), sat.inputs['Saturation']); t.to(hs.outputs[0], sat.inputs['Color']); t.to(sat.outputs[0], lit.inputs[0])
    t.to(t.math('MULTIPLY', lamps, t.math('SUBTRACT', 1.25, t.math('MULTIPLY', light, 0.60))), lit.inputs[1])
    def plus(a, b): x = t.add('AddShader'); t.to(a, x.inputs[0]); t.to(b, x.inputs[1]); return x.outputs[0]
    none = t.add('BsdfTransparent'); none.inputs[0].default_value = (0, 0, 0, 1)
    picture = plus(t.shader(t.math('SUBTRACT', 0.30, t.math('MULTIPLY', light, 0.22)), flat.outputs[0], none.outputs[0]), lit.outputs[0])
    open_ = t.math('MULTIPLY', im.outputs[1], t.step(d, 1.0, 3.0))
    see = t.add('BsdfTransparent'); see.inputs[0].default_value = (0.55, 0.84, 1.0, 1); picture = t.shader(t.math('MULTIPLY', open_, 0.6), picture, see.outputs[0])
    dim = t.add('BsdfDiffuse'); dim.inputs[0].default_value = (0.035, 0.06, 0.11, 1)
    chalk = t.add('BsdfDiffuse'); chalk.inputs[0].default_value = (0.90, 0.94, 0.97, 1); foil = t.add('BsdfAnisotropic'); foil.inputs[0].default_value = (0.92, 0.95, 0.98, 1); foil.inputs[1].default_value = 0.28
    lit2 = t.add('Emission'); lit2.inputs[0].default_value = (0.85, 0.94, 1, 1); t.to(t.math('MULTIPLY', lamps, 0.42), lit2.inputs[1]); white = plus(t.shader(0.25, chalk.outputs[0], foil.outputs[0]), lit2.outputs[0])
    clear_ = t.add('BsdfTransparent'); clear_.inputs[0].default_value = (0.985, 0.992, 1, 1)
    s = t.shader(t.step(d, -1.22, -1.14), clear_.outputs[0], dim.outputs[0]); s = t.shader(t.step(d, -1.0, -0.92), s, white); s = t.shader(t.step(d, -0.02, 0.06), s, dim.outputs[0]); s = t.shader(t.step(d, 0.16, 0.24), s, picture)
    m.cycles.emission_sampling = 'NONE'
    t.to(s, out.inputs[0]); return m

# ---------------------------------------------------------------- materials

M = {}
def diamonds(m, pitch, high=0.5):
    """small pyramids pressed into a plated plate, `pitch` mm apart"""
    t = Tree(m); sp = t.add('SeparateXYZ'); t.to(t.add('TexCoord').outputs['Object'], sp.inputs[0]); k = 10 / pitch
    u = t.math('MULTIPLY', t.math('ADD', sp.outputs[0], sp.outputs[1]), k * 0.7071); v = t.math('MULTIPLY', t.math('SUBTRACT', sp.outputs[0], sp.outputs[1]), k * 0.7071)
    h = t.math('MINIMUM', t.math('PINGPONG', u, 0.5), t.math('PINGPONG', v, 0.5))
    bp = t.add('Bump', Strength=1.0, Distance=pitch * high * K); t.to(h, bp.inputs['Height']); t.to(bp.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs['Normal']); return m

def materials():
    M.clear()
    # polished sheet; hands and cloths have been on it
    s = clear('sheet', (0.982, 0.997, 0.996, 1), 1.49, 0.012, 0); t = Tree(s); b = t.n['Principled BSDF']
    r = t.math('ADD', 0.008, t.math('MULTIPLY', t.step(t.noise(0.9, 6), 0.5, 0.8), 0.05)); t.to(r, b.inputs['Roughness'])
    scr = t.noise(14, 2, (6, 0.12, 1)); scr2 = t.noise(11, 2, (0.15, 5, 1)); h = t.math('ADD', t.step(scr, 0.70, 0.74), t.step(scr2, 0.71, 0.75))
    bp = t.add('Bump', Strength=0.05, Distance=0.004); t.to(t.math('ADD', t.math('MULTIPLY', h, 0.4), t.math('MULTIPLY', t.noise(0.5, 1), 2.0)), bp.inputs['Height']); t.to(bp.outputs[0], b.inputs['Normal']); M['sheet'] = s
    # turned brass, no two alike: some are fresh and yellow, some brown from years of balls
    m = mat('brass', Metallic=1.0); t = Tree(m); b = t.n['Principled BSDF']; who = t.add('ObjectInfo').outputs['Random']
    col = t.mix(who, (0.94, 0.68, 0.26), (0.77, 0.54, 0.20)); stain = t.step(t.noise(7, 5), 0.48, 0.72); col = t.mix(t.math('MULTIPLY', stain, 0.5), col, (0.36, 0.25, 0.10)); t.to(col, b.inputs['Base Color'])
    t.to(t.math('ADD', t.math('ADD', 0.16, t.math('MULTIPLY', who, 0.12)), t.math('MULTIPLY', t.noise(5, 5), 0.18)), b.inputs['Roughness'])
    rings = t.noise(3, 2, (0.2, 0.2, 40)); bp = t.add('Bump', Strength=0.16, Distance=0.01); t.to(t.math('ADD', rings, t.math('MULTIPLY', t.noise(22, 3), 0.6)), bp.inputs['Height']); t.to(bp.outputs[0], b.inputs['Normal']); M['brass'] = m
    # the nail's knurled foot in its bore: milky, uneven
    m = mat('sleeve', Base_Color=(0.86, 0.87, 0.85, 1), Roughness=0.32, Subsurface_Weight=0.25, Transmission_Weight=0.25); t = Tree(m); b = t.n['Principled BSDF']; b.inputs['Subsurface Radius'].default_value = (0.1, 0.1, 0.1)
    t.to(t.mix(t.step(t.noise(9, 4), 0.42, 0.62), (0.60, 0.58, 0.52), (0.92, 0.93, 0.92)), b.inputs['Base Color']); M['sleeve'] = m
    # rolled stainless strip: drawn along its length, with the dull track of the balls
    m = mat('rail', Base_Color=(0.74, 0.75, 0.76, 1), Metallic=1.0); t = Tree(m); b = t.n['Principled BSDF']; g = t.add('NewGeometry').outputs['Position']; sp = t.add('SeparateXYZ'); t.to(g, sp.inputs[0]); z = sp.outputs['Z']
    track = t.math('SUBTRACT', 1.0, t.step(t.math('ABSOLUTE', t.math('SUBTRACT', z, 0.95)), 0.10, 0.42)); mottled = t.noise(3.2, 5)
    t.to(t.math('ADD', t.math('ADD', 0.13, t.math('MULTIPLY', track, 0.16)), t.math('MULTIPLY', mottled, 0.12)), b.inputs['Roughness'])
    t.to(t.mix(t.math('MULTIPLY', track, 0.6), (0.78, 0.79, 0.80), (0.52, 0.52, 0.53)), b.inputs['Base Color'])
    bp = t.add('Bump', Strength=0.12, Distance=0.006); t.to(t.noise(5, 3, (0.4, 0.4, 24)), bp.inputs['Height']); t.to(bp.outputs[0], b.inputs['Normal']); M['rail'] = m
    M['zinc'] = rough(mat('board.zinc', Base_Color=(0.74, 0.77, 0.80, 1), Metallic=1.0), 0.18, 0.40, 8)
    M['chrome'] = rough(mat('board.chrome', Base_Color=(0.86, 0.87, 0.88, 1), Metallic=1.0), 0.05, 0.16, 5)
    M['hole'] = mat('board.hole', Base_Color=(0.004, 0.004, 0.005, 1), Roughness=0.6)
    M['pit'] = rough(mat('board.pit', Base_Color=(0.30, 0.31, 0.33, 1), Metallic=1.0), 0.3, 0.5, 9)
    M['silver'] = diamonds(rough(mat('board.silver', Base_Color=(0.66, 0.72, 0.80, 1), Metallic=1.0), 0.16, 0.30, 3), 2.6)
    M['black'] = rough(bump(mat('board.black', Base_Color=(0.010, 0.011, 0.013, 1)), 26, 0.12, 0.006, 3), 0.22, 0.46, 1.7)
    M['matt'] = bump(mat('board.matt', Base_Color=(0.022, 0.023, 0.026, 1), Roughness=0.62), 40, 0.25, 0.006, 3)
    M['navy'] = rough(bump(mat('board.navy', Base_Color=(0.045, 0.085, 0.19, 1), Metallic=0.75), 24, 0.10, 0.006, 3), 0.26, 0.46, 1.1)
    M['ice'] = bump(clear('board.ice', (0.66, 0.87, 1.0, 1), 1.49, 0.03, 0), 2.6, 0.5, 0.03, 3, (1.6, 0.5, 1))
    M['clear'] = clear('board.clear', (0.95, 0.98, 1, 1), 1.49, 0.025, 0.08)
    M['frost'] = clear('board.frost', (0.93, 0.97, 1, 1), 1.49, 0.30, 0.1)
    M['water'] = bump(clear('board.water', (0.62, 0.92, 0.95, 1), 1.45, 0.06, 0), 2.2, 0.8, 0.06, 3, (0.5, 1.8, 1))
    M['pcb'] = rough(mat('board.pcb', Base_Color=(0.70, 0.73, 0.71, 1)), 0.35, 0.5, 3)
    M['silk'] = mat('board.silk', Base_Color=(0.05, 0.06, 0.07, 1), Roughness=0.5)
    M['pack'] = mat('board.pack', Base_Color=(0.84, 0.84, 0.80, 1), Roughness=0.4)
    M['lit'] = lit_sheet('bar.lit', 7, 9, 0.15)
    # the lens is a little milky, so that the lamps behind it melt into a band
    m = M['lens'] = clear('board.lens', (0.80, 0.95, 1.0, 1), 1.49, 0.10, 0.05); t = Tree(m); out = t.n['Material Output']; was = out.inputs[0].links[0].from_socket
    haze = t.add('BsdfTranslucent'); haze.inputs[0].default_value = (0.70, 0.92, 1.0, 1); t.to(t.shader(0.28, was, haze.outputs[0]), out.inputs[0])
    M['gold'] = rough(mat('board.gold', Base_Color=(0.86, 0.60, 0.24, 1), Metallic=1.0), 0.10, 0.30, 6)
    M['wire'] = [mat('wire%d' % i, Base_Color=(*c, 1), Roughness=0.42) for i, c in enumerate([(0.02, 0.02, 0.022), (0.35, 0.36, 0.37), (0.16, 0.03, 0.025), (0.03, 0.05, 0.14), (0.62, 0.62, 0.58)])]
    M['rubber'] = bump(mat('board.rubber', Base_Color=(0.016, 0.016, 0.017, 1), Roughness=0.72), 34, 0.3, 0.008, 4)

# ---------------------------------------------------------------- what the balls run on

def rails():
    """two stainless strips on edge, each held by a moulded foot; the outer one leans against a black carrier with clips"""
    outer = arc(0, -HIGH, 213, -16.26, 0, 10) + arc(0, HIGH, 213, 0, 180, 120) + arc(0, -HIGH, 213, 180, 253.74, 50)
    strip = [(-0.0, 0.05), (0.95, 0.05), (1.0, 17.0), (0.93, 17.3), (0.72, 17.48), (0.5, 17.52), (0.28, 17.48), (0.07, 17.3), (0.0, 17.0)]
    sweep('rail.outer', outer, strip, M['rail'])
    sweep('rail.carrier', outer, [(1.15, -2), (13, -2), (13, 13.6), (12.2, 14.4), (4.2, 14.4), (3.4, 15.6), (1.7, 15.6), (1.15, 15.1)], M['black'])
    left = arc(0, HIGH, 199.5, 143.13, 180, 30) + arc(0, -HIGH, 199.5, 180, 264.26, 60)
    thin = [(-0.42, 0.05), (0.42, 0.05), (0.5, 16.7), (0.44, 17.0), (0.22, 17.17), (-0.22, 17.17), (-0.44, 17.0), (-0.5, 16.7)]
    sweep('rail.inner', left, thin, M['rail'])
    # feet of clear resin with a gap to the strip, pinned to the sheet
    for s in (-1, 1): sweep('rail.foot', left[1:-1], [(s * 0.6, 0.02), (s * 1.6, 0.02), (s * 1.5, 0.7), (s * 1.2, 1.0), (s * 0.6, 1.0)][::s], M['clear'])
    right = arc(0, -HIGH, 199.5, -84.26, -36.87, 40)
    sweep('rail.right', right, strip, M['rail'])

    # clips over the carrier, not quite evenly set
    for i, a in enumerate([-8, 12, 27, 41, 56, 70, 84, 97, 111, 126, 139, 152, 166, 179, 192, 205, 218, 231, 244]):
        a = math.radians(a + random.uniform(-1.5, 1.5)); cy = HIGH if math.sin(a) > 0 else -HIGH
        o = box('clip', 0.9, 3.9, -2.6, 2.6, 15.2, 16.5, M['black'], 0.35); o.location = ((213 + 2.4) * math.cos(a) * K, (cy + (213 + 2.4) * math.sin(a)) * K, 15.9 * K); o.rotation_euler = (0, 0, a)

    # the flap at the rail's end: a leaf of spring steel, folded round a pin
    w = next(w for w in B['walls'] if w.get('flap')); a, b = Vector((w['x0'], w['y0'])), Vector((w['x1'], w['y1'])); d = (b - a).normalized(); n = Vector((-d.y, d.x))
    leaf = [tuple(a + (b - a) * t + n * (0.35 * math.sin(PI * t))) for t in [i / 12 for i in range(13)]]
    sweep('flap', leaf, [(-0.18, 1.2), (0.18, 1.2), (0.18, 15.6), (-0.18, 15.6)], M['chrome'])
    lathe('pin', [(1.0, 0), (1.0, 16.6), (0.8, 17.0), (0.001, 17.1)], M['zinc'], (a.x - n.x * 0.2, a.y - n.y * 0.2, 0), 24)
    c = a - d * 5.4 - n * 1.6
    plate('flap.foot', [tuple(c + d * u + n * v) for u, v in ((-7, -3.4), (3.6, -3.4), (5.6, -1), (5.6, 1.4), (-7, 1.4))], 0.05, 2.6, M['black'], 0.4, corner=1.2)
    pan(c.x - d.x * 3 - n.x, c.y - d.y * 3 - n.y, 2.5, 1.9)

    # the stop: a block of rubber let into the rail where a ball shot too hard arrives
    stop = arc(0, HIGH, 213, 13.5, 21.5, 8)
    sweep('stop', stop, [(-0.25, 1), (4.5, 1), (4.5, 15.9), (3.8, 16.6), (0.5, 16.6), (-0.25, 15.9)], M['rubber'])

    # the lane below the muzzle: a block with the throat the balls come out of
    lane = arc(0, -HIGH, 206.3, 233.6, 263.0, 24)
    sweep('lane', lane, [(-6.2, 0.1), (6.2, 0.1), (6.2, 13.2), (5.4, 14.2), (-5.4, 14.2), (-6.2, 13.2)], M['black'])
    for a in (238, 247, 257): p = arc(0, -HIGH, 206.3, a, a, 1)[0]; pan(p[0], p[1], 14.0, 2.4)
    for a in (242.5, 252): sweep('groove', arc(0, -HIGH, 206.3, a - 2.6, a + 2.6, 6), [(-2.4, 14.15), (2.4, 14.15), (2.4, 14.3), (-2.4, 14.3)], M['hole'])

def nails():
    """turned pins with a round head. Four of them were modelled; tone, lean and depth differ from pin to pin"""
    kinds = []
    for i in range(5):
        r = 2.1 * random.uniform(0.975, 1.02); w = 0.95 * random.uniform(0.985, 1.01); q = random.uniform(-0.15, 0.15); f = random.uniform(0, 0.25)
        head = [(w, -8.8), (w, 14.2), (w + 0.12, 14.55), (w + 0.55, 14.85), (r * 0.86, 15.15 + q), (r * 0.97, 15.55 + q)]
        head += [(r * math.cos(a), 16.0 + q + (2.05 - f) * math.sin(a)) for a in [PI / 2 * j / 9 for j in range(9)]] + [(r * 0.09, 18.03 + q - f), (0.001, 18.05 + q - f)]
        o = lathe('nail', head, M['brass'], n=28); s = lathe('sleeve', [(1.0, -9.7), (1.06, -5), (1.18, -2.4), (1.22, -0.5), (1.40, 0.02), (1.30, 0.25), (1.22, 1.2), (1.12, 1.45), (0.9, 1.5)], M['sleeve'], n=20)
        # knurled: the foot is not round
        for v in s.data.vertices:
            k = 1 + 0.05 * noise.noise((v.co.x * 40, v.co.y * 40, v.co.z * 9)); v.co.x *= k; v.co.y *= k
        kinds.append((o, s))
    for i, p in enumerate(B['nails']):
        o, s = kinds[i % 5] if i < 5 else random.choice(kinds)
        # each leans as the balls feel it
        up = -math.atan(p.get('ty', DATA['nail']['lift'])); side = math.atan(p.get('tx', 0)); at = (p['x'], p['y'], random.uniform(-0.12, 0.12)); turn = random.random() * 6
        rot = (Matrix.Rotation(up, 3, 'X') @ Matrix.Rotation(side, 3, 'Y') @ Matrix.Rotation(turn, 3, 'Z')).to_euler()
        a = o if i < 5 else twin(o, at); a.location = [c * K for c in at]; a.rotation_euler = rot; a.name = f'NAIL.{i}'
        b = s if i < 5 else twin(s, at); b.location = [c * K for c in at]; b.rotation_euler = rot; b.name = f'sleeve.{i}'

def wheels():
    """the windmill: a clear disc before a small stepped drum, on a metal eye that turns on a nail; balls pass behind the disc"""
    for i, w in enumerate(B['wheels']):
        R = w['r']; at = (w['x'], w['y'], 0)
        with layer('move'):
            tint = clear('wheel', (0.86, 0.95, 1, 1), 1.55, 0.02, 0.05)
            body = lathe(f'WHEEL.{i}', [(4.2, 12.4), (R - 1.0, 12.8), (R - 0.35, 12.9), (R - 0.05, 13.3), (R, 14.2), (R - 0.1, 15.2), (R - 0.5, 15.7), (R - 1.5, 15.7), (R - 2.0, 15.2), (R - 2.3, 14.55), (8.6, 14.3), (8.2, 14.9), (6.9, 15.0), (6.5, 14.4), (4.2, 14.3), (4.2, 12.4)], tint, at, 72)
            parts = []
            # behind the disc a small stepped drum, which is all that the balls strike
            tip, hub = w['tip'], w['hub']
            for k in range(w['vanes']):
                a = 2 * PI * k / w['vanes']; b = PI / w['vanes']
                out = [(hub * math.cos(-b * 0.9) - 0.6, hub * math.sin(-b * 0.9)), (hub * math.cos(b * 0.35), hub * math.sin(b * 0.35)), (tip * 0.985, tip * 0.18), (tip, tip * 0.06), (tip * 0.95, -tip * 0.05), (hub * 0.96, -tip * 0.16)]
                v = plate('vane', out + [(2.6, 1.2), (2.6, -1.2)], 2.6, 12.45, tint, 0.3, corner=0.3); parts.append(v); v.rotation_euler = (0, 0, a)
                v = solid('foil', [(4.4, 0, 14.4), (6.3, -1.5, 14.35), (12.0, 0, 14.35), (6.3, 1.5, 14.35), (6.3, 0, 15.6)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)], M['chrome'], bevel=0.12, angle=0.2); parts.append(v); v.rotation_euler = (0, 0, a + PI / 6)
            parts.append(lathe('drum', [(3.0, 2.4), (hub - 0.35, 2.4), (hub, 2.8), (hub, 12.0), (hub - 0.4, 12.4), (3.0, 12.4)], tint, n=48))
            parts.append(lathe('hub', [(3.0, 1.2), (4.1, 1.5), (4.1, 14.6), (3.7, 15.2), (2.6, 15.5), (2.3, 15.2), (2.3, 13), (1.2, 12.9)], M['chrome'], n=40))
            parts.append(lathe('eye', [(4.9, 2.6), (4.9, 3.6), (3.9, 3.7), (3.9, 2.6)], M['navy'], n=40))
            for o in parts: o.parent = body
            p = lathe(f'WHEEL.{i}.nail', [(1.0, -8), (1.0, 16.2), (1.2, 16.5), (2.0, 16.8), (2.3, 17.4), (2.2, 18), (1.7, 18.6), (0.9, 18.9), (0.001, 19)], M['brass'], at, 32); p.rotation_euler = (-0.02, 0.01, 0)
        lathe('washer', [(3.4, 0.05), (3.4, 0.7), (3.1, 0.95), (1.1, 0.95)], M['zinc'], at, 32)

# ---------------------------------------------------------------- the sheet

def slot(x0, y0, x1, y1, a, b):
    """a slit along a line, from a to b above it"""
    d = Vector((x1 - x0, y1 - y0)).normalized(); n = Vector((-d.y, d.x)); n = n if n.y > 0 else -n
    return [(x0 + n.x * a, y0 + n.y * a), (x1 + n.x * a, y1 + n.y * a), (x1 + n.x * b, y1 + n.y * b), (x0 + n.x * b, y0 + n.y * b)]

# the way out: as wide as the gap the rails leave
OUT = [(-24.5, -227), (24.5, -227), (28.2, -222), (29.2, -214.5), (26.6, -211.6), (-26.6, -211.6), (-29.2, -214.5), (-28.2, -222)]

def holes():
    """where balls leave the board: the sheet is cut there and a black chute runs back"""
    out = []
    for m in B['mouths']:
        x0, x1, y = m['x0'], m['x1'], m['y']
        if m['id'] == 'heso': out.append([(x0 + 1.4, y - 13.2), (x1 - 1.4, y - 13.2), (x1 - 0.6, y + 1.5), (x0 + 0.6, y + 1.5)])
        elif m['id'] == 'side': out.append([(x0 + 1.4, y - 10.2), (x1 - 1.4, y - 10.2), (x1 - 0.6, y + 1), (x0 + 0.6, y + 1)])
        elif m['id'] == 'out': out.append(OUT)
        elif m.get('door'): w = next(w for w in B['walls'] if w.get('door') == m['door']); out.append(slot(w['x0'], w['y0'], w['x1'], w['y1'], -13.5, 1.6))
    return out

def sheet():
    cut = holes(); edge = field(224, 80)
    plate('board', edge, BACK, 0, M['sheet'], 0.35, holes=[INNER, *cut], corner=0)
    # the print is part of the sheet: it lies a hair inside its back, so no air comes between
    c = bpy.data.curves.new('print', 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'FRONT'
    for ring in (field(223.5, 80), grown(INNER, 0.8), *[grown(q, 0.7) for q in cut]):
        s = c.splines.new('POLY'); s.points.add(len(ring) - 1); s.use_cyclic_u = True
        for p, (x, y) in zip(s.points, ring): p.co = (x * K, y * K, 0, 1)
    lamp(obj(bpy.data.objects.new('print', c), print_mat() if os.path.exists(SOURCE + 'board-art.png') else mat('grey'), (0, 0, BACK + 0.03)), 'board')
    for q in cut:
        # chutes: four walls and a floor, black
        o = grown(q, 1.6)
        plate('chute', o, -40, BACK - 0.05, M['black'], 0.3, holes=[q]); plate('chute.end', o, -41, -39.5, M['hole'], 0.2)

def out_hole():
    """the way out: one deep black moulding under the rails' ends, with a soft bezel, a sloping floor and ribs that keep hands out"""
    under = arc(0, -HIGH, 224, 253, 281, 20)
    plate('out.apron', under + [(41.5, -212.6), (31.6, -213.0), (24, -209.2), (-24, -209.2), (-31.6, -212.8), (-60.5, -206.9), (-64.5, -213)], 0.05, 12.6, M['black'], 1.1, holes=[grown(OUT, 0.9)], corner=0.8, res=4)
    # above the hole the moulding is only a lip, so that balls run over it
    plate('out.rim', grown(OUT, 2.0), 12.0, 13.5, M['black'], 0.6, holes=[grown(OUT, 0.5)], corner=1.2)
    solid('out.floor', [(-29, -227.4, 12), (29, -227.4, 12), (29, -225.6, -10), (-29, -225.6, -10), (29, -219, -38), (-29, -219, -38)], [(0, 1, 2, 3), (3, 2, 4, 5)], M['matt'])
    for i in range(-4, 5):
        x = i * 5.7
        solid('out.rib', [(x - 0.45, -227.3, 7), (x + 0.45, -227.3, 7), (x + 0.4, -223.6, 5.2), (x - 0.4, -223.6, 5.2), (x - 0.6, -226, -30), (x + 0.6, -226, -30), (x + 0.5, -212, -30), (x - 0.5, -212, -30), (x - 0.5, -212, -20), (x + 0.5, -212, -20)],
              [(0, 1, 2, 3), (3, 2, 9, 8), (8, 9, 6, 7), (0, 3, 8, 7, 4), (1, 5, 6, 9, 2), (4, 7, 6, 5), (0, 4, 5, 1)], M['black'], bevel=0.2)

def display(x, y, z, turn):
    """the small lamps and figures the rules ask for: a smoked window over a tiny board, all dark"""
    top = [box('show.frame', -9.5, 9.5, -5, 5, 0, 1.3, M['black'], 0.4), box('show.window', -8.4, 8.4, -3.9, 3.9, 1.1, 1.75, clear('smoke', (0.30, 0.16, 0.16, 1), 1.49, 0.03, 0.05), 0.25)]
    pale = mat('show.seg', Base_Color=(0.50, 0.44, 0.42, 1), Roughness=0.6)
    for cx in (-5.4, -1.2):
        for a, b, w, h in ((0, 2.3, 1.7, .42), (0, 0, 1.7, .42), (0, -2.3, 1.7, .42), (-1.05, 1.15, .42, 1.8), (1.05, 1.15, .42, 1.8), (-1.05, -1.15, .42, 1.8), (1.05, -1.15, .42, 1.8)): top.append(box('show.seg', cx + a - w / 2, cx + a + w / 2, b - h / 2, b + h / 2, 0.85, 1.32, pale, 0.05))
    for i in range(8): top.append(lathe('show.dot', [(0.55, 0.9), (0.55, 1.2), (0.001, 1.34)], pale, (2.6 + (i % 4) * 1.55, 1.3 - (i // 4) * 2.6, 0), 16))
    e = bpy.data.objects.new('show', None); bpy.context.collection.objects.link(e); e['layer'] = 'base'; e.location = (x * K, y * K, z * K); e.rotation_euler = (0, 0, turn)
    for o in top: o.parent = e

def corner():
    """the lower right, where no ball comes: a black cover with the lamps the rules ask for, unlit"""
    a = arc(0, -HIGH, 200.7, -83, -36.87, 40); b = arc(0, -HIGH, 223, -29, -81, 40)
    wall = next(w for w in B['walls'] if abs(w['x0'] - 204) < 0.01); p, q = Vector((wall['x1'], wall['y1'])), Vector((wall['x0'], wall['y0'])); d = (q - p).normalized(); n = Vector((d.y, -d.x))
    ring = a[:-1] + [tuple(p + n * 0.9), tuple(q + n * 0.9), (213.5, -78)] + b
    plate('corner', ring, 0.05, 13.5, M['black'], 0.8)
    plate('corner.top', grown(ring, -2.6), 13.0, 14.6, M['black'], 0.5)
    # the straight edge the balls roll off
    sweep('corner.edge', [tuple(p), tuple(q)], [(0.0, 0.2), (1.1, 0.2), (1.1, 15.6), (0.8, 16.2), (0.2, 16.2), (0.0, 15.8)], M['clear'])
    def on(t, rr=209.6): return arc(0, -HIGH, rr, t, t, 1)[0]
    for t in (-80, -58.5, -33): q = on(t); lathe('sink', [(4.4, 14.61), (3.9, 14.66), (3.5, 14.4), (3.4, 13.8)], M['black'], (*q, 0), 32); pan(*q, 13.9, 2.5)
    q = on(-46); o = prints.put('sticker-model', *q, 14.68, 'silk', 0.72, rot=math.radians(44))
    q = on(-39); q = on(-71); o = prints.put('sticker-lot', *q, 14.70, 'paper', 0.62, rot=math.radians(20))
    display(*on(-64.4, 208.8), 14.6, math.radians(26))

def letters():
    """small words on the back of the sheet"""
    for x, y, turn in ((-48, -201.5, 0.22), (48, -201.5, -0.22)): lamp(prints.put('out', x, y, BACK + 0.12, 'lit', 0.80, 0.5, rot=turn), 'board')

# ---------------------------------------------------------------- behind the sheet

def cells(seeds, box_, stretch=1.0, turn=0.0):
    """voronoi cells, longer along `turn` if stretched"""
    c, s = math.cos(turn), math.sin(turn)
    def to(p): u, v = p[0] * c + p[1] * s, -p[0] * s + p[1] * c; return (u / stretch, v)
    def back(p): u, v = p[0] * stretch, p[1]; return (u * c - v * s, u * s + v * c)
    q = [to(p) for p in seeds]; x0, y0, x1, y1 = box_; out = []
    for i, a in enumerate(q):
        poly = [to(p) for p in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        near = sorted((j for j in range(len(q)) if j != i), key=lambda j: (q[j][0] - a[0]) ** 2 + (q[j][1] - a[1]) ** 2)[:26]
        for j in near:
            b = q[j]; nx, ny = b[0] - a[0], b[1] - a[1]; m = (nx * (a[0] + b[0]) + ny * (a[1] + b[1])) / 2; new = []
            for k in range(len(poly)):
                p, r = poly[k - 1], poly[k]; dp, dr = p[0] * nx + p[1] * ny - m, r[0] * nx + r[1] * ny - m
                if (dp < 0) != (dr < 0): t = dp / (dp - dr); new.append((p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t))
                if dr < 0: new.append(r)
            poly = new
            if len(poly) < 3: break
        if len(poly) >= 3: out.append((seeds[i], [back(p) for p in poly]))
    return out

def cut_ice(name, seeds, box_, keep, low, high, m, stretch=1.0, turn=0.0, back=2.2, edge=0.35, tilt=0.35, inset=(0.45, 0.8)):
    """a moulded relief of cut ice: every stone has its own table, tilt and height, and all share their valleys"""
    index = {}; vs = []; fs = []; bot = {}
    def v(x, y):
        k = (round(x, 2), round(y, 2))
        if k not in index: index[k] = len(vs); vs.append((x, y, low + 1.6 * noise.noise((x * 0.06, y * 0.06, 3))))
        return index[k]
    rim = {}
    for seed, poly in cells(seeds, box_, stretch, turn):
        if not keep(*seed) or len(poly) < 3 or not all(in_field(*p, 223) and not inside(p, INNER) for p in poly): continue
        ring = []
        for p in poly:
            k = v(*p)
            if k not in ring: ring.append(k)
        if len(ring) < 3: continue
        cx = sum(vs[k][0] for k in ring) / len(ring); cy = sum(vs[k][1] for k in ring) / len(ring); size = math.sqrt(sum((vs[k][0] - cx) ** 2 + (vs[k][1] - cy) ** 2 for k in ring) / len(ring))
        f = random.uniform(*inset); gx, gy = random.gauss(0, tilt), random.gauss(0, tilt); h = low + (high - low) * random.uniform(0.35, 1) * min(1, size / 7); ox, oy = random.uniform(-.12, .12) * size, random.uniform(-.12, .12) * size
        top = []
        for k in ring:
            x, y = cx + ox + (vs[k][0] - cx) * f, cy + oy + (vs[k][1] - cy) * f; top.append(len(vs)); vs.append((x, y, max(low + 0.6, h + gx * (x - cx) + gy * (y - cy))))
        n = len(ring)
        for i in range(n): a, b = ring[i], ring[(i + 1) % n]; fs.append((a, b, top[(i + 1) % n], top[i])); rim[(a, b)] = rim.get((a, b), 0) + 1
        fs.append(tuple(top))
        for k in ring:
            if k not in bot: bot[k] = len(vs); vs.append((vs[k][0], vs[k][1], low - back))
        fs.append(tuple(bot[k] for k in reversed(ring)))
    for a, b in list(rim):
        if (b, a) not in rim: fs.append((b, a, bot[a], bot[b]))
    # tables are planes only by three corners: let blender cut them
    return solid(name, vs, fs, m, bevel=edge, segs=2, angle=0.12)

def spread(box_, n, gap, ok):
    """seeds not nearer than `gap`"""
    out = []; tries = 0
    while len(out) < n and tries < n * 60:
        tries += 1; p = (random.uniform(box_[0], box_[2]), random.uniform(box_[1], box_[3]))
        if ok(*p) and all((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 > gap * gap for q in out): out.append(p)
    return out

def lit_sheet(name, power, pitch, low=0.35):
    """a diffuser over a board of lamps: brighter over each of them. One wide dim light instead of hundreds of tiny fierce ones, which
    no picture with few samples catches (and which `sample_clamp_indirect` cuts off)"""
    m = mat(name, Base_Color=(0.8, 0.82, 0.82, 1), Roughness=0.5); t = Tree(m); b = t.n['Principled BSDF']; b.inputs['Emission Color'].default_value = (1, 1, 1, 1)
    v = t.add('TexVoronoi', Scale=10 / pitch, Randomness=0.35); v.voronoi_dimensions = '2D'; t.to(t.add('TexCoord').outputs['Object'], v.inputs['Vector'])
    spot = t.math('POWER', t.math('SUBTRACT', 1.0, t.step(v.outputs['Distance'], 0.0, 0.75)), 2.2)
    t.to(t.math('MULTIPLY', t.math('ADD', low, t.math('MULTIPLY', spot, 2.0)), power), b.inputs['Emission Strength']); m.cycles.emission_sampling = 'NONE'; return m

def led_board(name, ring, z, step, power):
    """a printed circuit board and the diffuser before its lamps, held on posts"""
    plate(name, ring, z - 1.6, z, M['pcb'], 0.1, corner=1.5)
    o = plate(name + '.light', grown(ring, -2), z + 5, z + 6, lit_sheet(name + '.lit', power, step), 0.1, corner=3); lamp(o, 'board')

_heads = {}
def pan(x, y, z, r, m=None):
    """a pan head screw; the wings of the recess grow narrower towards its bottom"""
    m = m or M['zinc']; key = m.name
    if key not in _heads:
        n = 38; vs = []; fs = []
        def high(u, v):
            q = math.hypot(u, v); h = 0.60 * (1 - max(0, q - 0.12) ** 2.6 * 0.62); deep = 0
            for a, b in ((abs(u), abs(v)), (abs(v), abs(u))): deep = max(deep, min((0.135 - b) * 5, (0.60 - a) * 2.2, 0.36))
            return h - deep
        for j in range(n + 1):
            for i in range(n + 1):
                # square to disc, so that no corner is left
                a, b = 2 * i / n - 1, 2 * j / n - 1; u, v = a * math.sqrt(1 - b * b / 2), b * math.sqrt(1 - a * a / 2); vs.append((u * 3, v * 3, high(u, v) * 3))
        for j in range(n):
            for i in range(n): a = j * (n + 1) + i; fs.append((a, a + 1, a + n + 2, a + n + 1))
        rim = [i for i in range(n + 1)] + [j * (n + 1) + n for j in range(1, n + 1)] + [n * (n + 1) + i for i in range(n - 1, -1, -1)] + [j * (n + 1) for j in range(n - 1, 0, -1)]
        k = len(vs); vs += [(vs[i][0] * 0.985, vs[i][1] * 0.985, -0.1) for i in rim]; fs += [(rim[i], k + i, k + (i + 1) % len(rim), rim[(i + 1) % len(rim)]) for i in range(len(rim))]
        o = solid('screw', vs, fs, m); o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=0.95); _heads[key] = o.data; bpy.data.objects.remove(o)
    o = obj(bpy.data.objects.new('screw', _heads[key]), None, (x, y, z)); o.scale = [r / 3 * random.uniform(0.985, 1.015)] * 3; o.rotation_euler = (random.gauss(0, .015), random.gauss(0, .015), random.random() * PI); return o

def post(x, y, deep=-46, r=4.2):
    """a pillar behind the sheet and the countersunk screw that holds it: its head lies flush, nothing may stand in the balls' way"""
    lathe('post', [(r + 0.9, deep), (r + 0.1, BACK - 0.25), (r * 0.62, BACK - 0.05), (r * 0.62, BACK - 6)], M['frost'], (x, y, 0), 36)
    o = pan(x, y, -0.62, 3.1); o.scale[2] *= 0.35; o.rotation_euler[0] = o.rotation_euler[1] = 0
    lathe('shank', [(1.5, -17), (1.5, -2.2), (3.05, -0.66), (3.05, -0.62)], M['zinc'], (x, y, 0), 28)

def chain(path, r, m, z):
    """an anchor chain of plated resin: links with a stud, every other one on edge"""
    link = None; d = 0; at = 0; pts = [Vector(p) for p in path]
    lens = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]; total = sum(lens); pitch = r * 3.55; k = int(total / pitch)
    def where(s):
        for i, l in enumerate(lens):
            if s <= l or i == len(lens) - 1: t = s / l; p = pts[i].lerp(pts[i + 1], t); u = (pts[i + 1] - pts[i]).normalized(); return p, u
            s -= l
    oval = [(math.cos(a) * r * 1.35 + (r * 1.1 if math.cos(a) > 0 else -r * 1.1), math.sin(a) * r * 1.45, 0) for a in [2 * PI * i / 24 + PI / 24 for i in range(24)]]
    c = bpy.data.curves.new('link', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r * 0.52 * K; c.bevel_resolution = 4; s = c.splines.new('POLY'); s.points.add(23); s.use_cyclic_u = True
    for p, q in zip(s.points, oval): p.co = (*[v * K for v in q], 1)
    s = c.splines.new('POLY'); s.points.add(1); s.points[0].co = (0, -r * 1.4 * K, 0, 1); s.points[1].co = (0, r * 1.4 * K, 0, 1)
    for i in range(k + 1):
        p, u = where(i * pitch); a = math.atan2(u.y, u.x); o = obj(bpy.data.objects.new('link', c), m if i == 0 else None, (p.x, p.y, z + random.uniform(-0.4, 0.4)))
        o.rotation_euler = (Matrix.Rotation(a, 3, 'Z') @ Matrix.Rotation((0.45 if i % 2 else PI / 2 + 0.45) + random.gauss(0, 0.06), 3, 'X')).to_euler()

def hole_left(y):
    """the left edge of the hole in the middle at a height"""
    left = [p for p in INNER if p[0] <= 0]; left = sorted(left, key=lambda p: p[1])
    for a, b in zip(left, left[1:]):
        if a[1] <= y <= b[1]: return a[0] + (b[0] - a[0]) * (y - a[1]) / max(1e-6, b[1] - a[1])
    return -46 if y < 0 else 0

def hull():
    """dark plates like a ship's side behind the clear strip on the left and over the top: laps, rivets, portholes"""
    outer = field(222, 60); hole = grown(INNER, 1.5)
    plate('hull.base', outer, -66, -64, M['navy'], 0.3, holes=[hole])
    strakes = [(-49, -14, 150, -40), (-14, 40, 150, -36.5), (40, 104, 150, -40), (104, 163, 150, -37)]
    for y0, y1, _, z in strakes:
        ys = [y0 + (y1 + 2.5 - y0) * i / 8 for i in range(9)]
        plate('strake', [(-math.sqrt(219 ** 2 - max(0, abs(y) - HIGH) ** 2), y) for y in reversed(ys)] + [(hole_left(y) - 1.6, y) for y in ys], z - 2, z, M['navy'], 0.5)
    rivet = None
    for y0, y1, _, z in strakes:
        x = -216
        for y in (y0 + 3.4, y1 - 2.2):
            x = -214
            while x < -137:
                if in_field(x, y, 214) and ink(x, y) < 6:
                    h = z + 0.0
                    if not rivet: rivet = lathe('rivet', [(1.35, 0), (1.25, 0.45), (0.85, 0.85), (0.001, 1.0)], M['navy'], (x, y, h), 16)
                    else: twin(rivet, (x + random.uniform(-.1, .1), y, h))
                x += 6.1

def porthole(x, y, z, r=9.0):
    ring = [(r * 0.78, 0.5), (r * 0.80, 2.6), (r * 0.9, 3.2), (r * 1.06, 3.0), (r * 1.18, 1.9), (r * 1.22, 0)]
    lathe('port', ring, M['chrome'], (x, y, z), 56)
    lathe('port.lens', [(r * 0.8, 0.8), (r * 0.72, 1.9), (r * 0.5, 2.9), (r * 0.25, 3.4), (0.001, 3.5)], clear('port.amber', (1.0, 0.52, 0.10, 1), 1.5, 0.08, 0.2), (x, y, z), 40)
    lamp(lathe('port.lamp', [(r * 0.5, 0), (r * 0.5, 0.1), (0.001, 0.12)], glow('port', (1, 0.9, 0.75), 6), (x, y, z - 1.6), 24), 'board')
    lathe('port.back', [(r * 0.86, -5), (r * 0.86, 0.6), (r * 0.8, 0.6), (r * 0.8, -4.5), (0.001, -4.5)], M['pack'], (x, y, z), 32)
    for i in range(6): a = PI / 3 * i + 0.3; lathe('bolt', [(0.8, 0), (0.75, 0.5), (0.4, 0.8), (0.001, 0.85)], M['zinc'], (x + r * 1.05 * math.cos(a), y + r * 1.05 * math.sin(a), z + 2.7), 12)

def wires(pts, n, r=0.55):
    """a bundle, tied"""
    for i in range(n):
        ox, oy, oz = random.uniform(-1.3, 1.3), random.uniform(-1.3, 1.3), random.uniform(-1, 1)
        tube('wire', [(x + ox + random.uniform(-.5, .5), y + oy + random.uniform(-.5, .5), z + oz) for x, y, z in pts], r, M['wire'][(i * 7 + n) % len(M['wire'])])

def ripples(nx=200, ny=105):
    """open water: a plate of moulded waves, small at the horizon and wide before the player"""
    vs = []; fs = []; v = Vector
    for j in range(ny + 1):
        y = -226 + (226 - 112) * (j / ny) ** 0.85; w = math.sqrt(max(1, 221 ** 2 - (min(0, y + HIGH)) ** 2)); s = 0.45 + 1.25 * ((-112 - y) / 114)
        for i in range(nx + 1):
            x = -w + 2 * w * i / nx; q = 0
            for f, a in ((0.050, 1.0), (0.13, 0.42)): n = noise.noise(v((x * f / s, y * f * 3.6 / s + 0.4 * math.sin(x * 0.04), f * 90))); q += a * (1 - abs(n) * 2.6)
            vs.append((x, y, -17.5 + 1.5 * s * q))
    k = nx + 1; top = len(vs)
    for j in range(ny):
        for i in range(nx): a = j * k + i; fs.append((a, a + 1, a + k + 1, a + k))
    rim = list(range(k)) + [j * k + nx for j in range(1, ny + 1)] + [ny * k + i for i in range(nx - 1, -1, -1)] + [j * k for j in range(ny - 1, 0, -1)]
    vs += [(vs[i][0], vs[i][1], -23.0) for i in rim]; n = len(rim); fs += [(rim[i], top + i, top + (i + 1) % n, rim[(i + 1) % n]) for i in range(n)]; fs.append(tuple(top + i for i in reversed(range(n))))
    o = solid('water', vs, fs, M['water']); o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=1.2)

def light_bar(ax, ay, bx, by, w, z, m, lamps=True):
    """lamps behind a ribbed lens: a plated tray with a row of LEDs, the lens drawn out to a point at its far end"""
    a, b = Vector((ax, ay)), Vector((bx, by)); L = (b - a).length; turn = math.atan2(b.y - a.y, b.x - a.x); parts = []
    out = [(0, -w * 0.32), (w * 0.18, -w / 2), (L * 0.62, -w / 2), (L, -w * 0.16), (L, w * 0.16), (L * 0.62, w / 2), (w * 0.18, w / 2), (0, w * 0.32)]
    parts.append(plate('bar.tray', grown(out, 1.1), -6.5, -5.4, M['chrome'], 0.3)); parts.append(plate('bar.wall', grown(out, 1.1), -6, 0.4, M['chrome'], 0.25, holes=[out]))
    half = lambda x: w * 0.32 + (w * 0.18) * min(1, x / (w * 0.18)) if x < L * 0.62 else w / 2 + (w * 0.16 - w / 2) * (x - L * 0.62) / (L * 0.38)
    vs = []; fs = []; n = int(L / 1.5 * 4); k = 9
    for i in range(n + 1):
        x = 0.25 + (L - 0.5) * i / n; h = half(x) - 0.25; rib = 0.5 * abs(math.sin(PI * x / 1.5))
        for j in range(k): u = -1 + 2 * j / (k - 1); vs.append((x, u * h, 0.2 + (1.5 + rib) * math.sqrt(max(0.0, 1 - (u * 0.92) ** 2))))
        for j in range(k): u = 1 - 2 * j / (k - 1); vs.append((x, u * h, -0.9))
    for i in range(n):
        for j in range(2 * k): q, r = i * 2 * k + j, i * 2 * k + (j + 1) % (2 * k); fs.append((q, r, r + 2 * k, q + 2 * k))
    fs += [tuple(reversed(range(2 * k))), tuple(range(n * 2 * k, (n + 1) * 2 * k))]
    o = solid('bar.lens', vs, fs, m); o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=0.6); parts.append(o)
    if lamps: parts.append(lamp(box('bar.lamp', 1.5, L * 0.93, -w * 0.13, w * 0.13, -5.3, -5.0, M['lit'], 0), 'board'))
    for q in parts:
        c, s_ = math.cos(turn), math.sin(turn); x, y, zz = q.location; q.location = (ax * K + x * c - y * s_, ay * K + x * s_ + y * c, zz + z * K); q.rotation_euler[2] += turn
    for x, y in ((-3.4, 0), (L + 3.0, 0)):
        c, s_ = math.cos(turn), math.sin(turn); px, py = ax + x * c - y * s_, ay + x * s_ + y * c
        lathe('bar.ear', [(3.3, -4), (3.3, -0.6), (3.0, -0.3), (1.2, -0.3)], M['black'], (px, py, z), 24); pan(px, py, z - 0.4, 2.2)

def aurora_film():
    """a film with the picture's aurora, deep in the works, lit from behind"""
    if not os.path.exists(SOURCE + 'board-art.png'): return
    m = bpy.data.materials.new('aurora.film'); m.use_nodes = True; t = Tree(m); t.n.remove(t.n['Principled BSDF'])
    co = t.add('TexCoord'); mp = t.add('Mapping'); mp.inputs['Scale'].default_value = (10 / 2 / PX, 10 / 2 / PY, 1); mp.inputs['Location'].default_value = (0.5, 0.5, 0); t.to(co.outputs['Object'], mp.inputs[0])
    im = t.add('TexImage'); im.image = bpy.data.images.load(SOURCE + 'board-art.png', check_existing=True); im.extension = 'EXTEND'; t.to(mp.outputs[0], im.inputs[0])
    a, b, g = t.add('BsdfDiffuse'), t.add('BsdfTranslucent'), t.add('BsdfAnisotropic'); g.inputs[1].default_value = 0.12
    for x in (a, b): t.to(im.outputs[0], x.inputs[0])
    t.to(t.shader(0.05, t.shader(0.65, a.outputs[0], b.outputs[0]), g.outputs[0]), t.n['Material Output'].inputs[0])
    def film(name, q, z, look, cut=()):
        c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'FRONT'
        for ring in (q, *cut):
            s = c.splines.new('POLY'); s.points.add(len(ring) - 1); s.use_cyclic_u = True
            for p, (x, y) in zip(s.points, ring): p.co = (x * K, y * K, 0, 1)
        obj(bpy.data.objects.new(name, c), look, (0, 0, z))
    # under the open water: the picture's own water
    low = [q for q in arc(0, -HIGH, 221, 199.3, 340.7, 60)]
    w = m.copy(); w.name = 'film.water'; v = Tree(w)
    ds = v.add('TexImage'); ds.image = bpy.data.images['board-sd']; ds.extension = 'EXTEND'; v.to(next(x for x in v.n if x.type == 'MAPPING').outputs[0], ds.inputs[0])
    # where the painting goes over to its floes the film stays dark water, or white rags would show beside the ink
    im_ = next(x for x in v.n if x.type == 'TEX_IMAGE' and x != ds)
    mul = v.n.new('ShaderNodeMix'); mul.data_type = 'RGBA'
    v.to(v.step(ds.outputs[0], 0.5 - 1.6 / 40, 0.5 - 0.2 / 40), mul.inputs[0]); v.to(im_.outputs[0], mul.inputs[6]); mul.inputs[7].default_value = (0.012, 0.13, 0.24, 1)
    for x in v.n:
        if x.type in ('BSDF_DIFFUSE', 'BSDF_TRANSLUCENT'): v.to(mul.outputs[2], x.inputs[0])
    film('film.water', low, -29, w)
    # over the horizon: the last green of the sky
    g_ = bpy.data.materials.new('film.dusk'); g_.use_nodes = True; u = Tree(g_); u.n.remove(u.n['Principled BSDF']); sp = u.add('SeparateXYZ'); u.to(u.add('TexCoord').outputs['Object'], sp.inputs[0])
    rays = u.noise(1.1, 3, (2.2, 0.10, 1)); up = u.math('ADD', sp.outputs[1], u.math('MULTIPLY', u.math('SUBTRACT', rays, 0.5), 5.5)); f_ = u.step(up, -8.6, -4.6)
    fine = u.noise(2.6, 4, (4.0, 0.06, 1)); beam = u.math('MULTIPLY', u.step(rays, 0.36, 0.66), u.math('ADD', 0.35, u.math('MULTIPLY', u.step(fine, 0.3, 0.7), 0.65)))
    col = u.mix(f_, u.mix(beam, (0.008, 0.07, 0.13), (0.09, 0.72, 0.52)), (0.006, 0.020, 0.075)); q1, q2 = u.add('BsdfDiffuse'), u.add('BsdfTranslucent')
    for x in (q1, q2): u.to(col, x.inputs[0])
    u.to(u.shader(0.7, q1.outputs[0], q2.outputs[0]), u.n['Material Output'].inputs[0])
    film('film.dusk', [(-139, -24), (-128, -30.5), (-46, -51.5), (46, -51.5), (128, -30.5), (150, -24), (190, -60), (150, -98), (-150, -98), (-165, -50)], -33, g_)
    ring = arc(0, HIGH, 221, 12, 168, 60); low = [(x, y) for x, y in ((-140, 118), (-112, 137), (-62, 161), (0, 169), (62, 161), (112, 137), (150, 84))]
    film('film', ring + low, -34, m)

def curtain():
    """a fluted clear moulding hung before the film: its ribs draw the light out into rays. Three folds, one behind the other"""
    def fold(x0, x1, top, foot, z, amp, wave, phase, pitch=2.1):
        n = int((x1 - x0) / pitch * 6); vs = []; fs = []; rows = 4
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n; f = (x - x0) / pitch % 1; bend = amp * math.sin(wave * x + phase)
            h = 0.85 * math.sin(PI * f); lo, hi = foot(x), min(top(x), HIGH + math.sqrt(max(0, 221 ** 2 - x * x)))
            for j in range(rows + 1):
                t = j / rows; vs.append((x, lo + (hi - lo) * t, z + bend * (1 - 0.4 * t) + h * (0.45 + 0.55 * t))); vs.append((x, lo + (hi - lo) * t, z + bend * (1 - 0.4 * t) - 1.3))
        k = 2 * (rows + 1)
        for i in range(n):
            for j in range(rows): a = i * k + 2 * j; fs += [(a, a + k, a + k + 2, a + 2), (a + 3, a + k + 3, a + k + 1, a + 1)]
            fs += [(i * k, i * k + 1, (i + 1) * k + 1, (i + 1) * k), (i * k + k - 2, (i + 1) * k + k - 2, (i + 1) * k + k - 1, i * k + k - 1)]
        for c in (0, n * k): fs += [tuple([c + 2 * j for j in range(rows + 1)] + [c + 2 * j + 1 for j in range(rows, -1, -1)])]
        o = solid('curtain', vs, fs, M['clear']); o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=0.7)
    fold(-46, 58, lambda x: 230, lambda x: 193 + 9 * math.sin(x * 0.045 + 0.6) + 0.10 * x, -24, 2.4, 0.075, 0)
    fold(34, 128, lambda x: 216 + 4 * math.sin(x * 0.05), lambda x: 176 - 0.22 * (x - 34) + 6 * math.sin(x * 0.06), -19, 2.2, 0.07, 1.2)
    rim = lambda x: -51 + max(0, abs(x) - 46) * 0.256
    fold(-132, 132, rim, lambda x: -97, -22, 2.0, 0.06, 0.4, 2.6)

def depths():
    hole = grown(INNER, 3)
    ok = lambda x, y: in_field(x, y, 219) and not inside((x, y), hole)
    hull()
    # --- ice that grows on behind the printed ice, into the clear
    near = lambda x, y: ok(x, y) and -11 < ink(x, y) < 5
    s1 = spread((-216, -60, -128, 200), 150, 5.6, lambda x, y: ok(x, y) and -26 < ink(x, y) < 9)
    cut_ice('ice.left', s1, (-222, -70, -120, 210), lambda x, y: near(x, y) and y > -52, -27, -13.5, M['ice'], stretch=2.6, turn=PI / 2 + 0.12)
    plate('film.silver', [(-158, -50), (-150, -10), (-156, 30), (-163, 70), (-172, 96), (-150, 134), (-150, 172), (-186, 118), (-196, 60), (-188, 10), (-182, -50)], -31.6, -31.2, M['silver'], 0.05)
    for q in ((-187, 97, -146, 122, 9), (-174, 52, -139, 68, 8), (-163, -6, -137, 6, 7), (-140, 141, -104, 166, 9)): light_bar(*q, -22, M['lens'])
    s2 = spread((-160, 110, 150, 226), 150, 7.0, lambda x, y: ok(x, y) and ink(x, y) > -26)
    cut_ice('ice.top', s2, (-170, 100, 160, 232), lambda x, y: ok(x, y) and y > 128 and -8 < ink(x, y) < 6, -26, -13, M['ice'], stretch=1.8, turn=PI / 2)
    # --- open water between the floes: a rippled teal plate over lamps
    ripples()
    # --- boards with lamps behind diffusers, seen where the ink leaves the sheet clear
    led_board('pcb.low', [(-196, -58), (-134, -36), (-50, -55), (50, -55), (130, -36), (204, -58), (198, -88), (60, -104), (-60, -104), (-196, -90)], -44, 18, 5)
    led_board('pcb.mid', [(-192, -96), (-60, -110), (60, -110), (194, -94), (172, -142), (60, -152), (-60, -152), (-170, -138)], -47, 19, 2.2)
    led_board('pcb.foot', [(-164, -146), (-60, -159), (60, -159), (164, -150), (130, -186), (60, -207), (-60, -207), (-136, -184)], -45, 18, 2.2)
    led_board('pcb.right', [(152, -28), (206, -40), (213, 0), (211, 50), (196, 100), (160, 150), (118, 178), (110, 146), (150, 92)], -44, 18, 2.2)
    led_board('pcb.top', [(-120, 146), (-62, 171), (0, 178), (62, 171), (106, 150), (106, 190), (50, 214), (-50, 214), (-120, 186)], -52, 22, 4)
    led_board('pcb.left', [(-211, -52), (-176, -52), (-174, 30), (-184, 90), (-160, 140), (-120, 176), (-124, 184), (-166, 150), (-204, 80), (-212, 20)], -32, 14, 2.2)
    aurora_film(); curtain()
    porthole(-150, 92, -39.3, 7.4); porthole(-151.5, 14, -35.8, 6.4)
    chain([(-161, 152), (-165, 120), (-163.5, 88), (-159, 52), (-157, 18), (-159, -8), (-154.5, -40)], 2.6, M['gold'], -17.5)
    wires([(-30, 176, -27), (10, 182, -29), (50, 176, -28), (96, 156, -27), (122, 134, -26)], 3, 0.5)
    wires([(-168, -112, -34), (-110, -122, -33), (-40, -116, -34), (30, -134, -32), (96, -128, -34), (170, -112, -33)], 5)
    for x, y in ((-168, 152), (-141, 126), (-171, -99), (-60, -190), (74, -188), (-104, -150), (118, 176), (-24, 206), (62, 200), (172, 120), (178, -90), (-146, -78)): post(x, y)

def dust():
    """a few specks on the sheet, and in the corner of the rail where nobody wipes"""
    g = None; m = mat('dust', Base_Color=(0.80, 0.79, 0.77, 1), Roughness=0.9)
    for i in range(420):
        while True:
            x, y = random.uniform(-212, 212), random.uniform(-222, 226)
            if in_field(x, y, 212) and not inside((x, y), INNER): break
        if not g: g = lathe('speck', [(0.001, 0), (0.07, 0.03), (0.05, 0.08), (0.001, 0.1)], m, n=6)
        twin(g, (x, y, 0), (0, 0, random.random() * 6), (random.uniform(0.6, 1.0) * (q := random.choice((0.8, 1, 1, 1.4, 2.2))), random.uniform(0.6, 1.0) * q, q))
    for i in range(9):
        x, y, a = random.uniform(-190, 190), random.choice((-1, 1)) * random.uniform(90, 200), random.random() * 6; b = a + random.uniform(-1.2, 1.2)
        if in_field(x, y, 206): tube('lint', [(x, y, 0.05), (x + math.cos(a) * 0.9, y + math.sin(a) * 0.9, 0.25), (x + math.cos(a) * 0.9 + math.cos(b) * 0.9, y + math.sin(a) * 0.9 + math.sin(b) * 0.9, 0.08)], 0.018, m, 1)

def build():
    _heads.clear(); materials(); sheet(); letters(); rails(); nails(); wheels(); out_hole(); corner(); depths(); dust()
