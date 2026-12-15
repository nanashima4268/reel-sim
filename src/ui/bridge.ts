/**
 * The bridge between the game (src/front/main.ts) and the React UI (src/ui, docs/ui/PLAN.md §5.2).
 * main.ts publishes plain snapshots of what the player can see; React reads them with
 * useSyncExternalStore. Publishing happens when a game or a setting changes, never per frame.
 * Plain TypeScript without JSX, so it stays importable from anywhere.
 */

/** a value with change notification; `set` replaces it and tells the readers */
export class Store<T> {
  private value: T;
  private readonly fns = new Set<() => void>();
  constructor(value: T) {
    this.value = value;
  }
  get = (): T => this.value;
  set(value: T) {
    if (Object.is(value, this.value)) return;
    this.value = value;
    for (const f of this.fns) f();
  }
  update(patch: Partial<T>) {
    this.set({ ...this.value, ...patch });
  }
  subscribe = (fn: () => void) => {
    this.fns.add(fn);
    return () => {
      this.fns.delete(fn);
    };
  };
}

/** the colour scheme attributes the theme tokens follow (src/ui/theme.css) */
export function applyThemeAttributes(skin: string, themeId: string) {
  const el = document.documentElement;
  el.dataset.skin = skin;
  el.dataset.theme = themeId;
}

export type ViewMode = 'focus' | 'full' | 'counter';

/** what the gauge bar and the control bar show (published by main.ts after every game) */
export interface PlayView {
  machineName: string;
  /** AT machine: the two hit counters are CZ and AT instead of BIG and REG */
  isAt: boolean;
  /** money shown in yen (収支) instead of medals (差枚) */
  yen: boolean;
  /** medals won (差枚) or yen result (収支), per `yen` */
  money: number;
  games: number;
  hitA: number;
  hitB: number;
  /** BIG中 / REG中 / ウェイト中 (normal machines); empty otherwise */
  mode: string;
  auto: boolean;
  view: ViewMode;
  muted: boolean;
  level: number;
  music: number;
  seed: number;
}

/** a table as plain strings: header row, then rows */
export interface TableView {
  head: string[];
  rows: string[][];
}

/**
 * The data screen. Everything here is what the player saw or counted (docs/ui/PLAN.md §4);
 * the machine's setting appears only in AnswerView, after the player asks for it.
 */
export interface DataView {
  /** four numbers at the top */
  summary: { label: string; value: string }[];
  /** small roles: count and rate (machine #2 adds CZ/AT trials) */
  roles: TableView;
  estimate: {
    note: string;
    /** posterior per setting (1..6) from what the player can see */
    visible: number[];
    /** machine #1: posterior that also uses internal draws (practice only) */
    internal?: number[];
    /** machine #2: extra tables (set continuation, AT end screens) */
    tables: TableView[];
    /** machine #2: posterior per evidence */
    parts: { name: string; post: number[] }[];
  };
  history: { title: string; items: string[] };
  /** this machine: hall, seed, money */
  meta: { label: string; value: string }[];
  /** 差枚 after every game (the same array main.ts keeps; read only) */
  slump: readonly number[];
}

/** shown after 終了して答え合わせ */
export interface AnswerView {
  setting: number;
  note: string;
  rows: [string, string][];
}

/** the player's preferences; each change is applied and saved at once (same rs.* keys as before) */
export interface Prefs {
  yen: boolean;
  /** medals per 1,000 yen lent, per 100 yen exchanged */
  lend: number;
  exch: number;
  /** input latency correction, ms */
  offset: number;
  /** half-speed reels (this session only, as before) */
  slow: boolean;
  /** game interval, ms (4100 = the rule) */
  waitMs: number;
  themeIndex: number;
  /** frames per second in the corner (developer) */
  fps: boolean;
}

