/** xoshiro128** — seedable 32-bit PRNG. Same seed => same sequence on every platform. */
export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: number) {
    // splitmix32 to spread a single seed over four words
    let s = seed >>> 0;
    const next = () => {
      s = (s + 0x9e3779b9) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return (z ^ (z >>> 16)) >>> 0;
    };
    this.a = next();
    this.b = next();
    this.c = next();
    this.d = next();
  }

  next(): number {
    const t = this.b << 9;
    let r = Math.imul(this.b, 5);
    r = Math.imul((r << 7) | (r >>> 25), 9);
    this.c ^= this.a;
    this.d ^= this.b;
    this.b ^= this.c;
    this.a ^= this.d;
    this.c ^= t;
    this.d = (this.d << 11) | (this.d >>> 21);
    return r >>> 0;
  }

  /** 16-bit value 0..65535, as used by the internal lottery */
  u16(): number {
    return this.next() >>> 16;
  }

  /** an independent copy that continues the same sequence (the original is not advanced) */
  clone(): Rng {
    const r = new Rng(0);
    r.a = this.a;
    r.b = this.b;
    r.c = this.c;
    r.d = this.d;
    return r;
  }

  /** the state, for machines saved as they are rather than by replay; restore with Rng.from */
  words(): number[] {
    return [this.a, this.b, this.c, this.d];
  }

  static from(w: number[]): Rng {
    const r = new Rng(0);
    [r.a, r.b, r.c, r.d] = w;
    return r;
  }

  /** integer in [0, n) */
  int(n: number): number {
    return Math.floor((this.next() / 4294967296) * n);
  }
}
