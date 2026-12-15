# 回胴模擬遊技台（reel-sim）

オリジナル機種だけを収録する、スロット／パチンコの規則準拠シミュレーター。公開中：https://reel-sim.pman.workers.dev

実在機種の名称・図柄・演出・リール配列・スペックは使用しません。メダルに金銭的価値はなく、換金・景品交換はできません。

|機種|型|
|---|---|
|[1号機「ラッキースワロー」](https://reel-sim.pman.workers.dev/?m=m1)|ノーマル|
|[2号機「紅玉坑道」](https://reel-sim.pman.workers.dev/?m=m2)|メダルレスAT|
|[3号機「狐宵祭」](https://reel-sim.pman.workers.dev/?m=m3)（製作中、絵と音は仮）|ボーナス＋ART（過去の規則）|

## 動かす

Node.js 24 以上が要ります。

```sh
npm ci
npm run dev       # 開発サーバー
npm test          # テスト（文書の検査を含む）
npm run typecheck
npm run build
```

URL の引数：`?m=`（機種）、`seed=`（種）、`set=`（設定 1〜6）、`wait=`（ゲームの間隔の秒数、0〜4.1）。

## 中身

- `src/engine`：抽選・リール制御・状態遷移、規則チェック、型式試験の模擬（描画に依存しない）
- `src/machines`：機種の数値
- `src/front`：Three.js の3D筐体、リールの物理、液晶、音
- `src/ui`：台の外側の画面（React）
- `tools`：数値の生成・検証・撮影（Node で直接実行）
- `docs`：仕様・決定・調査の記録。[索引](docs/README.md)

AI エージェントへの作業指示は [AGENTS.md](AGENTS.md) にあります。

## 公開（Cloudflare Workers）

静的配信のみで、Worker のスクリプトはありません（`wrangler.jsonc`）。

- `main` に入ると、Workers Builds が `npm run build` と `npx wrangler deploy` を実行して公開します。手元からは `npm run deploy`（要 `wrangler login`）。
- `main` 以外のブランチは、Workers Builds が `wrangler preview` でプレビューを作り、PR に URL を書き込みます。
- 入口は `/` だけで、存在しないパスには 404 を返します。
- ハッシュ付きのファイルだけをブラウザに1年保存させ、ほかは毎回確かめさせます（`vite.config.ts` が `_headers` を作ります）。`/assets/*` とまとめて指定しないでください。理由は[調査](docs/research/pwa.md)にあります。
- 公開の確認は `node tools/delivery-check.ts https://reel-sim.pman.workers.dev`。手元では `npm run build` の後に `npx wrangler dev` を起動し、URL なしで実行します。
- アクセス集計は Cloudflare Web Analytics（Cookie なし）。公開用の beacon トークンは `.env.production` の `VITE_CF_BEACON_TOKEN`。

## ライセンス

コードは [MIT](LICENSE)。書体・音・ライブラリなどの出典とライセンスは `public/` の各フォルダと、[素材](docs/research/sound-assets.md)・[書体](docs/research/print-assets.md)の台帳にあります。
