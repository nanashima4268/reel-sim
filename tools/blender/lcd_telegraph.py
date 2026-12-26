"""
The engine telegraph of the LCD's warning (decision 0045), path-traced: the dial with its four orders, and beside it what the
game moves over it: the pointer, the cap that hides the lever's end, a pressure gauge and its needle. 1 unit = 100 pixels of
the sheet, y up. TELE=room takes the engine room that lies behind instead, 1 unit = 1 pixel in 100 of the LCD.
Run: zsh tools/blender/lcd-telegraph.sh sheet|room <out.png> [scale] [samples]
"""
from kit import *
import mathutils
import lcd_parts as P
from lcd_parts import V3, ball, disc, group, ring, slab
from lcd_ship import PARENT, Mesh, cube, light, nodes, steel, tube, turned
W, H = 20.48, 10.24
R = 4.80
ORDERS = (150, 110, 70, 30)
WIDTH = 39

def sector(r0, r1, a0, a1, n=20):
    q = [math.radians(a0 + (a1 - a0) * i / n) for i in range(n + 1)]
    return [(r1 * math.cos(a), r1 * math.sin(a)) for a in q] + [(r0 * math.cos(a), r0 * math.sin(a)) for a in reversed(q)]
def enamel(name, c, glow=0.0):
    m = mat(name, Base_Color=(*c, 1), Roughness=0.16, Coat_Weight=1.0, Coat_Roughness=0.03)
    if glow: b = m.node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = glow
    bump(m, 1.3, 0.05, 0.02, 3); return m
def face(name, w, h, at):
    """a print of prints.py, laid flat"""
    q = Mesh(); q.poly([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)]); o = q.make('print', art(name)); uv = o.data.uv_layers.new()
    for i, t in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[i].uv = t
    o.location = at; m = o.data.materials[0]; m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.3; return o

def metals():
    return (steel('brass', (0.6, 0.6, 0.6), (0.78, 0.47, 0.14, 1), (0.10, 0.36), 0.2), steel('gold', (0.8, 0.8, 0.8), (0.95, 0.58, 0.17, 1), (0.07, 0.24), 0.1), steel('chrome', (0.8, 0.8, 0.8), (0.70, 0.73, 0.78, 1), (0.06, 0.26), 0.1),
            mat('dark', Base_Color=(0.004, 0.009, 0.030, 1), Roughness=0.32, Coat_Weight=0.25, Coat_Roughness=0.2), mat('black', Base_Color=(0.008, 0.008, 0.012, 1), Roughness=0.4))
def spun(m, name):
    """turned on the lathe: fine grooves round the middle that pull the light into a cross"""
    q = m.copy(); q.name = name; n = q.node_tree.nodes; b = n['Principled BSDF']; b.inputs['Anisotropic'].default_value = 0.85; b.inputs['Roughness'].default_value = 0.28
    for k in list(b.inputs['Roughness'].links): q.node_tree.links.remove(k)
    t = n.new('ShaderNodeTangent'); t.direction_type = 'RADIAL'; t.axis = 'Z'; q.node_tree.links.new(t.outputs[0], b.inputs['Tangent']); return q

