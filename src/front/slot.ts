import { breathe, LIGHT_TEXT, SLOW_MS, step, tell, timed } from './boot.ts';
import { crafted } from './craft.ts';
import { capHeight, leverAngle } from './actuators.ts';
import { bindView, type CameraCommand } from './view-control.ts';
import { safariPlatform, slowSamples } from '../ui/safari-fps.ts';
import { loadIllustrations } from './lcd/end-art.ts';
import * as THREE from 'three';
import { eventProbs, INTERNAL_EVENTS, posterior, VISIBLE_EVENTS } from '../engine/estimate.ts';
import { AtController, type AtEvent } from '../engine/at.ts';
import { ORDERS } from '../engine/control.ts';
import { CompiledMachine, Machine } from '../engine/machine.ts';
import { Rng } from '../engine/rng.ts';
import { loadSession, machineVersion, type SavedSession } from '../engine/save.ts';
import type { MachineSpec } from '../engine/types.ts';
import { M2_SHOW } from '../machines/m2-final.ts';
import { MACHINES as REGISTRY, type MachineEntry, sessionKey, shortName } from '../machines/registry.ts';
import { Director, type LeverShow } from '../engine/show.ts';
import { FoxDirector, type FoxLever, type FoxOutcome } from '../engine/show-m3.ts';
import { emptyTally, estimateAt, tallyGame } from '../engine/estimate-at.ts';
import type { PayTable } from './art.ts';
import { M2_SKIN, RUBY_THEMES } from './art-m2.ts';
import { M3_SKIN } from './art-m3.ts';
import { FoxLcd } from './fox-lcd.ts';
import { ArtController, type ArtEvent } from '../engine/art.ts';
import { emptyArtTally, estimateArt, tallyArt } from '../engine/estimate-art.ts';
import { type LcdFrame, LcdScreen } from './lcd/screen.ts';
import { loadTitleGlyphs } from './lcd/announce.ts';
import { loadRock } from './lcd/mine-light.ts';
import { loadLcdFonts } from './lcd/draw.ts';
import { M1_SKIN } from './art-m1.ts';
import type { Skin } from './skin.ts';
import { HOPPER_START_MS } from './medal-sound.ts';
import { BET_MS, hopperDelay, INSERT_MS, LEND_MS, LEND_START_MS, Sound, PAY_MS } from './audio.ts';
import { Meter } from './meter.ts';
import type { Scene } from './sound-bank.ts';
import { indexToSlot, physicsFor, ReelMotion, slotToIndex, worstStopMs } from './physics.ts';
import { buildCabinet, type View } from './cabinet.ts';
import { buildCounter, MOUNT } from './counter.ts';
import { graphics, SURROUNDINGS } from './graphics.ts';
import { Pace, STEPS } from './pace.ts';
import { closeDay, CounterRecorder, type CounterType, fromHistory, parseStore, type Signals } from './counter-data.ts';
import { CounterPainter, CounterPrinter } from './counter-paint.ts';
import { FoxScreen } from './fox-screen.ts';
import { CARD_MS, NOTE_MS } from './hall-lender.ts';
import { SLIDE_MS } from './lender-chute.ts';
import { madeUpDays, photograph } from './neighbours.ts';
import { HALL_MESSAGE, LCD_H, LCD_W, type LcdModel, loadBackdrop, loadCounterFonts, rateLabel } from './counter-lcd.ts';
import { COUNTER_KEYS, type CounterKey, idle, initialUi, pressKey } from './counter-ui.ts';
import { type LenderKey, type LenderPage, lenderType } from './lender-screen.ts';
import { drawTape } from './symbols.ts';
import { timingDone } from './timing.ts';
import { actions, type AnswerView, applyThemeAttributes, data as dataStore, type DataView, info, covered, play, safariRate, type PlayView, type Prefs, prefs, saveFailed, screen, tune as tuneStore, uiOwnsKey } from '../ui/bridge.ts';
import { clearInsets } from '../ui/layout.ts';
import { asApp, firstMachine, LAST_KEY, nameMachine, watchInstall } from '../ui/install.ts';
import { mountUi } from '../ui/main.tsx';
import { moveTo, switchAtStart, update, watchUpdates } from '../pwa/update.ts';
import { IMPORTED_KEY, type Records, replace } from '../ui/records.ts';
import { readPrefs, writePrefs } from '../ui/prefs-keys.ts';
import { screenKeeper } from '../ui/wake-lock.ts';

/** hall setting distributions (weights for settings 1..6) */
const HALLS: Record<string, { name: string; w: number[] }> = {
  even: { name: '均等', w: [1, 1, 1, 1, 1, 1] },
  low: { name: '低設定中心', w: [55, 22, 10, 6, 4, 3] },
  normal: { name: '標準', w: [38, 24, 15, 10, 7, 6] },
  event: { name: 'イベント日', w: [18, 14, 14, 14, 18, 22] },
};
/** the machines of src/machines/registry.ts, with how each is drawn */
const LOOKS: Record<string, { pays: (s: MachineSpec) => PayTable; skin: Skin }> = {
  m1: {
    skin: M1_SKIN,
    pays: (s) => {
      const p = (id: string) => String(s.roles.find((r) => r.id === id)!.pay);
      return {
        lines: s.lines.length,
        rows: [[['7', '7', '7'], 'BIG BONUS'], [['7', '7', 'BR'], 'REG BONUS'], [['BL', 'BL', 'BL'], p('BL')], [['PL', 'PL', 'PL'], p('PL')], [['SU', 'SU', 'SU'], p('SU')], [['CH', '', ''], p('CH')], [['RP', 'RP', 'RP'], 'REPLAY']],
        note: '3枚掛け・5ライン・スイカがテンパイしてはずれたらボーナス',
      };
    },
  },
  m2: { pays: (s) => m2FormPays(s), skin: M2_SKIN },
  m3: { pays: (s) => m3Pays(s), skin: M3_SKIN },
  '2a': { pays: (s) => m2Pays(s), skin: M2_SKIN },
  '2b': { pays: (s) => m2Pays(s), skin: M2_SKIN },
};
const MACHINES: Record<string, MachineEntry & (typeof LOOKS)[string]> = Object.fromEntries(Object.entries(REGISTRY).map(([k, m]) => [k, { ...m, ...LOOKS[k] }]));
function m3Pays(s: MachineSpec): PayTable {
  const p = (id: string) => String(s.roles.find((r) => r.id === id)!.pay);
  return {
    lines: s.lines.length,
    rows: [[['7', '7', '7'], 'BIG BONUS'], [['7', '7', 'BR'], 'REG BONUS'], [['BL', 'BL', 'BL'], `${p('BL')} 押し順`], [['BL', 'BL', 'RP'], p('MISS')], [['SU', 'SU', 'SU'], p('SU')], [['SU', 'BL', 'SU'], p('ONE')], [['CH', '', ''], p('CH')], [['RP', 'RP', 'RP'], 'REPLAY'], [['RP', 'RP', 'BL'], 'REPLAY']],
    note: '3枚掛け・中段と斜めの3ライン・ART中はナビに従う',
  };
}
function m2FormPays(s: MachineSpec): PayTable {
  const role = (id: string) => s.roles.find((r) => r.id === id)!;
  const p = (id: string) => String(role(id).pay);
  return {
    lines: s.lines.length,
    rows: [[['BL', 'BL', 'BL'], `${p('BL')} 押し順`], [['SU', 'SU', 'SU'], p('SU')], [['CH', '', ''], p('CH')], [['RP', 'RP', 'BR'], p('CE1')], [role('MISS').pattern.map((x) => x ?? ''), p('MISS')], [['RP', 'RP', 'RP'], 'REPLAY']],
    note: '3枚掛け・5ライン・ナビに従う・ナビなしは左から',
  };
}
function m2Pays(s: MachineSpec): PayTable {
  const p = (id: string) => String(s.roles.find((r) => r.id === id)!.pay);
  return {
    lines: s.lines.length,
    rows: [[['BL', 'BL', 'BL'], `${p('BL')} 押し順`], [['SU', 'SU', 'SU'], p('SU')], [['CH', '', 'CH'], p('SCH')], [['CH', '', ''], p('CH')], [s.roles.find((r) => r.id === 'ONE')!.pattern.map((x) => x ?? ''), p('ONE')], [['RP', 'RP', 'RP'], 'REPLAY']],
    note: s.at?.leftFirst ? '3枚掛け・中段1ライン・ナビに従う・ナビなしは左から' : '3枚掛け・中段1ライン・押し順ベルはナビに従う',
  };
}
const WAIT_MS = 4100; // minimum game interval (interpretation standard)
// Debug: shorter wait. ?wait=<seconds> or the settings menu (saved per browser).
const WAIT_CHOICES = [4100, 2000, 1000, 500, 0];
/** auto play: from the word that an AT is over to the next lever; its end screen follows the word after about 1.3 s */
const AUTO_END_MS = 4300;
const LAMP_AT_LEVER = 0.25; // share of bonuses announced at lever time (rest: after the 3rd stop), docs/research/machines.md

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** set once the page is about to be replaced: what it would still save belongs to the past */
let frozen = false;
const store = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    if (frozen) return;
    try {
      localStorage.setItem(k, v);
      if (saveFailed.get()) saveFailed.set(false);
    } catch {
      saveFailed.set(true); // play goes on; the records page says so
    }
  },
};

/** the first notice, while it is still being read (main.ts closes it; index.html removes it if it was read before) */
const notice = document.getElementById('notice');
const loadingScreen = $('loading').cloneNode(true) as HTMLElement;
loadingScreen.querySelector('#timing')?.remove();
const machineKey = firstMachine(new URLSearchParams(location.search), store.get(LAST_KEY), (k) => Object.hasOwn(MACHINES, k));
const SESSION_KEY = sessionKey(machineKey);
watchInstall();

/** the hidden setting (0-based) of a machine, from its seed and the hall's distribution */
function drawSetting(seed: number, hall: string, rng = new Rng(seed ^ 0x5a5a5a5a)): number {
  const w = (HALLS[hall] ?? HALLS.even).w;
  let u = (rng.next() / 4294967296) * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 6; i++) if ((u -= w[i]) < 0) return i;
  return 5;
}

interface HistoryEntry {
  at: string;
  machine: string;
  games: number;
  setting: number;
  hidden: boolean;
  hall: string;
  bb?: number;
  rb?: number;
  ats?: number;
  diff?: number;
}
function addHistory(e: HistoryEntry) {
  try {
    const h = JSON.parse(store.get('rs.history') ?? '[]');
    h.unshift(e);
    store.set('rs.history', JSON.stringify(h.slice(0, 50)));
  } catch {
    /* ignore */
  }
}

/** a save made with other numbers cannot be replayed: its totals go to the history and the counter's past days */
function retire(s: SavedSession) {
  store.set(SESSION_KEY, '');
  const games = s.sum?.games ?? Math.floor(s.log.length / 6);
  if (!games) return;
  const hidden = !(s.set >= 1 && s.set <= 6);
  const e: HistoryEntry = { at: new Date().toLocaleString(), machine: machineKey, games, setting: hidden ? drawSetting(s.seed, s.hall) + 1 : s.set, hidden, hall: s.hall, ...(s.sum && { bb: s.sum.bb, rb: s.sum.rb, ats: s.sum.ats, diff: s.sum.diff }) };
  const key = `rs.counter.${machineKey}`;
  // without totals (v1) the day's medals are unknown, so the counter does not get a day for it
  if (s.sum) store.set(key, JSON.stringify(closeDay(parseStore(store.get(key)), fromHistory([e], machineKey)[0])));
  addHistory(e);
}

/** tells once that the machine was replaced (same look and key handling as the first notice) */
function tellRetired(s: SavedSession) {
  if (!s.log || document.getElementById('notice')) return;
  const box = document.createElement('div');
  box.id = 'notice';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'retired-title');
  const sum = s.sum ? `${s.sum.games}G・差枚 ${s.sum.diff > 0 ? '+' : ''}${s.sum.diff}枚` : `${Math.floor(s.log.length / 6)}G`;
  const body = document.createElement('div');
  const h = Object.assign(document.createElement('h2'), { id: 'retired-title', textContent: '台の仕様が変わりました' });
  const p1 = Object.assign(document.createElement('p'), { textContent: '前回の続きは再開できないため、新しい台で始めます。' });
  const p2 = Object.assign(document.createElement('p'), { textContent: `前回の結果（${sum}）は履歴に残しました。` });
  const ok = Object.assign(document.createElement('button'), { type: 'button', textContent: '新しい台を打つ' });
  ok.addEventListener('click', () => box.remove());
  body.append(h, p1, p2, ok);
  box.append(body);
  document.body.append(box);
  ok.focus();
}

