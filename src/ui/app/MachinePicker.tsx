import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/ui/components/ui/dialog';
import { ToggleGroup, ToggleGroupItem } from '@/ui/components/ui/toggle-group';
import { actions, info, screen } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';
import { Section, sheetClass } from './Settings.tsx';

/**
 * 台を選ぶ (docs/ui/PLAN.md §3.3): the machine and the conditions of a new machine.
 * Nothing changes until the player confirms; moving on records this machine as before.
 */
export function MachinePicker() {
  const open = useStore(screen) === 'pick';
  const i = useStore(info);
  const [machine, setMachine] = useState(i.current.machine);
  const [setting, setSetting] = useState(i.current.setting);
  const [hall, setHall] = useState(i.current.hall);
  useEffect(() => {
    if (!open) return;
    setMachine(i.current.machine);
    setSetting(i.current.setting);
    setHall(i.current.hall);
  }, [open, i.current]);
  const other = machine !== i.current.machine;
  const card = (m: (typeof i.machines)[number]) => (
    <ToggleGroupItem key={m.key} value={m.key} className="h-auto min-h-14 flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-left whitespace-normal">
      <span className="text-sm font-medium">{m.name}</span>
      <span className="text-xs text-muted-foreground">{m.kind}</span>
    </ToggleGroupItem>
  );
  const main = i.machines.filter((m) => !m.trial);
  const trials = i.machines.filter((m) => m.trial);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && screen.set('none')}>
      <DialogContent className={sheetClass}>
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-brass">台を選ぶ</DialogTitle>
          <DialogDescription>機種と、新しい台の条件を選びます。</DialogDescription>
        </DialogHeader>
        <ToggleGroup type="single" value={machine} onValueChange={(v) => v && setMachine(v)} aria-label="機種" className="grid w-full grid-cols-2 gap-2">
          {main.map(card)}
        </ToggleGroup>
        {trials.length > 0 && (
          <Collapsible defaultOpen={trials.some((m) => m.key === machine)}>
            <CollapsibleTrigger className="group flex min-h-9 items-center phone:min-h-11 gap-1.5 text-xs text-muted-foreground hover:text-foreground">
              <ChevronRight className="size-3.5 transition-transform group-data-[state=open]:rotate-90" aria-hidden />
              試作（2号機の比較用）
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ToggleGroup type="single" value={machine} onValueChange={(v) => v && setMachine(v)} aria-label="試作の機種" className="grid w-full grid-cols-2 gap-2">
                {trials.map(card)}
              </ToggleGroup>
            </CollapsibleContent>
          </Collapsible>
        )}
        {other ? (
          <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">その機種で前に打っていた台の続きから始まります。台の設定と店の配分は、移った先のこの画面で選べます。</p>
        ) : (
          <>
            <Section title="台の設定">
              <ToggleGroup type="single" value={String(setting)} onValueChange={(v) => v && setSetting(Number(v))} aria-label="台の設定" className="flex w-full flex-wrap justify-start gap-1.5 phone:grid phone:grid-cols-6">
                <ToggleGroupItem value="0" className="h-10 border px-3 phone:col-span-6 phone:h-11">
                  おまかせ（伏せる）
                </ToggleGroupItem>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <ToggleGroupItem key={n} value={String(n)} className="size-10 phone:h-11 phone:w-full border font-gauge text-base">
                    {n}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Section>
            <Section title="店の設定配分">
              <ToggleGroup type="single" value={hall} onValueChange={(v) => v && setHall(v)} aria-label="店の設定配分" className="grid w-full grid-cols-2 gap-1.5 max-[420px]:grid-cols-1">
                {i.halls.map((h) => (
                  <ToggleGroupItem key={h.key} value={h.key} className="h-auto min-h-12 flex-col items-start gap-0 border px-3 py-1.5 text-left whitespace-normal">
                    <span className="text-sm">{h.name}</span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">設定1〜6：{h.share}</span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className="text-xs text-muted-foreground">おまかせの台はこの配分で設定を決めます。設定推測もこの配分を前提にします。</p>
            </Section>
            {i.played > 0 && <p className="text-sm text-highlight">今の台（{i.played}G）を終えて記録し、新しい台に移ります。</p>}
          </>
        )}
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={() => screen.set('none')}>
            やめる
          </Button>
          <Button className="h-11 font-bold" onClick={() => actions.pick(machine, setting, hall)}>
            {other ? 'この機種へ移る' : 'この条件で新しい台'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
