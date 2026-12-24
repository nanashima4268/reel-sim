/**
 * Which sample each cue plays (data only). Files are in public/sounds/ (sources and edits: docs/research/sound-assets.md;
 * o#-* and m2-* are synthesized by tools/synth/).
 * SELECTED holds published picks; the sound lab (?soundlab=1 / sound-lab.html) can pick another and stores it in
 * localStorage `rs.soundlab`. A cue whose files fail to load falls back to the synthesized sound in audio.ts.
 */
export type Bus = 'op' | 'mech' | 'pay' | 'notice' | 'music';

export interface Take {
  /** file under sounds/ (without extension; .mp3) */
  file: string;
  /** level in dB relative to the cue's bus */
  db?: number;
  /** playback rate (pitch) */
  rate?: number;
}

export interface CueDef {
  bus: Bus;
  /** what it is, for the lab */
  label: string;
  /** candidate takes; each is a list played together (layers) */
  takes: Take[][];
  /** max simultaneous voices of this cue (older ones are cut) */
  voices?: number;
  /** duck the music while this plays (notice sounds) */
  duck?: boolean;
  /** music: loops, loaded only when first needed */
  loop?: boolean;
  /** the machines that use this cue (all when absent) */
  on?: string;
}

const t = (file: string, db = 0, rate = 1): Take => ({ file, db, rate });

/** which machine's own sound set (o1-*, o2-*, o3-*) plays; `#` in a file name becomes this number */
export type MachineNo = 1 | 2 | 3;
export const fileOf = (file: string, machine: MachineNo) => file.replace('#', String(machine));

