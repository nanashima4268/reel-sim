"""
Photographs machine p1 for the game: run through bake.sh, which names the options.
Everything that stands still is path-traced from a set of cameras with all lamp groups apart, and handed over together
with the shape it was taken of; bake_pack.py turns the result into the files the game loads (src/front/pachi/photo.ts).

What a camera takes (every picture has a frame of its own, just large enough for what it is for):
  base   what stands still behind and beside the balls, without the covers before them
  front  the same with the covers, for the covers; and how much light they let pass (front-pass)
  <part> the same without the covers but with what moves, at rest, for each group of moving parts
  hall   everything that is not the machine
and once each: the whole surroundings of a ball on the board, in the trays, and of the handle.
"""
import argparse, importlib, json, os, re, shutil, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import lights
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

a = argparse.ArgumentParser()
a.add_argument('--out', default='out/bake/p1'); a.add_argument('--parts', default='board,works,frame,deck,hall')
a.add_argument('--quality', default='quick', choices=['quick', 'draft', 'final'])
a.add_argument('--cams', default=''); a.add_argument('--shots', default=''); a.add_argument('--skip', default=''); a.add_argument('--stages', default='shape,shots,rooms')
a.add_argument('--scale', type=float, default=0); a.add_argument('--samples', type=int, default=0); a.add_argument('--threads', type=int, default=7)
a.add_argument('--tile', help='i/n: only this band of each picture, counted from above; bake_pack.py puts them together'); a.add_argument('--fresh', action='store_true'); a.add_argument('--triangles', type=int, default=260000); a.add_argument('--view'); a.add_argument('--balls', default=''); a.add_argument('--window', help='x0/x1/y0/y1: only this piece of the machine, mm, to judge the finish without a whole run'); a.add_argument('--find', help='x/y/z: which objects have a corner there'); a.add_argument('--save')
o = a.parse_args(sys.argv[sys.argv.index('--') + 1:])

# yaw and pitch (degrees) a camera looks at the machine from, as ViewControl counts them. The first is the player's own view and the
# sharpest; six stand round it 15 degrees off, the others where the machine is seldom looked at from. No four are equally far from a view,
# or the game would jump from one picture to another (test/photo.test.ts)
LEVEL = math.degrees(math.atan(0.12))
CAMS = {
    'front': (0, LEVEL),
    'l1': (-15, LEVEL), 'r1': (15, LEVEL), 'ul1': (-7.8, 20), 'ur1': (7.8, 20), 'dl1': (-7.6, -6.5), 'dr1': (7.6, -6.5),
    'l2': (-35, 3), 'r2': (35, 3), 'ul2': (-26, 31), 'ur2': (26, 31), 'u2': (0, 40), 'dl2': (-28, -13), 'dr2': (28, -13),
    'l3': (-60, 4), 'r3': (60, 4), 'ul3': (-55, 34), 'ur3': (55, 34), 'ul4': (-36, 58), 'ur4': (36, 58),
}
AIM, REACH = Vector((0, -80, 0)), 2050
# px per mm of the sharp camera, of the others, of the hall behind each of these; samples of the sharp camera, of the others; pictures of the surroundings (px wide)
QUALITY = {
    'quick': dict(sharp=1.6, wide=0.8, hall=(0.6, 0.35), samples=12, others=8, room=512, cams='front,l1,r1,ul1,ur1,dl1,dr1'),
    'draft': dict(sharp=2.5, wide=1.2, hall=(0.8, 0.45), samples=32, others=24, room=512, cams='front,l1,r1,ul1,ur1,dl1,dr1,l2,r2,ul2,u2'),
    'final': dict(sharp=4.2, wide=2.0, hall=(1.2, 0.7), samples=72, others=40, room=1024, cams=''),
}
Q = QUALITY[o.quality]
if o.scale: Q = {**Q, 'sharp': Q['sharp'] * o.scale, 'wide': Q['wide'] * o.scale, 'hall': tuple(h * o.scale for h in Q['hall'])}
if o.samples: Q = {**Q, 'samples': o.samples, 'others': o.samples}
OUT = os.path.join(ROOT, o.out); os.makedirs(OUT, exist_ok=True)

# the parts the game moves or draws itself, by its own names; which of them share one picture
PARTS = ['HANDLE.stop', 'HANDLE', 'DECK.button', 'DECK.lend', 'DECK.back', 'DECK.card', 'DECK.purge', 'DECK.slide', 'DECK.lid', 'LCD', 'GLASS',
         *[f'DOOR.{m["door"]}' for m in DATA['board']['mouths'] if m.get('door')], *[f'WHEEL.{i}' for i in range(len(DATA['board']['wheels']))], 'CRYSTAL.1', 'CRYSTAL.-1']
