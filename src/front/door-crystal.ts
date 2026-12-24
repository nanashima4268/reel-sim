import * as T from 'three';
import type { CabinetLights } from './cabinet-lights.ts';
import type { Chassis } from './chassis.ts';
import { capResin, pushButton } from './controls.ts';
import { casting, castings, rounded, type Finish, shell } from './door.ts';
import { legend, turned } from './fittings.ts';
import { extend, skin } from './materials.ts';
import { roundedRect } from './scene.ts';

/** openings of the name plate and of the lower panel, in mm */
export const PLATE_W = 206;
export const RUBY_LOWER_W = 405;

/** LEDs up one side column, then out along the head to the middle */
const LEDS = 24;
/** share of the strip that belongs to the column */
const COLUMN = 0.8;

type V = [number, number, number];

/** Flat facets that know how far along the LED strip they sit (`rise`, 0 at the console, 1 at the top ruby). */
class Facets {
  private readonly at: number[] = [];
  private readonly rise: number[] = [];
  private readonly tone: number[] = [];
  private readonly corner: number[] = [];
  private seed = 5;

  random() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  tri(a: V, b: V, c: V, rise: (p: V) => number, mirror = false) {
    const tone = this.random();
    for (const p of mirror ? [a, c, b] : [a, b, c]) {
      this.at.push(mirror ? -p[0] : p[0], p[1], p[2]);
      this.rise.push(rise(p));
      this.tone.push(tone);
    }
    this.corner.push(1, 0, 0, 0, 1, 0, 0, 0, 1);
  }

