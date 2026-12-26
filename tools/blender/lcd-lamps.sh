#!/bin/zsh
# Path-traces the sheet of lanterns (lcd_lamps.py): LAMPS=off|on zsh tools/blender/lcd-lamps.sh <out.png> [scale 1] [samples] [crop]
cd "${0:A:h}/../.."
zmodload zsh/mathfunc; k=${2:-1}
zsh tools/blender/render.sh "$1" --parts lcd_lamps --view=102.4/25.6/3000/102.4/25.6/0/0.9778 --size $(( int(2048 * k) ))x$(( int(512 * k) )) --samples ${3:-32} ${4:+--crop} $4