PHASES = 4
BAND = 24  # px by which bands reach over each other (also in bake_pack.py)
SCREENS = ['LCD', 'DECK.card', 'GLASS']  # drawn by the game alone
SHARE = {'CRYSTAL.1': 'crystal', 'CRYSTAL.-1': 'crystal', 'DECK.lend': 'keys', 'DECK.back': 'keys', 'HANDLE.stop': 'handle', 'HANDLE': 'handle', 'DECK.lid': 'drain', 'DECK.slide': 'drain'}
share = lambda part: SHARE.get(part) or ('doors' if part.startswith('DOOR.') else re.sub(r'\W', '', part).lower())

def tell(*x): print('AURORA', *x, flush=True)

# --- the scene
os.environ['AURORA_BALLS'] = '0'  # balls are the game's
t0 = time.time(); clean(); s = bpy.context.scene
for g in GROUPS: s.view_layers[0].lightgroups.add(name=g)
names = [p for p in o.parts.split(',') if p]
here = os.path.dirname(os.path.abspath(__file__))
names = [p for p in names if os.path.exists(f'{here}/{p}.py') or tell('no such part yet:', p)]
if 'hall' not in names: lights.build()
for p in names: random.seed(p); importlib.import_module(p).build()
# the hall steps aside for the cameras of single pictures (hall.py); here near things are cut away instead, so that it is lit alike in all
bpy.app.handlers.render_pre.clear(); bpy.app.handlers.render_init.clear()
if bpy.data.objects.get('HALL.seat'): bpy.data.objects['HALL.seat'].hide_render = True
def part_of(ob):
    if ob.get('layer') != 'move' and not re.match(r'(GLASS|LCD)(\.|$)', ob.name): return None
    while ob.parent and ob.parent.get('layer') == 'move': ob = ob.parent
    n = re.sub(r'\.\d{3}$', '', ob.name)
    for q in PARTS:
        if n == q or n.startswith(q + '.'): return q
    return None
solid = [ob for ob in bpy.data.objects if ob.type in ('MESH', 'CURVE', 'SURFACE', 'FONT', 'META', 'EMPTY')]
layer_of = {ob.name: 'glass' if part_of(ob) == 'GLASS' else 'move' if part_of(ob) == 'LCD' else ob.get('layer', 'base') for ob in solid}
strays = {ob.name for ob in solid if layer_of[ob.name] == 'move' and not part_of(ob)}
if strays: tell('move, but no part of the game has this name (left standing):', sorted(strays)[:20])
for n in strays: layer_of[n] = 'base'
bpy.context.view_layer.update()
for ob in solid:
    # the covers on the board and the window of the tray are two things: a picture for each
    if layer_of[ob.name] == 'front':
        y = sum((ob.matrix_world @ Vector(q)).y for q in ob.bound_box) / 8 / K
        if y < DATA['frame']['ice']: layer_of[ob.name] = 'pane'
for ob in bpy.data.objects:
    if not ob.lightgroup: ob.lightgroup = 'hall'  # whatever shines without a name
s.world.lightgroup = 'hall'
for ob in solid:
    if part_of(ob) == 'DECK.card': ob.hide_render = True  # the game writes the figures
    # the display shines evenly in the pictures; the game colours that light with what is on it
    if part_of(ob) == 'LCD':
        for m in ob.data.materials:
            e = m.node_tree.nodes['Principled BSDF'].inputs['Emission Color']
            for l in list(e.links): m.node_tree.links.remove(l)
            e.default_value = (1, 1, 1, 1)
if not any(ob.lightgroup == 'lcd' for ob in bpy.data.objects):
    # the screen itself is the game's, its light belongs to the pictures
    L = DATA['frame']['lcd']; q = panel('LCD.light', ((L['x0'] + L['x1']) / 2, (L['y0'] + L['y1']) / 2, L['z'] + 7), ((L['x0'] + L['x1']) / 2, (L['y0'] + L['y1']) / 2, 900), L['x1'] - L['x0'], L['y1'] - L['y0'], 0.7, group='lcd'); q.visible_camera = False
bpy.context.view_layer.update()
tell(f'built {len(bpy.data.objects)} objects in {time.time() - t0:.0f}s')
if o.save: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(o.save))

# --- cameras
class Eye:
    def __init__(self, yaw, pitch, reach=REACH, aim=AIM):
        y, p = math.radians(yaw), math.radians(pitch)
        self.at = Vector(aim) + reach * Vector((math.cos(p) * math.sin(y), math.sin(p), math.cos(p) * math.cos(y)))
        self.ahead = (Vector(aim) - self.at).normalized(); self.right = self.ahead.cross(Vector((0, 1, 0))).normalized(); self.up = self.right.cross(self.ahead)
        self.basis = np.array([self.right, self.up, self.ahead])
    def see(self, pts):
        q = (np.asarray(pts) - np.array(self.at)) @ self.basis.T
        return q[:, :2] / q[:, 2:3]
