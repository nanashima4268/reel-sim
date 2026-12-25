"""temporary: prints on moulding"""
from kit import *
import art
def build():
    g = bump(rough(mat('g', Base_Color=(0.016, 0.017, 0.019, 1)), 0.4, 0.58, 2), 26, 0.35, 0.006, 5); w = bump(rough(mat('w', Base_Color=(0.55, 0.56, 0.57, 1)), 0.4, 0.55, 2), 26, 0.3, 0.006, 5)
    box('a', -160, 160, -100, 20, -6, 0, g, 1.5); box('b', -160, 160, 22, 60, -6, 0, w, 1.5)
    P = lambda n, x, y, k='silk', r=0.0: art.put(n, x, y, 0.03, k, rot=r)
    P('warn-button', -60, 4); P('warn-touch', 30, 5); P('volume-label', 85, 8); P('light-label', 85, -2); P('lend-panel', 60, -20); P('drain-slide', 118, -14); P('warn-handle', 118, -28)
    P('sticker-notice', -110, -30, 'film', 0.012); P('plate-rating', -36, -26, 'metal', -0.004); P('sticker-serial', -34, -52, 'film', -0.02); P('sticker-seal', 0, -52, 'film', 0.03); P('sticker-check', 22, -45, 'film', 0.2); P('sticker-maker', 40, -44, 'metal'); P('sticker-lot', 66, -44, 'film', -0.03)
    P('warn-pinch', -140, 41, 'film', 0.015); P('warn-hot', -108, 41, 'film', -0.01); P('warn-shock', -70, 41, 'film', 0.008); P('warn-sensor', -22, 41, 'film', -0.012); P('lender-minor', 26, 41, 'film', 0.01); P('call-plate', 70, 41, 'film', -0.02); P('sticker-spec', 120, 15, 'paper', 0.01)
