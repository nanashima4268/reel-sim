import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Chassis } from './chassis.ts';

/**
 * The hall around the machine: the island it stands in, its neighbours, the floor and the ceiling.
 * It is drawn into a small picture of its own, blurred, and only when the camera has moved; during play the
 * cabinet is drawn over that one picture, so the hall costs a single textured quad.
 * Everything is original and out of focus: the neighbours are arrangements of light, not machines
 * that exist, and nothing here follows the game (docs/specs/cabinet.md).
 */
export interface HallLook {
  /** boards of the island: fascia behind the counters, fillers between machines, plinth */
  fascia: string;
  filler: string;
  plinth: string;
  trim: string;
  floor: { a: string; b: string; tile: number; rough: number };
  ceiling: string;
  wall: string;
  /** colour of the ceiling lights and how much of it reaches the boards */
  light: string;
  ambient: number;
  spot: number;
  /** ceiling fittings: round downlights or lines along the aisle */
  fitting: 'round' | 'line';
  /** strip of light along the top of the island */
  cove: { color: string; power: number };
  /** brightness of the neighbours' panels, and their hues */
  glow: number;
  hues: number[];
  /** blur at the machine's front, in millimetres */
  blur: number;
}

/** one hall for each machine (decision 0027): a bright one, a dark one, and a warm one of about 2010 */
export const HALL_LOOKS: Record<string, HallLook> = {
  m1: {
    fascia: '#a8a194', filler: '#6d665d', plinth: '#54493f', trim: '#b9b6ae',
    floor: { a: '#958b7a', b: '#817665', tile: 450, rough: 0.28 },
    ceiling: '#d8d2c8', wall: '#c9bda9', light: '#ffe9cf', ambient: 1.05, spot: 1.05, fitting: 'round',
    cove: { color: '#ffe2bd', power: 1.4 }, glow: 0.6, hues: [0.98, 0.58, 0.1, 0.5], blur: 8,
  },
  m2: {
    fascia: '#30303a', filler: '#24242b', plinth: '#1b1b20', trim: '#6a6c78',
    floor: { a: '#3b2a3c', b: '#2b2030', tile: 600, rough: 0.85 },
    ceiling: '#1b1c22', wall: '#20202a', light: '#dfe8ff', ambient: 0.7, spot: 0.9, fitting: 'line',
    cove: { color: '#6a7dff', power: 1.2 }, glow: 0.5, hues: [0.6, 0.52, 0.78, 0.12], blur: 8,
  },
  m3: {
    fascia: '#8d5f3c', filler: '#4a2f22', plinth: '#3a241b', trim: '#a88a58',
    floor: { a: '#5a2224', b: '#471a1e', tile: 500, rough: 0.92 },
    ceiling: '#b7a184', wall: '#8a6a4a', light: '#ffd09a', ambient: 1, spot: 1.5, fitting: 'round',
    cove: { color: '#ffc27a', power: 1.4 }, glow: 0.48, hues: [0.08, 0.6, 0.35, 0.98], blur: 8,
  },
};

