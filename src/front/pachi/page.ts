/**
 * A pachinko machine's page. For now a drawing board, not the machine: the board seen flat with the real balls and
 * draws, for looking at nails and for the proof that devices agree. Reached only by its address (?m=p1); the cabinet
 * of stage 4 (docs/plans/pachinko.md) takes its place.
 */
import { BALL_R, type Board } from '../../engine/pachi/physics.ts';
import { Table } from '../../engine/pachi/table.ts';
import { TICKS } from '../../engine/pachi/game.ts';
import { proof } from '../../machines/p1-proof.ts';
import type { PACHI } from '../../machines/names.ts';
import { PACHI_MACHINES } from '../../machines/registry.ts';

const HALF = 236;

/** everything that does not move, drawn once */
function drawBoard(board: Board, g: CanvasRenderingContext2D) {
  g.lineWidth = 1.5;
  g.strokeStyle = '#8ea1ad';
  for (const r of board.rails) {
    g.beginPath();
    g.arc(r.x, r.y, r.r, Math.atan2(r.ay, r.ax), Math.atan2(r.by, r.bx));
    g.stroke();
  }
  for (const w of board.walls) {
    if (w.door || w.flap) continue;
    g.beginPath();
    g.moveTo(w.x0, w.y0);
    g.lineTo(w.x1, w.y1);
    g.stroke();
  }
  g.fillStyle = '#d9b45a';
  for (const n of board.nails) {
    g.beginPath();
    g.arc(n.x, n.y, 1.6, 0, 7);
    g.fill();
  }
  g.strokeStyle = '#4fb37a';
  for (const m of board.mouths) {
    g.beginPath();
    g.moveTo(m.x0, m.y);
    g.lineTo(m.x1, m.y);
    g.stroke();
  }
}

export async function main(key: string) {
  const machine = PACHI_MACHINES[key as (typeof PACHI)[number]];
  const board = machine.board();
  const seed = Number(new URLSearchParams(location.search).get('seed') ?? crypto.getRandomValues(new Uint32Array(1))[0]);
  const table = new Table(board, machine.spec, seed, 0.006);
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const g = canvas.getContext('2d')!;
  const still = document.createElement('canvas');

  const box = document.createElement('div');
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
  document.body.append(box);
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

  let scale = 1;
  let dpr = 1;
  const place = (c: CanvasRenderingContext2D) => c.setTransform(scale * dpr, 0, 0, -scale * dpr, canvas.width / 2, (HALF * scale + 8) * dpr);
  const resize = () => {
    dpr = devicePixelRatio;
    canvas.width = still.width = innerWidth * dpr;
    canvas.height = still.height = innerHeight * dpr;
    scale = Math.min(innerWidth, innerHeight - 180) / (2 * HALF);
    const s = still.getContext('2d')!;
    s.fillStyle = '#1c2024';
    s.fillRect(0, 0, still.width, still.height);
    place(s);
    drawBoard(board, s);
  };
  addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let owed = 0;
  let spins = 0;
  const frame = (now: number) => {
    // after a pause play goes on from where it was, instead of catching up
    owed += Math.min(100, now - last) * (TICKS / 1000);
    last = now;
    for (; owed >= 1; owed--) for (const e of table.step()) if (e.t === 'start') spins++;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(still, 0, 0);
    place(g);
    g.lineWidth = 1.5;
    g.strokeStyle = '#e0703a';
    for (const w of board.walls) {
      if (!w.door || table.world.open.has(w.door)) continue;
      g.beginPath();
      g.moveTo(w.x0, w.y0);
      g.lineTo(w.x1, w.y1);
      g.stroke();
    }
    g.strokeStyle = '#8ea1ad';
    board.wheels.forEach((w, i) => {
      const { cx, cy } = table.world.spins[i];
      const a = Math.atan2(cy, cx);
      g.beginPath();
      for (let k = 0; k < w.vanes; k++) {
        g.moveTo(w.x, w.y);
        g.lineTo(w.x + w.r * Math.cos(a + (k * 2 * Math.PI) / w.vanes), w.y + w.r * Math.sin(a + (k * 2 * Math.PI) / w.vanes));
      }
      g.stroke();
    });
    g.fillStyle = '#eef1f3';
    for (const b of table.world.balls) {
      g.beginPath();
      g.arc(b.x, b.y, BALL_R, 0, 7);
      g.fill();
    }
    const { shot, paid, held } = table.game.s;
    figures.textContent = `試作：盤面と玉の確認　発射 ${shot}　払い出し ${paid}　回転 ${spins}　保留 ${held[0].length}・${held[1].length}`;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  document.getElementById('loading')?.remove();
}