cams = {k: Eye(*v) for k, v in CAMS.items()}
GLASS = DATA['frame']['glass'] + 0.2
def mirrored(e):
    """the eye behind the glass that sees straight what e sees in the glass"""
    m = Eye.__new__(Eye); f = lambda v: Vector((v.x, v.y, -v.z)); m.at = Vector((e.at.x, e.at.y, 2 * GLASS - e.at.z)); m.ahead = f(e.ahead); m.up = f(e.up); m.right = m.ahead.cross(m.up); m.basis = np.array([m.right, m.up, m.ahead]); return m
picked = [k for k in (o.cams or Q['cams']).split(',') if k] or list(CAMS)

# --- shapes
def is_clear(m):
    b = m and m.use_nodes and m.node_tree.nodes.get('Principled BSDF')
    return bool(b) and b.inputs['Transmission Weight'].default_value > 0.5 and not b.inputs['Transmission Weight'].is_linked

def tight(v, t):
    used, back = np.unique(t, return_inverse=True); return v[used], back.reshape(-1, 3)
bench = bpy.data.scenes.new('bench')  # a scene of its own: a change in the great one takes a second
def lighten(v, t, most, large=40):
    """the same shape with fewer triangles: flat places first. What is made of a few large ones stays: a corner of a board that wanders is seen"""
    if len(t) <= most: return v, t
    p = v[t]; long = np.max([np.linalg.norm(p[:, i] - p[:, (i + 1) % 3], axis=1) for i in range(3)], axis=0)
    large = max(large, np.partition(long, -int(0.6 * most) or -1)[-int(0.6 * most) or -1]); big = long > large; n = int(big.sum())
    if n and large < 1e9:
        a, b = lighten(*tight(v, t[~big]), most - n, 1e9), tight(v, t[big])
        return np.concatenate([a[0], b[0]]), np.concatenate([a[1], b[1] + len(a[0])])
    me = bpy.data.meshes.new('light'); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype('f4').ravel())
    me.loops.add(len(t) * 3); me.loops.foreach_set('vertex_index', t.astype('i4').ravel()); me.polygons.add(len(t)); me.polygons.foreach_set('loop_start', np.arange(0, len(t) * 3, 3, 'i4'))
    me.update(calc_edges=True); me.validate(); ob = bpy.data.objects.new('light', me); bench.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = most / len(me.polygons); m.use_collapse_triangulate = True
    l = bench.view_layers[0]; l.update(); e = ob.evaluated_get(l.depsgraph); g = e.to_mesh(); g.calc_loop_triangles()
    w = np.empty(len(g.vertices) * 3, 'f4'); g.vertices.foreach_get('co', w); q = np.empty(len(g.loop_triangles) * 3, 'i4'); g.loop_triangles.foreach_get('vertices', q)
    e.to_mesh_clear(); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me); return w.reshape(-1, 3), q.reshape(-1, 3)

def plain_sheet(v):
    """a round punched plate without its holes, domed as it is: each hole would hide its own edge from every camera but one"""
    c = (v.min(0) + v.max(0))[:2] / 2; d = np.linalg.norm(v[:, :2] - c, axis=1); R = d.max(); n, m = 10, 48
    z = [v[np.abs(d - R * i / n) <= R * 0.75 / n][:, 2].max(initial=v[:, 2].min()) for i in range(n + 1)]; a_ = np.arange(m) * 2 * math.pi / m
    p = np.array([[c[0], c[1], z[0]]] + [[c[0] + R * i / n * math.cos(q), c[1] + R * i / n * math.sin(q), z[i]] for i in range(1, n + 1) for q in a_], 'f4')
    t = [(0, 1 + j, 1 + (j + 1) % m) for j in range(m)]
    for i in range(n - 1):
        for j in range(m): a0, a1 = 1 + i * m + j, 1 + i * m + (j + 1) % m; t += [(a0, a0 + m, a1), (a1, a0 + m, a1 + m)]
    return p, np.array(t, 'i4')

