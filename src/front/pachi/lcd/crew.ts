import * as T from 'three';

/**
 * The captain (decision 0036): she looks in from the left for two seconds when the ship has come to another place, and at no
 * other time, so that she can be no sign of a result. At each place she stands differently. One picture on a plane; the
 * light round her and her hair in the wind are drawn here. The pictures come after the machine can be played: until one is
 * there she stays away.
 */
interface Pose {
  /** of the picture, with a clear edge of 2 pixels */
  size: [number, number];
  /** its height on the screen, and how far its left edge lies beyond the screen's */
  high: number;
  out: number;
  /** her hair behind her, which the wind moves: up to where (pixels from the left) and down to where */
  tail: [number, number];
}
/** by place (stages.ts): arms folded at the polar night, a smile at noon twilight, the chart in the gale, the way ahead by moonlight */
const POSES: Pose[] = [
  { size: [643, 596], high: 1.42, out: 0.02, tail: [150, 420] },
  { size: [727, 596], high: 1.50, out: 0.30, tail: [180, 420] },
  { size: [824, 596], high: 1.40, out: 0.52, tail: [230, 380] },
  { size: [1390, 596], high: 1.26, out: 0.42, tail: [280, 470] },
];
export const VISIT = { in: 90, still: 430, leave: 1750, gone: 2030 };
/** the left edge of the screen and the top of her hair, in the plane of the figures */
const LEFT = -1.66, TOP = 0.95;

const clamp = (x: number) => Math.max(0, Math.min(1, x));

export class Captain {
  readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private readonly maps: (T.Texture | null)[] = POSES.map(() => null);
  private pose = 0;
  private since = -1e9;

  constructor(shared: Record<string, T.IUniform>, light: { key: T.IUniform; rim: T.IUniform }) {
    this.mesh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
      uniforms: { ...shared, ...light, map: { value: new T.Texture() }, show: { value: 0 }, size: { value: new T.Vector2(1, 1) }, tail: { value: new T.Vector2(1, 1) } },
      transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * vec4(position.xy * vec2(modelMatrix[0][0], modelMatrix[1][1]) + modelMatrix[3].xy, -4.75, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D map; uniform vec3 key, rim; uniform vec2 size, tail; uniform float time, show;
        vec4 at(vec2 p) { vec2 q = clamp(p, vec2(0.5), size - 0.5); return texture2D(map, vec2(q.x / size.x, 1.0 - q.y / size.y)) * step(p.y, size.y - 0.5); }
        void main() {
          vec2 p = vec2(vUv.x, 1.0 - vUv.y) * size;
          float loose = smoothstep(tail.x, tail.x * 0.15, p.x) * smoothstep(tail.y, tail.y * 0.7, p.y);
          p += vec2(sin(time * 3.1 + p.y * 0.022), sin(time * 2.3 + p.x * 0.030)) * vec2(6.0, 5.0) * loose;
          vec4 c = at(p);
          // light stands round her
          float near = 0.0, wide = 0.0;
          for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; vec2 d = vec2(cos(a), sin(a)); near += at(p + d * (i % 2 == 0 ? 6.0 : 3.0)).a / 12.0; wide += at(p + d * 20.0).a / 12.0; }
          near = smoothstep(0.02, 0.38, near);
          vec3 o = c.rgb * mix(vec3(1.0), key, 0.28) * 1.12;
          // the light from behind catches her outline
          float inner = 1.0 - min(at(p + vec2(7.0, -5.0)).a, at(p + vec2(3.0, -9.0)).a);
          o += rim * inner * c.a * 0.45;
          vec3 ring = mix(vec3(1.0, 0.40, 0.06), vec3(1.0, 0.86, 0.60), near);
          float halo = max(near, wide * 0.7);
          o = mix(ring, o, c.a);
          float a = max(c.a, halo * (0.55 + 0.40 * near));
          // she fades out where the picture ends, behind the figures
          a *= smoothstep(size.y, size.y - 130.0, p.y);
          gl_FragColor = vec4(o, a * show);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.visible = false;
  }
  /** one picture after the other */
  async load(base: string) {
    for (let i = 0; i < POSES.length; i++) {
      const map = await new T.TextureLoader().loadAsync(`${base}aurora-captain-${i}.webp`).catch(() => null);
      if (!map) continue;
      map.colorSpace = T.SRGBColorSpace;
      // read at places that jump from pixel to pixel, where no level could be chosen rightly; she is drawn at nearly its size
      map.generateMipmaps = false;
      map.minFilter = T.LinearFilter;
      this.maps[i] = map;
    }
  }
  /** the ship has come to a place */
  arrive(place: number, now: number) {
    this.pose = place % POSES.length;
    this.since = now;
  }
  update(now: number, calm: boolean) {
    const t = now - this.since, map = this.maps[this.pose];
    this.mesh.visible = !!map && !calm && t > VISIT.in && t < VISIT.gone;
    if (!map || !this.mesh.visible) return;
    const come = clamp((t - VISIT.in) / (VISIT.still - VISIT.in)) - 1, go = clamp((t - VISIT.leave) / (VISIT.gone - VISIT.leave));
    // in with a little too much way, then a slow drift; out faster and faster
    const inward = 1 + 2.1 * come ** 3 + 1.1 * come ** 2, drift = clamp((t - VISIT.still) / 1500);
    const { size, high: tall, out, tail } = POSES[this.pose], high = tall * (1.05 - 0.05 * drift), wide = (high * size[0]) / size[1];
    this.mesh.scale.set(wide, high, 1);
    this.mesh.position.set(LEFT - out + wide / 2 - 1.35 * (1 - inward) - 1.5 * go * go + 0.03 * drift, TOP - high / 2, 0);
    const u = this.mesh.material.uniforms;
    u.map.value = map;
    u.size.value.set(...size);
    u.tail.value.set(...tail);
    u.show.value = clamp((t - VISIT.in) / 90) * (1 - go);
  }
}
