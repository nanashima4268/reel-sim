"""The trial that proved the way of working: the start mouth and what is round it. Superseded by board.py; its materials are a start."""
from kit import *
root = ROOT
B = DATA['board']

def build():
    DEEP = 19

    resin = clear('resin'); thin = clear('thin', wave=0.05); frost = clear('frost', r=0.28, wave=0)
    sheet = clear('sheet', (0.985, 1, 0.995, 1), wave=0.02)
    brass = rough(bump(mat('brass', Base_Color=(0.72, 0.47, 0.17, 1), Metallic=1.0), 14, 0.12, 0.01, 4), 0.2, 0.42, 5)
    zinc = rough(mat('zinc', Base_Color=(0.78, 0.8, 0.82, 1), Metallic=1.0), 0.16, 0.36, 9)
    steel = mat('ball', Base_Color=(0.8, 0.8, 0.79, 1), Metallic=1.0, Roughness=0.06)
    hole = mat('hole', Base_Color=(0.004, 0.004, 0.005, 1), Roughness=0.5)
    milk = mat('milk', Base_Color=(0.82, 0.85, 0.86, 1), Roughness=0.35, Subsurface_Weight=0.4)
    black = bump(mat('black', Base_Color=(0.012, 0.013, 0.015, 1), Roughness=0.45), 30, 0.2, 0.004)
    gold = rough(mat('gold', Base_Color=(0.95, 0.5, 0.16, 1), Metallic=1.0), 0.08, 0.24, 6)
    ambr = clear('amber', (1.0, 0.42, 0.06, 1), 1.55, 0.03, 0)

    # --- the board: 10 mm of clear sheet, its back printed; round every printed field runs a white line
    plate('board', [(-90, -175), (90, -175), (90, -20), (-90, -20)], -10, 0, sheet, 0.3)
    def printed(name, pts, m, z):
        plate(name, pts, z, z + 0.06, m, 0.02, corner=5)
    art = mat('art', Roughness=0.3, Specular_IOR_Level=0.3); n = art.node_tree.nodes; l = art.node_tree.links
    im = n.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(root + '/out/blend/cave.png'); co = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / 43.4, 1 / 46.2, 1); mp.inputs['Location'].default_value = (0.5, 0.5, 0)
    l.new(co.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], im.inputs[0]); hs = n.new('ShaderNodeHueSaturation'); hs.inputs['Value'].default_value = 1.9; l.new(im.outputs[0], hs.inputs['Color']); l.new(hs.outputs[0], n['Principled BSDF'].inputs['Base Color'])
    white = mat('white', Base_Color=(0.86, 0.9, 0.93, 1), Roughness=0.4)
    def shards(side):
        s = side
        return [[(s * 92, -178), (s * 92, -88), (s * 74, -97), (s * 66, -90), (s * 47, -108), (s * 38, -104), (s * 27, -124), (s * 31, -146), (s * 20, -178)],
                [(s * 92, -70), (s * 92, -38), (s * 70, -36), (s * 58, -52), (s * 66, -64), (s * 80, -62)]]
    def grow(p, k):
        cx = sum(a for a, _ in p) / len(p); cy = sum(b for _, b in p) / len(p)
        return [(x + k * (x - cx) / math.hypot(x - cx, y - cy), y + k * (y - cy) / math.hypot(x - cx, y - cy)) for x, y in p]
    for s in (-1, 1):
        for i, p in enumerate(shards(s)):
            printed('art', p, art, -10.12); printed('line', grow(p, 1.5), white, -10.22); printed('edge', grow(p, 2.1), black, -10.3)

    # --- behind the sheet: a relief of moulded ice over boards with lamps, pillars, a cable
    random.seed(12)
    vs = []; fs = []; nx, ny = 26, 22
    for j in range(ny + 1):
        for i in range(nx + 1): vs.append(((-100 + 200 * i / nx + random.uniform(-3, 3)) * K, (-185 + 175 * j / ny + random.uniform(-3, 3)) * K, (-34 + random.uniform(-9, 9)) * K))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            fs += [(a, a + 1, a + nx + 2), (a, a + nx + 2, a + nx + 1)] if random.random() < .5 else [(a, a + 1, a + nx + 1), (a + 1, a + nx + 2, a + nx + 1)]
    me = bpy.data.meshes.new('ice'); me.from_pydata(vs, [], fs); ice = obj(bpy.data.objects.new('ice', me), clear('ice', (0.55, 0.8, 1.0, 1), 1.45, 0.07, 0.3))
    ice.modifiers.new('s', 'SOLIDIFY').thickness = 0.35
    pcb = mat('pcb', Base_Color=(0.72, 0.75, 0.74, 1), Roughness=0.5); box('pcb', -110, 110, -190, 0, -62, -60, pcb, 0)
    for i in range(9):
        for j in range(7):
            x, y = -88 + i * 22 + random.uniform(-2, 2), -172 + j * 24
            c = (0.05, 0.32, 1.0) if (i + j) % 3 else (0.05, 0.9, 0.55)
            box('led', x - 1.6, x + 1.6, y - 1.4, y + 1.4, -60, -58.8, glow('l', c, 60), 0.2); box('ledb', x - 2.4, x + 2.4, y - 2, y + 2, -60.2, -59.4, white, 0.2)
            if random.random() < .6: box('chip', x + 5, x + 9, y - 3, y + 1, -60, -58.4, black, 0.15)
    for x, y in ((-62, -70), (58, -78), (-40, -160), (47, -158), (0, -86)):
        lathe('pillar', [(4.4, -58), (3.6, -11), (2.0, -10.6), (2.0, -12)], frost, (x, y, 0)); screw(x, y, -10.6 + 0.4, 2.6, zinc, hole)

    # --- nails: a turned brass pin with a round head, in a milky sleeve
    def nail(x, y):
        up = math.radians(5)
        o = lathe('nail', [(0.93, -8), (0.93, 13.2), (1.05, 13.8), (1.75, 14.5), (2.1, 15.4), (2.14, 16.3), (1.86, 17.3), (1.2, 18), (0.45, 18.3), (0.001, 18.33)], brass, (x, y, 0), 40, (-up, 0, 0))
        lathe('sleeve', [(1.9, -9.6), (1.9, 0.12), (1.7, 0.35), (1.0, 0.35)], milk, (x, y, 0), 32, (-up, 0, 0))
    for q in B['nails']:
        if abs(q['x']) < 88 and -178 < q['y'] < -30: nail(q['x'], q['y'])

    # --- the stage: one deep moulding of clear resin with a lip, ribs and bosses
    def tub(pts, z0, z1, m, r=0.7): return plate('tub', pts, z0, z1, m, r, corner=2.0)
    top = [(-120, -30), (-90, -40), (-46, -47), (-29, -49.5), (-8.5, -50.6), (-5, -53.6), (5, -53.6), (8.5, -50.6), (29, -49.5), (46, -47), (90, -40), (120, -30)]
    def band(a, b): return a + [(x, y - b) for x, y in reversed(a)]
    tub(band(top, 2.2), 0.4, DEEP + 0.5, resin, 0.6)
    tub([(-120, -33), (-90, -43), (-46, -50.5), (-9, -54), (0, -58.5), (9, -54), (46, -50.5), (90, -43), (120, -33), (120, -45), (92, -55), (47, -63), (31, -73), (18, -66), (-18, -66), (-31, -73), (-47, -63), (-92, -55), (-120, -45)], DEEP - 2.6, DEEP + 0.2, resin, 0.7)
    tub([(-60, -60), (-31, -75.5), (-17, -68), (17, -68), (31, -75.5), (60, -60), (60, -57), (31, -72), (17, -65), (-17, -65), (-31, -72), (-60, -57)], 0.5, DEEP - 2.6, resin, 0.6)
    for x in (-78, -52, -20, 20, 52, 78): box('rib', x - 0.6, x + 0.6, -60 + abs(x) * 0.12, -51 + abs(x) * 0.08, 1, DEEP - 3, resin, 0.25)
    for x in (-31, 31): lathe('boss', [(4.6, 0.3), (4.2, DEEP - 0.4), (3.6, DEEP), (2.6, DEEP)], resin, (x, -66.5, 0), 40); screw(x, -66.5, DEEP - 0.2, 3.1, zinc, hole)

    # --- the start mouth: bow, cup, a cut shield with the rose of the compass in it
    X, Y = 0, -114
    half = 9
    bow = [(-27, -121), (-24, -112), (-15, -106.5), (-10.4, -104.4), (-10.4, -131), (-16, -134), (-24, -130)]
    for s in (-1, 1):
        plate('bow', [(s * a, b) for a, b in bow], 0.3, 3, resin, 0.5, corner=3)
        screw(s * 20, -121, 3, 3.0, zinc, hole); lathe('ring', [(3.7, 2.6), (3.7, 3.5), (3.2, 3.6), (3.2, 2.6)], resin, (s * 20, -121, 0), 32)
        plate('wall', [(s * a, b) for a, b in [(9.2, -108), (10.7, -107), (10.7, -124), (5.4, -141.5), (3.6, -141.5), (9.2, -123)]], 0.4, DEEP - 3, resin, 0.35, corner=0.8)
    box('dark', -9, 9, -124, -106, 0.05, 0.4, hole, 0)
    plate('floor', [(-9, -116.5), (9, -118), (9, -119.4), (-9, -118)], 0.4, DEEP - 3, resin, 0.3)
    shield = [(-13.4, -112.5), (-11.9, -127), (-5, -143), (5, -143), (11.9, -127), (13.4, -112.5), (8, -114.8), (-8, -114.8)]
    plate('shield', shield, DEEP - 3, DEEP + 1.6, resin, 0.9, corner=1.6)
    inner = [(-10.6, -117.2), (-9.4, -126.6), (-3.9, -139.6), (3.9, -139.6), (9.4, -126.6), (10.6, -117.2)]
    plate('seat', inner, DEEP - 4.4, DEEP - 3.4, gold, 0.2, corner=1)
    plate('rim', [(x * 1.06, -127 + (y + 127) * 1.06) for x, y in inner], DEEP + 1.2, DEEP + 2.6, gold, 0.5, holes=[inner], corner=1.2)
    c = (0, -126.4)
    def star(n, a, b, turn=0): return [(c[0] + (a if i % 2 == 0 else b) * math.sin(math.pi * i / n + turn), c[1] + (a if i % 2 == 0 else b) * math.cos(math.pi * i / n + turn)) for i in range(2 * n)]
    def gem(pts, z, h, m):
        vs = [(x * K, y * K, z * K) for x, y in pts] + [(c[0] * K, c[1] * K, (z + h) * K)]; k = len(pts)
        me = bpy.data.meshes.new('gem'); me.from_pydata(vs, [], [((i + 1) % k, i, k) if False else (i, (i + 1) % k, k)[::-1] for i in range(k)] + [tuple(range(k))]); o = obj(bpy.data.objects.new('gem', me), m); return o
    gem(star(4, 5.4, 1.3, math.pi / 4), DEEP + 1.4, 1.6, gold); gem(star(4, 8.4, 1.7), DEEP + 1.5, 2.6, gold)
    lathe('hub', [(1.7, 0), (1.7, 2.6), (1.3, 3.2), (0.001, 3.5)], ambr, (c[0], c[1], DEEP + 1.6), 32)
    lathe('dial', [(6.2, 0), (6.2, 0.7), (5.6, 0.9), (5.6, 0)], gold, (c[0], c[1], DEEP + 1.3), 64)
    box('lamp', -5, 5, -138, -118, DEEP - 8, DEEP - 7.6, glow('warm', (1, 0.36, 0.06), 5), 0.1)

    for x, y, z in ((-47, -86.2, 7), (3.5, -96.6, 9), (34, -139, 8), (-61, -156, 7)):
        lathe('ball', [(max(0.001, 5.5 * math.sin(math.pi * i / 32)), -5.5 * math.cos(math.pi * i / 32)) for i in range(33)], steel, (x, y, z), 64)

