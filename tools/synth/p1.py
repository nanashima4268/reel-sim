"""Pachinko machine #1 (the ship in the ice): its electronic sounds and the music of normal play.

    python3 tools/synth/orch.py fetch    once: the recorded notes the music is played with
    python3 tools/synth/p1.py            out/p1/*.wav, public/sounds/p1-*.mp3 and music/p1-normal.mp3
    python3 tools/synth/p1.py sounds     the effects only (computed, no recordings)
    python3 tools/synth/p1.py normal     the music only

The frame follows machines measured from their line output (docs/research/pachinko-ball-sound.md): the music of normal play
runs on through the draws at 120 a minute, most of it between 400 and 3500 Hz; the figures come to rest with a bright chime
of about 0.4 s and air after it, 6 dB over the music. The tune, its setting and the effects are our own; the orchestra is
played by orch.py from VSCO 2 Community Edition (CC0). Tunes and effects keep to D E G A B, so that an effect agrees with
whatever chord it falls on. Notes are MIDI numbers, times seconds; in the music, places are beats.
"""
import os
import sys

import numpy as np

from engine import ROOT, SR, T, TAU, filt, hz
from m2_music import save
from m3 import tune
from orch import Hall, Tempo
from ops import Clip, bell, crystal, ease, level, mp3, rnd, thump, trim
import ops

OUT = ROOT + '/out/p1/'
ops.OUT = OUT


CH = dict(G=(43, 55, 59, 62, 67), D=(38, 57, 62, 66, 69), Em=(40, 55, 59, 64, 67), C=(36, 55, 60, 64, 67), Bm=(35, 54, 59, 62, 66), Am=(45, 57, 60, 64, 69))


# share of the energy in six wide bands: between the three machines measured, whose sound comes from small speakers
EDGES = (30, 150, 400, 1200, 3500, 6000, 14000)
SHARE = (0.12, 0.12, 0.37, 0.31, 0.05, 0.03)


def balance(y, dbfs, most):
    """broad tone balance toward SHARE, then the loudness of the other tracks"""
    f = np.fft.rfftfreq(y.shape[1], 1 / SR) + 0.1
    X = np.fft.rfft(y)
    P = (np.abs(X) ** 2).sum(0)
    mid = np.log([np.sqrt(a * b) for a, b in zip(EDGES, EDGES[1:])])
    G = np.zeros(6)
    for _ in range(6):
        q = np.array([(P * 10 ** (np.interp(np.log(f), mid, G) / 10))[(f >= a) & (f < b)].sum() for a, b in zip(EDGES, EDGES[1:])])
        G = np.clip(G + 10 * np.log10(np.array(SHARE) / (q / q.sum())), -most, most)
    y = np.fft.irfft(X * 10 ** (np.interp(np.log(f), mid, G) / 20), y.shape[1])
    y *= 10 ** (dbfs / 20) / np.sqrt((y ** 2).mean())
    c = 10 ** (-1 / 20)
    return np.tanh(y / c) * c


# ---------------------------------------------------------------- music: normal play, 40 bars at 120 (80 s)
# the tune of the voyage, 40 bars: a quiet start, the horns, the whole band, the strings alone, the height of it
VOYAGE = ('Em C G D Em C Am D  G D Em C G C Am D  G D Em C G C D G  Em C G D Em C Am D  C D Bm Em C D G D').split()
CALL = tune('-:4 | -:4 | -:2 74:1 71:1 | 69:4 | -:4 | -:2 67:1 71:1 | 76:3 74:1 | 69:4', 32)
HORNS = tune('67:1.5 71:.5 74:2 | 74:.75 71:.25 69:2 62:1 | 71:1.5 69:.5 67:1 64:1 | 67:3 62:1 | 67:1.5 71:.5 74:1.5 76:.5 | 79:2 76:1 74:1 | 76:1.5 74:.5 71:1 69:1 | 69:2.5 -:.5 62:.5 64:.5', 32)
FULL = tune('67:1.5 71:.5 74:2 | 74:.75 71:.25 69:2 62:1 | 71:1.5 69:.5 67:1 64:1 | 67:3 62:1 | 67:1.5 71:.5 74:1.5 76:.5 | 79:2 76:1 74:1 | 81:1.5 79:.5 76:1 74:1 | 79:3 -:1', 32)
SONG = tune('71:2 76:2 | 79:1.5 76:.5 74:1 76:1 | 74:3 71:1 | 69:3 71:1 | 71:2 76:2 | 79:1.5 81:.5 83:2 | 81:1.5 79:.5 76:1 79:1 | 81:4', 32)
HEIGHT = tune('83:1.5 81:.5 79:2 | 81:1.5 79:.5 74:2 | 83:1.5 81:.5 79:1 74:1 | 76:3 74:1 | 76:1 79:1 83:1 86:1 | 86:2 81:1 83:1 | 79:3 74:1 | 74:2 -:2', 32)
# moving lines under it, a third or a sixth away
UNDER = tune('59:2 62:2 | 62:2 57:2 | 59:2 64:2 | 60:2 64:2 | 62:2 59:2 | 60:2 64:2 | 60:2 57:2 | 57:2 54:2', 32)
LOWSONG = tune('55:2 59:2 | 60:3 59:1 | 59:2 55:2 | 54:3 57:1 | 55:2 59:2 | 60:2 64:2 | 60:3 64:1 | 62:4', 32)


