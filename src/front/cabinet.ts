import * as THREE from 'three';
import { moulding, turned, legend } from './fittings.ts';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { type PayTable, plate, swallowPath } from './art.ts';
import { LCD_RECT } from './art-m2.ts';
import type { Skin } from './skin.ts';
import { DIM, REEL_FRAG, REEL_VERT, reelGeometry, roundedRect, SegmentDisplay } from './scene.ts';

/**
 * Whole cabinet, in millimetres. Generic layout following common features of real normal machines
 * (four printed panels, silver/gunmetal frame with LED lens strips, sloped deck, tray). Not a copy of any cabinet.
 */
const PANEL_W = 340;
const FULL_WIDTH = 500; // framing width including margins
const Y = {
  top: [240, 400],
  pay: [112, 234],
  reel: [-125, 105],
  lower: [-338, -226],
  tray: [-410, -342],
};

export type View = 'focus' | 'full' | 'counter';

export interface Cabinet {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  reels: THREE.Mesh[];
  reelUniforms: { rowLight: THREE.Vector3; backlight: { value: number } }[];
  lamp: THREE.MeshStandardMaterial;
  stopButtons: THREE.Group[];
  stopLeds: THREE.MeshStandardMaterial[];
  betButton: THREE.Group;
  betLed: THREE.MeshStandardMaterial;
  lever: THREE.Group;
  leverHit: THREE.Mesh;
  credit: SegmentDisplay;
  payout: SegmentDisplay;
  games: SegmentDisplay;
  lamps: Record<string, THREE.MeshBasicMaterial>;
  resize: () => void;
  setView: (v: View) => void;
  /** override a view's framing: [width, height, centre y] in mm (used by the data counter) */
  setFrame: (v: View, frame: number[]) => void;
  setTheme: (i: number) => Promise<void>;
  /** LCD screen (lcd layout only): draw on `canvas`, then call `update()`; or show another texture */
  lcd: { canvas: HTMLCanvasElement; update: () => void; setTexture: (t: THREE.Texture) => void } | null;
  tick: (t: number) => void;
}

function panelMat() {
  const tex = new THREE.CanvasTexture(document.createElement('canvas'));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: tex, color: 0xbababa, envMapIntensity: 0.19, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.5, roughness: 0.22, metalness: 0 });
  return { tex, mat };
}

function setCanvas(tex: THREE.CanvasTexture, c: HTMLCanvasElement) {
  tex.image = c;
  tex.needsUpdate = true;
}

