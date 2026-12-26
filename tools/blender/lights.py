"""The light every part is seen in: a bright hall of today (decision 0042). Stands in for hall.py while single parts are made."""
from kit import *

def build():
    w = bpy.data.worlds.new('hall'); bpy.context.scene.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.2, 0.21, 0.225, 1)
    w.lightgroup = 'hall'
    # long white lines in the ceiling along the aisle, 1.7 m over the machine's middle
    for z in (560, 1500): panel('line', (0, 1720, z), (0, 0, z), 5200, 110, 17, (1, 0.985, 0.96))
    # the island across the aisle: bright screens and lamps at eye height, a dark foot under them
    for i in range(-3, 4):
        x = i * 620
        panel('screen', (x, 60, 1990), (x, 0, 0), 300, 220, 2.2, [(0.5, 0.65, 1), (1, 0.62, 0.45), (0.8, 0.85, 1), (0.65, 0.5, 1)][i % 4])
        panel('sign', (x, 300, 1990), (x, 0, 0), 420, 70, 3, (1, 0.95, 0.9))
    with layer('hall'):
        dark = mat('island', Base_Color=(0.05, 0.05, 0.055, 1), Roughness=0.4)
        box('island', -2400, 2400, -1125, 420, 2010, 2100, dark, 0)
        box('floor', -2600, 2600, -1140, -1125, -300, 2600, mat('floor', Base_Color=(0.3, 0.29, 0.27, 1), Roughness=0.25), 0)
        # the player sits before the machine, a dark shape that every mirror shows
        o = box('player', -210, 210, -520, 120, 640, 860, mat('player', Base_Color=(0.03, 0.032, 0.04, 1), Roughness=0.8), 90)
        o.visible_camera = False