# how loud the band plays, by beat (0 a whisper, 1 all it has): it grows into every new section instead of stepping
FORCE = ((0, .38), (12, .42), (20, .45), (27, .50), (31.9, .62), (32, .54), (44, .56), (52, .62), (56, .56), (63.9, .80), (64, .74), (80, .78), (88, .84), (92, .70),
         (96, .48), (108, .54), (116, .60), (122, .62), (127.9, .92), (128, .88), (144, .93), (150, 1.0), (153, .84), (156, .62), (160, .38))


def orchestra(h):
    """strings that row, horns that call. Who plays, and how, changes from section to section; the strength follows FORCE."""
    force = lambda b: float(np.interp(b % 160, *zip(*FORCE)))

    def line(name, notes, at, lift, gain, pan, far=0.45, up=0, tune_=0.0, late=0.006, bright=1.0, bite=None):
        """a melody by one player or section: phrases, not notes. lift: over the band's strength; bite: short attack laid on accents"""
        # phrases end at rests
        groups, last = [], None
        for b, n, d in notes:
            if last is None or b > last + 1e-6:
                groups.append([])
            groups[-1].append((b, n, d))
            last = b + d
        for g in groups:
            begin, end = g[0][0], g[-1][0] + g[-1][2]
            top = max(n for _, n, _ in g)
            mean = np.mean([n for _, n, _ in g])
            for k, (b, n, d) in enumerate(g):
                u = (b - begin) / max(1e-6, end - begin)
                v = force(at + b) + lift
                v += 0.07 * np.sin(np.pi * min(1, u * 1.15)) - 0.03      # the arch of the phrase
                v += 0.011 * (n - mean)                                    # higher is harder
                v += 0.05 if b % 4 == 0 else 0.02 if b % 2 == 0 else -0.03 if b % 1 else 0
                v += 0.05 if n == top and d >= 1 else 0                    # its goal
                prev, nxt = g[k - 1] if k else None, g[k + 1] if k + 1 < len(g) else None
                short = d <= 0.5
                # slurred out of the note before, unless it repeats, leaps far, or stands on a strong beat after a long one
                joined = bool(prev) and prev[1] != n and abs(n - prev[1]) <= 7 and not (b % 4 == 0 and prev[2] >= 2)
                slide = 0.0
                if joined and name in ('violins', 'cellos') and abs(n - prev[1]) >= 3:
                    slide = 0.30 * (prev[1] - n)
                if nxt is None:
                    length, rel, shape = d * 0.86, 0.30, (0.92, 1.06, 0.96, 0.62)
                elif short:
                    length, rel, shape = d * (0.96 if joined else 0.84), 0.09, None
                else:
                    grow = 0.10 if nxt[1] > n else -0.08
                    length, rel, shape = d + 0.03, 0.10, (0.86, 1.03, 1.07, 0.95 + grow)
                if d >= 3:
                    shape = (0.80, 0.98, 1.12, 1.0, 0.72 if nxt is None else 0.9)
                h.note(name, at + b, n + up, length, v, gain, pan, far, rel, late, shape, tune_, joined, slide, bright=bright)
                if bite and not joined and v > 0.55:
                    h.note(bite, at + b, n + up, 0.3, v, gain * 0.5, pan, far, 0.12, late)

    def violins(notes, at, lift, gain, up=0, wide=True):
        """the whole section: two desks that never move quite together"""
        line('violins', notes, at, lift, gain, -0.55, 0.38, up)
        wide and line('violins', notes, at, lift - 0.05, gain * 0.7, -0.15, 0.6, up, 0.06, 0.014, 0.9)

    rows = (0, 2, 1, 2, 3, 2, 1, 2)
    lean = (0.14, -0.10, -0.03, 0.09, -0.10, -0.03, 0.08, -0.06)   # 3 + 3 + 2
    for bar, c in enumerate(VOYAGE):
        o, part = bar * 4, bar // 8
        low, *tri = CH[c]
        root = low if low > 27 else low + 12
        # short bows, each stroke with its own weight; they thin out under the strings' song
        for k in range(8):
            b = o + k / 2
            v = force(b) - 0.04 + lean[k]
            h.note('violas.spic', b, tri[rows[k]], 0.6, v, 0.30, 0.22, 0.35, 0.12, 0.004)
            if part != 3 or k % 2 == 0:
                h.note('cellos.spic', b, root + (12 if root < 41 else 0) + (12 if k in (3, 6) and root < 40 else 0), 0.6, v, 0.30, 0.45, 0.35, 0.12, 0.004)
            if part in (2, 4):
                for j in (0, 0.25):
                    h.note('violins.spic', b + j, tri[rows[(k + (j > 0)) % 8]] + 12, 0.3, v - (0.02 if j == 0 else 0.13), 0.20, -0.45, 0.35, 0.09, 0.004)
        # the floor: held under everything, marked in the full sections
        f = force(o)
        ends = force(o + 3.9) / max(0.1, f)
        h.note('bass', o, root, 3.96, f, 0.62, 0.5, 0.42, 0.22, 0.006, (0.9, 1.0, 1.0, float(np.clip(ends, 0.8, 1.25))))
        if part in (1, 2, 4):
            for b in (0, 1.5, 3):
                # low cellos mark it: a contrabass speaks too slowly to keep time
                h.note('cellos.spic', o + b, root, 0.7, force(o + b) + (0.07 if b == 0 else -0.02), 0.52, 0.55, 0.35, 0.16, 0.003)
        # chords that swell through the bar
        for j, n in enumerate(tri[:3]):
            if part in (0, 3):
                h.note('violins' if n >= 57 else 'cellos', o, n + (12 if part == 0 and j else 0), 3.98, f - 0.08, 0.26, -0.4 + 0.35 * j, 0.7, 0.35, 0.015, (0.6, 0.9, 1.1, 0.75))
            if part in (2, 4):
                m = n - (12 if n > 60 else 0)
                h.note('trombone', o, m, 3.4 if part == 4 or bar % 2 else 1.6, f - 0.06, 0.34, 0.45 - 0.12 * j, 0.6, 0.18, 0.009, (1.05, 0.72, 0.80, 1.12 if part == 4 else 0.7), bright=0.85)
            if part == 4 and bar < 38:
                for b in (2.5, 3):
                    h.note('horn.stac', o + b, n, 0.3, f - 0.1 + 0.05 * (b == 3), 0.22, -0.3, 0.6)
        # field drum: only on the beats and halfway between them, leaning with the bows (3 + 3 + 2). Nothing before a beat:
        # single light strokes there are heard as a player out of time
        if bar >= 4:
            for b, dv in ((0, .02), (2, -.08), (3, -.16)) if part in (0, 3) else ((0, .10), (1, -.16), (1.5, .02), (2, -.16), (3, .04), (3.5, -.10)):
                v = force(o + b) + dv
                h.hit('snare', o + b, max(0.45, v), 0.42 * 10 ** ((v - max(0.45, v)) * 1.1), 0.12, 0.5, 0.6, 0.2, 0.002)
        for b in ((0,) if part in (0, 3) else (0, 3) if part == 1 else (0, 1.5, 3)):
            h.drum(o + b, root + (12 if root < 40 else 0), force(o + b) + (0.02 if b == 0 else -0.14), 0.5)
        if part in (1, 2, 4):
            h.hit('bdrum', o, force(o), 0.6, 0, 0.5, 2.5)
        if bar in (8, 16, 32, 36):
            h.hit('crash', o, (0.45, 0.75, 0.97, 0.7)[(8, 16, 32, 36).index(bar)], 0.32, -0.2, 0.55, 3.5, 1.5)
        if bar in (7, 15, 31):
            # into the next section: a cymbal and the drums swell
            long = 2 if bar == 7 else 4
            h.upto('cresc', o + 4, 0.26 if bar == 7 else 0.38, -0.3, 1.2 if bar == 7 else 2.2)
            h.roll(o + 4 - long, o + 4, 50, 0.2, force(o + 3.9), 0.55)
        if bar == 39:
            h.hit('triangle', o + 2, 0.4, 0.14, 0.4, 0.6)

    # --- the tune and what answers it
    line('flute', CALL, 0, 0.26, 0.80, 0.1, 0.6)
    line('horn', CALL, 0, 0.0, 0.42, -0.3, 0.75, -12, bright=0.8)
    line('horn', HORNS, 32, 0.08, 0.84, -0.25, 0.5, bite='horn.stac')
    line('horn', HORNS, 32, 0.02, 0.42, -0.42, 0.62, 0, -0.05, 0.013, 0.9)
    line('cellos', UNDER, 32, -0.02, 0.66, 0.4, 0.45)
    violins(FULL, 64, 0.03, 0.72, 12)
    line('horn', FULL, 64, 0.02, 0.78, -0.25, 0.5, bite='horn.stac')
    line('trumpet', FULL, 64, -0.10, 0.56, 0.25, 0.6, bright=0.8)
    line('cellos', UNDER, 64, 0.0, 0.62, 0.4, 0.45)
    violins(SONG, 96, 0.14, 0.86)
    line('flute', [n for n in SONG if n[0] >= 16], 96, 0.05, 0.46, 0.15, 0.6, 12)
    line('cellos', LOWSONG, 96, 0.06, 0.76, 0.4, 0.45)
    line('horn', [n for n in SONG if n[0] >= 16], 96, -0.05, 0.42, -0.3, 0.7, -12, bright=0.8)
    violins(HEIGHT, 128, 0.02, 0.80)
    line('trumpet', HEIGHT, 128, -0.04, 0.70, 0.25, 0.5, bite='trumpet.stac')
    line('horn', HEIGHT, 128, 0.0, 0.74, -0.25, 0.5, -12, bite='horn.stac')
    line('cellos', [(b, n + (0 if n > 57 else 12), d) for b, n, d in LOWSONG], 128, 0.0, 0.5, 0.4, 0.45)
    # bells on the first beat of the full parts
    for bar in (*range(16, 24), *range(32, 39)):
        tri = CH[VOYAGE[bar]][1:]
        for k, b in enumerate((0, 1.5, 3)):
            h.note('glock', bar * 4 + b, tri[(k + bar) % 4] + 24, 2.4, force(bar * 4) - 0.2 - 0.08 * k, 0.26, 0.5, 0.6, 0.3)


