import { useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/ui/components/ui/toggle-group';
import { actions, info } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';
import { Scroll } from './Panel.tsx';
import { More, Note, Section } from './parts.tsx';

/**
 * 台を選ぶ: the machine and the conditions of a new one. Nothing changes until the button at the
 * bottom is pressed; moving on records this machine as before.
 */
export default function Pick() {
  const i = useStore(info);
  const [machine, setMachine] = useState(i.current.machine);
  const [setting, setSetting] = useState(i.current.setting);
  const [hall, setHall] = useState(i.current.hall);
  const other = machine !== i.current.machine;
  const list = (trial: boolean, label: string) => (
    <ToggleGroup type="single" value={machine} onValueChange={(v) => v && setMachine(v)} aria-label={label} className="flex w-full flex-col gap-2">
      {i.machines
        .filter((m) => m.trial === trial)
        .map((m) => (
          <ToggleGroupItem key={m.key} value={m.key} className="h-auto min-h-16 w-full justify-start gap-4 border px-4 py-2 text-left whitespace-normal">
            <span className="font-gauge text-[28px] leading-none">{m.no}</span>
            <span className="flex flex-col">
              <span className="text-base font-bold">{m.name.replace(/^\d号機\s*/, '')}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {m.kind}
                {m.key === i.current.machine && '・今の台'}
              </span>
            </span>
          </ToggleGroupItem>
        ))}
    </ToggleGroup>
  );
  return (
    <Scroll
      foot={
        <>
          {other ? <Note>その機種で前に打っていた台の続きから始めます。今の台も、戻れば続きから打てます。</Note> : i.played > 0 && <Note>今の台（{i.played}G）を記録して、新しい台に移ります。</Note>}
          <Button size="panel" className="font-bold" onClick={() => actions.pick(machine, setting, hall)}>
            {other ? 'この機種に移る' : '新しい台で打つ'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {list(false, '機種')}
        <More title="試作の台" open={i.machines.some((m) => m.trial && m.key === machine)}>
          {list(true, '試作の機種')}
        </More>
      </div>
      {!other && (
        <>
          <Section title="台の設定">
            <ToggleGroup type="single" value={String(setting)} onValueChange={(v) => v && setSetting(Number(v))} aria-label="台の設定" className="grid w-full grid-cols-6 gap-2">
              <ToggleGroupItem value="0" className="col-span-6 h-11 border">
                伏せる（推測して遊ぶ）
              </ToggleGroupItem>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <ToggleGroupItem key={n} value={String(n)} aria-label={`設定${n}`} className="h-11 border font-gauge text-lg">
                  {n}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Section>
          <Section title="店の設定配分">
            <ToggleGroup type="single" value={hall} onValueChange={(v) => v && setHall(v)} aria-label="店の設定配分" className="grid w-full grid-cols-2 gap-2">
              {i.halls.map((h) => (
                <ToggleGroupItem key={h.key} value={h.key} aria-label={`${h.name}（設定1から6：${h.share.join('、')}%）`} className="h-auto min-h-20 flex-col items-stretch gap-2 border px-3 py-2">
                  <span className="text-left text-sm">{h.name}</span>
                  <Share p={h.share} />
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <Note>左から設定1〜6の割合。伏せた台の設定はこの割合で決まり、推測もこれを前提にします。</Note>
          </Section>
        </>
      )}
    </Scroll>
  );
}

/** the shape of a distribution says more than six numbers */
function Share({ p }: { p: number[] }) {
  const top = Math.max(...p);
  return (
    <span aria-hidden className="flex h-7 items-end gap-1">
      {p.map((v, k) => (
        <span key={k} className={k < 4 ? 'flex-1 rounded-t-[2px] bg-[var(--plain)]' : 'flex-1 rounded-t-[2px] bg-highlight'} style={{ height: `${Math.max(6, (v / top) * 100)}%` }} />
      ))}
    </span>
  );
}
