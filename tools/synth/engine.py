"""Waveform synthesis for the announcement sounds (needs numpy; mp3 output also needs ffmpeg with libmp3lame).

Run m2.py or pachinko.py, not this file. No recording and no downloaded material goes in: everything is computed here.
The style (docs/research/pachinko-sound.md): bass and noise never stop, hits bloom and overlap, and every climb arrives
on one high note that is held. Nothing ends by falling, except a miss. A sound ends by being cut dead in a few
milliseconds at full level; only a quiet dark room and echoes of the leading line stay (W.close). Notes are MIDI numbers, times are seconds.
Random phases come from fixed seeds, so the same scenes rendered in the same order give the same bytes.
"""

import os
import subprocess
import wave

import numpy as np

SR = 48000
TAU = 2 * np.pi
R = np.random.default_rng(11)
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = ROOT + '/out/synth/'
T = lambda d: np.arange(int(round(d * SR))) / SR
hz = lambda n: 440 * 2 ** ((np.asarray(n, float) - 69) / 12)


def env(t, a, d, r=0.02):
    return np.clip(t / a, 0, 1) * np.clip((d - t) / r, 0, 1)


def filt(x, lo=0, hi=0, o=4):
    L = x.shape[-1]
    n = 1 << int(np.ceil(np.log2(L + 4800)))
    f = np.fft.rfftfreq(n, 1 / SR) + 0.1
    g = np.ones_like(f)
    if lo:
        g = g / np.sqrt(1 + (lo / f) ** (2 * o))
    if hi:
        g = g / np.sqrt(1 + (f / hi) ** (2 * o))
    return np.fft.irfft(np.fft.rfft(x, n) * g, n)[..., :L]


FC = np.array([250, 600, 1300, 2800, 6000, 13000.0])


def tvlp(x, fc):  # moving low-pass: crossfade between fixed ones
    k = np.interp(np.log(np.broadcast_to(fc, x.shape[-1:])), np.log(FC), np.arange(6))
    y = np.zeros_like(x)
    for i, c in enumerate(FC):
        w = np.clip(1 - np.abs(k - i), 0, 1)
        if w.max() > 0:
            y += filt(x, 0, c, 3) * w
    return y


def saw(f):
    dt = f / SR
    p = (np.cumsum(dt) + R.random()) % 1
    y = 2 * p - 1
    a = p < dt
    b = p > 1 - dt
    q = p[a] / dt[a]
    y[a] -= 2 * q - q * q - 1
    q = (p[b] - 1) / dt[b]
    y[b] -= q * q + 2 * q + 1
    return y


def sup(note, t, fc=4000, v=7, det=0.16, wide=0.55):  # detuned saw stack, stereo
    f = hz(np.broadcast_to(note, t.shape))
    o = np.zeros((2, len(t)))
    for i in range(v):
        u = i / (v - 1) * 2 - 1
        s = saw(f * 2 ** (u * det / 12))
        pn = u * wide * (-1) ** i
        o[0] += s * np.sqrt((1 - pn) / 2)
        o[1] += s * np.sqrt((1 + pn) / 2)
    return tvlp(o / np.sqrt(v), fc)


def noise(n):
    return R.standard_normal((2, n)) * 0.35


def glide(pts, t):
    a = np.array(pts, float)
    return np.interp(t, a[:, 0], a[:, 1])


R2 = np.random.default_rng(7)
OS = 8


