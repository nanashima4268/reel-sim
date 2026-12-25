import * as T from 'three';
import { FIGURES, type Spin } from '../../../engine/pachi/show.ts';
import { NOISE, toon } from './toon.ts';

/** The figures 1 to 8: a cut crystal in a bevelled steel frame, each number in its own colour (decision 0036). Our own letterforms. */
type P = [number, number];
const FORMS: { edge: P[]; holes?: P[][] }[] = [
  { edge: [[12, 104], [42, 140], [70, 140], [70, 29], [92, 29], [92, 0], [12, 0], [12, 29], [36, 29], [36, 90], [26, 82]] },
  { edge: [[0, 118], [22, 140], [78, 140], [100, 118], [100, 80], [44, 30], [100, 30], [100, 0], [0, 0], [0, 34], [67, 93], [67, 106], [61, 111], [39, 111], [33, 106], [33, 94], [0, 94]] },
  { edge: [[0, 118], [22, 140], [78, 140], [100, 118], [100, 84], [87, 70], [100, 56], [100, 22], [78, 0], [22, 0], [0, 22], [0, 46], [33, 46], [33, 35], [39, 29], [61, 29], [67, 35], [67, 50], [61, 56], [38, 56], [38, 84], [61, 84], [67, 90], [67, 105], [61, 111], [39, 111], [33, 105], [33, 94], [0, 94]] },
  { edge: [[46, 140], [84, 140], [84, 60], [100, 60], [100, 31], [84, 31], [84, 0], [51, 0], [51, 31], [0, 31], [0, 60]], holes: [[[51, 96], [32, 60], [51, 60]]] },
  { edge: [[3, 140], [97, 140], [97, 109], [35, 109], [35, 91], [78, 91], [100, 69], [100, 22], [78, 0], [22, 0], [0, 22], [0, 44], [33, 44], [33, 35], [39, 29], [61, 29], [67, 35], [67, 56], [61, 62], [3, 62]] },
  { edge: [[78, 140], [22, 140], [0, 118], [0, 22], [22, 0], [78, 0], [100, 22], [100, 65], [78, 87], [33, 87], [33, 105], [39, 111], [61, 111], [67, 105], [67, 98], [100, 98], [100, 118]], holes: [[[33, 58], [61, 58], [67, 52], [67, 35], [61, 29], [39, 29], [33, 35]]] },
  { edge: [[0, 140], [100, 140], [100, 110], [56, 0], [19, 0], [61, 109], [0, 109]] },
  { edge: [[22, 140], [78, 140], [100, 118], [100, 84], [88, 70], [100, 56], [100, 22], [78, 0], [22, 0], [0, 22], [0, 56], [12, 70], [0, 84], [0, 118]], holes: [[[39, 111], [61, 111], [67, 105], [67, 90], [61, 84], [39, 84], [33, 90], [33, 105]], [[39, 56], [61, 56], [67, 50], [67, 35], [61, 29], [39, 29], [33, 35], [33, 50]]] },
];
/** deep colour, bright colour (linear light) */
export const HUES: [T.Color, T.Color][] = ([['#5a10a8', '#d48cff'], ['#0a7a3c', '#6cffb0'], ['#0a2ed0', '#4f9bff'], ['#a80f58', '#ff7fb8'], ['#0592b4', '#5cf4ff'], ['#5468a0', '#e6f0ff'], ['#d04a00', '#ffc64a'], ['#0a6a9a', '#7fd0ff']] as const).map(([a, b]) => [new T.Color(a), new T.Color(b)]);

const SIZE = 0.01;
function solids(f: (typeof FORMS)[number]) {
  const lean = ([x, y]: P) => new T.Vector2((x - 50 + (y - 70) * 0.07) * SIZE, (y - 70) * SIZE);
  const shape = () => {
    const s = new T.Shape(f.edge.map(lean));
    for (const h of f.holes ?? []) s.holes.push(new T.Path(h.map(lean)));
    return s;
  };
  // the frame: a slab with a wide bevel; the stone sits in it, cut back from the edge
  const frame = new T.ExtrudeGeometry(shape(), { depth: 0.16, bevelThickness: 0.05, bevelSize: 0.036, bevelOffset: 0.012, bevelSegments: 1 });
  const stone = new T.ExtrudeGeometry(shape(), { depth: 0.001, bevelThickness: 0.075, bevelSize: 0.05, bevelOffset: -0.072, bevelSegments: 1 });
  frame.translate(0, 0, -0.16);
  stone.translate(0, 0, 0.012);
  return { frame, stone };
}

