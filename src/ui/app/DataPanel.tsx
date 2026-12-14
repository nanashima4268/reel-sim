import { ChevronRight, X } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/ui/components/ui/dialog';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/ui/components/ui/drawer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/components/ui/tabs';
import { actions, type AnswerView, data, dataOpen, type DataView, type TableView } from '../bridge.ts';
import { useMedia, useStore } from '../hooks/use-store.ts';
import { cn } from '../lib/utils.ts';

const TAB_KEY = 'rs.ui.dataTab';
const TABS = [
  ['counter', '台上'],
  ['roles', '小役'],
  ['estimate', '推測'],
  ['history', '履歴'],
] as const;
type Tab = (typeof TABS)[number][0];
const savedTab = (): Tab => {
  try {
    const t = localStorage.getItem(TAB_KEY);
    return TABS.some(([k]) => k === t) ? (t as Tab) : 'counter';
  } catch {
    return 'counter';
  }
};

/**
 * The data screen (docs/ui/PLAN.md §3.2). Desktop: a panel on the right that leaves the
 * cabinet playable. Phone: a sheet from the bottom, the reels stay visible above it.
 */
export const DataPanel = memo(function DataPanel() {
  const open = useStore(dataOpen);
  const phone = useMedia('(max-width: 730px)');
  if (phone) {
    return (
      <Drawer open={open} onOpenChange={(o) => dataOpen.set(o)} modal={false}>
        <DrawerContent className="bottom-(--foot)! h-[min(64dvh,calc(100dvh-var(--head)-var(--foot)-40px))] max-h-none! border-brass/40">
          <DrawerTitle className="sr-only">データ</DrawerTitle>
          <DrawerDescription className="sr-only">遊技の記録と設定の推測</DrawerDescription>
          <Body />
        </DrawerContent>
      </Drawer>
    );
  }
  if (!open) return null;
  return (
    <aside aria-label="データ" className="fixed top-[calc(var(--head)+6px)] right-2 bottom-[calc(var(--foot)+6px)] z-[4] flex w-[min(400px,calc(100vw-16px))] flex-col rounded-xl border border-brass/40 bg-popover/95 shadow-[0_18px_64px_#000b] backdrop-blur-sm">
      <Body />
    </aside>
  );
});

