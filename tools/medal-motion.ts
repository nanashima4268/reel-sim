/**
 * How paid-out medals move in the tray, in the terms used to measure real payouts (docs/research/medals.md):
 *   node tools/medal-motion.ts [count=45] [interval ms=95]     EXIT='{...}' CONTACT='{...}' try other values (hopper.ts)
 * Per medal, from the physics alone (no drawing): exit speed and direction, the fall to the first impact, the bounce,
 * the slide from the first impact to rest, how long it takes, whether it rolls on its edge, and where it ends up;
 * then how many resting medals each new one disturbs.
 */
import { CONTACT, EXIT, Hopper, ready, STEP } from '../src/front/hopper.ts';

// trial values: EXIT='{"vz":25}' CONTACT='{"friction":0.5}' node tools/medal-motion.ts
Object.assign(EXIT, JSON.parse(process.env.EXIT ?? '{}'));
Object.assign(CONTACT, JSON.parse(process.env.CONTACT ?? '{}'));

const count = Number(process.argv[2] ?? 45);
const interval = Number(process.argv[3] ?? 95);
await ready;

interface Track {
  born: number;
  exit: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
  last: { x: number; y: number; z: number; vy: number };
  impact?: { t: number; x: number; y: number; z: number };
  peakAfter: number;
  edgeRoll: number;
  /** last time it visibly moved (centre or rim faster than 20 mm/s) */
  moved: number;
  rest?: { t: number; x: number; y: number; z: number; tilt: number };
}

const h = new Hopper();
const tracks = new Map<unknown, Track>();
const disturbed: number[] = [];
let snapshot: { coin: (typeof h.coins)[number]; p: { x: number; y: number; z: number } }[] | null = null;
h.sync(count, count, 0, interval, 0);
const dt = STEP * 1000;
for (let t = dt; t < count * interval + 8000; t += dt) {
  const fixedBefore = new Set(h.coins.filter((c) => c.isFixed()));
  const known = h.coins.length;
  h.advance(t);
  // at each new medal: how many of the medals that were there before the previous one moved more than 1 mm since
  if (h.coins.length > known) {
    if (snapshot) disturbed.push(snapshot.filter(({ coin, p }) => { const q = coin.translation(); return h.coins.includes(coin) && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > 0.1; }).length);
    snapshot = h.coins.slice(0, -2).map((coin) => ({ coin, p: { ...coin.translation() } }));
  }
  void fixedBefore;
  for (const coin of h.coins) {
    const p = coin.translation(), v = coin.linvel();
    const mm = { x: p.x * 10, y: p.y * 10, z: p.z * 10 };
    let k = tracks.get(coin);
    if (!k) {
      k = { born: t, exit: { ...mm, vx: v.x * 10, vy: v.y * 10, vz: v.z * 10 }, last: { ...mm, vy: v.y * 10 }, peakAfter: -Infinity, edgeRoll: 0, moved: t };
      tracks.set(coin, k);
    }
    if (k.rest) continue;
    const vy = v.y * 10;
    // the first impact: the fall is stopped or turned back
    if (!k.impact && k.last.vy < -150 && vy > k.last.vy + 150) k.impact = { t, ...mm };
    if (k.impact) {
      k.peakAfter = Math.max(k.peakAfter, mm.y - k.impact.y);
      const q = coin.rotation();
      const up = Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)); // cos of the tilt of the disc's axis from vertical
      const spin = coin.angvel();
      if (up < 0.5 && Math.hypot(spin.x, spin.y, spin.z) > 10) k.edgeRoll += dt;
    }
    const w = coin.angvel();
    if (Math.hypot(v.x, v.y, v.z) * 10 + 12.5 * Math.hypot(w.x, w.y, w.z) > 20) k.moved = t;
    if (coin.isFixed()) {
      const q = coin.rotation();
      k.rest = { t: k.moved, ...mm, tilt: (Math.acos(Math.min(1, Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)))) * 180) / Math.PI };
    }
    k.last = { ...mm, vy };
  }
  if (!h.moving && t > count * interval) break;
}

const all = [...tracks.values()];
const stats = (xs: number[]) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return '—';
  const at = (f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
  return `${at(0.5).toFixed(0)} (${at(0.1).toFixed(0)}–${at(0.9).toFixed(0)})`;
};
const landed = all.filter((k) => k.impact && k.rest);
console.log(`${count} medals at ${interval} ms; values: median (10th–90th percentile)`);
console.log('exit speed, horizontal mm/s', stats(all.map((k) => Math.hypot(k.exit.vx, k.exit.vz))));
console.log('exit direction, degrees from straight ahead', stats(all.map((k) => (Math.atan2(Math.abs(k.exit.vx), k.exit.vz) * 180) / Math.PI)));
console.log('fall to first impact, mm', stats(landed.map((k) => k.exit.y - k.impact!.y)));
console.log('time to first impact, ms', stats(landed.map((k) => k.impact!.t - k.born)));
console.log('bounce after first impact, mm', stats(landed.map((k) => k.peakAfter)));
console.log('slide from first impact to rest, mm', stats(landed.map((k) => Math.hypot(k.rest!.x - k.impact!.x, k.rest!.z - k.impact!.z))));
console.log('first impact to rest (last visible motion), ms', stats(landed.map((k) => k.rest!.t - k.impact!.t)));
console.log('rolling on the edge, % of medals', ((100 * landed.filter((k) => k.edgeRoll > 50).length) / Math.max(1, landed.length)).toFixed(0));
console.log('rest: forward of the outlet, mm', stats(landed.map((k) => k.rest!.z - k.exit.z)));
console.log('rest: sideways from the outlet, mm', stats(landed.map((k) => Math.abs(k.rest!.x - k.exit.x))));
console.log('rest: tilt, degrees', stats(landed.map((k) => k.rest!.tilt)));
console.log('rest: height of the pile top, mm', Math.max(...landed.map((k) => k.rest!.y)).toFixed(1));
console.log('earlier medals moved > 1 mm per new medal', stats(disturbed));
console.log('never landed or never rested', all.length - landed.length);
h.world.free();
