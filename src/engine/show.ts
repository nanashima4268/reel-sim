import type { AtController, AtEvent } from './at.ts';
import { Rng } from './rng.ts';

/**
 * Presentation layer for AT machines: 前兆 (real and fake) and end screens. It reads what the AT
 * layer did and never changes it; it has its own random stream.
 */
export interface ShowSpec {
  /** chance (0..1) of a fake 前兆 after a role with this tag that won nothing; `any` for every other game */
  fakePre: Record<string, number> & { any: number };
  fakeLength: [number, number][];
  /** end screens with weights per setting (any total) and the lowest setting each allows */
  endScreens: { id: string; name: string; hint: string; min: number; w: number[] }[];
}

/** What the LCD shows for the stretch the player is in. */
export type Stage =
  | { kind: 'normal' }
  /** 前兆; `real` is known only to the machine, the screen must look the same */
  | { kind: 'pre'; left: number; total: number; real: boolean }
  /** the game a fake 前兆 ends */
  | { kind: 'preFail' }
  | { kind: 'cz' }
  | { kind: 'at' };

export class Director {
  stage: Stage = { kind: 'normal' };
  private fakeLeft = 0;
  private fakeTotal = 0;
  readonly rng: Rng;
  readonly spec: ShowSpec;
  readonly setting: number;

  constructor(spec: ShowSpec, setting: number, seed: number) {
    this.spec = spec;
    this.setting = setting;
    this.rng = new Rng(seed);
  }

  /**
   * After AtController.after(): `tag` = the game's lottery tag, `events` = what the AT layer did.
   * Returns the end screen id when an AT ended this game.
   */
  after(at: AtController, tag: string | undefined, events: AtEvent[]): string | null {
    let end: string | null = null;
    for (const e of events) if (e.type === 'atEnd') end = this.pickEnd();
    if (at.state === 'pre') {
      // a real 前兆 (it may take over a running fake one)
      const total = events.some((e) => e.type === 'preStart') ? at.preLeft + (this.fakeLeft > 0 ? this.fakeTotal - this.fakeLeft : 0) : this.stagePreTotal(at.preLeft);
      this.fakeLeft = 0;
      this.stage = { kind: 'pre', left: at.preLeft, total, real: true };
    } else if (at.state === 'cz') {
      this.fakeLeft = 0;
      this.stage = { kind: 'cz' };
    } else if (at.state === 'at') {
      this.fakeLeft = 0;
      this.stage = { kind: 'at' };
    } else if (this.fakeLeft > 0) {
      if (--this.fakeLeft === 0) this.stage = { kind: 'preFail' };
      else this.stage = { kind: 'pre', left: this.fakeLeft, total: this.fakeTotal, real: false };
    } else {
      const won = events.some((e) => e.type === 'czStart' || e.type === 'atStart');
      const chance = tag && tag in this.spec.fakePre ? this.spec.fakePre[tag] : this.spec.fakePre.any;
      if (!won && this.rng.u16() < Math.round(chance * 65536)) {
        this.fakeTotal = this.fakeLeft = this.pick(this.spec.fakeLength);
        this.stage = { kind: 'pre', left: this.fakeLeft, total: this.fakeTotal, real: false };
      } else this.stage = { kind: 'normal' };
    }
    return end;
  }

  private stagePreTotal(left: number): number {
    return this.stage.kind === 'pre' ? this.stage.total : left;
  }

  private pickEnd(): string {
    const list = this.spec.endScreens;
    const table = list.map((s) => [s.id, s.w[this.setting]] as [string, number]);
    return this.pick(table);
  }

  private pick<T>(table: [T, number][]): T {
    const total = table.reduce((a, [, w]) => a + w, 0);
    let v = this.rng.int(total);
    for (const [x, w] of table) {
      if (v < w) return x;
      v -= w;
    }
    return table[table.length - 1][0];
  }
}
