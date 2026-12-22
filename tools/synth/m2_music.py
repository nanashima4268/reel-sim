"""Machine #2's music for normal play and the CZ, computed only (no recording goes in).

    python3 tools/synth/m2_music.py [name...]              out/m2/m2-*.wav and .mp3
    python3 tools/synth/m2_music.py heard normal_a cz_a    out/m2/heard-*.mp3: a stretch of play at the machine's own levels

The frame follows six medalless AT machines (docs/research/sound-m2-music.md): normal play is quiet, sustained and full of
gaps, 8 to 18 dB under the CZ; the CZ is dense and even, a band with strings and brass at about 160 a minute, or an
orchestra at 110. Tunes, riffs and sounds are our own. Chords leave the third out and the tunes keep to D E G A Bb C, so
they agree with the o2-* and m2-* sounds (D). Notes are MIDI numbers, times seconds.
"""
import os
import subprocess
import sys

import numpy as np

import engine
from engine import ROOT, SR, T, TAU, filt, hz, saw
from measure import load
from ops import SETS, Clip, ease, game, mech, pluck, rnd, trim
from m3 import memo, tune

OUT = ROOT + '/out/m2/'
rng = lambda s: np.random.default_rng(s)


# ---------------------------------------------------------------- stereo mixing
class Mix:
    def __init__(s, d):
        s.l, s.r, s.w = Clip(d), Clip(d), Clip(d)  # left, right, and what goes to the room

    def add(s, at, x, g=1.0, pan=0.0, room=0.0):
        a = (pan + 1) * np.pi / 4
        s.l.add(at, x, g * np.cos(a) * 1.414)
        s.r.add(at, x, g * np.sin(a) * 1.414)
        room and s.w.add(at, x, g * room)
        return s


def reverb(x, d, seed, top=6500):
    """a hall: noise that dies away, darker with time"""
    t = T(d * 1.3)
    ir = filt(rnd(seed, len(t)), 180, top, 1) * np.exp(-t * 6.9 / d) * np.clip(t / 0.012, 0, 1)
    ir /= np.sqrt((ir ** 2).sum())
    n = len(x) + len(ir)
    return np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)[:len(x)]


def render(body, beats, q, hall, wet, air, dbfs=-17.0):
    """a loop without a seam: the tail and the room fold back onto the start; air = how much is added above 2.5 kHz"""
    engine.R.bit_generator.state = rng(11).bit_generator.state  # waves start at random phases: always the same ones
    for f in VOICES:
        f.cache_clear()
    n = int(round(beats * q * SR))
    m = Mix(beats * q + 5)
    body(m)
    out = []
    for i, c in enumerate((m.l, m.r)):
        y = c.y + wet * reverb(m.w.y, hall, 70 + i)
        z = y[:n].copy()
        z[:len(y) - n] += y[n:]
        z = filt(z, 58, 15000, 3)
        out.append(z + air * filt(z, 2500, 15000, 1))
    y = np.stack(out)
    y *= 10 ** (dbfs / 20) / np.sqrt((y ** 2).mean())
    c = 10 ** (-1 / 20)
    return np.tanh(y / c) * c


# ---------------------------------------------------------------- voices
@memo
def guitar(n, d, mute=False, seed=0):
    """distorted power chord (root, fifth, octave): strings into a driven amplifier and a speaker box"""
    x = sum(pluck(n + k, max(d, 0.3) * (0.5 if mute else 3), 0.95)[:int(d * SR) + 1] * g for k, g in ((0, 1), (7, 0.8), (12, 0.6)))
    if mute:
        x = x * np.exp(-np.arange(len(x)) / SR / 0.06)
    x = filt(x, 100, 5000, 1)
    x = np.tanh(14 * x / (np.abs(x).max() + 1e-9) + 0.25) - np.tanh(0.25)
    x = filt(filt(x, 85, 5200, 3) + 0.5 * filt(x, 1800, 3800, 1), 80, 6500, 1)
    return ease(x, 0.001, 0.03) * 0.5


@memo
def strings(n, d, bright=3200, attack=0.05):
    """a section: seven bows, each a little out of tune, with their own vibrato"""
    t = T(d + 0.12)
    x = 0
    for i, c in enumerate((-13, -8, -3, 0, 4, 9, 14)):
        v = 1 + 0.0035 * np.sin(TAU * (5 + 0.23 * i) * t + i) * np.clip(t / 0.25, 0, 1)
        x = x + saw(hz(n) * 2 ** (c / 1200) * v)
    return ease(filt(x, 160, bright, 2) * np.clip(t / attack, 0, 1) * np.clip((d + 0.12 - t) / 0.12, 0, 1), 0.002, 0.03) * 0.16


