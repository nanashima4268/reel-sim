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
  const [, series, name] = /^(\S+号機)\s+(.*)$/.exec(v.machineName) ?? ['', '', v.machineName];
  return (
    <header className="console-bar fixed inset-x-0 top-0 z-[1] flex h-(--head) items-center px-[3vw] pt-[env(safe-area-inset-top)] text-ivory phone:px-0 short:px-2">
      <h1 className="mr-auto flex items-center gap-3 font-display text-[20px] font-normal tracking-[.055em] phone:hidden short:font-sans short:text-xs short:font-bold">
        <Emblem className="w-[42px] text-brass short:hidden" />
        {/* the display face clogs up on dense kanji at this size: only the name itself uses it */}
        <span className="flex items-baseline gap-2">
          <span className="font-sans text-sm font-bold tracking-normal short:text-xs">{series}</span>
          {name}
        </span>
      </h1>
      <dl className="flex h-full items-center phone:w-full phone:justify-around short:gap-4">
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
    <div className={cn('min-w-[88px] border-l border-white/12 px-4 text-center first:border-l-0 phone:min-w-0 phone:border-0 phone:px-0', 'short:flex short:items-baseline short:gap-1 short:border-0 short:px-0')}>
      <dt className="text-[11px] tracking-[.08em] text-[#c5c9d8] phone:text-[10px]">{label}</dt>
      <dd className="font-gauge text-[24px] leading-[1.1] font-bold text-gauge tabular-nums [text-shadow:0_0_10px_#ffa62555] phone:text-[19px] short:text-sm">{value}</dd>
    </div>
  );
}
