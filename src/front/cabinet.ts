import { breathe } from './boot.ts';
import { CabinetLights } from './cabinet-lights.ts';
import { ViewControl } from './view-control.ts';
import * as THREE from 'three';
import { LOWER_W, makeCrownDoor, SIGN_W } from './door-crown.ts';
import { makeCrystalDoor, medallessDeck, PLATE_W, RUBY_LOWER_W } from './door-crystal.ts';
import { casting, rounded } from './door.ts';
import { makeShrineDoor, SHRINE_LOWER_W } from './door-shrine.ts';
import { Notices } from './notices.ts';
import { legend } from './fittings.ts';
import { CONTROL_LOOKS, doorLock, leverArm, leverSeat, medalEntry, PIVOT, pushButton, returnButton } from './controls.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SURROUNDINGS } from './graphics.ts';
import { type Hall, HALL_LOOKS, installHall, noHall, slotSite } from './hall.ts';
import { hall, glazing, laminate, stopBank, palmRest, grilleFinish, switchPlate } from './finishes.ts';
import { board, cover, flakePaint, gilt, glossBlack, grainBlack, plating } from './materials.ts';
import { type PayTable, plate, swallowPath } from './art.ts';
import type { Chassis } from './chassis.ts';
import { FoxMask } from './fox-mask.ts';
import { Occlusion } from './occlusion.ts';
import { Shaders } from './shaders.ts';
import type { Skin } from './skin.ts';
import { REEL_FRAG, REEL_VERT, reelGeometry, roundedRect, SegmentDisplay } from './scene.ts';

/**
 * Whole cabinet, in millimetres. Generic layout following common features of real normal machines
 * (four printed panels, silver/gunmetal frame with LED lens strips, sloped deck, tray). Not a copy of any cabinet.
 */
/** how much machine #1's unlit lamp covers the print behind it */
const LAMP_OFF = 0.1;
const FULL_WIDTH = 500; // framing width including margins

export type View = 'focus' | 'aim' | 'full' | 'counter';

export interface Cabinet {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  reels: THREE.Mesh[];
  reelUniforms: { rowLight: THREE.Vector3; exposure: { value: number }; backlight: { value: number } }[];
  lamp: THREE.MeshStandardMaterial;
  stopButtons: THREE.Group[];
  stopLeds: THREE.MeshStandardMaterial[];
  betButton: THREE.Group;
  /** 精算 (1・3号機) */
  cashButton: THREE.Group | null;
  betLed: THREE.MeshStandardMaterial;
  lever: THREE.Group;
  leverHit: THREE.Mesh;
  credit: SegmentDisplay;
  payout: SegmentDisplay;
  games: SegmentDisplay;
  lamps: Record<string, THREE.MeshBasicMaterial>;
  control: ViewControl;
  aim: () => void;
  /** most canvas pixels per CSS pixel (the screen's own density is never exceeded) */
  setDensity: (limit: number) => void;
  resize: () => void;
  setView: (v: View) => void;
  /** override a view's framing: [width, height, centre y] in mm (used by the data counter) */
  setFrame: (v: View, frame: number[]) => void;
  /** px at each edge the view should keep clear (controls float there); negative lets it run past that edge */
  setInsets: (top: number, right: number, bottom: number, left: number) => void;
  setTheme: (i: number) => Promise<void>;
  /** LCD screen (lcd layout only): draw on `canvas`, then call `update()`; or show another texture */
  lcd: { canvas: HTMLCanvasElement; /** of `canvas` */ texture: THREE.Texture; update: () => void; setTexture: (t: THREE.Texture) => void; inView: () => boolean } | null;
  /** the two halves of the fox mask beside the LCD (machine #3) */
  mask: FoxMask | null;
  /** the windows beside the reels that repeat an announcement (machine #3) */
  notices: Notices | null;
  chassis: Chassis;
  lights: CabinetLights;
  /** the hall around the machine */
  room: Hall;
  shaders: Shaders;
  /** start on the shaders of `part`, or of the whole cabinet */
  ask: (part?: THREE.Object3D) => void;
  /** draw the cabinet and the hall for the first time, a few parts at a time */
  warm: (tell: (share: number) => void) => Promise<void>;
  /** draw the whole scene once, also what the camera doesn't see, so that nothing is built during play */
  prepare: () => Promise<void>;
  tick: (t: number) => void;
}

function panelMat(foil: boolean, table = false) {
  const tex = new THREE.CanvasTexture(document.createElement('canvas'));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = laminate(tex, foil);
  cover(mat, table);
  return { tex, mat };
}

/** The picture plane of machine #2: one sheet with the three reel windows cut out of it. */
function windowedScreen(w: number, h: number, cy: number, ch: Chassis) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2).lineTo(-w / 2, h / 2).closePath();
  for (const i of [-1, 0, 1]) {
    const hole = new THREE.Path();
    roundedRect(hole, i * ch.pitch - ch.windowW / 2, -cy - ch.windowH / 2, ch.windowW, ch.windowH, 3);
    shape.holes.push(hole);
  }
  const geo = new THREE.ShapeGeometry(shape);
  const { position, uv } = geo.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / w + 0.5, position.getY(i) / h + 0.5);
  return geo;
}

function setCanvas(tex: THREE.CanvasTexture, c: HTMLCanvasElement) {
  tex.image = c;
  tex.needsUpdate = true;
}

