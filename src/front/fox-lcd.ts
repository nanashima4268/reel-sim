import type * as THREE from 'three';
import type { FoxLever, FoxOutcome, MaskStep } from '../engine/show-m3.ts';
import type { Cabinet } from './cabinet.ts';
import { FoxPicture } from './fox-depth.ts';
import { FoxScreen, type FoxView } from './fox-screen.ts';

/** how long the mask stays closed after an announcement */
const HOLD_MS = 1500;
/** a チャンスアップ: how far the boards knock inwards, and when they turn back (design values) */
const KNOCK = 0.3;
const KNOCK_MS = 170;
/** where the boards stop before a result (docs/specs/presentation-m3.md): one side, or both with a narrow gap */
const STEP_AT: Record<MaskStep, [number, number]> = { none: [0, 0], half: [1, 0], gap: [0.86, 0.86] };

/**
 * Machine #3's LCD and mask boards: the picture (FoxScreen) on the cabinet's LCD canvas, and the boards moved as the
 * presentation lottery decided. It is told only what the player is being told.
 */
export class FoxLcd {
  readonly screen: FoxScreen;
  readonly picture: FoxPicture;
  private shown: THREE.Texture;
  private readonly cab: Cabinet;
  private closedAt = -1e9;
  private reopen = false;
  private knockedAt = 1e18;
  /** a result in progress: the boards wait at `step` until `at`, then close (win) or go back */
  private pending: { at: number; win: boolean } | null = null;
  /** the screen keeps the stage it showed until a result's pause is over: the lottery has already moved on */
  private freeze = 0;
  private last: FoxView | null = null;
  /** where the boards were last sent, and who hears them move (the motor sound) */
  private at: [number, number] = [0, 0];
  private readonly onMove?: () => void;

  constructor(cab: Cabinet, onMove?: () => void) {
    this.cab = cab;
    this.onMove = onMove;
    this.screen = new FoxScreen(cab.lcd!.canvas);
    this.picture = new FoxPicture(this.screen, matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.shown = cab.lcd!.texture;
  }

  private move(l: number, r: number, now: number) {
    if (l !== this.at[0] || r !== this.at[1]) this.onMove?.();
    this.at = [l, r];
    this.cab.mask!.move(l, r, now);
  }

  lever(now: number, l: FoxLever) {
    this.screen.lever(now, l);
    if (l.close) this.announce(now);
  }

  stop(now: number, n: number) {
    this.screen.stop(now, n);
  }

  /** a チャンスアップ: both boards knock inwards and go back. Never while a result is coming */
  knock(now: number) {
    if (this.pending || this.reopen) return;
    this.move(KNOCK, KNOCK, now);
    this.knockedAt = now;
  }

  /** a win told now: the boards close at once */
  announce(now: number) {
    this.pending = null;
    this.closedAt = now;
    this.reopen = true;
    this.move(1, 1, now);
  }

  /** a result: the boards go to its step, and after its pause close (a win) or go back; the screen shows it */
  outcome(now: number, o: FoxOutcome, end?: { sets: number; games: number; net: number }) {
    this.screen.outcome(now, o, end);
    if ('hold' in o) this.freeze = Math.max(this.freeze, now + o.hold);
    const win = o.kind === 'preWin' || o.kind === 'cont' || o.kind === 'artWin' || o.kind === 'bonus';
    if (o.kind === 'preWin' || o.kind === 'cont' || (o.kind === 'preFail' && !o.quiet) || o.kind === 'end') {
      this.move(...STEP_AT[o.step], now);
      this.pending = { at: now + o.hold, win };
    } else if (o.kind === 'artWin' || (o.kind === 'bonus' && o.at === 'stop')) this.pending = { at: now + o.hold, win: true };
  }

  tick(now: number, view: FoxView) {
    const p = this.pending;
    if (now - this.knockedAt >= KNOCK_MS) {
      this.knockedAt = 1e18;
      if (!p && !this.reopen) this.move(0, 0, now);
    }
    if (p && now >= p.at) {
      this.pending = null;
      if (p.win) this.announce(now);
      else this.move(0, 0, now);
    }
    if (this.reopen && now - this.closedAt >= HOLD_MS) {
      this.reopen = false;
      this.move(0, 0, now);
    }
    const v = now < this.freeze && this.last ? { ...view, stage: this.last.stage, art: this.last.art } : view;
    this.last = v;
    if (this.picture.draw(this.cab.renderer, now, v)) {
      const lcd = this.cab.lcd!;
      const tex = this.picture.solid ? this.picture.target.texture : lcd.texture;
      if (tex !== this.shown) {
        this.shown = tex;
        lcd.setTexture(tex);
        this.cab.mask!.light(tex);
      }
      if (!this.picture.solid) lcd.update();
    }
    this.cab.mask!.tick(now);
  }
}