  /** a closed prism with a pointed tip, from `from` to `to` */
  shard(from: V, to: V, r: number, sides: number, rise: (p: V) => number, mirror = false) {
    const a = new T.Vector3(...from), b = new T.Vector3(...to);
    const along = b.clone().sub(a);
    const u = new T.Vector3(0, 0, 1).cross(along).normalize();
    const w = along.clone().normalize().cross(u);
    const ring = (k: number, size: number): V[] => Array.from({ length: sides }, (_, i) => {
      const t = ((i + 0.5) / sides) * Math.PI * 2;
      const p = a.clone().addScaledVector(along, k).addScaledVector(u, Math.cos(t) * r * size).addScaledVector(w, Math.sin(t) * r * size);
      return [p.x, p.y, p.z];
    });
    const base = ring(0, 0.78), shoulder = ring(0.74, 1), tip: V = [b.x, b.y, b.z];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.tri(base[i], base[j], shoulder[i], rise, mirror);
      this.tri(base[j], shoulder[j], shoulder[i], rise, mirror);
      this.tri(shoulder[i], shoulder[j], tip, rise, mirror);
    }
  }

  /** a round brilliant seen from the front: table, crown and girdle */
  stone(x: number, y: number, z: number, r: number, depth: number) {
    const ring = (k: number, turn: number, out: number): V[] => Array.from({ length: 12 }, (_, i) => {
      const t = ((i + turn) / 12) * Math.PI * 2;
      return [x + Math.cos(t) * r * k, y + Math.sin(t) * r * k, z + out];
    });
    const girdle = ring(1, 0, 0), crown = ring(0.8, 0.5, depth * 0.66), table = ring(0.5, 0, depth);
    const one = () => 1;
    for (let i = 0; i < 12; i++) {
      const j = (i + 1) % 12;
      this.tri(girdle[i], girdle[j], crown[i], one);
      this.tri(girdle[j], crown[j], crown[i], one);
      this.tri(crown[i], table[j], table[i], one);
      this.tri(crown[i], crown[j], table[j], one);
      this.tri([x, y, z + depth], table[i], table[j], one);
    }
  }

  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.at, 3));
    g.setAttribute('rise', new T.Float32BufferAttribute(this.rise, 1));
    g.setAttribute('tone', new T.Float32BufferAttribute(this.tone, 1));
    g.setAttribute('corner', new T.Float32BufferAttribute(this.corner, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** A plate with one rounded opening, centred on x = 0. */
function collar(w: number, y0: number, y1: number, hole: [w: number, y0: number, y1: number], r = 10) {
  const plate = new T.Shape();
  roundedRect(plate, -w / 2, y0, w, y1 - y0, r);
  const cut = new T.Path();
  roundedRect(cut, -hole[0] / 2, hole[1], hole[0], hole[2] - hole[1], 5);
  plate.holes.push(cut);
  return plate;
}

const polygon = (points: [number, number][], side = 1) => new T.Shape(points.map(([x, y]) => new T.Vector2(x * side, y)));

/**
 * Clear ruby resin over a strip of LEDs. Deep red and dark between the lit facets, with a second layer of facets seen
 * through the first, so it still reads as cut stone when no LED is on.
 */
function crystal(strip: T.DataTexture) {
  const resin = new T.MeshPhysicalMaterial({
    color: '#8a0c24',
  });
  skin(resin);
  // cut stone mirrors more than a flat cover: its facets are what tells it from paint
  resin.specularIntensity = 1;
  const before = extend(resin);
  resin.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.strip = { value: strip };
    shader.vertexShader = 'attribute float rise; attribute float tone; attribute vec3 corner; varying vec3 vCorner; varying vec3 vAt; varying float vTone; varying float vRise;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vTone = tone; vRise = rise; vCorner = corner; vAt = position;',
    );
    shader.fragmentShader = `varying vec3 vCorner; varying vec3 vAt; varying float vTone; varying float vRise; uniform sampler2D strip;
      float spark(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
      // triangular facets of the far side: how bright, and how near an edge
      vec2 inner(vec2 p) {
        p = mat2(0.82, -0.57, 0.57, 0.82) * p;
        vec2 cell = floor(p), f = fract(p);
        float upper = step(1.0, f.x + f.y);
        float edge = min(min(min(f.x, f.y), min(1.0 - f.x, 1.0 - f.y)), abs(f.x + f.y - 1.0) * 0.7);
        return vec2(spark(cell + upper * 37.0), edge);
      }
      ` + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec3 eye = normalize(vViewPosition);
        float facing = saturate(dot(normal, eye));
        // each facet bends the view to another part of the strip, so neighbours never match
        vec2 bend = normal.xy * 0.1 + (vTone - 0.5) * 0.06;
        vec3 led = texture2D(strip, vec2(clamp(vRise + bend.y, 0.01, 0.99), 0.5)).rgb;
        float power = max(led.r, max(led.g, led.b));
        vec2 far = inner((vAt.xy + normal.xy * 26.0 - eye.xy * 14.0) / vec2(15.0, 21.0) + vTone * 7.0);
        float near = min(vCorner.x, min(vCorner.y, vCorner.z));
        float line = 1.0 - smoothstep(0.0, 0.035 + fwidth(near), near);
        float seam = 1.0 - smoothstep(0.0, 0.06, far.y);
        float lobe = pow(facing, 5.0) * (0.25 + 0.75 * vTone);
        // the LEDs sit at the back of the column: its middle is brightest, its flanks fall into the dark
        float depth = 0.3 + 0.7 * pow(facing, 2.0);
        float body = 0.03 + 0.42 * vTone * vTone * (0.3 + 0.7 * vCorner.x) + 0.55 * far.x * far.x * lobe + 0.2 * seam * lobe + 0.22 * line;
        float core = pow(far.x, 7.0) * lobe;
        totalEmissiveRadiance += pow(led, vec3(1.25)) * body * depth * 2.3 + mix(led, vec3(power), 0.5) * core * 2.0;
        diffuseColor.rgb *= 0.15 + 0.5 * vTone + 0.4 * far.x * facing;
        // coloured light shows its own colour, not the resin's
        diffuseColor.rgb *= 1.0 - 0.7 * power;
      `);
  };
  return resin;
}

/** Perforated sheet: one punched picture, no holes in the geometry. */
export function sheet() {
  // staggered round holes, 1.85 mm across at 3.6 mm rows: the tile keeps the millimetre's aspect (3.6 x 6.24 mm)
  const W = 111, H = 64;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b2d34';
  g.fillRect(0, 0, W, H);
  for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H / 2]]) {
    g.fillStyle = '#6a6e79';
    g.beginPath();
    g.arc(x, y + 2, 17, 0, 7);
    g.fill();
    // the dark backing behind the sheet, not a void
    g.fillStyle = '#0b0b0e';
    g.beginPath();
    g.arc(x, y, 16.5, 0, 7);
    g.fill();
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  // shape UVs are in millimetres
  map.repeat.set(1 / 6.24, 1 / 3.6);
  map.anisotropy = 8;
  return new T.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0.35 });
}

/**
 * Machine #2's front: ruby crystals up both sides of a screen that surrounds the reels, a name plate under a large
 * stone between two speakers, and a plain black base without a medal tray.
 * Original design; only its proportions follow docs/research/cabinet-medalless.md.
 */
export function makeCrystalDoor(scene: T.Scene, finish: Finish, ch: Chassis) {
  const { chrome, graphite, black, brass, frame } = finish;
  const batch = castings(finish);
  const { add, box } = batch;
  shell(batch, finish, ch);
  const { top, bottom } = ch;
  const lcd = ch.lcd!;
  const [plateLow, plateHigh] = ch.panels.top;
  const [lowerLow, lowerHigh] = ch.panels.lower;

  // --- head: one solid that overhangs the screen, with a sloping soffit
  const eaves = lcd.y1 + 9;
  const head = new T.Shape();
  head.moveTo(-50, top - 14);
  head.lineTo(26, top - 14);
  head.lineTo(50, plateHigh + 2);
  head.lineTo(52, plateLow - 2);
  head.quadraticCurveTo(52, eaves, 44, eaves - 1);
  head.lineTo(6, eaves - 5);
  head.lineTo(-50, eaves - 5);
  head.closePath();
  const body = rounded(new T.ExtrudeGeometry(head, { depth: 459, bevelSize: 2, bevelThickness: 5, bevelSegments: 3 }));
  body.rotateY(-Math.PI / 2);
  add(body, frame, 229.5);
  // name plate
  add(casting(collar(PLATE_W + 13, plateLow - 5, plateHigh + 5, [PLATE_W - 2, plateLow + 1, plateHigh - 1]), 8, 1.6, black).geometry, black, 0, 0, 52);
  add(casting(collar(PLATE_W + 4, plateLow - 1, plateHigh + 1, [PLATE_W - 4, plateLow + 2, plateHigh - 2], 7), 1.4, 0.8, brass).geometry, brass, 0, 0, 61);
  // speakers, swept in towards the plate
  const punched = sheet();
  for (const s of [-1, 1]) {
    const mouth: [number, number][] = [[122, plateLow - 3], [213, plateLow + 2], [222, plateHigh - 6], [206, plateHigh + 3], [114, plateHigh + 3]];
    const centre = [175, (plateLow + plateHigh) / 2];
    const grown = (k: number) => mouth.map(([x, y]): [number, number] => [centre[0] + (x - centre[0]) * k, centre[1] + (y - centre[1]) * (2 * k - 1)]);
    const rim = polygon(grown(1.06), s);
    rim.holes.push(polygon(grown(0.99), s));
    add(casting(rim, 5, 1, chrome).geometry, chrome, 0, 0, 52);
    const mesh = new T.Mesh(new T.ShapeGeometry(polygon(mouth, s)), punched);
    mesh.position.z = 53.6;
    mesh.name = 'HEAD.speaker';
    scene.add(mesh);
  }

  // --- crystals
  const lit = new Uint8Array(LEDS * 4);
  const strip = new T.DataTexture(lit, LEDS, 1);
  strip.magFilter = strip.minFilter = T.LinearFilter;
  strip.needsUpdate = true;
  const resin = crystal(strip);
  const cut = new Facets();
  const foot = lcd.y0 - 16;
  const high = eaves + 1;
  const column = (p: V) => COLUMN * Math.min(1, Math.max(0, (p[1] - foot) / (high - foot)));
  const rows = 11;
  for (const mirror of [false, true]) {
    const line = (k: number): V[] => {
      const ends = k === 0 || k === rows;
      const y = foot + ((high - foot) * k) / rows;
      const j = (n: number) => (ends ? 0 : (cut.random() - 0.5) * 2 * n);
      const lift = ends ? 0.6 : 1;
      return [
        [189, y, 8],
        [194 + j(1.5), y + j(5), (25 + j(4)) * lift],
        [209 + j(6), y + j(9), (43 + j(6)) * lift],
        [224 + j(2.5), y + j(7), (30 + j(5)) * lift],
        [233, y, 0],
      ];
    };
    let low = line(0);
    for (let k = 1; k <= rows; k++) {
      const next = line(k);
      for (let i = 0; i < 4; i++) {
        // alternate the diagonal so that the facets interlock
        if ((i + k) % 2) {
          cut.tri(low[i], next[i + 1], next[i], column, mirror);
          cut.tri(low[i], low[i + 1], next[i + 1], column, mirror);
        } else {
          cut.tri(low[i], low[i + 1], next[i], column, mirror);
          cut.tri(low[i + 1], next[i + 1], next[i], column, mirror);
        }
      }
      low = next;
    }
    // three points growing out past the head
    const crest = (p: V) => Math.min(1, COLUMN + (1 - COLUMN) * (1 - Math.abs(p[0]) / 230));
    cut.shard([30, 302, 34], [86, 328, 40], 6.5, 6, crest, mirror);
    cut.shard([40, 298, 36], [140, 319, 42], 7.5, 6, crest, mirror);
    cut.shard([60, 296, 38], [205, 306, 42], 6.5, 6, crest, mirror);
  }
  cut.stone(0, 307.5, 41, 21, 15);
  const gems = new T.Mesh(cut.geometry(), resin);
  gems.name = 'CRYSTAL.lens';
  scene.add(gems);
  const setting = turned([[26, 0], [26, 4], [24.5, 6.5], [22, 7], [21, 4], [21, 0]], brass);
  setting.position.set(0, 307.5, 36);
  setting.name = 'CRYSTAL.setting';
  scene.add(setting);
  for (const s of [-1, 1]) {
    // black channel behind the column, and the gold rail between it and the screen
    box(black, 50, high - foot + 10, 14, s * 211, (high + foot) / 2, 2, 3);
    box(brass, 2.6, high - foot + 4, 14, s * 187.2, (high + foot) / 2, 11, 1.2);
    box(frame, 48, 9, 46, s * 212, foot - 3, 8, 3);
    // cheeks that carry the console
    box(frame, 16, 92, 62, s * 229.5, -134, 0, 5);
  }

  box(black, 372, 22, 6, 0, lcd.y0 - 14, 1, 2);

  // --- frame round the lower panel
  box(black, RUBY_LOWER_W + 22, ch.apron[0], 24, 0, ch.apron[1], -6);
  add(casting(collar(467, lowerLow - 16, lowerHigh + 12, [RUBY_LOWER_W - 1, lowerLow + 0.5, lowerHigh - 0.5], 9), 20, 3, frame).geometry, frame);
  add(casting(collar(RUBY_LOWER_W + 4, lowerLow - 2, lowerHigh + 2, [RUBY_LOWER_W - 4, lowerLow + 2, lowerHigh - 2], 8), 1.6, 0.8, brass).geometry, brass, 0, 0, 23);

  // --- base: no tray, only a black face with two speakers, places for seals and a shallow shelf
  const brow = lowerLow - 18;
  const shelf = bottom + 34;
  const mid = (brow + shelf) / 2;
  box(black, 467, brow - bottom, 40, 0, (brow + bottom) / 2, -9, 4);
  box(black, 467, 30, 84, 0, bottom + 15, 34, 6);
  box(graphite, 430, 3, 62, 0, shelf - 2, 40, 1.4);
  box(chrome, 440, 1.6, 2, 0, brow - 5, 12, 0.6);
  for (const s of [-1, 1]) {
    const mouth: [number, number][] = [[86, shelf + 8], [200, shelf + 8], [212, brow - 12], [80, brow - 12]];
    const rim = polygon(mouth.map(([x, y]): [number, number] => [x + (x < 140 ? -3 : 3), y + (y > mid ? 3 : -3)]), s);
    rim.holes.push(polygon(mouth, s));
    add(casting(rim, 2, 0.8, graphite).geometry, graphite, 0, 0, 11);
    const mesh = new T.Mesh(new T.ShapeGeometry(polygon(mouth, s)), punched);
    mesh.position.z = 11.6;
    mesh.name = 'BASE.speaker';
    scene.add(mesh);
  }
  box(graphite, 138, 22, 2, 0, brow - 22, 11.2, 1);
  for (const s of [-1, 1]) box(graphite, 66, 22, 2, s * 36, brow - 48, 11.2, 1);
  batch.mount(scene);

  const color = new T.Color();
  return {
    resin,
    update(t: number, lights: CabinetLights, calm: boolean) {
      for (let i = 0; i < LEDS; i++) {
        lights.crystal(color, t, i / (LEDS - 1), calm);
        lit[i * 4] = Math.min(255, color.r * 255);
        lit[i * 4 + 1] = Math.min(255, color.g * 255);
        lit[i * 4 + 2] = Math.min(255, color.b * 255);
        lit[i * 4 + 3] = 255;
      }
      strip.needsUpdate = true;
    },
  };
}

/** What replaces the medal slot on the console top: a push button, a small four-way pad, and the credit display with its count button. */
export function medallessDeck(shelf: T.Group, finish: Finish, lacquer: T.Material, credit: T.Texture) {
  const { chrome, graphite, black, lens } = finish;
  const outline = (w: number, h: number, lean: number) => polygon([[-w / 2 + lean, h / 2], [w / 2 - lean, h / 2], [w / 2, -h / 2], [-w / 2, -h / 2]]);
  const at = (mesh: T.Object3D, x: number, y: number, z: number, name: string) => {
    mesh.position.set(x, y, z);
    mesh.name = name;
    shelf.add(mesh);
  };
  // plated tub, dark gap, and a cut block of the same resin as the other buttons
  at(casting(outline(84, 27, 6), 4, 2, chrome, 4, 5), 4, -5, 1, 'PUSH.rim');
  at(casting(outline(79, 22.6, 6), 1, 0.4, black), 4, -5, 6.4, 'PUSH.gap');
  const clear = capResin('#7a1424', '#ff1c38', 60);
  clear.emissiveIntensity = 0.34;
  at(casting(outline(71, 15.4, 5.6), 5, 3.4, clear, 4, 6), 4, -5, 2.2, 'PUSH.cap');
  at(legend('PUSH', 34, 9, '#fff4f0'), 4, -5, 10.75, 'PUSH.text');

  at(turned([[11, 0], [11, 1.2], [10.2, 2.2], [9, 2.4], [8.4, 1.6], [0, 1.4]], black), -57, -4, 1.4, 'PAD.seat');
  const cross = new T.Shape();
  const arm = 7.2, half = 2.5;
  for (const [i, [x, y]] of [[half, arm], [half, half], [arm, half], [arm, -half], [half, -half], [half, -arm], [-half, -arm], [-half, -half], [-arm, -half], [-arm, half], [-half, half], [-half, arm]].entries()) {
    if (i) cross.lineTo(x, y);
    else cross.moveTo(x, y);
  }
  at(casting(cross, 1.6, 0.7, graphite, 4, 4), -57, -4, 2.6, 'PAD.key');

  // a lacquered pod with the display under smoked glass in a slim plated frame
  at(casting(outline(95, 37, 8), 6, 3, lacquer, 8, 7), 117, -6, 1, 'CREDIT.body');
  const digits = new T.Mesh(new T.PlaneGeometry(34, 15), new T.MeshBasicMaterial({ map: credit, toneMapped: false }));
  at(digits, 99, -5, 10.15, 'CREDIT.digits');
  const frame = new T.Shape();
  roundedRect(frame, -19.6, -10, 39.2, 20, 3);
  const opening = new T.Path();
  roundedRect(opening, -18.4, -8.8, 36.8, 17.6, 2.2);
  frame.holes.push(opening);
  at(casting(frame, 0.6, 0.45, chrome), 99, -5, 10.2, 'CREDIT.frame');
  const glass = lens.clone();
  glass.opacity = 0.07;
  at(new T.Mesh(new T.PlaneGeometry(36.8, 17.6), glass), 99, -5, 10.7, 'CREDIT.glass');
  at(legend('CREDIT', 26, 5), 99, 9, 10.2, 'CREDIT.text');
  at(legend('計数', 18, 6), 141, 9, 10.2, 'COUNT.text');
  const count = pushButton(7.4, '#eef1f6', '#000000', { chrome, graphite, black, lacquer }, 'chrome', 2.4).g;
  at(count, 141, -8, 9.6, 'COUNT.button');
}