const PITCH = 620;
/** the machine's own width, between the boards */
const WIDTH = 475;
const BELOW = 640;
const HEADROOM = 2900;

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${(h % 1) * 360},${s * 100}%,${l * 100}%,${a})`;

/** a neighbour's front as light only: a lit sign, a picture or a pattern, three pale strips, a lower panel */
function face(hue: number, kind: number) {
  return canvas(190, 324, (g) => {
    g.fillStyle = '#050507';
    g.fillRect(0, 0, 190, 324);
    const soft = (x: number, y: number, w: number, h: number, stops: string[]) => {
      const p = g.createLinearGradient(x, y, x + w * 0.6, y + h);
      stops.forEach((s, i) => p.addColorStop(i / (stops.length - 1), s));
      g.fillStyle = p;
      g.beginPath();
      g.roundRect(x, y, w, h, 5);
      g.fill();
    };
    const blobs = (x: number, y: number, w: number, h: number, n: number) => {
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      for (let i = 0; i < n; i++) {
        const [u, v] = [(i * 0.618 + kind * 0.31) % 1, (i * 0.379 + kind * 0.17) % 1];
        const r = 12 + ((i * 37) % 22);
        const p = g.createRadialGradient(x + u * w, y + v * h, 0, x + u * w, y + v * h, r);
        p.addColorStop(0, hsl(hue + (i % 3) * 0.09, 0.55, 0.4 + (i % 2) * 0.28, 0.8));
        p.addColorStop(1, hsl(hue, 0.55, 0.5, 0));
        g.fillStyle = p;
        g.fillRect(x, y, w, h);
      }
      g.restore();
    };
    soft(3, 6, 184, 278, ['#4a4a50', '#1c1c21', '#34343a']);
    soft(14, 8, 162, 154, ['#060608', '#0a0a0d']);
    soft(3, 168, 184, 34, ['#2b2b31', '#101014']);
    soft(22, 10, 146, 26, [hsl(hue, 0.6, 0.34), hsl(hue + 0.06, 0.55, 0.7), hsl(hue, 0.6, 0.34)]);
    soft(26, 44, 138, kind % 2 ? 62 : 48, [hsl(hue + 0.05, 0.6, 0.2), hsl(hue, 0.7, 0.4), hsl(hue + 0.12, 0.6, 0.25)]);
    blobs(26, 44, 138, kind % 2 ? 62 : 48, 7);
    for (let i = 0; i < 3; i++) {
      soft(34 + i * 42, 112, 38, 44, ['#c9c9c4', '#f2f1ec', '#b4b3ae']);
      for (let j = 0; j < 3; j++) {
        g.fillStyle = hsl([0.98, 0.6, 0.33, 0.13][(i * 2 + j + kind) % 4], 0.65, 0.42);
        g.beginPath();
        g.ellipse(53 + i * 42, 120 + j * 14, 11, 4.5, 0, 0, 7);
        g.fill();
      }
    }
    for (let i = 0; i < 3; i++) {
      g.fillStyle = '#ff5238';
      g.beginPath();
      g.arc(74 + i * 21, 189, 5, 0, 7);
      g.fill();
    }
    soft(18, 206, 154, 66, [hsl(hue, 0.55, 0.42), hsl(hue + 0.06, 0.5, 0.74), hsl(hue + 0.02, 0.6, 0.34)]);
    blobs(18, 206, 154, 66, 6);
    // side light
    for (const x of [6, 179]) soft(x, 16, 5, 140, [hsl(hue + 0.06, 0.6, 0.62), hsl(hue, 0.6, 0.34)]);
  });
}

function buildHall(look: HallLook, ch: Chassis, environment: T.Texture) {
  const room = new T.Scene();
  room.environment = environment;
  room.environmentIntensity = 0.35;
  const unit = new T.BoxGeometry();
  const matte = (color: string, roughness = 0.7, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const lit = (color: T.ColorRepresentation, k: number, map?: T.Texture) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), map: map ?? null });
  const box = (mat: T.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, parent: T.Object3D = room) => {
    const m = new T.Mesh(unit, mat);
    m.scale.set(x1 - x0, y1 - y0, z1 - z0);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    parent.add(m);
    return m;
  };
  const [top, bottom] = [ch.top, ch.bottom];
  const floorY = bottom - BELOW;
  const ceilingY = floorY + HEADROOM;
  const LAST = 6;
  const end = (LAST + 0.5) * PITCH;

  // --- shell
  const { a, b, tile, rough } = look.floor;
  const tiles = canvas(256, 256, (g) => {
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      g.fillStyle = (x + y) % 2 ? a : b;
      g.fillRect(x * 128, y * 128, 128, 128);
      g.strokeStyle = '#0003';
      g.strokeRect(x * 128, y * 128, 128, 128);
    }
  });
  tiles.wrapS = tiles.wrapT = T.RepeatWrapping;
  tiles.repeat.set(16000 / tile / 2, 10000 / tile / 2);
  const floor = new T.Mesh(new T.PlaneGeometry(16000, 10000), new T.MeshStandardMaterial({ map: tiles, roughness: rough }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, floorY, 0);
  room.add(floor);
  const ceiling = matte(look.ceiling, 0.95);
  // faces down only: the camera may rise above it, and then looks through
  const overhead = (mat: T.Material, w: number, d: number, x: number, y: number, z: number) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, d), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    room.add(m);
  };
  overhead(ceiling, 16000, 10500, 0, ceilingY, -1750);
  box(matte(look.wall, 0.9), -8000, 8000, floorY, ceilingY, -7020, -7000);
  for (const s of [-1, 1]) box(matte(look.wall, 0.9), s * 8000 - 10, s * 8000 + 10, floorY, ceilingY, -7000, 3500);

  // --- ceiling lights: seen themselves, and as light on the boards
  const bulb = lit(look.light, 7);
  for (const z of [900, -2600, -5200]) {
    if (look.fitting === 'line') overhead(bulb, 14000, 44, 0, ceilingY - 3, z);
    else for (let x = -6000; x <= 6000; x += 1500) overhead(bulb, 150, 150, x, ceilingY - 3, z); // round once blurred
  }
  room.add(new T.HemisphereLight(look.light, new T.Color(look.floor.a), look.ambient));
  for (const x of [-1500, 0, 1500]) {
    const s = new T.SpotLight(look.light, 9 * look.spot, 0, 0.95, 0.9, 0);
    s.position.set(x, ceilingY - 20, 900);
    s.target.position.set(x, floorY, 700);
    s.intensity = 0.9 * look.spot;
    room.add(s, s.target);
  }

  // --- the island
  const fascia = matte(look.fascia, 0.55);
  const filler = matte(look.filler, 0.5);
  const plinth = matte(look.plinth, 0.6);
  const trim = matte(look.trim, 0.3, 0.8);
  const black = matte('#0b0b0e', 0.4);
  const cloth = matte('#121216', 0.85);
  box(plinth, -end, end, floorY + 90, bottom - 34, -560, -40);
  box(black, -end, end, floorY, floorY + 90, -520, -90); // toe space
  box(trim, -end, end, bottom - 34, bottom, -560, 46); // the ledge the machines stand on
  box(fascia, -end, end, top - 2, top + 300, -560, -150);
  box(trim, -end, end, top - 6, top + 6, -560, 6); // the shelf the counters stand on
  box(trim, -end, end, top + 300, top + 312, -570, -120);
  box(lit(look.cove.color, look.cove.power), -end, end, top + 286, top + 296, -152, -148);
  box(filler, -end, end, bottom, top - 6, -560, -300);
  // the next island, seen over the top of this one
  box(fascia, -end, end, floorY, top + 312, -4600, -3600);
  box(lit(look.cove.color, look.cove.power * 0.8), -end, end, top + 230, top + 260, -3598, -3590);

  const faces = look.hues.map((h, i) => lit('#ffffff', 1.5 * look.glow, face(h, i)));
  const screen = canvas(230, 103, (g) => {
    g.fillStyle = '#060609';
    g.fillRect(0, 0, 230, 103);
    g.fillStyle = '#ff5a2c';
    for (const x of [52, 72]) g.fillRect(x, 22, 13, 28);
    g.fillStyle = '#58e07c';
    for (const x of [60, 74]) g.fillRect(x, 64, 9, 18);
    g.fillStyle = '#e8e8e6';
    g.fillRect(10, 62, 26, 26);
    const p = g.createLinearGradient(130, 20, 220, 70);
    p.addColorStop(0, '#3a62b8');
    p.addColorStop(1, '#16254a');
    g.fillStyle = p;
    g.fillRect(130, 20, 82, 46);
  });
  const counter = lit('#ffffff', 1.1, screen);
  const slot = lit('#48e08a', 1.5);
  const shown = lit('#7fa8ff', 0.8);
  const plate = new T.PlaneGeometry(1, 1);
  const show = (mat: T.Material, w: number, h: number, x: number, y: number, z: number, parent: T.Object3D = room) => {
    const m = new T.Mesh(plate, mat);
    m.scale.set(w, h, 1);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  // soft shade where a machine or a counter stands against the boards: the light comes from above and in front
  const shade = (draw: (g: CanvasRenderingContext2D) => void) =>
    new T.MeshBasicMaterial({ color: '#000000', transparent: true, depthWrite: false, alphaMap: canvas(64, 64, (g) => (g.fillStyle = '#000', g.fillRect(0, 0, 64, 64), draw(g))) });
  const pool = shade((g) => {
    g.filter = 'blur(7px)';
    g.fillStyle = '#a0a0a0';
    g.fillRect(12, 12, 40, 40);
  });
  const sides = shade((g) => {
    const p = g.createLinearGradient(0, 0, 64, 0);
    for (const [at, c] of [[0, '#b8b8b8'], [0.3, '#404040'], [0.7, '#404040'], [1, '#b8b8b8']] as const) p.addColorStop(at, c);
    g.fillStyle = p;
    g.fillRect(0, 0, 64, 64);
  });
  const fade = shade((g) => {
    const p = g.createLinearGradient(0, 0, 0, 64);
    p.addColorStop(0, '#d0d0d0');
    p.addColorStop(1, '#000');
    g.fillStyle = p;
    g.fillRect(0, 0, 64, 64);
  });
  show(fade, 2 * end, 620, 0, floorY + 1, 220).rotation.x = -Math.PI / 2; // under the overhang of the island
  show(fade, 2 * end, 90, 0, bottom - 79, -39); // under the ledge
  for (let k = -LAST; k <= LAST; k++) {
    const x = k * PITCH;
    const gap = PITCH - WIDTH;
    // between this machine and the next: a filler board with the slim unit that lends medals
    const x0 = x + WIDTH / 2;
    box(filler, x0 + 3, x0 + gap - 3, bottom, top - 6, -300, -34);
    box(black, x0 + 10, x0 + 82, bottom + 30, top - 40, -40, -6);
    show(slot, 34, 7, x0 + 46, top - 74, -5);
    show(shown, 44, 34, x0 + 46, top - 170, -5);
    show(trim, 40, 6, x0 + 46, top - 262, -5);
    show(trim, 50, 90, x0 + 46, bottom + 250, -5);
    show(sides, gap - 6, top - bottom - 6, x0 + gap / 2, (top + bottom) / 2, -33);
    show(pool, 640, 330, x, top + 95, -149);
    show(pool, 620, 200, x, bottom + 1, -10).rotation.x = -Math.PI / 2;
    if (!k) continue;
    const kind = ((k * 7) % faces.length + faces.length) % faces.length;
    box(black, x - WIDTH / 2, x + WIDTH / 2, bottom, top, -262, 0);
    show(faces[kind], WIDTH, top - bottom, x, (top + bottom) / 2, 1);
    box(black, x - 215, x + 215, bottom + 318, bottom + 372, 0, 78); // console
    box(black, x - 225, x + 225, bottom + 20, bottom + 90, 0, 110); // tray
    const head = new T.Group();
    head.position.set(x, top + 18, -34);
    head.rotation.x = (15 * Math.PI) / 180;
    room.add(head);
    box(black, -230, 230, 0, 206, -60, 0, head);
    show(counter, 452, 198, 0, 103, 1, head);
    // stools only beyond the reach of the camera (2.1 m to the side): a nearer one would stand before its lens
    if (Math.abs(k) > 3) {
      const seat = floorY + 480;
      box(cloth, x - 190, x + 190, seat, seat + 60, 430, 800);
      box(trim, x - 25, x + 25, floorY, seat, 590, 640);
      box(cloth, x - 170, x + 170, seat + 110, seat + 400, 800, 835);
    }
    // its light on the ledge and the floor before it
    if (Math.abs(k) <= 2) {
      const l = new T.PointLight(new T.Color().setHSL(look.hues[kind], 0.5, 0.7), 0.8 * look.glow * 250, 1500, 1);
      l.position.set(x, -200, 260);
      room.add(l);
    }
  }
  merge(room);
  return room;
}

/** nothing in the hall moves: one mesh for each material */
function merge(room: T.Scene) {
  room.updateMatrixWorld();
  const parts = new Map<T.Material, T.Mesh[]>();
  room.traverse((o) => {
    if (o instanceof T.Mesh) parts.set(o.material as T.Material, [...(parts.get(o.material as T.Material) ?? []), o]);
  });
  for (const [material, list] of parts) {
    const geometry = mergeGeometries(list.map((m) => (m.geometry as T.BufferGeometry).clone().applyMatrix4(m.matrixWorld)))!;
    for (const m of list) m.removeFromParent();
    room.add(new T.Mesh(geometry, material));
  }
}

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BLUR = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 stride;
  varying vec2 vUv;
  void main() {
    vec3 sum = vec3(0.0);
    float all = 0.0;
    for (int i = -8; i <= 8; i++) {
      float w = exp(-float(i * i) / 24.0);
      // a cap keeps one lamp from flooding the picture
      sum += w * min(texture2D(map, vUv + float(i) * stride).rgb, vec3(12.0));
      all += w;
    }
    gl_FragColor = vec4(sum / all, 1.0);
  }`;

