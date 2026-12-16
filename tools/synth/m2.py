"""Machine 2 LCD announcements: python3 tools/synth/m2.py writes out/synth/m2-*.wav and public/sounds/m2-*.mp3.

Times are seconds from the cue and follow src/front/lcd/announce.ts: letters land at .10-.24, turn one by one from 1.0,
and the last two or three hits are the closing beats of the title.
"""

from engine import *

D1 = (50, 57, 62, 66, 69)
D2 = (50, 57, 62, 66, 69, 74)
G1 = (55, 62, 67, 71, 74)
F1 = (53, 60, 65, 69, 72)
A1 = (57, 64, 69, 73, 76)
DM = (50, 57, 62, 65)


def mega(m, at, ch, hold, g=1.0, lead=None, L=2.0):
    m.boom(at, 1.05 * g, L)
    m.boom(at + 0.035, 0.35 * g, 1.2, 5000)
    m.wall(at, hold, ch, 0.85 * g, (9000, 3200), 7)
    lead and m.lead(at, [(0, lead - 9), (0.07, lead), (hold, lead)], hold, 0.32 * g)


def turns(m, n, base, at=1.0):
    [m.turn(at + 0.14 * k, base + (0, 3, 5, 7, 10, 12)[k], 0.5) for k in range(n)]


def end(m, at, ch, goal, d=0.2):
    m.boom(at, 1.05, 0.6)
    m.wall(at, d, ch, 1.0, (9000, 4000))
    m.land(at, goal, d, 0.5)


TAIL = 0.60  # the ending fades out over this time, see wr()
RUN = 10  # squeals in a run where the letters are rainbow (real machines: 6 to 20 and more at this pace)


def big(name, first, c0, g0, at0, n, mid, beats, goals, chords, loud=-9.5, ky=None, pre=None):
    b1, b2 = beats
    m = W(b2 + 0.11 + TAIL)
    m.boom(0, 0.8, 0.9)
    m.swish(0, 0.2, 0.7)  # white flash on 0
    if pre:
        pre(m)
    else:
        m.stair(0.0, at0 - 0.004, c0, g0, 0.5, 0.03)
    mega(m, at0, c0, 1.0 - at0 + 0.02, 1.05, g0, 2.4)
    m.land(at0, g0, 0.60, 0.55)
    m.bed(at0, b1 - 0.02, c0[0] - 12, 0.75, (1500, 3200), rise=2)
    m.wall(1.0, b1 - 1.0, mid, 0.62, (3200, 6000), 3)
    turns(m, n, 74)
    m.glideto(b1 - 0.78, b1 - 0.06, 62, goals[0] - 1, 0.5, 1.8)
    m.rise(b1 - 0.75, b1 - 0.05, 55, 79, 0.55)
    m.stair(b1 - 0.36, b1 - 0.004, mid, goals[0], 0.6)
    if ky:
        m.kyus(b1 - 1.04, b1 - 0.02, 98, 98, RUN, 0.45, 1.2)
    mega(m, b1, chords[0], b2 - b1, 1.15, goals[0], 1.8)
    m.land(b1, goals[0], b2 - b1 - 0.05, 0.6)
    m.bed(b1, b2, chords[0][0] - 12, 0.7, (2200, 3000))
    end(m, b2, chords[1], goals[1], 0.16)
    wr(name, m.mix(loud), 0.57)


def hold():
    m = W(0.34)
    m.off(0, 1.0)
    wr('m2-hold', m.mix(-15), 0.12)  # the same for every result


def direct():
    big('m2-direct', 0, D1, 86, 0.20, 6, G1, (2.02, 2.44), (91, 91), (G1, D2), ky=True)


def ceiling():  # trembling swell, one goal, then it tears open
    def pre(m):
        t = T(0.92)
        u = t / 0.92
        tr = np.where((11 * t) % 1 < 0.5, 0.0, 5.0)
        m.a(
            0.04,
            (sup(69 + tr, t, 1800 + 5000 * u, 5, 0.12) + 0.7 * sup(57 + tr, t, 2500, 5, 0.12)) * env(t, 0.01, 0.92, 0.03) * (0.6 + 0.4 * u),
            0.34,
            0.35,
        )
        for k in range(10):
            m.boom(0.04 + k / 11, 0.22 + 0.02 * k, 0.3, 2500)
        m.stair(0.0, 0.196, DM, 81, 0.45, 0.04)

    big('m2-ceiling', 0, DM, 81, 0.20, 6, F1, (1.98, 2.70), (86, 86), (D1, D2), pre=pre)


