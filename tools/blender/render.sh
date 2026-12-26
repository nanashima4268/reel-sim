#!/bin/zsh
# Path-traces parts of the machine (tools/blender/aurora.py). Small pictures are taken here, one at a time, with 6 of the 16
# threads (THREADS=) and the lowest priority; the others wait. Large ones go to GitHub's computers (cloud.ts). HERE=1: here all the same.
#   zsh tools/blender/render.sh <out.png> [--parts board,frame] [--view full] [--size 800x1000] [--crop x0,y0,x1,y1] [--samples 32]
cd "${0:A:h}/../.."
if [[ -z $HERE && " $* " != *" --save "* ]]; then
  size=750x1000 samples=32 part=1; for ((i = 1; i <= $#; i++)); do
    k=${@[i]%%=*} v=${@[i]#*=}; [[ $k == ${@[i]} ]] && v=${@[i+1]}
    case $k in --size) size=$v;; --samples) samples=$v;; --crop) c=(${(s:,:)v}); part=$(( (c[3] - c[1]) * (c[4] - c[2]) ));; esac
  done
  (( ${size%x*} * ${size#*x} * samples * part > 12e6 )) && exec node tools/blender/cloud.ts "$@"
fi
[[ -f out/blend/data.json ]] || node tools/blender/data.ts
APP=${BLENDER:-"/Applications/Blender 4.5.app/Contents/MacOS/Blender"}
slot=
while [[ -z $slot ]]; do
  for i in 1; do
    d=/tmp/aurora-render-$i
    if mkdir $d 2>/dev/null; then slot=$d; break; fi
    # left behind by one that was stopped
    p=$(cat $d/pid 2>/dev/null); [[ -n $p ]] && ! kill -0 $p 2>/dev/null && rm -rf $d
  done
  [[ -z $slot ]] && sleep 1
done
echo $$ > $slot/pid
trap "rm -rf $slot" EXIT INT TERM
nice -n 19 $APP -noaudio -b --factory-startup -P tools/blender/aurora.py -- --threads ${THREADS:-6} "$@" 2>&1 | grep -E "Error|error|Warning: |Traceback|File \"|^AURORA|line [0-9]+" 
exit 0