def dial(x, y, brass, gold, chrome, dark, black):
    group(x, y); cap = spun(brass, 'spunbrass')
    turned([(R * 0.80, -0.5), (R * 0.985, -0.5), (R, -0.30), (R, 0.10), (R * 0.985, 0.24), (R * 0.965, 0.28), (R * 0.955, 0.40), (R * 0.93, 0.46), (R * 0.90, 0.46), (R * 0.88, 0.38), (R * 0.875, 0.22), (R * 0.86, 0.16), (R * 0.85, 0.0)], brass, axis='z', n=160)
    ring(R * 0.862, 0.05, gold, (0, 0, 0.18), n=160); ring(R * 0.972, 0.035, gold, (0, 0, 0.33), n=160)
    for i in range(12):
        a = i * math.pi / 6 + 0.26; turned([(0.17, 0.42), (0.18, 0.52), (0.15, 0.60), (0.09, 0.66), (0.001, 0.68)], gold, (R * 0.917 * math.cos(a), R * 0.917 * math.sin(a), 0), 'z', 32); turned([(0.23, 0.44), (0.23, 0.47), (0.17, 0.48)], brass, (R * 0.917 * math.cos(a), R * 0.917 * math.sin(a), 0), 'z', 32)
    slab(disc(R * 0.87, 120), 0.1, dark, (0, 0, -0.02), 0.01)
    r0, r1 = R * 0.40, R * 0.80
    for a, c, g in zip(ORDERS, ((0.62, 0.62, 0.60), (0.20, 0.52, 0.86), (0.006, 0.045, 0.40), (0.80, 0.035, 0.006)), (0.02, 0.03, 0.05, 0.20)):
        slab(sector(r0, r1, a - WIDTH / 2 + 0.6, a + WIDTH / 2 - 0.6), 0.16, enamel(f'order{a}', c, g), (0, 0, 0.10), 0.05)
    for a in (ORDERS[0] + WIDTH / 2 + 0.6, *[(p + q) / 2 for p, q in zip(ORDERS, ORDERS[1:])], ORDERS[3] - WIDTH / 2 - 0.6):
        q = math.radians(a); o = cube(r1 - r0 + 0.3, 0.11, 0.16, gold, ((r0 + r1) / 2 * math.cos(q), (r0 + r1) / 2 * math.sin(q), 0.20), 0.03); o.rotation_euler = (0, 0, q)
    ring(r0, 0.09, gold, (0, 0, 0.20), n=128); ring(r1, 0.07, gold, (0, 0, 0.20), n=160)
    # below: the ribs of the casting, sunk between them the black ground, and a plate for the name
    for i in range(7): q = math.radians(-20 - i * 140 / 6); o = cube(r1 - r0 + 0.2, 0.16, 0.20, brass, ((r0 + r1) / 2 * math.cos(q), (r0 + r1) / 2 * math.sin(q), 0.10), 0.05); o.rotation_euler = (0, 0, q)
    slab(sector(R * 0.46, R * 0.60, -134, -46), 0.12, dark, (0, 0, 0.26), 0.03); 
    turned([(r0 * 0.99, 0.05), (r0 * 0.95, 0.24), (r0 * 0.80, 0.30), (r0 * 0.74, 0.22), (r0 * 0.70, 0.22), (r0 * 0.66, 0.34), (0.001, 0.36)], cap, axis='z', n=128)
    face('lcd-telegraph', R * 2, R * 2, (0, 0, 0.335)); turned([(R * 0.862, 0.40), (R * 0.6, 0.62), (R * 0.3, 0.72), (0.0005, 0.74)], clear('glass', wave=0, r=0.0), axis='z', n=128) if os.environ.get('GLASS') else None
    PARENT[0] = None

def pointer(x, y, gold, brass, glow):
    """points to the right; its root at x, y"""
    group(x, y); L = 3.35
    tip = [(2.05, -0.62), (L, 0.0), (2.05, 0.62), (2.26, 0.17), (0.0, 0.30), (-0.75, 0.20), (-0.95, 0.0), (-0.75, -0.20), (0.0, -0.30), (2.26, -0.17)]
    slab(tip, 0.34, gold, (0, 0, 0.6), 0.08); slab([(2.28, -0.36), (3.02, 0.0), (2.28, 0.36), (2.44, 0.07), (0.3, 0.13), (0.3, -0.13), (2.44, -0.07)], 0.40, glow, (0, 0, 0.6), 0.03); PARENT[0] = None

