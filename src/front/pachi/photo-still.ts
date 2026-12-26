/**
 * What stands still of the photographed machine, worked out once for a view and kept: which light falls on every place of
 * the screen from the hall and from each group of lamps (photo-shader.ts). A frame then only adds the lamps up in the colours
 * they have now, which costs a tenth of asking every camera again (docs/plans/aurora-photo.md).
 * While the view moves it is worked out anew in every frame, as finely as the device keeps up with; once it rests, in full, and
 * from then on a strip a frame is taken again from a little beside, until every edge is the mean of eight.
 */
import * as T from 'three';
import type { Paints, Uniforms } from './photo-shader.ts';

/** numbers kept of a place, four a picture (LAID in photo-shader.ts); every WebGL2 device draws four pictures at once */
export const KEPT = 4;
const STRIPS = 6;
/** the places within a pixel a place is seen from, the middle first (Halton's sequence, 2 and 3; a little closer together than a pixel is wide, which keeps small letters firm) */
const BESIDE = [[0, 0], [-0.2, 0.13], [0.2, -0.31], [-0.3, -0.04], [0.1, 0.22], [-0.1, -0.22], [0.3, 0.04], [-0.35, 0.31]];
const LEAST = 0.5;
/** ms a view has to stand still for its full picture: a finger that moves is not heard of in every frame */
const REST = 90;

const pictures = (w: number, h: number, depthTexture?: T.DepthTexture) =>
  new T.WebGLRenderTarget(w, h, { count: KEPT, type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false, depthBuffer: true, ...(depthTexture && { depthTexture }) });

export class Still {
  /** the shapes that stand still, in the materials that write what is kept */
  readonly scene = new T.Scene();
  /** what the frame shows of them */
  readonly shown: T.Mesh;
  readonly kept: T.WebGLRenderTarget;
  /** for tools: all at once instead of strip by strip */
  whole = false;
  /** how fine the picture of a moving view is, in each direction */
  scale = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 0.7 : 1;
  /** counts how often something was drawn, for tools */
  readonly drawn = { moving: 0, full: 0, strips: 0 };
  private readonly strip: T.WebGLRenderTarget;
  private readonly blend: T.RawShaderMaterial;
  private readonly quad: T.Mesh;
  private readonly eye = new T.PerspectiveCamera();
  private readonly flat = new T.OrthographicCamera();
  private readonly renderer: T.WebGLRenderer;
  private readonly own: Uniforms;
  private readonly view = new Float64Array(34).fill(NaN);
  /** the picture is only roughly there */
  private rough = true;
  /** how often each strip has been taken since the view or the pictures changed, and the next one's number */
  private readonly turns = new Array<number>(STRIPS).fill(0);
  private next = 0;
  private version = -1;
  private movedAt = -Infinity;
  private calledAt = 0;
  /** the display's own time between two frames, ms */
  interval = 1000 / 60;
  /** how many frames of a moving view were timed, how long they took, and how often in a row they came in time */
  private timed = 0;
  private took = 0;
  private fluent = 0;

