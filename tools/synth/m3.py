"""Machine #3 presentation sounds and music, computed only (no recording goes in).

    python3 tools/synth/m3.py         out/m3/*.wav, public/sounds/m3-*.mp3 and public/sounds/music/m3-*.mp3
    python3 tools/synth/m3.py demo    the listening demo only: out/m3/demo.wav
    python3 tools/synth/m3.py big reg only the named music: normal, pre, art, big, reg

The frame follows the measurements of 2010-era ART machines (docs/research/sound-m3-show.md): music runs through normal
play, changes with the presentation stage, drops out during the pause before a result, and the result comes in on a
hit. Tempos: normal 80, forerunner 120, ART 140 (measured 80/120/105-145), and
BIG 152, REG 138 (our own choice, not measured). Notes and timbres are our own: festival drum,
clappers, bells, plucked strings and a bamboo flute, in the key of the o3-* sounds (D E G A B; the dark scale turns
to E flat and B flat). Times are seconds, notes MIDI numbers.
"""

import functools
import os
import sys

import numpy as np

import engine
from engine import ROOT, SR, T, TAU, filt, hz
from ops import CLAP, STEEL, Clip, ease, fade, level, line, modes, mp3, pluck, reed, rnd, suzu, taiko, trim, write
import ops

OUT = ROOT + '/out/m3/'
ops.OUT = OUT


# ---------------------------------------------------------------- voices
def mix(*parts):
    """(sound, gain) pairs of any length, all starting together"""
    y = np.zeros(max(len(x) for x, _ in parts))
    for x, g in parts:
        y[:len(x)] += g * x
    return y


def flute(n, d, breath=0.22):
    """bamboo flute: a slow vibrato that comes in late, a scoop up into the note and breath noise"""
    t = T(d)
    v = n + 0.18 * np.sin(TAU * 5.6 * t) * np.clip((t - 0.12) / 0.2, 0, 1) - 1.2 * np.exp(-t / 0.018)
    p = TAU * np.cumsum(hz(v)) / SR
    x = np.sin(p) + 0.32 * np.sin(2 * p) + 0.14 * np.sin(3 * p) + breath * filt(rnd(int(n * 10), len(t)), 2200, 7000, 2)
    return ease(x * np.clip(t / 0.03, 0, 1), 0.012, min(0.08, d / 3))


def shami(n, d):
    """bright plucked string with a buzz (the bridge touching the string)"""
    x = pluck(n, d, 0.95)
    return ease(np.tanh(2.2 * x) * 0.7 + 0.3 * x)


def don(g=1.0, f=72, d=0.32, seed=5):
    return taiko(f, d, 0.4, seed) * g


def ka(seed=0):
    """the drum's rim: a dry knock"""
    return mix((modes(1650, ((1, 1, 1), (2.3, 0.5, 0.5)), 0.025, seed), 0.8), (taiko(260, 0.04, 1.0, seed), 0.3))


def clap(seed=2, f=1180):
    return mix((modes(f, CLAP, 0.08, seed), 1), (modes(f / 2, CLAP, 0.11, seed + 1), 0.6))


def motor(d, f=118):
    """the board's geared motor: a buzzing hum that starts and stops with the board"""
    t = T(d)
    w = np.clip(t / 0.04, 0, 1) * np.clip((d - t) / 0.05, 0, 1)
    f = f * (0.85 + 0.15 * np.clip(t / 0.08, 0, 1))
    p = TAU * np.cumsum(f) / SR
    x = np.sign(np.sin(p)) * 0.5 + np.sin(3 * p) * 0.3 + filt(rnd(7, len(t)), 900, 3000, 2) * 0.4 * (1 + np.sin(p * 6) * 0.5)
    return filt(x, 60, 4000, 2) * w


def swell(d, top=5600, seed=9):
    """bells shaken faster and louder: the light gathering"""
    c = Clip(d + 0.4)
    r = np.random.default_rng(seed)
    k = 0.0
    while k < d:
        a = k / d
        c.add(k, suzu(0.12 + 0.2 * a, int(r.integers(999)), top * (0.8 + 0.4 * a)), 0.15 + 0.6 * a * a)
        k += 0.09 - 0.06 * a
    return c.y


def chord(c, at, notes, d, g, bright=0.85):
    for i, n in enumerate(notes):
        c.add(at + 0.016 * i, pluck(n, d, bright), g)


