import * as T from 'three';
import { dice } from '../ice.ts';
import type { Baked } from './bake.ts';
import { at, Parts } from './parts.ts';
import { Air } from './stages.ts';
import { ADD, flip, shipMaterial } from './toon.ts';

/**
 * The ship (decision 0036): navy plates and rivets, a thin orange band at the waterline, a polished wedge for a bow, one
 * unbroken row of windows round a low bridge, and on its roof a single huge searchlight. No flag, no number.
 * Along x, bow at +x; the waterline is y = 0.
 */
const LENGTH = 34;
const NAVY = '#20406e', DARK = '#122746', GREY = '#4a6187', STEEL = '#8fa3bd', ORANGE = '#ff6a14', BRASS = '#c98a34';
const ramp = (x: number) => Math.max(0, Math.min(1, x));
/** half width and height of the deck at `s`, 0 at the stern, 1 at the bow; how far the point at height share `v` lies forward */
const beam = (s: number) => 3.3 * (1 - ramp((s - 0.56) / 0.44) ** 1.75) * (0.80 + 0.20 * ramp(s * 5) ** 0.6);
const deck = (s: number) => 2.55 + 0.7 * ramp((0.3 - s) / 0.3) ** 2 + 3.0 * ramp((s - 0.36) / 0.64) ** 1.6;
const along = (s: number, v: number) => -LENGTH / 2 + s * LENGTH + ramp((s - 0.66) / 0.34) ** 1.4 * 5.2 * (v - 0.2) - ramp((0.06 - s) / 0.06) * 0.9 * (1 - v);
const FOOT = -1;
const spot = (s: number, v: number, side: number, out = 0): [number, number, number] => {
  // the side leans out, with a knuckle at two thirds of its height
  const flare = 0.70 + 0.30 * ramp(v / 0.66) ** 0.75 + 0.02 * ramp((v - 0.66) / 0.34);
  return [along(s, v), FOOT + v * (deck(s) - FOOT), side * (beam(s) * flare + out)];
};
const share = (s: number, y: number) => (y - FOOT) / (deck(s) - FOOT);