  constructor(renderer: T.WebGLRenderer, paint: Paints) {
    this.renderer = renderer;
    const depth = new T.DepthTexture(4, 4, T.UnsignedIntType);
    this.kept = pictures(4, 4, depth);
    this.strip = pictures(4, 4);
    this.own = {
      kept: { value: this.kept.textures }, keptDepth: { value: depth },
      /** screen to picture, and its last pixel */
      part: { value: new T.Vector4(1, 1, 1, 1) }, back: { value: new T.Matrix4() },
    };
    this.shown = new T.Mesh(new T.PlaneGeometry(2, 2), paint.sum(this.own));
    this.shown.name = 'PHOTO.still';
    this.shown.frustumCulled = false;
    this.shown.renderOrder = -10;
    this.blend = paint.blend({ strip: { value: this.strip.textures }, from: { value: 0 } });
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.blend);
    this.quad.frustumCulled = false;
    this.scene.matrixWorldAutoUpdate = false;
  }

  get bytes() {
    return this.kept.width * this.kept.height * (KEPT * 8 + 4) + this.strip.width * this.strip.height * (KEPT * 8 + 4);
  }

  /** whether `camera` sees the same as before on a picture of this size */
  private same(camera: T.PerspectiveCamera, w: number, h: number) {
    let same = true;
    const now = [...camera.matrixWorldInverse.elements, ...camera.projectionMatrix.elements, w, h];
    now.forEach((v, i) => {
      if (this.view[i] !== v) (this.view[i] = v, (same = false));
    });
    return same;
  }

  /** whether the player is turning or moving the machine */
  get moving() {
    return performance.now() - this.movedAt < 200;
  }

  /** a moving view that comes late is drawn more coarsely, and finer again when it has kept up for a while */
  private follow(gap: number) {
    if (gap > 100) return;
    this.took += gap;
    if (++this.timed < 10) return;
    const late = this.took / this.timed > this.interval * 1.25;
    this.timed = this.took = 0;
    this.fluent = late ? 0 : this.fluent + 1;
    if (late) this.scale = Math.max(LEAST, this.scale * 0.85);
    else if (this.fluent >= 6 && this.scale < 1) (this.fluent = 0, (this.scale = Math.min(1, this.scale + 0.08)));
  }

  /**
   * Before a frame: brings what is kept up to date. `version`: another number when the pictures or the cameras that are looked
   * through have changed; `finer(scale)` sets how fine they are against a screen of that scale.
   */
  update(camera: T.PerspectiveCamera, w: number, h: number, version: number, finer: (scale: number) => void) {
    if (this.kept.width !== w || this.kept.height !== h) {
      this.kept.setSize(w, h);
      this.strip.setSize(w, Math.ceil(h / STRIPS));
    }
    const { renderer } = this;
    const same = this.same(camera, w, h), again = version !== this.version;
    this.version = version;
    // the same view of other pictures: strip by strip in the place of what is there
    if (again) this.turns.fill(0);
    const now = performance.now(), gap = now - this.calledAt;
    this.calledAt = now;
    if (!same) (this.follow(gap), (this.movedAt = now));
    else if (this.rough ? !this.whole && now - this.movedAt < REST : this.ready) return;
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    finer(1);
    if (!same || this.rough) {
      const s = same || this.whole ? 1 : this.scale;
      const [x, y] = [Math.round(w * s), Math.round(h * s)];
      if (s < 1) finer(s);
      this.kept.viewport.set(0, 0, x, y);
      this.kept.scissor.set(0, 0, x, y);
      this.kept.scissorTest = true;
      this.draw(this.eye.copy(camera, false), this.kept);
      this.own.part.value.set(x / w, y / h, x, y);
      this.own.back.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      this.rough = s < 1;
      this.turns.fill(1);
      this.drawn[s < 1 ? 'moving' : 'full']++;
      if (!this.whole) return;
    }
    do this.refine(camera, w, h);
    while (this.whole && !this.ready);
  }

  /** whether every edge is as smooth as it gets */
  get ready() {
    return !this.rough && this.turns.every((n) => n >= BESIDE.length);
  }

  private draw(eye: T.PerspectiveCamera, target: T.WebGLRenderTarget) {
    for (const o of this.scene.children) ((o as T.Mesh).material as T.RawShaderMaterial).uniformsNeedUpdate = true;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, eye);
  }

  private refine(camera: T.PerspectiveCamera, w: number, h: number) {
    const { renderer, strip, kept, eye, blend } = this;
    const n = this.next, turn = this.turns[n], high = strip.height, from = n * high;
    this.next = (n + 1) % STRIPS;
    this.turns[n]++;
    if (from >= h || turn >= BESIDE.length) return;
    const [dx, dy] = BESIDE[turn];
    // the strip of the picture, and a part of a pixel beside it
    const [sy, ty] = [h / high, (h - 2 * from) / high - 1];
    eye.copy(camera, false);
    eye.projectionMatrix.premultiply(new T.Matrix4().set(1, 0, 0, (2 * dx) / w, 0, sy, 0, ty + (2 * dy) / high, 0, 0, 1, 0, 0, 0, 0, 1));
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    this.draw(eye, strip);
    const up = Math.min(high, h - from);
    kept.viewport.set(0, from, w, up);
    kept.scissor.set(0, from, w, up);
    kept.scissorTest = true;
    blend.uniforms.from.value = from;
    blend.uniformsNeedUpdate = true;
    blend.blendAlpha = 1 / (turn + 1);
    renderer.autoClear = false;
    renderer.setRenderTarget(kept);
    renderer.render(this.quad, this.flat);
    renderer.autoClear = true;
    this.drawn.strips++;
  }
}