class Slot {
  readonly group = new T.Group();
  private readonly frame: T.Mesh;
  private readonly stone: T.Mesh;
  private readonly u: Record<string, T.IUniform>;
  constructor(shapes: ReturnType<typeof solids>[], time: T.IUniform) {
    this.u = { fade: { value: 1 }, sweep: { value: -9 }, deep: { value: new T.Color() }, bright: { value: new T.Color() }, time };
    const { fade, sweep, deep, bright } = this.u;
    // brushed steel that mirrors a night sky: a light band above, a dark one at the horizon, the stone's colour below
    const steel = toon('#8b97a8', /* glsl */ `
      float brush = noise(vec2(W.x * 5.0 + W.y * 5.0, (W.y - W.x) * 60.0));
      vec3 R = reflect(-V, N);
      float up = R.y * 0.5 + 0.5 + (brush - 0.5) * 0.045 + 0.12 * P.y;
      vec3 m = mix(vec3(0.05, 0.08, 0.15), vec3(0.5, 0.58, 0.7), smoothstep(0.42, 0.66, up));
      m = mix(m, vec3(0.95, 0.98, 1.0), smoothstep(0.76, 0.84, up));
      m = mix(m, bright * 0.55, smoothstep(0.4, 0.15, up));
      m += vec3(1.0) * exp(-pow((P.x + P.y * 0.6 - sweep) * 7.0, 2.0)) * 0.9;
      c = vec3(0.0); lit = m; alpha = fade;`, { fade, sweep, bright }, { transparent: true });
    // the stone: facets of its own, and a second set seen through them
    const gem = toon('#000000', /* glsl */ `
      vec2 q = P.xy * 4.4 + N.xy * 0.5;
      vec2 s = V.xy * 0.9;
      vec3 sum = vec3(0.0); float spark = 0.0;
      for (int i = 0; i < 2; i++) {
        vec2 a = (q - s * (0.6 + 1.1 * float(i))) * (0.8 + 0.5 * float(i)) + float(i) * 7.3;
        // facets: the nearest of scattered points, so that every edge is straight
        vec2 base = floor(a);
        float d1 = 9.0, d2 = 9.0, h = 0.0; vec2 to = vec2(0.0);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 cell = base + vec2(float(x), float(y));
          vec2 d = cell + 0.1 + 0.8 * vec2(hash(cell), hash(cell + 51.0)) - a;
          float l = dot(d, d);
          if (l < d1) { d2 = d1; d1 = l; to = d; h = hash(cell + 97.0); } else if (l < d2) d2 = l;
        }
        float slope = dot(to, vec2(cos(h * 40.0), sin(h * 40.0)));
        float edge = sqrt(d2) - sqrt(d1);
        float tone = clamp(0.12 + 0.75 * h * h + slope * 0.7, 0.0, 1.0);
        sum += mix(deep * 0.22, bright, pow(tone, 2.2)) * (i == 0 ? 0.62 : 0.5);
        sum += bright * 0.13 * (1.0 - smoothstep(0.0, 0.03 + fwidth(a.x) * 1.5, edge));
        spark += pow(h, 9.0) * (0.5 + 0.5 * sin(time * 1.3 + h * 60.0));
      }
      // full colour: the facets' greys come only from the light on them
      sum = max(vec3(0.0), mix(vec3(dot(sum, vec3(0.2, 0.7, 0.1))), sum, 1.45)) * 1.12;
      // lit from below by the water, a cut rim round it
      sum *= 0.72 + 0.5 * smoothstep(0.7, -0.7, P.y);
      sum += bright * 0.4 * smoothstep(0.2, 0.9, length(N.xy)) * smoothstep(-0.2, 0.6, dot(N, moon));
      sum += vec3(1.0) * (spark * 0.4 + exp(-pow((P.x + P.y * 0.6 - sweep) * 5.0, 2.0)) * 0.55);
      c = vec3(0.0); lit = sum; alpha = fade;`, { fade, sweep, deep, bright, time }, { transparent: true });
    this.frame = new T.Mesh(shapes[0].frame, steel);
    this.stone = new T.Mesh(shapes[0].stone, gem);
    this.shapes = shapes;
    this.group.add(this.frame, this.stone);
  }
  private readonly shapes: ReturnType<typeof solids>[];

