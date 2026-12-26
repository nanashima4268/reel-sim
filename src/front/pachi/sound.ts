/**
 * What the pachinko machine plays, and when: files made by tools/synth/p1.py, and the balls computed by ball-sound.ts.
 * It hears only what the player can see: strikes, mouths, payouts, the figures on the LCD. It is never told what a held
 * ball or a draw is worth (docs/specs/sound.md).
 */
import type { Ball, Touch } from '../../engine/pachi/physics.ts';
import { BEATS, CALL as CAPTAIN, RED } from '../../engine/pachi/omen.ts';
import type { Spin } from '../../engine/pachi/show.ts';
import type { TableEvent } from '../../engine/pachi/table.ts';
import { audible, type Voice } from '../medal-sound.ts';
import { Mixer, type SoundBook, type Store } from '../mixer.ts';
import type { CueDef } from '../sound-bank.ts';
import { ballBank, boardStrike, cabinetRoom, counted, grab, type Key, leaves, press, shot, trayStrike } from './ball-sound.ts';
import type { TrayHit } from './tray-balls.ts';

/** the calls against the music: the figures' chime stands 6 dB over it (measured, docs/research/pachinko-ball-sound.md) */
const CALL = -3.5;
/** the balls against the electronic sounds: set by how far the nails stand out of the music in a recording of play */
const BALL_DB = 0;
/** the strikes of a frame are told together: this much later they are heard at the pace they happened */
const LAG_MS = 20;
/** with no draw for this long the music fades (provisional) */
const IDLE_MS = 30000;
/** a full tray is called again this often (provisional) */
const FULL_MS = 5000;

const one = (bus: CueDef['bus'], file: string, db: number, label: string, voices = 1): CueDef => ({ bus, label, takes: [[{ file: `p1-${file}`, db }]], voices });
// the tune is mostly quieter than its loudest part: 12 dB brings its middle to where the machines measured have theirs
export const P1_BANK = {
  start: one('notice', 'start', CALL, '始動口に入った', 2),
  side: one('notice', 'side', CALL, '賞球のある、ほかの口に入った', 2),
  go: one('notice', 'go', CALL, '図柄が回り始めた'),
  stop1: one('notice', 'stop1', CALL, '図柄が1つ止まった（長い回転）', 2),
  stop: one('notice', 'stop', CALL, '図柄がそろって止まった、または最後の1つが止まった'),
  reach: one('notice', 'reach', CALL, '左右が同じ図柄で止まった'),
  lend: one('op', 'lend', CALL, '玉貸を受け付けた'),
  deny: one('op', 'deny', CALL, '玉貸・返却を受け付けない'),
  full: one('notice', 'full', CALL, '下皿が満杯'),
  confirm: one('op', 'confirm', CALL, '音を出した'),
  // held balls and the warnings before them (docs/specs/pachinko.md)
  'in.1': one('notice', 'in-1', CALL, '点滅する保留が入った', 2),
  'in.2': one('notice', 'in-2', CALL, '青い保留が入った', 2),
  'in.3': one('notice', 'in-3', CALL, '緑より上の保留が入った', 2),
  'turn.1': one('notice', 'turn-1', CALL, '保留が青・緑に変わる', 2),
  'turn.2': one('notice', 'turn-2', CALL, '保留が赤に変わる'),
  'turn.3': one('notice', 'turn-3', CALL, '保留が金に変わる'),
  'turn.4': one('notice', 'turn-4', CALL, '保留が虹に変わる'),
  order: one('notice', 'order', CALL, 'テレグラフの画面が出る'),
  'order.0': one('notice', 'order-0', CALL, '針が停止へ落ちる'),
  'order.1': one('notice', 'order-1', CALL, '微速前進'),
  'order.2': one('notice', 'order-2', CALL, '半速前進'),
  'order.3': one('notice', 'order-3', CALL, '全速前進'),
  'ice.1': one('notice', 'ice-1', CALL, '船首が氷に当たる 1'),
  'ice.2': one('notice', 'ice-2', CALL, '船首が氷に当たる 2'),
  'ice.3': one('notice', 'ice-3', CALL, '船首が氷に当たる 3'),
  through: one('notice', 'through', CALL, '氷を突破する'),
  call: one('notice', 'call', CALL, '船長が探照灯をともさせる'),
  'bgm.normal': { bus: 'music', label: '通常時の曲', takes: [[{ file: 'music/p1-normal', db: 12 }]], voices: 1, loop: true },
  'bgm.ahead': { bus: 'music', label: '全速の曲', takes: [[{ file: 'music/p1-ahead', db: 12, rise: 0.02 }]], voices: 1, loop: true },
} satisfies Record<string, CueDef>;
type P1Cue = keyof typeof P1_BANK;
export const P1_FILES = Object.values(P1_BANK as Record<P1Cue, CueDef>).flatMap((d) => d.takes.flat().map((t) => t.file));

