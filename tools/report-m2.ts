// Build the machine #2 option page from out/m2-A.json and out/m2-B.json -> docs/m2/options.html
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { makeM2 } from '../src/machines/m2.ts';

const CSS = readFileSync(new URL('./report-m2.css', import.meta.url), 'utf8');
const opts = ['A', 'B'].map((k) => JSON.parse(readFileSync(`out/m2-${k}.json`, 'utf8')));
const pct = (x: number, d = 1) => (x * 100).toFixed(d);
const sgn = (x: number) => (x > 0 ? '+' : '') + Math.round(x).toLocaleString();
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SITE = 'https://reel-sim.pman.workers.dev/';
const title = (o: any) => (o.key === 'A' ? '純増 約3枚・長めのAT' : '純増 約6〜7枚・短いセット＋準備中の区間');
const s1 = (o: any) => o.settings[0];
const s6 = (o: any) => o.settings[5];
const minPass = (o: any) => Math.min(...[s1(o), s6(o)].flatMap((s: any) => [s.pass.max[0], s.pass.random[0]]));
const setNet = (o: any) => {
  const p = o.params;
  const bell = (1 / p.orderBell) * p.pays.BL + (p.commonBell ? p.pays.BL / p.commonBell : 0);
  const other = p.pays.CH / p.cherry[0] + (p.pays.CH + p.pays.SCH) / p.strongCherry[0] + p.pays.SU / p.suika[0] + p.pays.ONE / p.chance[0];
  return bell + other - 3 * (1 - 1 / p.replay);
};
const base50 = (o: any) => 50 / (3 * (1 - 1 / o.params.replay) * (1 - s1(o).rateIgnore));

const cards = opts
  .map(
    (o: any) => `<article class="card">
<h3><span class="key">${o.key}</span>${esc(title(o))}</h3>
<dl>
<div><dt>ナビ中の純増（1ゲームあたり）</dt><dd>${setNet(o).toFixed(1)}枚</dd></div>
<div><dt>AT全体の平均純増（準備中の区間を含む）</dt><dd>${s1(o).at.atNetPerGame.toFixed(1)}枚</dd></div>
<div><dt>AT初当たり（設定1→6）</dt><dd>1/${s1(o).at.firstHit.toFixed(0)} → 1/${s6(o).at.firstHit.toFixed(0)}</dd></div>
<div><dt>AT平均（設定1）</dt><dd>${s1(o).at.atGames.toFixed(0)}G・${sgn(s1(o).at.atNet)}枚</dd></div>
<div><dt>機械割（設定1→6、ナビどおり）</dt><dd>${pct(s1(o).at.rate)}% → ${pct(s6(o).at.rate)}%</dd></div>
<div><dt>1回のAT 中央値／上位10%／上位1%（設定6）</dt><dd>${s6(o).day.atPct.map(sgn).join('／')}</dd></div>
<div><dt>1日8,000Gで+2,000枚以上（設定6）</dt><dd>${pct(s6(o).day.over2000, 0)}%</dd></div>
<div><dt>1日8,000Gで−2,000枚以下（設定1）</dt><dd>${pct(s1(o).day.under2000, 0)}%</dd></div>
<div><dt>型式試験の模擬 最低合格率（厳しい解釈）</dt><dd>${pct(minPass(o), 0)}%</dd></div>
</dl></article>`,
  )
  .join('');

const rateRows = opts
  .map((o: any) =>
    o.settings
      .map(
        (s: any) => `<div class="bar-row"><span class="lab">案${o.key}・設定${s.setting}</span>
<span class="track"><span class="fill f${o.key}" style="width:${Math.max(0, ((s.at.rate - 0.85) / 0.35) * 100)}%"></span><span class="mark" style="left:${((1 - 0.85) / 0.35) * 100}%"></span></span>
<span class="val">${pct(s.at.rate)}%<small>ナビ無視 ${pct(s.rateIgnore)}%</small></span></div>`,
      )
      .join(''),
  )
  .join('');

const hist = (si: 0 | 5) => {
  const [a, b] = opts.map((o: any) => o.settings[si].day.hist);
  const max = Math.max(...a.bins, ...b.bins);
  const rows = a.bins
    .map((_: number, i: number) => {
      const lo = a.lo + i * a.w;
      const label = i === 0 ? `${sgn(lo + a.w)}未満` : i === a.bins.length - 1 ? `${sgn(lo)}以上` : `${sgn(lo)}〜`;
      const cell = (h: any, k: string) => `<span class="hb"><i class="f${k}" style="width:${(h.bins[i] / max) * 100}%"></i></span>`;
      return `<div class="hrow"><span class="l">${label}</span>${cell(a, 'A')}${cell(b, 'B')}</div>`;
    })
    .join('');
  return `<div class="hist"><div class="hhead"><span></span><span>案A</span><span>案B</span></div>${rows}</div>`;
};

