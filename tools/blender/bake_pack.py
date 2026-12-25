"""
Makes the files the game loads (src/front/pachi/photo-files.ts reads them) from what bake.py took. Runs in Blender's own Python, without Blender:
  zsh tools/blender/bake.sh --pack --out out/bake/p1 --to public/photo/p1 [--colour 80] [--lamps 62]

A camera's pictures lie on one sheet, in three files: <cam>.c.avif the hall's light in full colour; <cam>.l.avif the light of the
lamp groups, eight grey pictures and the covers' clearness as tiles, half as large; <cam>.t.avif the colour the machine's own
light has at each place, a quarter as large. Light is written as log2(1 + x / DARK) / log2(1 + MOST / DARK).
  <cam>.h.avif  the hall behind      room-*.avif  surroundings for chrome, tiled the same way in one file each
  book.bin      shapes, places, cameras, and what colours a picture has for any light (tone.py), as a
                cube of SIDE: deflated; a header of JSON, then the numbers
"""
import argparse, glob, json, math, os, re, subprocess, sys, tempfile, zlib
from concurrent.futures import ThreadPoolExecutor
import numpy as np, OpenImageIO as oiio
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import tone
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
a = argparse.ArgumentParser(); a.add_argument('--pack', action='store_true'); a.add_argument('--out', default='out/bake/p1'); a.add_argument('--to', default='public/photo/p1')
a.add_argument('--colour', type=int, default=80, help='of the sharp camera; the others get 10 less'); a.add_argument('--lamps', type=int, default=62); a.add_argument('--speed', type=int, default=5)
o, _ = a.parse_known_args()
IN, TO = os.path.join(ROOT, o.out), os.path.join(ROOT, o.to); os.makedirs(TO, exist_ok=True)
DARK, MOST, SIDE, GUTTER = 0.01, 32.0, 40, 6
# which of the eight grey pictures a lamp group goes into; those that share one are far apart on the machine
CHANNEL = {**{f'ice{i}': i % 4 for i in range(8)}, 'crystal': 4, 'lens': 4, 'mouths': 5, 'board': 6, 'lcd': 7}
write = lambda x: np.log2(1 + np.clip(x, 0, MOST) / DARK) / math.log2(1 + MOST / DARK)

BAND = 24
def read(path):
    if os.path.exists(path): return read_one(path)
    # taken in bands (bake.py --tile), which reach over each other
    bands = [read_one(f) for f in sorted(glob.glob(path[:-4] + '.t*.exr'), key=lambda f: int(f.split('.t')[-1][:-4]))]; out = {}
    for g in bands[0]:
        whole = bands[0][g]
        for b in bands[1:]: k = 2 * BAND; f = ((np.arange(k) + 0.5) / k).astype('f4')[:, None, None]; whole = np.concatenate([whole[:-k], whole[-k:] * (1 - f) + b[g][:k] * f, b[g][k:]])
        out[g] = whole
    return out
def read_one(path):
    i = oiio.ImageInput.open(path); s = i.spec(); p = i.read_image('float'); n = list(s.channelnames); i.close(); out = {}
    for g in dict.fromkeys(c.split('.')[0] for c in n):
        k = [n.index(f'{g}.{c}') for c in 'RGB' if f'{g}.{c}' in n] or [n.index(c) for c in n if c.startswith(g + '.')][:1]
        out[g] = np.nan_to_num(p[..., k], nan=0, posinf=MOST).clip(0, None)
    return out

def half(x):
    h, w = x.shape[:2]; x = np.pad(x, ((0, h % 2), (0, w % 2), (0, 0)), 'edge'); return (x[0::2, 0::2] + x[1::2, 0::2] + x[0::2, 1::2] + x[1::2, 1::2]) / 4
