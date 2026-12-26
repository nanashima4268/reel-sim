import * as T from 'three';
import { BALL_R, type Board, TUNING, type World } from '../../engine/pachi/physics.ts';
import { breathe } from '../boot.ts';
import { segWindow } from '../counter-face.ts';
import { HALL_LOOKS } from '../hall.ts';
import { liveLender } from '../hall-lender.ts';
import { Shaders } from '../shaders.ts';
import { FRAME as F, UNIT } from './chassis.ts';
import { slopes } from './deck-shape.ts';
import { bindCamera } from './eye.ts';
import type { PachiLcd } from './lcd/picture.ts';
import { BEHIND, Photo } from './photo.ts';
import { MOST_TRAY, type TrayBalls } from './tray-balls.ts';

const MOST = 120;
/** where the display's picture lies (mm), and how bright it is against white paper in the hall (tools/blender/works.py) */
const DISPLAY = { z: F.lcd.z + 6, power: 1.25 };
/** the display asks nothing of the lamps */
const REST = { hue: new T.Color(), much: 0, dark: 0 };
/** the figures left on the card stand just before their smoked cover */
const CARD = { x: 127, y: -293, w: 40, h: 20 };

/**
 * Machine p1 as it was photographed (photo.ts), with the handles the page and the hands take it by. What moves
 * is drawn here: balls in polished steel, the parts painted with their own pictures, the display.
 */
