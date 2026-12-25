#!/bin/zsh
# Path-traces the LCD's ship for places of src/front/pachi/lcd/places.json, all in one turn of render.sh's queue:
#   zsh tools/blender/lcd.sh <out.png> <places, such as 0,1,2,3> [height of the whole screen] [samples]
# The first place goes to <out.png>, the others beside it with their number.
cd "${0:A:h}/../.."
export LCD_PLACES=$2
eval "$(python3 - "${2%%,*}" "${3:-764}" <<'PY'
import json, sys
i, h = int(sys.argv[1]), int(sys.argv[2]); p = json.load(open('src/front/pachi/lcd/places.json'))[i]
print("view=" + '/'.join(str(round(v * 10, 3)) for v in p['eye'] + p['to']) + f"/{p['fov']}")
print(f"size={round(h * 1040 / 764)}x{h}"); print("crop=" + ','.join(map(str, p['crop'])))
PY
)"
zsh tools/blender/render.sh "$1" --parts lcd_ship --view="$view" --size $size --crop $crop --samples ${4:-32}