# ---------------------------------------------------------------- music: loops that wrap without a seam
def loop(body, beats, q):
    """render with a tail and fold the tail onto the start, so the end runs into the beginning"""
    n = int(round(beats * q * SR))
    c = Clip(beats * q + 3)
    body(c)
    y = c.y[:n].copy()
    tail = c.y[n:]
    y[:len(tail)] += tail[:n]
    return y


def rms(x, dbfs=-17.0, ceil=-1.0):
    """music: whole-file loudness like the other tracks (about -17 dBFS rms); peaks stay under ceil"""
    x = filt(x, 38, 14500, 2)
    x = x * 10 ** (dbfs / 20) / np.sqrt((x ** 2).mean())
    c = 10 ** (ceil / 20)
    return x if np.abs(x).max() < c else np.tanh(x / c) * c


MUSIC_BUS = -8  # dB, BUS_DB.music in audio.ts (for the demo)
BASS = dict(D=(50, 57, 62, 57), G=(43, 50, 55, 50), A=(45, 52, 57, 52), E=(40, 47, 52, 47), Eb=(51, 58, 63, 58), Bb=(46, 53, 58, 53))


def normal():
    """the night festival from far away: 80 a minute, a quiet drum, a string figure and a slow flute (8 bars)"""
    q = 60 / 80

    def body(c):
        roots = 'D D G A D D G D'.split()
        for bar, r in enumerate(roots):
            o = bar * 4 * q
            c.add(o, don(0.55, 70, 0.5, bar), 1)
            c.add(o + 2 * q, don(0.35, 72, 0.35, bar + 9), 1)
            c.add(o + 1.5 * q, ka(bar), 0.18).add(o + 3.5 * q, ka(bar + 1), 0.22)
            if bar % 2 == 0:
                c.add(o, suzu(0.5, 30 + bar, 4800), 0.12)
            for k in range(8):
                c.add(o + k * q / 2, shami(BASS[r][k % 4] + 12 * (k % 4 == 2 and bar % 2), q * 0.9), 0.3 - 0.06 * (k % 2))
        line(c, flute, [(0, 74, 1.5), (1.5, 76, 0.5), (2, 79, 2), (4, 81, 1), (5, 79, 1), (6, 76, 2),
                        (8, 74, 1), (9, 71, 1), (10, 69, 2), (12, 71, 1.5), (13.5, 74, 0.5), (14, 76, 2),
                        (16, 81, 1.5), (17.5, 83, 0.5), (18, 86, 2), (20, 83, 1), (21, 81, 1), (22, 79, 2),
                        (24, 76, 1), (25, 79, 1), (26, 81, 1.5), (27.5, 79, 0.5), (28, 74, 4)], 0.3, q)
    return rms(loop(body, 32, q))


def pre():
    """a forerunner: 120 a minute, the scale turns dark (E flat, B flat), the drum drives in eighths (8 bars)"""
    q = 60 / 120

    def body(c):
        roots = 'D D Eb D D D Bb A'.split()
        for bar, r in enumerate(roots):
            o = bar * 4 * q
            for k in range(8):
                if k in (0, 3, 4, 6):
                    c.add(o + k * q / 2, don(0.7 if k == 0 else 0.45, 74, 0.26, bar * 8 + k), 1)
                if k in (2, 6):
                    c.add(o + k * q / 2, ka(k + bar), 0.35)
                c.add(o + k * q / 2, shami(BASS[r][k % 4] - (12 if k % 4 == 0 else 0), q * 0.8), 0.32)
            c.add(o + q, clap(bar), 0.16).add(o + 3 * q, clap(bar + 3), 0.16)
        line(c, flute, [(0, 74, 3), (3, 75, 1), (4, 74, 4), (8, 79, 2), (10, 81, 1), (11, 82, 1), (12, 81, 4),
                        (16, 86, 3), (19, 87, 1), (20, 86, 4), (24, 82, 2), (26, 81, 2), (28, 79, 2), (30, 81, 2)], 0.26, q)
    return rms(loop(body, 32, q))