def gather():
    """every solid in mm: {layer or part: [(object, material, corners, triangles, normals)]}"""
    out = {}; dg = bpy.context.evaluated_depsgraph_get(); rough = {}; many = []
    for inst in dg.object_instances:
        ob = inst.object
        if ob.type not in ('MESH', 'CURVE', 'SURFACE', 'FONT', 'META'): continue
        owner = (inst.parent if inst.is_instance else ob).original
        if owner.hide_render or not owner.visible_camera and layer_of.get(owner.name) != 'move': continue
        layer = layer_of.get(owner.name, 'base')
        if layer == 'glass' or layer == 'hall' and 'shape' not in o.stages: continue
        if layer == 'hall':
            # hundreds of equal things
            M = np.array(inst.matrix_world); box_ = np.array([inst.matrix_world @ Vector(q) for q in ob.bound_box]) / K; lo, hi = box_.min(0), box_.max(0)
            # what stands against the machine is seen over its edges: its shape has to be right
            close = lo[0] < 340 and hi[0] > -340 and lo[1] < 430 and hi[1] > -640 and hi[2] > -130 and lo[2] < 320 and hi[0] - lo[0] < 1500
            # how rough: against the machine, the next ones in the row, all else; what is too small for its distance is painted on what lies behind it
            away = 0 if close else 1 if lo[0] < 1050 and hi[0] > -1050 else 2; big = float(np.linalg.norm(hi - lo))
            if big < (4, 16, 45)[away] or (lo[2] > 850 and hi[1] < 1500): continue
            same = (str(ob.original.data.rna_type.identifier), ob.original.data.name, ob.original.name if ob.original.modifiers else '', away); many.append((owner.name, same, M))
            if same not in rough:
                me = ob.to_mesh(); me.calc_loop_triangles(); n, k = len(me.vertices), len(me.loop_triangles)
                v = np.empty(n * 3, 'f4'); me.vertices.foreach_get('co', v); t = np.empty(k * 3, 'i4'); me.loop_triangles.foreach_get('vertices', t); v = v.reshape(-1, 3); ob.to_mesh_clear()
                rough[same] = v, t.reshape(-1, 3), (list(ob.data.materials) or [None])[0], float(np.linalg.norm((v.max(0) - v.min(0)) * np.linalg.norm(M[:3, :3], axis=0))) / K if n else 0
            continue
        me = ob.to_mesh()
        if not me: continue
        me.calc_loop_triangles(); n = len(me.vertices); k = len(me.loop_triangles)
        if k:
            v = np.empty(n * 3, 'f4'); me.vertices.foreach_get('co', v); t = np.empty(k * 3, 'i4'); me.loop_triangles.foreach_get('vertices', t)
            sl = np.empty(k, 'i4'); me.loop_triangles.foreach_get('material_index', sl)
            M = np.array(inst.matrix_world); v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]; v /= K; t = t.reshape(-1, 3)
            if np.linalg.det(M[:3, :3]) < 0: t = t[:, ::-1]
            mats = [m for m in ob.data.materials] or [None]
            if owner.name.startswith('FRAME.net'): v, t = plain_sheet(v); sl = np.zeros(len(t), 'i4')
            for i in np.unique(sl):
                m = mats[min(i, len(mats) - 1)]
                size = v.max(0) - v.min(0)
                keep = owner.get('proxy')
                # a large clear sheet: what is seen lies behind it
                if keep is None: keep = not (is_clear(m) and size[0] > 150 and size[1] > 150 and size[2] < 16)
                if not keep and layer in ('base', 'front', 'pane'): continue
                out.setdefault(part_of(owner) if layer == 'move' else layer, []).append((owner.name, m, v, t[sl == i]))
        ob.to_mesh_clear()
    # what stands further off is painted on a rougher shape
    t1 = time.time()
    for same, (v, t, m, size) in rough.items(): rough[same] = (*lighten(v, t, max(40, int(size * (90, 5, 1.6)[same[3]])), 40 * float(np.linalg.norm(v.max(0) - v.min(0))) / max(size, 1)), m) if len(t) else (v, t, m)
    for n, same, M in many:
        v, t, m = rough[same]
        if len(t): out.setdefault('hall' if same[3] else 'beside', []).append((n, m, (v @ M[:3, :3].T + M[:3, 3]) / K, t))
    if rough: tell(f'{len(rough)} shapes of the hall made lighter in {time.time() - t1:.0f}s')
    return out

def weld(list_):
    vs, ts, at = [], [], 0
    for _, _, v, t in list_: vs.append(v); ts.append(t + at); at += len(v)
    return tight(np.concatenate(vs), np.concatenate(ts))

