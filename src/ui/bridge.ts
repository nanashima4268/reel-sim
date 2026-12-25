/**
 * The bridge between the game (src/front/slot.ts) and the React UI (src/ui, docs/specs/ui.md).
 * slot.ts publishes plain snapshots of what the player can see; React reads them with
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

/** aim: the reels as large as they fit, for timing the stops */
export type ViewMode = 'focus' | 'aim' | 'full' | 'counter';

/** what the floating readout and the dock show (published by slot.ts after every game) */
export interface PlayView {
  machineName: string;
  /** AT machine: the two hit counters are CZ and AT instead of BIG and REG */
  isAt: boolean;
  /** money shown in yen (収支) instead of medals (差枚) */
  yen: boolean;
  /** medals won (差枚) or yen result (収支), per `yen` */
  money: number;
  games: number;
  /** games since the last hit; null while one is running */
  since: number | null;
  hitA: number;
  hitB: number;
  /**
   * what is running now (BIG, REG, ART), shown in place of 前回から; null in normal play and on
   * machines whose LCD says it. Waiting is not here: the cabinet's WAIT lamp shows that.
   */
  status: { label: string; value: string; unit?: string; gain?: string } | null;
  auto: boolean;
  view: ViewMode;
  /** no game is running: the lever works */
  idle: boolean;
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
 * The data screen. Everything here is what the player saw or counted (docs/specs/ui.md);
 * the machine's setting appears only in AnswerView, after the player asks for it.
 */
export interface DataView {
  /** four numbers that sum up the hits */
  summary: { label: string; value: string }[];
  /** small roles: count and rate (machine #2 adds CZ/AT trials) */
  roles: TableView;
  estimate: {
    note: string;
    /** the hall's distribution (1..6): what one would guess without playing */
    prior: number[];
    /** posterior per setting (1..6) from what the player can see */
    visible: number[];
    /** machine #1: posterior that also uses internal draws (practice only) */
    internal?: number[];
    /** machine #2: extra tables (set continuation, AT end screens) */
    tables: TableView[];
    /** machine #2: posterior per evidence */
    parts: { name: string; post: number[] }[];
  };
  /** hits, newest first */
  history: TableView;
  /** this machine: hall, seed, money */
  meta: { label: string; value: string }[];
  /** 差枚 after every game (the same array slot.ts keeps; read only) */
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
  /** reel speed, 1 = the rule's; a change during a game starts with the next one */
  speed: number;
  /** game interval, ms (4100 = the rule) */
  waitMs: number;
  themeIndex: number;
  /** frames per second in the corner (developer) */
  fps: boolean;
  /** what is picked; the page is drawn with `info.graphics` until it loads again */
  graphics: import('../front/graphics.ts').Graphics;
}

/** fixed facts for the settings screens */
export interface SettingsInfo {
  themes: { id: string; name: string; swatch: [string, string] }[];
  waits: { ms: number; label: string }[];
  /** `no` is the number plate over the machine (台番) */
  machines: { key: string; no: string; name: string; kind: string; trial: boolean }[];
  /** share: per cent of settings 1..6 */
  halls: { key: string; name: string; share: number[] }[];
  /** this machine's conditions: key, fixed setting (0 = hidden), hall */
  current: { machine: string; setting: number; hall: string };
  /** games played on this machine (moving on records it) */
  played: number;
  graphics: import('../front/graphics.ts').Graphics;
}

/** a number of the reel motion the developer can turn */
export interface Knob {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  value: number;
}
export interface TuneView {
  knobs: Knob[];
  /** longest time from press to rest, ms (the rule allows 190) */
  worstMs: number;
  mmPerStep: number;
}

/** what the panel shows; 'none' is play itself. about, calib and tune are reached from settings */
export type Screen = 'none' | 'data' | 'pick' | 'settings' | 'about' | 'calib' | 'tune' | 'records';

/** what the UI can ask the game to do; slot.ts fills these in */
export interface Actions {
  counterPress(key: import('../front/counter-ui.ts').CounterKey): void;
  toggleAuto(): void;
  /** replaces everything saved with an imported file and starts again; false if it did not fit */
  replaceRecords(r: import('./records.ts').Records): boolean;
  /** loads the waiting version between games (src/pwa/update.ts) */
  applyUpdate(): void;
  /** loads the page again with the picked graphics, after the game being played */
  applyGraphics(): void;
  setView(v: ViewMode): void;
  /** pull the lever; `at` is the event's time stamp */
  lever(at: number): void;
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
  /** one knob of the reel motion, or null for the defaults */
  tune(key: string | null, value?: number): void;
  /** the controls over the canvas moved: keep the cabinet clear of them */
  refit(): void;
}

const noop = () => undefined;
export const play = new Store<PlayView>({ machineName: '', isAt: false, yen: false, money: 0, games: 0, since: 0, hitA: 0, hitB: 0, status: null, auto: false, view: 'focus', idle: true, muted: false, level: 6, music: 7, seed: 0 });
export const data = new Store<DataView | null>(null);
export const prefs = new Store<Prefs>({ yen: false, lend: 46, exch: 5.6, offset: 0, speed: 1, waitMs: 4100, themeIndex: 0, fps: false, graphics: 'full' });
export const info = new Store<SettingsInfo>({ themes: [], waits: [], machines: [], halls: [], current: { machine: 'm1', setting: 0, hall: 'even' }, played: 0, graphics: 'full' });
export const screen = new Store<Screen>('none');
/** the browser refused to save: the disk is full, or storage is blocked */
export const saveFailed = new Store(false);
/** the camera's keys are out (src/ui/app/Camera.tsx) */
export const cameraOpen = new Store(false);
export const safariRate = new Store<{ platform: import('./safari-fps.ts').SafariPlatform; fps: number; low: boolean } | null>(null);
export const tune = new Store<TuneView>({ knobs: [], worstMs: 0, mmPerStep: 0 });
export const actions: Actions = {
  counterPress: noop,
  toggleAuto: noop,
  applyUpdate: noop,
  applyGraphics: noop,
  replaceRecords: () => false,
  setView: noop,
  lever: noop,
  setLevel: noop,
  setMusic: noop,
  setMuted: noop,
  setCounterCanvas: noop,
  reveal: () => ({ setting: 0, note: '', rows: [] }),
  newMachine: noop,
  setPrefs: noop,
  pick: noop,
  tune: noop,
  refit: noop,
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
  (focusByKeyboard || e.target.matches('input, select, [data-counter-controls] *'));

/** the cabinet can't be seen (loading, first notice, a page on a phone): the game's keys must not act */
export const covered = () => document.querySelector('#loading, #notice, aside[data-cover]') !== null;