def art():
    """ART: 140 a minute, bright and full, the flute leads (16 bars)"""
    q = 60 / 140

    def body(c):
        roots = 'D D G A D D G A G G D D G A D D'.split()
        for bar, r in enumerate(roots):
            o = bar * 4 * q
            for k in range(8):
                if k in (0, 3, 4, 6):
                    c.add(o + k * q / 2, don(0.75, 76, 0.24, bar * 8 + k), 1)
                if k in (2, 5, 6, 7):
                    c.add(o + k * q / 2, ka(bar * 8 + k), 0.3)
                if k % 4 == 2:
                    c.add(o + k * q / 2, suzu(0.08, bar * 8 + k, 5600), 0.3)
                c.add(o + k * q / 2, shami(BASS[r][k % 4] + (12 if k % 2 else 0), q * 0.7), 0.3)
        mel = [(0, 74, 1), (1, 76, 0.5), (1.5, 79, 0.5), (2, 81, 1.5), (3.5, 79, 0.5), (4, 83, 1), (5, 81, 0.5), (5.5, 79, 0.5), (6, 76, 2),
               (8, 79, 0.5), (8.5, 81, 0.5), (9, 83, 0.5), (9.5, 86, 0.5), (10, 88, 2), (12, 86, 1), (13, 83, 1), (14, 81, 2)]
        line(c, flute, mel + [(16 + a, n, d) for a, n, d in mel[:12]] + [(28, 83, 1), (29, 81, 1), (30, 79, 1), (31, 76, 1)], 0.3, q)
        line(c, flute, [(32 + a, n, d) for a, n, d in mel] + [(32 + 16 + a, n, d) for a, n, d in mel[:12]] + [(60, 86, 2), (62, 88, 2)], 0.3, q)
        # the second half doubles the flute an octave lower, quietly
        line(c, flute, [(32 + a, n - 12, d) for a, n, d in mel], 0.12, q)
    return rms(loop(body, 64, q))


# ---------------------------------------------------------------- bonus music (chosen by the user from five drafts)
memo = functools.lru_cache(maxsize=None)  # the same few strokes come back hundreds of times
pulse = memo(reed)


@memo
def kane(open_=False):
    """hand gong: struck on its face it rings, on its edge it only clicks"""
    return modes(2350 if open_ else 2900, STEEL, 0.22 if open_ else 0.045, 4)


@memo
def bass(n, d):
    """round low string for the floor under the drums"""
    t = T(d)
    p = TAU * hz(n) * t
    return ease(np.tanh(1.6 * (np.sin(p) + 0.45 * np.sin(2 * p) + 0.2 * np.sin(3 * p))) * np.exp(-t / 0.5), 0.004, min(0.05, d / 3))


@memo
def snare(seed=0):
    t = T(0.22)
    return mix((ease(filt(rnd(seed + 40, len(t)), 900, 8000, 2) * np.exp(-t / 0.045)), 1.0), (clap(seed), 0.5), (modes(210, ((1, 1, 1), (1.6, 0.5, 0.6)), 0.09, seed), 0.6))


def tune(text, beats):
    """'74:1 76:.5 -:1' -> notes one after another; the length is checked so no bar slips"""
    out, at = [], 0.0
    for w in text.replace('|', ' ').split():
        n, d = w.split(':')
        if n != '-':
            out.append((at, int(n), float(d)))
        at += float(d)
    assert abs(at - beats) < 1e-6, (at, beats, text[:40])
    return out


def play(c, voice, notes, g, q, at=0, up=0, swing=0.5, gate=1.0):
    """swing: where the second half of a beat falls (0.5 = even, 2/3 = hopping)"""
    def w(b):
        i, f = divmod(b, 1)
        return (i + (f / 0.5 * swing if f <= 0.5 else swing + (f - 0.5) / 0.5 * (1 - swing))) * q
    for b, n, d in notes:
        t0, t1 = w(at + b), w(at + b + d)
        c.add(t0, voice(n + up, round((t1 - t0) * gate, 4)), g)


