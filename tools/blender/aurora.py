"""
Puts machine p1 together from its parts and takes its picture. Run through render.sh, which names the options.
A part is a file here with build(); it reads the shared sizes from kit.DATA. --view is a name below or x/y/z/tx/ty/tz[/fov]
in the machine's millimetres, as in tools/shot.ts. --only base,front leaves the other layers out.
"""
import argparse, importlib, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import lights

VIEWS = {'full': (0, 122, 1690, 0, -80, 0, 28), 'focus': (0, 50, 1200, 0, -80, 0, 28), 'aim': (0, 95, 800, 0, 0, 0, 28), 'left': (-900, 150, 1300, 0, -80, 0, 28), 'right': (900, 150, 1300, 0, -80, 0, 28), 'above': (0, 1000, 1300, 0, -80, 0, 28)}
a = argparse.ArgumentParser(); a.add_argument('out'); a.add_argument('--parts', default='board,frame,deck'); a.add_argument('--view', default='full'); a.add_argument('--size', default='750x1000')
a.add_argument('--crop'); a.add_argument('--samples', type=int, default=32); a.add_argument('--only', default='base,front,move,hall'); a.add_argument('--off', default=''); a.add_argument('--exposure', type=float, default=0); a.add_argument('--threads', type=int, default=7); a.add_argument('--save')
o = a.parse_args(sys.argv[sys.argv.index('--') + 1:])

t0 = time.time(); clean(); s = bpy.context.scene
for g in GROUPS: s.view_layers[0].lightgroups.add(name=g)
names = [p for p in o.parts.split(',') if p]
if 'hall' not in names: lights.build()
for p in names:
    if os.path.exists(f'{os.path.dirname(os.path.abspath(__file__))}/{p}.py'):
        random.seed(p); importlib.import_module(p).build()
    else: print('AURORA no such part yet:', p)
shown = o.only.split(',')
for ob in bpy.data.objects:
    if ob.type == 'LIGHT' or ob.get('layer') == 'hall': continue
    if ob.get('layer', 'base') not in shown: ob.hide_render = True
for ob in bpy.data.objects:
    if ob.lightgroup and ob.lightgroup in o.off.split(','): ob.hide_render = True
w, h = map(int, o.size.split('x'))
v = VIEWS.get(o.view) or tuple(map(float, o.view.split('/')))
camera(v[:3], v[3:6], v[6] if len(v) > 6 else 28, w, h)
if o.crop:
    x0, y0, x1, y1 = map(float, o.crop.split(',')); r = s.render; r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0, x1, 1 - y1, 1 - y0  # shares of the picture from its upper left corner
if o.save: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(o.save))
s.render.engine = 'CYCLES'; c = s.cycles; c.samples = o.samples; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.06 if o.samples <= 64 else 0.02
c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
c.max_bounces = 12; c.diffuse_bounces = 3; c.glossy_bounces = 5; c.transmission_bounces = 12; c.transparent_max_bounces = 16; c.sample_clamp_indirect = 8; c.blur_glossy = 0.4
c.caustics_reflective = c.caustics_refractive = False
s.render.threads_mode = 'FIXED'; s.render.threads = o.threads
# the light itself, then as the game shows it
s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_depth = '16'; s.render.filepath = os.path.abspath(o.out) + '.exr'
t1 = time.time(); bpy.ops.render.render(write_still=True)
import tone; tone.develop(s.render.filepath, os.path.abspath(o.out), 2 * math.dist(v[:3], v[3:6]) * math.tan(math.radians(v[6] if len(v) > 6 else 28) / 2) / h, o.exposure)
print(f'AURORA {o.out} objects {len(bpy.data.objects)} build {t1 - t0:.1f}s render {time.time() - t1:.1f}s')
# notes from the lead to everyone who renders
print('AURORA note: camera() keeps y up since 18:02, views from above are the right way round; painted board art is in art/source; the user chose title-a')
print('AURORA note: since 01:50 on 12-26 pictures have a new curve (tone.py, the same as in the game): deeper blacks, full colour, a little glow round lamps. Compare only pictures taken since')
print('AURORA note: frame.py pane() lets the light of the hall through to the board since 21:39 (Fresnel behind a single sheet), the board is brighter than before')
print('AURORA note: to the board: next to a photograph the print still looks drawn (dark outlines round every shape) and the brass nails hardly show')
