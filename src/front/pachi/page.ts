/**
 * A pachinko machine's page: the machine in the round with the real balls and draws. Reached only by its address
 * (?m=p1) until the machine is finished (docs/plans/pachinko.md): the LCD, the sounds and the hall are still to come.
 */
import { TICKS } from '../../engine/pachi/game.ts';
import { Table } from '../../engine/pachi/table.ts';
import { proof } from '../../machines/p1-proof.ts';
import type { PACHI } from '../../machines/names.ts';
import { PACHI_MACHINES } from '../../machines/registry.ts';
import { actions } from '../../ui/bridge.ts';
import { LIGHT_TEXT, step, tell } from '../boot.ts';
import { bindView } from '../view-control.ts';
import { PachiLcd } from './lcd/picture.ts';
import { buildCabinet, type PachiView } from './cabinet.ts';

export async function main(key: string) {
  const machine = PACHI_MACHINES[key as (typeof PACHI)[number]];
  const board = machine.board();
  const seed = Number(new URLSearchParams(location.search).get('seed') ?? crypto.getRandomValues(new Uint32Array(1))[0]);
  const table = new Table(board, machine.spec, seed, 0.006);
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const cave = new Image();
  cave.src = './panels/ice-cave.webp';
  // the legends are painted once: their face has to be there
  await Promise.allSettled([document.fonts.load('16px PanelUI', '玉貸返却')]);
  await step(0.05, '台を3Dで組み立てています');
  const lcd = new PachiLcd(seed, matchMedia('(prefers-reduced-motion: reduce)').matches);
  await lcd.load();
  const cab = await buildCabinet(canvas, board, await cave.decode().then(() => cave, () => null), lcd);

  const box = document.createElement('div');
  box.id = 'ui-root';
  box.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(env(safe-area-inset-bottom) + 12px);display:grid;gap:6px;text-align:center';
  const figures = document.createElement('p');
  const proved = document.createElement('p');
  figures.style.margin = proved.style.margin = '0';
  const label = document.createElement('label');
  const handle = Object.assign(document.createElement('input'), { type: 'range', min: '2600', max: '3700', step: '10', value: '2600' });
  handle.style.width = 'min(420px, 100%)';
  label.append('ハンドル（左端で止まる） ', handle);
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'この端末の計算を照合' });
  button.style.cssText = 'min-height:44px;justify-self:center;padding:0 16px';
  box.append(figures, label, button, proved);
  handle.addEventListener('input', () => (table.power = Number(handle.value) > 2600 ? Number(handle.value) : 0));
  const check = () => {
    const t0 = performance.now();
    const r = proof();
    const result = { ...r, ms: Math.round(performance.now() - t0) };
    proved.textContent = `${r.balls}玉　照合番号 ${r.hash}　${result.ms}ミリ秒`;
    return result;
  };
  button.addEventListener('click', check);
  (window as unknown as { __proof?: unknown }).__proof = check;

  addEventListener('resize', cab.resize);
  bindView(canvas, cab.control, cab.aim, () => undefined, () => false, () => false);
  actions.setView = (v) => cab.setView((v === 'counter' ? 'focus' : v) as PachiView);
  Object.assign(window, { __cab: cab, __table: table, __lcd: lcd });
  await step(0.5, LIGHT_TEXT);
  await cab.prepare((share) => tell(0.5 + 0.5 * share));

  let last = performance.now();
  let owed = 0;
  let spins = 0;
  const frame = (now: number) => {
    // after a pause play goes on from where it was, instead of catching up
    const ms = Math.min(100, Math.max(0, now - last));
    owed += ms * (TICKS / 1000);
    last = now;
    for (; owed >= 1; owed--) for (const e of table.step()) {
      if (e.t === 'stop') lcd.stop();
      if (e.t !== 'start') continue;
      spins++;
      lcd.start(e.draw, now);
    }
    cab.field.place(table.world, table.world.open, ms);
    cab.tick(now);
    const { held: waiting } = table.game.s;
    lcd.draw(cab.renderer, now, waiting[1].length || waiting[0].length);
    cab.renderer.render(cab.scene, cab.camera);
    const { shot, paid, held } = table.game.s;
    const text = `試作　発射 ${shot}　払い出し ${paid}　回転 ${spins}　保留 ${held[0].length}・${held[1].length}`;
    if (figures.textContent !== text) figures.textContent = text;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  document.body.append(box); // not earlier: it would lie on the loading screen
  document.getElementById('loading')?.remove();
}
