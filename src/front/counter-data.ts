/**
 * Data counter bookkeeping. A real hall counter only sees the machine's external signals
 * (game start, IN, OUT, bonus / AT active — docs/research/counter.md R2), so this module
 * takes exactly those and nothing else: no setting, no internal flags, no pre-AT state.
 * Pure TypeScript, no DOM.
 */

export type HitKind = 'BB' | 'RB' | 'AT';
/** what the hall set the counter to: bonuses, AT, or bonuses and ART (whose signal comes in as `at`) */
export type CounterType = 'normal' | 'at' | 'art';

/** The external signals after one game. */
export interface Signals {
  /** medals bet (IN); 0 on a replay game */
  bet: number;
  /** medals paid (OUT) */
  pay: number;
  /** bonus signal now active */
  bonus: 'BB' | 'RB' | null;
  /** AT signal now active */
  at: boolean;
}

/** the name of a hit on the counter; the AT signal of a bonus + ART machine is its ART */
export const hitName = (kind: HitKind, type: CounterType) => (kind === 'BB' ? 'BIG' : kind === 'RB' ? 'REG' : type === 'art' ? 'ART' : 'AT');

export interface Hit {
  kind: HitKind;
  /**
   * games since the previous hit ended (the "start" count when the signal rose); for a hit that comes while another
   * signal is on (a bonus in ART, an ART right at a bonus's end), games since the last signal change
   */
  start: number;
  /** it came while ART was on */
  inArt?: boolean;
  /** total games of the day when the signal rose */
  total: number;
  /** OUT − IN while the signal was on */
  net: number;
  /** games played while the signal was on */
  games: number;
  /** wall clock (ms) when the signal rose; absent when unknown */
  time?: number;
  /** position in a chain of hits (1 = first hit; 2 = second in a row …) */
  chain: number;
}

export interface Day {
  /** total games (every game-start pulse) */
  games: number;
  /** games since the last hit ended, as it stands (final value = 前日最終) */
  start: number;
  /** OUT − IN */
  diff: number;
  /** highest and lowest diff of the day */
  max: number;
  min: number;
  /** newest last */
  hits: Hit[];
  /** diff sampled every `slumpStep` games, starting at game 0 */
  slump: number[];
  slumpStep: number;
  /** wall clock of the first game, if known */
  opened?: number;
  /** only counts are known (days imported from the old history) */
  partial?: boolean;
  /** partial days carry their counts here */
  counts?: Partial<Record<HitKind, number>>;
}

/** A hit within this many games of the previous one continues a chain (hall setting; 仮値). */
export const CHAIN_GAMES = 100;
/** saved days, today excluded */
export const KEEP_DAYS = 6;
const SLUMP_POINTS = 360;

export const emptyDay = (opened?: number): Day => ({ games: 0, start: 0, diff: 0, max: 0, min: 0, hits: [], slump: [0], slumpStep: 1, opened });

export function count(d: Day, kind: HitKind): number {
  return d.partial ? d.counts?.[kind] ?? 0 : d.hits.reduce((n, h) => n + (h.kind === kind ? 1 : 0), 0);
}
/** "1/241"-style odds of `n` hits in `games` games; '1/-' when there is none */
export function odds(games: number, n: number): string {
  return n > 0 ? `1/${Math.round(games / n)}` : '1/-';
}
/** the slump as [game, diff] points, ending at the current game */
export function slumpLine(d: Day): [number, number][] {
  const pts = d.slump.map((v, i): [number, number] => [i * d.slumpStep, v]);
  const last = pts[pts.length - 1];
  if (last && last[0] < d.games) pts.push([d.games, d.diff]);
  return pts;
}
/** best single run: the largest net of one chain */
export function bestChain(d: Day): { chain: number; net: number } {
  let best = { chain: 0, net: 0 };
  let cur = { chain: 0, net: 0 };
  for (const h of d.hits) {
    cur = h.chain === 1 ? { chain: 1, net: h.net } : { chain: h.chain, net: cur.net + h.net };
    if (cur.net > best.net || (cur.net === best.net && cur.chain > best.chain)) best = { ...cur };
  }
  return best;
}

/** Folds signals into today's figures. Feed it every finished game, in order. */
export class CounterRecorder {
  today: Day;
  private on: { BB: boolean; RB: boolean; AT: boolean } = { BB: false, RB: false, AT: false };
  /** games since the last hit ended, used to decide chains */
  private sinceEnd = Infinity;
  /** games since a signal last rose or fell */
  private sinceEdge = 0;

  constructor(opened?: number) {
    this.today = emptyDay(opened);
  }

