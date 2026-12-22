"""Candidates for machine #3's bonus music (draft; the chosen ones move into m3.py).

    python3 tools/synth/m3_bonus.py [name...]     out/m3/bonus-*.wav and .mp3
"""
import functools
import os
import sys

import numpy as np

from engine import SR, T, TAU, filt, hz, saw
from ops import Clip, STEEL, ease, fade, modes, mp3, pluck, reed, rnd, suzu, trim, write, SETS, game, mech
from m3 import BASS, MUSIC_BUS, OUT, clap, don, flute, ka, loop, mix, rms, shami

memo = functools.lru_cache(maxsize=None)
flute, shami, don, ka, clap, suzu, reed = (memo(f) for f in (flute, shami, don, ka, clap, suzu, reed))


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


# ------------------------------------------------------------------ BIG
def big_a():
    """the portable shrine: 156, even eighths, full drums, flute and strings in unison (32 bars, 49 s)"""
    q = 60 / 156
    a = '86:1 83:.5 81:.5 83:1 79:1 | 81:1.5 79:.5 76:1 74:1 | 76:.5 79:.5 81:1 83:.5 81:.5 79:1 | 81:3 -:1 |' \
        '86:1 83:.5 81:.5 83:1 86:1 | 88:1.5 86:.5 83:1 81:1 |'
    a1 = tune(a + '79:.5 81:.5 83:1 81:.5 79:.5 76:1 | 74:3 -:1', 32)
    a2 = tune(a + '83:.5 81:.5 83:.5 86:.5 88:1 86:1 | 86:3 -:1', 32)
    ask = tune('62:.5 62:.5 64:.5 67:.5 69:1 67:.5 69:.5 | 71:1 69:.5 67:.5 64:2 | 64:.5 64:.5 67:.5 69:.5 71:1 69:.5 71:.5 | 74:1 71:.5 69:.5 69:2 |'
               '62:.5 62:.5 64:.5 67:.5 69:1 67:.5 69:.5 | 71:1 74:.5 71:.5 76:2 | 74:.5 71:.5 69:.5 71:.5 67:1 69:1 | 74:.5 74:.5 74:1 74:.5 76:.5 79:.5 81:.5', 32)
    answer = tune('-:4 | -:2 88:.5 86:.5 83:1 | -:4 | -:2 81:.5 83:.5 86:1 | -:4 | -:2 88:.5 91:.5 88:1 | -:4 | -:4', 32)
    c4 = tune('86:2 88:2 | 91:3 88:1 | 86:2 83:1 81:1 | 83:3 81:1 | 79:2 81:1 83:1 | 86:3 83:1 | 88:1 86:1 83:1 81:1 | 86:3 -:1', 32)
    roots = 'D G A A D E G D  D G A A D E A D  D E E A D E G A  D G D E G D A D'.split()

    def body(c):
        for bar, r in enumerate(roots):
            o, part = bar * 4, bar // 8
            for k in range(8):
                b = (o + k / 2) * q
                quiet = part == 2 and bar < 22
                hits = (0, 3, 4, 6) if not quiet else (0, 4)
                if bar % 8 == 7 and k >= 4:  # a roll into the next part
                    c.add(b, don(0.7 + 0.08 * (k - 4), 84, 0.16, k), 0.9).add(b + q / 4, don(0.6, 84, 0.12, k + 9), 0.8)
                elif k in hits:
                    c.add(b, don(1.0 if k == 0 else 0.7, 70 if k == 0 else 78, 0.26, k), 0.72)
                if k in (2, 5, 6, 7):
                    c.add(b, ka(bar % 4 * 8 + k), 0.3)
                c.add(b, kane(k % 4 == 0), 0.10 if k % 4 == 0 else 0.13 if k % 2 else 0.09)
                c.add(b, bass(BASS[r][0] - (12 if BASS[r][0] > 48 else 0) + (7 if k == 6 else 0), q * 0.46), 0.22)
                c.add(b, shami(BASS[r][k % 4] + (12 if k % 2 else 0), round(q * 0.7, 4)), 0.17)
        for i, m in enumerate((a1, a2)):
            play(c, flute, m, 0.30, q, i * 32)
            play(c, shami, m, 0.22 + 0.06 * i, q, i * 32, -12)
        play(c, shami, ask, 0.44, q, 64)
        play(c, shami, ask, 0.18, q, 64, 12)
        play(c, flute, answer, 0.28, q, 64)
        play(c, flute, c4, 0.31, q, 96)
        play(c, flute, c4, 0.13, q, 96, -12)
        play(c, shami, c4, 0.2, q, 96, -12)
        for b in (0, 32, 96):
            c.add(b * q, suzu(0.9, b, 4800), 0.3)
    return rms(loop(body, 128, q))


