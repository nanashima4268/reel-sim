"""A small orchestra played from recorded single notes: VSCO 2 Community Edition (Versilian Studios, CC0 1.0).

    python3 tools/synth/orch.py fetch    the notes used here, about 530 MB, into out/vsco/ (not committed)
    python3 tools/synth/orch.py          the index: instrument, notes, layers, how far each note is off its name

Only music made with it is shipped (tools/synth/p1.py). A note is played from the nearest recorded one, moved in pitch by
at most a few semitones; loudness picks the layer, repeated notes take turns between recordings, no two begin exactly
together, and a phrase breathes: that is what separates players from an organ. Notes are MIDI numbers, times seconds.
"""
import functools
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request

import numpy as np

from engine import ROOT, SR, T, filt

HOME = ROOT + '/out/vsco/'
REPO = 'sgossner/VSCO-2-CE'
WANTED = re.compile(r'^(Strings/(Violin Section/(Spic|susVib)|Viola Section/spic|Cello Section/(susvib|spic)|Solo Contrabass/SusVib)/'
                    r'|Brass/(F Horn/(sus|stac)|Trumpet/(sus|stac)|Tenor Trombone/sus)/|Woodwinds/Flute/susvib/'
                    r'|Percussion/(Timpani/Timp|Glock/|BDrumNew|Snare2-HitSN|cymbal-crash|susCymb1-cresc|Triangle6-Hit_))')
PITCHED = {'violins': 'Violin_Section/susVib', 'violins.spic': 'Violin_Section/Spic', 'violas.spic': 'Viola_Section/spic',
           'cellos': 'Cello_Section/susvib', 'cellos.spic': 'Cello_Section/spic', 'bass': 'Solo_Contrabass/SusVib',
           'horn': 'F_Horn/sus', 'horn.stac': 'F_Horn/stac', 'trumpet': 'Trumpet/sus', 'trumpet.stac': 'Trumpet/stac', 'trombone': 'Tenor_Trombone/sus',
           'flute': 'Flute/susvib', 'timpani': 'Percussion/Timpani', 'glock': 'Percussion/Glock'}
DRUMS = {'bdrum': 'BDrumNewhit', 'snare': 'Snare2-HitSN', 'crash': 'cymbal-crash', 'cresc': 'susCymb1-cresc', 'triangle': 'Triangle6-Hit'}
LAYER = {'ppp': 1, 'pp': 1, 'p': 2, 'mp': 2, 'mf': 3, 'medium': 3, 'f': 4, 'ff': 5, 'fff': 6}


def fetch():
    tree = json.load(urllib.request.urlopen(f'https://api.github.com/repos/{REPO}/git/trees/master?recursive=1'))['tree']
    names = [f['path'] for f in tree if f['type'] == 'blob' and WANTED.match(f['path'])]
    os.makedirs(HOME, exist_ok=True)
    with open(HOME + 'curl.cfg', 'w') as o:
        for n in names:
            o.write(f'url = "https://raw.githubusercontent.com/{REPO}/master/{urllib.parse.quote(n)}"\noutput = "{HOME}w/{n.replace(" ", "_")}"\n')
    subprocess.run(['curl', '-sS', '--fail', '--create-dirs', '--parallel', '--parallel-max', '6', '-K', HOME + 'curl.cfg'], check=True)


def read(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, 'f4').reshape(-1, 2).T.copy()


def pitch(x, near):
    """MIDI number of a note named `near`, from the strongest common spacing of its partials"""
    y = x.mean(0)
    a = int(0.12 * SR)
    y = y[a:a + int(0.8 * SR)] if len(y) > 0.5 * SR else y
    n = 1 << 18
    F = np.abs(np.fft.rfft(y * np.hanning(len(y)), n))
    best = None
    for c in np.arange(-0.7, 0.71, 0.02):
        f = 440 * 2 ** ((near + c - 69) / 12)
        s = sum(np.log(1e-6 + F[int(f * k * n / SR) - 1:int(f * k * n / SR) + 3].max()) for k in range(1, 7) if f * k < 9000)
        if best is None or s > best[0]:
            best = (s, c)
    return near + best[1]


STEPS = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)


