"""Draw the few characters of the machine #2 announcements as one picture (public/lcd/title-glyphs.webp).

    python3 tools/lcd-title-glyphs.py <font.ttf>      (needs Pillow)

The font is 玉ねぎ楷書「激」 by 玉点堂. Its terms allow pictures of some characters but not redistribution of the
font, so only this picture is committed, never the ttf (docs/research/presentation-fonts.md).
Keep CHARS, CELL, EM and COLS in step with src/front/lcd/announce.ts.
"""
import sys
from PIL import Image, ImageDraw, ImageFont

CHARS = '紅玉ラッシュ鉱脈探索発見！継続完走再掘削強共鳴+0123456789G'
CELL = 256  # px
EM = 192  # px of one em inside a cell; the rest is room for rims and shadows
COLS = 8
SS = 4

font = ImageFont.truetype(sys.argv[1], EM * SS)
rows = -(-len(CHARS) // COLS)
atlas = Image.new('L', (COLS * CELL, rows * CELL))
for i, ch in enumerate(CHARS):
    cell = Image.new('L', (CELL * SS, CELL * SS))
    x0, y0, x1, y1 = font.getbbox(ch)
    # centred on its ink, so that a turning letter turns about its middle; small kana keep their low seat
    dy = EM * SS * 0.14 if ch in 'ッュ' else 0
    ImageDraw.Draw(cell).text((CELL * SS / 2 - (x0 + x1) / 2, CELL * SS / 2 - (y0 + y1) / 2 + dy), ch, 255, font)
    atlas.paste(cell.resize((CELL, CELL), Image.LANCZOS), (i % COLS * CELL, i // COLS * CELL))
atlas.save('public/lcd/title-glyphs.webp', lossless=True)
