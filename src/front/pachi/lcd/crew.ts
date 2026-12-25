import * as T from 'three';

/**
 * The navigator (decision 0036): she looks in from the left for two seconds when the ship has come to another place, and at
 * no other time, so that she can be no sign of a result. One picture on a plane; the light round her, her hair in the wind
 * and a blink are drawn here.
 */
const W = 576, H = 784, HIGH = 673;
/** the patch with her eyes closed: where it lies on the sheet, and where it belongs */
const LIDS = [4, 682, 200, 96], EYES = [304, 168];
export const VISIT = { in: 90, still: 430, leave: 1750, gone: 2030 };

const clamp = (x: number) => Math.max(0, Math.min(1, x));

export class Navigator {
  readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private since = -1e9;

  constructor(shared: Record<string, T.IUniform>, light: { key: T.IUniform; rim: T.IUniform }) {
    const g = new T.PlaneGeometry(1, 1);
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: { ...shared, ...light, map: { value: new T.Texture() }, show: { value: 0 }, blink: { value: 0 } },
      transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * vec4(position.xy * vec2(modelMatrix[0][0], modelMatrix[1][1]) + modelMatrix[3].xy, -4.75, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D map; uniform vec3 key, rim; uniform float time, show, blink;
        const vec2 SIZE = vec2(${W}.0, ${H}.0);
        vec4 at(vec2 p) { return p.x < 1.5 || p.y < 1.5 || p.x > SIZE.x - 1.5 || p.y > ${HIGH - 2}.0 ? vec4(0.0) : texture2D(map, vec2(p.x / SIZE.x, 1.0 - p.y / SIZE.y)); }
        void main() {
          vec2 p = vec2(vUv.x * SIZE.x, (1.0 - vUv.y) * ${HIGH}.0);
          // the tail and the loose strands at the brow move in the wind
          float tail = smoothstep(150.0, 20.0, p.x) * smoothstep(420.0, 250.0, p.y), brow = smoothstep(500.0, 560.0, p.x) * smoothstep(110.0, 300.0, p.y) * smoothstep(360.0, 320.0, p.y);
          p += vec2(sin(time * 3.1 + p.y * 0.022), sin(time * 2.3 + p.x * 0.030)) * vec2(7.0, 5.0) * tail + vec2(sin(time * 3.7 + p.y * 0.03) * 4.0, 0.0) * brow;
          vec4 c = at(p);
          vec2 e = p - vec2(${EYES[0]}.0, ${EYES[1]}.0);
          if (blink > 0.5 && e.x > 0.0 && e.y > 0.0 && e.x < ${LIDS[2]}.0 && e.y < ${LIDS[3]}.0) { vec4 l = texture2D(map, vec2((e.x + ${LIDS[0]}.0) / SIZE.x, 1.0 - (e.y + ${LIDS[1]}.0) / SIZE.y)); c.rgb = mix(c.rgb, l.rgb, l.a); }
          // light stands round her
          float near = 0.0, wide = 0.0;
          for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; vec2 d = vec2(cos(a), sin(a)); near += at(p + d * (i % 2 == 0 ? 6.0 : 3.0)).a / 12.0; wide += at(p + d * 20.0).a / 12.0; }
          near = smoothstep(0.02, 0.38, near);
          vec3 o = c.rgb * mix(vec3(1.0), key, 0.28) * 1.12;
          // the light from behind catches her outline
          float inner = 1.0 - min(at(p + vec2(7.0, -5.0)).a, at(p + vec2(3.0, -9.0)).a);
          o += rim * inner * c.a * 0.55;
          vec3 ring = mix(vec3(1.0, 0.40, 0.06), vec3(1.0, 0.86, 0.60), near);
          float halo = max(near, wide * 0.7);
          o = mix(ring, o, c.a);
          float a = max(c.a, halo * (0.55 + 0.40 * near));
          // she fades out where the wheel's picture ends
          a *= smoothstep(${HIGH}.0, ${HIGH - 130}.0, p.y);
          gl_FragColor = vec4(o, a * show);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.visible = false;
  }
  async load(base: string) {
    const map = await new T.TextureLoader().loadAsync(`${base}aurora-navigator.webp`);
    map.colorSpace = T.SRGBColorSpace;
    // read at places that jump from pixel to pixel, where no level could be chosen rightly; she is drawn at two thirds of its size
    map.generateMipmaps = false;
    map.minFilter = T.LinearFilter;
    this.mesh.material.uniforms.map.value = map;
  }
  arrive(now: number) {
    this.since = now;
  }
  update(now: number, calm: boolean) {
    const t = now - this.since;
    this.mesh.visible = !calm && t > VISIT.in && t < VISIT.gone;
    if (!this.mesh.visible) return;
    const come = clamp((t - VISIT.in) / (VISIT.still - VISIT.in)) - 1, go = clamp((t - VISIT.leave) / (VISIT.gone - VISIT.leave));
    // in with a little too much way, then a slow drift; out faster and faster
    const inward = 1 + 2.1 * come ** 3 + 1.1 * come ** 2, drift = clamp((t - VISIT.still) / 1500);
    const high = 1.46 * (1.05 - 0.05 * drift), wide = (high * W) / HIGH;
    this.mesh.scale.set(wide, high, 1);
    this.mesh.position.set(-1.66 + wide / 2 - 1.35 * (1 - inward) - 1.5 * go * go + 0.03 * drift, 0.93 - high / 2, 0);
    const u = this.mesh.material.uniforms;
    u.show.value = clamp((t - VISIT.in) / 90) * (1 - go);
    u.blink.value = (t > 900 && t < 985) || (t > 1090 && t < 1160) ? 1 : 0;
  }
}
