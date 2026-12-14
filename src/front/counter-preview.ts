/** Dev-only page (counter-preview.html): every LCD page of both machines from simulated play. */
import { drawLcd, HALL_MESSAGE, LCD_H, LCD_W, type LcdModel, type LcdPage, loadCounterFonts, rateLabel } from './counter-lcd.ts';
import { simulateDays } from './counter-sim.ts';

const PAGES: LcdPage[] = ['main', 'history', 'days', 'slump', 'area', 'best', 'menu', 'live'];
const params = new URLSearchParams(location.search);
const scale = Number(params.get('scale') ?? 1);

async function run() {
  await loadCounterFonts('./fonts/');
  const root = document.getElementById('root')!;
  for (const machine of ['m1', 'm2'] as const) {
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
        type: machine === 'm1' ? 'normal' : 'at',
        name: machine === 'm1' ? 'ラッキースワロー' : '紅玉坑道',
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
  (window as unknown as { __ready: boolean }).__ready = true;
}
run().catch((e) => {
  console.error(e);
  document.body.append(String(e));
});
