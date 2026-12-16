# 紅玉坑道の演出書体調査（2026-12-15）

採用した書体は決定 [0020](../decisions/0020-m2-lettering.md)、実機の文字の比率は [lettering](lettering.md)。

選定対象はブラウザで配信するフォント本体。一般のWebフォントのほか、作者配布のTTF・OTF、セグメント、毛筆、遊技機利用を明記した商用製品を確認した。以下の用途は字形からの提案で、実機の採用書体を推定したものではない。追加ダウンロードなし。

## 優先候補

|画面|第1候補|比較したい点|
|---|---|---|
|掘削・共鳴のカットイン|Reggae One|鋭い払いと角、金縁を付けても「掘」「鳴」の内側が残るか|
|突破・継続・完走|Yuji Boku|毛筆の勢い。太い縁でかすれが消える場合は静止中の決め文字に絞る|
|上乗せの +100G|Bungee|幅のある数字と欧字。斜めの帯に載せ、+ と G の上下位置、0 と 8 の判別を確認|
|押し順 1・2・3|Oxanium 800|角の切れた数字。消灯と点灯で 1 の横幅、3 の開口を比較|
|常時の小さい残数|現行の Barlow Condensed Bold|3桁で幅が変わらず、ナビを隠さないことを優先|

候補の見本を作る場合は配布物のバージョンを固定し、実際の使用文字と記号を照合。1280幅の原寸、筐体に貼った390px幅、発光ピークと消灯後を同じ条件で比べる。字形の傾斜、縁、反射、厚みは描画時に加え、フォントファイルの加工と切り分ける。

## 自己ホストの候補と一次資料

[OFL FAQ](https://openfontlicense.org/ofl-faq/) と [Webフォントの予約名](https://openfontlicense.org/webfonts-and-reserved-font-names/) を参照。OFL 1.1 はソフトと併せた再配布が可能。著作権・許諾文を同梱し、フォント単体を販売しない。文字を抜き出した派生版は予約名に注意。下記のリンクは当日確認した許諾文または作者ページ。別版を取得する場合はその同梱文を再確認する。

|分類|候補・根拠|選定メモ|
|---|---|---|
|筆文字|[Yuji Boku](https://raw.githubusercontent.com/google/fonts/main/ofl/yujiboku/OFL.txt)・[Yuji Mai](https://raw.githubusercontent.com/google/fonts/main/ofl/yujimai/OFL.txt)・[Yuji Syuku](https://raw.githubusercontent.com/google/fonts/main/ofl/yujisyuku/OFL.txt)|[作者のプロジェクト](https://github.com/Kinutafontfactory/Yuji)。力強い筆致、崩し、整った字形を同じ語で比較|
|見出し|[Reggae One](https://raw.githubusercontent.com/google/fonts/main/ofl/reggaeone/OFL.txt)・[RocknRoll One](https://raw.githubusercontent.com/google/fonts/main/ofl/rocknrollone/OFL.txt)・[Dela Gothic One](https://github.com/syakuzen/DelaGothic)|払い、丸み、極太の対照。Dela は現行の基準|
|明朝・金属|[Kaisei Tokumin](https://raw.githubusercontent.com/google/fonts/main/ofl/kaiseitokumin/OFL.txt)・[装甲明朝](https://flopdesign.booth.pm/items/1028555)|坑道の銘板や刻印。装甲明朝は作者がOFLと明記。配布物の予約名は未確認|
|漫画・擬音|[Potta One](https://raw.githubusercontent.com/google/fonts/main/ofl/pottaone/OFL.txt)・[Yusei Magic](https://raw.githubusercontent.com/google/fonts/main/ofl/yuseimagic/OFL.txt)|人物カットインの短いせりふ。小さい数字には使わない|
|角張った英数|[Bungee](https://raw.githubusercontent.com/google/fonts/main/ofl/bungee/OFL.txt)・[Oxanium](https://raw.githubusercontent.com/google/fonts/main/ofl/oxanium/OFL.txt)・[Black Ops One](https://raw.githubusercontent.com/google/fonts/main/ofl/blackopsone/OFL.txt)|上乗せとナビ。ステンシルの切れ目は縁の太さに注意|
|独立配布の極太英数|[Ikalab Gokubuto](https://booth.pm/ja/items/9280677)|作者がTTF・OTFとOFLを明記。ボーナス向けの丸い英字。配布物の予約名は未確認|
|斜体・機械調英数|[Racing Sans One](https://raw.githubusercontent.com/google/fonts/main/ofl/racingsansone/OFL.txt)・[Russo One](https://raw.githubusercontent.com/google/fonts/main/ofl/russoone/OFL.txt)・[Orbitron](https://raw.githubusercontent.com/google/fonts/main/ofl/orbitron/OFL.txt)|各許諾に予約名あり。原版使用か、派生版で改名を検討|
|計器|[DSEG](https://raw.githubusercontent.com/keshikan/DSEG/master/DSEG-LICENSE.txt)・[DotGothic16](https://raw.githubusercontent.com/google/fonts/main/ofl/dotgothic16/OFL.txt)|7・14セグやドット。DSEGは予約名あり。DotGothic16は今回のGoogle Fonts版許諾冒頭に予約名指定なし|

## フォント本体の配信と固定画像の扱いを分けるもの

- [玉ねぎ楷書「激」無料版](https://booth.pm/ja/items/2929647)（玉点堂、ver.7.00、2026-12-16 に配布ページの本文を確認）は、極太の毛筆楷書。JIS第一水準の漢字を収録。商用、加工・変形、画像化、ゲーム内のフォントとしての使用は可。フォント単体の再配布・譲渡は禁止。公開リポジトリと配信先にフォントファイルを置くと単体で取り出せるため、使う題字だけを輪郭の画像にして入れる方法が条件に合う。2026-12-16 にユーザーが入手し、同梱の readme.txt で「一部の文字を使用する限り（フォントとして再利用できない範囲）」の画像化・商用・加工が可、フォント単体の再配布・譲渡は不可と確認した。**ttf はコミットしない。**
- [昭和書体](https://www.koueisha.ecnet.jp/shiyoukyodaku.html) はパチンコ・パチスロ利用を明記。タイトル等の固定画像と、組み込み・フォント代替機能で扱いが違う。後者は別契約。
- [白舟書体](https://www.hakusyu.com/licensing.htm) は変換後もフォント組み込みに別契約が必要。全文字を画像化する方法も別契約の対象。公開ディレクトリへの配置は見送る。
- [IZUMOJI 宇竜など](https://izumoji.robse.jp/license) は組版画像とフォントファイルで条件が異なる。Web配信とアプリ組み込みは要相談。
- [藍原勘亭流](https://booth.pm/ja/items/4532159) は販売ページが[作者規約](https://faraway.work/font_kantei.html)の確認を要求。今回、自己ホスト許諾は確定できず保留。
