import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { FoxStage } from '../src/engine/show-m3.ts';
import { FoxScreen, type FoxView } from '../src/front/fox-screen.ts';

/** a 2D context that takes every call and draws nothing */
const context = () => new Proxy({} as Record<string, unknown>, { get: (o, k: string) => o[k] ?? (() => ({ width: 10, addColorStop() {} })), set: (o, k: string, v) => ((o[k] = v), true) });
const canvas = () => ({ width: 640, height: 472, getContext: context }) as unknown as HTMLCanvasElement;

beforeAll(() => {
  vi.stubGlobal('Image', class { complete = false; addEventListener() {} });
  vi.stubGlobal('document', { createElement: canvas });
});
afterAll(() => void vi.unstubAllGlobals());

const view = (o: Partial<FoxView> = {}): FoxView => ({ stage: { kind: 'normal', scene: 0, fires: 0 }, mode: 'normal', art: null, nav: null, stopped: [false, false, false], playing: true, ...o });
/** shows the views 100 ms apart, twice each; says for each whether the words were drawn, and whether there are any */
const play = (views: FoxView[]) => {
  const s = new FoxScreen(canvas());
  s.under = true;
  s.frame(0, view());
  s.frame(100, view());
  return views.map((v, i) => {
    s.frame(1e4 + i * 200, v);
    const first = s.redrawn;
    s.frame(1e4 + i * 200 + 100, v);
    return [first, s.redrawn, !s.blank];
  });
};

it('通常時は、レバーと停止で文字の画面を描き直さない', () => {
  const games = [view(), view({ stopped: [true, false, false] }), view({ stopped: [true, true, true] }), view({ stopped: [true, true, true], playing: false })];
  expect(play(games)).toEqual(games.map(() => [false, false, false]));
});

it('押し順の丸は、出た時・止めた時・消えた時だけ描き直す', () => {
  const nav = [2, 1, 3];
  expect(play([view({ nav }), view({ nav, stopped: [false, true, false] }), view()])).toEqual([[true, false, true], [true, false, true], [true, false, false]]);
});

it('面合わせの題は、段が変わった時に描き直す', () => {
  const rush = (step: number) => view({ stage: { kind: 'pre', phase: 'rush', step, title: 1, ups: 0 } as unknown as FoxStage });
  const [first] = play([rush(1)]);
  expect(first).toEqual([true, true, true]); // the name's band is moving
});
