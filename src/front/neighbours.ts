import * as T from 'three';
import type { CounterType, Day, Hit, HitKind } from './counter-data.ts';

/**
 * The machines beside this one. Islands are filled with one model, so the neighbours are this very cabinet:
 * photographed once while loading, before a game or a saved session is there, and laid back onto its own
 * shape. A picture taken then cannot show anything of the play, and a neighbour costs one draw call.
 */
export interface Neighbour {
  /** solid parts of the cabinet and its counter, in the cabinet's millimetres */
  shape: T.BufferGeometry;
  /** pictures of machines at rest that differ in reels and counter figures */
  photos: T.Texture[];
  /** cabinet millimetres → clip space of the pictures */
  view: T.Matrix4;
}

/** how far down the camera looks when it takes the picture: about as the player's does, so that tops are in it too */
const PITCH = 0.12;
const PX_PER_MM = 1.7;

/** everything solid under `scene` as one geometry; parts too small to be told apart out of focus are left out */
function solid(scene: T.Scene): T.BufferGeometry {
  const parts: { g: T.BufferGeometry; m: T.Matrix4 }[] = [];
  scene.updateMatrixWorld();
  const size = new T.Vector3();
  scene.traverseVisible((o) => {
    if (!(o instanceof T.Mesh)) return;
    const materials = [o.material].flat() as T.Material[];
    if (materials.every((m) => m.transparent || !m.visible || !m.depthWrite)) return;
    const g = o.geometry as T.BufferGeometry;
    if (!g.boundingBox) g.computeBoundingBox();
    if (g.boundingBox!.getSize(size).length() < 7) return;
    if (o instanceof T.InstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        const m = new T.Matrix4();
        o.getMatrixAt(i, m);
        parts.push({ g, m: m.premultiply(o.matrixWorld) });
      }
    } else parts.push({ g, m: o.matrixWorld });
  });
  let points = 0;
  let corners = 0;
  for (const { g } of parts) {
    points += g.attributes.position.count;
    corners += g.index?.count ?? g.attributes.position.count;
  }
  const position = new Float32Array(points * 3);
  const index = new Uint32Array(corners);
  const v = new T.Vector3();
  let p = 0;
  let c = 0;
  for (const { g, m } of parts) {
    const from = g.attributes.position;
    const n = g.index?.count ?? from.count;
    for (let i = 0; i < n; i++) index[c++] = p + (g.index ? g.index.getX(i) : i);
    for (let i = 0; i < from.count; i++) v.fromBufferAttribute(from, i).applyMatrix4(m).toArray(position, 3 * p++);
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute('position', new T.BufferAttribute(position, 3));
  shape.setIndex(new T.BufferAttribute(index, 1));
  return shape;
}

/** `pose(i)` puts the cabinet into the state of picture `i`; the caller puts everything back afterwards */
export function photograph(renderer: T.WebGLRenderer, scene: T.Scene, count: number, pose: (i: number) => void): Neighbour {
  const box = { x: 252, y0: Infinity, y1: -Infinity };
  pose(0);
  const shape = solid(scene);
  shape.computeBoundingBox();
  const { min, max } = shape.boundingBox!;
  [box.y0, box.y1] = [min.y - 60, max.y + 60];
  const mid = (box.y0 + box.y1) / 2;
  const half = (box.y1 - box.y0) / 2;
  const camera = new T.OrthographicCamera(-box.x, box.x, half, -half, 10, 4000);
  camera.position.set(0, mid + 2000 * Math.sin(PITCH), 2000 * Math.cos(PITCH));
  camera.lookAt(0, mid, 0);
  camera.updateMatrixWorld();
  const [w, h] = [Math.round(2 * box.x * PX_PER_MM), Math.round(2 * half * PX_PER_MM)];
  const raw = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: 4 });
  const copy = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: { map: { value: raw.texture } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // lamps are brighter than 1: kept at a quarter, as a square root, in 8 bits
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = vec4(sqrt(clamp(texture2D(map, vUv).rgb * 0.25, 0.0, 1.0)), 1.0); }',
    depthTest: false, depthWrite: false, toneMapped: false,
  }));
  copy.frustumCulled = false;
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const before = { target: renderer.getRenderTarget(), tone: renderer.toneMapping, background: scene.background, hook: scene.onBeforeRender };
  renderer.toneMapping = T.NoToneMapping;
  scene.background = null;
  scene.onBeforeRender = () => undefined;
  const photos: T.Texture[] = [];
  for (let i = 0; i < count; i++) {
    pose(i);
    const photo = new T.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
    photo.texture.anisotropy = 4;
    renderer.setRenderTarget(raw);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(photo);
    renderer.render(copy, flat);
    photos.push(photo.texture);
  }
  renderer.setRenderTarget(before.target);
  renderer.toneMapping = before.tone;
  scene.background = before.background;
  scene.onBeforeRender = before.hook;
  raw.dispose();
  copy.geometry.dispose();
  copy.material.dispose();
  return { shape, photos, view: new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse) };
}

/** Made-up figures for a neighbour's counter: fixed numbers, no games were played for them. */
export function madeUpDays(type: CounterType, which: number): Day[] {
  const kinds: HitKind[] = type === 'at' ? ['AT'] : type === 'art' ? ['BB', 'AT', 'RB'] : ['BB', 'RB', 'BB'];
  return [0, 1, 2].map((ago) => {
    const n = [[9, 21, 14], [23, 12, 17]][which % 2][ago];
    const rest = [131, 92, 210][(which + ago) % 3];
    const hits: Hit[] = [];
    const slump = [0];
    let total = 0;
    let diff = 0;
    for (let i = 0; i < n; i++) {
      const start = 28 + ((i * 97 + which * 61 + ago * 43) % 290);
      const kind = kinds[(i * 5 + which + ago) % kinds.length];
      const net = kind === 'RB' ? 96 : 240 + ((i * 53) % 90);
      total += start;
      diff += net - Math.round(start * 1.05);
      slump.push(diff);
      hits.push({ kind, start, total, net, games: 30, chain: 1 });
    }
    return { games: total + rest, start: rest, diff, max: Math.max(...slump), min: Math.min(...slump), hits, slump, slumpStep: Math.ceil(total / n) };
  });
}
