import * as T from 'three';
import { Rng } from '../../../engine/rng.ts';
import places from './places.json' with { type: 'json' };

/**
 * Where and when the ship sails in normal play. The place changes every few draws, by a stream of its own that knows nothing
 * but how many draws there were, so that it can be no hint of any result (docs/specs/pachinko.md).
 */
type V3 = [number, number, number];
/**
 * The cameras, shared with tools/blender/lcd_ship.py, which takes the ship's pictures with them. The ship lies along x, her
 * bow at +x, the waterline at y = 0. `beam`: where the searchlight points, round and up. `sun`: towards the moon or the sun
 * under the horizon as seen from the camera: right, up, back. `crop`: the part of the screen her picture covers, from the
 * upper left. `plane`: where the picture stands: x, z, turn.
 */
export interface Place { eye: V3; to: V3; fov: number; beam: [number, number]; sun: V3; crop: [number, number, number, number]; plane: V3 }
export const PLACES = places as unknown as Place[];
/** the places she sails through in normal play come first; then full ahead (omens.ts). The cameras after that belong to pictures of omens.ts */
export const SAILED = 4;
export const AHEAD = 4;

export interface Stage {
  key: string;
  shade: string;
  /** light from the whole sky, and from behind along the edges */
  sky: string;
  rim: string;
  fog: string;
  /** the distance at which the haze takes over */
  clear: number;
  zenith: string;
  middle: string;
  low: string;
  /** a glow at the horizon: colour, place (-1 left to 1 right) */
  glow: string;
  glowAt: number;
  /** the moon's disc: place in the sky picture, radius (0: none), its ring */
  moon: [number, number, number, number];
  cloud: string;
  cloudDark: string;
  clouds: number;
  stars: number;
  /** aurora: strength, its lower and upper colour */
  curtain: number;
  curtainLow: string;
  curtainHigh: string;
  deep: string;
  shallow: string;
  /** how much of the sea is frozen over, 0 to 1 */
  ice: number;
  snow: number;
  wind: number;
  /** which way round the far mountains stand */
  land: number;
}

export const STAGES: Stage[] = [
  {
    // the long night
    key: '#c6e2ff', shade: '#0d2a5c', sky: '#2a6cc4', rim: '#7fd4ff', fog: '#12366e', clear: 130,
    zenith: '#041038', middle: '#0b2f78', low: '#2166b0', glow: '#2fa8c8', glowAt: -0.5, moon: [0.2, 0.7, 0, 0],
    cloud: '#4f8fd0', cloudDark: '#0a2458', clouds: 0.55, stars: 1, curtain: 1, curtainLow: '#35ffb0', curtainHigh: '#3a6bff',
    deep: '#02122e', shallow: '#0f78a8', ice: 0.46, snow: 0.35, wind: 0.6, land: 0,
  },
  {
    // the hour at noon when the sun stays just below the horizon
    key: '#ffb48c', shade: '#1c1f66', sky: '#5a62d8', rim: '#ff9a50', fog: '#7a4a9c', clear: 130,
    zenith: '#0b1a66', middle: '#5a3cb0', low: '#ff7a50', glow: '#ffb43c', glowAt: 0.42, moon: [0.7, 0.0, 0, 0],
    cloud: '#ff8a68', cloudDark: '#33228a', clouds: 0.62, stars: 0.25, curtain: 0, curtainLow: '#35ffb0', curtainHigh: '#3a6bff',
    deep: '#0c1240', shallow: '#4a58b0', ice: 0.52, snow: 0.12, wind: 0.3, land: 1,
  },
  {
    // snow storm between the ice
    key: '#c8f0ff', shade: '#0c4670', sky: '#2f9cc8', rim: '#a8f0ff', fog: '#1f7ca0', clear: 62,
    zenith: '#083a60', middle: '#187a9c', low: '#4cb8c8', glow: '#a8dce0', glowAt: 0.1, moon: [0.5, 0.5, 0, 0],
    cloud: '#6cc8dc', cloudDark: '#0c4a6c', clouds: 1, stars: 0, curtain: 0, curtainLow: '#35ffb0', curtainHigh: '#3a6bff',
    deep: '#063a5c', shallow: '#1c98b4', ice: 0.72, snow: 1, wind: 2.2, land: 2,
  },
  {
    // the moon in a ring of ice crystals, over a still sea
    key: '#e4efff', shade: '#122c80', sky: '#3f74f0', rim: '#cfe2ff', fog: '#1f4cb0', clear: 150,
    zenith: '#081458', middle: '#123cb0', low: '#3f86f0', glow: '#8ab8ff', glowAt: 0.15, moon: [0.425, 0.158, 0.062, 1],
    cloud: '#86b0ff', cloudDark: '#102a80', clouds: 0.7, stars: 0.6, curtain: 0.35, curtainLow: '#6affd8', curtainHigh: '#8a7bff',
    deep: '#0a1f52', shallow: '#2f6fb8', ice: 0.4, snow: 0.2, wind: 0.35, land: 3,
  },
  {
    // full ahead: the last light burns under a dark sky, the wind stands against her
    key: '#ffd8bc', shade: '#1a1a52', sky: '#8a5aa8', rim: '#ff6a28', fog: '#7c3044', clear: 105,
    zenith: '#080a2c', middle: '#3a2874', low: '#ff6424', glow: '#ffb84a', glowAt: 0.28, moon: [0.7, 0.0, 0, 0],
    cloud: '#ff7440', cloudDark: '#261246', clouds: 0.85, stars: 0.15, curtain: 0, curtainLow: '#35ffb0', curtainHigh: '#3a6bff',
    deep: '#0a0a30', shallow: '#7a3c62', ice: 0.66, snow: 0.55, wind: 3.2, land: 1,
  },
];