def big_b():
    """everybody dances: 132, hopping beat, hand gong and claps, strings lead (24 bars, 44 s)"""
    q, s = 60 / 132, 2 / 3
    a = '74:.5 76:.5 79:1 81:.5 79:.5 81:1 | 83:.5 81:.5 79:.5 76:.5 79:2 | 81:.5 83:.5 86:1 83:.5 81:.5 79:1 |'
    a1 = tune(a + '81:.5 79:.5 76:1 76:1 -:1 |' + a.replace('79:2 |', '74:2 |') + '76:.5 79:.5 81:.5 76:.5 74:2', 32)
    b1 = tune('83:1.5 86:.5 83:1 81:1 | 79:.5 81:.5 83:.5 81:.5 79:1 76:1 | 81:1.5 83:.5 81:1 79:1 | 76:.5 79:.5 76:.5 74:.5 76:2 |'
              '83:1.5 86:.5 88:1 86:1 | 83:.5 86:.5 83:.5 81:.5 83:1 79:1 | 81:.5 81:.5 83:.5 86:.5 88:1 83:1 | 86:3 -:1', 32)
    roots = 'D G D A D G A D  G E A E G E A D  D G D A D G A D'.split()

    def body(c):
        def at(b):
            i, f = divmod(b, 1)
            return (i + (s if f else 0)) * q
        for bar, r in enumerate(roots):
            o, part = bar * 4, bar // 8
            for k in range(8):
                b = at(o + k / 2)
                if k in (0, 3, 4) or (k == 7 and bar % 2):
                    c.add(b, don(1.0 if k == 0 else 0.65, 68 if k == 0 else 76, 0.3, k), 0.74)
                if k in (2, 6):
                    c.add(b, clap(k), 0.34).add(b + 0.012, clap(k + 20, 990), 0.22)  # hands of a crowd: two not quite together
                if k in (1, 5, 7):
                    c.add(b, ka(bar % 4 * 8 + k), 0.28)
                c.add(b, kane(k % 2 == 0), 0.13 if k % 2 == 0 else 0.10)
                root = BASS[r][0] - (12 if BASS[r][0] > 48 else 0)
                if k % 2 == 0:
                    c.add(b, bass(root + (7 if k in (2, 6) else 0), q * 0.6), 0.27)
                else:
                    c.add(b, shami(BASS[r][1] + 12, 0.2), 0.2)
                    c.add(b, shami(BASS[r][2] + 12, 0.2), 0.14)
            if bar % 8 == 7:
                for i in range(6):
                    c.add((o + 2 + i / 3) * q, don(0.5 + 0.09 * i, 82, 0.14, i), 0.9)
        play(c, shami, a1, 0.46, q, 0, 0, s)
        play(c, shami, a1, 0.24, q, 0, -12, s)
        play(c, flute, b1, 0.31, q, 32, 0, s)
        play(c, shami, b1, 0.2, q, 32, -12, s)
        play(c, shami, a1, 0.36, q, 64, 0, s)
        play(c, flute, a1, 0.24, q, 64, 0, s)
        play(c, flute, a1, 0.10, q, 64, 12, s)
        for b in (0, 32, 64):
            c.add(b * q, suzu(0.9, b, 4800), 0.3)
    return rms(loop(body, 96, q))


def big_c():
    """festival with a band: 152, drum kit and pulse lead under the flute, chords that move (32 bars, 51 s)"""
    q = 60 / 152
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
                            c.add(b, reed(n, 0.13, 0.4, 3200), 0.055)
                    c.add(b, shami(tri[k % 3] + 12, 0.2), 0.13)
                else:
                    c.add(b, shami(tri[(0, 1, 2, 1)[k % 4]] + 12, 0.3), 0.24)
        for m, at, g in ((v1, 0, 1), (v2, 32, 1), (ho, 96, 1.12)):
            play(c, flute, m, 0.27 * g, q, at)
            play(c, lambda n, d: reed(n, d, 0.25, 6000), m, 0.085 * g, q, at, -12, gate=0.7)
            play(c, shami, m, 0.16 * g, q, at, -12)
        play(c, flute, br, 0.32, q, 64)
        for b in (0, 32, 96):
            c.add(b * q, suzu(1.0, b, 5200), 0.34)
    return rms(loop(body, 128, q))


