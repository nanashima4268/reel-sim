"""Subset the machine #2 LCD's display font to the characters its screens use.

Needs fonttools + brotli (pip install fonttools brotli) and the original TTF from
https://github.com/google/fonts (ofl/delagothicone/DelaGothicOne-Regular.ttf).
Usage: python3 tools/lcd-fonts.py <dir with the original TTF>
Writes public/fonts/lcd-dela.woff2. Re-run after adding new text to src/front/lcd/*.ts or the
end-screen names in src/machines/m2-final.ts; it fails if a character is missing from the font.
"""
import re, sys, pathlib
from fontTools import subset
from fontTools.ttLib import TTFont

src = pathlib.Path(sys.argv[1])
root = pathlib.Path(__file__).resolve().parent.parent
text = ''
files = sorted((root / 'src/front/lcd').glob('*.ts')) + [root / 'src/machines/m2-final.ts']
for p in files:
    for groups in re.findall(r"'([^'\n]*)'|`([^`]*)`|\"([^\"\n]*)\"", p.read_text()):
        text += ''.join(groups)
ascii_ = ''.join(chr(c) for c in range(0x20, 0x7f))
kana = ''.join(chr(c) for c in range(0x3041, 0x3097)) + ''.join(chr(c) for c in range(0x30a1, 0x30fb)) + 'ー〜・、。「」（）！？：／…'
cjk = ''.join(sorted({ch for ch in text if ord(ch) > 0x7f}))
chars = ascii_ + kana + cjk
ttf = next(src.glob('DelaGothicOne-Regular.ttf'))
cmap = TTFont(str(ttf)).getBestCmap()
missing = [ch for ch in cjk if ord(ch) not in cmap]
if missing:
    sys.exit('missing in the font: ' + ''.join(missing))
opts = subset.Options()
opts.flavor = 'woff2'
opts.layout_features = ['kern', 'palt', 'liga']
opts.name_IDs = ['*']
opts.notdef_outline = True
font = subset.load_font(str(ttf), opts)
s = subset.Subsetter(opts)
s.populate(text=chars)
s.subset(font)
dst = root / 'public' / 'fonts' / 'lcd-dela.woff2'
subset.save_font(font, str(dst), opts)
print(dst.name, dst.stat().st_size, 'bytes,', len(set(chars)), 'characters')
