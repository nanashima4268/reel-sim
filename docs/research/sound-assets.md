# 音の素材（生成：`node tools/sound-assets.ts <ダウンロード先>`）

素材の取得はユーザーの許可を1件ずつ得て行った（2026-12-15）。元のファイルはリポジトリに入れていない。
Freesound は元ファイルの取得にログインが要るため、ページに載っている高音質の試聴用ファイル（`*-hq.mp3`、128kbps）を使った。権利は元の音と同じ CC0。
加工は全ファイル共通で、モノラル 44.1kHz・96kbps の mp3、始め4msと終わり15msのフェード、最大値を −1 dBFS にそろえる（音量の釣り合いは再生側の `sound-bank.ts` で決める）。

## 出典

| ID | 素材 | 作者 | ライセンス |
|---|---|---|---|
| fs-815493 | [Mechanical switch (latch) 02.wav](https://freesound.org/people/xkeril/sounds/815493/) | xkeril | CC0 1.0 |
| fs-679204 | [12 Volt Solenoid Clicks.wav](https://freesound.org/people/shdwtek/sounds/679204/) | shdwtek | CC0 1.0 |
| fs-737421 | [Arcade button presses.wav](https://freesound.org/people/Sadiquecat/sounds/737421/) | Sadiquecat | CC0 1.0 |
| fs-361346 | [slot machine payout.wav](https://freesound.org/people/jack126guy/sounds/361346/) | jack126guy | CC0 1.0 |

## 切り出し

| 出力 | 素材 | 元のファイル | 区間 | フィルタ | 正規化 | サイズ | 備考 |
|---|---|---|---|---|---|---|---|
| `mech-lever.mp3` | Mechanical switch (latch) 02.wav | `815493.mp3` | 0.08〜0.530 s | highpass=f=120 | -0.4 dB | 6.2 KB | ラッチの1回分 |
| `mech-brake-0.mp3` | 12 Volt Solenoid Clicks.wav | `679204.mp3` | 0.02〜0.240 s | highpass=f=300,lowpass=f=6000 | -0.7 dB | 3.4 KB | ソレノイドの1回目 |
| `mech-brake-1.mp3` | 12 Volt Solenoid Clicks.wav | `679204.mp3` | 2.02〜2.240 s | highpass=f=300,lowpass=f=6000 | -0.6 dB | 3.4 KB | ソレノイドの3回目 |
| `mech-brake-2.mp3` | 12 Volt Solenoid Clicks.wav | `679204.mp3` | 4.02〜4.240 s | highpass=f=300,lowpass=f=6000 | -0.5 dB | 3.4 KB | ソレノイドの5回目 |
| `mech-button-0.mp3` | Arcade button presses.wav | `737421.mp3` | 2.99〜3.190 s | highpass=f=150 | +3.1 dB | 3.1 KB | ボタン押下 3.0秒 |
| `mech-button-1.mp3` | Arcade button presses.wav | `737421.mp3` | 5.145〜5.345 s | highpass=f=150 | +2.4 dB | 3.1 KB | ボタン押下 5.2秒 |
| `mech-button-2.mp3` | Arcade button presses.wav | `737421.mp3` | 7.295〜7.495 s | highpass=f=150 | +3.9 dB | 3.1 KB | ボタン押下 7.3秒 |
| `mech-hopper.mp3` | slot machine payout.wav | `361346.mp3` | 0〜3.800 s | highpass=f=200 | +5.6 dB | 45.3 KB | 全体（ループ用） |

合計 71 KB（8 ファイル）。電子音は素材を使わず、`tools/synth/` で計算して作る（決定 [0022](../decisions/0022-machine-sounds-synthesized.md)）。2026-12-17 に、参照のなくなった Kenney の素材と Freesound の3件（メダルの落下・投入）を消した。

## 曲（候補。試聴して選んだものだけを残す）

加工：ステレオ 44.1kHz・112kbps の mp3、ラウドネスを約 −18 LUFS にそろえる（ffmpeg loudnorm、1回処理）、元のタグを残す。

| 出力 | 曲 | 作者 | ライセンス | 取得したファイル | 長さ | サイズ | 備考 |
|---|---|---|---|---|---|---|---|
| `music/b1-crystal-cave.mp3` | [Crystal Cave (song18)](https://opengameart.org/content/crystal-cave-song18) | cynicmusic | CC0 1.0 | `B1-song18.mp3`（522 KB） | 49.6 s | 679 KB | — |
| `music/b2-deep-humidity.mp3` | [Deep Humidity](https://opengameart.org/content/deep-humidity) | TinyWorlds | CC0 1.0 | `B2-deep-humidity.ogg`（462 KB） | 131.1 s | 1793 KB | — |
| `music/i-night-cave.mp3` | [Night Cave](https://incompetech.com/music/royalty-free/music.html) | Kevin MacLeod (incompetech.com) | CC BY 4.0（表記が必要） | `I-night-cave.mp3`（4418 KB） | 110.2 s | 1508 KB | — |
| `music/b7-suspense.mp3` | [Suspense](https://opengameart.org/content/suspense-0) | wipics | CC0 1.0 | `B7-suspense.ogg`（293 KB） | 26.7 s | 365 KB | — |
| `music/b5-dark-shrine.mp3` | [Dark Shrine Loop](https://opengameart.org/content/dark-shrine-loop) | qubodup（yd の曲のリミックス） | CC0 1.0 | `B5-darkshrine.ogg`（663 KB） | 56.6 s | 774 KB | 元曲 yd の権利は採用時に再確認 |
| `music/b4-insistent.mp3` | [Insistent (background loop)](https://opengameart.org/content/insistent-background-loop) | yd | CC0 1.0 | `B4-insistent.ogg`（1726 KB） | 128.7 s | 1760 KB | — |
| `music/b8-pixel-sprinter.mp3` | [Pixel Sprinter (loop)](https://opengameart.org/content/pixel-sprinter) | Zane Little Music | CC0 1.0 | `B8-pixel-sprinter-loop.ogg`（549 KB） | 34.3 s | 470 KB | — |
| `music/b10-the-rush.mp3` | [The Rush](https://opengameart.org/content/the-rush) | tebruno99 (Thomas Bruno) | CC0 1.0 | `B10-the-rush.mp3`（3278 KB） | 139.7 s | 1911 KB | 作者の依頼により ID3 タグを残す |
| `music/i-cloud-dancer.mp3` | [Cloud Dancer](https://incompetech.com/music/royalty-free/music.html) | Kevin MacLeod (incompetech.com) | CC BY 4.0（表記が必要） | `I-cloud-dancer.mp3`（6875 KB） | 219.9 s | 3007 KB | — |

2026-12-15 採用分は前兆 Suspense、BIG・AT Pixel Sprinter、REG The Rush。上記の許可済み加工ファイルをそのまま使用（3曲とも CC0、タグ保持）。残り6曲は配信しない。
