# 回胴模擬遊技台（reel-sim）

オリジナル機種だけを収録する、スロット／パチンコの規則準拠シミュレーター。公開中：https://reel-sim.pman.workers.dev実在機種の名称・図柄・演出・リール配列・スペックは使用しません。

- `src/engine` 抽選・リール制御・状態遷移（描画に依存しない）と規則チェック・型式試験の模擬
- `src/machines` 機種データ（1号機「ラッキースワロー」）
- `src/front` Three.js による3D筐体とリールの物理モデル
- `tools` 数値案の生成・検証スクリプト（`node tools/options.ts` など）

```sh
npm install
npm test          # エンジンのテスト
npx vite          # 試作を起動
```

メダルに金銭的価値はなく、換金・景品交換はできません。

## 公開（Cloudflare Workers）

静的配信のみ（Worker スクリプトなし）。`wrangler.jsonc` 参照。

- Workers Builds（GitHub 連携）：ビルドコマンド `npm run build`、デプロイコマンド `npx wrangler deploy`、本番ブランチ `main`
- アクセス集計：Cloudflare Web Analytics（Cookie なし）。公開用の beacon トークンは `.env.production` の `VITE_CF_BEACON_TOKEN`
- 手元から：`npm run deploy`（要 `wrangler login`）
