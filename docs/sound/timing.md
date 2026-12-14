# 音の鳴る時点の記録

測り方：`node tools/sound-timing.ts <名前> [--wait]`（開発サーバー 5196、`?soundlog=1`、種31・設定6、キーボードで BET → レバー → 左中右の停止を12ゲーム）。
ブラウザは Chrome for Testing 1255 を GPU 有効（`GPU=1`、`--use-angle=metal`）で動かした。GPU なし（SwiftShader）では描画が重く、入力の処理自体が最大1秒遅れて測れなかった。
数値は `performance.now()` の差。「基準の出来事」は直前の入力・リールの出来事（`in:` の印）。音の時刻は Web Audio に鳴らすよう指示した時刻で、スピーカーから出るまでの出力遅延（端末ごとに数十ms）は含まない。

## 変更前（2026-12-15、コミット 2d4de8b の音。1号機）

| 音 | 鳴った時点 | 実測（中央値） |
|---|---|---|
| bet | BET の操作 | 0 ms |
| lever | レバー（ウェイト中も即） | 0 ms |
| spinStart（112Hz のうなり） | リール始動 | 0 ms |
| stop0〜2 | **リールが止まった時**（押してから） | 押下から 133 / 23 / 40 ms（すべりの分だけ遅れる。最大 146 ms。2号機は最大 189 ms） |
| pay | 第3停止の後の精算 | 停止から 178 ms |

## SD1〜SD2 の後（2026-12-15）

wait=0（`out/sound/after-sd2.md`）

| 音 | 基準の出来事 | 回数 | 最小 ms | 中央 ms | 最大 ms |
|---|---|---|---|---|---|
| bet.medal | bet | 12 | 0 | 0 | 0 |
| lever | lever | 1 | 124 | 124 | 124 |
| lever | reelStart | 11 | -0 | -0 | -0 |
| motor | reelStart | 12 | 0 | 0 | 0 |
| pay | rest2 | 2 | 180 | 188 | 188 |
| press0 | press0 | 12 | 0 | 1 | 26 |
| press1 | press1 | 12 | 0 | 0 | 1 |
| press2 | press2 | 12 | 0 | 1 | 1 |
| rest0 | press0 | 12 | 29 | 145 | 148 |
| rest0 | rest0 | 12 | -0 | 0 | 1 |
| rest1 | press1 | 12 | 15 | 28 | 33 |
| rest1 | rest1 | 12 | -0 | 0 | 11 |
| rest2 | press2 | 12 | 9 | 18 | 70 |
| rest2 | rest2 | 12 | -0 | 1 | 12 |
| start | reelStart | 12 | 0 | 0 | 0 |
| stop0 | press0 | 12 | 0 | 1 | 26 |
| stop1 | press1 | 12 | 0 | 0 | 0 |
| stop2 | press2 | 12 | 0 | 0 | 1 |
| bet.credit | bet | 12 | 0 | 0 | 0 |
| lever | reelStart | 12 | -0 | -0 | -0 |
| motor | reelStart | 12 | 0 | 0 | 0 |
| pay | rest2 | 8 | 176 | 190 | 192 |
| press0 | press0 | 12 | 1 | 3 | 6 |
| press1 | press1 | 12 | 0 | 0 | 1 |
| press2 | press2 | 12 | 0 | 0 | 1 |
| rest0 | press0 | 12 | 38 | 75 | 183 |
| rest0 | rest0 | 12 | -0 | 0 | 2 |
| rest1 | press1 | 12 | 18 | 55 | 97 |
| rest1 | rest1 | 11 | -0 | 0 | 1 |
| rest2 | press2 | 12 | 6 | 46 | 189 |
| rest2 | rest2 | 11 | 0 | 1 | 4 |
| start | reelStart | 12 | 0 | 0 | 0 |
| stop0 | press0 | 12 | 1 | 3 | 6 |
| stop1 | press1 | 12 | 0 | 0 | 1 |
| stop2 | press2 | 12 | 0 | 0 | 1 |

（上は1号機と2号機を続けて並べた。前半が1号機、後半が2号機）

ウェイトあり（4.1秒、前のゲームの直後にレバー。`out/sound/after-sd2-wait.md`）

| 音 | 基準の出来事 | 回数 | 最小 ms | 中央 ms | 最大 ms |
|---|---|---|---|---|---|
| lever | lever | 4 | 0 | 1 | 1 |
| lever | reelStart | 1 | -0 | -0 | -0 |
| start | lever | 5 | 2 | 2158 | 2647 |
| start | reelStart | 5 | 0 | 0 | 0 |
| lever | lever | 5 | 0 | 0 | 3 |
| start | lever | 5 | 4 | 2166 | 2648 |
| start | reelStart | 5 | 0 | 0 | 0 |

読み取り：
- `stop`（電子音）と `press`（ボタンの手応え）は押してから 0〜6 ms（中央 0〜3 ms）。1号機の最初のゲームだけ、読み込み直後で処理が 26 ms 遅れた。
- `rest`（制動のカチッ）はリールが止まった時刻から 0〜12 ms。押してからはすべりの分だけ後（最大 189 ms、規則の190 ms 以内の停止と同じ）。
- `start` はリール始動と同時（0 ms）。ウェイト中にレバーを引くと `lever`（機械音）だけがすぐ鳴り、`start` はウェイト明けまで待つ（レバーから最大 2.6 秒）。
- `pay` は第3停止の後、精算の処理で 176〜192 ms 後に始まる（リールの最後の揺れが収まってから）。
