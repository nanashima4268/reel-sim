import * as T from 'three';
import { isPlain, share } from './materials.ts';

/**
 * Room light that never reaches the roots of parts: the corners where a button meets its bezel, the
 * groove round a frame, the floor of a recess. The face of the cabinet is nearly a height field seen from
 * the front, so its height (world z, mm) is drawn once while loading, and every lit material reads it
 * back. How much of its hemisphere nearby parts cover is worked out once for the face seen from the
 * front (`face`); walls take the value of the floor just outside them, fading with their height above
 * it, so a fragment reads the maps at most three times. Nothing is drawn again during play: parts
 * that move (caps, lever) are drawn into the map at rest but do not read it, so a pressed cap does not
 * darken under its own resting height.
 */
export class Occlusion {
  readonly target: T.WebGLRenderTarget;
  /** how open the front face is at each point, 0-1 */
  readonly face: T.WebGLRenderTarget;
  /** x0, y0, width, height of the map in mm */
  readonly rect: T.Vector4;
  readonly uniforms: { occMap: { value: T.Texture }; occFace: { value: T.Texture }; occRect: { value: T.Vector4 }; occStrength: { value: number } };
  private readonly slanted: boolean;
  private readonly patched = new WeakSet<T.Material>();

  /** `slanted`: the parts have walls that run askew to the map; they are told from floors by their normal, or the map's steps show on them */
  constructor(x0: number, y0: number, w: number, h: number, mmPerPixel = 0.5, slanted = false) {
    this.slanted = slanted;
    this.rect = new T.Vector4(x0, y0, w, h);
    this.target = new T.WebGLRenderTarget(Math.round(w / mmPerPixel), Math.round(h / mmPerPixel), {
      type: T.HalfFloatType,
      format: T.RedFormat,
      depthBuffer: true,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      generateMipmaps: false,
    });
    this.face = new T.WebGLRenderTarget(this.target.width, this.target.height, {
      type: T.UnsignedByteType,
      format: T.RedFormat,
      depthBuffer: false,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      generateMipmaps: false,
    });
    this.uniforms = { occMap: { value: this.target.texture }, occFace: { value: this.face.texture }, occRect: { value: this.rect }, occStrength: { value: 1 } };
  }

