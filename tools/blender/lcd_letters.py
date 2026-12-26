"""
The great words of the LCD's warnings (decision 0045), chiselled from steel and ice after the outlines of
art/source/omen-letters.json (art/trace.py), and six splinters of ice that fly when the ship breaks through. Path-traced on
one sheet, 1 unit = 100 pixels, y up. Where each lies: src/front/pachi/lcd/sheet.ts.
Run: zsh tools/blender/lcd-letters.sh <out.png> [scale] [samples]
"""
from kit import *
import mathutils
import lcd_parts as P
from lcd_parts import V3, group
from lcd_ship import PARENT, Mesh, light, nodes, steel
sys_path = os.path.dirname(os.path.abspath(__file__)) + '/art'
import sys; sys.path.insert(0, sys_path)
import title_shape as T
W, H = 20.48, 15.36
WORDS = json.load(open(ROOT + '/tools/blender/art/source/omen-letters.json'))
# name: left, top, width
LAY = dict(slow=(0.12, 0.10, 10.0), half=(10.36, 0.10, 10.0), full=(0.12, 3.75, 13.2), light=(13.55, 4.35, 6.80), **{'break': (0.12, 8.45, 11.4)})

def walls(a, za, b, zb): return [[(*p, za), (*q, za), (*s, zb), (*r, zb)] for r0, r1 in zip(a, b) for p, q, r, s in zip(r0, r0[1:] + r0[:1], r1, r1[1:] + r1[:1])]
def mesh(faces, m, soft=False):
    q = Mesh()
    for f in faces: q.poly(f)
    o = q.make('letter', m); w = o.modifiers.new('w', 'WELD'); w.merge_threshold = 0.0004; return o

def word(name, steelm, side, frost, line):
    left, top, wide = LAY[name]; d = WORDS[name]; k = wide / d['size'][0]; cx, cy = left + wide / 2, H - top - d['size'][1] * k / 2
    # a little from below and from the left, so that its side is seen
    g = group(cx, cy, 0, (0.20, -0.13, 0)); S = d['size'][1] * k; u = S / 3.45
    rim, groove, deep = 0.056 * u, 0.018 * u, 0.55 * u
    for n, part in enumerate(d['parts']):
        rings = [[((x - d['size'][0] / 2) * k, (y - d['size'][1] / 2) * k) for x, y in r] for r in part]
        try: facets, _ = T.roof(rings, [rim, rim + groove, 9.0], seed=n + 3)
        except Exception as e: print('AURORA no roof', name, n, e); continue
        a = rim; b = rim + groove
        def h(t): return 0.085 * u * t / a if t <= a else 0.085 * u - 0.03 * u * (t - a) / groove if t <= b else 0.055 * u + (t - b) * 0.62
        cut = lambda f, lo, hi: all(lo - 1e-6 <= p[2] <= hi + 1e-6 for p in f)
        mesh([[(x, y, h(t)) for x, y, t in f] for f in facets if cut(f, 0, a)], steelm); mesh([[(x, y, h(t)) for x, y, t in f] for f in facets if cut(f, a, b)], line); mesh([[(x, y, h(t)) for x, y, t in f] for f in facets if cut(f, b, 99)], frost)
        out = [T.grow(r, 0.03 * u) for r in rings]; mesh(walls(out, -deep, rings, 0), side)
    PARENT[0] = None

