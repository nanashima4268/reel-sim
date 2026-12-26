import * as T from 'three';
import type { Baked } from './bake.ts';
import { AHEAD, Air, PLACES, SAILED } from './stages.ts';
import { ADD, flip } from './toon.ts';

/**
 * The ship (decision 0036). She is built and path-traced by tools/blender/lcd_ship.py, once from each place's camera and in
 * its light, and stands in the sea here as that picture on an upright plane: the water can mirror it, ice drifts before and
 * behind it, and it shifts rightly when the camera sways a little. She lies along x, bow at +x, the waterline at y = 0.
 */
const LAMP = new T.Vector3(1.1, 8.95, 0);
/** the lens: its radius, and how far before the lamp's pivot it stands */
const LENS = 1.75, REACH = 1.25;

export class Ship {
  readonly group = new T.Group();
  /** the searchlight's place and way in the scene, for what it shines on */
  readonly beamFrom = new T.Vector3();
  readonly beamTo = new T.Vector3(1, 0, 0);
  private readonly light = new T.Group();
  private readonly picture: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  private readonly halo: T.ShaderMaterial;
  private readonly maps: (T.Texture | null)[] = PLACES.map(() => null);
  private place = 0;

  constructor(air: Air, baked: Baked) {
    // --- the picture
    this.picture = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
      uniforms: { flip, map: { value: null }, look: { value: new T.Matrix4() }, crop: { value: new T.Vector4() }, sway: { value: new T.Matrix4() } },
      transparent: true, depthWrite: false, side: T.DoubleSide, premultipliedAlpha: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        uniform float flip; uniform mat4 look, sway; varying vec4 vS;
        void main() {
          vec4 p = modelMatrix * vec4(position, 1.0);
          vS = look * p;
          p = sway * p; p.y *= flip;
          gl_Position = projectionMatrix * viewMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; uniform vec4 crop; varying vec4 vS;
        void main() {
          vec2 u = vS.xy / vS.w * 0.5 + 0.5; u.y = 1.0 - u.y;
          u = (u - crop.xy) / (crop.zw - crop.xy);
          if (vS.w < 0.0 || u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) discard;
          vec4 c = texture2D(map, vec2(u.x, 1.0 - u.y));
          gl_FragColor = vec4(c.rgb, 1.0);
          #include <colorspace_fragment>
          // the target holds display values, and blends them so
          gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);
        }`,
    }));
    this.picture.frustumCulled = false;
    this.picture.renderOrder = 3;
    this.group.add(this.picture);

    // --- the light in the air before the searchlight, and round its glass
    const code = /* glsl */ `
      void main() {
        vec3 o = vec3(0.0);
        if (kind < 0.5) {
          float side = abs(dot(normalize(vN), normalize(vV)));
          float mist = texture2D(noise, vec2(vP.x * 0.022 - time * 0.03, vP.y * 0.05 + time * 0.006)).r;
          float fine = texture2D(noise, vec2(vP.x * 0.09 - time * 0.05 * wind, vP.y * 0.16)).b;
          float fade = exp(-vP.x * 0.050) * (0.85 + 1.5 * exp(-vP.x * 0.22)) * smoothstep(0.0, 0.9, vP.x) * smoothstep(46.0, 30.0, vP.x);
          float much = pow(side, 1.8) * fade * (0.40 + 0.95 * mist + 0.25 * snow * fine) * (0.62 + 0.25 * snow);
          o = mix(vec3(0.95, 0.30, 0.01), vec3(1.0, 0.54, 0.10), pow(side, 4.0)) * much;
          // it hides some of the blue behind it, or the sum of both would be white
          gl_FragColor = vec4(o, min(0.85, much * 0.95));
        } else {
          float r = length(vP.xy);
          o = vec3(1.0, 0.50, 0.14) * (0.26 * pow(max(0.0, 1.0 - r), 3.0) + 0.22 * exp(-abs(vP.y) * 60.0) * pow(max(0.0, 1.0 - abs(vP.x)), 2.5)) + vec3(1.0, 0.9, 0.7) * 0.30 * exp(-r * r * 120.0);
          gl_FragColor = vec4(o * facing, 1.0);
        }
        #include <colorspace_fragment>
      }`;
    const u = { ...air.u, noise: { value: baked.noise } };
    const glow = (kind: number, extra: T.ShaderMaterialParameters = {}) => new T.ShaderMaterial({
      uniforms: { ...u, kind: { value: kind }, facing: { value: 1 }, flip },
      vertexShader: /* glsl */ `
        uniform float kind, flip; varying vec3 vP, vN, vV;
        void main() {
          vP = position;
          vec4 p = modelMatrix * vec4(kind > 0.5 ? vec3(0.0) : position, 1.0);
          p.y *= flip; p = viewMatrix * p;
          if (kind > 0.5) { p.xy += position.xy * 9.5; p.z += 2.2; }
          vN = normalMatrix * normal; vV = -p.xyz;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `varying vec3 vP, vN, vV; uniform sampler2D noise; uniform float kind, facing; ${Air.head(code)}\n${code}`,
      ...extra,
    });
    const long = 46;
    const cone = new T.CylinderGeometry(LENS + long * 0.17, LENS * 0.92, long, 64, 1, true);
    cone.rotateZ(-Math.PI / 2);
    cone.translate(long / 2, 0, 0);
    const ray = new T.Mesh(cone, glow(0, { ...ADD, side: T.FrontSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }));
    ray.position.x = REACH;
    ray.renderOrder = 20;
    ray.frustumCulled = false;
    const halo = new T.Mesh(new T.PlaneGeometry(2, 2), glow(1, { ...ADD }));
    halo.position.x = REACH;
    halo.renderOrder = 21;
    halo.frustumCulled = false;
    this.halo = halo.material;
    this.light.position.copy(LAMP);
    this.light.add(ray, halo);
    this.group.add(this.light);
  }

  /** the pictures of the places of normal play */
  async load(get: (name: string) => Promise<T.Texture>) {
    await Promise.all(PLACES.slice(0, SAILED).map(async (_, i) => (this.maps[i] = await get(`aurora-ship-${i}`))));
    this.picture.material.uniforms.map.value = this.maps[this.place];
  }
  /** the one for full ahead, which can wait */
  ahead(map: T.Texture) {
    this.maps[AHEAD] = map;
  }

  set(i: number) {
    this.place = i;
    const p = PLACES[i], u = this.picture.material.uniforms;
    u.map.value = this.maps[i];
    (u.crop.value as T.Vector4).fromArray(p.crop);
    // the camera the picture was taken with
    const c = new T.PerspectiveCamera(p.fov, 1040 / 764, 0.5, 700);
    c.position.fromArray(p.eye);
    c.lookAt(new T.Vector3().fromArray(p.to));
    c.updateMatrixWorld();
    (u.look.value as T.Matrix4).multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const [x, z, turn] = p.plane;
    this.picture.scale.set(80, 26, 1);
    this.picture.position.set(x, 10, z);
    this.picture.rotation.y = turn;
  }

  update(t: number, calm: boolean, camera: T.Camera) {
    const k = calm ? 0 : 1;
    const { light, group } = this, p = PLACES[this.place];
    // she heaves and pitches slowly
    const sway = this.picture.material.uniforms.sway.value as T.Matrix4;
    sway.makeRotationZ(0.018 * k * Math.sin(t * 1.15)).setPosition(0, 0.20 * k * Math.sin(t * 1.0 + 0.5) - 0.11, 0);
    this.picture.visible = !!this.picture.material.uniforms.map.value;
    light.position.copy(LAMP).applyMatrix4(sway);
    light.rotation.set(0, p.beam[0] + 0.060 * k * Math.sin(t * 0.55), p.beam[1] + 0.030 * k * Math.sin(t * 0.43 + 2), 'YZX');
    group.updateMatrixWorld();
    light.getWorldPosition(this.beamFrom);
    this.beamTo.set(1, 0, 0).transformDirection(light.matrixWorld);
    // the halo grows as the lamp turns to the viewer
    const face = camera.position.clone().sub(this.beamFrom).normalize().dot(this.beamTo);
    this.halo.uniforms.facing.value = 0.45 + 0.75 * Math.max(0, face);
  }
}
