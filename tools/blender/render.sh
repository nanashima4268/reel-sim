#!/bin/zsh
# Path-traces parts of the machine (tools/blender/aurora.py). One at a time on this computer, with 6 of its 16 threads (THREADS=) and the lowest priority; the others wait.
#   zsh tools/blender/render.sh <out.png> [--parts board,frame] [--view full] [--size 800x1000] [--crop x0,y0,x1,y1] [--samples 32]
cd "${0:A:h}/../.."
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
nice -n 19 $APP -b --factory-startup -P tools/blender/aurora.py -- --threads ${THREADS:-6} "$@" 2>&1 | grep -E "Error|error|Warning: |Traceback|File \"|^AURORA|line [0-9]+" 
exit 0