def big():
    """BIG: the festival with a band: 152, drum kit and pulse lead under the flute, chords that move (32 bars, 51 s)"""
    q = 60 / 152
    # the pulse waves start at random phases: start their stream over, so the tune is the same whatever was made before it
    engine.R.bit_generator.state = np.random.default_rng(11).bit_generator.state
    pulse.cache_clear()
    # low note and the triad above it; the tune keeps to D E G A B, so it still agrees with every effect sound
    ch = dict(C=(36, 60, 64, 67), D=(38, 57, 62, 66), Bm=(35, 59, 62, 66), Em=(40, 59, 64, 67), G=(43, 59, 62, 67), Am=(45, 57, 60, 64))
    roots = 'G D Em C G D C D   G D Em C Am D G G   Em C D Bm Em C Am D   C D Bm Em C D G D'.split()
    v = '79:.5 81:.5 83:1 86:1 83:1 | 81:1.5 83:.5 81:1 74:1 | 76:.5 79:.5 83:1 81:.5 79:.5 76:1 | 79:3 -:1 |'
    v1 = tune(v + '79:.5 81:.5 83:1 86:1 88:1 | 86:1.5 83:.5 81:1 79:1 | 76:1 79:.5 76:.5 79:1 81:1 | 81:3 -:1', 32)
    v2 = tune(v + '81:.5 83:.5 81:.5 79:.5 76:1 79:1 | 81:1 83:.5 86:.5 83:1 81:1 | 79:3 -:1 | -:2 74:.5 76:.5 79:.5 81:.5', 32)
    br = tune('83:3 79:1 | 76:3 79:1 | 81:2 74:1 81:1 | 83:3 -:1 | 83:2 86:1 83:1 | 79:3 76:1 | 76:1 79:1 81:1 83:1 | 81:2 83:1 86:1', 32)
    ho = tune('88:1.5 86:.5 83:1 79:1 | 81:1.5 83:.5 86:2 | 86:1 83:.5 81:.5 83:1 74:1 | 79:1 76:.5 79:.5 83:2 |'
              '88:1.5 86:.5 88:1 91:1 | 86:1.5 83:.5 81:1 86:1 | 83:3 -:1 | 81:.5 81:.5 83:.5 81:.5 86:2', 32)

    def body(c):
        for bar, r in enumerate(roots):
            low, *tri = ch[r]
            part = bar // 8
            for k in range(8):
                b = (bar * 4 + k / 2) * q
                fill = bar % 8 == 7 and k >= 4
                if fill:
                    c.add(b, don(0.8, 92 - 5 * (k - 4), 0.18, k), 0.9).add(b + q / 4, don(0.6, 92 - 5 * (k - 4), 0.14, k + 9), 0.8)
                elif k % 2 == 0 and (part != 2 or k in (0, 4)) or (k == 3 and part in (1, 3)):
                    c.add(b, don(0.9, 62, 0.2, k), 0.66)
                if k in (2, 6) and not fill and part != 2 or (part == 2 and k == 4):
                    c.add(b, snare(k), 0.42)
                c.add(b, kane(k % 2 == 1), 0.09 if k % 2 else 0.07)
                c.add(b, bass(low + (12 if k % 2 else 0) if low < 43 else low - (0 if k % 2 else 12), q * 0.45), 0.25)
                if part != 2:
                    if k in (0, 3, 6):
                        for n in tri:
                            c.add(b, pulse(n, 0.13, 0.4, 3200), 0.055)
                    c.add(b, shami(tri[k % 3] + 12, 0.2), 0.13)
                else:
                    c.add(b, shami(tri[(0, 1, 2, 1)[k % 4]] + 12, 0.3), 0.24)
        for m, at, g in ((v1, 0, 1), (v2, 32, 1), (ho, 96, 1.12)):
            play(c, flute, m, 0.27 * g, q, at)
            play(c, lambda n, d: pulse(n, d, 0.25, 6000), m, 0.085 * g, q, at, -12, gate=0.7)
            play(c, shami, m, 0.16 * g, q, at, -12)
        play(c, flute, br, 0.32, q, 64)
        for b in (0, 32, 96):
            c.add(b * q, suzu(1.0, b, 5200), 0.34)
    return rms(loop(body, 128, q))


