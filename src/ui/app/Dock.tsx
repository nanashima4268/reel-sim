import { Camera, ChartColumn, Maximize, RectangleVertical, RefreshCw, SlidersHorizontal, Store as Hall, Volume2, VolumeX } from 'lucide-react';
import { memo, useLayoutEffect } from 'react';
import { actions, cameraOpen, play, screen, type Screen, type ViewMode } from '../bridge.ts';
import { PHONE, SHORT, useMedia, useStore } from '../hooks/use-store.ts';
import { cn } from '../lib/utils.ts';
import { CameraPad } from './Camera.tsx';

const VIEW_NAME: Record<ViewMode, string> = { focus: '拡大', full: '全体', counter: '台上' };
const PLACES: { to: Screen; name: string; icon: typeof Hall; with?: Screen[] }[] = [
  { to: 'data', name: 'データ', icon: ChartColumn },
  { to: 'pick', name: '台を選ぶ', icon: Hall },
  { to: 'settings', name: '設定', icon: SlidersHorizontal, with: ['about', 'calib', 'tune'] },
];

/**
 * Two kinds of control, kept apart: what acts on the machine now (auto, view, sound), and where
 * to go (data, machines, settings). Wide: one dock at the bottom. Low: the dock stands on the right
 * edge. Phone: the places are a tab bar, the actions float above it while playing.
 */
export const Dock = memo(function Dock() {
  const phone = useMedia(PHONE);
  const low = useMedia(SHORT);
  const at = useStore(screen);
  const camera = useStore(cameraOpen);
  useLayoutEffect(() => actions.refit(), [phone, low, camera]);
  if (phone)
    return (
      <>
        {(at === 'none' || at === 'tune') && (
          <div role="group" aria-label="台の操作" data-edge={at === 'none' ? 'bottom' : undefined} className={cn('fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+72px)] z-[5] grid grid-cols-4 gap-2', at === 'tune' && 'hidden')}>
            <Acts className="float h-11 flex-row gap-1.5 rounded-lg" />
          </div>
        )}
        {camera && at === 'none' && <CameraPad phone />}
        <nav aria-label="画面" className="fixed inset-x-0 bottom-0 z-[6] flex border-t bg-background px-2 pb-[env(safe-area-inset-bottom)]">
          <Key name="遊技" icon={RectangleVertical} on={at === 'none'} onClick={() => screen.set('none')} className="h-[60px]" current />
          <Places className="h-[60px]" current />
        </nav>
      </>
    );
  if (low)
    return (
      <>
        {camera && <CameraPad phone={false} />}
        <div data-edge="right" className="float fixed top-1/2 right-[calc(env(safe-area-inset-right)+8px)] z-[6] flex -translate-y-1/2 flex-col gap-0.5 rounded-xl p-1">
          {/* seven keys have to fit a screen 360 px high */}
          <DockKeys className="h-[46px] w-[60px] flex-none gap-0.5" />
        </div>
      </>
    );
  return (
    <>
      {camera && <CameraPad phone={false} />}
      <div data-edge="bottom" className="float fixed bottom-4 z-[6] flex -translate-x-1/2 items-center gap-1 rounded-xl p-1.5 transition-[left] duration-200 motion-reduce:transition-none" style={{ left: 'calc((100vw - var(--panel, 0px)) / 2)' }}>
        <DockKeys className="h-14 w-[72px] flex-none" />
      </div>
    </>
  );
});

const DockKeys = ({ className }: { className: string }) => (
  <>
    <div role="group" aria-label="台の操作" className="contents">
      <Acts className={className} />
    </div>
    <span aria-hidden className="mx-1 h-8 w-px bg-border short:my-0.5 short:h-px short:w-auto" />
    <nav aria-label="画面" className="contents">
      <Places className={className} />
    </nav>
  </>
);

function Acts({ className }: { className: string }) {
  const v = useStore(play);
  const camera = useStore(cameraOpen);
  return (
    <>
      <Key name={v.auto ? 'オート中' : 'オート'} icon={RefreshCw} on={v.auto} pressed onClick={() => actions.toggleAuto()} className={className} />
      <Key name={VIEW_NAME[v.view]} label={`視点を切り替える（今は${VIEW_NAME[v.view]}）`} icon={Maximize} onClick={() => actions.cycleView()} className={className} />
      <Key name="カメラ" icon={Camera} on={camera} pressed onClick={() => cameraOpen.set(!camera)} className={className} />
      <Key name={v.muted ? '消音中' : '音'} label={v.muted ? '音を出す' : '音を消す'} icon={v.muted ? VolumeX : Volume2} on={v.muted} onClick={() => actions.setMuted(!v.muted)} className={className} />
    </>
  );
}

function Places({ className, current }: { className: string; current?: boolean }) {
  const at = useStore(screen);
  return (
    <>
      {PLACES.map((p) => {
        const on = at === p.to || !!p.with?.includes(at);
        // in the tab bar a tab stays put; in the dock the same key also closes its panel
        return <Key key={p.to} name={p.name} icon={p.icon} on={on} current={current} pressed={!current} onClick={() => screen.set(on && !current ? 'none' : p.to)} className={className} />;
      })}
    </>
  );
}

function Key({ name, label, icon: Icon, on, pressed, current, onClick, className }: { name: string; label?: string; icon: typeof Hall; on?: boolean; pressed?: boolean; current?: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed ? !!on : undefined}
      aria-current={current && on ? 'page' : undefined}
      onClick={onClick}
      className={cn('flex flex-1 touch-manipulation flex-col items-center justify-center gap-1 rounded-lg text-xs whitespace-nowrap text-muted-foreground select-none hover:bg-accent hover:text-foreground active:bg-card', on && 'font-bold text-foreground', on && !current && 'bg-card', className)}
    >
      <Icon aria-hidden className={cn('size-5 shrink-0', on && 'text-highlight')} strokeWidth={1.75} />
      {name}
    </button>
  );
}
