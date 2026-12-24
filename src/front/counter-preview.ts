/** Dev-only page (counter-preview.html): every LCD page of each machine from simulated play. */
import { drawLcd, HALL_MESSAGE, LCD_H, LCD_W, type LcdModel, type LcdPage, loadCounterFonts, rateLabel, loadBackdrop } from './counter-lcd.ts';
import { drawFace, FACE_H, FACE_PX, FACE_W, segWindow } from './counter-face.ts';
import { simulateDays } from './counter-sim.ts';

const PAGES: LcdPage[] = ['main', 'history', 'days', 'slump', 'area', 'best', 'menu', 'live'];
const TYPE = { m1: 'normal', m2: 'at', m3: 'art' } as const;
const params = new URLSearchParams(location.search);
const scale = Number(params.get('scale') ?? 1);

async function run() {
  await loadCounterFonts('./fonts/');
  const root = document.getElementById('root')!;
  for (const machine of ['m1', 'm2', 'm3'] as const) {
    await loadBackdrop(`./panels/hall-view-${machine[1]}.webp`);
    // setting 4, fixed seed, seven days of differing length (oldest first, today last)
    const sim = simulateDays(machine, 3, 31, [5200, 7400, 1900, 6100, 3300, 8000, 3412]);
    const days = [sim.today, ...sim.store.days];
    for (const page of PAGES) {
      let live = sim.live;
      if (page === 'live' && !live) {
        // show a bonus / AT in progress using the day's latest hit
        const h = sim.today.hits[sim.today.hits.length - 1];
        live = h ?? null;
      }
      const m: LcdModel = {
        type: TYPE[machine],
        name: { m1: 'ラッキースワロー', m2: '紅玉坑道', m3: '狐宵祭' }[machine],
        rate: rateLabel(46),
        days,
        best: sim.store.best,
        live: page === 'live' ? live : null,
        page: page === 'live' ? 'main' : page,
        day: 0,
        scroll: 0,
        menuIndex: 2,
        message: HALL_MESSAGE,
        now: 2600,
      };
      const fig = document.createElement('figure');
      const c = document.createElement('canvas');
      c.width = LCD_W * scale;
      c.height = LCD_H * scale;
      c.id = `${machine}-${page}`;
      const g = c.getContext('2d')!;
      g.scale(scale, scale);
      drawLcd(g, m);
      const cap = document.createElement('figcaption');
      cap.textContent = c.id;
      fig.append(c, cap);
      root.append(fig);
    }
  }
  // the front face of each machine: normal, a live hit, and before the first game (前日最終)
  for (const machine of ['m1', 'm2', 'm3'] as const) {
    const sim = simulateDays(machine, 3, 31, [5200, 7400, 1900, 6100, 3300, 8000, 3412]);
    const days = [sim.today, ...sim.store.days];
    const fresh = { ...sim.today, games: 0, start: 0, hits: [], slump: [0] };
    const states = [
      ['face', days, null],
      ['face-live', days, machine === 'm2' ? 'AT' : 'BB'],
      ['face-open', [fresh, ...sim.store.days.slice(0, 2)], null],
    ] as const;
    for (const [name, ds, live] of states) {
      const c = document.createElement('canvas');
      c.width = FACE_W * FACE_PX;
      c.height = FACE_H * FACE_PX;
      c.id = `${machine}-${name}`;
      drawFace(c.getContext('2d')!, { type: TYPE[machine], days: [...ds], live, number: { m1: '127', m2: '238', m3: '315' }[machine], now: 1200 });
      root.append(c);
    }
  }
  // digit shapes at the reference print's pixel scale (63 mm digit = 498 px), for side-by-side comparison
  const strip = document.createElement('canvas');
  strip.width = 2400;
  strip.height = 560;
  strip.id = 'seg-digits';
  const sg = strip.getContext('2d')!;
  sg.fillStyle = '#060203';
  sg.fillRect(0, 0, strip.width, strip.height);
  sg.scale(498 / 63, 498 / 63);
  segWindow(sg, 2, 4, 63, 8, '12345678', '#ff2a1c');
  root.append(strip);
  (window as unknown as { __ready: boolean }).__ready = true;
}
run().catch((e) => {
  console.error(e);
  document.body.append(String(e));
});