// The o#-* files carry their final level (tools/synth/), so they play at 0 dB. Machine #2's calls and music are set apart
// as on real medalless machines (docs/research/sound-m2-music.md): at the first settings a call is about 10 dB over the
// music of the CZ and the AT, and normal play is 8 dB under them.
const CALL = -6;
// Machines #1 and #3 likewise (docs/research/sound-m1-m3-balance.md): the bonus music of #1 is as loud as its stop sound, as
// on the normal machines measured; on #3 the calls and the operation sounds stand about 10 dB over the music.
const CALL3 = -3;
export const BANK = {
  // --- operation: the electronic sounds are each machine's own, the mechanical ones are shared
  bet: { bus: 'op', label: 'MAX BET（メダル3枚ぶんの3つの刻み）', takes: [[t('o#-bet')]], voices: 1 },
  lever: { bus: 'mech', label: 'レバー（機械音）', takes: [[t('mech-lever', -10)]], voices: 2 },
  start: { bus: 'op', label: 'スタート音（リール始動）', takes: [[t('o#-start')]], voices: 1 },
  stop: { bus: 'op', label: '停止の電子音（押した瞬間。次の停止で前の音を止める）', takes: [[t('o#-stop')]], voices: 1 },
  press: { bus: 'mech', label: 'ボタンの手応え（押した瞬間）', takes: [[t('mech-button-0', -14)], [t('mech-button-1', -14)], [t('mech-button-2', -14)]], voices: 3 },
  release: { bus: 'mech', label: 'ボタンが戻る音', takes: [[t('mech-button-1', -20, 1.12)], [t('mech-button-2', -20, 1.12)], [t('mech-button-0', -20, 1.12)]], voices: 3 },
  rest: { bus: 'mech', label: 'リール制動（止まった瞬間）', takes: [[t('mech-brake-0', -19)], [t('mech-brake-1', -19)], [t('mech-brake-2', -19)]], voices: 3 },
  // --- wins
  pay: { bus: 'pay', label: '払い出し（1枚ごとの刻み。最後の1枚の手前まで）', takes: [[t('o#-pay', 2)]], voices: 1 },
  payEnd: { bus: 'pay', label: '払い出しの最後の1枚', takes: [[t('o#-payend', 2)]], voices: 1 },
  hopper: { bus: 'pay', label: '下皿へ落ちるメダル（クレジット満杯）', takes: [[t('mech-hopper', -8)]], voices: 1, on: '13' },
  count: { bus: 'pay', label: '計数（持ちメダルへ）', takes: [[t('o2-count', 2)]], voices: 1, on: '2' },
  replay: { bus: 'pay', label: 'リプレイ', takes: [[t('o#-replay', 2)]], voices: 1 },
  // --- notice and bonus
  lamp: { bus: 'notice', label: '告知ランプ', takes: [[t('o#-lamp')]], voices: 1, duck: true, on: '13' },
  'bonus.big': { bus: 'notice', label: 'BIG 開始', takes: [[t('o#-big')]], voices: 1, duck: true, on: '13' },
  'bonus.reg': { bus: 'notice', label: 'REG 開始', takes: [[t('o#-reg')]], voices: 1, duck: true, on: '13' },
  'bonus.end': { bus: 'notice', label: 'ボーナス・AT 終了', takes: [[t('o#-end')]], voices: 1 },
  // --- machine 2 presentation (names follow presentation's LeverShow / Outcome / Stage)
  'fx.lantern': { bus: 'notice', label: 'レバー予告：ランタン', takes: [[t('o2-lantern')]], voices: 1, on: '2' },
  'fx.rock': { bus: 'notice', label: 'レバー予告：落石', takes: [[t('o2-rock')]], voices: 1, on: '2' },
  'fx.quake': { bus: 'notice', label: 'レバー予告：地響き', takes: [[t('o2-quake')]], voices: 1, duck: true, on: '2' },
  'fx.pick0': { bus: 'notice', label: 'レバー予告：つるはし（白）', takes: [[t('m2-pick0', CALL)]], voices: 1, duck: true, on: '2' },
  'fx.pick1': { bus: 'notice', label: 'レバー予告：つるはし（青）', takes: [[t('m2-pick1', CALL)]], voices: 1, duck: true, on: '2' },
  'fx.pick2': { bus: 'notice', label: 'レバー予告：つるはし（黄）', takes: [[t('m2-pick2', CALL)]], voices: 1, duck: true, on: '2' },
  'fx.pick3': { bus: 'notice', label: 'レバー予告：つるはし（赤）', takes: [[t('m2-pick3', CALL)]], voices: 1, duck: true, on: '2' },
  'fx.pick4': { bus: 'notice', label: 'レバー予告：つるはし（金）', takes: [[t('m2-pick4', CALL)]], voices: 1, duck: true, on: '2' },
  'fx.pick5': { bus: 'notice', label: 'レバー予告：つるはし（虹）', takes: [[t('m2-pick5', CALL)]], voices: 1, duck: true, on: '2' },
  'ore.blue': { bus: 'notice', label: '第1停止：鉱石ランプ（青）', takes: [[t('o2-oreb')]], voices: 1, on: '2' },
  'ore.red': { bus: 'notice', label: '第1停止：鉱石ランプ（赤。高く、長い）', takes: [[t('o2-orer')]], voices: 1, on: '2' },
  flash: { bus: 'notice', label: '第3停止：紅玉フラッシュ', takes: [[t('m2-flash', CALL)]], voices: 1, duck: true, on: '2' },
  rumble: { bus: 'notice', label: '前兆に入る（地鳴り）', takes: [[t('o2-rumble')]], voices: 1, on: '2' },
  hold: { bus: 'notice', label: '結果の前の消灯（当落で同じ音。曲も止まる）', takes: [[t('m2-hold', CALL)]], voices: 1, on: '2' },
  goOn: { bus: 'notice', label: '連続演出が続く', takes: [[t('m2-goon', CALL)]], voices: 1, duck: true, on: '2' },
  fail: { bus: 'notice', label: '失敗（前兆・CZ）', takes: [[t('o2-fail')]], voices: 1, duck: true, on: '2' },
  'cz.start': { bus: 'notice', label: 'CZ 開始', takes: [[t('m2-cz', CALL)]], voices: 1, duck: true, on: '2' },
  win: { bus: 'notice', label: 'CZ 成功', takes: [[t('m2-czwin', CALL)]], voices: 1, duck: true, on: '2' },
  'at.start': { bus: 'notice', label: 'AT 開始', takes: [[t('m2-direct', CALL)]], voices: 1, duck: true, on: '2' },
  ceiling: { bus: 'notice', label: '天井', takes: [[t('m2-ceiling', CALL)]], voices: 1, duck: true, on: '2' },
  add: { bus: 'notice', label: '上乗せ', takes: [[t('m2-add', CALL)]], voices: 1, duck: true, on: '2' },
  'add.big': { bus: 'notice', label: '上乗せ（大・虹）', takes: [[t('m2-add100', CALL)]], voices: 1, duck: true, on: '2' },
  notice: { bus: 'notice', label: 'AT 中の先告知', takes: [[t('o2-notice')]], voices: 1, duck: true, on: '2' },
  cont: { bus: 'notice', label: 'セット継続', takes: [[t('m2-cont', CALL)]], voices: 1, duck: true, on: '2' },
  limit: { bus: 'notice', label: '有利区間の上限到達', takes: [[t('m2-limit', CALL)]], voices: 1, duck: true, on: '2' },
  nav: { bus: 'notice', label: '押し順ナビ', takes: [[t('o#-nav')]], voices: 1, on: '23' },
  // --- machine 3 presentation (tools/synth/m3.py; names follow show-m3's FoxLever / FoxOutcome). The music is not lowered
  // for an add (docs/research/sound-m3-show.md); the results after a pause come in on the silence that hold() leaves.
  'm3.lantern': { bus: 'notice', label: 'レバー予告：提灯', takes: [[t('m3-lantern', CALL3)]], voices: 1, on: '3' },
  'm3.drum': { bus: 'notice', label: 'レバー予告：太鼓', takes: [[t('m3-drum', CALL3)]], voices: 1, on: '3' },
  'm3.dark': { bus: 'notice', label: 'レバー予告：暗転', takes: [[t('m3-dark', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.mask0': { bus: 'notice', label: 'レバー予告：狐面（白）', takes: [[t('m3-mask0', CALL3)]], voices: 1, on: '3' },
  'm3.mask1': { bus: 'notice', label: 'レバー予告：狐面（青）', takes: [[t('m3-mask1', CALL3)]], voices: 1, on: '3' },
  'm3.mask2': { bus: 'notice', label: 'レバー予告：狐面（黄）', takes: [[t('m3-mask2', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.mask3': { bus: 'notice', label: 'レバー予告：狐面（赤）', takes: [[t('m3-mask3', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.mask4': { bus: 'notice', label: 'レバー予告：狐面（金）', takes: [[t('m3-mask4', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.mask5': { bus: 'notice', label: 'レバー予告：狐面（虹）', takes: [[t('m3-mask5', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.board': { bus: 'mech', label: '狐面の板が動く', takes: [[t('m3-board')]], voices: 2, on: '3' },
  'm3.win': { bus: 'notice', label: 'ART 当選', takes: [[t('m3-win', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.start': { bus: 'notice', label: 'ART 開始（準備中の後）', takes: [[t('m3-start', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.fail': { bus: 'notice', label: '前兆の失敗', takes: [[t('m3-fail', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.goon': { bus: 'notice', label: '連続演出が続く', takes: [[t('m3-goon', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.add': { bus: 'notice', label: '上乗せ', takes: [[t('m3-add', CALL3)]], voices: 1, on: '3' },
  'm3.addbig': { bus: 'notice', label: '上乗せ（虹）', takes: [[t('m3-addbig', CALL3)]], voices: 1, on: '3' },
  'm3.cont': { bus: 'notice', label: 'セット継続', takes: [[t('m3-cont', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.end': { bus: 'notice', label: 'ART 終了', takes: [[t('m3-end', CALL3)]], voices: 1, duck: true, on: '3' },
  'm3.notice': { bus: 'notice', label: 'ART 中の上乗せの先告知（虹は速く）', takes: [[t('m3-notice', CALL3)]], voices: 1, on: '3' },
  'm3.judge': { bus: 'notice', label: '対決の最終ゲーム（色で高く）', takes: [[t('m3-judge', CALL3)]], voices: 1, on: '3' },
  confirm: { bus: 'op', label: '音量の確認音', takes: [[t('o#-confirm')]], voices: 1 },
  // --- music (candidates; docs/research/sound-assets.md). 1号機 has music only during bonuses.
  'bgm.normal': { bus: 'music', label: '曲：2号機 通常時', takes: [[t('music/m2-normal', 1)], [t('music/b1-crystal-cave')], [t('music/b2-deep-humidity')], [t('music/i-night-cave')]], voices: 1, loop: true },
  'bgm.pre': { bus: 'music', label: '曲：2号機 前兆', takes: [[t('music/b7-suspense', 5)], [t('music/b5-dark-shrine')], [t('music/b4-insistent')]], voices: 1, loop: true },
  'bgm.cz': { bus: 'music', label: '曲：2号機 CZ（160拍/分）', takes: [[t('music/m2-cz', 9)], [t('music/b5-dark-shrine')], [t('music/b4-insistent')], [t('music/b7-suspense')]], voices: 1, loop: true },
  'bgm.at': { bus: 'music', label: '曲：2号機 AT', takes: [[t('music/b8-pixel-sprinter', 9)], [t('music/b10-the-rush')], [t('music/i-cloud-dancer')]], voices: 1, loop: true },
  'bgm.m3normal': { bus: 'music', label: '曲：3号機 通常時（80拍/分）', takes: [[t('music/m3-normal', 9)]], voices: 1, loop: true },
  'bgm.m3pre': { bus: 'music', label: '曲：3号機 前兆（120拍/分）', takes: [[t('music/m3-pre', 9)]], voices: 1, loop: true },
  'bgm.m3art': { bus: 'music', label: '曲：3号機 ART 準備中と ART（140拍/分）', takes: [[t('music/m3-art', 9)]], voices: 1, loop: true },
  'bgm.m3big': { bus: 'music', label: '曲：3号機 BIG 中（152拍/分）', takes: [[t('music/m3-big', 9)]], voices: 1, loop: true },
  'bgm.m3reg': { bus: 'music', label: '曲：3号機 REG 中（138拍/分）', takes: [[t('music/m3-reg', 9)]], voices: 1, loop: true },
  'bgm.big': { bus: 'music', label: '曲：1号機 BIG 中', takes: [[t('music/b10-the-rush')], [t('music/b8-pixel-sprinter', 17)], [t('music/i-cloud-dancer')]], voices: 1, loop: true },
  'bgm.reg': { bus: 'music', label: '曲：1号機 REG 中', takes: [[t('music/b8-pixel-sprinter')], [t('music/b10-the-rush', 16)], [t('music/i-cloud-dancer')]], voices: 1, loop: true },
} satisfies Record<string, CueDef>;

export type CueId = keyof typeof BANK;
/** what the music follows: the visible state (bonus, LCD stage), never hidden internals */
export type Scene = 'normal' | 'pre' | 'cz' | 'at' | 'big' | 'reg' | 'm3normal' | 'm3pre' | 'm3art' | 'm3big' | 'm3reg' | null;
export const SCENE_CUE: Record<Exclude<Scene, null>, CueId> = { normal: 'bgm.normal', pre: 'bgm.pre', cz: 'bgm.cz', at: 'bgm.at', big: 'bgm.big', reg: 'bgm.reg', m3normal: 'bgm.m3normal', m3pre: 'bgm.m3pre', m3art: 'bgm.m3art', m3big: 'bgm.m3big', m3reg: 'bgm.m3reg' };
export const CUES = Object.keys(BANK) as CueId[];

// Zero-based sound-lab export. Unselected music stays silent until approved.
export const SELECTED: Partial<Record<CueId, number>> = { 'bgm.normal': 0, 'bgm.pre': 0, 'bgm.cz': 0, 'bgm.big': 1, 'bgm.reg': 1, 'bgm.at': 0, 'bgm.m3normal': 0, 'bgm.m3pre': 0, 'bgm.m3art': 0, 'bgm.m3big': 0, 'bgm.m3reg': 0 };

/** the effect files one machine needs (music loads on demand) */
export const effectsOf = (machine: MachineNo): string[] => {
  const s = new Set<string>();
  for (const id of CUES) {
    const def: CueDef = BANK[id];
    if (def.loop || (def.on && !def.on.includes(String(machine)))) continue;
    for (const take of def.takes) for (const tk of take) s.add(fileOf(tk.file, machine));
  }
  return [...s];
};
/** the published music */
export const musicFiles = (): string[] => [...new Set(CUES.flatMap((id) => {
  const def: CueDef = BANK[id];
  return def.loop && SELECTED[id] !== undefined ? def.takes[SELECTED[id]].map((tk) => tk.file) : [];
}))];
