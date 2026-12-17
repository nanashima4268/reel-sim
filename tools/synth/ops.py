"""Operation, win and effect sounds of the three machines, computed only (no recording goes in).

    python3 tools/synth/ops.py            all files: out/ops/*.wav and public/sounds/o{1,2,3}-*.mp3
    python3 tools/synth/ops.py demo       listening demos only: out/ops/demo-*.wav

The frame of every sound (length, steps, how the low part falls, level against the other sounds) follows the figures that
several makers share (docs/research/sound-machines.md); notes and timbres are our own. One machine keeps one key, so sounds
that overlap agree. The files carry their final level: sound-bank.ts plays them at 0 dB. Times are seconds, notes MIDI numbers.
"""

import os
import subprocess
import sys
import wave

import numpy as np

from engine import ROOT, SR, T, TAU, filt, hz, saw, tvlp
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
    n, k = min(len(x), int(a * SR)), min(len(x), int(r * SR))
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-k:] *= np.linspace(1, 0, k) ** 2
    return x


def rnd(seed, n):
    return np.random.default_rng(seed).standard_normal(n) * 0.5


# ---------------------------------------------------------------- voices. d = time to fall 20 dB
def fade(t, d):
    return np.exp(-t * 2.3 / d)


def thump(f0, f1, fall, d, drive=2.0):
    """low tone falling from f0 to f1 (time constant `fall`)"""
    t = T(d * 1.7)
    f = f1 + (f0 - f1) * np.exp(-t / fall)
    return ease(np.tanh(drive * np.sin(TAU * np.cumsum(f) / SR)) * fade(t, d))


def tick(lo, hi, d, seed=1):
    """short noise burst: the front edge of a sound"""
    t = T(d * 6)
    return ease(filt(rnd(seed, len(t)), lo, hi, 3) * np.exp(-t / d), 0.0005)


def reed(n, d, duty=0.28, top=5200):
    """soft pulse wave, two slightly detuned voices"""
    t = T(d * 1.35)
    f = np.full(len(t), float(hz(n)))
    x = 0
    for c in (-4, 4):
        a = saw(f * 2 ** (c / 1200))
        x = x + a - np.roll(a, int(duty * SR / f[0]))
    return ease(filt(x, 0, top, 2) * 0.5 * (1 - t / (d * 1.35)) ** 0.7, 0.002, 0.04)


def bell(n, d, idx=2.2, ratio=3.5):
    t = T(d * 1.7)
    p = TAU * hz(n) * t
    return ease((np.sin(p + idx * np.exp(-t * 7 / d) * np.sin(ratio * p)) + 0.35 * np.sin(2.005 * p) * np.exp(-t * 3 / d)) * fade(t, d))


def modes(f, parts, d, seed=0):
    """a struck body: (ratio, level, share of the ring time) per mode"""
    t = T(d * 1.7)
    ph = np.random.default_rng(seed).uniform(0, TAU, len(parts))
    return ease(sum(a * np.sin(TAU * f * r * t + q) * fade(t, d * k) for (r, a, k), q in zip(parts, ph)), 0.0007)


STONE = ((1, 1, 1), (2.32, 0.7, 0.6), (3.87, 0.5, 0.4), (5.6, 0.3, 0.25), (8.1, 0.2, 0.15))
STEEL = ((1, 1, 1), (1.506, 0.5, 0.8), (2.76, 0.7, 0.7), (4.21, 0.35, 0.5), (5.4, 0.4, 0.45), (8.93, 0.2, 0.3))
CLAP = ((1, 1, 1), (2.14, 0.65, 0.6), (3.4, 0.35, 0.4))


def stone(n, d, seed=0):
    return modes(hz(n), STONE, d, seed)


def steel(n, d, seed=0):
    return modes(hz(n), STEEL, d, seed)


def crystal(n, d):
    """glassy tone that shimmers"""
    t = T(d * 1.7)
    p = TAU * hz(n) * t
    return ease((np.sin(p) + 0.5 * np.sin(2.997 * p) * fade(t, d * 0.5) + 0.22 * np.sin(5.43 * p) * fade(t, d * 0.25)) * fade(t, d) * (1 + 0.25 * np.sin(TAU * 13 * t)), 0.004)


