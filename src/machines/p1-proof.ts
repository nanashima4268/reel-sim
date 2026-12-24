import { STEP } from '../engine/pachi/physics.ts';
import { Table } from '../engine/pachi/table.ts';
import { P1 } from './p1.ts';
import { p1Board } from './p1-board.ts';

/**
 * Plays machine #1 for a fixed time from a fixed seed and boils every ball's end down to one number, to the last bit.
 * A device that gives another number would pay differently for the same play, and could not go on from a save made
 * elsewhere (docs/specs/pachinko.md). The page shows it (src/front/pachi/page.ts); test/p1-proof.test.ts holds the number.
 */
export function proof(seconds = 300): { balls: number; hash: number } {
  const t = new Table(p1Board(), P1, 20261225, 0.006);
  t.game.s.saving = 60; // so that both sides of the board, the doors and both draws take part
  const f = new Float64Array(1);
  const u = new Uint32Array(f.buffer);
  let hash = 2166136261;
  let balls = 0;
  const add = (v: number) => {
    f[0] = v;
    // the lower half first, whichever way round the device keeps them
    const [lo, hi] = LITTLE ? [u[0], u[1]] : [u[1], u[0]];
    hash = Math.imul(hash ^ lo, 16777619);
    hash = Math.imul(hash ^ hi, 16777619);
  };
  for (let i = 0; i < seconds / STEP; i++) {
    t.power = t.game.right ? 3450 : 3000;
    for (const e of t.step()) {
      if (e.t === 'gone') {
        balls++;
        for (const v of [i, e.ball.x, e.ball.y, e.ball.z, e.ball.vx, e.ball.vy, e.ball.wz]) add(v);
      } else if (e.t === 'start') add(e.draw.ticks);
    }
  }
  add(t.game.s.paid);
  return { balls, hash: hash >>> 0 };
}
const LITTLE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
