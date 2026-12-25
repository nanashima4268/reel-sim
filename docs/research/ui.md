# 画面UIの資料

2026-12-15 調査。閲覧のみ。画面デザイン・名称・ロゴは使わない。

## 指針

|資料|使ったこと|
|---|---|
|[Apple HIG：Designing for games](https://developer.apple.com/design/human-interface-guidelines/designing-for-games)・[Layout](https://developer.apple.com/design/human-interface-guidelines/layout)|画面は全部使う。縦横の違いは端末の種類ではなく、使える広さで分ける。押す所は44 pt|
|[Apple HIG：Settings](https://developer.apple.com/design/human-interface-guidelines/settings)・[Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)|設定は減らす。その場で変えるものは設定画面に入れない。主な作業の補助は、画面を占有しない形で横に置く。シートを重ねない|
|[Android：Canonical layouts](https://developer.android.com/develop/adaptive-apps/guides/canonical-layouts)|広い画面は主と補助を横に並べ、狭い画面は重ねるか切り替える|
|[NN/g：Bottom sheets](https://www.nngroup.com/articles/bottom-sheet/)|シートは短い用事向け。長い中身には使わない。閉じるボタンを置き、「戻る」でも閉じる|
|[NN/g：Modal & nonmodal dialogs](https://www.nngroup.com/articles/modal-nonmodal-dialog/)|割り込みは大事な確認だけ。中身を見比べたいときに背景を塞がない|
|[NN/g：Hamburger menus](https://www.nngroup.com/articles/hamburger-menus/)|隠した行き先は見つけにくく、PCで特に悪い|
|[NN/g：Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/)|よく使うものだけを最初に出し、残りへの行き方をはっきりさせる|
|[York大：FPSの表示の比較実験](https://www.yorku.ca/mack/ec2018.html)|情報の種類により、画面の上に出すのが良いものと、物の側に出すのが良いものがある|
|[ArcGIS の解説](https://enterprise.arcgis.com/en/portal/10.6/use/author-effective-dashboards.htm)（Stephen Few の要約。検索結果の要約だけで、本文は未読）|比べる基準を一緒に出す。色は差を見せるためだけに使う|
|[WCAG 2.2 Target Size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)（検索結果の要約）|最低24 px、できれば44 px|
|[W3C APG Dialog (Modal)](https://www.w3.org/WAI/ARIA/apg/patterns/dialogmodal/)、[Toyota CDS の modal 解説](https://dx-playbook.toyota-europe.com/cds/components/modal-pages/accessibility/)|支援技術：素の `<dialog>`＋`showModal()` でフォーカスの閉じ込め・背景の不活性・戻りが得られる。名前は `aria-labelledby` で付ける|
|[Xbox Accessibility Guidelines 112・114](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/114)、[Apple HIG Settings](https://developer.apple.com/design/human-interface-guidelines/settings)|ゲームの設定UIの共通の作り：階層で分ける、同じ部品は同じ順序と位置、既定値は多数に最適、OSにある設定を重複させない|
|App Store の設定推測カウンター系アプリの掲載ページ（[例1](https://apps.apple.com/jp/app/id1084627356)、[例2](https://apps.apple.com/jp/app/%E8%A8%AD%E5%AE%9A%E5%88%A4%E5%88%A5%E3%82%AB%E3%82%A6%E3%83%B3%E3%82%BF%E3%83%BC-for%E3%83%91%E3%83%81%E3%82%B9%E3%83%AD/id1026993018)）|閲覧のみ。共通する作り：回数入力→設定ごとの出現率と推測の一覧、項目の表示・非表示。画面デザイン・名称・ロゴは使わない|

## 読み込み画面

2026-12-25 調査。閲覧のみ。

|資料|使ったこと|
|---|---|
|[Apple HIG：Loading](https://developer.apple.com/design/human-interface-guidelines/loading)|すぐ何かを出す。待つ間にほかのことをできるようにする。ゲームでは、絵柄に合わせた専用の読み込み画面にする|
|[Apple HIG：Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators)|量の分かる棒にする。いつも同じ場所に置く。止まって見せない|
|[Apple HIG：Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding)|読ませるより、触って覚えさせる。短く、飛ばせるようにする。後から見つかる場所にも置く。注意書きは流れを切らない形で入れる|
|[NN/g：Progress indicators](https://www.nngroup.com/articles/progress-indicators/)|10秒を超える待ちは割合の分かる棒にする。待つ間の遊びで進み具合を隠さない|
|[NN/g：Visual hierarchy](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/)|大きいものは2つまで、文字の大きさは3種類まで。別の用事は余白か囲みで分ける|
|[NN/g：Mobile-app onboarding](https://www.nngroup.com/articles/mobile-app-onboarding/)|始める前の関門にしない。頼むときは理由を書き、飛ばす操作を置く|

## 部品の比較（導入前の見積もり）

採用の決定は [0006](../decisions/0006-react-ui.md)。配布サイズは導入前の推定で、実際の増加は最初の組み込みで +120 kB（gzip）だった。

|観点|(a) React＋shadcn/ui|(b) Basecoat（Tailwind v4、素のHTML）|(c1) Web Awesome（Web Components）|(c2) Zag.js＋自前のCSS|
|---|---|---|---|---|
|調整のしやすさ|◎ 部品の元コードを手元に写して直す。トークンはCSS変数|◎ shadcn と同じ変数名。部品はCSSのクラス、手元で上書き。元コードを写して直すこともできる|○ CSS変数と `::part`。Shadow DOM の中は直せない|○ 見た目は全部自前。挙動だけ借りる|
|配布サイズ（gzip、推定※）|+60〜80 kB（React 19＋部品）|+10〜25 kB（CSS は使った分だけ。JSはタブ等の数kB）|+40〜70 kB（使う部品ごとに読み込み）|+5〜15 kB（部品ごとの状態機械）|
|Three.js の描画ループとの共存|△ 毎Gの状態を React に渡す橋が要る。再描画の範囲の管理が要る|◎ DOMを直接書く今のやり方のまま。毎フレームのDOM書き込みなし|○ 同上。部品の初期化が遅延読み込み|◎ 同上|
|スマホ操作|◎ Drawer（指で引く）|○ シート・ドロワーは素の `<dialog>`。指で引く操作はない|○ drawer あり|○ 自前|
|支援技術|◎ Radix／Base UI の実装|○ 素の `<dialog>`・`<details>`・ネイティブ部品が中心。タブは JS で ARIA を付ける|◎ 部品ごとに ARIA 実装|◎ APG に沿った状態機械|
|保守|△ 依存が多い（React、部品ライブラリ、Tailwind、クラス結合関数）。main.ts の画面部分を書き換え|○ 依存は basecoat-css と Tailwind の2つ。1人の作者のプロジェクト|○ 依存1つ。大きい|△ 自前の量が多い|
|ライセンス|MIT|MIT（Tailwind も MIT）|MIT（無料の中核のみ）|MIT|
|Workers の静的配信|◎ 全部まとめて同梱|◎|◎（CDN でなく同梱にする）|◎|
|消せる構文だけの TS（Node で直接実行）|△ JSX は Node で直接実行できない（`tools/` で読まないなら可）|◎ そのまま|◎|◎|
|他スレッドとの衝突|大：`index.html` の画面部分を React の描画に置き換える|小：新しいファイルにHTML断片と処理を分けられる|小|小|