  show(figure: number, y: number, fade: number, scale: number, turn: number, sweep: number, order: number) {
    this.group.visible = fade > 0.01;
    if (!this.group.visible) return;
    this.frame.geometry = this.shapes[figure - 1].frame;
    this.stone.geometry = this.shapes[figure - 1].stone;
    this.frame.renderOrder = order;
    this.stone.renderOrder = order + 1;
    this.group.position.y = y;
    this.group.scale.setScalar(scale);
    this.group.rotation.y = turn;
    this.u.fade.value = fade;
    this.u.sweep.value = sweep;
    (this.u.deep.value as T.Color).copy(HUES[figure - 1][0]);
    (this.u.bright.value as T.Color).copy(HUES[figure - 1][1]);
  }
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3;

/** places of the figures, left middle right; the screen is 3.25 x 2.39 */
const AT: [number, number, number][] = [[-0.98, -0.27, 0], [0, -0.27, -0.06], [0.98, -0.27, 0]];
const BIG = [0.78, 0.7, 0.78];
/** where the slabs with the held balls float */
const FLOOR = -1.04;
/** how long the old figures take to run out and the new ones to come down, ms (measured, docs/research/pachinko-cabinet.md) */
const OUT = 270;
const IN = 330;

export class Figures {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(28.4, 272 / 200, 0.1, 50);
  private readonly time = { value: 0 };
  private readonly reels: { now: Slot; old: Slot; ghosts: Slot[] }[];
  private readonly balls: T.InstancedMesh;
  private readonly calm: boolean;
  /** how many balls were held in the last picture, when each came, and when one last left */
  private seen = 0;
  private born: number[] = [];
  private shiftAt = -1e9;

