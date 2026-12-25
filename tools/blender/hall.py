"""
The hall round the machine (decision 0042): the island it stands in with the unit that lends and counts balls, the same
machine again and again at both sides, stools, the island across the aisle, the ceiling and the floor, and all light
that does not come from the machine. Name it last among --parts, so that the neighbours can be copies of the machine.
Sizes and how such things are built: docs/research/hall.md, src/front/pachi/island.ts, ball-unit.ts, hall-lender.ts.
"""
import bmesh, glob, time, unicodedata
from mathutils import Matrix
from kit import *
import art

F = DATA['frame']; X = F['half']; TOP = F['top']; BOT = F['bottom']
PITCH = 620; LEDGE = 256; FLOOR = BOT - 640; CEIL = FLOOR + 2900
ACROSS = 2240          # the board of the island on the other side of the aisle
UNIT = (-X - 45, TOP - 1.5, 14)   # upper left front corner of the lending unit
SPOUT = (-164, -214, 84)
SIDES = 6              # machines to each side
pi = math.pi

# ------------------------------------------------------------------ building

class at:
    """what is made inside is moved to (x, y, z) and turned about its own origin there"""
    def __init__(self, x=0, y=0, z=0, rx=0, ry=0, rz=0): self.m = Matrix.Translation((x * K, y * K, z * K)) @ (Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z'))
    def __enter__(self): self.was = len(bpy.context.collection.objects)
    def __exit__(self, *a):
        for o in bpy.context.collection.objects[self.was:]: o.matrix_basis = self.m @ o.matrix_basis

class group:
    """what is made inside becomes a collection that is shown only where it is `put`"""
    def __init__(self, name): self.c = bpy.data.collections.new('hall.' + name)
    def __enter__(self): self.was = len(bpy.context.collection.objects); return self.c
    def __exit__(self, *a):
        k = bpy.context.collection
        for o in k.objects[self.was:]: self.c.objects.link(o); k.objects.unlink(o)

def put(c, x=0, y=0, z=0, ry=0, name=None):
    e = bpy.data.objects.new(name or c.name, None); e.instance_type = 'COLLECTION'; e.instance_collection = c; e['layer'] = 'hall'
    e.location = (x * K, y * K, z * K); e.rotation_euler = (0, ry, 0); bpy.context.collection.objects.link(e); return e

def loft(name, rings, m, caps=(False, False), closed=True, sharp=38, uv=None):
    """a skin over rings of points of one count"""
    n = len(rings[0]); vs = [(x * K, y * K, z * K) for r in rings for x, y, z in r]; fs = []
    for j in range(len(rings) - 1):
        for i in range(n if closed else n - 1):
            a, b = j * n + i, j * n + (i + 1) % n; fs.append((a, b, b + n, a + n))
    if caps[0]: fs.append(tuple(reversed(range(n))))
    if caps[1]: fs.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return skin(name, vs, fs, m, sharp)

def skin(name, vs, fs, m, sharp=38):
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); b = bmesh.new(); b.from_mesh(me); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(sharp)); return obj(bpy.data.objects.new(name, me), m)

def outline(line, inset=0.0, n=6):
    """[(x, z, radius)] as a closed line with round corners, every side moved inward; always the same number of points"""
    N = len(line); c = []
    for i, (x, z, r) in enumerate(line):
        a, b = line[i - 1], line[(i + 1) % N]
        d1 = Vector((x - a[0], z - a[1])).normalized(); d2 = Vector((b[0] - x, b[1] - z)).normalized()
        n1 = Vector((d1.y, -d1.x)); n2 = Vector((d2.y, -d2.x)); k = inset / max(0.2, 1 + n1.dot(n2)); c.append((Vector((x, z)) + (n1 + n2) * k, max(0.6, r - inset * 0.5)))
    out = []
    for i, (p, r) in enumerate(c):
        a, b = c[i - 1][0] - p, c[(i + 1) % N][0] - p; ka, kb = min(r, a.length * .48), min(r, b.length * .48); a = p + a.normalized() * ka; b = p + b.normalized() * kb
        for j in range(n + 1): t = j / n; q = a * (1 - t) ** 2 + p * 2 * t * (1 - t) + b * t * t; out.append((q.x, q.y))
    return out

def tub(name, line, levels, m, caps=(True, True), n=6, sharp=38):
    """a moulding seen from above: `levels` are (inset, y) from its foot over the rim and down into it"""
    return loft(name, [[(x, y, z) for x, z in outline(line, i, n)] for i, y in levels], m, caps, sharp=sharp)