HALL = [-0.62, 0.62, -0.55, 0.55]  # what a camera takes of the hall
def seen(v, t, eyes, steps, box=None):
    """which triangles the cameras meet first, and those next to them"""
    tree = BVHTree.FromPolygons(v.tolist(), t.tolist(), all_triangles=True, epsilon=0.0); hit = np.zeros(len(t), bool)
    for e in eyes:
        d = steps[0 if e is eyes[0] else 1] / REACH
        if box: lo, hi = np.array(box[0::2]), np.array(box[1::2])
        else: q = e.see(v); lo, hi = q.min(0), q.max(0)
        r = random.Random(1)
        origin, right, up, ahead = e.at, e.right, e.up, e.ahead; cast = tree.ray_cast
        for j in range(int((hi[1] - lo[1]) / d) + 1):
            row = ahead + up * (lo[1] + (j + r.random()) * d); x = lo[0] + r.random() * d
            while x < hi[0]:
                f = cast(origin, row + right * x)[2]
                if f is not None: hit[f] = True
                x += d
    # small ones fall between the rays: left out they are holes, such as in the tip of every nail
    p = v[t]; small = np.max([np.abs(p[:, i] - p[:, (i + 1) % 3]).max(1) for i in range(3)], axis=0) < 1.5 * steps[0]
    for k in range(6):
        near = np.zeros(len(v), bool); near[t[hit].ravel()] = True; more = near[t].any(1) & (small | (k < 2)) & ~hit
        if not more.any(): break
        hit |= more
    return hit

def look_of(m):
    """what the game needs to know of a material"""
    b = m and m.use_nodes and m.node_tree.nodes.get('Principled BSDF')
    if not b: return dict(name=m.name if m else '', color=[0.5, 0.5, 0.5], metal=0, rough=0.4, clear=0)
    num = lambda k, d: d if b.inputs[k].is_linked else b.inputs[k].default_value
    rough = b.inputs['Roughness']; r = rough.default_value
    if rough.is_linked:
        n = rough.links[0].from_node; r = (n.inputs['To Min'].default_value + n.inputs['To Max'].default_value) / 2 if n.type == 'MAP_RANGE' else 0.3
    return dict(name=re.sub(r'\.\d{3}$', '', m.name), color=[round(c, 4) for c in b.inputs['Base Color'].default_value[:3]], metal=num('Metallic', 0), rough=round(r, 3), clear=num('Transmission Weight', 0))

if o.find:
    to = np.array([float(q) for q in o.find.split('/')])
    for inst in bpy.context.evaluated_depsgraph_get().object_instances:
        ob = inst.object
        if ob.type not in ('MESH', 'CURVE', 'SURFACE', 'FONT'): continue
        bb = np.array([inst.matrix_world @ Vector(q) for q in ob.bound_box]) / K
        if (bb.min(0) - 3 > to).any() or (bb.max(0) + 3 < to).any(): continue
        me = ob.to_mesh(); v = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', v); M = np.array(inst.matrix_world); v = (v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]) / K; owner = (inst.parent if inst.is_instance else ob).original
        if len(v) and np.linalg.norm(v - to, axis=1).min() < 3: tell('there:', owner.name, ob.name, layer_of.get(owner.name), len(me.polygons), 'faces', bb.min(0).round().tolist(), bb.max(0).round().tolist())
    os._exit(0)
t1 = time.time(); solids = gather(); tell(f'gathered in {time.time() - t1:.0f}s'); points = {k: weld(l)[0] for k, l in solids.items()}
tell('triangles', {k: sum(len(t) for *_, t in l) for k, l in solids.items()})

if 'shape' in o.stages:
    t1 = time.time(); eyes = [cams[k] for k in CAMS]; shapes = {}; info = {'shapes': [], 'parts': {}}
    for layer, share_ in (('base', 0.78), ('front', 0.26), ('pane', 0.02), ('beside', 0.22), ('hall', 0.6)):
        if layer not in solids: continue
        v, t = weld(solids[layer]); n0 = len(t)
        t = t[seen(v, t, eyes, {'hall': (2.5, 5), 'beside': (1.5, 3)}.get(layer, (0.9, 2)), {'hall': HALL, 'beside': [-0.3, 0.3, -0.33, 0.25]}.get(layer))]; n1 = len(t)
        most = int(o.triangles * share_); v, t = lighten(v, t, most)
        shapes[layer + '.v'], shapes[layer + '.t'] = v.astype('f4'), t.astype('i4'); info['shapes'].append(layer)
        tell(f'{layer}: {n0} triangles, {n1} seen, {len(t)} kept ({time.time() - t1:.0f}s)')
    for part in [k for k in solids if k in PARTS and k not in ('GLASS',)]:
        own = [ob for ob in solid if part_of(ob) == part]
        root = next((ob for ob in own if ob.name == part), own[0])
        M = root.matrix_world.copy(); at = [c / K for c in M.translation]; R = np.array(M.to_3x3().normalized())
        by = {}
        # one mesh is enough for what is painted with its picture; the plating of what turns is the game's own (photo.ts)
        own_paint = lambda m: part in ('HANDLE',) or part.startswith('WHEEL.') if look_of(m)['metal'] > 0.5 else False
        for n, m, v, t in solids[part]: by.setdefault(m.name if own_paint(m) else '', []).append((n, m, v, t))
        total = sum(len(t) for *_, t in solids[part]); most = 24000 if part.startswith(('CRYSTAL', 'HANDLE')) else 14000; meshes = []
        for i, l in enumerate(by.values()):
            v, t = weld(l); v, t = lighten(v, t, max(200, int(most * len(t) / total))); key = f'{part}/{i}'
            shapes[key + '.v'] = ((v - np.array(at)) @ R).astype('f4'); shapes[key + '.t'] = t.astype('i4'); meshes.append({'key': key, 'look': look_of(l[0][1]) if own_paint(l[0][1]) else dict(name='picture', color=[0.5, 0.5, 0.5], metal=0, rough=0.4, clear=0)})
        info['parts'][part] = {'at': at, 'turn': R.T.ravel().tolist(), 'shot': share(part), 'meshes': meshes}  # column by column, as three wants it
    # where the LED groups of the frame are: the game blends their colours by it
    groups = {}
    for ob in bpy.data.objects:
        if ob.lightgroup.startswith('ice'): groups.setdefault(ob.lightgroup, []).append(sum((ob.matrix_world @ Vector(q) for q in ob.bound_box), Vector()) / 8 / K if ob.type != 'LIGHT' else ob.matrix_world.translation / K)
    if len(groups) == 8: info['ice'] = [[round(c, 1) for c in sum(groups[f'ice{i}'], Vector()) / len(groups[f'ice{i}'])] for i in range(8)]
    np.savez(OUT + '/shape.npz', **shapes); json.dump(info, open(OUT + '/shape.json', 'w'))
    tell(f'shapes in {time.time() - t1:.0f}s')