def reg():
    """REG: the children's parade: 138, short flute notes over small drums and the hand gong (16 bars, 28 s)"""
    q = 60 / 138
    a = '81:.5 81:.5 83:.5 81:.5 79:1 76:1 | 79:.5 79:.5 81:.5 79:.5 76:1 74:1 |'
    m1 = tune(a + '76:.5 79:.5 81:1 83:.5 86:.5 83:1 | 81:3 -:1 |' + a + '74:.5 76:.5 79:1 81:.5 79:.5 76:1 | 74:3 -:1', 32)
    m2 = tune('86:1 83:1 86:1 83:1 | 81:.5 83:.5 81:.5 79:.5 81:2 | 83:1 79:1 83:1 79:1 | 76:.5 79:.5 76:.5 74:.5 76:2 |'
              '86:1 83:1 86:1 88:1 | 86:.5 83:.5 81:.5 83:.5 79:2 | 81:.5 79:.5 76:.5 79:.5 81:1 76:1 | 74:3 -:1', 32)
    roots = 'D G A A D G E D  G A G E G E A D'.split()

    def body(c):
        for bar, r in enumerate(roots):
            for k in range(8):
                b = (bar * 4 + k / 2) * q
                if k in (0, 3, 4):
                    c.add(b, don(0.6, 96 if k else 84, 0.18, k), 0.95)
                if k in (6, 7):
                    c.add(b, ka(k), 0.34)
                c.add(b, kane(k in (0, 4)), 0.13 if k in (0, 4) else 0.09)
                if k % 2 == 0:
                    c.add(b, bass(BASS[r][0] - (12 if BASS[r][0] > 48 else 0) + (7 if k % 4 else 0), q * 0.5), 0.38)
                c.add(b, shami(BASS[r][k % 4] + 12, 0.2), 0.19)
        for m, at in ((m1, 0), (m2, 32)):
            play(c, flute, m, 0.32, q, at, gate=0.8)
            play(c, shami, m, 0.24, q, at, -12)
        c.add(0, suzu(0.7, 5, 4800), 0.3).add(32 * q, suzu(0.7, 6, 4800), 0.3)
    return rms(loop(body, 64, q))


