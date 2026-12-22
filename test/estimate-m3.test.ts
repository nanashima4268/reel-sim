import { describe, expect, test } from 'vitest';
import { ArtController } from '../src/engine/art.ts';
import { type ArtGame, emptyArtTally, estimateArt, tallyArt } from '../src/engine/estimate-art.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { FoxDirector, playFox } from '../src/engine/show-m3.ts';
import { M3 } from '../src/machines/m3-final.ts';
import { M3_SHOW } from '../src/machines/m3-show.ts';
import { makeM3Form } from '../src/machines/m3.ts';

const cm = new CompiledMachine(makeM3Form(M3));
const tagOf = cm.spec.lottery.map((e) => e.tag);
const flat = Array(6).fill(1 / 6);

/** machine #3 played with its presentation; `each` gets every game as src/front/main.ts hands it to the tally */
function play(setting: number, seed: number, games: number, each: (g: ArtGame, art: ArtController, i: number) => void) {
  const m = new Machine(cm, setting, new Rng(seed));
  const art = new ArtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0));
  const dir = new FoxDirector(M3_SHOW, (seed ^ 0x0f0f0f0f) >>> 0);
  const rng = new Rng(seed ^ 7);
  for (let i = 0; i < games; i++) {
    const before = dir.stage.kind;
    const x = playFox(m, art, dir, tagOf, rng);
    const mode = x.result.mode;
    each({
      before: x.stateBefore,
      mode,
      tag: x.tag,
      events: x.events,
      started: mode === 'normal' && m.mode !== 'normal' ? (m.mode as 'BB' | 'RB') : null,
      ended: mode !== 'normal' && m.mode === 'normal',
      signs: { show: M3_SHOW, before, after: dir.stage.kind, fires: dir.firesDrawn, scene: dir.sceneDrawn },
    }, art, i);
  }
}

describe('machine #3 setting estimate', () => {
  test('an ART win changes nothing before it is announced', () => {
    const t = emptyArtTally(cm.spec);
    const blind = emptyArtTally(cm.spec);
    let hiddenWins = 0;
    play(5, 21, 20000, (g) => {
      if (g.events.some((e) => e.type === 'artWin') && !g.events.some((e) => e.type === 'artReveal')) hiddenWins++;
      tallyArt(t, cm.spec, g);
      // the same game without what only the engine knows
      tallyArt(blind, cm.spec, { ...g, before: g.before === 'pre' ? 'normal' : g.before, events: g.events.filter((e) => e.type !== 'artWin') });
      if (g.events.length) expect(t).toEqual(blind);
    });
    expect(hiddenWins).toBeGreaterThan(20);
    expect(t).toEqual(blind);
  }, 60_000);

  test.concurrent('the 高確 it follows is there as often as it says, and so is a setting', () => {
    const bins = Array.from({ length: 5 }, () => ({ p: 0, hit: 0, v: 0 }));
    const high = Array.from({ length: 5 }, () => ({ p: 0, hit: 0, n: 0 }));
    const N = 16;
    let trueP = 0;
    for (let s = 0; s < 6; s++)
      for (let k = 0; k < N; k++) {
        const t = emptyArtTally(cm.spec);
        play(s, 7000 + s * 1000 + k, 4000, (g, art, i) => {
          tallyArt(t, cm.spec, g);
          if (i % 10 || g.signs!.after !== 'normal') return;
          const p = 1 - t.hidden.high[s][0];
          const b = high[Math.min(4, Math.floor(p * 5))];
          b.p += p;
          b.n++;
          if (art.highLeft > 0) b.hit++;
        });
        expect(t.hidden.logs.every(Number.isFinite)).toBe(true);
        const post = estimateArt(cm.spec, t, flat).total;
        trueP += post[s] / (6 * N);
        post.forEach((p, x) => {
          const b = bins[Math.min(4, Math.floor(p * 5))];
          b.p += p;
          b.v += p * (1 - p);
          if (x === s) b.hit++;
        });
      }
    expect(trueP).toBeGreaterThan(1 / 6);
    for (const b of bins) if (b.v > 5) expect(Math.abs(b.hit - b.p) / Math.sqrt(b.v), JSON.stringify(b)).toBeLessThan(3);
    for (const b of high) if (b.n > 200) expect(Math.abs(b.hit - b.p) / b.n, JSON.stringify(b)).toBeLessThan(0.05);
  }, 120_000);
});
