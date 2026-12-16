"""Operation and win sounds of the machines, computed only (no recording goes in). See docs/research/sound-machines.md.

    python3 tools/synth/ops.py demo        out/ops/demo-m1-<style>.wav: three games in a row, for choosing a direction

The frame of every sound (length, how the low part falls, steps, level against the stop sound) follows the figures shared by
several makers; notes and timbres are our own. One machine keeps one key, so overlapping sounds agree with each other.
Mono, 48 kHz. Times are seconds, notes are MIDI numbers.
"""

import os
import sys

import numpy as np

from engine import ROOT, SR, T, TAU, filt, hz, saw
from measure import load

OUT = ROOT + '/out/ops/'


class Clip:
    def __init__(s, d):
        s.y = np.zeros(int(d * SR))

    def add(s, at, x, g=1.0):
        i = int(round(at * SR))
        n = min(len(x), len(s.y) - i)
        if n > 0:
            s.y[i:i + n] += g * x[:n]
        return s


def ease(x, a=0.0015, r=0.02):
    n, k = int(a * SR), int(r * SR)
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-k:] *= np.linspace(1, 0, k) ** 2
    return x


def thump(f0, f1, fall, d, drive=2.0):
    """low tone falling from f0 to f1 (time constant `fall`), -20 dB after d"""
    t = T(d * 1.7)
    f = f1 + (f0 - f1) * np.exp(-t / fall)
    return ease(np.tanh(drive * np.sin(TAU * np.cumsum(f) / SR)) * np.exp(-t * 2.3 / d))


def tick(lo, hi, d, seed=1):
    """short noise burst: the front edge of a sound"""
    t = T(d * 3)
    return filt(np.random.default_rng(seed).standard_normal(len(t)), lo, hi, 3) * np.exp(-t / d) * 0.6


def bell(n, d, idx=2.2, ratio=3.5):
    """FM bell, a few partials, bright at first"""
    t = T(d * 1.7)
    p = TAU * hz(n) * t
    x = np.sin(p + idx * np.exp(-t * 7 / d) * np.sin(ratio * p)) + 0.35 * np.sin(2.005 * p) * np.exp(-t * 3 / d)
    return ease(x * np.exp(-t * 2.3 / d))


def wood(n, d):
    """struck bar: fundamental, a fast fourth harmonic, a knock"""
    t = T(d * 1.7)
    p = TAU * hz(n) * t
    x = np.sin(p) + 0.45 * np.sin(3.93 * p) * np.exp(-t / 0.03) + 0.2 * np.sin(9.2 * p) * np.exp(-t / 0.009)
    return ease(np.tanh(1.3 * x) * np.exp(-t * 2.3 / d)) + np.pad(tick(700, 4500, 0.004, int(n)), (0, len(t)))[:len(t)] * 0.35


def reed(n, d, duty=0.28):
    """soft pulse wave, two slightly detuned voices"""
    t = T(d * 1.35)
    f = np.full(len(t), float(hz(n)))
    x = 0
    for c in (-4, 4):
        a = saw(f * 2 ** (c / 1200))
        b = np.roll(a, int(duty * SR / f[0]))
        x = x + a - b
    x = filt(x, 0, 5200, 2) * 0.5
    return ease(x * np.clip(1 - t / (d * 1.35), 0, 1) ** 0.7, 0.002, 0.04)


def play(voice, notes, step, d, weights=None):
    """notes (or chords) one after another; they ring over each other"""
    c = Clip(step * len(notes) + d * 1.8)
    for i, n in enumerate(notes):
        for m in np.atleast_1d(n):
            c.add(i * step, voice(m, d), (weights or [1] * len(notes))[i])
    return c.y


def rms100(x):
    return np.sqrt((x[:int(0.1 * SR)] ** 2).mean())


def level(x, dbfs):
    """set the loudest 50 ms to dbfs (rms)"""
    w = int(0.05 * SR)
    p = np.convolve(x ** 2, np.ones(w) / w, 'valid').max() if len(x) > w else (x ** 2).mean()
    return x * 10 ** (dbfs / 20) / np.sqrt(p)