# --- taking pictures
r = s.render; r.engine = 'CYCLES'; c = s.cycles; c.use_adaptive_sampling = True; c.use_denoising = False
c.max_bounces = 12; c.diffuse_bounces = 3; c.glossy_bounces = 5; c.transmission_bounces = 12; c.transparent_max_bounces = 16; c.sample_clamp_indirect = 8; c.blur_glossy = 0.4
c.caustics_reflective = c.caustics_refractive = False; r.threads_mode = 'FIXED'; r.threads = o.threads; r.use_persistent_data = True
r.resolution_percentage = 100; s.view_layers[0].cycles.denoising_store_passes = True
used = [g for g in GROUPS if g == 'hall' or any(ob.lightgroup == g for ob in bpy.data.objects)]
s.use_nodes = True; tree = s.node_tree; tree.nodes.clear(); rl = tree.nodes.new('CompositorNodeRLayers'); film = tree.nodes.new('CompositorNodeOutputFile')
film.format.file_format = 'OPEN_EXR_MULTILAYER'; film.format.color_depth = '16'; film.format.exr_codec = 'DWAA'; film.format.color_mode = 'RGBA'; film.file_slots.clear()  # an eighth of the size without loss, and the loss is a thirtieth of a step of the finished files
for g in used:
    d = tree.nodes.new('CompositorNodeDenoise'); d.prefilter = 'ACCURATE' if g == 'hall' else 'FAST'; d.use_hdr = True; film.layer_slots.new(g)
    tree.links.new(rl.outputs[f'Combined_{g}'], d.inputs[0]); tree.links.new(rl.outputs['Denoising Normal'], d.inputs[1]); tree.links.new(rl.outputs['Denoising Albedo'], d.inputs[2]); tree.links.new(d.outputs[0], film.inputs[g])
film.layer_slots.new('alpha'); tree.links.new(rl.outputs['Alpha'], film.inputs['alpha'])
# the camera stands in the island across the aisle, as the game's: what is near it is left out
cam = bpy.data.cameras.new('eye'); cam.clip_start = (REACH - 1000) * K; cam.clip_end = 5000; eye = bpy.data.objects.new('eye', cam); bpy.context.collection.objects.link(eye); s.camera = eye
hidden_from_all = {ob.name for ob in solid if ob.hide_render}; not_seen = {ob.name for ob in solid if not ob.visible_camera}

def show(*layers, mirror=False):
    """what the camera sees; everything else still throws its light, shade and image on that. `mirror`: also whoever is seen in mirrors only"""
    for ob in solid:
        l = layer_of[ob.name]; v = (l in layers or l == 'move' and part_of(ob) in layers) and (ob.name not in not_seen or mirror and ob.visible_glossy)
        if ob.visible_camera != v: ob.visible_camera = v
    for ob in lamps: ob.visible_camera = 'hall' in layers and ob.name not in dark
lamps = [ob for ob in bpy.data.objects if ob.type == 'LIGHT']; dark = {ob.name for ob in lamps if not ob.visible_camera}

def cut_out(on):
    """the display is a hole in the pictures of what stands round it: the game draws it, and their edges must take nothing of it"""
    for ob in solid:
        if part_of(ob) == 'LCD': ob.is_holdout = on

