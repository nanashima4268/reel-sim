/**
 * Records when each sound cue fires relative to the input or reel event before it.
 * Needs the dev server on port 5196 (npm run dev -- --port 5196 --strictPort).
 *   node tools/sound-timing.ts <label> [--wait]
 * Writes out/sound/<label>.md (gitignored). --wait keeps the 4.1 s wait and pulls the lever early.
 */
import { chromium, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const label = process.argv[2] ?? 'current';
const withWait = process.argv.includes('--wait');
const PORT = Number(process.env.PORT ?? 5196);
type Entry = { t: number; cue: string };

const play = async (page: Page, games: number) => {
  for (let g = 0; g < games; g++) {
    await page.keyboard.press('b');
    await page.keyboard.press(' ');
    await page.waitForTimeout(withWait ? 600 : 450);
    for (const k of ['1', '2', '3']) {
      await page.keyboard.press(k);
      await page.waitForTimeout(260);
    }
    await page.waitForTimeout(withWait ? 50 : 700);
  }
};

const summarize = (log: Entry[]) => {
  log.sort((a, b) => a.t - b.t);
  const rows = new Map<string, number[]>();
  const add = (key: string, dt: number) => rows.set(key, [...(rows.get(key) ?? []), dt]);
  for (const e of log) {
    if (e.cue.startsWith('in:')) continue;
    const kind = /^(stop|rest|press)\d$/.test(e.cue) ? e.cue : e.cue.replace(/\d+$/, '');
    // the nearest earlier input or reel event
    const prev = log.filter((x) => x.cue.startsWith('in:') && x.t <= e.t + 0.5).at(-1);
    if (prev) add(`${kind} | ${prev.cue.slice(3)}`, e.t - prev.t);
    // the start sound: also from the lever (shows the wait)
    if (e.cue === 'start') {
      const l = log.filter((x) => x.cue === 'in:lever' && x.t <= e.t + 0.5).at(-1);
      if (l && l !== prev) add('start | lever', e.t - l.t);
    }
    // stop sounds: also from the press of the same reel
    const reel = /^(?:stop|rest)(\d)$/.exec(e.cue)?.[1];
    if (reel) {
      const p = log.filter((x) => x.cue === 'in:press' + reel && x.t <= e.t + 0.5).at(-1);
      if (p && p !== prev) add(`${kind} | press${reel}`, e.t - p.t);
    }
  }
  const lines = ['| 音 | 基準の出来事 | 回数 | 最小 ms | 中央 ms | 最大 ms |', '|---|---|---|---|---|---|'];
  for (const [k, v] of [...rows].sort()) {
    v.sort((a, b) => a - b);
    const [cue, ref] = k.split(' | ');
    lines.push(`| ${cue} | ${ref} | ${v.length} | ${v[0].toFixed(0)} | ${v[v.length >> 1].toFixed(0)} | ${v.at(-1)!.toFixed(0)} |`);
  }
  return lines.join('\n');
};

const firstGame = (log: Entry[]) => {
  const t0 = log.find((e) => e.cue === 'in:bet')?.t ?? 0;
  const end = log.filter((e) => e.cue === 'in:bet')[1]?.t ?? Infinity;
  return log
    .filter((e) => e.t >= t0 && e.t < end)
    .map((e) => `${(e.t - t0).toFixed(0).padStart(6)} ms  ${e.cue}`)
    .join('\n');
};

await mkdir('out/sound', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--autoplay-policy=no-user-gesture-required', ...(process.env.GPU ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] : ['--enable-unsafe-swiftshader'])] });
let md = `# 音の鳴る時点：${label}（${new Date().toISOString()}、${withWait ? 'ウェイトあり・早めにレバー' : 'wait=0'}）\n`;
try {
  for (const m of ['m1', 'm2', 'm3']) {
    const page = await browser.newPage({ viewport: { width: 800, height: 1000 } });
    page.on('pageerror', console.error);
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`http://localhost:${PORT}/?m=${m}&seed=31&set=6&wait=${withWait ? 4.1 : 0}&soundlog=1`);
    await page.waitForFunction(() => '__soundLog' in window);
    await page.click('#notice-ok').catch(() => {});
    await play(page, 12);
    const log = (await page.evaluate(() => (window as unknown as { __soundLog: Entry[] }).__soundLog)) as Entry[];
    md += `\n## ${m}\n\n${summarize(log)}\n\n最初のゲーム（BET からの経過）:\n\n\`\`\`\n${firstGame(log)}\n\`\`\`\n`;
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(`out/sound/${label}.md`, md);
console.log(md);
