/**
 * How the player's preferences are kept on the device. The keys and formats are the ones the old
 * settings dialog used (rs.yen, rs.lend, rs.exch, rs.offset, rs.wait); rs.ui.fps, rs.speed and rs.graphics are new.
 * Plain functions over get/set so they can be tested without a browser (test/prefs-keys.test.ts).
 */
import { cleanGraphics, type Graphics, GRAPHICS_KEY } from '../front/graphics.ts';

export const WAIT_MS = 4100;
/** reel speeds the player can pick; 1 = the rule's 80 rpm */
export const SPEEDS = [1, 0.75, 0.5, 0.25];

export interface StoredPrefs {
  yen: boolean;
  lend: number;
  exch: number;
  offset: number;
  waitMs: number;
  fps: boolean;
  speed: number;
  graphics: Graphics;
}

const cleanSpeed = (v: number) => (SPEEDS.includes(v) ? v : 1);

/** reads the stored preferences; URL parameters (?wait=秒, ?offset=ms) win, as before */
export function readPrefs(get: (k: string) => string | null, params: URLSearchParams): StoredPrefs {
  const waitParam = params.get('wait');
  const w = waitParam !== null ? Number(waitParam) * 1000 : Number(get('rs.wait') ?? WAIT_MS);
  return {
    yen: get('rs.yen') === '1',
    lend: Number(get('rs.lend') ?? 46),
    exch: Number(get('rs.exch') ?? 5.6),
    offset: Number(params.get('offset') ?? get('rs.offset') ?? 0),
    waitMs: Number.isFinite(w) ? Math.min(WAIT_MS, Math.max(0, Math.round(w))) : WAIT_MS,
    fps: get('rs.ui.fps') === '1',
    speed: cleanSpeed(Number(get('rs.speed'))),
    graphics: cleanGraphics(get(GRAPHICS_KEY)),
  };
}

/** cleans the values the way the old dialog did and stores them; returns what was stored */
export function writePrefs(set: (k: string, v: string) => void, p: StoredPrefs): StoredPrefs {
  const out: StoredPrefs = {
    yen: p.yen,
    lend: Math.max(1, p.lend || 46),
    exch: Math.max(0.1, p.exch || 5.6),
    offset: Number(p.offset) || 0,
    waitMs: p.waitMs,
    fps: p.fps,
    speed: cleanSpeed(p.speed),
    graphics: p.graphics,
  };
  set('rs.yen', out.yen ? '1' : '0');
  set('rs.lend', String(out.lend));
  set('rs.exch', String(out.exch));
  set('rs.offset', String(out.offset));
  set('rs.wait', String(out.waitMs));
  set('rs.ui.fps', out.fps ? '1' : '0');
  set('rs.speed', String(out.speed));
  set(GRAPHICS_KEY, out.graphics);
  return out;
}