function Body() {
  const v = useStore(data);
  const [tab, setTab] = useState<Tab>(savedTab);
  const choose = (t: string) => {
    setTab(t as Tab);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* not saved */
    }
  };
  if (!v) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-2 pb-3">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-bold tracking-wide text-brass">データ</h2>
        <Button variant="ghost" size="icon-lg" aria-label="データを閉じる" onClick={() => dataOpen.set(false)}>
          <X />
        </Button>
      </div>
      <dl className="grid grid-cols-4 gap-1.5">
        {v.summary.map((s) => (
          <div key={s.label} className="rounded-md bg-card px-2 py-1.5">
            <dt className="text-[11px] text-muted-foreground">{s.label}</dt>
            <dd className="font-gauge text-lg leading-tight font-bold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>
      <Tabs value={tab} onValueChange={choose} className="min-h-0 flex-1 gap-3">
        <TabsList className="h-9! w-full bg-muted">
          {TABS.map(([k, name]) => (
            <TabsTrigger key={k} value={k} className="data-active:bg-card data-active:text-foreground data-active:shadow-[inset_0_-2px_var(--highlight)]">
              {name}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
          <TabsContent value="counter" className="flex flex-col gap-2">
            <CounterMirror />
            <div role="group" aria-label="カウンター操作" data-counter-controls data-vaul-no-drag
              className="grid grid-cols-[1fr_1.5fr_1fr_1fr_1fr_1fr] gap-1">
              {([['call', '呼出'], ['menu', 'メニュー'], ['left', '◀'], ['right', '▶'], ['ok', '決定'], ['back', '戻る']] as const).map(([key, label]) => (
                <button type="button" key={key} onClick={() => actions.counterPress(key)}
                  aria-label={key === 'left' ? '前へ' : key === 'right' ? '次へ' : label}
                  className={cn('h-11 touch-manipulation rounded-md border border-white/20 bg-linear-to-b from-white/10 to-black/30 text-xs font-bold shadow-sm hover:brightness-125 active:translate-y-px focus-visible:outline-2 focus-visible:outline-brass',
                    key === 'ok' ? 'bg-brass text-black' : key === 'call' ? 'bg-rose-950 text-rose-100' : 'bg-slate-800 text-white')}>
                  {label}
                </button>
              ))}
            </div>
            <Slump values={v.slump} />
          </TabsContent>
          <TabsContent value="roles">
            <Table t={v.roles} />
          </TabsContent>
          <TabsContent value="estimate" className="flex flex-col gap-3">
            <Estimate v={v} />
          </TabsContent>
          <TabsContent value="history">
            {v.history.items.length ? (
              <ol aria-label={v.history.title} className="columns-2 gap-4 pl-5 text-sm tabular-nums marker:text-muted-foreground">
                {v.history.items.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">まだありません</p>
            )}
          </TabsContent>
        </div>
      </Tabs>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 border-t pt-2 text-xs text-muted-foreground">
        {v.meta.map((m) => (
          <div key={m.label} className="contents">
            <dt>{m.label}</dt>
            <dd className="text-right tabular-nums">{m.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** the counter's LCD, drawn by main.ts into this canvas while the screen is open */
function CounterMirror() {
  return (
    <canvas
      ref={(c) => {
        actions.setCounterCanvas(c);
        return () => actions.setCounterCanvas(null);
      }}
      width={800}
      height={480}
      role="img"
      aria-label="台上のデータカウンターの液晶（数字は上の要約と同じ）"
      className="block h-auto w-full rounded-md bg-[#060b1c]"
    />
  );
}

/** 差枚 over the session; redrawn when a game is added */
function Slump({ values }: { values: readonly number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const n = values.length;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const css = getComputedStyle(c);
    const dpr = Math.min(devicePixelRatio, 2);
    c.width = c.clientWidth * dpr;
    c.height = c.clientHeight * dpr;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    const max = Math.max(100, ...values.map(Math.abs));
    const y = (v: number) => c.height / 2 - (v / max) * (c.height / 2 - 6 * dpr);
    g.strokeStyle = css.getPropertyValue('--border');
    g.beginPath();
    g.moveTo(0, y(0));
    g.lineTo(c.width, y(0));
    g.stroke();
    g.strokeStyle = css.getPropertyValue('--bar');
    g.lineWidth = 2 * dpr;
    g.beginPath();
    const step = Math.max(1, Math.floor(n / c.width));
    for (let i = 0; i < n; i += step) {
      const x = (i / Math.max(1, n - 1)) * c.width;
      if (i === 0) g.moveTo(x, y(values[i]));
      else g.lineTo(x, y(values[i]));
    }
    g.stroke();
    g.fillStyle = css.getPropertyValue('--muted-foreground');
    g.font = `${11 * dpr}px sans-serif`;
    g.fillText(`差枚 ±${max}枚`, 4 * dpr, 12 * dpr);
  }, [values, n]);
  const last = values[n - 1] ?? 0;
  return <canvas ref={ref} role="img" aria-label={`差枚の推移（${n - 1}ゲーム、今 ${last > 0 ? '+' : ''}${last}枚）`} className="block h-28 w-full rounded-md bg-[#0d0d10]" />;
}

function Table({ t }: { t: TableView }) {
  return (
    <table className="w-full border-collapse text-sm tabular-nums">
      <thead>
        <tr>
          {t.head.map((h, i) => (
            <th key={i} scope="col" className={cn('border-b px-1 py-1 text-xs font-medium text-brass', i ? 'text-right' : 'text-left')}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {t.rows.map((r, i) => (
          <tr key={i} className="even:bg-white/[.03]">
            {r.map((c, j) =>
              j ? (
                <td key={j} className="border-b border-border/60 px-1 py-1 text-right">
                  {c}
                </td>
              ) : (
                <th key={j} scope="row" className="border-b border-border/60 px-1 py-1 text-left font-normal">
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

function Bars({ p, label, tone = 'bar' }: { p: number[]; label: string; tone?: 'bar' | 'reg' }) {
  return (
    <ul aria-label={label} className="grid grid-cols-[3.4em_1fr_3.6em] items-center gap-x-2 gap-y-1 text-xs tabular-nums">
      {p.map((v, i) => (
        <li key={i} className="contents">
          <span>設定{i + 1}</span>
          <span className="h-3.5 overflow-hidden rounded-sm bg-muted" aria-hidden>
            <span className={cn('block h-full', tone === 'bar' ? 'bg-bar' : 'bg-hit-reg')} style={{ width: `${(v * 100).toFixed(1)}%` }} />
          </span>
          <span className="text-right">{(v * 100).toFixed(1)}%</span>
        </li>
      ))}
    </ul>
  );
}

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Collapsible className="rounded-md border">
      <CollapsibleTrigger className="group flex w-full items-center gap-1.5 px-2.5 py-2 text-left text-xs text-muted-foreground hover:text-foreground">
        <ChevronRight className="size-3.5 transition-transform group-data-[state=open]:rotate-90" aria-hidden />
        {title}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-2 px-2.5 pb-2.5">{children}</CollapsibleContent>
    </Collapsible>
  );
}

function Estimate({ v }: { v: DataView }) {
  const e = v.estimate;
  const [answer, setAnswer] = useState<'closed' | 'confirm' | AnswerView>('closed');
  return (
    <>
      <p className="text-xs leading-relaxed text-muted-foreground">{e.note}</p>
      <Bars p={e.visible} label="設定ごとの確率（見える情報）" />
      {e.tables.map((t, i) => (
        <Table key={i} t={t} />
      ))}
      {e.internal && (
        <Fold title="内部の当選情報も使う推測（練習用・実機では見えません）">
          <Bars p={e.internal} label="設定ごとの確率（内部の当選情報も使う）" tone="reg" />
        </Fold>
      )}
      {e.parts.length > 0 && (
        <Fold title="要素ごとの推測">
          {e.parts.map((pt) => (
            <div key={pt.name} className="flex flex-col gap-1">
              <p className="text-xs text-muted-foreground">{pt.name}</p>
              <Bars p={pt.post} label={`設定ごとの確率（${pt.name}）`} />
            </div>
          ))}
        </Fold>
      )}
      <Button className="mt-1 h-11 border-brass/60 font-bold" onClick={() => setAnswer('confirm')}>
        終了して答え合わせ
      </Button>
      <Dialog open={answer !== 'closed'} onOpenChange={(o) => !o && setAnswer('closed')}>
        <DialogContent className="border-brass/40 sm:max-w-md">
          {answer === 'confirm' ? (
            <>
              <DialogHeader>
                <DialogTitle>答え合わせ</DialogTitle>
                <DialogDescription>この台の設定を表示します。表示した後も打ち続けられますが、この台での推測の練習にはならなくなります。</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" className="h-10" onClick={() => setAnswer('closed')}>
                  やめる
                </Button>
                <Button className="h-10 font-bold" onClick={() => setAnswer(actions.reveal())}>
                  設定を見る
                </Button>
              </DialogFooter>
            </>
          ) : answer !== 'closed' ? (
            <>
              <DialogHeader>
                <DialogTitle>答え合わせ</DialogTitle>
                <DialogDescription>{answer.note}</DialogDescription>
              </DialogHeader>
              <p className="text-center text-lg">
                この台の設定は <strong className="font-gauge text-4xl text-highlight">設定{answer.setting}</strong>
              </p>
              <Table t={{ head: ['項目', '値'], rows: answer.rows }} />
              <DialogFooter>
                <Button variant="outline" className="h-10" onClick={() => setAnswer('closed')}>
                  続ける
                </Button>
                <Button className="h-10 font-bold" onClick={() => actions.newMachine()}>
                  新しい台で打つ
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
