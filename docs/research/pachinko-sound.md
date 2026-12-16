# パチンコ向けの音源の候補と、実機の音の型

将来のパチンコ台で使う音（当たり、入賞、リーチ、盤面の玉など）の候補。2026-12-15〜16 調査。音は未試聴。
採用の条件は [sound](../specs/sound.md)、決定 [0008](../decisions/0008-sound-from-assets.md)・[0011](../decisions/0011-sound-license-scope.md)。取り込んだら [sound-assets](sound-assets.md) に記録する。

- 権利は、各配布ページの表示を直接見て確かめた（一次）。投稿者が本当に権利を持つかは未確認。
- 「使い道」は題名・説明・長さからの**推定**で、音は聴いていない。採用前に試聴し、実在の台の音・曲を連想しないか確かめる。
- 取得はユーザーの許可を1件ずつ取る。

## 試聴する候補（31件とも取得の許可あり、2026-12-16）

同梱できる素材だけから、場面ごとに選んだ。選んだ根拠は題名と説明だけで、音は聴いていない。「ラボ」は[効果音ラボ](https://soundeffect-lab.info/agreement/)（無料、表記は任意、規約と FAQ を 2026-12-15 に確認）、ほかは CC0 1.0。
ラボの mp3 は、AI エージェントでは取得しない。robots.txt が AI 系の巡回による mp3 の取得を断り、FAQ が一括ダウンロードを用意していないとし、スクリプトからの取得は 403 になる（2026-12-16 確認）。ユーザーが配布ページから手で取得する。
OpenGameArt も robots.txt で Claude Code などの AI エージェントを全面的に断り、Kenney はスクリプトからの取得に 403 を返すので、同じ扱いにする（2026-12-16 確認）。Freesound の10件は許可を得て、試聴用 mp3 を作業用の場所に取得した（未採用、リポジトリには入れていない）。

| # | 場面 | 題名 | 配布元 | 目印 |
|---|---|---|---|---|
| P01 | 大当たりの確定 | [Jackpot Win](https://freesound.org/s/878618/) | Freesound | 鐘の連打から和音 |
| P02 | 大当たりの確定 | [ラッパのファンファーレ](https://soundeffect-lab.info/sound/anime/) | ラボ | `trumpet1.mp3` |
| P03 | 大当たりの確定 | [ジャジャーン](https://soundeffect-lab.info/sound/anime/) | ラボ | `jajean1.mp3` |
| P04 | 告知・昇格 | [Level Up Bells](https://freesound.org/s/878595/) | Freesound | 上昇する鐘 |
| P05 | 告知・昇格 | [きらーん1](https://soundeffect-lab.info/sound/anime/) | ラボ | `eye-shine1.mp3` |
| P06 | 告知・昇格 | [きらきら輝く4](https://soundeffect-lab.info/sound/anime/) | ラボ | `shine4.mp3` |
| P07 | 入賞・保留 | [Coin Collect](https://freesound.org/s/878612/) | Freesound | 高い2音 |
| P08 | 入賞・保留 | [決定ボタンを押す41](https://soundeffect-lab.info/sound/button/) | ラボ | `decision41.mp3` |
| P09 | 入賞・保留 | [カーソル移動1](https://soundeffect-lab.info/sound/button/) | ラボ | `cursor1.mp3` |
| P10 | 図柄の変動・停止 | [電子ルーレット回転中](https://soundeffect-lab.info/sound/button/) | ラボ | `electronic-roulette-wheel1.mp3` |
| P11 | 図柄の変動・停止 | [電子ルーレットが徐々に止まる](https://soundeffect-lab.info/sound/button/) | ラボ | `electronic-roulette-stop1.mp3` |
| P12 | リーチの煽り | [Riser sound effect short](https://freesound.org/s/685256/) | Freesound | 上昇音 3.0秒 |
| P13 | リーチの煽り | [ドラムロール](https://soundeffect-lab.info/sound/anime/) | ラボ | `drum-roll1.mp3` |
| P14 | リーチの煽り | [心臓の鼓動1](https://soundeffect-lab.info/sound/anime/) | ラボ | `heart1.mp3` |
| P15 | 激熱の警告 | [Digital Siren Alarm Loop](https://freesound.org/s/389510/) | Freesound | ループ 0.8秒 |
| P16 | 激熱の警告 | [警告音2](https://soundeffect-lab.info/sound/button/) | ラボ | `warning2.mp3` |
| P17 | 激熱の警告 | [警報が鳴る](https://soundeffect-lab.info/sound/anime/) | ラボ | `emergency-alert1.mp3` |
| P18 | 題字・カットイン | [basic trailer boom impact](https://freesound.org/s/816376/) | Freesound | 低い衝撃音 |
| P19 | 題字・カットイン | [文字表示の衝撃音2](https://soundeffect-lab.info/sound/anime/) | ラボ | `text-impact2.mp3` |
| P20 | 題字・カットイン | [和太鼓でドドン](https://soundeffect-lab.info/sound/anime/) | ラボ | `drum-japanese2.mp3` |
| P21 | ハズレ | [Wrong Answer](https://freesound.org/s/648462/) | Freesound | 誤答音に寄る恐れ |
| P22 | ハズレ | [ショック6](https://soundeffect-lab.info/sound/anime/) | ラボ | `shock6.mp3` |
| P23 | 役モノ | [Servo 9](https://freesound.org/s/740247/) | Freesound | 小型の駆動音 |
| P24 | 役モノ | [巨大モーター起動](https://soundeffect-lab.info/sound/machine/) | ラボ | `giant-motor1.mp3` |
| P25 | 役モノ | [ロボット合体2](https://soundeffect-lab.info/sound/machine/) | ラボ | `union2.mp3` |
| P26 | 盤面・機構 | [ball roll equal](https://freesound.org/s/566080/) | Freesound | 鋼球の転がり |
| P27 | 盤面・機構 | [Solenoid switches](https://freesound.org/s/693569/) | Freesound | アタッカーの開閉 |
| P28 | 盤面・機構 | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | Kenney | 130件のパック |
| P29 | 大当たり中の曲 | [Fever Stadium（165BPM）](https://opengameart.org/content/fever-stadium) | OpenGameArt | ogg 2.8 MB |
| P30 | 確変・右打ち中の曲 | [Technomania101（一定テンポ版）](https://opengameart.org/content/technomania101-2000s-europop-electronic-dance-music) | OpenGameArt | ogg 2.9 MB |
| P31 | 通常時・時短の曲 | [Trance City](https://opengameart.org/content/trance-city) | OpenGameArt | ogg 3.8 MB |

## 効果音（すべて CC0 1.0）

Freesound の番号は `https://freesound.org/s/<番号>/` で開ける。

### 大当たり・告知

| 番号・出典 | 題名（作者） | 長さ | 使い道 | 注意 |
|---|---|---|---|---|
| 878618 | Jackpot Win（Qvantor） | 2.9秒 | 大当たりの確定。長三和音の分散和音を鐘で連打し和音で終わる、と説明 | — |
| 860886 | retro virtual casino game win sounds + winner jingle（Johnmode） | 12.1秒 | 大当たりのジングル（切り出し） | 複数の音が入っている |
| 878595 | Level Up Bells（Qvantor） | 2.0秒 | 確変・昇格の告知 | — |
| 879797 | Shine Chime（Qvantor） | 2.4秒 | 告知ランプ、図柄の発光 | — |
| 880771 | Sparkle Burst（Qvantor） | 2.6秒 | 虹・最上位の告知の重ね | — |
| 587380 | ARP Slot Machine Minor.wav（Johnnie_Holiday） | 8.3秒 | 当たり直前の連打音。130BPM・イ短調 | 曲と調を合わせる |
| 418526 | fasching fanfare（Audeption） | 6.4秒 | 当たりのファンファーレ | 謝肉祭の曲調 |
| [Win Jingle](https://opengameart.org/content/win-jingle) | Fupi | 未確認 | 小当たり・単発当たり | 音色違いと MIDI つき。台の音色で作り直せる |
| [Win sound effect](https://opengameart.org/content/win-sound-effect) | Listener | 未確認 | 同上 | — |
| [Music Jingles](https://kenney.nl/assets/music-jingles) | Kenney | 0.5〜1.7秒（採用分） | ラウンド開始・終了 | 取り込み済みのパック。1・2号機と違うものを選ぶ |

### リーチ・予告・ハズレ

| 番号・出典 | 題名（作者） | 長さ | 使い道 | 注意 |
|---|---|---|---|---|
| 685256 | Riser sound effect short.wav（syntheffects） | 3.0秒 | リーチの煽り（上昇音） | — |
| 878599 | Power Up Charge（Qvantor） | 2.2秒 | ボタン演出の溜め | — |
| 383903 | Reverse Crash Cymbal Projection | 8.9秒 | 発展・場面の切り替え（末尾を切り出し） | 投稿者は退会済み |
| 774635 | Reverse Cymbal Shiny（loganzsound） | 2.9秒 | 同上 | — |
| 688735 | Heartbeat 97 BPM（Cloud-10） | 9.9秒 | リーチ中の鼓動 | — |
| 389510 | Digital Siren Alarm Loop.wav（bbrocer） | 0.8秒 | 激熱の警告音（ループ） | — |
| 420661 | Alarm Siren, Fast Oscillations（Kinoton） | 9.5秒 | 同上 | 耳への刺激を抑える |
| 816376 | DSGNStngr_basic trailer boom impact（harrisonlace） | 6.9秒 | 題字・カットインの衝撃 | — |
| 881278 | EMP Blast（Qvantor） | 3.0秒 | 暗転・役モノの落下に重ねる | — |
| 138108 | Bomb Countdown Beeps（snakebarney） | 2.0秒 | タイマー予告 | — |
| 491277 | Taiko Drumloop 001 (120)（Xinematix） | 8.0秒 | 和風のリーチ | — |
| 131348 | Bell at Daitokuji temple,kyoto.wav（nahmandub） | 7.7秒 | 和風の予告 | — |
| 648462 | Wrong Answer（-Andreas） | 1.1秒 | ハズレ | クイズの誤答音に寄る恐れ |

### 入賞・盤面の玉・機構

| 番号・出典 | 題名（作者） | 長さ | 使い道 | 注意 |
|---|---|---|---|---|
| 878612 | Coin Collect（Qvantor） | 0.7秒 | 始動口の入賞、保留の追加 | 高い2音。有名ゲームのコイン音を連想させないか確認 |
| 538147 | Correct Bell（Fupicat） | 1.6秒 | 一般入賞 | — |
| 441845 | AH_1 hit pings pin ball arcade.wav（Yarmonics） | 0.7秒 | 玉が釘に当たる音 | ピンボール機とみられる録音 |
| 273906・273908・273910 | ball bearing（beskhu） | 2.8〜4.9秒 | 玉の衝突・転がり | 録音の状況の説明なし |
| 566080 | ball roll equal.wav（swordofkings128） | 1.7秒 | 鋼球が傾斜を転がる音 | 携帯電話での録音 |
| 535286 | Steel Balls Dropping Into Cardboard Box.wav（Ted_Erski） | 24.0秒 | 賞球が受け皿に落ちる音 | 紙箱の響き。高域だけ残す |
| 867623 | Balls rolling in metal cage 1（hestrain） | 58.7秒 | 玉の循環・流れ | ゴルフボールなので鋼球より重い |
| 450270 | pinball-flipper hits.wav（schafferdavid） | 11.2秒 | 発射・役物のソレノイド | 1977年の実在機の機構音。決定 0008 に当たるか、採用前に判断が要る |
| 693569 | Solenoid switches（schots） | 18.6秒 | 電チュー・アタッカーの開閉 | — |
| 740247 | Servo 9（JoontheFloof） | 1.6秒 | 役モノの駆動 | — |
| [Impact Sounds](https://kenney.nl/assets/impact-sounds) | Kenney | 130件 | 釘・ガラス・役モノの衝突 | — |
| [Interface Sounds](https://kenney.nl/assets/interface-sounds) | Kenney | 100件 | 操作、保留、確認音 | — |

鋼球（約11mm）がパチンコの釘に当たる CC0 の単独録音は見つからなかった。盤面の玉の音は衝突の数が多いので、短い素材を数種類選び、衝突の強さで音量と音程を変えるか、合成する。

## 曲（すべて CC0 1.0、OpenGameArt）

長さは配布ページに記載がなく未確認。

| 曲 | 作者 | BPM | 形式 | 使い道 |
|---|---|---|---|---|
| [Fever Stadium](https://opengameart.org/content/fever-stadium) | MintoDog | 165、終盤版 180 | ogg 2.8 MB・2.5 MB | 大当たり中（165）、連チャン・最終ラウンド（180）。ユーロビート、ループ可 |
| [Technomania101](https://opengameart.org/content/technomania101-2000s-europop-electronic-dance-music) | Fupi | 未確認（途中で変わる版と一定の版） | ogg 2.7 MB、パート別 flac | 確変・右打ち中。パート別なので段階で厚みを変えられる |
| [Trance City](https://opengameart.org/content/trance-city) | MintoDog | 130 | ogg 3.8 MB | 時短・通常時。ループ可 |
| [Trance Dungeon](https://opengameart.org/content/trance-dungeon) | MintoDog | 130 | ogg 4.9 MB | リーチ・前兆。ループ可 |
| [Free Rhythm Game Music Pack 1](https://opengameart.org/content/free-rhythm-game-music-pack-1) | tricksntraps | 122〜190（10曲） | wav 23〜71 MB | Glory Days（184）・Passing Timeline（176）を確変中に |
| [Free Rhythm Game Music Pack 2](https://opengameart.org/content/free-rhythm-game-music-pack-2) | tricksntraps | 120〜205（10曲） | wav 32〜47 MB（確認分） | ハードコア寄り。上位の連チャン状態に |

Technomania101 は「音楽ゲームに触発された」と説明にあるので、特定の曲に似ていないかを試聴で確かめる。

## ファイルの置き場所と読み込み方

今の `src/front/audio.ts` は、同じサイトの `./sounds/` を `fetch` して `decodeAudioData` に渡す。別のサイトから読むには、配信元が CORS（`Access-Control-Allow-Origin`）を返す必要がある。返さない音は `<audio>` で単独再生はできても、バスやリミッターを通せない。
2026-12-15 に応答ヘッダーだけを確かめた（**測定**。ブラウザでの再生は未検証）。

| 方式 | リポジトリに音声 | 長所 | 短所 |
|---|---|---|---|
| A. 公開時に非公開の置き場から取り込む（推奨） | 置かない | 画面側のコードは今のまま。同じサイトから配るので CORS 不要、配信も無料枠の静的ファイル | Workers Builds に秘密の変数が要る。鍵のない環境（fork、CI）では音なしか代わりの音で動かす作りが要る。公開したサイトからはファイルを取得できる |
| B. 非公開の R2 を Worker 経由で配る | 置かない | 音だけ差し替えられる | 今は Worker のない静的サイトなので追加が要る。Worker の無料枠は1日10万リクエスト |
| C. CC0 の素材を CDN から直接読む | 置かない | 準備がほぼ要らない。版を固定すれば中身が変わらない | 相手の停止で音が消える。遊技者の IP アドレスが相手に渡る。切り出し・音量の調整は再生時に行う |
| D. 配布サイトの URL を直接読む | 置かない | — | 多くは規約か技術で不可（下の表） |
| E. 今のまま同梱 | 置く | 最も単純で確実 | 再配布を禁じる素材は使えない |

- A・B の費用：R2 の無料枠は月 10GB・読み出し1000万回、転送は無料（[料金](https://developers.cloudflare.com/r2/pricing/)）。`r2.dev` の公開 URL は本番用ではない（[説明](https://developers.cloudflare.com/r2/buckets/public-buckets/)）。静的ファイルへのリクエストは無料・無制限（[料金](https://developers.cloudflare.com/workers/platform/pricing/)）。
- 操作音は遅れが許されないので、C でも最初の操作の前に読み込む。曲は使うときに読む今の作りでよい。

### 配信元ごとの可否

| 配信元 | CORS | 規約 | 判断 |
|---|---|---|---|
| jsDelivr（npm・GitHub の公開物） | 可 | 中身のライセンスに従う | **使える**。版かコミットを固定すれば1年キャッシュ |
| Wikimedia Commons | 可 | 直接参照を認めるが推奨しない。改名・差し替えがあり得る（[説明](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia/technical)） | 試作なら使える |
| Freesound の試聴用 mp3 | 可 | 音は CC0。直接参照を認める明文は見つからなかった。API は非商用のみ無料、1日2000回（[規約](https://freesound.org/docs/api/terms_of_use.html)） | 試聴用。本番は A か E |
| Internet Archive | 可 | 項目ごと | 予備 |
| Openverse の API | 可 | 検索用。音声は元サイトから読む。匿名は1日1000回 | 探すときだけ |
| Jamendo | 可 | API は非商用のみ無料、表記が必須、キャッシュに制限（[規約](https://devportal.jamendo.com/api_terms_of_use)） | 使わない |
| OpenGameArt、incompetech | **不可** | 曲は CC0・CC BY | 直接は読めない。A か E |
| Pixabay | **不可** | API の文書は画像の恒久的な直接参照を禁じる。音声の API は見当たらない | 使わない |
| 効果音ラボ | 未確認（試した URL は 403） | 直リンク禁止 | 直接は読めない。A か E |
| ポケットサウンド | 未確認 | 直リンク禁止 | 直接は読めない。A |

### CDN から読める CC0 の素材

| 素材 | 使い道 | 注意 |
|---|---|---|
| [SFX Kit by Wyzowl](https://github.com/wyzowl/sfx-kit)（320件、npm では `sfx-brain-kit` 1.0.1） | 上昇音（1・2・4秒）、衝撃、重低音、きらめき、硬貨、成功・失敗の音 | 動画編集向けで、パチンコらしさは弱い（推定）。AI が書いたコードによる合成音と説明にある。npm 版は第三者による2026年12月の再配布で実績が浅い |
| Wikimedia Commons の Komiku（[WIN](https://commons.wikimedia.org/wiki/File:Komiku_-_11_-_WIN.ogg) 1.7秒、[Fetch Fever](https://commons.wikimedia.org/wiki/File:Komiku_-_10_-_Fetch_Fever.ogg) 22秒、[Battle Theme](https://commons.wikimedia.org/wiki/File:Komiku_-_13_-_Battle_Theme.ogg) 165秒） | 小当たり、短い曲、リーチ | ゲーム音楽調 |

## 置き場所を変えると使える素材

| 素材 | 同梱（E） | 非公開の置き場（A・B） | 規約の要点 |
|---|---|---|---|
| [効果音ラボ](https://soundeffect-lab.info/faq/) | **可** | 可 | FAQ が、GitHub で公開するアプリにファイルをそのまま入れることを認める。できる範囲で隠すよう依頼。効果音を自由に鳴らせるアプリは不可なので、`sound-lab.html` は公開しない。AI 学習は禁止。CC0 ではないので、リポジトリのライセンスの対象外と明記する |
| [魔王魂](https://maou.audio/rule/) | 保留 | 可 | ゲームへの組み込みは可、素材としての再配布は禁止。公開リポジトリの扱いは書かれていない |
| [OpenTracks（旧 DOVA-SYNDROME）](https://opentracks.com/help/articles/game_trpg/) | 不可 | 条件つきで可 | ブラウザゲームは可。取り出しにくくするか、取り出しと転用を禁じる利用規約を載せて守らせる |
| [ポケットサウンド](https://pocket-se.info/rules/) | 保留 | 可 | 表記が必須、二次配布は禁止 |
| [otabe のパチンコ専用パック](https://otabe.itch.io/pachinkoslots-jackpot-sounds)（3ドルから、5件）、[曲1・効果音11](https://otabe.itch.io/pachinko-bgmx1-sound-effectsx5)（5ドルから） | 不可 | 可とみられる | ゲームでの利用は可、再販・再配布は禁止。公開サイトで取得できる状態を許すかは、買う前に作者へ確認する |
| OtoLogic | 未確認 | 未確認 | CC BY 4.0 と紹介されている（二次）。公式の規約は自動取得を拒まれた |

効果音ラボでパチンコに合いそうな音（題名からの推定）：ラッパのファンファーレ、ジャジャーン、ドラムロール、和太鼓でドドン、きらーん、キラッ、警告音、文字表示の衝撃音、心臓の鼓動、エネルギーチャージ、電子ルーレット一式、雷魔法、巨大モーター起動、ロボットの変形・合体（役モノ）。

CC0・CC BY 以外の素材も使うと決めた（決定 [0011](../decisions/0011-sound-license-scope.md)）。非公開の置き場を用意するかは未定なので、今選べるのは「同梱（E）」が可の素材だけ。

## 置き場所に関わらず使わない

| 素材 | 理由 |
|---|---|
| BOOTH の maruya328「〜ぽいBGM」 | 商品名が実在の台を挙げて似せたと示している。AGENTS.md の「実在の台を再現しない」に反する |
| Freesound 349390・122188・79088・31794・364812（パチンコ店の録音）、204481（日本のスロットの録音） | CC0 だが、実在の台の音・曲が入る。決定 0008 |
| Freesound 677710 | CC0 表示だが、有名音楽家が使った市販の素材だと説明にある |
| Freesound 856171（保留） | AI で生成したと説明にある。元サービスの条件が未確認 |

## 実機の告知音に共通する型（測定と目視、2026-12-16）

公開動画の音を分析だけに使い、測った後に消した。旋律や音の並びは記録していない。この結果を `tools/synth/` の合成に使った（決定 [0012](../decisions/0012-synthesized-announcements.md)）。

- 雑音や店内の環境音が混ざる録音は、音が止んだ所の雑音の大きさで除いた。
- 厚みは、直接録音とみられる15本の中央値（**測定**）。無音は約1%、音量の刻みの深さは 0.22、中域（400〜3500Hz）が約65%、150Hz 未満は約8%。低音は控えめで、中高域の主役が前に出る。
- 音程の動きは、約20機種・70本のうち条件を満たした36本（16グループ。ほぼ機種別）を、音程を縦軸にした図で見て分けた。数は**目視のおおよそ**で、統計ではない。

|型|16グループのうち|
|---|---|
|駆け上がったあと、高い一音を0.5秒以上保つ|約10|
|低い音が落ちる一方で、主役が上がる|約7|
|1〜4秒かけて滑らかに上がる。初めが速く、着地に向けてゆるやかになるものが目立つ|約6|
|1段0.1秒足らずの均等な階段で、2オクターブほど上がる|約5|
|同じ到達点へ何度も向かう|4〜5|

### 鋭い音の繰り返し

跳ね上がる鋭い音が続けて鳴る所を、図に描いて数えた（**目視**、2026-12-16）。雑音のある録音も含むので、回数と間隔はおおよそ。

|場面|回数|間隔|続く長さ|
|---|---|---|---|
|確定の告知（大きく跳ねる音、3機種）|8〜11回|0.2〜0.24秒|1.6〜2.9秒|
|突然の当たり、一発の告知（2機種）|4〜7回|約0.1秒|0.4〜0.7秒|
|大当たりの締め|約21回|0.11秒|2.3秒|
|虹の確定音・虹の保留（2機種、小さく速い音）|10〜30回以上|0.05〜0.1秒|1〜2.5秒|

場面を分けて、48本から鋭い音の連なりが読み取れる所を拡大して数えた（**目視**、2026-12-16）。場面は動画の題名からの**推定**を含む。

|場面|実機の回数と間隔|合成（パチンコ用）|
|---|---|---|
|図柄揃い（2機種）|17回・0.10秒（録音が途中で終わる）、10回・0.29秒|17回・0.10秒|
|大当たりの演出（2機種）|10回・0.12秒、23回・0.08秒に続けて24回・0.24→0.07秒に加速|10回・0.10秒、7回・0.07秒、20回・加速、12回・0.08秒|
|フリーズ・突然の当たり（2機種）|15回・0.10秒（その前に細かい音が約3秒続く）、7回・約0.1秒|12回と8回・約0.09秒|
|当落や分岐の瞬間（2機種）|9回・0.08〜0.17秒、6回以上・約0.04秒|9回・0.09秒|
|保留の変化の直前（2機種）|金12回・0.065秒、赤4回・0.065〜0.1秒|金12回・0.065秒、赤4回・0.07秒|
|カットイン（1機種）|10回・0.067秒（音程は下向き）|10回・0.067秒（上向き）|
|昇格、激熱の警告|使える録音がなく不明|変えていない|

1場面あたり1〜2機種なので、業界全体の平均とは言えない。

連なりの後は、高い一音へ上がって伸ばすものが多い。共通の決まった回数はない。合成では約0.1秒間隔で7〜10回にした（以前は3回）。

### 音の終わり

雑音の少ない録音29本で、大きい音から20dB以上落ちる所を自動で拾った（**測定**）。終わり43か所のうち、25か所は30ミリ秒以内に10dB 落ちる「切る」形、18か所は緩やかに消える形。切る形でも余韻は残り、−40dB まで中央値0.60秒かかる。
切る形で試作したが、ユーザーが自然に消える形を選んだ。今の合成音は緩やかに消え、−40dB まで約0.4秒（以前は約0.2秒）。

階段の段数を自動で数える方法は、逆再生した音とほぼ同じ数になり、偶然と区別できなかったので使っていない。左右の広がりは、モノラルの録音が多く、測れていない。

## 未確認

- 全候補の音そのもの（音質、雑音、ループのつなぎ目、実在の台との類似）。
- 右打ち中の曲に共通する型。