/** index.html: gives a loading screen the look of a machine */
declare function loadLook(box: HTMLElement, machine: string): void;
/** another machine is on its way: its loading screen appears at once and goes on in the next page */
function showLeaving(url = location.href) {
  const box = loadingScreen.cloneNode(true) as HTMLElement;
  box.className = 'over';
  loadLook(box, firstMachine(new URL(url).searchParams, store.get(LAST_KEY), (k) => Object.hasOwn(MACHINES, k)));
  box.querySelector<HTMLElement>('i')!.style.transform = ''; // the copy tells how far this page was
  box.querySelector('.what')!.textContent = 'データ読み込み中';
  box.querySelector('.note')!.textContent = '';
  document.body.append(box);
}

// gone back to from the next page: this one had already stopped
window.addEventListener('pageshow', (e) => e.persisted && frozen && location.reload());

/** a slot machine's page, from an empty canvas to play (called by main.ts) */
export async function main() {
  if (await switchAtStart(() => tell(0, '新しいバージョンに更新中'))) return new Promise<void>(() => undefined); // loading again, in the new version
  timed('files');
  const params = new URLSearchParams(location.search);
  const spec = MACHINES[machineKey].spec();
  const skin = MACHINES[machineKey].skin;
  const version = machineVersion(machineKey, spec, MACHINES[machineKey].show ?? MACHINES[machineKey].foxShow);
  // a saved session continues unless the URL names a seed or the machine's numbers have changed since
  const loaded = params.has('seed') ? ({ state: 'none' } as const) : loadSession(store.get(SESSION_KEY), machineKey, version);
  const saved: SavedSession | null = loaded.state === 'ok' ? loaded.save : null;
  const outdated = loaded.state === 'outdated' ? loaded.save : null;
  if (outdated) retire(outdated);
  const seed = saved ? saved.seed : Number(params.get('seed') ?? crypto.getRandomValues(new Uint32Array(1))[0]);
  const welcome = document.getElementById('welcome-title');
  if (welcome) welcome.textContent = MACHINES[machineKey].name;
  // files that are read later on: on their way while the cabinet is built
  const trayCode = skin.layout === 'lcd' ? null : import('./medals.ts');
  trayCode?.catch(() => undefined); // told where it is awaited
  const lcdPictures = skin.layout === 'lcd' ? Promise.all([loadLcdFonts(), loadTitleGlyphs(), loadIllustrations(), loadRock()]) : null;
  const cm = new CompiledMachine(spec);
  const isAt = spec.at !== undefined;
  const fixedSetting = saved ? saved.set : Number(params.get('set') ?? outdated?.set ?? 0);
  const hall = saved?.hall ?? params.get('hall') ?? outdated?.hall ?? store.get('rs.hall') ?? 'even';
  const hallW = (HALLS[hall] ?? HALLS.even).w;
  const hallSum = hallW.reduce((a, b) => a + b, 0);
  const hallPrior = hallW.map((x) => x / hallSum);
  const setupRng = new Rng(seed ^ 0x5a5a5a5a);
  const drawn = drawSetting(seed, hall, setupRng);
  const setting = fixedSetting >= 1 && fixedSetting <= 6 ? fixedSetting - 1 : drawn;
  const hidden = !(fixedSetting >= 1 && fixedSetting <= 6);
  const machine = new Machine(cm, setting, new Rng(seed));
  const at = isAt ? new AtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0)) : null;
  const art = spec.art ? new ArtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0)) : null;
  const artTally = emptyArtTally(spec);
  const show = MACHINES[machineKey].show ?? M2_SHOW;
  const dir = isAt ? new Director(show, setting, (seed ^ 0x0f0f0f0f) >>> 0) : null;
  const foxShow = MACHINES[machineKey].foxShow;
  const foxDir = art && foxShow ? new FoxDirector(foxShow, (seed ^ 0x0f0f0f0f) >>> 0) : null;
  const tally = emptyTally();
  const tagOf = spec.lottery.map((e) => e.tag);
  document.body.dataset.skin = skin.id;
  // Canvas textures are rasterized once. Wait for the selected face before painting.
  const typeReady = Promise.allSettled([
    document.fonts.load(skin.layout === 'lcd' ? '32px Shaft' : '32px Flight'),
    ...(skin.layout === 'crown' ? [document.fonts.load('32px Soar')] : []),
    ...(skin.layout === 'shrine' ? [document.fonts.load('32px Matsuri', '狐'), document.fonts.load('32px Omatsuri', '大')] : []),
    document.fonts.load('700 24px Gauge'),
    document.fonts.load('16px PanelUI'),
    lenderType(),
  ]);
  const lcdOn = skin.layout === 'lcd';
  /** what the LCD shows besides the stage (set by the game flow, drawn every frame) */
  let leverShow: LeverShow | null = null;
  const lcdState = { end: null as LcdFrame['end'] };
  const endScreens: string[] = [];
  /** navigation for the game in progress: press number (1..3) per reel, or null */
  let navNow: number[] | null = null;
  /** index into ORDERS of the navigated order (-1 = none) */
  let navOrder = -1;
  const atLog: { kind: string; at: number; games: number; net: number }[] = [];
  let atRun: { kind: string; at: number; games: number; net: number } | null = null;
  let sinceAt = 0;
  /** games outside CZ/AT (前兆 included): what AT first hits are counted over, as in atStats */
  let atNormalGames = 0;
  let czCount = 0;
  let toast = '';
  let toastUntil = 0;
  /** lamp timing is a pure function of the game number, so replaying a saved session reproduces it */
  const lampAtLever = (g: number) => new Rng((seed ^ Math.imul(g + 1, 0x9e3779b1)) >>> 0).next() / 4294967296 < LAMP_AT_LEVER;

  // the counter's fonts, the picture on its LCD and its drawing thread load while the cabinet is built
  // (here as well: the neighbours' counters are drawn on this thread)
  const hallView = new URL(`./panels/hall-view-${skin.id === 'm3' ? 3 : lcdOn ? 2 : 1}.webp`, location.href).href;
  const counterFonts = Promise.all([loadCounterFonts('./fonts/'), loadBackdrop(hallView)].map((p) => p.catch(() => undefined)));
  const printer = new CounterPrinter((what, pixels) => {
    ctr.print(what, pixels);
    if (what === 'lcd') counterCopy?.getContext('2d')!.putImageData(new ImageData(pixels, LCD_W, LCD_H), 0, 0);
  });
  const printerReady = printer.open(new URL('./fonts/', location.href).href, hallView);
  const tapes = await Promise.all(spec.reels.map((s) => drawTape(s, skin.symbols, ...(skin.cell ?? []))));
  const canvas = $<HTMLCanvasElement>('view');
  await typeReady;
  await step(0.05, '台と店内を組み立て中');
  const THEME_KEY = skin.id === 'm1' ? 'rs.theme' : `rs.theme.${skin.id}`;
  let themeIndex = Number(store.get(THEME_KEY) ?? 0) % skin.themes.length;
  applyThemeAttributes(skin.id, skin.themes[themeIndex].id);
  timed('cabinet');
  const cab = await buildCabinet(canvas, tapes, spec.reels[0].length, MACHINES[machineKey].pays(spec), skin, themeIndex);
  await step(0.25);
  timed('parts');
  const sound = new Sound(store);
  sound.machine = skin.id === 'm3' ? 3 : lcdOn ? 2 : 1;
  const tray = trayCode ? await (await trayCode).createTray(cab.scene, cab.chassis.bottom, { deck: cab.chassis.panels.lower[1] - 22, reach: 95, width: 472 }, { impact: (hit) => sound.impact(hit), touch: (id) => sound.touch(id), scoop: (n) => restoring || sound.scoop(n) }) : null;
  await lcdPictures;
  const foxLcd = cab.mask ? new FoxLcd(cab, () => sound.fox('board')) : null;
  await foxLcd?.picture.load();
  foxLcd?.picture.ask(cab.shaders);
  const lcd = lcdOn ? new LcdScreen(RUBY_THEMES[themeIndex]) : null;
  if (lcd) {
    cab.lcd!.setTexture(lcd.target.texture);
    lcd.ask(cab.shaders);
    // the LCD's cues (docs/specs/presentation.md) → sounds (docs/specs/sound.md)
    lcd.onCue = (c) => {
      cab.lights.lcd(c, performance.now());
      if (c.cue === 'lever') sound.fx(c.fx);
      else if (c.cue === 'pick') sound.fx(`pick${c.tier}`);
      else if (c.cue === 'nav') sound.nav();
      else if (c.cue === 'flash') sound.flash();
      else if (c.cue === 'hold') sound.hold(c.ms);
      else if (c.cue === 'ore') sound.ore(c.color);
      else if (c.cue === 'notice') sound.leverShow({ fx: 'none', notice: c.tier });
      else if (c.cue === 'judgeColor') sound.leverShow({ fx: 'none', judgeTier: c.tier });
      else if (c.cue === 'stage' && (c.stage === 'pre' || c.stage === 'deep' || c.stage === 'deep2' || c.stage === 'shot')) sound.rumble();
      else if (c.cue === 'result') {
        if (c.kind === 'preFail' || c.kind === 'czFail') sound.fail();
        else if (c.kind === 'preWin') c.target === 'cz' ? sound.czStart() : sound.atStart(c.target === 'ceiling');
        else if (c.kind === 'czWin') sound.win();
        else if (c.kind === 'add') sound.add(c.games ?? 0);
        else if (c.kind === 'cont') sound.cont();
        else if (c.kind === 'preGoOn') sound.goOn();
        else if (c.kind === 'limit') sound.limit();
        else if (c.kind === 'end') sound.atEnd();
      }
    };
  }

  // --- data counter on the cabinet top (docs/specs/counter.md). It only sees the machine's
  // external signals (IN, OUT, bonus / AT active), never the setting or internal state.
  await counterFonts;
  const ctr = buildCounter();
  cab.scene.add(ctr.group);
  cab.ask(ctr.group);
  await tray?.prepare(() => cab.ask());
  await cab.room.lender.prepare(() => cab.ask());
  await printerReady;
  const CTR_KEY = `rs.counter.${machineKey}`;
  /** wall-clock times of today's hits; a restored session replays the games but not the clock */
  const CTR_TIMES = `${SESSION_KEY}.times`;
  let ctrStore = parseStore(store.get(CTR_KEY));
  if (!ctrStore.days.length) {
    try {
      ctrStore = { ...ctrStore, days: fromHistory(JSON.parse(store.get('rs.history') ?? '[]'), machineKey) };
    } catch {
      /* no history */
    }
  }
  const ctrRec = new CounterRecorder(Date.now());
  const ctrTimes: number[] = (() => {
    try {
      return saved ? JSON.parse(store.get(CTR_TIMES) ?? '[]') : [];
    } catch {
      return [];
    }
  })();
  if (!saved) store.set(CTR_TIMES, '[]');
  let ui = initialUi();
  /** only the aiming view is remembered: the others are for looking around */
  let viewMode: View = store.get('rs.ui.view') === 'aim' ? 'aim' : 'focus';
  let ctrDirty = true;
  let ctrFaceAt = -1e9;
  let ctrLcdAt = -1e9;
  /** the LCD's data changed and is not drawn yet */
  let lcdDue = true;
  /** bumped whenever the counter's data or page change (the LCD caches its static screen) */
  let ctrRev = 0;
  const ctrName = MACHINES[machineKey].name.replace(/^\d号機\s*/, '');
  const machineNo = (key: string) => (key === 'm1' ? '127' : key === 'm3' ? '315' : '238');
  const ctrNumber = machineNo(machineKey);
  const ctrType: CounterType = isAt ? 'at' : art ? 'art' : 'normal';
  const ctrDays = () => [ctrRec.today, ...ctrStore.days];
  // the full view grows upward to include the counter; the counter view frames its face
  // the counter stands on the cabinet's top edge
  const ctrLift = cab.chassis.top - MOUNT.y;
  ctr.group.position.y += ctrLift;
  const [fullTop, fullBottom] = [ctr.top + ctrLift + 25, cab.chassis.bottom - 69];
  cab.setFrame('full', [500, fullTop - fullBottom, (fullTop + fullBottom) / 2]);
  cab.setFrame('counter', [560, 300, ctr.center.y + ctrLift]);
  const ctrModel = (now: number): LcdModel => ({
    type: ctrType,
    name: ctrName,
    rate: rateLabel(money.lend),
    days: ctrDays(),
    best: ctrStore.best,
    live: ctrRec.live,
    page: ui.page,
    day: ui.day,
    scroll: ui.scroll,
    menuIndex: ui.menuIndex,
    message: HALL_MESSAGE,
    now,
  });
  const counterPress = (key: CounterKey) => {
    const now = performance.now();
    const days = ctrDays();
    ui = pressKey(ui, key, now, { days: days.length, hits: days[ui.day]?.hits.length ?? 0 });
    ctr.press(key, now);
    ctrDirty = true;
  };
  const ctrFrame = (t: number) => {
    const before = ui;
    ui = idle(ui, t);
    if (ui !== before) ctrDirty = true;
    if (ctrDirty) {
      ctrRev++;
      lcdDue = true;
    }
    const live = ctrRec.live?.kind ?? null;
    if (ctrDirty || (live && t - ctrFaceAt > 50)) {
      const d = ctrDays();
      printer.face({ type: ctrType, days: [d[0], d[1], d[2]], live, number: ctrNumber, now: t });
      ctrFaceAt = t;
    }
    const mirror = screen.get() === 'data' ? counterCopy : null;
    if ((viewMode === 'full' || viewMode === 'counter' || cab.control.y > 0 || cab.control.zoom < 1 || mirror) && (lcdDue || t - ctrLcdAt > 33)) {
      if (printer.lcd(() => ctrModel(t), ctrRev, t)) {
        ctrLcdAt = t;
        lcdDue = false;
      }
    }
    ctrDirty = false;
    ctr.tick(t, { kind: live, call: ui.call });
  };

  sound.onChange = ({ level, music, muted }) => play.update({ level, music, muted });
  /** the music follows what the player can see: the bonus (1号機), the LCD stage, CZ and AT (2号機) */
  const musicScene = (): Scene => {
    // machine #3: the music follows the stage its screen shows (a new track waits for the pause and the result's sound)
    if (foxDir) return machine.mode === 'BB' ? 'm3big' : machine.mode === 'RB' ? 'm3reg' : foxDir.stage.kind === 'pre' ? 'm3pre' : foxDir.stage.kind === 'prep' || foxDir.stage.kind === 'art' ? 'm3art' : 'm3normal';
    if (!isAt) return machine.mode === 'BB' ? 'big' : machine.mode === 'RB' ? 'reg' : art?.state === 'art' ? 'at' : null;
    if (at!.state === 'at') return 'at';
    if (at!.state === 'cz') return 'cz';
    return dir!.stage.kind === 'pre' ? 'pre' : 'normal';
  };
  if (params.get('soundlog')) {
    const soundLog: { t: number; cue: string }[] = [];
    (window as unknown as { __soundLog?: unknown }).__soundLog = soundLog;
    sound.trace = (cue, t) => soundLog.push({ t, cue });
  }
  const n = spec.reels[0].length;
  const base = physicsFor(n);
  const physics = { ...base };
  try {
    Object.assign(physics, JSON.parse(store.get('rs.physics') ?? '{}'), { stepsPerRev: base.stepsPerRev, symbols: n });
    physics.decelSteps = Math.min(physics.decelSteps, base.decelSteps); // tuned on another machine: more would pass 190 ms
  } catch {
    /* defaults */
  }
  physics.practiceSpeed = 1;
  const motions = [0, 1, 2].map(() => new ReelMotion(physics, setupRng.int(n)));

  let medals = 0;
  let credit = 0;
  let lent = 0;
  let invest = 0;
  /** games played at each press of the lending unit, saved with the presses */
  const lends: number[] = [];
  /**
   * The unit itself: when its medals begin to run and how many, when a note and when the card moved, and the yen in
   * it. Those are not lost money: they count as spent when medals are lent for them, and are given back by 返却.
   */
  const lending = { at: -Infinity, n: 0, note: -Infinity, card: -Infinity, yen: 0, touched: null as LenderKey | null, touch: -Infinity, page: 'home' as LenderPage, light: 1, loans: [] as number[] };
  const stored = readPrefs(store.get, params);
  const money = {
    yen: stored.yen,
    lend: stored.lend,
    exch: stored.exch,
  };
  // statistics
  const st = {
    normal: 0,
    sinceBonus: 0,
    hist: [] as { type: 'BIG' | 'REG'; at: number; cherry: boolean }[],
    vis: { PL: 0, CH: 0, SU: 0, BL: 0, RP: 0, CHRB: 0, CHBB: 0 },
    internal: Object.fromEntries(INTERNAL_EVENTS.map((e) => [e.id, 0])) as Record<string, number>,
    slump: [0] as number[],
  };
  let cherryWithNewBonus = false;
  // the setting estimate is written for machine #1's roles
  const visP = isAt || art ? [] : eventProbs(spec, VISIBLE_EVENTS);
  const intP = isAt || art ? [] : eventProbs(spec, INTERNAL_EVENTS);
  const entryMasks = spec.lottery.map((e) => ({ mask: cm.reels.mask(e.roles), roles: e.roles }));
  const roleBit = (id: string) => (cm.reels.roleIndex.has(id) ? cm.reels.mask([id]) : 0);
  let gamesPlayed = 0;
  let bbCount = 0;
  let rbCount = 0;
  let lastStart = -Infinity;
  let waitMs = stored.waitMs;
  type State = 'idle' | 'waiting' | 'spinning' | 'settling';
  let state: State = 'idle';
  let betPlaced = 0;
  // what the 7-segment displays and BET lamps show: they count medal by medal (docs/specs/cabinet.md)
  const shownCredit = new Meter(), shownPay = new Meter(), shownBet = new Meter(), shownTray = new Meter();
  let payShown = 0;
  let replayGame = false;
  let lampOn = false;
  let lampAfterStop = false;
  /** all reels are at rest and the lamp only waits for the third stop button to be let go (docs/research/show-timing.md) */
  let lampDue = false;
  /** machine #3: ART has been announced on screen (the engine knows it earlier, by the pause before the result) */
  let artShown = false;
  /** machine #3: the presentation of the game in progress, shown when its reels start */
  let foxLever: FoxLever | null = null;
  /** machines #2 and #3: results waiting for the end of their pause (live play only; the next game's reels run them at once) */
  const later: { at: number; run: () => void }[] = [];
  const runLater = (now: number) => {
    for (let i = 0; i < later.length; ) {
      if (later[i].at <= now) later.splice(i, 1)[0].run();
      else i++;
    }
  };
  const stopped = [false, false, false];
  let stopsDone = 0;
  let leverKick = -1e9;
  let curNewBonus = 0;
  let pendingCherry = false;
  let log: string[] = [];
  let curPresses = '';
  let restoring = false;
  let offset = stored.offset;
  /**
   * The stop buttons, BET and the lever as the player holds them (docs/specs/cabinet.md): when each went down, how long
   * it was held (Infinity while still held) and what holds it (a key or a pointer; none for auto play and the UI lever,
   * which are let go at once).
   */
  type Part = 0 | 1 | 2 | 'bet' | 'cash' | 'lever';
  const parts = new Map<Part, { at: number; held: number; by?: string }>();
  const grab = (part: Part, t: number, by?: string) => parts.set(part, { at: t, held: by ? Infinity : part === 'lever' ? 54 : 64, by });
  const letGo = (by: string, t: number) => {
    for (const [part, p] of parts) {
      if (p.by !== by || p.held !== Infinity) continue;
      p.held = Math.max(0, t - p.at);
      if (part !== 'lever') sound.release(typeof part === 'number' ? part : 1);
    }
  };
  /** a stop button other than `i` is held down: the machine takes no other stop meanwhile */
  const holding = (i: number) => ([0, 1, 2] as const).some((j) => j !== i && parts.get(j)?.held === Infinity);

  const diff = () => medals + credit - lent;
  const yenResult = () => Math.round(((medals + credit) / money.exch) * 100 - invest);
  /** what the gauge bar says about hits, as told so far: it stands still while a result waits for its pause (`later`) */
  let told: Pick<PlayView, 'since' | 'status' | 'hitA' | 'hitB'> = { since: 0, status: null, hitA: 0, hitB: 0 };
  // the gauge bar (src/ui/app/Hud.tsx) reads this snapshot; published only when a game changes
  const hud = () => {
    if (!later.length) told = { since: isAt || art ? (atRun || (art && machine.mode !== 'normal') ? null : sinceAt) : machine.mode === 'normal' ? st.sinceBonus : null, status: lcdOn || isAt ? null : machine.mode !== 'normal' ? { label: 'ボーナス', value: machine.mode === 'BB' ? 'BIG中' : 'REG中' } : artStatus(), hitA: isAt ? czCount : bbCount, hitB: isAt ? atLog.length + (atRun ? 1 : 0) : rbCount };
    if (info.get().played !== gamesPlayed) info.update({ played: gamesPlayed });
    play.update({
      idle: state === 'idle',
      yen: money.yen,
      money: money.yen ? yenResult() : diff(),
      games: gamesPlayed,
      ...told,
    });
    // credit changed without a count (lending, restoring): show it at once
    if (shownCredit.target !== credit) shownCredit.jump(credit);
    cab.games.set(String(gamesPlayed));
  };

  /** ART as announced; a win still in its 前兆 reads as normal play */
  const artStatus = () =>
    !art || art.state === 'normal' || art.state === 'pre'
      ? null
      : art.state === 'prep'
        ? { label: 'ART準備中', value: String(art.left), unit: 'G' }
        : { label: 'ART残り', value: String(art.left), unit: 'G', gain: signed(atRun?.net ?? 0) };
  const artText = () =>
    !art || art.state === 'normal' || art.state === 'pre' ? '' : art.state === 'prep' ? `ART準備中 ${art.left}G` : `ART 残り${art.left}G ${signed(atRun?.net ?? 0)}枚`;
  const atText = () => {
    if (!at) return '';
    if (machine.mode !== 'normal') return 'ゼロボーナス中';
    if (at.state === 'cz') return `CZ 残り${at.czLeft}G`;
    if (at.state === 'at') return at.gapLeft > 0 ? `AT ${at.set}セット目 準備中 残り${at.gapLeft}G` : `AT ${at.set}セット目 残り${at.setLeft}G 獲得${atRun ? (atRun.net > 0 ? '+' : '') + atRun.net : 0}`;
    return `通常 ${sinceAt}G`;
  };
  const showNav = () => {
    const el = $('nav');
    // machine #2 shows it on the screen, right above the reels in every view
    if (!navNow || lcdOn) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    // each number sits just above its reel window (projected from the cabinet's millimetre layout)
    const rect = canvas.getBoundingClientRect();
    const v = new THREE.Vector3();
    const px = (x: number, y: number) => {
      v.set(x, y, 0).project(cab.camera);
      return [rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height];
    };
    const [l] = px(-cab.chassis.windowW / 2, 61);
    const [r] = px(cab.chassis.windowW / 2, 61);
    const size = Math.round(Math.min(64, (r - l) * 0.75, Math.max(28, px(0, 61)[1] - 8)));
    el.querySelectorAll('b').forEach((b, i) => {
      const [x, y] = px((i - 1) * cab.chassis.pitch, 61);
      Object.assign(b.style, { left: `${x}px`, top: `${y - 4}px`, width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.62)}px` });
      b.textContent = String(navNow![i]);
      b.classList.toggle('done', stopped[i]);
    });
  };
  /** machine #3: what the presentation lottery shows after the third stop (docs/specs/presentation-m3.md) */
  const foxOutcomes = (outs: FoxOutcome[]) => {
    for (const o of outs) {
      // the LCD says it; the lamp, the windows, lights and sounds follow when the pause ends
      const tell = (then: () => void) => {
        if (restoring) return then();
        later.push({ at: performance.now() + ('hold' in o ? o.hold : 0), run: then });
      };
      if (!restoring) {
        const now = performance.now();
        foxLcd?.outcome(now, o, o.kind === 'end' ? { sets: o.sets, games: o.games, net: atLog[0]?.net ?? 0 } : undefined);
        // the pause the screen shows: the music drops out and the side lights change colour, whatever comes after it
        // (docs/research/sound-m3-show.md). A quiet end of a 前兆 and a bonus already told at the lever show none.
        if ('hold' in o && o.hold > 0 && !(o.kind === 'preFail' && o.quiet) && !(o.kind === 'bonus' && o.at === 'lever')) {
          sound.hold(o.hold);
          cab.lights.hold(now, o.hold);
        }
      }
      if (o.kind === 'preWin' && o.target === 'art') tell(() => ((artShown = true), restoring || (sound.fox('win'), cab.lights.play('rush', performance.now()))));
      else if (o.kind === 'artWin') tell(() => ((artShown = true), restoring || (sound.fox('win'), cab.lights.play('rush', performance.now()))));
      else if ((o.kind === 'preWin' && o.target === 'bonus') || (o.kind === 'bonus' && o.at === 'stop')) tell(() => setLamp(true));
      else if (o.kind === 'preFail' && !o.quiet) tell(() => restoring || sound.fox('fail'));
      else if (o.kind === 'preGoOn') tell(() => restoring || sound.fox('goon'));
      else if (o.kind === 'add') restoring || sound.fox(o.tier >= 5 ? 'addbig' : 'add');
      else if (o.kind === 'cont') tell(() => restoring || (sound.fox('cont'), cab.lights.play('cont', performance.now())));
      else if (o.kind === 'end') tell(() => ((artShown = false), restoring || (sound.fox('end'), cab.lights.play('finish', performance.now()))));
    }
  };
  const onArtEvents = (evs: ArtEvent[], res: { pay: number; bet: number }) => {
    if (atRun) {
      atRun.games++;
      atRun.net += res.pay - res.bet;
    }
    for (const e of evs) {
      if (!restoring) {
        const now = performance.now();
        // 当選・継続・終了 are told by the presentation (foxOutcomes), after its pause
        if (e.type === 'artStart') cab.lights.play('rush', now);
        else if (e.type === 'add') cab.lights.play('add', now);
      }
      if (e.type === 'artReveal') {
        atRun = { kind: 'art', at: sinceAt, games: 0, net: 0 };
        sinceAt = 0;
      } else if (e.type === 'artStart') {
        toast = e.resumed ? 'ART再開' : 'ARTスタート';
        if (!restoring) foxDir ? sound.fox('start') : sound.atStart();
      } else if (e.type === 'add') {
        if (!foxLcd) toast = `上乗せ +${e.games}G`; // machine #3 shows it on its LCD
        if (!restoring && !foxDir) sound.add(e.games); // machine #3: foxOutcomes
      } else if (e.type === 'artEnd') {
        if (atRun) atLog.unshift(atRun);
        atRun = null;
      }
    }
    if (toast && !restoring) toastUntil = performance.now() + 2200;
  };
  const onAtEvents = (evs: AtEvent[], res: { pay: number; bet: number }) => {
    if (!at) return;
    if (atRun) {
      atRun.games++;
      atRun.net += res.pay - res.bet;
    }
    for (const e of evs) {
      if (e.type === 'czStart') {
        czCount++;
        toast = 'チャンスゾーン突入';
      } else if (e.type === 'czEnd' && !e.success) toast = 'CZ 失敗';
      else if (e.type === 'atStart') {
        toast = e.reason === 'ceiling' ? '天井到達　AT突入' : e.reason === 'direct' ? 'AT直撃' : 'AT突入';
        atRun = { kind: e.reason, at: sinceAt, games: 0, net: 0 };
        sinceAt = 0;
      } else if (e.type === 'add') toast = `上乗せ +${e.games}G`;
      else if (e.type === 'setStart' && e.set > 1) toast = `${e.set}セット目`;
      else if (e.type === 'zoneEnd') {
        if (e.reason === 'limit') toast = '有利区間 上限到達（2,400枚）';
        else if (atRun) toast = `AT終了　${atRun.net > 0 ? '+' : ''}${atRun.net}枚`;
        if (atRun) atLog.unshift(atRun);
        atRun = null;
      }
    }
    if ((at.state === 'normal' || at.state === 'pre') && machine.mode === 'normal' && !evs.some((e) => e.type === 'zoneEnd')) sinceAt++;
    if (lcdOn) {
      // the LCD shows these instead of toasts
      toast = '';
    } else if (toast && !restoring) toastUntil = performance.now() + 2200;
  };


  /** when the last medal of a press of the lending unit is out */
  const lendEnd = () => lending.at + lending.n * LEND_MS;
  /**
   * The unit beside the machine: 1,000 yen of medals, over its spout into the tray (machine #2: to the medals held).
   * Money and medals change at once, as with payouts; only what is shown takes its time.
   */
  const lend = (games: number) => {
    lends.push(games);
    medals += money.lend;
    lent += money.lend;
    lending.loans.push(money.lend);
    invest += 1000;
    tray?.balance.reconcile(medals);
    if (!tray) fillCredit();
  };
  const noteEnd = () => lending.note + NOTE_MS;
  const touchLender = (key: LenderKey, now: number) => {
    sound.unlock();
    [lending.touched, lending.touch] = [key, now];
  };
  /** 1,000 yen into the slot */
  const insertNote = () => {
    const now = performance.now();
    if (frozen || restoring || now < noteEnd() || now < lending.card + CARD_MS || lending.yen >= 10000) return false;
    sound.unlock();
    lending.note = now;
    lending.page = 'home';
    lending.yen += 1000;
    sound.note(NOTE_MS);
    return true;
  };
  /** 貸出: 1,000 yen of what is in it, or of a note put in now */
  const pressLender = () => {
    const now = performance.now();
    touchLender('lend', now);
    lending.page = 'home';
    if (frozen || restoring || now < lendEnd() || now < lending.card + CARD_MS || shownTray.counting(now)) return sound.panel(false);
    sound.panel();
    if (lending.yen < 1000 && !insertNote()) return;
    lending.yen -= 1000;
    lending.at = Math.max(now, noteEnd()) + LEND_START_MS;
    lending.n = money.lend;
    sound.lend(tray ? lending.n : 0, (lending.at - now) / 1000, SLIDE_MS / 1000);
    // with the bet down or the reels turning, these medals are first used in the game after
    lend(gamesPlayed + (state === 'idle' && betPlaced ? 1 : 0));
    tray?.sync(medals - tray.balance.boxed, money.lend, LEND_MS, lending.at - now + SLIDE_MS, true);
    hud();
  };
  /** 返却: the card with what is left */
  const pressReturn = () => {
    const now = performance.now();
    touchLender('back', now);
    lending.page = 'home';
    if (frozen || !lending.yen || now < lendEnd() || now < noteEnd()) return sound.panel(false);
    sound.panel();
    sound.card();
    lending.yen = 0;
    lending.card = now;
  };
  /** the keys of its panel that only turn its pages, set its light or call someone */
  const pressPanel = (key: LenderKey) => {
    const now = performance.now();
    if (key === 'lend') return pressLender();
    if (key === 'back') return pressReturn();
    touchLender(key, now);
    if (key === 'call') counterPress('call');
    else if (now < lendEnd() || now < noteEnd() || now < lending.card + CARD_MS) return sound.panel(false);
    else if (key === 'dim' || key === 'mid' || key === 'bright') lending.light = ['dim', 'mid', 'bright'].indexOf(key);
    else lending.page = key;
    sound.panel();
  };
  const showLender = (t: number) => {
    // left alone, it goes back to its first page
    if (lending.page !== 'home' && t - lending.touch > 20000) lending.page = 'home';
    const { note, card, n, at } = lending;
    const out = Math.max(0, Math.min(n, Math.floor((t - at) / LEND_MS) + 1));
    const reading = t < noteEnd();
    const busy = t < lendEnd();
    const carding = t < card + CARD_MS;
    const working = reading || busy || carding;
    cab.room.lender.show({
      page: lending.page,
      loans: busy && out < n ? lending.loans.slice(0, -1) : lending.loans,
      held: medals - (busy ? n - out : 0),
      paid: t - noteEnd() < 1500,
      light: lending.light,
      // six pictures a second while something is on its way, none while nothing is
      beat: working ? Math.floor(t / 160) : 0,
      // the note in the rollers is not counted yet; what is being lent leaves with the first medal
      balance: lending.yen + (t < at ? 1000 : 0) - (reading ? 1000 : 0),
      lent: lent - (busy ? n - out : 0),
      rate: busy ? n : money.lend,
      state: reading ? 'note' : busy ? 'lend' : carding ? 'card' : 'ready',
      out,
      touched: t - lending.touch < 160 ? lending.touched : null,
    });
    cab.room.lender.move(t, { note: t - note, card: t - card, lending: busy && !reading });
    return working || t < card + CARD_MS + 50 || t - noteEnd() < 1600 || t - lending.touch < 200;
  };

  const fillCredit = () => {
    if (medals + credit < spec.bet) {
      if (lending.yen >= 1000 && performance.now() >= noteEnd()) lending.yen -= 1000; // what is in the unit goes first
      medals += money.lend;
      lent += money.lend;
      lending.loans.push(money.lend);
      invest += 1000;
    }
    const take = Math.min(50 - credit, medals);
    if (!restoring && take > 0) {
      // the medals go in through the slot one at a time: the tray empties as the credit counts up
      const now = performance.now();
      shownCredit.count(credit, credit + take, INSERT_MS, now);
      if (tray) sound.insert(take);
      if (tray) shownTray.count(medals - tray.balance.boxed, medals - take - tray.balance.boxed, INSERT_MS, now);
    }
    credit += take;
    medals -= take;
    tray?.balance.reconcile(medals);
    if (restoring && tray) tray.sync(medals - tray.balance.boxed);
  };

  const placeBet = () => {
    if (state !== 'idle' || replayGame) return false;
    const need = machine.mode === 'normal' ? spec.bet : spec.bb.bet;
    if (betPlaced >= need) return true;
    if (credit < need - betPlaced) fillCredit();
    if (credit < need - betPlaced) return false;
    const now = performance.now();
    if (shownPay.counting(now)) {
      // a payout still being counted shows its end first, as its sound stops
      shownPay.jump(shownPay.target);
      shownCredit.count(credit, credit - (need - betPlaced), BET_MS[sound.machine], now);
    } else shownCredit.then(credit - (need - betPlaced), BET_MS[sound.machine], now);
    // the BET lamps follow the medals taken from the credit
    shownBet.count(betPlaced, need, BET_MS[sound.machine], Math.max(now, shownCredit.end - (need - betPlaced - 1) * BET_MS[sound.machine]));
    credit -= need - betPlaced;
    betPlaced = need;
    if (!restoring) {
      sound.mark('bet');
      sound.bet();
      hud();
    }
    return true;
  };



  /**
   * 精算 (1・3号機): the credit, and medals bet on a game not yet started, go back to the tray through the hopper, one at
   * a time. Not saved: a reload puts them back in the credit, as only games are replayed (the total stays the same).
   */
  const cashOut = () => {
    if (!tray || state !== 'idle' || frozen) return;
    const back = replayGame ? 0 : betPlaced;
    const n = credit + back;
    if (!n) return;
    sound.unlock();
    const now = performance.now();
    shownCredit.count(credit, 0, PAY_MS[sound.machine], now + HOPPER_START_MS);
    shownBet.jump(0);
    medals += n;
    credit = 0;
    if (!replayGame) betPlaced = 0;
    tray.balance.reconcile(medals);
    tray.sync(medals - tray.balance.boxed, n, PAY_MS[sound.machine], HOPPER_START_MS);
    sound.cashOut(n);
    hud();
  };

  const pressCash = (by?: string) => {
    if (!cab.cashButton) return;
    sound.unlock();
    sound.button(1, '', !!by);
    grab('cash', performance.now(), by);
    cashOut();
  };

  /** bet + lever: draws the lottery. Returns false if no medals could be bet. */
  const startGame = () => {
    if (!replayGame && !placeBet()) return false;
    if (!restoring) cab.lights.spin();
    if (lampDue) setLamp(true);
    const r = machine.begin();
    gamesPlayed++;
    lampAfterStop = false;
    cherryWithNewBonus = false;
    curNewBonus = r.newBonus;
    curPresses = '';
    navNow = null;
    if (at) {
      lcdState.end = null;
      const tag = r.mode === 'normal' && r.entry >= 0 ? tagOf[r.entry] : undefined;
      if (dir) leverShow = dir.lever(at, tag, r.mode, at.peek(r.entry, r.mode));
      const orders = at.nav(r.entry, r.mode);
      navOrder = orders ? orders[0] : -1;
      if (orders) {
        const o = ORDERS[orders[0]];
        navNow = [0, 0, 0];
        o.forEach((reel, k) => (navNow![reel] = k + 1));
        if (!restoring && !lcd) sound.nav();
      }
    } else if (r.newBonus && !foxDir) {
      if (lampAtLever(gamesPlayed)) setLamp(true);
      else lampAfterStop = true;
    }
    if (foxDir && art) {
      const tag = r.mode === 'normal' && r.entry >= 0 ? tagOf[r.entry] : undefined;
      foxLever = foxDir.lever(art, tag, r.mode, art.peek(r.entry, r.mode), r.newBonus !== 0);
      // live, the lever's show starts with the reels (begin); a restored game only needs its state
      if (restoring && foxLever.close) setLamp(true);
    }
    const artOrders = art?.nav(r.entry, r.mode);
    if (artOrders) {
      navOrder = artOrders[0];
      navNow = [0, 0, 0];
      ORDERS[navOrder].forEach((reel, k) => (navNow![reel] = k + 1));
      if (!restoring) sound.nav();
    }
    return true;
  };

  /** half the time the reel picture is smeared over (ms): one 120 Hz frame in all, so the symbols do not jump */
  const SMEAR_MS = 4;
  // the lightest picture is the last step from the start
  const steps = SURROUNDINGS ? STEPS : STEPS.slice(-1);
  const pace = new Pace(steps.length);
  let quality = STEPS[0];
  /** when the scene and the LCD were last drawn; 0 = draw on the next frame */
  let drawnAt = 0;
  let lcdAt = 0;
  const setQuality = (step: number) => {
    if (quality === steps[step]) return;
    quality = steps[step];
    cab.setDensity(quality.density);
    lcd?.setScale(quality.lcdScale);
    // both start out empty at their new size
    drawnAt = lcdAt = 0;
  };
  /** a チャンスアップ is told at the first stop; while the reels still wait to start, stopsDone is the last game's */
  const upTold = () => (state === 'spinning' || state === 'settling') && stopsDone >= 1;
  const lever = (t: number, by?: string) => {
    sound.unlock();
    if (state !== 'idle' || frozen) return;
    if (!startGame()) return;
    sound.mark('lever', t);
    sound.lever();
    leverKick = t;
    grab('lever', performance.now(), by);
    physics.practiceSpeed = prefs.get().speed;
    setQuality(pace.lever());
    const startAt = Math.max(t, lastStart + waitMs);
    state = 'waiting';
    hud();
    const begin = () => {
      runLater(Infinity); // the reels cut a pause short on the screen as well (not the lever: it may wait for its 4.1 s)
      lastStart = performance.now();
      for (const m of motions) m.start(lastStart);
      stopped.fill(false);
      stopsDone = 0;
      state = 'spinning';
      sound.mark('reelStart', lastStart);
      sound.spinStart(physics.accelMs / physics.practiceSpeed);
      if (lcd && leverShow) lcd.lever(lastStart, leverShow);
      cab.lights.beat(lastStart);
      if (foxLever) {
        foxLcd?.lever(lastStart, foxLever);
        if (foxLever.close) setLamp(true);
        if (foxLever.fx !== 'none') sound.fox(foxLever.fx);
        if (foxLever.notice >= 0) sound.fox('notice', { rate: foxLever.notice >= 5 ? 1.25 : 1, when: 0.05 });
        if (foxLever.judgeTier >= 0) sound.fox('judge', { rate: 0.85 + 0.06 * foxLever.judgeTier, when: 0.05 });
      }
      showNav();
      hud();
    };
    if (startAt <= t) begin();
    else setTimeout(begin, startAt - t);
  };

  /** between games, the left / right stop buttons step the volume and the PAYOUT display shows it (a common cabinet pattern) */
  let volShownUntil = 0;
  const cabinetVolume = (dir: 1 | -1) => {
    const s = sound.apply({ level: sound.settings.level + dir });
    cab.payout.set(String(s.level));
    sound.preview();
    volShownUntil = performance.now() + 1500;
    setTimeout(() => {
      if (performance.now() >= volShownUntil && state === 'idle') cab.payout.set('');
    }, 1550);
  };

  /** stop buttons work once every still-spinning reel has reached constant speed */
  const spinReady = (t: number) => motions.every((x) => x.phase !== 'spinning' || x.isConstant(t));

  /** `by`: the key or pointer that holds the button down */
  const stop = (i: number, t: number, by?: string) => {
    sound.unlock();
    if (state === 'idle' && betPlaced === 0 && i !== 1) return cabinetVolume(i === 2 ? 1 : -1);
    if (state !== 'spinning' || stopped[i]) return;
    const m = motions[i];
    if (!spinReady(t)) return;
    // while another stop button is held, this one goes down but stops nothing
    if (holding(i)) {
      sound.button(i, '', !!by);
      grab(i as Part, performance.now(), by);
      return;
    }
    sound.mark(`press${i}`, t);
    sound.stop(i, !!by);
    grab(i as Part, performance.now(), by);
    const pressSlot = m.pressSlot(t);
    const pressIndex = slotToIndex(pressSlot, n);
    const q = machine.stopReel(i, pressIndex);
    curPresses += i.toString(36) + pressIndex.toString(36);
    const slide = (pressIndex - q + n) % n;
    const restAt = m.stop(t, slide);
    sound.mark(`rest${i}`, restAt);
    sound.rest(i, Math.max(0, restAt - performance.now()) / 1000);
    stopped[i] = true;
    stopsDone++;
    if (!restoring) foxLcd?.stop(performance.now(), stopsDone);
    if (!restoring && stopsDone === 1 && foxLever?.up) foxLcd?.knock(performance.now());
    if (lcd && !restoring) lcd.stop(t, stopsDone);
    if (!restoring) cab.lights.beat(t);
    if (navNow) showNav();
    if (stopsDone === 1 && i !== 0 && !navNow && spec.at?.leftFirst && at?.state !== 'at' && !restoring) {
      toast = '左から押さないと抽選を受けません';
      toastUntil = performance.now() + 2200;
    }
    if (stopsDone === 3) {
      state = 'settling';
      sound.spinEnd();
    }
  };

  const finish = () => {
    const res = machine.finish();
    const shown = motions.map((m) => slotToIndex(m.restSlot(), n));
    if (res.stops && shown.some((v, i) => v !== res.stops![i])) console.error('display/engine mismatch', shown, res.stops);
    (window as unknown as { __last?: unknown }).__last = { shown, stops: res.stops, completed: res.completed, pay: res.pay };
    settle(res);
    log.push(curPresses);
    save();
    store.set(LAST_KEY, machineKey);
    state = 'idle';
    showNav();
    hud();
    renderData();
    if ((update.get().asked || redraw) && !restoring) leave(redraw);
  };

  /** the page is being replaced: nothing may start or be saved any more */
  const leave = (url?: string) => {
    frozen = true;
    showLeaving(url);
    void moveTo(url);
  };
  /** updates between games: at once, or after the game being played */
  const applyUpdate = () => {
    if (frozen) return;
    if (auto) toggleAuto();
    update.update({ asked: true });
    if (state === 'idle') leave();
  };
  /** the address to load again with the graphics that were picked, once the game being played is over */
  let redraw: string | undefined;
  const applyGraphics = () => {
    if (frozen) return;
    if (auto) toggleAuto();
    const u = new URL(location.href);
    u.searchParams.delete('graphics');
    redraw = u.toString();
    if (state === 'idle') leave(redraw);
  };
  const replaceRecords = (r: Records) => {
    if (!replace(localStorage, r, Date.now())) return false;
    // the machine played last in those records; a seed in the URL would start another one
    const u = new URL(location.href);
    for (const k of ['seed', 'set', 'hall']) u.searchParams.delete(k);
    const last = r[LAST_KEY];
    nameMachine(u.searchParams, last && Object.hasOwn(MACHINES, last) ? last : 'm1');
    leave(u.toString());
    return true;
  };
  // another window replaced the records: this one must not save over them
  window.addEventListener('storage', (e) => {
    if (e.key === IMPORTED_KEY) leave();
  });

  const save = () => {
    store.set(SESSION_KEY, JSON.stringify({ v: 2, seed, set: fixedSetting, hall, log: log.join(''), ...(lends.length && { lends }), ver: version, sum: { games: gamesPlayed, diff: diff(), bb: bbCount, rb: rbCount, ats: atLog.length } } satisfies SavedSession));
  };

  /** apply a finished game's result to medals, lamps and statistics */
  const settle = (res: ReturnType<Machine['finish']>) => {
    betPlaced = 0;
    shownBet.jump(0);
    replayGame = false;
    const bonusDone = res.completed & cm.bonusMask;
    if (!restoring && res.stops) {
      const visible = isAt ? res.completed & ~cm.bonusMask : res.completed;
      cab.lights.win(cm.reels, res.stops, visible, performance.now());
    }
    if (res.pay > 0) {
      const overflow = Math.max(0, credit + res.pay - 50);
      credit += res.pay;
      if (credit > 50) {
        medals += credit - 50;
        tray?.balance.reconcile(medals);
        credit = 50;
      }
      if (!restoring) {
        const now = performance.now();
        shownPay.count(0, res.pay, PAY_MS[sound.machine], now);
        shownCredit.count(Math.min(50, credit + overflow - res.pay), credit, PAY_MS[sound.machine], now);
        cab.payout.set(String((payShown = 1)));
        sound.pay(res.pay, overflow);
        if (overflow) tray?.sync(medals, overflow, PAY_MS[sound.machine], hopperDelay(res.pay, overflow, PAY_MS[sound.machine]));
      }
    } else if (!restoring) cab.payout.set('');
    if (res.completed & cm.replayMask) {
      replayGame = true;
      if (!restoring) sound.replay();
    }
    if (lampAfterStop) restoring ? setLamp(true) : (lampDue = true);
    if (at && dir) {
      const before = at.state;
      if (res.mode === 'normal' && (before === 'normal' || before === 'pre')) atNormalGames++;
      const evs = at.after(res);
      const tag = res.mode === 'normal' && res.entry >= 0 ? tagOf[res.entry] : undefined;
      const stageBefore = dir.stage.kind;
      const shown = dir.after(at, tag, evs, res.mode);
      const screen = shown.screen;
      tallyGame(tally, spec.at!, show, { before, mode: res.mode, tag, order: res.order, events: evs, stage: [stageBefore, dir.stage.kind], screen });
      if (screen) {
        endScreens.unshift(screen);
        const sc = show.endScreens.find((x) => x.id === screen)!;
        const run = atRun;
        lcdState.end = { id: screen, name: sc.name, sets: at.set, games: run ? run.games + 1 : 0, net: run ? run.net + res.pay - res.bet : 0 };
      }
      if (!restoring && lcd) {
        // the LCD tells the result after its pause; what else shows it (below: the counter, the gauge bar, the data) waits
        const now = performance.now();
        const told = lcd.settle(now, shown);
        if (told > now) later.push({ at: told, run: () => undefined });
        // auto play leaves the end screen up for a while: the lever takes it away
        if (screen) autoNext = Math.max(told, now) + AUTO_END_MS;
      }
      onAtEvents(evs, res);
      navNow = null;
    }
    if (art) {
      const before = art.state;
      const evs = art.after(res, machine);
      const tag = res.mode === 'normal' && res.entry >= 0 ? tagOf[res.entry] : undefined;
      const started = res.mode === 'normal' && machine.mode !== 'normal' ? (machine.mode as 'BB' | 'RB') : null;
      const ended = res.mode !== 'normal' && machine.mode === 'normal';
      if (res.mode === 'normal' && (before === 'normal' || before === 'pre')) {
        atNormalGames++;
        sinceAt++;
      }
      onArtEvents(evs, res);
      const stageBefore = foxDir?.stage.kind ?? 'normal';
      if (foxDir) foxOutcomes(foxDir.after(art, tag, evs, { mode: res.mode, next: machine.mode, newBonus: curNewBonus !== 0 }));
      const signs = foxDir ? { show: foxShow!, before: stageBefore, after: foxDir.stage.kind, fires: foxDir.firesDrawn, scene: foxDir.sceneDrawn } : undefined;
      tallyArt(artTally, spec, { before, mode: res.mode, tag, events: evs, started, ended, signs });
      foxLever = null;
      navNow = null;
    }
    if (res.mode === 'normal') {
      st.normal++;
      st.sinceBonus++;
      for (const id of ['PL', 'CH', 'SU', 'BL', 'RP'] as const) if (res.completed & roleBit(id)) st.vis[id]++;
      if (curNewBonus && res.completed & roleBit('CH')) cherryWithNewBonus = true;
      if (curNewBonus) pendingCherry = cherryWithNewBonus;
      const entry = isAt || art ? undefined : entryMasks.find((e) => e.mask === res.drawn);
      if (entry) for (const ev of INTERNAL_EVENTS) if (ev.match(entry.roles)) st.internal[ev.id]++;
    }
    if (bonusDone && isAt) st.sinceBonus = 0;
    else if (bonusDone) {
      setLamp(false);
      const type = bonusDone & cm.bbMask ? 'BIG' : 'REG';
      if (type === 'BIG') bbCount++;
      else rbCount++;
      if (pendingCherry) st.vis[type === 'BIG' ? 'CHBB' : 'CHRB']++;
      st.hist.unshift({ type, at: st.sinceBonus, cherry: pendingCherry });
      st.sinceBonus = 0;
      pendingCherry = false;
      if (art) sinceAt = 0;
      if (!restoring) {
        cab.lights.play(type === 'BIG' ? 'big' : 'reg', performance.now());
        sound.bonusStart(type);
      }
    }
    if (!isAt && res.mode !== 'normal' && machine.mode === 'normal' && !restoring) sound.bonusEnd();
    st.slump.push(diff());
    // the counter's view of this game: its external signals only
    const sig: Signals = { bet: res.bet, pay: res.pay, bonus: isAt ? null : machine.mode === 'BB' ? 'BB' : machine.mode === 'RB' ? 'RB' : null, at: at ? at.state === 'at' : art?.state === 'prep' || art?.state === 'art' };
    const count = () => {
      const hitsBefore = ctrRec.today.hits.length;
      ctrRec.game(sig, restoring ? undefined : Date.now());
      if (!restoring && ctrRec.today.hits.length > hitsBefore) {
        ctrTimes.push(Date.now());
        store.set(CTR_TIMES, JSON.stringify(ctrTimes));
      }
      ctrDirty = true;
    };
    // while a result's pause runs, the counter, the gauge bar and the data screen must not tell it first
    if (later.length) later.push({ at: Math.max(...later.map((x) => x.at)), run: () => (count(), hud(), renderData()) });
    else count();
    if (!restoring) sound.scene(musicScene());
  };

  const setLamp = (on: boolean) => {
    if (on && !lampOn && !restoring) {
      cab.lights.play('notice', performance.now());
      sound.lamp();
    }
    lampOn = on;
    lampDue = false;
  };

  // --- input
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const targets: { obj: THREE.Object3D; act: (t: number, by?: string) => void }[] = [
    ...cab.stopButtons.map((g, i) => ({ obj: g, act: (t: number, by?: string) => stop(i, t, by) })),
    { obj: cab.leverHit, act: lever },
    // tapping a reel window also stops that reel (handy while the tuning panel covers the buttons)
    ...cab.reels.map((r, i) => ({ obj: r, act: (t: number, by?: string) => stop(i, t, by) })),
    { obj: cab.betButton, act: () => (sound.unlock(), placeBet(), grab('bet', performance.now())) },
    ...(cab.cashButton ? [{ obj: cab.cashButton, act: (_t: number, by?: string) => pressCash(by) }] : []),
    ...cab.room.lender.keys.map(({ obj, key }) => ({ obj, act: () => pressPanel(key) })),
    { obj: cab.room.lender.slot, act: insertNote },
    ...ctr.targets.map((tg) => ({ obj: tg.obj, act: () => counterPress(tg.key) })),
  ];
  const refreshCamera = () => {
    cab.aim();
    showNav();
    ctrDirty = true;
  };
  window.addEventListener('rs-camera', (e) => {
    const key = (e as CustomEvent<CameraCommand>).detail;
    if (key === 'tray' && !tray) return;
    cab.control.command(key);
    refreshCamera();
  });
  bindView(canvas, cab.control, refreshCamera, (e) => {
    const t = e.timeStamp - offset;
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, cab.camera);
    const target = targets.find(({obj}) => {
      if (state !== 'spinning' && cab.reels.some(r => r === obj)) return false;
      return ray.intersectObject(obj,true).length > 0;
    });
    return target ? () => target.act(t, 'pointer:' + e.pointerId) : undefined;
  }, () => state === 'spinning', () => viewMode === 'aim');
  window.addEventListener('keyup', (e) => letGo('key:' + e.key.toLowerCase(), performance.now()));
  for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, (e) => letGo('pointer:' + e.pointerId, performance.now()));
  // a key let go while the page has no focus never arrives
  window.addEventListener('blur', () => { for (const p of parts.values()) if (p.by) letGo(p.by, performance.now()); });
  window.addEventListener('keydown', (e) => {
    if (e.repeat || covered() || uiOwnsKey(e)) return;
    const t = e.timeStamp - offset;
    const k = e.key.toLowerCase();
    const by = 'key:' + k;
    if (k === ' ' || k === 'arrowup' || k === 'enter') lever(t, by);
    else if (k === 'j' || k === '1' || k === 'arrowleft') stop(0, t, by);
    else if (k === 'k' || k === '2' || k === 'arrowdown') stop(1, t, by);
    else if (k === 'l' || k === '3' || k === 'arrowright') stop(2, t, by);
    else if (k === 'b') (sound.unlock(), placeBet(), grab('bet', performance.now()));
    else if (k === 'p') pressCash(by);
    else if (k in COUNTER_KEYS) counterPress(COUNTER_KEYS[k]);
    else return;
    e.preventDefault();
  });

  // --- data panel
  const frac = (k: number, n: number) => (k > 0 ? `1/${(n / k).toFixed(1)}` : '-');
  const signed = (v: number) => `${v > 0 ? '+' : ''}${v}`;
  const hallName = () => (hidden ? (HALLS[hall] ?? HALLS.even).name : '設定指定');
  /** this machine's facts for the data screen's footer (never the setting itself) */
  const metaRows = () => [
    { label: '店の配分', value: hidden ? `${hallName()}（設定は伏せ）` : '設定を指定' },
    ...(money.yen ? [{ label: '投資', value: `${invest.toLocaleString()}円` }, { label: '収支', value: `${yenResult().toLocaleString()}円` }] : []),
    { label: 'シード', value: String(seed) },
  ];
  const atDataView = (): DataView => {
    const firsts = atLog.length + (atRun ? 1 : 0);
    const reason: Record<string, string> = { cz: 'CZ経由', direct: '直撃', ceiling: '天井' };
    const est = estimateAt(spec, show, tally, hallPrior);
    const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
    const roles = (
      [
        ['cherry', 'チェリー'],
        ['scherry', '強チェリー'],
        ['suika', 'スイカ'],
        ['chance', 'チャンス目'],
        ['schance', '強チャンス目'],
        ['ccherry', '中段チェリー'],
      ] as const
    ).filter(([tag]) => tagOf.includes(tag)).map(([tag, name]) => {
      const k = tally.roles[tag] ?? 0;
      const tr = tally.trials[tag];
      return [name, String(k), frac(k, tally.games), tr && tr.n ? `${tr.cz + tr.at}/${tr.n}（${pct((tr.cz + tr.at) / tr.n)}）` : '-'];
    });
    const sets = tally.sets.cont + tally.sets.end;
    const screens = show.endScreens.filter((x) => tally.screens[x.id]).map((x) => [x.name, String(tally.screens[x.id]), x.hint]);
    return {
      summary: [
        { label: '差枚', value: signed(diff()) },
        { label: '総ゲーム', value: String(gamesPlayed) },
        { label: 'AT', value: String(firsts) },
        { label: '初当たり', value: firsts ? `1/${(atNormalGames / firsts).toFixed(0)}` : '-' },
      ],
      roles: { head: ['小役', '回数', '確率', '通常時の当選'], rows: roles },
      estimate: {
        note: '小役、通常時のCZ当選率、セット継続率、AT終了画面から計算（役は演出で分かる前提）',
        prior: hallPrior,
        visible: est.total,
        tables: [
          { head: ['セット継続', '回数', '率'], rows: [['継続／終了', `${tally.sets.cont}/${sets}`, sets ? pct(tally.sets.cont / sets) : '-']] },
          ...(screens.length ? [{ head: ['AT終了画面', '回数', '意味'], rows: screens }] : []),
        ],
        parts: est.parts.map((pt) => ({ name: pt.name, post: pt.post })),
      },
      history: {
        head: ['', 'きっかけ', 'AT間', '長さ', '獲得'],
        rows: [...(atRun ? [atRun] : []), ...atLog].slice(0, 30).map((h, i) => [String(firsts - i), h === atRun ? `${reason[h.kind]}（継続中）` : reason[h.kind], `${h.at}G`, `${h.games}G`, `${signed(h.net)}枚`]),
      },
      meta: [{ label: '現在', value: atText() }, ...metaRows()],
      slump: st.slump,
    };
  };
  const artDataView = (): DataView => {
    const firsts = atLog.length + (atRun ? 1 : 0);
    const est = estimateArt(spec, artTally, hallPrior);
    const t = artTally;
    const part = ([k, w]: [number, number]) => [`${w}/${k}`, k ? `${((w / k) * 100).toFixed(1)}%` : '-'];
    const role = (name: string, tag: string) => [name, `${t.roles[tag] ?? 0}回`, frac(t.roles[tag] ?? 0, t.games)];
    return {
      summary: [
        { label: '差枚', value: signed(diff()) },
        { label: 'BIG', value: String(bbCount) },
        { label: 'REG', value: String(rbCount) },
        { label: 'ART', value: `${firsts}回` },
      ],
      roles: {
        head: ['役', '回数', '確率'],
        rows: [
          ['BIG', String(bbCount), frac(bbCount, t.games)],
          ['REG', String(rbCount), frac(rbCount, t.games)],
          ['ART初当たり', String(firsts), frac(firsts, atNormalGames)],
          role('弱チェリー', 'cherry'),
          role('強チェリー', 'scherry'),
          role('弱スイカ', 'suika'),
          role('強スイカ', 'ssuika'),
          role('チャンス目', 'chance'),
        ],
      },
      estimate: {
        note: 'ボーナス、小役、ARTの当選、ARTの継続から計算（役は演出で分かる前提）。画面に出ない高確は、役・狐火・背景から見込みを追い、ARTは告知された時に数えます',
        prior: hallPrior,
        visible: est.total,
        tables: [{ head: ['', '回数', '率'], rows: [['BIG後のART', ...part(t.bonus.BB)], ['REG後のART', ...part(t.bonus.RB)], ['ARTの継続', ...part([t.sets.cont + t.sets.end, t.sets.cont])]] }],
        parts: est.parts.map((pt) => ({ name: pt.name, post: pt.post })),
      },
      history: {
        head: ['', '通常G', 'ART', '獲得'],
        rows: [...(atRun ? [atRun] : []), ...atLog].slice(0, 30).map((h, i) => [String(firsts - i), `${h.at}G`, `${h.games}G${h === atRun ? '（継続中）' : ''}`, `${signed(h.net)}枚`]),
      },
      meta: [{ label: '総ゲーム', value: `${gamesPlayed}G` }, ...metaRows()],
      slump: st.slump,
    };
  };
  const dataView = (): DataView => {
    if (isAt) return atDataView();
    if (art) return artDataView();
    const n = st.normal;
    const rows: [string, number][] = [
      ['BIG', bbCount],
      ['REG', rbCount],
      ['合算', bbCount + rbCount],
      ['プラム', st.vis.PL],
      ['チェリー', st.vis.CH],
      ['スイカ', st.vis.SU],
      ['ベル', st.vis.BL],
      ['チェリー重複BIG', st.vis.CHBB],
      ['チェリー重複REG', st.vis.CHRB],
    ];
    return {
      summary: [
        { label: '差枚', value: signed(diff()) },
        { label: '総ゲーム', value: String(gamesPlayed) },
        { label: 'BIG', value: String(bbCount) },
        { label: 'REG', value: String(rbCount) },
      ],
      roles: { head: ['役', '回数', '確率'], rows: rows.map(([name, k]) => [name, String(k), frac(k, n)]) },
      estimate: {
        note: 'ボーナスとプラムの回数から計算（チェリーは狙って取る前提）',
        prior: hallPrior,
        visible: posterior(visP, [bbCount, rbCount, st.vis.PL, st.vis.CHRB], Math.max(n, 1), hallPrior),
        internal: posterior(intP, INTERNAL_EVENTS.map((e) => st.internal[e.id]), Math.max(n, 1), hallPrior),
        tables: [],
        parts: [],
      },
history: { head: ['', '種別', 'ボーナス間', ''], rows: st.hist.slice(0, 30).map((h, i) => [String(st.hist.length - i), h.type, `${h.at}G`, h.cherry ? 'チェリー重複' : '']) },
      meta: [{ label: '通常時', value: `${n}G` }, ...metaRows()],
      slump: st.slump,
    };
  };
  /** recomputed after each game, only while the data screen is open */
  const renderData = () => {
    if (screen.get() === 'data' && !later.length) dataStore.set(dataView());
  };
  screen.subscribe(renderData);
  let counterCopy: HTMLCanvasElement | null = null;

  // --- answer: the only place the setting is shown, and only when the player asks
  const reveal = (): AnswerView => {
    const vis = isAt ? estimateAt(spec, show, tally, hallPrior).total : art ? estimateArt(spec, artTally, hallPrior).total : posterior(visP, [bbCount, rbCount, st.vis.PL, st.vis.CHRB], Math.max(st.normal, 1), hallPrior);
    const best = vis.indexOf(Math.max(...vis));
    return {
      setting: setting + 1,
      note: hidden ? `店の配分：${hallName()}` : '設定を指定した台',
      rows: [
        ['総ゲーム数', String(gamesPlayed)],
        isAt ? ['AT初当たり', `${atLog.length + (atRun ? 1 : 0)}回`] : ['BIG / REG', `${bbCount} / ${rbCount}`],
        ['差枚', String(diff())],
        ['見える情報での推測', `設定${best + 1}（${(vis[best] * 100).toFixed(0)}%）`],
        ['正解の設定の確率', `${(vis[setting] * 100).toFixed(1)}%`],
      ],
    };
  };
  const newMachine = (set: string, hallId = hall) => {
    if (gamesPlayed > 0) {
      addHistory({ at: new Date().toLocaleString(), machine: machineKey, games: gamesPlayed, setting: setting + 1, hidden, hall, bb: bbCount, rb: rbCount, ats: atLog.length, diff: diff() });
    }
    if (gamesPlayed > 0) store.set(CTR_KEY, JSON.stringify(closeDay(ctrStore, ctrRec.today)));
    store.set(CTR_TIMES, '[]');
    store.set(SESSION_KEY, '');
    store.set('rs.hall', hallId);
    const u = new URL(location.href);
    u.searchParams.delete('hall');
    u.searchParams.delete('seed');
    if (set) u.searchParams.set('set', set);
    else u.searchParams.delete('set');
    leave(u.toString());
  };

  // --- settings (src/ui/app/Settings.tsx, MachinePicker.tsx): same rs.* keys as before
  const share = (w: number[]) => w.map((x) => Math.round((x / w.reduce((a, b) => a + b, 0)) * 100));
  info.set({
    themes: skin.themes.map((t) => ({ id: t.id, name: t.name, swatch: [t.frame.color, t.gem] })),
    waits: [...WAIT_CHOICES, ...(WAIT_CHOICES.includes(waitMs) ? [] : [waitMs])].map((ms) => ({ ms, label: ms === WAIT_MS ? '4.1秒（標準）' : !WAIT_CHOICES.includes(ms) ? `${ms / 1000}秒（URL指定）` : ms ? `${ms / 1000}秒` : 'なし' })),
    machines: Object.entries(MACHINES).map(([key, m]) => ({ key, no: key === '2a' ? '2A' : key === '2b' ? '2B' : machineNo(key), name: m.name, kind: m.kind, trial: key === '2a' || key === '2b' })),
    halls: Object.entries(HALLS).map(([key, h]) => ({ key, name: h.name, share: share(h.w) })),
    current: { machine: machineKey, setting: fixedSetting >= 1 && fixedSetting <= 6 ? fixedSetting : 0, hall },
    played: gamesPlayed,
    graphics,
  });
  $('fps').hidden = !stored.fps;
  prefs.set({ yen: money.yen, lend: money.lend, exch: money.exch, offset, speed: stored.speed, waitMs, themeIndex, fps: stored.fps, graphics: stored.graphics });
  const setPrefs = async (p: Partial<Prefs>) => {
    const want = { ...prefs.get(), ...p };
    const saved = writePrefs(store.set, want);
    ({ yen: money.yen, lend: money.lend, exch: money.exch, offset, waitMs } = saved);
    $('fps').hidden = !saved.fps;
    const next = { ...want, ...saved };
    prefs.set(next);
    hud();
    renderData();
    const ti = next.themeIndex;
    if (ti !== themeIndex) {
      themeIndex = ti;
      store.set(THEME_KEY, String(ti));
      applyThemeAttributes(skin.id, skin.themes[ti].id);
      await cab.setTheme(ti);
      if (lcd) lcd.setTheme(RUBY_THEMES[ti]);
    }
  };
  const pick = (key: string, set: number, hallId: string) => {
    if (key !== machineKey) {
      // another machine: as before, its own saved session continues
      const u = new URL(location.href);
      for (const k of ['seed', 'set', 'hall']) u.searchParams.delete(k);
      nameMachine(u.searchParams, key);
      leave(u.toString());
      return;
    }
    newMachine(set ? String(set) : '', hallId);
  };
  const setView = (v: View) => {
    viewMode = v;
    store.set('rs.ui.view', v === 'aim' ? 'aim' : '');
    if (v === 'aim' && auto) toggleAuto();
    cab.setView(viewMode);
    showNav();
    play.update({ view: viewMode });
    refit();
    ctrDirty = true;
  };

  // --- auto play (normal speed; random timing, so small roles can be missed)
  let auto = false;
  let autoNext = 0;
  const keepScreenOn = screenKeeper(document, navigator.wakeLock);
  const toggleAuto = () => {
    sound.unlock();
    auto = !auto;
    keepScreenOn(auto);
    play.update({ auto });
  };
  const autoTick = (t: number) => {
    if (!auto || t < autoNext) return;
    // auto play lets a result's pause and its telling finish (a player's own lever may cut them short)
    if (state === 'idle' && !later.length) {
      lever(t);
      autoNext = t + 200;
    } else if (state === 'spinning' && spinReady(t)) {
      // follows the navigation when there is one, otherwise left to right; the player may have stopped some by hand
      const told = navNow ? navNow.indexOf(stopsDone + 1) : -1;
      stop(told >= 0 && !stopped[told] ? told : stopped.indexOf(false), t);
      autoNext = t + 180 + Math.random() * 260;
    }
  };

  // --- motion tuning
  const knobs: { key: keyof typeof physics; label: string; min: number; max: number; step: number; unit: string }[] = [
    { key: 'accelMs', label: '回り始めの加速', min: 20, max: 900, step: 10, unit: 'ms' },
    { key: 'decelSteps', label: '止まる前の減速', min: 0, max: base.decelSteps, step: 0.5, unit: 'step' },
    { key: 'ringSteps', label: '停止時の揺れ', min: 0, max: 8, step: 0.25, unit: 'step' },
    { key: 'ringPeriodMs', label: '揺れの周期', min: 20, max: 140, step: 2, unit: 'ms' },
    { key: 'ringDecayMs', label: '揺れの収まり', min: 5, max: 80, step: 1, unit: 'ms' },
  ];
  const mmPerStep = (2 * Math.PI * 125) / physics.stepsPerRev;
  const publishTune = () =>
    tuneStore.set({
      knobs: knobs.map((k) => ({ ...k, value: physics[k.key] as number })),
      worstMs: worstStopMs(physics),
      mmPerStep,
    });
  publishTune();
  const tune = (key: string | null, value = 0) => {
    const knob = knobs.find((k) => k.key === key);
    if (knob) (physics[knob.key] as number) = value;
    else Object.assign(physics, base, { practiceSpeed: physics.practiceSpeed });
    const { practiceSpeed: _ps, ...save } = physics;
    store.set('rs.physics', knob ? JSON.stringify(save) : '{}');
    publishTune();
  };

  // --- the cabinet stays clear of the controls floating over it (src/ui/layout.ts); it glides when a panel opens
  let inset = [0, 0, 0, 0];
  let insetTo = inset;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const refit = () => {
    insetTo = clearInsets(canvas.clientWidth, canvas.clientHeight, viewMode === 'focus' && !cab.lcd);
    if (calm.matches || inset.every((v) => v === 0)) glide(1);
  };
  const glide = (k: number) => {
    if (inset === insetTo) return;
    const next = inset.map((v, i) => v + (insetTo[i] - v) * k);
    inset = next.every((v, i) => Math.abs(v - insetTo[i]) < 0.5) ? insetTo : next;
    cab.setInsets(inset[0], inset[1], inset[2], inset[3]);
    showNav();
  };

  // --- frame loop (no per-frame allocations: cached colours, change-only updates)
  // machine #1's plates are printed words: they stay readable unlit. Machine #3's tags have colours of their own
  const C_OFF = new THREE.Color(skin.layout === 'crown' ? '#a0a2ac' : '#727584');
  const C_WHITE = new THREE.Color('#ffffff');
  const C_BLUE = new THREE.Color('#4fa3ff');
  const C_GREEN = new THREE.Color('#7dff7a');
  const C_RED = new THREE.Color('#ff5a5a');
  const C_STOP_OPEN = new THREE.Color('#0a70ff');
  const C_STOP_DONE = new THREE.Color('#ff1e1a');
  const plateState: Record<string, boolean> = {};
  const setPlate = (k: string, on: boolean, c: THREE.Color) => {
    if (plateState[k] === on) return;
    plateState[k] = on;
    cab.lamps[k].color.copy(!on ? C_OFF : skin.layout === 'shrine' ? C_WHITE : c);
  };
  let toastShown = false;
  let fpsShown = '';
  const fpsEl = $('fps');
  fpsEl.textContent = ' ';
  const clock = () => performance.now();
  let fpsFrames = 0;
  let fpsT = clock();
  const platform = safariPlatform(navigator.userAgent, navigator.maxTouchPoints);
  let slow = 0;
  if (platform) {
    safariRate.set({ platform, fps: 0, low: false });
    document.addEventListener('visibilitychange', () => {
      fpsFrames = slow = 0;
      fpsT = clock();
      safariRate.set({ platform, fps: 0, low: false });
    });
  }
  const lcdView: LcdFrame = { stage: { kind: 'normal', scene: 0 }, set: 0, setLeft: 0, gapLeft: 0, net: 0, czLeft: 0, czGames: spec.at?.cz.games ?? 0, nav: null, stopped, stopsDone: 0, end: null, scene: 0 };
  Object.assign(window, { __lcdView: lcdView, __lcdCanvas: cab.lcd?.canvas, __lcd: lcd, __foxLcd: foxLcd, __cab: cab, __pace: pace, __tray: tray }); // for automated checks
  /** screen positions of what the player presses, for tools/ui-check.ts: lever, bet, three stops, three reels */
  const pressPoints = () =>
    [cab.leverHit, cab.betButton, ...cab.stopButtons, ...cab.reels].map((o) => {
      const v = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).project(cab.camera);
      return [((v.x + 1) / 2) * canvas.clientWidth, ((1 - v.y) / 2) * canvas.clientHeight];
    });
  Object.assign(window, { __pressPoints: pressPoints, __games: () => gamesPlayed });
  // --- drawing only as much as is seen moving: heat is what slows a phone down (docs/research/rendering.md)
  const IDLE_MS = 12; // under one frame at 60 fps, over one at 120
  let touchedAt = 0;
  let restingSince = 0;
  for (const type of ['pointerdown', 'pointermove', 'wheel', 'rs-camera', 'resize']) window.addEventListener(type, () => (touchedAt = performance.now()), { passive: true });
  const loop = () => {
    const t = clock();
    pace.frame(t, state === 'spinning');
    // a still machine is looked at closely: show it in full again
    if (state === 'idle' && t - restingSince > 2000) setQuality(0);
    fpsFrames++;
    if (t - fpsT >= 1000) {
      const fps = Math.round((fpsFrames * 1000) / (t - fpsT));
      if (platform && !document.hidden && !notice?.isConnected) {
        slow = slowSamples(slow, fps, t - fpsT);
        safariRate.set({ platform, fps, low: slow === 5 });
      }
      const f = `${fps}fps`;
      if (f !== fpsShown) {
        fpsShown = f;
        fpsEl.firstChild!.nodeValue = f;
      }
      fpsFrames = 0;
      fpsT = t;
    }
    glide(0.2);
    motions.forEach((m, i) => {
      // Short symmetric exposure at cruise only. Never sample ahead in the motor.
      cab.reelUniforms[i].exposure.value = m.isConstant(t) ? (m.v / physics.stepsPerRev) * SMEAR_MS : 0;
      cab.reels[i].rotation.x = (m.position(t) / physics.stepsPerRev) * Math.PI * 2;
    });
    if (state === 'settling' && motions.every((m) => m.phase === 'stopped')) finish();
    const canStop = state === 'spinning' && spinReady(t);
    // with navigation only the next reel's button is fully lit
    cab.stopLeds.forEach((l, i) => {
      const open = canStop && !stopped[i];
      const other = !!navNow && navNow[i] !== stopsDone + 1;
      l.emissiveIntensity = open ? (other ? (lcdOn ? 0.7 : 0.25) : 2.2) : lcdOn ? 1.5 : 0;
      // machine #2: blue while the reel can be stopped, red from the press on
      if (lcdOn) l.emissive.copy(open ? C_STOP_OPEN : C_STOP_DONE);
    });
    const toastOn = t < toastUntil;
    if (toastOn !== toastShown) {
      toastShown = toastOn;
      const el = $('toast');
      el.textContent = toast;
      el.hidden = !toastOn;
      if (!toastOn) toast = '';
    }
    cab.betLed.emissiveIntensity = state === 'idle' && !replayGame && betPlaced === 0 ? 1.6 : 0;
    const ready = state === 'idle' && (replayGame || betPlaced > 0);
    const betLit = replayGame || state === 'spinning' || state === 'waiting' || state === 'settling';
    const bets = shownBet.value(t);
    setPlate('1BET', betLit || bets >= 1, C_WHITE);
    setPlate('2BET', betLit || bets >= 2, C_WHITE);
    setPlate('3BET', betLit || bets >= 3, C_WHITE);
    cab.credit.set(String(shownCredit.value(t)));
    const pay = shownPay.value(t);
    if (pay !== payShown) cab.payout.set(String((payShown = pay)));
    setPlate('REPLAY', replayGame, C_BLUE);
    setPlate('START', ready, C_GREEN);
    setPlate('WAIT', state === 'waiting', C_RED);

    if (tray && shownTray.counting(t - 20)) tray.sync(shownTray.value(t));
    tray?.tick(t);
    if (lcd && at && dir) {
      lcdView.stage = dir.stage;
      lcdView.scene = dir.scene;
      lcdView.set = at.set;
      lcdView.setLeft = at.setLeft;
      lcdView.gapLeft = at.gapLeft;
      lcdView.net = atRun ? atRun.net : 0;
      lcdView.czLeft = at.czLeft;
      lcdView.nav = state === 'idle' ? null : navNow;
      lcdView.stopsDone = stopsDone;
      lcdView.end = lcdState.end;
      lcd.update(t, lcdView);
      cab.lights.raise(dir.stage.kind === 'pre' && dir.stage.phase === 'rush' ? dir.stage.ups + (leverShow?.up && upTold() ? 1 : 0) : 0, t, state !== 'idle');
      cab.lights.scene.copy(lcd.tone);
      cab.lights.veil = lcd.darkness;
      if (state !== 'idle' || betPlaced > 0 || replayGame) cab.lights.idleSince = Infinity;
      else if (cab.lights.idleSince === Infinity) cab.lights.idleSince = t;
      // the show and its cues go on; only the picture waits while nobody can see it
      if (cab.lcd!.inView() && t - lcdAt >= quality.lcdMs - 4) {
        lcd.render(cab.renderer);
        lcdAt = t;
      }
      // 指示モニタ: the navigation also on the payout display (code = stop order number, 仮の書式)
      if (navNow && state !== 'idle' && navOrder >= 0) cab.payout.set(`-${navOrder + 1}`);
    }
    runLater(t);
    if (lampDue && !holding(-1)) setLamp(true);
    if (foxLcd && foxDir) {
      const shown = artShown && art ? { state: art.state, left: art.left, set: art.set, net: atRun?.net ?? 0 } : null;
      cab.lights.duel = foxDir.stage.kind === 'pre' ? foxDir.stage.phase === 'rush' || foxDir.stage.phase === 'shot' : foxDir.stage.kind === 'art' && foxDir.stage.battle > 0;
      cab.lights.raise(foxDir.stage.kind === 'pre' && foxDir.stage.phase === 'rush' ? foxDir.stage.ups + (foxLever?.up && upTold() ? 1 : 0) : 0, t, state !== 'idle');
      foxLcd.tick(t, { stage: foxDir.stage, mode: machine.mode, art: shown, nav: state === 'idle' ? null : navNow, stopped, playing: state !== 'idle' });
    }
    if (!lcd) {
      const rush = foxDir ? artShown : art?.state === 'prep' || art?.state === 'art';
      cab.lights.mode = lampOn ? 'notice' : machine.mode === 'BB' ? 'big' : machine.mode === 'RB' ? 'reg' : rush ? 'rush' : 'normal';
    }
    cab.lamp.emissiveIntensity = lampOn ? 3.4 : 0;
    cab.notices?.set('bonus', lampOn || machine.mode !== 'normal');
    cab.notices?.set('art', foxDir ? artShown : art?.state === 'prep' || art?.state === 'art');
    cab.tick(t);
    autoTick(t);
    for (const [part, p] of parts) {
      if (part === 'lever') cab.lever.rotation.x = leverAngle(t - p.at, p.held);
      else (part === 'bet' ? cab.betButton : part === 'cash' ? cab.cashButton! : cab.stopButtons[part]).getObjectByName('cap')!.position.z = capHeight(t - p.at, p.held);
      if (t - p.at > p.held + 200) parts.delete(part);
    }
    if (!parts.has('lever')) cab.lever.rotation.x = 0;
    ctrFrame(t);
    const serving = showLender(t);
    const resting = (state === 'idle' || state === 'waiting') && !parts.size && inset === insetTo && t - leverKick > 400 && t - touchedAt > 400 && !tray?.moving() && !serving;
    if (!resting) restingSince = t;
    if (!resting || t - drawnAt >= IDLE_MS) {
      cab.renderer.render(cab.scene, cab.camera);
      drawnAt = t;
    }
    requestAnimationFrame(loop);
  };
  // --- restore a saved session by replaying its presses through the engine
  if (saved?.log) {
    await step(0.3, '前回の続きを復元中');
    restoring = true;
    const L = saved.log;
    let last: number[] | undefined;
    const borrowed = [...(saved.lends ?? [])];
    const borrow = () => {
      while (borrowed.length && borrowed[0] <= gamesPlayed) lend(borrowed.shift()!);
    };
    for (let g = 0; g + 6 <= L.length; g += 6) {
      borrow();
      if (!startGame()) break;
      for (let k = 0; k < 3; k++) {
        const r = parseInt(L[g + 2 * k], 36);
        const pi = parseInt(L[g + 2 * k + 1], 36);
        curPresses += L[g + 2 * k] + L[g + 2 * k + 1];
        machine.stopReel(r, pi);
      }
      const res = machine.finish();
      settle(res);
      log.push(curPresses);
      last = res.stops;
    }
    borrow();
    restoring = false;
    if (tray) tray.sync(medals - tray.balance.boxed);
    sound.scene(musicScene());
    if (last) motions.forEach((m, i) => m.setRestSlot(indexToSlot(last![i], n)));
    lampOn = foxDir ? foxDir.stage.kind === 'held' : !isAt && machine.held !== 0;
    toast = '';
  }
  ctrRec.today.hits.forEach((h, i) => (h.time = ctrTimes[i]));
  window.addEventListener('resize', () => (cab.resize(), refit(), showNav()));
  // the HTML UI (src/ui): what it shows and what it may ask the game to do
  play.update({ machineName: MACHINES[machineKey].name, isAt, view: viewMode, muted: sound.muted, level: sound.settings.level, music: sound.settings.music, seed });
  Object.assign(actions, {
    counterPress,
    toggleAuto,
    applyUpdate,
    applyGraphics,
    replaceRecords,
    setView,
    lever: (at: number) => lever(at - offset),
    setCounterCanvas: (c: HTMLCanvasElement | null) => {
      counterCopy = c;
      ctrDirty = true;
    },
    reveal,
    newMachine: () => newMachine(fixedSetting ? String(fixedSetting) : ''),
    setMusic: (music: number) => {
      sound.unlock();
      sound.apply({ music });
    },
    setLevel: (level: number) => {
      sound.unlock();
      sound.apply({ level });
      sound.preview();
    },
    setMuted: (m: boolean) => {
      sound.muted = m;
    },
    setPrefs: (p: Partial<Prefs>) => void setPrefs(p),
    pick,
    tune,
    refit,
  } satisfies typeof actions);
  if (viewMode === 'aim') cab.setView('aim');
  setQuality(0);
  await step(0.4, LIGHT_TEXT);
  // the display's rate, while nothing is drawn yet; again at the end if the shaders have disturbed it
  const probed = pace.probe();
  timed('shaders');
  const since = performance.now();
  await cab.shaders.built((share) => tell(0.4 + 0.35 * share, performance.now() - since > SLOW_MS ? `${LIGHT_TEXT}\n初回は時間がかかります` : undefined));
  await crafted();
  timed('draw');
  await step(0.75, '台と店内を描画中');
  await cab.warm((share) => tell(0.75 + 0.2 * share));
  timed('pictures');
  await breathe();
  lcd?.prepare(cab.renderer);
  foxLcd?.picture.prepare(cab.renderer);
  {
    // the neighbours: this cabinet at rest, with made-up figures, whatever the session holds
    const now = clock();
    if (lcd) {
      lcd.update(now, { ...lcdView, stage: { kind: 'normal', scene: 0 }, scene: 0, stopped: [true, true, true] });
      lcd.render(cab.renderer);
      cab.lights.scene.copy(lcd.tone);
    } else if (cab.lcd) {
      const still = new FoxScreen(cab.lcd.canvas);
      await still.loaded();
      still.frame(now, { stage: { kind: 'normal', scene: 0, fires: 0 }, mode: 'normal', art: null, nav: null, stopped: [true, true, true], playing: false });
      cab.lcd.update();
    }
    const lampOut = cab.lamp.emissiveIntensity;
    cab.lamp.emissiveIntensity = 0;
    // as at rest in the loop: red on machine #2, out on the others
    for (const l of cab.stopLeds) ((l.emissiveIntensity = lcdOn ? 1.5 : 0), lcdOn && l.emissive.copy(C_STOP_DONE));
    cab.tick(now);
    ctr.tick(now, { kind: null, call: false });
    const painter = new CounterPainter();
    const blank = new Uint8ClampedArray(LCD_W * LCD_H * 4);
    const neighbour = photograph(cab.renderer, cab.scene, SURROUNDINGS ? 2 : 1, (i) => {
      cab.reels.forEach((r, j) => (r.rotation.x = ((5 + i * 4 + j * (7 + i)) / n) * Math.PI * 2));
      cab.credit.set(i ? '0' : '36');
      cab.payout.set('');
      cab.games.set(i ? '92' : '131');
      const days = madeUpDays(ctrType, i);
      ctr.print('face', painter.paint({ kind: 'face', model: { type: ctrType, days, live: null, number: String(Number(ctrNumber) + (i ? 1 : -1)), now: 0 } }));
      ctr.print('lcd', painter.paint({ kind: 'lcd', model: { ...ctrModel(0), days, best: { hits: 23, max: 2400, chainNet: 900 }, live: null, page: 'main', day: 0 }, rev: -1 - i, now: 0 }));
    });
    cab.room.furnish(neighbour);
    tray?.mirror(neighbour);
    ctr.print('lcd', blank);
    cab.lamp.emissiveIntensity = lampOut;
  }
  hud();
  timed('prepare');
  await breathe();
  await tray?.prepare(cab.prepare);
  await breathe();
  await cab.room.lender.prepare(cab.prepare);
  await breathe();
  await cab.prepare();
  timed('probe');
  if (!(await probed)) await pace.probe(true);
  const late = await timingDone(() => tell(1, '準備ができました'));
  if (late !== null) prefs.update({ offset: (offset = late) });
  timed('play');
  loop();
  mountUi($('ui-root'));
  // stays when it reports a missing style sheet: the game would be unusable without it
  if ($('loading').getAttribute('role') !== 'alert') $('loading').remove();
  if (outdated) tellRetired(outdated);
  // after the start, so that keeping the files does not slow it down
  setTimeout(() => void watchUpdates(machineKey, version, asApp.get()), 5000);
}