@memo
def brass(n, d, g=1.0):
    """horns: the brightness follows the breath"""
    t = T(d + 0.08)
    x = sum(saw(np.full(len(t), float(hz(n))) * 2 ** (c / 1200)) for c in (-7, 0, 6))
    e = np.clip(t / 0.035, 0, 1) * np.clip((d + 0.08 - t) / 0.08, 0, 1)
    a = np.clip(t / 0.06, 0, 1) * (0.55 + 0.45 * np.exp(-t / 0.25))
    return ease((filt(x, 90, 900, 2) * (1 - a) + filt(x, 90, 3600 * g, 2) * a) * e, 0.002, 0.02) * 0.24


@memo
def lead(n, d):
    """singing synth lead over the band"""
    t = T(d + 0.1)
    v = n + 0.22 * np.sin(TAU * 5.8 * t) * np.clip((t - 0.15) / 0.2, 0, 1) - 0.8 * np.exp(-t / 0.02)
    x = saw(hz(v)) + saw(hz(v + 0.07)) + 0.6 * saw(hz(v - 12))
    return ease(np.tanh(1.5 * filt(x, 200, 4800, 2)) * np.clip((d + 0.1 - t) / 0.1, 0, 1), 0.004, 0.03) * 0.32


@memo
def bassline(n, d):
    t = T(d)
    x = filt(saw(np.full(len(t), float(hz(n)))), 0, 900, 2) + 0.6 * np.sin(TAU * hz(n) * t)
    return ease(np.tanh(1.8 * x) * np.exp(-t / 0.6), 0.003, min(0.04, d / 3)) * 0.6


@memo
def kick(d=0.28):
    t = T(d)
    x = np.tanh(2.2 * np.sin(TAU * np.cumsum(50 + 130 * np.exp(-t / 0.018)) / SR) * np.exp(-t / 0.10))
    return ease(x + 0.5 * filt(rnd(3, len(t)), 2500, 7000, 2) * np.exp(-t / 0.004), 0.0005)


@memo
def snare(seed=0, d=0.35):
    t = T(d)
    n = filt(rnd(seed + 40, len(t)), 700, 10000, 1)
    x = 1.3 * n * np.exp(-t / 0.075) + 0.8 * np.sin(TAU * np.cumsum(185 + 90 * np.exp(-t / 0.012)) / SR) * np.exp(-t / 0.055)
    return ease(np.tanh(1.8 * x), 0.0005) * 0.8


@memo
def tom(f, d=0.4):
    t = T(d)
    return ease(np.tanh(2 * np.sin(TAU * np.cumsum(f * (1 + 0.6 * np.exp(-t / 0.03))) / SR) * np.exp(-t / 0.13)) + 0.3 * filt(rnd(int(f), len(t)), 400, 4000, 1) * np.exp(-t / 0.02), 0.0005)


@memo
def cymbal(d, seed=0, lo=4500):
    """hi-hat when short, crash when long"""
    t = T(d * 3)
    m = sum(np.sign(np.sin(TAU * f * t + i)) for i, f in enumerate((523, 811, 1187, 1531, 2017, 2741)))
    x = filt(rnd(seed + 90, len(t)) * 1.6 + 0.16 * m, lo, 15000, 2)
    return ease(x * np.exp(-t / d), 0.0008, 0.03)


@memo
def drum(f, d):
    """orchestral bass drum / timpani"""
    t = T(d * 1.6)
    x = sum(g * np.sin(TAU * f * r * (1 + 0.04 * np.exp(-t / 0.05)) * t) * np.exp(-t * k / d) for r, g, k in ((1, 1, 3), (1.5, 0.5, 4), (1.99, 0.35, 6)))
    return ease(np.tanh(1.5 * x) + 0.3 * filt(rnd(int(f * 3), len(t)), 150, 2500, 1) * np.exp(-t / 0.025), 0.001)


@memo
def epiano(n, d):
    """electric piano: a soft tine"""
    t = T(d)
    p = TAU * hz(n) * t
    x = np.sin(p + 1.1 * np.exp(-t / 0.35) * np.sin(p)) + 0.22 * np.sin(p + 0.8 * np.exp(-t / 0.06) * np.sin(14 * p))
    return ease(x * np.exp(-t / (0.9 * 2 ** ((60 - n) / 24))), 0.003, 0.08) * 0.5


