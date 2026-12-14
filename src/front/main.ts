import * as THREE from 'three';
import { eventProbs, INTERNAL_EVENTS, posterior, VISIBLE_EVENTS } from '../engine/estimate.ts';
import { AtController, type AtEvent } from '../engine/at.ts';
import { ORDERS } from '../engine/control.ts';
import { CompiledMachine, Machine } from '../engine/machine.ts';
import { Rng } from '../engine/rng.ts';
import type { MachineSpec } from '../engine/types.ts';
import { makeM1 } from '../machines/m1.ts';
import { M1_PARAMS } from '../machines/m1-final.ts';
import { makeM2 } from '../machines/m2.ts';
import { M2_A, M2_B } from '../machines/m2-draft.ts';
import { M2, M2_SHOW } from '../machines/m2-final.ts';
import { Director, type LeverShow, type ShowSpec } from '../engine/show.ts';
import { emptyTally, estimateAt, tallyGame } from '../engine/estimate-at.ts';
import type { PayTable } from './art.ts';
import { M2_SKIN, RUBY_THEMES } from './art-m2.ts';
import { type LcdFrame, LcdScreen } from './lcd/screen.ts';
import { loadLcdFonts } from './lcd/draw.ts';
import { M1_SKIN, type Skin } from './skin.ts';
import { Sound } from './audio.ts';
import type { Scene } from './sound-bank.ts';
import { DEFAULT_PHYSICS, indexToSlot, ReelMotion, slotToIndex } from './physics.ts';
import { buildCabinet, type View } from './cabinet.ts';
import { buildCounter } from './counter.ts';
import { closeDay, CounterRecorder, fromHistory, parseStore, type Signals } from './counter-data.ts';
import { drawFace } from './counter-face.ts';
import { drawLcd, HALL_MESSAGE, type LcdModel, loadCounterFonts, rateLabel } from './counter-lcd.ts';
import { COUNTER_KEYS, type CounterKey, idle, initialUi, pressKey } from './counter-ui.ts';
import { drawTape } from './symbols.ts';

/** hall setting distributions (weights for settings 1..6) */
export const HALLS: Record<string, { name: string; w: number[] }> = {
  even: { name: '均等', w: [1, 1, 1, 1, 1, 1] },
  low: { name: '低設定中心', w: [55, 22, 10, 6, 4, 3] },
  normal: { name: '標準', w: [38, 24, 15, 10, 7, 6] },
  event: { name: 'イベント日', w: [18, 14, 14, 14, 18, 22] },
};
/** playable machines: #1, #2 and the two trial options #2 was chosen from */
const MACHINES: Record<string, { name: string; spec: () => MachineSpec; pays: (s: MachineSpec) => PayTable; skin: Skin; show?: ShowSpec }> = {
  m1: {
    name: '1号機 ラッキースワロー',
    skin: M1_SKIN,
    spec: () => makeM1(M1_PARAMS),
    pays: (s) => {
      const p = (id: string) => String(s.roles.find((r) => r.id === id)!.pay);
      return {
        rows: [[['7', '7', '7'], 'BIG BONUS'], [['7', '7', 'BR'], 'REG BONUS'], [['BL', 'BL', 'BL'], p('BL')], [['PL', 'PL', 'PL'], p('PL')], [['SU', 'SU', 'SU'], p('SU')], [['CH', '', ''], p('CH')], [['RP', 'RP', 'RP'], 'REPLAY']],
        note: '3枚掛け・5ライン',
      };
    },
  },
  m2: { name: '2号機 紅玉坑道', spec: () => makeM2(M2), pays: (s) => m2Pays(s), skin: M2_SKIN, show: M2_SHOW },
  '2a': { name: '2号機 試作 案A（前兆なし）', spec: () => makeM2(M2_A), pays: (s) => m2Pays(s), skin: M2_SKIN, show: M2_SHOW },
  '2b': { name: '2号機 試作 案B（純増 約7枚）', spec: () => makeM2(M2_B), pays: (s) => m2Pays(s), skin: M2_SKIN, show: M2_SHOW },
};
function m2Pays(s: MachineSpec): PayTable {
  const p = (id: string) => String(s.roles.find((r) => r.id === id)!.pay);
  return {
    rows: [[['BL', 'BL', 'BL'], `${p('BL')} 押し順`], [['SU', 'SU', 'SU'], p('SU')], [['CH', '', 'CH'], p('SCH')], [['CH', '', ''], p('CH')], [['SU', 'BL', 'SU'], p('ONE')], [['RP', 'RP', 'RP'], 'REPLAY']],
    note: '3枚掛け・中段1ライン・押し順ベルはナビに従う',
  };
}
const machineKey = (() => {
  const k = new URLSearchParams(location.search).get('m') ?? '';
  return k in MACHINES ? k : 'm1';
})();
const SESSION_KEY = machineKey === 'm1' ? 'rs.session' : `rs.session.${machineKey}`;
const WAIT_MS = 4100; // minimum game interval (interpretation standard)
// Debug: shorter wait. ?wait=<seconds> or the settings menu (saved per browser).
const WAIT_CHOICES = [4100, 2000, 1000, 500, 0];
const LAMP_AT_LEVER = 0.15; // share of bonuses announced at lever time (rest: after the 3rd stop)

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const store = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

