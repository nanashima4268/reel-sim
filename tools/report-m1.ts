// Build the M0 comparison page from out/m1-options.json -> docs/m0/m1-options.html
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { makeM1 } from '../src/machines/m1.ts';

const data = JSON.parse(readFileSync('out/m1-options.json', 'utf8'));
const pct = (x: number, d = 1) => (x * 100).toFixed(d);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const spec = makeM1(data.results[0].params);
const symName = Object.fromEntries(spec.symbols.map((s) => [s.id, s.name]));
const symCls: Record<string, string> = { '7': 's7', BR: 'sbr', PL: 'spl', CH: 'sch', SU: 'ssu', BL: 'sbl', RP: 'srp' };

const minPass = (o: any, k: 'passMax' | 'passRandom', m: 'sliding' | 'blocks') => Math.min(...o.settings.map((s: any) => s[k][m]));
const cards = data.results
  .map((o: any) => {
    const s1 = o.settings[0];
    const s6 = o.settings[5];
    const j8 = o.judge.find((j: any) => j.games === 8000);
    return `<article class="card">
<h3><span class="key">${o.key}</span>${esc(o.title)}</h3>
<p>${esc(o.summary)}</p>
<dl>
<div><dt>機械割（設定1→6）</dt><dd>${pct(s1.rateAnalytic)}% → ${pct(s6.rateAnalytic)}%</dd></div>
<div><dt>BIG（設定1→6）</dt><dd>1/${s1.bb} → 1/${s6.bb}</dd></div>
<div><dt>REG（設定1→6）</dt><dd>1/${s1.rb} → 1/${s6.rb}</dd></div>
<div><dt>8,000ゲームで高設定か低設定かを当てる率</dt><dd>${pct(j8.side, 0)}%</dd></div>
<div><dt>試験の最低合格率（厳しい解釈）</dt><dd>${pct(minPass(o, 'passMax', 'sliding'), 0)}%</dd></div>
<div><dt>試験の最低合格率（緩い解釈）</dt><dd>${pct(Math.min(minPass(o, 'passMax', 'blocks'), minPass(o, 'passRandom', 'blocks')), 0)}%</dd></div>
</dl></article>`;
  })
  .join('');

const rateRows = data.results
  .map((o: any) =>
    o.settings
      .map(
        (s: any) => `<div class="bar-row"><span class="lab">${o.key}・設定${s.setting}</span>
<span class="track"><span class="fill f${o.key}" style="width:${((s.rateAnalytic - 0.85) / 0.3) * 100}%"></span><span class="mark" style="left:${((1 - 0.85) / 0.3) * 100}%"></span></span>
<span class="val">${pct(s.rateAnalytic)}%<small>目押しなし ${pct(s.rateRandom)}%</small></span></div>`,
      )
      .join(''),
  )
  .join('');

const table = (o: any) => `<h3>案${o.key}（${esc(o.title)}）</h3>
<div class="scroll"><table>
<thead><tr><th>設定</th><th>BIG</th><th>うちチェリー重複</th><th>REG</th><th>うちチェリー重複</th><th>プラム</th><th>チェリー単独</th><th>機械割（完全攻略）</th><th>機械割（目押しなし）</th><th>役物比率</th><th>合格率 最大獲得試験 厳/緩</th><th>合格率 目押しなし試験 厳/緩</th></tr></thead>
<tbody>${o.settings
  .map(
    (s: any) => `<tr><td>${s.setting}</td><td>1/${s.bb}</td><td>1/${s.bbCherry}</td><td>1/${s.rb}</td><td>1/${s.rbCherry}</td><td>1/${s.plum.toFixed(2)}</td><td>1/${o.params.cherry[s.setting - 1]}</td><td>${pct(s.rateAnalytic)}%</td><td>${pct(s.rateRandom)}%</td><td>${pct(s.roleRatio)}%</td><td class="${s.passMax.sliding < 0.8 ? 'warn' : ''}">${pct(s.passMax.sliding, 0)}% / ${pct(s.passMax.blocks, 0)}%</td><td>${pct(s.passRandom.sliding, 0)}% / ${pct(s.passRandom.blocks, 0)}%</td></tr>`,
  )
  .join('')}</tbody></table></div>
<p class="note">設定の見分けやすさ（推測が当たる率）：${o.judge.map((j: any) => `${j.games.toLocaleString()}ゲームで高低 ${pct(j.side, 0)}%・設定そのもの ${pct(j.exact, 0)}%`).join('／')}</p>`;