def double(x, h, w): return np.repeat(np.repeat(x, 2, 0), 2, 1)[:h, :w]
def fill(x, w):
    """colours for places without one (w = 0), from their neighbours: the edges of the machine must not take the dark beside it"""
    if min(x.shape[:2]) < 2 or w.min() > 0.999: return x / np.maximum(w, 1e-6)
    s = half(np.concatenate([x, w], 2)); k = np.minimum(1, s[..., -1:] * 4) / np.maximum(s[..., -1:], 1e-6)
    low = double(fill(s[..., :-1] * k, s[..., -1:] * k), *x.shape[:2]); return x + low * (1 - w)

def split(p, alpha=None):
    """a picture's light as [hall rgb], [eight lamps], [tint rgb]"""
    h, w = p['hall'].shape[:2]; lamps = {g: v for g, v in p.items() if g in CHANNEL}; total = sum(lamps.values()) if lamps else np.zeros((h, w, 3), 'f4')
    if alpha is not None:
        k = np.where(alpha > 0.02, 1, 0).astype('f4')
        flat = np.concatenate([p['hall'], total, *lamps.values()], 2) * k; solid = alpha * k
        flat = np.where(solid > 0.5, flat / np.maximum(solid, 1e-3), flat); solid = np.where(solid > 0.5, 1, solid).astype('f4')
        flat = fill(flat, solid); p = {'hall': flat[..., :3]}; total = flat[..., 3:6]; lamps = {g: flat[..., 6 + 3 * i:9 + 3 * i] for i, g in enumerate(lamps)}
    # dark places take the tint of what is round them, which costs nothing in the file
    soft = total; sizes = []
    for _ in range(5):
        if min(soft.shape[:2]) < 8: break
        sizes.append(soft.shape[:2]); soft = half(soft)
    for z in reversed(sizes): soft = double(soft, *z)
    t = total + 0.05 * soft + 1e-5; t = t / t.max(2, keepdims=True); grey = np.zeros((h, w, 8), 'f4')
    for g, v in lamps.items(): grey[..., CHANNEL[g]] += ((v * t).sum(2) / (t * t).sum(2))
    return p['hall'], grey, t

jobs = []; pool = ThreadPoolExecutor(3); sizes = {}
def save(name, x, q, yuv='444'):
    """x: 0 to 1"""
    x = (x.clip(0, 1) * 255 + 0.5).astype('u1'); x = x if x.ndim == 3 else x[..., None]
    def run():
        with tempfile.TemporaryDirectory() as d:
            png = d + '/x.png'; i = oiio.ImageOutput.create(png); i.open(png, oiio.ImageSpec(x.shape[1], x.shape[0], x.shape[2], 'uint8')); i.write_image(np.ascontiguousarray(x)); i.close()
            f = f'{TO}/{name}'
            subprocess.run(['nice', 'avifenc', '-q', str(q), '-s', str(o.speed), '-j', '3', '-y', yuv, '--cicp', '1/13/1', '-r', 'full', png, f], check=True, stdout=subprocess.DEVNULL)
            sizes[name] = os.path.getsize(f)
    jobs.append(pool.submit(run))
