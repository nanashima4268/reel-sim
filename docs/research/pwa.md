# PWA・キャッシュの調査と計測

2026-12-15 調査。調査の時点では、実機では何も確かめていない。選択は決定 [0010](../decisions/0010-offline-app.md)、今の姿は [offline](../specs/offline.md) と [ui](../specs/ui.md)。

## 公開先の応答（測定）

`curl` で https://reel-sim.pman.workers.dev を調べた。

|対象|結果|
|---|---|
|HTML・ハッシュ付き JS・画像・音・書体|すべて `public, max-age=0, must-revalidate`。ETag が一致すれば 304（`lcd/crew.webp` で確認）|
|存在しない URL（`/sw.js`、`/robots.txt`、消えた `/assets/*.js`）|200 で `index.html`|
|`Range` を付けた mp3|200 で全体。206 は返らない|
|圧縮|JS・HTML は zstd。mp3・webp・woff2 は無圧縮のまま|

`Range` に応えないのは [Cloudflare の既知の制限](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)。本作は音を `fetch` で丸ごと読んで復号するので影響しない。`<audio>` に変えるなら、サービスワーカーにも [Range の処理](https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video)が要る。

## 長期保存の指定（測定）

手元の Workers ランタイム（wrangler 4 系）で、存在しない `/assets/gone-999.js` への応答を比べた。採用した3行目の書き方は、Cloudflare のプレビューでも同じ結果だった（`tools/delivery-check.ts`）。

|`_headers` の書き方|見つからないときの設定|状態|`Cache-Control`|
|---|---|---|---|
|`/assets/*` に1年|`single-page-application`（今の設定）|200（HTML）|**1年・immutable**|
|`/assets/*` に1年|`404-page`・`none`|404|**1年・immutable**|
|実在するファイル名ごとに1年|`404-page`、404.html あり|404|`max-age=0, must-revalidate`|
|実在するファイル名ごとに1年|`404-page`、404.html なし|404|なし|

