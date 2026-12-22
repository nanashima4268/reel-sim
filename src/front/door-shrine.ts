import * as T from 'three';
import type { CabinetLights } from './cabinet-lights.ts';
import type { Chassis } from './chassis.ts';
import { casting, castings, type Finish, shell } from './door.ts';
import { extend, skin } from './materials.ts';
import { roundedRect } from './scene.ts';

/** opening of the lower panel, in mm */
export const SHRINE_LOWER_W = 419;

const LEDS = 32;
/** side light guides: centre x, half width, bottom and top */
const GUIDE = { x: 214, half: 12, y0: -96, y1: 262 };

/** A plate with one rounded opening, centred on x = 0. */
function collar(w: number, y0: number, y1: number, hole: [w: number, y0: number, y1: number], r = 8) {
  const plate = new T.Shape();
  roundedRect(plate, -w / 2, y0, w, y1 - y0, r);
  const cut = new T.Path();
  roundedRect(cut, -hole[0] / 2, hole[1], hole[0], hole[2] - hole[1], 5);
  plate.holes.push(cut);
  return plate;
}

/** a band in the shape of a shrine gable: it rises in the middle and turns up again at the eaves */
function gable(half: number, eave: number, rise: number, thick: number) {
  const right: [number, number][] = [
    [0, rise], [0.16, rise], [0.26, rise * 0.5], [0.5, rise * 0.22], [0.74, rise * -0.02], [0.9, rise * 0.06], [1, rise * 0.36],
  ];
  const s = new T.Shape();
  const trace = (points: [number, number][], side: number, dy: number) => {
    const p = points.map(([x, y]) => [side * x * half, eave + y + dy] as const);
    for (const i of [1, 4]) s.bezierCurveTo(...p[i], ...p[i + 1], ...p[i + 2]);
  };
  const back = [...right].reverse();
  s.moveTo(0, eave + rise);
  trace(right, 1, 0);
  s.lineTo(half, eave + rise * 0.36 - thick);
  trace(back, 1, -thick);
  trace(right, -1, -thick);
  s.lineTo(-half, eave + rise * 0.36);
  trace(back, -1, 0);
  return s;
}

/**
 * Machine #3's front: a deep lacquered frame round the LCD and the reel panel, one ribbed light guide
 * down each side like a long paper lantern, and a small shrine gable over the LCD.
 * Original design; its proportions follow docs/research/cabinet-art.md and cabinet-art-look.md.
 */
