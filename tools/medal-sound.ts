/**
 * The sound of medals without a browser: the tray's physics (hopper.ts) and the voices of medal-sound.ts, mixed as audio.ts does.
 *   node tools/medal-sound.ts [out/sound/medals.wav] [medals=13] [ms apart=100] [already in the tray=20] [lend|insert|note|card]
 * then compare it with a recording: python3 tools/synth/payout.py <file> [start length]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Hopper, ready } from '../src/front/hopper.ts';
import { SLIDE_MS } from '../src/front/lender-chute.ts';
import { cardOut, lenderBank, noteIn } from '../src/front/lender-sound.ts';
import { audible, HOPPER_START_MS, inserting, lending, medalBank, payout, recess, strike, type Voice } from '../src/front/medal-sound.ts';

const [out = 'out/sound/medals.wav', count = '13', apart = '100', before = '20', kind = 'pay'] = process.argv.slice(2);
const n = Number(count), ms = Number(apart), rest = Number(before);
const RATE = 48000;
const START = 300;
const t0 = performance.now();
const bank = new Map([...medalBank(RATE), ...lenderBank(RATE)].filter((s) => s !== null));
console.log(`bank: ${bank.size} sounds, ${[...bank.values()].reduce((a, d) => a + d.length, 0) * 4 / 1e6} MB, ${(performance.now() - t0).toFixed(0)} ms`);

await ready;
const h = new Hopper();
const voices: (Voice & { at: number })[] = [];
const seconds = 1.6 + (n * ms) / 1000 + (kind === 'lend' ? 1 : 0);
const mix = [new Float32Array(RATE * seconds), new Float32Array(RATE * seconds)];
const cut = new Map<number, (Voice & { at: number; end?: number })>();
const hits = { pan: 0, wall: 0, medal: 0 };
const speeds: number[] = [];
h.sync(rest, 0, 0, ms, 0);
for (let t = 0; t < 6000; t += 10) h.advance(t);
const origin = 6000;
const add = (list: Voice[], at: number) => {
  for (const v of list) {
    const w: Voice & { at: number; end?: number } = { ...v, at: at + v.when };
    if (v.ring !== undefined) {
      const old = cut.get(v.ring);
      if (old) old.end = Math.min(old.end ?? Infinity, w.at);
      cut.set(v.ring, w);
    }
    voices.push(w);
  }
};
const heard = audible();
h.onHit = (hit) => {
  if (!heard(hit)) return;
  hits[hit.on]++;
  speeds.push(hit.speed);
  add(strike(hit), (hit.at - origin) / 1000);
};
let clock = 0;
h.onTouch = (id) => {
  const v = cut.get(id) as { end?: number } | undefined;
  if (v) v.end = Math.min(v.end ?? Infinity, clock);
};
if (kind === 'note' || kind === 'card') add(kind === 'note' ? noteIn(0.4) : cardOut(0.4), START / 1000);
else if (kind === 'insert') add(inserting(n, ms), START / 1000);
else {
  if (kind === 'lend') add(lending(n, ms, (START + 250) / 1000, SLIDE_MS / 1000, 0.25), 0);
  else add(payout(n, ms), START / 1000);
  h.sync(rest + n, n, origin, ms, kind === 'lend' ? START + 250 + SLIDE_MS : START + HOPPER_START_MS, kind === 'lend');
  for (let t = 2; t < seconds * 1000; t += 2) {
    clock = t / 1000;
    h.advance(origin + t);
  }
}
for (const v of voices as (Voice & { at: number; end?: number })[]) {
  const d = bank.get(v.sound)!;
  const from = Math.round(v.at * RATE);
  const start = (v.from ?? 0) * d.length;
  const len = v.loop !== undefined ? v.loop * RATE : d.length / (v.rate ?? 1);
  const p = ((v.pan ?? 0) + 1) * (Math.PI / 4);
  const gl = v.gain * Math.cos(p), gr = v.gain * Math.sin(p);
  let choke = 1;
  for (let i = 0; i < len; i++) {
    const at = from + i;
    if (at >= mix[0].length) break;
    if (v.end !== undefined && at > v.end * RATE) choke *= Math.exp(-1 / (0.012 * RATE));
    let x = start + i * (v.rate ?? 1);
    if (v.loop !== undefined) x %= d.length;
    const k = Math.floor(x);
    let s = (d[k] ?? 0) + ((d[(k + 1) % d.length] ?? 0) - (d[k] ?? 0)) * (x - k);
    if (v.loop !== undefined) s *= Math.min(1, i / (0.03 * RATE), (len - i) / (0.05 * RATE));
    mix[0][at] += s * gl * choke;
    mix[1][at] += s * gr * choke;
  }
}
const ir = recess(RATE);
const wet = mix.map((d, side) => {
  const o = new Float32Array(d.length);
  ir[side].forEach((g, k) => {
    if (Math.abs(g) > 2e-4) for (let i = k; i < d.length; i++) o[i] += g * d[i - k];
  });
  return o;
});
const N = wet[0].length;
const buf = Buffer.alloc(44 + N * 8);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 8, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(3, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 8, 28); buf.writeUInt16LE(8, 32); buf.writeUInt16LE(32, 34); buf.write('data', 36); buf.writeUInt32LE(N * 8, 40);
for (let i = 0; i < N; i++) buf.writeFloatLE(wet[0][i], 44 + i * 8), buf.writeFloatLE(wet[1][i], 48 + i * 8);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, buf);
speeds.sort((a, b) => a - b);
console.log(`${out}: ${n} medals, strikes ${JSON.stringify(hits)}, ${(speeds.length / n).toFixed(1)} a medal; speed m/s 10/50/90%: ${[0.1, 0.5, 0.9].map((q) => speeds[Math.floor(q * speeds.length)]?.toFixed(2)).join(' ')}; voices ${voices.length}, at once ${Math.max(...Array.from({ length: Math.floor(seconds * 100) }, (_, i) => voices.filter((v) => v.at <= i / 100 && i / 100 < ((v as { end?: number }).end ?? v.at + (v.loop ?? bank.get(v.sound)!.length / RATE))).length))}`);
if (process.env.PEAKS) {
  const peak = (d: Float32Array) => d.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  console.log([...bank].map(([k, d]) => `${k} ${peak(d).toFixed(2)}`).join('  '));
  const top = [...voices].map((v) => ({ v, p: v.gain * peak(bank.get(v.sound)!) })).sort((a, b) => b.p - a.p).slice(0, 12);
  for (const { v, p } of top) console.log(v.at.toFixed(3), v.sound, v.gain.toFixed(2), p.toFixed(2));
}