def tiles(x, across):
    h, w, n = x.shape; down = -(-n // across); s = np.zeros((h * down, w * across), x.dtype)
    for i in range(n): s[(i // across) * h:(i // across + 1) * h, (i % across) * w:(i % across + 1) * w] = x[..., i]
    return s

# --- the sheets
book = json.load(open(IN + '/shots.json')); info = json.load(open(IN + '/bake.json')); shape = json.load(open(IN + '/shape.json')); cams = {}
for key, b in book.items(): cams.setdefault(key.split('/')[0], {})[key.split('/')[1]] = b
def pack(boxes, width):
    """{name: (w, h)} → {name: (x, y)}, height: each where it lies highest on what is there already"""
    top = [0] * (width // 4); at = {}
    for n, (w, h) in sorted(boxes.items(), key=lambda q: -q[1][1]):
        w, h = w + 2 * GUTTER, h + 2 * GUTTER; k = -(-w // 4)
        y, x = min((max(top[i:i + k]), i) for i in range(len(top) - k + 1)); top[x:x + k] = [y + h] * k; at[n] = (x * 4 + GUTTER, y + GUTTER)
    return at, max(top)
def best(boxes):
    """the smallest sheet, and none larger than 4096 where that can be: not every phone takes one"""
    widest = up(max(w for w, _ in boxes.values()) + 2 * GUTTER); tries = [(pack(boxes, w), w) for w in range(widest, widest * 3, 32)]
    (at, h), w = min(tries, key=lambda q: q[1] * q[0][1] * (3 if max(up(q[1]), up(q[0][1])) > 4096 else 1) + 0.02 * max(q[1], q[0][1]) ** 2); return at, w, h
up = lambda n: -(-n // 16) * 16
plans = {}; boxes_of = {c: {n: b['size'] for n, b in pics.items() if n != 'hall' and not n.endswith('-pass')} for c, pics in cams.items() if set(pics) - {'hall'}}
if 'front' in boxes_of: plans['front'] = best(boxes_of['front'])
# the others lie on layers of one texture: the width at which the tallest of them is lowest for its size
others = {c: q for c, q in boxes_of.items() if c != 'front'}; common = (16, 16)
if others:
    widest = up(max(w for q in others.values() for w, _ in q.values()) + 2 * GUTTER); tries = [(max(up(pack(q, w)[1]) for q in others.values()), w) for w in range(widest, widest * 3, 32)]
    H_, W_ = min(tries, key=lambda q: q[0] * q[1] * (3 if max(q) > 4096 else 1)); common = (W_, H_)
    for c, q in others.items(): plans[c] = (pack(q, W_)[0], W_, H_)
for c in cams: plans.setdefault(c, None)
out = {'dark': DARK, 'most': MOST, 'side': SIDE, 'aim': info['aim'], 'reach': info['reach'], 'cams': [], 'parts': {}, 'shapes': []}
def lay(sheet, x, at):
    """with its edge drawn out over the gutter"""
    g = GUTTER; h, w = x.shape[:2]; sheet[at[1] - g:at[1] + h + g, at[0] - g:at[0] + w + g] = np.pad(x, ((g, g), (g, g), (0, 0)), 'edge')
for c, pics in cams.items():
    first = pics['base']; entry = {'name': c, 'turn': first['turn'], 'eye': first['eye'], 'right': first['right'], 'up': first['up'], 'ahead': first['ahead'], 'shots': {}}; out['cams'].append(entry)
    if plans[c]:
        at, W, H = plans[c]; W, H = (up(W), up(H)) if c == 'front' else common
        colour, grey, tint = np.zeros((H, W, 3), 'f4'), np.zeros((H, W, 9), 'f4'), np.full((H, W, 3), 0.5, 'f4'); grey[..., 8] = 1
        for n, xy in at.items():
            p = read(f'{IN}/{c}/{n}.exr'); alpha = p.pop('alpha')
            if n in ('base', 'front', 'pane'): mm = (pics[n]['box'][1] - pics[n]['box'][0]) * info['reach'] / pics[n]['size'][0]; p = {g: tone.glow(v, mm) for g, v in p.items()}
            hall, lamps, t = split(p, alpha if n != 'glass' else None)
            lay(colour, write(hall), xy); lay(tint, t, xy); g = write(lamps); clear = np.ones((*g.shape[:2], 1), 'f4')
            if n + '-pass' in pics:
                q = 1 - read(f'{IN}/{c}/{n}-pass.exr')['alpha']; q = np.median(np.stack([np.roll(q, (a, b), (0, 1)) for a in (-1, 0, 1) for b in (-1, 0, 1)]), 0); iy = np.minimum((np.arange(g.shape[0]) * q.shape[0] / g.shape[0]).astype(int), q.shape[0] - 1); ix = np.minimum((np.arange(g.shape[1]) * q.shape[1] / g.shape[1]).astype(int), q.shape[1] - 1); clear = q[iy][:, ix]
            lay(grey, np.concatenate([g, clear], 2), xy); s = pics[n]
            if n == 'glass': entry['mirror'] = {k: s[k] for k in ('eye', 'right', 'up', 'ahead')}
            entry['shots'][n] = {'box': s['box'], 'rect': [xy[0] / W, xy[1] / H, (xy[0] + s['size'][0]) / W, (xy[1] + s['size'][1]) / H]}
        entry['size'] = [W, H]; fine = o.colour - (0 if c == 'front' else 10); save(f'{c}.c.avif', colour, fine); save(f'{c}.l.avif', tiles(half(grey), 3), o.lamps, '400'); save(f'{c}.t.avif', half(half(tint)), 50)
    if 'hall' in pics:
        p = read(f'{IN}/{c}/hall.exr'); s = pics['hall']; entry['hall'] = {'box': s['box'], 'size': s['size']}; save(f'{c}.h.avif', write(p['hall']), o.colour - (8 if c == 'front' else 18))
rooms = json.load(open(IN + '/rooms.json')) if os.path.exists(IN + '/rooms.json') else {}; out['rooms'] = {}
for n, at in rooms.items():
    if not os.path.exists(f'{IN}/room/{n}.exr'): continue
    p = read(f'{IN}/room/{n}.exr'); hall, lamps, t = split(p); h, w = hall.shape[:2]; out['rooms'][n] = {'at': at, 'size': [w, h]}
    save(f'room-{n}.avif', np.concatenate([write(hall), np.repeat(write(lamps[..., 0:4].sum(2, keepdims=True)), 3, 2), np.repeat(write(lamps[..., 4:6].sum(2, keepdims=True)), 3, 2), np.repeat(write(lamps[..., 6:7]), 3, 2), np.repeat(write(lamps[..., 7:8]), 3, 2), t], 0), o.colour)

# --- the print of the board by itself: what is fine in it is taken from here, not from a picture of it
q = np.asarray(oiio.ImageBufAlgo.resize(oiio.ImageBuf(ROOT + '/tools/blender/art/source/board-print.webp'), roi=oiio.ROI(0, 1924, 0, 2048)).get_pixels(oiio.FLOAT))[..., :3]; save('print.avif', q, 70)

# --- shapes: numbers as differences, their bytes sorted by weight, so that they deflate well
z = np.load(IN + '/shape.npz'); blobs = []
def put(x):
    blobs.append(x.tobytes()); return [sum(len(b) for b in blobs[:-1]), len(x)]
def planes(d, wide_):
    u = ((d << 1) ^ (d >> 31)).astype('u4'); return np.concatenate([((u >> (8 * k)) & 255).astype('u1') for k in range(wide_)])
def solid(name, normals=False):
    v, t = z[name + '.v'], z[name + '.t']; used, i = np.unique(t.ravel(), return_index=True); order = used[np.argsort(i)]; new = np.empty(len(v), 'i8'); new[order] = np.arange(len(order)); v = v[order]; t = new[t]
    lo, hi = v.min(0), v.max(0); step = np.maximum((hi - lo) / 65535, 1e-6); q = np.rint((v - lo) / step).astype('i4'); d = np.diff(q, axis=0, prepend=0)
    e = {'low': [round(float(c), 4) for c in lo], 'step': [float(c) for c in step], 'corners': len(v), 'triangles': len(t), 'at': put(planes(d.T.ravel(), 3)), 'order': put(planes(np.diff(t.ravel(), prepend=0).astype('i4'), 3))}
    if normals:
        n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); m = np.zeros_like(v); [np.add.at(m, t[:, k], n) for k in range(3)]; m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9); e['normals'] = put((np.rint(m * 127).astype('i1')).T.ravel())
    return e
def seen_through(v):
    """What lies behind the clear sheet of the board (10 mm, z -10 to 0) is seen nearer than it is, by as much as the sheet bends the light.
    It is moved to where it is seen: only so do the pictures from all sides fall on one another. Not in the opening of the middle, where there is no sheet"""
    src = open(ROOT + '/tools/blender/board.py').read(); hole = np.array(eval(re.search(r'^INNER = (\[.*\])$', src, re.M)[1]), 'f8'); back = float(re.search(r'^BACK = (.*)$', src, re.M)[1])
    hole = hole - 2.5 * (hole - hole.mean(0)) / np.linalg.norm(hole - hole.mean(0), axis=1, keepdims=True)  # its edge belongs to the sheet
    x, y = v[:, 0], v[:, 1]; inside = np.zeros(len(v), bool)
    for (x0, y0), (x1, y1) in zip(hole, np.roll(hole, -1, 0)): inside ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / np.where(y1 == y0, 1e-9, y1 - y0) + x0)
    F = json.load(open(ROOT + '/out/blend/data.json'))['frame']; behind = (np.hypot(x, np.maximum(abs(y) - F['high'], 0)) < F['opening'] + 10) & (v[:, 2] < back + 0.6) & ~inside
    v = v.copy(); v[behind, 2] -= back * (1 - 1 / 1.49); return v, back / 1.49
z = dict(z)
for n in ('base.v',): z[n], out['print'] = seen_through(z[n])
for n in shape['shapes']: out['shapes'].append({'name': n, **solid(n)})
for n, p in shape['parts'].items(): out['parts'][n] = {'at': p['at'], 'turn': p['turn'], 'shot': p['shot'], 'meshes': [{'look': m['look'], **solid(m['key'], True)} for m in p['meshes']]}
# --- the look: what a picture shows for a given light
def look():
    e = np.arange(SIDE) / (SIDE - 1); x = (np.exp2(e * math.log2(1 + 64 / DARK)) - 1) * DARK
    b, g, r = np.meshgrid(x, x, x, indexing='ij'); return (tone.shown(np.stack([r, g, b], -1)) * 255 + 0.5).astype('u1').reshape(-1, 3).T.ravel()  # red, green and blue apart; red runs fastest
out['look'] = put(look())

if shape.get('ice'): out['ice'] = shape['ice']
head = json.dumps(out, separators=(',', ':')).encode(); head += b' ' * (-(len(head) + 4) % 4)
raw = len(head).to_bytes(4, 'little') + head + b''.join(blobs); open(TO + '/book.bin', 'wb').write(zlib.compress(raw, 9)); sizes['book.bin'] = os.path.getsize(TO + '/book.bin')

for j in jobs: j.result()
if TO.startswith(os.path.join(ROOT, 'public')):
    # under a name of its own for what is in it: a page that has been open since before keeps asking for the old files, not for half of the new
    import hashlib, shutil
    mark = hashlib.sha256(b''.join(open(f'{TO}/{n}', 'rb').read() for n in sorted(sizes))).hexdigest()[:8]; place = f'{TO}-{mark}'
    for old in glob.glob(TO + '-*'): shutil.rmtree(old)
    os.rename(TO, place); first = [n for n in sorted(sizes) if n.startswith(('book', 'front', 'room'))]
    open(ROOT + '/src/front/pachi/photo-place.ts', 'w').write(f'''/** Where the photographs of machine p1 lie in public/, and which of them are needed before it can be played. Written by tools/blender/bake_pack.py. */
export const PHOTO = '{os.path.relpath(place, ROOT + '/public')}/';
export const FIRST = {json.dumps(first).replace('"', "'")};
''')
print('PACK', f'{len(book)} pictures, {sum(sizes.values()) / 1e6:.2f} MB'); print('PACK', {k: f'{v / 1e3:.0f}k' for k, v in sorted(sizes.items())}); print('PACK front', next((c.get('size') for c in out['cams'] if c['name'] == 'front'), None), 'others', common)
