import { describe, expect, it } from 'vitest';
import { World } from '../src/engine/pachi/physics.ts';
import { NAILS, p1Board } from '../src/machines/p1-board.ts';
import { fire, type Job } from '../tools/pachi.ts';

const job: Job = { speed: 3000, shots: 400, seed: 3, jitter: 0.006, set: {}, doors: [] };
const share = (r: ReturnType<typeof fire>, id: string) => (r.count[id] ?? 0) / r.shots;

describe('the board of pachinko machine #1', () => {
  it('accounts for every ball of a left-hand shot, and none rests or leaks', () => {
    const r = fire(job);
    expect(r.stuck).toEqual([]);
    expect(r.lost).toEqual([]);
    expect(Object.values(r.count).reduce((a, b) => a + b)).toBe(job.shots);
    expect(share(r, 'gate')).toBe(0);
    // the counted rate is 4.2% over 60,000 shots (tools/pachi.ts vary); here only that it is not broken
    expect(share(r, 'heso')).toBeGreaterThan(0.02);
    expect(share(r, 'heso')).toBeLessThan(0.1);
    expect(r.overlap.nail).toBeLessThan(2);
    expect(r.overlap.rail).toBeLessThan(2);
  });

  // measured in film: 0.22 to 0.25 m/s at the last nails of the road and 0.14 m/s in a field of nails (docs/research/pachinko-board.md)
  it('makes balls dance on the nails instead of gliding along them', () => {
    const at = { road: [] as number[], strip: [] as number[] };
    const old = new Map<number, [number, number]>();
    let i = 0;
    fire({ ...job, shots: 150 }, (_, balls) => {
      if (i++ % 33) return;
      for (const b of balls) {
        const p = old.get(b.id);
        old.set(b.id, [b.x, b.y]);
        if (!p || !b.entered) continue;
        const v = Math.hypot(b.x - p[0], b.y - p[1]) / 16.5;
        if (b.x > -49 && b.x < -7 && b.y > -111 && b.y < -83) at.road.push(v);
        if (b.x < -118 && b.y > 60 && b.y < 137) at.strip.push(v);
      }
    });
    const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
    expect(middle(at.road)).toBeLessThan(0.4);
    expect(middle(at.strip)).toBeLessThan(0.3);
  });

  it('takes a full shot down the right to whichever mouth is open', () => {
    const right = { ...job, speed: 3450, shots: 60 };
    const shut = fire(right);
    expect(share(shut, 'out') + share(shut, 'side')).toBe(1);
    expect(share(fire({ ...right, doors: ['big'] }), 'big')).toBeGreaterThan(0.95);
    expect(share(fire({ ...right, doors: ['v'] }), 'v')).toBeGreaterThan(0.95);
    expect(share(fire({ ...right, doors: ['den'] }), 'den')).toBeGreaterThan(0.4);
  });

  it('sends right-hand shots of every strength through the gate, and not all of them the same way', () => {
    for (const speed of [3400, 3500, 3650]) {
      const x: number[] = [];
      const last = new Map<number, number>();
      const r = fire({ ...job, speed, shots: 100, doors: ['den'] }, (_, balls) => {
        for (const b of balls) {
          if (b.x > 165 && last.get(b.id)! > 24 && b.y <= 24) x.push(b.x);
          last.set(b.id, b.y);
        }
      });
      expect(share(r, 'gate')).toBeGreaterThan(0.9);
      expect(share(r, 'den')).toBeGreaterThan(0.4);
      expect(share(r, 'den')).toBeLessThan(0.75);
      const mean = x.reduce((a, b) => a + b, 0) / x.length;
      expect(Math.sqrt(x.reduce((a, b) => a + (b - mean) ** 2, 0) / x.length)).toBeGreaterThan(1.5);
    }
  });

  it('has nails that lean unlike each other, and pairs that stand as wide as the gauge says', () => {
    const { nails } = p1Board();
    const lone = nails.filter((n) => nails.every((m) => m === n || Math.hypot(m.x - n.x, m.y - n.y) > 7));
    expect(new Set(lone.map((n) => n.tx)).size).toBeGreaterThan(15);
    for (const heso of [11, 12, 15]) {
      const [a, b] = p1Board({ ...NAILS, heso }).nails.filter((n) => n.y === -103);
      expect(b.x + b.tx! * 7.5 - a.x - a.tx! * 7.5 - 1.9).toBeCloseTo(heso, 6);
      expect(b.x - a.x).toBeCloseTo(13.3, 6);
    }
  });

  it('has no place where a slow ball stays', () => {
    const w = new World(p1Board());
    const cups = w.board.mouths.filter((m) => m.id === 'side' || m.id === 'heso');
    // not inside the middle structure, nor in a cup under its mouth
    const field = (x: number, y: number) => x * x + y * y < 190 * 190 && !(Math.abs(x) < 157 && y > -48 && y < 180) && !cups.some((m) => Math.abs(x - (m.x0 + m.x1) / 2) < 18 && y < m.y + 6 && y > m.y - 26);
    // a few at a time, so that a pile does not hold itself up
    const left: string[] = [];
    const starts: [number, number][] = [];
    for (let y = -170; y <= 180; y += 14) for (let x = -185.6; x <= 186; x += 7) if (field(x, y)) starts.push([x, y]);
    for (const [i, [x, y]] of starts.entries()) {
      // near the board, in the middle and near the glass by turns
      const b = w.add(x, y, 5.6 + 3.9 * (i % 3));
      b.entered = true;
      for (let i = 0; i < 20000 && w.balls.length; i++) w.step();
      if (w.balls.length) left.push(`${x},${y} -> ${b.x.toFixed(0)},${b.y.toFixed(0)}`);
      w.balls = [];
    }
    expect(left).toEqual([]);
  });
});
