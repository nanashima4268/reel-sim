/** Dev-only page (lcd-preview.html): the machine #2 LCD in fixed states, for before/after shots. */
import { RubyLcd, type LcdView } from '../lcd-m2.ts';
import { RUBY_THEMES } from '../art-m2.ts';

const params = new URLSearchParams(location.search);
const theme = RUBY_THEMES[Number(params.get('theme') ?? 0)];

const base = (): LcdView => ({
  stage: { kind: 'normal', scene: 0 }, zb: false, set: 0, setLeft: 0, gapLeft: 0, atNet: 0, czLeft: 0, czGames: 10, czHits: 0,
  nav: null, stopped: [false, false, false], stopsDone: 0, effect: null, banner: null, end: null,
});
const T = 10000;
/** [name, view, time offset after the event start in ms] */
const CASES: [string, Partial<LcdView>][] = [
  ['normal', {}],
  ['lever-cherry', { effect: { tag: 'cherry', t0: T - 300 } }],
  ['lever-scherry', { effect: { tag: 'scherry', t0: T - 300 } }],
  ['pre', { stage: { kind: 'pre', phase: 'rush', left: 3, total: 8, step: 1, title: 2 } }],
  ['cz', { stage: { kind: 'cz', left: 6, games: 10 }, czLeft: 6, czHits: 1 }],
  ['cz-start', { stage: { kind: 'cz', left: 6, games: 10 }, czLeft: 10, banner: { kind: 'cz', text: '鉱脈探索 開始', t0: T - 400 } }],
  ['at-start', { stage: { kind: 'at', judge: 0 }, set: 1, setLeft: 50, banner: { kind: 'at', text: '紅玉ラッシュ 突入！', t0: T - 400 } }],
  ['at-nav', { stage: { kind: 'at', judge: 0 }, set: 2, setLeft: 37, atNet: 212, nav: [2, 3, 1], stopsDone: 1, stopped: [false, false, true] }],
  ['at-add', { stage: { kind: 'at', judge: 0 }, set: 2, setLeft: 87, atNet: 260, banner: { kind: 'add', text: '+50G', t0: T - 400 } }],
  ['end-default', { end: { id: 'default', name: 'いつもの坑夫たち', sets: 3, games: 163, net: 466 } }],
  ['end-six', { end: { id: 'six', name: '紅玉の王冠', sets: 3, games: 163, net: 466 } }],
];

const root = document.getElementById('root')!;
for (const [name, v] of CASES) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 443;
  const lcd = new RubyLcd(c, theme);
  lcd.draw(T, { ...base(), ...v });
  const fig = document.createElement('figure');
  fig.dataset.name = name;
  const cap = document.createElement('figcaption');
  cap.textContent = name;
  fig.append(c, cap);
  root.append(fig);
}
(window as unknown as { __ready: boolean }).__ready = true;
