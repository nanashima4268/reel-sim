import * as T from 'three';
import { extend, skin } from './materials.ts';
import { turned } from './fittings.ts';

/**
 * The parts a player touches, in millimetres, each in its own coordinates with +Z out of the surface it sits
 * on. Forms are original; only what several makers share is taken over (docs/research/controls.md).
 */
export type Metals = Record<'chrome' | 'graphite' | 'black' | 'lacquer', T.Material>;

/**
 * Resin over a reflector: the light and the fine lens pattern lie `depth` mm under the clear face, so they
 * shift against the rim as the eye moves. `edge` is the radius where the reflector ends and the clear wall begins.
 */
export function capResin(color: string, led: string, edge: number, depth = 3.2) {
  const mat = new T.MeshPhysicalMaterial({
    color, emissive: led, emissiveIntensity: 0,
  });
  skin(mat);
  const before = extend(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.reflector = { value: new T.Vector2(edge, depth) };
    shader.vertexShader = 'varying vec3 vCap; varying vec3 vCapEye;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vCap = position;
      vCapEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;`);
    shader.fragmentShader = 'varying vec3 vCap; varying vec3 vCapEye; uniform vec2 reflector;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      vec3 capRay = normalize(vCap - vCapEye);
      vec2 under = vCap.xy + capRay.xy / max(0.35, -capRay.z) * reflector.y * 0.67;
      float away = length(under);
      float inside = 1.0 - smoothstep(reflector.x - 0.35, reflector.x + 0.35, away);
      // lenses 1.9 mm apart on a hexagonal lattice, gone before they get finer than a pixel
      vec2 cell = under * 3.3;
      float lens = (cos(cell.x) + cos(0.5 * cell.x + 0.866 * cell.y) + cos(0.5 * cell.x - 0.866 * cell.y)) / 3.0;
      lens *= 1.0 - smoothstep(0.9, 2.4, length(fwidth(cell)));
      float slope = under.y / reflector.x;
      // the clear wall is fluted and silvered behind: light and dark ribs round the face
      float turn = atan(under.y, under.x) * 36.0;
      float rib = 0.5 + 0.5 * cos(turn);
      rib = mix(0.5, rib, 1.0 - smoothstep(0.7, 2.2, 36.0 * length(fwidth(under)) / max(away, 1.0)));
      vec3 wall = mix(diffuseColor.rgb, vec3(0.5, 0.42, 0.42), 0.25) * (0.3 + 0.8 * rib * (0.7 + 0.5 * under.y / max(away, 1.0)));
      diffuseColor.rgb = mix(wall, diffuseColor.rgb * (0.9 + 0.55 * lens + 0.3 * slope), inside);
      // a bright line where the wall meets the reflector
      diffuseColor.rgb *= 1.0 + 0.9 * exp(-pow((away - reflector.x - 0.5) * 2.2, 2.0));
      float fall = away / reflector.x;
      totalEmissiveRadiance *= mix(0.3, 0.94 - 0.6 * fall * fall + 0.16 * lens, inside);
    `);
  };
  return mat;
}

export type Rim = 'chrome' | 'clear' | 'collar';

