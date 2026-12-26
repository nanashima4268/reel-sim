import * as T from 'three';
import type { Draw, Foresight } from '../../../engine/pachi/game.ts';
import { BEATS, type Look, type OmenTable } from '../../../engine/pachi/omen.ts';
import { PachiShow, QUIET, type Spin } from '../../../engine/pachi/show.ts';
import type { Shaders } from '../../shaders.ts';
import { Baked } from './bake.ts';
import { COVERED } from './change.ts';
import { Figures } from './figures.ts';
import { LAMP_HUES } from './lamps.ts';
import { Finish } from './finish.ts';
import { Sea } from './sea.ts';
import { type Quiet, slowly } from './slowly.ts';
import { AHEAD, Voyage } from './stages.ts';

export const LCD_W = 1040;
export const LCD_H = 764;

/** The LCD of machine p1 as a texture: the sea, and the figures of the draw over it. */
export class PachiLcd {
  readonly target = new T.WebGLRenderTarget(LCD_W, LCD_H, { depthBuffer: false });
  private readonly rough = new T.WebGLRenderTarget(LCD_W, LCD_H);
  private readonly baked = new Baked();
  private readonly sea: Sea;
  private readonly figures: Figures;
  private readonly finish: Finish;
  private readonly calm: boolean;
  private readonly show: PachiShow;
  private readonly voyage: Voyage;
  private spin: Spin;
  private from: [number, number, number] = [3, 7, 5];
  private at = -1e6;
  private running = false;
  /** the place behind the curtain that is closing, and when it began to; -1: none */
  private next = -1;
  private closing = 0;
  /** the last order of the engine telegraph and the one given in this draw; the ship runs full ahead */
  private order = 0;
  private ahead = false;
  /** what the warnings throw on the machine round the display: a colour and its strength, and how far its own lamps go dark */
  readonly light = { hue: new T.Color(), much: 0, dark: 0 };

  constructor(omens: OmenTable, seed: number, calm: boolean) {
    this.calm = calm;
    this.show = new PachiShow(omens, seed);
    this.voyage = new Voyage(seed);
    this.sea = new Sea(calm, this.baked);
    this.figures = new Figures(calm, this.sea.air, this.baked);
    // what stands before the first draw: no line of equal figures
    this.spin = { figures: [3, 7, 5], stops: [0, 0, 0], ms: 0, reach: false, omen: QUIET };
    for (const t of [this.target, this.rough]) t.texture.colorSpace = T.SRGBColorSpace;
    this.target.texture.anisotropy = 4;
    this.finish = new Finish(this.rough.texture, this.sea.air.u.sky);
    this.finish.size(LCD_W, LCD_H);
    this.sea.set(this.voyage.at);
    this.figures.hud.arrive(this.voyage.at, -1e9);
  }

  /** the place at once, without a curtain */
  setStage(i: number, now = -1e9) {
    this.next = -1;
    this.sea.set(i);
    this.figures.hud.arrive(i, now);
    this.figures.captain.arrive(i, now);
  }

  load = (base = './lcd/') => Promise.all([this.sea.load(base).catch(() => undefined), this.figures.load(base).catch(() => undefined), this.figures.hud.load()]);

  /**
   * What can wait until the machine is played: the captain, then the pictures of the warnings, one after another. Without them
   * the lanterns still change; the warning's own pictures are left out.
   */
  async later(quiet: Quiet, base = './lcd/') {
    const get = (name: string) => slowly(`${base}${name}.webp`, quiet);
    await this.figures.captain.load(base);
    await this.figures.warnings.load(get);
    this.sea.ship.ahead(await get(`aurora-ship-${AHEAD}`));
    this.full = true;
  }
  private full = false;

  ask(shaders: Shaders) {
    for (const v of this.baked.views()) shaders.ask(v);
    this.sea.ask(shaders, this.rough);
    shaders.ask({ what: this.figures.scene, camera: this.figures.camera, target: this.rough });
    for (const v of this.finish.views(this.target)) shaders.ask(v);
  }

