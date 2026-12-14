import * as THREE from 'three';
import { eventProbs, INTERNAL_EVENTS, posterior, VISIBLE_EVENTS } from '../engine/estimate.ts';
import { CompiledMachine, Machine } from '../engine/machine.ts';
import { Rng } from '../engine/rng.ts';
import { makeM1 } from '../machines/m1.ts';
import { M1_PARAMS } from '../machines/m1-final.ts';
import { Sound } from './audio.ts';
import { DEFAULT_PHYSICS, indexToSlot, ReelMotion, slotToIndex } from './physics.ts';
import { THEMES } from './art.ts';
import { buildCabinet } from './cabinet.ts';
import { drawTape } from './symbols.ts';

/** hall setting distributions (weights for settings 1..6) */
export const HALLS: Record<string, { name: string; w: number[] }> = {
  even: { name: '均等', w: [1, 1, 1, 1, 1, 1] },
  low: { name: '低設定中心', w: [55, 22, 10, 6, 4, 3] },
  normal: { name: '標準', w: [38, 24, 15, 10, 7, 6] },
  event: { name: 'イベント日', w: [18, 14, 14, 14, 18, 22] },
};
const SESSION_KEY = 'rs.session';
const WAIT_MS = 4100; // minimum game interval (interpretation standard; tunable)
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
  const spec = makeM1(M1_PARAMS);
  const cm = new CompiledMachine(spec);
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
  /** lamp timing is a pure function of the game number, so replaying a saved session reproduces it */
  const lampAtLever = (g: number) => new Rng((seed ^ Math.imul(g + 1, 0x9e3779b1)) >>> 0).next() / 4294967296 < LAMP_AT_LEVER;

  const tapes = await Promise.all(spec.reels.map((s) => drawTape(s)));
  const canvas = $<HTMLCanvasElement>('view');
  const pays = Object.fromEntries(spec.roles.map((r) => [r.id, String(r.pay)]));
  const cab = await buildCabinet(canvas, tapes, pays);
  let themeIndex = Number(store.get('rs.theme') ?? 0) % THEMES.length;
  if (themeIndex) await cab.setTheme(THEMES[themeIndex]);
  const sound = new Sound();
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
  const visP = eventProbs(spec, VISIBLE_EVENTS);
  const intP = eventProbs(spec, INTERNAL_EVENTS);
  const entryMasks = spec.lottery.map((e) => ({ mask: cm.reels.mask(e.roles), roles: e.roles }));
  const roleBit = (id: string) => cm.reels.mask([id]);
  let gamesPlayed = 0;
  let bbCount = 0;
  let rbCount = 0;
  let lastStart = -Infinity;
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
    $('bb').textContent = String(bbCount);
    $('rb').textContent = String(rbCount);
    $('mode').textContent = machine.mode === 'BB' ? 'BIG中' : machine.mode === 'RB' ? 'REG中' : state === 'waiting' ? 'ウェイト中' : '';
    cab.credit.set(String(credit));
    cab.games.set(String(gamesPlayed));
  };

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
    if (r.newBonus) {
      if (lampAtLever(gamesPlayed)) setLamp(true);
      else lampAfterStop = true;
    }
    return true;
  };

  const lever = (t: number) => {
    sound.unlock();
    if (state !== 'idle') return;
    if (!startGame()) return;
    sound.lever();
    leverKick = t;
    const startAt = Math.max(t, lastStart + WAIT_MS);
    state = 'waiting';
    hud();
    const begin = () => {
      lastStart = performance.now();
      for (const m of motions) m.start(lastStart);
      stopped.fill(false);
      stopsDone = 0;
      state = 'spinning';
      sound.spinStart();
      hud();
    };
    if (startAt <= t) begin();
    else setTimeout(begin, startAt - t);
  };

  /** stop buttons work once every still-spinning reel has reached constant speed */
  const spinReady = (t: number) => motions.every((x) => x.phase !== 'spinning' || x.isConstant(t));

  const stop = (i: number, t: number) => {
    sound.unlock();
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
    press(cab.stopButtons[i], performance.now());
    setTimeout(() => sound.stop(i), Math.max(0, restAt - performance.now()));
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
      credit += res.pay;
      if (credit > 50) {
        medals += credit - 50;
        credit = 50;
      }
      if (!restoring) {
        cab.payout.set(String(res.pay));
        sound.pay(res.pay);
      }
    } else if (!restoring) cab.payout.set('');
    if (res.completed & cm.replayMask) {
      replayGame = true;
      if (!restoring) sound.replay();
    }
    if (lampAfterStop) setLamp(true);
    if (res.mode === 'normal') {
      st.normal++;
      st.sinceBonus++;
      for (const id of ['PL', 'CH', 'SU', 'BL', 'RP'] as const) if (res.completed & roleBit(id)) st.vis[id]++;
      if (curNewBonus && res.completed & roleBit('CH')) cherryWithNewBonus = true;
      if (curNewBonus) pendingCherry = cherryWithNewBonus;
      const entry = entryMasks.find((e) => e.mask === res.drawn);
      if (entry) for (const ev of INTERNAL_EVENTS) if (ev.match(entry.roles)) st.internal[ev.id]++;
    }
    if (bonusDone) {
      setLamp(false);
      const type = bonusDone & cm.bbMask ? 'BIG' : 'REG';
      if (type === 'BIG') bbCount++;
      else rbCount++;
      if (pendingCherry) st.vis[type === 'BIG' ? 'CHBB' : 'CHRB']++;
      st.hist.unshift({ type, at: st.sinceBonus, cherry: pendingCherry });
      st.sinceBonus = 0;
      pendingCherry = false;
    }
    st.slump.push(diff());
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
    else return;
    e.preventDefault();
  });

  // --- data panel
  const frac = (k: number, n: number) => (k > 0 ? `1/${(n / k).toFixed(1)}` : '-');
  const renderData = () => {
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
        h.unshift({ at: new Date().toLocaleString(), games: gamesPlayed, setting: setting + 1, hidden, hall, bb: bbCount, rb: rbCount, diff: diff() });
        store.set('rs.history', JSON.stringify(h.slice(0, 50)));
      } catch {
        /* ignore */
      }
    }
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
  themeSel.innerHTML = THEMES.map((t, i) => `<option value="${i}">${t.id}：${t.name}</option>`).join('');
  const openSettings = () => {
    $<HTMLSelectElement>('set-mode').value = fixedSetting ? String(fixedSetting) : '';
    $<HTMLInputElement>('yen').checked = money.yen;
    $<HTMLInputElement>('lend').value = String(money.lend);
    $<HTMLInputElement>('exch').value = String(money.exch);
    $<HTMLInputElement>('offset').value = String(offset);
    $<HTMLInputElement>('slow').checked = physics.practiceSpeed !== 1;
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
    sound.muted = $<HTMLInputElement>('mute').checked;
    const ti = Number(themeSel.value);
    if (ti !== themeIndex) {
      themeIndex = ti;
      store.set('rs.theme', String(ti));
      await cab.setTheme(THEMES[ti]);
    }
    $('settings').hidden = true;
    hud();
    const want = $<HTMLSelectElement>('set-mode').value;
    const wantHall = $<HTMLSelectElement>('hall').value;
    if (want !== (fixedSetting ? String(fixedSetting) : '') || wantHall !== hall) newMachine(want, wantHall);
  });
  let full = false;
  $('view-btn').addEventListener('click', () => {
    full = !full;
    cab.setView(full ? 'full' : 'focus');
    $('view-btn').textContent = full ? '寄って表示' : '全体を表示';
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
    $('auto').textContent = auto ? 'オート：入' : 'オート：切';
  });
  const autoTick = (t: number) => {
    if (!auto || t < autoNext) return;
    if (state === 'idle') {
      lever(t);
      autoReel = 0;
      autoNext = t + 200;
    } else if (state === 'spinning' && spinReady(t)) {
      stop(autoReel++, t);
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
  const C_OFF = new THREE.Color('#333333');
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
  let fpsShown = '';
  const fpsEl = $('fps');
  fpsEl.textContent = ' ';
  const clock = () => performance.now();
  let fpsFrames = 0;
  let fpsT = clock();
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
    cab.stopLeds.forEach((l, i) => (l.emissiveIntensity = canStop && !stopped[i] ? 2.2 : 0));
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
    autoTick(t);
    cab.lamp.emissiveIntensity = lampOn ? 3.2 + 0.4 * Math.sin(t / 90) : 0;
    const lk = (t - leverKick) / 160;
    cab.lever.rotation.x = lk < 1 ? -0.45 * Math.sin(Math.PI * lk) : 0;
    for (let i = pressed.length - 1; i >= 0; i--) {
      const p = pressed[i];
      p.obj.position.z = t < p.until ? 2 : 5;
      if (t >= p.until) pressed.splice(i, 1);
    }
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
    if (last) motions.forEach((m, i) => m.setRestSlot(indexToSlot(last![i], n)));
    lampOn = machine.held !== 0;
  }
  window.addEventListener('resize', cab.resize);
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