// Batch fixed siblings only. Never bake the transforms of switches, hit
// volumes or optical elements into the cabinet. Keep the parent's culling area.
function batchFixed(parent: THREE.Object3D, names: string[]) {
  const groups = new Map<THREE.Material, THREE.Mesh[]>();
  for (const part of parent.children) {
    if (!(part instanceof THREE.Mesh) || !names.includes(part.name)) continue;
    const group = groups.get(part.material) ?? [];
    group.push(part);
    groups.set(part.material, group);
  }
  for (const [material, parts] of groups) {
    if (parts.length < 2) continue;
    const geometries = parts.map(part => {
      part.updateMatrix();
      const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
      return g.applyMatrix4(part.matrix);
    });
    const geometry = mergeGeometries(geometries);
    if (!geometry) continue;
    const merged = new THREE.Mesh(geometry, material);
    merged.name = parts.map(part => part.name).join('+');
    parent.remove(...parts);
    parent.add(merged);
  }
}

export async function buildCabinet(canvas: HTMLCanvasElement, tapes: HTMLCanvasElement[], symbols: number, pays: PayTable, skin: Skin, theme = 0): Promise<Cabinet> {
  /** machine #2: a medalless machine whose screen surrounds the reels (door-crystal.ts) */
  const isLcd = skin.layout === 'lcd';
  const ch = skin.chassis;
  const Y = ch.panels;
  /** width of the three windows together */
  const windowsW = 2 * ch.pitch + ch.windowW;
  /** machine #1's front: a lit crown and a small sign that stand out above the reels */
  const crown = skin.layout === 'crown';
  const topW = crown ? SIGN_W : isLcd ? PLATE_W : ch.panelW;
  const lowerW = crown ? LOWER_W : isLcd ? RUBY_LOWER_W : SHRINE_LOWER_W;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // reading the driver's messages makes the page wait for it at every shader
  renderer.debug.checkShaderErrors = !import.meta.env.PROD;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  scene.environment = hall(renderer, HALL_LOOKS[skin.id]);
  await breathe();
  const camera = new THREE.PerspectiveCamera(28, 1, 10, 8000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  // diffuse fill from the hall's ceiling: lights painted faces, leaves mirrors to the room's image
  scene.add(new THREE.HemisphereLight('#fff4e6', '#2a2430', 1.2));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-520, 380, 420);
  scene.add(key);

  // metal-flake paint under a clear coat: lit mostly by diffusion, so a face turned to the player is not a
  // mirror of the player (decision 0023). The themes' metalness is that of the flakes.
  const frameMat = flakePaint();
  // a theme at metalness 1 is plating, not paint: it stays a mirror
  const paint = (metalness: number) => (metalness >= 1 ? 1 : metalness * 0.3);
  const chrome = plating();
  const black = grainBlack();
  const gloss = glossBlack();

  // Original design dimensions in mm. Keep the drum cavity clear to z = -256.
  // grey moulded resin: the same grain, shallower, with a little metal in the paint
  const graphite = grainBlack('#3b3d44', 0.045, { metalness: 0.15, roughness: 0.46 });
  const block = (id: string, mat: THREE.Material, w: number, h: number, d: number,
    x: number, y: number, z: number, radius = 2, parent: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, radius), mat);
    mesh.name = id;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const brass = gilt();
  // --- reels
  const R = ch.reelRadius;
  const axisZ = -R - 6;
  const reels: THREE.Mesh[] = [];
  const reelUniforms: Cabinet['reelUniforms'] = [];
  const keyView = new THREE.Vector3(0.1, 0.55, 0.85).normalize();
  tapes.forEach((tape, i) => {
    const tex = new THREE.CanvasTexture(tape);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const rowLight = new THREE.Vector3(1, 1, 1);
    const exposure = { value: 0 };
    const backlight = { value: 0.8 };
    const mat = new THREE.ShaderMaterial({
      vertexShader: REEL_VERT,
      fragmentShader: REEL_FRAG,
      uniforms: { map: { value: tex }, rowLight: { value: rowLight }, exposure, backlight, keyDir: { value: keyView }, ambient: { value: 0.35 }, rowAngle: { value: (Math.PI * 2) / symbols }, lampSlope: { value: new THREE.Vector4(1.73, 7.63, 0.3, 0) }, returns: { value: new THREE.Vector2(0.41, 0.42) }, axisY: { value: 0 }, axisZ: { value: axisZ } },
    });
    const mesh = new THREE.Mesh(reelGeometry(R, ch.tapeWidth, symbols), mat);
    mesh.position.set((i - 1) * ch.pitch, 0, axisZ);
    scene.add(mesh);
    reels.push(mesh);
    reelUniforms.push({ rowLight, exposure, backlight });
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(windowsW + 68, 240, ch.backing[1]), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  box.position.set(0, 0, ch.backing[0]);
  scene.add(box);

  // --- printed panels
  const foil = skin.id === 'm1' || skin.id === 'm2';
  const panels = { top: panelMat(foil && !isLcd, !!skin.mask || crown), pay: panelMat(foil, true), reel: panelMat(foil, crown), lower: panelMat(foil && !isLcd) };
  const plane = (y: number[], m: THREE.Material, z = 0, w = ch.panelW) => {
    const h = y[1] - y[0];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    mesh.position.set(0, (y[0] + y[1]) / 2, z);
    scene.add(mesh);
    return mesh;
  };
  if (!Y.pay) plane(Y.top, panels.top.mat, ch.topZ, topW);
  else {
    plane(Y.top, panels.top.mat, ch.topZ);
    plane(Y.pay, panels.pay.mat, -2);
  }
  const frustum = new THREE.Frustum();
  const projection = new THREE.Matrix4();
  const sees = (mesh: THREE.Mesh) =>
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsObject(mesh);
  // LCD: an unlit screen drawn by the caller
  let lcd: Cabinet['lcd'] = null;
  let mask: FoxMask | null = null;
  if (ch.lcd) {
    const rect = ch.lcd;
    const w = rect.x1 - rect.x0;
    const h = rect.y1 - rect.y0;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = Math.round((640 * h) / w);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const screen = new THREE.Mesh(isLcd ? windowedScreen(w, h, (rect.y0 + rect.y1) / 2, ch) : new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.position.set((rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2, 6);
    scene.add(screen);
    // Stepped reveal around the existing artwork. Keep the active pixels clear.
    const bezel = new THREE.Shape();
    roundedRect(bezel, -w / 2 - 7, -h / 2 - 7, w + 14, h + 14, 6);
    const opening = new THREE.Path();
    roundedRect(opening, -w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 2);
    bezel.holes.push(opening);
    const surround = new THREE.Mesh(rounded(new THREE.ExtrudeGeometry(bezel, {
      depth: 10, bevelSize: 1, bevelThickness: 1, bevelSegments: 2,
    })), [graphite, frameMat]);
    surround.name = 'LCD.bezel';
    for (const side of [-1, 1]) {
      block('LCD.foilV.' + side, brass, 1.8, h + 9, 2, side * (w / 2 + 5), screen.position.y, 9);
      block('LCD.foilH.' + side, brass, w + 11, 1.8, 2, 0, screen.position.y + side * (h / 2 + 5), 9);
    }
    surround.position.copy(screen.position).setZ(-1);
    scene.add(surround);
    screen.name = 'LCD.screen';
    const lcdGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      glazing(1.49),
    );
    lcdGlass.position.copy(screen.position).setZ(7);
    lcdGlass.name = 'LCD.glass';
    lcdGlass.material.depthWrite = false;
    scene.add(lcdGlass);
    const screenMat = screen.material;
    lcd = { canvas: c, texture: tex, update: () => (tex.needsUpdate = true), setTexture: (t) => ((screenMat.map = t), (screenMat.needsUpdate = true)), inView: () => sees(screen) };
    if (skin.mask) {
      mask = new FoxMask(rect, tex);
      scene.add(mask.group);
    }
  }
  const lowerH = Y.lower[1] - Y.lower[0], lowerY = (Y.lower[0] + Y.lower[1]) / 2;
  block('PRINT.lowerBack', black, lowerW + 12, lowerH + 15, 19, 0, lowerY + 4, 11, 4);
  plane(Y.lower, panels.lower.mat, 21, lowerW);
  if (!isLcd) for (const side of [-1,1]) {
    block('PRINT.side', chrome, 6, lowerH + 5, 10, side * (lowerW / 2 + 1), lowerY + 1, 21);
  }
  const surround = new THREE.Shape();
  roundedRect(surround,-windowsW/2-5,-ch.windowH/2-5,windowsW+10,ch.windowH+10,9);
  const aperture = new THREE.Path();
  roundedRect(aperture,-windowsW/2-2,-ch.windowH/2-2,windowsW+4,ch.windowH+4,7);
  surround.holes.push(aperture);
  const rim = casting(surround,2,0.5,brass);
  rim.name = 'WINDOW.surround';
  rim.position.z = 2;
  // the screen of machine #2 draws its own frame around the reels
  if (!isLcd) scene.add(rim);
  // reel panel with window holes; ExtrudeGeometry UVs are in mm, so remap the texture
  {
    const [y0, y1] = Y.reel;
    const shape = new THREE.Shape();
    roundedRect(shape, -ch.panelW / 2, y0, ch.panelW, y1 - y0, 4);
    for (let i = 0; i < 3; i++) {
      const hole = new THREE.Path();
      roundedRect(hole, (i - 1) * ch.pitch - ch.windowW / 2, -ch.windowH / 2, ch.windowW, ch.windowH, 6);
      shape.holes.push(hole);
      // Dark inner return between the print and the rotating drum.
      const reveal = new THREE.Shape();
      const x = (i - 1) * ch.pitch;
      roundedRect(reveal, x - ch.windowW / 2 - 2, -ch.windowH / 2 - 2, ch.windowW + 4, ch.windowH + 4, 8);
      reveal.holes.push(hole);
      const liner = new THREE.Mesh(new THREE.ExtrudeGeometry(reveal, { depth: isLcd ? 10.5 : 4, bevelEnabled: false }), black);
      liner.name = 'WINDOW.liner.' + i;
      liner.position.z = -5;
      scene.add(liner);
    }
    const t = panels.reel.tex;
    t.repeat.set(1 / ch.panelW, 1 / (y1 - y0));
    t.offset.set(0.5, -y0 / (y1 - y0));
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false }), [panels.reel.mat, black]);
    m.position.z = -1;
    if (!isLcd) scene.add(m);
  }
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(windowsW + 12, ch.windowH + 12),
    glazing(1.52),
  );
  glass.material.depthWrite = false;
  glass.position.set(0, 0, 9);
  if (!isLcd) scene.add(glass);

  const lens = new THREE.MeshPhysicalMaterial({ ior: 1.58, roughness: 0.09, clearcoat: 0.65, transparent: true,
    opacity: 0.21, color: '#8593b0', depthWrite: false });
  const finish = { chrome, graphite, black, brass, frame: frameMat, lens, gloss, board: board() };
  const crownDoor = crown ? makeCrownDoor(scene, finish, ch) : null;
  const crystalDoor = isLcd ? makeCrystalDoor(scene, finish, ch) : null;
  const shrineDoor = skin.layout === 'shrine' ? makeShrineDoor(scene, finish, ch) : null;
  const illuminate = crownDoor?.update ?? crystalDoor?.update ?? shrineDoor!.update;
  let gemColor = new THREE.Color();
  const mtx = new THREE.Matrix4();
  // --- lamp: swallow
  const lampMat = new THREE.MeshPhysicalMaterial({ color: '#2a1a08', emissive: new THREE.Color('#ffb000'), emissiveIntensity: 0, metalness: 0.1, roughness: 0.25, transparent: true, opacity: 0.95 });
  const sw = new THREE.Shape();
  swallowPath(sw);
  // machine #1's lamp sinks into the print until it is lit
  if (crown) Object.assign(lampMat, { opacity: LAMP_OFF, roughness: 0.6 }).color.set('#060c38');
  if (crown) lampMat.emissive.set('#d86a00');
  const lampEdge = lampMat.clone();
  lampEdge.emissive.set('#a02800');
  const lamp = new THREE.Mesh(new THREE.ExtrudeGeometry(sw, { depth: 0.18, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 3 }), [lampMat, crown ? lampEdge : brass]);
  lamp.scale.set(ch.lamp[2], ch.lamp[2], crown ? 8 : 26);
  lamp.position.set(ch.lamp[0], ch.lamp[1], crown ? 2 : 6);
  lamp.rotation.z = 0.15;
  lamp.visible = !!skin.lamp;
  scene.add(lamp);
  let halo: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  if (crown) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const fall = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    for (const [at, a] of [[0, 1], [0.3, 0.5], [0.62, 0.14], [1, 0]]) fall.addColorStop(at, `rgba(255,178,40,${a})`);
    g.fillStyle = fall;
    g.fillRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    halo = new THREE.Mesh(new THREE.PlaneGeometry(178, 104), new THREE.MeshBasicMaterial({
      map, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    halo.name = 'LAMP.halo';
    halo.position.set(ch.lamp[0], ch.lamp[1] - 4, 10);
    scene.add(halo);
  }
  const notices = ch.notices && skin.notice ? new Notices(scene, ch.notices, skin.notice) : null;

  // --- status lamps left of the windows; machine #2 has them and its displays on the console top
  const panelSide = isLcd ? new THREE.Group() : scene;
  const lamps: Record<string, THREE.MeshBasicMaterial> = {};
  for (const [name, [x, y, w, h]] of Object.entries(ch.status)) {
    const tex = new THREE.CanvasTexture((skin.plate ?? plate)(name));
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: tex, color: skin.plate ? '#a0a2ac' : '#333333', toneMapped: false, transparent: !!skin.plate });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    mesh.position.set(x, y, isLcd ? 5.4 : 6);
    panelSide.add(mesh);
    lamps[name] = m;
  }

  // --- 7-segment displays
  const credit = new SegmentDisplay(2);
  const payout = new SegmentDisplay(2);
  const games = new SegmentDisplay(4, '#ffb000');
  const { y: dy, scale: ds, x: dx, plate: [plateX, plateW] } = ch.displays;
  if (isLcd) block('DISPLAY.mask', black, plateW, 40, 4, plateX, 0, 3, 1.5, panelSide);
  else {
    block('DISPLAY.trim', brass, plateW, 45 * ds, 4, plateX, dy, 4);
    block('DISPLAY.mask', black, plateW - 4, 41 * ds, 4, plateX, dy, 6);
  }
  const disp = (d: SegmentDisplay, x: number, w: number, label: string) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 21 * ds), new THREE.MeshBasicMaterial({ map: d.texture, toneMapped: false }));
    m.position.set(x, dy - 5 * ds, isLcd ? 5.4 : 8.2);
    const name = crown ? legend(label, w + 8, 6, '#ffe39a', '1em Soar') : legend(label, w, 6);
    name.position.set(x, dy + 11 * ds, isLcd ? 5.5 : 8.3);
    panelSide.add(m, name);
    return m;
  };
  // on machine #2 the credit sits beside its count button, on the console top
  const displays = [
    ...(isLcd ? [] : [disp(credit, dx[0], 30, 'CREDIT')]),
    disp(payout, dx[1], isLcd ? 20 : 30, 'PAYOUT'),
    disp(games, dx[2], isLcd ? 36 : 50, 'GAME'),
  ];
  const smoke = lens.clone();
  smoke.opacity = 0.09;
  smoke.color.set('#211b23');
  if (!isLcd) block('DISPLAY.lens', smoke, plateW - 6, 39 * ds, 1, plateX, dy, 9);
  if (!isLcd) for (const [i, y] of ch.trims.entries()) {
    block('PRINT.trim.' + i, frameMat, lowerW + 15, 7, 22, 0, y, 13, 3);
  }
  const [statusX, , statusW] = ch.status['1BET'];
  if (!skin.plate && !isLcd) block('STATUS.mask', black, statusW + 4, 102, 3, statusX, 8, 4);
  for (const sx of [-1, 1]) {
    block('WINDOW.baffle.' + sx, black, 7, ch.windowH + 9, 60, (sx * ch.pitch) / 2, 0, -31);
  }
  // Cast console section in the YZ plane. The top rises to the back glass,
  // the front lip supports the switch plate along its entire width.
  const section = new THREE.Shape();
  section.moveTo(0,-128.5);
  const look = CONTROL_LOOKS[skin.layout];
  const { lift, depth: k, arm, half, lock: lockX, stops } = ch.console;
  const brow = -128.5 - 14 * k;
  section.lineTo(-78*k,brow);
  section.quadraticCurveTo(-85*k,brow-1.5,-86*k,brow-5.5);
  section.lineTo(-93*k,-195);
  section.quadraticCurveTo(-94*k,-205,-80*k,-207);
  section.lineTo(0,-211);
  section.closePath();
  const consoleBody = casting(section,2*half+3,2,graphite);
  consoleBody.name = 'DECK.cast';
  consoleBody.rotation.y = Math.PI/2;
  consoleBody.position.set(-half-1.5, lift, 0);
  scene.add(consoleBody);
  const deck = new THREE.Group();
  deck.position.set(0,-173+lift,90*k);
  deck.rotation.x = -0.145;
  scene.add(deck);
  const fascia = (id:string, mat:THREE.Material, width:number, height:number, z:number, r:number) => {
    // the edge rounds over 4 mm of the face (measured R 3-6 mm) and 1.4 mm of depth; outline and depth unchanged
    const round = 4, inset = round - 1.4;
    const shape = new THREE.Shape();
    roundedRect(shape,-width/2+inset,-height/2+inset,width-2*inset,height-2*inset,Math.max(1,r-inset));
    const piece = new THREE.Mesh(rounded(new THREE.ExtrudeGeometry(shape, {
      depth: 2, bevelThickness: 1.4, bevelSize: round, bevelSegments: 8, curveSegments: 24,
    })), mat);
    piece.name = 'DECK.' + id;
    piece.position.z = z;
    deck.add(piece);
    return piece;
  };
  // A convex lower edge and swept ends surround a single smoked stop bank.
  const lacquer = glossBlack();
  fascia('rim',chrome,2*half+17,64,0,16);
  fascia('face',lacquer,2*half+12,59,2,14);
  const outline = new THREE.Shape();
  outline.moveTo(-109,19);
  outline.bezierCurveTo(-108,31,108,31,109,19);
  outline.bezierCurveTo(110,-3,98,-20,76,-23);
  outline.quadraticCurveTo(0,-31,-76,-23);
  outline.bezierCurveTo(-98,-20,-110,-3,-109,19);
  const stopPower = new THREE.Vector3();
  /** light the caps of machine #2 throw on the plate: it follows their colour */
  const stopTint = isLcd ? [0, 1, 2].map(() => new THREE.Color()) : undefined;
  const bank = casting(outline,3,1.4,stopBank(stopPower, stops, stopTint));
  bank.position.z = 5;
  bank.name = 'DECK.stopBank';
  deck.add(bank);
  if (look.bead) {
    const bead = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline.getSpacedPoints(160).map((p) => new THREE.Vector3(p.x * 1.018, p.y * 1.05 , 0)), true), 200, 1, 6, true), finish[look.bead]);
    bead.position.z = 8.4;
    bead.name = 'DECK.bead';
    deck.add(bead);
  }
  const lever = new THREE.Group();
  const deckMat = switchPlate(lever, arm + PIVOT, lockX);
  for (const sign of [-1,1]) {
    const wing = new THREE.Shape();
    wing.moveTo(99*sign,-26);
    wing.quadraticCurveTo(159*sign,-26,half*sign,-12);
    wing.lineTo(half*sign,14);
    wing.quadraticCurveTo((half-3)*sign,23,(half-18)*sign,24);
    wing.lineTo(114*sign,24);
    wing.quadraticCurveTo(128*sign,-5,99*sign,-26);
    const cheek = casting(wing,2,1.5,deckMat);
    cheek.name = 'DECK.wing';
    cheek.position.z = 5;
    deck.add(cheek);
  }
  const shelf = new THREE.Group();
  shelf.rotation.x = -Math.PI/2 + Math.atan(14/78);
  shelf.position.set(0,-133+lift+(1-k)*6,k===1 ? 39 : 25);
  scene.add(shelf);
  if (isLcd) shelf.add(panelSide);
  const top = new THREE.Shape();
  const [palmBack, palmSide, palmTurn, palmFront, palmLip] = k === 1 ? [38,-14,-36,-40,-57] : [24,-12,-27,-29,-37];
  top.moveTo(-193,palmBack);
  top.lineTo(-193,palmSide);
  top.quadraticCurveTo(-190,palmTurn,-146,palmFront);
  top.quadraticCurveTo(0,palmLip,146,palmFront);
  top.quadraticCurveTo(190,palmTurn,193,palmSide);
  top.lineTo(193,palmBack);
  top.closePath();
  const feet: [number, number, number, number, number][] = [[-92, -7, 0, 0, 28]];
  if (isLcd) feet.push([117, -6, 43, 14, 5], [4, -5, 34, 4, 9]);
  else {
    feet.push([-150, -7, 0, 0, 12.1], [134, -4, 17, 3, 16]);
  }
  for (const [mat,z,r] of [[chrome,-4,3],[palmRest(lacquer, feet, isLcd ? [] : displays, isLcd ? undefined : { map: panels.reel.tex, rect: new THREE.Vector4(0, (Y.reel[0] + Y.reel[1]) / 2, ch.panelW, Y.reel[1] - Y.reel[0]) }),-1,1.2]] as const) {
    const plate = casting(top,2,r,mat);
    plate.position.z = z;
    plate.name = 'DECK.palm';
    shelf.add(plate);
  }
  const metals = { chrome, graphite, black, lacquer };
  const stopButtons: THREE.Group[] = [];
  const stopLeds: THREE.MeshStandardMaterial[] = [];
  [-stops, 0, stops].forEach((x, i) => {
    // machine #2's caps are milky: their LEDs change colour
    const { g, ledMat } = isLcd ? pushButton(14.8, '#2a2228', '#ff1e2e', metals, look.rim) : pushButton(14.8, '#a00018', '#ff1e2e', metals, look.rim);
    g.name = 'INPUT.stop.' + i;
    g.position.set(x, 0, 9);
    deck.add(g);
    stopButtons.push(g);
    stopLeds.push(ledMat);
  });
  // MAX BET as on most machines measured: red translucent resin in a black collar, "MAX" over "BET" in bold italic
  const bet = pushButton(19, '#a3161c', '#ff2418', metals, 'collar');
  bet.g.position.set(-92, -7, 1);
  shelf.add(bet.g);
  for (const [word, y] of [['MAX', 4.6], ['BET', -4.6]] as const) {
    const label = legend(word, 28, 9, '#1c0306', 'italic 900 1em Gauge, PanelUI, sans-serif');
    label.position.set(0, y, 2.4);
    bet.cap.add(label);
  }
  // 精算 (machines with a tray): returns the credit to the tray, left of MAX BET
  let cash: ReturnType<typeof pushButton> | null = null;
  if (!isLcd) {
    // small and round (15-20 mm on the machines measured)
    cash = pushButton(8.5, '#2c2e35', '#000000', metals, 'chrome', 2.4);
    cash.g.position.set(-150, -7, 1);
    cash.g.name = 'INPUT.cash';
    shelf.add(cash.g);
    const word = legend('精算', 14, 7, '#f4f0df', '900 1em PanelUI, sans-serif');
    word.position.z = 0.1;
    cash.cap.add(word);
  }
  if (look.entry) {
    const entry = medalEntry(look.entry, metals);
    entry.position.set(133, -5, 2.2);
    shelf.add(entry);
    const back = returnButton(metals);
    back.position.set(148, 0, 8.2);
    deck.add(back);
  } else medallessDeck(shelf, finish, lacquer, credit.texture);
  const lock = doorLock(metals);
  lock.position.set(lockX, 0, 8.4);
  deck.add(lock);
  const socket = leverSeat(metals, lever, 16 - PIVOT - 8.4);
  socket.position.set(-143, 0, 8.4);
  deck.add(socket);
  lever.position.set(-143, 0, 16 - PIVOT);
  deck.add(lever);
  lever.add(...leverArm(arm + PIVOT, metals));
  const leverHit = new THREE.Mesh(new THREE.SphereGeometry(30, 8, 8), new THREE.MeshBasicMaterial({ visible: false }));
  leverHit.position.set(0, 0, arm + PIVOT - 4);
  lever.add(leverHit);

  // the tray of the medal machines; machine #2 has a plain base instead
  if (!isLcd) {
    // Lower pan, drainage grooves and return apron. Local Y=0 is the underside.
    const pan = new THREE.Group();
    pan.name = 'BASE.pan';
    pan.position.y = ch.bottom;
    scene.add(pan);
    const reach = 121;
    block('BASE.back',black,380,66,30,0,33,13,5,pan);
    block('BASE.sill',chrome,355,4,32,0,65,18,2,pan);
    const contour = (p: THREE.Shape, inset: number, reverse: boolean) => {
      const half = 201-inset, lip = reach-inset, sign = reverse ? -1 : 1;
      p.lineTo(-sign*half,-22);
      p.lineTo(-sign*half,-lip+33);
      p.quadraticCurveTo(-sign*half,-lip,-sign*146,-lip);
      p.quadraticCurveTo(0,-lip-10,sign*146,-lip);
      p.quadraticCurveTo(sign*half,-lip,sign*half,-lip+33);
      p.lineTo(sign*half,-22);
    };
    const height = 31;
    for (const [id,mat,y,d,inset] of [
      ['basin',black,2,9,0],['apron',crown ? gloss : frameMat,14,height-15,15],
      ['bead',chrome,height,2,15],['rim',gloss,height+3,4,15],
    ] as const) {
      const path = new THREE.Shape();
      path.moveTo(-201,-22);
      contour(path,0,false);
      if(inset) contour(path,inset,true);
      path.closePath();
      const part = casting(path,d,1.5,mat);
      part.name = 'BASE.' + id;
      part.rotation.x = -Math.PI/2;
      part.position.y = y;
      pan.add(part);
    }
    const ribs = new THREE.InstancedMesh(new RoundedBoxGeometry(3,3,reach-56,1,1),graphite,39);
    for(let i=0;i<ribs.count;i++) ribs.setMatrixAt(i,mtx.makeTranslation((i-19)*8,13,(reach+18)/2));
    pan.add(ribs);
    block('BASE.divider',black,6,24,78,-130,23,68,3,pan);
    block('BASE.pocket',black,49,6,66,-157,14,68,3,pan);
    {
      const flange = new THREE.Shape();
      roundedRect(flange,-49,-15,98,30,5);
      const mouth = new THREE.Path();
      roundedRect(mouth,-44,-11,88,22,3);
      flange.holes.push(mouth);
      const outlet = casting(flange,11,0.85,chrome,4);
      outlet.name = 'BASE.spout';
      outlet.position.set(0,46,32);
      pan.add(outlet);
      block('BASE.outlet',new THREE.MeshBasicMaterial({color:0x050508}),90,24,1,0,46,32.6,0.4,pan);
      block('BASE.chute',graphite,85,2,17,0,36,41,0.8,pan).rotation.x = 0.16;
      block('BASE.hood',graphite,100,6,25,0,60,44,3,pan);
    }
    // Punch each vent through the face sheet. A common dark backing sits
    // behind both banks, so the reveal is visible even at oblique angles.
    const grille = new THREE.Shape();
    roundedRect(grille, -187, -30, 374, 60, 4);
    for (const side of [-1, 1]) {
      const angle = side * 0.3;
      for (let i = 0; i < 18; i++) {
        const slot = new THREE.Path();
        const x = side * (66 + i * 5.5);
        const points = [[-1.65,-11],[1.65,-11],[1.65,11],[-1.65,11]];
        slot.setFromPoints(points.map(([u,v]) => new THREE.Vector2(
          x + u*Math.cos(angle) - v*Math.sin(angle), 15 + u*Math.sin(angle) + v*Math.cos(angle),
        )));
        grille.holes.push(slot);
      }
    }
    const vents = casting(grille, 3, 0.35, grilleFinish(graphite), 3);
    vents.name = 'BASE.grille';
    vents.position.set(0,33,29);
    pan.add(vents);
    batchFixed(pan, ['BASE.back', 'BASE.divider', 'BASE.pocket', 'BASE.rim', 'BASE.basin',
      'BASE.sill', 'BASE.bead', 'BASE.spout', 'BASE.hood', 'BASE.chute']);
  }

  // Where the lower panel ends well above the pan, a speaker panel closes the door.
  const gap = Y.lower[0] - 10 - (ch.bottom + 66);
  if (gap > 20 && !isLcd) {
    const y = ch.bottom + 66 + gap / 2;
    block('KICK.panel', graphite, lowerW + 32, gap, 30, 0, y, 8, 4);
    block('KICK.sill', frameMat, lowerW + 16, 9, 12, 0, y + gap / 2 - 8, 22, 4);
    const holes = new THREE.InstancedMesh(new THREE.CircleGeometry(1.7, 10), new THREE.MeshBasicMaterial({ color: 0x0b0b0e }), 2 * 7 * 18);
    holes.name = 'KICK.speaker';
    for (let i = 0; i < holes.count; i++) {
      const col = Math.floor((i % 126) / 7), row = i % 7;
      holes.setMatrixAt(i, mtx.makeTranslation((i < 126 ? -1 : 1) * (64 + col * 6), y - 7 + (row - 3) * 6 + (col % 2 ? 3 : 0), 23.4));
    }
    scene.add(holes);
  }

  batchFixed(scene, ['WINDOW.liner.0', 'WINDOW.liner.1', 'WINDOW.liner.2', 'WINDOW.baffle.-1', 'WINDOW.baffle.1',
    'DISPLAY.mask', 'STATUS.mask', 'DISPLAY.trim', 'WINDOW.surround', 'PRINT.side', 'PRINT.separator',
    'PRINT.trim.0', 'PRINT.trim.1', 'LCD.foilV.-1', 'LCD.foilV.1', 'LCD.foilH.-1', 'LCD.foilH.1']);
  batchFixed(deck, ['DECK.wing']);

  // --- theme
  const setTheme = async (i: number) => {
    const t = skin.themes[i];
    frameMat.color.set(t.frame.color);
    frameMat.metalness = paint(t.frame.metalness);
    frameMat.roughness = t.frame.roughness;
    deckMat.color.set(t.deck.color).multiplyScalar(0.52);
    deckMat.metalness = paint(t.deck.metalness);
    deckMat.roughness = Math.max(0.32, t.deck.roughness);
    gemColor = new THREE.Color(t.gem);
    crownDoor?.resin.color.set(t.resin ?? t.gem);
    crystalDoor?.resin.color.set(t.resin ?? t.gem);
    shrineDoor?.resin.color.set(t.resin ?? t.gem);
    for (const pnl of Object.values(panels)) pnl.mat.emissiveIntensity = t.glow * 0.84;
    // the name plate leans back under the hall's lights: keep them off the gold
    if (isLcd) Object.assign(panels.top.mat, { specularIntensity: 0.2 });
    const art = await skin.panels(i, pays, {
      top: [topW, Y.top[1] - Y.top[0]],
      pay: Y.pay ? [ch.panelW, Y.pay[1] - Y.pay[0]] : [0, 0],
      reel: [ch.panelW, Y.reel[1] - Y.reel[0]],
      lower: [lowerW, Y.lower[1] - Y.lower[0]],
    });
    setCanvas(panels.top.tex, art.top);
    if (art.pay) setCanvas(panels.pay.tex, art.pay);
    setCanvas(panels.reel.tex, art.reel);
    setCanvas(panels.lower.tex, art.lower);
  };
  // its pictures may still be on their way: the rest is built meanwhile
  const themed = setTheme(theme);

  // --- camera
  let view: View = 'focus';
  // aim view: the three windows across the width, with room above for the navigation and the stops below
  const frames: Partial<Record<View, number[]>> = { aim: ch.aim };
  let insets = [0, 0, 0, 0];
  const control = new ViewControl();
  const aim = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    camera.aspect = w / h;
    const [targetW, targetH, cy] = control.tray ? [450, 250, ch.bottom + 48] : frames[view] ?? (view === 'focus' ? ch.focus : [FULL_WIDTH, ch.top - 24 - ch.bottom + 90, (ch.top - 24 + ch.bottom) / 2]);
    const vfov = (camera.fov * Math.PI) / 180;
    const [top, right, bottom, left] = insets;
    // fit the frame into the clear area, then slide the picture so that area is its centre
    const fitW = (targetW * w) / Math.max(1, w - left - right);
    const fitH = (targetH * h) / Math.max(1, h - top - bottom);
    const d = Math.max(fitW / 2 / (Math.tan(vfov / 2) * camera.aspect), fitH / 2 / Math.tan(vfov / 2));
    if (insets.some(Boolean)) camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
    else camera.clearViewOffset();
    control.aim(camera,cy,d,h,ch.bottom);
  };
  const resize = () => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    aim();
  };
  const setDensity = (limit: number) => {
    const ratio = Math.min(window.devicePixelRatio, limit);
    if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
  };
  const setInsets = (...px: [number, number, number, number]) => ((insets = px), aim());
  resize();
  const setView = (v: View) => {
    control.reset();
    view = v;
    resize();
  };

  await breathe();
  // Room light that never reaches the roots of parts, drawn once (occlusion.ts). The data counter is
  // built later by the caller and keeps its own shading.
  const occlusion = new Occlusion(-270, ch.bottom - 20, 540, ch.top - ch.bottom + 40);
  {
    scene.updateMatrixWorld();
    occlusion.bake(renderer, scene);
    const moving = new Set<THREE.Object3D>([...stopButtons, lever, bet.g]);
    occlusion.install(scene, (o) => {
      // light travels inside the crown's resin: nothing beside it darkens its roots
      if (o.name === 'CROWN.lens') return true;
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (moving.has(p)) return true;
      return false;
    });
  }
  await breathe();
  const shaders = new Shaders(renderer);
  const ask = (part: THREE.Object3D = scene) => {
    occlusion.skip(part);
    shaders.ask({ what: part, camera, scene });
  };
  ask();
  const site = slotSite(HALL_LOOKS[skin.id], ch);
  const room = SURROUNDINGS ? installHall(renderer, shaders, scene, HALL_LOOKS[skin.id], site) : noHall(scene, HALL_LOOKS[skin.id], site);
  ask(room.lender.group);
  const lights = new CabinetLights(crown);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const tick = (t: number) => {
    for (let i = 0; i < 3; i++) {
      stopPower.setComponent(i, stopLeds[i].emissiveIntensity);
      stopTint?.[i].copy(stopLeds[i].emissive).multiplyScalar(0.03);
    }
    lights.frame(t, gemColor, reelUniforms, calm.matches);
    illuminate(t, lights, calm.matches);
    notices?.tick(t);
    if (halo) {
      const on = lampMat.emissiveIntensity > 0;
      halo.material.opacity = on ? 0.6 : 0;
      lampMat.opacity = lampEdge.opacity = on ? 1 : LAMP_OFF;
      lampEdge.emissiveIntensity = on ? 1.6 : 0;
    }
  };
  const prepare = async () => {
    const culled: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.frustumCulled) return;
      culled.push(o);
      o.frustumCulled = false;
    });
    renderer.render(scene, camera);
    for (const o of culled) o.frustumCulled = true;
    await shaders.finished();
  };
  const warm = async (tell: (share: number) => void) => {
    await shaders.draw({ what: scene, camera }, (x) => tell(0.6 * x));
    if (room.view) await shaders.draw(room.view, (x) => tell(0.6 + 0.4 * x));
  };
  const setFrame = (v: View, frame: number[]) => ((frames[v] = frame), resize());
  await themed;
  return { scene, camera, renderer, reels, reelUniforms, lamp: lampMat, stopButtons, stopLeds, betButton: bet.g, cashButton: cash?.g ?? null, betLed: bet.ledMat, lever, leverHit, credit, payout, games, lamps, control, aim, setDensity, resize, setView, setFrame, setInsets, setTheme, lcd, mask, notices, chassis: ch, lights, room, shaders, ask, warm, prepare, tick };
}