def down(x):
    n = x.shape[-1] // OS
    X = np.fft.rfft(x)[: n // 2 + 1]
    f = np.arange(len(X)) / len(X) * SR / 2
    return np.fft.irfft(X / np.sqrt(1 + (f / 17000) ** 16), n) / OS


def up(c, n):
    return np.interp(np.arange(n * OS) / OS, np.arange(n), np.broadcast_to(c, n))


def sync(note, ratio, det=9):  # hard-synced saw, 3 voices, 8x oversampled; note and ratio move over time
    n = len(note)
    f = up(hz(note), n)
    r = up(ratio, n)
    o = []
    for c in (-det, 0, det):
        p = np.cumsum(f * 2 ** (c / 1200)) / SR / OS + R2.random()
        m = p % 1
        s = 2 * ((m * r) % 1) - 1
        w = np.clip(np.minimum(m, 1 - m) * 60, 0, 1)
        o.append(down(s * w))
    return np.stack([0.8 * o[0] + o[1] * 0.8 + 0.3 * o[2], 0.3 * o[0] + o[1] * 0.8 + 0.8 * o[2]]) * 0.6


# share of the energy in six wide bands (30-150-400-1200-3500-6000-14000 Hz) the mix is pulled toward
TGT = (0.16, 0.16, 0.24, 0.29, 0.10, 0.05)


class W:
    """One scene: layers are added at times in seconds, then mix() balances, glues and limits them."""

    def __init__(s, d):
        s.d = d
        n = int(round(d * SR))
        s.y = np.zeros((2, n))
        s.w = np.zeros((2, n))
        s.duck = np.ones(n)
        s.kq = []

    def a(s, at, x, g=1.0, wet=0.25):
        x = np.atleast_2d(x)
        x = np.repeat(x, 2, 0) if x.shape[0] == 1 else x
        i = int(round(at * SR))
        j = max(0, -i)
        i = max(i, 0)
        n = min(x.shape[1] - j, s.y.shape[1] - i)
        if n > 0:
            s.y[:, i : i + n] += g * x[:, j : j + n]
            s.w[:, i : i + n] += g * wet * x[:, j : j + n]

    # -- layers
    def bed(s, a, b, root, g=0.5, fc=(700, 700), sub=1.0, rise=0.0, hiss=0.5, chug=0.0):  # sub + fifth/octave saw wall + dark wash, no gaps
        d = b - a + 0.06
        t = T(d)
        u = t / d
        e = env(t, 0.03, d, 0.06)
        n = root + rise * u**1.5
        f = hz(n - 12 if root > 47 else n)
        p = 1 - chug * (0.5 + 0.5 * np.cos(TAU * np.minimum(1, ((t * (7.2)) % 1) * 1.0)))
        x = np.tanh(1.8 * np.sin(TAU * np.cumsum(f) / SR))
        s.a(a, x * e * p, 0.50 * sub * g, 0.02)
        fcv = fc[0] * (fc[1] / fc[0]) ** u
        s.a(
            a,
            (sup(n, t, fcv * 0.8, 5, 0.10) + 0.8 * sup(n + 7, t, fcv, 5, 0.14) + 0.8 * sup(n + 12, t, fcv * 1.4, 7, 0.18)) * e * p,
            0.40 * g,
            0.3,
        )
        w = tvlp(noise(len(t)), np.maximum(300, fcv * 1.6))
        w = filt(w, 120)
        s.a(a, w * e * (1 + 0.35 * np.sin(TAU * 0.7 * t)), hiss * g * 0.75, 0.4)

    def boom(s, at, g=1.0, L=1.6, top=9000):  # impact: click, falling sub that stays, closing noise blast, struck metal
        t = T(L)
        f = 42 + 95 * np.exp(-t / 0.05) + 12 * np.exp(-t / 0.4)
        b = np.tanh(2.6 * np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / (0.36 * L))) * env(t, 0.002, L, 0.1)
        s.a(at, b, 1.45 * g, 0.05)
        n = tvlp(noise(len(t)), 260 + top * np.exp(-t / (0.16 * L)))
        s.a(at, n * (np.exp(-t / 0.05) * 2.2 + 0.8 * np.exp(-t / (0.33 * L))) * env(t, 0.001, L, 0.1), 1.25 * g, 0.5)
        m = sum(
            np.sin(TAU * q * t * (1 + 0.0006 * i) + i) * np.exp(-t / (L * (0.34 - 0.03 * i)))
            for i, q in enumerate((311, 467, 742, 1103, 1571, 2210, 3067))
        ) * env(t, 0.001, L, 0.05)
        s.a(at, np.stack([m, np.roll(m, int(0.007 * SR))]), 0.10 * g, 0.5)
        i = int(round(at * SR))
        k = min(len(s.duck) - i, int(0.22 * SR))
        s.duck[i : i + k] = np.minimum(s.duck[i : i + k], 1 - 0.6 * np.exp(-np.arange(k) / SR / 0.10))

    def wall(s, at, d, ch, g=0.8, fc=(6500, 3000), bend=0.0, rel=0.03, trem=0.0, bass=True):  # full chord held loud to its end
        t = T(d)
        u = t / d
        e = env(t, 0.004, d, rel)
        v = fc[0] * (fc[1] / fc[0]) ** np.minimum(1, u * 1.5)
        q = 1 - trem * (0.5 + 0.5 * np.sign(np.sin(TAU * 12 * t)))
        o = sum(sup(n - bend * np.exp(-t / 0.03), t, v, 7, 0.17) for n in ch)
        s.a(at, np.tanh(0.55 * o) * e * q, 0.85 * g, 0.35)
        if bass:
            f = hz(ch[0] - (24 if ch[0] > 57 else 12))
            x = np.tanh(2.2 * np.sin(TAU * f * t) + 0.5 * filt(saw(np.full(len(t), f)), 0, 700))
            s.a(at, x * e, 0.60 * g, 0.05)

    def lead(s, at, pts, d, g=0.4, vib=0.35, fc=5200):  # one sustained singing line, few harmonics, octave and echo
        t = T(d)
        n = glide(pts, t) + vib * np.sin(TAU * 6.1 * t) * np.clip((t - 0.12) / 0.2, 0, 1)
        p = TAU * np.cumsum(hz(n)) / SR
        e = env(t, 0.004, d, 0.03)
        x = np.sin(p + 1.5 * np.sin(p) + 0.5 * np.sin(2 * p)) + 0.5 * np.sin(2.003 * p + 0.8 * np.sin(p))
        y = 0.5 * sup(n, t, fc, 5, 0.12) + np.stack([x, np.roll(x, int(0.011 * SR))]) * 0.5
        s.a(at, y * e, 2.4 * g, 0.45)
        for k, q in ((0.125, 0.32), (0.25, 0.18)):
            s.a(at + k, y[::(-1)] * e, g * q, 0.4)

    def rise(s, a, b, n0, n1, g=0.7, wash=1.0):  # several overlapping climbs, never gated to silence
        d = b - a
        t = T(d)
        u = t / d
        e = (0.25 + 0.75 * u**1.4) * env(t, 0.02, d, 0.006)
        r = 6 + 16 * u * u
        tr = 1 - 0.30 * (0.5 + 0.5 * np.sin(TAU * np.cumsum(np.broadcast_to(r, t.shape)) / SR))
        for q, h in ((0, 1.0), (7, 0.7), (-12, 0.9)):
            s.a(a, sup(n0 + q + (n1 - n0) * u**1.6, t, 500 * 18**u, 5, 0.2) * e * tr, 0.42 * g * h, 0.3)
        s.a(a, tvlp(filt(noise(len(t)), 200), 400 * 18**u) * e**1.3, 0.75 * g * wash, 0.4)
        x = np.sin(TAU * np.cumsum(38 + 34 * u) / SR)
        s.a(a, np.tanh(2 * x) * e, 0.45 * g, 0.02)
        for k in range(3):  # extra thin climbs entering one after another
            q0 = k * 0.28 * d
            if d - q0 > 0.15:
                tt = T(d - q0)
                v = tt / (d - q0)
                s.a(a + q0, sup(n0 + 12 + 5 * k + 14 * v, tt, 6000, 3, 0.06) * v * env(tt, 0.05, d - q0, 0.006), 0.13 * g, 0.5)

    def kyu(
        s, at, n, d=0.17, g=0.6, up=19, last=False
    ):  # one squeal: whips up, keeps climbing and is cut at the very top; never falls, never holds flat
        if last:
            d *= 1.25
        t = T(d)
        u = t / d
        p = n - up * (1 - np.minimum(1, u / 0.6)) ** 1.8
        x = sync(p, 2.1 + 2.8 * u, det=11)
        q = TAU * np.cumsum(hz(p)) / SR
        b = np.sin(q + 1.2 * np.sin(2 * q))
        v = (x * 0.8 + 0.55 * np.stack([b, np.roll(b, 300)])) * env(t, 0.003, d, 0.008) * (0.75 + 0.25 * u)
        i = int(round(at * SR))
        k = min(s.y.shape[1] - i, v.shape[1])
        s.kq.append((i, v[:, :k], g))

    def kyus(s, a, b, n0, n1, c, g=0.6, acc=1.0):  # a run of c squeals climbing from n0 to n1, quickening toward b
        e = np.linspace(0, 1, c + 1) ** (1 / acc)
        for k in range(c):
            x = a + (b - a) * e[k]
            w = (b - a) * (e[k + 1] - e[k])
            s.kyu(
                x,
                n1,
                float(np.clip(w * 1.08, 0.09, 0.24)),
                g * (0.8 + 0.2 * k / max(1, c - 1)),
                up=11 + 13 * k / max(1, c - 1),
                last=(k == c - 1 and c > 2),
            )  # same goal every time, from lower each time

    def kyuin(s, at, goal, d=0.22, g=0.6, up=17):  # a squeal that whips up to its goal and stays there until it is cut
        t = T(d)
        u = np.minimum(1, t / min(0.10, 0.6 * d))
        p = goal - up * (1 - u) ** 1.7 + 0.18 * np.sin(TAU * 9 * t) * np.clip((t - 0.12) / 0.1, 0, 1)
        x = sync(p, 2.0 + 2.2 * u + 0.5 * t / d, det=11)
        q = TAU * np.cumsum(hz(p)) / SR
        b = np.sin(q + 1.2 * np.sin(2 * q))
        s.front(at, (x * 0.8 + 0.6 * np.stack([b, np.roll(b, 300)])) * env(t, 0.003, d, 0.006) * (0.8 + 0.2 * u), g)

    def rainbow(s, a, b, goals, g=0.6, acc=1.35, up=(12, 22)):  # overlapping squeals, each arriving higher, quickening toward b
        c = len(goals)
        e = np.linspace(0, 1, c + 1) ** (1 / acc)
        for k, n in enumerate(goals):
            x = a + (b - a) * e[k]
            s.kyuin(x, n, min((b - a) * (e[k + 1] - e[k]) * 1.5, b - x), g * (0.85 + 0.15 * k / max(1, c - 1)), up[0] + (up[1] - up[0]) * k / max(1, c - 1))

    def trill(s, at, d, n0, n1, g=0.5, rate=14):  # two high notes alternating evenly, never silent between them
        t = T(d)
        p = np.where((t * rate) % 2 < 1, float(n1), float(n0))
        s.front(at, (s.voice(p, t, 0.9) + 0.4 * s.voice(p - 12, t)) * env(t, 0.003, d, 0.004), g)

    def front(s, at, v, g):
        i = int(round(at * SR))
        k = min(s.y.shape[1] - i, v.shape[1])
        s.kq.append((i, v[:, :k], g))

    def voice(s, p, t, b=0.0):
        q = TAU * np.cumsum(hz(p)) / SR
        o = np.sin(q + (1.1 + b) * np.sin(q) + 0.6 * np.sin(2 * q))
        return 0.75 * sync(p, 1.9 + b + 0.7 * np.exp(-t / 0.03), det=9) + 0.5 * np.stack([o, np.roll(o, 260)])

    def stair(
        s, a, b, ch, goal, g=0.6, st=0.075, c=None
    ):  # even steps through the chord, ending one step short of `goal`, which sounds at b
        pc = sorted({int(n) % 12 for n in ch})
        S_ = [n for n in range(int(goal) - 40, int(goal)) if n % 12 in pc]
        c = c or max(3, int(round((b - a) / st)))
        S_ = S_[-c:]
        c = len(S_)
        w = (b - a) / c
        for k, n in enumerate(S_):
            t = T(w * 1.15)
            e = env(t, 0.003, w * 1.15, 0.02) * (0.8 + 0.2 * np.exp(-t / 0.03))
            s.front(
                a + k * w,
                (s.voice(np.full(len(t), float(n)), t, 0.8 * k / c) + 0.5 * s.voice(np.full(len(t), n - 12.0), t)) * e,
                g * (0.75 + 0.25 * k / c),
            )

    def land(s, at, goal, d, g=0.5, vib=0.12):  # the arrival: the goal held dead level, bright at first
        t = T(d)
        p = goal + vib * np.sin(TAU * 6.3 * t) * np.clip((t - 0.25) / 0.3, 0, 1)
        s.front(
            at,
            (s.voice(p, t, 1.6 * np.exp(-t / 0.09)) + 0.45 * s.voice(p - 12, t))
            * env(t, 0.003, d, 0.02)
            * (1 - 0.16 * (0.5 + 0.5 * np.sin(TAU * 12 * t))),
            g,
        )

    def glideto(s, a, b, n0, goal, g=0.5, ease=2.2):  # long climb, fast at first and settling toward the goal
        d = b - a
        t = T(d)
        u = t / d
        p = goal - (goal - n0) * (1 - u) ** ease
        e = env(t, 0.04, d, 0.006) * (0.45 + 0.55 * u)
        s.front(a, (s.voice(p, t, 0.6 * u) + 0.6 * s.voice(p - 12, t) + 0.4 * s.voice(p + 7, t)) * e, g)

    def swish(s, at, d, g=0.6):
        t = T(d)
        u = t / d
        x = tvlp(filt(noise(len(t)), 250), 500 * 14 ** (1 - np.abs(2 * u - 1.2).clip(0, 1)))
        s.a(at, x * np.sin(np.pi * np.minimum(1, u)) ** 1.2, 1.3 * g, 0.4)

    def turn(s, at, n, g=0.35):
        t = T(0.42)
        u = t / 0.42
        s.swish(at, 0.42, 0.35 * g / 0.35)
        s.a(at, sup(n - 10 + 12 * np.minimum(1, u * 2) ** 0.5, t, 3800, 3, 0.08) * np.sin(np.pi * u) ** 0.8, g * 0.6, 0.5)

    def lock(s, at, n, g=0.8, L=0.55):  # something heavy stops: thud with ring
        s.boom(at, 0.55 * g, L, 6000)
        t = T(L)
        x = sum(
            np.sin(TAU * hz(n) * q * t) * np.exp(-t / (0.30 - 0.05 * i)) * a
            for i, (q, a) in enumerate(((1, 1), (2.01, 0.6), (2.76, 0.5), (4.1, 0.25)))
        )
        s.a(at, np.stack([x, np.roll(x, 200)]) * env(t, 0.001, L, 0.05), 0.22 * g, 0.5)

    def off(s, at, g=0.8):
        t = T(0.5)
        s.a(at, np.tanh(2 * np.sin(TAU * np.cumsum(34 + 90 * np.exp(-t / 0.07)) / SR)) * np.exp(-t / 0.14), g, 0.2)
        s.a(at, tvlp(noise(len(t)), 250 + 6000 * np.exp(-t / 0.04)) * np.exp(-t / 0.09), 0.7 * g, 0.5)

    def drone(s, a, b, n=31, g=0.25):
        d = b - a
        t = T(d)
        x = np.tanh(1.6 * np.sin(TAU * hz(n) * t) + 0.4 * np.sin(TAU * hz(n) * 1.5 * t))
        s.a(a, (x * (0.75 + 0.25 * np.sin(TAU * 1.3 * t)) + tvlp(noise(len(t)), 350)) * env(t, 0.08, d, 0.02), g, 0.3)

    def drums(s, a, b, st, g=0.7, kick=(0, 4, 8, 12), sn=(4, 12)):
        k = 0
        while a + k * st < b - 0.02:
            q = k % 16
            at = a + k * st
            if q in kick:
                t = T(0.30)
                s.a(at, np.tanh(2.4 * np.sin(TAU * np.cumsum(46 + 130 * np.exp(-t / 0.025)) / SR) * np.exp(-t / 0.11)), 0.95 * g, 0.03)
                i = int(at * SR)
                z = min(len(s.duck) - i, 9600)
                s.duck[i : i + z] = np.minimum(s.duck[i : i + z], 1 - 0.30 * np.exp(-np.arange(z) / SR / 0.05))
            if q in sn:
                t = T(0.28)
                s.a(at, filt(noise(len(t)), 250, 8000) * np.exp(-t / 0.08) + 0.5 * np.sin(TAU * 190 * t) * np.exp(-t / 0.05), 1.0 * g, 0.45)
            t = T(0.09)
            s.a(at, filt(noise(len(t)), 5500, 12000) * np.exp(-t / (0.035 if q % 2 else 0.02)), 0.42 * g, 0.1)
            k += 1

    def cut(s, a, b=None):
        i = int(a * SR)
        j = int(b * SR) if b else None
        s.y[:, i:j] = 0
        s.w[:, i:j] = 0

    def mix(s, loud=-10.0, rev=1.5, bal=1.0):
        loud -= 2.2
        t = T(rev)
        ir = filt(R.standard_normal((2, len(t))), 180, 5200, 2) * np.exp(-t * 5.5 / rev)
        ir /= np.sqrt((ir**2).sum(1, keepdims=True))
        L = s.y.shape[1] + len(t)
        n = 1 << int(np.ceil(np.log2(L)))
        y = s.y * s.duck + np.fft.irfft(np.fft.rfft(s.w, n) * np.fft.rfft(ir, n), n)[:, : s.y.shape[1]]
        y = filt(y, 32, 12500, 2)
        f = np.fft.rfftfreq(y.shape[1], 1 / SR) + 1
        y = np.fft.irfft(np.fft.rfft(y) * 10 ** ((-3.5 / (1 + (5000 / f) ** 3)) / 20), y.shape[1])
        # broad tone balance toward the genre's octave-band shares (six wide bands, gently joined)
        n = 1 << int(np.ceil(np.log2(y.shape[1])))
        fr = np.fft.rfftfreq(n, 1 / SR) + 0.1
        X = np.fft.rfft(y, n)
        G = np.zeros(6)
        E = (30, 150, 400, 1200, 3500, 6000, 14000)
        C = np.log([75, 245, 690, 2050, 4600, 8600])
        for _ in range(5):
            P = (np.abs(X * 10 ** (np.interp(np.log(fr), C, G) / 20)) ** 2).sum(0)
            q = np.array([P[(fr >= l) & (fr < h)].sum() for l, h in zip(E, E[1:])])
            q /= q.sum()
            G += bal * np.clip(10 * np.log10(np.array(TGT) / (q + 1e-9)), -8, 8)
            G = np.clip(G - G[2], -18, 18)
        y = np.fft.irfft(X * 10 ** (np.interp(np.log(fr), C, G) / 20), n)[:, : y.shape[1]]
        # squeals ride in front: the mids of the bed step back while one sounds, and each is set against what is left there
        s.lead_ = np.zeros_like(y)
        if s.kq:
            N_ = y.shape[1]
            md = filt(filt(y, 600, 0, 2), 0, 7000, 2)
            dk = np.zeros(N_)
            K = np.zeros((2, N_ + 9600))
            for i, v, g in s.kq:
                dk[i : i + v.shape[1]] = np.maximum(dk[i : i + v.shape[1]], min(1, g / 0.6))
            dk = np.convolve(dk, np.hanning(1441) / np.hanning(1441).sum(), 'same')
            y = y - md * 0.55 * dk[None]
            for i, v, g in s.kq:
                k = v.shape[1]
                lo = np.sqrt((md[:, i : i + k] ** 2).mean()) * 0.45 + np.sqrt((y**2).mean()) * 0.12
                v = v / np.sqrt((v**2).mean()) * lo * 3.2 * (g / 0.65) ** 0.6
                K[:, i : i + k] += v
                K[:, i + 4300 : i + 4300 + k] += 0.22 * v[::-1]
            y = y + K[:, :N_]
            s.lead_ = K[:, :N_]
        # mono bass, then glue: slow gain riding and a soft ceiling
        m = (y[0] - y[1]) / 2
        m = 0.72 * filt(m, 140, 0, 2)
        c = y.mean(0)
        y = np.stack([c + m, c - m])
        p = np.convolve((y**2).mean(0), np.ones(4800) / 4800, 'same') ** 0.5
        q = np.quantile(p, 0.9)
        y = y * (1 + (p / q) ** 2) ** (-0.08)
        act = lambda v: np.quantile(np.add.reduceat((v**2).mean(0), np.arange(0, v.shape[1], 9600)) / 9600, 0.8)
        for _ in range(8):
            k = 10 ** ((loud - 10 * np.log10(act(y))) / 20)
            if abs(k - 1) < 0.02:
                break
            y = np.tanh(y * min(k, 2.0) * 1.05) / 1.05
        y *= 0.86 / max(0.86, np.abs(y).max() * 1.0)
        return y