const reelCols = spec.reels
  .map(
    (strip, ri) => `<div class="reel"><div class="rh">${['左', '中', '右'][ri]}</div>${strip
      .map((id, i) => `<div class="sym ${symCls[id]}"><i>${i}</i>${esc(symName[id])}</div>`)
      .join('')}</div>`,
  )
  .join('');

const st = data.results[0].static
  .filter((c: any) => !c.name.startsWith('リプレイ確率 設定'))
  .map((c: any) => `<li><b class="${c.ok ? 'ok' : 'ng'}">${c.ok ? '適合' : '不適合'}</b> ${esc(c.name)}：${esc(c.detail)}</li>`)
  .join('');
const ctl = data.results[0].control;
const cap = ctl.capture
  .filter((c: any) => !c.label.includes('+') || c.label.includes('チェリー'))
  .map((c: any) => `<li>${esc(c.label)}：${pct(c.rate)}%</li>`)
  .join('');

const html = `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>1号機の数値案</title>
<meta name="claude:search" content="オリジナルのノーマル型スロット1号機の数値案3つを比較するページ。設定ごとの機械割、型式試験の合格率、設定の見分けやすさ、リール配列を並べて選ぶ。赤い帯と棒グラフの比較表。">
<link href="https://fonts.googleapis.com/css2?family=M+PLUS+1p:wght@400;700;800&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#16070a);--ink:light-dark(#17090b,#f6ecec);--mute:light-dark(#5b4a4c,#c9b4b6);--red:light-dark(#b3102b,#8e0d22);--line:light-dark(#ead9db,#3a1a1f);--soft:light-dark(#fbf1f2,#220c10);--gold:#ffd400;--a:light-dark(#b3102b,#ff8a9b);--b:light-dark(#1f5fbf,#7fb0ff);--c:light-dark(#0a7d42,#5fd39a)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 "M PLUS 1p","Hiragino Sans",sans-serif;overflow-x:clip}
.wrap{max-width:1180px;margin:0 auto;padding:0 18px}
header{background:var(--red);color:#fff;padding:36px 0 30px}
h1{font-size:clamp(28px,4.4vw,44px);line-height:1.12;margin:0 0 12px}
header p{max-width:46em;margin:0 0 8px}
.meta{font-size:13px;opacity:.85}
section{padding:36px 0;border-bottom:1px solid var(--line)}
h2{font-size:clamp(22px,3vw,30px);line-height:1.25;margin:0 0 14px}
h3{font-size:18px;margin:22px 0 8px}
p{max-width:48em}
.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.card{background:var(--soft);border-radius:14px;padding:16px 18px}
.card h3{margin:0 0 6px;display:flex;gap:10px;align-items:center}
.key{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:8px;background:var(--red);color:#fff;font-weight:800}
dl{margin:10px 0 0;display:grid;gap:6px}
dl div{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;border-top:1px solid var(--line);padding-top:6px}
dt{font-size:14px;color:var(--mute)}dd{margin:0;font-weight:800}
.bar-row{display:grid;grid-template-columns:7.5em minmax(0,1fr) 9.5em;gap:10px;align-items:center;font-size:14px;margin:3px 0}
.track{position:relative;height:16px;background:var(--soft);border-radius:4px}
.fill{position:absolute;left:0;top:0;bottom:0;border-radius:4px}
.fA{background:var(--a)}.fB{background:var(--b)}.fC{background:var(--c)}
.mark{position:absolute;top:-3px;bottom:-3px;width:2px;background:var(--ink)}
.val{font-weight:800}.val small{display:block;font-weight:400;color:var(--mute);font-size:12px}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:14px;white-space:nowrap}
th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:right}
th:first-child,td:first-child{text-align:left}
th{background:var(--soft);font-size:13px}
td.warn{color:var(--a);font-weight:800}
.note{font-size:14px;color:var(--mute)}
.reels{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;max-width:520px}
.reel{display:grid;gap:3px}
.rh{text-align:center;font-weight:800}
.sym{display:flex;justify-content:space-between;align-items:center;padding:3px 8px;border-radius:6px;font-size:13px;font-weight:700;background:var(--soft)}
.sym i{font-style:normal;font-weight:400;color:var(--mute);font-size:11px}
.s7{background:#c8102e;color:#fff}.s7 i{color:#ffd0d6}
.sbr{background:#222;color:#fff}.sbr i{color:#bbb}
.spl{background:#6a2c91;color:#fff}.spl i{color:#e0c8f0}
.sch{background:#ffd6de;color:#7a0018}
.ssu{background:#cdeccd;color:#0b4d23}
.sbl{background:#ffe680;color:#5a4300}
.srp{background:#d5e6ff;color:#123c7a}
ul.checks{columns:2;padding-left:1.2em}
.ok{color:var(--c)}.ng{color:var(--a)}
.callout{border-left:6px solid var(--gold);background:var(--soft);padding:12px 16px;border-radius:0 10px 10px 0;margin:14px 0}
@media(max-width:860px){.cards{grid-template-columns:minmax(0,1fr)}ul.checks{columns:1}.bar-row{grid-template-columns:6.5em minmax(0,1fr) 8em}}
</style></head><body>
<header><div class="wrap">
<h1>1号機は3案とも現行規則に収まる。違いは「見分けやすさ」と「試験の通りやすさ」</h1>
<p>同じリール配列・同じ配当で、ボーナス確率の配分だけを変えた3案です。どれも機械割は設定1が約97%、設定6が105〜107%で、実機の相場の範囲です。案Bは設定を見分けやすく、案Cは型式試験に最も通りやすく、案Aはその中間です。</p>
<p class="meta">検証：設定ごとに ${Number(data.games).toLocaleString()} ゲームの長期試行、型式試験の模擬 ${data.trials} 回、リール制御の総当たり ${ctl.scenarios.toLocaleString()} 通り。数値はすべてオリジナルで、実在機種のものではありません。</p>
</div></header>
<main class="wrap">
<section><h2>3案の要点</h2><div class="cards">${cards}</div>
<div class="callout"><strong>型式試験の「厳しい解釈」と「緩い解釈」</strong>：規則は「400回・1,600回・6,000回・17,500回の試験で範囲内」と定めています。17,500ゲームを続けて回したとき、その中の<strong>どの区間を切り出しても</strong>範囲内でなければならないとする読み方（厳しい）と、<strong>区切った連続ブロックごと</strong>に見る読み方（緩い）の両方で合格率を出しています。解説記事は厳しい方の読み方をしています。実機でも、高設定ほど運で落ちやすくなります。</div>
</section>
<section><h2>機械割は3案とも設定1で約97%、設定6で105〜107%</h2>
<p>太い棒は完全攻略（小役を取りこぼさず、ボーナスもすぐ揃える）での機械割、右の小さな数字は目押しをしない場合です。縦線が100%です。</p>
${rateRows}
</section>
<section><h2>設定ごとの詳細</h2>
<p>確率は通常時1ゲームあたり。「合格率」は型式試験を模擬した回数のうち合格した割合で、厳しい解釈で80%を下回るものを赤で示しています。</p>
${data.results.map(table).join('')}
</section>
<section><h2>リール配列（3案共通のたたき台）</h2>
<div class="reels">${reelCols}</div>
<p class="note">中段に見える図柄の番号です。5ライン、引き込みは最大4コマ。BIG は赤7・赤7・赤7、REG は赤7・赤7・BAR、プラム 8枚、チェリー（左リール）2枚、スイカ 6枚、ベル 14枚、ボーナス中の小役 15枚。BIG は 240枚を超えたら終了（実際は 255枚）、REG は 6回入賞で終了。ボーナス中は 2枚掛け。</p>
<h3>規則の静的チェック（3案共通）</h3><ul class="checks">${st}</ul>
<h3>リール制御の総当たり検査</h3>
<p>当選していない役が揃ったケース：<strong>${ctl.violations}件</strong>。目押しせずに止めたときに、当選役が揃う割合：</p>
<ul class="checks">${cap}</ul>
<p class="note">リプレイ・プラム・ボーナス中の小役はどこで押しても必ず揃い、チェリー・スイカ・ベル・ボーナス図柄は狙う必要があります。</p>
</section>
</main></body></html>`;
mkdirSync('docs/m0', { recursive: true });
writeFileSync('docs/m0/m1-options.html', html);
console.log('wrote docs/m0/m1-options.html');
