#!/bin/zsh
# Path-traces the sheet of the reaches' words (lcd_reach_letters.py): zsh tools/blender/lcd-reach-letters.sh <out.png> [scale 1] [samples]
cd "${0:A:h}/../.."
zmodload zsh/mathfunc; k=${2:-1}
zsh tools/blender/render.sh "$1" --parts lcd_reach_letters --view=102.4/89.6/3000/102.4/89.6/0/3.4217 --size $(( int(2048 * k) ))x$(( int(1792 * k) )) --samples ${3:-32}
