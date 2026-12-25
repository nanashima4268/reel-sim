import * as T from 'three';
import { DETAIL } from './graphics.ts';

/**
 * The materials the three cabinets are made of, one constructor each, so that the same stuff looks the same on
 * every machine. Which part is made of what: docs/specs/cabinet.md. What was measured: docs/research/materials.md.
 *
 * A smooth part has one glossy surface over its colour: an image in it is as sharp as the thing itself.
 */

/**
 * How much of the room a smooth dielectric mirrors, of what its refractive index gives: half, so that prints stay
 * easy to read at a slant (decision 0027). Set through `specularIntensity`: three ignores a material's
 * `envMapIntensity` when the room is the scene's environment.
 */
const SHEEN = 0.5;

/**
 * Every program costs a new visitor about a third of a second (docs/research/loading.md), so materials that need no code
 * of their own share one: they are all of the physical kind, all have a clear coat, if one too thin to be seen, and all
 * carry the code of every surface below, which a uniform picks from.
 */
const NO_COAT = 1e-5;
export const coat = (v: number) => (DETAIL ? Math.max(NO_COAT, v) : 0);

/** materials with no code but that of `surface` */
const surfaced = new WeakSet<T.Material>();
export const isPlain = (m: T.Material) => surfaced.has(m) || (m.onBeforeCompile === T.Material.prototype.onBeforeCompile && m.customProgramCacheKey === T.Material.prototype.customProgramCacheKey);

/** makes a plain material draw with the program it can share */
export function share(m: T.Material) {
  if (!isPlain(m)) return;
  if (m instanceof T.MeshPhysicalMaterial) m.clearcoat = coat(m.clearcoat);
  if (!surfaced.has(m)) surface(m, 'none');
}

/** for a material whose own code goes on top of a patched one: its program is told by that code again */
export function extend(mat: T.Material) {
  const before = mat.onBeforeCompile.bind(mat);
  mat.customProgramCacheKey = T.Material.prototype.customProgramCacheKey;
  surfaced.delete(mat);
  return before;
}

/** noise shared by the grains below: value and a bump of the shading normal from a height in mm */
const NOISE = /* glsl */ `
  uniform float surfaceKind, surfaceGrain;
  float matHash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float matNoise(vec2 p) {
    vec2 c = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(matHash(c), matHash(c + vec2(1, 0)), f.x), mix(matHash(c + vec2(0, 1)), matHash(c + vec2(1, 1)), f.x), f.y);
  }
  // the face's own plane, from its derivatives
  vec2 matPlane(vec3 p) {
    vec3 a = abs(cross(dFdx(p), dFdy(p)));
    return a.z >= max(a.x, a.y) ? p.xy : a.y >= a.x ? p.xz : p.zy;
  }
  vec3 matBump(vec3 n, vec3 at, float h) {
    vec3 sx = dFdx(at), sy = dFdy(at);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 slope = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - slope);
  }
`;