# ---------------------------------------------------------------- machine 1, three directions
# key: G major with an added 2nd and 6th
def m1(style):
    v, low = {
        'bell': (lambda n, d: bell(n, d), 0.9),
        'wood': (lambda n, d: wood(n, d * 0.8), 1.0),
        'reed': (lambda n, d: reed(n, d * 0.8), 0.8),
    }[style]
    s = {}
    # stop: 0.19 s, the low part falls 290 -> 72 Hz, a hard front edge, a short tone that small speakers can carry
    c = Clip(0.5).add(0, thump(300, 84, 0.034, 0.17), 0.6 * low).add(0, tick(2500, 9000, 0.008, 3), 1.1)
    for n, g in ((62, 0.50), (74, 0.42), (79, 0.24)):
        c.add(0.002, v(n, 0.15), g)
    s['stop'] = level(c.y, -15)
    # start: four quick notes, 0.33 s, over one short low push
    c = Clip(0.9).add(0, thump(190, 98, 0.05, 0.16), 0.55).add(0, tick(3000, 9000, 0.005, 5), 0.35)
    c.add(0, play(v, (67, 74, 76, 83), 0.055, 0.24, (0.8, 0.8, 0.9, 1)), 0.6)
    s['start'] = level(c.y, -17)
    # MAX BET: one figure per medal, three times, 0.09 s apart, each with its own small low push
    c = Clip(0.9)
    for i, n in enumerate(((62, 71), (67, 74), (71, 79))):
        c.add(i * 0.09, thump(230, 120, 0.02, 0.07), 0.5)
        for m in n:
            c.add(i * 0.09, v(m, 0.16 if i < 2 else 0.26), 0.42)
    s['bet'] = level(c.y, -18)
    # payout: one pulse per medal over a body that does not stop; the last one answers higher and rings
    for k in (2, 8):
        c = Clip(k * 0.09 + 0.6)
        for i in range(k):
            last = i == k - 1
            for m in (74, 83 if i % 2 else 79) if not last else (79, 86, 91):
                c.add(i * 0.09, v(m, 0.13 if not last else 0.34), 0.42)
            c.add(i * 0.09, thump(260, 196, 0.02, 0.08), 0.35)
        s[f'pay{k}'] = level(c.y, -18)
    # replay: a lighter two-part turn, no low push, so it never sounds like medals coming out
    c = Clip(1.0).add(0, play(v, (79, 76, 79, 83), 0.075, 0.17, (0.9, 0.7, 0.8, 1)), 0.6)
    s['replay'] = level(c.y, -19)
    return s


def mech():
    """our CC0 mechanical samples and the reel hum"""
    f = lambda n: load(f'{ROOT}/public/sounds/mech-{n}.mp3').astype(float)
    return dict(lever=level(f('lever'), -30), press=[level(f(f'button-{i}'), -33) for i in range(3)], rest=[level(f(f'brake-{i}'), -35) for i in range(3)])


def hum(d, stops, base=333.0, dbfs=-46):
    """stepping motors: base and its octave, slightly uneven, one third less at each stop"""
    t = T(d)
    up = np.clip(t / 0.32, 0.05, 1)
    p = TAU * np.cumsum(base * up) / SR
    x = np.sin(p) + 0.35 * np.sin(2 * p + 1) + 0.08 * np.sin(4 * p)
    x *= 1 + 0.18 * np.sin(TAU * 4 / 3 * t)
    g = np.full(len(t), 1.0)
    for k, s in enumerate(stops):
        g[int(s * SR):] = (2 - k) / 3
    g = np.convolve(g, np.ones(960) / 960, 'same')
    return x * g * 10 ** (dbfs / 20) * 1.35


def game(c, at, s, m, win, k):
    """one game from the bet; returns when the next may begin"""
    if win != 'afterReplay':
        c.add(at, s['bet'])
        c.add(at, m['press'][k % 3])
    lever = at + 0.62
    c.add(lever, m['lever'])
    c.add(lever + 0.004, s['start'])
    press = [lever + x for x in (0.98, 1.30, 1.62)]
    rest = [press[0] + 0.12, press[1] + 0.05, press[2] + 0.09]
    c.add(lever, hum(1.9, [r - lever for r in rest]))
    for i in range(3):
        c.add(press[i], s['stop'])
        c.add(press[i], m['press'][i])
        c.add(rest[i], m['rest'][i])
    return rest[2] + 0.18


def demo(style):
    s, m = before() if style == 'before' else (m1(style), mech())
    c = Clip(14.2)
    e = game(c, 0.3, s, m, '', 0)
    c.add(e, s['pay8'])
    e = game(c, 4.4, s, m, '', 1)  # nothing
    e = game(c, 8.0, s, m, '', 2)
    c.add(e, s['replay'])
    e = game(c, e + 0.2, s, m, 'afterReplay', 0)
    c.add(e, s['pay2'])
    return c.y, s


def before():
    """the same three games with the sounds the machine had until 2026-12"""
    f = lambda n, db, r=1: load(f'{ROOT}/public/sounds/{n}.mp3')[::1].astype(float) * 10 ** (db / 20)
    s = dict(stop=f('el-stop', -6), start=f('el-start', -6), bet=f('mech-coin-in', -4), replay=f('el-replay', -8))
    for k in (2, 8):
        c = Clip(k * 0.09 + 0.2)
        for i in range(k):
            c.add(i * 0.09, f('el-pay-tick-alt', -10))
        s[f'pay{k}'] = c.y
    m = dict(lever=f('mech-lever', -8), press=[f(f'mech-button-{i}', -14) for i in range(3)], rest=[f(f'mech-brake-{i}', -18) for i in range(3)])
    return s, m


def write(name, y):
    import wave

    os.makedirs(OUT, exist_ok=True)
    with wave.open(OUT + name + '.wav', 'wb') as o:
        o.setnchannels(1)
        o.setsampwidth(2)
        o.setframerate(SR)
        o.writeframes(np.rint(np.clip(y, -1, 1) * 32767).astype('<i2').tobytes())


if __name__ == '__main__' and sys.argv[1:] == ['demo']:
    for st in ('bell', 'wood', 'reed', 'before'):
        y, s = demo(st)
        write(f'demo-m1-{st}', y)
        for k, x in s.items():
            write(f'm1-{st}-{k}', x)
        print(st, 'peak', round(20 * np.log10(np.abs(y).max()), 1), 'dBFS', 'stop/start/bet/pay/replay rms', [round(20 * np.log10(rms100(s[k])), 1) for k in ('stop', 'start', 'bet', 'pay8', 'replay')])
