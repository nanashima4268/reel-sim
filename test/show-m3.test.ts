import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { ArtController } from '../src/engine/art.ts';
import { ORDERS } from '../src/engine/control.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { FoxDirector, playFox } from '../src/engine/show-m3.ts';
import { makeM3Form } from '../src/machines/m3.ts';
import { M3 } from '../src/machines/m3-final.ts';
import { M3_SHOW } from '../src/machines/m3-show.ts';

const cm = new CompiledMachine(makeM3Form(M3));
const tagOf = cm.spec.lottery.map((e) => e.tag);

/** plays with presses that do not depend on the presentation: navigation followed, a held bonus lined up at once */
function play(setting: number, seed: number, games: number, withShow: boolean) {
  const m = new Machine(cm, setting, new Rng(seed));
  const art = new ArtController(cm, setting, new Rng(seed ^ 0x2468ace0));
  const dir = new FoxDirector(M3_SHOW, seed ^ 0x0f0f0f0f);
  const prng = new Rng(seed ^ 7);
  const h = createHash('sha256');
  const shows: string[] = [];
  for (let i = 0; i < games; i++) {
    const b = m.begin();
    const tag = b.mode === 'normal' && b.entry >= 0 ? tagOf[b.entry] : undefined;
    const lever = withShow ? dir.lever(art, tag, b.mode, art.peek(b.entry, b.mode), b.newBonus !== 0) : null;
    const nav = art.nav(b.entry, b.mode);
    const want = m.held ? 31 - Math.clz32(m.held) : -1;
    for (const r of nav ? ORDERS[nav[0]] : ORDERS[0]) {
      const spots: number[] = [];
      if (want >= 0) cm.reels.sym[r].forEach((s, k) => s === cm.reels.pattern[want][r] && spots.push(k));
      m.stopReel(r, spots.length ? spots[prng.int(spots.length)] : prng.int(cm.reels.n));
    }
    const res = m.finish();
    const ev = art.after(res, m);
    h.update(`${res.stops}:${res.pay}:${JSON.stringify(ev)};`);
    if (withShow) shows.push(JSON.stringify([lever, dir.after(art, tag, ev, { mode: res.mode, next: m.mode, newBonus: b.newBonus !== 0 }), dir.stage]));
  }
  return { hash: h.digest('hex'), shows };
}

