"""Machine #2's music for normal play and the CZ, computed only (no recording goes in).

    python3 tools/synth/m2_music.py [name...]     out/m2/heard-*.mp3 (as heard on the machine) and out/m2/m2-*.wav

The mine: struck stone, iron and glass over a low hum, in the key of the o2-* and m2-* sounds (D). Normal play keeps to
D E F# A B so that it agrees with every effect; the CZ leaves the third out (D E G A B C), which keeps it open and tense.
Tempos are our own choice, not measured. Notes are MIDI numbers.
"""
import os
import sys

import numpy as np

import engine
from engine import ROOT, SR, T, TAU, filt, hz, saw
from measure import load
from ops import SETS, Clip, crystal, ease, fade, game, mech, mp3, reed, steel, stone, thump, tick, trim, write
import ops
from m3 import MUSIC_BUS, bass, loop, memo, play, rms, snare, tune

OUT = ROOT + '/out/m2/'
ops.OUT = OUT
crystal, steel, stone, thump, tick, reed = (memo(f) for f in (crystal, steel, stone, thump, tick, reed))


@memo
def pad(notes, d, top=900):
    """slow air under the tune: detuned saws, dark, fading in and out"""
    t = T(d)
    x = sum(saw(np.full(len(t), float(hz(n)) * 2 ** (c / 1200))) for n in notes for c in (-6, 5)) / len(notes)
    return filt(x, 90, top, 2) * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 0.7


@memo
def drip(seed):
    """a drop falling into water: a short note that bends upward"""
    f0 = 900 * 2 ** (np.random.default_rng(seed).uniform(-0.4, 0.5))
    t = T(0.16)
    return ease(np.sin(TAU * np.cumsum(f0 * (1 + 0.9 * (t / 0.16) ** 2)) / SR) * np.exp(-t / 0.035), 0.002)


def echo(c, at, x, g, gap, k=3, fall=0.45):
    for i in range(k + 1):
        c.add(at + i * gap, x, g * fall ** i)


def fresh():
    """waves start at random phases: begin their stream again, so a tune is the same whatever was made before it"""
    engine.R.bit_generator.state = np.random.default_rng(11).bit_generator.state
    for f in (pad, reed):
        f.cache_clear()


def normal_a():
    """lamps in the tunnel: 88, wide and quiet; glass notes with echoes over a hum, drops of water (24 bars, 65 s)"""
    fresh()
    q = 60 / 88
    ch = dict(D=(38, 50, 57, 62), B=(35, 47, 54, 62), G=(31, 50, 55, 59), A=(33, 52, 57, 59), E=(40, 52, 55, 59))
    roots = 'D D B B G G A A  D D B B E E A A  G G D D E E A A'.split()
    m1 = tune('74:1.5 78:.5 81:2 | -:2 78:1 76:1 | 74:1.5 71:.5 74:2 | -:4 | 74:1.5 78:.5 81:1 83:1 | 81:2 78:2 | 76:3 -:1 | -:4', 32)
    m2 = tune('74:1.5 78:.5 81:2 | -:2 83:1 81:1 | 78:1.5 76:.5 74:2 | -:4 | 71:1.5 74:.5 76:2 | -:1 78:1 76:1 74:1 | 76:3 -:1 | -:4', 32)
    m3 = tune('83:2 81:1 78:1 | 81:3 -:1 | 78:2 76:1 74:1 | 78:3 -:1 | 76:1.5 78:.5 81:2 | 83:1 81:1 78:1 76:1 | 76:4 | -:4', 32)

    def body(c):
        for bar, r in enumerate(roots):
            low, *tri = ch[r]
            o = bar * 4 * q
            if bar % 2 == 0:
                c.add(o, pad(tuple(tri), 8.6 * q), 0.22)
            c.add(o, bass(low + 12, q * 1.8), 0.34).add(o + 2.5 * q, bass(low + 12, q * 0.9), 0.2)
            c.add(o, thump(110, 52, 0.05, 0.22), 0.4)
            c.add(o + 2 * q, stone(50, 0.12, 3), 0.16).add(o + 3.5 * q, stone(57, 0.08, 4), 0.1)
            for k in range(8):
                n = (tri[0], tri[1], tri[2], tri[1])[k % 4] + 12
                c.add(o + k * q / 2, stone(n, 0.2, k % 3), 0.13 - 0.03 * (k % 2))
            if bar % 2:
                echo(c, o + (1.5 + bar % 3 * 0.5) * q, drip(bar % 5), 0.13, 0.75 * q, 2)
        for i, m in enumerate((m1, m2, m3)):
            for b, n, d in m:
                echo(c, (i * 32 + b) * q, crystal(n, 0.5 + 0.35 * d), 0.27, 0.75 * q, 3)
                c.add((i * 32 + b) * q, steel(n - 12, 0.3 + 0.2 * d, 2), 0.12)
    return rms(loop(body, 96, q))


