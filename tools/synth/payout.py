"""Measure a payout, real or ours, with one ruler (docs/research/medals.md). Needs numpy and ffmpeg.

    python3 tools/synth/payout.py <file> [start s] [length s]

Bands: energy per third of an octave in the payout, dB under the loudest. Strokes: distinct peaks a second above 2.5 kHz.
Crest: peak over rms. Spread: 1 ms levels above 2.5 kHz against their median, at 5/25/75/90/95 %. Rings: decay (T60, ms) of
the narrow lines near 10.5 and 17.6 kHz, 10/50/90 %.
"""
import sys

import numpy as np
from measure import SR, load


def stft(x, n, h):
    i = np.arange(n)[None] + h * np.arange((len(x) - n) // h + 1)[:, None]
    return np.abs(np.fft.rfft(x[i] * np.hanning(n), axis=1)) ** 2, h / SR, np.fft.rfftfreq(n, 1 / SR)


def bands(x):
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    c = np.array([125 * 2 ** (k / 3) for k in range(22)])
    e = np.array([p[(f >= q * 2 ** (-1 / 6)) & (f < q * 2 ** (1 / 6))].sum() for q in c])
    return c, 10 * np.log10(e / e.max() + 1e-9)


def rings(x, lo, hi):
    P, dt, f = stft(np.pad(x, 2048), 1024, 48)
    S = 10 * np.log10(P[:, (f > lo) & (f < hi)] + 1e-12)
    out = []
    for y in S.T:
        floor, i = np.median(y), 20
        while i < len(y) - 40:
            if y[i] > floor + 15 and y[i] == y[i - 20:i + 20].max():
                k = i
                while k < len(y) - 1 and y[k + 1] < y[k] + 1 and y[k] > y[i] - 25:
                    k += 1
                if (k - i) * dt > 0.03:
                    u = np.arange(k - i) * dt
                    a = np.polyfit(u, y[i:k], 1)
                    if np.std(y[i:k] - np.polyval(a, u)) < 1.5:
                        out.append(-60000 / a[0])
                i = k + 1
            else:
                i += 1
    return out


if __name__ == '__main__':
    at = [float(v) for v in sys.argv[2:4]]
    x = load(sys.argv[1], *at).astype(float)
    c, e = bands(x)
    print('bands ', ' '.join(f'{round(a)}:{b:.0f}' for a, b in zip(c, e)))
    X = np.fft.rfft(x)
    X[np.fft.rfftfreq(len(x), 1 / SR) < 2500] = 0
    h = np.fft.irfft(X, len(x))
    v = np.sqrt((h[:len(h) // 48 * 48].reshape(-1, 48) ** 2).mean(1))
    m = np.median(v)
    k = [i for i in range(12, len(v) - 12) if v[i] == v[i - 10:i + 11].max() and v[i] > 1.8 * m]
    print(f'rms {10 * np.log10((x ** 2).mean()):.1f} dBFS, peak {20 * np.log10(np.abs(x).max()):.1f}; strokes {len(k) * SR / len(x):.0f}/s; crest {20 * np.log10(np.abs(h).max() / h.std()):.1f} dB;',
          'spread', np.percentile(20 * np.log10(v / m + 1e-9), [5, 25, 75, 90, 95]).round().astype(int).tolist())
    for lo, hi in ((9400, 11800), (16700, 19000)):
        r = rings(x, lo, hi)
        print(f'rings {lo}-{hi} Hz: {len(r)}', np.percentile(r, [10, 50, 90]).round().astype(int).tolist() if r else '')
