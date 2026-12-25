/**
 * Everything the player has on this device as one file, and back (docs/specs/ui.md). Plain functions
 * over a Storage, so they can be tested without a browser (test/records.test.ts).
 */
export type Records = Record<string, string>;
export type KeyValue = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

/** written after an import, so that other open windows stop saving over it */
export const IMPORTED_KEY = 'rs.imported';
/** kept on the device: what belongs to this browser or to development only */
const STAYS = new Set([IMPORTED_KEY, 'rs.soundlab', 'rs.notice', 'rs.ui.safariHintClosed', 'rs.graphics']);
const HEAD = 'reel-sim records 1';
/** far above what play produces (about 6 characters a game), and within what browsers store */
const MAX = 4_500_000;

const moves = (k: string) => /^rs\.[\w.-]+$/.test(k) && !STAYS.has(k);
const keysOf = (s: KeyValue) => Array.from({ length: s.length }, (_, i) => s.key(i)!).filter(moves);

export function collect(s: KeyValue): Records {
  return Object.fromEntries(keysOf(s).sort().map((k) => [k, s.getItem(k)!]));
}

const through = async (b: Uint8Array, by: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(by as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());

/**
 * The file's text. Packed, so that opening it does not show the seed or the setting of a machine that is
 * being guessed; this hides them from a glance, not from someone who unpacks it.
 */
export async function pack(records: Records, at: Date): Promise<string> {
  const bytes = await through(new TextEncoder().encode(JSON.stringify({ at: at.toISOString(), records })), new CompressionStream('gzip'));
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `${HEAD}\n${btoa(s)}\n`;
}

export type Unpacked =
  | { ok: true; at: string; records: Records }
  /** other: not such a file; newer: from a later version of the site; broken: cut off or altered */
  | { ok: false; why: 'other' | 'newer' | 'broken' };

export async function unpack(text: string): Promise<Unpacked> {
  const [head, body] = text.replace(/^﻿/, '').trim().split(/\r?\n/);
  if (head !== HEAD) return { ok: false, why: /^reel-sim records \d+$/.test(head) ? 'newer' : 'other' };
  try {
    // gzip carries a checksum: a damaged file throws here
    const bytes = await through(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)), new DecompressionStream('gzip'));
    const { at, records } = JSON.parse(new TextDecoder().decode(bytes)) as { at: string; records: Records };
    return typeof at === 'string' && !Number.isNaN(Date.parse(at)) && sound(records) ? { ok: true, at, records } : { ok: false, why: 'broken' };
  } catch {
    return { ok: false, why: 'broken' };
  }
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** only this site's keys, and the structured ones in the form the site reads */
function sound(r: unknown): r is Records {
  if (!isObject(r)) return false;
  let size = 0;
  for (const [k, v] of Object.entries(r)) {
    if (!moves(k) || typeof v !== 'string') return false;
    size += k.length + v.length;
    if (!v) continue;
    if (/^rs\.session(\.\w+)?$/.test(k)) {
      const s = JSON.parse(v);
      if (!isObject(s) || typeof s.seed !== 'number' || typeof s.log !== 'string' || !/^[0-9a-z]*$/.test(s.log)) return false;
      if (s.lends !== undefined && !(Array.isArray(s.lends) && s.lends.every((g) => Number.isInteger(g) && g >= 0))) return false;
    } else if (/\.times$/.test(k)) {
      if (!Array.isArray(JSON.parse(v))) return false;
    } else if (k === 'rs.history') {
      const h = JSON.parse(v);
      if (!Array.isArray(h) || !h.every((e) => isObject(e) && typeof e.games === 'number' && typeof e.machine === 'string')) return false;
    } else if (k.startsWith('rs.counter.')) {
      const c = JSON.parse(v);
      if (!isObject(c) || !Array.isArray(c.days)) return false;
    } else if (k === 'rs.sound' || k === 'rs.physics') {
      if (!isObject(JSON.parse(v))) return false;
    }
  }
  return size <= MAX;
}

/** what to tell the player about records before they replace others; never a seed or a setting */
export interface Summary {
  /** sessions that can be continued: machine and games played */
  playing: { machine: string; games: number }[];
  /** finished machines in the history */
  past: number;
}
export function summarize(r: Records): Summary {
  const playing = Object.entries(r)
    .filter(([k, v]) => /^rs\.session(\.\w+)?$/.test(k) && v)
    .map(([k, v]) => ({ machine: k.slice('rs.session.'.length) || 'm1', games: Math.floor((JSON.parse(v) as { log: string }).log.length / 6) }))
    .filter((p) => p.games > 0);
  return { playing, past: r['rs.history'] ? (JSON.parse(r['rs.history']) as unknown[]).length : 0 };
}

/** replaces this device's records; if they do not fit, everything is put back and false is returned */
export function replace(s: KeyValue, r: Records, now: number): boolean {
  const before = collect(s);
  const write = (x: Records) => {
    for (const k of keysOf(s)) s.removeItem(k);
    for (const [k, v] of Object.entries(x)) s.setItem(k, v);
  };
  try {
    write(r);
    s.setItem(IMPORTED_KEY, String(now));
    return true;
  } catch {
    write(before);
    return false;
  }
}

export const fileName = (at: Date) => `kaido-yugi-${at.getFullYear()}${String(at.getMonth() + 1).padStart(2, '0')}${String(at.getDate()).padStart(2, '0')}.txt`;