/** Puts the hall behind `scene` as its background; redraws it when the camera or the size has changed. */
export function installHall(renderer: T.WebGLRenderer, scene: T.Scene, look: HallLook, ch: Chassis) {
  const room = buildHall(look, ch, scene.environment!);
  const target = (samples: number) => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples, depthBuffer: !!samples });
  const [sharp, across, soft] = [target(4), target(0), target(0)];
  const stride = new T.Vector2();
  const pass = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { map: { value: null }, stride: { value: stride } }, vertexShader: QUAD, fragmentShader: BLUR, depthTest: false, depthWrite: false, toneMapped: false }));
  pass.frustumCulled = false;
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new T.Vector2();
  const seen = new T.Matrix4();
  const now = new T.Matrix4();
  scene.background = soft.texture;
  scene.onBeforeRender = (_r, _s, camera) => {
    if (!(camera instanceof T.PerspectiveCamera)) return;
    renderer.getSize(size);
    // blur in pixels: millimetres at the machine's front, seen from where the camera is. The wider it is, the
    // fewer pixels are needed, which also keeps the taps close enough together not to show as stripes.
    const mm = (2 * camera.position.length() * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom / size.y;
    const taps = look.blur / mm / 3.46;
    const k = Math.min(1, 1100 / Math.max(size.x, size.y), 1.2 / taps);
    const [w, h] = [Math.max(1, Math.round(size.x * k)), Math.max(1, Math.round(size.y * k))];
    now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (now.equals(seen) && sharp.width === w && sharp.height === h) return;
    seen.copy(now);
    for (const t of [sharp, across, soft]) t.setSize(w, h);
    const before = renderer.getRenderTarget();
    const tone = renderer.toneMapping;
    renderer.toneMapping = T.NoToneMapping;
    renderer.setRenderTarget(sharp);
    renderer.clear();
    renderer.render(room, camera);
    const step = Math.max(0.4, taps * k);
    const uniforms = (pass.material as T.ShaderMaterial).uniforms;
    uniforms.map.value = sharp.texture;
    stride.set(step / w, 0);
    renderer.setRenderTarget(across);
    renderer.render(pass, flat);
    uniforms.map.value = across.texture;
    stride.set(0, step / h);
    renderer.setRenderTarget(soft);
    renderer.render(pass, flat);
    renderer.setRenderTarget(before);
    renderer.toneMapping = tone;
  };
  return room;
}