export async function buildCabinet(canvas: HTMLCanvasElement, tapes: HTMLCanvasElement[], pays: PayTable, skin: Skin): Promise<Cabinet> {
  const isLcd = skin.layout === 'lcd';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  // Dark surroundings with narrow ceiling strips reflected in the plating.
  const room = new RoomEnvironment();
  room.traverse(obj => {
    if (obj instanceof THREE.Mesh && obj.material.isMeshBasicMaterial && obj.position.z > 12) {
      obj.scale.set(1.4, 4.6, 0.1);
      obj.position.x = -8;
    }
    if (obj instanceof THREE.PointLight) obj.intensity *= 0.08;
    if (obj instanceof THREE.Mesh && obj.material.isMeshStandardMaterial) obj.material.color.set('#272934');
  });
  for (const y of [10, 11, 16]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(24, 0.36, 0.2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4.5, 5) }));
    strip.position.set(0, y, 11);
    room.add(strip);
  }
  scene.environment = pmrem.fromScene(room, 0.01).texture;
  room.dispose();
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(28, 1, 10, 8000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-520, 380, 420);
  scene.add(key);

  const frameMat = new THREE.MeshStandardMaterial({ color: '#ddd' });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#ccc', envMapIntensity: 0.35 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#dcdde2', metalness: 1, roughness: 0.14 });
  const black = new THREE.MeshStandardMaterial({ color: '#101116', metalness: 0, roughness: 0.35 });

  // Original design dimensions in mm. Keep the drum cavity clear to z = -256.
  const graphite = new THREE.MeshStandardMaterial({ color: '#363941', metalness: 0.45, roughness: 0.38 });
  const block = (id: string, mat: THREE.Material, w: number, h: number, d: number,
    x: number, y: number, z: number, radius = 2, parent: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, radius), mat);
    mesh.name = id;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  block('BODY.back', graphite, 448, 826, 18, 0, 6, -276, 6);
  for (const side of [-1, 1]) {
    block(`BODY.wall.${side}`, graphite, 16, 826, 258, side * 216, 6, -146, 5);
    block(`BODY.seam.${side}`, black, 22, 820, 12, side * 209, 6, -22);
    block(`BODY.hinge.${side}`, black, 3, 806, 8, side * 218, 6, -44);
  }
  for (const y of [410, -398]) block(`BODY.end.${y}`, graphite, 416, 18, 260, 0, y, -146);
  block('BODY.lower', black, 354, 160, 26, 0, -265, -9);

  const brass = new THREE.MeshStandardMaterial({
    color: '#fac575', metalness: 0.88, roughness: 0.22, emissive: '#48260c',
  });
  // --- reels
  const R = DIM.reelRadius;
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
    const backlight = { value: 0.8 };
    const mat = new THREE.ShaderMaterial({
      vertexShader: REEL_VERT,
      fragmentShader: REEL_FRAG,
      uniforms: { map: { value: tex }, rowLight: { value: rowLight }, backlight, keyDir: { value: keyView }, ambient: { value: 0.35 }, rowAngle: { value: (Math.PI * 2) / DIM.symbols }, axisY: { value: 0 }, axisZ: { value: axisZ } },
    });
    const mesh = new THREE.Mesh(reelGeometry(R, DIM.tapeWidth), mat);
    mesh.position.set((i - 1) * DIM.reelPitchX, 0, axisZ);
    scene.add(mesh);
    reels.push(mesh);
    reelUniforms.push({ rowLight, backlight });
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(300, 240, 10), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  box.position.set(0, 0, axisZ - R - 20);
  scene.add(box);

  // --- printed panels
  const panels = { top: panelMat(), pay: panelMat(), reel: panelMat(), lower: panelMat() };
  const plane = (y: number[], m: THREE.Material, z = 0) => {
    const h = y[1] - y[0];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, h), m);
    mesh.position.set(0, (y[0] + y[1]) / 2, z);
    scene.add(mesh);
    return mesh;
  };
  if (isLcd) plane([Y.pay[0], Y.top[1]], panels.top.mat, -2);
  else {
    plane(Y.top, panels.top.mat, -2);
    plane(Y.pay, panels.pay.mat, -2);
  }
  // LCD: an unlit screen drawn by the caller
  let lcd: Cabinet['lcd'] = null;
  if (isLcd) {
    const w = LCD_RECT.x1 - LCD_RECT.x0;
    const h = LCD_RECT.y1 - LCD_RECT.y0;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = Math.round((640 * h) / w);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.position.set((LCD_RECT.x0 + LCD_RECT.x1) / 2, (LCD_RECT.y0 + LCD_RECT.y1) / 2, 6);
    scene.add(screen);
    // Stepped reveal around the existing artwork. Keep the active pixels clear.
    const bezel = new THREE.Shape();
    roundedRect(bezel, -w / 2 - 7, -h / 2 - 7, w + 14, h + 14, 6);
    const opening = new THREE.Path();
    roundedRect(opening, -w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 2);
    bezel.holes.push(opening);
    const surround = new THREE.Mesh(new THREE.ExtrudeGeometry(bezel, {
      depth: 10, bevelSize: 1, bevelThickness: 1, bevelSegments: 2,
    }), [graphite, frameMat]);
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
      new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.05, roughness: 0.05, envMapIntensity: 1.2 }),
    );
    lcdGlass.position.copy(screen.position).setZ(7);
    lcdGlass.name = 'LCD.glass';
    lcdGlass.material.depthWrite = false;
    scene.add(lcdGlass);
    const screenMat = screen.material;
    lcd = { canvas: c, update: () => (tex.needsUpdate = true), setTexture: (t) => ((screenMat.map = t), (screenMat.needsUpdate = true)) };
  }
  plane(Y.lower, panels.lower.mat, 8);
  // reel panel with window holes; ExtrudeGeometry UVs are in mm, so remap the texture
  {
    const [y0, y1] = Y.reel;
    const shape = new THREE.Shape();
    roundedRect(shape, -PANEL_W / 2, y0, PANEL_W, y1 - y0, 4);
    for (let i = 0; i < 3; i++) {
      const hole = new THREE.Path();
      roundedRect(hole, (i - 1) * DIM.reelPitchX - DIM.windowW / 2, -DIM.windowH / 2, DIM.windowW, DIM.windowH, 6);
      shape.holes.push(hole);
      const f = new THREE.Shape();
      // Leave a 3 mm seam between neighbouring rims, including both bevels.
      const rim = (DIM.reelPitchX - DIM.windowW - 3) / 2 - 0.5;
      roundedRect(f, (i - 1) * DIM.reelPitchX - DIM.windowW / 2 - rim, -DIM.windowH / 2 - rim,
        DIM.windowW + 2 * rim, DIM.windowH + 2 * rim, 6 + rim);
      f.holes.push(hole);
      const fm = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: 4, bevelEnabled: true, bevelSize: 0.5, bevelThickness: 1, bevelSegments: 2 }), [brass, graphite]);
      fm.name = `WINDOW.rim.${i}`;
      fm.position.z = 2;
      scene.add(fm);
      // Dark inner return between the print and the rotating drum.
      const reveal = new THREE.Shape();
      const x = (i - 1) * DIM.reelPitchX;
      roundedRect(reveal, x - DIM.windowW / 2 - 2, -DIM.windowH / 2 - 2, DIM.windowW + 4, DIM.windowH + 4, 8);
      reveal.holes.push(hole);
      const liner = new THREE.Mesh(new THREE.ExtrudeGeometry(reveal, { depth: 4, bevelEnabled: false }), black);
      liner.name = 'WINDOW.liner.' + i;
      liner.position.z = -5;
      scene.add(liner);
    }
    const t = panels.reel.tex;
    t.repeat.set(1 / PANEL_W, 1 / (y1 - y0));
    t.offset.set(0.5, -y0 / (y1 - y0));
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false }), [panels.reel.mat, black]);
    m.position.z = -1;
    scene.add(m);
  }
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(PANEL_W - 20, DIM.windowH + 40),
    new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.06, roughness: 0.04, envMapIntensity: 1.5 }),
  );
  glass.material.depthWrite = false;
  glass.position.set(0, 0, 9);
  scene.add(glass);

  // --- frame: columns, top cap, mouldings between panels
  const frame = new THREE.Group();
  scene.add(frame);
  const lens = new THREE.MeshPhysicalMaterial({ roughness: 0.16, clearcoat: 1, transparent: true,
    opacity: 0.19, color: '#808b9d', depthWrite: false });
  for (const sx of [-1, 1]) {
    const rail = (name: string, material: THREE.Material, profile: number[][]) => {
      const mesh = new THREE.Mesh(moulding(sx, profile), material);
      mesh.name = 'DOOR.' + name + '.' + sx;
      frame.add(mesh);
    };
    rail('shell', frameMat, [[0,-20],[0.06,-12],[0.16,-8],[0.28,-7],[0.35,-11],[0.8,-11],
      [0.85,-4],[0.93,-6],[1,-15],[1,-98],[0,-98]]);
    rail('reveal', black, [[0,-75],[0,-21],[0.08,-15],[0.12,-22],[0.12,-75]]);
    rail('chrome', chrome, [[0.08,-12],[0.13,-6],[0.17,-4],[0.21,-5],[0.26,-9],[0.2,-14]]);
    rail('gasket', black, [[0.28,-10],[0.32,-6],[0.82,-6],[0.85,-10]]);
    rail('glass', lens, [[0.33,-5],[0.39,0],[0.54,2],[0.7,1],[0.79,-5]]);
    rail('outer', chrome, [[0.81,-9],[0.85,-2],[0.88,-1],[0.93,-4],[0.98,-12]]);
  }
  block('BODY.crown', frameMat, 444, 30, 73, 0, 409, 9, 12);
  block('BODY.lip', black, 390, 19, 10, 0, 409, 45, 5);
  block('BODY.trim', chrome, 390, 3, 5, 0, 398, 46);
  for (const sx of [-1, 1]) {
    for (const [y, z, height, x] of [[241, 38, 190, 205], [-3, 29, 180, 200], [-287, 24, 58, 200]]) {
      block('RAIL.reflector.' + sx + '.' + y, black, 30, height, 6, x * sx, y, z, 3);
    }
    block('HEADER.diffuser.' + sx, lens, 160, 14, 9, sx * 100, 409, 52, 4);
  }
  for (const y of isLcd ? [Y.pay[0] - 3, Y.reel[0] - 4] : [Y.top[0] - 3, Y.pay[0] - 3, Y.reel[0] - 4]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W + 20, 8, 14), frameMat);
    bar.position.set(0, y, 2);
    frame.add(bar);
  }

  // LED lens strips on the columns
  const gemGeo = new THREE.BoxGeometry(1, 1, 1);
  // Two LED dies per cell behind a ribbed diffuser. Keep the chase instanced.
  const cell = document.createElement('canvas');
  cell.width = 128;
  cell.height = 64;
  const light = cell.getContext('2d')!;
  light.fillStyle = '#624a50';
  light.fillRect(0, 0, 128, 64);
  light.globalCompositeOperation = 'lighter';
  for (const x of [32, 96]) {
    const glow = light.createRadialGradient(x, 32, 0, x, 32, 44);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(0.32, '#d8d8d8');
    glow.addColorStop(1, '#000000');
    light.fillStyle = glow;
    light.fillRect(0, 0, 128, 64);
  }
  light.fillStyle = '#ffffff33';
  for (let x = 0; x < 128; x += 8) light.fillRect(x, 0, 2, 64);
  const diffuser = new THREE.CanvasTexture(cell);
  diffuser.colorSpace = THREE.SRGBColorSpace;
  const gemMat = new THREE.MeshBasicMaterial({ map: diffuser, toneMapped: false });
  const gemYs: number[] = [];
  for (let y = -311; y <= 329; y += 8) {
    if (y < -263 || (y >= -87 && y <= 81) || y >= 153) gemYs.push(y);
  }
  const gems = new THREE.InstancedMesh(gemGeo, gemMat, (gemYs.length + 18) * 2);
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < gemYs.length + 18; i++) {
    const y = gemYs[i];
    for (const [k, sx] of [-1, 1].entries()) {
      if (y === undefined) {
        mtx.makeScale(7.6, 10, 3).setPosition(sx * (28 + 8.5 * (i - gemYs.length)), 409, 51);
      } else {
        const top = y > 120;
        mtx.makeScale(top ? 23 : 18, i % 4 === 0 ? 4 : 7, 4)
          .setPosition(sx * (top ? 205 : 200), y, top ? 42 : y < -250 ? 28 : 33);
      }
      gems.setMatrixAt(i * 2 + k, mtx);
    }
  }
  gems.name = 'RAIL.emitters';
  scene.add(gems);
  let gemColor = new THREE.Color('#ffffff');

  // Engraved facets on a separate clear layer above the LED banks.
  const guide = document.createElement('canvas');
  guide.width = 128;
  guide.height = 512;
  const ctx = guide.getContext('2d')!;
  ctx.strokeStyle = '#fff0c7';
  ctx.lineWidth = 3;
  for (let y = -64; y < 560; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(64, y + (isLcd ? 48 : 26));
    ctx.lineTo(128, y);
    ctx.stroke();
    ctx.fillStyle = '#ffffff50';
    ctx.fill(new Path2D(`M0 ${y} l64 40 64 -40 -64 62Z`));
  }
  const engraving = new THREE.CanvasTexture(guide);
  engraving.colorSpace = THREE.SRGBColorSpace;
  const etch = new THREE.MeshBasicMaterial({ map: engraving, transparent: true, opacity: 0.6, depthWrite: false });
  for (const side of [-1, 1]) {
    for (const [x, y, z, w, h] of [[205,241,47,23,182],[200,-3,39,18,172]]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, h), etch);
      strip.position.set(side * x, y, z);
      strip.name = 'RAIL.etch.' + side + '.' + y;
      scene.add(strip);
    }

  }

  // --- lamp: swallow
  const lampMat = new THREE.MeshStandardMaterial({ color: '#2a1a08', emissive: new THREE.Color('#ffb000'), emissiveIntensity: 0, metalness: 0.1, roughness: 0.25, transparent: true, opacity: 0.95 });
  const sw = new THREE.Shape();
  swallowPath(sw);
  const lamp = new THREE.Mesh(new THREE.ExtrudeGeometry(sw, { depth: 0.18, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 3 }), [lampMat, brass]);
  lamp.scale.set(26, 26, 26);
  lamp.position.set(-88, -103, 6);
  lamp.rotation.z = 0.15;
  lamp.visible = skin.lamp;
  scene.add(lamp);
  if (skin.lamp) {
    const backing = new THREE.Mesh(lamp.geometry, brass);
    backing.name = 'LAMP.rim';
    backing.scale.set(28, 28, 8);
    backing.rotation.copy(lamp.rotation);
    backing.position.copy(lamp.position).setZ(4);
    scene.add(backing);
  }

  // --- status lamps left of the windows
  const lamps: Record<string, THREE.MeshBasicMaterial> = {};
  ['1BET', '2BET', '3BET', 'REPLAY', 'START', 'WAIT'].forEach((name, i) => {
    const tex = new THREE.CanvasTexture(plate(name));
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: tex, color: '#333333', toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(36, 11.5), m);
    mesh.position.set(-145, 48 - i * 16, 6);
    scene.add(mesh);
    lamps[name] = m;
  });

  // --- 7-segment displays
  const credit = new SegmentDisplay(2);
  const payout = new SegmentDisplay(2);
  const games = new SegmentDisplay(4, '#ffb000');
  block('DISPLAY.trim', brass, 166, 45, 4, 35, -101, 4);
  block('DISPLAY.mask', black, 162, 41, 4, 35, -101, 6);
  const disp = (d: SegmentDisplay, x: number, w: number, label: string) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 21), new THREE.MeshBasicMaterial({ map: d.texture, toneMapped: false }));
    m.position.set(x, -106, 8.2);
    const name = legend(label, w, 6);
    name.position.set(x, -90, 8.3);
    scene.add(m, name);
  };
  disp(credit, -23, 30, 'CREDIT');
  disp(payout, 19, 30, 'PAYOUT');
  disp(games, 75, 50, 'GAME');
  const smoke = lens.clone();
  smoke.opacity = 0.09;
  smoke.color.set('#211b23');
  block('DISPLAY.lens', smoke, 160, 39, 1, 35, -101, 9);
  for (const y of [-220, -340]) {
    block('PRINT.trim.' + y, frameMat, 355, 9, 18, 0, y, 4, 4);
  }
  block('STATUS.mask', black, 40, 102, 3, -145, 8, 4);
  for (const sx of [-1, 1]) {
    block('WINDOW.baffle.' + sx, black, 7, 131, 60, sx * 40, 0, -31);
  }
  // Two distinct working surfaces: a shelf for the stake and a near-vertical
  // fascia for palm strikes. The lever pivots independently of its socket.
  const deck = new THREE.Group();
  deck.position.set(0, -172, 76);
  deck.rotation.x = -0.16;
  scene.add(deck);
  block('DECK.housing', graphite, 390, 75, 72, 0, -171, 24, 10);
  block('DECK.edge', chrome, 393, 73, 18, 0, 0, -10, 8, deck);
  block('DECK.surface', deckMat, 386, 65, 11, 0, 0, -5, 5, deck);
  for (const side of [-1, 1]) block('DECK.fillet.' + side, brass, 2, 54, 2, side * 166, 0, 1, 1, deck);
  block('DECK.inset', black, 202, 56, 7, 15, 0, 0.5, 3, deck);
  for (const sign of [-1, 1]) {
    block('DECK.bead.' + sign, chrome, 195, 1.5, 2, 15, sign * 27, 3, 0.7, deck);
  }
  block('DECK.foot', black, 370, 14, 66, 0, -206, 27, 6);
  const shelf = new THREE.Group();
  shelf.rotation.x = -1.35;
  shelf.position.set(0, -134, 34);
  scene.add(shelf);
  block('DECK.shelf', graphite, 382, 76, 12, 0, 0, -6, 5, shelf);
  block('DECK.rail', chrome, 374, 5, 6, 0, -36, -2, 2, shelf);
  // Recessed, ribbed palm rest between the stake and insertion unit.
  block('DECK.pad', black, 132, 43, 3, 23, -5, 0, 1.5, shelf);
  const grooves = new THREE.InstancedMesh(new RoundedBoxGeometry(125, 2, 1.6, 1, 0.8), graphite, 7);
  grooves.name = 'DECK.grip';
  for (let i = 0; i < grooves.count; i++) {
    grooves.setMatrixAt(i, mtx.makeTranslation(23, -20 + i * 5, 1.5));
  }
  shelf.add(grooves);
  const makeButton = (radius: number, color: string, led: string) => {
    const g = new THREE.Group();
    const r = radius;
    g.add(turned([[r+8,-1],[r+8,3],[r+7,5],[r+5,6],[0,6]], black));
    g.add(turned([[r+7,3],[r+7,5],[r+6,7],[r+4,8],[r+2,7],[r+1,5]], chrome));
    const ledMat = new THREE.MeshPhysicalMaterial({ color, emissive: led, emissiveIntensity: 0,
      roughness: 0.36, clearcoat: 0.24, clearcoatRoughness: 0.24, envMapIntensity: 0.12 });
    const cap = new THREE.Group();
    cap.name = 'cap';
    cap.position.z = 5;
    cap.add(turned([[r,0],[r,4],[r-1,6],[r-3,7],[r-4,6.6],[r-5,7],[0,7.4]], ledMat));
    cap.add(turned([[r-3,7],[r-3.5,7.1],[r-4,6.9]], lens));
    g.add(cap);
    return { g, cap, ledMat };
  };
  const stopButtons: THREE.Group[] = [];
  const stopLeds: THREE.MeshStandardMaterial[] = [];
  [-48, 15, 78].forEach((x, i) => {
    const { g, ledMat } = makeButton(17, '#840016', '#ff1e2e');
    g.name = 'INPUT.stop.' + i;
    g.position.set(x, 0, 4);
    deck.add(g);
    stopButtons.push(g);
    stopLeds.push(ledMat);
  });
  const bet = makeButton(16, '#ce4408', '#ff8a00');
  bet.g.position.set(-73, -3, 0);
  shelf.add(bet.g);
  const max = legend('MAX BET', 26, 8, '#311003');
  max.position.z = 7.5;
  bet.cap.add(max);
  if (!isLcd) {
    block('INPUT.slot', chrome, 57, 45, 12, 137, -1, 5, 5, shelf);
    block('INPUT.slit', black, 7, 36, 3, 137, -1, 11, 1, shelf);
    for (const sx of [-1, 1]) {
      const guide = block('INPUT.guide.' + sx, chrome, 10, 38, 18, 137 + sx * 10, -1, 14, 4, shelf);
      guide.rotation.y = sx * 0.28;
    }
  } else {
    block('INPUT.counter', black, 68, 40, 9, 129, 0, 4, 4, shelf);
    const count = turned([[14,0],[14,5],[12,8],[0,8]], chrome);
    count.position.set(129, 0, 8);
    const label = legend('計数', 19, 9, '#111216');
    label.position.set(129, 0, 16.2);
    shelf.add(count, label);
  }
  const lock = new THREE.Group();
  lock.position.set(147, 0, 1);
  lock.add(turned([[16,0],[16,3],[14,5],[0,5]], chrome),
    turned([[12,5],[11,6],[0,6]], black), turned([[10,6],[9,7],[0,7]], graphite));
  block('LOCK.keyway', black, 3, 14, 1, 0, 0, 7.5, 0.4, lock);
  deck.add(lock);
  const socket = new THREE.Group();
  socket.position.set(-130, 0, 0);
  socket.add(turned([[27,0],[26,5],[22,8],[17,9],[0,8]], chrome));
  socket.add(turned([[21,7],[20,11],[16,12],[18,14],[16,17],[12,18],[13,20],[10,23],[0,23]], black));
  deck.add(socket);
  const lever = new THREE.Group();
  lever.position.set(-130, 0, 8);
  deck.add(lever);
  const stick = turned([[4,0],[4,53],[0,53]], chrome);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(18, 40, 28),
    new THREE.MeshPhysicalMaterial({ color: '#29070b', clearcoat: 1, roughness: 0.17 }));
  knob.position.z = 59;
  lever.add(stick, knob);
  const leverHit = new THREE.Mesh(new THREE.SphereGeometry(30, 8, 8), new THREE.MeshBasicMaterial({ visible: false }));
  leverHit.position.set(0, 0, 55);
  lever.add(leverHit);

  // --- tray with speaker grilles
  const baseY = (Y.tray[0] + Y.tray[1]) / 2;
  block('BASE.plinth', graphite, 386, 68, 48, 0, baseY, 10, 8);
  const depth = isLcd ? 84 : 115;
  block('BASE.floor', black, 374, 15, depth - 12, 0, -401, (depth + 12) / 2, 7);
  // A continuous moulded U-shaped wall, open at the rear against the door.
  const wall = new THREE.Shape();
  wall.moveTo(-192, -22);
  wall.lineTo(-192, -depth + 33);
  wall.quadraticCurveTo(-192, -depth, -156, -depth);
  wall.lineTo(156, -depth);
  wall.quadraticCurveTo(192, -depth, 192, -depth + 33);
  wall.lineTo(192, -22);
  wall.lineTo(177, -22);
  wall.lineTo(177, -depth + 32);
  wall.quadraticCurveTo(177, -depth + 14, 155, -depth + 14);
  wall.lineTo(-155, -depth + 14);
  wall.quadraticCurveTo(-177, -depth + 14, -177, -depth + 32);
  wall.lineTo(-177, -22);
  wall.closePath();
  const tray = new THREE.Mesh(new THREE.ExtrudeGeometry(wall, {
    depth: isLcd ? 33 : 44, bevelSize: 3, bevelThickness: 3, bevelSegments: 4,
  }), black);
  tray.name = 'BASE.tray';
  tray.rotation.x = -Math.PI / 2;
  tray.position.y = -405;
  scene.add(tray);
  block('BASE.trim', chrome, 311, 3, 4, 0, isLcd ? -377 : -366, depth + 3, 1);
  if (!isLcd) {
    block('BASE.outlet', black, 87, 32, 9, 0, -361, 36, 4);
    block('BASE.hood', chrome, 94, 6, 20, 0, -348, 42, 3);
  }
  // Recessed returns under the lower print and a raised anti-slip tray liner.
  block('BASE.reveal', black, 352, 8, 34, 0, -342, 19, 3);
  block('BASE.sill', chrome, 348, 2, 6, 0, -340, 35, 1);
  const ribs = new THREE.InstancedMesh(new RoundedBoxGeometry(3, 3, depth - 56, 1, 1), graphite, 39);
  ribs.name = 'BASE.liner';
  for (let i = 0; i < ribs.count; i++) {
    ribs.setMatrixAt(i, mtx.makeTranslation((i - 19) * 8, -393, (depth + 20) / 2));
  }
  scene.add(ribs);
  const vents = new THREE.InstancedMesh(new RoundedBoxGeometry(4, 21, 4, 2, 2), graphite, 56);
  vents.name = 'BASE.grilles';
  for (let i = 0; i < vents.count; i++) {
    mtx.makeRotationZ(-0.25).setPosition((i < 28 ? -1 : 1) * (36 + (i % 28) * 4.3), -390, depth + 3);
    vents.setMatrixAt(i, mtx);
  }
  scene.add(vents);

  // --- theme
  const setTheme = async (i: number) => {
    const t = skin.themes[i];
    frameMat.color.set(t.frame.color);
    frameMat.metalness = t.frame.metalness;
    frameMat.roughness = t.frame.roughness;
    deckMat.color.set(t.deck.color);
    deckMat.metalness = t.deck.metalness;
    deckMat.roughness = Math.max(0.42, t.deck.roughness);
    gemColor = new THREE.Color(t.gem);
    for (const pnl of Object.values(panels)) pnl.mat.emissiveIntensity = t.glow * 0.84;
    const art = await skin.panels(i, pays, {
      top: [PANEL_W, Y.top[1] - Y.top[0]],
      pay: [PANEL_W, Y.pay[1] - Y.pay[0]],
      reel: [PANEL_W, Y.reel[1] - Y.reel[0]],
      lower: [PANEL_W, Y.lower[1] - Y.lower[0]],
    });
    setCanvas(panels.top.tex, art.top);
    if (art.pay) setCanvas(panels.pay.tex, art.pay);
    setCanvas(panels.reel.tex, art.reel);
    setCanvas(panels.lower.tex, art.lower);
  };
  await setTheme(0);

  // --- camera
  let view: View = 'focus';
  const frames: Partial<Record<View, number[]>> = {};
  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // the LCD layout's close view keeps the screen in frame
    const focus = isLcd ? [370, 626, 64] : [392, 383, -50];
    const [targetW, targetH, cy] = frames[view] ?? (view === 'focus' ? focus : [FULL_WIDTH, Y.top[1] - Y.tray[0] + 90, (Y.top[1] + Y.tray[0]) / 2]);
    const vfov = (camera.fov * Math.PI) / 180;
    const d = Math.max(targetW / 2 / (Math.tan(vfov / 2) * camera.aspect), targetH / 2 / Math.tan(vfov / 2));
    camera.position.set(0, cy + d * 0.12, d);
    camera.lookAt(0, cy, 0);
    camera.updateProjectionMatrix();
  };
  resize();
  const setView = (v: View) => {
    view = v;
    resize();
  };

  const c = new THREE.Color();
  const tick = (t: number) => {
    // slow chase up the lens strips
    const n = gems.count / 2;
    for (let i = 0; i < n; i++) {
      const phase = (t / 900 - i / n) % 1;
      const b = 0.36 + 1.25 * Math.pow(Math.max(0, Math.sin(phase * Math.PI * 2)), 6);
      c.copy(gemColor).multiplyScalar(b).addScalar(0.13 * b * b);
      gems.setColorAt(i * 2, c);
      gems.setColorAt(i * 2 + 1, c);
    }
    if (gems.instanceColor) gems.instanceColor.needsUpdate = true;
  };

    const setFrame = (v: View, frame: number[]) => ((frames[v] = frame), resize());
  return { scene, camera, renderer, reels, reelUniforms, lamp: lampMat, stopButtons, stopLeds, betButton: bet.g, betLed: bet.ledMat, lever, leverHit, credit, payout, games, lamps, resize, setView, setFrame, setTheme, lcd, tick };
}
