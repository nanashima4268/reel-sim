# C7 印刷素材・書体台帳（2026-12-15）

- public/panels/flight.webp と mine.webp は本作向けに OpenAI の画像生成で作成した空と鉱脈の背景。1536×512、cwebp -q 91。実在機の写真やロゴを転用していない。配色・箔・文字・配当表は src/front/print.ts で合成する。
- src/front/symbols.ts が1号機7種・2号機6種の原画。手描きのSVGパスをリールと配当表で共用。文字もパスで描画する。
- 書体は [Google Fonts](https://github.com/google/fonts/tree/main/ofl) の各 ofl フォルダから取得。SIL OFL 1.1。下記4書体は配布元の著作権表示・許諾文を public/type/ の同名 .txt に同梱。使用版に予約名指定なし。

|フォルダ・出力名|原本|使用先|WOFF2 バイト|
|---|---|---|---:|
|delagothicone|DelaGothicOne-Regular.ttf|飛翔の題字・液晶|71884|
|shipporiminchob1|ShipporiMinchoB1-ExtraBold.ttf|紅玉坑道の題字|12436|
|bizudpgothic|BIZUDPGothic-Regular.ttf|UI・配当・カウンター|101128|
|barlowcondensed|BarlowCondensed-Bold.ttf|計器・カウンター・液晶|14016|

各原本と OFL.txt を out/type/ にフォルダ名.ttf とフォルダ名.txt で置き、fonttools と brotli のある環境で `python3 tools/subset-fonts.py` を実行する。カウンターの数字は旧 ExtraBold Italic から共通の Bold に変更。旧3ファイルの全文字を新ファイルに含むことを fontTools の cmap で照合。カウンター専用の M PLUS Rounded 1c Black と BIZ UDPゴシック Bold は public/fonts/README.txt と tools/counter-fonts.py を参照。
