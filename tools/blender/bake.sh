#!/bin/zsh
# Photographs machine p1 for the game (tools/blender/bake.py), then makes the files the game loads (tools/blender/bake_pack.py).
#   zsh tools/blender/bake.sh [--parts board,works,frame,deck,hall] [--quality quick|draft|final] [--out out/bake/p1]
#       [--stages shape,shots,rooms] [--cams front,l1] [--shots base,front] [--samples 16] [--scale 0.5] [--fresh] [--view x/y/z/tx/ty/tz/fov/w/h/samples]
# What was taken already is kept, so a run that was stopped goes on where it was; --fresh begins anew.
#   zsh tools/blender/bake.sh --pack [--out out/bake/p1] [--to public/photo/p1]     the files for the game, from what was taken
#   zsh tools/blender/bake.sh --stages shape --find x/y/z     which objects have a corner there
# --quality draft and final go to GitHub's computers, a camera each (cloud.ts); HERE=1: here all the same.
# As render.sh it takes this computer's one place for a render.
cd "${0:A:h}/../.."
[[ -f out/blend/data.json ]] || node tools/blender/data.ts
APP=${BLENDER:-"/Applications/Blender 4.5.app/Contents/MacOS/Blender"}
if [[ $1 == --pack ]]; then exec "${APP:h:h}/Resources/4.5/python/bin/python3.11" tools/blender/bake_pack.py "$@"; fi
[[ -z $HERE && " $* " == *" --quality "(draft|final)" "* && " $* " != *" --view "* && " $* " != *" --save "* ]] && exec node tools/blender/cloud.ts bake "$@"
# the shapes alone are worked out by one thread and take no place
[[ " $* " == *" --stages shape "* ]] && slot=none || slot=
while [[ -z $slot ]]; do
  for i in 1; do
    d=/tmp/aurora-render-$i
    if mkdir $d 2>/dev/null; then slot=$d; break; fi
    p=$(cat $d/pid 2>/dev/null); [[ -n $p ]] && ! kill -0 $p 2>/dev/null && rm -rf $d
  done
  [[ -z $slot ]] && sleep 1
done
if [[ $slot != none ]]; then echo $$ > $slot/pid; trap "rm -rf $slot" EXIT INT TERM; fi
nice -n 19 $APP -b --factory-startup -P tools/blender/bake.py -- --threads ${THREADS:-6} "$@" 2>&1 | grep --line-buffered -E "Error|error|Traceback|File \"|^AURORA|^    "
exit 0