def pluck(n, d, bright=0.5):
    """plucked silk string (a delay line with loss), with the snap of the plectrum"""
    f = float(hz(n))
    N = int(SR / f)
    m = int(d * 1.5 * SR)
    g = 10 ** (-1 / (f * d))
    buf = filt(np.random.default_rng(int(n) * 7).uniform(-1, 1, N), 0, 700 + 2600 * bright, 2)
    buf -= buf.mean()
    y = np.zeros(m + N)
    y[:N] = buf
    k = N
    # the loop filter is a two-point mean, so a whole period can be computed at once
    while k < len(y):
        e = min(len(y), k + N)
        src = y[k - N:e - N]
        prev = np.concatenate(([y[k - N - 1] if k > N else 0.0], src[:-1]))
        y[k:e] = g * (0.62 * src + 0.38 * prev)
        k += N
    y = y[:m]
    return ease(y / (np.abs(y).max() + 1e-9), 0.001, 0.05)


def suzu(d, seed=3, f=4200):
    """a bunch of small bells: many high partials that start scattered over 30 ms"""
    r = np.random.default_rng(seed)
    c = Clip(d * 1.7 + 0.05)
    for _ in range(14):
        c.add(r.uniform(0, 0.03), modes(f * r.uniform(0.72, 1.7), ((1, 1, 1), (2.6, 0.3, 0.4)), d * r.uniform(0.4, 1), int(r.integers(99))), r.uniform(0.1, 0.3))
    return c.y


def taiko(f, d, skin=0.5, seed=5):
    t = T(d * 1.7)
    p = TAU * np.cumsum(f * (1 + 0.75 * np.exp(-t / 0.022))) / SR
    x = np.tanh(1.7 * np.sin(p) * fade(t, d)) + 0.45 * np.sin(1.59 * p) * fade(t, d * 0.45) + 0.28 * np.sin(2.3 * p) * fade(t, d * 0.3)
    return ease(x + skin * filt(rnd(seed, len(t)), 500, 4500, 2) * np.exp(-t / 0.011) * 1.6, 0.0007)


def level(x, dbfs, ceil=-1.0):
    """set the loudest 50 ms to dbfs (rms); peaks stay under ceil"""
    w = int(0.05 * SR)
    x = filt(x, 38, 14500, 2)
    p = np.convolve(x ** 2, np.ones(w) / w, 'valid').max() if len(x) > w else (x ** 2).mean()
    x = x * 10 ** (dbfs / 20) / np.sqrt(p)
    c = 10 ** (ceil / 20)
    return x if np.abs(x).max() < c else np.tanh(x / c) * c


def trim(x, floor=-66):
    """cut the silence after the sound, with a soft end"""
    i = np.where(np.abs(x) > 10 ** (floor / 20))[0]
    return ease(x[:min(len(x), i[-1] + int(0.01 * SR))], 0.0003, 0.03)


def pulses(k, step, hit, end):
    """a payout: `hit(i)` per medal; returns the running body and the last medal's own sound"""
    c = Clip(k * step)
    for i in range(k):
        c.add(i * step, hit(i))
    return c.y, end


def line(c, voice, notes, g, beat):
    """(start beat, note or chord, length in beats)"""
    for at, n, d in notes:
        for m in np.atleast_1d(n):
            c.add(at * beat, voice(m, d * beat), g)


# ---------------------------------------------------------------- machine 1: soft pulse waves, G major with 2nd and 6th
STEP = dict(m1=0.095, m2=0.100, m3=0.105)  # seconds per medal paid; PAY_MS in audio.ts


