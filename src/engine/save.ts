import type { ShowSpec } from './show.ts';
import type { FoxShowSpec } from './show-m3.ts';
import type { MachineSpec } from './types.ts';

/**
 * Saved sessions are press logs replayed through the engine, so they are only valid for the exact
 * numbers they were played with. Each save carries the version of its machine (docs/specs/engine.md).
 */

/**
 * Raise a machine's number when an engine change (not a spec change, which the fingerprint sees)
 * alters its results for the same seed and presses. test/save.test.ts fails when one is due.
 */
export const ENGINE_REV: Record<string, number> = {
  /** 2: a bonus is never shown together with a replay (docs/specs/engine.md, 2026-12-15) */
  m1: 2,
};

/** Versions of the saves made before versions were stored (`v: 1`), 2026-12-15. Never update these. */
export const LEGACY_VERSION: Record<string, string> = {
  m1: '1-e6352a6f5920d49b',
  m2: '1-9fc393f6e7186042',
  m3: '1-336a3f6589744131',
  '2a': '1-e81cdf5ef9f3fad2',
  '2b': '1-1c24999f3b47d4ab',
};

/** names and hints are only shown to the player; changing them keeps saves valid */
const TEXT_KEYS = new Set(['name', 'hint']);

function fnv(s: string, h: number): number {
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** The version of a machine: every number, strip and table that decides what a press log replays to. */
/** `show`: the presentation tables, which decide what a replayed session shows (and what the setting estimate reads) */
export function machineVersion(key: string, spec: MachineSpec, show?: ShowSpec | FoxShowSpec): string {
  const s = JSON.stringify([spec, show ?? null], (k, v) => (TEXT_KEYS.has(k) ? undefined : v));
  const hex = (n: number) => n.toString(16).padStart(8, '0');
  return `${ENGINE_REV[key] ?? 1}-${hex(fnv(s, 0x811c9dc5))}${hex(fnv(s, 0x9e3779b9))}`;
}

/** totals kept beside the log, so that a save that can no longer be replayed still goes to the history */
export interface SaveTotals {
  games: number;
  diff: number;
  bb: number;
  rb: number;
  ats: number;
}

export interface SavedSession {
  v: 1 | 2;
  seed: number;
  /** fixed setting 1..6, or 0 = drawn from the hall's distribution */
  set: number;
  hall: string;
  /** 6 characters per game: reel and press position of each stop, base 36 */
  log: string;
  /** how many games had been played at each press of the lending unit (absent in older saves, which had only automatic lending) */
  lends?: number[];
  /** v2 */
  ver?: string;
  sum?: SaveTotals;
}

export type LoadedSession =
  | { state: 'none' }
  | { state: 'ok'; save: SavedSession }
  /** made with other numbers: not replayable. `sum` is missing for v1 saves */
  | { state: 'outdated'; save: SavedSession };

export function loadSession(raw: string | null, key: string, version: string): LoadedSession {
  let s: SavedSession | null = null;
  try {
    s = raw ? JSON.parse(raw) : null;
  } catch {
    return { state: 'none' };
  }
  if (!s || typeof s.seed !== 'number' || typeof s.log !== 'string') return { state: 'none' };
  if (s.lends !== undefined && !(Array.isArray(s.lends) && s.lends.every((g) => Number.isInteger(g) && g >= 0))) delete s.lends;
  const made = s.v === 1 ? LEGACY_VERSION[key] : s.ver;
  return made === version ? { state: 'ok', save: s } : { state: 'outdated', save: s };
}