def hub(x, y, gold, brass, chrome, black):
    group(x, y); s = spun(gold, 'spungold')
    turned([(1.42, 0.0), (1.46, 0.10), (1.44, 0.40), (1.36, 0.52), (1.20, 0.56), (1.16, 0.50), (1.12, 0.50), (1.08, 0.62), (0.92, 0.72), (0.86, 0.66), (0.82, 0.68), (0.80, 0.80), (0.001, 0.86)], s, axis='z', n=128); ring(1.14, 0.03, black, (0, 0, 0.50), n=96)
    for i in range(6): a = i * math.pi / 3 + 0.3; turned([(0.13, 0.52), (0.13, 0.62), (0.10, 0.65), (0.001, 0.65)], chrome, (1.28 * math.cos(a), 1.28 * math.sin(a), 0), 'z', 6)
    PARENT[0] = None

def gauge(x, y, r, brass, gold, black, flat=True):
    group(x, y) if flat else None
    turned([(r * 0.8, -0.3), (r * 0.98, -0.3), (r, -0.15), (r, 0.14), (r * 0.97, 0.24), (r * 0.90, 0.28), (r * 0.86, 0.22), (r * 0.85, 0.05)], brass, axis='z', n=96); ring(r * 0.875, 0.02 * r, gold, (0, 0, 0.2), n=96)
    face('lcd-gauge', r * 1.78, r * 1.78, (0, 0, 0.08)); PARENT[0] = None

def needle(x, y, red, gold):
    group(x, y); slab([(1.02, 0.0), (0.0, 0.075), (-0.34, 0.05), (-0.34, -0.05), (0.0, -0.075)], 0.06, red, (0, 0, 0.3), 0.012); turned([(0.17, 0.26), (0.17, 0.36), (0.10, 0.42), (0.001, 0.43)], gold, axis='z', n=40); PARENT[0] = None

# --- the engine room
def pipe(pts, r, m, flange=None, every=2.6):
    tube(pts, r, m, res=5)
    if not flange: return
    for a, b in zip(pts, pts[1:]):
        a, b = V3(a), V3(b); L = (b - a).length; d = (b - a).normalized(); n = max(1, int(L / every)); t = d.to_track_quat('Y', 'Z').to_matrix().to_4x4()
        for i in range(n + 1):
            p = a.lerp(b, i / n); o = turned([(r, -0.10), (r * 1.42, -0.10), (r * 1.42, 0.10), (r, 0.10)], flange, axis='y', n=36); o.matrix_world = mathutils.Matrix.Translation(p) @ t
            for k in range(8): v = k * math.pi / 4; q = ball(0.055 * max(1, r * 2), flange, (0, 0, 0), 8); q.matrix_world = mathutils.Matrix.Translation(p) @ t @ mathutils.Matrix.Translation(V3((r * 1.22 * math.cos(v), 0.12, r * 1.22 * math.sin(v))))
def handwheel(at, r, m, axle):
    g = group(*at, rot=(0.25, 0.35, 0.3)); ring(r, r * 0.09, m, n=48); ball(r * 0.2, m, (0, 0, 0))
    for i in range(5): a = i * 1.2566; tube([(0, 0, 0), (r * math.cos(a), r * math.sin(a), 0)], r * 0.07, m)
    tube([(0, 0, 0), (0, 0, -1.2)], r * 0.1, axle); PARENT[0] = None
def cage(at, m, glow, k=0.55):
    group(*at, s=k); turned([(0.001, 0.62), (0.34, 0.50), (0.46, 0.15), (0.46, -0.5), (0.36, -0.8)][::-1], glow, axis='y', n=40)
    for i in range(6): a = i * 1.0472; tube([(0.02, 0.86, 0), (0.44 * math.cos(a), 0.62, 0.44 * math.sin(a)), (0.58 * math.cos(a), 0.15, 0.58 * math.sin(a)), (0.58 * math.cos(a), -0.8, 0.58 * math.sin(a))], 0.045, m)
    for y in (0.3, -0.2, -0.75): ring(0.58, 0.04, m, (0, y, 0), 'y', 40)
    turned([(0.62, -0.75), (0.70, -0.85), (0.70, -1.15), (0.3, -1.3)], m, axis='y', n=40); PARENT[0] = None

