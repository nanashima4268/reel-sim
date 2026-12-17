#!/bin/zsh
# Re-measures reel-sim's own pictures the same way the real machines were measured (2026-12-17).
# Usage: zsh tools/light-measure.sh [shot-name] [--query "..."]   (takes out/shot/<shot-name>/ with tools/shot.ts, default fid-a)
# The line coordinates are for the cabinets as of commit dbbe468; if a part moves, look at the grid made by
#   a crop of the picture with a grid
# and move the line onto the same part. Scales (px/mm at the measured plane, 1600x1000, fov 28):
#   deck view 0/-100/450 → 5.17 (stop pitch 52 mm = 269 px), reel view 0/0/600 → 3.28 (reel pitch 93 = 305 px),
#   tray view 0/-350/450 → 5.06 (from the camera distance).
set -e
NAME=${1:-fid-a}; shift 2>/dev/null || true; S=${0:A:h}
cd $S/..
node tools/shot.ts $NAME "$@" --size 1600x1000 --view focus,0/-100/450/0/-140/40,-120/-100/300/-150/-140/50,0/0/600/0/0/0,0/250/600/0/280/0,0/-350/450/0/-420/60,side >/dev/null
cd out/shot/$NAME
P(){ python3 -I $S/light-profile.py "$@"; }
for m in m1 m2; do echo "== $m deck front rim (chrome bands: look at rise/fall 10-90; real 0.4-0.5 mm sharp side, 2.9-3.2 mm soft side)"; P $m-0_-100_450_0_-140_40.png 800 240 800 340 --w 4 --pxmm 5.17 --print; done
echo "== m3 deck front rim"; P m3-0_-100_450_0_-140_40.png 800 240 800 340 --w 4 --pxmm 5.17
echo "== m1 lever ball across (body/peak, FWHM/diameter; ball is about 400 px wide)"; P m1--120_-100_300_-150_-140_50.png 590 435 1010 435 --w 2 --print
echo "== m1 stop button downwards from the centre (dark ring = gap/shadow width and depth)"; P m1-0_-100_450_0_-140_40.png 800 455 800 600 --w 3 --pxmm 5.17 --print
echo "== reel strip top→bottom (take values at 15/50/85 % of the window and the 10-90 rise at both ends)"
P m1-0_0_600_0_0_0.png 690 285 690 640 --w 3 --pxmm 3.28 --print | tail -1
P m2-0_0_600_0_0_0.png 690 300 690 660 --w 3 --pxmm 3.28 --print | tail -1
P m3-0_0_600_0_0_0.png 690 270 690 680 --w 3 --pxmm 3.28 --print | tail -1
echo "== dark separator between reels (glass reflection: real shows local streaks of +0.01-0.04)"
P m1-0_0_600_0_0_0.png 648 300 648 630 --w 2 --print | tail -1
echo "== m1 tray grille hole period (horizontal, vertical)"
P m1-0_-350_450_0_-420_60.png 20 230 480 230 --w 0 --pxmm 5.06 --period | tail -1
P m1-0_-350_450_0_-420_60.png 100 180 100 370 --w 0 --pxmm 5.06 --period | tail -1