  /** draw the heights of whatever is solid */
  bake(renderer: T.WebGLRenderer, scene: T.Scene) {
    const { x, y, z: w, w: h } = this.rect;
    const camera = new T.OrthographicCamera(x, x + w, y + h, y, 1, 3000);
    camera.position.set(0, 0, 1500);
    camera.updateMatrixWorld();
    const height = new T.ShaderMaterial({
      vertexShader: /* glsl */ `
        #include <common>
        varying float vHeight;
        void main() {
          #include <begin_vertex>
          #include <project_vertex>
          vec4 world = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            world = instanceMatrix * world;
          #endif
          vHeight = (modelMatrix * world).z;
        }`,
      fragmentShader: /* glsl */ `
        varying float vHeight;
        void main() { gl_FragColor = vec4(vHeight, 0.0, 0.0, 1.0); }`,
      side: T.DoubleSide,
    });
    const hidden: T.Object3D[] = [];
    scene.traverse((o) => {
      const m = (o as T.Mesh).material as T.Material | T.Material[] | undefined;
      const see = !m || ![m].flat().some((k) => k.transparent || !k.visible || (k as T.MeshBasicMaterial).blending === T.AdditiveBlending);
      if (o.visible && ((o as T.Mesh).isMesh || (o as T.Points).isPoints) && !see) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const before = { target: renderer.getRenderTarget(), override: scene.overrideMaterial, background: scene.background };
    const clear = renderer.getClearColor(new T.Color());
    const alpha = renderer.getClearAlpha();
    scene.overrideMaterial = height;
    scene.background = null;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(new T.Color(-400, 0, 0), 1);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(clear, alpha);
    scene.overrideMaterial = before.override;
    scene.background = before.background;
    for (const o of hidden) o.visible = true;
    height.dispose();
    this.open(renderer);
    renderer.setRenderTarget(before.target);
  }

  /** horizon test over 16 directions at four distances (mm), for the face with its slope from the map */
  private open(renderer: T.WebGLRenderer) {
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: { ...this.uniforms, texel: { value: new T.Vector2(this.rect.z / this.target.width, this.rect.w / this.target.height) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D occMap;
        uniform vec4 occRect;
        uniform vec2 texel;
        varying vec2 vUv;
        float height(vec2 p) { return texture2D(occMap, (p - occRect.xy) / occRect.zw).r; }
        void main() {
          vec2 p = occRect.xy + vUv * occRect.zw;
          float z = height(p);
          vec2 slope = vec2(height(p + vec2(texel.x, 0.0)) - height(p - vec2(texel.x, 0.0)),
                            height(p + vec2(0.0, texel.y)) - height(p - vec2(0.0, texel.y))) / (2.0 * texel);
          // steep steps are the walls of parts: their own top is what the front sees
          vec3 n = normalize(vec3(-clamp(slope, -4.0, 4.0), 1.0));
          float hidden = 0.0;
          for (int i = 0; i < 16; i++) {
            float a = 6.2831853 * (float(i) + 0.5) / 16.0;
            vec2 dir = vec2(cos(a), sin(a));
            float best = 0.0;
            for (int j = 1; j <= 4; j++) {
              float r = float(j * j);
              vec3 v = vec3(dir * r, height(p + dir * r) - z);
              float d = length(v);
              best = max(best, (dot(n, v / d) - 0.08) * (1.0 - smoothstep(6.0, 16.0, d)));
            }
            hidden += best;
          }
          gl_FragColor = vec4(clamp(1.0 - hidden / 16.0, 0.0, 1.0), 0.0, 0.0, 1.0);
        }`,
    }));
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    renderer.setRenderTarget(this.face);
    renderer.render(quad, camera);
    quad.geometry.dispose();
    quad.material.dispose();
  }

  /** read the map in every lit material of the scene, except in the parts `moving` names */
  install(scene: T.Scene, moving: (o: T.Object3D) => boolean) {
    scene.traverse((o) => {
      if (moving(o)) return;
      const m = (o as T.Mesh).material as T.Material | T.Material[] | undefined;
      if (!m) return;
      for (const k of [m].flat()) if ((k as T.MeshStandardMaterial).isMeshStandardMaterial) this.patch(k);
    });
  }

  /** the other parts' plain materials draw with the same program, unshaded, instead of with one of their own */
  skip(part: T.Object3D) {
    part.traverse((o) => {
      for (const m of [(o as T.Mesh).material ?? []].flat()) if (m instanceof T.MeshPhysicalMaterial && isPlain(m)) this.patch(m, { ...this.uniforms, occStrength: { value: 0 } });
    });
  }

  private patch(material: T.Material, uniforms = this.uniforms) {
    if (this.patched.has(material)) return;
    this.patched.add(material);
    share(material);
    const before = material.onBeforeCompile.bind(material);
    // the default key is the hook's source: the wrapper below is the same for every material, so keep the old one
    const own = material.customProgramCacheKey !== T.Material.prototype.customProgramCacheKey;
    const prior = own ? material.customProgramCacheKey.bind(material) : (() => (s => () => s)(material.onBeforeCompile.toString()))();
    material.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = 'varying vec3 vOccWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        {
          vec4 occ = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            occ = instanceMatrix * occ;
          #endif
          vOccWorld = (modelMatrix * occ).xyz;
        }`);
      shader.fragmentShader = `
        varying vec3 vOccWorld;
        uniform sampler2D occMap;
        uniform sampler2D occFace;
        uniform vec4 occRect;
        uniform float occStrength;
        float occHeight(vec2 p) { return texture2D(occMap, (p - occRect.xy) / occRect.zw).r; }
        float occOpen(vec2 p) { return texture2D(occFace, (p - occRect.xy) / occRect.zw).r; }
        float occlusion(vec3 p, vec3 n) {
          if (occStrength <= 0.0) return 1.0;
          float occ;
          if (p.z > occHeight(p.xy) - 0.8${this.slanted ? ' && n.z > 0.35' : ''}) occ = occOpen(p.xy);
          else {
            // a wall: the floor just outside it, lighter higher up the wall
            vec2 q = p.xy + (dot(n.xy, n.xy) > 1e-4 ? normalize(n.xy) * 2.0 : vec2(0.0));
            occ = mix(occOpen(q), 1.0, smoothstep(0.0, 10.0, p.z - occHeight(q)));
          }
          return mix(1.0, occ, occStrength);
        }
      ` + shader.fragmentShader.replace('#include <aomap_fragment>', `
        #include <aomap_fragment>
        {
          vec3 occN = inverseTransformDirection(normal, viewMatrix);
          float occ = occlusion(vOccWorld, occN);
          reflectedLight.indirectDiffuse *= occ;
          reflectedLight.indirectSpecular *= mix(1.0, occ, 0.8);
        }`);
    };
    material.customProgramCacheKey = () => prior() + '|occ';
    material.needsUpdate = true;
  }
}
