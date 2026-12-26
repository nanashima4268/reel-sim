import * as T from 'three';
import { dice } from './dice.ts';

/** when the curtain covers everything, ms after it began to close: the scene behind it may change */
export const COVERED = 430;
const LONG = 1050;

/** From one place to the next: the glass freezes over in triangles from one side, then the ice breaks and falls. Dark blue, no flash. */
export class Change {
  readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private since = -1e9;

  constructor(facet: T.IUniform, room: T.Texture) {
    const rnd = dice(808), X = 11, Y = 8;
    const p: number[] = [], mid: number[] = [], bar: number[] = [];
    const grid = Array.from({ length: (X + 1) * (Y + 1) }, (_, k) => {
      const [i, j] = [k % (X + 1), Math.floor(k / (X + 1))];
      const edge = (v: number, n: number) => (v === 0 || v === n ? 0 : (rnd() - 0.5) * 0.75);
      return [((i + edge(i, X)) / X) * 2.1 - 1.05, ((j + edge(j, Y)) / Y) * 2.1 - 1.05];
    });
    for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) {
      const [a, b, c, d] = [grid[j * (X + 1) + i], grid[j * (X + 1) + i + 1], grid[(j + 1) * (X + 1) + i], grid[(j + 1) * (X + 1) + i + 1]];
      for (const t of rnd() < 0.5 ? [[a, b, c], [b, d, c]] : [[a, b, d], [a, d, c]]) {
        const m = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, rnd()];
        t.forEach((q, k) => { p.push(q[0], q[1], 0); mid.push(...m); bar.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0); });
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('mid', new T.Float32BufferAttribute(mid, 3));
    g.setAttribute('bar', new T.Float32BufferAttribute(bar, 3));
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: { t: { value: -1 }, facet, room: { value: room } },
      transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 mid, bar; uniform float t; varying vec3 vBar, vMid; varying vec2 vAt; varying float vA, vTilt;
        void main() {
          float wave = (1.0 - (mid.x * 0.5 + 0.5)) * 0.22 + mid.z * 0.05;
          float in1 = clamp((t - wave) / 0.16, 0.0, 1.0), out1 = clamp((t - 0.45 - wave * 1.2) / 0.32, 0.0, 1.0);
          in1 = 1.0 - pow(1.0 - in1, 3.0);
          float turn = (1.0 - in1) * 1.6 * (mid.z - 0.5) + out1 * out1 * 3.0 * (mid.z - 0.5), s = sin(turn), c = cos(turn);
          vec2 q = (position.xy - mid.xy) * vec2(1.36, 1.0) * in1 * (1.0 - 0.75 * out1 * out1) * 1.015;
          q = vec2(c * q.x - s * q.y, s * q.x + c * q.y) / vec2(1.36, 1.0);
          vec2 at = mid.xy + q + vec2(-0.35 * out1 * mid.z, -2.1 * out1 * out1 * (0.6 + 0.7 * mid.z) + 0.12 * out1);
          vBar = bar; vMid = mid; vAt = position.xy; vA = step(0.001, in1) * (1.0 - out1 * out1); vTilt = turn;
          gl_Position = vec4(at, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vBar, vMid; varying vec2 vAt; varying float vA, vTilt; uniform sampler2D facet, room;
        void main() {
          vec3 q = texture2D(facet, vAt * vec2(0.50, 0.37) + vMid.xy * 0.2).rgb;
          float edge = min(vBar.x, min(vBar.y, vBar.z));
          vec3 m = textureLod(room, vec2(vMid.z + vTilt * 0.2 + vAt.x * 0.1, 0.55 + 0.3 * (q.g - 0.5) + vAt.y * 0.12), 1.0).rgb;
          vec3 c = mix(vec3(0.005, 0.035, 0.13), vec3(0.06, 0.40, 0.72), pow(q.b, 1.8) * 0.8 + 0.18 * vMid.z);
          c += m * 0.16 + vec3(0.30, 0.72, 0.95) * (smoothstep(0.030, 0.0, edge) * (0.05 + 0.6 * vMid.z * vMid.z) + smoothstep(0.16, 0.0, edge) * 0.08);
          gl_FragColor = vec4(c, vA);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -20;
    this.mesh.visible = false;
  }

  begin(now: number) {
    this.since = now;
  }
  update(now: number) {
    const t = now - this.since;
    this.mesh.visible = t >= 0 && t < LONG;
    this.mesh.material.uniforms.t.value = t / 1000;
  }
}
