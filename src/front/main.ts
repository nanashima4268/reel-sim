import * as THREE from 'three';
import { CompiledMachine, Machine } from '../engine/machine.ts';
import { Rng } from '../engine/rng.ts';
import { makeM1 } from '../machines/m1.ts';
import { M1_PARAMS } from '../machines/m1-final.ts';
import { Sound } from './audio.ts';
import { DEFAULT_PHYSICS, ReelMotion, slotToIndex } from './physics.ts';
import { THEMES } from './art.ts';
import { buildCabinet } from './cabinet.ts';
import { drawTape } from './symbols.ts';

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
  const seed = Number(params.get('seed') ?? crypto.getRandomValues(new Uint32Array(1))[0]);
  const spec = makeM1(M1_PARAMS);
  const cm = new CompiledMachine(spec);
  const setupRng = new Rng(seed ^ 0x5a5a5a5a);
  const setting = setupRng.int(6);
  const machine = new Machine(cm, setting, new Rng(seed));
  const fxRng = new Rng(seed ^ 0x13579bdf);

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

  let medals = 1000;
  let credit = 0;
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
  let offset = Number(params.get('offset') ?? store.get('rs.offset') ?? 0);
  const pressed: { obj: THREE.Object3D; until: number }[] = [];

  const hud = () => {
    $('medals').textContent = String(medals + credit);
    $('games').textContent = String(gamesPlayed);
    $('bb').textContent = String(bbCount);
    $('rb').textContent = String(rbCount);
    $('mode').textContent = machine.mode === 'BB' ? 'BIG中' : machine.mode === 'RB' ? 'REG中' : state === 'waiting' ? 'ウェイト中' : '';
    cab.credit.set(String(credit));
    cab.games.set(String(gamesPlayed));
  };

  const fillCredit = () => {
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
    sound.bet();
    hud();
    return true;
  };

  const press = (obj: THREE.Object3D, now: number) => {
    const cap = obj.getObjectByName('cap');
    if (cap) pressed.push({ obj: cap, until: now + 90 });
  };

  const lever = (t: number) => {
    sound.unlock();
    if (state !== 'idle') return;
    if (!replayGame && !placeBet()) return;
    sound.lever();
    leverKick = t;
    const r = machine.begin();
    gamesPlayed++;
    lampAfterStop = false;
    if (r.newBonus) {
      if (fxRng.next() / 4294967296 < LAMP_AT_LEVER) setLamp(true);
      else lampAfterStop = true;
    }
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

  const stop = (i: number, t: number) => {
    sound.unlock();
    if (state !== 'spinning' || stopped[i]) return;
    const m = motions[i];
    if (!motions.every((x) => x.phase !== 'spinning' || x.isConstant(t))) return;
    const pressSlot = m.pressSlot(t);
    const pressIndex = slotToIndex(pressSlot, n);
    const q = machine.stopReel(i, pressIndex);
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
    betPlaced = 0;
    replayGame = false;
    const bonusDone = res.completed & cm.bonusMask;
    if (res.pay > 0) {
      credit += res.pay;
      if (credit > 50) {
        medals += credit - 50;
        credit = 50;
      }
      cab.payout.set(String(res.pay));
      sound.pay(res.pay);
    } else cab.payout.set('');
    if (res.completed & cm.replayMask) {
      replayGame = true;
      sound.replay();
    }
    if (lampAfterStop) setLamp(true);
    if (bonusDone) {
      setLamp(false);
      if (bonusDone & cm.bbMask) bbCount++;
      else rbCount++;
    }
    state = 'idle';
    hud();
  };

  const setLamp = (on: boolean) => {
    if (on && !lampOn) sound.lamp();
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

  // --- panel controls
  $('slow').addEventListener('click', () => {
    physics.practiceSpeed = physics.practiceSpeed === 1 ? 0.5 : 1;
    $('slow').textContent = physics.practiceSpeed === 1 ? '低速練習：切' : '低速練習：入';
  });
  $('mute').addEventListener('click', () => {
    sound.muted = !sound.muted;
    $('mute').textContent = sound.muted ? '音：切' : '音：入';
  });
  const themeBtn = $('theme');
  themeBtn.textContent = `配色 ${THEMES[themeIndex].id}`;
  themeBtn.addEventListener('click', async () => {
    themeIndex = (themeIndex + 1) % THEMES.length;
    store.set('rs.theme', String(themeIndex));
    themeBtn.textContent = `配色 ${THEMES[themeIndex].id}`;
    await cab.setTheme(THEMES[themeIndex]);
  });
  let full = false;
  $('view-btn').addEventListener('click', () => {
    full = !full;
    cab.setView(full ? 'full' : 'focus');
    $('view-btn').textContent = full ? '寄って表示' : '全体を表示';
  });
  $('reveal').addEventListener('click', () => {
    $('reveal').textContent = `設定 ${setting + 1}`;
  });
  const offIn = $<HTMLInputElement>('offset');
  offIn.value = String(offset);
  offIn.addEventListener('change', () => {
    offset = Number(offIn.value) || 0;
    store.set('rs.offset', String(offset));
  });
  $('seed').textContent = String(seed);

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

  // --- frame loop
  const clock = () => performance.now();
  let fpsFrames = 0;
  let fpsT = clock();
  const loop = () => {
    const t = clock();
    fpsFrames++;
    if (t - fpsT >= 1000) {
      $('fps').textContent = `${Math.round((fpsFrames * 1000) / (t - fpsT))}fps`;
      fpsFrames = 0;
      fpsT = t;
    }
    motions.forEach((m, i) => {
      cab.reels[i].rotation.x = (m.position(t) / physics.stepsPerRev) * Math.PI * 2;
    });
    if (state === 'settling' && motions.every((m) => m.phase === 'stopped')) finish();
    const canStop = state === 'spinning' && motions.every((m) => m.isConstant(t));
    cab.stopLeds.forEach((l, i) => (l.emissiveIntensity = canStop && !stopped[i] ? 2.2 : 0));
    cab.betLed.emissiveIntensity = state === 'idle' && !replayGame && betPlaced === 0 ? 1.6 : 0;
    const ready = state === 'idle' && (replayGame || betPlaced > 0);
    cab.lamps['1BET'].color.set(replayGame || betPlaced >= 1 || state === 'spinning' ? '#ffffff' : '#333333');
    cab.lamps['2BET'].color.set(replayGame || betPlaced >= 2 || state === 'spinning' ? '#ffffff' : '#333333');
    cab.lamps['3BET'].color.set(replayGame || betPlaced >= 3 || state === 'spinning' ? '#ffffff' : '#333333');
    cab.lamps.REPLAY.color.set(replayGame ? '#4fa3ff' : '#333333');
    cab.lamps.START.color.set(ready ? '#7dff7a' : '#333333');
    cab.lamps.WAIT.color.set(state === 'waiting' ? '#ff5a5a' : '#333333');
    cab.tick(t);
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
void main();
