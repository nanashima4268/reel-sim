/**
 * A pachinko machine's page: the machine in the round with the real balls and draws. Reached only by its address
 * (?m=p1) until the machine is finished (docs/plans/pachinko.md): the big wins are still to come.
 */
import { TICKS } from '../../engine/pachi/game.ts';
import { TUNING } from '../../engine/pachi/physics.ts';
import { Purse } from '../../engine/pachi/purse.ts';
import { Table } from '../../engine/pachi/table.ts';
import { proof } from '../../machines/p1-proof.ts';
import type { PACHI } from '../../machines/names.ts';
import { PACHI_MACHINES } from '../../machines/registry.ts';
import { actions, applyThemeAttributes } from '../../ui/bridge.ts';
import '../../ui/theme.css';
import { LIGHT_TEXT, SLOW_MS, step, tell } from '../boot.ts';
import { SURROUNDINGS } from '../graphics.ts';
import { atRest, lenderType } from '../lender-screen.ts';
import { Pace, STEPS } from '../pace.ts';
import { bindView } from '../view-control.ts';
import { PachiLcd } from './lcd/picture.ts';
import type { PachiView } from './eye.ts';
import { bindHands } from './hands.ts';
import { buildPhotoCabinet } from './photo-cabinet.ts';
import { PHOTO } from './photo-place.ts';
import { PachiSound } from './sound.ts';
import { TrayBalls } from './tray-balls.ts';

/** play is judged in stretches as long as a slot machine's game, and the quality settled after each */
const STRETCH_MS = 4000;
/** nothing moves but the ice and the sea: under one frame at 60 fps, over one at 120 */
const IDLE_MS = 12;