describe('machine #3 presentation (FoxDirector)', () => {
  test('the presentation never changes the game: same stops, payouts and ART events as without it', () => {
    for (const [setting, seed] of [[0, 3], [5, 9]]) expect(play(setting, seed, 30000, true).hash).toBe(play(setting, seed, 30000, false).hash);
  }, 60_000);

  test('チャンスアップ come only in the 3-game 連続演出, and three of them are never lost', () => {
    const m = new Machine(cm, 5, new Rng(3));
    const art = new ArtController(cm, 5, new Rng(4));
    const dir = new FoxDirector(M3_SHOW, 5);
    const prng = new Rng(6);
    let threes = 0;
    for (let i = 0; i < 60000; i++) {
      const before = dir.stage;
      const g = playFox(m, art, dir, tagOf, prng);
      const rush = before.kind === 'pre' && before.phase === 'rush';
      if (g.lever.up) expect(rush).toBe(true);
      if (before.kind !== 'pre' || !rush) continue;
      const ups = before.ups + Number(g.lever.up);
      if (dir.stage.kind === 'pre' && dir.stage.phase === 'rush' && dir.stage.step > 1) expect(dir.stage.ups).toBe(ups);
      if (ups !== 3) continue;
      threes++;
      expect(g.outcomes.some((o) => o.kind === 'preWin' || o.kind === 'bonus') || dir.stage.kind === 'bonus').toBe(true);
    }
    expect(threes).toBeGreaterThan(1);
  }, 60_000);

  test('the same seed gives the same presentation', () => {
    expect(play(2, 21, 20000, true).shows).toEqual(play(2, 21, 20000, true).shows);
  }, 60_000);

  test('peek tells what the ART layer will draw and changes nothing', () => {
    const m = new Machine(cm, 4, new Rng(5));
    const art = new ArtController(cm, 4, new Rng(6));
    const prng = new Rng(7);
    const keep = (e: { type: string }) => e.type === 'artWin' || e.type === 'add' || e.type === 'setStart' || e.type === 'artEnd';
    let checked = 0;
    for (let i = 0; i < 60000; i++) {
      const b = m.begin();
      const peek = art.peek(b.entry, b.mode);
      const nav = art.nav(b.entry, b.mode);
      for (const r of nav ? ORDERS[nav[0]] : ORDERS[0]) m.stopReel(r, prng.int(cm.reels.n));
      const res = m.finish();
      const ev = art.after(res, m);
      if (res.mode === 'normal') {
        expect(peek.filter(keep)).toEqual(ev.filter(keep));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50000);
  }, 60_000);

  test('certain effects, announcements and hints only where they are true', () => {
    const m = new Machine(cm, 5, new Rng(1));
    const art = new ArtController(cm, 5, new Rng(2));
    const dir = new FoxDirector(M3_SHOW, 3);
    const prng = new Rng(4);
    const issues: string[] = [];
    let seen = { close: 0, rainbow: 0, bonus: 0, cont: 0, fires3: 0, held: 0 };
    for (let i = 0; i < 300000; i++) {
      const before = art.state;
      const shown = dir.stage;
      const g = playFox(m, art, dir, tagOf, prng);
      const L = dir.lastLever;
      const strong = ['scherry', 'ssuika', 'chance'].includes(g.tag ?? '');
      if (g.lever.flash !== (g.result.mode === 'normal' && strong)) issues.push(`flash ${i}`);
      if (g.lever.close && !g.newBonus) issues.push(`closed without a bonus ${i}`);
      if (g.lever.fx === 'mask5' && L && !L.hit) issues.push(`rainbow on a loss ${i}`);
      if (g.lever.judgeTier === 5 && !g.events.some((e) => e.type === 'setStart')) issues.push(`rainbow battle on an end ${i}`);
      if (g.lever.judgeTier >= 0 && before !== 'art') issues.push(`battle outside ART ${i}`);
      if (g.nav && before !== 'prep' && before !== 'art') issues.push(`nav outside ART ${i}`);
      for (const o of g.outcomes) {
        // the boards stop halfway only at the end of what the screen already showed as a 前兆 or a battle
        if ((o.kind === 'preWin' || o.kind === 'preFail') && shown.kind !== 'pre') issues.push(`${o.kind} after ${shown.kind} ${i}`);
        if ((o.kind === 'cont' || o.kind === 'end') && !(shown.kind === 'art' && shown.battle === 3)) issues.push(`${o.kind} outside the battle ${i}`);
        if (o.kind === 'bonus' && !m.held && m.mode === 'normal') issues.push(`bonus announced without one ${i}`);
        if (o.kind === 'preWin' && o.target === 'art' && art.state !== 'prep') issues.push(`ART announced in ${art.state} ${i}`);
        if (o.kind === 'cont' && !g.events.some((e) => e.type === 'setStart')) issues.push(`cont without a set ${i}`);
      }
      if (dir.stage.kind === 'held' && !m.held) issues.push(`held stage without a bonus ${i}`);
      if (dir.firesDrawn === 3 && art.highLeft === 0) issues.push(`three fires in 低確 ${i}`);
      seen = {
        close: seen.close + +g.lever.close,
        rainbow: seen.rainbow + +(g.lever.fx === 'mask5'),
        bonus: seen.bonus + +g.outcomes.some((o) => o.kind === 'bonus' || (o.kind === 'preWin' && o.target === 'bonus')),
        cont: seen.cont + +g.outcomes.some((o) => o.kind === 'cont'),
        fires3: seen.fires3 + +(dir.firesDrawn === 3),
        held: seen.held + +(dir.stage.kind === 'held'),
      };
    }
    expect(issues.slice(0, 10)).toEqual([]);
    for (const [k, v] of Object.entries(seen)) expect(v, k).toBeGreaterThan(20);
  }, 120_000);
});