@memo
def pad(n, d, top=1500):
    t = T(d)
    x = sum(saw(np.full(len(t), float(hz(n))) * 2 ** (c / 1200) * (1 + 0.0015 * np.sin(TAU * 0.4 * t + c))) for c in (-9, -3, 4, 10))
    return filt(x, 120, top, 2) * np.minimum(np.clip(t / (d * 0.3), 0, 1), np.clip((d - t) / (d * 0.35), 0, 1)) * 0.16


@memo
def breath(d, seed, lo=300, hi=2400):
    """air moving through the tunnel"""
    t = T(d)
    return filt(rnd(seed, len(t)), lo, hi, 1) * np.sin(np.pi * t / d) ** 2


VOICES = (guitar, strings, brass, lead, bassline, kick, snare, tom, cymbal, drum, epiano, pad, breath)


def seq(m, voice, notes, g, q, at=0.0, up=0, pan=0.0, room=0.0, gate=1.0):
    for b, n, d in notes:
        m.add((at + b) * q, voice(n + up, round(d * q * gate, 4)), g, pan, room)


# ---------------------------------------------------------------- CZ
def cz_a():
    """band and strings: 160, palm-muted guitars under a bowed figure, horns, a full drum kit (32 bars, 48 s)"""
    q = 60 / 160
    R = dict(D=38, C=36, Bb=34, G=31, A=33, E=40)
    roots = 'D D C C Bb Bb C A  D D C C Bb Bb A A  G G D D Bb C D D  D D C C Bb Bb C A'.split()
    # verse: the horns call, the strings answer; then the lead takes over
    horn = tune('62:1.5 64:.5 67:2 | -:4 | 64:1.5 67:.5 69:2 | -:4 | 70:2 69:1 67:1 | 69:2 -:2 | 67:1.5 69:.5 72:2 | 69:3 -:1', 32)
    m1 = tune('74:1.5 72:.5 69:1 74:1 | 76:3 74:1 | 72:1.5 69:.5 67:1 72:1 | 74:3 -:1 | 70:1 72:1 74:1 79:1 | 81:2 79:1 76:1 | 76:1.5 74:.5 72:1 69:1 | 69:3 -:1', 32)
    m2 = tune('79:2 81:1 82:1 | 81:2 79:1 76:1 | 74:3 76:1 | 81:4 | 82:2 81:1 79:1 | 79:2 81:1 84:1 | 81:4 | -:4', 32)
    m3 = tune('86:1.5 84:.5 81:1 79:1 | 81:3 79:1 | 84:1.5 81:.5 79:1 76:1 | 79:3 -:1 | 82:1.5 81:.5 79:1 82:1 | 81:2 79:1 74:1 | 76:1 79:1 81:1 84:1 | 81:4', 32)

    def body(m):
        for bar, r in enumerate(roots):
            o, part, n = bar * 4, bar // 8, R[r]
            half = part == 2 and bar < 22
            riff = (0, 1, 1, 0, 1, 1, 0, 1) if not half else (0, None, 1, None, 1, None, 1, None)  # 0 open, 1 muted
            for k, a in enumerate(riff):
                if a is not None:
                    d = round(q * (0.75 if a == 0 else 0.45), 4)
                    for pan, s in ((-0.75, 0), (0.75, 1)):
                        m.add((o + k / 2) * q + 0.006 * s, guitar(n + 12, d, a == 1, s), 0.30 if a == 0 else 0.26, pan, 0.05)
                m.add((o + k / 2) * q, bassline(n if n > 33 else n + 12, round(q * 0.46, 4)), 0.24)
            fill = bar % 8 == 7
            for k in range(16):
                b = (o + k / 4) * q
                if fill and k >= 8:
                    m.add(b, tom((190, 160, 130, 100)[(k - 8) // 2]), 0.42, (-0.5, -0.2, 0.2, 0.5)[(k - 8) // 2], 0.15)
                    k % 4 == 0 and m.add(b, kick(), 0.84)
                    continue
                if k in ((0, 6, 8, 10, 14) if not half else (0, 10)):
                    m.add(b, kick(), 0.87)
                if k in ((4, 12) if not half else (8,)):
                    m.add(b, snare(k), 0.64, 0, 0.22)
                if k % 2 == 0:
                    m.add(b, cymbal(0.035 if k % 4 else 0.07, k), 0.28 if k % 4 == 0 else 0.14, 0.35)
                if part in (1, 3) and k % 4 == 0:
                    m.add(b, cymbal(0.16, k, 3500), 0.20, -0.4)
            bar % 4 == 0 and m.add(o * q, cymbal(0.7, bar % 3, 2800), 0.48, -0.3 if bar % 8 else 0.3, 0.1)
            # the bowed figure in sixteenths keeps the pulse up
            fig = (0, 7, 12, 7, 14, 12, 7, 12)
            for k in range(16):
                m.add((o + k / 4) * q, strings(n + 24 + fig[k % 8], round(q * 0.22, 4), 4200, 0.01), 0.30 if k % 4 == 0 else 0.22, -0.45, 0.2)
            for j, nn in enumerate((n + 24, n + 31, n + 36)):
                m.add(o * q, strings(nn, 4 * q, 2600, 0.09), 0.15 if part != 2 else 0.24, 0.5 - 0.2 * j, 0.3)
        seq(m, brass, horn, 0.52, q, 0, 0, 0.1, 0.3)
        seq(m, brass, horn, 0.3, q, 0, -12, -0.1, 0.3)
        for i, tn in ((1, m1), (2, m2), (3, m3)):
            if i == 2:
                seq(m, strings, tn, 0.62, q, i * 32, 0, -0.1, 0.4)
                seq(m, brass, tn, 0.40, q, i * 32, -12, 0.2, 0.35)
            else:
                seq(m, lead, tn, 0.44, q, i * 32, 0, 0, 0.3)
                seq(m, strings, tn, 0.36, q, i * 32, 0, 0.3, 0.3)
                seq(m, brass, tn, 0.24, q, i * 32, -12, -0.2, 0.3)
    return render(body, 128, q, 1.3, 0.5, 1.1)


def cz_b():
    """orchestra: 110, low bowed pulse, big drums far apart, horns that swell (20 bars, 44 s)"""
    q = 60 / 110
    R = dict(D=38, C=36, Bb=34, G=43, A=33)
    roots = 'D D Bb Bb C C D D  D D Bb Bb G G A A  Bb C D A'.split()
    m1 = tune('62:3 64:1 | 69:4 | 70:3 69:1 | 67:2 64:2 | 67:3 69:1 | 72:2 67:2 | 69:4 | -:4', 32)
    m2 = tune('74:3 76:1 | 81:3 79:1 | 82:2 81:1 79:1 | 79:2 74:2 | 79:2 81:1 82:1 | 84:2 82:1 79:1 | 81:4 | -:1 81:1 82:1 84:1', 32)
    m3 = tune('86:2 84:1 82:1 | 84:2 82:1 79:1 | 81:4 | -:4', 16)

    def body(m):
        for bar, r in enumerate(roots):
            o, n, late = bar * 4, R[r], bar >= 8
            low = n if n < 40 else n - 12
            for k in range(8):
                acc = k in (0, 3, 6)
                m.add((o + k / 2) * q, strings(low + 12, round(q * 0.4, 4), 1900, 0.012), 0.62 if acc else 0.38, 0.35, 0.15)
                m.add((o + k / 2) * q, strings(low + 24 + (0, 7, 5, 7)[k % 4], round(q * 0.36, 4), 3200, 0.012), 0.36 if acc else 0.24, -0.4, 0.25)
                if late:
                    for h in (0, 0.25):
                        m.add((o + k / 2 + h) * q, strings(low + 36 + (0, 2, 7, 2)[(2 * k + int(h * 4)) % 4], round(q * 0.2, 4), 5000, 0.008), 0.2, -0.6, 0.3)
            for k, g in ((0, 1.0), (1.5, 0.6), (3, 0.7), (3.5, 0.5)) if late else ((0, 1.0), (3, 0.6)):
                m.add((o + k) * q, drum(52, 0.9), 0.62 * g, -0.1, 0.35)
                m.add((o + k) * q, drum(hz(low + 12), 0.6), 0.3 * g, 0.3, 0.3)
            for k in range(8):
                m.add((o + k / 2) * q, cymbal(0.03, k, 6500), 0.14, 0.5)
            late and m.add((o + 2) * q, snare(2, 0.5), 0.45, 0.1, 0.5)
            m.add(o * q, brass(low + 12, 3.4 * q, 0.6), 0.36, 0.25, 0.4)
            m.add(o * q, brass(low + 19, 3.4 * q, 0.6), 0.28, 0.35, 0.4)
            if bar % 4 == 0:
                m.add(o * q, cymbal(1.0, bar % 3, 2500), 0.45, 0.2, 0.3)
            if bar % 8 == 7:
                for k in range(8):
                    m.add((o + 2 + k / 4) * q, tom(80 + 6 * k, 0.4), 0.22 + 0.05 * k, -0.3 + 0.08 * k, 0.35)
        seq(m, brass, m1, 0.6, q, 0, 0, 0, 0.5)
        seq(m, strings, m2, 0.62, q, 32, 0, -0.2, 0.5)
        seq(m, brass, m2, 0.46, q, 32, -12, 0.2, 0.5)
        seq(m, strings, m3, 0.7, q, 64, 0, -0.2, 0.5)
        seq(m, brass, m3, 0.55, q, 64, -12, 0.2, 0.5)
    return render(body, 80, q, 2.2, 0.8, 0.5)


# ---------------------------------------------------------------- normal play
def normal_a():
    """a stage at rest: 84, slow air and strings, a few notes of electric piano with room between them (24 bars, 69 s)"""
    q = 60 / 84
    ch = dict(D=(38, 57, 62, 64), G=(43, 55, 62, 69), C=(36, 55, 60, 67), A=(33, 57, 64, 67), Bb=(34, 58, 62, 69))
    roots = 'D D G G D D A A  D D C C G G A A  Bb Bb C C D D A A'.split()
    m1 = tune('-:1 69:.5 74:.5 76:2 | -:4 | -:1 67:.5 69:.5 74:2 | -:2 72:1 69:1 | -:1 69:.5 74:.5 79:1.5 76:.5 | 74:2 -:2 | -:1 64:.5 67:.5 69:2 | -:4', 32)
    m2 = tune('-:1 69:.5 74:.5 76:2 | -:2 81:1 79:1 | 76:2 -:2 | -:4 | -:1 74:.5 76:.5 79:1 74:1 | -:4 | -:1 69:.5 67:.5 64:2 | -:4', 32)
    m3 = tune('-:1 74:1 72:1 70:1 | -:4 | -:1 72:.5 76:.5 79:2 | -:4 | -:1 81:1 79:.5 76:.5 74:1 | -:4 | 69:3 -:1 | -:4', 32)

    def body(m):
        for bar in range(0, 24, 2):
            low, *tri = ch[roots[bar]]
            o = bar * 4 * q
            for j, n in enumerate(tri):
                m.add(o, pad(n, 7.0 * q, 1500), 0.55, -0.5 + 0.5 * j, 0.5)
            m.add(o, pad(low + 12, 7.4 * q, 500), 0.8, 0, 0.1)
            m.add(o, epiano(low + 12, 3 * q), 0.42, -0.1, 0.3)
            m.add(o + 4 * q, epiano(low + 19, 2 * q), 0.22, 0.1, 0.3)
            m.add(o + 5.5 * q, breath(3.2, bar), 0.35, 0.4 if bar % 4 else -0.4, 0.4)
        for i, tn in enumerate((m1, m2, m3)):
            for b, n, d in tn:
                m.add((i * 32 + b) * q, epiano(n, 2.4), 0.5, 0.15, 0.6)
                m.add((i * 32 + b) * q + 0.75 * q, epiano(n, 1.6), 0.13, -0.6, 0.6)
    return render(body, 96, q, 2.6, 0.9, 1.0)


def normal_b():
    """a stage on the move: 90, the same quiet air with a soft beat and a low pulse (24 bars, 64 s)"""
    q = 60 / 90
    ch = dict(D=(38, 57, 62, 64), G=(43, 55, 62, 69), C=(36, 55, 60, 67), A=(33, 57, 64, 67), Bb=(34, 58, 62, 69))
    roots = 'D D C C G G D D  D D C C Bb Bb A A  G G D D C C A A'.split()
    m1 = tune('74:1 -:1 76:.5 74:.5 69:1 | -:4 | 72:1 -:1 74:.5 72:.5 67:1 | -:4 | 74:1 -:1 76:.5 79:.5 76:1 | -:4 | 74:1.5 72:.5 69:2 | -:4', 32)
    m2 = tune('81:1 -:1 79:.5 76:.5 74:1 | -:4 | 79:1 -:1 76:.5 74:.5 72:1 | -:4 | 74:1.5 72:.5 70:2 | -:4 | 69:1 72:1 76:2 | -:4', 32)
    m3 = tune('-:4 | 79:1.5 81:.5 74:2 | -:4 | 76:1.5 74:.5 69:2 | -:4 | 72:1.5 74:.5 67:2 | -:4 | 69:2 -:2', 32)

    def body(m):
        for bar, r in enumerate(roots):
            low, *tri = ch[r]
            o = bar * 4
            if bar % 2 == 0:
                for j, n in enumerate(tri):
                    m.add(o * q, pad(n, 7.6 * q, 1700), 0.42, -0.5 + 0.5 * j, 0.45)
            for k, g in ((0, 1), (0.75, 0.6), (2.5, 0.7)):
                m.add((o + k) * q, bassline(low + 12, round(q * 0.7, 4)), 0.26 * g)
            m.add(o * q, kick(), 0.34).add((o + 2.5) * q, kick(), 0.24)
            m.add((o + 1) * q, snare(1, 0.2), 0.15, 0.1, 0.5).add((o + 3) * q, snare(2, 0.2), 0.20, 0.1, 0.5)
            for k in range(8):
                m.add((o + k / 2) * q, cymbal(0.025, k, 6500), 0.20 if k % 2 else 0.05, 0.4)
            for k in range(8):
                m.add((o + k / 2) * q, epiano(tri[(0, 1, 2, 1)[k % 4]], 0.5), 0.13 - 0.04 * (k % 2), -0.4, 0.4)
        for i, tn in enumerate((m1, m2, m3)):
            for b, n, d in tn:
                m.add((i * 32 + b) * q, epiano(n, 1.8), 0.42, 0.15, 0.5)
                m.add((i * 32 + b) * q + 0.75 * q, epiano(n, 1.2), 0.12, -0.6, 0.6)
    return render(body, 96, q, 1.8, 0.7, 1.0)


ALL = dict(normal_a=normal_a, normal_b=normal_b, cz_a=cz_a, cz_b=cz_b)


def save(path, y, *args):
    raw = np.clip(y.T, -1, 1).astype('<f4').tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1', *args, path], input=raw, check=True)


# ---------------------------------------------------------------- as heard on the machine, at its first settings
DEFAULT = -8 - 9  # BUS_DB.music and the music setting 7 of 10 (audio.ts)
GAIN = dict(normal=1, cz=9)  # dB of the cues in sound-bank.ts
CALLS = -6  # dB of the m2-* announcements in sound-bank.ts


def heard(nor, cz):
    """four games of normal play, a pause, the CZ is called, five games of the CZ, a pause, won"""
    o = {k: trim(v) if k != 'pay' else v for k, v in SETS['m2']().items()}
    call = {k: load(f'{ROOT}/public/sounds/m2-{k}.mp3') * 10 ** (CALLS / 20) for k in ('hold', 'cz', 'czwin')}
    fx, mus, mm = Clip(75), [Clip(75), Clip(75)], mech()

    def music(y, kind, a, b):
        n = int((b - a) * SR)
        for c, ch in zip(mus, y):
            x = np.resize(ch, n) * 10 ** ((DEFAULT + GAIN[kind]) / 20)
            x[:SR // 2] *= np.linspace(0, 1, SR // 2)
            x[-SR // 12:] *= np.linspace(1, 0, len(x[-SR // 12:]))
            c.add(a, x)
    e = 1.0
    for i in range(4):
        e = game(fx, e + 0.4, o, mm, 'm2', i)
    music(nor, 'normal', 0, e)
    fx.add(e, call['hold']).add(e + 1.0, call['cz'])
    a = e = e + 1.0 + len(call['cz']) / SR
    for i in range(5):
        e = game(fx, e + 0.4, o, mm, 'm2', i)
    music(cz, 'cz', a, e)
    fx.add(e, call['hold']).add(e + 1.0, call['czwin'])
    n = int((e + 1.0) * SR) + len(call['czwin'])
    return np.stack([fx.y + c.y for c in mus])[:, :n]


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if sys.argv[1:2] == ['heard']:
        y = heard(ALL[sys.argv[2]](), ALL[sys.argv[3]]())
        save(f'{OUT}heard-{sys.argv[2]}-{sys.argv[3]}.mp3', y, '-b:a', '192k')
        print(sys.argv[2:], f'{y.shape[1] / SR:.1f}s peak {np.abs(y).max():.2f}')
        sys.exit()
    for k in sys.argv[1:] or ALL:
        y = ALL[k]()
        save(f'{OUT}m2-{k}.wav', y)
        save(f'{OUT}m2-{k}.mp3', y, '-b:a', '160k')
        print(k, f'{y.shape[1] / SR:.1f}s peak {np.abs(y).max():.2f}')
