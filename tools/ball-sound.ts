/**
 * The sound of the balls without a browser: the board, the trays and the voices of pachi/ball-sound.ts, mixed as the page does.
 *   node tools/ball-sound.ts [out/sound/balls.wav] [seconds=40] [handle=52] [scoop: a handful every 12 s from the lower tray]
 * Prints how loud each kind is (peak of the median strike, dB) and how many there are.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { TICKS } from '../src/engine/pachi/game.ts';
import { Purse } from '../src/engine/pachi/purse.ts';
import { strength, Table } from '../src/engine/pachi/table.ts';
import { audible, type Voice } from '../src/front/medal-sound.ts';
import { ballBank, boardStrike, cabinetRoom, counted, grab, leaves, shot, trayStrike } from '../src/front/pachi/ball-sound.ts';
import { TrayBalls } from '../src/front/pachi/tray-balls.ts';
import { p1Board } from '../src/machines/p1-board.ts';
import { P1 } from '../src/machines/p1.ts';

const [out = 'out/sound/balls.wav', length = '40', angle = '52', scoop = ''] = process.argv.slice(2);
const RATE = 48000, seconds = Number(length);
const t0 = performance.now();
const dry = new Map([...ballBank(RATE)].filter((s) => s !== null));
console.log(`bank: ${dry.size} sounds, ${(([...dry.values()].reduce((a, d) => a + d.length, 0) * 4) / 1e6).toFixed(1)} MB, ${(performance.now() - t0).toFixed(0)} ms`);

// each sound in the room, left and right, so that the mix needs no reverb of its own
const rooms = cabinetRoom(RATE);
const bank = new Map([...dry].map(([name, d]) => [name, rooms.map((room) => {
  const wet = new Float32Array(d.length + room.length);
  for (let k = 0; k < room.length; k++) for (let i = 0, g = room[k]; g && i < d.length; i++) wet[k + i] += g * d[i];
  return wet;
})]));

const layout = p1Board();
const table = new Table(layout, P1, 11, 0.006);
const purse = (table.purse = new Purse());
const trays = new TrayBalls();
purse.s.upper = 150;
purse.s.lower = scoop ? 150 : 0;
trays.set(150, purse.s.lower);
trays.settle();
table.power = strength(Number(angle));
const mix = [new Float32Array(RATE * (seconds + 1)), new Float32Array(RATE * (seconds + 1))];
const kinds = new Map<string, number[]>();
const add = (list: Voice[], at: number) => {
  for (const v of list) {
    const [left, right] = bank.get(v.sound)!;
    const kind = v.sound.replace(/\d+$/, '');
    kinds.set(kind, [...(kinds.get(kind) ?? []), v.gain]);
    const pan = ((v.pan ?? 0) + 1) * (Math.PI / 4), rate = v.rate ?? 1;
    const from = Math.round((at + v.when) * RATE);
    for (let i = 0; i * rate < left.length - 1 && from + i < mix[0].length; i++) {
      const p = i * rate, k = Math.floor(p);
      const at = (d: Float32Array) => v.gain * (d[k] + (d[k + 1] - d[k]) * (p - k));
      mix[0][from + i] += at(left) * Math.cos(pan) * Math.SQRT2;
      mix[1][from + i] += at(right) * Math.sin(pan) * Math.SQRT2;
    }
  }
};
let now = 0;
const heard = [audible(), audible()];
const mid = 9.5;
table.world.listener = { touch: (b, what, speed) => add(boardStrike(what, speed, b.x, b.y, b.z > mid), now) };
trays.onHit = (h) => heard[1]({ id: 0, on: 'pan', flat: 0, speed: h.speed / 1000, x: h.x, at: now * 1000 }) && add(trayStrike(h.on, h.speed, h.x), now);
const FRAME = TICKS / 60;
for (let i = 0; i < seconds * TICKS; i++) {
  now = i / TICKS;
  for (const e of table.step()) {
    if (e.t === 'shot') (trays.take(), add(shot(table.power), now));
    if (e.t === 'gone' && e.into !== 'foul') add(leaves(e.ball.x, e.into !== 'out'), now);
    if (e.t === 'drained') (trays.drain(), add(counted(), now));
    if (e.t === 'drop') trays.drop(e.to === 'upper' ? 0 : 1);
  }
  if (scoop && i && i % (12 * TICKS) === 0) {
    const n = purse.scoop();
    if (n) (trays.scoop(n), add(grab(n), now));
  }
  if (i % Math.round(FRAME) === 0) trays.advance(1000 / 60);
}
console.table([...kinds].map(([kind, g]) => ({ kind, 'per second': +(g.length / seconds).toFixed(1), 'median dB': +(20 * Math.log10(g.sort((a, b) => a - b)[g.length >> 1])).toFixed(1), 'loudest dB': +(20 * Math.log10(g.at(-1)!)).toFixed(1) })));

let peak = 0;
for (const c of mix) for (const v of c) peak = Math.max(peak, Math.abs(v));
console.log(`peak ${(20 * Math.log10(peak)).toFixed(1)} dBFS`);
const pcm = Buffer.alloc(44 + mix[0].length * 4);
pcm.write('RIFF', 0); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22);
pcm.writeUInt32LE(RATE, 24); pcm.writeUInt32LE(RATE * 4, 28); pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(pcm.length - 44, 40);
const g = Math.min(1, 0.9 / peak);
mix[0].forEach((_, i) => mix.forEach((c, s) => pcm.writeInt16LE(Math.round(c[i] * g * 32767), 44 + i * 4 + s * 2)));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, pcm);
