# 音の調査

実機に共通する音の型と、使える素材の候補。2026-12-15 調査、閲覧のみ（音声・動画は保存していない）。
取り込んだ素材の出典と加工は [sound-assets](sound-assets.md)、鳴る時点の計測は [sound-timing](sound-timing.md)。

## 資料台帳

| ID | 出典 | 種別 | 何の参考にしたか |
|---|---|---|---|
| S1 | [パチ7 音響担当者インタビュー](https://pachiseven.jp/articles/detail/15541) | 二次 | 操作音が最優先（発音数が足りなければBGMを間引く）、0.1秒単位の無音の使い方、払い出し音を状況別に複数持つ・BGMとキーを合わせる、店内の騒音の中で伝わる周波数、低音重視のスピーカー、BIGの曲は一番印象的な所から始める、ATは突入時の印象を重視 |
| S2 | [パチ7 メイン基板とサブ基板](https://pachiseven.jp/articles/detail/6769) | 二次 | リール・払い出しはメイン、音と演出はサブ基板。電子音の操作音はサブ側が鳴らす（→ 音は表示側だけで扱う設計の裏付け） |
| S3 | [nana-press 通常時の音演出の型](https://nana-press.com/kaiseki/machine/271/7555/)、[1geki 演出法則](https://1geki.jp/slot/s_discup2/41/)、[パチ7](https://pachiseven.jp/machines/5448/cutout/27) | 二次 | スタート音の重なり、遅れ、無音、BGMの変化・停止、消灯といった通常時の音の型の一覧（機種固有の数値は使わない） |
| S4 | [1geki 遅れ演出](https://1geki.jp/slot/l_hanabi/43/)、[1geki](https://1geki.jp/slot/s_discup/60/) | 二次 | 通常はリール始動とスタート音が同時。どちらかがずれる「遅れ」は特別な示唆（→ 通常は同時に鳴らす） |
| S5 | [p-town 用語集](https://p-town.dmm.com/free_pages/5989)、[nana-press 告知の分類](https://nana-press.com/post/1579775) | 二次 | 先告知（レバー）、後告知（第3停止後）、完全告知、音＋光の告知、特殊な停止音での告知、ナビは液晶・ランプ・音声で示す |
| S6 | [nana-press 4.1秒の由来](https://nana-press.com/post/1561541) | 二次 | ウェイト4.1秒（数値の一次確認は [regulation](regulation.md)） |
| S7 | [nana-press スマスロの精算音](https://nana-press.com/post/1617696)、[nana-press 試打記事](https://nana-press.com/post/1571802) | 二次 | メダルレス機は精算（計数）音が出玉感を担い、量が多いと派手になる。計数音は筐体側から鳴る例。クレジット上限50 |
| S8 | [nana-press 音量の話題](https://nana-press.com/post/1553522)、[nana-press 最大音量の引き下げ](https://nana-press.com/post/1615209) | 二次 | 日工組・日電協が今後の機械を85dB以下にすると回答（2021年、原文未確認）、店の音量設定の運用、遊技者の音量調整の段階の体感、時間で店の音量に戻る機種がある |
| S9 | [特許 JP2020138059A](https://patents.google.com/patent/JP2020138059A/ja) | 一次（特許の一構成例） | 店側が最大音量を選び、遊技者はその範囲で調整する二層の音量。エラー音は別扱い（→ 二層の音量設計の参考。実施例は写さない） |
| S10 | [1geki 音量調整の操作例](https://1geki.jp/slot/lb_newpulsar/6/) | 二次（1機種の例） | 遊技していない間に停止ボタンで音量を上下し、7セグで値を確かめる型（一般化はしない） |
| S11 | [警察庁 丁保発第97号（令和8年7月23日）](https://www.npa.go.jp/laws/notification/seian/hoan/hoan20260723.pdf) | 一次 | 遊技機の音声を外部へ送る装置（イヤホン等）の申請の扱い。音量そのものの上限の規定ではない |
| S12 | [パチ7 ボタン効果音が消える仕様](https://pachiseven.jp/columns/column_detail/22064) | 二次 | 押下音を消すことが演出になる例（→ 無音は演出側の道具として受け口だけ用意） |
| S13 | [横浜市 騒音の規制基準](https://www.city.yokohama.lg.jp/business/bunyabetsu/kankyo-koen-gesui/kiseishido/soon/jorei/souonkisei.html) | 一次（自治体） | 店の外への騒音は条例で dB 規制。遊技機の音量を直接決める条文は見つからなかった |
| S14 | `src/front/physics.ts`（80rpm、504ステップ/回転） | 推定（計算） | ステッピングモーターの駆動周波数 80/60×504 ≒ 672 Hz。回転中の機械音の基音の目安 |

## 実機に共通する音の型（S1〜S12 から一般化）

1. **電子音の操作音＋筐体の機械音の二層**。BET・スタート・停止の電子音はサブ基板がスピーカーから鳴らす（S2）。レバーやボタンの機械の手応え、リールのモーター音は筐体そのものの音で、電子音より小さい。
2. **操作音が最優先**（S1）。何度も聴くので短く耳に痛くない音にする。発音が重なったら曲を間引く。
3. **スタート音はリールの回り始めと同時**（S4）。ずれは特別な演出（遅れ）なので、通常は同期させる。
4. **告知は「先告知（レバー）」「後告知（第3停止後）」の時点で、音と光をそろえて出す**（S5）。告知の音は他の音より前に出す。
5. **無音・音の変化は強い示唆の道具**（S3、S12）。普段の音を安定させておくことが前提。
6. **払い出し音は量と状況で変える**（S1、S7）。メダルレス機は計数・精算の音が出玉感を担う。曲と重なる払い出し音は曲のキーに合わせる（S1）。
7. **曲は状態で切り替わる**：通常→前兆→CZ／ボーナス・AT。ボーナス・ATの曲は印象的な所から始める（S1）。
8. **音量は店の上限と遊技者の調整の二層**（S8、S9）。遊技者は遊技していない間に段階で変える（S10）。

## 未確認

調べて見つからなかったこと：規則別表第5・技術上の規格解釈基準・風営法施行規則に音量や告知音の規定があるか（本文で未確認、二次資料にも記載なし）／自主規制85dBの原文／ウェイト中に専用の音を鳴らす型（「ウェイトが切れるときの音」という言い回しはあるが中身は不明）／停止音がボタンを押した時に鳴るか停止した時に鳴るか（各社の傾向）／ホッパーの払い出し速度（枚/秒）／リプレイ音・上乗せ音・ナビ音声の共通の型／告知時にBGMを下げるか。これらは実装でも「設計」「仮値」として扱い、実機の値とは書かない。

## 素材の候補

採否を決める前の一覧。取り込んだものは [sound-assets](sound-assets.md) が正しい。足すときはユーザーの許可を1件ずつ取り、**聴いて実在の台の音・曲を連想しないか確かめてから採用する**。

### 機械音（Freesound、表記はすべて「Creative Commons 0」）

| # | 出典（freesound.org〜） | ファイル | サイズ・長さ | 使い道 | 注意 |
|---|---|---|---|---|---|
| A3 | `/people/jack126guy/sounds/361346/` | slot machine payout.wav | 716 KB・3.8秒 | 1号機の下皿にメダルが落ちる音 | 背景に店の音。カジノ機 |
| A5 | `/people/Julien_Matthey/sounds/112813/` | JM_MISC_Coin 01 - Falling from Machine.wav | 512 KB・3.0秒 | 同上（少量） | 自販機の録音 |
| A6 | `/people/Diim_1/sounds/854249/` | Caida Moneda 1 - Coin Drop.wav | 250 KB・0.9秒 | 1号機のメダル投入・1枚の落下 | — |
| A7 | `/people/Krokulator/sounds/696745/` | vending_machine_coin_insert.wav | 167 KB・1.8秒 | 1号機のメダル投入 | — |
| A10 | `/people/Sadiquecat/sounds/737421/` | Arcade button presses.wav | 5.9 MB・42.6秒 | 停止ボタン・BETの機械の手応え（切り出し） | 長尺 |
| A11 | `/people/xkeril/sounds/815493/` | Mechanical switch (latch) 02.wav | 170 KB・1.8秒 | レバーの機械音 | 木製ラッチ |
| A12 | `/people/shdwtek/sounds/679204/` | 12 Volt Solenoid Clicks.wav | 1.5 MB・5.3秒 | リール制動のカチッ | — |
| A14 | `/people/squashy555/sounds/614362/` | CNC Stepper Motors.wav | 14.0 MB・76秒 | 回転中のモーター音（切り出し） | 長尺。合成で足りるなら不要 |
| A16 | `/people/dominictreis/sounds/334969/` | Many Coins Dumped on a Wooden Surface.mp3 | 145 KB・6.0秒 | 大量の払い出し | — |

除外：日本の実機の録音（`gthall` SLOT_PLAY_NG.wav、パチンコ店の環境録音2件）は実機の曲・効果音が入っているので使わない。作者が AI 学習への利用を断っている録音（Mihacappy）は除外。

### 曲（OpenGameArt、表記「CC0」）

| # | 出典（opengameart.org/content/〜） | ファイル | サイズ | 使い道 | 注意 |
|---|---|---|---|---|---|
| B1 | `crystal-cave-song18`（cynicmusic） | song18.mp3 | 535 KB | 2号機の通常時（洞窟、石と鐘の音） | — |
| B2 | `deep-humidity`（TinyWorlds） | deep-humidity.ogg | 473 KB | 2号機の通常時 | — |
| B4 | `insistent-background-loop`（yd） | Insistent.ogg | 1.8 MB | 前兆 | — |
| B5 | `dark-shrine-loop`（qubodup） | qubodup-yd-DarkShrineLoop-OpenGameArt.ogg | 679 KB | 前兆・CZ | yd の曲のリミックス（元曲の権利を再確認） |
| B7 | `suspense-0`（wipics） | suspense_0.ogg | 300 KB | 前兆の連続演出 | — |
| B8 | `pixel-sprinter`（Zane Little Music） | pixel_sprinter_loop.ogg | 563 KB | AT | チップチューン寄り |
| B10 | `the-rush`（tebruno99） | The Rush.mp3 | 3.4 MB | AT | ID3 タグを残す依頼あり |
| B12 | `victory-fanfare`（ARoachIFoundOnMyPillow） | fanfare1.ogg | 123 KB | ボーナス・AT 開始 | オルガン |
| B13 | `win-fanfare`（gchoc） | winmelody.ogg | 360 KB | ボーナス・AT 開始 | — |
| B15 | `victory-fanfare-short`（cynicmusic） | Heavy_ConceptB.wav | 2.1 MB | 短い成功音 | — |
| K | Kenney「Music Jingles」（kenney.nl/assets/music-jingles、CC0、85件） | パック | サイズ未確認 | 短いジングル全般 | 個別の長さ未確認 |

除外・保留：`invincibility-loop`（有名ゲームの無敵の曲を連想させる恐れ）、8bit のボーナス曲（定番の曲調に寄る）、ライセンス欄に複数のライセンスが並ぶ曲（採用前に再確認）、`fast-fight-battle-music-looped`（元曲の権利が未確認）。
**CC BY 4.0 の候補（クレジットが必要）**：Kevin MacLeod（incompetech.com）「Night Cave」1:50、「Chee Zee Cave」3:52、「I Can Feel it Coming」3:35、「Heroic Reception」0:26、「Cloud Dancer」3:40。CC0 で足りなければ使う。
FreePD.com は閉鎖（2026-12-15 確認）。