- 公開の直後は、新しい HTML を受け取ったブラウザの次の要求が古い版に届くことがある。公開前から開いている画面は、消えたファイルを求める（[Version skew](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/)）。`/assets/*` にまとめて1年を付けると、このときの誤った応答まで1年残る。
- 規則は100件まで、重なった規則の値は連結される（[Headers](https://developers.cloudflare.com/workers/static-assets/headers/)）。ファイル名ごとに書くなら、ビルドで生成する。今のハッシュ付きファイルは分割後も15件前後。

## 再取得の量（測定）

`main.ts` の文言を1文字だけ変えてビルドし直した。

|分け方|名前が変わった JS|再取得（gzip）|
|---|---|---|
|今|11個すべて|約1.1 MB|
|three・rapier・UI の依存を別にする|10個（自作の部分だけ）|約110 kB|

画面ごとのファイルが `index` を名前で参照するため、`index` が変わると全部変わる。rapier は gzip 762 kB で、ほぼ変わらない。

配布物は8.8 MB。転送時は約6.3 MB（JS・CSS・HTML は gzip、ほかはそのまま）で、うち曲3つが2.8 MB、それ以外が3.5 MB。

## サービスワーカー

- 道具：[vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) 2.0.0（2026-10-03、MIT）は Vite 8 に対応。中身は [Workbox](https://github.com/GoogleChrome/workbox) 7.4.1（MIT）。一覧に入る大きさは既定で2 MiB までで、超えると保存されない。rapier のファイルは2.05 MB で上限に近い。
- Workbox の事前保存は、ハッシュ付きのファイルを通常の `fetch` で、それ以外を `cache: 'reload'` で取る（7.4.1 のソースで確認）。したがって、1年保存された誤った 404 があると、新しい版の導入が失敗し続ける。
- 事前保存は変わったファイルだけを取り直す。
- 更新：`skipWaiting()` を無条件に呼ぶと、古い画面を新しい版が受け持ち、版が混ざる（[web.dev](https://web.dev/learn/pwa/update)）。画面が1つでも、再読み込みだけでは待機中の版に替わらない。Workbox は、画面から合図を送って切り替え、その後に読み直す[手順](https://developer.chrome.com/docs/workbox/handling-service-worker-updates)を示す。
- 画面の部品の読み込みに失敗すると、Vite は [`vite:preloadError`](https://vite.dev/guide/build#load-error-handling) を出す。読み直しは、繰り返さないよう1回に限る。
- 壊れたものを公開したときは、同じ URL に何もしないサービスワーカーを置いて戻す（[手順](https://developer.chrome.com/docs/workbox/remove-buggy-service-workers)）。今は `/sw.js` に HTML が返るので、ファイルを消すだけでは戻らない。

### 開いた直後の切り替え（測定）

待機中の版があるときにページを開き、`skipWaiting()` を頼んでから切り替わるまでを、素の Chrome for Testing（ビルド1255、headless、デバッガーなし）で測った。1回ごとに版を差し替えた。

|頼む時点|3秒以内に切り替わらなかった版|
|---|---|
|すぐ|12版のうち8版|
|`load` の直後|13版のうち7版|
|`load` の0.4秒後|16版のうち0版|
|`load` の0.6秒後（採用）|51版のうち0版|
|`load` の1.5秒後|15版のうち0版|

止まった場合も、20秒ほどで切り替わった。ページ自身のファイルへの応答が古い版に残っているためと推定。`waitUntil` の有無やほかの画面の有無では変わらなかった。Safari・Firefox では未測定。

## アプリとしての追加

|環境|追加のしかた|注意|
|---|---|---|
|Android・PC の Chrome|`beforeinstallprompt` を受け取り、自前のボタンから出せる|192・512 px のアイコン、`name`、`start_url`、`display` が要る（[条件](https://web.dev/articles/install-criteria)）。案内はクリック1回と30秒の閲覧の後|
|iPhone・iPad|共有メニューから（[手順](https://support.apple.com/ja-jp/guide/iphone/iphea86e5236/ios)）。ボタンは作れない|iOS 26 からは、どのサイトも標準でアプリとして開く（[WebKit](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)）|
|Mac の Safari|「ファイル」→「Dock に追加」|マニフェストがなくてもアプリになる（同上）。サイトのデータは Safari と共有しない（[Apple](https://support.apple.com/ja-jp/104996)）|

- iPhone には画面全体の Fullscreen API がない（MDN の互換データ）。ブラウザの枠を消すには、アプリとして追加する。
- マニフェストの `orientation` は Safari が対応しない（同上）。画面は縦横の両方に対応済みなので、固定しない。
- `id` を後から変えると別のアプリとして扱われる（[web.dev](https://web.dev/learn/pwa/update)）。
- 追加の画面に出す `screenshots` は、縦長と横長（`form_factor: wide`）を分ける（[web.dev](https://web.dev/articles/web-apps/richer-install-ui)）。

## 保存データ

- Safari は、7日間操作のないサイトの、スクリプトが書いた保存データを消す。ホーム画面のアプリは対象外で、保存領域も Safari とは別（[WebKit](https://webkit.org/tracking-prevention/)）。記録は自動では移らない。
- `navigator.storage.persist()` は、容量不足のときの削除から外すよう求める。WebKit は、ホーム画面のアプリかどうかなどを見て決める（[WebKit](https://webkit.org/blog/14403/updates-to-storage-policy/)）。必ず通るものではない。
- `main.ts` は保存の失敗を黙って捨てている。

## 消灯の防止

Screen Wake Lock は Safari 16.4 以降。ホーム画面のアプリでは iOS 18.4 から動く（[不具合の記録](https://webkit.org/b/254545)、MDN の互換データ）。画面を隠すと解除されるので、戻ったときに取り直す。

## 共有と検索

- プレビューの URL の応答には `x-robots-tag: noindex` が付く（2026-12-16、PR #34 のプレビューで測定）。本番には付かない。
- `robots.txt` を置かないと、本番でも Cloudflare が用意した文（コンテンツの使い方の説明だけで、指示は空）が 200 で返る（同日に測定）。

## 未確認

- Android のアプリと Mac の Safari での、追加と記録の移動（確かめる端末がない）。