def index():
    """[{path, note (real), layer, start, rms}] per instrument, kept beside the recordings"""
    keep = HOME + 'index.json'
    if os.path.exists(keep):
        return json.load(open(keep))
    out = {k: [] for k in (*PITCHED, *DRUMS)}
    for folder, _, files in os.walk(HOME + 'w'):
        for f in sorted(files):
            p = f'{folder}/{f}'
            name = next((k for k, v in PITCHED.items() if f'/{v}/' in p), None) or next((k for k, v in DRUMS.items() if f.startswith(v)), None)
            if not name:
                continue
            x = read(p)
            e = np.sqrt(np.convolve((x ** 2).mean(0), np.ones(240) / 240, 'same'))
            top = e.max()
            start = max(0, int(np.argmax(e > top * 0.06)) - 96)
            # how long it takes to speak, and how loud it then is
            a, b = start + int(0.15 * SR), start + SR
            body = float(np.sqrt((x[:, a:b] ** 2).mean())) if x.shape[1] > b else 0.0
            rise = e[start:start + int(0.6 * SR)]
            speak = float(np.argmax(rise > 0.6 * min(top, np.median(e[a:b]) if x.shape[1] > b else top))) / SR
            v = re.search(r'_v(\d+)', f)
            d = re.search(r'_(ppp|pp|p|mp|mf|medium|f|ff|fff)_', f)
            it = dict(path=p[len(HOME):], layer=int(v[1]) if v else LAYER[d[1]] if d else 1, start=start, top=float(top), body=body, speak=speak, long=float(x.shape[1] / SR))
            if name in PITCHED:
                m = re.search(r'_([A-G]#?)(\d)[_.]', f)
                if name == 'timpani':
                    it['note'] = None
                elif not m:
                    continue
                else:
                    it['note'] = float(pitch(x, 12 * (int(m[2]) + 2) + STEPS[m[1][0]] + ('#' in m[1])))
                    it['named'] = 12 * (int(m[2]) + 2) + STEPS[m[1][0]] + ('#' in m[1])
            out[name].append(it)
    json.dump(out, open(keep, 'w'))
    return out


@functools.lru_cache(maxsize=None)
def load(path):
    return read(HOME + path)


@functools.lru_cache(maxsize=None)
def timpani():
    """[(note, item)]: the strongest partial of each drum tells its pitch"""
    out = []
    for it in index()['timpani']:
        y = load(it['path']).mean(0)[it['start']:it['start'] + SR]
        F = np.abs(np.fft.rfft(y * np.hanning(len(y)), 1 << 18))
        f = np.fft.rfftfreq(1 << 18, 1 / SR)
        w = (f > 60) & (f < 220)
        out.append((69 + 12 * np.log2(f[w][F[w].argmax()] / 440), it))
    return out


@functools.lru_cache(maxsize=None)
def beat(path, start, held):
    """(first sample to play, seconds from there to the moment the ear takes as the note's beginning)

    Recordings begin anywhere: a bow may be heard on the string a quarter of a second before the stroke. The stroke is
    where the loudness first passes 60 % of what it comes to; at most a little of what is before it is kept."""
    x = load(path)[:, start:start + int(0.9 * SR)]
    e = np.sqrt(np.convolve((x ** 2).mean(0), np.ones(240) / 240, 'same'))
    full = np.median(e[int(0.3 * SR):]) if held else e[:int(0.45 * SR)].max()
    k = int(np.argmax(e > 0.6 * full))
    lead = min(k, int((0.085 if held else 0.02) * SR))
    return start + k - lead, lead / SR


class Tempo:
    """120 a minute that breathes: a phrase leans forward in its middle and takes its time at its end; `length` stays exact"""

    def __init__(s, beats, q, give=0.012, phrase=32):
        b = np.arange(0, beats + 1e-9, 0.05)
        u = (b % phrase) / phrase
        slow = 1 + give * (0.5 - np.sin(np.pi * u)) + 2.2 * give * np.exp(-((u - 1) / 0.035) ** 2)
        t = np.concatenate(([0], np.cumsum((slow[1:] + slow[:-1]) / 2 * 0.05)))
        s.b, s.t, s.beats, s.length = b, t * beats * q / t[-1], beats, beats * q

    def __call__(s, b):
        k = b // s.beats
        return float(k * s.length + np.interp(b - k * s.beats, s.b, s.t))