type Scene = 'normal' | 'ahead';
const BOOK: SoundBook<P1Cue, Scene> = {
  bank: P1_BANK,
  selected: { 'bgm.normal': 0, 'bgm.ahead': 0 },
  scenes: { normal: 'bgm.normal', ahead: 'bgm.ahead' },
  computedDb: BALL_DB,
  effects: () => P1_FILES.filter((f) => !f.startsWith('music/')),
};

/** how long the flame swells in the files of a changing lantern, ms (CHARGE in tools/synth/p1.py) */
const SWELL = 420;

export class PachiSound extends Mixer<P1Cue, Scene> {
  private heard = audible();
  /** what the figures still have to do, by performance.now() */
  private due: { at: number; cue: P1Cue; scene?: Scene }[] = [];
  private lastDraw = -Infinity;
  private drawing = false;
  private called = -Infinity;

  constructor(store?: Store) {
    super(BOOK, store);
  }
  protected impulse(rate: number) {
    return cabinetRoom(rate);
  }
  protected computed(rate: number) {
    return ballBank(rate);
  }
  /** `at`: when it happened, by performance.now() */
  private balls(list: Voice[], at: number) {
    if (list.length) this.voices(list, Math.max(0, at + LAG_MS - performance.now()) / 1000);
  }

  /** a ball touched something on the board; `gap`: from the board to the glass */
  touch(ball: Ball, what: Touch, speed: number, at: number, gap: number) {
    this.balls(boardStrike(what, speed, ball.x, ball.y, ball.z > gap / 2), at);
  }
  /** a ball in the trays; `end`: the end of the frame it was told in */
  tray(hit: TrayHit, end: number) {
    const at = end - hit.ago * 1000;
    if (this.heard({ id: 0, on: 'pan', flat: 0, speed: hit.speed / 1000, x: hit.x, at })) this.balls(trayStrike(hit.on, hit.speed, hit.x), at);
  }
  event(e: TableEvent, at: number, power: number) {
    if (e.t === 'shot') {
      this.log('shot');
      this.balls(shot(power), at);
    } else if (e.t === 'gone') {
      if (e.into !== 'foul') this.balls(leaves(e.ball.x, e.into !== 'out'), at);
    } else if (e.t === 'drained') this.balls(counted(), at);
    else if (e.t === 'pay') this.play(e.from === 'heso' ? 'start' : 'side');
  }

  /** a ball is held and comes in with this look (engine/pachi/omen.ts) */
  held(look: number) {
    if (look > 0) this.play(`in.${Math.min(3, look)}` as P1Cue);
  }

  /** the figures begin to turn, at performance.now() `at` */
  spin(s: Spin, at: number) {
    this.drawing = true;
    this.scene('normal');
    this.play('go');
    const [left, middle, right] = s.stops;
    const last = Math.max(left, middle, right);
    this.due = last === Math.min(left, middle, right) ? [] : [{ at: at + left, cue: 'stop1' }, { at: at + right, cue: s.reach ? 'reach' : 'stop1' }];
    this.due.push({ at: at + last, cue: 'stop' });
    // the look-ahead: what the screen shows, at the same moments
    const { omen } = s, from = at + omen.at;
    if (omen.step) {
      this.due.push({ at: from, cue: 'order' }, { at: from + BEATS.struck - 15, cue: (omen.fails ? 'order.0' : `order.${omen.step}`) as P1Cue });
      if (omen.step === 3 && !omen.fails) this.due.push(...BEATS.blows.map((b, i) => ({ at: from + b, cue: `ice.${i + 1}` as P1Cue })), { at: from + BEATS.through, cue: 'through', scene: 'ahead' });
    }
    for (const c of omen.changes) {
      if (c.how === 'act') this.due.push({ at: at + c.at - CAPTAIN, cue: 'call' });
      this.due.push({ at: at + c.at - SWELL, cue: `turn.${Math.max(1, c.to - RED + 2)}` as P1Cue });
    }
    this.due.sort((a, b) => a.at - b.at);
  }
  /** the draw is over */
  spun(at: number) {
    this.drawing = false;
    this.lastDraw = at;
    // full ahead ends with its draw, on the screen as well
    this.scene('normal');
  }

  key(key: Key, down = true) {
    this.voices(press(key, down));
  }
  /** the lending keys answer */
  answer(ok: boolean) {
    this.play(ok ? 'lend' : 'deny');
  }
  scoop(n: number) {
    this.log(`scoop${n}`);
    this.voices(grab(n));
  }

  tick(now: number, full: boolean) {
    // told one frame early, to the moment the figure rests
    while (this.due.length && this.due[0].at < now + 17) {
      const { at, cue, scene } = this.due.shift()!;
      if (scene) this.scene(scene);
      this.play(cue, { when: Math.max(0, at - now) / 1000 });
    }
    if (!this.drawing && now - this.lastDraw > IDLE_MS) this.scene(null);
    if (!full) this.called = -Infinity;
    else if (now - this.called > FULL_MS) {
      this.called = now;
      this.play('full');
    }
  }
}
