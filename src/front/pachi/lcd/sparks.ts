import * as T from 'three';
import { dice } from '../ice.ts';

interface State { rest: number; beat: number; rush: number; hue: T.Color }
/**
 * Light round the figures: streaks along their way while they run, and where they land splinters of light, a ring and a
 * glint. Two drawings, behind and before the figures; all are quads whose place follows from the time since the landing.
 */
export class Sparks {
  readonly back: T.Mesh;
  readonly front: T.Mesh;
  private readonly u;

  constructor(shared: Record<string, T.IUniform>, places: [number, number, number][], sizes: number[]) {
    this.u = {
      ...shared, live: { value: 1 },
      place: { value: places.map((p) => new T.Vector3(...p)) }, size: { value: sizes }, hue: { value: places.map(() => new T.Color()) },
      /** seconds since the landing, share of the turn (-1: none), how fast the figure runs */
      state: { value: places.map(() => new T.Vector3(-1, -1, 0)) },
    };
    const make = (kinds: [number, number][], order: number) => {
      const rnd = dice(order * 7 + 1), seed: number[] = [], sort: number[] = [];
      for (let slot = 0; slot < 3; slot++) for (const [kind, n] of kinds) for (let i = 0; i < n; i++) {
        seed.push(rnd(), rnd(), rnd(), slot);
        sort.push(kind);
      }
      const g = new T.InstancedBufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seed), 4));
      g.setAttribute('sort', new T.InstancedBufferAttribute(new Float32Array(sort), 1));
      g.instanceCount = sort.length;
      const m = new T.Mesh(g, this.material);
      m.frustumCulled = false;
      m.renderOrder = order;
      return m;
    };
    this.material = new T.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 seed; attribute float sort;
        uniform vec3 place[3], hue[3], state[3]; uniform float size[3], time, live;
        varying vec2 vUv; varying vec4 vC; varying float vKind, vSeed;
        void main() {
          int i = int(seed.w + 0.5);
          vec3 at = place[i], s = state[i]; float big = size[i];
          vec2 c = position.xy, half1 = vec2(1.0); float turn = 0.0, a = 0.0;
          vKind = sort; vSeed = seed.x; vec3 tone = mix(hue[i], vec3(1.0), 0.35);
          if (sort < 0.5) {
            // streaks in the figure's own lane
            half1 = vec2(0.47 * big / 0.74, 1.3); at.y = 0.0; a = s.z * 0.55; tone = hue[i];
          } else if (sort < 1.5) {
            // splinters: thrown out from the foot and the sides, falling
            float life = clamp(s.x / (0.42 + 0.5 * seed.y), 0.0, 1.0);
            float w = -0.25 + seed.x * 3.64, v = (0.55 + 1.5 * seed.y * seed.y) * big;
            float t = 1.0 - pow(1.0 - life, 2.2);
            vec2 d = vec2(cos(w), sin(w) * 0.9);
            at.xy += vec2((seed.z - 0.5) * 0.7, -0.62 + 0.35 * abs(seed.z - 0.5)) * big + d * v * t - vec2(0.0, 0.45 * life * life);
            half1 = vec2(0.010 + 0.012 * seed.z, 0.028 + 0.10 * (1.0 - life));
            d.y -= life * 1.1; turn = atan(-d.x, d.y);
            a = step(0.0, s.x) * step(s.x, 1.0) * pow(1.0 - life, 0.8) * 1.3;
          } else if (sort < 2.5) {
            // a ring of frost that runs out from it
            float life = clamp(s.x / 0.38, 0.0, 1.0);
            half1 = vec2(1.25, 0.95) * big * (0.35 + 0.75 * (1.0 - pow(1.0 - life, 3.0)));
            at.y -= 0.12 * big; a = step(0.0, s.x) * (1.0 - life) * 0.55; vSeed = life;
          } else if (sort < 3.5) {
            // the glint on the frame at the landing, and when it turns
            float hit = s.x >= 0.0 ? exp(-s.x * 7.5) : 0.0, turned = s.y >= 0.0 ? pow(sin(s.y * 3.14159), 6.0) : 0.0;
            at.xy += (seed.x < 0.5 ? vec2(0.42, 0.62) : vec2(-0.42, -0.50)) * big;
            half1 = vec2(0.85, 0.85) * big * (0.6 + 0.4 * hit); a = max(hit, turned * 0.85); tone = mix(hue[i], vec3(1.0), 0.6);
          } else {
            // motes that rise round it all the time
            float life = fract(seed.z + time * (0.10 + 0.12 * seed.y) * live);
            at.xy += vec2((seed.x - 0.5) * 1.75 + 0.05 * sin(time * 1.3 + seed.y * 30.0), -0.85 + 1.75 * life) * big;
            half1 = vec2(0.012 + 0.016 * seed.y * seed.y);
            a = sin(life * 3.14159) * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(time * 3.0 + seed.x * 50.0), 3.0)) * smoothstep(0.0, 0.3, s.x) * 0.85;
          }
          float n = sin(turn), k = cos(turn);
          vec2 q = c * half1;
          at.xy += vec2(k * q.x - n * q.y, n * q.x + k * q.y);
          at.z += 0.12;
          vUv = c; vC = vec4(tone, a);
          gl_Position = a > 0.003 ? projectionMatrix * viewMatrix * vec4(at, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec4 vC; varying float vKind, vSeed; uniform sampler2D noise; uniform float time;
        void main() {
          float a = 0.0, white = 0.0; vec2 p = vUv; float r = length(p);
          if (vKind < 0.5) {
            float n = texture2D(noise, vec2(p.x * 0.30 + vSeed, p.y * 0.012 + time * 0.55)).b, m = texture2D(noise, vec2(p.x * 0.09 + vSeed, p.y * 0.03 + time * 1.1)).r;
            a = pow(n, 3.0) * 1.9 * m * smoothstep(1.0, 0.6, abs(p.x)) * smoothstep(1.0, 0.35, abs(p.y));
          } else if (vKind < 1.5) {
            a = smoothstep(1.0, 0.1, abs(p.x) + abs(p.y) * 0.9); white = a * a;
          } else if (vKind < 2.5) {
            float n = texture2D(noise, vec2(atan(p.y, p.x) * 0.318, vSeed * 0.2)).g;
            a = exp(-pow((r - 0.86) * mix(9.0, 16.0, n), 2.0)) * (0.35 + n) * step(r, 1.0);
          } else if (vKind < 3.5) {
            a = exp(-abs(p.y) * 46.0) * pow(max(0.0, 1.0 - abs(p.x)), 2.0) + 0.55 * exp(-abs(p.x) * 60.0) * pow(max(0.0, 1.0 - abs(p.y) * 1.7), 2.0) + 0.7 * exp(-r * r * 55.0);
            white = a;
          } else { a = exp(-r * r * 5.0) * step(r, 1.0); white = a * 0.6; }
          gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), clamp(white * 0.7, 0.0, 1.0)) * a * vC.a, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.back = make([[0, 1], [2, 1]], 1);
    this.front = make([[1, 34], [3, 2], [4, 16]], 46);
  }
  private readonly material!: T.ShaderMaterial;

  set(i: number, s: State) {
    this.u.state.value[i].set(s.rest, s.beat, s.rush);
    this.u.hue.value[i].copy(s.hue);
  }
  tick(_time: number, live: number) {
    this.u.live.value = live;
  }
}
