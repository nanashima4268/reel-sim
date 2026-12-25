import * as T from 'three';
import type { Draw } from '../../../engine/pachi/game.ts';
import { PachiShow, type Spin } from '../../../engine/pachi/show.ts';
import { edgeMaterial } from '../../lcd/edges.ts';
import type { Shaders } from '../../shaders.ts';
import { Figures } from './figures.ts';
import { Sea } from './sea.ts';

export const LCD_W = 1040;
export const LCD_H = 764;
/** the polar night as bright as real machines' screens in normal play (docs/research/pachinko-cabinet.md) */
const LIFT = 2.6;

/** The LCD of machine p1 as a texture: the sea, and the figures of the draw over it. */
export class PachiLcd {
  readonly target = new T.WebGLRenderTarget(LCD_W, LCD_H, { depthBuffer: false });
  private readonly rough = new T.WebGLRenderTarget(LCD_W, LCD_H);
  private readonly sea: Sea;
  private readonly figures: Figures;
  private readonly show: PachiShow;
  private readonly front = new T.Scene();
  private readonly flat = new T.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1, 1);
  private spin: Spin;
  private from: [number, number, number] = [3, 7, 5];
  private at = -1e6;
  private running = false;

  constructor(seed: number, calm: boolean) {
    this.show = new PachiShow(seed);
    this.sea = new Sea(calm);
    this.figures = new Figures(calm);
    // what stands before the first draw: no line of equal figures
    this.spin = { figures: [3, 7, 5], stops: [0, 0, 0], ms: 0, reach: false };
    for (const t of [this.target, this.rough]) t.texture.colorSpace = T.SRGBColorSpace;
    this.target.texture.anisotropy = 4;
    this.front.add(new T.Mesh(new T.PlaneGeometry(1, 1), edgeMaterial(this.rough.texture, LIFT)));
  }

  load = (base = './lcd/') => this.sea.load(base).catch(() => undefined);

  ask(shaders: Shaders) {
    shaders.ask({ what: this.sea.scene, camera: this.sea.camera, target: this.rough });
    shaders.ask({ what: this.figures.scene, camera: this.figures.camera, target: this.rough });
    shaders.ask({ what: this.front, camera: this.flat, target: this.target });
  }

  start(draw: Draw, now: number): Spin {
    this.from = this.spin.figures;
    this.spin = this.show.start(draw);
    this.at = now;
    this.running = true;
    return this.spin;
  }
  stop() {
    this.running = false;
  }

  /** a coarser picture when the device cannot draw everything in time (../../pace.ts); it is empty until drawn again */
  setScale(s: number) {
    for (const t of [this.target, this.rough]) t.setSize(Math.round(LCD_W * s), Math.round(LCD_H * s));
  }

  /** the picture with other figures standing in it, for the neighbours' photographs */
  still(renderer: T.WebGLRenderer, figures: [number, number, number], now: number) {
    const own = this.spin;
    this.spin = { ...own, figures };
    this.draw(renderer, now, 0);
    this.spin = own;
  }

  draw(renderer: T.WebGLRenderer, now: number, held: number) {
    this.figures.update(now, this.spin, now - this.at, this.from, held, this.running, this.sea.glow);
    this.sea.update(now, this.rough.height);
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.setRenderTarget(this.rough);
    renderer.autoClear = false;
    renderer.clear();
    renderer.render(this.sea.scene, this.sea.camera);
    renderer.clearDepth();
    renderer.render(this.figures.scene, this.figures.camera);
    renderer.setRenderTarget(this.target);
    renderer.render(this.front, this.flat);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
  }
}