def normal_b():
    """the ore cart: 112, wheels over the rail joints, a walking bass and a light tune on stone bars (32 bars, 69 s)"""
    fresh()
    q = 60 / 112
    ch = dict(D=(38, 57, 62, 66), B=(35, 54, 59, 62), G=(43, 55, 59, 62), A=(45, 57, 61, 64), E=(40, 55, 59, 64))
    roots = 'D D G A D D G A  B B G D E G A A  D D G A B G A D  G G D D E E A A'.split()
    a = '74:.5 76:.5 78:1 81:.5 78:.5 76:1 | 74:1 69:1 71:.5 74:.5 -:1 | 71:.5 74:.5 76:1 78:.5 76:.5 74:1 |'
    m1 = tune(a + '76:2 -:2 |' + a.replace('74:1 69:1', '83:1 81:1').replace('71:.5 74:.5 -:1', '78:.5 76:.5 -:1') + '73:.5 76:.5 81:1 -:2', 32)
    m2 = tune('78:1.5 81:.5 83:1 81:1 | 78:1 76:.5 74:.5 74:2 | 71:1 74:1 76:1 78:1 | 81:3 -:1 | 79:1.5 78:.5 76:1 74:1 | 71:1 74:1 76:2 | 73:.5 76:.5 78:.5 76:.5 81:2 | -:4', 32)
    m3 = tune(a + '76:2 -:2 | 78:.5 81:.5 83:1 81:.5 78:.5 76:1 | 74:1 76:1 78:.5 76:.5 74:1 | 76:.5 78:.5 81:.5 78:.5 76:2 | 74:3 -:1', 32)
    m4 = tune('83:3 81:1 | 78:2 76:2 | 81:3 78:1 | 74:3 -:1 | 76:2 79:2 | 83:2 81:1 78:1 | 76:4 | -:4', 32)

    def body(c):
        for bar, r in enumerate(roots):
            low, *tri = ch[r]
            o = bar * 4 * q
            low = low - 12 if low > 42 else low
            if bar % 2 == 0:
                c.add(o, pad(tuple(tri), 8.4 * q, 1200), 0.14)
            for k, n in ((0, low + 12), (1.5, low + 12), (2, low + 19), (3, low + 24), (3.5, low + 19)):
                c.add(o + k * q, bass(n, q * 0.48), 0.19)
            for k in (0, 2):
                c.add(o + k * q, thump(150, 58, 0.035, 0.14), 0.38)
                # two wheels over one joint
                c.add(o + (k + 1) * q, steel(74, 0.05, 1), 0.13).add(o + (k + 1.25) * q, steel(71, 0.05, 2), 0.09)
            for k in range(8):
                c.add(o + k * q / 2, tick(5000, 12000, 0.012, k), 0.10 if k % 2 else 0.05)
                if k % 2:
                    for n in tri[:2]:
                        c.add(o + k * q / 2, stone(n + 12, 0.08, k % 3), 0.10)
        for i, m in enumerate((m1, m2, m3, m4)):
            for b, n, d in m:
                t0 = (i * 32 + b) * q
                c.add(t0, stone(n, 0.26, 1), 0.34).add(t0, stone(n + 12, 0.1, 2), 0.1)
                if i % 2:
                    echo(c, t0, crystal(n, 0.3 + 0.3 * d), 0.22, 0.75 * q, 2)
                else:
                    c.add(t0, crystal(n, 0.25), 0.13)
    return rms(loop(body, 128, q))


def cz_a():
    """searching for the vein: 126, a clock of iron and a pulse that climbs, never settling (16 bars, 30 s)"""
    fresh()
    q = 60 / 126
    roots = (38, 38, 40, 40, 43, 43, 45, 45, 38, 38, 40, 40, 43, 45, 36, 45)
    m = tune('-:2 74:1 76:1 | 79:3 -:1 | -:2 76:1 79:1 | 81:3 -:1 | -:1 79:1 81:1 83:1 | 86:2 83:1 81:1 | 79:1 81:1 83:1 81:1 | 81:4 |'
             '86:1.5 83:.5 81:1 79:1 | 81:3 -:1 | 83:1.5 81:.5 79:1 76:1 | 79:3 -:1 | 79:1 81:1 83:1 86:1 | 88:2 86:1 83:1 | 84:2 83:1 79:1 | 81:4', 64)

    def body(c):
        for bar, r in enumerate(roots):
            o, late = bar * 4 * q, bar >= 8
            up = r + 12 if r < 48 else r
            c.add(o, pad((up, up + 7, up + 12), 4.3 * q, 1400), 0.16)
            for k in range(8):
                b = o + k * q / 2
                c.add(b, bass(r + (12 if k % 2 else 0), q * 0.42), 0.18)
                c.add(b, steel(86 if k % 2 == 0 else 81, 0.04, 1), 0.10)  # the clock
                if k % 4 == 0 or (late and k % 2 == 0):
                    c.add(b, thump(170, 55, 0.035, 0.15), 0.46)
                if k in (2, 6):
                    c.add(b, stone(57, 0.09, 5), 0.3).add(b, snare(k), 0.16 + 0.12 * late)
            for k in range(16):
                n = (up + 12 + (0, 7, 12, 14)[k % 4]) + (12 if late and k % 8 > 3 else 0)
                c.add(o + k * q / 4, reed(n, 0.07, 0.3, 2600), 0.055 + 0.02 * (k % 4 == 0))
        for b, n, d in m:
            echo(c, b * q, crystal(n, 0.3 + 0.3 * d), 0.27, 0.75 * q, 2)
            c.add(b * q, reed(n - 12, max(0.12, d * q * 0.7), 0.25, 4500), 0.10)
    return rms(loop(body, 64, q))


