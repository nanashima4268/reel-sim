import * as T from 'three';
import { Rng } from '../../../engine/rng.ts';

/**
 * Where and when the ship sails in normal play. The place changes every few draws, by a stream of its own that knows nothing
 * but how many draws there were, so that it can be no hint of any result (docs/specs/pachinko.md).
 */
export interface Stage {
  /** the camera round the ship (she lies along x, her bow at +x, the waterline at y = 0): where it stands, what it looks at, its opening */
  eye: [number, number, number];
  to: [number, number, number];
  fov: number;
  /** where the searchlight points: round, and up */
  beam: [number, number];
  /** towards the moon or the sun under the horizon, as seen from the camera: right, up, back */
  sun: [number, number, number];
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
    eye: [28, 5.4, 18.5], to: [8.6, 3.2, 0], fov: 42, beam: [-0.42, 0.05], sun: [-0.62, 0.55, 0.42],
    key: '#c6e2ff', shade: '#0d2a5c', sky: '#2a6cc4', rim: '#7fd4ff', fog: '#12366e', clear: 130,
    zenith: '#041038', middle: '#0b2f78', low: '#2166b0', glow: '#2fa8c8', glowAt: -0.5, moon: [0.2, 0.7, 0, 0],
    cloud: '#4f8fd0', cloudDark: '#0a2458', clouds: 0.55, stars: 1, curtain: 1, curtainLow: '#35ffb0', curtainHigh: '#3a6bff',
    deep: '#04204c', shallow: '#0f6f9e', ice: 0.52, snow: 0.35, wind: 0.6, land: 0,
  },
  {
    // the hour at noon when the sun stays just below the horizon
    eye: [31, 3.4, -17], to: [9.5, 3.6, 0], fov: 40, beam: [0.45, 0.06], sun: [0.75, 0.22, -0.5],
    key: '#ffb888', shade: '#2a1c74', sky: '#7a58e0', rim: '#ff9a50', fog: '#8a3c94', clear: 120,
    zenith: '#14187a', middle: '#8634b4', low: '#ff6a40', glow: '#ffb43c', glowAt: 0.42, moon: [0.7, 0.0, 0, 0],
    cloud: '#ff7a58', cloudDark: '#4a1f94', clouds: 0.85, stars: 0.25, curtain: 0, curtainLow: '#35ffb0', curtainHigh: '#3a6bff',
    deep: '#161646', shallow: '#5a4f9c', ice: 0.6, snow: 0.12, wind: 0.3, land: 1,
  },
  {
    // snow storm between the ice
    eye: [30, 8.2, 11.5], to: [9.5, 2.7, 1.2], fov: 44, beam: [-0.75, -0.02], sun: [-0.3, 0.8, 0.5],
    key: '#c8f0ff', shade: '#0c4670', sky: '#2f9cc8', rim: '#a8f0ff', fog: '#1f7ca0', clear: 62,
    zenith: '#083a60', middle: '#187a9c', low: '#4cb8c8', glow: '#a8dce0', glowAt: 0.1, moon: [0.5, 0.5, 0, 0],
    cloud: '#6cc8dc', cloudDark: '#0c4a6c', clouds: 1, stars: 0, curtain: 0, curtainLow: '#35ffb0', curtainHigh: '#3a6bff',
    deep: '#063a5c', shallow: '#1c98b4', ice: 0.72, snow: 1, wind: 2.2, land: 2,
  },
  {
    // the moon in a ring of ice crystals, over a still sea
    eye: [25, 6.8, -33], to: [5.2, 4.0, 0], fov: 38, beam: [-0.3, 0.1], sun: [0.35, 0.55, -0.55],
    key: '#e4efff', shade: '#122c80', sky: '#3f74f0', rim: '#cfe2ff', fog: '#1f4cb0', clear: 150,
    zenith: '#081458', middle: '#123cb0', low: '#3f86f0', glow: '#8ab8ff', glowAt: 0.15, moon: [0.575, 0.215, 0.070, 1],
    cloud: '#86b0ff', cloudDark: '#102a80', clouds: 0.7, stars: 0.6, curtain: 0.35, curtainLow: '#6affd8', curtainHigh: '#8a7bff',
    deep: '#0a1f52', shallow: '#2f6fb8', ice: 0.4, snow: 0.2, wind: 0.35, land: 3,
  },
];

/** Tells after how many draws the place changes, and where to. */
export class Voyage {
  private readonly rng: Rng;
  at: number;
  private left: number;
  constructor(seed: number) {
    this.rng = new Rng(seed ^ 0x51ed270b);
    this.at = this.rng.next() % STAGES.length;
    this.left = this.length();
  }
  private length = () => 6 + (this.rng.next() % 6);
  /** another draw starts; true if the ship has come to another place */
  next(): boolean {
    if (--this.left > 0) return false;
    this.at = (this.at + 1 + (this.rng.next() % (STAGES.length - 1))) % STAGES.length;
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
  set(s: Stage) {
    for (const k of COLOURS) this.u[k].value.set(s[k]);
    for (const k of PLAIN) this.u[k].value = s[k];
    this.u.moon.value.set(...s.moon);
    // from the camera's directions to the scene's
    const back = new T.Vector3(s.eye[0] - s.to[0], 0, s.eye[2] - s.to[2]).normalize();
    const right = new T.Vector3(0, 1, 0).cross(back);
    this.u.sun.value.copy(right).multiplyScalar(s.sun[0]).addScaledVector(back, s.sun[2]).setY(s.sun[1]).normalize();
    this.u.way.value = Math.atan2(-back.x, -back.z);
  }
  /** declares those of its uniforms that `code` reads */
  static head(code: string) {
    const has = (k: string) => new RegExp(`\\b${k}\\b`).test(code);
    return [...COLOURS.filter(has).map((k) => `uniform vec3 ${k};`), ...[...PLAIN, 'time', 'way'].filter(has).map((k) => `uniform float ${k};`), has('sun') ? 'uniform vec3 sun;' : '', has('moon') ? 'uniform vec4 moon;' : ''].join('\n');
  }
}