def m1():
    s = {}
    # stop: the low part stays small (the user's choice), the front edge and a short chord carry it
    c = Clip(0.45).add(0, thump(300, 118, 0.032, 0.13), 0.26).add(0, tick(2500, 9000, 0.007, 3), 1.2)
    for n, g in ((62, 0.46), (74, 0.46), (79, 0.28)):
        c.add(0.001, reed(n, 0.15), g)
    s['stop'] = level(c.y, -16.5)
    c = Clip(0.9).add(0, thump(190, 98, 0.05, 0.14), 0.4).add(0, tick(3000, 9000, 0.005, 5), 0.5)
    for i, n in enumerate((67, 74, 76, 83)):
        c.add(i * 0.055, reed(n, 0.15 if i < 3 else 0.24), 0.55 + 0.1 * i)
    s['start'] = level(c.y, -17)
    c = Clip(0.9)
    for i, ch in enumerate(((62, 71), (67, 74), (71, 79))):
        c.add(i * 0.09, thump(230, 130, 0.02, 0.06), 0.3)
        for m in ch:
            c.add(i * 0.09, reed(m, 0.12 if i < 2 else 0.2), 0.42)
    s['bet'] = level(c.y, -18.5)

    def hit(i):
        h = Clip(0.2).add(0, thump(260, 196, 0.02, 0.07), 0.25)
        for m in (74, 83 if i % 2 else 79):
            h.add(0, reed(m, 0.10), 0.42)
        return h.y

    e = Clip(0.6).add(0, thump(260, 196, 0.02, 0.08), 0.3)
    for m in (79, 86, 91):
        e.add(0, reed(m, 0.28), 0.36)
    a, b = pulses(15, STEP['m1'], hit, e.y)
    s['pay'], s['payend'] = level(a, -18.5), level(b, -18)
    c = Clip(0.9)
    for i, (n, g) in enumerate(((79, 0.9), (76, 0.7), (79, 0.8), (83, 1))):
        c.add(i * 0.075, reed(n, 0.11 if i < 3 else 0.22, 0.4), g)
    s['replay'] = level(c.y, -19)
    c = Clip(0.4).add(0, reed(83, 0.09), 1).add(0.07, reed(86, 0.14), 1)
    s['confirm'] = level(c.y, -18)

    # the lamp: three quick chirps that curl upward (a swallow), then a bright chord that rings out
    c = Clip(2.0)
    for i in range(3):
        t = T(0.085)
        u = t / 0.085
        f = hz(91 + 2 * i) * 2 ** ((5 * np.sin(np.pi * u ** 0.7) + 3 * u) / 12)
        p = TAU * np.cumsum(f) / SR
        c.add(0.085 * i, ease(np.sin(p + 0.9 * np.sin(p)) * np.sin(np.pi * u) ** 0.5), 0.75)
    for n, g in ((67, 0.35), (74, 0.4), (79, 0.5), (83, 0.45), (86, 0.5), (91, 0.4)):
        c.add(0.255, bell(n, 0.75, 1.6), g)
        c.add(0.255, reed(n, 0.30), g * 0.35)
    c.add(0.255, thump(240, 98, 0.04, 0.22), 0.5).add(0.255, tick(4000, 12000, 0.02, 8), 0.6)
    s['lamp'] = level(c.y, -12.5)

    def band(c, beat, bars, roots, g=1.0):
        for b in range(int(bars * 4)):
            r = roots[min(len(roots) - 1, b // 4)]
            for h in (0, 0.5):
                c.add((b + h) * beat, reed(r - 24 + (12 if h else 0), beat * 0.42, 0.5, 900), 0.6 * g)
            c.add(b * beat, thump(150, 55, 0.03, 0.16), 0.55 * g)
            c.add((b + 0.5) * beat, tick(6000, 13000, 0.02, b), 0.5 * g)
            if b % 2:
                c.add(b * beat, tick(900, 7000, 0.045, 40 + b), 0.8 * g)

    q = 60 / 168
    c = Clip(6.6)
    band(c, q, 3, (67, 72, 74))
    line(c, lambda n, d: reed(n, d * 0.92), [(0, 79, 0.5), (0.5, 74, 0.5), (1, 79, 0.5), (1.5, 81, 0.5), (2, 83, 1.5), (3.5, 86, 0.5),
         (4, 88, 1), (5, 86, 0.5), (5.5, 84, 0.5), (6, 83, 0.5), (6.5, 84, 0.5), (7, 86, 1),
         (8, 81, 0.5), (8.5, 83, 0.5), (9, 84, 0.5), (9.5, 86, 0.5), (10, 90, 1), (11, 93, 1)], 0.75, q)
    line(c, lambda n, d: reed(n, d, 0.5, 2600), [(0, (71, 74), 1.8), (2, (71, 74), 1.8), (4, (72, 76), 1.8), (6, (72, 76), 1.8), (8, (74, 78), 1.8), (10, (74, 78), 1.8)], 0.24, q)
    for n in (55, 67, 74, 79, 83, 86, 91):
        c.add(12 * q, reed(n, 0.9), 0.34)
        c.add(12 * q, bell(n, 1.0, 1.4), 0.2)
    c.add(12 * q, thump(170, 49, 0.05, 0.5), 0.9).add(12 * q, tick(2500, 12000, 0.12, 9), 0.6)
    s['big'] = level(c.y, -13)
    q = 60 / 152
    c = Clip(3.9)
    band(c, q, 1.5, (72, 74), 0.8)
    line(c, lambda n, d: reed(n, d * 0.92), [(0, 76, 0.5), (0.5, 79, 0.5), (1, 84, 1), (2, 83, 0.5), (2.5, 79, 0.5), (3, 76, 1), (4, 78, 0.5), (4.5, 81, 0.5), (5, 86, 1)], 0.75, q)
    for n in (55, 67, 71, 74, 79, 83):
        c.add(6 * q, reed(n, 0.6), 0.34)
    c.add(6 * q, thump(170, 49, 0.05, 0.35), 0.8)
    s['reg'] = level(c.y, -14)
    c = Clip(3.4)
    line(c, lambda n, d: reed(n, d * 1.1, 0.4, 3600), [(0, (79, 83), 1), (1, (76, 79), 1), (2, (74, 78), 1), (3, (71, 74, 79), 3)], 0.4, 0.3)
    line(c, lambda n, d: reed(n, d, 0.5, 900), [(0, 43, 1), (1, 48, 1), (2, 50, 1), (3, 43, 3)], 0.6, 0.3)
    line(c, lambda n, d: bell(n, d, 1.2), [(3, 91, 3), (3.25, 95, 3)], 0.16, 0.3)
    s['end'] = level(c.y, -15.5)
    return s


# ---------------------------------------------------------------- machine 2: stone and steel, D (the key of the m2-* sounds)
def quake(d, seed, top=420):
    t = T(d)
    n = rnd(seed, len(t))
    slow = 0.6 + 0.4 * np.interp(t, np.arange(0, d + 0.1, 0.045), np.random.default_rng(seed).uniform(0, 1, len(np.arange(0, d + 0.1, 0.045))))
    x = filt(n, 34, 95, 2) * 3.2 + filt(rnd(seed + 1, len(t)), 110, top, 2) * 1.0
    return np.tanh(x * slow) * np.clip(t / 0.06, 0, 1) * np.clip((d - t) / (d * 0.55), 0, 1) ** 1.4


def pebbles(d, k, seed, lo=62, hi=86):
    r = np.random.default_rng(seed)
    c = Clip(d + 0.3)
    at = np.sort(r.beta(1.1, 2.0, k)) * d
    for i, a in enumerate(at):
        g = r.uniform(0.25, 1) * (1 - 0.65 * a / d)
        c.add(a, stone(r.uniform(lo, hi), r.uniform(0.03, 0.09), i), g)
        c.add(a, tick(600, 5000, 0.004, 100 + i), g)
    return c.y


def m2():
    s = {}
    c = Clip(0.5).add(0, thump(300, 105, 0.030, 0.14), 0.26).add(0, tick(1800, 8000, 0.006, 3), 1.1)
    c.add(0, stone(62, 0.13, 4), 0.42).add(0, stone(81, 0.07, 6), 0.34).add(0.002, reed(74, 0.12, 0.2), 0.3)
    s['stop'] = level(c.y, -16.5)
    # start: a short rush of air and grit upward with a struck pair on top
    t = T(0.5)
    u = t / 0.5
    air = tvlp(filt(rnd(21, len(t)), 250), 600 * 14 ** np.clip(u * 1.5, 0, 1)) * np.sin(np.pi * np.clip(u, 0, 1) ** 0.55) ** 1.3
    c = Clip(0.95).add(0, air, 1.0).add(0, thump(170, 73, 0.05, 0.14), 0.45)
    for i, n in enumerate((62, 69, 74)):
        c.add(0.05 * i, steel(n, 0.16 + 0.08 * i, i), 0.34)
    c.add(0.15, crystal(86, 0.22), 0.18)
    s['start'] = level(c.y, -17.5)
    c = Clip(0.9)
    for i, n in enumerate((66, 69, 74)):
        c.add(i * 0.105, stone(n, 0.09, i), 0.5).add(i * 0.105, crystal(n + 12, 0.10 if i < 2 else 0.2), 0.5).add(i * 0.105, thump(220, 130, 0.02, 0.06), 0.3)
    s['bet'] = level(c.y, -18.5)

    def hit(i):
        h = Clip(0.25).add(0, crystal((78, 81, 86)[i % 3], 0.12), 0.6).add(0, steel((66, 69, 74)[i % 3], 0.08, i % 3), 0.22).add(0, tick(5000, 12000, 0.004, i % 3), 0.35)
        return h.y

    e = Clip(0.8)
    for n, g in ((74, 0.3), (81, 0.5), (86, 0.6), (90, 0.5)):
        e.add(0, crystal(n, 0.34), g)
    a, b = pulses(15, STEP['m2'], hit, e.y)
    s['pay'], s['payend'] = level(a, -19), level(b, -18)
    # credits past 50 move to the counted medals: the same grains, faster, pouring
    c = Clip(1.1)
    r = np.random.default_rng(12)
    for i in range(16):
        c.add(i * 0.042, crystal((74, 78, 81, 86, 90)[i % 5] + (12 if r.random() < 0.3 else 0), 0.09), 0.5 * (1 - 0.02 * i))
    c.add(16 * 0.042, crystal(93, 0.25), 0.5)
    s['count'] = level(c.y, -19.5)
    c = Clip(0.9)
    for i, n in enumerate((81, 78, 81)):
        c.add(i * 0.09, steel(n - 12, 0.12 if i < 2 else 0.24, 2), 0.5).add(i * 0.09, crystal(n, 0.14 if i < 2 else 0.28), 0.5)
    s['replay'] = level(c.y, -19)
    c = Clip(0.4).add(0, crystal(86, 0.09), 1).add(0.07, crystal(90, 0.14), 1)
    s['confirm'] = level(c.y, -18)
    c = Clip(0.5).add(0, reed(81, 0.07, 0.35), 0.8).add(0.085, reed(86, 0.13, 0.35), 0.9).add(0.085, crystal(86, 0.16), 0.4)
    s['nav'] = level(c.y, -17)

    # lantern: the iron handle creaks twice, then one small clear strike
    c = Clip(1.2)
    for k, (f0, f1, d) in enumerate(((560, 820, 0.13), (720, 520, 0.16))):
        t = T(d)
        u = t / d
        p = np.cumsum(38 + 30 * np.sin(np.pi * u)) / SR
        grit = np.clip(np.sin(TAU * p) * 4, 0, 1)
        f = f0 + (f1 - f0) * u
        c.add(0.02 + 0.15 * k, ease((np.sin(TAU * np.cumsum(f) / SR) + 0.5 * np.sin(TAU * np.cumsum(f * 2.71) / SR)) * grit * np.sin(np.pi * u), 0.004), 0.4)
    c.add(0.34, steel(86, 0.4, 9), 0.5).add(0.34, steel(93, 0.25, 10), 0.25)
    s['lantern'] = level(c.y, -16)
    s['rock'] = level(Clip(1.3).add(0, pebbles(0.85, 26, 4)).add(0.0, thump(160, 70, 0.04, 0.16), 0.6).y, -14.5)
    s['quake'] = level(Clip(1.5).add(0, quake(1.4, 3)).add(0, thump(120, 46, 0.08, 0.4), 0.8).add(0.12, pebbles(0.8, 9, 8, 55, 74), 0.25).y, -13)
    s['rumble'] = level(Clip(1.9).add(0, quake(1.8, 30, 300)).y, -17)
    for k, (root, d, dbfs) in {'oreb': (81, 0.5, -17), 'orer': (86, 0.75, -15.5)}.items():
        c = Clip(1.7)
        for i, n in enumerate((0, 5, 9) if k == 'oreb' else (0, 4, 7, 12)):
            c.add(i * 0.035, crystal(root + n, d), 0.6 - 0.08 * i)
        s[k] = level(c.add(0, tick(7000, 13000, 0.02, 5), 0.3).y, dbfs)
    # miss: the only sound that sinks
    c = Clip(1.6)
    t = T(1.1)
    f = hz(50 - 7 * (1 - np.exp(-t / 0.35)))
    c.add(0, ease(filt(saw(f), 0, 900, 2) * fade(t, 1.0), 0.01, 0.2), 0.6)
    for i, n in enumerate((69, 65, 62)):
        c.add(i * 0.17, steel(n, 0.35, i), 0.35)
    c.add(0.34, thump(130, 41, 0.06, 0.4), 0.8).add(0.36, pebbles(0.5, 8, 15, 55, 72), 0.3)
    s['fail'] = level(c.y, -15.5)
    # a lever-time notice during AT: a strike that swells, for the colour steps the bank changes its pitch
    c = Clip(1.2).add(0, thump(200, 73, 0.05, 0.22), 0.7).add(0, tick(2500, 11000, 0.02, 6), 0.6)
    for i, n in enumerate((74, 81, 86)):
        c.add(i * 0.045, steel(n, 0.4, i), 0.4).add(i * 0.045, reed(n, 0.22, 0.2), 0.3)
    c.add(0.135, crystal(93, 0.4), 0.35)
    s['notice'] = level(c.y, -13.5)
    c = Clip(3.4)
    line(c, lambda n, d: steel(n, d), [(0, (74, 78), 2), (1, (71, 74), 2), (2, (69, 73), 2), (3, (62, 69, 74), 6)], 0.35, 0.28)
    line(c, lambda n, d: crystal(n, d), [(3, 86, 5), (3.5, 90, 5), (4, 93, 5)], 0.3, 0.28)
    line(c, lambda n, d: reed(n, d, 0.5, 700), [(0, 50, 1), (1, 47, 1), (2, 45, 1), (3, 38, 5)], 0.55, 0.28)
    s['end'] = level(c.y, -15.5)
    return s


# ---------------------------------------------------------------- machine 3: festival drum, clappers, bells, plucked strings
# scale: D E G A B (no half steps), the dark turn uses E flat
def m3():
    s = {}
    c = Clip(0.5).add(0, taiko(150, 0.12, 0.6), 0.36).add(0, modes(1180, CLAP, 0.06, 2), 0.6).add(0, modes(590, CLAP, 0.11, 3), 0.5).add(0, pluck(74, 0.18), 0.4)
    s['stop'] = level(c.y, -16.5)
    c = Clip(0.9)
    for i, (a, f) in enumerate(((0, 150), (0.085, 150), (0.17, 118))):
        c.add(a, taiko(f, 0.10 + 0.04 * (i == 2), 0.7, i), 0.36 + 0.1 * (i == 2))
    c.add(0.17, suzu(0.24), 0.3).add(0, pluck(69, 0.2), 0.6).add(0.085, pluck(71, 0.2), 0.6).add(0.17, pluck(76, 0.35), 0.8)
    s['start'] = level(c.y, -17)
    c = Clip(1.0)
    for i, n in enumerate((69, 71, 76)):
        c.add(i * 0.12, pluck(n, 0.2 if i < 2 else 0.32, 0.7), 0.75).add(i * 0.12, pluck(n - 12, 0.15), 0.4).add(i * 0.12, modes(1500, CLAP, 0.025, i), 0.2)
    s['bet'] = level(c.y, -18.5)

    def hit(i):
        return Clip(0.3).add(0, pluck((74, 81, 79, 81)[i % 4], 0.12, 0.8), 0.6).add(0, pluck(62, 0.1), 0.3).add(0, suzu(0.04, i % 4, 5200), 0.1).y

    e = Clip(0.8).add(0, suzu(0.3, 8), 0.2).add(0, taiko(150, 0.1), 0.3)
    for n in (74, 81, 86):
        e.add(0, pluck(n, 0.35, 0.8), 0.45)
    a, b = pulses(15, STEP['m3'], hit, e.y)
    s['pay'], s['payend'] = level(a, -18.5), level(b, -18)
    c = Clip(0.9)
    for i, n in enumerate((76, 79, 83)):
        c.add(i * 0.1, pluck(n, 0.16 if i < 2 else 0.35, 0.6), 0.7)
    s['replay'] = level(c.add(0.2, suzu(0.15, 6), 0.1).y, -19)
    c = Clip(0.4).add(0, pluck(83, 0.1, 0.8), 1).add(0.07, pluck(86, 0.18, 0.8), 1)
    s['confirm'] = level(c.y, -18)
    c = Clip(0.5).add(0, modes(1250, CLAP, 0.06, 1), 0.8).add(0.1, modes(1250, CLAP, 0.09, 1), 1).add(0.1, pluck(86, 0.2, 0.9), 0.5)
    s['nav'] = level(c.y, -17)
    # the lamp: clappers once, then bells and an open chord
    c = Clip(2.2).add(0, modes(1180, CLAP, 0.08, 2), 0.9).add(0.13, suzu(0.9, 11), 0.5).add(0.13, taiko(84, 0.35), 0.45)
    for i, n in enumerate((62, 69, 74, 76, 81, 86)):
        c.add(0.13 + 0.018 * i, pluck(n, 0.9, 0.9), 0.6)
    s['lamp'] = level(c.y, -12.5)

    def drums(c, q, beats, g=1.0):
        for b in range(int(beats * 2)):
            if b % 8 in (0, 3, 4, 6):
                c.add(b * q / 2, taiko(76, 0.28), 0.95 * g)
            if b % 8 in (2, 5, 6, 7):
                c.add(b * q / 2, taiko(215, 0.08, 0.9, b), 0.45 * g)
            if b % 4 == 2:
                c.add(b * q / 2, suzu(0.07, b, 5600), 0.45 * g)

    def flute(n, d):
        t = T(d)
        v = n + 0.18 * np.sin(TAU * 5.6 * t) * np.clip((t - 0.1) / 0.15, 0, 1) - 1.2 * np.exp(-t / 0.018)
        p = TAU * np.cumsum(hz(v)) / SR
        return ease(np.sin(p) + 0.32 * np.sin(2 * p) + 0.14 * np.sin(3 * p) + 0.22 * filt(rnd(int(n), len(t)), 2200, 7000, 2), 0.012, 0.03)

    q = 60 / 148
    c = Clip(7.0)
    c.add(0, taiko(70, 0.5), 1)
    drums(c, q, 12)
    line(c, flute, [(0, 74, 1), (1, 76, 0.5), (1.5, 79, 0.5), (2, 81, 1.5), (3.5, 79, 0.5), (4, 83, 1), (5, 81, 0.5), (5.5, 79, 0.5), (6, 76, 2),
                    (8, 79, 0.5), (8.5, 81, 0.5), (9, 83, 0.5), (9.5, 86, 0.5), (10, 88, 2)], 0.55, q)
    line(c, lambda n, d: pluck(n, d * 1.6, 0.6), [(b / 2, (50, 57, 62, 57, 55, 59, 62, 59)[b % 8] + (0 if b < 16 else 2), 0.5) for b in range(24)], 0.55, q)
    for n in (50, 62, 69, 74, 81, 86):
        c.add(12 * q, pluck(n, 1.0, 0.8), 0.5)
    c.add(12 * q, taiko(64, 0.6), 1.2).add(12 * q, suzu(0.9, 15), 1.0).add(12 * q, flute(86, 0.7), 0.4)
    s['big'] = level(c.y, -13)
    q = 60 / 136
    c = Clip(4.2)
    drums(c, q, 6, 0.8)
    line(c, flute, [(0, 69, 0.5), (0.5, 71, 0.5), (1, 74, 1), (2, 76, 0.5), (2.5, 74, 0.5), (3, 71, 1), (4, 74, 0.5), (4.5, 76, 0.5), (5, 79, 1)], 0.55, q)
    line(c, lambda n, d: pluck(n, d * 1.6, 0.6), [(b / 2, (55, 59, 62, 59)[b % 4], 0.5) for b in range(12)], 0.5, q)
    c.add(6 * q, taiko(64, 0.45), 1).add(6 * q, suzu(0.5, 16), 0.7).add(6 * q, flute(81, 0.5), 0.45)
    for n in (50, 62, 69, 74):
        c.add(6 * q, pluck(n, 0.7, 0.8), 0.5)
    s['reg'] = level(c.y, -14)
    c = Clip(3.6)
    line(c, lambda n, d: pluck(n, d * 1.5, 0.5), [(0, (81, 69), 1), (1, (79, 67), 1), (2, (76, 64), 1), (3, (74, 62, 50), 5)], 0.5, 0.32)
    line(c, flute, [(0, 81, 0.9), (1, 79, 0.9), (2, 76, 0.9), (3, 74, 2.6)], 0.3, 0.32)
    c.add(3 * 0.32, taiko(70, 0.5), 0.8).add(3.6 * 0.32, suzu(0.8, 18), 0.5)
    s['end'] = level(c.y, -15.5)
    return s


SETS = dict(m1=m1, m2=m2, m3=m3)


# ---------------------------------------------------------------- listening demos
def scaled(x, db):
    return x * 10 ** (db / 20)


def mech():
    """our CC0 mechanical samples, at the levels of sound-bank.ts (file level + bus)"""
    f = lambda n, db: scaled(load(f'{ROOT}/public/sounds/mech-{n}.mp3').astype(float), db)
    return dict(lever=f('lever', -14), press=[f(f'button-{i}', -18) for i in range(3)], up=[f(f'button-{i}', -24) for i in range(3)], rest=[f(f'brake-{i}', -23) for i in range(3)])


HUM = dict(m1=333.0, m2=222.0, m3=333.0)


def hum(d, stops, base, dbfs=-45):
    """stepping motors: the base and its octave, one third less at each stop"""
    t = T(d)
    p = TAU * np.cumsum(base * np.clip(t / 0.32, 0.05, 1)) / SR
    x = np.sin(p) + 0.35 * np.sin(2 * p + 1)
    g = np.ones(len(t))
    for k, a in enumerate(stops):
        g[int(a * SR):] = (2 - k) / 3
    return x * np.convolve(g, np.ones(960) / 960, 'same') * 10 ** (dbfs / 20) * 1.35


def game(c, at, s, m, key, k, bet=True):
    """one game from the bet; returns when the result sounds"""
    if bet:
        c.add(at, s['bet'])
        c.add(at, m['press'][k % 3])
    lever = at + 0.62
    c.add(lever, m['lever'])
    c.add(lever + 0.004, s['start'])
    press = [lever + x for x in (0.98, 1.30, 1.62)]
    rest = [press[0] + 0.12, press[1] + 0.05, press[2] + 0.09]
    c.add(lever, hum(1.9, [r - lever for r in rest], HUM[key]))
    for i in range(3):
        c.add(press[i], s['stop'])
        c.add(press[i], m['press'][i])
        c.add(press[i] + 0.11, m['up'][(i + 1) % 3])
        c.add(rest[i], m['rest'][i])
    return rest[2] + 0.18


def pay(c, at, s, key, n):
    st = STEP[key]
    body = s['pay'][:int((n - 1) * st * SR)]
    if n > 1:
        c.add(at, ease(body, 0.0005, 0.006))
    c.add(at + (n - 1) * st, s['payend'])
    return at + n * st


def demo(key, s):
    m = mech()
    c = Clip(60)
    e = pay(c, game(c, 0.3, s, m, key, 0), s, key, 8 if key == 'm1' else 9)
    e = game(c, e + 0.6, s, m, key, 1)
    e = game(c, e + 0.5, s, m, key, 2)
    c.add(e, s['replay'])
    e = game(c, e + 0.1, s, m, key, 0, False)
    if key != 'm2':
        c.add(e, s['lamp'])
        e = game(c, e + 1.9, s, m, key, 1)
        c.add(e, s['big'])
        e += len(s['big']) / SR + 0.2
        e = pay(c, game(c, e, s, m, key, 2), s, key, 14 if key == 'm1' else 9)
        c.add(e + 0.35, s['end'])
        e += 0.35 + len(s['end']) / SR
    else:
        e = pay(c, game(c, e + 0.5, s, m, key, 1), s, key, 5)
        c.add(e, s['count'])
        e += 1.1
    return c.y[:int((e + 0.6) * SR)]


def effects(s, names, gap=0.55):
    """single sounds one after another"""
    y = [np.zeros(int(0.2 * SR))]
    for n in names:
        y += [s[n], np.zeros(int(gap * SR))]
    return np.concatenate(y)


def write(name, y):
    os.makedirs(OUT, exist_ok=True)
    with wave.open(OUT + name + '.wav', 'wb') as o:
        o.setnchannels(1)
        o.setsampwidth(2)
        o.setframerate(SR)
        o.writeframes(np.rint(np.clip(y, -1, 1) * 32767).astype('<i2').tobytes())


def mp3(src, dst, *args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', OUT + src + '.wav', '-ar', '44100', '-map_metadata', '-1', *args, dst], check=True)


if __name__ == '__main__':
    only = 'demo' in sys.argv
    for key, make in SETS.items():
        s = {k: trim(x) if k != 'pay' else x for k, x in make().items()}
        for k, x in s.items():
            name = f'o{key[1]}-{k}'
            write(name, x)
            if not only:
                mp3(name, f'{ROOT}/public/sounds/{name}.mp3', '-b:a', '96k' if k in ('big', 'reg', 'end', 'lamp') else '80k')
        write(f'demo-{key}', demo(key, s))
        if key == 'm2':
            write('demo-m2-fx', effects(s, ('lantern', 'rock', 'quake', 'oreb', 'orer', 'rumble', 'notice', 'nav', 'fail', 'end')))
        print(key, len(s), 'sounds', flush=True)
