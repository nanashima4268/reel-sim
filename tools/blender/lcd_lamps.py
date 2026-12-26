"""
The held balls of the LCD as ship's lanterns (decision 0045), path-traced on one sheet: plain, blue, green, red, gold, rainbow
from the left, each prouder than the last, so that they are told apart by their shape alone. Taken twice: LAMPS=off, by the
light of the studio with the lamps out, and LAMPS=on, by the lamps' own light alone; the game adds the two and lets the
flame breathe, flicker and flare. 1 unit = 100 pixels of the sheet, y up from its lower edge.
Run: LAMPS=off zsh tools/blender/lcd-lamps.sh <out.png> [scale] [samples]
"""
from kit import *
import mathutils
import lcd_parts as P
from lcd_parts import V3, ball, crystal, disc, group, ring, slab
from lcd_ship import PARENT, Mesh, light, nodes, steel, tube, turned
W, H = 20.48, 5.12
# the middle of each and the width kept for it
WIDE = [2.60, 2.90, 3.30, 3.50, 4.00, 4.18]
X = [sum(WIDE[:i]) + WIDE[i] / 2 for i in range(6)]
FOOT = 0.42  # where the ice stands on the shelf
ON = os.environ.get('LAMPS', 'off') == 'on'
P.W, P.H = W, H
HUE = dict(plain=(0.62, 0.80, 1.0), blue=(0.012, 0.16, 1.0), green=(0.01, 0.80, 0.09), red=(1.0, 0.012, 0.008), gold=(1.0, 0.44, 0.02), rainbow=None)

