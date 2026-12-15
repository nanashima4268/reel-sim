import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CircleHelp, LocateFixed, type LucideIcon, Minus, PanelBottom, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { actions, info, play, type ViewMode } from '../bridge.ts';
import { useMedia, useStore } from '../hooks/use-store.ts';
import { cn } from '../lib/utils.ts';

/** what the camera understands; left, right, up and down move the point it looks at */
type Move = 'in' | 'out' | 'left' | 'right' | 'up' | 'down' | 'reset' | 'tray';
/** src/front listens for this; the UI only asks */
const send = (detail: Move) => window.dispatchEvent(new CustomEvent<Move>('rs-camera', { detail }));

/** machines played with medals have a tray to look into */
const MEDAL_MACHINES = new Set(['m1', 'm3']);

const VIEWS: [ViewMode, string][] = [['focus', '拡大'], ['full', '全体'], ['counter', '台上']];

const HOLD_MS = 350;
const REPEAT_MS = 110;

/**
 * The views and the camera's keys, opened from the dock. Wide and low screens: a 3×3 pad in the left corner.
 * Phone: two rows over the actions, arrows laid out as on a keyboard. data-edge keeps the cabinet clear of it.
 */
export function CameraPad({ phone }: { phone: boolean }) {
  const hasTray = MEDAL_MACHINES.has(useStore(info).current.machine);
  const view = useStore(play).view;
  const [help, setHelp] = useState(false);
  const helpKey = useRef<HTMLButtonElement>(null);
  // the note may lie over the cabinet: presses go through it, and the next one anywhere puts it away
  useEffect(() => {
    if (!help) return;
    const close = (e: PointerEvent) => !helpKey.current?.contains(e.target as Node) && setHelp(false);
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [help]);
  return (
    <div
      role="group"
      aria-label="カメラの操作"
      data-edge={phone ? 'bottom' : 'left'}
      className={cn(
        'float fixed z-[5] grid gap-0.5 rounded-xl p-1.5',
        phone
          ? "bottom-[calc(env(safe-area-inset-bottom)+124px)] left-1/2 -translate-x-1/2 grid-cols-[repeat(3,44px)_8px_repeat(3,44px)] [grid-template-areas:'view_view_view_view_view_view_view'_'out_in_reset_._._up_.'_'help_tray_._._left_down_right']"
          : "bottom-4 left-[calc(env(safe-area-inset-left)+12px)] grid-cols-[repeat(3,44px)] [grid-template-areas:'view_view_view'_'out_up_in'_'left_reset_right'_'tray_down_help'] short:bottom-2",
      )}
    >
      <div role="radiogroup" aria-label="視点" className="mb-0.5 grid grid-cols-3 gap-0.5" style={{ gridArea: 'view' }}>
        {VIEWS.map(([v, name]) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => actions.setView(v)} className={cn('h-11 touch-manipulation rounded-lg text-xs text-muted-foreground select-none hover:bg-accent active:bg-card', view === v && 'bg-card font-bold text-highlight')}>
            {name}
          </button>
        ))}
      </div>
      <PadKey area="out" name="縮小" icon={Minus} move="out" hold />
      <PadKey area="in" name="拡大" icon={Plus} move="in" hold />
      <PadKey area="up" name="上へ動かす" icon={ArrowUp} move="up" hold />
      <PadKey area="left" name="左へ動かす" icon={ArrowLeft} move="left" hold />
      <PadKey area="right" name="右へ動かす" icon={ArrowRight} move="right" hold />
      <PadKey area="down" name="下へ動かす" icon={ArrowDown} move="down" hold />
      <PadKey area="reset" name="正面に戻す" icon={LocateFixed} move="reset" />
      {hasTray && <PadKey area="tray" name="下皿を見る" icon={PanelBottom} move="tray" />}
      <button ref={helpKey} type="button" aria-label="カメラの使い方" title="使い方" aria-expanded={help} onClick={() => setHelp(!help)} className={cn(KEY, help && 'bg-card text-highlight')} style={{ gridArea: 'help' }}>
        <CircleHelp aria-hidden className="size-5" strokeWidth={1.75} />
      </button>
      {help && <Help hasTray={hasTray} phone={phone} />}
    </div>
  );
}

const KEY = 'grid size-11 touch-manipulation place-items-center rounded-lg text-foreground select-none [-webkit-touch-callout:none] hover:bg-accent active:bg-card';

/** one step per press; `hold` keys go on while held down */
function PadKey({ area, name, icon: Icon, move, hold }: { area: string; name: string; icon: LucideIcon; move: Move; hold?: boolean }) {
  const timer = useRef(0);
  const stop = () => {
    clearTimeout(timer.current);
    clearInterval(timer.current);
  };
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      className={KEY}
      style={{ gridArea: area }}
      onPointerDown={(e) => {
        if (e.button) return;
        stop();
        send(move);
        if (hold) timer.current = window.setTimeout(() => (timer.current = window.setInterval(() => send(move), REPEAT_MS)), HOLD_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      // keyboard and screen readers click without a pointer (detail 0)
      onClick={(e) => e.detail === 0 && send(move)}
    >
      <Icon aria-hidden className="size-5" strokeWidth={1.75} />
    </button>
  );
}

function Help({ hasTray, phone }: { hasTray: boolean; phone: boolean }) {
  const touch = useMedia('(hover: none) and (pointer: coarse)');
  const ways = touch
    ? [
        ['2本指でつまむ', '拡大・もどす'],
        ['空いた部分をなぞる', '向きを変える'],
        ['2本指でなぞる', '動かす'],
      ]
    : [
        ['ホイール', '拡大・もどす'],
        ['空いた部分をドラッグ', '向きを変える'],
        ['Shift＋ドラッグ', '動かす'],
      ];
  const keys: [LucideIcon, string][] = [[LocateFixed, '正面に戻す'], ...(hasTray ? [[PanelBottom, '下皿を見る'] as [LucideIcon, string]] : [])];
  return (
    <div role="status" className={cn('float pointer-events-none absolute z-[1] flex w-72 flex-col gap-2 rounded-xl p-4 text-sm', phone ? 'bottom-full left-0 mb-2' : 'bottom-full left-0 mb-2 short:bottom-0 short:left-full short:mb-0 short:ml-2')}>
      <p className="font-bold">台の上でも動かせます</p>
      <dl className="flex flex-col gap-1.5">
        {ways.map(([how, what]) => (
          <div key={how} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{how}</dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t pt-2 text-xs text-muted-foreground">
        {keys.map(([Icon, text]) => (
          <li key={text} className="flex items-center gap-1.5">
            <Icon aria-hidden className="size-4" strokeWidth={1.75} />
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}