/** adds code to a material, after whatever it already adds; `key` tells its program from the others */
export function patch(mat: T.Material, key: string, at: [chunk: string, code: string][], uniforms: Record<string, { value: unknown }> = {}) {
  surfaced.delete(mat);
  const before = mat.onBeforeCompile.bind(mat);
  const own = mat.customProgramCacheKey !== T.Material.prototype.customProgramCacheKey;
  const prior = own ? mat.customProgramCacheKey.bind(mat) : ((s) => () => s)(mat.onBeforeCompile.toString());
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    if (!shader.fragmentShader.includes('matHash')) {
      shader.vertexShader = 'varying vec3 vMat;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMat = position;');
      shader.fragmentShader = 'varying vec3 vMat;\n' + NOISE + shader.fragmentShader;
    }
    for (const [chunk, code] of at) shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n{${code}}`);
  };
  mat.customProgramCacheKey = () => `${prior()}|${key}`;
  return mat;
}

const KINDS = { none: 0, calm: 1, grain: 2, board: 3, flake: 4 };
const SURFACES: [chunk: string, code: string][] = [
  ['roughnessmap_fragment', `
    #ifndef FLAT_SHADED
    if (surfaceKind == ${KINDS.calm}.0) roughnessFactor += min(0.3, 0.55 * length(fwidth(normalize(vNormal))));
    #endif
    if (surfaceKind == ${KINDS.board}.0) {
      vec2 p = matPlane(vMat);
      float near = 1.0 - smoothstep(0.2, 0.9, length(fwidth(p)));
      float g = matNoise(p * vec2(1.3, 0.5)) + 0.6 * matNoise(p * vec2(2.7, 1.1) + 3.0) - 0.8;
      roughnessFactor += 0.14 * g * near + 0.05 * (matNoise(p * 0.02) - 0.5);
      diffuseColor.rgb *= 1.0 + 0.22 * g * near;
    }
  `],
  ['normal_fragment_maps', `
    if (surfaceKind == ${KINDS.grain}.0) {
      vec2 p = matPlane(vMat);
      float near = 1.0 - smoothstep(0.12, 0.5, length(fwidth(p)));
      float h = matNoise(p * 1.45) + 0.5 * matNoise(p * 2.9 + 5.0);
      normal = matBump(normal, -vViewPosition, h * surfaceGrain * near);
    } else if (surfaceKind == ${KINDS.flake}.0) {
      vec2 p = matPlane(vMat) * 4.5;
      // a theme at metalness 1 is plating, which has none
      float near = (1.0 - smoothstep(0.35, 1.1, length(fwidth(p)))) * step(metalnessFactor, 0.9);
      vec2 c = floor(p);
      vec2 tilt = vec2(matHash(c), matHash(c + 17.0)) - 0.5;
      float flake = matHash(c + 41.0);
      normal = normalize(normal + vec3(tilt, 0.0) * 0.22 * near);
      diffuseColor.rgb *= 1.0 + near * (0.5 * flake * flake - 0.17);
    }
  `],
];
/** gives a material one of the surfaces; `grain` is the depth of the pits */
function surface<M extends T.Material>(mat: M, kind: keyof typeof KINDS, grain = 0): M {
  if (!DETAIL) return mat;
  patch(mat, 'surface', SURFACES, { surfaceKind: { value: KINDS[kind] }, surfaceGrain: { value: grain } });
  surfaced.add(mat);
  return mat;
}

/** On a tight curve the mirrored lamps run closer together than pixels: widen the lobe there instead of flickering. */
export const calmCurves = <M extends T.Material>(mat: M): M => surface(mat, 'calm');

/** piano black resin: a black mirror */
export const glossBlack = (color = '#050609') =>
  calmCurves(new T.MeshPhysicalMaterial({ color, roughness: 0.05, ior: 1.52, specularIntensity: SHEEN }));

/** black resin with a moulded grain: pits about 0.7 mm across, a grey ground beside the gloss */
export const grainBlack = (color = '#17181c', depth = 0.085, more: T.MeshPhysicalMaterialParameters = {}) =>
  surface(new T.MeshPhysicalMaterial({ color, roughness: 0.52, ...more }), 'grain', depth);

/** the box: black decorated board, dull, with one wide sheen and a faint leather grain */
export const board = () => surface(new T.MeshPhysicalMaterial({ color: '#1d1e23', roughness: 0.6 }), 'board');

/** bright plating: a mirror */
export const plating = () => calmCurves(new T.MeshPhysicalMaterial({ color: '#dcdde2', metalness: 1, roughness: 0.055 }));

/** gilt plating */
export const gilt = () =>
  calmCurves(new T.MeshPhysicalMaterial({ color: '#f4c66e', metalness: 1, roughness: 0.12, emissive: '#30190a' }));

/** metal flakes under a clear coat; close up single flakes catch the light */
export const flakePaint = () => surface(new T.MeshPhysicalMaterial({ color: '#ddd', clearcoat: 0.8, clearcoatRoughness: 0.04 }), 'flake');

/** The clear cover over a print: the print is lit from behind, the room lies on the cover. */
export function cover(mat: T.MeshPhysicalMaterial, table: boolean) {
  mat.clearcoat = 0;
  mat.specularIntensity = SHEEN * (table ? 0.7 : 1);
  mat.roughness = 0.045;
}

/** glass and the acrylic before the LCD */
export const PANE = 0.03;

/** resin in a lamp or a button: a smooth clear skin over its colour */
export function skin(mat: T.MeshPhysicalMaterial) {
  mat.clearcoat = 0;
  mat.specularIntensity = SHEEN;
  mat.roughness = 0.05;
  return calmCurves(mat);
}
