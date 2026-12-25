"""Pachinko machine #1 (the ship in the ice): its electronic sounds and the music of normal play, computed only.

    python3 tools/synth/p1.py                 out/p1/*.wav, public/sounds/p1-*.mp3 and music/p1-normal.mp3
    python3 tools/synth/p1.py sounds          the effects only
    python3 tools/synth/p1.py voyage|aurora|shanty   one draft of the music: out/p1/normal-<name>.wav

The frame follows machines measured from their line output (docs/research/pachinko-ball-sound.md): the music of normal play
runs on through the draws at 120 a minute, most of it between 400 and 3500 Hz; the figures come to rest with a bright chime
of about 0.4 s and air after it, 6 dB over the music. Notes and timbres are our own. Everything keeps to D E G A B, so that
an effect agrees with whatever chord it falls on. Notes are MIDI numbers, times seconds.
"""
import os
import sys

import numpy as np

import engine
import m2_music as band
from engine import ROOT, SR, T, TAU, filt, hz, saw
from m2_music import Mix, bassline, brass, cymbal, kick, pad, reverb, save, seq, snare, strings
from m3 import memo, tune
from ops import Clip, bell, crystal, ease, fade, level, mp3, pluck, rnd, taiko, thump, trim
import ops

OUT = ROOT + '/out/p1/'
ops.OUT = OUT


# ---------------------------------------------------------------- voices
@memo
def glock(n, d=0.9):
    """steel bar: a clear high strike"""
    t = T(d)
    x = sum(a * np.sin(TAU * hz(n) * r * t + i) * np.exp(-t * 6.9 / (d * k)) for i, (r, a, k) in enumerate(((1, 1, 1), (2.756, 0.45, 0.45), (5.404, 0.22, 0.2))))
    return ease(x, 0.0008, 0.05) * 0.5


@memo
def accordion(n, d):
    """two reeds a little apart, and the bellows behind them"""
    t = T(d + 0.05)
    x = 0
    for c, g in ((-8, 1), (7, 1), (1200, 0.4)):
        a = saw(np.full(len(t), float(hz(n)) * 2 ** (c / 1200)))
        x = x + g * (a - np.roll(a, int(0.22 * SR / hz(n))))
    swell = 0.8 + 0.2 * np.clip(t / 0.12, 0, 1) - 0.15 * t / max(d, 0.3)
    return ease(filt(filt(x, 180, 5200, 2) + 0.5 * filt(x, 900, 2200, 1), 0, 7000, 1) * swell, 0.018, 0.045) * 0.24


@memo
def fiddle(n, d):
    """one bow: the slide into the note, the rosin, a late vibrato, the body of the box"""
    t = T(d + 0.06)
    v = n - 0.5 * np.exp(-t / 0.02) + 0.16 * np.sin(TAU * 5.9 * t) * np.clip((t - 0.16) / 0.2, 0, 1)
    x = saw(hz(v))
    x = filt(x, 190, 6500, 1) + 0.9 * filt(x, 420, 560, 1) + 0.6 * filt(x, 2300, 3400, 1)
    x = x + 0.05 * filt(rnd(int(n), len(t)), 2500, 8000, 2)
    return ease(x * np.clip(t / 0.035, 0, 1), 0.004, 0.05) * 0.3


@memo
def bouzouki(n, d):
    a, b = pluck(n, d, 0.95), pluck(n + 0.06, d, 0.9)
    k = min(len(a), len(b))
    y = a[:k].copy()
    y[int(0.006 * SR):] += 0.8 * b[:k - int(0.006 * SR)]
    return y * 0.55


@memo
def whistle(n, d):
    t = T(d + 0.03)
    v = n + 0.14 * np.sin(TAU * 5.4 * t) * np.clip((t - 0.14) / 0.2, 0, 1) - 0.7 * np.exp(-t / 0.014)
    p = TAU * np.cumsum(hz(v)) / SR
    x = np.sin(p) + 0.2 * np.sin(2 * p) + 0.09 * np.sin(3 * p) + 0.1 * filt(rnd(int(n), len(t)), 2000, 6500, 2)
    return ease(x, 0.014, 0.045) * 0.5