/** Tells after how many draws the place changes, and where to. */
export class Voyage {
  private readonly rng: Rng;
  at: number;
  private left: number;
  constructor(seed: number) {
    this.rng = new Rng(seed ^ 0x51ed270b);
    this.at = this.rng.next() % SAILED;
    this.left = this.length();
  }
  private length = () => 6 + (this.rng.next() % 6);
  /** another draw starts; true if the ship has come to another place */
  next(): boolean {
    if (--this.left > 0) return false;
    this.at = (this.at + 1 + (this.rng.next() % (SAILED - 1))) % SAILED;
    this.left = this.length();
    return true;
  }
}

type Coloured = 'key' | 'shade' | 'sky' | 'rim' | 'fog' | 'zenith' | 'middle' | 'low' | 'glow' | 'cloud' | 'cloudDark' | 'curtainLow' | 'curtainHigh' | 'deep' | 'shallow';
type Plain = 'clear' | 'glowAt' | 'clouds' | 'stars' | 'curtain' | 'ice' | 'snow' | 'wind' | 'land';
const COLOURS: Coloured[] = ['key', 'shade', 'sky', 'rim', 'fog', 'zenith', 'middle', 'low', 'glow', 'cloud', 'cloudDark', 'curtainLow', 'curtainHigh', 'deep', 'shallow'];
const PLAIN: Plain[] = ['clear', 'glowAt', 'clouds', 'stars', 'curtain', 'ice', 'snow', 'wind', 'land'];

/** The light and air every material reads: one set of uniforms, shared. */
export class Air {
  readonly u: Record<Coloured, { value: T.Color }> & Record<Plain | 'time', { value: number }> & { sun: { value: T.Vector3 }; moon: { value: T.Vector4 }; way: { value: number } };
  constructor() {
    const u: Record<string, T.IUniform> = { time: { value: 0 }, sun: { value: new T.Vector3() }, moon: { value: new T.Vector4() }, way: { value: 0 } };
    for (const k of COLOURS) u[k] = { value: new T.Color() };
    for (const k of PLAIN) u[k] = { value: 0 };
    this.u = u as unknown as Air['u'];
  }
  set(i: number) {
    const s = STAGES[i], p = PLACES[i];
    for (const k of COLOURS) this.u[k].value.set(s[k]);
    for (const k of PLAIN) this.u[k].value = s[k];
    this.u.moon.value.set(...s.moon);
    // from the camera's directions to the scene's
    const back = new T.Vector3(p.eye[0] - p.to[0], 0, p.eye[2] - p.to[2]).normalize();
    const right = new T.Vector3(0, 1, 0).cross(back);
    this.u.sun.value.copy(right).multiplyScalar(p.sun[0]).addScaledVector(back, p.sun[2]).setY(p.sun[1]).normalize();
    this.u.way.value = Math.atan2(-back.x, -back.z);
  }
  /** declares those of its uniforms that `code` reads */
  static head(code: string) {
    const has = (k: string) => new RegExp(`\\b${k}\\b`).test(code);
    return [...COLOURS.filter(has).map((k) => `uniform vec3 ${k};`), ...[...PLAIN, 'time', 'way'].filter(has).map((k) => `uniform float ${k};`), has('sun') ? 'uniform vec3 sun;' : '', has('moon') ? 'uniform vec4 moon;' : ''].join('\n');
  }
}