# ---------------------------------------------------------------- presentation sounds
def sounds():
    s = {}
    # lever: a lantern lights (bells and a soft pluck), the drums (a roll that speeds up), the dark (a low wind)
    c = Clip(1.4).add(0, suzu(0.6, 41, 3800), 0.5)
    chord(c, 0.05, (74, 81), 0.7, 0.4, 0.6)
    s['lantern'] = level(c.y, -17)
    c = Clip(1.4)
    for i, a in enumerate((0, 0.16, 0.29, 0.39, 0.47, 0.54, 0.6)):
        c.add(a, don(0.6 + 0.07 * i, 78, 0.22, i), 1)
    c.add(0.66, don(1.3, 64, 0.6, 9), 1).add(0.66, clap(5), 0.5)
    s['drum'] = level(c.y, -14)
    t = T(2.2)
    wind = filt(rnd(77, len(t)), 120, 900, 2) * (1 + 0.5 * np.sin(TAU * 0.7 * t)) * np.clip(t / 0.4, 0, 1) * fade(t, 1.6)
    c = Clip(2.2).add(0, wind, 0.8).add(0, taiko(48, 1.4, 0.1), 0.8)
    s['dark'] = level(c.y, -16)
    # the fox masks: clappers, then a chord; each colour adds strikes, height and length (white < blue < yellow < red < gold < rainbow)
    for k in range(6):
        strikes = (1, 2, 2, 3, 4, 9)[k]
        step = 0.16 if k < 5 else 0.1
        c = Clip(3.2)
        for i in range(strikes):
            c.add(i * step, clap(k * 10 + i, 1180 + 40 * i * (k == 5)), 0.8 + 0.04 * i)
        at = strikes * step
        top = (74, 76, 79, 81, 83, 86)[k]
        notes = [top - 12, top - 5, top] + ([top + 5] if k >= 3 else []) + ([top + 12] if k == 5 else [])
        chord(c, at, notes, 0.5 + 0.18 * k, 0.5)
        c.add(at, suzu(0.3 + 0.12 * k, 50 + k, 4400 + 200 * k), 0.15 + 0.08 * k)
        if k >= 2:
            c.add(at, don(0.5 + 0.12 * k, 66, 0.4, k), 1)
        s[f'mask{k}'] = level(c.y, -15 + 0.6 * k)
    # the boards: the motor runs while they move and they meet with a wooden knock
    c = Clip(0.7).add(0, motor(0.34), 0.5).add(0.32, clap(31, 620), 0.7).add(0.32, taiko(110, 0.08, 0.6), 0.5)
    s['board'] = level(c.y, -18)
    # ART won: one hit out of the silence, bells gather (0.6 s), a clapper per letter, an open chord held through the title
    c = Clip(4.6).add(0, don(1.5, 60, 0.7, 3), 1).add(0, clap(1, 1000), 0.7)
    c.add(0.05, swell(0.55), 0.8)
    for i in range(4):
        c.add(0.6 + 0.15 * i, clap(60 + i, 1180 + 60 * i), 0.7)
        c.add(0.6 + 0.15 * i, pluck((74, 79, 81, 86)[i], 0.3, 0.9), 0.4)
    land = 0.6 + 0.15 * 3
    c.add(land, don(1.4, 62, 0.8, 8), 1).add(land, suzu(1.4, 61, 4600), 0.5)
    chord(c, land, (50, 62, 69, 74, 78, 81, 86), 2.2, 0.45)
    line(c, flute, [(land, 86, 1.6)], 0.4, 1)
    s['win'] = level(c.y, -12)
    # ART begins (after the preparation): a short roll into an open chord
    c = Clip(2.6)
    for i in range(6):
        c.add(i * 0.07, don(0.5 + 0.08 * i, 80, 0.15, 20 + i), 1)
    at = 0.42
    c.add(at, don(1.3, 62, 0.6, 27), 1).add(at, suzu(0.9, 70, 5000), 0.6).add(at, clap(71), 0.6)
    chord(c, at, (50, 62, 69, 74, 79, 83), 1.5, 0.45)
    line(c, flute, [(at, 83, 0.3), (at + 0.3, 86, 1.2)], 0.4, 1)
    s['start'] = level(c.y, -13)
    # a result that is lost: the only sound that ends lower than it starts
    c = Clip(2.0).add(0, don(0.8, 58, 0.6, 31), 1)
    line(c, lambda n, d: pluck(n, d * 1.4, 0.5), [(0.05, 71, 0.25), (0.3, 69, 0.25), (0.55, 64, 0.25), (0.8, (62, 50), 0.8)], 0.5, 1)
    s['fail'] = level(c.y, -17)
    # the 連続演出 goes on: two clappers and a step up
    c = Clip(1.0).add(0, clap(33), 0.8).add(0.14, clap(34, 1300), 0.9)
    chord(c, 0.14, (69, 76, 81), 0.5, 0.45)
    s['goon'] = level(c.y, -15)
    # 上乗せ: bright strokes about 0.08 s apart while the number lands, then a chord (measured: the music is not lowered)
    for name, k, gap, top, ring in (('add', 6, 0.075, 86, 0.8), ('addbig', 10, 0.09, 88, 1.8)):
        c = Clip(3.4)
        for i in range(k):
            c.add(i * gap, suzu(0.08, 80 + i, 5200 + 60 * i), 0.5).add(i * gap, pluck(top - (k - 1 - i) % 3 * 2, 0.1, 0.95), 0.35)
        at = k * gap
        c.add(at, don(0.9 + 0.4 * (k > 6), 66, 0.4, 40 + k), 1).add(at, clap(41), 0.5)
        chord(c, at, (62, 69, 74, 79, top), ring, 0.45)
        if k > 6:
            c.add(at, suzu(1.2, 90, 4600), 0.6)
            line(c, flute, [(at, top, 1.4)], 0.4, 1)
        s[name] = level(c.y, -14 + 2 * (k > 6))
    # a set continues: the title builds (clapper per letter), then a held chord with the flute (about 3.5 s)
    c = Clip(4.4).add(0, don(1.4, 60, 0.6, 50), 1).add(0.05, swell(0.5, 5200, 51), 0.7)
    for i in range(4):
        c.add(0.55 + 0.15 * i, clap(52 + i, 1250 + 50 * i), 0.7)
    at = 1.0
    c.add(at, don(1.2, 64, 0.6, 56), 1).add(at, suzu(1.2, 57, 4800), 0.45)
    chord(c, at, (50, 62, 69, 74, 76, 81), 2.6, 0.42)
    line(c, flute, [(at, 81, 0.4), (at + 0.4, 83, 0.4), (at + 0.8, 86, 2.0)], 0.38, 1)
    s['cont'] = level(c.y, -12.5)
    # ART over: a settled cadence that rests on the key note in the middle register (not a fall)
    c = Clip(3.6)
    line(c, lambda n, d: pluck(n, d * 1.5, 0.6), [(0, (79, 67), 0.5), (0.45, (76, 64), 0.5), (0.9, (81, 69), 0.5), (1.35, (74, 62, 50), 2.0)], 0.5, 1)
    line(c, flute, [(0, 79, 0.42), (0.45, 76, 0.42), (0.9, 81, 0.42), (1.35, 74, 1.8)], 0.3, 1)
    c.add(1.35, don(0.9, 62, 0.7, 60), 1).add(1.35, suzu(1.0, 61, 4200), 0.4)
    s['end'] = level(c.y, -15)
    # lever: an ART add told in advance (red; the rainbow plays it faster), and the battle's last game
    c = Clip(1.2).add(0, clap(62, 1300), 0.8).add(0.1, suzu(0.5, 63, 5600), 0.5)
    chord(c, 0.1, (81, 86, 88), 0.6, 0.4, 0.95)
    s['notice'] = level(c.y, -15)
    c = Clip(1.8)
    for i in range(10):
        c.add(i * 0.1 * (1 - i * 0.04), don(0.35 + 0.07 * i, 76 + i, 0.14, 70 + i), 1)
    c.add(0.85, clap(80), 0.8).add(0.85, don(1.2, 60, 0.6, 81), 1)
    s['judge'] = level(c.y, -14)
    return s


