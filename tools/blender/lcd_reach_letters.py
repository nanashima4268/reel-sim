"""
The great words of the reaches (decision 0046): titles, shouts and calls, built like the warnings' (lcd_letters.py) after the
outlines of art/source/reach-letters.json. One sheet, 1 unit = 100 pixels; reach_pack.py cuts it into one picture a word.
Run: zsh tools/blender/lcd-reach-letters.sh <out.png> [scale] [samples]
"""
import json, os
import lcd_letters as L
L.WORDS = json.load(open(L.ROOT + '/tools/blender/art/source/reach-letters.json'))
L.W, L.H = 20.48, 17.92
# name: left, top, width. reach_pack.py reads it too
L.LAY = json.load(open(L.ROOT + '/tools/blender/art/source/reach-letters-sheet.json'))
L.splinters = lambda m: None
build = L.build
