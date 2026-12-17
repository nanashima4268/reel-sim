"""Measure short sounds with one ruler, for real-machine statistics and for our own files (docs/research/sound-machines.md).

    python3 tools/synth/measure.py public/sounds/*.mp3

Columns: len20/len40 = ms from the onset until the level stays 20/40 dB under the peak; rise = ms from -20 dB to the
peak; top = strongest partial (Hz); cent = spectral centroid (Hz); low/mid/high = energy share (%) below 250 Hz,
250-2500 Hz, above 2500 Hz; tone = share of the energy in the 12 strongest narrow peaks (100 = pure tones, low = noise);
rms = level over the len20 part (dBFS); peak (dBFS).
"""
import subprocess
import sys

import numpy as np

SR = 48000
HOP = 120  # 2.5 ms


def load(path, start=None, length=None):
    cmd = ['ffmpeg', '-v', 'quiet']
    if start is not None:
        cmd += ['-ss', str(start)]
    if length is not None:
        cmd += ['-t', str(length)]
    cmd += ['-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, 'f4')


def envelope(x):
    """RMS over 5 ms windows, every 2.5 ms, in dBFS"""
    n = max(1, (len(x) - HOP * 2) // HOP + 1)
    pad = np.pad(x, (0, HOP * 2))
    return np.array([10 * np.log10((pad[i * HOP:(i + 2) * HOP] ** 2).mean() + 1e-12) for i in range(n)])


def measure(x):
    e = envelope(x)
    k = int(e.argmax())
    top = e[k]
    # first frame that belongs to the sound: within 20 dB of the peak
    on = int(np.argmax(e > top - 20))

    def length(drop):
        loud = np.where(e > top - drop)[0]
        return (loud[-1] - on + 1) * HOP * 1000 / SR

    l20, l40 = length(20), length(40)
    seg = x[on * HOP:on * HOP + max(1024, int(l20 * SR / 1000))]
    n = max(8192, 1 << int(np.ceil(np.log2(len(seg)))))
    p = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), n)) ** 2
    f = np.fft.rfftfreq(n, 1 / SR)
    ok = (f > 30) & (f < 16000)
    p, f = p[ok], f[ok]
    tot = p.sum() + 1e-20
    q = p.copy()
    tonal = 0.0
    width = max(2 * SR / len(seg), 10)
    for _ in range(12):
        i = int(q.argmax())
        near = np.abs(f - f[i]) < width
        tonal += q[near].sum()
        q[near] = 0
    return dict(len20=l20, len40=l40, rise=(k - on) * HOP * 1000 / SR, top=float(f[p.argmax()]), cent=float((f * p).sum() / tot),
                low=100 * p[f < 250].sum() / tot, mid=100 * p[(f >= 250) & (f < 2500)].sum() / tot, high=100 * p[f >= 2500].sum() / tot,
                tone=100 * tonal / tot, rms=float(10 * np.log10((seg ** 2).mean() + 1e-12)), peak=float(20 * np.log10(np.abs(x).max() + 1e-9)))


if __name__ == '__main__':
    keys = ['len20', 'len40', 'rise', 'top', 'cent', 'low', 'mid', 'high', 'tone', 'rms', 'peak']
    print('| file | ' + ' | '.join(keys) + ' |\n' + '|---' * (len(keys) + 1) + '|')
    for path in sys.argv[1:]:
        m = measure(load(path))
        print(f"| {path.split('/')[-1]} | " + ' | '.join(f'{m[k]:.0f}' for k in keys) + ' |')
