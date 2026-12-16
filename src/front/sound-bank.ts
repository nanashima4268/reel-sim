/**
 * Which sample each cue plays (data only). Files are in public/sounds/ (sources and edits: docs/research/sound-assets.md;
 * m2-* are synthesized by tools/synth/).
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
}

const t = (file: string, db = 0, rate = 1): Take => ({ file, db, rate });

export const BANK = {
  // --- operation (both machines)
  'bet.medal': { bus: 'op', label: '1号機 BET（メダル投入）', takes: [[t('mech-coin-in', -6), t('ui-bet-tick', -10)], [t('mech-coin-in', -4)]], voices: 2 },
  'bet.credit': { bus: 'op', label: '2号機 BET（クレジット）', takes: [[t('ui-bet-tick', -6)], [t('ui-bet-alt', -6)]], voices: 2 },
  lever: { bus: 'mech', label: 'レバー（機械音）', takes: [[t('mech-lever', -4)], [t('mech-lever', -4, 0.85)]], voices: 2 },
  start: { bus: 'op', label: 'スタート音（リール始動）', takes: [[t('el-start', -6)], [t('el-start-alt', -6)], [t('el-start-alt2', -6)]], voices: 1 },
  stop: { bus: 'op', label: '停止の電子音（押した瞬間）', takes: [[t('el-stop', -6)], [t('el-stop-alt', -6)], [t('el-stop-alt2', -6)]], voices: 3 },
  press: { bus: 'mech', label: 'ボタンの手応え（押した瞬間）', takes: [[t('mech-button-0', -10)], [t('mech-button-1', -10)], [t('mech-button-2', -10)]], voices: 3 },
  rest: { bus: 'mech', label: 'リール制動（止まった瞬間）', takes: [[t('mech-brake-0', -14)], [t('mech-brake-1', -14)], [t('mech-brake-2', -14)]], voices: 3 },
  // --- wins
  'pay.medal': { bus: 'pay', label: '1号機 払い出し（1枚ごと）', takes: [[t('el-pay-tick', -8)], [t('el-pay-tick-alt', -8)]], voices: 2 },
  'pay.credit': { bus: 'pay', label: '2号機 クレジット加算（1枚ごと）', takes: [[t('el-pay-tick', -8, 1.26)], [t('el-pay-tick-alt', -8, 1.26)]], voices: 2 },
  hopper: { bus: 'pay', label: '1号機 下皿へのメダル（クレジット満杯）', takes: [[t('mech-hopper', -8)], [t('mech-coins-many', -8)]], voices: 1 },
  tray: { bus: 'pay', label: '1号機 下皿へ少量', takes: [[t('mech-coin-fall', -8)]], voices: 1 },
  count: { bus: 'pay', label: '2号機 計数（持ちメダルへ）', takes: [[t('el-count', -10)]], voices: 1 },
  replay: { bus: 'pay', label: 'リプレイ', takes: [[t('el-replay', -6)], [t('el-replay-alt', -6)]], voices: 1 },
  // --- machine 1 notice and bonus
  lamp: { bus: 'notice', label: '1号機 告知ランプ', takes: [[t('el-lamp', -2)], [t('el-lamp-alt', -2)], [t('jg-lamp', -2)]], voices: 1, duck: true },
  'bonus.big': { bus: 'notice', label: '1号機 BIG 開始', takes: [[t('jg-big', -2)], [t('jg-big-alt', -2)]], voices: 1, duck: true },
  'bonus.reg': { bus: 'notice', label: '1号機 REG 開始', takes: [[t('jg-reg', -2)], [t('jg-reg-alt', -2)]], voices: 1, duck: true },
  'bonus.end': { bus: 'notice', label: 'ボーナス・AT 終了', takes: [[t('jg-end', -4)], [t('jg-end-alt', -4)]], voices: 1 },
  // --- machine 2 presentation (names follow presentation's LeverShow / Outcome / Stage)
  'fx.lantern': { bus: 'notice', label: 'レバー予告：ランタン', takes: [[t('fx-lantern', -8)]], voices: 1 },
  'fx.rock': { bus: 'notice', label: 'レバー予告：落石', takes: [[t('fx-rock', -6)]], voices: 1 },
  'fx.quake': { bus: 'notice', label: 'レバー予告：地響き', takes: [[t('fx-quake', -2)]], voices: 1, duck: true },
  'fx.pick0': { bus: 'notice', label: 'レバー予告：つるはし（白）', takes: [[t('m2-pick0')]], voices: 1, duck: true },
  'fx.pick1': { bus: 'notice', label: 'レバー予告：つるはし（青）', takes: [[t('m2-pick1')]], voices: 1, duck: true },
  'fx.pick2': { bus: 'notice', label: 'レバー予告：つるはし（黄）', takes: [[t('m2-pick2')]], voices: 1, duck: true },
  'fx.pick3': { bus: 'notice', label: 'レバー予告：つるはし（赤）', takes: [[t('m2-pick3')]], voices: 1, duck: true },
  'fx.pick4': { bus: 'notice', label: 'レバー予告：つるはし（金）', takes: [[t('m2-pick4')]], voices: 1, duck: true },
  'fx.pick5': { bus: 'notice', label: 'レバー予告：つるはし（虹）', takes: [[t('m2-pick5')]], voices: 1, duck: true },
  ore: { bus: 'notice', label: '第1停止：鉱石ランプ（赤は高い）', takes: [[t('fx-ore', -6)]], voices: 1 },
  flash: { bus: 'notice', label: '第3停止：紅玉フラッシュ', takes: [[t('m2-flash')]], voices: 1, duck: true },
  rumble: { bus: 'notice', label: '前兆に入る（地鳴り）', takes: [[t('fx-quake', -6, 0.8)]], voices: 1 },
  hold: { bus: 'notice', label: '結果の前の消灯（当落で同じ音。曲も止まる）', takes: [[t('m2-hold')]], voices: 1 },
  goOn: { bus: 'notice', label: '連続演出が続く', takes: [[t('m2-goon')]], voices: 1, duck: true },
  fail: { bus: 'notice', label: '失敗（前兆・CZ）', takes: [[t('el-fail', -6)], [t('el-fail-alt', -6)]], voices: 1, duck: true },
  'cz.start': { bus: 'notice', label: 'CZ 開始', takes: [[t('m2-cz')]], voices: 1, duck: true },
  win: { bus: 'notice', label: 'CZ 成功', takes: [[t('m2-czwin')]], voices: 1, duck: true },
  'at.start': { bus: 'notice', label: 'AT 開始', takes: [[t('m2-direct')]], voices: 1, duck: true },
  ceiling: { bus: 'notice', label: '天井', takes: [[t('m2-ceiling')]], voices: 1, duck: true },
  add: { bus: 'notice', label: '上乗せ', takes: [[t('m2-add')]], voices: 1, duck: true },
  'add.big': { bus: 'notice', label: '上乗せ（大・虹）', takes: [[t('m2-add100')]], voices: 1, duck: true },
  notice: { bus: 'notice', label: 'AT 中の先告知', takes: [[t('el-notice', -4)]], voices: 1, duck: true },
  'notice.rainbow': { bus: 'notice', label: 'AT 中の先告知・継続ジャッジ（虹）', takes: [[t('m2-rainbow')]], voices: 1, duck: true },
  cont: { bus: 'notice', label: 'セット継続', takes: [[t('m2-cont')]], voices: 1, duck: true },
  limit: { bus: 'notice', label: '有利区間の上限到達', takes: [[t('m2-limit')]], voices: 1, duck: true },
  nav: { bus: 'notice', label: '押し順ナビ', takes: [[t('el-nav', -8)], [t('el-nav-alt', -8)]], voices: 1 },
  confirm: { bus: 'op', label: '音量の確認音', takes: [[t('el-confirm', -4)]], voices: 1 },
  // --- music (candidates; docs/research/sound-assets.md). 1号機 has music only during bonuses.
  'bgm.normal': { bus: 'music', label: '曲：2号機 通常時', takes: [[t('music/b1-crystal-cave')], [t('music/b2-deep-humidity')], [t('music/i-night-cave')]], voices: 1, loop: true },
  'bgm.pre': { bus: 'music', label: '曲：2号機 前兆', takes: [[t('music/b7-suspense')], [t('music/b5-dark-shrine')], [t('music/b4-insistent')]], voices: 1, loop: true },
  'bgm.cz': { bus: 'music', label: '曲：2号機 CZ', takes: [[t('music/b5-dark-shrine')], [t('music/b4-insistent')], [t('music/b7-suspense')]], voices: 1, loop: true },
  'bgm.at': { bus: 'music', label: '曲：2号機 AT', takes: [[t('music/b8-pixel-sprinter')], [t('music/b10-the-rush')], [t('music/i-cloud-dancer')]], voices: 1, loop: true },
  'bgm.big': { bus: 'music', label: '曲：1号機 BIG 中', takes: [[t('music/b10-the-rush')], [t('music/b8-pixel-sprinter')], [t('music/i-cloud-dancer')]], voices: 1, loop: true },
  'bgm.reg': { bus: 'music', label: '曲：1号機 REG 中', takes: [[t('music/b8-pixel-sprinter')], [t('music/b10-the-rush')], [t('music/i-cloud-dancer')]], voices: 1, loop: true },
} satisfies Record<string, CueDef>;

export type CueId = keyof typeof BANK;
/** what the music follows: the visible state (bonus, LCD stage), never hidden internals */
export type Scene = 'normal' | 'pre' | 'cz' | 'at' | 'big' | 'reg' | null;
export const SCENE_CUE: Record<Exclude<Scene, null>, CueId> = { normal: 'bgm.normal', pre: 'bgm.pre', cz: 'bgm.cz', at: 'bgm.at', big: 'bgm.big', reg: 'bgm.reg' };
export const CUES = Object.keys(BANK) as CueId[];

// Zero-based sound-lab export. Unselected music stays silent until approved.
export const SELECTED: Partial<Record<CueId, number>> = {
  'bet.medal': 1, lever: 0, start: 0, 'pay.medal': 1, 'fx.rock': 0,
  'bgm.pre': 0, 'bgm.big': 1, 'bgm.reg': 1, 'bgm.at': 0,
};

/** all files a bank (with the lab's picks) needs */
export const filesOf = (picks: Partial<Record<CueId, number>>): string[] => {
  const s = new Set<string>();
  for (const id of CUES) {
    const index = picks[id] ?? SELECTED[id];
    if ('loop' in BANK[id] && index === undefined) continue;
    for (const tk of BANK[id].takes[index ?? 0] ?? BANK[id].takes[0]) s.add(tk.file);
  }
  return [...s];
};
