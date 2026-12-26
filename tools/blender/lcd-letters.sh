#!/bin/zsh
# Path-traces the sheet of the warnings' words and splinters (lcd_letters.py): zsh tools/blender/lcd-letters.sh <out.png> [scale 1] [samples] [crop]
cd "${0:A:h}/../.."
zmodload zsh/mathfunc; k=${2:-1}
zsh tools/blender/render.sh "$1" --parts lcd_letters --view=102.4/76.8/3000/102.4/76.8/0/2.9331 --size $(( int(2048 * k) ))x$(( int(1536 * k) )) --samples ${3:-32} ${4:+--crop} $4
