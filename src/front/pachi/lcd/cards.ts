import * as T from 'three';
import type { Cell } from './sheet.ts';

/**
 * Pieces of the path-traced sheet (public/lcd/aurora-parts.webp, tools/blender/lcd_parts.py) laid flat behind and before the
 * figures. Metal keeps its own colour; crystal and balls are grey there and take the figure's here.
 */
export interface Card {
  cell: Cell;
  /** its middle and its height, in the figure's units */
  at: [number, number, number];
  high: number;
  turn?: number;
  mirror?: boolean;
  /** turns by itself round its middle, or grows from its root when the figure has come to rest */
  move?: 'spin' | 'grow';
  /** how far it takes the figure's colour */
  tint?: number;
  /** kept back, so that the figure stands out */
  dim?: number;
}

export function cards(list: Card[]) {
  const pos: number[] = [], uv: number[] = [], root: number[] = [], how: number[] = [], index: number[] = [];
  list.forEach(({ cell, at, high, turn = 0, mirror = false, move, tint = 0, dim = 0 }, i) => {
    const [x, y, w, h] = cell.box, k = high / h, [c, s] = [Math.cos(turn), Math.sin(turn)];
    // a root in shares of the cell, from its middle
    const [rx, ry] = [(cell.root?.[0] ?? 0.5) - 0.5, 0.5 - (cell.root?.[1] ?? 0.5)];
    const place = (u: number, v: number): [number, number] => { const [a, b] = [u * w * k * (mirror ? -1 : 1), v * h * k]; return [at[0] + c * a - s * b, at[1] + s * a + c * b]; };
    const o = place(rx, ry);
    for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      pos.push(...place(u, v), at[2]);
      uv.push((x + (u + 0.5) * w) / SHEET[0], 1 - (y + (0.5 - v) * h) / SHEET[1]);
      root.push(...o);
      how.push(move === 'spin' ? 1 : move === 'grow' ? 2 : 0, tint, i * 0.37, 1 - dim);
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((j) => i * 4 + j));
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('root', new T.Float32BufferAttribute(root, 2));
  g.setAttribute('how', new T.Float32BufferAttribute(how, 4));
  g.setIndex(index);
  return g;
}
export const SHEET = [2048, 1024];

export function cardMaterial(u: Record<string, T.IUniform>) {
  return new T.ShaderMaterial({
    uniforms: u, transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec2 root; attribute vec4 how; uniform float spread, spin, time, live; varying vec2 vUv, vP; varying vec2 vHow;
      void main() {
        vUv = uv; vHow = how.yw; vec3 p = position;
        if (how.x > 0.5) {
          float a = spin, k = 1.0;
          // crystals shoot out from their root, each cluster a little later than the last, and sway a hair's breadth
          if (how.x > 1.5) { k = max(0.0, spread - how.z * 0.08 * (1.0 - min(1.0, spread))); a = 0.35 * (1.0 - spread) * sign(root.x) + 0.022 * live * sin(time * 2.1 + how.z * 9.0); k = 0.25 + 0.75 * k; }
          float s = sin(a), c = cos(a); p.xy = mat2(c, s, -s, c) * (p.xy - root) * k + root;
        }
        vP = p.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv, vP; varying vec2 vHow; uniform sampler2D map, noise; uniform vec3 deep1, bright; uniform float fade, sweep, time;
      void main() {
        vec4 c = texture2D(map, vUv);
        vec3 o = c.rgb * vHow.y;
        if (vHow.x > 0.0) {
          // from the light in the grey crystal to the figure's own colours: dark and full, bright, white only at the peaks
          float l = dot(o, vec3(0.3333));
          float glint = texture2D(noise, vUv * vec2(7.0, 3.5) + vec2(time * 0.045, -time * 0.028)).g;
          vec3 k = mix(deep1 * 0.10, deep1 * 1.05, smoothstep(0.0, 0.16, l));
          k = mix(k, bright * 0.95, smoothstep(0.12, 0.62, l));
          k = mix(k, vec3(1.0), smoothstep(0.62, 1.0, l) * 0.8);
          k += bright * smoothstep(0.62, 0.85, glint) * smoothstep(0.08, 0.4, l) * 0.55;
          // brass between the crystal stays brass
          float hi = max(c.r, max(c.g, c.b)), full = (hi - min(c.r, min(c.g, c.b))) / max(hi, 0.02);
          o = mix(o, k, vHow.x * (1.0 - smoothstep(0.30, 0.60, full) * smoothstep(0.02, 0.10, hi)));
        }
        o += vec3(1.0, 0.97, 0.9) * exp(-pow((vP.x + vP.y * 0.6 - sweep) * 5.0, 2.0)) * (0.10 + 0.5 * dot(o, vec3(0.333)));
        gl_FragColor = vec4(o, c.a * fade);
        #include <colorspace_fragment>
      }`,
  });
}
