# 印刷素材・書体の台帳（2026-12-15）

- `public/panels/ruby-lower.webp`（1962×790）・`ruby-sign.webp`（2160×570）は、2号機の下パネルと題字の板の背景。2026-12-17 に gpt-6.3-astra へ依頼し、内蔵の画像生成で作成（個別のモデル名は表示されなかった）。参照に渡したのは、同じく生成した本作の以前の背景と `public/lcd/crew.webp` だけ。cwebp -q 90。題字・配当・注意書きは `src/front/art-m2.ts` で合成する。
- `public/panels/swallow-lower.webp`（1620×644）・`swallow-reel.webp`（1540×904）・`swallow-sign.webp`（1981×595）は、1号機のパネルの背景。2026-12-16 に gpt-6.2-sol へ依頼し、OpenAI の画像生成で作成（個別のモデル名は表示されなかった）。画風と題材の参照に渡したのは、同じく生成した本作の以前の背景だけ。cwebp -q 90。文字・配当・枠は `src/front/art-m1.ts` で合成する。
- `public/panels/fox-lower.webp`・`fox-reel.webp`・`fox-bay.webp`・`fox-mask.webp` は、3号機の下パネル・リールの面・液晶の両脇・狐面の板の絵。2026-12-17 に gpt-6.3-astra へ依頼し、内蔵の画像生成で作成（個別のモデル名は表示されなかった）。下パネルは参照画像なし、ほかはその下パネルだけを参照に渡した。狐面の板は、生成した正面の面を左右対称にそろえ、明るさから光の通しやすさ（透明度）を計算して合成した。題字・配当・札・窓は `src/front/art-m3.ts` で合成する。
- `public/lcd/mine-rock.webp`（768×768）は、2号機のAT中の洞窟の岩肌。2026-12-23 に gpt-6.3-astra へ依頼し、内蔵の画像生成で作成（参照画像なし）。上下左右に継ぎ目なく並ぶ。1024×1024 から縮め、cwebp -q 76。
- `public/panels/hall-view-1.webp`・`hall-view-2.webp`・`hall-view-3.webp`（800×480）は、データカウンターの液晶の背景。2026-12-24 に gpt-6.3-astra へ依頼し、内蔵の画像生成で作成（参照画像なし。個別のモデル名は表示されなかった）。5:3 に切り抜いた 1600×960 から縮め、cwebp -q 88。
- `public/lcd/fox-street.webp`（1120×840）は3号機の液晶の、立体が使えない時の背景。作り方は上の3号機の絵と同じ。同時に作った `fox-forest.webp`・`fox-stage.webp` は、立体に替えた 2026-12-23 に外した（下の部品の参照には使った）。
- `public/lcd/fox-mask-white.webp`・`fox-mask-black.webp`（624×900）は3号機の面。立体の表面に貼るため、2026-12-23 に以前の自作の面（高さ300）を参照に渡して gpt-6.3-astra へ依頼し、陰影のない平らな塗りで描き起こした（内蔵の画像生成。832×1200 から縮小、cwebp -q 84）。
- `public/lcd/fox-wood-far.webp`・`fox-wood-mid.webp`・`fox-wood-near.webp`（1120×840）・`fox-path.webp`（768×768）・`fox-bark.webp`（384×768）は、3号機の面合わせの遠景・木立・額縁・石畳・木の皮。2026-12-23 に `fox-forest.webp` を参照に渡して同じ方法で作成。
- `public/lcd/fox-fair.webp`（屋台の布・棚・庇、1024×1024）・`fox-sky.webp`（1024×512）・`fox-torii.webp`（768×768）・`fox-frame.webp`（1120×840）・`fox-back.webp`（960×640）・`fox-floor.webp`（512×512）・`fox-wood-parts.webp`（紅葉の枝・石灯籠・下草、1024×1024）は、3号機の夜店・舞台・森を立体に組む部品。2026-12-23 に `fox-street.webp`・`fox-stage.webp`・`fox-forest.webp`・`fox-wood-near.webp` を参照に渡して gpt-6.3-astra へ依頼し、内蔵の画像生成で13枚を作成。縮めて詰め合わせ、cwebp -q 82。
- `public/lcd/fox-dancer-white.webp`・`fox-dancer-black.webp`（高さ520）は、3号機の対決の舞い手。2026-12-17 に gpt-6.3-astra へ依頼し、内蔵の画像生成で緑の背景に描かせた。緑を抜いて透明にし、縁の緑を消してから縮めた（WebP 品質86）。
- `public/lcd/aurora-far.webp`（1536×222。生成した遠景から山だけを切り抜き、空を透明にした）・`aurora-ice.webp`（512×512、上下左右がつながる）は、パチンコ1号機の液晶の遠景と流氷の表面。2026-12-25 に gpt-6.3-astra へ依頼し、内蔵の画像生成で作成。色と雰囲気の参照は、同じく生成した本作の `design/aurora/lcd-normal.webp` だけ。WebP 品質88・84。空・極光・海・船・流氷の形・図柄・場所の題字は描画コードで作る。
- `public/lcd/aurora-captain-0`〜`-3.webp`（高さ596）は、パチンコ1号機の液晶に出る船長の4つの姿。生成した本作の `design/aurora/lcd-cutin.webp` を見本に、gpt-6.3-astra の内蔵の画像生成で描いた透過の絵の、上から約7割を使う。渡したのは本作の絵だけ。2026-12-26。WebP 品質82。
- `public/lcd/aurora-ship-0.webp`〜`aurora-ship-3.webp`・`aurora-parts.webp`（2048×1024）は、パチンコ1号機の液晶の船と、図柄の飾り。`tools/blender/lcd_ship.py`・`lcd_parts.py` の自作の形と材質を Blender（Cycles）で撮ったもので、外部の素材は使っていない。2026-12-25。
- 先読みの絵（2026-12-26、決定 [0045](../decisions/0045-aurora-omens.md)）。渡したのは本作の絵だけで、外部の素材は使っていない。
  - `public/lcd/aurora-engineer-0`〜`-2.webp`・`aurora-captain-call.webp`：gpt-6.3-astra の内蔵の画像生成で描いた透過の絵（原画は `tools/blender/art/source/omen-*.webp`）。
  - `aurora-words.webp`：gpt-6.3-astra の内蔵の画像生成で描いた白黒の字から輪郭を起こし（`omen-letters.json`）、立体にして Blender で撮った。
  - `aurora-lamps`・`-telegraph`・`-engine`・`-bow`・`-light`・`-ship-4.webp`：`tools/blender/` の自作の形・材質・印刷を Blender で撮った。
