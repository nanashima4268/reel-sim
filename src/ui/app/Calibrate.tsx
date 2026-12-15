import { useEffect, useRef, useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { actions, screen } from '../bridge.ts';
import { Scroll } from './Panel.tsx';
import { Note } from './parts.tsx';

const PERIOD = 750;
const BEATS = 20;
const SKIP = 4;

/** tap in rhythm with a moving line, so reaction time cancels out and only the device's delay is left */
export default function Calibrate() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<HTMLButtonElement>(null);
  const run = useRef({ t0: 0, taps: [] as number[] });
  const [state, setState] = useState<'ready' | 'running' | 'few' | { ms: number; spread: number }>('ready');
  const [count, setCount] = useState(0);
  const running = state === 'running';

  const start = () => {
    run.current = { t0: performance.now() + 1000, taps: [] };
    setCount(0);
    setState('running');
  };

  useEffect(() => {
    if (!running) return;
    const tap = (ts: number) => {
      const r = run.current;
      const k = Math.round((ts - r.t0) / PERIOD);
      if (k < 0 || k > BEATS) return;
      r.taps.push(ts - (r.t0 + k * PERIOD));
      setCount(r.taps.length);
    };
    const touch = (e: TouchEvent) => (tap(e.timeStamp), e.preventDefault());
    const mouse = (e: MouseEvent) => tap(e.timeStamp);
    const key = (e: KeyboardEvent) => {
      if (e.key !== ' ') return;
      if (!e.repeat) tap(e.timeStamp);
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const el = pad.current!;
    el.addEventListener('touchstart', touch, { passive: false });
    el.addEventListener('mousedown', mouse);
    window.addEventListener('keydown', key, true);
    let raf = 0;
    const draw = (now: number) => {
      const c = canvas.current!;
      const dpr = Math.min(devicePixelRatio, 2);
      if (c.width !== c.clientWidth * dpr) [c.width, c.height] = [c.clientWidth * dpr, c.clientHeight * dpr];
      const g = c.getContext('2d')!;
      const { t0, taps } = run.current;
      g.clearRect(0, 0, c.width, c.height);
      const ph = ((((now - t0) % PERIOD) + PERIOD) % PERIOD) / PERIOD; // 0 at the beat
      g.fillStyle = '#fff';
      g.fillRect(c.width / 2 + (ph < 0.5 ? ph : ph - 1) * c.width - 3 * dpr, 12 * dpr, 6 * dpr, c.height - 24 * dpr);
      if (now - t0 > PERIOD * (BEATS + 1)) {
        const use = taps.slice(SKIP).sort((a, b) => a - b);
        const q = (k: number) => use[Math.floor(use.length * k)];
        setState(use.length < 8 ? 'few' : { ms: Math.round(q(0.5)), spread: Math.round((q(0.75) - q(0.25)) / 2) });
      } else raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('touchstart', touch);
      el.removeEventListener('mousedown', mouse);
      window.removeEventListener('keydown', key, true);
    };
  }, [running]);

  const done = typeof state === 'object' ? state : null;
  return (
    <Scroll
      foot={
        done && (
          <span className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="panel" onClick={start}>
              もう一度測る
            </Button>
            <Button
              size="panel"
              className="font-bold"
              onClick={() => {
                actions.setPrefs({ offset: done.ms });
                screen.set('settings');
              }}
            >
              この値を使う
            </Button>
          </span>
        )
      }
    >
      <p className="text-sm">白い線が中央の線に重なる瞬間に、下の枠をタップするかスペースキーを押します。リズムに合わせて20回。最初の4回は数えません。</p>
      <canvas ref={canvas} aria-hidden className="block h-24 w-full rounded-lg bg-[linear-gradient(var(--highlight),var(--highlight))] bg-[length:4px_100%] bg-center bg-no-repeat" style={{ backgroundColor: 'var(--muted)' }} />
      <button
        ref={pad}
        type="button"
        onClick={running ? undefined : start}
        className="h-40 touch-none rounded-xl border-2 border-dashed border-input text-base select-none active:bg-card"
      >
        {running ? `${count} / ${BEATS}` : done ? '測り終えました' : 'ここを押すと始まります'}
      </button>
      <div role="status">
        {state === 'few' && <p className="text-sm">押した回数が足りません（{count}回）。枠を押すと、もう一度始まります。</p>}
        {done && (
          <>
            <p className="flex items-baseline gap-2">
              ずれ <strong className="font-gauge text-[40px] leading-none">{done.ms}</strong> ms
            </p>
            <Note>ばらつきは ±{done.spread}ms。プラスは、押した合図が遅れて届いていることを表します。</Note>
          </>
        )}
      </div>
    </Scroll>
  );
}
