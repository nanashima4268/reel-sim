import { expect, test } from 'vitest';
import { physicsFor, ReelMotion, worstStopMs } from '../src/front/physics.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { M2 } from '../src/machines/m2-final.ts';
import { makeM2Form } from '../src/machines/m2.ts';

test('a reel of every machine rests on the decided symbol within 190 ms, whatever the moment of the press', () => {
  for (const spec of [makeM1(M1_PARAMS), makeM2Form(M2)]) {
    const n = spec.reels[0].length;
    const p = physicsFor(n);
    expect([p.symbols, p.stepsPerRev % n], spec.id).toEqual([n, 0]);
    expect(worstStopMs(p), spec.id).toBeLessThanOrEqual(190);
    for (let k = 0; k < 400; k++) {
      const m = new ReelMotion(p, 3);
      m.start(0);
      const t = 1000 + k * 1.93;
      const slot = m.pressSlot(t);
      expect(m.stop(t, 4) - t, spec.id).toBeLessThanOrEqual(190);
      m.position(t + 1000);
      expect(m.restSlot()).toBe((slot + 4) % n);
    }
  }
});
