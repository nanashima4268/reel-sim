import * as T from 'three';
import { dice } from './dice.ts';
import type { Shaders } from '../../shaders.ts';
import type { Baked } from './bake.ts';
import { berg, floe, skirt, splinter } from './floes.ts';
import { at } from './parts.ts';
import { Ship } from './ship.ts';
import { Sky } from './sky.ts';
import { flying } from './spray.ts';
import { AHEAD, Air, PLACES } from './stages.ts';
import { flip, iceMaterial } from './toon.ts';
import { skirtMaterial, waterMaterial } from './water.ts';

/** The normal state's place: the ship breaks her way through a frozen sea in the polar night. The scene is hers: she lies still at its middle and the ice goes by. */
const SPEED = 4.6;
const WIDE = 170;
/** the water's mirror is this much coarser than the picture */
const GLASS = 0.42;

interface Lump { x: number; z: number; s: [number, number, number]; r: number }

export class Sea {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(36, 272 / 200, 1, 6000);
  readonly air = new Air();
  /** the figures' colours, which the water carries: left, middle, right */
  readonly glow = [new T.Color(0, 0, 0), new T.Color(0, 0, 0), new T.Color(0, 0, 0)];
  readonly ship: Ship;
  private readonly sky: Sky;
  private readonly glass = new T.WebGLRenderTarget(4, 4);
  private readonly ice: T.ShaderMaterial;
  private readonly water: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  private readonly lumps: { mesh: T.InstancedMesh; under?: T.InstancedMesh; list: Lump[] }[] = [];
  private readonly shards: T.InstancedMesh;
  private readonly bits: { a: number; b: number; c: number }[] = [];
  /** what the water does not mirror */
  private readonly dry: T.Object3D[];
  private readonly far = { value: new T.Texture() as T.Texture };
  private readonly snow = { value: new T.Texture() as T.Texture };
  private readonly run = { value: 0 };
  private readonly calm: boolean;
  private place = 0;
  /** the sky has to be painted anew */
  private stale = true;

  constructor(calm: boolean, baked: Baked) {
    this.calm = calm;
    const { scene, air } = this;
    this.glass.texture.colorSpace = T.SRGBColorSpace;
    this.sky = new Sky(air, baked, this.far);
    scene.add(this.sky.mesh);
    this.ship = new Ship(air, baked);
    scene.add(this.ship.group);

    this.ice = iceMaterial(air, baked, this.snow);
    this.ice.uniforms.beamFrom.value = this.ship.beamFrom;
    this.ice.uniforms.beamTo.value = this.ship.beamTo;
    const under = skirtMaterial(air, baked);
    const rnd = dice(20262);
    /** the ship's own way stays clear, and the middle distance before her too */
    const place = (n: number, z: () => number, size: () => [number, number, number]) => Array.from({ length: n }, (): Lump => ({ x: (rnd() - 0.5) * WIDE, z: z(), s: size(), r: rnd() * 7 }));
    const side = () => (rnd() < 0.5 ? -1 : 1);
    for (let k = 0; k < 4; k++) {
      const { ice, rim } = floe(rnd);
      const list = place(17, () => side() * (8.5 + rnd() ** 1.6 * 50), () => { const s = 1.6 + rnd() * 3.0; return [s, 0.55 + rnd() * 0.65, s]; });
      const mesh = new T.InstancedMesh(ice, this.ice, list.length);
      const ring = new T.InstancedMesh(skirt(rim), under, list.length);
      ring.renderOrder = 2;
      this.lumps.push({ mesh, under: ring, list });
    }
    for (let k = 0; k < 3; k++) {
      const list = place(9, () => side() * (46 + rnd() * 100), () => { const s = 9 + rnd() * 15; return [s, 4 + rnd() * 9, s]; });
      this.lumps.push({ mesh: new T.InstancedMesh(berg(rnd), this.ice, list.length), list });
    }
    for (const l of this.lumps) for (const m of [l.mesh, l.under]) if (m) (m.frustumCulled = false, scene.add(m));

    this.water = new T.Mesh(new T.PlaneGeometry(9000, 9000), waterMaterial(air, baked, this.snow, {
      glass: { value: this.glass.texture }, run: this.run, beamFrom: { value: this.ship.beamFrom }, beamTo: { value: this.ship.beamTo },
      glowL: { value: this.glow[0] }, glowM: { value: this.glow[1] }, glowR: { value: this.glow[2] },
    }));
    this.water.rotation.x = -Math.PI / 2;
    this.water.renderOrder = 1;
    scene.add(this.water);

    // --- where the bow breaks the ice
    // drawn last and without depth: the plane of the ship stands nearer than some of them, and they must not cut holes in the spray
    const loose = iceMaterial(air, baked, this.snow);
    loose.uniforms.beamFrom.value = this.ship.beamFrom;
    loose.uniforms.beamTo.value = this.ship.beamTo;
    loose.transparent = true;
    loose.depthWrite = false;
    this.shards = new T.InstancedMesh(splinter(), loose, 130);
    this.shards.renderOrder = 31;
    this.shards.frustumCulled = false;
    scene.add(this.shards);
    for (let i = 0; i < 130; i++) this.bits.push({ a: rnd(), b: rnd(), c: rnd() });
    const fly = flying(air, { value: calm ? 0 : 1 });
    scene.add(fly);
    this.dry = [this.water, fly, this.shards, ...this.lumps.flatMap((l) => (l.under ? [l.under] : []))];
  }