def gate(n, a, b=None, r=0.004):  # 1 outside a..b, 0 inside, with r seconds of slope
    t = np.arange(n) / SR
    down_ = np.clip((a - t) / r + 1, 0, 1)
    return 0.5 - 0.5 * np.cos(np.pi * (down_ if b is None else np.maximum(down_, np.clip((t - b) / 0.001 + 1, 0, 1))))


def close(m, y, stop, tail=0.9, gaps=(), room=-13.0, echo=0.8):
    """Cut the finished mix dead at `stop`, and silence each (from, to) in `gaps` before a hit.

    Measured on real machines: 10 dB down in a few ms, then about -20 dB at .17 s and -40 dB at .6 s, treble first.
    """
    n = int(round(stop * SR))
    L = n + int(round(tail * SR))
    pad = lambda x: np.concatenate([x[:, :L], np.zeros((2, max(0, L - x.shape[1])))], 1)
    y = pad(y)
    k = pad(m.lead_) * np.sqrt((y**2).mean() / ((m.lead_**2).mean() + 1e-9)) * 0.7
    cut = gate(L, stop)
    gap = np.ones(L)
    for a, b in gaps:
        gap *= gate(L, a, b)
    dry = y * cut * gap
    t = T(1.4)
    w = R.standard_normal((2, len(t)))
    ir = filt(w, 120, 1400, 2) * np.exp(-t * 4.6) + 0.8 * filt(w[::-1], 1400, 6500, 2) * np.exp(-t * 7.0)
    ir /= np.sqrt((ir**2).sum(1, keepdims=True))
    z = 1 << int(np.ceil(np.log2(L + len(t))))
    rv = np.fft.irfft(np.fft.rfft(dry + 0.6 * k * cut * gap, z) * np.fft.rfft(ir, z), z)[:, :L]
    for j in range(1, 6):  # the leading line comes back every .15 s, darker and quieter each time
        i = int(0.15 * j * SR)
        if i >= L:
            break
        e = filt((k * cut * gap)[:, : L - i], 300, 7000 * 0.72**j, 2)
        rv[:, i:] += echo * 0.32 * 0.58**j * (e if j % 2 else e[::-1])
    ref = np.sqrt((dry[:, n - int(0.10 * SR) : n - 240] ** 2).mean())
    now = np.sqrt((rv[:, n : n + int(0.05 * SR)] ** 2).mean()) + 1e-9
    rv *= ref / now * 10 ** (room / 20)
    out = dry + rv * (1 - cut) + 0.04 * rv * (1 - gap)
    k = int(min(0.25, tail * 0.5) * SR)
    out[:, -k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    return out


def wr(n, y, fade=0.004):
    os.makedirs(D, exist_ok=True)
    y = y.copy()
    k = int(fade * SR)
    y[:, -k:] *= np.linspace(1, 0, k)
    with wave.open(D + n + '.wav', 'wb') as o:
        o.setnchannels(2)
        o.setsampwidth(2)
        o.setframerate(SR)
        o.writeframes(np.rint(np.clip(y, -1, 1).T * 32767).astype('<i2').tobytes())


def mp3(n, kbps=128):  # the wav of wr() as a game file
    out = f'{ROOT}/public/sounds/{n}.mp3'
    args = ['-i', f'{D}{n}.wav', '-ar', '44100', '-b:a', f'{kbps}k', '-map_metadata', '-1', out]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)