def drops(m, c, g):
    [
        (
            m.lock(at, 57 + 5 * k, 0.75 + 0.12 * k, 0.8),
            m.land(at, (g - 12, g - 9, g - 5, g)[k], 0.06 if k < 3 else 0.5, 0.45 + 0.04 * k),
            m.wall(at, 0.07, c[:3], 0.6, (5000, 4000), 7),
        )
        for k, at in enumerate((0.06, 0.12, 0.18, 0.24))
    ]


def cz():
    m = W(1.97 + TAIL)
    m.boom(0, 0.6, 0.8)
    m.swish(0, 0.2, 0.6)
    drops(m, F1, 77)
    mega(m, 0.24, F1, 0.80, 0.9, 77)
    m.bed(0.24, 1.58, 41, 0.65, (1200, 2600), rise=2)
    m.wall(1.0, 0.58, (55, 62, 67, 70), 0.55, (2800, 5200), 3)
    turns(m, 4, 72)
    m.rise(1.0, 1.55, 53, 74, 0.5)
    m.stair(1.22, 1.575, (55, 62, 67, 70), 81, 0.6)
    mega(m, 1.58, A1[:4], 0.28, 1.0, 81, 1.4)
    m.land(1.58, 81, 0.26, 0.55)
    end(m, 1.86, A1, 81, 0.14)
    wr('m2-cz', m.mix(-10.5), 0.55)


def czwin():
    big('m2-czwin', 0, D1, 81, 0.20, 5, F1, (1.90, 2.28), (86, 86), (D1, D2))


def cont():  # three letters lock on one same note, then the wall opens
    m = W(2.25 + TAIL)
    m.boom(0, 0.7, 0.8)
    m.rise(0, 0.49, 55, 74, 0.6)
    t = T(0.47)
    m.a(
        0.02,
        sup(62 + 12 * t / 0.47, t, 3000, 5, 0.1) * (1 - 0.3 * np.sin(TAU * np.cumsum(26 - 12 * t / 0.47) / SR)) * env(t, 0.01, 0.47, 0.01),
        0.25,
        0.3,
    )
    m.stair(0.10, 0.495, DM, 81, 0.5)
    for k, at in enumerate((0.50, 0.58, 0.66)):
        m.lock(at, 69 + 4 * k, 0.8 + 0.12 * k, 0.9)
        m.land(at, 81, 0.076 if k < 2 else 0.46, 0.55)
        m.wall(at, 0.085 if k < 2 else 0.40, (DM, F1, D1)[k], 0.75, (7000, 3500), 7)
    m.boom(0.66, 0.9, 1.8)
    m.lead(0.66, [(0, 81), (0.4, 81)], 0.42, 0.3)
    m.bed(0.5, 1.8, 38, 0.75, (1500, 3200), rise=2)
    m.wall(1.04, 0.78, G1, 0.62, (3200, 6000), 3)
    turns(m, 3, 76)
    m.rise(1.05, 1.77, 55, 81, 0.6)
    m.stair(1.32, 1.816, G1, 86, 0.6)
    mega(m, 1.82, D1, 0.32, 1.15, 86, 1.8)
    m.land(1.82, 86, 0.28, 0.6)
    end(m, 2.14, D2, 86, 0.16)
    wr('m2-cont', m.mix(-9.5), 0.57)


def add100():
    def pre(m):
        m.stair(0, 0.116, D1, 86, 0.5, 0.03)

    big('m2-add100', 0, D1, 86, 0.12, 5, G1, (1.92, 2.37), (91, 91), (G1, D2), ky=True, pre=pre)


def add():  # frequent: small, one climb, one landing
    m = W(0.72 + TAIL)
    m.boom(0, 0.45, 0.6)
    m.stair(0, 0.116, D1, 86, 0.5, 0.03)
    mega(m, 0.12, D1, 0.50, 0.8, 86, 0.9)
    m.land(0.12, 86, 0.46, 0.5)
    m.bed(0.12, 0.64, 38, 0.45, (1600, 1400))
    wr('m2-add', m.mix(-12), 0.60)


def goon():  # it goes on, not a win: the climb stops on an open note and stays there
    m = W(1.2 + TAIL)
    drops(m, F1, 74)
    m.wall(0.24, 0.22, (53, 60, 65, 67), 0.75, (5000, 3000))
    m.bed(0.24, 1.16, 41, 0.65, (900, 3200), rise=3)
    m.rise(0.36, 0.89, 53, 72, 0.5)
    m.stair(0.46, 0.895, (53, 60, 65, 67), 79, 0.5)
    m.land(0.90, 79, 0.28, 0.5)
    m.lock(0.90, 67, 0.9, 0.8)
    m.wall(0.90, 0.28, (55, 60, 65, 67), 0.8, (5500, 3500))
    wr('m2-goon', m.mix(-11.5), 0.57)