export function makeShrineDoor(scene: T.Scene, finish: Finish, ch: Chassis) {
  const { chrome, graphite, black, brass, frame } = finish;
  const batch = castings(finish);
  const { add, box } = batch;
  shell(batch, finish, ch);
  const { top, panelW: w } = ch;
  const reelLow = ch.panels.reel[0];
  const bayHigh = ch.panels.top[1];
  const [lowerLow, lowerHigh] = ch.panels.lower;

  // --- one frame round the LCD bay and the reel panel, deep enough to shade them like a hood
  // its lower rail runs under the console top, clear of the buttons and the medal entry standing there
  const hole: [number, number, number] = [w - 1, reelLow - 8.5, bayHigh - 4];
  add(casting(collar(467, reelLow - 12, top - 3, hole, 10), 34, 3, frame).geometry, frame, 0, 0, 2);
  add(casting(collar(w + 6, reelLow - 11, bayHigh, [w - 4, reelLow - 8, bayHigh - 6], 7), 1.5, 0.8, brass).geometry, brass, 0, 0, 38);
  // cheeks that carry the console down to the lower panel
  for (const s of [-1, 1]) box(frame, 16, 98, 66, s * 229.5, -150, 0, 5);

  // --- gable over the LCD: lacquer with gilt edges and a round boss
  const roof = casting(gable(150, bayHigh - 3, 23, 8), 20, 1.6, frame, 20).geometry;
  add(roof, frame, 0, 0, 38);
  add(casting(gable(150, bayHigh - 3, 23, 2.4), 3, 0.8, brass, 20).geometry, brass, 0, 0, 60);
  add(casting(gable(146, bayHigh - 10, 22, 1.6), 1.5, 0.5, brass, 20).geometry, brass, 0, 0, 59);
  // a low domed boss with a rounded rim, so the gilt carries a highlight across it
  const boss = new T.LatheGeometry([[9, -2], [9, 1.8], [8.2, 3], [6, 4.1], [3, 4.8], [0, 5]].map(([r, z]) => new T.Vector2(r, z)), 48);
  boss.rotateX(Math.PI / 2);
  add(boss, brass, 0, bayHigh + 9, 61);

  // ledge between the LCD bay and the reel panel
  box(frame, w, 7, 26, 0, (ch.panels.top[0] + ch.panels.reel[1]) / 2, 8, 3);
  box(brass, w, 1.6, 3, 0, (ch.panels.top[0] + ch.panels.reel[1]) / 2, 21.5, 0.7);

  // --- painted frame round the lower panel
  box(black, SHRINE_LOWER_W + 12, ch.apron[0], 24, 0, ch.apron[1], -6);
  add(casting(collar(467, lowerLow - 14, lowerHigh + 12, [SHRINE_LOWER_W - 1, lowerLow + 0.5, lowerHigh - 0.5], 9), 22, 3, frame).geometry, frame);
  add(casting(collar(SHRINE_LOWER_W + 7, lowerLow - 3, lowerHigh + 3, [SHRINE_LOWER_W - 4, lowerLow + 2, lowerHigh - 2], 8), 1.5, 0.8, brass).geometry, brass, 0, 0, 25);
  for (const s of [-1, 1]) box(black, 36, lowerLow - 14 - ch.bottom, 44, s * 217, (lowerLow - 14 + ch.bottom) / 2, -2, 4);
  for (const s of [-1, 1]) box(black, 40, 34, 96, s * 217.5, ch.bottom + 17, 42, 12);

  // --- side light guides: one long translucent lens with paper-lantern hoops over a column of LEDs
  const lit = new Uint8Array(LEDS * 4);
  const strip = new T.DataTexture(lit, 1, LEDS);
  strip.magFilter = strip.minFilter = T.LinearFilter;
  strip.needsUpdate = true;
  const { x: gx, half, y0, y1 } = GUIDE;
  const resin = new T.MeshPhysicalMaterial({ color: '#4a140c' });
  skin(resin);
  const before = extend(resin);
  resin.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.strip = { value: strip };
    shader.vertexShader = 'varying vec3 vPart;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPart = position;');
    shader.fragmentShader = 'varying vec3 vPart; uniform sampler2D strip;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // hoops every 7 mm, averaged away at a distance; moulded on the inside, 5 mm down
        vec3 inEye = normalize((vec4(normalize(vViewPosition), 0.0) * viewMatrix).xyz);
        vec2 innerAt = vPart.xy - inEye.xy / max(0.35, inEye.z) * 3.4;
        float hoop = innerAt.y / 7.0;
        float seen = 1.0 - smoothstep(0.25, 0.9, fwidth(hoop) * 1.6);
        float ridge = sin(6.2832 * hoop);
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float up = (vPart.y - ${y0.toFixed(1)}) / ${(y1 - y0).toFixed(1)};
        vec3 led = texture2D(strip, vec2(0.5, up)).rgb;
        float across = vPart.x / ${half.toFixed(1)};
        // unlit, the silvered channel behind sends the room's light back: bright along the middle, brighter on top of each hoop
        float inner = innerAt.x / ${half.toFixed(1)};
        diffuseColor.rgb = (diffuseColor.rgb * 1.25 + vec3(0.02, 0.004, 0.003)) * (0.5 + 0.75 * exp(-inner * inner * 2.2)) * (1.0 + 0.4 * ridge * seen);
        // light from behind outshines the resin's own tint
        diffuseColor.rgb *= 1.0 - 0.85 * max(led.r, max(led.g, led.b));
        float core = 0.3 + 0.7 * exp(-across * across * 1.5);
        totalEmissiveRadiance += pow(led, vec3(1.5)) * 1.9 * core * mix(1.0, 0.8 + 0.2 * cos(6.2832 * hoop), seen);
      `);
  };
  const bar = new T.Shape();
  roundedRect(bar, -half, y0, 2 * half, y1 - y0, half - 1);
  for (const s of [-1, 1]) {
    const lens = casting(bar, 5, 6, resin, 16);
    lens.name = 'SHRINE.guide.' + s;
    lens.position.set(s * gx, 0, 38);
    lens.scale.set(0.86, 1, 1);
    scene.add(lens);
    const bezel = new T.Shape();
    roundedRect(bezel, -half - 4, y0 - 6, 2 * half + 8, y1 - y0 + 12, half + 3);
    const cut = new T.Path();
    roundedRect(cut, -half - 1, y0 - 3, 2 * half + 2, y1 - y0 + 6, half);
    bezel.holes.push(cut);
    add(casting(bezel, 3, 1.2, chrome, 12).geometry, chrome, s * gx, 0, 38);
    for (const y of [y0 + 10, (y0 + y1) / 2, y1 - 10]) box(brass, 2 * half + 5, 6, 14, s * gx, y, 43, 2.5);
  }
  // the space under the gable is lit by the top of the same column of LEDs
  const tympanum = new T.Shape();
  tympanum.moveTo(-62, bayHigh + 0.5);
  tympanum.lineTo(62, bayHigh + 0.5);
  tympanum.bezierCurveTo(34, bayHigh + 4, 24, bayHigh + 10, 0, bayHigh + 10.5);
  tympanum.bezierCurveTo(-24, bayHigh + 10, -34, bayHigh + 4, -62, bayHigh + 0.5);
  const crest = casting(tympanum, 14, 1, resin, 16);
  crest.name = 'SHRINE.crest';
  crest.position.z = 38;
  scene.add(crest);
  // black reveal where the two frames meet behind the console
  box(graphite, 462, 10, 12, 0, reelLow - 16, 4, 3);
  batch.mount(scene);

  const color = new T.Color();
  const update = (t: number, lights: CabinetLights, calm: boolean) => {
    for (let i = 0; i < LEDS; i++) {
      lights.guide(color, t, i / (LEDS - 1), calm);
      const at = i * 4;
      lit[at] = Math.min(255, color.r * 255);
      lit[at + 1] = Math.min(255, color.g * 255);
      lit[at + 2] = Math.min(255, color.b * 255);
      lit[at + 3] = 255;
    }
    strip.needsUpdate = true;
  };
  return { update, resin };
}