function hull(from: number, to: number, v0: number, v1: number, n: number, up: number, out = 0) {
  const p: number[] = [], uv: number[] = [], index: number[] = [];
  for (const side of [1, -1]) {
    const base = p.length / 3;
    for (let i = 0; i <= n; i++) for (let k = 0; k <= up; k++) {
      const s = from + (to - from) * (i / n), v = v0 + (v1 - v0) * (k / up);
      const [x, y, z] = spot(s, v, side, out);
      p.push(x, y, z);
      uv.push(x + 20, y + 1);
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < up; k++) {
      const a = base + i * (up + 1) + k, b = a + up + 1;
      if (side > 0) index.push(a, b, a + 1, b, b + 1, a + 1);
      else index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** plating as painted: plates of uneven length in rows, welds, double rivets, streaks of rust and melt water. 8 units wide, repeats */
function plating() {
  const N = 1024, U = N / 8;
  const c = Object.assign(document.createElement('canvas'), { width: N, height: N });
  const g = c.getContext('2d')!;
  const rnd = dice(4711);
  g.fillStyle = 'rgb(134,134,134)';
  g.fillRect(0, 0, N, N);
  const rows = 9;
  const wrap = (f: (dx: number) => void) => (f(0), f(-N), f(N));
  for (let r = 0; r < rows; r++) {
    const y = (r / rows) * N, h = N / rows;
    let x = rnd() * U;
    const first = x;
    while (x < first + N - 1) {
      const w = Math.min(first + N - x, U * (1.3 + rnd() * 1.7));
      const end = first + N - x - w < U * 0.8 ? first + N - x : w;
      const tone = 112 + rnd() * 46;
      const [x0, w0] = [x, end];
      wrap((d) => {
        const shade = g.createLinearGradient(0, y, 0, y + h);
        shade.addColorStop(0, `rgb(${tone + 18},${tone + 18},${tone + 18})`);
        shade.addColorStop(0.5, `rgb(${tone},${tone},${tone})`);
        shade.addColorStop(1, `rgb(${tone - 16},${tone - 16},${tone - 16})`);
        g.fillStyle = shade;
        g.fillRect(x0 + d, y, w0 + 1, h + 1);
        // the seam: dark, with a lit lip below and to the right of it
        g.fillStyle = 'rgba(20,20,24,.85)';
        g.fillRect(x0 + d - 2, y, 4, h);
        g.fillRect(x0 + d, y - 2, w0, 4);
        g.fillStyle = 'rgba(255,255,255,.34)';
        g.fillRect(x0 + d + 2, y + 2, 2.5, h - 4);
        g.fillRect(x0 + d + 2, y + 2, w0 - 4, 2.5);
        for (let k = 14; k < w0 - 8; k += 19) for (const yy of [y + 13, y + h - 13]) rivet(x0 + d + k, yy);
        for (let k = 30; k < h - 20; k += 19) rivet(x0 + d + 12, y + k);
      });
      // a streak from the seam, here and there
      for (let k = 0; k < 4; k++) {
        const sx = x0 + rnd() * w0, len = h * (0.5 + rnd() * 1.6), dark = rnd() < 0.6, wide = 2 + rnd() * 9;
        wrap((d) => {
          const f = g.createLinearGradient(0, y, 0, y + len);
          f.addColorStop(0, dark ? 'rgba(20,18,18,.34)' : 'rgba(230,240,255,.22)');
          f.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = f;
          g.fillRect(sx + d, y, wide, len);
        });
      }
      x += end;
    }
  }
  for (let i = 0; i < 160; i++) {
    g.strokeStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '10,10,14'},${0.05 + rnd() * 0.14})`;
    g.lineWidth = 0.6 + rnd() * 1.6;
    const [x, y, l] = [rnd() * N, rnd() * N, 10 + rnd() * 90];
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + l, y + (rnd() - 0.5) * 14);
    g.stroke();
  }
  function rivet(x: number, y: number) {
    g.fillStyle = 'rgba(0,0,0,.5)';
    g.beginPath(), g.arc(x + 1, y + 1.6, 3.6, 0, 7), g.fill();
    g.fillStyle = 'rgb(196,196,196)';
    g.beginPath(), g.arc(x, y, 2.9, 0, 7), g.fill();
    g.fillStyle = 'rgba(255,255,255,.8)';
    g.beginPath(), g.arc(x - 0.8, y - 0.9, 1.1, 0, 7), g.fill();
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** a wall round an oval, `n` faces, uv in units of length */
function oval(rx: number, rz: number, y0: number, y1: number, x: number, taper = 1, n = 48, blunt = 2) {
  const p: number[] = [], uv: number[] = [], index: number[] = [];
  let run = 0;
  const point = (i: number, k: number): [number, number, number] => {
    const a = (i / n) * Math.PI * 2, e = 2 / blunt;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [x + Math.sign(c) * Math.abs(c) ** e * rx * k, 0, Math.sign(s) * Math.abs(s) ** e * rz * k];
  };
  for (let i = 0; i <= n; i++) {
    const a = point(i, 1), b = point(i, taper);
    if (i) run += Math.hypot(a[0] - point(i - 1, 1)[0], a[2] - point(i - 1, 1)[2]);
    p.push(a[0], y0, a[2], b[0], y1, b[2]);
    uv.push(run, y0, run, y1);
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return { g, point };
}
function lid(rx: number, rz: number, y: number, x: number, blunt = 2, n = 48) {
  const { point } = oval(rx, rz, 0, 1, x, 1, n, blunt);
  const s = new T.Shape(Array.from({ length: n }, (_, i) => new T.Vector2(point(i, 1)[0], -point(i, 1)[2])));
  const g = new T.ShapeGeometry(s, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function body() {
  const p = new Parts();
  const paint = { plate: 1, shine: 0.22, snow: 0 };
  // --- the hull, its bright wedge, the band
  p.add(hull(0, 0.865, 0, 1, 64, 12), NAVY, paint);
  p.add(hull(0.865, 1, 0, 1, 18, 12), '#c3cfdd', { plate: 0.35, shine: 0.95 });
  p.add(hull(0.855, 0.872, 0, 1, 1, 12, 0.07), DARK, { shine: 0.4 });
  for (const [y, h, out, c, s] of [[0.42, 0.24, 0.04, ORANGE, { glow: 0.72 }], [0.30, 0.07, 0.05, '#dfe8f2', {}], [0.72, 0.05, 0.03, '#0c1a33', {}]] as const) {
    const n = 56, q: number[] = [], idx: number[] = [];
    for (const side of [1, -1]) {
      const b = q.length / 3;
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * 0.855;
        for (const yy of [y, y + h]) q.push(...spot(t, share(t, yy), side, out));
        if (i < n) idx.push(...(side > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]).map((k) => b + i * 2 + k));
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(q, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.setAttribute('uv', new T.Float32BufferAttribute(new Array((q.length / 3) * 2).fill(-1), 2));
    p.add(g, c, s);
  }
  for (const side of [1, -1]) {
    // rubbing strakes along the knuckle, a rail cap, the stem's edge
    p.tube(Array.from({ length: 26 }, (_, i) => spot((i / 25) * 0.86, 0.66, side, 0.05)), 0.10, STEEL, { shine: 0.5 }, 5, 60);
    p.tube(Array.from({ length: 30 }, (_, i) => spot((i / 29) * 0.985, 1, side, 0.0)), 0.085, STEEL, { shine: 0.6, snow: 1 }, 5, 70);
    // upright frames that show through the plates forward, as on ice breakers
    for (let i = 0; i < 9; i++) {
      const s = 0.60 + i * 0.03;
      p.tube([0.06, 0.25, 0.45, 0.64].map((v) => spot(s, v, side, 0.03)), 0.045, GREY, { shine: 0.35 }, 4, 4);
    }
    // portholes with rings, lit from inside
    for (let i = 0; i < 26; i++) {
      const s = 0.07 + i * 0.0265;
      if ([5, 6, 13, 19].includes(i)) continue;
      const [x, y, z] = spot(s, 0.80 - 0.12 * ramp((s - 0.5) * 2), side, 0.05);
      const turn = side > 0 ? 0 : Math.PI;
      p.add(new T.TorusGeometry(0.17, 0.05, 5, 12), STEEL, { shine: 0.7 }, at(x, y, z, 0, turn));
      p.add(new T.CircleGeometry(0.16, 12), i % 3 === 1 ? '#7a3a10' : '#ffb347', { glow: 1 }, at(x, y, z + side * 0.01, 0, turn));
    }
    // the anchor in its pocket
    const [ax, ay, az] = spot(0.80, 0.70, side, 0.12);
    const lean = at(ax, ay, az, side * 0.22, side > 0 ? 0.42 : Math.PI - 0.42);
    const put = (g: T.BufferGeometry, m: T.Matrix4, c = STEEL) => p.add(g, c, { shine: 0.55 }, lean.clone().multiply(m));
    put(new T.TorusGeometry(0.36, 0.10, 6, 18), at(0, 0.45, -0.05), DARK);
    put(new T.CylinderGeometry(0.08, 0.10, 1.3, 7), at(0, -0.15, 0.02));
    put(new T.TorusGeometry(0.62, 0.09, 6, 14, Math.PI * 0.8), at(0, -0.1, 0.04, 0, 0, Math.PI * 1.1));
    for (const k of [-1, 1]) put(new T.ConeGeometry(0.2, 0.5, 4), at(k * 0.6, -0.12, 0.04, 0, 0, k * -0.25, [1, 1, 0.5]));
    if (side > 0) {
      // the stem: a bar of steel that meets the ice first; bolts along the wedge's edge
      p.tube([0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => { const [x, y] = spot(1, v, 1); return [x + 0.02, y, 0]; }), 0.10, '#9fb4cc', { shine: 0.88 }, 8, 14);
    }
    for (let i = 0; i < 11; i++) p.add(new T.SphereGeometry(0.075, 7, 5), '#c4d2e4', { shine: 0.7 }, spot(0.879, 0.10 + i * 0.085, side, 0.02));
    // draught marks near the stem and freeing ports in the bulwark
    for (let i = 0; i < 6; i++) p.box(0.17, 0.07, 0.02, '#e8eef5', {}, at(...spot(0.845, 0.16 + i * 0.075, side, 0.04), 0, side * -0.35, 0));
    for (let i = 0; i < 14; i++) p.box(0.5, 0.13, 0.03, '#050b18', {}, at(...spot(0.10 + i * 0.05, 0.93, side, 0.0)));
    // ropes and fenders
    for (let i = 0; i < 5; i++) {
      const s = 0.12 + i * 0.105, [x, y, z] = spot(s, 0.98, side, 0.16);
      p.tube([[x, y, z], [x + 0.03, y - 0.6, z + side * 0.05]], 0.025, '#c9b38a', {}, 4);
      p.add(new T.TorusGeometry(0.26, 0.11, 7, 14), '#0a1120', { shine: 0.15, snow: 0.8 }, at(x, y - 0.85, z + side * 0.05, 0, 0.1));
    }
  }
  // --- the deck
  const top: number[] = [], idx: number[] = [];
  for (let i = 0; i <= 48; i++) {
    const s = i / 48;
    for (const side of [1, -1]) top.push(along(s, 1), deck(s) - 0.42, side * beam(s) * 0.985);
    if (i < 48) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const d = new T.BufferGeometry();
  d.setAttribute('position', new T.Float32BufferAttribute(top, 3));
  d.setIndex(idx);
  p.add(d, '#5b6f8e', { snow: 1 });
  // --- houses: two low tiers, the ring of windows, the roof
  p.add(oval(8.4, 2.55, 2.0, 3.55, -0.9, 0.985, 56, 3).g, '#33588c', { plate: 0.9, shine: 0.25 });
  p.add(lid(8.5, 2.62, 3.56, -0.9, 3), '#6b7f9d', { snow: 1 });
  p.add(oval(6.0, 2.35, 3.5, 4.35, 0.9, 0.97, 56, 2.4).g, '#2b4c7c', { plate: 0.9, shine: 0.3 });
  p.add(lid(6.35, 2.75, 4.36, 0.9, 2.4), '#6b7f9d', { snow: 1 });
  p.add(oval(6.35, 2.75, 4.20, 4.36, 0.9, 1, 56, 2.4).g, STEEL, { shine: 0.7 });
  const ring = oval(5.35, 2.28, 4.42, 5.42, 1.1, 1.05, 60, 2.4);
  p.add(ring.g, '#0a1730', { shine: 0.5 });
  // panes with frames between them, leaning out as on a real bridge
  const N = 30, wide = oval(5.35, 2.28, 0, 1, 1.1, 1, N, 2.4), high = oval(5.35, 2.28, 0, 1, 1.1, 1.05, N, 2.4);
  for (let i = 0; i < N; i++) {
    const [a, b] = [wide.point(i, 1.01), wide.point(i + 1, 1.01)];
    const [c, e] = [high.point(i, 1.058), high.point(i + 1, 1.058)];
    const mix = (u: number[], v: number[], k: number) => u.map((x, j) => x + (v[j] - x) * k);
    const q = [mix(a, b, 0.07), mix(a, b, 0.93), mix(c, e, 0.07), mix(c, e, 0.93)];
    const g = new T.BufferGeometry();
    const y = [4.56, 4.56, 5.32, 5.32];
    g.setAttribute('position', new T.Float32BufferAttribute([0, 2, 1, 1, 2, 3].flatMap((k) => [q[k][0], y[k], q[k][2]]), 3));
    g.setAttribute('uv', new T.Float32BufferAttribute([0, 2, 1, 1, 2, 3].flatMap((k) => [i + (k % 2), k > 1 ? 1 : 0]), 2));
    p.add(g, i % 7 === 3 ? '#ff9a3a' : '#ffc15a', { glow: 1 });
    const m = mix(a, c, 0.5);
    p.box(0.10, 0.92, 0.12, STEEL, { shine: 0.6 }, at(m[0], 4.93, m[2], 0, -Math.atan2(m[2] * 5.5, (m[0] - 1.1) * 2.2) + Math.PI / 2));
  }
  p.add(oval(5.95, 2.75, 5.42, 5.66, 1.1, 0.985, 56, 2.4).g, STEEL, { shine: 0.75 });
  p.add(lid(5.95, 2.75, 5.425, 1.1, 2.4), DARK);
  p.add(lid(5.87, 2.71, 5.665, 1.1, 2.4), '#7488a6', { snow: 1 });
  p.add(oval(3.0, 1.95, 5.6, 6.2, 1.5, 0.93, 40, 2.2).g, '#2f5082', { plate: 0.9, shine: 0.35 });
  p.add(lid(2.82, 1.82, 6.2, 1.5, 2.2, 40), '#6b7f9d', { snow: 1 });
  // doors, vents, pipes, ladders and lamps on the houses
  for (const side of [1, -1]) {
    for (const x of [-6.8, -4.1, -1.2, 2.2, 4.6]) {
      p.box(0.62, 1.1, 0.08, '#294a78', { shine: 0.3 }, [x, 2.85, side * 2.56]);
      p.add(new T.CircleGeometry(0.15, 10), '#ffb347', { glow: 1 }, at(x, 3.12, side * 2.61, 0, side > 0 ? 0 : Math.PI));
      p.add(new T.SphereGeometry(0.10, 8, 6), '#fff0c0', { glow: 1 }, [x + 0.7, 3.40, side * 2.62]);
    }
    for (let i = 0; i < 5; i++) p.box(0.09, 0.09, 0.4, STEEL, { shine: 0.4 }, [-7.9 + i * 0.001, 2.3 + i * 0.26, side * 1.4]);
    p.tube([[-5.2, 3.6, side * 2.2], [-5.2, 4.3, side * 2.2], [-4.6, 4.5, side * 2.2], [-3.6, 4.5, side * 2.2]], 0.10, GREY, { shine: 0.4 });
    // a boat in its davits, covered
    const boat = new T.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    p.add(boat, '#d9702a', { shine: 0.2 }, at(-5.0, 4.62, side * 2.55, Math.PI, 0, 0, [1.55, 0.62, 0.5]));
    p.add(boat, '#c8d3e2', { snow: 1 }, at(-5.0, 4.62, side * 2.55, 0, 0, 0, [1.55, 0.24, 0.5]));
    for (const x of [-6.2, -3.8]) p.tube([[x, 3.5, side * 2.4], [x, 4.6, side * 1.9], [x, 5.35, side * 2.2], [x, 5.35, side * 2.6], [x, 4.8, side * 2.6]], 0.06, STEEL, { shine: 0.5 });
    // life rings on the rail
    for (const x of [-0.6, 3.2]) p.add(new T.TorusGeometry(0.26, 0.08, 6, 16), '#ff5a1c', { glow: 0.12 }, at(x, 4.0, side * 2.45));
  }
  // --- the funnel, two masts, the wires between them
  p.add(oval(1.35, 0.85, 3.5, 6.7, -7.0, 0.86, 28).g, NAVY, { plate: 0.8, shine: 0.3 });
  p.add(oval(1.29, 0.81, 5.35, 5.85, -7.0, 0.985, 28).g, ORANGE, { glow: 0.4 });
  p.add(oval(1.22, 0.78, 6.62, 6.8, -7.0, 1.0, 28).g, '#0b1424', { shine: 0.3 });
  p.add(lid(1.15, 0.72, 6.7, -7.0), '#050a14');
  for (const z of [-0.3, 0.3]) p.add(new T.CylinderGeometry(0.16, 0.16, 0.8, 8), GREY, { shine: 0.5 }, [-7.0, 7.0, z]);
  p.tube([[-3.6, 4.2, 0], [-3.6, 9.8, 0]], 0.13, STEEL, { shine: 0.5, snow: 0.5 }, 7);
  p.tube([[-3.6, 8.2, -1.5], [-3.6, 8.2, 1.5]], 0.07, STEEL, { shine: 0.5, snow: 1 });
  p.tube([[-3.6, 9.1, -0.8], [-3.6, 9.1, 0.8]], 0.05, STEEL, { shine: 0.5, snow: 1 });
  p.tube([[-3.6, 6.4, 0], [-4.6, 5.0, 0.9]], 0.05, STEEL), p.tube([[-3.6, 6.4, 0], [-4.6, 5.0, -0.9]], 0.05, STEEL);
  p.box(0.2, 0.32, 1.7, '#dfe7f0', { shine: 0.3 }, [-3.3, 7.4, 0]);
  p.add(new T.SphereGeometry(0.34, 12, 8), '#dbe4ef', { snow: 1 }, [-3.6, 6.7, 0.9]);
  p.add(new T.SphereGeometry(0.11, 8, 6), '#ff4a2a', { glow: 1 }, [-3.6, 9.9, 0]);
  p.tube([[14.6, 4.9, 0], [14.4, 8.4, 0]], 0.10, STEEL, { shine: 0.5, snow: 0.4 }, 7);
  p.add(new T.SphereGeometry(0.13, 8, 6), '#fff2cc', { glow: 1 }, [14.4, 8.5, 0]);
  for (const [a, b] of [[[-3.6, 9.7, 0], [14.4, 8.3, 0]], [[-3.6, 9.7, 0], [-15.6, 3.4, 0]], [[-3.6, 8.2, 1.4], [-7.6, 3.7, 2.2]], [[-3.6, 8.2, -1.4], [-7.6, 3.7, -2.2]], [[14.4, 8.3, 0], [20.2, 5.7, 0]]] as const) {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.35, (a[2] + b[2]) / 2] as [number, number, number];
    p.tube([[...a], m, [...b]], 0.022, '#8fa3bd', {}, 3, 8);
  }
  // --- fore deck: hatch, windlass, bollards, a crane; after deck: winch, crates
  const y0 = (x: number) => deck((x + LENGTH / 2) / LENGTH) - 0.42;
  p.box(2.6, 0.5, 2.2, '#3a5c8e', { plate: 0.8, snow: 1 }, [10.1, y0(10.1) + 0.3, 0]);
  p.add(new T.CylinderGeometry(0.42, 0.42, 1.5, 14), GREY, { shine: 0.5 }, at(13.2, y0(13) + 0.6, 0, Math.PI / 2));
  for (const z of [-0.9, 0.9]) p.add(new T.CylinderGeometry(0.62, 0.62, 0.16, 16), ORANGE, { glow: 0.1 }, at(13.2, y0(13) + 0.6, z, Math.PI / 2));
  for (const x of [11.9, 15.2]) for (const z of [-0.75, 0.75]) p.add(new T.CylinderGeometry(0.16, 0.14, 0.6, 8), STEEL, { shine: 0.5, snow: 1 }, [x, y0(x) + 0.4, z * (x > 14 ? 0.7 : 1.6)]);
  p.add(new T.CylinderGeometry(0.42, 0.5, 1.5, 12), GREY, { shine: 0.4 }, [7.9, y0(7.9) + 0.8, 0]);
  for (const z of [-0.17, 0.17]) p.tube([[7.9, y0(7.9) + 1.6, z], [12.6, y0(7.9) + 3.4, z]], 0.06, ORANGE, { glow: 0.15 }, 4);
  for (let i = 0; i < 9; i++) {
    const [a, b] = [i / 9, (i + 0.5) / 9];
    p.tube([[7.9 + 4.7 * a, y0(7.9) + 1.6 + 1.8 * a, i % 2 ? 0.17 : -0.17], [7.9 + 4.7 * b, y0(7.9) + 1.6 + 1.8 * b, i % 2 ? -0.17 : 0.17]], 0.035, ORANGE, { glow: 0.15 }, 3);
  }
  p.tube([[12.6, y0(7.9) + 3.4, 0], [12.6, y0(7.9) + 1.7, 0]], 0.02, STEEL, {}, 3);
  p.box(1.5, 0.8, 1.6, '#c86a2c', { plate: 0.7, snow: 1 }, [-11.4, y0(-11.4) + 0.45, 0.8]);
  p.box(1.2, 0.6, 1.2, '#4b6a96', { plate: 0.7, snow: 1 }, [-11.6, y0(-11.4) + 0.35, -0.9]);
  p.add(new T.CylinderGeometry(0.5, 0.5, 1.8, 14), GREY, { shine: 0.5 }, at(-13.9, y0(-13.9) + 0.65, 0, Math.PI / 2));
  for (const x of [-9.4, -10.0]) {
    p.add(new T.CylinderGeometry(0.22, 0.26, 1.2, 10), GREY, { shine: 0.4 }, [x, y0(x) + 0.7, 1.3]);
    p.add(new T.SphereGeometry(0.36, 10, 8), GREY, { shine: 0.4, snow: 1 }, [x + 0.1, y0(x) + 1.35, 1.3]);
  }
  // --- rails: posts and two wires, on the deck's edge and round the bridge
  for (const side of [1, -1]) {
    const line = (h: number) => Array.from({ length: 28 }, (_, i): [number, number, number] => { const [x, y, z] = spot((i / 27) * 0.62, 1, side, -0.08); return [x, y + h, z]; });
    for (const h of [0.36, 0.72]) p.tube(line(h), 0.022, STEEL, {}, 3, 54);
    for (const [x, y, z] of line(0)) p.add(new T.CylinderGeometry(0.028, 0.028, 0.74, 4), STEEL, {}, [x, y + 0.36, z]);
  }
  for (const [rx, rz, x, y, b, n] of [[6.3, 2.7, 0.9, 4.36, 2.4, 44], [5.8, 2.65, 1.1, 5.66, 2.4, 40]] as const) {
    const { point } = oval(rx, rz, 0, 1, x, 1, n, b);
    const round = Array.from({ length: n + 1 }, (_, i): [number, number, number] => { const q = point(i, 0.985); return [q[0], y, q[2]]; });
    for (const h of [0.25, 0.5]) p.tube(round.map(([u, v, w]) => [u, v + h, w]), 0.02, STEEL, {}, 3, n);
    round.forEach(([u, v, w], i) => i % 2 || p.add(new T.CylinderGeometry(0.024, 0.024, 0.5, 4), STEEL, {}, [u, v + 0.25, w]));
  }
  // icicles under the roof and the rail cap
  const rnd = dice(77);
  for (let i = 0; i < 46; i++) {
    const q = oval(5.95, 2.75, 0, 1, 1.1, 1, 92, 2.4).point(Math.floor(rnd() * 92), 1), l = 0.14 + rnd() * 0.38;
    p.add(new T.ConeGeometry(0.045, l, 4), '#bfe6ff', { shine: 0.8, glow: 0.12 }, at(q[0], 5.42 - l / 2, q[2], Math.PI));
  }
  return p.build();
}

/** the navigator on the wing of the bridge: long coat, tied hair, one hand on the rail. Small: read as a shape, not a face */
function navigator() {
  const p = new Parts();
  const coat = '#1b2f5c';
  p.add(new T.LatheGeometry([[0.0, 0], [0.30, 0], [0.27, 0.30], [0.205, 0.72], [0.215, 0.98], [0.235, 1.16], [0.12, 1.30], [0.0, 1.31]].map(([r, y]) => new T.Vector2(r, y)), 14), coat, {}, at(0, 0, 0, 0, 0, 0, [1, 1, 0.8]));
  p.add(new T.CylinderGeometry(0.303, 0.305, 0.045, 14, 1, true), ORANGE, { glow: 0.5 }, at(0, 0.03, 0, 0, 0, 0, [1, 1, 0.8]));
  p.add(new T.CylinderGeometry(0.155, 0.135, 0.15, 12, 1, true), ORANGE, { glow: 0.3 }, [0, 1.31, 0]);
  p.add(new T.SphereGeometry(0.135, 12, 10), '#b06f45', {}, at(0.015, 1.50, 0, 0, 0, 0, [0.95, 1.12, 0.92]));
  p.add(new T.SphereGeometry(0.15, 12, 10), '#0c0f1d', { shine: 0.3 }, at(-0.03, 1.545, 0, 0, 0, -0.3, [1, 1, 1]));
  p.tube([[-0.14, 1.56, 0], [-0.34, 1.52, 0.03], [-0.50, 1.36, 0.08], [-0.62, 1.30, 0.05]], 0.055, '#0c0f1d', { shine: 0.3 }, 6, 10);
  p.tube([[0.02, 1.16, 0.2], [0.16, 0.92, 0.27], [0.40, 0.80, 0.2]], 0.065, coat, {}, 6, 6);
  p.tube([[0.0, 1.16, -0.2], [-0.05, 0.88, -0.29], [0.08, 0.66, -0.3]], 0.065, coat, {}, 6, 6);
  p.add(new T.SphereGeometry(0.07, 8, 6), '#0f1a34', {}, [0.42, 0.79, 0.2]);
  return p.build();
}

export class Ship {
  readonly group = new T.Group();
  /** the searchlight's place and way in the scene, for what it shines on */
  readonly beamFrom = new T.Vector3();
  readonly beamTo = new T.Vector3(1, 0, 0);
  private readonly light = new T.Group();
  private readonly dish = new T.Group();
  private readonly u;
  private readonly lamps = [{ value: new T.Vector3() }, { value: new T.Vector3() }];
  private way: [number, number] = [0, 0];

  constructor(air: Air, baked: Baked) {
    const g = this.group;
    const mat = shipMaterial(air, baked, plating(), this.lamps);
    g.add(new T.Mesh(body(), mat));
    const crew = new T.Mesh(navigator(), mat);
    crew.position.set(6.55, 4.36, 1.05);
    crew.scale.setScalar(1.12);
    g.add(crew);

    // --- the searchlight: drum with ribs, trunnions, glass with rings and a grid
    const { light } = this;
    light.position.set(1.5, 7.75, 0);
    const p = new Parts();
    const turn = (points: [number, number][], n = 40) => {
      const l = new T.LatheGeometry(points.map(([r, x]) => new T.Vector2(r, x)), n);
      l.rotateZ(-Math.PI / 2);
      return l;
    };
    p.add(turn([[0.0, -2.35], [0.45, -2.3], [0.62, -2.05], [0.66, -1.75], [0.98, -1.6], [1.12, -1.35], [1.16, -1.3], [1.16, -1.18], [1.08, -1.16], [1.10, -0.9], [1.24, -0.88], [1.24, -0.74], [1.13, -0.72], [1.17, -0.42], [1.32, -0.40], [1.32, -0.24], [1.22, -0.22], [1.27, 0.2]]), '#3d5a86', { plate: 0.5, shine: 0.55 }, undefined, false);
    p.add(turn([[1.27, 0.2], [1.62, 0.24], [1.70, 0.32], [1.70, 0.72], [1.62, 0.80], [1.42, 0.80], [1.36, 0.60]]), STEEL, { shine: 0.85 });
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      p.add(new T.CylinderGeometry(0.07, 0.07, 0.1, 6), BRASS, { shine: 0.7 }, at(0.80, 1.55 * Math.sin(a), 1.55 * Math.cos(a), 0, 0, Math.PI / 2));
      if (i % 2 === 0) p.box(1.3, 0.10, 0.09, GREY, { shine: 0.5 }, at(-0.5, 1.28 * Math.sin(a), 1.28 * Math.cos(a), -a));
    }
    // a visor above the glass, with snow on it
    p.add(turn([[1.72, 0.7], [1.80, 1.35], [1.76, 1.36], [1.68, 0.72]].map(([r, x]) => [r, x] as [number, number])), GREY, { shine: 0.5 });
    light.add(new T.Mesh(p.build(), mat));
    const yoke = new Parts();
    for (const z of [-1.55, 1.55]) {
      yoke.box(0.62, 1.75, 0.16, GREY, { shine: 0.5, plate: 0.3 }, [-0.2, -0.75, z]);
      yoke.add(new T.CylinderGeometry(0.34, 0.34, 0.24, 16), BRASS, { shine: 0.8 }, at(-0.2, 0, z * 1.06, Math.PI / 2));
    }
    yoke.box(0.9, 0.2, 3.3, GREY, { shine: 0.5 }, [-0.2, -1.55, 0]);
    this.dish.add(new T.Mesh(yoke.build(), mat));
    this.dish.position.copy(light.position);
    g.add(this.dish);

    this.u = { ...air.u, noise: { value: baked.noise }, kind: { value: 0 } };
    const code = /* glsl */ `
      void main() {
        vec3 o = vec3(0.0);
        if (kind < 0.5) {
          // the glass: a white core, rings of a stepped lens, a grid in front
          float r = length(vP.yz) / 1.40;
          float rings = 0.5 + 0.5 * cos(r * 34.0);
          float grid = max(smoothstep(0.42, 0.47, abs(fract(vP.y * 1.45) - 0.5)), smoothstep(0.42, 0.47, abs(fract(vP.z * 1.45) - 0.5)));
          o = mix(vec3(1.0, 0.92, 0.62), vec3(0.95, 0.36, 0.03), smoothstep(0.0, 0.85, r)) * (0.66 + 0.30 * rings);
          o *= 1.0 - 0.38 * grid * smoothstep(0.12, 0.4, r);
          gl_FragColor = vec4(o, 1.0);
        } else if (kind < 1.5) {
          // the beam: soft at its sides, fading on its way, with mist and snow drifting through
          float side = abs(dot(normalize(vN), normalize(vV)));
          float mist = texture2D(noise, vec2(vP.x * 0.022 - time * 0.03, vP.y * 0.05 + time * 0.006)).r;
          float fine = texture2D(noise, vec2(vP.x * 0.09 - time * 0.05 * wind, vP.y * 0.16)).b;
          float fade = exp(-vP.x * 0.058) * smoothstep(0.0, 1.2, vP.x) * smoothstep(38.0, 26.0, vP.x);
          o = mix(vec3(1.0, 0.50, 0.13), vec3(1.0, 0.70, 0.34), pow(side, 5.0)) * pow(side, 2.1) * fade * (0.45 + 0.9 * mist + 0.25 * snow * fine) * (0.62 + 0.30 * snow);
          gl_FragColor = vec4(o, 1.0);
        } else {
          float r = length(vP.xy);
          o = vec3(1.0, 0.56, 0.18) * (0.34 * pow(max(0.0, 1.0 - r), 2.6) + 0.26 * exp(-abs(vP.y) * 42.0) * pow(max(0.0, 1.0 - abs(vP.x)), 2.5)) + vec3(1.0, 0.9, 0.7) * 0.26 * exp(-r * r * 90.0);
          gl_FragColor = vec4(o * facing, 1.0);
        }
        #include <colorspace_fragment>
      }`;
    const glow = (kind: number, extra: T.ShaderMaterialParameters = {}) => new T.ShaderMaterial({
      uniforms: { ...this.u, kind: { value: kind }, facing: { value: 1 }, flip },
      vertexShader: /* glsl */ `
        uniform float kind, flip; varying vec3 vP, vN, vV;
        void main() {
          vP = position;
          vec4 p = modelMatrix * vec4(kind > 1.5 ? vec3(0.0) : position, 1.0);
          p.y *= flip; p = viewMatrix * p;
          if (kind > 1.5) { p.xy += position.xy * 8.5; p.z += 2.2; }
          vN = normalMatrix * normal; vV = -p.xyz;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `varying vec3 vP, vN, vV; uniform sampler2D noise; uniform float kind, facing; ${Air.head(code)}\n${code}`,
      ...extra,
    });
    const R = 3.0, open = Math.asin(1.42 / R);
    const dome = new T.SphereGeometry(R, 36, 8, 0, Math.PI * 2, 0, open);
    dome.rotateZ(-Math.PI / 2);
    dome.translate(0.62 - R * Math.cos(open), 0, 0);
    light.add(new T.Mesh(dome, glow(0)));
    const cone = new T.CylinderGeometry(8.4, 1.3, 38, 48, 1, true);
    cone.rotateZ(-Math.PI / 2);
    cone.translate(19.4, 0, 0);
    const ray = new T.Mesh(cone, glow(1, { ...ADD, side: T.FrontSide }));
    ray.renderOrder = 20;
    const halo = new T.Mesh(new T.PlaneGeometry(2, 2), glow(2, { ...ADD }));
    halo.position.x = 0.8;
    halo.renderOrder = 21;
    halo.frustumCulled = false;
    this.halo = halo.material as T.ShaderMaterial;
    light.add(ray, halo);
    g.add(light);
  }
  private readonly halo: T.ShaderMaterial;

  aim(way: [number, number]) {
    this.way = way;
  }

  update(t: number, calm: boolean, camera: T.Camera) {
    const k = calm ? 0 : 1;
    const { group, light } = this;
    // she heaves slowly, and the light searches the sea ahead
    group.rotation.z = 0.010 * k * Math.sin(t * 0.9);
    group.rotation.x = 0.012 * k * Math.sin(t * 0.63 + 1);
    group.position.y = 0.09 * k * Math.sin(t * 0.8 + 0.5);
    light.rotation.y = this.way[0] + 0.16 * k * Math.sin(t * 0.21);
    light.rotation.z = this.way[1] + 0.03 * k * Math.sin(t * 0.17 + 2);
    this.dish.rotation.y = light.rotation.y;
    group.updateMatrixWorld();
    light.getWorldPosition(this.beamFrom);
    this.beamTo.set(1, 0, 0).transformDirection(light.matrixWorld);
    // the halo grows as the lamp turns to the viewer
    const face = camera.position.clone().sub(this.beamFrom).normalize().dot(this.beamTo);
    this.halo.uniforms.facing.value = 0.55 + 0.6 * Math.max(0, face);
    this.lamps[0].value.copy(this.beamFrom).addScaledVector(this.beamTo, 1.8);
    group.localToWorld(this.lamps[1].value.set(8.8, 5.4, 0));
  }
}