def rainbow(m, socket, vertical=True, sat=1.0, x0=0.0, wide=2.4):
    """red at one end to violet at the other"""
    n, l, b = nodes(m); geo = n.new('ShaderNodeNewGeometry'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(geo.outputs['Position'], sep.inputs[0])
    mr = n.new('ShaderNodeMapRange'); lo, hi = (1.25, 2.85) if vertical else (x0 - wide / 2, x0 + wide / 2); mr.inputs['From Min'].default_value = lo; mr.inputs['From Max'].default_value = hi; l.new(sep.outputs[1 if vertical else 0], mr.inputs[0])
    cr = n.new('ShaderNodeValToRGB'); e = cr.color_ramp.elements; cols = [(1, 0.02, 0.05), (1, 0.30, 0.01), (0.95, 0.85, 0.02), (0.03, 0.85, 0.12), (0.02, 0.35, 1), (0.45, 0.04, 1)]
    e[0].position = 0; e[0].color = (*cols[0], 1); e[1].position = 1; e[1].color = (*cols[-1], 1)
    for i in range(1, 5): q = e.new(i / 5); q.color = (*cols[i], 1)
    l.new(mr.outputs[0], cr.inputs[0]); mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs['Factor'].default_value = sat; mx.inputs['A'].default_value = (0.9, 0.93, 1, 1); l.new(cr.outputs[0], mx.inputs['B']); l.new(mx.outputs['Result'], b.inputs[socket]); return mx.outputs['Result']

def burning(kind, x, power, white):
    """what is seen through the lens: hot in the middle of the flame, the full colour round it, dim to the rims"""
    hue = HUE[kind]; m = mat('burn.' + kind, Base_Color=(*[0.10 + 0.25 * c for c in (hue or (0.6, 0.6, 0.7))], 1), Roughness=0.35)
    if not ON: return m
    n, l, b = nodes(m); geo = n.new('ShaderNodeNewGeometry'); sub = n.new('ShaderNodeVectorMath'); sub.operation = 'SUBTRACT'; sub.inputs[1].default_value = (x, FOOT + 1.42, 0.45); l.new(geo.outputs['Position'], sub.inputs[0])
    sc = n.new('ShaderNodeVectorMath'); sc.operation = 'MULTIPLY'; sc.inputs[1].default_value = (1.9, 0.95, 0.2); l.new(sub.outputs[0], sc.inputs[0]); ln = n.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; l.new(sc.outputs[0], ln.inputs[0])
    cr = n.new('ShaderNodeValToRGB'); e = cr.color_ramp.elements; c = hue or (1, 1, 1)
    hot = tuple(white + (1 - white) * v for v in c)
    e[0].position = 0.0; e[0].color = (*[min(1, v * 1.0) for v in hot], 1); e[1].position = 1.0; e[1].color = (*[v * 0.10 for v in c], 1)
    for p, k, w in ((0.16, 1.0, white * 0.55), (0.40, 0.72, 0.0), (0.72, 0.36, 0.0)): q = e.new(p); q.color = (*[k * (w + (1 - w) * v) for v in c], 1)
    l.new(ln.outputs['Value'], cr.inputs[0]); l.new(cr.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = power
    if not hue:
        col = rainbow(m, 'Base Color'); mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1; l.new(col, mx.inputs['A']); l.new(cr.outputs[0], mx.inputs['B']); l.new(mx.outputs['Result'], b.inputs['Emission Color'])
    return m

def lens(r, y0, y1, kind, x, power, white):
    """ribbed glass: broad rings under a gloss, what burns inside shining through them"""
    n = 7; prof = [(r * 0.90, y0)]
    for i in range(n):
        a = y0 + (y1 - y0) * i / n; h = (y1 - y0) / n; bow = 1 + 0.07 * math.sin(3.14159 * (i + 0.5) / n)
        prof += [(r * (0.90 + 0.12 * math.sin(3.14159 * t)) * bow, a + h * t) for t in (0.03, 0.15, 0.32, 0.5, 0.68, 0.85, 0.97)]
    prof.append((r * 0.90, y1)); m = burning(kind, x, power, white); b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.12; b.inputs['Coat Weight'].default_value = 1.0; b.inputs['Coat Roughness'].default_value = 0.03
    o = turned(prof, m, axis='y', n=72); o.modifiers.remove(o.modifiers['e'])
    for q in o.data.polygons: q.use_smooth = True

def rods(r, y0, y1, m, n=6, rings=(0.33, 0.66), thick=0.036, turn=0.52):
    for i in range(n): a = turn + i * 2 * math.pi / n; tube([(r * math.cos(a), y, r * math.sin(a)) for y in (y0 - 0.06, y0 + 0.05, (y0 + y1) / 2, y1 - 0.05, y1 + 0.06)], thick, m)
    for u in rings: ring(r + 0.012, thick * 0.9, m, (0, y0 + (y1 - y0) * u, 0), 'y', 72)

def ice_foot(kind, m, seed, tall, wide, many, x):
    """crystals round the foot, grown from the shelf"""
    rnd = random.Random(seed)
    for i in range(many):
        u = (i + 0.5) / many * 2 - 1; edge = abs(u); h = tall * (0.42 + 0.58 * edge ** 0.8) * rnd.uniform(0.82, 1.15)
        crystal(m, (u * wide * 0.72, FOOT - 0.12, 0.30 + 0.25 * (1 - edge) + 0.1 * (i % 2)), math.pi / 2 - u * 0.85, h, 0.15 + 0.05 * rnd.random(), 0.16, rnd)
    for i in range(many): u = rnd.uniform(-1, 1); crystal(m, (u * wide * 0.85, FOOT - 0.10, 0.62 + 0.2 * rnd.random()), math.pi / 2 - u * 0.6, tall * rnd.uniform(0.22, 0.42), 0.13, 0.35, rnd)

def coloured_ice(kind, deep):
    m = P.ice('ice.' + kind, 0.80, 0.05, 0.9, 0.5); n, l, b = nodes(m); hue = HUE[kind]
    if hue: b.inputs['Base Color'].default_value = (*[0.25 + 0.75 * c if kind == 'plain' else min(1, 0.05 + c) for c in hue], 1)
    if ON:
        # light climbs into them from the foot and catches in the faces that look at the lamp
        geo = n.new('ShaderNodeNewGeometry'); vo = n.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 3.2; l.new(geo.outputs['Position'], vo.inputs['Vector']); lw = n.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.55
        k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; l.new(vo.outputs['Distance'], k.inputs[0]); l.new(lw.outputs['Facing'], k.inputs[1]); k2 = n.new('ShaderNodeMath'); k2.operation = 'MULTIPLY'; k2.inputs[1].default_value = deep * 3.2; l.new(k.outputs[0], k2.inputs[0]); l.new(k2.outputs[0], b.inputs['Emission Strength'])
    if hue: b.inputs['Emission Color'].default_value = (*hue, 1)
    else:
        col = rainbow(m, 'Base Color', False, 0.9, X[5], 3.4); l.new(col, b.inputs['Emission Color'])
    return m

def rays(m, seed, n, first, last, long, wide, z=-0.35, y=1.55):
    """a crown of crystals behind the lantern"""
    rnd = random.Random(seed)
    for i in range(n):
        u = i / (n - 1); a = first + (last - first) * u; crystal(m, (0.35 * math.cos(a), FOOT + y + 0.35 * math.sin(a), z - 0.12 * (i % 2)), a, long * (1.0 if i % 2 == 0 else 0.72) * rnd.uniform(0.92, 1.08), wide * rnd.uniform(0.85, 1.15), 0.0, rnd)

def build():
    brass = steel('brass', (3, 3, 3), (0.80, 0.50, 0.17, 1), (0.10, 0.34)); gold = steel('gold', (3, 3, 3), (1.0, 0.64, 0.16, 1), (0.06, 0.24)); chrome = steel('chrome', (3, 3, 3), (0.80, 0.83, 0.88, 1), (0.05, 0.24)); dark = mat('dark', Base_Color=(0.02, 0.02, 0.025, 1), Roughness=0.4)
    navy = mat('navy', Base_Color=(0.006, 0.030, 0.22, 1), Roughness=0.18, Coat_Weight=1.0); leaf = mat('leaf', Base_Color=(0.0, 0.16, 0.035, 1), Roughness=0.15, Coat_Weight=1.0); rouge = mat('rouge', Base_Color=(0.42, 0.004, 0.006, 1), Roughness=0.2, Coat_Weight=1.0)
    if ON:
        for m, c, p in ((leaf, (0.02, 0.9, 0.12), 0.22), (rouge, (1, 0.02, 0.01), 0.45), (navy, (0.02, 0.15, 1), 0.06)): b = m.node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = p
    y = lambda v: FOOT + v
    def at(i): group(X[i], 0); return X[i]
    def base(m, r, h0=0.42): turned([(r * 0.95, y(-0.02)), (r * 0.98, y(0.04)), (r * 0.80, y(0.12)), (r * 0.72, y(0.30)), (r * 0.98, y(h0)), (r * 1.16, y(h0)), (r * 1.20, y(h0 + 0.05)), (r * 1.16, y(h0 + 0.13)), (r * 1.02, y(h0 + 0.17)), (r * 1.02, y(h0 + 0.24)), (r * 1.10, y(h0 + 0.27)), (r * 1.10, y(h0 + 0.33)), (r * 0.9, y(h0 + 0.35))], m, axis='y', n=72)
    def hood(m, r, h, steep=1.0): turned([(r * 0.9, y(h)), (r * 1.12, y(h)), (r * 1.15, y(h + 0.05)), (r * 1.10, y(h + 0.13)), (r * 0.86, y(h + 0.13 + 0.12 * steep)), (r * 0.62, y(h + 0.13 + 0.20 * steep))], m, axis='y', n=72)
    def vent(m, r, h, tall=0.24):
        turned([(r, y(h)), (r, y(h + tall)), (r * 1.18, y(h + tall)), (r * 1.18, y(h + tall + 0.05)), (r * 0.5, y(h + tall + 0.16)), (r * 0.22, y(h + tall + 0.19)), (r * 0.22, y(h + tall + 0.25))], m, axis='y', n=64); ball(r * 0.30, m, (0, y(h + tall + 0.33), 0), 24)
        for i in range(10): a = i * 0.6283 + 0.15; ball(0.055, dark, ((r - 0.012) * math.cos(a), y(h + tall * 0.5), (r - 0.012) * math.sin(a)), 12)
    def studs(m, r, h, n=8):
        for i in range(n): a = i * 2 * math.pi / n + 0.2; ball(0.05, m, (r * math.cos(a), y(h), r * math.sin(a)), 12)
    # plain: squat, frosted, a low light
    x = at(0); lens(0.56, y(0.76), y(1.78), 'plain', x, 0.75, 0.75); rods(0.65, y(0.76), y(1.78), brass); base(brass, 0.60); hood(brass, 0.58, 1.76); vent(brass, 0.32, 2.04, 0.20); studs(brass, 0.70, 0.88); ice_foot('plain', coloured_ice('plain', 0.05), 5, 0.62, 1.05, 7, x)
    # blue: an enamelled dome and a ring to hang it by
    x = at(1); lens(0.60, y(0.76), y(1.95), 'blue', x, 2.6, 0.55); rods(0.70, y(0.76), y(1.95), brass); base(brass, 0.64); turned([(0.66, y(1.93)), (0.76, y(1.93)), (0.78, y(1.99)), (0.72, y(2.06))], brass, axis='y', n=72); turned([(0.72 * math.cos(a), y(2.06) + 0.52 * math.sin(a)) for a in [i * 1.45 / 12 for i in range(13)]], navy, axis='y', n=72); studs(brass, 0.735, 2.10, 12)
    turned([(0.20, y(2.55)), (0.22, y(2.58)), (0.16, y(2.68)), (0.07, y(2.72)), (0.07, y(2.80))], brass, axis='y', n=40); ring(0.21, 0.045, brass, (0, y(3.02), 0)); ice_foot('blue', coloured_ice('blue', 0.32), 7, 1.05, 1.15, 9, x)
    # green: a steep roof of glass, fins at its sides
    x = at(2); lens(0.60, y(0.76), y(1.98), 'green', x, 2.4, 0.5); rods(0.70, y(0.76), y(1.98), brass); base(brass, 0.64); turned([(0.66, y(1.96)), (0.82, y(1.96)), (0.86, y(2.02)), (0.80, y(2.09))], brass, axis='y', n=72); turned([(0.78, y(2.09)), (0.50, y(2.42)), (0.24, y(2.80)), (0.12, y(2.98))], leaf, axis='y', n=8)
    for i in range(8): a = i * math.pi / 4; tube([(q * math.cos(a), h, -q * math.sin(a)) for q, h in ((0.80, y(2.09)), (0.51, y(2.43)), (0.25, y(2.81)), (0.13, y(2.98)))], 0.028, brass)
    turned([(0.16, y(2.96)), (0.18, y(3.0)), (0.10, y(3.08)), (0.07, y(3.12))], brass, axis='y', n=32); ball(0.11, brass, (0, y(3.20), 0), 24)
    for s in (-1, 1):
        fin = [(0.84, 1.00), (1.12, 1.30), (1.02, 1.42), (1.30, 1.72), (1.16, 1.84), (1.46, 2.34), (0.84, 1.98)]; fin = [(s * a, y(b)) for a, b in (fin if s > 0 else reversed(fin))]
        slab(fin, 0.10, brass, (0, 0, -0.05), 0.02); mid = V3((sum(p[0] for p in fin) / 7, sum(p[1] for p in fin) / 7)); slab([(mid.x + (p[0] - mid.x) * 0.74, mid.y + (p[1] - mid.y) * 0.74) for p in fin], 0.14, leaf, (0, 0, -0.03), 0.02)
    ice_foot('green', coloured_ice('green', 0.30), 9, 1.25, 1.2, 11, x)
    # red: the shutters stand open
    x = at(3); lens(0.62, y(0.76), y(1.98), 'red', x, 3.2, 0.62); rods(0.72, y(0.76), y(1.98), brass); base(brass, 0.66); hood(brass, 0.64, 1.96); vent(brass, 0.42, 2.26, 0.26); studs(brass, 0.76, 0.88)
    for s in (-1, 1):
        g = bpy.data.objects.new('door', None); bpy.context.collection.objects.link(g); g.location = (x + s * 0.80, 0, 0.15); g.rotation_euler = (0, s * 0.42, 0); PARENT[0] = g; box4 = lambda a, b, c, d: [(s * a, y(c)), (s * b, y(c)), (s * b, y(d)), (s * a, y(d))][::s]
        slab(box4(0.04, 0.74, 0.72, 2.08), 0.09, brass, bevel=0.02); slab(box4(0.10, 0.68, 0.79, 2.01), 0.13, rouge, bevel=0.02)
        for i in range(6): yy = y(0.90 + i * 0.20); o = slab(box4(0.13, 0.65, 0, 0.13), 0.05, rouge, (0, yy - y(0), 0.09), 0.015); o.rotation_euler = (0, 0, 0)
        for h in (0.86, 1.94):
            tube([(s * -0.03, y(h - 0.12), 0.05), (s * -0.03, y(h + 0.12), 0.05)], 0.055, gold)
            ball(0.045, gold, (s * 0.62, y(h), 0.10), 12)
        at(3)
    ice_foot('red', coloured_ice('red', 0.42), 13, 1.15, 1.25, 11, x)
    # gold: a crown, and rays of crystal round it
    x = at(4); g0 = coloured_ice('gold', 0.50); rays(g0, 21, 15, -0.30, math.pi + 0.30, 1.50, 0.20); lens(0.62, y(0.80), y(2.02), 'gold', x, 3.0, 0.70); rods(0.72, y(0.80), y(2.02), gold); base(gold, 0.68); hood(gold, 0.66, 2.00, 0.4)
    turned([(0.60, y(2.24)), (0.68, y(2.26)), (0.68, y(2.40)), (0.62, y(2.42))], gold, axis='y', n=72)
    for i in range(8):
        a = i * math.pi / 4 + 0.39; tube([(q * math.cos(a), y(h), q * math.sin(a)) for q, h in ((0.64, 2.38), (0.80, 2.58), (0.68, 2.80), (0.34, 2.90), (0.05, 2.82))], 0.075, gold); o = ball(0.085, gold, (0.80 * math.cos(a), y(2.64), 0.80 * math.sin(a)), 16)
        t = (i + 0.5) * math.pi / 4 + 0.39; o = slab([(-0.13, 0), (0.13, 0), (0.08, 0.16), (0.13, 0.22), (0, 0.36), (-0.13, 0.22), (-0.08, 0.16)], 0.05, gold, (0.67 * math.cos(t), y(2.40), 0.67 * math.sin(t)), 0.015); o.rotation_euler = (0, math.pi / 2 - t, 0)
    turned([(0.10, y(2.80)), (0.16, y(2.86)), (0.08, y(2.94))], gold, axis='y', n=32); ball(0.13, gold, (0, y(3.04), 0), 24); crystal(g0, (0, y(3.12), 0), math.pi / 2, 0.75, 0.11, 0, random.Random(3))
    for s in (-1, 1):
        for i in range(7): t = i / 6; o = slab([(0, 0), (0.15, 0.10), (0.34, 0), (0.15, -0.10)], 0.07, gold, (s * (0.12 + 0.92 * t), y(0.34 + 0.34 * t * t), 0.86 - 0.35 * t), 0.02, turn=(0.5 + 0.5 * t) if s > 0 else math.pi - (0.5 + 0.5 * t)); o = slab([(0, 0), (0.12, 0.08), (0.26, 0), (0.12, -0.08)], 0.07, gold, (s * (0.12 + 0.92 * t), y(0.30 + 0.34 * t * t), 0.88 - 0.35 * t), 0.02, turn=(-0.25 + 0.6 * t) if s > 0 else math.pi + 0.25 - 0.6 * t)
    star(gold, (0, y(0.38), 1.0), 0.30, 8); ice_foot('gold', g0, 17, 0.95, 1.25, 9, x)
    # rainbow: a star over it, crystal of every colour
    x = at(5); r0 = coloured_ice('rainbow', 0.62); rays(r0, 27, 15, -0.36, math.pi + 0.36, 1.58, 0.21); lens(0.64, y(0.80), y(2.02), 'rainbow', x, 2.4, 0.45); rods(0.74, y(0.80), y(2.02), gold); base(gold, 0.70); hood(gold, 0.68, 2.00); vent(gold, 0.36, 2.30, 0.12); ring(0.42, 0.040, gold, (0, y(2.96), -0.05))
    for i in range(3): a = 0.52 + i * 1.0472; ball(0.075, gold, (0.42 * math.cos(a), y(2.96 + 0.42 * math.sin(a)), -0.05), 14)
    star(r0, (0, y(3.08), 0.12), 0.66, 8, 0.24); star(gold, (0, y(0.46), 0.96), 0.44, 8); ice_foot('rainbow', r0, 23, 1.10, 1.3, 11, x); PARENT[0] = None
    P.studio(); c = V3((W / 2, H / 2, 0))
    if ON:
        # the studio is dark: only the lamps shine, and each throws its colour on its own cage and ice
        for q in list(bpy.data.objects):
            if q.type == 'LIGHT': bpy.data.objects.remove(q)
        w = bpy.context.scene.world.node_tree; bg = w.nodes['Background']
        for k in list(bg.inputs[0].links): w.links.remove(k)
        bg.inputs[0].default_value = (0, 0, 0, 1); bg.inputs[1].default_value = 0
        for i, (kind, p) in enumerate((('plain', 14), ('blue', 42), ('green', 34), ('red', 44), ('gold', 46), ('rainbow', 40))):
            for dx, dy, dz, k in ((-0.95, 0.75, 0.9, 1), (0.95, 0.75, 0.9, 1), (0, 0.45, 1.25, 0.7), (-1.0, 2.2, 0.5, 0.6), (1.0, 2.2, 0.5, 0.6), (0, 1.5, -1.0, 0.8)):
                L = bpy.data.lights.new('lamp', 'POINT'); L.energy = p * k; L.color = HUE[kind] or [(1, 0.1, 0.2), (0.2, 0.3, 1), (0.2, 1, 0.3), (1, 0.6, 0.1), (0.6, 0.2, 1), (0.8, 0.8, 1)][int((dx + 1) * 2 + dy) % 6]; L.shadow_soft_size = 0.2; o = bpy.data.objects.new('lamp', L); bpy.context.collection.objects.link(o); o.location = (X[i] + dx, y(dy), dz)
    s = bpy.context.scene; s.render.film_transparent = True
    def look(*a): s.view_settings.view_transform = 'Filmic'; s.view_settings.look = 'High Contrast'; s.view_settings.exposure = 0.3 if ON else 0.0
    bpy.app.handlers.render_init.append(look); bpy.app.handlers.render_pre.append(look)

def star(m, at, L, n=8, deep=0.14):
    """a star of cut faces"""
    for i in range(n):
        l = L if i % 2 == 0 else L * 0.55; a = -i * 2 * math.pi / n; w = L * 0.16
        for s in (-1, 1): q = Mesh(); q.poly([(0, l, 0), (0, 0, deep), (s * w, w * 1.1, 0)] if s < 0 else [(0, 0, deep), (0, l, 0), (s * w, w * 1.1, 0)]); o = q.make('ray', m); o.location = at; o.rotation_euler = (0, 0, a)