def voyage():
    """the voyage, by the orchestra"""
    h = Hall(Tempo(160, 0.5), 88)
    orchestra(h)
    h.report()
    return finish(h.mix(0.55, 2.0))


def finish(y, dbfs=-17.0):
    """the balance of small speakers, gently, and a slow hand on the level: loud parts stay louder, but none disappears"""
    y = filt(y, 45, 16000, 2)
    k = SR // 100
    e = (y[:, :y.shape[1] // k * k] ** 2).mean(0).reshape(-1, k).mean(1)
    e = np.convolve(np.concatenate((e[-100:], e, e[:100])), np.hanning(201) / 100, 'same')[100:-100]
    p = np.sqrt(np.interp(np.arange(y.shape[1]) / k, np.arange(len(e)), e))
    y = y * (p / np.quantile(p, 0.8) + 0.05) ** -0.40
    return balance(y, dbfs, 5)




# ---------------------------------------------------------------- the machine's sounds
def ice(n, d, seed=0):
    """a rod of clear ice struck: glassy partials, a crack at the front"""
    t = T(d * 1.4)
    r = np.random.default_rng(seed)
    x = sum(a * np.sin(TAU * hz(n) * k * t + r.uniform(0, TAU)) * np.exp(-t * 4.6 / (d * w)) for k, a, w in ((1, 1, 1), (2.01, 0.5, 0.7), (3.93, 0.4, 0.4), (6.7, 0.2, 0.22)))
    return ease(x + 0.9 * filt(rnd(seed + 9, len(t)), 5000, 14000, 2) * np.exp(-t / 0.004), 0.0006, 0.04)


def air(d, lo, hi, seed, peak=0.3):
    t = T(d)
    return filt(rnd(seed, len(t)), lo, hi, 1) * np.interp(t / d, (0, peak, 1), (0, 1, 0)) ** 1.6


def sounds():
    s = {}
    # a ball in the start mouth: two rising drops of ice; any other mouth that pays: one, lower
    c = Clip(0.7)
    for i, n in enumerate((79, 86)):
        c.add(0.07 * i, ice(n, 0.3, i), 0.7).add(0.07 * i, bell(n + 12, 0.2, 1.2), 0.25)
    s['start'] = level(c.y, -19)
    c = Clip(0.6).add(0, ice(74, 0.28, 4), 0.8).add(0.05, ice(76, 0.22, 5), 0.45)
    s['side'] = level(c.y, -21)
    # the figures come to rest: a bright open chord of ice for 0.4 s, then air (the same for every draw)
    c = Clip(1.3).add(0, thump(210, 92, 0.03, 0.12), 0.35)
    for i, n in enumerate((79, 83, 86, 91)):
        c.add(0.012 * i, ice(n, 0.42, 20 + i), 0.42).add(0.012 * i, crystal(n + 12, 0.3), 0.15)
    c.add(0.3, air(0.62, 1800, 9000, 31, 0.22), 0.55)
    s['stop'] = level(c.y, -15)
    # one figure alone, in a long draw
    c = Clip(0.6).add(0, thump(230, 100, 0.028, 0.1), 0.5)
    for i, n in enumerate((79, 86)):
        c.add(0, ice(n, 0.24, 40 + i), 0.5)
    s['stop1'] = level(c.y, -17)
    # the figures slide off: a floe scrapes away
    c = Clip(0.6).add(0, air(0.42, 900, 6000, 51, 0.35), 1).add(0.02, ice(67, 0.12, 52), 0.25)
    s['go'] = level(c.y, -23)
    # left and right are equal: a rising run that stays open
    c = Clip(1.6)
    for i, n in enumerate((67, 74, 79, 83, 86, 91)):
        c.add(0.075 * i, ice(n, 0.35 if i < 5 else 0.7, 60 + i), 0.45 + 0.06 * i)
    c.add(0.375, crystal(98, 0.6), 0.2).add(0, air(0.6, 1200, 8000, 66, 0.7), 0.4)
    s['reach'] = level(c.y, -15)
    # lending: accepted, refused; the lower tray is full
    c = Clip(0.4).add(0, bell(86, 0.09, 0.8), 0.6).add(0.08, bell(91, 0.16, 0.8), 0.6)
    s['lend'] = level(c.y, -20)
    s['deny'] = level(Clip(0.4).add(0, bell(67, 0.09, 1.5), 0.6).add(0.12, bell(67, 0.12, 1.5), 0.6).y, -20)
    c = Clip(1.2)
    for i in range(3):
        c.add(0.3 * i, bell(88, 0.1, 1.4), 0.6).add(0.3 * i + 0.1, bell(83, 0.12, 1.4), 0.6)
    s['full'] = level(c.y, -16)
    s['confirm'] = level(Clip(0.5).add(0, ice(86, 0.15, 71), 0.6).add(0.09, ice(91, 0.24, 72), 0.6).y, -19)
    return {k: trim(v) for k, v in s.items()}


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    names = sys.argv[1:] or ['sounds', 'normal']
    for k in names:
        if k == 'sounds':
            for n, y in sounds().items():
                ops.write(n, y)
                mp3(n, f'{ROOT}/public/sounds/p1-{n}.mp3', '-b:a', '96k')
                print(n, f'{len(y) / SR:.2f}s')
        else:
            y = voyage()
            save(f'{OUT}normal.wav', y)
            save(f'{ROOT}/public/sounds/music/p1-normal.mp3', y, '-ar', '44100', '-b:a', '160k')
            print(k, f'{y.shape[1] / SR:.1f}s peak {np.abs(y).max():.2f}')