def frost(name):
    """polished ice: white light above, a dark horizon a little under the middle, bright again below; fine veins, each face with a tone of its own"""
    S = WORDS[name]['size'][1] * LAY[name][2] / WORDS[name]['size'][0]; k = 3.45 / S
    f = mat('frost.' + name, Metallic=0.25, Roughness=0.12, Coat_Weight=1.0, Coat_Roughness=0.02); n, l, b = nodes(f); co = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Object'], sep.inputs[0])
    mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -S * 0.40; mr.inputs['From Max'].default_value = S * 0.40
    vo = n.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 1.5 * k; l.new(co.outputs['Object'], vo.inputs['Vector']); cell = n.new('ShaderNodeSeparateColor'); l.new(vo.outputs['Color'], cell.inputs[0])
    # the horizon breaks from face to face
    ad = n.new('ShaderNodeMath'); ad.operation = 'MULTIPLY_ADD'; l.new(cell.outputs[0], ad.inputs[0]); ad.inputs[1].default_value = S * 0.10; l.new(sep.outputs[1], ad.inputs[2]); l.new(ad.outputs[0], mr.inputs[0])
    cr = n.new('ShaderNodeValToRGB'); e = cr.color_ramp.elements; e[0].position = 0; e[0].color = (0.10, 0.62, 1.0, 1); e[1].position = 1; e[1].color = (0.95, 0.99, 1.0, 1)
    for p, c in ((0.22, (0.45, 0.88, 1.0)), (0.42, (0.03, 0.26, 0.80)), (0.52, (0.006, 0.07, 0.42)), (0.56, (0.16, 0.62, 1.0)), (0.74, (0.62, 0.93, 1.0))): q = e.new(p); q.color = (*c, 1)
    l.new(mr.outputs[0], cr.inputs[0]); l.new(cr.outputs[0], b.inputs['Base Color']); l.new(cr.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 0.42
    nm = n.new('ShaderNodeBump'); nm.inputs['Strength'].default_value = 0.35; nm.inputs['Distance'].default_value = 0.04; l.new(cell.outputs[1], nm.inputs['Height']); l.new(nm.outputs[0], b.inputs['Normal']); return f

def splinters(m):
    """long, sharp pieces of the sheet: flat on two sides, shell-shaped where they broke"""
    for i in range(6):
        rnd = random.Random(90 + i); x = 12.0 + 1.38 + (i % 3) * 2.78; y = H - 8.6 - 1.65 - (i // 3) * 3.35; group(x, y, 0, (rnd.uniform(-0.5, 0.5), rnd.uniform(-0.6, 0.6), rnd.uniform(0, 6.28)))
        n = rnd.randint(5, 7); ring = [(math.cos(a) * (1.35 if j % 2 else 0.85) * rnd.uniform(0.75, 1.1), math.sin(a) * rnd.uniform(0.45, 0.80)) for j, a in enumerate(sorted(rnd.uniform(0, 6.28) if j > 3 else j * 1.57 + rnd.uniform(-0.3, 0.3) for j in range(n)))]
        q = Mesh(); front = [V3((p[0], p[1], 0.18 + rnd.uniform(-0.06, 0.06))) for p in ring]; back = [V3((p[0] * rnd.uniform(0.7, 1.05), p[1] * rnd.uniform(0.7, 1.05), -0.22)) for p in ring]; mid = [(a + b) / 2 * 1.06 for a, b in zip(front, back)]
        c0 = V3((rnd.uniform(-0.3, 0.3), rnd.uniform(-0.2, 0.2), 0.36)); c1 = V3((rnd.uniform(-0.3, 0.3), rnd.uniform(-0.2, 0.2), -0.4))
        for j in range(n):
            k = (j + 1) % n; q.poly([c0, front[j], front[k]]); q.poly([front[k], front[j], mid[j]]); q.poly([front[k], mid[j], mid[k]]); q.poly([mid[k], mid[j], back[j]]); q.poly([mid[k], back[j], back[k]]); q.poly([c1, back[k], back[j]])
        o = q.make('splinter', m); w = o.modifiers.new('w', 'WELD'); w.merge_threshold = 0.001; b = o.modifiers.new('b', 'BEVEL'); b.width = 0.02; b.segments = 1; PARENT[0] = None

def build():
    steelm = steel('blade', (0.7, 3.0, 0.7), (0.86, 0.90, 0.96, 1), (0.05, 0.26), 0.15); side = mat('side', Base_Color=(0.006, 0.030, 0.14, 1), Metallic=0.7, Roughness=0.22, Coat_Weight=1.0); line = mat('line', Base_Color=(0.002, 0.008, 0.035, 1), Roughness=0.3)
    e0 = steelm.node_tree.nodes['Principled BSDF']; e0.inputs['Emission Color'].default_value = (0.75, 0.88, 1.0, 1); e0.inputs['Emission Strength'].default_value = 0.16
    for name in LAY: word(name, steelm, side, frost(name), line)
    ice = P.ice('splinter', 0.9, 0.03, 0.8, 0.6); ice.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.85, 1.0, 1); splinters(ice)
    P.W, P.H = W, H; P.studio(); s = bpy.context.scene; s.render.film_transparent = True
    # hot light from below, cold from above
    for at, size, power, c in (((10, -16, 9), (26, 5), 14000, (1, 0.30, 0.04)), ((10, 34, 10), (26, 6), 9000, (0.7, 0.88, 1))):
        L = bpy.data.lights.new('a', 'AREA'); L.shape = 'RECTANGLE'; L.size, L.size_y = size; L.energy = power; L.color = c; o = bpy.data.objects.new('a', L); bpy.context.collection.objects.link(o); o.location = at; o.rotation_euler = (V3((W / 2, H / 2, 0)) - V3(at)).to_track_quat('-Z', 'Y').to_euler()
    def look(*a): s.view_settings.view_transform = 'Filmic'; s.view_settings.look = 'High Contrast'; s.view_settings.exposure = 0.1
    bpy.app.handlers.render_init.append(look); bpy.app.handlers.render_pre.append(look)
