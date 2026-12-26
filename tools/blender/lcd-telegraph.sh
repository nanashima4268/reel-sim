#!/bin/zsh
# Path-traces the engine telegraph's sheet, or the engine room behind it (lcd_telegraph.py):
#   zsh tools/blender/lcd-telegraph.sh sheet|room <out.png> [scale 1] [samples]
cd "${0:A:h}/../.."
zmodload zsh/mathfunc; k=${3:-1}
export TELE=$1
if [[ $1 == room ]]; then zsh tools/blender/render.sh "$2" --parts lcd_telegraph --view=0/8/110/0/4/-20/34 --size $(( int(1040 * k) ))x$(( int(764 * k) )) --samples ${4:-32}
else zsh tools/blender/render.sh "$2" --parts lcd_telegraph --view=102.4/51.2/3000/102.4/51.2/0/1.9555 --size $(( int(2048 * k) ))x$(( int(1024 * k) )) --samples ${4:-32}; fi
