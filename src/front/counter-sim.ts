/**
 * Sample days for the counter preview: plays the real engine and records only the external
 * signals, so every figure on the preview screens comes from actual play. Dev/preview use only.
 */
import { AtController, playAt } from '../engine/at.ts';
import { ArtController, playArt } from '../engine/art.ts';
import { CompiledMachine, Machine } from '../engine/machine.ts';
import { Rng } from '../engine/rng.ts';
import { MACHINES } from '../machines/registry.ts';
import { closeDay, CounterRecorder, type CounterStore, emptyStore } from './counter-data.ts';

/** Play `games[k]` games for day k (index 0 = oldest … last = today) and return saved days + today. */
export function simulateDays(machine: 'm1' | 'm2' | 'm3', setting: number, seed: number, games: number[], baseDate = Date.UTC(2026, 11, 15, 1, 0)) {
  const cm = new CompiledMachine(MACHINES[machine].spec());
  const m = new Machine(cm, setting, new Rng(seed));
  const at = machine === 'm2' ? new AtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0)) : null;
  const art = machine === 'm3' ? new ArtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0)) : null;
  const rng = new Rng((seed ^ 0x13579bdf) >>> 0);
  let store: CounterStore = emptyStore();
  let rec = new CounterRecorder();
  games.forEach((n, i) => {
    const daysAgo = games.length - 1 - i;
    let clock = baseDate - daysAgo * 86400000 + rng.int(40) * 60000;
    rec = new CounterRecorder(clock);
    for (let g = 0; g < n; g++) {
      clock += 4100 + rng.int(2500);
      if (at) {
        const r = playAt(m, at, 'nav', rng).result;
        rec.game({ bet: r.bet, pay: r.pay, bonus: null, at: at.state === 'at' }, clock);
      } else if (art) {
        const r = playArt(m, art, 'casual', rng).result;
        rec.game({ bet: r.bet, pay: r.pay, bonus: m.mode === 'BB' ? 'BB' : m.mode === 'RB' ? 'RB' : null, at: art.state === 'prep' || art.state === 'art' }, clock);
      } else {
        const r = m.play('max');
        rec.game({ bet: r.bet, pay: r.pay, bonus: m.mode === 'BB' ? 'BB' : m.mode === 'RB' ? 'RB' : null, at: false }, clock);
      }
    }
    if (daysAgo > 0) store = closeDay(store, rec.today);
  });
  return { store, today: rec.today, live: rec.live };
}