  /** draws once, while the page is still loading, what only a warning shows: its first drawing would stop the play for a second */
  async first(shaders: Shaders, tell: (share: number) => void) {
    const { scene, camera } = this.figures, hidden: T.Object3D[] = [];
    scene.traverse((o) => void (o.visible || hidden.push(o)));
    for (const o of hidden) o.visible = true;
    await shaders.draw({ what: scene, camera, target: this.rough }, tell).finally(() => hidden.forEach((o) => (o.visible = false)));
  }

  /** a ball is held: `f` is for the look-ahead alone; tells the look it comes in with */
  hold(f: Foresight | null, now: number): Look {
    const look = this.show.hold(f);
    this.figures.shelf.hold(look, now);
    return look;
  }
  /** a win: nothing is foretold of the balls that wait */
  won() {
    this.show.won();
    this.figures.shelf.plain();
  }

  start(draw: Draw, now: number): Spin {
    this.from = this.spin.figures;
    this.spin = this.show.start(draw);
    this.figures.shelf.start(this.spin.omen, now);
    this.at = now;
    this.running = true;
    this.order = this.spin.omen.step ? this.spin.omen.step - 1 : 0;
    // the ship may have come to another place: this follows from the count of draws alone (stages.ts)
    if (this.voyage.next()) {
      // with a warning under way the captain does not come to look: the place changes behind it
      if (this.calm || this.spin.omen.step) this.setStage(this.voyage.at);
      else {
        this.next = this.voyage.at;
        this.closing = now;
        this.figures.change.begin(now);
      }
    }
    return this.spin;
  }
  stop(now: number) {
    this.running = false;
    this.figures.shelf.stop(now);
    this.order = this.spin.omen.fails ? 0 : this.spin.omen.step % 3;
    if (!this.ahead) return;
    // she slows down again
    this.ahead = false;
    if (this.calm) return this.setStage(this.voyage.at, now);
    this.next = this.voyage.at;
    this.closing = now;
    this.figures.change.begin(now);
  }

  /** a coarser picture when the device cannot draw everything in time (../../pace.ts); it is empty until drawn again */
  setScale(s: number) {
    const [w, h] = [Math.round(LCD_W * s), Math.round(LCD_H * s)];
    for (const t of [this.target, this.rough]) t.setSize(w, h);
    this.finish.size(w, h);
  }

  /** `held`: how many balls wait */
  draw(renderer: T.WebGLRenderer, now: number, held: number) {
    const { omen } = this.spin, t = now - this.at;
    this.figures.shelf.match(held, now);
    if (this.running && omen.step && t >= omen.at + BEATS.struck) this.order = omen.fails ? 0 : omen.step;
    // behind the breaking ice she comes to the sea of full ahead
    if (this.running && this.full && !this.ahead && omen.step === 3 && !omen.fails && t >= omen.at + BEATS.through) {
      this.ahead = true;
      this.setStage(AHEAD);
    }
    this.figures.update(now, this.spin, t, this.from, this.order, this.ahead, this.running, this.sea.glow);
    if (this.next >= 0 && now - this.closing >= COVERED) this.setStage(this.next, -1e9);
    const { glow } = this.figures.warnings, { flare } = this.figures.shelf;
    this.light.dark = glow.dark;
    // the frame joins in the greater changes; full ahead keeps it burning low
    const lamp = flare.much * (flare.look >= 4 ? 0.85 : flare.look >= 2 ? 0.45 : 0);
    if (glow.much >= lamp) (this.light.hue.copy(glow.hue), (this.light.much = glow.much));
    else (this.light.hue.copy(LAMP_HUES[flare.look]), (this.light.much = lamp));
    if (this.ahead && this.light.much < 0.5) (this.light.hue.set('#ff4a10'), (this.light.much = 0.42 + 0.08 * Math.sin(now / 240)));
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.autoClear = false;
    this.baked.draw(renderer);
    this.sea.update(now, this.rough.height);
    this.sea.draw(renderer, this.rough);
    renderer.clearDepth();
    renderer.render(this.figures.scene, this.figures.camera);
    this.finish.draw(renderer, this.target);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
  }
}