- `public/photo/p1-*/` は、パチンコ1号機の台と店を `tools/blender/` の自作の形・材質・印刷で組み、Blender（Cycles）で撮った絵。外部の素材・実機の写真は使っていない。使った絵は次の3つで、どれも gpt-6.3-astra の内蔵の画像生成で作り、渡したのは本作の絵だけ。
  - 題字の形：`tools/blender/art/source/title-a.png`（2026-12-25、3案からユーザーが選んだ）から輪郭を起こした。
  - 盤面の氷と極光：`board-cg.webp`（2026-12-26。前日に描かせた同じ構図の絵を、細かいCGに描き直し、6区画に分けて2倍にした）。文字・羅針盤・枠は `board_print.py` で描く。
  - 読み込み画面の背景 `public/panels/aurora-ice.webp`（800×852）は、この盤面の絵を縮め、下を地の色へ溶かしたもの。
  - 盤面の人物：`captain-stand.webp`・`icepilot.webp`・`engineer-laugh.webp`（2026-12-26）。決定0044の3人。
- 上の背景に、実在機の写真やロゴは使っていない。
- `src/front/symbols-m1.ts` が1号機7種（2026-12-16、gpt-6.2-sol に依頼した手書きの SVG）、`src/front/symbols-m2.ts` が2号機7種（2026-12-17、gpt-6.3-astra に依頼した手書きの SVG）、`src/front/symbols-m3.ts` が3号機7種（2026-12-17、gpt-6.3-astra に依頼した手書きの SVG）の原画。リールと配当表で共用し、文字もパスで描画する。
- 書体は [Google Fonts](https://github.com/google/fonts/tree/main/ofl) の各 ofl フォルダから取得。SIL OFL 1.1。下記の書体は配布元の著作権表示・許諾文を public/type/ の同名 .txt に同梱。使用版に予約名指定なし。

|フォルダ・出力名|原本|使用先|WOFF2 バイト|
|---|---|---|---:|
|delagothicone|DelaGothicOne-Regular.ttf|1号機の題字に添えるカタカナ|71884|
|shipporiminchob1|ShipporiMinchoB1-ExtraBold.ttf|紅玉坑道の機種名|13820|
|reggaeone|ReggaeOne-Regular.ttf|2号機の液晶（ユーザーの許可 2026-12-17）|33500|
|bizudpgothic|BIZUDPGothic-Regular.ttf|UI・配当・カウンター|117240|
|barlowcondensed|BarlowCondensed-Bold.ttf|計器・カウンター・押しボタン|14016|
|shrikhand|Shrikhand-Regular.ttf（2026-12-17 取得）|1号機の題字・見出し・札・表示器の名前|10436|
|yujiboku|YujiBoku-Regular.ttf（2026-12-17 取得）|3号機の題字と液晶の名前|42632|
|pottaone|PottaOne-Regular.ttf（2026-12-17 取得）|3号機の札・告知の窓・組み合わせの帯・液晶の数字|26532|

各原本と OFL.txt を out/type/ にフォルダ名.ttf とフォルダ名.txt で置き、fonttools と brotli のある環境で `python3 tools/subset-fonts.py` を実行する。カウンターの数字は旧 ExtraBold Italic から共通の Bold に変更。旧3ファイルの全文字を新ファイルに含むことを fontTools の cmap で照合。カウンター専用の M PLUS Rounded 1c Black と BIZ UDPゴシック Bold は public/fonts/README.txt と tools/counter-fonts.py を参照。