  set(i: number) {
    this.place = i;
    this.air.set(i);
    this.ship.set(i);
    this.camera.fov = PLACES[i].fov;
    this.camera.updateProjectionMatrix();
    this.stale = true;
  }

  /** the pictures: the far mountains and the floes' snow */
  async load(base: string) {
    const get = async (name: string) => {
      const map = await new T.TextureLoader().loadAsync(`${base}${name}.webp`);
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 8;
      return map;
    };
    const [far, ice] = await Promise.all([get('aurora-far'), get('aurora-ice'), this.ship.load(get)]);
    far.wrapS = T.MirroredRepeatWrapping;
    ice.wrapS = ice.wrapT = T.RepeatWrapping;
    this.far.value = far;
    this.snow.value = ice;
    this.stale = true;
  }

  ask(shaders: Shaders, target: T.WebGLRenderTarget) {
    shaders.ask(this.sky.view());
    shaders.ask({ what: this.scene, camera: this.camera, target });
  }

  update(now: number, height: number) {
    const t = now / 1000, k = this.calm ? 0 : 1;
    const { camera } = this, place = PLACES[this.place];
    this.air.u.time.value = t % 3600;
    this.run.value = (k * t * SPEED * (this.place === AHEAD ? 3.4 : 1)) % 1000;
    const [w, h] = [Math.round(height * 1.36 * GLASS), Math.round(height * GLASS)];
    if (this.glass.height !== h) this.glass.setSize(w, h);
    camera.position.set(place.eye[0] + 1.7 * k * Math.sin(t * 0.47), place.eye[1] + 0.50 * k * Math.sin(t * 0.80), place.eye[2] + 1.7 * k * Math.sin(t * 0.33));
    camera.lookAt(...place.to);
    camera.rotateZ(0.011 * k * Math.sin(t * 0.55));
    camera.updateMatrixWorld();
    this.ship.update(t, this.calm, camera);
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), p = new T.Vector3(), s = new T.Vector3();
    for (const { mesh, under, list } of this.lumps) {
      list.forEach((f, i) => {
        const x = ((((f.x - this.run.value * 1) % WIDE) + WIDE * 1.5) % WIDE) - WIDE / 2;
        const sway = under ? k * Math.sin(t * 0.8 + f.r * 3) : 0;
        e.set(0.018 * sway, f.r, 0.02 * (under ? k * Math.sin(t * 0.6 + f.r) : 0));
        mesh.setMatrixAt(i, m.compose(p.set(x, 0.03 * sway, f.z), q.setFromEuler(e), s.set(...f.s)));
        under?.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (under) under.instanceMatrix.needsUpdate = true;
    }
    const near = Math.sign(camera.position.z);
    this.bits.forEach(({ a, b, c }, i) => {
      const life = this.calm ? c : (c + t * (0.26 + 0.22 * b)) % 1;
      const out = a * a;
      const z = (0.2 + 2.8 * out ** 0.65 + life * (1.2 + 1.8 * b)) * (i % 4 ? near : -near);
      const up = (0.4 + 2.3 * (1 - out) * b) * 4 * life * (1 - life) - 0.3;
      const size = (0.22 + 0.85 * b ** 3) * (0.55 + Math.min(1, 5 * (1 - life)) * 0.45);
      this.shards.setMatrixAt(i, at(17.3 - out * 10 - life * 3.4, up, z, a * 7 + life * 5 * (b - 0.5), b * 9, c * 8 + life * 4 * (a - 0.5), size));
    });
    this.shards.instanceMatrix.needsUpdate = true;
  }

  draw(renderer: T.WebGLRenderer, target: T.WebGLRenderTarget) {
    if (this.stale) {
      this.stale = false;
      this.sky.draw(renderer);
    }
    // the water's mirror: the same scene upside down, without the water and what flies over it
    flip.value = -1;
    for (const o of this.dry) o.visible = false;
    renderer.setRenderTarget(this.glass);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    flip.value = 1;
    for (const o of this.dry) o.visible = true;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
  }
}
