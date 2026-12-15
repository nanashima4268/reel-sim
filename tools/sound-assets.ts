/**
 * Cuts and converts the downloaded CC0 sources into public/sounds/*.mp3 and writes docs/research/sound-assets.md.
 *   node tools/sound-assets.ts <download dir>
 * The download dir holds kenney/<pack>/Audio/... (unzipped packs) and freesound/<id>.mp3 (HQ previews).
 * Sources are not committed; this list is the record of every edit.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface Src { id: string; title: string; url: string; author: string; license: string }
const SOURCES: Record<string, Src> = {
  'kenney-digital': { id: 'kenney-digital', title: 'Digital Audio', url: 'https://kenney.nl/assets/digital-audio', author: 'Kenney Vleugels (kenney.nl)', license: 'CC0 1.0' },
  'kenney-ui': { id: 'kenney-ui', title: 'UI Audio', url: 'https://kenney.nl/assets/ui-audio', author: 'Kenney Vleugels (kenney.nl)', license: 'CC0 1.0' },
  'kenney-scifi': { id: 'kenney-scifi', title: 'Sci-fi Sounds', url: 'https://kenney.nl/assets/sci-fi-sounds', author: 'Kenney Vleugels (kenney.nl)', license: 'CC0 1.0' },
  'kenney-jingles': { id: 'kenney-jingles', title: 'Music Jingles', url: 'https://kenney.nl/assets/music-jingles', author: 'Kenney Vleugels (kenney.nl)', license: 'CC0 1.0' },
  'fs-815493': { id: 'fs-815493', title: 'Mechanical switch (latch) 02.wav', url: 'https://freesound.org/people/xkeril/sounds/815493/', author: 'xkeril', license: 'CC0 1.0' },
  'fs-679204': { id: 'fs-679204', title: '12 Volt Solenoid Clicks.wav', url: 'https://freesound.org/people/shdwtek/sounds/679204/', author: 'shdwtek', license: 'CC0 1.0' },
  'fs-854249': { id: 'fs-854249', title: 'Caida Moneda 1 - Coin Drop.wav', url: 'https://freesound.org/people/Diim_1/sounds/854249/', author: 'Diim_1', license: 'CC0 1.0' },
  'fs-737421': { id: 'fs-737421', title: 'Arcade button presses.wav', url: 'https://freesound.org/people/Sadiquecat/sounds/737421/', author: 'Sadiquecat', license: 'CC0 1.0' },
  'fs-361346': { id: 'fs-361346', title: 'slot machine payout.wav', url: 'https://freesound.org/people/jack126guy/sounds/361346/', author: 'jack126guy', license: 'CC0 1.0' },
  'fs-334969': { id: 'fs-334969', title: 'Many Coins Dumped on a Wooden Surface.mp3', url: 'https://freesound.org/people/dominictreis/sounds/334969/', author: 'dominictreis', license: 'CC0 1.0' },
  'fs-112813': { id: 'fs-112813', title: 'JM_MISC_Coin 01 - Falling from Machine.wav', url: 'https://freesound.org/people/Julien_Matthey/sounds/112813/', author: 'Julien_Matthey', license: 'CC0 1.0' },
};
const PATH: Record<string, string> = {
  'kenney-digital': 'kenney/digital-audio/Audio',
  'kenney-ui': 'kenney/ui-audio/Audio',
  'kenney-scifi': 'kenney/sci-fi-sounds/Audio',
  'kenney-jingles': 'kenney/music-jingles/Audio',
};

/** out name, source, file in the source, start s, duration s, extra ffmpeg filter, note */
type Cut = [out: string, src: string, file: string, ss: number, dur: number, af: string, note: string];
const hp = (f: number) => `highpass=f=${f}`;
const lp = (f: number) => `lowpass=f=${f}`;
const CUTS: Cut[] = [
  // mechanical (Freesound HQ previews)
  ['mech-lever', 'fs-815493', '815493.mp3', 0.08, 0.45, hp(120), 'ラッチの1回分'],
  ['mech-brake-0', 'fs-679204', '679204.mp3', 0.02, 0.22, `${hp(300)},${lp(6000)}`, 'ソレノイドの1回目'],
  ['mech-brake-1', 'fs-679204', '679204.mp3', 2.02, 0.22, `${hp(300)},${lp(6000)}`, 'ソレノイドの3回目'],
  ['mech-brake-2', 'fs-679204', '679204.mp3', 4.02, 0.22, `${hp(300)},${lp(6000)}`, 'ソレノイドの5回目'],
  ['mech-button-0', 'fs-737421', '737421.mp3', 2.99, 0.2, hp(150), 'ボタン押下 3.0秒'],
  ['mech-button-1', 'fs-737421', '737421.mp3', 5.145, 0.2, hp(150), 'ボタン押下 5.2秒'],
  ['mech-button-2', 'fs-737421', '737421.mp3', 7.295, 0.2, hp(150), 'ボタン押下 7.3秒'],
  ['mech-coin-in', 'fs-854249', '854249.mp3', 0, 0.45, hp(400), '先頭の落下'],
  ['mech-hopper', 'fs-361346', '361346.mp3', 0, 3.8, hp(200), '全体（ループ用）'],
  ['mech-coins-many', 'fs-334969', '334969.mp3', 0.55, 2.0, hp(200), '0.55秒から2秒'],
  ['mech-coin-fall', 'fs-112813', '112813.mp3', 0.12, 0.6, hp(200), '1回目の落下'],
  // electronic (Kenney)
  ['ui-bet-tick', 'kenney-ui', 'rollover5.ogg', 0, 0.12, '', ''],
  ['ui-bet-alt', 'kenney-ui', 'switch28.ogg', 0, 0.2, '', ''],
  ['el-start', 'kenney-digital', 'tone1.ogg', 0, 0.3, '', ''],
  ['el-start-alt', 'kenney-digital', 'pepSound3.ogg', 0, 0.44, '', ''],
  ['el-start-alt2', 'kenney-digital', 'phaseJump2.ogg', 0, 0.39, '', ''],
  ['el-stop', 'kenney-ui', 'click4.ogg', 0, 0.04, '', ''],
  ['el-stop-alt', 'kenney-ui', 'click5.ogg', 0, 0.03, '', ''],
  ['el-stop-alt2', 'kenney-ui', 'rollover4.ogg', 0, 0.11, '', ''],
  ['el-pay-tick', 'kenney-ui', 'rollover2.ogg', 0, 0.05, '', ''],
  ['el-pay-tick-alt', 'kenney-ui', 'click2.ogg', 0, 0.05, '', ''],
  ['el-count', 'kenney-digital', 'powerUp12.ogg', 0, 0.86, '', ''],
  ['el-replay', 'kenney-digital', 'twoTone1.ogg', 0, 0.72, '', ''],
  ['el-replay-alt', 'kenney-digital', 'highUp.ogg', 0, 0.55, '', ''],
  ['el-lamp', 'kenney-digital', 'threeTone2.ogg', 0, 0.87, '', ''],
  ['el-lamp-alt', 'kenney-digital', 'powerUp1.ogg', 0, 1.2, '', ''],
  ['jg-lamp', 'kenney-jingles', 'Steel jingles/jingles_STEEL09.ogg', 0, 0.59, '', ''],
  ['jg-big', 'kenney-jingles', 'Steel jingles/jingles_STEEL07.ogg', 0, 1.55, '', ''],
  ['jg-big-alt', 'kenney-jingles', 'Sax jingles/jingles_SAX07.ogg', 0, 1.74, '', ''],
  ['jg-reg', 'kenney-jingles', 'Steel jingles/jingles_STEEL13.ogg', 0, 1.05, '', ''],
  ['jg-reg-alt', 'kenney-jingles', 'Pizzicato jingles/jingles_PIZZI07.ogg', 0, 1.32, '', ''],
  ['jg-end', 'kenney-jingles', 'Steel jingles/jingles_STEEL00.ogg', 0, 0.93, '', ''],
  ['jg-end-alt', 'kenney-jingles', 'Pizzicato jingles/jingles_PIZZI16.ogg', 0, 0.46, '', ''],
  ['fx-lantern', 'kenney-digital', 'phaserUp5.ogg', 0, 0.31, '', ''],
  ['fx-rock', 'kenney-scifi', 'explosionCrunch_000.ogg', 0, 0.78, lp(2500), ''],
  ['fx-quake', 'kenney-scifi', 'lowFrequency_explosion_001.ogg', 0, 1.0, 'volume=-3dB', ''],
  ['fx-pick', 'kenney-scifi', 'impactMetal_000.ogg', 0, 0.63, '', ''],
  ['fx-spark', 'kenney-scifi', 'laserRetro_003.ogg', 0, 0.25, '', ''],
  ['fx-ore', 'kenney-scifi', 'forceField_002.ogg', 0, 0.96, '', ''],
  ['fx-flash', 'kenney-digital', 'powerUp7.ogg', 0, 0.52, '', ''],
  ['el-goon', 'kenney-digital', 'phaseJump3.ogg', 0, 0.44, '', ''],
  ['el-fail', 'kenney-digital', 'lowDown.ogg', 0, 0.78, '', ''],
  ['el-fail-alt', 'kenney-digital', 'zapThreeToneDown.ogg', 0, 1.33, '', ''],
  ['jg-cz', 'kenney-jingles', 'Hit jingles/jingles_HIT09.ogg', 0, 0.75, '', ''],
  ['jg-win', 'kenney-jingles', 'Steel jingles/jingles_STEEL03.ogg', 0, 1.39, '', ''],
  ['jg-win-alt', 'kenney-jingles', 'Hit jingles/jingles_HIT15.ogg', 0, 1.16, '', ''],
  ['jg-at', 'kenney-jingles', 'Steel jingles/jingles_STEEL01.ogg', 0, 1.38, '', ''],
  ['jg-at-alt', 'kenney-jingles', 'Sax jingles/jingles_SAX03.ogg', 0, 1.12, '', ''],
  ['jg-hit', 'kenney-jingles', 'Hit jingles/jingles_HIT11.ogg', 0, 0.96, '', ''],
  ['jg-ceiling', 'kenney-jingles', 'Sax jingles/jingles_SAX07.ogg', 0, 1.74, '', ''],
  ['el-add', 'kenney-digital', 'powerUp10.ogg', 0, 0.65, '', ''],
  ['el-add-alt', 'kenney-digital', 'powerUp4.ogg', 0, 0.55, '', ''],
  ['el-add-big', 'kenney-digital', 'powerUp3.ogg', 0, 1.15, '', ''],
  ['el-notice', 'kenney-digital', 'powerUp11.ogg', 0, 0.68, '', ''],
  ['jg-cont', 'kenney-jingles', 'Steel jingles/jingles_STEEL14.ogg', 0, 1.38, '', ''],
  ['jg-limit', 'kenney-jingles', 'Sax jingles/jingles_SAX01.ogg', 0, 0.89, '', ''],
  ['el-nav', 'kenney-ui', 'switch33.ogg', 0, 0.3, '', ''],
  ['el-nav-alt', 'kenney-digital', 'pepSound5.ogg', 0, 0.62, '', ''],
  ['el-confirm', 'kenney-ui', 'switch12.ogg', 0, 0.05, '', ''],
];