const table = (o: any) => `<h3>案${o.key}（${esc(title(o))}）</h3>
<div class="scroll"><table>
<thead><tr><th>設定</th><th>機械割 ナビどおり</th><th>ナビ無視</th><th>試験の打ち方</th><th>AT初当たり</th><th>経路 CZ/直撃/天井</th><th>CZ</th><th>CZ成功</th><th>AT平均G</th><th>AT平均獲得</th><th>2,400枚到達</th></tr></thead>
<tbody>${o.settings
  .map(
    (s: any) => `<tr><td>${s.setting}</td><td>${pct(s.at.rate)}%</td><td>${pct(s.rateIgnore)}%</td><td>${pct(s.rateMax)}%</td><td>1/${s.at.firstHit.toFixed(0)}</td><td>${pct(s.at.via.cz, 0)}/${pct(s.at.via.direct, 0)}/${pct(s.at.via.ceiling, 0)}%</td><td>1/${s.at.czProb.toFixed(0)}</td><td>${pct(s.at.czSuccess, 0)}%</td><td>${s.at.atGames.toFixed(0)}</td><td>${sgn(s.at.atNet)}</td><td>${pct(s.at.limitShare, 1)}%</td></tr>`,
  )
  .join('')}</tbody></table></div>
<p class="note">型式試験の模擬（各100回）：設定1 試験の打ち方 ${pct(s1(o).pass.max[0], 0)}%（緩い解釈 ${pct(s1(o).pass.max[1], 0)}%）・適当打ち ${pct(s1(o).pass.random[0], 0)}%／設定6 試験の打ち方 ${pct(s6(o).pass.max[0], 0)}%・適当打ち ${pct(s6(o).pass.random[0], 0)}%</p>`;

const spec = makeM2(opts[0].params);
const symName = Object.fromEntries(spec.symbols.map((s) => [s.id, s.name]));
const symCls: Record<string, string> = { '7': 's7', BR: 'sbr', CH: 'sch', SU: 'ssu', BL: 'sbl', RP: 'srp' };
const reelCols = spec.reels
  .map((strip, ri) => `<div class="reel"><div class="rh">${['左', '中', '右'][ri]}</div>${strip.map((id, i) => `<div class="sym ${symCls[id]}"><i>${i}</i>${esc(symName[id])}</div>`).join('')}</div>`)
  .join('');
const [A, B] = opts;

