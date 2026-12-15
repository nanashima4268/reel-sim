// Build the machine #3 option page from out/m3-{A,B,C}.json -> docs/m3/options.html
import { readFileSync, writeFileSync } from 'node:fs';
import { makeM3 } from '../src/machines/m3.ts';

const CSS = readFileSync(new URL('./report-m2.css', import.meta.url), 'utf8');
const opts = ['A', 'B', 'C'].map((k) => JSON.parse(readFileSync(`out/m3-${k}.json`, 'utf8')));
const NO = { A: '1', B: '2', C: '3' } as Record<string, string>;
const TITLE = { A: 'ボーナス主体', B: '均衡', C: 'ART主体' } as Record<string, string>;
const FEEL = {
  A: '長めのBIGが主役です。ARTは緩やかに増え、次のボーナスまでのつなぎになります。',
  B: 'ボーナスとARTの両方で増やします。どちらか一方に偏らず、出玉のきっかけが多い台です。',
  C: 'ボーナスはまれです。入りにくい代わりに長く続くARTで、まとめて増やします。',
} as Record<string, string>;
const pct = (x: number, d = 1) => (x * 100).toFixed(d);
const sgn = (x: number) => (x > 0 ? '+' : '') + Math.round(x).toLocaleString();
const s1 = (o: any) => o.settings[0];
const s6 = (o: any) => o.settings[5];
const minPass = (o: any) => Math.min(...o.settings.flatMap((s: any) => [s.pass.max, s.pass.random]));
/** medals gained per 1,000 games outside bonuses: from bonuses, and from counted ART games */
const gain = (c: any) => ({
  bonus: (1000 * c.bbNet) / c.bb + (1000 * c.rbNet) / c.rb,
  art: (1000 * c.artGames * c.artNetPerGame) / (c.firstHit + c.artGames + c.prepGames),
});
const gmax = Math.max(...opts.map((o) => gain(s6(o).casual)).map((g) => g.bonus + g.art));

const mix = opts.map((o) => {
  const g = gain(s6(o).casual);
  return `<div class="mix"><b>案${NO[o.key]} ${TITLE[o.key]}</b><span class="mt"><i class="mb" style="width:${(g.bonus / gmax) * 100}%">ボーナス ${sgn(g.bonus)}</i><i class="ma" style="width:${(g.art / gmax) * 100}%">ART ${sgn(g.art)}</i></span></div>`;
}).join('');

const cards = opts.map((o) => {
  const [a, b] = [s1(o).casual, s6(o).casual];
  const li: [string, string][] = [
    ['BIG1回の純増', `${sgn(a.bbNet)}枚`],
    ['BIG（設定1→6）', `1/${a.bb.toFixed(0)} → 1/${b.bb.toFixed(0)}`],
    ['REG（設定1→6）', `1/${a.rb.toFixed(0)} → 1/${b.rb.toFixed(0)}`],
    ['ART初当たり（設定1→6）', `1/${a.firstHit.toFixed(0)} → 1/${b.firstHit.toFixed(0)}`],
    ['ART中の純増（1ゲーム）', `約${a.artNetPerGame.toFixed(1)}枚`],
    ['ART1回の平均（設定1）', `${a.artGames.toFixed(0)}G・${sgn(a.artNet)}枚`],
    ['ART1回の上位1%（設定6）', `${sgn(s6(o).day.artPct[2])}枚`],
    ['50枚で回る通常ゲーム数', `約${a.base50.toFixed(0)}G`],
    ['機械割（設定1→6）', `${pct(a.rate)}% → ${pct(b.rate)}%`],
    ['試験の模擬 最低の合格率', `${pct(minPass(o), 0)}%`],
  ];
  return `<article class="card"><h3><span class="key f${o.key}">${NO[o.key]}</span>${TITLE[o.key]}</h3><p>${FEEL[o.key]}</p><dl>${li.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></article>`;
}).join('');

