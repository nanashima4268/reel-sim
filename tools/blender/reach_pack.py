"""
Makes the LCD's pictures for the reaches (decision 0046) out of what the painter gave, and writes down where each lies on its paper:
  python3 tools/blender/reach_pack.py [names, as act/name]
Painted pictures: art/source/reach/<act>/<name>.webp, 1128 pixels = the height of the screen at size 1. They are stored without
their clear edges, at `KEEP` of their size (more for what is seen close), as public/lcd/reach-<act>-<name>.webp.
  python3 tools/blender/reach_pack.py --words <sheet.png>    the sheet of the reaches' words (lcd-reach-letters.sh)
  python3 tools/blender/reach_pack.py --take <act> <directory with the painter's PNGs> [names]    keeps them as sources first
"""
import json, os, sys
import numpy as np
from PIL import Image
from lcd_pack import bleed
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = HERE + '/art/source/reach'; OUT = os.path.abspath(HERE + '/../../public/lcd'); TABLE = os.path.abspath(HERE + '/../../src/front/pachi/lcd/reach-prints.json')
KEEP = 0.72
SIZE = {'common/pilot-look': 0.5, 'common/horizon': 0.6, 'common/block': 0.6, 'common/scope': 0.6, 'last/sky': 0.6}
QUALITY = {'last/sky': 78}

def take(act, d, names):
    os.makedirs(f'{SRC}/{act}', exist_ok=True)
    for f in sorted(os.listdir(d)):
        n, e = os.path.splitext(f)
        if e != '.png' or (names and n not in names): continue
        im = Image.open(f'{d}/{f}'); clear = im.mode == 'RGBA' and np.asarray(im)[..., 3].min() < 250
        im = im.convert('RGBA' if clear else 'RGB'); im.save(f'{SRC}/{act}/{n}.webp', quality=90, method=6, alpha_quality=95); print('took', act, n, im.size, 'cut-out' if clear else 'plate', os.path.getsize(f'{SRC}/{act}/{n}.webp') // 1024, 'KB')

def pack(want):
    table = json.load(open(TABLE)) if os.path.exists(TABLE) else {}; total = 0; os.makedirs(SRC, exist_ok=True)
    for act in sorted(os.listdir(SRC)):
        if not os.path.isdir(f'{SRC}/{act}'): continue
        for f in sorted(os.listdir(f'{SRC}/{act}')):
            n = f'{act}/{f[:-5]}'; out = f'{OUT}/reach-{act}-{f[:-5]}.webp'
            if not f.endswith('.webp'): continue
            if want and n not in want: total += os.path.getsize(out) if os.path.exists(out) else 0; continue
            im = Image.open(f'{SRC}/{act}/{f}'); paper = list(im.size); part = [0, 0, *im.size]
            if im.mode == 'RGBA':
                a = np.asarray(im)[..., 3] > 6; ys, xs = np.where(a.any(1))[0], np.where(a.any(0))[0]
                part = [max(0, int(xs[0]) - 3), max(0, int(ys[0]) - 3)]; part += [min(im.width, int(xs[-1]) + 4) - part[0], min(im.height, int(ys[-1]) + 4) - part[1]]
                im = bleed(im.crop((part[0], part[1], part[0] + part[2], part[1] + part[3])))
            k = SIZE.get(n, KEEP); im = im.resize((max(8, round(part[2] * k)), max(8, round(part[3] * k))), Image.LANCZOS)
            im.save(out, quality=QUALITY.get(n, 84), method=6, alpha_quality=90); table[n] = {'paper': paper, 'part': part}; total += os.path.getsize(out)
            print(n, 'paper', paper, 'stored', im.size, os.path.getsize(out) // 1024, 'KB')
    json.dump(dict(sorted(table.items())), open(TABLE, 'w'), separators=(',', ':')); print('all', total // 1024, 'KB')
def words(sheet):
    """one picture a word, out of the sheet of lcd_reach_letters.py"""
    table = json.load(open(TABLE)); im = Image.open(sheet).convert('RGBA'); k = im.width / 20.48
    lay, size = json.load(open(HERE + '/art/source/reach-letters-sheet.json')), json.load(open(HERE + '/art/source/reach-letters.json'))
    for n, (left, top, wide) in lay.items():
        high = wide * size[n]['size'][1] / size[n]['size'][0]; b = [round(v * k) for v in (left - 0.12, top - 0.1, left + wide + 0.12, top + high + 0.1)]; c = im.crop((max(0, b[0]), max(0, b[1]), min(im.width, b[2]), min(im.height, b[3])))
        a = np.asarray(c)[..., 3] > 6; ys, xs = np.where(a.any(1))[0], np.where(a.any(0))[0]; part = [int(xs[0]), int(ys[0]), int(xs[-1] - xs[0]) + 1, int(ys[-1] - ys[0]) + 1]
        out = f'{OUT}/reach-words-{n}.webp'; bleed(c.crop((part[0], part[1], part[0] + part[2], part[1] + part[3]))).save(out, quality=86, method=6, alpha_quality=92); table[f'words/{n}'] = {'paper': list(c.size), 'part': part}; print('words', n, c.size, os.path.getsize(out) // 1024, 'KB')
    json.dump(dict(sorted(table.items())), open(TABLE, 'w'), separators=(',', ':'))
if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] == '--words': words(a[1]); sys.exit()
    if a and a[0] == '--take': take(a[1], a[2], a[3:]); pack([f'{a[1]}/{n}' for n in a[3:]] or [f'{a[1]}/{f[:-4]}' for f in os.listdir(a[2]) if f.endswith('.png')])
    else: pack(a)