def room(brass, gold, chrome, dark, black):
    iron = steel('iron', (0.5, 0.5, 0.5), (0.10, 0.12, 0.16, 1), (0.28, 0.6), 0.7); copper = steel('copper', (0.4, 0.4, 0.4), (0.72, 0.24, 0.10, 1), (0.14, 0.42), 0.3); red = mat('wheelred', Base_Color=(0.55, 0.02, 0.01, 1), Roughness=0.3, Coat_Weight=0.8); fire = light('fire', (1, 0.13, 0.008), 4.2); lampm = light('lamp', (1, 0.50, 0.12), 5.0)
    rnd = random.Random(4); X, Y = 10.4, 7.64
    # the bulkhead: plates and rivets
    cube(40, 30, 0.2, black, (0, 0, -4.4), 0)
    for i in range(6):
        for j in range(4):
            cube(2.0, 2.2, 0.16, iron, (-6 + i * 2.4 + (j % 2) * 0.9, -4 + j * 2.5, -4.0 + 0.05 * rnd.random()), 0.04)
            for k in range(9): ball(0.06, iron, (-6.9 + i * 2.4 + (j % 2) * 0.9 + k * 0.225, -3.05 + j * 2.5, -3.88), 8)
    # pipes: large ones behind, small ones before them, one across the corner near the eye
    pipe([(-7, 3.2, -3.0), (7, 3.35, -3.0)], 0.46, iron, iron); pipe([(-7, 2.0, -2.6), (-1.6, 2.0, -2.6), (-1.6, 6, -2.6)], 0.30, copper, brass, 2.0); pipe([(1.4, -6, -2.8), (1.4, 6, -2.8)], 0.36, iron, brass, 2.4); pipe([(3.0, -6, -2.4), (3.0, 1.4, -2.4), (7.5, 1.4, -2.4)], 0.27, brass, gold, 1.9)
    pipe([(5.2, -6, -2.0), (5.2, 6, -2.0)], 0.52, copper, brass, 2.8); pipe([(-7, -2.6, -2.2), (0.2, -2.6, -2.2), (0.2, -6, -2.2)], 0.34, brass, brass, 2.2)
    for x in (-5.0, -4.5, -4.0): pipe([(x, -6, -2.4 + 0.1 * x), (x, 6, -2.4 + 0.1 * x)], 0.13, copper if x != -4.5 else brass, None)
    pipe([(-6.6, 4.3, 0.6), (-2.2, 5.4, 0.2), (3.0, 4.6, -0.2), (7.0, 5.2, 0.2)], 0.42, brass, gold, 2.6)
    handwheel((-2.9, 2.0, -1.9), 0.62, red, brass); handwheel((3.0, -0.9, -1.7), 0.55, red, brass); handwheel((6.0, 1.4, -1.6), 0.42, red, brass)
    # the furnace doors at the back, below: light comes from there
    for x in (-3.0, 0.0):
        group(x, -0.6, -3.6); turned([(1.05, 0), (1.20, 0.1), (1.20, 0.35), (1.0, 0.45), (0.92, 0.3), (0.90, 0.0)], iron, axis='z', n=64); slab(disc(0.92, 48), 0.05, fire, (0, 0, 0.0), 0.01)
        for k in range(-3, 4): c = k * 0.24; b = math.sqrt(0.92 ** 2 - c * c); cube(0.10, 2 * b, 0.12, black, (c, 0, 0.12), 0.02)
        PARENT[0] = None
    for x, y, z in ((-4.3, 3.0, -1.4), (4.1, 2.9, -1.2), (6.0, 3.9, 0.4)): cage((x, y, z), brass, lampm, 0.62)
    for x, y, r in ((-3.6, 3.65, 0.62), (-2.2, 3.85, 0.5), (2.2, 2.45, 0.5)):
        group(x, y, -1.7, (0, 0.1, 0)); gauge(0, 0, r, brass, gold, black, False)
        PARENT[0] = None
    # a grating underfoot
    for i in range(30): cube(0.05, 0.12, 9, iron, (-7 + i * 0.5, -4.0, -0.5), 0)
    for i in range(8): cube(16, 0.10, 0.06, iron, (0, -4.0, -4 + i * 0.9), 0)