async function main() {
  const params = new URLSearchParams(location.search);
  // a saved session continues unless the URL names a seed
  let saved: { v: number; seed: number; set: number; hall: string; log: string } | null = null;
  try {
    const raw = store.get(SESSION_KEY);
    if (raw && !params.has('seed')) saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  const seed = saved ? saved.seed : Number(params.get('seed') ?? crypto.getRandomValues(new Uint32Array(1))[0]);
  const spec = MACHINES[machineKey].spec();
  $('machine-title').textContent = MACHINES[machineKey].name;
  const welcome = document.getElementById('welcome-title');
  if (welcome) welcome.textContent = MACHINES[machineKey].name;
  const cm = new CompiledMachine(spec);
  const isAt = spec.at !== undefined;
  const setupRng = new Rng(seed ^ 0x5a5a5a5a);
  const fixedSetting = saved ? saved.set : Number(params.get('set') ?? 0);
  const hall = saved?.hall ?? params.get('hall') ?? store.get('rs.hall') ?? 'even';
  const hallW = (HALLS[hall] ?? HALLS.even).w;
  const hallSum = hallW.reduce((a, b) => a + b, 0);
  const hallPrior = hallW.map((x) => x / hallSum);
  const drawn = (() => {
    let u = (setupRng.next() / 4294967296) * hallSum;
    for (let i = 0; i < 6; i++) if ((u -= hallW[i]) < 0) return i;
    return 5;
  })();
  const setting = fixedSetting >= 1 && fixedSetting <= 6 ? fixedSetting - 1 : drawn;
  const hidden = !(fixedSetting >= 1 && fixedSetting <= 6);
  const machine = new Machine(cm, setting, new Rng(seed));
  const at = isAt ? new AtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0)) : null;
  const show = MACHINES[machineKey].show ?? M2_SHOW;
  const dir = isAt ? new Director(show, setting, (seed ^ 0x0f0f0f0f) >>> 0) : null;
  const tally = emptyTally();
  const tagOf = spec.lottery.map((e) => e.tag);
  const skin = MACHINES[machineKey].skin;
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
  let czCount = 0;
  let toast = '';
  let toastUntil = 0;
  /** lamp timing is a pure function of the game number, so replaying a saved session reproduces it */
  const lampAtLever = (g: number) => new Rng((seed ^ Math.imul(g + 1, 0x9e3779b1)) >>> 0).next() / 4294967296 < LAMP_AT_LEVER;

  const tapes = await Promise.all(spec.reels.map((s) => drawTape(s, skin.symbols)));
  const canvas = $<HTMLCanvasElement>('view');
  const cab = await buildCabinet(canvas, tapes, MACHINES[machineKey].pays(spec), skin);
  const THEME_KEY = skin.id === 'm1' ? 'rs.theme' : `rs.theme.${skin.id}`;
  let themeIndex = Number(store.get(THEME_KEY) ?? 0) % skin.themes.length;
  if (themeIndex) await cab.setTheme(themeIndex);
  if (cab.lcd) await loadLcdFonts();
  const lcd = cab.lcd ? new LcdScreen(RUBY_THEMES[themeIndex]) : null;
  if (lcd) {
    cab.lcd!.setTexture(lcd.target.texture);
    // the LCD's sound cues (design.md §7) → today's sounds; the sound thread owns what they sound like
    lcd.onCue = (c) => {
      if (c.cue === 'lever') sound.fx(c.fx);
      else if (c.cue === 'pick') sound.fx(`pick${c.tier}`);
      else if (c.cue === 'nav') sound.nav();
      else if (c.cue === 'flash') sound.flash();
      else if (c.cue === 'ore') sound.ore(c.color);
      else if (c.cue === 'notice') sound.leverShow({ fx: 'none', notice: c.tier });
      else if (c.cue === 'judgeColor') sound.leverShow({ fx: 'none', judgeTier: c.tier });
      else if (c.cue === 'stage' && (c.stage === 'pre' || c.stage === 'deep' || c.stage === 'deep2' || c.stage === 'shot')) sound.rumble();
      else if (c.cue === 'result') {
        if (c.kind === 'preFail' || c.kind === 'czFail') sound.fail();
        else if (c.kind === 'preWin') c.target === 'cz' ? sound.czStart() : sound.atStart();
        else if (c.kind === 'czWin') sound.atStart();
        else if (c.kind === 'add') sound.add(c.games ?? 0);
        else if (c.kind === 'cont') sound.cont();
        else if (c.kind === 'preGoOn') sound.goOn();
        else if (c.kind === 'limit') sound.limit();
        else if (c.kind === 'end') sound.atEnd();
      }
    };
  }

  // --- data counter on the cabinet top (docs/counter/PLAN.md). It only sees the machine's
  // external signals (IN, OUT, bonus / AT active), never the setting or internal state.
  await loadCounterFonts('./fonts/').catch(() => undefined);
  const ctr = buildCounter();
  cab.scene.add(ctr.group);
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
  let viewMode: View = 'focus';
  let ctrDirty = true;
  let ctrFaceAt = -1e9;
  let ctrLcdAt = -1e9;
  /** bumped whenever the counter's data or page change (the LCD caches its static screen) */
  let ctrRev = 0;
  const ctrName = MACHINES[machineKey].name.replace(/^\d号機\s*/, '');
  const ctrNumber = machineKey === 'm1' ? '127' : '238';
  const ctrDays = () => [ctrRec.today, ...ctrStore.days];
  // the full view grows upward to include the counter; the counter view frames its face
  cab.setFrame('full', [500, ctr.top + 25 + 455, (ctr.top + 25 - 455) / 2]);
  cab.setFrame('counter', [560, 300, ctr.center.y]);
  const ctrModel = (now: number): LcdModel => ({
    type: isAt ? 'at' : 'normal',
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
    if (ctrDirty) ctrRev++;
    const live = ctrRec.live?.kind ?? null;
    if (ctrDirty || (live && t - ctrFaceAt > 50)) {
      const d = ctrDays();
      drawFace(ctr.faceCanvas.getContext('2d')!, { type: isAt ? 'at' : 'normal', days: [d[0], d[1], d[2]], live, number: ctrNumber, now: t });
      ctr.updateFace();
      ctrFaceAt = t;
    }
    const dataOpen = !$('data').hidden;
    if ((viewMode !== 'focus' || dataOpen) && (ctrDirty || t - ctrLcdAt > 33)) {
      drawLcd(ctr.lcdCanvas.getContext('2d')!, ctrModel(t), ctrRev);
      ctr.updateLcd();
      if (dataOpen) $<HTMLCanvasElement>('counter-lcd').getContext('2d')!.drawImage(ctr.lcdCanvas, 0, 0);
      ctrLcdAt = t;
    }
    ctrDirty = false;
    ctr.tick(t, { kind: live, call: ui.call });
  };
  const sound = new Sound(store);
  sound.medalless = isAt;
  /** the music follows what the player can see: the bonus (1号機), the LCD stage, CZ and AT (2号機) */
  const musicScene = (): Scene => {
    if (!isAt) return machine.mode === 'BB' ? 'big' : machine.mode === 'RB' ? 'reg' : null;
    if (at!.state === 'at') return 'at';
    if (at!.state === 'cz') return 'cz';
    return dir!.stage.kind === 'pre' ? 'pre' : 'normal';
  };
  if (params.get('soundlog')) {
    const soundLog: { t: number; cue: string }[] = [];
    (window as unknown as { __soundLog?: unknown }).__soundLog = soundLog;
    sound.trace = (cue, t) => soundLog.push({ t, cue });
  }
  const physics = { ...DEFAULT_PHYSICS };
  try {
    Object.assign(physics, JSON.parse(store.get('rs.physics') ?? '{}'));
  } catch {
    /* defaults */
  }
  physics.practiceSpeed = 1;
  const n = spec.reels[0].length;
  const motions = [0, 1, 2].map(() => new ReelMotion(physics, setupRng.int(n)));

  let medals = 0;
  let credit = 0;
  let lent = 0;
  let invest = 0;
  const money = {
    yen: store.get('rs.yen') === '1',
    lend: Number(store.get('rs.lend') ?? 46),
    exch: Number(store.get('rs.exch') ?? 5.6),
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
  const visP = isAt ? [] : eventProbs(spec, VISIBLE_EVENTS);
  const intP = isAt ? [] : eventProbs(spec, INTERNAL_EVENTS);
  const entryMasks = spec.lottery.map((e) => ({ mask: cm.reels.mask(e.roles), roles: e.roles }));
  const roleBit = (id: string) => (cm.reels.roleIndex.has(id) ? cm.reels.mask([id]) : 0);
  let gamesPlayed = 0;
  let bbCount = 0;
  let rbCount = 0;
  let lastStart = -Infinity;
  const waitParam = params.get('wait');
  let waitMs = (() => {
    const v = waitParam !== null ? Number(waitParam) * 1000 : Number(store.get('rs.wait') ?? WAIT_MS);
    return Number.isFinite(v) ? Math.min(WAIT_MS, Math.max(0, Math.round(v))) : WAIT_MS;
  })();
  type State = 'idle' | 'waiting' | 'spinning' | 'settling';
  let state: State = 'idle';
  let betPlaced = 0;
  let replayGame = false;
  let lampOn = false;
  let lampAfterStop = false;
  const stopped = [false, false, false];
  let stopsDone = 0;
  let leverKick = -1e9;
  let curNewBonus = 0;
  let pendingCherry = false;
  let log: string[] = [];
  let curPresses = '';
  let restoring = false;
  let offset = Number(params.get('offset') ?? store.get('rs.offset') ?? 0);
  const pressed: { obj: THREE.Object3D; until: number }[] = [];

  const diff = () => medals + credit - lent;
  const yenResult = () => Math.round(((medals + credit) / money.exch) * 100 - invest);
  const hud = () => {
    $('money-label').textContent = money.yen ? '収支' : '差枚';
    $('medals').textContent = money.yen ? `${yenResult().toLocaleString()}円` : (diff() > 0 ? '+' : '') + diff();
    $('games').textContent = String(gamesPlayed);
    $('bb').textContent = String(isAt ? czCount : bbCount);
    $('rb').textContent = String(isAt ? atLog.length + (atRun ? 1 : 0) : rbCount);
    $('mode').textContent = lcdOn ? '' : isAt ? atText() : machine.mode === 'BB' ? 'BIG中' : machine.mode === 'RB' ? 'REG中' : state === 'waiting' ? 'ウェイト中' : '';
    cab.credit.set(String(credit));
    cab.games.set(String(gamesPlayed));
  };

  const atText = () => {
    if (!at) return '';
    if (machine.mode !== 'normal') return 'ゼロボーナス中';
    if (at.state === 'cz') return `CZ 残り${at.czLeft}G`;
    if (at.state === 'at') return at.gapLeft > 0 ? `AT ${at.set}セット目 準備中 残り${at.gapLeft}G` : `AT ${at.set}セット目 残り${at.setLeft}G 獲得${atRun ? (atRun.net > 0 ? '+' : '') + atRun.net : 0}`;
    return `通常 ${sinceAt}G`;
  };
  const showNav = () => {
    const el = $('nav');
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
    const [l] = px(-36, 61);
    const [r] = px(36, 61);
    const size = Math.round(Math.min(64, (r - l) * 0.75));
    el.querySelectorAll('b').forEach((b, i) => {
      const [x, y] = px((i - 1) * 80, 61);
      Object.assign(b.style, { left: `${x}px`, top: `${y - 4}px`, width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.62)}px` });
      b.textContent = String(navNow![i]);
      b.classList.toggle('done', stopped[i]);
    });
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

  if (isAt) {
    $('est').classList.add('at');
    if ($('est').previousElementSibling) $('est').previousElementSibling!.textContent = '小役・通常時のCZ当選率・セット継続率・AT終了画面から推測します（役は演出で分かる前提）';
    if ($('hist').previousElementSibling) $('hist').previousElementSibling!.textContent = 'AT履歴';
    $('bb').previousSibling!.nodeValue = 'CZ';
    $('rb').previousSibling!.nodeValue = 'AT';
  }

  const fillCredit = () => {
    if (medals + credit < spec.bet) {
      medals += money.lend;
      lent += money.lend;
      invest += 1000;
    }
    const take = Math.min(50 - credit, medals);
    credit += take;
    medals -= take;
  };

  const placeBet = () => {
    if (state !== 'idle' || replayGame) return false;
    const need = machine.mode === 'normal' ? spec.bet : spec.bb.bet;
    if (betPlaced >= need) return true;
    if (credit < need - betPlaced) fillCredit();
    if (credit < need - betPlaced) return false;
    credit -= need - betPlaced;
    betPlaced = need;
    if (!restoring) {
      sound.mark('bet');
      sound.bet();
      hud();
    }
    return true;
  };

  const press = (obj: THREE.Object3D, now: number) => {
    const cap = obj.getObjectByName('cap');
    if (cap) pressed.push({ obj: cap, until: now + 90 });
  };

  /** bet + lever: draws the lottery. Returns false if no medals could be bet. */
  const startGame = () => {
    if (!replayGame && !placeBet()) return false;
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
    } else if (r.newBonus) {
      if (lampAtLever(gamesPlayed)) setLamp(true);
      else lampAfterStop = true;
    }
    return true;
  };

  const lever = (t: number) => {
    sound.unlock();
    if (state !== 'idle') return;
    if (!startGame()) return;
    sound.mark('lever', t);
    sound.lever();
    leverKick = t;
    const startAt = Math.max(t, lastStart + waitMs);
    state = 'waiting';
    hud();
    const begin = () => {
      lastStart = performance.now();
      for (const m of motions) m.start(lastStart);
      stopped.fill(false);
      stopsDone = 0;
      state = 'spinning';
      sound.mark('reelStart', lastStart);
      sound.spinStart(physics.accelMs / physics.practiceSpeed);
      if (lcd && leverShow) lcd.lever(lastStart, leverShow);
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

  const stop = (i: number, t: number) => {
    sound.unlock();
    if (state === 'idle' && betPlaced === 0 && i !== 1) return cabinetVolume(i === 2 ? 1 : -1);
    if (state !== 'spinning' || stopped[i]) return;
    const m = motions[i];
    if (!spinReady(t)) return;
    const pressSlot = m.pressSlot(t);
    const pressIndex = slotToIndex(pressSlot, n);
    const q = machine.stopReel(i, pressIndex);
    curPresses += i.toString(36) + pressIndex.toString(36);
    const slide = (pressIndex - q + n) % n;
    const restAt = m.stop(t, slide);
    stopped[i] = true;
    stopsDone++;
    if (lcd && !restoring) lcd.stop(t, stopsDone);
    if (navNow) showNav();
    press(cab.stopButtons[i], performance.now());
    sound.mark(`press${i}`, t);
    sound.mark(`rest${i}`, restAt);
    sound.stop(i);
    setTimeout(() => sound.rest(i), Math.max(0, restAt - performance.now()));
    if (stopsDone === 3) {
      state = 'settling';
      setTimeout(() => sound.spinEnd(), Math.max(0, restAt - performance.now()));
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
    state = 'idle';
    showNav();
    hud();
    if (!$('data').hidden) renderData();
  };

  const save = () => store.set(SESSION_KEY, JSON.stringify({ v: 1, seed, set: fixedSetting, hall, log: log.join('') }));

  /** apply a finished game's result to medals, lamps and statistics */
  const settle = (res: ReturnType<Machine['finish']>) => {
    betPlaced = 0;
    replayGame = false;
    const bonusDone = res.completed & cm.bonusMask;
    if (res.pay > 0) {
      const overflow = Math.max(0, credit + res.pay - 50);
      credit += res.pay;
      if (credit > 50) {
        medals += credit - 50;
        credit = 50;
      }
      if (!restoring) {
        cab.payout.set(String(res.pay));
        sound.pay(res.pay, overflow);
      }
    } else if (!restoring) cab.payout.set('');
    if (res.completed & cm.replayMask) {
      replayGame = true;
      if (!restoring) sound.replay();
    }
    if (lampAfterStop) setLamp(true);
    if (at && dir) {
      const before = at.state;
      const evs = at.after(res);
      const tag = res.mode === 'normal' && res.entry >= 0 ? tagOf[res.entry] : undefined;
      const shown = dir.after(at, tag, evs, res.mode);
      const screen = shown.screen;
      tallyGame(tally, before, res.mode, tag, evs, screen);
      if (screen) {
        endScreens.unshift(screen);
        const sc = show.endScreens.find((x) => x.id === screen)!;
        const run = atRun;
        lcdState.end = { id: screen, name: sc.name, sets: at.set, games: run ? run.games + 1 : 0, net: run ? run.net + res.pay - res.bet : 0 };
      }
      if (!restoring && lcd) lcd.settle(performance.now(), shown);
      onAtEvents(evs, res);
      navNow = null;
    }
    if (res.mode === 'normal') {
      st.normal++;
      st.sinceBonus++;
      for (const id of ['PL', 'CH', 'SU', 'BL', 'RP'] as const) if (res.completed & roleBit(id)) st.vis[id]++;
      if (curNewBonus && res.completed & roleBit('CH')) cherryWithNewBonus = true;
      if (curNewBonus) pendingCherry = cherryWithNewBonus;
      const entry = isAt ? undefined : entryMasks.find((e) => e.mask === res.drawn);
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
      if (!restoring) sound.bonusStart(type);
    }
    if (!isAt && res.mode !== 'normal' && machine.mode === 'normal' && !restoring) sound.bonusEnd();
    st.slump.push(diff());
    // the counter's view of this game: its external signals only
    const sig: Signals = { bet: res.bet, pay: res.pay, bonus: isAt ? null : machine.mode === 'BB' ? 'BB' : machine.mode === 'RB' ? 'RB' : null, at: !!at && at.state === 'at' };
    const hitsBefore = ctrRec.today.hits.length;
    ctrRec.game(sig, restoring ? undefined : Date.now());
    if (!restoring && ctrRec.today.hits.length > hitsBefore) {
      ctrTimes.push(Date.now());
      store.set(CTR_TIMES, JSON.stringify(ctrTimes));
    }
    ctrDirty = true;
    if (!restoring) sound.scene(musicScene());
  };

  const setLamp = (on: boolean) => {
    if (on && !lampOn && !restoring) sound.lamp();
    lampOn = on;
  };

  // --- input
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const targets: { obj: THREE.Object3D; act: (t: number) => void }[] = [
    ...cab.stopButtons.map((g, i) => ({ obj: g, act: (t: number) => stop(i, t) })),
    { obj: cab.leverHit, act: lever },
    // tapping a reel window also stops that reel (handy while the tuning panel covers the buttons)
    ...cab.reels.map((r, i) => ({ obj: r, act: (t: number) => stop(i, t) })),
    { obj: cab.betButton, act: () => (sound.unlock(), placeBet(), press(cab.betButton, performance.now())) },
    ...ctr.targets.map((tg) => ({ obj: tg.obj, act: () => counterPress(tg.key) })),
  ];
  const onPointer = (e: PointerEvent | TouchEvent) => {
    const t = e.timeStamp - offset;
    const pts = 'touches' in e ? Array.from(e.changedTouches) : [e];
    for (const p of pts) {
      const rect = canvas.getBoundingClientRect();
      ndc.set(((p.clientX - rect.left) / rect.width) * 2 - 1, -((p.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, cab.camera);
      for (const tg of targets) {
        if (ray.intersectObject(tg.obj, true).length) {
          tg.act(t);
          break;
        }
      }
    }
    e.preventDefault();
  };
  if ('ontouchstart' in window) canvas.addEventListener('touchstart', onPointer, { passive: false });
  else canvas.addEventListener('pointerdown', onPointer);
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const t = e.timeStamp - offset;
    const k = e.key.toLowerCase();
    if (k === ' ' || k === 'arrowup' || k === 'enter') lever(t);
    else if (k === 'j' || k === '1' || k === 'arrowleft') stop(0, t);
    else if (k === 'k' || k === '2' || k === 'arrowdown') stop(1, t);
    else if (k === 'l' || k === '3' || k === 'arrowright') stop(2, t);
    else if (k === 'b') (sound.unlock(), placeBet());
    else if (k in COUNTER_KEYS) counterPress(COUNTER_KEYS[k]);
    else return;
    e.preventDefault();
  });

  // --- data panel
  const frac = (k: number, n: number) => (k > 0 ? `1/${(n / k).toFixed(1)}` : '-');
  const renderAtData = () => {
    const moneyRow = money.yen ? `<tr><td>投資</td><td>${invest.toLocaleString()}円</td></tr><tr><td>収支</td><td>${yenResult().toLocaleString()}円</td></tr>` : '';
    const firsts = atLog.length + (atRun ? 1 : 0);
    const reason: Record<string, string> = { cz: 'CZ経由', direct: '直撃', ceiling: '天井' };
    $('data-body').innerHTML = `<table><tr><td>機種</td><td>${MACHINES[machineKey].name}</td></tr><tr><td>総ゲーム数</td><td>${gamesPlayed}</td></tr><tr><td>現在</td><td>${atText()}</td></tr><tr><td>差枚</td><td>${diff() > 0 ? '+' : ''}${diff()}</td></tr>${moneyRow}
      <tr><td>CZ</td><td>${czCount}回</td></tr><tr><td>AT初当たり</td><td>${firsts}回${firsts ? `（1/${(st.normal / firsts).toFixed(0)}）` : ''}</td></tr></table>`;
    const est = estimateAt(spec, show, tally, hallPrior);
    const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
    const roleRows = (
      [
        ['cherry', 'チェリー'],
        ['scherry', '強チェリー'],
        ['suika', 'スイカ'],
        ['chance', 'チャンス目'],
      ] as const
    )
      .map(([tag, name]) => {
        const k = tally.roles[tag] ?? 0;
        const tr = tally.trials[tag];
        return `<tr><td>${name}</td><td>${k}回 ${frac(k, tally.games)}</td><td>${tr && tr.n ? `${tr.cz + tr.at}/${tr.n}（${pct((tr.cz + tr.at) / tr.n)}）` : '-'}</td></tr>`;
      })
      .join('');
    const scr = show.endScreens
      .filter((x) => tally.screens[x.id])
      .map((x) => `<tr><td>${x.name}</td><td>${tally.screens[x.id]}回</td><td>${x.hint}</td></tr>`)
      .join('');
    const bars = (p: number[]) => p.map((v, i) => `<span>設定${i + 1}</span><div class="b"><i style="width:${(v * 100).toFixed(1)}%"></i><span>${pct(v)}</span></div>`).join('');
    $('est').innerHTML = `<div class="est-one">${bars(est.total)}</div>
      <table><tr><th>小役（通常時）</th><th>回数・確率</th><th>CZ・AT当選</th></tr>${roleRows}
      <tr><td>セット継続</td><td colspan="2">${tally.sets.cont}/${tally.sets.cont + tally.sets.end}${tally.sets.cont + tally.sets.end ? `（${pct(tally.sets.cont / (tally.sets.cont + tally.sets.end))}）` : ''}</td></tr></table>
      ${scr ? `<table><tr><th>AT終了画面</th><th>回数</th><th>意味</th></tr>${scr}</table>` : ''}
      <details><summary>要素ごとの推測</summary>${est.parts.map((pt) => `<p class="sub">${pt.name}</p><div class="est-one">${bars(pt.post)}</div>`).join('')}</details>`;
    $('hist').innerHTML = [...(atRun ? [{ ...atRun, live: true }] : []), ...atLog].slice(0, 20).map((h) => `<li>${reason[h.kind]} ${h.at}G → ${h.games}G ${h.net > 0 ? '+' : ''}${h.net}枚${'live' in h ? '（継続中）' : ''}</li>`).join('') || '<li>まだありません</li>';
    drawSlump();
  };
  const renderData = () => {
    if (isAt) return renderAtData();
    const n = st.normal;
    const rows: [string, number, string][] = [
      ['BIG', bbCount, frac(bbCount, n)],
      ['REG', rbCount, frac(rbCount, n)],
      ['合算', bbCount + rbCount, frac(bbCount + rbCount, n)],
      ['プラム', st.vis.PL, frac(st.vis.PL, n)],
      ['チェリー', st.vis.CH, frac(st.vis.CH, n)],
      ['スイカ', st.vis.SU, frac(st.vis.SU, n)],
      ['ベル', st.vis.BL, frac(st.vis.BL, n)],
      ['チェリー重複BIG', st.vis.CHBB, frac(st.vis.CHBB, n)],
      ['チェリー重複REG', st.vis.CHRB, frac(st.vis.CHRB, n)],
    ];
    const moneyRow = money.yen ? `<tr><td>投資</td><td colspan="2">${invest.toLocaleString()}円</td></tr><tr><td>収支</td><td colspan="2">${yenResult().toLocaleString()}円</td></tr>` : '';
    $('data-body').innerHTML = `<table><tr><td>店の配分</td><td colspan="2">${hidden ? (HALLS[hall] ?? HALLS.even).name : '設定指定'}</td></tr><tr><td>総ゲーム数</td><td colspan="2">${gamesPlayed}</td></tr><tr><td>通常時</td><td colspan="2">${n}</td></tr><tr><td>前回ボーナスから</td><td colspan="2">${st.sinceBonus}</td></tr><tr><td>差枚</td><td colspan="2">${diff() > 0 ? '+' : ''}${diff()}</td></tr>${moneyRow}
      <tr><th>役</th><th>回数</th><th>確率</th></tr>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table>`;
    const vis = posterior(visP, [bbCount, rbCount, st.vis.PL, st.vis.CHRB], Math.max(n, 1), hallPrior);
    const intl = posterior(intP, INTERNAL_EVENTS.map((e) => st.internal[e.id]), Math.max(n, 1), hallPrior);
    $('est').innerHTML = vis
      .map(
        (v, i) =>
          `<span>設定${i + 1}</span><div class="b"><i style="width:${(v * 100).toFixed(1)}%"></i><span>${(v * 100).toFixed(1)}%</span></div><div class="b r"><i style="width:${(intl[i] * 100).toFixed(1)}%"></i><span>${(intl[i] * 100).toFixed(1)}%</span></div>`,
      )
      .join('');
    $('hist').innerHTML = st.hist.slice(0, 20).map((h) => `<li>${h.type} ${h.at}G${h.cherry ? '（チェリー）' : ''}</li>`).join('') || '<li>まだありません</li>';
    drawSlump();
  };
  const drawSlump = () => {
    const c = $<HTMLCanvasElement>('slump');
    const dpr = Math.min(devicePixelRatio, 2);
    c.width = c.clientWidth * dpr;
    c.height = c.clientHeight * dpr;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    const d = st.slump;
    const max = Math.max(100, ...d.map(Math.abs));
    const y = (v: number) => c.height / 2 - (v / max) * (c.height / 2 - 6 * dpr);
    g.strokeStyle = '#3a3b44';
    g.beginPath();
    g.moveTo(0, y(0));
    g.lineTo(c.width, y(0));
    g.stroke();
    g.strokeStyle = '#ffd400';
    g.lineWidth = 2 * dpr;
    g.beginPath();
    const step = Math.max(1, Math.floor(d.length / c.width));
    for (let i = 0; i < d.length; i += step) {
      const x = (i / Math.max(1, d.length - 1)) * c.width;
      if (i === 0) g.moveTo(x, y(d[i]));
      else g.lineTo(x, y(d[i]));
    }
    g.stroke();
    g.fillStyle = '#9a9098';
    g.font = `${11 * dpr}px sans-serif`;
    g.fillText(`差枚 ${max}枚`, 4 * dpr, 12 * dpr);
  };
  $('data-btn').addEventListener('click', () => {
    $('data').hidden = !$('data').hidden;
    if (!$('data').hidden) renderData();
  });
  $('data-close').addEventListener('click', () => ($('data').hidden = true));

  // --- answer
  const showAnswer = () => {
    if (isAt) {
      const est = estimateAt(spec, show, tally, hallPrior);
      const best = est.total.indexOf(Math.max(...est.total));
      $('answer-body').innerHTML = `<p>この台の設定は <span class="big">設定${setting + 1}</span>${hidden ? `（店の配分：${(HALLS[hall] ?? HALLS.even).name}）` : '（指定）'}</p>
        <table><tr><td>総ゲーム数</td><td>${gamesPlayed}</td></tr><tr><td>AT初当たり</td><td>${atLog.length + (atRun ? 1 : 0)}回</td></tr><tr><td>差枚</td><td>${diff()}</td></tr>
        <tr><td>見える情報での推測</td><td>設定${best + 1}（${(est.total[best] * 100).toFixed(0)}%）</td></tr>
        <tr><td>正解の設定の確率</td><td>${(est.total[setting] * 100).toFixed(1)}%</td></tr></table>`;
      $('answer').hidden = false;
      return;
    }
    const n = st.normal;
    const vis = posterior(visP, [bbCount, rbCount, st.vis.PL, st.vis.CHRB], Math.max(n, 1), hallPrior);
    const best = vis.indexOf(Math.max(...vis));
    $('answer-body').innerHTML = `<p>この台の設定は <span class="big">設定${setting + 1}</span>${hidden ? `（店の配分：${(HALLS[hall] ?? HALLS.even).name}）` : '（指定）'}</p>
      <table><tr><td>総ゲーム数</td><td>${gamesPlayed}</td></tr><tr><td>BIG / REG</td><td>${bbCount} / ${rbCount}</td></tr><tr><td>差枚</td><td>${diff()}</td></tr>
      <tr><td>見える情報での推測</td><td>設定${best + 1}（${(vis[best] * 100).toFixed(0)}%）</td></tr>
      <tr><td>正解の設定の確率</td><td>${(vis[setting] * 100).toFixed(1)}%</td></tr></table>`;
    $('answer').hidden = false;
  };
  $('finish-btn').addEventListener('click', showAnswer);
  $('answer-close').addEventListener('click', () => ($('answer').hidden = true));
  const newMachine = (set: string, hallId = hall) => {
    if (gamesPlayed > 0) {
      try {
        const h = JSON.parse(store.get('rs.history') ?? '[]');
        h.unshift({ at: new Date().toLocaleString(), machine: machineKey, games: gamesPlayed, setting: setting + 1, hidden, hall, bb: bbCount, rb: rbCount, ats: atLog.length, diff: diff() });
        store.set('rs.history', JSON.stringify(h.slice(0, 50)));
      } catch {
        /* ignore */
      }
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
    location.href = u.toString();
  };
  $('answer-new').addEventListener('click', () => newMachine(fixedSetting ? String(fixedSetting) : ''));

  // --- settings dialog
  $<HTMLSelectElement>('hall').innerHTML = Object.entries(HALLS)
    .map(([k, h]) => `<option value="${k}">${h.name}（${h.w.map((x) => Math.round((x / h.w.reduce((a, b) => a + b, 0)) * 100)).join('/')}%）</option>`)
    .join('');
  const themeSel = $<HTMLSelectElement>('theme');
  themeSel.innerHTML = skin.themes.map((t, i) => `<option value="${i}">${t.id}：${t.name}</option>`).join('');
  const machineSel = $<HTMLSelectElement>('machine');
  $<HTMLSelectElement>('wait').innerHTML = WAIT_CHOICES.map((ms) => `<option value="${ms}">${ms === WAIT_MS ? '4.1秒（標準）' : ms ? `${ms / 1000}秒` : 'なし'}</option>`).join('');
  machineSel.innerHTML = Object.entries(MACHINES).map(([k, m]) => `<option value="${k}">${m.name}</option>`).join('');
  const openSettings = () => {
    machineSel.value = machineKey;
    $<HTMLSelectElement>('set-mode').value = fixedSetting ? String(fixedSetting) : '';
    $<HTMLInputElement>('yen').checked = money.yen;
    $<HTMLInputElement>('lend').value = String(money.lend);
    $<HTMLInputElement>('exch').value = String(money.exch);
    $<HTMLInputElement>('offset').value = String(offset);
    $<HTMLInputElement>('slow').checked = physics.practiceSpeed !== 1;
    const waitSel = $<HTMLSelectElement>('wait');
    if (![...waitSel.options].some((o) => o.value === String(waitMs))) waitSel.add(new Option(`${waitMs / 1000}秒（URL指定）`, String(waitMs)));
    waitSel.value = String(waitMs);
    $<HTMLInputElement>('mute').checked = sound.muted;
    themeSel.value = String(themeIndex);
    $<HTMLSelectElement>('hall').value = hall;
    $('settings').hidden = false;
  };
  $('settings-btn').addEventListener('click', openSettings);
  $('about-open').addEventListener('click', () => ($('about').hidden = false));
  $('about-close').addEventListener('click', () => ($('about').hidden = true));
  $('settings-close').addEventListener('click', () => ($('settings').hidden = true));
  $('settings-apply').addEventListener('click', async () => {
    money.yen = $<HTMLInputElement>('yen').checked;
    money.lend = Math.max(1, Number($<HTMLInputElement>('lend').value) || 46);
    money.exch = Math.max(0.1, Number($<HTMLInputElement>('exch').value) || 5.6);
    store.set('rs.yen', money.yen ? '1' : '0');
    store.set('rs.lend', String(money.lend));
    store.set('rs.exch', String(money.exch));
    offset = Number($<HTMLInputElement>('offset').value) || 0;
    store.set('rs.offset', String(offset));
    physics.practiceSpeed = $<HTMLInputElement>('slow').checked ? 0.5 : 1;
    waitMs = Number($<HTMLSelectElement>('wait').value);
    store.set('rs.wait', String(waitMs));
    sound.apply({ muted: $<HTMLInputElement>('mute').checked });
    const ti = Number(themeSel.value);
    if (ti !== themeIndex) {
      themeIndex = ti;
      store.set(THEME_KEY, String(ti));
      await cab.setTheme(ti);
      if (lcd) lcd.setTheme(RUBY_THEMES[ti]);
    }
    $('settings').hidden = true;
    hud();
    if (machineSel.value !== machineKey) {
      const u = new URL(location.href);
      for (const k of ['seed', 'set', 'hall']) u.searchParams.delete(k);
      if (machineSel.value === 'm1') u.searchParams.delete('m');
      else u.searchParams.set('m', machineSel.value);
      location.href = u.toString();
      return;
    }
    const want = $<HTMLSelectElement>('set-mode').value;
    const wantHall = $<HTMLSelectElement>('hall').value;
    if (want !== (fixedSetting ? String(fixedSetting) : '') || wantHall !== hall) newMachine(want, wantHall);
  });
  // views cycle: close-up → whole cabinet → the data counter on top
  const VIEW_NEXT: Record<View, [View, string]> = { focus: ['full', '台上表示'], full: ['counter', '拡大表示'], counter: ['focus', '全体表示'] };
  $('view-btn').addEventListener('click', () => {
    const [next, labelNext] = VIEW_NEXT[viewMode];
    viewMode = next;
    cab.setView(viewMode);
    showNav();
    $('view-btn').querySelector('span')!.textContent = labelNext;
    ctrDirty = true;
  });
  $('seed').textContent = String(seed);

  // --- input latency calibration: tap in rhythm with a moving line, so reaction time cancels out
  {
    const PERIOD = 750;
    const BEATS = 20;
    const SKIP = 4;
    const cv = $<HTMLCanvasElement>('calib-canvas');
    const pad = $('calib-pad');
    let t0 = 0;
    let running = false;
    let taps: number[] = [];
    let result = 0;
    const draw = (now: number) => {
      if ($('calib').hidden) {
        running = false;
        return;
      }
      const dpr = Math.min(devicePixelRatio, 2);
      if (cv.width !== cv.clientWidth * dpr) {
        cv.width = cv.clientWidth * dpr;
        cv.height = cv.clientHeight * dpr;
      }
      const g = cv.getContext('2d')!;
      g.clearRect(0, 0, cv.width, cv.height);
      g.fillStyle = '#e3102c';
      g.fillRect(cv.width / 2 - 2 * dpr, 0, 4 * dpr, cv.height);
      if (running) {
        const ph = (((now - t0) % PERIOD) + PERIOD) % PERIOD / PERIOD; // 0 at the beat
        const x = cv.width / 2 + (ph < 0.5 ? ph : ph - 1) * cv.width;
        g.fillStyle = '#ffffff';
        g.fillRect(x - 3 * dpr, 6 * dpr, 6 * dpr, cv.height - 12 * dpr);
        if (now - t0 > PERIOD * (BEATS + 1)) finish();
      }
      requestAnimationFrame(draw);
    };
    const finish = () => {
      running = false;
      const use = taps.slice(SKIP).sort((a, b) => a - b);
      if (use.length < 8) {
        $('calib-result').textContent = `タップが少なすぎます（${use.length}回）。やり直してください。`;
        return;
      }
      result = Math.round(use[Math.floor(use.length / 2)]);
      const spread = Math.round(use[Math.floor(use.length * 0.75)] - use[Math.floor(use.length * 0.25)]);
      $('calib-result').textContent = `ずれの中央値 ${result}ms（ばらつき ±${Math.round(spread / 2)}ms）。プラスはタップが遅れて届くことを表します。`;
      ($('calib-apply') as HTMLButtonElement).disabled = false;
    };
    const start = () => {
      taps = [];
      result = 0;
      ($('calib-apply') as HTMLButtonElement).disabled = true;
      $('calib-result').textContent = '';
      t0 = performance.now() + 1000;
      running = true;
    };
    const tap = (ts: number) => {
      if (!running) return;
      const k = Math.round((ts - t0) / PERIOD);
      if (k < 0 || k > BEATS) return;
      taps.push(ts - (t0 + k * PERIOD));
      pad.classList.add('hit');
      setTimeout(() => pad.classList.remove('hit'), 80);
    };
    pad.addEventListener('touchstart', (e) => (tap(e.timeStamp), e.preventDefault()), { passive: false });
    pad.addEventListener('mousedown', (e) => tap(e.timeStamp));
    window.addEventListener('keydown', (e) => {
      if (!$('calib').hidden && e.key === ' ') {
        tap(e.timeStamp);
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
    $('calib-open').addEventListener('click', () => {
      $('calib').hidden = false;
      start();
      requestAnimationFrame(draw);
    });
    $('calib-restart').addEventListener('click', start);
    $('calib-close').addEventListener('click', () => ($('calib').hidden = true));
    $('calib-apply').addEventListener('click', () => {
      $<HTMLInputElement>('offset').value = String(result);
      $('calib').hidden = true;
    });
  }

  // --- auto play (normal speed; random timing, so small roles can be missed)
  let auto = false;
  let autoNext = 0;
  let autoReel = 0;
  $('auto').addEventListener('click', () => {
    sound.unlock();
    auto = !auto;
    $('auto').setAttribute('aria-pressed', String(auto));
    $('auto').querySelector('span')!.textContent = auto ? 'オート中' : 'オート';
  });
  const autoTick = (t: number) => {
    if (!auto || t < autoNext) return;
    if (state === 'idle') {
      lever(t);
      autoReel = 0;
      autoNext = t + 200;
    } else if (state === 'spinning' && spinReady(t)) {
      // follows the navigation when there is one, otherwise left to right
      const reel = navNow ? navNow.indexOf(stopsDone + 1) : autoReel;
      autoReel++;
      stop(reel, t);
      autoNext = t + 180 + Math.random() * 260;
    }
  };

  // --- motion tuning
  const knobs: { key: keyof typeof physics; label: string; min: number; max: number; step: number; unit: string }[] = [
    { key: 'accelMs', label: '回り始めの加速', min: 80, max: 900, step: 10, unit: 'ms' },
    { key: 'decelSteps', label: '止まる前の減速', min: 0, max: 7, step: 0.5, unit: 'step' },
    { key: 'ringSteps', label: '停止時の揺れ', min: 0, max: 8, step: 0.25, unit: 'step' },
    { key: 'ringPeriodMs', label: '揺れの周期', min: 20, max: 140, step: 2, unit: 'ms' },
    { key: 'ringDecayMs', label: '揺れの収まり', min: 5, max: 80, step: 1, unit: 'ms' },
  ];
  const mmPerStep = (2 * Math.PI * 125) / physics.stepsPerRev;
  const note = () => {
    const worst = ((24 + 4 * 24) + physics.decelSteps) / ((physics.rpm / 60000) * physics.stepsPerRev);
    $('tune-note').textContent = `1ステップ ≒ ${mmPerStep.toFixed(2)}mm（リール直径250mm想定）。押してから止まるまで最長 ${worst.toFixed(0)}ms（規則は190ms以内）`;
    $('tune-note').style.color = worst > 190 ? '#ff8a9b' : '';
  };
  const rows = $('tune-rows');
  for (const k of knobs) {
    const lab = document.createElement('label');
    lab.innerHTML = `<span>${k.label}</span><input type="range" min="${k.min}" max="${k.max}" step="${k.step}"><output></output>`;
    const input = lab.querySelector('input')!;
    const out = lab.querySelector('output')!;
    const sync = () => {
      input.value = String(physics[k.key]);
      out.textContent = `${physics[k.key]}${k.unit === 'step' ? '' : k.unit}`;
    };
    input.addEventListener('input', () => {
      (physics[k.key] as number) = Number(input.value);
      sync();
      note();
      const { practiceSpeed: _ps, ...save } = physics;
      store.set('rs.physics', JSON.stringify(save));
    });
    sync();
    rows.appendChild(lab);
    (lab as unknown as { sync: () => void }).sync = sync;
  }
  note();
  const showTune = (on: boolean) => {
    $('tune').hidden = !on;
    document.body.classList.toggle('tuning', on);
  };
  $('tune-open').addEventListener('click', () => showTune(true));
  $('tune-close').addEventListener('click', () => showTune(false));
  $('tune-reset').addEventListener('click', () => {
    Object.assign(physics, DEFAULT_PHYSICS, { practiceSpeed: physics.practiceSpeed });
    store.set('rs.physics', '{}');
    rows.querySelectorAll('label').forEach((l) => (l as unknown as { sync: () => void }).sync());
    note();
  });
  $('tune-copy').addEventListener('click', () => {
    const text = knobs.map((k) => `${k.label}: ${physics[k.key]}${k.unit}`).join('\n');
    navigator.clipboard?.writeText(text).then(
      () => ($('tune-copy').textContent = 'コピーしました'),
      () => ($('tune-copy').textContent = 'コピーできません'),
    );
  });

  // --- frame loop (no per-frame allocations: cached colours, change-only updates)
  const C_OFF = new THREE.Color('#727584');
  const C_WHITE = new THREE.Color('#ffffff');
  const C_BLUE = new THREE.Color('#4fa3ff');
  const C_GREEN = new THREE.Color('#7dff7a');
  const C_RED = new THREE.Color('#ff5a5a');
  const plateState: Record<string, boolean> = {};
  const setPlate = (k: string, on: boolean, c: THREE.Color) => {
    if (plateState[k] === on) return;
    plateState[k] = on;
    cab.lamps[k].color.copy(on ? c : C_OFF);
  };
  let toastShown = false;
  let fpsShown = '';
  const fpsEl = $('fps');
  fpsEl.textContent = ' ';
  const clock = () => performance.now();
  let fpsFrames = 0;
  let fpsT = clock();
  const lcdView: LcdFrame = { stage: { kind: 'normal', scene: 0 }, set: 0, setLeft: 0, gapLeft: 0, net: 0, czLeft: 0, czGames: spec.at?.cz.games ?? 0, nav: null, stopped, stopsDone: 0, end: null };
  Object.assign(window, { __lcdView: lcdView, __lcdCanvas: cab.lcd?.canvas, __lcd: lcd }); // for automated checks
  const loop = () => {
    const t = clock();
    fpsFrames++;
    if (t - fpsT >= 1000) {
      const f = `${Math.round((fpsFrames * 1000) / (t - fpsT))}fps`;
      if (f !== fpsShown) {
        fpsShown = f;
        fpsEl.firstChild!.nodeValue = f;
      }
      fpsFrames = 0;
      fpsT = t;
    }
    motions.forEach((m, i) => {
      cab.reels[i].rotation.x = (m.position(t) / physics.stepsPerRev) * Math.PI * 2;
    });
    if (state === 'settling' && motions.every((m) => m.phase === 'stopped')) finish();
    const canStop = state === 'spinning' && spinReady(t);
    // with navigation only the next reel's button is fully lit
    cab.stopLeds.forEach((l, i) => (l.emissiveIntensity = canStop && !stopped[i] ? (navNow && navNow[i] !== stopsDone + 1 ? 0.25 : 2.2) : 0));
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
    setPlate('1BET', betLit || betPlaced >= 1, C_WHITE);
    setPlate('2BET', betLit || betPlaced >= 2, C_WHITE);
    setPlate('3BET', betLit || betPlaced >= 3, C_WHITE);
    setPlate('REPLAY', replayGame, C_BLUE);
    setPlate('START', ready, C_GREEN);
    setPlate('WAIT', state === 'waiting', C_RED);
    cab.tick(t);
    if (lcd && at && dir) {
      lcdView.stage = dir.stage;
      lcdView.set = at.set;
      lcdView.setLeft = at.setLeft;
      lcdView.gapLeft = at.gapLeft;
      lcdView.net = atRun ? atRun.net : 0;
      lcdView.czLeft = at.czLeft;
      lcdView.nav = state === 'idle' ? null : navNow;
      lcdView.stopsDone = stopsDone;
      lcdView.end = lcdState.end;
      lcd.update(t, lcdView);
      lcd.render(cab.renderer);
      // 指示モニタ: the navigation also on the payout display (code = stop order number, 仮の書式)
      if (navNow && state !== 'idle' && navOrder >= 0) cab.payout.set(`-${navOrder + 1}`);
    }
    autoTick(t);
    cab.lamp.emissiveIntensity = lampOn ? 3.2 + 0.4 * Math.sin(t / 90) : 0;
    const lk = (t - leverKick) / 160;
    cab.lever.rotation.x = lk < 1 ? 0.45 * Math.sin(Math.PI * lk) : 0;
    for (let i = pressed.length - 1; i >= 0; i--) {
      const p = pressed[i];
      p.obj.position.z = t < p.until ? 2 : 5;
      if (t >= p.until) pressed.splice(i, 1);
    }
    ctrFrame(t);
    cab.renderer.render(cab.scene, cab.camera);
    requestAnimationFrame(loop);
  };
  // --- restore a saved session by replaying its presses through the engine
  if (saved?.log) {
    restoring = true;
    const L = saved.log;
    let last: number[] | undefined;
    for (let g = 0; g + 6 <= L.length; g += 6) {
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
    restoring = false;
    sound.scene(musicScene());
    if (last) motions.forEach((m, i) => m.setRestSlot(indexToSlot(last![i], n)));
    lampOn = !isAt && machine.held !== 0;
    toast = '';
  }
  ctrRec.today.hits.forEach((h, i) => (h.time = ctrTimes[i]));
  window.addEventListener('resize', () => (cab.resize(), showNav()));
  hud();
  loop();
  $('loading').remove();
}

const notice = $('notice');
try {
  if (localStorage.getItem('rs.notice') === '1') notice.remove();
} catch {
  /* show */
}
$('notice-ok')?.addEventListener('click', () => {
  store.set('rs.notice', '1');
  notice.remove();
});
// Cookie-free Cloudflare Web Analytics, only when a token is given at build time (VITE_CF_BEACON_TOKEN)
{
  const token = import.meta.env.VITE_CF_BEACON_TOKEN as string | undefined;
  if (token) {
    const sc = document.createElement('script');
    sc.defer = true;
    sc.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    sc.dataset.cfBeacon = JSON.stringify({ token });
    document.head.appendChild(sc);
  }
}
void main();
