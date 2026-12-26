/**
 * Every machine the app offers, by the key in the URL (`?m=`) and in saves. The page adds its drawing
 * (src/front/slot.ts, src/front/pachi/), the build its save versions (src/pwa/versions.ts), and tools take these keys.
 * A new machine is one entry here, its key in names.ts, and one in slot.ts or a page of its own.
 */
import { REG_5, REG_6, type RegulationProfile } from '../engine/regulation.ts';
import { machineVersion } from '../engine/save.ts';
import type { ShowSpec } from '../engine/show.ts';
import type { FoxShowSpec } from '../engine/show-m3.ts';
import type { MachineSpec } from '../engine/types.ts';
import type { PachiSpec } from '../engine/pachi/game.ts';
import type { Board } from '../engine/pachi/physics.ts';
import { M1_PARAMS } from './m1-final.ts';
import { makeM1 } from './m1.ts';
import { M2_A, M2_B, M2_TRIAL_SHOW } from './m2-draft.ts';
import { M2, M2_SHOW } from './m2-final.ts';
import { makeM2, makeM2Form } from './m2.ts';
import { M3 } from './m3-final.ts';
import { M3_SHOW } from './m3-show.ts';
import { makeM3Form } from './m3.ts';
import type { PACHI } from './names.ts';
import type { OmenTable } from '../engine/pachi/omen.ts';
import { P1, P1_OMENS } from './p1.ts';
import { p1Board } from './p1-board.ts';

export interface MachineEntry {
  name: string;
  kind: string;
  spec: () => MachineSpec;
  /** the rules its type test follows */
  reg: RegulationProfile;
  /** presentation: machine #2's director, or machine #3's */
  show?: ShowSpec;
  foxShow?: FoxShowSpec;
  /** an option kept to try, not one of the machines in the hall */
  trial?: boolean;
}

/** its name without its number */
export const shortName = (m: { name: string }) => m.name.replace(/^\S*号機\S*\s*/, '');

export const MACHINES: Record<string, MachineEntry> = {
  m1: { name: '1号機 ラッキースワロー', kind: 'ノーマル・5ライン', spec: () => makeM1(M1_PARAMS), reg: REG_6 },
  m2: { name: '2号機 紅玉坑道', kind: 'AT・メダルレス', spec: () => makeM2Form(M2), reg: REG_6, show: M2_SHOW },
  m3: { name: '3号機 狐宵祭', kind: 'ボーナス＋ART', spec: () => makeM3Form(M3), reg: REG_5, foxShow: M3_SHOW },
  '2a': { name: '2号機 試作 案A（前兆なし）', kind: '純増 約3枚', spec: () => makeM2(M2_A), reg: REG_6, show: M2_TRIAL_SHOW, trial: true },
  '2b': { name: '2号機 試作 案B（純増 約7枚）', kind: 'ナビ中 約7枚', spec: () => makeM2(M2_B), reg: REG_6, show: M2_TRIAL_SHOW, trial: true },
};

export interface PachiEntry {
  name: string;
  kind: string;
  spec: PachiSpec;
  /** its look-ahead: how often which sign comes (src/engine/pachi/omen.ts) */
  omens: OmenTable;
  board: () => Board;
  /** not offered anywhere yet: reached only by its address */
  trial?: boolean;
}
export const PACHI_MACHINES: Record<(typeof PACHI)[number], PachiEntry> = {
  p1: { name: 'パチンコ1号機 極光航路', kind: '1種2種・約1/199', spec: P1, omens: P1_OMENS, board: p1Board, trial: true },
};

/** the machines in the hall, in order: what tools check by default */
export const HALL = Object.keys(MACHINES).filter((k) => !MACHINES[k].trial);

/** the version a machine's saves carry (src/engine/save.ts) */
export const versionOf = (machine: string) => {
  const m = MACHINES[machine];
  return machineVersion(machine, m.spec(), m.show ?? m.foxShow);
};

/** localStorage key of a machine's saved session (machine #1 kept the key from before there were others) */
export const sessionKey = (machine: string) => (machine === 'm1' ? 'rs.session' : `rs.session.${machine}`);
