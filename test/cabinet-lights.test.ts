import { expect, test } from 'vitest';
import { Color, Vector3 } from 'three';
import { CompiledReels } from '../src/engine/reels.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { CabinetLights, winningRows } from '../src/front/cabinet-lights.ts';

const reels = new CompiledReels(makeM1(M1_PARAMS));
const theme = new Color('#f23d58');
const leds = () => Array.from({ length: 3 }, () => ({ rowLight: new Vector3(1, 1, 1) }));

test('the five-line window follows the actual diagonal and excludes wildcards', () => {
  const bell = reels.roleIndex.get('BL')!;
  const pos = reels.sym.map((s, i) => (s.indexOf(reels.pattern[bell][i]) + 1 - i + reels.n) % reels.n);
  expect(winningRows(reels, pos, 1 << bell)).toEqual({ cue: 'bell', rows: [1, 2, 4] });
  const cherry = reels.roleIndex.get('CH')!;
  const left = reels.sym[0].indexOf(reels.pattern[cherry][0]);
  expect(winningRows(reels, [left, 0, 0], 1 << cherry).rows).toEqual([2, 0, 0]);
  expect(winningRows(reels, pos, 0).rows).toEqual([0, 0, 0]);
});

test('announcement overrides a regular payout, while reel illumination resets on spin', () => {
  const lights = new CabinetLights();
  const lamps = leds();
  const color = new Color();
  lights.play('big', 100);
  const bottom = reels.sym.map((s) => (s.indexOf(reels.pattern[reels.roleIndex.get('PL')!][0]) - 1 + reels.n) % reels.n);
  lights.win(reels, bottom, reels.mask(['PL']), 100);
  lights.frame(410, theme, lamps, false);
  lights.cell(color, 410, 0, false);
  const other = new Color();
  lights.cell(other, 410, 0.5, false);
  expect(color.equals(other)).toBe(false);
  for (const l of lamps) expect(l.rowLight.z).toBeGreaterThan(l.rowLight.y);
  lights.spin();
  lights.frame(411, theme, lamps, false);
  expect(lamps).toEqual(leds());
});

test('LCD hold cannot reveal the outcome and the result fades back to the theme', () => {
  const lights = new CabinetLights();
  const normal = new CabinetLights();
  const sample = (state: CabinetLights, t: number) => {
    state.frame(t, theme, leds(), false);
    const c = new Color();
    state.cell(c, t, 0.25, false);
    return c;
  };
  lights.lcd({ cue: 'hold', ms: 500 }, 0);
  expect(sample(lights, 300)).toEqual(sample(normal, 300));
  lights.lcd({ cue: 'result', kind: 'czWin' }, 500);
  expect(sample(lights, 900)).not.toEqual(sample(normal, 900));
  expect(sample(lights, 3000)).toEqual(sample(normal, 3000));
});

test('side and LCD cues never modulate reel rows during a new spin', () => {
  const lights = new CabinetLights();
  const rows = leds();
  lights.win(reels, [1, 8, 2], reels.mask(['PL']), 0);
  lights.spin();
  lights.play('notice', 20);
  lights.lcd({ cue: 'flash' }, 400);
  for (const t of [20, 320, 400, 710, 1400, 30000]) {
    lights.frame(t, theme, rows, false);
    expect(rows).toEqual(leds());
  }
});
