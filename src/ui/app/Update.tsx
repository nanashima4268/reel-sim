import { RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { offline, update } from '../../pwa/update.ts';
import { actions, screen } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';
import { Note, Section } from './parts.tsx';

/** what updating means for the machine being played. One line on a phone, or the notice reaches the reels */
const consequence = (ends: boolean) => (ends ? '今の台は終わり、結果は履歴に残ります。' : '今の台は続きから打てます。');

/** over the cabinet: a new version waits. It never takes over by itself while a machine is played */
export function UpdateNotice() {
  const u = useStore(update);
  const at = useStore(screen);
  const [closed, setClosed] = useState(false);
  if (!u.ready || at !== 'none' || (closed && !u.asked)) return null;
  return (
    <div
      role="status"
      className="float fixed top-[calc(env(safe-area-inset-top)+84px)] left-[calc(env(safe-area-inset-left)+12px)] z-[4] flex w-[min(300px,calc(100vw-24px))] flex-col gap-2 rounded-xl p-3 text-sm short:top-2 short:left-36"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-2">
        <p className="mr-auto font-bold">{u.asked ? 'このゲームが終わると新しくなります' : '新しい版があります'}</p>
        {!u.asked && (
          <button type="button" aria-label="新しい版の案内を閉じる" className="-m-3 grid size-11 shrink-0 place-items-center" onClick={() => setClosed(true)}>
            <X className="size-4" />
          </button>
        )}
      </div>
      <p className="text-xs leading-relaxed">{consequence(u.ends)}</p>
      {!u.asked && (
        <Button className="h-11" onClick={actions.applyUpdate}>
          <RefreshCw className="size-4" />
          新しくする
        </Button>
      )}
    </div>
  );
}

/** in 設定: the same for those who closed the notice, and whether play works without a network */
export function Offline() {
  const u = useStore(update);
  const kept = useStore(offline);
  if (kept === null) return null;
  return (
    <Section title="オフライン">
      <p className="text-sm">{kept ? '電波がなくても遊べます。' : '電波がなくても遊べるように準備しています。'}</p>
      {u.ready && (
        <>
          <Button variant="secondary" className="h-11" disabled={u.asked} onClick={actions.applyUpdate}>
            {u.asked ? 'このゲームが終わると新しくなります' : '新しい版にする'}
          </Button>
          <Note>{consequence(u.ends)}</Note>
        </>
      )}
    </Section>
  );
}