const html = `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>2号機の純増2案</title>
<meta name="claude:search" content="オリジナルのAT機（2号機）の純増2案を比較するページ。AT中の純増、初当たり、機械割、1日の収支の分布、型式試験の模擬の合格率を並べて、どちらにするか選ぶ。赤い帯と棒グラフの比較表。">
<link href="https://fonts.googleapis.com/css2?family=M+PLUS+1p:wght@400;700;800&display=swap" rel="stylesheet">
<style>${CSS}</style></head><body>
<header><div class="wrap">
<h1>2号機の純増は2案とも成り立つ。違うのはATの速さと長さで、1日の収支の散らばりはほぼ同じ</h1>
<p>案Aはナビ中の純増が約${setNet(A).toFixed(0)}枚で、1回のATは平均${s1(A).at.atGames.toFixed(0)}ゲームほど続きます。案Bはナビ中の純増が約${setNet(B).toFixed(0)}枚と速い代わりに、1セットが短く、セットの間にナビの出ない「準備中」の区間が入ります。1回のATで増える枚数はどちらも平均300枚強で、案Bはそれを約半分のゲーム数で出します。そのため1日の収支の散らばりはほとんど変わらず、違いは打っているときの体感（ATが長く続くか、短く一気に増えるか）です。機械割はどちらも設定1が約${pct(s1(A).at.rate, 0)}〜${pct(s1(B).at.rate, 0)}%、設定6が約${pct(s6(A).at.rate, 0)}〜${pct(s6(B).at.rate, 0)}%で、型式試験の模擬にはどちらも通ります。数字の比較だけで決めず、下のリンクから両方を打って選んでください。</p>
<p class="meta">検証：設定ごとに200万ゲームの長期試行、1日8,000ゲームの試行を設定1と6で各${A.settings[0].day.sessions}回、型式試験の模擬を各100回、リール制御の総当たり。数値・配列はすべてオリジナルで、実在機種のものではありません。</p>
</div></header>
<main class="wrap">
<section><h2>打って比べる</h2>
<p>設定画面の「機種」からも切り替えられます。台の設定を指定すると、短い時間でも違いが出やすくなります。打った記録は機種ごとに別々に保存されます。</p>
<div class="play"><a href="${SITE}?m=2a">案Aを打つ</a><a class="b2" href="${SITE}?m=2b">案Bを打つ</a><a href="${SITE}?m=2a&amp;set=6">案A 設定6</a><a class="b2" href="${SITE}?m=2b&amp;set=6">案B 設定6</a></div>
<p class="note">試作のため、筐体の絵柄と効果音は1号機のままです。ATの演出（前兆・告知）はまだありません。</p>
</section>
<section><h2>2案の要点</h2><div class="cards two">${cards}</div>
<div class="callout"><strong>「準備中」の区間（案B）</strong>：セットとセットの間の${B.params.at.at.gapGames}ゲームはナビが出ず、通常時と同じように少しずつ減ります。速い純増のまま続けると有利区間の上限（差枚+2,400枚）にすぐ届いてしまうため、出玉の速さと区間の長さを分けています。</div>
</section>
<section><h2>機械割は2案とも設定1で約${pct(s1(A).at.rate, 0)}%、設定6で約${pct(s6(B).at.rate, 0)}%前後</h2>
<p>太い棒はナビどおりに打った場合、右の小さな数字はナビを無視して適当に打った場合です。縦線が100%です。</p>
${rateRows}
</section>
<section><h2>1日の収支の散らばりは2案でほぼ同じ</h2>
<p>ナビどおりに8,000ゲーム打ったときの、1日の差枚の分布です（各${A.settings[0].day.sessions}回）。2案の棒はほぼ重なります。1回のATの獲得枚数がほぼ同じに調整されているためで、案Bを「荒い」台にしたい場合は、上乗せやセット継続を大きくする調整が別に要ります。</p>
<h3>設定1</h3>${hist(0)}
<p class="note">差枚の中央値：案A ${sgn(s1(A).day.pct[2])}枚・案B ${sgn(s1(B).day.pct[2])}枚。プラスで終わる割合：案A ${pct(s1(A).day.plus, 0)}%・案B ${pct(s1(B).day.plus, 0)}%。</p>
<h3>設定6</h3>${hist(5)}
<p class="note">差枚の中央値：案A ${sgn(s6(A).day.pct[2])}枚・案B ${sgn(s6(B).day.pct[2])}枚。プラスで終わる割合：案A ${pct(s6(A).day.plus, 0)}%・案B ${pct(s6(B).day.plus, 0)}%。1回のATの最大：案A ${sgn(s6(A).day.atMax)}枚・案B ${sgn(s6(B).day.atMax)}枚。</p>
</section>
<section><h2>設定ごとの数値</h2>${opts.map(table).join('')}</section>
<section><h2>2案で共通の仕組み</h2>
<ul>
<li><strong>押し順ベル</strong>：6通りの押し順のうち1つだけが正解。正解ならベル（案A ${A.params.pays.BL}枚・案B ${B.params.pays.BL}枚）、不正解なら${A.params.missPays ? '1枚役が揃うことがある（案A）' : ''}${B.params.missPays ? '' : '、何も揃わない（案B）'}。ナビはAT中だけ出ます。</li>
<li><strong>ゼロボーナス</strong>：払い出しのほとんどないボーナス（案A 1/${A.params.zeroBonus}・案B 1/${B.params.zeroBonus}）。リール制御が揃えないように止めるので、普通に打つと内部に持ち越したままになり、打ち手には影響しません。型式試験の模擬では成立するとすぐ揃い、約${A.params.zb.one}ゲーム続いて出玉率を下げます。</li>
<li><strong>有利区間</strong>：ATの抽選・ナビ・天井は有利区間の中だけ。区間の最低点からの差枚が+2,400枚に届くと終了します（業界の内規。メダルレス機なのでゲーム数の上限なし）。</li>
<li><strong>天井</strong>：有利区間の通常時${A.params.at.ceiling}ゲームでAT。</li>
<li>リール配列（中段1ライン）：リプレイとベルは各リールで4コマ以内の間隔に置き、どこで押しても揃えられます。</li>
</ul>
<div class="reels">${reelCols}</div>
</section>
<section><h2>前提と限界</h2>
<ul>
<li>型式試験の実際の打ち方は公開されていません。ここでは解説記事に従い、試験の打ち方を「押し順を常に正解し、ボーナスはすぐ揃える」、適当打ちを「押し順も押す位置もでたらめ」としています。</li>
<li>調査レポートでは「減る区間なしで作れる純増の上限は約3.1枚」としていました。この見積もりは、試験の間ずっとAT中と同じように増える前提のものです。ここでのモデルではゼロボーナスが試験の出玉率を下げるため、案Bも合格します。実際の試験の運用次第では、案Bは通らない可能性があります。</li>
<li>案Bは適当打ちの400ゲーム下限で落ちる回が数%あります（合格率96〜97%）。通常時のベースが案Aよりわずかに低く、ベルの払い出しが大きいぶん短い区間の振れ幅が大きいためです。</li>
<li>数値は比較用のたたき台です。選んだ案を、演出や設定差の作り込みと合わせて詰めます。</li>
</ul>
</section>
</main></body></html>`;

mkdirSync('docs/m2', { recursive: true });
writeFileSync('docs/m2/options.html', html);
console.log('wrote docs/m2/options.html', html.length);
