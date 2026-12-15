import { useEffect, useRef, useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/components/ui/tabs';
import { actions, type AnswerView, data, type DataView } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';
import { cn } from '../lib/utils.ts';
import { Scroll } from './Panel.tsx';
import { More, Note, Section, Table } from './parts.tsx';

const TAB_KEY = 'rs.ui.dataTab';
const savedTab = () => {
  try {
    return localStorage.getItem(TAB_KEY) === 'hits' ? 'hits' : 'estimate';
  } catch {
    return 'estimate';
  }
};

/** データ: 推測 (what setting is this, and why) and 当たり (what happened on this machine) */
export default function Data() {
  const v = useStore(data);
  const [tab, setTab] = useState(savedTab);
  const [answer, setAnswer] = useState<'ask' | AnswerView | null>(null);
  if (!v) return null;
  const choose = (t: string) => {
    setTab(t as 'hits');
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* not saved */
    }
  };
  if (answer && answer !== 'ask') return <Answer a={answer} back={() => setAnswer(null)} />;
  return (
    <Tabs value={tab} onValueChange={choose} className="min-h-0 flex-1 gap-0">
      <div className="px-5 pb-4">
        <TabsList className="mx-auto flex h-12! w-full max-w-[560px] bg-muted p-0.5">
          {[
            ['estimate', '推測'],
            ['hits', '当たり'],
          ].map(([k, name]) => (
            <TabsTrigger key={k} value={k} className="h-full rounded-md text-sm text-muted-foreground data-active:bg-card data-active:font-bold data-active:text-foreground">
              {name}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      <TabsContent value="estimate" className="flex min-h-0 flex-col">
        <Scroll
          foot={
            answer === 'ask' ? (
              <>
                <p className="text-sm">この台の設定を表示します。打ち続けることもできますが、この台での推測の練習は終わりです。</p>
                <span className="grid grid-cols-2 gap-2">
                  <Button variant="outline" size="panel" onClick={() => setAnswer(null)}>
                    やめる
                  </Button>
                  <Button size="panel" className="font-bold" onClick={() => setAnswer(actions.reveal())}>
                    設定を見る
                  </Button>
                </span>
              </>
            ) : (
              <Button size="panel" variant="outline" onClick={() => setAnswer('ask')}>
                答え合わせをする
              </Button>
            )
          }
        >
          <Estimate v={v} />
        </Scroll>
      </TabsContent>
      <TabsContent value="hits" className="flex min-h-0 flex-col">
        <Scroll>
          <Hits v={v} />
        </Scroll>
      </TabsContent>
    </Tabs>
  );
}

function Estimate({ v }: { v: DataView }) {
  const e = v.estimate;
  const high = (p: number[]) => `${Math.round((p[4] + p[5]) * 100)}%`;
  return (
    <>
      <section aria-label="設定の推測" className="flex flex-col gap-3">
        <p className="flex items-baseline gap-2">
          設定5・6の見込み
          <strong className="font-gauge text-[40px] leading-none">{high(e.visible)}</strong>
          <span className="ml-auto text-xs text-muted-foreground">打つ前は {high(e.prior)}</span>
        </p>
        <Columns p={e.visible} prior={e.prior} label="設定ごとの確率" />
        <Note>白い線は、店の配分だけから見た打つ前の確率。{e.note}</Note>
      </section>
      <Section title="数えた回数">
        <div className="flex flex-col gap-5">
          <Table t={v.roles} label="数えた回数" />
          {e.tables.map((t, i) => (
            <Table key={i} t={t} label={t.head[0]} />
          ))}
        </div>
      </Section>
      {e.internal && (
        <More title="内部の当選も使った推測（練習用）">
          <Columns p={e.internal} prior={e.prior} label="設定ごとの確率（内部の当選も使う）" />
          <Note>取りこぼしや、見た目では分からない当選も含めた計算です。実際の台では見えません。</Note>
        </More>
      )}
      {e.parts.length > 0 && (
        <More title="手がかりごとの推測">
          {e.parts.map((pt) => (
            <div key={pt.name} className="flex flex-col gap-2">
              <p className="text-sm">{pt.name}</p>
              <Columns p={pt.post} prior={e.prior} label={`設定ごとの確率（${pt.name}）`} low />
            </div>
          ))}
        </More>
      )}
    </>
  );
}

/** six columns, one per setting; 5 and 6 stand out because that is the question being asked */
function Columns({ p, prior, label, low }: { p: number[]; prior: number[]; label: string; low?: boolean }) {
  const top = Math.max(...p, ...prior);
  const h = low ? 48 : 104;
  return (
    <ol aria-label={label} className="grid grid-cols-6 items-end gap-2">
      {p.map((v, i) => (
        <li key={i} aria-label={`設定${i + 1} ${(v * 100).toFixed(1)}%`} className="text-center">
          <span aria-hidden className={cn('block font-gauge text-sm leading-5', i < 4 && 'text-muted-foreground')}>
            {(v * 100).toFixed(v < 0.0995 ? 1 : 0)}%
          </span>
          <span aria-hidden className="relative flex items-end" style={{ height: h }}>
            <span className={cn('w-full rounded-t-sm', i < 4 ? 'bg-[var(--plain)]' : 'bg-highlight')} style={{ height: Math.max(1, (v / top) * h) }} />
            <span className="absolute inset-x-0 h-0.5 bg-white" style={{ bottom: (prior[i] / top) * h - 1 }} />
          </span>
          <span aria-hidden className="block pt-1 font-gauge text-lg leading-none">
            {i + 1}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Hits({ v }: { v: DataView }) {
  return (
    <>
      <dl className="grid grid-cols-4 gap-3">
        {v.summary.map((s) => (
          <div key={s.label}>
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="font-gauge text-[28px] leading-tight">{s.value}</dd>
          </div>
        ))}
      </dl>
      <Section title="差枚の動き">
        <Slump values={v.slump} />
      </Section>
      <Section title="当たりの履歴">
        {v.history.rows.length ? <Table t={v.history} label="当たりの履歴" /> : <Note>まだ当たりがありません。当たると、ここに間のゲーム数が並びます。</Note>}
      </Section>
      <Section title="台上の表示器">
        <CounterMirror />
      </Section>
      <Section title="この台">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {v.meta.map((m) => (
            <div key={m.label} className="contents">
              <dt className="text-muted-foreground">{m.label}</dt>
              <dd className="text-right tabular-nums">{m.value}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}

const COUNTER_KEYS = [
  ['call', '呼出'],
  ['menu', 'メニュー'],
  ['left', '◀', '前へ'],
  ['right', '▶', '次へ'],
  ['ok', '決定'],
  ['back', '戻る'],
] as const;

/** the counter's LCD, drawn by main.ts into this canvas while the page is open, with its six keys */
function CounterMirror() {
  return (
    <>
      <canvas
        ref={(c) => {
          actions.setCounterCanvas(c);
          return () => actions.setCounterCanvas(null);
        }}
        width={800}
        height={480}
        role="img"
        aria-label="台上のデータカウンターの液晶（数字は上の一覧と同じ）"
        className="block h-auto w-full rounded-lg"
      />
      <div role="group" aria-label="カウンター操作" data-counter-controls className="grid grid-cols-[1fr_1.4fr_1fr_1fr_1fr_1fr] gap-1.5">
        {COUNTER_KEYS.map(([key, text, name]) => (
          <button key={key} type="button" aria-label={name} onClick={() => actions.counterPress(key)} className="h-11 touch-manipulation rounded-lg border border-input text-xs hover:bg-accent active:bg-card">
            {text}
          </button>
        ))}
      </div>
    </>
  );
}

/** 差枚 over the session; redrawn when a game is added */
function Slump({ values }: { values: readonly number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const n = values.length;
  const last = values[n - 1] ?? 0;
  const hi = Math.max(0, ...values);
  const lo = Math.min(0, ...values);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const css = getComputedStyle(c);
    const dpr = Math.min(devicePixelRatio, 2);
    c.width = c.clientWidth * dpr;
    c.height = c.clientHeight * dpr;
    const g = c.getContext('2d')!;
    const pad = 4 * dpr;
    const span = Math.max(50, hi - lo);
    const y = (v: number) => pad + ((hi - v) / span) * (c.height - 2 * pad);
    g.strokeStyle = css.getPropertyValue('--input');
    g.lineWidth = dpr;
    g.beginPath();
    g.moveTo(0, y(0));
    g.lineTo(c.width, y(0));
    g.stroke();
    g.strokeStyle = css.getPropertyValue('--foreground');
    g.lineWidth = 2 * dpr;
    g.lineJoin = 'round';
    g.beginPath();
    const step = Math.max(1, Math.floor(n / c.width));
    for (let i = 0; i < n; i += step) g.lineTo((i / Math.max(1, n - 1)) * c.width, y(values[i]));
    g.stroke();
  }, [values, n, hi, lo]);
  const s = (v: number) => `${v > 0 ? '+' : ''}${v}枚`;
  return (
    <>
      <canvas ref={ref} role="img" aria-label={`差枚の推移。${n - 1}ゲームで今 ${s(last)}`} className="block h-28 w-full" />
      <p className="flex justify-between text-xs text-muted-foreground">
        <span>最高 {s(hi)}</span>
        <span>最低 {s(lo)}</span>
        <span>今 {s(last)}</span>
      </p>
    </>
  );
}

/** the only place the setting is shown */
function Answer({ a, back }: { a: AnswerView; back: () => void }) {
  return (
    <Scroll
      foot={
        <span className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="panel" onClick={back}>
            この台を続ける
          </Button>
          <Button size="panel" className="font-bold" onClick={() => actions.newMachine()}>
            新しい台で打つ
          </Button>
        </span>
      }
    >
      <section aria-label="答え合わせ" role="status" className="pt-2">
        <p className="text-sm text-muted-foreground">この台の設定は</p>
        <p className="flex items-baseline gap-2 text-xl font-bold">
          設定
          <strong className="font-gauge text-[96px] leading-none text-highlight">{a.setting}</strong>
        </p>
        <Note>{a.note}</Note>
      </section>
      <Table t={{ head: ['', ''], rows: a.rows.map(([k, x]) => [k, x]) }} label="結果" />
    </Scroll>
  );
}
