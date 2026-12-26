/**
 * Plays the draws of pachinko machine #1 without the board and counts its look-ahead: how often each look and each warning
 * comes, and how often a win follows.
 *   node tools/omens.ts [draws]     default 2000000
 * Balls come at random, one in 9.7 s of time on average (20 draws for 1,000 yen), none while four wait.
 */
import { type Foresight, PachiGame, TICKS } from '../src/engine/pachi/game.ts';
import { LOOKS } from '../src/engine/pachi/omen.ts';
import { PachiShow } from '../src/engine/pachi/show.ts';
import { Rng } from '../src/engine/rng.ts';
import { P1, P1_OMENS } from '../src/machines/p1.ts';

const DRAWS = Number(process.argv[2] ?? 2_000_000);
const EVERY = 9.7;

export function count(draws: number, seed = 1) {
  // normal play for ever: no time-saving state, in which the look-ahead rests, and no end of the day
  const game = new PachiGame({ ...P1, entry: 0, complete: Infinity }, seed);
  const show = new PachiShow(P1_OMENS, seed);
  const rng = new Rng(seed + 99);
  const looks = LOOKS.map(() => [0, 0]);
  const steps = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
  const reached = LOOKS.map(() => 0);
  let [n, changes, held] = [0, 0, 0];
  let shelf: number[] = [];
  game.foretell = (f: Foresight | null) => void shelf.push(show.hold(f));
  let wait = 0;
  while (n < draws) {
    const step = Math.max(1, Math.min(game.s.phase === 'idle' ? 1e9 : game.s.left, wait));
    wait -= step;
    const events = game.tick(step);
    if (wait <= 0) {
      if (game.s.held[0].length < 4) events.push(...game.enter('heso'));
      wait = Math.max(1, Math.round((-Math.log(1 - rng.next() / 4294967296) * EVERY) * TICKS));
    }
    if (game.isOpen('big')) events.push(...game.enter('big'));
    for (const e of events) {
      if (e.t === 'win') show.won(), (shelf = shelf.map(() => 0));
      if (e.t !== 'start') continue;
      const s = show.start(e.draw);
      n++;
      held += game.s.held[0].length;
      for (const c of s.omen.changes) (shelf[c.place] = c.to), changes++;
      const look = shelf.shift()!;
      const won = e.draw.outcome === 'miss' ? 0 : 1;
      looks[look][0]++;
      looks[look][1] += won;
      if (s.reach) reached[look]++;
      const last = s.omen.fails ? 4 : s.omen.step;
      if (last) (steps[last][0]++, (steps[last][1] += won));
    }
  }
  return { n, looks, steps, reached, changes, held: held / n };
}

if (import.meta.main) {
  const t0 = performance.now();
  const r = count(DRAWS);
  const row = ([a, b]: number[]) => `1/${(r.n / a).toFixed(0).padStart(6)}  当たり ${((b / a) * 100).toFixed(1).padStart(5)}%`;
  console.log(`${r.n}回転、平均の保留 ${r.held.toFixed(2)}個、色が変わる回数 1回転に ${(r.changes / r.n).toFixed(3)}回（${Math.round(performance.now() - t0)}ミリ秒）`);
  LOOKS.forEach((l, i) => console.log(l.padEnd(8), row(r.looks[i]), ` リーチ ${((r.reached[i] / r.looks[i][0]) * 100).toFixed(0)}%`));
  console.log('先読みの段（その回転の当たり）', ...['', '微速', '半速', '全速', '全速に入れない'].map((l, i) => (i ? `\n  ${l}  ${row(r.steps[i])}` : '')));
}
