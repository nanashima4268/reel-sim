import type { PachiSpec } from './game.ts';
import type { Board } from './physics.ts';

/** The rules a machine must keep by its numbers alone: 別表第4 and the industry's own limits (docs/research/pachinko-machine.md). */
export function checkPachi(spec: PachiSpec, board: Board, gap: number): string[] {
  const bad: string[] = [];
  const need = (ok: boolean, what: string) => ok || bad.push(what);
  const p = spec.jackpot / 65536;
  const { prize, rounds, gate } = spec;
  for (const [k, n] of Object.entries(prize)) need(n >= 1 && n <= 15, `prize of ${k}: 1-15 balls`);
  need(p >= 1 / 320, 'jackpot: 1/320 or better');
  need(p * Math.max(rounds.first, rounds.rush) * spec.count * prize.big <= 10, 'M x N x R x S <= 10');
  need(rounds.first <= 10 && rounds.rush <= 10, 'at most 10 rounds');
  need(spec.count <= 10 && spec.roundTime <= 30, 'a round: 10 balls, 30 s');
  need(spec.small3[1] <= 1.8, 'small win: open 1.8 s at most');
  for (const g of [gate.normal, gate.saving]) need(g.open <= 6 && g.count <= 10, 'flap mouth: 6 s, 10 balls');
  need(gap > 13 && gap <= 25, 'board to glass: over 13, up to 25 mm');
  // three mouths share one pocket design but each counts; the gate takes no ball
  const mouths = board.mouths.filter((m) => m.id !== 'out' && !m.pass);
  need(mouths.length >= 5 && mouths.length <= 15, '5-15 mouths');
  need(mouths.filter((m) => m.id === 'heso' || m.id === 'den').length <= 3, 'at most 3 start mouths');
  need(mouths.filter((m) => m.id === 'big' || m.id === 'v').length <= 2, 'at most 2 big mouths');
  const lids = (door: string) => board.walls.filter((w) => w.door === door).map((w) => Math.sqrt((w.x1 - w.x0) ** 2 + (w.y1 - w.y0) ** 2)).reduce((a, b) => a + b, 0);
  need(lids('den') <= 55, 'flap mouth: 55 mm at most');
  need(lids('big') > 55 && lids('big') <= 135, 'big mouth: over 55, up to 135 mm');
  return bad;
}
