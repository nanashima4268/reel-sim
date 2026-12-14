/**
 * What the counter's buttons do: page, day and scroll selection, the call lamp with its usage
 * guide, and the automatic return to the main page. Pure state transitions (no DOM, no 3D).
 */
import { type LcdPage, MENU } from './counter-lcd.ts';

export type CounterKey = 'menu' | 'left' | 'right' | 'ok' | 'back' | 'call';
/** keyboard keys that don't collide with play (space/enter/arrows/J K L/1–3/B) */
export const COUNTER_KEYS: Record<string, CounterKey> = { m: 'menu', ',': 'left', '.': 'right', '/': 'ok', n: 'back', c: 'call' };
/** idle time before the screen returns to the main page (real counters do this; 仮値) */
export const IDLE_RETURN_MS = 30000;

export interface UiState {
  page: LcdPage | 'guide';
  /** day shown by main / history (0 = today) */
  day: number;
  scroll: number;
  menuIndex: number;
  /** call lamp blinking */
  call: boolean;
  /** time of the last button press (ms) */
  last: number;
}

export const initialUi = (): UiState => ({ page: 'main', day: 0, scroll: 0, menuIndex: 0, call: false, last: 0 });

/** what the state needs to know about the data to clamp day and scroll */
export interface UiLimits {
  /** number of days with data, today included */
  days: number;
  /** hits on the day being shown */
  hits: number;
}

export function pressKey(s: UiState, key: CounterKey, now: number, lim: UiLimits): UiState {
  const n: UiState = { ...s, last: now };
  if (key === 'call') {
    // pressing call raises the lamp and shows the guide; pressing again clears both
    return n.call ? { ...n, call: false, page: 'main' } : { ...n, call: true, page: 'guide' };
  }
  if (key === 'menu') return { ...n, page: n.page === 'menu' ? 'main' : 'menu' };
  if (key === 'back') return n.page === 'main' ? { ...n, day: 0, scroll: 0 } : { ...n, page: n.page === 'guide' ? 'main' : n.page === 'menu' ? 'main' : 'menu', scroll: 0 };
  const step = key === 'left' ? -1 : key === 'right' ? 1 : 0;
  switch (n.page) {
    case 'menu':
      if (key === 'ok') return { ...n, page: MENU[n.menuIndex].page, scroll: 0 };
      return { ...n, menuIndex: (n.menuIndex + step + MENU.length) % MENU.length };
    case 'main':
      // ◀ goes back in time (1日前, 2日前 …), ▶ toward today; 決定 opens that day's history
      if (key === 'ok') return { ...n, page: 'history', scroll: 0 };
      return { ...n, day: clamp(n.day - step, 0, lim.days - 1) };
    case 'history':
      return { ...n, scroll: clamp(n.scroll + step, 0, Math.max(0, Math.ceil(lim.hits / 6) - 1)) };
    case 'days':
      return { ...n, scroll: clamp(n.scroll + step, 0, Math.max(0, lim.days - 4)) };
    default:
      return n;
  }
}

/** after IDLE_RETURN_MS without input, go back to today's main page (the call lamp stays as it is) */
export function idle(s: UiState, now: number): UiState {
  if (now - s.last < IDLE_RETURN_MS || (s.page === 'main' && s.day === 0) || s.page === 'guide') return s;
  return { ...s, page: 'main', day: 0, scroll: 0 };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
