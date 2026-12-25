/**
 * Type test of pachinko machine #1 (rule 別表第4 (1)ロ), and what a day pays. Mouths are entered by the
 * shares that tools/pachi.ts counts, not by computed balls, so thousands of days take seconds; the
 * draws, doors and rounds are the machine's own (PachiGame).
 *   node tools/pachi-test.ts            RUNS=4000  HESO=4.15  SIDE=6.8  SIDER=13.5  SPEC='{"small":700}'
 */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { type Mouthful, PachiGame, type PachiSpec, TICKS } from '../src/engine/pachi/game.ts';
import { Rng } from '../src/engine/rng.ts';
import { P1 } from '../src/machines/p1.ts';

/** counted with tools/pachi.ts on 2026-12-25: share of shots, and seconds from the shot to the mouth */
const SHARE = { heso: Number(process.env.HESO ?? 4.15) / 100, side: Number(process.env.SIDE ?? 6.8) / 100, gate: 0.99, sideR: Number(process.env.SIDER ?? 13.5) / 100, den: 0.59, big: 0.99, v: 0.99 };
const FALL = { left: 2.7, right: 1.1 };

interface Day {
  shot: number;
  paid: number;
  /** paid by the flap and big mouths, and by the big mouth alone */
  role: number;
  chain: number;
  firsts: number;
  draws: number;
  /** balls won in each run of wins */
  runs: number[];
}
export function day(spec: PachiSpec, hours: number, seed: number, share = SHARE): Day {
  const g = new PachiGame(spec, seed);
  const rng = new Rng(seed ^ 0x2545f491);
  const luck = () => rng.next() / 4294967296;
  const d: Day = { shot: 0, paid: 0, role: 0, chain: 0, firsts: 0, draws: 0, runs: [] };
  const end = hours * 3600 * TICKS;
  const every = 0.6 * TICKS;
  const flying: { at: number; right: boolean }[] = [];
  let run = 0;
  let rush = false;
  const read = (events: ReturnType<PachiGame['tick']>) => {
    for (const e of events) {
      if (e.t === 'start' && e.draw.special === 1) d.draws++;
      if (e.t === 'pay' && e.from !== 'heso' && e.from !== 'side') {
        d.role += e.balls;
        if (e.from === 'big') {
          d.chain += e.balls;
          run += e.balls;
        }
      }
      if (e.t === 'win' && !rush) d.firsts++;
      if (e.t === 'end') rush = e.rush;
      if ((e.t === 'end' && !e.rush) || e.t === 'savingEnd') {
        if (run && e.t === 'end') d.runs.push(run), (run = 0);
        rush = false;
      }
      // after the last time-saving draw the held balls may still win: closed at the next first win or below
    }
    if (run && !rush && !g.right) d.runs.push(run), (run = 0);
  };
  for (let now = 0, next = 0; now < end && g.s.phase !== 'complete'; ) {
    let step = Math.min(next, flying[0]?.at ?? Infinity) - now;
    if (g.s.phase !== 'idle') step = Math.min(step, Math.max(1, g.s.left));
    if (g.s.gate.phase !== 'idle') step = Math.min(step, Math.max(1, g.s.gate.left));
    if (step > 0) {
      now += step;
      read(g.tick(step));
    }
    if (now >= next) {
      g.shoot();
      flying.push({ at: now + (g.right ? FALL.right : FALL.left) * TICKS, right: g.right });
      // the right-hand way is quicker: the first shots down it overtake
      flying.sort((a, b) => a.at - b.at);
      next = now + every;
    }
    while (flying.length && flying[0].at <= now) {
      const b = flying.shift()!;
      let into: Mouthful | null = null;
      const u = luck();
      if (!b.right) into = u < share.heso ? 'heso' : u < share.heso + share.side ? 'side' : null;
      else {
        if (u < share.gate) read(g.enter('gate'));
        if (g.isOpen('den') && luck() < share.den) into = 'den';
        else if (luck() < share.sideR) into = 'side';
        else if (g.isOpen('big') && luck() < share.big) into = 'big';
        else if (g.isOpen('v') && luck() < share.v) into = 'v';
      }
      if (into) read(g.enter(into));
    }
  }
  if (run) d.runs.push(run);
  d.shot = g.s.shot;
  d.paid = g.s.paid;
  return d;
}

if (!isMainThread && workerData === 'pachi-test') {
  parentPort!.on('message', ({ spec, hours, seeds, share }) => parentPort!.postMessage(seeds.map((s: number) => day(spec, hours, s, share))));
} else if (import.meta.main) {
  const spec: PachiSpec = { ...P1, ...JSON.parse(process.env.SPEC ?? '{}') };
  const runs = Number(process.env.RUNS) || 4000;
  const size = Math.max(1, Number(process.env.JOBS) || Math.min(12, availableParallelism() - 4));
  const days = async (hours: number): Promise<Day[]> => {
    const parts = await Promise.all(
      Array.from({ length: size }, (_, k) => {
        const w = new Worker(new URL(import.meta.url), { workerData: 'pachi-test' });
        const seeds = Array.from({ length: Math.ceil((runs - k) / size) }, (_, i) => 1 + (k + i * size) * 7919);
        return new Promise<Day[]>((ok, no) => w.on('message', (m) => (w.terminate(), ok(m))).on('error', no).postMessage({ spec, hours, seeds, share: SHARE }));
      }),
    );
    return parts.flat();
  };
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  const spread = (a: number[]) => (a.sort((x, y) => x - y), [0.1, 0.5, 0.9].map((p) => Math.round(q(a, p))).join(' / '));
  for (const [hours, lo, hi] of [[1, 1 / 3, 2.2], [4, 2 / 5, 1.5], [10, 1 / 2, 4 / 3]] as const) {
    const all = await days(hours);
    const rate = all.map((d) => d.paid / d.shot);
    const ok = (f: (d: Day) => boolean) => pct(all.filter(f).length / all.length);
    console.log(`${hours} h: paid/shot mean ${(rate.reduce((a, b) => a + b) / runs).toFixed(3)}, in range ${ok((d) => d.paid / d.shot > lo && d.paid / d.shot < hi)} (under ${ok((d) => d.paid / d.shot <= lo)}, over ${ok((d) => d.paid / d.shot >= hi)})`);
    if (hours < 10) continue;
    console.log(`  role share <= 70%: ${ok((d) => d.role / d.paid <= 0.7)}, running role share <= 60%: ${ok((d) => d.chain / d.paid <= 0.6)}, all of it ${ok((d) => d.paid / d.shot > lo && d.paid / d.shot < hi && d.role / d.paid <= 0.7 && d.chain / d.paid <= 0.6)}`);
    const diff = all.map((d) => d.paid - d.shot);
    const chains = all.flatMap((d) => d.runs);
    console.log(`  day: difference 10/50/90% ${spread(diff)}, mean ${Math.round(diff.reduce((a, b) => a + b) / runs)}, ahead ${ok((d) => d.paid > d.shot)}`);
    console.log(`  first wins a day ${(all.reduce((a, d) => a + d.firsts, 0) / runs).toFixed(1)}, draws ${Math.round(all.reduce((a, d) => a + d.draws, 0) / runs)}, balls per run of wins mean ${Math.round(chains.reduce((a, b) => a + b, 0) / chains.length)}, over 450: ${pct(chains.filter((c) => c > 450).length / chains.length)} mean ${Math.round(chains.filter((c) => c > 450).reduce((a, b) => a + b, 0) / chains.filter((c) => c > 450).length)}`);
  }
}
