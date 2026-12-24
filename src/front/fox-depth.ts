/**
 * The finished picture of machine #3's LCD (docs/specs/presentation-m3.md): the solid scene, with FoxScreen's words over it.
 */
import * as THREE from 'three';
import type { FoxScene, World } from './fox-bits.ts';
import { FairStage, FairStreet } from './fox-fair.ts';
import { FoxWood } from './fox-wood.ts';
import { edgeMaterial } from './lcd/edges.ts';
import type { Shaders } from './shaders.ts';
import type { FoxScreen, FoxView } from './fox-screen.ts';

/** the solid scenes are drawn this much finer than the 2D screen: solid edges and carved lines show it */
const FINER = 1.5;

/**
 * The solid scene is drawn into a target; the canvas, then holding only the words, is laid over it and sent to the GPU only
 * when they changed. Without the pictures of the solid scenes the 2D canvas is everything.
 */
export class FoxPicture {
  readonly screen: FoxScreen;
  readonly target: THREE.WebGLRenderTarget;
  /** whether the last picture is in `target` (else in the canvas) */
  solid = false;
  private readonly worlds: Record<FoxScene['place'], World>;
  /** the solid scene alone; its edges are smoothed as it is copied under the words */
  private readonly rough: THREE.WebGLRenderTarget;
  private readonly words: THREE.DataTexture;
  /** the changed rows of the words on their way there; never a texture of its own on the GPU */
  private readonly part = new THREE.DataTexture();
  private readonly corner = new THREE.Vector2();
  /** the picture a dissolve starts from */
  private readonly old: THREE.WebGLRenderTarget;
  private readonly oldSheet: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly copy = new THREE.Scene();
  private fading = false;
  private readonly sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly front = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1, 1);

  constructor(screen: FoxScreen, calm = false) {
    this.screen = screen;
    const wood = new FoxWood(calm);
    this.worlds = { street: new FairStreet(calm), wood, masks: wood, stage: new FairStage(calm) };
    const { width, height } = screen.canvas;
    this.rough = new THREE.WebGLRenderTarget(Math.round(width * FINER), Math.round(height * FINER));
    this.rough.texture.colorSpace = THREE.SRGBColorSpace;
    // the mask boards read a blurred, small copy of the picture
    this.target = new THREE.WebGLRenderTarget(Math.round(width * FINER), Math.round(height * FINER), { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.target.texture.anisotropy = 4;
    this.words = new THREE.DataTexture(new Uint8ClampedArray(width * height * 4), width, height);
    this.words.flipY = true;
    this.words.colorSpace = THREE.SRGBColorSpace;
    this.words.generateMipmaps = false;
    this.words.minFilter = this.words.magFilter = THREE.LinearFilter;
    this.words.premultiplyAlpha = true;
    this.words.needsUpdate = true;
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.words, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false }));
    const under = new THREE.Mesh(this.sheet.geometry, edgeMaterial(this.rough.texture));
    this.sheet.renderOrder = 1;
    this.old = new THREE.WebGLRenderTarget(this.rough.width, this.rough.height, { depthBuffer: false });
    this.old.texture.colorSpace = THREE.SRGBColorSpace;
    const plain = { toneMapped: false, depthTest: false, depthWrite: false };
    this.oldSheet = new THREE.Mesh(this.sheet.geometry, new THREE.MeshBasicMaterial({ map: this.old.texture, transparent: true, ...plain }));
    this.oldSheet.renderOrder = 2;
    this.front.add(under, this.sheet, this.oldSheet);
    this.copy.add(new THREE.Mesh(this.sheet.geometry, new THREE.MeshBasicMaterial({ map: this.target.texture, ...plain })));
  }

  /** loads the pictures of the solid scenes; without them the 2D screen draws everything itself */
  async load(base = '/lcd/'): Promise<void> {
    try {
      await Promise.all([...new Set(Object.values(this.worlds))].map((w) => w.load(base)));
      this.screen.under = true;
    } catch {
      this.screen.under = false;
    }
  }

  /** start on the shaders of every place (shaders.ts); after `load`, which brings the places' parts */
  ask(shaders: Shaders) {
    if (this.screen.under) for (const w of new Set(Object.values(this.worlds))) shaders.ask({ what: w.scene, camera: w.camera, target: this.rough });
    shaders.ask({ what: this.front, camera: this.flat, target: this.target });
    shaders.ask({ what: this.copy, camera: this.flat, target: this.old });
  }

  /** draws every place once before play, so that shaders and textures are not made when it first appears */
  prepare(renderer: THREE.WebGLRenderer) {
    if (!this.screen.under) return;
    this.screen.ready();
    const s: FoxScene = { place: 'street', mood: 'deep', shake: [0, 0], since: 1e4, masks: null, stage: 'duel', duel: null };
    this.render(renderer, 0, s, 0.5);
    this.render(renderer, 0, { ...s, place: 'wood' }, 0);
    this.render(renderer, 0, { ...s, place: 'masks', masks: { gap: 70, push: 1, tint: '#ffffff' } }, 0);
    this.render(renderer, 0, { ...s, place: 'stage', duel: { white: 40, black: 40, whiteLeft: 1, blackLeft: 1, step: 1, glow: null } }, 0);
    this.fading = false;
  }

  /** returns whether there is a new picture */
  draw(renderer: THREE.WebGLRenderer, now: number, v: FoxView): boolean {
    if (!this.screen.frame(now, v)) return false;
    const s = this.screen.scene3;
    this.solid = !!s;
    this.sheet.visible = !this.screen.blank;
    if (s) this.render(renderer, now, s, this.screen.fade);
    return true;
  }

  private render(renderer: THREE.WebGLRenderer, now: number, s: FoxScene, fade: number) {
    const part = this.screen.blank ? null : this.screen.changes();
    if (part) {
      const { width, height } = this.words.image;
      this.part.image = { data: part.data, width, height: part.rows };
      renderer.copyTextureToTexture(this.part, this.words, null, this.corner.set(0, height - part.y - part.rows));
    }
    const world = this.worlds[s.place];
    world.update(now, s, this.target.height);
    const prev = renderer.getRenderTarget();
    if (fade > 0 && !this.fading) {
      // `target` still holds the picture before the change
      renderer.setRenderTarget(this.old);
      renderer.render(this.copy, this.flat);
    }
    this.fading = fade > 0;
    this.oldSheet.visible = fade > 0;
    this.oldSheet.material.opacity = fade;
    renderer.setRenderTarget(this.rough);
    renderer.render(world.scene, world.camera);
    renderer.setRenderTarget(this.target);
    renderer.render(this.front, this.flat);
    renderer.setRenderTarget(prev);
  }
}
