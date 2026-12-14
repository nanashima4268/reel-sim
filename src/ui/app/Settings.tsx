import { SafariGuide } from './SafariHint.tsx';
import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/components/ui/dialog';
import { Input } from '@/ui/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/components/ui/select';
import { Switch } from '@/ui/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/ui/components/ui/toggle-group';
import { actions, info, play, prefs, screen } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';

/** full screen on phones, a centred dialog elsewhere */
export const sheetClass =
  'border-brass/40 sm:max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto max-[730px]:inset-0 max-[730px]:content-start max-[730px]:h-dvh max-[730px]:max-h-none max-[730px]:max-w-none max-[730px]:translate-0 max-[730px]:rounded-none max-[730px]:pb-[calc(env(safe-area-inset-bottom)+16px)] max-[730px]:pt-[calc(env(safe-area-inset-top)+16px)]';

/**
 * 設定 (docs/ui/PLAN.md §3.4): preferences only, applied and saved as they change.
 * Anything that starts a new machine lives in 台を選ぶ instead.
 */
export function Settings() {
  const open = useStore(screen) === 'settings';
  const p = useStore(prefs);
  const i = useStore(info);
  const { muted, level, music } = useStore(play);
  const set = actions.setPrefs;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && screen.set('none')}>
      <DialogContent className={sheetClass}>
        <DialogHeader>
          <DialogTitle className="font-display text-lg text-brass">設定</DialogTitle>
          <DialogDescription>変えるとすぐに反映して、この端末に保存します。</DialogDescription>
        </DialogHeader>
        <SafariGuide />
        <Section title="表示">
          <Row label="配色" id="set-theme">
            <ToggleGroup id="set-theme" type="single" value={String(p.themeIndex)} onValueChange={(v) => v && set({ themeIndex: Number(v) })} className="gap-1.5" aria-label="配色">
              {i.themes.map((t, k) => (
                <ToggleGroupItem key={t.id} value={String(k)} aria-label={`${t.id}：${t.name}`} title={t.name} className="size-11 p-1">
                  <span aria-hidden className="block size-full rounded-md border border-white/20" style={{ background: `linear-gradient(135deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)` }} />
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Row>
          <p className="-mt-1 text-right text-xs text-muted-foreground">{i.themes[p.themeIndex]?.name}</p>
          <Row label="収支を円でも表示" id="set-yen">
            <Switch id="set-yen" checked={p.yen} onCheckedChange={(yen) => set({ yen })} />
          </Row>
          {p.yen && (
            <>
              <Row label="貸出（1,000円あたり）" id="set-lend">
                <NumberField id="set-lend" value={p.lend} step={1} min={1} unit="枚" onCommit={(lend) => set({ lend })} />
              </Row>
              <Row label="交換（100円あたり）" id="set-exch">
                <NumberField id="set-exch" value={p.exch} step={0.1} min={0.1} unit="枚" onCommit={(exch) => set({ exch })} />
              </Row>
            </>
          )}
        </Section>
        <Section title="音">
          <Row label="音量" id="set-level">
            <span className="flex items-center gap-2">
              <input id="set-level" type="range" min={0} max={10} step={1} value={level} className="accent-brass" onChange={(e) => actions.setLevel(e.currentTarget.valueAsNumber)} />
              <output className="w-6 text-right" htmlFor="set-level">{level}</output>
            </span>
          </Row>
          <Row label="BGM音量" id="set-music">
            <span className="flex items-center gap-2">
              <input id="set-music" type="range" min={0} max={10} step={1} value={music} className="accent-brass" onChange={(e) => actions.setMusic(e.currentTarget.valueAsNumber)} />
              <output className="w-6 text-right" htmlFor="set-music">{music}</output>
            </span>
          </Row>
          <Row label="音を消す" id="set-mute">
            <Switch id="set-mute" checked={muted} onCheckedChange={(m) => actions.setMuted(m)} />
          </Row>
        </Section>
        <Section title="操作">
          <Row label="遅延補正" id="set-offset">
            <span className="flex items-center gap-2">
              <NumberField id="set-offset" value={p.offset} step={5} unit="ms" onCommit={(offset) => set({ offset })} />
              <Button
                variant="outline"
                className="h-10"
                onClick={() => {
                  screen.set('none');
                  actions.openLegacy('calib');
                }}
              >
                測る
              </Button>
            </span>
          </Row>
          <Row label="低速練習（リール半速）" id="set-slow">
            <Switch id="set-slow" checked={p.slow} onCheckedChange={(slow) => set({ slow })} />
          </Row>
        </Section>
        <Collapsible className="border-t pt-2">
          <CollapsibleTrigger className="group flex min-h-11 w-full items-center gap-1.5 text-left text-sm text-muted-foreground hover:text-foreground">
            <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" aria-hidden />
            開発者向け
          </CollapsibleTrigger>
          <CollapsibleContent className="flex flex-col gap-2 pb-1">
            <Row label="ウェイト" id="set-wait">
              <Select value={String(p.waitMs)} onValueChange={(v) => set({ waitMs: Number(v) })}>
                <SelectTrigger id="set-wait" className="h-10 w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {i.waits.map((w) => (
                    <SelectItem key={w.ms} value={String(w.ms)}>
                      {w.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Row>
            <p className="text-xs text-muted-foreground">規則のウェイトは4.1秒です。短くするのは確認用です。</p>
            <Row label="fps を表示" id="set-fps">
              <Switch id="set-fps" checked={p.fps} onCheckedChange={(fps) => set({ fps })} />
            </Row>
            <Button
              variant="outline"
              className="h-10 self-start"
              onClick={() => {
                screen.set('none');
                actions.openLegacy('tune');
              }}
            >
              リールの動きを調整する
            </Button>
          </CollapsibleContent>
        </Collapsible>
      </DialogContent>
    </Dialog>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 border-t pt-2">
      <h3 className="text-xs font-medium tracking-wider text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      {children}
    </div>
  );
}

/** a number that is saved when the field is left or Enter is pressed (not on every keystroke) */
function NumberField({ id, value, step, min, unit, onCommit }: { id: string; value: number; step: number; min?: number; unit: string; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = Number(text);
    if (text.trim() !== '' && Number.isFinite(v) && v !== value) onCommit(v);
    else setText(String(value));
  };
  return (
    <span className="flex items-center gap-1.5">
      <Input id={id} type="number" inputMode="decimal" step={step} min={min} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} className="h-10 w-24 text-right text-base tabular-nums" />
      <span className="text-sm text-muted-foreground">{unit}</span>
    </span>
  );
}
