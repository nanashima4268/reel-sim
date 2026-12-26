"""
Makes the LCD's pictures for the warnings (decision 0045) out of what Blender and the painter gave:
  python3 tools/blender/lcd_pack.py <directory with the renders> [names]
Renders: lamps-off-f lamps-on-f tele-f letters-f room-f bow-f zone-f light-f (.png). Painted: art/source/omen-*.webp.
"""
import os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.abspath(HERE + '/../../public/lcd'); D = (sys.argv + ['.'])[1]; want = sys.argv[2:]
load = lambda n: Image.open(f'{D}/{n}.png').convert('RGBA')
def bleed(im, n=6):
    """colour runs on under the clear pixels, or the edges would darken when the picture is made smaller"""
    a = np.asarray(im).astype(np.float32); c, k = a[..., :3].copy(), (a[..., 3:] > 24).astype(np.float32); c *= k
    for _ in range(n):
        s, w = c * k, k.copy()
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)): s += np.roll(c * k, d, ax); w += np.roll(k, d, ax)
        g = w > 0; c = np.where(k > 0, c, s / np.maximum(w, 1e-6)); k = g.astype(np.float32)
    return Image.fromarray(np.concatenate([np.clip(c, 0, 255), a[..., 3:]], -1).astype(np.uint8), 'RGBA')
def save(name, im, q=88, size=None, alpha=True):
    if want and name not in want: return
    im = bleed(im) if alpha else im.convert('RGB')
    if size: im = im.resize(size, Image.LANCZOS)
    f = f'{OUT}/aurora-{name}.webp'; im.save(f, quality=q, method=6, alpha_quality=92); print(name, im.size, os.path.getsize(f) // 1024, 'KB')

if __name__ == '__main__':
    off, on = load('lamps-off-f'), load('lamps-on-f'); s = Image.new('RGBA', (off.width, off.height * 2)); s.paste(off, (0, 0)); s.paste(on, (0, off.height)); save('lamps', s, 90)
    save('telegraph', load('tele-f')); save('words', load('letters-f'), 86, (1536, 1152)); save('engine', load('room-f'), 80, None, False); save('bow', load('bow-f'), 86); save('ship-4', load('zone-f'), 86)
    l = load('light-f'); a = np.asarray(l).copy(); y, x = np.mgrid[0:l.height, 0:l.width]; r = np.hypot((x - l.width / 2) / (l.width / 2), (y - l.height / 2) / (l.height / 2)); a[..., 3] = (a[..., 3] * np.clip((0.985 - r) / 0.03, 0, 1)).astype(np.uint8); save('light', Image.fromarray(a, 'RGBA'), 84)
    for i in range(3): save(f'engineer-{i}', Image.open(f'{HERE}/art/source/omen-engineer-{i}.webp').convert('RGBA'), 86, (1056, 704))
    save('captain-call', Image.open(f'{HERE}/art/source/omen-captain.webp').convert('RGBA'), 87, (1200, 800))
