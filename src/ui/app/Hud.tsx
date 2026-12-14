import { memo } from 'react';
import { play } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';
import { cn } from '../lib/utils.ts';

/** the machine's emblem (hand drawn, from the previous index.html) */
function Emblem({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 56 36" fill="currentColor" className={className}>
      <path d="M0 5h17l7 8H8zm56 0H39l-7 8h16zM9 16h11l6 8h-9zm38 0H36l-6 8h9zM28 0l6 8-6 9-6-9zm0 23 5 6-5 7-5-7z" />
    </svg>
  );
}

const fmtMoney = (yen: boolean, v: number) => (yen ? `${v.toLocaleString()}円` : `${v > 0 ? '+' : ''}${v}`);

/**
 * The gauge bar above the cabinet: the player's own numbers only (差枚, games, hits).
 * Desktop: machine name on the left, three gauges on the right. Phone: three gauges only.
 */
export const Hud = memo(function Hud() {
  const v = useStore(play);
  return (
    <header className="console-bar fixed inset-x-0 top-0 z-[1] flex h-(--head) items-center px-[3vw] pt-[env(safe-area-inset-top)] text-ivory max-[730px]:px-0 [@media(max-height:520px)]:px-2">
      <h1 className="mr-auto flex items-center gap-3 font-display text-[19px] font-bold tracking-[.055em] max-[730px]:hidden [@media(max-height:520px)]:text-xs">
        <Emblem className="w-[42px] text-brass [@media(max-height:520px)]:hidden" />
        {v.machineName}
      </h1>
      <dl className="flex h-full items-center max-[730px]:w-full max-[730px]:justify-around [@media(max-height:520px)]:gap-4">
        <Gauge label={v.yen ? '収支' : '差枚'} value={fmtMoney(v.yen, v.money)} />
        <Gauge label="ゲーム" value={String(v.games)} />
        <Gauge
          label={v.isAt ? 'CZ / AT' : 'BIG / REG'}
          value={
            <>
              <span className="text-hit-big [text-shadow:0_0_10px_#e928544d]">{v.hitA}</span>
              <span className="px-1 text-muted-foreground">/</span>
              <span className="text-hit-reg [text-shadow:0_0_10px_#55baff44]">{v.hitB}</span>
            </>
          }
        />
      </dl>
      {v.mode && (
        <p role="status" className="absolute top-full left-1/2 -translate-x-1/2 border border-brass bg-[#540c21ee] px-3.5 py-0.5 text-sm whitespace-nowrap">
          {v.mode}
        </p>
      )}
    </header>
  );
});

function Gauge({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className={cn('min-w-[88px] border-l border-white/12 px-4 text-center first:border-l-0 max-[730px]:min-w-0 max-[730px]:border-0 max-[730px]:px-0', '[@media(max-height:520px)]:flex [@media(max-height:520px)]:items-baseline [@media(max-height:520px)]:gap-1 [@media(max-height:520px)]:border-0 [@media(max-height:520px)]:px-0')}>
      <dt className="text-[11px] tracking-[.08em] text-[#c5c9d8] max-[730px]:text-[10px]">{label}</dt>
      <dd className="font-gauge text-[24px] leading-[1.1] font-bold text-gauge tabular-nums [text-shadow:0_0_10px_#ffa62555] max-[730px]:text-[19px] [@media(max-height:520px)]:text-sm">{value}</dd>
    </div>
  );
}