/** A push button: `g` stays, its child named `cap` travels. `sink` seats the cap lower in its ring (mm). The touch target is a separate 50 mm disc. */
export function pushButton(radius: number, color: string, led: string, metals: Metals, rim: Rim, sink = 0) {
  const { chrome, lacquer, black } = metals;
  const g = new T.Group();
  const r = radius;
  if (rim === 'collar') {
    g.add(turned([[r + 9, 0], [r + 9, 1.6], [r + 8.3, 2.6], [r + 7, 3.6], [r + 2.4, 5], [r + 1.4, 5], [r + 0.8, 4.4], [r + 0.7, 0], [0, 0]], lacquer));
  } else {
    // seat, then a slim ring; a dark gap of 0.6 mm is left around the cap
    g.add(turned([[r + 3.6, 0], [r + 3.6, 0.8], [r + 3, 1.4], [r + 0.6, 1.4], [r + 0.6, -1], [0, -1]], black));
    const ring = rim === 'chrome' ? chrome : new T.MeshPhysicalMaterial({
      color: '#3a3c44', roughness: 0.16, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.03,
    });
    g.add(turned([[r + 3, 1], [r + 3, 2.2], [r + 2.6, 3], [r + 1.9, 3.4], [r + 1.2, 3.3], [r + 0.75, 2.8], [r + 0.6, 1.8], [r + 0.6, 0]], ring));
  }
  const ledMat = capResin(color, led, r - 2.1);
  const cap = new T.Group();
  cap.name = 'cap';
  cap.position.z = 5;
  // wall, an edge of R 1.5, and a face dished by 0.35 mm for the finger
  const profile = [[r, -6], [r, 0.8]];
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    profile.push([r - 1.5 + 1.5 * Math.cos(a), 0.8 + 1.5 * Math.sin(a)]);
  }
  profile.push([r - 3, 2.26], [r * 0.6, 2.08], [r * 0.3, 1.98], [0, 1.95]);
  cap.add(turned(profile.map(([x, z]) => [x, z - sink]), ledMat));
  // Retain a generous touch target even on the slim bezels.
  const hit = new T.Mesh(new T.CylinderGeometry(25, 25, 7, 24), new T.MeshBasicMaterial({ visible: false }));
  hit.rotation.x = Math.PI / 2;
  hit.position.z = 4;
  g.add(hit, cap);
  return { g, cap, ledMat };
}

/** What differs between the machines. Forms are design choices; the sizes follow the ranges measured. */
export interface ControlLook {
  /** null: a machine without medals */
  entry: EntryForm | null;
  rim: Rim;
  /** the line round the black field of the stop buttons */
  bead: 'chrome' | 'brass' | null;
}
export const CONTROL_LOOKS: Record<'crown' | 'lcd' | 'shrine', ControlLook> = {
  crown: { entry: { length: 35, width: 19.5, square: 2.3, swell: 1.8, back: 8 }, rim: 'clear', bead: 'chrome' },
  lcd: { entry: null, rim: 'clear', bead: null },
  // squarer and lower, with gilt lines like the frames of its door
  shrine: { entry: { length: 33.5, width: 18.5, square: 4.2, swell: 0, back: 6 }, rim: 'chrome', bead: 'brass' },
};

/** how far the lever's pivot lies behind the mouth of its seat, mm */
export const PIVOT = 10;

/**
 * The lever's root: a black seat, a plated cone and the rubber bush in its mouth, up to 21.5 mm from the axis.
 * The bush is gripped by the cone at its rim and by the shaft at its neck, so it stretches after the lever:
 * its vertices follow `lever` (whose matrix is read as it moves) the more the nearer they are to the shaft.
 * `below` is the lever's pivot in the seat's coordinates.
 */
