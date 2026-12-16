"""Machine 2 LCD announcements: python3 tools/synth/m2.py writes out/synth/m2-*.wav and public/sounds/m2-*.mp3.

Times are seconds from the cue and follow src/front/lcd/announce.ts: letters land at .10-.24, turn one by one from 1.0,
and the last two or three hits are the closing beats of the title. The climb into the biggest hit stops a moment early and
leaves a short dead silence. Scenes lettered in rainbow (direct, add100, limit, pick5, rainbow) carry the runs of squeals.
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


TAIL = 0.05  # room for what rings over the cut; the real ending is made by close()


def big(name, first, c0, g0, at0, n, mid, beats, goals, chords, loud=-9.5, bow=None, pre=None, gap=0.09):
    b1, b2 = beats
    c = b1 - gap  # the climb stops here, then silence, then the hit
    m = W(b2 + 0.18 + TAIL)
    m.boom(0, 0.8, 0.9)
    m.swish(0, 0.2, 0.7)  # white flash on 0
    if pre:
        pre(m)
    else:
        m.stair(0.0, at0 - 0.004, c0, g0, 0.5, 0.03)
    mega(m, at0, c0, 1.0 - at0 + 0.02, 1.05, g0, 2.4)
    m.land(at0, g0, 0.60 if not bow else 0.16, 0.55)
    m.bed(at0, c, c0[0] - 12, 0.75, (1500, 3200), rise=2)
    m.wall(1.0, c - 1.0, mid, 0.62, (3200, 6000), 3)
    turns(m, n, 74)
    m.glideto(c - 0.76, c, 62, goals[0] - 1, 0.5 if not bow else 0.35, 1.8)
    m.rise(c - 0.75, c, 55, 79, 0.55)
    if bow:
        m.rainbow(at0 + 0.14, 1.0, bow[0], 0.62)
        m.rainbow(1.04, c, bow[1], 0.68, 1.5)
    else:
        m.stair(c - 0.36, c, mid, goals[0], 0.6)
    mega(m, b1, chords[0], b2 - b1, 1.15, goals[0], 1.8)
    if bow:
        m.kyuin(b1, goals[0], 0.14, 0.65, 24)
        m.trill(b1 + 0.13, b2 - b1 - 0.13, *bow[2], 0.6)
        m.kyuin(b2, goals[1] + 7, 0.19, 0.7, 24)
    else:
        m.land(b1, goals[0], b2 - b1 - 0.05, 0.6)
    m.bed(b1, b2, chords[0][0] - 12, 0.7, (2200, 3000))
    end(m, b2, chords[1], goals[1], 0.20)
    wr(name, close(m, m.mix(loud), b2 + 0.18, 0.95, [(c, b1)]))


def hold():
    m = W(0.15)
    m.off(0, 1.0)
    wr('m2-hold', close(m, m.mix(-15), 0.10, 0.24, room=-16))  # the same for every result


# goals of the squeals over the first hold, over the climb, and the two notes of the closing trill
BOW = ((86, 90, 93, 98), (86, 91, 91, 95, 95, 98, 98), (91, 95))


def direct():
    big('m2-direct', 0, D1, 86, 0.20, 6, G1, (2.02, 2.44), (91, 91), (G1, D2), bow=BOW, gap=0.13)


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
    m = W(2.02 + TAIL)
    m.boom(0, 0.6, 0.8)
    m.swish(0, 0.2, 0.6)
    drops(m, F1, 77)
    mega(m, 0.24, F1, 0.80, 0.9, 77)
    m.bed(0.24, 1.50, 41, 0.65, (1200, 2600), rise=2)
    m.wall(1.0, 0.50, (55, 62, 67, 70), 0.55, (2800, 5200), 3)
    turns(m, 4, 72)
    m.rise(1.0, 1.50, 53, 74, 0.5)
    m.stair(1.14, 1.50, (55, 62, 67, 70), 81, 0.6)
    mega(m, 1.58, A1[:4], 0.28, 1.0, 81, 1.4)
    m.land(1.58, 81, 0.26, 0.55)
    end(m, 1.86, A1, 81, 0.18)
    wr('m2-cz', close(m, m.mix(-10.5), 2.02, 0.8, [(1.50, 1.58)]))


def czwin():
    big('m2-czwin', 0, D1, 81, 0.20, 5, F1, (1.90, 2.28), (86, 86), (D1, D2))


def cont():  # three letters lock on one same note, then the wall opens
    m = W(2.32 + TAIL)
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
    m.bed(0.5, 1.73, 38, 0.75, (1500, 3200), rise=2)
    m.wall(1.04, 0.69, G1, 0.62, (3200, 6000), 3)
    turns(m, 3, 76)
    m.rise(1.05, 1.73, 55, 81, 0.6)
    m.stair(1.24, 1.73, G1, 86, 0.6)
    mega(m, 1.82, D1, 0.32, 1.15, 86, 1.8)
    m.land(1.82, 86, 0.28, 0.6)
    end(m, 2.14, D2, 86, 0.20)
    wr('m2-cont', close(m, m.mix(-9.5), 2.32, 0.95, [(1.73, 1.82)]))


def add100():
    def pre(m):
        m.stair(0, 0.116, D1, 86, 0.5, 0.03)

    big('m2-add100', 0, D1, 86, 0.12, 5, G1, (1.92, 2.37), (91, 91), (G1, D2), bow=BOW, pre=pre, gap=0.13)


def add():  # frequent: small, one climb, one landing
    m = W(0.60 + TAIL)
    m.boom(0, 0.45, 0.6)
    m.stair(0, 0.116, D1, 86, 0.5, 0.03)
    mega(m, 0.12, D1, 0.50, 0.8, 86, 0.9)
    m.land(0.12, 86, 0.50, 0.5)
    m.bed(0.12, 0.64, 38, 0.45, (1600, 1400))
    wr('m2-add', close(m, m.mix(-12), 0.60, 0.55, room=-15))


def goon():  # it goes on, not a win: the climb stops on an open note and stays there
    m = W(1.18 + TAIL)
    drops(m, F1, 74)
    m.wall(0.24, 0.22, (53, 60, 65, 67), 0.75, (5000, 3000))
    m.bed(0.24, 1.16, 41, 0.65, (900, 3200), rise=3)
    m.rise(0.36, 0.83, 53, 72, 0.5)
    m.stair(0.42, 0.83, (53, 60, 65, 67), 79, 0.5)
    m.land(0.90, 79, 0.30, 0.5)
    m.lock(0.90, 67, 0.9, 0.8)
    m.wall(0.90, 0.30, (55, 60, 65, 67), 0.8, (5500, 3500))
    wr('m2-goon', close(m, m.mix(-11.5), 1.18, 0.7, [(0.83, 0.90)]))


def limit():
    b = (2.12, 2.52, 3.11)
    m = W(3.36 + TAIL)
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
    m.land(0.20, 86, 0.16, 0.5)
    m.rainbow(0.36, 1.0, BOW[0], 0.6)
    m.bed(0.2, 1.99, 38, 0.75, (1500, 3500), rise=2)
    m.wall(1.0, 0.99, F1, 0.62, (3200, 6200), 3)
    m.turn(1.0, 78, 0.6)
    m.turn(1.14, 83, 0.6)
    m.rise(1.2, 1.99, 55, 81, 0.6)
    m.glideto(1.25, 1.99, 57, 88, 0.35, 1.8)
    m.rainbow(1.04, 1.99, (84, 89, 89, 93, 93, 96, 96), 0.66, 1.5)
    mega(m, b[0], F1, 0.40, 1.1, 89, 1.6)
    m.kyuin(b[0], 89, 0.26, 0.6, 24)
    m.rainbow(2.36, 2.515, (91, 95), 0.6, 1)
    mega(m, b[1], G1, 0.47, 1.15, 91, 1.8)
    m.kyuin(b[1], 91, 0.14, 0.65, 24)
    m.trill(b[1] + 0.13, 0.20, 91, 95, 0.6)
    m.bed(b[0], 2.99, 43, 0.7, (2200, 3400))
    m.rainbow(2.84, 2.99, (95, 98), 0.62, 1)
    m.boom(b[2], 1.1, 0.7)
    m.wall(b[2], 0.28, (50, 57, 62, 66, 69, 74), 1.0, (9000, 4500))
    m.kyuin(b[2], 98, 0.27, 0.7, 26)
    m.land(b[2], 86, 0.27, 0.4)
    wr('m2-limit', close(m, m.mix(-9.3), 3.36, 1.1, [(1.99, b[0]), (2.99, b[2])]))


def pick():  # rush in, strike at .16, pushes in until .86; each colour lands higher, holds longer, gets fuller
    for k in range(6):
        g = (0.45, 0.55, 0.68, 0.84, 1.0, 1.12)[k]
        d = (0.28, 0.36, 0.46, 0.58, 0.66, 0.70)[k]
        n = (74, 77, 79, 81, 86, 91)[k]
        c = ((57, 62), (57, 62, 65), (53, 60, 65), (55, 62, 67, 70), D1, D2)[k]
        stop = (0.43, 0.49, 0.59, 0.98, 1.0, 1.06)[k]
        m = W(stop + TAIL)
        m.swish(0, 0.2, 0.5 + 0.1 * k)
        m.stair(0, 0.156, c, n, 0.35 + 0.05 * k, (0.08, 0.06, 0.05, 0.04, 0.035, 0.03)[k])
        mega(m, 0.16, c, d, g, n, 0.7 + 0.2 * k)
        m.land(0.16, n, d * 0.92, 0.35 + 0.05 * k)
        m.bed(0.16, 0.16 + d, c[0] - 12, 0.5 * g, (900 + 300 * k, 1200 + 500 * k))
        if k == 4:
            m.kyus(0.50, 0.84, 98, 98, 3, 0.45, 1.2)
        if k == 5:
            m.rainbow(0.24, 0.85, (86, 90, 93, 93, 98, 98), 0.66, 1.4)
            m.wall(0.86, 0.22, D2, 0.9, (9000, 4500))
            m.kyuin(0.86, 98, 0.22, 0.7, 26)
        if k > 2:
            m.boom(0.86, 0.35 + 0.12 * (k - 2), 0.35)
        wr(f'm2-pick{k}', close(m, m.mix((-15, -14, -13, -11.8, -10.6, -9.7)[k]), stop, (0.4, 0.4, 0.45, 0.55, 0.65, 0.8)[k], room=-15 if k < 3 else -13))


def flash():
    m = W(0.50 + TAIL)
    m.boom(0, 1.1, 1.0)
    m.wall(0, 0.52, D2, 1.0, (9000, 4000), 8)
    m.land(0, 91, 0.5, 0.6)
    m.lead(0, [(0, 82), (0.05, 91), (0.5, 91)], 0.5, 0.35)
    wr('m2-flash', close(m, m.mix(-10.3), 0.48, 0.8))


def rainbow():  # the band over the reels at the lever, in rainbow: nothing but squeals over a hit
    m = W(0.82 + TAIL)
    m.boom(0, 0.9, 0.9)
    m.wall(0, 0.84, D1, 0.7, (7000, 5000), 7)
    m.bed(0, 0.84, 38, 0.55, (1800, 3400))
    m.rainbow(0.02, 0.56, (86, 90, 93, 98, 98), 0.68, 1.3)
    m.boom(0.56, 0.6, 0.5)
    m.trill(0.56, 0.26, 93, 98, 0.65)
    wr('m2-rainbow', close(m, m.mix(-10.3), 0.82, 0.8))


if __name__ == '__main__':
    for f in (hold, direct, ceiling, cz, czwin, cont, add100, add, goon, limit, pick, flash, rainbow):
        f()
        print(f.__name__, flush=True)
    names = 'hold direct ceiling cz czwin cont add100 add goon limit flash rainbow'.split() + [f'pick{k}' for k in range(6)]
    for n in names:
        mp3(f'm2-{n}')