/** music candidates: out name, source page, author, license, downloaded file, note */
type Track = [out: string, title: string, url: string, author: string, license: string, file: string, note: string];
const MUSIC: Track[] = [
  ['b1-crystal-cave', 'Crystal Cave (song18)', 'https://opengameart.org/content/crystal-cave-song18', 'cynicmusic', 'CC0 1.0', 'B1-song18.mp3', ''],
  ['b2-deep-humidity', 'Deep Humidity', 'https://opengameart.org/content/deep-humidity', 'TinyWorlds', 'CC0 1.0', 'B2-deep-humidity.ogg', ''],
  ['i-night-cave', 'Night Cave', 'https://incompetech.com/music/royalty-free/music.html', 'Kevin MacLeod (incompetech.com)', 'CC BY 4.0（表記が必要）', 'I-night-cave.mp3', ''],
  ['b7-suspense', 'Suspense', 'https://opengameart.org/content/suspense-0', 'wipics', 'CC0 1.0', 'B7-suspense.ogg', ''],
  ['b5-dark-shrine', 'Dark Shrine Loop', 'https://opengameart.org/content/dark-shrine-loop', 'qubodup（yd の曲のリミックス）', 'CC0 1.0', 'B5-darkshrine.ogg', '元曲 yd の権利は採用時に再確認'],
  ['b4-insistent', 'Insistent (background loop)', 'https://opengameart.org/content/insistent-background-loop', 'yd', 'CC0 1.0', 'B4-insistent.ogg', ''],
  ['b8-pixel-sprinter', 'Pixel Sprinter (loop)', 'https://opengameart.org/content/pixel-sprinter', 'Zane Little Music', 'CC0 1.0', 'B8-pixel-sprinter-loop.ogg', ''],
  ['b10-the-rush', 'The Rush', 'https://opengameart.org/content/the-rush', 'tebruno99 (Thomas Bruno)', 'CC0 1.0', 'B10-the-rush.mp3', '作者の依頼により ID3 タグを残す'],
  ['i-cloud-dancer', 'Cloud Dancer', 'https://incompetech.com/music/royalty-free/music.html', 'Kevin MacLeod (incompetech.com)', 'CC BY 4.0（表記が必要）', 'I-cloud-dancer.mp3', ''],
];

