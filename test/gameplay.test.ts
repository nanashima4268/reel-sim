import { describe, expect, test } from 'vitest';
import { AtController } from '../src/engine/at.ts';
import { newStopState, ORDERS, pushStop } from '../src/engine/control.ts';
import { CompiledMachine } from '../src/engine/machine.ts';
import { REG_6 } from '../src/engine/regulation.ts';
import { Rng } from '../src/engine/rng.ts';
import { controlCheck, staticChecks } from '../src/engine/validate.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { makeM2, makeM2Form } from '../src/machines/m2.ts';
import { M2 } from '../src/machines/m2-final.ts';
import { M1_REVIEW, M2_REVIEW } from '../src/machines/review-options.ts';

describe('gameplay review', () => {
  test('a bonus never shows together with a win or a replay, and no replay is missed while one is held', () => {
    for (const spec of [makeM1(M1_PARAMS), ...M1_REVIEW.map(makeM1), ...M2_REVIEW.map(makeM2)]) {
      expect(staticChecks(spec, REG_6).filter((c) => !c.ok), spec.id).toEqual([]);
      const r = controlCheck(spec);
      expect([r.violations, r.together], spec.id).toEqual([0, 0]);
      // #2's in-bonus 1-medal role may be missed; replays and (#1) plums may not
      for (const c of r.capture) if (c.label.endsWith('リプレイ') || c.label === 'プラム' || c.label === 'ボーナス中小役') expect(c.rate, `${spec.id} ${c.label}`).toBe(c.label.startsWith('BIG') || c.label.startsWith('REG') || c.label.startsWith('ゼロ') ? 0 : 1);
    }
  }, 120_000);

  test('a リーチ目 without a win stops only while a bonus is won, whatever the order', () => {
    const cm = new CompiledMachine(makeM1(M1_PARAMS));
    const n = cm.reels.n;
    const seen = (mask: number) => {
      let c = 0;
      for (const order of ORDERS)
        for (let i = 0; i < n ** 3; i++) {
          const press = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
          const st = newStopState();
          for (const r of order) pushStop(st, r, cm.control.decide(cm.plain(mask), st, r, press[r]));
          if (!cm.reels.completed(st.pos) && cm.control.isReach(st.pos)) c++;
        }
      return c;
    };
    expect(seen(0)).toBe(0);
    for (const e of cm.spec.lottery.keys()) if (!(cm.normal.masks[e] & cm.bonusMask)) expect(seen(cm.normal.masks[e]), String(e)).toBe(0);
    expect(seen(cm.bbMask)).toBeGreaterThan(0);
    expect(seen(cm.rbMask)).toBeGreaterThan(0);
  }, 60_000);

  test('without navigation, a game that does not stop the left reel first draws nothing', () => {
    const spec = makeM2(M2_REVIEW[1]);
    const cm = new CompiledMachine(spec);
    const strong = spec.lottery.findIndex((e) => e.tag === 'scherry');
    const wins = (order: number) => {
      let w = 0;
      for (let seed = 0; seed < 400; seed++) {
        const at = new AtController(cm, 5, new Rng(seed));
        const ev = at.after({ mode: 'normal', bet: 3, pay: 0, flag: 0, drawn: 0, completed: 0, entry: strong, order });
        if (ev.some((x) => x.type === 'preStart')) w++;
      }
      return w;
    };
    expect(wins(0)).toBeGreaterThan(80);
    expect(wins(1)).toBe(wins(0));
    for (const o of [2, 3, 4, 5]) expect(wins(o)).toBe(0);
    // nor does the ceiling come closer
    const at = new AtController(cm, 0, new Rng(1));
    for (let g = 0; g < 2000; g++) at.after({ mode: 'normal', bet: 3, pay: 0, flag: 0, drawn: 0, completed: 0, entry: -1, order: 2 });
    expect([at.state, at.ceilingCount]).toEqual(['normal', 0]);
  });

  test('machine #2 shows each role in its own shape, whatever the presses and the order', () => {
    const spec = makeM2Form(M2);
    const cm = new CompiledMachine(spec);
    const n = cm.reels.n;
    const at = (p: number[], reel: number, row: number) => spec.symbols[cm.reels.symbolAt(reel, p[reel], row)].id;
    const special = ['7', 'BR', 'XX'];
    const diagonal = (p: number[]) => [0, 1, 2].every((i) => at(p, i, i) === 'BL');
    const cherryRow = (p: number[]) => [0, 1, 2].find((row) => at(p, 0, row) === 'CH');
    const replays = (p: number[]) => at(p, 0, 1) === 'RP' && at(p, 1, 1) === 'RP' && special.includes(at(p, 2, 1));
    const shape: Record<string, (p: number[], won: boolean) => boolean> = {
      replay: (p, won) => won && cherryRow(p) === undefined,
      common: (p, won) => won && diagonal(p),
      bell: (p) => !diagonal(p),
      cherry: (p, won) => (won ? cherryRow(p) !== 1 && at(p, 2, 1) === 'RP' : cherryRow(p) === undefined),
      scherry: (p, won) => (won ? cherryRow(p) !== 1 && special.includes(at(p, 2, 1)) : cherryRow(p) === undefined),
      chance: (p, won) => won && replays(p),
      haze: (p, won) => !won && cherryRow(p) === undefined && !replays(p),
    };
    for (const [e, entry] of [...spec.lottery.entries(), [-1, { tag: 'haze' }] as const]) {
      const ok = shape[entry.tag!];
      if (!ok) continue;
      // a zero bonus is held in most games
      for (const held of [0, cm.bbMask]) {
        const c = cm.caseFor(cm.normal, e, held, held ? cm.bonusMask : 0);
        for (const order of entry.tag === 'chance' || entry.tag === 'common' || entry.tag === 'cherry' || entry.tag === 'scherry' ? [ORDERS[0], ORDERS[1]] : ORDERS)
          for (let i = 0; i < n ** 3; i++) {
            const press = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
            const st = newStopState();
            for (const r of order) pushStop(st, r, cm.control.decide(c, st, r, press[r]));
            if (!ok(st.pos, cm.reels.completed(st.pos) !== 0)) throw new Error(`${entry.tag} ${order} ${press} stops at ${st.pos}`);
          }
      }
    }
  }, 120_000);

  test('aiming the left BAR catches the cherry and the watermelon, and the first stop tells them from the rest', () => {
    for (const spec of [makeM1(M1_PARAMS), makeM2Form(M2)]) {
      const cm = new CompiledMachine(spec);
      const strip = spec.reels[0];
      const n = strip.length;
      const bar = strip.findIndex((x, i) => x === 'BR' && strip[(i + 1) % n] === 'CH');
      const seen = (role: string) => {
        const e = role ? spec.lottery.findIndex((x) => x.roles.length === 1 && x.roles[0] === role) : -1;
        const p = cm.control.decide(cm.caseFor(cm.normal, e), newStopState(), 0, bar);
        return [-1, 0, 1].map((d) => strip[(p + d + n) % n]);
      };
      for (const role of ['CH', 'SU']) expect(seen(role), `${spec.id} ${role}`).toContain(role);
      for (const role of ['', 'RP', spec.id === 'm1' ? 'PL' : 'BL']) expect(seen(role)[2], `${spec.id} ${role || 'haze'}`).toBe('BR');
    }
  });

  test('規定ゲーム数: a CZ is won at the drawn count, the next one is drawn after it, and a first-set AT lowers the ceiling', () => {
    const spec = makeM2Form(M2);
    const cm = new CompiledMachine(spec);
    const counts = spec.at!.counts!;
    const due = new Set(counts.table.map(([g]) => g));
    const early = new Set(counts.pull!.games.map(([g]) => g));
    let won = 0;
    let pulled = 0;
    let short = 0;
    for (let seed = 0; seed < 60; seed++) {
      const at = new AtController(cm, seed % 6, new Rng(seed));
      let games = 0;
      for (let g = 0; g < 4000; g++) {
        const before = at.state;
        const drawsCz = before === 'cz' && g % 3 === 0;
        const entry = drawsCz ? spec.lottery.findIndex((e) => e.tag === 'scherry') : -1;
        const ev = at.after({ mode: 'normal', bet: 3, pay: 0, flag: 0, drawn: 0, completed: 0, entry, order: 0 });
        if (before === 'normal') games++;
        const start = ev.find((e) => e.type === 'preStart');
        if (start?.type === 'preStart' && start.count) {
          won++;
          if (early.has(games)) pulled++;
          else expect(due.has(games), `${games}G`).toBe(true);
        }
        if (ev.some((e) => e.type === 'czEnd' || e.type === 'atEnd')) games = 0;
        const end = ev.find((e) => e.type === 'atEnd');
        if (end?.type === 'atEnd') {
          expect(at.ceiling).toBe(end.sets === 1 ? spec.at!.ceilingShort : spec.at!.ceiling);
          if (end.sets === 1) short++;
        }
      }
    }
    expect(won).toBeGreaterThan(100);
    expect(pulled).toBeGreaterThan(0);
    expect(short).toBeGreaterThan(10);
  }, 60_000);
});