export function leverSeat({ chrome, black }: Metals, lever: T.Group, below: number) {
  const g = new T.Group();
  const rubber = new T.MeshStandardMaterial({ color: '#1b1c21', roughness: 0.62 });
  rubber.onBeforeCompile = (shader) => {
    shader.uniforms.shaft = { value: lever.matrix };
    const turn = `
      float grip = 1.0 - smoothstep(4.2, 9.0, length(position.xy));
      mat3 turned = mat3(shaft);`;
    shader.vertexShader = 'uniform mat4 shaft;\n' + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${turn}\nobjectNormal = normalize(mix(objectNormal, turned * objectNormal, grip));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 pivot = vec3(0.0, 0.0, ${below.toFixed(2)});
        transformed = mix(transformed, turned * (transformed - pivot) + pivot, grip);`);
  };
  // two soft folds between the rim and the neck
  const folds = [[9.6, 3], [9.2, 4.4], [8.5, 4.9], [7.8, 4.5], [7.2, 4.3], [6.7, 4.9], [6.3, 6], [5.7, 6.5], [5.1, 6.6], [4.7, 7.4], [4.5, 9], [4.1, 9.6], [3.7, 9.6]];
  const bush = turned(folds, rubber);
  bush.name = 'LEVER.bush';
  g.add(
    turned([[21.5, 0], [21.5, 1.4], [21, 2.3], [20, 2.8], [17, 2.8]], black),
    turned([[17.8, 1.5], [17.8, 3], [17.3, 3.7], [16.4, 4], [11.4, 7.6], [10.7, 7.9], [10, 7.7], [9.6, 7], [9.4, 2]], chrome),
    bush,
  );
  return g;
}

/** The moving part of the lever: shaft, collar and ball, along +Z from the pivot. */
export function leverArm(arm: number, { chrome }: Metals) {
  // a black ball under a hard clear coat: small sharp highlights over a faintly lit ground (measured 3 %, 0.05)
  const knob = new T.Mesh(new T.SphereGeometry(14, 64, 48), // 28 mm: real knobs are 24-30 mm
    new T.MeshPhysicalMaterial({ color: '#07080b', clearcoat: 1, clearcoatRoughness: 0.07, roughness: 0.5, specularIntensity: 0.35 }));
  knob.position.z = arm;
  return [turned([[3.8, 0], [3.8, arm - 17], [5.4, arm - 16.6], [5.8, arm - 16], [5.8, arm - 12.6], [0, arm - 12.6]], chrome), knob];
}

/** The door lock: a plated escutcheon, a dark gap and the face of the cylinder with its keyway. */
export function doorLock({ chrome, black }: Metals) {
  const g = new T.Group();
  const steel = new T.MeshPhysicalMaterial({ color: '#a9abb2', metalness: 1, roughness: 0.34 });
  g.add(
    turned([[14, 0], [14, 1.6], [13.5, 2.5], [12.6, 3.1], [10.4, 4.4], [9.8, 4.4], [9.4, 3.9], [9.3, 1]], chrome),
    turned([[9.4, 1.6], [8.4, 1.6]], black),
    turned([[8.5, 1], [8.5, 3], [8.1, 3.5], [5.4, 3.5], [5.2, 3.2], [4.9, 3.5], [0, 3.5]], steel),
  );
  const slot = new T.Shape();
  slot.moveTo(-0.9, -4.3);
  slot.lineTo(0.9, -4.3);
  slot.lineTo(0.9, 1.2);
  slot.lineTo(1.7, 1.6);
  slot.lineTo(1.7, 3.2);
  slot.lineTo(0.9, 3.6);
  slot.lineTo(0.9, 4.3);
  slot.lineTo(-0.9, 4.3);
  slot.closePath();
  const keyway = new T.Mesh(new T.ShapeGeometry(slot), new T.MeshBasicMaterial({ color: '#040405' }));
  keyway.name = 'LOCK.keyway';
  keyway.position.z = 3.54;
  g.add(keyway);
  return g;
}

/** The button that hands back a jammed medal. Look only: nothing jams here. */
export function returnButton({ chrome, black }: Metals) {
  const g = new T.Group();
  g.name = 'INPUT.return';
  g.add(
    turned([[10.4, 0], [10.4, 1.2], [9.9, 2], [9.2, 2.3], [8.5, 2], [8.3, 1.2], [8.3, 0]], chrome),
    turned([[8.4, 0.3], [7.4, 0.3]], black),
    turned([[7.6, 0], [7.6, 2.6], [7.3, 3.4], [6.5, 4.1], [5, 4.8], [2.6, 5.3], [0, 5.45]], chrome),
  );
  return g;
}

const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Outline of a medal entry: half length and half width, how square it is (2 is an ellipse) and how much wider the right end is. */
export interface EntryForm {
  length: number;
  width: number;
  square: number;
  swell: number;
  /** height of the back wall over the front lip, mm */
  back: number;
}

/** a medal is 25 mm across: the trough it stands in is a little wider */
const TROUGH = 13.2;
/** x of the stop at the end of the trough, and the width of the slit in front of it */
const STOP = -12, SLIT = 3.2;
const AXIS = -1.5;

/**
 * Medal entry for feeding many medals in a row. Medals stand on edge, stacked like a roll, in a trough that
 * slopes to the left; pushed from behind, the first one meets the stop and drops through the slit, then the
 * next. The body is one plated surface, a height over (x, y), so the room's image runs over it unbroken.
 */
export function medalEntry({ length, width, square, swell, back }: EntryForm, { chrome }: Metals) {
  const g = new T.Group();
  g.name = 'INPUT.slot';
  const half = (x: number) => width + swell * (x / length);
  const bottom = (x: number) => 1 + 0.11 * (x - STOP);
  const height = (x: number, y: number) => {
    const f = (Math.abs(x / length) ** square + Math.abs(y / half(x)) ** square) ** (1 / square);
    const inward = (1 - f) * width;
    const roll = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - inward / 2.6) ** 2));
    // low at the front for the fingers, high at the back, drawn down to a tail on the left
    const body = (7.2 + back * ease(0, 13, y)) * (1 - 0.42 * ease(STOP - 4, -length, x)) - 1.5 * ease(18, length, x);
    const shell = roll * body - 0.9 * f * f; // slightly crowned, so the flats mirror more than one tone
    const dy = Math.min(TROUGH, Math.abs(y - AXIS));
    const trough = bottom(x) + TROUGH - Math.sqrt(TROUGH * TROUGH - dy * dy) + 30 * ease(STOP + 0.4, STOP - 1.4, x) + 3 * ease(26, length + 4, x);
    // smooth minimum: the rim between body and trough is rounded over about 1.4 mm
    const h = Math.max(1.4 - Math.abs(shell - trough), 0) / 1.4;
    return Math.min(shell, trough) - h * h * 0.35 * Math.min(1, roll * 1.5);
  };
  const cols = 112, rows = 40;
  const at: number[] = [], index: number[] = [];
  for (let i = 0; i <= cols; i++) {
    // closer together at both ends, where the body rolls over
    const t = (i / cols) * 2 - 1;
    const x = length * (0.55 * Math.sin((t * Math.PI) / 2) + 0.45 * t) * 0.9999;
    const reach = half(x) * (1 - Math.abs(x / length) ** square) ** (1 / square);
    for (let j = 0; j <= rows; j++) {
      const v = (j / rows) * 2 - 1;
      const y = reach * (0.6 * Math.sin((v * Math.PI) / 2) + 0.4 * v);
      at.push(x, y, height(x, y));
      if (i < cols && j < rows) {
        const a = i * (rows + 1) + j, b = a + rows + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  g.add(new T.Mesh(geo, chrome));

  // parts lying in the trough follow its section: `a` is the angle round the trough, `lift` the height above it
  const ribbon = (x0: number, x1: number, a0: number, a1: number, lift: number, mat: T.Material) => {
    const n = 20, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n, r = TROUGH - lift;
      for (const x of [x0, x1]) pos.push(x, AXIS + r * Math.sin(a), bottom(x) + TROUGH - r * Math.cos(a));
      if (i < n) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
    const strip = new T.BufferGeometry();
    strip.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    strip.setIndex(idx);
    strip.computeVertexNormals();
    return new T.Mesh(strip, mat);
  };
  // the slit, one medal wide: dark, with a dull inner wall catching a little light on its far side
  const dark = new T.MeshBasicMaterial({ color: '#040405' });
  const dull = new T.MeshPhysicalMaterial({ color: '#50525a', metalness: 0.8, roughness: 0.5 });
  g.add(ribbon(STOP + 0.5, STOP + 0.5 + SLIT, -0.86, 1.05, 0.12, dark), ribbon(STOP + 0.5 + SLIT - 0.5, STOP + 0.5 + SLIT, -0.82, 1.0, 0.16, dull));
  // two rails the stack slides on
  const run = length - 5 - (STOP + 0.5 + SLIT);
  for (const a of [-0.42, 0.42]) {
    const rail = new T.Mesh(new T.CapsuleGeometry(0.75, run, 4, 10), chrome);
    const x = STOP + 0.5 + SLIT + run / 2 + 1;
    rail.position.set(x, AXIS + (TROUGH - 0.1) * Math.sin(a), bottom(x) + TROUGH - (TROUGH - 0.1) * Math.cos(a));
    rail.rotation.set(0, -Math.atan(0.11), -Math.PI / 2, 'YZX');
    g.add(rail);
  }
  return g;
}