@memo
def arp(n, d=0.24, open_=0.5):
    """a plucked synth: the filter shuts as it dies"""
    t = T(d)
    x = saw(np.full(len(t), float(hz(n)) * 1.003)) + saw(np.full(len(t), float(hz(n)) * 0.997))
    a = np.exp(-t / (0.03 + 0.07 * open_))
    return ease(filt(x, 200, 6000, 2) * a + filt(x, 150, 1100, 2) * (1 - a) * np.exp(-t / 0.12), 0.0015, 0.03) * 0.34


@memo
def choir(n, d):
    """far voices on an open vowel"""
    t = T(d)
    x = sum(saw(hz(n + c / 100 + 0.07 * np.sin(TAU * (4.6 + 0.3 * i) * t + i))) for i, c in enumerate((-9, -2, 5, 11)))
    x = filt(x, 480, 760, 2) + 0.7 * filt(x, 1000, 1250, 2) + 0.25 * filt(x, 2500, 2900, 2)
    return x * np.minimum(np.clip(t / min(0.5, d * 0.3), 0, 1), np.clip((d - t) / min(0.6, d * 0.35), 0, 1)) * 0.3


@memo
def timpani(n, g=1.0):
    return taiko(float(hz(n)), 0.75, 0.25, int(n)) * g


@memo
def march(seed=0, d=0.13):
    """a field drum: wires over a tight skin"""
    t = T(d * 2)
    return ease(filt(rnd(seed + 300, len(t)), 1400, 9000, 1) * np.exp(-t / (d * 0.42)) + 0.45 * np.sin(TAU * 235 * t) * np.exp(-t / 0.035), 0.0006) * 0.7


@memo
def stomp(seed=0):
    return ease(taiko(66, 0.2, 0.5, seed) + 0.35 * filt(rnd(seed + 60, int(0.2 * 1.7 * SR) + 1)[:len(taiko(66, 0.2, 0.5, seed))], 200, 1500, 1) * np.exp(-T(0.34)[:len(taiko(66, 0.2, 0.5, seed))] / 0.03))


@memo
def shaker(d=0.05, seed=0):
    t = T(d * 3)
    return ease(filt(rnd(seed + 500, len(t)), 5200, 13000, 2) * np.clip(t / 0.012, 0, 1) * np.exp(-t / d), 0.001) * 0.8


band.VOICES = band.VOICES + (glock, accordion, fiddle, bouzouki, whistle, arp, choir, timpani, march, stomp, shaker)
CH = dict(G=(43, 55, 59, 62, 67), D=(38, 57, 62, 66, 69), Em=(40, 55, 59, 64, 67), C=(36, 55, 60, 64, 67), Bm=(35, 54, 59, 62, 66), Am=(45, 57, 60, 64, 69))


# share of the energy in six wide bands: between the three machines measured, whose sound comes from small speakers
EDGES = (30, 150, 400, 1200, 3500, 6000, 14000)
SHARE = (0.12, 0.12, 0.37, 0.31, 0.05, 0.03)


def balance(y, dbfs=-17.0):
    """broad tone balance toward SHARE, then the loudness of the other tracks"""
    f = np.fft.rfftfreq(y.shape[1], 1 / SR) + 0.1
    X = np.fft.rfft(y)
    P = (np.abs(X) ** 2).sum(0)
    mid = np.log([np.sqrt(a * b) for a, b in zip(EDGES, EDGES[1:])])
    G = np.zeros(6)
    for _ in range(6):
        q = np.array([(P * 10 ** (np.interp(np.log(f), mid, G) / 10))[(f >= a) & (f < b)].sum() for a, b in zip(EDGES, EDGES[1:])])
        G = np.clip(G + 10 * np.log10(np.array(SHARE) / (q / q.sum())), -9, 9)
    y = np.fft.irfft(X * 10 ** (np.interp(np.log(f), mid, G) / 20), y.shape[1])
    y *= 10 ** (dbfs / 20) / np.sqrt((y ** 2).mean())
    c = 10 ** (-1 / 20)
    return np.tanh(y / c) * c


