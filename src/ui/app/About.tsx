import { Button } from '@/ui/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/ui/components/ui/dialog';
import { screen } from '../bridge.ts';
import { useStore } from '../hooks/use-store.ts';
import { Section, sheetClass } from './Settings.tsx';

const Kbd = ({ children }: { children: React.ReactNode }) => <kbd className="rounded border border-[#494952] bg-[#0a0c13] px-1.5 py-0.5 font-sans text-xs text-ivory">{children}</kbd>;
const KEYS: [React.ReactNode, string][] = [
  [<Kbd key="b">B</Kbd>, 'ベット'],
  [<><Kbd>Space</Kbd> <Kbd>Enter</Kbd> <Kbd>↑</Kbd></>, 'レバー'],
  [<><Kbd>J</Kbd> <Kbd>K</Kbd> <Kbd>L</Kbd>（<Kbd>1</Kbd> <Kbd>2</Kbd> <Kbd>3</Kbd>、<Kbd>←</Kbd> <Kbd>↓</Kbd> <Kbd>→</Kbd>）</>, '左・中・右を停止'],
  [<><Kbd>M</Kbd> <Kbd>,</Kbd> <Kbd>.</Kbd> <Kbd>/</Kbd> <Kbd>N</Kbd> <Kbd>C</Kbd></>, 'データカウンター（メニュー・◀・▶・決定・戻る・呼出）'],
];
const a = 'text-highlight underline underline-offset-2';

/** このサイトについて: notices, controls, credits and licences */
export function About() {
  const open = useStore(screen) === 'about';
  return (
    <Dialog open={open} onOpenChange={(o) => !o && screen.set('none')}>
      <DialogContent className={sheetClass + ' leading-relaxed'}>
        <DialogHeader>
          <DialogTitle className="font-display text-lg text-brass">このサイトについて</DialogTitle>
          <DialogDescription>回胴模擬遊技台</DialogDescription>
        </DialogHeader>
        <p>オリジナル機種だけを収録した、スロットのシミュレーターです。実在の遊技機の名称・図柄・演出・リール配列・スペックは使っていません。抽選・リール制御・出玉は、遊技機の認定及び型式の検定等に関する規則（別表第5）の数値に沿って作っています。</p>
        <p>メダルに金銭的な価値はなく、換金や景品との交換はできません。実際の遊技とは異なります。18歳未満の方の実際の遊技は法律で禁止されています。のめり込みにご注意ください。</p>
        <Section title="キー操作">
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-sm">
            {KEYS.map(([k, what], i) => (
              <div key={i} className="contents">
                <dt>{k}</dt>
                <dd className="text-muted-foreground">{what}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">台のボタン・レバー・リールはクリックやタップでも操作できます。</p>
        </Section>
        <Section title="使用素材">
          <ul className="list-disc pl-5 text-xs text-muted-foreground">
            <li>効果音：Kenney・Freesound ／ BGM：wipics・Zane Little Music・Thomas Bruno（CC0、加工あり） <a className={a} href="./sounds/LICENSE.txt">作者と出典</a></li>
            <li>図柄・筐体はオリジナル。パネル背景はOpenAIの画像生成を使用。</li>
            <li>
              書体（SIL Open Font License 1.1、使用文字を抜粋）：<a className={a} href="./type/delagothicone.txt">Dela Gothic One</a>・<a className={a} href="./type/shipporiminchob1.txt">しっぽり明朝B1</a>・<a className={a} href="./fonts/OFL-MPLUSRounded1c.txt">M PLUS Rounded 1c</a>・<a className={a} href="./type/bizudpgothic.txt">BIZ UDPゴシック</a>・<a className={a} href="./type/barlowcondensed.txt">Barlow Condensed</a>
            </li>
            <li>3D描画：three.js — MIT License</li>
            <li>画面の部品：React・React DOM（MIT）、shadcn/ui の部品のコード（MIT）、Radix UI（MIT）、Vaul（MIT）、Tailwind CSS・tw-animate-css（MIT）、clsx・tailwind-merge（MIT）、class-variance-authority（Apache License 2.0）、Lucide のアイコン（ISC）</li>
          </ul>
        </Section>
        <p className="text-xs text-muted-foreground">
          ソースコード（MIT License）：
          <a className={a} href="https://github.com/nanashima4268/reel-sim">
            github.com/nanashima4268/reel-sim
          </a>
        </p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" className="h-11">
              閉じる
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
