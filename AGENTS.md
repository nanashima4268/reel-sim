# reel-sim（回胴模擬遊技台）の作業指示

汎用のパチスロ（将来はパチンコ）シミュレーターと、その上で動く**オリジナルの台**を作る。
エンジンは現行規則（規則別表第5、技術上の規格解釈基準）に沿って抽選・リール制御・AT を再現し、フロントは Three.js の3D筐体で物理的に正確な動きを見せる。
main に入ると https://reel-sim.pman.workers.dev へ自動で公開される。リポジトリも公開なので、書いたものは誰でも読める。

## 必ず守ること

- **実在の台を再現しない。** 実在機種の名前・キャラクター・パネル絵・ロゴ・ランプの意匠・リール配列・演出・音楽・機種固有の数値は、名前を変えても使わない。特定のシリーズを連想させる見た目も避ける。実機は、各社に共通する作り（寸法感、部品、材質、演出の型、表示の慣習）を知る資料としてだけ使う。
- `docs/reference/`（未コミット）は手法の参考であり、そこに書かれた対象機種を作る指示ではない。コミットしない。
- 規則と解釈基準の数値（4.1秒ウェイト、190ms以内の停止、払い出し上限など）は一次資料で確認し、出典を記録する。
- 演出は出玉に影響させない。抽選（`Machine`）、AT（`AtController`）、演出（`Director`）は別々の乱数列を持つ。同じ種なら同じ結果・同じ演出になること（セッションは操作ログの再生で復元する）。
- 設定・内部当選・前兆の真偽・天井までの残りなど、遊技者に見えない情報を、画面・光・音のどれでも漏らさない。
- 既存の台の挙動を変えない。エンジンを触ったら、同じ種で停止位置と払い出しが一致することを確認する。
- 測定・資料記載・推定・仮値・未知を区別して書く。未確認の値に架空の精度を付けない。
- 秘密情報（トークン、メールアドレス、手元の絶対パス）を、コード・コミット・Issue・PR・外部サービスに出さない。コミットは noreply の作者で行う。
- 外部素材（画像・音・曲・書体）は、権利状態と出典を記録したものだけを使う。ダウンロードはユーザーの許可を1件ずつ取る。

## 触る前に読む文書

仕様書の冒頭に、その分野で守ることを書いてある。該当する行の仕様を先に読む。

|触るもの|読む仕様|
|---|---|
|`src/engine/`（抽選・制御・AT・設定推測・保存）、`test/engine.test.ts`|[engine](docs/specs/engine.md)、[machines](docs/specs/machines.md)|
|`src/machines/`|[machines](docs/specs/machines.md)、[engine](docs/specs/engine.md)|
|`src/engine/pachi/`、`src/machines/p1*.ts`、`src/front/pachi/`、`tools/pachi*.ts`|[pachinko](docs/specs/pachinko.md)（店は [cabinet](docs/specs/cabinet.md) も）|
|`src/engine/show.ts`、`src/front/lcd/`、`M2_SHOW`|[presentation](docs/specs/presentation.md)|
|`src/engine/show-m3.ts`、`src/machines/m3-show.ts`、`src/front/fox-lcd.ts`・`fox-screen.ts`・`fox-depth.ts`・`fox-bits.ts`・`fox-wood.ts`・`fox-fair.ts`|[presentation-m3](docs/specs/presentation-m3.md)|
|`src/front/audio.ts`・`mixer.ts`・`pachi/sound.ts`・`pachi/ball-sound.ts`・`sound-bank.ts`・`medal-sound.ts`・`lender-sound.ts`、`public/sounds/`|[sound](docs/specs/sound.md)|
|`src/front/` の `cabinet`・`door`・`fittings`・`scene`・`print`・`symbols`・`skin`・`art*`・`cabinet-lights`・`hall*`・`lender-*`・`neighbours`・`view-control`・`pace`|[cabinet](docs/specs/cabinet.md)|
|`src/front/` の `hopper`・`medals`・`mint`・`medal-balance`|[medals](docs/specs/medals.md)|
|`src/front/counter*.ts`|[counter](docs/specs/counter.md)|
|`src/ui/`、`src/front/console.css`、`index.html`|[ui](docs/specs/ui.md)|
|`src/pwa/`、`vite.config.ts`|[offline](docs/specs/offline.md)|
|`src/pwa/loading.ts`、`src/front/` の `boot`・`timing`・`shaders`・`craft*`、`index.html` の読み込み画面、起動時に読むファイルや描く部品を足すとき|[loading](docs/specs/loading.md)|
|`src/front/slot.ts`|つなぐ先の分野の仕様すべて|
|`docs/`、この文書|[docs/README](docs/README.md)|

