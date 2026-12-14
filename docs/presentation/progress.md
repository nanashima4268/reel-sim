# 紅玉坑道の液晶再設計（2026-12-15）

## 表示と素材
- 通常・前兆・CZ・ATを青い坑道、封印扉、岩盤、宮殿で描き分ける。bg.ts は遠景と光芒・粉塵・停止時の衝撃波、gallery.ts は前景の奥行きと前進を担当。Three.js の5区間を1回のインスタンス描画で循環させる。支柱・梁・鉱石・線路は立体。反射は遠景と法線を使う近似。距離、速度、反射率は演出用の仮値。
- screen.ts、draw.ts、metal.ts、shards.ts、end-art.ts で掘削カットイン、残数、押し順、結果、44個の立体破片、終了8種を更新。設定示唆のID、役の色、押し順、演出の抽選と合図は既存のまま。確率変更なし。期待度は再計算していない。
- public/lcd の depths.webp（遠景4室）、crew.webp（本作の坑夫2人）、treasures.webp（原石・トロッコ・結晶・王冠）は本作用にOpenAI画像生成で作成。cwebp -q 90。外部の実機画像やキャラクターの流用なし。合計1,782,092バイト。2号機のみで読み込み、失敗時は手続き描画で代替する。
- データシートは [UI計画](../ui/PLAN.md) を参照。遊技の処理、エンジン、音源は変更なし。

## 比較条件
- PORT=5193 node tools/lcd.ts release8 --cabinet。http://localhost:5193/lcd-preview.html?theme=0 の固定34場面を out/lcd/before8 と release8 に保存。筐体は http://localhost:5193/?m=m2&seed=31&set=6&wait=0 。生成物はコミットしない。
- PORT=5193 node tools/lcd.ts motion8 --motion。通常時の同じシーンから0.5秒ごとに6枚。支柱が手前へ抜ける間の光沢、結晶、線路の位置を比較。確認環境はChromiumのソフトウェア描画。実端末の継続フレームレート、全配色での再比較は未検証。次は端末負荷を確認する。
- 34場面の cues.txt は変更前後で完全一致。筐体、掘削3段階の代表例、ナビ、終了8種、連続6コマを目視。npx tsc --noEmit -p .、npx vitest run（8ファイル45件、固定種の1号機2000G含む）、npm run build、git diff --check 成功。

## 遠景まで3D化・書体選定（2026-12-15）
上の初版の背景構成を更新。public/lcd/depths.webp（798,246バイト）を削除し、main.ts と preview.ts から背景画像の読み込みを撤去。bg.ts と gallery.ts で11区間を循環。岩壁、天井、床、線路、坑口、封印扉、CZの原石、ATの翼と宝石を立体化し、光源・反射・粉塵を計算する。反射は簡易モデルで、材質用の凹凸値をコードで生成。2D素材はカットインと終了の記念絵・表示類に残した。速度・光量は設計値。抽選・示唆・期待度変更なし。

前記と同じURLで PORT=5193 node tools/lcd.ts cave9 --cabinet と motion9 --motion。release8とcave9で34場面の合図ログが一致。筐体と代表場面を目視。npx tsc --noEmit -p .、npm run build、npx vitest run（46件）、git diff --check 成功。実端末の負荷は未検証。[書体調査](fonts.md)に一次資料と候補を記録。新規書体の取得・組み込みは行っていない。次は選定後に実寸で字形を比較。