def cz_b():
    """digging: 142, pickaxe strikes on the beat, a driving low riff and a bold lead (16 bars, 27 s)"""
    fresh()
    q = 60 / 142
    roots = (38, 38, 36, 36, 38, 38, 43, 45, 38, 38, 36, 36, 43, 43, 45, 45)
    m = tune('74:1.5 76:.5 79:1 81:1 | 81:1 79:.5 76:.5 74:2 | 72:1.5 76:.5 79:1 76:1 | 79:3 -:1 | 74:1.5 76:.5 79:1 81:1 | 83:1 81:.5 79:.5 81:2 | 83:1 81:1 79:1 83:1 | 81:3 -:1 |'
             '86:1.5 83:.5 81:1 79:1 | 81:1 83:.5 81:.5 79:2 | 84:1.5 83:.5 79:1 76:1 | 79:3 -:1 | 83:1 86:1 83:1 79:1 | 83:1.5 86:.5 88:2 | 86:1 84:.5 83:.5 81:1 79:1 | 81:3 -:1', 64)

    def body(c):
        for bar, r in enumerate(roots):
            o = bar * 4 * q
            up = r + 12
            for k in range(8):
                b = o + k * q / 2
                step = (0, 0, 12, 0, 0, 10 if r == 38 else 12, 7, 12)[k]
                c.add(b, bass(r + step, q * 0.42), 0.16)
                c.add(b, reed(up + step, 0.1, 0.45, 1500), 0.13)
                if k in (0, 3, 4):
                    c.add(b, thump(190, 55, 0.03, 0.15), 0.5)
                if k in (2, 6):
                    c.add(b, snare(k), 0.32)
                    c.add(b, steel(81, 0.14, 3), 0.2).add(b, stone(62, 0.07, 4), 0.25)  # the pick
                c.add(b, tick(5500, 13000, 0.012, k), 0.10 if k % 2 else 0.06)
            if bar % 8 == 7:
                for k in range(6):
                    c.add(o + (2.5 + k / 4) * q, stone(50 + 2 * k, 0.1, k), 0.3 + 0.04 * k)
            for n in (up + 12, up + 19):
                for k in (0, 1.5, 3):
                    c.add(o + k * q, reed(n, 0.12, 0.4, 3000), 0.05)
        for b, n, d in m:
            c.add(b * q, reed(n, max(0.12, d * q * 0.75), 0.25, 5500), 0.17)
            c.add(b * q, crystal(n, 0.25 + 0.2 * d), 0.2).add(b * q, steel(n - 12, 0.2, 1), 0.12)
    return rms(loop(body, 64, q))


ALL = dict(normal_a=normal_a, normal_b=normal_b, cz_a=cz_a, cz_b=cz_b)


def heard(y, name):
    """as on the machine: (the CZ call first,) the music at its own level, with games played over it, one round and a bit"""
    call = load(f'{ROOT}/public/sounds/m2-cz.mp3') if name.startswith('cz') else np.zeros(0)
    at = len(call) / SR
    x = np.tile(y, 2)[:len(y) + 6 * SR] * 10 ** (MUSIC_BUS / 20)
    x[:SR // 2] *= np.linspace(0, 1, SR // 2)
    x[-2 * SR:] *= np.linspace(1, 0, 2 * SR)
    c = Clip(at + len(x) / SR).add(at, x)
    if at:
        c.add(0, call)
    o = {k: trim(v) if k != 'pay' else v for k, v in SETS['m2']().items()}
    e, m = at + 6, mech()
    for i in range(3):
        e = game(c, e + 0.4, o, m, 'm2', i)
    return c.y


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for k in sys.argv[1:] or ALL:
        y = ALL[k]()
        write(f'm2-{k}', y)
        h = heard(y, k)
        write(f'heard-{k}', h)
        mp3(f'heard-{k}', f'{OUT}heard-{k}.mp3', '-b:a', '160k')
        sp, f = np.abs(np.fft.rfft(y)) ** 2, np.fft.rfftfreq(len(y), 1 / SR)
        print(k, f'{len(y) / SR:.1f}s peak {np.abs(y).max():.2f} heard {np.abs(h).max():.2f} low/mid/high', [round(100 * sp[(f >= lo) & (f < hi)].sum() / sp.sum()) for lo, hi in ((0, 250), (250, 2500), (2500, 20000))],
              'parts', [round(float(10 * np.log10((s ** 2).mean())), 1) for s in np.array_split(y, 8)], f'join {abs(y[0] - y[-1]):.3f} of {np.quantile(np.abs(np.diff(y)), .999):.3f}')
