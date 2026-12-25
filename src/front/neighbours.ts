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
  /** pictures of machines at rest that differ in reels and counter figures, as they come out on the canvas (ACES, sRGB) */
  photos: T.Texture[];
  /** cabinet millimetres → clip space of the pictures */
  view: T.Matrix4;
  /** what its sides look like when they are not to be drawn out from the edge of the picture: the door's, and the body's behind this depth */
  flanks?: { door: string; body: string; from: number };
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
export function photograph(renderer: T.WebGLRenderer, scene: T.Scene, count: number, pose: (i: number) => void, reach = 252): Neighbour {
  const box = { x: reach, y0: Infinity, y1: -Infinity };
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
  // On the canvas itself, as in play: a render target would need every material's shader a second time,
  // which is what takes long while loading. hall.ts undoes the tone curve that comes with it.
  const [w, h] = [Math.round(2 * box.x * PX_PER_MM), Math.round(2 * half * PX_PER_MM)];
  const size = renderer.getSize(new T.Vector2());
  const ratio = renderer.getPixelRatio();
  const before = { background: scene.background, hook: scene.onBeforeRender };
  scene.background = null;
  scene.onBeforeRender = () => undefined;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  const grab = new T.FramebufferTexture(w, h);
  // three makes no smaller copies of a grabbed canvas, so each goes through a target that gets them
  const copy = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: { map: { value: grab } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb, 1.0); }',
    depthTest: false, depthWrite: false, toneMapped: false,
  }));
  copy.frustumCulled = false;
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const photos: T.Texture[] = [];
  for (let i = 0; i < count; i++) {
    pose(i);
    const photo = new T.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
    photo.texture.anisotropy = 4;
    renderer.render(scene, camera);
    renderer.copyFramebufferToTexture(grab);
    renderer.setRenderTarget(photo);
    renderer.render(copy, flat);
    renderer.setRenderTarget(null);
    photos.push(photo.texture);
  }
  grab.dispose();
  copy.geometry.dispose();
  copy.material.dispose();
  renderer.setPixelRatio(ratio);
  renderer.setSize(size.x, size.y, false);
  scene.background = before.background;
  scene.onBeforeRender = before.hook;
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
