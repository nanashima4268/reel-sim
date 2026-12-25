import { Scroll } from './Panel.tsx';
import { Kbd, Section } from './parts.tsx';

const KEYS: [React.ReactNode, string][] = [
  [<><Kbd>Space</Kbd> <Kbd>Enter</Kbd> <Kbd>↑</Kbd></>, 'レバー'],
  [<><Kbd>J</Kbd> <Kbd>K</Kbd> <Kbd>L</Kbd></>, '左・中・右を停止'],
  [<><Kbd>1</Kbd> <Kbd>2</Kbd> <Kbd>3</Kbd> / <Kbd>←</Kbd> <Kbd>↓</Kbd> <Kbd>→</Kbd></>, '停止（同じ）'],
  [<Kbd key="b">B</Kbd>, 'ベット'],
  [<><Kbd>M</Kbd> <Kbd>,</Kbd> <Kbd>.</Kbd></>, '表示器のメニュー・◀・▶'],
  [<><Kbd>/</Kbd> <Kbd>N</Kbd> <Kbd>C</Kbd></>, '表示器の決定・戻る・呼出'],
  [<Kbd key="e">Esc</Kbd>, '開いている画面を閉じる'],
];
const a = 'underline underline-offset-2 hover:text-foreground';

/** このサイトについて: notices, keys, credits and licences */
export default function About() {
  return (
    <Scroll>
      <div className="flex flex-col gap-3 text-sm leading-relaxed">
        <p>オリジナルの機種だけを収録した、スロットのシミュレーターです。実在の遊技機の名称・図柄・演出・リール配列・スペックは使っていません。抽選・リール制御・出玉は、遊技機の認定及び型式の検定等に関する規則（別表第5）の数値に沿って作っています。</p>
        <p>メダルに金銭的な価値はなく、換金や景品との交換はできません。実際の遊技とは異なります。18歳未満の方の実際の遊技は法律で禁止されています。のめり込みにご注意ください。</p>
      </div>
      <Section title="キー操作">
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
          {KEYS.map(([k, what], i) => (
            <div key={i} className="contents">
              <dt className="flex items-center gap-1">{k}</dt>
              <dd className="text-muted-foreground">{what}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="使用素材">
        <ul className="flex list-disc flex-col gap-1.5 pl-4 text-xs leading-relaxed text-muted-foreground">
            <li>効果音：自作の合成音、機械音は Freesound ／ BGM：wipics・Zane Little Music・Thomas Bruno、楽器の録音は Versilian Studios（CC0、加工あり） <a className={a} target="_blank" href="./sounds/LICENSE.txt">作者と出典</a></li>
            <li>図柄・筐体はオリジナル。パネル背景はOpenAIの画像生成を使用。</li>
            <li>
              書体（SIL Open Font License 1.1、使用文字を抜粋）：<a className={a} target="_blank" href="./type/delagothicone.txt">Dela Gothic One</a>・<a className={a} target="_blank" href="./type/shipporiminchob1.txt">しっぽり明朝B1</a>・<a className={a} target="_blank" href="./type/reggaeone.txt">Reggae One</a>・<a className={a} target="_blank" href="./type/yujiboku.txt">佑字 朴</a>・<a className={a} target="_blank" href="./type/pottaone.txt">Potta One</a>・<a className={a} target="_blank" href="./fonts/OFL-MPLUSRounded1c.txt">M PLUS Rounded 1c</a>・<a className={a} target="_blank" href="./type/bizudpgothic.txt">BIZ UDPゴシック</a>・<a className={a} target="_blank" href="./type/barlowcondensed.txt">Barlow Condensed</a>
            </li>
            <li>3D描画：three.js — MIT License</li>
            <li>オフラインの保存：Workbox — MIT License</li>
            <li>画面の部品：React・React DOM（MIT）、shadcn/ui の部品のコード（MIT）、Radix UI（MIT）、Tailwind CSS・tw-animate-css（MIT）、clsx・tailwind-merge（MIT）、class-variance-authority（Apache License 2.0）、Lucide のアイコン（ISC）</li>
          </ul>
      </Section>
      <p className="text-xs text-muted-foreground">
        ソースコード（MIT License）：
        <a className={a} target="_blank" href="https://github.com/nanashima4268/reel-sim">
          github.com/nanashima4268/reel-sim
        </a>
      </p>
    </Scroll>
  );
}
