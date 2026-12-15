// Build the review option page from out/gameplay-{m1,m2}.json -> docs/gameplay/options.html
import { readFileSync, writeFileSync } from 'node:fs';

const CSS = readFileSync(new URL('./report-m2.css', import.meta.url), 'utf8');
const read = (k: string) => JSON.parse(readFileSync(`out/gameplay-${k}.json`, 'utf8'));
const [m1, m2] = [read('m1'), read('m2')];
const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const n0 = (x: number) => Math.round(x).toLocaleString();
const sgn = (x: number) => (x > 0 ? '+' : '') + n0(x);
const odds = (x: number) => `1/${x.toFixed(0)}`;
type Row = [string, (s: any) => string];

const M1_NAMES = ['今', '案A シンプル', '案B 目押し'];
const M2_NAMES = ['今', '案1 当たりやすい', '案2 継続で伸ばす', '案3 上乗せで伸ばす'];
const minPass = (o: any) => Math.min(...o.settings.flatMap((s: any) => [s.pass.max, s.pass.random]));

/** rows of "setting 1 → 6" per option */
function compare(opts: any[], names: string[], rows: Row[], extra: [string, (o: any) => string][]): string {
  const cell = (o: any, f: (s: any) => string) => `${f(o.settings[0])} → ${f(o.settings[5])}`;
  return `<div class="scroll"><table class="cmp"><thead><tr><th>設定1 → 設定6</th>${names.map((n) => `<th>${n}</th>`).join('')}</tr></thead><tbody>${rows
    .map(([k, f]) => `<tr><td>${k}</td>${opts.map((o) => `<td>${cell(o, f)}</td>`).join('')}</tr>`).join('')}${extra
    .map(([k, f]) => `<tr><td>${k}</td>${opts.map((o) => `<td>${f(o)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/** the middle 80% and 50% of days, with the median, for one setting */
function range(opts: any[], names: string[], s: number): string {
  const lo = Math.floor(Math.min(...opts.map((o) => o.settings[s].day.q[0])) / 1000) * 1000;
  const hi = Math.ceil(Math.max(...opts.map((o) => o.settings[s].day.q[4])) / 1000) * 1000;
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100;
  return `<div class="rg">${opts.map((o, k) => {
    const q = o.settings[s].day.q;
    return `<span class="rl">${names[k]}</span><span class="rt"><i class="z" style="left:${x(0)}%"></i><i class="w" style="left:${x(q[0])}%;width:${x(q[4]) - x(q[0])}%"></i><i class="b" style="left:${x(q[1])}%;width:${x(q[3]) - x(q[1])}%"></i><i class="m" style="left:${x(q[2])}%"></i></span><span class="rv">${sgn(q[2])}枚</span>`;
  }).join('')}<span></span><span class="ax"><b>${sgn(lo)}</b><b style="left:${x(0)}%">0</b><b>${sgn(hi)}</b></span><span></span></div>`;
}

const table1 = (o: any, name: string) => `<h3>${name}</h3><div class="scroll"><table><thead><tr><th>設定</th><th>普通の打ち方</th><th>全役を狙う</th><th>BIG</th><th>REG</th><th>50枚で</th><th>試験（全役表示）</th><th>試験（適当打ち）</th><th>合格率</th></tr></thead><tbody>${o.settings
  .map((s: any, i: number) => `<tr><td>${i + 1}</td><td>${pct(s.rate)}</td><td>${pct(s.full)}</td><td>${odds(s.bb)}</td><td>${odds(s.rb)}</td><td>${s.per50.toFixed(1)}G</td><td>${pct(s.max)}</td><td>${pct(s.random)}</td><td>${pct(s.pass.max, 0)} / ${pct(s.pass.random, 0)}</td></tr>`).join('')}</tbody></table></div>`;
const table2 = (o: any, name: string) => `<h3>${name}</h3><div class="scroll"><table><thead><tr><th>設定</th><th>機械割</th><th>AT初当たり</th><th>CZ</th><th>CZ成功</th><th>AT平均</th><th>50枚で</th><th>試験（全役表示）</th><th>試験（適当打ち）</th><th>合格率</th></tr></thead><tbody>${o.settings
  .map((s: any, i: number) => `<tr><td>${i + 1}</td><td>${pct(s.rate)}</td><td>${odds(s.hit)}</td><td>${odds(s.cz)}</td><td>${pct(s.czWin, 0)}</td><td>${sgn(s.at.mean)}枚</td><td>${s.per50.toFixed(1)}G</td><td>${pct(s.max)}</td><td>${pct(s.random)}</td><td>${pct(s.pass.max, 0)} / ${pct(s.pass.random, 0)}</td></tr>`).join('')}</tbody></table></div>`;

const cards2 = [
  ['1', '当たりやすい', '50枚で長めに遊べて、ATもいちばん来やすい案です。1回は小さめで、負けの振れ幅も抑えめです。'],
  ['2', '継続で伸ばす', '1セット50ゲームのATが、約7割の確率で次のセットへ続きます。セットの終わりの継続勝負が見せ場です。'],
  ['3', '上乗せで伸ばす', 'ATは来にくい代わりに、ゲーム数の上乗せが大きく、100や200の上乗せもあります。いちばん荒い案です。'],
].map(([k, t, d], i) => {
  const o = m2.options[i + 1];
  return `<article class="card"><h3><span class="key">${k}</span>${t}</h3><p>${d}</p><dl><div><dt>ATの初当たり（設定1）</dt><dd>${odds(o.settings[0].hit)}</dd></div><div><dt>AT1回の平均（設定1）</dt><dd>${sgn(o.settings[0].at.mean)}枚</dd></div><div><dt>1,000枚以上のAT（設定1）</dt><dd>${pct(o.settings[0].at.over1000, 0)}</dd></div><div><dt>10回に1回のハマり（設定1）</dt><dd>${n0(o.settings[0].wait[1])}G以上</dd></div></dl></article>`;
}).join('');
const cards1 = [
  ['A', 'シンプル', 'スイカとベルはめったに出ず、その分プラムがよく出ます。覚えるのは「左にチェリーを狙う」だけです。'],
  ['B', '目押し', 'スイカの出やすさは今と同じです。3つのリールで狙って取れる人ほど、得をします。普通に打つ人の設定6は、今より約1ポイント下がります。'],
].map(([k, t, d], i) => {
  const o = m1.options[i + 1];
  const gap = (s: any) => ((s.full - s.rate) * 100).toFixed(1);
  return `<article class="card"><h3><span class="key">${k}</span>${t}</h3><p>${d}</p><dl><div><dt>設定6を普通に打つ</dt><dd>${pct(o.settings[5].rate)}</dd></div><div><dt>設定6で全役を狙う</dt><dd>${pct(o.settings[5].full)}</dd></div><div><dt>腕前の差（設定6）</dt><dd>${gap(o.settings[5])}ポイント</dd></div></dl></article>`;
}).join('');

const html = `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>1・2号機の見直し案</title>
<link href="https://fonts.googleapis.com/css2?family=M+PLUS+1p:wght@400;700;800&display=swap" rel="stylesheet">
<style>${CSS}
.cmp td:first-child{white-space:normal;min-width:8em}.cmp th:nth-child(2),.cmp td:nth-child(2){color:var(--mute)}
.rg{display:grid;grid-template-columns:9.5em minmax(0,1fr) 5.5em;gap:8px 10px;align-items:center;font-size:14px;margin:10px 0 22px}
.rt{position:relative;height:22px;background:var(--soft);border-radius:4px}.rt i{position:absolute;top:0;bottom:0}
.rt .w{top:8px;bottom:8px;background:var(--a);opacity:.4;border-radius:3px}.rt .b{top:3px;bottom:3px;background:var(--a);border-radius:3px}
.rt .m{width:3px;margin-left:-1px;background:var(--bg)}.rt .z{width:1px;background:var(--mute)}
.rv{text-align:right;font-weight:800}.ax{position:relative;height:18px;font-size:12px;color:var(--mute)}.ax b{position:absolute;font-weight:400;transform:translateX(-50%)}.ax b:first-child{left:0;transform:none}.ax b:last-child{right:0;transform:none}
@media(max-width:600px){.rg{grid-template-columns:6.2em minmax(0,1fr) 4.4em;font-size:12px;gap:8px 6px}}
</style></head><body>
<header><div class="wrap"><h1>2号機は「ATの来やすさと大きさ」、1号機は「目押しの得」で選ぶ</h1>
<p>どの案も、規則の検査と試験の模擬を通ります。まだ台には入れていません。</p>
<p class="meta">実在機種の数値や配列は使っていません。1つの設定につき${n0(m2.games)}ゲームの計算です。</p></div></header>
<main class="wrap">
<section><h2>2号機「紅玉坑道」の3案</h2><div class="cards">${cards2}</div>
<div class="callout"><strong>おすすめは案2です。</strong>今ある「継続ジャッジ」の演出がそのまま見せ場になり、荒さは3案の中間です。</div>
<h3>今との比較</h3>${compare(m2.options, M2_NAMES, [
  ['機械割（ナビどおり）', (s) => pct(s.rate)], ['50枚で遊べるゲーム数', (s) => `${s.per50.toFixed(0)}G`], ['ATの初当たり', (s) => odds(s.hit)], ['CZ', (s) => odds(s.cz)], ['CZの成功率', (s) => pct(s.czWin, 0)],
  ['AT1回の平均', (s) => `${n0(s.at.mean)}枚`], ['ATの真ん中の値', (s) => `${n0(s.at.q[0])}枚`], ['1,000枚以上のAT', (s) => pct(s.at.over1000, 0)], ['2,000枚以上のAT', (s) => pct(s.at.over2000)], ['1日で+2,000枚以上', (s) => pct(s.day.big, 0)],
], [['試験の模擬 最低の合格率', (o) => pct(minPass(o), 0)]])}</section>
<section><h2>2号機の1日の収支</h2><p>8,000ゲーム打った日の差枚です。濃い帯は真ん中の半分の日、薄い帯は10日のうち8日が入る範囲、帯の切れ目と右の数字は中央値、細い縦線は差枚0です。</p>
<h3>設定1</h3>${range(m2.options, M2_NAMES, 0)}<h3>設定6</h3>${range(m2.options, M2_NAMES, 5)}</section>
<section><h2>2号機の3案に共通の変更</h2><ul>
<li><b>見えない高確</b>：チェリーやスイカを引くと、しばらく当たりやすい状態になることがあります。ATの直後や新しい台でも、3〜4割で高確から始まります。画面でそれとなく知らせる演出を足します。</li>
<li><b>CZは半分近く成功</b>：回数を減らし、成功率を上げます。</li>
<li><b>普段は左から押す</b>：ナビがないときに中や右から押したゲームは、CZとATの抽選を受けず、天井も進みません。そのゲームだけ不利にする決まりは、6.1号機から認められています（解説記事による）。</li></ul></section>
<section><h2>1号機「ラッキースワロー」の2案</h2><div class="cards two">${cards1}</div>
<div class="callout"><strong>おすすめは案Aです。</strong>普通に打つだけで台の性能をほぼ引き出せます。</div>
<h3>今との比較</h3>${compare(m1.options, M1_NAMES, [
  ['普通の打ち方の機械割', (s) => pct(s.rate)], ['全役を狙う人の機械割', (s) => pct(s.full)], ['BIG', (s) => odds(s.bb)], ['REG', (s) => odds(s.rb)], ['50枚で遊べるゲーム数', (s) => `${s.per50.toFixed(0)}G`],
], [['リーチ目が出る割合（当選中のハズレ）', (o) => (o.reach ? pct(o.reach, 0) : 'なし')], ['試験の模擬 最低の合格率', (o) => pct(minPass(o), 0)]])}
<h3>1日の収支（設定6・普通の打ち方）</h3>${range(m1.options, M1_NAMES, 5)}
<h3>新しいリーチ目</h3><p>左と中のリールで、同じ有効ラインに7かBARが並び、何も揃わなければボーナス確定です。ボーナスに当たっていないときは、この形で止まりません。</p></section>
<section><h2>設定ごとの数値</h2><p>合格率は左が全役表示、右が適当打ちで、1号機は各1,000回、2号機は各300回の模擬です。80%以上を条件にしています。</p>${M2_NAMES.map((n, i) => table2(m2.options[i], `2号機 ${n}`)).join('')}${M1_NAMES.map((n, i) => table1(m1.options[i], `1号機 ${n}`)).join('')}
<p class="note">1号機の試験の上限に余裕がないため、設定6の機械割は実機の例（109〜110%）までは上げられません。2号機の演出の期待度、設定推測、データ画面は、案が決まってから合わせます。</p></section>
</main></body></html>`;
writeFileSync('docs/gameplay/options.html', html);
console.log('wrote docs/gameplay/options.html', html.length, 'min pass', [...m1.options, ...m2.options].map((o) => `${o.id} ${pct(minPass(o))}`).join(' / '));
