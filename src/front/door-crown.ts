import * as T from 'three';
import type { CabinetLights } from './cabinet-lights.ts';
import type { Chassis } from './chassis.ts';
import { casting, castings, rounded, type Finish, shell } from './door.ts';
import { extend, skin } from './materials.ts';
import { roundedRect } from './scene.ts';

/** openings of the small sign and of the lower panel, in mm */
export const SIGN_W = 283;
export const LOWER_W = 405;

const LEDS = 24;

/** A plate with one rounded opening, centred on x = 0. */
function collar(w: number, y0: number, y1: number, hole: [w: number, y0: number, y1: number], r = 10) {
  const plate = new T.Shape();
  roundedRect(plate, -w / 2, y0, w, y1 - y0, r);
  const cut = new T.Path();
  roundedRect(cut, -hole[0] / 2, hole[1], hole[0], hole[2] - hole[1], 6);
  plate.holes.push(cut);
  return plate;
}

/**
 * Machine #1's front: a coloured crown light across the whole width, a small sign between two louvred
 * speakers that stand out above the reels, and painted frames round the two big panels.
 * Original design; only its proportions follow docs/research/cabinet-normal.md.
 */
export function makeCrownDoor(scene: T.Scene, finish: Finish, ch: Chassis) {
  const { chrome, graphite, black, brass, frame } = finish;
  const batch = castings(finish);
  const { add, box } = batch;
  shell(batch, finish, ch);
  const { top } = ch;
  const [signLow, signHigh] = ch.panels.top;
  const [reelLow, reelHigh] = ch.panels.reel;
  const [lowerLow, lowerHigh] = ch.panels.lower;
  const signY = (signLow + signHigh) / 2;

  // --- head: one solid that overhangs the reel panel, with a sloping soffit
  const head = new T.Shape();
  head.moveTo(-50, top - 12);
  head.lineTo(30, top - 12);
  head.lineTo(52, signHigh + 8);
  head.lineTo(53, signLow - 8);
  head.quadraticCurveTo(53, signLow - 16, 45, signLow - 17);
  head.lineTo(10, reelHigh + 2);
  head.lineTo(-50, reelHigh + 2);
  head.closePath();
  const body = rounded(new T.ExtrudeGeometry(head, { depth: 463, bevelSize: 2, bevelThickness: 4, bevelSegments: 3 }));
  body.rotateY(-Math.PI / 2);
  add(body, frame, 231.5);

  // --- sign and speakers on the face of the head
  add(casting(collar(SIGN_W + 14, signLow - 6, signHigh + 6, [SIGN_W - 2, signLow + 1, signHigh - 1]), 8, 1.4, frame).geometry, frame, 0, 0, 52);
  add(casting(collar(SIGN_W + 3, signLow - 1, signHigh + 1, [SIGN_W - 3, signLow + 2, signHigh - 2], 7), 1, 0.6, brass).geometry, brass, 0, 0, 60.5);
  for (const s of [-1, 1]) {
    const x = s * 190;
    box(black, 74, signHigh - signLow + 6, 8, x, signY, 52, 5);
    const mouth = new T.Shape();
    roundedRect(mouth, x - 38, signLow - 5, 76, signHigh - signLow + 10, 8);
    const cut = new T.Path();
    roundedRect(cut, x - 34, signLow - 1, 68, signHigh - signLow + 2, 5);
    mouth.holes.push(cut);
    add(casting(mouth, 7, 1.2, chrome).geometry, chrome, 0, 0, 53);
    // turned-down blades
    for (let i = 0; i < 6; i++) {
      const blade = new T.BoxGeometry(68, 8.4, 2);
      blade.rotateX(0.62);
      add(blade, i % 2 ? graphite : chrome, x, signLow + 7 + i * 14.2, 57.5);
    }
  }

  // --- crown light: coloured resin with a fine pyramid texture over a row of LEDs
  const y0 = signHigh + 19;
  const arch = new T.Shape();
  arch.moveTo(-229, y0);
  arch.lineTo(229, y0);
  arch.lineTo(229, top - 32);
  arch.bezierCurveTo(160, top - 15, 80, top - 8, 0, top - 8);
  arch.bezierCurveTo(-80, top - 8, -160, top - 15, -229, top - 32);
  arch.closePath();
  const lit = new Uint8Array(LEDS * 4);
  const strip = new T.DataTexture(lit, LEDS, 1);
  strip.magFilter = strip.minFilter = T.LinearFilter;
  strip.needsUpdate = true;
  const resin = new T.MeshPhysicalMaterial({
    color: '#c01838',
  });
  skin(resin);
  const before = extend(resin);
  resin.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.strip = { value: strip };
    shader.vertexShader = 'varying vec3 vPart;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vPart = position;',
    );
    shader.fragmentShader = 'varying vec3 vPart; uniform sampler2D strip;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // pyramids of 4 mm seen through the smooth outer skin, averaged away at a distance
        // they are moulded on the inside, 7 mm down: the view reaches them at a slant
        vec3 inEye = normalize((vec4(normalize(vViewPosition), 0.0) * viewMatrix).xyz);
        vec2 innerAt = vPart.xy - inEye.xy / max(0.35, inEye.z) * 4.7;
        vec2 cellUv = mat2(0.7071,0.7071,-0.7071,0.7071) * innerAt / 4.0;
        vec2 cellAt = fract(cellUv) - 0.5;
        float seen = 1.0 - smoothstep(0.25, 0.9, length(fwidth(cellUv)) * 1.6);
        vec2 facet = abs(cellAt.x) > abs(cellAt.y) ? vec2(sign(cellAt.x), 0.0) : vec2(0.0, sign(cellAt.y));
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec3 led = texture2D(strip, vec2(vPart.x / 458.0 + 0.5, 0.5)).rgb;
        float facetLight = mix(1.0, 0.72 + 0.5 * dot(facet, vec2(0.6, 0.8)) + 0.5 * (0.5 - max(abs(cellAt.x), abs(cellAt.y))), seen);
        // unlit, the silvered housing behind sends the room's light back through the pyramids
        float up = dot(facet, vec2(0.7071, 0.7071));
        float back = mix(1.0, 1.0 + 0.3 * up + 0.5 * (0.3 - max(abs(cellAt.x), abs(cellAt.y))), seen);
        float bowl = 0.55 + 0.75 * smoothstep(${y0.toFixed(1)}, ${(top - 14).toFixed(1)}, vPart.y);
        diffuseColor.rgb = (diffuseColor.rgb * 1.2 + vec3(0.02, 0.004, 0.004)) * back * bowl;
        // light from behind outshines the resin's own tint
        diffuseColor.rgb *= 1.0 - 0.85 * max(led.r, max(led.g, led.b));
        // each LED makes a soft pool of its own colour; the resin keeps the light from bleaching out
        float pool = 0.62 + 0.38 * cos(6.2832 * vPart.x / 458.0 * 12.0);
        float height = (vPart.y - ${y0.toFixed(1)}) / ${(top - 8 - y0).toFixed(1)};
        float spread = 0.35 + 0.65 * exp(-pow((height - 0.45) * 2.1, 2.0));
        totalEmissiveRadiance += pow(led, vec3(1.6)) * 1.8 * facetLight * spread * mix(1.0, pool, 0.55);
      `);
  };
  const lens = casting(arch, 34, 8, resin, 24);
  lens.name = 'CROWN.lens';
  lens.position.z = 20;
  scene.add(lens);
  // chrome sill, and two ribs that spread from the middle like a pair of wings
  box(chrome, 471, 7, 66, 0, signHigh + 8, 29, 3);
  for (const s of [-1, 1]) {
    for (const [low, high, r] of [[y0 + 4, top - 17, 2.6], [y0 - 3, top - 36, 1.7]]) {
      const rib = new T.CatmullRomCurve3([
        new T.Vector3(s * 4, low, 62), new T.Vector3(s * 62, low + 5, 63.5),
        new T.Vector3(s * 140, (low + high) / 2 + 3, 62.5), new T.Vector3(s * 231, high, 55),
      ]);
      add(new T.TubeGeometry(rib, 40, r, 8), chrome);
    }
  }

  // --- painted frame round the reel panel, with a chrome lip
  const w = ch.panelW;
  add(casting(collar(467, reelLow - 14, reelHigh + 3, [w - 1, reelLow + 0.5, reelHigh - 0.5], 8), 11, 3, frame).geometry, frame);
  add(casting(collar(w + 8, reelLow - 4, reelHigh + 4, [w - 4, reelLow + 2, reelHigh - 2], 9), 1.5, 0.8, chrome).geometry, chrome, 0, 0, 14);
  for (const s of [-1, 1]) {
    // ribs down the two stiles, and the cheeks that carry the console
    box(chrome, 3, reelHigh - reelLow - 8, 4, s * 206, (reelLow + reelHigh) / 2, 14.5, 1.5);
    box(graphite, 12, reelHigh - reelLow - 8, 3, s * 216, (reelLow + reelHigh) / 2, 13.6, 1.5);
    box(frame, 16, 98, 66, s * 229.5, -133, 0, 5);
  }

  // --- painted frame round the lower panel
  box(black, LOWER_W + 22, ch.apron[0], 24, 0, ch.apron[1], -6);
  add(casting(collar(467, lowerLow - 18, lowerHigh + 14, [LOWER_W - 1, lowerLow + 0.5, lowerHigh - 0.5], 9), 22, 3, frame).geometry, frame);
  add(casting(collar(LOWER_W + 7, lowerLow - 3, lowerHigh + 3, [LOWER_W - 4, lowerLow + 2, lowerHigh - 2], 8), 1.5, 0.8, chrome).geometry, chrome, 0, 0, 25);
  // the door's foot beside the tray
  for (const s of [-1, 1]) {
    box(black, 36, lowerLow - 18 - ch.bottom, 44, s * 217, (lowerLow - 18 + ch.bottom) / 2, -2, 4);
    // the tray's lip runs on to the full width of the cabinet
    box(black, 40, 34, 96, s * 217.5, ch.bottom + 17, 42, 12);
  }
  batch.mount(scene);

  const color = new T.Color();
  let dark = true;
  const update = (t: number, lights: CabinetLights, calm: boolean) => {
    let sum = 0;
    for (let i = 0; i < LEDS; i++) {
      lights.crown(color, t, i / (LEDS - 1), calm);
      const at = i * 4;
      lit[at] = Math.min(255, color.r * 255);
      lit[at + 1] = Math.min(255, color.g * 255);
      lit[at + 2] = Math.min(255, color.b * 255);
      lit[at + 3] = 255;
      sum += lit[at] + lit[at + 1] + lit[at + 2];
    }
    if (dark && !sum) return;
    dark = !sum;
    strip.needsUpdate = true;
  };
  return { update, resin };
}