/** fixed facts for the settings screens */
export interface SettingsInfo {
  themes: { id: string; name: string; swatch: [string, string] }[];
  waits: { ms: number; label: string }[];
  machines: { key: string; name: string; kind: string; trial: boolean }[];
  halls: { key: string; name: string; share: string }[];
  /** this machine's conditions: key, fixed setting (0 = hidden), hall */
  current: { machine: string; setting: number; hall: string };
  /** games played on this machine (moving on records it) */
  played: number;
}

/** which dialog of the UI is open */
export type Screen = 'none' | 'pick' | 'settings' | 'about';

/** what the UI can ask the game to do; main.ts fills these in */
export interface Actions {
  counterPress(key: import('../front/counter-ui.ts').CounterKey): void;
  toggleAuto(): void;
  cycleView(): void;
  setLevel(level: number): void;
  setMusic(music: number): void;
  setMuted(muted: boolean): void;
  /** the canvas that mirrors the counter's LCD (null when unmounted) */
  setCounterCanvas(c: HTMLCanvasElement | null): void;
  /** reveals the setting: only called from the answer button */
  reveal(): AnswerView;
  /** ends this machine (records it) and starts a new one with the same conditions */
  newMachine(): void;
  setPrefs(p: Partial<Prefs>): void;
  /** play another machine or the same one with other conditions (reloads the page) */
  pick(machine: string, setting: number, hall: string): void;
  /** temporary until the React screens replace them (docs/ui/PLAN.md §9 U5) */
  openLegacy(screen: 'tune' | 'calib'): void;
}

const noop = () => undefined;
export const play = new Store<PlayView>({ machineName: '', isAt: false, yen: false, money: 0, games: 0, hitA: 0, hitB: 0, mode: '', auto: false, view: 'focus', muted: false, level: 6, music: 7, seed: 0 });
export const data = new Store<DataView | null>(null);
export const prefs = new Store<Prefs>({ yen: false, lend: 46, exch: 5.6, offset: 0, slow: false, waitMs: 4100, themeIndex: 0, fps: false });
export const info = new Store<SettingsInfo>({ themes: [], waits: [], machines: [], halls: [], current: { machine: 'm1', setting: 0, hall: 'even' }, played: 0 });
export const screen = new Store<Screen>('none');
export const safariRate = new Store<{ platform: import('./safari-fps.ts').SafariPlatform; fps: number; low: boolean } | null>(null);
/** the data screen is open (React sets it; main.ts computes DataView only while it is true) */
export const dataOpen = new Store(false);
export const actions: Actions = {
  counterPress: noop,
  toggleAuto: noop,
  cycleView: noop,
  setLevel: noop,
  setMusic: noop,
  setMuted: noop,
  setCounterCanvas: noop,
  reveal: () => ({ setting: 0, note: '', rows: [] }),
  newMachine: noop,
  setPrefs: noop,
  pick: noop,
  openLegacy: noop,
};

/**
 * The key belongs to the HTML control under the keyboard focus, not to the game. Only for keys
 * that work controls, and only for focus moved by keyboard: after a mouse click on オート the
 * button keeps the focus, but Space must still pull the lever.
 */
const CONTROL_KEYS = new Set(['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
/** how the focus got where it is (:focus-visible won't do: browsers turn it on at the next key press) */
let focusByKeyboard = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => void (e.key === 'Tab' && (focusByKeyboard = true)), true);
  window.addEventListener('pointerdown', () => void (focusByKeyboard = false), true);
}
export const uiOwnsKey = (e: KeyboardEvent) =>
  CONTROL_KEYS.has(e.key) &&
  e.target instanceof Element &&
  e.target !== document.body &&
  (focusByKeyboard || e.target.matches('input, [data-counter-controls] *, [data-slot="popover-content"] *'));

/** a modal dialog of the UI is open: the game's keys (Space, J, K, L, B …) must not act */
export const modalOpen = () => document.querySelector('[data-slot="dialog-content"], .modal:not([hidden])') !== null;