def limit():
    b = (2.12, 2.52, 3.11)
    m = W(3.35 + TAIL)
    m.boom(0, 0.9, 1.0)
    m.swish(0, 0.2, 0.7)
    t = T(0.92)
    u = t / 0.92
    tr = np.where((11 * t) % 1 < 0.5, 0.0, 7.0)
    m.a(
        0.04,
        (sup(69 + tr, t, 1800 + 5500 * u, 5, 0.12) + 0.7 * sup(57 + tr, t, 2500, 5, 0.12)) * env(t, 0.01, 0.92, 0.03) * (0.6 + 0.4 * u),
        0.34,
        0.35,
    )
    for k in range(10):
        m.boom(0.04 + k / 11, 0.22 + 0.02 * k, 0.3, 2500)
    m.stair(0, 0.196, D1, 86, 0.5, 0.04)
    mega(m, 0.20, D1, 0.82, 1.05, 86, 2.4)
    m.land(0.20, 86, 0.60, 0.5)
    m.bed(0.2, 2.10, 38, 0.75, (1500, 3500), rise=2)
    m.wall(1.0, 1.12, F1, 0.62, (3200, 6200), 3)
    m.turn(1.0, 78, 0.6)
    m.turn(1.14, 83, 0.6)
    m.rise(1.2, 2.08, 55, 81, 0.6)
    m.glideto(1.25, 2.06, 57, 88, 0.5, 1.8)
    m.kyus(1.08, 2.10, 98, 98, RUN, 0.45, 1.2)
    m.stair(1.66, 2.115, F1, 89, 0.6)
    mega(m, b[0], F1, 0.40, 1.1, 89, 1.6)
    m.land(b[0], 89, 0.24, 0.55)
    m.stair(2.37, 2.515, G1, 91, 0.55, 0.04)
    mega(m, b[1], G1, 0.59, 1.15, 91, 1.8)
    m.land(b[1], 91, 0.36, 0.6)
    m.bed(b[0], b[2], 43, 0.7, (2200, 3400))
    m.stair(2.90, 3.105, A1, 93, 0.55, 0.05)
    m.boom(b[2], 1.1, 0.7)
    m.wall(b[2], 0.26, (50, 57, 62, 66, 69, 74), 1.0, (9000, 4500))
    m.land(b[2], 98, 0.26, 0.5)
    wr('m2-limit', m.mix(-9.3), 0.59)


def pick():  # rush in, strike at .16, pushes in until .86; each colour lands higher, holds longer, gets fuller
    for k in range(6):
        g = (0.45, 0.55, 0.68, 0.84, 1.0, 1.12)[k]
        d = (0.28, 0.36, 0.46, 0.58, 0.66, 0.70)[k]
        n = (74, 77, 79, 81, 86, 91)[k]
        c = ((57, 62), (57, 62, 65), (53, 60, 65), (55, 62, 67, 70), D1, D2)[k]
        m = W(1.06 + 0.45)
        m.swish(0, 0.2, 0.5 + 0.1 * k)
        m.stair(0, 0.156, c, n, 0.35 + 0.05 * k, (0.08, 0.06, 0.05, 0.04, 0.035, 0.03)[k])
        mega(m, 0.16, c, d, g, n, 0.7 + 0.2 * k)
        m.land(0.16, n, d * 0.92, 0.35 + 0.05 * k)
        m.bed(0.16, 0.16 + d, c[0] - 12, 0.5 * g, (900 + 300 * k, 1200 + 500 * k))
        if k > 3:
            m.kyus(*((0.50, 0.84) if k == 4 else (0.20, 0.84)), 98, 98, 3 if k == 4 else 7, 0.45, 1.2)
        if k > 2:
            m.boom(0.86, 0.35 + 0.12 * (k - 2), 0.35)
        wr(f'm2-pick{k}', m.mix((-15, -14, -13, -11.8, -10.6, -9.7)[k]), 0.48)


def flash():
    m = W(0.62 + 0.45)
    m.boom(0, 1.1, 1.0)
    m.wall(0, 0.52, D2, 1.0, (9000, 4000), 8)
    m.land(0, 91, 0.5, 0.6)
    m.lead(0, [(0, 82), (0.05, 91), (0.5, 91)], 0.5, 0.35)
    wr('m2-flash', m.mix(-10.3), 0.52)


if __name__ == '__main__':
    for f in (hold, direct, ceiling, cz, czwin, cont, add100, add, goon, limit, pick, flash):
        f()
        print(f.__name__, flush=True)
    names = 'hold direct ceiling cz czwin cont add100 add goon limit flash'.split() + [f'pick{k}' for k in range(6)]
    for n in names:
        mp3(f'm2-{n}')
