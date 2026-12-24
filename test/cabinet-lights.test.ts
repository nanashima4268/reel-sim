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

test('announcement overrides a regular payout, and the reels of machines #2 and #3 keep still', () => {
  const lights = new CabinetLights();
  const lamps = leds();
  const color = new Color();
  lights.play('big', 100);
  const bottom = reels.sym.map((s) => (s.indexOf(reels.pattern[reels.roleIndex.get('PL')!][0]) - 1 + reels.n) % reels.n);
  lights.win(reels, bottom, reels.mask(['PL']), 100);
  lights.frame(410, theme, lamps, false);
  lights.guide(color, 410, 0, false);
  const regular = new CabinetLights();
  regular.win(reels, bottom, reels.mask(['PL']), 100);
  regular.frame(410, theme, leds(), false);
  const other = new Color();
  regular.guide(other, 410, 0, false);
  expect(color.equals(other)).toBe(false);
  // machines #2 and #3 leave the reel LEDs as they are for a win
  expect(lamps).toEqual(leds());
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
    state.guide(c, t, 0.25, false);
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

test('machine #1 keeps its crown dark until a bonus, also while the lamp announces one', () => {
  const lights = new CabinetLights(true);
  const out = new Color();
  for (const mode of ['normal', 'notice'] as const) {
    lights.mode = mode;
    lights.play('notice', 0);
    for (let t = 0; t < 3000; t += 100) {
      lights.frame(t, theme, leds(), false);
      expect(lights.crown(out, t, 0.5, false).getHex()).toBe(0);
    }
  }
  lights.mode = 'big';
  expect(lights.crown(out, 100, 0.5, false).getHex()).not.toBe(0);
});

test('a win on machine #1 dims only the paid symbols, twice, and ends by itself', () => {
  const lights = new CabinetLights(true);
  const lamps = leds();
  const bell = reels.roleIndex.get('BL')!;
  const pos = reels.sym.map((s, i) => (s.indexOf(reels.pattern[bell][i]) + 1 - i + reels.n) % reels.n);
  lights.win(reels, pos, 1 << bell, 0);
  const left: number[] = [];
  for (let t = 0; t <= 1200; t += 10) {
    lights.frame(t, theme, lamps, false);
    left.push(lamps[0].rowLight.x);
    for (const other of [lamps[0].rowLight.y, lamps[0].rowLight.z, lamps[1].rowLight.x, lamps[2].rowLight.y]) expect(other).toBe(1);
  }
  expect(Math.min(...left)).toBeGreaterThan(0.5);
  expect(left.filter((v, i) => i > 0 && v < left[i - 1] && v <= left[i + 1])).toHaveLength(2);
  expect(left.at(-1)).toBe(1);
  lights.win(reels, pos, 1 << bell, 2000);
  lights.spin();
  lights.frame(2200, theme, lamps, false);
  expect(lamps).toEqual(leds());
});

test('the crystals of machine #2 take the colour of the screen and go dark with it, won or lost', () => {
  const lights = new CabinetLights();
  const color = new Color();
  lights.scene.set('#ff2a3c');
  lights.frame(1000, theme, leds(), false);
  const { r, g } = lights.crystal(color, 1000, 0.5, false);
  expect(r).toBeGreaterThan(g);
  lights.veil = 1;
  expect(lights.crystal(color, 1000, 0.5, false).getHex()).toBe(0);
});

test('on an announcement the crystals blink as one, and hold still when motion is reduced', () => {
  const lights = new CabinetLights();
  lights.scene.setScalar(0.5);
  lights.lcd({ cue: 'result', kind: 'preWin', target: 'cz' }, 0);
  const at = (t: number, x: number, calm = false) => {
    lights.frame(t, theme, leds(), calm);
    return lights.crystal(new Color(), t, x, calm).r;
  };
  expect(at(420, 0.5)).toBeGreaterThan(2 * at(630, 0.5));
  expect(at(420, 0.5, true)).toBeCloseTo(at(630, 0.5, true), 3);
});

test('the way into an AT runs through the rainbow until the reels start again; a CZ does not', () => {
  const hue = (l: CabinetLights, t: number, calm = false) => l.crystal(new Color(), t, 0, calm).getHSL({ h: 0, s: 0, l: 0 }).h;
  const lights = new CabinetLights();
  lights.scene.set('#ffb01e');
  const plain = hue(lights, 1000);
  lights.lcd({ cue: 'result', kind: 'preWin', target: 'direct' }, 1000);
  expect(hue(lights, 1480)).toBeCloseTo(0.5, 2);
  expect(hue(lights, 1960)).toBeCloseTo(hue(lights, 1000), 2);
  expect(hue(lights, 1480, true)).toBeCloseTo(plain, 2);
  lights.spin(); // the lever, with the title still on the screen
  expect(hue(lights, 1480)).toBeCloseTo(0.5, 2);
  lights.beat(1480);
  expect(hue(lights, 1480)).toBeCloseTo(plain, 2);
  lights.lcd({ cue: 'result', kind: 'preWin', target: 'cz' }, 1000);
  lights.lcd({ cue: 'result', kind: 'add', games: 50, tier: 3 }, 1000);
  expect(hue(lights, 1480)).toBeCloseTo(plain, 2);
  lights.lcd({ cue: 'result', kind: 'add', games: 100, tier: 5 }, 1000);
  expect(hue(lights, 1480)).toBeCloseTo(0.5, 2);
});

test('in the 連続演出 the crystals jump at a stop, and still go dark in the pause', () => {
  const lights = new CabinetLights();
  lights.scene.setScalar(0.4);
  const at = (t: number) => lights.crystal(new Color(), t, 0, false).r;
  lights.beat(1000);
  expect(at(1000)).toBeLessThan(0.41); // normal play does not answer
  lights.lcd({ cue: 'stage', stage: 'rush', step: 1, tier: 0 }, 0);
  lights.beat(1000);
  expect(at(1000)).toBeGreaterThan(1.8 * at(1570));
  lights.veil = 1;
  expect(at(1000)).toBe(0);
});

test('a チャンスアップ lights a third of the crystals from below, also with reduced motion', () => {
  const lights = new CabinetLights();
  lights.scene.setScalar(0.4);
  lights.lcd({ cue: 'stage', stage: 'rush', step: 2, tier: 0 }, 0);
  for (const calm of [false, true]) {
    const lit = (n: number) => (lights.raise(n, 0, false), Array.from({ length: 10 }, (_, i) => lights.crystal(new Color(), 3000, i / 9, calm).r).filter((v) => v > 0.55).length);
    expect([1, 2, 3].map(lit)).toEqual([4, 7, 10]);
    lights.raise(0, 0, false);
  }
  lights.raise(3, 0, true);
  lights.veil = 1;
  expect(lights.crystal(new Color(), 0, 0, false).r).toBe(0);
});

test('the crystals throb faster with every game of the 継続ジャッジ', () => {
  const lights = new CabinetLights();
  lights.scene.setScalar(0.4);
  const at = (t: number) => lights.crystal(new Color(), t, 0, false).r;
  for (const [step, period] of [[1, 1100], [2, 650], [3, 380]]) {
    lights.lcd({ cue: 'stage', stage: 'judge', step }, 0);
    lights.beat(0);
    expect(at(3 * period)).toBeGreaterThan(5 * at(3.5 * period));
  }
});

test('the side lights of machine #3 step through the same colours at every lever and stop of a duel', () => {
  const run = (operations: number) => {
    const lights = new CabinetLights();
    lights.duel = true;
    const seen: number[] = [];
    for (let i = 1; i <= operations; i++) {
      lights.frame(i * 400, theme, leds(), false);
      lights.beat(i * 400);
      seen.push(lights.guide(new Color(), i * 400, 0, false).getHex());
    }
    return { lights, seen };
  };
  const { lights, seen } = run(8);
  expect(new Set(seen.slice(0, 4)).size).toBe(4);
  expect(seen.slice(4)).toEqual(seen.slice(0, 4));
  // reduced motion: the machine's own colour, unmoved by the stops
  const calm = () => lights.guide(new Color(), 3200, 0, true).getHex();
  const still = calm();
  lights.beat(3200);
  expect(calm()).toBe(still);
});

test('a small win leaves the side lights of machine #3 as they are', () => {
  const bottom = reels.sym.map((s) => (s.indexOf(reels.pattern[reels.roleIndex.get('PL')!][0]) - 1 + reels.n) % reels.n);
  const at = (won: boolean) => {
    const lights = new CabinetLights();
    if (won) lights.win(reels, bottom, reels.mask(['PL']), 100);
    lights.frame(410, theme, leds(), false);
    return lights.guide(new Color(), 410, 0, false).getHex();
  };
  expect(at(true)).toBe(at(false));
});

test('on the end screen the crystals go out, come back at half their light and stay until the lever', () => {
  const lights = new CabinetLights();
  lights.scene.setScalar(1);
  lights.lcd({ cue: 'endScreen', id: 'default' }, 1000);
  const at = (t: number, calm = false) => lights.crystal(new Color(), t, 0.3, calm).r;
  expect(at(1050)).toBe(0);
  expect(at(1500)).toBeGreaterThan(0.2);
  expect([at(2000), at(2600), at(60000)]).toEqual([0.5, 0.5, 0.5]);
  expect(at(1050, true)).toBe(0.5);
  lights.spin();
  expect(at(60000)).toBeGreaterThan(0.75);
});

test('bands of light climb the crystals only after nobody has played for a while, and never with reduced motion', () => {
  const lights = new CabinetLights();
  lights.scene.setScalar(1);
  const swing = (from: number, calm = false) => {
    const v = Array.from({ length: 22 }, (_, i) => lights.crystal(new Color(), from + i * 50, 0.3, calm).r);
    return Math.max(...v) - Math.min(...v);
  };
  lights.idleSince = 0;
  expect(swing(10000)).toBeLessThan(0.2);
  expect(swing(30000)).toBeGreaterThan(0.75);
  expect(swing(30000, true)).toBe(0);
  lights.idleSince = Infinity;
  expect(swing(30000)).toBeLessThan(0.2);
});