const dl = process.argv[2];
if (!dl) throw new Error('usage: node tools/sound-assets.ts <download dir>');
const rows: string[] = [];
let total = 0;
for (const [out, src, file, ss, dur, af, note] of CUTS) {
  const input = join(dl, src.startsWith('fs-') ? 'freesound' : PATH[src], file);
  const dest = `public/sounds/${out}.mp3`;
  // trim, filters, a 4 ms fade in and 15 ms fade out against clicks, peak-normalize to -1 dBFS by the loudest sample
  const filters = [af, 'afade=t=in:d=0.004', `afade=t=out:st=${Math.max(0, dur - 0.015)}:d=0.015`].filter(Boolean).join(',');
  const cut = ['-ss', String(ss), '-t', String(dur), '-i', input];
  const info = execFileSync('sh', ['-c', 'ffmpeg -v info "$@" 2>&1 >/dev/null | grep max_volume', 'sh', ...cut, '-af', `${filters},volumedetect`, '-ac', '1', '-f', 'null', '-'], { encoding: 'utf8' });
  const max = Number(/max_volume: (-?[\d.]+) dB/.exec(info)?.[1] ?? 0);
  const gain = -1 - max;
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...cut, '-af', `${filters},volume=${gain.toFixed(2)}dB`, '-ac', '1', '-ar', '44100', '-b:a', '96k', dest]);
  const size = statSync(dest).size;
  total += size;
  rows.push(`| \`${out}.mp3\` | ${SOURCES[src].title} | \`${file}\` | ${ss}〜${(ss + dur).toFixed(3)} s | ${af || '—'} | ${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB | ${(size / 1024).toFixed(1)} KB | ${note || '—'} |`);
}
const musicRows: string[] = [];
mkdirSync('public/sounds/music', { recursive: true });
for (const [out, title, url, author, license, file, note] of MUSIC) {
  const dest = `public/sounds/music/${out}.mp3`;
  // stereo 112 kbps, loudness to about -18 LUFS (single pass), the source's tags kept
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dl, 'music', file), '-map', '0:a', '-map_metadata', '0', '-id3v2_version', '3', '-af', 'loudnorm=I=-18:TP=-1.5:LRA=11', '-ar', '44100', '-ac', '2', '-b:a', '112k', dest]);
  const size = statSync(dest).size;
  const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dest], { encoding: 'utf8' }));
  musicRows.push(`| \`music/${out}.mp3\` | [${title}](${url}) | ${author} | ${license} | \`${file}\`（${(statSync(join(dl, 'music', file)).size / 1024).toFixed(0)} KB） | ${dur.toFixed(1)} s | ${(size / 1024).toFixed(0)} KB | ${note || '—'} |`);
}
const srcRows = Object.values(SOURCES).map((s) => `| ${s.id} | [${s.title}](${s.url}) | ${s.author} | ${s.license} |`);
const md = `# 音の素材（生成：\`node tools/sound-assets.ts <ダウンロード先>\`）

素材の取得はユーザーの許可を1件ずつ得て行った（2026-12-15）。元のファイルはリポジトリに入れていない。
Freesound は元ファイルの取得にログインが要るため、ページに載っている高音質の試聴用ファイル（\`*-hq.mp3\`、128kbps）を使った。権利は元の音と同じ CC0。
加工は全ファイル共通で、モノラル 44.1kHz・96kbps の mp3、始め4msと終わり15msのフェード、最大値を −1 dBFS にそろえる（音量の釣り合いは再生側の \`sound-bank.ts\` で決める）。

## 出典

| ID | 素材 | 作者 | ライセンス |
|---|---|---|---|
${srcRows.join('\n')}

## 切り出し

| 出力 | 素材 | 元のファイル | 区間 | フィルタ | 正規化 | サイズ | 備考 |
|---|---|---|---|---|---|---|---|
${rows.join('\n')}

合計 ${(total / 1024).toFixed(0)} KB（${CUTS.length} ファイル）。

## 曲（候補。試聴して選んだものだけを残す）

加工：ステレオ 44.1kHz・112kbps の mp3、ラウドネスを約 −18 LUFS にそろえる（ffmpeg loudnorm、1回処理）、元のタグを残す。

| 出力 | 曲 | 作者 | ライセンス | 取得したファイル | 長さ | サイズ | 備考 |
|---|---|---|---|---|---|---|---|
${musicRows.join('\n')}
`;
writeFileSync('docs/research/sound-assets.md', md);
console.log(`${CUTS.length} files, ${(total / 1024).toFixed(0)} KB`);
