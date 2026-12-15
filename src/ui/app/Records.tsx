import { Download, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/ui/components/ui/button';
import { actions, info, saveFailed } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';
import { installWay } from '../install.ts';
import { collect, fileName, pack, type Records as Data, summarize, type Summary, unpack } from '../records.ts';
import { Scroll } from './Panel.tsx';
import { Note, Section } from './parts.tsx';

const WHY = {
  other: 'このサイトの記録のファイルではありません。',
  newer: 'このファイルは新しい版で作られています。このページを新しくしてから読み込んでください。',
  broken: 'ファイルの一部がないか、正しくないため、読み込めません。',
};

/** phones hand the file to their share sheet; elsewhere it is downloaded */
async function hand(file: File) {
  const phone = installWay(navigator.userAgent, navigator.maxTouchPoints) === 'ios' || /Android/.test(navigator.userAgent);
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // closed by the player
    }
  }
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** 記録の保存と移動: all records to a file and back, and how safe they are in this browser */
export default function Records() {
  const failed = useStore(saveFailed);
  const pick = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<{ at: string; data: Data; what: Summary } | null>(null);
  const [problem, setProblem] = useState('');
  const [safe, setSafe] = useState<boolean | null>(null);
  useEffect(() => void navigator.storage?.persisted?.().then(setSafe, () => undefined), []);
  const write = async () => {
    setProblem('');
    try {
      const now = new Date();
      await hand(new File([await pack(collect(localStorage), now)], fileName(now), { type: 'text/plain' }));
    } catch {
      setProblem('書き出せませんでした。');
    }
  };
  const read = async (f: File | undefined) => {
    setFound(null);
    setProblem('');
    if (!f) return;
    const got = f.size > 10_000_000 ? ({ ok: false, why: 'other' } as const) : await f.text().then(unpack, () => ({ ok: false, why: 'broken' }) as const);
    if (got.ok) setFound({ at: got.at, data: got.records, what: summarize(got.records) });
    else setProblem(WHY[got.why]);
  };
  return (
    <Scroll>
      {failed && <p role="alert" className="text-sm font-bold">この端末に記録を保存できていません。端末の空きを確かめて、書き出してください。</p>}
      <Section title="書き出す">
        <p className="text-sm leading-relaxed">遊技中の台、過去の台、設定画面で選んだものを、1つのファイルにします。</p>
        <Button variant="secondary" className="h-11" onClick={() => void write()}>
          <Upload className="size-4" />
          ファイルに書き出す
        </Button>
        <Note>ファイルには、伏せた設定を割り出せる情報が入ります。推測を楽しむ間は、中を調べないでください。</Note>
      </Section>
      <Section title="読み込む">
        <p className="text-sm leading-relaxed">書き出したファイルの記録に置き換えて、続きから打てます。</p>
        <input ref={pick} type="file" className="hidden" aria-label="記録のファイル" onChange={(e) => { void read(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
        <Button variant="secondary" className="h-11" onClick={() => pick.current?.click()}>
          <Download className="size-4" />
          ファイルを選ぶ
        </Button>
        {problem && <p role="alert" className="text-sm font-bold">{problem}</p>}
        {found && <Confirm at={found.at} what={found.what} onYes={() => actions.replaceRecords(found.data) || (setFound(null), setProblem('端末の空きが足りず、読み込めませんでした。今の記録はそのままです。'))} onNo={() => setFound(null)} />}
      </Section>
      {safe !== null && (
        <Section title="この端末での保存">
          <p className="text-sm leading-relaxed">{safe ? '記録は消えにくい状態で保存しています。' : '端末の空きが減ったときや、長く開かないときに、記録が消えることがあります。大事な記録は書き出しておいてください。'}</p>
        </Section>
      )}
    </Scroll>
  );
}

function Confirm({ at, what, onYes, onNo }: { at: string; what: Summary; onYes: () => void; onNo: () => void }) {
  const { machines } = useStore(info);
  const name = (key: string) => machines.find((m) => m.key === key)?.name ?? key;
  return (
    <div role="group" aria-label="読み込む記録" className="flex flex-col gap-3 rounded-lg bg-card p-4 text-sm leading-relaxed">
      <p className="font-bold">{new Date(at).toLocaleString('ja-JP')} の記録</p>
      <ul className="list-disc pl-5">
        {what.playing.map((p) => (
          <li key={p.machine}>
            {name(p.machine)}：{p.games}G
          </li>
        ))}
        <li>過去の台：{what.past}台</li>
      </ul>
      <p>今この端末にある記録は消えて、この記録に置き換わります。</p>
      <div className="flex gap-2">
        <Button className="h-11 flex-1" onClick={onYes}>
          置き換える
        </Button>
        <Button variant="secondary" className="h-11 flex-1" onClick={onNo}>
          やめる
        </Button>
      </div>
    </div>
  );
}