const hist = (si: 0 | 5) => {
  const hs = opts.map((o) => o.settings[si].day.hist);
  const max = Math.max(...hs.flatMap((h) => h.bins));
  return `<div class="hist"><div class="hhead"><span></span>${opts.map((o) => `<span>案${NO[o.key]}</span>`).join('')}</div>${hs[0].bins
    .map((_: number, i: number) => {
      const lo = hs[0].lo + i * hs[0].w;
      const label = i === 0 ? `${sgn(lo + 500)}未満` : i === 19 ? `${sgn(lo)}以上` : `${sgn(lo)}〜`;
      return `<div class="hrow"><span class="l">${label}</span>${hs.map((h, k) => `<span class="hb"><i class="f${opts[k].key}" style="width:${(h.bins[i] / max) * 100}%"></i></span>`).join('')}</div>`;
    }).join('')}</div>`;
};

const table = (o: any) => `<h3>案${NO[o.key]}（${TITLE[o.key]}）</h3><div class="scroll"><table><thead><tr><th>設定</th><th>機械割</th><th>小役も全部取る</th><th>BIG</th><th>REG</th><th>ART初当たり</th><th>ART平均</th><th>試験（全役表示）</th><th>試験（適当打ち）</th><th>合格率</th></tr></thead><tbody>${o.settings
  .map((s: any) => `<tr><td>${s.setting}</td><td>${pct(s.casual.rate)}%</td><td>${pct(s.skilled)}%</td><td>1/${s.casual.bb.toFixed(0)}</td><td>1/${s.casual.rb.toFixed(0)}</td><td>1/${s.casual.firstHit.toFixed(0)}</td><td>${s.casual.artGames.toFixed(0)}G ${sgn(s.casual.artNet)}枚</td><td>${pct(s.max)}%</td><td>${pct(s.random)}%</td><td>${pct(s.pass.max, 0)}% / ${pct(s.pass.random, 0)}%</td></tr>`)
  .join('')}</tbody></table></div>`;

const spec = makeM3(opts[0].params);
const symName = Object.fromEntries(spec.symbols.map((s) => [s.id, s.name]));
const symCls: Record<string, string> = { '7': 's7', BR: 'sbr', CH: 'sch', SU: 'ssu', BL: 'sbl', RP: 'srp' };
const reels = spec.reels.map((strip, ri) => `<div class="reel"><div class="rh">${'左中右'[ri]}</div>${strip.map((id, i) => `<div class="sym ${symCls[id]}"><i>${i}</i>${symName[id]}</div>`).join('')}</div>`).join('');
const dayLine = (o: any) => `案${NO[o.key]}：設定1の中央値 ${sgn(s1(o).day.pct[2])}枚、設定6の中央値 ${sgn(s6(o).day.pct[2])}枚、設定6で+2,000枚以上 ${pct(s6(o).day.over2000, 0)}%`;

