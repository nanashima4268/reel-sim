"""Subset the data counter's fonts to the characters its screens use.

Needs fonttools + brotli (pip install fonttools brotli) and the original TTFs from
https://github.com/google/fonts (ofl/mplusrounded1c, ofl/bizudpgothic, ofl/barlowcondensed).
Usage: python3 tools/counter-fonts.py <dir with the original TTFs>
Writes public/fonts/ctr-*.woff2. Re-run after adding new text to src/front/counter*.ts.
"""
import re, sys, pathlib
from fontTools import subset

src = pathlib.Path(sys.argv[1])
root = pathlib.Path(__file__).resolve().parent.parent
text = ''
for f in ['src/front/counter-lcd.ts', 'src/front/counter.ts', 'src/front/counter-data.ts', 'src/front/main.ts']:
    p = root / f
    if p.exists():
        # every character inside a string literal
        for groups in re.findall(r"'([^'\n]*)'|`([^`]*)`|\"([^\"\n]*)\"", p.read_text()):
            text += ''.join(groups)
ascii_ = ''.join(chr(c) for c in range(0x20, 0x7f))
kana = ''.join(chr(c) for c in range(0x3041, 0x3097)) + ''.join(chr(c) for c in range(0x30a1, 0x30fb)) + 'ー〜・、。「」（）！？：／'
cjk = ''.join(sorted({ch for ch in text if ord(ch) > 0x7f}))
jp = ascii_ + kana + cjk
jobs = [
    ('MPLUSRounded1c-Black.ttf', 'ctr-round-black.woff2', jp),
    ('BIZUDPGothic-Bold.ttf', 'ctr-gothic-bold.woff2', jp),
    ('BIZUDPGothic-Regular.ttf', 'ctr-gothic-regular.woff2', jp),
    ('BarlowCondensed-ExtraBoldItalic.ttf', 'ctr-italic-xbold.woff2', ascii_),
]
for name, out, chars in jobs:
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['kern', 'palt', 'liga']
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    font = subset.load_font(str(next(src.glob('*' + name))), opts)
    s = subset.Subsetter(opts)
    s.populate(text=chars)
    s.subset(font)
    dst = root / 'public' / 'fonts' / out
    subset.save_font(font, str(dst), opts)
    cmap = font.getBestCmap()
    missing = sorted({c for c in chars if not c.isspace() and ord(c) not in cmap})
    print(out, dst.stat().st_size, 'bytes', len(set(chars)), 'chars')
    if out != 'ctr-italic-xbold.woff2' and missing:
        sys.exit(f'{out}: the original font has no glyph for {"".join(missing)}')
