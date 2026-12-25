#!/bin/zsh
# Path-traces the sheet of the LCD's ornaments (lcd_parts.py): zsh tools/blender/lcd-parts.sh <out.png> [scale 1] [samples] [crop]
cd "${0:A:h}/../.."
zmodload zsh/mathfunc; k=${2:-1}
zsh tools/blender/render.sh "$1" --parts lcd_parts --view=102.4/51.2/3000/102.4/51.2/0/1.9555 --size $(( int(2048 * k) ))x$(( int(1024 * k) )) --samples ${3:-32} ${4:+--crop} $4