export async function buildPhotoCabinet(canvas: HTMLCanvasElement, board: Board, lcd: PachiLcd, base: string, tell: (share: number) => void) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.debug.checkShaderErrors = !import.meta.env.PROD;
  renderer.toneMapping = T.NoToneMapping;
  const scene = new T.Scene();
  // the display's programs are built while the photographs arrive
  const shaders = new Shaders(renderer);
  lcd.ask(shaders);
  const camera = new T.PerspectiveCamera(28, 1, 400, 9000);
  // the player's eye is among the stools and the island across the aisle: like the cameras of the pictures it sees nothing nearer
  // to it than a metre before the machine (cam.clip_start in tools/blender/bake.py)
  const project = camera.updateProjectionMatrix.bind(camera), ahead = new T.Vector3();
  camera.updateProjectionMatrix = () => {
    camera.getWorldDirection(ahead);
    if (ahead.z < 0) camera.near = Math.max(50, camera.position.z / -ahead.z - 1000);
    project();
  };
  const { control, aim, resize, setView, setDensity } = bindCamera(canvas, renderer, camera);
  // as far as the hall was photographed (HALL in tools/blender/bake.py)
  control.room = [1230, -1180, 800];
  // as photographed, all lamps and the display white: for comparing with the path-traced picture
  const white = new URLSearchParams(location.search).has('white');
  const picture = white ? blank() : lcd.target.texture;
  const photo = await Photo.load(renderer, base, picture, tell);
  await breathe();
  scene.add(photo.group);
  scene.onBeforeRender = (_r, _s, eye) => photo.prepare(scene, eye as T.PerspectiveCamera);

  /**
   * A moving part: `body` turns and slides in the part's own axes, from nothing at rest. With `level` its numbers are the
   * machine's millimetres instead, which the hands use for keys that go straight in.
   */
  const place = (name: string, level = false) => {
    const body = photo.parts.get(name) ?? Object.assign(new T.Group(), { name });
    const rest = (body.userData.rest as T.Matrix4 | undefined) ?? new T.Matrix4();
    if (level) rest.decompose(body.position, body.quaternion, body.scale);
    const frame = new T.Group();
    if (!level) rest.decompose(frame.position, frame.quaternion, frame.scale);
    frame.add(body);
    scene.add(frame);
    return body;
  };
  /** also in the picture of what moves behind the covers */
  const behind = <O extends T.Object3D>(o: O) => (o.traverse((q) => q.layers.enable(BEHIND)), o);

  // --- the board: doors, windmills, the crystal, balls
  const doors = new Map([...photo.parts.keys()].filter((n) => n.startsWith('DOOR.')).map((n) => [n.slice(5), { mesh: behind(place(n)), shut: 1 }]));
  for (const n of photo.parts.keys()) if (n.startsWith('WHEEL.')) behind(place(n));
  const crystal = new T.Group();
  crystal.name = 'CRYSTAL';
  scene.add(crystal);
  for (const k of [1, -1]) crystal.add(place(`CRYSTAL.${k}`).parent!);
  const steel: [number, number, number, number] = [0.8, 0.8, 0.79, 0.06];
  const balls = behind(new T.InstancedMesh(new T.SphereGeometry(BALL_R, 32, 20), photo.chrome('board', steel, { MANY: 1, BOARD: 1 }), MOST));
  balls.name = 'BALLS';
  balls.count = 0;
  balls.frustumCulled = false;
  const shadeMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vAt; void main() { gl_FragColor = vec4(0.0, 0.004, 0.01, 0.3 * pow(1.0 - smoothstep(0.1, 1.0, length(vAt)), 1.4)); }',
  });
  const shades = new T.InstancedMesh(new T.PlaneGeometry(1, 1), shadeMat, MOST);
  shades.name = 'BALLS.shade';
  shades.count = 0;
  shades.frustumCulled = false;
  shades.renderOrder = 1.5;
  scene.add(shades, balls);
  const { x0, x1, y0, y1 } = F.lcd;
  const display = new T.Mesh(new T.PlaneGeometry(x1 - x0, y1 - y0), photo.paint.screen({ picture: { value: picture }, power: { value: DISPLAY.power } }));
  display.name = 'LCD';
  display.position.set((x0 + x1) / 2, (y0 + y1) / 2, DISPLAY.z);
  scene.add(display);

  const mat = new T.Matrix4();
  const field = {
    balls, crystal, moving: [balls, shades] as T.Object3D[],
    place(world: World, open: Set<string>, ms: number) {
      const n = Math.min(MOST, world.balls.length);
      for (let i = 0; i < n; i++) {
        const b = world.balls[i];
        balls.setMatrixAt(i, mat.makeTranslation(b.x, b.y, b.z));
        const size = 15 + b.z * 0.5;
        shades.setMatrixAt(i, mat.makeScale(size, size, 1).setPosition(b.x, b.y - b.z * 0.35, 0.35));
      }
      balls.count = shades.count = n;
      balls.instanceMatrix.needsUpdate = shades.instanceMatrix.needsUpdate = true;
      world.spins.forEach(({ cx, cy }, i) => photo.parts.has(`WHEEL.${i}`) && photo.turn(`WHEEL.${i}`, Math.atan2(cy, cx), board.wheels[i].vanes));
      for (const [id, d] of doors) {
        // a door slides back into the board in about 40 ms (provisional)
        d.shut += Math.sign((open.has(id) ? 0 : 1) - d.shut) * Math.min(Math.abs((open.has(id) ? 0 : 1) - d.shut), ms / 40);
        d.mesh.position.z = -(1 - d.shut) * TUNING.gap;
      }
    },
  };

  // --- the deck
  const lying = new T.InstancedMesh(new T.SphereGeometry(BALL_R, 18, 11), photo.chrome('tray', steel, { MANY: 1, TONED: 1 }), MOST_TRAY);
  lying.name = 'DECK.balls';
  lying.count = 0;
  lying.frustumCulled = false;
  const tone = new Float32Array(MOST_TRAY * 3).fill(1);
  lying.instanceColor = new T.InstancedBufferAttribute(tone, 3);
  for (let i = 0; i < MOST_TRAY; i++) lying.setMatrixAt(i, mat.identity());
  scene.add(behind(lying));
  const spots = lying.instanceMatrix.array;
  const placeTrays = (trays: TrayBalls) => {
    lying.count = trays.n;
    for (let i = 0; i < trays.n; i++) {
      spots[i * 16 + 12] = trays.x[i];
      spots[i * 16 + 13] = trays.y[i];
      spots[i * 16 + 14] = trays.z[i];
      // less light gets to the back, under what stands over it
      const near = Math.min(1, (trays.z[i] - F.face) / 85);
      const to = (0.75 + 0.35 * near) / (1 + 0.15 * trays.over[i]);
      const t = tone[i * 3] + (to - tone[i * 3]) * 0.2;
      tone[i * 3] = tone[i * 3 + 1] = tone[i * 3 + 2] = t;
    }
    lying.instanceMatrix.needsUpdate = lying.instanceColor!.needsUpdate = true;
  };
  const key = (name: string) => {
    const k = place(name, true);
    const paint = k.children.map((m) => (m as T.Mesh<T.BufferGeometry, T.RawShaderMaterial>).material.uniforms.shine?.value as T.Color | undefined);
    const lamp = { set emissiveIntensity(on: number) { for (const c of paint) c?.setRGB(0.12, 0.55, 1).multiplyScalar(1.4 * on); } };
    return { key: k, rest: k.position.clone(), lamp };
  };
  const [button, grip, stop, purge, slide, lid] = [place('DECK.button'), place('HANDLE'), place('HANDLE.stop'), place('DECK.purge', true), place('DECK.slide', true), place('DECK.lid', true)];
  const [a, b] = slopes(1);
  const deck = {
    button, grip, stop, purge, slide, lid, lend: key('DECK.lend'), back: key('DECK.back'), card: figures(scene), glow: { value: 1 }, balls: lying, place: placeTrays,
    buttonRest: 0, stopRest: 0, purgeRest: purge.position.y, slideRest: slide.position.x, lidRest: lid.position.x, keyWay: new T.Vector3(-a, -b, 1).normalize(),
  };

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // the LEDs in the frame: as bright as the white they were photographed with, so how bright each lamp is stays with who builds it
  const c0 = new T.Color(0.22, 0.92, 2.5), green = new T.Color(0.06, 1.35, 0.5), warm = new T.Color(1, 1, 1);
  let lit = -1;
  const dim = new T.Color();
  /** `on`: what the display's warnings do to the lamps: a colour they take on, how far, and how dark they are held */
  const tick = (t: number, on = REST) => {
    const busy = on.much > 0.01 || on.dark > 0.01;
    const step = busy ? Math.floor(t / 16) : calm.matches ? 0 : Math.floor(t / 50);
    if (step !== lit) {
      lit = step;
      const at = busy ? t / 1000 : step * 0.05;
      const breath = 0.94 + 0.13 * Math.sin(at * 2.4);
      photo.ice((i, c) => {
        if (white) return c.setRGB(1, 1, 1);
        const u = (i + 0.5) / 8;
        const wave = 0.5 + 0.5 * Math.sin(u * 11 - at * 0.5);
        c.copy(c0).lerp(green, 0.85 * wave ** 5).multiplyScalar(breath * (0.8 + 0.25 * Math.sin(u * 37 - at * 2.6)));
        // a warning runs up both sides to the title
        const side = Math.abs(u - 0.5) * 2, run = 0.65 + 0.35 * Math.sin(side * 5 + at * 21);
        // an LED shows one colour or the other: halfway between them would be grey
        return c.multiplyScalar(1 - 0.94 * on.dark).lerp(dim.copy(on.hue).multiplyScalar(3.1 * run * on.much ** 0.6), Math.min(1, on.much * 4));
      });
      for (const name of ['crystal', 'board'] as const) photo.light(name, dim.setScalar((1 - 0.8 * on.dark) * (1 - 0.6 * on.much)).add(new T.Color().copy(on.hue).multiplyScalar(1.1 * on.much)));
      photo.light('lens', warm.setScalar(deck.glow.value));
    }
    photo.reflect(t);
  };
  tick(0);

  const prepare = async (say: (share: number, drawing: boolean) => void) => {
    const sets = [balls, shades, lying];
    for (const o of sets) (o.setMatrixAt(0, new T.Matrix4().makeScale(0, 0, 0)), (o.count = 1));
    const still = { what: photo.still.scene, camera, target: photo.still.kept };
    shaders.ask(still);
    shaders.ask({ what: scene, camera, scene });
    await shaders.built((x) => say(0.7 * x, false));
    lcd.draw(renderer, performance.now(), 0);
    await lcd.first(shaders, (x) => say(0.7 + 0.05 * x, true));
    await shaders.draw(still, (x) => say(0.75 + 0.05 * x, true));
    await shaders.draw({ what: scene, camera }, (x) => say(0.8 + 0.2 * x, true));
    renderer.render(scene, camera);
    for (const o of sets) o.count = 0;
    photo.ahead = true;
    say(1, true);
  };
  return { lender: panelOf(scene, photo), renderer, scene, camera, control, aim, resize, setView, setDensity, tick, prepare, field, deck, photo };
}
export type PachiCabinet = Awaited<ReturnType<typeof buildPhotoCabinet>>;