# ---------------------------------------------------------------- the listening demo: one stretch of normal play into a win
def demo(s, mus):
    from ops import game, mech, SETS
    o = {k: trim(x) if k != 'pay' else x for k, x in SETS['m3']().items()}
    m = mech()
    c = Clip(60)

    def music(y, a, b, gain=1.0):
        n = int((b - a) * SR)
        x = np.tile(y, n // len(y) + 1)[:n] * gain * 10 ** (MUSIC_BUS / 20)
        k = int(0.08 * SR)
        x[-k:] *= np.linspace(1, 0, k)
        c.add(a, x)
    # 1) normal play under the normal music, a lantern at the lever
    e = game(c, 0.5, o, m, 'm3', 0)
    e = game(c, e + 0.5, o, m, 'm3', 1)
    c.add(e + 0.5 + 0.62, s['lantern'])
    e = game(c, e + 0.5, o, m, 'm3', 2)
    # 2) a red mask at the lever: the forerunner music starts on the next game
    c.add(e + 0.5 + 0.62, s['mask3'])
    e = game(c, e + 0.5, o, m, 'm3', 0)
    music(mus['normal'], 0, e)
    pre_at = e
    e = game(c, e + 0.4, o, m, 'm3', 1)
    c.add(e + 0.4 + 0.62, s['drum'])
    e = game(c, e + 0.4, o, m, 'm3', 2)
    # 3) the third stop: the music drops out, the boards close part way, the pause (2 s), then the win
    music(mus['pre'], pre_at, e)
    c.add(e + 0.15, s['board'])
    win = e + 2.0
    c.add(win, s['win'])
    music(mus['art'], win + 4.0, win + 16)
    return c.y[:int((win + 16.5) * SR)]


MUSIC = dict(normal=normal, pre=pre, art=art, big=big, reg=reg)


def save_music(k, x):
    write(f'm3-{k}', x)
    mp3(f'm3-{k}', f'{ROOT}/public/sounds/music/m3-{k}.mp3', '-b:a', '128k')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    only = [k for k in sys.argv[1:] if k in MUSIC]
    if only:
        for k in only:
            save_music(k, MUSIC[k]())
        sys.exit()
    s = {k: trim(x) for k, x in sounds().items()}
    mus = {k: f() for k, f in MUSIC.items()}
    write('demo', demo(s, mus))
    write('demo-fx', ops.effects(s, ('lantern', 'drum', 'dark', 'mask0', 'mask1', 'mask2', 'mask3', 'mask4', 'mask5', 'board', 'win', 'start', 'fail', 'goon', 'add', 'addbig', 'cont', 'end', 'notice', 'judge'), 0.8))
    if 'demo' not in sys.argv:
        for k, x in s.items():
            write(f'm3-{k}', x)
            mp3(f'm3-{k}', f'{ROOT}/public/sounds/m3-{k}.mp3', '-b:a', '96k')
        for k, x in mus.items():
            save_music(k, x)
    print({k: round(len(x) / SR, 2) for k, x in {**s, **mus}.items()})
