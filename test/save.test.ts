import { describe, expect, test } from 'vitest';
import { ArtController } from '../src/engine/art.ts';
import { AtController, playAt } from '../src/engine/at.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { LEGACY_VERSION, loadSession, machineVersion } from '../src/engine/save.ts';
import type { ShowSpec } from '../src/engine/show.ts';
import type { MachineSpec } from '../src/engine/types.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { M2_A, M2_B, M2_TRIAL_SHOW } from '../src/machines/m2-draft.ts';
import { M2, M2_SHOW } from '../src/machines/m2-final.ts';
import { makeM2, makeM2Form } from '../src/machines/m2.ts';
import { M3 } from '../src/machines/m3-final.ts';
import { M3_SHOW } from '../src/machines/m3-show.ts';
import type { FoxShowSpec } from '../src/engine/show-m3.ts';
import { makeM3Form } from '../src/machines/m3.ts';

/** the machines as src/front/main.ts offers them */
const MACHINES: Record<string, { spec: MachineSpec; show?: ShowSpec | FoxShowSpec }> = {
  m1: { spec: makeM1(M1_PARAMS) },
  m2: { spec: makeM2Form(M2), show: M2_SHOW },
  m3: { spec: makeM3Form(M3), show: M3_SHOW },
  '2a': { spec: makeM2(M2_A), show: M2_TRIAL_SHOW },
  '2b': { spec: makeM2(M2_B), show: M2_TRIAL_SHOW },
};
const version = (k: string) => machineVersion(k, MACHINES[k].spec, MACHINES[k].show);
const save = (over: object) => JSON.stringify({ v: 2, seed: 1, set: 3, hall: 'even', log: '0a1b2c', ...over });

/** what 4,000 games with fixed seeds come to: changes when the engine plays the same presses differently */
function probe(spec: MachineSpec): string {
  const cm = new CompiledMachine(spec);
  const m = new Machine(cm, 2, new Rng(4242));
  const at = spec.at ? new AtController(cm, 2, new Rng(99)) : null;
  const art = spec.art ? new ArtController(cm, 2, new Rng(99)) : null;
  const p = new Rng(7);
  let h = 0x811c9dc5;
  for (let g = 0; g < 4000; g++) {
    const r = at ? playAt(m, at, 'nav', p) : { result: m.play('random'), events: [] as unknown[] };
    const ev = art ? art.after(r.result, m) : r.events;
    for (const c of JSON.stringify([r.result.stops, r.result.pay, ev])) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  }
  return h.toString(16);
}

describe('saved session versions', () => {
  test('a save of the same version continues', () => {
    for (const k of Object.keys(MACHINES)) expect(loadSession(save({ ver: version(k) }), k, version(k)).state).toBe('ok');
  });

  test('a save with other numbers, another engine revision or no version is outdated', () => {
    const v = version('m1');
    expect(loadSession(save({ ver: `9${v.slice(1)}` }), 'm1', v).state).toBe('outdated');
    expect(loadSession(save({}), 'm1', v).state).toBe('outdated');
    const p = structuredClone(M1_PARAMS);
    p.bbSingle[5] -= 20;
    expect(machineVersion('m1', makeM1(p))).not.toBe(v);
    const show = structuredClone(M2_SHOW);
    show.quietFake += 0.01;
    expect(machineVersion('m2', MACHINES.m2.spec, show)).not.toBe(version('m2'));
  });

  test('renaming a machine or a role keeps saves valid', () => {
    const spec = structuredClone(MACHINES.m3.spec);
    spec.name = 'x';
    spec.roles[0].name = 'y';
    expect(machineVersion('m3', spec, M3_SHOW)).toBe(version('m3'));
  });

  test('saves from before versions continue only while the machine still has those numbers', () => {
    for (const [k, v] of Object.entries(LEGACY_VERSION)) {
      expect(loadSession(save({ v: 1 }), k, v).state).toBe('ok');
      expect(loadSession(save({ v: 1 }), k, `${v}x`).state).toBe('outdated');
    }
    expect(Object.keys(LEGACY_VERSION).sort()).toEqual(Object.keys(MACHINES).sort());
  });

  test('presses of the lending unit are optional, and dropped when they make no sense', () => {
    const lends = (over: object) => {
      const s = loadSession(save({ ver: version('m1'), ...over }), 'm1', version('m1'));
      return s.state === 'ok' ? s.save.lends : s.state;
    };
    expect(lends({})).toBeUndefined();
    expect(lends({ lends: [0, 0, 3] })).toEqual([0, 0, 3]);
    for (const bad of [['1'], [-1], [0.5], 'x', { 0: 1 }]) expect(lends({ lends: bad })).toBeUndefined();
  });

  test('nothing saved, or a broken save, starts a new machine', () => {
    for (const raw of [null, '', '{', '[]', '{"v":2}']) expect(loadSession(raw, 'm1', version('m1')).state).toBe('none');
  });

  /**
   * If a machine's version is unchanged but its probe is not, the engine changed: raise
   * ENGINE_REV[machine] in src/engine/save.ts, then update both values here.
   */
  test('every change in results comes with a new version', () => {
    const now = Object.fromEntries(Object.keys(MACHINES).map((k) => [k, `${version(k)} ${probe(MACHINES[k].spec)}`]));
    expect(now).toMatchInlineSnapshot(`
      {
        "2a": "1-111cb89aacf2aeae 51bfc35d",
        "2b": "1-91cb5b495d746335 f98b2d3c",
        "m1": "2-1ac676b0d5eb1674 9a761fd4",
        "m2": "1-646554d856e60524 43623051",
        "m3": "1-9b276ac9dab6a465 fd4fa3d6",
      }
    `);
  }, 60_000);
});