# ---------------------------------------------------------------- music: three drafts for normal play, 32 bars at 120 (64 s)
def voyage():
    """the voyage: strings that row on in eighths, a field drum, horns and then the whole section on the tune"""
    q = 0.5
    roots = 'Em C G D Em C D D  G D Em C G D C D  Em Bm C G Am Em C D  G D Em C G D C D'.split()
    t0 = tune('-:4 | -:2 64:1 67:1 | 71:3 69:1 | 69:4 | -:2 64:1 67:1 | 71:2 74:2 | 69:4 | -:2 62:1 64:1', 32)
    t1 = tune('67:1.5 69:.5 71:1 74:1 | 69:3 67:.5 69:.5 | 71:1.5 69:.5 67:1 64:1 | 67:3 62:.5 64:.5 | 67:1.5 69:.5 71:1 74:1 | 76:2 74:1 69:1 | 71:1.5 69:.5 67:1 71:1 | 69:3 -:1', 32)
    t2 = tune('76:3 74:1 | 71:3 69:1 | 67:1.5 69:.5 71:1 74:1 | 71:3 -:1 | 76:2 74:1 76:1 | 79:2 76:1 74:1 | 71:1 74:1 76:1 79:1 | 74:3 -:1', 32)
    t3 = tune('79:1.5 81:.5 83:1 86:1 | 81:3 79:.5 81:.5 | 83:1.5 81:.5 79:1 76:1 | 79:3 74:.5 76:.5 | 79:1.5 81:.5 83:1 86:1 | 88:2 86:1 81:1 | 83:1 81:.5 79:.5 76:1 79:1 | 81:3 -:1', 32)

    def body(m):
        for bar, r in enumerate(roots):
            o, part = bar * 4, bar // 8
            low, *tri = CH[r]
            row = (0, 2, 1, 2, 3, 2, 1, 2)
            for k in range(8):
                m.add((o + k / 2) * q, strings(tri[row[k]], 0.2, 3400, 0.012), 0.5 if k % 4 == 0 else 0.36, -0.4, 0.25)
                part and m.add((o + k / 2) * q, strings(low + 12 if low < 43 else low, 0.2, 1500, 0.012), 0.42 if k % 2 == 0 else 0.26, 0.35, 0.15)
            m.add(o * q, strings(low if low > 37 else low + 12, 1.95, 900, 0.08), 0.6, 0.2, 0.15)
            for j, n in enumerate(tri[:3]):
                m.add(o * q, pad(n, 2.3, 1400), 0.42, -0.5 + 0.5 * j, 0.35)
            roll = ((0, 1), (1, 0.5), (1.5, 0.5), (2, 0.9), (2.5, 0.35), (3, 0.6), (3.25, 0.35), (3.5, 0.6), (3.75, 0.35)) if part else ((0, 0.6), (2, 0.5), (3, 0.3), (3.5, 0.35))
            for k, (b, g) in enumerate(roll):
                m.add((o + b) * q, march(k), 0.34 * g, 0.15, 0.2)
            if bar % 2 == 0 or part == 3:
                m.add(o * q, timpani(low if low > 37 else low + 12), 0.5, -0.1, 0.25)
            if bar % 8 == 7:
                for k in range(4):
                    m.add((o + 2 + k / 2) * q, timpani(38 if k % 2 else 43), 0.3 + 0.08 * k, -0.1, 0.25)
            if bar % 8 == 0 and part:
                m.add(o * q, cymbal(0.6, bar % 3, 2800), 0.34, 0.3, 0.2)
            if part in (1, 3):
                for k in (0, 3, 6):
                    m.add((o + k / 2) * q, glock(tri[(k // 3 + bar) % 4] + 24, 0.7), 0.10, 0.5, 0.5)
        seq(m, brass, t0, 0.55, q, 0, 0, 0.1, 0.4)
        seq(m, brass, t1, 0.62, q, 32, 0, 0.1, 0.35)
        seq(m, brass, t1, 0.28, q, 32, -12, -0.1, 0.35)
        seq(m, strings, t2, 0.78, q, 64, 0, -0.1, 0.4)
        seq(m, strings, t2, 0.4, q, 64, -12, 0.2, 0.4)
        seq(m, strings, t3, 0.66, q, 96, 0, -0.15, 0.4)
        seq(m, brass, t3, 0.5, q, 96, -12, 0.15, 0.35)
    return balance(band.render(body, 128, q, 1.8, 0.6, 0.7))


def aurora():
    """the aurora: a soft beat, plucked synth running in sixteenths, wide chords that breathe with it, far voices"""
    q = 0.5
    roots = 'Em C G D Em C G D  C D Em G C D Em D  Am Em C D Am Em C D  C D Em G C D G D'.split()
    t1 = tune('76:1.5 74:.5 71:2 | -:1 69:1 71:1 74:1 | 71:1.5 69:.5 67:2 | -:1 69:1 71:1 69:1 | 76:1.5 79:.5 76:2 | -:1 74:1 71:1 69:1 | 67:1 69:1 71:2 | 69:3 -:1', 32)
    t3 = tune('79:1.5 76:.5 74:1 76:1 | 81:3 79:1 | 83:1.5 81:.5 79:1 76:1 | 74:3 -:1 | 79:1.5 76:.5 74:1 76:1 | 81:2 83:1 86:1 | 83:3 81:1 | 79:2 81:2', 32)

    def body(m):
        for bar, r in enumerate(roots):
            o, part = bar * 4, bar // 8
            low, *tri = CH[r]
            run = (0, 2, 3, 1, 2, 3, 0, 2, 3, 2, 1, 3, 2, 0, 3, 2)
            for k in range(16):
                n = tri[run[(k + 5 * (bar % 2)) % 16]] + 12
                op = 0.35 + 0.45 * (0.5 - 0.5 * np.cos(TAU * (bar + k / 16) / 8))
                m.add((o + k / 4) * q, arp(n, 0.24, round(op, 1)), (0.42 if k % 4 == 0 else 0.30), 0.45 * np.sin(k * 0.9), 0.35)
            for b in range(4):
                # the chord ducks under each beat
                for j, n in enumerate(tri):
                    m.add((o + b + 0.18) * q, pad(n, 0.62, 2200), 0.30 if part != 2 else 0.2, -0.6 + 0.4 * j, 0.4)
                if part or bar >= 4:
                    m.add((o + b) * q, kick(), 0.52 if part != 2 else 0.32, 0, 0.02)
                m.add((o + b + 0.5) * q, shaker(0.035, b), 0.26, 0.3, 0.05)
                part in (1, 3) and m.add((o + b + 0.5) * q, cymbal(0.05, b), 0.12, -0.3)
                if part in (1, 3) and b % 2:
                    m.add((o + b) * q, snare(b), 0.26, 0, 0.35)
                for h in (0.5, 0.75) if b % 2 else (0, 0.5):
                    m.add((o + b + h) * q, bassline(low if low > 37 else low + 12, 0.2), 0.36, 0, 0.02)
            for j, n in enumerate(tri[1:3]):
                m.add(o * q, choir(n + 12, 2.2), 0.34 if part in (0, 2) else 0.2, 0.5 - j, 0.6)
            for k in (2, 7, 11):
                m.add((o + k / 4) * q, glock(tri[(k + bar) % 4] + 24, 0.8), 0.075, 0.7 - 0.2 * k / 3, 0.7)
        seq(m, glock, [(b, n, 1.6) for b, n, _ in t1], 0.34, q, 0, 12, 0.1, 0.6)
        seq(m, band.epiano, [(b, n, max(d, 1.5)) for b, n, d in t1], 0.44, q, 0, 0, 0, 0.4)
        seq(m, band.lead, t1, 0.34, q, 32, 0, 0, 0.45)
        seq(m, choir, [(b, n, max(d, 1)) for b, n, d in t1], 0.55, q, 64, 0, 0, 0.6)
        seq(m, band.lead, t3, 0.36, q, 96, 0, 0, 0.45)
        seq(m, strings, t3, 0.36, q, 96, 0, 0.25, 0.45)
    return balance(band.render(body, 128, q, 2.2, 0.6, 0.6))


def shanty():
    """the crew's song: squeeze-box and fiddle over stamping feet, a plucked long-necked lute keeping the time"""
    q = 0.5
    roots = 'G G C D G Em C D  G D Em C G D C G  Em Em C G Em Bm C D  G D Em C G D C G'.split()
    t0 = tune('67:.75 69:.25 71:1 74:.75 71:.25 69:1 | 67:.75 69:.25 71:1 74:2 | 76:.75 74:.25 71:1 67:.75 69:.25 71:1 | 69:3 -:1 |'
              '67:.75 69:.25 71:1 74:.75 71:.25 69:1 | 67:.75 71:.25 76:1 74:2 | 76:.75 79:.25 76:1 74:.75 71:.25 67:1 | 69:3 -:1', 32)
    t1 = tune('74:1 79:1 79:.75 81:.25 79:1 | 81:1 78:1 74:2 | 76:1 79:1 83:.75 81:.25 79:1 | 76:3 -:1 | 74:1 79:1 79:.75 81:.25 83:1 | 81:1 86:1 81:2 | 79:.75 81:.25 79:1 76:.75 74:.25 76:1 | 79:3 -:1'.replace('78', '79'), 32)
    t2 = tune('76:1.5 74:.5 71:2 | 76:.75 79:.25 76:1 74:2 | 76:1.5 79:.5 76:1 74:1 | 71:3 -:1 | 76:1.5 74:.5 71:1 67:1 | 66:1 71:1 74:2 | 76:.75 74:.25 71:1 67:1 71:1 | 69:3 -:1'.replace('66', '67'), 32)

    def body(m):
        for bar, r in enumerate(roots):
            o, part = bar * 4, bar // 8
            low, *tri = CH[r]
            for b in range(4):
                if part != 2 or b % 2 == 0:
                    m.add((o + b) * q, stomp(b), 0.5 if b % 2 == 0 else 0.3, 0, 0.12)
                if b % 2 and part:
                    for s in range(3):
                        m.add((o + b) * q + 0.007 * s, march(20 + s + b, 0.05), 0.2, -0.5 + 0.5 * s, 0.3)
                m.add((o + b + 0.75) * q, shaker(0.03, b), 0.24, 0.4, 0.05)
                m.add((o + b) * q, shaker(0.045, b + 4), 0.18, 0.4, 0.05)
                # the lute: root on the beat, chord on its last quarter
                m.add((o + b) * q, bouzouki((low if low > 37 else low + 12) + (12 if b % 2 else 0), 0.5), 0.46, -0.35, 0.12)
                for j, n in enumerate(tri[1:]):
                    m.add((o + b + 0.5 + 0.02 * j) * q, bouzouki(n, 0.4), 0.18, -0.35, 0.12)
                    b % 2 and m.add((o + b + 0.75) * q, bouzouki(n, 0.3), 0.13, -0.35, 0.12)
                m.add((o + b) * q, bassline((low if low > 37 else low + 12) + (7 if b == 2 and r != 'C' else 0), 0.32), 0.30, 0, 0.03)
            for n in tri[:3]:
                m.add(o * q, accordion(n, 1.9), 0.17 if part != 2 else 0.24, 0.35, 0.25)
        seq(m, accordion, t0, 0.62, q, 0, 0, 0.15, 0.25, 0.92)
        seq(m, fiddle, t1, 0.62, q, 32, 0, -0.15, 0.35, 0.95)
        seq(m, accordion, t1, 0.36, q, 32, -12, 0.3, 0.25, 0.92)
        seq(m, whistle, t2, 0.66, q, 64, 12, 0, 0.45, 0.95)
        seq(m, fiddle, t2, 0.4, q, 64, 0, -0.3, 0.4)
        seq(m, fiddle, t1, 0.55, q, 96, 0, -0.25, 0.35, 0.95)
        seq(m, accordion, t1, 0.5, q, 96, 0, 0.25, 0.25, 0.92)
        seq(m, whistle, t1, 0.34, q, 96, 12, 0, 0.45, 0.95)
    return balance(band.render(body, 128, q, 1.1, 0.5, 0.6))


MUSIC = dict(voyage=voyage, aurora=aurora, shanty=shanty)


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
    PICK = 'voyage'
    for k in names:
        if k == 'sounds':
            for n, y in sounds().items():
                ops.write(n, y)
                mp3(n, f'{ROOT}/public/sounds/p1-{n}.mp3', '-b:a', '96k')
                print(n, f'{len(y) / SR:.2f}s')
            continue
        y = MUSIC[PICK if k == 'normal' else k]()
        save(f'{OUT}normal-{PICK if k == "normal" else k}.wav', y)
        if k == 'normal':
            save(f'{ROOT}/public/sounds/music/p1-normal.mp3', y, '-ar', '44100', '-b:a', '160k')
        print(k, f'{y.shape[1] / SR:.1f}s peak {np.abs(y).max():.2f}')
