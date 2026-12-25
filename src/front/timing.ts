/**
 * Measuring how late the player's presses arrive while the first loading is waited for (docs/specs/loading.md). The page
 * stands still again and again meanwhile, so the line is moved by the browser's compositor, and the taps are
 * taken at the time the browser gives them, however late the page hears of them.
 */
import { BEATS, judge, LENGTH, listen, type Measured, PERIOD } from '../ui/beat.ts';

const KEY = 'rs.offset';
/** a loading that takes this long is offered to those who have not measured yet, first visit or not */
const LONG_MS = 2000;

let late: number | null = null;
/** the panel is open: the machine waits for it */
let open = false;
let closed: () => void = () => undefined;

/** the settled value in ms, null if none was measured in this loading; `waiting` is called if the panel is still open */
export async function timingDone(waiting: () => void): Promise<number | null> {
  if (open && document.getElementById('timing')) {
    waiting();
    await new Promise<void>((r) => (closed = r));
  }
  return late;
}

const known = () => {
  try {
    return localStorage.getItem(KEY) !== null || new URLSearchParams(location.search).has('offset');
  } catch {
    return true; // storage is blocked: the value could not be kept
  }
};

const button = (text: string, act: () => void, className = '') => {
  const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, className });
  b.addEventListener('click', act);
  return b;
};
const say = (text: string) => Object.assign(document.createElement('div'), { textContent: text });

/** puts the offer on the loading screen; `first` is a first visit, whose loading is known to be long */
export function offerTiming(first: boolean) {
  if (known()) return;
  if (first) show();
  else setTimeout(show, Math.max(0, LONG_MS - performance.now()));
}

function show() {
  const screen = document.getElementById('loading');
  if (!screen || screen.getAttribute('role') === 'alert') return;
  const box = Object.assign(document.createElement('div'), { id: 'timing' });
  screen.append(box);

  const offer = () => {
    open = false;
    box.classList.remove('open');
    box.replaceChildren(button('待つ間に、押すタイミングのずれを測る', () => ready()));
    closed();
  };
  const ready = (told = `白い線が中央の線に重なる瞬間に、下の枠をタップするかスペースキーを押します。リズムに合わせて${BEATS}回。`) => {
    open = true;
    box.classList.add('open');
    const text = say(told);
    text.setAttribute('role', 'status');
    const strip = Object.assign(document.createElement('div'), { className: 'strip' });
    const pad = button('ここを押すと始まります', () => run(strip, pad), 'pad');
    box.replaceChildren(text, strip, pad, button('やめる', offer, 'plain'));
    pad.focus();
  };
  const run = (strip: HTMLElement, pad: HTMLButtonElement) => {
    if (strip.firstChild) return; // already running
    const t0 = performance.now() + 1000;
    const line = strip.appendChild(document.createElement('span'));
    const sweep = line.animate([{ transform: 'translateX(-50%)' }, { transform: 'translateX(50%)' }], { duration: PERIOD, iterations: Infinity });
    sweep.startTime = t0 - 2.5 * PERIOD; // in the middle at t0
    const taps: number[] = [];
    pad.textContent = `0 / ${BEATS}`;
    const quiet = listen(pad, t0, taps, () => (pad.textContent = `${taps.length} / ${BEATS}`));
    // The compositor shows the line a frame before the page could have drawn it there, as it draws the reels and the settings
    // page's line (docs/research/loading.md). The lower quartile: many frames are late while the machine is built.
    const gaps: number[] = [];
    let before = 0;
    const frame = (now: number) => {
      if (before) gaps.push(now - before);
      before = now;
      if (box.isConnected && strip.isConnected) raf = requestAnimationFrame(frame);
    };
    let raf = requestAnimationFrame(frame);
    const end = () => {
      cancelAnimationFrame(raf);
      quiet();
      if (!strip.isConnected) return; // given up
      const m = judge(taps);
      if (m === 'few') ready(`押した回数が足りません（${taps.length}回）。枠を押すと、もう一度始まります。`);
      else done(m, gaps.sort((a, b) => a - b)[gaps.length >> 2] ?? 0);
    };
    // a page that stood still gets its taps after its timers: leave them a moment
    setTimeout(() => setTimeout(end, 100), t0 + LENGTH - performance.now());
  };
  const done = ({ ms, spread }: Exclude<Measured, 'few'>, frameMs: number) => {
    const value = Math.round(ms + frameMs);
    const text = say(`ずれ ${value} ms（ばらつき ±${spread} ms）\nこの分だけ前に押したことにして、狙った図柄で止まるようにします。`);
    text.setAttribute('role', 'status');
    const use = button('この値を使う', () => {
      late = value;
      try {
        localStorage.setItem(KEY, String(value));
      } catch {
        /* storage is full: it holds for this visit */
      }
      open = false;
      box.classList.remove('open');
      box.replaceChildren(say(`${value} ms で補正します。設定でいつでも変えられます。`));
      closed();
    }, 'use');
    box.replaceChildren(text, use, button('もう一度測る', () => ready(), 'plain'), button('使わない', offer, 'plain'));
    use.focus();
  };
  offer();
}
