# 印刷素材・書体の台帳（2026-12-15）

- `public/panels/mine.webp` は、本作向けに OpenAI の画像生成で作成した鉱脈の背景。1536×512、cwebp -q 91。配色・箔・文字・配当表は `src/front/print.ts` で合成する。
- `public/panels/swallow-lower.webp`（1620×644）・`swallow-reel.webp`（1540×904）・`swallow-sign.webp`（1981×595）は、1号機のパネルの背景。2026-12-16 に gpt-6.2-sol へ依頼し、OpenAI の画像生成で作成（個別のモデル名は表示されなかった）。画風と題材の参照に渡したのは、同じく生成した本作の以前の背景だけ。cwebp -q 90。文字・配当・枠は `src/front/art-m1.ts` で合成する。
- 上の背景に、実在機の写真やロゴは使っていない。
- `src/front/symbols-m1.ts` が1号機7種（2026-12-16、gpt-6.2-sol に依頼した手書きの SVG）、`src/front/symbols.ts` が2号機7種と、3号機が仮に使う7種の原画。リールと配当表で共用し、文字もパスで描画する。
- 書体は [Google Fonts](https://github.com/google/fonts/tree/main/ofl) の各 ofl フォルダから取得。SIL OFL 1.1。下記の書体は配布元の著作権表示・許諾文を public/type/ の同名 .txt に同梱。使用版に予約名指定なし。

|フォルダ・出力名|原本|使用先|WOFF2 バイト|
|---|---|---|---:|
|delagothicone|DelaGothicOne-Regular.ttf|1号機の題字に添えるカタカナ・液晶|71884|
|shipporiminchob1|ShipporiMinchoB1-ExtraBold.ttf|紅玉坑道の題字|12436|
|bizudpgothic|BIZUDPGothic-Regular.ttf|UI・配当・カウンター|101128|
|barlowcondensed|BarlowCondensed-Bold.ttf|計器・カウンター・液晶|14016|
|shrikhand|Shrikhand-Regular.ttf（2026-12-17 取得）|1号機の題字・見出し・札・表示器の名前|10436|

各原本と OFL.txt を out/type/ にフォルダ名.ttf とフォルダ名.txt で置き、fonttools と brotli のある環境で `python3 tools/subset-fonts.py` を実行する。カウンターの数字は旧 ExtraBold Italic から共通の Bold に変更。旧3ファイルの全文字を新ファイルに含むことを fontTools の cmap で照合。カウンター専用の M PLUS Rounded 1c Black と BIZ UDPゴシック Bold は public/fonts/README.txt と tools/counter-fonts.py を参照。
