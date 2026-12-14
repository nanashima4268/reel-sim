# 音の素材（生成：`node tools/sound-assets.ts <ダウンロード先>`）

素材の取得はユーザーの許可を1件ずつ得て行った（2026-12-15）。元のファイルはリポジトリに入れていない。
Freesound は元ファイルの取得にログインが要るため、ページに載っている高音質の試聴用ファイル（`*-hq.mp3`、128kbps）を使った。権利は元の音と同じ CC0。
加工は全ファイル共通で、モノラル 44.1kHz・96kbps の mp3、始め4msと終わり15msのフェード、最大値を −1 dBFS にそろえる（音量の釣り合いは再生側の `sound-bank.ts` で決める）。

## 出典

| ID | 素材 | 作者 | ライセンス |
|---|---|---|---|
| kenney-digital | [Digital Audio](https://kenney.nl/assets/digital-audio) | Kenney Vleugels (kenney.nl) | CC0 1.0 |
| kenney-ui | [UI Audio](https://kenney.nl/assets/ui-audio) | Kenney Vleugels (kenney.nl) | CC0 1.0 |
| kenney-scifi | [Sci-fi Sounds](https://kenney.nl/assets/sci-fi-sounds) | Kenney Vleugels (kenney.nl) | CC0 1.0 |
| kenney-jingles | [Music Jingles](https://kenney.nl/assets/music-jingles) | Kenney Vleugels (kenney.nl) | CC0 1.0 |
| fs-815493 | [Mechanical switch (latch) 02.wav](https://freesound.org/people/xkeril/sounds/815493/) | xkeril | CC0 1.0 |
| fs-679204 | [12 Volt Solenoid Clicks.wav](https://freesound.org/people/shdwtek/sounds/679204/) | shdwtek | CC0 1.0 |
| fs-854249 | [Caida Moneda 1 - Coin Drop.wav](https://freesound.org/people/Diim_1/sounds/854249/) | Diim_1 | CC0 1.0 |
| fs-737421 | [Arcade button presses.wav](https://freesound.org/people/Sadiquecat/sounds/737421/) | Sadiquecat | CC0 1.0 |
| fs-361346 | [slot machine payout.wav](https://freesound.org/people/jack126guy/sounds/361346/) | jack126guy | CC0 1.0 |
| fs-334969 | [Many Coins Dumped on a Wooden Surface.mp3](https://freesound.org/people/dominictreis/sounds/334969/) | dominictreis | CC0 1.0 |
| fs-112813 | [JM_MISC_Coin 01 - Falling from Machine.wav](https://freesound.org/people/Julien_Matthey/sounds/112813/) | Julien_Matthey | CC0 1.0 |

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
| `mech-coin-in.mp3` | Caida Moneda 1 - Coin Drop.wav | `854249.mp3` | 0〜0.450 s | highpass=f=400 | +2.4 dB | 6.2 KB | 先頭の落下 |
| `mech-hopper.mp3` | slot machine payout.wav | `361346.mp3` | 0〜3.800 s | highpass=f=200 | +5.6 dB | 45.3 KB | 全体（ループ用） |
| `mech-coins-many.mp3` | Many Coins Dumped on a Wooden Surface.mp3 | `334969.mp3` | 0.55〜2.550 s | highpass=f=200 | +5.8 dB | 24.2 KB | 0.55秒から2秒 |
| `mech-coin-fall.mp3` | JM_MISC_Coin 01 - Falling from Machine.wav | `112813.mp3` | 0.12〜0.720 s | highpass=f=200 | +5.8 dB | 7.7 KB | 1回目の落下 |
| `ui-bet-tick.mp3` | UI Audio | `rollover5.ogg` | 0〜0.120 s | — | +0.3 dB | 2.2 KB | — |
| `ui-bet-alt.mp3` | UI Audio | `switch28.ogg` | 0〜0.200 s | — | -0.4 dB | 3.1 KB | — |
| `el-start.mp3` | Digital Audio | `tone1.ogg` | 0〜0.300 s | — | +0.1 dB | 4.3 KB | — |
| `el-start-alt.mp3` | Digital Audio | `pepSound3.ogg` | 0〜0.440 s | — | -0.1 dB | 5.9 KB | — |
| `el-start-alt2.mp3` | Digital Audio | `phaseJump2.ogg` | 0〜0.390 s | — | -0.2 dB | 5.2 KB | — |
| `el-stop.mp3` | UI Audio | `click4.ogg` | 0〜0.040 s | — | -0.7 dB | 1.3 KB | — |
| `el-stop-alt.mp3` | UI Audio | `click5.ogg` | 0〜0.030 s | — | +0.9 dB | 1.3 KB | — |
| `el-stop-alt2.mp3` | UI Audio | `rollover4.ogg` | 0〜0.110 s | — | +0.5 dB | 2.2 KB | — |
| `el-pay-tick.mp3` | UI Audio | `rollover2.ogg` | 0〜0.050 s | — | +0.8 dB | 1.3 KB | — |
| `el-pay-tick-alt.mp3` | UI Audio | `click2.ogg` | 0〜0.050 s | — | +0.1 dB | 1.3 KB | — |
| `el-count.mp3` | Digital Audio | `powerUp12.ogg` | 0〜0.860 s | — | -0.5 dB | 10.8 KB | — |
| `el-replay.mp3` | Digital Audio | `twoTone1.ogg` | 0〜0.720 s | — | +0.1 dB | 9.2 KB | — |
| `el-replay-alt.mp3` | Digital Audio | `highUp.ogg` | 0〜0.550 s | — | -0.9 dB | 7.1 KB | — |
| `el-lamp.mp3` | Digital Audio | `threeTone2.ogg` | 0〜0.870 s | — | +0.4 dB | 11.1 KB | — |
| `el-lamp-alt.mp3` | Digital Audio | `powerUp1.ogg` | 0〜1.200 s | — | -0.4 dB | 14.7 KB | — |
| `jg-lamp.mp3` | Music Jingles | `Steel jingles/jingles_STEEL09.ogg` | 0〜0.590 s | — | +0.0 dB | 7.7 KB | — |
| `jg-big.mp3` | Music Jingles | `Steel jingles/jingles_STEEL07.ogg` | 0〜1.550 s | — | +1.6 dB | 19.0 KB | — |
| `jg-big-alt.mp3` | Music Jingles | `Sax jingles/jingles_SAX07.ogg` | 0〜1.740 s | — | +9.5 dB | 21.2 KB | — |
| `jg-reg.mp3` | Music Jingles | `Steel jingles/jingles_STEEL13.ogg` | 0〜1.050 s | — | +1.4 dB | 13.2 KB | — |
| `jg-reg-alt.mp3` | Music Jingles | `Pizzicato jingles/jingles_PIZZI07.ogg` | 0〜1.320 s | — | +4.7 dB | 16.3 KB | — |
| `jg-end.mp3` | Music Jingles | `Steel jingles/jingles_STEEL00.ogg` | 0〜0.930 s | — | +1.6 dB | 11.7 KB | — |
| `jg-end-alt.mp3` | Music Jingles | `Pizzicato jingles/jingles_PIZZI16.ogg` | 0〜0.460 s | — | +4.4 dB | 6.2 KB | — |
| `fx-lantern.mp3` | Digital Audio | `phaserUp5.ogg` | 0〜0.310 s | — | +0.2 dB | 4.3 KB | — |
| `fx-rock.mp3` | Sci-fi Sounds | `explosionCrunch_000.ogg` | 0〜0.780 s | lowpass=f=2500 | +0.9 dB | 9.8 KB | — |
| `fx-quake.mp3` | Sci-fi Sounds | `lowFrequency_explosion_001.ogg` | 0〜1.000 s | volume=-3dB | +2.8 dB | 12.6 KB | — |
| `fx-pick.mp3` | Sci-fi Sounds | `impactMetal_000.ogg` | 0〜0.630 s | — | +5.8 dB | 8.3 KB | — |
| `fx-spark.mp3` | Sci-fi Sounds | `laserRetro_003.ogg` | 0〜0.250 s | — | +0.2 dB | 3.7 KB | — |
| `fx-ore.mp3` | Sci-fi Sounds | `forceField_002.ogg` | 0〜0.960 s | — | -0.1 dB | 12.0 KB | — |
| `fx-flash.mp3` | Digital Audio | `powerUp7.ogg` | 0〜0.520 s | — | -0.6 dB | 6.8 KB | — |
| `el-goon.mp3` | Digital Audio | `phaseJump3.ogg` | 0〜0.440 s | — | -0.5 dB | 5.9 KB | — |
| `el-fail.mp3` | Digital Audio | `lowDown.ogg` | 0〜0.780 s | — | -0.4 dB | 9.8 KB | — |
| `el-fail-alt.mp3` | Digital Audio | `zapThreeToneDown.ogg` | 0〜1.330 s | — | -0.6 dB | 16.3 KB | — |
| `jg-cz.mp3` | Music Jingles | `Hit jingles/jingles_HIT09.ogg` | 0〜0.750 s | — | +3.2 dB | 9.5 KB | — |
| `jg-win.mp3` | Music Jingles | `Steel jingles/jingles_STEEL03.ogg` | 0〜1.390 s | — | +0.5 dB | 17.2 KB | — |
| `jg-win-alt.mp3` | Music Jingles | `Hit jingles/jingles_HIT15.ogg` | 0〜1.160 s | — | +3.1 dB | 14.4 KB | — |
| `jg-at.mp3` | Music Jingles | `Steel jingles/jingles_STEEL01.ogg` | 0〜1.380 s | — | -0.2 dB | 16.9 KB | — |
| `jg-at-alt.mp3` | Music Jingles | `Sax jingles/jingles_SAX03.ogg` | 0〜1.120 s | — | +9.6 dB | 13.8 KB | — |
| `jg-hit.mp3` | Music Jingles | `Hit jingles/jingles_HIT11.ogg` | 0〜0.960 s | — | +3.0 dB | 12.0 KB | — |
| `jg-ceiling.mp3` | Music Jingles | `Sax jingles/jingles_SAX07.ogg` | 0〜1.740 s | — | +9.5 dB | 21.2 KB | — |
| `el-add.mp3` | Digital Audio | `powerUp10.ogg` | 0〜0.650 s | — | +0.1 dB | 8.3 KB | — |
| `el-add-alt.mp3` | Digital Audio | `powerUp4.ogg` | 0〜0.550 s | — | +0.8 dB | 7.1 KB | — |
| `el-add-big.mp3` | Digital Audio | `powerUp3.ogg` | 0〜1.150 s | — | +1.1 dB | 14.1 KB | — |
| `el-notice.mp3` | Digital Audio | `powerUp11.ogg` | 0〜0.680 s | — | -0.3 dB | 8.6 KB | — |
| `jg-cont.mp3` | Music Jingles | `Steel jingles/jingles_STEEL14.ogg` | 0〜1.380 s | — | +0.2 dB | 16.9 KB | — |
| `jg-limit.mp3` | Music Jingles | `Sax jingles/jingles_SAX01.ogg` | 0〜0.890 s | — | +8.5 dB | 11.1 KB | — |
| `el-nav.mp3` | UI Audio | `switch33.ogg` | 0〜0.300 s | — | +0.9 dB | 4.3 KB | — |
| `el-nav-alt.mp3` | Digital Audio | `pepSound5.ogg` | 0〜0.620 s | — | +0.0 dB | 8.0 KB | — |
| `el-confirm.mp3` | UI Audio | `switch12.ogg` | 0〜0.050 s | — | +0.3 dB | 1.3 KB | — |

合計 559 KB（59 ファイル）。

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