# ------------------------------------------------------------------ REG: smaller and lighter than BIG
def reg_a():
    """lantern street: 116, strings lead, bells and a light drum, the flute answers (16 bars, 33 s)"""
    q = 60 / 116
    m1 = tune('74:1 79:.5 81:.5 83:1 81:1 | 79:1 76:.5 74:.5 76:2 | 76:1 79:.5 76:.5 74:1 71:1 | 74:3 -:1 |'
              '74:1 79:.5 81:.5 83:1 86:1 | 83:1 81:.5 79:.5 81:2 | 79:.5 81:.5 79:.5 76:.5 74:1 76:1 | 79:3 -:1', 32)
    m2 = tune('81:1.5 79:.5 76:1 79:1 | 81:2 -:2 | 79:1.5 76:.5 74:1 76:1 | 79:2 -:2 | 71:.5 74:.5 76:1 79:1 76:1 | 81:1 83:.5 81:.5 79:2 | 76:1 79:.5 76:.5 74:1 71:1 | 74:3 -:1', 32)
    ans = tune('-:4 | -:2 86:.5 83:.5 81:1 | -:4 | -:2 83:.5 81:.5 79:1 | -:4 | -:4 | -:4 | -:1 86:1 88:1 86:1', 32)
    roots = 'G E A D G D E G  A D E G E A E D'.split()

    def body(c):
        for bar, r in enumerate(roots):
            for k in range(8):
                b = (bar * 4 + k / 2) * q
                if k in (0, 5):
                    c.add(b, don(0.7 if k == 0 else 0.4, 76, 0.3, k), 0.75)
                if k in (2, 6):
                    c.add(b, ka(k + bar % 4), 0.3)
                if k % 2:
                    c.add(b, suzu(0.06, k, 5600), 0.22)
                if k % 4 == 0:
                    c.add(b, bass(BASS[r][0] - (12 if BASS[r][0] > 48 else 0), q * 1.3), 0.28)
                c.add(b, pluck(BASS[r][(0, 2, 1, 2)[k % 4]] + 12, 0.35, 0.5), 0.2)
        for m, at in ((m1, 0), (m2, 32)):
            play(c, shami, m, 0.5, q, at)
            play(c, shami, m, 0.2, q, at, -12)
        play(c, flute, m1, 0.13, q, 0)
        play(c, flute, ans, 0.26, q, 32)
        c.add(0, suzu(0.7, 5, 4600), 0.3).add(32 * q, suzu(0.7, 6, 4600), 0.3)
    return rms(loop(body, 64, q))


def reg_b():
    """children's parade: 138, short flute notes over small drums and the hand gong (16 bars, 28 s)"""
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


ALL = dict(big_a=big_a, big_b=big_b, big_c=big_c, reg_a=reg_a, reg_b=reg_b)


def heard(y, kind):
    """as on the machine: the fanfare, then the music at its own level with three games played over it, one whole round and a bit"""
    o = {k: trim(x) if k != 'pay' else x for k, x in SETS['m3']().items()}
    fan = o[kind]
    at = len(fan) / SR
    x = np.tile(y, 2)[:len(y) + 6 * SR] * 10 ** (MUSIC_BUS / 20)
    x[:SR // 2] *= np.linspace(0, 1, SR // 2)
    x[-2 * SR:] *= np.linspace(1, 0, 2 * SR)
    c = Clip(at + len(x) / SR).add(0, fan).add(at, x)
    e, m = at + 6, mech()
    for i in range(3):
        e = game(c, e + 0.4, o, m, 'm3', i)
    return c.y


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for k in sys.argv[1:] or ALL:
        y = ALL[k]()
        write(f'bonus-{k}', y)
        h = heard(y, k[:3])
        write(f'heard-{k}', h)
        mp3(f'heard-{k}', f'{OUT}heard-{k}.mp3', '-b:a', '160k')
        b = 4096
        sp = np.abs(np.fft.rfft(y)) ** 2
        f = np.fft.rfftfreq(len(y), 1 / SR)
        sh = [round(100 * sp[(f >= lo) & (f < hi)].sum() / sp.sum()) for lo, hi in ((0, 250), (250, 2500), (2500, 20000))]
        secs = [round(10 * np.log10((s ** 2).mean()), 1) for s in np.array_split(y, 8)]
        print(k, f'{len(y) / SR:.1f}s peak {np.abs(y).max():.2f} over-0.8 {(np.abs(y) > .8).mean():.5f} low/mid/high {sh} parts {secs} seam {abs(y[0] - y[-1]):.4f} heard-peak {np.abs(h).max():.2f}')
