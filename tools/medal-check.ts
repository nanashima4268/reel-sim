// node tools/medal-check.ts
import { Hopper, ready } from '../src/front/hopper.ts';
await ready;
for (const count of [18, 45, 60]) {
  const h = new Hopper();
  try {
    h.sync(count, count, 0, 90, 0);
    let t = 0;
    const start = performance.now();
    for (; t <= 10000; t += 10) if (!h.advance(t)) break;
    const elapsed = Math.round(performance.now() - start);
    const positions = new Map(h.coins.map((c) => [c, c.translation()]));
    const moved = new Set();
    let peak = 0;
    h.sync(count + 1, 1, 10000, 90, 0);
    for (let now = 10010; now <= 11000; now += 10) {
      h.advance(now);
      for (const coin of h.coins) {
        const p = positions.get(coin);
        if (!p) continue;
        const q = coin.translation();
        const mm = 10 * Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
        peak = Math.max(peak, mm);
        if (mm > 0.05) moved.add(coin);
      }
    }
    console.log({
      count,
      settledMs: t <= 10000 ? t : null,
      elapsedMs: elapsed,
      moved: moved.size,
      peakMm: peak.toFixed(2),
      remaining: h.coins.length,
    });
  } finally {
    h.world.free();
  }
}
