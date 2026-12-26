# 文書の索引と決まり

今の姿を知るには `specs/`、理由を知るには `decisions/`、根拠を知るには `research/`、進行中の作業を知るには `plans/` と [GitHub Issues](https://github.com/nanashima4268/reel-sim/issues) を見る。
内容が食い違うときは、コードと検査 → `specs/` → `decisions/` → `research/` の順に正しいとみなし、食い違いを直す。

## 仕様（今どうなっているか）

|文書|範囲|
|---|---|
|[engine](specs/engine.md)|抽選、リール制御、AT・ART、設定推測、型式試験の模擬、保存の版|
|[machines](specs/machines.md)|1〜3号機の数値、遊び、仮のまま残るもの|
|[presentation](specs/presentation.md)|2号機の液晶と演出抽選|
|[presentation-m3](specs/presentation-m3.md)|3号機の演出抽選（予告・前兆・ボーナス告知・継続の対決・狐面の板）|
|[pachinko](specs/pachinko.md)|パチンコ機の玉の計算、盤面、抽選、試験の模擬|
|[sound](specs/sound.md)|効果音、曲、音量|
|[cabinet](specs/cabinet.md)|3D筐体、図柄・パネル、発光、視点|
|[medals](specs/medals.md)|下皿のメダルの物理と描画|
|[counter](specs/counter.md)|台上のデータカウンター|
|[ui](specs/ui.md)|台の外側の画面（React）|
|[loading](specs/loading.md)|読み込み画面、起動に要るファイル、シェーダーと計算の準備|
|[offline](specs/offline.md)|ファイルの配信とキャッシュ、オフラインでの起動、更新の届け方、サービスワーカーの撤去|

## 進行中の計画

|文書|内容|
|---|---|
|[graphics-fidelity](plans/graphics-fidelity.md)|1〜3号機の絵と3Dモデルの高画質化・高精細化|
|[pachinko](plans/pachinko.md)|最初のパチンコ機。測る範囲と完成の基準を先に決めて作る|
|[aurora-photo](plans/aurora-photo.md)|極光航路の台と店を、光の計算で撮った絵で作り直す|

## 決定

一覧と書き方は [decisions](decisions/README.md)。

## 調査と台帳（根拠）

|文書|内容|
|---|---|
|[regulation](research/regulation.md)|規則・解釈基準・業界の内規|
|[pachinko-machine](research/pachinko-machine.md)|パチンコ機の規則・解釈基準・内規・寸法、玉の計算の速さの試し|
|[pachinko-board](research/pachinko-board.md)|パチンコ機の釘の形と間隔、玉の跳ね方、釘と回転数の関係、盤面の配置の計測|
|[pachinko-cabinet](research/pachinko-cabinet.md)|パチンコ機の枠の寸法、玉貸機、灯り、1回転の長さ、釘の音、1/199機の作りの計測|
|[pachinko-ball-sound](research/pachinko-ball-sound.md)|パチンコ機の発射・釘・皿の音、通常時の曲の速さと効果音との音量の差の計測、極光航路との比較|
|[pachinko-omens](research/pachinko-omens.md)|パチンコ機の保留と先読みの動き・色が変わる時刻・多さ・公表された信頼度、極光航路との比較|
|[machines](research/machines.md)|実機の数値の幅、当時の構成|
|[reels](research/reels.md)|実機の配列・役・出目の計測、1・2号機との差、似すぎの確かめ方|
|[reels-art](research/reels-art.md)|2009〜2010年のボーナス＋ART機の数値・配列・RT の計測、3号機との差|
|[presentation](research/presentation.md)、[書体](research/presentation-fonts.md)|液晶・演出の型、書体の候補と権利|
|[lcd-picture](research/lcd-picture.md)|液晶の絵・立体・動き・明るさ・色の計測（現行のメダルレス機と2010年のART機）、2・3号機との差|
|[pachinko-visual](research/pachinko-visual.md)|演出画面のコマ単位の計測、共通の型と数値、閃光の上限、2号機との差|
|[cabinet](research/cabinet.md)、[印刷素材・書体](research/print-assets.md)|筐体の資料、素材の出典|
|[cabinet-art](research/cabinet-art.md)|2009〜2010年のART機の筐体・液晶・役モノの計測、3号機との差|
|[cabinet-art-look](research/cabinet-art-look.md)|2009〜2010年のART機の図柄・盤面・文字・液晶・役モノ・光の計測、3号機との差|
|[cabinet-buttons](research/cabinet-buttons.md)|操作部のボタン（停止・MAX BET・精算・計数・レバー・投入口）の共通の形・大きさ・材質・文字|
|[controls](research/controls.md)|操作部の寸法と作り、連続投入の溝、レバーの角度と戻る時間の計測|
|[materials](research/materials.md)|樹脂・メッキ・保護板・背箱の映り込みの鋭さと明暗の計測、1〜3号機との差|
|[reel-motion](research/reel-motion.md)|リールの起動・回転数・停止後の揺れ・回転中のぶれの実機の測定|
|[cabinet-lights](research/cabinet-lights.md)|小役の入賞でリールの裏灯が変わるか（2010年ごろのART機・メダルレス機）の実機の測定|
|[lcd-motion-2010](research/lcd-motion-2010.md)|2010年前後のART機の液晶の切り替わり・カット・題・上乗せ・ための時間の計測|
|[show-timing](research/show-timing.md)|演出の時刻：告知ランプの点く時点、連続演出のカットと停止操作・側灯の合わせ方、ための長さの計測|
|[sound-m3-show](research/sound-m3-show.md)|2010年前後のART機の曲の速さ・切り替わり、ための無音、上乗せの音の大きさの計測|
|[sound-m2-music](research/sound-m2-music.md)|メダルレスのAT機の通常時とCZの曲の作り、曲と告知音の音量の差の計測、2号機との差|
|[sound-m1-m3-balance](research/sound-m1-m3-balance.md)|6号機のノーマル機と2010年前後のART機の、曲と操作音・告知の音量の差の計測、1・3号機との差|
|[cabinet-medalless](research/cabinet-medalless.md)|メダルレスのAT機の筐体・図柄・光・液晶の計測、2号機との差|
|[lettering](research/lettering.md)|メダルレスのAT機の文字（数字・題字・単位）の計測、2号機との差|
|[cabinet-normal](research/cabinet-normal.md)|6号機のノーマル機の筐体・図柄・光の計測、1号機との差|
|[cabinet-type](research/cabinet-type.md)|6号機のノーマル機の題字・見出し・札・数字の計測、1号機との差、書体の候補|
|[hall](research/hall.md)|遊技場の店内の明るさの比・寸法・照明の計測、3台の周りとの差|
|[medals](research/medals.md)|メダルの寸法、物理モデルの調査と計測|
|[counter](research/counter.md)|データカウンターの調査と実測|
|[sound](research/sound.md)、[素材](research/sound-assets.md)、[鳴る時点](research/sound-timing.md)、[パチンコ向けの候補と実機の型](research/pachinko-sound.md)|音の型、素材の出典と加工、時点の計測|
|[sound-machines](research/sound-machines.md)|実機の操作音・入賞音・回転音の計測、1〜3号機との差|
|[ui](research/ui.md)|画面UIの資料|
|[graphics-fidelity](research/graphics-fidelity.md)|映り込み・素材・光・印刷の細かさの計測、本作との差、高画質化の手法と負荷|
|[rendering](research/rendering.md)|実端末での描画の計測と、遅れの原因|
|[loading](research/loading.md)|起動の時間の内訳、シェーダー作成の計測、直し方の比較|
|[pwa](research/pwa.md)|公開先の応答、キャッシュ・更新・保存の調査と計測|

## 種類ごとの決まり

|置き場所|書くこと|更新のしかた|
|---|---|---|
|`specs/`|守ること、今の仕様、確かめ方、未検証の項目|コードと同じ変更の中で**上書き**する。日付つきの追記や経緯は書かない|
|`plans/`|目的、対象外、段階と完了条件、進み具合、途中で分かったこと、途中の決定|進めながら更新する。終わったら要点を `specs/` と `decisions/` に移して**削除**する|
|`decisions/`|覆すと影響の大きい決定1件と、その理由・却下した案|確定後は書き換えない。変えるときは新しい決定で置き換える|
|`research/`|出典、取得日、確度、権利、測定の方法と結果|新しい資料や測定を足す。古い値は、条件と日付が分かる形でだけ残す|

- 同じ事実は1か所にだけ書き、ほかからはリンクする。コードを読めば分かる値（寸法や確率の全表など）は、写さずにファイル名を示す。
- 作業の経過とテスト結果は PR かコミットに書く。終わった文書は消す（Git の履歴から取り出せる）。
- コードのコメントから参照するときは、節番号ではなく文書名と見出しで示す。
- ファイル名は英小文字とハイフンにする。新しい文書は、この索引（決定は [decisions](decisions/README.md)）からたどれるようにする。
- 値の確度は、**一次**（規則・公的資料・メーカー）、**二次**（記事・解析サイト）、**測定**（条件を併記）、**推定**（根拠を併記）、**設計**（本作で決めた値）、**仮値**（後で調整）、**未確認** で示す。

`test/docs.test.ts` が、切れたリンク、実在しないファイルへの言及、索引の漏れ、指示ファイルの長さ、決定の書式、手元の絶対パスの混入を調べる。文章の正しさは調べないので、仕様を変えたら読み直す。

## 計画の型

複数の段階や担当にまたがる作業だけに作る。ファイル名は作業の内容（例：`graphics-fidelity.md`）。ほかの会話に引き継いでも、その文書だけで再開できるように書く。

```markdown
# 題名

Issue：#番号　状態：計画中／進行中／保留

## 目的と対象外
## 前提（読む仕様、守る条件）
## 段階と完了条件
## 進み具合（済み・次・止まっている理由）
## 分かったことと途中の決定
```

## Issue の型

題名は結果で書く（例：「実端末で下皿の描画速度を測る」）。本文は、目的、今の状態、完了条件、関係する仕様へのリンクだけにし、詳しい手順は計画に置く。いくつかの作業をまとめる計画は親の Issue にし、個々の作業は sub-issue として付ける。親には全体の目的と完了条件だけを書く。種別は既存のラベル（`bug`・`enhancement`・`documentation`・`question`）を使う。