def take(name, samples):
    c.samples = samples; c.adaptive_threshold = 0.05 if samples <= 32 else 0.02; film.base_path = f'{OUT}/{name}-'; t1 = time.time()
    bpy.ops.render.render(); os.replace(f'{OUT}/{name}-0001.exr', f'{OUT}/{name}.exr'); tell(f'{name} {r.resolution_x}x{r.resolution_y} {time.time() - t1:.0f}s')

def aim(e, box, scale):
    """a frame just large enough for [x0, x1, y0, y1], distances from the axis at 1 unit ahead"""
    x0, x1, y0, y1 = box; k = REACH * scale; w, h = max(8, round((x1 - x0) * k)), max(8, round((y1 - y0) * k)); x1, y1 = x0 + w / k, y0 + h / k
    cam.type = 'PERSP'; cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36; cam.lens = 36 / (x1 - x0); cam.shift_x = (x0 + x1) / 2 / (x1 - x0); cam.shift_y = (y0 + y1) / 2 / (x1 - x0)
    M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = e.right, e.up, -e.ahead, e.at * K
    eye.matrix_world = Matrix(M.tolist()); r.resolution_x, r.resolution_y = w, h
    return [x0, x1, y0, y1], [w, h]

def frame(e, pts, pad):
    q = e.see(pts); lo, hi = q.min(0) - pad / REACH, q.max(0) + pad / REACH; return [lo[0], hi[0], lo[1], hi[1]]