過去の決定を覆す前に [docs/decisions](docs/decisions/README.md) を確認し、ユーザーに聞く。

## 進め方

1. 該当する仕様と、関係する Issue・`docs/plans/` の計画を読む。
2. 変える対象をファイル・部品・状態の単位で特定し、根拠を確かめてから、小さな単位で変える。
3. 下の検査を通す。既存の検査が悪化したら、原因を調べるか変更を戻す。同じ問題で3回改善しなければ方法を見直す。
4. 見た目の変更は、`node tools/shot.ts <名前> --base <変更前のコミット>` で、同じ視点・同じ種の画面写真を変更前後で撮って実際に見比べる（数秒。視点・操作・台の指定はファイルの冒頭）。確認のたびに専用のスクリプトを書かず、足りない機能は `shot.ts` に足す。
5. 仕様が変わったら、**同じ変更の中で** `docs/specs/` を今の姿に書き換える。

```sh
npx vitest run --changed # 作業中：変更に関係する検査だけ（文書の検査は含まない）
npm run typecheck        # 型検査
npm test                 # Vitest（文書の検査を含む）
npm run build            # 本番ビルド
node tools/validate.ts   # 1号機の型式試験の模擬（エンジン・1号機の数値を変えたとき）
node tools/m2.ts         # 2号機（同上）
node tools/m3.ts F -c    # 3号機（同上）
node tools/pachi-test.ts # パチンコ1号機（同上）。釘は tools/pachi.ts check・vary
```

ブラウザを使うツールは、開発サーバーとブラウザを自分で用意し、GPU で描く（`tools/browser.ts`）。`PORT`・`CHROME`・`SOFT=1`（ソフトウェア描画）は、変えたいときだけ指定する。開発サーバーを手で起動するときは空いているポートを使い、自分が起動したプロセスだけを止める。

## コードの決まり

- `src/engine/` は DOM に依存しない純粋な TypeScript にする。
- `tools/` と、そこから読む `.ts` は Node が直接実行する。消せる構文だけを使う（enum、parameter property は使わない）。`.tsx` は `src/ui/` の中だけ。
- 生成物（`out/`、`dist/`）はコミットしない。
- コメントは英語、文書・コミット・Issue・PR は日本語で書く。

## 取り込みと記録

- 複数ファイル・見た目・仕様に関わる変更はブランチと PR にする。誤字や文書だけの小さな修正は main へ直接入れてよい。main への取り込みはユーザーの指示を受けてから行う。
- 作業の経過（変更点、実行したコマンドと結果、確認した URL と画面写真の有無、仮の値、未検証の項目、次にやること）は **PR の本文かコミットの本文**に書く。`docs/` に作業日誌を足さない。
- 残作業は GitHub Issues で管理する。作業中に見つけた不具合と未検証の項目は、重複を確かめてから自分で起票してよい。新機能や方針の変更は、起票の前にユーザーに確認する。
- 何段階もかかる作業は、Issue から `docs/plans/` の計画へリンクする（書き方は [docs/README](docs/README.md)）。
- 実行していないテスト、見ていない画面、測っていない数値を、成功として報告しない。検証できない項目は「未検証」と書く。