function blank() {
  const t = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.colorSpace = T.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** the lending unit stands photographed in the hall; only what its panel tells is the game's */
function panelOf(scene: T.Scene, photo: Photo) {
  const look = HALL_LOOKS.p1;
  const live = liveLender(look);
  live.group.position.set(UNIT.x, UNIT.y, UNIT.z);
  for (const o of [...live.group.children]) {
    const map = o instanceof T.Mesh && (o.material as T.MeshBasicMaterial).map;
    // the picture and the line of text that runs over it; the rest is in the photograph
    if (!(o instanceof T.Mesh) || !map || !(o.geometry instanceof T.PlaneGeometry)) {
      if (o.name !== 'LENDER.slot' && !live.keys.some((k) => k.obj === o)) o.visible = false;
      continue;
    }
    const own = { picture: { value: map }, power: { value: 1 }, part: { value: new T.Vector4(0, 0, 1, 1) } };
    const m = photo.paint.screen(own);
    o.onBeforeRender = () => own.part.value.set(map.offset.x, map.offset.y, map.repeat.x, map.repeat.y);
    o.material = Object.assign(m, { color: new T.Color() });
    o.translateZ(0.5);
    o.renderOrder = 5;
  }
  scene.add(live.group);
  return live;
}

/** what is left on the card, in hundreds of yen: three red figures shining through smoked resin */
function figures(scene: T.Scene) {
  const { x, y, w, h } = CARD, K = 12;
  const c = Object.assign(document.createElement('canvas'), { width: w * K, height: h * K });
  const g = c.getContext('2d')!;
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const [a, b] = slopes(1);
  const face = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, toneMapped: false, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  const p = scene.getObjectByName('DECK.back')?.position;
  // in the plane of the keys, whose tops stand 4.5 mm over it
  const z = p ? p.z - 4.5 + a * (x - p.x) + b * (y - p.y) : F.face + 60;
  face.name = 'DECK.card';
  face.position.set(x, y, z - 1.6);
  face.matrixAutoUpdate = false;
  face.matrix.makeBasis(new T.Vector3(1, 0, a), new T.Vector3(0, 1, b), new T.Vector3(-a, -b, 1)).setPosition(face.position);
  face.renderOrder = 4;
  scene.add(face);
  let shown: number | null | undefined;
  const show = (yen: number | null) => {
    if (yen === shown) return;
    shown = yen;
    g.setTransform(K, 0, 0, K, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    if (yen !== null) segWindow(g, 8.2, 3.8, 12.4, 3, String(Math.floor(yen / 100)), '#ff3a22');
    map.needsUpdate = true;
    face.visible = yen !== null;
  };
  show(null);
  return { show };
}
