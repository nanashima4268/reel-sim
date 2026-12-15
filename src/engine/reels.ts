import type { MachineSpec, RoleDef } from './types.ts';

export const NOT_STOPPED = -1;

/** Numeric form of a spec, for fast evaluation. */
export class CompiledReels {
  readonly n: number;
  readonly reelCount: number;
  readonly sym: Int8Array[];
  readonly roles: RoleDef[];
  readonly roleIndex = new Map<string, number>();
  /** pattern[role][reel] = symbol index or -1 (any) */
  readonly pattern: Int8Array[];
  readonly lines: number[][];
  /** completed() + 1 per set of positions, filled as they come up (0 = unknown) */
  private readonly done: Int32Array;

  constructor(spec: MachineSpec) {
    const symIndex = new Map(spec.symbols.map((s, i) => [s.id, i]));
    this.n = spec.reels[0].length;
    this.reelCount = spec.reels.length;
    this.sym = spec.reels.map((strip) => {
      if (strip.length !== this.n) throw new Error('all reels must have the same length');
      return Int8Array.from(strip, (id) => {
        const i = symIndex.get(id);
        if (i === undefined) throw new Error(`unknown symbol ${id}`);
        return i;
      });
    });
    if (spec.roles.length > 30) throw new Error('too many roles');
    this.roles = spec.roles;
    spec.roles.forEach((r, i) => this.roleIndex.set(r.id, i));
    this.pattern = spec.roles.map((r) =>
      Int8Array.from(r.pattern, (id) => {
        if (id === null) return -1;
        const i = symIndex.get(id);
        if (i === undefined) throw new Error(`unknown symbol ${id} in role ${r.id}`);
        return i;
      }),
    );
    this.lines = spec.lines;
    this.done = new Int32Array(this.reelCount === 3 ? this.n ** 3 : 0);
  }

  mask(roleIds: string[]): number {
    let m = 0;
    for (const id of roleIds) {
      const i = this.roleIndex.get(id);
      if (i === undefined) throw new Error(`unknown role ${id}`);
      m |= 1 << i;
    }
    return m;
  }

  /** symbol at row (0 top, 1 middle, 2 bottom) when the reel's center position is pos */
  symbolAt(reel: number, pos: number, row: number): number {
    return this.sym[reel][(pos - 1 + row + this.n) % this.n];
  }

  /** bitmask of roles completed on any active line (all reels must be stopped) */
  completed(pos: ArrayLike<number>): number {
    const k = (pos[0] * this.n + pos[1]) * this.n + pos[2];
    const known = this.done[k]; // undefined without the table (not 3 reels)
    if (known > 0) return known - 1;
    let m = 0;
    for (const line of this.lines) {
      for (let ri = 0; ri < this.pattern.length; ri++) {
        const pat = this.pattern[ri];
        let ok = true;
        for (let r = 0; r < this.reelCount; r++) {
          const want = pat[r];
          if (want !== -1 && this.symbolAt(r, pos[r], line[r]) !== want) {
            ok = false;
            break;
          }
        }
        if (ok) m |= 1 << ri;
      }
    }
    if (known === 0) this.done[k] = m + 1;
    return m;
  }

  /** count of symbol combinations (over N^reels, one position per reel) matching a role */
  combinationCount(roleId: string): number {
    const pat = this.pattern[this.roleIndex.get(roleId)!];
    let count = 1;
    for (let r = 0; r < this.reelCount; r++) {
      const want = pat[r];
      count *= want === -1 ? this.n : this.sym[r].filter((s) => s === want).length;
    }
    return count;
  }
}
