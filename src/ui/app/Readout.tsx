import { memo, useLayoutEffect } from 'react';
import { actions, play } from '../bridge.ts';
import { PHONE, SHORT, useMedia, useStore } from '../hooks/use-store.ts';
import { cn } from '../lib/utils.ts';

/**
 * The player's numbers over the cabinet: 差枚 first, then how long since the last hit and how many.
 * Total games are left out on purpose: the cabinet's own display shows them.
 */
export const Readout = memo(function Readout() {
  const v = useStore(play);
  const phone = useMedia(PHONE);
  const short = useMedia(SHORT);
  // in the close-up it only covers the top of the cabinet; the wider views keep clear of it
  const edge = short ? 'left' : phone && v.view !== 'focus' ? 'top' : undefined;
  const money = v.yen ? v.money.toLocaleString() : `${v.money > 0 ? '+' : ''}${v.money}`;
  useLayoutEffect(() => actions.refit(), [edge]);
  return (
    <header data-edge={edge} className="pointer-events-none fixed top-[calc(env(safe-area-inset-top)+12px)] left-[calc(env(safe-area-inset-left)+12px)] z-[6] phone:right-3">
      <h1 className="sr-only">{v.machineName}</h1>
      <dl className="float flex items-end gap-5 rounded-xl px-4 py-2 whitespace-nowrap phone:justify-between phone:gap-2 short:flex-col short:items-start short:gap-1.5 short:px-3">
        <div>
          <dt className="text-xs text-muted-foreground">{v.yen ? '収支' : '差枚'}</dt>
          <dd className={cn('font-gauge text-[28px] leading-none', money.length > 7 && 'phone:text-2xl short:text-2xl')}>
            {money}
            {v.yen && <Unit>円</Unit>}
          </dd>
        </div>
        {/* while something runs, 前回から has nothing to say: its place tells what runs instead */}
        {v.status ? (
          <Small
            label={v.status.label}
            unit={v.status.unit}
            value={<span className="text-highlight">{v.status.value}</span>}
            extra={
              v.status.gain && (
                <span className="ml-2">
                  {v.status.gain}
                  <Unit>枚</Unit>
                </span>
              )
            }
          />
        ) : (
          <Small label="前回から" value={v.since ?? '–'} unit={v.since === null ? '' : 'G'} />
        )}
        <Small label={v.isAt ? 'CZ' : 'BIG'} value={v.hitA} />
        <Small label={v.isAt ? 'AT' : 'REG'} value={v.hitB} />
      </dl>
    </header>
  );
});

const Unit = ({ children }: { children: React.ReactNode }) => <small className="ml-0.5 text-sm">{children}</small>;

function Small({ label, value, unit, extra }: { label: string; value: React.ReactNode; unit?: string; extra?: React.ReactNode }) {
  return (
    <div className="short:flex short:items-baseline short:gap-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-gauge text-xl leading-none">
        {value}
        {unit && <Unit>{unit}</Unit>}
        {extra}
      </dd>
    </div>
  );
}