const html = `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>3号機の数値3案</title>
<meta name="claude:search" content="オリジナルの3号機（5号機時代の規則のボーナス＋ART機）の数値3案を比べるページ。ボーナスとARTの比重、初当たり、機械割、1日の収支の分布、試験の模擬の合格率を並べ、どの案にするか選ぶ。赤い帯と棒グラフの比較表。">
<link href="https://fonts.googleapis.com/css2?family=M+PLUS+1p:wght@400;700;800&display=swap" rel="stylesheet">
<style>${CSS}
.mix{display:grid;grid-template-columns:9em minmax(0,1fr);gap:12px;align-items:center;margin:10px 0}
.mt{display:flex;height:44px}.mt i{font-style:normal;font-weight:800;font-size:14px;display:flex;align-items:center;padding-left:10px;white-space:nowrap;overflow:hidden}
.mb{background:#ffd400;color:#2a1a00}.ma{background:#fff;color:#7a0018}
.key.fA,.key.fB,.key.fC{color:light-dark(#fff,#17090b)}
.hhead,.hrow{grid-template-columns:7em repeat(3,minmax(0,1fr))}
ol.flow{padding-left:1.4em;max-width:48em}ol.flow li{margin:6px 0}
@media(max-width:600px){.mix{grid-template-columns:minmax(0,1fr);gap:2px}.mt i{font-size:13px;padding-left:6px}.hhead,.hrow{grid-template-columns:5.6em repeat(3,minmax(0,1fr));gap:5px}}
</style></head><body>
<header><div class="wrap"><h1>3号機は3案とも成り立つ。選ぶのは、ボーナスとARTのどちらを主役にするか</h1>
<p>設定6で1,000ゲーム打つ間に、ボーナスとARTのそれぞれで増える枚数です。通常時に減る分は含みません。</p>${mix}
<p class="meta">5号機時代の規則に合わせたオリジナル機です。実在機種の数値や配列は使っていません。</p></div></header>
<main class="wrap">
<section><h2>3案の違い</h2><div class="cards">${cards}</div>
<div class="callout"><strong>おすすめは案2です。</strong>ボーナスとARTの両方が出玉の柱になり、ボーナスだけの1号機とも、ATだけの2号機とも違いがはっきりします。</div></section>
<section><h2>遊びの流れ（3案共通）</h2><ol class="flow">
<li><b>通常時</b>：ボーナスとARTを待ちます。チェリー・スイカ・チャンス目はボーナスと同時に当たることがあり、ARTに当たることもあります。</li>
<li><b>ボーナス</b>：当たったら7を狙って揃えます。終わるときにARTの抽選があります。</li>
<li><b>準備</b>：ARTに当たると押し順ナビが出ます。「昇格リプレイ」が揃うとARTが始まります。平均で約${s1(opts[1]).casual.prepGames.toFixed(0)}ゲームです（案2）。</li>
<li><b>ART</b>：リプレイが大幅に増え、ナビでベルも取れるのでメダルが増えます。案1と案2は1セット40ゲーム、案3は50ゲームで、継続や上乗せがあります。</li>
<li><b>終了</b>：ナビが消え、「転落リプレイ」が出ると通常時に戻ります。1,000ゲーム当たりがなければ天井でARTに当たります。</li></ol></section>
<section><h2>1日の収支の散らばりは、3案で大きく変わらない</h2><p>ナビどおりに8,000ゲーム打ったときの差枚の分布です（各${opts[0].sessions}回）。</p>
<h3>設定1</h3>${hist(0)}<h3>設定6</h3>${hist(5)}<ul>${opts.map((o) => `<li>${dayLine(o)}</li>`).join('')}</ul></section>
<section><h2>設定ごとの数値</h2><p>「機械割」は、ナビに従い、ボーナスは狙って揃え、小役は狙わない人の値です。合格率は左が全役表示、右が適当打ちで、各200回の模擬です。</p>${opts.map(table).join('')}</section>
<section><h2>試験に通る理由と、確かめられていない前提</h2>
<p>5号機の規則では、17,500ゲームの出玉率が120%未満でなければなりません。役をすべて表示する試験ではベルも全部取れますが、転落リプレイも表示されるため、ARTのもとになるリプレイの多い状態にはほとんど留まりません（全体の約8〜9%）。そのため、3案とも設定6で${Math.min(...opts.map((o) => +pct(s6(o).max, 0)))}〜${Math.max(...opts.map((o) => +pct(s6(o).max, 0)))}%に収まります。</p>
<div class="callout"><strong>前提</strong>：押し順で変わるリプレイを試験でどう数えるかは、公開された資料が見つかりませんでした。ここでは「昇格も転落も表示された」と数えています。転落を数えない扱いなら、設定1でも250〜350%になり、どの案も通りません。</div>
<ul><li>規則の数値は、e-Gov の2016年版の条文で確認しました。ARTの純増の上限（1ゲーム3枚未満）は業界の内規で、解説記事によるものです。</li>
<li>リール制御は押し順と押す位置の全組み合わせ（1案あたり約${Math.round(opts[0].checks.scenarios / 10000)}万通り）を調べ、当たっていない役が揃うことはありませんでした。</li>
<li>演出・図柄の絵・音はまだありません。案を決めてから作ります。</li></ul></section>
<section><h2>リール配列（3案共通）</h2><p>有効ラインは中段の1本です。リプレイとベルは、どこで押しても揃います。</p><div class="reels">${reels}</div></section>
</main></body></html>`;
writeFileSync('docs/m3/options.html', html);
console.log('wrote docs/m3/options.html', html.length);