wanted = [x for x in o.shots.split(',') if x]
if 'shots' in o.stages:
    index = OUT + '/shots.json'; book = json.load(open(index)) if os.path.exists(index) and not o.fresh else {}
    parts = {}
    for k in solids:
        if k in PARTS and k not in SCREENS: parts.setdefault(share(k), []).append(k)
    cut_out(True)
    for cam_name in picked:
        e = cams[cam_name]; sharp = cam_name == 'front'; scale = Q['sharp' if sharp else 'wide']; samples = Q['samples' if sharp else 'others']
        todo = [('base', ['base', 'LCD'], points.get('base'), scale, 1.5)]
        for cover in ('front', 'pane'):
            if cover in solids: todo += [(cover, ['base', cover, 'LCD'], points[cover], scale, 1.5), (cover + '-pass', [cover], points[cover], scale / 2, 1.5)]
        # what turns fast is taken in PHASES places between one vane and the next
        parts_ = {n + (f'_{k}' if k else ''): l for n, l in parts.items() for k in range(PHASES if n.startswith('wheel') else 1)}
        todo += [(n, ['base', 'LCD', *[k for k in solids if k in PARTS and k not in SCREENS]], np.concatenate([points[k] for k in l]), scale, 2.5) for n, l in parts_.items()]
        F = DATA['frame']; edge = [(F['opening'] * math.cos(a_ / 32 * math.pi), F['opening'] * math.sin(a_ / 32 * math.pi) + (F['high'] if a_ <= 32 else -F['high']), GLASS) for a_ in range(65)]
        todo.append(('glass', ['hall'], np.array(edge), scale / (5 if sharp else 4), 2))
        if 'hall' in names: todo.append(('hall', ['hall'], None, Q['hall'][0 if sharp else 1], 0))
        for name, layers, pts, scale_, pad in todo:
            key = f'{cam_name}/{name}'
            if (wanted and name not in wanted) or name in o.skip.split(',') or (key in book and os.path.exists(f'{OUT}/{key}.exr')): continue
            if pts is None and name != 'hall': continue
            if o.window and pts is not None and name != 'glass':
                x0, x1, y0, y1 = map(float, o.window.split('/')); inner = pts[(pts[:, 0] > x0) & (pts[:, 0] < x1) & (pts[:, 1] > y0) & (pts[:, 1] < y1)]
                if len(inner): pts = inner
            glass = name == 'glass'; eye_ = mirrored(e) if glass else e; box = HALL if name == 'hall' else frame(eye_, pts, pad)
            # from beside this camera other parts of the hall are mirrored
            if glass: x, y, w, h = (box[0] + box[1]) / 2, (box[2] + box[3]) / 2, box[1] - box[0], box[3] - box[2]; box = [x - w, x + w, y - h, y + h]
            os.makedirs(f'{OUT}/{cam_name}', exist_ok=True); box, size = aim(eye_, box, scale_); band = ''
            if o.tile:
                i, n = map(int, o.tile.split('/')); k = REACH * scale_; band = f'.t{i}'
                aim(eye_, [box[0], box[1], box[3] - min(size[1], round(size[1] * (i + 1) / n) + BAND) / k, box[3] - max(0, round(size[1] * i / n) - BAND) / k], scale_)
            show(*layers)  # whoever stands before the glass is left out: seen between two cameras there would be two of him
            # only what lies before the glass is mirrored in it
            cam.clip_start = min((Vector(q) - eye_.at).dot(eye_.ahead) for q in edge) * K if glass else (REACH - 1000) * K
            passing = name.endswith('-pass'); r.film_transparent = name not in ('hall', 'glass'); c.film_transparent_glass = passing; c.film_transparent_roughness = 1
            if passing:
                for ob in bpy.data.objects:
                    if ob.type == 'LIGHT' or layer_of.get(ob.name) != layers[0]: ob.hide_render = True
            turned = re.match(r'wheel(\d+)_(\d+)$', name)
            if turned:
                wheel = bpy.data.objects[f'WHEEL.{turned[1]}']; angle = 2 * math.pi / DATA['board']['wheels'][int(turned[1])]['vanes'] * int(turned[2]) / PHASES; was = wheel.matrix_world.copy(); wheel.matrix_world = was @ Matrix.Rotation(angle, 4, 'Z')
            take(key + band, 48 if passing else samples // 2 if name == 'hall' else samples)  # the hall is large, and never looked at from near
            if turned: wheel.matrix_world = was
            if passing:
                for ob in bpy.data.objects: ob.hide_render = ob.name in hidden_from_all
            book[key] = {'eye': list(eye_.at), 'right': list(eye_.right), 'up': list(eye_.up), 'ahead': list(eye_.ahead), 'box': box, 'size': size, 'turn': CAMS[cam_name]}
            json.dump(book, open(index, 'w'))

if 'rooms' in o.stages:
    cut_out(False)
    # what a chrome ball sees, all the way round; the middle of the picture is towards the player
    F = DATA['frame']; T = DATA['deck']['tray']
    rooms = {'board': (-45, -168, 9.5), 'tray': (-70, F['upper'][0] + 40, F['face'] + 13), 'bowl': (-60, F['lower'][0] + 22, F['face'] + 50), 'handle': (F['handle'][0], F['handle'][1], F['face'] + 95)}
    os.makedirs(OUT + '/room', exist_ok=True); cam.type = 'PANO'; cam.clip_start = 0.01; cam.panorama_type = 'EQUIRECTANGULAR'; cam.shift_x = cam.shift_y = 0; r.film_transparent = False; c.film_transparent_glass = False
    for name, at in rooms.items():
        if (wanted and name not in wanted) or (os.path.exists(f'{OUT}/room/{name}.exr') and not o.fresh): continue
        show('base', 'front', 'pane', 'hall', *([] if name == 'handle' else ['HANDLE']), *[k for k in PARTS if not k.startswith('HANDLE')], mirror=True)
        eye.location = [q * K for q in at]; eye.rotation_euler = (0, math.pi, 0); r.resolution_x, r.resolution_y = Q['room'], Q['room'] // 2
        take(f'room/{name}', Q['samples'])
    json.dump(rooms, open(OUT + '/rooms.json', 'w'))

if o.view:
    cut_out(False)
    # the same scene as ordinary pictures, to compare the game with: x/y/z/tx/ty/tz/fov/w/h/samples,...; --balls x/y/z,... puts steel balls in
    show('base', 'front', 'pane', 'hall', 'glass', *PARTS); s.use_nodes = False; r.film_transparent = False; c.film_transparent_glass = False
    steel = mat('ball', Base_Color=(0.8, 0.8, 0.79, 1), Metallic=1.0, Roughness=0.06)
    for q in [q for q in o.balls.split(',') if q]: lathe('BALL', [(max(0.001, 5.5 * math.sin(math.pi * i / 48)), -5.5 * math.cos(math.pi * i / 48)) for i in range(49)], steel, tuple(map(float, q.split('/'))), 96)
    import tone; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '16'; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
    for i, view in enumerate(o.view.split(',')):
        x, y, z, tx, ty, tz, fov, w, h, n = map(float, view.split('/')); camera((x, y, z), (tx, ty, tz), fov, int(w), int(h)); s.camera.data.clip_start = max(1, (math.dist((x, y, z), (tx, ty, tz)) - 1000) * K)
        c.samples = int(n); r.filepath = f'{OUT}/view-{i}.exr'; t1 = time.time(); bpy.ops.render.render(write_still=True); tone.develop(r.filepath, f'{OUT}/view-{i}.png', 2 * math.dist((x, y, z), (tx, ty, tz)) * math.tan(math.radians(fov) / 2) / h); tell(f'view-{i} {time.time() - t1:.0f}s')
json.dump({'groups': used, 'cams': {k: CAMS[k] for k in CAMS}, 'aim': list(AIM), 'reach': REACH, 'quality': o.quality}, open(OUT + '/bake.json', 'w'))
tell(f'all in {time.time() - t0:.0f}s')