  constructor(calm: boolean) {
    this.calm = calm;
    const shapes = FORMS.map(solids);
    this.reels = AT.map(([x, , z]) => {
      const make = () => {
        const s = new Slot(shapes, this.time);
        const g = new T.Group();
        g.position.set(x, 0, z);
        g.add(s.group);
        this.scene.add(g);
        return s;
      };
      return { now: make(), old: make(), ghosts: [make(), make()] };
    });
    // the slab the held balls lie on
    const slab = new T.CylinderGeometry(0.62, 0.56, 0.15, 13, 1);
    const p = slab.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const key = Math.round(p.getX(i) * 50) * 7 + Math.round(p.getZ(i) * 50) * 3;
      const k = 0.9 + 0.2 * (Math.abs(Math.sin(key * 12.9898) * 43758.5453) % 1);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * 0.36 * k);
    }
    const flat = slab.toNonIndexed();
    flat.computeVertexNormals();
    const ice = toon('#9cc4e6', 'float up = smoothstep(0.5, 0.8, N.y); c = mix(vec3(0.16, 0.42, 0.7), vec3(0.72, 0.85, 0.96), up) * (0.85 + 0.3 * noise(P.xz * 14.0 + P.y * 40.0)); lit += vec3(0.0, 0.3, 0.5) * (1.0 - up) * 0.6; gloss = 0.3;');
    const bed = new T.Mesh(flat, ice);
    bed.position.set(-0.92, FLOOR, 0.05);
    const one = new T.Mesh(flat, ice);
    one.scale.set(0.34, 0.9, 0.9);
    one.position.set(-0.04, FLOOR, 0.05);
    this.scene.add(bed, one);
    this.balls = new T.InstancedMesh(new T.SphereGeometry(0.082, 28, 18), toon('#1c86c8', /* glsl */ `
      float rimm = pow(1.0 - max(0.0, dot(N, V)), 2.0);
      float core = pow(max(0.0, dot(N, normalize(vec3(0.1, -0.5, 0.85)))), 3.0);
      c *= 0.25;
      lit += vec3(0.0, 0.1, 0.26) + vec3(0.1, 0.7, 1.0) * core * 0.8 + vec3(0.3, 0.8, 1.0) * rimm * 0.6;
      lit += vec3(1.0) * smoothstep(0.93, 0.96, dot(N, normalize(vec3(-0.45, 0.62, 0.65))));`), 5);
    this.balls.frustumCulled = false;
    this.balls.renderOrder = 50;
    this.scene.add(this.balls);
    this.camera.position.set(0, 0.1, 4.75);
    this.camera.lookAt(0, 0, 0);
  }

  /** `t`: ms since `spin` started; `from`: the figures that stood before; `glow` gets the light they throw */
  update(now: number, spin: Spin, t: number, from: [number, number, number], held: number, running: boolean, glow: T.Color[]) {
    this.time.value = now / 1000;
    this.reels.forEach((reel, i) => {
      const y = AT[i][1];
      const stop = spin.stops[i];
      const live = this.calm ? 0 : 1;
      // out: the old figure falls away, faster and faster
      const out = clamp(t / OUT);
      const idle = 0.012 * live * Math.sin(now / 900 + i * 1.7);
      reel.old.show(from[i], y - 1.5 * out * out, 1 - out ** 1.5, BIG[i], 0, -9, 10);
      // between: faint figures run through, if there is time
      const run = clamp((t - OUT * 0.6) / 200) * clamp((stop - IN - t) / 200);
      reel.ghosts.forEach((g, k) => {
        const place = (t / 420 + k / 2 + i * 0.21) % 1;
        const n = 1 + ((from[i] + Math.floor(t / 420 + k / 2 + i * 0.21) * 2 + k) % FIGURES);
        g.show(n, y + 1.25 - 2.5 * place, stop > 900 ? 0.3 * run * Math.sin(place * Math.PI) : 0, BIG[i], 0, -9, 2);
      });
      // in: comes down from above out of the clear, and settles
      const come = (t - (stop - IN)) / IN;
      const rest = t - stop;
      const land = rest > 0 && rest < 260 ? -0.022 * Math.sin((rest / 260) * Math.PI) : 0;
      // half way through its rest it turns round once, struck by light
      const beat = clamp((rest - 780) / 620);
      const kick = beat > 0 && beat < 1 ? Math.sin(beat * Math.PI) : 0;
      reel.now.show(spin.figures[i], y + 0.62 * (1 - ease(come)) + land + (rest > 0 ? idle : 0), clamp(come * 1.5) ** 1.3, BIG[i] * (1 + 0.07 * kick * live), live * Math.PI * 2 * beat * beat * (3 - 2 * beat), beat > 0 && beat < 1 ? -1.2 + 2.4 * beat : -9, 30);
      const lit = rest > -80 ? clamp((rest + 80) / 160) : 0;
      glow[i].copy(HUES[spin.figures[i] - 1][1]).multiplyScalar(0.5 * lit + 0.25 * kick);
      glow[i].add(new T.Color().copy(HUES[from[i] - 1][1]).multiplyScalar(0.5 * (1 - out)));
    });
    // --- held balls, first in at the right end; one of them goes over to the other slab when its draw starts
    if (held > this.seen) for (let i = this.seen; i < held; i++) this.born[i] = now;
    if (held < this.seen) this.shiftAt = now;
    this.seen = held;
    const m = new T.Matrix4();
    const slide = 1 - ease((now - this.shiftAt) / 240);
    const x = (i: number) => -0.56 - i * 0.24;
    for (let i = 0; i < 4; i++) {
      const age = clamp((now - (this.born[i] ?? 0)) / 220);
      const s = i < held ? 0.4 + 0.6 * ease(age) + 0.18 * Math.sin(age * Math.PI) : 0;
      this.balls.setMatrixAt(i, m.makeScale(s, s, s).setPosition(x(i) - 0.24 * slide, FLOOR + 0.155 + 0.03 * Math.sin(now / 700 + i) * (this.calm ? 0 : 0.4), 0.12));
    }
    const s = running ? 1.12 : 0;
    this.balls.setMatrixAt(4, m.makeScale(s, s, s).setPosition(-0.04 - 0.52 * slide, FLOOR + 0.165 + 0.25 * Math.sin(slide * Math.PI), 0.12));
    this.balls.instanceMatrix.needsUpdate = true;
  }
}
