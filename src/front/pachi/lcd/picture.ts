import * as T from 'three';
import type { Draw } from '../../../engine/pachi/game.ts';
import { PachiShow, type Spin } from '../../../engine/pachi/show.ts';
import type { Shaders } from '../../shaders.ts';
import { Baked } from './bake.ts';
import { COVERED } from './change.ts';
import { Figures } from './figures.ts';
import { Finish } from './finish.ts';
import { Sea } from './sea.ts';
import { STAGES, Voyage } from './stages.ts';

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

  constructor(seed: number, calm: boolean) {
    this.calm = calm;
    this.show = new PachiShow(seed);
    this.voyage = new Voyage(seed);
    this.sea = new Sea(calm, this.baked);
    this.figures = new Figures(calm, this.sea.air, this.baked);
    // what stands before the first draw: no line of equal figures
    this.spin = { figures: [3, 7, 5], stops: [0, 0, 0], ms: 0, reach: false };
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

  ask(shaders: Shaders) {
    for (const v of this.baked.views()) shaders.ask(v);
    this.sea.ask(shaders, this.rough);
    shaders.ask({ what: this.figures.scene, camera: this.figures.camera, target: this.rough });
    for (const v of this.finish.views(this.target)) shaders.ask(v);
  }

  start(draw: Draw, now: number): Spin {
    this.from = this.spin.figures;
    this.spin = this.show.start(draw);
    this.at = now;
    this.running = true;
    // the ship may have come to another place: this follows from the count of draws alone (stages.ts)
    if (this.voyage.next()) {
      if (this.calm) this.setStage(this.voyage.at);
      else {
        this.next = this.voyage.at;
        this.closing = now;
        this.figures.change.begin(now);
      }
    }
    return this.spin;
  }
  stop() {
    this.running = false;
  }

  /** a coarser picture when the device cannot draw everything in time (../../pace.ts); it is empty until drawn again */
  setScale(s: number) {
    const [w, h] = [Math.round(LCD_W * s), Math.round(LCD_H * s)];
    for (const t of [this.target, this.rough]) t.setSize(w, h);
    this.finish.size(w, h);
  }

  /** the picture with other figures standing in it, for the neighbours' photographs: each at another place */
  still(renderer: T.WebGLRenderer, figures: [number, number, number], now: number) {
    const own = this.spin;
    this.spin = { ...own, figures };
    this.setStage((this.voyage.at + 1 + (Math.floor(now / 60000) % 2)) % STAGES.length);
    this.draw(renderer, now, 0);
    this.spin = own;
    this.setStage(this.voyage.at);
  }

  draw(renderer: T.WebGLRenderer, now: number, held: number) {
    this.figures.update(now, this.spin, now - this.at, this.from, held, this.running, this.sea.glow);
    if (this.next >= 0 && now - this.closing >= COVERED) this.setStage(this.next, now);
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