def build():
    m = metals(); brass, gold, chrome, dark, black = m
    if os.environ.get('TELE') == 'room':
        room(*m); s = bpy.context.scene
        for q in list(bpy.data.objects):
            if q.type == 'LIGHT' or q.get('layer') == 'hall': bpy.data.objects.remove(q)
        w = bpy.data.worlds.new('room'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.06, 0.16, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.35
        def spot(at, power, c, size=0.5, kind='POINT'):
            L = bpy.data.lights.new('p', kind); L.energy = power; L.color = c
            if kind == 'POINT': L.shadow_soft_size = size
            else: L.shape = 'RECTANGLE'; L.size = size; L.size_y = size * 0.4
            o = bpy.data.objects.new('p', L); bpy.context.collection.objects.link(o); o.location = at
            if kind == 'AREA': o.rotation_euler = (V3((0, 0, -3)) - V3(at)).to_track_quat('-Z', 'Y').to_euler()
        for x in (-3.0, 0.0): spot((x, -0.6, -2.9), 260, (1, 0.25, 0.04), 0.6)
        for x, y, z in ((-4.3, 3.0, -0.5), (4.1, 2.9, -0.3), (5.6, 3.6, 1.4)): spot((x, y, z), 130, (1, 0.50, 0.16), 0.3)
        spot((2, 9, 3), 1700, (0.35, 0.60, 1), 5, 'AREA'); spot((-9, -5, 5), 900, (1, 0.32, 0.06), 4, 'AREA')
        def look(*a): s.view_settings.view_transform = 'Filmic'; s.view_settings.look = 'High Contrast'; s.view_settings.exposure = 0.2
        bpy.app.handlers.render_init.append(look); bpy.app.handlers.render_pre.append(look); return
    dial(5.0, 5.12, *m); glow = light('hot', (1, 0.20, 0.02), 2.6); pointer(11.6, 8.55, gold, brass, glow); hub(11.75, 5.2, gold, brass, chrome, black); gauge(15.3, 5.2, 1.6, brass, gold, black); needle(18.0, 5.2, mat('needle', Base_Color=(0.75, 0.02, 0.01, 1), Roughness=0.3), gold)
    # a rail of pipe that runs before the man, with a valve on it
    pipe([(9.9, 1.35, 0), (21.2, 1.35, 0)], 0.42, brass, gold, 2.55); handwheel((13.4, 2.0, 0.55), 0.62, mat('wheelred', Base_Color=(0.55, 0.02, 0.01, 1), Roughness=0.3, Coat_Weight=0.8), brass)
    P.W, P.H = W, H; P.studio(); s = bpy.context.scene; s.render.film_transparent = True
    # a hot lamp from below right, as if the fires were there
    L = bpy.data.lights.new('a', 'AREA'); L.shape = 'RECTANGLE'; L.size, L.size_y = 10, 6; L.energy = 5200; L.color = (1, 0.36, 0.08); o = bpy.data.objects.new('a', L); bpy.context.collection.objects.link(o); o.location = (22, -6, 9); o.rotation_euler = (V3((8, 5, 0)) - V3(o.location)).to_track_quat('-Z', 'Y').to_euler()
    def look(*a): s.view_settings.view_transform = 'Filmic'; s.view_settings.look = 'High Contrast'; s.view_settings.exposure = -0.1
    bpy.app.handlers.render_init.append(look); bpy.app.handlers.render_pre.append(look)