  /** the hit in progress, if a signal is on: a bonus during ART first, then the ART again */
  get live(): Hit | null {
    const kind = this.on.BB ? 'BB' : this.on.RB ? 'RB' : this.on.AT ? 'AT' : null;
    return kind ? this.today.hits.findLast((h) => h.kind === kind) ?? null : null;
  }

  game(s: Signals, now?: number): void {
    const d = this.today;
    const wasOn = this.on.BB || this.on.RB || this.on.AT;
    d.games++;
    if (!wasOn) {
      d.start++;
      this.sinceEnd++;
    }
    const net = s.pay - s.bet;
    d.diff += net;
    d.max = Math.max(d.max, d.diff);
    d.min = Math.min(d.min, d.diff);
    const live = this.live;
    if (live) {
      live.net += net;
      live.games++;
    }
    this.sinceEdge++;
    const next = { BB: s.bonus === 'BB', RB: s.bonus === 'RB', AT: s.at };
    for (const kind of ['BB', 'RB', 'AT'] as const) {
      if (next[kind] && !this.on[kind]) {
        const prev = d.hits[d.hits.length - 1];
        const chain = prev && (wasOn || this.sinceEnd <= CHAIN_GAMES) ? prev.chain + 1 : 1;
        // an ART announced as a bonus ends starts right there
        const start = !wasOn ? d.start : kind === 'AT' ? 0 : this.sinceEdge;
        d.hits.push({ kind, start, total: d.games, net: 0, games: 0, time: now, chain, ...(this.on.AT && { inArt: true }) });
      }
    }
    const anyNext = next.BB || next.RB || next.AT;
    if (wasOn && !anyNext) {
      d.start = 0;
      this.sinceEnd = 0;
    }
    if (next.BB !== this.on.BB || next.RB !== this.on.RB || next.AT !== this.on.AT) this.sinceEdge = 0;
    this.on = next;
    // keep the slump to a bounded number of points by doubling the step
    if (d.games % d.slumpStep === 0) {
      d.slump.push(d.diff);
      if (d.slump.length > SLUMP_POINTS) {
        d.slump = d.slump.filter((_, i) => i % 2 === 0);
        d.slumpStep *= 2;
      }
    }
  }
}

/** Saved days of one machine: index 0 = 1日前. */
export interface CounterStore {
  v: 1;
  days: Day[];
  /** highest figures ever seen (kept beyond the saved days) */
  best: { hits: number; max: number; chainNet: number };
}

export const emptyStore = (): CounterStore => ({ v: 1, days: [], best: { hits: 0, max: 0, chainNet: 0 } });

export function parseStore(raw: string | null): CounterStore {
  try {
    const s = raw ? JSON.parse(raw) : null;
    if (s && s.v === 1 && Array.isArray(s.days)) return s as CounterStore;
  } catch {
    /* fall through */
  }
  return emptyStore();
}

/** the saved best figures, updated with today's so far */
export function withToday(best: CounterStore['best'], today?: Day): CounterStore['best'] {
  if (!today || today.partial) return best;
  return { hits: Math.max(best.hits, today.hits.length), max: Math.max(best.max, today.max), chainNet: Math.max(best.chainNet, bestChain(today).net) };
}

/** Close today and push it in front of the saved days. */
export function closeDay(store: CounterStore, today: Day): CounterStore {
  if (today.games === 0) return store;
  return { v: 1, days: [today, ...store.days].slice(0, KEEP_DAYS), best: withToday(store.best, today) };
}

/** Days from the older `rs.history` list (counts only), for machines with no counter data yet. */
export function fromHistory(entries: { machine?: string; games?: number; bb?: number; rb?: number; ats?: number; diff?: number }[], machine: string): Day[] {
  return entries
    .filter((e) => e.machine === machine && (e.games ?? 0) > 0)
    .slice(0, KEEP_DAYS)
    .map((e) => ({
      ...emptyDay(),
      games: e.games ?? 0,
      diff: e.diff ?? 0,
      max: Math.max(0, e.diff ?? 0),
      min: Math.min(0, e.diff ?? 0),
      slump: [],
      partial: true,
      counts: { BB: e.bb ?? 0, RB: e.rb ?? 0, AT: e.ats ?? 0 },
    }));
}

/** Start-count distribution of hits in 100-game bins; the last bin collects everything above. Bonuses during ART are left out. */
export function areaBins(days: Day[], bins = 10, width = 100): number[] {
  const out = new Array(bins).fill(0);
  for (const d of days) for (const h of d.hits) if (!h.inArt) out[Math.min(bins - 1, Math.floor(Math.max(0, h.start - 1) / width))]++;
  return out;
}
