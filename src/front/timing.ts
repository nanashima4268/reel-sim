/**
 * Measuring how late the player's presses arrive while the first loading is waited for (docs/specs/loading.md). Building
 * and drawing shaders stops even the browser's own animations, so loading rests while the line moves.
 */
import { rest } from './boot.ts';
import { BEATS, judge, LENGTH, listen, PERIOD } from '../ui/beat.ts';

const KEY = 'rs.offset';
/** a loading that takes this long is offered to those who have not measured yet */
const LONG_MS = 2000;
/** presses this uneven (half the spread between the quartiles) tell nothing; a provisional value */
const UNEVEN_MS = 40;
/** the result stays readable this long, although the machine is ready */
const READ_MS = 1500;

let late: number | null = null;
/** the measuring is there and nothing settled: the machine waits */
let open = false;
/** the machine is ready and waits */
let ready = false;
let readUntil = 0;
let closed: () => void = () => undefined;

/** the settled value in ms, null if none was measured in this loading; `waiting` is called if the machine has to wait */
export async function timingDone(waiting: () => void): Promise<number | null> {
  // the first notice is still being read: nobody has seen it yet, and there is nothing left to wait for
  if (open && document.getElementById('timing') && !document.querySelector('#notice.first')) {
    ready = true;
    waiting();
    label();
    await new Promise<void>((r) => (closed = r));
  } else if (readUntil > performance.now()) await new Promise((r) => setTimeout(r, readUntil - performance.now()));
  return late;
}

const known = () => {
  try {
    return localStorage.getItem(KEY) !== null || new URLSearchParams(location.search).has('offset');
  } catch {
    return true; // storage is blocked: the value could not be kept
  }
};

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const button = (text: string, act: () => void, className = '') => {
  const b = Object.assign(make('button', className, text), { type: 'button' as const });
  b.addEventListener('click', act);
  return b;
};
/** leaving without a value starts the machine once it is ready, and is then the plain way on */
let skip: HTMLButtonElement | null = null;
const label = () => {
  if (!skip) return;
  skip.textContent = ready ? '測らずに始める' : '測らない';
};

/** on a first visit (`notice`), whose loading is known to be long, it is there from the start; otherwise it is offered once the loading has taken long */
export function offerTiming(notice: HTMLElement | null) {
  if (known()) return;
  if (notice) show(true);
  else setTimeout(() => show(false), Math.max(0, LONG_MS - performance.now()));
}

function show(atOnce: boolean) {
  const screen = document.getElementById('loading');
  if (!screen || screen.getAttribute('role') === 'alert') return;
  const box = Object.assign(make('div'), { id: 'timing' });
  screen.querySelector('.status')!.before(box);

  let stop: () => void = () => undefined;
  const offer = () => {
    stop();
    open = false;
    box.className = '';
    box.replaceChildren(button('待つ間に、押すタイミングを合わせる', () => measure(), 'plain'));
    closed();
  };
  const measure = (told = `白い線が中央の線に重なる瞬間に、下の枠かスペースキーを${BEATS}回押します。狙った図柄で止まるようにするためのもので、測る約20秒の間は読み込みを止めます。`) => {
    stop();
    open = true;
    box.className = 'open';
    const say = make('div', 'say', told);
    say.setAttribute('role', 'status');
    const strip = make('div', 'strip');
    strip.setAttribute('aria-hidden', 'true');
    const pad = button('ここを押すと始まります', () => void run(), 'pad');
    const acts = make('div', 'acts');
    acts.append((skip = button('', offer, 'plain')));
    label();
    box.replaceChildren(make('h2', '', '押すタイミングを合わせる'), say, strip, pad, acts);

    if (!document.getElementById('notice')) pad.focus();

    let running = false;
    // without the focus on the frame, as after the first notice
    const key = (e: KeyboardEvent) => {
      if (running || e.key !== ' ' || e.repeat || document.getElementById('notice') || e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      void run();
    };
    window.addEventListener('keydown', key);
    stop = () => window.removeEventListener('keydown', key);

    const run = async () => {
      if (running) return;
      running = true;
      pad.textContent = '準備中（数秒かかります）';
      const { quiet, go } = rest();
      const timers: ReturnType<typeof setTimeout>[] = [];
      let deaf = () => undefined as void;
      const off = () => {
        window.removeEventListener('keydown', key);
        timers.forEach(clearTimeout);
        deaf();
        go();
      };
      stop = off;
      await quiet;
      if (!strip.isConnected) return;
      const line = strip.appendChild(make('span'));
      const sweep = line.animate([{ transform: 'translateX(-50%)' }, { transform: 'translateX(50%)' }], { duration: PERIOD, iterations: Infinity });
      const t0 = performance.now() + 1000;
      sweep.startTime = t0 - 2.5 * PERIOD; // in the middle at t0
      const count = make('b', '', String(BEATS));
      pad.replaceChildren(count, '残りの回数');

      // The compositor shows the line a frame before the page could have drawn it there, as it draws the reels and the settings
      // page's line (docs/research/loading.md)
      const gaps: number[] = [];
      let before = 0;
      const frame = (now: number) => {
        if (!line.isConnected) return;
        if (before) gaps.push(now - before);
        before = now;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);

      const taps: number[] = [];
      const end = () => {
        off();
        if (!strip.isConnected) return;
        const m = judge(taps);
        if (m === 'few') return measure('押した回数が足りません。線が重なるたびに、続けて押してください。');
        if (m.spread > UNEVEN_MS) return measure('押す間隔がばらつきました。もう一度、線が重なるたびに押してください。');
        settle(Math.round(m.ms + (gaps.sort((a, b) => a - b)[gaps.length >> 1] ?? 0)), m.spread);
      };
      deaf = listen(pad, t0, taps, () => {
        count.textContent = String(Math.max(0, BEATS - taps.length));
        pad.classList.add('down');
        timers.push(setTimeout(() => pad.classList.remove('down'), 90));
        if (taps.length === BEATS) end();
      });
      timers.push(setTimeout(end, t0 + LENGTH - performance.now()));
    };
  };
  const settle = (value: number, spread: number) => {
    late = value;
    readUntil = performance.now() + READ_MS;
    try {
      localStorage.setItem(KEY, String(value));
    } catch {
      /* storage is full: it holds for this visit */
    }
    const figure = make('div', 'value', `${value} ms`);
    figure.append(make('small', '', `ばらつき ±${spread} ms`));
    const say = make('div', 'say', 'この遅れを差し引いて、狙った図柄で止まるようにしました。設定でいつでも変えられます。');
    say.setAttribute('role', 'status');
    const acts = make('div', 'acts');
    acts.append(button('もう一度測る', () => measure(), 'plain'));
    // still loading: it starts by itself
    if (ready) {
      const go = button('打ち始める', () => closed());
      acts.append(go);
      setTimeout(() => go.focus());
    } else open = false;
    box.replaceChildren(make('h2', '', 'タイミングを合わせました'), say, figure, acts);
  };
  if (atOnce) measure();
  else offer();
}
