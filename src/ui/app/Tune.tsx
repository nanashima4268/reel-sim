import { useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { actions, tune } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';
import { Scroll } from './Panel.tsx';
import { Note, Range, Row } from './parts.tsx';

/** developer: the five numbers of the reel motion, with the reels in view to judge them by */
export default function Tune() {
  const t = useStore(tune);
  const [copied, setCopied] = useState('値をコピー');
  const copy = () => {
    const text = t.knobs.map((k) => `${k.label}: ${k.value}${k.unit}`).join('\n');
    const fail = () => setCopied('コピーできません');
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => setCopied('コピーしました'), fail);
    else fail();
  };
  return (
    <Scroll>
      <div className="flex flex-col">
        {t.knobs.map((k) => (
          <Row key={k.key} label={k.label} id={`tune-${k.key}`}>
            <Range id={`tune-${k.key}`} min={k.min} max={k.max} step={k.step} value={k.value} text={`${k.value}${k.unit === 'ms' ? 'ms' : ''}`} onChange={(v) => actions.tune(k.key, v)} />
          </Row>
        ))}
      </div>
      <Note>
        押してから止まるまで最長 <span className={t.worstMs > 190 ? 'font-bold text-destructive' : ''}>{t.worstMs.toFixed(0)}ms</span>（規則は190ms以内）。1ステップは約{t.mmPerStep.toFixed(2)}mm（リール直径250mmとして）。
      </Note>
      <span className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="panel" onClick={() => actions.tune(null)}>
          初期値に戻す
        </Button>
        <Button variant="outline" size="panel" onClick={copy}>
          {copied}
        </Button>
      </span>
    </Scroll>
  );
}