export async function main(key: string) {
  const machine = PACHI_MACHINES[key as (typeof PACHI)[number]];
  const board = machine.board();
  const seed = Number(new URLSearchParams(location.search).get('seed') ?? crypto.getRandomValues(new Uint32Array(1))[0]);
  const table = new Table(board, machine.spec, seed, 0.006);
  const purse = (table.purse = new Purse());
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  // the legends are painted once: their face has to be there
  await Promise.allSettled([document.fonts.load('16px PanelUI', '玉貸返却'), document.fonts.load('700 16px Gauge', '0'), lenderType()]);
  await step(0.05, '台と店内を組み立て中');
  const lcd = new PachiLcd(machine.omens, seed, matchMedia('(prefers-reduced-motion: reduce)').matches);
  await lcd.load();
  // the machine as it was photographed (decision 0043). ?photo=<where other photographs are> is for tools
  const cab = await buildPhotoCabinet(canvas, board, lcd, new URLSearchParams(location.search).get('photo') ?? `./${PHOTO}`, (x) => tell(0.05 + 0.4 * x));

  // the page round the machine, in the look of the slot machines' (docs/specs/ui.md); its panels come at stage 6
  applyThemeAttributes('p1', 'A');
  const root = document.createElement('div');
  root.innerHTML = `
    <header class="pointer-events-none fixed top-[calc(env(safe-area-inset-top)+12px)] left-[calc(env(safe-area-inset-left)+12px)] z-[6] phone:right-3">
      <dl class="float flex items-end gap-5 rounded-xl px-4 py-2 whitespace-nowrap phone:justify-between phone:gap-2">
        ${['差玉', '持ち玉', '計数', '回転'].map((name, i) => `<div><dt class="text-xs text-muted-foreground">${name}</dt><dd class="font-gauge ${i ? 'text-xl' : 'text-[28px]'} leading-none">0</dd></div>`).join('')}
      </dl>
    </header>
    <div class="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+12px)] left-[calc(env(safe-area-inset-left)+12px)] z-[5] grid justify-items-start gap-2 phone:right-3 phone:justify-items-center">
      <p role="status" class="float rounded-lg px-3 py-2 text-sm" hidden></p>
      <div class="pointer-events-auto flex gap-2">
        ${['10,000円入れる（仮）', '計算を確認', '音'].map((name) => `<button type="button" class="float h-11 touch-manipulation rounded-lg px-4 text-xs whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground active:bg-card">${name}</button>`).join('')}
      </div>
    </div>`;
  const figures = [...root.querySelectorAll('dd')];
  const status = root.querySelector('p')!;
  // the first stands in for the lending unit until there is one (docs/plans/pachinko.md)
  const [note, button, voice] = root.querySelectorAll('button');
  let proved = '';
  const check = () => {
    const t0 = performance.now();
    const r = proof();
    const result = { ...r, ms: Math.round(performance.now() - t0) };
    proved = `${r.balls}玉　番号 ${r.hash}　${result.ms}ミリ秒`;
    return result;
  };
  button.addEventListener('click', check);
  (window as unknown as { __proof?: unknown }).__proof = check;
  const trays = new TrayBalls();
  const sound = new PachiSound({ get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) });
  // browsers let a page sound only after a touch
  for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => sound.unlock(), true);
  const nameVoice = () => (voice.textContent = sound.muted ? '音を出す' : '音を消す');
  nameVoice();
  voice.addEventListener('click', () => {
    sound.muted = !sound.muted;
    nameVoice();
    if (!sound.muted) sound.play('confirm');
  });
  if (new URLSearchParams(location.search).get('soundlog')) {
    const soundLog: { t: number; cue: string }[] = [];
    (window as unknown as { __soundLog?: unknown }).__soundLog = soundLog;
    sound.trace = (cue, t) => soundLog.push({ t, cue });
  }
  /** when what is being computed happens, by performance.now() */
  let moment = 0;
  const { gap } = TUNING;
  table.world.listener = { touch: (ball, what, speed) => sound.touch(ball, what, speed, moment, gap) };
  trays.onHit = (hit) => sound.tray(hit, moment);
  const hands = bindHands(canvas, cab, table, trays, sound);
  note.addEventListener('click', () => (purse.s.card = (purse.s.card ?? 0) + 10000));

  addEventListener('resize', cab.resize);
  bindView(canvas, cab.control, cab.aim, hands.pick, () => false, () => false);
  actions.setView = (v) => cab.setView((v === 'counter' ? 'focus' : v) as PachiView);
  // the lightest picture is the last step from the start
  const steps = SURROUNDINGS ? STEPS : STEPS.slice(-1);
  const pace = new Pace(steps.length, true);
  let quality = STEPS[0];
  /** when the scene and the LCD were last drawn; -Infinity = draw on the next frame */
  let [drawnAt, lcdAt] = [-Infinity, -Infinity];
  const setQuality = (n: number) => {
    if (quality === steps[n]) return;
    quality = steps[n];
    cab.setDensity(quality.density);
    lcd.setScale(quality.lcdScale);
    drawnAt = lcdAt = -Infinity;
  };
  setQuality(0);
  /** the look a ball comes in with, told before the event itself: the sound for it */
  let [clock, look] = [0, 0];
  table.game.foretell = (f) => (look = lcd.hold(f, clock));
  // the display's pictures that can wait: a little of them at a time, when nothing else is in the way
  const waiting: (() => void)[] = [];
  let laidAt = 0;
  Object.assign(window, { __pace: pace, __cab: cab, __table: table, __lcd: lcd, __trays: trays, __hands: hands, __sound: sound });
  await step(0.5, LIGHT_TEXT);
  // the display's rate, while nothing is drawn yet; again at the end if the shaders have disturbed it
  const probed = pace.probe();
  const since = performance.now();
  await cab.prepare((share, drawing) => tell(0.5 + 0.5 * share, drawing ? '台と店内を描画中' : performance.now() - since > SLOW_MS ? `${LIGHT_TEXT}\n初回は時間がかかります` : undefined));

  if (!(await probed)) await pace.probe(true);
  cab.photo.still.interval = pace.interval;

  const { lender } = cab;
  // what the unit's panel tells: the card and the balls that were counted. It is worked from stage 5 on
  const panel = atRest(250);
  let [lending, shown] = [0, -1e6];
  const showPanel = (now: number) => {
    const { card, counted, lent } = purse.s;
    panel.lent += Math.max(0, lent - lending);
    lending = lent;
    lender.move(now, { note: -1, card: -1, lending: lent > 0 });
    // its picture is made anew a few times a second at most
    if (now - shown < 160) return;
    shown = now;
    lender.show({ ...panel, balance: card ?? 0, held: counted });
  };
  showPanel(performance.now());
  let last = performance.now();
  let owed = 0;
  let spins = 0;
  let touchedAt = 0;
  for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'resize']) window.addEventListener(type, () => (touchedAt = performance.now()), { passive: true });
  /** the last frame with a ball or a figure on the move, and the start of the stretch being judged */
  let [playedAt, judgedAt] = [0, 0];
  // Safari keeps the pages one has left, this one with 300 MB of pictures: they are let go of on leaving, and it starts anew when gone back to
  let left = false;
  window.addEventListener('pagehide', () => ((left = true), cab.renderer.forceContextLoss()));
  window.addEventListener('pageshow', (e) => e.persisted && location.reload());
  const frame = (now: number) => {
    if (left) return;
    // after a pause play goes on from where it was, instead of catching up
    const ms = Math.min(100, Math.max(0, now - last));
    hands.tick(ms);
    owed += ms * (TICKS / 1000);
    last = clock = now;
    for (; owed >= 1; owed--) {
      moment = now - (owed * 1000) / TICKS;
      for (const e of table.step()) {
        sound.event(e, moment, table.power);
        if (e.t === 'win') lcd.won();
        if (e.t === 'hold' && e.special === 1) sound.held(look);
        if (e.t === 'stop') {
          lcd.stop(now);
          sound.spun(now);
        }
        if (e.t === 'shot') trays.take();
        if (e.t === 'drained') trays.drain();
        if (e.t === 'drop') {
          if (e.way === 'purge') trays.take();
          trays.drop(e.to === 'upper' ? 0 : 1);
        }
        if (e.t !== 'start') continue;
        spins++;
        sound.spin(lcd.start(e.draw, now), now);
      }
    }
    const playing = table.world.balls.length > 0 || trays.awake > 0 || table.game.s.phase !== 'idle';
    // a view that moves sees to its own fineness (photo-still.ts), and pictures that arrive slow a frame down on any device
    const laid = waiting.length > 0 && !cab.photo.worked && ms < 34 && now - laidAt > 60;
    if (laid) (laidAt = now), waiting.shift()!();
    pace.frame(now, playing && !cab.photo.worked && !laid && !cab.photo.still.moving);
    if (playing) playedAt = now;
    if (now - playedAt > 2000) setQuality(0); // a still machine is looked at closely: show it in full again
    else if (now - judgedAt > STRETCH_MS) {
      judgedAt = now;
      setQuality(pace.lever());
      cab.photo.still.interval = pace.interval;
    }
    cab.field.place(table.world, table.world.open, ms);
    moment = now;
    trays.advance(ms);
    sound.tick(now, purse.s.full);
    cab.deck.place(trays);
    cab.tick(now, lcd.light);
    showPanel(now);
    const { held } = table.game.s;
    if (now - lcdAt >= quality.lcdMs - 4) {
      lcd.draw(cab.renderer, now, held[1].length || held[0].length);
      lcdAt = now;
    }
    if (playing || now - touchedAt < 400 || now - drawnAt >= IDLE_MS) {
      cab.renderer.render(cab.scene, cab.camera);
      drawnAt = now;
    }
    const { shot, paid } = table.game.s;
    const { upper, lower, counted, full } = purse.s;
    [paid - shot, upper + lower, counted, spins].forEach((n, i) => {
      const text = `${i === 0 && n > 0 ? '+' : ''}${n.toLocaleString()}`;
      if (figures[i].textContent !== text) figures[i].textContent = text;
    });
    const say = full ? '下皿が満杯です。前のつまみで玉を抜いてください' : proved;
    if (status.textContent !== say) status.hidden = !(status.textContent = say);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  void lcd.later({ renderer: cab.renderer, cut: (file) => cab.photo.files.strips(file), pause: () => new Promise((done) => waiting.push(done)) }).catch(() => undefined);
  document.getElementById('ui-root')!.append(root); // not earlier: it would lie on the loading screen
  document.getElementById('loading')?.remove();
}