def along(name, prof, x0, x1, m, sharp=30):
    """a profile [(z, y)] drawn along the island"""
    o = loft(name, [[(x0, y, z) for z, y in prof], [(x1, y, z) for z, y in prof]], m, closed=False, sharp=sharp); d = [0.0]; l = o.data.uv_layers.new().data
    for a, b in zip(prof, prof[1:]): d.append(d[-1] + math.dist(a, b))
    for p in o.data.polygons: # for brushed metal: u runs across the hairlines
        for li, vi in zip(p.loop_indices, p.vertices): l[li].uv = (d[vi % len(prof)] / 100, vi // len(prof))
    return o

def rod(name, pts, r, m, n=12, res=6):
    """a bent rod or a cable"""
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r * K; c.bevel_resolution = max(1, n // 4); c.resolution_u = res; c.use_fill_caps = True
    s = c.splines.new('BEZIER'); s.bezier_points.add(len(pts) - 1)
    for p, q in zip(s.bezier_points, pts): p.co = [v * K for v in q]; p.handle_left_type = p.handle_right_type = 'AUTO'
    return obj(bpy.data.objects.new(name, c), m)

def bar(name, a, b, r, m, n=20):
    """a straight round bar"""
    a, b = Vector(a), Vector(b); d = b - a; o = lathe(name, [(r, 0), (r, d.length)], m, a, n); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z', 'Y'); return o

_fonts = {}
def font(name):
    if name not in _fonts:
        f = None
        for d in ('/System/Library/Fonts/', '/System/Library/Fonts/Supplemental/'):
            for p in glob.glob(d + '*'):
                if unicodedata.normalize('NFC', os.path.basename(p)).startswith(name): f = p
        _fonts[name] = bpy.data.fonts.load(f) if f else None
    return _fonts[name]
GO = 'ヒラギノ角ゴシック W'
def text(s, x, y, z, size, m, w='6', align='CENTER', wide=1.0, face=None, lead=1.0):
    """lettering lying in the plane z, `size` the height of its em"""
    c = bpy.data.curves.new('text', 'FONT'); c.body = s; f = font(face or GO + w)
    if f: c.font = f
    c.size = size * K; c.align_x = align; c.align_y = 'CENTER'; c.resolution_u = 2; c.space_line = lead
    o = obj(bpy.data.objects.new('text', c), m, (x, y, z)); o.scale = (wide, 1, 1); return o

def flat(x0, x1, y0, y1, z, m): return decal('flat', x0, x1, y0, y1, z, m)

def disc(x, y, z, r, m, n=36): return lathe('disc', [(r, 0), (r - .02, .05), (0.001, .06)], m, (x, y, z), n)

# ------------------------------------------------------------------ materials

class Nodes:
    def __init__(self, m): self.m = m; self.t = m.node_tree; self.b = self.t.nodes['Principled BSDF']
    def new(self, kind, **v):
        o = self.t.nodes.new('ShaderNode' + kind)
        for k, x in v.items():
            if k in o.inputs.keys(): o.inputs[k].default_value = x
            else: setattr(o, k, x)
        return o
    def link(self, a, b): self.t.links.new(a, b); return b.node
    def set(self, name, out): self.t.links.new(out, self.b.inputs[name])
    def place(self, stretch=(1, 1, 1), spread=True, turn=0):
        """the object's own place, moved elsewhere for every copy so that no two are marked alike"""
        c = self.new('TexCoord').outputs['Object']; mp = self.new('Mapping'); mp.inputs['Scale'].default_value = stretch; mp.inputs['Rotation'].default_value = (turn, turn, turn)
        if spread:
            i = self.new('ObjectInfo'); q = self.new('VectorMath', operation='SCALE'); q.inputs[0].default_value = (311, 173, 97); self.t.links.new(i.outputs['Random'], q.inputs['Scale'])
            s = self.new('VectorMath', operation='ADD'); self.t.links.new(c, s.inputs[0]); self.t.links.new(q.outputs[0], s.inputs[1]); c = s.outputs[0]
        self.t.links.new(c, mp.inputs[0]); return mp.outputs[0]
    def noise(self, scale, detail=3, stretch=(1, 1, 1), rough=.5, spread=True, turn=0):
        t = self.new('TexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = detail; t.inputs['Roughness'].default_value = rough
        self.t.links.new(self.place(stretch, spread, turn), t.inputs['Vector']); return t.outputs[0]
    def span(self, v, a, b, lo, hi):
        r = self.new('MapRange'); r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b; r.inputs['To Min'].default_value = lo; r.inputs['To Max'].default_value = hi
        self.t.links.new(v, r.inputs[0]); return r.outputs[0]
    def math(self, op, a, b=None):
        n = self.new('Math', operation=op)
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: self.t.links.new(v, n.inputs[i])
        return n.outputs[0]
    def mix(self, f, a, b):
        n = self.new('Mix', data_type='RGBA')
        for i, v in ((0, f), (6, a), (7, b)):
            if isinstance(v, (int, float, tuple)): n.inputs[i].default_value = v if not isinstance(v, tuple) else (*v[:3], 1)
            else: self.t.links.new(v, n.inputs[i])
        return n.outputs[2]
    def bump(self, h, strength, dist=0.01):
        n = self.new('Bump'); n.inputs['Strength'].default_value = strength; n.inputs['Distance'].default_value = dist; self.t.links.new(h, n.inputs['Height'])
        i = self.b.inputs['Normal']
        if i.links: self.t.links.new(i.links[0].from_socket, n.inputs['Normal'])
        self.set('Normal', n.outputs[0])

def steel_sheet():
    """stainless with a hairline finish along x: brushed, wiped in circles, scratched by cans and cards"""
    m = mat('h.sheet', Base_Color=(0.6, 0.605, 0.61, 1), Metallic=1.0); n = Nodes(m)
    hair = n.noise(3.4, 3, (.012, 1.6, 1.6)); smear = n.noise(.22, 5)
    r = n.math('ADD', n.span(hair, .3, .7, .3, .4), n.span(smear, .38, .66, 0, .1)); n.set('Roughness', r)
    n.set('Base Color', n.mix(n.span(smear, .35, .7, 0, 1), (.6, .605, .615), (.54, .54, .535)))
    n.bump(hair, .1, .004); t = n.new('Tangent', direction_type='UV_MAP'); n.set('Tangent', t.outputs[0])
    n.b.inputs['Anisotropic'].default_value = .8; return m

def laminate(name, a, b, r=.4):
    """a board with a printed melamine skin: fine orange peel, a cloudy tone, prints of hands"""
    m = mat(name, Base_Color=a); n = Nodes(m); cloud = n.noise(.06, 5); peel = n.noise(5, 2); dirt = n.noise(.35, 6)
    n.set('Base Color', n.mix(n.span(n.math('ADD', n.math('MULTIPLY', cloud, .7), n.math('MULTIPLY', n.noise(24, 1), .3)), .38, .62, 0, 1), a, b)); n.set('Roughness', n.span(dirt, .36, .66, r - .09, r + .12)); n.bump(peel, .07, .006); return m

def moulding(name, c, r=.42, grain=.22, coat=0.):
    """ABS from an eroded mould, rubbed smoother where hands go"""
    m = mat(name, Base_Color=c); n = Nodes(m); n.set('Roughness', n.span(n.noise(.4, 6), .36, .68, r - .1, r + .13)); n.bump(n.noise(16, 2), grain, .005); n.bump(n.noise(.5, 1), .1, .02)
    if coat: n.b.inputs['Coat Weight'].default_value = coat; n.b.inputs['Coat Roughness'].default_value = .12
    return m

def piano():
    """glossy black resin with greasy prints and the hairlines a cloth leaves"""
    m = mat('h.gloss', Base_Color=(.009, .0095, .011, 1)); n = Nodes(m); g = n.noise(.5, 7, rough=.62)
    n.set('Roughness', n.span(g, .42, .7, .07, .3)); n.bump(n.noise(.7, 1), .06, .02); n.bump(n.math('MAXIMUM', n.span(n.noise(17, 1, (1, .03, 1), turn=.1), .75, .8, 0, 1), n.span(n.noise(15, 1, (.03, 1, 1), turn=.6), .76, .8, 0, 1)), .12, .002); return m

def chrome():
    """plated steel: a mirror under a film of prints, brighter where it is wiped"""
    m = mat('h.chrome', Base_Color=(.72, .73, .74, 1), Metallic=1.0); n = Nodes(m); n.set('Roughness', n.math('ADD', n.span(n.noise(1.6, 6, rough=.65), .45, .75, .05, .15), n.span(n.noise(6, 2, (1, 1, .08)), .66, .8, 0, .12))); n.bump(n.noise(.5, 1), .05, .02); return m

def leather():
    """black synthetic leather: a closed grain, creases, and a shine where people sit"""
    m = mat('h.leather', Base_Color=(.006, .006, .007, 1), Specular_IOR_Level=.4); n = Nodes(m); v = n.new('TexVoronoi', feature='DISTANCE_TO_EDGE'); v.inputs['Scale'].default_value = 6.5; n.t.links.new(n.place(), v.inputs['Vector'])
    n.bump(n.span(v.outputs['Distance'], 0, .16, 0, 1), .1, .005); n.bump(n.noise(.4, 2), .12, .05); n.set('Roughness', n.span(n.noise(.12, 4), .35, .68, .24, .42)); return m

def mesh_leather():
    """the same with rows of punched holes"""
    m = leather(); m.name = 'h.punched'; n = Nodes(m); c = n.new('TexCoord').outputs['UV']; f = n.new('VectorMath', operation='FRACTION'); n.t.links.new(c, f.inputs[0])
    s = n.new('VectorMath', operation='DISTANCE'); n.t.links.new(f.outputs[0], s.inputs[0]); s.inputs[1].default_value = (.5, .5, 0); h = n.span(s.outputs['Value'], .2, .28, 1, 0)
    n.set('Base Color', n.mix(h, (.006, .006, .007), (.0005, .0005, .0005))); n.bump(n.math('SUBTRACT', 1, h), .5, .01); return m

def thin_pane():
    """a thin flat cover: light goes straight through it, also what comes back from the paper behind; only its face mirrors"""
    m = bpy.data.materials.new('h.pane'); m.use_nodes = True; t = m.node_tree; l = t.links; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial'); x = t.nodes.new('ShaderNodeMixShader'); a = t.nodes.new('ShaderNodeBsdfTransparent'); b = t.nodes.new('ShaderNodeBsdfGlossy'); f = t.nodes.new('ShaderNodeFresnel')
    a.inputs[0].default_value = (.95, .97, .97, 1); b.inputs['Roughness'].default_value = .04; f.inputs[0].default_value = 1.35; g = t.nodes.new('ShaderNodeNewGeometry'); k = t.nodes.new('ShaderNodeMath'); k.operation = 'SUBTRACT'; k.inputs[0].default_value = 1; l.new(g.outputs['Backfacing'], k.inputs[1]); q = t.nodes.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; l.new(f.outputs[0], q.inputs[0]); l.new(k.outputs[0], q.inputs[1]); l.new(q.outputs[0], x.inputs[0]); l.new(a.outputs[0], x.inputs[1]); l.new(b.outputs[0], x.inputs[2]); l.new(x.outputs[0], o.inputs[0]); return m

def net():
    """a woven back of thin black yarn"""
    m = mat('h.net', Base_Color=(.02, .02, .022, 1), Roughness=.8); n = Nodes(m); s = n.new('SeparateXYZ'); n.t.links.new(n.new('TexCoord').outputs['Object'], s.inputs[0])
    w = n.math('MULTIPLY', n.math('SINE', n.math('MULTIPLY', s.outputs[0], 28)), n.math('SINE', n.math('MULTIPLY', s.outputs[1], 28))); n.set('Base Color', n.mix(n.span(w, -.5, .8, 0, 1), (.007, .014, .032), (.001, .0013, .0025))); n.bump(w, .5, .02); return m

def stone():
    """polished porcelain tiles, 600 mm: a clouded body, fine speckle, joints, the trace of wheels and mops in the polish"""
    m = mat('h.stone', Base_Color=(.4, .39, .37, 1)); n = Nodes(m); c = n.new('TexCoord').outputs['Object']
    sep = n.new('SeparateXYZ'); n.t.links.new(c, sep.inputs[0]); q = []
    for k in ('X', 'Z'):
        f = n.math('FRACT', n.math('DIVIDE', n.math('ADD', sep.outputs[k], 6000 + (7 if k == 'X' else 0)), 60)); q.append(n.math('ABSOLUTE', n.math('SUBTRACT', f, .5)))
    joint = n.span(n.math('MAXIMUM', *q), .4975, .4988, 0, 1)
    cells = [n.math('FLOOR', n.math('DIVIDE', n.math('ADD', sep.outputs[k], 6000 + (7 if k == 'X' else 0)), 60)) for k in ('X', 'Z')]
    cc = n.new('CombineXYZ'); n.t.links.new(cells[0], cc.inputs[0]); n.t.links.new(cells[1], cc.inputs[1]); w = n.new('TexWhiteNoise'); n.t.links.new(cc.outputs[0], w.inputs[0])
    body = n.math('ADD', n.math('MULTIPLY', n.noise(.09, 7, rough=.6, spread=False), .62), n.math('ADD', n.math('MULTIPLY', n.noise(9, 2, spread=False), .24), n.math('MULTIPLY', w.outputs[0], .14)))
    col = n.mix(n.span(body, .36, .64, 0, 1), (.5, .49, .465), (.36, .35, .33)); wear = n.noise(.035, 6, (1, 1, .5), spread=False)
    n.set('Base Color', n.mix(joint, col, (.12, .115, .105))); r = n.span(wear, .36, .68, .055, .17)
    n.set('Roughness', n.math('MAXIMUM', r, n.math('MULTIPLY', joint, .75))); n.bump(n.math('SUBTRACT', 1, joint), .5, .02)
    # no two tiles lie quite in one plane, so their pictures of the lamps break at the joints
    tilt = n.new('VectorMath', operation='SUBTRACT'); n.t.links.new(w.outputs['Color'], tilt.inputs[0]); tilt.inputs[1].default_value = (.5, .5, .5); ts = n.new('VectorMath', operation='SCALE'); n.t.links.new(tilt.outputs[0], ts.inputs[0]); ts.inputs['Scale'].default_value = .006
    i = n.b.inputs['Normal']; ad = n.new('VectorMath', operation='ADD'); n.t.links.new(i.links[0].from_socket, ad.inputs[0]); n.t.links.new(ts.outputs[0], ad.inputs[1]); nn = n.new('VectorMath', operation='NORMALIZE'); n.t.links.new(ad.outputs[0], nn.inputs[0]); n.set('Normal', nn.outputs[0]); return m

M = {}
def materials():
    M.clear()
    def ink(name, c, r=.5): M[name] = mat('h.' + name, Base_Color=(*c, 1), Roughness=r)
    M['sheet'] = steel_sheet(); M['board'] = laminate('h.board', (.52, .53, .54, 1), (.46, .47, .485, 1)); M['fascia'] = laminate('h.fascia', (.74, .75, .755, 1), (.7, .71, .72, 1), .46)
    M['foot'] = laminate('h.foot', (.085, .09, .1, 1), (.065, .07, .078, 1), .42); M['abs'] = moulding('h.abs', (.0075, .008, .009, 1), .4); M['satin'] = moulding('h.satin', (.017, .018, .02, 1), .46, .3); M['gloss'] = piano()
    M['white'] = moulding('h.white', (.72, .725, .71, 1), .4, .1); M['paint'] = rough(mat('h.paint', Base_Color=(.47, .48, .485, 1), Metallic=.35), .4, .58, .5)
    M['chrome'] = chrome(); M['alu'] = Nodes(rough(mat('h.alu', Base_Color=(.66, .67, .68, 1), Metallic=1.0), .27, .42, .4)).m
    M['zinc'] = rough(mat('h.zinc', Base_Color=(.7, .72, .73, 1), Metallic=1.0), .22, .42, 6); M['void'] = mat('h.void', Base_Color=(.004, .004, .005, 1), Roughness=.8)
    M['tape'] = mat('h.tape', Base_Color=(.8, .78, .7, 1), Roughness=.35, Alpha=.45); M['rubber'] = moulding('h.rubber', (.02, .02, .021, 1), .75, .3); M['leather'] = leather(); M['punched'] = mesh_leather(); M['net'] = net(); M['pane'] = thin_pane(); M['clear'] = clear('h.clear', wave=.05); M['smoke'] = clear('h.smoke', (.42, .43, .46, 1), r=.04, wave=.04)
    # the light that would still bounce about after the few bounces that are followed
    M['ceiling'] = bump(mat('h.ceiling', Base_Color=(.82, .82, .81, 1), Roughness=.9, Emission_Color=(.93, .96, 1, 1), Emission_Strength=.38), 5, .25, .01, 5); M['ceiling'].cycles.emission_sampling = 'NONE'; M['stone'] = stone()
    ink('paper', (.8, .8, .77), .6); ink('ink', (.012, .012, .016), .5); ink('grey', (.2, .21, .23), .5); ink('red', (.62, .02, .025), .42); ink('bandage', (.02, .055, .11), .28); ink('dred', (.3, .005, .008), .5); ink('blue', (.012, .09, .4), .42); ink('sky', (.07, .36, .75), .42); ink('green', (.01, .3, .13), .42); ink('gold', (.75, .42, .05), .42); ink('orange', (.85, .2, .015), .42); ink('print', (.6, .62, .65), .45); ink('navy', (.006, .02, .075), .3); ink('aqua', (.03, .5, .45), .4)

def shine(name, c, k, sample=False):
    """a lit thing; only the large ones are aimed at by the light itself"""
    if name in M: return M[name]
    m = glow('h.' + name, c, k); m.cycles.emission_sampling = 'FRONT' if sample else 'NONE'; M[name] = m; return m
def lit(o): return lamp(o, 'hall')

def milk(name, c, k):
    """milk-white resin over a few LEDs: brighter where they sit, paler in the middle of each"""
    if name in M: return M[name]
    m = mat('h.' + name, Base_Color=(.6, .62, .62, 1), Roughness=.3, Coat_Weight=.4, Coat_Roughness=.1); n = Nodes(m); v = n.new('TexVoronoi', feature='SMOOTH_F1'); v.inputs['Scale'].default_value = .62; v.inputs['Randomness'].default_value = .5; n.t.links.new(n.new('TexCoord').outputs['Object'], v.inputs['Vector'])
    h = n.span(v.outputs['Distance'], .05, .75, 1, 0); n.set('Emission Color', n.mix(n.math('MULTIPLY', h, .3), c, (1, 1, 1))); n.set('Emission Strength', n.span(h, 0, 1, .25 * k, 1.15 * k)); m.cycles.emission_sampling = 'FRONT'; M[name] = m; return m

def cross(x, y, z, r=2.6):
    screw(x, y, z, r, M['zinc'], M['void'])

# ------------------------------------------------------------------ the unit that lends balls

def cheek(pts, x0, x1, m, r=1.2, corner=0.0):
    """a slab standing across the island's face: its outline is seen from the side, [(z, y)]"""
    with at(ry=pi / 2): return plate('cheek', [(-z, y) for z, y in pts], x0, x1, m, r, corner=corner)

def screen():
    """the panel's picture at rest, 58 x 103, the middle at (0, 0): plain blocks and words as makers set them"""
    s = shine; box('glass', -31.2, 31.2, -61.5, 54.2, -2.2, 0, M['gloss'], .8)
    flat(-29, 29, -51.5, 51.5, .1, s('lcd.back', (.012, .045, .13), 1.0)); flat(-29, 29, 42.5, 51.5, .14, s('lcd.head', (.03, .22, .62), 1.0))
    W = s('lcd.white', (.86, .93, 1), 1.25); D = s('lcd.dark', (.01, .03, .1), .8); text('玉貸機', -26.5, 47, .2, 5.2, W, '6', 'LEFT'); text('ご利用になれます', 26.5, 47, .2, 3.5, W, '5', 'RIGHT')
    for i, (a, v, u) in enumerate((('残額', '0', '円'), ('持玉', '0', '玉'))):
        y = 34 - i * 15; flat(-27, 27, y - 6.2, y + 6.2, .14, s('lcd.cell', (.62, .74, .88), .85)); flat(-27, -11.5, y - 6.2, y + 6.2, .18, s('lcd.head', (.03, .22, .62), 1)); text(a, -19.2, y, .22, 5.6, W); text(v, 18.8, y, .22, 9.4, D, face='DIN Alternate Bold', align='RIGHT'); text(u, 23, y - 1, .22, 5, D)
    for i, (t, c) in enumerate((('玉 貸', 'lcd.lend'), ('返 却', 'lcd.back2'), ('係員呼出', 'lcd.call'), ('メニュー', 'lcd.menu'))):
        k = {'lcd.lend': (.02, .5, .22), 'lcd.back2': (.1, .16, .3), 'lcd.call': (.85, .3, .01), 'lcd.menu': (.1, .16, .3)}[c]; x = -13.7 + 27.4 * (i % 2); y = 1.5 - 17 * (i // 2)
        flat(x - 13, x + 13, y - 7, y + 7, .14, s(c, k, 1.05)); flat(x - 13, x + 13, y + 5.9, y + 7, .17, s(c + 'l', tuple(min(1, q * 1.7 + .05) for q in k), 1.2)); text(t, x, y - .4, .2, 5.4, W)
    text('1玉 4円', -26, -31.5, .2, 4.6, W, '4', 'LEFT'); text('カードをお忘れなく', 26, -31.5, .2, 3.6, W, '4', 'RIGHT')
    flat(-29, 29, -46, -38, .14, s('lcd.tick', (.0, .015, .05), 1)); text('のめり込みに注意しましょう。', 0, -42, .2, 3.9, s('lcd.amber', (1, .55, .08), 1.2), '4')
    # legends etched under the glass, and the tiny eye of a light sensor
    text('TOUCH', 0, -56.8, .1, 2.7, M['grey'], face='DIN Alternate Bold'); lathe('eye', [(1.1, 0), (.9, .1), (.001, .1)], M['void'], (24, -57, 0), 20)

def slot(x, y, n, light):
    """an upright mouth: two worn lips, the dark between them, light in its depth"""
    box('pit', x + 3.4, x + 12.4, y - n + 2, y - 2, -12, 1.2, M['void'], 0)
    cheek([(1, y), (12, y - 3), (14.2, y - 8), (14.2, y - n * .38), (10.6, y - n * .44), (10.6, y - n * .58), (14.2, y - n * .64), (14.2, y - n + 8), (12, y - n + 3), (1, y - n)], x + 11.4, x + 14.8, M['gloss'], .9, 1.6)
    cheek([(1, y), (9.4, y - 2.5), (11, y - 7), (11, y - n + 7), (9.4, y - n + 2.5), (1, y - n)], x + .2, x + 4.6, M['gloss'], .9, 1.6)
    for a, b in ((y - 5.5, y + 1), (y - n - 1, y - n + 5.5)): box('end', x + 1, x + 14, a, b, 1, 9.6, M['satin'], 1.4)
    lit(box('light', x + 10.4, x + 11.7, y - n + 6, y - 6, 1.6, 8.4, light, .3)); lit(box('light', x + 15.2, x + 16.1, y - n + 9, y - 9, 2, 5.2, light, .3))

def unit():
    W = 44; H = 797; g, s = M['gloss'], M['satin']; ink = M['print']
    with at(*UNIT):
        # the chassis: folded painted sheet behind a black front, its flanges seen from the machine's side
        box('case', .4, W - .4, -H + .5, -.5, -282, -19, M['paint'], .8); box('front', 0, W, -H, 0, -20, -1, s, 1.2)
        for y in (36, 214, 392, 570, 748): lathe('rivet', [(2.9, 0), (2.3, .7), (.001, .8)], M['zinc'], (W - .4, -y, -31), 20, (0, pi / 2, 0))
        # its head: a milky lamp all round, two eyes under it
        lamp1 = milk('unit.lamp', (.012, .62, .2), 1.0); lit(box('lamp', 1.3, W - 1.3, -35, -2, -18, 7.6, lamp1, 4)); box('band', .6, W - .6, -40.6, -35.8, -4, 6, s, 1)
        # plates: each its own moulding, the middle ones standing out with cut shoulders
        def shell(a, b, out, m=g, cut=12, x0=.7, x1=W - .7): return cheek([(-3, -a), (3, -a), (out, -a - cut), (out, -b + cut), (3, -b), (-3, -b)], x0, x1, m, 1.1, 2.2)
        shell(41, 70.5, 3.2, g, 1); shell(182, 195, 3.4, s, 1)
        for x0, x1 in ((.7, 15.2), (31, W - .7)): shell(62, 188, 8.5, g, 9, x0, x1)
        slot(14.4, -72, 104, shine('unit.note', (.08, 1, .55), 3.2))
        for y in (447, 605, 739): box('gap', 1, W - 1, -y - 1, -y + 1, -4, 1.4, M['void'], 0)
        shell(360, 446, 3.4); shell(448, 603, 4.2, g, 5); shell(740, 796, 3.6, s, 2)
        for x0, x1 in ((.7, 15.2), (31, W - .7)): shell(606, 738, 6, g, 6, x0, x1)
        shell(606, 636, 4, g, 1); shell(717, 738, 4, g, 1); slot(14.4, -634, 86, shine('unit.card', (.05, .32, 1), 3.4))
        # the panel on a wedge that turns it to the player; its shoulder is the state's lamp
        wedge = [(-5.8, -2, .8), (-5.8, 53, 3), (-.8, 57.6, 3), (42, 8, 2), (42, -2, .8)]
        lit(tub('wedge', wedge, [(1.4, -214.4), (.3, -213.6), (0, -212.4), (0, -199), (.5, -197), (2, -196)], lamp1))
        tub('wedge', wedge, [(1.6, -359), (.4, -358.2), (0, -356.6), (0, -217.6), (.4, -216), (1.4, -215.2)], g)
        for a, b in ((188, 197), (358, 366)): box('neck', 2, W - 3, -b, -a, 0, 9, s, 2.6)
        with at(20.1, -273.5, 32.3, ry=.86):
            with at(0, 0, 2.2): screen()
        with at(-5.9, -273, 30): lit(box('strip', -.6, .7, -44, 44, -14, 14, lamp1, .5))
        # the round key, a speaker behind punched holes, the lock, small print, screws
        lathe('collar', [(9.2, 3), (9.2, 5), (8.3, 6), (7.4, 5.7), (7.4, 4)], M['chrome'], (22, -412, 0), 48); lathe('key', [(7.1, 3), (7.1, 7), (6.3, 7.8), (3, 7.3), (.001, 7.1)], M['white'], (22, -412, 0), 40); text('呼出', 22, -412, 7.75, 5.2, M['red'], '7')
        lit(lathe('halo', [(10.4, 3.2), (10.4, 4), (9.4, 4), (9.4, 3.2)], shine('unit.key', (1, .55, .15), 2), (22, -412, 0), 48))
        art.put('lender-replay', 22, -478, 4.6); lathe('collar', [(8, 4), (8, 5.6), (7, 6.4), (6.2, 5.6)], M['chrome'], (22, -462, 0), 40); lathe('key', [(6, 4), (5.8, 7.8), (4.6, 8.8), (.001, 8.2)], g, (22, -462, 0), 32)
        for i in range(6):
            for j in range(5 - i % 2): disc(12.6 + 4.7 * j + (i % 2) * 2.35, -377 - i * 3.2, 3.62, .95, M['void'], 10)
        lathe('lock', [(8.2, 3), (8.2, 5.4), (7.3, 6.3), (5.9, 6.3), (5.8, 5.2), (3.8, 5.2), (3.7, 6.4), (2.5, 6.5), (2.4, 5.4), (.001, 5.4)], M['chrome'], (22, -768, 0), 48)
        for x, y in ((6, 439), (38, 439), (6, 597), (38, 597), (6, 731), (38, 731), (6.5, 789), (37.5, 789)): cross(x, -y, 5.2 if y in (731,) else 3.4, 2.2)
        art.put('lender-note', 22, -51, 4.1); art.put('lender-way', 22, -62, 4.12, 'silk', .55); art.put('lender-notes', 22, -188.5, 4.3); art.put('lender-card', 22, -613, 4.9); art.put('lender-card-mark', 22, -625, 4.9, 'silk', .75); art.put('lender-touch', 22, -500, 4.6, 'silk', .95)
        # stuck on by the shop, a little askew
        art.put('lender-new-note', 22.3, -583, 4.6, 'film', rot=.02); art.put('lender-plate', 22, -751.5, 3.75, 'metal', rot=-.012)

LINE = [(UNIT[0] + 1, 24, 1), (UNIT[0] + 1, 92, 14), (-222, 96, 26), (-192, 150, 30), (-164, 202, 24), (-96, 214, 40), (34, 214, 40), (100, 202, 24), (123, 160, 26), (123, 44, 4), (-206, 44, 3), (-212, 24, 3)]

def tray():
    """the tray that counts balls: a neck from the unit, the bowl under the lower tray, soft flaps on its rim"""
    fl, rim = BOT + 14, BOT + 62; g, s = M['abs'], M['satin']
    tub('foot', LINE, [(9, BOT + .4), (7.4, BOT + .8), (7, BOT + 7), (5, BOT + 7.4)], M['rubber'])
    # outside: a lower half drawn in to its foot, a waist line, an upper half, and a rounded rim
    hollow = [(-196, 52, 6), (-196, 108, 18), *[(x, z, r) for x, z, r in LINE[3:9]], (123, 50, 12)]
    out = [(6, BOT + 5.4), (4, BOT + 6.4), (2.2, BOT + 9), (.9, BOT + 27), (.9, BOT + 28.4), (0, BOT + 29.2), (0, BOT + 30.4), (1.1, rim - 13), (1.8, rim - 10.4), (3.4, rim - 8.6), (5.6, rim - 8)]
    tub('body', LINE, out, g, (True, False), 8)
    # the top of the rim, from the outline to the hollow: a ring between two lines sampled alike
    def sampled(line, i, n=220):
        q = outline(line, i, 8); d = [0.0]
        for a, b in zip(q, q[1:] + q[:1]): d.append(d[-1] + math.dist(a, b))
        r = []; j = 0
        for k in range(n):
            t = d[-1] * k / n
            while d[j + 1] < t: j += 1
            a, b = q[j], q[(j + 1) % len(q)]; u = (t - d[j]) / max(1e-6, d[j + 1] - d[j]); r.append((a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u))
        return r
    c = bpy.data.curves.new('rim', 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'FRONT'
    for ring in (outline(LINE, 5.4, 8), outline(hollow, 8, 8)):
        p = c.splines.new('POLY'); p.points.add(len(ring) - 1); p.use_cyclic_u = True
        for q, (x, z) in zip(p.points, ring): q.co = (x * K, -z * K, 0, 1)
    obj(bpy.data.objects.new('rim', c), g, (0, rim - 8, 0), (-pi / 2, 0, 0))
    def fall(x, z): return fl + 1 + 11 * max(0, min(1, (x + 190) / 300)) + 9 * max(0, (z - 150) / 60) ** 2
    rings = []
    for i, h in ((8, None), (9.4, .96), (10.6, .8), (13, .2), (18, .05), (26, .0), (44, 0), (62, 0)):
        rings.append([(x, rim - 8 if h is None else fall(x, z) + (rim - 8 - fall(x, z)) * h, z) for x, z in outline(hollow, i, 8)])
    loft('hollow', rings, s, (False, True))
    # where the balls go in: a mouth at the left, under a clear cover, with its comb
    box('mouth', -190, -168, fl + 2, fl + 23, 62, 122, M['void'], 0); box('sill', -191, -165, fl + 22, fl + 26, 58, 126, g, 1.4)
    for i in range(5): box('comb', -170, -166, fl + 1, fl + 23, 70 + i * 12, 71.6 + i * 12, s, .4)
    # flaps: strips of soft rubber side by side, leaning out a little, no two quite the same
    line = [p for p in outline(LINE, 4.6, 14) if p[1] > 118 and p[0] > -196]; d = [0.0]
    for a, b in zip(line, line[1:]): d.append(d[-1] + math.dist(a, b))
    def on(t):
        j = max(0, min(len(line) - 2, next((k for k in range(len(d) - 1) if d[k + 1] >= t), len(line) - 2))); a, b = Vector(line[j]), Vector(line[j + 1]); u = (t - d[j]) / max(1e-6, d[j + 1] - d[j]); q = (b - a).normalized(); return a.lerp(b, u), Vector((-q.y, q.x))
    n = 11; w = d[-1] / n
    for k in range(n):
        lean = random.uniform(.8, 3.4); rg = []
        for j in range(9):
            t = k * w + .8 + (w - 1.6) * j / 8; p, o = on(t); u = min(j, 8 - j) / 8; top = rim + 9.4 - 2.6 * max(0, .25 - u) * 4
            f = lambda off, y: (p.x + o.x * off, y, p.y + o.y * off)
            rg.append([f(-1.1, rim - 11), f(-1.1 + lean * .3, rim), f(-.8 + lean, top - .4), f(lean, top), f(.8 + lean, top - .4), f(1.2 + lean * .3, rim), f(1.6, rim - 11)])
        loft('flap', rg, M['rubber'], (True, True), closed=True, sharp=50)
    # the neck's cover with two screws, the light that says it counts, a warning
    tub('cover', [(UNIT[0] + 6, 28, 2), (UNIT[0] + 6, 84, 10), (-226, 88, 18), (-212, 112, 8), (-207, 52, 3), (-214, 28, 3)], [(0, rim - 8), (0, rim - 6), (.8, rim - 5.2)], s)
    for x, z in ((UNIT[0] + 14, 36), (-220, 80)):
        with at(x, rim - 5.4, z, rx=-pi / 2): cross(0, 0, 0, 2.4)
    with at(0, 0, 0): box('pane', UNIT[0] + 7, UNIT[0] + 77, BOT + 23, BOT + 38, 91, 95.4, M['gloss'], 1.6); lit(box('light', UNIT[0] + 12, UNIT[0] + 72, BOT + 29, BOT + 32.4, 94, 95.9, shine('unit.count', (.1, 1, .5), 2.2), .8))
    with at(-26, BOT + 20, 213.2, rx=-.07): art.put('tray-guide', 0, 0, .6, 'silk')

def arm():
    """pours lent balls into the upper tray: a clamp on the unit, a joint, two lengths with clipped lids, the spout"""
    sx, sy, sz = SPOUT; g, s = M['abs'], M['satin']; ux = UNIT[0]; jx = ux + 30
    tub('clamp', [(ux + 1, 12, 1), (ux + 1, 46, 7), (ux + 43, 46, 7), (ux + 43, 12, 1)], [(1.2, sy - 27), (0, sy - 26), (0, sy - 1), (.7, sy - .6), (.7, sy + .6), (0, sy + 1), (0, sy + 27), (1.4, sy + 28.4)], g)
    tub('ring', [(ux, 12, 1), (ux, 48.5, 8), (ux + 44, 48.5, 8), (ux + 44, 12, 1)], [(1, sy - 39), (0, sy - 38), (0, sy - 29.6), (1, sy - 28.6)], M['chrome'])
    lathe('joint', [(15, 0), (17, 1), (17, 14), (16.2, 14.5), (16.2, 15.5), (17, 16), (17, 37), (15.4, 38.6), (11, 39), (11, 41.4), (9.6, 42.6), (4, 42.6)], g, (jx, sy - 19, sz - 6), 56, (-pi / 2, 0, 0)); lathe('pin', [(3.8, 0), (3.4, 1.6), (2.4, 2), (2.2, 1), (.001, 1)], M['zinc'], (jx, sy + 23.4, sz - 6), 24, (-pi / 2, 0, 0))
    box('link', ux + 14, ux + 42, sy - 14, sy + 16, 38, sz - 10, s, 4)
    a, b = jx + 13, sx - 6; mid = (a + b) / 2 + 6
    def length(x0, x1, dy, dz): # a channel with draft, a step half way up and a lid over it
        with at(0, 0, 0):
            for (y0, y1, w, m) in ((-11, 2, 11.6, g), (2.5, 9.5, 12.6, g), (10, 12.6, 11.4, s)):
                loft('chan', [[(x, sy + dy + y, sz + dz + z) for y, z in ((y0 + 1, -w + .6), (y0, -w + 2), (y0, w - 2), (y0 + 1, w - .6), (y1 - 1, w), (y1, w - 1.4), (y1, -w + 1.4), (y1 - 1, -w))] for x in (x0, x0 + .8, x1 - .8, x1)][::1], m, (True, True))
    length(a, mid - .4, 0, 0); length(mid + .4, b + 2, -1.2, .3)
    for x in (a + 12, mid - 13, mid + 14, b - 12): # clips of the lids
        box('clip', x - 4, x + 4, sy + 1, sy + 14, sz + 12, sz + 14.4, s, .8); box('nib', x - 2.6, x + 2.6, sy + 12.6, sy + 15.4, sz + 9, sz + 15, s, .7)
    for i in range(3): box('window', a + 24 + i * 9, a + 30 + i * 9, sy - 6, sy, sz + 11.3, sz + 12, M['void'], .2)
    tub('head', [(sx - 14, sz - 15, 4), (sx - 14, sz + 15, 6), (sx + 15, sz + 15, 8), (sx + 15, sz - 15, 5)], [(2.4, sy - 15), (.6, sy - 13.6), (0, sy - 10), (0, sy + 11), (.8, sy + 14), (3.4, sy + 15.4)], g)
    tub('spout', [(sx - 10, sz - 12, 3), (sx - 10, sz + 12, 3), (sx + 12, sz + 12, 3), (sx + 12, sz - 12, 3)], [(4, sy - 19), (2.6, sy - 25), (1.6, sy - 25.4), (.6, sy - 24.6), (0, sy - 14)], s, (True, False)); cross(sx + 9, sy + 6, sz + 14.8, 2)

# ------------------------------------------------------------------ over the machine

def dots(name, pts, r, h, m):
    """many small round lenses as one mesh"""
    vs = []; fs = []; n = 10
    for x, y, z in pts:
        b = len(vs)
        for q, e in ((1, 0), (.94, .45), (.68, .8), (.3, .97)):
            for i in range(n): a = 2 * pi * i / n; vs.append(((x + r * q * math.cos(a)) * K, (y + r * q * math.sin(a)) * K, (z + h * e) * K))
        for j in range(3):
            for i in range(n): c, d = b + j * n + i, b + j * n + (i + 1) % n; fs.append((c, d, d + n, c + n))
        fs.append(tuple(range(b + 3 * n, b + 4 * n)))
    return skin(name, vs, fs, m, 80)

def digits(n, x, y, z, w, h, m):
    """seven-segment figures, none of them lit: what a counter shows behind its smoked glass while nobody plays"""
    vs = []; fs = []; t = h * .115
    for k in range(n):
        for (a, b, up) in ((0, 1, 0), (0, .5, 0), (0, 0, 0), (0, .5, 1), (1, .5, 1), (0, 0, 1), (1, 0, 1)):
            q = ([(a * w, b * h + .06 * h), (a * w, b * h + .44 * h)] if up else [(.09 * w, b * h), (.91 * w, b * h)]); (x0, y0), (x1, y1) = q; dx, dy = (t / 2, 0) if up else (0, t / 2); ex, ey = (0, t / 2) if up else (t / 2, 0)
            p = [(x0 + dx + ex, y0 + dy + ey), (x1 + dx - ex, y1 + dy - ey), (x1, y1), (x1 - dx - ex, y1 - dy - ey), (x0 - dx + ex, y0 - dy + ey), (x0, y0)]; o = len(vs)
            vs += [((x + k * w * 1.42 + u + .1 * v) * K, (y + v) * K, z * K) for u, v in p]; fs.append(tuple(range(o, o + 6)))
    return skin('digits', vs, fs, m)

def ring_of(w, h, r, step):
    """places along a rectangle with round corners"""
    q = outline([(-w / 2, -h / 2, r), (-w / 2, h / 2, r), (w / 2, h / 2, r), (w / 2, -h / 2, r)], 0, 10); q.append(q[0]); d = [0.0]
    for a, b in zip(q, q[1:]): d.append(d[-1] + math.dist(a, b))
    n = round(d[-1] / step); out = []; j = 0
    for k in range(n):
        t = d[-1] * k / n
        while d[j + 1] < t: j += 1
        u = (t - d[j]) / max(1e-6, d[j + 1] - d[j]); out.append((q[j][0] + (q[j + 1][0] - q[j][0]) * u, q[j][1] + (q[j + 1][1] - q[j][1]) * u))
    return out

def rect(w, h): return [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]

def counter(own=True):
    """the display over a machine, as it stands while nobody plays: the machine's name, no figure lit (decision 0042)"""
    w, h = 432, 122; g = M['gloss']; s = M['satin']
    plate('shell', rect(w, h), -46, 8, s, 2.4, corner=16); plate('back', rect(w - 60, h - 30), -74, -46, M['abs'], 3, corner=10)
    plate('frame', rect(w - 1, h - 1), 8.4, 14, M['smoke'], 2.2, holes=[rect(w - 25, h - 25)], corner=13); plate('seat', rect(w - 2, h - 2), 8, 8.4, M['white'], .1, holes=[rect(w - 24, h - 24)], corner=13)
    p = ring_of(w - 13, h - 13, 9, 9.2)
    for i, (c, k) in enumerate((((.25, .55, 1), 5), ((.2, .95, 1), 5), ((.55, .75, 1), 6))): lit(dots('led', [(x, y, 8.6) for j, (x, y) in enumerate(p) if (j // 5) % 3 == i], 1.9, 1.6, shine(f'cnt.{i}', c, k)))
    plate('face', rect(w - 28, h - 28), 6, 11, g, .8, corner=6); z = 11.05; ghost = shine('cnt.ghost', (.034, .036, .04), .35)
    # the picture in the middle; at its left the machine's number (number()) and the key that calls, at its right figures at rest and keys
    plate('well', rect(290, 90), 10.9, 11.3, M['void'], .15, corner=2)
    if own: lit(art.put('counter-lcd', 0, 0, 11.4, 'lit', power=1.35)); art.stock('counter-lcd', 'lit', 1.35).cycles.emission_sampling = 'NONE'
    else: lit(flat(-143, 143, -43, 43, 11.4, show('cnt.other', (.02, .08, .3), (.05, .3, .6), (.3, .1, .5), .7))); lit(text('4円パチンコ', 0, 2, 11.5, 40, shine('cnt.white', (.9, .97, 1), 1.2), '8'))
    lit(plate('call', [(x - 173, y - 17) for x, y in rect(38, 38)], z, z + 2.6, shine('cnt.key', (1, .95, .86), .95), .7, corner=5)); text('呼出', -173, -17, z + 2.7, 12.6, M['dred'], '8')
    digits(2, 153, 14, z, 15, 26, ghost); digits(4, 152, -8, z, 7, 13, ghost); [text(t, x, y, z, 3.6, ghost, '5') for t, x, y in (('大当り', 160, 44), ('スタート', 161, 9.2 - 3))]
    for i in range(4):
        x, y = 158 + (i % 2) * 24, -22 - (i // 2) * 13; lit(plate('key', [(a + x, b + y) for a, b in rect(20, 10)], z, z + 1.2, shine('cnt.small', (.45, .62, .85), .55), .3, corner=1.6)); text(('◀', '▶', '戻る', '決定')[i], x, y - .2, z + 1.3, 5, M['ink'], '6')
    # how it is held: two arms to the shelf, and its cables
    for x in (-150, 150): box('arm', x - 13, x + 13, -84, -50, -70, -52, M['paint'], 2); cross(x, -58, -51.8, 3)
    for i, x in enumerate((-60, -48, 74)): rod('cable', [(x, -40, -72), (x + 6, -66, -88), (x - 16 - i * 8, -78, -60 - i * 9), (x - 60, -80, -50)], 2.6, M['rubber'], 8)

# ------------------------------------------------------------------ one bay of the island

def bay():
    """what belongs to one machine: the ledge and what is under it, the boards beside and over it, unit and counter"""
    x0, x1 = -PITCH / 2, PITCH / 2; b0, b1 = X + 1.2, PITCH + UNIT[0] - 1.2; mid = (b0 + b1) / 2
    # --- the ledge: a folded sheet with a low bead at its edge that stops balls
    e = LEDGE; top = [(-90, BOT), (e - 17, BOT)] + [(e - 17 + 2.2 * i, BOT + 3.1 * (.5 - .5 * math.cos(pi * i / 5))) for i in range(1, 6)] + [(e - 6 + 6 * math.sin(a * pi / 12), BOT - 2.9 + 6 * math.cos(a * pi / 12)) for a in range(1, 7)] + [(e, BOT - 24)] + [(e - 2 + 2 * math.cos(a * pi / 4), BOT - 24 - 2 * math.sin(a * pi / 4)) for a in range(1, 5)] + [(e - 4, BOT - 12)]
    along('ledge', top, x0 + .35, x1 - .35, M['sheet']); box('core', x0, x1, BOT - 26, BOT - 1.6, -90, e - 9, M['void'], 0)
    for x in (x0 + 26, x1 - 26):
        with at(x, BOT + .1, -58, rx=-pi / 2): cross(0, 0, 0, 3)
    # a place for a cup: a soft ring let into the sheet
    with at(254, BOT, 196, rx=-pi / 2): lathe('cup ring', [(45, 0), (45, 1.4), (43.8, 2.4), (41, 2.6), (39.6, 1.6), (39, .5), (.001, .45)], M['rubber'], n=72)
    # --- under it: a dark apron, a door with its lock and louvres, the foot rail, the kick plate that shoes have scuffed
    box('apron', x0 + .5, x1 - .5, BOT - 58, BOT - 26.5, -70, e - 26, M['foot'], 2)
    d0, d1 = FLOOR + 96, BOT - 62
    box('door', x0 + 1.4, x1 - 1.4, d0, d1, -78, -52, M['foot'], 1.2); box('behind', x0, x1, FLOOR, BOT - 30, -110, -80, M['void'], 0)
    for i in range(6): box('louvre', 96, 236, d0 + 34 + i * 15, d0 + 41 + i * 15, -52.6, -51.6, M['void'], .4); box('louvre', 94, 238, d0 + 41 + i * 15, d0 + 45 + i * 15, -52, -46, M['foot'], 1.9)
    lathe('lock', [(10, 0), (10, 2), (9, 3), (6, 3), (5.8, 2), (3.2, 2), (3, 3), (.001, 3)], M['chrome'], (-250, d1 - 40, -52), 40)
    along('kick', [(-54, FLOOR + 92), (-50, FLOOR + 91), (-49.4, FLOOR + 88), (-49.4, FLOOR + 3), (-46, FLOOR + 1)], x0 + .5, x1 - .5, M['sheet'])
    bar('rail', (x0, FLOOR + 168, 36), (x1, FLOOR + 168, 36), 13, M['chrome'], 32); box('stay', x1 - 11, x1 + 11, FLOOR + 158, FLOOR + 178, -54, 30, M['paint'], 3); lathe('rose', [(15.5, -9), (15.5, 9)], M['zinc'], (x1, FLOOR + 168, 36), 32, (0, pi / 2, 0))
    rod('hook', [(mid, BOT - 60, e - 66), (mid, BOT - 84, e - 66), (mid, BOT - 98, e - 52), (mid, BOT - 90, e - 38), (mid, BOT - 80, e - 36)], 3.2, M['chrome'], 12); box('hook plate', mid - 13, mid + 13, BOT - 62, BOT - 58, e - 82, e - 50, M['chrome'], 1.2)
    # --- between this machine and the next one's unit: a narrow board, screwed, with sockets and cards
    box('back', b0 - 12, b1 + 12, BOT, TOP + 12, -300, -40, M['void'], 0); box('board', b0, b1, BOT + 1, TOP - 1, -40, -9, M['board'], 1.3)
    for y in (BOT + 16, -60, TOP - 14): cross(mid - 17, y, -9.1, 2.8); cross(mid + 17, y + .6, -9.1, 2.8)
    with at(mid, -330, -9, rz=.008):
        plate('plate', rect(42, 96), 0, 6.5, M['satin'], 1.4, corner=4)
        for y in (32, 12): plate('frame', [(a, b + y) for a, b in rect(22, 12)], 6.5, 7.7, M['abs'], .4, holes=[[(a, b + y) for a, b in rect(16.4, 7.2)]], corner=1.5); box('port', -8, 8, y - 3.4, y + 3.4, 5, 6.6, M['void'], 0); lit(box('tongue', -6.4, 6.4, y + .4, y + 2, 5.6, 7, shine('usb', (.05, .3, 1), 1.4), .2))
        art.put('charge-plate', 0, -23, 6.62, 'silk', .72); cross(0, -39, 6.4, 2.2); cross(0, 43.4, 6.4, 2)
    for name, y, k, r in (('hall-smoke', 96, .3, -.014), ('call-plate', 20, 1.12, .011), ('hall-belongings', -34, .31, .02), ('hall-minors', -238, .21, -.018)):
        w, h = [q * k for q in art.SIZES[name]]
        with at(mid + 1.2 * (r > 0), y, -9, rz=r):
            art.put(name, 0, 0, .5, 'paper', k); plate('holder', rect(w + 3, h + 3), .8, 2.4, M['pane'], .4, corner=1.5)
    # --- over the machine: a drawn rail, the shelf, the counter on it, a white board washed from above, the cornice
    rail = [(-300, TOP + 1), (26, TOP + 1), (28, TOP + 1.8), (29, TOP + 3.6), (29, TOP + 7), (27.6, TOP + 7.8), (27.6, TOP + 9.4), (29, TOP + 10.2), (29, TOP + 16), (28, TOP + 18), (25, TOP + 19), (-150, TOP + 19)]
    along('rail', rail, x0 + .3, x1 - .3, M['alu']); box('shelf', x0 + .4, x1 - .4, TOP + 19, TOP + 22, -150, 18, M['foot'], .6)
    f0, f1 = TOP + 22, TOP + 372; along('fascia', [(-150, f0), (-150, f1 - 60), (-146, f1 - 36), (-134, f1 - 14), (-112, f1)], x0 + .6, x1 - .6, M['fascia'], 60); box('joint', x1 - 1.4, x1 + 1.4, f0, f1, -156, -151, M['void'], 0)
    box('cornice', x0 + .3, x1 - .3, f1, f1 + 86, -170, -18, M['board'], 2); along('trim', [(-18, f1 - 1), (-15, f1 - 1), (-14, f1), (-14, f1 + 12), (-15, f1 + 13), (-18, f1 + 13)], x0 + .3, x1 - .3, M['alu'])
    for y in (f1 + 17, f1 + 74): box('groove', x0 + .3, x1 - .3, y, y + 5, -18.4, -17, M['foot'], .4); lit(box('line', x0 + 1, x1 - 1, y + 1.4, y + 3.6, -17.6, -16.6, shine('hem', (.45, .8, 1), 2.4), .3))
    along('band', [(-17.8, f1 + 23), (-17, f1 + 24), (-17, f1 + 72), (-17.8, f1 + 73)], x0 + .3, x1 - .3, M['bandage'])
    lit(box('cove', x0 + 3, x1 - 3, f1 - 5, f1 - 1, -74, -60, shine('cove', (.86, .95, 1), 15, True), .8)); box('channel', x0 + 1, x1 - 1, f1 - 7, f1, -58.5, -56, M['alu'], .5); box('channel', x0 + 1, x1 - 1, f1 - 3, f1, -78, -75.5, M['alu'], .5)
    lit(box('uplight', x0 + 10, x1 - 10, f1 + 84, f1 + 88, -150, -110, shine('up', (.93, .97, 1), 34, True), 0)); box('kerb', x0, x1, f1 + 84, f1 + 104, -46, -34, M['board'], 1)
    with at(0, TOP + 40, -148.6): art.put('rate-strip', 0, 0, 0, 'film', 1.4)
    unit(); tray(); arm()

CARDS = [
    (('hall-new', -112, 268, .62, -.012), ('hall-rate', 92, 246, .37, .009), ('hall-rules', 214, 246, .37, -.013)),
    (('hall-rules', -226, 250, .37, .011), ('hall-new', -6, 262, .62, .008), ('hall-smoke', 172, 258, .56, -.02)),
    (('hall-rate', -214, 248, .37, -.007), ('hall-belongings', -76, 268, .74, .014), ('hall-stop', 84, 284, .62, -.01), ('hall-minors', 226, 246, .5, .012))]
def cards(i):
    """prints hung by hand under the wash of the lamp, none quite straight, their tape grown yellow"""
    for name, x, y, k, r in CARDS[i]:
        w, h = [q * k for q in art.SIZES[name]]
        with at(x, TOP + y, -149.2, rz=r):
            box('card', -w / 2, w / 2, -h / 2, h / 2, 0, .9, M['paper'], .2); art.put(name, 0, 0, .96, 'paper', k)
            for q in (-1, 1): box('tape', q * w * .32 - 11, q * w * .32 + 11, h / 2 - 6, h / 2 + 8, .95, 1.15, M['tape'], .05)

def taken():
    """a card that keeps a seat, hung over the back of a stool"""
    w, h = art.SIZES['seat-taken']; box('card', -w / 2, w / 2, -h / 2, h / 2, -1, 0, M['paper'], .2); art.put('seat-taken', 0, 0, .1, 'film'); rod('cord', [(-46, h / 2 - 6, 1), (-50, h / 2 + 60, -4), (-30, h / 2 + 120, -26), (30, h / 2 + 120, -26), (50, h / 2 + 60, -4), (46, h / 2 - 6, 1)], 1.6, M['red'], 8)

def number(n, rx=0.0, rz=0.0):
    """the machine's number: lit on the counter's face and on a small lamp that stands on the shelf"""
    with at(0, TOP + 92, -84, rx=.2 + rx, rz=rz): lit(text(str(n), -173, 34, 11.2, 19, shine('cnt.no', (.8, .9, 1), 1.1), face='DIN Alternate Bold')); text('番台', -173, 18, 11.2, 5, M['print'], '5')
    with at(262, TOP + 58, -66, rx=.12):
        plate('box', rect(60, 40), -20, 0, M['satin'], 2, corner=5); box('foot', -8, 8, -40, -14, -18, -8, M['satin'], 1)
        if f'number-{n}' in art.SIZES: lit(art.put(f'number-{n}', 0, 0, .1, 'lit', 1.18, .5))
        else: plate('lamp', rect(54, 33), 0, .6, M['gloss'], .2, corner=3); text(str(n), 0, 0, .8, 19, M['paper'], face='DIN Alternate Bold')

# ------------------------------------------------------------------ the stool

def sheet_of(name, f, us, vs, m, m2=None, second=None, uv=None):
    """a surface f(u, v) in millimetres over two lists of places"""
    me = bpy.data.meshes.new(name); n = len(us); P = [f(u, v) for v in vs for u in us]; fs = []; k = []
    for j in range(len(vs) - 1):
        for i in range(n - 1): fs.append((j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i)); k.append(bool(second and second((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)))
    me.from_pydata([[c * K for c in p] for p in P], [], fs); me.shade_smooth(); o = obj(bpy.data.objects.new(name, me), m)
    if m2: me.materials.append(m2); me.polygons.foreach_set('material_index', [int(q) for q in k])
    if uv:
        l = me.uv_layers.new().data
        for p in me.polygons:
            for li, vi in zip(p.loop_indices, p.vertices): l[li].uv = uv(*P[vi])
    return o

def around(marks, n, width=.012):
    """places from -1 to 1, closer together at the edge and at seams"""
    a = {round(math.sin(pi / 2 * (2 * i / n - 1)), 5) for i in range(n + 1)}
    for m in marks: a = {q for q in a if abs(q - m) > width} | {m + d * width for d in (-1, -.6, -.3, 0, .3, .6, 1)}
    return sorted(a)

def squircle(u, v, n=4.0):
    """a square's (u, v) laid into a rounded outline, and how near it is to that outline, 0 to 1"""
    r = max(abs(u), abs(v))
    if r < 1e-6: return 0, 0, 0
    g = (abs(u) ** n + abs(v) ** n) ** (1 / n); k = 1 - r ** 3 + r ** 3 * r / g; return u * k, v * k, min(1, g * k)
def dent(d, w): return math.exp(-(d / w) ** 2)

def stool():
    """a stool of the kind halls have: contoured seat with punched sides, a shell back with a pocket, one post"""
    SY = 505; L = M['leather']; us = around((-.6, .6), 74); vs = around((.8,), 66)
    def top(u, v):
        x, z, e = squircle(u, v); w = 207 - 20 * max(0, v) ** 2 - 9 * dent(v - .62, .22); X_, Z_ = x * w, z * 203
        h = 40 * max(0, 1 - e ** 4) ** .5 + 15 * abs(u) ** 2.4 * (1 - .4 * abs(v)) - 17 * max(0, -v - .3) ** 2 + 7 * max(0, v) ** 2 - 5 * dent(v - .25, .4) * (1 - u * u)
        h -= 3.6 * (dent(u - .6, .008) + dent(u + .6, .008)) * (e < .985) + (2.8 * dent(v - .8, .009) if abs(u) < .6 else 0)
        h -= 9 * dent(X_, 5 + 2 * abs(z)) * max(0, 1 - ((v + .05) / .42) ** 2)
        return X_, SY + h, Z_
    sheet_of('seat', top, us, vs, L, M['punched'], lambda u, v: abs(u) > .615, lambda x, y, z: (x / 5.2, z / 5.2 + (.5 if int(x / 5.2 + 900) % 2 else 0)))
    edge = [top(u, -1) for u in us] + [top(1, v) for v in vs[1:]] + [top(u, 1) for u in us[-2::-1]] + [top(-1, v) for v in vs[-2:0:-1]]
    def hoop(s, y): return [(x * s, y + (p - SY) * .55, z * s) for x, p, z in edge]
    loft('side', [[(x, y, z) for x, y, z in edge], hoop(1.004, SY - 9), hoop(1.003, SY - 22), hoop(.985, SY - 31)], L, sharp=85); loft('piping', [hoop(1.0, SY - 29), hoop(1.018, SY - 31), hoop(1.022, SY - 34), hoop(1.012, SY - 37), hoop(.99, SY - 38)], M['rubber']); loft('pan', [hoop(.985, SY - 36), hoop(.975, SY - 46), hoop(.9, SY - 56), hoop(.6, SY - 60)], M['abs'], (False, True))
    # stitches at both sides of the seams, each a short bent thread
    vsx = []; fsx = []
    for s in (-1, 1):
        for d in (-.021, .021):
            v = -.86
            while v < .86:
                a, b = Vector(top(s * (.6 + d), v)), Vector(top(s * (.6 + d), v + .019)); q = (b - a).normalized(); r = Vector((q.z, 0, -q.x)) * .55; i = len(vsx); up = Vector((0, .9, 0)); mm = (a + b) / 2
                vsx += [p * K for p in (a - r, a + r, mm + r + up, mm - r + up, b - r, b + r)]; fsx += [(i, i + 1, i + 2, i + 3), (i + 3, i + 2, i + 5, i + 4)]; v += .029
    skin('stitch', vsx, fsx, M['grey'])
    # the back: a pad in front of a moulded shell, both bent round the sitter
    BY = SY - 34; H = 505
    def body(u, v):
        x, y, e = squircle(u, v, 3.4 if v > 0 else 4.5); t = (y + 1) / 2; q = min(1, t / .72); w = 104 + 104 * q * q * (3 - 2 * q) - 14 * max(0, t - .72) / .28; return x * w, BY + H * t, 196 + 66 * t + 18 * math.sin(pi * t) - 58 * (x * w / 200) ** 2 * (.35 + .65 * t), x, e
    def pad(u, v):
        x, y, z, _, _ = body(u * .955, .1 + v * .865); e = squircle(u, v, 3.4 if v > 0 else 4.5)[2]; h = 26 * max(0, 1 - e ** 4) ** .5 + 9 * dent(v + .35, .3) - 3 * (dent(u - .6, .01) + dent(u + .6, .01)) * (e < .98) - 2.6 * dent(v - .35, .012) * (abs(u) < .6); return x, y, z - 8 - h
    pu = around((-.6, .6), 56); pv = around((.35,), 60, .016); sheet_of('pad', pad, pu, pv, L, M['punched'], lambda u, v: abs(u) > .615, lambda x, y, z: (x / 5.2, y / 5.2 + (.5 if int(x / 5.2 + 900) % 2 else 0)))
    bu = around((-.8, .8), 52, .03); bv = around((.02, -.9, .86), 70, .03)
    def shell(u, v):
        x, y, z, a, b = body(u, v); e = b; h = 13 * max(0, 1 - e ** 9) ** .5; k = max(0, min(1, (.8 - abs(u)) / .05)) # the frame stands proud, inside it a net above and a pocket below
        lip = .02 + .10 * (1 - (u / .8) ** 2) * -1; s = max(0, min(1, (v - lip) / .035)); up = max(0, min(1, (.86 - v) / .05)); low = max(0, min(1, (v + .9) / .06))
        h += k * (s * up * -9 + (1 - s) * low * (7 + 9 * (1 - (u / .8) ** 2) * (1 - ((v + .45) / .6) ** 2))); return x, y, z + h
    sheet_of('shell', shell, bu, bv, M['abs'], M['net'], lambda u, v: abs(u) < .77 and .06 < v < .82)
    rim = lambda f, k: [f(u, -1) for u in k[0]] + [f(1, v) for v in k[1][1:]] + [f(u, 1) for u in k[0][-2::-1]] + [f(-1, v) for v in k[1][-2:0:-1]]
    g = rim(lambda u, v: body(u, v)[:3], (bu, bv)); g2 = [(x * .985, y, z - 9) for x, y, z in g]; loft('edge', [g, [(x * .997, y, z - 4) for x, y, z in g], g2], M['abs'], sharp=85); loft('fill', [g2, [(x * .9, BY + H / 2 + (y - BY - H / 2) * .9, z - 9) for x, y, z in g]], M['abs'])
    loft('arm', [[(a, y + b * q, z + b * p) for a, b in ((-52, -4), (52, -4), (55, 0), (52, 4), (-52, 4), (-55, 0))] for y, z, p, q in ((SY - 64, 30, 0, 1), (SY - 64, 168, 0, 1), (SY - 58, 186, .5, .87), (SY - 42, 194, .9, .45), (SY + 60, 198, 1, 0))], M['foot'], (True, True))
    # a number tag, the post with its gas lift and lever, the foot bolted to the floor under a rubber skirt
    lathe('hub', [(70, SY - 72), (70, SY - 62), (40, SY - 60)], M['foot'], rot=(-pi / 2, 0, 0), n=48); lathe('post', [(25, 62), (25, SY - 200), (24, SY - 198), (24, SY - 196), (31, SY - 194), (32, SY - 190), (32, SY - 72)], M['chrome'], rot=(-pi / 2, 0, 0), n=48)
    lathe('boot', [(98, 0), (98, 5), (95, 9), (80, 12), (56, 20), (42, 36), (36, 58), (34, 74), (33, 92), (30, 96), (25, 97)], M['rubber'], rot=(-pi / 2, 0, 0), n=64)
    for i in range(4):
        with at(82 * math.cos(pi / 4 + i * pi / 2), 11, 82 * math.sin(pi / 4 + i * pi / 2), rx=-pi / 2): lathe('bolt', [(7, 0), (7, 4), (6, 5.4), (.001, 6)], M['zinc'], n=6)

# ------------------------------------------------------------------ machines

def lens(name, a, b, k):
    """coloured resin with LEDs in a row behind it: hot spots, a cut pattern, a gloss coat"""
    m = mat('h.' + name, Base_Color=(*[.5 * c for c in a], 1), Roughness=.12); n = Nodes(m); s = n.new('SeparateXYZ'); n.t.links.new(n.new('TexCoord').outputs['Object'], s.inputs[0])
    v = n.new('TexVoronoi'); v.inputs['Scale'].default_value = .42; n.t.links.new(n.new('TexCoord').outputs['Object'], v.inputs['Vector']); hot = n.math('POWER', 2.718, n.math('MULTIPLY', v.outputs['Distance'], -3.2))
    f = n.new('TexVoronoi'); f.inputs['Scale'].default_value = .5; n.t.links.new(n.new('TexCoord').outputs['Object'], f.inputs['Vector']); c = n.mix(n.span(s.outputs[1], -24, 32, 0, 1), a, b)
    n.set('Emission Color', n.mix(n.math('MULTIPLY', hot, .22), c, (1, 1, 1))); n.set('Emission Strength', n.math('MULTIPLY', n.math('ADD', .12, n.math('MULTIPLY', hot, 1.5)), n.math('MULTIPLY', n.math('ADD', .45, f.outputs['Color']), k))); n.b.inputs['Coat Weight'].default_value = 1; n.b.inputs['Coat Roughness'].default_value = .05
    n.bump(f.outputs['Distance'], .5, .1); m.cycles.emission_sampling = 'FRONT'; return m

def show(name, a, b, c, k):
    """some moving picture, caught: broad shapes in the machine's colours"""
    m = mat('h.' + name, Base_Color=(0, 0, 0, 1)); n = Nodes(m); u = n.new('TexCoord').outputs['UV']; mp = n.new('Mapping'); mp.inputs['Scale'].default_value = (2.6, 1.6, 1); n.t.links.new(u, mp.inputs[0])
    t = n.new('TexNoise'); t.inputs['Scale'].default_value = 1.7; t.inputs['Distortion'].default_value = 2.2; t.inputs['Detail'].default_value = 5; n.t.links.new(mp.outputs[0], t.inputs['Vector']); r = n.new('ValToRGB'); e = r.color_ramp.elements; e[0].position = .3; e[0].color = (*[q * .1 for q in a], 1); e[1].position = .72; e[1].color = (1, .97, .9, 1)
    for p, q in ((.45, a), (.55, b), (.62, c)): e.new(p).color = (*q, 1)
    n.t.links.new(t.outputs[0], r.inputs[0]); n.set('Emission Color', r.outputs[0]); n.b.inputs['Emission Strength'].default_value = k; m.cycles.emission_sampling = 'FRONT'; return m

def rival(name, body, a, b, c, title, metal=False):
    """another machine, for the island across the aisle: seen from two metres and in the chrome of this one"""
    door = mat('h.' + name + '.door', Base_Color=(*body, 1), Roughness=.2, Metallic=.6 if metal else 0, Coat_Weight=.8, Coat_Roughness=.06); la = lens(name + '.lens', a, b, 1.2); g, s = M['gloss'], M['satin']; zo = 34
    box('shell', -X, X, BOT, TOP, -84, -14, M['abs'], 2); box('rear', -X + 14, X - 14, BOT + 60, TOP - 20, -150, -84, M['void'], 0)
    ring = [(217 * math.cos(q) * .985, 217 * math.sin(q) + (14 if math.sin(q) > 0 else -14)) for q in [2 * pi * i / 72 for i in range(72)]]
    plate('door', rect(2 * X - 6, TOP - BOT - 100), -14, zo, door, 5, holes=[[(x, y - (TOP + BOT) / 2 - 47) for x, y in ring]], corner=26).location = (0, ((TOP + BOT) / 2 + 47) * K, 10 * K)
    plate('rim', [(x * 1.035, y * 1.035) for x, y in ring], zo - 2, zo + 9, M['chrome'], 2, holes=[ring]); plate('glass', ring, 24, 27, M['clear'], .3)
    flat(-215, 215, -232, 232, -2, show(name + '.board', [q * .35 for q in a], [q * .4 for q in b], [q * .3 for q in c], .22)); lit(flat(-125, 125, -46, 128, -1, show(name + '.lcd', a, b, c, .7)))
    for i in range(3): # the figures it stopped on
        q = str(random.choice((1, 3, 4, 5, 6, 7, 8))); x = -78 + i * 78
        for d, mm in ((0, shine(name + '.edge', (1, .96, .85), 1.1)), (2.5, shine(name + '.fig', [(a, b, c)[i % 3][j] * .8 for j in range(3)], 1))): t = lit(text(q, x + d * .3, 40 - d * .3, .5 + d * .2, 116 - d * 5, mm, '9', wide=.9)); t.data.offset = (.35 if d == 0 else 0)
    for i in range(9): # mouldings round the picture and lamps behind them
        q = pi * (.18 + .08 * i) if i < 5 else -pi * (.12 + .19 * (i - 4)); w = random.uniform(26, 46); x, y = 176 * math.cos(q + (pi / 2 if i < 5 else 0)) * .98, 176 * math.sin(q) + 8
        if abs(x) < 150 and -58 < y < 140: y = 172 if y > 40 else -92
        with at(x, y, 2, rz=random.uniform(-.7, .7)): plate('ornament', [(a * random.uniform(.8, 1.2), b * random.uniform(.8, 1.2)) for a, b in ((-w * .5, -11), (w * .5, -15), (w * .62, 4), (w * .3, 15), (-w * .42, 12))], 0, random.uniform(8, 20), random.choice((door, M['chrome'], la)), 2, corner=4)
    plate('lcd frame', [(x, y + 41) for x, y in rect(280, 206)], -1, 16, door, 3, holes=[[(x, y + 41) for x, y in rect(248, 172)]], corner=22)
    dots('nails', [(x, y, 8) for x, y in ((random.uniform(-190, 190), random.uniform(-200, 180)) for _ in range(420)) if x * x + y * y < 200 ** 2 and not (abs(x) < 148 and -70 < y < 150)], 2.2, 4, M['gold']); lathe('mouth', [(16, 0), (16, 14), (10, 15), (10, 2)], door, (0, -118, 0), 24)
    for q in (-1, 1): # lamps down both sides, broken into three by metal bands, and a speaker at each upper corner
        for y0, y1 in ((-196, -60), (-44, 96), (112, 214)):
            r = []
            for i in range(13):
                t = i / 12; y = y0 + (y1 - y0) * t; w = 13 * math.sin(pi * (.12 + .76 * t)) ** .5; xc = q * (238 + 4 * math.cos((y - 10) / 120)); r.append([(xc + w * math.cos(p) * 1.25, y, zo - 4 + 30 * max(0, math.sin(p)) * math.sin(pi * (.1 + .8 * t)) ** .4) for p in [pi * j / 10 for j in range(11)]])
            lit(loft('lamp', r, la, closed=False, sharp=60))
        for y in (-52, 104, 222): plate('band', [(x + q * 238, y0 + y) for x, y0 in rect(42, 14)], zo, zo + 22, M['chrome'], 3, corner=3)
        lathe('speaker', [(36, 0), (36, 9), (33, 13), (30, 12), (29, 7), (15, 3), (.001, 2)], M['chrome'], (q * 214, 276, zo), 48); lathe('grille', [(29, 8), (15, 4.5), (.001, 3.5)], M['abs'], (q * 214, 276, zo), 32)
    crown = [(-172, 246), (-120, 312), (-40, 300), (0, 318), (40, 300), (120, 312), (172, 246), (90, 232), (0, 246), (-90, 232)]
    lit(plate('crown', crown, zo, zo + 34, la, 5, corner=12)); lit(text(title, 0, 274, zo + 34.6, 50, shine(name + '.title', (1, .96, .85), 1.8), '9'))
    # trays, button, handle
    front = lambda y, d: [(-X + 6, y, zo), (-X + 6, y, zo + d * .62), (-X + 26, y, zo + d * .8), (-90, y, zo + d), (90, y, zo + d), (X - 26, y, zo + d * .8), (X - 6, y, zo + d * .62), (X - 6, y, zo)]
    loft('upper', [front(-246, 60), front(-252, 78), front(-300, 92), front(-338, 100), front(-344, 92)], door, (True, True), sharp=50); loft('lower', [front(-346, 86), front(-350, 96), front(-398, 116), front(-410, 110)], g, (True, True), sharp=50); box('skirt', -X + 4, X - 4, BOT, -412, -14, zo + 24, s, 3)
    with at(0, -246, 84, rx=-1.15): lathe('button ring', [(52, -14), (52, 6), (46, 12), (42, 8)], M['chrome'], n=56); lit(lathe('button', [(42, 4), (41, 14), (33, 23), (18, 28), (.001, 30)], lens(name + '.button', b, a, 1.8), n=48))
    lathe('handle', [(54, 0), (54, 12), (40, 20), (38, 40), (46, 44), (46, 62), (40, 70), (20, 74), (.001, 75)], M['chrome'], (196, -384, zo + 60), 56)

def lcd_still(k=1.15):
    """the picture the neighbours show"""
    f = ROOT + '/design/aurora/lcd-normal.webp'; m = mat('h.still', Base_Color=(0, 0, 0, 1), Roughness=.2); n = Nodes(m); i = n.new('TexImage'); i.image = bpy.data.images.load(f); n.set('Emission Color', i.outputs[0]); n.b.inputs['Emission Strength'].default_value = k; m.cycles.emission_sampling = 'FRONT'; return m

ICE = [(.1, .35, 1), (.06, .55, 1), (.05, 1, .5), (.12, .4, 1), (.12, .4, 1), (.05, 1, .5), (.06, .55, 1), (.1, .35, 1)]
TINT = {**{f'ice{i}': c for i, c in enumerate(ICE)}, 'crystal': (.7, .85, 1), 'board': (.35, .6, 1), 'lens': (1, .45, .1), 'mouths': (1, .8, .55)}
def twin(made):
    """this machine once more, its lamps on: the same meshes, the lamps' white made into the colours the game shows at rest"""
    col = bpy.data.collections.new('hall.twin'); seen = {}
    def tinted(m, c):
        if m is None: return None
        if (m.name, c) not in seen:
            n = m.copy(); seen[(m.name, c)] = n
            if n.use_nodes:
                for q in n.node_tree.nodes:
                    for name in ('Emission Color', 'Color'):
                        if q.type in ('BSDF_PRINCIPLED', 'EMISSION') and name in q.inputs and not q.inputs[name].is_linked: v = q.inputs[name].default_value; q.inputs[name].default_value = (v[0] * c[0], v[1] * c[1], v[2] * c[2], 1)
        return seen[(m.name, c)]
    pair = {}
    for o in made:
        if o.lightgroup == 'lcd' or o.type == 'CAMERA': continue
        n = o.copy(); pair[o] = n; col.objects.link(n); n['layer'] = 'hall'; n.hide_render = False; g = o.lightgroup
        if g:
            n.lightgroup = 'hall'; c = TINT.get(g)
            if c and o.type == 'LIGHT': n.data = o.data.copy(); n.data.color = tuple(a * b for a, b in zip(o.data.color, c))
            elif c and o.data and hasattr(o.data, 'materials'):
                for i, sl in enumerate(o.material_slots): m = tinted(sl.material, c); n.material_slots[i].link = 'OBJECT'; n.material_slots[i].material = m
    for o, n in pair.items():
        if o.parent in pair: n.parent = pair[o.parent]
    q = F['lcd']; s = lit(flat(q['x0'], q['x1'], q['y0'], q['y1'], q['z'] + .4, lcd_still()))
    for c in list(s.users_collection): c.objects.unlink(s)
    col.objects.link(s)
    for (x, y, w, h, c) in ((-150, 90, 120, 420, (.1, .5, 1)), (150, 90, 120, 420, (.08, .8, .7)), (0, -285, 120, 60, (1, .45, .1))):
        o = panel('spill', (x, y, 62), (x, y - 40, 400), w, h, .9, c); o.visible_camera = o.visible_glossy = o.visible_transmission = False
        for q in list(o.users_collection): q.objects.unlink(o)
        col.objects.link(o)
    return col

# ------------------------------------------------------------------ small things

def cup():
    p = mat('h.cup', Base_Color=(.75, .74, .7, 1), Roughness=.6); n = Nodes(p); s = n.new('SeparateXYZ'); n.t.links.new(n.new('TexCoord').outputs['Object'], s.inputs[0]); h = s.outputs[2]
    n.set('Base Color', n.mix(n.math('MULTIPLY', n.math('GREATER_THAN', h, 2.6), n.math('LESS_THAN', h, 6.6)), (.75, .74, .7), (.05, .16, .2)))
    lathe('cup', [(24, 3), (25.6, .4), (26.8, 0), (27.2, .8), (27, 4), (35.6, 92)], p, rot=(-pi / 2, 0, 0), n=64); lathe('lid', [(35.8, 88), (37.8, 88.4), (38.8, 90), (38.2, 92.4), (39.6, 94), (39.4, 97), (37.4, 98), (35.4, 97), (34.2, 99), (33.6, 106), (32, 107.6), (30, 107), (29, 104), (.001, 103.6)], M['white'], rot=(-pi / 2, 0, 0), n=64); box('sip', -5, 5, 103.4, 104.4, 20, 25, M['void'], .4)

def bottle():
    w = [(16, 3), (23, 0), (27, .6), (31, 6)] + [(31.4 - 1.5 * math.sin((h - 10) * pi / 12) ** 2, h) for h in range(10, 76, 2)] + [(32, 80), (32, 134)] + [(32 - 19 * ((h - 134) / 46) ** 1.7, h) for h in range(136, 180, 3)] + [(12.6, 182), (12.4, 186), (16, 187), (16, 189), (12.4, 190), (12.2, 204)]; t = clear('h.tea', (.62, .22, .03, 1), 1.33, 0, 0)
    lathe('pet', w, M['clear'], rot=(-pi / 2, 0, 0), n=56, smooth=True); lathe('tea', [(.001, 1.5)] + [(max(.1, r - .7), h + .4) for r, h in w if h < 150] + [(.001, 150)], t, rot=(-pi / 2, 0, 0), n=56)
    l = mat('h.label', Base_Color=(.02, .2, .07, 1), Roughness=.3); n = Nodes(l); s = n.new('SeparateXYZ'); n.t.links.new(n.new('TexCoord').outputs['Object'], s.inputs[0]); n.set('Base Color', n.mix(n.math('GREATER_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', s.outputs[2], 10.7)), 1.9), (.75, .75, .62), (.02, .2, .07))); lathe('label', [(32.2, 82), (32.2, 132)], l, rot=(-pi / 2, 0, 0), n=56)
    with at(0, 0, 32.4): text('緑茶', 0, 107, 0, 21, M['green'], '8')
    c = plate('cap', [((14.8 + .5 * (i % 2)) * math.cos(pi * i / 60), (14.8 + .5 * (i % 2)) * math.sin(pi * i / 60)) for i in range(120)], 191, 205, M['white'], .8); c.matrix_basis = Matrix.Rotation(-pi / 2, 4, 'X') @ c.matrix_basis

def can():
    m = mat('h.can', Base_Color=(.012, .02, .05, 1), Metallic=.7, Roughness=.28); lathe('can', [(21, 2), (23.5, 0), (25, 1), (26.3, 6), (26.4, 96), (25.6, 100), (23.6, 104)], m, rot=(-pi / 2, 0, 0), n=56); lathe('end', [(23.6, 104), (24.2, 105.6), (23.4, 106.4), (22.4, 105.4), (21.8, 102), (.001, 102.4)], M['chrome'], rot=(-pi / 2, 0, 0), n=56)
    with at(0, 0, 26.6): text('BLACK', 0, 56, 0, 13, M['alu'], face='DIN Condensed Bold'); text('無糖', 0, 40, 0, 7, M['alu'], '6')
    with at(0, 102.6, 0, rx=-pi / 2): plate('tab', [(x, y + 6) for x, y in rect(14, 24)], .6, 1.8, M['chrome'], .5, holes=[[(x, y + 11) for x, y in rect(8, 8)]], corner=6)

def phone():
    with at(0, 0, 0, rx=-pi / 2): plate('phone', rect(71, 146), .2, 8, M['foot'], 1.6, corner=9); plate('glass', rect(68, 143), 7.6, 8.4, M['gloss'], .3, corner=8)

def ballbox():
    """a box for balls: thin tinted resin, walls leaning out, a broad rim with grips, ribs"""
    m = clear('h.boxblue', (.03, .16, .7, 1), 1.49, .08, .05)
    r = lambda w, d, c=16: [(-w / 2, -d / 2, c), (-w / 2, d / 2, c), (w / 2, d / 2, c), (w / 2, -d / 2, c)]
    L_ = r(262, 176); tub('box', L_, [(0, 0), (-3, 1), (-9, 62), (-10, 64), (-22, 64), (-23, 63), (-23, 56), (-21.4, 56), (-21.4, 62), (-10.6, 62), (-7.4, 60), (-1, 3)], m, (True, True))
    for s in (-1, 1):
        for i in range(-4, 5): box('rib', i * 27 - 1, i * 27 + 1, 4, 60, s * 92 - 2, s * 92 + 2, m, .4)
def balls(n=150):
    sph = [(max(.001, 5.5 * math.sin(pi * i / 14)), -5.5 * math.cos(pi * i / 14)) for i in range(15)]; first = None; st = mat('h.ball', Base_Color=(.75, .75, .74, 1), Metallic=1.0, Roughness=.08)
    for j in range(12):
        for i in range(18):
            x, z = -118 + i * 13.6 + (j % 2) * 6.8 + random.uniform(-1.6, 1.6), -78 + j * 13.4 + random.uniform(-1.6, 1.6); y = 47 + 8 * (1 - (x / 130) ** 2) * (1 - (z / 90) ** 2) + random.uniform(0, 5)
            if first: o = first.copy(); bpy.context.collection.objects.link(o); o.location = (x * K, y * K, z * K)
            else: first = lathe('ball', sph, st, (x, y, z), 20)

def sign(name):
    """a long board on the cornice that says what is played here: a print behind clear resin, held by four standoffs"""
    k = .29; w, h = [q * k for q in art.SIZES[name]]
    box('board', -w / 2, w / 2, -h / 2, h / 2, 6, 9, M['paper'], .4); lit(art.put(name, 0, 0, 9.1, 'lit', k, .35)); plate('cover', rect(w + 8, h + 6), 10, 13, M['pane'], .5, corner=2)
    for q in (-1, 1):
        for e in (-1, 1): lathe('standoff', [(4, 0), (4, 14), (3, 15), (.001, 15.2)], M['chrome'], (q * (w / 2 - 4), e * (h / 2 - 5), 0), 20)

def flag():
    """a poster printed on cloth and hung from the ceiling, the rod in its hem: cloth is never flat"""
    m = art.stock('poster', 'paper'); W, H = 380, 537
    f = lambda u, v: ((u - .5) * W, (v - 1) * H, 7 * math.sin(u * 9 + v * 2) * (1.1 - v) + 22 * (1 - v) ** 2 * math.sin(u * 3 + .6))
    o = sheet_of('cloth', f, [i / 24 for i in range(25)], [i / 16 for i in range(17)], m); l = o.data.uv_layers.new().data
    for p in o.data.polygons:
        for li, vi in zip(p.loop_indices, p.vertices): l[li].uv = ((vi % 25) / 24, vi // 25 / 16)
    for y in (2, -H): bar('rod', (-W / 2 - 8, y, 0), (W / 2 + 8, y, 0), 5, M['white'], 14)
    for q in (-1, 1): bar('wire', (q * 170, 6, 0), (q * 150, 320, 0), .7, M['zinc'], 6)

def beacon():
    """the lamp over the counter that staff look for: a bar with unlit figures, a round face, its bent stem"""
    rod('stem', [(0, -40, -60), (0, 20, -56), (0, 40, 0), (0, 44, 30)], 8, M['satin'], 16); plate('bar', rect(150, 46), 26, 54, M['gloss'], 4, corner=9); digits(5, -52, -11, 54.2, 14, 22, shine('cnt.ghost', (.034, .036, .04), .35)); lit(plate('edge', rect(154, 50), 30, 36, shine('bcn', (.2, .55, 1), 2.2), 1.5, corner=10))
    lathe('socket', [(17, 46), (17, 54), (15, 56)], M['satin'], (0, 0, 34), 40, (-pi / 2, 0, 0)); lit(lathe('cap', [(14.6, 56), (14.6, 82), (13, 88), (8, 91), (.001, 92)], shine('bcn.cap', (.35, .75, 1), 1.6), (0, 0, 34), 40, (-pi / 2, 0, 0)))

# ------------------------------------------------------------------ the room

def line_light():
    """1480 mm of a lamp let into the ceiling: an opal cover in an aluminium channel"""
    c = CEIL; a = 740; o = shine('line', (1, .965, .91), 50, True)
    lit(loft('opal', [[(x, c - 3 - 6 * math.cos(pi / 2 * z / 33), z) for z in range(-33, 34, 11)] for x in (-a + 6, a - 6)], o, closed=False))
    for s in (-1, 1): along('channel', [(s * 34, c - 1), (s * 34, c - 10), (s * 36, c - 11), (s * 52, c - 11), (s * 53, c - 9.5), (s * 53, c)], -a, a, M['white'])
    for x in (-a + 3, a - 3): box('end', x - 3, x + 3, c - 10, c, -34, 34, M['white'], .8)

def overhead():
    """what else is let into 2480 mm of ceiling"""
    c = CEIL; w = M['white']; d = (-pi / 2 + pi, 0, 0)
    for x, z, r in ((-600, 800, 150),):
        for i in range(5): lathe('outlet', [(r - i * 30, 0), (r - i * 30 - 4, 4 + i * 3), (r - i * 30 - 26, 16 + i * 3), (r - i * 30 - 27, 13 + i * 3)], w, (x, c, z), 56, d)
        lathe('throat', [(r - 6, .4), (.001, .5)], M['void'], (x, c, z), 40, d)
    for x, z in ((100, 90), (720, 90), (-520, 90), (-1140, 90), (410, 2150), (-830, 2150)): # small warm lamps over the ledges
        lathe('bezel', [(46, 0), (46, 2.4), (41, 3.4), (36, 1), (31, -26)], w, (x, c, z), 40, d); lit(lathe('spot', [(30, .4), (22, 1.6), (.001, 2)], shine('warm', (1, .74, .46), 62, True), (x, c, z), 24, d))
    lathe('smoke', [(52, 0), (52, 8), (46, 12), (44, 22), (36, 32), (.001, 34)], w, (420, c, 1120), 40, d)
    for x in (900, -200): lathe('rose', [(24, 0), (24, 2), (9, 6), (7, 26), (4, 28), (4, 40), (13, 41), (13, 43), (.001, 43)], M['chrome'], (x, c, 1240), 28, d)
    lathe('dome', [(62, 0), (62, 30), (58, 34)], w, (1100, c, 1000), 40, d); lathe('dome', [(54, 34), (50, 52), (38, 68), (20, 77), (.001, 80)], M['gloss'], (1100, c, 1000), 40, d); lathe('speaker', [(98, 0), (98, 3), (92, 6), (90, 4), (.001, 5)], M['ceiling'], (-980, c, 1180), 48, d)
    for x in (-1240, -310, 620): box('seam', x - .8, x + .8, c - .3, c, -300, 2600, M['grey'], 0)

def player():
    """whoever looks: seen only where the machine mirrors the room"""
    cl = mat('h.coat', Base_Color=(.045, .05, .062, 1), Roughness=.85); sk = mat('h.skin', Base_Color=(.5, .3, .21, 1), Roughness=.5)
    ov = lambda w, d, y, z=0: [(w * math.cos(2 * pi * i / 28), y, 790 + z + d * math.sin(2 * pi * i / 28)) for i in range(28)]
    a = [loft('trunk', [ov(170, 120, -560), ov(185, 125, -430), ov(175, 115, -260), ov(205, 110, -120), ov(215, 100, -40), ov(170, 85, 12), ov(75, 65, 45), ov(58, 60, 60)], cl, (True, True)),
         loft('head', [ov(54, 56, 50), ov(56, 62, 90), ov(70, 86, 120, -6), ov(76, 96, 170, -4), ov(74, 94, 215), ov(56, 74, 250), ov(20, 30, 266)], sk, (True, True)), loft('hair', [ov(79, 88, 160, 18), ov(80, 99, 212, 5), ov(62, 80, 254, 3), ov(24, 34, 272)], M['void'], (False, True))]
    for s in (-1, 1): a.append(rod('sleeve', [(s * 200, -60, 790), (s * 262, -240, 760), (s * 215, -330, 560)], 46, cl)); a.append(lathe('hand', [(20, 0), (38, 30), (36, 70), (14, 100)], sk, (s * 212, -335, 540), 20, (pi, 0, 0)))
    for o in a: o.visible_camera = False; o.visible_shadow = False

def sees(scene, *a):
    """before a picture: the island across the aisle steps back when the camera stands where it is, the seat before this machine is out of the way of near views"""
    c = scene.camera and scene.camera.location / K
    if not c: return
    far = bpy.data.objects.get('HALL.across'); far.location.z = (ACROSS + max(0, c.z + 1300 - ACROSS if c.z > 2120 else 0)) * K
    bpy.data.objects['HALL.seat'].hide_render = c.length < 2300 and abs(c.x) < 1500

def build():
    clock = [time.time()]; made = [o for o in bpy.data.objects if o.get('layer', 'base') != 'hall']
    materials(); w = bpy.data.worlds.new('hall'); bpy.context.scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.05, .052, .056, 1); w.lightgroup = 'hall'
    with layer('hall'):
        own = twin(made) if len(made) > 20 else None; R = {}; clock.append(time.time())
        for name, a in {'ember': ((.55, .012, .02), (1, .12, .03), (1, .5, .05), (1, .85, .3), '炎輪'), 'jade': ((.012, .012, .015), (.05, 1, .35), (.1, .8, 1), (.7, 1, .3), '翠嵐'), 'violet': ((.7, .71, .74), (.6, .15, 1), (.1, .3, 1), (1, .3, .7), '宵星', True), 'sun': ((.5, .3, .08), (1, .55, .08), (1, .2, .05), (1, .9, .5), '黄金丘', True)}.items():
            with group(name) as c: rival(name, *a)
            R[name] = c
        G = {}
        for n in ('hall-banner', 'hall-banner-1'):
            with group(n) as c: sign(n)
            G[n] = c
        with group('counter2') as c: counter(False)
        G['counter2'] = c
        for i in range(3):
            with group(f'cards{i}') as c: cards(i)
            G[f'cards{i}'] = c
        for f in (bay, counter, stool, taken, cup, bottle, can, phone, ballbox, balls, flag, beacon, line_light, overhead):
            with group(f.__name__) as c: f()
            G[f.__name__] = c
        own = own or R['jade']; rnd = random.Random(7)
        for k in range(-SIDES, SIDES + 1):
            x = k * PITCH; put(G['bay'], x)
            if k: put(own, x)
            rx, rz = rnd.uniform(-.012, .012), rnd.uniform(-.006, .006); put(G['counter'], x, TOP + 92, -84).rotation_euler = (.2 + rx, 0, rz)
            with at(x): number(317 + k, rx, rz)
            put(G[f'cards{(k * 2 + 4) % 3}'], x)
            put(G['beacon'], x + 150, TOP + 458 + 40, 0); q = G['flag'];
            if k % 2 == 0: put(G['hall-banner'], x - 60, TOP + 372 + 48, -20)
            if k % 2: put(q, x + rnd.uniform(-40, 40), CEIL - 320, 20 + rnd.uniform(-25, 25), rnd.uniform(-.25, .25))
            s = put(G['stool'], x + rnd.uniform(-22, 22), FLOOR, 720 + rnd.uniform(-30, 60), rnd.uniform(-.32, .32), 'HALL.seat' if k == 0 else 'HALL.stool')
            if k == 1: t = put(G['taken'], 0, 840, 262); t.rotation_euler = (-.15, 0, .03); t.parent = s
        y = BOT; put(G['bottle'], -PITCH + 254, y, 196, .5); put(G['cup'], PITCH + 254, y, 196, -.6); put(G['can'], 2 * PITCH + 256, y, 194, .8); put(G['cup'], -3 * PITCH + 252, y, 197, 2); put(G['bottle'], 4 * PITCH + 254, y, 196, -.9)
        put(G['phone'], PITCH + 268, y, 90, .24); rod('lead', [(PITCH + 287, -346, 0), (PITCH + 287, -360, 26), (PITCH + 300, -430, 60), (PITCH + 294, y + 3, 130), (PITCH + 262, y + 3, 206), (PITCH + 246, y + 5, 175), (PITCH + 252, y + 5, 164)], 1.7, M['white'], 8); box('plug', PITCH + 280.5, PITCH + 293.5, -350, -343, -2, 20, M['white'], 1.6)
        for k, n in ((2, 4), (-3, 3), (-2, 2)):
            for i in range(n):
                q = (k * PITCH + 330 + rnd.uniform(-5, 5), FLOOR + 4 + i * 56, 420 + rnd.uniform(-5, 5), rnd.uniform(-.04, .04)); put(G['ballbox'], *q); put(G['balls'], *q)
        # the ends of this island, and the one behind it, whose top shows over this one
        end = (SIDES + .5) * PITCH
        for s in (-1, 1): box('pillar', min(s * end, s * (end + 160)), max(s * end, s * (end + 160)), FLOOR, TOP + 470, -420, 40, M['foot'], 6); box('sign', s * (end + 80) - 60, s * (end + 80) + 60, -380, 260, 40, 46, M['gloss'], 2); lit(flat(s * (end + 80) - 52, s * (end + 80) + 52, -330, 220, 46.4, shine('sign', (.5, .75, 1), 1.6)))
        box('back', -end, end, FLOOR, TOP + 455, -420, -302, M['foot'], 2)
        for z in (-3300,):
            box('next', -end, end, FLOOR, TOP + 440, z - 500, z, M['board'], 4); lit(box('next cove', -end, end, TOP + 330, TOP + 350, z, z + 8, shine('cove2', (.8, .92, 1), 5), 0))
            for k in range(-SIDES, SIDES + 1, 2): put(G['flag'], k * PITCH + 200, CEIL - 320, z, rnd.uniform(-.25, .25))
        # across the aisle: other machines in the same furniture
        far = bpy.data.objects.new('HALL.across', None); bpy.context.collection.objects.link(far); far['layer'] = 'hall'; far.location = (0, 0, ACROSS * K); far.rotation_euler = (0, pi, 0); kinds = ['ember', 'ember', 'violet', 'jade', 'jade', 'ember', 'sun', 'violet', 'violet', 'jade', 'sun', 'ember', 'ember']
        for k in range(-SIDES, SIDES + 1):
            for e in (put(G['hall-banner-1'], k * PITCH - 60, TOP + 372 + 48, -20), put(G['bay'], k * PITCH), put(G['counter2'], k * PITCH, TOP + 92, -84), put(G[f'cards{k % 3}'], k * PITCH), put(R[kinds[k + SIDES]], k * PITCH), put(G['stool'], k * PITCH + rnd.uniform(-20, 20), FLOOR, 720 + rnd.uniform(-20, 60), rnd.uniform(-.35, .35)), put(G['beacon'], k * PITCH + 150, TOP + 498)): 
                e.parent = far
                if e.instance_collection is G['counter2']: e.rotation_euler = (.2, 0, 0)
        # floor, ceiling, walls
        def plane(name, x0, x1, y, z0, z1, m): me = bpy.data.meshes.new(name); me.from_pydata([(x0 * K, 0, z0 * K), (x1 * K, 0, z0 * K), (x1 * K, 0, z1 * K), (x0 * K, 0, z1 * K)], [], [(3, 2, 1, 0)]); return obj(bpy.data.objects.new(name, me), m, (0, y, 0))
        plane('floor', -8000, 8000, FLOOR, -7000, 6500, M['stone']); plane('ceiling', -8000, 8000, CEIL, -7000, 6500, M['ceiling'])
        wall = M['fascia']
        for n, a in (('wall', (-8000, 8000, FLOOR, CEIL, -7100, -7000)), ('wall', (-8000, 8000, FLOOR, CEIL, 6500, 6600)), ('wall', (-8100, -8000, FLOOR, CEIL, -7000, 6500)), ('wall', (8000, 8100, FLOOR, CEIL, -7000, 6500))): box(n, *a, wall, 0)
        for z in (470, 1120, 1770, -1100, -2300, -4400, 3400, 4700):
            for i in range(-5, 5): put(G['line_light'], i * 1500 + 750, 0, z)
        for i in range(-3, 4): put(G['overhead'], i * 2480)
        player()
    print(f'AURORA hall: {len(made)} parts of the machine taken over in {clock[1] - clock[0]:.1f}s, the rest built in {time.time() - clock[1]:.1f}s')
    bpy.data.objects['HALL.seat'].hide_render = True; bpy.app.handlers.render_pre.append(sees)