class Hall:
    """a stage: every player adds to the dry mix and, by distance, to the room. Places are given in beats."""

    def __init__(s, tempo, seconds, seed=1):
        n = int(seconds * SR)
        s.at = tempo
        s.dry, s.wet = np.zeros((2, n), 'f4'), np.zeros((2, n), 'f4')
        s.r = np.random.default_rng(seed)
        s.turn, s.sum = {}, {}

    def put(s, t, x, gain, pan, far, name):
        """x from t seconds on"""
        i = int(round(t * SR))
        if i < 0:
            # before the loop's beginning is its end
            i += int(round(s.at.length * SR))
        n = min(x.shape[1], s.dry.shape[1] - i)
        if n <= 0:
            return
        k = (name, int(t // 16))
        s.sum[k] = s.sum.get(k, 0) + float((x[:, :n] ** 2).sum()) * gain ** 2
        a = (pan + 1) * np.pi / 4
        g = np.array([[np.cos(a)], [np.sin(a)]], 'f4') * 1.414 * gain
        s.dry[:, i:i + n] += x[:, :n] * g * (1 - 0.45 * far)
        s.wet[:, i:i + n] += x[:, :n] * g * (0.25 + 0.75 * far)

    def choose(s, name, items, want, note=None):
        if note is not None:
            near = min(abs(i['note'] - note) for i in items)
            items = [i for i in items if abs(i['note'] - note) < near + 0.6]
        items = [i for i in items if i['layer'] == min({i['layer'] for i in items}, key=lambda k: abs(k - want))]
        key = (name, items[0]['path'])
        s.turn[key] = s.turn.get(key, -1) + 1
        return items[s.turn[key] % len(items)]

    def layers(s, name, vel):
        """the recordings to use for this strength: one, or two that share it where they meet"""
        have = sorted({i['layer'] for i in index()[name]})
        at = np.clip(vel, 0, 0.999) * len(have) - 0.5
        k = int(np.floor(at))
        f = float(np.clip((at - k - 0.3) / 0.4, 0, 1))
        lo, hi = have[max(0, k)], have[min(len(have) - 1, k + 1)]
        return [(lo, 1.0)] if lo == hi or f == 0 else [(hi, 1.0)] if f == 1 else [(lo, np.sqrt(1 - f)), (hi, np.sqrt(f))]

    def cut(s, it, note, d, release, held, joined=False, slide=0.0):
        """a recorded note at the wanted pitch, let go d seconds after its beat. joined: out of the note before, without a
        new stroke; slide: semitones from which the finger comes. Returns the sound and the seconds before its beat."""
        x = load(it['path'])
        first, lead = beat(it['path'], it['start'], held)
        if joined:
            first, lead = first + int((lead + 0.11) * SR), 0.035
        n = int((lead + d + release) * SR)
        t = np.arange(n) / SR
        bend = slide * np.clip(1 - (t - lead + 0.02) / 0.075, 0, 1) ** 1.5 if slide else 0
        k = 2 ** ((note - it['note'] + bend) / 12)
        at = first + (np.cumsum(np.broadcast_to(k, (n,))) if slide else t * SR * k)
        at = at[at < x.shape[1] - 2]
        j = at.astype(int)
        f = (at - j).astype('f4')
        t = t[:len(at)]
        y = x[:, j] * (1 - f) + x[:, j + 1] * f
        # what sounds before the beat only leads up to it, or a slow bow would be heard early
        shape = np.clip(t / (0.07 if joined else max(0.002, lead)), 0, 1) ** (1 if held else 1.5) * np.clip((lead + d + release - t) / release, 0, 1) ** 1.6
        return y * shape.astype('f4') / (4.5 * it['body'] if held and it['body'] else it['top']), lead

    def note(s, name, b, n, beats, vel=0.6, gain=1.0, pan=0.0, far=0.4, release=0.16, late=0.006, swell=None, tune=0.0, joined=False, slide=0.0, span=24.0, bright=1.0):
        """a note for `beats` from beat b. vel 0-1: which recordings, how loud (span dB from 0 to 1) and how bright.
        swell: strength along the note, 1 = as it is; a player who swells also grows brighter."""
        held = '.' not in name and name != 'glock'
        v = float(np.clip(vel + 0.03 * s.r.standard_normal(), 0.02, 0.999))
        t0 = s.at(b)
        d = s.at(b + beats) - t0
        parts = []
        for layer, g in s.layers(name, v) if held else [(max(s.layers(name, v), key=lambda k: k[1])[0], 1.0)]:
            it = s.choose(name, index()[name], layer, n)
            y, lead = s.cut(it, n + tune + 0.025 * s.r.standard_normal(), d, release, held, joined, slide)
            parts.append((y * g, lead))
        lead = max(k for _, k in parts)
        size = max(y.shape[1] + int((lead - k) * SR) for y, k in parts)
        y = np.zeros((2, size), 'f4')
        for x, k in parts:
            i = int((lead - k) * SR)
            y[:, i:i + x.shape[1]] += x
        u = np.linspace(0, 1, size)
        curve = np.interp(u, np.linspace(0, 1, len(swell)), swell) if swell else np.ones(size)
        if held and d > 0.35:
            # no breath or bow is even
            curve = curve * (1 + 0.035 * np.interp(u, np.linspace(0, 1, 7), s.r.standard_normal(7)))
        air = filt(y, 1700, 0, 1)
        dark = bright * 10 ** (-9 * (1 - v) / 20) * (1.0 if not held else 1) * curve ** 1.3
        y = (y - air) * curve + air * dark * curve
        s.put(t0 - lead + late * s.r.standard_normal(), y.astype('f4'), gain * 10 ** ((v - 1) * span / 20), pan, far, name)

    def hit(s, name, b, vel=0.6, gain=1.0, pan=0.0, far=0.4, d=6.0, release=0.4, late=0.003, span=22.0):
        """a drum or cymbal"""
        v = float(np.clip(vel + 0.03 * s.r.standard_normal(), 0.02, 0.999))
        have = sorted({i['layer'] for i in index()[name]})
        it = s.choose(name, index()[name], have[int(v * len(have))])
        x, lead = s.cut({**it, 'note': 0.0}, 0.0, min(d, it['long']), release, False)
        s.put(s.at(b) - lead + late * s.r.standard_normal(), x, gain * 10 ** ((v - 1) * span / 20), pan, far, name)

    def drum(s, b, n, vel=0.6, gain=1.0, d=2.0):
        """timpani"""
        near = min(abs(k - n) for k, _ in timpani())
        items = [{**i, 'note': k} for k, i in timpani() if abs(k - n) < near + 0.7]
        have = sorted({i['layer'] for i in items})
        x, lead = s.cut(s.choose(f'timpani{round(n)}', items, have[int(min(0.999, vel) * len(have))]), n, d, 0.5, False)
        s.put(s.at(b) - lead + 0.003 * s.r.standard_normal(), x, gain * 10 ** ((vel - 1) * 24 / 20), 0.15, 0.6, 'timpani')

    def roll(s, a, b, n, v0, v1, gain=1.0):
        """a timpani roll that grows from beat a to b"""
        t, k = a, 0
        while t < b - 0.05:
            u = (t - a) / (b - a)
            s.drum(t, n, v0 + (v1 - v0) * u ** 1.4 + (0.03 if k % 2 else 0), gain * 0.62, 0.9)
            t += 0.165 - 0.02 * u + 0.006 * s.r.standard_normal()
            k += 1

    def upto(s, name, b, gain=1.0, pan=0.0, d=2.0):
        """a recorded crescendo whose loudest moment falls on beat b"""
        it = min(index()[name], key=lambda i: i['long'])
        x = load(it['path'])
        e = np.convolve((x ** 2).mean(0), np.ones(4800) / 4800, 'same')
        k = int(e.argmax())
        a = max(0, k - int(d * SR))
        y = x[:, a:k + int(0.25 * SR)] / it['top']
        t = np.arange(y.shape[1]) / SR
        y = y * (np.clip(t / (0.7 * d), 0, 1) ** 1.5 * np.clip((t[-1] - t) / 0.25, 0, 1)).astype('f4')
        s.put(s.at(b) - (k - a) / SR, y, gain, pan, 0.6, name)

    def report(s):
        names = sorted({k for k, _ in s.sum})
        for n in names:
            print(f'{n:13s}', ' '.join(f'{10 * np.log10(s.sum.get((n, k), 0) / (32 * SR) + 1e-9):6.1f}' for k in range(5)))

    def mix(s, wet=0.5, decay=1.9):
        """the hall's early reflections and tail; what runs past the end returns at the beginning, so the loop has no seam"""
        r = np.random.default_rng(77)
        t = T(decay * 1.25)
        out = []
        for ch in range(2):
            ir = filt(r.standard_normal(len(t)), 160, 9000, 1) * np.exp(-6.9 * t / decay)
            dark = filt(r.standard_normal(len(t)), 120, 2600, 1) * np.exp(-6.9 * t / (decay * 1.25))
            ir = (ir * np.exp(-t / 0.35) + dark) * np.clip((t - 0.018) / 0.03, 0, 1)
            ir /= np.sqrt((ir ** 2).sum())
            for k in range(9):
                ir[int(SR * (0.011 + 0.0075 * k + 0.004 * r.random()))] += (0.16 - 0.012 * k) * (1 if r.random() < 0.6 else -1)
            n = s.wet.shape[1] + len(ir)
            m = 1 << int(np.ceil(np.log2(n)))
            y = np.fft.irfft(np.fft.rfft(s.wet[ch], m) * np.fft.rfft(ir, m), m)[:s.dry.shape[1]]
            y = s.dry[ch] + wet * y
            n = int(round(s.at.length * SR))
            z = y[:n].copy()
            tail = y[n:2 * n]
            z[:len(tail)] += tail
            out.append(z)
        return np.stack(out)


if __name__ == '__main__':
    if sys.argv[1:] == ['fetch']:
        fetch()
    for k, v in index().items():
        notes = sorted({i.get('named') for i in v if i.get('named')})
        off = [i['note'] - i['named'] for i in v if i.get('named')]
        print(f'{k:13s} speaks in {np.median([i["speak"] for i in v]) * 1000:.0f} ms, {len(v):3d} files, layers {sorted({i["layer"] for i in v})}, notes {notes[:1]}..{notes[-1:]} ({len(notes)}), off by {np.round(np.quantile(off, (0, .5, 1)), 2).tolist() if off else "-"}, {np.median([i["long"] for i in v]):.1f} s')
