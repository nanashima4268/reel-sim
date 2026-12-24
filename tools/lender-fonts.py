"""Subset BIZ UDPGothic to what the lending unit's panel and prints say.

Usage: uv run --no-project --with fonttools --with brotli python tools/lender-fonts.py <dir with BIZUDPGothic-*.ttf>
Originals: https://github.com/google/fonts/tree/main/ofl/bizudpgothic (SIL OFL 1.1, public/type/bizudpgothic.txt).
Writes public/fonts/lend-400.woff2 and lend-700.woff2, and the characters in them to tools/lender-chars.txt, which
test/lender-screen.test.ts holds against the texts. Re-run after changing a text in src/front/lender-screen.ts or hall-lender.ts.
"""
import pathlib
import re
import sys

from fontTools import subset

root = pathlib.Path(__file__).resolve().parent.parent
text = ''.join(chr(c) for c in range(0x20, 0x7F))
for f in ['src/front/lender-screen.ts', 'src/front/hall-lender.ts']:
    for groups in re.findall(r"'([^'\n]*)'|`([^`]*)`", (root / f).read_text()):
        text += ''.join(groups)
chars = ''.join(sorted(set(text) - set('\n')))
for weight, name in ((400, 'Regular'), (700, 'Bold')):
    o = subset.Options()
    o.flavor = 'woff2'
    o.name_IDs = ['*']
    o.notdef_outline = True
    font = subset.load_font(str(pathlib.Path(sys.argv[1]) / f'BIZUDPGothic-{name}.ttf'), o)
    missing = sorted({c for c in chars if ord(c) not in font.getBestCmap()})
    if missing:
        sys.exit(f'{name}: no glyph for {"".join(missing)}')
    s = subset.Subsetter(o)
    s.populate(text=chars)
    s.subset(font)
    out = root / 'public' / 'fonts' / f'lend-{weight}.woff2'
    subset.save_font(font, str(out), o)
    print(out.name, out.stat().st_size, 'bytes', len(chars), 'characters')
(root / 'tools' / 'lender-chars.txt').write_text(chars + '\n')
