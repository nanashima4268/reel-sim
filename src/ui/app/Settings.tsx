import { ChevronRight } from 'lucide-react';
import { Button } from '@/ui/components/ui/button';
import { Switch } from '@/ui/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/ui/components/ui/toggle-group';
import type { Graphics } from '../../front/graphics.ts';
import { actions, info, play, prefs, type Screen, screen } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';
import { Install } from './Install.tsx';
import { Scroll } from './Panel.tsx';
import { More, Note, NumberField, Range, Row, Section } from './parts.tsx';
import { SPEEDS } from '../prefs-keys.ts';
import { SafariGuide } from './SafariHint.tsx';
import { Offline, UpdateOffer } from './Update.tsx';

const LEVELS: [Graphics, string, string][] = [
  ['full', '標準', 'つや・映り込み・細かな影・店内をすべて描きます。'],
  ['light', '軽い', 'つや・映り込み・細かな影を省きます。初めての読み込みが短くなります。'],
  ['lightest', '最も軽い', '「軽い」に加えて、周りの店内を描かず、画面を粗くします。'],
];

/** 設定: preferences only, most used first; each is applied and saved as it changes */
export default function Settings() {
  const p = useStore(prefs);
  const i = useStore(info);
  const { muted, level, music } = useStore(play);
  const set = actions.setPrefs;
  return (
    <Scroll>
      <UpdateOffer />
      <SafariGuide />
      <Section title="音">
        <Row label="音を消す" id="set-mute">
          <Switch id="set-mute" checked={muted} onCheckedChange={(m) => actions.setMuted(m)} />
        </Row>
        <Row label="音量" id="set-level">
          <Range id="set-level" min={0} max={10} step={1} value={level} text={String(level)} onChange={actions.setLevel} />
        </Row>
        <Row label="BGM" id="set-music">
          <Range id="set-music" min={0} max={10} step={1} value={music} text={String(music)} onChange={actions.setMusic} />
        </Row>
      </Section>
      <Section title="台の配色">
        <ToggleGroup type="single" value={String(p.themeIndex)} onValueChange={(v) => v && set({ themeIndex: Number(v) })} aria-label="台の配色" className="flex w-full flex-col gap-2">
          {i.themes.map((t, k) => (
            <ToggleGroupItem key={t.id} value={String(k)} className="h-12 w-full justify-start gap-3 border px-3 font-normal">
              <span aria-hidden className="size-7 rounded-md" style={{ background: `linear-gradient(135deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)` }} />
              {t.name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Section>
      <Section title="画質">
        <ToggleGroup type="single" value={p.graphics} onValueChange={(v) => v && set({ graphics: v as Graphics })} aria-label="画質" className="grid w-full grid-cols-3 gap-2">
          {LEVELS.map(([v, name]) => (
            <ToggleGroupItem key={v} value={v} className="h-11 w-full border text-sm">
              {name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Note>{LEVELS.find(([v]) => v === p.graphics)![2]}抽選や出玉は変わりません。</Note>
        {p.graphics !== i.graphics && (
          <>
            <Button className="h-11 w-full" onClick={actions.applyGraphics}>
              読み直して反映する
            </Button>
            <Note>今の台の続きから始まります。回転中なら、そのゲームが終わってから読み直します。</Note>
          </>
        )}
      </Section>
      <Section title="打ち方">
        <div className="flex flex-col gap-2">
          <p id="set-speed" className="text-sm">リールの速さ</p>
          <ToggleGroup type="single" value={String(p.speed)} onValueChange={(v) => v && set({ speed: Number(v) })} aria-labelledby="set-speed" className="grid w-full grid-cols-4 gap-2">
            {SPEEDS.map((v) => (
              <ToggleGroupItem key={v} value={String(v)} className="h-11 w-full border font-gauge text-base">
                ×{v}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Note>×1が実際の速さです。回転中に変えると、次のゲームから変わります。</Note>
        </div>
        <Row label="押した時刻の補正" id="set-offset">
          <NumberField id="set-offset" value={p.offset} step={5} unit="ms" onCommit={(offset) => set({ offset })} />
        </Row>
        <Go to="calib">ずれを測って決める</Go>
      </Section>
      <Section title="お金の表示">
        <Row label="差枚の代わりに収支（円）を出す" id="set-yen">
          <Switch id="set-yen" checked={p.yen} onCheckedChange={(yen) => set({ yen })} />
        </Row>
        {p.yen && (
          <>
            <Row label="1,000円で借りる枚数" id="set-lend">
              <NumberField id="set-lend" value={p.lend} step={1} min={1} unit="枚" onCommit={(lend) => set({ lend })} />
            </Row>
            <Row label="100円になる枚数" id="set-exch">
              <NumberField id="set-exch" value={p.exch} step={0.1} min={0.1} unit="枚" onCommit={(exch) => set({ exch })} />
            </Row>
          </>
        )}
      </Section>
      <Install />
      <Offline />
      <div className="flex flex-col">
        <Go to="records">記録の保存と移動</Go>
        <Go to="about">このサイトについて</Go>
        <More title="開発者向け">
          <Row label="ゲームの間隔" id="set-wait">
            <select id="set-wait" value={p.waitMs} onChange={(e) => set({ waitMs: Number(e.currentTarget.value) })} className="h-11 w-40 rounded-lg border border-input bg-muted px-3 text-base">
              {i.waits.map((w) => (
                <option key={w.ms} value={w.ms}>
                  {w.label}
                </option>
              ))}
            </select>
          </Row>
          <Note>規則では4.1秒以上です。短くするのは動作の確認用です。</Note>
          <Row label="描画の速さ（fps）を出す" id="set-fps">
            <Switch id="set-fps" checked={p.fps} onCheckedChange={(fps) => set({ fps })} />
          </Row>
          <Go to="tune">リールの動きを調整する</Go>
        </More>
      </div>
    </Scroll>
  );
}

const Go = ({ to, children }: { to: Screen; children: React.ReactNode }) => (
  <Button variant="ghost" className="-mx-3 h-11 justify-between px-3 text-sm font-normal" onClick={() => screen.set(to)}>
    {children}
    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
  </Button>
);
