"""The outlines of machine p1's name, for the solid letters on its frame (src/front/pachi/title.ts).
Usage: uv run --no-project --with fonttools python tools/pachi-title.py <BIZUDPGothic-Bold.ttf>
"""
import json, pathlib, sys
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

font = TTFont(sys.argv[1])
glyphs, cmap, em = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm
r = lambda p: [round(1000 * v / em) for v in p]
out = {}
for ch in '極光航路':
    pen = DecomposingRecordingPen(glyphs)
    glyphs[cmap[ord(ch)]].draw(pen)
    path = []
    for op, pts in pen.value:
        if op == 'moveTo': path.append(['M', *r(pts[0])])
        elif op == 'lineTo': path.append(['L', *r(pts[0])])
        elif op == 'qCurveTo':
            # implied points between the off-curve ones
            for i, c in enumerate(pts[:-1]):
                end = pts[-1] if i == len(pts) - 2 else [(a + b) / 2 for a, b in zip(c, pts[i + 1])]
                path.append(['Q', *r(c), *r(end)])
        elif op == 'curveTo': path.append(['C', *(v for p in pts for v in r(p))])
    out[ch] = ' '.join(str(v) for step in path for v in step)
body = '\n'.join(f"  {json.dumps(v)}, // {k}" for k, v in out.items())
pathlib.Path('src/front/pachi/title.ts').write_text(f"""/** Made by tools/pachi-title.py from BIZ UDPGothic Bold (SIL OFL 1.1, public/type/bizudpgothic.txt). 1000 to the em, y up. */
export const TITLE = [
{body}
];
""")
