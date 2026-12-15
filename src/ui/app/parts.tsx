import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/components/ui/collapsible';
import { Input } from '@/ui/components/ui/input';
import type { TableView } from '../bridge.ts';
import { cn } from '../lib/utils.ts';

/** a titled group; the gap between groups is larger than inside one, so no lines are needed */
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-sm font-bold">{title}</h3>
      {children}
    </section>
  );
}

/** label on the left, control on the right, 44 px high */
export function Row({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      {children}
    </div>
  );
}

export const Note = ({ children }: { children: React.ReactNode }) => <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>;
export const Kbd = ({ children }: { children: React.ReactNode }) => <kbd>{children}</kbd>;

/** names left, figures right and in the narrow face, so they compare down the column */
const FIGURE = /^[^ぁ-んァ-ヶ一-龠]*[G枚回%）)]?$/;

export function Table({ t, label }: { t: TableView; label: string }) {
  // a column of words reads from the left like the names; only figures line up on the right
  const words = t.head.map((_, j) => j > 0 && t.rows.some((r) => r[j] && !FIGURE.test(r[j])));
  return (
    <table aria-label={label} className="w-full border-collapse text-sm">
      <thead>
        <tr>
          {t.head.map((h, i) => (
            <th key={i} scope="col" className={cn('px-1 pb-1 text-xs font-normal text-muted-foreground', i && !words[i] ? 'text-right' : 'text-left', words[i] && 'pl-4')}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {t.rows.map((r, i) => (
          <tr key={i} className="border-t">
            {r.map((c, j) =>
              j ? (
                <td key={j} className={cn('px-1 py-1.5 tabular-nums', words[j] ? 'pl-4 text-left' : 'text-right font-gauge text-lg leading-none')}>
                  {c}
                </td>
              ) : (
                <th key={j} scope="row" className="px-1 py-1.5 text-left font-normal tabular-nums">
                  {c}
                </th>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** something most players never need */
export function More({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <Collapsible defaultOpen={open}>
      <CollapsibleTrigger className="group flex min-h-11 w-full items-center gap-2 text-left text-sm text-muted-foreground hover:text-foreground">
        <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" aria-hidden />
        {title}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-4 pb-2">{children}</CollapsibleContent>
    </Collapsible>
  );
}

export function Range({ id, value, min, max, step, text, onChange }: { id: string; value: number; min: number; max: number; step: number; text: string; onChange: (v: number) => void }) {
  return (
    <span className="flex w-52 items-center gap-3">
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(e) => onChange(e.currentTarget.valueAsNumber)} className="range flex-1" style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} />
      <output htmlFor={id} className="w-11 text-right font-gauge text-lg leading-none">
        {text}
      </output>
    </span>
  );
}

/** a number that is saved when the field is left or Enter is pressed (not on every keystroke) */
export function NumberField({ id, value, step, min, unit, onCommit }: { id: string; value: number; step: number; min?: number; unit: string; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = Number(text);
    if (text.trim() !== '' && Number.isFinite(v) && v !== value) onCommit(v);
    else setText(String(value));
  };
  return (
    <span className="flex items-center gap-2">
      <Input id={id} type="number" inputMode="decimal" step={step} min={min} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} className="h-11 w-20 text-right text-base" />
      <span className="w-5 text-sm text-muted-foreground">{unit}</span>
    </span>
  );
}
